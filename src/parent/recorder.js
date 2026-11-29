// Recording from the device's microphone, for the parent area's Audio tab.
// A thin wrapper round MediaRecorder: start, stop, and a time limit.

export function canRecord() {
  return Boolean(globalThis.navigator?.mediaDevices?.getUserMedia && globalThis.MediaRecorder);
}

/** Pure: what to tell a parent when recording could not start. */
export function recordingProblem(error) {
  const name = error?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'The microphone is not allowed. Allow it for this site in the browser, or choose a file instead.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone was found. Choose a file instead.';
  if (name === 'NotReadableError') return 'The microphone is in use by something else. Close it and try again.';
  return 'Recording is not possible in this browser. Choose a file instead.';
}

/**
 * Start recording. Resolves once the microphone is on, with { stop, done }: call
 * `stop()` to finish, and `done` resolves with the recording as a Blob. It stops by
 * itself after `maxMs`. `onTick(seconds)` is called about four times a second.
 * Rejects if the microphone cannot be used (see recordingProblem).
 */
export async function startRecording({ maxMs = 10000, onTick } = {}) {
  if (!canRecord()) throw new Error('unsupported');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const recorder = new MediaRecorder(stream);
  const chunks = [];
  const began = Date.now();
  let ticker = null;
  let limit = null;

  const done = new Promise((resolve) => {
    recorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data); };
    recorder.onstop = () => {
      clearInterval(ticker);
      clearTimeout(limit);
      // Let go of the microphone, or the browser keeps showing that it is in use.
      stream.getTracks().forEach((track) => track.stop());
      resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
    };
  });
  const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };

  recorder.start();
  ticker = setInterval(() => onTick?.((Date.now() - began) / 1000), 250);
  limit = setTimeout(stop, maxMs);
  return { stop, done };
}
