import { spawn } from 'node:child_process';
import os from 'node:os';

// Meter data for a track, worked out from the file itself: what's playing on
// a stereo or DAC never passes through here to be measured live. The UI
// plays the frames back in time with the track position.
//
// Output is a run of fixed-size frames, FPS a second, one byte per value:
// left bands, right bands, left VU, right VU.
export const FPS = 25;
export const BANDS = 28;
export const FRAME_BYTES = BANDS * 2 + 2;

const RATE = 44100;
const HOP = RATE / FPS;
const SIZE = 4096;
const LOW_HZ = 40;
const HIGH_HZ = 16000;
// Band level shown as empty and full, in dBFS.
const FLOOR_DB = -52;
const CEIL_DB = -4;
// Music falls off towards the treble; lift it so the display looks even.
const TILT_DB_PER_OCTAVE = 1.5;
// RMS level that reads 0 VU. The scale tops out at +3.
const VU_ZERO_DB = -12;
const VU_FULL = 10 ** ((VU_ZERO_DB + 3) / 20);

const hann = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
const cos = Float64Array.from({ length: SIZE / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / SIZE));
const sin = Float64Array.from({ length: SIZE / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / SIZE));
const reversed = Uint16Array.from({ length: SIZE }, (_, i) => {
  let r = 0;
  for (let bit = 1; bit < SIZE; bit <<= 1) r = (r << 1) | (i & bit ? 1 : 0);
  return r;
});
const bandEdges = Array.from({ length: BANDS + 1 }, (_, b) =>
  Math.round((LOW_HZ * (HIGH_HZ / LOW_HZ) ** (b / BANDS) * SIZE) / RATE)
);
const bandTilt = Array.from({ length: BANDS }, (_, b) => {
  const octaves = Math.log2(HIGH_HZ / LOW_HZ) * (b / (BANDS - 1));
  return octaves * TILT_DB_PER_OCTAVE;
});

function fft(re, im) {
  for (let i = 0; i < SIZE; i++) {
    const j = reversed[i];
    if (j > i) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let half = 1; half < SIZE; half *= 2) {
    const step = SIZE / 2 / half;
    for (let start = 0; start < SIZE; start += half * 2) {
      for (let k = 0; k < half; k++) {
        const a = start + k;
        const b = a + half;
        const c = cos[k * step];
        const s = sin[k * step];
        const xr = re[b] * c + im[b] * s;
        const xi = im[b] * c - re[b] * s;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
}

const toByte = (fraction) => Math.round(255 * Math.max(0, Math.min(1, fraction)));

// Takes interleaved 16-bit stereo in any chunk sizes, gives back frames.
export class LevelMeter {
  constructor() {
    // Sliding window, starting with silence so frame n is centred on n/FPS.
    this.left = new Float64Array(SIZE);
    this.right = new Float64Array(SIZE);
    this.needed = SIZE / 2;
    this.rest = Buffer.alloc(0);
    this.re = new Float64Array(SIZE);
    this.im = new Float64Array(SIZE);
  }

  push(chunk) {
    let data = this.rest.length ? Buffer.concat([this.rest, chunk]) : chunk;
    const frames = [];
    while (data.length >= this.needed * 4) {
      const n = this.needed;
      this.left.copyWithin(0, n);
      this.right.copyWithin(0, n);
      for (let i = 0; i < n; i++) {
        this.left[SIZE - n + i] = data.readInt16LE(i * 4) / 32768;
        this.right[SIZE - n + i] = data.readInt16LE(i * 4 + 2) / 32768;
      }
      data = data.subarray(n * 4);
      this.needed = HOP;
      frames.push(this._frame());
    }
    this.rest = Buffer.from(data);
    return Buffer.concat(frames);
  }

  _frame() {
    const { left, right, re, im } = this;
    const out = Buffer.alloc(FRAME_BYTES);

    // One transform does both channels: left as real, right as imaginary.
    for (let i = 0; i < SIZE; i++) {
      re[i] = left[i] * hann[i];
      im[i] = right[i] * hann[i];
    }
    fft(re, im);
    for (let b = 0; b < BANDS; b++) {
      const from = bandEdges[b];
      const to = Math.max(from + 1, bandEdges[b + 1]);
      let l = 0;
      let r = 0;
      for (let k = from; k < to; k++) {
        const m = SIZE - k;
        l += (re[k] + re[m]) ** 2 + (im[k] - im[m]) ** 2;
        r += (im[k] + im[m]) ** 2 + (re[m] - re[k]) ** 2;
      }
      // Scaled so a full-scale sine is about 0 dB.
      const level = (power) => {
        const db = 10 * Math.log10((power * (8 / 3)) / SIZE ** 2 + 1e-12) + bandTilt[b];
        return toByte((db - FLOOR_DB) / (CEIL_DB - FLOOR_DB));
      };
      out[b] = level(l);
      out[BANDS + b] = level(r);
    }

    let l = 0;
    let r = 0;
    const from = (SIZE - HOP) / 2;
    for (let i = from; i < from + HOP; i++) {
      l += left[i] ** 2;
      r += right[i] ** 2;
    }
    out[BANDS * 2] = toByte(Math.sqrt(l / HOP) / VU_FULL);
    out[BANDS * 2 + 1] = toByte(Math.sqrt(r / HOP) / VU_FULL);
    return out;
  }
}

const CACHE_TRACKS = 6;
const cache = new Map(); // source -> Buffer of all its frames

// Streams a track's frames to `res` as they're worked out, well ahead of
// playback. `source` is a file path or an http URL.
export function streamLevels(source, res) {
  res.type('application/octet-stream');
  const cached = cache.get(source);
  if (cached) return res.send(cached);

  const ffmpeg = spawn(
    'ffmpeg',
    [
      '-nostdin', '-v', 'error',
      '-protocol_whitelist', 'file,http,https,tcp,tls',
      '-i', source,
      '-map', '0:a:0', '-ac', '2', '-ar', String(RATE), '-f', 's16le', '-',
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] }
  );
  const meter = new LevelMeter();
  const frames = [];

  ffmpeg.on('spawn', () => {
    try {
      os.setPriority(ffmpeg.pid, 10);
    } catch {
      // Already finished.
    }
  });
  ffmpeg.on('error', () => res.status(501).json({ error: 'ffmpeg is needed for the meters' }));
  ffmpeg.stdout.on('data', (chunk) => {
    const out = meter.push(chunk);
    if (!out.length) return;
    frames.push(out);
    res.write(out);
  });
  ffmpeg.on('close', (code) => {
    if (res.writableEnded) return;
    if (code === 0) {
      cache.set(source, Buffer.concat(frames));
      if (cache.size > CACHE_TRACKS) cache.delete(cache.keys().next().value);
    }
    res.end();
  });
  // Skipped to another track before this one finished.
  res.on('close', () => ffmpeg.kill());
}
