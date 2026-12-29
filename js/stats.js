// =====================================================================
//  Statistiques individuelles, par duo et sur la durée.
//  Module pur : prend les listes de joueurs / parties / donnes.
// =====================================================================
import { gameTotals, scoreHand, bidValue, teamOf } from './scoring.js';

/**
 * Joueurs à qui une prise est attribuée.
 * Prise solo : le preneur seul. Prise partagée (le partenaire avait aussi annoncé) : les deux.
 */
export function contractors(h, teams) {
  if (!h.taker) return [];
  if (!h.shared) return [h.taker];
  const team = teams.find((t) => t.includes(h.taker)) || [h.taker];
  return [...team];
}

const pct = (num, den) => (den > 0 ? (100 * num) / den : null);

/**
 * Points faits par l'attaque sur une donne jouée : ses points de cartes + sa belote
 * (on annonce en sachant qu'on l'a), plafonnés à 160, la plus haute annonce chiffrée
 * (un capot vaut donc 160). Indépendants de la façon de compter.
 * Exemple : 110 annoncé, 90 + belote = 110 faits → avance 0 ; 130 faits → +20.
 * L'écart à l'annonce n'a de sens que pour les annonces chiffrées (80 à 160),
 * pas pour capot / générale annoncés.
 */
export function handPoints(row) {
  const d = row.detail;
  const done = Math.min(d.p + d.b_a, 160);
  const scorable = !d.announcedCapot && d.A <= 160;
  return { done, gap: scorable ? done - d.A : null };
}
const mean = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null);

/** Regroupe les donnes par partie, triées dans l'ordre de jeu. */
export function handsByGame(hands) {
  const map = new Map();
  for (const h of hands) {
    if (!map.has(h.gameId)) map.set(h.gameId, []);
    map.get(h.gameId).push(h);
  }
  for (const list of map.values()) list.sort((x, y) => (x.idx ?? 0) - (y.idx ?? 0) || (x.createdAt ?? 0) - (y.createdAt ?? 0));
  return map;
}

/** Résultat calculé de chaque partie (totaux + gagnant). */
export function evaluateGames(games, hands) {
  const byGame = handsByGame(hands);
  return games.map((g) => {
    const hs = byGame.get(g.id) || [];
    const res = gameTotals(hs, g.teams, g.rules);
    return { game: g, hands: hs, ...res, finished: res.winner !== null };
  });
}

function emptyStats(id) {
  return {
    id,
    games: 0, wins: 0, losses: 0, winPct: null, lossPct: null,
    handsPlayed: 0, handsDealt: 0, takeRate: null,
    takes: 0, takesMade: 0, takesFailed: 0, takeMadePct: null, takeFailPct: null,
    soloTakes: 0, soloMade: 0, soloPct: null,
    sharedTakes: 0, sharedMade: 0, sharedPct: null,
    avgPointsMade: null, avgBid: null, avgBidMade: null,
    capots: 0, capotsAnnounced: 0, generales: 0,
    coinches: 0, coinchesWon: 0, coinchePct: null,
    surcoinches: 0, surcoinchesWon: 0, surcoinchePct: null,
    belotes: 0,
    defenses: 0, defensesWon: 0, defensePct: null,
    avgMargin: null, avgMiss: null,
    favSuit: null, suitCounts: {},
    streak: 0, bestStreak: 0,
    partners: {}, opponents: {},
    bestPartner: null, nemesis: null,
    timeline: [],      // [{t, winPct, takePct}] après chaque partie terminée
    _made: [], _bids: [], _bidsMade: [], _margin: [], _miss: [],
  };
}

/**
 * Calcule toutes les statistiques.
 * @returns {Map<string, object>} id joueur → stats
 */
export function computeStats(players, games, hands, { minGamesForDuo = 2 } = {}) {
  const S = new Map(players.map((p) => [p.id, emptyStats(p.id)]));
  const get = (id) => S.get(id);

  const evaluated = evaluateGames(games, hands)
    .sort((a, b) => (a.game.startedAt ?? 0) - (b.game.startedAt ?? 0));

  for (const ev of evaluated) {
    const { game, hands: hs, rows } = ev;
    const teams = game.teams;
    const all = [...teams[0], ...teams[1]];

    // ---- Statistiques par donne (toutes parties, même en cours) ----
    rows.forEach((row) => {
      const h = row.hand;
      // Donnes distribuées (y compris « tous passent ») : base du % de prises
      for (const pid of all) if (get(pid)) get(pid).handsDealt++;
      if (h.passed) return;
      for (const pid of all) if (get(pid)) get(pid).handsPlayed++;

      const att = row.attack;
      // Prise : attribuée au preneur seul (solo) ou aux deux partenaires (partagée)
      for (const pid of contractors(h, teams)) {
        const tk = get(pid);
        if (!tk) continue;
        tk.takes++;
        if (h.shared) { tk.sharedTakes++; if (row.made) tk.sharedMade++; }
        else { tk.soloTakes++; if (row.made) tk.soloMade++; }
        // Annonce, couleur et capot annoncé : la dernière annonce de l'équipe, comptée pour
        // le preneur et, si la prise est partagée, pour son partenaire aussi (même annonce pour les deux).
        if (h.bid === 'capot') tk.capotsAnnounced++;
        tk.suitCounts[h.suit] = (tk.suitCounts[h.suit] || 0) + 1;
        const hp = handPoints(row);
        if (hp.gap !== null) tk._bids.push(bidValue(h.bid));   // annonces chiffrées (80 à 160)
        if (row.made) {
          tk.takesMade++;
          if (h.capot) tk.capots++;
          // Points faits, annonce des réussis et avance : mêmes donnes (capot et générale annoncés exclus),
          // donc annonce moyenne des réussis + avance = points faits moyens.
          if (hp.gap !== null) { tk._made.push(hp.done); tk._bidsMade.push(bidValue(h.bid)); tk._margin.push(hp.gap); }
        } else {
          tk.takesFailed++;
          if (hp.gap !== null) tk._miss.push(-hp.gap);     // points qui ont manqué
        }
      }
      // La générale est un exploit individuel : elle reste au preneur
      if (row.made && h.bid === 'generale' && get(h.taker)) get(h.taker).generales++;
      // Défenseurs : chute infligée ?
      for (const pid of teams[1 - att]) {
        const s = get(pid);
        if (!s) continue;
        s.defenses++;
        if (!row.made) s.defensesWon++;
      }
      // Contre réussi = le contrat adverse chute ; surcontre réussi = le contrat passe
      if (h.coincheBy && get(h.coincheBy)) {
        const s = get(h.coincheBy);
        s.coinches++;
        if (!row.made) s.coinchesWon++;
      }
      if (h.surcoincheBy && get(h.surcoincheBy)) {
        const s = get(h.surcoincheBy);
        s.surcoinches++;
        if (row.made) s.surcoinchesWon++;
      }
      if (h.beloteBy && get(h.beloteBy) && h.suit !== 'SA') get(h.beloteBy).belotes++;
    });

    // ---- Statistiques par partie (parties terminées uniquement) ----
    if (!ev.finished) continue;
    const t = game.finishedAt ?? game.startedAt ?? 0;
    for (let ti = 0; ti < 2; ti++) {
      const won = ev.winner === ti;
      for (const pid of teams[ti]) {
        const s = get(pid);
        if (!s) continue;
        s.games++;
        if (won) { s.wins++; s.streak = Math.max(1, s.streak + 1); }
        else { s.losses++; s.streak = Math.min(-1, s.streak - 1); }
        s.bestStreak = Math.max(s.bestStreak, s.streak);
        const partner = teams[ti].find((x) => x !== pid);
        bump(s.partners, partner, won);
        for (const opp of teams[1 - ti]) bump(s.opponents, opp, won);
        s.timeline.push({
          t,
          gameId: game.id,
          won,
          winPct: pct(s.wins, s.games),
          takePct: pct(s.takesMade, s.takes),
        });
      }
    }
  }

  // ---- Finalisation ----
  for (const s of S.values()) {
    s.winPct = pct(s.wins, s.games);
    s.lossPct = pct(s.losses, s.games);
    s.takeMadePct = pct(s.takesMade, s.takes);
    s.takeFailPct = pct(s.takesFailed, s.takes);
    s.takeRate = pct(s.takes, s.handsDealt);
    s.soloPct = pct(s.soloMade, s.soloTakes);
    s.sharedPct = pct(s.sharedMade, s.sharedTakes);
    s.avgPointsMade = mean(s._made);
    s.avgBid = mean(s._bids);
    s.avgBidMade = mean(s._bidsMade);
    s.avgMargin = mean(s._margin);
    s.avgMiss = mean(s._miss);
    s.coinchePct = pct(s.coinchesWon, s.coinches);
    s.surcoinchePct = pct(s.surcoinchesWon, s.surcoinches);
    s.defensePct = pct(s.defensesWon, s.defenses);
    const suits = Object.entries(s.suitCounts).sort((a, b) => b[1] - a[1]);
    s.favSuit = suits.length ? suits[0][0] : null;
    s.bestPartner = pickDuo(s.partners, minGamesForDuo, 'max');
    s.nemesis = pickDuo(s.opponents, minGamesForDuo, 'min');
    delete s._made; delete s._bids; delete s._bidsMade; delete s._margin; delete s._miss;
  }
  return S;
}

function bump(obj, id, won) {
  if (!id) return;
  obj[id] ??= { games: 0, wins: 0 };
  obj[id].games++;
  if (won) obj[id].wins++;
}

/** Meilleur partenaire (taux max) ou bête noire (taux min), à partir de N parties. */
function pickDuo(obj, minGames, mode) {
  const list = Object.entries(obj)
    .filter(([, v]) => v.games >= minGames)
    .map(([id, v]) => ({ id, ...v, winPct: pct(v.wins, v.games) }));
  if (!list.length) return null;
  list.sort((a, b) => (mode === 'max' ? b.winPct - a.winPct : a.winPct - b.winPct) || b.games - a.games);
  return list[0];
}

/** Statistiques de tous les duos (paires de partenaires) du groupe. */
export function computeDuos(games, hands) {
  const duos = new Map();
  for (const ev of evaluateGames(games, hands)) {
    if (!ev.finished) continue;
    ev.game.teams.forEach((team, ti) => {
      const key = [...team].sort().join('|');
      const d = duos.get(key) ?? { ids: [...team].sort(), games: 0, wins: 0 };
      d.games++;
      if (ev.winner === ti) d.wins++;
      duos.set(key, d);
    });
  }
  return [...duos.values()].map((d) => ({ ...d, winPct: pct(d.wins, d.games) }));
}

/** Identifiant d'un duo : les deux joueurs, toujours dans le même ordre. */
export const pairId = (team) => [...team].sort().join('~');
export const pairIds = (id) => id.split('~');

/**
 * Réécrit parties et donnes en remplaçant chaque équipe par un seul « joueur », le duo.
 * computeStats donne alors les stats des duos avec les mêmes règles que pour les joueurs :
 * une prise compte une fois pour le duo, que l'un ou les deux partenaires aient annoncé.
 */
export function asDuos(games, hands) {
  const map = new Map();
  const ids = new Set();
  const g2 = games.map((g) => {
    const duos = g.teams.map(pairId);
    duos.forEach((d) => ids.add(d));
    map.set(g.id, (pid) => (pid ? duos[g.teams.findIndex((t) => t.includes(pid))] ?? null : pid));
    return { ...g, teams: duos.map((d) => [d]) };
  });
  const h2 = hands.filter((h) => map.has(h.gameId)).map((h) => {
    const D = map.get(h.gameId);
    return { ...h, taker: D(h.taker), coincheBy: D(h.coincheBy), surcoincheBy: D(h.surcoincheBy), beloteBy: D(h.beloteBy) };
  });
  return { games: g2, hands: h2, ids: [...ids] };
}

/** Statistiques d'une partie en cours, joueur par joueur. */
export function gameStats(game, hands) {
  const out = {};
  for (const pid of [...game.teams[0], ...game.teams[1]]) {
    out[pid] = { takes: 0, made: 0, shared: 0, coinches: 0, coinchesWon: 0, belotes: 0, points: 0, dealt: 0 };
  }
  for (const h of hands) {
    for (const t of Object.values(out)) t.dealt++;
    if (h.passed) continue;
    const r = scoreHand(h, game.teams, game.rules);
    for (const pid of contractors(h, game.teams)) {
      const t = out[pid];
      if (!t) continue;
      t.takes++;
      if (h.shared) t.shared++;
      if (r.made) { t.made++; t.points += Math.min(r.detail.p + r.detail.b_a, 160); }   // points faits (belote comprise, max 160)
    }
    if (h.coincheBy && out[h.coincheBy]) {
      out[h.coincheBy].coinches++;
      if (!r.made) out[h.coincheBy].coinchesWon++;
    }
    if (h.beloteBy && out[h.beloteBy] && h.suit !== 'SA') out[h.beloteBy].belotes++;
  }
  return out;
}

export { teamOf };

// =====================================================================
//  Évolution dans le temps (écran Graphiques)
//  Après chaque partie TERMINÉE (ordre chronologique), on prend une
//  « photo » des statistiques cumulées de chacun des 4 joueurs.
// =====================================================================
export const TIMELINE_STATS = [
  { key: 'winPct', label: '% de victoires', unit: '%' },
  { key: 'takePct', label: '% de prises réussies (solo + partagées)', unit: '%' },
  { key: 'takeRate', label: '% de prises sur les donnes jouées', unit: '%' },
  { key: 'soloPct', label: '% de prises solo réussies', unit: '%' },
  { key: 'sharedPct', label: '% de prises partagées réussies', unit: '%' },
  { key: 'coinchePct', label: '% de contres réussis', unit: '%' },
  { key: 'defensePct', label: '% de chutes infligées en défense', unit: '%' },
  { key: 'avgPoints', label: 'Points faits moyens (contrats réussis)', unit: 'pts' },
  { key: 'avgMargin', label: 'Avance sur l\'annonce (contrats réussis)', unit: 'pts' },
  { key: 'avgMiss', label: 'Points manquants (contrats chutés)', unit: 'pts' },
  { key: 'avgBid', label: 'Annonce moyenne', unit: 'pts' },
  { key: 'games', label: 'Parties jouées', unit: '' },
  { key: 'wins', label: 'Parties gagnées', unit: '' },
  { key: 'takes', label: 'Prises tentées', unit: '' },
  { key: 'takesMade', label: 'Prises réussies', unit: '' },
  { key: 'sharedTakes', label: 'Prises partagées', unit: '' },
  { key: 'coinchesWon', label: 'Contres réussis', unit: '' },
  { key: 'belotes', label: 'Belotes', unit: '' },
  { key: 'capots', label: 'Capots', unit: '' },
];

/**
 * @returns {{ points: {gameId, t, players: string[]}[], series: Object<string, (object|null)[]> }}
 *   series[pid][k] = statistiques cumulées du joueur après la k-ième partie terminée du groupe,
 *   ou null s'il n'avait encore joué aucune partie terminée.
 */
export function timeline(players, games, hands) {
  const acc = Object.fromEntries(players.map((p) => [p.id, {
    games: 0, wins: 0, takes: 0, takesMade: 0, made: [], bids: [], margin: [], miss: [],
    soloTakes: 0, soloMade: 0, sharedTakes: 0, sharedMade: 0,
    coinches: 0, coinchesWon: 0, defenses: 0, defensesWon: 0, belotes: 0, capots: 0, seen: false, handsDealt: 0,
  }]));
  // Parties terminées dans l'ordre, puis les parties en cours (point « en direct »)
  const all = evaluateGames(games, hands);
  const evaluated = [
    ...all.filter((e) => e.finished)
      .sort((a, b) => (a.game.finishedAt ?? a.game.startedAt ?? 0) - (b.game.finishedAt ?? b.game.startedAt ?? 0)),
    ...all.filter((e) => !e.finished && e.rows.some((r) => !r.hand.passed))
      .sort((a, b) => (a.game.startedAt ?? 0) - (b.game.startedAt ?? 0)),
  ];
  const points = [];
  const series = Object.fromEntries(players.map((p) => [p.id, []]));

  for (const ev of evaluated) {
    const { game, rows } = ev;
    const teams = game.teams;
    for (const row of rows) {
      const h = row.hand;
      for (const pid of teams.flat()) if (acc[pid]) acc[pid].handsDealt++;
      if (h.passed) continue;
      for (const pid of contractors(h, teams)) {
        const tk = acc[pid];
        if (!tk) continue;
        tk.takes++;
        if (h.shared) { tk.sharedTakes++; if (row.made) tk.sharedMade++; }
        else { tk.soloTakes++; if (row.made) tk.soloMade++; }
        const hp = handPoints(row);
        if (hp.gap !== null) tk.bids.push(bidValue(h.bid));   // même annonce pour les deux partenaires
        if (row.made) { tk.takesMade++; if (hp.gap !== null) { tk.made.push(hp.done); tk.margin.push(hp.gap); } if (h.capot) tk.capots++; }
        else if (hp.gap !== null) tk.miss.push(-hp.gap);
      }
      for (const pid of teams[1 - row.attack]) {
        if (!acc[pid]) continue;
        acc[pid].defenses++;
        if (!row.made) acc[pid].defensesWon++;
      }
      if (h.coincheBy && acc[h.coincheBy]) {
        acc[h.coincheBy].coinches++;
        if (!row.made) acc[h.coincheBy].coinchesWon++;
      }
      if (h.beloteBy && acc[h.beloteBy] && h.suit !== 'SA') acc[h.beloteBy].belotes++;
    }
    teams.forEach((team, ti) => team.forEach((pid) => {
      if (!acc[pid]) return;
      acc[pid].seen = true;
      if (!ev.finished) return;            // partie en cours : pas encore de victoire/défaite
      acc[pid].games++;
      if (ev.winner === ti) acc[pid].wins++;
    }));
    points.push({ gameId: game.id, t: game.finishedAt ?? game.startedAt, players: teams.flat(), live: !ev.finished });
    for (const p of players) {
      const a = acc[p.id];
      series[p.id].push(!a.seen ? null : {
        games: a.games, wins: a.wins, takes: a.takes, takesMade: a.takesMade,
        coinchesWon: a.coinchesWon, belotes: a.belotes, capots: a.capots,
        winPct: pct(a.wins, a.games),
        takePct: pct(a.takesMade, a.takes),
        takeRate: pct(a.takes, a.handsDealt),
        soloPct: pct(a.soloMade, a.soloTakes),
        sharedPct: pct(a.sharedMade, a.sharedTakes),
        sharedTakes: a.sharedTakes,
        coinchePct: pct(a.coinchesWon, a.coinches),
        defensePct: pct(a.defensesWon, a.defenses),
        avgPoints: mean(a.made),
        avgMargin: mean(a.margin),
        avgMiss: mean(a.miss),
        avgBid: mean(a.bids),
      });
    }
  }
  return { points, series };
}
