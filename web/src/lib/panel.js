import { useSyncExternalStore } from 'react';

// How the hi-fi front panel is set up. The finish is also the app's theme:
// its colours hang off data-finish on the page (index.css, hifi.css).
export const FINISHES = [
  { key: 'silver', label: 'Silver' },
  { key: 'black', label: 'Black' },
  { key: 'champagne', label: 'Champagne' },
];
export const METERS = [
  { key: 'spectrum', label: 'Spectrum' },
  { key: 'needles', label: 'Needles' },
];

const listeners = new Set();

function setting(storageKey, options, apply) {
  const read = () => {
    const saved = localStorage.getItem(storageKey);
    return options.some((o) => o.key === saved) ? saved : options[0].key;
  };
  const subscribe = (notify) => {
    listeners.add(notify);
    return () => listeners.delete(notify);
  };
  return {
    read,
    select(key) {
      localStorage.setItem(storageKey, key);
      apply?.(key);
      for (const notify of listeners) notify();
    },
    use: () => useSyncExternalStore(subscribe, read),
  };
}

const applyFinish = (key) => {
  document.documentElement.dataset.finish = key;
};
const finish = setting('hificommander-player-style', FINISHES, applyFinish);
const meter = setting('hificommander-meter', METERS);

export const initFinish = () => applyFinish(finish.read());
export const selectFinish = finish.select;
export const useFinish = finish.use;
export const selectMeter = meter.select;
export const useMeter = meter.use;

// Brushed metal grain: long, faint horizontal scratches, drawn once each.
const brushed = {};
export function brushedMetal(finishKey) {
  // Pale gold shows every scratch; any stronger and it reads as wood.
  const strength = finishKey === 'champagne' ? 0.012 : 0.032;
  if (brushed[strength]) return brushed[strength];
  const canvas = document.createElement('canvas');
  canvas.width = 700;
  canvas.height = 240;
  const g = canvas.getContext('2d');
  for (let i = 0; i < 5200; i++) {
    const length = 40 + Math.random() * 420;
    const x = Math.random() * canvas.width;
    const y = Math.floor(Math.random() * canvas.height);
    g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * strength})`;
    g.fillRect(x, y, length, 1);
    g.fillRect(x - canvas.width, y, length, 1); // wrap, so it tiles
  }
  brushed[strength] = `url(${canvas.toDataURL()})`;
  return brushed[strength];
}
