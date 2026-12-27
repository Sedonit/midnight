/* Пять контрольных прохождений редакции 2.1.
   Здесь — единые планы A–E; их используют build_bible_v2.js (для сверки таблицы) и verify_revision_2_1.js.
   Секреты — четыре необязательных тайника: clock, drawer, archive, calendar. */

module.exports = {
  secretsCatalog: ["clock", "drawer", "archive", "calendar"],
  playthroughs: [
    {
      id: "A",
      name: "A. Тёплый перенос",
      inspect: ["001", "002", "003", "004", "005", "006", "007", "008", "009"],
      audit: ["001", "002", "003", "004", "005", "006", "007", "008"],
      secrets: [],
      choices: {
        "001": "001-recount",
        "002": "002-seasonal",
        "003": "003-identify",
        "004": "004-split",
        "005": "005-ask",
        "006": "006-challenge",
        "007": "007-witnessed",
        "008": "008-fix",
        "009": "009-seeds"
      },
      followup: "leave-guilt",
      expected: { ending: "warm", gift: "seeds", ps: "varga" }
    },
    {
      id: "B",
      name: "B. Порядок с человеческим лицом",
      inspect: ["003"],
      audit: ["001", "002", "003", "004", "005", "006", "007", "008", "009"],
      secrets: [],
      choices: {
        "001": "001-recount",
        "002": "002-seasonal",
        "003": "003-identify",
        "004": "004-cancel",
        "005": "005-ontime",
        "006": "006-register",
        "007": "007-sealed",
        "008": "008-honest",
        "009": "009-key"
      },
      followup: "leave-waiting",
      expected: { ending: "order", gift: "key", ps: "varga" }
    },
    {
      id: "C",
      name: "C. Свидетель",
      inspect: ["001", "002", "003", "004", "005", "006", "007", "008", "009"],
      audit: ["001", "002", "003", "004", "005", "006", "007", "008"],
      secrets: ["clock", "drawer", "archive", "calendar"],
      choices: {
        "001": "001-save",
        "002": "002-seasonal",
        "003": "003-keep",
        "004": "004-split",
        "005": "005-peek",
        "006": "006-register",
        "007": "007-witnessed",
        "008": "008-ninth",
        "009": "009-ticket"
      },
      followup: "leave-expectations",
      expected: { ending: "witness", gift: "ticket", ps: "varga" }
    },
    {
      id: "D",
      name: "D. Лазейка",
      inspect: ["003", "004", "005", "006", "007", "008", "009"],
      audit: ["001", "002", "003", "004", "005", "006", "007", "008", "009"],
      secrets: ["drawer"],
      choices: {
        "001": "001-recount",
        "002": "002-remote",
        "003": "003-keep",
        "004": "004-unite",
        "005": "005-peek",
        "006": "006-loophole",
        "007": "007-register",
        "008": "008-fix",
        "009": "009-ticket"
      },
      followup: "leave-expectations",
      expected: { ending: "loophole", gift: "ticket", ps: "nina" }
    },
    {
      id: "E",
      name: "E. Холодный протокол",
      inspect: [],
      audit: [],
      secrets: [],
      choices: {
        "001": "001-refuse",
        "002": "002-refuse",
        "003": "003-archive",
        "004": "004-cancel",
        "005": "005-leave",
        "006": "006-comply",
        "007": "007-sealed",
        "008": "008-strict",
        "009": "009-key"
      },
      followup: "leave-empty",
      expected: { ending: "cold", gift: "key", ps: "varga" }
    }
  ]
};
