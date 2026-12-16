import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

const SWEEP = 270;
const angleFor = (value) => (value / 100 - 0.5) * SWEEP;

function tick(angle, from, to) {
  const rad = (angle * Math.PI) / 180;
  const at = (r) => `${50 + r * Math.sin(rad)} ${50 - r * Math.cos(rad)}`;
  return `M${at(from)}L${at(to)}`;
}

// Volume knob, 0-100. It only ever turns relative to where it is, so a stray
// click can't jump the volume. `limit` is the volume cap, marked in red.
export function Knob({ value, limit, disabled, title, onTurn, scale = false, className }) {
  const ref = useRef(null);
  const latest = useRef({});
  latest.current = { value, disabled, onTurn, max: limit ?? 100 };

  useEffect(() => {
    const el = ref.current;
    let level = null; // unrounded, while a gesture is in progress
    let lastAngle = null;
    let wheelTimer;

    function turnBy(amount) {
      const { max, onTurn: turn, disabled: locked } = latest.current;
      if (locked) return;
      const before = Math.round(level ?? latest.current.value);
      level = Math.max(0, Math.min(max, (level ?? latest.current.value) + amount));
      if (Math.round(level) !== before) turn(Math.round(level));
    }

    // Null close to the centre, where a tiny movement is a huge angle.
    function pointerAngle(event) {
      const box = el.getBoundingClientRect();
      const x = event.clientX - box.x - box.width / 2;
      const y = event.clientY - box.y - box.height / 2;
      if (Math.hypot(x, y) < box.width * 0.12) return null;
      return (Math.atan2(x, -y) * 180) / Math.PI;
    }

    function onPointerDown(event) {
      if (event.button !== 0 || latest.current.disabled) return;
      el.setPointerCapture(event.pointerId);
      lastAngle = pointerAngle(event);
      level = latest.current.value;
    }
    function onPointerMove(event) {
      if (!el.hasPointerCapture(event.pointerId)) return;
      const angle = pointerAngle(event);
      if (angle !== null && lastAngle !== null) {
        const delta = ((angle - lastAngle + 540) % 360) - 180;
        if (Math.abs(delta) < 60) turnBy((delta / SWEEP) * 100);
      }
      lastAngle = angle;
    }
    // Otherwise a turn also selects text on the page, and the next one drags
    // that selection instead of the knob.
    function onMouseDown(event) {
      event.preventDefault();
      el.focus({ preventScroll: true });
    }
    function onPointerEnd() {
      level = null;
      lastAngle = null;
    }
    function onWheel(event) {
      event.preventDefault();
      // A mouse notch is about 2 steps; trackpads send many small deltas.
      turnBy(Math.max(-2, Math.min(2, -event.deltaY / 50)));
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => (level = null), 400);
    }
    function onKeyDown(event) {
      const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[event.key];
      if (!step) return;
      event.preventDefault();
      level = null;
      turnBy(step);
      level = null;
    }

    el.addEventListener('mousedown', onMouseDown);
    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('lostpointercapture', onPointerEnd);
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(wheelTimer);
      el.removeEventListener('mousedown', onMouseDown);
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('lostpointercapture', onPointerEnd);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label="Volume"
      aria-valuemin={0}
      aria-valuemax={limit ?? 100}
      aria-valuenow={value ?? 0}
      aria-disabled={disabled || undefined}
      title={title}
      className={cn('hifi-knob', className)}
    >
      <div className="hifi-knob-skirt" />
      <svg viewBox="0 0 100 100" aria-hidden="true">
        {scale &&
          Array.from({ length: 21 }, (_, i) => i * 5).map((v) => (
            <path
              key={v}
              d={tick(angleFor(v), 39.5, v % 50 ? 43 : 45)}
              stroke="var(--hifi-ink)"
              strokeWidth={v % 50 ? 0.45 : 0.8}
            />
          ))}
        {limit != null && limit < 100 && (
          <path d={tick(angleFor(limit), 38.5, 48)} stroke="#d3261c" strokeWidth={scale ? 1.5 : 4} />
        )}
      </svg>
      <div className="hifi-knob-cap" />
      <div className="hifi-knob-mark" style={{ transform: `rotate(${angleFor(value ?? 0)}deg)` }} />
    </div>
  );
}
