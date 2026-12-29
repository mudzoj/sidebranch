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

export function describeContext(transcript: Transcript): string {
  const line = describeMessages(transcript);
  if (!transcript.messages.some((message) => message.omitted.length)) return line;
  // Only the sentences that end without one need a full stop before the next.
  return `${line}${line.endsWith('.') ? '' : '.'} Images and files aren't included.`;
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
export function describeThread(transcript: Transcript | null): string {
  if (!transcript?.messages.length) return "Doesn't include the chat.";
  const { messages, total } = transcript;
  const included = total !== null && messages.length < total ? `${messages.length} of ${count(total)}` : count(messages.length);
  return `Includes ${included} from when you started this thread.`;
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
