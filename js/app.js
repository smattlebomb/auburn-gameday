import { getJSON, URLS, TEAM_ID, logo, headshot, fmt, normEvent, staleness, net } from './api.js';
import { esc, icons, football, mutedColor, ord, lineChip } from './ui.js';
import * as game from './game.js';
import { tlogo, photo } from './game.js';
import { selectLine } from './odds.js';

const $view = document.getElementById('view');
const root = document.documentElement;
const POS_GROUPS = [['QB', ['QB']], ['RB', ['RB', 'FB']], ['WR', ['WR']], ['TE', ['TE']], ['OL', ['OL', 'OT', 'OG', 'C']], ['DL', ['DL', 'DE', 'DT', 'EDGE', 'NT']], ['LB', ['LB', 'ILB', 'OLB']], ['DB', ['DB', 'CB', 'S', 'FS', 'SS']], ['ST', ['P', 'PK', 'K', 'LS', 'KR', 'PR', 'ST']]];
const groupOf = pos => (POS_GROUPS.find(([, a]) => a.includes(pos)) || ['ST'])[0];

// ---------------------------------------------------------------- app object shared with the game module
export const app = {
  mount: $view,
  rosterList: [],
  events: [],
  me: { id: TEAM_ID, name: 'Auburn', abbr: 'AUB', logo: logo(TEAM_ID, true), logoLight: logo(TEAM_ID, false), isMe: true },
  season: null, seasons: { current: null, next: null }, seasonKey: localStorage.getItem('ag-season') || 'current',
  eventById: id => app.events.find(e => e.id === String(id)), rankNow: null,
  nav, setStale, openSheet, closeSheet,
};
window.__app = app;

// ---------------------------------------------------------------- theme (stadium dark / sunlight / auto)
const THEME_KEY = 'ag-theme';
const themePref = () => localStorage.getItem(THEME_KEY) || 'auto';
function resolveTheme() {
  const p = themePref(); if (p !== 'auto') return p;
  const h = new Date().getHours(); return h >= 8 && h < 17 ? 'sun' : 'stadium';
}
function applyTheme() {
  const t = resolveTheme(); root.dataset.theme = t; root.dataset.pref = themePref();
  document.getElementById('meta-theme')?.setAttribute('content', t === 'sun' ? '#FFFFFF' : '#07142A');
  document.querySelectorAll('[data-action="theme"]').forEach(b => b.innerHTML = themeIcon());
}
const themeIcon = () => ({ auto: icons.auto, stadium: icons.moon, sun: icons.sun }[themePref()]);
function cycleTheme() {
  const order = ['auto', 'stadium', 'sun']; const n = order[(order.indexOf(themePref()) + 1) % 3];
  localStorage.setItem(THEME_KEY, n); applyTheme();
  toast({ auto: 'Appearance: Auto (sunlight by day, stadium at night)', stadium: 'Appearance: Stadium dark', sun: 'Appearance: Sunlight' }[n]);
}
let toastT; function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200); }
setInterval(applyTheme, 300000);

// ---------------------------------------------------------------- chrome: nav, stale note, sheet
function nav({ back, title }) {
  return `<header class="nav"><a class="btn" href="${back}" aria-label="Back"><svg width="12" height="20" viewBox="0 0 12 20"><path d="M10 2L2 10l8 8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
    <div class="title">${title}</div><button class="btn" data-action="theme" aria-label="Appearance">${themeIcon()}</button></header>`;
}
function setStale(ts) {
  const el = document.getElementById('stale');
  if (ts) { el.hidden = false; el.innerHTML = `${icons.offline}<span>Offline \u2014 showing saved data from ${fmt.ago(ts)}. It refreshes automatically when you\u2019re back online.</span>`; }
  else el.hidden = true;
}
function openSheet(html, { cls = '' } = {}) {
  const r = document.getElementById('sheet-root');
  r.innerHTML = `<div class="scrim" data-action="sheet-close"></div><div class="sheet ${cls}" role="dialog" aria-modal="true"><button class="sheet-x" data-action="sheet-close" aria-label="Close">${icons.close}</button><div class="grab"></div><div class="sheet-in">${html}</div></div>`;
  document.body.classList.add('sheet-open');
  requestAnimationFrame(() => r.classList.add('on'));
  r.querySelector('.sheet-x').focus({ preventScroll: true });
}
function closeSheet() {
  const r = document.getElementById('sheet-root'); r.classList.remove('on'); document.body.classList.remove('sheet-open');
  setTimeout(() => { if (!r.classList.contains('on')) r.innerHTML = ''; }, 260);
}
addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

// ---------------------------------------------------------------- tab bar
const TABS = [['home', '#/', 'Home', icons.home], ['live', '#/live', 'Live', icons.field], ['schedule', '#/schedule', 'Schedule', icons.schedule], ['rankings', '#/rankings', 'Rankings', icons.trophy], ['roster', '#/roster', 'Roster', icons.roster]];
function renderTabbar(active) {
  document.getElementById('tabbar').innerHTML = TABS.map(([k, h, l, ic]) => `<a href="${h}" class="${k === active ? 'on' : ''}" ${k === active ? 'aria-current="page"' : ''}>${ic}<span>${l}</span></a>`).join('');
}

// ---------------------------------------------------------------- data
async function loadSeasonData() {
  const reg = await getJSON(URLS.schedule(null, app.seasonKey === 'next' ? app.seasons.nextYear : null));
  let post = null; try { post = await getJSON(URLS.schedule(3, app.seasonKey === 'next' ? app.seasons.nextYear : null)); } catch { /* optional */ }
  const sched = reg.data;
  app.team = sched.team;
  app.season = sched.requestedSeason?.year || sched.season?.year || new Date().getFullYear();
  if (app.seasonKey !== 'next') app.seasons.currentYear = app.season;
  const evs = [...(sched.events || []), ...(post?.data?.events || [])].map(normEvent).filter(Boolean);
  const seen = new Set(); app.events = evs.filter(e => !seen.has(e.id) && seen.add(e.id)).sort((a, b) => new Date(a.date) - new Date(b.date));
  app.staleAt = staleness(reg, post);
  if (app.seasonKey !== 'next') {                      // is next season published yet? (it appears automatically once ESPN lists it)
    const ny = app.season + 1; app.seasons.nextYear = ny;
    getJSON(URLS.schedule(null, ny), { maxAge: 600000 }).then(r => { app.seasons.next = (r.data.events || []).length > 0 && (r.data.requestedSeason?.year === ny); if (!app.seasons.next && app.seasonKey === 'next') { app.seasonKey = 'current'; } }).catch(() => { app.seasons.next = false; });
  }
  pickFocus();
}
async function loadRoster() {
  if (app.rosterList.length) return;
  const r = await getJSON(URLS.roster());
  app.rosterStale = r.stale ? r.fetchedAt : 0;
  app.rosterList = r.data.athletes.flatMap(g => g.items.map(i => ({
    id: i.id, name: i.fullName, first: i.firstName, last: i.lastName, jersey: i.jersey, pos: i.position?.abbreviation, posName: i.position?.displayName, group: groupOf(i.position?.abbreviation),
    exp: i.experience?.abbreviation, expFull: i.experience?.displayValue, ht: i.displayHeight, wt: i.displayWeight, home: i.birthPlace?.displayText || [i.birthPlace?.city, i.birthPlace?.state].filter(Boolean).join(', '), img: i.headshot?.href || null, side: g.position,
  })));
  app.coach = r.data.coach?.[0] ? `${r.data.coach[0].firstName} ${r.data.coach[0].lastName}` : '';
}
function pickFocus() {
  const ev = app.events; const live = ev.find(e => e.state === 'in');
  const next = ev.find(e => e.state === 'pre' && new Date(e.date) > Date.now() - 4 * 3600e3);
  const past = [...ev].reverse().find(e => e.state === 'post');
  app.live = live || null; app.next = next || null; app.last = past || null; app.focus = live || next || past || null;
  if (game.FORCE_LIVE && !live && past) app.focus = past;
}
const focusHref = () => app.focus ? `#/game/${app.focus.id}` : '#/live';

// ---------------------------------------------------------------- views
const sk = n => Array.from({ length: n }, () => '<div class="sk sk-row"></div>').join('');
const ymd = d => fmt.short(d);
function streakOf(events) {
  const done = events.filter(e => e.state === 'post'); if (!done.length) return '';
  const res = e => (+e.me.score > +e.opp.score ? 'W' : +e.me.score < +e.opp.score ? 'L' : 'T');
  const last = res(done[done.length - 1]); let n = 0;
  for (let i = done.length - 1; i >= 0 && res(done[i]) === last; i--) n++;
  return last + n;
}
function oppLogo(e, size) { return tlogo({ id: e.opp.id, logo: logo(e.opp.id, true), logoLight: logo(e.opp.id, false), isMe: false }, size); }
const wl = e => (+e.me.score > +e.opp.score ? 'W' : 'L');
let rankingsData = null;
async function loadRankings() {
  if (rankingsData) return rankingsData;
  const r = await getJSON(URLS.rankings()); rankingsData = r; try { const x = (r?.data?.rankings||[]).find(p=>p.type==='ap')?.ranks?.find(t=>String(t.team.id)===TEAM_ID); if (x) app.rankNow = x.current; } catch {} return r;
}
function myRank(rk) {
  const out = {};
  (rk?.data.rankings || []).forEach(p => { const x = p.ranks.find(t => String(t.team.id) === TEAM_ID); out[p.type] = x ? { now: x.current, prev: x.previous } : null; });
  return out;
}

let cdTimer = null;
function stopCd() { if (cdTimer) clearInterval(cdTimer); cdTimer = null; }

async function homeView() {
  $view.innerHTML = `<div class="home">${'<div class="sk sk-hero"></div>'}<div class="home-body">${sk(3)}</div></div>`;
  await Promise.all([loadSeasonData(), loadRankings().catch(() => null)]);
  setStale(app.staleAt);
  const ev = app.focus; const rk = myRank(rankingsData); app.rankNow = rk.ap?.now ?? null;
  if (!ev) { $view.innerHTML = `<div class="home"><div class="hero"><div class="top"><h1>Game Day</h1><button class="btn" data-action="theme">${themeIcon()}</button></div></div>${game.emptyState('No games on the schedule yet', 'ESPN hasn\u2019t published an Auburn schedule for this season yet. It will show up here automatically.', 'Refresh', 'reload')}</div>`; return; }
  const mode = ev.state === 'in' ? 'live' : ev.state === 'pre' ? 'pre' : 'post';
  const meRank = ev.me.rank ?? rk.ap?.now ?? null;
  const rec = (x) => x.record || '';
  const rkTxt = (x, r) => `${r ? `<b>#${r}</b> \u00b7 ` : ''}${esc(rec(x))}`;
  const confTag = ev.note || (ev.label && ev.label !== 'Regular Season' ? ev.label : '');
  const kick = [confTag || (ev.week ? 'SEC' : ''), ev.week && !confTag ? `WEEK ${ev.week}` : ''].filter(Boolean).join(' \u00b7 ').toUpperCase();
  const verb = ev.home ? 'vs' : ev.neutral ? 'vs' : 'at';
  const scoreBlock = `<div class="vs">VS</div>`;
  let lower = '';
  if (mode === 'pre') lower = `<div class="cd" id="cd"><div><b>--</b><small>DAYS</small></div><div><b>--</b><small>HRS</small></div><div><b>--</b><small>MIN</small></div><div><b>--</b><small>SEC</small></div></div>`;
  else if (mode === 'live') lower = `<div class="live-now"><span class="live"><i class="dot"></i>LIVE</span><b class="fs">AUB ${esc(ev.me.score)}\u2013${esc(ev.opp.score)} ${esc(ev.opp.abbr)}</b><em>${esc(ev.short || '')}</em></div><a class="btn wide" href="#/game/${ev.id}">Open live game ${icons.chev}</a>`;
  else {
    const won = +ev.me.score > +ev.opp.score;
    lower = `<div class="final-note"><span class="finalp big">FINAL</span><em>${won ? 'Auburn won' : +ev.me.score === +ev.opp.score ? 'Tie game' : 'Auburn fell'}</em><b class="fs">${esc(ev.me.score)}\u2013${esc(ev.opp.score)}</b></div>`;
  }
  const tvChip = ev.tv[0] ? `<div class="net">${esc(ev.tv[0])}</div>` : '';
  const venue = ev.venue ? `<span class="pin">${icons.info.replace('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', '<path d="M12 21s-6.500-6-6.500-11a6.500 6.500 0 0113 0c0 5-6.500 11-6.500 11z"/><circle cx="12" cy="10" r="2.300"/>')}</span><span>${esc(ev.venue)}</span>` : '';
  const hero = `<section class="hero ${mode}">
    <svg class="str" viewBox="0 0 390 462" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E87722" stop-opacity=".30"/><stop offset="1" stop-color="#E87722" stop-opacity="0"/></linearGradient><linearGradient id="g2" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#E87722" stop-opacity=".22"/><stop offset="1" stop-color="#E87722" stop-opacity="0"/></linearGradient></defs>
      <g fill="url(#g1)"><path d="M236 -10 L292 -10 L400 182 Z"/><path d="M312 -10 L350 -10 L420 112 L420 120 Z"/><path d="M182 -10 L210 -10 L292 122 Z"/></g><g fill="url(#g2)"><path d="M-10 466 L44 466 L150 336 Z"/><path d="M66 466 L102 466 L192 376 Z"/><path d="M-10 396 L-10 330 L70 300 Z"/></g></svg>
    <div class="top"><h1>Game Day</h1><button class="btn" data-action="theme" aria-label="Appearance">${themeIcon()}</button></div>
    ${kick ? `<div class="kick"><span><i></i>${esc(kick)}</span></div>` : ''}
    <a class="teams" href="#/game/${ev.id}" aria-label="Open game">
      <div class="tm l"><div class="lg">${tlogo(app.me, 112)}</div><div class="nm">AUBURN</div><div class="rk">${rkTxt(ev.me, meRank)}</div></div>
      ${scoreBlock}
      <div class="tm r"><div class="lg">${oppLogo(ev, 100)}</div><div class="nm">${esc((ev.opp.name || '').toUpperCase())}</div><div class="rk">${rkTxt(ev.opp, ev.opp.rank)}</div></div>
    </a>
    <div class="when">${esc(fmt.full(ev.date))}<span>\u00b7</span>${esc(fmt.time(ev.date))}</div>
    <div class="venue">${venue}${tvChip}</div>
    <div class="mkt" id="mkt"></div>
    ${lower}
  </section>`;
  // strip, rankings chip, schedule
  const done = app.events.filter(e => e.state === 'post'); const lastDone = done[done.length - 1];
  const strip = lastDone ? `<a class="card strip2" href="#/game/${lastDone.id}">${oppLogo(lastDone, 38)}<div><div class="k">LAST RESULT</div><div class="v">${wl(lastDone)} ${esc(lastDone.me.score)}\u2013${esc(lastDone.opp.score)} ${lastDone.home ? 'vs' : 'at'} ${esc(lastDone.opp.name)}</div></div><div class="dv"></div><div class="sk2"><div class="k">STREAK</div><div class="v">${streakOf(app.events)}</div></div></a>` : '';
  const ap = rk.ap, cfp = rk.cfp;
  const trend = r => r && r.prev ? (r.prev - r.now) : 0;
  const rkchip = (ap || cfp) ? `<a class="card rkchip" href="#/rankings"><span class="ri">${icons.trophy}</span><span class="t">${ap ? 'AP Top 25' : 'CFP'}</span><span class="n">#${(ap || cfp).now}</span>${trend(ap || cfp) ? `<span class="up ${trend(ap || cfp) < 0 ? 'dn' : ''}"><svg width="10" height="10" viewBox="0 0 10 10"><path d="${trend(ap || cfp) > 0 ? 'M5 1l4 7H1z' : 'M5 9L1 2h8z'}" fill="currentColor"/></svg>${Math.abs(trend(ap || cfp))}</span>` : ''}${ap && cfp ? `<span class="cfp">CFP <b>#${cfp.now}</b></span>` : cfp && ap ? '' : ''}<span class="chev">${icons.chev}</span></a>` : '';
  const upcoming = app.events.filter(e => e.state !== 'post').sort((a, b) => new Date(a.date) - new Date(b.date));
  const past = app.events.filter(e => e.state === 'post').sort((a, b) => new Date(b.date) - new Date(a.date));
  const nextId = app.next?.id || app.live?.id;
  const row = e => `<a class="sr" href="#/game/${e.id}">${oppLogo(e, 34)}<div class="st"><div class="a"><span class="vs">${e.home ? 'vs' : e.neutral ? 'vs' : 'at'}</span> ${e.opp.rank ? `<i class="rkn">#${e.opp.rank}</i>` : ''}${esc(e.opp.name)}</div><div class="b">${esc(fmt.full(e.date))} \u00b7 ${e.state === 'post' ? 'Final' : esc(fmt.time(e.date))}${e.tv[0] ? ' \u00b7 ' + esc(netShort(e.tv[0])) : ''}</div></div>
    ${e.state === 'post' ? `<div class="sres"><b class="${wl(e) === 'W' ? 'w' : 'l'}">${wl(e)}</b><span class="${wl(e) === 'W' ? '' : 'lm'}">${esc(e.me.score)}\u2013${esc(e.opp.score)}</span></div>` : e.id === nextId ? `<div class="nextc"><i></i>${e.state === 'in' ? 'LIVE' : 'NEXT'}</div>` : `<div class="res"><span class="lm">${esc(fmt.time(e.date))}</span></div>`}</a>`;
  const tbd = !app.next && !app.live ? `<div class="sr tbd"><div class="tbd-ic">${football()}</div><div class="st"><div class="a">Bowl game</div><div class="b">Not announced yet</div></div><div class="pill-tbd">TBD</div></div>` : '';
  const rows = [...upcoming.slice(0, 2).map(row), ...(upcoming.length ? [] : [tbd]), ...past.slice(0, upcoming.length ? 2 : 3).map(row)].join('');
  const seasonSw = '';
  $view.innerHTML = `<div class="home">${hero}<div class="home-body">${strip}${rkchip}<div class="sh"><h2>Schedule</h2><a href="#/schedule">Full season</a></div><div class="sched-list">${rows}</div></div></div>`;
  if (mode === 'pre') startCountdown(ev.date);
  attachLine(ev);
}
function startCountdown(date) {
  stopCd();
  const tick = () => {
    const el = document.getElementById('cd'); if (!el) return stopCd();
    let s = Math.max(0, Math.floor((new Date(date) - Date.now()) / 1000));
    const d = Math.floor(s / 86400); s -= d * 86400; const h = Math.floor(s / 3600); s -= h * 3600; const m = Math.floor(s / 60); s -= m * 60;
    const v = [d, h, m, s].map(x => String(x).padStart(2, '0')); el.querySelectorAll('b').forEach((b, i) => b.textContent = v[i]);
  };
  tick(); cdTimer = setInterval(tick, 1000);
}
// market line (DraftKings via ESPN pickcenter), subtle, muted
async function attachLine(ev) {
  try {
    const r = await getJSON(URLS.summary(ev.id), { maxAge: 120000 });
    const comp = r.data.header?.competitions?.[0];
    const home = comp?.competitors?.find(c => c.homeAway === 'home');
    const line = selectLine(r.data, { teamId: TEAM_ID, teamAbbr: 'AUB', homeId: home?.team?.id, state: ev.state });
    const el = document.getElementById('mkt'); if (el && line) el.innerHTML = lineChip(line);
  } catch { /* no line available -> hidden */ }
}

// ---- schedule
async function scheduleView() {
  $view.innerHTML = `<div class="page">${nav({ back: '#/', title: '<b>Schedule</b>' })}<div class="pad">${sk(6)}</div></div>`;
  await loadSeasonData(); setStale(app.staleAt);
  const ev = app.events; const done = ev.filter(e => e.state === 'post');
  const w = done.filter(e => +e.me.score > +e.opp.score).length, l = done.length - w;
  const sum = app.team?.standingSummary || ''; const rs = app.team?.recordSummary || `${w}-${l}`;
  const yearBtns = app.seasons.next ? `<div class="chips seasons"><button class="chip ${app.seasonKey === 'current' ? 'on' : ''}" data-action="season" data-k="current">${app.seasons.currentYear || app.season} season</button><button class="chip ${app.seasonKey === 'next' ? 'on' : ''}" data-action="season" data-k="next">${app.seasons.nextYear} season</button></div>` : '';
  const nextId = app.next?.id || app.live?.id;
  const rows = ev.map(e => `<a class="sr big" href="#/game/${e.id}">${oppLogo(e, 38)}<div class="st"><div class="a"><span class="vs">${e.home ? 'vs' : e.neutral ? 'vs' : 'at'}</span> ${e.opp.rank ? `<i class="rkn">#${e.opp.rank}</i>` : ''}${esc(e.opp.name)}</div><div class="b">${esc(fmt.full(e.date))} \u00b7 ${e.state === 'post' ? 'Final' : esc(fmt.time(e.date))}${e.tv[0] ? ' \u00b7 ' + esc(netShort(e.tv[0])) : ''}</div></div>
    ${e.state === 'post' ? `<div class="sres"><b class="${wl(e) === 'W' ? 'w' : 'l'}">${wl(e)}</b><span class="${wl(e) === 'W' ? '' : 'lm'}">${esc(e.me.score)}\u2013${esc(e.opp.score)}</span></div>` : e.id === nextId ? `<div class="nextc"><i></i>${e.state === 'in' ? 'LIVE' : 'NEXT'}</div>` : `<div class="res"><span class="lm">${esc(fmt.time(e.date))}</span></div>`}</a>`).join('');
  const post = ev.filter(e => e.label && e.label !== 'Regular Season').length;
  const empty = !ev.length ? game.emptyState('Schedule not published yet', `ESPN hasn\u2019t listed ${app.season} games for Auburn yet. They\u2019ll appear here automatically.`) : '';
  $view.innerHTML = `<div class="page">${nav({ back: '#/', title: '<b>Schedule</b> \u00b7 ' + esc(String(app.season)) })}<div class="pad">
    ${yearBtns}
    <section class="card seasoncard"><div><div class="k">RECORD</div><div class="v">${esc(rs)}</div></div><div class="dv"></div><div><div class="k">STANDING</div><div class="v sm">${esc(sum || '\u2014')}</div></div><div class="dv"></div><div><div class="k">STREAK</div><div class="v">${streakOf(ev) || '\u2014'}</div></div></section>
    <div class="sched-list full">${rows}${!ev.some(e => e.state !== 'post') && ev.length ? `<div class="sr tbd"><div class="tbd-ic">${football()}</div><div class="st"><div class="a">Bowl game</div><div class="b">Not announced yet</div></div><div class="pill-tbd">TBD</div></div>` : ''}</div>${empty}</div></div>`;
}

// ---- rankings
let rkTab = 'ap';
const netShort = n => ({ 'SEC Network': 'SECN', 'ESPN Unlimited': 'ESPN+', 'ESPN Plus': 'ESPN+' }[n] || n);
async function rankingsView() {
  $view.innerHTML = `<div class="page">${nav({ back: '#/', title: '<b>Rankings</b>' })}<div class="pad">${sk(8)}</div></div>`;
  let r, st = null;
  try { r = await loadRankings(); } catch { r = null; }
  try { st = await getJSON(URLS.standings()); } catch { st = null; }
  setStale(staleness(r, st));
  const polls = r?.data.rankings || [];
  const tabs = [...polls.map(p => [p.type, p.type === 'cfp' ? 'CFP' : p.type === 'ap' ? 'AP' : p.type === 'usa' ? 'Coaches' : p.shortName || p.name]), ...(st ? [['sec', 'SEC']] : [])];
  if (!tabs.find(t => t[0] === rkTab)) rkTab = tabs[0]?.[0];
  const seg = `<div class="seg wide"><div class="seg-in">${tabs.map(([k, l]) => `<button class="${k === rkTab ? 'on' : ''}" data-action="rktab" data-k="${k}">${l}</button>`).join('')}</div></div>`;
  let body = '', pin = '';
  if (rkTab === 'sec' && st) {
    body = `<div class="rk-head sec"><span>#</span><span></span><span>Team</span><span>SEC</span><span>All</span><span>Strk</span></div>` + st.data.standings.entries.map((e, i) => {
      const g = n => e.stats.find(s => s.name === n)?.displayValue; const t = e.team; const me = String(t.id) === TEAM_ID;
      return `<div class="rk-row sec ${me ? 'me' : ''}"><span class="n">${i + 1}</span>${tlogo({ id: t.id, logo: logo(t.id, true), logoLight: logo(t.id, false), isMe: me }, 28)}<span class="nm">${esc(t.shortDisplayName || t.displayName)}</span><span>${esc(g('vs. Conf.') || g('vsconf') || '')}</span><span>${esc(g('overall') || '')}</span><span class="s">${esc(g('streak') || '')}</span></div>`;
    }).join('');
  } else {
    const p = polls.find(x => x.type === rkTab);
    const mine = p?.ranks.find(x => String(x.team.id) === TEAM_ID);
    pin = p ? `<div class="rk-pin"><span class="lbl">Auburn</span><span class="t">${mine ? 'in the ' + esc(p.shortName || p.name) : 'not ranked in the ' + esc(p.shortName || p.name)}</span>${mine ? `<b>#${mine.current}</b>` : ''}</div>` : '';
    body = p ? `<div class="rk-sub">${esc(p.headline || p.name)}</div>` + p.ranks.map(x => {
      const t = x.team; const me = String(t.id) === TEAM_ID; const tr = x.previous ? x.previous - x.current : 0;
      return `<div class="rk-row ${me ? 'me' : ''}"><span class="n">${x.current}</span>${tlogo({ id: t.id, logo: logo(t.id, true), logoLight: logo(t.id, false), isMe: me }, 30)}<span class="nm"><b>${esc(t.location || t.name)}</b><i>${esc(x.recordSummary || '')}${t.name && t.location ? ' \u00b7 ' + esc(t.name) : ''}</i></span><span class="tr ${tr > 0 ? 'up' : tr < 0 ? 'dn' : ''}">${tr ? (tr > 0 ? '\u25b2' : '\u25bc') + Math.abs(tr) : '\u2013'}</span></div>`;
    }).join('') : game.emptyInline('No rankings yet', 'Polls appear here once they\u2019re published.');
  }
  $view.innerHTML = `<div class="page">${nav({ back: '#/', title: '<b>Rankings</b>' + (r?.data.latestWeek ? ` \u00b7 ${esc(r.data.latestWeek.displayValue)}` : '') })}<div class="pad">${seg}${pin}<section class="card rk-card">${body}</section></div></div>`;
}

// ---- roster
const R = { q: '', g: 'ALL' };
async function rosterView() {
  $view.innerHTML = `<div class="page">${nav({ back: '#/', title: '<b>Roster</b>' })}<div class="pad"><div class="grid">${'<div class="sk sk-card"></div>'.repeat(6)}</div></div></div>`;
  try { await loadRoster(); } catch { $view.innerHTML = `<div class="page">${nav({ back: '#/', title: '<b>Roster</b>' })}${game.emptyState('Roster unavailable', 'We couldn\u2019t load the roster and nothing is saved yet.', 'Try again', 'reload')}</div>`; return; }
  setStale(app.rosterStale);
  const groups = ['ALL', ...POS_GROUPS.map(g => g[0])];
  $view.innerHTML = `<div class="page roster">${nav({ back: '#/', title: `<b>Roster</b> \u00b7 ${app.rosterList.length} players` })}
    <div class="rtools"><label class="search">${icons.search}<input id="rq" type="search" inputmode="search" placeholder="Search name, number, hometown" value="${esc(R.q)}" autocomplete="off"></label>
    <div class="chips scroll" id="rg">${groups.map(g => `<button class="chip ${R.g === g ? 'on' : ''}" data-action="rgroup" data-g="${g}">${g === 'ALL' ? 'All' : g}</button>`).join('')}</div></div>
    <div class="pad"><div class="grid" id="rgrid"></div></div></div>`;
  paintRoster();
  document.getElementById('rq').addEventListener('input', e => { R.q = e.target.value; paintRoster(); });
}
function paintRoster() {
  const q = R.q.trim().toLowerCase();
  const order = Object.fromEntries(POS_GROUPS.map((g, i) => [g[0], i]));
  const list = app.rosterList.filter(p => (R.g === 'ALL' || p.group === R.g) && (!q || [p.name, p.jersey, p.pos, p.home, p.exp].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => (order[a.group] - order[b.group]) || ((+a.jersey || 999) - (+b.jersey || 999)));
  const el = document.getElementById('rgrid'); if (!el) return;
  el.innerHTML = list.length ? list.map(p => `<button class="rcard" data-action="player" data-id="${p.id}" data-name="${esc(p.name)}"><span class="stripe"></span>
    <span class="ph-wrap"><b class="bignum">${esc(p.jersey || '')}</b>${photo(p.img, app.me, 104)}</span>
    <span class="pn">${esc(p.name)}</span><span class="pm">#${esc(p.jersey || '\u2013')} \u00b7 ${esc(p.pos || '')} \u00b7 ${esc(p.exp || '')} \u00b7 ${esc((p.ht || '').replace(/ /g, ''))}${p.wt ? ', ' + esc(p.wt.replace(' lbs', '')) : ''}</span><span class="ph">${esc(p.home || '')}</span></button>`).join('')
    : `<div class="grid-empty">${game.emptyInline('No players match', 'Try a different name, number or position.')}</div>`;
}

// ---- player card
async function openPlayer(id, name) {
  const p = app.rosterList.find(x => x.id === String(id));
  const g = game.currentGame?.();
  let ap = p;
  if (!ap) { ap = { id, name, jersey: '', pos: '', exp: '', ht: '', wt: '', home: '', img: headshot(id) }; }
  const today = game.todayStatsFor?.(id);
  const team = app.me;
  const hero = (pl) => `<div class="phero"><b class="bignum">${esc(pl.jersey || '')}</b><div class="pimg">${photo(pl.img || headshot(pl.id), team, 150)}</div></div>
    <h2 class="pname">${esc(pl.name)}</h2><div class="pmeta">${[pl.jersey ? '#' + pl.jersey : '', pl.pos, pl.expFull || pl.exp, [pl.ht, pl.wt].filter(Boolean).join(', ')].filter(Boolean).map(esc).join(' \u00b7 ')}</div>${pl.home ? `<div class="phome">${esc(pl.home)}</div>` : ''}`;
  openSheet(`<div class="player">${hero(ap)}${today ? `<section class="pbox today"><h4>${today.live ? 'Today' : 'This game'} <i>${esc(today.game)}</i></h4>${today.lines.map(l => `<p>${esc(l)}</p>`).join('')}</section>` : ''}<div id="pdata"><div class="sk sk-row"></div><div class="sk sk-row"></div></div></div>`, { cls: 'pl' });
  try {
    const [a, gl] = await Promise.all([getJSON(URLS.athlete(id)).catch(() => null), getJSON(URLS.gamelog(id)).catch(() => null)]);
    const el = document.getElementById('pdata'); if (!el) return;
    const at = a?.data.athlete;
    if (at && !p) { const heroEl = document.querySelector('.player .pname'); if (heroEl) heroEl.textContent = at.fullName; const line = document.querySelector('.player .pline'); if (line) line.textContent = [at.displayJersey, at.position?.abbreviation, at.displayExperience, [at.displayHeight, at.displayWeight].filter(Boolean).join(', ')].filter(Boolean).join(' \u00b7 '); }
    el.innerHTML = playerData(gl?.data);
  } catch { const el = document.getElementById('pdata'); if (el) el.innerHTML = game.emptyInline('Stats unavailable', 'Season stats couldn\u2019t be loaded right now.'); }
}

function teamFirstScore(result, score) {
  const m = String(score || '').match(/(\d+)\s*[-–]\s*(\d+)/);
  if (!m) return score || '';
  let a = +m[1], b = +m[2];
  if (result === 'L' && a > b) [a, b] = [b, a];
  if (result === 'W' && a < b) [a, b] = [b, a];
  return a + '\u2013' + b;
}
function playerData(gl) {
  if (!gl || !gl.seasonTypes?.length || !gl.categories?.length) return game.emptyInline('No season stats', 'This player hasn\u2019t recorded stats this season (common for linemen and specialists).');
  // labels are concatenated across categories: slice by each category's count
  let off = 0; const cats = gl.categories.map(c => { const o = { name: c.displayName, labels: gl.labels.slice(off, off + c.count), keys: gl.names.slice(off, off + c.count), off }; off += c.count; return o; });
  const st = gl.seasonTypes[0]; const tot = {};
  st.categories.forEach(c => { if (c.totals) tot[c.displayName] = c.totals; });
  const allTot = st.categories.find(x => x.totals)?.totals || [];
  const keyStats = cats.map(c => ({ c, totals: allTot.slice(c.off, c.off + c.labels.length) }));
  const priority = { Passing: ['CMP', 'ATT', 'YDS', 'TD', 'INT', 'RTG'], Rushing: ['CAR', 'YDS', 'AVG', 'TD', 'LNG'], Receiving: ['REC', 'YDS', 'AVG', 'TD', 'LNG'], Defensive: ['TOT', 'SOLO', 'SACK', 'TFL'] };
  const zero = v => v == null || v === '' || v === '-' || /^0(\.0+)?$/.test(String(v));
  const season = keyStats.filter(({ totals }) => totals.some(v => !zero(v))).map(({ c, totals }) => `<div class="sgrid"><h5>${esc(c.name)}</h5><div>${c.labels.map((l, i) => `<span><b>${esc(totals[i] ?? '\u2013')}</b><i>${esc(l)}</i></span>`).join('')}</div></div>`).join('');
  const evs = gl.events || {};
  const logRows = [];
  const first = st.categories[0];
  (first?.events || []).forEach((e, i) => {
    const info = evs[e.eventId] || {}; if (!info.opponent) return;
    const summary = cats.map(L => { const vals = e.stats || []; const main = vals[L.off]; if (zero(main)) return ''; const pick = L.labels.map((l, q) => [l, vals[L.off + q]]).filter(([l]) => (priority[L.name] || []).includes(l)).slice(0, 4); return pick.map(([l, v]) => `${v} ${l}`).join(' \u00b7 '); }).filter(Boolean).join('  |  ');
    const wl = info.gameResult === 'W' ? 'W' : info.gameResult === 'L' ? 'L' : '';
      const sc = teamFirstScore(wl, info.score);
      logRows.push(`<div class="glr"><span class="gd">${esc(fmt.short(info.gameDate))}</span><img src="${info.opponent.logo}" alt="" width="22" height="22" loading="lazy"><span class="go">${esc(info.atVs || '')} ${esc(info.opponent.abbreviation || '')}</span>${wl ? `<div class="sres"><b class="${wl === 'W' ? 'w' : 'l'}">${wl}</b><span class="${wl === 'W' ? '' : 'lm'}">${esc(sc)}</span></div>` : `<span class="gs">${esc(info.score || '')}</span>`}<span class="gst">${esc(summary)}</span></div>`);
  });
  return `<section class="pbox"><h4>${esc(gl.seasonTypes[0].displayName.replace(/Stats$/, '').trim() || 'Season')} <i>totals</i></h4>${season}</section>
    <section class="pbox"><h4>Game log</h4>${logRows.reverse().join('') || '<p class="muted">No games yet.</p>'}</section>`;
}

// ---------------------------------------------------------------- router
async function route() {
  game.stopLoop(); stopCd(); setStale(0);
  closeSheet();
  const h = location.hash.replace(/^#/, '') || '/';
  const [, a, b] = h.split('/');
  window.scrollTo(0, 0);
  $view.dataset.tab = '';
  try {
    if (a === 'game' && b) { renderTabbar('live'); if (!app.events.length) await loadSeasonData().catch(() => { }); loadRoster().catch(() => { }); return game.loadGame(b, app); }
    if (a === 'live') { renderTabbar('live'); if (!app.events.length) await loadSeasonData().catch(() => { }); if (app.focus) { location.replace(focusHref()); return; } $view.innerHTML = `<div class="page">${nav({ back: '#/', title: '<b>Live</b>' })}${game.emptyState('No game to show yet', 'When Auburn has a game on the schedule, it shows up here \u2014 live when it\u2019s on, recap after.')}</div>`; return; }
    if (a === 'schedule') { renderTabbar('schedule'); return await scheduleView(); }
    if (a === 'rankings') { renderTabbar('rankings'); return await rankingsView(); }
    if (a === 'roster') { renderTabbar('roster'); return await rosterView(); }
    renderTabbar('home'); await homeView();
  } catch (e) {
    console.warn('route failed', e);
    $view.innerHTML = `<div class="page">${game.emptyState('Can\u2019t reach ESPN right now', 'And there\u2019s no saved copy of this screen on this device yet. Open it once while online and it will work offline after that.', 'Try again', 'reload')}</div>`;
  }
  applyTheme();
}
addEventListener('hashchange', route);

// ---------------------------------------------------------------- events
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]'); if (!el) return;
  const a = el.dataset.action;
  if (game.onAction(a, el, app)) return;
  switch (a) {
    case 'theme': cycleTheme(); break;
    case 'sheet-close': closeSheet(); break;
    case 'player': openPlayer(el.dataset.id, el.dataset.name); break;
    case 'rktab': rkTab = el.dataset.k; rankingsView(); break;
    case 'rgroup': R.g = el.dataset.g; document.querySelectorAll('#rg .chip').forEach(c => c.classList.toggle('on', c.dataset.g === R.g)); paintRoster(); break;
    case 'season': app.seasonKey = el.dataset.k; localStorage.setItem('ag-season', app.seasonKey); scheduleView(); break;
    case 'reload': route(); break;
  }
});
addEventListener('online', () => { net.online = true; if (location.hash.startsWith('#/game')) return; route(); });
addEventListener('offline', () => setStale(Date.now()));

// ---------------------------------------------------------------- boot
applyTheme();
if (!location.hash) history.replaceState(null, '', location.pathname + location.search + '#/');
document.getElementById('tabbar').addEventListener('click', e => { const a = e.target.closest('a'); if (a && a.getAttribute('href') === '#/live') { e.preventDefault(); location.hash = focusHref(); } });
route();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => { });
