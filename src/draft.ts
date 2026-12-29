// What is put in the new chat's message box. No DOM here.
import type { Message, Transcript } from './transcript.ts';

const SPEAKER = { user: 'User', assistant: 'Claude' };

const quoted = (text: string) => text.replace(/^/gm, '> ').replace(/> $/gm, '>');

/**
 * The dashes around a speaker's name: as many as it takes for no line of the chat
 * to be mistaken for the start of a message.
 */
function rule(messages: Message[]): string {
  const lookalikes = messages.flatMap((message) => message.text.match(/^-{3,}(?= (User|Claude) )/gm) ?? []);
  return '-'.repeat(Math.max(2, ...lookalikes.map((dashes) => dashes.length)) + 1);
}

function leftOutNote(omitted: Message['omitted']): string {
  const names = omitted.map((kind) => (kind === 'image' ? 'an image' : 'a file')).join(' and ');
  return `[${names[0]!.toUpperCase()}${names.slice(1)} ${omitted.length > 1 ? 'were' : 'was'} here, not included]`;
}

function section(message: Message, dashes: string): string {
  return [
    `${dashes} ${SPEAKER[message.role]} ${dashes}`,
    message.text,
    message.omitted.length ? leftOutNote(message.omitted) : '',
    message.streaming ? '[This reply was still being written]' : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/** The chat, honest about what isn't in it. */
function context({ messages, total }: Transcript): string[] {
  const gapped = messages.some((message, i) => message.position !== (messages[i - 1]?.position ?? 0) + 1);
  const missing = total === null ? gapped : messages.length < total;
  const count = messages.length === 1 ? '1 message' : `${messages.length} messages`;
  let extent = count;
  if (total !== null && missing) extent = `${messages.length} of ${total} messages`;
  else if (total === null && !missing) extent = `the ${count} that were loaded`;
  const caveats = [
    'text only',
    total === null && !missing ? 'there may be more' : '',
    missing ? (total === null ? 'some are missing' : 'the rest are missing') : '',
    messages.some((message) => message.omitted.length) ? 'images and files are left out' : '',
    messages.at(-1)!.streaming ? 'the last reply was still being written' : '',
  ].filter(Boolean);

  const dashes = rule(messages);
  const gap = '[Messages missing here]';
  const written = messages.flatMap((message, i) => {
    const follows = message.position === (messages[i - 1]?.position ?? 0) + 1;
    return [...(missing && !follows ? [gap] : []), section(message, dashes)];
  });
  if (total !== null && messages.at(-1)!.position < total) written.push(gap);
  return [`Here is that chat so far, for context (${caveats.length ? `${extent}, ${caveats.join('; ')}` : extent}):`, ...written];
}

/**
 * What goes into the new chat, in two parts, so that the question stays in sight
 * even if Claude turns the long one into an attachment.
 */
export interface Draft {
  /** The question and the passage it is about. */
  ask: string;
  /** The earlier chat, or null if none of it could be read. */
  chat: string | null;
}

/** The chat as text, or null if none of it could be read. */
export const chatText = (transcript: Transcript | null): string | null =>
  transcript?.messages.length ? context(transcript).join('\n\n') : null;

export function buildDraft(question: string, passage: string, transcript: Transcript | null): Draft {
  const chat = chatText(transcript);
  const ask = [
    // First, so that it is what the user sees at the top.
    question.trim(),
    "I'm asking about this part of an earlier chat:",
    quoted(passage),
    chat ? "I've included that earlier chat with this message, for context." : "I couldn't include the rest of that chat.",
  ].join('\n\n');
  return { ask, chat };
}

/** Both parts as one text, for copying. */
export const wholeDraft = ({ ask, chat }: Draft) => (chat === null ? ask : `${ask}\n\n${chat}`);
