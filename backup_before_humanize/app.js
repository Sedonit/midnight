/* ДЕЛО № 31/12 — игровая логика.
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
      secrets: [],
      studied: {},
      inspected: {},
      interview: {},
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
        fx: true,
        muted: false,
        reducedMotion: false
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
    fatigue: 0,
    fatigueCase: null,
    compareTimer: null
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
    if (!Array.isArray(merged.secrets)) merged.secrets = [];
    merged.started = !!merged.started;
    merged.day = clamp(Number(merged.day) || 1, 1, 3);
    merged.caseIndex = clamp(Number(merged.caseIndex) || 0, 0, 8);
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
  const confirmLayer = $("#confirm-layer");
  const toastRegion = $("#toast-region");
  const screenFlash = $("#screen-flash");
  const skipFinaleIntro = $("#btn-skip-finale-intro");

  const sheetKicker = $("#sheet-kicker");
  const sheetContent = $("#sheet-content");
  const documentStage = $("#document-stage");
  const compareStage = $("#compare-stage");
  const letterBody = $("#letter-body");
  const letterSign = $("#letter-sign");
  const giftItemsEl = $("#gift-items");
  const giftIntro = $("#gift-intro");
  const giftOutro = $("#gift-outro");
  const giftBoxVisual = $("#gift-box-visual");
  const btnOpenGift = $("#btn-open-gift");

  const screenIds = {
    intro: screenIntro,
    office: screenOffice,
    case: screenCase,
    dialogue: screenDialogue,
    result: screenResult,
    finale: screenFinale
  };

  function showScreen(name) {
    Object.entries(screenIds).forEach(([key, el]) => {
      el.classList.toggle("is-active", key === name);
    });
    app.dataset.phase = name;
  }

  function showLayer(layer) {
    if (layer) layer.hidden = false;
  }

  function hideLayer(layer) {
    if (layer) layer.hidden = true;
  }

  function clearLayerTimers() {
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
    AUDIO.setFx(s.fx && !s.muted);
    AUDIO.setMuted(s.muted);
    document.body.classList.toggle("reduce-motion", !!s.reducedMotion);
    const soundButton = $("#btn-sound");
    if (soundButton) {
      const isSilent = s.muted || (!s.music && !s.fx);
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
    const btn = sheetContent.querySelector(`[data-setting="${key}"]`);
    if (btn) btn.setAttribute("aria-pressed", String(state.settings[key]));
  }

  /* ---------- intro / start ---------- */
  function renderIntro() {
    if (!introArtWrap.innerHTML.trim()) {
      introArtWrap.innerHTML = '<img class="intro-bg" src="assets/illustrations/bureau-exterior.webp" alt="" aria-hidden="true">';
    }
    const hasGame = !!(savedGame && savedGame.started);
    const startButton = $("#btn-start");
    const startSub = $("#btn-start-sub");
    const newButton = $("#btn-start-new");
    const footnote = $("#intro-footnote");
    if (hasGame) {
      const atFinale = savedGame.phase === "finale";
      const dayLabel = savedGame.phase === "finale" ? "комната с печью" : `день ${savedGame.day} · дело ${DATA.cases[savedGame.caseIndex].number}`;
      startButton.querySelector(".btn-main-label").textContent = atFinale ? "Вернуться в комнату" : "Продолжить стажировку";
      startSub.textContent = dayLabel;
      newButton.hidden = false;
      footnote.textContent = `${dayLabel} · нажмите, чтобы продолжить`;
    } else {
      startButton.querySelector(".btn-main-label").textContent = "Войти в учреждение";
      startSub.textContent = "стажировка · 29–31 декабря";
      newButton.hidden = true;
      footnote.textContent = "нажмите, чтобы начать";
    }
    showScreen("intro");
    app.dataset.phase = "intro";
  }

  function openOffer() {
    const offer = DATA.prologue.offer;
    $("#offer-intro").textContent = offer.body[0];
    $("#offer-body").innerHTML = offer.body.slice(1).map((p) => `<p>${p}</p>`).join("");
    $("#offer-footer").textContent = offer.footer;
    showLayer(offerLayer);
    AUDIO.sfx("paper");
  }

  function closeOffer() {
    hideLayer(offerLayer);
  }

  async function acceptInternship() {
    if (ephemeral.introAccepted) return;
    ephemeral.introAccepted = true;
    const previousSettings = { ...state.settings };
    hideLayer(offerLayer);
    screenIntro.classList.add("door-open");
    AUDIO.unlock().then(() => {
      AUDIO.sfx("doorbell");
    }).catch(() => {});
    await wait(prefersReduced() ? 50 : 700);
    state = defaultState();
    state.settings = previousSettings;
    state.started = true;
    state.phase = "prologue";
    savedGame = state;
    applySettings();
    saveState();
    screenIntro.classList.add("is-leaving");
    await wait(prefersReduced() ? 20 : 380);
    screenIntro.classList.remove("door-open", "is-leaving");
    ephemeral.introAccepted = false;
    playPrologue();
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
      text: "Все решения, найденные записки и прочитанное письмо будут удалены с этого устройства.",
      okLabel: "Начать заново",
      onConfirm: resetGame
    });
  }

  function resetGame() {
    hideLayer(confirmLayer);
    hideLayer(sheetLayer);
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
    try { localStorage.removeItem(SAVE_KEY); } catch (_) {}
    state = defaultState();
    savedGame = null;
    applySettings();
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
  }

  function openSheet({ kicker = "СЛУЖЕБНАЯ ЗАПИСКА", title = "", html = "", buttons = [] }) {
    sheetKicker.textContent = kicker;
    sheetContent.innerHTML = `<h2>${title}</h2>${html}${buttons.length ? '<div class="settings-actions"></div>' : ""}`;
    const actionWrap = sheetContent.querySelector(".settings-actions");
    buttons.forEach((button) => {
      if (!actionWrap) return;
      const el = document.createElement("button");
      el.type = "button";
      el.className = `btn ${button.primary ? "btn-primary" : "btn-secondary"}${button.danger ? " danger-button" : ""}`;
      el.innerHTML = `<span class="btn-main-label">${escapeHTML(button.label)}</span>`;
      el.addEventListener("click", () => {
        AUDIO.sfx("click");
        if (button.close !== false) closeSheet();
        if (typeof button.action === "function") button.action();
      });
      actionWrap.appendChild(el);
    });
    showLayer(sheetLayer);
    sheet.scrollTop = 0;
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
    let html = "";
    if (!state.journal.length) {
      html = '<div class="journal-empty">Записей пока нет. Первое решение появится здесь после того, как вы поставите печать.</div>';
    } else {
      let currentDay = null;
      state.journal.forEach((entry) => {
        if (entry.day !== currentDay) {
          currentDay = entry.day;
          html += `<div class="journal-day">День ${entry.day} · ${DATA.dayDates[entry.day]}</div>`;
        }
        html += `<div class="journal-entry">
          <span class="journal-entry-title">№ ${escapeHTML(entry.caseNumber)} · ${escapeHTML(entry.caseTitle)}</span>
          <span class="journal-entry-meta">${escapeHTML(entry.journal)}</span>
          <span class="journal-entry-stamp">${escapeHTML(entry.stamp)}</span>
        </div>`;
      });
    }
    if (state.secrets.length) {
      html += '<div class="secret-list"><h3>Записки на полях</h3>';
      state.secrets.forEach((secret) => {
        html += `<div class="secret-item"><span class="mono">${escapeHTML(secret.mark || "НАЙДЕНО")}</span><span>${escapeHTML(secret.title)} — ${escapeHTML(secret.short)}</span></div>`;
      });
      html += "</div>";
    }
    openSheet({
      kicker: "ЖУРНАЛ РЕШЕНИЙ · ЛИЧНОЕ",
      title: "Что уже случилось",
      html
    });
  }

  function openRules() {
    openSheet({
      kicker: "ПАМЯТКА СТАЖЁРА · ФОРМА П-1",
      title: "Что здесь делают",
      html: `<p>1. Папку читают до последнего листа. Подпись — не конец, а место, где обычно начинается интересное.</p>
        <p>2. Хотя бы одна бумага в деле врёт. Чаще не со зла, а по привычке.</p>
        <p>3. Прежде чем догадываться за человека, спросите его. В деле есть кнопки уточнений.</p>
        <p>4. Если строки начали плыть — отвлекитесь. Испорченный глаз не замечает мелочей.</p>
        <p style="margin-top:15px;color:var(--burgundy)">В кабинете есть часы, календарь, ящик и архивная полка. Иногда вещи отвечают, если на них задержать взгляд.</p>
        <p>Звук необязателен. Прогресс сохраняется сам, после каждого решения.</p>`,
      buttons: [{ label: "Вернуться к столу", primary: true }]
    });
  }

  function openMenu() {
    openSheet({
      kicker: "СЛУЖЕБНОЕ МЕНЮ",
      title: "Перерыв на минуту",
      html: `<p>Прогресс сохранён на этом устройстве. Здесь можно изменить звук, посмотреть решения или начать стажировку заново.</p>`,
      buttons: [
        { label: "Журнал решений", action: openJournal },
        { label: "Памятка стажёра", action: openRules },
        { label: "Настройки звука", action: openSettings },
        { label: "Начать заново", danger: true, action: requestReset }
      ]
    });
  }

  function openSettings() {
    const s = state.settings;
    const row = (key, title, note) => `<div class="setting-row">
      <span class="setting-label">${title}<small>${note}</small></span>
      <button class="toggle" type="button" data-setting="${key}" aria-pressed="${String(!!s[key])}" aria-label="${title}"></button>
    </div>`;
    openSheet({
      kicker: "ЗВУК И ДВИЖЕНИЕ",
      title: "Настройки",
      html: `<div class="settings-list">
        ${row("music", "Музыка и атмосфера", "Три темы, ветер, печь, часы")}
        ${row("fx", "Эффекты", "Бумага, печати, шаги, колокольчики")}
        ${row("muted", "Полная тишина", "Быстрый Mute для всего сразу")}
        ${row("reducedMotion", "Меньше движения", "Спокойные переходы и снег без анимации")}
      </div>
      <p class="settings-note">Звук создаётся в браузере и запускается только после первого касания. Игра полностью проходима без него.</p>`,
      buttons: [{ label: "Вернуться к работе", primary: true }]
    });
    $$("[data-setting]", sheetContent).forEach((button) => {
      button.addEventListener("click", () => toggleSetting(button.dataset.setting));
    });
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
    showScreen("dialogue");
    screenDialogue.dataset.day = String(state.day);
    screenDialogue.dataset.kind = options.aftermath ? "aftermath" : "scene";
    const kicker = $("#dialogue-kicker");
    if (kicker) kicker.textContent = options.kicker || "УПРАВЛЕНИЕ · РАЗГОВОР";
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
    node.textContent = "";
    node.setAttribute("aria-label", text);
    if (prefersReduced()) {
      finishTypewriter();
      return;
    }
    let i = 0;
    const caret = document.createElement("span");
    caret.className = "caret";
    caret.setAttribute("aria-hidden", "true");
    node.appendChild(caret);
    d.timer = setInterval(() => {
      if (!ephemeral.dialogue) { clearInterval(d.timer); return; }
      i += 1;
      node.textContent = text.slice(0, i);
      node.appendChild(caret);
      if (i >= text.length) finishTypewriter();
    }, 18);
  }

  function finishTypewriter() {
    const d = ephemeral.dialogue;
    if (!d) return;
    if (d.timer) clearInterval(d.timer);
    d.timer = null;
    d.typing = false;
    const node = $("#dialogue-text");
    node.textContent = d.fullText;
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
      AUDIO.sfx("page");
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
      toast("Первое дело ждёт на столе. Кабинет можно осмотреть.", "СМЕНА НАЧАЛАСЬ");
    }, { finalLabel: "Начать смену" });
  }

  /* ---------- office ---------- */
  const SECRETS = {
    clock: {
      mark: "ЗА ЧАСАМИ",
      title: "Записка за часами",
      short: "Не все опоздания — опоздания. Сверяйте не часы, а людей. — Н.",
      text: "Внутри футляра за часами — сложенная полоска бумаги. «Не все опоздания — опоздания. Сверяйте не часы, а людей. — Н.» Секундная стрелка на миг идёт назад. Часы будто согласны.",
      effects: { curiosity: 2 },
      flags: { clockSecret: true },
      relationship: { nina: 1 }
    },
    drawer: {
      mark: "ЯЩИК СТОЛА",
      title: "Печать «ПО ПРАВДЕ»",
      short: "Запасная печать, три мандариновые корки и записка Нины.",
      text: "В глубине ящика — запасная печать с надписью «ПО ПРАВДЕ» и три сушёные мандариновые корки. На дне записка: «Если начальство просит подписать то, чего нет, — подпишите сначала себе. Н.»",
      effects: { curiosity: 1, care: 1 },
      flags: { secretDrawer: true, ninaTrust: true },
      relationship: { nina: 1 }
    },
    archive: {
      mark: "АРХИВНАЯ КАРТОЧКА",
      title: "Личное дело стажёра",
      short: "Пустая характеристика, которую велено заполнить не раньше последнего дня.",
      text: "Вы выдвигаете карточку «ЛД-31/12». Внутри — пустой лист с заголовком «Характеристика» и приписка: «Заполнять не раньше последнего дня. Человек может измениться. Н.» На обороте — девять пустых строчек.",
      effects: { curiosity: 2 },
      flags: { secretFile: true, ninaTrust: true },
      relationship: { nina: 1 }
    },
    calendar: {
      mark: "КАЛЕНДАРЬ",
      title: "31-е, обведённое дважды",
      short: "После полуночи не расходиться. Чай уже поставлен.",
      text: "На декабрьской странице 31-е обведено дважды — красным и простым карандашом. На обороте листа: «После полуночи не расходиться. Чай уже поставлен. Комната с печью». Почерк принадлежит сразу четырём людям.",
      effects: { care: 1, ingenuity: 1 },
      flags: { secretCalendar: true },
      relationship: { varga: 1, fedya: 1 }
    }
  };

  function renderOffice() {
    state.phase = "office";
    const c = currentCase();
    setMusicThemeForScreen("office");
    showScreen("office");
    officeScroll.scrollTop = 0;
    const currentArtDay = officeArtWrap.dataset.day;
    if (!officeArtWrap.innerHTML.trim() || currentArtDay !== String(state.day)) {
      officeArtWrap.innerHTML = ART.officeScene(state.day);
      officeArtWrap.dataset.day = String(state.day);
    }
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
      { kicker: "СМЕНА НАЧАЛАСЬ", message: "Первое дело ждёт на столе. Кабинет можно осмотреть." },
      { kicker: "СМЕНА ПРОДОЛЖАЕТСЯ", message: "Следующее дело уже на столе. Кабинет можно осмотреть." },
      { kicker: "ПОСЛЕДНЕЕ ДЕЛО СМЕНЫ", message: "Осталось последнее дело. Потом — переход." }
    ][localIndex] || { kicker: "СМЕНА ИДЁТ", message: "Дело ждёт на столе. Кабинет можно осмотреть." };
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
    $$("[data-secret]").forEach((button) => {
      const found = state.secrets.some((s) => s.id === button.dataset.secret);
      button.classList.toggle("found", found);
      button.setAttribute("aria-label", found ? `Найдено: ${SECRETS[button.dataset.secret]?.title || "записка"}` : button.getAttribute("aria-label") || "Осмотреть");
    });
    app.dataset.phase = "office";
    saveState();
  }

  function handleSecret(id) {
    const secret = SECRETS[id];
    if (!secret) return;
    const already = state.secrets.find((s) => s.id === id);
    if (!already) {
      state.secrets.push({ id, mark: secret.mark, title: secret.title, short: secret.short, day: state.day });
      Object.entries(secret.effects || {}).forEach(([key, value]) => {
        state.scores[key] = (state.scores[key] || 0) + value;
      });
      Object.entries(secret.relationship || {}).forEach(([key, value]) => {
        state.relationships[key] = (state.relationships[key] || 0) + value;
      });
      Object.assign(state.flags, secret.flags || {});
      saveState();
      $$("[data-secret]").forEach((button) => {
        if (button.dataset.secret === id) button.classList.add("found");
      });
      AUDIO.sfx(id === "drawer" ? "drawer" : "paper");
      flash();
    } else {
      AUDIO.sfx("page");
    }
    openSheet({
      kicker: already ? "ЗАПИСКА УЖЕ НАЙДЕНА" : "НАЙДЕНО В КАБИНЕТЕ",
      title: secret.title,
      html: `<p>${escapeHTML(secret.text)}</p><p style="margin-top:12px;color:var(--burgundy);font-family:var(--mono);font-size:8px">ЗАПИСЬ ДОБАВЛЕНА В ЖУРНАЛ РЕШЕНИЙ</p>`,
      buttons: [{ label: "Вернуться к столу", primary: true }]
    });
  }

  /* ---------- case ---------- */
  /* ---------- усталость от сверки ---------- */
  const FATIGUE_NOTES = [
    "Глаза устали. Буквы ещё читаются, но уже не так охотно.",
    "Строки начали плыть. Возьмите перерыв, пока не пропустили мелочь.",
    "Вы перечитали одну и ту же строку дважды. Пора отвести взгляд."
  ];
  const WRONG_AUDIT = [
    "Не то. Посмотрите ещё раз: одна бумага не дружит с другой.",
    "Мимо. Читайте графы, а не подписи.",
    "Не сходится. Сверьте числа, даты и то, что между строк."
  ];

  function applyFatigueUI() {
    const level = ephemeral.fatigue >= 7 ? 2 : ephemeral.fatigue >= 4 ? 1 : 0;
    screenCase.classList.toggle("fatigue-1", level === 1);
    screenCase.classList.toggle("fatigue-2", level >= 2);
    const chip = $("#case-fatigue");
    const rest = $("#btn-case-rest");
    if (chip) {
      chip.hidden = level === 0;
      chip.textContent = level >= 2 ? "Пелена перед глазами" : "Глаза устали";
    }
    if (rest) rest.hidden = level === 0;
  }

  function resetFatigue(silent) {
    ephemeral.fatigue = 0;
    ephemeral.fatigueCase = currentCase().id;
    applyFatigueUI();
    if (!silent) toast("Вы отводите взгляд от бумаг. Секунда тишины — и буквы снова на месте.", "ПЕРЕРЫВ");
  }

  function addFatigue(points, silent) {
    const c = currentCase();
    if (ephemeral.fatigueCase !== c.id) {
      ephemeral.fatigueCase = c.id;
      ephemeral.fatigue = 0;
    }
    const before = ephemeral.fatigue;
    ephemeral.fatigue += points;
    applyFatigueUI();
    if (silent) return;
    if (before < 4 && ephemeral.fatigue >= 4) toast(FATIGUE_NOTES[0], "ГЛАЗА УСТАЛИ");
    else if (before < 7 && ephemeral.fatigue >= 7) toast(FATIGUE_NOTES[1], "ПЕЛЕНА ПЕРЕД ГЛАЗАМИ");
    else if (before < 10 && ephemeral.fatigue >= 10) toast(FATIGUE_NOTES[2], "ГЛАЗА УСТАЛИ");
  }

  function restEyes() {
    openSheet({
      kicker: "ПЕРЕРЫВ · ГЛАЗА",
      title: "Посмотреть в окно",
      html: `<p>За окном идёт снег. Кто-то во дворе лепит снеговика и, кажется, спорит с ним о чём-то важном.</p>
        <p>Вы отводите взгляд от бумаг. Строки перестают плыть.</p>`,
      buttons: [
        { label: "Вернуться к делу", primary: true, action: () => resetFatigue() }
      ]
    });
  }

  function openCase() {
    state.phase = "case";
    saveState();
    showScreen("case");
    caseScroll.scrollTop = 0;
    resetFatigue(true);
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
          <p>К бумаге можно принюхаться, посмотреть её на свет и перевернуть. Иногда там есть пометка.</p>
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
            <p>В деле есть бумага, которая не дружит с остальными. Найдите, где именно.</p>
            <button class="inspect-action" type="button" data-audit="${c.id}">
              <svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>
              ${escapeHTML(c.audit.label)}
            </button>
          </div>`
      : "";
    const asked = state.interview[c.id] || [];
    const interviewMarkup = c.interview && c.interview.questions && c.interview.questions.length
      ? `<div class="inspect-slip interview-slip">
          <span class="mono">${escapeHTML(c.interview.label || "УТОЧНИТЬ НА МЕСТЕ")}</span>
          <p>${escapeHTML(c.interview.note || "")}</p>
          <div class="ask-chips">${c.interview.questions.map((question) => `<button class="ask-chip${asked.includes(question.id) ? " is-asked" : ""}" type="button" data-ask="${escapeHTML(question.id)}">${escapeHTML(question.q)}</button>`).join("")}</div>
        </div>`
      : "";
    const lockedNote = allStudied ? "" : `<div class="options-locked-note" id="options-locked-note">
      <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 10v6M12 7.2v.2"/></svg>
      <span>Прежде чем ставить печать, откройте все бумаги. Хотя бы для вида.</span>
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
        <div class="case-section-head"><span class="mono">РЕШЕНИЕ · ПЕЧАТЬ</span><span>${allStudied ? "можно ставить" : "нужно изучить всё"}</span></div>
        <h2 class="decision-question">${escapeHTML(c.question)}</h2>
        <div class="options-stack">${optionsMarkup}</div>
        ${lockedNote}
        <p class="case-fineprint">Решение вступит в силу сразу после печати. Отменить его будет нельзя — только жить с ним дальше.</p>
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
    addFatigue(isFirstRead ? 1 : 0, !isFirstRead);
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

  function renderDocument(doc) {
    $("#document-viewer-title").textContent = `${doc.kind} · № ${doc.number}`;
    $("#btn-zoom-document").textContent = "Крупнее";
    documentStage.innerHTML = `<article class="document-paper" id="active-document-paper">
      <header class="document-head">
        <div class="document-org">Управление по делам<br>наступающего года<br><span style="opacity:.65">отдел переноса незавершённого</span></div>
        <div class="document-no">№ ${escapeHTML(doc.number)}<br>${escapeHTML(doc.date)}</div>
      </header>
      <div class="document-kind">${escapeHTML(doc.kind)}</div>
      <h1 class="document-title">${escapeHTML(doc.title)}</h1>
      ${documentFieldsMarkup(doc.fields)}
      ${documentBodyMarkup(doc)}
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
      </article>`).join("");
    compareStage.scrollTop = 0;
    showLayer(compareLayer);
    addFatigue(1);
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
      buttons: c.audit.options.map((option) => ({
        label: option.text,
        action: () => answerAudit(c.id, option.id)
      }))
    });
  }

  function answerAudit(caseId, optionId) {
    const c = DATA.cases.find((item) => item.id === caseId);
    if (!c || !c.audit) return;
    if (c.audit.correct !== optionId) {
      AUDIO.sfx("click");
      addFatigue(2);
      const sheetEl = $("#sheet");
      if (sheetEl) {
        sheetEl.classList.remove("sheet-shake");
        void sheetEl.offsetWidth;
        sheetEl.classList.add("sheet-shake");
      }
      toast(WRONG_AUDIT[Math.floor(Math.random() * WRONG_AUDIT.length)], "СВЕРКА НЕ СОШЛАСЬ");
      setTimeout(() => openAudit(caseId), 380);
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
      html: `<p>${escapeHTML(option.hint)}</p>
        <div style="display:flex;justify-content:center;margin:22px 0 8px">
          <span class="document-stamp" style="font-size:12px;min-width:124px;padding:10px;transform:rotate(-4deg)">${escapeHTML(option.stamp)}</span>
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
      buttons: c.followup.options.map((option) => ({
        label: option.label,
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
    transitionLayer.classList.remove("is-finale");
    transitionLayer.hidden = false;
    $("#transition-kicker").textContent = "СМЕНА ЗАКОНЧЕНА";
    const currentDay = nextDay - 1;
    const flip = $("#calendar-flip");
    flip.hidden = false;
    flip.innerHTML = `
      <div class="calendar-page calendar-front">
        <span class="calendar-month">ДЕКАБРЬ</span>
        <span class="calendar-day">${currentDay === 1 ? "29" : "30"}</span>
        <span class="calendar-note">снег · ветер · незавершённое</span>
      </div>
      <div class="calendar-page calendar-back">
        <span class="calendar-month">ДЕКАБРЬ</span>
        <span class="calendar-day">${nextDay === 2 ? "30" : "31"}</span>
        <span class="calendar-note">смена продолжается</span>
      </div>`;
    $("#transition-title").textContent = nextDay === 2 ? "День второй" : "День третий";
    $("#transition-subtitle").textContent = DATA.dayNames[nextDay];
    $("#btn-transition-continue .btn-main-label").textContent = "Начать смену";
    $("#btn-skip-transition").textContent = "Пропустить переход";
    AUDIO.sfx("page");
    setTimeout(() => AUDIO.sfx("bell"), 420);
    const finish = () => {
      transitionLayer.hidden = true;
      if (typeof onDone === "function") onDone();
    };
    $("#btn-transition-continue").onclick = finish;
    $("#btn-skip-transition").onclick = finish;
  }

  function showFinaleTransition() {
    transitionLayer.hidden = false;
    transitionLayer.classList.add("is-finale");
    $("#transition-kicker").textContent = "КОРИДОР СТАНОВИТСЯ КОРОЧЕ";
    $("#calendar-flip").hidden = true;
    $("#transition-title").textContent = "Вас здесь ждали.";
    $("#transition-subtitle").textContent = "дверь, которой нет на плане";
    $("#btn-transition-continue .btn-main-label").textContent = "Войти в комнату";
    $("#btn-skip-transition").textContent = "Пропустить";
    AUDIO.sfx("letter");
    const finish = () => {
      transitionLayer.hidden = true;
      enterFinale();
    };
    $("#btn-transition-continue").onclick = finish;
    $("#btn-skip-transition").onclick = finish;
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
      : state.finale.giftOpened && state.finale.itemsRevealed >= 3
        ? "ПОСМОТРЕТЬ ПОДАРОК"
        : "ОТКРЫТЬ ПОДАРОК";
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
    const hint = $("#finale-hint");
    const finalActions = $("#finale-actions");
    if (state.finale.finished) {
      kicker.textContent = "1 января · 00:45";
      title.textContent = "С наступающим.";
      text[1].textContent = "Письмо можно перечитать, коробку — открыть снова. Комната останется здесь, пока вы не решите уйти.";
      hint.textContent = "Стажировка зачтена. Спасибо, что не превратили людей в графы.";
      finalActions.hidden = false;
      return;
    }
    finalActions.hidden = true;
    if (state.finale.letterOpened && state.finale.giftOpened && state.finale.itemsRevealed > 0) {
      kicker.textContent = "1 января · 00:45";
      title.textContent = "Всё уже ваше.";
      text[1].textContent = "За окном идёт снег, печь дышит, а где-то в коридоре часы наконец показывают верное время.";
      hint.textContent = "Можно остаться на минуту. Или открыть всё заново.";
    } else if (state.finale.letterOpened) {
      kicker.textContent = "1 января · 00:45";
      title.textContent = "Теперь — подарок.";
      text[1].textContent = "Коробка стоит на столе и терпеливо ждёт. На крышке — ваш рабочий номер, написанный от руки.";
      hint.textContent = "Коснитесь коробки с бантом.";
    } else {
      kicker.textContent = "1 января · 00:45";
      title.textContent = "Вас здесь ждали.";
      text[1].textContent = "В комнате пахнет печью, мандаринами и бумагой. На столе — конверт и коробка с бантом.";
      hint.textContent = "Коснитесь конверта.";
    }
  }

  /* ---------- final letter ---------- */
  function selectMemories() {
    const priority = [
      ["asyaMinutesSaved", "asya"], ["asyaMinutesRefused", "asya"], ["minutesRecounted", "asya"], ["minutesFund", "asya"],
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
    items.push({ cls: "letter-salutation", text: "Младший регистратор, рабочее место 31/12." });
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
    AUDIO.sfx("letter");
    if (wasOpened || prefersReduced()) {
      revealLetterAll(false);
    } else {
      revealLetterGradually(lines);
    }
  }

  function revealLetterGradually(lines) {
    let index = 0;
    const stage = letterLayer.querySelector(".letter-stage");
    const reveal = () => {
      if (index >= lines.length) {
        finishLetterReveal();
        return;
      }
      const line = lines[index];
      line.classList.add("is-visible");
      // Прокручиваем только когда строка подходит к нижнему краю: конверт и начало письма остаются видны.
      const stageRect = stage.getBoundingClientRect();
      const lineRect = line.getBoundingClientRect();
      if (lineRect.bottom > stageRect.bottom - 150) {
        const delta = lineRect.bottom - (stageRect.bottom - 200);
        stage.scrollTo({ top: stage.scrollTop + delta, behavior: prefersReduced() ? "auto" : "smooth" });
      }
      if (index % 3 === 0) AUDIO.sfx("page");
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
    if (fromSkip) {
      letterLayer.querySelector(".letter-stage").scrollTo({ top: letterLayer.querySelector(".letter-stage").scrollHeight, behavior: prefersReduced() ? "auto" : "smooth" });
      AUDIO.sfx("page");
    }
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
    $("#finale-copy").querySelector("h2").textContent = "Теперь — подарок.";
    if (firstTime) {
      AUDIO.sfx("success");
      toast("Письмо прочитано. Подарок больше не ждёт.", "ЛИЧНО В РУКИ");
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
  function keepsakeScores() {
    const f = state.flags;
    const hasSecret = (id) => state.secrets.some((s) => s.id === id);
    const score = { postcard: 0, bell: 0, snowflake: 0 };
    // Открытка: помощь Асе + письмо, которое дошло или было сохранено.
    const asyaHelped = f.asyaMinutesSaved || f.asyaAppealAccepted || f.asyaLetterTaken
      || f.letterReadEarly || f.asyaChoiceRespected;
    const letterWithAsya = f.letterSaved || f.letterIdentified || f.letterDelivered
      || f.letterReadEarly || f.letterOnTime || f.letterRetrieved || f.asyaLetterTaken;
    if (asyaHelped && letterWithAsya) {
      if (f.asyaMinutesSaved) score.postcard += 2;
      if (f.asyaAppealAccepted) score.postcard += 2;
      if (f.asyaLetterTaken) score.postcard += 2;
      if (f.asyaChoiceRespected) score.postcard += 2;
      if (f.letterReadEarly) score.postcard += 1;
      if (f.letterOnTime) score.postcard += 1;
      if (f.letterDelivered) score.postcard += 1;
      if (f.letterRetrieved) score.postcard += 1;
      if (f.minutesRecounted) score.postcard += 1;
      if (f.letterArchivedByRequest) score.postcard += 1;
    }
    // Колокольчик: доверие архива, секреты и работа с делом.
    if (f.ninaTrust) score.bell += 2;
    if (hasSecret("drawer")) score.bell += 2;
    if (hasSecret("archive")) score.bell += 2;
    if (hasSecret("clock")) score.bell += 1;
    if (f.archiveFixed) score.bell += 1;
    if (f.archiveHonest) score.bell += 1;
    if (f.archiveNinthLeft) score.bell += 1;
    if (f.orderChallenged || f.orderRegistered) score.bell += 1;
    // Снежинка: дело снеговика.
    if (f.snowmanDayOff || f.snowmanRemote || f.snowmanSeasonal) score.snowflake += 3;
    if (f.snowmanRefused) score.snowflake = Math.max(0, score.snowflake - 1);
    const order = [["postcard", 1], ["bell", 2], ["snowflake", 3]];
    let best = { id: "tea", score: 0 };
    order.forEach(([id]) => {
      if (score[id] > best.score) best = { id, score: score[id] };
    });
    return best.id;
  }

  function chooseGifts() {
    const trait = topTrait();
    const primaryId = DATA.traits[trait].gift;
    const keepsakeId = keepsakeScores();
    const choice = state.flags.finalChoice || (state.flags.finalKey ? "key" : state.flags.finalSeeds ? "seeds" : "ticket");
    const futureId = choice === "key" ? "key" : choice === "seeds" ? "seeds" : "ticket";
    return [DATA.gift.items[primaryId], DATA.gift.items[keepsakeId], DATA.gift.items[futureId]].filter(Boolean);
  }

  function giftCardMarkup(item, index) {
    return `<article class="gift-item" data-gift-index="${index}">
      <div class="gift-item-head">
        <div class="gift-icon-wrap">${ART.giftIcon(item.illustration)}</div>
        <div class="gift-item-heading">
          <span class="gift-item-kicker">${escapeHTML(item.kicker)} · ${String(index + 1).padStart(2, "0")}</span>
          <span class="gift-item-title">${escapeHTML(item.name)}</span>
          <span class="gift-item-short">${escapeHTML(item.short)}</span>
        </div>
      </div>
      <p class="gift-item-story">${escapeHTML(item.story)}</p>
      <p class="gift-item-why">${escapeHTML(item.why)}</p>
    </article>`;
  }

  function openGift() {
    if (!state.finale.letterOpened) {
      toast("Сначала прочитайте письмо.", "ПОДАРОК ЖДЁТ");
      return;
    }
    clearLayerTimers();
    giftLayer.hidden = false;
    giftBoxVisual.classList.remove("is-open");
    giftItemsEl.innerHTML = "";
    giftOutro.hidden = true;
    giftIntro.textContent = DATA.gift.intro;
    const items = chooseGifts();
    const stored = Number(state.finale.itemsRevealed) || 0;
    const preRevealed = state.flags.parcelOpened ? 1 : 0;
    const revealed = clamp(Math.max(stored, preRevealed), 0, 3);
    if (revealed > stored) {
      state.finale.itemsRevealed = revealed;
      saveState();
    }
    if (preRevealed && revealed < 3) {
      giftIntro.textContent = "Одна вещь уже знакома вам по посылке. Остальные две всё ещё в бумаге.";
    }
    btnOpenGift.hidden = revealed >= 3;
    btnOpenGift.disabled = false;
    btnOpenGift.querySelector(".btn-main-label").textContent = revealed > 0 ? "Продолжить распаковку" : "Развернуть подарок";
    if (revealed > 0) giftBoxVisual.classList.add("is-open");
    for (let i = 0; i < revealed && i < items.length; i++) {
      giftItemsEl.insertAdjacentHTML("beforeend", giftCardMarkup(items[i], i));
    }
    if (revealed >= 3) {
      giftOutro.hidden = false;
      giftIntro.textContent = "Все три вещи уже на столе. Бумага ещё пахнет мандарином.";
    }
    giftLayer.querySelector(".gift-stage").scrollTop = 0;
    AUDIO.sfx("page");
    saveState();
  }

  function revealGiftItems() {
    const items = chooseGifts();
    const start = clamp(Number(state.finale.itemsRevealed) || 0, 0, 3);
    if (start >= items.length) {
      giftOutro.hidden = false;
      return;
    }
    btnOpenGift.hidden = true;
    giftBoxVisual.classList.add("is-open");
    giftIntro.textContent = "Коробка открывается без сопротивления, будто ждала именно ваши руки.";
    state.finale.giftOpened = true;
    saveState();
    AUDIO.sfx("wrap");
    const revealOne = (index) => {
      if (index >= items.length) {
        state.finale.itemsRevealed = 3;
        saveState();
        giftOutro.hidden = false;
        giftIntro.textContent = "Все три вещи уже на столе. Бумага ещё пахнет мандарином.";
        updateFinaleCopy();
        $("#gift-room-tag").textContent = "ПОСМОТРЕТЬ ПОДАРОК";
        AUDIO.sfx("success");
        return;
      }
      giftItemsEl.insertAdjacentHTML("beforeend", giftCardMarkup(items[index], index));
      state.finale.itemsRevealed = index + 1;
      saveState();
      AUDIO.sfx(index === 2 ? "bell" : "gift");
      const card = giftItemsEl.lastElementChild;
      if (card) card.scrollIntoView({ behavior: prefersReduced() ? "auto" : "smooth", block: "center" });
      const timer = setTimeout(() => revealOne(index + 1), prefersReduced() ? 80 : 900);
      ephemeral.giftTimers.push(timer);
    };
    revealOne(start);
  }

  function closeGift() {
    clearLayerTimers();
    hideLayer(giftLayer);
    updateFinaleCopy();
    renderFinaleObjectsOnly();
  }

  function renderFinaleObjectsOnly() {
    const giftButton = $("#btn-gift");
    giftButton.disabled = !state.finale.letterOpened;
    $("#gift-room-tag").textContent = !state.finale.letterOpened
      ? "СНАЧАЛА ПИСЬМО"
      : state.finale.itemsRevealed >= 3
        ? "ПОСМОТРЕТЬ ПОДАРОК"
        : "ОТКРЫТЬ ПОДАРОК";
    $("#btn-letter").querySelector(".room-object-tag").textContent = state.finale.letterOpened ? "ПЕРЕЧИТАТЬ ПИСЬМО" : "ПИСЬМО";
  }

  function finishGift() {
    state.finale.finished = true;
    state.finale.giftOpened = true;
    if (state.finale.itemsRevealed < 3) state.finale.itemsRevealed = 3;
    saveState();
    hideLayer(giftLayer);
    updateFinaleCopy();
    renderFinaleObjectsOnly();
    screenFinale.classList.toggle("letter-taken", !!state.finale.letterOpened);
    AUDIO.sfx("bell");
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

  function bindEvents() {
    $("#btn-start").addEventListener("click", () => {
      AUDIO.sfx("click");
      if (savedGame && savedGame.started) resumeGame();
      else openOffer();
    });
    $("#btn-start-new").addEventListener("click", requestReset);
    $("#btn-accept").addEventListener("click", acceptInternship);
    $$('[data-close="offer"]').forEach((el) => el.addEventListener("click", closeOffer));
    $$('[data-close="sheet"]').forEach((el) => el.addEventListener("click", closeSheet));

    $("#btn-sound").addEventListener("click", openSettings);
    $("#btn-menu").addEventListener("click", openMenu);
    $("#btn-room-menu").addEventListener("click", openMenu);
    $("#btn-journal").addEventListener("click", openJournal);
    $("#btn-office-rules").addEventListener("click", openRules);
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
    $("#btn-close-document").addEventListener("click", closeDocument);
    $("#btn-close-compare").addEventListener("click", closeCompare);
    $("#btn-zoom-document").addEventListener("click", () => {
      const paper = $("#active-document-paper");
      if (!paper) return;
      const zoomed = paper.classList.toggle("is-zoomed");
      $("#btn-zoom-document").textContent = zoomed ? "Обычный" : "Крупнее";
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

    $$("[data-secret]").forEach((button) => {
      button.addEventListener("click", () => handleSecret(button.dataset.secret));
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
      if (event.key !== "Escape") return;
      if (!confirmLayer.hidden) {
        hideLayer(confirmLayer);
        ephemeral.confirmAction = null;
      } else if (!documentLayer.hidden) closeDocument();
      else if (!compareLayer.hidden) closeCompare();
      else if (!letterLayer.hidden) closeLetter();
      else if (!giftLayer.hidden) closeGift();
      else if (!sheetLayer.hidden) closeSheet();
      else if (!offerLayer.hidden) closeOffer();
    });

    document.addEventListener("visibilitychange", () => {
      if (!AUDIO.started || !AUDIO.ctx) return;
      if (document.hidden) AUDIO.ctx.suspend().catch(() => {});
      else AUDIO.ctx.resume().catch(() => {});
    });

    const scene = $("#office-scene");
    if (scene) {
      scene.addEventListener("pointermove", (event) => {
        if (event.pointerType !== "mouse" || prefersReduced()) return;
        const rect = scene.getBoundingClientRect();
        const x = clamp((event.clientX - rect.left) / rect.width, 0, 1) - 0.5;
        const y = clamp((event.clientY - rect.top) / rect.height, 0, 1) - 0.5;
        officeArtWrap.style.transform = `translate(${x * -5}px, ${y * -3}px) scale(1.012)`;
      });
      scene.addEventListener("pointerleave", () => {
        officeArtWrap.style.transform = "";
      });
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
    if (AUDIO.started) syncAudioForPhase();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
