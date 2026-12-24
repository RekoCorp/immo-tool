// Clients témoins et audit rejoués sur les vraies données avant chaque publication.
//   node scripts/clients.mjs donnees
// Ce sont des profils fictifs. Une incohérence arrête la mise en ligne.
import { existsSync, readFileSync } from 'node:fs';
import { analyserBail, plafondLegal } from '../site/js/bail.js';
import { loyerM2 } from '../site/js/analyse.js';
import { analyserGarage, barometre, loyerGarage } from '../site/js/local.js';
import { completerVilles, evaluer, ouCaPasse } from '../site/js/projet.js';
import { epreuves, justePrix, prixDesEpreuves, rentabilite } from '../site/js/valeur.js';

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

// ------------------------------------------------------------------ audit : six usages, du locataire au bailleur
const e0 = (x) => `${Math.round(x).toLocaleString('fr-FR')} €`;

/** Un locataire : une annonce normale passe, une annonce trop chère, illégale ou trop belle est signalée. */
function locataire({ code, l, f }, communes, ctx, enc) {
  const c = communes.find((x) => x.code === code), m2 = loyerM2(c, l.type, l.pieces, l.surface), pb = [], exige = (ok, t) => { if (!ok) pb.push(t); };
  if (!m2) return { pb: ['loyer absent'] };
  const hc = m2 * l.surface * (l.meuble ? 1.1 : 1) * 0.9, juger = (k, plus = {}) => analyserBail({ ...l, charges: Math.round(hc / 9), loyer: Math.round(hc * k), dpe: 'D', ...plus }, c, null, f, ctx);
  const juste = juger(1), cher = juger(1.25), louche = juger(0.65), depot = juger(1, { depot: hc * 3 }), g = juger(1, { dpe: 'G' });
  exige(Math.abs(juste.ecart) < 2 && juste.verdict.feu === 'vert' && !juste.bloquants, 'loyer normal mal jugé');
  exige(cher.verdict.feu === 'orange' && cher.ecart > 15, 'loyer trop cher non signalé');
  exige(louche.bloquants > 0, 'arnaque possible non signalée');
  exige(depot.bloquants > 0 && g.bloquants > 0, 'dépôt excessif ou DPE G non signalé');
  exige(juste.effort > 0 && Math.abs(juste.reste - (f.revenus - juste.cc)) < 1, 'reste à vivre faux');
  let legal = null;
  if (c.enc) {
    legal = plafondLegal(enc, l);
    exige(legal?.loyer > 0, 'plafond légal introuvable');
    if (legal) exige(analyserBail({ ...l, charges: 50, loyer: Math.ceil(legal.loyer * 1.1), dpe: 'D' }, c, enc, f, ctx).bloquants > 0, 'loyer illégal non signalé');
  }
  return { pb, bilan: `${c.nom}, ${l.surface} m² : ${e0(juste.cc)} charges comprises, ${Math.round(juste.effort)} % des revenus, entrée ${e0(juste.entree)}${legal ? `, plafond légal ${e0(legal.loyer)}` : ''}` };
}

/** Un bailleur : chaque levier affiché doit vraiment rendre le projet rentable. */
function bailleur({ code, o, f }, communes, ctx) {
  const c = communes.find((x) => x.code === code), r = rentabilite(o, f, c, ctx), pb = [], exige = (ok, t) => { if (!ok) pb.push(t); }, passe = (dp, df = {}) => rentabilite({ ...o, ...dp }, { ...f, ...df }, c, ctx)?.passe;
  if (!r) return { pb: ['aucune réponse'] };
  if (r.prixMax > 2000) { exige(passe({ prix: r.prixMax - 300 }), 'prix maximal trop haut'); exige(!passe({ prix: r.prixMax * 1.03 }), 'prix maximal trop bas'); }
  if (!r.passe) {
    if (r.loyerMin) exige(passe({ loyer: Math.ceil(r.loyerMin) + 1, taxeFonciere: o.taxeFonciere }), 'loyer nécessaire faux');
    if (r.apportMin) exige(passe({}, { apport: Math.ceil(r.apportMin) + 100 }), 'apport nécessaire faux');
    if (r.tauxMax) exige(passe({}, { taux: r.tauxMax - 0.02 }), 'taux nécessaire faux');
  }
  const bon = prixDesEpreuves(o, f, c, ctx);
  if (bon > 2000) { const x = rentabilite({ ...o, prix: bon - 300 }, f, c, ctx); exige(epreuves(x, c).every((y) => y.ok || y.cle === 'demande'), 'prix des épreuves faux'); }
  exige(r.brut > 1 && r.brut < 25 && r.net < r.brut, 'rendement improbable');
  return { pb, bilan: `${c.nom}, ${o.surface} m² à ${e0(r.prix)} : ${r.passe ? 'se paie seul' : `manque ${e0(-r.reste)}/mois`}, brut ${r.brut.toFixed(1)} %, gain ${r.tri?.toFixed(1)} %/an, prix maximal ${e0(r.prixMax)}, épreuves ${epreuves(r, c).filter((x) => x.ok).length}/5` };
}

function garage({ code, loyer, f }, communes, ctx) {
  const c = communes.find((x) => x.code === code), pb = [], exige = (ok, t) => { if (!ok) pb.push(t); }, dep = code.slice(0, 2);
  if (!c?.pg) return { pb: ['prix des garages absent'] };
  const a = analyserGarage({ prix: c.pg, loyer }, dep, ctx.regles, f.tmi), cible = loyerGarage(c.pg, dep, ctx.regles), b = analyserGarage({ prix: c.pg, loyer: cible }, dep, ctx.regles, f.tmi);
  exige(Math.abs(b.rendement - b.cible) < 0.05, 'loyer à obtenir faux');
  if (a.plafond > 2000) exige(analyserGarage({ prix: a.plafond - 300, loyer }, dep, ctx.regles, f.tmi).rendement >= a.cible, 'prix plafond du garage faux');
  exige(a.frais > 0 && a.apresImpot < a.rendement, 'frais ou impôt du garage absents');
  return { pb, bilan: `${c.nom}, garage à ${e0(c.pg)} loué ${e0(loyer)} : ${a.rendement.toFixed(1)} % net, ${a.apresImpot.toFixed(1)} % après impôt, prix plafond ${e0(a.plafond)}, loyer à obtenir ${e0(cible)}` };
}

/** Une maison, pour y vivre ou pour la louer : les deux réponses doivent tenir ensemble. */
function maison({ code, o, f }, communes, ctx) {
  const c = communes.find((x) => x.code === code), b = barometre(c, { type: 'mai', but: 'habiter', surface: o.surface }, {}, ctx), j = justePrix(c, { type: 'mai', surface: o.surface }, ctx), loue = bailleur({ code, o, f }, communes, ctx), pb = [...loue.pb], exige = (ok, t) => { if (!ok) pb.push(t); };
  if (!b || !j) return { pb: ['baromètre ou prix raisonnable absent'] };
  exige(j.bas <= j.haut && j.bas > b.pm2 * 0.3 && j.haut < b.pm2 * 2.5, 'fourchette improbable');
  exige(b.position >= 0 && b.position <= 100, 'baromètre hors cadran');
  return { pb, bilan: `y vivre : ${b.avis}, ${e0(b.pm2)}/m², à viser ${e0(b.seuilM2)}, raisonnable ${e0(j.bas)} à ${e0(j.haut)} | louer : ${loue.bilan}` };
}

export const AUDIT = [
  { qui: 'Inès, 24 ans, cherche un studio meublé à Dijon', jeu: locataire, code: '21231', l: { type: 'app', surface: 25, pieces: 1, meuble: true }, f: { revenus: 1500 } },
  { qui: 'Mehdi, 31 ans, cherche un deux-pièces à Lyon 3e', jeu: locataire, code: '69383', l: { type: 'app', surface: 45, pieces: 2, meuble: false }, f: { revenus: 2600 } },
  { qui: 'Sarah, 35 ans, achète un deux-pièces à Dijon pour le louer', jeu: bailleur, code: '21231', o: { type: 'app', surface: 45, pieces: 2 }, f: { revenus: 2700, apport: 20000, tmi: '30' } },
  { qui: 'Paul, 42 ans, achète un studio à Villeurbanne pour le louer', jeu: bailleur, code: '69266', o: { type: 'app', surface: 28, pieces: 1 }, f: { revenus: 3600, apport: 30000, tmi: '30' } },
  { qui: 'Nadia, 38 ans, achète un garage à Dijon', jeu: garage, code: '21231', loyer: 85, f: { tmi: 30 } },
  { qui: 'Louis, 33 ans, achète une maison à Chenôve, pour y vivre ou louer', jeu: maison, code: '21166', o: { type: 'mai', surface: 90, pieces: 4 }, f: { revenus: 3400, apport: 35000, tmi: '30' } },
];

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
  for (const a of AUDIT) {
    const enc = `${dossier}/encadrement/${a.code}.json`, { pb, bilan } = a.jeu(a, communes, ctx, existsSync(enc) ? lire(enc) : null);
    console.log(`::${pb.length ? 'error' : 'notice'} title=Audit - ${a.qui.replaceAll(', ', ' - ')}::${pb.length ? `${pb.join(' ; ')} | ` : ''}${bilan ?? ''}`);
    faux += pb.length;
  }
  process.exit(faux ? 1 : 0);
}
