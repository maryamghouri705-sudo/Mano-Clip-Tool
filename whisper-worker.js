// Mano Clip Tool: run compact Whisper in short sections to keep browser memory stable.
let transcriberPromise = null;

async function getTranscriber() {
  if (!transcriberPromise) {
    transcriberPromise = (async () => {
      const { pipeline } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2');
      return pipeline(
        'automatic-speech-recognition',
        'onnx-community/whisper-tiny',
        {
          dtype: 'q8',
          progress_callback: (progress) => {
            const pct = Math.max(0, Math.min(30, Math.round(Number(progress?.progress) || 0) * 0.3));
            const file = String(progress?.file || 'speech model').split('/').pop();
            self.postMessage({
              type: 'progress',
              percent: pct,
              detail: progress?.status === 'progress'
                ? 'Downloading free multilingual speech model… ' + Math.round(Number(progress?.progress) || 0) + '%'
                : 'Preparing free multilingual speech model… ' + file
            });
          }
        }
      );
    })();
  }
  try {
    return await transcriberPromise;
  } catch (error) {
    transcriberPromise = null;
    throw error;
  }
}

self.onmessage = async (event) => {
  const message = event.data || {};
  if (message.type !== 'transcribe') return;

  try {
    const transcriber = await getTranscriber();
    const audio = message.audio instanceof Float32Array
      ? message.audio
      : new Float32Array(message.audio);
    const sampleRate = message.sampleRate || 16000;
    const duration = Number(message.duration) || audio.length / sampleRate;
    const sectionSeconds = 25;
    const overlapSeconds = 2;
    const hopSamples = Math.max(1, Math.round((sectionSeconds - overlapSeconds) * sampleRate));
    const sectionSamples = Math.round(sectionSeconds * sampleRate);
    const chunks = [];
    const totalSections = Math.max(1, Math.ceil(audio.length / hopSamples));
    let lastText = '';

    for (let offset = 0, section = 0; offset < audio.length; offset += hopSamples, section++) {
      const end = Math.min(audio.length, offset + sectionSamples);
      const sectionAudio = audio.subarray(offset, end);
      self.postMessage({
        type: 'progress',
        percent: Math.min(96, Math.round((section / totalSections) * 96)),
        detail: 'Listening to speech section ' + (section + 1) + ' of ' + totalSections + '…'
      });

      const result = await transcriber(sectionAudio, {
        sampling_rate: sampleRate,
        chunk_length_s: 20,
        stride_length_s: 4,
        return_timestamps: true
      });

      let sectionChunks = (result && result.chunks) ? result.chunks : [];
      if (!sectionChunks.length && result && result.text) {
        sectionChunks = [{ timestamp: [0, (end - offset) / sampleRate], text: result.text }];
      }
      for (const item of sectionChunks) {
        const stamp = Array.isArray(item.timestamp) ? item.timestamp : [0, (end - offset) / sampleRate];
        const localStart = Number(stamp[0]) || 0;
        const localEnd = Number(stamp[1]) || localStart + 2;
        const text = String(item.text || '').trim();
        if (!text) continue;
        const normalized = text.toLowerCase().replace(/\s+/g, ' ');
        const absoluteStart = offset / sampleRate + localStart;
        const absoluteEnd = Math.min(duration, offset / sampleRate + Math.max(localStart + 0.2, localEnd));
        if (absoluteEnd <= absoluteStart) continue;
        if (normalized === lastText && chunks.length && absoluteStart < chunks[chunks.length - 1].timestamp[1] + 1) continue;
        chunks.push({ timestamp: [absoluteStart, absoluteEnd], text });
        lastText = normalized;
      }
    }

    self.postMessage({ type: 'progress', percent: 100, detail: 'Speech topics identified. Preparing matching visuals…' });
    self.postMessage({ type: 'result', chunks, duration });
  } catch (error) {
    self.postMessage({
      type: 'error',
      message: error && error.message ? error.message : String(error)
    });
  }
};
