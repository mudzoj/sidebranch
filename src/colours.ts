// Which colour marks a thread. The colours themselves are in styles.ts and static/page.css.

export const COLOURS = 6;

/** The least used of the colours, the lowest if several are. */
export function chooseColour(used: number[]): number {
  const uses = Array.from({ length: COLOURS }, (_, colour) => used.filter((other) => other === colour).length);
  return uses.indexOf(Math.min(...uses));
}
