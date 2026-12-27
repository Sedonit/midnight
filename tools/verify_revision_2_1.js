#!/usr/bin/env node
/* Проверка сценарной логики редакции 2.1 на бумаге (без браузера).
   Запуск: node tools/verify_revision_2_1.js
   Источник правил: tools/build_bible_v2.js (D, V21, md) и tools/v21_walkthroughs.js. */

const { D, V21, md } = require("./build_bible_v2.js");
const { playthroughs, secretsCatalog } = require("./v21_walkthroughs.js");

const errors = [];
const warnings = [];
function err(msg) { errors.push(msg); }

const SECRETS = {
  clock: { effects: { curiosity: 2 }, relationship: { nina: 1 }, flags: { clockSecret: true } },
  drawer: { effects: { curiosity: 1, care: 1 }, relationship: { nina: 1 }, flags: { secretDrawer: true, ninaTrust: true } },
  archive: { effects: { curiosity: 2 }, relationship: { nina: 1 }, flags: { secretFile: true, ninaTrust: true } },
  calendar: { effects: { care: 1, ingenuity: 1 }, relationship: { varga: 1, fedya: 1 }, flags: { secretCalendar: true } }
};

function optionAvailable(option, state) {
  if (typeof option.showIf === "function" && !option.showIf(state)) return false;
  if (option.requiresFlag && !state.flags[option.requiresFlag]) return false;
  return true;
}

function makeState() {
  return {
    scores: { care: 0, principle: 0, curiosity: 0, ingenuity: 0 },
    relationships: { varga: 0, fedya: 0, asya: 0, nina: 0 },
    flags: {},
    secrets: [],
    journal: []
  };
}

function simulate(plan) {
  const state = makeState();
  const trace = [];
  for (const sid of plan.secrets || []) {
    const s = SECRETS[sid];
    if (!s) { err(`[${plan.name}] неизвестный секрет ${sid}`); continue; }
    state.secrets.push({ id: sid });
    for (const [k, v] of Object.entries(s.effects)) state.scores[k] += v;
    for (const [k, v] of Object.entries(s.relationship)) state.relationships[k] += v;
    Object.assign(state.flags, s.flags);
  }
  for (const c of D.cases) {
    const step = { case: c.id, checks: [], found: [], option: null, optionFlags: [], available: true };
    if ((plan.inspect || []).includes(c.id) && c.inspect) {
      step.checks.push("осмотр: " + c.inspect.label);
      if (c.inspect.flag) { state.flags[c.inspect.flag] = true; step.found.push(c.inspect.flag); }
    }
    if ((plan.audit || []).includes(c.id) && c.audit) {
      step.checks.push("сверка: " + c.audit.label);
      if (c.audit.flag) { state.flags[c.audit.flag] = true; step.found.push(c.audit.flag); }
    }
    const optionId = plan.choices[c.id];
    const option = (c.options || []).find((o) => o.id === optionId);
    if (!option) { err(`[${plan.name}] дело ${c.id}: вариант ${optionId} не найден`); step.available = false; trace.push(step); continue; }
    if (!optionAvailable(option, state)) {
      err(`[${plan.name}] дело ${c.id}: вариант ${optionId} недоступен (нужны флаги/условия)`);
      step.available = false;
    }
    step.option = option.id;
    step.optionLabel = option.label;
    step.optionFlags = (option.flags || []).slice();
    for (const [k, v] of Object.entries(option.effects || {})) state.scores[k] += v;
    for (const [k, v] of Object.entries(option.relationship || {})) state.relationships[k] += v;
    for (const f of option.flags || []) state.flags[f] = true;
    trace.push(step);
  }
  const lastCase = D.cases[D.cases.length - 1];
  const follow = lastCase.followup.options.find((o) => o.id === plan.followup);
  if (!follow) err(`[${plan.name}] вторая графа ${plan.followup} не найдена`);
  else for (const f of follow.flags || []) state.flags[f] = true;

  const ending = V21.determineEnding(state);
  const ps = V21.choosePS(state, ending);
  const memories = V21.selectMemories(state);
  const gift = state.flags.finalKey ? "key" : state.flags.finalSeeds ? "seeds" : state.flags.finalTicket ? "ticket" : null;
  const foundFlags = Object.keys(state.flags).filter((f) => state.flags[f]).sort();
  // «Что вы не заметили»: максимум 2 пропущенные проверки, приоритет 001 -> 009
  const missed = [];
  for (const c of D.cases) {
    for (const f of c.findings || []) {
      if (!state.flags[f.flag] && missed.length < 2) missed.push({ case: c.id, flag: f.flag, line: f.missed });
    }
  }
  return { state, trace, ending, ps, memories, gift, foundFlags, missed, followup: plan.followup };
}

/* ---------- 1. Целостность данных и флагов ---------- */
const flagOrigin = new Map();
const flagRead = new Map();
const flagEffect = new Map();
function addOrigin(flag, place) { if (!flag) return; if (!flagOrigin.has(flag)) flagOrigin.set(flag, []); flagOrigin.get(flag).push(place); }
function addRead(flag, place) { if (!flag) return; if (!flagRead.has(flag)) flagRead.set(flag, []); flagRead.get(flag).push(place); }

for (const c of D.cases) {
  if (c.inspect && c.inspect.flag) addOrigin(c.inspect.flag, `${c.id}:осмотр`);
  if (c.inspect && c.inspect.flag) addRead(c.inspect.flag, `${c.id}:осмотр`);
  if (c.audit) {
    if (!c.audit.options.some((o) => o.id === c.audit.correct)) err(`Дело ${c.id}: верный ответ сверки не найден`);
    if (!c.audit.flag) err(`Дело ${c.id}: у сверки нет флага`);
    else { addOrigin(c.audit.flag, `${c.id}:сверка`); addRead(c.audit.flag, `${c.id}:сверка`); }
  }
  for (const o of c.options || []) {
    for (const f of o.flags || []) addOrigin(f, `${c.id}:${o.id}`);
    if (o.requiresFlag) addRead(o.requiresFlag, `${c.id}:${o.id}`);
    if (typeof o.showIf === "function") {
      for (const m of o.showIf.toString().matchAll(/flags\.([A-Za-z0-9_]+)/g)) addRead(m[1], `${c.id}:${o.id}:showIf`);
    }
    if (o.flags.includes("finalChoice")) flagEffect.set(o.id, (o.flags.find((f) => f.startsWith("final") && f !== "finalChoice")));
  }
  if (c.followup) for (const o of c.followup.options) for (const f of o.flags || []) addOrigin(f, `${c.id}:вторая графа:${o.id}`);
  for (const f of c.findings || []) addRead(f.flag, `${c.id}:находка`);
}
for (const k of Object.keys(D.letter.memories)) {
  if (!flagOrigin.has(k)) err(`Воспоминание письма ${k} не соответствует ни одному флагу`);
  else addRead(k, "письмо:воспоминание");
}
for (const k of Object.keys(D.letter.leftBehind)) {
  if (!flagOrigin.has(k) && k !== "leaveEmpty") err(`Строка второй графы ${k} не соответствует флагу`);
  else if (flagOrigin.has(k)) addRead(k, "письмо:вторая графа");
}
for (const f of V21.warm) { if (!flagOrigin.has(f)) err(`Теплое решение ${f} не соответствует флагу`); else addRead(f, "концовка:тепло"); }
for (const f of V21.cold) { if (!flagOrigin.has(f)) err(`Холодное решение ${f} не соответствует флагу`); else addRead(f, "концовка:холод"); }
addRead("archiveNinthFound", "концовка:Свидетель");
addRead("asyaD2OrderLoophole", "концовка:Лазейка");
addRead("asyaAppealAccepted", "концовка:Лазейка");
addRead("asyaD2OrderComplied", "концовка:Свидетель");
for (const f of ["finalChoice", "finalKey", "finalSeeds", "finalTicket"]) addRead(f, "финальный подарок");
for (const f of ["parcelWitnessed", "parcelOpened", "asyaD2LetterChoiceGiven", "asyaD2LetterArchivedByRequest"]) addRead(f, "выбор воспоминаний");
for (const f of ["leaveGuilt", "leaveWaiting", "leaveExpectations", "leaveEmpty"]) addRead(f, "письмо:вторая графа");
for (const f of ["ninaTrust", "asyaD2LetterOnTime", "asyaD1MinutesSaved", "snowmanDayOff", "snowmanRemote", "snowmanSeasonal", "letterSaved", "letterIdentified", "fedyaUnited", "fedyaSplit", "asyaD2LetterReadEarly", "asyaD2LetterRetrieved", "asyaD2OrderChallenged", "asyaD2OrderRegistered", "archiveFixed", "archiveHonest", "archiveNinthLeft"]) addRead(f, "выбор воспоминаний/финал");

/* Удалённые/запрещённые имена флагов */
const forbidden = ["asyaChoiceRespected", "asyaD2LetterChoiceRespected", "snowmanCardMismatch", "promiseConflictFound", "minutesChecked", "asyaHelped"];
for (const bad of forbidden) {
  if (flagOrigin.has(bad)) err(`Запрещённый/устаревший флаг установлен: ${bad}`);
  if (md.includes("`" + bad + "`") && !md.includes("удал") && !md.includes("Замена")) warnings.push(`Упоминание старого флага ${bad} в библии — проверить контекст`);
}
for (const [flag, places] of flagOrigin) {
  if (!flagRead.has(flag)) err(`Флаг ${flag} нигде не читается (устанавливается: ${places.join(", ")})`);
}
for (const [flag, places] of flagRead) {
  if (!flagOrigin.has(flag)) err(`Чтение несуществующего флага ${flag}: ${places.join(", ")}`);
}
/* showIf 005 опирается на letterArchived — проверить, что он установлен */
for (const c of D.cases) for (const o of c.options || []) {
  if (typeof o.showIf === "function") {
    for (const m of o.showIf.toString().matchAll(/flags\.([A-Za-z0-9_]+)/g)) {
      if (!flagOrigin.has(m[1])) err(`showIf ${c.id}:${o.id} ссылается на несуществующий флаг ${m[1]}`);
    }
  }
}

/* 004: хронология и исходы */
const c004 = D.cases.find((c) => c.id === "004");
const b44a = c004.documents.find((d) => d.title.includes("44-А"));
const b44b = c004.documents.find((d) => d.title.includes("44-Б"));
const doc44v = c004.documents.find((d) => d.title === "О регистрации обещаний");
function docText(d) { return JSON.stringify(d.fields || []) + " " + (d.body || []).join(" "); }
const b44v = doc44v;
if (!/23:59/.test(docText(b44a)) || !/до наступления 1 января/.test(docText(b44a))) err("44-А: нет срока «до наступления 1 января, 23:59»");
if (/после 00:00/.test(docText(b44a))) err("44-А: осталось «после 00:00»");
if (!/с 00:00/.test(docText(b44b))) err("44-Б: нет срока «с 00:00»");
if (!/ровно в 00:00/.test(docText(b44v))) err("44-В: нет «ровно в 00:00»");
const f004 = c004.options.map((o) => (o.flags || []).join("+")).sort().join(",");
for (const f of ["fedyaBoth", "fedyaSplit", "fedyaUnited", "fedyaCancelled"]) if (!c004.options.some((o) => (o.flags || []).includes(f))) err(`004: нет исхода ${f}`);
if (!c004.options.find((o) => o.id === "004-cancel").journal.includes("44-А")) err("004-cancel: не сказано, какое обещание аннулируется");
if (!c004.options.find((o) => o.id === "004-split").requiresFlag === "promisesChecked") err("004-split: нет зависимости от promisesChecked");
void f004;

/* 008: восьмая/девятая */
const c008 = D.cases.find((c) => c.id === "008");
const d008 = c008.documents[0];
if (!/13:55/.test(docText(d008)) || !/до поступления распоряжения/.test(docText(d008))) err("008: в личном деле нет записи 13:55 до 12-Б");
if (!/действительно пуста/.test(docText(d008))) err("008: не сказано, что девятая строка действительно пуста");
if (/выберет ключ/.test(JSON.stringify(d008))) err("008: осталась фраза «выберет ключ»");
for (const id of ["008-fix", "008-honest", "008-ninth", "008-strict"]) if (!c008.options.some((o) => o.id === id)) err(`008: нет решения ${id}`);
if (!c008.options.find((o) => o.id === "008-ninth").requiresFlag === "archiveNinthFound") err("008-ninth: нет зависимости от archiveNinthFound");
if (!/13:55/.test(JSON.stringify(c008.audit)) || !/действительно пуста/.test(JSON.stringify(c008.audit))) err("008: сверка не описывает 8-ю/9-ю");
if (!/archiveInk/.test(String(c008.inspect.flag))) err("008: осмотр не ставит archiveInk");

/* 007: жетон и времена */
const c007 = D.cases.find((c) => c.id === "007");
const d007 = c007.documents[0];
if (!/07:40/.test(docText(d007)) || !/10:05/.test(docText(d007))) err("007: не разведены 07:40 (склад) и 10:05 (дело)");
if (!/жетон/.test(JSON.stringify(c007.documents))) err("007: нет жетона-предвестника");
const grandma = c007.documents.find((d) => d.title === "Для бабушки");
if (/книгу вернули/.test(docText(grandma))) err("007: записка бабушке утверждает возврат книги");
if (!/Не ругайся заранее/.test(docText(grandma))) err("007: записка бабушке потеряла нейтральную формулировку");

/* 006: полномочия */
const c006 = D.cases.find((c) => c.id === "006");
const comply = c006.options.find((o) => o.id === "006-comply");
if (/Подписать распоряжение/.test(comply.label)) err("006-comply: осталось «Подписать распоряжение»");
if (!/Исполнить распоряжение/.test(comply.label)) err("006-comply: нет «Исполнить распоряжение»");
if (!/Варвара/.test(comply.journal)) err("006-comply: не сказано, кто подписывает распоряжение");

/* 005: отказ */
const c005 = D.cases.find((c) => c.id === "005");
if (/сама отказалась/.test(JSON.stringify(c005.options))) err("005: осталось утверждение «Ася сама отказалась»");
if (!c005.options.find((o) => o.id === "005-leave").journal.includes("не подан")) err("005-leave: не сказано, что отказ не подан");
if (!(c005.options.find((o) => o.id === "005-ask").flags || []).includes("asyaD2LetterChoiceGiven")) err("005-ask: нет asyaD2LetterChoiceGiven");
if (!(c005.options.find((o) => o.id === "005-give-choice").flags || []).includes("asyaD2LetterChoiceGiven")) err("005-give-choice: нет asyaD2LetterChoiceGiven");

/* 003: доказательность */
const c003 = D.cases.find((c) => c.id === "003");
if (!/почерк/.test(JSON.stringify(c003.audit)) || !/005/.test(JSON.stringify(c003.audit))) err("003: сверка не объясняет почерк/подтверждение в 005");
if (!/4 января/.test(JSON.stringify(c003.documents)) && !/4 января/.test(JSON.stringify(c003.audit))) err("003: не объяснена дата 4 января");

/* Письмо: структура и разделы */
for (const section of ["1. Обращение", "2. Коротко: что вы сделали", "3. Что это показывает", "4. Что вы не заметили", "5. Что осталось открытым", "6. Что вы оставляете", "7. Что мы переносим", "8. Финальная новогодняя формула", "9. P. S."]) {
  if (!md.includes(section)) err(`В библии/ENDING_MATRIX нет раздела письма: ${section}`);
}

/* ---------- 2. Контрольные прохождения ---------- */
const results = playthroughs.map((p) => {
  const r = simulate(p);
  if (r.ending !== p.expected.ending) err(`[${p.name}] концовка ${r.ending}, ожидалась ${p.expected.ending}`);
  if (r.gift !== p.expected.gift) err(`[${p.name}] подарок ${r.gift}, ожидался ${p.expected.gift}`);
  if (r.ps !== p.expected.ps) err(`[${p.name}] P.S. ${r.ps}, ожидался ${p.expected.ps}`);
  for (const m of r.memories) {
    if (m.key === "asyaD2LetterArchivedByRequest" && r.state.flags.asyaD2LetterChoiceGiven) err(`[${p.name}] выбрано воспоминание об архиве, хотя Асе отдано право выбора`);
    if (m.key === "parcelOpened" && r.state.flags.parcelWitnessed) err(`[${p.name}] воспоминание parcelOpened при вскрытии со свидетелем`);
  }
  if (r.missed.length > 2) err(`[${p.name}] в письме больше 2 пропущенных проверок`);
  for (const m of r.missed) if (r.state.flags[m.flag]) err(`[${p.name}] найденное ${m.flag} попало в «что вы не заметили»`);
  return { plan: p, ...r };
});

/* Все три подарка */
const gifts = new Set(results.map((r) => r.gift));
for (const g of ["key", "seeds", "ticket"]) if (!gifts.has(g)) err(`Подарок ${g} не выбран ни в одном прохождении`);

/* ---------- 3. Дополнительные сценарии ---------- */
function basePlan(overrides) {
  const base = JSON.parse(JSON.stringify(playthroughs[0]));
  return Object.assign(base, overrides);
}
function runExtra(name, overrides, check) {
  const plan = basePlan(overrides);
  plan.name = name;
  const r = simulate(plan);
  try { check(r); } catch (e) { err(`[${name}] ${e.message}`); }
  return r;
}

// все проверки пропущены: нет флагов находок, максимум 2 пропуска в письме
const rMissed = runExtra("Все проверки пропущены", {
  inspect: [], audit: [],
  choices: Object.assign({}, playthroughs[4].choices),
  followup: "leave-empty"
}, (r) => {
  const left = r.trace.flatMap((s) => s.found);
  if (left.length) err("при пропущенных проверках найдены флаги: " + left.join(","));
  if (r.ending !== "cold") err("все пропущено + холодные решения должно дать cold");
  if (r.missed.length !== 2 || r.missed[0].case !== "001" || r.missed[1].case !== "002") err("при всех пропущенных первыми должны идти 001 и 002");
});
void rMissed;

// все проверки найдены
runExtra("Все проверки найдены", {}, (r) => {
  const found = new Set(r.trace.flatMap((s) => s.found));
  for (const f of ["asyaBackNote", "snowmanNumberFound", "letterWatermark", "letterRegistrationMissing", "promisesChecked", "asyaWithdrawalFound", "asyaEarlyRequest", "orderUnsigned", "orderDraftBasis", "parcelShaken", "parcelWeightMismatch", "archiveInk", "archiveNinthFound", "lastBlankSecret"]) {
    if (!found.has(f)) err("все проверки найдены, но нет флага " + f);
  }
});

// Ася получила письмо раньше срока (003-keep + 005-deliver)
runExtra("Ранняя выдача", {
  choices: Object.assign({}, playthroughs[0].choices, { "003": "003-keep", "005": "005-deliver" })
}, (r) => {
  if (!r.state.flags.asyaD2LetterDelivered) err("нет asyaD2LetterDelivered");
  if (!r.memories.some((m) => m.key === "asyaD2LetterDelivered")) err("нет воспоминания о ранней выдаче");
});

// Ася оставила письмо в архиве по собственному решению (003-archive + 005-give-choice)
runExtra("Архив по решению Аси", {
  choices: Object.assign({}, playthroughs[0].choices, { "003": "003-archive", "005": "005-give-choice" })
}, (r) => {
  if (!r.state.flags.asyaD2LetterChoiceGiven) err("нет asyaD2LetterChoiceGiven");
  if (!r.state.flags.asyaD2LetterArchivedByRequest) err("нет asyaD2LetterArchivedByRequest");
  const keys = r.memories.map((m) => m.key);
  if (!keys.includes("asyaD2LetterChoiceGiven")) err("не выбрано воспоминание о праве выбора");
  if (keys.includes("asyaD2LetterArchivedByRequest")) err("продублировано воспоминание об архиве без выбора");
});

// 12-Б исполнено vs оспорено
runExtra("12-Б исполнено", { choices: Object.assign({}, playthroughs[4].choices, { "003": "003-keep", "005": "005-ontime" }) }, (r) => {
  if (!r.state.flags.asyaD2OrderComplied) err("нет asyaD2OrderComplied");
});
runExtra("12-Б оспорено", { choices: Object.assign({}, playthroughs[0].choices, { "006": "006-challenge" }) }, (r) => {
  if (!r.state.flags.asyaD2OrderChallenged || !r.state.flags.asyaAppealAccepted) err("нет флагов оспаривания");
});

// Посылка № 0 вскрыта vs оставлена закрытой
runExtra("Посылка вскрыта", { choices: Object.assign({}, playthroughs[1].choices, { "007": "007-open" }) }, (r) => {
  if (!r.state.flags.parcelOpened) err("нет parcelOpened");
  if (!r.memories.some((m) => m.key === "parcelOpened")) err("нет воспоминания parcelOpened");
});
runExtra("Посылка закрыта", { choices: Object.assign({}, playthroughs[1].choices, { "007": "007-sealed" }) }, (r) => {
  if (!r.state.flags.parcelSealed || r.state.flags.parcelOpened) err("неверные флаги посылки");
  if (!r.memories.some((m) => m.key === "parcelSealed")) err("нет воспоминания parcelSealed");
});

// Восьмая запись исправлена vs оставлена (008-ninth)
runExtra("Восьмая исправлена", {}, (r) => {
  if (!r.state.flags.archiveFixed) err("нет archiveFixed");
  if (!/убрали восьмую/.test(V21.memories.archiveFixed)) err("воспоминание archiveFixed не говорит об удалении 8-й");
});
const rNinth = runExtra("Девятая оставлена пустой", {
  choices: Object.assign({}, playthroughs[2].choices, { "008": "008-ninth" })
}, (r) => {
  if (!r.state.flags.archiveNinthLeft) err("нет archiveNinthLeft");
  if (r.state.flags.archiveFixed) err("008-ninth не должен ставить archiveFixed");
  const m = r.memories.find((x) => x.key === "archiveNinthLeft");
  if (!m) err("нет воспоминания archiveNinthLeft");
  else if (/стёр|удалил|убрал/.test(m.text)) err("воспоминание 008-ninth утверждает удаление 8-й записи");
});
void rNinth;

// 007-register не должен приписывать вскрытие
runExtra("007-register без вскрытия", {
  choices: Object.assign({}, playthroughs[0].choices, { "007": "007-register" })
}, (r) => {
  if (r.state.flags.parcelOpened || r.state.flags.parcelWitnessed) err("007-register ставит флаг вскрытия");
  if (!r.memories.some((m) => m.key === "parcelRegistered")) err("нет воспоминания parcelRegistered");
});

/* Алгоритм концовок: единственность и детерминизм */
function endingFor(flags, secrets) {
  return V21.determineEnding({ flags, secrets: secrets.map((id) => ({ id })) });
}
const allEndings = new Set();
const combos = [
  [{}, []],
  [{ asyaD1MinutesRefused: true, snowmanRefused: true, letterArchived: true, asyaD2OrderComplied: true }, []],
  [{ asyaD1MinutesRefused: true }, []],
  [{ asyaD1MinutesSaved: true, snowmanSeasonal: true, fedyaSplit: true, asyaD2LetterChoiceGiven: true, asyaD2OrderChallenged: true, parcelWitnessed: true, archiveFixed: true }, []],
  [{ archiveNinthFound: true }, ["clock", "drawer", "archive", "calendar"]],
  [{ asyaD2OrderLoophole: true, asyaAppealAccepted: true }, []],
  [{ asyaD1MinutesRefused: true, snowmanRefused: true, letterArchived: true, asyaD2LetterArchivedByRequest: true, asyaD2OrderComplied: true, archiveStrict: true }, []]
];
for (const [f, s] of combos) {
  const e = endingFor(f, s);
  if (!["warm", "order", "witness", "loophole", "cold"].includes(e)) err("неизвестная концовка " + e);
  allEndings.add(e);
}
for (const e of ["warm", "order", "witness", "loophole", "cold"]) if (!allEndings.has(e)) err("концовка " + e + " не достижима в тестовых наборах");
if (endingFor({ asyaD1MinutesRefused: true }, []) === "cold") err("Холодный протокол сработал от одного холодного решения");
if (endingFor({ asyaD1MinutesRefused: true, snowmanRefused: true, letterArchived: true, asyaD2OrderComplied: true, archiveStrict: true }, []) !== "cold") err("Холодный протокол не сработал по совокупности");

/* P.S. */
if (V21.choosePS({ relationships: { varga: 0, fedya: 0, asya: 0, nina: 0 } }, "warm") !== "varga") err("P.S.: при всех ≤ 0 должна быть Варвара");
if (V21.choosePS({ relationships: { varga: 2, fedya: 2, asya: 2, nina: 2 } }, "warm") !== "varga") err("P.S.: при равенстве первая — Варвара");
if (V21.choosePS({ relationships: { varga: 0, fedya: 2, asya: 2, nina: 2 } }, "warm") !== "fedya") err("P.S.: при равенстве Федя раньше Аси и Нины");
if (V21.choosePS({ relationships: { varga: 0, fedya: 0, asya: 2, nina: 2 } }, "warm") !== "asya") err("P.S.: при равенстве Ася раньше Нины");
if (V21.choosePS({ relationships: { varga: -1, fedya: 5, asya: 5, nina: 5 } }, "cold") !== "varga") err("P.S.: в холодном протоколе всегда Варвара");

/* ---------- 4. Отчёт ---------- */
console.log("=== ПРОВЕРКА РЕДАКЦИИ 2.1 (НА БУМАГЕ) ===");
if (errors.length) {
  console.log(`Ошибок: ${errors.length}`);
  errors.forEach((e) => console.log(" - " + e));
} else {
  console.log("Ошибок не найдено.");
}
if (warnings.length) {
  console.log(`Предупреждений: ${warnings.length}`);
  warnings.forEach((w) => console.log(" ~ " + w));
}
console.log(`\nДел: ${D.cases.length}; флагов: ${flagOrigin.size}; воспоминаний: ${Object.keys(V21.memories).length}; секретов: ${secretsCatalog.length}`);

for (const r of results) {
  console.log(`\n--- ${r.plan.name} ---`);
  for (const s of r.trace) {
    console.log(`  Дело ${s.case}: проверки [${s.checks.join("; ") || "нет"}] → флаги [${s.found.join(", ") || "—"}] → ${s.option} (${(s.optionFlags || []).join(", ")})`);
  }
  console.log("  Флаги состояния:", r.foundFlags.join(", "));
  console.log("  Отношения:", JSON.stringify(r.state.relationships));
  console.log(`  Концовка: ${r.ending}; Подарок: ${r.gift}; P.S.: ${r.ps}; Вторая графа: ${r.followup}`);
  console.log("  Воспоминания:", r.memories.map((m) => m.key).join(", "));
  console.log("  Что вы не заметили:", r.missed.length ? r.missed.map((m) => `${m.case}:${m.flag}`).join(", ") : "(нет)");
}
if (results.find((r) => r.plan.id === "E") && results.find((r) => r.plan.id === "E").missed.map((m) => m.case).join(",") !== "001,002") {
  err("Для E «что вы не заметили» должно содержать ровно 001 и 002 (детерминированный приоритет)");
}
if (results.find((r) => r.plan.id === "B") && results.find((r) => r.plan.id === "B").missed.map((m) => m.case).join(",") !== "006,007") {
  err("Для B «что вы не заметили» должно содержать ровно 006 и 007");
}
if (results.find((r) => r.plan.id === "A") && results.find((r) => r.plan.id === "A").missed.length !== 0) err("Для A не должно быть пропущенных проверок");
if (results.find((r) => r.plan.id === "D") && results.find((r) => r.plan.id === "D").missed.length !== 0) err("Для D не должно быть пропущенных проверок");
if (results.find((r) => r.plan.id === "C") && results.find((r) => r.plan.id === "C").missed.length !== 0) err("Для C не должно быть пропущенных проверок");
console.log("\nСтатус: логика проверена на бумаге скриптом; в браузере не тестировалась.");
process.exitCode = errors.length ? 1 : 0;
