# sidebranch
Highlight any part of an AI reply, ask about it in a side thread, and come right back. Browser extension for Claude.

Unofficial: not made or endorsed by Anthropic. Desktop Chrome only.

## Using it

Highlight part of a reply, click **Ask** and type your question.

- **Without setup:** it opens in a new Claude chat with everything typed in, for
  you to send.
- **With your own Anthropic API key:** the answer appears beside the text, and
  you can ask follow-ups. Click the Sidebranch icon in Chrome's toolbar to add a
  key. Use a separate one with a spending limit: it is stored unencrypted in
  your browser, and API use is billed to it.

Threads are saved only in your browser, unencrypted. See the
[draft privacy policy](docs/privacy-policy.md).

## Build, load and test

Needs Node 24.

```sh
npm install
npx playwright install chromium   # once, for the browser tests
npm run build                     # writes the extension to dist/
npm test                          # typecheck, unit tests, browser tests
```

To use it, open `chrome://extensions`, turn on Developer mode, choose
**Load unpacked** and pick the `dist` folder. Reload any open claude.ai tab.

The browser tests run the built extension in Playwright's Chromium against a
made-up page served as `https://claude.ai`. The real site is never contacted.
