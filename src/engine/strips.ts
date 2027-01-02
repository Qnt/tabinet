// Learn how many pixels of each shader fit in a frame. A new context starts
// with fresh measurements, including the time it takes to hear from the GPU.
/** Rows of a shader nobody has timed yet. */
export const FIRST_ROWS = 16;
export function stripSizes() {
  const rate: Record<string, number> = {},
    compiled = new Set<string>();
  // How long an answer takes when nothing was drawn: a fence is asked about by a timer that the browser may hold back
  // to about 4 ms. The middle one of the last few, so that a single odd answer changes nothing.
  const quiet: number[] = [];
  let delay = 0;
  return {
    /** An answer with nothing drawn before it. */
    quiet(ms: number) {
      quiet.push(ms);
      if (quiet.length > 5) quiet.shift();
      delay = Math.min(5, [...quiet].sort((a, b) => a - b)[(quiet.length - 1) >> 1]);
    },
    rows(name: string, width: number, budget: number) {
      const known = rate[name];
      return known ? Math.max(4, Math.round((known * Math.min(6, budget)) / width)) : FIRST_ROWS;
    },
    record(name: string, width: number, rows: number, ms: number) {
      const was = rate[name];
      // The first strip can include shader compilation and earlier uploads.
      if (!was && ms > 12 && !compiled.has(name)) {
        compiled.add(name);
        return;
      }
      // A part always counts as drawing, should the delay be wrong.
      const now = (rows * width) / Math.max(0.3, ms * 0.15, ms - delay);
      // Nothing is known beyond what was drawn, so a strip grows at most fourfold.
      rate[name] = was ? Math.min(was * 4, was * 0.4 + now * 0.6) : Math.min(now, (rows * width * 4) / 6);
    },
  };
}
