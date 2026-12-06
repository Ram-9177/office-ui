/**
 * Recording a voice note in the browser (Batch 19).
 *
 * Every phone and browser records in its own format (Chrome and Android in WebM, an iPhone in MP4).
 * Before anything is sent, the recording is turned into one plain format that both Gemini and OpenAI
 * hear well: WAV, one channel, 16,000 samples a second, 16-bit. The same note sounds the same to the AI
 * from any device. Nothing is sent until the person stops; nothing at all if they cancel.
 */
export const RATE = 16_000;

/** A WAV file of 16-bit samples, one channel. */
export function encodeWav(samples: Float32Array, rate: number = RATE): Blob {
  const data = samples.length * 2;
  const buffer = new ArrayBuffer(44 + data);
  const view = new DataView(buffer);
  const text = (at: number, words: string) => {
    for (let i = 0; i < words.length; i += 1) view.setUint8(at + i, words.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + data, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, data, true);
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

/** Any recording the browser made, as the one plain WAV. */
async function toWav(recorded: Blob): Promise<Blob> {
  const context = new AudioContext();
  let audio: AudioBuffer;
  try {
    audio = await context.decodeAudioData(await recorded.arrayBuffer());
  } finally {
    void context.close();
  }
  // All channels into one, then to 16,000 samples a second by the browser's own resampler.
  const length = Math.max(1, Math.ceil(audio.duration * RATE));
  const offline = new OfflineAudioContext(1, length, RATE);
  const mono = offline.createBuffer(1, audio.length, audio.sampleRate);
  const into = mono.getChannelData(0);
  for (let c = 0; c < audio.numberOfChannels; c += 1) {
    const from = audio.getChannelData(c);
    for (let i = 0; i < from.length; i += 1)
      into[i] = (into[i] ?? 0) + (from[i] ?? 0) / audio.numberOfChannels;
  }
  const source = offline.createBufferSource();
  source.buffer = mono;
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();
  return encodeWav(rendered.getChannelData(0), RATE);
}

export interface Recording {
  /** Stops and gives the recording as the plain WAV. */
  stop(): Promise<Blob>;
  /** Stops and throws the recording away. */
  cancel(): void;
}

export class NoMicrophone extends Error {}

/** Starts recording from the microphone. The browser asks the person the first time. */
export async function startRecording(): Promise<Recording> {
  if (
    typeof navigator === 'undefined' ||
    navigator.mediaDevices?.getUserMedia === undefined ||
    typeof MediaRecorder === 'undefined'
  ) {
    throw new NoMicrophone('This browser cannot record. Open the app in Chrome or Safari.');
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch {
    throw new NoMicrophone(
      'The microphone is not allowed. Allow it for this site in the browser, then try again.',
    );
  }
  const recorder = new MediaRecorder(stream);
  const parts: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) parts.push(event.data);
  };
  recorder.start(1000);
  const release = () => {
    for (const track of stream.getTracks()) track.stop();
  };
  return {
    stop: () =>
      new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => {
          release();
          toWav(new Blob(parts, { type: recorder.mimeType })).then(resolve, () =>
            reject(new Error('The recording could not be read. Record it again.')),
          );
        };
        recorder.stop();
      }),
    cancel: () => {
      recorder.onstop = release;
      if (recorder.state !== 'inactive') recorder.stop();
      else release();
    },
  };
}
