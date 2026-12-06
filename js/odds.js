// Market line selection. Source of truth: DraftKings, as published in ESPN's summary `pickcenter`/`odds` arrays and the
// scoreboard `competitions[].odds`. We never scrape DraftKings and never use a signed-in session. If DraftKings isn't present we show
// whichever provider ESPN returns, labeled with ITS OWN name (never mislabeled), or nothing.
export function allProviders(summary, scoreboardComp) {
  const out = [];
  const push = (arr, from) => (arr || []).forEach(o => { if (o && o.provider?.name) out.push({ ...o, _from: from }); });
  push(summary?.pickcenter, 'pickcenter');
  push(summary?.odds, 'odds');
  push(scoreboardComp?.odds, 'scoreboard');
  return out;
}
export const isDK = o => /draft\s*kings/i.test(o?.provider?.name || '');

export function pickProvider(list) {
  if (!list?.length) return null;
  const dk = list.filter(isDK);
  const pool = dk.length ? dk : list;
  // lowest priority number wins; entries that carry a spread/total beat ones that don't
  return [...pool].sort((a, b) => (hasLine(b) - hasLine(a)) || ((a.provider.priority ?? 99) - (b.provider.priority ?? 99)))[0];
}
const hasLine = o => (o.spread != null || o.overUnder != null || /[+-]\d/.test(o.details || '')) ? 1 : 0;
const num = v => { const n = parseFloat(String(v ?? '').replace(/[^\d.+-]/g, '')); return Number.isFinite(n) ? n : null; };

const SHORT = { DraftKings: 'DK', FanDuel: 'FD', 'ESPN BET': 'ESPN BET', Caesars: 'Caesars', BetMGM: 'MGM' };

// -> { provider, label, isDK, spread (Auburn perspective), spreadText, total, kind: 'current'|'closing', open?:{spread,total}, text } | null
export function selectLine(summary, { teamId = '2', teamAbbr = 'AUB', homeId, state = 'pre', scoreboardComp = null } = {}) {
  const o = pickProvider(allProviders(summary, scoreboardComp));
  if (!o) return null;
  // spread is quoted from the HOME team's side; `details` names the favorite
  const closeHome = num(o.pointSpread?.home?.close?.line);
  const openHome = num(o.pointSpread?.home?.open?.line);
  const useClose = state !== 'pre';                                     // live/final -> closing line, pre-game -> current line
  let homeSpread = useClose && closeHome != null ? closeHome : (num(o.spread) ?? closeHome);
  if (homeSpread == null) {                                             // fall back to the details string, e.g. "ALA -12.5" / "EVEN"
    const m = /^(\S+)\s+([+-]?\d+(?:\.\d+)?)/.exec(o.details || '');
    if (/^(EVEN|PK|PICK)/i.test(o.details || '')) homeSpread = 0;
    else if (m && homeId != null) { const favIsMe = m[1].toUpperCase() === teamAbbr.toUpperCase(); const mag = -Math.abs(+m[2]); const meHome = String(homeId) === String(teamId); homeSpread = (favIsMe === meHome) ? mag : -mag; }
  }
  const total = (useClose ? num(o.total?.over?.close?.line) : null) ?? num(o.overUnder);
  if (homeSpread == null && total == null) return null;
  const meHome = String(homeId) === String(teamId);
  const mine = homeSpread == null ? null : (meHome ? homeSpread : -homeSpread) + 0;
  const fmtS = s => s === null ? '' : s === 0 ? `${teamAbbr} PK` : `${teamAbbr} ${s > 0 ? '+' : '\u2212'}${Math.abs(s)}`;
  const name = o.provider.name;
  const short = SHORT[name] || name;
  const text = [mine == null ? '' : fmtS(mine), total == null ? '' : `O/U ${total}`].filter(Boolean).join(' \u00b7 ');
  const open = { spread: openHome == null ? null : (meHome ? openHome : -openHome), total: num(o.total?.over?.open?.line) };
  return { provider: name, short, isDK: isDK(o), spread: mine, spreadText: mine == null ? '' : fmtS(mine), total, kind: state === 'pre' ? 'current' : 'closing', open, text,
    label: `${short}  ${text}`, title: `${name} ${state === 'pre' ? 'current' : 'closing'} line` };
}
