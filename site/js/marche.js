import { h, eur, nb, pct, evo, periode, choix, table, montants } from './ui.js';
import { D, marche } from './donnees.js';
import { indicateurs, synthese, surfaceFinancable, prixSurRevenu, baisseEquivalente } from './moment.js';
import { courbe } from './graphiques.js';

const pts = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} point`;
const TEXTES = {
  prix: (i) => [evo(i.v), i.sens > 0 ? 'Les prix baissent : vous pouvez négocier.' : i.sens < 0 ? 'Les prix montent : les vendeurs cèdent moins.' : 'Les prix sont presque stables.'],
  ventes: (i) => [evo(i.v), `${nb(i.n * 1000)} logements anciens vendus en 12 mois. ${i.sens > 0 ? 'Moins de concurrence entre acheteurs.' : i.sens < 0 ? 'Le marché est très actif : les bons biens partent vite.' : "L'activité est stable."}`],
  taux: (i) => [pts(i.v), `Taux moyen de ${pct(i.niveau, 2)}, hors assurance. ${i.sens < 0 ? 'Attendre coûte plus cher en crédit.' : i.sens > 0 ? 'Le crédit devient plus accessible.' : 'Le crédit est stable.'}`],
  pression: (i) => [pts(i.v), `L'État emprunte à ${pct(i.etat, 2)} sur 10 ans, les ménages à ${pct(i.credit, 2)}. ${i.sens < 0 ? "Quand l'État emprunte plus cher que les ménages, les banques finissent en général par relever leurs taux." : i.sens > 0 ? 'Les banques ont de la marge pour baisser leurs taux.' : 'Écart habituel.'}`],
  surface: (i) => [`${nb(i.m2)} m²`, `Ce qu'un ménage moyen finance sans apport, avec 35 % de son revenu. La moyenne depuis 2000 est de ${nb(i.moyenne)} m².`],
  revenu: (i) => [`× ${i.v.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}`, `Les logements coûtent ${i.v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} fois plus, par rapport aux revenus, qu'en moyenne entre 1965 et 2000. ${i.sens < 0 ? 'Le niveau reste élevé.' : ''}`],
};

export function vueMarche() {
  const corps = h('div', { class: 'resultats' }, h('p', { class: 'attente' }, 'Chargement du marché…'));
  marche().then((m) => { if (!m) throw new Error('absent'); montrer(corps, m); }).catch((e) => { console.error(e); corps.replaceChildren(h('p', { class: 'erreur' }, 'Les séries nationales ne se chargent pas. Rechargez la page.')); });
  return [h('section', {}, h('h1', {}, "Est-ce le moment d'acheter ?")), corps];
}

function montrer(corps, m) {
  const ind = indicateurs(D.meta, m), s = synthese(ind), e = { euros: 'courants', zone: 'longue' }, p = m.prix.serie, fin = p.at(-1), an = p.at(-5), taux = D.meta.taux, t = taux.at(-1), et = m.etat.at(-1), v = m.ventes.at(-1);
  const pic = p.reduce((a, b) => b[1] > a[1] ? b : a), zonePrix = h('div'), sf = surfaceFinancable(m, taux), pr = prixSurRevenu(m), prod = m.production, somme = (l) => l.reduce((a, x) => a + x[1], 0);
  const prixDessin = () => {
    const k = e.euros === 'courants' ? 1 : 2;
    zonePrix.replaceChildren(choix(e, 'euros', 'Afficher en', [['courants', "Euros de l'époque"], ['constants', "Euros d'aujourd'hui"]], prixDessin), courbe([{ nom: 'Prix moyen au m²', classe: 'bleu', points: p.map((x) => [x[0], x[k]]) }], { titre: 'Prix moyen du m² en France depuis 1970', format: (x) => eur(x), zero: true, hauteur: 300 }));
  };
  prixDessin();
  corps.replaceChildren(
    h('section', { class: 'verdict' }, h('h2', { class: 'titre-verdict' }, s.titre), h('p', {}, s.texte)),
    montants([['Prix moyen', `${eur(fin[1])}/m²`, `${evo(100 * (fin[1] / an[1] - 1))} sur un an, ${periode(fin[0])}`, 'phare'], ['Taux moyen des crédits', pct(t[1], 2), `hors assurance, ${periode(t[0])}`], ["Taux de l'État à 10 ans", pct(et[1], 2), periode(et[0])], ['Ventes en 12 mois', nb(v[1] * 1000), periode(v[0])], ['Depuis le sommet', evo(100 * (fin[1] / pic[1] - 1)), `sommet au ${periode(pic[0])}`], ['Crédits accordés', `${nb(somme(prod.slice(-12)) / 1000)} Md€`, `en 12 mois, ${evo(100 * (somme(prod.slice(-12)) / somme(prod.slice(-24, -12)) - 1))}`]]),
    h('section', {}, h('h2', {}, 'Les six signaux à suivre'), h('ul', { class: 'signaux' }, ind.map((i) => { const [val, txt] = TEXTES[i.cle](i); return h('li', { class: i.sens > 0 ? 'bon' : i.sens < 0 ? 'bloquant' : 'neutre' }, h('b', {}, i.sens > 0 ? 'Favorable' : i.sens < 0 ? 'Défavorable' : 'Neutre'), h('div', {}, h('strong', {}, i.nom, ' : ', val), h('span', {}, txt), h('small', {}, periode(i.date)))); })), h('p', { class: 'doux' }, "Ces signaux décrivent le présent, ils ne prédisent pas l'avenir. Personne ne sait dater le point bas d'un marché.")),
    h('section', {}, h('h2', {}, 'Prix moyen du m² depuis 1970'), zonePrix, h('p', { class: 'doux' }, `Niveau : moyenne des ventes réelles des 12 derniers mois connus, appartements et maisons. Évolution : indice Notaires-INSEE depuis 1996, BRI avant. Avant 2021, c'est donc une reconstitution. Aujourd'hui = ${periode(m.prix.eurosDe)}.`)),
    h('section', {}, h('h2', {}, 'Taux d’emprunt depuis 1970'), courbe([{ nom: 'Crédit immobilier des ménages', classe: 'bleu', points: taux }, { nom: "Emprunt de l'État à 10 ans", classe: 'orange', points: m.etat }], { titre: 'Taux des crédits immobiliers et de l’État depuis 1970', format: (x) => pct(x, 2), zero: true, hauteur: 300 }),
      h('p', { class: 'doux' }, `Aucune source officielle ouverte ne donne le taux des crédits immobiliers avant ${taux[0][0].slice(0, 4)}. Le taux de l'État à 10 ans, dont ils dépendent, montre la tendance plus ancienne. Crédits hors renégociations depuis ${periode(m.bascule)}, renégociations comprises avant.`)),
    h('div', { class: 'grille2' },
      h('section', {}, h('h2', {}, 'Surface finançable'), courbe([{ nom: 'Surface', classe: 'bleu', points: sf.serie }], { titre: 'Surface finançable par un ménage moyen', format: (x) => `${nb(x)} m²`, zero: true }), h('p', { class: 'doux' }, `Revenu moyen par ménage, 35 % consacrés au crédit, sans apport, durée moyenne des prêts de l'année. Aujourd'hui : ${nb(sf.actuel)} m², avec le revenu de ${sf.revenuDe}.`)),
      h('section', {}, h('h2', {}, 'Prix comparés aux revenus'), courbe([{ nom: 'Prix / revenu', classe: 'bleu', points: pr }], { titre: 'Prix des logements rapporté au revenu par ménage', format: (x) => x.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }), zero: true }), h('p', { class: 'doux' }, '1 = moyenne de 1965 à 2000. Au-dessus, se loger demande plus d’années de revenu, compensées en partie par des prêts plus longs.')),
      h('section', {}, h('h2', {}, 'Ventes de logements anciens'), courbe([{ nom: 'Ventes', classe: 'bleu', points: m.ventes.filter((x) => x[0] >= '2000').map((x) => [x[0], x[1] * 1000]) }], { titre: 'Nombre de ventes cumulé sur 12 mois', format: nb, zero: true }), h('p', { class: 'doux' }, 'Cumul sur 12 mois. Il se retourne souvent avant les prix.')),
      h('section', {}, h('h2', {}, 'Appartements et maisons'), courbe([{ nom: 'Appartements', classe: 'bleu', points: D.meta.indices.app.filter((x) => x[0] >= '2015') }, { nom: 'Maisons', classe: 'orange', points: D.meta.indices.mai.filter((x) => x[0] >= '2015') }], { titre: 'Indices des prix, base 100 en 2015', format: nb }), h('p', { class: 'doux' }, 'Indices Notaires-INSEE, base 100 en 2015.'))),
    h('section', {}, h('h2', {}, 'Attendre une baisse des prix, est-ce rentable ?'), h('p', {}, `Si les taux montent pendant que vous attendez, il faut que les prix baissent d'autant pour payer la même mensualité. Calcul au taux actuel de ${pct(t[1], 2)}, sur 25 ans.`), table(['Si le taux monte de', '#Les prix doivent baisser de'], [0.25, 0.5, 1, 1.5].map((x) => h('tr', {}, h('td', {}, pts(x)), h('td', { class: 'n' }, pct(baisseEquivalente(t[1], x))))))),
    h('div', { class: 'actions' }, h('a', { href: '#offre' }, 'Analyser une offre'), h('a', { href: '#villes' }, 'Comparer les villes'), h('a', { href: '#donnees' }, 'Sources et contrôles')));
}
