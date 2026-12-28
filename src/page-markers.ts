// Everything Sidebranch assumes about claude.ai's page. See docs/plan.md.
export const REPLY = '[data-testid="assistant-message"]';
/** Places where text is being written, which are never a passage to ask about. */
export const EDITABLE = 'input, textarea, [contenteditable]:not([contenteditable="false"])';
/** The message list. The element that scrolls is its parent. */
export const TRANSCRIPT = '[data-testid="transcript-list"]';
/** Claude's own selection toolbar (and any other toolbar), which we must not cover. */
export const TOOLBAR = '[role="toolbar"]';
export const USER_MESSAGE = '[data-testid="user-message"]';
/** The path of an existing chat. A new, empty one is elsewhere. */
export const CHAT_PATH = /^\/chat\//;
/** Navigation around the chat. That it looks like this is assumed, not measured. */
export const SIDEBAR = 'nav, aside, [role="navigation"]';
/** Something that says the page is still loading. Assumed, not measured. */
export const BUSY = '[aria-busy="true"]';
