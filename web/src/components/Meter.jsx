import { useEffect, useRef } from 'react';
import { BANDS, FPS, FRAME_BYTES } from '@/lib/levels';

const VU_MARKS = [
  [-20, '20'], [-10, '10'], [-7, '7'], [-5, '5'], [-3, '3'], [-2], [-1, '1'], [0, '0'], [1], [2], [3, '3'],
];
const vuFraction = (db) => 10 ** ((db - 3) / 20);
const FONT = '"Saira Semi Condensed", sans-serif';

function newChannel() {
  return { bands: new Float32Array(BANDS), peaks: new Float32Array(BANDS), vu: 0, speed: 0 };
}

// Moves the meters towards the levels at `seconds`, or to rest if null.
function advance(channels, levels, seconds, dt) {
  const position = seconds === null ? -1 : seconds * FPS;
  const frame = Math.floor(position);
  const mix = position - frame;
  const has = frame >= 0 && (frame + 2) * FRAME_BYTES <= levels.length;
  const read = (offset) => {
    if (!has) return 0;
    const at = frame * FRAME_BYTES + offset;
    return (levels.data[at] * (1 - mix) + levels.data[at + FRAME_BYTES] * mix) / 255;
  };

  channels.forEach((channel, side) => {
    for (let b = 0; b < BANDS; b++) {
      const target = read(side * BANDS + b);
      const rate = target > channel.bands[b] ? 30 : 8;
      channel.bands[b] += (target - channel.bands[b]) * Math.min(1, dt * rate);
      channel.peaks[b] = Math.max(channel.bands[b], channel.peaks[b] - dt * 0.28);
    }
    // A damped spring, settling in about 300 ms like a real VU needle.
    channel.speed += ((read(BANDS * 2 + side) - channel.vu) * 190 - channel.speed * 22) * dt;
    channel.vu = Math.max(0, Math.min(1.02, channel.vu + channel.speed * dt));
  });
}

const atRest = (channels) => channels.every((c) => c.vu < 0.002 && c.peaks.every((p) => p < 0.002));

function drawSpectrum(g, w, h, channels, lit, columns) {
  const gap = columns === BANDS ? 22 : 10;
  const cell = (w - gap) / 2 / columns;
  const rowHeight = columns === BANDS ? 8 : 6;
  const rows = Math.floor(h / rowHeight);
  g.fillStyle = lit;
  channels.forEach((channel, side) => {
    for (let i = 0; i < columns; i++) {
      const from = Math.floor((i * BANDS) / columns);
      const to = Math.floor(((i + 1) * BANDS) / columns);
      const on = Math.round(Math.max(...channel.bands.subarray(from, to)) * rows);
      const peak = Math.round(Math.max(...channel.peaks.subarray(from, to)) * rows) - 1;
      const x = side * (w / 2 + gap / 2) + i * cell;
      for (let r = 0; r < rows; r++) {
        g.globalAlpha = r < on ? 0.62 + (0.38 * r) / rows : r === peak ? 1 : 0.1;
        g.fillRect(x, h - (r + 1) * rowHeight + 2, cell - 2, rowHeight - 2.5);
      }
    }
  });
  g.globalAlpha = 1;
}

// Two level bars: the needles' stand-in where there's no room for dials.
function drawBars(g, w, h, channels, lit) {
  const cells = 30;
  g.fillStyle = lit;
  channels.forEach((channel, side) => {
    for (let i = 0; i < cells; i++) {
      g.globalAlpha = i / cells < channel.vu - 0.002 ? 0.9 : 0.12;
      g.fillRect((i * w) / cells, h / 2 + (side ? 4 : -14), w / cells - 2, 10);
    }
  });
  g.globalAlpha = 1;
}

function drawNeedles(g, fullWidth, h, channels, face, edge) {
  const gap = 20;
  const w = Math.min((fullWidth - gap) / 2, h * 2.9);
  const left = (fullWidth - 2 * w - gap) / 2;
  const radius = h * 1.32;
  const pivot = h * 1.66;
  const sweep = Math.min(0.68, Math.asin(Math.min(1, (w * 0.42) / radius)));
  const angle = (fraction) => -sweep + fraction * 2 * sweep;
  const at = (a, r) => [w / 2 + r * Math.sin(a), pivot - r * Math.cos(a)];
  const line = (from, to, colour, width) => {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(...from);
    g.lineTo(...to);
    g.stroke();
  };
  const arc = (from, to, r, colour, width) => {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.beginPath();
    g.arc(w / 2, pivot, r, angle(from) - Math.PI / 2, angle(to) - Math.PI / 2);
    g.stroke();
  };

  channels.forEach((channel, side) => {
    g.save();
    g.translate(left + side * (w + gap), 0);
    g.beginPath();
    g.roundRect(0, 0, w, h, 4);
    g.clip();

    const backlight = g.createRadialGradient(w / 2, h * 0.95, h * 0.1, w / 2, h * 0.7, w * 0.62);
    backlight.addColorStop(0, face);
    backlight.addColorStop(0.55, face);
    backlight.addColorStop(1, edge);
    g.fillStyle = backlight;
    g.fillRect(0, 0, w, h);

    arc(0, vuFraction(0), radius, '#1a1a1a', 1.4);
    arc(vuFraction(0), 1, radius + 1.5, '#b5160d', 4);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `500 11px ${FONT}`;
    for (const [db, label] of VU_MARKS) {
      const a = angle(vuFraction(db));
      const colour = db >= 0 ? '#b5160d' : '#1a1a1a';
      line(at(a, radius), at(a, radius + (label ? 8 : 5)), colour, 1.3);
      if (label) {
        g.fillStyle = colour;
        g.fillText(label, ...at(a, radius + 16));
      }
    }
    g.fillStyle = '#1a1a1a';
    g.fillText(side ? 'R' : 'L', w - 14, h - 13);
    g.font = `500 14px ${FONT}`;
    g.fillText('VU', w / 2, h * 0.62);

    const a = angle(channel.vu);
    const [tipX, tipY] = at(a, radius + 6);
    const [baseX, baseY] = at(a, h * 0.5);
    line([baseX + 4, baseY + 3], [tipX + 4, tipY + 3], 'rgba(0,0,0,0.22)', 2.5);
    line([baseX, baseY], [tipX, tipY], '#111', 1.6);

    const shade = g.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0.35)');
    shade.addColorStop(0.16, 'rgba(0,0,0,0)');
    g.fillStyle = shade;
    g.fillRect(0, 0, w, h);
    g.restore();
  });
}

// The moving part of the display. `levels` is the ref from useTrackLevels
// and `now` the playback position in seconds.
export function Meter({ kind, small = false, finish, levels, now, isPlaying }) {
  const canvasRef = useRef(null);
  const channels = useRef(null);
  channels.current ??= [newChannel(), newChannel()];

  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas.getContext('2d');
    const style = getComputedStyle(document.documentElement);
    const colour = (name) => style.getPropertyValue(name).trim();
    const lit = colour('--hifi-lit');
    const face = colour('--hifi-face');
    const edge = colour('--hifi-face-edge');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

    function draw() {
      const ratio = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
      }
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, w, h);
      if (kind === 'spectrum') drawSpectrum(g, w, h, channels.current, lit, small ? BANDS / 2 : BANDS);
      else if (small) drawBars(g, w, h, channels.current, lit);
      else drawNeedles(g, w, h, channels.current, face, edge);
    }

    let request;
    let last = performance.now();
    function frame(time) {
      const elapsed = (time - last) / 1000;
      // With reduced motion, just step along a couple of times a second.
      if (!calm.matches || elapsed > 0.5) {
        last = time;
        advance(channels.current, levels.current, isPlaying ? now() : null, calm.matches ? 0.04 : Math.min(0.05, elapsed));
        draw();
      }
      if (isPlaying || !atRest(channels.current)) request = requestAnimationFrame(frame);
    }
    request = requestAnimationFrame(frame);

    const resized = new ResizeObserver(draw);
    resized.observe(canvas);
    document.fonts.ready.then(draw);
    return () => {
      cancelAnimationFrame(request);
      resized.disconnect();
    };
  }, [kind, small, finish, levels, now, isPlaying]);

  return <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 size-full" />;
}
