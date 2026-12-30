# sidebranch
Highlight any part of an AI reply, ask about it in a side thread, and come right back. Browser extension for Claude.

Unofficial: not made or endorsed by Anthropic. Desktop Chrome only.

## Using it

Highlight part of a reply and click **Ask**. An explanation appears beside the
text at once, and you can ask follow-ups or your own question. Each new Ask is a
request billed to your key.

Each thread has its own colour, on its highlight, its card and in the list.

You need your own Anthropic API key. The first card offers to add it, or click
the Sidebranch icon in Chrome's toolbar. Use a separate key with a spending
limit: it is stored unencrypted in your browser, and API use is billed to it.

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
