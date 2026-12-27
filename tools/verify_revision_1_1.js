#!/usr/bin/env node
/* Проверка целостности редакции 1.1 и четыре контрольных прохождения.
   Запуск: node tools/verify_revision_1_1.js
   Логика выбора воспоминаний и подарков синхронизирована с app.js (selectMemories / keepsakeScores / buildLetter). */

global.window = global;
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");

require(path.join(root, "data.js"));
for (const file of fs.readdirSync(path.join(root, "data/cases")).sort()) {
  require(path.join(root, "data/cases", file));
}
require(path.join(root, "data/days.js"));
require(path.join(root, "data/endings.js"));

const D = global.GAME_DATA;
const errors = [];

function addError(message) {
  errors.push(message);
}

/* ---------- 1. Структурная проверка данных ---------- */
const flagOrigin = new Map();
for (const c of D.cases) {
  for (const key of ["id", "number", "title", "documents", "question", "options"]) {
    if (!c[key]) addError(`Дело ${c.id || "?"}: нет поля ${key}`);
  }
  if (c.inspect && c.inspect.flag && !flagOrigin.has(c.inspect.flag)) flagOrigin.set(c.inspect.flag, [`${c.id}:осмотр`]);
  if (c.audit) {
    if (!c.audit.options.some((o) => o.id === c.audit.correct)) addError(`Дело ${c.id}: верный ответ сверки не найден`);
    if (!c.audit.flag) addError(`Дело ${c.id}: у сверки нет флага`);
    else if (!flagOrigin.has(c.audit.flag)) flagOrigin.set(c.audit.flag, [`${c.id}:сверка`]);
  }
  for (const option of c.options) {
    for (const flag of option.flags || []) {
      if (!flagOrigin.has(flag)) flagOrigin.set(flag, []);
      flagOrigin.get(flag).push(`${c.id}:${option.id}`);
    }
    if (option.requiresFlag && !["inspect", "audit"].some((kind) => c[kind] && c[kind].flag === option.requiresFlag)) {
      // допустимо, если флаг ставится в другом месте — проверим после сбора всех флагов
      option._externalPrereq = true;
    }
  }
  if (c.followup) {
    for (const option of c.followup.options) {
      for (const flag of option.flags || []) {
        if (!flagOrigin.has(flag)) flagOrigin.set(flag, []);
        flagOrigin.get(flag).push(`${c.id}:followup:${option.id}`);
      }
    }
  }
}

for (const c of D.cases) {
  for (const option of c.options) {
    if (option.requiresFlag) {
      const known = flagOrigin.has(option.requiresFlag);
      const sameCase = ["inspect", "audit"].some((kind) => c[kind] && c[kind].flag === option.requiresFlag);
      if (!known || !sameCase) {
        addError(`Дело ${c.id}: вариант ${option.id} требует ${option.requiresFlag}, который не задаётся осмотром/сверкой этого дела`);
      }
    }
  }
}

for (const key of Object.keys(D.dayOpenings || {})) {
  const fn = D.dayOpenings[key];
  if (typeof fn !== "function") continue;
  const src = fn.toString();
  for (const m of src.matchAll(/flags\.([A-Za-z0-9_]+)/g)) {
    if (!flagOrigin.has(m[1])) addError(`dayOpenings[${key}] ссылается на неизвестный флаг ${m[1]}`);
  }
}
for (const key of Object.keys(D.dayEnd || {})) {
  const fn = D.dayEnd[key];
  if (typeof fn !== "function") continue;
  const src = fn.toString();
  for (const m of src.matchAll(/flags\.([A-Za-z0-9_]+)/g)) {
    if (!flagOrigin.has(m[1])) addError(`dayEnd[${key}] ссылается на неизвестный флаг ${m[1]}`);
  }
}
for (const key of Object.keys(D.letter.memories)) {
  if (!flagOrigin.has(key)) addError(`Воспоминание письма ${key} не соответствует ни одному флагу`);
}
for (const key of Object.keys(D.letter.leftBehind || {})) {
  if (!flagOrigin.has(key)) addError(`Строка «В уходящем году» ${key} не соответствует ни одному флагу`);
}
const appSource = fs.readFileSync(path.join(root, "app.js"), "utf8");
for (const m of appSource.matchAll(/state\.flags\.([A-Za-z0-9_]+)/g)) {
  const flag = m[1];
  if (!flagOrigin.has(flag) && !["secretDrawer", "secretFile", "clockSecret", "secretCalendar"].includes(flag)) {
    addError(`app.js ссылается на неизвестный флаг ${flag}`);
  }
}
if (!appSource.includes("leftBehind")) addError("app.js не добавляет вторую графу в письмо");

/* ---------- 2. Симуляция прохождения ---------- */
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
    inspected: {},
    journal: []
  };
}

function topTrait(state) {
  const order = ["care", "principle", "curiosity", "ingenuity"];
  return order.reduce((best, key) => (state.scores[key] > state.scores[best] ? key : best), "care");
}

function selectMemories(state) {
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
  for (const [flag, category] of priority) {
    if (state.flags[flag] && !categories.has(category) && keys.length < 3) {
      categories.add(category);
      keys.push(flag);
    }
  }
  return keys;
}

function keepsakeId(state) {
  const f = state.flags;
  const hasSecret = (id) => state.secrets.some((s) => s.id === id);
  const score = { postcard: 0, bell: 0, snowflake: 0 };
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
  if (f.ninaTrust) score.bell += 2;
  if (hasSecret("drawer")) score.bell += 2;
  if (hasSecret("archive")) score.bell += 2;
  if (hasSecret("clock")) score.bell += 1;
  if (f.archiveFixed || f.archiveHonest || f.archiveNinthLeft) score.bell += 1;
  if (f.orderChallenged || f.orderRegistered) score.bell += 1;
  if (f.snowmanDayOff || f.snowmanRemote || f.snowmanSeasonal) score.snowflake += 3;
  if (f.snowmanRefused) score.snowflake = Math.max(0, score.snowflake - 1);
  let best = { id: "tea", score: 0 };
  let bestTie = 99;
  const order = [["postcard", 1], ["bell", 2], ["snowflake", 3]];
  for (const [id, tie] of order) {
    if (score[id] > best.score || (score[id] === best.score && score[id] > 0 && tie < bestTie)) {
      best = { id, score: score[id] };
      bestTie = tie;
    }
  }
  return best.id;
}

function runPlaythrough(name, plan) {
  const state = makeState();
  // Секреты
  for (const secretId of plan.secrets || []) {
    state.secrets.push(secretId);
    const secret = {
      clock: { effects: { curiosity: 2 }, relationship: { nina: 1 }, flags: { clockSecret: true } },
      drawer: { effects: { curiosity: 1, care: 1 }, relationship: { nina: 1 }, flags: { secretDrawer: true, ninaTrust: true } },
      archive: { effects: { curiosity: 2 }, relationship: { nina: 1 }, flags: { secretFile: true, ninaTrust: true } },
      calendar: { effects: { care: 1, ingenuity: 1 }, relationship: { varga: 1, fedya: 1 }, flags: { secretCalendar: true } }
    }[secretId];
    for (const [k, v] of Object.entries(secret.effects)) state.scores[k] += v;
    for (const [k, v] of Object.entries(secret.relationship)) state.relationships[k] += v;
    Object.assign(state.flags, secret.flags);
  }
  state.secrets = (plan.secrets || []).map((id) => ({ id }));

  for (const c of D.cases) {
    if (plan.inspect && plan.inspect.includes(c.id)) {
      state.inspected[c.id] = true;
      for (const [k, v] of Object.entries(c.inspect.effects || {})) state.scores[k] += v;
      if (c.inspect.flag) state.flags[c.inspect.flag] = true;
    }
    if (plan.audit && plan.audit.includes(c.id) && c.audit) {
      for (const [k, v] of Object.entries(c.audit.effects || {})) state.scores[k] += v;
      if (c.audit.flag) state.flags[c.audit.flag] = true;
    }
    const optionId = plan.choices[c.id];
    const option = c.options.find((o) => o.id === optionId);
    if (!option) {
      addError(`[${name}] дело ${c.id}: вариант ${optionId} не найден`);
      continue;
    }
    if (!optionAvailable(option, state)) {
      addError(`[${name}] дело ${c.id}: вариант ${option.id} недоступен при текущих флагах/условиях`);
    }
    for (const [k, v] of Object.entries(option.effects || {})) state.scores[k] += v;
    for (const [k, v] of Object.entries(option.relationship || {})) state.relationships[k] += v;
    for (const flag of option.flags || []) state.flags[flag] = true;
    if (option.finalChoice) state.flags.finalChoice = option.finalChoice;
  }
  // Вторая графа
  const lastCase = D.cases[D.cases.length - 1];
  const followId = plan.followup;
  const followOption = lastCase.followup.options.find((o) => o.id === followId);
  if (!followOption) addError(`[${name}] вариант второй графы ${followId} не найден`);
  else for (const flag of followOption.flags || []) state.flags[flag] = true;

  const trait = topTrait(state);
  const memories = selectMemories(state);
  const relEntries = Object.entries(state.relationships).sort((a, b) => b[1] - a[1]);
  const [relBest, relValue] = relEntries[0];
  const relLine = D.letter.interactions[relBest][relValue > 0 ? "high" : "low"];
  const giftPrimary = D.traits[trait].gift;
  const giftKeepsake = keepsakeId(state);
  const choice = state.flags.finalChoice;
  const giftFuture = choice === "key" ? "key" : choice === "seeds" ? "seeds" : "ticket";
  return {
    name,
    scores: state.scores,
    relationships: state.relationships,
    flags: Object.keys(state.flags).filter((f) => state.flags[f]).sort(),
    trait,
    memories,
    relLine,
    giftPrimary,
    giftKeepsake,
    giftFuture,
    leftBehind: followOption ? followOption.flags[0] : null
  };
}

const playthroughs = [
  {
    name: "A — заботливое",
    secrets: ["calendar"],
    inspect: ["005", "009"],
    audit: ["004", "007"],
    choices: {
      "001": "001-save", "002": "002-dayoff", "003": "003-keep",
      "004": "004-split", "005": "005-ask", "006": "006-challenge",
      "007": "007-witnessed", "008": "008-fix", "009": "009-seeds"
    },
    followup: "leave-guilt"
  },
  {
    name: "B — принципиальное",
    secrets: [],
    inspect: [],
    audit: [],
    choices: {
      "001": "001-refuse", "002": "002-refuse", "003": "003-archive",
      "004": "004-cancel", "005": "005-leave", "006": "006-comply",
      "007": "007-sealed", "008": "008-strict", "009": "009-key"
    },
    followup: "leave-waiting"
  },
  {
    name: "C — любознательное",
    secrets: ["clock", "drawer", "archive", "calendar"],
    inspect: ["001", "002", "003", "004", "005", "006", "007", "008", "009"],
    audit: ["001", "002", "004", "006", "007", "008"],
    choices: {
      "001": "001-recount", "002": "002-seasonal", "003": "003-identify",
      "004": "004-split", "005": "005-ask", "006": "006-register",
      "007": "007-witnessed", "008": "008-ninth", "009": "009-ticket"
    },
    followup: "leave-expectations"
  },
  {
    name: "D — смешанное",
    secrets: ["drawer"],
    inspect: ["001", "005"],
    audit: ["001", "007"],
    choices: {
      "001": "001-fund", "002": "002-remote", "003": "003-return",
      "004": "004-both", "005": "005-ontime", "006": "006-loophole",
      "007": "007-register", "008": "008-honest", "009": "009-seeds"
    },
    followup: "leave-expectations"
  }
];

const results = playthroughs.map((p) => runPlaythrough(p.name, p));

/* ---------- 3. Вывод ---------- */
function printReport() {
  console.log("=== ПРОВЕРКА ДАННЫХ ===");
  if (errors.length) {
    console.log(`Ошибок: ${errors.length}`);
    errors.forEach((e) => console.log(" - " + e));
  } else {
    console.log("Ошибок не найдено.");
  }
  console.log(`\nДел: ${D.cases.length}; флагов в делах: ${flagOrigin.size}; воспоминаний: ${Object.keys(D.letter.memories).length}`);
  console.log("\n=== КОНТРОЛЬНЫЕ ПРОХОЖДЕНИЯ ===");
  for (const r of results) {
    console.log(`\n--- ${r.name} ---`);
    console.log("Характеристики:", JSON.stringify(r.scores), "→ ведущая:", r.trait);
    console.log("Отношения:", JSON.stringify(r.relationships));
    console.log("Воспоминания письма:", r.memories.join(", ") || "(нет)");
    console.log("Подарки:", r.giftPrimary + " / " + r.giftKeepsake + " / " + r.giftFuture);
    console.log("Вторая графа:", r.leftBehind);
    console.log("Основные флаги:", r.flags.join(", "));
    console.log("Строка об отношениях:", r.relLine);
  }
}

if (require.main === module) {
  printReport();
  process.exitCode = errors.length ? 1 : 0;
}

module.exports = { D, errors, flagOrigin, results, playthroughs, selectMemories, keepsakeId, topTrait };
