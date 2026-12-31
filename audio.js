/* Гибридный звук: внешние файлы из assets/audio/ + процедурный синтез как запасной вариант.
   Файлы подгружаются заранее, контекст создаётся только после жеста.
   Если файла нет или он не загрузился — звучит старый синтез (см. AUDIO_LIST.md). */
(function () {
  const BASE = "assets/audio/";

  // Ключ sfx -> файл. Нет ключа (click) или нет файла — играет синтез.
  const FILE_SFX = {
    paper: "sfx-paper.ogg",
    page: "sfx-page.ogg",
    pencil: "sfx-pencil.ogg",
    stamp: "sfx-stamp.ogg",
    drawer: "sfx-drawer.ogg",
    envelope: "sfx-envelope.ogg",
    envelopeOpen: "sfx-envelope-open.ogg",
    letter: "sfx-letter.ogg",
    wrap: "sfx-wrap.ogg",
    gift: "sfx-gift.ogg",
    bell: "sfx-bell.ogg",
    doorbell: "sfx-doorbell.ogg",
    knock: "sfx-knock.ogg",
    steps: "sfx-steps.ogg",
    stepsCorridor: "steps-corridor.mp3",
    doorOpen: "sfx-door-open.ogg",
    hoHoHo: "sfx-ho-ho-ho.ogg",
    calendar: "calendar-transition.ogg",
    success: "sfx-success.ogg",
    error: "sfx-error.ogg",
    crackle: "sfx-crackle.ogg"
  };

  // Фоновые петли.
  const FILE_LOOPS = {
    wind: "loop-wind.ogg",
    roomTone: "loop-office.ogg",
    fire: "loop-fire.ogg"
  };

  // Музыкальные темы: файл + необязательное замедление/фильтр/уровень/один раз.
  // winter — песенка играет один раз (не петля), чуть медленнее и с тёплым фильтром.
  // finale — тише всех: акцент в комнате на печь и метель.
  const FILE_THEMES = {
    winter: { file: "music-winter.ogg", rate: 0.95, once: true, lowpass: 1900, highpass: 180 },
    office: { file: "music-office.ogg", rate: 1, level: 1 },
    last: { file: "music-office.ogg", rate: 0.9, lowpass: 2600, level: 1 },
    finale: { file: "music-office.ogg", rate: 0.85, lowpass: 1900, level: 0.3 }
  };

  // Фон сцены: заставка — метель; кабинет — гул офиса и метель за окном;
  // диалог — то же тише; финальная комната — печь и метель за окном.
  const SCENES = {
    intro: {
      loops: { wind: 0.85 },
      synth: { wind: 0.022 }
    },
    office: {
      loops: { roomTone: 1.0, wind: 0.55 },
      synth: { roomTone: 0.012, wind: 0.012 },
      clock: { every: 1000, level: 0.45 }
    },
    dialogue: {
      loops: { roomTone: 0.9, wind: 0.42 },
      synth: { roomTone: 0.008, wind: 0.01 }
    },
    room: {
      loops: { fire: 1.2, wind: 0.6 },
      synth: { fire: 0.035, wind: 0.012 }
    }
  };

  // Что нужно для заставки: остальные файлы догружаются после первого жеста.
  const INTRO_AUDIO_FILES = [
    "loop-wind.ogg", "music-winter.ogg", "sfx-paper.ogg", "sfx-envelope.ogg",
    "sfx-envelope-open.ogg", "sfx-page.ogg", "sfx-pencil.ogg", "sfx-steps.ogg", "sfx-knock.ogg",
    "calendar-transition.ogg", "sfx-door-open.ogg", "steps-corridor.mp3", "sfx-ho-ho-ho.ogg", "sfx-gift.ogg"
  ];

  // Индивидуальная громкость эффектов: штамп — громче, искра — тише.
  const SFX_GAIN = { stamp: 1.5, crackle: 0.6, stepsCorridor: 2.5 };

  // Уровни шин (мастер 0.8, эффекты 0.75, музыка 0.45, эмбиент 0.5).
  const MASTER = 0.8;
  const FX = 0.75;
  const MUSIC = 0.45;
  const AMBIENT = 0.5;

  class BureauAudio {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.musicBus = null;
      this.fxBus = null;
      this.ambientBus = null;
      this.started = false;
      this.musicOn = true;
      this.ambientOn = true;
      this.fxOn = true;
      this.muted = false;
      this.scene = null;
      this.theme = null;
      this.fireBoost = 1;
      this._activeTheme = null;
      this.ambient = [];
      this.intervals = [];
      this.musicTimer = null;
      this.nextBar = 0;
      this.barIndex = 0;
      this.buffers = {};
      this._raw = {};
      this._decoding = new Set();
      this._preloadRestDone = false;
      this.loopNodes = {};
      this.themeNode = null;
      this.clockTimer = null;
      this.clockBus = null;
      this.clockTock = false;
      this.nextClockAt = 0;
      // При открытии по file:// fetch недоступен — тогда файлы играем через <audio>.
      this._mediaMode = typeof location !== "undefined" && location.protocol === "file:";
      this._media = { sfx: {}, loops: {}, theme: null, stopping: [], tick: null };
      if (!this._mediaMode) this._preload();
    }

    _hasFile(name) {
      return this._mediaMode ? !!name : !!this._fileBuffer(name);
    }

    _mediaBase() {
      return this._mediaMode ? BASE : null;
    }

    _masterLevel() { return this.muted ? 0 : MASTER; }
    _fxLevel() { return this.fxOn ? FX * this._masterLevel() : 0; }
    _musicLevel() { return this.musicOn ? MUSIC * this._masterLevel() : 0; }
    _ambientLevel() { return this.ambientOn ? AMBIENT * this._masterLevel() : 0; }

    _allAudioFiles() {
      const names = new Set();
      Object.values(FILE_SFX).forEach((f) => names.add(f));
      Object.values(FILE_LOOPS).forEach((f) => names.add(f));
      Object.values(FILE_THEMES).forEach((t) => { if (t && t.file) names.add(t.file); });
      return [...names];
    }

    _fetchFiles(names) {
      (names || []).forEach((name) => {
        if (this._raw[name]) return;
        this._raw[name] = fetch(BASE + name)
          .then((res) => { if (!res.ok) throw new Error(res.status); return res.arrayBuffer(); })
          .catch(() => null);
      });
    }

    _preload() {
      if (typeof fetch !== "function") return;
      this._fetchFiles(INTRO_AUDIO_FILES);
    }

    // Остальные звуки и музыка — после первого жеста, чтобы не грузить их зря.
    _preloadRest() {
      if (this._preloadRestDone) return;
      this._preloadRestDone = true;
      const rest = this._allAudioFiles().filter((name) => !this._raw[name]);
      if (!rest.length) return;
      this._fetchFiles(rest);
      this._decodeAll().then(() => {
        if (!this.started) return;
        this.setScene(this.scene || "intro");
        this.setTheme(this.theme || "winter");
      });
    }

    _fileBuffer(name) {
      return (name && this.buffers[name]) || null;
    }

    async _decodeAll() {
      const names = Object.keys(this._raw || {});
      await Promise.all(names.map(async (name) => {
        if (this.buffers[name] || this._decoding.has(name)) return;
        this._decoding.add(name);
        try {
          const raw = await this._raw[name];
          if (!raw || !this.ctx) return;
          const buf = await this.ctx.decodeAudioData(raw.slice(0));
          if (!buf) return;
          this.buffers[name] = buf;
          // Петли и темы включаются сразу, как только их файл готов (не ждём остальные).
          const isLoop = Object.values(FILE_LOOPS).includes(name);
          const isTheme = Object.values(FILE_THEMES).some((t) => t && t.file === name);
          if (this.started && (isLoop || isTheme)) {
            this.setScene(this.scene || "intro");
            this.setTheme(this.theme || "winter");
          }
        } catch (_) {} finally {
          this._decoding.delete(name);
        }
      }));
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
      this.master.gain.value = this.muted ? 0 : MASTER;
      this.master.connect(this.ctx.destination);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.musicOn ? MUSIC : 0;
      this.musicBus.connect(this.master);

      this.fxBus = this.ctx.createGain();
      this.fxBus.gain.value = this.fxOn ? FX : 0;
      this.fxBus.connect(this.master);

      this.ambientBus = this.ctx.createGain();
      this.ambientBus.gain.value = this.ambientOn ? AMBIENT : 0;
      this.ambientBus.connect(this.master);

      // Отдельная шина часов: плавно открывается только в основном офисе.
      this.clockBus = this.ctx.createGain();
      this.clockBus.gain.value = 0;
      this.clockBus.connect(this.ambientBus);

      this.noise = this._noiseBuffer(3);
      this.white = this._whiteBuffer(1);
      this.started = true;
      // Часы идут по своему расписанию и не перезапускаются при смене сцен.
      if (!this.clockTimer) this.clockTimer = setInterval(() => this._clockSchedule(), 100);
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      if (this._mediaMode) this._primeMedia();
      // Сразу запускаем сцену (синтез, если файлы ещё не готовы), а после декодирования переключаем на файлы.
      this.setScene(this.scene || "intro");
      this.setTheme(this.theme || "winter");
      if (!this._mediaMode) {
        this._decodeAll().then(() => {
          if (!this.started) return;
          this.setScene(this.scene || "intro");
          this.setTheme(this.theme || "winter");
        });
        setTimeout(() => this._preloadRest(), 700);
      }
    }

    // Предзагрузка через <audio> для режима file://.
    _primeMedia() {
      Object.keys(FILE_SFX).forEach((key) => {
        const el = new Audio(BASE + FILE_SFX[key]);
        el.preload = "auto";
        this._media.sfx[key] = el;
      });
      if (!this._media.tick) {
        this._media.tick = setInterval(() => this._mediaTick(), 50);
      }
    }

    _playMediaSfx(name) {
      if (!this.fxOn || this.muted) return;
      const file = FILE_SFX[name];
      const base = this._media.sfx[name] || (this._media.sfx[name] = new Audio(BASE + file));
      const el = base.paused || base.ended ? base : base.cloneNode(true);
      const mult = SFX_GAIN[name] || 1;
      try { el.currentTime = 0; } catch (_) {}
      el.volume = Math.max(0, Math.min(1, this._fxLevel() * mult));
      const p = el.play();
      if (p && p.catch) p.catch(() => {});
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

    _whiteBuffer(seconds) {
      const length = Math.max(1, Math.floor(this.ctx.sampleRate * seconds));
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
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

    _startInterval(fn, ms) {
      const id = setInterval(fn, ms);
      this.intervals.push(id);
    }

    // --- фоновые петли из файлов ---

    _applyMediaLoops(plan) {
      Object.keys(FILE_LOOPS).forEach((key) => {
        const gain = plan[key] || 0;
        let node = this._media.loops[key];
        if (gain > 0) {
          if (!node) {
            const el = new Audio(BASE + FILE_LOOPS[key]);
            el.loop = true;
            el.preload = "auto";
            el.volume = 0;
            node = { el, vol: 0, target: 0, gain: 0 };
            this._media.loops[key] = node;
            const p = el.play();
            if (p && p.catch) p.catch(() => {});
          }
          node.gain = gain;
          node.target = gain * this._ambientLevel();
        } else if (node) {
          node.gain = 0;
          node.target = 0;
        }
      });
    }

    _applyLoops(plan, fade = 0.6) {
      if (this._mediaMode) {
        this._applyMediaLoops(plan);
        return;
      }
      const now = this.ctx.currentTime;
      Object.keys(FILE_LOOPS).forEach((key) => {
        const target = plan[key] || 0;
        let node = this.loopNodes[key];
        if (target > 0) {
          if (!node) {
            const buf = this._fileBuffer(FILE_LOOPS[key]);
            if (!buf) return;
            const src = this.ctx.createBufferSource();
            src.buffer = buf;
            src.loop = true;
            const gain = this.ctx.createGain();
            gain.gain.value = 0.0001;
            src.connect(gain);
            gain.connect(this.ambientBus);
            src.start(now);
            node = { src, gain };
            this.loopNodes[key] = node;
          }
          node.gain.gain.cancelScheduledValues(now);
          node.gain.gain.setTargetAtTime(target, now, Math.max(0.08, fade / 3));
        } else if (node) {
          delete this.loopNodes[key];
          node.gain.gain.cancelScheduledValues(now);
          node.gain.gain.setTargetAtTime(0.0001, now, Math.max(0.08, fade / 3));
          try { node.src.stop(now + fade + 0.5); } catch (_) {}
        }
      });
    }

    setScene(scene) {
      this.scene = scene;
      if (!this.started) return;
      this._clearAmbient();
      const now = this.ctx.currentTime;
      this.ambientBus.gain.cancelScheduledValues(now);
      this.ambientBus.gain.setTargetAtTime(this.ambientOn ? AMBIENT : 0, now, 0.4);

      const cfg = SCENES[scene];
      if (this.clockBus) {
        this.clockBus.gain.cancelScheduledValues(now);
        this.clockBus.gain.setTargetAtTime(cfg && cfg.clock ? 1 : 0, now, 0.02);
      }
      if (!cfg) {
        this._applyLoops({}, 0.4);
        return;
      }

      // Петли: если файл готов — играет файл, если нет — старый синтез.
      const plan = {};
      Object.keys(cfg.loops).forEach((key) => {
        const boost = key === "fire" ? (this.fireBoost || 1) : 1;
        if (this._hasFile(FILE_LOOPS[key])) {
          plan[key] = cfg.loops[key] * boost;
        } else if (cfg.synth && cfg.synth[key]) {
          if (key === "wind") this._wind(cfg.synth.wind);
          else if (key === "roomTone") this._roomTone(cfg.synth.roomTone);
          else if (key === "fire") this._fire(cfg.synth.fire);
        }
      });
      this._applyLoops(plan, 1.0);

      if (cfg.crackle) {
        this._startInterval(() => {
          if (Math.random() > 0.45) this._crackle();
        }, 1700);
      }
    }

    // Плавно поднять или вернуть звук печи в финальной комнате (1.12 = +12%).
    setFireBoost(mult) {
      this.fireBoost = mult || 1;
      if (!this.started) return;
      const cfg = SCENES[this.scene];
      if (!cfg) return;
      const plan = {};
      Object.keys(cfg.loops).forEach((key) => {
        const boost = key === "fire" ? this.fireBoost : 1;
        if (this._hasFile(FILE_LOOPS[key])) plan[key] = cfg.loops[key] * boost;
      });
      this._applyLoops(plan, 1.6);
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

    resetClockSchedule() {
      this.nextClockAt = 0;
    }

    // Планировщик часов: тикает ровно раз в секунду по часам аудиоконтекста.
    // Когда вкладка скрыта или контекст на паузе, тики не копятся.
    _clockSchedule() {
      if (!this.started || !this.ambientOn) return;
      if (!this.ctx || this.ctx.state !== "running") return;
      if (typeof document !== "undefined" && document.hidden) return;
      const cfg = SCENES[this.scene];
      if (!cfg || !cfg.clock) {
        this.nextClockAt = 0;
        return;
      }
      const now = this.ctx.currentTime;
      if (!this.nextClockAt || this.nextClockAt < now - 0.05 || this.nextClockAt > now + 2) {
        this.nextClockAt = now + 0.04;
      }
      while (this.nextClockAt < now + 0.18) {
        const at = this.nextClockAt;
        this.clockTock = !this.clockTock;
        this._clockTick(cfg.clock.level, this.clockTock, at);
        this.nextClockAt += 1;
      }
    }

    // Механическое «тик-так»: короткий щелчок белого шума плюс тон корпуса.
    _clockTick(volume = 0.2, tock = false, at = null) {
      if (!this.started || !this.ambientOn) return;
      const now = typeof at === "number" ? at : this.ctx.currentTime;
      const freq = tock ? 1150 : 1750;
      const src = this.ctx.createBufferSource();
      src.buffer = this.white || this.noise;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = freq;
      filter.Q.value = 0.9;
      const gain = this.ctx.createGain();
      this._env(gain, now, volume, 0.0008, 0.03);
      const clockOut = this.clockBus || this.ambientBus;
      src.connect(filter); filter.connect(gain); gain.connect(clockOut);
      src.start(now, Math.random() * 0.6, 0.055);
      src.stop(now + 0.06);
      const osc = this.ctx.createOscillator();
      const tone = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq * 0.92, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.78, now + 0.03);
      this._env(tone, now, volume * 0.42, 0.0008, 0.028);
      osc.connect(tone); tone.connect(clockOut);
      osc.start(now); osc.stop(now + 0.05);
    }

    _crackle() {
      if (!this.started || !this.ambientOn) return;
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

    // --- музыка ---

    _stopThemeFile(fade = 0.9) {
      const node = this.themeNode;
      if (!node) return;
      this.themeNode = null;
      const now = this.ctx.currentTime;
      node.gain.gain.cancelScheduledValues(now);
      node.gain.gain.setTargetAtTime(0.0001, now, Math.max(0.04, fade / 3));
      try { node.src.stop(now + fade + 0.4); } catch (_) {}
    }

    _startThemeFile(buf, def) {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = !def.once;
      if (def.rate && def.rate !== 1) src.playbackRate.value = def.rate;
      let tail = src;
      if (def.highpass) {
        const hp = this.ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = def.highpass;
        tail.connect(hp);
        tail = hp;
      }
      if (def.lowpass) {
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = def.lowpass;
        tail.connect(filter);
        tail = filter;
      }
      const level = def.level == null ? 1 : def.level;
      const gain = this.ctx.createGain();
      gain.gain.value = 0.0001;
      tail.connect(gain);
      gain.connect(this.musicBus);
      gain.gain.setTargetAtTime(this.musicOn ? level : 0.0001, now, 0.3);
      const node = { src, gain };
      src.start(now);
      src.onended = () => {
        if (this.themeNode === node) this.themeNode = null;
        try { gain.disconnect(); } catch (_) {}
      };
      this.themeNode = node;
    }

    _stopThemeMedia() {
      const node = this._media.theme;
      if (!node) return;
      this._media.theme = null;
      node.stop = true;
      node.target = 0;
      this._media.stopping.push(node);
    }

    _startThemeMedia(def) {
      const el = new Audio(BASE + def.file);
      el.loop = !def.once;
      el.preload = "auto";
      if (def.rate && def.rate !== 1) el.playbackRate = def.rate;
      el.volume = 0;
      const level = def.level == null ? 1 : def.level;
      const node = { el, vol: 0, target: this._musicLevel() * level, level, stop: false };
      if (def.once) {
        el.addEventListener("ended", () => {
          if (this._media.theme === node) this._media.theme = null;
        });
      }
      this._media.theme = node;
      const p = el.play();
      if (p && p.catch) p.catch(() => {});
    }

    // Плавное изменение громкости для <audio>: шаг за 50 мс, полная громкость за ~0.9 с.
    _mediaApproach(node, step) {
      if (node.vol < node.target) node.vol = Math.min(node.target, node.vol + step);
      else if (node.vol > node.target) node.vol = Math.max(node.target, node.vol - step);
      node.el.volume = Math.max(0, Math.min(1, node.vol));
    }

    _mediaTick() {
      const step = 0.04;
      Object.keys(this._media.loops).forEach((key) => {
        const node = this._media.loops[key];
        this._mediaApproach(node, step);
        if (node.gain === 0 && node.vol <= 0.001) {
          node.el.pause();
          delete this._media.loops[key];
        }
      });
      this._media.stopping = this._media.stopping.filter((node) => {
        this._mediaApproach(node, step);
        if (node.vol <= 0.001) {
          node.el.pause();
          return false;
        }
        return true;
      });
      const theme = this._media.theme;
      if (theme) this._mediaApproach(theme, step);
    }

    _updateMediaTargets() {
      if (!this._mediaMode || !this.started) return;
      Object.keys(this._media.loops).forEach((key) => {
        const node = this._media.loops[key];
        node.target = node.gain * this._ambientLevel();
      });
      const theme = this._media.theme;
      if (theme && !theme.stop) theme.target = this._musicLevel() * (theme.level == null ? 1 : theme.level);
    }

    setTheme(theme) {
      this.theme = theme;
      if (!this.started) return;
      const def = FILE_THEMES[theme];
      const buf = def && this._fileBuffer(def.file);
      const ready = this._mediaMode ? !!def : !!(def && buf);
      // Та же тема уже играет — не начинаем её заново (важно для длинного файла).
      if (theme === this._activeTheme) {
        if (ready && (this._mediaMode ? this._media.theme : this.themeNode)) return;
        if (!ready && !this.themeNode && this.musicTimer) return;
      }
      if (def && !ready) return; // файл ещё не докачался — ждём (после загрузки setTheme вызовется снова)
      this._activeTheme = theme;
      if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
      if (this._mediaMode) this._stopThemeMedia();
      else this._stopThemeFile(0.9);
      if (def) {
        if (this._mediaMode) this._startThemeMedia(def);
        else this._startThemeFile(buf, def);
        return;
      }
      // Файла нет — старый синтез.
      this.barIndex = 0;
      this.nextBar = this.ctx.currentTime + 0.2;
      this.musicTimer = setInterval(() => this._scheduleMusic(), 320);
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
      this.musicBus.gain.setTargetAtTime(this.musicOn ? MUSIC : 0.0001, now, 0.25);
      if (this.musicOn) {
        this.nextBar = now + 0.2;
      }
      this._updateMediaTargets();
    }

    setAmbience(enabled) {
      this.ambientOn = !!enabled;
      if (!this.started) return;
      const now = this.ctx.currentTime;
      this.ambientBus.gain.setTargetAtTime(this.ambientOn ? AMBIENT : 0.0001, now, 0.25);
      this._updateMediaTargets();
    }

    setFx(enabled) {
      this.fxOn = !!enabled;
      if (!this.started) return;
      this.fxBus.gain.setTargetAtTime(this.fxOn ? FX : 0.0001, this.ctx.currentTime, 0.08);
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (!this.started) return;
      this.master.gain.setTargetAtTime(this.muted ? 0.0001 : MASTER, this.ctx.currentTime, 0.12);
      this._updateMediaTargets();
    }

    // --- короткие эффекты ---

    _playSfxFile(buf, name) {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const gain = this.ctx.createGain();
      gain.gain.value = SFX_GAIN[name] || 1;
      src.connect(gain);
      gain.connect(this.fxBus);
      src.start(now);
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
      if (this._mediaMode && FILE_SFX[name]) {
        this._playMediaSfx(name);
        return;
      }
      const fileName = FILE_SFX[name];
      const buf = fileName && this._fileBuffer(fileName);
      if (buf) {
        this._playSfxFile(buf, name);
        return;
      }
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
        case "envelopeOpen":
          // Медленное, протяжное открытие: клапан тянут, потом шелест раскрытия.
          [0, 170, 360, 560, 760, 940, 1120].forEach((delay, i) => {
            setTimeout(() => {
              this._sfxNoise(0.045 + i * 0.011, "bandpass", 1250 + i * 280 + Math.random() * 250, 0.11, 0.18, 0.85);
            }, delay);
          });
          setTimeout(() => this._sfxNoise(0.11, "highpass", 3200, 0.05, 0.38, 0.6), 1180);
          setTimeout(() => this._sfxTone(180, 0.018, 0.03, 0.22, "sine", 105), 960);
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
        case "knock":
          [0, 250, 500].forEach((delay) => {
            setTimeout(() => {
              this._sfxTone(105 + Math.random() * 15, 0.085, 0.002, 0.11, "sine", 52);
              this._sfxNoise(0.05, "lowpass", 650, 0.002, 0.12);
            }, delay);
          });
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
