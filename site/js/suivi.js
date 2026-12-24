// Première page : le taux, puis chaque ville suivie. Tout ce qui sert à savoir si c'est le moment, et rien d'autre.
import { h, eur, nb, pct, evo, periode, memoire, champ, choix, suggestions, montants, table } from './ui.js';
import { D, chercherCommune, marche, serieCommune, strategies, tauxEnDirect, relire, collecteNeuve } from './donnees.js';
import { mensualite } from './finance.js';
import { loyerM2 } from './analyse.js';
import { AVIS, GARAGE, SUIVIES, USAGES, barometre, evolution, occasion, position, tendanceTaux } from './local.js';
import { duel, justePrix } from './valeur.js';
import { fin } from './offre.js';
import { barometreVille, courbe, fourchette, tendance } from './graphiques.js';
import { fraicheur } from './fraicheur.js';
import { historique, lePrixOuLeTaux, lesConseils, leNational, pts, taux2 } from './marche.js';

const CATEGORIES = [['louer', 'Louer un appartement'], ['vivre-app', 'Acheter un appartement'], ['vivre-mai', 'Acheter une maison'], ['garage', 'Acheter un garage']];
/** Surfaces affichées pour une location, en plus de celle de « Mes infos ». */
export const TAILLES = [35, 55, 60];
const MAX = 6, S = {};
const garder = () => memoire.ecrire('suivies', { ...S });
const rond = (x) => Math.floor(x / 10) * 10;
/** Le repère d'une ville ne dépend pas de votre épargne : 10 % d'apport pour tout le monde. */
const NEUTRE = () => ({ taux: fin.taux, annees: fin.annees, tmi: fin.tmi });

export const heure = (iso) => new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

/** Montants empruntés montrés en tête de page. */
const EMPRUNTS = [100000, 200000, 300000];
function carteTaux() {
  const t = D.meta.taux, a = t.at(-1), an = t.at(-13), j = tendanceTaux(D.meta.jour), m = (c, x) => mensualite(c, x, 300);
  const ecart = (c) => { const d = m(c, a[1]) - m(c, an[1]); return Math.abs(d) < 0.5 ? '=' : `${d > 0 ? '+' : '−'}${eur(Math.abs(d))}`; };
  return h('section', { class: 'bloc baro' }, h('div', { class: 'baro-tete' }, h('h2', {}, 'Taux moyen des crédits'), h('p', { class: 'chiffre' }, taux2(a[1]))),
    h('p', {}, `Crédits immobiliers signés en France en ${periode(a[0])}, hors assurance : ${pts(a[1] - an[1])} en un an.`),
    tendance(t.slice(-37), `Taux moyen des crédits sur trois ans, de ${taux2(t.slice(-37)[0][1])} à ${taux2(a[1])}`, taux2),
    h('h3', {}, 'La part de la banque, sur 25 ans'),
    table(['Emprunt', '#Intérêts', '#Par mois', '#Sur un an'], EMPRUNTS.map((c) => h('tr', {}, h('td', {}, eur(c)), h('td', { class: 'n' }, h('strong', {}, eur(m(c, a[1]) * 300 - c))), h('td', { class: 'n' }, eur(m(c, a[1]))), h('td', { class: 'n' }, ecart(c))))),
    h('p', { class: 'doux' }, '« Sur un an » : écart de mensualité avec le taux d’il y a un an. Hors assurance.'),
    j && h('p', {}, h('strong', {}, j.sens > 0 ? 'Une détente se dessine. ' : j.sens < 0 ? 'Une hausse se dessine. ' : 'Pas de mouvement net en vue. '), `Les États de la zone euro empruntent à ${taux2(j.taux)} au ${periode(j.date)}, ${pts(j.d)} en trois mois. Les banques suivent en général, avec retard.`));
}

const PAUSE = 15 * 6e4;
let rafraichir = null, dernier = Date.now();
function veiller(f) {
  const premiere = !rafraichir; rafraichir = f; dernier = Date.now();
  if (!premiere) return;
  const tenter = () => { if (document.visibilityState === 'visible' && Date.now() - dernier >= PAUSE) { dernier = Date.now(); rafraichir(); } };
  document.addEventListener('visibilitychange', tenter); setInterval(tenter, 6e4);
}

export function vueSuivi() {
  Object.assign(S, { villes: [...SUIVIES], horizon: '8', garages: {}, baro: 'louer', ...memoire.lire('suivies', {}) });
  if (!CATEGORIES.some(([k]) => k === S.baro)) S.baro = 'louer';
  const ctx = { regles: D.regles, meta: D.meta }, zone = h('section', { class: 'barometres' }), suite = h('div', { class: 'resultats' }), credit = h('div', {}, carteTaux()), frais = h('p', { class: 'doux', role: 'status' }), P = memoire.lire('projet', {});
  const retirer = (c) => h('button', { type: 'button', class: 'lien', 'aria-label': `Ne plus suivre ${c.nom}`, onclick: () => { S.villes = S.villes.filter((x) => x !== c.code); garder(); dessiner(); } }, 'Retirer');
  const tete = (c, chiffre) => h('div', { class: 'baro-tete' }, h('h2', {}, h('a', { href: `#villes/${c.code}` }, c.nom)), h('p', { class: 'chiffre' }, chiffre));
  const vide = (c, texte) => h('section', { class: 'bloc baro' }, tete(c, '–'), h('p', { class: 'doux' }, texte), retirer(c));

  // --- louer pour y vivre
  function cadranLouer(c) {
    const voulue = P.surface > 0 && !TAILLES.includes(P.surface) ? [P.surface] : [], irl = D.meta.irl;
    const l = [...TAILLES, ...voulue].sort((a, b) => a - b).map((m) => { const pieces = m <= 50 ? 2 : 3; return { m, m2: loyerM2(c, 'app', pieces, m), d: duel(c, { type: 'app', surface: m, pieces }, NEUTRE(), ctx) }; });
    if (!l[0].m2) return vide(c, 'Pas de loyer publié pour cette ville.');
    const ref = l.find((x) => x.m === (voulue[0] ?? TAILLES.at(-1))), ecart = ref.d?.ecart ?? 0, loyer = (x) => x.m2 * x.m;
    return h('section', { class: 'bloc baro' }, h('div', { class: 'baro-tete' }, h('h2', {}, h('a', { href: `#villes/${c.code}` }, c.nom)), h('span', { class: 'doux' }, 'loyer par mois, charges comprises')),
      h('div', { class: 'tailles' }, montants(l.map((x) => [`${nb(x.m)} m²`, eur(loyer(x)), x.d ? `acheter : ${eur(x.d.acheter)}` : `${eur(x.m2)}/m²`, x === ref && voulue.length ? 'phare' : null]))),
      ecart > 0 && h('p', {}, h('strong', {}, `Louer ${nb(ref.m)} m² coûte ${eur(ecart)} de moins par mois que l'acheter.`), ` Mis de côté, cela fait ${eur(Math.round(ecart * 36 / 100) * 100)} d'apport en trois ans.`),
      ecart < 0 && h('p', {}, h('strong', {}, `Acheter ${nb(ref.m)} m² coûte moins cher par mois que le louer.`), ' Regardez « Acheter un appartement ».'),
      h('p', { class: 'doux' }, [c.enc ? 'Loyers plafonnés par la loi, quartier par quartier.' : 'Pas de plafond légal de loyer ici.', c.tendue ? 'Zone tendue : un mois de préavis pour partir.' : 'Préavis de trois mois en location vide.', irl?.length > 4 && `Une hausse de loyer en cours de bail ne peut pas dépasser ${pct(100 * (irl.at(-1)[1] / irl.at(-5)[1] - 1), 2)}.`].filter(Boolean).join(' ')),
      h('div', { class: 'actions' }, h('a', { href: '#louer', onclick: () => memoire.ecrire('projet', { ...memoire.lire('projet', {}), code: c.code, nom: `${c.nom} (${c.dep})` }) }, 'Trouver une location'), retirer(c)));
  }

  // --- acheter un appartement ou une maison
  function cadranAcheter(c, u) {
    const b = barometre(c, u, NEUTRE(), ctx, +S.horizon), va = b?.avant;
    if (!b) return vide(c, 'Pas assez de ventes publiées ici pour un baromètre fiable.');
    const j = justePrix(c, u, ctx, +S.horizon), manque = (v) => Math.round(v) > 0 ? `il manquait ${pct(v, 0)}` : 'le compte y était';
    return h('section', { class: 'bloc baro' }, tete(c, `${eur(b.pm2)}/m²`),
      h('p', { class: 'baro-avis' }, h('strong', {}, AVIS[b.avis].titre), h('span', { class: 'doux' }, 'prix estimé')), barometreVille(b, `${c.nom} : ${AVIS[b.avis].titre}`),
      h('p', {}, h('strong', {}, b.baisse > 0 ? `À viser : ${eur(rond(b.seuilM2))}/m² ou moins` : 'Déjà sous le prix à viser'), b.baisse > 0 ? `, soit ${pct(b.baisse, 0)} de moins.` : '.'),
      va && h('p', { class: 'doux' }, `Il y a un an, ${manque(va.baisse)} : `, b.sens > 0 ? 'le bon moment se rapproche.' : b.sens < 0 ? 'le bon moment s’éloigne.' : 'peu de changement.'),
      j && h('h3', {}, 'Combien ça devrait coûter'), j && fourchette(j),
      j && h('p', {}, h('strong', {}, `Entre ${eur(rond(j.bas))} et ${eur(rond(j.haut))}/m².`), ' ', j.ecart > 0.5 ? `Le prix actuel est ${pct(j.ecart, 0)} trop haut.` : j.ecart < -0.5 ? `Le prix actuel est ${pct(-j.ecart, 0)} sous la fourchette.` : 'Le prix actuel est dans la fourchette.'),
      j && h('details', {}, h('summary', {}, "D'où vient cette fourchette"), h('ul', { class: 'leviers' }, j.reperes.map((r) => h('li', {}, h('strong', {}, `${r.nom} : ${eur(rond(r.m2))}/m²`), h('span', {}, `${r.texte[0].toUpperCase()}${r.texte.slice(1)}.`)))), h('p', { class: 'doux' }, 'Aucun ne vient d’un vendeur ou d’une agence. La fourchette garde les deux repères du milieu. Les repères de l’OCDE valent pour la France entière : ils supposent que la ville suit le pays.')),
      h('div', { class: 'actions' }, h('a', { href: '#offre', onclick: () => memoire.ecrire('projet', { ...memoire.lire('projet', {}), code: c.code, nom: `${c.nom} (${c.dep})`, type: u.type, but: 'habiter', pm2: null }) }, 'Trouver à ce prix'), retirer(c)));
  }

  // --- acheter un garage
  function cadranGarage(c) {
    const o = occasion(c, USAGES[3], NEUTRE(), ctx, { loyerGar: S.garages[c.code] });
    if (!o) return vide(c, 'Pas assez de garages vendus seuls pour un prix fiable.');
    let t; const change = () => { garder(); clearTimeout(t); t = setTimeout(dessiner, 900); };
    return h('section', { class: 'bloc baro' }, tete(c, eur(o.pm2)),
      h('p', { class: 'baro-avis' }, h('strong', {}, o.avis ? AVIS[o.avis].titre : 'Dépend du loyer'), h('span', { class: 'doux' }, `${nb(c.ng)} ventes en un an, ${evo(c.e1g)}`)),
      o.avis && barometreVille({ position: position(o.baisse) }, `${c.nom} : ${AVIS[o.avis].titre}`),
      h('p', {}, o.avis ? h('strong', {}, `À viser : ${eur(Math.floor(o.seuil / 100) * 100)} ou moins.`) : h('strong', {}, `Il doit se louer ${eur(o.loyerCible)} par mois`), o.avis ? '' : ` pour rapporter ${GARAGE.cible} % net.`),
      champ(S.garages, c.code, 'Loyer relevé sur 5 annonces', { unite: '€/mois', aide: 'aucune source publique ne le donne' }, change),
      h('div', { class: 'actions' }, h('a', { href: '#offre/garage', onclick: () => { const g = memoire.lire('garage', {}); if (g.code !== c.code) memoire.ecrire('garage', { adresse: `${c.nom} (${c.dep})`, code: c.code, loyer: S.garages[c.code] ?? null }); else if (S.garages[c.code]) memoire.ecrire('garage', { ...g, loyer: S.garages[c.code] }); } }, 'Analyser un garage'), retirer(c)));
  }

  const ajouter = () => S.villes.length >= MAX ? h('p', { class: 'doux' }, `${MAX} villes au plus : retirez-en une pour en ajouter une autre.`)
    : suggestions('Ajouter une ville', '', async (q) => chercherCommune(q), (x) => { if (x && !S.villes.includes(x.code)) { S.villes = [...S.villes, x.code]; garder(); dessiner(); } }, { exemple: 'Nom ou code postal' });

  function dessiner() {
    const u = USAGES.find((x) => x.cle === S.baro), l = S.villes.map((x) => D.parCode.get(x)).filter(Boolean), acheter = u && u.type !== 'gar';
    zone.replaceChildren(...[
      h('div', { class: 'quatre' }, choix(S, 'baro', 'Que voulez-vous suivre ?', CATEGORIES, () => { garder(); dessiner(); })),
      l.length ? h('div', { class: 'grille2' }, l.map((c) => (!u ? cadranLouer(c) : acheter ? cadranAcheter(c, u) : cadranGarage(c)))) : h('p', {}, 'Aucune ville suivie. Ajoutez la première.'),
      ajouter(),
      acheter && choix(S, 'horizon', 'Si j’achète, je compte rester', [['5', '5 ans'], ['8', '8 ans'], ['12', '12 ans'], ['20', '20 ans']], () => { garder(); dessiner(); }),
      h('p', { class: 'doux' }, !u ? `Loyers d'annonce estimés par l'ANIL. Achat : crédit, charges et taxe foncière, avec 10 % d'apport. Une partie du crédit rembourse votre bien, d'où le baromètre d'achat, qui compte tout.` : acheter ? `Curseur jaune : aujourd'hui. Repère vide : il y a un an. Prix ramenés au ${periode(D.meta.indices.ensemble.at(-1)[0])}, dernier indice publié.` : 'Prix médian des garages et parkings vendus seuls. Quelques caves peuvent s’y glisser.')].filter(Boolean));
    tracer(u, l, acheter);
  }

  let tour = 0;
  async function tracer(u, l, acheter) {
    const ici = ++tour;
    if (!acheter || !l.length) { suite.replaceChildren(); return; }
    const series = await Promise.all(l.map((c) => serieCommune(c.code).catch(() => null)));
    if (ici !== tour) return;
    suite.replaceChildren(h('section', {}, h('h2', {}, "L'évolution des prix"), h('p', {}, 'Quand le prix constaté passe sous le prix à viser, c’est le moment.'), h('div', { class: 'grille2' }, l.map((c, i) => {
      const e = evolution(c, u, series[i]?.[u.type]?.t, NEUTRE(), ctx, +S.horizon);
      return h('div', {}, h('h3', {}, c.nom), e?.length > 1 ? courbe([{ nom: 'Prix constaté', classe: 'bleu', points: e.map((x) => [x[0], x[1]]) }, { nom: 'Prix à viser', classe: 'orange', points: e.map((x) => [x[0], x[2]]) }], { titre: `Prix constaté et prix à viser à ${c.nom}`, format: (x) => `${nb(x)} €`, zero: true }) : h('p', { class: 'doux' }, 'Pas assez de ventes pour tracer une évolution fiable.'));
    }))));
  }
  dessiner();
  const national = h('div', { class: 'resultats' });
  Promise.all([marche(), strategies().catch(() => null)]).then(([m, s]) => { if (!m) throw new Error('absent'); const prix = lePrixOuLeTaux(m), test = lesConseils(s); if (test) prix.append(test); national.replaceChildren(prix, leNational(m), historique(m)); }).catch((e) => { console.error(e); national.replaceChildren(h('p', { class: 'erreur' }, 'Les séries nationales ne se chargent pas. Rechargez la page.')); });
  const vieux = (Date.now() - Date.parse(D.meta.genere)) / 36e5;
  const dire = (r) => {
    const lus = r ? [r.lu && 'crédits', r.jourLu && 'États'].filter(Boolean).join(' et ') : '';
    frais.replaceChildren(lus ? `Taux (${lus}) relus en direct à ${r.quand.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}. ` : '', `${lus ? 'Le reste vérifié' : 'Vérifié'} le ${heure(D.meta.genere)} auprès de `, h('a', { href: '#donnees' }, `${D.meta.sources.length} sources publiques`), ' : BCE, INSEE, notaires, ventes de l’État, ANIL, OCDE. Relecture programmée toutes les 2 heures.');
  };
  // Les taux bougent entre deux collectes : on les relit à chaque ouverture. Sans réponse, les chiffres déjà affichés restent bons.
  const poser = (r) => { dire(r); if (r.ajouts) { credit.replaceChildren(carteTaux()); dessiner(); } };
  dire(null);
  tauxEnDirect().then(poser);
  // Page laissée ouverte ou application rouverte : on relit au plus toutes les 15 minutes.
  veiller(() => { if (!frais.isConnected) return; collecteNeuve().then((x) => { if (x) location.reload(); }).catch(() => {}); relire().then(poser); });
  return [h('section', { class: 'entete' }, h('h1', {}, 'Est-ce le bon moment ?'), frais, vieux > 48 && h('p', { class: 'erreur' }, `La mise à jour automatique est en retard de ${nb(vieux / 24)} jours. Les prix changent lentement, mais vérifiez avant de signer.`)), credit, zone, suite, national, fraicheur()];
}
