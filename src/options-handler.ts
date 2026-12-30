// What the settings page asks of the service worker.
import { checkKey, failureOf } from './client.ts';
import type { OptionsReply, OptionsRequest, OptionsState } from './messages.ts';
import { MODELS } from './models.ts';
import { PROBLEMS, problemFrom } from './problems.ts';
import { readKey, readModel, removeKey, storeKey, storeModel } from './settings.ts';
import { announce, countThreads, deleteAllThreads } from './store.ts';

/** The state for the settings page. The key itself never goes back to it. */
async function state(): Promise<OptionsState> {
  const key = await readKey();
  return { ending: key === null ? null : key.slice(-4), model: await readModel(), threads: await countThreads() };
}

export async function handleOptions(request: OptionsRequest): Promise<OptionsReply> {
  if (request.action === 'read') return state();
  if (request.action === 'model') {
    await storeModel(request.model);
    const { name } = MODELS.find((model) => model.id === request.model)!;
    return { ...(await state()), said: `Now answering with ${name}.` };
  }
  if (request.action === 'deleteThreads') {
    try {
      await deleteAllThreads();
    } catch {
      return { ...(await state()), failed: true, said: "Couldn't delete the side threads. Try again." };
    }
    void announce();
    return { ...(await state()), said: 'Side threads deleted.' };
  }
  if (request.action === 'remove') {
    await removeKey();
    return { ...(await state()), said: 'Key removed.' };
  }
  const key = request.key.trim();
  const refused = async (why: string) => ({ ...(await state()), failed: true, said: `${why} Nothing was saved.` });
  // Anything else couldn't go in a header, and the error for that would quote it.
  if (!/^[\x21-\x7e]{1,500}$/.test(key)) return refused("That doesn't look like an API key.");
  try {
    await checkKey(key);
  } catch (error) {
    const problem = problemFrom(failureOf(error));
    return refused(problem === PROBLEMS.key ? "Anthropic didn't accept that key. Check that you copied all of it." : problem.text);
  }
  await storeKey(key);
  return { ...(await state()), said: 'Saved. The key works. Go back to your chat to ask.' };
}
