/* Предметы подарка: отдельные рисованные иллюстрации. */
window.ART = window.ART || {};

ART.giftIcon = function (key) {
  const open = `<svg viewBox="0 0 220 220" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g>`;
  const close = `</g></svg>`;
  const bg = `<circle cx="110" cy="110" r="99" fill="#e7dcc7"/><circle cx="110" cy="110" r="82" fill="none" stroke="#b6a78e" stroke-width=".8" stroke-dasharray="2 5"/><path d="M25 165 C72 153 147 154 195 168" stroke="#cbbca2" stroke-width="1" fill="none"/>`;

  const icons = {
    magnifier: `${bg}
      <g transform="rotate(-34 110 110)">
        <circle cx="98" cy="94" r="43" fill="#b9d0cc" opacity=".62" stroke="#6f7d73" stroke-width="7"/>
        <circle cx="98" cy="94" r="35" fill="none" stroke="#f3ecdc" stroke-width="1.3" opacity=".8"/>
        <path d="M76 75 C84 64 96 60 108 63" stroke="#f7f2e4" stroke-width="3" fill="none" opacity=".7" stroke-linecap="round"/>
        <rect x="132" y="119" width="63" height="17" rx="8" fill="#a77c48" stroke="#5f4630" stroke-width="2" transform="rotate(42 132 119)"/>
        <rect x="143" y="151" width="49" height="20" rx="9" fill="#8f663e" stroke="#5f4630" stroke-width="2" transform="rotate(42 143 151)"/>
        <path d="M134 126 L142 134" stroke="#d0ad78" stroke-width="2"/>
      </g>
      <path d="M43 171 C63 164 85 164 104 171" stroke="#b58c59" stroke-width="1.2" fill="none" opacity=".7"/>`,

    stamp: `${bg}
      <g transform="translate(42 62)">
        <rect x="50" y="0" width="38" height="36" rx="17" fill="#5f4630"/>
        <path d="M54 5 C64 -3 78 -2 85 6 C90 13 85 26 80 32 L58 32 C49 25 47 13 54 5Z" fill="#7c5d3c"/>
        <rect x="43" y="33" width="52" height="56" rx="8" fill="#a77c48" stroke="#5f4630" stroke-width="2"/>
        <rect x="52" y="43" width="34" height="26" fill="#6f5134" opacity=".25"/>
        <ellipse cx="69" cy="100" rx="47" ry="11" fill="#5f4630"/>
        <ellipse cx="69" cy="97" rx="42" ry="8" fill="#b58c59"/>
        <g transform="translate(104 95) rotate(9)">
          <rect width="58" height="41" rx="4" fill="#eee5d5" stroke="#a68d6d" stroke-width=".6"/>
          <circle cx="29" cy="20" r="14" fill="none" stroke="#913F42" stroke-width="2"/>
          <text x="29" y="23" text-anchor="middle" font-family="'PT Serif',serif" font-size="9" fill="#913F42">ОСТАВИТЬ</text>
          <path d="M18 32 H42" stroke="#913F42" stroke-width=".8" opacity=".7"/>
        </g>
        <g fill="#e4d5b9"><circle cx="20" cy="63" r="3"/><circle cx="15" cy="55" r="1.5"/><circle cx="27" cy="48" r="1"/></g>
      </g>`,

    pencil: `${bg}
      <g transform="translate(89 26) rotate(26 50 85)">
        <rect width="34" height="148" rx="3" fill="#c9a46a"/>
        <path d="M0 0 H34 L34 14 H0Z" fill="#913F42"/>
        <path d="M0 14 H34 V19 H0Z" fill="#d4b784" opacity=".6"/>
        <path d="M0 148 L17 177 L34 148Z" fill="#d9be95"/>
        <path d="M11 163 L17 177 L23 163Z" fill="#34312B"/>
        <path d="M0 34 H34 M0 72 H34 M0 110 H34" stroke="#ad8854" stroke-width="1" opacity=".4"/>
        <text x="17" y="58" text-anchor="middle" font-family="'PT Serif',serif" font-size="7" fill="#5c482f" transform="rotate(-90 17 58)">ПОПРАВКА НА ЖИЗНЬ</text>
      </g>
      <g stroke="#b58c59" stroke-width="1.4" fill="none" opacity=".7">
        <path d="M50 155 C61 148 74 148 84 153"/><path d="M145 170 C154 163 166 161 176 165"/>
      </g>`,

    thread: `${bg}
      <g transform="translate(66 66)">
        <ellipse cx="44" cy="90" rx="52" ry="23" fill="#8b6440" opacity=".25"/>
        <path d="M4 29 C4 12 22 2 44 2 C66 2 84 12 84 29 L84 77 C84 93 66 103 44 103 C22 103 4 93 4 77Z" fill="#7f5b3b"/>
        <ellipse cx="44" cy="29" rx="40" ry="18" fill="#9a7250"/>
        <ellipse cx="44" cy="29" rx="32" ry="12" fill="#354638"/>
        <path d="M4 48 C20 58 68 58 84 48 M4 63 C20 73 68 73 84 63 M4 78 C20 88 68 88 84 78" stroke="#e2c09b" stroke-width="2.2" fill="none" opacity=".5"/>
        <path d="M43 28 C64 36 51 55 37 49 C25 44 32 34 45 40 C61 47 76 64 102 62" stroke="#913F42" stroke-width="2.5" fill="none"/>
        <path d="M102 61 C113 64 111 72 103 70 C96 68 97 58 109 58" stroke="#913F42" stroke-width="2" fill="none"/>
        <path d="M17 20 C26 12 44 8 58 12" stroke="#c6a079" stroke-width="1.5" opacity=".5" fill="none"/>
        <g transform="translate(27 65) rotate(-4)">
          <rect width="35" height="24" fill="#e9dfca"/>
          <path d="M4 6 H30 M4 10 H24 M4 14 H27" stroke="#9e8d75" stroke-width=".6"/>
          <text x="17" y="21" text-anchor="middle" font-family="'PT Sans',sans-serif" font-size="3.7" fill="#913F42">НЕ ОБРЫВАТЬ</text>
        </g>
      </g>`,

    postcard: `${bg}
      <g transform="translate(25 54) rotate(-3)">
        <rect width="170" height="113" rx="2" fill="#f0e6d3" stroke="#b7a484"/>
        <rect x="8" y="8" width="154" height="97" fill="#c9d0c5"/>
        <rect x="16" y="16" width="64" height="54" fill="#7c8f8a"/>
        <path d="M16 54 C32 43 42 50 55 40 C64 33 72 40 80 34 L80 70 L16 70Z" fill="#52665e"/>
        <path d="M16 62 C32 56 54 61 80 56 L80 70 L16 70Z" fill="#ebdfc9"/>
        <g fill="#913F42">
          <path d="M120 27 C128 20 136 24 134 33 C140 30 146 34 143 41 C137 50 126 48 120 42Z"/>
          <circle cx="126" cy="31" r="2"/><circle cx="135" cy="36" r="2"/>
        </g>
        <path d="M120 42 Q131 69 127 88" stroke="#4c634b" stroke-width="2.2" fill="none"/>
        <path d="M114 69 C104 62 101 69 109 75 C116 80 122 73 123 65 C124 54 116 53 113 61" fill="#7b8e72"/>
        <path d="M127 63 C137 56 144 64 135 70 C128 75 123 68 125 61" fill="#667b63"/>
        <text x="94" y="98" text-anchor="middle" font-family="'PT Serif',serif" font-style="italic" font-size="8" fill="#5b5246">просто зайти</text>
        <path d="M96 11 V101" stroke="#b9a486" stroke-width=".6" stroke-dasharray="2 3"/>
      </g>`,

    bell: `${bg}
      <g transform="translate(60 48)">
        <path d="M17 21 C45 -15 81 -15 103 19" fill="none" stroke="#7a5a3d" stroke-width="5"/>
        <path d="M17 21 C45 -15 81 -15 103 19" fill="none" stroke="#b58c59" stroke-width="1" opacity=".5"/>
        <rect x="57" y="5" width="12" height="17" rx="5" fill="#8a643d"/>
        <path d="M38 33 C38 22 51 10 63 10 C78 10 90 23 90 34 L97 78 C88 91 39 91 31 78Z" fill="#B58C59" stroke="#6b4e31" stroke-width="1.5"/>
        <path d="M44 34 C47 24 55 18 63 18 C72 18 81 25 83 35" fill="none" stroke="#e2c696" stroke-width="2" opacity=".6"/>
        <path d="M31 78 C41 88 85 89 97 77 L99 86 C85 98 43 98 29 86Z" fill="#8f693b"/>
        <circle cx="63" cy="94" r="7" fill="#7f5b33"/>
        <path d="M58 94 L63 100 L69 94" fill="none" stroke="#d9bd8b" stroke-width="1"/>
        <g fill="none" stroke="#f3dfb4" opacity=".5">
          <path d="M20 57 C13 49 13 42 17 33"/><path d="M106 55 C114 47 114 39 110 31"/>
        </g>
      </g>`,

    snowflake: `${bg}
      <g transform="translate(110 111)" stroke="#7c9697" stroke-width="4" stroke-linecap="round">
        <g id="snow-arm">
          <path d="M0 0 V-66"/><path d="M0 -45 L-17 -58 M0 -45 L17 -58"/><path d="M0 -57 L-11 -68 M0 -57 L11 -68"/>
        </g>
        <g transform="rotate(60)"><path d="M0 0 V-66"/><path d="M0 -45 L-17 -58 M0 -45 L17 -58"/><path d="M0 -57 L-11 -68 M0 -57 L11 -68"/></g>
        <g transform="rotate(120)"><path d="M0 0 V-66"/><path d="M0 -45 L-17 -58 M0 -45 L17 -58"/><path d="M0 -57 L-11 -68 M0 -57 L11 -68"/></g>
        <g transform="rotate(180)"><path d="M0 0 V-66"/><path d="M0 -45 L-17 -58 M0 -45 L17 -58"/><path d="M0 -57 L-11 -68 M0 -57 L11 -68"/></g>
        <g transform="rotate(240)"><path d="M0 0 V-66"/><path d="M0 -45 L-17 -58 M0 -45 L17 -58"/><path d="M0 -57 L-11 -68 M0 -57 L11 -68"/></g>
        <g transform="rotate(300)"><path d="M0 0 V-66"/><path d="M0 -45 L-17 -58 M0 -45 L17 -58"/><path d="M0 -57 L-11 -68 M0 -57 L11 -68"/></g>
        <circle r="12" fill="#e7dcc7" stroke-width="3"/>
      </g>
      <g fill="#7f5b3b" opacity=".75"><circle cx="77" cy="155" r="4"/><circle cx="89" cy="153" r="3.4"/><circle cx="101" cy="155" r="3.7"/></g>
      <path d="M60 172 C82 165 111 164 133 171" fill="none" stroke="#b58c59" stroke-width="1.2" opacity=".5"/>`,

    tea: `${bg}
      <g transform="translate(62 46)">
        <path d="M8 27 L84 27 L76 142 L16 142Z" fill="#e8ddc8" stroke="#b7a181" stroke-width="1"/>
        <path d="M8 27 L84 27 L82 48 L10 48Z" fill="#354638"/>
        <path d="M82 27 C97 30 97 62 79 65" fill="none" stroke="#b7a181" stroke-width="2.5"/>
        <text x="46" y="72" text-anchor="middle" font-family="'PT Serif',serif" font-size="13" fill="#913F42">ЧАЙ</text>
        <text x="46" y="84" text-anchor="middle" font-family="'IBM Plex Mono',monospace" font-size="5" letter-spacing="1" fill="#6d6255">НА ДВЕ ЧАШКИ</text>
        <g transform="translate(18 98)">
          <path d="M0 22 C12 13 49 13 60 22" fill="none" stroke="#b9a98e" stroke-width="1"/>
          <path d="M8 0 C28 -6 46 -4 57 2 L55 22 C42 28 20 28 8 22Z" fill="#d8c7a9"/>
          <path d="M12 3 C25 -1 42 0 51 4" fill="none" stroke="#f0e7d5" stroke-width="1" opacity=".8"/>
          <path d="M23 8 L34 8 M22 12 L38 12 M24 16 L35 16" stroke="#7f6d53" stroke-width=".7" opacity=".5"/>
        </g>
        <g fill="#c9b897"><circle cx="70" cy="118" r="2.5"/><circle cx="63" cy="128" r="1.5"/><circle cx="73" cy="133" r="1.1"/></g>
        <path d="M8 142 C30 147 62 147 84 142" fill="none" stroke="#b7a181" stroke-width="1.2"/>
      </g>
      <path d="M35 172 C70 166 151 167 184 175" fill="none" stroke="#b58c59" stroke-width="1" opacity=".5"/>`,

    key: `${bg}
      <g transform="translate(44 49) rotate(-19 75 78)">
        <circle cx="43" cy="46" r="32" fill="none" stroke="#8a643d" stroke-width="12"/>
        <circle cx="43" cy="46" r="31" fill="none" stroke="#d2ad74" stroke-width="2" opacity=".6"/>
        <circle cx="43" cy="46" r="15" fill="#e7dcc7" stroke="#6e5237" stroke-width="3"/>
        <path d="M73 53 L138 53 M126 53 V69 M113 53 V64 M139 53 V73" stroke="#8a643d" stroke-width="12" stroke-linecap="round"/>
        <path d="M73 49 L138 49 M126 49 V64" stroke="#d2ad74" stroke-width="2" opacity=".5"/>
        <g transform="translate(98 76) rotate(8)">
          <rect width="47" height="31" rx="2" fill="#e9dfcb" stroke="#b39b78"/>
          <text x="23.5" y="14" text-anchor="middle" font-family="'IBM Plex Mono',monospace" font-size="7" fill="#913F42">31/12</text>
          <path d="M11 21 H36" stroke="#a08d72" stroke-width=".8"/>
          <circle cx="7" cy="8" r="2" fill="#34312B"/>
        </g>
      </g>`,

    seeds: `${bg}
      <g transform="translate(36 44) rotate(-5)">
        <path d="M3 20 L147 20 L141 137 L9 137Z" fill="#e8ddc8" stroke="#b19a78" stroke-width="1"/>
        <path d="M3 20 L147 20 L145 50 L5 50Z" fill="#354638"/>
        <path d="M8 14 L52 20 L31 60 L0 35Z" fill="#435443"/>
        <path d="M142 14 L98 20 L119 60 L150 35Z" fill="#435443"/>
        <circle cx="75" cy="53" r="6" fill="#913F42"/>
        <text x="75" y="72" text-anchor="middle" font-family="'PT Serif',serif" font-size="12" fill="#443b30">СЕМЕНА</text>
        <text x="75" y="84" text-anchor="middle" font-family="'IBM Plex Mono',monospace" font-size="4.7" letter-spacing=".7" fill="#7d7160">НЕЗАКОНЧЕННОЕ · ВСХОДИТ МЕДЛЕННО</text>
        <g fill="#a98255">
          <path d="M37 111 C43 95 54 97 53 111 C51 123 40 126 37 111Z"/>
          <path d="M61 120 C64 104 76 104 76 118 C75 130 64 133 61 120Z"/>
          <path d="M82 109 C86 92 99 94 98 109 C97 119 86 123 82 109Z"/>
          <path d="M102 121 C106 106 118 107 117 121 C116 132 105 134 102 121Z"/>
          <path d="M48 133 C52 122 60 122 63 131 C63 140 52 142 48 133Z"/>
          <path d="M88 134 C92 123 102 124 103 133 C102 142 91 143 88 134Z"/>
        </g>
        <path d="M27 44 C65 51 107 49 126 42" fill="none" stroke="#d6bd96" stroke-width=".8" opacity=".5"/>
      </g>
      <g fill="#c4b08f" opacity=".8"><path d="M170 151 C175 141 183 145 179 155 C174 163 168 160 170 151Z"/><path d="M29 156 C33 147 41 150 38 158 C34 166 27 163 29 156Z"/></g>`,

    ticket: `${bg}
      <g transform="translate(28 64) rotate(4)">
        <path d="M0 8 C10 8 10 24 0 24 L0 39 C0 47 6 52 15 52 L149 52 C158 52 163 47 163 39 L163 24 C153 24 153 8 163 8 L163 12 L163 -4 C163 -12 157 -16 149 -16 L15 -16 C6 -16 0 -12 0 -4Z" transform="translate(0 18)" fill="#e9dfca" stroke="#b49d7c" stroke-width="1"/>
        <g transform="translate(0 18)">
          <path d="M0 18 C10 18 10 35 0 35" fill="none" stroke="#b49d7c"/>
          <path d="M163 18 C153 18 153 35 163 35" fill="none" stroke="#b49d7c"/>
          <text x="14" y="18" font-family="'PT Serif',serif" font-size="11" fill="#354638">ЧИСТЫЙ БИЛЕТ</text>
          <text x="14" y="30" font-family="'IBM Plex Mono',monospace" font-size="4.8" letter-spacing=".5" fill="#8a7a64">УПРАВЛЕНИЕ ПО ДЕЛАМ НАСТУПАЮЩЕГО ГОДА</text>
          <path d="M15 39 H149" stroke="#b49d7c" stroke-width=".7" stroke-dasharray="2 2"/>
          <text x="16" y="49" font-family="'IBM Plex Mono',monospace" font-size="5" fill="#7b6f5e">ОТКУДА: —</text>
          <text x="79" y="49" font-family="'IBM Plex Mono',monospace" font-size="5" fill="#7b6f5e">КУДА: —</text>
          <text x="132" y="49" font-family="'IBM Plex Mono',monospace" font-size="5" fill="#913F42">01.01</text>
          <g transform="rotate(-16 90 65)">
            <circle cx="90" cy="19" r="31" fill="none" stroke="#913F42" stroke-width="1.4" opacity=".55"/>
            <text x="90" y="17" text-anchor="middle" font-family="'PT Serif',serif" font-size="7" fill="#913F42" opacity=".8">МЕСТО</text>
            <text x="90" y="26" text-anchor="middle" font-family="'PT Serif',serif" font-size="8" fill="#913F42" opacity=".8">ЕСТЬ</text>
          </g>
        </g>
      </g>
      <path d="M31 166 C73 157 146 158 186 166" fill="none" stroke="#b58c59" stroke-width="1" opacity=".5"/>`
  };

  return open + (icons[key] || icons.ticket) + close;
};
