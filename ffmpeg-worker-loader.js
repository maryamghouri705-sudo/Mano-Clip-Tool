// Same-origin module-worker bootstrap for FFmpeg.wasm.
// The actual FFmpeg worker and its relative modules are loaded from jsDelivr.
import('https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm/worker.js').catch(error => {
  self.postMessage({ type: 'error', data: { message: 'FFmpeg worker module could not load: ' + (error?.message || error) } });
});
