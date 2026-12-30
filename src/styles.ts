// The colours that mark threads, the same as the highlights' in static/page.css.
const MARKS = ['234 88 12', '37 99 235', '22 163 74', '219 39 119', '147 51 234', '202 158 0'];

// Scoped to the shadow root, so these can't leak into the page, nor the page's into them.
export const styles = `
${MARKS.map((rgb, colour) => `[data-colour='${colour}'] {\n  --mark: rgb(${rgb});\n}`).join('\n')}
.swatch {
  display: inline-block;
  flex-shrink: 0;
  width: 10px;
  height: 10px;
  margin-right: 6px;
  border-radius: 3px;
  background: var(--mark);
}
.threads .swatch {
  margin: 0;
}
:host {
  all: initial;
  color-scheme: light dark;
  font: 14px/1.4 system-ui, sans-serif;
}
button {
  font: inherit;
  cursor: pointer;
  border: 1px solid light-dark(#8a8a8a, #8f8f8f);
  border-radius: 6px;
  background: light-dark(#ffffff, #2b2b2b);
  color: light-dark(#1a1a1a, #f2f2f2);
}
.ask {
  position: fixed;
  z-index: 2147483647;
  box-sizing: border-box;
  width: 52px;
  height: 36px;
  padding: 0;
  box-shadow: 0 2px 8px rgb(0 0 0 / 0.25);
}
.notice {
  position: fixed;
  z-index: 2147483647;
  top: 12px;
  right: 12px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 12px;
  width: min(360px, 100vw - 24px);
  padding: 10px 12px;
  border: 1px solid light-dark(#c8c8c8, #555555);
  border-radius: 10px;
  background: light-dark(#ffffff, #2b2b2b);
  color: light-dark(#1a1a1a, #f2f2f2);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.3);
}
.notice p {
  margin: 0;
}
.card {
  position: fixed;
  z-index: 2147483647;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: min(320px, 100vw - 8px);
  max-height: min(360px, 100vh - 8px);
  overflow: hidden auto;
  padding: 10px;
  border: 1px solid light-dark(#c8c8c8, #555555);
  border-radius: 10px;
  background: light-dark(#ffffff, #2b2b2b);
  color: light-dark(#1a1a1a, #f2f2f2);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.3);
}
.card > :not(blockquote, .answering) {
  flex-shrink: 0;
}
.compose {
  display: flex;
  align-items: flex-end;
  gap: 6px;
}
textarea {
  box-sizing: border-box;
  flex: 1;
  min-width: 0;
  /* Grows with what is typed, up to a few lines. */
  field-sizing: content;
  min-height: 2.3lh;
  max-height: 5lh;
  padding: 4px 8px;
  resize: none;
  font: inherit;
  border: 1px solid light-dark(#8a8a8a, #8f8f8f);
  border-radius: 6px;
  background: light-dark(#ffffff, #1f1f1f);
  color: light-dark(#1a1a1a, #f2f2f2);
}
.setup p {
  margin: 0 0 8px;
}
.send {
  padding: 6px 10px;
  border-color: light-dark(#1a1a1a, #f2f2f2);
  background: light-dark(#1a1a1a, #f2f2f2);
  color: light-dark(#ffffff, #1a1a1a);
}
.answering {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 4px;
  min-height: 80px;
}
.answering[hidden],
.answer[hidden],
.swatch[hidden],
.compose[hidden],
.setup[hidden],
button[hidden] {
  display: none;
}
.state {
  margin: 0;
  font-size: 12px;
  opacity: 0.75;
}
.state.unseen {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.log {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
}
.turn {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}
.turn:last-child {
  margin-bottom: 0;
}
.turn > button {
  align-self: flex-start;
  padding: 2px 8px;
  font-size: 12px;
}
.asked {
  align-self: flex-end;
  max-width: 85%;
  margin: 0;
  padding: 4px 10px;
  border-radius: 10px;
  background: light-dark(#ececec, #3d3d3d);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.note {
  margin: 0;
  font-size: 12px;
  opacity: 0.75;
}
.note:empty {
  display: none;
}
.answer {
  overflow-wrap: anywhere;
}
.context:empty,
.context[hidden] {
  display: none;
}
.send[aria-disabled='true'] {
  opacity: 0.5;
  cursor: default;
}
.answer > * {
  margin: 0 0 8px;
}
.answer > :last-child {
  margin-bottom: 0;
}
.answer h3,
.answer h4,
.answer h5,
.answer h6 {
  font-size: 1em;
}
.answer h3 {
  font-size: 1.15em;
}
.answer p {
  white-space: pre-line;
}
.answer li p,
.answer .quoted p {
  margin: 0 0 4px;
}
.answer ul,
.answer ol {
  padding-left: 20px;
}
.answer .quoted {
  margin: 0 0 8px;
  padding-left: 10px;
  border-left: 3px solid light-dark(#c8c8c8, #555555);
}
.answer a {
  color: light-dark(#0b57d0, #a8c7fa);
}
.answer code {
  font: 12px/1.45 ui-monospace, monospace;
}
.answer pre {
  margin: 0;
  padding: 8px;
  overflow-x: auto;
  border-radius: 6px;
  background: light-dark(#f2f2f2, #1a1a1a);
}
.code > button {
  display: block;
  margin: 0 0 2px auto;
  padding: 1px 8px;
  font-size: 12px;
}
.table {
  overflow-x: auto;
}
.answer table {
  border-collapse: collapse;
}
.answer th,
.answer td {
  padding: 2px 8px;
  border: 1px solid light-dark(#c8c8c8, #555555);
}
.card.answered {
  width: min(440px, 100vw - 8px);
}
/* The passage makes room for the answer, and opens again when clicked. */
.card.answered blockquote {
  flex-shrink: 0;
}
.card.answered blockquote:not(:focus) {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.card.answered blockquote:focus {
  max-height: 6lh;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.actions button {
  padding: 3px 10px;
  font-size: 12px;
}
.side {
  position: fixed;
  z-index: 2147483647;
  padding: 6px 12px;
  box-shadow: 0 2px 8px rgb(0 0 0 / 0.25);
}
.threads {
  position: fixed;
  z-index: 2147483647;
  box-sizing: border-box;
  width: min(320px, 100vw - 8px);
  max-height: min(400px, 100vh - 8px);
  overflow: auto;
  padding: 6px;
  border: 1px solid light-dark(#c8c8c8, #555555);
  border-radius: 10px;
  background: light-dark(#ffffff, #2b2b2b);
  color: light-dark(#1a1a1a, #f2f2f2);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.3);
}
.threads ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.threads li {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 0;
}
.threads li > button {
  padding: 4px 8px;
  font-size: 12px;
}
.threads li > .entry {
  flex: 1;
  min-width: 0;
  text-align: left;
  font-size: 14px;
}
.entry span {
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.snippet {
  font-size: 12px;
  opacity: 0.75;
}
.gone {
  flex: 1;
  font-size: 12px;
  opacity: 0.75;
}
.problem {
  margin: 0;
  font-size: 12px;
  color: light-dark(#a11212, #ff9a9a);
}
.problem:empty {
  display: none;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
blockquote {
  min-height: 0;
  margin: 0;
  padding: 4px 0 4px 10px;
  overflow: auto;
  overscroll-behavior: contain;
  border-left: 3px solid var(--mark, light-dark(#8a8a8a, #8f8f8f));
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.context {
  margin: 0;
  font-size: 12px;
  opacity: 0.75;
}
.context:empty {
  display: none;
}
`;
