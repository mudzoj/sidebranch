// The chat as the text that is sent with a question. No DOM here.
import { chooseMessages, type Message, type Transcript } from './transcript.ts';

const SPEAKER = { user: 'User', assistant: 'Claude' };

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

/** The chat, or what of it goes with a passage in the message at `at`, honest about what isn't there. */
function context({ messages: seen, total }: Transcript, at: number | null): string[] {
  const messages = chooseMessages(seen, at);
  const trimmed = messages.length < seen.length;
  const gapped = seen.some((message, i) => message.position !== (seen[i - 1]?.position ?? 0) + 1);
  const missing = total === null ? gapped : seen.length < total;
  const count = messages.length === 1 ? '1 message' : `${messages.length} messages`;
  let extent = count;
  if (total !== null && (missing || trimmed)) extent = `${messages.length} of ${total} messages`;
  else if (total === null && !missing && !trimmed) extent = `the ${count} that were loaded`;
  let rest = total === null ? 'some are missing' : 'the rest are missing';
  if (trimmed) rest = total === null ? 'some are missing' : 'the rest are missing or left out to keep this short';
  if (trimmed && !missing) rest = 'others are left out to keep this short';
  if (trimmed && missing && total === null) rest = 'some are missing and others left out to keep this short';
  const caveats = [
    'text only',
    total === null && !missing ? 'there may be more' : '',
    missing || trimmed ? rest : '',
    messages.some((message) => message.omitted.length) ? 'images and files are left out' : '',
    messages.at(-1)!.streaming ? 'the last reply was still being written' : '',
  ].filter(Boolean);

  const dashes = rule(messages);
  const read = new Set(seen.map((message) => message.position));
  /** What to say of the messages between the positions `after` and `before`, neither included. */
  const gap = (after: number, before: number) => {
    const between = seen.filter(({ position }) => position > after && position < before).length;
    let unread = false;
    for (let position = after + 1; position < before && !unread; position++) unread = !read.has(position);
    return [
      ...(between ? ['[Messages left out here to keep this short]'] : []),
      ...(unread ? ['[Messages missing here]'] : []),
    ];
  };
  const written = messages.flatMap((message, i) => [
    ...gap(messages[i - 1]?.position ?? 0, message.position),
    section(message, dashes),
  ]);
  const last = messages.at(-1)!.position;
  // Past the last one seen, only a total says there is anything.
  written.push(...gap(last, (total ?? seen.at(-1)!.position) + 1));
  return [`Here is that chat so far, for context (${caveats.length ? `${extent}, ${caveats.join('; ')}` : extent}):`, ...written];
}

/** The chat as text, or null if none of it could be read. */
export const chatText = (transcript: Transcript | null, at: number | null = null): string | null =>
  transcript?.messages.length ? context(transcript, at).join('\n\n') : null;
