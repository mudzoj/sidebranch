// Marks passages with the CSS Custom Highlight API, which leaves the page's own
// elements alone. How they look is in static/page.css.
import { findAnchor, stillAt, type Found } from './anchor.ts';
import { COLOURS } from './colours.ts';
import type { Thread } from './thread.ts';

/** Each colour in each of these ways is a highlight of its own. Later ones are drawn over earlier. */
const KINDS = ['thread', 'unread', 'open'] as const;

export function createHighlights() {
  /** Where each thread's passage was last found. */
  const found = new Map<Thread, Found>();
  let shown: Thread[] = [];

  return {
    /** Highlights these threads' passages and no others. Looks again only for the ones that moved. */
    paint(threads: Thread[], open: Thread | null): void {
      shown = threads;
      for (const thread of [...found.keys()]) if (!threads.includes(thread)) found.delete(thread);
      for (const thread of threads) {
        const last = found.get(thread);
        if (last && stillAt(last, thread.anchor)) continue;
        const now = findAnchor(thread.anchor);
        if (now) found.set(thread, now);
        else found.delete(thread);
      }
      const kindOf = (thread: Thread) => (thread === open ? 'open' : thread.unread ? 'unread' : 'thread');
      for (const [priority, kind] of KINDS.entries()) {
        for (let colour = 0; colour < COLOURS; colour++) {
          const name = `sidebranch-${kind}-${colour}`;
          const ranges = threads
            .filter((thread) => thread.colour === colour && kindOf(thread) === kind)
            .flatMap((thread) => found.get(thread)?.range ?? []);
          if (ranges.length) CSS.highlights.set(name, Object.assign(new Highlight(...ranges), { priority }));
          else CSS.highlights.delete(name);
        }
      }
    },
    where: (thread: Thread) => found.get(thread) ?? null,
    /** The thread whose highlight is under a point, the shortest if several are. */
    at(x: number, y: number, target: Element): Thread | null {
      const under = shown.filter((thread) => {
        const mark = found.get(thread);
        // Something lying over the reply takes the click for itself.
        if (!mark?.reply.contains(target)) return false;
        return [...mark.range.getClientRects()].some(
          (box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom,
        );
      });
      return under.sort((a, b) => a.anchor.text.length - b.anchor.text.length)[0] ?? null;
    },
  };
}
