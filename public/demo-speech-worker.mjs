const runtime = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/';
const model = 'onnx-community/whisper-tiny';
const revision = 'ff4177021cc41f7db950912b73ea4fdf7d01d8e7';
let recognizer;

async function loadRecognizer() {
  const {env, pipeline} = await import(runtime + 'transformers.min.js');
  env.allowLocalModels = false;
  env.backends.onnx.wasm.wasmPaths = runtime;
  env.backends.onnx.wasm.numThreads = 1;
  return pipeline('automatic-speech-recognition', model, {
    device: 'wasm',
    dtype: 'q8',
    revision,
    progress_callback: event => {
      if (event.status === 'progress' && event.total >= 1_000_000) {
        self.postMessage({progress: `Downloading speech model · ${Math.floor(event.progress)}%`});
      }
    },
  });
}

self.onmessage = async ({data: {samples, language}}) => {
  try {
    recognizer ??= loadRecognizer();
    const transcribe = await recognizer;
    self.postMessage({progress: 'Transcribing on this device…'});
    const result = await transcribe(samples, {task: 'transcribe', language, max_new_tokens: 100});
    self.postMessage({text: result.text.trim()});
  } catch {
    recognizer = undefined;
    self.postMessage({error: 'Could not load or run on-device speech. Check your connection and retry, or try a text sample.'});
  }
};
