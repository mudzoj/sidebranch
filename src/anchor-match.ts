// Finding a passage again in a message's text. No DOM here.
import type { Anchor } from './thread.ts';

/** How much of what surrounds a passage is kept. */
const CONTEXT = 32;
/** With one side of the surroundings changed, how much must still agree. */
const ENOUGH = 16;

export const anchorAt = (full: string, start: number, length: number, position: number | null): Anchor => ({
  position,
  text: full.slice(start, start + length),
  prefix: full.slice(Math.max(0, start - CONTEXT), start),
  suffix: full.slice(start + length, start + length + CONTEXT),
  start,
});

/** Where `anchor`'s passage begins in `full`, or null unless there is no doubt. */
export function findInText(full: string, { text, prefix, suffix, start }: Anchor): number | null {
  if (!text) return null;
  const both: number[] = [];
  const one: number[] = [];
  for (let i = full.indexOf(text); i !== -1; i = full.indexOf(text, i + 1)) {
    const end = i + text.length;
    // No prefix or suffix means the passage was at the start or end of the message.
    const before = prefix ? full.slice(Math.max(0, i - prefix.length), i) === prefix : i === 0;
    const after = suffix ? full.slice(end, end + suffix.length) === suffix : end === full.length;
    const agreed = (before ? prefix.length : 0) + (after ? suffix.length : 0);
    if (before && after) both.push(i);
    else if ((before || after) && agreed + text.length >= ENOUGH) one.push(i);
  }
  const found = both.length ? both : one;
  if (found.length === 1) return found[0]!;
  return found.includes(start) ? start : null;
}
