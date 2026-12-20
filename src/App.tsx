import { useCallback, useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { audioEngine } from './audio/AudioEngine';
import { HorrorCanvas3D } from './components/HorrorCanvas3D';
import { TitleScreen } from './components/TitleScreen';
import { GameEndStats } from './game/engine';

type AppState =
  | 'OPENING'
  | 'TITLE_MENU'
  | 'PLAYING'
  | 'GAME_OVER'
  | 'ESCAPED'
  | 'EXIT_SCREEN';

const BEST_TIME_KEY = 'it_see_you_best_time_sec';

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const [state, setState] = useState<AppState>('OPENING');
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [soundActive, setSoundActive] = useState(false);
  const [sessionId, setSessionId] = useState(0);
  const [transitionFlash, setTransitionFlash] = useState(0);
  const [endStats, setEndStats] = useState<GameEndStats | null>(null);
  const [bestTimeSec, setBestTimeSec] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(BEST_TIME_KEY);
      if (!saved) return null;
      const n = Number(saved);
      return Number.isFinite(n) && n > 0 ? n : null;
    } catch {
      return null;
    }
  });

  // Start looping background music immediately and fall back to first user gesture if autoplay is blocked
  useEffect(() => {
    let active = true;

    audioEngine.tryStartMusic(true).then((ok) => {
      if (active) setSoundActive(ok);
    });

    const unlock = () => {
      if (audioEngine.isGameMusicActive()) return;
      if (!audioEngine.isMusicPlaying() && !audioEngine.isMuted()) {
        audioEngine.restartMusicFromStart().then((ok) => {
          if (active && ok) setSoundActive(true);
        });
      }
    };

    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });

    return () => {
      active = false;
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // ESC key toggles pause during play
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && state === 'PLAYING') {
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state]);

  const fireFlash = useCallback(() => {
    setTransitionFlash((k) => k + 1);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      audioEngine.setMuted(next);
      if (!next) {
        audioEngine.tryStartMusic().then((ok) => setSoundActive(ok));
      }
      return next;
    });
  }, []);

  const handleRevealComplete = useCallback(() => {
    setState('TITLE_MENU');
    audioEngine.setMusicMood('normal');
  }, []);

  const handlePlay = useCallback(() => {
    audioEngine.preloadJumpscare();
    audioEngine.startGameHorrorMusic();
    fireFlash();
    setPaused(false);
    setEndStats(null);
    setSessionId((id) => id + 1);
    setState('PLAYING');
  }, [fireFlash]);

  const handleExit = useCallback(() => {
    audioEngine.stopGameHorrorMusic();
    audioEngine.tryStartMusic().then((ok) => setSoundActive(ok));
    audioEngine.setMusicMood('exit');
    fireFlash();
    setState('EXIT_SCREEN');
  }, [fireFlash]);

  const handleReturnMenu = useCallback(() => {
    audioEngine.stopGameHorrorMusic();
    audioEngine.tryStartMusic().then((ok) => setSoundActive(ok));
    audioEngine.setMusicMood('normal');
    fireFlash();
    setPaused(false);
    setState('TITLE_MENU');
  }, [fireFlash]);

  const handleGameOver = useCallback(
    (stats: GameEndStats) => {
      setEndStats(stats);
      audioEngine.stopGameHorrorMusic();
      audioEngine.tryStartMusic().then((ok) => setSoundActive(ok));
      audioEngine.setMusicMood('gameover');
      fireFlash();
      setState('GAME_OVER');
    },
    [fireFlash]
  );

  const handleEscaped = useCallback(
    (stats: GameEndStats) => {
      setEndStats(stats);
      audioEngine.stopGameHorrorMusic();
      audioEngine.tryStartMusic().then((ok) => setSoundActive(ok));
      audioEngine.setMusicMood('escaped');
      fireFlash();
      setBestTimeSec((prev) => {
        if (prev === null || stats.elapsedSec < prev) {
          try {
            localStorage.setItem(BEST_TIME_KEY, String(stats.elapsedSec));
          } catch {
            // Storage unavailable
          }
          return stats.elapsedSec;
        }
        return prev;
      });
      setState('ESCAPED');
    },
    [fireFlash]
  );

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#030304] text-[#eceae4]">
      {(state === 'OPENING' || state === 'TITLE_MENU') && (
        <TitleScreen
          mode={state}
          soundActive={soundActive}
          muted={muted}
          bestTimeSec={bestTimeSec}
          onRevealComplete={handleRevealComplete}
          onPlay={handlePlay}
          onExit={handleExit}
          onToggleMute={handleToggleMute}
        />
      )}

      {state === 'PLAYING' && (
        <HorrorCanvas3D
          key={sessionId}
          paused={paused}
          muted={muted}
          onTogglePause={() => setPaused((p) => !p)}
          onToggleMute={handleToggleMute}
          onReturnMenu={handleReturnMenu}
          onGameOver={handleGameOver}
          onEscaped={handleEscaped}
        />
      )}

      {(state === 'GAME_OVER' || state === 'ESCAPED') && endStats && (
        <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#030304] px-6 text-center">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                state === 'GAME_OVER'
                  ? 'radial-gradient(circle at 50% 42%, rgba(127, 29, 29, 0.28) 0%, rgba(3, 3, 4, 1) 70%)'
                  : 'radial-gradient(circle at 50% 42%, rgba(236, 234, 228, 0.12) 0%, rgba(3, 3, 4, 1) 70%)',
            }}
          />
          <div className="film-grain anim-grain pointer-events-none absolute -inset-4 opacity-[0.06]" />

          <div className="relative z-10 flex w-full max-w-sm flex-col items-center">
            <h1
              className={`anim-title-reveal font-display text-[clamp(2rem,6vw,3.6rem)] font-bold tracking-[0.22em] ${
                state === 'GAME_OVER' ? 'text-red-500' : 'text-[#eceae4]'
              }`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {state === 'GAME_OVER' ? 'IT CAUGHT YOU.' : 'YOU ESCAPED.'}
            </h1>

            <div className="mt-6 flex items-center gap-4 text-xs tracking-[0.18em] text-[#eceae4]/65 tabular-nums">
              <span>TIME {formatTime(endStats.elapsedSec)}</span>
              <span className="text-[#eceae4]/25">·</span>
              <span>FLASHES {endStats.flashesUsed}</span>
            </div>

            {state === 'ESCAPED' && bestTimeSec !== null && (
              <p className="mt-3 text-xs tracking-[0.18em] text-[#eceae4]/45 tabular-nums">
                BEST · {formatTime(bestTimeSec)}
              </p>
            )}

            <div className="mt-10 flex w-full flex-col gap-3">
              <button
                type="button"
                onClick={handlePlay}
                className="flex h-13 w-full items-center justify-center border border-[#eceae4]/45 bg-[#eceae4] text-xs font-medium tracking-[0.3em] text-[#050507] transition-colors hover:bg-white"
              >
                PLAY AGAIN
              </button>
              <button
                type="button"
                onClick={handleReturnMenu}
                className="flex h-13 w-full items-center justify-center border border-[#eceae4]/25 text-xs tracking-[0.3em] text-[#eceae4]/80 transition-colors hover:border-[#eceae4]/60 hover:text-[#eceae4]"
              >
                TITLE MENU
              </button>
            </div>
          </div>
        </div>
      )}

      {state === 'EXIT_SCREEN' && (
        <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#020203] px-6 text-center">
          <div className="film-grain anim-grain pointer-events-none absolute -inset-4 opacity-[0.06]" />
          <div className="relative z-10 flex w-full max-w-sm flex-col items-center">
            <h1
              className="anim-title-reveal font-display text-[clamp(1.8rem,5vw,3rem)] font-bold tracking-[0.22em] text-[#eceae4]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              IT STILL SEES YOU.
            </h1>
            <p className="mt-4 text-xs tracking-[0.2em] text-[#eceae4]/50">
              You tried to leave.
            </p>
            <div className="mt-10 flex w-full flex-col gap-3">
              <button
                type="button"
                onClick={handleReturnMenu}
                className="flex h-13 w-full items-center justify-center border border-[#eceae4]/40 bg-[#0b0b0e] text-xs tracking-[0.3em] text-[#eceae4] transition-colors hover:bg-[#eceae4] hover:text-[#050507]"
              >
                RETURN
              </button>
            </div>

            <button
              type="button"
              onClick={handleToggleMute}
              className="mt-8 flex min-h-[40px] items-center gap-2 text-xs tracking-[0.16em] text-[#eceae4]/45 transition-colors hover:text-[#eceae4]"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              <span>{muted ? 'SOUND OFF' : 'SOUND ON'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Global transition flash overlay */}
      {transitionFlash > 0 && (
        <div
          key={`tflash-${transitionFlash}`}
          className="anim-flash-burst pointer-events-none fixed inset-0 z-40 bg-[#f6f6f9]"
        />
      )}
    </div>
  );
}
