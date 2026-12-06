// Pure game-stat calculations (no DOM). Works in browser and Node.
// Spec (Statistician): success rate, explosive plays, points per trip inside opp 40,
// 3rd-down made/att + avg distance, turnovers/points off TO, WP swing plays, auto callouts.

export const MIN_RATE_SAMPLE = 8;          // below this, show made/attempts not %
export const EXPLOSIVE_RUSH = 12;
export const EXPLOSIVE_PASS = 20;

const PASS_TYPES = new Set(['Pass Reception', 'Pass Incompletion', 'Passing Touchdown', 'Interception', 'Pass Interception Return', 'Sack', 'Interception Return Touchdown', 'Pass Interception Return Touchdown']);

export function flattenPlays(summary) {
  const drives = [...(summary?.drives?.previous || []), ...(summary?.drives?.current ? [summary.drives.current] : [])];
  const out = [];
  drives.forEach((d, di) => {
    const dTeam = d.team?.id;
    (d.plays || []).forEach(p => out.push({ ...p, _drive: di, _driveId: d.id, _offense: offenseOf(p) || dTeam }));
  });
  return { drives, plays: out };
}
function offenseOf(p) { return (p.teamParticipants || []).find(t => t.type === 'offense')?.id; }

// Build Auburn-perspective WP map: playId -> WP (0..1) for `teamId`
export function wpSeries(summary, teamId) {
  const comp = summary?.header?.competitions?.[0];
  const home = comp?.competitors?.find(c => c.homeAway === 'home');
  const teamIsHome = home && String(home.team?.id || home.id) === String(teamId);
  return (summary?.winprobability || []).map(w => ({ playId: w.playId, wp: teamIsHome ? w.homeWinPercentage : 1 - w.homeWinPercentage - (w.tiePercentage || 0) }));
}

function classify(p) {
  const t = p.type?.text || '';
  const txt = p.text || '';
  if (p.isPenalty || t === 'Penalty' || /NO PLAY/i.test(txt)) return 'penalty';
  if (/kneel/i.test(txt) || /spike/i.test(txt) && !/pass complete/i.test(txt)) return 'kneel';
  if (/two[- ]point|2[- ]pt|conversion/i.test(txt) && !p.start?.down) return 'twopt';
  if (!p.start?.down || p.start.down < 1) return 'other';
  if (PASS_TYPES.has(t)) return 'pass';
  if (t === 'Rush' || t === 'Rushing Touchdown') return 'rush';
  if (/^Fumble/.test(t)) return /\bpass\b|sacked/i.test(txt) ? 'pass' : 'rush';
  return 'other';
}
const isTurnoverPlay = p => /^(Interception|Pass Interception)/.test(p.type?.text || '') || /Fumble Recovery \(Opponent\)/.test(p.type?.text || '');

function yardsOf(p, cat) {
  const t = p.type?.text || '';
  if (isTurnoverPlay(p) && !/Sack/.test(t)) {
    if (/Interception/.test(t)) return 0;
    const m = (p.text || '').match(/for (?:a )?(?:(no) gain|(?:(loss) of )?(-?\d+) yards?)/i);
    if (m) return m[1] ? 0 : (m[2] ? -1 : 1) * Math.abs(+m[3]);
  }
  return p.statYardage ?? 0;
}

export function needRatio(down) { return down === 1 ? 0.5 : down === 2 ? 0.7 : 1; }

// Each scrimmage play -> {team, cat, down, dist, yards, success, explosive, turnover, td, garbage, ytg, ...}
export function analyzePlays(summary, opts = {}) {
  const { drives, plays } = flattenPlays(summary);
  const wp = wpSeries(summary, opts.teamId ?? '2');
  const wpIdx = new Map(wp.map((w, i) => [w.playId, i]));
  const rows = [];
  plays.forEach(p => {
    const cat = classify(p);
    if (cat !== 'rush' && cat !== 'pass') return;
    const down = p.start.down, dist = p.start.distance;
    const yards = yardsOf(p, cat);
    const turnover = isTurnoverPlay(p);
    const scoringByOffense = !!p.scoringPlay && /Touchdown/.test(p.type?.text || '') && !/Interception|Fumble/.test(p.type?.text || '');
    const firstDown = /1ST DOWN/i.test(p.text || '') || scoringByOffense;
    const success = !turnover && (scoringByOffense || yards >= dist * needRatio(down));
    const complete = cat === 'pass' && (p.type?.text === 'Pass Reception' || p.type?.text === 'Passing Touchdown');
    const explosive = !turnover && ((cat === 'rush' && yards >= EXPLOSIVE_RUSH) || (cat === 'pass' && complete && yards >= EXPLOSIVE_PASS));
    // garbage time: Q4 & WP (state before the play) over 95% or under 5%
    let garbage = false;
    const i = wpIdx.get(p.id);
    if (p.period?.number === 4 && i !== undefined) {
      const before = wp[Math.max(0, i - 1)].wp;
      garbage = before > 0.95 || before < 0.05;
    }
    rows.push({ id: p.id, drive: p._drive, team: String(p._offense), cat, down, dist, yards, success, explosive, turnover, td: scoringByOffense,
      firstDown, garbage, ytg: p.start.yardsToEndzone, period: p.period?.number, clock: p.clock?.displayValue, text: p.text });
  });
  return { rows, drives, plays };
}

export function rate(made, n) { return { made, n, pct: n ? made / n : null, showPct: n >= MIN_RATE_SAMPLE }; }

export function teamEfficiency(rows, teamId, { includeGarbage = false } = {}) {
  const mine = rows.filter(r => r.team === String(teamId));
  const used = includeGarbage ? mine : mine.filter(r => !r.garbage);
  const part = (f) => {
    const s = used.filter(f);
    const yds = s.reduce((a, r) => a + r.yards, 0);
    return { n: s.length, yards: yds, ypp: s.length ? yds / s.length : null, success: rate(s.filter(r => r.success).length, s.length) };
  };
  const early = used.filter(r => r.down <= 2);
  return {
    all: part(() => true), rush: part(r => r.cat === 'rush'), pass: part(r => r.cat === 'pass'),
    early: { n: early.length, success: rate(early.filter(r => r.success).length, early.length) },
    garbageExcluded: mine.length - used.length,
    explosive: mine.filter(r => r.explosive),
  };
}

function scoreDeltas(plays, homeId, awayId) {
  // per play: points scored by each team on that play (using running scores)
  let h = 0, a = 0; const out = new Map();
  plays.forEach(p => {
    const nh = p.homeScore ?? h, na = p.awayScore ?? a;
    out.set(p.id, { home: nh - h, away: na - a });
    h = nh; a = na;
  });
  return out;
}

export function driveSummaries(summary, teamId) {
  const comp = summary?.header?.competitions?.[0];
  const home = comp?.competitors?.find(c => c.homeAway === 'home');
  const away = comp?.competitors?.find(c => c.homeAway === 'away');
  const homeId = String(home?.team?.id ?? home?.id), awayId = String(away?.team?.id ?? away?.id);
  const { drives, plays } = flattenPlays(summary);
  const deltas = scoreDeltas(plays, homeId, awayId);
  const list = drives.map((d, i) => {
    const dp = plays.filter(p => p._drive === i);
    const off = String(d.team?.id);
    const pts = { [homeId]: 0, [awayId]: 0 };
    dp.forEach(p => { const dl = deltas.get(p.id); pts[homeId] += dl.home; pts[awayId] += dl.away; });
    const scrim = dp.filter(p => ['rush', 'pass'].includes(classify(p)));
    const ytgStart = d.start?.yardLine;
    // a "trip" = a drive with a scrimmage play (or FG try) run from inside the opponent's 40 (timeouts/kickoffs/penalties carry bogus spots and are ignored)
    const tripPlays = dp.filter(p => p.start?.yardsToEndzone != null && p.start.yardsToEndzone <= 40 &&
      (['rush', 'pass'].includes(classify(p)) || /^Field Goal/.test(p.type?.text || '')));
    // ...or any drive that scored (a long TD run from outside the 40 still crossed it)
    const trip = tripPlays.length > 0 || pts[off] > 0;
    // drive.start.yardLine is an absolute field coordinate measured from the HOME goal line
    const ownYard = d.start?.yardLine == null ? null : (off === homeId ? d.start.yardLine : 100 - d.start.yardLine);
    const res = d.shortDisplayResult || d.result || '';
    return {
      i, id: d.id, team: off, desc: d.description, plays: d.offensivePlays ?? scrim.length, yards: d.yards, time: d.timeElapsed?.displayValue,
      startText: d.start?.text, startYard: ownYard, endYard: d.end?.yardLine, endText: d.end?.text, period: d.start?.period?.number, clock: d.start?.clock?.displayValue,
      result: d.displayResult || d.result, short: res, isScore: !!d.isScore,
      ptsOff: pts[off], ptsDef: pts[off === homeId ? awayId : homeId], trip,
      turnover: /^(INT|FUMBLE|FUM)/i.test(res) || /interception|fumble/i.test(d.displayResult || '') && !/TD/.test(res),
    };
  });
  // points off turnovers: points the other team scored on the next drive + defensive TD on the turnover drive
  list.forEach((d, i) => { d.ptsOffTO = 0; });
  list.forEach((d, i) => {
    if (d.turnover) {
      const other = d.team === homeId ? awayId : homeId;
      d.defPointsOnTO = d.ptsDef;                       // e.g. pick-six
      const nx = list[i + 1];
      if (nx && nx.team === other) d.nextPts = nx.ptsOff; else d.nextPts = 0;
    }
  });
  return { list, homeId, awayId };
}

export function pointsPerTrip(driveList, teamId) {
  const t = String(teamId);
  const trips = driveList.filter(d => d.team === t && d.trip);
  const pts = trips.reduce((a, d) => a + d.ptsOff, 0);
  return { trips: trips.length, points: pts, ppt: trips.length ? pts / trips.length : null, tds: trips.filter(d => d.ptsOff >= 6).length };
}

export function pointsOffTurnovers(driveList, teamId) {
  const t = String(teamId);
  let pts = 0, takeaways = 0, giveaways = 0;
  driveList.forEach(d => {
    if (!d.turnover) return;
    if (d.team === t) giveaways++; else { takeaways++; pts += (d.defPointsOnTO || 0) + (d.nextPts || 0); }
  });
  return { takeaways, giveaways, margin: takeaways - giveaways, pointsOffTO: pts };
}

export function startingField(driveList, teamId) {
  const ds = driveList.filter(d => d.team === String(teamId) && d.startYard != null && d.plays > 0);
  if (!ds.length) return { n: 0, avg: null };
  const own = ds.map(d => d.startYard);   // yards from own goal line
  const avg = own.reduce((a, b) => a + b, 0) / own.length;
  return { n: ds.length, avg };
}

export function thirdDowns(rows, teamId) {
  const r = rows.filter(x => x.team === String(teamId) && x.down === 3);
  const made = r.filter(x => x.yards >= x.dist || x.firstDown).length;
  return { made, att: r.length, avgToGo: r.length ? r.reduce((a, x) => a + x.dist, 0) / r.length : null };
}

export function swingPlays(summary, teamId, n = 3) {
  const wp = wpSeries(summary, teamId);
  const { plays } = flattenPlays(summary);
  const byId = new Map(plays.map(p => [p.id, p]));
  const sp = new Map((summary.scoringPlays || []).map(p => [p.id, p]));
  const out = [];
  for (let i = 1; i < wp.length; i++) {
    const d = wp[i].wp - wp[i - 1].wp;
    const p = byId.get(wp[i].playId);
    if (!p) continue;
    out.push({ playId: wp[i].playId, delta: d, before: wp[i - 1].wp, after: wp[i].wp, text: cleanPlayText(p.text), period: p.period?.number, clock: p.clock?.displayValue, scoring: !!p.scoringPlay });
  }
  return out.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, n);
}

export function cleanPlayText(t = '') {
  return t.replace(/^\(\d+:\d+\)\s*/, '').replace(/\s*,?\s*clock \d+:\d+.*$/i, '')
    .replace(/^(No Huddle[- ]?)?(Shotgun|Pistol|Wildcat|Direct Snap)?\s*/i, '')
    .replace(/#\d+\s+/g, '').replace(/\b(1ST|2ND|3RD|4TH) DOWN\b/g, m => m[0] + m.slice(1, 3).toLowerCase() + ' down')
    .replace(/\s+gain to the /i, ' to the ').replace(/\s+/g, ' ').trim();
}

// One-line version of a play description (drops replay-review commentary), max n chars
export function brief(t = '', n = 96) {
  let x = cleanPlayText(t).split(/\.\s+(?:The previous play|CALL|Original Play)|\s+-\s+"|\s*\(Original Play/i)[0].trim();
  if (x.length > n) x = x.slice(0, n - 1).replace(/\s+\S*$/, '') + '\u2026';
  return x;
}

// Team stat helpers from boxscore
export function boxStat(summary, teamId, name) {
  const t = summary?.boxscore?.teams?.find(x => String(x.team?.id) === String(teamId));
  return t?.statistics?.find(s => s.name === name)?.displayValue;
}

// Rules-based callouts: max 3
export function callouts(model) {
  const { me, opp, meName, oppName } = model;
  const out = [];
  const pc = v => Math.round(v * 100);
  const e1 = me.eff.early.success, e2 = opp.eff.early.success;
  if (e1.showPct && e2.showPct) {
    const gap = e1.pct - e2.pct;
    if (Math.abs(gap) >= 0.08) {
      const lead = gap > 0 ? meName : oppName;
      out.push({ score: Math.abs(gap) * 10, tone: gap > 0 ? 'good' : 'bad', title: 'Early downs',
        text: `${lead} is winning on early downs: ${pc(Math.max(e1.pct, e2.pct))}% success vs ${pc(Math.min(e1.pct, e2.pct))}%` });
    }
  }
  const x1 = me.eff.explosive.length, x2 = opp.eff.explosive.length;
  if (Math.abs(x1 - x2) >= 2) {
    const lead = x1 > x2 ? meName : oppName;
    out.push({ score: Math.abs(x1 - x2) * 0.9, tone: x1 > x2 ? 'good' : 'bad', title: 'Explosive plays',
      text: `${lead} has the big-play edge: ${Math.max(x1, x2)} explosive plays to ${Math.min(x1, x2)}` });
  }
  const m = me.to.margin;
  if (m !== 0) {
    out.push({ score: Math.abs(m) * 1.4, tone: m > 0 ? 'good' : 'bad', title: 'Turnovers',
      text: `${m > 0 ? meName : oppName} ${m > 0 ? 'is' : 'is'} +${Math.abs(m)} in turnover margin${(m > 0 ? me : opp).to.pointsOffTO ? `, with ${(m > 0 ? me : opp).to.pointsOffTO} points off turnovers` : ''}` });
  }
  if (me.field.avg != null && opp.field.avg != null && Math.abs(me.field.avg - opp.field.avg) >= 5) {
    const better = me.field.avg > opp.field.avg;
    out.push({ score: Math.abs(me.field.avg - opp.field.avg) / 4, tone: better ? 'good' : 'bad', title: 'Field position',
      text: `${better ? meName : oppName} is starting drives at the ${Math.round((better ? me : opp).field.avg)} on average, vs the ${Math.round((better ? opp : me).field.avg)}` });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 3);
}

export function buildModel(summary, teamId = '2') {
  const comp = summary?.header?.competitors ? summary.header : summary?.header?.competitions?.[0];
  const comps = summary?.header?.competitions?.[0]?.competitors || [];
  const meC = comps.find(c => String(c.team?.id ?? c.id) === String(teamId));
  const opC = comps.find(c => String(c.team?.id ?? c.id) !== String(teamId));
  const oppId = String(opC?.team?.id ?? opC?.id);
  const { rows, drives } = analyzePlays(summary, { teamId });
  const ds = driveSummaries(summary, teamId);
  const mk = id => ({
    id, eff: teamEfficiency(rows, id), ppt: pointsPerTrip(ds.list, id), field: startingField(ds.list, id),
    third: thirdDowns(rows, id), to: pointsOffTurnovers(ds.list, id),
  });
  const me = mk(String(teamId)), opp = mk(oppId);
  const meName = meC?.team?.shortDisplayName || meC?.team?.location || 'Auburn';
  const oppName = opC?.team?.shortDisplayName || opC?.team?.location || 'Opponent';
  const model = { me, opp, meName, oppName, oppId, rows, drives: ds.list, swings: swingPlays(summary, teamId) };
  model.callouts = callouts(model);
  return model;
}
