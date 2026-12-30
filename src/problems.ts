// What went wrong, in words that say what to do. No DOM here.

export interface Problem {
  text: string;
  /** Whether asking again, unchanged, could help. */
  retry: boolean;
  /** Whether the settings page is where to fix it. */
  settings: boolean;
}

/** What the API, or the connection to it, said. */
export interface Failure {
  status?: number;
  type?: string | null;
  /** The API's own words. Only ever matched against, never shown: they can quote the request. */
  message?: string | null;
  code?: string | null;
  /** Whether the connection failed, so there is nothing from the API at all. */
  network?: boolean;
}

/** Said by a card left behind when the extension is reloaded or updated. */
export const UPDATED = 'Sidebranch was updated. Reload this page to continue.';

const problem = (text: string, { retry = false, settings = false } = {}): Problem => ({ text, retry, settings });

export const PROBLEMS = {
  key: problem("Anthropic didn't accept your API key. Check it in settings.", { settings: true }),
  browser: problem("Your Anthropic organisation doesn't allow requests from a browser. Use a key from another organisation or workspace.", { settings: true }),
  forbidden: problem("Your API key isn't allowed to do this. Check its workspace at platform.claude.com.", { settings: true }),
  model: problem("Your API key can't use this model. Choose another in settings.", { settings: true }),
  credits: problem('Your API account is out of credits, or at its spending limit. Add credits at platform.claude.com, then retry.', { retry: true }),
  rate: problem('Too many requests for your API key just now. Wait a moment, then retry.', { retry: true }),
  overloaded: problem('Claude is overloaded just now. Wait a moment, then retry.', { retry: true }),
  server: problem('Anthropic had a problem answering. Retry in a moment.', { retry: true }),
  network: problem("Couldn't reach Anthropic. Check your connection, then retry.", { retry: true }),
  tooLong: problem('This chat is too long for this model, and Sidebranch never trims it.'),
  other: problem("Anthropic couldn't take this request. Retry, or ask in your main chat.", { retry: true }),
  noKey: problem('There is no API key saved any more. Add one in settings.', { settings: true }),
  refusal: problem('Claude declined to answer this. Try asking another way.'),
  cutOff: problem('The answer hit the length limit and is cut off. Ask for something shorter.'),
  lost: problem('Lost contact with Sidebranch while answering. Retry.', { retry: true }),
  interrupted: problem('This answer was interrupted. Retry to ask again.', { retry: true }),
  updated: problem('Sidebranch was updated or reloaded. Reload this page to continue.'),
} satisfies Record<string, Problem>;

export function problemFrom({ status, type, message, code, network }: Failure): Problem {
  const said = message ?? '';
  if (network) return PROBLEMS.network;
  if (/CORS requests are not allowed/i.test(said)) return PROBLEMS.browser;
  if (status === 401 || type === 'authentication_error') return PROBLEMS.key;
  if (status === 402 || type === 'billing_error' || /credit balance|API usage limits/i.test(said) || /spend_limit/.test(code ?? '')) return PROBLEMS.credits;
  if (status === 403 || type === 'permission_error') return PROBLEMS.forbidden;
  if (status === 404 || type === 'not_found_error') return PROBLEMS.model;
  if (status === 413 || type === 'request_too_large' || /prompt is too long|context window/i.test(said)) return PROBLEMS.tooLong;
  if (status === 429 || type === 'rate_limit_error') return PROBLEMS.rate;
  if (status === 529 || type === 'overloaded_error') return PROBLEMS.overloaded;
  if ((status ?? 0) >= 500 || type === 'api_error' || type === 'timeout_error') return PROBLEMS.server;
  return PROBLEMS.other;
}
