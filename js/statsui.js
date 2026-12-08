// Roster > Stats: Players (per-category tables) and Team (us vs opponents), plus the season block on the player card.
// Shared verbatim by Auburn and Alabama. Data: ESPN core athletes/{id}/statistics (lazy, per category) and site teams/{id}/statistics.
import { getJSON, URLS, logo, TEAM_ID } from './api.js';
import { esc } from './ui.js';
import { emptyInline } from './game.js';
import * as P from './pstats.js';

let A = null, H = null;
const S = { mode: null, cat: null, sort: {}, per: 'tot', all: false, token: 0 };
const AT = new Map();                                  // athlete id -> reduced stats | null (no stats)
let NONE = null;
const NONE_KEY = () => A.pfx + '-nostat';
const season = () => (A.seasons && A.seasons.currentYear) || A.season || new Date().getFullYear();
const noneSet = () => {
  if (NONE) return NONE; NONE = new Map();
  try { const o = JSON.parse(localStorage.getItem(NONE_KEY()) || '{}'); if (o.y === season() && Date.now() - o.t < 3 * 3600e3) (o.ids || []).forEach(i => NONE.set(i, 1)); } catch { }
  return NONE;
};
const saveNone = () => { try { localStorage.setItem(NONE_KEY(), JSON.stringify({ y: season(), t: Date.now(), ids: [...noneSet().keys()] })); } catch { } };

export function setup(app, helpers) { A = app; H = helpers; }
const mode = () => S.mode || (S.mode = sessionStorage.getItem(A.pfx + '-smode') === 'team' ? 'team' : 'players');
const curCat = () => S.cat || (S.cat = sessionStorage.getItem(A.pfx + '-scat') || 'passing');

// ---------- data
export async function loadAthlete(id) {
  id = String(id);
  if (AT.has(id)) return AT.get(id);
  if (noneSet().has(id)) { AT.set(id, null); return null; }
  try {
    const r = await getJSON(URLS.athleteStats(id, season()), { map: P.reduceAthlete, maxAge: 10 * 60e3 });
    AT.set(id, r.data || null); if (r.stale) A.statsStale = Math.min(A.statsStale || Infinity, r.fetchedAt);
    if (!r.data) { noneSet().set(id, 1); saveNone(); }
    return r.data || null;
  } catch (e) {
    if (/HTTP 404/.test(String(e))) { AT.set(id, null); noneSet().set(id, 1); saveNone(); return null; }
    return undefined;                                  // offline / error and nothing saved: unknown (not cached as "none")
  }
}
async function pool(items, n, fn, onTick) {
  let i = 0, done = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const it = items[i++]; await fn(it); onTick?.(++done, items.length); } }));
}

// ---------- layout pieces
const pill = (act, attrs, label, on, extra = '') => `<button class="pill pill--md ${on ? 'on' : ''} ${extra}" data-action="${act}" ${attrs} aria-pressed="${on}">${label}</button>`;
export function toolsHTML() {
  const m = mode();
  const sw = `<div class="ssub"><div class="pgrp" role="group" aria-label="Stats view">${pill('st-mode', 'data-k="players"', 'Players', m === 'players')}${pill('st-mode', 'data-k="team"', 'Team', m === 'team')}</div><span class="ssea">${esc(String(season()))} \u00b7 Regular season</span></div>`;
  const chips = m === 'players' ? `<div class="chips scroll scat" id="sc" role="tablist">${P.CATS.map(c => `<button class="pill pill--md scb ${curCat() === c.k ? 'on' : ''}" role="tab" aria-selected="${curCat() === c.k}" data-action="st-cat" data-k="${c.k}">${c.label}</button>`).join('')}</div>` : '';
  return sw + chips;
}
export const bodyHTML = () => '<div class="pad stpad" id="rbody"></div>';
export function mount() { S.token++; mode() === 'team' ? paintTeam() : paintPlayers(); }

const note = () => {
  const st = A.statsStale; const stale = st && st !== Infinity ? ` \u00b7 offline, saved ${new Date(st).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '';
  return `<p class="dnote stnote">Source: ESPN, ${esc(String(season()))} regular season${stale}. Postseason games are not included in ESPN\u2019s season totals.</p>`;
};

// ---------- players
async function paintPlayers() {
  const el = document.getElementById('rbody'); if (!el) return;
  const catKey = curCat(), token = ++S.token;
  const cands = P.candidates(A.rosterList, catKey);
  const need = cands.filter(p => !AT.has(p.id));
  if (need.length) {
    el.innerHTML = `<div class="stload" role="status"><div class="sk sk-row"></div><p id="stprog">Loading ${esc(P.cat(catKey).label.toLowerCase())} stats\u2026 0/${need.length}</p></div>`;
    await pool(need, 6, p => loadAthlete(p.id), (d, n) => { const e = document.getElementById('stprog'); if (e && S.token === token) e.textContent = `Loading ${P.cat(catKey).label.toLowerCase()} stats\u2026 ${d}/${n}`; });
    if (S.token !== token || !document.getElementById('rbody')) return;
  }
  const entries = cands.map(p => ({ p, id: p.id, name: p.name, a: AT.get(p.id) })).filter(e => e.a);
  const sk = S.sort[catKey] || { key: P.SORT_DEFAULT[catKey], dir: 'desc' };
  const { rows, hidden, total, leaders } = P.buildRows(entries, catKey, { sortKey: sk.key, dir: sk.dir, showAll: S.all });
  const c = P.cat(catKey);
  if (!rows.length) {
    const unknown = cands.length && cands.every(p => AT.get(p.id) === undefined);
    el.innerHTML = emptyInline(unknown ? 'Stats unavailable' : `No ${c.label.toLowerCase()} stats yet`, unknown ? 'We couldn\u2019t load player stats and nothing is saved yet.' : `Nobody has recorded ${c.label.toLowerCase()} stats this season.`) + note();
    return;
  }
  const th = c.cols.map((col, i) => { const on = sk.key === col.h; return `<th class="${on ? 'on' : ''}" aria-sort="${on ? (sk.dir === 'asc' ? 'ascending' : 'descending') : 'none'}"><button data-action="st-sort" data-k="${esc(col.h)}">${esc(col.h)}${on ? `<i class="ar">${sk.dir === 'asc' ? '\u25B2' : '\u25BC'}</i>` : ''}</button></th>`; }).join('');
  const body = rows.map(r => {
    const p = r.p, isOn = i => c.cols[i].h === sk.key;
    const cells = r.vals.map((v, i) => `<td class="${isOn(i) ? 'on' : ''}"><span class="v${leaders[i] != null && v.n === leaders[i] ? ' ldr' : ''}">${esc(v.t)}</span></td>`).join('');
    return `<tr data-action="player" data-id="${p.id}" data-name="${esc(p.name)}"><td class="nm"><span class="nmc">${H.nbadge(p.jersey, 'nb--sm')}<span class="nmt"><b><span class="nmn">${esc(H.lastName(p.name))}</span>${H.starFor(p.name, p.jersey)}</b><i>${esc(p.pos || '')}</i></span></span></td>${cells}</tr>`;
  }).join('');
  el.innerHTML = `<div class="stwrap"><div class="stbl" id="stbl"><table><thead><tr><th class="nm">${esc(c.label)}</th>${th}</tr></thead><tbody>${body}</tbody></table></div></div>
    <div class="stfoot"><span>${rows.length} player${rows.length === 1 ? '' : 's'}${S.all ? ' \u00b7 all with any stat' : ''}</span>${hidden > 0 && !S.all ? `<button class="stlink" data-action="st-all">Show all (${total})</button>` : (S.all && rows.some(r => !(r.prim > 0))) ? `<button class="stlink" data-action="st-all">Hide zero</button>` : ''}</div>${note()}`;
  fit();
}
// the table scrolls inside its own box (sticky header + sticky name column); size it to the space under the tools
function fit() {
  const box = document.getElementById('stbl'); if (!box) return;
  const top = box.getBoundingClientRect().top + window.scrollY, tab = (document.getElementById('tabbar')?.offsetHeight || 64);
  const h = Math.max(240, window.innerHeight - (top - window.scrollY) - tab - 104);
  box.style.maxHeight = h + 'px';
  const upd = () => { box.classList.toggle('sx', box.scrollLeft > 2); box.parentElement.classList.toggle('more', box.scrollLeft + box.clientWidth < box.scrollWidth - 2); };
  box.addEventListener('scroll', upd, { passive: true }); upd();
}
window.addEventListener('resize', () => { if (document.getElementById('stbl')) fit(); });

// ---------- team
async function paintTeam() {
  const el = document.getElementById('rbody'); if (!el) return;
  const token = ++S.token;
  el.innerHTML = '<div class="stload"><div class="sk sk-row"></div><div class="sk sk-row"></div><div class="sk sk-row"></div></div>';
  let t = null, stale = 0;
  try { const r = await getJSON(URLS.teamStats(), { maxAge: 5 * 60e3 }); t = P.parseTeam(r.data); stale = r.stale ? r.fetchedAt : 0; } catch { }
  if (S.token !== token || !document.getElementById('rbody')) return;
  if (stale) A.statsStale = stale; else if (t) A.statsStale = 0;
  if (!t) { el.innerHTML = emptyInline('Team stats unavailable', 'We couldn\u2019t load team stats and nothing is saved yet.'); return; }
  const table = P.teamTable(t, S.per);
  if (!table.length) { el.innerHTML = emptyInline('No team stats yet', 'ESPN hasn\u2019t posted team stats for this season.'); return; }
  const rowsHTML = table.map(sec => `<h3 class="tsec">${esc(sec.sec)}</h3>${sec.rows.map(r => {
    const c = P.compare(r);
    const mg = r.margin != null ? (r.margin > 0 ? ' pos' : r.margin < 0 ? ' neg' : '') : '';
    return `<div class="trow"><span class="tv u ${c.u}${mg}">${esc(r.un)}</span><span class="tl">${esc(r.l)}</span><span class="tv o ${c.o}">${esc(r.ov2)}</span>${r.bar ? `<span class="tbar" aria-hidden="true"><i style="width:${c.share}%"></i></span>` : ''}</div>`;
  }).join('')}`).join('');
  const opp = '<span class="oppd" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="3.4"/><path d="M5 20c0-4 3.1-6 7-6s7 2 7 6"/></svg></span>';
  el.innerHTML = `<div class="tteam"><div class="thead"><div class="tc"><img src="${logo(TEAM_ID)}" alt="" width="32" height="32"><b>${esc(A.me?.short || A.me?.name || '')}</b></div><span class="tvs">vs</span><div class="tc">${opp}<b>Opponents</b></div></div>
    <div class="tper"><div class="pgrp" role="group" aria-label="Totals or per game">${pill('st-per', 'data-k="tot"', 'Totals', S.per === 'tot')}${pill('st-per', 'data-k="pg"', 'Per game', S.per === 'pg')}</div><span class="tgp">${esc(String(table.gp || ''))} games</span></div>
    ${rowsHTML}<p class="dnote stnote">Opponents = what opposing offenses did against ${esc(A.me?.short || A.me?.name || 'us')}. Source: ESPN, ${esc(String(season()))} regular season${A.statsStale ? ' \u00b7 offline, saved ' + esc(new Date(A.statsStale).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) : ''}.</p></div>`;
  A.setStale?.(stale);
}

// ---------- player card: "2026 season" tiles
export function seasonHTML(a, pos) {
  const cats = P.cardCategories(a, pos);
  if (!cats.length) return null;
  const tiles = cats.map(k => `<div class="tiles"><span class="tcat">${esc(P.cat(k).label)}</span>${P.tileValues(a, k).map(x => `<div class="tile"><b>${esc(x.t)}</b><i>${esc(x.h)}</i></div>`).join('')}</div>`).join('');
  return `<section class="pbox season"><h4>${esc(String(season()))} season <i>regular season${a.gp != null ? ` \u00b7 ${a.gp} GP` : ''}</i></h4>${tiles}</section>`;
}

// ---------- actions
export function onAction(a, el) {
  switch (a) {
    case 'st-mode': S.mode = el.dataset.k; try { sessionStorage.setItem(A.pfx + '-smode', S.mode); } catch { } A.repaintRoster(); return true;
    case 'st-cat': S.cat = el.dataset.k; S.all = false; try { sessionStorage.setItem(A.pfx + '-scat', S.cat); } catch { } document.querySelectorAll('#sc .scb').forEach(b => { const on = b.dataset.k === S.cat; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }); paintPlayers(); return true;
    case 'st-sort': { const k = el.dataset.k, cur = S.sort[S.cat] || { key: P.SORT_DEFAULT[S.cat], dir: 'desc' }; S.sort[S.cat] = { key: k, dir: cur.key === k ? (cur.dir === 'desc' ? 'asc' : 'desc') : 'desc' }; paintPlayers(); return true; }
    case 'st-all': S.all = !S.all; paintPlayers(); return true;
    case 'st-per': S.per = el.dataset.k; paintTeam(); return true;
    case 'glog': { const open = el.getAttribute('aria-expanded') !== 'true'; el.setAttribute('aria-expanded', open); const b = el.nextElementSibling; if (b) b.hidden = !open; return true; }
  }
  return false;
}
