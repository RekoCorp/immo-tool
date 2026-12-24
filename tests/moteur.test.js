import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as F from '../site/js/finance.js';
import { estimer, correcteur, distanceKm } from '../site/js/estimation.js';

const R = JSON.parse(readFileSync(new URL('../site/regles.json', import.meta.url)));
const proche = (a, b, tol = 1) => assert.ok(Math.abs(a - b) <= tol, `${a} au lieu de ${b}`);

test('mensualité : 200 000 € à 3,5 % sur 20 ans', () => proche(F.mensualite(200000, 3.5, 240), 1159.92, 0.01));
test('mensualité à taux zéro', () => assert.equal(F.mensualite(12000, 0, 12), 1000));
test('capacité : 1 400 €/mois à 4,05 % sur 25 ans donne 263 851 € (exemple publié par Selectra)', () => proche(F.capitalPour(1400, 4.05, 300), 263851, 5));
test('capacité et mensualité sont inverses', () => proche(F.capitalPour(F.mensualite(250000, 3.9, 300), 3.9, 300), 250000, 0.01));
test("l'échéancier solde le prêt et ses intérêts concordent", () => {
  const e = F.echeancier(200000, 3.5, 240), p = F.pret({ capital: 200000, taux: 3.5, annees: 20 });
  assert.equal(e.length, 20);
  proche(e[19].reste, 0, 0.01);
  proche(e.reduce((s, a) => s + a.interets, 0), p.interets, 0.01);
});
test('TAEG sans frais = taux nominal annualisé', () => proche(F.taeg(200000, 0, F.mensualite(200000, 3.6, 240), 240), 100 * (1.003 ** 12 - 1), 0.001));
test('TAEG monte avec les frais', () => assert.ok(F.taeg(200000, 3000, 1159.92, 240) > F.taeg(200000, 0, 1159.92, 240)));
test('droits de mutation : 6,3185 % au taux de 5 %, 5,80665 % pour un primo-accédant', () => {
  proche(F.fraisAcquisition(300000, '69', {}, R).droits, 18955.5, 0.01);
  proche(F.fraisAcquisition(300000, '69', { primo: true }, R).droits, 17419.95, 0.01);
});
test('émoluments : barème par tranches', () => {
  const ht = 6500 * .0387 + 10500 * .01596 + 43000 * .01064 + 240000 * .00799;
  proche(F.fraisAcquisition(300000, '69', {}, R).emoluments, ht * 1.2, 0.01);
});
test('TRI : 100 qui devient 121 en deux ans = 10 %', () => proche(F.tri([-100, 0, 121]), 10, 0.001));
test('plus-value : exonérée d’impôt à 22 ans, totalement à 30 ans', () => {
  const c = { achat: 100000, vente: 300000, frais: 8000 };
  const base = 300000 - 100000 - 8000 - 15000;
  proche(F.impotPlusValue({ ...c, annees: 22 }, R), base * .72 * .172, 0.5);
  assert.equal(F.impotPlusValue({ ...c, annees: 30 }, R), 0);
  proche(F.impotPlusValue({ ...c, annees: 3 }, R), 192000 * .362, 0.5);
});

const inv = { prix: 150000, fraisNotaire: 12000, travaux: 0, meubles: 5000, fraisBanque: 1500, apport: 20000, taux: 3.8, annees: 20, assurance: .3,
  loyer: 800, primeMeuble: 0, vacance: 5, copro: 600, taxeFonciere: 900, assurancePno: 150, gestion: 0, entretien: 3, tmi: 30, horizon: 15, haussePrix: 1, hausseLoyer: 1 };
test('micro-foncier : impôt recalculé à la main', () => {
  const x = F.location(inv, 'microFoncier', R);
  proche(x.ans[0].impot, 800 * 12 * .95 * .7 * .472, 0.01);
  proche(x.ans[0].tresorerie, 9120 - (600 + 900 + 150 + 9120 * .03) - x.pret.total * 12 - x.ans[0].impot, 0.01);
});
test('meublé au réel : pas d’impôt les premières années', () => assert.equal(F.location(inv, 'reelBic', R).ans[0].impot, 0));
test('micro-foncier refusé au-delà de 15 000 €', () => assert.equal(F.location({ ...inv, loyer: 1500 }, 'microFoncier', R).valide, false));
test('un prix plus bas améliore toujours le gain', () => assert.ok(F.meilleurRegime({ ...inv, prix: 130000 }, R)[0].gain > F.meilleurRegime(inv, R)[0].gain));
test('horizon plus long que le prêt', () => { const x = F.location({ ...inv, horizon: 25 }, 'microBic', R); assert.equal(x.ans.length, 25); assert.equal(x.ans[24].annuite, 0); });
test('prix maximal par dichotomie', () => proche(F.prixMax((p) => p <= 123456, 1e6), 123456, 250));
test('acheter ou louer : loyer nul, on ne bascule jamais ; loyer énorme, tout de suite', () => {
  const b = { pret: { capital: 200000, taux: 3.5, annees: 20 }, apport: 40000, valeur: 220000, chargesProprio: 3000, hausseLoyer: 1, haussePrix: 0, placement: 3, fraisRevente: 5 };
  assert.equal(F.acheterOuLouer({ ...b, loyer: 0 }).bascule, null);
  assert.ok(F.acheterOuLouer({ ...b, loyer: 6000 }).bascule <= 2);
});

test('distance Paris-Lyon', () => proche(distanceKm(48.8566, 2.3522, 45.764, 4.8357), 392, 3));
test('correction dans le temps', () => assert.equal(correcteur([['2024-T1', 100], ['2025-T4', 110]])('2024-02-10'), 1.1));
test('estimation : retrouve un marché à deux quartiers et mesure son erreur', () => {
  let g = 7; const alea = () => (g = g * 16807 % 2147483647) / 2147483647;
  const ventes = [];
  for (let k = 0; k < 600; k++) {
    const cher = k % 2, s = 30 + Math.round(alea() * 70), pm2 = (cher ? 5000 : 3000) * (0.9 + 0.2 * alea());
    ventes.push([`2025-0${1 + k % 9}-10`, Math.round(pm2 * s), s, Math.ceil(s / 22), 0, 45.7 + (cher ? 0.05 : 0) + alea() / 500, 4.8 + alea() / 500, 'Rue Test']);
  }
  const e = estimer(ventes, { type: 'app', surface: 60, pieces: 3, lat: 45.7505, lon: 4.801 }, []);
  proche(e.mediane, 5000, 250);
  assert.ok(e.erreur < 8 && e.confiance === 'bonne');
  assert.ok(e.comparables.every((c) => c.pm2 > 4000));
});
test('estimation : une vente en famille ne tire pas le prix', () => {
  const v = Array.from({ length: 40 }, (_, k) => [`2025-0${1 + k % 9}-10`, 150000 + k * 500, 50, 2, 0, 45.75, 4.85, 'X']);
  const e = estimer([...v, ['2025-09-20', 40000, 50, 2, 0, 45.75, 4.85, 'Famille']], { type: 'app', surface: 50, pieces: 2, lat: 45.75, lon: 4.85 }, []);
  assert.equal(e.ecartees, 1);
  assert.ok(e.comparables.every((c) => c.pm2 > 2900) && e.bas > 2900);
});
test('estimation : refuse de conclure sur trop peu de ventes', () => assert.equal(estimer([['2025-01-01', 1e5, 50, 2, 0, 45, 4, 'x']], { type: 'app', surface: 50, lat: 45, lon: 4 }, []), null));

import { analyser, financer, hypotheses } from '../site/js/analyse.js';
import { classer } from '../site/js/classement.js';
const meta = { genere: '2026-12-22T00:00:00Z', taux: [['2026-10', 3.49]], usure: { 10: { usure: 4.09 }, 20: { usure: 4.68 }, 99: { usure: 5.4 } } };
const commune = { code: '69266', zone: 'A', la: 15, lp: 17, lg: 13.5, lm: 12, vac: 1.5, e1a: -4, na: 800, tf: 37 };
const est = { bas: 3000, mediane: 3400, haut: 3800, confiance: 'bonne' }, ctx = { commune, regles: R, meta };
const offre = { code: '69266', type: 'app', projet: 'habiter', surface: 60, pieces: 3, prix: 204000, dpe: 'D' };
const niveaux = (a) => a.alertes.filter((x) => x.niveau === 'bloquant').map((x) => x.titre);

test('verdict : les cinq cas', () => {
  const v = (prix) => analyser({ ...offre, prix }, {}, est, ctx).verdict.cle;
  assert.deepEqual([150000, 190000, 204000, 215000, 250000].map(v), ['suspect', 'bon', 'bon', 'negocier', 'cher']);
  assert.equal(analyser(offre, {}, null, ctx).verdict.cle, 'inconnu');
});
test('première offre crédible : au plus 8 % sous le plafond', () => {
  const a = analyser(offre, {}, { ...est, bas: 2000 }, ctx);
  assert.ok(a.offre >= a.plafond * 0.92 - 500 && a.offre <= a.plafond);
});
test('les travaux comptent dans le prix', () => assert.equal(analyser({ ...offre, travaux: 40000 }, {}, est, ctx).verdict.cle, 'cher'));
test('le plafond est la plus basse des limites et respecte 35 %', () => {
  const fin = { revenus: 3000, apport: 20000 }, a = analyser(offre, fin, est, ctx), banque = a.limites.find((l) => l.nom === 'Banque');
  const H = hypotheses(offre, fin, commune, meta);
  proche(financer(banque.prix, offre, H, R).pret.total, 1050, 3);
  assert.ok(a.offre <= a.plafond && a.plafond <= 204000);
});
test('le prêt couvre exactement coût total moins apport', () => {
  const F = financer(200000, offre, hypotheses(offre, { apport: 30000 }, commune, meta), R);
  proche(F.pret.capital, F.coutTotal - 30000, 0.01);
});
test('achat comptant : pas de prêt, pas d’erreur', () => { const a = analyser(offre, { apport: 500000, revenus: 3000 }, est, ctx); assert.equal(a.financement.pret.total, 0); assert.equal(a.effort, 0); });
test('points bloquants : DPE G et F en location, endettement, usure', () => {
  const loc = { ...offre, projet: 'louer' };
  assert.match(niveaux(analyser({ ...loc, dpe: 'G' }, {}, est, ctx))[0], /DPE G/);
  assert.match(niveaux(analyser({ ...loc, dpe: 'F' }, {}, est, ctx))[0], /DPE F/);
  assert.equal(niveaux(analyser({ ...offre, dpe: 'G' }, {}, est, ctx)).length, 0);
  assert.match(niveaux(analyser(offre, { revenus: 1500 }, est, ctx))[0], /Endettement/);
  assert.match(niveaux(analyser(offre, { taux: 6 }, est, ctx))[0], /usure/);
});
test("taux d'usure périmé : alerte sans bloquer", () => {
  const vieux = { ...meta, genere: '2027-01-05T00:00:00Z', sources: [{ cle: 'usure', date: '2026-T4' }] };
  const a = analyser(offre, { taux: 6 }, est, { ...ctx, meta: vieux });
  assert.equal(niveaux(a).length, 0);
  assert.ok(a.alertes.some((x) => /dernier taux d'usure connu/.test(x.titre)));
});
test('location : au prix de la limite de rentabilité, la trésorerie atteint le minimum demandé', () => {
  const loc = { ...offre, projet: 'louer', tresorerieMin: -200 }, a = analyser(loc, {}, est, ctx), l = a.limites.find((x) => x.nom === 'Rentabilité');
  const b = analyser({ ...loc, prix: l.prix }, { apport: a.H.apport }, est, ctx);
  assert.ok(b.regimes.some((x) => x.tresorerieAn1 >= -201 && x.tresorerieMois >= -201));
  assert.ok(l.prix > 0);
});
test('classement : respecte budget et population', () => {
  const v = (code, pa, pop) => ({ code, dep: '01', pa, na: 100, pop, la: 12, vac: 2, e1a: 1, tf: 30 });
  const l = classer([v('01001', 2000, 50000), v('01002', 6000, 50000), v('01003', 2000, 100)], { projet: 'louer', type: 'app', surface: 50, budget: 150000, popMin: 1000 });
  assert.deepEqual(l.map((x) => x.c.code), ['01001']);
});


// ---- Vérification indépendante des prêts : on rejoue la vie du prêt, mois par mois, en centimes entiers.
test('1 000 prêts au hasard : la formule et le tableau en centimes concordent', () => {
  let g = 42; const alea = (a, b) => { g = g * 16807 % 2147483647; return a + (b - a) * g / 2147483647; };
  for (let k = 0; k < 1000; k++) {
    const capital = Math.round(alea(20000, 800000)), taux = Math.round(alea(5, 700)) / 100, annees = Math.round(alea(5, 30)), n = annees * 12;
    const p = F.pret({ capital, taux, annees, assurance: 0.3, frais: 2000 });
    const mens = Math.round(p.mensualite * 100);
    let reste = capital * 100, interets = 0;
    for (let i = 0; i < n; i++) { const int = Math.round(reste * taux / 1200); interets += int; reste -= mens - int; }
    assert.ok(Math.abs(reste) / 100 < n * 0.02 * (1 + taux / 100) ** annees, `solde ${reste / 100} €`);   // arrondis au centime seulement
    proche(p.interets, (interets + reste) / 100, 15);
    // TAEG : la valeur actuelle de toutes les mensualités doit redonner la somme reçue.
    const i = (1 + p.taeg / 100) ** (1 / 12) - 1;
    let va = 0; for (let m = 1; m <= n; m++) va += p.total / (1 + i) ** m;
    proche(va, capital - 2000, 0.5);
  }
});

const Mo = await import('../site/js/moment.js');
const { plusCheres } = await import('../site/js/classement.js');
const { indiceLocal } = await import('../site/js/analyse.js');
test('hausse de taux et baisse de prix équivalente', () => {
  const b = Mo.baisseEquivalente(3.38, 1, 25);
  proche(F.mensualite(200000 * (1 - b / 100), 4.38, 300), F.mensualite(200000, 3.38, 300), 0.01);
});
test('surface finançable recalculée à la main', () => {
  const m = { prix: { serie: [1, 2, 3, 4].map((t) => [`2024-T${t}`, 3000, 3000]) }, igedd: { revenu: [[2024, 1800]], menages: [[2024, 30000]], duree: [[2024, 20]] } };
  const taux = Array.from({ length: 12 }, (_, i) => [`2024-${String(i + 1).padStart(2, '0')}`, 3.5]);
  const s = Mo.surfaceFinancable(m, taux);
  proche(s.actuel, F.capitalPour(5000 * .35, 3.5, 240) / 3000, 0.001);
  proche(s.serie[0][1], s.actuel, 0.001);
});
test('villes les plus chères : Paris une seule fois, sans arrondissement', () => {
  const v = (code, nom, pa, pop) => ({ code, nom, dep: '75', pa, na: 50, pop });
  assert.deepEqual(plusCheres([v('75056', 'Paris', 9700, 2e6), v('75107', 'Paris 7e Arrondissement', 14000, 5e4), v('92051', 'Neuilly-sur-Seine', 10500, 6e4), v('83119', 'Village', 12000, 5000)], 'app').map((x) => x.c.nom), ['Neuilly-sur-Seine', 'Paris']);
});
test('indice local puis national', () => {
  const m = { indices: { app: 'FM' }, indicesLocaux: { D75: { app: 'paris' }, PR: { app: 'province' } } };
  assert.deepEqual(['75', '49', '69'].map((d) => indiceLocal(m, d, 'app')), ['paris', 'province', 'FM']);
});

const Pj = await import('../site/js/projet.js'), Ve = await import('../scripts/veille.mjs');
const ville = { code: '49007', nom: 'Angers', lat: 47.47, lon: -0.55, pop: 157000, pa: 3150, na: 1700, pm: 3270, nm: 400, la: 14.6, lp: 16, lg: 13, lm: 12, zone: 'B1' };
const proj = { but: 'habiter', type: 'app', surface: 60, pieces: 3 }, monFin = { apport: 20000, mensMax: 900, epargne: 500 };
const c2 = { regles: R, meta };
test('projet : chaque levier, appliqué seul, fait vraiment passer le projet', () => {
  const e = Pj.evaluer(proj, monFin, ville, c2);
  assert.equal(e.passe, false);
  const avec = (p, f, v = ville) => Pj.evaluer({ ...proj, ...p }, { ...monFin, ...f }, v, c2);
  assert.ok(avec({}, { taux: e.tauxMax }).passe, 'taux');
  assert.ok(avec({}, { apport: e.apport }).passe, 'apport');
  assert.ok(avec({ surface: e.surfaceMax }, {}).passe, 'surface');
  assert.ok(avec({}, {}, { ...ville, pa: ville.pa * (1 - e.baisse / 100) - 5 }).passe, 'prix');
  assert.ok(avec({}, { taux: e.mixte.taux }, { ...ville, pa: ville.pa * 0.92 }).passe, 'mixte');
  assert.equal(e.mois, Math.ceil((e.apport - 20000) / 500));
  assert.ok(!avec({}, { taux: e.tauxMax + 0.05 }).passe);
});
test('projet locatif : le prix maximal respecte l’effort accepté', () => {
  const e = Pj.evaluer({ ...proj, but: 'louer' }, { ...monFin, effortMax: 150 }, ville, c2);
  assert.ok(e.loc && e.prixMax > 0 && !e.passe);
  assert.ok(Pj.evaluer({ ...proj, but: 'louer' }, { ...monFin, effortMax: 150 }, { ...ville, pa: e.prixMax / 60 - 5 }, c2).cout <= 151);
});
test('projet : sans budget, on chiffre sans juger ; sans prix, on se tait', () => {
  assert.equal(Pj.evaluer(proj, {}, ville, c2).cible, null);
  assert.equal(Pj.evaluer(proj, monFin, { ...ville, pa: null }, c2), null);
});
test('villes où ça passe : proches, abordables, triées par distance', () => {
  const v = (nom, lat, pa) => ({ ...ville, code: nom, nom, lat, pa });
  const l = Pj.ouCaPasse(proj, monFin, ville, [ville, v('loin', 49, 1500), v('chère', 47.5, 4000), v('b', 47.7, 1500), v('a', 47.55, 1600)], c2);
  assert.deepEqual(l.map((x) => x.c.nom), ['a', 'b']);
});
test('offres de prêt : la meilleure, et le taux à demander à l’autre', () => {
  const r = F.comparerPrets([{ banque: 'A', capital: 200000, taux: 3.9, annees: 25, assurance: 0.12, frais: 2500 }, { banque: 'B', capital: 200000, taux: 3.7, annees: 25, assurance: 0.36, frais: 2500 }]);
  assert.equal(r.liste[0].o.banque, 'A');                 // taux affiché plus haut, mais moins cher au total
  const b = r.liste[1];
  assert.ok(F.pret({ ...b.o, taux: b.tauxCible }).cout <= r.liste[0].p.cout);
  assert.ok(F.pret({ ...b.o, taux: b.tauxCible + 0.02 }).cout > r.liste[0].p.cout);
});
test('veille : alerte au changement de niveau, pas au moindre frémissement', () => {
  const av = { score: 62, niveau: 'proche', date: '2026-12-22' };
  assert.equal(Ve.changement(62, null).cle, 'proche');
  assert.equal(Ve.changement(66, av), null);
  assert.equal(Ve.changement(68, av).cle, 'ouvert');
  assert.equal(Ve.changement(43, av), null);
  assert.equal(Ve.changement(41, av).cle, 'patience');
});
test('offre : le budget mensuel personnel devient une limite', () => {
  const a = analyser(offre, { apport: 20000, mensMax: 350 }, est, ctx);
  assert.equal(a.limite.nom, 'Votre maximum');
});

test('la banque peut refuser un projet que le confort accepte', async () => {
  const { evaluer } = await import('../site/js/projet.js'), { readFileSync } = await import('node:fs');
  const regles = JSON.parse(readFileSync(new URL('../site/regles.json', import.meta.url))), meta = { taux: [['2026-10', 3.4]], genere: '2026-12-22' };
  const c = { code: '44109', pa: 3500, pm: 4000, la: 14, lp: 16, lg: 13, lm: 14, zone: 'A' }, p = { but: 'habiter', type: 'app', surface: 45, pieces: 2 }, f = { mensMax: 900, apport: 15000 };
  const sans = evaluer(p, f, c, { regles, meta }), avec = evaluer(p, { ...f, revenus: 1800 }, c, { regles, meta });
  assert.equal(sans.passe, true); assert.ok(sans.resiste >= 3.4);
  assert.equal(avec.passe, false); assert.equal(avec.frein, 'banque'); assert.equal(avec.cible, 630);
  assert.equal(evaluer({ ...p, but: 'louer' }, f, c, { regles, meta }).surfaceMax, null);
});

// --- villes suivies, garages, location
const regles2 = JSON.parse((await import('node:fs')).readFileSync(new URL('../site/regles.json', import.meta.url)));
const L = await import('../site/js/local.js'), B = await import('../site/js/bail.js');
const meta2 = { taux: Array.from({ length: 80 }, (_, i) => [`${2020 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`, 1.2 + i * 0.03]), irl: [['2025-T3', 145], ['2025-T4', 145.5], ['2026-T1', 146], ['2026-T2', 147], ['2026-T3', 148]], genere: '2026-12-22' };
const dijon = { code: '21231', nom: 'Dijon', pa: 2600, pm: 3000, pg: 15000, la: 13.4, lp: 15, lg: 12, lm: 12, zone: 'B1', tendue: 0 };
const ctx2 = { regles: regles2, meta: meta2 };

test("prix d'achat intéressant : au seuil acheter gagne, au-dessus non", () => {
  const s = L.seuil(dijon, L.USAGES[0], {}, ctx2);
  assert.ok(s > 30000 && s < 300000, String(s));
  assert.ok(L.seuil(dijon, L.USAGES[0], { taux: 1 }, ctx2) > s, 'un taux plus bas relève le seuil');
  assert.ok(L.seuil({ ...dijon, lp: 22, lg: 18 }, L.USAGES[0], {}, ctx2) > s, 'un loyer plus haut relève le seuil');
  assert.equal(L.seuil({ ...dijon, la: null, lp: null }, L.USAGES[0], {}, ctx2), null);
});
test('avis : quatre niveaux', () => assert.deepEqual([-3, 5, 20, 40].map(L.avisDe), ['oui', 'nego', 'affaire', 'non']));
test('garage : le loyer cible donne bien le rendement visé', () => {
  const l = L.loyerGarage(15000, '21', regles2), a = L.analyserGarage({ prix: 15000, loyer: l }, '21', regles2);
  proche(a.rendement, 6, 0.01); proche(a.plafond, 15000, 300); assert.ok(a.apresImpot < a.rendement);
});
test('évolution : une valeur par trimestre connu', () => {
  const e = L.evolution(dijon, L.USAGES[0], [['2021-T1', 2700, 100], ['2026-T1', 2600, 100]], {}, ctx2);
  assert.equal(e.length, 2); assert.ok(e[0][2] > e[1][2], 'à taux plus bas, le seuil était plus haut');
});
test('location : plafond légal, dépôt, honoraires, préavis', () => {
  const carre = [[4, 45], [5, 45], [5, 46], [4, 46], [4, 45]], enc = { grilles: [{ '2|0|0|': [15, 18], '2|1946|0|': [14, 16.8], '2|0|1|': [17, 20.4] }], zones: [{ nom: 'Z1', fin: '2027-10-31', g: 0, p: [carre] }] };
  const lyon = { code: '69383', nom: 'Lyon 3', pa: 4400, la: 16, lp: 18, lg: 14, zone: 'A', tendue: 1 };
  const l = { type: 'app', surface: 40, pieces: 2, loyer: 800, charges: 60, annee: 1960, lat: 45.5, lon: 4.5, depot: 1600, honoraires: 700, dpe: 'G' };
  const r = B.analyserBail(l, lyon, enc, { revenus: 2000 }, ctx2);
  proche(r.plafond.loyer, 672, 0.01); assert.equal(r.plafond.exact, true); assert.equal(r.bloquants, 4); assert.equal(r.preavis, 1); assert.equal(r.depotMax, 800);
  proche(r.honorairesMax, (10.09 + 3.03) * 40, 0.01); proche(r.effort, 43, 0.01);
  proche(B.plafondLegal(enc, { ...l, annee: null }).loyer, 720, 0.01);
  proche(B.plafondLegal(enc, { ...l, annee: null, meuble: true }).loyer, 816, 0.01);
  assert.equal(B.plafondLegal(null, l), null);
  assert.equal(B.analyserBail({ ...l, dpe: 'C', depot: null, honoraires: null, loyer: 640 }, { ...lyon, tendue: 0 }, null, {}, ctx2).preavis, 3);
});

test('bonne affaire : trois examens obligatoires, même pour habiter', () => {
  const f = { taux: 3.3 }, a = (prix, fin = f, x = {}) => analyser({ ...offre, loyer: 1100, prix, ...x }, fin, est, ctx), etats = (r) => r.examens.map((x) => x.etat).join();
  const bon = a(165000);
  assert.equal(etats(bon), 'ok,ok,ok'); assert.equal(bon.affaire.court, 'Bonne affaire');
  assert.equal(a(165000, {}).affaire.court, 'Taux à obtenir', 'sans devis, pas de feu vert');
  assert.equal(a(165000, { taux: 4.2 }).examens[1].etat, 'non');
  assert.equal(a(204000).examens[0].etat, 'presque'); assert.notEqual(a(204000).affaire.feu, 'vert');
  assert.equal(a(230000).affaire.court, 'Pas une affaire');
  assert.equal(a(165000, { ...f, mensMax: 300 }).affaire.court, 'Hors budget');
  assert.equal(a(165000, f, { loyer: 500 }).examens[2].etat, 'non', 'un bon prix ne suffit pas si louer reste moins cher');
  const r = a(204000); assert.ok(r.plafond <= 204000 * 0.9);
});
test('prix à viser : la plus basse des trois limites', () => {
  const e = { prix: 156000, prixMax: 170000, cible: 900 }, p = { but: 'habiter', type: 'app', surface: 60 }, v = L.viser(e, dijon, p, {}, ctx2);
  assert.ok(v.prix <= 156000 * 0.9 && v.prix <= v.seuil);
  assert.equal(L.viser({ ...e, prixMax: 50000 }, dijon, p, {}, ctx2).raison, 'budget');
});

// --- baromètre
const A2 = await import('../site/js/analyse.js'), PJ = await import('../site/js/projet.js');
const indiceTest = ['2024-T3', '2024-T4', '2025-T1', '2025-T2', '2025-T3', '2025-T4', '2026-T1', '2026-T2', '2026-T3'].map((q, i) => [q, 100 + i]);
test('prix ramené à aujourd’hui par l’indice officiel', () => {
  proche(A2.facteurActuel(indiceTest, '2026-06-30'), 108 / 105.5, 1e-9);             // 2025-T3 à 2026-T2, puis 2026-T3
  proche(A2.facteurActuel(indiceTest, '2026-06-30', 4), 104 / 101.5, 1e-9);          // même mesure un an plus tôt
  assert.equal(A2.facteurActuel(null, '2026-06-30'), 1); assert.equal(A2.facteurActuel(indiceTest, '2030-01-01'), 1);
  const c = [{ code: '21231', nom: 'Dijon', pop: 1, pa: 2712, pm: null }];
  PJ.completerVilles(c, { indices: { app: indiceTest }, dvfFin: '2026-06-30' }); assert.equal(c[0].pa, Math.round(2712 * 108 / 105.5)); assert.equal(c[0].pm, null);
});
test('baromètre : le curseur change de zone exactement avec l’avis', () => {
  for (const [b, p] of [[60, 0], [50, 0], [25, 25], [10, 50], [0, 75], [-20, 100], [-40, 100]]) proche(L.position(b), p, 1e-9);
  let avant = 101; for (let b = -30; b <= 60; b += 0.5) { const p = L.position(b); assert.ok(p <= avant); avant = p; }
  const zone = { oui: 75, nego: 50, affaire: 25, non: 0 };
  for (const b of [-5, 3, 12, 24, 30]) { const p = L.position(b), z = zone[L.avisDe(b)]; assert.ok(p >= z && p <= z + 25); }
});
test('baromètre : un an plus tôt, taux plus bas et prix égal rendaient l’achat plus facile', () => {
  const m = { ...meta2, indices: { app: indiceTest.map(([q]) => [q, 100]) }, dvfFin: '2026-06-30' }, b = L.barometre({ ...dijon, e1a: 0 }, L.USAGES[0], {}, { regles: regles2, meta: m });
  proche(b.avant.pm2, dijon.pa, 0.01); assert.ok(b.avant.taux < meta2.taux.at(-1)[1]); assert.ok(b.avant.baisse < b.baisse); assert.equal(b.sens, -1);
  assert.equal(L.barometre({ ...dijon, e1a: null }, L.USAGES[0], {}, ctx2).avant, null); assert.equal(L.barometre({ ...dijon, pa: null }, L.USAGES[0], {}, ctx2), null);
});

test('loyer selon la surface : décroît au m², retrouve les loyers publiés', () => {
  const m = (s) => A2.loyerM2(dijon, 'app', 2, s);
  proche(m(37), dijon.lp, 1e-9); proche(m(72), dijon.lg, 1e-9); assert.ok(m(20) > m(37) && m(37) > m(60) && m(60) > m(90));
  assert.equal(m(8), m(18)); assert.equal(A2.loyerM2({ la: 12 }, 'app', 2, 40), 12); assert.equal(A2.loyerM2(dijon, 'mai', 4, 90), dijon.lm);
});
test('prix des studios : écart mesuré dans la ville, 15 % à défaut, jamais de rabais', () => {
  assert.equal(L.prixMedian({ pa: 2000, pt: 120 }, 'app', 25), 2400); assert.equal(L.prixMedian({ pa: 2000 }, 'app', 25), 2300);
  assert.equal(L.prixMedian({ pa: 2000, pt: 90 }, 'app', 25), 2000); assert.equal(L.prixMedian({ pa: 2000, pt: 120 }, 'app', 45), 2000);
});

// --- vrai prix et rentabilité locative
const V = await import('../site/js/valeur.js');
const meta3 = { ...meta2, valeur: { loyer: [['2026-T3', 125]], revenu: [['2026-T3', 104]] } }, ctx3 = { regles: regles2, meta: meta3 };
test('prix raisonnable : la fourchette garde les deux repères du milieu', () => {
  const j = V.justePrix({ ...dijon, rev: 25140 }, L.USAGES[0], ctx3), m = j.reperes.map((x) => x.m2);
  assert.equal(m.length, 4); assert.deepEqual(m, [...m].sort((a, b) => a - b)); assert.deepEqual([j.bas, j.haut], [m[1], m[2]]);
  proche(j.reperes.find((x) => x.cle === 'ocde-loyer').m2, dijon.pa / 1.25, 0.01);
  const riche = V.justePrix({ ...dijon, rev: 40000 }, L.USAGES[0], ctx3), r = (x) => x.reperes.find((y) => y.cle === 'revenu').m2;
  assert.ok(r(riche) > r(j) * 1.4);
  assert.equal(j.ecart > 0, dijon.pa > j.haut);
  assert.equal(V.justePrix({ ...dijon, pa: null }, L.USAGES[0], ctx3), null);
  assert.equal(V.justePrix({ ...dijon }, L.USAGES[0], { regles: regles2, meta: meta2 }), null);   // un seul repère ne fait pas une fourchette
});
test('acheter pour louer : chaque levier affiché rend vraiment le projet rentable', () => {
  const o = { type: 'app', surface: 45, pieces: 2 }, r = V.rentabilite(o, {}, dijon, ctx3);
  assert.equal(r.passe, false); assert.ok(r.reste < 0);
  assert.ok(V.rentabilite({ ...o, prix: r.prixMax - 300 }, {}, dijon, ctx3).passe);
  assert.ok(!V.rentabilite({ ...o, prix: r.prixMax + 2000 }, {}, dijon, ctx3).passe);
  assert.ok(V.rentabilite({ ...o, loyer: Math.ceil(r.loyerMin) + 1 }, {}, dijon, ctx3).passe);
  assert.ok(V.rentabilite(o, { apport: Math.ceil(r.apportMin) + 100 }, dijon, ctx3).passe);
  if (r.tauxMax != null) assert.ok(V.rentabilite(o, { taux: r.tauxMax - 0.02 }, dijon, ctx3).passe);
  const b = V.rentabilite({ ...o, prix: 60000 }, {}, dijon, ctx3);
  assert.equal(b.feu, 'vert'); assert.ok(b.tauxMax > b.H.taux);
  assert.equal(V.rentabilite({ type: 'app' }, {}, dijon, ctx3), null);
});
test('louer ou acheter au mois', () => {
  const d = V.duel(dijon, { type: 'app', surface: 45, pieces: 2 }, {}, ctx3);
  proche(d.louer, 45 * A2.loyerM2(dijon, 'app', 2, 45), 5); proche(d.ecart, d.acheter - d.louer, 1e-9); assert.ok(d.interets > 0);
});

test('taux seuil : gagnant juste en dessous, perdant juste au-dessus', () => {
  const u = L.USAGES[0], t = V.tauxSeuil(dijon, u, 0, ctx3);
  assert.ok(L.seuil(dijon, u, { taux: t }, ctx3) >= dijon.pa * u.surface * 0.99); assert.ok(L.seuil(dijon, u, { taux: t + 0.15 }, ctx3) < dijon.pa * u.surface);
  assert.ok(V.tauxSeuil(dijon, u, 10, ctx3) > t);
  assert.ok(V.tauxSeuil(dijon, { ...L.USAGES[2], but: 'gain' }, 0, ctx3) > (V.tauxSeuil(dijon, L.USAGES[2], 0, ctx3) ?? 0));
  assert.equal(V.tauxSeuil({ ...dijon, pa: null }, u, 0, ctx3), undefined); assert.equal(V.tauxSeuil({ ...dijon, pa: 20000 }, L.USAGES[2], 0, ctx3), null);
});
test('relecture en direct : seuls les points plus récents et plausibles entrent', async () => {
  const { completer } = await import('../site/js/donnees.js'), s = [['2026-09', 3.33], ['2026-10', 3.38]];
  assert.equal(completer(s, [['2026-10', 3.4], ['2026-11', 3.41], ['2026-12', 9], ['2027-01', NaN]]), 1);
  assert.deepEqual(s.at(-1), ['2026-11', 3.41]);
});

// --- chasse aux bonnes affaires
const C = await import('../site/js/chasse.js');
test('part des ventes sous un prix', () => {
  const q = Array.from({ length: 19 }, (_, i) => 1000 + i * 100);      // 5 %, 10 %... 95 %
  proche(C.partSous(q, 1900), 50, 0.01); proche(C.partSous(q, 1050), 7.5, 0.01); assert.equal(C.partSous(q, 600), 0); assert.ok(C.partSous(q, 9000) > 95);
  assert.equal(C.partSous(null, 1000), null); assert.equal(C.mediane(q), 1900); assert.match(C.surX(12.5), /sur 8$/);
});
test('annonce de vente collée', () => {
  const r = C.lireAnnonce("Appartement 3 pièces 61 m²\n21000 Dijon (Port du Canal)\n123\u202f000 €\n2 016 €/m²\nDPE : D\nCharges de copropriété : 1 450 €/an\nTaxe foncière 1 100 €\nBalcon de 6 m². Honoraires 5 000 € inclus. Construit en 1974. 12 rue de Longvic");
  assert.deepEqual(r, { prix: 123000, copro: 1450, taxeFonciere: 1100, surface: 61, pieces: 3, dpe: 'D', type: 'app', annee: 1974, cp: '21000', ville: 'Dijon', rue: '12 rue de Longvic' });
  const m = C.lireAnnonce('Maison 5 pièces 105m2 terrain de 450 m² - Chenôve 21300. Prix : 239.000 € honoraires charge vendeur. Classe énergie E');
  assert.equal(m.type, 'mai'); assert.equal(m.surface, 105); assert.equal(m.terrain, 450); assert.equal(m.prix, 239000); assert.equal(m.ville, 'Chenôve');
  assert.equal(C.lireAnnonce('Box fermé à vendre 21000 Dijon 17 500 €').type, 'gar'); assert.deepEqual(C.lireAnnonce('bonjour'), {});
});
test('annonce de location collée : loyer ramené hors charges', () => {
  const r = C.lireAnnonce('Appartement T2 40,5 m² meublé\nLyon 69003\n850 € CC\ndont 60 € de charges\nDépôt de garantie 1 580 €\nHonoraires charge locataire : 525 €\nClasse énergie : C', true);
  assert.equal(r.loyer, 790); assert.equal(r.charges, 60); assert.equal(r.depot, 1580); assert.equal(r.honoraires, 525); assert.equal(r.bail, 'meuble'); assert.equal(r.surface, 40.5);
});
test('déclencheur : au taux annoncé, le prix courant devient gagnant', () => {
  const u = L.USAGES[0], prix = dijon.pa * u.surface, d = L.declencheur(dijon, u, prix, {}, ctx2);
  if (d.seul != null) assert.ok(L.seuil(dijon, u, { taux: d.seul }, ctx2) >= prix * 0.995);
  const [r, t] = L.declencheur(dijon, u, prix, {}, ctx2).avec ?? [null]; if (r) assert.ok(L.seuil(dijon, u, { taux: t }, ctx2) >= prix * (1 - r / 100) * 0.995);
  assert.ok(d.seul != null || d.avec);
});
