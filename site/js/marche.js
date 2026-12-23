import { h, eur, nb, pct, evo, periode, memoire, champ, choix, coche, liste, suggestions, table, montants, externe } from './ui.js';
import { D, chercherCommune, marche, serieCommune } from './donnees.js';
import { jugerTaux } from './analyse.js';
import { AVIS, GARAGE, barometre, SUIVIES, USAGES, declencheur, evolution, occasion, viser, tendanceCredit, tendanceTaux } from './local.js';
import { fin, preparerOffre, TMI } from './offre.js';
import { evaluer, histoire, ouCaPasse } from './projet.js';
import { indicateurs, surfaceFinancable, prixSurRevenu, baisseEquivalente, scoreHistorique, epreuve, niveau } from './moment.js';
import { mensualite } from './finance.js';
import { barometreVille, courbe, jauge, tendance } from './graphiques.js';

const pts = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} point`;
const TEXTES = {
  prix: (i) => [evo(i.v), i.sens > 0 ? 'Les prix baissent : vous pouvez négocier.' : i.sens < 0 ? 'Les prix montent : les vendeurs cèdent moins.' : 'Les prix sont presque stables.'],
};

const P = { but: 'habiter', type: 'app', ...memoire.lire('projet', {}) };
const taux2 = (x) => pct(x, 2);
const duree = (mois) => { const a = Math.floor(mois / 12), m = mois % 12; return [a && `${a} an${a > 1 ? 's' : ''}`, m && `${m} mois`].filter(Boolean).join(' et '); };
const dansMois = (n) => { const d = new Date(); d.setMonth(d.getMonth() + n); return d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); };

const S = { villes: [...SUIVIES], horizon: '8', ...memoire.lire('suivies', {}) };
S.garages ??= {}; S.baro ??= 'vivre-app';
const APPORT = () => ({ apport: undefined, taux: fin.taux, annees: fin.annees, tmi: fin.tmi });   // le seuil d'une ville ne dépend pas de votre épargne
const COULEUR = { oui: 'vert', nego: 'vert', affaire: 'orange', non: 'neutre' };

/** Tout en haut : le taux moyen des crédits, qui vaut pour toutes les villes. */
function barometreTaux() {
  const t = D.meta.taux, a = t.at(-1), an = t.at(-13), j = tendanceTaux(D.meta.jour), m = (x) => mensualite(100000, x, 300), dm = m(a[1]) - m(an[1]);
  return h('section', { class: 'bloc baro' }, h('div', { class: 'baro-tete' }, h('h2', {}, 'Taux moyen des crédits'), h('p', { class: 'chiffre' }, taux2(a[1]))),
    h('p', {}, `Crédits immobiliers signés en France en ${periode(a[0])}, hors assurance : ${pts(a[1] - an[1])} en un an. Pour ${eur(100000)} sur 25 ans : ${eur(m(a[1]))} par mois, ${Math.abs(dm) < 1 ? 'comme il y a un an' : `${eur(Math.abs(dm))} de ${dm > 0 ? 'plus' : 'moins'} qu'il y a un an`}.`),
    tendance(t.slice(-37), `Taux moyen des crédits sur trois ans, de ${taux2(t.slice(-37)[0][1])} à ${taux2(a[1])}`, taux2),
    j && h('p', {}, h('strong', {}, j.sens > 0 ? 'Une détente se dessine. ' : j.sens < 0 ? 'Une hausse se dessine. ' : 'Pas de mouvement net en vue. '), `Les États de la zone euro empruntent à ${taux2(j.taux)} au ${periode(j.date)}, ${pts(j.d)} en trois mois. Les banques suivent en général, avec retard.`));
}

/** Première partie : est-ce le moment, dans les villes que je suis ? */
function villesSuivies() {
  const boite = h('div', { class: 'resultats' }), ctx = { regles: D.regles, meta: D.meta }, vue = { usage: 'vivre-app' };
  const garder = () => memoire.ecrire('suivies', S);
  const dessiner = () => {
    const horizon = +S.horizon, l = S.villes.map((code) => D.parCode.get(code)).filter(Boolean).map((c) => ({ c, r: USAGES.map((u) => ({ u, o: occasion(c, u, APPORT(), ctx, { loyerGar: S.garages[c.code], horizon }) })) }));
    const bons = l.flatMap(({ c, r }) => r.filter((x) => ['oui', 'nego'].includes(x.o?.avis)).map((x) => `${x.u.nom.toLowerCase()} à ${c.nom}`)), affaires = l.flatMap(({ c, r }) => r.filter((x) => x.o?.avis === 'affaire').map((x) => `${x.u.nom.toLowerCase()} à ${c.nom}`));
    const synthese = bons.length ? { t: 'Oui, sur certains biens', x: `Le bon prix est atteint ou négociable : ${bons.join(', ')}.`, f: 'vert' } : affaires.length ? { t: 'Seulement une bonne affaire', x: `Au prix courant, louer reste plus malin. Sous le prix à viser, l'achat devient gagnant pour : ${affaires.join(', ')}.`, f: 'orange' } : l.length ? { t: 'Pas maintenant', x: 'Au prix courant, louer coûte nettement moins cher. Gardez vos prix à viser : ils disent quand agir.', f: 'neutre' } : { t: 'Ajoutez une ville', x: 'Choisissez les villes à surveiller.', f: 'neutre' };
    boite.replaceChildren(...[barometres(l),
      h('section', { class: `verdict feu ${synthese.f}` }, h('h2', { class: 'titre-verdict' }, synthese.t), h('p', {}, synthese.x)),
      h('div', { class: 'grille2' }, l.map(({ c, r }) => ville(c, r))),
      l.length > 0 && h('p', {}, h('a', { class: 'suite', href: '#offre' }, 'Trouver une bonne affaire')),
      reglages(), graphique(l.map((x) => x.c))].filter(Boolean));
  };
  const cadran = (c) => {
    const u = USAGES.find((x) => x.cle === S.baro) ?? USAGES[0], b = barometre(c, u, APPORT(), ctx, +S.horizon), va = b?.avant, trou = (x) => Math.round(x) > 0 ? `il manque ${pct(x, 0)}` : 'le compte y est';
    if (!b) return h('section', { class: 'bloc baro' }, h('h2', {}, c.nom), h('p', { class: 'doux' }, 'Pas assez de ventes publiées ici pour un baromètre fiable.'));
    return h('section', { class: 'bloc baro' }, h('div', { class: 'baro-tete' }, h('h2', {}, c.nom), h('p', { class: 'chiffre' }, `${eur(b.pm2)}/m²`)),
      h('p', { class: 'baro-avis' }, h('strong', {}, AVIS[b.avis].titre), h('span', { class: 'doux' }, 'estimé')), barometreVille(b, `${c.nom} : ${AVIS[b.avis].titre}`),
      h('p', {}, b.baisse > 0 ? h('strong', {}, `À viser : ${eur(Math.floor(b.seuilM2 / 10) * 10)}/m² ou moins`) : h('strong', {}, 'Déjà sous le prix à viser'), b.baisse > 0 ? `, soit ${pct(b.baisse, 0)} de moins que le prix courant.` : '.'),
      va && h('p', { class: 'doux' }, `Il y a un an, ${trou(va.baisse).replace('manque', 'manquait').replace('y est', 'y était')} : `, b.sens > 0 ? 'le bon moment se rapproche.' : b.sens < 0 ? 'le bon moment s’éloigne.' : 'peu de changement.'));
  };
  const barometres = (l) => h('section', { class: 'barometres' }, barometreTaux(),
    l.length > 0 && h('div', { class: 'baro-choix' }, choix(S, 'baro', 'Baromètre des villes', [['vivre-app', 'Appartement'], ['vivre-mai', 'Maison'], ['louer-app', 'À louer']], () => { garder(); dessiner(); })),
    h('div', { class: 'grille2' }, l.map((x) => cadran(x.c))),
    h('p', { class: 'doux' }, `Curseur jaune : aujourd'hui. Repère vide : il y a un an. Tout est relu chaque nuit. Le taux des États change chaque jour ouvré, le crédit chaque mois, l'indice des prix chaque trimestre et les ventes deux fois par an. Prix estimés au ${periode(D.meta.indices.ensemble.at(-1)[0])}, dernier indice publié.`));
  const declic = (c, u, o) => { const d = declencheur(c, u, o.prix, APPORT(), ctx, +S.horizon); return d.seul != null && d.actuel - d.seul <= 2.5 ? `Déclencheur : un crédit à ${taux2(d.seul)}, sans baisse de prix.` : d.avec ? `Déclencheur : des prix ${d.avec[0]} % plus bas et un crédit à ${taux2(d.avec[1])}.` : 'Aucun déclencheur proche.'; };
  const ville = (c, r) => {
    const v = r[0].o, g = r[3].o;
    return h('section', { class: 'bloc ville' }, h('h2', {}, h('a', { href: `#villes/${c.code}` }, c.nom)),
      h('ul', { class: 'avis' }, r.filter((x) => x.o && x.u.type !== 'gar').map(({ u, o }) => h('li', { class: COULEUR[o.avis] }, h('strong', {}, u.nom), h('b', {}, AVIS[o.avis].titre), h('span', {}, `${eur(o.pm2)}/m² aujourd'hui. `, o.baisse > 0 ? h('em', {}, `À viser : ${eur(Math.floor(o.seuilM2 / 10) * 10)}/m² ou moins`) : h('em', {}, 'Déjà sous le prix à viser'), o.baisse > 0 && ` (${pct(-o.baisse, 0).replace('-', '−')}). `, o.baisse > 0 && declic(c, u, o)))),
        g && h('li', { class: COULEUR[g.avis] ?? 'neutre' }, h('strong', {}, 'Garage ou parking'), h('b', {}, g.avis ? AVIS[g.avis].titre : 'Dépend du loyer'), h('span', {}, `${eur(g.pm2)} en médiane. `, g.avis ? h('em', {}, `À viser : ${eur(Math.floor(g.seuil / 100) * 100)} ou moins`) : h('em', {}, `Il doit se louer ${eur(g.loyerCible)} par mois pour rapporter ${GARAGE.cible} % net`)))),
      v && h('p', { class: 'doux' }, `Pour ${USAGES[0].surface} m² : louer coûte environ ${eur(v.loyer / 0.9)} par mois, charges comprises. Acheter coûte ${eur(v.mens)} de crédit, plus ${eur((v.H.copro + v.H.taxeFonciere) / 12)} de charges et taxe foncière.`),
      h('p', { class: 'doux' }, `Appartements : ${evo(c.e1a)} sur un an, ${nb(c.na)} ventes${c.npa ? ` contre ${nb(c.npa)}` : ''}. Maisons : ${evo(c.e1m)}.`),
      h('button', { type: 'button', class: 'lien', onclick: () => { S.villes = S.villes.filter((x) => x !== c.code); garder(); dessiner(); } }, `Ne plus suivre ${c.nom}`));
  };
  const reglages = () => {
    let t; const change = () => { garder(); clearTimeout(t); t = setTimeout(dessiner, 900); };
    return h('details', {}, h('summary', {}, 'Villes suivies et réglages'), h('div', { class: 'champs' },
      suggestions('Suivre une autre ville', '', async (q) => chercherCommune(q), (x) => { if (x && !S.villes.includes(x.code)) { S.villes = [...S.villes, x.code].slice(-4); garder(); dessiner(); } }, { exemple: 'Nom ou code postal' }),
      choix(S, 'horizon', 'Je compte rester', [['5', '5 ans'], ['8', '8 ans'], ['12', '12 ans'], ['20', '20 ans']], () => { garder(); dessiner(); }),
      S.villes.map((code) => D.parCode.get(code)).filter((c) => c?.pg).map((c) => champ(S.garages, c.code, `Loyer d'un garage à ${c.nom}`, { unite: '€/mois', aide: 'relevé sur 5 annonces' }, change))),
      h('p', { class: 'doux' }, `« À viser » pour y vivre : prix où acheter bat la location au bout de ${S.horizon} ans, frais et revente compris, avec 10 % d'apport, des prix et des loyers à +1 % par an, une épargne placée à 2,5 %. Pour louer : prix où le loyer couvre crédit, charges et impôts. Aucune source publique ne donne le loyer des garages : c'est à vous de le relever.`));
  };
  const graphique = (villes) => {
    const zone = h('div'), sec = h('section', {}, h('h2', {}, 'La courbe à surveiller'), h('p', {}, 'Quand le prix constaté passe sous le prix à viser, c’est le moment d’acheter.'), choix(vue, 'usage', 'Type de bien', USAGES.filter((u) => u.type !== 'gar').map((u) => [u.cle, u.cle === 'vivre-app' ? 'Appartement' : u.cle === 'vivre-mai' ? 'Maison' : 'À louer']), () => tracer()), zone);
    const tracer = async () => {
      const u = USAGES.find((x) => x.cle === vue.usage), series = await Promise.all(villes.map((c) => serieCommune(c.code).catch(() => null)));
      zone.replaceChildren(h('div', { class: 'grille2' }, villes.map((c, i) => {
        const e = evolution(c, u, series[i]?.[u.type]?.t, APPORT(), ctx, +S.horizon);
        return h('div', {}, h('h3', {}, c.nom), e?.length > 1 ? courbe([{ nom: 'Prix constaté', classe: 'bleu', points: e.map((x) => [x[0], x[1]]) }, { nom: 'Prix à viser', classe: 'orange', points: e.map((x) => [x[0], x[2]]) }], { titre: `Prix constaté et prix à viser à ${c.nom}`, format: (x) => `${nb(x)} €`, zero: true }) : h('p', { class: 'doux' }, 'Pas assez de ventes pour tracer une évolution fiable.'));
      })), h('p', { class: 'doux' }, "Le prix à viser suit le taux moyen de chaque trimestre et le loyer actuel, ramené au passé avec l'indice officiel des loyers."));
    };
    tracer(); return sec;
  };
  dessiner();
  return boite;
}

/** Deuxième partie : ce qui va faire bouger ces prix à viser. */
function leNational(m) {
  const h0 = scoreHistorique(D.meta, m), s = h0.at(-1), n = niveau(s.score), an = h0.at(-13), ep = epreuve(h0, m), c = tendanceCredit(D.meta.taux), j = tendanceTaux(D.meta.jour), suivi = noter(s);
  const mot = (x) => x > 0 ? 'Pour vous' : x < 0 ? 'Contre vous' : 'Neutre', cl = (x) => x > 0 ? 'bon' : x < 0 ? 'attention' : 'neutre';
  const ligne = (sens, t, x, d) => h('li', { class: cl(sens) }, h('b', {}, mot(sens)), h('div', {}, h('strong', {}, t), h('span', {}, x), h('small', {}, periode(d))));
  const prix = indicateurs(D.meta, m).find((x) => x.cle === 'prix');
  return h('section', {}, h('h2', {}, 'Ce qui va faire bouger les prix à viser'), h('ul', { class: 'signaux' },
    ligne(c.sens, `Crédit : ${taux2(c.taux)}, ${pts(c.d)} en six mois`, c.sens < 0 ? "Le crédit se renchérit : le prix à viser baisse, soyez plus exigeant." : c.sens > 0 ? 'Le crédit baisse : le prix à viser remonte vers le marché.' : 'Le crédit est stable.', c.date),
    j && ligne(j.sens, `Taux à venir : ${pts(j.d)} en trois mois`, j.sens < 0 ? 'Les États empruntent plus cher. Les banques suivent en général avec quelques mois de retard.' : j.sens > 0 ? 'Les États empruntent moins cher : les crédits devraient suivre.' : 'Pas de mouvement net à attendre du côté des crédits.', j.date),
    ligne(prix.sens, `Prix en France : ${evo(prix.v)} sur un an`, TEXTES.prix(prix)[1], prix.date)),
    h('details', {}, h('summary', {}, `Score national : ${s.score} sur 100, ${n.nom.toLowerCase()}`), jauge(s.score, n), h('p', {}, `${an ? `Il était de ${an.score} il y a un an. ` : ''}Il mesure le pouvoir d'achat immobilier d'un ménage moyen pour 60 %, la négociation pour 20 % et le crédit pour 20 %.`), suivi && h('p', { class: 'doux' }, suivi),
      courbe([{ nom: 'Score', classe: 'bleu', points: h0.map((x) => [x.mois, x.score]) }], { titre: "Score d'opportunité national depuis 2000", format: (x) => nb(x), zero: true }),
      ep.haut != null && ep.bas != null && h('p', { class: 'doux' }, `Depuis 2000, après un score de 60 ou plus, les prix ont évolué de ${evo(ep.haut)} en 5 ans en moyenne, inflation déduite. Après un score sous 40 : ${evo(ep.bas)}. C'est un indice fondé sur deux cycles, pas une garantie.`)));
}

export function vueMarche() {
  const corps = h('div', { class: 'resultats', 'aria-live': 'polite' }, ), forme = h('form', { class: 'bloc', onsubmit: (e) => e.preventDefault() });
  let m = null, t;
  const national = h('div', { class: 'resultats' }, h('p', { class: 'attente' }, 'Chargement du marché national…'));
  const SANS = ['57', '67', '68', '976'], muette = () => { const c = P.code && D.parCode.get(P.code); return c && !(P.type === 'app' ? c.pa : c.pm); };
  const change = () => { memoire.ecrire('projet', P); memoire.ecrire('fin', fin); clearTimeout(t); t = setTimeout(() => m && montrer(corps, m), 300); };
  const dessiner = () => {
    const loc = P.but === 'louer';
    forme.replaceChildren(
      choix(P, 'but', 'Je veux', [['habiter', 'Y habiter'], ['louer', 'Louer']], () => { change(); dessiner(); }),
      suggestions('Ville visée', P.nom, async (q) => chercherCommune(q), (x) => { P.code = x?.code ?? null; P.nom = x?.label ?? null; P.pm2 = null; change(); if (x) dessiner(); }, { exemple: 'Nom ou code postal' }),
      choix(P, 'type', 'Type', [['app', 'Appartement'], ['mai', 'Maison']], () => { P.pm2 = null; change(); dessiner(); }),
      muette() ? champ(P, 'pm2', 'Prix au m² constaté', { unite: '€/m²', aide: SANS.includes(P.code.startsWith('97') ? P.code.slice(0, 3) : P.code.slice(0, 2)) ? "l'État ne publie pas les ventes ici : relevez-le sur 5 annonces, ou demandez à un notaire" : 'trop peu de ventes ici : relevez-le sur 5 annonces' }, change) : '',
      h('div', { class: 'champs' }, champ(P, 'surface', 'Surface', { unite: 'm²' }, change), champ(P, 'pieces', 'Pièces', {}, change),
        loc ? champ(fin, 'effortMax', 'Je peux ajouter', { unite: '€/mois', hypothese: 0, aide: 'si le loyer ne couvre pas tout' }, change) : champ(fin, 'mensMax', 'Mensualité maximale', { unite: '€/mois', aide: 'ce qui reste confortable' }, change),
        champ(fin, 'revenus', 'Revenus nets du foyer', { unite: '€/mois', aide: 'avant impôt, pour savoir si la banque suit' }, change), champ(fin, 'apport', 'Apport', { unite: '€', aide: "0 si vous n'en avez pas" }, change)),
      h('details', { open: !!forme.querySelector('details')?.open }, h('summary', {}, 'Préciser'), h('div', { class: 'champs' }, champ(fin, 'epargne', "J'épargne", { unite: '€/mois' }, change), champ(fin, 'credits', 'Crédits en cours', { unite: '€/mois', hypothese: 0 }, change),
        champ(fin, 'taux', 'Taux proposé', { unite: '%', aide: 'vide : taux moyen' }, change), champ(fin, 'annees', 'Durée du prêt', { unite: 'ans', hypothese: 25 }, change), champ(fin, 'age', 'Âge du plus âgé', { unite: 'ans' }, change),
        loc && liste(Object.assign(fin, { tmi: fin.tmi ?? '30' }), 'tmi', "Tranche d'impôt", TMI, change), !loc && coche(fin, 'primo', 'Premier achat de résidence principale', change))));
  };
  dessiner();
  // Projet déjà rempli sur téléphone : la réponse d'abord, le formulaire replié au-dessus.
  const pret0 = P.code && P.surface > 0 && matchMedia('(max-width: 59.99rem)').matches, repli = h('details', { class: 'repli', open: !pret0 }, h('summary', {}, pret0 ? `Modifier mon projet : ${P.nom}, ${nb(P.surface)} m²` : 'Mon projet'), forme);
  marche().then((x) => { if (!x) throw new Error('absent'); m = x; national.replaceChildren(leNational(m), historique(m)); montrer(corps, m); }).catch((e) => { console.error(e); national.replaceChildren(h('p', { class: 'erreur' }, 'Les séries nationales ne se chargent pas. Rechargez la page.')); });
  return [h('section', {}, h('h1', {}, 'Est-ce le bon moment ?')), villesSuivies(), h('section', { class: 'coupe' }, h('h2', { class: 'grand' }, 'Et pour mon projet ?')), h('div', { class: 'duo inverse' }, h('div', { class: 'colle' }, repli), corps), national];
}

const arrondi = (x) => Math.floor(x / 500) * 500;
const RAISONS = { budget: 'votre budget', gagnant: 'au-delà, louer reste plus malin', decote: 'votre marge à la revente' };

/** La réponse en une phrase. Elle part du projet ; le marché national la nuance. */
function reponse(e, s, c, v) {
  if (!e) return null;
  const ville = c.nom, limite = e.frein === 'banque' ? 'la banque accepte' : 'votre maximum';
  if (e.cible == null) return { titre: `${eur(e.cout)} par mois à ${ville}`, texte: 'Indiquez votre mensualité maximale ou vos revenus : le feu passera au vert dès que votre projet sera à votre portée.', feu: 'neutre' };
  if (e.passe && e.prix > v.prix * 1.005) return { titre: 'Dans votre budget, pas encore une bonne affaire', texte: `Vous pouvez payer le prix courant à ${ville}, mais n'achetez qu'à ${eur(arrondi(v.prix))} ou moins, soit ${pct(v.baisse, 0)} sous le prix médian.${e.banque == null ? ' Ajoutez vos revenus pour vérifier que la banque suit.' : ''}`, feu: 'orange' };
  if (e.passe) return { titre: 'Feu vert : votre projet passe', texte: `${e.loc ? (e.cout <= 0 ? `Le loyer couvre tout à ${ville}, avec ${eur(-e.cout)} de reste par mois.` : `Il faut ajouter ${eur(e.cout)} par mois à ${ville}, dans votre limite de ${eur(e.cible)}.`) : `${eur(e.cout)} par mois à ${ville}, ${e.frein === 'banque' ? `et la banque peut accepter jusqu'à ${eur(e.cible)}` : `pour un maximum de ${eur(e.cible)}`}.`} ${e.banque == null ? 'Ajoutez vos revenus pour vérifier que la banque suit.' : s.score >= 45 ? 'Le marché vous aide : passez aux visites.' : 'Le marché national est moins porteur : soyez exigeant sur le prix.'}`, feu: 'vert' };
  const manque = e.loc && e.frein === 'banque' && e.cout <= e.cible ? `Le loyer suffit, mais à ${ville} le crédit dépasse de ${eur(e.ecart)} par mois ce qu'une banque accepte` : `Il manque ${eur(e.ecart)} par mois à ${ville} par rapport à ce que ${limite === 'votre maximum' ? 'vous acceptez' : limite}`;
  return e.proche ? { titre: 'Vous y êtes presque', texte: `${manque}. Un seul des leviers ci-dessous peut suffire.`, feu: 'orange' } : { titre: 'Pas encore, et voici le chemin', texte: `${manque}. ${e.loc ? 'Visez un prix plus bas ou une ville voisine.' : 'Les pistes concrètes sont juste en dessous.'}`, feu: 'orange' };
}

function leviers(e, v) {
  if (!e || e.cible == null) return null;
  const l = [];
  if (e.passe) return h('section', {}, h('h2', {}, "Vos critères d'annonce"), h('ul', { class: 'leviers' }, [
    [`Prix d'achat : ${eur(arrondi(v.prix))} ou moins`, `Frais d'agence inclus, travaux à déduire. Limite : ${RAISONS[v.raison]}. Votre budget irait jusqu'à ${eur(arrondi(e.prixMax))}, mais ce n'est pas une raison pour le dépenser.`],
    [`Alertes d'annonces : jusqu'à ${eur(arrondi(Math.min(e.prixMax, v.prix * 1.1)))}`, 'Un peu au-dessus de votre prix : les vendeurs négocient. Ciblez les annonces en ligne depuis plus de deux mois.'],
    [`Taux : ${taux2(jugerTaux(fin, D.meta).ref)} ou moins`, 'La moyenne signée. Au-dessus, faites jouer la concurrence dans la page Prêt.'],
    [`Marge sur le taux : jusqu'à ${taux2(e.resiste)}`, e.resiste - e.H.taux < 0.3 ? 'Votre feu vert est fragile : une petite hausse le ferme. Faites-vous confirmer un taux par écrit.' : `Le projet passe encore si le taux monte de ${pts(e.resiste - e.H.taux).replace('+', '')}.`],
  ].filter(Boolean).map(([a, b]) => h('li', {}, h('strong', {}, a), h('span', {}, b)))), h('p', {}, h('a', { href: '#offre/acheter', class: 'suite', onclick: () => preparerOffre(P) }, 'Analyser une annonce avec ce projet')));
  if (e.prixMax > 0) l.push([`Acheter à ${eur(Math.floor(e.prixMax / 500) * 500)}`, `soit ${pct(e.baisse, 0)} sous le prix médian. ${e.baisse <= 8 ? 'Une bonne négociation y suffit.' : e.baisse <= 20 ? 'Cherchez un bien à rafraîchir ou en vente depuis longtemps, travaux déduits.' : 'Trop loin pour une négociation : combinez avec un autre levier.'}`]);
  if (e.surfaceMax >= 9 && e.surfaceMax < e.o.surface) l.push([`Viser ${nb(e.surfaceMax)} m²`, `au lieu de ${nb(e.o.surface)} m², au même endroit.`]);
  if (e.autreType) l.push(['Choisir un appartement', `Même surface, même ville : ${eur(e.autreType.cout)} par mois, et votre projet passe.`]);
  if (e.apport != null && (e.mois ? e.mois <= 120 : e.apport - e.H.apport <= e.prix * 0.25)) l.push([`Réunir ${eur(e.apport)} d'apport`, `${eur(e.apport - e.H.apport)} de plus qu'aujourd'hui.${e.mois ? ` À votre rythme d'épargne, c'est fait en ${dansMois(e.mois)} (${duree(e.mois)}).` : " Indiquez votre épargne mensuelle dans « Préciser » pour connaître la date."}`]);
  // Au-delà d'un point et demi, attendre une baisse n'est pas un plan : on ne le propose pas.
  if (e.tauxMax != null && e.H.taux - e.tauxMax <= 1.5) l.push([`Obtenir un taux de ${taux2(e.tauxMax)}`, `contre ${taux2(e.H.taux)} aujourd'hui. ${e.H.taux - e.tauxMax <= 0.3 ? "Accessible en comparant les banques et l'assurance." : 'Cela dépend du marché : le guetteur le surveille pour vous.'}`]);
  if (e.mixte && e.mixte.taux < e.H.taux && e.H.taux - e.mixte.taux <= 1.5) l.push(['Combiner prix et taux', `8 % de négociation et un taux de ${taux2(e.mixte.taux)}.`]);
  if (e.duree && e.duree.cout < e.cout) l.push([`Emprunter sur ${e.duree.annees} ans`, `${e.loc ? 'effort' : 'mensualité'} de ${eur(e.duree.cout)}, ${e.duree.passe ? 'et votre projet passe. Le' : 'mais cela ne suffit pas seul. Et le'} crédit coûte plus cher au total.`]);
  return h('section', {}, h('h2', {}, 'Ce qui ouvre la porte'), h('p', { class: 'doux' }, 'Chaque ligne suffit à elle seule, sauf mention contraire.'), h('ul', { class: 'leviers' }, l.map(([a, b]) => h('li', {}, h('strong', {}, a), h('span', {}, b)))));
}

/** Ce qui peut faire tomber le projet ou l'aider, selon la situation de la personne. */
function reserves(e, c) {
  const l = [], fin75 = fin.age > 0 ? fin.age + e.H.annees : 0;
  if (fin75 > 75) l.push([`Prêt terminé à ${nb(fin75)} ans`, `Beaucoup d'assurances s'arrêtent ou coûtent plus cher après 75 ans. Demandez un devis d'assurance d'abord, et testez une durée de ${Math.max(5, 75 - fin.age)} ans dans « Préciser ». Vérifiez aussi que la mensualité tient avec votre retraite.`]);
  else if (fin75 > 64) l.push([`Prêt terminé à ${nb(fin75)} ans`, 'Une partie du prêt court pendant votre retraite. Vérifiez que la mensualité tient avec votre pension, la banque le fera aussi.']);
  if (e.H.apport > 0 && fin.apport > 0 && fin.apport >= e.prix * 0.1 && !(fin.epargne > 0)) l.push(['Gardez une réserve', "N'indiquez en apport que ce que vous pouvez mettre sans toucher à 3 mois de dépenses."]);
  if (!e.loc && fin.primo) l.push(['Aides à vérifier avant de renoncer', `Prêt à taux zéro, prêt Action Logement, aides de votre collectivité : elles ne sont pas comptées ici.${c.zone ? ` ${c.nom} est en zone ${c.zone}.` : ''}`, ['https://www.anil.org/outils/outils-de-calcul/votre-pret-a-taux-zero/', "Simulateur officiel de l'ANIL"]]);
  if (e.loc && c.vac >= 6) l.push([`${pct(c.vac)} de logements vides depuis plus de 2 ans`, `Le loyer peut être difficile à obtenir à ${c.nom}. Comptez les annonces concurrentes avant d'y croire.`]);
  if (e.loc) l.push(['Loyer compté : ' + eur(e.H.loyer) + ' par mois', `Estimation des annonces, hors charges, avec ${nb(e.H.vacance)} % de loyers perdus. Vérifiez aussi le DPE : un logement classé G ne peut plus être reloué.`]);
  return l.length > 0 && h('section', {}, h('h2', {}, 'À savoir pour vous'), h('ul', { class: 'leviers' }, l.map(([a, b, x]) => h('li', {}, h('strong', {}, a), h('span', {}, b), x && [' ', externe(...x)]))));
}

const PLAN = {
  sans: ['Remplir « Mon projet » : ville, surface et mensualité confortable.', "Noter votre épargne mensuelle : l'outil calcule la date où votre projet passe.", 'Repérer deux ou trois villes de repli dans la page Villes.'],
  affaire: ["Créer vos alertes d'annonces avec les critères ci-dessus.", 'Demander deux accords de principe : prêt à signer, vous négociez mieux.', 'Passer chaque annonce dans la page Offre. Sans les trois examens réussis, passez à la suivante.'],
  vert: ['Demander deux accords de principe cette semaine, et les comparer dans la page Prêt.', 'Passer chaque annonce dans la page Offre avant de la visiter.', 'Verrouiller votre prix plafond, puis visiter.'],
  orange: ['Mettre en place un virement automatique le jour du salaire.', 'Demander un accord de principe : il révèle ce que la banque accepte vraiment.', 'Visiter une ville de la liste « Où votre budget suffit ».'],
};

function montrer(corps, m) {
  const h0 = scoreHistorique(D.meta, m), s = h0.at(-1), c = P.code && D.parCode.get(P.code), ctx = { regles: D.regles, meta: D.meta }, e = c ? evaluer(P, fin, c, ctx) : null, v = e ? viser(e, c, P, fin, ctx, +S.horizon) : null, r = reponse(e, s, c, v), affaire = e?.passe && e.prix > v.prix * 1.005;
  const voisines = e && e.cible != null && !e.passe ? ouCaPasse(P, fin, c, D.communes, ctx) : [];
  const hist = e && !e.loc ? histoire(e, P.type, D.meta, D.regles) : null, plan = [...PLAN[!e || e.cible == null ? 'sans' : affaire ? 'affaire' : e.passe ? 'vert' : 'orange']];
  if (e?.passe === false && !voisines.length) plan[2] = 'Tester une autre ville ou une surface plus petite dans « Mon projet ».';
  corps.replaceChildren(...[
    h('section', { class: `verdict feu ${r?.feu ?? 'neutre'}` }, h('h2', { class: 'titre-verdict' }, r?.titre ?? 'Votre feu vert personnel'), h('p', {}, r?.texte ?? 'Indiquez une ville, une surface et votre budget pour obtenir votre feu vert.'),
      c && !e && h('p', { class: 'erreur' }, P.surface > 0 ? `Pas de prix public fiable pour ${P.type === 'app' ? 'les appartements' : 'les maisons'} à ${c.nom}. Saisissez le prix au m² constaté dans « Mon projet » : tout le reste se calcule.` : 'Indiquez la surface voulue.')),
    e && montants([v.prix > 0 && ['Prix à viser', eur(arrondi(v.prix)), `${eur(v.prix / P.surface)}/m². Limite : ${RAISONS[v.raison]}`, 'phare'], [e.loc ? (e.cout > 0 ? 'À ajouter par mois' : 'Reste par mois') : 'Mensualité', eur(Math.abs(e.cout)), e.loc ? `vous acceptez d'ajouter ${eur(e.cible)}` : e.cible != null ? `${e.frein === 'banque' && !e.loc ? 'limite de la banque' : 'votre limite'} : ${eur(e.cible)}` : 'assurance comprise'],
      e.complet != null && ['Budget logement réel', eur(e.complet), `${P.type === 'app' ? 'copropriété et taxe foncière estimées' : 'taxe foncière estimée'}, hors énergie`], ['Prix médian', eur(Math.round(e.prix / 500) * 500), `${nb(P.surface)} m² à ${eur(e.pm2)}/m²${P.pm2 > 0 ? ', votre saisie' : ''}`], ['Apport compté', eur(e.H.apport), fin.apport == null ? 'hypothèse : 10 % du prix. Saisissez le vôtre' : 'le vôtre'], ['Taux utilisé', taux2(e.H.taux), fin.taux ? 'votre devis' : `moyenne signée en ${periode(D.meta.taux.at(-1)[0])}`]]),
    e && reserves(e, c),
    leviers(e, v),
    voisines.length > 0 && h('section', {}, h('h2', {}, 'Où votre budget suffit'), h('p', { class: 'doux' }, `Même projet, à moins de 40 km de ${c.nom}. L'avis dit si le prix courant y est une bonne opportunité.`), table(['Ville', 'Avis', '#Distance', e.loc ? '#Par mois' : '#Mensualité', '#Prix'], voisines.map((v) => h('tr', {}, h('td', { class: 'long' }, h('a', { href: `#villes/${v.c.code}` }, v.c.nom)), h('td', {}, AVIS[viser(v.e, v.c, P, fin, ctx, +S.horizon).avis]?.titre ?? '–'), h('td', { class: 'n' }, `${nb(v.km)} km`), h('td', { class: 'n' }, e.loc ? `${v.e.cout <= 0 ? '+' : '−'}${eur(Math.abs(v.e.cout))}` : eur(v.e.cout)), h('td', { class: 'n' }, eur(Math.round(v.e.prix / 500) * 500)))))),
    h('section', {}, h('h2', {}, 'À faire maintenant'), h('ol', { class: 'plan' }, plan.map((x) => h('li', {}, x)))),
    hist?.length > 8 && h('section', {}, h('h2', {}, 'Votre projet au fil du temps'), courbe([{ nom: 'Mensualité du même bien', classe: 'bleu', points: hist }, ...(e.cible != null ? [{ nom: 'Votre maximum', classe: 'orange', points: hist.map((x) => [x[0], e.cible]) }] : [])], { titre: 'Mensualité de votre projet depuis 2000', format: eur }), h('p', { class: 'doux' }, "Le prix d'aujourd'hui est ramené au passé avec l'indice national, au taux moyen de l'époque et sur la même durée.")),
  ].filter(Boolean));
}

/** Garde une trace à chaque nouvelle édition des données, pour dire ce qui a changé. */
function noter(s) {
  const l = memoire.lire('suivi', []), jour = D.meta.genere.slice(0, 10), dernier = l.at(-1);
  if (dernier?.jour === jour) dernier.score = s.score; else if (dernier?.score !== s.score) l.push({ jour, score: s.score });
  memoire.ecrire('suivi', l.slice(-60));
  const avant = l.at(-2);
  return avant ? `Depuis votre visite du ${periode(avant.jour)}, il est passé de ${avant.score} à ${s.score}.` : null;
}

function historique(m) {
  const p = m.prix.serie, fin0 = p.at(-1), an = p.at(-5), taux = D.meta.taux, t = taux.at(-1), et = m.etat.at(-1), v = m.ventes.at(-1), e = { euros: 'courants' }, zonePrix = h('div'), sf = surfaceFinancable(m, taux), pr = prixSurRevenu(m), pic = p.reduce((a, b) => b[1] > a[1] ? b : a);
  const prixDessin = () => { const k = e.euros === 'courants' ? 1 : 2; zonePrix.replaceChildren(choix(e, 'euros', 'Afficher en', [['courants', "Euros de l'époque"], ['constants', "Euros d'aujourd'hui"]], prixDessin), courbe([{ nom: 'Prix moyen au m²', classe: 'bleu', points: p.map((x) => [x[0], x[k]]) }], { titre: 'Prix moyen du m² en France depuis 1970', format: (x) => eur(x), zero: true, hauteur: 300 })); };
  prixDessin();
  return h('details', { class: 'historique' }, h('summary', {}, 'Tous les chiffres depuis 1970'), h('div', { class: 'resultats' },
    montants([['Prix moyen', `${eur(fin0[1])}/m²`, `${evo(100 * (fin0[1] / an[1] - 1))} sur un an, ${periode(fin0[0])}`], ['Taux moyen des crédits', taux2(t[1]), `hors assurance, ${periode(t[0])}`], ["Taux de l'État à 10 ans", taux2(et[1]), periode(et[0])], ['Ventes en 12 mois', nb(v[1] * 1000), periode(v[0])], ['Depuis le sommet', evo(100 * (fin0[1] / pic[1] - 1)), `sommet au ${periode(pic[0])}`]]),
    h('section', {}, h('h2', {}, 'Prix moyen du m² depuis 1970'), zonePrix, h('p', { class: 'doux' }, `Niveau : moyenne des ventes réelles des 12 derniers mois connus, appartements et maisons. Évolution : indice Notaires-INSEE depuis 1996, BRI avant. Avant 2021, c'est donc une reconstitution. Aujourd'hui = ${periode(m.prix.eurosDe)}.`)),
    h('section', {}, h('h2', {}, 'Taux d’emprunt depuis 1970'), courbe([{ nom: 'Crédit immobilier des ménages', classe: 'bleu', points: taux }, { nom: "Emprunt de l'État à 10 ans", classe: 'orange', points: m.etat }], { titre: 'Taux des crédits immobiliers et de l’État depuis 1970', format: taux2, zero: true, hauteur: 300 }), h('p', { class: 'doux' }, `Aucune source officielle ouverte ne donne le taux des crédits immobiliers avant ${taux[0][0].slice(0, 4)}. Le taux de l'État à 10 ans, dont ils dépendent, montre la tendance plus ancienne. Crédits hors renégociations depuis ${periode(m.bascule)}, renégociations comprises avant.`)),
    h('div', { class: 'grille2' },
      h('section', {}, h('h2', {}, 'Surface finançable'), courbe([{ nom: 'Surface', classe: 'bleu', points: sf.serie }], { titre: 'Surface finançable par un ménage moyen', format: (x) => `${nb(x)} m²`, zero: true }), h('p', { class: 'doux' }, `Revenu moyen par ménage, 35 % consacrés au crédit, sans apport, durée moyenne des prêts de l'année. Aujourd'hui : ${nb(sf.actuel)} m², avec le revenu de ${sf.revenuDe}.`)),
      h('section', {}, h('h2', {}, 'Prix comparés aux revenus'), courbe([{ nom: 'Prix / revenu', classe: 'bleu', points: pr }], { titre: 'Prix des logements rapporté au revenu par ménage', format: (x) => x.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }), zero: true }), h('p', { class: 'doux' }, '1 = moyenne de 1965 à 2000. Des prêts plus longs compensent une partie de la hausse.')),
      h('section', {}, h('h2', {}, 'Ventes de logements anciens'), courbe([{ nom: 'Ventes', classe: 'bleu', points: m.ventes.filter((x) => x[0] >= '2000').map((x) => [x[0], x[1] * 1000]) }], { titre: 'Nombre de ventes cumulé sur 12 mois', format: nb, zero: true }), h('p', { class: 'doux' }, 'Cumul sur 12 mois. Il se retourne souvent avant les prix.')),
      h('section', {}, h('h2', {}, 'Appartements et maisons'), courbe([{ nom: 'Appartements', classe: 'bleu', points: D.meta.indices.app.filter((x) => x[0] >= '2015') }, { nom: 'Maisons', classe: 'orange', points: D.meta.indices.mai.filter((x) => x[0] >= '2015') }], { titre: 'Indices des prix, base 100 en 2015', format: nb }), h('p', { class: 'doux' }, 'Indices Notaires-INSEE, base 100 en 2015.'))),
    h('section', {}, h('h2', {}, 'Si les taux montent pendant que vous attendez'), h('p', {}, `Baisse de prix nécessaire pour garder la même mensualité. Calcul au taux de ${taux2(t[1])}, sur 25 ans.`), table(['Si le taux monte de', '#Les prix doivent baisser de'], [0.25, 0.5, 1, 1.5].map((x) => h('tr', {}, h('td', {}, pts(x)), h('td', { class: 'n' }, pct(baisseEquivalente(t[1], x)))))))));
}
