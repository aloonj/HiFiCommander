import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from './dataDir.js';

// Discord can only show images it can fetch from the internet, and ours live
// on this machine or the LAN, so presence artwork is looked up by name on
// the iTunes catalogue instead.
const CACHE_FILE = path.join(DATA_DIR, 'cover-cache.json');
const SEARCH = 'https://itunes.apple.com/search';
const MISS_RETRY_MS = 7 * 24 * 60 * 60 * 1000;

const norm = (s) => String(s ?? '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
const alike = (a, b) => a && b && (a.includes(b) || b.includes(a));

let cache;
let saveTimer;
const pending = new Map();

async function search(params) {
  const res = await fetch(`${SEARCH}?${new URLSearchParams({ media: 'music', limit: '10', ...params })}`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`itunes ${res.status}`);
  return (await res.json()).results ?? [];
}

async function lookup({ artist, album, title }) {
  const byArtist = (r) => alike(norm(r.artistName), norm(artist));
  let hit;
  if (album) {
    const albums = await search({ entity: 'album', term: `${artist} ${album}` });
    hit = albums.find((r) => byArtist(r) && alike(norm(r.collectionName), norm(album)));
  }
  if (!hit && title) {
    const songs = await search({ entity: 'song', term: `${artist} ${title}` });
    hit = songs.find((r) => byArtist(r) && alike(norm(r.trackName), norm(title)));
  }
  return hit?.artworkUrl100?.replace(/\d+x\d+bb/, '600x600bb') ?? null;
}

export const coverKey = (track) => [track.artist, track.album, track.album ? '' : track.title].map(norm).join('|');

// Cached answer for a track: a URL, null for a known miss, undefined if
// it hasn't been looked up yet.
export function cachedCoverUrl(track) {
  const entry = cache?.[coverKey(track)];
  if (!entry || (!entry.url && Date.now() - entry.at > MISS_RETRY_MS)) return undefined;
  return entry.url;
}

export function findCoverUrl(track) {
  if (!track.artist || track.artist === 'Unknown artist' || !(track.album || track.title)) return Promise.resolve(null);
  const key = coverKey(track);
  if (!pending.has(key)) {
    const job = (async () => {
      cache ??= await readFile(CACHE_FILE, 'utf-8').then(JSON.parse).catch(() => ({}));
      const known = cachedCoverUrl(track);
      if (known !== undefined) return known;
      const url = await lookup(track);
      cache[key] = { at: Date.now(), url };
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => writeFile(CACHE_FILE, JSON.stringify(cache)).catch(() => {}), 2000);
      return url;
    })()
      .catch(() => null) // offline or the service is down; try again next time
      .finally(() => pending.delete(key));
    pending.set(key, job);
  }
  return pending.get(key);
}
