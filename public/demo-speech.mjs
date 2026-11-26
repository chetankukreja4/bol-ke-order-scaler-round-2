export const maxDemoSeconds = 20;
const sampleRate = 16000;
let worker;

async function decode(blob) {
  const decoder = new OfflineAudioContext(1, 1, sampleRate);
  let decoded;
  try {
    decoded = await decoder.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw Error('This browser could not read the audio. Try recording again or use the built-in audio sample.');
  }
  if (decoded.duration > maxDemoSeconds + 0.5) throw Error('Keep demo recordings under 20 seconds.');
  const samples = new Float32Array(decoded.length);
  for (let index = 0; index < decoded.numberOfChannels; index++) {
    const channel = decoded.getChannelData(index);
    for (let sample = 0; sample < channel.length; sample++) {
      samples[sample] += channel[sample] / decoded.numberOfChannels;
    }
  }
  if (samples.length < sampleRate / 3 || !samples.some(value => Math.abs(value) > 0.015)) {
    throw Error('Awaaz saaf nahi aayi. Try a short order again or use the audio sample.');
  }
  return samples;
}

export async function transcribeDemoAudio(blob, onProgress, language) {
  const samples = await decode(blob);
  onProgress('Preparing on-device speech…');
  worker ??= new Worker(new URL('./demo-speech-worker.mjs', import.meta.url), {type: 'module'});
  const activeWorker = worker;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      activeWorker.terminate();
      worker = undefined;
      reject(Error('The speech model took too long. Retry audio or use a text sample.'));
    }, 180_000);
    activeWorker.onmessage = ({data}) => {
      if (data.progress) return onProgress(data.progress);
      clearTimeout(timeout);
      if (data.error) reject(Error(data.error));
      else if (!data.text) reject(Error('No words were recognized. Please try again.'));
      else resolve(data.text);
    };
    activeWorker.onerror = () => {
      clearTimeout(timeout);
      activeWorker.terminate();
      worker = undefined;
      reject(Error('On-device speech is unavailable in this browser. Try the text sample.'));
    };
    activeWorker.postMessage({samples, language}, [samples.buffer]);
  });
}
