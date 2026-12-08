import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

// Lyrics for the given track: { lines } when timed, { text } when not,
// null while loading or when there are none.
export function useLyrics(track) {
  const [lyrics, setLyrics] = useState(null);
  const key = track ? `${track.id}|${track.artist}|${track.title}` : null;

  useEffect(() => {
    setLyrics(null);
    if (!track) return;
    let cancelled = false;
    api
      .getLyrics(track)
      .then((found) => !cancelled && setLyrics(found.lines || found.text ? found : null))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [key]);

  return lyrics;
}

export function LyricsPanel({ lyrics, seconds, onSeek, className }) {
  const activeRef = useRef(null);
  // Lines land a touch early so the eye is there as the words are sung.
  const active = lyrics.lines ? lyrics.lines.findLastIndex((line) => line.time <= seconds + 0.4) : -1;

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [active]);

  return (
    <div className={cn('overflow-y-auto text-center', className)}>
      {lyrics.lines ? (
        <div className="py-[40%]">
          {lyrics.lines.map((line, i) => (
            <button
              key={i}
              ref={i === active ? activeRef : null}
              onClick={() => onSeek(line.time)}
              className={cn(
                'block w-full px-2 py-1.5 text-lg leading-snug transition-colors',
                i === active ? 'font-semibold text-foreground' : 'text-muted-foreground/60 hover:text-muted-foreground'
              )}
            >
              {line.text || '♪'}
            </button>
          ))}
        </div>
      ) : (
        <div className="whitespace-pre-wrap py-2 leading-relaxed text-muted-foreground">{lyrics.text}</div>
      )}
    </div>
  );
}
