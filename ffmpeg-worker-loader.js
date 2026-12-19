// Same-origin module-worker entry point for FFmpeg.wasm.
// A static import completes before this worker starts processing queued messages.
// This avoids racing FFmpeg's first LOAD message against an asynchronous import.
import 'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm/worker.js';
