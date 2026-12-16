import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Slider } from '@/components/ui/slider';

export function VolumeCapPopover({ maxVolume, onChange, children }) {
  const [draft, setDraft] = useState(maxVolume ?? 100);

  return (
    <Popover onOpenChange={(open) => open && setDraft(maxVolume ?? 100)}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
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
        <p className="text-xs text-muted-foreground">Caps how far the volume knob can turn for this renderer.</p>
        {maxVolume != null && (
          <Button size="sm" variant="secondary" className="w-full" onClick={() => onChange(null)}>
            Remove limit
          </Button>
        )}
      </PopoverContent>
    </Popover>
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
