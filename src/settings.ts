// The key and the choice of model, kept by the service worker.

/**
 * Keeps content scripts, and so anything that gets at a page, out of local
 * storage. Run at every start of the worker; nothing is read or stored until it
 * has taken effect, and nothing at all if it can't.
 */
// Inside a function, so that a Chrome without it fails these calls and nothing else.
export const closed = (async () => chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }))();
closed.catch(() => {});

import { DEFAULT_MODEL, isModelId, type ModelId } from './models.ts';

interface Stored {
  apiKey?: string;
  model?: string;
}

export async function readModel(): Promise<ModelId> {
  await closed;
  const { model } = await chrome.storage.local.get<Stored>('model');
  return isModelId(model) ? model : DEFAULT_MODEL;
}

export async function storeModel(model: ModelId): Promise<void> {
  await closed;
  await chrome.storage.local.set({ model } satisfies Stored);
}

export async function readKey(): Promise<string | null> {
  await closed;
  return (await chrome.storage.local.get<Stored>('apiKey')).apiKey ?? null;
}

export async function removeKey(): Promise<void> {
  await closed;
  await chrome.storage.local.remove('apiKey');
}

export async function storeKey(apiKey: string): Promise<void> {
  await closed;
  await chrome.storage.local.set({ apiKey } satisfies Stored);
}
