// Cinq clients témoins rejoués sur les vraies données avant chaque publication.
//   node scripts/clients.mjs donnees
// Ce sont des profils fictifs. Une incohérence arrête la mise en ligne.
import { readFileSync } from 'node:fs';
import { completerVilles, evaluer, ouCaPasse } from '../site/js/projet.js';

export const CLIENTS = [
  { qui: 'Léa, 29 ans, seule, Nantes', code: '44109', p: { but: 'habiter', type: 'app', surface: 45, pieces: 2 }, f: { mensMax: 850, revenus: 2300, apport: 15000, epargne: 400, primo: true } },
  { qui: 'Karim et Julie, famille, Lyon', code: '69123', p: { but: 'habiter', type: 'mai', surface: 100, pieces: 5 }, f: { mensMax: 1700, revenus: 5200, apport: 50000, epargne: 900 } },
  { qui: 'Thomas, bailleur, Saint-Étienne', code: '42218', p: { but: 'louer', type: 'app', surface: 50, pieces: 2 }, f: { effortMax: 50, revenus: 2800, apport: 12000, epargne: 500 } },
  { qui: 'Sophie, seule avec enfant, Limoges', code: '87085', p: { but: 'habiter', type: 'mai', surface: 80, pieces: 4 }, f: { mensMax: 700, revenus: 1900, apport: 0, epargne: 150, primo: true } },
  { qui: 'Marc et Anne, 57 ans, Strasbourg', code: '67482', p: { but: 'habiter', type: 'app', surface: 70, pieces: 3, pm2: 3700 }, f: { mensMax: 1200, revenus: 4200, apport: 120000, annees: 18, age: 57 } },
];

export function jouer(client, communes, ctx) {
  const { p, f, code } = client, c = communes.find((x) => x.code === code), e = c && evaluer(p, f, c, ctx), pb = [];
  if (!c) return { pb: ['commune absente'] };
  if (!e) return { pb: ['aucune réponse : prix ou loyer manquant'] };
  const rejoue = (dp, df = {}, com = c) => evaluer({ ...p, ...dp }, { ...f, ...df }, com, ctx), exige = (ok, t) => { if (!ok) pb.push(t); };
  exige(Number.isFinite(e.cout), 'coût non calculé');
  exige(e.pm2 > 300 && e.pm2 < 20000, `prix au m² improbable (${e.pm2})`);
  if (e.passe) exige(e.resiste >= e.H.taux && rejoue({}, { taux: e.resiste })?.passe, 'marge de taux fausse');
  else {
    // Chaque levier affiché doit vraiment faire passer le projet.
    if (e.prixMax > 0) exige(rejoue({ pm2: e.prixMax / p.surface * 0.999 }, { apport: e.H.apport })?.passe, 'levier prix faux');
    if (e.surfaceMax >= 9) exige(rejoue({ surface: e.surfaceMax }, { apport: e.H.apport })?.passe, 'levier surface faux');
    if (e.apport != null) exige(rejoue({}, { apport: e.apport })?.passe, 'levier apport faux');
    if (e.tauxMax != null) exige(rejoue({}, { taux: e.tauxMax })?.passe, 'levier taux faux');
  }
  const villes = e.passe ? [] : ouCaPasse(p, f, c, communes, ctx);
  return { e, villes, pb };
}

if (process.argv[1]?.endsWith('clients.mjs')) {
  const dossier = process.argv[2], lire = (x) => JSON.parse(readFileSync(x, 'utf8')), t = lire(`${dossier}/communes.json`);
  const meta = lire(`${dossier}/meta.json`), communes = completerVilles(t.lignes.map((l) => Object.fromEntries(t.colonnes.map((k, i) => [k, l[i]]))), meta), ctx = { meta, regles: lire(new URL('../site/regles.json', import.meta.url)) };
  const n = (x) => Math.round(x).toLocaleString('fr-FR');
  let faux = 0;
  for (const cl of CLIENTS) {
    const { e, villes, pb } = jouer(cl, communes, ctx);
    const bilan = e ? `${e.passe ? 'PASSE' : 'ne passe pas'} ; ${n(e.pm2)} €/m², prix ${n(e.prix)} € ; coût ${n(e.cout)} € pour ${n(e.cible)} € (${e.frein}) ; prix max ${n(e.prixMax)} €${e.passe ? ` ; résiste à ${e.resiste} %` : ` ; apport ${e.apport ?? '-'} ; taux ${e.tauxMax ?? '-'} ; villes : ${villes.map((v) => `${v.c.nom} ${n(v.e.cout)} €`).join(', ') || 'aucune'}`}` : '';
    console.log(`::${pb.length ? 'error' : 'notice'} title=${cl.qui.replaceAll(', ', ' - ')}::${pb.length ? `${pb.join(' ; ')} | ` : ''}${bilan}`);
    faux += pb.length;
  }
  process.exit(faux ? 1 : 0);
}
