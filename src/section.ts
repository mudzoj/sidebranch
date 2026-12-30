// The part of a reply around a passage, as the text sent with it. No DOM here.

export interface Section {
  /** The nearest heading before the passage, or nothing. */
  heading: string;
  /** The blocks on either side of the passage's own. */
  before: string;
  after: string;
  /** The block or blocks the passage is in. */
  own: string;
  /** About where in `own` the passage starts. */
  at: number;
  /** What comes just before the passage, where it occurs more than once in `own`. */
  follows: string | null;
}

/** About how many characters of the reply are sent, at most. */
const CAP = 1500;

/** The end of `text`, or all of it. */
const tail = (text: string, room: number) => (text.length <= room ? text : `...${text.slice(text.length - room)}`);
const head = (text: string, room: number) => (text.length <= room ? text : `${text.slice(0, room)}...`);

export function sectionText({ heading, before, own, after, at, follows }: Section): string {
  // The passage's own surroundings come first: a long block is cut to what is around it.
  const from = Math.max(0, Math.min(at - CAP / 2, own.length - CAP));
  const middle = head(from ? `...${own.slice(from)}` : own, from ? CAP + 3 : CAP);
  let room = CAP - middle.length;
  const title = heading.length <= room ? heading : '';
  room -= title.length;
  // Each side has half, and whatever the other doesn't need.
  const ahead = room > 0 && before ? tail(before, Math.max(Math.floor(room / 2), room - after.length)) : '';
  room -= ahead.length;
  const behind = room > 0 && after ? head(after, room) : '';
  return [
    "The highlighted passage is in this part of Claude's reply:",
    title,
    ahead,
    middle,
    behind,
    follows === null ? '' : `The highlighted one comes right after: "${follows}"`,
  ]
    .filter(Boolean)
    .join('\n\n');
}
