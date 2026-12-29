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

/** A message of either side. Its text is whatever is inside. */
export const MESSAGE = `${REPLY}, ${USER_MESSAGE}`;
/** The `article` around a message carries the count and position. Position counts from 1. */
export const ARTICLE = 'article[data-message-position]';
export const MESSAGE_POSITION = 'data-message-position';
export const MESSAGE_COUNT = 'data-message-count';
/** A row of the message list. Its index counts from 0, assumed to be one row per message. */
export const ROW = '[data-testid="transcript-row"]';
export const ROW_INDEX = 'data-index';
/** Typeset maths, and where it keeps its source. Assumed to be KaTeX. */
export const MATHS = '.katex';
export const DISPLAY_MATHS = '.katex-display';
export const MATHS_SOURCE = 'annotation[encoding="application/x-tex"]';
/** Inside a message but not part of it: controls, decoration and our own elements. */
export const NOT_CONTENT =
  'button, [role="button"], [role="toolbar"], [aria-hidden="true"], script, style, noscript, template, svg, input, select, textarea, sidebranch-root';
/** "true" while a reply streams. Assumed: only "false" has been seen. */
export const STREAMING = 'data-is-streaming';
/** Pictures and files in a message, which aren't sent. All assumed, not measured. */
export const IMAGE = 'img, video, canvas';
export const FILE = '[data-testid="file-thumbnail"]';
/** Where a picture is only decoration, such as a site's icon beside a link. */
export const DECORATION = 'a, [aria-hidden="true"]';
/** The new chat's message box. Assumed to be ProseMirror; not measured. */
export const COMPOSER = '.ProseMirror[contenteditable="true"]';
/** What to take for the message box failing that. Not measured. */
export const COMPOSER_FALLBACK = 'main [contenteditable="true"][role="textbox"]';
/** The part of the page around the box where its attachments show. Not measured. */
export const ATTACHMENT_AREA = 'fieldset, form';
/** What a long paste may be turned into. Not measured. */
export const ATTACHMENT = `${FILE}, [data-testid*="attachment" i]`;
/** How a code block names its language. Assumed, as is the label shown above it. */
export const LANGUAGE_CLASS = /(?:^|\s)language-([\w+#.-]+)/;
/** What the side threads button must never cover: Claude's controls and message box. */
export const CONTROLS =
  'button, [role="button"], a[href], input, select, textarea, [contenteditable="true"], [role="toolbar"], header, nav, form, fieldset';
/** Text inside a message that a passage is never matched against. */
export const NOT_ANCHORED = 'button, [role="button"], [role="toolbar"], script, style, noscript, template, select, textarea, input, sidebranch-root';
