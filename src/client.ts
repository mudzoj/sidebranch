// The only code that talks to Anthropic. It runs in the service worker.
import Anthropic from '@anthropic-ai/sdk';
import type { Failure } from './problems.ts';

/** The longest a retry is waited for before the user is told instead, in seconds. */
const PATIENCE_S = 5;

/** `fetch`, telling the SDK not to sit through a long wait before retrying. */
async function impatient(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (!(Number(response.headers.get('retry-after')) > PATIENCE_S)) return response;
  const headers = new Headers(response.headers);
  headers.set('x-should-retry', 'false');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export const createClient = (apiKey: string) =>
  new Anthropic({
    apiKey,
    baseURL: 'https://api.anthropic.com',
    // The user's own key, in their own browser, where no page can reach it.
    dangerouslyAllowBrowser: true,
    maxRetries: 1,
    fetch: impatient,
    // Its logs would put the chat in the console.
    logLevel: 'off',
  });

/** What a thrown error says about what went wrong. */
export function failureOf(error: unknown): Failure {
  if (error instanceof Anthropic.APIConnectionError) return { network: true };
  if (error instanceof Anthropic.APIError) {
    return { status: error.status, type: error.type, message: error.apiMessage, code: error.errorCode };
  }
  // A connection that drops mid-stream surfaces as the runtime's own error.
  return error instanceof TypeError ? { network: true } : {};
}

/** Lists the models, which is free, to see whether the key is good. */
export async function checkKey(apiKey: string): Promise<void> {
  await createClient(apiKey).models.list({ limit: 1 });
}
