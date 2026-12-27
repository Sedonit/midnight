/* Финальная комната с печью. */
window.ART = window.ART || {};

ART.roomScene = function () {
  const snow = Array.from({ length: 18 }, (_, i) => {
    const x = 244 + ((i * 31) % 108);
    const y = 97 + ((i * 47) % 190);
    return `<circle class="room-snowflake" cx="${x}" cy="${y}" r="${.7 + (i % 3) * .5}" style="animation-delay:-${i * .8}s;animation-duration:${8 + (i % 4)}s"/>`;
  }).join("");
  return `<svg class="room-art" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="room-wall" x1="0" y1="0" x2=".7" y2="1">
        <stop stop-color="#7f5b4a"/><stop offset=".45" stop-color="#9b7358"/><stop offset="1" stop-color="#b58b68"/>
      </linearGradient>
      <linearGradient id="room-fire" x1="0" y1="1" x2="0" y2="0">
        <stop stop-color="#913F42"/><stop offset=".5" stop-color="#d57b43"/><stop offset="1" stop-color="#f0c37a"/>
      </linearGradient>
      <linearGradient id="room-floor" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="#5b3f2f"/><stop offset="1" stop-color="#3b2a21"/>
      </linearGradient>
      <linearGradient id="room-window" x1="0" y1="0" x2=".4" y2="1">
        <stop stop-color="#3b4c4c"/><stop offset="1" stop-color="#718080"/>
      </linearGradient>
      <radialGradient id="fire-glow"><stop stop-color="#f1c076" stop-opacity=".55"/><stop offset="1" stop-color="#f1c076" stop-opacity="0"/></radialGradient>
      <filter id="room-grain">
        <feTurbulence type="fractalNoise" baseFrequency=".68" numOctaves="2" seed="73" result="n"/>
        <feColorMatrix in="n" type="saturate" values="0" result="g"/>
        <feComponentTransfer in="g" result="f"><feFuncA type="linear" slope=".12"/></feComponentTransfer>
        <feBlend in="SourceGraphic" in2="f" mode="multiply"/>
      </filter>
      <filter id="room-shadow"><feDropShadow dx="0" dy="8" stdDeviation="7" flood-color="#241b16" flood-opacity=".35"/></filter>
      <clipPath id="room-window-clip"><rect x="248" y="84" width="104" height="208" rx="4"/></clipPath>
    </defs>
    <rect width="390" height="844" fill="url(#room-wall)" filter="url(#room-grain)"/>
    <g opacity=".1" stroke="#2f211a" stroke-width="1">
      <path d="M0 64 H390 M0 128 H390 M0 192 H390 M0 256 H390 M0 320 H390 M0 384 H390 M0 448 H390"/>
      <path d="M64 0 V460 M128 0 V460 M192 0 V460 M256 0 V460 M320 0 V460"/>
    </g>
    <path d="M0 57 H390 V70 H0Z" fill="#5c4030"/>
    <path d="M0 447 H390 V466 H0Z" fill="#4d3528"/>
    <path d="M0 464 H390 V844 H0Z" fill="url(#room-floor)"/>
    <g opacity=".24" stroke="#291c15">
      <path d="M0 497 H390 M0 542 H390 M0 594 H390 M0 656 H390 M0 716 H390 M0 782 H390"/>
      <path d="M49 465 L26 844 M112 465 L103 844 M184 465 L184 844 M255 465 L271 844 M323 465 L350 844"/>
    </g>
    <path d="M0 680 C98 668 277 671 390 690 L390 754 C260 735 116 738 0 750Z" fill="#463126" opacity=".18"/>

    <g class="room-window" filter="url(#room-shadow)">
      <path d="M238 305 L238 90 Q238 73 256 73 H345 Q363 73 363 90 L363 305Z" fill="#4f382a"/>
      <g clip-path="url(#room-window-clip)">
        <rect x="248" y="84" width="104" height="208" fill="url(#room-window)"/>
        <circle cx="326" cy="117" r="16" fill="#ece4d4" opacity=".38"/>
        <g fill="#2d3e3a" opacity=".85">
          <path d="M248 213 C265 195 279 204 291 190 C305 174 318 184 328 174 C338 164 348 168 352 158 L352 292 L248 292Z"/>
          <path d="M251 230 C266 214 277 225 293 208 C305 195 319 206 331 195 C339 188 348 194 352 188 L352 292 L251 292Z" opacity=".55"/>
        </g>
        <g fill="#f2eadb" opacity=".8">
          <path d="M248 248 C278 239 299 250 322 242 C338 237 347 242 352 240 L352 292 L248 292Z"/>
        </g>
        <g>${snow}</g>
        <path d="M300 84 V292 M248 172 H352" stroke="#5b4230" stroke-width="6"/>
      </g>
      <path d="M239 304 H362 L371 315 H231Z" fill="#e5d6bc" stroke="#3c2b20" stroke-opacity=".35"/>
      <path d="M236 73 Q300 61 364 73" fill="none" stroke="#e4d5bb" stroke-width="8" stroke-linecap="round"/>
      <g fill="#913F42">
        <path d="M239 76 Q239 118 254 118 Q266 116 258 90 Q250 68 239 76Z"/>
        <path d="M362 76 Q362 118 348 118 Q336 116 344 90 Q352 68 362 76Z"/>
      </g>
    </g>

    <g class="room-fireplace" transform="translate(24 110)" filter="url(#room-shadow)">
      <rect x="0" y="0" width="165" height="337" rx="3" fill="#b19578" stroke="#4b3527" stroke-width="1.2"/>
      <g filter="url(#room-grain)">
        <rect x="9" y="8" width="147" height="321" fill="#c1a788"/>
        <path d="M9 12 H156 V28 H9Z" fill="#d4b998"/>
        <path d="M0 0 H165 V20 H0Z" fill="#6b4d37"/>
        <rect x="13" y="32" width="139" height="40" fill="#354638"/>
        <text x="82" y="47" text-anchor="middle" font-family="'PT Serif',serif" font-size="10" fill="#e9dfca">НИЧЕГО НЕ СГОРАЕТ</text>
        <text x="82" y="60" text-anchor="middle" font-family="'IBM Plex Mono',monospace" font-size="5.8" letter-spacing="1" fill="#c6b28f">ПОЛЕЗНОЕ ВОЗВРАЩАЕТСЯ СВЕТОМ</text>
      </g>
      <path d="M21 118 H144 V302 H21Z" fill="#3a2b23"/>
      <path d="M31 128 H134 V302 H31Z" fill="#2c211c"/>
      <path d="M18 106 H147 V119 H18Z" fill="#e5d6bc"/>
      <path d="M28 302 H137 V311 H28Z" fill="#5b4331"/>
      <g class="fire-logs" fill="#493024">
        <path d="M50 286 C68 264 98 264 119 286 L114 299 H55Z"/>
        <path d="M61 281 C74 257 101 259 110 280" fill="none" stroke="#8f513b" stroke-width="5" stroke-linecap="round"/>
      </g>
      <g class="fire" transform="translate(81 279)">
        <path d="M0 0 C-29 -15 -22 -49 -7 -68 C-12 -42 0 -45 3 -61 C12 -48 18 -41 17 -25 C26 -35 25 -49 20 -58 C40 -40 39 -8 0 0Z" fill="url(#room-fire)" class="fire-main"/>
        <path d="M-5 -7 C-17 -24 -9 -38 -1 -49 C1 -33 10 -36 9 -47 C20 -30 13 -9 -5 -7Z" fill="#f5d798" class="fire-inner"/>
        <path d="M6 -12 C2 -25 9 -31 13 -38 C16 -25 12 -17 6 -12Z" fill="#f7e7b7" opacity=".7"/>
        <circle cx="4" cy="-26" r="52" fill="url(#fire-glow)" class="fire-glow"/>
      </g>
      <g fill="#b58c59" opacity=".6">
        <circle cx="42" cy="298" r="1.4"/><circle cx="58" cy="291" r="1"/><circle cx="126" cy="296" r="1.2"/>
      </g>
      <path d="M7 334 H158 V351 H7Z" fill="#7c5941"/>
      <g transform="translate(124 12)">
        <rect width="27" height="8" fill="#e8ddc7"/>
        <path d="M4 8 V24" stroke="#e8ddc7" stroke-width="1"/>
        <circle cx="17" cy="15" r="7" fill="none" stroke="#e8ddc7" stroke-width="1.5"/>
        <path d="M17 10 V15 L20 17" stroke="#913F42" stroke-width="1" fill="none"/>
      </g>
      <g transform="translate(14 27)">
        <rect width="38" height="24" fill="#e9ddc6" transform="rotate(-4 19 12)"/>
        <path d="M5 8 H29 M5 12 H25 M5 16 H30" stroke="#9a8a72" stroke-width=".8" opacity=".8"/>
        <path d="M25 0 L38 0 L38 8" fill="#354638" opacity=".85"/>
      </g>
      <g transform="translate(17 374)">
        <rect width="182" height="10" fill="#6c4d37"/>
        <path d="M13 10 V18 M169 10 V18" stroke="#4d3526" stroke-width="4"/>
      </g>
      <g transform="translate(44 348)">
        <rect width="24" height="19" rx="7" fill="#eee5d5"/>
        <path d="M22 7 C29 7 28 16 22 15" fill="none" stroke="#c6b89e" stroke-width="2"/>
        <path d="M8 1 C5 -4 10 -7 8 -11 M15 1 C12 -5 17 -7 15 -12" stroke="#e9dac2" stroke-width="1" opacity=".35" fill="none"/>
      </g>
    </g>

    <g class="room-armchair" transform="translate(55 382)">
      <path d="M12 139 C1 118 14 82 31 68 C55 38 116 39 139 70 C154 89 157 126 149 144 L135 170 H28Z" fill="#913F42" stroke="#4e2c2d" stroke-opacity=".4" filter="url(#room-shadow)"/>
      <path d="M25 61 C43 33 96 28 124 53 C139 67 141 97 126 113 L37 113 C27 96 22 79 25 61Z" fill="#a44c4e"/>
      <path d="M37 111 C49 95 64 98 76 111 C88 98 107 98 121 112 L114 158 H42Z" fill="#7e3639"/>
      <path d="M6 98 C-3 112 3 139 18 144 L32 137 L29 108Z" fill="#9c4245"/>
      <path d="M151 95 C162 109 157 138 142 144 L130 136 L133 108Z" fill="#9c4245"/>
      <path d="M19 147 H154 L147 168 H25Z" fill="#59323a"/>
      <path d="M30 167 V194 M143 167 V194" stroke="#4d3028" stroke-width="7" stroke-linecap="round"/>
      <path d="M57 60 C70 49 95 49 107 60" fill="none" stroke="#b55b5e" stroke-width="1.5" opacity=".5"/>
      <g transform="translate(88 83) rotate(-4)">
        <rect width="43" height="32" fill="#d8c5a2"/>
        <path d="M5 7 H38 M5 12 H28 M5 17 H34" stroke="#9a8060" stroke-width=".9"/>
        <path d="M31 24 L38 17" stroke="#913F42" stroke-width="1.4"/>
      </g>
    </g>

    <g class="room-rug" opacity=".7">
      <path d="M43 508 C115 493 291 496 363 516 C352 555 317 578 205 581 C98 581 55 555 43 508Z" fill="#913F42"/>
      <path d="M68 516 C137 505 283 509 338 522 C322 548 287 561 206 563 C125 564 82 545 68 516Z" fill="#b58c59" opacity=".5"/>
      <path d="M91 516 C148 508 267 511 315 521" fill="none" stroke="#eee5d5" stroke-width="1.2" opacity=".35"/>
    </g>

    <g class="room-table" transform="translate(128 487)" filter="url(#room-shadow)">
      <ellipse cx="74" cy="8" rx="102" ry="28" fill="#866044"/>
      <path d="M-17 4 C7 -12 141 -12 165 4 L159 20 C133 7 26 7 -12 20Z" fill="#b58c59" opacity=".6"/>
      <path d="M6 18 C42 6 112 6 143 18 L137 116 C110 128 36 128 10 116Z" fill="#6f4f37"/>
      <path d="M21 98 V166 M123 99 V166" stroke="#543a2a" stroke-width="9"/>
      <path d="M21 160 C22 175 11 180 4 182 M123 160 C122 175 134 180 141 182" stroke="#543a2a" stroke-width="5" fill="none"/>
      <path d="M15 20 C47 9 100 9 133 20" fill="none" stroke="#a9855f" stroke-width="1.4" opacity=".55"/>
      <g class="room-candle" transform="translate(20 27)">
        <rect width="13" height="26" rx="2" fill="#ece0c9"/>
        <path d="M6 0 C3 -5 10 -6 7 -12" stroke="#f1d69b" stroke-width="1.4" fill="none" class="candle-flame"/>
        <ellipse cx="6" cy="-14" rx="3" ry="6" fill="#f3ca7d" opacity=".8"/>
        <circle cx="6" cy="-14" r="17" fill="url(#fire-glow)" opacity=".65"/>
        <rect x="-4" y="25" width="21" height="3" rx="1" fill="#B58C59"/>
      </g>
      <g class="room-letter" id="room-envelope-svg" transform="translate(48 48) rotate(-7)">
        <rect width="78" height="52" rx="2" fill="#eee5d5" stroke="#8b7458" stroke-width=".7"/>
        <path d="M0 0 L39 28 L78 0" fill="none" stroke="#b7a484" stroke-width="1"/>
        <path d="M0 51 L27 25 M78 51 L51 25" stroke="#c5b395" stroke-width=".8"/>
        <circle cx="39" cy="27" r="11" fill="#913F42"/>
        <circle cx="39" cy="27" r="8" fill="none" stroke="#e7cfa5" stroke-width=".7"/>
        <text x="39" y="29.5" text-anchor="middle" font-family="'PT Serif',serif" font-size="8" fill="#f0e3cd">31</text>
        <path d="M51 40 C60 33 66 38 69 43" fill="none" stroke="#6d5541" stroke-width=".8" opacity=".7"/>
      </g>
      <g class="room-gift" id="room-gift-svg" transform="translate(83 9) rotate(3)">
        <rect x="0" y="9" width="45" height="35" rx="2" fill="#354638"/>
        <rect x="-4" y="0" width="53" height="15" rx="2" fill="#435443"/>
        <path d="M22 0 V44" stroke="#B58C59" stroke-width="6"/>
        <path d="M22 0 C9 -12 2 3 22 6 C42 3 35 -12 22 0Z" fill="none" stroke="#B58C59" stroke-width="2.3"/>
        <path d="M7 20 C17 15 28 17 38 23" fill="none" stroke="#d9c29a" stroke-width=".8" opacity=".5"/>
        <path d="M35 37 C40 33 44 35 46 38" fill="none" stroke="#d9c29a" stroke-width=".8" opacity=".5"/>
      </g>
    </g>

    <g class="room-cat" transform="translate(286 577)">
      <ellipse cx="28" cy="21" rx="30" ry="14" fill="#4b3b32"/>
      <path d="M10 16 C10 2 22 -4 34 5 C45 13 42 25 28 25 C18 25 11 22 10 16Z" fill="#5d4b3e"/>
      <path d="M8 8 L5 0 L15 4 M38 4 L47 -1 L45 10" fill="#5d4b3e"/>
      <path d="M10 17 C18 13 28 16 35 20" fill="none" stroke="#806b58" stroke-width="1.2"/>
      <path d="M42 25 C58 29 61 38 50 41" fill="none" stroke="#554338" stroke-width="5" stroke-linecap="round"/>
      <path d="M20 14 C22 12 24 12 26 14 M32 15 C34 13 36 14 37 16" stroke="#2f2621" stroke-width="1" fill="none"/>
      <path d="M17 34 C23 39 31 40 38 36" fill="none" stroke="#8a735f" stroke-width="6" stroke-linecap="round"/>
    </g>

    <g class="room-details">
      <path d="M0 20 C65 44 106 23 157 35" fill="none" stroke="#354638" stroke-width="2"/>
      <g fill="#f3d59b">
        <circle cx="22" cy="30" r="3"/><circle cx="57" cy="41" r="2.6"/><circle cx="94" cy="33" r="2.3"/><circle cx="132" cy="30" r="2.9"/>
      </g>
      <g fill="#7b4d32" opacity=".8">
        <rect x="11" y="514" width="13" height="3" rx="1.5"/><rect x="297" y="507" width="12" height="3" rx="1.5"/>
      </g>
      <g transform="translate(297 390)">
        <rect width="69" height="90" rx="2" fill="#8b6c4d"/>
        <path d="M7 8 H62 V82 H7Z" fill="#d8c4a2"/>
        <text x="34" y="23" text-anchor="middle" font-family="'IBM Plex Mono',monospace" font-size="4" fill="#6c5c49">ДЕКАБРЬ</text>
        <text x="34" y="43" text-anchor="middle" font-family="'PT Serif',serif" font-size="14" fill="#34312B">31</text>
        <path d="M16 51 H52 M16 57 H44 M16 63 H49" stroke="#a39075" stroke-width=".8"/>
        <path d="M18 72 Q34 64 50 72" fill="none" stroke="#913F42" stroke-width="1.2" opacity=".6"/>
      </g>
      <g transform="translate(261 458)">
        <path d="M0 43 C0 19 11 3 26 3 C42 3 52 18 52 43Z" fill="#8a6b4b"/>
        <path d="M4 42 H48 L44 55 H8Z" fill="#6e523a"/>
        <g fill="#354638">
          <path d="M24 3 C11 -11 3 5 20 10 C28 13 28 -2 24 3Z"/>
          <path d="M27 5 C39 -9 48 8 31 13 C23 16 23 1 27 5Z"/>
          <path d="M26 1 C24 -17 37 -19 38 -5 C39 7 27 10 26 1Z"/>
        </g>
        <path d="M7 27 C16 18 37 17 46 26" fill="none" stroke="#9d7d57" stroke-width="1" opacity=".7"/>
      </g>
    </g>
  </svg>`;
};
