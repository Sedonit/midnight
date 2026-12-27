/* Оригинальный процедурный звук: ветер, часы, бумага, печати и три темы.
   Никаких внешних аудиофайлов и запросов. Контекст создаётся только после жеста. */
(function () {
  class BureauAudio {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.musicBus = null;
      this.fxBus = null;
      this.ambientBus = null;
      this.started = false;
      this.musicOn = true;
      this.fxOn = true;
      this.muted = false;
      this.scene = null;
      this.theme = null;
      this.ambient = [];
      this.intervals = [];
      this.musicTimer = null;
      this.nextBar = 0;
      this.barIndex = 0;
    }

    async unlock() {
      if (this.started) {
        if (this.ctx && this.ctx.state === "suspended") await this.ctx.resume();
        return;
      }
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(this.ctx.destination);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.musicOn ? 0.52 : 0;
      this.musicBus.connect(this.master);

      this.fxBus = this.ctx.createGain();
      this.fxBus.gain.value = this.fxOn ? 0.82 : 0;
      this.fxBus.connect(this.master);

      this.ambientBus = this.ctx.createGain();
      this.ambientBus.gain.value = this.musicOn ? 0.65 : 0;
      this.ambientBus.connect(this.master);

      this.noise = this._noiseBuffer(3);
      this.started = true;
      if (this.ctx.state === "suspended") await this.ctx.resume();
      this.setScene(this.scene || "intro");
      this.setTheme(this.theme || "winter");
    }

    _noiseBuffer(seconds) {
      const length = Math.max(1, Math.floor(this.ctx.sampleRate * seconds));
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      }
      return buffer;
    }

    _noiseSource(loop = true) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = loop;
      return src;
    }

    _env(gainNode, time, peak, attack, decay) {
      gainNode.gain.cancelScheduledValues(time);
      gainNode.gain.setValueAtTime(0.0001, time);
      gainNode.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), time + attack);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, time + attack + decay);
    }

    _clearAmbient() {
      this.ambient.forEach((entry) => {
        try { entry.stop(); } catch (_) {}
        try { entry.disconnect(); } catch (_) {}
      });
      this.ambient = [];
      this.intervals.forEach((id) => clearInterval(id));
      this.intervals = [];
    }

    setScene(scene) {
      this.scene = scene;
      if (!this.started) return;
      this._clearAmbient();
      const now = this.ctx.currentTime;
      this.ambientBus.gain.cancelScheduledValues(now);
      this.ambientBus.gain.setTargetAtTime(this.musicOn ? 0.65 : 0, now, 0.4);

      if (scene === "intro") {
        this._wind(0.022);
        this._startInterval(() => this._clockTick(0.018), 1000 * 2.7);
      } else if (scene === "office") {
        this._roomTone(0.012);
        this._wind(0.006);
        this._startInterval(() => this._clockTick(0.045), 1000);
      } else if (scene === "room") {
        this._fire(0.035);
        this._wind(0.004);
        this._startInterval(() => {
          if (Math.random() > 0.45) this._crackle();
        }, 1700);
      } else if (scene === "dialogue") {
        this._roomTone(0.008);
        this._wind(0.012);
      }
    }

    _startInterval(fn, ms) {
      const id = setInterval(fn, ms);
      this.intervals.push(id);
    }

    _wind(volume) {
      const src = this._noiseSource(true);
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 320;
      filter.Q.value = 0.5;
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 0.07;
      lfoGain.gain.value = 140;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      const gain = this.ctx.createGain();
      gain.gain.value = volume;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ambientBus);
      src.start();
      lfo.start();
      this.ambient.push({ stop: () => { src.stop(); lfo.stop(); }, disconnect: () => { gain.disconnect(); filter.disconnect(); } });
    }

    _roomTone(volume) {
      const src = this._noiseSource(true);
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 900;
      const gain = this.ctx.createGain();
      gain.gain.value = volume;
      src.connect(filter); filter.connect(gain); gain.connect(this.ambientBus); src.start();
      this.ambient.push({ stop: () => src.stop(), disconnect: () => gain.disconnect() });
    }

    _fire(volume) {
      const src = this._noiseSource(true);
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 560;
      filter.Q.value = 0.36;
      const gain = this.ctx.createGain();
      gain.gain.value = volume;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.45;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 0.012;
      lfo.connect(lfoGain); lfoGain.connect(gain.gain);
      src.connect(filter); filter.connect(gain); gain.connect(this.ambientBus);
      src.start(); lfo.start();
      this.ambient.push({ stop: () => { src.stop(); lfo.stop(); }, disconnect: () => gain.disconnect() });
    }

    _clockTick(volume = 0.05) {
      if (!this.started || !this.musicOn) return;
      const now = this.ctx.currentTime;
      const sampleRate = this.ctx.sampleRate;
      const dur = 0.06;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 2000 + Math.random() * 600;
      const gain = this.ctx.createGain();
      this._env(gain, now, volume, 0.002, 0.035);
      src.connect(filter); filter.connect(gain); gain.connect(this.ambientBus);
      src.start(now, Math.random() * 2, dur);
      src.stop(now + dur);
      void sampleRate;
    }

    _crackle() {
      if (!this.started || !this.musicOn) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 1100;
      const gain = this.ctx.createGain();
      this._env(gain, now, 0.012 + Math.random() * 0.02, 0.001, 0.04 + Math.random() * 0.05);
      src.connect(filter); filter.connect(gain); gain.connect(this.ambientBus);
      src.start(now, Math.random() * 2, 0.11);
    }

    setTheme(theme) {
      this.theme = theme;
      if (!this.started) return;
      if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
      this.barIndex = 0;
      this.nextBar = this.ctx.currentTime + 0.2;
      const timer = setInterval(() => this._scheduleMusic(), 320);
      this.musicTimer = timer;
      this.intervals.push(timer);
    }

    _scheduleMusic() {
      if (!this.started || !this.musicOn) return;
      const bpm = this.theme === "finale" ? 68 : this.theme === "last" ? 56 : 62;
      const barDur = 4 * 60 / bpm;
      while (this.nextBar < this.ctx.currentTime + 1.4) {
        this._musicBar(this.nextBar, barDur, this.barIndex);
        this.nextBar += barDur;
        this.barIndex++;
      }
    }

    _tone(midi, at, duration, level = 0.025, type = "sine", pan = 0) {
      if (!this.started) return;
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 2200;
      osc.type = type;
      osc.frequency.value = freq;
      let panner = null;
      if (this.ctx.createStereoPanner) {
        panner = this.ctx.createStereoPanner();
        panner.pan.value = pan;
      }
      this._env(gain, at, level, 0.08, duration * 0.85);
      osc.connect(filter); filter.connect(gain);
      if (panner) { gain.connect(panner); panner.connect(this.musicBus); }
      else gain.connect(this.musicBus);
      osc.start(at);
      osc.stop(at + duration + 0.1);
    }

    _musicBar(at, barDur, index) {
      const themes = {
        winter: {
          chords: [[50, 57, 62, 65], [48, 55, 60, 64], [53, 60, 65, 69], [50, 57, 62, 65]],
          melody: [69, 67, 65, 64, 62, 65, 67, 69]
        },
        office: {
          chords: [[48, 55, 60, 64], [53, 60, 65, 69], [50, 57, 62, 65], [55, 62, 67, 71]],
          melody: [67, 69, 64, 62, 60, 62, 64, 67]
        },
        last: {
          chords: [[45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59], [45, 52, 57, 60]],
          melody: [64, 62, 60, 57, 59, 60, 62, 60]
        },
        finale: {
          chords: [[48, 55, 60, 64], [53, 60, 65, 69], [55, 62, 67, 71], [48, 55, 60, 64]],
          melody: [72, 69, 67, 72, 69, 67, 64, 67]
        }
      };
      const t = themes[this.theme] || themes.office;
      const chord = t.chords[index % t.chords.length];
      const level = this.theme === "last" ? 0.017 : this.theme === "finale" ? 0.022 : 0.015;
      // низкий держащийся тон
      this._tone(chord[0] - 12, at, barDur * 1.1, 0.017, "sine", -0.15);
      // мягкая арпеджированная фигура
      chord.slice(1).forEach((note, i) => {
        this._tone(note, at + i * barDur * 0.18, barDur * 0.55, level, "triangle", (i - 1) * 0.16);
      });
      // мелодия — не в каждом такте, чтобы не было навязчиво
      if (index % 2 === 0 || this.theme === "finale") {
        const melodyNote = t.melody[index % t.melody.length];
        this._tone(melodyNote, at + barDur * 0.3, barDur * 0.6, level * 0.85, "sine", 0.12);
        if (this.theme === "finale") this._tone(melodyNote + 12, at + barDur * 0.62, barDur * 0.5, 0.006, "sine", -0.22);
      }
      // в финальной теме — мягкие колокольчики на сильную долю
      if (this.theme === "finale" && index % 4 === 3) {
        this._tone(chord[3] + 12, at + barDur * 0.05, barDur * 0.8, 0.011, "sine", 0.28);
        this._tone(chord[2] + 12, at + barDur * 0.45, barDur * 0.5, 0.008, "sine", -0.28);
      }
    }

    setMusic(enabled) {
      this.musicOn = !!enabled;
      if (!this.started) return;
      const now = this.ctx.currentTime;
      this.musicBus.gain.setTargetAtTime(this.musicOn ? 0.52 : 0.0001, now, 0.1);
      this.ambientBus.gain.setTargetAtTime(this.musicOn ? 0.65 : 0.0001, now, 0.1);
      if (this.musicOn) {
        this.nextBar = now + 0.2;
      }
    }

    setFx(enabled) {
      this.fxOn = !!enabled;
      if (!this.started) return;
      this.fxBus.gain.setTargetAtTime(this.fxOn ? 0.82 : 0.0001, this.ctx.currentTime, 0.08);
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (!this.started) return;
      this.master.gain.setTargetAtTime(this.muted ? 0.0001 : 0.9, this.ctx.currentTime, 0.08);
    }

    _sfxNoise(level, filterType, frequency, attack, decay, q = 1) {
      if (!this.started || !this.fxOn || this.muted) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = this.ctx.createGain();
      this._env(gain, now, level, attack, decay);
      src.connect(filter); filter.connect(gain); gain.connect(this.fxBus);
      src.start(now, Math.random() * 2);
      src.stop(now + attack + decay + 0.05);
    }

    _sfxTone(freq, level, attack, decay, type = "sine", endFreq = null) {
      if (!this.started || !this.fxOn || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + attack + decay);
      this._env(gain, now, level, attack, decay);
      osc.connect(gain); gain.connect(this.fxBus);
      osc.start(now); osc.stop(now + attack + decay + 0.05);
    }

    sfx(name) {
      if (!this.started || !this.fxOn) return;
      switch (name) {
        case "paper":
          this._sfxNoise(0.11, "bandpass", 2600, 0.008, 0.12, 0.7);
          this._sfxNoise(0.06, "highpass", 4800, 0.001, 0.05);
          break;
        case "page":
          this._sfxNoise(0.09, "bandpass", 3000, 0.003, 0.1, 1.2);
          break;
        case "envelope":
          this._sfxNoise(0.12, "bandpass", 1900, 0.005, 0.15, 1.1);
          this._sfxTone(160, 0.03, 0.005, 0.08, "sine", 90);
          break;
        case "stamp":
          this._sfxTone(115, 0.11, 0.003, 0.22, "sine", 48);
          this._sfxNoise(0.16, "lowpass", 900, 0.002, 0.1, 0.7);
          break;
        case "drawer":
          this._sfxNoise(0.055, "bandpass", 580, 0.05, 0.32, 1.4);
          this._sfxTone(88, 0.03, 0.03, 0.15, "triangle", 64);
          break;
        case "pencil":
          this._sfxNoise(0.045, "highpass", 3000, 0.01, 0.18, 0.6);
          break;
        case "bell":
          this._sfxTone(880, 0.045, 0.003, 1.1, "sine");
          this._sfxTone(1318, 0.025, 0.003, 0.8, "sine");
          this._sfxTone(1760, 0.012, 0.003, 0.55, "sine");
          break;
        case "doorbell":
          this._sfxTone(523, 0.055, 0.01, 0.55, "sine");
          setTimeout(() => this._sfxTone(659, 0.055, 0.01, 0.8, "sine"), 230);
          break;
        case "steps":
          [0, 160, 330].forEach((delay) => {
            setTimeout(() => {
              this._sfxTone(90 + Math.random() * 20, 0.035, 0.003, 0.12, "sine", 54);
              this._sfxNoise(0.022, "lowpass", 500, 0.005, 0.08);
            }, delay);
          });
          break;
        case "letter":
          this._sfxNoise(0.1, "bandpass", 2400, 0.01, 0.24, 0.8);
          this._sfxTone(784, 0.022, 0.02, 0.7, "sine");
          this._sfxTone(1046, 0.015, 0.02, 0.5, "sine");
          break;
        case "wrap":
          [0, 110, 230, 380, 540].forEach((delay) => {
            setTimeout(() => this._sfxNoise(0.07, "bandpass", 3300 + Math.random() * 1200, 0.003, 0.09, 1.3), delay);
          });
          break;
        case "gift":
          [0, 180, 380].forEach((delay, i) => {
            setTimeout(() => this._sfxTone([659, 784, 1046][i], 0.035, 0.01, 0.9, "sine"), delay);
          });
          break;
        case "click":
          this._sfxTone(260, 0.02, 0.002, 0.035, "triangle", 180);
          break;
        case "success":
          [523, 659, 784].forEach((n, i) => setTimeout(() => this._sfxTone(n, 0.032, 0.01, 0.45, "sine"), i * 100));
          break;
        case "error":
          this._sfxTone(150, 0.04, 0.005, 0.3, "triangle", 110);
          break;
        default:
          break;
      }
    }
  }

  window.bureauAudio = new BureauAudio();
})();
