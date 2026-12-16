// Builds one JSON snapshot of the DE-GEN Z DYNASTY league from Sleeper's public API.
// Runs on Vercel (server side), so the browser makes one request instead of hundreds.

export const CURRENT_LEAGUE_ID = '1362593324619300864';
const API = 'https://api.sleeper.app/v1';

// Prize money Dain gave. Places are a guess until Dain confirms them.
export const PAYOUTS = [
  { amount: 900, label: 'Champion', place: 1 },
  { amount: 750, label: 'Runner-up', place: 2 },
  { amount: 150, label: 'Third place', place: 3 },
];

const cache = new Map(); // url -> { at, data }
let playersCache = null; // { at, map }

async function getJSON(url, maxAgeMs) {
  const hit = cache.get(url);
  if (hit && (maxAgeMs === Infinity || Date.now() - hit.at < maxAgeMs)) return hit.data;
  let lastErr;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { accept: 'application/json' } });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      const data = await r.json();
      cache.set(url, { at: Date.now(), data });
      return data;
    } catch (e) {
      lastErr = e;
      await new Promise((res) => setTimeout(res, 300 * (i + 1)));
    }
  }
  if (hit) return hit.data;
  throw lastErr;
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k], k);
      }
    })
  );
  return out;
}

async function getPlayers() {
  if (playersCache && Date.now() - playersCache.at < 12 * 3600e3) return playersCache.map;
  try {
    const raw = await getJSON(`${API}/players/nfl`, 12 * 3600e3);
    const map = {};
    for (const [id, p] of Object.entries(raw)) {
      const name =
        p.position === 'DEF'
          ? `${p.first_name || ''} ${p.last_name || ''}`.trim() || `${id} defense`
          : p.full_name || `${p.first_name || ''} ${p.last_name || ''}`.trim();
      map[id] = [name || id, p.position || '', p.team || ''];
    }
    playersCache = { at: Date.now(), map };
    cache.delete(`${API}/players/nfl`); // keep only the slim copy in memory
    return map;
  } catch {
    return playersCache ? playersCache.map : {};
  }
}

const pts = (whole, dec) => Math.round(((whole || 0) + (dec || 0) / 100) * 100) / 100;
const r2 = (n) => Math.round((n || 0) * 100) / 100;

function teamName(user) {
  if (!user) return 'Open team';
  return (user.metadata && user.metadata.team_name) || user.display_name || 'Team';
}

async function loadSeason(leagueId, isCurrent, state) {
  const ttl = isCurrent ? 50e3 : Infinity;
  const league = await getJSON(`${API}/league/${leagueId}`, ttl);
  const [users, rosters] = await Promise.all([
    getJSON(`${API}/league/${leagueId}/users`, isCurrent ? 3600e3 : Infinity),
    getJSON(`${API}/league/${leagueId}/rosters`, ttl),
  ]);
  const s = league.settings || {};
  const lastScored = s.last_scored_leg || 0;
  const liveWeek = isCurrent && state && String(state.season) === String(league.season) ? state.leg || state.week : 0;
  const maxWeek = Math.max(lastScored, liveWeek || 0, 0);
  const weeks = Array.from({ length: Math.min(maxWeek, 18) }, (_, i) => i + 1);
  const txWeeks = Array.from({ length: Math.min(Math.max(maxWeek, 1), 18) + 1 }, (_, i) => i);

  const finished = league.status === 'complete';
  const matchups = await pool(weeks, 8, (w) =>
    getJSON(`${API}/league/${leagueId}/matchups/${w}`, isCurrent && w >= lastScored ? 50e3 : isCurrent ? 6 * 3600e3 : Infinity).catch(() => [])
  );
  const transactions = await pool(txWeeks, 8, (w) =>
    getJSON(`${API}/league/${leagueId}/transactions/${w}`, isCurrent ? 120e3 : Infinity).catch(() => [])
  );
  let bracket = [], losers = [];
  if (finished || (isCurrent && lastScored >= (s.playoff_week_start || 99) - 1)) {
    bracket = await getJSON(`${API}/league/${leagueId}/winners_bracket`, finished ? Infinity : 120e3).catch(() => []);
    losers = await getJSON(`${API}/league/${leagueId}/losers_bracket`, finished ? Infinity : 120e3).catch(() => []);
  }
  return { league, users, rosters, matchups, transactions, bracket, losers };
}

export async function buildLeague() {
  const state = await getJSON(`${API}/state/nfl`, 120e3);
  // Walk back through past seasons.
  const ids = [];
  let id = CURRENT_LEAGUE_ID;
  while (id && id !== '0' && ids.length < 15) {
    ids.push(id);
    const l = await getJSON(`${API}/league/${id}`, ids.length === 1 ? 50e3 : Infinity);
    id = l.previous_league_id;
  }
  const [players, ...raw] = await Promise.all([getPlayers(), ...ids.map((lid, i) => loadSeason(lid, i === 0, state))]);

  const managers = {}; // owner_id -> {id, name, team, avatar, seasons:[]}
  const seasons = raw.map((d) => shapeSeason(d, managers));
  // Latest names first: seasons[0] is current, so shapeSeason fills names from newest.

  const playerIds = new Set();
  const cur = seasons[0];
  for (const wk of cur.weeks) for (const t of wk.teams) for (const p of t.starters || []) if (p && p !== '0') playerIds.add(p);
  for (const s of seasons) for (const tx of s.transactions) {
    Object.keys(tx.adds || {}).forEach((p) => playerIds.add(p));
    Object.keys(tx.drops || {}).forEach((p) => playerIds.add(p));
  }
  const records = buildRecords(seasons);
  if (records.topPlayersSeason) records.topPlayersSeason.forEach((r) => playerIds.add(r.player));
  const playerMap = {};
  for (const p of playerIds) playerMap[p] = players[p] || [/^[A-Z]{2,3}$/.test(p) ? `${p} defense` : `Player ${p}`, /^[A-Z]{2,3}$/.test(p) ? 'DEF' : '', /^[A-Z]{2,3}$/.test(p) ? p : ''];

  return {
    generatedAt: new Date().toISOString(),
    nflState: { season: state.season, week: state.week, seasonType: state.season_type },
    leagueName: cur.name,
    currentSeason: cur.season,
    payouts: PAYOUTS,
    managers,
    seasons: seasons.map((s, i) => (i === 0 ? s : { ...s, weeks: s.weeks.map(stripLineups) })),
    records,
    power: buildPower(cur),
    players: playerMap,
  };
}

function stripLineups(w) {
  return { ...w, teams: w.teams.map(({ starters, starterPoints, ...t }) => t) };
}

function shapeSeason({ league, users, rosters, matchups, transactions, bracket, losers }, managers) {
  const s = league.settings || {};
  const userById = Object.fromEntries(users.map((u) => [u.user_id, u]));
  const teams = rosters.map((r) => {
    const u = userById[r.owner_id];
    const st = r.settings || {};
    if (r.owner_id && !managers[r.owner_id]) {
      managers[r.owner_id] = { id: r.owner_id, name: u ? u.display_name : 'Manager', team: teamName(u), avatar: u && u.avatar ? u.avatar : null };
    }
    return {
      rosterId: r.roster_id,
      ownerId: r.owner_id || null,
      team: teamName(u),
      manager: u ? u.display_name : 'Open team',
      wins: st.wins || 0,
      losses: st.losses || 0,
      ties: st.ties || 0,
      pf: pts(st.fpts, st.fpts_decimal),
      pa: pts(st.fpts_against, st.fpts_against_decimal),
      form: (r.metadata && r.metadata.record) || '',
      streak: (r.metadata && r.metadata.streak) || '',
    };
  });
  const ownerOf = Object.fromEntries(teams.map((t) => [t.rosterId, t.ownerId]));

  const weeks = matchups.map((list, i) => ({
    week: i + 1,
    playoff: i + 1 >= (s.playoff_week_start || 99),
    teams: (list || []).map((m) => ({
      rosterId: m.roster_id,
      matchupId: m.matchup_id ?? null,
      points: r2(m.custom_points ?? m.points),
      starters: m.starters || [],
      starterPoints: (m.starters_points || []).map(r2),
    })),
  }));

  const txs = [];
  for (const list of transactions) {
    for (const t of list || []) {
      if (t.status !== 'complete') continue;
      txs.push({
        id: t.transaction_id,
        type: t.type, // trade | waiver | free_agent | commissioner
        at: t.status_updated || t.created,
        week: t.leg,
        rosters: t.roster_ids || [],
        owners: (t.roster_ids || []).map((rid) => ownerOf[rid] || null),
        adds: t.adds || null,
        drops: t.drops || null,
        picks: (t.draft_picks || []).map((p) => ({ season: p.season, round: p.round, from: p.previous_owner_id, to: p.owner_id, orig: p.roster_id })),
        faab: (t.waiver_budget || []).map((b) => ({ from: b.sender, to: b.receiver, amount: b.amount })),
        bid: t.settings && t.settings.waiver_bid != null ? t.settings.waiver_bid : null,
      });
    }
  }
  const seen = new Set();
  const uniq = txs.filter((t) => (seen.has(t.id) ? false : seen.add(t.id))).sort((a, b) => b.at - a.at);

  let champion = null, runnerUp = null, third = null;
  for (const m of bracket || []) {
    if (m.p === 1 && m.w) { champion = m.w; runnerUp = m.l; }
    if (m.p === 3 && m.w) third = m.w;
  }

  return {
    leagueId: league.league_id,
    season: league.season,
    name: league.name,
    status: league.status,
    playoffTeams: s.playoff_teams || 6,
    playoffStart: s.playoff_week_start || 15,
    lastScored: s.last_scored_leg || 0,
    teams,
    weeks,
    transactions: uniq,
    podium: { champion, runnerUp, third },
    bracket: (bracket || []).map(shapeGame),
    losersBracket: Array.isArray(losers) ? losers.map(shapeGame) : [],
    loserBracketType: s.loser_bracket_type ?? null,
  };
}

function shapeGame(m) {
  return { r: m.r, m: m.m, t1: m.t1 ?? null, t2: m.t2 ?? null, w: m.w ?? null, l: m.l ?? null, p: m.p ?? null, t1From: m.t1_from || null, t2From: m.t2_from || null };
}

function buildRecords(seasons) {
  const cur = seasons[0];
  const teamScores = (s) => {
    const byRoster = Object.fromEntries(s.teams.map((t) => [t.rosterId, t]));
    const out = [];
    for (const w of s.weeks) {
      if (w.week > s.lastScored) continue;
      for (const t of w.teams) {
        if (t.matchupId == null || !(t.points > 0)) continue;
        const tm = byRoster[t.rosterId] || {};
        out.push({ season: s.season, week: w.week, playoff: w.playoff, points: t.points, rosterId: t.rosterId, ownerId: tm.ownerId, team: tm.team });
      }
    }
    return out;
  };
  const curScores = teamScores(cur).sort((a, b) => b.points - a.points);
  const allScores = seasons.flatMap(teamScores).sort((a, b) => b.points - a.points);

  const byRoster = Object.fromEntries(cur.teams.map((t) => [t.rosterId, t]));
  const playerScores = [];
  for (const w of cur.weeks) {
    if (w.week > cur.lastScored) continue;
    for (const t of w.teams) {
      if (t.matchupId == null) continue;
      t.starters.forEach((p, i) => {
        if (!p || p === '0') return;
        const v = t.starterPoints[i];
        if (v > 0) playerScores.push({ player: p, points: v, week: w.week, rosterId: t.rosterId, ownerId: (byRoster[t.rosterId] || {}).ownerId, team: (byRoster[t.rosterId] || {}).team });
      });
    }
  }
  playerScores.sort((a, b) => b.points - a.points);

  return {
    topWeekSeason: curScores.slice(0, 10),
    topWeekAllTime: allScores.slice(0, 10),
    topPlayersSeason: playerScores.slice(0, 10),
  };
}

export function powerThrough(cur, upTo) {
  const weeks = cur.weeks.filter((w) => w.week <= upTo && !w.playoff);
  if (!weeks.length) return [];
  const stat = {};
  for (const t of cur.teams) stat[t.rosterId] = { rosterId: t.rosterId, w: 0, l: 0, t: 0, apW: 0, apG: 0, pf: 0, weekly: [] };
  for (const wk of weeks) {
    const played = wk.teams.filter((t) => t.matchupId != null);
    for (const t of played) {
      const s = stat[t.rosterId];
      if (!s) continue;
      s.pf += t.points;
      s.weekly.push(t.points);
      for (const o of played) {
        if (o.rosterId === t.rosterId) continue;
        s.apG++;
        if (t.points > o.points) s.apW++;
        else if (t.points === o.points) s.apW += 0.5;
      }
      const opp = played.find((o) => o.matchupId === t.matchupId && o.rosterId !== t.rosterId);
      if (opp) {
        if (t.points > opp.points) s.w++;
        else if (t.points < opp.points) s.l++;
        else s.t++;
      }
    }
  }
  const list = Object.values(stat);
  const maxPf = Math.max(...list.map((s) => s.pf), 1);
  const recent = (s) => { const r = s.weekly.slice(-3); return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0; };
  const maxRecent = Math.max(...list.map(recent), 1);
  for (const s of list) {
    const g = s.w + s.l + s.t;
    s.allPlay = s.apG ? s.apW / s.apG : 0;
    s.winPct = g ? (s.w + s.t / 2) / g : 0;
    s.recent = recent(s);
    s.score = 100 * (0.35 * s.allPlay + 0.25 * s.winPct + 0.25 * (s.pf / maxPf) + 0.15 * (s.recent / maxRecent));
  }
  list.sort((a, b) => b.score - a.score || b.pf - a.pf);
  return list.map((s, i) => ({ rank: i + 1, rosterId: s.rosterId, score: r2(s.score), allPlayW: s.apW, allPlayG: s.apG, allPlay: r2(s.allPlay * 100), pf: r2(s.pf), recent: r2(s.recent), record: `${s.w}-${s.l}${s.t ? '-' + s.t : ''}` }));
}

function buildPower(cur) {
  const last = Math.min(cur.lastScored, cur.playoffStart - 1);
  const now = powerThrough(cur, last);
  const prev = Object.fromEntries(powerThrough(cur, last - 1).map((p) => [p.rosterId, p.rank]));
  return { throughWeek: last, rows: now.map((p) => ({ ...p, prevRank: prev[p.rosterId] || null })) };
}
