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
