export function createNotice(text: string): HTMLElement {
  const element = document.createElement('div');
  element.className = 'notice';
  element.setAttribute('role', 'status');

  const message = document.createElement('p');
  message.textContent = text;

  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.textContent = 'Dismiss';
  dismiss.addEventListener('click', () => element.remove());

  element.append(message, dismiss);
  return element;
}
