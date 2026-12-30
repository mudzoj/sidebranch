// What has been read of a chat, and what to tell the user about it. No DOM here.

export interface Message {
  /** Counted from 1. */
  position: number;
  role: 'user' | 'assistant';
  text: string;
  streaming: boolean;
  /** What the message holds besides text, which isn't included. */
  omitted: ('image' | 'file')[];
}

export interface Transcript {
  /** In order of position. */
  messages: Message[];
  /** How many messages the chat has, or null if the page doesn't say. */
  total: number | null;
}

/** About how many characters of a chat are sent, at most. */
const BUDGET = 60_000;
/** What a message costs beside its own text, for the line that says who spoke. */
const HEADING = 30;

/**
 * Which messages to send about a passage in the message at `at`, or in the last
 * one if that isn't known. A chat within the budget goes whole. Otherwise that
 * message and the user's before it always go, then the chat's first, then those
 * nearest, for as long as they fit.
 */
export function chooseMessages(messages: Message[], at: number | null): Message[] {
  const cost = (message: Message) => message.text.length + HEADING;
  if (messages.reduce((sum, message) => sum + cost(message), 0) <= BUDGET) return messages;
  const found = messages.findIndex((message) => message.position >= (at ?? Infinity));
  const here = found === -1 ? messages.length - 1 : found;
  const chosen = new Set<Message>();
  let spent = 0;
  const take = (message: Message) => {
    if (chosen.has(message)) return;
    chosen.add(message);
    spent += cost(message);
  };
  const fits = (message: Message) => chosen.has(message) || spent + cost(message) <= BUDGET;
  take(messages[here]!);
  const asked = messages.slice(0, here).findLast((message) => message.role === 'user');
  if (asked) take(asked);
  if (fits(messages[0]!)) take(messages[0]!);
  // Outwards, a step to each side in turn, until that side has something too long.
  const open = { [-1]: true, [1]: true };
  for (let step = 1; step < messages.length; step++) {
    for (const side of [-1, 1] as const) {
      const message = messages[here + side * step];
      if (!open[side] || !message) continue;
      if (fits(message)) take(message);
      else open[side] = false;
    }
  }
  return messages.filter((message) => chosen.has(message));
}

const count = (n: number) => `${n} ${n === 1 ? 'message' : 'messages'}`;

/** Which way to scroll for the missing messages. */
function direction(messages: Message[], total: number): string {
  if (!messages.length) return 'through the chat';
  const first = messages[0]!.position;
  const last = messages.at(-1)!.position;
  const gapsBetween = messages.length < last - first + 1;
  if (!gapsBetween && last === total) return 'up';
  if (!gapsBetween && first === 1) return 'down';
  return 'through the chat';
}

/** What would be sent with a first question about a passage in the message at `at`. */
export function describeContext(transcript: Transcript, at: number | null = null): string {
  const sent = chooseMessages(transcript.messages, at);
  const line = sent.length < transcript.messages.length ? describeTrimmed(transcript, sent) : describeMessages(transcript);
  if (!transcript.messages.some((message) => message.omitted.length)) return line;
  // Only the sentences that end without one need a full stop before the next.
  return `${line}${line.endsWith('.') ? '' : '.'} Images and files aren't included.`;
}

/** How many of a long chat are sent, and which. */
function nearest(sent: Message[]): string {
  // The first message, when it goes along from further off.
  const apart = sent.length > 1 && sent[0]!.position === 1 && sent[1]!.position > 2;
  return apart ? `the first message and the ${sent.length - 1} nearest your highlight` : `the ${count(sent.length)} nearest your highlight`;
}

function describeTrimmed({ messages, total }: Transcript, sent: Message[]): string {
  if (total === null) return `Includes ${nearest(sent)}, of ${messages.length} loaded so far.`;
  const unread = total - messages.length;
  const line = `Includes ${nearest(sent)}, of ${total}.`;
  if (unread <= 0) return line;
  const way = direction(messages, total);
  return `${line} Others are left out for length, and ${unread} ${unread === 1 ? "hasn't" : "haven't"} loaded (scroll ${way}).`;
}

function describeMessages({ messages, total }: Transcript): string {
  if (!messages.length && total === null) return 'No messages from this chat could be read.';
  if (total !== null && messages.length < total) {
    return `Includes ${messages.length} of ${count(total)}. Scroll ${direction(messages, total)} to include more.`;
  }
  if (total === null) {
    const first = messages[0]!.position;
    const span = messages.at(-1)!.position - first + 1;
    if (first > 1 || messages.length < span) {
      // With no total, only what lies before the last one seen is known to exist.
      const way = messages.length === span ? 'up' : 'through the chat';
      return `Includes ${count(messages.length)}. Some are missing. Scroll ${way} to include more.`;
    }
    const loaded = messages.length === 1 ? 'message' : count(messages.length);
    return `Includes the ${loaded} loaded so far, text only`;
  }
  return `Includes ${count(messages.length)}, text only`;
}

/** What a thread keeps sending: the chat as it was when the thread started. */
export function describeThread(transcript: Transcript | null, at: number | null = null): string {
  if (!transcript?.messages.length) return "Doesn't include the chat.";
  const { messages, total } = transcript;
  const sent = chooseMessages(messages, at);
  const when = 'when you started this thread';
  if (total === null) {
    const loaded = messages.length === 1 ? 'message' : count(messages.length);
    const included =
      sent.length < messages.length ? `${nearest(sent)}, of the ${messages.length} loaded` : `the ${loaded} loaded`;
    return `Includes ${included} ${when}. There may be more.`;
  }
  if (sent.length < messages.length) {
    const unread = total - messages.length;
    const line = `Includes ${nearest(sent)}, of ${total}, from ${when}.`;
    return unread > 0 ? `${line} Some are left out for length, and ${unread} had not loaded.` : line;
  }
  const included = messages.length < total ? `${messages.length} of ${count(total)}` : count(messages.length);
  return `Includes ${included} from ${when}.`;
}

/** The messages of one chat, as far as they have been seen. */
export function createMemory() {
  const seen = new Map<number, Message>();
  let total: number | null = null;
  return {
    /** `count` is what the page now says the chat holds, or null if it doesn't. */
    add(messages: Message[], count: number | null): void {
      for (const message of messages) seen.set(message.position, message);
      total = count ?? total;
      for (const position of seen.keys()) if (total !== null && position > total) seen.delete(position);
    },
    clear(): void {
      seen.clear();
      total = null;
    },
    transcript(): Transcript {
      return { messages: [...seen.values()].sort((a, b) => a.position - b.position), total };
    },
  };
}
