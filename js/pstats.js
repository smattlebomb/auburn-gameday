// Season stat model for the Roster > Stats tab and the player card. Pure functions: no DOM, no fetch (unit-tested in tests/pstats.test.mjs).
// Feed: ESPN core v2  /seasons/{y}/types/2/athletes/{id}/statistics/0   (per player, regular season)
//       ESPN site v2  /teams/{id}/statistics                             (team + opponents, regular season)

// categories (and the keys we keep) from the athlete feed; everything else is dropped before caching
const KEEP = {
  general: ['gamesPlayed', 'fumblesForced', 'fumblesRecovered'],
  passing: ['completions', 'passingAttempts', 'completionPct', 'passingYards', 'passingTouchdowns', 'interceptions', 'yardsPerPassAttempt', 'longPassing', 'QBRating', 'passingYardsPerGame', 'sacks'],
  rushing: ['rushingAttempts', 'rushingYards', 'yardsPerRushAttempt', 'rushingTouchdowns', 'longRushing', 'rushingYardsPerGame'],
  receiving: ['receptions', 'receivingTargets', 'receivingYards', 'yardsPerReception', 'receivingTouchdowns', 'longReception', 'receivingYardsPerGame'],
  defensive: ['totalTackles', 'soloTackles', 'stuffs', 'sacks', 'passesDefended'],   // stuffs (STF) is ESPN's tackles-for-loss total; tacklesForLoss is 0 for many defenders
  defensiveInterceptions: ['interceptions'],
  kicking: ['fieldGoalsMade', 'fieldGoalAttempts', 'fieldGoalPct', 'longFieldGoalMade', 'extraPointsMade', 'extraPointAttempts', 'totalKickingPoints'],
  punting: ['punts', 'grossAvgPuntYards', 'netAvgPuntYards', 'puntsInside20', 'longPunt'],
  returning: ['kickReturns', 'kickReturnYards', 'yardsPerKickReturn', 'puntReturns', 'puntReturnYards', 'yardsPerPuntReturn', 'kickReturnTouchdowns', 'puntReturnTouchdowns', 'longKickReturn', 'longPuntReturn'],
};
// -> { gp, c: { category: { key: number } } } or null when the feed has no stats for the player
export function reduceAthlete(raw) {
  const cats = raw?.splits?.categories; if (!Array.isArray(cats) || !cats.length) return null;
  const c = {};
  for (const cat of cats) {
    const keep = KEEP[cat.name]; if (!keep) continue;
    const o = {}; for (const s of cat.stats || []) if (keep.includes(s.name) && typeof s.value === 'number') o[s.name] = s.value;
    if (Object.keys(o).length) c[cat.name] = o;
  }
  return { gp: c.general?.gamesPlayed ?? null, c };
}

const v = (a, cat, key) => a?.c?.[cat]?.[key];
// column spec: h = header, src = [category, key], src2 = denominator for "made-att" columns, d = decimals, lowerBetter, nolead = skip leader mark
export const CATS = [
  { k: 'passing', label: 'Passing', primary: 'YDS', pos: ['QB', 'ATH'], cols: [
    { h: 'CMP', src: ['passing', 'completions'] }, { h: 'ATT', src: ['passing', 'passingAttempts'] }, { h: 'PCT', src: ['passing', 'completionPct'], d: 1 },
    { h: 'YDS', src: ['passing', 'passingYards'] }, { h: 'TD', src: ['passing', 'passingTouchdowns'] }, { h: 'INT', src: ['passing', 'interceptions'], nolead: true },
    { h: 'Y/A', src: ['passing', 'yardsPerPassAttempt'], d: 1 }, { h: 'LNG', src: ['passing', 'longPassing'] }, { h: 'RTG', src: ['passing', 'QBRating'], d: 1 }] },
  { k: 'rushing', label: 'Rushing', primary: 'YDS', pos: ['QB', 'RB', 'FB', 'WR', 'TE', 'ATH'], cols: [
    { h: 'CAR', src: ['rushing', 'rushingAttempts'] }, { h: 'YDS', src: ['rushing', 'rushingYards'] }, { h: 'AVG', src: ['rushing', 'yardsPerRushAttempt'], d: 1 },
    { h: 'TD', src: ['rushing', 'rushingTouchdowns'] }, { h: 'LNG', src: ['rushing', 'longRushing'] }, { h: 'Y/G', src: ['rushing', 'rushingYardsPerGame'], d: 1 }] },
  { k: 'receiving', label: 'Receiving', primary: 'YDS', pos: ['WR', 'TE', 'RB', 'FB', 'ATH'], cols: [
    { h: 'REC', src: ['receiving', 'receptions'] }, { h: 'YDS', src: ['receiving', 'receivingYards'] }, { h: 'AVG', src: ['receiving', 'yardsPerReception'], d: 1 },
    { h: 'TD', src: ['receiving', 'receivingTouchdowns'] }, { h: 'LNG', src: ['receiving', 'longReception'] }, { h: 'Y/G', src: ['receiving', 'receivingYardsPerGame'], d: 1 }] },
  { k: 'defense', label: 'Defense', primary: 'TKL', pos: ['DL', 'DE', 'DT', 'EDGE', 'NT', 'LB', 'ILB', 'OLB', 'DB', 'CB', 'S', 'FS', 'SS', 'ATH'], cols: [
    { h: 'TKL', src: ['defensive', 'totalTackles'] }, { h: 'SOLO', src: ['defensive', 'soloTackles'] }, { h: 'TFL', src: ['defensive', 'stuffs'], d: 1 },
    { h: 'SACK', src: ['defensive', 'sacks'], d: 1 }, { h: 'INT', src: ['defensiveInterceptions', 'interceptions'] }, { h: 'PD', src: ['defensive', 'passesDefended'] },
    { h: 'FF', src: ['general', 'fumblesForced'] }, { h: 'FR', src: ['general', 'fumblesRecovered'] }] },
  { k: 'kicking', label: 'Kicking', primary: 'FGM-A', pos: ['PK', 'K', 'P'], cols: [
    { h: 'FGM-A', src: ['kicking', 'fieldGoalsMade'], src2: ['kicking', 'fieldGoalAttempts'] }, { h: 'PCT', src: ['kicking', 'fieldGoalPct'], d: 1 }, { h: 'LNG', src: ['kicking', 'longFieldGoalMade'] },
    { h: 'XPM-A', src: ['kicking', 'extraPointsMade'], src2: ['kicking', 'extraPointAttempts'] }, { h: 'PTS', src: ['kicking', 'totalKickingPoints'] }] },
  { k: 'punting', label: 'Punting', primary: 'AVG', pos: ['P', 'PK', 'K'], cols: [
    { h: 'PUNTS', src: ['punting', 'punts'] }, { h: 'AVG', src: ['punting', 'grossAvgPuntYards'], d: 1 }, { h: 'NET', src: ['punting', 'netAvgPuntYards'], d: 1 },
    { h: 'IN20', src: ['punting', 'puntsInside20'] }, { h: 'LNG', src: ['punting', 'longPunt'] }] },
  { k: 'returns', label: 'Returns', primary: 'YDS', pos: ['WR', 'RB', 'FB', 'TE', 'DB', 'CB', 'S', 'FS', 'SS', 'ATH', 'KR', 'PR'], cols: [
    { h: 'KR', src: ['returning', 'kickReturns'] }, { h: 'KR YDS', src: ['returning', 'kickReturnYards'] }, { h: 'KR AVG', src: ['returning', 'yardsPerKickReturn'], d: 1 },
    { h: 'PR', src: ['returning', 'puntReturns'] }, { h: 'PR YDS', src: ['returning', 'puntReturnYards'] }, { h: 'PR AVG', src: ['returning', 'yardsPerPuntReturn'], d: 1 },
    { h: 'TD', sum: [['returning', 'kickReturnTouchdowns'], ['returning', 'puntReturnTouchdowns']] }] },
];
// primary (sort/qualify) column per category: Returns sorts on total return yards
const retYds = a => (v(a, 'returning', 'kickReturnYards') || 0) + (v(a, 'returning', 'puntReturnYards') || 0);

export const cat = k => CATS.find(c => c.k === k);
export function colValue(a, col) {
  if (col.sum) { const vals = col.sum.map(([c, k]) => v(a, c, k)); return vals.every(x => x == null) ? null : vals.reduce((s, x) => s + (x || 0), 0); }
  const x = v(a, col.src[0], col.src[1]); return x == null ? null : x;
}
export function primaryValue(a, catKey) {
  const c = cat(catKey);
  if (catKey === 'returns') return retYds(a);
  if (catKey === 'kicking') return (v(a, 'kicking', 'fieldGoalAttempts') || 0) + (v(a, 'kicking', 'extraPointAttempts') || 0);   // a kicker qualifies on FG + XP attempts
  if (catKey === 'punting') return v(a, 'punting', 'punts') || 0;
  const col = c.cols.find(x => x.h === c.primary); return colValue(a, col) || 0;
}
export const SORT_DEFAULT = { passing: 'YDS', rushing: 'YDS', receiving: 'YDS', defense: 'TKL', kicking: 'FGM-A', punting: 'AVG', returns: '*' };

export const fmtNum = (n, d = 0) => n == null || Number.isNaN(n) ? '\u2013' : n === 0 ? '0' : Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export function cellText(a, col) {
  if (col.src2) { const m = v(a, col.src[0], col.src[1]), t = v(a, col.src2[0], col.src2[1]); return m == null || t == null ? '\u2013' : `${fmtNum(m)}-${fmtNum(t)}`; }
  return fmtNum(colValue(a, col), col.d || 0);
}
// rows for one category: [{ id, a, vals:[{t,n}] , primary }] sorted; hideZero drops players with 0 in the primary stat
export function buildRows(entries, catKey, { sortKey, dir = 'desc', showAll = false } = {}) {
  const c = cat(catKey); sortKey = sortKey || SORT_DEFAULT[catKey];
  let rows = entries.filter(e => e.a && hasCat(e.a, catKey)).map(e => ({ ...e, prim: primaryValue(e.a, catKey), vals: c.cols.map(col => ({ t: cellText(e.a, col), n: colValue(e.a, col) })) }));
  const total = rows.length;
  if (!showAll) rows = rows.filter(r => r.prim > 0);
  const idx = sortKey === '*' ? -1 : c.cols.findIndex(x => x.h === sortKey);
  const sgn = dir === 'asc' ? 1 : -1;
  rows.sort((x, y) => {
    const a = idx < 0 ? x.prim : x.vals[idx]?.n, b = idx < 0 ? y.prim : y.vals[idx]?.n;
    if (a == null && b == null) return (y.prim - x.prim);
    if (a == null) return 1; if (b == null) return -1;
    return (a - b) * sgn || (y.prim - x.prim) || String(x.name || '').localeCompare(String(y.name || ''));
  });
  const leaders = c.cols.map((col, i) => { if (col.nolead) return null; const nums = rows.map(r => r.vals[i].n).filter(n => n != null && n > 0); return nums.length ? Math.max(...nums) : null; });
  return { rows, hidden: total - rows.length, total, leaders };
}
const CAT_KEYS = { passing: ['passing'], rushing: ['rushing'], receiving: ['receiving'], defense: ['defensive'], kicking: ['kicking'], punting: ['punting'], returns: ['returning'] };
export const hasCat = (a, catKey) => (CAT_KEYS[catKey] || []).some(k => a?.c?.[k]);

// ----- player card: which categories matter for this player (primary first), each as a strip of key tiles
export const TILES = {
  passing: [['YDS', 'passing', 'passingYards'], ['TD', 'passing', 'passingTouchdowns'], ['INT', 'passing', 'interceptions'], ['RTG', 'passing', 'QBRating', 1]],
  rushing: [['CAR', 'rushing', 'rushingAttempts'], ['YDS', 'rushing', 'rushingYards'], ['AVG', 'rushing', 'yardsPerRushAttempt', 1], ['TD', 'rushing', 'rushingTouchdowns']],
  receiving: [['REC', 'receiving', 'receptions'], ['YDS', 'receiving', 'receivingYards'], ['TD', 'receiving', 'receivingTouchdowns'], ['LNG', 'receiving', 'longReception']],
  defense: [['TKL', 'defensive', 'totalTackles'], ['TFL', 'defensive', 'stuffs', 1], ['SACK', 'defensive', 'sacks', 1], ['INT', 'defensiveInterceptions', 'interceptions']],
  kicking: [['FGM-A', 'kicking', 'fieldGoalsMade', 0, ['kicking', 'fieldGoalAttempts']], ['PCT', 'kicking', 'fieldGoalPct', 1], ['LNG', 'kicking', 'longFieldGoalMade']],
  punting: [['PUNTS', 'punting', 'punts'], ['AVG', 'punting', 'grossAvgPuntYards', 1], ['IN20', 'punting', 'puntsInside20'], ['LNG', 'punting', 'longPunt']],
  returns: [['KR', 'returning', 'kickReturns'], ['KR AVG', 'returning', 'yardsPerKickReturn', 1], ['PR', 'returning', 'puntReturns'], ['PR AVG', 'returning', 'yardsPerPuntReturn', 1]],
};
const POS_CATS = { QB: ['passing', 'rushing'], RB: ['rushing', 'receiving', 'returns'], FB: ['rushing', 'receiving'], WR: ['receiving', 'rushing', 'returns'], TE: ['receiving', 'rushing'], PK: ['kicking', 'punting'], K: ['kicking'], P: ['punting', 'kicking'] };
const DEF_POS = ['DL', 'DE', 'DT', 'EDGE', 'NT', 'LB', 'ILB', 'OLB', 'DB', 'CB', 'S', 'FS', 'SS'];
export function cardCategories(a, pos) {
  if (!a) return [];
  const order = POS_CATS[pos] || (DEF_POS.includes(pos) ? ['defense', 'returns'] : []);
  const rest = CATS.map(c => c.k).filter(k => !order.includes(k));
  return [...order, ...rest].filter(k => hasCat(a, k) && (primaryValue(a, k) > 0)).slice(0, 3);
}
export function tileValues(a, catKey) {
  return (TILES[catKey] || []).map(([h, c, k, d, den]) => ({ h, t: den ? `${fmtNum(v(a, c, k))}-${fmtNum(v(a, den[0], den[1]))}` : fmtNum(v(a, c, k), d || 0) }));
}

// ----- candidate roster players to look up per category (keeps requests lazy)
export const candidates = (roster, catKey) => { const c = cat(catKey); return roster.filter(p => c.pos.includes(p.pos)); };

// ----- team stats (site v2 teams/{id}/statistics -> results.stats = team, results.opponent = opponents' offense vs this team)
const mapOf = list => { const m = {}; for (const c of list || []) for (const s of c.stats || []) { const k = c.name + '.' + s.name; if (!(k in m)) m[k] = s; } return m; };
export function parseTeam(raw) {
  const r = raw?.results; if (!r?.stats?.categories) return null;
  return { us: mapOf(r.stats.categories), opp: mapOf(r.opponent), season: raw.season || raw.requestedSeason || null };
}
const num = (m, k) => { const s = m?.[k]; if (!s) return null; return typeof s.value === 'number' ? s.value : (parseFloat(String(s.displayValue).replace(/,/g, '')) || 0); };
const disp = (m, k) => m?.[k]?.displayValue ?? null;
export const mmss = sec => { if (sec == null) return '\u2013'; const s = Math.round(sec); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const hms = sec => { if (sec == null) return '\u2013'; const s = Math.round(sec), h = Math.floor(s / 3600); return `${h}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const pctText = n => n == null ? null : `${fmtNum(n, 0)}%`;
// rows: { sec, rows:[{ l, us, op, un, ov, better:'high'|'low'|null, bar:bool }] } for mode 'tot' | 'pg'
export function teamTable(t, mode = 'tot') {
  if (!t) return [];
  const { us, opp } = t;
  const gpU = num(us, 'general.gamesPlayed') || num(us, 'rushing.teamGamesPlayed'), gpO = num(opp, 'general.gamesPlayed') || gpU;
  const pg = (m, k, gp) => { const x = num(m, k); return x == null || !gp ? null : x / gp; };
  const R = (l, uv, ov, { d = 0, better = 'high', un, ov2, bar = true, fmt } = {}) => ({ l, uv, ov, un: un ?? (uv == null ? '\u2013' : (fmt ? fmt(uv) : fmtNum(uv, d))), ov2: ov2 ?? (ov == null ? '\u2013' : (fmt ? fmt(ov) : fmtNum(ov, d))), better, bar: bar && uv != null && ov != null });
  const tot = mode === 'tot';
  const per = (key, d = 1, better) => { const u = tot ? num(us, key) : pg(us, key, gpU), o = tot ? num(opp, key) : pg(opp, key, gpO); return R(null, u, o, { d: tot ? 0 : d, better }); };
  const S = [];
  const add = (sec, rows) => { rows = rows.filter(Boolean); if (rows.length) S.push({ sec, rows }); };
  const L = (label, row) => row && { ...row, l: label };
  // scoring
  add('Scoring', [L('Points', per('scoring.totalPoints', 1)),
    tot ? L('Points / game', R(null, num(us, 'scoring.totalPointsPerGame'), num(opp, 'scoring.totalPointsPerGame'), { d: 1 })) : null]);
  // offense (right column = what opponents did against us)
  const ypp = (m) => { const y = num(m, 'rushing.totalYards'), p = num(m, 'rushing.totalOffensivePlays'); return y != null && p ? y / p : null; };
  add('Offense', [
    L('Total yards', tot ? R(null, num(us, 'rushing.totalYards'), num(opp, 'rushing.totalYards')) : R(null, num(us, 'passing.yardsPerGame'), num(opp, 'passing.yardsPerGame'), { d: 1 })),
    L('Passing yards', tot ? R(null, num(us, 'passing.passingYards'), num(opp, 'passing.passingYards')) : R(null, num(us, 'passing.passingYardsPerGame'), num(opp, 'passing.passingYardsPerGame'), { d: 1 })),
    L('Rushing yards', tot ? R(null, num(us, 'rushing.rushingYards'), num(opp, 'rushing.rushingYards')) : R(null, num(us, 'rushing.rushingYardsPerGame'), num(opp, 'rushing.rushingYardsPerGame'), { d: 1 })),
    L('Yards / play', R(null, ypp(us), ypp(opp), { d: 1 })),
    L('First downs', per('miscellaneous.firstDowns', 1))]);
  add('Passing', [
    L('Completions-att', R(null, num(us, 'passing.completions'), num(opp, 'passing.completions'), { un: disp(us, 'passing.completionAttempts'), ov2: disp(opp, 'passing.completionAttempts'), bar: false })),
    L('Completion %', R(null, num(us, 'passing.completionPct'), num(opp, 'passing.completionPct'), { d: 1, fmt: x => fmtNum(x, 1) + '%' })),
    L('Yards / attempt', R(null, num(us, 'passing.yardsPerPassAttempt'), num(opp, 'passing.yardsPerPassAttempt'), { d: 1 })),
    L('Passing TD', per('passing.passingTouchdowns', 1)),
    L('Passer rating', R(null, num(us, 'passing.QBRating'), num(opp, 'passing.QBRating'), { d: 1 }))]);
  add('Rushing', [
    L('Carries', per('rushing.rushingAttempts', 1)),
    L('Yards / carry', R(null, num(us, 'rushing.yardsPerRushAttempt'), num(opp, 'rushing.yardsPerRushAttempt'), { d: 1 })),
    L('Rushing TD', per('rushing.rushingTouchdowns', 1))]);
  // defense: sacks/INT are ours (defensive) vs what our offense gave up (passing.sacks / passing.interceptions thrown)
  const dsk = tot ? [num(us, 'defensive.sacks'), num(us, 'passing.sacks')] : [pg(us, 'defensive.sacks', gpU), pg(us, 'passing.sacks', gpU)];
  const din = tot ? [num(us, 'defensiveInterceptions.interceptions'), num(us, 'passing.interceptions')] : [pg(us, 'defensiveInterceptions.interceptions', gpU), pg(us, 'passing.interceptions', gpU)];
  add('Defense', [
    L('Sacks', R(null, dsk[0], dsk[1], { d: tot ? 0 : 1 })),
    L('Interceptions', R(null, din[0], din[1], { d: tot ? 0 : 1 })),
    L('Tackles for loss', R(null, tot ? num(us, 'defensive.stuffs') : pg(us, 'defensive.stuffs', gpU), null, { d: tot ? 0 : 1, bar: false })),
    L('Passes defended', R(null, tot ? num(us, 'defensive.passesDefended') : pg(us, 'defensive.passesDefended', gpU), null, { d: tot ? 0 : 1, bar: false }))]);
  // turnovers
  const margin = num(us, 'miscellaneous.turnOverDifferential');
  add('Turnovers', [
    L('Giveaways', { ...per('miscellaneous.totalGiveaways', 1), better: 'low' }),
    L('Takeaways', per('miscellaneous.totalTakeaways', 1)),
    margin == null ? null : { l: 'Turnover margin', uv: margin, ov: null, un: (margin > 0 ? '+' : '') + fmtNum(margin), ov2: '\u2013', better: null, bar: false, margin }]);
  // efficiency
  const conv = (m, c, a, p) => { const cv = num(m, c), at = num(m, a); return at ? { t: `${fmtNum(cv)}-${fmtNum(at)} \u00b7 ${fmtNum(num(m, p), 0)}%`, pct: num(m, p) } : null; };
  const e3u = conv(us, 'miscellaneous.thirdDownConvs', 'miscellaneous.thirdDownAttempts', 'miscellaneous.thirdDownConvPct'), e3o = conv(opp, 'miscellaneous.thirdDownConvs', 'miscellaneous.thirdDownAttempts', 'miscellaneous.thirdDownConvPct');
  const e4u = conv(us, 'miscellaneous.fourthDownConvs', 'miscellaneous.fourthDownAttempts', 'miscellaneous.fourthDownConvPct'), e4o = conv(opp, 'miscellaneous.fourthDownConvs', 'miscellaneous.fourthDownAttempts', 'miscellaneous.fourthDownConvPct');
  const rz = (m) => num(m, 'miscellaneous.redzoneScoringPct');
  add('Efficiency', [
    e3u && L('3rd down', R(null, e3u.pct, e3o?.pct ?? null, { un: e3u.t, ov2: e3o?.t })),
    e4u && L('4th down', R(null, e4u.pct, e4o?.pct ?? null, { un: e4u.t, ov2: e4o?.t })),
    (rz(us) > 0 || rz(opp) > 0) ? L('Red zone', R(null, rz(us), rz(opp), { fmt: x => fmtNum(x, 0) + '%' })) : null]);
  // discipline + possession
  const pen = (m) => ({ n: num(m, 'miscellaneous.totalPenalties'), y: num(m, 'miscellaneous.totalPenaltyYards') });
  const pu = pen(us), po = pen(opp);
  const pf = (p, gp) => tot ? `${fmtNum(p.n)}-${fmtNum(p.y)}` : `${fmtNum(p.n / gp, 1)}-${fmtNum(p.y / gp, 1)}`;
  add('Discipline', [pu.n != null && L('Penalties-yards', { uv: pu.y, ov: po.y, un: pf(pu, gpU), ov2: po.n != null ? pf(po, gpO) : '\u2013', better: 'low', bar: po.y != null })]);
  const tp = (m, gp) => { const s = num(m, 'miscellaneous.possessionTimeSeconds'); return s == null ? null : (tot ? s : (gp ? s / gp : null)); };
  add('Possession', [L(tot ? 'Time of possession' : 'Time of possession (avg)', R(null, tp(us, gpU), tp(opp, gpO), { fmt: tot ? hms : mmss }))]);
  S.gp = gpU;
  return S;
}
// bar share for the team side (0-100) and which side is better
export function compare(row) {
  const { uv, ov, better } = row; let u = 'n', o = 'n', share = 50;
  if (uv != null && ov != null) { share = uv + ov > 0 ? Math.round(uv / (uv + ov) * 100) : 50; if (better && uv !== ov) { const hi = uv > ov; u = (better === 'high') === hi ? 'b' : 'w'; o = u === 'b' ? 'w' : 'b'; } }
  return { u, o, share };
}
