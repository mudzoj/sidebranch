// The settings page. It only asks the service worker, which holds the key.
import type { OptionsReply, OptionsRequest } from './messages.ts';
import { MODELS } from './models.ts';

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const form = find<HTMLFormElement>('save');
const input = find<HTMLInputElement>('key');
const saved = find('saved');
const said = find('said');
const remove = find<HTMLButtonElement>('remove');
const count = find('count');
const deleteAll = find<HTMLButtonElement>('delete-all');
const confirmBox = find('confirm');

const models = find('models');
for (const { id, name, about } of MODELS) {
  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = 'model';
  radio.id = id;
  radio.value = id;
  radio.setAttribute('aria-describedby', `${id}-about`);
  radio.addEventListener('change', () => void send({ action: 'model', model: id }));
  const label = document.createElement('label');
  label.htmlFor = id;
  label.textContent = name;
  const note = document.createElement('p');
  note.id = `${id}-about`;
  note.textContent = about;
  const row = document.createElement('div');
  row.className = 'model';
  row.append(radio, label, note);
  models.append(row);
}

type Action = OptionsRequest extends infer R ? (R extends unknown ? Omit<R, 'type'> : never) : never;

async function send(action: Action): Promise<void> {
  const reply: OptionsReply = await chrome.runtime.sendMessage({ type: 'sidebranch:options', ...action });
  saved.hidden = reply.ending === null;
  saved.textContent = reply.ending === null ? '' : `A key ending in ${reply.ending} is saved in this browser.`;
  remove.hidden = reply.ending === null;
  find<HTMLInputElement>(reply.model).checked = true;
  const { threads } = reply;
  count.textContent =
    threads === 0 ? 'No side threads are saved in this browser.'
    : `${threads} side ${threads === 1 ? 'thread is' : 'threads are'} saved in this browser.`;
  confirmBox.hidden = true;
  deleteAll.hidden = threads === 0;
  // Reading what there is says nothing, and leaves what was last said.
  if (action.action !== 'read') {
    said.textContent = reply.said ?? '';
    said.classList.toggle('failed', reply.failed === true);
  }
  if (action.action === 'save' && !reply.failed) input.value = '';
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  said.textContent = 'Checking the key...';
  void send({ action: 'save', key: input.value });
});

remove.addEventListener('click', () => void send({ action: 'remove' }));

/** Asks first: there is no getting them back. */
function confirming(asking: boolean) {
  confirmBox.hidden = !asking;
  deleteAll.hidden = asking;
  (asking ? find('delete-no') : deleteAll).focus();
}
deleteAll.addEventListener('click', () => confirming(true));
find('delete-no').addEventListener('click', () => confirming(false));
find('delete-yes').addEventListener('click', () => void send({ action: 'deleteThreads' }));
// Threads come and go in other tabs while this page is open.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void send({ action: 'read' });
});
void send({ action: 'read' });
