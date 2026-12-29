import type { FillProblem } from './composer.ts';
import { wholeDraft, type Draft } from './draft.ts';

const PROBLEMS: Record<FillProblem, string> = {
  unfilled: "Couldn't fill in your question. Copy it, then paste it into the message box.",
  partly: 'Only part of your question went in. Clear the message box, then copy it and paste it.',
  noChat: "If you don't see the earlier chat under your question, copy it and paste it in.",
  partChat: 'Only part of the earlier chat went in. Delete it from under your question, then copy it and paste it.',
};

export function createNotice(): HTMLElement {
  const element = document.createElement('div');
  element.className = 'notice';
  element.setAttribute('role', 'status');

  const message = document.createElement('p');
  message.textContent = "Sidebranch can't recognise replies here. Claude's layout may have changed.";

  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.textContent = 'Dismiss';
  dismiss.addEventListener('click', () => element.remove());

  element.append(message, dismiss);
  return element;
}

/** For a draft that couldn't be typed into the new chat. It is only copied if asked. */
export function createDraftNotice(problem: FillProblem, draft: Draft): HTMLElement {
  // With the question already in the box, only the chat is wanted again.
  const missing = problem === 'noChat' || problem === 'partChat' ? draft.chat! : wholeDraft(draft);
  const element = document.createElement('div');
  element.className = 'notice draft';
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-label', 'Sidebranch');

  const message = document.createElement('p');
  message.setAttribute('role', 'status');
  message.textContent = PROBLEMS[problem];

  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = 'Copy';
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.textContent = 'Dismiss';
  dismiss.addEventListener('click', () => element.remove());

  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(missing);
      message.textContent = 'Copied. Paste it into the message box.';
      copy.textContent = 'Copied';
    } catch {
      message.textContent = "Couldn't copy it. Select the text below and copy it yourself.";
      const text = document.createElement('textarea');
      text.readOnly = true;
      text.value = missing;
      text.setAttribute('aria-label', 'Your question and the chat');
      element.querySelector('textarea')?.remove();
      element.append(text);
      text.select();
    }
  });

  element.append(message, copy, dismiss);
  return element;
}
