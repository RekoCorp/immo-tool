// À quel taux de crédit l'achat devient-il intéressant ? Calculé ville par ville, puis résumé pour la France.
//   node scripts/seuils.mjs donnees
import { readFileSync, writeFileSync } from 'node:fs';
import { completerVilles } from '../site/js/projet.js';
import { USAGES } from '../site/js/local.js';
import { tauxSeuil } from '../site/js/valeur.js';

export const TAUX = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
const q = (l, p) => l[Math.min(l.length - 1, Math.floor(p * l.length))];

/** Part des villes où l'achat est gagnant à chaque taux, et taux qui suffit dans un quart, la moitié, trois quarts d'entre elles. */
export function resumer(communes, usage, remise, ctx) {
  const l = communes.map((c) => tauxSeuil(c, usage, remise, ctx)).filter((x) => x !== undefined).map((x) => x ?? -1).sort((a, b) => a - b);
  if (l.length < 20) return null;
  return { n: l.length, parts: TAUX.map((t) => [t, Math.round(100 * l.filter((x) => x >= t).length / l.length)]), quart: q(l, 0.75), moitie: q(l, 0.5), troisQuarts: q(l, 0.25) };
}

if (process.argv[1]?.endsWith('seuils.mjs')) {
  const d = process.argv[2], lire = (f) => JSON.parse(readFileSync(f, 'utf8')), meta = lire(`${d}/meta.json`), t = lire(`${d}/communes.json`), ctx = { meta, regles: lire(new URL('../site/regles.json', import.meta.url)) };
  const villes = completerVilles(t.lignes.map((l) => Object.fromEntries(t.colonnes.map((k, i) => [k, l[i]]))), meta).filter((c) => c.pop >= 20000 && !/^(751\d\d|6938\d|132\d\d)$/.test(c.code) && c.na >= 30), r = {};
  for (const u of [USAGES[0], USAGES[2], { ...USAGES[2], but: 'gain' }]) r[u.but] = { marche: resumer(villes, u, 0, ctx), nego: resumer(villes, u, 10, ctx) };
  writeFileSync(`${d}/seuils.json`, JSON.stringify(r));
  for (const [k, v] of Object.entries(r)) for (const [p, x] of Object.entries(v)) console.log(`::notice title=Taux seuils ${k} ${p}::${x ? `${x.n} villes ; quart ${x.quart} ; moitié ${x.moitie} ; trois quarts ${x.troisQuarts} ; ${x.parts.map(([a, b]) => `${a} % → ${b}`).join(', ')}` : 'trop peu de villes'}`);
}
