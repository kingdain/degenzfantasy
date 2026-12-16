// DE-GEN Z DYNASTY league site. All data comes from /api/league (built from Sleeper).
const view = document.getElementById('view');
const statusEl = document.getElementById('status');
let D = null;
const ui = { week: null, open: new Set(), txSeason: 'all', txManager: 'all', txType: 'all', txLimit: 60 };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n2 = (n) => (Math.round((n || 0) * 100) / 100).toFixed(2);
const money = (n) => '$' + Number(n).toLocaleString('en-CA');
const TZ = 'America/Toronto';
const fmtDate = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' });
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-CA', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const monthKey = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ, month: 'long', year: 'numeric' });

// ---------- data helpers ----------
const cur = () => D.seasons[0];
const seasonBy = (yr) => D.seasons.find((s) => s.season === yr);
const teamIn = (season, rosterId) => season.teams.find((t) => t.rosterId === rosterId) || { team: 'Team ' + rosterId, manager: '' };
const mgr = (ownerId) => D.managers[ownerId] || { name: 'Former manager', team: 'Former manager' };
const avatar = (ownerId, size = 'thumbs') => {
  const m = D.managers[ownerId];
  if (!m || !m.avatar) return `<span class="av av-blank" aria-hidden="true">${esc((m ? m.name : '?').slice(0, 1))}</span>`;
  return `<img class="av" src="https://sleepercdn.com/avatars/${size}/${encodeURIComponent(m.avatar)}" alt="" loading="lazy" width="32" height="32">`;
};
const player = (id) => {
  const p = D.players[id];
  return p ? { name: p[0], pos: p[1], team: p[2] } : { name: id === '0' ? 'Empty slot' : 'Player ' + id, pos: '', team: '' };
};
const record = (t) => `${t.wins}-${t.losses}${t.ties ? '-' + t.ties : ''}`;
const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][((n % 100) - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');

function standings(season) {
  return [...season.teams].sort((a, b) => b.wins - a.wins || a.losses - b.losses || b.pf - a.pf);
}

// ---------- views ----------
function viewStandings() {
  const s = cur();
  const rows = standings(s);
  const inPlayoffs = s.lastScored >= s.playoffStart - 1;
  const lead = rows[0];
  return `
    <section class="hero">
      <p class="hero-season">${esc(s.season)} season</p>
      <h1 class="hero-title">${inPlayoffs ? `Regular season is done. ${s.playoffTeams} teams are still playing for the money.` : `Week ${esc(D.nflState.week)} of the ${esc(s.season)} race`}</h1>
    </section>
    ${showBracket(s) ? bracketBlock(s, rows) : ''}
    ${payoutsBlock()}
    <section class="block">
      <div class="block-head"><h2>Standings</h2><p class="hint">Top ${s.playoffTeams} make the playoffs. Ties go to points for.</p></div>
      <div class="table-wrap">
        <table class="table standings">
          <thead><tr><th scope="col" class="num">#</th><th scope="col">Team</th><th scope="col" class="num">Record</th><th scope="col" class="num">Points for</th><th scope="col" class="num hide-sm">Against</th><th scope="col" class="hide-sm">Last 5</th></tr></thead>
          <tbody>
            ${rows
              .map(
                (t, i) => `<tr class="${i === s.playoffTeams - 1 ? 'cutline' : ''}${t.ownerId === lead.ownerId ? ' leader' : ''}">
                <td class="num rank">${i + 1}</td>
                <td><div class="team-cell">${avatar(t.ownerId)}<div><span class="team-name">${esc(t.team)}</span><span class="mgr">${esc(t.manager)}</span></div></div></td>
                <td class="num strong">${record(t)}</td>
                <td class="num">${n2(t.pf)}</td>
                <td class="num hide-sm">${n2(t.pa)}</td>
                <td class="hide-sm">${form(t.form)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>`;
}

// Bracket shows from the first playoff week through NFL week 18, then the page goes back to normal.
function showBracket(s) {
  const wk = Number(D.nflState.week);
  return String(D.nflState.season) === String(s.season) && D.nflState.seasonType === 'regular' && wk >= s.playoffStart && wk <= 18 && (s.bracket || []).length > 0;
}

function bracketBlock(s, rows) {
  const seed = Object.fromEntries(rows.map((t, i) => [t.rosterId, i + 1]));
  const games = s.bracket.filter((g) => g.p == null || g.p === 1 || g.p === 3);
  const byM = Object.fromEntries(s.bracket.map((g) => [g.m, g]));
  const maxR = Math.max(...games.map((g) => g.r));
  const weekOf = (r) => s.playoffStart + r - 1;
  const liveWeek = Number(D.nflState.week);
  const pointsFor = (rid, r) => {
    const w = weekOf(r);
    if (w > Math.max(s.lastScored, liveWeek)) return null;
    const wk = s.weeks.find((x) => x.week === w);
    const t = wk && wk.teams.find((x) => x.rosterId === rid);
    return t ? t.points : null;
  };
  const semis = games.filter((g) => g.r === maxR - 1 && g.p == null);
  const label = (g) => {
    const a = g.t1 ? seed[g.t1] : null, b = g.t2 ? seed[g.t2] : null;
    if (a && b) return `${Math.min(a, b)} v ${Math.max(a, b)}`;
    const i = semis.indexOf(g);
    return i >= 0 ? `semifinal ${i + 1}` : `game ${g.m}`;
  };
  const slot = (g, side) => {
    const rid = g[side];
    const from = g[side + 'From'];
    if (!rid) {
      const src = from && byM[from.w ?? from.l];
      const txt = src ? `${from.w != null ? 'Winner' : 'Loser'} of ${label(src)}` : 'To be decided';
      return `<div class="bt tbd"><span class="bt-seed"></span><span class="bt-name">${esc(txt)}</span><span class="bt-pts"></span></div>`;
    }
    const t = teamIn(s, rid);
    const p = pointsFor(rid, g.r);
    const res = g.w ? (g.w === rid ? ' won' : ' lost') : '';
    return `<div class="bt${res}"><span class="bt-seed">${seed[rid] || ''}</span><span class="bt-name">${esc(t.team)}</span><span class="bt-pts">${p == null ? '' : n2(p)}</span></div>`;
  };
  const game = (g) => {
    const swap = g.t1 && g.t2 && (seed[g.t2] || 99) < (seed[g.t1] || 99);
    const [x, y] = swap ? ['t2', 't1'] : ['t1', 't2'];
    return `<div class="bg">${g.p === 3 ? '<p class="bg-label">Third place</p>' : g.p === 1 ? '<p class="bg-label champ">Championship</p>' : ''}${slot(g, x)}${slot(g, y)}</div>`;
  };
  const cols = [];
  for (let r = 1; r <= maxR; r++) {
    let list = games.filter((g) => g.r === r);
    if (r === maxR) list = list.sort((a, b) => (a.p === 1 ? -1 : b.p === 1 ? 1 : 0));
    let byes = '';
    if (r === 1) {
      const inR1 = new Set(list.flatMap((g) => [g.t1, g.t2]));
      const r2 = games.filter((g) => g.r === 2);
      const byeTeams = r2.flatMap((g) => [g.t1From ? null : g.t1, g.t2From ? null : g.t2]).filter((x) => x && !inR1.has(x));
      byes = byeTeams.map((rid) => `<div class="bg bye"><div class="bt"><span class="bt-seed">${seed[rid] || ''}</span><span class="bt-name">${esc(teamIn(s, rid).team)}</span><span class="bt-pts">Bye</span></div></div>`).join('');
    }
    const title = r === maxR ? 'Final' : r === maxR - 1 ? 'Semifinals' : 'First round';
    cols.push(`<div class="bcol"><h3>${title}<span>Week ${weekOf(r)}${weekOf(r) === liveWeek ? ', this week' : ''}</span></h3>${byes}${list.map(game).join('')}</div>`);
  }
  return `<section class="block">
    <div class="block-head"><h2>Playoff bracket</h2><p class="hint">Seeds from the final standings. Scores update live.</p></div>
    <div class="bracket">${cols.join('')}</div>
  </section>`;
}

function form(str) {
  const last = (str || '').slice(-5).split('');
  if (!last.length) return '';
  return `<span class="form" aria-label="Last ${last.length}: ${last.join(' ')}">${last.map((c) => `<i class="f-${c}" title="${c === 'W' ? 'Win' : c === 'L' ? 'Loss' : 'Tie'}">${c}</i>`).join('')}</span>`;
}

function payoutsBlock() {
  const p = D.payouts;
  return `<section class="payouts" aria-label="Prize payouts">
    ${p.map((x) => `<div class="pay pay-${x.place}"><span class="pay-amt">${money(x.amount)}</span><span class="pay-label">${esc(x.label)}</span></div>`).join('')}
  </section>`;
}

function weekList(s) {
  return s.weeks.filter((w) => w.teams.some((t) => t.matchupId != null)).map((w) => w.week);
}

function viewMatchups() {
  const s = cur();
  const weeks = weekList(s);
  if (!weeks.length) return emptyState('No matchups yet this season.');
  if (!ui.week || !weeks.includes(ui.week)) {
    const live = Number(D.nflState.week);
    ui.week = weeks.includes(live) ? live : weeks[weeks.length - 1];
  }
  const wk = s.weeks.find((w) => w.week === ui.week);
  const final = ui.week <= s.lastScored;
  if (wk.playoff && (s.bracket || []).length) return playoffMatchups(s, wk, weeks, final);
  const groups = {};
  for (const t of wk.teams) if (t.matchupId != null) (groups[t.matchupId] ||= []).push(t);
  const pairs = Object.values(groups).sort((a, b) => Math.max(...b.map((t) => t.points)) - Math.max(...a.map((t) => t.points)));
  const resting = wk.teams.filter((t) => t.matchupId == null);
  return `
    <section class="block">
      <div class="block-head"><h2>Matchups</h2><p class="hint">${wk.playoff ? 'Playoffs. ' : ''}${final ? 'Final scores.' : 'Live scores, updating every minute.'} Tap a matchup to see lineups.</p></div>
      ${weekStrip(s, weeks)}
      <div class="matchups">
        ${pairs.map((pair) => matchupCard(s, wk, pair, final)).join('')}
      </div>
      ${resting.length ? `<p class="hint resting">Not playing this week: ${resting.map((t) => esc(teamIn(s, t.rosterId).team)).join(', ')}.</p>` : ''}
    </section>`;
}

function weekStrip(s, weeks) {
  return `<div class="weeks" role="tablist" aria-label="Week">
        ${weeks.map((w) => `<button type="button" role="tab" class="wk${w === ui.week ? ' on' : ''}${s.weeks[w - 1] && s.weeks[w - 1].playoff ? ' po' : ''}" data-week="${w}" aria-selected="${w === ui.week}">${w}</button>`).join('')}
      </div>`;
}

// In playoff weeks Sleeper pairs every team, including teams that are out.
// Show only the real games from the playoff bracket, plus byes.
function playoffMatchups(s, wk, weeks, final) {
  const r = wk.week - s.playoffStart + 1;
  const byM = Object.fromEntries(s.bracket.map((g) => [g.m, g]));
  const games = s.bracket.filter((g) => g.r === r).sort((a, b) => (a.p ?? 0) - (b.p ?? 0) || a.m - b.m);
  const maxR = Math.max(...s.bracket.map((g) => g.r));
  const entry = (rid) => wk.teams.find((t) => t.rosterId === rid) || { rosterId: rid, points: 0, starters: [], starterPoints: [] };
  const gameName = (g) => {
    const names = [g.t1, g.t2].filter(Boolean).map((rid) => teamIn(s, rid).team);
    return names.length === 2 ? names.join(' v ') : `game ${g.m}`;
  };
  const tb = s.losersBracket || [];
  const tbByM = Object.fromEntries(tb.map((g) => [g.m, g]));
  const slot = (g, side, map = byM) => {
    if (g[side]) return entry(g[side]);
    const from = g[side + 'From'];
    const src = from && map[from.w ?? from.l];
    const tbd = src ? `${from.w != null ? 'Winner' : 'Loser'} of ${gameName(src)}` : 'To be decided';
    return { rosterId: null, tbd, points: 0, starters: [], starterPoints: [] };
  };
  const label = (g) => g.p === 1 ? 'Championship' : g.p === 3 ? 'Third place' : g.p === 5 ? 'Fifth place' : r === maxR - 1 ? 'Semifinal' : r === 1 ? 'First round' : '';
  const inGames = new Set(games.flatMap((g) => [g.t1, g.t2]).filter(Boolean));
  let byes = [];
  if (r === 1) {
    byes = s.bracket.filter((g) => g.r === 2).flatMap((g) => [g.t1From ? null : g.t1, g.t2From ? null : g.t2]).filter((x) => x && !inGames.has(x));
  }
  // Toilet Bowl: Sleeper's losers bracket for the teams that missed the playoffs.
  const tbGames = tb.filter((g) => g.r === r).sort((a, b) => (a.p ?? 0) - (b.p ?? 0) || a.m - b.m);
  const tbMaxR = tb.length ? Math.max(...tb.map((g) => g.r)) : 0;
  const tbIn = new Set(tbGames.flatMap((g) => [g.t1, g.t2]).filter(Boolean));
  const tbByes = r === 1 ? tb.filter((g) => g.r === 2).flatMap((g) => [g.t1From ? null : g.t1, g.t2From ? null : g.t2]).filter((x) => x && !tbIn.has(x)) : [];
  const tbLabel = (g) => g.p === 1 || (r === tbMaxR && g.p == null) ? 'Final' : g.p ? 'Placement game' : r === tbMaxR - 1 ? 'Semifinal' : 'First round';
  const tbCards = tbGames.map((g) => matchupCard(s, wk, [slot(g, 't1', tbByM), slot(g, 't2', tbByM)], final, tbLabel(g), `${s.season}-${wk.week}-t${g.m}`)).join('');
  const inBracket = new Set([...s.bracket, ...tb].flatMap((g) => [g.t1, g.t2, g.w, g.l]).filter(Boolean));
  const undecided = [...games, ...tbGames].some((g) => !g.t1 || !g.t2);
  const out = s.teams.filter((t) => !inGames.has(t.rosterId) && !byes.includes(t.rosterId) && !tbIn.has(t.rosterId) && !tbByes.includes(t.rosterId) && !(undecided && inBracket.has(t.rosterId))).map((t) => t.team);
  const outLabel = (r === 1 || undecided) && !tb.length ? 'Out of the playoffs' : 'No game this week';
  const cards = games.map((g) => matchupCard(s, wk, [slot(g, 't1'), slot(g, 't2')], final, label(g), `${s.season}-${wk.week}-b${g.m}`)).join('');
  const roundName = r === maxR ? 'Final round' : r === maxR - 1 ? 'Semifinals' : 'First round';
  return `
    <section class="block">
      <div class="block-head"><h2>Matchups</h2><p class="hint">Playoffs, ${roundName.toLowerCase()}. ${final ? 'Final scores.' : 'Live scores, updating every minute.'} Tap a matchup to see lineups.</p></div>
      ${weekStrip(s, weeks)}
      <div class="matchups">${cards || '<p class="hint">No playoff games this week.</p>'}</div>
      ${byes.length ? `<p class="hint resting">Bye this week: ${byes.map((rid) => esc(teamIn(s, rid).team)).join(', ')}.</p>` : ''}
      ${tbCards ? `<h3 class="tb-head">Toilet Bowl</h3><p class="hint tb-hint">For the teams that missed the playoffs. On Sleeper the lower score moves on, so the final decides last place.</p><div class="matchups">${tbCards}</div>` : ''}
      ${tbByes.length ? `<p class="hint resting">Toilet Bowl bye: ${tbByes.map((rid) => esc(teamIn(s, rid).team)).join(', ')}.</p>` : ''}
      ${out.length ? `<p class="hint resting">${outLabel}: ${out.map(esc).join(', ')}.</p>` : ''}
    </section>`;
}

function matchupCard(s, wk, pair, final, label = '', keyOverride = '') {
  const [a, b] = pair.length === 2 ? pair : [pair[0], { rosterId: null, points: 0, starters: [], starterPoints: [] }];
  const key = keyOverride || `${s.season}-${wk.week}-${a.matchupId}`;
  const open = ui.open.has(key);
  const win = a.points === b.points ? 0 : a.points > b.points ? 1 : 2;
  const side = (t, isWin) => {
    const tm = t.rosterId ? teamIn(s, t.rosterId) : { team: t.tbd || 'Bye' };
    return `<div class="side${isWin ? ' win' : ''}">${t.rosterId ? avatar(tm.ownerId) : ''}<div class="side-name"><span class="team-name">${esc(tm.team)}</span><span class="mgr">${tm.wins != null ? record(tm) : ''}</span></div><span class="score">${n2(t.points)}</span></div>`;
  };
  return `<article class="mcard${open ? ' open' : ''}">${label ? `<p class="mlabel">${esc(label)}</p>` : ''}
    <button type="button" class="mcard-head" data-open="${esc(key)}" aria-expanded="${open}">
      ${side(a, final && win === 1)}${side(b, final && win === 2)}
    </button>
    ${open ? lineups(a, b) : ''}
  </article>`;
}

function lineups(a, b) {
  const len = Math.max(a.starters.length, b.starters.length);
  const cell = (t, i, right) => {
    const id = t.starters[i];
    if (id == null) return `<div class="lp${right ? ' r' : ''}"></div>`;
    const p = player(id);
    return `<div class="lp${right ? ' r' : ''}"><span class="lp-name">${esc(p.name)}</span><span class="lp-meta">${esc(p.pos)} ${esc(p.team)}</span><span class="lp-pts">${n2(t.starterPoints[i])}</span></div>`;
  };
  let rows = '';
  for (let i = 0; i < len; i++) rows += `<div class="lp-row">${cell(a, i, false)}${cell(b, i, true)}</div>`;
  return `<div class="lineups">${rows}</div>`;
}

function viewPower() {
  const s = cur();
  const pw = D.power;
  if (!pw.rows.length) return emptyState('Power rankings start after week 1.');
  const top = Math.max(...pw.rows.map((r) => r.score));
  return `
    <section class="block">
      <div class="block-head"><h2>Power rankings</h2><p class="hint">Through week ${pw.throughWeek}, regular season.</p></div>
      <ol class="power">
        ${pw.rows
          .map((r) => {
            const t = teamIn(s, r.rosterId);
            const move = r.prevRank ? r.prevRank - r.rank : 0;
            const mv = move > 0 ? `<span class="mv up" title="Up ${move} from last week">▲${move}</span>` : move < 0 ? `<span class="mv down" title="Down ${-move} from last week">▼${-move}</span>` : `<span class="mv same" title="No change">same</span>`;
            return `<li class="prow">
              <span class="prank">${r.rank}</span>
              <div class="pbody">
                <div class="ptop"><div class="team-cell">${avatar(t.ownerId)}<div><span class="team-name">${esc(t.team)}</span><span class="mgr">${r.record} record, ${r.allPlayW}-${r.allPlayG - r.allPlayW} against everyone</span></div></div>${mv}</div>
                <div class="pbar" aria-hidden="true"><span style="width:${(r.score / top) * 100}%"></span></div>
                <div class="pstats"><span>Score <b>${n2(r.score)}</b></span><span>Points for <b>${n2(r.pf)}</b></span><span>Last 3 weeks <b>${n2(r.recent)}</b> a game</span></div>
              </div>
            </li>`;
          })
          .join('')}
      </ol>
      <details class="method">
        <summary>How the rankings are worked out</summary>
        <p>Each team gets a score out of 100, built from Sleeper's scores for every regular-season week:</p>
        <ul>
          <li>35% all-play record: how often your weekly score would beat each of the other 11 teams.</li>
          <li>25% actual win percentage.</li>
          <li>25% total points for, compared with the top scorer.</li>
          <li>15% average score over the last three weeks, compared with the hottest team.</li>
        </ul>
        <p>The arrow shows the move from the rankings one week earlier.</p>
      </details>
    </section>`;
}

function txList() {
  let txs = [];
  for (const s of D.seasons) if (ui.txSeason === 'all' || s.season === ui.txSeason) for (const t of s.transactions) txs.push({ ...t, season: s.season });
  return txs;
}

function txCounts() {
  const counts = {};
  const seasons = D.seasons.map((s) => s.season);
  for (const s of D.seasons) {
    for (const t of s.transactions) {
      const kind = t.type === 'trade' ? 'trade' : t.type === 'waiver' ? 'waiver' : t.type === 'free_agent' ? 'fa' : null;
      if (!kind) continue;
      const owners = [...new Set(t.owners.filter(Boolean))];
      for (const o of owners) {
        const c = (counts[o] ||= { all: { trade: 0, waiver: 0, fa: 0, last: 0 }, by: {} });
        const b = (c.by[s.season] ||= { trade: 0, waiver: 0, fa: 0, last: 0 });
        c.all[kind]++; b[kind]++;
        c.all.last = Math.max(c.all.last, t.at); b.last = Math.max(b.last, t.at);
      }
    }
  }
  return { counts, seasons };
}

function viewTransactions() {
  const { counts, seasons } = txCounts();
  const key = ui.txSeason;
  const owners = Object.keys(D.managers);
  const rows = owners
    .map((o) => ({ o, c: key === 'all' ? counts[o]?.all : counts[o]?.by[key] }))
    .filter((r) => r.c || key === 'all')
    .map((r) => ({ ...r, c: r.c || { trade: 0, waiver: 0, fa: 0, last: 0 } }))
    .filter((r) => key !== 'all' || seasonBy(D.currentSeason).teams.some((t) => t.ownerId === r.o) || r.c.trade + r.c.waiver + r.c.fa > 0)
    .sort((a, b) => b.c.trade - a.c.trade || b.c.trade + b.c.waiver + b.c.fa - (a.c.trade + a.c.waiver + a.c.fa));
  const all = txList()
    .filter((t) => ui.txManager === 'all' || t.owners.includes(ui.txManager))
    .filter((t) => ui.txType === 'all' || (ui.txType === 'adds' ? t.type === 'waiver' || t.type === 'free_agent' : t.type === ui.txType));
  const shown = all.slice(0, ui.txLimit);
  let lastMonth = '';
  const items = shown
    .map((t) => {
      const m = monthKey(t.at);
      const head = m !== lastMonth ? `<li class="tx-month"><h3>${esc(m)}</h3></li>` : '';
      lastMonth = m;
      return head + txItem(t);
    })
    .join('');
  return `
    <section class="block">
      <div class="block-head"><h2>Transactions</h2><p class="hint">Completed trades, waiver claims and free-agent pickups, counted per manager.</p></div>
      <div class="chips" role="group" aria-label="Season">
        <button type="button" class="chip${key === 'all' ? ' on' : ''}" data-txseason="all">All time</button>
        ${seasons.map((y) => `<button type="button" class="chip${key === y ? ' on' : ''}" data-txseason="${y}">${y}</button>`).join('')}
      </div>
      <div class="table-wrap">
        <table class="table txc">
          <thead><tr><th scope="col">Manager</th><th scope="col" class="num">Trades</th><th scope="col" class="num"><span class="lg">Waiver claims</span><span class="sm">Waivers</span></th><th scope="col" class="num"><span class="lg">Free-agent moves</span><abbr class="sm" title="Free-agent moves">FA</abbr></th><th scope="col" class="num">Total</th><th scope="col" class="num hide-sm">Latest move</th></tr></thead>
          <tbody>
            ${rows
              .map(
                (r) => `<tr><td><button type="button" class="linkish team-cell" data-txmanager="${esc(r.o)}">${avatar(r.o)}<div><span class="team-name">${esc(mgr(r.o).name)}</span><span class="mgr">${esc(mgr(r.o).team)}</span></div></button></td>
                <td class="num strong">${r.c.trade}</td><td class="num">${r.c.waiver}</td><td class="num">${r.c.fa}</td><td class="num">${r.c.trade + r.c.waiver + r.c.fa}</td><td class="num hide-sm">${r.c.last ? fmtDate(r.c.last) : ''}</td></tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
    <section class="block">
      <div class="block-head"><h2>Every move</h2><p class="hint">${all.length} ${all.length === 1 ? 'move' : 'moves'}${ui.txManager !== 'all' ? ' involving ' + esc(mgr(ui.txManager).name) : ''}${key === 'all' ? ' since the league began' : ' in ' + esc(key)}.</p></div>
      <div class="filters">
        <label>Manager <select id="txManager"><option value="all">Everyone</option>${owners
          .sort((a, b) => mgr(a).name.localeCompare(mgr(b).name))
          .map((o) => `<option value="${esc(o)}"${ui.txManager === o ? ' selected' : ''}>${esc(mgr(o).name)}</option>`)
          .join('')}</select></label>
        <label>Type <select id="txType">
          <option value="all"${ui.txType === 'all' ? ' selected' : ''}>All moves</option>
          <option value="trade"${ui.txType === 'trade' ? ' selected' : ''}>Trades</option>
          <option value="adds"${ui.txType === 'adds' ? ' selected' : ''}>Waivers and free agents</option>
          <option value="waiver"${ui.txType === 'waiver' ? ' selected' : ''}>Waivers only</option>
          <option value="free_agent"${ui.txType === 'free_agent' ? ' selected' : ''}>Free agents only</option>
          <option value="commissioner"${ui.txType === 'commissioner' ? ' selected' : ''}>Commissioner moves</option>
        </select></label>
      </div>
      ${all.length ? `<ul class="txs">${items}</ul>` : '<p class="hint">No moves match these filters.</p>'}
      ${all.length > shown.length ? `<button type="button" class="more" data-more="1">Show ${Math.min(60, all.length - shown.length)} more</button>` : ''}
    </section>`;
}

const TYPE_LABEL = { trade: 'Trade', waiver: 'Waiver claim', free_agent: 'Free agent', commissioner: 'Commissioner' };

function pickLabel(p, season) {
  const s = seasonBy(season) || cur();
  const orig = teamIn(s, p.orig);
  return `${p.season} round ${p.round} pick${orig.ownerId ? ' (' + esc(mgr(orig.ownerId).name) + "'s)" : ''}`;
}

function txItem(t) {
  const s = seasonBy(t.season);
  const nameOf = (rid) => (rid ? mgr(teamIn(s, rid).ownerId).name : '');
  const pl = (id) => { const p = player(id); return `${esc(p.name)} <span class="lp-meta">${esc(p.pos)}</span>`; };
  let body = '';
  if (t.type === 'trade') {
    body = t.rosters
      .map((rid) => {
        const gets = [
          ...Object.entries(t.adds || {}).filter(([, r]) => r === rid).map(([id]) => pl(id)),
          ...t.picks.filter((p) => p.to === rid).map((p) => pickLabel(p, t.season)),
          ...t.faab.filter((f) => f.to === rid).map((f) => `$${f.amount} FAAB`),
        ];
        return `<div class="tx-side"><span class="tx-who">${esc(nameOf(rid))} gets</span><span>${gets.length ? gets.join(', ') : 'nothing listed'}</span></div>`;
      })
      .join('');
  } else {
    const adds = Object.keys(t.adds || {});
    const drops = Object.keys(t.drops || {});
    body = `<div class="tx-side"><span class="tx-who">${esc(nameOf(t.rosters[0]))}</span><span>${adds.length ? 'Added ' + adds.map(pl).join(', ') : ''}${adds.length && drops.length ? '. ' : ''}${drops.length ? 'Dropped ' + drops.map(pl).join(', ') : ''}${t.type === 'waiver' && t.bid != null ? ` for $${t.bid}` : ''}</span></div>`;
  }
  return `<li class="tx tx-${t.type}"><div class="tx-meta"><span class="tx-type">${TYPE_LABEL[t.type] || t.type}</span><time>${fmtDate(t.at)}</time>${t.week ? `<span class="tx-wk">week ${t.week}, ${esc(t.season)}</span>` : `<span class="tx-wk">${esc(t.season)} offseason</span>`}</div>${body}</li>`;
}

function viewRecords() {
  const r = D.records;
  const s = cur();
  const teamRow = (x, i, showSeason) => {
    const season = seasonBy(x.season) || s;
    const t = teamIn(season, x.rosterId);
    return `<li class="rec-row${i === 0 ? ' first' : ''}"><span class="rec-rank">${i + 1}</span><div class="team-cell">${avatar(t.ownerId)}<div><span class="team-name">${esc(x.team || t.team)}</span><span class="mgr">${esc(mgr(t.ownerId).name)}, week ${x.week}${showSeason ? ' of ' + esc(x.season) : ''}${x.playoff ? ' (playoffs)' : ''}</span></div></div><span class="rec-pts">${n2(x.points)}</span></li>`;
  };
  const playerRow = (x, i) => {
    const p = player(x.player);
    const t = teamIn(s, x.rosterId);
    return `<li class="rec-row${i === 0 ? ' first' : ''}"><span class="rec-rank">${i + 1}</span><div class="team-cell"><div><span class="team-name">${esc(p.name)} <span class="lp-meta">${esc(p.pos)} ${esc(p.team)}</span></span><span class="mgr">Started by ${esc(t.team)}, week ${x.week}</span></div></div><span class="rec-pts">${n2(x.points)}</span></li>`;
  };
  const card = (title, hint, list, fn) => `<section class="rec">
      <h2>${title}</h2><p class="hint">${hint}</p>
      ${list.length ? `<ol class="rec-list">${list.map(fn).join('')}</ol>` : '<p class="hint">Nothing scored yet.</p>'}
    </section>`;
  const firstSeason = D.seasons[D.seasons.length - 1].season;
  return `<div class="records">
    ${card(`Highest team score, ${esc(s.season)}`, 'Best single-week totals this season.', r.topWeekSeason, (x, i) => teamRow(x, i, false))}
    ${card(`Highest player score, ${esc(s.season)}`, 'Best single-week games by a player in a starting lineup.', r.topPlayersSeason, playerRow)}
    ${card('Highest team score, all time', `Every week since ${esc(firstSeason)}, playoffs included.`, r.topWeekAllTime, (x, i) => teamRow(x, i, true))}
  </div>`;
}

function viewHistory() {
  const placeAmt = (place) => (D.payouts.find((p) => p.place === place) || {}).amount;
  const cards = D.seasons
    .map((s) => {
      const done = s.status === 'complete' && s.podium.champion;
      const pod = (rid, place, label) => {
        if (!rid) return '';
        const t = teamIn(s, rid);
        const amt = placeAmt(place);
        return `<div class="pod pod-${place}"><span class="pod-label">${label}</span><div class="team-cell">${avatar(t.ownerId)}<div><span class="team-name">${esc(t.team)}</span><span class="mgr">${esc(mgr(t.ownerId).name)}</span></div></div>${amt && s.season === D.currentSeason ? `<span class="pod-amt">${money(amt)}</span>` : ''}</div>`;
      };
      return `<article class="season">
        <h2 class="season-yr">${esc(s.season)}</h2>
        ${done ? `${pod(s.podium.champion, 1, 'Champion')}${pod(s.podium.runnerUp, 2, 'Runner-up')}${pod(s.podium.third, 3, 'Third place')}` : `<p class="hint">Playoffs are on. The champion takes ${money(placeAmt(1) || 0)}.</p>`}
      </article>`;
    })
    .join('');
  const titles = {};
  for (const s of D.seasons) if (s.status === 'complete' && s.podium.champion) { const o = teamIn(s, s.podium.champion).ownerId; (titles[o] ||= []).push(s.season); }
  const tl = Object.entries(titles).sort((a, b) => b[1].length - a[1].length);
  return `
    <section class="block">
      <div class="block-head"><h2>Past winners</h2><p class="hint">From each season's playoff bracket on Sleeper.</p></div>
      ${tl.length ? `<ul class="titles">${tl.map(([o, yrs]) => `<li>${avatar(o)}<span class="team-name">${esc(mgr(o).name)}</span><span class="title-count">${yrs.length} ${yrs.length === 1 ? 'title' : 'titles'}</span><span class="mgr">${yrs.join(', ')}</span></li>`).join('')}</ul>` : ''}
      <div class="seasons">${cards}</div>
    </section>`;
}

function emptyState(msg) {
  return `<p class="hint empty">${esc(msg)}</p>`;
}

// ---------- routing ----------
const VIEWS = { standings: viewStandings, matchups: viewMatchups, power: viewPower, transactions: viewTransactions, records: viewRecords, history: viewHistory };
function route() {
  const name = (location.hash.replace(/^#\/?/, '') || 'standings').split('/')[0];
  return VIEWS[name] ? name : 'standings';
}
function render() {
  const name = route();
  document.querySelectorAll('[data-tab]').forEach((a) => (a.dataset.tab === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  if (!D) return;
  view.innerHTML = VIEWS[name]();
  // Keep the chosen week in view on narrow screens.
  const strip = view.querySelector('.weeks');
  const on = strip && strip.querySelector('.wk.on');
  if (on) strip.scrollLeft = Math.max(0, on.offsetLeft - strip.offsetLeft - strip.clientWidth / 2 + on.offsetWidth / 2);
}

window.addEventListener('hashchange', () => { render(); window.scrollTo({ top: 0 }); });

view.addEventListener('click', (e) => {
  const el = e.target.closest('[data-week],[data-open],[data-txseason],[data-txmanager],[data-more]');
  if (!el) return;
  if (el.dataset.week) ui.week = Number(el.dataset.week);
  if (el.dataset.open) ui.open.has(el.dataset.open) ? ui.open.delete(el.dataset.open) : ui.open.add(el.dataset.open);
  if (el.dataset.txseason) { ui.txSeason = el.dataset.txseason; ui.txLimit = 60; }
  if (el.dataset.txmanager) { ui.txManager = el.dataset.txmanager; ui.txLimit = 60; }
  if (el.dataset.more) ui.txLimit += 60;
  const y = window.scrollY;
  render();
  window.scrollTo({ top: y });
  if (el.dataset.txmanager) document.getElementById('txManager')?.scrollIntoView({ block: 'center' });
});
view.addEventListener('change', (e) => {
  if (e.target.id === 'txManager') ui.txManager = e.target.value;
  else if (e.target.id === 'txType') ui.txType = e.target.value;
  else return;
  ui.txLimit = 60;
  const y = window.scrollY;
  render();
  window.scrollTo({ top: y });
});

// ---------- loading ----------
let loading = false;
async function load() {
  if (loading) return;
  loading = true;
  try {
    const r = await fetch('/api/league', { cache: 'no-cache' });
    if (!r.ok) throw new Error('bad status');
    D = await r.json();
    try { localStorage.setItem('degenz-last', JSON.stringify(D)); } catch {}
    statusEl.textContent = `Updated ${fmtTime(D.generatedAt)}`;
    statusEl.classList.remove('stale');
    render();
  } catch {
    if (!D) {
      try { D = JSON.parse(localStorage.getItem('degenz-last')); } catch {}
      if (D) { render(); statusEl.textContent = `Couldn't reach Sleeper. Showing data from ${fmtTime(D.generatedAt)}.`; }
      else view.innerHTML = emptyState("Couldn't reach Sleeper just now. Reload the page in a minute.");
    } else statusEl.textContent = `Couldn't refresh. Last update ${fmtTime(D.generatedAt)}.`;
    statusEl.classList.add('stale');
  } finally {
    loading = false;
  }
}

render();
load();
setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && D && Date.now() - new Date(D.generatedAt) > 60000) load(); });
