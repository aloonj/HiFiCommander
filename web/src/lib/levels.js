import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

// Frame layout, matching server/src/levels.js.
export const FPS = 25;
export const BANDS = 28;
export const FRAME_BYTES = BANDS * 2 + 2;

function useVisible() {
  return useSyncExternalStore(
    (notify) => {
      document.addEventListener('visibilitychange', notify);
      return () => document.removeEventListener('visibilitychange', notify);
    },
    () => !document.hidden
  );
}

// Meter frames for a track, filled in as the server works them out. Not
// fetched while the window is hidden in the tray.
export function useTrackLevels(uri) {
  const ref = useRef({ uri: null, data: new Uint8Array(0), length: 0 });
  const visible = useVisible();

  useEffect(() => {
    if (ref.current.uri === uri && uri) return; // already have all of it
    const levels = { uri: null, data: new Uint8Array(1 << 19), length: 0 };
    ref.current = levels;
    if (!uri || !visible) return;
    const abort = new AbortController();

    async function load() {
      const res = await fetch(`/api/levels?uri=${encodeURIComponent(uri)}`, { signal: abort.signal });
      if (!res.ok) return;
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (levels.length + value.length > levels.data.length) {
          const bigger = new Uint8Array((levels.length + value.length) * 2);
          bigger.set(levels.data.subarray(0, levels.length));
          levels.data = bigger;
        }
        levels.data.set(value, levels.length);
        levels.length += value.length;
      }
      levels.uri = uri;
    }
    load().catch(() => {});
    return () => abort.abort();
  }, [uri, visible]);

  return ref;
}

// Where playback is, to a fraction of a second. Players only report whole
// seconds, so each report narrows down the estimate rather than replacing
// it: the true position is somewhere within the second that was reported.
export function usePlaybackClock({ trackKey, position, isPlaying }) {
  const clock = useRef({ seconds: 0, at: 0, playing: false });

  const now = useCallback(() => {
    const c = clock.current;
    return c.playing ? c.seconds + (performance.now() - c.at) / 1000 : c.seconds;
  }, []);
  const set = useCallback((seconds) => {
    clock.current.seconds = seconds;
    clock.current.at = performance.now();
  }, []);

  useEffect(() => {
    set(now());
    clock.current.playing = isPlaying;
  }, [isPlaying, now, set]);

  useEffect(() => set(0), [trackKey, set]);

  useEffect(() => {
    if (position == null) return;
    const estimate = now();
    if (Math.abs(estimate - position) > 3) set(position + 0.5);
    else set(Math.max(position, Math.min(position + 1, estimate)));
  }, [position, now, set]);

  return { now, set };
}
