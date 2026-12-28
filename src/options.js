import Anthropic from "@anthropic-ai/sdk";
import { DEFAULT_MODEL, MODELS } from "./lib/models.js";

const $ = (id) => document.getElementById(id);
const status = (text, kind = "") => { $("status").textContent = text; $("status").className = kind; };

async function refresh() {
  const { apiKey, model = DEFAULT_MODEL } = await chrome.storage.local.get(["apiKey", "model"]);
  $("remove").hidden = !apiKey;
  $("key").placeholder = apiKey ? `Saved key ending in ${apiKey.slice(-4)}` : "sk-ant-...";
  $("models").replaceChildren(...MODELS.map((m) => {
    const label = document.createElement("label");
    label.className = "model";
    const input = Object.assign(document.createElement("input"), { type: "radio", name: "model", value: m.id, checked: m.id === model });
    input.addEventListener("change", () => chrome.storage.local.set({ model: m.id }));
    const text = document.createElement("span");
    const note = Object.assign(document.createElement("span"), { className: "muted", textContent: m.note });
    text.append(m.label, document.createElement("br"), note);
    label.append(input, text);
    return label;
  }));
}

$("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const apiKey = $("key").value.trim();
  if (!apiKey) return status("Paste a key first.", "bad");
  $("save").disabled = true;
  status("Checking the key...");
  try {
    // Listing models checks the key without spending anything.
    await new Anthropic({ apiKey, baseURL: __API_BASE__, dangerouslyAllowBrowser: true, maxRetries: 1 }).models.list();
    await chrome.storage.local.set({ apiKey });
    $("key").value = "";
    await refresh();
    status("Saved. Go back to Claude and highlight something.", "good");
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) status("Anthropic didn't accept that key. Copy it again and retry.", "bad");
    else if (error instanceof Anthropic.APIConnectionError) status("Couldn't reach Anthropic to check the key. Try again.", "bad");
    else status("Couldn't check the key. Try again in a moment.", "bad");
  } finally {
    $("save").disabled = false;
  }
});

$("remove").addEventListener("click", async () => {
  await chrome.storage.local.remove("apiKey");
  await refresh();
  status("Key removed.");
});

refresh();
