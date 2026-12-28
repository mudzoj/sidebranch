# Sidebranch

Highlight any part of a Claude reply, ask about it in a side thread, and come right back. A browser extension for claude.ai.

- **Highlight** text in any reply and click **Ask**. A card opens beside it, and the main chat doesn't move.
- **Every question carries the whole chat as it stands now**, both your messages and Claude's, plus the passage you highlighted.
- **Close the card** and the highlight stays. Click it to reopen the thread, even after a reload.

## Two ways to get answers

| | No key | With an Anthropic API key |
|---|---|---|
| Where the answer appears | A new Claude chat, which opens with your question filled in. You press send. | In the card, beside the text |
| Cost | Your normal Claude plan | Billed to your API account, separately from your plan |
| Long chats | The chat is copied for you to paste in once | Sent automatically |

## Install

1. Get the `dist` folder: unzip a release, or run `npm install && npm run build`.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder.
4. Reload any open claude.ai tabs.

Needs Chrome, Edge, Brave or another Chromium browser, version 120 or later. To add an API key, click the Sidebranch icon in the toolbar.

## Privacy

There is no Sidebranch server and no analytics. Your key and threads stay in this browser's extension storage, which web pages can't read. When you ask with a key, the chat text goes straight to Anthropic's API. The extension only runs on claude.ai and never uses your Claude login.

## Limits

- Only text is carried over, not images, uploaded files, project knowledge or Claude's memory.
- It reads the messages loaded on the page. The card shows how many it has; if that looks low, scroll up to load older ones.
- Threads don't sync between devices, and removing the extension deletes them.
- If claude.ai changes its page, `src/lib/transcript.js` is the file to update.

## Develop

```bash
npm install
npm run build      # dist/
npm run test:unit
npm run test:e2e   # real extension in Chromium, stand-in Claude page and API; needs Playwright
```

Sidebranch is an independent project. It isn't affiliated with or endorsed by Anthropic. Third-party notices are in [NOTICE.md](NOTICE.md).
