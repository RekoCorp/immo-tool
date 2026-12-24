// Acheter pour louer à quelqu'un : est-ce que ça se paie tout seul, et à quel prix ?
import { h, eur, nb, pct, memoire, champ, choix, liste, suggestions, table, montants, externe } from './ui.js';
import { D, chercherCommune } from './donnees.js';
import { REGIMES } from './finance.js';
import { AVIS, HORIZON, SUIVIES, occasion } from './local.js';
import { TMI, fin, preparerOffre } from './offre.js';
import { ouCaPasse } from './projet.js';
import { rappel } from './profil.js';
import { epreuves, prixDesEpreuves, rentabilite } from './valeur.js';

const bas = (x) => Math.floor(x / 500) * 500, taux = (x) => pct(Math.floor(x * 100) / 100, 2);

export function vueInvestir() {
  const o = { type: 'app', surface: 45, pieces: 2, ...memoire.lire('investir', {}) }, villes = (memoire.lire('suivies', {}).villes ?? SUIVIES).map((x) => D.parCode.get(x)).filter(Boolean), ctx = { regles: D.regles, meta: D.meta };
  if (!o.code || !D.parCode.has(o.code)) { const c = D.parCode.get(memoire.lire('projet', {}).code) ?? villes[0] ?? D.parCode.get(SUIVIES[0]); if (c) Object.assign(o, { code: c.code, nom: `${c.nom} (${c.dep})` }); }
  const forme = h('form', { class: 'bloc', onsubmit: (e) => e.preventDefault() }), corps = h('div', { class: 'resultats', 'aria-live': 'polite' });
  let t; const change = () => { memoire.ecrire('investir', o); memoire.ecrire('fin', fin); clearTimeout(t); t = setTimeout(() => { griser(); montrer(); }, 300); };
  const courant = () => { const c = D.parCode.get(o.code); return c ? rentabilite({ ...o, loyer: null, prix: null, taxeFonciere: null, copro: null, vacance: null }, fin, c, ctx) : null; };
  /** Les valeurs grisées suivent la ville et la surface, sans perdre la saisie en cours. */
  const griser = () => { const r = courant(); if (r) for (const [k, v] of Object.entries({ prix: bas(r.prix), loyer: Math.round(r.H.loyer), copro: r.H.copro, taxeFonciere: r.H.taxeFonciere, vacance: r.H.vacance })) { const i = forme.querySelector(`[name=${k}]`); if (i) i.placeholder = nb(v); } };
  const aller = (c) => { Object.assign(o, { code: c.code, nom: `${c.nom} (${c.dep})`, prix: null, loyer: null, taxeFonciere: null }); change(); dessiner(); };
  const dessiner = () => {
    const e = { ville: o.code }, r = courant(), ouvert = forme.querySelector('details')?.open;
    forme.replaceChildren(...[
      villes.length > 1 && choix(e, 'ville', 'Mes villes', villes.slice(0, 4).map((x) => [x.code, x.nom]), () => aller(D.parCode.get(e.ville))),
      suggestions('Ville', o.nom, async (q) => chercherCommune(q), (x) => { if (x) aller(x); }, { exemple: 'Nom ou code postal' }),
      choix(o, 'type', 'Type', [['app', 'Appartement'], ['mai', 'Maison']], () => { change(); dessiner(); }),
      h('div', { class: 'champs' }, champ(o, 'surface', 'Surface', { unite: 'm²' }, change), champ(o, 'pieces', 'Pièces', {}, change), champ(o, 'prix', "Prix d'achat", { unite: '€', hypothese: r ? bas(r.prix) : null, aide: 'vide : prix courant de la ville' }, change), champ(o, 'loyer', 'Loyer hors charges', { unite: '€/mois', hypothese: r ? Math.round(r.H.loyer) : null, aide: 'vide : loyer habituel' }, change), champ(o, 'travaux', 'Travaux', { unite: '€', hypothese: 0 }, change)),
      h('details', { open: ouvert }, h('summary', {}, 'Préciser'), h('div', { class: 'champs' }, o.type === 'app' && champ(o, 'copro', 'Copropriété non récupérable', { unite: '€/an', hypothese: r?.H.copro }, change), champ(o, 'taxeFonciere', 'Taxe foncière', { unite: '€/an', hypothese: r?.H.taxeFonciere }, change), champ(o, 'vacance', 'Loyers perdus', { unite: '%', hypothese: r?.H.vacance }, change), champ(o, 'gestion', 'Agence de gestion', { unite: '%', hypothese: 0 }, change), liste(Object.assign(fin, { tmi: fin.tmi ?? '30' }), 'tmi', "Tranche d'impôt", TMI, change))),
      rappel()].filter(Boolean));
  };
  function montrer() {
    const c = D.parCode.get(o.code), r = c && rentabilite(o, fin, c, ctx);
    if (!r) { corps.replaceChildren(h('p', {}, !c ? 'Choisissez une ville.' : !(o.surface > 0) ? 'Indiquez la surface.' : `Pas de prix ou de loyer public fiable à ${c.nom}. Saisissez les deux.`)); return; }
    const manque = -r.reste, m = r.meilleur, titre = r.passe ? 'Oui, il se paie tout seul' : r.feu === 'orange' ? `Rentable à long terme, mais il coûte ${eur(manque)} par mois` : 'Non, pas à ce prix';
    const texte = r.passe ? `Le loyer couvre crédit, charges et impôts, avec ${eur(r.reste)} de reste par mois.` : r.feu === 'orange' ? `Le loyer ne couvre pas tout. Vous gagneriez surtout à la revente dans ${r.H.horizon} ans, si les prix montent de ${nb(r.H.haussePrix)} % par an. Il se paie seul à ${eur(bas(r.prixMax))} ou moins.` : r.prixMax > 0 ? `Il manque ${eur(manque)} par mois. Il se paie seul à ${eur(bas(r.prixMax))} ou moins.` : 'Même à prix très bas, le loyer ne couvre pas les charges.';
    const cles = r.passe ? [r.tauxMax && [`Il résiste à un taux de ${taux(r.tauxMax)}`, `contre ${taux(r.H.taux)} compté ici.`], [`Votre prix plafond : ${eur(bas(r.prixMax))}`, 'Au-delà, vous devrez ajouter de l’argent chaque mois.']].filter(Boolean)
      : [r.prixMax > 0 && [`Un prix de ${eur(bas(r.prixMax))}`, `${pct(100 * (1 - r.prixMax / r.prix), 0)} de moins, soit ${eur(r.prixMax / o.surface)}/m².`], r.loyerMin && [`Un loyer de ${eur(r.loyerMin)} hors charges`, `contre ${eur(r.H.loyer)} comptés ici.${r.loyerMin > r.H.loyer * 1.15 && !(o.loyer > 0) ? ' Peu réaliste dans cette ville.' : ''}`], r.tauxMax && [`Un taux de ${taux(r.tauxMax)}`, `contre ${taux(r.H.taux)} aujourd'hui.`], r.apportMin && [`Un apport de ${eur(Math.ceil(r.apportMin / 500) * 500)}`, `contre ${eur(r.H.apport)} comptés ici.`]].filter(Boolean);
    const ep = epreuves(r, c), reussies = ep.filter((x) => x.ok).length, bon = prixDesEpreuves(o, fin, c, ctx);
    const horizon = +(memoire.lire('suivies', {}).horizon ?? HORIZON), y = occasion(c, { type: o.type, but: 'habiter', surface: o.surface, pieces: o.pieces }, { taux: fin.taux, annees: fin.annees }, ctx, { horizon });
    const autour = r.passe ? [] : ouCaPasse({ but: 'louer', type: o.type, surface: o.surface, pieces: o.pieces }, { ...fin, effortMax: 0, revenus: null }, c, D.communes, ctx, { rayon: 60 });
    corps.replaceChildren(...[
      h('section', { class: `verdict feu ${r.feu}` }, h('h2', { class: 'titre-verdict' }, titre), h('p', {}, texte), !(o.prix > 0) && h('p', { class: 'doux' }, `Calcul au prix courant à ${c.nom}. Saisissez le prix d'une annonce pour un avis précis.`)),
      montants([['Prix maximal pour se payer seul', r.prixMax > 0 ? eur(bas(r.prixMax)) : 'Aucun', r.median ? `prix courant : ${eur(bas(r.median * o.surface))}` : null, 'phare'], [r.passe ? 'Reste par mois' : 'À ajouter par mois', eur(Math.abs(r.reste)), 'après crédit, charges et impôts'], ['Rendement brut', pct(r.brut), `${pct(r.net)} après charges, frais d'achat compris`],
        r.tri != null && ['Gain annuel sur votre apport', pct(r.tri), `revente dans ${r.H.horizon} ans comprise. Une épargne sans risque : 2,5 %`], ['Crédit', `${eur(r.F.pret.total)}/mois`, `${eur(r.F.pret.capital)} sur ${nb(r.H.annees)} ans à ${taux(r.H.taux)}`], r.effort != null && ['Endettement', pct(r.effort, 0), `limite des banques : ${D.regles.credit.effortMax} %`]]),
      h('section', {}, h('h2', {}, `Cinq épreuves : ${reussies} sur 5`), h('p', { class: 'doux' }, 'Les règles communes à de grands investisseurs, avec vos chiffres. Aucune ne parie sur une hausse des prix. ', externe('https://github.com/RekoCorp/immo-tool/blob/main/docs/audit.md', 'D’où elles viennent')),
        h('ul', { class: 'alertes' }, ep.map((x) => h('li', { class: x.ok ? 'bon' : 'bloquant' }, h('b', {}, x.ok ? 'Réussie' : 'Ratée'), h('div', {}, h('strong', {}, x.nom), h('span', {}, x.texte))))),
        h('p', {}, bon > 2000 ? h('strong', {}, `Les épreuves de prix passent toutes à ${eur(bas(bon))} ou moins.`) : 'Aucun prix réaliste ne fait passer toutes les épreuves ici.', bon > 2000 && r.prix > bon ? ` C'est ${pct(100 * (1 - bon / r.prix), 0)} de moins.` : '')),
      h('section', {}, h('h2', {}, r.passe ? 'Vos marges' : 'Ce qui le rendrait rentable'), !r.passe && h('p', { class: 'doux' }, 'Chaque ligne suffit à elle seule.'), h('ul', { class: 'leviers' }, cles.map(([a, b]) => h('li', {}, h('strong', {}, a), h('span', {}, b))))),
      autour.length > 0 && h('section', {}, h('h2', {}, 'Où il se paie seul, au prix courant'), h('p', { class: 'doux' }, `Même bien, à moins de 60 km de ${c.nom}.`), table(['Ville', '#Distance', '#Prix', '#Reste/mois', '#Logements vides'], autour.map((x) => h('tr', {}, h('td', { class: 'long' }, h('button', { type: 'button', class: 'lien', onclick: () => { aller(x.c); scrollTo(0, 0); } }, x.c.nom)), h('td', { class: 'n' }, `${nb(x.km)} km`), h('td', { class: 'n' }, eur(bas(x.e.prix))), h('td', { class: 'n' }, eur(-x.e.cout)), h('td', { class: 'n' }, x.c.vac == null ? '–' : pct(x.c.vac))))),
        h('p', { class: 'doux' }, 'Un prix bas cache souvent une demande faible. Beaucoup de logements vides : cherchez d’abord les locataires.')),
      y && h('section', {}, h('h2', {}, 'Et pour y vivre ?'), h('p', {}, h('strong', {}, `${AVIS[y.avis].titre}. `), y.baisse > 0 ? `Le même bien vaut le coup à ${eur(bas(y.seuil))} ou moins, soit ${pct(y.baisse, 0)} sous le prix courant. Au-dessus, le louer coûte moins cher pendant ${horizon} ans.` : `Au prix courant, l'acheter bat déjà la location au bout de ${horizon} ans.`, r.prixMax > 0 ? ` À ${eur(bas(Math.min(y.seuil, r.prixMax)))}, il convient aux deux usages.` : '')),
      villes.length > 1 && h('section', {}, h('h2', {}, 'Mes villes, pour le même bien'), table(['Ville', '#Prix courant', '#Maximal', '#Brut'], villes.map((v) => ({ v, x: rentabilite({ type: o.type, surface: o.surface, pieces: o.pieces }, fin, v, ctx) })).filter((v) => v.x).map(({ v, x }) => h('tr', { class: v.code === c.code ? 'retenu' : null }, h('td', { class: 'long' }, v.nom), h('td', { class: 'n' }, eur(bas(x.prix))), h('td', { class: 'n' }, eur(bas(x.prixMax))), h('td', { class: 'n' }, pct(x.brut)))))),
      h('section', {}, h('h2', {}, 'Quel régime fiscal'), table(['Régime', '#Par mois', '#Impôts/an'], [...r.regimes].sort((a, b) => b.tresorerieMois - a.tresorerieMois).map((x) => h('tr', { class: x === m ? 'retenu' : null }, h('td', { class: 'long' }, REGIMES[x.regime]), h('td', { class: 'n' }, eur(x.tresorerieMois)), h('td', { class: 'n' }, eur(x.ans[0].impot))))), h('p', { class: 'doux' }, `Meublé : loyer majoré de 10 % et ${eur(70 * o.surface)} de meubles. Faites confirmer le régime par un comptable avant de déclarer.`)),
      h('div', { class: 'actions' }, h('a', { class: 'suite', href: '#offre/acheter', onclick: () => preparerOffre({ ...o, but: 'louer' }) }, 'Analyser une annonce précise'), h('a', { href: '#offre/garage' }, 'Plutôt un garage ?')),
      h('p', { class: 'doux' }, `Loyer de l'ANIL moins 10 % de charges, ${nb(r.H.vacance)} % de loyers perdus, entretien à 4 % du loyer, prix et loyers à +1 % par an. Un seul mois vide ou une chaudière change le résultat : gardez une réserve.`)].filter(Boolean));
  }
  dessiner(); montrer();
  return [h('section', {}, h('h1', {}, 'Acheter pour louer, est-ce rentable ?')), h('div', { class: 'duo inverse' }, h('div', { class: 'colle' }, forme), corps)];
}
