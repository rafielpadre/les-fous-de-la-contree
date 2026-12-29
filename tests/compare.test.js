import test from 'node:test';
import assert from 'node:assert/strict';
import { gamesFor, winShares, duel, ahead, bestColumns } from '../js/compare.js';

const games = [
  { id: 'g1', teams: [['a', 'b'], ['c', 'd']] },
  { id: 'g2', teams: [['a', 'c'], ['b', 'e']] },
  { id: 'g3', type: 'tarot', players: ['a', 'd', 'e'] },
];

test('parties communes : tous les joueurs choisis présents', () => {
  const ids = (sel, mode) => gamesFor(games, sel, mode).map((g) => g.id);
  assert.deepEqual(ids(['a', 'b']), ['g1', 'g2']);
  assert.deepEqual(ids(['a', 'd']), ['g1', 'g3']);
  assert.deepEqual(ids(['a', 'b', 'c', 'd']), ['g1']);
  assert.deepEqual(ids(['d', 'e'], 'any'), ['g1', 'g2', 'g3']);
  assert.deepEqual(ids([]), []);
});

test('anneau : chaque partie compte pour 1, partagée entre partenaires', () => {
  const r = winShares([['a', 'b'], ['a', 'c'], ['d', 'e']], ['a', 'b']);
  assert.deepEqual(r, { total: 3, shares: { a: 1.5, b: 0.5 }, rest: 1 });
  assert.equal(r.shares.a + r.shares.b + r.rest, r.total);
});

test('duel : adversaires et partenaires', () => {
  const evs = [
    { teams: [['a', 'b'], ['c', 'd']], winner: 0 },   // ensemble, gagné
    { teams: [['a', 'c'], ['b', 'd']], winner: 0 },   // a bat b
    { teams: [['c', 'a'], ['d', 'b']], winner: 1 },   // b bat a
    { teams: [['a', 'd'], ['b', 'c']], winner: 0 },   // a bat b
  ];
  assert.deepEqual(duel(evs, 'a', 'b'), { against: 3, a: 2, b: 1, together: 1, togetherWon: 1 });
  assert.deepEqual(ahead([{ a: 1, b: 3 }, { a: 2, b: 2 }, { a: 4, b: 1 }], 'a', 'b'), { a: 1, b: 1, tie: 1 });
});

test('meilleur de la ligne', () => {
  const r0 = (v) => String(Math.round(v));
  assert.deepEqual(bestColumns([177.2, 160, 176.9], 1, r0), [true, false, true]);   // 177 partout : ex aequo
  assert.deepEqual(bestColumns([12, 5, null], -1), [false, true, false]);
  assert.deepEqual(bestColumns([3, 3, 3], 1), [false, false, false]);
  assert.deepEqual(bestColumns([80, null], 1), [false, false]);
  assert.deepEqual(bestColumns([1, 2], 0), [false, false]);
});
