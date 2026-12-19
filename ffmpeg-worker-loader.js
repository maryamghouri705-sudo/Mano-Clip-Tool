// Same-origin module-worker bootstrap for FFmpeg.wasm.
// Import the official worker as an ES module so its relative imports resolve on jsDelivr.
import('https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm/worker.js');
