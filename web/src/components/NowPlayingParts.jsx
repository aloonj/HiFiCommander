import { useState } from 'react';
import { Settings2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Slider } from '@/components/ui/slider';
import { Thumb } from '@/components/Thumb';

// Pieces shared by the plain and hi-fi players.

export function VolumeCapPopover({ maxVolume, onChange, children }) {
  const [draft, setDraft] = useState(maxVolume ?? 100);

  return (
    <Popover onOpenChange={(open) => open && setDraft(maxVolume ?? 100)}>
      <PopoverTrigger asChild>
        {children ?? (
          <Button size="icon" variant="ghost" title="Max volume limit">
            <Settings2 className="size-4" />
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-64 space-y-3">
        <div className="flex items-center justify-between text-sm font-medium">
          <span>Max volume</span>
          <span className="text-muted-foreground tabular-nums">{maxVolume == null ? 'No limit' : draft}</span>
        </div>
        <Slider
          min={1}
          max={100}
          step={1}
          value={[draft]}
          onValueChange={([v]) => setDraft(v)}
          onValueCommit={([v]) => onChange(v)}
        />
        <p className="text-xs text-muted-foreground">Caps how loud the volume slider can go for this renderer.</p>
        {maxVolume != null && (
          <Button size="sm" variant="secondary" className="w-full" onClick={() => onChange(null)}>
            Remove limit
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function AdjacentTrack({ track, label, onClick }) {
  if (!track) return <div className="hidden lg:block w-40" />;
  return (
    <button
      className="hidden lg:flex w-40 flex-col items-center gap-2 text-center opacity-50 hover:opacity-100 transition-opacity"
      title={label}
      onClick={onClick}
    >
      <Thumb src={track.albumArtURI} className="size-24 rounded-lg shadow-lg" />
      <div className="min-w-0 w-full">
        <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
        <div className="truncate text-sm font-medium">{track.title}</div>
        <div className="truncate text-xs text-muted-foreground">{track.artist}</div>
      </div>
    </button>
  );
}

// Artist or album name; a link to it in the library when we know where it is.
export function TrackLink({ target, onGo, className, children }) {
  if (!target) return <div className={className}>{children}</div>;
  return (
    <div className={className}>
      <button
        className="max-w-full truncate align-bottom hover:text-foreground hover:underline"
        onClick={() => onGo(target)}
      >
        {children}
      </button>
    </div>
  );
}
