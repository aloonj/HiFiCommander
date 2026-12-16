import { useEffect, useRef, useState } from 'react';
import { HifiPlayer } from '@/components/HifiPlayer';
import { useLyrics } from '@/components/LyricsPanel';
import { usePlaybackClock, useTrackLevels } from '@/lib/levels';
import { parseDuration, secondsToRelTime } from '@/lib/time';

const LYRICS_STORAGE_KEY = 'nodedlna-lyrics';

// Playback state for the player on show; HifiPlayer draws it.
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

  const levels = useTrackLevels(track?.res?.uri);
  const clock = usePlaybackClock({
    trackKey: track ? `${queueState.currentIndex}|${track.id}` : null,
    position: position ? parseDuration(position.relTime) : null,
    isPlaying,
  });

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
    clock.set(v);
    setDisplaySeconds(v);
    setSeekDraft(null);
  }

  function toggleMute() {
    setMuted(!muted);
    controller.setMute(!muted);
  }

  return (
    <HifiPlayer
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
      levels={levels}
      now={clock.now}
      expanded={expanded}
      onExpand={setExpanded}
    />
  );
}
