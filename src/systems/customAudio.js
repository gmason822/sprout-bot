// A parent's own audio: letter sounds, which the generated voice cannot say, and
// their own recording of any line. It is kept on this device only, in IndexedDB,
// under the same clip ids the game already uses (`sound-b`, `lines/<name>`), so
// audio.js plays a custom clip wherever it would have played the built-in one.
//
// The top half is pure and tested. The bottom half needs a browser.

export const DB_NAME = 'sproutbot-audio';
const STORE = 'clips';

// Recordings are kept small: speech does not need more than this.
export const CLIP_RATE = 22050;
// A file bigger than this is refused rather than stored.
export const MAX_FILE_BYTES = 2 * 1024 * 1024;

/** The clip a letter's sound is kept under: the id the letters game asks for. */
export const letterClipId = (letter) => `sound-${String(letter).toLowerCase()}`;
export const isLetterClip = (id) => /^sound-[a-z]$/.test(id);
/** A recording of a whole spoken line (see lineClipId in lines.js). */
export const isLineClip = (id) => id.startsWith('lines/');

// ---------- tidying a recording (pure) ----------

const WINDOW_MS = 10;

/** How loud each short stretch of the recording is (root mean square). */
function loudness(samples, rate) {
  const size = Math.max(1, Math.round((rate * WINDOW_MS) / 1000));
  const out = [];
  for (let start = 0; start < samples.length; start += size) {
    let sum = 0;
    const end = Math.min(samples.length, start + size);
    for (let i = start; i < end; i++) sum += samples[i] * samples[i];
    out.push(Math.sqrt(sum / (end - start)));
  }
  return { levels: out, size };
}

/**
 * Cut the silence off both ends, so that a letter sound starts at once. Sound has to
 * last two stretches running (20 ms) to count, which a click does not. A little is
 * kept either side so nothing is clipped. `guardMs` is cut off each end first: a
 * recording made by tapping a button has the tap in it.
 * Returns an empty array if there is nothing to hear.
 */
export function trimSilence(samples, rate, { padBeforeMs = 30, padAfterMs = 90, guardMs = 0 } = {}) {
  const guard = Math.round((rate * guardMs) / 1000);
  const body = guard > 0 && samples.length > guard * 4 ? samples.subarray(guard, samples.length - guard) : samples;
  const { levels, size } = loudness(body, rate);
  const peak = Math.max(0, ...levels);
  if (peak < 0.004) return new Float32Array(0);
  // Quiet is judged against the loudest part, with a floor for a noisy room.
  const quiet = Math.max(0.003, peak * 0.1);
  const loud = levels.map((level) => level > quiet);
  // Part of a run of at least two loud stretches.
  const sustained = (i) => loud[i] && Boolean(loud[i + 1] || loud[i - 1]);
  let first = loud.findIndex((_, i) => sustained(i));
  let last = loud.length - 1;
  while (last >= 0 && !sustained(last)) last--;
  // Only clicks: keep whatever was loud at all.
  if (first < 0 || last < first) {
    first = loud.indexOf(true);
    last = loud.lastIndexOf(true);
  }
  const from = Math.max(0, first * size - Math.round((rate * padBeforeMs) / 1000));
  const to = Math.min(body.length, (last + 1) * size + Math.round((rate * padAfterMs) / 1000));
  return body.slice(from, to);
}

/**
 * Even out the level, so a quiet recording is as loud as the built-in voice. The
 * boost is limited: a whisper in a noisy room is not turned into a roar of hiss.
 */
export function normalise(samples, { target = 0.9, maxGain = 8 } = {}) {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  if (peak === 0) return samples;
  const gain = Math.min(maxGain, target / peak);
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = samples[i] * gain;
  return out;
}

/** Samples (-1 to 1, one channel) as the bytes of a 16-bit WAV file. */
export function encodeWav(samples, rate) {
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  const text = (offset, word) => { for (let i = 0; i < word.length; i++) view.setUint8(offset + i, word.charCodeAt(i)); };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);         // size of this chunk
  view.setUint16(20, 1, true);          // plain PCM
  view.setUint16(22, 1, true);          // one channel
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);   // bytes a second
  view.setUint16(32, 2, true);          // bytes a sample
  view.setUint16(34, 16, true);         // bits a sample
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), true);
  }
  return bytes;
}

// ---------- the store ----------

/**
 * Where the clips are kept: IndexedDB, or memory if the browser will not allow it
 * (private browsing, storage switched off), so recording still works for the sitting.
 * Every method is async and never throws.
 */
export function createClipStore(idb = globalThis.indexedDB) {
  const memory = new Map();
  let opening = null;
  let useMemory = !idb;

  const open = () => {
    opening ??= new Promise((resolve, reject) => {
      const request = idb.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('blocked'));
    });
    return opening;
  };
  /** Run one request against the store, or fall back to memory for good if it fails. */
  const run = async (mode, ask, fallback) => {
    if (!useMemory) {
      try {
        const db = await open();
        return await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE, mode);
          const request = ask(tx.objectStore(STORE));
          tx.oncomplete = () => resolve(request.result);
          tx.onerror = tx.onabort = () => reject(tx.error);
        });
      } catch {
        useMemory = true;
      }
    }
    return fallback();
  };

  return {
    /** The id of every clip that is stored. */
    list: () => run('readonly', (s) => s.getAllKeys(), () => [...memory.keys()]).then((keys) => (keys ?? []).map(String)),
    get: (id) => run('readonly', (s) => s.get(id), () => memory.get(id)).then((blob) => blob ?? null),
    put: (id, blob) => run('readwrite', (s) => s.put(blob, id), () => { memory.set(id, blob); }),
    remove: (id) => run('readwrite', (s) => s.delete(id), () => { memory.delete(id); }),
    clear: () => run('readwrite', (s) => s.clear(), () => { memory.clear(); }),
    /** False once it has had to fall back to memory: what is recorded will not last. */
    get lasting() { return !useMemory; },
  };
}

// ---------- in the browser ----------

/** Decode any audio the browser can play into one channel at CLIP_RATE. */
async function decodeToMono(blob) {
  const Context = window.AudioContext ?? window.webkitAudioContext;
  const context = new Context();
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    const length = Math.max(1, Math.round(decoded.duration * CLIP_RATE));
    const offline = new OfflineAudioContext(1, length, CLIP_RATE);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    return (await offline.startRendering()).getChannelData(0);
  } finally {
    context.close?.();
  }
}

/**
 * Tidy a recording or a chosen file before it is kept: one channel, silence trimmed
 * from both ends, the level evened out. `recorded` means it was made with the record
 * button, so the tap at each end is cut off first.
 * Returns { blob, seconds }. `seconds` is 0 if there was nothing to hear, and null if
 * the browser could not read the file, in which case it is kept just as it was.
 */
export async function prepareClip(blob, { recorded = false } = {}) {
  let samples;
  try {
    samples = await decodeToMono(blob);
  } catch {
    return { blob, seconds: null };
  }
  const trimmed = trimSilence(samples, CLIP_RATE, { guardMs: recorded ? 70 : 0 });
  if (trimmed.length === 0) return { blob: null, seconds: 0 };
  const wav = encodeWav(normalise(trimmed), CLIP_RATE);
  return { blob: new Blob([wav], { type: 'audio/wav' }), seconds: trimmed.length / CLIP_RATE };
}

/**
 * Hand every stored clip to the voice, and return the small set of things the parent
 * area does with them. `audio` is the service from audio.js.
 */
export function connectCustomAudio(store, audio) {
  const urls = new Map();
  const use = (id, blob) => {
    if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
    if (blob) urls.set(id, URL.createObjectURL(blob));
    else urls.delete(id);
    audio.setCustom(id, urls.get(id) ?? null);
  };
  const ready = (async () => {
    for (const id of await store.list()) {
      const blob = await store.get(id);
      if (blob) use(id, blob);
    }
  })().catch(() => {});

  return {
    /** Resolves when the stored clips have been loaded. */
    ready,
    has: (id) => urls.has(id),
    ids: () => [...urls.keys()],
    async save(id, blob) {
      await store.put(id, blob);
      use(id, blob);
      // Ask the browser not to clear this storage when the device runs short.
      navigator.storage?.persist?.().catch?.(() => {});
    },
    async remove(id) {
      await store.remove(id);
      use(id, null);
    },
    async clear() {
      await store.clear();
      for (const id of [...urls.keys()]) use(id, null);
    },
    get lasting() { return store.lasting; },
  };
}
