// Roster tab: Roster | Depth Chart control, Headshot / List view, number badge, starter stars.
// Shared verbatim by the Auburn and Alabama apps; team data comes from `app` and ./depth-data.js.
import { esc, icons } from './ui.js';
import { photo, emptyInline, emptyState } from './game.js';
import DEPTH from './depth-data.js';
import * as ST from './statsui.js';

let A = null;                                   // the shared app object
const S = { q: '', g: 'ALL', view: null, seg: null, dg: 'offense' };
const GROUPS = [['offense', 'Offense'], ['defense', 'Defense'], ['special', 'Special Teams']];

// ---------- starters (1st-string player at every depth chart position; none if there is no chart)
const norm = s => String(s || '').toLowerCase().replace(/[\u2019'`.]/g, '').replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '').replace(/[^a-z]+/g, ' ').trim();
const lastOf = name => norm(name).split(' ').pop();
const hasDepth = () => !!(DEPTH && DEPTH.groups && Object.values(DEPTH.groups).some(g => g && g.length));
let STARTERS = null;
function starters() {
  if (STARTERS) return STARTERS;
  STARTERS = { full: new Set(), last: new Set() };
  if (hasDepth()) for (const rows of Object.values(DEPTH.groups)) for (const r of rows) for (const pl of (r.slots[0] || [])) { STARTERS.full.add(norm(pl.name)); STARTERS.last.add(lastOf(pl.name) + '|' + pl.n); }
  return STARTERS;
}
export const isStarter = (name, jersey) => { const s = starters(); return s.full.has(norm(name)) || (jersey != null && jersey !== '' && s.last.has(lastOf(name) + '|' + jersey)); };
export const star = () => '<svg class="star" viewBox="0 0 24 24" role="img" aria-label="Starter"><title>Starter</title><path d="M12 2.4l2.95 6.2 6.8.9-5 4.7 1.3 6.7L12 17.6 5.95 20.9l1.3-6.7-5-4.7 6.8-.9z"/></svg>';
export const starFor = (name, jersey) => isStarter(name, jersey) ? star() : '';
export const nbadge = (j, cls = '') => (j !== undefined && j !== null && j !== '') ? `<b class="nb ${cls}">${esc(j)}</b>` : '';

// ---------- helpers
const POS = () => A.posGroups;
const viewMode = () => S.view || (S.view = localStorage.getItem(A.pfx + '-rview') === 'list' ? 'list' : 'head');
const segMode = () => S.seg || (S.seg = (v => (v === 'depth' || v === 'stats') ? v : 'players')(sessionStorage.getItem(A.pfx + '-rseg')));
const ht = p => (p.ht || '').replace(/ /g, '');
const wt = p => (p.wt || '').replace(/ ?lbs?/, '');
function filtered() {
  const q = S.q.trim().toLowerCase();
  const order = Object.fromEntries(POS().map((g, i) => [g[0], i]));
  return A.rosterList.filter(p => (S.g === 'ALL' || p.group === S.g) && (!q || [p.name, p.jersey, p.pos, p.home, p.exp].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => (order[a.group] - order[b.group]) || ((+a.jersey || 999) - (+b.jersey || 999)));
}
function findPlayer(name, n) {
  const k = norm(name), l = lastOf(name) + '|' + n;
  return A.rosterList.find(p => norm(p.name) === k) || A.rosterList.find(p => lastOf(p.name) + '|' + p.jersey === l) || null;
}
export const lastName = name => { const t = String(name).replace(/\b(Jr\.?|Sr\.?|II|III|IV|V)$/i, '').trim().split(/\s+/); return t[t.length - 1] || name; };
const icoGrid = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/></svg>';
const icoList = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5h16M4 12h16M4 17.5h16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';

// ---------- views
export async function rosterView(app) {
  A = app; app.repaintRoster = () => paint();
  ST.setup(app, { nbadge, starFor, lastName });
  const nav = app.nav, $v = app.mount;
  $v.innerHTML = `<div class="page">${nav({ back: '#/', title: '<b>Roster</b>' })}<div class="pad"><div class="grid">${'<div class="sk sk-card"></div>'.repeat(6)}</div></div></div>`;
  try { await app.loadRoster(); } catch { $v.innerHTML = `<div class="page">${nav({ back: '#/', title: '<b>Roster</b>' })}${emptyState('Roster unavailable', 'We couldn\u2019t load the roster and nothing is saved yet.', 'Try again', 'reload')}</div>`; return; }
  app.setStale(app.rosterStale);
  paint();
}
function paint() {
  const seg = segMode(), $v = A.mount;
  const tabs = `<div class="rseg" role="tablist"><button role="tab" aria-selected="${seg === 'players'}" class="${seg === 'players' ? 'on' : ''}" data-action="rseg" data-k="players">Roster</button><button role="tab" aria-selected="${seg === 'depth'}" class="${seg === 'depth' ? 'on' : ''}" data-action="rseg" data-k="depth">Depth Chart</button><button role="tab" aria-selected="${seg === 'stats'}" class="${seg === 'stats' ? 'on' : ''}" data-action="rseg" data-k="stats">Stats</button></div>`;
  let tools, body;
  if (seg === 'players') {
    const groups = ['ALL', ...POS().map(g => g[0])], v = viewMode();
    tools = `${tabs}<div class="rrow"><label class="search">${icons.search}<input id="rq" type="search" inputmode="search" placeholder="Search name, number, hometown" value="${esc(S.q)}" autocomplete="off"></label>
      <div class="vtog" role="group" aria-label="Roster view"><button class="${v === 'head' ? 'on' : ''}" data-action="rview" data-v="head" aria-label="Headshot view" aria-pressed="${v === 'head'}">${icoGrid}</button><button class="${v === 'list' ? 'on' : ''}" data-action="rview" data-v="list" aria-label="List view" aria-pressed="${v === 'list'}">${icoList}</button></div></div>
      <div class="chips scroll" id="rg">${groups.map(g => `<button class="chip ${S.g === g ? 'on' : ''}" data-action="rgroup" data-g="${g}">${g === 'ALL' ? 'All' : g}</button>`).join('')}</div>`;
    body = `<div class="pad" id="rbody"></div>`;
  } else if (seg === 'stats') {
    tools = tabs + ST.toolsHTML(); body = ST.bodyHTML();
  } else {
    tools = `${tabs}<div class="dgsw chips scroll" id="dg" role="tablist">${GROUPS.map(([k, l]) => `<button class="pill pill--md dgb ${S.dg === k ? 'on' : ''}" role="tab" aria-selected="${S.dg === k}" data-action="dgroup" data-g="${k}">${l}</button>`).join('')}</div>
      <div class="dcols sticky"><span>Pos</span><span>1st</span><span>2nd</span><span>3rd</span></div>`;
    body = `<div class="pad" id="rbody">${depthHTML()}</div>`;
  }
  $v.innerHTML = `<div class="page roster">${A.nav({ back: '#/', title: seg === 'players' ? `<b>Roster</b> \u00b7 ${A.rosterList.length} players` : seg === 'stats' ? '<b>Stats</b>' : '<b>Depth Chart</b>' })}<div class="rtools">${tools}</div>${body}</div>`;
  if (seg === 'stats') ST.mount();
  if (seg === 'players') {
    paintPlayers();
    document.getElementById('rq').addEventListener('input', e => { S.q = e.target.value; paintPlayers(); });
  }
}

function headCard(p) {
  const meta = [`<b>#${esc(p.jersey || '\u2013')}</b>`, esc(p.pos || ''), esc(p.exp || ''), esc(ht(p)) + (p.wt ? ', ' + esc(wt(p)) : '')].filter(Boolean).join(' \u00b7 ');
  return `<button class="rcard" data-action="player" data-id="${p.id}" data-name="${esc(p.name)}"><span class="stripe"></span>
    <span class="rph"><span class="rframe">${photo(p.img, A.me, 104)}</span>${nbadge(p.jersey)}</span>
    <span class="pn"><span class="pnt">${esc(p.name)}</span>${starFor(p.name, p.jersey)}</span><span class="pm">${meta}</span><span class="ph">${esc(p.home || '')}</span></button>`;
}
function listRow(p) {
  return `<button class="lrow" data-action="player" data-id="${p.id}" data-name="${esc(p.name)}">${nbadge(p.jersey, 'nb--sm') || '<b class="nb nb--sm nb--none">\u2013</b>'}<span class="lth">${photo(p.img, A.me, 32)}</span>
    <span class="lnw"><span class="ln"><span class="lnt">${esc(p.name)}</span>${starFor(p.name, p.jersey)}</span><span class="lh">${esc(p.home || '')}</span></span><span class="lp">${esc(p.pos || '')}</span><span class="lc">${esc(p.exp || '')}</span><span class="lw">${esc(ht(p))}${p.wt ? ' ' + esc(wt(p)) : ''}</span><span class="lh2">${esc(p.home || '')}</span></button>`;
}
function paintPlayers() {
  const el = document.getElementById('rbody'); if (!el) return;
  const list = filtered(), v = viewMode();
  if (!list.length) { el.innerHTML = `<div class="grid"><div class="grid-empty">${emptyInline('No players match', 'Try a different name, number or position.')}</div></div>`; return; }
  el.innerHTML = v === 'list'
    ? `<div class="ltable" id="rgrid"><div class="lhead"><span></span><span></span><span>Player</span><span>Pos</span><span>Cl</span><span>Ht/Wt</span><span class="lh2">Hometown</span></div>${list.map(listRow).join('')}</div>`
    : `<div class="grid" id="rgrid">${list.map(headCard).join('')}</div>`;
}

// ---------- depth chart
function cell(pl, first, alt) {
  const p = findPlayer(pl.name, pl.n);
  const inner = `${alt ? '<i class="orl">or</i>' : ''}${first ? nbadge(pl.n, 'nb--sm') : (pl.n != null && pl.n !== '' ? `<b class="dnum">${esc(pl.n)}</b>` : '')}<span class="dpn">${esc(lastName(pl.name))}</span>${first ? star() : ''}`;
  const label = `${pl.name}, number ${pl.n}${first ? ', starter' : ''}`;
  return p ? `<button class="dp${first ? ' st' : ''}${alt ? ' alt' : ''}" data-action="player" data-id="${p.id}" data-name="${esc(p.name)}" aria-label="${esc(label)}">${inner}</button>`
    : `<span class="dp${first ? ' st' : ''}${alt ? ' alt' : ''}" aria-label="${esc(label)}">${inner}</span>`;
}
function depthHTML() {
  if (!hasDepth()) return `<div class="dempty">${emptyInline('Depth chart not posted yet', 'It will show up here once the team publishes one.')}</div>`;
  const sec = ([k, label]) => {
    const rows = (DEPTH.groups[k] || []).map(r => `<div class="drow"><span class="dpos"><b class="pill pill--sm pill--line">${esc(r.pos)}</b></span>${[0, 1, 2].map(i => {
      const s = r.slots[i];
      return `<div class="dcl${i === 0 ? ' c1' : ''}${s ? '' : ' none'}">${s ? s.map((pl, j) => cell(pl, i === 0, j > 0)).join('') : '<span class="dash" aria-hidden="true">\u2014</span>'}</div>`;
    }).join('')}</div>`).join('');
    return `<section class="dsec${S.dg === k ? ' on' : ''}" data-g="${k}"><h3 class="dsh"><b>${label}</b><i>As of ${esc(DEPTH.asOfLabel)}</i></h3><div class="dcols inl"><span>Pos</span><span>1st</span><span>2nd</span><span>3rd</span></div>${rows}</section>`;
  };
  return `<div class="dwrap">${GROUPS.map(sec).join('')}</div>
    <p class="dnote">Source: ${esc(DEPTH.source)}, ${esc(DEPTH.week)}, as of ${esc(DEPTH.asOfLabel)}. ${esc(DEPTH.note)} <a href="${esc(DEPTH.url)}" target="_blank" rel="noopener">View source</a></p>`;
}

// ---------- actions (called from the app's click handler)
export function onAction(a, el) {
  switch (a) {
    case 'rseg': S.seg = el.dataset.k; try { sessionStorage.setItem(A.pfx + '-rseg', S.seg); } catch { } paint(); window.scrollTo(0, 0); return true;
    case 'rview': S.view = el.dataset.v; try { localStorage.setItem(A.pfx + '-rview', S.view); } catch { } document.querySelectorAll('.vtog button').forEach(b => { const on = b.dataset.v === S.view; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); paintPlayers(); return true;
    case 'rgroup': S.g = el.dataset.g; document.querySelectorAll('#rg .chip').forEach(c => c.classList.toggle('on', c.dataset.g === S.g)); paintPlayers(); return true;
    case 'dgroup': S.dg = el.dataset.g; document.querySelectorAll('#dg .dgb').forEach(b => { const on = b.dataset.g === S.dg; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }); document.querySelectorAll('.dsec').forEach(s => s.classList.toggle('on', s.dataset.g === S.dg)); return true;
  }
  return ST.onAction(a, el);
}
