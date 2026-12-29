// Scoped to the shadow root, so these can't leak into the page, nor the page's into them.
export const styles = `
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
.card > :not(blockquote) {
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
.send {
  padding: 6px 10px;
  border-color: light-dark(#1a1a1a, #f2f2f2);
  background: light-dark(#1a1a1a, #f2f2f2);
  color: light-dark(#ffffff, #1a1a1a);
}
.problem {
  margin: 0;
  font-size: 12px;
  color: light-dark(#a11212, #ff9a9a);
}
.problem:empty {
  display: none;
}
.draft {
  flex-wrap: wrap;
}
.draft p {
  width: 100%;
}
.draft textarea {
  flex-basis: 100%;
  field-sizing: fixed;
  height: 120px;
  max-height: 40vh;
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
  border-left: 3px solid light-dark(#8a8a8a, #8f8f8f);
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
