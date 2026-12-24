// Le bon moment, ville par ville : à quel prix acheter devient-il intéressant ? Pur : testé sans navigateur.
import { fraisAcquisition, prixMax } from './finance.js';
import { facteurActuel, indiceLocal, DECOTE, comparerLocation, departement, financer, hypotheses, loyerM2, simulerLocation, tauxReference } from './analyse.js';

export const SUIVIES = ['21231', '69123'];
export const USAGES = [
  { cle: 'vivre-app', nom: 'Appartement pour y vivre', type: 'app', but: 'habiter', surface: 60 },
  { cle: 'vivre-mai', nom: 'Maison pour y vivre', type: 'mai', but: 'habiter', surface: 90 },
  { cle: 'louer-app', nom: 'Appartement à mettre en location', type: 'app', but: 'louer', surface: 45, pieces: 2 },
  { cle: 'garage', nom: 'Garage ou parking', type: 'gar', but: 'louer', surface: 1 },
];
/** Années au bout desquelles acheter doit battre la location : au-delà, on n'est pas sûr de rester. */
export const HORIZON = 8;
export const GARAGE = { cible: 6, charges: 100, vacance: 5 };

export const AVIS = {
  oui: { titre: "C'est le moment", texte: 'Au prix courant, acheter est déjà gagnant.' },
  nego: { titre: 'Oui, en négociant', texte: 'Il manque moins de 10 % : une bonne négociation suffit.' },
  affaire: { titre: 'Seulement une bonne affaire', texte: 'Il faut un prix de 10 à 25 % sous le marché : bien à rafraîchir, vente pressée, succession.' },
  non: { titre: 'Pas maintenant', texte: 'Le prix courant est trop haut de plus de 25 %. Louez, épargnez, surveillez.' },
};
export const avisDe = (baisse) => baisse <= 0 ? 'oui' : baisse <= 10 ? 'nego' : baisse <= 25 ? 'affaire' : 'non';
/**
 * Prix médian au m². Sous 30 m², un appartement se vend plus cher au m² : on applique l'écart mesuré dans la ville, 15 % à défaut.
 * Au-dessus, on garde la médiane de la ville : les grands logements bon marché sont souvent dans les secteurs où le loyer est bas aussi.
 */
export const prixMedian = (c, type, surface) => type === 'app' ? (c.pa && surface > 0 && surface < 30 ? Math.round(c.pa * Math.max(100, c.pt ?? 115) / 100) : c.pa) : type === 'mai' ? c.pm : c.pg;

const bascule = (prix, o, H, regles) => comparerLocation(prix, prix, H, financer(prix, o, H, regles)).bascule;

/** Prix maximal pour qu'acheter soit intéressant. `fin.apport` vide : 10 % du prix testé. */
export function seuil(commune, o, fin, { regles, meta }, horizon = HORIZON) {
  const H = (p) => hypotheses({ ...o, prix: p, projet: o.but }, fin, commune, meta), q = { ...o, code: commune.code, projet: o.but };
  if (!H(1).loyer) return null;
  return prixMax((p) => gagne(p, q, H(p), regles, horizon), 3e6);
}
/** À ce prix, l'achat tient-il ses promesses ? */
export function gagne(p, q, H, regles, horizon) {
  if (q.projet === 'louer') return simulerLocation(p, q, H, regles).some((x) => x.valide && x.tresorerieAn1 >= 0 && x.tresorerieMois >= 0);
  const b = bascule(p, q, H, regles); return b != null && b <= horizon;
}

/** Ce qui déclenche l'achat au prix courant : un taux, ou une baisse de prix, ou un peu des deux. */
export function declencheur(commune, usage, prix, fin, { regles, meta }, horizon = HORIZON) {
  const o = { ...usage, code: commune.code, projet: usage.but }, actuel = fin.taux ?? tauxReference(meta).taux;
  const taux = (p) => {
    const ok = (t) => gagne(p, o, hypotheses({ ...o, prix: p }, { ...fin, taux: t }, commune, meta), regles, horizon);
    if (ok(actuel)) return actuel;
    if (!ok(0.5)) return null;
    let a = 0.5, b = actuel; while (b - a > 0.01) { const m = (a + b) / 2; if (ok(m)) a = m; else b = m; }
    return Math.floor(a * 20) / 20;
  };
  return { actuel, seul: taux(prix), avec: [5, 10, 15].map((r) => [r, taux(prix * (1 - r / 100))]).find(([, t]) => t != null && actuel - t <= 1) ?? null };
}

const coutGarage = (prix, dep, regles) => prix + fraisAcquisition(prix, dep, {}, regles).total;
/** Revenu annuel d'un garage après charges et taxe foncière (un mois de loyer à défaut), avant impôt. */
const netGarage = (g) => g.loyer * 12 * (1 - (g.vacance ?? GARAGE.vacance) / 100) - (g.charges ?? GARAGE.charges) - (g.taxe ?? g.loyer);

/** Loyer mensuel qu'un garage doit rapporter pour atteindre le rendement visé. */
export function loyerGarage(prix, dep, regles, cible = GARAGE.cible) {
  return (coutGarage(prix, dep, regles) * cible / 100 + GARAGE.charges) / (12 * (1 - GARAGE.vacance / 100) - 1);
}
export function analyserGarage(g, dep, regles, tmi = 30) {
  const cible = g.cible ?? GARAGE.cible, cout = coutGarage(g.prix, dep, regles), net = netGarage(g), impot = g.loyer * 12 * (1 - (g.vacance ?? GARAGE.vacance) / 100) * (1 - regles.fiscalite.microFoncier.abattement / 100) * (tmi + regles.fiscalite.psFoncier) / 100;
  return { cout, frais: cout - g.prix, net, impot, rendement: 100 * net / cout, apresImpot: 100 * (net - impot) / cout, cible, plafond: net > 0 ? prixMax((p) => 100 * net / coutGarage(p, dep, regles) >= cible, 5e5) : 0 };
}

/** La réponse pour une ville et un usage. */
export function occasion(commune, usage, fin, ctx, { loyerGar, horizon } = {}) {
  const pm2 = prixMedian(commune, usage.type, usage.surface), dep = departement(commune.code);
  if (!pm2) return null;
  if (usage.type === 'gar') {
    const r = { pm2, prix: pm2, loyerCible: loyerGarage(pm2, dep, ctx.regles) };
    if (loyerGar > 0) { r.seuil = analyserGarage({ prix: pm2, loyer: loyerGar }, dep, ctx.regles).plafond; r.baisse = 100 * (1 - r.seuil / pm2); r.avis = avisDe(r.baisse); }
    return r;
  }
  const s = seuil(commune, usage, fin, ctx, horizon);
  if (s == null) return null;
  const prix = pm2 * usage.surface, H = hypotheses({ ...usage, prix, projet: usage.but }, fin, commune, ctx.meta), baisse = 100 * (1 - s / prix);
  return { pm2, prix, seuil: s, seuilM2: s / usage.surface, baisse, avis: avisDe(baisse), loyer: H.loyer, mens: financer(prix, { ...usage, code: commune.code }, H, ctx.regles).pret.total, H };
}

/**
 * Baromètre d'une ville : où en est l'achat aujourd'hui, et où il en était un an plus tôt avec la même méthode.
 * `position` va de 0 à 100. Chaque avis occupe un quart : 25 % d'écart à 25, 10 % à 50, aucun écart à 75.
 */
export const position = (baisse) => {
  const p = [[50, 0], [25, 25], [10, 50], [0, 75], [-20, 100]];
  if (baisse >= 50) return 0; if (baisse <= -20) return 100;
  const i = p.findIndex(([b]) => baisse >= b), [a, x] = p[i - 1], [b, y] = p[i];
  return x + (y - x) * (a - baisse) / (a - b);
};
export function barometre(commune, usage, fin, ctx, horizon = HORIZON) {
  const o = occasion(commune, usage, fin, ctx, { horizon });
  if (!o) return null;
  const { meta } = ctx, e1 = commune[usage.type === 'app' ? 'e1a' : 'e1m'], taux = meta.taux?.at(-13)?.[1], irl = meta.irl, r = { ...o, position: position(o.baisse), avant: null };
  if (e1 == null || taux == null) return r;
  const indice = indiceLocal(meta, departement(commune.code), usage.type), pm2 = o.pm2 / facteurActuel(indice, meta.dvfFin) / (1 + e1 / 100) * facteurActuel(indice, meta.dvfFin, 4);
  const loyer = o.loyer * (irl?.length > 4 ? irl.at(-5)[1] / irl.at(-1)[1] : 1), s = seuil(commune, { ...usage, loyer }, { ...fin, taux }, ctx, horizon);
  if (s == null) return r;
  const baisse = 100 * (1 - s / (pm2 * usage.surface));
  r.avant = { pm2, taux, seuilM2: s / usage.surface, baisse, position: position(baisse) };
  r.sens = o.baisse <= baisse - 2 ? 1 : o.baisse >= baisse + 2 ? -1 : 0;
  return r;
}

/** Prix à viser pour un projet : la plus basse de trois limites, budget, achat gagnant, décote exigée. */
export function viser(e, commune, projet, fin, ctx, horizon) {
  const decote = fin.decote ?? DECOTE, s = seuil(commune, projet, fin, ctx, horizon);
  const l = [e.cible != null && ['budget', e.prixMax], s != null && ['gagnant', s], ['decote', e.prix * (1 - decote / 100)]].filter(Boolean), min = l.reduce((a, b) => b[1] < a[1] ? b : a);
  return { prix: min[1], raison: min[0], decote, seuil: s, baisse: 100 * (1 - min[1] / e.prix), avis: s == null ? null : avisDe(100 * (1 - s / e.prix)) };
}

/** Trimestre par trimestre : prix constaté et prix où acheter devenait intéressant, au taux et au loyer de l'époque. */
export function evolution(commune, usage, serie, fin, ctx, horizon) {
  const irl = new Map(ctx.meta.irl ?? []), dernier = ctx.meta.irl?.at(-1)?.[1], base = loyerM2(commune, usage.type, usage.pieces, usage.surface);
  if (!serie?.length || !base) return null;
  const taux = new Map();
  for (const [m, t] of ctx.meta.taux) { const q = `${m.slice(0, 4)}-T${Math.ceil(+m.slice(5) / 3)}`; (taux.get(q) ?? taux.set(q, []).get(q)).push(t); }
  const l = [];
  for (const [q, pm2] of serie) {
    const t = taux.get(q); if (!t) continue;
    const loyer = base * 0.9 * usage.surface * (dernier && irl.has(q) ? irl.get(q) / dernier : 1);
    const s = seuil(commune, { ...usage, loyer }, { ...fin, taux: t.reduce((a, b) => a + b, 0) / t.length }, ctx, horizon);
    l.push([q, pm2, Math.round(s / usage.surface)]);
  }
  return l;
}

/** Direction du crédit : taux quotidien des États de la zone euro, sur environ trois mois. */
export function tendanceTaux(jour) {
  if (!jour || jour.length < 70) return null;
  const a = jour.at(-1), b = jour.at(-64), d = a[1] - b[1];
  return { date: a[0], taux: a[1], d, sens: d >= 0.15 ? -1 : d <= -0.15 ? 1 : 0 };
}
export function tendanceCredit(taux) {
  const a = taux.at(-1), d = a[1] - taux.at(-7)[1];
  return { date: a[0], taux: a[1], d, sens: d >= 0.1 ? -1 : d <= -0.1 ? 1 : 0 };
}
