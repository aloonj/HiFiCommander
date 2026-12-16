import {
  AlignLeft,
  ChevronDown,
  Pause,
  Play,
  Repeat,
  Settings2,
  SkipBack,
  SkipForward,
  Square,
  VolumeX,
} from 'lucide-react';
import { Slider } from '@/components/ui/slider';
import { Knob } from '@/components/Knob';
import { LyricsPanel } from '@/components/LyricsPanel';
import { Meter } from '@/components/Meter';
import { TrackLink, VolumeCapPopover } from '@/components/NowPlayingParts';
import { PanelOptions } from '@/components/PanelOptions';
import { SignalNote } from '@/components/SignalNote';
import { Thumb } from '@/components/Thumb';
import { formatLabel } from '@/lib/audioFormat';
import { brushedMetal, selectMeter, useFinish, useMeter } from '@/lib/panel';
import { formatSeconds } from '@/lib/time';
import { cn } from '@/lib/utils';

function Key({ className, ...props }) {
  return <button type="button" className={cn('hifi-key', className)} {...props} />;
}

// The track before or after, beside the artwork.
function SideTrack({ track, label, onClick }) {
  if (!track) return <div className="hidden w-40 lg:block" />;
  return (
    <button
      type="button"
      className="hidden w-40 text-left opacity-60 transition-opacity hover:opacity-100 lg:block"
      title={label}
      onClick={onClick}
    >
      <Thumb src={track.albumArtURI} className="mb-2.5 aspect-square w-full rounded" />
      <div className="truncate text-sm">{track.title}</div>
      <div className="truncate text-[13px] text-muted-foreground">{track.artist}</div>
    </button>
  );
}

// The player as a hi-fi front panel: a slim bar under the library that opens
// into the full faceplate. Playback state and actions come from NowPlayingBar.
export function HifiPlayer({
  rendererUdn,
  rendererName,
  renderers,
  onRendererChange,
  onManageDevices,
  controller,
  track,
  prevTrack,
  nextTrack,
  isPlaying,
  repeat,
  artistLink,
  albumLink,
  onGo,
  seconds,
  duration,
  onSeekDraft,
  onSeek,
  volume,
  volumeFixed,
  maxVolume,
  muted,
  onVolume,
  onMute,
  onVolumeCap,
  lyrics,
  showLyrics,
  onToggleLyrics,
  levels,
  now,
  expanded,
  onExpand,
}) {
  const finish = useFinish();
  const meter = useMeter();
  const panel = {
    'data-playing': isPlaying || undefined,
    style: { '--hifi-brush': brushedMetal(finish) },
  };

  const options = (
    <PanelOptions
      expanded={expanded}
      onExpand={onExpand}
      renderers={renderers}
      rendererUdn={rendererUdn}
      rendererName={rendererName}
      onRendererChange={onRendererChange}
      onManageDevices={onManageDevices}
    />
  );
  const meterProps = { kind: meter, finish, levels, now, isPlaying };

  const transport = (
    <>
      <Key className="wide optional" disabled={!track} aria-label="Previous" onClick={() => controller.previous()}>
        <SkipBack />
      </Key>
      <Key
        className="wide"
        disabled={!track}
        aria-label={isPlaying ? 'Pause' : 'Play'}
        onClick={() => (isPlaying ? controller.pause() : controller.resume())}
      >
        {isPlaying ? <Pause /> : <Play />}
      </Key>
      <Key
        className="wide optional"
        disabled={!track}
        aria-label="Stop and clear queue"
        title="Stop and clear queue"
        onClick={() => controller.stop()}
      >
        <Square className="p-0.5" />
      </Key>
      <Key className="wide" disabled={!track} aria-label="Next" onClick={() => controller.next()}>
        <SkipForward />
      </Key>
    </>
  );

  const seekBar = (
    <div className="flex w-full min-w-0 items-center gap-3">
      <span className="hifi-time">{formatSeconds(seconds)}</span>
      <Slider
        className="flex-1"
        min={0}
        max={duration || 1}
        step={1}
        disabled={!track}
        value={[seconds]}
        onValueChange={([v]) => onSeekDraft(v)}
        onValueCommit={([v]) => onSeek(v)}
      />
      <span className="hifi-time text-right">{formatSeconds(duration)}</span>
    </div>
  );

  const readout = volumeFixed ? 'Fixed' : muted ? 'Mute' : (volume ?? '');

  const knob = (props) => (
    <Knob
      value={volume}
      limit={volumeFixed ? null : maxVolume}
      // A DAC without a hardware volume control stays at full scale, since
      // turning it down in software would alter the signal.
      disabled={volumeFixed || volume === null}
      title={volumeFixed ? "Use the headphones' own volume control" : undefined}
      onTurn={onVolume}
      {...props}
    />
  );

  return (
    <>
      {expanded && (
        <div className="hifi-now fixed inset-0 z-50 flex flex-col">
          <div className="flex min-h-0 flex-1 items-center justify-center gap-14 p-6">
            <SideTrack track={prevTrack} label="Previous" onClick={() => controller.previous()} />
            <div className="aspect-square h-full max-h-[460px] min-w-0 max-w-full">
              {lyrics && showLyrics ? (
                <LyricsPanel lyrics={lyrics} seconds={seconds} onSeek={onSeek} className="hifi-lyrics size-full" />
              ) : (
                <Thumb src={track?.albumArtURI} className="size-full rounded-md shadow-2xl" />
              )}
            </div>
            <SideTrack track={nextTrack} label="Next" onClick={() => controller.next()} />
          </div>

          <div className="hifi hifi-metal hifi-deck" {...panel}>
            <div className="hifi-row hifi-deck-top">
              <div className="flex min-w-0 items-center gap-2">
                <button
                  type="button"
                  className="-ml-2 p-2"
                  aria-label="Close now playing"
                  onClick={() => onExpand(false)}
                >
                  <ChevronDown className="size-5" />
                </button>
                <span className="truncate">Playing on {rendererName ?? 'no player'}</span>
              </div>
              <div className="hifi-right font-semibold">HiFiCommander</div>
            </div>

            <div className="hifi-glass hifi-row">
              <div className="hifi-lit flex min-w-0 flex-col justify-between self-stretch">
                <div className="min-w-0">
                  <div className="hifi-title" title={track?.title}>
                    {track?.title ?? 'Nothing playing'}
                  </div>
                  <div className="hifi-sub">
                    <TrackLink className="min-w-0 truncate" target={artistLink} onGo={onGo}>
                      {track?.artist}
                    </TrackLink>
                    {track?.album && (
                      <TrackLink className="min-w-0 truncate" target={albumLink} onGo={onGo}>
                        {track.album}
                      </TrackLink>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="hifi-meter"
                  aria-label="Switch meters"
                  title="Switch meters"
                  onClick={() => selectMeter(meter === 'spectrum' ? 'needles' : 'spectrum')}
                >
                  <Meter {...meterProps} />
                </button>
                {seekBar}
              </div>
              <div className="hifi-read hifi-right hifi-lit">
                <div className="hifi-volume">{readout}</div>
                <div className="hifi-format">
                  <span>{formatLabel(track?.res)}</span>
                  <SignalNote rendererUdn={rendererUdn} rendererName={rendererName} track={track} isPlaying={isPlaying} />
                </div>
              </div>
            </div>

            {knob({ scale: true })}

            <div className="hifi-row hifi-deck-keys">
              <div className="flex justify-center gap-[3px]">
                <Key
                  disabled={!track}
                  aria-label="Repeat"
                  title={repeat ? 'Repeat: on' : 'Repeat: off'}
                  aria-pressed={!!repeat}
                  onClick={() => controller.setRepeat(!repeat)}
                >
                  <Repeat className="outline-icon" />
                </Key>
                {transport}
              </div>
              <div className="hifi-right flex justify-end gap-[3px]">
                {lyrics && (
                  <Key
                    aria-label="Lyrics"
                    title={showLyrics ? 'Hide lyrics' : 'Show lyrics'}
                    aria-pressed={showLyrics}
                    onClick={onToggleLyrics}
                  >
                    <AlignLeft className="outline-icon" />
                  </Key>
                )}
                <Key aria-label="Mute" title="Mute" aria-pressed={muted} onClick={onMute}>
                  <VolumeX />
                </Key>
                <VolumeCapPopover maxVolume={maxVolume} onChange={onVolumeCap}>
                  <Key aria-label="Max volume limit" title="Max volume limit">
                    <Settings2 className="outline-icon" />
                  </Key>
                </VolumeCapPopover>
              </div>
            </div>
            {options}
          </div>
        </div>
      )}

      <div className="hifi hifi-metal" {...panel}>
        <div className="hifi-slim">
          <div className="flex shrink-0 gap-[3px]">{transport}</div>
          <div className="hifi-glass">
            <button
              type="button"
              className="hifi-open"
              aria-label="Open now playing"
              onClick={() => onExpand(true)}
            >
              <Thumb src={track?.albumArtURI} className="size-14 shrink-0 rounded-xs bg-transparent text-inherit" />
              <div className="hifi-lit min-w-0">
                <div className="truncate text-lg leading-tight font-medium">{track?.title ?? 'Nothing playing'}</div>
                <div className="truncate text-sm">{track?.artist}</div>
              </div>
            </button>
            <div className="hifi-mid hifi-lit">{seekBar}</div>
            <div className="hifi-mini-meter" data-kind={meter}>{!expanded && <Meter {...meterProps} small />}</div>
            <div className="hifi-level hifi-lit">{readout}</div>
          </div>
          {knob()}
        </div>
        {options}
      </div>
    </>
  );
}
