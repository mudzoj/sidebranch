# sidebranch
Highlight any part of an AI reply, ask about it in a side thread, and come right back. Browser extension for Claude.

Unofficial: not made or endorsed by Anthropic. Desktop Chrome only.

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
