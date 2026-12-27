/* Фоны: растровые иллюстрации из assets/illustrations. */
window.ART = window.ART || {};

/* Рабочий кабинет (основной экран смены). */
ART.officeScene = function (day) {
  return `<img class="office-art office-day-${day}" src="assets/illustrations/office-desk-bg.webp" alt="" aria-hidden="true">
    <div class="window-snow" data-snow="office" data-fit="cover" aria-hidden="true"></div>
    <button class="office-easter-egg" id="office-easter-cat" type="button" aria-label="Картина с котом на стене — осмотреть"></button>`;
};

/* Фон разговоров и пролога. */
ART.dialogueBackdrop = function () {
  return `<img class="dialogue-art" src="assets/illustrations/corridor-bg.webp" alt="" aria-hidden="true">
    <div class="window-snow" data-snow="dialogue" data-fit="cover" aria-hidden="true"></div>`;
};
