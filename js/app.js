// =====================================================================
//  Les Fous de la Contrée — application (interface)
// =====================================================================
import * as store from './store.js';
import {
  SUITS, NUMERIC_BIDS, DEFAULT_RULES, scoreHand, gameTotals, bidLabel, explain, teamOf,
} from './scoring.js';
import { computeStats, computeDuos, asDuos, pairId, pairIds, gameStats, handsByGame, timeline, TIMELINE_STATS } from './stats.js';
import { COMPARE_MAX, gamesFor, duel, ahead, bestColumns } from './compare.js';
import { lineChart, multiLineChart, bindMultiLine } from './charts.js';
import { fileToAvatar } from './photo.js';
import { toCsv, download } from './csv.js';
import { buildDemoGroups } from './demo.js';
import {
  CONTRACTS, CONTRACT_KEYS, OBJECTIVES, POIGNEES, POIGNEE_TRUMPS, CHELEMS, DEFAULT_TAROT_RULES,
  tarotHand, tarotTotals, explainTarot,
} from './tarot.js';
import { computeTarotStats, evaluateTarot, tarotTimeline, TAROT_TIMELINE_STATS } from './tarot-stats.js';

// Numéro de version affiché dans Réglages → App (pour vérifier une mise à jour)
const APP_BUILD = 41;   // doit correspondre à 'fdc-v41' dans sw.js
const APP_VERSION = `${APP_BUILD} — noms figés dans Comparer`;
const app = document.getElementById('app');
// Cadre fixe : #view défile (bandeau + contenu), #chrome reste en place (bouton du bas + barre d'onglets).
// La page elle-même ne défile jamais : sur iPhone, les éléments « fixed » d'une page qui défile
// peuvent se décrocher et rester au milieu de l'écran.
app.innerHTML = '<div id="view"></div><div id="chrome"></div>';
const view = document.getElementById('view');
const chrome = document.getElementById('chrome');
const CHROME = '<!--chrome-->';
/** Affiche une page en gardant la position de défilement (y compris celle du tableau Comparer). */
function show(html) {
  const [content, fixed = ''] = html.split(CHROME);
  const left = view.querySelector('.cmp-scroll')?.scrollLeft || 0;
  view.innerHTML = content;
  chrome.innerHTML = fixed;
  const wide = left && view.querySelector('.cmp-scroll');
  if (wide) wide.scrollLeft = left;
  measureTop();
}
/** Hauteur du bandeau, sous lequel se fige l'en-tête du tableau Comparer. */
function measureTop() {
  view.style.setProperty('--top-h', `${view.querySelector('.topbar')?.offsetHeight || 0}px`);
}
window.addEventListener('resize', measureTop);
document.fonts?.ready.then(measureTop);
// L'en-tête figé (noms des joueurs) suit le tableau quand on le fait glisser sur le côté
document.addEventListener('scroll', (ev) => {
  if (!ev.target.classList?.contains('cmp-scroll')) return;
  ev.target.parentElement.querySelector('.cmp-head').scrollLeft = ev.target.scrollLeft;
}, { capture: true, passive: true });
const toTop = () => { view.scrollTop = 0; };
// Le clavier de l'iPhone peut décaler toute la page : on la remet en place quand il se ferme.
function unshift() {
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
  if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
}
document.addEventListener('focusout', () => setTimeout(unshift, 60));
window.visualViewport?.addEventListener('resize', () => setTimeout(unshift, 60));
const sheetRoot = document.getElementById('sheet');
const overlayRoot = document.getElementById('overlay');

// ------------------------------------------------------------ utilitaires
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (v) => (v == null ? '–' : `${Math.round(v)} %`);
const num = (v, d = 0) => (v == null ? '–' : v.toLocaleString('fr-FR', { maximumFractionDigits: d }));
const date = (t) => (t ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const dateTime = (t) => (t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
// ---------- Couleurs des équipes (contrée), choisies à chaque partie
// name : nom de l'équipe (« Victoire des Verts ») ; c : couleur ; c2 : plus claire ; soft : fond pâle.
const TEAM_PALETTE = {
  bleu: { name: 'Bleus', c: '#2f55d4', c2: '#5376ea', soft: '#e3e9fd' },
  rouge: { name: 'Rouges', c: '#d7263d', c2: '#ef4a5e', soft: '#fde6e9' },
  vert: { name: 'Verts', c: '#14894f', c2: '#2fae6c', soft: '#dff4e7' },
  orange: { name: 'Orange', c: '#df5f12', c2: '#f5853d', soft: '#fdeadb' },
  violet: { name: 'Violets', c: '#7238c9', c2: '#9160e0', soft: '#efe6fb' },
  rose: { name: 'Roses', c: '#d02f7a', c2: '#ea5c9a', soft: '#fce4ef' },
  jaune: { name: 'Jaunes', c: '#b98500', c2: '#dba51a', soft: '#fdf2cf' },
  turquoise: { name: 'Turquoise', c: '#0b8797', c2: '#20aabd', soft: '#d9f3f6' },
  noir: { name: 'Noirs', c: '#262a33', c2: '#4b5160', soft: '#e6e8ec' },
};
const DEFAULT_TEAM_COLORS = ['bleu', 'rouge'];
/** Clés de couleur des deux équipes d'une partie (anciennes parties : bleu et rouge). */
function teamKeys(g) {
  const k = g?.colors;
  return Array.isArray(k) && TEAM_PALETTE[k[0]] && TEAM_PALETTE[k[1]] && k[0] !== k[1] ? k : DEFAULT_TEAM_COLORS;
}
const teamCol = (g, ti) => TEAM_PALETTE[teamKeys(g)[ti]];
const teamName = (g, ti) => teamCol(g, ti).name;
/** Variables CSS --team0… / --team1… à poser sur un élément pour colorer la partie. */
// --team0-t / --team0-tp : la même couleur, éclaircie ou foncée si besoin pour rester lisible
// en texte sur les cartes (t) ou sur le fond de l'app (tp), selon le thème choisi.
const teamVars = (g) => [0, 1].map((ti) => {
  const c = teamCol(g, ti);
  const th = themeNow || { card: '#ffffff', paper: '#f6f2ea' };
  return `--team${ti}:${c.c};--team${ti}-2:${c.c2};--team${ti}-soft:${c.soft};--team${ti}-t:${readable(c.c, th.card, 3.2)};--team${ti}-tp:${readable(c.c, th.paper, 3.2)}`;
}).join(';');
const TEAM_PIPS = ['♠', '♥'];
const AV_COLORS = ['#3a50c2', '#d7263d', '#12936a', '#b07800', '#7b3fc4', '#e0661b', '#0f8fa8', '#c2337a'];

function colorFor(id = '') {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AV_COLORS[h % AV_COLORS.length];
}
function initials(name = '?') {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase();
}
function avatar(p, cls = '') {
  if (!p) return `<span class="av ${cls}" style="--c:#9aa0b8">?</span>`;
  const inner = p.photo ? `<img src="${esc(p.photo)}" alt="">` : esc(initials(p.name));
  return `<span class="av ${cls}" style="--c:${colorFor(p.id)}">${inner}</span>`;
}
function suitHtml(s) {
  const su = SUITS[s];
  if (!su) return '';
  return `<span class="suit ${su.red ? 'red' : ''}" title="${su.label}">${su.symbol}</span>`;
}

// ------------------------------------------------------------ données
let version = 0;
let cache = null;

function D() {
  if (cache && cache.v === version) return cache;
  const group = store.getState().group;
  const settings = group ? store.get(group.id) : null;
  cache = {
    v: version,
    ...buildData(store.list('player'), store.list('game'), store.list('hand')),
    // contreAll : règle officielle (tout au gagnant) par défaut pour les nouvelles parties
    rules: { ...DEFAULT_RULES, contreAll: true, ...(settings?.rules || {}) },
    trules: { ...DEFAULT_TAROT_RULES, ...(settings?.tarot || {}) },
  };
  return cache;
}

/** Toutes les statistiques à partir de listes de joueurs / parties / donnes. */
/** Noms affichés des deux façons de compter (valeurs enregistrées : 'classique' et 'annonce'). */
const SCORING_NAME = { classique: 'Points faits', annonce: 'Points annoncés' };
const scoringOf = (g) => (g.rules?.scoring === 'annonce' ? 'annonce' : 'classique');
function buildData(playersIn, allGames, allHands) {
  const players = [...playersIn].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  // Contrée (parties sans type, historiques) et tarot (type 'tarot') sont séparés
  const games = allGames.filter((g) => (g.type || 'contree') === 'contree');
  // Stats de la contrée : toutes les parties, ou seulement celles d'une façon de compter (Joueurs, profils, Graphes)
  const view = ui.scoringView || 'all';
  const sgames = view === 'all' ? games : games.filter((g) => scoringOf(g) === view);
  const sIds = new Set(sgames.map((g) => g.id));
  const tgames = allGames.filter((g) => g.type === 'tarot');
  const contreeIds = new Set(games.map((g) => g.id));
  const tarotIds = new Set(tgames.map((g) => g.id));
  const hands = allHands.filter((h) => contreeIds.has(h.gameId));
  const thands = allHands.filter((h) => tarotIds.has(h.gameId));
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const byGame = handsByGame(allHands);
  const evaluated = games.map((g) => {
    const hs = byGame.get(g.id) || [];
    return { game: g, hands: hs, ...gameTotals(hs, g.teams, g.rules) };
  }).sort((a, b) => (b.game.startedAt ?? 0) - (a.game.startedAt ?? 0));
  const tevaluated = evaluateTarot(tgames, thands).sort((a, b) => (b.game.startedAt ?? 0) - (a.game.startedAt ?? 0));
  return {
    players, games, hands, byId, byGame, evaluated,
    sgames, shands: hands.filter((h) => sIds.has(h.gameId)),
    stats: computeStats(players, sgames, hands.filter((h) => sIds.has(h.gameId))),
    timeline: timeline(players, sgames, hands.filter((h) => sIds.has(h.gameId))),
    tgames, thands, tevaluated,
    tstats: computeTarotStats(players, tgames, thands), ttimeline: tarotTimeline(players, tgames, thands),
  };
}

// ------------------------------------------------------------ données tous groupes
// Les fiches reliées (même personId) de tous les groupes du téléphone ne forment
// qu'une seule personne : on renomme leurs identifiants puis on recalcule tout.
let crossCache = null;
function cross() {
  if (crossCache && crossCache.v === version) return crossCache;
  const groups = store.listGroups();
  const people = {};
  const games = [];
  const hands = [];
  for (const g of groups) {
    const map = {};
    for (const p of store.listIn(g.id, 'player')) {
      const cid = p.personId || `${g.id}:${p.id}`;
      map[p.id] = cid;
      if (!people[cid]) people[cid] = { id: cid, name: p.name, photo: p.photo || null, personId: p.personId || null, groups: [] };
      people[cid].groups.push({ id: g.id, name: g.name, pid: p.id });
      if (!people[cid].photo && p.photo) people[cid].photo = p.photo;
    }
    const R = (pid) => (pid ? map[pid] || `${g.id}:${pid}` : pid);
    for (const gm of store.listIn(g.id, 'game')) {
      games.push(gm.type === 'tarot'
        ? { ...gm, players: gm.players.map(R) }
        : { ...gm, teams: gm.teams.map((t) => t.map(R)) });
    }
    for (const h of store.listIn(g.id, 'hand')) {
      hands.push({
        ...h,
        taker: R(h.taker), called: R(h.called), coincheBy: R(h.coincheBy), surcoincheBy: R(h.surcoincheBy),
        beloteBy: R(h.beloteBy), pabBy: R(h.pabBy),
        poignees: (h.poignees || []).map((x) => ({ ...x, by: R(x.by) })),
        miseres: (h.miseres || []).map(R),
      });
    }
  }
  crossCache = { v: version, ...buildData(Object.values(people), games, hands), people };
  return crossCache;
}

/** Fiches reliées à une personne, tous groupes du téléphone : [{ id, name, pid }] */
function linkedProfiles(personId) {
  if (!personId) return [];
  return cross().people[personId]?.groups || [];
}

// Pendant l'affichage d'un profil « tous groupes », P() cherche d'abord ici
let pMap = null;
const P = (id) => (pMap && pMap[id]) || D().byId[id] || { id, name: 'Joueur supprimé' };
const teamNames = (team) => team.map((id) => esc(P(id).name)).join(' & ');

// ------------------------------------------------------------ état d'interface
const ui = {
  scoringView: (() => { try { return localStorage.getItem('fdc:scoringView') || 'all'; } catch { return 'all'; } })(),   // stats contrée : 'all' | 'classique' | 'annonce'
  sheet: null,          // { kind, draft, ... }
  gameView: 'game',     // 'game' | 'career' (stats affichées pendant une partie)
  toast: null,
  installPrompt: null,
  joinCode: '',
  chartStat: 'winPct',  // statistique affichée dans Graphiques
  chartSel: null,       // [{ id, slot }] joueurs choisis, slot = couleur attribuée
  chartModel: null,
  // Comparer : joueurs ou duos, choix de chacun [{ id, slot }], portée, parties comptées
  cmp: { what: 'players', sel: { players: [], duos: [] }, scope: 'group', mode: { players: 'common', duos: 'any' }, more: false },
  from: '',             // écran précédent (pour le bouton retour d'un duo)
  tchartStat: 'winPct', // statistique affichée dans Graphiques (tarot)
  pchartC: 'winPct',    // statistique du graphique d'un profil (contrée)
  pchartT: 'winPct',    // … (tarot)
  gstatC: 'takeMadePct', // statistique du graphique pendant une partie (contrée)
  gstatT: 'takePct',     // … (tarot)
  bindQueue: [],        // graphiques à rendre interactifs après l'affichage
  kind: loadKind(),     // jeu affiché : 'contree' | 'tarot'
};

function loadKind() {
  try { return localStorage.getItem('fdc:kind') === 'tarot' ? 'tarot' : 'contree'; } catch { return 'contree'; }
}
function setKind(k) {
  ui.kind = k;
  try { localStorage.setItem('fdc:kind', k); } catch { /* stockage indisponible */ }
}
// Sélecteurs Contrée | Tarot et façon de compter : dans le menu sur le côté, ou en haut
// des écrans quand la navigation est en bas. Avec le menu, l'écran rappelle le choix sous son titre.
function kindButtons() {
  return `<div class="kind-switch" role="group" aria-label="Jeu">
    <button data-act="kind" data-v="contree" aria-pressed="${ui.kind === 'contree'}"><span class="suit red">♥</span> Contrée</button>
    <button data-act="kind" data-v="tarot" aria-pressed="${ui.kind === 'tarot'}"><span class="tk">21</span> Tarot</button>
  </div>`;
}
/** Filtre des stats de la contrée par façon de compter (affiché dès qu'une partie est en points annoncés). */
function scoringButtons() {
  if (ui.kind !== 'contree') return '';
  const d = D();
  const cur = ui.scoringView || 'all';
  if (cur === 'all' && !d.games.some((g) => scoringOf(g) === 'annonce')) return '';
  const n = (m) => d.games.filter((g) => m === 'all' || scoringOf(g) === m).length;
  const b = (v, l) => `<button data-act="scoring-view" data-v="${v}" aria-pressed="${cur === v}"><span>${l} <span class="n">${n(v)}</span></span></button>`;
  return `<div class="kind-switch mode-switch" role="group" aria-label="Stats selon la façon de compter">
    ${b('all', 'Tous')}${b('classique', SCORING_NAME.classique)}${b('annonce', SCORING_NAME.annonce)}</div>`;
}
function kindSwitch() {
  if (navMode() !== 'menu') return kindButtons();
  ui.ctx = ui.kind === 'tarot' ? 'Tarot' : 'Contrée';
  return '';
}
function scoringSwitch() {
  if (navMode() !== 'menu') return scoringButtons();
  if (ui.ctx && ui.kind === 'contree' && ui.scoringView !== 'all') ui.ctx += ` · ${SCORING_NAME[ui.scoringView].toLowerCase()}`;
  return '';
}

// Couleurs des courbes (ordre fixe, validé pour le daltonisme) ; une couleur reste
// attachée à un joueur tant qu'il est sélectionné.
const SERIES_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];

// ------------------------------------------------------------ routage
// En démo intégrée (artifact), la navigation se fait en mémoire.
const EMBED = !!window.CONTREE_ARTIFACT;
let memHash = '#/';
const currentHash = () => (EMBED ? memHash : location.hash);
function go(h) {
  if (EMBED) { memHash = h || '#/'; render(); toTop(); } else location.hash = h;
}
if (EMBED) {
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest('a[href^="#"]');
    if (!a) return;
    ev.preventDefault();
    go(a.getAttribute('href'));
  });
}
function route() {
  const h = currentHash().replace(/^#\/?/, '');
  const [name, id, id2] = h.split('/');
  return { name: name || 'home', id, id2 };
}
window.addEventListener('hashchange', (ev) => {
  ui.from = ev.oldURL?.includes('#') ? ev.oldURL.slice(ev.oldURL.indexOf('#')) : '';
  if (location.hash.startsWith('#join=')) return handleJoinLink();
  render();
  toTop();
});

// ------------------------------------------------------------ rendu
function render() {
  const st = store.getState();
  if (!st.group) {
    setMetaTheme(BRAND_GREEN);
    show(welcomePage());
    return;
  }
  const r = route();
  if (ui.launch || r.name === 'start') {
    setMetaTheme(BRAND_GREEN);
    show(launchPage());
    store.setPolling(false);
    return;
  }
  setMetaTheme(headerColor());
  ui.bindQueue = [];
  ui.ctx = '';
  let page;
  switch (r.name) {
    case 'person': page = personPage(r.id); break;
    case 'game': page = store.get(r.id)?.type === 'tarot' ? tarotGamePage(r.id) : gamePage(r.id); break;
    case 'players': page = ui.kind === 'tarot' ? tarotPlayersPage() : playersPage(); break;
    case 'player': {
      // #/player/<joueur>/<partie> : carrière ouverte depuis une partie
      const opts = r.id2 ? { fromGame: r.id2, back: `#/game/${r.id2}` } : {};
      if (r.id2 && store.get(r.id2)) setKind(store.get(r.id2).type === 'tarot' ? 'tarot' : 'contree');
      page = ui.kind === 'tarot' ? tarotPlayerPage(r.id, opts) : playerPage(r.id, opts);
      break;
    }
    case 'gplayer': page = gamePlayerPage(r.id, r.id2); break;
    case 'history': page = historyPage(); break;
    case 'charts': page = chartsPage(); break;
    case 'compare': page = comparePage(); break;
    case 'duo': page = duoPage(r.id, r.id2 === 'all'); break;
    case 'settings': page = settingsPage(r.id); break;
    default: page = ui.kind === 'tarot' ? tarotHomePage() : homePage();
  }
  show(page);
  if (r.name === 'charts' && ui.chartModel) bindMultiLine(document.querySelector('.chart-card'), ui.chartModel);
  for (const [sel, model] of ui.bindQueue) {
    const el = document.querySelector(sel);
    if (el) bindMultiLine(el, model);
  }
  if (ui.drawer) drawDrawer();
  store.setPolling(r.name === 'game');
}

function syncBadge() {
  const st = store.getState();
  if (st.group?.local) return '<span class="sync off"><i></i>Local</span>';
  if (!store.cloudConfigured) return '<span class="sync off"><i></i>Local</span>';
  const pending = st.dirty.length;
  if (st.lastError) return `<button class="sync err" data-act="sync-now" title="${esc(st.lastError)}"><i></i>${navigator.onLine ? 'Erreur' : 'Hors ligne'}</button>`;
  if (pending) return `<button class="sync busy" data-act="sync-now"><i></i>${pending} à envoyer</button>`;
  return '<button class="sync" data-act="sync-now"><i></i>À jour</button>';
}

// ------------------------------------------------------------ navigation et style (Réglages → Apparence)
/** Navigation : 'menu' (menu sur le côté) ou 'bar' (barre d'onglets en bas). Propre à ce téléphone. */
const pref = (key, allowed, def) => { try { const v = localStorage.getItem(key); return allowed.includes(v) ? v : def; } catch { return def; } };
const savePref = (key, v) => { try { localStorage.setItem(key, v); } catch { /* stockage indisponible */ } };
/** Styles : police + forme des boutons (détail dans css/app.css, html[data-style="…"]). */
const STYLES = {
  cabaret: { name: 'Cabaret', desc: 'Titres larges, boutons en pilule', font: "'Anybody'", weight: 800 },
  epure: { name: 'Épuré', desc: 'Moderne, lignes fines, sans ombre', font: "'Manrope'", weight: 600 },
  doux: { name: 'Doux', desc: 'Lettres rondes, formes très arrondies', font: "'Nunito'", weight: 800 },
  cartes: { name: 'Cartes', desc: 'Vieux jeu de cartes, double filet', font: "'Bodoni Moda'", weight: 800 },
  tableau: { name: 'Tableau de score', desc: 'Capitales serrées, angles droits', font: "'Barlow Condensed'", weight: 700 },
};
const DEFAULT_STYLE = 'cabaret';
const navMode = () => document.documentElement.dataset.nav;
function applyLook() {
  const h = document.documentElement;
  h.dataset.nav = pref('fdc:nav', ['menu', 'bar'], 'menu');
  h.dataset.style = pref('fdc:style', Object.keys(STYLES), DEFAULT_STYLE);
}
applyLook();

/** Réglages → Apparence : navigation, puis police et boutons. */
function lookBlock() {
  const nav = navMode(), cur = document.documentElement.dataset.style;
  return `<h2>Navigation</h2>
    <div class="kind-switch rank-scope" role="group" aria-label="Navigation">
      <button data-act="nav-mode" data-v="menu" aria-pressed="${nav === 'menu'}">Menu sur le côté</button>
      <button data-act="nav-mode" data-v="bar" aria-pressed="${nav === 'bar'}">Barre en bas</button></div>
    <h2>Police et boutons</h2>
    <div class="style-grid">${Object.entries(STYLES).map(([k, s]) => `<button class="style-card" data-act="style-pick" data-v="${k}" aria-pressed="${cur === k}">
      <span class="sc-t" style="font-family:${s.font};font-weight:${s.weight}${k === 'tableau' ? ';text-transform:uppercase' : ''}">${s.name}</span>
      <span class="sc-d">${s.desc}</span></button>`).join('')}</div>`;
}

// ---------- Menu sur le côté
const drawerRoot = document.createElement('div');
drawerRoot.id = 'drawer';
document.body.insertBefore(drawerRoot, document.getElementById('sheet'));
let settingsOpen = null;   // sous-catégories de Réglages dépliées ? (null : seulement si on y est)

function drawerHtml() {
  const r = route();
  const here = { home: 'home', game: 'home', players: 'players', player: 'players', person: 'players', duo: 'players', gplayer: 'home' }[r.name] || r.name;
  const link = (href, ic, label, key) => `<a href="${href}" ${here === key ? 'aria-current="page"' : ''}><span class="ic">${ic}</span>${label}</a>`;
  const inSettings = here === 'settings';
  const rub = inSettings ? (SETTINGS_TABS.some(([k]) => k === r.id) ? r.id : 'groupe') : '';
  return `<div class="dr-scrim" data-act="drawer-close"></div>
    <nav class="dr" aria-label="Menu">
      <div class="dr-head">${logoImg('dr-logo')}<b>${esc(store.getState().group?.name || '')}</b>
        <button class="x" data-act="drawer-close" aria-label="Fermer le menu">✕</button></div>
      <div class="dr-body">
        ${kindButtons()}
        ${scoringButtons()}
        <div class="dr-links">
          ${link('#/', TAB_ICONS.home, 'Parties', 'home')}
          ${link('#/players', TAB_ICONS.players, 'Joueurs', 'players')}
          ${link('#/compare', COMPARE_ICON, 'Comparer', 'compare')}
          ${link('#/charts', TAB_ICONS.charts, 'Graphes', 'charts')}
          ${link('#/history', TAB_ICONS.history, 'Historique', 'history')}
        </div>
        <details class="dr-sub" ${settingsOpen ?? inSettings ? 'open' : ''}>
          <summary><span class="ic">${TAB_ICONS.settings}</span>Réglages</summary>
          ${SETTINGS_TABS.map(([k, label]) => `<a href="#/settings/${k}" ${rub === k ? 'aria-current="page"' : ''}>${label}</a>`).join('')}
        </details>
      </div>
    </nav>`;
}
function drawDrawer() {
  const d = drawerRoot.querySelector('details');
  if (d) settingsOpen = d.open;
  drawerRoot.innerHTML = drawerHtml();
}
function openDrawer() {
  if (ui.drawer || navMode() !== 'menu' || !store.getState().group || ui.launch) return;
  ui.drawer = true;
  settingsOpen = null;
  drawerRoot.innerHTML = drawerHtml();
  drawerRoot.offsetWidth;   // force le départ de l'animation
  drawerRoot.classList.add('open');
  drawerRoot.querySelector('.x')?.focus({ preventScroll: true });
}
function closeDrawer() {
  if (!ui.drawer) return;
  ui.drawer = false;
  drawerRoot.classList.remove('open');
  setTimeout(() => { if (!ui.drawer) drawerRoot.innerHTML = ''; }, 240);
}
drawerRoot.addEventListener('click', (ev) => { if (ev.target.closest('a')) closeDrawer(); });
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeDrawer(); });
/** Glisser le doigt : vers la droite ouvre le menu, vers la gauche le ferme. */
function onSwipe(el, dir, then) {
  let from = null;
  el.addEventListener('touchstart', (ev) => {
    const t = ev.touches[0];
    // pas sur ce qui se fait déjà glisser : tableau, courbes, curseurs
    from = ev.touches.length === 1 && !ev.target.closest('.cmp-scroll, .cmp-head, .mchart, input, select') ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
  }, { passive: true });
  el.addEventListener('touchend', (ev) => {
    if (!from) return;
    const t = ev.changedTouches[0];
    const dx = (t.clientX - from.x) * dir, dy = Math.abs(t.clientY - from.y);
    if (dx > 70 && dy < dx * 0.45 && Date.now() - from.at < 700) then();
    from = null;
  }, { passive: true });
}
onSwipe(view, 1, openDrawer);
onSwipe(drawerRoot, -1, closeDrawer);

function shell(title, body, { back = null, fab = '', active = '', groupSwitch = false } = {}) {
  if (groupSwitch) {
    const n = store.listGroups().length;
    title = `<button class="gswitch" data-act="groups" aria-label="Changer de groupe">${title}<span class="chev">${n > 1 ? `▾ ${n}` : '▾'}</span></button>`;
  }
  const menu = navMode() === 'menu';
  const ctx = menu && ui.ctx ? `<button class="ctx" data-act="drawer-open">${ui.ctx}</button>` : '';
  ui.ctx = '';
  const tab = (href, ic, label, key) =>
    `<a href="${href}" ${active === key ? 'aria-current="page"' : ''}><span class="ic">${ic}</span>${label}</a>`;
  return `
    <header class="topbar felt">
      ${menu ? `<button class="back burger" data-act="drawer-open" aria-label="Ouvrir le menu">${BURGER}</button>` : ''}
      ${back ? `<a class="back" href="${back}" aria-label="Retour" style="text-decoration:none">‹</a>` : ''}
      <div class="tt"><h1>${title}</h1>${ctx}</div>
      ${syncBadge()}
    </header>
    <main>${body}</main>${CHROME}
    ${fab ? `<div class="fab-wrap">${fab}</div>` : ''}
    ${menu ? '' : `<nav class="tabs five" aria-label="Navigation">
      ${tab('#/', TAB_ICONS.home, 'Parties', 'home')}
      ${tab('#/players', TAB_ICONS.players, 'Joueurs', 'players')}
      ${tab('#/charts', TAB_ICONS.charts, 'Graphes', 'charts')}
      ${tab('#/history', TAB_ICONS.history, 'Historique', 'history')}
      ${tab('#/settings', TAB_ICONS.settings, 'Réglages', 'settings')}
    </nav>`}`;
}

// ============================================================ ACCUEIL (sans groupe)
// ------------------------------------------------------------ photo de profil en grand
/** Grand avatar du profil : touchable pour voir la photo en grand (s'il y en a une). */
function zoomableAvatar(p) {
  if (!p?.photo) return avatar(p, 'l');
  return `<button class="av-zoom" data-act="photo-zoom" aria-label="Voir la photo de ${esc(p.name)} en grand">${avatar(p, 'l')}</button>`;
}
function showPhoto(src, name) {
  const el = document.createElement('div');
  el.className = 'lightbox';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `Photo de ${name}`);
  el.innerHTML = `<img src="${esc(src)}" alt=""><p>${esc(name)}</p><span class="small">Touchez pour fermer</span>`;
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 200); };
  el.addEventListener('click', close);
  document.addEventListener('keydown', function esc(ev) { if (ev.key === 'Escape') { close(); document.removeEventListener('keydown', esc); } });
  document.body.appendChild(el);
}

// ------------------------------------------------------------ icônes et style du bandeau
const svgIcon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const BURGER = svgIcon('<path d="M4 7h16M4 12h16M4 17h10"/>');
const COMPARE_ICON = svgIcon('<path d="M6 20v-8M12 20V4M18 20v-11"/>');
const TAB_ICONS = {home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="6.5" width="11" height="14" rx="2.2"/><path d="M8.5 3.5h9.3a2.2 2.2 0 0 1 2.2 2.2v12.8"/><path d="M9 11.2c0-1.3 1.6-1.7 2.2-.6.6-1.1 2.2-.7 2.2.6 0 1.4-2.2 2.6-2.2 2.6s-2.2-1.2-2.2-2.6z"/></svg>`, players: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.4 6.5-5.4s5.7 1.9 6.5 5.4"/><path d="M15.5 5.2a3.4 3.4 0 0 1 0 6.6"/><path d="M18.3 14.9c1.6.8 2.7 2.4 3.2 5.1"/></svg>`, charts: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V4"/><path d="M4 20h16"/><path d="M7.5 15l3.5-4 3 3 5.5-6.5"/></svg>`, history: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>`, settings: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h9"/><path d="M17 7h3"/><path d="M4 17h3"/><path d="M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>`};

// ------------------------------------------------------------ couleurs de l'app (Réglages → Apparence)
// Chaque élément a une couleur au choix, mémorisée sur ce téléphone (localStorage 'fdc:theme').
// Le texte posé dessus passe automatiquement en blanc (fond foncé) ou en noir (fond clair).
const THEME_PARTS = {
  header: { label: 'Bandeau du haut', def: '#faf7f1', presets: [['Clair', '#faf7f1'], ['Vert', '#1d5a3c'], ['Noir', '#26221c'], ['Bordeaux', '#6b2232'], ['Bleu nuit', '#1e2b45'], ['Sauge', '#6f8f7a'], ['Bleu', '#2f55d4'], ['Terracotta', '#b5532f'], ['Violet', '#6a3fd0'], ['Lagon', '#0a6672'], ['Rose poudré', '#f6d6e1'], ['Blanc', '#ffffff'], ['Vert sombre', '#153c29'], ['Prune', '#4a2545'], ['Ardoise', '#3d4a5c'], ['Moutarde', '#c99a2e']] },
  paper: { label: "Fond de l'app", def: '#f6f2ea', presets: [['Crème', '#f6f2ea'], ['Blanc', '#ffffff'], ['Gris perle', '#eceef1'], ['Vert pâle', '#e5efe7'], ['Sable', '#eee2cc'], ['Vert tapis', '#1d5a3c'], ['Bleu nuit', '#18223a'], ['Anthracite', '#1d1d21'], ['Pêche', '#fff3e3'], ['Rose pâle', '#fbf2f5'], ['Bleu pâle', '#e8f3f4'], ['Ivoire', '#f4ebe6'], ['Vert sombre', '#1b4a33'], ['Noir', '#1a1a1a'], ['Lavande', '#efecf8'], ['Ardoise', '#2b3340']] },
  card: { label: 'Cartes (parties, classement, stats…)', def: '#ffffff', presets: [['Blanc', '#ffffff'], ['Crème', '#fcf8f0'], ['Vert pâle', '#e9f4ec'], ['Bleu pâle', '#e7edfb'], ['Rose pâle', '#fbe8ee'], ['Vert foncé', '#24503a'], ['Bleu nuit', '#26314d'], ['Anthracite', '#2c2c31'], ['Ivoire', '#fffaf7'], ['Pêche', '#fff6ec'], ['Lavande', '#f1eefb'], ['Menthe', '#e6f6f1'], ['Vert moyen', '#235a40'], ['Noir', '#262626'], ['Prune', '#3a2238'], ['Ardoise', '#36404f']] },
  accent: { label: 'Boutons et sélection', def: '#1f7a4c', presets: [['Vert', '#1f7a4c'], ['Bleu', '#2f55d4'], ['Bordeaux', '#8a2537'], ['Violet', '#6b3fc4'], ['Orange', '#d0661b'], ['Turquoise', '#0b8797'], ['Noir', '#26221c'], ['Or', '#e3ad2f'], ['Corail', '#db3a22'], ['Rose', '#c2337a'], ['Bleu clair', '#5b8cff'], ['Ambre', '#f0c552'], ['Émeraude', '#12936a'], ['Prune', '#7a2e6e'], ['Ardoise', '#3d4a5c'], ['Rouge', '#d7263d']] },
  tabs: { label: 'Barre du menu', def: '#ffffff', presets: [['Blanc', '#ffffff'], ['Crème', '#faf5ea'], ['Vert', '#1d5a3c'], ['Noir', '#26221c'], ['Bleu nuit', '#1e2b45'], ['Bordeaux', '#6b2232'], ['Sauge', '#6f8f7a'], ['Gris', '#e9eaed'], ['Violet foncé', '#2c1b63'], ['Vert sombre', '#153c29'], ['Ivoire', '#fffaf7'], ['Noir profond', '#121212'], ['Rose pâle', '#fbf2f5'], ['Lagon', '#0a6672'], ['Ardoise', '#3d4a5c'], ['Lavande', '#efecf8']] },
};
/** Thèmes complets : les cinq couleurs choisies pour aller ensemble. */
const THEMES = {
  classique: { name: 'Classique', desc: 'Crème et vert', header: '#faf7f1', paper: '#f6f2ea', card: '#ffffff', accent: '#1f7a4c', tabs: '#ffffff' },
  tapis: { name: 'Tapis vert', desc: 'Vert sombre et or', header: '#153c29', paper: '#1b4a33', card: '#235a40', accent: '#f0c552', tabs: '#153c29' },
  clair: { name: 'Clair', desc: 'Blanc et bleu', header: '#ffffff', paper: '#f2f4f7', card: '#ffffff', accent: '#3159d6', tabs: '#ffffff' },
  colore: { name: 'Coloré', desc: 'Violet et corail', header: '#6a3fd0', paper: '#fff3e3', card: '#ffffff', accent: '#db3a22', tabs: '#2c1b63' },
  pastel: { name: 'Pastel', desc: 'Rose poudré', header: '#f6d6e1', paper: '#fbf2f5', card: '#ffffff', accent: '#c2337a', tabs: '#ffffff' },
  ocean: { name: 'Océan', desc: 'Bleu lagon', header: '#0a6672', paper: '#e8f3f4', card: '#ffffff', accent: '#0b8797', tabs: '#ffffff' },
  bordeaux: { name: 'Bordeaux', desc: 'Vin et ivoire', header: '#5c1a2a', paper: '#f4ebe6', card: '#fffaf7', accent: '#8a2537', tabs: '#fffaf7' },
  nuit: { name: 'Nuit', desc: 'Bleu nuit', header: '#121a2b', paper: '#0e1422', card: '#1a2336', accent: '#5b8cff', tabs: '#121a2b' },
  noirOr: { name: 'Noir et or', desc: 'Noir profond', header: '#121212', paper: '#1a1a1a', card: '#262626', accent: '#d4af37', tabs: '#121212' },
};
const THEME_KEYS = ['header', 'paper', 'card', 'accent', 'tabs'];
/** Thème actif : le nom d'un thème complet, ou null si les couleurs ont été réglées à la main. */
function activeThemeKey(t = loadTheme()) {
  return Object.keys(THEMES).find((k) => THEME_KEYS.every((p) => THEMES[k][p] === t[p])) || null;
}
const OLD_HEADERS = { clair: '#faf7f1', vert: '#1d5a3c', noir: '#26221c', bordeaux: '#6b2232', nuit: '#1e2b45', sauge: '#6f8f7a' };
const isHex = (c) => /^#[0-9a-f]{6}$/i.test(c || '');
function loadTheme() {
  let t = {};
  try { t = JSON.parse(localStorage.getItem('fdc:theme') || '{}') || {}; } catch { t = {}; }
  if (!t.header) { try { const old = OLD_HEADERS[localStorage.getItem('fdc:header')]; if (old) t.header = old; } catch { /* rien */ } }
  const out = {};
  for (const [k, part] of Object.entries(THEME_PARTS)) out[k] = isHex(t[k]) ? t[k].toLowerCase() : part.def;
  return out;
}
function saveTheme(t) { try { localStorage.setItem('fdc:theme', JSON.stringify(t)); } catch { /* stockage indisponible */ } }

// --- Calcul des couleurs de texte
const rgbOf = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hexOf = (rgb) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
/** Mélange : t = 0 → a, t = 1 → b. */
const mix = (a, b, t) => { const A = rgbOf(a), B = rgbOf(b); return hexOf(A.map((v, i) => v + (B[i] - v) * t)); };
/** Luminance relative (norme WCAG) : 0 = noir, 1 = blanc. */
function luminance(h) {
  const [r, g, b] = rgbOf(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Rapport de contraste entre deux couleurs : de 1 (identiques) à 21 (noir sur blanc). */
const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const INK_DARK = '#26221c', INK_LIGHT = '#ffffff';
/** Texte lisible sur le fond bg : blanc ou noir, celui qui contraste le plus. */
const inkOn = (bg) => (contrast(bg, INK_LIGHT) >= contrast(bg, INK_DARK) ? INK_LIGHT : INK_DARK);
const isDark = (bg) => inkOn(bg) === INK_LIGHT;
/** Éclaircit ou fonce fg jusqu'à un contraste d'au moins min sur bg. */
function readable(fg, bg, min) {
  const target = inkOn(bg);
  let c = fg;
  for (let t = 0.1; contrast(c, bg) < min && t <= 1; t += 0.1) c = mix(fg, target, t);
  return c;
}
/** Couleurs de texte, traits et boutons adaptées à un fond donné. */
function surfaceVars(bg, accent) {
  const ink = inkOn(bg), dark = ink === INK_LIGHT;
  const brand = readable(dark ? accent : mix(accent, '#000000', 0.12), bg, 4.5);
  return {
    ink, 'ink-2': mix(ink, bg, 0.18), muted: mix(ink, bg, dark ? 0.32 : 0.42), line: mix(bg, ink, dark ? 0.16 : 0.1),
    red: readable('#d7263d', bg, 3.2), green: readable('#12936a', bg, 3.2),
    brand, 'brand-2': accent, 'brand-soft': mix(accent, bg, dark ? 0.72 : 0.86),
    'on-brand': inkOn(brand), 'on-brand-2': inkOn(accent),
  };
}
const THEME_VARS = ['ink', 'ink-2', 'muted', 'line', 'red', 'green', 'brand', 'brand-2', 'brand-soft', 'on-brand', 'on-brand-2'];
const BRAND_GREEN = '#1d5a3c';   // ouverture et menu des groupes : toujours sur fond vert
function setMetaTheme(c) { document.querySelector('meta[name="theme-color"]')?.setAttribute('content', c); }
const isDefaultTheme = (t) => Object.entries(THEME_PARTS).every(([k, p]) => t[k] === p.def);
let themeLive = null, themeLiveRaf = 0;   // aperçu de la couleur libre pendant le glissement
let themeNow = null;   // couleurs du thème en cours (pour les couleurs d'équipe lisibles)
function applyTheme(t = loadTheme()) {
  themeNow = t;
  const st = document.documentElement.style;
  const names = ['paper', 'card', 'tabs-bg', 'hdr-bg', 'hdr-solid', 'hdr-ink', 'hdr-sub', 'hdr-chip', 'hdr-line',
    ...['p', 'c', 't'].flatMap((pre) => THEME_VARS.map((v) => `${pre}-${v}`))];
  names.forEach((n) => st.removeProperty(`--${n}`));
  delete document.documentElement.dataset.header;
  if (!isDefaultTheme(t)) {
    // Bandeau
    if (t.header !== THEME_PARTS.header.def) {
      const ink = inkOn(t.header), dark = ink === INK_LIGHT;
      st.setProperty('--hdr-bg', t.header); st.setProperty('--hdr-solid', t.header);
      st.setProperty('--hdr-ink', ink); st.setProperty('--hdr-sub', mix(ink, t.header, 0.25));
      st.setProperty('--hdr-chip', mix(t.header, ink, dark ? 0.15 : 0.07));
      st.setProperty('--hdr-line', dark ? 'transparent' : mix(t.header, ink, 0.1));
    }
    // Fond, cartes, barre du menu : chacun avec ses couleurs de texte
    st.setProperty('--paper', t.paper); st.setProperty('--card', t.card); st.setProperty('--tabs-bg', t.tabs);
    for (const [pre, bg] of [['p', t.paper], ['c', t.card], ['t', t.tabs]]) {
      const v = surfaceVars(bg, t.accent);
      THEME_VARS.forEach((k) => st.setProperty(`--${pre}-${k}`, v[k]));
    }
  }
  setMetaTheme(t.header);
}
/** Couleur de la barre d'état du téléphone (= bandeau). */
const headerColor = () => loadTheme().header;
applyTheme();

/** Mini-aperçu d'un thème : bandeau, fond, cartes, bouton et barre du menu. */
function themePreview(t) {
  return `<span class="tp" style="background:${t.paper}" aria-hidden="true">
    <i class="tp-h" style="background:${t.header}"><b style="background:${inkOn(t.header)}"></b></i>
    <i class="tp-c" style="background:${t.card}"><b style="background:${inkOn(t.card)}"></b><b style="background:${surfaceVars(t.card, t.accent).brand};width:30%"></b></i>
    <i class="tp-c" style="background:${t.card}"><b style="background:${inkOn(t.card)}"></b></i>
    <i class="tp-btn" style="background:${t.accent}"><b style="background:${inkOn(t.accent)}"></b></i>
    <i class="tp-t" style="background:${t.tabs}"><b style="background:${surfaceVars(t.tabs, t.accent).brand}"></b><b style="background:${inkOn(t.tabs)}"></b><b style="background:${inkOn(t.tabs)}"></b></i>
  </span>`;
}
/** Réglages → Apparence : thèmes complets, puis réglage perso élément par élément. */
function appearanceBlock() {
  const t = loadTheme();
  const cur = activeThemeKey(t);
  const cards = Object.entries(THEMES).map(([k, th]) => `<button class="theme-card" data-act="theme-pick" data-v="${k}" aria-pressed="${cur === k}">
      ${themePreview(th)}<span class="tc-name">${th.name}</span><span class="tc-desc">${th.desc}</span></button>`).join('');
  const rows = Object.entries(THEME_PARTS).map(([k, part]) => {
    const isPreset = part.presets.some(([, c]) => c === t[k]);
    return `<div class="th-row"><div class="th-head"><span class="lab">${part.label}</span>
        <span class="th-cur" style="--c:${t[k]};color:${inkOn(t[k])}">Aa</span></div>
      <div class="th-sw" role="group" aria-label="${esc(part.label)}">
        ${part.presets.map(([name, c]) => `<button class="sw" data-act="theme-set" data-k="${k}" data-v="${c}" style="--c:${c}" aria-pressed="${t[k] === c}" title="${name}" aria-label="${name}"></button>`).join('')}
        <label class="sw sw-free" title="Autre couleur" aria-pressed="${!isPreset}" style="--c:${isPreset ? 'transparent' : t[k]}">
          <input type="color" data-theme-free="${k}" value="${t[k]}" aria-label="Autre couleur : ${esc(part.label)}"><span aria-hidden="true">+</span></label>
      </div></div>`;
  }).join('');
  return `<h2>Couleurs</h2>
    <p class="small muted" style="margin:-4px 0 10px">Un thème change toutes les couleurs d'un coup. Réglage propre à ce téléphone.</p>
    <div class="theme-grid">${cards}</div>
    <h2>Réglage perso</h2>
    <details class="panel th-panel" ${cur ? '' : 'open'}>
      <summary><b>${cur ? `Partir du thème « ${THEMES[cur].name} » et changer une couleur` : 'Couleurs personnalisées'}</b></summary>
      <div style="margin-top:12px">${rows}</div>
      <p class="small muted" style="margin:12px 0 0">Le texte passe tout seul en blanc sur une couleur foncée et en noir sur une couleur claire.</p>
    </details>`;
}
function setThemePart(k, c) {
  const t = loadTheme();
  t[k] = c.toLowerCase();
  saveTheme(t);
  applyTheme(t);
}

// ------------------------------------------------------------ logo et écran d'ouverture
// Logo de l'app : fichier img/logo.svg par défaut ; pour en changer, remplacez ce fichier
// ou indiquez un autre chemin dans js/config.js (logo: 'img/mon-logo.png').
const LOGO = window.CONTREE_CONFIG?.logo || 'img/logo.svg';
const logoImg = (cls = 'brand-logo') => `<img class="${cls}" src="${esc(LOGO)}" alt="" onerror="this.remove()">`;

/** Écran d'ouverture : le logo s'affiche un instant au lancement (touchez pour passer). */
function showSplash() {
  const el = document.createElement('div');
  el.className = 'splash felt';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `${logoImg('splash-logo')}<p class="splash-name"><small>Les Fous de</small>la Contrée</p>`;
  document.body.appendChild(el);
  // Pendant le logo, tout l'écran (et la barre du téléphone) passe en vert, sans bande claire en bas
  document.documentElement.classList.add('splashing');
  setMetaTheme(BRAND_GREEN);
  const quick = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let gone = false;
  const close = () => {
    if (gone) return;
    gone = true;
    el.classList.add('out');
    setTimeout(() => {
      el.remove();
      document.documentElement.classList.remove('splashing');
      if (!ui.launch && store.getState().group) applyTheme();
    }, 450);
  };
  el.addEventListener('click', close);
  setTimeout(close, quick ? 800 : 2600);
}

// ------------------------------------------------------------ menu d'ouverture
/**
 * Le menu des groupes s'affiche quand on (re)lance l'app après l'avoir fermée.
 * Verrouiller le téléphone ou passer sur une autre app ne recharge pas la page : on reste où on était.
 * Si le téléphone recharge la page en gardant la session (mise à jour, mémoire), sessionStorage
 * se souvient qu'on a déjà passé le menu, et on ne le réaffiche pas.
 */
function isColdStart() {
  try {
    if (sessionStorage.getItem('fdc:session')) return false;
    sessionStorage.setItem('fdc:session', '1');
  } catch { /* stockage indisponible : on considère que c'est un lancement */ }
  return true;
}

/** Résumé d'un groupe pour sa carte : joueurs, parties, parties en cours, dernière activité. */
function groupSummary(g) {
  const players = store.listIn(g.id, 'player');
  const games = store.listIn(g.id, 'game');
  const running = games.filter((x) => (x.type === 'tarot' ? !x.finishedAt : x.winner == null)).length;
  const last = games.reduce((m, x) => Math.max(m, x.finishedAt || 0, x.startedAt || 0), 0);
  return { players, games: games.length, running, last };
}

function launchPage() {
  const groups = store.listGroups();
  const active = store.getState().group?.id;
  const cloud = store.cloudConfigured;
  const cards = groups.map((g) => {
    const s = groupSummary(g);
    const faces = s.players.slice(0, 6).map((p) => avatar(p, 's')).join('');
    const more = s.players.length > 6 ? `<span class="more">+${s.players.length - 6}</span>` : '';
    return `<button class="gcard ${g.id === active ? 'last' : ''}" data-act="launch-open" data-id="${g.id}">
      <span class="gc-top"><span class="gc-name">${esc(g.name)}</span>${s.running ? `<span class="tag live">${s.running} en cours</span>` : ''}</span>
      <span class="gc-faces">${faces}${more}${!s.players.length ? '<span class="small muted">Pas encore de joueurs</span>' : ''}</span>
      <span class="gc-meta">${s.players.length} joueur${s.players.length > 1 ? 's' : ''} · ${s.games} partie${s.games > 1 ? 's' : ''}${s.last ? ` · dernière le ${date(s.last)}` : ''}</span>
    </button>`;
  }).join('');
  return `
  <div class="welcome launch">
    <div class="top felt brand-top">
      ${logoImg()}
      <p class="logo"><small>Les Fous de</small>la Contrée</p>
      <div class="suits-line">♠<span class="r">♥</span>♣<span class="r">♦</span></div>
    </div>
    <div class="body stack">
      <h2 style="margin:4px 0 0">Choisissez votre groupe</h2>
      <div class="gcards">${cards}</div>
      <details class="panel launch-new">
        <summary>Créer un nouveau groupe</summary>
        <input class="input" id="launch-name" placeholder="Nom du groupe (ex. Les jeudis de Marcel)" maxlength="60" style="margin-top:10px">
        <button class="btn gold block" style="margin-top:10px" data-act="launch-create">Créer le groupe</button>
      </details>
      ${cloud ? `<details class="panel launch-new">
        <summary>Rejoindre un groupe avec un code</summary>
        <input class="input" id="launch-code" placeholder="Code à 8 caractères" autocomplete="off" autocapitalize="characters" maxlength="12"
          style="margin-top:10px;text-transform:uppercase;letter-spacing:.12em;font-weight:700">
        <button class="btn block" style="margin-top:10px" data-act="launch-join">Rejoindre</button>
      </details>` : ''}
    </div>
  </div>`;
}

/** Quitte le menu d'ouverture et affiche le groupe choisi. */
function leaveLaunch() {
  ui.launch = false;
  ui.chartSel = null;
  if (currentHash() === '#/' || currentHash() === '' || route().name === 'start') { if (!EMBED) history.replaceState(null, '', '#/'); else memHash = '#/'; }
  render();
  toTop();
}

function welcomePage() {
  const cloud = store.cloudConfigured;
  return `
  <div class="welcome">
    <div class="top felt brand-top">
      ${logoImg()}
      <p class="logo"><small>Les Fous de</small>la Contrée</p>
      <div class="suits-line">♠<span class="r">♥</span>♣<span class="r">♦</span></div>
    </div>
    <div class="body stack">
      ${cloud ? `
      <section class="panel">
        <h3>Rejoindre un groupe</h3>
        <p class="small muted">Entrez le code reçu d'un autre joueur pour retrouver les mêmes profils et scores.</p>
        <input class="input" id="join-code" placeholder="Code à 8 caractères" autocomplete="off" autocapitalize="characters"
               maxlength="12" value="${esc(ui.joinCode)}" style="text-transform:uppercase;letter-spacing:.12em;font-weight:700">
        <button class="btn block" style="margin-top:10px" data-act="join-group">Rejoindre</button>
      </section>
      <section class="panel">
        <h3>Créer un groupe</h3>
        <p class="small muted">Vous recevrez un code d'invitation à partager avec les autres joueurs.</p>
        <input class="input" id="group-name" placeholder="Nom du groupe (ex. Les jeudis de Marcel)" maxlength="60">
        <button class="btn gold block" style="margin-top:10px" data-act="create-group">Créer le groupe</button>
      </section>` : `
      <section class="panel">
        <h3>Mode local</h3>
        <p class="small">Le serveur n'est pas encore configuré (fichier <b>js/config.js</b>). L'application fonctionne,
        mais les données restent sur ce téléphone uniquement.</p>
        <input class="input" id="group-name" placeholder="Nom du groupe" maxlength="60" value="Les Fous de la Contrée">
        <button class="btn gold block" style="margin-top:10px" data-act="create-group">Commencer</button>
      </section>`}
      <button class="btn ghost block" data-act="demo">Essayer avec des données de démonstration</button>
    </div>
  </div>`;
}

// ============================================================ PARTIES (accueil)
function homePage() {
  const d = D();
  const running = d.evaluated.filter((e) => e.winner === null);
  const finished = d.evaluated.filter((e) => e.winner !== null).slice(0, 3);
  let body = d.players.length ? kindSwitch() : '';

  if (!d.players.length) {
    body += `
      <div class="empty panel">
        <div class="big">♠<span class="r">♥</span>♣<span class="r">♦</span></div>
        <h2 style="margin-top:14px">Créez les profils des joueurs</h2>
        <p class="muted">Il faut au moins 4 joueurs pour lancer une partie. Chaque profil garde ses statistiques sur la durée.</p>
        <button class="btn block" data-act="add-player">Ajouter un joueur</button>
        ${importButton('btn light block" style="margin-top:10px')}
      </div>`;
    return shell(esc(store.getState().group.name), body, { active: 'home', groupSwitch: true });
  }

  if (running.length) {
    body += '<h2>En cours</h2>';
    body += running.map((e) => gameCard(e)).join('');
  } else {
    body += `
      <div class="empty panel">
        <div class="big">♠<span class="r">♥</span>♣<span class="r">♦</span></div>
        <h2 style="margin-top:14px">Pas de partie en cours</h2>
        <p class="muted">${d.players.length < 4 ? `Ajoutez encore ${4 - d.players.length} joueur${d.players.length === 3 ? '' : 's'} pour pouvoir jouer.` : 'Choisissez les équipes et c\'est parti.'}</p>
      </div>`;
  }

  // Classement
  const ranked = rankPlayers().slice(0, 5);
  if (ranked.length) {
    body += '<h2>Classement</h2><ul class="list">';
    body += ranked.map(({ p, s }, i) => `
      <li><a class="item" href="#/player/${p.id}" style="text-decoration:none;color:inherit">
        <span class="rank ${i === 0 ? 'g1' : ''}">${i + 1}</span>${avatar(p)}
        <span class="main"><span class="t">${esc(p.name)}</span><br><span class="s">${s.wins} victoire${s.wins > 1 ? 's' : ''} sur ${s.games} · prises ${s.takesMade}/${s.takes}</span></span>
        <span class="r">${pct(s.winPct)}</span></a></li>`).join('');
    body += '</ul>';
  }
  if (finished.length) {
    body += '<h2>Dernières parties</h2>';
    body += finished.map((e) => gameCard(e)).join('');
  }

  const fab = d.players.length >= 4
    ? '<button class="btn gold block" data-act="new-game">Nouvelle partie</button>'
    : '<button class="btn block" data-act="add-player">Ajouter un joueur</button>';
  return shell(esc(store.getState().group.name), body, { fab, active: 'home', groupSwitch: true });
}

function rankPlayers() {
  const d = D();
  return d.players
    .map((p) => ({ p, s: d.stats.get(p.id) }))
    .filter((x) => x.s.games > 0)
    .sort((a, b) => b.s.winPct - a.s.winPct || b.s.games - a.s.games);
}

/** Titre d'une partie : celui donné par les joueurs, ou rien. */
const gameTitle = (g) => (g.title || '').trim();
const titleLine = (g) => (gameTitle(g) ? `<div class="gtitle">${esc(gameTitle(g))}</div>` : '');
const titleField = (dr) => `<div class="field"><label for="g-title">Titre de la partie <span class="hint">(facultatif)</span></label>
  <input class="input" id="g-title" data-draft="title" maxlength="50" placeholder="Ex. Revanche du jeudi, Finale de Noël…" value="${esc(dr.title || '')}" autocomplete="off"></div>`;

function gameCard(e) {
  const g = e.game;
  const lead = e.totals[0] === e.totals[1] ? -1 : e.totals[0] > e.totals[1] ? 0 : 1;
  const status = e.winner !== null
    ? `Victoire des ${teamName(g, e.winner)} · ${date(g.finishedAt || g.startedAt)}`
    : `${e.hands.length} donne${e.hands.length > 1 ? 's' : ''} · objectif ${g.rules.target}`;
  return `
    <a class="panel" href="#/game/${g.id}" style="display:block;text-decoration:none;margin-bottom:10px;${teamVars(g)}">
      ${titleLine(g)}
      <div class="row">
        <div class="av-pair">${g.teams[0].map((id) => avatar(P(id), 's')).join('')}</div>
        <div style="flex:1;min-width:0">
          <div class="small" style="font-weight:700;color:var(--team0-t)">${teamNames(g.teams[0])}</div>
          <div class="small" style="font-weight:700;color:var(--team1-t)">${teamNames(g.teams[1])}</div>
        </div>
        <div style="text-align:right;font:900 22px/1.05 var(--display);font-variant-numeric:tabular-nums">
          <div style="color:var(--team0-t);${lead === 1 ? 'opacity:.55' : ''}">${e.totals[0]}</div>
          <div style="color:var(--team1-t);${lead === 0 ? 'opacity:.55' : ''}">${e.totals[1]}</div>
        </div>
      </div>
      <div class="small muted" style="margin-top:8px">${status}</div>
    </a>`;
}

// ============================================================ PARTIE
function gamePage(id) {
  const d = D();
  const e = d.evaluated.find((x) => x.game.id === id);
  if (!e) return shell('Partie', '<p class="muted">Cette partie n\'existe plus.</p>', { back: '#/' });
  const g = e.game;
  const target = g.rules.target;
  const lead = e.totals[0] === e.totals[1] ? -1 : e.totals[0] > e.totals[1] ? 0 : 1;
  const last = e.rows[e.rows.length - 1];

  const teamCard = (ti) => `
    <div class="team-card t${ti} ${lead === ti ? 'lead' : ''}">
      <span class="pip">${TEAM_PIPS[ti]}</span>
      <div class="av-pair">${g.teams[ti].map((pid) => avatar(P(pid), 's')).join('')}</div>
      <div class="names">${teamNames(g.teams[ti])}</div>
      <div class="score">${e.totals[ti]}</div>
      <div class="delta">${last ? `dernière donne +${last.scores[ti]}` : '&nbsp;'}</div>
    </div>`;

  let body = `<div class="board">${teamCard(0)}${teamCard(1)}</div>
    <div class="track" aria-label="Progression vers ${target}">
      <div class="bar"><span class="b0" style="width:${Math.min(100, (100 * e.totals[0]) / target)}%"></span></div>
      <div class="bar"><span class="b1" style="width:${Math.min(100, (100 * e.totals[1]) / target)}%"></span></div>
      <div class="legend"><button class="link legend-target" data-act="target-open" data-id="${g.id}" aria-label="Changer l'objectif de la partie">${g.rules.stoppedEarly && e.winner !== null ? `Arrêtée avant l'objectif (${target})` : `Objectif ${target}`}${g.rules.scoring === 'annonce' ? ' · points annoncés' : ''} <span aria-hidden="true">✎</span></button><span>${e.hands.length} donne${e.hands.length > 1 ? 's' : ''}</span></div>
    </div>`;

  if (e.winner !== null) {
    body += `<div class="panel" style="margin-top:14px;text-align:center">
      <h3 style="color:var(--team${e.winner}-t)">Victoire des ${teamName(g, e.winner)} : ${teamNames(g.teams[e.winner])}</h3>
      <button class="btn gold block" data-act="rematch" data-id="${g.id}">Revanche avec les mêmes équipes</button>
    </div>`;
  }

  // Statistiques des joueurs pendant la partie
  const gs = gameStats(g, e.hands);
  const all = [...g.teams[0], ...g.teams[1]];
  body += `<div class="row" style="margin:22px 0 10px"><h2 style="margin:0;flex:1">Joueurs</h2>
    <div class="seg" role="group">
      <button data-act="game-view" data-v="game" aria-pressed="${ui.gameView === 'game'}">Cette partie</button>
      <button data-act="game-view" data-v="career" aria-pressed="${ui.gameView === 'career'}">Carrière</button>
    </div></div><div class="mini-stats">`;
  body += all.map((pid) => {
    const p = P(pid);
    const ti = teamOf(g.teams, pid);
    let what;
    if (ui.gameView === 'game') {
      const s = gs[pid];
      what = `Prises ${s.made}/${s.takes}${s.shared ? ` (${s.shared} part.)` : ''}${s.made ? ` · ${num(s.points / s.made)} pts` : ''}<br>A pris ${s.takes} donne${s.takes > 1 ? 's' : ''} sur ${s.dealt}<br>Contres ${s.coinchesWon}/${s.coinches} · Belotes ${s.belotes}`;
    } else {
      const s = d.stats.get(pid);
      what = s ? `Victoires ${pct(s.winPct)} sur ${s.games}<br>Prises ${pct(s.takeMadePct)} · Contres ${pct(s.coinchePct)}<br>Prend ${pct(s.takeRate)} des donnes` : '';
    }
    return `<a class="mini t${ti}" href="#/gplayer/${g.id}/${pid}" style="text-decoration:none;">
      <span class="who">${avatar(p, 's')}<span>${esc(p.name)}</span></span><span class="what">${what}</span></a>`;
  }).join('');
  body += '</div>';

  body += gameLiveChart(e, false);

  // Donnes
  body += '<h2>Donnes</h2>';
  if (!e.rows.length) {
    body += '<p class="muted">Aucune donne pour l\'instant. Touchez « Nouvelle donne » après chaque main.</p>';
  } else {
    body += '<ul class="hands panel" style="padding:0 12px">';
    body += [...e.rows].reverse().map((row, k) => handRow(row, e.rows.length - k, g.teams)).join('');
    body += '</ul>';
  }

  body += endOfGamePanel(g, e);

  body += `<div style="margin-top:22px" class="row wrap">
      <span class="small muted" style="flex:1">Commencée le ${dateTime(g.startedAt)}</span>
      <button class="link" data-act="rename-game" data-id="${g.id}">${gameTitle(g) ? 'Renommer' : 'Donner un titre'}</button>
      <button class="link" style="color:var(--red)" data-act="delete-game" data-id="${g.id}">Supprimer la partie</button>
    </div>`;

  const fab = e.winner === null
    ? `<button class="btn gold block" data-act="new-hand" data-id="${g.id}">Nouvelle donne</button>` : '';
  body = `<div style="${teamVars(g)}">${body}</div>`;   // couleurs des équipes de cette partie
  return shell(esc(gameTitle(g) || (e.winner !== null ? 'Partie terminée' : 'Partie en cours')), body, { back: '#/', fab, active: 'home' });
}

function handRow(row, n, teams) {
  const h = row.hand;
  if (h.passed) {
    return `<li><button class="hand" data-act="edit-hand" data-id="${h.id}"><span class="n">${n}</span>
      <span class="what"><b>Donne passée</b><div class="sub">Personne n'a pris</div></span><span class="pts muted">0</span></button></li>`;
  }
  const taker = P(h.taker);
  const partnerId = h.shared ? teams[row.attack]?.find((x) => x !== h.taker) : null;
  const m = h.surcoincheBy ? '<span class="tag x2">surcontré ×4</span>' : h.coincheBy ? '<span class="tag x2">contré ×2</span>' : '';
  const res = row.made ? '<span class="tag ok">réussi</span>' : '<span class="tag ko">chuté</span>';
  const extra = [];
  if (h.coincheBy) extra.push(`contre de ${esc(P(h.coincheBy).name)}`);
  if (h.surcoincheBy) extra.push(`surcontre de ${esc(P(h.surcoincheBy).name)}`);
  if (h.beloteBy && h.suit !== 'SA') extra.push(`belote ${esc(P(h.beloteBy).name)}`);
  if (h.capot) extra.push('capot');
  else if (!['capot', 'generale'].includes(h.bid) || h.attackPoints != null) extra.push(`${h.attackPoints ?? 0} pts faits`);
  return `<li><button class="hand" data-act="edit-hand" data-id="${h.id}">
    <span class="n">${n}</span>
    <span class="what"><b>${esc(taker.name)}</b>${partnerId ? ` <span class="muted">avec ${esc(P(partnerId).name)}</span>` : ''} · ${bidLabel(h.bid)} ${suitHtml(h.suit)} ${res}${m}
      <div class="sub">${extra.join(' · ')}</div></span>
    <span class="pts"><span class="p0">+${row.scores[0]}</span><br><span class="p1">+${row.scores[1]}</span></span>
  </button></li>`;
}

// ============================================================ JOUEURS
// ============================================================ CLASSEMENT (onglet Joueurs)
// Statistiques proposées. fmt : 'pct' | 'int' | 'num' | 'signed' ; asc : le plus petit est le meilleur ;
// n(s) : taille de l'échantillon, rappelée sous le nom (« sur 12 prises »).
const RANK_STATS_C = [
  { key: 'winPct', label: '% de victoires', fmt: 'pct', n: (s) => [s.games, 'partie'] },
  { key: 'wins', label: 'Victoires', fmt: 'int', n: (s) => [s.games, 'partie'] },
  { key: 'games', label: 'Parties jouées', fmt: 'int' },
  { key: 'takeMadePct', label: '% de prises réussies', fmt: 'pct', n: (s) => [s.takes, 'prise'] },
  { key: 'takes', label: 'Prises tentées', fmt: 'int', n: (s) => [s.games, 'partie'] },
  { key: 'takeRate', label: '% de prises sur les donnes jouées', fmt: 'pct', n: (s) => [s.handsDealt, 'donne'] },
  { key: 'avgBid', label: 'Annonce moyenne', fmt: 'num', n: (s) => [s.takes, 'prise'] },
  { key: 'avgPointsMade', label: 'Points faits moyens (réussis)', fmt: 'num', n: (s) => [s.takesMade, 'contrat réussi', 'contrats réussis'] },
  { key: 'avgMargin', label: 'Avance sur l\'annonce (réussis) — le moins', fmt: 'signed', asc: true, n: (s) => [s.takesMade, 'contrat réussi', 'contrats réussis'] },
  { key: 'avgMiss', label: 'Points manquants (chutés) — le moins', fmt: 'num', asc: true, n: (s) => [s.takesFailed, 'chute'] },
  { key: 'coinchePct', label: '% de contres réussis', fmt: 'pct', n: (s) => [s.coinches, 'contre'] },
  { key: 'coinchesWon', label: 'Contres réussis', fmt: 'int', n: (s) => [s.coinches, 'contre'] },
  { key: 'defensePct', label: '% de chutes infligées en défense', fmt: 'pct', n: (s) => [s.defenses, 'défense'] },
  { key: 'capots', label: 'Capots réalisés', fmt: 'int', n: (s) => [s.takes, 'prise'] },
  { key: 'belotes', label: 'Belotes', fmt: 'int', n: (s) => [s.games, 'partie'] },
  { key: 'bestStreak', label: 'Meilleure série de victoires', fmt: 'int', n: (s) => [s.games, 'partie'] },
];
const RANK_STATS_T = TAROT_TIMELINE_STATS.map((x) => ({
  key: x.key, label: x.label,
  fmt: x.unit === '%' ? 'pct' : x.unit === '' ? 'int' : 'num',
  asc: x.key === 'avgRank',
  n: (s) => [s.games, 'partie'],
}));
const RANK_MINS = [1, 3, 5, 10];

function rankPrefs(tarot) {
  const list = tarot ? RANK_STATS_T : RANK_STATS_C;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('fdc:rank') || '{}') || {}; } catch { saved = {}; }
  const k = tarot ? 'tarot' : 'contree';
  const stat = list.find((x) => x.key === saved[`${k}Stat`]) || list[0];
  const scope = saved.scope === 'all' && store.listGroups().length > 1 ? 'all' : 'group';
  const min = RANK_MINS.includes(saved.min) ? saved.min : 1;
  return { list, stat, scope, min, k };
}
function saveRankPref(key, value) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('fdc:rank') || '{}') || {}; } catch { saved = {}; }
  saved[key] = value;
  try { localStorage.setItem('fdc:rank', JSON.stringify(saved)); } catch { /* stockage indisponible */ }
}
function fmtRank(v, fmt) {
  if (v == null) return '–';
  if (fmt === 'pct') return pct(v);
  if (fmt === 'int') return String(v);
  if (fmt === 'signed') return `${v > 0 ? '+' : v < 0 ? '−' : ''}${num(Math.abs(v))}`;
  return num(v, Math.abs(v) < 10 ? 1 : 0);
}

/**
 * Classement des joueurs sur une statistique, dans le groupe ou sur tous les groupes du téléphone
 * (les fiches reliées sont fusionnées). Renvoie { html, rankedIds } ; les joueurs sans valeur ne sont pas classés.
 */
function rankingBlock(tarot) {
  const { list, stat, scope, min, k } = rankPrefs(tarot);
  const multi = store.listGroups().length > 1;
  const curGroup = store.getState().group?.id;
  let src;
  if (scope === 'all') {
    const c = cross();
    src = c.players.map((p) => {
      const person = c.people[p.id];
      const here = person?.groups.find((g) => g.id === curGroup);
      const href = person?.personId ? `#/person/${person.personId}` : here ? `#/player/${here.pid}` : '';
      const where = (person?.groups || []).map((g) => g.name).join(', ');
      return { p, s: (tarot ? c.tstats : c.stats).get(p.id), href, where, herePid: here?.pid };
    });
  } else {
    const d = D();
    src = d.players.map((p) => ({ p, s: (tarot ? d.tstats : d.stats).get(p.id), href: `#/player/${p.id}`, where: '', herePid: p.id }));
  }
  const ranked = src
    .filter((x) => x.s && x.s.games >= min && typeof x.s[stat.key] === 'number' && !Number.isNaN(x.s[stat.key]))
    .sort((a, b) => (stat.asc ? a.s[stat.key] - b.s[stat.key] : b.s[stat.key] - a.s[stat.key]) || b.s.games - a.s.games || a.p.name.localeCompare(b.p.name, 'fr'));
  // Rang partagé en cas d'égalité (1, 2, 2, 4…)
  let prev = null, rank = 0;
  const rows = ranked.map((x, i) => {
    const v = x.s[stat.key];
    if (v !== prev) { rank = i + 1; prev = v; }
    const [n, one, many] = stat.n ? stat.n(x.s) : [null];
    const sample = n == null ? '' : `sur ${n} ${n > 1 ? (many || `${one}s`) : one}`;
    const sub = [sample, scope === 'all' && multi ? x.where : ''].filter(Boolean).join(' · ');
    const inner = `<span class="rank ${rank === 1 ? 'g1' : rank === 2 ? 'g2' : rank === 3 ? 'g3' : ''}">${rank}</span>${avatar(x.p)}
        <span class="main"><span class="t">${esc(x.p.name)}</span>${sub ? `<br><span class="s">${esc(sub)}</span>` : ''}</span>
        <span class="r">${fmtRank(v, stat.fmt)}</span>`;
    return `<li>${x.href ? `<a class="item" href="${x.href}" style="text-decoration:none;color:inherit">${inner}</a>` : `<div class="item">${inner}</div>`}</li>`;
  });
  const opts = list.map((x) => `<option value="${x.key}" ${x.key === stat.key ? 'selected' : ''}>${esc(x.label)}</option>`).join('');
  const html = `<h2>Classement</h2>
    <div class="rank-ctl">
      <select class="input" id="rank-stat" data-rank="${k}Stat" aria-label="Statistique du classement">${opts}</select>
      <div class="row" style="gap:8px;margin-top:8px;align-items:center">
        ${multi ? `<div class="kind-switch rank-scope" role="group" aria-label="Joueurs classés" style="flex:1">
          <button data-act="rank-scope" data-v="group" aria-pressed="${scope === 'group'}">Ce groupe</button>
          <button data-act="rank-scope" data-v="all" aria-pressed="${scope === 'all'}">Tous mes groupes</button></div>` : '<span style="flex:1"></span>'}
        <select class="input rank-min" data-rank="min" aria-label="Nombre minimum de parties">
          ${RANK_MINS.map((m) => `<option value="${m}" ${m === min ? 'selected' : ''}>${m === 1 ? 'Toutes' : `${m} parties min.`}</option>`).join('')}
        </select>
      </div>
      ${scope === 'all' ? '<p class="small muted" style="margin:8px 0 0">Tous les groupes de ce téléphone. Les fiches reliées d\'un groupe à l\'autre comptent pour un seul joueur.</p>' : ''}
    </div>
    ${rows.length ? `<ul class="list" style="margin-top:10px">${rows.join('')}</ul>`
      : `<p class="muted" style="margin-top:10px">Personne n'a encore de valeur pour cette statistique${min > 1 ? ` avec au moins ${min} parties` : ''}.</p>`}`;
  // Fiches du groupe affiché déjà présentes dans le classement (pour ne pas les répéter dessous)
  return { html, rankedIds: new Set(ranked.map((x) => x.herePid).filter(Boolean)), scope };
}

/** Autres joueurs du groupe (pas classés sur la statistique choisie), pour garder l'accès à toutes les fiches. */
function otherPlayersBlock(d, rankedIds, line) {
  const rest = d.players.filter((p) => !rankedIds.has(p.id));
  if (!rest.length) return '';
  return `<h2>${rankedIds.size ? 'Autres joueurs du groupe' : 'Joueurs du groupe'}</h2><ul class="list">${rest.map((p) => `<li><a class="item" href="#/player/${p.id}" style="text-decoration:none;color:inherit">${avatar(p)}
      <span class="main"><span class="t">${esc(p.name)}</span><br><span class="s">${line(p)}</span></span></a></li>`).join('')}</ul>`;
}

// ============================================================ COMPARER DES JOUEURS
// Lignes du tableau. dir : 1 = le plus grand est surligné, −1 = le plus petit,
// 0 = façon de jouer, ni mieux ni moins bien. sub(s) : rappel des nombres sous un pourcentage.
const frac = (a, b) => (b ? `${a}/${b}` : '');
const COMPARE_ROWS_C = [
  ['Parties', [
    { label: '% de victoires', get: (s) => s.winPct, fmt: 'pct', dir: 1, sub: (s) => frac(s.wins, s.games) },
    { label: 'Meilleure série', get: (s) => (s.games ? s.bestStreak : null), fmt: 'int', dir: 1 },
  ]],
  ['Quand il prend', [
    { label: 'Prises sur les donnes', get: (s) => s.takeRate, fmt: 'pct', dir: 0, sub: (s) => frac(s.takes, s.handsDealt) },
    { label: 'Prises réussies', get: (s) => s.takeMadePct, fmt: 'pct', dir: 1, sub: (s) => frac(s.takesMade, s.takes) },
    { label: 'En solo', duo: 'Un seul a annoncé', get: (s) => s.soloPct, fmt: 'pct', dir: 1, sub: (s) => frac(s.soloMade, s.soloTakes) },
    { label: 'Partagées', duo: 'Les deux ont annoncé', get: (s) => s.sharedPct, fmt: 'pct', dir: 1, sub: (s) => frac(s.sharedMade, s.sharedTakes) },
    { label: 'Annonce moyenne', get: (s) => s.avgBid, fmt: 'num', dir: 0 },
    { label: 'Points faits (réussis)', get: (s) => s.avgPointsMade, fmt: 'num', dir: 1 },
    { label: "Avance sur l'annonce", get: (s) => s.avgMargin, fmt: 'signed', dir: -1 },   // le plus proche de son annonce
    { label: 'Points manquants (chutés)', get: (s) => s.avgMiss, fmt: 'num', dir: -1 },
  ]],
  ['Contres et défense', [
    { label: 'Contres réussis', get: (s) => s.coinchePct, fmt: 'pct', dir: 1, sub: (s) => frac(s.coinchesWon, s.coinches) },
    { label: 'Chutes infligées', get: (s) => s.defensePct, fmt: 'pct', dir: 1, sub: (s) => frac(s.defensesWon, s.defenses) },
  ]],
  ['Exploits', [
    { label: 'Capots', get: (s) => s.capots, fmt: 'int', dir: 1 },
    { label: 'Générales', get: (s) => s.generales, fmt: 'int', dir: 1 },
    { label: 'Belotes', get: (s) => s.belotes, fmt: 'int', dir: 1 },
  ]],
];
const COMPARE_ROWS_T = [
  ['Parties', [
    { label: '% de victoires', get: (s) => s.winPct, fmt: 'pct', dir: 1, sub: (s) => frac(s.wins, s.games) },
    { label: 'Podiums', get: (s) => s.podiumPct, fmt: 'pct', dir: 1, sub: (s) => frac(s.podiums, s.games) },
    { label: 'Place moyenne', get: (s) => s.avgRank, fmt: 'num', dir: -1 },
    { label: 'Score final moyen', get: (s) => s.avgFinal, fmt: 'num', dir: 1 },
    { label: 'Meilleur score', get: (s) => s.best, fmt: 'num', dir: 1 },
  ]],
  ['Quand il prend', [
    { label: 'Prises sur les donnes', get: (s) => s.takeRate, fmt: 'pct', dir: 0, sub: (s) => frac(s.takes, s.handsDealt) },
    { label: 'Prises réussies', get: (s) => s.takePct, fmt: 'pct', dir: 1, sub: (s) => frac(s.takesMade, s.takes) },
    ...CONTRACT_KEYS.map((c) => ({
      label: CONTRACTS[c].label, get: (s) => s.byContract[c]?.pct ?? null, fmt: 'pct', dir: 1,
      sub: (s) => frac(s.byContract[c]?.made, s.byContract[c]?.takes),
    })),
    { label: 'Gain moyen (réussies)', get: (s) => s.avgGainMade, fmt: 'num', dir: 1 },
    { label: 'Bouts en prenant', get: (s) => s.avgBouts, fmt: 'num', dir: 0 },
  ]],
  ['Avec et contre le preneur', [
    { label: 'Réussite comme appelé (à 5)', get: (s) => s.calledPct, fmt: 'pct', dir: 1, sub: (s) => frac(s.calledMade, s.called) },
    { label: 'Chutes infligées', get: (s) => s.defensePct, fmt: 'pct', dir: 1, sub: (s) => frac(s.defensesWon, s.defenses) },
  ]],
  ['Exploits', [
    { label: 'Petits au bout', get: (s) => s.pabMade, fmt: 'int', dir: 1 },
    { label: 'Poignées', get: (s) => s.poignees, fmt: 'int', dir: 1 },
    { label: 'Chelems', get: (s) => s.chelems, fmt: 'int', dir: 1 },
  ]],
];

// ============================================================ DUOS (contrée)
/**
 * Les duos d'une source de données (groupe affiché ou tous les groupes) : chaque paire de partenaires
 * est traitée comme un seul joueur, donc avec exactement les mêmes stats et les mêmes calculs.
 */
const duoCache = new WeakMap();
function duoSource(src) {
  if (duoCache.has(src)) return duoCache.get(src);
  const { games, hands, ids } = asDuos(src.sgames, src.shands);
  const names = (x) => src.byId[x]?.name || 'Joueur supprimé';
  const list = ids.map((id) => ({ id, ids: pairIds(id), name: pairIds(id).map(names).join(' & ') }));
  const stats = computeStats(list, games, hands);
  const gById = Object.fromEntries(games.map((g) => [g.id, g]));
  // Les duos qui ont le plus joué d'abord
  list.sort((a, b) => stats.get(b.id).games - stats.get(a.id).games || stats.get(b.id).handsDealt - stats.get(a.id).handsDealt || a.name.localeCompare(b.name, 'fr'));
  const out = {
    players: list, byId: Object.fromEntries(list.map((x) => [x.id, x])), sgames: games, shands: hands, stats,
    evaluated: src.evaluated.filter((e) => gById[e.game.id]).map((e) => ({ ...e, game: gById[e.game.id], real: e.game })), members: src.byId,
  };
  duoCache.set(src, out);
  return out;
}
/** Avatar d'un joueur, ou les deux avatars d'un duo. */
const who = (x, src, cls = '') => (x.ids
  ? `<span class="av-pair">${x.ids.map((id) => avatar(src.members[id] || { id, name: '?' }, cls || 's')).join('')}</span>` : avatar(x, cls));
const duoHref = (id, all) => `#/duo/${id}${all ? '/all' : ''}`;

/** Fiche détaillée d'un duo. all : sur tous les groupes du téléphone. */
function duoPage(id, all) {
  const src = all ? cross() : D();
  const ds = duoSource(src);
  const duo = ds.byId[id];
  const back = ui.from?.startsWith('#/compare') ? '#/compare' : '#/players';
  if (!duo) return shell('Duo', '<p class="muted">Ces deux joueurs n\'ont pas encore joué en équipe.</p>', { back, active: 'players' });
  if (ui.kind === 'tarot') return shell('Duo', '<p class="muted">Les duos n\'existent qu\'à la contrée : au tarot, les équipes changent à chaque donne.</p>', { back: '#/players', active: 'players' });
  const filter = kindSwitch() && scoringSwitch();   // avec le menu : seulement le rappel sous le titre
  if (navMode() === 'menu') scoringSwitch();
  const s = ds.stats.get(id);
  const [a, b] = duo.ids.map((x) => src.byId[x] || { id: x, name: 'Joueur supprimé' });
  const streak = s.streak > 0 ? `${s.streak} victoire${s.streak > 1 ? 's' : ''}` : s.streak < 0 ? `${-s.streak} défaite${s.streak < -1 ? 's' : ''}` : '–';
  let body = `<div class="hero felt duo-hero">${who(duo, ds, 'm')}
      <div style="min-width:0;flex:1"><h2>${esc(duo.name)}</h2>
        <p>${s.games} partie${s.games > 1 ? 's' : ''} ensemble · ${s.handsPlayed} donnes jouées${all ? ' · tous groupes' : ''}</p>
        <button class="btn light" style="margin-top:10px;min-height:38px;padding:8px 14px" data-act="cmp-duo" data-id="${id}" data-all="${all ? 1 : ''}">Comparer ce duo</button></div></div>
    ${filter ? `<div style="margin-top:14px">${filter}</div>` : ''}
    <h2>Parties</h2>
    <div class="kpis">
      <div class="kpi blue"><div class="v">${pct(s.winPct)}</div><div class="l">de victoires</div></div>
      <div class="kpi"><div class="v">${s.wins}/${s.games}</div><div class="l">parties gagnées</div></div>
      <div class="kpi green"><div class="v">${pct(s.takeMadePct)}</div><div class="l">de prises réussies</div></div>
    </div>
    <div class="panel" style="margin-top:10px"><dl class="dl"><dt>Série en cours</dt><dd>${streak}</dd>
      <dt>Meilleure série de victoires</dt><dd>${s.bestStreak || '–'}</dd></dl></div>`;

  // Mêmes lignes que dans Comparer
  body += COMPARE_ROWS_C.slice(1).map(([title, rows]) => `<h2>${title === 'Quand il prend' ? 'Quand le duo prend' : title}</h2><div class="panel"><dl class="dl">${rows.map((r) => {
    const v = r.get(s), sub = r.sub && v != null ? r.sub(s) : '';
    return `<dt>${esc(r.duo || r.label)}</dt><dd>${fmtRank(v, r.fmt)}${sub ? ` <span class="muted" style="font-weight:400">${sub}</span>` : ''}</dd>`;
  }).join('')}</dl></div>`).join('');

  // Qui apporte quoi : chacun, dans les parties jouées ensemble
  const gids = new Set(ds.sgames.filter((g) => g.teams.flat().includes(id)).map((g) => g.id));
  const mine = computeStats([a, b], src.sgames.filter((g) => gids.has(g.id)), src.shands.filter((h) => gids.has(h.gameId)));
  const without = [a, b].map((p) => {
    const t = src.stats.get(p.id);
    const games = (t?.games || 0) - s.games, wins = (t?.wins || 0) - s.wins;
    return { games, wins, pct: games > 0 ? (100 * wins) / games : null };
  });
  const S = [a, b].map((p, i) => ({ ...mine.get(p.id), without: without[i] }));
  const cols = [a, b].map((p, i) => ({ id: p.id, p, color: COMPARE_COLORS[i] }));
  const pick = COMPARE_ROWS_C.slice(1).map(([t, rows]) => [t, rows.filter((r) => !['Chutes infligées', 'Partagées'].includes(r.label))]);
  body += `<h2>Qui apporte quoi</h2><p class="small muted" style="margin-top:-4px">Chacun, dans les parties jouées ensemble. Une prise où les deux ont annoncé compte pour les deux.</p>
    ${statTable(cols, S, [...pick, ['Sans son partenaire', [{ label: '% de victoires', get: (x) => x.without.pct, fmt: 'pct', dir: 0, sub: (x) => frac(x.without.wins, x.without.games) }]]], src)}`;
  if (s.winPct != null && without.every((w) => w.pct != null)) {
    const alone = (without[0].pct + without[1].pct) / 2, diff = Math.round(s.winPct - alone);
    body += `<p class="small muted" style="margin-top:10px">Ensemble : ${pct(s.winPct)} de victoires. L'un sans l'autre : ${pct(alone)} en moyenne. ${s.games < 5 ? `Avec ${s.games} partie${s.games > 1 ? 's' : ''} ensemble, c'est trop tôt pour conclure.` : Math.abs(diff) < 5 ? 'Pas de vraie différence.' : diff > 0 ? `Ils gagnent <b>plus souvent ensemble</b> (+${diff} points).` : `Ils gagnent <b>moins souvent ensemble</b> (−${-diff} points).`}</p>`;
  }

  // Contre chaque duo adverse
  const opp = Object.entries(s.opponents).sort((x, y) => y[1].games - x[1].games);
  if (opp.length) {
    body += `<h2>Contre les autres duos</h2><ul class="list">${opp.map(([oid, v]) => `<li><a class="item" href="${duoHref(oid, all)}" style="text-decoration:none;color:inherit">
      ${who(ds.byId[oid], ds)}<span class="main"><span class="t">${esc(ds.byId[oid].name)}</span><br><span class="s">${v.wins} victoire${v.wins > 1 ? 's' : ''} sur ${v.games} partie${v.games > 1 ? 's' : ''}</span></span>
      <span class="r">${pct((100 * v.wins) / v.games)}</span></a></li>`).join('')}</ul>`;
  }
  const last = ds.evaluated.filter((e) => e.winner !== null && gids.has(e.game.id)).slice(0, 10);
  if (last.length) {
    body += `<h2>Dernières parties</h2><ul class="list">${last.map((e) => {
      const ti = e.game.teams.findIndex((t) => t.includes(id));
      const won = e.winner === ti;
      return `<li><a class="item" ${all ? '' : `href="#/game/${e.game.id}"`} style="text-decoration:none;color:inherit">
        <span class="tag ${won ? 'ok' : 'ko'}" style="margin:0">${won ? 'Gagnée' : 'Perdue'}</span>
        <span class="main"><span class="t">contre ${esc(ds.byId[e.game.teams[1 - ti][0]].name)}</span><br><span class="s">${gameTitle(e.real) ? `${esc(gameTitle(e.real))} · ` : ''}${date(e.game.finishedAt)}</span></span>
        <span class="r" style="font-size:17px">${e.totals[ti]}<small>à ${e.totals[1 - ti]}</small></span></a></li>`;
    }).join('')}</ul>`;
  }
  return shell('Duo', body, { back, active: 'players' });
}

/** Tableau à une colonne par joueur (ou duo), le meilleur de chaque ligne surligné. */
function statTable(cols, S, sections, src, { duo = false, all = false } = {}) {
  const row = (r) => {
    const vals = S.map(r.get);
    const fmt = (v) => fmtRank(v, r.fmt);
    const best = bestColumns(vals, r.dir, fmt);
    return `<tr><th scope="row">${esc((duo && r.duo) || r.label)}</th>${vals.map((v, i) => {
      const sub = r.sub && v != null ? r.sub(S[i]) : '';
      return `<td class="${best[i] ? 'best' : ''}" style="--k:${cols[i].color}">${fmt(v)}${sub ? `<small>${sub}</small>` : ''}</td>`;
    }).join('')}</tr>`;
  };
  const head = (c) => {
    const inner = `${who(c.p, src)}<span class="nm">${esc(c.p.name)}</span>`;
    return duo ? `<a href="${duoHref(c.id, all)}">${inner}</a>` : inner;
  };
  // Deux tableaux aux colonnes identiques : l'en-tête reste figé sous le bandeau pendant qu'on descend
  const cls = `cmp ${duo ? 'duos ' : ''}${cols.length > (duo ? 3 : 4) ? 'wide' : `n${cols.length}`}`;
  const colgroup = `<colgroup><col class="lab">${'<col>'.repeat(cols.length)}</colgroup>`;
  return `<div class="panel cmp-wrap"><div class="cmp-head"><table class="${cls}" style="--n:${cols.length}">${colgroup}
    <thead><tr><td></td>${cols.map((c) => `<th scope="col" style="--k:${c.color}">${head(c)}</th>`).join('')}</tr></thead></table></div>
  <div class="cmp-scroll"><table class="${cls}" style="--n:${cols.length}">${colgroup}
    ${sections.map(([title, rows]) => {
      // Une ligne sans aucune valeur (jamais de contre, jamais appelé…) n'apporte rien
      const shown = rows.filter((r) => S.some((s) => r.get(s) != null));
      return shown.length ? `<tbody><tr class="sec"><th colspan="${cols.length + 1}" scope="colgroup"><span>${duo && title === 'Quand il prend' ? 'Quand le duo prend' : title}</span></th></tr>${shown.map(row).join('')}</tbody>` : '';
    }).join('')}
  </table></div></div>`;
}

/** Bouton « Comparer des joueurs » de l'onglet Joueurs (avec le menu sur le côté, Comparer y est déjà). */
const compareButton = () => (navMode() !== 'menu' && D().players.length > 1
  ? '<a class="btn light block" style="margin-top:12px" href="#/compare">Comparer des joueurs</a>' : '');

/** Comparer des duos ? (contrée seulement : au tarot, il n'y a pas d'équipes fixes) */
const cmpWhat = () => (ui.kind === 'tarot' ? 'players' : ui.cmp.what);
/** Données de la comparaison : le groupe affiché ou tous les groupes du téléphone, en joueurs ou en duos. */
function compareSource() {
  if (store.listGroups().length < 2) ui.cmp.scope = 'group';
  const src = ui.cmp.scope === 'all' ? cross() : D();
  return cmpWhat() === 'duos' ? duoSource(src) : src;
}
/** Change de portée en gardant les mêmes personnes quand elles existent des deux côtés. */
function setCompareScope(scope) {
  if (scope === ui.cmp.scope) return;
  const cur = store.getState().group?.id;
  const { people } = cross();
  const other = (id) => (scope === 'all'
    ? Object.values(people).find((x) => x.groups.some((g) => g.id === cur && g.pid === id))?.id
    : people[id]?.groups.find((g) => g.id === cur)?.pid);
  const { sel } = ui.cmp;
  sel.players = sel.players.map(({ id, slot }) => ({ id: other(id), slot })).filter((x) => x.id);
  sel.duos = sel.duos.map(({ id, slot }) => {
    const two = pairIds(id).map(other);
    return { id: two.every(Boolean) && pairId(two), slot };
  }).filter((x) => x.id);
  ui.cmp.scope = scope;
}

// 8 couleurs des courbes, puis 4 de plus (les noms et photos restent affichés partout)
const COMPARE_COLORS = [...SERIES_COLORS, '#0f8fa8', '#8a5a2b', '#a3278f', '#6b7685'];

/** Anneau : une part par joueur, proportionnelle à son % de victoires. */
function winRing(list, total) {
  const R = 42, C = 2 * Math.PI * R;
  const parts = list.filter((x) => x.pct > 0);
  const sum = parts.reduce((t, x) => t + x.pct, 0);
  const gap = parts.length > 1 ? 2.5 : 0;
  let at = 0;
  const arcs = parts.map((x) => {
    const len = (x.pct / sum) * C;
    const arc = `<circle cx="50" cy="50" r="${R}" fill="none" stroke="${x.color}" stroke-width="11"
      stroke-dasharray="${Math.max(0.5, len - gap)} ${C}" stroke-dashoffset="${-(at + gap / 2)}" transform="rotate(-90 50 50)"/>`;
    at += len;
    return arc;
  }).join('');
  return `<div class="cmp-ring"><svg viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="${R}" fill="none" stroke="var(--line)" stroke-width="11" opacity=".45"/>${arcs}</svg>
    <div><b>${total}</b><span>partie${total > 1 ? 's' : ''}</span></div></div>`;
}

function comparePage() {
  const tarot = ui.kind === 'tarot';
  const what = cmpWhat();
  const duo = what === 'duos';
  const src = compareSource();
  const { scope } = ui.cmp;
  const picks = ui.cmp.sel[what] = ui.cmp.sel[what].filter((x) => src.byId[x.id]);
  const sel = [...picks].sort((a, b) => a.slot - b.slot);
  const ids = sel.map((x) => x.id);
  const cols = sel.map(({ id, slot }) => ({ id, p: src.byId[id], color: COMPARE_COLORS[slot] }));
  const multi = store.listGroups().length > 1;
  // Deux duos ne se retrouvent dans une même partie que l'un contre l'autre
  const canMeet = !duo || (sel.length === 2 && new Set(ids.flatMap(pairIds)).size === 4);
  const mode = canMeet ? ui.cmp.mode[what] : 'any';
  const noun = duo ? 'duos' : 'joueurs';

  // Homonymes non reliés : on précise le groupe
  const count = {};
  src.players.forEach((p) => { count[p.name] = (count[p.name] || 0) + 1; });
  const where = (p) => (!duo && scope === 'all' && count[p.name] > 1 ? ` <span class="small muted">${esc((src.people[p.id]?.groups || []).map((g) => g.name).join(', '))}</span>` : '');

  const sw = (act, cur, opts, label) => `<div class="kind-switch rank-scope" role="group" aria-label="${label}" style="margin-top:8px">
    ${opts.map(([v, l]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${cur === v}">${l}</button>`).join('')}</div>`;
  let body = kindSwitch() + scoringSwitch();
  if (!tarot) body += sw('cmp-what', what, [['players', 'Joueurs'], ['duos', 'Duos']], 'Comparer des joueurs ou des duos');
  if (multi) body += sw('cmp-scope', scope, [['group', 'Ce groupe'], ['all', 'Tous mes groupes']], 'Joueurs proposés');
  // Beaucoup de duos possibles : les 12 qui ont le plus joué, le reste sur demande
  const list = duo && !ui.cmp.more ? src.players.filter((p, i) => i < 12 || ids.includes(p.id)) : src.players;
  const hidden = src.players.length - list.length;
  body += `<div class="cmp-h"><h2>${duo ? 'Duos' : 'Joueurs'} <span class="small muted" style="font:400 14px var(--body)">${sel.length}/${COMPARE_MAX}</span></h2>
      ${sel.length ? '<button class="link" data-act="cmp-none">Effacer</button>' : ''}<button class="link" data-act="cmp-all">Tous</button></div>
    <div class="chips ${duo ? 'duos' : ''}" role="group" aria-label="${duo ? 'Duos' : 'Joueurs'} à comparer">${list.map((p) => {
      const on = cols.find((c) => c.id === p.id);
      return `<button class="pchip" data-act="cmp-player" data-v="${p.id}" aria-pressed="${!!on}" style="${on ? `--k:${on.color}` : ''}">
        ${who(p, src, 's')}${duo ? `<span>${esc(p.name)}</span>` : `${esc(p.name)}${where(p)}<span class="key"></span>`}</button>`;
    }).join('')}</div>${hidden ? `<button class="link" data-act="cmp-more">Voir les ${hidden} autres duos</button>` : ''}`;
  if (sel.length < 2) {
    body += `<p class="muted" style="margin-top:16px">${duo && !src.players.length ? 'Aucun duo : jouez une première partie de contrée.' : sel.length ? `Choisissez encore au moins un ${duo ? 'duo' : 'joueur'}.` : `Choisissez de 2 à ${COMPARE_MAX} ${noun}.`}</p>`;
    return shell('Comparer', body, { back: '#/players', active: 'players' });
  }

  body += `<h2>Comparaison</h2>${canMeet ? sw('cmp-mode', mode, [['common', duo ? "L'un contre l'autre" : 'Parties ensemble'], ['any', 'Toutes']], 'Parties comptées') : ''}
    <p class="small muted" style="margin:8px 0 12px">${mode === 'common'
      ? (duo ? 'Seulement les parties où ces deux duos se sont affrontés.' : 'Seulement les parties où tous les joueurs choisis étaient présents.')
      : duo ? 'Toutes les parties que chaque duo a jouées en équipe.' : 'Toutes les parties de chacun, même celles jouées sans les autres.'}</p>`;

  const games = gamesFor(tarot ? src.tgames : src.sgames, ids, mode);
  const gids = new Set(games.map((g) => g.id));
  const hands = (tarot ? src.thands : src.shands).filter((h) => gids.has(h.gameId));
  if (!hands.length) {
    body += `<div class="empty panel"><p class="muted" style="margin:0">${mode === 'common'
      ? `${duo ? 'Ces deux duos ne se sont pas encore affrontés.' : `Ces ${sel.length} joueurs n'ont pas encore joué ${tarot ? 'au tarot' : 'à la contrée'} tous ensemble.`} Touchez « Toutes » pour comparer leurs parties séparément.`
      : `Aucune donne jouée par ces ${noun}.`}</p></div>`;
    return shell('Comparer', body, { back: '#/players', active: 'players' });
  }
  const stats = (tarot ? computeTarotStats : computeStats)(cols.map((c) => c.p), games, hands);
  const S = cols.map((c) => stats.get(c.id));

  // Victoires
  const evs = (tarot ? src.tevaluated.filter((e) => e.finished) : src.evaluated.filter((e) => e.winner !== null)).filter((e) => gids.has(e.game.id));
  const live = games.length - evs.length;
  const notes = [];
  if (sel.length === 2 && evs.length) {
    const [a, b] = cols.map((c) => esc(c.p.name));
    if (tarot) {
      const both = evs.filter((e) => ids.every((id) => e.game.players.includes(id)));
      const x = ahead(both.map((e) => e.rank), ids[0], ids[1]);
      if (both.length) notes.push(`<b>Qui finit devant l'autre :</b> ${a} ${x.a} – ${x.b} ${b}${x.tie ? ` (${x.tie} à égalité)` : ''}.`);
    } else {
      const x = duel(evs.map((e) => ({ teams: e.game.teams, winner: e.winner })), ids[0], ids[1]);
      if (x.against) notes.push(`<b>L'un contre l'autre :</b> ${a} ${x.a} – ${x.b} ${b}.`);
      if (x.together) notes.push(`<b>En équipe :</b> ${x.togetherWon} victoire${x.togetherWon > 1 ? 's' : ''} sur ${x.together}.`);
    }
  }
  if (evs.length && mode === 'common') notes.push('Chaque part de l\'anneau suit le % de victoires.');
  if (live) notes.push(`${live} partie${live > 1 ? 's' : ''} en cours : ${live > 1 ? 'leurs' : 'ses'} donnes comptent dans le tableau, pas encore dans les victoires.`);
  const wins = cols.map((c, i) => ({ ...c, pct: S[i].winPct, wins: S[i].wins, games: S[i].games }))
    .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || b.games - a.games);
  body += `<div class="panel"><h3 class="cmp-t">% de victoires</h3><div class="cmp-win">${mode === 'common' ? winRing(wins, evs.length) : ''}
      <ul>${wins.map((w) => `<li><i style="background:${w.color}"></i><span>${esc(w.p.name)}</span><em>${frac(w.wins, w.games)}</em><b>${pct(w.pct)}</b></li>`).join('')}</ul></div>
    ${notes.map((n) => `<p class="small muted" style="margin:10px 0 0">${n}</p>`).join('')}</div>`;

  // Tableau
  body += `${statTable(cols, S, tarot ? COMPARE_ROWS_T : COMPARE_ROWS_C, src, { duo, all: scope === 'all' })}
  <p class="small muted" style="margin-top:10px">${sel.length > (duo ? 3 : 4) ? `Faites glisser le tableau vers la gauche pour voir tous les ${noun}. ` : ''}${duo ? 'Touchez un duo en haut du tableau pour ouvrir sa fiche. ' : ''}Le meilleur de chaque ligne est surligné. ${tarot ? 'Prises et bouts décrivent' : "Prises et annonce moyenne décrivent"} une façon de jouer : pas de meilleur.</p>`;
  return shell('Comparer', body, { back: '#/players', active: 'players' });
}

function playersPage() {
  const d = D();
  let body = kindSwitch() + scoringSwitch();
  const imp = importButton();
  if (imp) body += `<div style="margin-top:12px">${imp}</div>`;
  if (!d.players.length) {
    body += '<p class="muted">Aucun joueur pour l\'instant.</p>';
  } else {
    body += compareButton();
    const rk = rankingBlock(false);
    body += rk.html;
    body += otherPlayersBlock(d, rk.rankedIds, (p) => {
      const s = d.stats.get(p.id);
      return `${s.games} partie${s.games > 1 ? 's' : ''} · prises ${s.takesMade}/${s.takes}`;
    });

    const duos = computeDuos(d.sgames, d.shands)
      .filter((x) => x.games >= 1)
      .sort((a, b) => b.winPct - a.winPct || b.games - a.games)
      .slice(0, 6);
    if (duos.length) {
      body += '<div class="cmp-h"><h2>Meilleurs duos</h2><button class="link" data-act="cmp-duos">Comparer les duos</button></div><ul class="list">';
      body += duos.map((x) => `<li><a class="item" href="${duoHref(pairId(x.ids))}" style="text-decoration:none;color:inherit">
          <div class="av-pair">${x.ids.map((id) => avatar(P(id), 's')).join('')}</div>
          <span class="main"><span class="t">${x.ids.map((id) => esc(P(id).name)).join(' & ')}</span><br>
          <span class="s">${x.wins} victoire${x.wins > 1 ? 's' : ''} sur ${x.games} partie${x.games > 1 ? 's' : ''}</span></span>
          <span class="r">${pct(x.winPct)}</span></a></li>`).join('');
      body += '</ul>';
    }
  }
  const fab = '<button class="btn block" data-act="add-player">Ajouter un joueur</button>';
  return shell('Joueurs', body, { fab, active: 'players' });
}

function playerPage(id, opts = {}) {
  const d = opts.ctx || D();
  const p = d.byId[id];
  if (!p) return shell('Joueur', '<p class="muted">Ce joueur n\'existe plus.</p>', { back: '#/players' });
  const s = d.stats.get(id);
  const fav = s.favSuit ? `${suitHtml(s.favSuit)} ${SUITS[s.favSuit].label}` : '–';
  const streak = s.streak > 0 ? `${s.streak} victoire${s.streak > 1 ? 's' : ''}` : s.streak < 0 ? `${-s.streak} défaite${s.streak < -1 ? 's' : ''}` : '–';

  let body = `
    <div class="hero felt">
      ${zoomableAvatar(p)}
      <div style="min-width:0;flex:1"><h2>${esc(p.name)}</h2>
        <p>${opts.game ? `${esc(gameTitle(opts.game) || 'Cette partie')} · ${s.handsDealt} donne${s.handsDealt > 1 ? 's' : ''}` : `${s.games} partie${s.games > 1 ? 's' : ''} · ${s.handsPlayed} donnes jouées`}</p>
        ${profileActions(p, opts)}
      </div>
    </div>
    <div style="margin-top:14px">${scopeOrKindSwitch(id, opts)}</div>
    ${opts.game ? gameSummary(d, id, false) : `
    <h2>Parties</h2>
    <div class="kpis">
      <div class="kpi blue"><div class="v">${pct(s.winPct)}</div><div class="l">de victoires</div></div>
      <div class="kpi red"><div class="v">${pct(s.lossPct)}</div><div class="l">de défaites</div></div>
      <div class="kpi"><div class="v">${s.wins}/${s.games}</div><div class="l">parties gagnées</div></div>
    </div>
    <div class="panel" style="margin-top:10px"><dl class="dl">
      <dt>Série en cours</dt><dd>${streak}</dd>
      <dt>Meilleure série de victoires</dt><dd>${s.bestStreak || '–'}</dd>
    </dl></div>`}

    <h2>Prises</h2>
    <div class="kpis">
      <div class="kpi green"><div class="v">${s.takesMade}/${s.takes}</div><div class="l">prises réussies (solo + partagées)</div></div>
      <div class="kpi green"><div class="v">${pct(s.takeMadePct)}</div><div class="l">de réussite</div></div>
      <div class="kpi red"><div class="v">${pct(s.takeFailPct)}</div><div class="l">de chutes</div></div>
    </div>
    <div class="panel" style="margin-top:10px">
      ${s.takes ? `<div class="meter" aria-hidden="true"><span style="width:${s.takeMadePct}%"></span></div>` : ''}
      <dl class="dl">
        <dt>Prises sur les donnes jouées</dt><dd>${s.takes}/${s.handsDealt} (${pct(s.takeRate)})</dd>
        <dt>Prises solo réussies</dt><dd>${s.soloMade}/${s.soloTakes} (${pct(s.soloPct)})</dd>
        <dt>Prises partagées réussies</dt><dd>${s.sharedMade}/${s.sharedTakes} (${pct(s.sharedPct)})</dd>
        <dt>Annonce moyenne (toutes ses prises)</dt><dd>${num(s.avgBid)}</dd>
        <dt>Annonce moyenne (contrats réussis)</dt><dd>${num(s.avgBidMade)}</dd>
        <dt>Points faits moyens (contrats réussis)</dt><dd>${num(s.avgPointsMade)}</dd>
        <dt>Avance sur l'annonce (réussis)</dt><dd>${s.avgMargin == null ? '–' : `+${num(s.avgMargin)}`}</dd>
        <dt>Points manquants (chutés)</dt><dd>${s.avgMiss == null ? '–' : `−${num(s.avgMiss)}`}</dd>
        <dt>Couleur préférée</dt><dd>${fav}</dd>
        <dt>Capots réalisés (annoncés)</dt><dd>${s.capots} (${s.capotsAnnounced})</dd>
        <dt>Générales réussies</dt><dd>${s.generales}</dd>
        <dt>Belotes</dt><dd>${s.belotes}</dd>
      </dl>
      ${bidReading(s)}
    </div>

    <h2>Contres et défense</h2>
    <div class="kpis">
      <div class="kpi gold"><div class="v">${s.coinchesWon}/${s.coinches}</div><div class="l">contres réussis</div></div>
      <div class="kpi gold"><div class="v">${s.surcoinchesWon}/${s.surcoinches}</div><div class="l">surcontres réussis</div></div>
      <div class="kpi blue"><div class="v">${pct(s.defensePct)}</div><div class="l">chutes infligées en défense</div></div>
    </div>`;

  if (opts.game) {
    body += playerGameChart(id, opts.game, d, false);
    return shell('Cette partie', body, { back: opts.back, active: 'home' });
  }

  // Duos
  const partnerRows = Object.entries(s.partners).sort((a, b) => b[1].games - a[1].games);
  body += '<h2>Partenaires et adversaires</h2><div class="panel"><dl class="dl">';
  body += `<dt>Meilleur partenaire</dt><dd>${s.bestPartner ? `<a class="link" href="${duoHref(pairId([id, s.bestPartner.id]), opts.cross)}">${esc(P(s.bestPartner.id).name)} (${pct(s.bestPartner.winPct)})</a>` : '–'}</dd>`;
  body += `<dt>Adversaire le plus redouté</dt><dd>${s.nemesis ? `${esc(P(s.nemesis.id).name)} (${pct(s.nemesis.winPct)})` : '–'}</dd>`;
  body += '</dl>';
  if (!s.bestPartner && s.games) body += '<p class="small muted" style="margin:8px 0 0">Il faut au moins 2 parties avec le même partenaire ou adversaire.</p>';
  body += '</div>';
  if (partnerRows.length) {
    body += '<ul class="list" style="margin-top:10px">';
    body += partnerRows.map(([pid, v]) => `<li><div class="item">${avatar(P(pid), 's')}
      <span class="main"><span class="t">avec ${esc(P(pid).name)}</span><br><span class="s">${v.wins} victoire${v.wins > 1 ? 's' : ''} sur ${v.games}</span></span>
      <span class="r">${pct((100 * v.wins) / v.games)}</span></div></li>`).join('');
    body += '</ul>';
  }

  // Évolution
  body += profileChart(id, d, false, opts);

  // Historique
  const mine = d.evaluated.filter((e) => e.winner !== null && (e.game.teams[0].includes(id) || e.game.teams[1].includes(id))).slice(0, 10);
  if (mine.length) {
    body += '<h2>Dernières parties</h2><ul class="list">';
    body += mine.map((e) => {
      const ti = teamOf(e.game.teams, id);
      const won = e.winner === ti;
      const partner = e.game.teams[ti].find((x) => x !== id);
      return `<li><a class="item" ${opts.cross ? '' : `href="#/game/${e.game.id}"`} style="text-decoration:none;color:inherit">
        <span class="tag ${won ? 'ok' : 'ko'}" style="margin:0">${won ? 'Gagnée' : 'Perdue'}</span>
        <span class="main"><span class="t">${gameTitle(e.game) ? `${esc(gameTitle(e.game))} · ` : ''}avec ${esc(P(partner).name)}</span><br><span class="s">contre ${teamNames(e.game.teams[1 - ti])} · ${date(e.game.finishedAt)}</span></span>
        <span class="r" style="font-size:17px">${e.totals[ti]}<small>à ${e.totals[1 - ti]}</small></span></a></li>`;
    }).join('');
    body += '</ul>';
  }
  return shell(opts.cross ? 'Tous groupes' : 'Profil', body, { back: opts.back || '#/players', active: 'players' });
}

// ============================================================ PROFILS RELIÉS (tous groupes)
/** Boutons sous le nom dans un profil. */
function profileActions(p, opts) {
  const btn = 'class="btn light" style="margin-top:10px;min-height:38px;padding:8px 14px"';
  if (opts.cross) {
    const groups = opts.groups || [];
    return `<p class="small" style="margin-top:6px">${groups.length} groupe${groups.length > 1 ? 's' : ''} : ${groups.map((g) => esc(g.name)).join(', ')}</p>`;
  }
  if (opts.game) return '';   // fiche d'une partie : on reste léger (Modifier/Relier sont dans la carrière)
  let html = `<button ${btn} data-act="edit-player" data-id="${p.id}">Modifier</button>`;
  if (D().players.length > 1) html += ` <button ${btn} data-act="cmp-from" data-id="${p.id}">Comparer</button>`;
  // Supprimer : si une partie l'en empêche, l'app dit laquelle
  html += ` <button class="btn danger" style="margin-top:10px;min-height:38px;padding:8px 14px" data-act="delete-player" data-id="${p.id}">Supprimer</button>`;
  const linked = linkedProfiles(p.personId);
  if (store.listGroups().length > 1) {
    html += ` <button ${btn} data-act="link-open" data-id="${p.id}">${linked.length > 1 ? 'Liens' : 'Relier à un autre groupe'}</button>`;
  }
  if (linked.length > 1) {
    html += `<button class="btn gold" style="margin-top:10px;min-height:38px;padding:8px 14px;width:100%" data-act="person" data-id="${p.personId}">Toutes ses stats · ${linked.length} groupes</button>`;
  }
  return `<div class="row wrap" style="gap:8px">${html}</div>`;
}

/** Graphique d'évolution d'un joueur, statistique au choix. */
function profileChart(id, d, tarot, opts = {}) {
  const STATS = tarot ? TAROT_TIMELINE_STATS : TIMELINE_STATS;
  const key = tarot ? ui.pchartT : ui.pchartC;
  const stat = STATS.find((x) => x.key === key) || STATS[0];
  const tl = tarot ? d.ttimeline : d.timeline;
  // Seulement les parties de ce joueur, dans l'ordre chronologique
  const idx = tl.points.map((pt, i) => (pt.players.includes(id) ? i : -1)).filter((i) => i >= 0);
  const pctStat = stat.unit === '%';
  const fmt = pctStat ? (v) => `${Math.round(v)} %` : stat.unit === 'rang' || stat.key === 'avgBouts' ? (v) => num(v, 1) : (v) => num(v);
  const model = {
    title: stat.label,
    series: [{ id, name: P(id).name, color: SERIES_COLORS[0], values: idx.map((i) => tl.series[id]?.[i]?.[stat.key] ?? null), played: idx.map(() => true) }],
    heads: idx.map((i, k) => (tl.points[i].live ? 'Partie en cours (provisoire)' : `Sa partie ${k + 1} · ${date(tl.points[i].t)}`)),
    ticks: idx.map((i, k) => (tl.points[i].live ? 'direct' : String(k + 1))),
    live: idx.map((i) => !!tl.points[i].live),
    pct: pctStat, zeroBase: stat.unit === '', invert: stat.key === 'avgRank', fmt,
  };
  const hasLive = model.live.some(Boolean);
  ui.bindQueue.push(['.pchart-card', model]);
  return `<h2>Évolution</h2><div class="panel pchart-card">
    <div class="field" style="margin-top:0"><label for="pchart-stat">Statistique</label>
      <select class="input" id="pchart-stat" data-pchart>
        ${STATS.map((x) => `<option value="${x.key}" ${x.key === stat.key ? 'selected' : ''}>${x.label}</option>`).join('')}
      </select></div>
    ${multiLineChart(model)}
    <p class="small muted" style="margin:6px 0 0">Valeur cumulée après chacune de ses parties${opts.cross ? ', tous groupes confondus' : ''}. Touchez la courbe pour lire les valeurs.</p>
    ${hasLive ? liveNote() : ''}
  </div>`;
}

/** Profil « tous groupes » d'une personne (fiches reliées). */
function personPage(personId) {
  const c = cross();
  const person = c.people[personId];
  if (!person) return shell('Toutes ses stats', '<p class="muted">Ce profil n\'est relié à aucun autre groupe.</p>', { back: '#/players' });
  pMap = c.byId;
  try {
    const here = person.groups.find((g) => g.id === store.getState().group?.id);
    const opts = { ctx: c, cross: true, groups: person.groups, back: here ? `#/player/${here.pid}` : '#/players' };
    return ui.kind === 'tarot' ? tarotPlayerPage(personId, opts) : playerPage(personId, opts);
  } finally {
    pMap = null;
  }
}

// ---------- Feuille : reprendre des joueurs d'un autre groupe
/**
 * Joueurs des autres groupes du téléphone qu'on peut reprendre dans le groupe affiché.
 * Une même personne (fiches déjà reliées) n'apparaît qu'une fois.
 * Statut : 'new' (sera créée), 'same' (un joueur du même nom existe ici : il sera relié),
 * 'here' (déjà dans ce groupe).
 */
function importCandidates() {
  const cur = store.getState().group?.id;
  const here = D().players;
  const herePersons = new Set(here.map((p) => p.personId).filter(Boolean));
  const seen = new Set();
  const out = [];
  for (const g of store.listGroups()) {
    if (g.id === cur) continue;
    const players = store.listIn(g.id, 'player').sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    const rows = [];
    for (const q of players) {
      if (q.personId && seen.has(q.personId)) continue;
      if (q.personId) seen.add(q.personId);
      const same = here.find((p) => p.name.trim().toLowerCase() === q.name.trim().toLowerCase());
      const status = q.personId && herePersons.has(q.personId) ? 'here' : same ? 'same' : 'new';
      rows.push({ key: `${g.id}:${q.id}`, gid: g.id, q, status });
    }
    if (rows.length) out.push({ group: g, rows });
  }
  return out;
}
const hasImportable = () => importCandidates().some((x) => x.rows.some((r) => r.status !== 'here'));
const importButton = (cls = 'btn light block') => (hasImportable()
  ? `<button class="${cls}" data-act="import-open">Reprendre des joueurs d'un autre groupe</button>` : '');

function importSheet() {
  const sel = ui.sheet.draft.sel;
  const groups = importCandidates();
  let html = `${sheetHead('Reprendre des joueurs')}<div class="sheet-body">
    <p class="small muted" style="margin:0 0 6px">Touchez les joueurs à ajouter à <b>${esc(store.getState().group.name)}</b>.
    Leur fiche sera reliée à celle de l'autre groupe : même photo, et « Toutes ses stats » additionne les deux groupes.
    Les statistiques de chaque groupe restent séparées.</p>`;
  for (const { group, rows } of groups) {
    const free = rows.filter((r) => r.status !== 'here');
    const allOn = free.length && free.every((r) => sel.includes(r.key));
    html += `<div class="field"><span class="lab" style="display:flex;justify-content:space-between;align-items:baseline">${esc(group.name)}
      ${free.length ? `<button class="link" data-act="import-all" data-g="${group.id}">${allOn ? 'Aucun' : 'Tous'}</button>` : ''}</span><div class="pick">`;
    html += rows.map((r) => {
      if (r.status === 'here') return `<button disabled aria-pressed="false" title="Déjà dans ce groupe">${avatar(r.q, 's')}${esc(r.q.name)} ✓</button>`;
      const on = sel.includes(r.key);
      return `<button data-act="import-toggle" data-v="${r.key}" aria-pressed="${on}">${avatar(r.q, 's')}${esc(r.q.name)}${r.status === 'same' ? ' <small>(relier)</small>' : ''}</button>`;
    }).join('');
    html += '</div></div>';
  }
  html += `<p class="small muted" style="margin-top:16px">✓ : déjà dans ce groupe. « relier » : un joueur du même nom existe déjà ici ; sa fiche sera reliée au lieu d'en créer une deuxième.</p></div>
    <div class="sheet-foot"><button class="btn gold block" data-act="import-do" ${sel.length ? '' : 'disabled'}>${sel.length ? `Ajouter ${sel.length} joueur${sel.length > 1 ? 's' : ''}` : 'Choisissez des joueurs'}</button></div>`;
  return html;
}

/** Crée (ou relie) dans le groupe affiché les fiches choisies des autres groupes. */
function importPlayers(keys) {
  let created = 0, linked = 0;
  for (const key of keys) {
    const [gid, qid] = key.split(':');
    const q = store.listIn(gid, 'player').find((x) => x.id === qid);
    if (!q) continue;
    const here = D().players;
    if (q.personId && here.some((p) => p.personId === q.personId)) continue;   // déjà là
    const same = here.find((p) => p.name.trim().toLowerCase() === q.name.trim().toLowerCase());
    if (same) { linkProfiles(same.id, gid, qid); linked++; continue; }
    const personId = q.personId || store.uuid();
    if (!q.personId) store.patchIn(gid, qid, { personId });
    store.put('player', { name: q.name, photo: q.photo || null, personId, createdAt: Date.now() });
    created++;
  }
  return { created, linked };
}

// ---------- Feuille : relier une fiche à d'autres groupes
function linkSheet() {
  const { pid } = ui.sheet.draft;
  const me = store.get(pid);
  const others = store.listGroups().filter((g) => g.id !== store.getState().group.id);
  let html = `${sheetHead(`Relier ${esc(me?.name || '')}`)}<div class="sheet-body">
    <p class="small muted" style="margin:0 0 6px">Touchez la fiche de ${esc(me?.name || '')} dans chacun de vos autres groupes.
    Ses statistiques seront additionnées dans « Toutes ses stats », et sa photo sera la même partout.</p>`;
  for (const g of others) {
    const players = store.listIn(g.id, 'player').sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    html += `<div class="field"><span class="lab">${esc(g.name)}</span>`;
    if (!players.length) html += '<p class="small muted">Aucun joueur dans ce groupe.</p>';
    else {
      html += '<div class="pick">';
      html += players.map((q) => {
        const on = !!me?.personId && q.personId === me.personId;
        return `<button data-act="${on ? 'unlink' : 'link-to'}" data-g="${g.id}" data-v="${q.id}" aria-pressed="${on}">
          ${avatar(q, 's')}${esc(q.name)}${on ? ' ✓' : ''}</button>`;
      }).join('');
      html += '</div>';
    }
    html += '</div>';
  }
  html += `<p class="small muted" style="margin-top:16px">Touchez une fiche reliée (✓) pour retirer le lien.</p></div>
    <div class="sheet-foot"><button class="btn gold block" data-act="sheet-close">Terminé</button></div>`;
  return html;
}

/** Relie la fiche pid (groupe affiché) à la fiche otherPid du groupe gid. */
function linkProfiles(pid, gid, otherPid) {
  const me = store.get(pid);
  const other = store.listIn(gid, 'player').find((q) => q.id === otherPid);
  if (!me || !other) return;
  const personId = me.personId || other.personId || store.uuid();
  // Une seule fiche par groupe pour une même personne
  for (const q of store.listIn(gid, 'player')) {
    if (q.personId === personId && q.id !== otherPid) store.patchIn(gid, q.id, { personId: null });
  }
  // Si l'autre fiche était déjà reliée à d'autres, on fusionne les deux personnes
  if (other.personId && other.personId !== personId) {
    for (const g of store.listGroups()) {
      for (const q of store.listIn(g.id, 'player')) {
        if (q.personId === other.personId) {
          if (g.id === store.getState().group.id) store.patch(q.id, { personId });
          else store.patchIn(g.id, q.id, { personId });
        }
      }
    }
  }
  const photo = me.photo || other.photo || null;
  if (me.personId !== personId || (!me.photo && photo)) store.patch(pid, { personId, photo });
  store.patchIn(gid, otherPid, { personId, photo });
}

/** Recopie la photo d'une fiche dans toutes les fiches reliées des autres groupes. */
function propagatePhoto(pid) {
  const me = store.get(pid);
  if (!me?.personId) return;
  const here = store.getState().group.id;
  for (const g of store.listGroups()) {
    if (g.id === here) continue;
    for (const q of store.listIn(g.id, 'player')) {
      if (q.personId === me.personId && (q.photo || null) !== (me.photo || null)) store.patchIn(g.id, q.id, { photo: me.photo || null });
    }
  }
}

// ---------- Feuille : mes groupes
function groupsSheet() {
  const groups = store.listGroups();
  const active = store.getState().group?.id;
  const cloud = store.cloudConfigured;
  return `${sheetHead('Mes groupes', '<button class="link" data-act="launch-menu" style="margin-right:8px">Menu d\'accueil</button>')}<div class="sheet-body">
    <ul class="list" style="margin-top:4px">
      ${groups.map((g) => `<li><button class="item" data-act="switch-group" data-id="${g.id}">
        <span class="gdot ${g.id === active ? 'on' : ''}"></span>
        <span class="main"><span class="t">${esc(g.name)}</span><br><span class="s">${g.local ? 'Sur ce téléphone uniquement' : `Code ${esc(g.code)}`}</span></span>
        ${g.id === active ? '<span class="tag ok" style="margin:0">affiché</span>' : ''}</button></li>`).join('')}
    </ul>
    ${cloud ? `<div class="field"><label for="add-code">Rejoindre un autre groupe</label>
      <input class="input" id="add-code" placeholder="Code à 8 caractères" autocomplete="off" autocapitalize="characters" maxlength="12"
        style="text-transform:uppercase;letter-spacing:.12em;font-weight:700">
      <button class="btn block" style="margin-top:8px" data-act="add-join">Rejoindre</button></div>` : ''}
    <div class="field"><label for="add-name">Créer un nouveau groupe</label>
      <input class="input" id="add-name" placeholder="Nom du groupe" maxlength="60">
      <button class="btn gold block" style="margin-top:8px" data-act="add-create">Créer le groupe</button></div>
  </div>`;
}

/** Légende du point provisoire. */
function liveNote() {
  return `<p class="small muted live-note" style="margin:6px 0 0"><i></i>Pointillés : partie en cours, mis à jour à chaque donne.
    Les victoires et places ne comptent qu'à la fin de la partie.</p>`;
}

/** Graphique « Évolution des scores » dans l'écran d'une partie (donne par donne). */
// Statistiques proposées dans le graphique d'une partie.
// scope : 'both' = cette partie et carrière ; 'career' = carrière seulement.
const GAME_STATS_C = [
  { key: 'takeMadePct', label: '% de prises réussies', unit: '%' },
  { key: 'takeRate', label: '% de prises sur les donnes jouées', unit: '%' },
  { key: 'takesMade', label: 'Prises réussies', unit: '' },
  { key: 'takes', label: 'Prises tentées', unit: '' },
  { key: 'avgPointsMade', label: 'Points faits moyens (contrats réussis)', unit: 'pts' },
  { key: 'avgMargin', label: 'Avance sur l\'annonce (contrats réussis)', unit: 'pts' },
  { key: 'avgMiss', label: 'Points manquants (contrats chutés)', unit: 'pts' },
  { key: 'avgBid', label: 'Annonce moyenne', unit: 'pts' },
  { key: 'coinchesWon', label: 'Contres réussis', unit: '' },
  { key: 'defensePct', label: '% de chutes infligées en défense', unit: '%' },
  { key: 'belotes', label: 'Belotes', unit: '' },
  { key: 'capots', label: 'Capots', unit: '' },
  { key: 'winPct', label: '% de victoires', unit: '%', scope: 'career' },
  { key: 'score', label: 'Score des équipes', unit: 'pts', scope: 'game' },
];
const GAME_STATS_T = [
  { key: 'takePct', label: '% de prises réussies', unit: '%' },
  { key: 'takeRate', label: '% de prises sur les donnes jouées', unit: '%' },
  { key: 'takesMade', label: 'Prises réussies', unit: '' },
  { key: 'takes', label: 'Prises tentées', unit: '' },
  { key: 'sharePetite', label: 'Part de Petites dans ses prises', unit: '%' },
  { key: 'shareGarde', label: 'Part de Gardes dans ses prises', unit: '%' },
  { key: 'shareGardeSans', label: 'Part de Gardes sans dans ses prises', unit: '%' },
  { key: 'shareGardeContre', label: 'Part de Gardes contre dans ses prises', unit: '%' },
  { key: 'avgGainMade', label: 'Gain moyen par prise réussie', unit: 'pts' },
  { key: 'avgBouts', label: 'Bouts moyens quand il prend', unit: 'dec' },
  { key: 'called', label: 'Fois appelé (à 5)', unit: '', five: true },
  { key: 'calledPct', label: '% de réussite comme appelé (à 5)', unit: '%', five: true },
  { key: 'defensePct', label: '% de contrats chutés en défense', unit: '%' },
  { key: 'pabMade', label: 'Petits au bout réussis', unit: '' },
  { key: 'poignees', label: 'Poignées', unit: '' },
  { key: 'winPct', label: '% de victoires', unit: '%', scope: 'career' },
  { key: 'avgRank', label: 'Place moyenne', unit: 'dec', scope: 'career' },
  { key: 'score', label: 'Score des joueurs', unit: 'pts', scope: 'game' },
];

/**
 * Graphique de la partie : statistique au choix, une courbe par joueur, donne après donne.
 * ui.gameView = 'game' : statistiques de cette partie seulement ;
 * 'career' : statistiques de carrière (toutes les parties du groupe), mises à jour à chaque donne.
 */
function gameLiveChart(e, tarot) {
  const rows = e.rows;
  if (!rows.length) return '';
  const g = e.game;
  const d = D();
  const career = ui.gameView === 'career';
  const pids = tarot ? g.players : [...g.teams[0], ...g.teams[1]];
  const avail = (tarot ? GAME_STATS_T : GAME_STATS_C).filter((x) =>
    (career ? x.scope !== 'game' : x.scope !== 'career') && (!x.five || pids.length === 5));
  let key = tarot ? ui.gstatT : ui.gstatC;
  if (!avail.some((x) => x.key === key)) key = avail[0].key;
  const stat = avail.find((x) => x.key === key);
  const heads = ['Début de la partie', ...rows.map((r, i) => `Donne ${i + 1}${r.hand.passed ? ' (passée)' : ''}`)];
  const ticks = ['0', ...rows.map((_, i) => String(i + 1))];
  const all = heads.map(() => true);
  let series;
  let ref = null;

  if (stat.key === 'score') {
    if (tarot) {
      series = g.players.map((pid, k) => ({
        id: pid, name: P(pid).name, color: SERIES_COLORS[k], values: [0, ...rows.map((r) => r.totals[pid])], played: all,
      }));
    } else {
      series = [0, 1].map((ti) => ({
        id: `t${ti}`, name: teamName(g, ti), color: teamCol(g, ti).c, values: [0, ...rows.map((r) => r.totals[ti])], played: all,
      }));
      ref = { value: g.rules.target, label: `Objectif ${g.rules.target}` };
    }
  } else {
    // Statistiques recalculées après chaque donne de la partie
    const thisHands = rows.map((r) => r.hand);
    const players = d.players.filter((p) => pids.includes(p.id));
    const otherHands = career ? (tarot ? d.thands : d.hands).filter((h) => h.gameId !== g.id) : [];
    const games = career ? (tarot ? d.tgames : d.games) : [g];
    const snaps = [];
    for (let k = 0; k <= thisHands.length; k++) {
      const hs = [...otherHands, ...thisHands.slice(0, k)];
      // La partie n'est terminée qu'au dernier point (sinon victoires et places bougeraient trop tôt)
      const gs = games.map((x) => (x.id === g.id && k < thisHands.length ? { ...x, finishedAt: null, winner: null, rules: { ...x.rules, stoppedEarly: false } } : x));
      snaps.push(tarot ? computeTarotStats(players, gs, hs) : computeStats(players, gs, hs));
    }
    series = pids.map((pid, k) => ({
      id: pid, name: P(pid).name, color: SERIES_COLORS[k], values: snaps.map((S) => S.get(pid)?.[stat.key] ?? null), played: all,
    }));
  }

  const pctStat = stat.unit === '%';
  const fmt = pctStat ? (v) => `${Math.round(v)} %` : stat.unit === 'dec' ? (v) => num(v, 1) : (v) => num(v);
  const model = {
    title: stat.label, series, heads, ticks, ref, fmt,
    pct: pctStat, zeroBase: stat.unit === '', invert: stat.key === 'avgRank',
    empty: 'Les courbes apparaîtront après la première donne.',
  };
  ui.bindQueue.push(['.gchart-card', model]);
  return `<div class="panel gchart-card" style="margin-top:12px">
    <div class="field" style="margin-top:0"><label for="gchart-stat">Graphique</label>
      <select class="input" id="gchart-stat" data-gchart>
        ${avail.map((x) => `<option value="${x.key}" ${x.key === stat.key ? 'selected' : ''}>${x.label}</option>`).join('')}
      </select></div>
    ${multiLineChart(model)}
    <p class="small muted" style="margin:6px 0 0">${stat.key === 'score'
      ? 'Scores après chaque donne.'
      : career
        ? 'Statistiques de carrière (toutes les parties du groupe), recalculées après chaque donne de cette partie.'
        : 'Statistiques de cette partie seulement, recalculées après chaque donne.'}
    Touchez la courbe pour lire les valeurs.</p>
  </div>`;
}

// ============================================================ STATS D'UN JOUEUR POUR UNE PARTIE
/** Fiche d'un joueur calculée uniquement sur une partie (même présentation que la carrière). */
function gamePlayerPage(gid, pid) {
  const g = store.get(gid);
  if (!g) return shell('Partie', '<p class="muted">Cette partie n\'existe plus.</p>', { back: '#/' });
  const tarot = g.type === 'tarot';
  setKind(tarot ? 'tarot' : 'contree');
  const d = D();
  const ctx = buildData(d.players, [g], d.byGame.get(gid) || []);
  const opts = { ctx, game: g, back: `#/game/${gid}` };
  return tarot ? tarotPlayerPage(pid, opts) : playerPage(pid, opts);
}

/** En haut d'une fiche : « Cette partie | Carrière » si on vient d'une partie, sinon Contrée | Tarot. */
function scopeOrKindSwitch(pid, opts) {
  const gid = opts.game?.id || opts.fromGame;
  if (!gid) return kindSwitch() + scoringSwitch();
  return `<div class="kind-switch" role="group" aria-label="Période">
    <a href="#/gplayer/${gid}/${pid}" role="button" aria-pressed="${!!opts.game}">Cette partie</a>
    <a href="#/player/${pid}/${gid}" role="button" aria-pressed="${!opts.game}">Carrière</a>
  </div>`;
}

/** Résumé de la partie pour ce joueur (remplace le bloc « Parties » de la carrière). */
function gameSummary(ctx, pid, tarot) {
  const e = tarot ? ctx.tevaluated[0] : ctx.evaluated[0];
  if (!e) return '';
  if (tarot) {
    const status = e.finished ? (e.rank[pid] === 1 ? 'Gagnée' : 'Terminée') : 'En cours';
    return `<h2>La partie</h2>
      <div class="kpis">
        <div class="kpi blue"><div class="v">${RANK_LABEL(e.rank[pid])}</div><div class="l">${e.finished ? 'place finale' : 'place actuelle'}</div></div>
        <div class="kpi ${e.totals[pid] < 0 ? 'red' : 'green'}"><div class="v">${signed(e.totals[pid])}</div><div class="l">points</div></div>
        <div class="kpi"><div class="v">${e.played}</div><div class="l">donnes jouées</div></div>
      </div>
      <div class="panel" style="margin-top:10px"><dl class="dl">
        <dt>Statut</dt><dd>${status}</dd>
        <dt>Tarot à</dt><dd>${e.game.players.length} joueurs</dd>
        <dt>Commencée le</dt><dd>${dateTime(e.game.startedAt)}</dd>
      </dl></div>`;
  }
  const ti = teamOf(e.game.teams, pid);
  const partner = e.game.teams[ti].find((x) => x !== pid);
  const status = e.winner === null ? 'En cours' : e.winner === ti ? 'Gagnée' : 'Perdue';
  return `<h2>La partie</h2>
    <div class="kpis">
      <div class="kpi"><div class="v" style="color:${teamCol(e.game, ti).c}">${e.totals[ti]}</div><div class="l">points de son équipe</div></div>
      <div class="kpi"><div class="v">${e.totals[1 - ti]}</div><div class="l">points adverses</div></div>
      <div class="kpi ${status === 'Gagnée' ? 'green' : status === 'Perdue' ? 'red' : ''}"><div class="v" style="font-size:22px">${status}</div><div class="l">objectif ${e.game.rules.target}</div></div>
    </div>
    <div class="panel" style="margin-top:10px"><dl class="dl">
      <dt>Partenaire</dt><dd>${esc(P(partner).name)} (${teamName(e.game, ti)})</dd>
      <dt>Adversaires</dt><dd>${teamNames(e.game.teams[1 - ti])}</dd>
      <dt>Commencée le</dt><dd>${dateTime(e.game.startedAt)}</dd>
    </dl></div>`;
}

/** Évolution, donne après donne, d'une statistique de ce joueur dans la partie. */
function playerGameChart(pid, g, ctx, tarot) {
  const rows = (tarot ? ctx.tevaluated[0] : ctx.evaluated[0])?.rows || [];
  const avail = (tarot ? GAME_STATS_T : GAME_STATS_C).filter((x) => !x.scope && (!x.five || (g.players || []).length === 5));
  let key = tarot ? ui.gstatT : ui.gstatC;
  if (!avail.some((x) => x.key === key)) key = avail[0].key;
  const stat = avail.find((x) => x.key === key);
  const player = ctx.players.filter((p) => p.id === pid);
  const hands = rows.map((r) => r.hand);
  const values = [];
  for (let k = 0; k <= hands.length; k++) {
    const gg = k < hands.length ? { ...g, finishedAt: null, winner: null, rules: { ...g.rules, stoppedEarly: false } } : g;
    const S = tarot ? computeTarotStats(player, [gg], hands.slice(0, k)) : computeStats(player, [gg], hands.slice(0, k));
    values.push(S.get(pid)?.[stat.key] ?? null);
  }
  const heads = ['Début de la partie', ...rows.map((r, i) => `Donne ${i + 1}${r.hand.passed ? ' (passée)' : ''}`)];
  const pctStat = stat.unit === '%';
  const model = {
    title: stat.label,
    series: [{ id: pid, name: P(pid).name, color: SERIES_COLORS[0], values, played: heads.map(() => true) }],
    heads, ticks: ['0', ...rows.map((_, i) => String(i + 1))],
    pct: pctStat, zeroBase: stat.unit === '', invert: false,
    fmt: pctStat ? (v) => `${Math.round(v)} %` : stat.unit === 'dec' ? (v) => num(v, 1) : (v) => num(v),
    empty: 'La courbe apparaîtra après la première donne.',
  };
  ui.bindQueue.push(['.gchart-card', model]);
  return `<h2>Évolution dans la partie</h2><div class="panel gchart-card">
    <div class="field" style="margin-top:0"><label for="gchart-stat">Statistique</label>
      <select class="input" id="gchart-stat" data-gchart>
        ${avail.map((x) => `<option value="${x.key}" ${x.key === stat.key ? 'selected' : ''}>${x.label}</option>`).join('')}
      </select></div>
    ${rows.length ? multiLineChart(model) : '<p class="muted">La courbe apparaîtra après la première donne.</p>'}
    <p class="small muted" style="margin:6px 0 0">Valeur après chaque donne de cette partie. Touchez la courbe pour lire les valeurs.</p>
  </div>`;
}

// ============================================================ GRAPHIQUES
function chartsPage() {
  const d = D();
  const tarot = ui.kind === 'tarot';
  const tl = tarot ? d.ttimeline : d.timeline;
  const STATS = tarot ? TAROT_TIMELINE_STATS : TIMELINE_STATS;
  const allStats = (id) => (tarot ? d.tstats : d.stats).get(id);
  // Sélection par défaut : les 4 joueurs qui ont le plus joué
  if (!ui.chartSel) {
    ui.chartSel = [...d.players]
      .sort((a, b) => allStats(b.id).games - allStats(a.id).games)
      .slice(0, 4)
      .map((p, i) => ({ id: p.id, slot: i }));
  }
  ui.chartSel = ui.chartSel.filter((x) => d.byId[x.id]);
  const chosen = tarot ? ui.tchartStat : ui.chartStat;
  const stat = STATS.find((s) => s.key === chosen) || STATS[0];
  const pctStat = stat.unit === '%';
  const fmt = pctStat ? (v) => `${Math.round(v)} %` : stat.unit === 'rang' || stat.key === 'avgBouts' ? (v) => num(v, 1) : (v) => num(v);
  const lowerIsBetter = stat.key === 'avgRank';
  const sel = [...ui.chartSel].sort((a, b) => a.slot - b.slot);
  const series = sel.map(({ id, slot }) => ({
    id,
    name: P(id).name,
    color: SERIES_COLORS[slot],
    values: tl.series[id].map((snap) => (snap ? snap[stat.key] : null)),
    played: tl.points.map((pt) => pt.players.includes(id)),
  }));
  const shortDate = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'numeric' });
  ui.chartModel = {
    title: stat.label,
    series,
    heads: tl.points.map((pt, i) => (pt.live ? 'Partie en cours (provisoire)' : `Partie ${i + 1} du groupe · ${date(pt.t)}`)),
    ticks: tl.points.map((pt) => (pt.live ? 'direct' : shortDate(pt.t))),
    live: tl.points.map((pt) => !!pt.live),
    pct: pctStat,
    zeroBase: stat.unit === '',
    invert: lowerIsBetter,
    fmt,
  };

  let body = `${kindSwitch()}${scoringSwitch()}<div class="field" style="margin-top:14px"><label for="chart-stat">Statistique</label>
    <select class="input" id="chart-stat" data-chart-stat>
      ${STATS.map((s) => `<option value="${s.key}" ${s.key === stat.key ? 'selected' : ''}>${s.label}</option>`).join('')}
    </select></div>
  <h2>Joueurs <span class="small muted" style="font:400 14px var(--body)">${sel.length}/8</span></h2>
  <div class="chips" role="group" aria-label="Joueurs">
    ${d.players.map((p) => {
      const on = sel.find((x) => x.id === p.id);
      return `<button class="pchip" data-act="chart-player" data-v="${p.id}" aria-pressed="${!!on}" style="${on ? `--k:${SERIES_COLORS[on.slot]}` : ''}">
        ${avatar(p, 's')}${esc(p.name)}<span class="key"></span></button>`;
    }).join('')}
  </div>
  <div class="panel chart-card" style="margin-top:18px">
    <h3>${stat.label}</h3>
    <p class="small muted" style="margin:0">Valeur cumulée après chaque partie. Touchez la courbe pour lire les valeurs.</p>
    ${multiLineChart(ui.chartModel)}
    ${ui.chartModel.live.some(Boolean) ? liveNote() : ''}
  </div>`;

  // Tableau des valeurs actuelles (lecture sans graphique)
  if (series.length && tl.points.length) {
    const rows = series.map((s) => {
      const snap = tl.series[s.id][tl.points.length - 1];
      return { s, v: snap ? snap[stat.key] : null, games: snap ? snap.games : 0 };
    }).sort((a, b) => (lowerIsBetter ? (a.v ?? Infinity) - (b.v ?? Infinity) : (b.v ?? -Infinity) - (a.v ?? -Infinity)));
    body += `<h2>Aujourd'hui</h2><div class="panel"><table class="vtable">
      <thead><tr><th>Joueur</th><th class="n">${stat.label}</th><th class="n">Parties</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td><span class="who"><i style="background:${r.s.color}"></i>${esc(r.s.name)}</span></td>
        <td class="n"><b>${r.v == null ? '–' : fmt(r.v)}</b></td><td class="n">${r.games}</td></tr>`).join('')}
      </tbody></table></div>`;
  }
  return shell('Graphiques', body, { active: 'charts' });
}

/**
 * Lecture de l'écart entre points faits et annonce (belote comprise, capot et générale annoncés exclus).
 * Seuils : 20 points d'avance en moyenne = sous-estime son jeu ; moins de 10 = annonce juste.
 */
function bidReading(s) {
  if (s.avgMargin == null && s.avgMiss == null) return '';
  let t;
  if (s.avgMargin != null && s.avgMargin >= 20) t = `Quand il réussit, il fait en moyenne ${num(s.avgMargin)} points de plus que son annonce : il <b>sous-estime</b> plutôt son jeu.`;
  else if (s.avgMargin != null && s.avgMargin < 10) t = `Quand il réussit, il ne dépasse son annonce que de ${num(s.avgMargin)} points en moyenne : il annonce <b>au plus juste</b>.`;
  else if (s.avgMargin != null) t = `Quand il réussit, il fait en moyenne ${num(s.avgMargin)} points de plus que son annonce.`;
  else t = '';
  if (s.avgMiss != null) t += `${t ? ' ' : ''}Quand il chute, il lui manque ${num(s.avgMiss)} points en moyenne${s.avgMiss < 15 ? ' : des chutes de peu' : ''}.`;
  return `<p class="small muted" style="margin:10px 0 0">${t} Toutes ces stats portent sur ses prises, solo ou partagées (même annonce pour les deux partenaires) ; points faits = cartes + belote, 160 au plus (capot = 160) ; capot et générale annoncés exclus.</p>`;
}

// ============================================================ HISTORIQUE
function historyPage() {
  const d = D();
  const tarot = ui.kind === 'tarot';
  const list = tarot ? d.tevaluated : d.evaluated;
  let body = kindSwitch();
  if (!list.length) body += '<p class="muted" style="margin-top:14px">Aucune partie jouée pour l\'instant.</p>';
  else {
    let month = '';
    for (const e of list) {
      const m = new Date(e.game.startedAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      if (m !== month) { body += `<h2>${m.charAt(0).toUpperCase() + m.slice(1)}</h2>`; month = m; }
      body += tarot ? tarotGameCard(e) : gameCard(e);
    }
  }
  return shell('Historique', body, { active: 'history' });
}

// ============================================================ GROUPE / RÉGLAGES
const SETTINGS_TABS = [['groupe', 'Groupe'], ['regles', 'Règles'], ['themes', 'Apparence'], ['app', 'App']];
/** Page Réglages : Groupe, Règles, Apparence, App (onglets, ou sous-catégories du menu sur le côté). */
function settingsPage(tabKey) {
  const tabNow = SETTINGS_TABS.some(([k]) => k === tabKey) ? tabKey : 'groupe';
  const st = store.getState();
  const g = st.group;
  const d = D();
  const r = d.rules;
  const local = g.local || !store.cloudConfigured;
  const nav = `<nav class="kind-switch stabs" aria-label="Rubriques des réglages">${SETTINGS_TABS.map(([k, label]) =>
    `<a href="#/settings/${k}" aria-pressed="${k === tabNow}">${label}</a>`).join('')}</nav>`;
  let body = '';
  if (tabNow === 'groupe') {
    body += `<div class="gname-row"><h2>${esc(g.name)}</h2>
      <button class="link" data-act="rename-group" data-id="${g.id}">Renommer</button></div>`;
    if (local) {
      body += `<div class="notice">Mode local : les données sont enregistrées sur ce téléphone uniquement.
        Pour les partager entre plusieurs téléphones, configurez le serveur (voir le guide d'installation).</div>`;
    } else {
      body += `<div class="panel">
        <h3>Code d'invitation</h3>
        <div class="code">${esc(g.code)}</div>
        <p class="small muted" style="margin:10px 0">Les autres joueurs installent l'app puis choisissent « Rejoindre un groupe » avec ce code.
        Toute personne qui a le code peut lire et modifier les scores du groupe.</p>
        <div class="row"><button class="btn block" data-act="share-code">Inviter</button><button class="btn light block" data-act="copy-code">Copier</button></div>
      </div>
      <div class="panel" style="margin-top:12px"><dl class="dl">
        <dt>Dernière synchronisation</dt><dd>${st.lastSync ? dateTime(st.lastSync) : 'jamais'}</dd>
        <dt>Modifications à envoyer</dt><dd>${st.dirty.length}</dd>
        ${st.lastError ? `<dt>Problème</dt><dd style="color:var(--red)">${esc(st.lastError)}</dd>` : ''}
      </dl><button class="btn light block" style="margin-top:10px" data-act="sync-now">Synchroniser maintenant</button></div>`;
    }


    body += `<h2>Mes groupes</h2>
      <button class="btn light block" style="margin-bottom:10px" data-act="groups">Mes groupes (${store.listGroups().length}) · en ajouter un</button>
      <button class="btn danger block" data-act="leave-group">${local ? 'Effacer ce groupe de ce téléphone' : 'Quitter ce groupe sur ce téléphone'}</button>
      <p class="small muted" style="margin-top:8px">${local ? 'Toutes les parties et profils de ce téléphone seront supprimés.' : 'Les données restent sur le serveur : vous pourrez revenir avec le code.'}</p>`;
  } else if (tabNow === 'regles') {
    const tg = (k, label, hint = '') => `<label class="toggle"><input type="checkbox" data-rule="${k}" ${r[k] ? 'checked' : ''}>
      <span>${label}${hint ? `<br><span class="small muted">${hint}</span>` : ''}</span></label>`;
    body += `<h2>Règles de la contrée</h2>
      <div class="panel">
        <div class="field" style="margin-top:0"><label for="rule-target">Score à atteindre par défaut</label>
          <select class="input" id="rule-target" data-rule="target">
            ${[500, 1000, 1500, 2000, 2500, 3000].map((v) => `<option value="${v}" ${r.target === v ? 'selected' : ''}>${v}</option>`).join('')}
          </select></div>
        <div class="field"><label for="rule-scoring">Façon de compter par défaut</label>
          <select class="input" id="rule-scoring" data-rule="scoring">
            <option value="classique" ${r.scoring !== 'annonce' ? 'selected' : ''}>Points faits : annonce + points de cartes</option>
            <option value="annonce" ${r.scoring === 'annonce' ? 'selected' : ''}>Points annoncés : seulement l'annonce</option>
          </select></div>
        <div style="margin-top:8px">
        ${tg('allowSA', 'Sans atout autorisé')}
        ${tg('allowTA', 'Tout atout autorisé')}
        ${r.scoring === 'annonce' ? '' : `
        ${tg('rounding', 'Arrondir à la dizaine', 'Le 5 profite à l\'attaque : 85 → 90, la défense prend 160 − 90 = 70.')}
        ${tg('beloteLostOnFail', 'Belote perdue si l\'attaque chute', 'Règle officielle : décoché (la belote est imprenable).')}
        ${tg('capotUnannounced250', 'Capot non annoncé = 250 points', 'Sinon il vaut 160 comme une donne normale.')}`}
        </div>
        ${r.scoring === 'annonce' ? '' : `<div class="field"><label for="rule-fail">En cas de chute, la défense marque</label>
          <select class="input" id="rule-fail" data-rule="failBase">
            <option value="160" ${r.failBase === 160 ? 'selected' : ''}>160 + l'annonce</option>
            <option value="162" ${r.failBase === 162 ? 'selected' : ''}>162 + l'annonce</option>
            <option value="0" ${r.failBase === 0 ? 'selected' : ''}>l'annonce seule</option>
          </select></div>`}
        <p class="small muted" style="margin:12px 0 0">Ces règles s'appliquent aux nouvelles parties. Une partie déjà commencée garde les règles de son lancement.</p>
      </div>

      <h2>Comment les points sont comptés</h2>
      ${r.scoring === 'annonce' ? `<div class="panel formula">
        <p><b>Points annoncés.</b> <code>A</code> = annonce (80 à 160, capot = 250, générale = 500), <code>m</code> = 1, ou 2 si contré, ou 4 si surcontré,
        <code>p</code> = points de cartes faits par l'attaque (sur 162), <code>b</code> = 20 de belote de l'attaque.</p>
        <p>Le contrat est <b>réussi</b> si <code>p + b ≥ A</code> : la belote aide l'attaque à réussir, mais ne s'ajoute pas au score.</p>
        <p>Réussi : attaque = <code>m × A</code>, défense = 0.</p>
        <p>Chuté : défense = <code>160</code>, ou <code>m × A</code> si elle avait contré ; attaque = 0.</p>
        <p>Un capot non annoncé ne rapporte que l'annonce. La belote de la défense ne compte pas.</p>
        <p class="muted">Exemple : 100 ♥, l'attaque fait 85 avec la belote → 85 + 20 = 105 ≥ 100, réussi : attaque 100, défense 0.
        Chuté : défense 160. Contré et réussi : attaque 2 × 100 = 200. Contré et chuté : défense 2 × 100 = 200.</p>
      </div>` : `<div class="panel formula">
        <p><code>A</code> = annonce (80 à 160, capot = 250, générale = 500), <code>m</code> = 1, ou 2 si contré, ou 4 si surcontré,
        <code>p</code> = points de cartes faits par l'attaque (sur 162), <code>b</code> = 20 de belote.</p>
        <p>Le contrat est <b>réussi</b> si <code>p + b(attaque) ≥ A</code>.</p>
        <p>Sans contre, réussi : attaque = <code>A + p arrondi + b</code>, défense = <code>160 − p arrondi + b</code>.</p>
        <p>Sans contre, chuté : attaque = 0, défense = <code>${r.failBase ? `${r.failBase} + ` : ''}A + b</code>.</p>
        <p><b>Contré</b> (m = 2) ou <b>surcontré</b> (m = 4) : le camp qui a raison marque <code>m × (160 + A + b)</code>, l'autre 0 (sauf sa belote, imprenable${r.beloteLostOnFail ? ' — perdue par une attaque qui chute, selon vos règles' : ''}).</p>
        <p class="muted">Exemple : 100 ♥, l'attaque fait 96 avec la belote → 96 + 20 = 116 ≥ 100, réussi.
        Attaque : 100 + 100 + 20 = 220 ; défense : 60.
        Si c'était contré : attaque 2 × (160 + 100 + 20) = 560, défense 0. Contré et chuté (sans belote) : défense 2 × (160 + 100) = 520.</p>
      </div>`}

      <h2>Règles du tarot</h2>
      <div class="panel">
        <div class="field" style="margin-top:0"><label for="trule-mode">Durée par défaut</label>
          <select class="input" id="trule-mode" data-trule="mode">
            <option value="hands" ${d.trules.mode === 'hands' ? 'selected' : ''}>Nombre de donnes fixé</option>
            <option value="free" ${d.trules.mode === 'free' ? 'selected' : ''}>Partie libre</option>
          </select></div>
        <div class="field"><label for="trule-n">Nombre de donnes par défaut</label>
          <select class="input" id="trule-n" data-trule="nHands">
            ${[5, 10, 12, 15, 20, 25, 30].map((v) => `<option value="${v}" ${d.trules.nHands === v ? 'selected' : ''}>${v}</option>`).join('')}
          </select></div>
        <div style="margin-top:8px">
          <label class="toggle"><input type="checkbox" data-trule="pabTimesK" ${d.trules.pabTimesK ? 'checked' : ''}>
            <span>Petit au bout multiplié par le contrat<br><span class="small muted">Barème FFT. Sinon 10 points fixes.</span></span></label>
          <label class="toggle"><input type="checkbox" data-trule="miseres" ${d.trules.miseres ? 'checked' : ''}>
            <span>Annonces de misère</span></label>
        </div>
      </div>
      <div class="panel formula" style="margin-top:12px">
        <p><code>P</code> = points de l'attaque (sur 91), <code>O</code> = objectif selon les bouts (0 : 56, 1 : 51, 2 : 41, 3 : 36),
        <code>k</code> = Petite 1, Garde 2, Garde sans 4, Garde contre 6.</p>
        <p>Donne <code>D = ±(25 + |P − O|) × k</code> ± petit au bout (10 × k) ± poignée (20, 30, 40) + chelem.</p>
        <p>Chaque défenseur marque <code>−D</code> ; le preneur <code>+2D</code> à 3, <code>+3D</code> à 4 ; à 5, preneur <code>+2D</code> et appelé <code>+D</code> (ou <code>+4D</code> s'il est seul).</p>
        <p class="muted">Exemple : à 4, Garde, 2 bouts, 47 points → (25 + 6) × 2 = 62 ; preneur +186, défenseurs −62.</p>
      </div>`;
  } else if (tabNow === 'themes') {
    body += lookBlock() + appearanceBlock();
  } else {
    body += installBlock();
    body += `<h2>Version</h2>
      <p class="small muted" style="margin:-4px 0 10px">Version de l'application : <b>${APP_VERSION}</b>
      ${ui.serverBuild ? `<br>Version en ligne : <b>${ui.serverBuild}</b>${ui.serverBuild > APP_BUILD ? ' — mise à jour disponible' : ''}` : ''}</p>
      ${EMBED ? '' : '<button class="btn light block" data-act="force-update">Forcer la mise à jour de l\'app</button>'}`;
    body += `
    ${EMBED ? '' : `<h2>Exporter</h2>
    <div class="row"><button class="btn light block" data-act="export-stats">Stats contrée</button>
      <button class="btn light block" data-act="export-hands">Donnes contrée</button></div>
    <div class="row" style="margin-top:8px"><button class="btn light block" data-act="export-tstats">Stats tarot</button>
      <button class="btn light block" data-act="export-thands">Donnes tarot</button></div>`}

`;
  }
  if (navMode() === 'menu') return shell(SETTINGS_TABS.find(([k]) => k === tabNow)[1], body, { active: 'settings' });
  return shell('Réglages', nav + body, { active: 'settings' });
}

function installBlock() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) return '';
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (ui.installPrompt) {
    return `<div class="panel" style="margin-top:12px"><h3>Installer l'application</h3>
      <p class="small muted">Ajoute une icône sur l'écran d'accueil, comme une vraie app.</p>
      <button class="btn gold block" data-act="install">Installer</button></div>`;
  }
  return `<div class="panel" style="margin-top:12px"><h3>Installer l'application</h3>
    <p class="small muted" style="margin:0">${ios
      ? 'Dans Safari : bouton Partager, puis « Sur l\'écran d\'accueil ».'
      : 'Dans Chrome : menu ⋮, puis « Installer l\'application » ou « Ajouter à l\'écran d\'accueil ».'}</p></div>`;
}

// ============================================================ FEUILLES (saisie)
function openSheet(kind, draft = {}, extra = {}) {
  ui.sheet = { kind, draft, ...extra };
  document.getElementById('toast').innerHTML = '';
  renderSheet(true);
}
function closeSheet() {
  ui.sheet = null;
  sheetRoot.innerHTML = '';
}
function renderSheet(opening = false) {
  if (!ui.sheet) return closeSheet();
  const prevScroll = sheetRoot.querySelector('.sheet-body')?.scrollTop ?? 0;
  const { kind } = ui.sheet;
  const html = kind === 'hand' ? handSheet() : kind === 'newGame' ? newGameSheet() : kind === 'player' ? playerSheet()
    : kind === 'thand' ? tarotHandSheet() : kind === 'tnewGame' ? tarotNewGameSheet()
    : kind === 'link' ? linkSheet() : kind === 'groups' ? groupsSheet() : kind === 'import' ? importSheet() : kind === 'target' ? targetSheet() : '';
  // Saisie d'une donne / nouvelle partie : couleurs des équipes de la partie
  const tv = kind === 'hand' || kind === 'target' ? teamVars(ui.sheet.game) : kind === 'newGame' ? teamVars(ui.sheet.draft) : '';
  sheetRoot.innerHTML = `<div class="scrim ${opening ? 'in' : ''}" data-act="scrim"><div class="sheet" role="dialog" aria-modal="true" style="${tv}">${html}</div></div>`;
  const body = sheetRoot.querySelector('.sheet-body');
  if (body) body.scrollTop = prevScroll;
}
const sheetHead = (title, right = '') => `<div class="sheet-head"><h2>${title}</h2>${right}<button class="x" data-act="sheet-close" aria-label="Fermer">✕</button></div>`;

// ---------- Saisie d'une donne
function handDraftFrom(h) {
  return {
    id: h?.id, taker: h?.taker ?? null, shared: !!h?.shared, bid: h?.bid ?? null, suit: h?.suit ?? null,
    coincheBy: h?.coincheBy ?? null, surcoincheBy: h?.surcoincheBy ?? null,
    beloteBy: h?.beloteBy ?? null, capot: !!h?.capot,
    mode: 'attack', points: h?.attackPoints != null && !h?.capot ? String(h.attackPoints) : '',
  };
}

function draftToHand(dr) {
  const pts = dr.points === '' ? null : Number(dr.points);
  const attackPoints = pts == null ? null : dr.mode === 'attack' ? pts : 162 - pts;
  return {
    taker: dr.taker, shared: !!dr.shared, bid: dr.bid, suit: dr.suit,
    coincheBy: dr.coincheBy, surcoincheBy: dr.coincheBy ? dr.surcoincheBy : null,
    beloteBy: dr.suit === 'SA' ? null : dr.beloteBy,
    capot: dr.capot, attackPoints: dr.capot ? 162 : attackPoints,
  };
}

function handValidity(dr) {
  if (!dr.taker) return 'Choisissez le preneur';
  if (!dr.bid) return 'Choisissez l\'annonce';
  if (!dr.suit) return 'Choisissez la couleur';
  const special = dr.bid === 'capot' || dr.bid === 'generale';
  if (!dr.capot && !special) {
    if (dr.points === '') return 'Indiquez les points faits';
    const n = Number(dr.points);
    if (!Number.isInteger(n) || n < 0 || n > 162) return 'Les points vont de 0 à 162';
  }
  return null;
}

function handSheet() {
  const { draft: dr, game } = ui.sheet;
  const teams = game.teams;
  const rules = game.rules;
  const players = [...teams[0], ...teams[1]];
  const att = teamOf(teams, dr.taker);
  const pbtn = (k, pid, extraCls = '') => {
    const ti = teamOf(teams, pid);
    return `<button class="choice t${ti} ${extraCls}" data-act="set" data-k="${k}" data-v="${pid}" aria-pressed="${dr[k] === pid}">
      ${avatar(P(pid), 's')}<span class="nm">${esc(P(pid).name)}</span></button>`;
  };

  let html = sheetHead(dr.id ? 'Modifier la donne' : 'Nouvelle donne',
    dr.id ? '' : '<button class="link" data-act="pass-hand" style="margin-right:6px">Tous passent</button>');
  html += '<div class="sheet-body">';

  // Preneur
  html += `<div class="field" style="margin-top:4px"><span class="lab">Preneur <span class="hint">(dernière annonce de l'équipe)</span></span><div class="choices c4">${players.map((pid) => pbtn('taker', pid)).join('')}</div>`;
  if (att >= 0) {
    const partner = teams[att].find((x) => x !== dr.taker);
    html += `<label class="toggle"><input type="checkbox" data-draft="shared" ${dr.shared ? 'checked' : ''}>
      <span>${esc(P(partner).name)} avait aussi annoncé<br><span class="small muted">Prise partagée : elle comptera pour les deux.</span></span></label>`;
  }
  html += '</div>';

  // Annonce
  html += `<div class="field"><span class="lab">Annonce</span><div class="choices c4">
    ${NUMERIC_BIDS.map((b) => `<button class="choice big" data-act="set" data-k="bid" data-v="${b}" aria-pressed="${dr.bid === b}">${b}</button>`).join('')}
    <button class="choice big special" data-act="set" data-k="bid" data-v="capot" aria-pressed="${dr.bid === 'capot'}" style="font-size:18px">Capot<small>250</small></button>
    <button class="choice big special" data-act="set" data-k="bid" data-v="generale" aria-pressed="${dr.bid === 'generale'}" style="font-size:16px">Générale<small>500</small></button>
  </div></div>`;

  // Couleur
  const suits = ['S', 'H', 'D', 'C', ...(rules.allowSA ? ['SA'] : []), ...(rules.allowTA ? ['TA'] : [])];
  html += `<div class="field"><span class="lab">Couleur</span><div class="choices ${suits.length > 4 ? 'c3' : 'c4'}">
    ${suits.map((s) => `<button class="choice big ${SUITS[s].red ? 'red' : ''}" data-act="set" data-k="suit" data-v="${s}" aria-pressed="${dr.suit === s}">
      ${SUITS[s].symbol}<small>${SUITS[s].label}</small></button>`).join('')}
  </div></div>`;

  // Contre / surcontre
  html += '<div class="field"><span class="lab">Contre</span>';
  if (att < 0) {
    html += '<p class="small muted">Choisissez d\'abord le preneur.</p>';
  } else {
    html += `<div class="choices c3">
      <button class="choice" data-act="set" data-k="coincheBy" data-v="" aria-pressed="${!dr.coincheBy}">Pas de contre</button>
      ${teams[1 - att].map((pid) => pbtn('coincheBy', pid)).join('')}
    </div>`;
    if (dr.coincheBy) {
      html += `<span class="lab" style="margin-top:12px">Surcontre</span><div class="choices c3">
        <button class="choice" data-act="set" data-k="surcoincheBy" data-v="" aria-pressed="${!dr.surcoincheBy}">Pas de surcontre</button>
        ${teams[att].map((pid) => pbtn('surcoincheBy', pid)).join('')}
      </div>`;
    }
  }
  html += '</div>';

  // Points
  const special = dr.bid === 'capot' || dr.bid === 'generale';
  html += `<div class="field"><span class="lab">Plis</span>
    <label class="toggle"><input type="checkbox" data-draft="capot" ${dr.capot ? 'checked' : ''}>
      <span>L'attaque a fait tous les plis (capot${dr.bid === 'generale' ? ' — générale réussie' : ''})</span></label>`;
  if (!dr.capot) {
    html += `<div class="row" style="margin:6px 0 8px"><span class="small" style="flex:1">Points comptés par ${special ? '<span class="muted">(facultatif)</span>' : ''}</span>
      <div class="seg"><button data-act="set" data-k="mode" data-v="attack" aria-pressed="${dr.mode === 'attack'}">l'attaque</button>
      <button data-act="set" data-k="mode" data-v="defense" aria-pressed="${dr.mode === 'defense'}">la défense</button></div></div>
      <div class="points">
        <button data-act="bump" data-v="-10" aria-label="Moins 10">−10</button>
        <input class="input" id="pts" inputmode="numeric" pattern="[0-9]*" maxlength="3" placeholder="0" value="${esc(dr.points)}" data-draft="points"
          aria-label="Points de cartes faits par ${dr.mode === 'attack' ? 'l\'attaque' : 'la défense'}">
        <button data-act="bump" data-v="10" aria-label="Plus 10">+10</button>
      </div>
      <p class="small muted" style="margin:6px 0 0">Points de cartes sur 162, dix de der compris, sans la belote.</p>`;
  }
  html += '</div>';

  // Belote
  if (dr.suit !== 'SA') {
    html += `<div class="field"><span class="lab">Belote-rebelote</span><div class="choices c5">
      <button class="choice" data-act="set" data-k="beloteBy" data-v="" aria-pressed="${!dr.beloteBy}">Personne</button>
      ${players.map((pid) => pbtn('beloteBy', pid)).join('')}</div></div>`;
  }

  if (dr.id) {
    html += `<button class="btn danger block" style="margin-top:22px" data-act="delete-hand">Supprimer cette donne</button>`;
  }
  html += '</div>';
  html += `<div class="sheet-foot"><div id="preview">${previewHtml()}</div>
    <button class="btn gold block" data-act="save-hand" ${handValidity(dr) ? 'disabled' : ''} id="save-hand">Enregistrer la donne</button></div>`;
  return html;
}

function previewHtml() {
  const { draft: dr, game } = ui.sheet;
  const why = handValidity(dr);
  if (why) return `<div class="preview">${why}</div>`;
  const res = scoreHand(draftToHand(dr), game.teams, game.rules);
  return `<div class="preview ${res.made ? 'ok' : 'ko'}">
    <div class="big">${res.made ? 'Contrat réussi' : 'Contrat chuté'} :
      <span class="p0">${teamName(game, 0)} +${res.scores[0]}</span> · <span class="p1">${teamName(game, 1)} +${res.scores[1]}</span></div>
    <div class="small">${explain(res)}</div></div>`;
}

function updateHandFooter() {
  const pv = document.getElementById('preview');
  if (pv) pv.innerHTML = previewHtml();
  const btn = document.getElementById('save-hand');
  if (btn) btn.disabled = !!handValidity(ui.sheet.draft);
}

function saveHand() {
  const { draft: dr, game } = ui.sheet;
  if (handValidity(dr)) return;
  const d = D();
  const hs = d.byGame.get(game.id) || [];
  const base = draftToHand(dr);
  if (dr.id) {
    const prev = store.get(dr.id);
    store.put('hand', { ...prev, ...base, passed: false }, dr.id);
    closeSheet();
    afterHandChange(game.id, 'Donne modifiée');
  } else {
    const idx = hs.reduce((m, h) => Math.max(m, h.idx ?? 0), -1) + 1;
    const id = store.put('hand', { ...base, gameId: game.id, idx, createdAt: Date.now() });
    closeSheet();
    afterHandChange(game.id, 'Donne enregistrée', id);
  }
}

function savePassedHand() {
  const { game } = ui.sheet;
  const hs = D().byGame.get(game.id) || [];
  const idx = hs.reduce((m, h) => Math.max(m, h.idx ?? 0), -1) + 1;
  const id = store.put('hand', { gameId: game.id, idx, passed: true, createdAt: Date.now() });
  closeSheet();
  afterHandChange(game.id, 'Donne passée', id);
}

// ---------- Objectif et fin de partie (contrée)
/** Cadre « Fin de partie » : objectif modifiable, arrêt avant l'objectif, reprise. */
function endOfGamePanel(g, e) {
  const target = g.rules.target;
  const stopped = g.rules.stoppedEarly && e.winner !== null;
  const lead = e.totals[0] === e.totals[1] ? -1 : e.totals[0] > e.totals[1] ? 0 : 1;
  let line;
  if (stopped) line = `Partie arrêtée avant l'objectif : victoire des ${teamName(g, e.winner)}, en tête au moment de l'arrêt.`;
  else if (e.winner !== null) line = `Les ${teamName(g, e.winner)} ont atteint ${target}. Un objectif plus haut relance la partie.`;
  else if (lead === -1) line = `Il manque ${target - e.totals[0]} points à chaque équipe.`;
  else line = `Il manque ${target - e.totals[lead]} points aux ${teamName(g, lead)}.`;
  return `<h2>Fin de partie</h2>
    <div class="panel end-panel">
      <div class="row" style="align-items:center;gap:12px">
        <div style="flex:1;min-width:0"><b>Objectif : ${target} points</b><br><span class="small muted">${line}</span></div>
        <button class="btn light" style="flex:none" data-act="target-open" data-id="${g.id}">Changer</button>
      </div>
      <div class="row" style="align-items:center;gap:12px;margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
        <div style="flex:1;min-width:0"><b>Comptage : ${SCORING_NAME[scoringOf(g)].toLowerCase()}</b><br>
          <span class="small muted">${g.rules.scoring === 'annonce' ? 'Réussi : l\'annonce. Chuté : 160 pour la défense, 2 × l\'annonce si contré.' : 'Annonce + points de cartes.'}</span></div>
        <button class="btn light" style="flex:none" data-act="scoring-toggle" data-id="${g.id}">Changer</button>
      </div>
      ${e.winner === null && e.rows.length ? `<button class="btn light block" style="margin-top:12px" data-act="stop-game" data-id="${g.id}">Terminer la partie maintenant</button>` : ''}
      ${stopped ? `<button class="btn light block" style="margin-top:12px" data-act="resume-game" data-id="${g.id}">Reprendre la partie</button>` : ''}
    </div>`;
}

/** Ce qui se passerait avec un autre objectif (aperçu de la feuille « Objectif »). */
function targetPreview(g, totals, target) {
  if (!(target >= 100)) return 'Choisissez un objectif d\'au moins 100 points.';
  const lead = totals[0] === totals[1] ? -1 : totals[0] > totals[1] ? 0 : 1;
  if (Math.max(...totals) >= target) {
    if (lead === -1) return `Les deux équipes ont ${totals[0]} : égalité, la partie continue jusqu'à ce qu'une équipe passe devant.`;
    return `<b>La partie se termine</b> : victoire des ${teamName(g, lead)}, ${totals[lead]} à ${totals[1 - lead]}.`;
  }
  if (lead === -1) return `La partie continue : il manque ${target - totals[0]} points à chaque équipe.`;
  return `La partie continue : il manque ${target - totals[lead]} points aux ${teamName(g, lead)} (${totals[0]} – ${totals[1]}).`;
}
const TARGET_CHOICES = [500, 1000, 1500, 2000, 2500, 3000];
function targetSheet() {
  const { draft: dr, game: g, totals } = ui.sheet;
  const custom = !TARGET_CHOICES.includes(dr.target);
  return `${sheetHead('Objectif de la partie')}
    <div class="sheet-body">
      <p class="small muted" style="margin-top:0">Score actuel : ${teamName(g, 0)} ${totals[0]} · ${teamName(g, 1)} ${totals[1]}. Objectif actuel : ${g.rules.target}.</p>
      <div class="field"><label>Nouvel objectif</label>
        <div class="pick">${TARGET_CHOICES.map((v) => `<button class="choice" data-act="set" data-k="target" data-v="${v}" aria-pressed="${dr.target === v}">${v}</button>`).join('')}</div>
        <input class="input" style="margin-top:8px" inputmode="numeric" data-draft="target" placeholder="Autre score" value="${custom && dr.target ? dr.target : ''}">
      </div>
      <div class="preview" id="target-preview" style="margin-top:12px">${targetPreview(g, totals, dr.target)}</div>
    </div>
    <div class="sheet-foot"><button class="btn gold block" data-act="target-save" ${dr.target >= 100 && dr.target !== g.rules.target ? '' : 'disabled'}>Appliquer</button></div>`;
}

/** Met à jour la fin de partie après ajout/modification/suppression d'une donne. */
function afterHandChange(gameId, message, undoId = null) {
  const g = store.get(gameId);
  if (!g) return;
  if (g.type === 'tarot') return afterTarotChange(g, message, undoId);
  const hs = (handsByGame(store.list('hand')).get(gameId)) || [];
  const res = gameTotals(hs, g.teams, g.rules);
  if (res.winner !== null && g.winner !== res.winner) {
    store.patch(gameId, { winner: res.winner, finishedAt: g.finishedAt || Date.now() });
    showWin(g, res);
  } else if (res.winner === null && g.winner != null) {
    store.patch(gameId, { winner: null, finishedAt: null });
  }
  toast(message, undoId ? { label: 'Annuler', act: 'undo-hand', id: undoId } : null);
}

// ---------- Tirage des équipes à la roue
/** Entier aléatoire uniforme dans [0, n[ (générateur du navigateur si disponible). */
function randInt(n) {
  if (window.crypto?.getRandomValues) {
    const a = new Uint32Array(1);
    const lim = Math.floor(0x100000000 / n) * n; // rejet : pas de biais vers les petites valeurs
    do window.crypto.getRandomValues(a); while (a[0] >= lim);
    return a[0] % n;
  }
  return Math.floor(Math.random() * n);
}

/**
 * Roue de tirage au sort des équipes (contrée).
 * Lancer 1 : parmi les 4 joueurs, celui qui ouvre l'équipe 1.
 * Lancer 2 : parmi les 3 restants, son partenaire. Les deux derniers forment l'équipe 2.
 * Chaque répartition (A,B | C,D) sort donc avec la même probabilité.
 * Renvoie une promesse : les 4 joueurs dans l'ordre des places, ou null si annulé.
 */
function wheelDraw(players, draft) {
  return new Promise((resolve) => {
    const quick = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const DUR = quick ? 700 : 4200;
    const el = document.createElement('div');
    el.className = 'wheel-ov';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Tirage des équipes');
    el.setAttribute('style', teamVars(draft));
    document.body.appendChild(el);

    let pool = [...players];      // joueurs encore sur la roue
    let picked = [];              // ordre de sortie
    let rot = 0;                  // rotation actuelle (degrés, sens horaire)
    let spinning = false;
    let raf = 0;

    const slotHtml = (pid, ti) => pid
      ? `<span class="wd-p pop">${avatar(P(pid), 's')}<b>${esc(P(pid).name)}</b></span>`
      : `<span class="wd-p empty">?</span>`;
    const teamsHtml = () => {
      const done = picked.length === 2;
      const t1 = done ? pool : [null, null];
      return `<div class="wd-teams">
        <div class="wd-team t0"><h4>${teamName(draft, 0)}</h4>${slotHtml(picked[0], 0)}${slotHtml(picked[1], 0)}</div>
        <div class="wd-team t1"><h4>${teamName(draft, 1)}</h4>${slotHtml(t1[0], 1)}${slotHtml(t1[1], 1)}</div></div>`;
    };
    const wheelHtml = () => {
      const n = pool.length, seg = 360 / n;
      const WHEEL_COLS = ['#1f7a4c', '#d0731c', '#2f55d4', '#c2337a'];
      const cols = pool.map((_, i) => WHEEL_COLS[i % WHEEL_COLS.length]);
      const grad = pool.map((pid, i) => `${cols[i]} ${i * seg}deg ${(i + 1) * seg}deg`).join(',');
      const labels = pool.map((pid, i) => `<div class="wl" style="transform:rotate(${(i + 0.5) * seg}deg)">
          <div class="wl-in"><div class="wl-face" style="transform:rotate(${-(i + 0.5) * seg}deg)">${avatar(P(pid), 's')}<b>${esc(P(pid).name)}</b></div></div></div>`).join('');
      const lines = pool.map((_, i) => `<i class="wsep" style="transform:rotate(${i * seg}deg)"></i>`).join('');
      return `<div class="wheel-wrap"><div class="wpointer" aria-hidden="true"></div>
        <div class="wheel" style="background:conic-gradient(${grad});transform:rotate(${rot}deg)">${lines}${labels}</div>
        <button class="whub" data-w="spin" ${spinning ? 'disabled' : ''}>${spinning ? '…' : 'Lancer'}</button></div>`;
    };
    const stepText = () => picked.length === 0 ? `Lancer 1 sur 2 · qui ouvre les ${teamName(draft, 0)} ?`
      : picked.length === 1 ? `Lancer 2 sur 2 · qui joue avec ${esc(P(picked[0]).name)} ?`
        : `Les ${teamName(draft, 0)} contre les ${teamName(draft, 1)} !`;
    const render = () => {
      const done = picked.length === 2;
      el.innerHTML = `<div class="wd-box">
        <button class="wd-x" data-w="cancel" aria-label="Fermer">×</button>
        <h3>Tirage des équipes</h3>
        <p class="wd-step" aria-live="polite">${stepText()}</p>
        ${done ? '' : wheelHtml()}
        ${teamsHtml()}
        ${done ? `<div class="row" style="margin-top:16px"><button class="btn light block" data-w="again">Relancer</button>
          <button class="btn gold block" data-w="ok">Garder ces équipes</button></div>`
          : `<p class="small wd-hint">Touchez « Lancer » ou faites tourner la roue du doigt</p>`}
      </div>`;
    };
    const close = (v) => {
      cancelAnimationFrame(raf);
      el.classList.add('out');
      setTimeout(() => el.remove(), 200);
      resolve(v);
    };

    // « Tic » du pointeur à chaque passage d'une case
    const watch = (wheel, pointer, n) => {
      let last = -1;
      const tick = () => {
        const m = getComputedStyle(wheel).transform;
        if (m && m !== 'none') {
          const [a, b] = m.slice(m.indexOf('(') + 1).split(',').map(parseFloat);
          const ang = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
          const idx = Math.floor((((360 - ang) % 360) / 360) * n);
          if (last !== -1 && idx !== last) {
            pointer.classList.remove('tick'); void pointer.offsetWidth; pointer.classList.add('tick');
          }
          last = idx;
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };

    const spin = () => {
      if (spinning || picked.length >= 2) return;
      spinning = true;
      const n = pool.length, seg = 360 / n;
      const k = randInt(n);
      // Angle visé dans la case k (loin des bords), puis rotation pour l'amener sous le pointeur (en haut).
      const target = (k + 0.15 + 0.7 * Math.random()) * seg;
      const turns = quick ? 1 : 5 + randInt(3);
      const delta = turns * 360 + ((360 - target - (rot % 360)) % 360 + 360) % 360;
      rot += delta;
      const wheel = el.querySelector('.wheel');
      const pointer = el.querySelector('.wpointer');
      el.querySelector('.whub').disabled = true;
      el.querySelector('.whub').textContent = '…';
      wheel.style.transition = `transform ${DUR}ms cubic-bezier(.14,.72,.12,1)`;
      requestAnimationFrame(() => { wheel.style.transform = `rotate(${rot}deg)`; });
      watch(wheel, pointer, n);
      setTimeout(() => {
        cancelAnimationFrame(raf);
        navigator.vibrate?.(30);
        wheel.querySelectorAll('.wl')[k]?.classList.add('win');
        setTimeout(() => {
          picked.push(pool[k]);
          pool = pool.filter((_, i) => i !== k);
          rot = 0;
          spinning = false;
          render();
        }, quick ? 300 : 900);
      }, DUR + 50);
    };

    // Lancer d'un geste : glisser le doigt sur la roue
    let sx = null, sy = null;
    el.addEventListener('pointerdown', (e) => { if (e.target.closest('.wheel')) { sx = e.clientX; sy = e.clientY; } });
    el.addEventListener('pointerup', (e) => {
      if (sx !== null && Math.hypot(e.clientX - sx, e.clientY - sy) > 30) spin();
      sx = sy = null;
    });
    el.addEventListener('click', (e) => {
      const w = e.target.closest('[data-w]')?.dataset.w;
      if (w === 'spin') spin();
      else if (w === 'cancel' && !spinning) close(null);
      else if (w === 'again') { pool = [...players]; picked = []; rot = 0; render(); }
      else if (w === 'ok') close([picked[0], picked[1], pool[0], pool[1]]);
    });
    render();
  });
}

// ---------- Nouvelle partie
function newGameSheet() {
  const dr = ui.sheet.draft;
  const d = D();
  const slot = (i) => {
    const pid = dr.slots[i];
    return `<button class="slot ${pid ? 'filled' : ''}" data-act="slot" data-v="${i}">
      ${pid ? `${avatar(P(pid), 's')}<span>${esc(P(pid).name)}</span>` : '<span class="muted">Choisir…</span>'}</button>`;
  };
  const full = dr.slots.every(Boolean);
  let html = sheetHead('Nouvelle partie');
  html += `<div class="sheet-body">
    ${titleField(dr)}
    <p class="small muted" style="margin:16px 0 10px">Touchez les joueurs dans l'ordre : les deux premiers forment les ${teamName(dr, 0)}, les deux suivants les ${teamName(dr, 1)}.</p>
    <div class="slots">
      <div class="slot-team t0"><h3>${teamName(dr, 0)} ♠</h3>${slot(0)}${slot(1)}</div>
      <div class="slot-team t1"><h3>${teamName(dr, 1)} ♥</h3>${slot(2)}${slot(3)}</div>
    </div>
    <div class="field"><span class="lab">Couleurs des équipes</span>
      ${[0, 1].map((ti) => `<div class="swatches t${ti}" role="group" aria-label="Couleur de l'équipe ${ti + 1}">
        <span class="sw-lab">Équipe ${ti + 1}</span>
        ${Object.entries(TEAM_PALETTE).map(([k, c]) => {
          const taken = teamKeys(dr)[1 - ti] === k;
          return `<button class="sw" data-act="team-color" data-t="${ti}" data-v="${k}" style="--c:${c.c}" aria-pressed="${teamKeys(dr)[ti] === k}"
            ${taken ? 'disabled' : ''} title="${c.name}" aria-label="${c.name}"></button>`;
        }).join('')}</div>`).join('')}
    </div>
    <div class="row" style="margin-top:10px"><button class="btn light" data-act="shuffle" ${full ? '' : 'disabled'} style="flex:1">Tirer les équipes à la roue</button></div>
    <div class="field"><span class="lab">Joueurs</span><div class="pick">
      ${d.players.map((p) => `<button data-act="pick" data-v="${p.id}" aria-pressed="${dr.slots.includes(p.id)}">${avatar(p, 's')}${esc(p.name)}</button>`).join('')}
      <button data-act="add-player-inline" style="padding:8px 14px">+ Nouveau joueur</button>
    </div></div>
    <div class="field"><span class="lab">Score à atteindre</span><div class="choices c4">
      ${[1000, 1500, 2000, 3000].map((v) => `<button class="choice" data-act="set" data-k="target" data-v="${v}" aria-pressed="${dr.target === v}">${v}</button>`).join('')}
    </div>
    <input class="input" style="margin-top:8px" inputmode="numeric" data-draft="target" placeholder="Autre score" value="${[1000, 1500, 2000, 3000].includes(dr.target) ? '' : dr.target}"></div>
    <div class="field"><span class="lab">Façon de compter</span><div class="choices c2">
      <button class="choice" data-act="set" data-k="scoring" data-v="classique" aria-pressed="${dr.scoring !== 'annonce'}">${SCORING_NAME.classique}</button>
      <button class="choice" data-act="set" data-k="scoring" data-v="annonce" aria-pressed="${dr.scoring === 'annonce'}">${SCORING_NAME.annonce}</button></div>
      <p class="small muted" style="margin:6px 0 0">${dr.scoring === 'annonce'
        ? 'Réussi : l\'attaque marque son annonce (× 2 si contré), la défense 0. Chuté : la défense marque 160, ou 2 × l\'annonce si elle avait contré. La belote aide seulement l\'attaque à réussir, sans rapporter de points.'
        : 'On marque l\'annonce + les points faits ; la défense marque ses points.'}</p></div>
    <div class="field"><span class="lab">Options</span>
      <label class="toggle"><input type="checkbox" data-draft="allowSA" ${dr.allowSA ? 'checked' : ''}><span>Sans atout autorisé</span></label>
      <label class="toggle"><input type="checkbox" data-draft="allowTA" ${dr.allowTA ? 'checked' : ''}><span>Tout atout autorisé</span></label>
      <p class="small muted" style="margin:4px 0 0">Les autres règles se règlent dans Réglages → Règles.</p>
    </div>
  </div>
  <div class="sheet-foot"><button class="btn gold block" data-act="start-game" ${full && dr.target >= 100 ? '' : 'disabled'}>Lancer la partie</button></div>`;
  return html;
}

function startGame(teams, rules, title = '', colors = DEFAULT_TEAM_COLORS) {
  const id = store.put('game', { teams, rules, colors: [...colors], title: title.trim().slice(0, 50), startedAt: Date.now(), finishedAt: null, winner: null });
  closeSheet();
  go(`#/game/${id}`);
}

// ---------- Profil joueur (création / modification)
/** Parties du groupe affiché où figure le joueur (contrée et tarot, finies ou non) : [{ game, tarot, hands }] */
function playerGamesHere(pid) {
  const d = D();
  const nb = (g) => (d.byGame.get(g.id) || []).length;
  return [
    ...d.games.filter((g) => g.teams.flat().includes(pid)).map((g) => ({ game: g, tarot: false, hands: nb(g) })),
    ...d.tgames.filter((g) => g.players.includes(pid)).map((g) => ({ game: g, tarot: true, hands: nb(g) })),
  ].sort((a, b) => (b.game.startedAt ?? 0) - (a.game.startedAt ?? 0));
}
/** Le joueur a-t-il au moins une partie avec des donnes dans le groupe affiché ? (les parties vides ne comptent pas) */
function playerHasGames(pid) {
  return playerGamesHere(pid).some((x) => x.hands > 0);
}
function playerSheet() {
  const dr = ui.sheet.draft;

  return `${sheetHead(dr.id ? 'Modifier le profil' : 'Nouveau joueur')}
  <div class="sheet-body">
    <div class="row" style="margin-top:6px">
      ${avatar({ id: dr.id || dr.name, name: dr.name || '?', photo: dr.photo }, 'l')}
      <div style="flex:1">
        <label class="btn light" style="width:100%;margin-bottom:8px">${dr.photo ? 'Changer la photo' : 'Ajouter une photo'}
          <input type="file" accept="image/*" data-photo class="sr"></label>
        ${dr.photo ? '<button class="link" data-act="photo-remove">Retirer la photo</button>' : '<p class="small muted" style="margin:0">Facultatif</p>'}
      </div>
    </div>
    <div class="field"><label for="pname">Prénom ou surnom</label>
      <input class="input" id="pname" data-draft="name" maxlength="30" value="${esc(dr.name || '')}" autocomplete="off"></div>
    ${dr.id ? '<button class="btn danger block" style="margin-top:22px" data-act="delete-player">Supprimer ce joueur</button>' : ''}
  </div>
  <div class="sheet-foot"><button class="btn gold block" data-act="save-player" ${(dr.name || '').trim() ? '' : 'disabled'} id="save-player">Enregistrer</button></div>`;
}

// ------------------------------------------------------------ boîte de dialogue
/** Remplace confirm()/prompt() (bloqués dans certains contextes, et plus lisibles). */
function ask({ title, message = '', ok = 'Confirmer', danger = false, input = null, value = '' }) {
  return new Promise((resolve) => {
    const root = document.getElementById('dialog');
    root.innerHTML = `<div class="scrim in dlg-scrim"><div class="dialog" role="alertdialog" aria-modal="true" aria-label="${esc(title)}">
      <h3>${esc(title)}</h3>${message ? `<p class="small muted">${esc(message)}</p>` : ''}
      ${input ? `<input class="input" id="dlg-input" placeholder="${esc(input)}" maxlength="50" value="${esc(value)}" autocomplete="off">` : ''}
      <div class="row" style="margin-top:14px"><button class="btn light block" data-dlg="0">Annuler</button>
      <button class="btn ${danger ? 'red' : 'gold'} block" data-dlg="1">${esc(ok)}</button></div></div></div>`;
    const inp = root.querySelector('#dlg-input');
    inp?.focus();
    const done = (v) => { root.innerHTML = ''; resolve(v); };
    root.querySelector('[data-dlg="0"]').onclick = () => done(input ? null : false);
    root.querySelector('[data-dlg="1"]').onclick = () => done(input ? inp.value.trim() : true);
    inp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(inp.value.trim()); });
  });
}

// ============================================================ VICTOIRE / TOAST
function showWin(game, res) {
  const w = res.winner;
  const pieces = Array.from({ length: 28 }, (_, i) => {
    const s = ['♠', '♥', '♦', '♣'][i % 4];
    const red = s === '♥' || s === '♦';
    return `<i style="left:${Math.random() * 100}%;color:${red ? '#ef4a5e' : '#fff'};animation-duration:${2.4 + Math.random() * 2.5}s;animation-delay:${Math.random() * 1.2}s;--rot:${Math.random() * 720 - 360}deg">${s}</i>`;
  }).join('');
  overlayRoot.innerHTML = `<div class="win felt" style="background-color:${teamCol(game, w).c}" role="dialog" aria-modal="true">
    <div class="rain">${pieces}</div>
    <div class="box">
      <div class="av-pair" style="justify-content:center">${game.teams[w].map((pid) => avatar(P(pid), 'l')).join('')}</div>
      <p class="trophy">Victoire des ${teamName(game, w)} !</p>
      <p style="font-weight:700;font-size:18px">${teamNames(game.teams[w])}</p>
      <p class="final">${res.totals[w]} <span>à ${res.totals[1 - w]}</span></p>
      <button class="btn gold block" data-act="close-win">Voir la partie</button>
    </div></div>`;
}

let toastTimer;
function toast(message, action = null) {
  ui.toast = { message, action };
  clearTimeout(toastTimer);
  const el = document.getElementById('toast');
  el.innerHTML = `<div class="toast" role="status">${esc(message)}${action ? `<button data-act="${action.act}" data-id="${action.id}">${action.label}</button>` : ''}</div>`;
  toastTimer = setTimeout(() => { el.innerHTML = ''; }, action ? 5000 : 2500);
}

// =====================================================================
//  TAROT — écrans
// =====================================================================
// Niveau des prises : du plus faible au plus fort (rampe de bleus, du clair au foncé)
const CONTRACT_COLORS = { petite: '#86b6ef', garde: '#3987e5', gardeSans: '#1c5cab', gardeContre: '#0d366b' };
const CONTRACT_SHORT = { petite: 'P', garde: 'G', gardeSans: 'GS', gardeContre: 'GC' };

/** Barre de répartition des prises par contrat. */
function contractBar(s) {
  if (!s.takes) return '<p class="small muted" style="margin:0">Aucune prise pour l\'instant.</p>';
  const parts = CONTRACT_KEYS.map((c) => ({ c, n: s.byContract[c]?.takes || 0 })).filter((x) => x.n);
  return `<div class="cbar" role="img" aria-label="${parts.map((x) => `${CONTRACTS[x.c].label} ${Math.round((100 * x.n) / s.takes)} %`).join(', ')}">
    ${parts.map((x) => {
      const w = (100 * x.n) / s.takes;
      return `<span style="width:${w}%;background:${CONTRACT_COLORS[x.c]};color:${x.c === 'petite' ? 'var(--ink)' : '#fff'}">${w >= 14 ? `${Math.round(w)} %` : ''}</span>`;
    }).join('')}
  </div>
  <div class="legend">${CONTRACT_KEYS.map((c) => `<span class="lg"><i style="background:${CONTRACT_COLORS[c]};height:10px;width:10px;border-radius:3px"></i>${CONTRACTS[c].label}</span>`).join('')}</div>`;
}

const RANK_LABEL = (r) => (r === 1 ? '1ᵉʳ' : `${r}ᵉ`);
const signed = (v) => (v > 0 ? `+${v}` : `${v}`);

function tarotRankPlayers() {
  const d = D();
  return d.players
    .map((p) => ({ p, s: d.tstats.get(p.id) }))
    .filter((x) => x.s.games > 0)
    .sort((a, b) => b.s.winPct - a.s.winPct || a.s.avgRank - b.s.avgRank || b.s.games - a.s.games);
}

// ---------- Accueil tarot
function tarotHomePage() {
  const d = D();
  const running = d.tevaluated.filter((e) => !e.finished);
  const finished = d.tevaluated.filter((e) => e.finished).slice(0, 3);
  let body = kindSwitch();
  if (running.length) {
    body += '<h2>En cours</h2>' + running.map((e) => tarotGameCard(e)).join('');
  } else {
    body += `<div class="empty panel" style="margin-top:14px">
        <div class="big tarot-big">21</div>
        <h2 style="margin-top:14px">Pas de partie de tarot en cours</h2>
        <p class="muted">${d.players.length < 3 ? `Ajoutez encore ${3 - d.players.length} joueur${d.players.length === 2 ? '' : 's'} pour jouer (3 à 5 joueurs).` : 'De 3 à 5 joueurs, avec le barème de la Fédération.'}</p>
        ${d.players.length < 3 ? importButton('btn light block" style="margin-top:10px') : ''}
      </div>`;
  }
  const ranked = tarotRankPlayers().slice(0, 5);
  if (ranked.length) {
    body += '<h2>Classement</h2><ul class="list">';
    body += ranked.map(({ p, s }, i) => `
      <li><a class="item" href="#/player/${p.id}" style="text-decoration:none;color:inherit">
        <span class="rank ${i === 0 ? 'g1' : ''}">${i + 1}</span>${avatar(p)}
        <span class="main"><span class="t">${esc(p.name)}</span><br><span class="s">${s.wins} victoire${s.wins > 1 ? 's' : ''} sur ${s.games} · place moy. ${num(s.avgRank, 1)}</span></span>
        <span class="r">${pct(s.winPct)}</span></a></li>`).join('');
    body += '</ul>';
  }
  if (finished.length) body += '<h2>Dernières parties</h2>' + finished.map((e) => tarotGameCard(e)).join('');
  const fab = d.players.length >= 3
    ? '<button class="btn gold block" data-act="new-tgame">Nouvelle partie de tarot</button>'
    : '<button class="btn block" data-act="add-player">Ajouter un joueur</button>';
  return shell(esc(store.getState().group.name), body, { fab, active: 'home', groupSwitch: true });
}

function tarotProgress(e) {
  const r = e.rules;
  return r.mode === 'hands' ? `Donne ${Math.min(e.played, r.nHands)}/${r.nHands}` : `${e.played} donne${e.played > 1 ? 's' : ''} · partie libre`;
}

function tarotGameCard(e) {
  const g = e.game;
  const status = e.finished
    ? `Gagnée par ${e.order.filter((p) => e.rank[p] === 1).map((p) => esc(P(p).name)).join(' et ')} · ${date(g.finishedAt || g.startedAt)}`
    : tarotProgress(e);
  return `
    <a class="panel" href="#/game/${g.id}" style="display:block;text-decoration:none;margin-bottom:10px">
      ${titleLine(g)}
      <div class="tcard">
        ${e.order.map((pid) => `<div class="tcard-row">${avatar(P(pid), 's')}<span class="nm">${esc(P(pid).name)}</span>
          <b class="${e.totals[pid] < 0 ? 'neg' : ''}">${e.totals[pid]}</b></div>`).join('')}
      </div>
      <div class="small muted" style="margin-top:8px">Tarot à ${g.players.length} · ${status}</div>
    </a>`;
}

// ---------- Partie de tarot
function tarotGamePage(id) {
  const d = D();
  const e = d.tevaluated.find((x) => x.game.id === id);
  if (!e) return shell('Partie', '<p class="muted">Cette partie n\'existe plus.</p>', { back: '#/' });
  const g = e.game;
  const n = g.players.length;
  const last = e.rows[e.rows.length - 1];
  const dealer = g.players[e.rows.length % n];

  let body = `<div class="tboard panel">
    ${e.order.map((pid) => `<div class="tb-row ${e.rank[pid] === 1 ? 'lead' : ''}">
        <span class="tb-rank">${RANK_LABEL(e.rank[pid])}</span>${avatar(P(pid))}
        <span class="tb-name">${esc(P(pid).name)}${pid === dealer && !e.finished ? '<span class="dealer">donne</span>' : ''}</span>
        <span class="tb-last">${last ? signed(last.deltas[pid]) : ''}</span>
        <span class="tb-score ${e.totals[pid] < 0 ? 'neg' : ''}">${e.totals[pid]}</span>
      </div>`).join('')}
  </div>`;
  if (e.rules.mode === 'hands') {
    body += `<div class="track"><div class="bar"><span class="b0" style="width:${Math.min(100, (100 * e.played) / e.rules.nHands)}%"></span></div>
      <div class="legend"><span>${tarotProgress(e)}</span><span>Tarot à ${n}</span></div></div>`;
  } else {
    body += `<div class="track"><div class="legend"><span>${tarotProgress(e)}</span><span>Tarot à ${n}</span></div></div>`;
  }

  if (e.finished) {
    const winners = e.order.filter((p) => e.rank[p] === 1);
    body += `<div class="panel" style="margin-top:14px;text-align:center">
      <h3>Victoire de ${winners.map((p) => esc(P(p).name)).join(' et ')}</h3>
      <button class="btn gold block" data-act="trematch" data-id="${g.id}">Revanche avec les mêmes joueurs</button>
      ${g.endedManually ? `<button class="link" data-act="treopen" data-id="${g.id}" style="margin-top:6px">Reprendre la partie</button>` : ''}
    </div>`;
  }

  // Stats des joueurs
  const S = d.tstats;
  const local = {};
  for (const pid of g.players) local[pid] = { takes: 0, made: 0, called: 0, pab: 0, byC: {} };
  for (const row of e.rows) {
    const h = row.hand;
    if (h.passed) continue;
    if (local[h.taker]) {
      local[h.taker].takes++;
      if (row.made) local[h.taker].made++;
      local[h.taker].byC[h.contract] = (local[h.taker].byC[h.contract] || 0) + 1;
    }
    if (row.partner && local[row.partner]) local[row.partner].called++;
    if (h.pabBy && !h.pabLost && local[h.pabBy]) local[h.pabBy].pab++;
  }
  body += `<div class="row" style="margin:22px 0 10px"><h2 style="margin:0;flex:1">Joueurs</h2>
    <div class="seg" role="group">
      <button data-act="game-view" data-v="game" aria-pressed="${ui.gameView === 'game'}">Cette partie</button>
      <button data-act="game-view" data-v="career" aria-pressed="${ui.gameView === 'career'}">Carrière</button>
    </div></div><div class="mini-stats">`;
  body += g.players.map((pid) => {
    const p = P(pid);
    let what;
    if (ui.gameView === 'game') {
      const s = local[pid];
      const cs = CONTRACT_KEYS.filter((c) => s.byC[c]).map((c) => `${CONTRACT_SHORT[c]} ${s.byC[c]}`).join(' · ');
      what = `Prises ${s.made}/${s.takes}${n === 5 ? ` · appelé ${s.called}` : ''}<br>A pris ${s.takes} donne${s.takes > 1 ? 's' : ''} sur ${e.rows.length}${cs ? `<br>Contrats : ${cs}` : ''}<br>Petits au bout ${s.pab}`;
    } else {
      const s = S.get(pid);
      what = s ? `Victoires ${pct(s.winPct)} sur ${s.games}<br>Prises ${pct(s.takePct)} · place ${num(s.avgRank, 1)}<br>Prend ${pct(s.takeRate)} des donnes` : '';
    }
    return `<a class="mini" href="#/gplayer/${g.id}/${pid}" style="text-decoration:none;">
      <span class="who">${avatar(p, 's')}<span>${esc(p.name)}</span></span><span class="what">${what}</span></a>`;
  }).join('');
  body += '</div>';

  body += gameLiveChart(e, true);

  body += '<h2>Donnes</h2>';
  if (!e.rows.length) body += '<p class="muted">Aucune donne pour l\'instant. Touchez « Nouvelle donne » après chaque main.</p>';
  else {
    body += '<ul class="hands panel" style="padding:0 12px">';
    body += [...e.rows].reverse().map((row, k) => tarotHandRow(row, e.rows.length - k)).join('');
    body += '</ul>';
  }
  body += `<div style="margin-top:22px" class="row wrap">
      <span class="small muted" style="flex:1">Commencée le ${dateTime(g.startedAt)}</span>
      <button class="link" data-act="rename-game" data-id="${g.id}">${gameTitle(g) ? 'Renommer' : 'Donner un titre'}</button>
      ${!e.finished && e.played ? `<button class="link" data-act="tfinish" data-id="${g.id}">Terminer la partie</button>` : ''}
      <button class="link" style="color:var(--red)" data-act="delete-game" data-id="${g.id}">Supprimer la partie</button>
    </div>`;
  const fab = e.finished ? '' : `<button class="btn gold block" data-act="new-hand" data-id="${g.id}">Nouvelle donne</button>`;
  return shell(esc(gameTitle(g) || 'Partie de tarot'), body, { back: '#/', fab, active: 'home' });
}

function tarotHandRow(row, n) {
  const h = row.hand;
  if (h.passed) {
    return `<li><button class="hand" data-act="edit-hand" data-id="${h.id}"><span class="n">${n}</span>
      <span class="what"><b>Donne passée</b><div class="sub">Personne n'a pris</div></span><span class="pts muted">0</span></button></li>`;
  }
  const c = CONTRACTS[h.contract];
  const extra = [`${h.bouts} bout${h.bouts > 1 ? 's' : ''}`, `${String(h.attackPoints).replace('.', ',')} pts`];
  if (h.pabBy) extra.push(`petit au bout ${esc(P(h.pabBy).name)}${h.pabLost ? ' (pris)' : ''}`);
  for (const pg of h.poignees || []) extra.push(`poignée ${POIGNEES[pg.type].label.toLowerCase()} ${esc(P(pg.by).name)}`);
  if (h.chelem && h.chelem !== 'none') extra.push(`chelem ${CHELEMS[h.chelem].label.toLowerCase()}`);
  for (const m of h.miseres || []) extra.push(`misère ${esc(P(m).name)}`);
  const res = row.made ? '<span class="tag ok">réussi</span>' : '<span class="tag ko">chuté</span>';
  const callTxt = row.partner ? ` <span class="muted">avec ${esc(P(row.partner).name)}</span>` : (h.called === h.taker ? ' <span class="muted">seul</span>' : '');
  const def = row.defenders.length ? row.deltas[row.defenders[0]] : 0;
  return `<li><button class="hand" data-act="edit-hand" data-id="${h.id}">
    <span class="n">${n}</span>
    <span class="what"><b>${esc(P(h.taker).name)}</b>${callTxt} · ${c.label} ${res}<div class="sub">${extra.join(' · ')}</div></span>
    <span class="pts"><span class="${row.deltas[h.taker] >= 0 ? 'p0' : 'p1'}">${signed(row.deltas[h.taker])}</span><br><span class="muted small">déf. ${signed(def)}</span></span>
  </button></li>`;
}

// ---------- Nouvelle partie de tarot
function tarotStartProblem(dr) {
  if (dr.players.length < 3) return 'Choisissez 3 à 5 joueurs';
  if (dr.mode === 'hands' && !(dr.nHands >= 1)) return 'Indiquez le nombre de donnes';
  return null;
}

function tarotNewGameSheet() {
  const dr = ui.sheet.draft;
  const d = D();
  const problem = tarotStartProblem(dr);
  return `${sheetHead('Nouvelle partie de tarot')}
  <div class="sheet-body">
    ${titleField(dr)}
    <p class="small muted" style="margin:16px 0 10px">Touchez 3 à 5 joueurs dans l'ordre où ils sont assis autour de la table : l'app indiquera qui donne.</p>
    <div class="seats">${[0, 1, 2, 3, 4].map((i) => {
      const pid = dr.players[i];
      return `<div class="seat ${pid ? 'filled' : ''}"><span class="seat-n">${i + 1}</span>${pid ? `${avatar(P(pid), 's')}<span>${esc(P(pid).name)}</span>` : `<span class="muted">${i < 3 ? 'Joueur' : 'Facultatif'}</span>`}</div>`;
    }).join('')}</div>
    <div class="field"><span class="lab">Joueurs</span><div class="pick">
      ${d.players.map((p) => `<button data-act="tpick" data-v="${p.id}" aria-pressed="${dr.players.includes(p.id)}">${avatar(p, 's')}${esc(p.name)}</button>`).join('')}
      <button data-act="add-player-inline" style="padding:8px 14px">+ Nouveau joueur</button>
    </div></div>
    <div class="field"><span class="lab">Durée de la partie</span>
      <div class="seg" role="group" style="margin-bottom:10px">
        <button data-act="set" data-k="mode" data-v="hands" aria-pressed="${dr.mode === 'hands'}">Nombre de donnes</button>
        <button data-act="set" data-k="mode" data-v="free" aria-pressed="${dr.mode === 'free'}">Partie libre</button>
      </div>
      ${dr.mode === 'hands' ? `<div class="choices c4">
        ${[5, 10, 15, 20].map((v) => `<button class="choice" data-act="set" data-k="nHands" data-v="${v}" aria-pressed="${dr.nHands === v}">${v}</button>`).join('')}
      </div>
      <input class="input" style="margin-top:8px" inputmode="numeric" data-draft="nHands" placeholder="Autre nombre de donnes" value="${[5, 10, 15, 20].includes(dr.nHands) ? '' : dr.nHands ?? ''}">`
      : '<p class="small muted" style="margin:0">Vous terminerez la partie avec le bouton « Terminer la partie ».</p>'}
    </div>
    <div class="field"><span class="lab">Options</span>
      <label class="toggle"><input type="checkbox" data-draft="pabTimesK" ${dr.pabTimesK ? 'checked' : ''}>
        <span>Petit au bout multiplié par le contrat<br><span class="small muted">Barème FFT : 10 × coefficient. Sinon 10 points fixes.</span></span></label>
      <label class="toggle"><input type="checkbox" data-draft="miseres" ${dr.miseres ? 'checked' : ''}>
        <span>Annonces de misère<br><span class="small muted">Le joueur reçoit 10 points de chacun des autres.</span></span></label>
    </div>
  </div>
  <div class="sheet-foot">${problem ? `<div class="preview">${problem}</div>` : ''}
    <button class="btn gold block" data-act="tstart" ${problem ? 'disabled' : ''}>Lancer la partie</button></div>`;
}

function startTarotGame(players, rules, title = '') {
  const id = store.put('game', { type: 'tarot', players, rules, title: title.trim().slice(0, 50), startedAt: Date.now(), finishedAt: null, endedManually: false });
  closeSheet();
  go(`#/game/${id}`);
}

// ---------- Saisie d'une donne de tarot
function tarotDraftFrom(h) {
  return {
    id: h?.id, taker: h?.taker ?? null, contract: h?.contract ?? null, called: h?.called ?? null,
    bouts: h?.bouts ?? null, mode: 'attack',
    points: h?.attackPoints != null ? String(h.attackPoints).replace('.', ',') : '',
    pabBy: h?.pabBy ?? null, pabLost: !!h?.pabLost,
    poignees: Object.fromEntries((h?.poignees || []).map((x) => [x.by, x.type])),
    chelem: h?.chelem ?? 'none', miseres: [...(h?.miseres || [])],
  };
}

function parsePoints(str) {
  if (str === '' || str == null) return null;
  const v = Number(String(str).replace(',', '.'));
  return Number.isFinite(v) ? v : NaN;
}

function tarotDraftToHand(dr) {
  const v = parsePoints(dr.points);
  return {
    taker: dr.taker, contract: dr.contract, called: dr.called, bouts: dr.bouts,
    attackPoints: v == null ? null : dr.mode === 'attack' ? v : 91 - v,
    pabBy: dr.pabBy, pabLost: dr.pabBy ? !!dr.pabLost : false,
    poignees: Object.entries(dr.poignees).filter(([, t]) => t).map(([by, type]) => ({ by, type })),
    chelem: dr.chelem || 'none', miseres: dr.miseres || [],
  };
}

function tarotValidity(dr, game) {
  if (!dr.taker) return 'Choisissez le preneur';
  if (!dr.contract) return 'Choisissez le contrat';
  if (game.players.length === 5 && !dr.called) return 'Indiquez le joueur appelé';
  if (dr.bouts == null) return 'Indiquez le nombre de bouts';
  const v = parsePoints(dr.points);
  if (v == null) return 'Indiquez les points faits';
  if (Number.isNaN(v) || v < 0 || v > 91 || Math.round(v * 2) !== v * 2) return 'Les points vont de 0 à 91, par demi-point';
  return null;
}

function fixTarotDraft(dr, game) {
  if (game.players.length !== 5) dr.called = null;
}

function tarotHandSheet() {
  const { draft: dr, game } = ui.sheet;
  const players = game.players;
  const n = players.length;
  const cols = n === 3 ? 'c3' : n === 4 ? 'c4' : 'c5';
  const pbtn = (k, pid, label = null) => `<button class="choice" data-act="set" data-k="${k}" data-v="${pid}" aria-pressed="${dr[k] === pid}">
      ${avatar(P(pid), 's')}<span class="nm">${label ?? esc(P(pid).name)}</span></button>`;
  const rules = { ...DEFAULT_TAROT_RULES, ...game.rules };

  let html = sheetHead(dr.id ? 'Modifier la donne' : 'Nouvelle donne',
    dr.id ? '' : '<button class="link" data-act="pass-hand" style="margin-right:6px">Tous passent</button>');
  html += '<div class="sheet-body">';
  html += `<div class="field" style="margin-top:4px"><span class="lab">Preneur</span><div class="choices ${cols}">${players.map((pid) => pbtn('taker', pid)).join('')}</div></div>`;
  html += `<div class="field"><span class="lab">Contrat</span><div class="choices c2">
    ${CONTRACT_KEYS.map((c) => `<button class="choice" data-act="set" data-k="contract" data-v="${c}" aria-pressed="${dr.contract === c}">
      ${CONTRACTS[c].label}<small class="muted">× ${CONTRACTS[c].k}</small></button>`).join('')}
  </div></div>`;
  if (n === 5) {
    html += `<div class="field"><span class="lab">Roi appelé chez <span class="hint">(partenaire du preneur)</span></span><div class="choices c5">
      ${players.map((pid) => pbtn('called', pid, pid === dr.taker ? 'lui-même' : null)).join('')}</div></div>`;
  }
  html += `<div class="field"><span class="lab">Bouts de l'attaque <span class="hint">(objectif)</span></span><div class="choices c4">
    ${[0, 1, 2, 3].map((b) => `<button class="choice big" data-act="set" data-k="bouts" data-v="${b}" aria-pressed="${dr.bouts === b}">${b}<small>${OBJECTIVES[b]} pts</small></button>`).join('')}
  </div></div>`;
  html += `<div class="field"><div class="row" style="margin:0 0 8px"><span class="lab" style="flex:1;margin:0">Points comptés par</span>
      <div class="seg"><button data-act="set" data-k="mode" data-v="attack" aria-pressed="${dr.mode === 'attack'}">l'attaque</button>
      <button data-act="set" data-k="mode" data-v="defense" aria-pressed="${dr.mode === 'defense'}">la défense</button></div></div>
    <div class="points">
      <button data-act="bump" data-v="-5" aria-label="Moins 5">−5</button>
      <input class="input" id="pts" inputmode="decimal" maxlength="4" placeholder="0" value="${esc(dr.points)}" data-draft="points"
        aria-label="Points faits par ${dr.mode === 'attack' ? 'l\'attaque' : 'la défense'}">
      <button data-act="bump" data-v="5" aria-label="Plus 5">+5</button>
    </div>
    <p class="small muted" style="margin:6px 0 0">Sur 91 points ; les demi-points s'écrivent 45,5.</p></div>`;

  // Petit au bout
  html += `<div class="field"><span class="lab">Petit au bout</span><div class="choices ${n === 3 ? 'c4' : n === 4 ? 'c5' : 'c3'}">
    <button class="choice" data-act="set" data-k="pabBy" data-v="" aria-pressed="${!dr.pabBy}">Personne</button>
    ${players.map((pid) => pbtn('pabBy', pid)).join('')}</div>
    ${dr.pabBy ? `<label class="toggle"><input type="checkbox" data-draft="pabLost" ${dr.pabLost ? 'checked' : ''}>
      <span>Le Petit a été pris au dernier pli<br><span class="small muted">La prime va alors à l'autre camp.</span></span></label>` : ''}
  </div>`;

  // Poignées
  const trumps = POIGNEE_TRUMPS[n];
  html += `<div class="field"><span class="lab">Poignées <span class="hint">(${trumps[0]}, ${trumps[1]} ou ${trumps[2]} atouts)</span></span><div class="prows">
    ${players.map((pid) => `<div class="prow">${avatar(P(pid), 's')}<span class="nm">${esc(P(pid).name)}</span>
      <div class="seg small-seg">${['', 'simple', 'double', 'triple'].map((t) => `<button data-act="tpoignee" data-id="${pid}" data-v="${t}"
        aria-pressed="${(dr.poignees[pid] || '') === t}">${t ? POIGNEES[t].label[0] : '–'}</button>`).join('')}</div></div>`).join('')}
  </div><p class="small muted" style="margin:6px 0 0">S = simple (20), D = double (30), T = triple (40), au camp qui gagne la donne.</p></div>`;

  // Chelem
  html += `<div class="field"><span class="lab">Chelem</span><div class="choices c2">
    ${Object.entries(CHELEMS).map(([k, c]) => `<button class="choice" data-act="set" data-k="chelem" data-v="${k}" aria-pressed="${dr.chelem === k}">
      ${c.label}${c.points ? `<small class="muted">${signed(c.points)}</small>` : ''}</button>`).join('')}
  </div></div>`;

  if (rules.miseres) {
    html += `<div class="field"><span class="lab">Misère annoncée par</span><div class="pick">
      ${players.map((pid) => `<button data-act="tmisere" data-v="${pid}" aria-pressed="${dr.miseres.includes(pid)}">${avatar(P(pid), 's')}${esc(P(pid).name)}</button>`).join('')}
    </div></div>`;
  }
  if (dr.id) html += '<button class="btn danger block" style="margin-top:22px" data-act="delete-hand">Supprimer cette donne</button>';
  html += '</div>';
  html += `<div class="sheet-foot"><div id="preview">${tarotPreviewHtml()}</div>
    <button class="btn gold block" data-act="save-hand" ${tarotValidity(dr, game) ? 'disabled' : ''} id="save-hand">Enregistrer la donne</button></div>`;
  return html;
}

function tarotPreviewHtml() {
  const { draft: dr, game } = ui.sheet;
  const why = tarotValidity(dr, game);
  if (why) return `<div class="preview">${why}</div>`;
  const res = tarotHand(tarotDraftToHand(dr), game.players, game.rules);
  const parts = game.players.map((pid) => `${esc(P(pid).name)} <b class="${res.deltas[pid] < 0 ? 'neg' : 'pos'}">${signed(res.deltas[pid])}</b>`).join(' · ');
  return `<div class="preview ${res.made ? 'ok' : 'ko'}">
    <div class="big">${res.made ? 'Contrat réussi' : 'Contrat chuté'}</div>
    <div class="small">${parts}</div>
    <div class="small muted" style="margin-top:2px">${explainTarot(res)}</div></div>`;
}

function updateTarotFooter() {
  const pv = document.getElementById('preview');
  if (pv) pv.innerHTML = tarotPreviewHtml();
  const btn = document.getElementById('save-hand');
  if (btn) btn.disabled = !!tarotValidity(ui.sheet.draft, ui.sheet.game);
}

function saveTarotHand() {
  const { draft: dr, game } = ui.sheet;
  if (tarotValidity(dr, game)) return;
  const base = tarotDraftToHand(dr);
  if (dr.id) {
    store.put('hand', { ...store.get(dr.id), ...base, passed: false }, dr.id);
    closeSheet();
    return afterHandChange(game.id, 'Donne modifiée');
  }
  const hs = D().byGame.get(game.id) || [];
  const idx = hs.reduce((m, h) => Math.max(m, h.idx ?? 0), -1) + 1;
  const id = store.put('hand', { ...base, gameId: game.id, idx, createdAt: Date.now() });
  closeSheet();
  return afterHandChange(game.id, 'Donne enregistrée', id);
}

/** Fin de partie automatique (nombre de donnes atteint) ou annulée si on supprime une donne. */
function afterTarotChange(g, message, undoId) {
  const hs = handsByGame(store.list('hand')).get(g.id) || [];
  const rules = { ...DEFAULT_TAROT_RULES, ...g.rules };
  const res = tarotTotals({ ...g, finishedAt: null }, hs);
  if (rules.mode === 'hands' && !g.endedManually) {
    if (res.finished && !g.finishedAt) {
      store.patch(g.id, { finishedAt: Date.now() });
      showTarotWin(g, res);
    } else if (!res.finished && g.finishedAt) {
      store.patch(g.id, { finishedAt: null });
    }
  }
  toast(message, undoId ? { label: 'Annuler', act: 'undo-hand', id: undoId } : null);
}

function showTarotWin(game, res) {
  const pod = res.order.slice(0, 3);
  const pieces = Array.from({ length: 24 }, (_, i) => {
    const s = ['21', '♥', '♣', '1'][i % 4];
    return `<i style="left:${Math.random() * 100}%;color:${s === '♥' ? '#ef4a5e' : '#fff'};animation-duration:${2.4 + Math.random() * 2.5}s;animation-delay:${Math.random() * 1.2}s;--rot:${Math.random() * 720 - 360}deg">${s}</i>`;
  }).join('');
  const step = (pid, h) => `<div class="pod" style="--h:${h}px">${avatar(P(pid), 'l')}<b>${esc(P(pid).name)}</b><span>${res.totals[pid]}</span><div class="pod-step">${RANK_LABEL(res.rank[pid])}</div></div>`;
  const heights = [96, 64, 40];
  const layout = pod.length === 3 ? [pod[1], pod[0], pod[2]] : pod;
  overlayRoot.innerHTML = `<div class="win felt" role="dialog" aria-modal="true">
    <div class="rain">${pieces}</div>
    <div class="box">
      <p class="trophy">Partie terminée !</p>
      <div class="podium">${layout.map((pid) => step(pid, heights[res.order.indexOf(pid)])).join('')}</div>
      <button class="btn gold block" data-act="close-win" style="margin-top:22px">Voir la partie</button>
    </div></div>`;
}

// ---------- Joueurs (tarot)
function tarotPlayersPage() {
  const d = D();
  let body = kindSwitch();
  const imp = importButton();
  if (imp) body += `<div style="margin-top:12px">${imp}</div>`;
  if (!d.players.length) body += '<p class="muted">Aucun joueur pour l\'instant.</p>';
  else {
    body += compareButton();
    const rk = rankingBlock(true);
    body += rk.html;
    body += otherPlayersBlock(d, rk.rankedIds, (p) => {
      const s = d.tstats.get(p.id);
      return `${s.games} partie${s.games > 1 ? 's' : ''} · prises ${s.takesMade}/${s.takes}`;
    });

    // Duos à 5 : preneur + appelé
    const duos = new Map();
    for (const p of d.players) {
      for (const [q, v] of Object.entries(d.tstats.get(p.id).partners)) {
        const key = [p.id, q].sort().join('|');
        if (!duos.has(key)) duos.set(key, { ids: key.split('|'), ...v });
      }
    }
    const list = [...duos.values()].map((x) => ({ ...x, pct: (100 * x.made) / x.hands }))
      .sort((a, b) => b.pct - a.pct || b.hands - a.hands).slice(0, 6);
    if (list.length) {
      body += '<h2>Meilleurs duos à 5</h2><p class="small muted" style="margin-top:-4px">Contrats réussis quand l\'un appelle l\'autre.</p><ul class="list">';
      body += list.map((x) => `<li><div class="item">
          <div class="av-pair">${x.ids.map((id) => avatar(P(id), 's')).join('')}</div>
          <span class="main"><span class="t">${x.ids.map((id) => esc(P(id).name)).join(' & ')}</span><br>
          <span class="s">${x.made} réussi${x.made > 1 ? 's' : ''} sur ${x.hands} contrat${x.hands > 1 ? 's' : ''}</span></span>
          <span class="r">${pct(x.pct)}</span></div></li>`).join('');
      body += '</ul>';
    }
  }
  return shell('Joueurs', body, { fab: '<button class="btn block" data-act="add-player">Ajouter un joueur</button>', active: 'players' });
}

function tarotPlayerPage(id, opts = {}) {
  const d = opts.ctx || D();
  const p = d.byId[id];
  if (!p) return shell('Joueur', '<p class="muted">Ce joueur n\'existe plus.</p>', { back: '#/players' });
  const s = d.tstats.get(id);
  let body = `
    <div class="hero felt">
      ${zoomableAvatar(p)}
      <div style="min-width:0;flex:1"><h2>${esc(p.name)}</h2>
        <p>${opts.game ? `${esc(gameTitle(opts.game) || 'Cette partie')} · ${s.handsDealt} donne${s.handsDealt > 1 ? 's' : ''}` : `${s.games} partie${s.games > 1 ? 's' : ''} de tarot · ${s.handsPlayed} donnes jouées`}</p>
        ${profileActions(p, opts)}
      </div>
    </div>
    <div style="margin-top:14px">${scopeOrKindSwitch(id, opts)}</div>
    ${opts.game ? gameSummary(d, id, true) : `
    <h2>Parties</h2>
    <div class="kpis">
      <div class="kpi blue"><div class="v">${pct(s.winPct)}</div><div class="l">de victoires (1ᵉʳ)</div></div>
      <div class="kpi gold"><div class="v">${pct(s.podiumPct)}</div><div class="l">de podiums</div></div>
      <div class="kpi"><div class="v">${num(s.avgRank, 1)}</div><div class="l">place moyenne</div></div>
    </div>
    <div class="panel" style="margin-top:10px"><dl class="dl">
      <dt>Victoires</dt><dd>${s.wins}/${s.games}</dd>
      <dt>Podiums</dt><dd>${s.podiums}</dd>
      <dt>Score final moyen</dt><dd>${num(s.avgFinal)}</dd>
      <dt>Meilleur score final</dt><dd>${num(s.best)}</dd>
    </dl></div>`}

    <h2>Prises</h2>
    <div class="kpis">
      <div class="kpi green"><div class="v">${s.takesMade}/${s.takes}</div><div class="l">prises réussies</div></div>
      <div class="kpi green"><div class="v">${pct(s.takePct)}</div><div class="l">de réussite</div></div>
      <div class="kpi red"><div class="v">${pct(s.takeFailPct)}</div><div class="l">de chutes</div></div>
    </div>
    <div class="panel" style="margin-top:10px">
      <h3 style="margin:0 0 8px">Niveau de ses prises</h3>
      ${contractBar(s)}
      <table class="vtable" style="margin-top:12px"><thead><tr><th>Contrat</th><th class="n">Part</th><th class="n">Réussies</th><th class="n">Réussite</th></tr></thead><tbody>
      ${CONTRACT_KEYS.map((c) => {
        const x = s.byContract[c] || { takes: 0, made: 0 };
        return `<tr><td><span class="who"><i style="background:${CONTRACT_COLORS[c]}"></i>${CONTRACTS[c].label}</span></td>
          <td class="n"><b>${pct(x.share)}</b> <span class="muted small">(${x.takes})</span></td><td class="n">${x.made}/${x.takes}</td><td class="n">${pct(x.pct)}</td></tr>`;
      }).join('')}
      </tbody></table>
      <dl class="dl" style="margin-top:6px">
        <dt>Prises sur les donnes jouées</dt><dd>${s.takes}/${s.handsDealt} (${pct(s.takeRate)})</dd>
        <dt>Gain moyen par prise réussie</dt><dd>${num(s.avgGainMade)}</dd>
        <dt>Bouts moyens quand il prend</dt><dd>${num(s.avgBouts, 1)}</dd>
      </dl>
    </div>

    ${opts.game && opts.game.players.length !== 5 ? '' : `<h2>À 5 joueurs</h2>
    <div class="kpis">
      <div class="kpi"><div class="v">${s.called}</div><div class="l">fois appelé</div></div>
      <div class="kpi green"><div class="v">${pct(s.calledPct)}</div><div class="l">de réussite comme appelé</div></div>
      <div class="kpi"><div class="v">${s.selfCalls}</div><div class="l">fois appelé lui-même</div></div>
    </div>
    <div class="panel" style="margin-top:10px"><dl class="dl">
      <dt>Meilleur partenaire</dt><dd>${s.bestPartner ? `${esc(P(s.bestPartner.id).name)} (${pct(s.bestPartner.pct)})` : '–'}</dd>
    </dl>${!s.bestPartner ? '<p class="small muted" style="margin:8px 0 0">À partir de 2 contrats joués ensemble (l\'un appelant l\'autre).</p>' : ''}</div>`}

    <h2>Défense et exploits</h2>
    <div class="kpis">
      <div class="kpi blue"><div class="v">${pct(s.defensePct)}</div><div class="l">de contrats chutés en défense</div></div>
      <div class="kpi gold"><div class="v">${s.pabMade}</div><div class="l">petits au bout réussis</div></div>
      <div class="kpi"><div class="v">${s.chelems}</div><div class="l">chelems réussis</div></div>
    </div>
    <div class="panel" style="margin-top:10px"><dl class="dl">
      <dt>Petits pris au dernier pli</dt><dd>${s.pabLost}</dd>
      <dt>Poignées montrées</dt><dd>${s.poignees}</dd>
      <dt>Misères annoncées</dt><dd>${s.miseres}</dd>
    </dl></div>`;

  if (opts.game) {
    body += playerGameChart(id, opts.game, d, true);
    return shell('Cette partie', body, { back: opts.back, active: 'home' });
  }
  body += profileChart(id, d, true, opts);

  const mine = d.tevaluated.filter((e) => e.finished && e.game.players.includes(id)).slice(0, 10);
  if (mine.length) {
    body += '<h2>Dernières parties</h2><ul class="list">';
    body += mine.map((e) => `<li><a class="item" ${opts.cross ? '' : `href="#/game/${e.game.id}"`} style="text-decoration:none;color:inherit">
        <span class="tag ${e.rank[id] === 1 ? 'ok' : e.rank[id] <= 3 ? 'x2' : 'ko'}" style="margin:0">${RANK_LABEL(e.rank[id])}</span>
        <span class="main"><span class="t">${esc(gameTitle(e.game) || `Tarot à ${e.game.players.length}`)}</span><br><span class="s">${date(e.game.finishedAt)}</span></span>
        <span class="r" style="font-size:17px">${e.totals[id]}</span></a></li>`).join('');
    body += '</ul>';
  }
  return shell(opts.cross ? 'Tous groupes' : 'Profil', body, { back: opts.back || '#/players', active: 'players' });
}

// ---------- Actions tarot
async function handleTarot(act, el, id) {
  const sh = ui.sheet;
  switch (act) {
    case 'new-tgame': {
      const r = D().trules;
      return openSheet('tnewGame', { players: [], mode: r.mode, nHands: r.nHands, pabTimesK: r.pabTimesK, miseres: r.miseres });
    }
    case 'tpick': {
      const pl = sh.draft.players;
      const pid = el.dataset.v;
      const at = pl.indexOf(pid);
      if (at >= 0) pl.splice(at, 1);
      else if (pl.length >= 5) return toast('5 joueurs au maximum');
      else pl.push(pid);
      return renderSheet();
    }
    case 'tstart': {
      const dr = sh.draft;
      if (tarotStartProblem(dr)) return;
      const rules = { ...D().trules, mode: dr.mode, nHands: dr.nHands, pabTimesK: !!dr.pabTimesK, miseres: !!dr.miseres };
      return startTarotGame([...dr.players], rules, dr.title || '');
    }
    case 'trematch': {
      const g = store.get(id);
      return startTarotGame([...g.players], { ...g.rules });
    }
    case 'tfinish': {
      if (!(await ask({ title: 'Terminer la partie ?', message: 'Le classement actuel devient le classement final.', ok: 'Terminer' }))) return;
      const g = store.get(id);
      store.patch(id, { finishedAt: Date.now(), endedManually: true });
      const hs = handsByGame(store.list('hand')).get(id) || [];
      return showTarotWin(g, tarotTotals({ ...g, finishedAt: Date.now() }, hs));
    }
    case 'treopen':
      store.patch(id, { finishedAt: null, endedManually: false });
      return toast('Partie reprise');
    case 'tpoignee': {
      sh.draft.poignees[id] = el.dataset.v || null;
      return renderSheet();
    }
    case 'tmisere': {
      const m = sh.draft.miseres;
      const pid = el.dataset.v;
      const at = m.indexOf(pid);
      if (at >= 0) m.splice(at, 1); else m.push(pid);
      return renderSheet();
    }
    default:
  }
}

// ============================================================ ÉVÉNEMENTS
document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const id = el.dataset.id;
  if (act === 'scrim' && ev.target !== el) return; // clic à l'intérieur de la feuille
  try {
    await handle(act, el, id);
  } catch (e) {
    console.error(e);
    toast(e.message || 'Une erreur est survenue');
  }
});

async function handle(act, el, id) {
  const sh = ui.sheet;
  switch (act) {
    // ----- groupe
    case 'create-group': {
      const name = document.getElementById('group-name').value.trim();
      if (!name) return toast('Donnez un nom au groupe');
      el.disabled = true;
      await store.createGroup(name);
      go('#/');
      return render();
    }
    case 'join-group': {
      const code = document.getElementById('join-code').value.trim();
      if (code.length < 6) return toast('Le code fait 8 caractères');
      el.disabled = true;
      el.textContent = 'Connexion…';
      try {
        await store.joinGroup(code);
        go('#/');
        render();
        toast(`Bienvenue dans « ${store.getState().group.name} »`);
      } catch (e) {
        el.disabled = false;
        el.textContent = 'Rejoindre';
        toast(/inconnu/i.test(e.message) ? 'Code inconnu, vérifiez-le' : `Connexion impossible : ${e.message}`);
      }
      return;
    }
    case 'demo': {
      store.addGroups(buildDemoGroups(store.uuid));
      go('#/');
      return render();
    }
    case 'leave-group': {
      const local = store.getState().group?.local || !store.cloudConfigured;
      const gname = store.getState().group?.name;
      const msg = local
        ? `Effacer le groupe « ${gname} » de ce téléphone ? Cette action est définitive.`
        : `Quitter « ${gname} » sur ce téléphone ?${store.getState().dirty.length ? ' Attention : des modifications n\'ont pas encore été envoyées.' : ''}`;
      if (!(await ask({ title: msg, ok: local ? 'Effacer' : 'Quitter', danger: true }))) return;
      store.leaveGroup();
      go('');
      return render();
    }
    case 'sync-now': await store.sync(); return toast(store.getState().lastError || 'Synchronisé');
    case 'share-code': {
      const code = store.getState().group.code;
      const url = `${location.origin}${location.pathname}#join=${code}`;
      const text = `Rejoins « ${store.getState().group.name} » sur Les Fous de la Contrée : ${url} (code ${code})`;
      if (navigator.share) { try { await navigator.share({ title: 'Les Fous de la Contrée', text }); } catch { /* annulé */ } return; }
      await navigator.clipboard?.writeText(text);
      return toast('Lien d\'invitation copié');
    }
    case 'copy-code':
      await navigator.clipboard?.writeText(store.getState().group.code);
      return toast('Code copié');
    case 'install':
      if (ui.installPrompt) { ui.installPrompt.prompt(); ui.installPrompt = null; render(); }
      return;
    case 'export-stats': return exportStats();
    case 'export-hands': return exportHands();
    case 'export-tstats': return exportTarotStats();
    case 'export-thands': return exportTarotHands();

    // ----- feuilles
    case 'scrim':
    case 'sheet-close': return closeSheet();
    case 'set': {
      const k = el.dataset.k;
      let v = el.dataset.v;
      if (['bid', 'target', 'bouts', 'nHands'].includes(k)) v = /^\d+$/.test(v) ? Number(v) : v;
      if (v === '') v = null;
      sh.draft[k] = v;
      if (sh.kind === 'hand') fixHandDraft(sh.draft, sh.game.teams);
      if (sh.kind === 'thand') fixTarotDraft(sh.draft, sh.game);
      return renderSheet();
    }
    case 'bump': {
      const max = sh.kind === 'thand' ? 91 : 162;
      const n = Math.min(max, Math.max(0, (Number(String(sh.draft.points).replace(',', '.')) || 0) + Number(el.dataset.v)));
      sh.draft.points = sh.kind === 'thand' ? String(n).replace('.', ',') : String(n);
      document.getElementById('pts').value = sh.draft.points;
      return sh.kind === 'thand' ? updateTarotFooter() : updateHandFooter();
    }

    // ----- parties
    case 'new-game': {
      const r = D().rules;
      // Couleurs proposées : celles de la dernière partie de contrée du groupe
      const lastGame = [...D().games].sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0))[0];
      return openSheet('newGame', { slots: [null, null, null, null], target: r.target, scoring: r.scoring === 'annonce' ? 'annonce' : 'classique', allowSA: r.allowSA, allowTA: r.allowTA, colors: [...teamKeys(lastGame)] });
    }
    case 'team-color': {
      const ti = Number(el.dataset.t);
      const cols = [...teamKeys(sh.draft)];
      if (cols[1 - ti] === el.dataset.v) return;
      cols[ti] = el.dataset.v;
      sh.draft.colors = cols;
      return renderSheet();
    }
    case 'pick': {
      const s = sh.draft.slots;
      const pid = el.dataset.v;
      const at = s.indexOf(pid);
      if (at >= 0) s[at] = null;
      else {
        const free = s.indexOf(null);
        if (free < 0) return toast('Les 4 places sont prises : touchez une place pour la libérer');
        s[free] = pid;
      }
      return renderSheet();
    }
    case 'slot': sh.draft.slots[Number(el.dataset.v)] = null; return renderSheet();
    case 'shuffle': {
      if (!sh.draft.slots.every(Boolean)) return;
      const res = await wheelDraw([...sh.draft.slots], sh.draft);
      if (!res || ui.sheet !== sh) return;
      sh.draft.slots = res;
      return renderSheet();
    }
    case 'add-player-inline': {
      const name = await ask({ title: 'Nouveau joueur', input: 'Prénom ou surnom', ok: 'Ajouter' });
      if (!name?.trim()) return;
      if (D().players.some((p) => p.name.toLowerCase() === name.trim().toLowerCase())) return toast('Un joueur porte déjà ce nom');
      const pid = store.put('player', { name: name.trim().slice(0, 30), createdAt: Date.now() });
      if (sh.kind === 'tnewGame') {
        if (sh.draft.players.length < 5) sh.draft.players.push(pid);
      } else {
        const free = sh.draft.slots.indexOf(null);
        if (free >= 0) sh.draft.slots[free] = pid;
      }
      return renderSheet();
    }
    case 'start-game': {
      const dr = sh.draft;
      const rules = { ...D().rules, target: dr.target, scoring: dr.scoring === 'annonce' ? 'annonce' : 'classique', allowSA: dr.allowSA, allowTA: dr.allowTA };
      return startGame([[dr.slots[0], dr.slots[1]], [dr.slots[2], dr.slots[3]]], rules, dr.title || '', teamKeys(dr));
    }
    case 'target-open': {
      const e = D().evaluated.find((x) => x.game.id === id);
      if (!e) return;
      return openSheet('target', { target: e.game.rules.target }, { game: e.game, totals: [...e.totals] });
    }
    case 'target-save': {
      const g = store.get(sh.game.id);
      const t = sh.draft.target;
      if (!g || !(t >= 100)) return;
      closeSheet();
      // Un nouvel objectif annule un éventuel arrêt avant l'objectif
      store.patch(g.id, { rules: { ...g.rules, target: t, stoppedEarly: false } });
      return afterHandChange(g.id, `Objectif : ${t} points`);
    }
    case 'scoring-toggle': {
      const g = store.get(id);
      if (!g) return;
      const to = g.rules.scoring === 'annonce' ? 'classique' : 'annonce';
      const nb = (D().byGame.get(id) || []).length;
      if (nb && !(await ask({
        title: `Compter en ${SCORING_NAME[to].toLowerCase()} ?`,
        message: `Les ${nb} donne${nb > 1 ? 's' : ''} déjà jouée${nb > 1 ? 's' : ''} de cette partie seront recalculée${nb > 1 ? 's' : ''}. `
          + (to === 'annonce' ? 'Un contrat réussi ne rapporte que son annonce (× 2 si contré), la défense 0 ; une chute rapporte 160 à la défense (2 × l\'annonce si elle avait contré).' : 'Chaque contrat rapporte l\'annonce + les points faits.'),
        ok: 'Recalculer',
      }))) return;
      store.patch(id, { rules: { ...g.rules, scoring: to } });
      return afterHandChange(id, `Comptage : ${SCORING_NAME[to].toLowerCase()}`);
    }
    case 'rank-scope': saveRankPref('scope', el.dataset.v); return render();
    case 'scoring-view': {
      ui.scoringView = el.dataset.v;
      try { localStorage.setItem('fdc:scoringView', ui.scoringView); } catch { /* rien */ }
      version++;   // recalcul des stats avec le filtre
      return render();
    }
    case 'stop-game': {
      const e = D().evaluated.find((x) => x.game.id === id);
      if (!e) return;
      const g = e.game;
      const [a, b] = e.totals;
      if (a === b) return toast(`Égalité ${a} partout : jouez encore une donne pour désigner un gagnant`);
      const w = a > b ? 0 : 1;
      if (!(await ask({
        title: 'Terminer la partie maintenant ?',
        message: `Les ${teamName(g, w)} mènent ${e.totals[w]} à ${e.totals[1 - w]} : ils gagnent la partie, qui comptera dans les statistiques comme une partie finie. Vous pourrez la reprendre ensuite.`,
        ok: 'Terminer',
      }))) return;
      store.patch(id, { rules: { ...store.get(id).rules, stoppedEarly: true } });
      return afterHandChange(id, 'Partie terminée');
    }
    case 'resume-game': {
      const g = store.get(id);
      if (!g) return;
      store.patch(id, { rules: { ...g.rules, stoppedEarly: false } });
      return afterHandChange(id, 'Partie reprise');
    }
    case 'rematch': {
      const g = store.get(id);
      return startGame(g.teams.map((t) => [...t]), { ...g.rules, stoppedEarly: false }, '', teamKeys(g));
    }
    case 'delete-game': {
      if (!(await ask({ title: 'Supprimer cette partie ?', message: 'Toutes ses donnes seront effacées et les statistiques recalculées.', ok: 'Supprimer', danger: true }))) return;
      for (const h of D().byGame.get(id) || []) store.remove(h.id);
      store.remove(id);
      go('#/');
      return toast('Partie supprimée');
    }
    case 'game-view': ui.gameView = el.dataset.v; return render();
    case 'drawer-open': return openDrawer();
    case 'drawer-close': return closeDrawer();
    case 'nav-mode': savePref('fdc:nav', el.dataset.v); applyLook(); return render();
    case 'style-pick': savePref('fdc:style', el.dataset.v); applyLook(); return render();
    case 'kind': setKind(el.dataset.v); ui.chartSel = null; return render();
    case 'force-update': return forceUpdate();
    case 'rename-game': {
      const g = store.get(id);
      const t = await ask({ title: 'Titre de la partie', input: 'Ex. Revanche du jeudi', ok: 'Enregistrer', value: g?.title || '' });
      if (t == null) return;
      store.patch(id, { title: t.trim().slice(0, 50) });
      return toast(t.trim() ? 'Titre enregistré' : 'Titre retiré');
    }
    case 'rename-group': {
      const grp = store.listGroups().find((x) => x.id === id);
      if (!grp) return;
      const t = await ask({ title: 'Nom du groupe', input: 'Ex. Les Fous du jeudi', ok: 'Enregistrer', value: grp.name });
      if (t == null) return;
      if (!t.trim()) return toast('Le nom ne peut pas être vide');
      store.renameGroup(id, t);
      return toast('Groupe renommé');
    }
    case 'person': return go(`#/person/${id}`);
    case 'link-open': return openSheet('link', { pid: id });
    case 'import-open': return openSheet('import', { sel: [] });
    case 'import-toggle': {
      const k = el.dataset.v;
      sh.draft.sel = sh.draft.sel.includes(k) ? sh.draft.sel.filter((x) => x !== k) : [...sh.draft.sel, k];
      return renderSheet();
    }
    case 'import-all': {
      const grp = importCandidates().find((x) => x.group.id === el.dataset.g);
      const keys = (grp?.rows || []).filter((r) => r.status !== 'here').map((r) => r.key);
      const allOn = keys.every((k) => sh.draft.sel.includes(k));
      sh.draft.sel = allOn ? sh.draft.sel.filter((k) => !keys.includes(k)) : [...new Set([...sh.draft.sel, ...keys])];
      return renderSheet();
    }
    case 'import-do': {
      const { created, linked } = importPlayers(sh.draft.sel);
      closeSheet();
      render();
      const parts = [];
      if (created) parts.push(`${created} joueur${created > 1 ? 's' : ''} ajouté${created > 1 ? 's' : ''}`);
      if (linked) parts.push(`${linked} fiche${linked > 1 ? 's' : ''} reliée${linked > 1 ? 's' : ''}`);
      return toast(parts.join(' · ') || 'Rien à ajouter');
    }
    case 'link-to':
      linkProfiles(sh.draft.pid, el.dataset.g, el.dataset.v);
      toast('Profils reliés');
      return renderSheet();
    case 'unlink':
      store.patchIn(el.dataset.g, el.dataset.v, { personId: null });
      toast('Lien retiré');
      return renderSheet();
    case 'groups': return openSheet('groups', {});
    case 'theme-set': setThemePart(el.dataset.k, el.dataset.v); return render();
    case 'theme-pick': {
      const th = THEMES[el.dataset.v];
      if (!th) return;
      if (el.dataset.v === 'classique') { try { localStorage.removeItem('fdc:theme'); localStorage.removeItem('fdc:header'); } catch { /* rien */ } }
      else saveTheme(Object.fromEntries(THEME_KEYS.map((p) => [p, th[p]])));
      applyTheme();
      return render();
    }
    case 'theme-reset': {
      try { localStorage.removeItem('fdc:theme'); localStorage.removeItem('fdc:header'); } catch { /* stockage indisponible */ }
      applyTheme();
      return render();
    }
    case 'photo-zoom': {
      const img = el.querySelector('img');
      if (img) showPhoto(img.src, el.closest('.hero')?.querySelector('h2')?.textContent || '');
      return;
    }
    case 'launch-open':
      ui.launch = false;
      store.switchGroup(id);
      return leaveLaunch();
    case 'launch-create': {
      const name = document.getElementById('launch-name').value.trim();
      if (!name) return toast('Donnez un nom au groupe');
      el.disabled = true;
      ui.launch = false;
      await store.createGroup(name);
      leaveLaunch();
      return toast(`Groupe « ${name} » créé`);
    }
    case 'launch-join': {
      const code = document.getElementById('launch-code').value.trim();
      if (code.length < 6) return toast('Le code fait 8 caractères');
      el.disabled = true;
      el.textContent = 'Connexion…';
      try {
        ui.launch = false;
        await store.joinGroup(code);
        leaveLaunch();
        return toast(`Bienvenue dans « ${store.getState().group.name} »`);
      } catch (e) {
        ui.launch = true;
        el.disabled = false;
        el.textContent = 'Rejoindre';
        return toast(/inconnu/i.test(e.message) ? 'Code inconnu, vérifiez-le' : `Connexion impossible : ${e.message}`);
      }
    }
    case 'launch-menu':
      closeSheet();
      ui.launch = true;
      render();
      return toTop();
    case 'switch-group':
      closeSheet();
      ui.chartSel = null;
      store.switchGroup(id);
      return go('#/');
    case 'add-join': {
      const code = document.getElementById('add-code').value.trim();
      if (code.length < 6) return toast('Le code fait 8 caractères');
      el.disabled = true;
      try {
        await store.joinGroup(code);
        closeSheet();
        ui.chartSel = null;
        go('#/');
        return toast(`Bienvenue dans « ${store.getState().group.name} »`);
      } catch (e) {
        el.disabled = false;
        return toast(/inconnu/i.test(e.message) ? 'Code inconnu, vérifiez-le' : `Connexion impossible : ${e.message}`);
      }
    }
    case 'add-create': {
      const name = document.getElementById('add-name').value.trim();
      if (!name) return toast('Donnez un nom au groupe');
      el.disabled = true;
      await store.createGroup(name);
      closeSheet();
      ui.chartSel = null;
      go('#/');
      return toast(`Groupe « ${name} » créé`);
    }
    case 'cmp-from':
      ui.cmp.what = 'players'; ui.cmp.scope = 'group'; ui.cmp.sel = { players: [{ id, slot: 0 }], duos: [] };
      return go('#/compare');
    case 'cmp-duo':
      ui.cmp.what = 'duos'; ui.cmp.scope = el.dataset.all ? 'all' : 'group'; ui.cmp.sel = { players: [], duos: [{ id, slot: 0 }] };
      return go('#/compare');
    case 'cmp-duos': ui.cmp.what = 'duos'; return go('#/compare');
    case 'cmp-what': ui.cmp.what = el.dataset.v; return render();
    case 'cmp-more': ui.cmp.more = true; return render();
    case 'cmp-scope': setCompareScope(el.dataset.v); return render();
    case 'cmp-none': ui.cmp.sel[cmpWhat()] = []; return render();
    case 'cmp-all': {   // tous ceux qui ont joué à ce jeu (les plus assidus d'abord s'il y en a trop)
      const src = compareSource(), what = cmpWhat();
      const st = ui.kind === 'tarot' ? src.tstats : src.stats;
      const all = src.players.filter((p) => st.get(p.id).handsDealt > 0)
        .sort((a, b) => st.get(b.id).games - st.get(a.id).games);
      if (all.length > COMPARE_MAX) toast(`Les ${COMPARE_MAX} ${what === 'duos' ? 'duos' : 'joueurs'} qui ont le plus joué`);
      ui.cmp.sel[what] = all.slice(0, COMPARE_MAX).map((p, slot) => ({ id: p.id, slot }));
      ui.cmp.mode[what] = 'any';   // ils n'ont presque jamais joué tous ensemble
      return render();
    }
    case 'cmp-mode': ui.cmp.mode[cmpWhat()] = el.dataset.v; return render();
    case 'cmp-player': {
      const pid = el.dataset.v, sel = ui.cmp.sel[cmpWhat()];
      const at = sel.findIndex((x) => x.id === pid);
      if (at >= 0) sel.splice(at, 1);
      else {
        if (sel.length >= COMPARE_MAX) return toast(`${COMPARE_MAX} au maximum : retirez-en un d'abord`);
        const used = new Set(sel.map((x) => x.slot));
        sel.push({ id: pid, slot: COMPARE_COLORS.findIndex((_, k) => !used.has(k)) });
      }
      return render();
    }
    case 'chart-stat': ui.chartStat = el.dataset.v; return render();
    case 'chart-player': {
      const pid = el.dataset.v;
      const at = ui.chartSel.findIndex((x) => x.id === pid);
      if (at >= 0) ui.chartSel.splice(at, 1);
      else {
        if (ui.chartSel.length >= 8) return toast('8 joueurs au maximum sur un graphique');
        const used = new Set(ui.chartSel.map((x) => x.slot));
        const slot = [0, 1, 2, 3, 4, 5, 6, 7].find((k) => !used.has(k));
        ui.chartSel.push({ id: pid, slot });
      }
      return render();
    }

    // ----- donnes
    case 'new-hand': {
      const g = store.get(id);
      if (g.type === 'tarot') return openSheet('thand', tarotDraftFrom(null), { game: g });
      return openSheet('hand', handDraftFrom(null), { game: g });
    }
    case 'edit-hand': {
      const h = store.get(id);
      const g = store.get(h.gameId);
      if (h.passed) {
        if (await ask({ title: 'Supprimer cette donne passée ?', ok: 'Supprimer', danger: true })) { store.remove(id); afterHandChange(g.id, 'Donne supprimée'); }
        return;
      }
      if (g.type === 'tarot') return openSheet('thand', tarotDraftFrom(h), { game: g });
      return openSheet('hand', handDraftFrom(h), { game: g });
    }
    case 'pass-hand': return savePassedHand();
    case 'save-hand': return sh.kind === 'thand' ? saveTarotHand() : saveHand();
    case 'delete-hand': {
      if (!(await ask({ title: 'Supprimer cette donne ?', ok: 'Supprimer', danger: true }))) return;
      const gid = sh.game.id;
      store.remove(sh.draft.id);
      closeSheet();
      return afterHandChange(gid, 'Donne supprimée');
    }
    case 'undo-hand': {
      const h = store.get(id);
      if (!h) return;
      store.remove(id);
      document.getElementById('toast').innerHTML = '';
      return afterHandChange(h.gameId, 'Donne annulée');
    }
    case 'close-win': overlayRoot.innerHTML = ''; return;

    // ----- joueurs
    case 'add-player': return openSheet('player', { name: '', photo: null });
    case 'edit-player': {
      const p = store.get(id);
      return openSheet('player', { id, name: p.name, photo: p.photo || null });
    }
    case 'photo-remove': sh.draft.photo = null; return renderSheet();
    case 'save-player': {
      const dr = sh.draft;
      const name = (dr.name || '').trim().slice(0, 30);
      if (!name) return;
      const exists = D().players.some((p) => p.id !== dr.id && p.name.toLowerCase() === name.toLowerCase());
      if (exists) return toast('Un joueur porte déjà ce nom');
      if (dr.id) {
        store.patch(dr.id, { name, photo: dr.photo || null });
        propagatePhoto(dr.id);
      } else store.put('player', { name, photo: dr.photo || null, createdAt: Date.now() });
      closeSheet();
      return toast(dr.id ? 'Profil mis à jour' : `${name} a rejoint le groupe`);
    }
    case 'delete-player': {
      const pid = id || sh?.draft?.id;
      const p = pid && store.get(pid);
      if (!p) return;
      const mine = playerGamesHere(pid);
      const real = mine.filter((x) => x.hands > 0);
      const what = (x) => `${x.tarot ? 'tarot' : 'contrée'} du ${date(x.game.startedAt)}${x.game.title ? ` « ${x.game.title} »` : ''}, ${x.hands} donne${x.hands > 1 ? 's' : ''}${(x.tarot ? !x.game.finishedAt : x.game.winner == null) ? ', pas terminée' : ''}`;
      if (real.length) {
        // Il a joué ici : on explique quelle partie bloque, et on propose de l'ouvrir
        const open = await ask({
          title: `Impossible de supprimer ${p.name}`,
          message: `${p.name} figure dans ${real.length > 1 ? `${real.length} parties` : 'une partie'} de ce groupe : ${real.map(what).join(' ; ')}. `
            + `Les scores et les statistiques en dépendent. Si ${real.length > 1 ? 'ces parties sont' : 'cette partie est'} en trop, supprimez-l${real.length > 1 ? 'es' : 'a'} d'abord (« Supprimer la partie », en bas de son écran), puis revenez ici.`,
          ok: real.length > 1 ? 'Voir la plus récente' : 'Voir la partie',
        });
        if (open) { closeSheet(); go(`#/game/${real[0].game.id}`); }
        return;
      }
      const elsewhere = linkedProfiles(p.personId).length > 1;
      if (!(await ask({
        title: `Supprimer ${p.name} ?`,
        message: `${p.name} n'a joué aucune donne dans ce groupe.`
          + (mine.length ? ` ${mine.length > 1 ? `Les ${mine.length} parties vides` : 'La partie vide'} (sans aucune donne) où il figure ${mine.length > 1 ? 'seront supprimées' : 'sera supprimée'} avec lui.` : ' Rien d\'autre ne change.')
          + (elsewhere ? ' Ses profils dans vos autres groupes sont conservés.' : ''),
        ok: 'Supprimer', danger: true,
      }))) return;
      for (const x of mine) store.remove(x.game.id);
      store.remove(pid);
      closeSheet();
      go('#/players');
      return toast(`${p.name} a été supprimé du groupe`);
    }
    default:
      return handleTarot(act, el, id);
  }
}

/** Garde la saisie cohérente quand on change de preneur ou d'annonce. */
function fixHandDraft(dr, teams) {
  const att = teamOf(teams, dr.taker);
  if (dr.coincheBy && teamOf(teams, dr.coincheBy) === att) dr.coincheBy = null;
  if (!dr.coincheBy) dr.surcoincheBy = null;
  if (dr.surcoincheBy && teamOf(teams, dr.surcoincheBy) !== att) dr.surcoincheBy = null;
  if (dr.suit === 'SA') dr.beloteBy = null;
}

document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.id === 'join-code') { ui.joinCode = el.value; return; }
  if (el.dataset.themeFree) {   // aperçu en direct pendant qu'on choisit (sans redessiner la page)
    themeLive = { k: el.dataset.themeFree, v: el.value, el };
    if (!themeLiveRaf) themeLiveRaf = requestAnimationFrame(() => {   // au plus une mise à jour par image
      themeLiveRaf = 0;
      const { k, v, el: inp } = themeLive;
      const t = loadTheme(); t[k] = v; applyTheme(t);
      inp.closest('.sw-free')?.style.setProperty('--c', v);
      inp.closest('.th-row')?.querySelector('.th-cur')?.setAttribute('style', `--c:${v};color:${inkOn(v)}`);
    });
    return;
  }
  if (!ui.sheet || !el.dataset.draft) return;
  const k = el.dataset.draft;
  const dr = ui.sheet.draft;
  if (el.type === 'checkbox') return; // géré par 'change'
  if (k === 'points') {
    if (ui.sheet.kind === 'thand') {
      el.value = el.value.replace(/[^\d.,]/g, '').replace('.', ',').slice(0, 4);
      dr.points = el.value;
      return updateTarotFooter();
    }
    el.value = el.value.replace(/\D/g, '').slice(0, 3);
    dr.points = el.value;
    return updateHandFooter();
  }
  if (k === 'nHands') {
    const n = parseInt(el.value.replace(/\D/g, ''), 10);
    dr.nHands = n || null;
    sheetRoot.querySelectorAll('[data-k="nHands"]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === dr.nHands)));
    const btn = sheetRoot.querySelector('[data-act="tstart"]');
    if (btn) btn.disabled = !!tarotStartProblem(dr);
    return;
  }
  if (k === 'target') {
    const n = parseInt(el.value.replace(/\D/g, ''), 10);
    if (ui.sheet.kind === 'target') {   // feuille « Objectif » d'une partie en cours
      if (!el.value.trim()) return;      // champ vidé : on garde le choix des boutons
      dr.target = n || null;
      const { game: g, totals } = ui.sheet;
      document.getElementById('target-preview').innerHTML = targetPreview(g, totals, dr.target);
      const ok = sheetRoot.querySelector('[data-act="target-save"]');
      if (ok) ok.disabled = !(dr.target >= 100 && dr.target !== g.rules.target);
      sheetRoot.querySelectorAll('[data-k="target"]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === dr.target)));
      return;
    }
    if (n) dr.target = n;
    const btn = sheetRoot.querySelector('[data-act="start-game"]');
    if (btn) btn.disabled = !(dr.slots.every(Boolean) && dr.target >= 100);
    sheetRoot.querySelectorAll('[data-k="target"]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === dr.target)));
    return;
  }
  if (k === 'title') { dr.title = el.value; return; }
  if (k === 'name') {
    dr.name = el.value;
    const btn = document.getElementById('save-player');
    if (btn) btn.disabled = !el.value.trim();
  }
});

document.addEventListener('change', async (ev) => {
  const el = ev.target;
  if (el.dataset.rank) {   // classement : statistique ou minimum de parties
    saveRankPref(el.dataset.rank, el.dataset.rank === 'min' ? Number(el.value) : el.value);
    return render();
  }
  if (el.dataset.themeFree) {   // couleur libre validée : on enregistre sans redessiner (le sélecteur reste stable)
    setThemePart(el.dataset.themeFree, el.value);
    const row = el.closest('.th-row');
    row?.querySelectorAll('.sw[data-act]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    row?.querySelector('.sw-free')?.setAttribute('aria-pressed', 'true');
    return;
  }
  if (el.dataset.gchart !== undefined) {
    if (store.get(route().id)?.type === 'tarot') ui.gstatT = el.value; else ui.gstatC = el.value;
    return render();
  }
  if (el.dataset.pchart !== undefined) {
    if (ui.kind === 'tarot') ui.pchartT = el.value; else ui.pchartC = el.value;
    return render();
  }
  if (el.dataset.chartStat !== undefined) {
    if (ui.kind === 'tarot') ui.tchartStat = el.value; else ui.chartStat = el.value;
    return render();
  }
  if (el.dataset.trule) {
    const k = el.dataset.trule;
    const v = el.type === 'checkbox' ? el.checked : el.value === 'hands' || el.value === 'free' ? el.value : Number(el.value);
    const g = store.getState().group;
    const cur = store.get(g.id) || {};
    store.put('settings', { ...cur, id: undefined, tarot: { ...(cur.tarot || {}), [k]: v } }, g.id);
    return toast('Règle enregistrée');
  }
  // Règles du groupe
  if (el.dataset.rule) {
    const k = el.dataset.rule;
    const v = el.type === 'checkbox' ? el.checked : k === 'scoring' ? el.value : Number(el.value);
    const g = store.getState().group;
    const cur = store.get(g.id) || {};
    store.put('settings', { ...cur, id: undefined, rules: { ...(cur.rules || {}), [k]: v } }, g.id);
    if (k === 'scoring') render();   // les réglages et formules affichés dépendent du mode
    return toast('Règle enregistrée');
  }
  // Photo de profil
  if (el.matches('input[type=file][data-photo]') && el.files?.[0] && ui.sheet) {
    try {
      ui.sheet.draft.photo = await fileToAvatar(el.files[0]);
      renderSheet();
    } catch (e) {
      toast(e.message);
    }
    return;
  }
  // Cases à cocher des feuilles
  if (ui.sheet && el.dataset.draft && el.type === 'checkbox') {
    ui.sheet.draft[el.dataset.draft] = el.checked;
    renderSheet();
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && ui.sheet) closeSheet();
  if (ev.key === 'Enter' && ev.target.id === 'join-code') handle('join-group', document.querySelector('[data-act="join-group"]'));
});

// ============================================================ EXPORTS
function exportStats() {
  const d = D();
  const header = ['Joueur', 'Parties', 'Victoires', '% victoires', '% défaites', 'Donnes jouées', '% prises sur les donnes', 'Prises', 'Prises réussies', '% réussite', '% chute',
    'Prises solo', 'Prises solo réussies', 'Prises partagées', 'Prises partagées réussies',
    'Points faits moyens / contrat réussi', 'Avance sur l\'annonce (réussis)', 'Points manquants (chutés)', 'Annonce moyenne', 'Annonce moyenne (réussis)', 'Capots', 'Générales', 'Contres', 'Contres réussis', 'Surcontres', 'Surcontres réussis',
    'Belotes', '% chutes infligées en défense', 'Meilleur partenaire', 'Adversaire redouté'];
  const rows = d.players.map((p) => {
    const s = d.stats.get(p.id);
    return [p.name, s.games, s.wins, s.winPct, s.lossPct, s.handsDealt, s.takeRate, s.takes, s.takesMade, s.takeMadePct, s.takeFailPct,
      s.soloTakes, s.soloMade, s.sharedTakes, s.sharedMade,
      s.avgPointsMade, s.avgMargin, s.avgMiss, s.avgBid, s.avgBidMade, s.capots, s.generales, s.coinches, s.coinchesWon, s.surcoinches, s.surcoinchesWon,
      s.belotes, s.defensePct, s.bestPartner ? P(s.bestPartner.id).name : '', s.nemesis ? P(s.nemesis.id).name : ''];
  });
  download('fous-contree-stats.csv', toCsv(header, rows));
}

function exportHands() {
  const d = D();
  const header = ['Partie', 'Titre', 'Date', 'Donne', 'Équipe 1', 'Équipe 2', 'Couleur équipe 1', 'Couleur équipe 2', 'Preneur', 'Prise partagée', 'Annonce', 'Couleur', 'Contre', 'Surcontre',
    'Points attaque', 'Capot', 'Belote', 'Résultat', 'Points équipe 1', 'Points équipe 2', 'Total équipe 1', 'Total équipe 2'];
  const rows = [];
  [...d.evaluated].reverse().forEach((e, gi) => {
    e.rows.forEach((r, i) => {
      const h = r.hand;
      rows.push([gi + 1, gameTitle(e.game), dateTime(e.game.startedAt), i + 1,
        e.game.teams[0].map((x) => P(x).name).join(' & '), e.game.teams[1].map((x) => P(x).name).join(' & '),
        teamName(e.game, 0), teamName(e.game, 1),
        h.passed ? '' : P(h.taker).name, h.shared ? 'oui' : '', h.passed ? 'passe' : bidLabel(h.bid), h.passed ? '' : SUITS[h.suit]?.label,
        h.coincheBy ? P(h.coincheBy).name : '', h.surcoincheBy ? P(h.surcoincheBy).name : '',
        h.attackPoints, h.capot ? 'oui' : '', h.beloteBy ? P(h.beloteBy).name : '',
        h.passed ? '' : r.made ? 'réussi' : 'chuté', r.scores[0], r.scores[1], r.totals[0], r.totals[1]]);
    });
  });
  download('fous-contree-donnes.csv', toCsv(header, rows));
}

function exportTarotStats() {
  const d = D();
  const header = ['Joueur', 'Parties', 'Victoires', '% victoires', 'Podiums', '% podiums', 'Place moyenne', 'Score final moyen',
    'Donnes jouées', '% prises sur les donnes', 'Prises', 'Prises réussies', '% réussite', ...CONTRACT_KEYS.flatMap((c) => [`${CONTRACTS[c].label} tentées`, `${CONTRACTS[c].label} réussies`]),
    'Gain moyen / prise réussie', 'Bouts moyens', 'Appelé', 'Réussites comme appelé', 'Appelé lui-même',
    '% chutes en défense', 'Petits au bout réussis', 'Petits pris', 'Poignées', 'Chelems', 'Misères', 'Meilleur partenaire (à 5)'];
  const rows = d.players.map((p) => {
    const s = d.tstats.get(p.id);
    return [p.name, s.games, s.wins, s.winPct, s.podiums, s.podiumPct, s.avgRank, s.avgFinal,
      s.handsDealt, s.takeRate, s.takes, s.takesMade, s.takePct, ...CONTRACT_KEYS.flatMap((c) => [s.byContract[c]?.takes ?? 0, s.byContract[c]?.made ?? 0]),
      s.avgGainMade, s.avgBouts, s.called, s.calledMade, s.selfCalls,
      s.defensePct, s.pabMade, s.pabLost, s.poignees, s.chelems, s.miseres, s.bestPartner ? P(s.bestPartner.id).name : ''];
  });
  download('fous-tarot-stats.csv', toCsv(header, rows));
}

function exportTarotHands() {
  const d = D();
  const header = ['Partie', 'Titre', 'Date', 'Donne', 'Joueurs', 'Preneur', 'Contrat', 'Appelé', 'Bouts', 'Points attaque', 'Résultat',
    'Petit au bout', 'Poignées', 'Chelem', 'Misères', 'Points (par joueur)', 'Totaux'];
  const rows = [];
  [...d.tevaluated].reverse().forEach((e, gi) => {
    e.rows.forEach((r, i) => {
      const h = r.hand;
      const names = (o) => e.game.players.map((pid) => `${P(pid).name} ${o[pid]}`).join(' | ');
      rows.push([gi + 1, gameTitle(e.game), dateTime(e.game.startedAt), i + 1, e.game.players.map((x) => P(x).name).join(', '),
        h.passed ? '' : P(h.taker).name, h.passed ? 'passe' : CONTRACTS[h.contract]?.label, r.partner ? P(r.partner).name : '',
        h.bouts, h.attackPoints, h.passed ? '' : r.made ? 'réussi' : 'chuté',
        h.pabBy ? `${P(h.pabBy).name}${h.pabLost ? ' (pris)' : ''}` : '',
        (h.poignees || []).map((x) => `${P(x.by).name} ${x.type}`).join(', '),
        h.chelem && h.chelem !== 'none' ? CHELEMS[h.chelem].label : '',
        (h.miseres || []).map((m) => P(m).name).join(', '), names(r.deltas), names(r.totals)]);
    });
  });
  download('fous-tarot-donnes.csv', toCsv(header, rows));
}

// ============================================================ MISES À JOUR
/**
 * Vide la mémoire de l'app (fichiers en cache + service worker) puis recharge :
 * le téléphone télécharge alors la dernière version mise en ligne.
 * Les données (parties, joueurs) ne sont pas touchées.
 */
async function forceUpdate() {
  if (store.getState().dirty.length) await store.sync(true);
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
    await Promise.all(regs.map((r) => r.unregister()));
    const keys = (await caches?.keys?.()) || [];
    await Promise.all(keys.map((k) => caches.delete(k)));
  } catch (e) { console.warn(e); }
  location.reload();
}

/** Compare la version installée avec celle en ligne (numéro dans sw.js). */
async function checkServerVersion() {
  if (EMBED || (location.protocol !== 'https:' && location.hostname !== 'localhost')) return;
  try {
    const txt = await (await fetch(`sw.js?check=${Date.now()}`, { cache: 'no-store' })).text();
    const m = txt.match(/fdc-v(\d+)/);
    if (!m) return;
    ui.serverBuild = Number(m[1]);
    if (ui.serverBuild > APP_BUILD) showUpdateBanner();
  } catch { /* hors ligne */ }
}

function showUpdateBanner() {
  if (document.getElementById('upd')) return;
  const el = document.createElement('div');
  el.id = 'upd';
  el.className = 'upd-banner';
  el.innerHTML = `<span>Une nouvelle version de l'app est en ligne.</span><button data-act="force-update">Mettre à jour</button>`;
  document.body.appendChild(el);
}

// ============================================================ DÉMARRAGE
async function handleJoinLink() {
  const code = location.hash.slice('#join='.length).toUpperCase();
  history.replaceState(null, '', location.pathname);
  const known = store.listGroups().find((g) => g.code === code);
  if (known) { store.switchGroup(known.id); go('#/'); return; }
  if (store.getState().group) {
    // Déjà dans un groupe : on ajoute celui-ci à la liste
    if (!(await ask({ title: `Rejoindre le groupe ${code} ?`, message: 'Il s\'ajoutera à vos groupes ; vous pourrez passer de l\'un à l\'autre.', ok: 'Rejoindre' }))) { render(); return; }
    try {
      await store.joinGroup(code);
      go('#/');
      toast(`Bienvenue dans « ${store.getState().group.name} »`);
    } catch (e) {
      toast(/inconnu/i.test(e.message) ? 'Code inconnu, vérifiez-le' : `Connexion impossible : ${e.message}`);
      render();
    }
    return;
  }
  ui.joinCode = code;
  render();
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  ui.installPrompt = e;
  if (route().name === 'settings') render();
});

store.subscribe((_, dataChanged) => {
  if (dataChanged === false) {
    // Simple changement d'état de synchro : on ne met à jour que le badge
    const badge = document.querySelector('.topbar .sync');
    if (badge) badge.outerHTML = syncBadge();
    return;
  }
  version++;
  // Ne pas reconstruire la page pendant une saisie dans un champ du formulaire d'accueil
  if ((!store.getState().group || ui.launch) && document.activeElement?.tagName === 'INPUT') return;
  render();
});

store.load();
if (EMBED && !store.getState().group) store.addGroups(buildDemoGroups(store.uuid));
// Lancement de l'app (pas un simple retour après verrouillage) : logo, puis menu des groupes
// (sauf si on arrive par un lien direct vers une partie ou un joueur).
const coldStart = isColdStart();
ui.launch = coldStart && !!store.getState().group && ['home', 'start'].includes(route().name)
  && !(location.hash || '').startsWith('#join=');
if (coldStart) showSplash();
if (!EMBED && location.hash.startsWith('#join=')) handleJoinLink();
else render();
store.startPolling();
store.sync(true);
checkServerVersion();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkServerVersion(); });

if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.CONTREE_NO_SW) {
  // updateViaCache 'none' : le téléphone vérifie toujours si sw.js a changé
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then((reg) => reg.update())
    .catch(() => {});
  // Quand une nouvelle version prend le relais, on recharge une fois pour l'afficher
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded || !navigator.serviceWorker.controller) return;
    reloaded = true;
    location.reload();
  });
}
