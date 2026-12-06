import { getJSON, URLS, TEAM_ID, logo, headshot, fmt, staleness, net } from './api.js';
import { flattenPlays, wpSeries, buildModel, cleanPlayText, brief, rate, MIN_RATE_SAMPLE, EXPLOSIVE_PASS, EXPLOSIVE_RUSH } from './stats.js';
import { esc, icons, football, mutedColor, ord, lineChip } from './ui.js';
import { fieldSVG, fieldNums, wpChartSVG } from './charts.js';
import { selectLine } from './odds.js';

export const FORCE_LIVE = new URLSearchParams(location.search).has('forcelive');
const POLL_MS = 15000;
let G = null;                    // current game state
let timer = null;
export const dbg = (window.__ag = { refreshes: 0, polls: 0, lastScoreMe: null, live: false, hiddenSkips: 0 });

// ------------------------------------------------------------------ loading
export async function loadGame(id, app) {
  stopLoop();
  G = { id, app, event: app.eventById?.(id) || null, tab: 'plays', open: new Set(), filter: 'all', team: 'me', focus: null, firstRender: true };
  app.mount.innerHTML = skeleton();
  try {
    await refresh(app, true);
  } catch (e) {
    app.mount.innerHTML = emptyState('No game data yet', 'We couldn\u2019t load this game and nothing is saved on this device yet. Connect to the internet and try again.', 'Try again', 'retry');
    return;
  }
  startLoop(app);
}
export function stopLoop() { if (timer) clearInterval(timer); timer = null; document.removeEventListener('visibilitychange', onVis); dbg.live = false; }
let appRef = null;
function onVis() { if (!document.hidden && G?.live) refresh(appRef); }
function startLoop(app) {
  appRef = app;
  document.addEventListener('visibilitychange', onVis);
  timer = setInterval(() => {
    dbg.polls++;
    if (document.hidden) { dbg.hiddenSkips++; return; }
    if (G?.live) refresh(app);
  }, POLL_MS);
}

async function refresh(app, first = false) {
  const id = G.id;
  const sumR = await getJSON(URLS.summary(id));
  const summary = sumR.data;
  const comp = summary.header.competitions[0];
  const state = comp.status.type.state;
  const live = FORCE_LIVE || state === 'in';
  let sb = null, sbR = null;
  if (live && !FORCE_LIVE) {
    try { sbR = await getJSON(URLS.scoreboard(fmt.ymd(comp.date))); sb = sbR.data.events?.find(e => e.id === id)?.competitions?.[0]?.situation || null; } catch { /* derive from plays */ }
  }
  if (G.id !== id) return;
  dbg.refreshes++;
  const prev = G.teams ? { me: G.teams.me.score, opp: G.teams.opp.score } : null;
  G.sbComp = sbR?.data.events?.find(e => e.id === id)?.competitions?.[0] || null;
  G.summary = summary; G.sb = sb; G.live = live; G.state = FORCE_LIVE ? 'in' : state; dbg.live = live;
  G.fetchedAt = sumR.fetchedAt; G.stale = sumR.stale;
  derive();
  app.setStale(staleness(sumR, sbR));
  const y = window.scrollY;
  render(app);
  if (!first) window.scrollTo(0, y);
  if (prev) scoreChange(app, prev);
  dbg.lastScoreMe = G.teams.me.score;
  G.firstRender = false;
}

// ------------------------------------------------------------------ derive view-model
function teamsOf(summary) {
  const comp = summary.header.competitions[0];
  const mk = c => {
    const t = c.team, isMe = String(t.id) === TEAM_ID;
    const rec = c.record?.find(r => r.type === 'total')?.displayValue || c.record?.[0]?.displayValue || '';
    const raw = c.curatedRank?.current ?? c.rank; const rk = typeof raw === 'number' && raw > 0 && raw < 99 ? raw : null;
    return { id: String(t.id), name: t.shortDisplayName || t.location, nick: t.name, full: t.displayName, abbr: t.abbreviation, logo: logo(t.id, true), logoLight: logo(t.id, false),
      score: +c.score || 0, record: rec, rank: rk, home: c.homeAway === 'home', isMe, color: t.color ? '#' + t.color : null, linescores: (c.linescores || []).map(l => l.displayValue ?? l.value), timeoutsUsed: c.timeoutsUsed };
  };
  const cs = comp.competitors.map(mk);
  return { me: cs.find(c => c.isMe) || cs[0], opp: cs.find(c => !c.isMe) || cs[1] };
}
const clockSecs = c => { const m = String(c || '0:00').split(':'); return (+m[0]) * 60 + (+m[1] || 0); };
const elapsed = (period, clock) => period <= 4 ? (period - 1) * 900 + (900 - clockSecs(clock)) : 3600 + (period - 5) * 600 + (600 - clockSecs(clock));
const absToAub = (yl, aubHome) => aubHome ? yl : 100 - yl;       // yardLine is measured from the HOME goal line

function derive() {
  const s = G.summary;
  G.teams = teamsOf(s);
  buildJerseyMap();
  const { me, opp } = G.teams;
  const comp = s.header.competitions[0];
  const st = comp.status;
  G.status = { state: G.state, clock: st.displayClock, period: st.period, detail: st.type.detail, short: st.type.shortDetail, completed: st.type.completed };
  const { drives, plays } = flattenPlays(s);
  G.drives = drives; G.plays = plays;
  G.model = buildModel(s, TEAM_ID);
  G.oppColor = mutedColor(opp.color);
  G.oppColorLight = mutedColor(opp.color, true);
  const homeT = comp.competitors.find(c => c.homeAway === 'home');
  G.line = selectLine(s, { teamId: TEAM_ID, teamAbbr: me.abbr, homeId: homeT?.team?.id, state: G.state === 'in' ? 'in' : G.state === 'post' ? 'post' : 'pre', scoreboardComp: G.sbComp });
  // situation
  const last = [...plays].reverse().find(p => !/^(Timeout|End Period|End of Half|End of Game)$/.test(p.type?.text || '') );
  const lastScrim = [...plays].reverse().find(p => p.end?.down && !/^(Timeout|End |Kickoff)/.test(p.type?.text || ''));
  G.last = last;
  const sit = G.sb;
  let sitn = null;
  if (sit) {
    sitn = { down: sit.down, dist: sit.distance, text: sit.shortDownDistanceText || '', pos: sit.possessionText, poss: String(sit.possession), yl: sit.yardLine, rz: sit.isRedZone,
      to: { home: sit.homeTimeouts, away: sit.awayTimeouts } };
  } else if (lastScrim) {
    const e = lastScrim.end;
    sitn = { down: e.down, dist: e.distance, text: e.shortDownDistanceText || '', pos: e.possessionText, poss: String(e.team?.id), yl: e.yardLine, to: null };
  }
  G.sit = sitn;
  // timeouts remaining
  const half = (G.status.period || 1) <= 2 ? 1 : (G.status.period <= 4 ? 2 : 3);
  const used = { [me.id]: 0, [opp.id]: 0 };
  plays.filter(p => p.type?.text === 'Timeout' && ((p.period?.number <= 2 ? 1 : p.period?.number <= 4 ? 2 : 3) === half)).forEach(p => {
    const t = p.text || '';
    if (t.includes(opp.name) || t.includes(opp.nick || '\u0000')) used[opp.id]++; else if (t.includes(me.name) || t.includes('Auburn')) used[me.id]++;
  });
  const cap = half === 3 ? 1 : 3;
  const homeIs = me.home ? me : opp;
  if (sitn?.to && sitn.to.home != null) { me.to = me.home ? sitn.to.home : sitn.to.away; opp.to = opp.home ? sitn.to.home : sitn.to.away; }
  else { me.to = Math.max(0, cap - used[me.id]); opp.to = Math.max(0, cap - used[opp.id]); }
  me.cap = opp.cap = cap;
  // wp series
  const wp = wpSeries(s, TEAM_ID);
  const byId = new Map(plays.map(p => [p.id, p]));
  const scoreTxt = new Map(plays.filter(p => p.scoringPlay).map(p => [p.id, p]));
  let pts = wp.map(w => { const p = byId.get(w.playId); return p ? { t: elapsed(p.period?.number || 1, p.clock?.displayValue), wp: w.wp, id: w.playId, text: cleanPlayText(p.text), clock: p.clock?.displayValue, period: p.period?.number } : null; }).filter(Boolean);
  pts.sort((a, b) => a.t - b.t);
  if (pts.length) pts.unshift({ t: 0, wp: pts[0].wp, text: 'Kickoff', period: 1, clock: '15:00' });
  pts.forEach(p => { const sp = scoreTxt.get(p.id); if (sp) { const off = String(sp._offense); p.score = { team: off === me.id ? 'me' : 'opp', text: cleanPlayText(sp.text) }; } });
  G.wp = pts;
  G.wpNow = pts.length ? pts[pts.length - 1].wp : null;
  G.totalT = Math.max(3600, pts.length ? pts[pts.length - 1].t : 3600);
}

// ------------------------------------------------------------------ render
const pct = v => Math.round(v * 100);
const sgn = n => (n > 0 ? '+' : '') + n;
function rateTxt(r) { return r.showPct ? pct(r.pct) + '%' : (r.n ? `${r.made}/${r.n}` : '\u2014'); }
const f1 = v => v == null ? '\u2014' : v.toFixed(1);
const dash = '\u2013';

// theme-aware team logo: Auburn carries color, the opponent is recolored to ONE muted slate via CSS.
export function tlogo(t, size = 36, cls = '') {
  const o = t.isMe ? '' : ' opp-logo';
  return `<img class="lg-d${o} ${cls}" src="${t.logo}" alt="" width="${size}" height="${size}" decoding="async" loading="lazy"><img class="lg-l${o} ${cls}" src="${t.logoLight}" alt="" width="${size}" height="${size}" decoding="async" loading="lazy">`;
}
// headshot circle; a failed/missing photo falls back to the team logo (never a letter or placeholder face)
export function photo(url, team, size = 48) {
  const fb = team.logoLight || team.logo;
  const img = url ? `<img class="ph-i" src="${url}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${team.logo}';this.classList.replace('ph-i','ph-fb')">`
    : `<img class="ph-fb" src="${team.logo}" alt="" loading="lazy">`;
  return `<span class="hs ${url ? '' : 'nophoto'}" style="--s:${size}px">${img}</span>`;
}
function jerseyFromText(txt) { const m = /#(\d{1,2})\b/.exec(txt || ''); return m ? m[1] : null; }
function photoForPlay(p) {
  const { me, opp } = G.teams; const off = String(p._offense) === me.id ? me : opp;
  const j = jerseyFromText(p.text); const hit = j && G.jersey[off.id]?.[j];
  // a pass: prefer the QB (first #) ; keep it simple and use the first jersey in the text
  return { team: off, url: hit?.img || null, name: hit?.name };
}
function buildJerseyMap() {
  const map = { [G.teams.me.id]: {}, [G.teams.opp.id]: {} };
  (G.summary.boxscore?.players || []).forEach(tp => tp.statistics?.forEach(c => c.athletes?.forEach(a => {
    const j = a.athlete.jersey; if (j) map[String(tp.team.id)][j] = { id: a.athlete.id, img: a.athlete.headshot?.href, name: a.athlete.displayName };
  })));
  (G.app.rosterList || []).forEach(r => { if (r.jersey && !map[G.teams.me.id][r.jersey]) map[G.teams.me.id][r.jersey] = { id: r.id, img: r.img, name: r.name }; });
  G.jersey = map;
}

function pips(t) {
  const n = t.cap ?? 3; let h = '';
  for (let i = 0; i < n; i++) h += `<i class="${i < t.to ? '' : 'off'}"></i>`;
  return `<span class="pips" aria-label="${t.to} timeouts left">${h}</span>`;
}
function ballIcon() { return `<svg class="ball" width="24" height="14" viewBox="0 0 24 14" aria-label="Possession"><path d="M1.5 7 C5 0.5 19 0.5 22.5 7 C19 13.5 5 13.5 1.5 7Z" class="ballf"/><path d="M8 7h8M10 5v4M12 5v4M14 5v4" stroke="#fff" stroke-width="1.2" stroke-linecap="round" fill="none"/></svg>`; }
function statusPill() {
  const s = G.status;
  if (G.live) return `<span class="live"><i class="dot"></i>LIVE</span>`;
  if (s.state === 'post') return `<span class="finalp">FINAL</span>`;
  return `<span class="finalp">${esc(fmt.full(G.summary.header.competitions[0].date))}</span>`;
}
function clockTxt() {
  const s = G.status;
  if (s.state === 'post') return /OT/i.test(s.detail || '') ? esc(s.detail) : '';
  if (s.state === 'pre') return esc(fmt.time(G.summary.header.competitions[0].date));
  if (/half/i.test(s.detail || '') && !/\d:\d/.test(s.detail)) return esc(s.detail);
  const q = s.period > 4 ? `OT${s.period > 5 ? s.period - 4 : ''}` : 'Q' + s.period;
  return `${q}<span>\u00b7</span>${esc(s.clock || '')}`;
}
function teamLine(t, rev) {
  const n = t.rank || (t.isMe && (appRef?.rankNow || (typeof window !== 'undefined' && window.__app?.rankNow))) || null;
  const rk = n ? `<span class="rk">#${n}</span>` : '';
  const right = G.live ? pips(t) : `<span class="rk rec">${esc(t.record)}</span>`;
  return `<div class="tn ${rev ? 'rr' : ''}">${esc((t.name || '').toUpperCase())}${rk}${right}</div>`;
}
function scorebug() {
  const { me, opp } = G.teams; const comp = G.summary.header.competitions[0];
  const poss = G.live && G.sit ? G.sit.poss : null;
  const week = G.event?.week ? `Week ${G.event.week}` : '';
  const conf = comp.conferenceCompetition ? 'SEC' : '';
  const net = comp.broadcasts?.[0]?.media?.shortName || G.event?.tv?.[0] || '';
  return `<section class="bug" aria-label="Scoreboard">
    <div class="r1"><span>${[conf, week].filter(Boolean).join(' \u00b7 ')}</span>${statusPill()}<span>${esc(net)}</span></div>
    <div class="r2">
      <div class="team l">${tlogo(me, 36)}<div class="score" data-side="me"><span class="num">${me.score}</span></div>${poss === me.id ? ballIcon() : ''}</div>
      <div class="clock">${clockTxt()}</div>
      <div class="team r">${poss === opp.id ? ballIcon() : ''}<div class="score" data-side="opp"><span class="num">${opp.score}</span></div>${tlogo(opp, 36)}</div>
    </div>
    <div class="r3">${teamLine(me)}${teamLine(opp, true)}</div>
    <div class="banner" id="td-banner" aria-hidden="true"><span>WAR EAGLE</span></div>
  </section>`;
}
function fieldState() {
  const { me, opp } = G.teams; const sit = G.sit;
  let ball = null, aubBall = null, toGo = null, driveFrom = null, caption = '', showBall = false;
  const focus = G.focus && G.drives.find(d => d.id === G.focus);
  if (focus && focus.end?.yardLine != null && focus.start?.yardLine != null) {
    const own = String(focus.team?.id) === me.id;
    ball = absToAub(focus.end.yardLine, me.home); aubBall = own; driveFrom = absToAub(focus.start.yardLine, me.home); showBall = true;
    const t = own ? me : opp;
    caption = `${esc(t.name)} <span>\u00b7</span> ${esc(focus.description || '')}`;
  } else if (G.live && sit && sit.yl != null) {
    ball = absToAub(sit.yl, me.home); aubBall = sit.poss === me.id; toGo = sit.dist; showBall = true;
    const cd = G.drives[G.drives.length - 1];
    if (cd?.start?.yardLine != null && String(cd.team?.id) === sit.poss) driveFrom = absToAub(cd.start.yardLine, me.home);
    caption = `${esc(sit.text || '')}${sit.pos ? ` <span>\u00b7</span> ${esc(sit.pos)}` : ''}`;
  } else if (G.status.state === 'post') caption = `${esc(fmt.full(G.summary.header.competitions[0].date))} <span>\u00b7</span> ${esc(G.summary.gameInfo?.venue?.fullName || G.event?.venue || '')}`;
  else caption = 'Kickoff soon';
  return { ball, aubBall, toGo, driveFrom, caption, showBall };
}
function fieldCard() {
  const { me, opp } = G.teams; const f = fieldState();
  return `<section class="strip" id="strip" aria-label="Field position"><div class="field-wrap">${fieldSVG({ me: me.abbr, opp: opp.abbr, ...f })}</div>
    <div class="nums">${fieldNums()}</div><div class="situ">${f.caption || '&nbsp;'}</div></section>`;
}
function updateField() { const el = document.getElementById('strip'); if (el) el.outerHTML = fieldCard(); }
function wpBar() {
  const { me, opp } = G.teams;
  if (G.wpNow == null) return `<div class="wp empty"><div class="row"><span></span><span class="o">Win probability appears once the game gets going</span><span></span></div></div>`;
  const v = G.wpNow;
  return `<button class="wp" data-action="wp-open" aria-label="Open win probability chart"><div class="row"><span>${esc(me.abbr)} ${pct(v)}%</span><span class="o">Win probability</span><span class="o">${esc(opp.abbr)} ${pct(1 - v)}%</span></div><div class="bar"><b style="width:${(v * 100).toFixed(1)}%"></b></div></button>`;
}
function playYards(p) {
  const t = p.type?.text || '';
  if (/^(Rush|Rushing|Pass Reception|Passing|Sack)/.test(t) || /Pass Incompletion/.test(t)) { const y = p.statYardage ?? 0; return { big: y > 0 ? '+' + y : y < 0 ? '\u2212' + Math.abs(y) : '0' }; }
  if (/Punt$/.test(t)) return { tag: 'PUNT' }; if (/Field Goal/.test(t)) return { tag: 'FG' }; if (/Kickoff/.test(t)) return { tag: 'KICK' };
  if (/Interception|Fumble/.test(t)) return { tag: /Fumble/.test(t) ? 'FUM' : 'INT' };
  return {};
}
function lastPlayCard() {
  const p = G.last; if (!p) return '';
  const ph = photoForPlay(p); const sc = p.scoringPlay; const y = playYards(p);
  const dd = p.start?.shortDownDistanceText && p.start?.down ? ` \u00b7 ${esc(p.start.shortDownDistanceText)}` : '';
  return `<section class="card last ${sc ? 'scoring' : ''}">${photo(ph.url, ph.team, 48)}
    <div class="tx"><div class="kick">${G.live ? 'Last play' : 'Final play'}${dd}${sc ? ' \u00b7 Score' : ''}</div><div class="play">${esc(brief(p.text, 150)) || esc(p.type?.text)}</div></div>
    ${y.big ? `<div class="yd">${y.big}<small>yds</small></div>` : y.tag ? `<div class="yd tg">${y.tag}</div>` : ''}</section>`;
}

const TABS = [['plays', 'Plays'], ['drives', 'Drives'], ['box', 'Box'], ['roster', 'Roster']];
function tabsHtml() {
  return `<div class="tabs"><div class="seg" role="tablist">` + TABS.map(([k, l]) => `<button role="tab" aria-selected="${k === G.tab}" class="${k === G.tab ? 'on' : ''}" data-action="tab" data-tab="${k}">${l}</button>`).join('') + `</div></div>`;
}

// ---- Plays
const SKIP = /^(Timeout)$/;
function playRow(p) {
  const t = p.type?.text || ''; if (SKIP.test(t)) return '';
  if (/^End /.test(t)) return `<div class="p-div"><span>${esc(cleanPlayText(p.text))}</span></div>`;
  const sc = !!p.scoringPlay; const y = playYards(p);
  const dd = p.start?.down ? `${esc(p.start.shortDownDistanceText || '')}` : esc(t.replace(/ \(.*/, ''));
  const spot = p.start?.down ? esc(p.start.possessionText || '') : '';
  const chip = sc ? `<span class="tag td">${/Touchdown|TD/.test(t) ? 'TD' : /Field Goal/.test(t) ? 'FG' : 'SCORE'}</span>` : '';
  return `<li class="pl ${sc ? 'scoring' : ''}"><div class="dn"><b>${dd}</b><span>${spot}</span></div><div class="tx">${chip}${esc(brief(p.text, 170))}${p.text && /1ST DOWN/i.test(p.text) ? '' : ''}</div>
    <div class="yd">${y.big ?? (y.tag ? `<em>${y.tag}</em>` : '')}<small>${esc(p.clock?.displayValue || '')}</small></div></li>`;
}
function scorerOfDrive(d) {
  const sp = (d.plays || []).find(p => p.scoringPlay); if (!sp) return null;
  const j = jerseyFromText(sp.text); const own = String(d.team?.id) === G.teams.me.id ? G.teams.me : G.teams.opp;
  const hit = j && G.jersey[own.id]?.[j];
  return { url: hit?.img || null, team: own, text: cleanPlayText(sp.text) };
}
function playsPanel() {
  const { me, opp } = G.teams;
  const chips = [['all', 'All plays'], ['score', 'Scoring'], ['big', 'Big plays']];
  const filt = `<div class="chips">${chips.map(([k, l]) => `<button class="chip ${G.filter === k ? 'on' : ''}" data-action="filter" data-f="${k}">${l}</button>`).join('')}</div>`;
  const ds = [...G.drives].reverse();
  const bigIds = new Set(G.model.rows.filter(r => r.explosive || r.turnover).map(r => r.id));
  let out = '';
  ds.forEach((d, idx) => {
    const own = String(d.team?.id) === me.id; const t = own ? me : opp;
    let plays = (d.plays || []).filter(p => !SKIP.test(p.type?.text || ''));
    if (G.filter === 'score') plays = plays.filter(p => p.scoringPlay);
    if (G.filter === 'big') plays = plays.filter(p => bigIds.has(p.id));
    if (G.filter !== 'all' && !plays.length) return;
    const meta = `${d.offensivePlays ?? ''} plays \u00b7 ${d.yards ?? 0} yds \u00b7 ${esc(d.timeElapsed?.displayValue || '')}`;
    const rows = [...plays].reverse().map(playRow).join('');
    const isNow = G.live && idx === 0;
    if (isNow) { out += `<section class="dnow"><div class="dh">${tlogo(t, 24)}<span class="n">${esc(t.name)}</span><span class="prog"><i></i>NOW</span><span class="m">${meta}</span></div><ul class="pls">${rows}</ul></section>`; return; }
    const open = G.filter !== 'all' || G.open.has(d.id);
    const res = d.shortDisplayResult || d.result || ''; const scoring = d.isScore;
    const sc = scoring ? scorerOfDrive(d) : null;
    out += `<section class="card dcard ${open ? 'open' : ''} ${scoring ? 'tdcard' : ''}">
      <button class="dc" data-action="drive" data-id="${d.id}" aria-expanded="${open}">${tlogo(t, 26)}<span class="dct"><b>${esc(t.name)}</b><i>${meta}</i></span>
        ${res ? `<span class="tag ${scoring && own ? 'td' : scoring ? 'td opp' : ''}">${esc(res)}</span>` : ''}<span class="chev">${icons.chev}</span></button>
      ${sc && !open ? `<div class="sub">${photo(sc.url, sc.team, 32)}<p>${esc(sc.text)}</p></div>` : ''}
      <ul class="pls inner">${rows}</ul></section>`;
  });
  if (!out) out = emptyInline('No plays yet', G.filter === 'all' ? 'Plays show up here as soon as the first snap happens.' : 'Nothing matches this filter yet.');
  return filt + out;
}

// ---- Drives
function drivesPanel() {
  const { me, opp } = G.teams; const m = G.model;
  const ds = m.drives;
  const rows = ds.filter(d => d.plays > 0 || d.short).map(d => {
    const t = d.team === me.id ? me : opp;
    const startTxt = d.startYard == null ? '\u2014' : (d.startYard <= 50 ? `Own ${Math.round(d.startYard)}` : `Opp ${Math.round(100 - d.startYard)}`);
    return `<div class="dr-row ${d.team === me.id ? 'mine' : ''}" style="--tc:${t.isMe ? 'var(--orange)' : 'var(--opp)'}"><span class="dr-n">${d.i + 1}</span>${tlogo(t,22)}
      <span class="dr-start">${startTxt}<i>Q${d.period}</i></span><span class="dr-pl">${d.plays}</span><span class="dr-yd">${d.yards ?? 0}</span><span class="dr-tm">${esc(d.time || '')}</span>
      <span class="res ${d.isScore ? 'sc' : ''}">${esc(d.short || '')}</span></div>`;
  }).join('');
  const f = (t) => { const x = m[t === me ? 'me' : 'opp'].field; return x.avg == null ? '\u2014' : `Own ${Math.round(x.avg)}`; };
  return `<section class="card">
    <header class="card-h"><h3>Drive chart</h3><span class="card-s">${ds.length} drives</span></header>
    <div class="dr-sum"><div><i>Avg start · ${esc(me.abbr)}</i><b>${f(me)}</b></div><div><i>Avg start · ${esc(opp.abbr)}</i><b>${f(opp)}</b></div></div>
    <div class="dr-head"><span>#</span><span></span><span>Start</span><span>Plays</span><span>Yds</span><span>Time</span><span>Result</span></div>
    <div class="dr-list">${rows || emptyInline('No drives yet', 'The drive chart fills in after the opening possession.')}</div></section>`;
}

// ---- Box (advanced stats)
function cmpRow(label, a, b, { av, bv, better = 'high', note } = {}) {
  let wa = 50, wb = 50, lead = '';
  if (av != null && bv != null && (av + bv) > 0) { wa = av / (av + bv) * 100; wb = 100 - wa; lead = better === 'high' ? (av > bv ? 'a' : bv > av ? 'b' : '') : (av < bv ? 'a' : bv < av ? 'b' : ''); }
  return `<div class="cmp ${lead ? 'lead-' + lead : ''}"><span class="cv a">${a}</span><span class="cl">${label}${note ? `<i>${note}</i>` : ''}</span><span class="cv b">${b}</span>
    <span class="cbar"><i class="a" style="width:${wa}%"></i><i class="b" style="width:${wb}%"></i></span></div>`;
}
function calloutsHtml() {
  const c = G.model.callouts;
  if (!c.length) return '';
  return `<section class="callouts">${c.map(x => `<div class="callout ${x.tone}"><i></i><div><span>${esc(x.title)}</span><p>${esc(x.text)}</p></div></div>`).join('')}</section>`;
}
function boxPanel() {
  const { me, opp } = G.teams; const m = G.model; const a = m.me, b = m.opp;
  const box = (id, n) => G.summary.boxscore?.teams?.find(t => String(t.team.id) === id)?.statistics?.find(s => s.name === n)?.displayValue;
  const gt = a.eff.garbageExcluded + b.eff.garbageExcluded;
  const eff = `<section class="card">
    <header class="card-h"><h3>Efficiency</h3><span class="card-s">Success rate &amp; yards per play</span></header>
    <div class="cmp-head"><span>${tlogo(me,20)}${esc(me.abbr)}</span><span></span><span>${esc(opp.abbr)}${tlogo(opp,20)}</span></div>
    ${cmpRow('Success rate', rateTxt(a.eff.all.success), rateTxt(b.eff.all.success), { av: a.eff.all.success.pct, bv: b.eff.all.success.pct })}
    ${cmpRow('Early downs', rateTxt(a.eff.early.success), rateTxt(b.eff.early.success), { av: a.eff.early.success.pct, bv: b.eff.early.success.pct, note: '1st &amp; 2nd' })}
    ${cmpRow('Rush success', rateTxt(a.eff.rush.success), rateTxt(b.eff.rush.success), { av: a.eff.rush.success.pct, bv: b.eff.rush.success.pct })}
    ${cmpRow('Pass success', rateTxt(a.eff.pass.success), rateTxt(b.eff.pass.success), { av: a.eff.pass.success.pct, bv: b.eff.pass.success.pct })}
    ${cmpRow('Yards / play', f1(a.eff.all.ypp), f1(b.eff.all.ypp), { av: a.eff.all.ypp, bv: b.eff.all.ypp })}
    ${cmpRow('Yards / rush', f1(a.eff.rush.ypp), f1(b.eff.rush.ypp), { av: a.eff.rush.ypp, bv: b.eff.rush.ypp })}
    ${cmpRow('Yards / pass', f1(a.eff.pass.ypp), f1(b.eff.pass.ypp), { av: a.eff.pass.ypp, bv: b.eff.pass.ypp })}
    <p class="fine">${gt ? `Garbage time (Q4, win probability above 95% or below 5%) is excluded \u2014 ${gt} plays. ` : ''}Fewer than ${MIN_RATE_SAMPLE} plays shows as made/attempts. A play is a success at 50% of the yards to go on 1st down, 70% on 2nd, 100% on 3rd/4th.</p></section>`;
  const exList = [...a.eff.explosive.map(r => ({ ...r, mine: true })), ...b.eff.explosive.map(r => ({ ...r, mine: false }))].sort((x, y) => (x.period - y.period) || (clockSecs(y.clock) - clockSecs(x.clock)));
  const ex = `<section class="card">
    <header class="card-h"><h3>Explosive plays</h3><span class="card-s">Rush ${EXPLOSIVE_RUSH}+ · Pass ${EXPLOSIVE_PASS}+</span></header>
    <div class="big-pair"><div><b>${a.eff.explosive.length}</b><i>${esc(me.abbr)}</i></div><span>vs</span><div class="opp"><b>${b.eff.explosive.length}</b><i>${esc(opp.abbr)}</i></div></div>
    <ul class="ex-list">${exList.map(r => `<li class="${r.mine ? 'mine' : 'theirs'}"><span class="ex-y">${r.yards}<i>yds</i></span><span class="ex-t"><b>${r.cat === 'rush' ? 'Rush' : 'Pass'} · ${esc(r.mine ? me.abbr : opp.abbr)} · Q${r.period} ${esc(r.clock || '')}</b>${esc(brief(r.text, 120))}</span></li>`).join('') || '<li class="none">No explosive plays yet.</li>'}</ul></section>`;
  const t3 = id => { const bx = box(id, 'thirdDownEff'); return bx || '\u2014'; };
  const chances = `<section class="card">
    <header class="card-h"><h3>Scoring chances</h3><span class="card-s">Inside the opponent\u2019s 40</span></header>
    <div class="cmp-head"><span>${tlogo(me,20)}${esc(me.abbr)}</span><span></span><span>${esc(opp.abbr)}${tlogo(opp,20)}</span></div>
    ${cmpRow('Points per trip', a.ppt.trips ? f1(a.ppt.ppt) : '\u2014', b.ppt.trips ? f1(b.ppt.ppt) : '\u2014', { av: a.ppt.ppt, bv: b.ppt.ppt, note: 'drives inside the 40' })}
    ${cmpRow('Trips', `${a.ppt.trips} <small>${a.ppt.points} pts</small>`, `${b.ppt.trips} <small>${b.ppt.points} pts</small>`, { av: a.ppt.trips, bv: b.ppt.trips })}
    ${cmpRow('3rd downs', `${t3(me.id)} <small>${a.third.avgToGo ? f1(a.third.avgToGo) + ' avg' : ''}</small>`, `${t3(opp.id)} <small>${b.third.avgToGo ? f1(b.third.avgToGo) + ' avg' : ''}</small>`, { av: a.third.att ? a.third.made / a.third.att : null, bv: b.third.att ? b.third.made / b.third.att : null, note: 'made-att · avg distance' })}
    ${cmpRow('Avg start', a.field.avg == null ? '\u2014' : `Own ${Math.round(a.field.avg)}`, b.field.avg == null ? '\u2014' : `Own ${Math.round(b.field.avg)}`, { av: a.field.avg, bv: b.field.avg, note: 'field position' })}
  </section>`;
  const to = `<section class="card">
    <header class="card-h"><h3>Turnovers</h3><span class="card-s">Margin ${sgn(a.to.margin)} for ${esc(me.abbr)}</span></header>
    <div class="cmp-head"><span>${tlogo(me,20)}${esc(me.abbr)}</span><span></span><span>${esc(opp.abbr)}${tlogo(opp,20)}</span></div>
    ${cmpRow('Giveaways', a.to.giveaways, b.to.giveaways, { av: a.to.giveaways, bv: b.to.giveaways, better: 'low' })}
    ${cmpRow('Takeaways', a.to.takeaways, b.to.takeaways, { av: a.to.takeaways, bv: b.to.takeaways })}
    ${cmpRow('Points off turnovers', a.to.pointsOffTO, b.to.pointsOffTO, { av: a.to.pointsOffTO, bv: b.to.pointsOffTO })}</section>`;
  const pen = [me, opp].map(t => { const v = box(t.id, 'totalPenaltiesYards') || '0-0'; const [n, y] = v.split('-').map(Number); return { t, n, y }; });
  const penEx = pen.some(p => p.y >= 80 || p.n >= 10);
  const pens = penEx ? `<section class="card"><header class="card-h"><h3>Penalties</h3><span class="card-s">Unusually high</span></header>${cmpRow('Flags &amp; yards', `${pen[0].n}\u2013${pen[0].y}`, `${pen[1].n}\u2013${pen[1].y}`, { av: pen[0].y, bv: pen[1].y, better: 'low' })}</section>` : '';
  const ls = lineScore();
  return calloutsHtml() + ls + eff + ex + chances + to + pens;
}
function lineScore() {
  const { me, opp } = G.teams; const n = Math.max(4, me.linescores.length, opp.linescores.length);
  if (!me.linescores.length) return '';
  const row = t => `<tr class="${t.isMe ? 'me' : ''}"><th>${tlogo(t,20)}${esc(t.abbr)}</th>${Array.from({ length: n }, (_, i) => `<td>${t.linescores[i] ?? '\u2013'}</td>`).join('')}<td class="tot">${t.score}</td></tr>`;
  return `<section class="card ls"><table><thead><tr><th></th>${Array.from({ length: n }, (_, i) => `<td>${i < 4 ? i + 1 : 'OT'}</td>`).join('')}<td class="tot">T</td></tr></thead><tbody>${row(me)}${row(opp)}</tbody></table></section>`;
}

// ---- Players
export function playerLines(summary, teamId) {
  const tp = summary.boxscore?.players?.find(p => String(p.team.id) === String(teamId));
  const out = { passing: [], rushing: [], receiving: [], defense: [] };
  if (!tp) return out;
  tp.statistics.forEach(cat => {
    const key = { passing: 'passing', rushing: 'rushing', receiving: 'receiving', defensive: 'defense' }[cat.name]; if (!key) return;
    cat.athletes.forEach(a => {
      const st = {}; cat.labels.forEach((l, i) => st[l] = a.stats[i]);
      out[key].push({ id: a.athlete.id, name: a.athlete.displayName, short: a.athlete.shortName || a.athlete.displayName, jersey: a.athlete.jersey, img: a.athlete.headshot?.href, st });
    });
  });
  const num = v => parseFloat(String(v ?? '0').replace(/[^\d.-]/g, '')) || 0;
  out.passing.sort((x, y) => num(y.st.YDS) - num(x.st.YDS));
  out.rushing.sort((x, y) => num(y.st.YDS) - num(x.st.YDS));
  out.receiving.sort((x, y) => num(y.st.YDS) - num(x.st.YDS));
  out.defense.sort((x, y) => num(y.st.TOT) - num(x.st.TOT) || num(y.st.TFL) - num(x.st.TFL));
  return out;
}
function shot(p, team, size = 40) { return photo(p.img, team, size); }
function lineRow(p, cells, team) {
  return `<button class="pline" data-action="player" data-id="${p.id}" data-name="${esc(p.name)}">${shot(p, team, 40)}<span class="pl-n"><b>${esc(p.name)}</b><i>#${esc(p.jersey || '')}</i></span><span class="pl-s">${cells.map(([v, l]) => `<span><b>${esc(v ?? '\u2013')}</b><i>${l}</i></span>`).join('')}</span></button>`;
}
function linesCards(L, t) {
  const sec = (title, items, mk) => items.length ? `<section class="card pcard"><header class="card-h"><h3>${title}</h3></header>${items.map(mk).join('')}</section>` : '';
  return sec('Passing', L.passing.slice(0, 2), p => lineRow(p, [[p.st['C/ATT'], 'C/ATT'], [p.st.YDS, 'YDS'], [p.st.TD, 'TD'], [p.st.INT, 'INT'], [p.st.AVG, 'Y/A']], t))
    + sec('Rushing', L.rushing.slice(0, 3), p => lineRow(p, [[p.st.CAR, 'CAR'], [p.st.YDS, 'YDS'], [p.st.AVG, 'YPC'], [p.st.LONG, 'LNG']], t))
    + sec('Receiving', L.receiving.slice(0, 3), p => lineRow(p, [[p.st.REC, 'REC'], [p.st.YDS, 'YDS'], [p.st.LONG, 'LNG']], t))
    + sec('Defense', L.defense.slice(0, 3), p => lineRow(p, [[p.st.TOT, 'TKL'], [p.st.TFL, 'TFL'], [p.st.SACKS, 'SK']], t));
}
function playersPanel() {
  const { me, opp } = G.teams;
  const t = G.team === 'me' ? me : opp;
  const L = playerLines(G.summary, t.id);
  const body = linesCards(L, t);
  return `<div class="chips two"><button class="chip ${G.team === 'me' ? 'on' : ''}" data-action="team" data-t="me">${tlogo(me,18)}${esc(me.name)}</button><button class="chip ${G.team === 'opp' ? 'on' : ''}" data-action="team" data-t="opp">${tlogo(opp,18)}${esc(opp.name)}</button></div>`
    + (body || emptyInline('No player stats yet', 'Game lines appear after the first few snaps.'));
}

// ---- right rail (iPad) + WP block
export function wpBlock(idSuffix = 'r') {
  if (!G.wp.length) return emptyInline('Win probability', 'The chart draws itself as the game goes.');
  const { me, opp } = G.teams; const sw = G.model.swings;
  return `<div class="wp-read" data-wp-read><b>${esc(me.abbr)} ${pct(G.wpNow)}%</b><span>Touch the chart to scrub</span></div>
    <div class="wp-fig">${wpChartSVG(G.wp, { totalT: G.totalT, id: 'wp' + idSuffix })}</div>
    <div class="wp-leg"><span><i class="o"></i>${esc(me.abbr)} scoring</span><span><i class="p"></i>${esc(opp.abbr)} scoring</span></div>
    <h4 class="sub-h">Biggest swings</h4>
    <ol class="swings">${sw.map(x => `<li class="${x.delta > 0 ? 'up' : 'dn'}"><span class="sw-d">${x.delta > 0 ? '+' : '\u2212'}${Math.abs(Math.round(x.delta * 100))}<i>pts</i></span><span class="sw-t"><b>Q${x.period} ${esc(x.clock || '')} · ${pct(x.before)}% \u2192 ${pct(x.after)}%</b>${esc(brief(x.text, 100))}</span></li>`).join('')}</ol>`;
}
function railLeaders() {
  const { me, opp } = G.teams; const A = playerLines(G.summary, me.id), B = playerLines(G.summary, opp.id);
  const row = (title, a, b, f) => `<div class="ld"><h5>${title}</h5><div>${[a, b].map((p, i) => p ? `<button class="ld-p" data-action="player" data-id="${p.id}" data-name="${esc(p.name)}">${shot(p, i ? opp : me, 36)}<span><b>${esc(p.short)}</b><i>${f(p)}</i></span></button>` : '<span class="ld-p none">\u2014</span>').join('')}</div></div>`;
  return `<section class="card"><header class="card-h"><h3>Leaders</h3><span class="card-s">${esc(me.abbr)} · ${esc(opp.abbr)}</span></header>
    ${row('Passing', A.passing[0], B.passing[0], p => `${p.st['C/ATT']} · ${p.st.YDS} yds · ${p.st.TD} TD`)}
    ${row('Rushing', A.rushing[0], B.rushing[0], p => `${p.st.CAR} car · ${p.st.YDS} yds`)}
    ${row('Receiving', A.receiving[0], B.receiving[0], p => `${p.st.REC} rec · ${p.st.YDS} yds`)}
    ${row('Tackles', A.defense[0], B.defense[0], p => `${p.st.TOT} tkl · ${p.st.TFL} TFL`)}</section>`;
}
function rail() {
  return `<aside class="gm-rail"><section class="card"><header class="card-h"><h3>Win probability</h3></header>${wpBlock('r')}</section>${calloutsHtml()}${railLeaders()}</aside>`;
}

function panel() {
  return { plays: playsPanel, drives: drivesPanel, box: boxPanel, roster: playersPanel }[G.tab]();
}
function render(app) {
  const { me, opp } = G.teams;
  const root = app.mount;
  const prevTab = root.dataset.tab;
  root.dataset.tab = G.tab;
  const anim = G.firstRender || prevTab !== G.tab ? 'enter' : '';
  const venue = G.summary.gameInfo?.venue?.fullName || G.event?.venue || '';
  const title = `<b>${esc(G.summary.header.competitions[0].competitors.find(c => c.homeAway === 'away').team.location)} at ${esc(G.summary.header.competitions[0].competitors.find(c => c.homeAway === 'home').team.location)}</b>${venue ? ` \u00b7 ${esc(venue)}` : ''}`;
  root.innerHTML = `<div class="gm" style="--opp-c:${G.oppColor}">
    ${app.nav({ back: '#/', title })}
    <div class="gm-head">${scorebug()}</div>
    <div class="gm-grid"><div class="gm-main"><div class="gm-fld">${fieldCard()}${wpBar()}${G.line ? `<div class="mkt">${lineChip(G.line)}</div>` : ''}</div>${lastPlayCard()}${tabsHtml()}<div class="panel ${anim}" id="panel">${panel()}</div></div>${rail()}</div></div>`;
  bindWP(root);
}
function renderPanelOnly(app) {
  const p = document.getElementById('panel');
  if (!p) return render(app);
  document.querySelectorAll('.seg button').forEach(b => { const on = b.dataset.tab === G.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  p.className = 'panel enter'; p.innerHTML = panel();
  app.mount.dataset.tab = G.tab;
}

// ---- WP chart scrubbing
export function bindWP(root) {
  root.querySelectorAll('.wpchart').forEach(svg => {
    const wrap = svg.closest('.wp-fig')?.parentElement || root;
    const read = wrap.querySelector('[data-wp-read]');
    const cur = svg.querySelector('.wp-cursor');
    const move = e => {
      const r = svg.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * 360;
      const t = Math.max(0, Math.min(1, (x - 30) / 320)) * G.totalT;
      let best = G.wp[0]; for (const p of G.wp) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
      const px = 30 + (best.t / G.totalT) * 320, py = 12 + (1 - best.wp) * 134;
      cur.style.display = ''; cur.querySelector('line').setAttribute('x1', px); cur.querySelector('line').setAttribute('x2', px); cur.querySelector('circle').setAttribute('cx', px); cur.querySelector('circle').setAttribute('cy', py);
      if (read) read.innerHTML = `<b>${esc(G.teams.me.abbr)} ${pct(best.wp)}%</b><span>${best.period ? 'Q' + best.period + ' ' + esc(best.clock || '') + ' \u2014 ' : ''}${esc((best.text || '').slice(0, 90))}</span>`;
    };
    svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move);
    svg.addEventListener('pointerleave', () => { cur.style.display = 'none'; });
  });
}

// ------------------------------------------------------------------ score-change feel
function scoreChange(app, prev) {
  const { me, opp } = G.teams;
  ['me', 'opp'].forEach(side => {
    const t = G.teams[side]; if (t.score === prev[side]) return;
    const el = document.querySelector(`.score[data-side="${side}"]`); if (!el) return;
    const d = t.score - prev[side];
    el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick');
    if (side === 'me') {
      try { navigator.vibrate?.(d >= 6 ? [60, 40, 90] : 40); } catch { /* unsupported */ }
      if (d >= 6) showBanner();
    }
  });
}
export function showBanner() {
  const b = document.getElementById('td-banner'); if (!b) return;
  b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
  setTimeout(() => b.classList.remove('go'), 1450);
}

// ------------------------------------------------------------------ actions
export function onAction(action, el, app) {
  if (!G) return false;
  switch (action) {
    case 'tab': G.tab = el.dataset.tab; renderPanelOnly(app); window.scrollTo({ top: Math.min(window.scrollY, document.querySelector('.seg-wrap')?.offsetTop - 60 || 0) }); return true;
    case 'drive': { const id = el.dataset.id; if (G.open.has(id)) { G.open.delete(id); if (G.focus === id) G.focus = null; } else { G.open.add(id); G.focus = id; } el.closest('.dcard').classList.toggle('open', G.open.has(id)); el.setAttribute('aria-expanded', G.open.has(id)); updateField(); return true; }
    case 'filter': G.filter = el.dataset.f; renderPanelOnly(app); return true;
    case 'team': G.team = el.dataset.t; renderPanelOnly(app); return true;
    case 'wp-open': app.openSheet(`<header class="sheet-h"><h3>Win probability</h3></header><div class="sheet-b">${wpBlock('s')}</div>`, { cls: 'wps' }); bindWP(document.getElementById('sheet-root')); return true;
    case 'retry': loadGame(G.id, app); return true;
  }
  return false;
}
export const currentGame = () => G;
export const todayStatsFor = (playerId) => {
  if (!G?.summary) return null;
  const out = []; const teams = [G.teams.me.id, G.teams.opp.id];
  for (const tid of teams) {
    const L = playerLines(G.summary, tid);
    const lines = [];
    const f = (arr, fn) => arr.filter(p => p.id === String(playerId)).forEach(p => lines.push(fn(p)));
    f(L.passing, p => `Passing ${p.st['C/ATT']} · ${p.st.YDS} yds · ${p.st.TD} TD · ${p.st.INT} INT`);
    f(L.rushing, p => `Rushing ${p.st.CAR} car · ${p.st.YDS} yds · ${p.st.TD} TD`);
    f(L.receiving, p => `Receiving ${p.st.REC} rec · ${p.st.YDS} yds · ${p.st.TD} TD`);
    f(L.defense, p => `Defense ${p.st.TOT} tkl · ${p.st.TFL} TFL · ${p.st.SACKS} sacks`);
    if (lines.length) return { lines, game: `${G.teams.me.abbr} ${G.teams.me.score}\u2013${G.teams.opp.score} ${G.teams.opp.abbr}`, live: G.live };
  }
  return null;
};

// ------------------------------------------------------------------ shared bits
export function skeleton() {
  return `<div class="gm sk-wrap"><div class="gm-head"><div class="sk sk-sb"></div><div class="sk sk-field"></div><div class="sk sk-bar"></div></div>
    <div class="sk sk-seg"></div><div class="sk sk-row"></div><div class="sk sk-row"></div><div class="sk sk-row"></div></div>`;
}
export function emptyState(title, text, cta, action) {
  return `<div class="empty"><div class="empty-art">${football()}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>${cta ? `<button class="btn" data-action="${action}">${esc(cta)}</button>` : ''}</div>`;
}
export function emptyInline(title, text) {
  return `<div class="empty inline"><div class="empty-art sm">${football()}</div><h4>${esc(title)}</h4><p>${esc(text)}</p></div>`;
}
