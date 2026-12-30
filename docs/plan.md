# Sidebranch plan

Agreed 2026-12-28. Start each feature below with `/build-feature`.

## Goal

An unofficial Chrome extension for claude.ai. Highlight part of a reply, ask
about it in a card beside the text, and leave the main chat untouched. It should
be intuitive enough to promote on LinkedIn and pitch as a real Claude feature.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Answers | Only in the card, using the user's own Anthropic API key, so a key is required. A second way (a new Claude chat with the draft typed in, no key) was built and then removed on 2026-12-29: the user wants answers only in the card. | The card delivers "come right back". |
| Claude login | Never automate it, or use its session or credentials. | Anthropic's terms bar automated access except through an API key or with permission. |
| Context | Send the text of the current chat, as far as it has been seen, the highlight, and the part of the reply around it: the nearest heading, the whole paragraph, list item, code block or table row, and the blocks beside it, about 1,500 characters at most. Frozen when the thread starts. | Answers can use the conversation and know where the passage sits. Frozen text keeps prompt caching working. |
| Long chats | Send about 60,000 characters of chat at most. A chat that fits goes whole. Otherwise: the message with the passage and the user's message before it (always), the first message, then the nearest ones while they fit, in order, with what is left out marked. The card says how many go, and tells messages left out apart from messages not loaded. Replaces "send the whole chat". | Sending too much costs more and buries the passage. |
| Automatic explanation | With a key, Ask on a new passage asks "Explain this" at once, at most once per card, and never over a saved thread or typed text. A typed question stops it. So each new Ask costs a request. | No need to type "what is this?". |
| Highlights | One of six colours per thread, also on its card and in the list, kept with the thread. Dotted underline once read, wavy while unread, solid and stronger while its card is open. | Shows which thread belongs to which passage, without relying on colour alone. |
| Incomplete chats | Collect messages as the user scrolls. Show what is included ("12 messages, text only") and warn about known gaps, images or files. Never claim "full chat" when unsure. No automatic scrolling. | The page may unload distant messages, and scrolling for the user loses their place. |
| Placement | A card in the page beside the text, opened by our own Ask button. The button sits right beside Claude's selection toolbar, without covering it. | Inserting into Claude's toolbar would break when it changes. |
| Main chat | Nothing is sent back to it. | Keeping it clean is the point. |
| Saving | In this browser only, with delete and no syncing. If a passage can't be found with confidence, show no highlight but keep the thread in a list. | A missing highlight is better than a wrong one. |
| Browser | Desktop Chrome only. | One tested promise. Edge and Brave may work but aren't claimed. |
| Model | Sonnet 5.6 by default. Opus 5.6 and Haiku 5.5 in settings. | Balances quality and cost. |
| API key | Kept in extension storage that the page can't read, and sent only to Anthropic. Setup says it isn't encrypted on disk and suggests a separate key with a spending limit. | No server needed, and the risk is stated. |
| Stack | TypeScript and esbuild, no UI framework. Node's built-in tests for logic, Playwright for the browser. | Small and easy to maintain. |
| Safety | Page text and answers are untrusted. Build page elements directly and never insert either as HTML. | Stricter than the prototype, which inserts sanitised HTML. |
| Audience | Own use first, then the Chrome Web Store, then LinkedIn. | Few people will install an unpacked folder. |
| Branding | Label it "unofficial". No Claude logo or implied endorsement. Check Anthropic's trademark guidelines before writing the listing. | The terms require permission to use Anthropic's branding. |

## What we know about the live page

Checked on live claude.ai on 2026-12-28, in the browser where the prototype failed.

**Why the prototype's Ask button never appeared:** it finds replies with
`.font-claude-response`, which matched nothing. It then hid the button silently.
The extension did load, and `mouseup` did reach it. Its tests passed because
their fake page used the same outdated class.

| Purpose | Marker | Status |
|---|---|---|
| Claude's replies | `[data-testid="assistant-message"]` | Seen around the selected text |
| User messages | `[data-testid="user-message"]` | Matched |
| Reply still streaming | `data-is-streaming` on the reply | `"false"` seen on a finished reply. `"true"` while streaming is assumed |
| Message count and position | `data-message-count`, `data-message-position` on the enclosing `article` | Both `"2"` on the second of two messages, so position counts from 1 |
| Message list | `[data-testid="transcript-list"]` | Seen. The element that scrolls is its parent |
| Message row | `[data-testid="transcript-row"]` with `data-index` | Seen. Index counts from 0 |
| Selection toolbar | `[role="toolbar"]` in a fixed box attached to `body` | Seen 8px above the selection, with Reply and Read aloud |

Don't rely on generated class names such as `_yiw04`. Keep every page marker in
one file.

Still unknown:
- Whether the page unloads distant messages. Attributes such as `data-index`
  suggest it might.

## Features, in build order

### 1. Ask button on the real page
- Set up the project, build and tests.
- Highlighting text in a reply on **live claude.ai** shows Ask, without covering
  Claude's toolbar.
- Clicking Ask opens a card quoting the passage. Closing it returns to the chat
  at the same place.
- Works after moving between chats without a reload, and while replies stream.
- Selections across code blocks and lists work. Selections across several
  messages show no button.
- If the page can't be recognised, say so instead of failing silently.
- The fake test page copies the real structure, with invented text.

**Done when** the user has seen it work on the live page. Passing tests alone
isn't enough.

### 2. Read the chat
- Collect both sides' text in order, keeping lists, tables and code readable.
- Remember messages already seen if the page unloads them.
- Check whether the count and position markers can reveal gaps.
- Show the message count, and warn about gaps, images or files.

**Done when** the collected text matches a short and a long live chat.

### 3. Ask without a key (removed)
Opened a new Claude chat with the draft typed in. Built, then removed on
2026-12-29 because the user wants answers only in the card. A key is now
required, and a card without one says how to add it.

### 4. Ask with an API key
- Settings page to add, test and remove a key, choose a model and read the
  storage and cost notes.
- Mention that Max, Ultra and Team plans include monthly API credits.
- Stream the answer into the card, with Stop, Retry and clear errors.
- Cache the chat text so follow-ups cost less.

**Done when** a real key gets an answer on the live page.

### 5. Side threads
- Ask follow-ups in the card.
- Keep several threads per chat, each reopened from its highlight.
- Highlights survive the page redrawing its messages.

**Done when** threads stay usable while the main chat continues.

### 6. Saving
- Threads and highlights return after a reload.
- List and delete a chat's threads, including any whose passage can't be found.

**Done when** a reload loses nothing, including after an interrupted answer.

### 7. Public launch
Drafts: [store listing and live checklist](store-listing.md), [privacy policy](privacy-policy.md).

- Asking and saving pass a manual check on live claude.ai.
- Chrome Web Store listing approved, with a privacy policy.
- Three to five people have used it without help.
- A 30-second demo video exists.

**Done when** all four are true. Then post on LinkedIn.

## Out of scope for the first version

- Firefox, Safari, mobile, and claimed support for other Chromium browsers
- Syncing, accounts, analytics or a Sidebranch server
- Sending anything back to the main chat
- Images, uploaded files, project knowledge and Claude's memory
- Automatic scrolling
- Inserting into Claude's own toolbar

## Risks

| Risk | Response |
|---|---|
| claude.ai changes its page | One file for page markers, a visible notice, and a live check before each release |
| Needing an API key puts people off | The card says how to add one, once. The new-chat route that needed none was built and removed on 2026-12-29. |
| The terms restrict "harvesting" data and don't mention extensions | Read only the open chat, for the user's own questions. This looks low risk but isn't explicitly permitted. |
| Long chats cost more with a key | A limit on how much of the chat is sent, caching, a cheaper default model and a cost note |
| Subthread or Anthropic ships the same thing | Compete on ease of use |

Reading a chat of about 50,000 tokens costs roughly $0.25 on Opus 5.6, $0.13 on
Sonnet 5.6, or under $0.01 on Haiku 5.5. Follow-ups within five minutes cost
about $0.01 or less. Answers are extra. Recheck prices before launch.

## The prototype

[Pull request 1](https://github.com/mudzoj/sidebranch/pull/1) is reference only.
Don't merge it. Its ideas for finding passages again, converting messages to
text and caching the chat are worth reading. Its passage-finding approach comes
from an MIT-licensed project, so keep the credit in its `NOTICE.md` if any of
that code is reused.

## Sources, checked 2026-12-28

- [Anthropic Consumer Terms](https://www.anthropic.com/legal/consumer-terms)
- [Claude Code legal and compliance](https://code.claude.com/docs/en/legal-and-compliance): rules for third-party developers
- [Claude API pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- [API credits for Max, Ultra and Team plans](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers)
- [Prefilled desktop links](https://support.claude.com/en/articles/14729294-open-claude-desktop-with-a-link): official, desktop app only
- [Prefilled web links, tested November 2026](https://dev.to/davidgomezdev/how-to-open-chatgpt-claude-gemini-perplexity-and-mistral-with-a-prompt-from-a-link-tested-5db): third party
- [Subthread](https://chromewebstore.google.com/detail/subthread/ooocogogklmpjcddepimkhifhcocamcc)
