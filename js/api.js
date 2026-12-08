// ESPN public JSON (browser CORS: allowed on every endpoint used except /teams/2, which has no CORS header).
// Every response is mirrored into the Cache API ("ag-data") with a fetched-at stamp so the app can show stale data offline.
export const TEAM_ID = '2';
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football';
const WEB = 'https://site.web.api.espn.com/apis/common/v3/sports/football/college-football';
const V2 = 'https://site.api.espn.com/apis/v2/sports/football/college-football';
const CORE = 'https://sports.core.api.espn.com/v2/sports/football/leagues/college-football';
export const URLS = {
  team: () => `${SITE}/teams/${TEAM_ID}`,                       // no CORS -> optional, schedule.team is the CORS-safe source
  schedule: (type, season) => { const q = [season ? `season=${season}` : '', type ? `seasontype=${type}` : ''].filter(Boolean).join('&'); return `${SITE}/teams/${TEAM_ID}/schedule${q ? '?' + q : ''}`; },
  roster: () => `${SITE}/teams/${TEAM_ID}/roster`,
  scoreboard: (ymd) => `${SITE}/scoreboard?groups=80&limit=300${ymd ? `&dates=${ymd}` : ''}`,
  summary: (id) => `${SITE}/summary?event=${id}`,
  rankings: () => `${SITE}/rankings`,
  standings: () => `${V2}/standings?group=8`,
  athlete: (id) => `${WEB}/athletes/${id}`,
  gamelog: (id) => `${WEB}/athletes/${id}/gamelog`,
  athleteStats: (id, season, type = 2) => `${CORE}/seasons/${season}/types/${type}/athletes/${id}/statistics/0`,   // per-player season stats (CORS *), 404 = no stats
  teamStats: () => `${SITE}/teams/${TEAM_ID}/statistics`,                                                        // team + opponents, regular season (CORS *)
};

const CACHE = 'ag-data-v1';
const mem = new Map();
export const net = { online: true, lastError: null };

async function cacheGet(url) {
  try { const c = await caches.open(CACHE); const r = await c.match(url); if (!r) return null; return { data: await r.json(), fetchedAt: +r.headers.get('x-fetched-at') || 0 }; } catch { return null; }
}
async function cachePut(url, data, ts) {
  try { const c = await caches.open(CACHE); await c.put(url, new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json', 'x-fetched-at': String(ts) } })); } catch { /* storage may be unavailable */ }
}

// returns {data, fetchedAt, stale} ; throws only if nothing at all is available
export async function getJSON(url, { timeout = 9000, maxAge = 0, map = null } = {}) {
  const m = mem.get(url);
  if (m && maxAge && Date.now() - m.fetchedAt < maxAge) return m;
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
    const res = await fetch(url, { signal: ctl.signal }); clearTimeout(t);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    let data = await res.json(); if (map) data = map(data); const ts = Date.now();
    const out = { data, fetchedAt: ts, stale: false }; mem.set(url, out); net.online = true; net.lastError = null;
    cachePut(url, data, ts);
    return out;
  } catch (err) {
    net.lastError = String(err);
    const c = (m && { ...m, stale: true }) || await cacheGet(url);
    if (c) { net.online = false; return { ...c, stale: true }; }
    throw err;
  }
}
export const staleness = (...rs) => { const s = rs.filter(r => r?.stale); return s.length ? Math.min(...s.map(r => r.fetchedAt)) : 0; };

// ---- helpers --------------------------------------------------------------------------
export const logo = (id, dark = true) => `https://a.espncdn.com/i/teamlogos/ncaa/500${dark ? '-dark' : ''}/${id}.png`;
export const headshot = (id) => `https://a.espncdn.com/i/headshots/college-football/players/full/${id}.png`;
const fmtTZ = 'America/Chicago';
export const fmt = {
  dow: (d) => new Date(d).toLocaleDateString('en-US', { weekday: 'short', timeZone: fmtTZ }),
  day: (d) => new Date(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: fmtTZ }),
  dayLong: (d) => new Date(d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: fmtTZ }),
  // Sat 11/28/26 style
  full: (d) => { const x = new Date(d); const p = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'numeric', day: 'numeric', year: '2-digit', timeZone: fmtTZ }).formatToParts(x).reduce((o, t) => (o[t.type] = t.value, o), {}); return `${p.weekday} ${p.month}/${p.day}/${p.year}`; },
  time: (d) => new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: fmtTZ }).replace(/\s?(AM|PM)/, '$1') + ' CT',
  short: (d) => new Date(d).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', timeZone: fmtTZ }),
  ymd: (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: fmtTZ }).replaceAll('-', ''),
  ago: (ts) => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} hr ago` : `${Math.round(m / 1440)} d ago`; },
};

// Normalise a schedule event into what the UI needs (Auburn-relative)
export function normEvent(e) {
  const c = e.competitions?.[0]; if (!c) return null;
  const me = c.competitors.find(x => String(x.team.id) === TEAM_ID);
  const op = c.competitors.find(x => String(x.team.id) !== TEAM_ID);
  const st = c.status?.type || {};
  const sc = x => x?.score?.displayValue ?? x?.score?.value ?? x?.score;
  const bc = (c.broadcasts || []).map(b => b.media?.shortName).filter(Boolean);
  const rec = x => x?.record?.[0]?.displayValue ?? x?.record?.[0]?.summary ?? '';
  return {
    id: e.id, date: e.date, name: e.name, state: st.state, status: st.name, detail: st.detail, short: st.shortDetail, completed: !!st.completed,
    me: { id: TEAM_ID, score: sc(me), rank: me.curatedRank?.current < 99 ? me.curatedRank?.current : null, record: rec(me), winner: me.winner },
    opp: { id: String(op.team.id), name: op.team.shortDisplayName || op.team.location, full: op.team.displayName, abbr: op.team.abbreviation, mascot: op.team.name, color: op.team.color, alt: op.team.alternateColor,
      score: sc(op), rank: op.curatedRank?.current < 99 ? op.curatedRank?.current : null, record: rec(op), logo: op.team.logos?.[0]?.href || logo(op.team.id, false) },
    home: me.homeAway === 'home', neutral: !!c.neutralSite, tv: bc, venue: c.venue?.fullName, city: c.venue ? [c.venue.address?.city, c.venue.address?.state].filter(Boolean).join(', ') : '',
    note: c.notes?.[0]?.headline, week: e.week?.number, label: e.seasonType?.name,
  };
}
