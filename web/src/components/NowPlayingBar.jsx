import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  MicVocal,
  Pause,
  Play,
  Repeat,
  Settings2,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DevicePicker } from '@/components/DevicePicker';
import { Thumb } from '@/components/Thumb';
import { formatSeconds, parseDuration, secondsToRelTime } from '@/lib/time';
import { formatLabel } from '@/lib/audioFormat';
import { SignalNote } from '@/components/SignalNote';
import { LyricsPanel, useLyrics } from '@/components/LyricsPanel';
import { cn } from '@/lib/utils';

const LYRICS_STORAGE_KEY = 'nodedlna-lyrics';

function VolumeCapPopover({ maxVolume, onChange }) {
  const [draft, setDraft] = useState(maxVolume ?? 100);

  return (
    <Popover onOpenChange={(open) => open && setDraft(maxVolume ?? 100)}>
      <PopoverTrigger asChild>
        <Button size="icon" variant="ghost" title="Max volume limit">
          <Settings2 className="size-4" />
        </Button>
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

function TransportControls({ controller, track, isPlaying, repeat, size = 'default' }) {
  const iconSize = size === 'large' ? 'size-5' : '';
  return (
    <>
      <Button
        size="icon"
        variant="ghost"
        disabled={!track}
        className={repeat ? 'text-primary' : undefined}
        title={repeat ? 'Repeat: on' : 'Repeat: off'}
        onClick={() => controller.setRepeat(!repeat)}
      >
        <Repeat className={iconSize} />
      </Button>
      <Button size="icon" variant="ghost" disabled={!track} onClick={() => controller.previous()}>
        <SkipBack className={`fill-current ${iconSize}`} />
      </Button>
      <Button
        size={size === 'large' ? 'lg' : 'icon'}
        className={size === 'large' ? 'size-14 rounded-full' : undefined}
        disabled={!track}
        onClick={() => (isPlaying ? controller.pause() : controller.resume())}
      >
        {isPlaying ? (
          <Pause className={`fill-current ${size === 'large' ? 'size-6' : ''}`} />
        ) : (
          <Play className={`fill-current ${size === 'large' ? 'size-6' : ''}`} />
        )}
      </Button>
      <Button size="icon" variant="ghost" disabled={!track} onClick={() => controller.next()}>
        <SkipForward className={`fill-current ${iconSize}`} />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        disabled={!track}
        title="Stop and clear queue"
        onClick={() => controller.stop()}
      >
        <Square className={`fill-current ${size === 'large' ? 'size-4' : 'size-3.5'}`} />
      </Button>
    </>
  );
}

function AdjacentTrack({ track, label, onClick }) {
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
function TrackLink({ target, onGo, className, children }) {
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

export function NowPlayingBar({
  rendererUdn,
  controller,
  queueState,
  renderers,
  onRendererChange,
  onManageDevices,
  linkFor,
  onNavigate,
}) {
  const track = queueState?.tracks?.[queueState.currentIndex];
  const artistLink = linkFor(track, 'artist');
  const albumLink = linkFor(track, 'album');
  const renderer = renderers.find((r) => r.udn === rendererUdn);

  // "on <player>" doubles as the player switcher, Spotify Connect style.
  function playerPicker(className, side) {
    return (
      <DevicePicker
        devices={renderers}
        selectedUdn={rendererUdn}
        onSelect={onRendererChange}
        onManage={onManageDevices}
        emptyText="No players found"
        side={side}
      >
        <button
          type="button"
          className={cn('flex min-w-0 items-center gap-0.5 text-muted-foreground hover:text-foreground', className)}
        >
          <span className="truncate">Playing on {renderer?.friendlyName ?? 'no player'}</span>
          <ChevronDown className="size-3 shrink-0" />
        </button>
      </DevicePicker>
    );
  }
  const prevTrack = queueState?.tracks?.[queueState.currentIndex - 1];
  const nextTrack = queueState?.tracks?.[queueState.currentIndex + 1];
  const transportState = queueState?.transportState;
  const isPlaying = transportState === 'PLAYING';
  const [expanded, setExpanded] = useState(false);

  const lyrics = useLyrics(track);
  const [showLyrics, setShowLyrics] = useState(() => localStorage.getItem(LYRICS_STORAGE_KEY) === '1');

  function toggleLyrics() {
    localStorage.setItem(LYRICS_STORAGE_KEY, showLyrics ? '0' : '1');
    setShowLyrics(!showLyrics);
  }

  function goTo(target) {
    setExpanded(false);
    onNavigate(target);
  }

  const [displaySeconds, setDisplaySeconds] = useState(0);
  const [seekDraft, setSeekDraft] = useState(null);
  const positionRef = useRef({ relSeconds: 0, receivedAt: Date.now() });

  // The renderer keeps reporting the last track's position/duration for a
  // moment even after we've stopped and cleared our queue; ignore it once
  // there's no current track in our own model.
  const position = track ? queueState?.position : null;
  const duration = position ? parseDuration(position.duration) : 0;

  useEffect(() => {
    if (!track) setExpanded(false);
  }, [track]);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e) => e.key === 'Escape' && setExpanded(false);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  useEffect(() => {
    if (!position) return;
    positionRef.current = { relSeconds: parseDuration(position.relTime), receivedAt: Date.now() };
  }, [position]);

  useEffect(() => {
    const tick = () => {
      if (!isPlaying) {
        setDisplaySeconds(positionRef.current.relSeconds);
        return;
      }
      const elapsed = (Date.now() - positionRef.current.receivedAt) / 1000;
      setDisplaySeconds(Math.min(duration, positionRef.current.relSeconds + elapsed));
    };
    tick();
    const interval = setInterval(tick, 500);
    return () => clearInterval(interval);
  }, [isPlaying, duration]);

  const [volume, setVolumeState] = useState(null);
  const [volumeFixed, setVolumeFixed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [maxVolume, setMaxVolume] = useState(null);

  useEffect(() => {
    if (!controller) return;
    controller.getVolumeLimit().then((r) => setMaxVolume(r.maxVolume)).catch(() => {});
  }, [rendererUdn]);

  useEffect(() => {
    if (!controller) return;
    let cancelled = false;
    const refresh = () =>
      controller
        .getVolume()
        .then((v) => {
          if (cancelled) return;
          setMuted(v.muted);
          setVolumeFixed(!!v.fixed);
          // Catch out-of-band volume changes (physical remote, another app)
          // that land above the cap and bring the renderer back in line.
          if (maxVolume != null && v.volume > maxVolume) {
            setVolumeState(maxVolume);
            controller.setVolume(maxVolume).catch(() => {});
          } else {
            setVolumeState(v.volume);
          }
        })
        .catch(() => {});
    refresh();
    const interval = setInterval(refresh, 10000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [rendererUdn, maxVolume]);

  function changeVolumeCap(next) {
    setMaxVolume(next);
    controller.setVolumeLimit(next).catch(() => {});
    if (next != null && volume > next) {
      setVolumeState(next);
      controller.setVolume(next).catch(() => {});
    }
  }

  if (!controller) {
    return <div className="border-t px-4 py-4 text-center text-sm text-muted-foreground">No renderer connected</div>;
  }

  const shownSeconds = seekDraft ?? displaySeconds;

  const seekBar = (
    <div className="flex-1 flex items-center gap-3 min-w-0">
      <span className="text-xs text-muted-foreground tabular-nums w-10 text-right shrink-0">
        {formatSeconds(shownSeconds)}
      </span>
      <Slider
        className="flex-1"
        min={0}
        max={duration || 1}
        step={1}
        disabled={!track}
        value={[shownSeconds]}
        onValueChange={([v]) => setSeekDraft(v)}
        onValueCommit={([v]) => {
          controller.seek(secondsToRelTime(v));
          positionRef.current = { relSeconds: v, receivedAt: Date.now() };
          setSeekDraft(null);
        }}
      />
      <span className="text-xs text-muted-foreground tabular-nums w-10 shrink-0">{formatSeconds(duration)}</span>
    </div>
  );

  const volumeControl = (
    <div className="flex items-center gap-1 w-44 shrink-0 mx-auto">
      <Button
        size="icon"
        variant="ghost"
        onClick={() => {
          const next = !muted;
          setMuted(next);
          controller.setMute(next);
        }}
      >
        {muted ? <VolumeX /> : <Volume2 />}
      </Button>
      <Slider
        min={0}
        max={maxVolume ?? 100}
        step={1}
        // A DAC without a hardware volume control stays at full scale, since
        // turning it down in software would alter the signal.
        disabled={volumeFixed}
        title={volumeFixed ? "Use the headphones' own volume control" : undefined}
        value={[volume ?? 0]}
        onValueChange={([v]) => setVolumeState(v)}
        onValueCommit={([v]) => controller.setVolume(v)}
      />
      <VolumeCapPopover maxVolume={maxVolume} onChange={changeVolumeCap} />
    </div>
  );

  return (
    <>
      {expanded && (
        <div className="fixed inset-0 z-50 bg-background flex flex-col items-center justify-center gap-6 p-8">
          <Button size="icon" variant="ghost" className="absolute top-4 right-4" onClick={() => setExpanded(false)}>
            <X />
          </Button>
          {lyrics && (
            <Button
              size="icon"
              variant={showLyrics ? 'secondary' : 'ghost'}
              className="absolute top-4 right-16"
              onClick={toggleLyrics}
              title={showLyrics ? 'Hide lyrics' : 'Show lyrics'}
            >
              <MicVocal />
            </Button>
          )}

          <div className="flex items-center justify-center gap-6 w-full">
            <AdjacentTrack track={prevTrack} label="Previous" onClick={() => controller.previous()} />
            {lyrics && showLyrics ? (
              <LyricsPanel
                lyrics={lyrics}
                seconds={displaySeconds}
                onSeek={(time) => controller.seek(secondsToRelTime(time))}
                className="w-full max-w-[min(60vw,420px)] aspect-square"
              />
            ) : (
              <Thumb src={track?.albumArtURI} className="w-full max-w-[min(60vw,420px)] aspect-square rounded-xl shadow-2xl" />
            )}
            <AdjacentTrack track={nextTrack} label="Next" onClick={() => controller.next()} />
          </div>

          <div className="text-center">
            <div className="text-2xl font-semibold">{track?.title}</div>
            <TrackLink className="text-muted-foreground" target={artistLink} onGo={goTo}>
              {track?.artist}
            </TrackLink>
            {track?.album && (
              <TrackLink className="text-sm text-muted-foreground mt-1" target={albumLink} onGo={goTo}>
                {track.album}
              </TrackLink>
            )}
            <div className="mt-3 flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
              {playerPicker()}
              {formatLabel(track?.res) && <span>· {formatLabel(track.res)}</span>}
              <SignalNote
                rendererUdn={rendererUdn}
                rendererName={renderer?.friendlyName}
                track={track}
                isPlaying={isPlaying}
              />
            </div>
          </div>

          <div className="w-full max-w-md">{seekBar}</div>

          <div className="flex items-center gap-4">
            <TransportControls
              controller={controller}
              track={track}
              isPlaying={isPlaying}
              repeat={queueState?.repeat}
              size="large"
            />
          </div>

          <div className="w-full max-w-[220px]">{volumeControl}</div>
        </div>
      )}

      <div className="border-t relative">
        <div
          className="md:hidden absolute top-0 left-0 h-0.5 bg-primary"
          style={{ width: `${duration ? Math.min(100, (shownSeconds / duration) * 100) : 0}%` }}
        />

        <div className="px-4 py-3 flex items-center gap-3 sm:gap-4">
          <div className="w-auto sm:w-56 min-w-0 shrink sm:shrink-0 flex items-center gap-3">
            <button
              className="shrink-0 disabled:cursor-default"
              disabled={!track}
              onClick={() => setExpanded(true)}
              aria-label="Expand now playing"
            >
              <Thumb src={track?.albumArtURI} className="size-11 rounded" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex w-full min-w-0 items-center gap-1">
                <div className="min-w-0 flex-1">
                  {track ? (
                    <>
                      <button
                        className="block w-full truncate text-left font-medium text-sm leading-5"
                        onClick={() => setExpanded(true)}
                      >
                        {track.title}
                      </button>
                      <TrackLink
                        className="truncate text-xs leading-4 text-muted-foreground"
                        target={artistLink}
                        onGo={goTo}
                      >
                        {track.artist}
                      </TrackLink>
                    </>
                  ) : (
                    <div className="truncate text-sm text-muted-foreground">Nothing playing</div>
                  )}
                </div>
                {track && (
                  <button
                    className="shrink-0 hidden sm:block"
                    onClick={() => setExpanded(true)}
                    aria-label="Expand now playing"
                  >
                    <ChevronUp className="size-3.5 text-muted-foreground" />
                  </button>
                )}
              </div>
              {formatLabel(track?.res) && (
                <div className="flex min-w-0 items-center gap-1 text-xs leading-4 text-muted-foreground">
                  <span className="truncate">{formatLabel(track.res)}</span>
                  <SignalNote
                    rendererUdn={rendererUdn}
                    rendererName={renderer?.friendlyName}
                    track={track}
                    isPlaying={isPlaying}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <TransportControls controller={controller} track={track} isPlaying={isPlaying} repeat={queueState?.repeat} />
          </div>

          <div className="hidden md:flex flex-1 items-center gap-3 min-w-0">{seekBar}</div>

          <div className="hidden lg:flex">{volumeControl}</div>

          <Popover>
            <PopoverTrigger asChild>
              <Button size="icon" variant="ghost" className="lg:hidden shrink-0">
                {muted ? <VolumeX /> : <Volume2 />}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64">
              {volumeControl}
            </PopoverContent>
          </Popover>
        </div>

        {/* Its own centred line, away from the expand chevron by the title. */}
        <div className="flex justify-center px-4 pb-1.5 -mt-1.5 text-xs">{playerPicker('min-w-0', 'top')}</div>
      </div>
    </>
  );
}
