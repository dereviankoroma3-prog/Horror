import { useEffect, useRef, useState } from 'react';
import { Flashlight, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';
import { GameEndStats, HorrorGameEngine, HudSnapshot } from '../game/engine';

interface HorrorCanvasProps {
  paused: boolean;
  muted: boolean;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onReturnMenu: () => void;
  onGameOver: (stats: GameEndStats) => void;
  onEscaped: (stats: GameEndStats) => void;
}

const INITIAL_HUD: HudSnapshot = {
  keysCollected: 0,
  totalKeys: 5,
  stamina: 1,
  flashCooldown: 0,
  flashMaxCooldown: 5.5,
  elapsedSec: 0,
  flashesUsed: 0,
  doorUnlocked: false,
  threatProximity: 0,
  entityStunned: false,
  flashBurstActive: false,
  whisperCount: 0,
};

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function HorrorCanvas({
  paused,
  muted,
  onTogglePause,
  onToggleMute,
  onReturnMenu,
  onGameOver,
  onEscaped,
}: HorrorCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<HorrorGameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [showWhisper, setShowWhisper] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new HorrorGameEngine(
      canvas,
      (snap) => {
        setHud(snap);
        if (snap.whisperCount > 0) {
          setShowWhisper((prev) => (snap.whisperCount > prev ? snap.whisperCount : prev));
        }
      },
      onGameOver,
      onEscaped
    );
    engineRef.current = engine;
    engine.start();

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [onGameOver, onEscaped]);

  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused]);

  const handleTouchMove = (dx: number, dy: number) => {
    engineRef.current?.setTouchControls(dx, dy, false);
  };

  const flashReady = hud.flashCooldown <= 0.05;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#030304]">
      <canvas ref={canvasRef} className="block h-full w-full cursor-crosshair touch-none" />

      {/* Subtle film grain overlay */}
      <div className="film-grain pointer-events-none absolute inset-0 opacity-[0.045]" />

      {/* Threat proximity whisper flash */}
      {showWhisper > 0 && !paused && (
        <div
          key={`whisper-${showWhisper}`}
          className="anim-whisper-flash pointer-events-none absolute inset-x-0 top-14 flex justify-center"
        >
          <span
            className="font-display text-[clamp(1.6rem,4vw,3rem)] font-bold tracking-[0.28em] text-[#eceae4]/85"
            style={{
              fontFamily: 'var(--font-display)',
              textShadow: '0 0 24px rgba(185, 28, 28, 0.7)',
            }}
          >
            IT SEE YOU.
          </span>
        </div>
      )}

      {/* Unobtrusive Top HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-4 px-5 py-4 text-xs tracking-[0.16em] text-[#eceae4]/85">
        <div className="flex items-center gap-4 tabular-nums">
          <span>
            KEYS {hud.keysCollected}/{hud.totalKeys}
          </span>
          <span className="text-[#eceae4]/30">·</span>
          <span className={hud.doorUnlocked ? 'text-emerald-300' : 'text-[#eceae4]/60'}>
            {hud.doorUnlocked ? 'EXIT UNLOCKED' : 'EXIT LOCKED'}
          </span>
          <span className="hidden text-[#eceae4]/30 sm:inline">·</span>
          <span className="hidden text-[#eceae4]/60 sm:inline">{formatTime(hud.elapsedSec)}</span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              audioEngine.playUiTick();
              engineRef.current?.triggerFlash();
            }}
            disabled={!flashReady || paused}
            className={`flex h-9 items-center gap-1.5 border px-3 text-[11px] tracking-[0.14em] transition-colors whitespace-nowrap ${
              flashReady
                ? 'border-[#eceae4]/40 text-[#eceae4] hover:border-[#eceae4] hover:bg-[#eceae4]/10'
                : 'border-[#eceae4]/15 text-[#eceae4]/40'
            }`}
          >
            <Flashlight className="h-3.5 w-3.5" />
            <span className="tabular-nums">
              {flashReady ? 'FLASH [F]' : `${hud.flashCooldown.toFixed(1)}s`}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="flex h-9 w-9 items-center justify-center border border-[#eceae4]/20 text-[#eceae4]/75 transition-colors hover:border-[#eceae4]/50 hover:text-[#eceae4]"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              audioEngine.playUiTick();
              onTogglePause();
            }}
            aria-label={paused ? 'Resume game' : 'Pause game'}
            className="flex h-9 w-9 items-center justify-center border border-[#eceae4]/20 text-[#eceae4]/75 transition-colors hover:border-[#eceae4]/50 hover:text-[#eceae4]"
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Minimal Bottom Stamina Hairline + Quiet Controls Hint */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 px-5 py-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-3 text-[11px] tracking-[0.16em] text-[#eceae4]/55 tabular-nums">
            <span>STAMINA</span>
            <span>{Math.round(hud.stamina * 100)}%</span>
            {hud.entityStunned && <span className="text-[#eceae4]">· BLINDED</span>}
          </div>
          <div className="h-[2px] w-36 bg-white/15">
            <div
              className="h-full origin-left bg-[#eceae4]/80 transition-transform duration-100"
              style={{ transform: `scaleX(${hud.stamina})` }}
            />
          </div>
        </div>

        <p className="hidden text-[11px] tracking-[0.14em] text-[#eceae4]/42 md:block">
          WASD MOVE · SHIFT SPRINT · MOUSE AIM · F FLASH · ESC PAUSE
        </p>
      </div>

      {/* Touch Controls (shown only on coarse/small screens) */}
      <div className="absolute bottom-14 right-4 flex flex-col items-center gap-1.5 md:hidden">
        <button
          type="button"
          onPointerDown={() => handleTouchMove(0, -1)}
          onPointerUp={() => handleTouchMove(0, 0)}
          onPointerLeave={() => handleTouchMove(0, 0)}
          className="flex h-11 w-11 items-center justify-center border border-[#eceae4]/25 bg-black/50 text-xs text-[#eceae4]"
        >
          ▲
        </button>
        <div className="flex gap-1.5">
          <button
            type="button"
            onPointerDown={() => handleTouchMove(-1, 0)}
            onPointerUp={() => handleTouchMove(0, 0)}
            onPointerLeave={() => handleTouchMove(0, 0)}
            className="flex h-11 w-11 items-center justify-center border border-[#eceae4]/25 bg-black/50 text-xs text-[#eceae4]"
          >
            ◀
          </button>
          <button
            type="button"
            onPointerDown={() => handleTouchMove(0, 1)}
            onPointerUp={() => handleTouchMove(0, 0)}
            onPointerLeave={() => handleTouchMove(0, 0)}
            className="flex h-11 w-11 items-center justify-center border border-[#eceae4]/25 bg-black/50 text-xs text-[#eceae4]"
          >
            ▼
          </button>
          <button
            type="button"
            onPointerDown={() => handleTouchMove(1, 0)}
            onPointerUp={() => handleTouchMove(0, 0)}
            onPointerLeave={() => handleTouchMove(0, 0)}
            className="flex h-11 w-11 items-center justify-center border border-[#eceae4]/25 bg-black/50 text-xs text-[#eceae4]"
          >
            ▶
          </button>
        </div>
      </div>

      {/* Pause Overlay */}
      {paused && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-5 bg-black/78 px-6 backdrop-blur-[2px]">
          <h2
            className="font-display text-3xl tracking-[0.26em] text-[#eceae4]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            PAUSED
          </h2>
          <div className="flex w-full max-w-xs flex-col gap-3">
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiTick();
                onTogglePause();
              }}
              className="flex h-12 w-full items-center justify-center border border-[#eceae4]/45 bg-[#eceae4] text-xs font-medium tracking-[0.28em] text-[#050507] transition-colors hover:bg-white"
            >
              RESUME
            </button>
            <button
              type="button"
              onClick={() => {
                audioEngine.playUiTick();
                onReturnMenu();
              }}
              className="flex h-12 w-full items-center justify-center border border-[#eceae4]/25 text-xs tracking-[0.28em] text-[#eceae4]/80 transition-colors hover:border-[#eceae4]/60 hover:text-[#eceae4]"
            >
              TITLE MENU
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
