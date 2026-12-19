// Same-origin bootstrap for FFmpeg.wasm's module worker.
// The FFmpeg package installs its message handler asynchronously. Queue the
// first load message until that import has completed so it cannot be lost.
const queuedMessages = [];
let ffmpegMessageHandler = null;
let ffmpegModuleReady = false;

const queueUntilReady = (event) => {
  if (!ffmpegModuleReady) {
    queuedMessages.push({
      data: event.data,
      ports: Array.from(event.ports || [])
    });
    return;
  }
  if (typeof ffmpegMessageHandler === 'function') {
    ffmpegMessageHandler.call(self, new MessageEvent('message', {
      data: event.data,
      ports: Array.from(event.ports || [])
    }));
  }
};

self.onmessage = queueUntilReady;

import('https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm/worker.js')
  .then(() => {
    const importedHandler = self.onmessage;
    if (typeof importedHandler === 'function' && importedHandler !== queueUntilReady) {
      ffmpegMessageHandler = importedHandler;
    }
    ffmpegModuleReady = true;
    self.onmessage = queueUntilReady;
    for (const message of queuedMessages.splice(0)) {
      if (typeof ffmpegMessageHandler === 'function') {
        ffmpegMessageHandler.call(self, new MessageEvent('message', message));
      }
    }
  })
  .catch((error) => {
    self.postMessage({
      type: 'error',
      data: { message: 'FFmpeg worker module failed to load: ' + (error?.message || String(error)) }
    });
  });
