import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'hificommander-player-style';
const listeners = new Set();

export const PLAYER_STYLES = [
  { key: 'plain', label: 'Plain' },
  { key: 'silver', label: 'Silver' },
  { key: 'black', label: 'Black' },
];

function read() {
  const saved = localStorage.getItem(STORAGE_KEY);
  return PLAYER_STYLES.some((s) => s.key === saved) ? saved : 'plain';
}

export function selectPlayerStyle(key) {
  localStorage.setItem(STORAGE_KEY, key);
  for (const notify of listeners) notify();
}

export function usePlayerStyle() {
  return useSyncExternalStore((notify) => {
    listeners.add(notify);
    return () => listeners.delete(notify);
  }, read);
}

// Brushed metal grain: long, faint horizontal scratches, drawn once.
let brushed;
export function brushedMetal() {
  if (brushed) return brushed;
  const canvas = document.createElement('canvas');
  canvas.width = 700;
  canvas.height = 240;
  const g = canvas.getContext('2d');
  for (let i = 0; i < 5200; i++) {
    const length = 40 + Math.random() * 420;
    const x = Math.random() * canvas.width;
    const y = Math.floor(Math.random() * canvas.height);
    g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.032})`;
    g.fillRect(x, y, length, 1);
    g.fillRect(x - canvas.width, y, length, 1); // wrap, so it tiles
  }
  brushed = `url(${canvas.toDataURL()})`;
  return brushed;
}
