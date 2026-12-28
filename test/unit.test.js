import assert from "node:assert/strict";
import { test } from "node:test";
import { findAnchor } from "../src/lib/anchor.js";
import { MAX_LINK, buildMessages, openInClaude } from "../src/lib/request.js";
import { chatIdFromPath, mergeTurns } from "../src/lib/transcript.js";

const turns = (...names) => names.map((text, i) => ({ role: /^u/.test(text) ? "user" : "assistant", text }));
const names = (list) => list.map((t) => t.text).join(" ");
const anchor = { exact: "±7 V", prefix: "roughly ", suffix: " between", head: "Small", context: "" };

test("the whole chat is sent, both sides, then the side question", () => {
  const chat = turns("u1", "a1", "u2", "a2");
  const messages = buildMessages(chat, { anchor, messages: [{ role: "user", text: "Isn't that a lot?" }] });
  assert.deepEqual(messages.map((m) => m.role), ["user", "assistant", "user", "assistant", "user"]);
  assert.deepEqual(messages.slice(0, 4).map((m) => m.content[0].text), ["u1", "a1", "u2", "a2"]);
  assert.ok(messages[3].content[0].cache_control);
  assert.match(messages[4].content[0].text, /±7 V[\s\S]*Isn't that a lot\?/);
});

test("follow-ups carry the side thread, and only the first repeats the highlight", () => {
  const messages = buildMessages(turns("u1", "a1"), { anchor, messages: [
    { role: "user", text: "q1" }, { role: "assistant", text: "r1" }, { role: "user", text: "q2" }] });
  assert.equal(messages.at(-1).content[0].text, "q2");
  assert.equal(messages.at(-2).content[0].text, "r1");
});

test("a chat still waiting for its reply keeps roles alternating", () => {
  const messages = buildMessages(turns("a0", "u1"), { anchor, messages: [
    { role: "user", text: "sent elsewhere", openedInClaude: true }, { role: "user", text: "q1" }] });
  assert.deepEqual(messages.map((m) => m.role), ["user", "assistant", "user"]);
  assert.equal(messages[2].content.length, 2);
  assert.match(messages[2].content[1].text, /<highlight>[\s\S]*q1/);
});

test("messages the page unloads are remembered in order", () => {
  assert.equal(names(mergeTurns(turns("u1", "a1", "u2", "a2"), turns("u2", "a2", "u3", "a3"))), "u1 a1 u2 a2 u3 a3");
  assert.equal(names(mergeTurns(turns("u2", "a2", "u3"), turns("u1", "a1", "u2", "a2"))), "u1 a1 u2 a2 u3");
});

test("an edited message replaces the old branch", () => {
  assert.equal(names(mergeTurns(turns("u1", "a1", "u2", "a2"), turns("u1", "a1", "u2new"))), "u1 a1 u2new");
  assert.equal(names(mergeTurns(turns("u1", "a1", "a2par"), turns("u1", "a1", "a2partial-now-full"))), "u1 a1 a2partial-now-full");
});

test("repeated short messages don't confuse the merge", () => {
  assert.equal(names(mergeTurns(turns("uok", "a1", "uok", "a2"), turns("uok", "a2", "u3"))), "uok a1 uok a2 u3");
});

test("a highlight goes back to the right occurrence, or nowhere", () => {
  const text = "Small: about ±7 V here. Then roughly ±7 V between ends.";
  assert.deepEqual(findAnchor(["nothing", text], anchor), { index: 1, offset: text.lastIndexOf("±7 V") });
  assert.equal(findAnchor(["no match"], anchor), null);
  assert.equal(findAnchor(["x ±7 V y"], { ...anchor, prefix: "abc", suffix: "def" }), null);
  assert.equal(findAnchor(["same ±7 V", "same ±7 V"], { ...anchor, prefix: "same ", suffix: "", head: "" }), null);
});

test("Open in Claude: short chats fit the link, long ones are pasted", () => {
  const short = openInClaude(turns("u1", "a1"), { anchor }, "why?");
  assert.equal(short.paste, null);
  assert.match(new URL(short.url).searchParams.get("q"), /why\?[\s\S]*User: u1\n\nClaude: a1/);
  const long = openInClaude([{ role: "user", text: "x".repeat(50000) }], { anchor }, "why?");
  assert.ok(long.url.length <= MAX_LINK);
  assert.ok(long.paste.length > 50000);
  const huge = openInClaude(turns("u1"), { anchor }, "y".repeat(9000));
  assert.equal(huge.url, "https://claude.ai/new");
  assert.match(huge.paste, /yyy[\s\S]*User: u1/);
});

test("chat ids come from ordinary and project chats", () => {
  assert.equal(chatIdFromPath("/chat/0a1b2c3d-1111-2222-3333-444455556666"), "0a1b2c3d-1111-2222-3333-444455556666");
  assert.equal(chatIdFromPath("/new"), null);
});
