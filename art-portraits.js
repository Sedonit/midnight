/* Персонажи: портреты с состояниями из прозрачных PNG/WebP.
   Варвара, Федя, Ася — WebP; Нина — четыре PNG-состояния.
   Подписи — отдельные растровые факсимиле из assets/signatures. */
window.ART = window.ART || {};

(function () {
  const RASTER_PORTRAITS = {
    varga: { defaultMood: "neutral", moods: ["neutral", "strict", "tired", "warm"], ext: "webp", name: "Варвара Петровна", width: 300, height: 328 },
    fedya: { defaultMood: "happy", moods: ["happy", "embarrassed", "worried", "serious"], ext: "webp", name: "Федя", width: 300, height: 328 },
    asya: { defaultMood: "quiet", moods: ["quiet", "grateful", "hurt", "determined"], ext: "webp", name: "Ася", width: 300, height: 328 },
    nina: { defaultMood: "wry", moods: ["wry", "tired", "suspicious", "warm"], ext: "png", name: "Нина", width: 314, height: 314 }
  };

  // «текст подписи в документе» → файл и человекочитаемое имя для alt.
  const SIGNATURES = [
    { key: "asya", file: "assets/signatures/asya.webp", label: "А. Соколова", width: 174, height: 50, match: /Соколова|^А\.$/ },
    { key: "varga", file: "assets/signatures/varga.webp", label: "В. П. Морозова", width: 179, height: 66, match: /Морозова/ },
    { key: "nina", file: "assets/signatures/nina.webp", label: "Н. Архив", width: 210, height: 88, match: /Архив|^Н\.?$/ },
    { key: "fedya", file: "assets/signatures/fedya.webp", label: "Ф. Курьеров", width: 156, height: 56, match: /Курьер/ },
    { key: "duty", file: "assets/signatures/duty.webp", label: "И. о. дежурного по депо", width: 453, height: 36, match: /дежурного/i },
    { key: "lopatin", file: "assets/signatures/lopatin.webp", label: "П. Лопатин", width: 112, height: 85, match: /Лопатин/ },
    { key: "snowman", file: "assets/signatures/snowman-button.webp", label: "Отпечаток пуговицы снеговика", width: 85, height: 85, match: /отпечаток пуговицы/i },
    { key: "trainee", file: "assets/signatures/trainee.webp", label: "Подпись стажёра", width: 200, height: 100, match: /стажёр|стажер/i }
  ];

  ART.portrait = function (id, mood) {
    const key = RASTER_PORTRAITS[id] ? id : "varga";
    const raster = RASTER_PORTRAITS[key];
    const chosen = raster.moods.includes(mood) ? mood : raster.defaultMood;
    const src = `assets/portraits/${key}-${chosen}.${raster.ext}`;
    return `<img class="portrait-img portrait-${key}" src="${src}" width="${raster.width}" height="${raster.height}" alt="Портрет: ${raster.name}" draggable="false" decoding="async">`;
  };

  ART.signatureInfo = function (text) {
    const value = String(text == null ? "" : text).trim();
    if (!value) return null;
    return SIGNATURES.find((item) => item.match.test(value)) || null;
  };

  // Возвращает <img> для известной подписи или null, если подпись остаётся текстом.
  ART.signature = function (text) {
    const info = ART.signatureInfo(text);
    if (!info) return null;
    return `<img class="signature-img signature-${info.key}" src="${info.file}" width="${info.width}" height="${info.height}" alt="Подпись: ${info.label}" draggable="false" decoding="async">`;
  };

  ART.signatureRegistry = SIGNATURES;

  // Все файлы портретов: нужны для тихой фоновой предзагрузки.
  ART.portraitUrls = function () {
    const urls = [];
    Object.keys(RASTER_PORTRAITS).forEach((key) => {
      const raster = RASTER_PORTRAITS[key];
      raster.moods.forEach((mood) => urls.push(`assets/portraits/${key}-${mood}.${raster.ext}`));
    });
    return urls;
  };
})();
