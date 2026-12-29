import test from 'node:test';
import assert from 'node:assert/strict';
import { computeStats, computeDuos, gameStats, asDuos, pairId } from '../js/stats.js';

const players = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id }));
const rules = { target: 300 };
const games = [
  { id: 'g1', teams: [['a', 'b'], ['c', 'd']], rules, startedAt: 1, finishedAt: 2 },
  { id: 'g2', teams: [['a', 'c'], ['b', 'd']], rules, startedAt: 3, finishedAt: 4 },
];
const hands = [
  // g1 : a prend 100, fait 104 → réussi 200|60 ; puis c prend 120 contré par a, chute → 280|0
  { gameId: 'g1', idx: 0, taker: 'a', bid: 100, suit: 'H', attackPoints: 104 },
  { gameId: 'g1', idx: 1, taker: 'c', bid: 120, suit: 'S', attackPoints: 80, coincheBy: 'a' },
  // → totaux g1 : 200+400=600 | 60 → a/b gagnent
  // g2 : b prend 80 cœur, belote b, fait 70 → 90 ≥ 80 réussi : 80+70+20=170 | 90
  { gameId: 'g2', idx: 0, taker: 'b', bid: 80, suit: 'H', attackPoints: 70, beloteBy: 'b' },
  { gameId: 'g2', idx: 1, taker: 'd', bid: 'capot', suit: 'C', capot: true },
  // d capot : 250+160 = 410 → b/d : 580 | a/c : 90 → b/d gagnent
];

test('stats individuelles', () => {
  const S = computeStats(players, games, hands, { minGamesForDuo: 1 });
  const a = S.get('a');
  assert.equal(a.games, 2);
  assert.equal(a.wins, 1);
  assert.equal(a.winPct, 50);
  assert.equal(a.takes, 1);
  assert.equal(a.takesMade, 1);
  assert.equal(a.avgPointsMade, 104);            // points faits, pas les points marqués
  assert.equal(a.avgMargin, 4);                  // 104 − 100
  assert.equal(a.avgMiss, null);
  assert.equal(a.coinches, 1);
  assert.equal(a.coinchesWon, 1);
  const b = S.get('b');
  assert.equal(b.wins, 2);
  assert.equal(b.belotes, 1);
  assert.equal(b.avgPointsMade, 90);             // 70 + 20 de belote
  assert.equal(b.avgMargin, 10);                 // 90 − 80
  assert.equal(b.streak, 2);
  const d = S.get('d');
  assert.equal(d.capots, 1);
  assert.equal(d.capotsAnnounced, 1);
  assert.equal(d.avgPointsMade, null);           // capot annoncé : exclu des points faits, de l'annonce et de l'écart
  assert.equal(d.avgMargin, null);
  assert.equal(S.get('c').avgMiss, 40);          // 120 annoncé, 80 faits
  assert.equal(d.avgBid, null);           // capot exclu de l'annonce moyenne
  const c = S.get('c');
  assert.equal(c.takesFailed, 1);
  assert.equal(c.takeFailPct, 100);
  assert.equal(b.bestPartner.id === 'a' || b.bestPartner.id === 'd', true);
});

test('duos', () => {
  const duos = computeDuos(games, hands);
  const ab = duos.find((d) => d.ids.join() === 'a,b');
  assert.equal(ab.wins, 1);
  assert.equal(duos.length, 4);
});

test('stats de partie', () => {
  const gs = gameStats(games[0], hands.filter((h) => h.gameId === 'g1'));
  assert.equal(gs.a.takes, 1);
  assert.equal(gs.a.coinchesWon, 1);
  assert.equal(gs.c.made, 0);
});

test('évolution : la dernière photo = stats des parties terminées', async () => {
  const { timeline } = await import('../js/stats.js');
  const tl = timeline(players, games, hands);
  assert.equal(tl.points.length, 2);
  assert.equal(tl.series.a[0].winPct, 100);      // a gagne g1
  assert.equal(tl.series.a[1].winPct, 50);       // puis perd g2
  assert.equal(tl.series.b[1].belotes, 1);
  assert.equal(tl.series.d[0].takes, 0);
  assert.equal(tl.series.d[1].capots, 1);
  const S = computeStats(players, games, hands);
  for (const id of ['a', 'b', 'c', 'd']) {
    assert.equal(tl.series[id][1].winPct, S.get(id).winPct);
    assert.equal(tl.series[id][1].takePct, S.get(id).takeMadePct);
  }
});

test('prise partagée : comptée pour les deux partenaires', () => {
  const g = [{ id: 'g', teams: [['a', 'b'], ['c', 'd']], rules: { target: 2000 }, startedAt: 1 }];
  const hs = [
    // b dit 110 après a (prise partagée), réussie : 110 + 120 = 230
    { gameId: 'g', idx: 0, taker: 'b', shared: true, bid: 110, suit: 'H', attackPoints: 118 },
    // a seul, 80, chuté
    { gameId: 'g', idx: 1, taker: 'a', bid: 80, suit: 'S', attackPoints: 60 },
  ];
  const S = computeStats(players, g, hs);
  const a = S.get('a'), b = S.get('b');
  assert.deepEqual([a.takes, a.takesMade, a.soloTakes, a.soloMade, a.sharedTakes, a.sharedMade], [2, 1, 1, 0, 1, 1]);
  assert.deepEqual([b.takes, b.takesMade, b.soloTakes, b.sharedTakes], [1, 1, 0, 1]);
  assert.equal(a.avgPointsMade, 118);
  assert.equal(a.avgMargin, 8);                  // 118 − 110 (prise partagée)
  assert.equal(a.avgMiss, 20);                   // 80 annoncé, 60 faits
  assert.equal(b.sharedPct, 100);
  assert.equal(a.soloPct, 0);
  assert.equal(S.get('c').takes, 0);
  assert.equal(a.avgBid, 95);                    // prise partagée : l'annonce de 110 compte aussi pour a → (110 + 80) / 2
  assert.equal(a.avgBidMade, 110);
  assert.equal(a.avgBidMade + a.avgMargin, a.avgPointsMade);   // 110 + 8 = 118
  assert.equal(b.avgBid, 110);
  const gs = gameStats(g[0], hs);
  assert.deepEqual([gs.a.takes, gs.a.made, gs.a.shared], [2, 1, 1]);
});

test('évolution : la partie en cours apparaît comme point « en direct »', async () => {
  const { timeline } = await import('../js/stats.js');
  const running = { id: 'g3', teams: [['a', 'b'], ['c', 'd']], rules: { target: 2000 }, startedAt: 5 };
  const hs = [...hands, { gameId: 'g3', idx: 0, taker: 'c', bid: 80, suit: 'H', attackPoints: 90 }];
  const tl = timeline(players, [...games, running], hs);
  assert.equal(tl.points.length, 3);
  assert.equal(tl.points[2].live, true);
  assert.equal(tl.series.c[2].takes, 2);          // la prise en cours est comptée
  assert.equal(tl.series.c[2].games, 2);          // mais pas encore la partie
});

test('% de prises sur les donnes jouées (donnes passées comprises)', () => {
  const g = [{ id: 'g', teams: [['a', 'b'], ['c', 'd']], rules: { target: 2000 }, startedAt: 1 }];
  const hs = [
    { gameId: 'g', idx: 0, taker: 'a', bid: 80, suit: 'H', attackPoints: 90 },
    { gameId: 'g', idx: 1, passed: true },
    { gameId: 'g', idx: 2, taker: 'c', bid: 80, suit: 'H', attackPoints: 90 },
    { gameId: 'g', idx: 3, taker: 'a', bid: 90, suit: 'S', attackPoints: 100 },
  ];
  const S = computeStats(players, g, hs);
  assert.equal(S.get('a').handsDealt, 4);
  assert.equal(S.get('a').takeRate, 50);          // 2 prises / 4 donnes
  assert.equal(S.get('b').takeRate, 0);
  assert.equal(gameStats(g[0], hs).a.dealt, 4);
});

test('points faits et écart identiques quelle que soit la façon de compter', () => {
  const mk = (scoring) => [{ id: 'g', teams: [['a', 'b'], ['c', 'd']], rules: { target: 2000, scoring }, startedAt: 1 }];
  const hs = [
    { gameId: 'g', idx: 0, taker: 'a', bid: 100, suit: 'H', attackPoints: 85, beloteBy: 'a' },   // 85 + 20 = 105 faits, +5
    { gameId: 'g', idx: 1, taker: 'a', bid: 120, suit: 'S', attackPoints: 90 },                  // chuté de 30
  ];
  for (const mode of ['classique', 'annonce']) {
    const a = computeStats(players, mk(mode), hs).get('a');
    assert.deepEqual([a.avgPointsMade, a.avgMargin, a.avgMiss], [105, 5, 30], mode);
  }
});

test('annonce : la même pour les deux partenaires si la prise est partagée, rien pour le partenaire sinon', () => {
  const g = [{ id: 'g', teams: [['a', 'b'], ['c', 'd']], rules: { target: 2000 }, startedAt: 1 }];
  const hs = [
    { gameId: 'g', idx: 0, taker: 'b', bid: 120, suit: 'H', attackPoints: 130 },                 // b seul : pas pour a
    { gameId: 'g', idx: 1, taker: 'b', shared: true, bid: 100, suit: 'S', attackPoints: 125 },   // partagée : 100 pour a et b
    { gameId: 'g', idx: 2, taker: 'a', bid: 90, suit: 'S', attackPoints: 100, capot: false },     // a seul
  ];
  const S = computeStats(players, g, hs);
  const a = S.get('a'), b = S.get('b');
  assert.deepEqual([a.takes, a.avgBid, a.avgBidMade, a.avgPointsMade, a.avgMargin], [2, 95, 95, 112.5, 17.5]);
  assert.deepEqual([b.takes, b.avgBid], [2, 110]);
  for (const x of [a, b]) assert.equal(x.avgBidMade + x.avgMargin, x.avgPointsMade);
  assert.equal(a.favSuit, 'S');
});

test('points faits : belote comprise, plafonnés à 160 (capot)', () => {
  const g = [{ id: 'g', teams: [['a', 'b'], ['c', 'd']], rules: { target: 9999 }, startedAt: 1 }];
  const run = (h) => computeStats(players, g, [{ gameId: 'g', idx: 0, taker: 'a', suit: 'H', ...h }]).get('a');
  let a = run({ bid: 100, capot: true, beloteBy: 'a' });            // capot belotté non annoncé
  assert.deepEqual([a.avgPointsMade, a.avgMargin], [160, 60]);
  a = run({ bid: 110, attackPoints: 90, beloteBy: 'a' });           // 90 + belote = 110 : pile l'annonce
  assert.deepEqual([a.avgPointsMade, a.avgMargin], [110, 0]);
  a = run({ bid: 140, attackPoints: 150, beloteBy: 'a' });          // 150 + 20 = 170 → 160 au plus
  assert.deepEqual([a.avgPointsMade, a.avgMargin], [160, 20]);
  a = run({ bid: 140, attackPoints: 115, beloteBy: 'a' });          // chuté : 115 + 20 = 135 → manque 5
  assert.equal(a.avgMiss, 5);
});

test('duos : mêmes stats que les joueurs, chaque prise comptée une fois', () => {
  const gs = [
    { id: 'g', teams: [['b', 'a'], ['c', 'd']], rules: { target: 300 }, startedAt: 1 },
    { id: 'x', teams: [['a', 'c'], ['b', 'd']], rules: { target: 9999 }, startedAt: 2 },
  ];
  const hs = [
    { gameId: 'g', idx: 0, taker: 'a', bid: 100, suit: 'H', attackPoints: 130 },                 // a seul, réussi (+30)
    { gameId: 'g', idx: 1, taker: 'b', shared: true, bid: 120, suit: 'S', attackPoints: 100 },   // les deux, chuté de 20
    { gameId: 'g', idx: 2, taker: 'c', bid: 90, suit: 'S', attackPoints: 60, coincheBy: 'b', beloteBy: 'a' },   // contré par b, chute
    { gameId: 'x', idx: 0, taker: 'a', bid: 80, suit: 'S', attackPoints: 90 },                   // autre duo
  ];
  const { games: g2, hands: h2, ids } = asDuos(gs, hs);
  assert.deepEqual([...ids].sort(), ['a~b', 'a~c', 'b~d', 'c~d']);
  const S = computeStats(ids.map((id) => ({ id })), g2, h2);
  const ab = S.get(pairId(['b', 'a']));
  assert.deepEqual([ab.games, ab.wins, ab.handsDealt, ab.takes, ab.takesMade], [1, 1, 3, 2, 1]);
  assert.deepEqual([ab.soloTakes, ab.soloMade, ab.sharedTakes, ab.sharedMade], [1, 1, 1, 0]);
  assert.deepEqual([ab.avgBid, ab.avgMargin, ab.avgMiss], [110, 30, 20]);
  assert.deepEqual([ab.coinchesWon, ab.defensesWon, ab.belotes], [1, 1, 1]);
  assert.deepEqual(ab.opponents, { 'c~d': { games: 1, wins: 1 } });
  // mêmes victoires que le calcul existant des meilleurs duos
  for (const d of computeDuos(gs, hs)) assert.equal(S.get(pairId(d.ids)).winPct, d.winPct);
});
