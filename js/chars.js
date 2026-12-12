/* Personajes originales de Colorín: la Conejita y el Osito (los nombres se pueden cambiar en la app).
   Dibujados con SVG en estilo kawaii propio: cabezotas redondas, ojitos, cachetes rosados y contorno grueso.
   Con costume: 'devil' se disfrazan de diablitos tiernos (cuernitos, colita y tridente) para la review de humor. */
(function () {
  'use strict';

  const OL = '#4a3640';      // contorno
  const BLUSH = '#ffabc5';
  const NOSE = '#ff8fb3';
  const BEAR = '#e9b48a';
  const BEAR_IN = '#f9d6b9';
  const MUZZLE = '#fff4e8';
  const DEVIL = '#ff5f7e';   // disfraz de diablito

  const f = n => (Math.round(n * 10) / 10).toString();
  const S = (w = 5) => `stroke="${OL}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  const ell = (cx, cy, rx, ry, a = '') => `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" ${a}/>`;
  const circ = (cx, cy, r, a = '') => `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" ${a}/>`;

  function heart(cx, cy, s, fill, extra = '') {
    return `<path d="M${f(cx)} ${f(cy + s)} C${f(cx - s * 1.9)} ${f(cy - s * 0.2)} ${f(cx - s * 0.9)} ${f(cy - s * 1.55)} ${f(cx)} ${f(cy - s * 0.5)} C${f(cx + s * 0.9)} ${f(cy - s * 1.55)} ${f(cx + s * 1.9)} ${f(cy - s * 0.2)} ${f(cx)} ${f(cy + s)} Z" fill="${fill}" ${extra}/>`;
  }

  function eyes(expr, lx, rx, y) {
    const open = (x, k = 1) =>
      ell(x, y, 6.8 * k, 8.8 * k, `fill="${OL}"`) +
      circ(x + 2.4 * k, y - 3.3 * k, 2.6 * k, 'fill="#fff"') +
      (k > 1 ? circ(x - 2.3 * k, y + 3.2 * k, 1.3 * k, 'fill="#fff"') : '');
    const happy = x => `<path d="M${f(x - 7.5)} ${f(y + 3)} Q${f(x)} ${f(y - 7.5)} ${f(x + 7.5)} ${f(y + 3)}" fill="none" ${S(4.4)}/>`;
    const calm = x => `<path d="M${f(x - 7.5)} ${f(y - 1)} Q${f(x)} ${f(y + 6.5)} ${f(x + 7.5)} ${f(y - 1)}" fill="none" ${S(4.4)}/>`;
    switch (expr) {
      case 'wink': return open(lx) + happy(rx);
      case 'happy': return happy(lx) + happy(rx);
      case 'sleepy': return calm(lx) + calm(rx);
      case 'love': return heart(lx, y + 1, 8.5, '#ff4f8b') + heart(rx, y + 1, 8.5, '#ff4f8b');
      case 'sparkle': return open(lx, 1.2) + open(rx, 1.2);
      case 'smirk': // mirada traviesa: cejitas inclinadas
        return open(lx) + open(rx) +
          `<path d="M${f(lx - 10)} ${f(y - 18)} L${f(lx + 8)} ${f(y - 12.5)}" fill="none" ${S(4)}/><path d="M${f(rx - 8)} ${f(y - 12.5)} L${f(rx + 10)} ${f(y - 18)}" fill="none" ${S(4)}/>`;
      default: return `<g class="blink">${open(lx)}${open(rx)}</g>`;
    }
  }

  function mouth(expr, x, y) {
    if (expr === 'happy' || expr === 'love' || expr === 'sparkle') {
      return `<path d="M${f(x - 7.5)} ${f(y - 1.5)} Q${f(x)} ${f(y + 10)} ${f(x + 7.5)} ${f(y - 1.5)} Z" fill="#ff7a9e" ${S(3.4)}/>`;
    }
    if (expr === 'sleepy') {
      return ell(x, y + 1.5, 3.2, 2.6, `fill="none" ${S(3)}`);
    }
    if (expr === 'smirk') { // sonrisa de lado con un colmillito
      return `<path d="M${f(x - 9)} ${f(y + 0.5)} Q${f(x - 1)} ${f(y + 8)} ${f(x + 11)} ${f(y - 3.5)}" fill="none" ${S(3.4)}/>` +
        `<path d="M${f(x + 1.5)} ${f(y + 4.2)} L${f(x + 4.6)} ${f(y + 10)} L${f(x + 7.2)} ${f(y + 1.6)} Z" fill="#fff" ${S(2.2)}/>`;
    }
    return `<path d="M${f(x - 9)} ${f(y)} Q${f(x - 4.5)} ${f(y + 5.5)} ${f(x)} ${f(y)} Q${f(x + 4.5)} ${f(y + 5.5)} ${f(x + 9)} ${f(y)}" fill="none" ${S(3.4)}/>`;
  }

  function flower(cx, cy, r = 8.5) {
    let petals = '';
    for (let i = 0; i < 5; i++) {
      const a = (i * 72 - 90) * Math.PI / 180;
      petals += circ(cx + Math.cos(a) * r * 1.05, cy + Math.sin(a) * r * 1.05, r, `fill="#ff8fb5" ${S(3.6)}`);
    }
    return `<g class="flower">${petals}${circ(cx, cy, r * 0.72, `fill="#ffd96a" ${S(3.6)}`)}</g>`;
  }

  function pencil(x, y, angle, color) {
    return `<g transform="translate(${x} ${y}) rotate(${angle})">
      <rect x="-4" y="-7" width="42" height="14" rx="3" fill="${color}" ${S(4)}/>
      <rect x="-9" y="-7" width="9" height="14" rx="3.5" fill="#ffc2d4" ${S(4)}/>
      <path d="M38 -7 L54 0 L38 7 Z" fill="#ffe2bd" ${S(4)}/>
      <path d="M48.5 -2.4 L54 0 L48.5 2.4 Z" fill="${color}" ${S(2.5)}/>
    </g>`;
  }

  /* ---------- disfraz de diablito ---------- */
  function horn(x, y, dir) { // cuernito redondeado, inclinado hacia afuera
    return `<g transform="translate(${x} ${y}) rotate(${dir * 16})"><path d="M-10.5 3 Q-10 -15 ${dir * 3} -25 Q9.5 -11 10.5 3 Z" fill="${DEVIL}" ${S(4.4)}/>` +
      `<path d="M${-dir * 3} -4 Q${-dir * 2.5} -12 ${dir * 1.5} -17" fill="none" stroke="#ffc6d2" stroke-width="3" stroke-linecap="round"/></g>`;
  }
  const horns = who => (who === 'bear' ? horn(73, 79, -1) + horn(127, 79, 1) : horn(84, 83, -1) + horn(116, 83, 1));
  function devilTail() { // colita con punta de flecha, asomando por un lado
    const d = 'M140 236 Q176 246 178 214 Q179 203 172 198';
    return `<g class="devil-tail"><path d="${d}" fill="none" stroke="${OL}" stroke-width="11" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${DEVIL}" stroke-width="5.5" stroke-linecap="round"/>` +
      `<path d="M172 199 L160 197 L170 182 L181 196 Z" fill="${DEVIL}" ${S(4)}/></g>`;
  }
  function trident(x, y, angle) {
    const p = 'M0 8 L0 -58 M-13 -50 L-13 -66 M0 -52 L0 -72 M13 -50 L13 -66 M-13 -50 Q0 -40 13 -50';
    return `<g class="trident" transform="translate(${x} ${y}) rotate(${angle})"><path d="${p}" fill="none" stroke="${OL}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<path d="${p}" fill="none" stroke="${DEVIL}" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  }

  /* ---------- cabezas (sistema de 200 x 200) ---------- */
  function bunnyHead(expr, opt) {
    return `
      <g class="ear ear-l"><g transform="rotate(-13 72 66)">${ell(72, 66, 20, 50, `fill="#fff" ${S()}`)}${ell(72, 70, 9.5, 35, 'fill="#ffc8d9"')}</g></g>
      <g class="ear ear-r"><g transform="rotate(17 128 66)">${ell(128, 66, 20, 50, `fill="#fff" ${S()}`)}${ell(128, 70, 9.5, 35, 'fill="#ffc8d9"')}</g></g>
      ${ell(100, 131, 76, 59, `fill="#fff" ${S()}`)}
      ${opt.flower === false ? '' : flower(52, 90)}
      ${eyes(expr, 70, 130, 133)}
      ${ell(100, 144, 6, 4.4, `fill="${NOSE}"`)}
      ${mouth(expr, 100, 152)}
      ${ell(52, 153, 12, 7, `fill="${BLUSH}" opacity=".85"`)}${ell(148, 153, 12, 7, `fill="${BLUSH}" opacity=".85"`)}
    `;
  }

  function bearHead(expr) {
    return `
      <g class="ear ear-l">${circ(46, 76, 25, `fill="${BEAR}" ${S()}`)}${circ(47.5, 78, 13, `fill="${BEAR_IN}"`)}</g>
      <g class="ear ear-r">${circ(154, 76, 25, `fill="${BEAR}" ${S()}`)}${circ(152.5, 78, 13, `fill="${BEAR_IN}"`)}</g>
      ${ell(100, 130, 78, 61, `fill="${BEAR}" ${S()}`)}
      <path d="M92 71 Q97 60 103 66 Q107 58 113 66" fill="none" ${S(4.2)}/>
      ${ell(100, 152, 28, 20, `fill="${MUZZLE}"`)}
      ${eyes(expr, 68, 132, 128)}
      <path d="M90.5 141 Q100 133.5 109.5 141 Q105 149.5 100 150 Q95 149.5 90.5 141 Z" fill="${OL}"/>
      ${circ(96.5, 139.5, 1.8, 'fill="#fff" opacity=".7"')}
      <path d="M100 150 L100 154" fill="none" ${S(3.4)}/>
      ${mouth(expr, 100, 155)}
      ${ell(48, 150, 12, 7, `fill="${BLUSH}" opacity=".8"`)}${ell(152, 150, 12, 7, `fill="${BLUSH}" opacity=".8"`)}
    `;
  }

  /* ---------- brazos ---------- */
  function arm(cx, cy, rot, fill) {
    return `<g transform="rotate(${rot} ${cx} ${cy})">${ell(cx, cy, 10.5, 17, `fill="${fill}" ${S()}`)}</g>`;
  }
  function armsBack(arms, fill) {
    let s = '';
    if (arms === 'up' || arms === 'cheer') { s += arm(30, 166, -42, fill) + arm(170, 166, 42, fill); }
    if (arms === 'wave') { s += arm(170, 166, 42, fill); }
    return s;
  }
  function armsFront(arms, fill) {
    let s = '';
    if (arms === 'down' || !arms) { s += arm(57, 206, 30, fill) + arm(143, 206, -30, fill); }
    if (arms === 'wave') { s += arm(57, 206, 30, fill); }
    if (arms === 'hold') { s += arm(66, 212, 58, fill) + arm(134, 212, -58, fill); }
    return s;
  }

  /* ---------- cuerpos (sistema de 200 x 262) ---------- */
  function bunnyBody(opt) {
    const W = '#fff';
    let s = armsBack(opt.arms, W);
    s += ell(80, 247, 16, 9.5, `fill="${W}" ${S()}`) + ell(120, 247, 16, 9.5, `fill="${W}" ${S()}`);
    s += `<path d="M70 176 Q100 166 130 176 L148 235 Q100 253 52 235 Z" fill="#ffb3cd" ${S()}/>`;
    s += `<path d="M60 225 Q100 239 140 225" fill="none" stroke="#fff" stroke-width="3.2" stroke-dasharray="0.1 8" stroke-linecap="round"/>`;
    s += heart(100, 210, 7, '#fff');
    s += armsFront(opt.arms, W);
    return s;
  }

  function bearBody(opt) {
    let s = armsBack(opt.arms, BEAR);
    s += ell(80, 247, 16, 9.5, `fill="${BEAR}" ${S()}`) + ell(120, 247, 16, 9.5, `fill="${BEAR}" ${S()}`);
    s += `<path d="M68 176 Q100 166 132 176 L144 234 Q100 252 56 234 Z" fill="${BEAR}" ${S()}/>`;
    s += ell(100, 220, 23, 17, `fill="${MUZZLE}"`);
    s += armsFront(opt.arms, BEAR);
    return s;
  }

  function bowTie(cx, cy) {
    return `<g class="bowtie"><path d="M${cx} ${cy} L${cx - 17} ${cy - 10} Q${cx - 21} ${cy} ${cx - 17} ${cy + 10} Z" fill="#8cc8ff" ${S(4)}/>
      <path d="M${cx} ${cy} L${cx + 17} ${cy - 10} Q${cx + 21} ${cy} ${cx + 17} ${cy + 10} Z" fill="#8cc8ff" ${S(4)}/>
      ${circ(cx, cy, 5, `fill="#5aa9f0" ${S(3.5)}`)}</g>`;
  }

  function item(kind, who) {
    if (kind === 'pencil') return pencil(150, 222, -58, who === 'bear' ? '#7cc4ff' : '#ff6f9f');
    if (kind === 'trident') return trident(154, 238, 14);
    if (kind === 'heart') return heart(100, 214, 19, '#ff6f9f', S(4.5)) + `<path d="M88 205 Q91 200 96 201" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".8"/>`;
    if (kind === 'book') {
      return `<g transform="translate(100 214)"><path d="M-30 -14 Q-15 -20 0 -12 Q15 -20 30 -14 L30 16 Q15 10 0 18 Q-15 10 -30 16 Z" fill="#fff" ${S(4.5)}/>
        <path d="M0 -12 L0 18" ${S(3.5)}/><path d="M-22 -6 Q-12 -9 -6 -5 M-22 2 Q-12 -1 -6 3 M6 -5 Q12 -9 22 -6 M6 3 Q12 -1 22 2" fill="none" stroke="#f5a9c4" stroke-width="3" stroke-linecap="round"/></g>`;
    }
    return '';
  }

  /* ---------- API pública ---------- */
  function make(who, o = {}) {
    const opt = Object.assign({ body: false, expr: 'normal', arms: 'down', item: null, cls: '', costume: null }, o);
    const devil = opt.costume === 'devil';
    if (devil) opt.flower = false; // los cuernitos van en lugar de la flor
    const head = (who === 'bear' ? bearHead(opt.expr) : bunnyHead(opt.expr, opt)) + (devil ? horns(who) : '');
    const label = who === 'bear' ? 'Osito' : 'Conejita';
    if (!opt.body) {
      return `<svg class="char char-${who} ${opt.cls}" viewBox="0 0 200 196" role="img" aria-label="${label}"><g class="char-head">${head}</g></svg>`;
    }
    const body = (devil ? devilTail() : '') + (who === 'bear' ? bearBody(opt) : bunnyBody(opt));
    const extra = who === 'bear' ? bowTie(100, 188) : '';
    const front = (opt.arms === 'hold' ? '' : '') + item(opt.item, who);
    return `<svg class="char char-${who} ${opt.cls}" viewBox="0 0 200 262" role="img" aria-label="${label}">
      <g class="char-body">${body}</g><g class="char-head">${head}</g>${extra}${front}</svg>`;
  }

  window.Chars = {
    bunny: o => make('bunny', o),
    bear: o => make('bear', o),
    heart,
    flower: (size = 24) => `<svg viewBox="30 68 44 44" width="${size}" height="${size}" aria-hidden="true">${flower(52, 90)}</svg>`,
  };
})();
