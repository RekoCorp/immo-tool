// Négocier le prix, attendre un meilleur taux, apporter plus, choisir la ville : quel conseil change vraiment le résultat ?
// Chaque stratégie est rejouée dans toutes les villes de plus de 20 000 habitants, puis résumée pour le site.
//   node scripts/comparer.mjs donnees
import { readFileSync, writeFileSync } from 'node:fs';
import { completerVilles } from '../site/js/projet.js';
import { prixMedian } from '../site/js/local.js';
import { epreuves, rentabilite } from '../site/js/valeur.js';

/** [clé, rabais en %, baisse du taux en points, apport en % du prix] */
export const STRATEGIES = [
  ['base', 0, 0, 10], ['taux02', 0, 0.2, 10], ['taux1', 0, 1, 10], ['prix10', 10, 0, 10], ['prix20', 20, 0, 10], ['apport30', 0, 0, 30],
];
const mediane = (l) => { const t = [...l].sort((a, b) => a - b); return t.length ? t[Math.floor(t.length / 2)] : null; };
const rond = (x, n = 1) => (x == null ? null : Math.round(x * 10 ** n) / 10 ** n);

/** Un deux-pièces de 45 m² loué 15 ans, dans une ville, selon une stratégie. */
export function jouer(c, [, rabais, baisse, apport], ctx) {
  const o = { type: 'app', surface: 45, pieces: 2 }, median = prixMedian(c, 'app', 45);
  if (!median) return null;
  const prix = Math.round(median * 45 * (1 - rabais / 100));
  return rentabilite({ ...o, prix }, { taux: ctx.meta.taux.at(-1)[1] - baisse, apport: Math.round(prix * apport / 100) }, c, ctx, true);
}
export function resumer(villes, ctx) {
  const lignes = STRATEGIES.map((s) => [s[0], villes.map((c) => ({ c, r: jouer(c, s, ctx) })).filter((x) => x.r)]);
  // Même achat que « base », mais seulement là où le loyer net dépasse le coût du crédit.
  lignes.push(['ville', lignes[0][1].filter(({ r }) => r.net >= r.H.taux)]);
  const out = lignes.map(([cle, l]) => ({ cle, n: l.length, gain: rond(mediane(l.map((x) => x.r.tri ?? -100))), pire: rond(mediane(l.map((x) => x.r.pire ?? -100))), reste: Math.round(mediane(l.map((x) => x.r.reste)) ?? 0), perd: Math.round(100 * l.filter((x) => x.r.pireGain < 0).length / (l.length || 1)) }));
  return { villes: lignes[0][1].length, strategies: out.filter((x) => x.n >= 10), cinq: lignes[3][1].filter(({ c, r }) => epreuves(r, c).every((x) => x.ok)).length };
}

if (process.argv[1]?.endsWith('comparer.mjs')) {
  const d = process.argv[2], lire = (f) => JSON.parse(readFileSync(f, 'utf8')), meta = lire(`${d}/meta.json`), t = lire(`${d}/communes.json`), ctx = { meta, regles: lire(new URL('../site/regles.json', import.meta.url)) };
  const villes = completerVilles(t.lignes.map((l) => Object.fromEntries(t.colonnes.map((k, i) => [k, l[i]]))), meta).filter((c) => c.pop >= 20000 && !/^(751\d\d|6938\d|132\d\d)$/.test(c.code) && c.na >= 30);
  const r = resumer(villes, ctx);
  writeFileSync(`${d}/strategies.json`, JSON.stringify(r));
  console.log(`::notice title=Stratégies::${r.villes} villes ; ${r.strategies.map((x) => `${x.cle} n=${x.n} gain ${x.gain} pire ${x.pire} reste ${x.reste} perd ${x.perd}%`).join(' ; ')} ; cinq épreuves à -10 % : ${r.cinq}`);
}
