/* Фоны: растровые иллюстрации из assets/illustrations. */
window.ART = window.ART || {};

/* Рабочий кабинет (основной экран смены). */
ART.officeScene = function (day) {
  return `<img class="office-art office-day-${day}" src="assets/illustrations/office-desk-bg.webp" alt="" aria-hidden="true">`;
};

/* Фон разговоров и пролога. */
ART.dialogueBackdrop = function () {
  return `<img class="dialogue-art" src="assets/illustrations/corridor-bg.webp" alt="" aria-hidden="true">`;
};
