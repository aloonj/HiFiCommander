import { cn } from '@/lib/utils';
import { formatSeconds, parseDuration } from '@/lib/time';

export function QueuePanel({ queueState, onJump }) {
  const tracks = queueState?.tracks ?? [];
  const currentIndex = queueState?.currentIndex ?? -1;
  // With one artist throughout, the titles are enough.
  const mixed = tracks.some((t) => t.artist !== tracks[0].artist);

  return (
    <div className="w-full h-[35%] max-h-56 md:max-h-none md:h-auto md:w-72 shrink-0 border-t md:border-t-0 md:border-l flex flex-col">
      <div className="px-4 py-3 border-b text-sm font-medium">
        Queue
        {tracks.length > 0 && <span className="ml-1.5 text-muted-foreground font-normal">{tracks.length}</span>}
      </div>
      <div className="flex-1 overflow-y-auto">
        {tracks.length === 0 && (
          <div className="p-4 text-sm text-muted-foreground">Nothing queued</div>
        )}
        {tracks.map((track, i) => (
          <button
            key={`${track.id}-${i}`}
            onClick={() => onJump(i)}
            aria-current={i === currentIndex || undefined}
            className={cn(
              'w-full flex items-center gap-3 px-4 py-2 text-left text-sm hover:bg-accent',
              i === currentIndex && 'bg-accent'
            )}
          >
            <span className="w-5 shrink-0 text-right text-muted-foreground tabular-nums">{i + 1}</span>
            <div className="flex-1 min-w-0">
              <div className={cn('truncate', i === currentIndex && 'font-medium')}>{track.title}</div>
              {mixed && track.artist && <div className="text-xs text-muted-foreground truncate">{track.artist}</div>}
            </div>
            {track.res?.duration && (
              <span className="text-xs text-muted-foreground shrink-0 tabular-nums">
                {formatSeconds(parseDuration(track.res.duration))}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
