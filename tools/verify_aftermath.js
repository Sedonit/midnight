#!/usr/bin/env node
/* Проверка пострешенческих диалогов (редакция «после печати»).
   Запуск: node tools/verify_aftermath.js */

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
require(path.join(root, "data/aftermath.js"));

const D = global.GAME_DATA;
const AM = D.aftermaths || {};
const errors = [];
const moods = {
  varga: ["neutral", "strict", "warm", "tired"],
  fedya: ["happy", "embarrassed", "worried", "serious"],
  asya: ["quiet", "grateful", "hurt", "determined"],
  nina: ["wry", "warm", "suspicious", "tired"]
};

// Известные флаги: из данных дел, секретов и дней.
const knownFlags = new Set(["secretDrawer", "secretFile", "clockSecret", "secretCalendar", "ninaTrust", "finalChoice"]);
for (const c of D.cases) {
  if (c.inspect && c.inspect.flag) knownFlags.add(c.inspect.flag);
  if (c.audit && c.audit.flag) knownFlags.add(c.audit.flag);
  for (const o of c.options || []) for (const f of o.flags || []) knownFlags.add(f);
  for (const o of (c.followup && c.followup.options) || []) for (const f of o.flags || []) knownFlags.add(f);
}

function stateSample(flags = {}) {
  return {
    flags: Object.assign({}, flags),
    scores: { care: 0, principle: 0, curiosity: 0, ingenuity: 0 },
    relationships: { varga: 0, fedya: 0, asya: 0, nina: 0 },
    secrets: [], journal: []
  };
}

function variantsFor(id, option) {
  const src = option.aftermath || AM[id];
  if (!src) return [];
  if (typeof src === "function") {
    const variants = [
      stateSample({}),
      stateSample({ parcelShaken: true, parcelWeightMismatch: true, promisesChecked: true, asyaMinutesSaved: true, finalKey: true, finalChoice: "key" }),
      stateSample({ finalSeeds: true, finalChoice: "seeds" }),
      stateSample({ finalTicket: true, finalChoice: "ticket" })
    ];
    return variants.map((s) => src(s));
  }
  return [src];
}

const usedMoods = { varga: new Set(), fedya: new Set(), asya: new Set(), nina: new Set() };
let optionCount = 0;
let lineCount = 0;

for (const c of D.cases) {
  for (const option of c.options) {
    optionCount += 1;
    const src = option.aftermath || AM[option.id];
    if (!src) { errors.push(`Дело ${c.id}: вариант ${option.id} — нет пострешенческого диалога`); continue; }
    const variants = variantsFor(option.id, option);
    for (const lines of variants) {
      if (lines.length < 3 || lines.length > 6) errors.push(`Дело ${c.id}, ${option.id}: ${lines.length} реплик (нужно 3–6)`);
      for (const line of lines) {
        lineCount += 1;
        if (!line || !moods[line.speaker]) { errors.push(`Дело ${c.id}, ${option.id}: неизвестный говорящий ${line && line.speaker}`); continue; }
        if (!moods[line.speaker].includes(line.mood)) errors.push(`Дело ${c.id}, ${option.id}: недопустимое настроение ${line.speaker}/${line.mood}`);
        if (!line.text || line.text.trim().length < 12) errors.push(`Дело ${c.id}, ${option.id}: пустая реплика`);
        usedMoods[line.speaker].add(line.mood);
      }
    }
    if (typeof src === "function") {
      for (const m of src.toString().matchAll(/flags\.([A-Za-z0-9_]+)/g)) {
        if (!knownFlags.has(m[1])) errors.push(`Дело ${c.id}, ${option.id}: неизвестный флаг ${m[1]}`);
      }
    }
  }
  if (c.followup) {
    for (const option of c.followup.options) {
      optionCount += 1;
      const src = option.aftermath || AM[option.id];
      if (!src) { errors.push(`Дело ${c.id}: вторая графа ${option.id} — нет диалога`); continue; }
      const variants = variantsFor(option.id, option);
      for (const lines of variants) {
        if (lines.length < 3 || lines.length > 6) errors.push(`Дело ${c.id}, ${option.id}: ${lines.length} реплик (нужно 3–6)`);
        for (const line of lines) {
          lineCount += 1;
          if (!line || !moods[line.speaker] || !moods[line.speaker].includes(line.mood)) {
            errors.push(`Дело ${c.id}, ${option.id}: неверный говорящий/настроение`);
            continue;
          }
          usedMoods[line.speaker].add(line.mood);
        }
      }
    }
  }
}

// Все четыре настроения каждого персонажа должны встречаться.
for (const who of Object.keys(moods)) {
  for (const mood of moods[who]) {
    if (!usedMoods[who].has(mood)) errors.push(`Настроение ${who}/${mood} не использовано ни в одной сцене`);
  }
}

// Файлы портретов и подписей.
const fsCheck = [
  "assets/signatures/asya.webp", "assets/signatures/varga.webp", "assets/signatures/nina.webp",
  "assets/signatures/fedya.webp", "assets/signatures/duty.webp", "assets/signatures/lopatin.webp",
  "assets/signatures/snowman-button.webp"
];
for (const f of fsCheck) if (!fs.existsSync(path.join(root, f))) errors.push(`Нет файла ${f}`);
for (const who of Object.keys(moods)) {
  for (const mood of moods[who]) {
    const ext = who === "nina" ? "png" : "webp";
    const f = `assets/portraits/${who}-${mood}.${ext}`;
    if (!fs.existsSync(path.join(root, f))) errors.push(`Нет файла портрета ${f}`);
  }
}

if (errors.length) {
  console.error("Ошибки:");
  errors.forEach((e) => console.error(" - " + e));
  process.exit(1);
}
console.log(`ОК: ${optionCount} вариантов решений, ${lineCount} реплик в пострешенческих сценах.`);
for (const who of Object.keys(moods)) {
  console.log(`  ${who}: ${[...usedMoods[who]].join(", ")}`);
}
console.log("  подписи: 7 файлов на месте");
