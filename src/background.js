// Holds the API key, talks to Anthropic and owns storage. The page never sees
// the key: storage is closed to content scripts.
import Anthropic from "@anthropic-ai/sdk";
import { DEFAULT_MODEL, supportsFallback } from "./lib/models.js";
import { SYSTEM, buildMessages } from "./lib/request.js";

chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") chrome.runtime.openOptionsPage();
});

const makeClient = (apiKey) => new Anthropic({ apiKey, baseURL: __API_BASE__, dangerouslyAllowBrowser: true });

const chatKey = (chatId) => `chat:${chatId}`;
async function readThreads(chatId) {
  return (await chrome.storage.local.get(chatKey(chatId)))[chatKey(chatId)] || [];
}

// One storage change at a time, so two saves can't overwrite each other.
let queue = Promise.resolve();
function updateThreads(chatId, change) {
  const run = queue.then(async () => {
    const next = change(await readThreads(chatId));
    if (next.length) await chrome.storage.local.set({ [chatKey(chatId)]: next });
    else await chrome.storage.local.remove(chatKey(chatId));
  });
  queue = run.catch(() => {});
  return run;
}

function explain(error) {
  if (error instanceof Anthropic.AuthenticationError) return { code: "key", message: "Anthropic didn't accept your API key. Check it in settings." };
  if (error instanceof Anthropic.PermissionDeniedError) return { code: "key", message: "This API key isn't allowed to use this model. Try another model or key in settings." };
  if (error instanceof Anthropic.RateLimitError) return { code: "limit", message: "You've hit your API rate or spending limit. Wait a moment and retry." };
  if (error instanceof Anthropic.APIConnectionError) return { code: "network", message: "Couldn't reach Anthropic. Check your connection and retry." };
  if (error instanceof Anthropic.APIError) {
    if (error.type === "billing_error") return { code: "billing", message: "Your Anthropic API account needs credit before it can answer." };
    if (error.type === "overloaded_error" || error.status >= 500) return { code: "busy", message: "Claude is busy right now. Retry in a moment." };
    const detail = error.error?.error?.message;
    return { code: "api", message: detail ? `Anthropic returned an error: ${detail}` : "Anthropic returned an error. Try again." };
  }
  return { code: "unknown", message: "Something went wrong. Try again." };
}

const handlers = {
  async getThreads({ chatId }) { return readThreads(chatId); },
  async saveThread({ chatId, thread }) {
    await updateThreads(chatId, (all) =>
      all.some((t) => t.id === thread.id) ? all.map((t) => (t.id === thread.id ? thread : t)) : [...all, thread]);
  },
  async deleteThread({ chatId, id }) { await updateThreads(chatId, (all) => all.filter((t) => t.id !== id)); },
  async hasKey() { return Boolean((await chrome.storage.local.get("apiKey")).apiKey); },
  async openSettings() { await chrome.runtime.openOptionsPage(); },
};

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !Object.hasOwn(handlers, message.type)) return;
  handlers[message.type](message).then((value) => reply({ value }), (error) => reply({ error: String(error?.message || error) }));
  return true;
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "ask") return;
  const abort = new AbortController();
  let open = true;
  port.onDisconnect.addListener(() => { open = false; abort.abort(); });
  const send = (message) => { if (open) port.postMessage(message); };
  // "ping" messages also arrive here; they only keep the worker awake.
  port.onMessage.addListener((message) => { if (message.type === "ask") answer(message, abort.signal, send); });
});

async function answer({ chat, thread }, signal, send) {
  try {
    const { apiKey, model = DEFAULT_MODEL } = await chrome.storage.local.get(["apiKey", "model"]);
    if (!apiKey) return send({ type: "error", code: "key", message: "Add your Anthropic API key to get answers." });

    const params = {
      model,
      max_tokens: 16000,
      system: SYSTEM,
      thinking: { type: "adaptive" },
      output_config: { effort: "medium" },
      cache_control: { type: "ephemeral" },
      messages: buildMessages(chat, thread),
    };
    // If the model declines, let Anthropic retry on its recommended model.
    if (supportsFallback(model)) Object.assign(params, { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });

    const stream = makeClient(apiKey).beta.messages.stream(params, { signal });
    stream.on("text", (text) => send({ type: "text", text }));
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") return send({ type: "error", code: "refusal", message: "Claude declined to answer this one." });
    if (final.stop_reason === "model_context_window_exceeded") return send({ type: "error", code: "length", message: "This chat is too long for this model." });
    send({ type: "done", truncated: final.stop_reason === "max_tokens" });
  } catch (error) {
    if (!signal.aborted) send({ type: "error", ...explain(error) });
  }
}
