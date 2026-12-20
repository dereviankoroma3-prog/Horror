import { useEffect, useRef, useState } from 'react';
import { Flashlight, Hand, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';
import { GameEndStats } from '../game/engine';
import { HorrorGame3DEngine, Hud3DSnapshot } from '../game3d/engine3d';

interface HorrorCanvas3DProps {
  paused: boolean;
  muted: boolean;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onReturnMenu: () => void;
  onGameOver: (stats: GameEndStats) => void;
  onEscaped: (stats: GameEndStats) => void;
}

const INITIAL_HUD: Hud3DSnapshot = {
  keysCollected: 0,
  totalKeys: 5,
  floor: 2,
  stamina: 1,
  flashCooldown: 0,
  flashMaxCooldown: 5.5,
  elapsedSec: 0,
  flashesUsed: 0,
  doorUnlocked: false,
  crouching: false,
  pointerLocked: false,
  promptText: null,
  threatProximity: 0,
  entityStunned: false,
  whisperCount: 0,
  flashBurstAlpha: 0,
};

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function HorrorCanvas3D({
  paused,
  muted,
  onTogglePause,
  onToggleMute,
  onReturnMenu,
  onGameOver,
  onEscaped,
}: HorrorCanvas3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HorrorGame3DEngine | null>(null);
  const [hud, setHud] = useState<Hud3DSnapshot>(INITIAL_HUD);
  const [showWhisper, setShowWhisper] = useState(0);

  const onGameOverRef = useRef(onGameOver);
  const onEscapedRef = useRef(onEscaped);
  onGameOverRef.current = onGameOver;
  onEscapedRef.current = onEscaped;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const engine = new HorrorGame3DEngine(
      mount,
      (snap) => {
        setHud(snap);
        if (snap.whisperCount > 0) {
          setShowWhisper((prev) => (snap.whisperCount > prev ? snap.whisperCount : prev));
        }
      },
      (stats) => onGameOverRef.current(stats),
      (stats) => onEscapedRef.current(stats)
    );
    engineRef.current = engine;
    engine.start();

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused]);

  const flashReady = hud.flashCooldown <= 0.05;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#050507]">
      {/* Dedicated WebGL Mount Container (isolated from sibling HUD overlays) */}
      <div ref={mountRef} className="h-full w-full cursor-crosshair" />

      {/* Crimson threat edge vignette (no backdrop-blur over WebGL) */}
      {hud.threatProximity > 0.08 && !hud.entityStunned && (
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-200"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, transparent 45%, rgba(120, 14, 18, 0.55) 100%)',
            opacity: hud.threatProximity,
          }}
        />
      )}

      {/* Visual camera flash overlay */}
      {hud.flashBurstAlpha > 0.01 && (
        <div
          className="pointer-events-none absolute inset-0 bg-[#f8f8fb]"
          style={{ opacity: hud.flashBurstAlpha }}
        />
      )}

      {/* Threat proximity whisper text */}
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

      {/* Center subtle crosshair + interactive prompt */}
      {!paused && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <div className="h-1.5 w-1.5 rounded-full bg-[#eceae4]/65 shadow-[0_0_6px_rgba(0,0,0,0.9)]" />
          {hud.promptText && (
            <button
              type="button"
              onClick={() => engineRef.current?.interact()}
              className="pointer-events-auto mt-5 border border-[#eceae4]/45 bg-[#08080b]/88 px-4 py-2 text-xs tracking-[0.2em] text-[#eceae4] transition-colors hover:border-[#eceae4]"
            >
              {hud.promptText}
            </button>
          )}
        </div>
      )}

      {/* Unobtrusive Top HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-4 px-5 py-4 text-xs tracking-[0.16em] text-[#eceae4]/85">
        <div className="flex items-center gap-3 bg-[#050507]/65 px-3 py-2 tabular-nums">
          <span>FLOOR {hud.floor}</span>
          <span className="hidden text-[#eceae4]/30 sm:inline">·</span>
          <span className="hidden text-[#eceae4]/60 sm:inline">{formatTime(hud.elapsedSec)}</span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => engineRef.current?.triggerFlash()}
            disabled={!flashReady || paused}
            className={`flex h-9 items-center gap-1.5 border bg-[#050507]/75 px-3 text-[11px] tracking-[0.14em] transition-colors whitespace-nowrap ${
              flashReady
                ? 'border-[#eceae4]/40 text-[#eceae4] hover:border-[#eceae4]'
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
            className="flex h-9 w-9 items-center justify-center border border-[#eceae4]/25 bg-[#050507]/75 text-[#eceae4]/80 transition-colors hover:border-[#eceae4]/60 hover:text-[#eceae4]"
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
            className="flex h-9 w-9 items-center justify-center border border-[#eceae4]/25 bg-[#050507]/75 text-[#eceae4]/80 transition-colors hover:border-[#eceae4]/60 hover:text-[#eceae4]"
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Bottom Stamina + Quiet Controls Bar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 px-5 py-4">
        <div className="flex flex-col gap-1.5 bg-[#050507]/60 px-3 py-2">
          <div className="flex items-center gap-3 text-[11px] tracking-[0.16em] text-[#eceae4]/65 tabular-nums">
            <span>STAMINA {Math.round(hud.stamina * 100)}%</span>
            {hud.crouching && <span className="text-[#eceae4]">· CROUCH</span>}
            {hud.entityStunned && <span className="text-[#eceae4]">· BLINDED</span>}
          </div>
          <div className="h-[2px] w-36 bg-white/15">
            <div
              className="h-full origin-left bg-[#eceae4]/80 transition-transform duration-100"
              style={{ transform: `scaleX(${hud.stamina})` }}
            />
          </div>
        </div>

        <p className="hidden bg-[#050507]/60 px-3 py-2 text-[11px] tracking-[0.14em] text-[#eceae4]/52 md:block">
          {hud.pointerLocked
            ? 'WASD MOVE · SHIFT SPRINT · C CROUCH · E USE · F FLASH · ESC PAUSE'
            : 'CLICK OR DRAG TO LOOK · WASD MOVE · E USE · F FLASH'}
        </p>
      </div>

      {/* Touch Controls for mobile/tablets */}
      <div className="absolute bottom-16 right-4 flex items-end gap-3 md:hidden">
        <button
          type="button"
          onClick={() => engineRef.current?.interact()}
          className="flex h-11 w-11 items-center justify-center border border-[#eceae4]/35 bg-[#050507]/80 text-[#eceae4]"
          aria-label="Interact"
        >
          <Hand className="h-4 w-4" />
        </button>
        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            onPointerDown={() => engineRef.current?.setTouchMove(0, -1)}
            onPointerUp={() => engineRef.current?.setTouchMove(0, 0)}
            onPointerLeave={() => engineRef.current?.setTouchMove(0, 0)}
            className="flex h-11 w-11 items-center justify-center border border-[#eceae4]/30 bg-[#050507]/75 text-xs text-[#eceae4]"
          >
            ▲
          </button>
          <div className="flex gap-1.5">
            <button
              type="button"
              onPointerDown={() => engineRef.current?.setTouchMove(-1, 0)}
              onPointerUp={() => engineRef.current?.setTouchMove(0, 0)}
              onPointerLeave={() => engineRef.current?.setTouchMove(0, 0)}
              className="flex h-11 w-11 items-center justify-center border border-[#eceae4]/30 bg-[#050507]/75 text-xs text-[#eceae4]"
            >
              ◀
            </button>
            <button
              type="button"
              onPointerDown={() => engineRef.current?.setTouchMove(0, 1)}
              onPointerUp={() => engineRef.current?.setTouchMove(0, 0)}
              onPointerLeave={() => engineRef.current?.setTouchMove(0, 0)}
              className="flex h-11 w-11 items-center justify-center border border-[#eceae4]/30 bg-[#050507]/75 text-xs text-[#eceae4]"
            >
              ▼
            </button>
            <button
              type="button"
              onPointerDown={() => engineRef.current?.setTouchMove(1, 0)}
              onPointerUp={() => engineRef.current?.setTouchMove(0, 0)}
              onPointerLeave={() => engineRef.current?.setTouchMove(0, 0)}
              className="flex h-11 w-11 items-center justify-center border border-[#eceae4]/30 bg-[#050507]/75 text-xs text-[#eceae4]"
            >
              ▶
            </button>
          </div>
        </div>
      </div>

      {/* Pause Overlay (solid rgba, no backdrop-filter over WebGL) */}
      {paused && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-5 bg-[#040406]/84 px-6">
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
