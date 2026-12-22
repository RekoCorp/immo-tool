// Estimation par ventes comparables. Une vente DVF : [date, prix, surface, pièces, terrain, lat, lon, rue]

export function distanceKm(a, b, c, d) {
  const r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) * r / 2), y = (c - a) * r;
  return 6371 * Math.hypot(x, y);
}

export const trimestre = (d) => `${d.slice(0, 4)}-T${Math.ceil(+d.slice(5, 7) / 3)}`;

/** Ramène un prix passé au niveau du dernier trimestre publié par l'INSEE. */
export function correcteur(indice) {
  if (!indice?.length) return () => 1;
  const m = new Map(indice), fin = indice[indice.length - 1][1];
  return (date) => { const v = m.get(trimestre(date)); return v ? fin / v : 1; };
}

export function quantile(xs, q) {          // xs : [valeur, poids] triés par valeur
  const total = xs.reduce((s, x) => s + x[1], 0);
  let cumul = 0;
  for (const [v, p] of xs) { cumul += p; if (cumul >= q * total) return v; }
  return xs.length ? xs[xs.length - 1][0] : null;
}

const PORTEES = [0.3, 0.6, 1.2, 2.5, 5, 10, 25];

function poids(v, c, jour) {
  const r = Math.log(v[2] / c.surface) / 0.35;
  let p = Math.exp(-r * r) * Math.exp(-(jour - Date.parse(v[0])) / 864e5 / 730);
  if (c.pieces && v[3]) p *= Math.exp(-0.25 * Math.abs(v[3] - c.pieces));
  if (c.type === 'mai' && c.terrain > 0 && v[4] > 0) { const t = Math.log(v[4] / c.terrain) / 1.2; p *= Math.exp(-t * t); }
  return p;
}

function calcul(ventes, c, corr, jour) {
  const base = [];
  for (const v of ventes) {
    const p = poids(v, c, jour);
    if (p < 0.01) continue;
    const d = c.lat != null && v[5] != null ? distanceKm(c.lat, c.lon, v[5], v[6]) : null;
    if (c.lat != null && d == null) continue;
    base.push({ v, p, d, pm2: v[1] / v[2] * corr(v[0]) });
  }
  let choix = null, portee = null;
  for (const h of c.lat != null ? PORTEES : [null]) {
    const l = [];
    let s = 0, s2 = 0;
    for (const b of base) {
      const p = h == null ? b.p : b.p * Math.exp(-((b.d / h) ** 2));
      if (p < 0.01) continue;
      l.push({ ...b, p }); s += p; s2 += p * p;
    }
    choix = { l, effectif: s2 ? s * s / s2 : 0 }; portee = h;
    if (choix.effectif >= 15) break;
  }
  if (!choix || choix.l.length < 5) return null;
  // Moins de la moitié ou plus du double du prix local : vente en famille, de parts, d'un viager ou bien d'exception.
  const tri = (l) => l.map((x) => [x.pm2, x.p]).sort((a, b) => a[0] - b[0]), centre = quantile(tri(choix.l), 0.5);
  const gardees = choix.l.filter((x) => x.pm2 >= centre * 0.5 && x.pm2 <= centre * 2), ecartees = choix.l.length - gardees.length;
  if (gardees.length < 5) return null;
  choix.l = gardees;
  const xs = tri(gardees);
  return { bas: quantile(xs, 0.25), mediane: quantile(xs, 0.5), haut: quantile(xs, 0.75), effectif: choix.effectif, portee, retenues: choix.l, ecartees };
}

/**
 * Estime le prix au m² d'un bien puis mesure l'erreur de la méthode en la rejouant
 * sur les ventes voisines dont on connaît le vrai prix.
 */
export function estimer(ventes, c, indice) {
  if (!ventes.length || !(c.surface > 0)) return null;
  const corr = correcteur(indice), jour = Math.max(...ventes.map((v) => Date.parse(v[0])));
  const e = calcul(ventes, c, corr, jour);
  if (!e) return null;
  // Second calcul, volontairement différent : médiane simple des 15 ventes récentes les plus proches.
  const proches = ventes.filter((v) => jour - Date.parse(v[0]) < 730 * 864e5 && v[2] / c.surface > 0.67 && v[2] / c.surface < 1.5 && (c.lat == null || v[5] != null))
    .filter((v) => { const x = v[1] / v[2] * corr(v[0]); return x >= e.mediane * 0.5 && x <= e.mediane * 2; })
    .map((v) => [c.lat == null ? Math.abs(Math.log(v[2] / c.surface)) : distanceKm(c.lat, c.lon, v[5], v[6]), v[1] / v[2] * corr(v[0])]).sort((a, b) => a[0] - b[0]).slice(0, 15).map((x) => x[1]).sort((a, b) => a - b);
  const seconde = proches.length >= 7 ? proches[Math.floor(proches.length / 2)] : null, divergence = seconde ? 100 * (seconde / e.mediane - 1) : null;
  const top = [...e.retenues].sort((a, b) => b.p - a.p);
  const erreurs = [];
  for (const t of top.slice(0, 40)) {
    const v = t.v, autres = ventes.filter((x) => x !== v);
    const x = calcul(autres, { type: c.type, surface: v[2], pieces: v[3], terrain: v[4], lat: c.lat == null ? null : v[5], lon: v[6] }, corr, jour);
    if (x) erreurs.push(Math.abs(x.mediane / t.pm2 - 1));
  }
  erreurs.sort((a, b) => a - b);
  const erreur = erreurs.length >= 8 ? 100 * erreurs[Math.floor(erreurs.length / 2)] : null;
  let niveau = e.effectif >= 12 && erreur != null && erreur <= 12 ? 2 : e.effectif >= 7 && erreur != null && erreur <= 22 ? 1 : 0;
  if (divergence == null || Math.abs(divergence) > 12) niveau = Math.max(0, niveau - 1);   // les deux calculs doivent concorder
  return { ...e, erreur, seconde, divergence, confiance: ['faible', 'moyenne', 'bonne'][niveau], comparables: top.slice(0, 12), corr };
}
