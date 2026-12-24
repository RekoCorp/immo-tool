// Mes informations : saisies une fois, utilisées partout.
import { h, eur, nb, memoire, champ, choix, liste, coche, montants } from './ui.js';
import { D } from './donnees.js';
import { DECOTE, tauxReference } from './analyse.js';
import { capitalPour } from './finance.js';
import { TMI, fin } from './offre.js';

/** Budget de loyer : le vôtre, sinon un tiers des revenus moins les crédits en cours. */
export const budgetLoyer = () => fin.loyerMax > 0 ? fin.loyerMax : fin.revenus > 0 ? Math.max(0, Math.floor((fin.revenus / 3 - (fin.credits ?? 0)) / 10) * 10) : null;

/** Rappel en tête des pages : ce que l'outil sait déjà, et où le changer. */
export function rappel() {
  const l = [fin.revenus > 0 && `revenus ${eur(fin.revenus)}/mois`, fin.apport != null && `apport ${eur(fin.apport)}`, fin.annees > 0 && `crédit sur ${nb(fin.annees)} ans`, fin.taux > 0 && `devis à ${fin.taux.toLocaleString('fr-FR')} %`].filter(Boolean);
  return h('p', { class: 'doux rappel' }, l.length ? `Vos infos : ${l.join(', ')}. ` : "Saisissez vos infos une seule fois : tout l'outil s'en sert. ", h('a', { href: '#profil' }, l.length ? 'Modifier' : 'Remplir mes infos'));
}

export function vueProfil() {
  const P = { type: 'app', ...memoire.lire('projet', {}) }, S = { horizon: '8', ...memoire.lire('suivies', {}) }, res = h('div', { class: 'resultats', 'aria-live': 'polite' });
  fin.tmi ??= '30';
  const montrer = () => {
    const taux = fin.taux ?? tauxReference(D.meta).taux, annees = Math.min(30, Math.max(1, fin.annees ?? 25)), b = budgetLoyer(), mens = fin.revenus > 0 ? Math.max(0, fin.revenus * D.regles.credit.effortMax / 100 - (fin.credits ?? 0)) : null;
    const cap = mens && capitalPour(mens / (1 + 0.05), taux, annees * 12);
    res.replaceChildren(b == null && !mens ? h('p', { class: 'doux' }, 'Indiquez vos revenus pour connaître votre budget de loyer et votre capacité d’emprunt. Tout est facultatif.')
      : montants([b != null && ['Budget de loyer', `${eur(b)}/mois`, fin.loyerMax > 0 ? 'votre choix, charges comprises' : 'un tiers de vos revenus, charges comprises', 'phare'], mens != null && ['Mensualité maximale', eur(mens), `${D.regles.credit.effortMax} % de vos revenus, limite des banques`], cap > 0 && ['Emprunt possible', eur(Math.floor(cap / 1000) * 1000), `sur ${nb(annees)} ans au taux ${fin.taux ? 'de votre devis' : 'moyen'}, assurance comprise`]]));
  };
  const change = () => { memoire.ecrire('fin', fin); memoire.ecrire('projet', { ...memoire.lire('projet', {}), surface: P.surface, pieces: P.pieces }); memoire.ecrire('suivies', { ...memoire.lire('suivies', {}), horizon: S.horizon }); montrer(); };
  montrer();
  const bloc = (t, ...c) => h('section', {}, h('h2', {}, t), h('div', { class: 'champs' }, ...c));
  return [h('section', {}, h('h1', {}, 'Mes infos'), h('p', {}, "Une seule fois ici, et tout l'outil s'en sert. Rien n'est obligatoire, et rien ne quitte votre appareil.")), res,
    h('form', { class: 'bloc', onsubmit: (e) => e.preventDefault() },
      bloc('Mon foyer', champ(fin, 'revenus', 'Revenus nets', { unite: '€/mois', aide: 'avant impôt' }, change), champ(fin, 'credits', 'Crédits en cours', { unite: '€/mois', hypothese: 0 }, change), champ(fin, 'age', 'Âge du plus âgé', { unite: 'ans' }, change), liste(fin, 'tmi', "Tranche d'impôt", TMI, change)),
      bloc('Le logement que je cherche', champ(P, 'surface', 'Surface', { unite: 'm²', hypothese: 45 }, change), champ(P, 'pieces', 'Pièces', {}, change), champ(fin, 'loyerMax', 'Loyer maximal', { unite: '€/mois', aide: 'charges comprises. Vide : un tiers des revenus' }, change)),
      bloc('Si j’achète', champ(fin, 'apport', 'Apport', { unite: '€', aide: 'vide : 10 % du prix' }, change), champ(fin, 'epargne', "J'épargne", { unite: '€/mois' }, change), champ(fin, 'mensMax', 'Mensualité confortable', { unite: '€/mois' }, change), champ(fin, 'annees', 'Durée du prêt', { unite: 'ans', hypothese: 25 }, change),
        champ(fin, 'taux', 'Taux de mon devis', { unite: '%', aide: 'vide : taux moyen du moment' }, change), champ(fin, 'assurance', 'Assurance du prêt', { unite: '%/an', hypothese: 0.3 }, change), champ(fin, 'decote', 'Décote exigée', { unite: '%', hypothese: DECOTE, aide: 'sous le prix du marché' }, change),
        choix(S, 'horizon', 'Je compte rester', [['5', '5 ans'], ['8', '8 ans'], ['12', '12 ans'], ['20', '20 ans']], change), coche(fin, 'primo', 'Premier achat de résidence principale', change)))];
}

const LIENS = [
  ['#profil', 'Mes infos', 'Revenus, apport, surface : saisis une fois pour tout l’outil.'],
  ['#villes', 'Comparer les villes', 'Classement, carte et prix de toutes les communes.'],
  ['#pret', 'Comparer des prêts', 'Coût réel, durée, assurance et offres de banques.'],
  ['#offre/etapes', 'Acheter sans se faire avoir', 'Les étapes à cocher, de la recherche aux clés.'],
  ['#louer/etapes', 'Louer sans se faire avoir', 'Les étapes à cocher, du dossier au dépôt rendu.'],
  ['#donnees', 'Sources et limites', 'D’où vient chaque chiffre, et de quand il date.'],
  ['#installer', 'Installer l’application', 'Une icône sur votre téléphone, gratuite.'],
];
export const vuePlus = () => [h('section', {}, h('h1', {}, 'Tous les outils')), h('ul', { class: 'leviers liens' }, LIENS.map(([u, a, b]) => h('li', {}, h('strong', {}, h('a', { href: u }, a)), h('span', {}, b))))];
