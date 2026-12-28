// Pure: turn the main chat plus a side thread into Messages API parameters.

export const SYSTEM = `You are answering a side question about one passage of an ongoing chat between the user and Claude. The chat so far comes first, exactly as it stands now. The final messages are a side thread, shown to the user in a small card next to the passage they highlighted, and the main chat will not see it.

Answer the side question directly, using anything relevant from the whole chat. If something later in the chat changes what the highlighted passage means, use the later information. Keep it short enough to read in a small card: usually one to three short paragraphs. Do not repeat the original reply or suggest going back to the main chat.`;

export function sideQuestion(thread, text) {
  const context = thread.anchor.context ? `\n\nIt appears in this part of the reply:\n<surrounding>\n${thread.anchor.context}\n</surrounding>` : "";
  return `[Side thread] I highlighted this passage in one of your earlier replies:\n<highlight>\n${thread.anchor.exact}\n</highlight>${context}\n\nMy question: ${text}`;
}

// Join neighbours with the same role and make sure the list starts with the user.
function normalise(turns) {
  const out = [];
  for (const t of turns) {
    const text = (t.text || "").trim();
    if (!text) continue;
    const last = out[out.length - 1];
    if (last && last.role === t.role) last.text += "\n\n" + text;
    else out.push({ role: t.role, text });
  }
  if (out.length && out[0].role === "assistant") {
    out.unshift({ role: "user", text: "[Earlier messages in this chat are not available.]" });
  }
  return out;
}

/**
 * chat:   [{role, text}] the main chat as it stands now
 * thread: {anchor, messages: [{role, text, status}]}, ending with the new question
 */
export function buildMessages(chat, thread) {
  const messages = normalise(chat).map((t) => ({ role: t.role, content: [{ type: "text", text: t.text }] }));
  // Cache the main chat, so follow-ups in any side thread re-read it cheaply.
  if (messages.length) messages.at(-1).content[0].cache_control = { type: "ephemeral" };

  let first = true;
  for (const m of thread.messages) {
    if (!m.text.trim() || m.openedInClaude) continue;
    const text = m.role === "user" && first ? sideQuestion(thread, m.text) : m.text;
    if (m.role === "user") first = false;
    const last = messages.at(-1);
    const block = { type: "text", text };
    if (last && last.role === m.role) last.content.push(block);
    else messages.push({ role: m.role, content: [block] });
  }
  return messages;
}

// Room for a prefilled link. Anthropic doesn't document a limit for the website,
// so stay under the 8 KB that web servers commonly accept.
export const MAX_LINK = 6000;

/**
 * For asking without a key: a link to a new Claude chat with the question filled
 * in, which the user reviews and sends. When the chat doesn't fit in the link,
 * `paste` holds the text the user has to paste in as well.
 */
export function openInClaude(chat, thread, question) {
  const link = (text) => "https://claude.ai/new?q=" + encodeURIComponent(text);
  const transcript = "<chat>\n" + normalise(chat).map((t) => `${t.role === "user" ? "User" : "Claude"}: ${t.text}`).join("\n\n") + "\n</chat>";
  const ask = sideQuestion(thread, question).replace("[Side thread] I highlighted this passage in one of your earlier replies:", "I'm asking a side question about another chat with you. I highlighted this passage in one of your replies there:");
  const all = `${ask}\n\nHere is that chat so far, for context:\n${transcript}`;
  if (link(all).length <= MAX_LINK) return { url: link(all), paste: null };
  const short = `${ask}\n\nThe chat so far is pasted with this message, for context.`;
  if (link(short).length <= MAX_LINK) return { url: link(short), paste: transcript };
  return { url: "https://claude.ai/new", paste: all };
}
