// Persistent audio engine:
// - Menu / Opening / Exit: plays user's uploaded 01._Blank_Shell_2cacfca7.mp3
// - Active 3D Game: stops menu music and plays an original procedurally synthesized
//   dark horror soundtrack (deep drone, detuned music-box chimes, attic wind, creaks)
// - Flash sounds intentionally omitted per user request.

const BASE_URL = import.meta.env.BASE_URL || '/';
export const MUSIC_URL = `${BASE_URL}assets/aistudio/01._Blank_Shell_2cacfca7.mp3`;
export const JUMPSCARE_URL = `${BASE_URL}assets/aistudio/Video_Project_5_c94b0fc1.m4a`;

class HorrorAudioEngine {
  private bgMusic: HTMLAudioElement | null = null;
  private jumpscareAudio: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private muted = false;
  private playing = false;
  private lastFootstep = 0;

  // Procedural in-game horror soundtrack nodes
  private gameMusicActive = false;
  private gameMasterGain: GainNode | null = null;
  private tensionGain: GainNode | null = null;
  private droneOscs: OscillatorNode[] = [];
  private windNode: AudioBufferSourceNode | null = null;
  private musicBoxTimer: number | null = null;
  private creakTimer: number | null = null;
  private noteIndex = 0;

  private ensureMusic(): HTMLAudioElement {
    if (!this.bgMusic) {
      const audio = new Audio(MUSIC_URL);
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = this.muted ? 0 : 0.72;
      this.bgMusic = audio;
    }
    return this.bgMusic;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public async tryStartMusic(fromStart = false): Promise<boolean> {
    this.stopGameHorrorMusic();
    const audio = this.ensureMusic();
    audio.muted = this.muted;
    audio.volume = this.muted ? 0 : 0.72;
    this.ensureContext();
    if (fromStart) {
      try {
        audio.currentTime = 0;
      } catch {
        // Ignore seek before metadata
      }
    } else if (!audio.paused && !audio.ended) {
      this.playing = true;
      return true;
    }
    try {
      await audio.play();
      this.playing = true;
      return true;
    } catch {
      this.playing = false;
      return false;
    }
  }

  public async restartMusicFromStart(): Promise<boolean> {
    this.stopGameHorrorMusic();
    const audio = this.ensureMusic();
    audio.muted = this.muted;
    audio.volume = this.muted ? 0 : 0.72;
    this.ensureContext();
    try {
      audio.pause();
      audio.currentTime = 0;
    } catch {
      // Ignore seek before metadata
    }
    try {
      await audio.play();
      this.playing = true;
      return true;
    } catch {
      this.playing = false;
      return false;
    }
  }

  public stopMenuMusic(): void {
    if (this.bgMusic) {
      this.bgMusic.pause();
      this.playing = false;
    }
  }

  public getCurrentTimeSec(): number {
    if (!this.bgMusic) return 0;
    return this.bgMusic.currentTime || 0;
  }

  public isMusicPlaying(): boolean {
    return this.playing && !!this.bgMusic && !this.bgMusic.paused;
  }

  public isGameMusicActive(): boolean {
    return this.gameMusicActive;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.bgMusic) {
      this.bgMusic.muted = muted;
      this.bgMusic.volume = muted ? 0 : 0.72;
    }
    if (this.jumpscareAudio) {
      this.jumpscareAudio.muted = muted;
      this.jumpscareAudio.volume = muted ? 0 : 1.0;
    }
    if (this.gameMasterGain && this.ctx) {
      this.gameMasterGain.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.08);
    }
    if (!muted && !this.gameMusicActive && this.bgMusic && this.bgMusic.paused) {
      this.tryStartMusic().catch(() => {});
    }
  }

  public preloadJumpscare(): void {
    if (!this.jumpscareAudio) {
      const audio = new Audio(JUMPSCARE_URL);
      audio.preload = 'auto';
      audio.loop = false;
      audio.volume = this.muted ? 0 : 1.0;
      audio.muted = this.muted;
      this.jumpscareAudio = audio;
    }
    try {
      this.jumpscareAudio.load();
    } catch {
      // Ignore preload errors
    }
  }

  public stopJumpscare(): void {
    if (this.jumpscareAudio) {
      try {
        this.jumpscareAudio.pause();
        this.jumpscareAudio.currentTime = 0;
      } catch {
        // Ignore
      }
    }
  }

  public setMusicMood(level: 'normal' | 'exit' | 'gameover' | 'escaped'): void {
    if (!this.bgMusic || this.muted) return;
    if (level === 'exit') this.bgMusic.volume = 0.42;
    else if (level === 'gameover') this.bgMusic.volume = 0.55;
    else if (level === 'escaped') this.bgMusic.volume = 0.8;
    else this.bgMusic.volume = 0.72;
  }

  /** Original procedurally generated Backrooms-style liminal horror soundtrack for 3D gameplay. */
  public startGameHorrorMusic(): void {
    this.stopMenuMusic();
    if (this.gameMusicActive) return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    this.gameMusicActive = true;
    const now = ctx.currentTime;

    const master = ctx.createGain();
    master.gain.setValueAtTime(this.muted ? 0 : 0.001, now);
    if (!this.muted) {
      master.gain.linearRampToValueAtTime(0.92, now + 1.4);
    }
    master.connect(ctx.destination);
    this.gameMasterGain = master;
    this.droneOscs = [];

    // 1. Iconic Backrooms dying fluorescent ballast buzz (60Hz + 120Hz + 180Hz + subtle grit)
    const buzzFilter = ctx.createBiquadFilter();
    buzzFilter.type = 'bandpass';
    buzzFilter.frequency.setValueAtTime(175, now);
    buzzFilter.Q.setValueAtTime(1.8, now);
    const buzzGain = ctx.createGain();
    buzzGain.gain.setValueAtTime(0.11, now);
    buzzFilter.connect(buzzGain).connect(master);

    // Subtle unstable ballast flicker LFO
    const buzzLfo = ctx.createOscillator();
    const buzzLfoG = ctx.createGain();
    buzzLfo.type = 'triangle';
    buzzLfo.frequency.setValueAtTime(1.35, now);
    buzzLfoG.gain.setValueAtTime(0.032, now);
    buzzLfo.connect(buzzLfoG).connect(buzzGain.gain);
    buzzLfo.start(now);
    this.droneOscs.push(buzzLfo);

    [
      { freq: 60.0, type: 'sawtooth' as OscillatorType, g: 0.14 },
      { freq: 119.4, type: 'square' as OscillatorType, g: 0.05 },
      { freq: 180.7, type: 'sawtooth' as OscillatorType, g: 0.045 },
    ].forEach((cfg) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = cfg.type;
      osc.frequency.setValueAtTime(cfg.freq, now);
      g.gain.setValueAtTime(cfg.g, now);
      osc.connect(g).connect(buzzFilter);
      osc.start(now);
      this.droneOscs.push(osc);
    });

    // 2. Suffocating sub-bass void drone (slow beating Eb1 / D1 pressure)
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.setValueAtTime(132, now);
    droneFilter.Q.setValueAtTime(3.2, now);
    droneFilter.connect(master);

    const droneLfo = ctx.createOscillator();
    const droneLfoGain = ctx.createGain();
    droneLfo.type = 'sine';
    droneLfo.frequency.setValueAtTime(0.07, now);
    droneLfoGain.gain.setValueAtTime(58, now);
    droneLfo.connect(droneLfoGain).connect(droneFilter.frequency);
    droneLfo.start(now);
    this.droneOscs.push(droneLfo);

    [
      { freq: 34.65, type: 'sawtooth' as OscillatorType, g: 0.24 }, // C#1 crushing sub
      { freq: 35.12, type: 'triangle' as OscillatorType, g: 0.26 }, // Uncomfortable beating
      { freq: 48.99, type: 'sawtooth' as OscillatorType, g: 0.11 }, // Distant tritone rumble
      { freq: 73.42, type: 'sine' as OscillatorType, g: 0.09 },     // Hollow pipe resonance
    ].forEach((cfg) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = cfg.type;
      osc.frequency.setValueAtTime(cfg.freq, now);
      g.gain.setValueAtTime(cfg.g, now);
      osc.connect(g).connect(droneFilter);
      osc.start(now);
      this.droneOscs.push(osc);
    });

    // 3. Rising discordant liminal tension layer (intensifies toward the 30s scare)
    const tensionGain = ctx.createGain();
    tensionGain.gain.setValueAtTime(0.015, now);
    tensionGain.connect(master);
    this.tensionGain = tensionGain;

    const tensionFilter = ctx.createBiquadFilter();
    tensionFilter.type = 'bandpass';
    tensionFilter.frequency.setValueAtTime(620, now);
    tensionFilter.Q.setValueAtTime(3.8, now);
    tensionFilter.connect(tensionGain);

    // Sickening dissonant cluster (minor second + tritone bowed-metal texture)
    [196.0, 207.65, 277.18, 415.3].forEach((f) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      g.gain.setValueAtTime(0.055, now);
      osc.connect(g).connect(tensionFilter);
      osc.start(now);
      this.droneOscs.push(osc);
    });

    // 4. Hollow echoing ventilation / endless-hallway rumble noise
    const windLen = ctx.sampleRate * 4;
    const windBuf = ctx.createBuffer(1, windLen, ctx.sampleRate);
    const windData = windBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < windLen; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.018 * white) / 1.018;
      windData[i] = lastOut * 2.6;
    }
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = windBuf;
    windSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(260, now);
    windFilter.Q.setValueAtTime(3.2, now);

    const windLfo = ctx.createOscillator();
    const windLfoGain = ctx.createGain();
    windLfo.frequency.setValueAtTime(0.11, now);
    windLfoGain.gain.setValueAtTime(140, now);
    windLfo.connect(windLfoGain).connect(windFilter.frequency);
    windLfo.start(now);
    this.droneOscs.push(windLfo);

    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.18, now);
    windSrc.connect(windFilter).connect(windGain).connect(master);
    windSrc.start(now);
    this.windNode = windSrc;

    // 5. Long dark cavernous echo bus for metallic liminal swells & warped pings
    const delay = ctx.createDelay(1.5);
    delay.delayTime.setValueAtTime(0.72, now);
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.setValueAtTime(0.56, now);
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.setValueAtTime(980, now);
    delay.connect(delayFilter).connect(delayFeedback).connect(delay);
    delayFilter.connect(master);

    // Rare, deeply unsettling reverse-like dissonant horn / metallic groan swells
    const swellFreqs = [138.59, 146.83, 207.65, 92.5, 185.0, 103.83];
    this.noteIndex = 0;

    const scheduleSwell = () => {
      if (!this.gameMusicActive || !this.ctx || !this.gameMasterGain) return;
      const t = this.ctx.currentTime;
      const baseHz = swellFreqs[this.noteIndex % swellFreqs.length];
      this.noteIndex += 1;

      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const ng = this.ctx.createGain();

      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(baseHz, t);
      osc1.frequency.linearRampToValueAtTime(baseHz * (0.94 + Math.random() * 0.1), t + 3.2);
      osc2.frequency.setValueAtTime(baseHz * 1.498, t); // Tritone / eerie fifth ghost

      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(220, t);
      filt.frequency.exponentialRampToValueAtTime(640, t + 1.8);
      filt.frequency.exponentialRampToValueAtTime(160, t + 3.6);
      filt.Q.setValueAtTime(4.0, t);

      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.exponentialRampToValueAtTime(0.11, t + 1.9);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 3.7);

      osc1.connect(filt);
      osc2.connect(filt);
      filt.connect(ng);
      ng.connect(master);
      ng.connect(delay);

      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + 3.85);
      osc2.stop(t + 3.85);

      const nextMs = 3100 + Math.random() * 2400;
      this.musicBoxTimer = window.setTimeout(scheduleSwell, nextMs);
    };
    this.musicBoxTimer = window.setTimeout(scheduleSwell, 1200);

    // 6. Occasional distant empty-corridor creaks & pipe groans
    const scheduleCreak = () => {
      if (!this.gameMusicActive || !this.ctx || !this.gameMasterGain) return;
      this.playWoodCreak(0.075 + Math.random() * 0.065);
      this.creakTimer = window.setTimeout(scheduleCreak, 3800 + Math.random() * 5200);
    };
    this.creakTimer = window.setTimeout(scheduleCreak, 2600);
  }

  public setThreatLevel(proximity: number): void {
    if (!this.gameMusicActive || !this.tensionGain || !this.ctx) return;
    const clamped = Math.max(0, Math.min(1, proximity));
    const target = clamped > 0.12 ? Math.pow(clamped, 1.5) * 0.45 : 0.001;
    this.tensionGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
  }

  public stopGameHorrorMusic(): void {
    if (!this.gameMusicActive) return;
    this.gameMusicActive = false;

    if (this.musicBoxTimer !== null) {
      window.clearTimeout(this.musicBoxTimer);
      this.musicBoxTimer = null;
    }
    if (this.creakTimer !== null) {
      window.clearTimeout(this.creakTimer);
      this.creakTimer = null;
    }

    const oscs = this.droneOscs;
    this.droneOscs = [];
    for (const o of oscs) {
      try {
        o.stop();
        o.disconnect();
      } catch {
        // Ignore already stopped
      }
    }

    if (this.windNode) {
      try {
        this.windNode.stop();
        this.windNode.disconnect();
      } catch {
        // Ignore
      }
      this.windNode = null;
    }

    if (this.gameMasterGain && this.ctx) {
      try {
        this.gameMasterGain.disconnect();
      } catch {
        // Ignore
      }
    }
    this.gameMasterGain = null;
    this.tensionGain = null;
  }

  private playWoodCreak(volume: number): void {
    if (this.muted || !this.ctx || !this.gameMasterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    const startF = 115 + Math.random() * 55;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(startF * (0.62 + Math.random() * 0.2), now + 0.8);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(480 + Math.random() * 220, now);
    filter.Q.setValueAtTime(6.0, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);

    osc.connect(filter).connect(gain).connect(this.gameMasterGain);
    osc.start(now);
    osc.stop(now + 1.0);
  }

  public playUiTick(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.045);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playFootstep(sprinting: boolean, crouching = false): void {
    if (this.muted) return;
    const nowMs = performance.now();
    const interval = sprinting ? 290 : crouching ? 680 : 460;
    if (nowMs - this.lastFootstep < interval) return;
    this.lastFootstep = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Creaky wooden floorboard thump
    const bufferSize = Math.floor(ctx.sampleRate * 0.09);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.022));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(sprinting ? 480 : crouching ? 190 : 310, now);

    const gain = ctx.createGain();
    const vol = sprinting ? 0.16 : crouching ? 0.035 : 0.08;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);

    // Occasional faint floorboard squeak under foot
    if (!crouching && Math.random() < 0.22 && this.gameMasterGain) {
      this.playWoodCreak(0.028);
    }
  }

  public playKeyPickup(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [1180, 1760];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.07);
      gain.gain.setValueAtTime(0.09, now + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.4);
    });
  }

  public playDoorUnlock(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.28);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);

    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  public playHeartbeat(intensity: number): void {
    if (this.muted || intensity <= 0.05) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = Math.min(0.28, 0.06 + intensity * 0.22);

    [0, 0.16].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(i === 0 ? 64 : 52, now + offset);
      osc.frequency.exponentialRampToValueAtTime(28, now + offset + 0.13);
      gain.gain.setValueAtTime(i === 0 ? vol : vol * 0.7, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.15);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.18);
    });
  }

  public playJumpscare(): void {
    if (this.muted) return;
    if (!this.jumpscareAudio) {
      this.preloadJumpscare();
    }
    const audio = this.jumpscareAudio;
    if (!audio) return;
    try {
      audio.muted = false;
      audio.volume = 1.0;
      audio.currentTime = 0;
      audio.play().catch(() => {});
    } catch {
      // Ignore playback error
    }
  }
}

export const audioEngine = new HorrorAudioEngine();
