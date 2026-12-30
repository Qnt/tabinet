// Learn how many pixels of each shader fit in a frame. A new context starts
// with fresh measurements, including the time it takes to hear from the GPU.
export function stripSizes() {
  const rate: Record<string, number> = {};
  let latency = 0;
  return {
    rows(name: string, width: number, budget: number) {
      const pixels = (rate[name] || 0) * Math.min(6, budget + latency);
      return Math.max(4, Math.round(pixels / width));
    },
    record(name: string, width: number, rows: number, ms: number) {
      // Even four rows can take longer to report than a 2 ms slice. Allow
      // for part of that delay, keeping at least 30% as actual drawing time.
      if (rows <= 8 && ms < 5) latency = Math.min(3, ms * 0.7);
      const was = rate[name];
      // The first strip can include shader compilation and earlier uploads.
      if (!was && ms > 6) return;
      const now = (rows * width) / Math.max(0.3, ms);
      rate[name] = !was ? now : Math.min(was * 3, was * 0.4 + now * 0.6);
    },
  };
}
