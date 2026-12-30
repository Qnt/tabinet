// Frames a second and the time of the processor and the graphics card. Measures only while the readings are open.
export function createMeter(gl: WebGL2RenderingContext, button: HTMLElement | null, text: HTMLElement) {
  let open = false,
    gaps: number[] = [],
    cpu: number[] = [],
    gpu: number[] = [],
    born: { fps: number; worst: number } | null = null,
    first: number[] = [],
    wait: WebGLQuery[] = [],
    timer: ReturnType<typeof setInterval> | undefined,
    seen = 0;
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const mid = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1],
    num = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 1 }),
    keep = (a: number[], v: number) => {
      a.push(v);
      if (a.length > 90) a.shift();
    };
  const poll = () => {
    while (wait.length && gl.getQueryParameter(wait[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = wait.shift() as WebGLQuery;
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) keep(gpu, gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(q);
    }
  };
  const write = () => {
    poll();
    const rest = performance.now() - seen > 300;
    // biome-ignore lint/performance/useDomNodeTextContent: the lines have to stay lines
    text.innerText = [
      rest ? 'Now: at rest, no frames drawn' : `Now: ${Math.round(1000 / mid(gaps))} frames per second`,
      born
        ? `Creation: ${born.fps} frames per second, longest frame ${num(born.worst)} ms`
        : 'Creation: make a card to measure it',
      gpu.length
        ? `Graphics: ${num(mid(gpu))} ms per frame`
        : ext
          ? 'Graphics: waiting for frames'
          : 'Graphics: not reported by this browser',
      cpu.length ? `Processor: ${num(mid(cpu))} ms per frame` : '',
    ]
      .filter(Boolean)
      .join('\n');
  };
  if (button)
    button.onclick = () => {
      open = !open;
      button.setAttribute('aria-pressed', String(open));
      text.hidden = !open;
      clearInterval(timer);
      if (open) {
        gaps = [];
        cpu = [];
        gpu = [];
        write();
        timer = setInterval(write, 400);
      }
    };
  return {
    stop() {
      clearInterval(timer);
    },
    start(): WebGLQuery | null {
      if (!open || !ext || wait.length > 6) return null;
      const q = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      return q;
    },
    end(q: WebGLQuery | null, gap: number, spent: number, forming: boolean, at: number) {
      if (q) {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        wait.push(q);
      }
      seen = performance.now();
      if (forming && at > 40) first.push(gap);
      else if (first.length) {
        if (first.length > 8)
          born = {
            fps: Math.round(1000 / (first.reduce((a, b) => a + b) / first.length)),
            worst: Math.max(...first),
          };
        first = [];
      }
      if (!open) return;
      keep(gaps, gap);
      keep(cpu, spent);
    },
  };
}
