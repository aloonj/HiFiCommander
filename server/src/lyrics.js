import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseFile } from 'music-metadata';
import { DATA_DIR } from './dataDir.js';

const CACHE_FILE = path.join(DATA_DIR, 'lyrics-cache.json');
const LRCLIB = 'https://lrclib.net/api';
const MISS_RETRY_MS = 7 * 24 * 60 * 60 * 1000;
const ID3_TIMESTAMP_MS = 2;
const LRC_STAMP = /^\s*\[(\d+):(\d{1,2})(?:[.:](\d+))?\]/;

// LRC text ("[01:23.45] line") to [{ time, text }]; null when it isn't timed.
export function parseLrc(text) {
  const lines = [];
  for (const raw of String(text).split(/\r?\n/)) {
    let rest = raw;
    const times = [];
    for (let m = LRC_STAMP.exec(rest); m; m = LRC_STAMP.exec(rest)) {
      times.push(Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number(`0.${m[3]}`) : 0));
      rest = rest.slice(m[0].length);
    }
    for (const time of times) lines.push({ time, text: rest.trim() });
  }
  return lines.length > 0 ? lines.sort((a, b) => a.time - b.time) : null;
}

function shape(text, source) {
  if (!text?.trim()) return null;
  const lines = parseLrc(text);
  return lines ? { lines, source } : { text: text.trim(), source };
}

// A .lrc beside the file, else lyrics stored in its tags.
async function fromFile(file) {
  const sidecar = file.slice(0, file.length - path.extname(file).length) + '.lrc';
  const lrc = shape(await readFile(sidecar, 'utf-8').catch(() => null), 'file');
  if (lrc) return lrc;

  const { common } = await parseFile(file, { skipCovers: true }).catch(() => ({ common: {} }));
  for (const tag of common.lyrics ?? []) {
    if (tag.syncText?.length > 1 && tag.timeStampFormat === ID3_TIMESTAMP_MS) {
      const lines = tag.syncText.map((l) => ({ time: (l.timestamp ?? 0) / 1000, text: l.text.trim() }));
      return { lines, source: 'file' };
    }
    const found = shape(tag.text ?? tag.syncText?.map((l) => l.text).join('\n'), 'file');
    if (found) return found;
  }
  return null;
}

let cache;
let saveTimer;

async function loadCache() {
  cache ??= await readFile(CACHE_FILE, 'utf-8').then(JSON.parse).catch(() => ({}));
  return cache;
}

function saveCache() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => writeFile(CACHE_FILE, JSON.stringify(cache)).catch(() => {}), 2000);
}

async function lrclib(pathname, params) {
  const url = `${LRCLIB}${pathname}?${new URLSearchParams(params)}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'HiFiCommander' }, signal: AbortSignal.timeout(8000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`lrclib ${res.status}`);
  return res.json();
}

async function fetchOnline({ artist, title, album, duration }) {
  const exact =
    duration > 0
      ? await lrclib('/get', {
          artist_name: artist,
          track_name: title,
          ...(album ? { album_name: album } : {}),
          duration: String(Math.round(duration)),
        })
      : null;
  if (exact?.syncedLyrics || exact?.plainLyrics) return exact;

  // Different pressings run to different lengths; take the closest match.
  const results = (await lrclib('/search', { artist_name: artist, track_name: title })) ?? [];
  const near = (r) => (duration > 0 ? Math.abs(r.duration - duration) : 0);
  const usable = results.filter((r) => r.syncedLyrics || r.plainLyrics).sort((a, b) => near(a) - near(b));
  // Timed lines from a version of another length would drift.
  return usable.find((r) => r.syncedLyrics && near(r) <= 3) ?? (usable[0] && { plainLyrics: usable[0].plainLyrics ?? usable[0].syncedLyrics.replace(/^\s*(\[[^\]]*\])+\s?/gm, '') });
}

async function fromOnline(track) {
  if (!track.artist || !track.title || track.artist === 'Unknown artist') return null;
  const key = createHash('sha1')
    .update([track.artist, track.title, track.album ?? '', Math.round(track.duration || 0)].join('\u0000').toLowerCase())
    .digest('hex');
  const store = await loadCache();
  let entry = store[key];
  if (!entry || (!entry.text && Date.now() - entry.at > MISS_RETRY_MS)) {
    let found;
    try {
      found = await fetchOnline(track);
    } catch {
      return null; // offline or the service is down; try again next time
    }
    entry = { at: Date.now(), text: found?.syncedLyrics ?? found?.plainLyrics ?? null };
    store[key] = entry;
    saveCache();
  }
  return shape(entry.text, 'lrclib');
}

// Lyrics for a track: its own file first, then lrclib.net unless
// "onlineLyrics" is false in settings.json.
export async function findLyrics({ file, ...track }) {
  const local = file ? await fromFile(file) : null;
  if (local) return local;
  const settings = await readFile(path.join(DATA_DIR, 'settings.json'), 'utf-8').then(JSON.parse).catch(() => ({}));
  if (settings.onlineLyrics === false) return null;
  return fromOnline(track);
}
