// Votre projet face au marché : passe-t-il, et sinon qu'est-ce qui le fait passer ? Pur : testé sans navigateur.
import { prixMax } from './finance.js';
import { departement, facteurActuel, financer, hypotheses, indiceLocal, simulerLocation } from './analyse.js';
import { prixMedian } from './local.js';
import { distanceKm } from './estimation.js';

export const VILLES = new Set(['75056', '69123', '13055']);   // découpées en arrondissements

/** Paris, Lyon et Marseille : les loyers sont publiés par arrondissement, on en tire la moyenne pondérée par la population. */
export function completerVilles(communes, meta) {
  for (const [ville, debut] of [['75056', '751'], ['69123', '6938'], ['13055', '132']]) {
    const c = communes.find((x) => x.code === ville), arr = communes.filter((x) => x.code.startsWith(debut) && x.pop > 0);
    if (!c || !arr.length) continue;
    for (const k of ['la', 'lp', 'lg', 'lm']) { const l = arr.filter((x) => x[k] > 0), p = l.reduce((t, x) => t + x.pop, 0); if (c[k] == null && p) c[k] = l.reduce((t, x) => t + x[k] * x.pop, 0) / p; }
  }
  // Les ventes sont publiées avec des mois de retard : l'indice officiel ramène chaque prix médian à aujourd'hui.
  if (meta) for (const c of communes) for (const [k, type] of [['pa', 'app'], ['pm', 'mai']]) if (c[k]) c[k] = Math.round(c[k] * facteurActuel(indiceLocal(meta, departement(c.code), type), meta.dvfFin));
  return communes;
}

const ventes = (c, type) => type === 'app' ? c.na : c.nm;

/** Coût mensuel net : mensualité pour habiter, ou somme à ajouter chaque mois pour louer. */
function cout(prix, o, H, regles) {
  if (o.projet !== 'louer') return financer(prix, o, H, regles).pret.total;
  const r = simulerLocation(prix, o, H, regles).filter((x) => x.valide);
  return r.length ? Math.min(...r.map((x) => -Math.min(x.tresorerieAn1, x.tresorerieMois))) : Infinity;
}

function dichotomie(ok, bas, haut, pas) {              // plus petite valeur qui convient
  if (!ok(haut)) return null;
  let a = bas, b = haut;
  while (b - a > pas) { const m = (a + b) / 2; if (ok(m)) b = m; else a = m; }
  return b;
}

export function evaluer(projet, fin, commune, { regles, meta }) {
  const pm2 = projet.pm2 > 0 ? projet.pm2 : commune && prixMedian(commune, projet.type, projet.surface);
  if (!pm2 || !(projet.surface > 0)) return null;
  const prix = pm2 * projet.surface, o = { ...projet, code: commune.code, prix, projet: projet.but }, H = hypotheses(o, fin, commune, meta), loc = o.projet === 'louer';
  if (loc && !H.loyer) return null;
  // Deux juges : votre confort, et la banque dès que les revenus sont connus. Il faut passer les deux.
  const banque = fin.revenus > 0 ? Math.max(0, (fin.revenus + (loc ? H.loyer * 0.7 : 0)) * regles.credit.effortMax / 100 - H.credits) : null;
  const confort = loc ? fin.effortMax ?? 0 : fin.mensMax > 0 ? fin.mensMax : null, cible = loc ? confort : confort != null && banque != null ? Math.min(confort, banque) : confort ?? banque;
  const actuel = cout(prix, o, H, regles), mens = financer(prix, o, H, regles).pret.total, r = { prix, pm2, H, cout: actuel, mens, cible, banque, loc, o };
  r.frein = banque != null && (loc ? mens > banque : cible === banque && cible !== confort) ? 'banque' : 'confort';
  r.complet = loc || !H.loyer ? null : mens + (H.copro + H.taxeFonciere) / 12;
  if (cible == null) return r;
  const ok = (p, h = {}) => { const k = { ...H, ...h }; return cout(p, o, k, regles) <= cible && (banque == null || financer(p, o, k, regles).pret.total <= banque); };
  r.passe = ok(prix); r.ecart = loc && actuel <= cible ? Math.max(0, mens - (banque ?? mens)) : actuel - cible;
  r.proche = !r.passe && (loc ? r.ecart <= 75 : actuel <= cible * 1.1);
  r.prixMax = prixMax((p) => ok(p), 5e6);
  r.baisse = r.passe ? 0 : 100 * (1 - r.prixMax / prix);
  r.surfaceMax = loc ? null : Math.floor(r.prixMax / pm2);   // en location, le loyer baisse avec la surface : ce n'est pas un levier
  if (r.passe) { let a = H.taux, b = 15; while (b - a > 0.005) { const m = (a + b) / 2; if (ok(prix, { taux: m })) a = m; else b = m; } r.resiste = Math.floor(a * 100) / 100; }
  if (!r.passe) {
    if (ok(prix, { taux: 0 })) { let a = 0, b = H.taux; while (b - a > 0.005) { const m = (a + b) / 2; if (ok(prix, { taux: m })) a = m; else b = m; } r.tauxMax = Math.floor(a * 100) / 100; }
    r.apport = dichotomie((x) => ok(prix, { apport: x }), H.apport, prix * 1.2 + 5000, 100);
    if (r.apport != null) { r.apport = Math.ceil(r.apport / 500) * 500; if (fin.epargne > 0) r.mois = Math.ceil((r.apport - H.apport) / fin.epargne); }
    if (H.annees < regles.credit.dureeMax) r.duree = { annees: regles.credit.dureeMax, cout: cout(prix, o, { ...H, annees: regles.credit.dureeMax }, regles), passe: ok(prix, { annees: regles.credit.dureeMax }) };
    // Scénario mixte : une négociation réaliste, puis le taux qu'il faudrait.
    if (ok(prix * 0.92, { taux: 0 })) { let a = 0, b = H.taux; if (ok(prix * 0.92)) a = b; while (b - a > 0.005) { const m = (a + b) / 2; if (ok(prix * 0.92, { taux: m })) a = m; else b = m; } r.mixte = { prix: prix * 0.92, taux: Math.floor(a * 100) / 100 }; }
  }
  // Une maison hors de portée peut l'être en appartement, à surface égale.
  const autre = projet.type === 'mai' ? 'app' : 'mai';
  if (!r.passe && !loc && projet.type === 'mai' && !projet.pm2 && commune && prixMedian(commune, autre, projet.surface) && !projet.sansAutre) {
    const x = evaluer({ ...projet, type: autre, sansAutre: true }, fin, commune, { regles, meta });
    if (x?.passe) r.autreType = x;
  }
  return r;
}

/** Villes proches où le même projet passe déjà aujourd'hui, de la plus proche à la plus lointaine. */
export function ouCaPasse(projet, fin, commune, communes, ctx, { rayon = 40, combien = 8 } = {}) {
  if (commune?.lat == null) return [];
  return communes.filter((c) => c !== commune && !VILLES.has(c.code) && c.lat != null && c.pop >= 2000 && prixMedian(c, projet.type) && ventes(c, projet.type) >= 15)
    .map((c) => ({ c, km: distanceKm(commune.lat, commune.lon, c.lat, c.lon) })).filter((x) => x.km <= rayon).sort((a, b) => a.km - b.km).slice(0, 250)
    .map((x) => ({ ...x, e: evaluer({ ...projet, pm2: null }, fin, x.c, ctx) })).filter((x) => x.e?.passe).slice(0, combien);
}

/** Mensualité du même projet au fil du temps : prix d'aujourd'hui ramenés au passé par l'indice national. */
export function histoire(e, type, meta, regles) {
  const idx = meta.indices[type], fin = idx[idx.length - 1][1], taux = new Map(meta.taux.map(([m, t]) => [`${m.slice(0, 4)}-T${Math.ceil(+m.slice(5) / 3)}`, t]));
  return idx.filter(([q]) => taux.has(q) && q >= '2000').map(([q, v]) => [q, financer(e.prix * v / fin, e.o, { ...e.H, apport: e.H.apport * v / fin, taux: taux.get(q) }, regles).pret.total]);
}
