import { esc } from './ui.js';

// ---------- Field strip (matches the Graphic Designer spec) --------------------------------------------
// 120-yard scale on a 358x40 canvas (2.983 px/yd). x = (10 + yardsFromAuburnGoal) * 2.983. Auburn's end zone is always on the left.
export const YD = 358 / 120;
const fx = y => (10 + y) * YD;
export function fieldSVG({ me, opp, ball, aubBall, toGo, driveFrom, driveTo, showBall = true }) {
  const W = 358, H = 40;
  let s = `<svg class="field" viewBox="0 0 ${W} ${H}" role="img" aria-label="Field position"><defs><clipPath id="fclip"><rect width="${W}" height="${H}" rx="10"/></clipPath>
    <linearGradient id="trailR" x1="0" x2="1"><stop offset="0" stop-color="#E87722" stop-opacity="0"/><stop offset="1" stop-color="#E87722" class="trail-op"/></linearGradient>
    <linearGradient id="trailL" x1="1" x2="0"><stop offset="0" stop-color="#E87722" stop-opacity="0"/><stop offset="1" stop-color="#E87722" class="trail-op"/></linearGradient></defs><g clip-path="url(#fclip)">`;
  for (let i = 0; i < 12; i++) s += `<rect x="${(i * 10 * YD).toFixed(1)}" width="${(10 * YD).toFixed(1)}" height="${H}" class="stripe${1 + i % 2}"/>`;
  s += `<rect x="0" width="${(10 * YD).toFixed(1)}" height="${H}" class="ez-me"/><rect x="${(110 * YD).toFixed(1)}" width="${(10 * YD).toFixed(1)}" height="${H}" class="ez-opp"/>`;
  for (let k = 0; k <= 10; k++) s += `<line x1="${fx(10 * k).toFixed(1)}" x2="${fx(10 * k).toFixed(1)}" y2="${H}" class="yl" stroke-width="${k === 0 || k === 10 ? 1.5 : 1}"/>`;
  for (let k = 0; k < 100; k++) { if (k % 5 === 0) continue; const x = fx(k).toFixed(1); s += `<line x1="${x}" x2="${x}" y1="14" y2="17" class="yl tick"/><line x1="${x}" x2="${x}" y1="23" y2="26" class="yl tick"/>`; }
  s += `<text transform="translate(${(5 * YD).toFixed(1)},20) rotate(-90)" text-anchor="middle" dominant-baseline="central" class="ezt me">${esc(me)}</text>`;
  s += `<text transform="translate(${(115 * YD).toFixed(1)},20) rotate(90)" text-anchor="middle" dominant-baseline="central" class="ezt opp">${esc(opp)}</text>`;
  if (ball != null && showBall) {
    const dir = aubBall ? 1 : -1;
    const bx = fx(ball);
    if (driveFrom != null) { const a = fx(driveFrom); const x0 = Math.min(a, bx), w = Math.abs(bx - a); if (w > 1) s += `<rect x="${x0.toFixed(1)}" width="${w.toFixed(1)}" height="${H}" fill="url(#${dir > 0 ? 'trailR' : 'trailL'})"/>`; }
    const tgx = toGo != null ? fx(Math.max(0, Math.min(100, ball + dir * toGo))) : null;
    const chevStart = (tgx ?? bx) + dir * 14;
    for (let i = 0; i < 3; i++) { const x = chevStart + dir * i * 14; if (x > fx(2) && x < fx(97)) s += `<path d="M${x.toFixed(1)} 15 l${6 * dir} 5 l${-6 * dir} 5" class="chev" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`; }
    if (tgx != null) s += `<line x1="${tgx.toFixed(1)}" x2="${tgx.toFixed(1)}" y2="${H}" class="ltg-case" stroke-width="7"/><line x1="${tgx.toFixed(1)}" x2="${tgx.toFixed(1)}" y2="${H}" class="ltg" stroke-width="3"/>`;
    s += `<line x1="${bx.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${H}" class="los-case" stroke-width="7"/><line x1="${bx.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${H}" class="los" stroke-width="3"/>`;
  }
  s += '</g>';
  if (ball != null && showBall) {
    const bx = fx(ball);
    s += `<g class="ballg" style="transform:translate(${(bx - 11).toFixed(1)}px,13px)"><path d="M1.5 7 C5 0.5 19 0.5 22.5 7 C19 13.5 5 13.5 1.5 7Z" transform="scale(.9,1)" class="ballf"/><path d="M7 7h8M9 5v4M11.5 5v4M14 5v4" stroke="#fff" stroke-width="1.1" stroke-linecap="round" transform="translate(-1,0)" fill="none"/></g>`;
  }
  return s + '</svg>';
}
export function fieldNums() {
  return [[1, 10], [2, 20], [3, 30], [4, 40], [5, 50], [6, 40], [7, 30], [8, 20], [9, 10]].map(([n, v]) => `<span style="left:${(((10 + n * 10) * YD) / 358 * 100).toFixed(2)}%">${v}</span>`).join('');
}

// ---------- Win probability chart -------------------------------------------------------------------
// pts: [{t: elapsedSeconds, wp: 0..1 (Auburn), score?: {team:'me'|'opp', text}}]
export function wpChartSVG(pts, { totalT = 3600, id = 'wp' } = {}) {
  const W = 360, H = 168, pl = 30, pr = 10, pt = 12, pb = 22;
  const iw = W - pl - pr, ih = H - pt - pb;
  const X = t => pl + (t / totalT) * iw, Y = p => pt + (1 - p) * ih;
  if (!pts.length) return '';
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.wp).toFixed(1)}`).join('');
  const area = `${path}L${X(pts[pts.length - 1].t).toFixed(1)},${Y(.5)}L${X(pts[0].t).toFixed(1)},${Y(.5)}Z`;
  const q = [0, 900, 1800, 2700, 3600].filter(v => v <= totalT).map((v, i) => `<line x1="${X(v)}" x2="${X(v)}" y1="${pt}" y2="${pt + ih}" class="wp-q"/>${i < 4 && v < totalT ? `<text x="${X(v + 450)}" y="${H - 6}" class="wp-ql" text-anchor="middle">Q${i + 1}</text>` : ''}`).join('');
  const markers = pts.filter(p => p.score).map(p => `<circle cx="${X(p.t).toFixed(1)}" cy="${Y(p.wp).toFixed(1)}" r="3.2" class="wp-m ${p.score.team}"><title>${esc(p.score.text)}</title></circle>`).join('');
  const last = pts[pts.length - 1];
  return `<svg class="wpchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Win probability chart" data-total="${totalT}">
    <defs><clipPath id="${id}-up"><rect x="${pl}" y="${pt}" width="${iw}" height="${ih / 2}"/></clipPath><clipPath id="${id}-dn"><rect x="${pl}" y="${pt + ih / 2}" width="${iw}" height="${ih / 2}"/></clipPath>
      <linearGradient id="${id}-gu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--orange)" stop-opacity=".55"/><stop offset="1" stop-color="var(--orange)" stop-opacity=".04"/></linearGradient>
      <linearGradient id="${id}-gd" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="var(--opp)" stop-opacity=".5"/><stop offset="1" stop-color="var(--opp)" stop-opacity=".04"/></linearGradient></defs>
    <rect x="${pl}" y="${Y(.55)}" width="${iw}" height="${Y(.45) - Y(.55)}" class="wp-band"/>
    ${q}
    <path d="${area}" fill="url(#${id}-gu)" clip-path="url(#${id}-up)"/><path d="${area}" fill="url(#${id}-gd)" clip-path="url(#${id}-dn)"/>
    <line x1="${pl}" x2="${pl + iw}" y1="${Y(.5)}" y2="${Y(.5)}" class="wp-50"/>
    <text x="${pl - 6}" y="${Y(1) + 4}" class="wp-yl" text-anchor="end">100</text><text x="${pl - 6}" y="${Y(.5) + 4}" class="wp-yl" text-anchor="end">50</text><text x="${pl - 6}" y="${Y(0) + 1}" class="wp-yl" text-anchor="end">0</text>
    <path d="${path}" class="wp-line"/>${markers}
    <g class="wp-cursor" style="display:none"><line y1="${pt}" y2="${pt + ih}" class="wp-cl"/><circle r="4" class="wp-cd"/></g>
    <circle cx="${X(last.t).toFixed(1)}" cy="${Y(last.wp).toFixed(1)}" r="3.6" class="wp-end"/>
  </svg>`;
}
