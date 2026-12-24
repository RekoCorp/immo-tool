// Première page : le taux, puis chaque ville suivie. Tout ce qui sert à savoir si c'est le moment, et rien d'autre.
import { h, eur, nb, pct, evo, periode, memoire, champ, choix, suggestions, table, montants } from './ui.js';
import { D, chercherCommune, marche, serieCommune, seuils, tauxEnDirect } from './donnees.js';
import { mensualite } from './finance.js';
import { loyerM2 } from './analyse.js';
import { AVIS, GARAGE, HORIZON, SUIVIES, USAGES, barometre, declencheur, evolution, occasion, position, tendanceTaux } from './local.js';
import { duel, justePrix, tauxSeuil } from './valeur.js';
import { fin } from './offre.js';
import { bandesTaux, barometreVille, courbe, fourchette, tendance } from './graphiques.js';
import { historique, leNational, pts, taux2 } from './marche.js';

const CATEGORIES = [['louer', 'Louer un appartement'], ['vivre-app', 'Acheter un appartement'], ['vivre-mai', 'Acheter une maison'], ['garage', 'Acheter un garage']];
/** Surfaces affichées pour une location, en plus de celle de « Mes infos ». */
export const TAILLES = [35, 55];
const MAX = 6, S = {};
const garder = () => memoire.ecrire('suivies', { ...S });
const rond = (x) => Math.floor(x / 10) * 10;
/** Le repère d'une ville ne dépend pas de votre épargne : 10 % d'apport pour tout le monde. */
const NEUTRE = () => ({ taux: fin.taux, annees: fin.annees, tmi: fin.tmi });

export const heure = (iso) => new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

function carteTaux() {
  const t = D.meta.taux, a = t.at(-1), an = t.at(-13), j = tendanceTaux(D.meta.jour), m = (x) => mensualite(100000, x, 300), dm = m(a[1]) - m(an[1]), part = m(a[1]) * 300 - 100000;
  return h('section', { class: 'bloc baro' }, h('div', { class: 'baro-tete' }, h('h2', {}, 'Taux moyen des crédits'), h('p', { class: 'chiffre' }, taux2(a[1]))),
    h('p', {}, `Crédits immobiliers signés en France en ${periode(a[0])}, hors assurance : ${pts(a[1] - an[1])} en un an.`),
    tendance(t.slice(-37), `Taux moyen des crédits sur trois ans, de ${taux2(t.slice(-37)[0][1])} à ${taux2(a[1])}`, taux2),
    h('p', {}, h('strong', {}, `La part de la banque : ${eur(part)}`), ` d'intérêts pour ${eur(100000)} empruntés sur 25 ans. Mensualité : ${eur(m(a[1]))}, ${Math.abs(dm) < 1 ? 'comme il y a un an' : `${eur(Math.abs(dm))} de ${dm > 0 ? 'plus' : 'moins'} qu'il y a un an`}.`),
    j && h('p', {}, h('strong', {}, j.sens > 0 ? 'Une détente se dessine. ' : j.sens < 0 ? 'Une hausse se dessine. ' : 'Pas de mouvement net en vue. '), `Les États de la zone euro empruntent à ${taux2(j.taux)} au ${periode(j.date)}, ${pts(j.d)} en trois mois. Les banques suivent en général, avec retard.`));
}

/** Le taux qu'il faudrait : la fourchette des grandes villes, puis chaque ville suivie. */
function carteSeuils(x, villes, ctx) {
  const t = D.meta.taux.at(-1)[1], G = [{ ...USAGES[0] }, { ...USAGES[2], but: 'gain' }], dit = (v) => v == null ? 'aucun' : v >= 8 ? 'tous' : taux2(v), plage = (r) => `entre ${taux2(Math.max(0, r.troisQuarts))} et ${taux2(r.quart)}`;
  const v = x?.habiter, g = x?.gain, seul = x?.louer?.marche?.parts.find(([a]) => a >= Math.round(t * 2) / 2)?.[1];
  return h('section', { class: 'bloc baro' }, h('h2', {}, 'À quel taux ça devient rentable'),
    v?.marche && g?.marche && bandesTaux([['Pour y vivre', v.marche], ['Pour louer', g.marche]], t),
    v?.marche && h('p', {}, h('strong', {}, `Acheter pour y vivre : ${plage(v.marche)}`), `, ou ${plage(v.nego)} en négociant 10 %.`),
    g?.marche && h('p', {}, h('strong', {}, `Acheter pour louer : ${plage(g.marche)}`), ', à long terme, en complétant chaque mois.'),
    h('details', {}, h('summary', {}, 'Mes villes et le détail'),
      villes.length > 0 && table(['Taux maximal', '#Y vivre', '#Négocié', '#Louer'], villes.map((c) => h('tr', {}, h('td', { class: 'long' }, c.nom), ...[[G[0], 0], [G[0], 10], [G[1], 0]].map(([u, r]) => { const y = tauxSeuil(c, u, r, ctx, +S.horizon); return h('td', { class: `n${y != null && y >= t ? ' baisse' : ''}` }, y === undefined ? '–' : dit(y)); })))),
      h('p', { class: 'doux' }, 'En vert : le taux actuel suffit déjà. « Négocié » : 10 % sous le prix courant.'),
      seul != null && h('p', {}, h('strong', {}, 'Un loyer qui paie tout, sans rien ajouter ?'), ` Au prix affiché et au taux actuel, c'est possible dans ${seul < 1 ? 'moins de 1' : nb(seul)} % des grandes villes. C'est le prix d'achat qui décide, plus que le taux.`),
      v?.marche && h('p', { class: 'doux' }, `Les fourchettes couvrent la moitié centrale des ${nb(v.marche.n)} villes de plus de 20 000 habitants. Pour y vivre : 60 m², mieux que louer en ${HORIZON} ans. Pour louer : 45 m², au moins 4 % de gain par an, revente dans 15 ans comprise. Apport de 10 %, prix et loyers à +1 % par an.`)));
}

export function vueSuivi() {
  Object.assign(S, { villes: [...SUIVIES], horizon: '8', garages: {}, baro: 'louer', ...memoire.lire('suivies', {}) });
  if (!CATEGORIES.some(([k]) => k === S.baro)) S.baro = 'louer';
  const ctx = { regles: D.regles, meta: D.meta }, zone = h('section', { class: 'barometres' }), suite = h('div', { class: 'resultats' }), credit = h('div', {}, carteTaux()), seuil = h('div'), frais = h('p', { class: 'doux', role: 'status' }), P = memoire.lire('projet', {});
  const retirer = (c) => h('button', { type: 'button', class: 'lien', 'aria-label': `Ne plus suivre ${c.nom}`, onclick: () => { S.villes = S.villes.filter((x) => x !== c.code); garder(); dessiner(); } }, 'Retirer');
  const tete = (c, chiffre) => h('div', { class: 'baro-tete' }, h('h2', {}, h('a', { href: `#villes/${c.code}` }, c.nom)), h('p', { class: 'chiffre' }, chiffre));
  const vide = (c, texte) => h('section', { class: 'bloc baro' }, tete(c, '–'), h('p', { class: 'doux' }, texte), retirer(c));

  // --- louer pour y vivre
  function cadranLouer(c) {
    const voulue = P.surface > 0 && !TAILLES.includes(P.surface) ? [P.surface] : [], irl = D.meta.irl;
    const l = [...TAILLES, ...voulue].sort((a, b) => a - b).map((m) => { const pieces = m <= 50 ? 2 : 3; return { m, m2: loyerM2(c, 'app', pieces, m), d: duel(c, { type: 'app', surface: m, pieces }, NEUTRE(), ctx) }; });
    if (!l[0].m2) return vide(c, 'Pas de loyer publié pour cette ville.');
    const ref = l.find((x) => x.m === (voulue[0] ?? TAILLES.at(-1))), ecart = ref.d?.ecart ?? 0, loyer = (x) => x.d?.louer ?? x.m2 * x.m;
    return h('section', { class: 'bloc baro' }, h('div', { class: 'baro-tete' }, h('h2', {}, h('a', { href: `#villes/${c.code}` }, c.nom)), h('span', { class: 'doux' }, 'charges comprises')),
      montants(l.map((x) => [`${nb(x.m)} m²`, `${eur(loyer(x))}/mois`, x.d ? `l'acheter : ${eur(x.d.acheter)}/mois` : `${eur(x.m2)}/m²`, x === ref && voulue.length ? 'phare' : null])),
      ecart > 0 && h('p', {}, h('strong', {}, `Louer ${nb(ref.m)} m² coûte ${eur(ecart)} de moins par mois que l'acheter.`), ` Mis de côté, cela fait ${eur(Math.round(ecart * 36 / 100) * 100)} d'apport en trois ans.`),
      ecart < 0 && h('p', {}, h('strong', {}, `Acheter ${nb(ref.m)} m² coûte moins cher par mois que le louer.`), ' Regardez « Acheter un appartement ».'),
      h('p', { class: 'doux' }, [c.enc ? 'Loyers plafonnés par la loi, quartier par quartier.' : 'Pas de plafond légal de loyer ici.', c.tendue ? 'Zone tendue : un mois de préavis pour partir.' : 'Préavis de trois mois en location vide.', irl?.length > 4 && `Une hausse de loyer en cours de bail ne peut pas dépasser ${pct(100 * (irl.at(-1)[1] / irl.at(-5)[1] - 1), 2)}.`].filter(Boolean).join(' ')),
      h('div', { class: 'actions' }, h('a', { href: '#louer', onclick: () => memoire.ecrire('projet', { ...memoire.lire('projet', {}), code: c.code, nom: `${c.nom} (${c.dep})` }) }, 'Trouver une location'), retirer(c)));
  }

  // --- acheter un appartement ou une maison
  function cadranAcheter(c, u) {
    const b = barometre(c, u, NEUTRE(), ctx, +S.horizon), va = b?.avant;
    if (!b) return vide(c, 'Pas assez de ventes publiées ici pour un baromètre fiable.');
    const j = justePrix(c, u, ctx, +S.horizon), x = declencheur(c, u, b.prix, NEUTRE(), ctx, +S.horizon), manque = (v) => Math.round(v) > 0 ? `il manquait ${pct(v, 0)}` : 'le compte y était';
    const declic = b.baisse <= 0 ? null : x.seul != null && x.actuel - x.seul <= 2.5 ? `un crédit à ${taux2(x.seul)}, sans baisse de prix` : x.avec ? `des prix ${x.avec[0]} % plus bas et un crédit à ${taux2(x.avec[1])}` : null;
    return h('section', { class: 'bloc baro' }, tete(c, `${eur(b.pm2)}/m²`),
      h('p', { class: 'baro-avis' }, h('strong', {}, AVIS[b.avis].titre), h('span', { class: 'doux' }, 'prix estimé')), barometreVille(b, `${c.nom} : ${AVIS[b.avis].titre}`),
      h('p', {}, h('strong', {}, b.baisse > 0 ? `À viser : ${eur(rond(b.seuilM2))}/m² ou moins` : 'Déjà sous le prix à viser'), b.baisse > 0 ? `, soit ${pct(b.baisse, 0)} de moins.` : '.', declic && ` Sinon, le déclencheur : ${declic}.`),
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

  let fr = null;
  function dessiner() {
    const u = USAGES.find((x) => x.cle === S.baro), l = S.villes.map((x) => D.parCode.get(x)).filter(Boolean), acheter = u && u.type !== 'gar';
    zone.replaceChildren(...[
      h('div', { class: 'quatre' }, choix(S, 'baro', 'Que voulez-vous suivre ?', CATEGORIES, () => { garder(); dessiner(); })),
      l.length ? h('div', { class: 'grille2' }, l.map((c) => (!u ? cadranLouer(c) : acheter ? cadranAcheter(c, u) : cadranGarage(c)))) : h('p', {}, 'Aucune ville suivie. Ajoutez la première.'),
      ajouter(),
      acheter && choix(S, 'horizon', 'Si j’achète, je compte rester', [['5', '5 ans'], ['8', '8 ans'], ['12', '12 ans'], ['20', '20 ans']], () => { garder(); dessiner(); }),
      h('p', { class: 'doux' }, !u ? `Loyers d'annonce estimés par l'ANIL. Achat : crédit, charges et taxe foncière, avec 10 % d'apport. Une partie du crédit rembourse votre bien, d'où le baromètre d'achat, qui compte tout.` : acheter ? `Curseur jaune : aujourd'hui. Repère vide : il y a un an. Prix ramenés au ${periode(D.meta.indices.ensemble.at(-1)[0])}, dernier indice publié.` : 'Prix médian des garages et parkings vendus seuls. Quelques caves peuvent s’y glisser.')].filter(Boolean));
    seuil.replaceChildren(carteSeuils(fr, l, ctx));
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
  marche().then((m) => { if (!m) throw new Error('absent'); national.replaceChildren(leNational(m), historique(m)); }).catch((e) => { console.error(e); national.replaceChildren(h('p', { class: 'erreur' }, 'Les séries nationales ne se chargent pas. Rechargez la page.')); });
  const vieux = (Date.now() - Date.parse(D.meta.genere)) / 36e5, dire = (direct) => frais.replaceChildren(direct ? 'Taux des crédits relu en direct à l’instant. ' : '', `${direct ? 'Le reste vérifié' : 'Vérifié'} le ${heure(D.meta.genere)} auprès de `, h('a', { href: '#donnees' }, `${D.meta.sources.length} sources publiques`), '.');
  dire(false);
  seuils().then((x) => { fr = x; dessiner(); }).catch(() => {});
  // Les taux bougent entre deux collectes : on les relit à chaque ouverture. Sans réponse, les chiffres déjà affichés restent bons.
  tauxEnDirect().then(({ lu, ajouts }) => { dire(lu); if (ajouts) { credit.replaceChildren(carteTaux()); dessiner(); } });
  return [h('section', { class: 'entete' }, h('h1', {}, 'Est-ce le bon moment ?'), frais, vieux > 48 && h('p', { class: 'erreur' }, `La mise à jour automatique est en retard de ${nb(vieux / 24)} jours. Les prix changent lentement, mais vérifiez avant de signer.`)), credit, seuil, zone, suite, national];
}
