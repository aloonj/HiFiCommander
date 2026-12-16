import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  MicVocal,
  Pause,
  Play,
  Repeat,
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
import { AdjacentTrack, TrackLink, VolumeCapPopover } from '@/components/NowPlayingParts';
import { HifiPlayer } from '@/components/HifiPlayer';
import { usePlayerStyle } from '@/lib/playerStyle';
import { cn } from '@/lib/utils';

const LYRICS_STORAGE_KEY = 'nodedlna-lyrics';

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
  const playerStyle = usePlayerStyle();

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
    if (track) return;
    setExpanded(false);
    setDisplaySeconds(0);
    positionRef.current = { relSeconds: 0, receivedAt: Date.now() };
  }, [track]);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e) => e.key === 'Escape' && !e.defaultPrevented && setExpanded(false);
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

  // The local player's controller closes over its current volume, so the
  // refresh below has to use the latest one.
  const controllerRef = useRef(controller);
  controllerRef.current = controller;

  // Volume changes sent while a knob is turning: one request at a time,
  // always with the newest value, so a slow renderer isn't flooded.
  const turning = useRef({ busy: false, next: null, at: 0 });

  // Unknown until the new renderer reports it; never carry one's over.
  useEffect(() => {
    turning.current.next = null;
    turning.current.at = 0;
    setVolumeState(null);
    setVolumeFixed(false);
    setMaxVolume(null);
  }, [rendererUdn]);

  async function turnVolume(next) {
    const t = turning.current;
    setVolumeState(next);
    t.next = { controller, volume: next };
    t.at = Date.now();
    if (t.busy) return;
    t.busy = true;
    while (t.next) {
      const { controller: target, volume: value } = t.next;
      t.next = null;
      await Promise.resolve(target.setVolume(value)).catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    t.busy = false;
  }

  useEffect(() => {
    if (!controller) return;
    controller.getVolumeLimit().then((r) => setMaxVolume(r.maxVolume)).catch(() => {});
  }, [rendererUdn]);

  useEffect(() => {
    if (!controller) return;
    let cancelled = false;
    const refresh = () => {
      const askedAt = Date.now();
      controllerRef.current
        .getVolume()
        .then((v) => {
          // An answer from before or during a turn of the knob is stale.
          if (cancelled || turning.current.busy || turning.current.at >= askedAt) return;
          setMuted(v.muted);
          setVolumeFixed(!!v.fixed);
          // Catch out-of-band volume changes (physical remote, another app)
          // that land above the cap and bring the renderer back in line.
          if (maxVolume != null && v.volume > maxVolume) {
            setVolumeState(maxVolume);
            controllerRef.current.setVolume(maxVolume).catch(() => {});
          } else {
            setVolumeState(v.volume);
          }
        })
        .catch(() => {});
    };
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

  function commitSeek(v) {
    controller.seek(secondsToRelTime(v));
    positionRef.current = { relSeconds: v, receivedAt: Date.now() };
    setDisplaySeconds(v);
    setSeekDraft(null);
  }

  function toggleMute() {
    setMuted(!muted);
    controller.setMute(!muted);
  }

  if (playerStyle !== 'plain') {
    return (
      <HifiPlayer
        finish={playerStyle}
        rendererUdn={rendererUdn}
        rendererName={renderer?.friendlyName}
        renderers={renderers}
        onRendererChange={onRendererChange}
        onManageDevices={onManageDevices}
        controller={controller}
        track={track}
        prevTrack={prevTrack}
        nextTrack={nextTrack}
        isPlaying={isPlaying}
        repeat={queueState?.repeat}
        artistLink={artistLink}
        albumLink={albumLink}
        onGo={goTo}
        seconds={shownSeconds}
        duration={duration}
        onSeekDraft={setSeekDraft}
        onSeek={commitSeek}
        volume={volume}
        volumeFixed={volumeFixed}
        maxVolume={maxVolume}
        muted={muted}
        onVolume={turnVolume}
        onMute={toggleMute}
        onVolumeCap={changeVolumeCap}
        lyrics={lyrics}
        showLyrics={showLyrics}
        onToggleLyrics={toggleLyrics}
        expanded={expanded}
        onExpand={setExpanded}
      />
    );
  }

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
        onValueCommit={([v]) => commitSeek(v)}
      />
      <span className="text-xs text-muted-foreground tabular-nums w-10 shrink-0">{formatSeconds(duration)}</span>
    </div>
  );

  const volumeControl = (
    <div className="flex items-center gap-1 w-44 shrink-0 mx-auto">
      <Button
        size="icon"
        variant="ghost"
        onClick={toggleMute}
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
