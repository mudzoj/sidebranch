// Loads the real extension in Chromium against a stand-in claude.ai page and a
// stand-in Anthropic API. Nothing here contacts either real service.
import assert from "node:assert/strict";
import { mkdtemp, readFile, mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");

const CHAT = "https://claude.ai/chat/0a1b2c3d-1111-2222-3333-444455556666";
const shots = process.env.SHOTS;
if (shots) await mkdir(shots, { recursive: true });

// ---- stand-in API ----
const requests = [];
let mode = "answer";
const api = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  if (req.headers.authorization !== "Bearer sk-ant-good") {
    res.writeHead(401, { "content-type": "application/json" });
    return res.end(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }));
  }
  if (req.url.startsWith("/v1/models")) {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ data: [], has_more: false, first_id: null, last_id: null }));
  }
  requests.push(JSON.parse(raw));
  res.writeHead(200, { "content-type": "text/event-stream" });
  const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  send("message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
  send("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
  for (const text of ["It sounds like a lot, but the receiver ", "only compares the **two wires** with each other. ", "<img src=x onerror=\"document.title='hacked'\">", "\n\nA shift that moves both wires together cancels out."]) {
    send("content_block_delta", { index: 0, delta: { type: "text_delta", text } });
    await pause(40);
    if (mode === "hang") { await pause(60000); }
  }
  send("content_block_stop", { index: 0 });
  send("message_delta", { delta: { stop_reason: mode === "refuse" ? "refusal" : "end_turn", stop_sequence: null }, usage: { output_tokens: 40 } });
  send("message_stop", {});
  res.end();
}).listen(8787);

// ---- browser ----
const ext = resolve("dist-test");
const context = await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(), "sb-")), {
  channel: "chromium", headless: true, viewport: { width: 1360, height: 800 }, deviceScaleFactor: shots ? 2 : 1,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-proxy-server"],
});
context.setDefaultTimeout(6000);
const html = await readFile("test/page.html", "utf8");
await context.route("https://claude.ai/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://claude.ai" });

const step = async (name, fn) => {
  try { await fn(); console.log("ok   " + name); }
  catch (error) { console.error("FAIL " + name); throw error; }
};
const snap = (p, name) => (shots ? p.screenshot({ path: join(shots, name + ".png") }) : null);

async function select(page, phrase) {
  const box = await page.evaluate((phrase) => {
    const walker = document.createTreeWalker(document.getElementById("col"), NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const at = walker.currentNode.data.indexOf(phrase);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(walker.currentNode, at);
      range.setEnd(walker.currentNode, at + phrase.length);
      walker.currentNode.parentElement.scrollIntoView({ block: "center" });
      const r = range.getBoundingClientRect();
      return { left: r.left, right: r.right, y: r.top + r.height / 2 };
    }
  }, phrase);
  await page.mouse.move(box.left + 1, box.y);
  await page.mouse.down();
  await page.mouse.move(box.right, box.y, { steps: 4 });
  await page.mouse.up();
}

let failed = false;
try {
  const page = context.pages()[0] || (await context.newPage());
  const worker = context.serviceWorkers()[0] || (await context.waitForEvent("serviceworker"));
  const extId = new URL(worker.url()).host;
  await page.goto(CHAT);
  const ask = page.locator(".ask"), card = page.locator(".card"), box = page.getByLabel("Your question"), answers = page.locator(".answer");

  await step("selecting your own message shows no Ask button", async () => {
    await select(page, "RS-422 between");
    await page.waitForTimeout(100);
    assert.equal(await ask.isVisible(), false);
  });

  await step("without a key: the question opens in a new Claude chat", async () => {
    await select(page, "about equally");
    await snap(page, "1-select");
    await ask.click();
    await box.fill("Why does that matter?");
    await snap(page, "2-no-key");
    const [popup] = await Promise.all([context.waitForEvent("page"), box.press("Enter")]);
    const q = new URL(popup.url()).searchParams.get("q");
    assert.match(q, /about equally[\s\S]*Why does that matter\?[\s\S]*My cable is 40 metres/);
    await popup.close();
    await page.getByText("Opened in a new Claude chat.").waitFor();
    assert.equal(requests.length, 0);
    await page.keyboard.press("Escape");
  });

  const settings = await context.newPage();
  await settings.goto(`chrome-extension://${extId}/options.html`);
  await step("settings reject a bad key and save a good one", async () => {
    await settings.getByLabel("Anthropic API key").fill("sk-ant-bad");
    await settings.getByRole("button", { name: "Save" }).click();
    await settings.getByText("didn't accept that key").waitFor();
    await settings.getByLabel("Anthropic API key").fill("sk-ant-good");
    await settings.getByRole("button", { name: "Save" }).click();
    await settings.getByText("Saved.").waitFor();
    await snap(settings, "3-settings");
  });
  await page.bringToFront();

  await step("an answer streams into the card with the full chat as context", async () => {
    const before = await page.evaluate(() => { document.getElementById("scroll").scrollTop = 0; return 0; });
    await select(page, "roughly ±7 V");
    const scroll = await page.evaluate(() => document.getElementById("scroll").scrollTop);
    await ask.click();
    await page.getByText("Knows this chat (4 messages)").waitFor();
    const stolen = await page.evaluate(() => window.stolen || 0);
    await box.pressSequentially("Isn't that a lot?");
    await box.press("Enter");
    await page.getByText("cancels out").waitFor();
    assert.equal(await page.evaluate(() => window.stolen || 0), stolen, "typing leaked to the page");
    assert.equal(await page.evaluate(() => document.getElementById("scroll").scrollTop), scroll, "the page moved");
    const sent = requests.at(-1);
    assert.equal(sent.model, "claude-opus-5-6");
    assert.deepEqual(sent.messages.map((m) => m.role), ["user", "assistant", "user", "assistant", "user"]);
    const reply = sent.messages[1].content[0].text;
    assert.match(reply, /\| Topic \| Detail \|\n\| --- \| --- \|/);
    assert.match(reply, /```c\nuart_init/);
    assert.doesNotMatch(reply, /Copy/);
    assert.match(sent.messages[3].content[0].text, /- Terminate at the receiver/);
    assert.match(sent.messages[4].content[0].text, /roughly ±7 V[\s\S]*Small ground shifts[\s\S]*Isn't that a lot/);
    await snap(page, "4-answer");
  });

  await step("answers can't run or load anything", async () => {
    assert.equal(await card.locator("img").count(), 0);
    assert.notEqual(await page.title(), "hacked");
    assert.equal(await card.locator("strong").innerText(), "two wires");
  });

  await step("a follow-up keeps the thread", async () => {
    await box.fill("And beyond that?");
    await box.press("Enter");
    await page.waitForFunction(() => document.querySelector("sidebranch-root").shadowRoot.querySelectorAll(".answer strong").length === 2);
    assert.deepEqual(requests.at(-1).messages.slice(5).map((m) => m.role), ["assistant", "user"]);
    await page.getByRole("button", { name: "Ask", exact: true }).waitFor();
  });

  await step("closing keeps the highlight; clicking it reopens after a reload", async () => {
    await page.keyboard.press("Escape");
    assert.equal(await card.isVisible(), false);
    await snap(page, "5-closed");
    await page.reload();
    await page.locator(".marker").first().waitFor();
    assert.equal(await page.locator(".marker").count(), 2);
    assert.equal(await page.evaluate(() => CSS.highlights.get("sidebranch").size), 2);
    const spot = await page.evaluate(() => { const r = [...CSS.highlights.get("sidebranch")].find((r) => r.toString().includes("±7")).getBoundingClientRect(); return [r.left + 10, r.top + r.height / 2]; });
    await page.mouse.click(...spot);
    await page.getByText("Isn't that a lot?").waitFor();
    assert.equal(await answers.count(), 2);
  });

  await step("a closed tab leaves a partial answer that can be retried", async () => {
    mode = "hang";
    await box.fill("One more?");
    await box.press("Enter");
    await answers.nth(2).getByText("It sounds like").waitFor();
    await page.waitForTimeout(2300);
    await page.reload();
    await page.locator(".marker").nth(1).click();
    await page.getByText("This answer was interrupted.").waitFor();
    mode = "answer";
    await page.getByRole("button", { name: "Retry" }).click();
    await answers.nth(2).getByText("cancels out").waitFor();
  });

  await step("Stop keeps what arrived", async () => {
    mode = "hang";
    await box.fill("Another?");
    await box.press("Enter");
    await answers.nth(3).getByText("It sounds like").waitFor();
    await page.getByRole("button", { name: "Stop" }).click();
    await page.getByText("Stopped early.").waitFor();
    mode = "answer";
  });

  await step("a declined question says so", async () => {
    mode = "refuse";
    await box.fill("Declined?");
    await box.press("Enter");
    await page.getByText("Claude declined").waitFor();
    assert.doesNotMatch(await answers.last().innerText(), /sounds like/);
    mode = "answer";
  });

  await step("long chats are copied for pasting", async () => {
    await page.evaluate(() => document.querySelector(".font-claude-response p").append(" " + "padding ".repeat(2000)));
    await page.waitForTimeout(400);
    await box.fill("Long one?");
    const [popup] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: "Open in Claude" }).click()]);
    await popup.close();
    await page.bringToFront();
    await page.getByText("Paste there").waitFor();
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^<chat>[\s\S]*padding[\s\S]*40 metres/);
  });

  await step("narrow window: the card sits under the line, inside the window", async () => {
    await page.setViewportSize({ width: 700, height: 800 });
    await page.waitForTimeout(150);
    const b = await card.boundingBox();
    assert.ok(b.x >= 0 && b.x + b.width <= 700 && b.y >= 0 && b.y + b.height <= 800, JSON.stringify(b));
    await page.setViewportSize({ width: 1360, height: 800 });
  });

  await step("dark theme", async () => {
    await page.evaluate(() => { document.body.style.background = "#262624"; document.body.style.color = "#eee"; });
    await page.setViewportSize({ width: 1360, height: 820 });
    await page.waitForTimeout(150);
    assert.equal(await page.locator("sidebranch-root.dark").count(), 1);
    await snap(page, "6-dark");
  });

  await step("the page can't read the key", async () => {
    const leaked = await page.evaluate(() => typeof chrome !== "undefined" && Boolean(chrome.storage));
    assert.equal(leaked, false);
    assert.equal(await worker.evaluate(() => chrome.storage.local.get("apiKey").then((v) => v.apiKey)), "sk-ant-good");
  });

  await step("deleting asks first, then removes thread and highlight for good", async () => {
    await page.getByRole("button", { name: "Delete thread" }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.waitForTimeout(300);
    await page.reload();
    await page.locator(".marker").first().waitFor();
    assert.equal(await page.locator(".marker").count(), 1);
  });

  await step("another chat starts empty", async () => {
    await page.evaluate(() => history.pushState({}, "", "/chat/ffffffff-1111-2222-3333-444455556666"));
    await page.waitForFunction(() => CSS.highlights.get("sidebranch").size === 0);
    assert.equal(await page.locator(".marker").count(), 0);
  });
  console.log("All browser checks passed.");
} catch (error) {
  console.error(error);
  for (const p of context.pages()) console.error(p.url(), (await p.locator("#status, .card").allInnerTexts().catch(() => [])).join(" / "));
  failed = true;
} finally {
  await context.close();
  api.closeAllConnections();
  api.close();
}
process.exit(failed ? 1 : 0);
