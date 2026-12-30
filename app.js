/* Смена до полуночи — игровая логика.
   Данные дел живут в data/, здесь только состояние, интерфейс и звук. */
(function () {
  "use strict";

  const DATA = window.GAME_DATA;
  const ART = window.ART;
  const AUDIO = window.bureauAudio;
  // У документов в данных нет ручных id — выдаём стабильные при загрузке.
  DATA.cases.forEach((item) => {
    (item.documents || []).forEach((doc, index) => {
      if (!doc.id) doc.id = `${item.id}-doc-${index + 1}`;
    });
  });
  const SAVE_KEY = DATA.meta.saveKey;
  const REDUCED_SYSTEM = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const prefersReduced = () => REDUCED_SYSTEM || state.settings.reducedMotion;

  function escapeHTML(value) {
    return String(value == null ? "" : value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function defaultState() {
    return {
      version: 2,
      started: false,
      phase: "intro",
      day: 1,
      caseIndex: 0,
      decisions: {},
      followups: {},
      journal: [],
      scores: { care: 0, principle: 0, curiosity: 0, ingenuity: 0 },
      relationships: { varga: 0, fedya: 0, asya: 0, nina: 0 },
      flags: {},
      studied: {},
      inspected: {},
      interview: {},
      fatigue: 0,
      fatigueDay: 1,
      lastResult: null,
      finale: {
        started: false,
        letterOpened: false,
        giftOpened: false,
        itemsRevealed: 0,
        finished: false
      },
      settings: {
        music: true,
        ambience: true,
        fx: true,
        muted: false,
        reducedMotion: false,
        documentZoom: false
      }
    };
  }

  let state = defaultState();
  let savedGame = null;
  let ephemeral = {
    dialogue: null,
    activeDocument: null,
    letterTimer: null,
    letterTimeouts: [],
    giftTimers: [],
    confirmAction: null,
    introAccepted: false,
    aftermathTimer: null,
    transitionTimers: [],
    breakTimers: [],
    breakMode: "menu",
    fatigue: 0,
    fatigueCase: null,
    compared: {},
    compareTimer: null,
    loading: false,
    loaderReady: false,
    loaderDone: false,
    introFootnoteIdle: "нажмите, чтобы начать"
  };

  function normalizeState(raw) {
    if (!raw || typeof raw !== "object" || raw.version !== 2) return null;
    const base = defaultState();
    const merged = {
      ...base,
      ...raw,
      scores: { ...base.scores, ...(raw.scores || {}) },
      relationships: { ...base.relationships, ...(raw.relationships || {}) },
      flags: { ...(raw.flags || {}) },
      settings: { ...base.settings, ...(raw.settings || {}) },
      finale: { ...base.finale, ...(raw.finale || {}) },
      decisions: { ...(raw.decisions || {}) },
      followups: { ...(raw.followups || {}) },
      studied: { ...(raw.studied || {}) },
      inspected: { ...(raw.inspected || {}) },
      interview: { ...(raw.interview || {}) }
    };
    if (!Array.isArray(merged.journal)) merged.journal = [];
    delete merged.secrets;
    merged.started = !!merged.started;
    merged.day = clamp(Number(merged.day) || 1, 1, 3);
    merged.caseIndex = clamp(Number(merged.caseIndex) || 0, 0, 8);
    merged.fatigue = clamp(Number(merged.fatigue) || 0, 0, 16);
    merged.fatigueDay = clamp(Number(merged.fatigueDay) || merged.day, 1, 3);
    if (!["intro", "prologue", "office", "case", "result", "dayend", "finale"].includes(merged.phase)) merged.phase = "office";
    if (merged.phase === "case" && !DATA.cases[merged.caseIndex]) merged.phase = "office";
    if (merged.phase === "result" && (!merged.lastResult || !merged.lastResult.caseId)) merged.phase = "office";
    return merged;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return normalizeState(parsed);
    } catch (err) {
      console.warn("Не удалось прочитать сохранение:", err);
      return null;
    }
  }

  function saveState() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn("Сохранение недоступно:", err);
    }
  }

  function currentCase() {
    return DATA.cases[state.caseIndex] || DATA.cases[0];
  }

  function isLastCaseOfDay(index = state.caseIndex) {
    return index === 2 || index === 5 || index === 8;
  }

  function topTrait() {
    const order = ["care", "principle", "curiosity", "ingenuity"];
    return order.reduce((best, key) => (state.scores[key] > state.scores[best] ? key : best), "care");
  }

  function resolveText(value) {
    if (typeof value === "function") return value(state);
    return value;
  }

  function letterStatus() {
    if (state.flags.letterSaved) return "на хранении, до востребования";
    if (state.flags.letterArchived) return "в архиве невостребованных";
    if (state.flags.letterReturned) return "возвращено отправителю";
    if (state.flags.letterIdentified) return "получатель установлен, ожидает заявления";
    return "в отделе, ожидает решения";
  }

  function replaceTokens(text) {
    if (typeof text !== "string") return text || "";
    const values = {
      "{{letterStatus}}": letterStatus(),
      "{{letterLocation}}": state.flags.letterSaved
        ? "Ячейка «До востребования», окно архива"
        : state.flags.letterArchived
          ? "Архив невостребованных, полка 9, коробка 4"
          : state.flags.letterReturned
            ? "Курьерская доставка, направление «неизвестно куда»"
            : state.flags.letterIdentified
              ? "Окно приёма, ожидает заявителя"
              : "Стол приёма, нижний ящик",
      "{{letterRegistry}}": state.flags.letterSaved
        ? "Продлено на один год"
        : state.flags.letterArchived
          ? "Закрыто по регламенту"
          : state.flags.letterReturned
            ? "Возврат без адреса"
            : state.flags.letterIdentified
              ? "Получатель установлен по водяному знаку"
              : "Ожидает решения",
      "{{letterFound}}": "Получатель пришёл лично",
      "{{letterNote}}": "Конверт не вскрывать до окончания разговора",
      "{{archiveDecisionStatus}}": state.flags.orderChallenged
        ? "оспорено и оставлено в работе"
        : state.flags.orderLoophole
          ? "оформлено как служебная необходимость"
          : state.flags.orderRegistered
            ? "зарегистрировано, ожидается подтверждение"
            : state.flags.orderComplied
              ? "передано в архив"
              : "ожидает проверки",
      "{{serviceRecord}}": state.flags.orderChallenged
        ? "самостоятельное решение; внесено отдельной строкой"
        : state.flags.orderLoophole
          ? "служебная необходимость; в следующем году повторяется"
          : state.flags.orderRegistered
            ? "распоряжение зарегистрировано; срок приостановлен"
            : state.flags.orderComplied
              ? "распоряжение исполнено в срок"
              : "без записи"
    };
    let result = text;
    Object.keys(values).forEach((token) => {
      result = result.replaceAll(token, values[token]);
    });
    return result;
  }

  function getSpeakerCharacter(speakerId) {
    return DATA.characters[speakerId] || DATA.characters.varga;
  }

  /* ---------- DOM ---------- */
  const app = $("#app");
  const screenIntro = $("#screen-intro");
  const screenOffice = $("#screen-office");
  const screenCase = $("#screen-case");
  const screenDialogue = $("#screen-dialogue");
  const screenResult = $("#screen-result");
  const screenFinale = $("#screen-finale");
  const introArtWrap = $("#intro-art-wrap");
  const introEnterSnow = $("#intro-enter-snow");
  const officeArtWrap = $("#office-art-wrap");
  const roomArtWrap = $("#room-art-wrap");
  const officeScroll = $("#office-scroll");
  const caseScroll = $("#case-scroll");
  const sceneBubble = $("#scene-bubble");
  const sceneVisitor = $("#scene-visitor");
  const offerLayer = $("#offer-layer");
  const sheetLayer = $("#sheet-layer");
  const sheet = $("#sheet");
  const documentLayer = $("#document-layer");
  const compareLayer = $("#compare-layer");
  const letterLayer = $("#letter-layer");
  const giftLayer = $("#gift-layer");
  const transitionLayer = $("#transition-layer");
  const breakLayer = $("#break-layer");
  const confirmLayer = $("#confirm-layer");
  const toastRegion = $("#toast-region");
  const screenFlash = $("#screen-flash");
  const sceneFade = $("#scene-fade");

  const sheetKicker = $("#sheet-kicker");
  const sheetContent = $("#sheet-content");
  const deskLayer = $("#desk-layer");
  const deskKicker = $("#desk-kicker");
  const deskPanel = $("#desk-panel");
  const deskBackBtn = $("#btn-desk-back");
  const loaderFill = $("#loader-fill");
  const loaderPercent = $("#loader-percent");
  const loaderStatus = $("#intro-loader-status");
  const introLoader = $("#intro-loader");
  const btnLoaderContinue = $("#btn-loader-continue");
  const loaderHandMinute = $("#loader-hand-minute");
  const loaderHandHour = $("#loader-hand-hour");
  const loaderClock = $(".intro-loader-clock");
  const loaderPlate = $(".intro-loader-plate");
  const introFootnote = $("#intro-footnote");
  const adminLayer = $("#admin-layer");
  const adminChip = $("#admin-chip");
  const adminPanel = $("#admin-panel");
  const documentStage = $("#document-stage");
  const compareStage = $("#compare-stage");
  const letterBody = $("#letter-body");
  const letterSign = $("#letter-sign");

  const screenIds = {
    intro: screenIntro,
    office: screenOffice,
    case: screenCase,
    dialogue: screenDialogue,
    result: screenResult,
    finale: screenFinale
  };

  function timeOfDayForClock(hour, minute = 0) {
    const total = hour * 60 + minute;
    // Зимой темнеет рано. В последнюю смену вечер наступает уже после обеда.
    if (total >= 18 * 60) return "night";
    if (state.day >= 3 && total >= 17 * 60) return "night";
    if (total >= 16 * 60) return "evening";
    if (state.day >= 3 && total >= 14 * 60) return "evening";
    return "day";
  }

  function caseClock() {
    const c = currentCase();
    const match = c && typeof c.time === "string" ? /^(\d{1,2}):(\d{2})/.exec(c.time) : null;
    return match ? { hour: Number(match[1]), minute: Number(match[2]) } : { hour: 10, minute: 0 };
  }

  function resolveTimeOfDay(screen) {
    if (screen === "finale") return "night";
    if (screen === "intro") return "day";
    // Конец смены: первый и второй день — вечер, третий — уже ночь.
    if (state.phase === "dayend") return state.day >= 3 ? "night" : "evening";
    if (screen === "dialogue" && state.phase === "prologue") return "day";
    // Освещение идёт по времени события из дела: утро — день, после четырёх — вечер.
    const clock = caseClock();
    return timeOfDayForClock(clock.hour, clock.minute);
  }

  function showScreen(name) {
    Object.entries(screenIds).forEach(([key, el]) => {
      el.classList.toggle("is-active", key === name);
    });
    app.dataset.phase = name;
    app.dataset.tod = resolveTimeOfDay(name);
    requestAnimationFrame(positionWindowSnows);
  }

  function showLayer(layer) {
    if (layer) layer.hidden = false;
  }

  function hideLayer(layer) {
    if (layer) layer.hidden = true;
  }

  function clearTransitionTimers() {
    (ephemeral.transitionTimers || []).forEach((id) => clearTimeout(id));
    ephemeral.transitionTimers = [];
  }

  function transitionTimeout(fn, ms) {
    const id = setTimeout(fn, ms);
    ephemeral.transitionTimers.push(id);
    return id;
  }

  function clearBreakTimers() {
    (ephemeral.breakTimers || []).forEach((id) => clearTimeout(id));
    ephemeral.breakTimers = [];
  }

  function breakTimeout(fn, ms) {
    const id = setTimeout(fn, ms);
    ephemeral.breakTimers.push(id);
    return id;
  }

  function clearLayerTimers() {
    clearTransitionTimers();
    clearBreakTimers();
    if (ephemeral.aftermathTimer) {
      clearTimeout(ephemeral.aftermathTimer);
      ephemeral.aftermathTimer = null;
    }
    if (ephemeral.compareTimer) {
      clearTimeout(ephemeral.compareTimer);
      ephemeral.compareTimer = null;
    }
    if (ephemeral.letterTimer) {
      clearInterval(ephemeral.letterTimer);
      ephemeral.letterTimer = null;
    }
    ephemeral.letterTimeouts.forEach((id) => clearTimeout(id));
    ephemeral.letterTimeouts = [];
    ephemeral.giftTimers.forEach((id) => clearTimeout(id));
    ephemeral.giftTimers = [];
  }

  function flash() {
    screenFlash.classList.remove("flash-on");
    void screenFlash.offsetWidth;
    screenFlash.classList.add("flash-on");
  }

  function toast(text, mark = "ЗАМЕТКА") {
    Array.from(toastRegion.querySelectorAll(".toast:not(.is-out)")).forEach((old) => old.remove());
    const node = document.createElement("div");
    node.className = "toast";
    node.innerHTML = `<span class="toast-mark">${escapeHTML(mark)}</span><span>${escapeHTML(text)}</span>`;
    toastRegion.appendChild(node);
    setTimeout(() => {
      node.classList.add("is-out");
      setTimeout(() => node.remove(), 320);
    }, 3200);
  }

  /* ---------- settings ---------- */
  function applySettings() {
    const s = state.settings;
    AUDIO.setMusic(s.music && !s.muted);
    AUDIO.setAmbience(s.ambience !== false && !s.muted);
    AUDIO.setFx(s.fx && !s.muted);
    AUDIO.setMuted(s.muted);
    document.body.classList.toggle("reduce-motion", !!s.reducedMotion);
    const soundButton = $("#btn-sound");
    if (soundButton) {
      const isSilent = s.muted || (!s.music && !s.ambience && !s.fx);
      soundButton.classList.toggle("sound-muted", isSilent);
      soundButton.setAttribute("aria-label", isSilent ? "Звук выключен. Настройки звука" : "Настройки звука");
    }
  }

  function syncAudioForPhase() {
    if (!AUDIO.started) return;
    if (state.phase === "finale") {
      AUDIO.setScene("room");
      AUDIO.setTheme("finale");
    } else if (state.phase === "prologue" || state.phase === "dayend") {
      AUDIO.setScene("dialogue");
      AUDIO.setTheme(state.day >= 3 ? "last" : "office");
    } else {
      AUDIO.setScene("office");
      AUDIO.setTheme(state.day >= 3 ? "last" : "office");
    }
  }

  function toggleSetting(key) {
    state.settings[key] = !state.settings[key];
    applySettings();
    AUDIO.sfx("click");
    saveState();
    $$(`[data-setting="${key}"]`).forEach((btn) => {
      btn.setAttribute("aria-pressed", String(state.settings[key]));
    });
  }

  /* ---------- intro / start ---------- */
  function renderIntro() {
    screenIntro.classList.remove("door-open", "is-breathe", "is-entering", "is-leaving");
    if (introEnterSnow) introEnterSnow.innerHTML = "";
    if (!introArtWrap.innerHTML.trim()) {
      introArtWrap.innerHTML = '<img class="intro-bg" src="assets/illustrations/bureau-exterior.webp" alt="" aria-hidden="true"><div class="intro-snow" id="intro-snow" aria-hidden="true"></div>';
    }
    initIntroSnow();
    const hasGame = !!(savedGame && savedGame.started);
    const startButton = $("#btn-start");
    const newButton = $("#btn-start-new");
    const footnote = $("#intro-footnote");
    if (hasGame) {
      const atFinale = savedGame.phase === "finale";
      const dayLabel = savedGame.phase === "finale" ? "комната с подарками" : `день ${savedGame.day} · дело ${DATA.cases[savedGame.caseIndex].number}`;
      startButton.querySelector(".btn-main-label").textContent = atFinale ? "Вернуться в комнату" : "Продолжить стажировку";
      newButton.hidden = false;
      ephemeral.introFootnoteIdle = `${dayLabel} · нажмите, чтобы продолжить`;
    } else {
      startButton.querySelector(".btn-main-label").textContent = "Войти в учреждение";
      newButton.hidden = true;
      ephemeral.introFootnoteIdle = "нажмите, чтобы начать";
    }
    if (footnote) footnote.textContent = ephemeral.introFootnoteIdle;
    initIntroSky();
    showScreen("intro");
    app.dataset.phase = "intro";
  }

  /* ---------- снег на фоне заставки ---------- */
  function initIntroSnow() {
    const holder = $("#intro-snow");
    if (!holder || holder.childElementCount) return;
    for (let i = 0; i < 34; i++) {
      const flake = document.createElement("i");
      flake.className = "intro-flake";
      flake.style.setProperty("--x", `${(i * 37) % 100}%`);
      flake.style.setProperty("--s", `${(1.4 + (i % 4) * 0.6).toFixed(1)}px`);
      flake.style.setProperty("--dur", `${(8 + (i % 6) * 2.2).toFixed(1)}s`);
      flake.style.setProperty("--delay", `${(-(i * 0.9) % 14).toFixed(1)}s`);
      flake.style.setProperty("--drift", `${((i % 5) - 2) * 11}px`);
      flake.style.setProperty("--spin", `${((i % 5) - 2) * 60}deg`);
      flake.style.setProperty("--o", `${(0.35 + (i % 4) * 0.16).toFixed(2)}`);
      holder.appendChild(flake);
    }
  }

  /* ---------- звёзды и метель на заставке ---------- */
  let introStarTimer = null;

  function scheduleShootingStar(first) {
    if (introStarTimer) clearTimeout(introStarTimer);
    const delay = first ? 1500 : 8000 + Math.random() * 4500;
    introStarTimer = setTimeout(() => {
      shootStar();
      scheduleShootingStar(false);
    }, delay);
  }

  function shootStar() {
    if (!screenIntro || prefersReduced() || document.hidden) return;
    if (!ephemeral.loaderDone) return;
    if (!screenIntro.classList.contains("is-active")) return;
    if (screenIntro.classList.contains("is-breathe") || screenIntro.classList.contains("is-entering") || screenIntro.classList.contains("is-leaving")) return;
    const star = document.createElement("i");
    star.className = "intro-shooting-star";
    const w = screenIntro.clientWidth || window.innerWidth;
    const h = screenIntro.clientHeight || window.innerHeight;
    // Голова звезды стартует за верхним краем в разном месте и летит по прямой.
    const p0x = w * (0.05 + Math.random() * 0.6);
    const p0y = -(10 + Math.random() * 20);
    const angle = 14 + Math.random() * 28;
    const dist = 200 + Math.random() * 110;
    const rad = (angle * Math.PI) / 180;
    const dx = Math.cos(rad) * dist;
    const dy = Math.sin(rad) * dist;
    // Хвост вытянут влево от головы (170 px); ставим элемент так, чтобы голова была в p0.
    star.style.left = `${(p0x - 170).toFixed(1)}px`;
    star.style.top = `${p0y.toFixed(1)}px`;
    screenIntro.appendChild(star);
    const frame = (t, sx, opacity) => ({
      transform: `translate3d(${(dx * t).toFixed(1)}px, ${(dy * t).toFixed(1)}px, 0) rotate(${angle.toFixed(1)}deg) scaleX(${sx})`,
      opacity: opacity.toFixed(2),
      offset: t
    });
    const frames = [
      frame(0, 0.3, 0),
      frame(0.15, 0.65, 1),
      frame(0.7, 1, 1),
      frame(1, 1, 0)
    ];
    const anim = star.animate(frames, { duration: 1000 + Math.random() * 400, easing: "cubic-bezier(.3, .1, .4, 1)" });
    const drop = () => star.remove();
    anim.onfinish = drop;
    anim.oncancel = drop;
  }

  function initIntroSky() {
    if (!ephemeral.loaderDone) return;
    scheduleShootingStar(true);
  }

  /* Снежинки летят в лицо, когда герой подходит к двери и входит. */
  function burstEnterSnow() {
    if (!introEnterSnow || prefersReduced()) return;
    introEnterSnow.innerHTML = "";
    const count = 7;
    const w = introEnterSnow.clientWidth || window.innerWidth;
    const h = introEnterSnow.clientHeight || window.innerHeight;
    for (let i = 0; i < count; i++) {
      const f = document.createElement("i");
      f.className = "intro-enter-flake";
      // Каждая снежинка стартует из своего места на экране и летит навстречу.
      const sx = 8 + Math.random() * 84;
      const sy = 6 + Math.random() * 78;
      const dx = ((sx - 50) / 100) * w * 0.22 + (Math.random() - 0.5) * 26;
      const dy = ((sy - 56) / 100) * h * 0.16 + Math.random() * 20 - 6;
      f.style.setProperty("--x", `${sx.toFixed(1)}%`);
      f.style.setProperty("--y", `${sy.toFixed(1)}%`);
      f.style.setProperty("--dx", `${dx.toFixed(1)}px`);
      f.style.setProperty("--dy", `${dy.toFixed(1)}px`);
      f.style.setProperty("--sz", `${(5 + Math.random() * 4.5).toFixed(1)}px`);
      f.style.setProperty("--delay", `${(0.65 + i * 0.3 + Math.random() * 0.3).toFixed(2)}s`);
      f.style.setProperty("--dur", `${(1.2 + Math.random() * 0.6).toFixed(2)}s`);
      introEnterSnow.appendChild(f);
    }
    setTimeout(() => {
      if (introEnterSnow) introEnterSnow.innerHTML = "";
    }, 6400);
  }

  function openOffer() {
    const offer = DATA.prologue.offer;
    offerLayer.classList.remove("is-taking");
    $("#offer-intro").textContent = offer.body[0];
    $("#offer-body").innerHTML = offer.body.slice(1).map((p) => `<p>${p}</p>`).join("");
    $("#offer-footer").textContent = offer.footer;
    showLayer(offerLayer);
    AUDIO.sfx("envelope");
  }

  function closeOffer() {
    hideLayer(offerLayer);
  }

  /* ---------- предзагрузка картинок: один кэш на всё приложение ---------- */
  const preloadedImages = new Map();

  function loadImage(src) {
    if (!src) return Promise.resolve();
    if (preloadedImages.has(src)) return preloadedImages.get(src);
    const promise = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        if (typeof img.decode === "function") img.decode().catch(() => {}).then(resolve);
        else resolve();
      };
      img.onerror = () => resolve();
      img.src = src;
    });
    preloadedImages.set(src, promise);
    return promise;
  }

  function collectLinePortraits(lines, urls) {
    const probe = document.createElement("div");
    (lines || []).forEach((line) => {
      if (!line || !line.speaker) return;
      probe.innerHTML = ART.portrait(line.speaker, line.mood);
      const img = probe.querySelector("img");
      if (img && img.getAttribute("src")) urls.add(img.getAttribute("src"));
    });
    probe.innerHTML = "";
  }

  function preloadDialogueAssets(lines) {
    const urls = new Set(["assets/illustrations/corridor-bg.webp"]);
    collectLinePortraits(lines, urls);
    return Promise.all([...urls].map(loadImage));
  }

  /* Картинки одной смены: фон кабинета и только те портреты, что встречаются в её делах. */
  function dayAssetUrls(day) {
    const urls = new Set(["assets/illustrations/office-desk-bg.webp"]);
    const lines = [];
    const addOption = (option) => {
      if (!option) return;
      if (option.response) lines.push(option.response);
      const after = resolveAftermath(DATA.aftermaths && DATA.aftermaths[option.id]);
      after.forEach((line) => lines.push(line));
      resolveAftermath(option.aftermath).forEach((line) => lines.push(line));
    };
    DATA.cases.filter((c) => c.day === day).forEach((c) => {
      if (c.speaker) {
        const mood = typeof c.speakerMood === "function" ? c.speakerMood(state) : c.speakerMood;
        lines.push({ speaker: c.speaker, mood });
      }
      (c.options || []).forEach(addOption);
      if (c.followup && c.followup.options) c.followup.options.forEach(addOption);
    });
    try {
      if (DATA.dayOpenings && DATA.dayOpenings[day]) resolveAftermath(DATA.dayOpenings[day]).forEach((line) => lines.push(line));
      if (DATA.dayEnd && DATA.dayEnd[day]) resolveAftermath(DATA.dayEnd[day]).forEach((line) => lines.push(line));
    } catch (_) {}
    collectLinePortraits(lines, urls);
    // Перерыв с окном и силуэтом Деда Мороза нужен в любой день.
    urls.add("assets/break/window-bg.webp");
    urls.add("assets/break/santa-sleigh.webp");
    urls.add("assets/illustrations/snowman-drawing.webp");
    if (day >= 2) {
      const curNum = 28 + (day - 1);
      const nextNum = 28 + day;
      urls.add("assets/illustrations/calendar-bg.webp");
      urls.add(`assets/calendar/${curNum}.webp`);
      urls.add(`assets/calendar/${nextNum}.webp`);
      if (curNum <= 30) urls.add(`assets/calendar/sheet-${curNum}.webp`);
      if (nextNum <= 30) urls.add(`assets/calendar/sheet-${nextNum}.webp`);
    }
    if (day === 3) {
      urls.add("assets/illustrations/corridor-final-bg.webp");
      urls.add("assets/illustrations/final-room.webp");
      urls.add("assets/paintings/1.webp");
      urls.add("assets/paintings/2.webp");
      // Подарок и его впечатления: грузим заранее, чтобы не было задержки и мигания.
      urls.add("assets/gift/box-closed.webp");
      urls.add("assets/gift/box-open.webp");
      urls.add("assets/gift/evening.webp");
      urls.add("assets/gift/baking.webp");
      urls.add("assets/gift/road.webp");
    }
    return [...urls];
  }

  const preloadedDays = new Set();

  function preloadDayAssets(day) {
    const key = Number(day) || 1;
    if (preloadedDays.has(key)) return Promise.resolve();
    preloadedDays.add(key);
    return Promise.all(dayAssetUrls(key).map(loadImage));
  }

  function introAssetUrls() {
    const urls = new Set([
      "assets/illustrations/bureau-exterior.webp",
      "assets/cats.webp",
      "assets/illustrations/loader-plate-bg.webp",
      "assets/signatures/varga.webp",
      "assets/illustrations/corridor-bg.webp",
      "assets/illustrations/office-desk-bg.webp"
    ]);
    collectLinePortraits(DATA.prologue && DATA.prologue.dialogue, urls);
    return [...urls];
  }

  async function acceptInternship() {
    if (ephemeral.introAccepted) return;
    ephemeral.introAccepted = true;
    const previousSettings = { ...state.settings };
    AUDIO.unlock().catch(() => {});
    AUDIO.sfx("paper");
    offerLayer.classList.add("is-taking");
    await wait(prefersReduced() ? 20 : 680);
    hideLayer(offerLayer);
    offerLayer.classList.remove("is-taking");
    screenIntro.classList.add("is-breathe");
    await wait(prefersReduced() ? 20 : 700);
    preloadDialogueAssets(DATA.prologue.dialogue);
    screenIntro.classList.add("is-entering");
    burstEnterSnow();
    if (prefersReduced()) {
      AUDIO.unlock().then(() => AUDIO.sfx("knock")).catch(() => {});
    } else {
      AUDIO.unlock().then(() => {
        // Файл шагов уже содержит четыре шага — играем его один раз, затем стук в дверь.
        AUDIO.sfx("steps");
        // Четыре шага длятся 2.4 с, походка — 2.7 с; затем герой стучит в дверь (три удара, 0.69 с).
        setTimeout(() => AUDIO.sfx("knock"), 2950);
      }).catch(() => {});
    }
    state = defaultState();
    state.settings = previousSettings;
    state.started = true;
    state.phase = "prologue";
    savedGame = state;
    applySettings();
    saveState();
    // Четыре шага, остановка у двери, стук, пауза, затем плавное затемнение и диалог под ним.
    await wait(prefersReduced() ? 20 : 4650);
    sceneFade.classList.add("is-on");
    await wait(prefersReduced() ? 20 : 650);
    app.classList.add("is-cutting");
    playPrologue();
    await wait(prefersReduced() ? 20 : 80);
    app.classList.remove("is-cutting");
    sceneFade.classList.remove("is-on");
    setTimeout(() => screenIntro.classList.remove("is-breathe", "is-entering", "is-leaving"), 600);
    ephemeral.introAccepted = false;
  }

  function resumeGame() {
    if (!savedGame || !savedGame.started) {
      openOffer();
      return;
    }
    state = normalizeState(JSON.parse(JSON.stringify(savedGame))) || defaultState();
    AUDIO.unlock().catch(() => {});
    applySettings();
    $("#btn-start-new").hidden = false;
    switch (state.phase) {
      case "prologue":
        playPrologue();
        break;
      case "case":
        showScreen("case");
        renderCase();
        break;
      case "result":
        renderResult();
        break;
      case "dayend":
        renderDayEnd();
        break;
      case "finale":
        renderFinale();
        break;
      default:
        state.phase = "office";
        saveState();
        renderOffice();
        break;
    }
  }

  function requestReset() {
    openConfirm({
      title: "Начать заново?",
      text: "Все решения и прочитанное письмо будут удалены с этого устройства.",
      okLabel: "Начать заново",
      onConfirm: resetGame
    });
  }

  function resetGame() {
    hideLayer(confirmLayer);
    hideLayer(sheetLayer);
    closeDesk();
    hideLayer(documentLayer);
    hideLayer(compareLayer);
    hideLayer(letterLayer);
    hideLayer(giftLayer);
    hideLayer(transitionLayer);
    hideLayer(offerLayer);
    clearLayerTimers();
    ephemeral.dialogue = null;
    ephemeral.confirmAction = null;
    ephemeral.activeDocument = null;
    ephemeral.compared = {};
    try { localStorage.removeItem(SAVE_KEY); } catch (_) {}
    state = defaultState();
    savedGame = null;
    applySettings();
    screenFinale.classList.remove("stay-minute");
    AUDIO.setFireBoost(1);
    if (AUDIO.started) {
      AUDIO.setScene("intro");
      AUDIO.setTheme("winter");
    }
    closeAllSheets();
    renderIntro();
    window.scrollTo(0, 0);
  }

  /* ---------- generic sheets ---------- */
  function closeSheet() {
    hideLayer(sheetLayer);
  }

  function closeAllSheets() {
    hideLayer(sheetLayer);
    hideLayer(confirmLayer);
    hideLayer(documentLayer);
    hideLayer(compareLayer);
    closeDesk();
    closeBreak();
  }

  function openSheet({ kicker = "СЛУЖЕБНАЯ ЗАПИСКА", title = "", html = "", buttons = [], mode = "", variant = "" }) {
    sheetKicker.textContent = kicker;
    if (sheet) {
      sheet.classList.toggle("is-project", variant === "project");
      sheet.classList.toggle("is-painting", variant === "painting");
    }
    const listClass = mode === "options" ? "sheet-options" : "settings-actions";
    sheetContent.innerHTML = `<h2>${title}</h2>${html}${buttons.length ? `<div class="${listClass}"></div>` : ""}`;
    const actionWrap = sheetContent.querySelector(`.${listClass}`);
    buttons.forEach((button, index) => {
      if (!actionWrap) return;
      const el = document.createElement("button");
      el.type = "button";
      if (mode === "options") {
        el.className = "sheet-option";
        el.dataset.index = String(index + 1);
        el.innerHTML = `<span class="sheet-option-label">${escapeHTML(button.label)}</span>${button.hint ? `<span class="sheet-option-hint">${escapeHTML(button.hint)}</span>` : ""}`;
      } else {
        el.className = `btn ${button.primary ? "btn-primary" : "btn-secondary"}${button.danger ? " danger-button" : ""}`;
        el.innerHTML = `<span class="btn-main-label">${escapeHTML(button.label)}</span>`;
      }
      el.addEventListener("click", () => {
        AUDIO.sfx("click");
        if (button.close !== false) closeSheet();
        if (typeof button.action === "function") button.action();
      });
      actionWrap.appendChild(el);
    });
    showLayer(sheetLayer);
    sheetContent.scrollTop = 0;
    AUDIO.sfx("paper");
  }

  function openConfirm({ title, text, okLabel, onConfirm }) {
    $("#confirm-title").textContent = title;
    $("#confirm-text").textContent = text;
    $("#btn-confirm-ok").textContent = okLabel;
    ephemeral.confirmAction = onConfirm;
    showLayer(confirmLayer);
  }

  function openJournal() {
    let html = '<div class="journal-doc doc-sheet">';
    if (!state.journal.length) {
      html += '<div class="journal-empty">Записей пока нет. Первое решение появится здесь после того, как вы поставите печать.</div>';
    } else {
      let currentDay = null;
      state.journal.forEach((entry) => {
        if (entry.day !== currentDay) {
          currentDay = entry.day;
          html += `<div class="journal-day">День ${entry.day} · ${DATA.dayDates[entry.day]}</div>`;
        }
        const c = DATA.cases.find((item) => item.id === entry.caseId);
        const option = c && c.options.find((item) => item.id === entry.optionId);
        const rough = option && (
          Object.values(option.relationship || {}).some((v) => v < 0) ||
          Object.values(option.effects || {}).some((v) => v < 0)
        );
        html += `<article class="journal-entry${rough ? " is-rough" : ""}">
          <div class="journal-entry-head">
            <span class="journal-entry-title">№ ${escapeHTML(entry.caseNumber)} · ${escapeHTML(entry.caseTitle)}</span>
            <span class="journal-entry-stamp">${escapeHTML(entry.stamp)}</span>
          </div>
          <span class="journal-entry-meta">${escapeHTML(entry.journal)}</span>
        </article>`;
      });
    }
    html += "</div>";
    openSheet({
      kicker: "ЖУРНАЛ РЕШЕНИЙ · ЛИЧНОЕ",
      title: "Что уже случилось",
      html
    });
  }

  function openRules() {
    const memoBlock = (num, title, body) => `<section class="memo-block">
      <h3><span class="memo-num">${num}</span>${title}</h3>
      ${body}
    </section>`;
    openSheet({
      kicker: "ПАМЯТКА СТАЖЁРА · ФОРМА П-1",
      title: "Инструкция для непутёвых",
      html: `<div class="memo doc-sheet">
        <span class="memo-stamp" aria-hidden="true">31<br><small>XII</small></span>
        <p class="memo-lead">Короткий свод правил отдела. Его можно перечитать в любой момент — кнопкой «Памятка» на столе снизу или в меню.</p>
        ${memoBlock("01", "Папка и документы", `<p>Нажмите «Открыть дело» на столе. В папке — несколько бумаг, у каждой своя карточка. Нажмите на карточку, чтобы прочитать лист целиком.</p><ul class="memo-list"><li>Печать доступна только после того, как изучены <span class="memo-key">все</span> документы дела.</li><li>Счётчик внизу экрана дела показывает, сколько листов уже прочитано и сколько всего: например, «Изучено 1 из 2».</li><li>Уже прочитанный документ можно открыть снова — он не считается новым, но добавляет усталости глаз.</li></ul>`)}
        ${memoBlock("02", "Пометки на полях", `<p>Под списком документов бывает блок «Есть ещё одна деталь». Кнопка с лупой открывает примечание на полях — иногда именно там спрятана разгадка.</p><ul class="memo-list"><li>Осмотр листа не заменяет чтение документов, но даёт подсказку, если она вам нужна.</li><li>Блок «Спросить у посетителя» — это вопросы к посетителю или коллегам. Ответы полезно выслушать до того, как ставить печать.</li></ul>`)}
        ${memoBlock("03", "Сверка документов", `<p>В нижней панели дела есть кнопка «Сверить». Она открывает все листы рядом, чтобы найти место, где одна бумага не дружит с другой.</p><ul class="memo-list"><li>Нужно выбрать, что именно подтверждается документами.</li><li>Неверный ответ не отменяет дело, но усиливает усталость глаз и не даёт подсказки.</li><li>Верная сверка открывает деталь, которая недоступна при обычном чтении.</li></ul>`)}
        ${memoBlock("04", "Усталость глаз", `<p>Каждый новый документ, осмотр и сверка понемногу утомляют глаза. Усталость копится за всю смену — от первого дела к последнему, — и когда строки начинают плыть, на экране появляется предупреждение.</p><ul class="memo-list"><li>Уровней три: «Глаза устали», «Пелена перед глазами» и «Строки плывут».</li><li>Кнопка «Отдохнуть» в нижней панели дела возвращает чёткость и обнуляет усталость до конца смены.</li><li>Отдохнуть можно когда угодно — это не штраф. Следующая смена начинается со свежих глаз.</li></ul>`)}
        ${memoBlock("05", "Печать и решение", `<p>У каждого дела несколько вариантов решения — от заботы до принципа. Под каждым вариантом есть короткая подсказка, к чему он ведёт.</p><ul class="memo-list"><li>Решение вступает в силу сразу после печати. Отменить его нельзя — только жить с ним дальше вплоть до финала.</li><li>Хотя бы одна бумага в деле врёт. Чаще не со зла, а по привычке — ну, чтобы не так скучно было.</li><li>Прежде чем догадываться за человека, спросите его. Может, поможет?</li></ul>`)}
        ${memoBlock("06", "Журнал решений", `<p>Все поставленные печати сохраняются в «Журнале решений». Он открывается кнопкой на столе или из меню.</p><ul class="memo-list"><li>В журнале видно, какие решения вы уже приняли и что из этого вышло.</li><li>Журнал можно перечитать в любой момент — он ничего не забывает.</li></ul>`)}
        ${memoBlock("07", "Три дня и финал", `<p>Стажировка идёт три дня: 29, 30 и 31 декабря. В каждом дне по три дела, всего девять.</p><ul class="memo-list"><li>После последнего дела третьего дня смена заканчивается, и начинается финал.</li><li>В финале вас ждёт комната с печеньем, письмо и подарок, который вы заслужили.</li></ul>`)}
        ${memoBlock("08", "Сохранение и звук", `<p>Прогресс сохраняется на этом устройстве сам, после каждого решения. Игру можно закрыть и вернуться с главного экрана — если только вы не почистили куки или не играли в приватном окне.</p><ul class="memo-list"><li>Звук необязателен: музыку, атмосферу, эффекты и полную тишину можно переключить в настройках. Всё для вас!</li><li>Там же есть режим «Меньше движения» — спокойные переходы без лишней анимации. Анимация не сильно нагружает процессор, но если вы играете на калькуляторе или вас почему-то бесят чудные анимации, этот тумблер создан именно для вас. <em>Не благодарите. Или благодарите — нам приятно.</em></li><li>«Начать заново» удаляет все решения и прочитанное письмо. Всё просто.</li></ul>`)}
      </div>`,
      buttons: [{ label: "Вернуться к столу", primary: true }]
    });
  }

  /* ---------- служебное меню на столе ---------- */
  function deskButton({ label, action, kind = "secondary" }) {
    const cls = kind === "primary" ? "btn-primary" : kind === "danger" ? "btn-secondary desk-btn-danger" : "btn-secondary";
    return `<button class="btn desk-btn ${cls}" type="button" data-desk="${action}">
      <span class="btn-main-label">${escapeHTML(label)}</span>
    </button>`;
  }

  let deskViewNow = "menu";
  let deskHistory = [];

  function buildDeskPanel(view) {
    if (view === "settings") {
      const s = state.settings;
      const row = (key, title, note) => `<div class="setting-row">
        <span class="setting-label">${title}<small>${note}</small></span>
        <button class="toggle" type="button" data-setting="${key}" aria-pressed="${String(!!s[key])}" aria-label="${title}"></button>
      </div>`;
      deskKicker.textContent = "НАСТРОЙКИ · ЗВУК И ДВИЖЕНИЕ";
      deskPanel.innerHTML = `<h2 id="desk-title">Настройки</h2>
        <p class="sheet-lead">Всё применяется сразу. Если анимации или некоторые звуки мешают, тыкайте по тумблерам.</p>
        <div class="setting-group">
          <span class="setting-group-title">Звук</span>
          ${row("music", "Музыка", "Три темы: кабинет, последний день, комната")}
          ${row("ambience", "Атмосфера", "Ветер, печь, часы")}
          ${row("fx", "Эффекты", "Бумага, печати, шаги, колокольчики")}
          ${row("muted", "Полная тишина", "Выключает звук целиком")}
        </div>
        <div class="setting-group">
          <span class="setting-group-title">Движение</span>
          ${row("reducedMotion", "Меньше движения", "Спокойные переходы и снег без анимации")}
        </div>
        <p class="settings-note">Звуки и музыка взяты с открытых источников. Игра полностью проходима без неё.</p>
        <div class="desk-actions">${deskButton({ label: "Назад в меню", action: "back", kind: "primary" })}</div>`;
      return;
    }
    deskKicker.textContent = "СЛУЖЕБНОЕ МЕНЮ";
    deskPanel.innerHTML = `<h2 id="desk-title">Перерыв на минуту</h2>
      <p class="sheet-lead">Прогресс сохранён на этом устройстве. Здесь можно изменить звук, посмотреть решения или начать стажировку заново.</p>
      <div class="desk-actions">
        ${deskButton({ label: "Журнал решений", action: "journal" })}
        ${deskButton({ label: "Памятка стажёра", action: "rules" })}
        ${deskButton({ label: "Настройки", action: "settings" })}
        ${deskButton({ label: "Начать заново", action: "reset", kind: "danger" })}
      </div>`;
  }

  function renderDeskPanel(view, { stagger = "0s" } = {}) {
    deskViewNow = view;
    buildDeskPanel(view);
    deskPanel.style.setProperty("--stagger", stagger);
    deskPanel.classList.remove("is-fresh");
    void deskPanel.offsetWidth;
    deskPanel.classList.add("is-fresh");
    if (deskBackBtn) deskBackBtn.hidden = deskHistory.length === 0 || view === "settings";
  }

  function openDesk(view) {
    deskHistory = [];
    deskViewNow = view;
    deskLayer.hidden = false;
    deskLayer.classList.remove("is-open");
    void deskLayer.offsetWidth;
    deskLayer.classList.add("is-open");
    deskPanel.classList.remove("is-fresh", "is-swapping");
    renderDeskPanel(view, { stagger: prefersReduced() ? "0s" : "1.2s" });
    AUDIO.sfx("envelopeOpen");
  }

  function closeDesk() {
    if (!deskLayer || deskLayer.hidden) return;
    deskLayer.classList.remove("is-open");
    deskLayer.hidden = true;
    deskHistory = [];
    deskPanel.classList.remove("is-fresh", "is-swapping");
  }

  function switchDeskView(view, { pushHistory = true } = {}) {
    if (view === deskViewNow) return;
    if (pushHistory) deskHistory.push(deskViewNow);
    const applyView = () => {
      renderDeskPanel(view);
      deskPanel.classList.remove("is-swapping");
    };
    if (prefersReduced()) {
      applyView();
      return;
    }
    deskPanel.classList.add("is-swapping");
    setTimeout(applyView, 190);
  }

  function deskGoBack() {
    const previous = deskHistory.pop() || "menu";
    switchDeskView(previous, { pushHistory: false });
  }

  function openMenu() {
    openDesk("menu");
  }

  function openSettings() {
    openDesk("settings");
  }

  function setMusicThemeForScreen(screen) {
    if (!AUDIO.started) return;
    if (screen === "finale") {
      AUDIO.setScene("room");
      AUDIO.setTheme("finale");
    } else if (screen === "intro") {
      AUDIO.setScene("intro");
      AUDIO.setTheme("winter");
    } else if (screen === "dialogue") {
      AUDIO.setScene("office");
      AUDIO.setTheme(state.day >= 3 ? "last" : "office");
    } else {
      AUDIO.setScene("office");
      AUDIO.setTheme(state.day >= 3 ? "last" : "office");
    }
  }

  /* ---------- dialogue ---------- */
  function playDialogue(lines, onDone, options = {}) {
    if (!Array.isArray(lines) || !lines.length) {
      if (typeof onDone === "function") onDone();
      return;
    }
    clearLayerTimers();
    ephemeral.dialogue = {
      lines,
      index: 0,
      onDone: typeof onDone === "function" ? onDone : null,
      options,
      typing: false,
      timer: null,
      completed: false
    };
    preloadDialogueAssets(lines);
    showScreen("dialogue");
    screenDialogue.dataset.day = String(state.day);
    screenDialogue.dataset.kind = options.aftermath ? "aftermath" : "scene";
    setMusicThemeForScreen("dialogue");
    renderDialogueLine();
  }

  function setPortrait(container, speaker, mood) {
    const html = ART.portrait(speaker, mood);
    const token = String((Number(container.dataset.portraitToken) || 0) + 1);
    container.dataset.portraitToken = token;
    const current = container.firstElementChild;
    if (current && container.dataset.portraitKey === html) return;

    const apply = () => {
      if (container.dataset.portraitToken !== token) return;
      container.innerHTML = html;
      container.dataset.portraitKey = html;
      const el = container.firstElementChild;
      if (!el || prefersReduced() || typeof el.animate !== "function") return;
      el.animate(
        [
          { opacity: 0, transform: "translateY(-9px) scale(.97)" },
          { opacity: 1, transform: "translateY(0) scale(1)" }
        ],
        { duration: 380, easing: "cubic-bezier(.22,.8,.3,1)" }
      );
    };

    if (!current || prefersReduced() || typeof current.animate !== "function") {
      apply();
      return;
    }

    container.dataset.portraitKey = "";
    const out = current.animate(
      [
        { opacity: 1, transform: "translateY(0) scale(1)" },
        { opacity: 0, transform: "translateY(7px) scale(.98)" }
      ],
      { duration: 160, easing: "ease-in", fill: "forwards" }
    );
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      apply();
    };
    out.onfinish = finish;
    setTimeout(finish, 220);
  }

  const STAGE_RE = /^(Пауза\.?|Молчание\.?|Тишина\.?|(Она|Он|Они|Варвара|Нина|Федя|Ася|Все|Оба|Обе|Кто-то|У двери|В дверях|Дверь)(?=\s|$|[.,!?]))/;

  function isStageSegment(part) {
    if (/^[А-ЯЁ][а-яё]+\.$/.test(part)) return false;
    return STAGE_RE.test(part);
  }

  function parseDialogueText(text) {
    const raw = String(text == null ? "" : text);
    const parts = raw.split(/\s*—\s*/);
    if (parts.length === 1) return [{ type: "speech", text: raw.trim() }];
    const segments = [];
    let speech = [];
    const flushSpeech = () => {
      const joined = speech.map((item) => item.trim()).filter(Boolean).join(" — ");
      if (joined) segments.push({ type: "speech", text: joined });
      speech = [];
    };
    parts.forEach((rawPart, index) => {
      const part = rawPart.trim();
      if (!part) return;
      const internal = index > 0 && index < parts.length - 1;
      if (internal && isStageSegment(part)) {
        flushSpeech();
        segments.push({ type: "stage", text: part });
      } else {
        speech.push(part);
      }
    });
    flushSpeech();
    return segments.length ? segments : [{ type: "speech", text: raw }];
  }

  function dialogueSegmentsMarkup(segments) {
    return segments.map((seg) => `<span class="dialogue-${seg.type}">${escapeHTML(seg.text)}</span>`).join("");
  }

  function renderDialogueLine() {
    const d = ephemeral.dialogue;
    if (!d) return;
    const line = d.lines[d.index];
    const character = getSpeakerCharacter(line.speaker);
    const portrait = $("#dialogue-portrait");
    setPortrait(portrait, line.speaker, line.mood);
    portrait.dataset.speaker = line.speaker;
    portrait.style.setProperty("--portrait-delay", `${d.index * 0.2}s`);
    $("#dialogue-name").textContent = character.name;
    $("#dialogue-role").textContent = character.role;
    const progress = $("#dialogue-progress");
    progress.innerHTML = d.lines.map((_, i) => `<i class="${i === d.index ? "current" : ""}"></i>`).join("");
    $("#dialogue-next-label").textContent = d.index === d.lines.length - 1
      ? (d.options.finalLabel || "Далее")
      : "Далее";
    $("#btn-dialogue-next").classList.toggle("is-final", d.index === d.lines.length - 1);
    startTypewriter(line.text);
  }

  function startTypewriter(text) {
    const node = $("#dialogue-text");
    const d = ephemeral.dialogue;
    if (!d) return;
    if (d.timer) clearInterval(d.timer);
    d.typing = true;
    d.fullText = text;
    d.segments = parseDialogueText(text);
    node.textContent = "";
    node.setAttribute("aria-label", text);
    if (prefersReduced()) {
      finishTypewriter();
      return;
    }
    const caret = document.createElement("span");
    caret.className = "caret";
    caret.setAttribute("aria-hidden", "true");
    let segIndex = 0;
    let charIndex = 0;
    let currentSpan = null;
    let currentText = null;

    const typeNext = () => {
      if (!ephemeral.dialogue) return;
      while (segIndex < d.segments.length && (d.segments[segIndex].type === "stage" || charIndex >= d.segments[segIndex].text.length)) {
        if (charIndex >= d.segments[segIndex].text.length) {
          segIndex += 1;
          charIndex = 0;
          currentSpan = null;
          currentText = null;
          continue;
        }
        const stageSpan = document.createElement("span");
        stageSpan.className = "dialogue-stage";
        stageSpan.textContent = d.segments[segIndex].text;
        node.insertBefore(stageSpan, caret);
        segIndex += 1;
        charIndex = 0;
        currentSpan = null;
        currentText = null;
      }
      if (segIndex >= d.segments.length) {
        finishTypewriter();
        return;
      }
      if (!currentSpan || !currentSpan.parentNode) {
        currentSpan = document.createElement("span");
        currentSpan.className = "dialogue-speech";
        currentText = document.createTextNode("");
        currentSpan.appendChild(currentText);
        node.insertBefore(currentSpan, caret);
      }
      currentText.appendData(d.segments[segIndex].text.charAt(charIndex));
      charIndex += 1;
      node.appendChild(caret);
    };

    node.appendChild(caret);
    d.timer = setInterval(() => {
      if (!ephemeral.dialogue) { clearInterval(d.timer); return; }
      typeNext();
    }, 18);
    typeNext();
  }

  function finishTypewriter() {
    const d = ephemeral.dialogue;
    if (!d) return;
    if (d.timer) clearInterval(d.timer);
    d.timer = null;
    d.typing = false;
    const node = $("#dialogue-text");
    const segments = d.segments || parseDialogueText(d.fullText || "");
    node.innerHTML = dialogueSegmentsMarkup(segments);
    node.removeAttribute("aria-label");
  }

  function advanceDialogue() {
    const d = ephemeral.dialogue;
    if (!d) return;
    if (d.typing) {
      finishTypewriter();
      return;
    }
    if (d.index < d.lines.length - 1) {
      d.index += 1;
      renderDialogueLine();
      return;
    }
    finishDialogue();
  }

  function finishDialogue() {
    const d = ephemeral.dialogue;
    if (!d || d.completed) return;
    d.completed = true;
    if (d.timer) clearInterval(d.timer);
    const callback = d.onDone;
    ephemeral.dialogue = null;
    if (callback) callback();
  }

  function skipDialogue() {
    finishDialogue();
  }

  function playPrologue() {
    state.phase = "prologue";
    savedGame = state;
    saveState();
    syncAudioForPhase();
    playDialogue(DATA.prologue.dialogue, () => {
      state.phase = "office";
      saveState();
      renderOffice();
      toast("Первое дело ждёт на столе.", "СМЕНА НАЧАЛАСЬ");
    }, { finalLabel: "Начать смену" });
  }

  /* ---------- office ---------- */
  function renderOffice() {
    state.phase = "office";
    const c = currentCase();
    preloadDayAssets(state.day);
    setMusicThemeForScreen("office");
    showScreen("office");
    officeScroll.scrollTop = 0;
    const currentArtDay = officeArtWrap.dataset.day;
    if (!officeArtWrap.innerHTML.trim() || currentArtDay !== String(state.day)) {
      officeArtWrap.innerHTML = ART.officeScene(state.day);
      officeArtWrap.dataset.day = String(state.day);
      initWindowSnow();
      const catImg = officeArtWrap.querySelector("img");
      if (catImg) {
        if (catImg.complete) {
          positionOfficeCat();
          positionWindowSnows();
        } else {
          catImg.addEventListener("load", () => { positionOfficeCat(); positionWindowSnows(); }, { once: true });
        }
      }
    }
    positionOfficeCat();
    const officeSceneEl = $("#office-scene");
    officeSceneEl.classList.remove("office-day-1", "office-day-2", "office-day-3");
    officeSceneEl.classList.add(`office-day-${state.day}`);
    const dayNumber = state.day;
    $("#office-topdate").textContent = `${DATA.dayDates[dayNumber]} · ${c.time}`;
    $("#office-day").textContent = `ДЕНЬ ${dayNumber} / 3`;
    $("#office-dayname").textContent = DATA.dayNames[dayNumber];
    $("#office-case-number").textContent = `ДЕЛО № ${c.number}`;
    $("#office-case-applicant").textContent = c.applicant;
    $("#office-case-title").textContent = c.title;
    $("#office-case-summary").textContent = c.summary;
    $("#office-case-quote").textContent = resolveText(c.speakerLine);
    const docs = c.documents.length;
    $("#open-case-kicker").textContent = `НА СТОЛЕ · ${docs} ${docs === 1 ? "ДОКУМЕНТ" : docs < 5 ? "ДОКУМЕНТА" : "ДОКУМЕНТОВ"}`;
    $("#open-case-label").textContent = `Открыть дело № ${c.number}`;
    $("#office-progress").innerHTML = DATA.cases.map((item, i) => {
      const cls = i < state.caseIndex ? "done" : i === state.caseIndex ? "current" : "";
      return `<span class="progress-step ${cls}" data-step="${i + 1}" aria-hidden="true"></span>`;
    }).join("");
    $("#office-progress").setAttribute("aria-label", `Прогресс стажировки: дело ${state.caseIndex + 1} из 9`);
    const dayCases = DATA.cases.filter((item) => item.day === dayNumber);
    const localIndex = Math.max(0, dayCases.findIndex((item) => item.id === c.id));
    const dockCopy = [
      { kicker: "СМЕНА НАЧАЛАСЬ", message: "Первое дело ждёт на столе." },
      { kicker: "СМЕНА ПРОДОЛЖАЕТСЯ", message: "Следующее дело уже на столе." },
      { kicker: "ПОСЛЕДНЕЕ ДЕЛО СМЕНЫ", message: "Осталось последнее дело." }
    ][localIndex] || { kicker: "СМЕНА ИДЁТ", message: "Дело ждёт на столе." };
    $("#dock-kicker").textContent = dockCopy.kicker;
    $("#dock-message").textContent = dockCopy.message;
    const character = getSpeakerCharacter(c.speaker);
    const visitorMood = typeof c.speakerMood === "function" ? c.speakerMood(state) : c.speakerMood;
    sceneVisitor.dataset.speaker = c.speaker;
    setPortrait(sceneVisitor, c.speaker, visitorMood);
    $("#scene-bubble-name").textContent = character.name;
    $("#scene-bubble-text").textContent = resolveText(c.speakerLine);
    sceneBubble.style.animation = "none";
    void sceneBubble.offsetWidth;
    sceneBubble.style.animation = "";
    app.dataset.phase = "office";
    saveState();
  }

  /* ---------- пасхалка: картина с котом ---------- */
  const CAT_ART = { w: 607, h: 648, x: 0.161, y: 0.105, wFrac: 0.212, hFrac: 0.27 };

  function objectPositionFraction(value, axis) {
    const parts = String(value || "").trim().split(/\s+/);
    const raw = axis === "x" ? parts[0] : (parts[1] || "center");
    if (raw === "left" || raw === "top") return 0;
    if (raw === "right" || raw === "bottom") return 1;
    if (raw === "center") return 0.5;
    const num = parseFloat(raw);
    if (Number.isFinite(num) && raw.endsWith("%")) return num / 100;
    return 0.5;
  }

  function positionOfficeCat() {
    const img = officeArtWrap.querySelector("img");
    const button = officeArtWrap.querySelector("#office-easter-cat");
    if (!img || !button) return;
    const wrapW = officeArtWrap.clientWidth;
    const wrapH = officeArtWrap.clientHeight;
    if (!wrapW || !wrapH) return;
    const boxW = img.clientWidth || wrapW;
    const boxH = img.clientHeight || wrapH;
    const natW = img.naturalWidth || CAT_ART.w;
    const natH = img.naturalHeight || CAT_ART.h;
    const style = getComputedStyle(img);
    const fit = style.objectFit || "fill";
    let artW = boxW;
    let artH = boxH;
    if (fit === "cover") {
      const scale = Math.max(boxW / natW, boxH / natH);
      artW = natW * scale;
      artH = natH * scale;
    } else if (fit === "contain") {
      const scale = Math.min(boxW / natW, boxH / natH);
      artW = natW * scale;
      artH = natH * scale;
    }
    // Как именно CSS обрезает картинку (object-fit + object-position),
    // зависит от размера экрана, поэтому берём позицию из вычисленного стиля.
    const offsetX = (boxW - artW) * objectPositionFraction(style.objectPosition, "x");
    const offsetY = (boxH - artH) * objectPositionFraction(style.objectPosition, "y");
    const baseX = img.offsetLeft + offsetX;
    const baseY = img.offsetTop + offsetY;
    button.style.left = `${baseX + artW * CAT_ART.x}px`;
    button.style.top = `${baseY + artH * CAT_ART.y}px`;
    button.style.width = `${artW * CAT_ART.wFrac}px`;
    button.style.height = `${artH * CAT_ART.hFrac}px`;
  }

  function openCatPainting() {
    AUDIO.sfx("paper");
    openSheet({
      kicker: "ПАСХАЛКА · КАРТИНА НА СТЕНЕ",
      title: "Кот, который конкретно устал от этой работы",
      html: `<div class="cat-note">
        <p>На стене висит картина с белым котом в красном банте. Кот смотрит строго, как проверяющий из архива, и явно не одобряет количество бумаг на столе. Оно и понятно — кому это понравится?</p>
        <figure class="cat-note-photo">
          <img src="assets/cats.webp" width="256" height="256" alt="Рыжий кот в миске оливье и новогодней шапке" loading="lazy" decoding="async">
          <figcaption>Автор в новогоднюю смену · оливье, шапка, вайбовый чил</figcaption>
        </figure>
        <p>Подпись под картиной гласит: «Нехороший день. … даже уебанский». Похоже, художник тоже ставил печати не в настроении.</p>
        <p class="cat-note-author">Немного слов от автора · Этот кот описывает всё моё настроение, пока я правлю баги и пишу для вас сценарий. Если коротко: молодцы, что нашли эту пасхалку и вообще играете в эту игру. Надеюсь, для вас это было или будет таким же увлекательным занятием, как для меня. С Новым годом от кота и от меня. ХО-ХО-ХО! <span class="cat-wink" aria-label="ироничная улыбка"><b>;)</b> ироничная улыбка</span></p>
      </div>`,
      buttons: [{ label: "Опустить голову к столу", primary: true }]
    });
  }

  /* ---------- пасхалки: две картины у камина в финальной комнате ---------- */
  const ROOM_PAINTINGS = {
    1: {
      kicker: "ПАСХАЛКА · КАРТИНА У КАМИНА",
      title: "«С новым годом, пупсик»",
      img: "assets/paintings/1.webp",
      alt: "Картина над камином: человек в новогоднем колпаке",
      caption: "с новым годом пупсик",
      paragraphs: [
        "Большой портрет над камином смотрит на вас с той же строгостью, с какой вы закрывали девятое дело. Праздник праздником, а порядок нужен.",
        "Надпись на картине похожа на тост, который никто не репетировал. В отделе кадров говорят, что автор неизвестен. В бухгалтерии — что автор в отпуске."
      ]
    },
    2: {
      kicker: "ПАСХАЛКА · КАРТИНА У КАМИНА",
      title: "«Дед Мороз и зеленка»",
      img: "assets/paintings/2.webp",
      alt: "Картина у камина: Дед Мороз и зелёный персонаж с бокалом",
      caption: "дед мороз и зеленка",
      paragraphs: [
        "Вторая картина меньше первой, но смотрит так же внимательно. Дед Мороз на ней будто зашёл погреться и остался до конца смены.",
        "Если долго смотреть на огонь в камине, кажется, что картина подмигивает. Мы не проверяли. Но на всякий случай кивните ей в ответ."
      ]
    }
  };

  function openRoomPainting(id) {
    const painting = ROOM_PAINTINGS[id];
    if (!painting) return;
    AUDIO.sfx("paper");
    openSheet({
      kicker: painting.kicker,
      title: painting.title,
      variant: "painting",
      html: `<div class="painting-note">
        <figure class="painting-note-photo">
          <span class="painting-photo-wrap">
            <img src="${painting.img}" alt="${painting.alt}" loading="lazy" decoding="async">
            <span class="painting-photo-garland" aria-hidden="true"></span>
            <span class="painting-photo-bow" aria-hidden="true"></span>
          </span>
          <figcaption>${painting.caption}</figcaption>
        </figure>
        <div class="painting-note-text">
          ${painting.paragraphs.map((text) => `<p>${text}</p>`).join("")}
        </div>
      </div>`,
      buttons: [{ label: "Вернуться к камину", primary: true }]
    });
  }

  /* ---------- case ---------- */
  /* ---------- усталость от сверки ---------- */
  const FATIGUE_NOTES = [
    "Глаза устали. Буквы ещё читаются, но с трудом.",
    "Строки начали плыть. Возьмите перерыв, пока не пропустили мелочь.",
    "Вы перечитали одну и ту же строку дважды. Не пора перевести взгляд?"
  ];
  const WRONG_AUDIT = [
    "Не то. Посмотрите ещё раз: одна бумага не дружит с другой.",
    "Мимо. Читайте графы, а не подписи.",
    "Не сходится. Сверьте числа, даты и то, что между строк."
  ];

  const FATIGUE_LABELS = ["Глаза устали", "Пелена перед глазами", "Строки плывут"];
  const FATIGUE_MAX = 16;
  // Усталость копится за всю смену (день), а не за одно дело, и сбрасывается на перерыве.
  // Порог мягкий: к концу дня глаза устают, но не расплываются после пары документов.
  const FATIGUE_STEPS = [6, 10, 13];

  function ensureFatigueDay() {
    if (state.fatigueDay !== state.day) {
      state.fatigueDay = state.day;
      state.fatigue = 0;
    }
    if (!Number.isFinite(Number(state.fatigue))) state.fatigue = 0;
  }

  function fatigueLevel() {
    const f = Number(state.fatigue) || 0;
    if (f >= FATIGUE_STEPS[2]) return 3;
    if (f >= FATIGUE_STEPS[1]) return 2;
    if (f >= FATIGUE_STEPS[0]) return 1;
    return 0;
  }

  function fatigueBlur() {
    const f = Number(state.fatigue) || 0;
    if (f < FATIGUE_STEPS[0]) return 0;
    return Math.min(1.4, 0.28 + (f - FATIGUE_STEPS[0]) * 0.12);
  }

  function applyFatigueUI() {
    ensureFatigueDay();
    const level = fatigueLevel();
    const blur = fatigueBlur();
    const layers = [screenCase, documentLayer, compareLayer];
    layers.forEach((layer) => {
      if (!layer) return;
      layer.classList.toggle("has-fatigue", level > 0);
      layer.classList.toggle("fatigue-1", level === 1);
      layer.classList.toggle("fatigue-2", level === 2);
      layer.classList.toggle("fatigue-3", level === 3);
    });
    if (documentLayer) documentLayer.style.setProperty("--fatigue-blur", `${blur}px`);
    if (compareLayer) compareLayer.style.setProperty("--fatigue-blur", `${blur}px`);
    $$("[data-fatigue-badge]").forEach((badge) => {
      badge.hidden = level === 0;
      const label = badge.querySelector("[data-fatigue-label]");
      if (label) label.textContent = FATIGUE_LABELS[level - 1] || FATIGUE_LABELS[0];
      badge.dataset.level = String(level);
    });
    ["#btn-case-rest", "#btn-doc-rest", "#btn-compare-rest"].forEach((selector) => {
      const rest = $(selector);
      if (rest) rest.hidden = level === 0;
    });
  }

  function resetFatigue(silent) {
    ensureFatigueDay();
    state.fatigue = 0;
    state.fatigueDay = state.day;
    saveState();
    applyFatigueUI();
    if (!silent) toast("Вы отводите взгляд от бумаг. Секунда тишины — и буквы снова на месте. До конца смены усталость начнёт копиться заново.", "ПЕРЕРЫВ");
  }

  function addFatigue(points, silent) {
    ensureFatigueDay();
    const before = Number(state.fatigue) || 0;
    state.fatigue = clamp(before + points, 0, FATIGUE_MAX);
    saveState();
    applyFatigueUI();
    if (silent || points <= 0) return;
    if (before < FATIGUE_STEPS[0] && state.fatigue >= FATIGUE_STEPS[0]) toast(FATIGUE_NOTES[0], "ГЛАЗА УСТАЛИ");
    else if (before < FATIGUE_STEPS[1] && state.fatigue >= FATIGUE_STEPS[1]) toast(FATIGUE_NOTES[1], "ПЕЛЕНА ПЕРЕД ГЛАЗАМИ");
    else if (before < FATIGUE_STEPS[2] && state.fatigue >= FATIGUE_STEPS[2]) toast(FATIGUE_NOTES[2], "СТРОКИ ПЛЫВУТ");
  }

  /* ---------- перерыв: окно ---------- */
  function initBreakSnow() {
    const holder = $("#bw-snow");
    if (!holder || holder.childElementCount) return;
    for (let i = 0; i < 34; i++) {
      const flake = document.createElement("i");
      flake.style.left = `${(i * 37 + (i % 5) * 7) % 100}%`;
      flake.style.setProperty("--s", `${(1.6 + (i % 4) * 0.9).toFixed(1)}px`);
      flake.style.setProperty("--dur", `${(5 + (i % 6) * 1.5).toFixed(1)}s`);
      flake.style.setProperty("--delay", `${(-(i * 0.8) % 11).toFixed(1)}s`);
      flake.style.setProperty("--drift", `${((i % 5) - 2) * 14}px`);
      holder.appendChild(flake);
    }
  }

  function resetBreakStage() {
    const win = $("#break-window");
    if (win) {
      win.hidden = true;
      win.classList.remove("is-playing", "is-flying", "is-ready");
    }
    const note = $("#break-transition-note");
    if (note) {
      note.hidden = true;
      note.classList.remove("is-visible");
    }
    const dialogue = $("#break-window-dialogue");
    if (dialogue) {
      dialogue.hidden = true;
      dialogue.textContent = "";
    }
  }

  function openBreak() {
    if (!breakLayer) return;
    clearBreakTimers();
    if (toastRegion) toastRegion.innerHTML = "";
    resetBreakStage();
    breakLayer.hidden = false;
    breakLayer.classList.remove("is-open");
    void breakLayer.offsetWidth;
    breakLayer.classList.add("is-open");
    const note = $("#break-transition-note");
    if (prefersReduced()) {
      if (note) note.hidden = true;
      startWindowBreak();
      return;
    }
    // Сначала пауза с текстом: его нужно успеть прочитать до перехода к окну.
    ephemeral.breakMode = "transition";
    if (note) {
      note.hidden = false;
      requestAnimationFrame(() => note.classList.add("is-visible"));
    }
    breakTimeout(() => {
      if (!breakLayer || breakLayer.hidden) return;
      if (note) note.classList.remove("is-visible");
      startWindowBreak();
      breakTimeout(() => {
        if (note && breakLayer && !breakLayer.hidden) note.hidden = true;
      }, 900);
    }, 3300);
  }

  function closeBreak() {
    if (!breakLayer || breakLayer.hidden) return;
    clearBreakTimers();
    ephemeral.breakMode = "menu";
    breakLayer.classList.remove("is-open");
    breakLayer.hidden = true;
    resetBreakStage();
  }

  function finishBreak() {
    closeBreak();
    resetFatigue();
  }

  function restEyes() {
    openBreak();
  }

  function startWindowBreak() {
    ephemeral.breakMode = "window";
    const win = $("#break-window");
    if (!win) return;
    initBreakSnow();
    win.hidden = false;
    win.classList.remove("is-ready", "is-flying");
    void win.offsetWidth;
    win.classList.add("is-playing");
    AUDIO.sfx("page");
    if (prefersReduced()) {
      win.classList.add("is-ready");
      return;
    }
    // Звук «хо-хо-хо» и силуэт Деда Мороза, пролетающий за окном.
    breakTimeout(() => {
      if (ephemeral.breakMode !== "window" || win.hidden) return;
      win.classList.add("is-flying");
      AUDIO.sfx("hoHoHo");
      const dialogue = $("#break-window-dialogue");
      if (dialogue) {
        dialogue.hidden = false;
        dialogue.textContent = "— Это ещё что такое?.. — Вы прищуриваетесь. Кто-то в санях только что пролетел прямо перед окном. Настоящий Дед Мороз? Вот так, среди ночи?";
      }
    }, 1900);
    breakTimeout(() => {
      if (ephemeral.breakMode !== "window" || win.hidden) return;
      win.classList.add("is-ready");
    }, 6600);
  }

  function openCase() {
    state.phase = "case";
    saveState();
    showScreen("case");
    caseScroll.scrollTop = 0;
    ensureFatigueDay();
    applyFatigueUI();
    renderCase();
    AUDIO.sfx("paper");
  }

  function allDocumentsStudied(c) {
    const studied = state.studied[c.id] || [];
    return c.documents.every((doc) => studied.includes(doc.id));
  }

  function optionAvailable(option) {
    if (typeof option.showIf === "function" && !option.showIf(state)) return false;
    if (option.requiresFlag && !state.flags[option.requiresFlag]) return false;
    return true;
  }

  function renderCase(options = {}) {
    const c = currentCase();
    const studied = state.studied[c.id] || [];
    const inspected = state.inspected[c.id];
    const allStudied = allDocumentsStudied(c);
    $("#case-topbar-id").textContent = `ДЕЛО № ${c.number}`;
    $("#case-topbar-title").textContent = c.title;
    $("#case-topbar-day").textContent = `ДЕНЬ ${state.day}`;
    const docsMarkup = c.documents.map((doc, index) => {
      const isRead = studied.includes(doc.id);
      return `<button class="doc-card${isRead ? " is-read" : ""}" type="button" data-open-doc="${doc.id}">
        <span class="doc-index"><span>ДОК</span>${String(index + 1).padStart(2, "0")}</span>
        <span class="doc-card-copy">
          <span class="doc-card-kind">${escapeHTML(doc.kind)}</span>
          <span class="doc-card-title">${escapeHTML(doc.title)}</span>
          <span class="doc-card-number">№ ${escapeHTML(doc.number)} · ${escapeHTML(doc.date)}</span>
        </span>
        <span class="doc-card-arrow" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12h14M14 7l5 5-5 5"/></svg></span>
      </button>`;
    }).join("");
    const optionsMarkup = c.options.filter(optionAvailable).map((option, index) => `<button class="option-card" type="button" data-option-id="${option.id}" data-index="${index + 1}" ${allStudied ? "" : 'aria-disabled="true" disabled'}>
      <span class="option-label">${escapeHTML(option.label)}</span>
      <span class="option-hint">${escapeHTML(option.hint)}</span>
    </button>`).join("");
    const inspectMarkup = inspected
      ? `<div class="inspect-slip is-revealed">
          <span class="mono">ПРИМЕЧАНИЕ НА ПОЛЯХ</span>
          <p>${escapeHTML(c.inspect.text)}</p>
        </div>`
      : `<div class="inspect-slip">
          <span class="mono">ЕСТЬ ЕЩЁ ОДНА ДЕТАЛЬ</span>
          <p>Можно более внимательно осмотреть документ на предмет пометок или других скрытых вещей.</p>
          <button class="inspect-action" type="button" data-inspect="${c.id}">
            <svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>
            ${escapeHTML(c.inspect.label)}
          </button>
        </div>`;
    const auditDone = !!(c.audit && state.flags[c.audit.flag]);
    const auditMarkup = c.audit
      ? auditDone
        ? `<div class="inspect-slip is-revealed">
            <span class="mono">СВЕРКА ПРОВЕДЕНА</span>
            <p>${escapeHTML(c.audit.success)}</p>
          </div>`
        : `<div class="inspect-slip">
            <span class="mono">СВЕРКА ДОКУМЕНТОВ</span>
            <p>В деле есть бумага, которая не дружит с остальными. Может, поискать, где именно?</p>
            <button class="inspect-action" type="button" data-audit="${c.id}">
              <svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>
              ${escapeHTML(c.audit.label)}
            </button>
          </div>`
      : "";
    const asked = state.interview[c.id] || [];
    const interviewMarkup = c.interview && c.interview.questions && c.interview.questions.length
      ? `<div class="inspect-slip interview-slip">
          <span class="mono">${escapeHTML(c.interview.label || "СПРОСИТЬ У ПОСЕТИТЕЛЯ")}</span>
          <p>${escapeHTML(c.interview.note || "")}</p>
          <div class="ask-chips">${c.interview.questions.map((question) => `<button class="ask-chip${asked.includes(question.id) ? " is-asked" : ""}" type="button" data-ask="${escapeHTML(question.id)}">${escapeHTML(question.q)}</button>`).join("")}</div>
        </div>`
      : "";
    const lockedNote = allStudied ? "" : `<div class="options-locked-note" id="options-locked-note">
      <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 10v6M12 7.2v.2"/></svg>
      <span>Прежде чем ставить печать, откройте все бумаги. Хотя бы для вида, что вы работаете.</span>
    </div>`;
    caseScroll.innerHTML = `
      <header class="case-brief">
        <div class="case-brief-label"><span class="mono">ДЕЛО ${c.number} · ${escapeHTML(c.place)}</span></div>
        <h1>${escapeHTML(c.title)}</h1>
        <p class="case-brief-summary">${escapeHTML(c.summary)}</p>
        <div class="case-applicant-row">
          <span>Заявитель <strong>${escapeHTML(c.applicant)}</strong></span>
          <span class="dot-sep"></span>
          <span>${escapeHTML(c.time)}</span>
          <span class="dot-sep"></span>
          <span>${escapeHTML(c.weather)}</span>
        </div>
      </header>
      <section>
        <div class="case-section-head"><span class="mono">ДОКУМЕНТЫ · ${c.documents.length}</span><span>нажмите, чтобы раскрыть</span></div>
        <div class="docs-stack">${docsMarkup}</div>
        ${inspectMarkup}
        ${auditMarkup}
        ${interviewMarkup}
      </section>
      <section class="decision-section">
        <div class="case-section-head"><span class="mono">РЕШЕНИЕ · ПЕЧАТЬ</span><span>${allStudied ? "можно ставить печать" : "нужно изучить детали"}</span></div>
        <h2 class="decision-question">${escapeHTML(c.question)}</h2>
        <div class="options-stack">${optionsMarkup}</div>
        ${lockedNote}
        <p class="case-fineprint">Решение вступит в силу сразу после печати. Отменить его будет нельзя — только начать заново или надеяться на чудо.</p>
      </section>`;
    updateCaseStudyUI();
    const y = options.scrollTop == null ? caseScroll.scrollTop : options.scrollTop;
    caseScroll.scrollTop = y;
    AUDIO.setScene("office");
  }

  function updateCaseStudyUI() {
    const c = currentCase();
    const studied = state.studied[c.id] || [];
    const allStudied = allDocumentsStudied(c);
    $$("[data-open-doc]", caseScroll).forEach((button) => {
      button.classList.toggle("is-read", studied.includes(button.dataset.openDoc));
    });
    $("#case-study-status").textContent = `Изучено ${studied.length} из ${c.documents.length}`;
    $("#case-study-dots").innerHTML = c.documents.map((doc) => `<i class="${studied.includes(doc.id) ? "done" : ""}"></i>`).join("");
    $("#btn-case-compare").hidden = c.documents.length < 2;
    $$("[data-option-id]", caseScroll).forEach((button) => {
      button.disabled = !allStudied;
      button.setAttribute("aria-disabled", String(!allStudied));
    });
    const note = $("#options-locked-note");
    if (allStudied && note) note.remove();
  }

  function openDocument(docId) {
    const c = currentCase();
    const doc = c.documents.find((item) => item.id === docId);
    if (!doc) return;
    const studied = state.studied[c.id] || (state.studied[c.id] = []);
    const isFirstRead = !studied.includes(docId);
    if (isFirstRead) {
      studied.push(docId);
      saveState();
    }
    ephemeral.activeDocument = docId;
    // Перечитывание уже изученного листа тоже утомляет глаза.
    addFatigue(1);
    renderDocument(doc);
    showLayer(documentLayer);
    updateCaseStudyUI();
    AUDIO.sfx("paper");
  }

  function documentFieldsMarkup(fields) {
    return `<dl class="document-fields">${(fields || []).map(([key, value]) => `<div class="document-field"><dt>${escapeHTML(key)}</dt><dd>${escapeHTML(replaceTokens(String(value)))}</dd></div>`).join("")}</dl>`;
  }

  function documentBodyMarkup(doc) {
    return `<div class="document-body">${(doc.body || []).map((p) => `<p>${replaceTokens(p)}</p>`).join("")}</div>`;
  }

  function documentIllustrationMarkup(doc) {
    if (!doc.illustration) return "";
    return `<figure class="document-illustration">
      <img src="${escapeHTML(doc.illustration.src)}" alt="${escapeHTML(doc.illustration.alt || "")}" draggable="false" decoding="async">
      ${doc.illustration.caption ? `<figcaption>${escapeHTML(doc.illustration.caption)}</figcaption>` : ""}
    </figure>`;
  }

  function renderDocument(doc) {
    const zoomed = !!state.settings.documentZoom;
    $("#document-viewer-title").textContent = `${doc.kind} · № ${doc.number}`;
    $("#btn-zoom-document").textContent = zoomed ? "Меньше" : "Крупнее";
    documentStage.innerHTML = `<article class="document-paper${zoomed ? " is-zoomed" : ""}" id="active-document-paper">
      <header class="document-head">
        <div class="document-org">Управление по делам<br>наступающего года<br><span style="opacity:.65">отдел переноса незавершённого</span></div>
        <div class="document-no">№ ${escapeHTML(doc.number)}<br>${escapeHTML(doc.date)}</div>
      </header>
      <div class="document-kind">${escapeHTML(doc.kind)}</div>
      <h1 class="document-title">${escapeHTML(doc.title)}</h1>
      ${documentFieldsMarkup(doc.fields)}
      ${documentBodyMarkup(doc)}
      ${documentIllustrationMarkup(doc)}
      ${doc.note ? `<div class="document-note">${escapeHTML(replaceTokens(doc.note))}</div>` : ""}
      <div class="document-sign-row">
        <div class="document-sign"><span>Подпись</span><b>${ART.signature(doc.signature) || escapeHTML(doc.signature || "—")}</b></div>
        <div class="document-stamp">${escapeHTML(doc.stamp || "ПРИНЯТО")}</div>
      </div>
    </article>
    <p class="document-close-hint">лист изучен · закройте, чтобы вернуться к делу</p>`;
    documentStage.scrollTop = 0;
  }

  function closeDocument() {
    hideLayer(documentLayer);
    ephemeral.activeDocument = null;
  }

  function openCompare() {
    const c = currentCase();
    compareStage.innerHTML = `<div class="compare-scan" aria-hidden="true"></div>` + c.documents.map((doc, index) => `<div class="compare-label">ДОКУМЕНТ ${String(index + 1).padStart(2, "0")} · ${escapeHTML(doc.kind)}</div>
      <article class="document-paper">
        <header class="document-head"><div class="document-org">${escapeHTML(doc.kind)}</div><div class="document-no">№ ${escapeHTML(doc.number)}</div></header>
        <h1 class="document-title">${escapeHTML(doc.title)}</h1>
        ${documentFieldsMarkup(doc.fields)}
        ${documentBodyMarkup(doc)}
        ${documentIllustrationMarkup(doc)}
      </article>`).join("");
    compareStage.scrollTop = 0;
    showLayer(compareLayer);
    // Сверка утомляет один раз за дело, а не при каждом открытии.
    if (!ephemeral.compared[c.id]) {
      ephemeral.compared[c.id] = true;
      addFatigue(1);
    }
    if (ephemeral.compareTimer) clearTimeout(ephemeral.compareTimer);
    compareLayer.classList.remove("is-scanning");
    void compareLayer.offsetWidth;
    if (!prefersReduced()) {
      compareLayer.classList.add("is-scanning");
      ephemeral.compareTimer = setTimeout(() => {
        ephemeral.compareTimer = null;
        compareLayer.classList.remove("is-scanning");
      }, 1500);
    }
    AUDIO.sfx("page");
  }

  function askWitness(caseId, questionId) {
    const c = DATA.cases.find((item) => item.id === caseId) || currentCase();
    if (!c.interview) return;
    const question = c.interview.questions.find((item) => item.id === questionId);
    if (!question) return;
    const asked = state.interview[c.id] || (state.interview[c.id] = []);
    if (!asked.includes(questionId)) {
      asked.push(questionId);
      saveState();
    }
    const speaker = DATA.characters[question.speaker || c.speaker] || DATA.characters[c.speaker] || DATA.characters.varga;
    const y = caseScroll.scrollTop;
    renderCase({ scrollTop: y });
    openSheet({
      kicker: `УТОЧНЕНИЕ · ДЕЛО ${c.number}`,
      title: question.q,
      html: `<div class="ask-answer">
        <span class="ask-answer-name">${escapeHTML(speaker.name)} · ${escapeHTML(speaker.role || "")}</span>
        <p>${escapeHTML(question.a)}</p>
      </div>`,
      buttons: [{ label: "Понятно", primary: true }]
    });
  }

  function closeCompare() {
    if (ephemeral.compareTimer) {
      clearTimeout(ephemeral.compareTimer);
      ephemeral.compareTimer = null;
    }
    compareLayer.classList.remove("is-scanning");
    hideLayer(compareLayer);
  }

  function inspectCase(caseId) {
    if (state.inspected[caseId]) return;
    const c = currentCase();
    state.inspected[caseId] = true;
    Object.entries(c.inspect.effects || {}).forEach(([key, value]) => {
      state.scores[key] = (state.scores[key] || 0) + value;
    });
    if (c.inspect.flag) state.flags[c.inspect.flag] = true;
    saveState();
    const y = caseScroll.scrollTop;
    addFatigue(1);
    renderCase({ scrollTop: y });
    AUDIO.sfx("pencil");
    flash();
  }

  function openAudit(caseId) {
    const c = DATA.cases.find((item) => item.id === caseId) || currentCase();
    if (!c.audit) return;
    const auditOptions = c.audit.options.slice();
    for (let i = auditOptions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [auditOptions[i], auditOptions[j]] = [auditOptions[j], auditOptions[i]];
    }
    if (auditOptions.length > 1 && auditOptions[0].id === c.audit.correct) {
      const j = 1 + Math.floor(Math.random() * (auditOptions.length - 1));
      [auditOptions[0], auditOptions[j]] = [auditOptions[j], auditOptions[0]];
    }
    if (state.flags[c.audit.flag]) {
      openSheet({
        kicker: "СВЕРКА ПРОВЕДЕНА",
        title: c.audit.question,
        html: `<p>${escapeHTML(c.audit.success)}</p>`,
        buttons: [{ label: "Вернуться к делу", primary: true }]
      });
      return;
    }
        openSheet({
      kicker: `СВЕРКА · ДЕЛО ${c.number}`,
      title: c.audit.question,
      html: `<p>Выберите то, что подтверждается документами.</p>`,
      mode: "options",
      buttons: auditOptions.map((option) => ({
        label: option.text,
        close: false,
        action: () => answerAudit(c.id, option.id)
      }))
    });
  }

  function answerAudit(caseId, optionId) {
    const c = DATA.cases.find((item) => item.id === caseId);
    if (!c || !c.audit) return;
    if (c.audit.correct !== optionId) {
      addFatigue(2);
      toast(WRONG_AUDIT[Math.floor(Math.random() * WRONG_AUDIT.length)], "Упс, мимо");
      return;
    }
    Object.entries(c.audit.effects || {}).forEach(([key, value]) => {
      state.scores[key] = (state.scores[key] || 0) + value;
    });
    if (c.audit.flag) state.flags[c.audit.flag] = true;
    saveState();
    if (currentCase().id === c.id) {
      renderCase({ scrollTop: caseScroll.scrollTop });
    }
    AUDIO.sfx("success");
    flash();
    openSheet({
      kicker: "СВЕРКА ПРОЙДЕНА",
      title: "Найдено несоответствие",
      html: `<div class="audit-found">
        <span class="audit-found-stamp" aria-hidden="true">СХОДИТСЯ</span>
        <p>${escapeHTML(c.audit.success)}</p>
      </div>`,
      buttons: [{ label: "Вернуться к делу", primary: true }]
    });
  }

  function confirmCaseOption(optionId) {
    const c = currentCase();
    if (!allDocumentsStudied(c)) {
      toast("Сначала откройте все документы дела.", "ПЕЧАТЬ НЕ ПОСТАВЛЕНА");
      return;
    }
    if (state.decisions[c.id]) return;
    const option = c.options.find((item) => item.id === optionId);
    if (!option || !optionAvailable(option)) return;
    openSheet({
      kicker: `ДЕЛО ${c.number} · ПРОЕКТ РЕШЕНИЯ`,
      title: option.label,
      variant: "project",
      html: `<p class="project-hint">${escapeHTML(option.hint)}</p>
        <div class="stamp-preview" aria-hidden="true">
          <span class="stamp-preview-seal">
            <span class="stamp-preview-text">${escapeHTML(option.stamp)}</span>
            <small>31 · XII · 2026</small>
          </span>
        </div>
        <p class="settings-note">После печати решение останется в журнале. Отменить его будет нельзя.</p>`,
      buttons: [
        { label: "Поставить печать", primary: true, action: () => commitDecision(option) },
        { label: "Вернуться к документам" }
      ]
    });
  }

  function commitDecision(option) {
    const c = currentCase();
    if (state.decisions[c.id]) return;
    state.decisions[c.id] = option.id;
    Object.entries(option.effects || {}).forEach(([key, value]) => {
      state.scores[key] = (state.scores[key] || 0) + value;
    });
    Object.entries(option.relationship || {}).forEach(([key, value]) => {
      state.relationships[key] = (state.relationships[key] || 0) + value;
    });
    (option.flags || []).forEach((flag) => { state.flags[flag] = true; });
    if (option.finalChoice) state.flags.finalChoice = option.finalChoice;
    state.journal.push({
      day: state.day,
      caseId: c.id,
      caseNumber: c.number,
      caseTitle: c.title,
      optionId: option.id,
      stamp: option.stamp,
      label: option.label,
      journal: option.journal,
      at: new Date().toISOString()
    });
    state.lastResult = { caseId: c.id, optionId: option.id };
    state.phase = "result";
    savedGame = state;
    saveState();
    closeSheet();
    AUDIO.sfx("stamp");
    flash();
    screenCase.style.pointerEvents = "none";
    setTimeout(() => { screenCase.style.pointerEvents = ""; }, 650);
    renderResult();
  }

  function findResult() {
    if (!state.lastResult) return null;
    const c = DATA.cases.find((item) => item.id === state.lastResult.caseId);
    if (!c) return null;
    const option = c.options.find((item) => item.id === state.lastResult.optionId);
    if (!option) return null;
    return { c, option };
  }

  function resolveAftermath(source) {
    if (typeof source === "function") return source(state) || [];
    return Array.isArray(source) ? source : [];
  }

  function optionAftermath(option) {
    return resolveAftermath(DATA.aftermaths && DATA.aftermaths[option.id]);
  }

  function startAftermath(lines) {
    if (!Array.isArray(lines) || !lines.length) return;
    if (ephemeral.aftermathTimer) clearTimeout(ephemeral.aftermathTimer);
    const delay = prefersReduced() ? 260 : 1150;
    ephemeral.aftermathTimer = setTimeout(() => {
      ephemeral.aftermathTimer = null;
      if (state.phase !== "result") return;
      playDialogue(lines, continueAfterResult, {
        finalLabel: "Продолжить смену",
        aftermath: true,
        kicker: "УПРАВЛЕНИЕ · ПОСЛЕ РЕШЕНИЯ"
      });
    }, delay);
  }

  function renderResult() {
    const found = findResult();
    if (!found) {
      state.phase = "office";
      saveState();
      renderOffice();
      return;
    }
    const { c, option } = found;
    setMusicThemeForScreen("office");
    showScreen("result");
    $("#result-case-id").textContent = `ДЕЛО № ${c.number} · ${DATA.dayDates[c.day]}`;
    const stamp = $("#result-stamp");
    stamp.textContent = option.stamp;
    stamp.classList.toggle("long-stamp", option.stamp.length > 15);
    stamp.style.animation = "none";
    void stamp.offsetWidth;
    stamp.style.animation = "";
    $("#result-title").textContent = option.label;
    $("#result-journal").textContent = option.journal;
    $("#result-time").textContent = `РЕГИСТРАТОР · ДЕЛО ${c.number} · ${DATA.dayDates[c.day]}`;
    const last = isLastCaseOfDay();
    const followupPending = !!(c.followup && !(state.followups && state.followups[c.id]));
    $("#result-continue-label").textContent = last
      ? (state.day === 3 ? (followupPending ? "Заполнить вторую графу" : "Закончить стажировку") : "Закончить смену")
      : "Продолжить смену";
    const aftermath = optionAftermath(option);
    const waitNote = $("#result-wait");
    const continueBtn = $("#btn-result-continue");
    if (aftermath.length) {
      if (waitNote) waitNote.hidden = false;
      if (continueBtn) continueBtn.hidden = true;
    } else {
      if (waitNote) waitNote.hidden = true;
      if (continueBtn) continueBtn.hidden = false;
    }
    const paper = $("#screen-result .result-paper");
    if (paper) paper.scrollTop = 0;
    state.phase = "result";
    saveState();
    if (aftermath.length) startAftermath(aftermath);
  }

  function continueAfterResult() {
    if (state.phase !== "result") return;
    AUDIO.sfx("paper");
    if (isLastCaseOfDay()) {
      const c = currentCase();
      if (c.followup && !state.followups[c.id]) {
        openFollowup(c);
        return;
      }
      renderDayEnd();
      return;
    }
    state.caseIndex += 1;
    state.lastResult = null;
    state.phase = "office";
    saveState();
    renderOffice();
  }

  function openFollowup(c) {
    openSheet({
      kicker: c.followup.kicker || "ГРАФА 2",
      title: c.followup.question,
      html: `<p>Это вторая графа бланка. Она заполняется по желанию и не отменяет первую.</p>`,
      mode: "options",
      buttons: c.followup.options.map((option) => ({
        label: option.label,
        hint: option.hint,
        action: () => chooseFollowup(c, option)
      }))
    });
  }

  function chooseFollowup(c, option) {
    state.followups[c.id] = option.id;
    (option.flags || []).forEach((flag) => { state.flags[flag] = true; });
    state.journal.push({
      day: state.day,
      caseId: c.id,
      caseNumber: c.number,
      caseTitle: c.title,
      optionId: option.id,
      stamp: option.stamp,
      label: option.label,
      journal: option.journal,
      at: new Date().toISOString()
    });
    AUDIO.sfx("stamp");
    flash();
    toast(option.journal, option.stamp);
    saveState();
    const lines = resolveAftermath(option.aftermath || (DATA.aftermaths && DATA.aftermaths[option.id]));
    if (lines.length) {
      playDialogue(lines, renderDayEnd, {
        finalLabel: "Продолжить смену",
        aftermath: true,
        kicker: "УПРАВЛЕНИЕ · ПОСЛЕ РЕШЕНИЯ"
      });
    } else {
      renderDayEnd();
    }
  }

  /* ---------- day end ---------- */
  function renderDayEnd() {
    state.phase = "dayend";
    saveState();
    const lines = typeof DATA.dayEnd[state.day] === "function" ? DATA.dayEnd[state.day](state) : DATA.dayEnd[state.day];
    setMusicThemeForScreen("dialogue");
    playDialogue(lines, finishDayEnd, {
      finalLabel: state.day === 3 ? "Выйти в коридор" : "Закончить смену"
    });
  }

  function finishDayEnd() {
    if (state.day < 3) {
      state.day += 1;
      state.caseIndex += 1;
      state.phase = "office";
      state.lastResult = null;
      // Новая смена — глаза отдыхают, счётчик усталости начинается заново.
      state.fatigue = 0;
      state.fatigueDay = state.day;
      preloadDayAssets(state.day);
      saveState();
      showDayTransition(state.day, () => {
        renderOffice();
        const lines = DATA.dayOpenings[state.day](state);
        playDialogue(lines, () => {
          state.phase = "office";
          saveState();
          renderOffice();
        }, { finalLabel: "К делам" });
      });
    } else {
      state.phase = "finale";
      state.finale.started = true;
      saveState();
      showFinaleTransition();
    }
  }

  /* ---------- day transition ---------- */
  function showDayTransition(nextDay, onDone) {
    clearTransitionTimers();
    transitionLayer.classList.remove("is-finale", "is-leaving", "is-ready", "is-walking", "is-blackout");
    transitionLayer.hidden = false;
    app.dataset.tod = "night";
    const currentDay = nextDay - 1;
    const pad = $("#calendar-pad");
    const sheet = $("#calendar-sheet");
    const padWrap = $("#calendar-pad-wrap");
    // День 1 — это листок «29», день 2 — «30», день 3 — «31».
    const calNum = (day) => 28 + day;
    const setPad = (day) => { if (pad) pad.src = `assets/calendar/${calNum(day)}.webp`; };
    const setSheet = (day) => { if (sheet) sheet.src = `assets/calendar/sheet-${calNum(day)}.webp`; };
    setPad(currentDay);
    setSheet(currentDay);
    if (padWrap) padWrap.classList.remove("is-tearing", "is-swapped");
    if (pad) { pad.style.animation = "none"; void pad.offsetWidth; pad.style.animation = ""; }
    // Листок появляется только в момент отрывания; на календаре видна сама страница.
    if (sheet) sheet.style.display = "none";
    $("#transition-kicker").textContent = "СМЕНА ЗАКОНЧЕНА";
    $("#transition-title").textContent = nextDay === 2 ? "День второй" : "День третий";
    $("#transition-subtitle").textContent = DATA.dayNames[nextDay];
    const continueBtn = $("#btn-transition-continue");
    continueBtn.disabled = false;
    $("#btn-transition-continue .btn-main-label").textContent = "Начать смену";
    if (prefersReduced()) {
      setPad(nextDay);
      if (sheet) sheet.style.display = "none";
      transitionLayer.classList.add("is-ready");
    } else {
      AUDIO.sfx("page");
      transitionTimeout(() => {
        if (transitionLayer.hidden || transitionLayer.classList.contains("is-finale")) return;
        if (sheet) {
          setSheet(currentDay);
          sheet.style.display = "";
          sheet.style.animation = "none";
          void sheet.offsetWidth;
          sheet.style.animation = "";
        }
        if (padWrap) padWrap.classList.add("is-tearing");
        AUDIO.sfx("calendar");
      }, 620);
      transitionTimeout(() => {
        if (transitionLayer.hidden || transitionLayer.classList.contains("is-finale")) return;
        setPad(nextDay);
        if (sheet) sheet.style.display = "none";
        if (padWrap) {
          padWrap.classList.remove("is-tearing");
          padWrap.classList.add("is-swapped");
        }
      }, 1680);
      transitionTimeout(() => {
        if (!transitionLayer.hidden && !transitionLayer.classList.contains("is-finale")) transitionLayer.classList.add("is-ready");
      }, 1980);
    }
    let leaving = false;
    const finish = () => {
      if (leaving) return;
      leaving = true;
      clearTransitionTimers();
      const done = () => {
        transitionLayer.hidden = true;
        transitionLayer.classList.remove("is-leaving", "is-ready");
        if (typeof onDone === "function") onDone();
      };
      if (prefersReduced()) { done(); return; }
      transitionLayer.classList.add("is-leaving");
      setTimeout(done, 460);
    };
    continueBtn.onclick = finish;
  }

  function showFinaleTransition() {
    preloadDayAssets(3);
    app.dataset.tod = "night";
    clearTransitionTimers();
    transitionLayer.hidden = false;
    transitionLayer.classList.remove("is-leaving", "is-ready", "is-walking", "is-blackout");
    transitionLayer.classList.add("is-finale");
    $("#transition-kicker").textContent = "КОНЕЦ СМЕНЫ";
    $("#transition-title").textContent = "Дверь в конце коридора";
    const lines = DATA.finaleIntro || ["Смена закончилась. В конце коридора горит дверь."];
    $("#transition-subtitle").innerHTML = lines.map((line, i) => `<span class="finale-intro-line" style="--i:${i}">${escapeHTML(line)}</span>`).join("");
    const finaleInner = transitionLayer.querySelector(".transition-inner");
    if (finaleInner) finaleInner.style.setProperty("--intro-count", String(lines.length));
    const continueBtn = $("#btn-transition-continue");
    continueBtn.disabled = false;
    $("#btn-transition-continue .btn-main-label").textContent = "Войти";
    if (prefersReduced()) {
      transitionLayer.classList.add("is-ready");
    } else {
      transitionTimeout(() => {
        if (!transitionLayer.hidden && transitionLayer.classList.contains("is-finale") && !transitionLayer.classList.contains("is-leaving")) transitionLayer.classList.add("is-ready");
      }, 420);
    }
    const finish = () => {
      if (transitionLayer.classList.contains("is-leaving") || transitionLayer.classList.contains("is-walking")) return;
      clearTransitionTimers();
      if (prefersReduced()) {
        enterFinale();
        transitionLayer.hidden = true;
        transitionLayer.classList.remove("is-finale", "is-leaving", "is-ready", "is-walking", "is-blackout");
        return;
      }
      continueBtn.disabled = true;
      transitionLayer.classList.add("is-walking");
      AUDIO.sfx("stepsCorridor");
      transitionTimeout(() => {
        transitionLayer.classList.add("is-blackout");
        AUDIO.sfx("doorOpen");
      }, 2750);
      transitionTimeout(() => {
        enterFinale();
        transitionLayer.classList.add("is-leaving");
        transitionTimeout(() => {
          transitionLayer.hidden = true;
          transitionLayer.classList.remove("is-finale", "is-leaving", "is-ready", "is-walking", "is-blackout");
          continueBtn.disabled = false;
        }, 700);
      }, 3250);
    };
    continueBtn.onclick = finish;
  }

  function enterFinale() {
    state.phase = "finale";
    state.finale.started = true;
    savedGame = state;
    saveState();
    renderFinale();
  }

  /* ---------- finale ---------- */
  function renderFinale() {
    state.phase = "finale";
    showScreen("finale");
    if (!roomArtWrap.innerHTML.trim()) roomArtWrap.innerHTML = ART.roomScene();
    screenFinale.classList.toggle("letter-taken", !!state.finale.letterOpened);
    const letterButton = $("#btn-letter");
    letterButton.disabled = false;
    letterButton.querySelector(".room-object-tag").textContent = state.finale.letterOpened ? "ПЕРЕЧИТАТЬ ПИСЬМО" : "ПИСЬМО";
    const giftButton = $("#btn-gift");
    giftButton.disabled = !state.finale.letterOpened;
    $("#gift-room-tag").textContent = !state.finale.letterOpened
      ? "СНАЧАЛА ПИСЬМО"
      : state.finale.giftOpened && state.finale.itemsRevealed >= 1
        ? "ПОСМОТРЕТЬ ПОДАРОК"
        : "ОТКРЫТЬ ПОДАРОК";
    const stayed = !!state.finale.finished;
    screenFinale.classList.toggle("stay-minute", stayed);
    renderFinaleObjectsOnly();
    AUDIO.setFireBoost(stayed ? 1.12 : 1);
    setMusicThemeForScreen("finale");
    updateFinaleCopy();
    app.dataset.phase = "finale";
    saveState();
  }

  function updateFinaleCopy() {
    const copy = $("#finale-copy");
    const kicker = copy.querySelector(".kicker");
    const title = copy.querySelector("h2");
    const text = copy.querySelectorAll("p");
    const hint = $("#finale-hint-text") || $("#finale-hint");
    const finalActions = $("#finale-actions");
    if (state.finale.finished) {
      kicker.textContent = "1 января · 00:45";
      title.textContent = "С наступающим, наступившим и прошедшим Новым годом!";
      text[1].textContent = "Пусть в Новом году у вас будет время на то, что вы откладывали. Если хотите, письмо и коробку можно посмотреть снова — никто вас не торопит.";
      hint.textContent = "Стажировка зачтена. Спасибо, что вы помогли нам в этом приключении.";
      finalActions.hidden = false;
      return;
    }
    finalActions.hidden = true;
    if (state.finale.letterOpened && state.finale.giftOpened && state.finale.itemsRevealed >= 1) {
      kicker.textContent = "1 января · 00:45";
      title.textContent = "Вот и всё.";
      text[1].textContent = "За окном идёт снег, печь дышит, а где-то в коридоре часы наконец показывают верное время. Внутри спокойно и уютно.";
      hint.textContent = "Можно остаться на минуту. Или открыть всё снова.";
    } else if (state.finale.letterOpened) {
      kicker.textContent = "1 января · 00:45";
      title.textContent = "Теперь к подарку.";
      text[1].textContent = "Коробка стоит на столе и терпеливо ждёт тебя. На крышке — твой рабочий номер, написанный от руки.";
      hint.textContent = "Коснитесь коробки с бантиком.";
    } else {
      kicker.textContent = "1 января · 00:45";
      title.textContent = "Вас здесь ждали.";
      text[1].textContent = "В комнате пахнет печеньем и мандаринами. А на столе — конверт и коробка с бантом.";
      hint.textContent = "Коснитесь конверта.";
    }
  }

  /* ---------- final letter ---------- */
  function selectMemories() {
    const priority = [
      ["asyaGiftGiven", "asya"], ["asyaGiftKept", "asya"], ["asyaGiftSold", "asya"], ["giftToFund", "asya"],
      ["letterDelivered", "letter"], ["letterReadEarly", "letter"], ["letterOnTime", "letter"], ["letterRetrieved", "letter"],
      ["letterArchivedByRequest", "letter"], ["letterSaved", "letter"], ["letterArchived", "letter"], ["letterReturned", "letter"],
      ["orderChallenged", "order"], ["orderLoophole", "order"], ["orderRegistered", "order"], ["orderComplied", "order"],
      ["snowmanDayOff", "snowman"], ["snowmanRemote", "snowman"], ["snowmanSeasonal", "snowman"], ["snowmanRefused", "snowman"],
      ["fedyaUnited", "fedya"], ["fedyaBoth", "fedya"], ["fedyaSplit", "fedya"], ["fedyaCancelled", "fedya"],
      ["parcelSealed", "parcel"], ["parcelOpened", "parcel"], ["parcelRegistered", "parcel"],
      ["archiveFixed", "archive"], ["archiveHonest", "archive"], ["archiveStrict", "archive"], ["archiveNinthLeft", "archive"]
    ];
    const categories = new Set();
    const keys = [];
    priority.forEach(([flag, category]) => {
      if (state.flags[flag] && !categories.has(category) && keys.length < 3) {
        categories.add(category);
        keys.push(flag);
      }
    });
    if (!keys.length) {
      return ["Вы рассматривали дела внимательно. Даже когда в документах не было однозначного ответа, вы искали его не в бланке, а в человеке напротив."];
    }
    return keys.map((key) => DATA.letter.memories[key]).filter(Boolean);
  }

  function selectRelationshipLine() {
    const entries = Object.entries(state.relationships).sort((a, b) => b[1] - a[1]);
    const [bestId, value] = entries[0];
    const character = DATA.letter.interactions[bestId];
    if (!character) return "";
    return value > 0 ? character.high : character.low;
  }

  function buildLetter() {
    const L = DATA.letter;
    const trait = topTrait();
    const choice = state.flags.finalChoice || (state.flags.finalKey ? "key" : state.flags.finalSeeds ? "seeds" : "ticket");
    const memories = selectMemories();
    const items = [];
    items.push({ cls: "letter-salutation", text: "Младший регистратор, рабочее место 31.12." });
    items.push({ cls: "letter-official-label", text: "Официальное заключение" });
    items.push({ text: L.opening });
    L.official.forEach((p) => items.push({ text: p }));
    items.push({ cls: "letter-official-label", text: `Характеристика · ${L.titles[trait]}` });
    L.profiles[trait].forEach((p) => items.push({ text: p }));
    items.push({ cls: "letter-official-label", text: "Из журнала решений" });
    memories.forEach((p) => items.push({ text: p }));
    const relationshipLine = selectRelationshipLine();
    if (relationshipLine) items.push({ text: relationshipLine });
    items.push({ cls: "letter-official-label", text: "В наступающий год" });
    items.push({ text: L.finalWishes[choice] || L.finalWishes.ticket });
    items.push({ text: L.wishes[trait] });
    const leftKey = state.followups && state.followups["009"];
    if (leftKey && L.leftBehind && L.leftBehind[leftKey]) {
      items.push({ cls: "letter-official-label", text: "В уходящем году" });
      items.push({ text: L.leftBehind[leftKey] });
    }
    items.push({ text: L.closing });
    items.push({ cls: "letter-postscript", text: L.ps });
    return items;
  }

  function fillLetter() {
    const L = DATA.letter;
    $("#letter-org").textContent = L.header;
    $("#letter-sub").textContent = L.subheader;
    $("#letter-date").textContent = L.date;
    const items = buildLetter();
    letterBody.innerHTML = items.map((item, i) => `<p class="${item.cls || ""}" data-letter-line="${i}">${escapeHTML(item.text)}</p>`).join("") + '<div class="letter-rule"></div>';
    letterSign.innerHTML = `<span class="signature">${ART.signature(L.signature) || escapeHTML(L.signature)}</span><span class="sign-role">начальник отдела переноса незавершённого</span>`;
    return items.length;
  }

  function openLetter() {
    clearLayerTimers();
    screenFinale.classList.add("letter-taken");
    fillLetter();
    showLayer(letterLayer);
    const wasOpened = !!state.finale.letterOpened;
    letterLayer.classList.remove("is-fresh");
    if (!wasOpened && !prefersReduced()) {
      void letterLayer.offsetWidth;
      letterLayer.classList.add("is-fresh");
    }
    letterLayer.querySelector(".letter-stage").scrollTop = 0;
    const lines = $$("[data-letter-line]", letterBody);
    $("#btn-letter-to-gift").disabled = !wasOpened;
    $("#btn-letter-to-gift .btn-main-label").textContent = wasOpened ? "К подарку" : "Письмо ещё раскрывается";
    $("#btn-letter-skip").textContent = wasOpened ? "Показать письмо сразу" : "Раскрыть письмо сразу";
    AUDIO.sfx("envelope");
    if (wasOpened || prefersReduced()) {
      revealLetterAll(false);
    } else {
      revealLetterGradually(lines);
    }
  }

  function revealLetterGradually(lines) {
    let index = 0;
    const reveal = () => {
      if (index >= lines.length) {
        finishLetterReveal();
        return;
      }
      const line = lines[index];
      line.classList.add("is-visible");
      index += 1;
      if (index >= lines.length) finishLetterReveal();
    };
    // Первые строки раскрываются быстрее — письмо не выглядит пустым листом.
    [0, 130, 280, 460].forEach((delay) => {
      const timer = setTimeout(reveal, prefersReduced() ? 0 : delay);
      ephemeral.letterTimeouts.push(timer);
    });
    if (!prefersReduced()) {
      ephemeral.letterTimer = setInterval(reveal, 590);
    } else {
      revealLetterAll(false);
    }
  }

  function revealLetterAll(fromSkip = true) {
    if (ephemeral.letterTimer) {
      clearInterval(ephemeral.letterTimer);
      ephemeral.letterTimer = null;
    }
    ephemeral.letterTimeouts.forEach((id) => clearTimeout(id));
    ephemeral.letterTimeouts = [];
    $$("[data-letter-line]", letterBody).forEach((line) => line.classList.add("is-visible"));
    finishLetterReveal();
    void fromSkip;
  }

  function finishLetterReveal() {
    if (ephemeral.letterTimer) {
      clearInterval(ephemeral.letterTimer);
      ephemeral.letterTimer = null;
    }
    const firstTime = !state.finale.letterOpened;
    state.finale.letterOpened = true;
    saveState();
    $("#btn-letter-to-gift").disabled = false;
    $("#btn-letter-to-gift .btn-main-label").textContent = "К подарку";
    $("#btn-letter-skip").textContent = "Показать письмо сразу";
    const giftButton = $("#btn-gift");
    giftButton.disabled = false;
    $("#gift-room-tag").textContent = "ОТКРЫТЬ ПОДАРОК";
    updateFinaleCopy();
    $("#finale-copy").querySelector("h2").textContent = "Теперь к подарку.";
    if (firstTime) {
      toast("Письмо прочитано. Подарок открыт. Молодец.", "ЛИЧНО В РУКИ");
    }
  }

  function closeLetter() {
    if (ephemeral.letterTimer) {
      clearInterval(ephemeral.letterTimer);
      ephemeral.letterTimer = null;
    }
    ephemeral.letterTimeouts.forEach((id) => clearTimeout(id));
    ephemeral.letterTimeouts = [];
    letterLayer.classList.remove("is-fresh");
    hideLayer(letterLayer);
    updateFinaleCopy();
    screenFinale.classList.toggle("letter-taken", !!state.finale.letterOpened);
  }

  function letterToGift() {
    if (!state.finale.letterOpened) {
      revealLetterAll(true);
      return;
    }
    closeLetter();
    openGift();
  }

  /* ---------- gift ---------- */
  function currentGiftChoice() {
    const f = state.flags;
    return f.finalChoice || (f.finalKey ? "key" : f.finalSeeds ? "seeds" : "ticket");
  }

  function chooseGift() {
    const choice = currentGiftChoice();
    return DATA.gift.items[choice] || DATA.gift.items.ticket;
  }

  function fillGiftCard(item) {
    const img = $("#gift-reveal-img");
    if (giftLayer) giftLayer.dataset.gift = item.id || "evening";
    if (img) {
      img.src = item.image;
      img.alt = item.name;
    }
    $("#gift-reveal-kicker").textContent = item.kicker;
    $("#gift-reveal-title").textContent = item.name;
    $("#gift-reveal-story").textContent = item.story;
    $("#gift-reveal-why").textContent = item.why;
    const meta = $("#gift-reveal-meta");
    if (meta) meta.innerHTML = (item.meta || []).map((text) => `<span>${escapeHTML(text)}</span>`).join("");
    const inside = $("#gift-reveal-inside");
    if (inside) inside.innerHTML = (item.inside || []).map((text) => `<li>${escapeHTML(text)}</li>`).join("");
    const plan = $("#gift-reveal-plan");
    if (plan) {
      plan.innerHTML = item.plan && item.plan.length
        ? `<h3>${escapeHTML(item.planTitle || "Как это устроено")}</h3><ol>${item.plan.map((text) => `<li>${escapeHTML(text)}</li>`).join("")}</ol>`
        : "";
    }
  }

  function showGiftCard(item, animate = true) {
    const reveal = $("#gift-reveal");
    const scene = $("#gift-scene");
    const smooth = !!animate && !prefersReduced();
    fillGiftCard(item);
    if (scene) {
      if (smooth) {
        scene.classList.add("is-revealing");
        ephemeral.giftTimers.push(setTimeout(() => {
          if (scene) {
            scene.hidden = true;
            scene.classList.remove("is-revealing", "is-blurred");
          }
        }, 1100));
      } else {
        scene.hidden = true;
        scene.classList.remove("is-revealing", "is-blurred");
      }
    }
    if (!reveal) return;
    reveal.hidden = false;
    reveal.classList.remove("is-shown");
    if (!smooth) {
      reveal.classList.add("is-shown");
      return;
    }
    void reveal.offsetWidth;
    reveal.classList.add("is-shown");
  }

  function openGift() {
    if (!state.finale.letterOpened) {
      toast("Сначала прочитайте письмо.", "ПОДАРОК ЖДЁТ");
      return;
    }
    clearLayerTimers();
    giftLayer.hidden = false;
    giftLayer.classList.remove("is-fresh");
    void giftLayer.offsetWidth;
    giftLayer.classList.add("is-fresh");
    const scene = $("#gift-scene");
    const boxWrap = $("#gift-box-wrap");
    const reveal = $("#gift-reveal");
    const btnOpen = $("#btn-open-gift");
    const closedImg = $("#gift-box-closed");
    const openImg = $("#gift-box-open");
    const item = chooseGift();
    if (giftLayer) giftLayer.dataset.gift = item.id || "evening";
    if (closedImg && DATA.gift.boxClosed) closedImg.src = DATA.gift.boxClosed;
    if (openImg && DATA.gift.boxOpen) openImg.src = DATA.gift.boxOpen;
    if (boxWrap) boxWrap.classList.remove("is-opening");
    if (scene) {
      scene.hidden = false;
      scene.classList.remove("is-blurred", "is-revealing");
    }
    if (reveal) {
      reveal.hidden = true;
      reveal.classList.remove("is-shown");
    }
    const opened = !!state.finale.giftOpened && Number(state.finale.itemsRevealed) >= 1;
    if (opened) {
      showGiftCard(item, false);
    } else {
      if (btnOpen) {
        btnOpen.hidden = false;
        btnOpen.disabled = false;
        btnOpen.querySelector(".btn-main-label").textContent = "Открыть подарок";
      }
      const intro = $("#gift-intro");
      if (intro) intro.textContent = DATA.gift.intro;
    }
    const stage = $("#gift-stage");
    if (stage) stage.scrollTop = 0;
    saveState();
  }

  function revealGiftItems() {
    if (!state.finale.letterOpened) return;
    const boxWrap = $("#gift-box-wrap");
    if (!boxWrap || boxWrap.classList.contains("is-opening")) return;
    clearLayerTimers();
    const btnOpen = $("#btn-open-gift");
    if (btnOpen) btnOpen.hidden = true;
    boxWrap.classList.add("is-opening");
    AUDIO.sfx("wrap");
    const item = chooseGift();
    const scene = $("#gift-scene");
    const revealDelay = prefersReduced() ? 120 : 2350;
    if (scene && !prefersReduced()) {
      ephemeral.giftTimers.push(setTimeout(() => scene.classList.add("is-blurred"), revealDelay - 420));
    }
    ephemeral.giftTimers.push(setTimeout(() => {
      state.finale.giftOpened = true;
      state.finale.itemsRevealed = 1;
      saveState();
      showGiftCard(item, true);
      updateFinaleCopy();
      renderFinaleObjectsOnly();
      const tag = $("#gift-room-tag");
      if (tag) tag.textContent = "ПОСМОТРЕТЬ ПОДАРОК";
    }, revealDelay));
  }

  function closeGift() {
    clearLayerTimers();
    hideLayer(giftLayer);
    if (state.finale.letterOpened && state.finale.giftOpened && Number(state.finale.itemsRevealed) >= 1) {
      state.finale.finished = true;
      saveState();
      screenFinale.classList.add("stay-minute");
      AUDIO.setFireBoost(1.12);
    }
    updateFinaleCopy();
    renderFinaleObjectsOnly();
  }

  function renderFinaleObjectsOnly() {
    const done = !!state.finale.finished;
    const giftButton = $("#btn-gift");
    if (giftButton) {
      giftButton.disabled = done || !state.finale.letterOpened;
      giftButton.classList.toggle("is-done", done);
    }
    const tag = $("#gift-room-tag");
    if (tag) {
      tag.textContent = !state.finale.letterOpened
        ? "СНАЧАЛА ПИСЬМО"
        : state.finale.giftOpened && Number(state.finale.itemsRevealed) >= 1
          ? "ПОСМОТРЕТЬ ПОДАРОК"
          : "ОТКРЫТЬ ПОДАРОК";
    }
    const letterBtn = $("#btn-letter");
    if (letterBtn) {
      letterBtn.disabled = done;
      letterBtn.classList.toggle("is-done", done);
      letterBtn.querySelector(".room-object-tag").textContent = state.finale.letterOpened ? "ПЕРЕЧИТАТЬ ПИСЬМО" : "ПИСЬМО";
    }
    const topLetter = $("#btn-room-letter");
    const topGift = $("#btn-room-gift");
    if (topLetter) topLetter.hidden = !done;
    if (topGift) topGift.hidden = !done;
  }

  function finishGift() {
    state.finale.finished = true;
    state.finale.giftOpened = true;
    state.finale.itemsRevealed = 1;
    saveState();
    hideLayer(giftLayer);
    updateFinaleCopy();
    renderFinaleObjectsOnly();
    screenFinale.classList.toggle("letter-taken", !!state.finale.letterOpened);
    screenFinale.classList.add("stay-minute");
    AUDIO.setFireBoost(1.12);
  }

  /* ---------- bindings, sound unlock, start ---------- */
  function currentScreenName() {
    if (screenFinale.classList.contains("is-active")) return "finale";
    if (screenIntro.classList.contains("is-active")) return "intro";
    if (screenDialogue.classList.contains("is-active")) return "dialogue";
    return state.phase || "office";
  }

  function unlockAudioFromGesture() {
    if (AUDIO.started) return;
    AUDIO.unlock().then(() => {
      applySettings();
      setMusicThemeForScreen(currentScreenName());
    }).catch(() => {});
  }

  function initDialogueBackdrop() {
    const holder = $("#dialogue-backdrop-art");
    if (!holder || holder.childElementCount || !ART.dialogueBackdrop) return;
    holder.innerHTML = ART.dialogueBackdrop();
  }

  function initDialogueSnow() {
    const holder = $("#dialogue-snow");
    if (!holder || holder.childElementCount) return;
    for (let i = 0; i < 20; i++) {
      const flake = document.createElement("i");
      flake.style.left = `${5 + (i * 37) % 92}%`;
      flake.style.top = `${-15 + (i * 23) % 75}%`;
      flake.style.opacity = String(0.2 + (i % 4) * 0.15);
      flake.style.animationDelay = `-${(i * 0.8).toFixed(1)}s`;
      flake.style.animationDuration = `${8 + (i % 5) * 2}s`;
      holder.appendChild(flake);
    }
  }

  /* ---------- снег за окнами ---------- */
  // Координаты стёкол — доли натурального размера иллюстрации.
  const WINDOW_SNOW = {
    office: {
      fit: "cover", w: 607, h: 648, fall: 240, flakes: 5,
      panes: [
        { x: 0.437, y: 0.083, w: 0.108, h: 0.104 },
        { x: 0.563, y: 0.083, w: 0.106, h: 0.104 },
        { x: 0.437, y: 0.205, w: 0.108, h: 0.128 },
        { x: 0.563, y: 0.205, w: 0.106, h: 0.128 },
        { x: 0.437, y: 0.354, w: 0.108, h: 0.062 },
        { x: 0.563, y: 0.354, w: 0.106, h: 0.188 }
      ]
    },
    dialogue: {
      fit: "cover", w: 543, h: 724, fall: 260, flakes: 5,
      panes: [
        { x: 0.652, y: 0.232, w: 0.106, h: 0.190, radius: "62% 28% 0 0 / 42% 16% 0 0" },
        { x: 0.790, y: 0.232, w: 0.102, h: 0.190, radius: "28% 62% 0 0 / 16% 42% 0 0" },
        { x: 0.652, y: 0.440, w: 0.106, h: 0.150 },
        { x: 0.790, y: 0.440, w: 0.102, h: 0.150 }
      ]
    },
    room: {
      w: 471, h: 836, fall: 300, flakes: 6,
      panes: [
        { x: 0.570, y: 0.181, w: 0.110, h: 0.076 },
        { x: 0.700, y: 0.181, w: 0.103, h: 0.076 },
        { x: 0.570, y: 0.268, w: 0.110, h: 0.068 },
        { x: 0.700, y: 0.268, w: 0.103, h: 0.068 },
        { x: 0.570, y: 0.350, w: 0.110, h: 0.116 },
        { x: 0.700, y: 0.350, w: 0.103, h: 0.116 }
      ]
    }
  };

  function snowRandom(seed) {
    let value = seed >>> 0;
    return () => {
      value += 0x6D2B79F5;
      let t = value;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildWindowSnow(el) {
    if (!el) return;
    const cfg = WINDOW_SNOW[el.dataset.snow];
    if (!cfg || el.childElementCount) return;
    const rand = snowRandom(el.dataset.snow.length * 977 + cfg.panes.length * 31);
    cfg.panes.forEach((paneSpec) => {
      const pane = document.createElement("span");
      pane.className = "snow-pane";
      pane.style.left = `${paneSpec.x * 100}%`;
      pane.style.top = `${paneSpec.y * 100}%`;
      pane.style.width = `${paneSpec.w * 100}%`;
      pane.style.height = `${paneSpec.h * 100}%`;
      if (paneSpec.radius) pane.style.borderRadius = paneSpec.radius;
      const count = paneSpec.flakes || cfg.flakes || 4;
      for (let i = 0; i < count; i++) {
        const flake = document.createElement("i");
        flake.className = "snow-flake";
        flake.style.setProperty("--x", `${(4 + rand() * 90).toFixed(1)}%`);
        flake.style.setProperty("--s", `${(1.1 + rand() * 1.5).toFixed(2)}px`);
        flake.style.setProperty("--dur", `${(4.4 + rand() * 4.8).toFixed(2)}s`);
        flake.style.setProperty("--delay", `${(-rand() * 9).toFixed(2)}s`);
        flake.style.setProperty("--drift", `${(-14 + rand() * 28).toFixed(1)}px`);
        flake.style.setProperty("--fall", `${cfg.fall || 260}px`);
        flake.style.setProperty("--o", `${(0.4 + rand() * 0.55).toFixed(2)}`);
        pane.appendChild(flake);
      }
      el.appendChild(pane);
    });
  }

  function objectPositionFractions(img) {
    const raw = (getComputedStyle(img).objectPosition || "50% 50%").trim().split(/\s+/);
    const convert = (value, fallback) => {
      if (!value) return fallback;
      if (value === "left" || value === "top") return 0;
      if (value === "right" || value === "bottom") return 1;
      if (value === "center") return 0.5;
      const num = parseFloat(value);
      return Number.isFinite(num) ? num / 100 : fallback;
    };
    return [convert(raw[0], 0.5), convert(raw[1] || raw[0], 0.5)];
  }

  function positionWindowSnow(el) {
    if (!el) return;
    const cfg = WINDOW_SNOW[el.dataset.snow];
    if (!cfg || cfg.fit !== "cover") return;
    const wrap = el.parentElement;
    const img = wrap && wrap.querySelector("img");
    if (!wrap || !img) return;
    const width = wrap.clientWidth;
    const height = wrap.clientHeight;
    if (!width || !height) return;
    const naturalW = img.naturalWidth || cfg.w;
    const naturalH = img.naturalHeight || cfg.h;
    const scale = Math.max(width / naturalW, height / naturalH);
    const shownW = naturalW * scale;
    const shownH = naturalH * scale;
    const [posX, posY] = objectPositionFractions(img);
    el.style.left = `${(width - shownW) * posX}px`;
    el.style.top = `${(height - shownH) * posY}px`;
    el.style.width = `${shownW}px`;
    el.style.height = `${shownH}px`;
  }

  function positionWindowSnows() {
    $$("[data-snow]").forEach(positionWindowSnow);
  }

  function initWindowSnow() {
    $$("[data-snow]").forEach((el) => {
      buildWindowSnow(el);
      const cfg = WINDOW_SNOW[el.dataset.snow];
      const img = el.parentElement && el.parentElement.querySelector("img");
      if (cfg && cfg.fit === "cover" && img && !img.complete) img.addEventListener("load", positionWindowSnows, { once: true });
    });
    requestAnimationFrame(positionWindowSnows);
  }

  /* ---------- переход в финал: снег и огонь ---------- */
  function initTransitionSnow() {
    const holder = $("#transition-snow");
    if (!holder || holder.childElementCount) return;
    for (let i = 0; i < 26; i++) {
      const flake = document.createElement("i");
      flake.style.left = `${(i * 41) % 100}%`;
      flake.style.setProperty("--s", `${(1.4 + (i % 4) * 0.7).toFixed(1)}px`);
      flake.style.setProperty("--dur", `${(7 + (i % 6) * 1.6).toFixed(1)}s`);
      flake.style.setProperty("--delay", `${(-(i * 0.7) % 10).toFixed(1)}s`);
      flake.style.setProperty("--drift", `${((i % 5) - 2) * 9}px`);
      holder.appendChild(flake);
    }
  }

  /* ---------- тестовая админ-панель (убрать перед релизом) ---------- */
  function adminPrepare() {
    hideLayer(confirmLayer);
    hideLayer(sheetLayer);
    closeDesk();
    hideLayer(documentLayer);
    hideLayer(compareLayer);
    hideLayer(letterLayer);
    hideLayer(giftLayer);
    hideLayer(transitionLayer);
    hideLayer(offerLayer);
    closeBreak();
    transitionLayer.classList.remove("is-finale", "is-leaving", "is-ready");
    clearLayerTimers();
    if (ephemeral.dialogue) {
      if (ephemeral.dialogue.timer) clearInterval(ephemeral.dialogue.timer);
      ephemeral.dialogue = null;
    }
    ephemeral.introAccepted = false;
    ephemeral.compareTimer = null;
    ephemeral.aftermathTimer = null;
    AUDIO.unlock().catch(() => {});
  }

  function adminFreshState() {
    const settings = { ...state.settings };
    state = defaultState();
    state.settings = settings;
    state.started = true;
    savedGame = state;
    applySettings();
  }

  function adminJump(action, dayNumber, choice) {
    closeAdmin();
    adminPrepare();
    const day = clamp(Number(dayNumber) || 1, 1, 3);
    if (action === "prologue") {
      adminFreshState();
      state.phase = "prologue";
      playPrologue();
    } else if (action === "day") {
      adminFreshState();
      state.day = day;
      state.fatigueDay = day;
      state.caseIndex = (day - 1) * 3;
      state.phase = "office";
      saveState();
      renderOffice();
      syncAudioForPhase();
      if (day > 1 && DATA.dayOpenings && DATA.dayOpenings[day]) {
        const lines = DATA.dayOpenings[day](state);
        playDialogue(lines, () => { state.phase = "office"; saveState(); renderOffice(); }, { finalLabel: "К делам" });
      }
    } else if (action === "dayend") {
      adminFreshState();
      state.day = day;
      state.fatigueDay = day;
      state.caseIndex = day * 3 - 1;
      state.phase = "dayend";
      saveState();
      renderDayEnd();
    } else if (action === "finale") {
      adminFreshState();
      state.day = 3;
      state.caseIndex = 8;
      state.phase = "finale";
      state.finale = { started: true, letterOpened: false, giftOpened: false, itemsRevealed: 0, finished: false };
      saveState();
      showFinaleTransition();
    } else if (action === "room") {
      adminFreshState();
      state.day = 3;
      state.caseIndex = 8;
      state.phase = "finale";
      state.finale = { started: true, letterOpened: false, giftOpened: false, itemsRevealed: 0, finished: false };
      saveState();
      enterFinale();
    } else if (action === "letter") {
      adminFreshState();
      state.day = 3;
      state.caseIndex = 8;
      state.phase = "finale";
      state.finale = { started: true, letterOpened: false, giftOpened: false, itemsRevealed: 0, finished: false };
      saveState();
      enterFinale();
      openLetter();
    } else if (action === "gift") {
      adminFreshState();
      state.day = 3;
      state.caseIndex = 8;
      state.phase = "finale";
      state.finale = { started: true, letterOpened: true, giftOpened: false, itemsRevealed: 0, finished: false };
      saveState();
      enterFinale();
      openGift();
    } else if (action === "finalgift") {
      adminFreshState();
      state.day = 3;
      state.caseIndex = 8;
      state.phase = "finale";
      const giftChoice = ["key", "seeds", "ticket"].includes(choice) ? choice : "ticket";
      state.flags.finalChoice = giftChoice;
      state.flags[giftChoice === "key" ? "finalKey" : giftChoice === "seeds" ? "finalSeeds" : "finalTicket"] = true;
      state.finale = { started: true, letterOpened: true, giftOpened: false, itemsRevealed: 0, finished: false };
      saveState();
      enterFinale();
    } else if (action === "finalprofile") {
      adminFreshState();
      state.day = 3;
      state.caseIndex = 8;
      state.phase = "finale";
      const trait = ["care", "principle", "curiosity", "ingenuity"].includes(choice) ? choice : "care";
      state.scores = { care: 0, principle: 0, curiosity: 0, ingenuity: 0 };
      state.scores[trait] = 12;
      const traitGift = { care: "key", principle: "seeds", curiosity: "ticket", ingenuity: "seeds" };
      const profileGift = traitGift[trait] || "key";
      state.flags.finalChoice = profileGift;
      state.flags[profileGift === "key" ? "finalKey" : profileGift === "seeds" ? "finalSeeds" : "finalTicket"] = true;
      state.finale = { started: true, letterOpened: false, giftOpened: false, itemsRevealed: 0, finished: false };
      saveState();
      enterFinale();
    } else if (action === "finished") {
      adminFreshState();
      state.day = 3;
      state.caseIndex = 8;
      state.phase = "finale";
      state.finale = { started: true, letterOpened: true, giftOpened: true, itemsRevealed: 1, finished: true };
      saveState();
      enterFinale();
    } else if (action === "intro") {
      hideLayer(offerLayer);
      renderIntro();
    } else if (action === "new") {
      resetGame();
    }
  }

  function closeAdmin() {
    if (!adminLayer) return;
    adminLayer.hidden = true;
    adminLayer.classList.remove("is-open");
  }

  function buildAdminPanel() {
    if (!adminPanel) return;
    const dayRow = (n) => `<div class="admin-row">
      <button class="admin-btn admin-btn-main" type="button" data-admin-day="${n}">День ${n} — начало</button>
      <button class="admin-btn" type="button" data-admin-dayend="${n}">Конец смены</button>
    </div>`;
    adminPanel.innerHTML = `
      <p class="admin-note">Переходы для теста. Выбор решений не важен: флаги не подставляются, настройки сохраняются.</p>
      <div class="admin-section">
        <span class="admin-section-title">Дни</span>
        ${dayRow(1)}${dayRow(2)}${dayRow(3)}
      </div>
      <div class="admin-section">
        <span class="admin-section-title">Сюжет</span>
        <div class="admin-grid">
          <button class="admin-btn" type="button" data-admin="prologue">Пролог</button>
          <button class="admin-btn" type="button" data-admin="finale">Финальная заставка</button>
          <button class="admin-btn" type="button" data-admin="room">Комната с печью</button>
          <button class="admin-btn" type="button" data-admin="letter">Письмо</button>
          <button class="admin-btn" type="button" data-admin="gift">Подарок</button>
        </div>
      </div>
      <div class="admin-section">
        <span class="admin-section-title">Финал: профиль</span>
        <div class="admin-grid">
          <button class="admin-btn" type="button" data-admin-profile="care">1 · Забота</button>
          <button class="admin-btn" type="button" data-admin-profile="principle">2 · Принцип</button>
          <button class="admin-btn" type="button" data-admin-profile="curiosity">3 · Любознательность</button>
          <button class="admin-btn" type="button" data-admin-profile="ingenuity">4 · Смекалка</button>
        </div>
      </div>
      <div class="admin-section">
        <span class="admin-section-title">Финал: подарок</span>
        <div class="admin-grid">
          <button class="admin-btn" type="button" data-admin-gift-choice="key">1 · Вечер под пледом</button>
          <button class="admin-btn" type="button" data-admin-gift-choice="seeds">2 · Домашняя пекарня</button>
          <button class="admin-btn" type="button" data-admin-gift-choice="ticket">3 · Дорога без плана</button>
          <button class="admin-btn admin-btn-main" type="button" data-admin="finished">Финал после подарка</button>
        </div>
      </div>
      <div class="admin-section">
        <span class="admin-section-title">Игра</span>
        <div class="admin-grid">
          <button class="admin-btn" type="button" data-admin="intro">Заставка</button>
          <button class="admin-btn admin-btn-danger" type="button" data-admin="new">Новая игра</button>
        </div>
      </div>`;
  }

  function openAdmin() {
    if (!adminLayer) return;
    buildAdminPanel();
    adminLayer.hidden = false;
    requestAnimationFrame(() => adminLayer.classList.add("is-open"));
  }

  function toggleAdmin() {
    if (!adminLayer) return;
    if (adminLayer.hidden) openAdmin();
    else closeAdmin();
  }

  /* ---------- загрузка на заставке ---------- */
  // Пока идут файлы, вся заставка размыта, а по центру — плашка загрузки.
  // Ждём шрифты и картинки заставки, пролога и кабинета; остальное (портреты
  // и фоны следующих смен, финальная комната) грузится заранее при входе в смену.
  const LOADER_STEPS = [
    { at: 4, status: "Достаём личное дело № 31/12…" },
    { at: 28, status: "Подшиваем девять обращений…" },
    { at: 56, status: "Протапливаем коридор и комнату с подарками…" },
    { at: 82, status: "Настраиваем звук и бумаги…" }
  ];

  let loaderLastStatus = "";

  function setIntroLoading(percent, status) {
    if (loaderFill) loaderFill.style.width = `${percent}%`;
    if (loaderPercent) loaderPercent.textContent = `${percent}%`;
    // Часы «до полуночи»: минутная стрелка делает два оборота, часовая — 1/12 пути.
    // На 100% обе встают на 12.
    if (loaderHandMinute) loaderHandMinute.style.transform = `rotate(${percent * 7.2}deg)`;
    if (loaderHandHour) loaderHandHour.style.transform = `rotate(${percent * 0.6}deg)`;
    if (loaderPlate) loaderPlate.style.setProperty("--loader-p", String(percent));
    if (status && loaderStatus && status !== loaderLastStatus) {
      loaderLastStatus = status;
      loaderStatus.textContent = status;
      if (!prefersReduced() && typeof loaderStatus.animate === "function") {
        loaderStatus.animate(
          [
            { opacity: 0, transform: "translateY(4px)" },
            { opacity: 1, transform: "translateY(0)" }
          ],
          { duration: 320, easing: "cubic-bezier(.22,.8,.3,1)" }
        );
      }
    }
  }

  function finishLoader() {
    if (ephemeral.loaderReady || ephemeral.loaderDone) return;
    ephemeral.loaderReady = true;
    ephemeral.loading = false;
    setIntroLoading(100, "Файлы загружены.");
    if (introLoader) introLoader.classList.add("is-ready");
    if (loaderClock) loaderClock.classList.add("is-ring");
    if (btnLoaderContinue) {
      btnLoaderContinue.hidden = false;
      try { btnLoaderContinue.focus({ preventScroll: true }); } catch (_) {}
    }
  }

  function closeLoader() {
    if (ephemeral.loaderDone) return;
    ephemeral.loaderDone = true;
    // Пока игрок читает заставку, тихо готовим картинки его смены.
    const nextDay = savedGame && savedGame.started ? savedGame.day : 1;
    preloadDayAssets(nextDay || 1);
    AUDIO.sfx("paper");
    screenIntro.classList.remove("is-loading");
    initIntroSky();
    if (introLoader) introLoader.classList.add("is-done");
    if (adminChip) adminChip.hidden = false;
    positionWindowSnows();
    setTimeout(() => {
      if (introLoader) {
        introLoader.hidden = true;
        introLoader.classList.remove("is-done", "is-ready");
      }
      if (loaderClock) loaderClock.classList.remove("is-ring");
    }, prefersReduced() ? 0 : 760);
  }

  function startIntroLoading() {
    if (ephemeral.loading || ephemeral.loaderReady || ephemeral.loaderDone) return;
    ephemeral.loading = true;
    const duration = prefersReduced() ? 280 : 900;
    const startedAt = performance.now();
    const urls = introAssetUrls();
    const tasks = urls.map(loadImage);
    if (document.fonts && document.fonts.ready) {
      tasks.push(document.fonts.ready.catch(() => {}));
    }
    const total = tasks.length;
    let done = 0;
    let filesDone = false;
    tasks.forEach((task) => {
      Promise.resolve(task).then(() => {
        done += 1;
        if (done >= total) filesDone = true;
      });
    });
    const tick = (now) => {
      const timeT = clamp((now - startedAt) / duration, 0, 1);
      const fileT = total ? done / total : 1;
      const t = Math.min(timeT, fileT);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const percent = Math.min(99, Math.round(eased * 100));
      let status = LOADER_STEPS[0].status;
      LOADER_STEPS.forEach((step) => { if (percent >= step.at) status = step.status; });
      setIntroLoading(percent, status);
      if (filesDone && timeT >= 1) finishLoader();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function initLoader() {
    if (!introLoader) return;
    if (ephemeral.loaderDone) return;
    if (adminChip) adminChip.hidden = true;
    screenIntro.classList.add("is-loading");
    introLoader.hidden = false;
    introLoader.classList.remove("is-done", "is-ready");
    if (btnLoaderContinue) {
      btnLoaderContinue.hidden = true;
      btnLoaderContinue.disabled = false;
      btnLoaderContinue.addEventListener("click", () => {
        AUDIO.unlock().then(() => {
          applySettings();
          setMusicThemeForScreen("intro");
        }).catch(() => {});
        closeLoader();
      }, { once: true });
    }
    setIntroLoading(0, LOADER_STEPS[0].status);
    startIntroLoading();
  }

  function bindEvents() {
    $("#btn-start").addEventListener("click", () => {
      if (!ephemeral.loaderDone) return;
      AUDIO.unlock().then(() => AUDIO.sfx("click")).catch(() => {});
      if (savedGame && savedGame.started) resumeGame();
      else openOffer();
    });
    $("#btn-start-new").addEventListener("click", requestReset);
    $("#btn-accept").addEventListener("click", acceptInternship);
    $$('[data-close="offer"]').forEach((el) => el.addEventListener("click", closeOffer));
    $$('[data-close="sheet"]').forEach((el) => el.addEventListener("click", closeSheet));
    $$('[data-close="desk"]').forEach((el) => el.addEventListener("click", closeDesk));
    $("#btn-desk-close").addEventListener("click", () => {
      AUDIO.sfx("click");
      closeDesk();
    });
    deskPanel.addEventListener("click", (event) => {
      const toggle = event.target.closest("[data-setting]");
      if (toggle) { toggleSetting(toggle.dataset.setting); return; }
      const actionBtn = event.target.closest("[data-desk]");
      if (!actionBtn) return;
      AUDIO.sfx("click");
      const action = actionBtn.dataset.desk;
      if (action === "back") deskGoBack();
      else if (action === "menu" || action === "settings") switchDeskView(action);
      else if (action === "journal") { closeDesk(); openJournal(); }
      else if (action === "rules") { closeDesk(); openRules(); }
      else if (action === "reset") requestReset();
    });
    if (deskBackBtn) deskBackBtn.addEventListener("click", () => {
      AUDIO.sfx("click");
      deskGoBack();
    });

    if (adminChip) adminChip.addEventListener("click", () => { AUDIO.sfx("click"); toggleAdmin(); });
    if (adminLayer && adminPanel) {
      const adminScrim = adminLayer.querySelector("[data-admin-close]");
      if (adminScrim) adminScrim.addEventListener("click", closeAdmin);
      const adminClose = $("#btn-admin-close");
      if (adminClose) adminClose.addEventListener("click", () => { AUDIO.sfx("click"); closeAdmin(); });
      adminPanel.addEventListener("click", (event) => {
        const dayBtn = event.target.closest("[data-admin-day]");
        if (dayBtn) { AUDIO.sfx("click"); adminJump("day", dayBtn.dataset.adminDay); return; }
        const dayEndBtn = event.target.closest("[data-admin-dayend]");
        if (dayEndBtn) { AUDIO.sfx("click"); adminJump("dayend", dayEndBtn.dataset.adminDayend); return; }
        const profileBtn = event.target.closest("[data-admin-profile]");
        if (profileBtn) { AUDIO.sfx("click"); adminJump("finalprofile", 1, profileBtn.dataset.adminProfile); return; }
        const giftChoiceBtn = event.target.closest("[data-admin-gift-choice]");
        if (giftChoiceBtn) { AUDIO.sfx("click"); adminJump("finalgift", 1, giftChoiceBtn.dataset.adminGiftChoice); return; }
        const actBtn = event.target.closest("[data-admin]");
        if (actBtn) { AUDIO.sfx("click"); adminJump(actBtn.dataset.admin); }
      });
    }

    $("#btn-menu").addEventListener("click", openMenu);
    $("#btn-room-menu").addEventListener("click", openMenu);
    const roomLetterBtn = $("#btn-room-letter");
    if (roomLetterBtn) roomLetterBtn.addEventListener("click", () => openLetter());
    const roomGiftBtn = $("#btn-room-gift");
    if (roomGiftBtn) roomGiftBtn.addEventListener("click", () => { AUDIO.sfx("click"); openGift(); });
    screenFinale.addEventListener("click", (event) => {
      const paintingBtn = event.target.closest(".painting-object");
      if (paintingBtn) openRoomPainting(paintingBtn.dataset.painting);
    });
    $("#btn-journal").addEventListener("click", openJournal);
    $("#btn-office-rules").addEventListener("click", openRules);
    officeArtWrap.addEventListener("click", (event) => {
      if (event.target.closest("#office-easter-cat")) openCatPainting();
    });
    window.addEventListener("resize", () => { positionOfficeCat(); positionWindowSnows(); });
    if (window.ResizeObserver) {
      const catResize = new ResizeObserver(() => { positionOfficeCat(); positionWindowSnows(); });
      catResize.observe(screenOffice);
      catResize.observe(officeScroll);
    }
    $("#btn-open-case").addEventListener("click", openCase);
    $("#btn-close-case").addEventListener("click", () => {
      state.phase = "office";
      saveState();
      renderOffice();
      AUDIO.sfx("page");
    });
    $("#btn-case-compare").addEventListener("click", openCompare);
    $("#btn-case-rest").addEventListener("click", () => {
      AUDIO.sfx("click");
      restEyes();
    });
    $("#btn-doc-rest").addEventListener("click", () => {
      AUDIO.sfx("click");
      restEyes();
    });
    $("#btn-compare-rest").addEventListener("click", () => {
      AUDIO.sfx("click");
      restEyes();
    });
    $("#btn-break-window-done").addEventListener("click", finishBreak);
    $("#btn-close-document").addEventListener("click", closeDocument);
    $("#btn-close-compare").addEventListener("click", closeCompare);
    $("#btn-zoom-document").addEventListener("click", () => {
      const paper = $("#active-document-paper");
      if (!paper) return;
      const zoomed = !state.settings.documentZoom;
      state.settings.documentZoom = zoomed;
      paper.classList.toggle("is-zoomed", zoomed);
      $("#btn-zoom-document").textContent = zoomed ? "Меньше" : "Крупнее";
      saveState();
      AUDIO.sfx("paper");
    });
    $("#btn-dialogue-next").addEventListener("click", advanceDialogue);
    $("#btn-skip-dialogue").addEventListener("click", skipDialogue);
    $("#dialogue-text").addEventListener("click", () => {
      if (ephemeral.dialogue && ephemeral.dialogue.typing) finishTypewriter();
    });
    $("#btn-result-continue").addEventListener("click", continueAfterResult);

    $("#btn-close-letter").addEventListener("click", closeLetter);
    $("#btn-letter-skip").addEventListener("click", () => revealLetterAll(true));
    $("#btn-letter-to-gift").addEventListener("click", letterToGift);
    $("#btn-close-gift").addEventListener("click", closeGift);
    $("#btn-open-gift").addEventListener("click", revealGiftItems);
    $("#btn-gift-finish").addEventListener("click", finishGift);

    $("#btn-letter").addEventListener("click", () => {
      AUDIO.sfx("click");
      openLetter();
    });
    $("#btn-gift").addEventListener("click", () => {
      if (!state.finale.letterOpened) {
        toast("Сначала прочитайте письмо.", "ПОДАРОК ЖДЁТ");
        return;
      }
      openGift();
    });
    $("#btn-restart").addEventListener("click", requestReset);

    $("#btn-confirm-cancel").addEventListener("click", () => {
      hideLayer(confirmLayer);
      ephemeral.confirmAction = null;
    });
    $("#btn-confirm-ok").addEventListener("click", () => {
      const action = ephemeral.confirmAction;
      hideLayer(confirmLayer);
      ephemeral.confirmAction = null;
      if (typeof action === "function") action();
    });

    caseScroll.addEventListener("click", (event) => {
      const docButton = event.target.closest("[data-open-doc]");
      if (docButton) { openDocument(docButton.dataset.openDoc); return; }
      const inspectButton = event.target.closest("[data-inspect]");
      if (inspectButton) { inspectCase(inspectButton.dataset.inspect); return; }
      const auditButton = event.target.closest("[data-audit]");
      if (auditButton) { openAudit(auditButton.dataset.audit); return; }
      const askButton = event.target.closest("[data-ask]");
      if (askButton) { askWitness(currentCase().id, askButton.dataset.ask); return; }
      const optionButton = event.target.closest("[data-option-id]");
      if (optionButton && !optionButton.disabled) { confirmCaseOption(optionButton.dataset.optionId); return; }
    });

    document.addEventListener("click", unlockAudioFromGesture, { capture: true, once: true });

    document.addEventListener("keydown", (event) => {
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      if (event.key === "F2" || (event.key === "`" && !/INPUT|TEXTAREA/.test(tag))) {
        event.preventDefault();
        toggleAdmin();
        return;
      }
      if (event.key !== "Escape") return;
      if (!adminLayer.hidden) {
        closeAdmin();
      } else if (!confirmLayer.hidden) {
        hideLayer(confirmLayer);
        ephemeral.confirmAction = null;
      } else if (breakLayer && !breakLayer.hidden) closeBreak();
      else if (!documentLayer.hidden) closeDocument();
      else if (!compareLayer.hidden) closeCompare();
      else if (!letterLayer.hidden) closeLetter();
      else if (!giftLayer.hidden) closeGift();
      else if (!deskLayer.hidden) closeDesk();
      else if (!sheetLayer.hidden) closeSheet();
      else if (!offerLayer.hidden) closeOffer();
    });

    document.addEventListener("visibilitychange", () => {
      if (!AUDIO.started || !AUDIO.ctx) return;
      if (document.hidden) AUDIO.ctx.suspend().catch(() => {});
      else AUDIO.ctx.resume().catch(() => {});
    });

    const scene = $("#office-scene");
    const applyOfficeTilt = (x, y) => {
      if (prefersReduced() || app.dataset.phase !== "office") return;
      officeArtWrap.style.transform = `translate(${x * -5}px, ${y * -3}px) scale(1.012)`;
    };
    if (scene) {
      scene.addEventListener("pointermove", (event) => {
        if (event.pointerType !== "mouse" || prefersReduced()) return;
        const rect = scene.getBoundingClientRect();
        const x = clamp((event.clientX - rect.left) / rect.width, 0, 1) - 0.5;
        const y = clamp((event.clientY - rect.top) / rect.height, 0, 1) - 0.5;
        applyOfficeTilt(x, y);
      });
      scene.addEventListener("pointerleave", () => {
        if (prefersReduced()) return;
        officeArtWrap.style.transform = "";
      });
    }
    const handleOrientation = (event) => {
      if (prefersReduced() || app.dataset.phase !== "office") return;
      if (typeof event.gamma !== "number" && typeof event.beta !== "number") return;
      const gamma = typeof event.gamma === "number" ? event.gamma : 0;
      const beta = typeof event.beta === "number" ? event.beta : 45;
      applyOfficeTilt(clamp(gamma / 28, -1, 1), clamp((beta - 45) / 30, -1, 1));
    };
    if (typeof window.DeviceOrientationEvent !== "undefined") {
      // На iOS отдельное системное разрешение не запрашиваем — просто слушаем датчик.
      window.addEventListener("deviceorientation", handleOrientation);
    }



    window.addEventListener("beforeunload", () => {
      if (state.started) saveState();
    });
  }

  function boot() {
    try {
      savedGame = loadState();
      if (savedGame) state = normalizeState(JSON.parse(JSON.stringify(savedGame))) || defaultState();
    } catch (_) {
      savedGame = null;
      state = defaultState();
    }
    applySettings();
    renderIntro();
    bindEvents();
    initDialogueBackdrop();
    initDialogueSnow();
    initTransitionSnow();
    initWindowSnow();
    initLoader();
    if (AUDIO.started) syncAudioForPhase();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
