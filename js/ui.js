// Tiny UI helpers: escaping, icons, color utilities.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

const I = (d, extra = '') => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
export const icons = {
  home: I('<path d="M3.5 10.8 12 4l8.5 6.8V19a1.5 1.5 0 0 1-1.5 1.5h-3.5V14h-7v6.5H5A1.5 1.5 0 0 1 3.5 19z"/>'),
  field: I('<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M12 5.5v13M7.5 8.5v2M16.5 8.5v2M7.5 13.5v2M16.5 13.5v2"/>'),
  roster: I('<circle cx="9" cy="8.5" r="3.2"/><path d="M3.2 19.5c.5-3.4 3-5.2 5.8-5.2s5.3 1.8 5.8 5.2"/><path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.6c1.7.7 3 2.3 3.3 4.9"/>'),
  schedule: I('<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  trophy: I('<path d="M7.5 4h9v5.2a4.5 4.5 0 0 1-9 0zM7.5 6H4.5c0 3 1.3 4.6 3.4 4.8M16.5 6h3c0 3-1.3 4.6-3.4 4.8M12 13.7V17M8.5 20h7M10 17h4"/>'),
  sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/>'),
  moon: I('<path d="M20 14.2A8 8 0 0 1 9.8 4a8 8 0 1 0 10.2 10.2z"/>'),
  auto: I('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17" /><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none"/>'),
  chev: I('<path d="m9 6 6 6-6 6"/>'),
  down: I('<path d="m6 9 6 6 6-6"/>'),
  close: I('<path d="M6 6l12 12M18 6 6 18"/>'),
  search: I('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-3.6-3.6"/>'),
  offline: I('<path d="M3 3l18 18M8.7 8.8A9 9 0 0 0 4 11.6M5.6 15a9 9 0 0 1 3-1.9M16 11.6a9 9 0 0 0-3.4-1.5M12 19h.01M9.2 17a4.2 4.2 0 0 1 5.6 0"/>'),
  info: I('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  up: I('<path d="m6 15 6-6 6 6"/>'),
};
export const football = (cls = '') => `<svg class="fb ${cls}" viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(-35 12 12)"><ellipse cx="12" cy="12" rx="10" ry="6.2" fill="currentColor"/><path d="M12 7.2v9.6M9.6 9.6h4.8M9.6 12h4.8M9.6 14.4h4.8" stroke="var(--fb-lace,#0C2340)" stroke-width="1.1" stroke-linecap="round"/></g></svg>`;

// ---- color ----
function hexToHsl(hex) {
  hex = hex.replace('#', ''); if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  const r = parseInt(hex.slice(0, 2), 16) / 255, g = parseInt(hex.slice(2, 4), 16) / 255, b = parseInt(hex.slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2;
  if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  return [h, s, l];
}
// Opponent gets ONE muted color: primary at ~60% saturation, lightness clamped so it reads on navy / white.
export function mutedColor(hex, light = false) {
  if (!hex) return light ? '#5b6b86' : '#8593ab';
  const [h, s, l] = hexToHsl(hex);
  if (s < 0.12) return light ? '#5b6b86' : '#8e9bb2';
  const L = light ? Math.min(Math.max(l, 0.3), 0.42) : Math.min(Math.max(l, 0.44), 0.6);
  return `hsl(${Math.round(h)} ${Math.round(s * 60)}% ${Math.round(L * 100)}%)`;
}
export const ord = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

export const lineChip = line => `<span class="mkt-chip" title="${esc(line.title)}"><b>${esc(line.short)}</b>${esc(line.text)}${line.kind === 'closing' ? '<i>close</i>' : ''}</span>`;
