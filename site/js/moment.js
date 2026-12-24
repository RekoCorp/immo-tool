// Indicateurs du marché, vus du côté de l'acheteur. Pur : testé sans navigateur.
import { capitalPour } from './finance.js';

const dernier = (s) => s[s.length - 1];
const moyenne = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const parAn = (serie, k = 1) => { const m = new Map(); for (const p of serie) { const a = +p[0].slice(0, 4); (m.get(a) ?? m.set(a, []).get(a)).push(p[k]); } return m; };

/** m² qu'un ménage moyen peut financer sans apport, en consacrant 35 % de son revenu au crédit. */
export function surfaceFinancable(marche, taux) {
  const { revenu, menages, duree } = marche.igedd, prix = parAn(marche.prix.serie), tx = parAn(taux);
  const R = new Map(revenu), M = new Map(menages), Du = new Map(duree), out = [];
  const m2 = (a, t, p) => capitalPour(R.get(a) * 1e9 / (M.get(a) * 1e3) / 12 * 0.35, t, Du.get(a) * 12) / p;
  for (const a of [...R.keys()].sort()) if (tx.get(a)?.length >= 6 && prix.get(a)?.length === 4 && M.has(a) && Du.has(a)) out.push([String(a), m2(a, moyenne(tx.get(a)), moyenne(prix.get(a)))]);
  const a = Math.max(...[...R.keys()].filter((x) => M.has(x) && Du.has(x)));
  return { serie: out, actuel: m2(a, dernier(taux)[1], dernier(marche.prix.serie)[1]), revenuDe: a, moyenne: moyenne(out.map((x) => x[1])) };
}

/** Prix des logements rapporté au revenu par ménage. 1 = moyenne 1965-2000. */
export function prixSurRevenu({ igedd }) {
  const R = new Map(igedd.revenu), M = new Map(igedd.menages);
  const l = igedd.prix.filter(([a]) => R.has(a) && M.has(a)).map(([a, p]) => [a, p / (R.get(a) / M.get(a))]);
  const ref = moyenne(l.filter(([a]) => a <= 2000).map((x) => x[1]));
  return l.map(([a, v]) => [String(a), v / ref]);
}

/** Baisse de prix qui compense une hausse de taux, à mensualité égale. */
export const baisseEquivalente = (taux, hausse, annees = 25) => 100 * (1 - capitalPour(1, taux + hausse, annees * 12) / capitalPour(1, taux, annees * 12));

const borne = (x) => Math.max(0, Math.min(100, x));
const decale = (p, n) => { let a = +p.slice(0, 4), t = +p.slice(6) + n; while (t < 1) { a--; t += 4; } while (t > 4) { a++; t -= 4; } return `${a}-T${t}`; };

export const NIVEAUX = [
  { cle: 'ouvert', min: 65, nom: 'Fenêtre ouverte' }, { cle: 'proche', min: 45, nom: 'On s’en approche' }, { cle: 'patience', min: 0, nom: 'Patience active' },
];
export const niveau = (score) => NIVEAUX.find((n) => score >= n.min);

/**
 * Score d'opportunité de 0 à 100, mois par mois depuis 2000.
 * 60 % pouvoir d'achat (surface finançable, entre le pire et le meilleur niveau connus),
 * 20 % négociation (prix sur un an), 20 % crédit (taux sur six mois).
 */
export function scoreHistorique(meta, marche) {
  const idx = new Map(meta.indices.ensemble), fin = dernier(meta.indices.ensemble)[0], m2 = new Map(marche.prix.serie.map((p) => [p[0], p[1]]));
  const { revenu, menages, duree } = marche.igedd, R = new Map(revenu), M = new Map(menages), Du = new Map(duree), lire = (m, a) => m.get(a) ?? dernier([...m])[1], l = [];
  meta.taux.forEach(([mois, t], i) => {
    const vrai = `${mois.slice(0, 4)}-T${Math.ceil(+mois.slice(5) / 3)}`, q = vrai > fin ? fin : vrai, avant = idx.get(decale(q, -4)), a = +mois.slice(0, 4);
    if (i < 6 || !avant || !idx.has(q)) return;
    l.push({ mois, taux: t, prix1: 100 * (idx.get(q) / avant - 1), dt: t - meta.taux[i - 6][1], surface: capitalPour(lire(R, a) * 1e9 / (lire(M, a) * 1e3) / 12 * 0.35, t, lire(Du, a) * 12) / m2.get(q) });
  });
  const s = l.map((x) => x.surface), bas = Math.min(...s), haut = Math.max(...s);
  for (const x of l) {
    x.achat = borne(100 * (x.surface - bas) / (haut - bas)); x.nego = borne(50 - 10 * x.prix1); x.credit = borne(50 - 100 * x.dt);
    x.score = Math.round(0.6 * x.achat + 0.2 * x.nego + 0.2 * x.credit);
  }
  return l;
}

/** Ce que les prix, inflation déduite, ont fait dans les 5 ans qui ont suivi chaque niveau de score. */
export function epreuve(histo, marche) {
  const reel = new Map(marche.prix.serie.filter((p) => p[0] <= marche.prix.eurosDe).map((p) => [p[0], p[2]])), g = { haut: [], bas: [] };
  for (const x of histo) {
    const q = `${x.mois.slice(0, 4)}-T${Math.ceil(+x.mois.slice(5) / 3)}`, a = reel.get(q), b = reel.get(decale(q, 20));
    if (a && b) (x.score >= 60 ? g.haut : x.score < 40 ? g.bas : []).push(100 * (b / a - 1));
  }
  return { haut: g.haut.length ? moyenne(g.haut) : null, bas: g.bas.length ? moyenne(g.bas) : null };
}

const sens = (v, bon, mauvais) => bon < mauvais ? (v <= bon ? 1 : v >= mauvais ? -1 : 0) : (v >= bon ? 1 : v <= mauvais ? -1 : 0);

export function indicateurs(meta, marche) {
  const idx = meta.indices.ensemble, taux = meta.taux, credit = dernier(taux), etat = dernier(marche.etat), v = marche.ventes;
  const prix1 = 100 * (dernier(idx)[1] / idx[idx.length - 5][1] - 1), dt = credit[1] - taux[taux.length - 7][1], ecart = etat[1] - credit[1];
  const ventes1 = 100 * (dernier(v)[1] / v[v.length - 13][1] - 1), s = surfaceFinancable(marche, taux), ds = 100 * (s.actuel / s.moyenne - 1), pr = dernier(prixSurRevenu(marche));
  return [
    { cle: 'prix', nom: 'Prix sur un an', v: prix1, date: dernier(idx)[0], sens: sens(prix1, -0.5, 2) },
    { cle: 'ventes', nom: 'Nombre de ventes sur un an', v: ventes1, date: dernier(v)[0], sens: sens(ventes1, -3, 5), n: dernier(v)[1] },
    { cle: 'taux', nom: 'Taux des crédits sur six mois', v: dt, date: credit[0], sens: sens(dt, -0.1, 0.1), niveau: credit[1] },
    { cle: 'pression', nom: 'Pression sur les taux à venir', v: ecart, date: etat[0], sens: sens(ecart, -1, 0.25), etat: etat[1], credit: credit[1] },
    { cle: 'surface', nom: 'Surface finançable', v: ds, date: credit[0], sens: sens(ds, 5, -5), m2: s.actuel, moyenne: s.moyenne },
    { cle: 'revenu', nom: 'Prix comparés aux revenus', v: pr[1], date: pr[0], sens: sens(pr[1], 1.1, 1.3) },
  ];
}

/**
 * Prix ou taux : lequel annonçait un bon achat ? Pour chaque année depuis 1970, gain réel des logements sur `duree` ans,
 * selon que l'année comptait parmi le tiers le plus bas ou le plus haut, en prix comparés aux revenus puis en taux.
 */
export function prixOuTaux(marche, duree = 10) {
  const par = (s, k) => new Map([...parAn(s, k)].filter(([, l]) => l.length).map(([a, l]) => [a, moyenne(l)])), reel = par(marche.prix.serie.filter((p) => p[0] <= marche.prix.eurosDe), 2), taux = par(marche.etat, 1), cher = new Map(prixSurRevenu(marche).map(([a, v]) => [+a, v]));
  const l = [...reel.keys()].filter((a) => reel.has(a + duree) && taux.has(a) && cher.has(a)).map((a) => ({ a, gain: 100 * ((reel.get(a + duree) / reel.get(a)) ** (1 / duree) - 1), prix: cher.get(a), taux: taux.get(a) }));
  if (l.length < 30) return null;
  const tiers = (k) => { const t = [...l].sort((x, y) => x[k] - y[k]), n = Math.floor(t.length / 3), g = (x) => moyenne(x.map((y) => y.gain)); return { bas: g(t.slice(0, n)), haut: g(t.slice(-n)) }; };
  return { n: l.length, de: l[0].a, a: l.at(-1).a, duree, prix: tiers('prix'), taux: tiers('taux') };
}
