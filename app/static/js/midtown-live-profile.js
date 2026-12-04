export function createMidtownProfile(renderer, output) {
  const gl = renderer.getContext();
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const debug = gl.getExtension("WEBGL_debug_renderer_info");
  const hardware = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : "Unavailable";
  let first, start, previous, query, active = false, finished = false;
  const frame = [], cpu = [], gpu = [], resolutions = new Set();
  const round = n => Math.round(n*100)/100;
  const mean = values => values.reduce((sum,n)=>sum+n,0)/values.length;
  return {
    begin(time) {
      if (finished) return;
      first ??= time;
      if (time-first < 5000) return;
      start ??= time;
      resolutions.add(gl.drawingBufferWidth+"x"+gl.drawingBufferHeight);
      if (previous !== undefined) frame.push(time-previous);
      previous = time;
      if (!timer) return;
      if (query && gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)) {
        if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);
        gl.deleteQuery(query);
        query = null;
      }
      if (!query && frame.length%13 === 0) {
        query = gl.createQuery();
        gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
        active = true;
      }
    },
    end(time, cpuMs) {
      if (start === undefined || finished) return;
      if (active) {
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        active = false;
      }
      cpu.push(cpuMs);
      if (time-start < 60000) return;
      if (query) gl.deleteQuery(query);
      const sorted = frame.sort((a,b)=>a-b);
      const percentile = p => round(sorted[Math.ceil(sorted.length*p)-1]);
      output.dataset.profile = JSON.stringify({
        hardware, seconds:round((time-start)/1000), frames:frame.length,
        fps:round(1000/mean(frame)), low1:round(1000/mean(sorted.slice(-Math.ceil(frame.length*.01)))),
        meanMs:round(mean(frame)), p95Ms:percentile(.95), p99Ms:percentile(.99), maxMs:percentile(1),
        cpuMs:round(mean(cpu)), gpuMs:gpu.length ? round(mean(gpu)) : null, gpuSamples:gpu.length,
        resolutions:[...resolutions]
      });
      finished = true;
    }
  };
}
