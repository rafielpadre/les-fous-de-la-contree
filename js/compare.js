// =====================================================================
//  Comparaison de joueurs (2 à 12) : calculs purs, sans affichage
// =====================================================================
export const COMPARE_MAX = 12;

/** Joueurs d'une partie, contrée (équipes) ou tarot (liste). */
export const gamePlayers = (g) => (g.type === 'tarot' ? g.players : g.teams.flat());

/**
 * Parties retenues pour comparer les joueurs ids :
 * 'common' = tous présents dans la partie ; 'any' = au moins un d'entre eux.
 */
export function gamesFor(games, ids, mode = 'common') {
  if (!ids.length) return [];
  return games.filter((g) => {
    const here = gamePlayers(g);
    return mode === 'common' ? ids.every((id) => here.includes(id)) : ids.some((id) => here.includes(id));
  });
}

/** Contrée, deux joueurs : bilan l'un contre l'autre et bilan en équipe. evs : [{ teams, winner }] */
export function duel(evs, a, b) {
  const r = { against: 0, a: 0, b: 0, together: 0, togetherWon: 0 };
  for (const { teams, winner } of evs) {
    const ta = teams.findIndex((t) => t.includes(a));
    const tb = teams.findIndex((t) => t.includes(b));
    if (ta < 0 || tb < 0) continue;
    if (ta === tb) { r.together++; if (winner === ta) r.togetherWon++; }
    else { r.against++; if (winner === ta) r.a++; else r.b++; }
  }
  return r;
}

/** Tarot, deux joueurs : combien de fois chacun finit devant l'autre. ranks : [{ id: place }] */
export function ahead(ranks, a, b) {
  const r = { a: 0, b: 0, tie: 0 };
  for (const x of ranks) {
    if (x[a] === x[b]) r.tie++;
    else if (x[a] < x[b]) r.a++;
    else r.b++;
  }
  return r;
}

/**
 * Colonnes à surligner sur une ligne. dir : 1 = le plus grand est le meilleur, −1 = le plus petit,
 * 0 = ni mieux ni moins bien. Deux valeurs affichées pareil sont ex aequo ; rien n'est surligné
 * si tout le monde est à égalité ou si un seul joueur a une valeur.
 */
export function bestColumns(values, dir, fmt = String) {
  const none = values.map(() => false);
  const known = values.filter((v) => v != null);
  if (!dir || known.length < 2) return none;
  const top = fmt(dir > 0 ? Math.max(...known) : Math.min(...known));
  const best = values.map((v) => v != null && fmt(v) === top);
  return best.filter(Boolean).length === known.length ? none : best;
}
