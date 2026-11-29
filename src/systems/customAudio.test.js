import { describe, it, expect } from 'vitest';
import {
  trimSilence, normalise, encodeWav, createClipStore, connectCustomAudio, letterClipId, isLetterClip, isLineClip,
} from './customAudio.js';

const RATE = 22050;
const ms = (n) => Math.round((RATE * n) / 1000);
/** Silence, with a tone of `level` between `from` and `to` milliseconds. */
function clip(totalMs, bursts) {
  const samples = new Float32Array(ms(totalMs));
  for (const [from, to, level = 0.5] of bursts) {
    for (let i = ms(from); i < ms(to); i++) samples[i] = level * Math.sin((i * 2 * Math.PI * 440) / RATE);
  }
  return samples;
}

describe('clip ids', () => {
  it('keeps a letter sound under the id the letters game asks for', () => {
    expect(letterClipId('B')).toBe('sound-b');
    expect(isLetterClip('sound-b')).toBe(true);
    expect(isLetterClip('sound-bb')).toBe(false);
    expect(isLineClip('lines/thank-you-12345678')).toBe(true);
    expect(isLineClip('sound-b')).toBe(false);
  });
});

describe('trimSilence', () => {
  it('cuts the silence off both ends and keeps a little either side', () => {
    const out = trimSilence(clip(2000, [[800, 1100]]), RATE);
    // 300 ms of sound, 30 ms kept before and 90 ms after.
    expect(out.length).toBeGreaterThan(ms(380));
    expect(out.length).toBeLessThan(ms(460));
    // It starts quiet, and the sound is well inside the first 50 ms.
    expect(Math.abs(out[0])).toBeLessThan(0.01);
    expect(Math.max(...out.subarray(0, ms(50)).map(Math.abs))).toBeGreaterThan(0.3);
  });
  it('ignores a click before the sound', () => {
    // A 5 ms click, then the sound half a second later.
    const out = trimSilence(clip(2000, [[100, 105, 0.9], [700, 1000]]), RATE);
    expect(out.length).toBeLessThan(ms(460));
  });
  it('keeps a short burst, like a t or a p', () => {
    const out = trimSilence(clip(1000, [[400, 440]]), RATE);
    expect(out.length).toBeGreaterThan(ms(100));
    expect(Math.max(...out.map(Math.abs))).toBeGreaterThan(0.3);
  });
  it('keeps something that was only ever a click, rather than nothing', () => {
    expect(trimSilence(clip(1000, [[400, 406, 0.9]]), RATE).length).toBeGreaterThan(0);
  });
  it('cuts the taps off a recording made with a button', () => {
    // A tap at the very start and the very end, and the sound in the middle.
    const taps = clip(1500, [[0, 50, 0.9], [600, 900], [1450, 1500, 0.9]]);
    expect(trimSilence(taps, RATE, { guardMs: 70 }).length).toBeLessThan(ms(460));
  });
  it('returns nothing when there is nothing to hear', () => {
    expect(trimSilence(new Float32Array(ms(1000)), RATE)).toHaveLength(0);
    expect(trimSilence(new Float32Array(0), RATE)).toHaveLength(0);
  });
  it('does not shorten a clip that is sound from end to end', () => {
    expect(trimSilence(clip(500, [[0, 500]]), RATE).length).toBe(ms(500));
  });
});

describe('normalise', () => {
  it('brings a quiet recording up to full level', () => {
    const out = normalise(clip(200, [[0, 200, 0.2]]));
    expect(Math.max(...out.map(Math.abs))).toBeCloseTo(0.9, 1);
  });
  it('does not boost a whisper without limit', () => {
    const out = normalise(clip(200, [[0, 200, 0.01]]));
    expect(Math.max(...out.map(Math.abs))).toBeLessThan(0.1);
  });
  it('leaves silence alone', () => {
    expect(normalise(new Float32Array(10)).every((s) => s === 0)).toBe(true);
  });
});

describe('encodeWav', () => {
  it('writes a one-channel 16-bit file of the right length', () => {
    const view = new DataView(encodeWav(new Float32Array([0, 1, -1, 0.5]), RATE));
    const word = (at) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
    expect(view.byteLength).toBe(44 + 8);
    expect([word(0), word(8), word(12), word(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect(view.getUint32(4, true)).toBe(36 + 8);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(RATE);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(8);
    expect([0, 1, 2, 3].map((i) => view.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32768, 16384]);
  });
  it('never wraps a sample that is too loud', () => {
    const view = new DataView(encodeWav(new Float32Array([3, -3]), RATE));
    expect([view.getInt16(44, true), view.getInt16(46, true)]).toEqual([32767, -32768]);
  });
});

describe('createClipStore', () => {
  it('keeps clips in memory when there is no IndexedDB', async () => {
    const store = createClipStore(null);
    expect(store.lasting).toBe(false);
    expect(await store.list()).toEqual([]);
    await store.put('sound-b', 'B');
    await store.put('lines/x-1', 'X');
    expect((await store.list()).sort()).toEqual(['lines/x-1', 'sound-b']);
    expect(await store.get('sound-b')).toBe('B');
    expect(await store.get('sound-z')).toBeNull();
    await store.remove('sound-b');
    expect(await store.list()).toEqual(['lines/x-1']);
    await store.clear();
    expect(await store.list()).toEqual([]);
  });
  it('falls back to memory, and says so, when the database will not open', async () => {
    const broken = { open() { const request = {}; queueMicrotask(() => request.onerror?.()); return request; } };
    const store = createClipStore(broken);
    await store.put('sound-b', 'B');
    expect(await store.get('sound-b')).toBe('B');
    expect(store.lasting).toBe(false);
  });
});

describe('connectCustomAudio', () => {
  // Just enough of the browser for object URLs.
  const urls = () => {
    let n = 0;
    const live = new Set();
    globalThis.URL.createObjectURL = () => { const url = `blob:${++n}`; live.add(url); return url; };
    globalThis.URL.revokeObjectURL = (url) => live.delete(url);
    return live;
  };
  const voice = () => {
    const custom = new Map();
    return { custom, setCustom: (id, url) => (url ? custom.set(id, url) : custom.delete(id)) };
  };

  it('hands the voice everything that was stored, then each change as it is made', async () => {
    const live = urls();
    const store = createClipStore(null);
    await store.put('sound-b', 'B');
    const audio = voice();
    const mine = connectCustomAudio(store, audio);
    await mine.ready;
    expect([...audio.custom.keys()]).toEqual(['sound-b']);
    expect(mine.has('sound-b')).toBe(true);

    await mine.save('lines/x-1', 'X');
    expect(mine.ids().sort()).toEqual(['lines/x-1', 'sound-b']);
    expect(await store.get('lines/x-1')).toBe('X');

    // Recording again replaces the clip and lets the old one go.
    const before = audio.custom.get('sound-b');
    await mine.save('sound-b', 'B2');
    expect(audio.custom.get('sound-b')).not.toBe(before);
    expect(live.has(before)).toBe(false);

    await mine.remove('sound-b');
    expect(audio.custom.has('sound-b')).toBe(false);
    expect(await store.get('sound-b')).toBeNull();
    await mine.clear();
    expect(audio.custom.size).toBe(0);
    expect(live.size).toBe(0);
  });
});
