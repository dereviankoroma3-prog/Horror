import { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';

interface TitleScreenProps {
  mode: 'OPENING' | 'TITLE_MENU';
  soundActive: boolean;
  muted: boolean;
  bestTimeSec: number | null;
  onRevealComplete: () => void;
  onPlay: () => void;
  onExit: () => void;
  onToggleMute: () => void;
}

const REVEAL_DELAY_MS = 7000;

function formatBestTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function TitleScreen({
  mode,
  soundActive,
  muted,
  bestTimeSec,
  onRevealComplete,
  onPlay,
  onExit,
  onToggleMute,
}: TitleScreenProps) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [flashKey, setFlashKey] = useState(0);
  const [blinkKey, setBlinkKey] = useState(0);

  // Sync the 7-second opening directly to the background music position starting at 0:00.
  // If browser autoplay is blocked, hold at 0.0s until the user clicks to start both together.
  useEffect(() => {
    if (mode !== 'OPENING') return;

    setElapsedMs(0);
    setBlinkKey(0);

    let rafId = 0;
    let revealed = false;
    let blink1Fired = false;
    let blink2Fired = false;
    let fallbackStartMs: number | null = null;

    const tick = () => {
      if (revealed) return;

      const playing = audioEngine.isMusicPlaying();
      let currentMs = 0;

      if (playing) {
        currentMs = audioEngine.getCurrentTimeSec() * 1000;
      } else if (soundActive && muted) {
        if (fallbackStartMs === null) fallbackStartMs = performance.now();
        currentMs = performance.now() - fallbackStartMs;
      } else {
        // Hold at 0 until music actually begins playing so both start together
        currentMs = 0;
      }

      setElapsedMs(currentMs);

      if (!blink1Fired && currentMs >= 4750) {
        blink1Fired = true;
        setBlinkKey((k) => k + 1);
      }
      if (!blink2Fired && currentMs >= 6150) {
        blink2Fired = true;
        setBlinkKey((k) => k + 1);
      }

      if (currentMs >= REVEAL_DELAY_MS) {
        revealed = true;
        setFlashKey((k) => k + 1);
        onRevealComplete();
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [mode, soundActive, muted, onRevealComplete]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#030304]">
      {/* Deep cold spotlight behind the title menu */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-1000"
        style={{
          opacity: mode === 'TITLE_MENU' ? 1 : 0.28,
          background:
            'radial-gradient(circle at 50% 38%, rgba(44, 42, 48, 0.34) 0%, rgba(12, 11, 14, 0.72) 42%, rgba(3, 3, 4, 1) 82%)',
        }}
      />

      {/* Film grain + soft scanlines + breathing vignette */}
      <div className="film-grain anim-grain pointer-events-none absolute -inset-4 opacity-[0.07]" />
      <div className="scanlines pointer-events-none absolute inset-0 opacity-35" />
      <div
        className="anim-vignette-breathe pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, transparent 32%, rgba(0, 0, 0, 0.88) 100%)',
        }}
      />

      {/* Pre-reveal subtle darkness flicker */}
      {mode === 'OPENING' && blinkKey > 0 && (
        <div
          key={`blink-${blinkKey}`}
          className="anim-ambient-blink pointer-events-none absolute inset-0 bg-[#e8e8ee]"
        />
      )}

      {/* Main camera-flash reveal burst at t = 7.0s */}
      {flashKey > 0 && (
        <div
          key={`flash-${flashKey}`}
          className="anim-flash-burst pointer-events-none absolute inset-0 z-30 bg-[#f6f6f9]"
        />
      )}

      {/* OPENING STATE: waits at 0:00 if autoplay is blocked so music & 7s timer stay locked in sync */}
      {mode === 'OPENING' && (
        <div className="relative z-10 flex h-full w-full flex-col items-center justify-end pb-14">
          {!soundActive && !muted && (
            <button
              type="button"
              className="anim-subtle-pulse mb-6 border border-[#eceae4]/25 bg-black/50 px-6 py-3 text-xs tracking-[0.28em] text-[#eceae4]/85 transition-colors hover:border-[#eceae4]/60 hover:text-[#eceae4]"
            >
              CLICK TO START
            </button>
          )}
          <p className="anim-subtle-pulse mb-3 text-xs tracking-[0.32em] text-[#eceae4]/70">
            Loading{'.'.repeat((Math.floor(elapsedMs / 550) % 3) + 1)}
          </p>
          <div className="h-[1px] w-36 overflow-hidden bg-white/10">
            <div
              className="h-full origin-left bg-[#eceae4]/45"
              style={{ transform: `scaleX(${Math.min(1, elapsedMs / REVEAL_DELAY_MS)})` }}
            />
          </div>
        </div>
      )}

      {/* TITLE MENU STATE: Top "IT SEE YOU." title + Play & Exit buttons */}
      {mode === 'TITLE_MENU' && (
        <div className="relative z-10 flex h-full w-full flex-col items-center justify-between px-6 py-12 sm:py-16">
          {/* Top Title Anchor */}
          <header className="flex w-full flex-col items-center pt-2 sm:pt-6 text-center">
            <h1
              className="anim-title-reveal select-none font-display text-[clamp(2.4rem,7vw,5.4rem)] font-bold leading-none tracking-[0.24em] text-[#eceae4]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              IT SEE YOU.
            </h1>
            <div className="mt-5 h-[1px] w-28 bg-gradient-to-r from-transparent via-[#eceae4]/35 to-transparent" />
          </header>

          {/* Primary Play / Exit Controls */}
          <main className="anim-menu-reveal flex w-full max-w-xs flex-col items-center gap-4">
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiTick();
                onPlay();
              }}
              onMouseEnter={() => audioEngine.playUiTick()}
              className="group relative flex h-14 w-full items-center justify-center border border-[#eceae4]/40 bg-[#0b0b0e]/85 text-sm font-medium tracking-[0.34em] text-[#eceae4] transition-all duration-150 hover:border-[#eceae4] hover:bg-[#eceae4] hover:text-[#050507] active:scale-[0.98] whitespace-nowrap"
            >
              PLAY
            </button>

            <button
              type="button"
              onClick={() => {
                audioEngine.playUiTick();
                onExit();
              }}
              onMouseEnter={() => audioEngine.playUiTick()}
              className="group relative flex h-14 w-full items-center justify-center border border-[#eceae4]/20 bg-[#070709]/80 text-sm font-medium tracking-[0.34em] text-[#eceae4]/75 transition-all duration-150 hover:border-red-700/80 hover:bg-red-950/65 hover:text-[#f8f6f2] active:scale-[0.98] whitespace-nowrap"
            >
              EXIT
            </button>

            {bestTimeSec !== null && (
              <p className="mt-3 text-xs tracking-[0.2em] text-[#eceae4]/45 tabular-nums">
                BEST ESCAPE · {formatBestTime(bestTimeSec)}
              </p>
            )}
          </main>

          {/* Discreet Utility Footer */}
          <footer className="flex w-full max-w-4xl items-center justify-center text-xs text-[#eceae4]/50">
            <button
              type="button"
              onClick={onToggleMute}
              className="flex min-h-[40px] items-center gap-2 tracking-[0.14em] transition-colors hover:text-[#eceae4] whitespace-nowrap shrink-0"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              <span>{muted ? 'SOUND OFF' : 'SOUND ON'}</span>
            </button>
          </footer>
        </div>
      )}
    </div>
  );
}
