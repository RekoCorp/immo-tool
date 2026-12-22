import { h, memoire, pct, table, externe, periode } from './ui.js';
import { D } from './donnees.js';

const ETAPES = [
  ['Fixer le budget', [
    ['budget', 'Calculer ma capacité et ma mensualité confortable', "La banque dit ce que vous pouvez payer, pas ce que vous pouvez vivre. Gardez de quoi vivre et épargner."],
    ['epargne', "Garder 3 à 6 mois de dépenses hors de l'apport", 'Piège : vider son épargne, puis financer la chaudière avec un crédit à la consommation.'],
    ['frais', 'Compter frais de notaire, garantie, déménagement et travaux', "Dans l'ancien, les frais d'achat représentent 7 à 8 % du prix."],
    ['banques', 'Obtenir un accord de principe auprès de deux banques et un courtier', 'Il rend votre offre crédible face à un concurrent.']]],
  ['Chercher', [
    ['ville', 'Comparer les villes et les quartiers', 'Un rendement élevé sur le papier peut cacher des mois sans locataire.'],
    ['trajet', 'Tester le trajet et le quartier un soir et un matin de semaine', 'Le bruit et le stationnement ne figurent dans aucune annonce.'],
    ['anciennete', "Noter la date de mise en vente et les baisses de prix", 'Un bien en ligne depuis plus de trois mois se négocie mieux.'],
    ['plu', "Consulter le plan local d'urbanisme en mairie", 'Un terrain vide en face est peut-être un futur immeuble.', ['https://www.geoportail-urbanisme.gouv.fr/', "Géoportail de l'urbanisme"]]]],
  ['Visiter', [
    ['plafond', 'Verrouiller mon prix plafond avant la visite', "Fixé après, il bouge avec l'émotion."],
    ['humidite', 'Chercher humidité, fissures en escalier, sols en pente', 'Méfiez-vous d’une peinture fraîche sur un seul mur.'],
    ['technique', 'Vérifier tableau électrique, chaudière, fenêtres, toiture, pression d’eau', 'Demandez les dates et les factures.'],
    ['retour', 'Revenir une deuxième fois, à une autre heure', 'Si possible avec un professionnel du bâtiment.'],
    ['mesure', 'Contrôler la surface', "En copropriété, une erreur de plus de 5 % sur la surface Carrez ouvre droit à une baisse de prix, à demander dans l'année."]]],
  ['Lire les documents', [
    ['pv', "Lire les trois derniers procès-verbaux d'assemblée générale", 'Ils révèlent travaux votés, impayés et conflits. Les travaux votés avant la vente sont en principe dus par le vendeur : faites-le écrire.'],
    ['fonds', 'Vérifier fonds de travaux, impayés et carnet d’entretien', 'Une copropriété endettée peut vous réclamer des appels de fonds.'],
    ['diagnostics', 'Lire tout le dossier de diagnostics', 'DPE, électricité, gaz, amiante, plomb, termites, assainissement, risques.'],
    ['charges', 'Obtenir les avis de taxe foncière et de charges', 'Les montants donnés à l’oral sont souvent optimistes.'],
    ['bail', 'Si le bien est loué, lire le bail et vérifier les paiements', 'Un locataire en place reste : vous reprenez son bail et son loyer.']]],
  ['Négocier', [
    ['comparables', "Imprimer les ventes comparables", 'Un argument chiffré pèse plus qu’un ressenti.'],
    ['devis', 'Faire chiffrer les travaux', 'Déduisez les devis, pas une estimation.'],
    ['ecrit', 'Faire une offre écrite, datée, valable 7 à 10 jours', 'Mentionnez le prêt. Ne versez jamais d’argent à ce stade : c’est interdit.'],
    ['renoncer', 'Accepter de perdre le bien au-dessus du plafond', 'Le meilleur achat est parfois celui que l’on ne fait pas.']]],
  ['Signer le compromis', [
    ['notaire', 'Prendre son propre notaire', 'Deux notaires se partagent les mêmes honoraires : cela ne coûte pas plus cher.'],
    ['condition', 'Écrire une condition de prêt précise : montant, taux maximal, durée', 'Trop vague, elle peut vous faire perdre le dépôt de garantie. Prévoyez 45 à 60 jours.'],
    ['clauses', 'Ajouter les autres conditions utiles', 'Permis, absence de servitude, vente de votre logement.'],
    ['sequestre', 'Verser le dépôt sur le compte du notaire', 'Souvent 5 à 10 %, négociable. Jamais directement au vendeur.']]],
  ['Obtenir le prêt', [
    ['dossiers', 'Déposer au moins deux dossiers complets', 'Comparez le TAEG, pas le taux affiché.'],
    ['assurance', "Comparer l'assurance à garanties équivalentes", 'La banque ne peut pas refuser une assurance équivalente.'],
    ['clausespret', 'Négocier remboursement anticipé, modularité et transfert', 'Les pénalités sont plafonnées à 6 mois d’intérêts et 3 % du capital restant dû.'],
    ['consommation', 'Ne souscrire aucun autre crédit avant la signature', 'Un nouveau crédit peut faire tomber l’accord.']]],
  ["Signer l'acte", [
    ['derniere', 'Revisiter le bien juste avant', 'Relevez les compteurs, vérifiez les équipements prévus et l’état.'],
    ['virement', "Confirmer le RIB du notaire par téléphone, à un numéro déjà connu", 'Piège grave : des escrocs envoient un faux RIB par courriel au moment du virement.'],
    ['habitation', "Assurer le logement dès le jour de la signature", 'Le notaire demande l’attestation.'],
    ['declaration', "Déclarer l'occupation du logement aux impôts", 'À faire en ligne, dans l’espace « Biens immobiliers ».']]],
];

const plus = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x; };
const iso = (x) => x.toISOString().slice(0, 10);
export function echeances(reception) {
  let r = plus(reception, 10);
  while ([0, 6].includes(r.getUTCDay())) r = plus(iso(r), 1);
  return [['Fin du droit de rétractation', iso(r), '10 jours après réception du compromis signé, reporté si ce jour tombe un week-end ou un jour férié (fériés non calculés)'], ['Demandes de prêt déposées', iso(plus(reception, 15)), 'recommandé, pour garder de la marge'], ["Durée minimale légale de la condition de prêt", iso(plus(reception, 30)), '1 mois. Vérifiez la date écrite dans votre compromis'], ['Accord de prêt', iso(plus(reception, 60)), 'si vous avez négocié 60 jours'], ["Signature de l'acte", iso(plus(reception, 90)), 'délai courant, environ 3 mois']];
}

export function vueParcours() {
  const faits = memoire.lire('etapes', {}), total = ETAPES.flatMap((e) => e[1]).length, compte = h('p', { class: 'intro' });
  const maj = () => { compte.textContent = `${Object.values(faits).filter(Boolean).length} points réglés sur ${total}.`; };
  const dates = h('div'), date = h('input', { type: 'date', value: memoire.lire('compromis', ''), onchange: () => { memoire.ecrire('compromis', date.value); calcule(); } });
  const calcule = () => dates.replaceChildren(date.value ? table(['Étape', 'Date', 'À savoir'], echeances(date.value).map(([a, b, c]) => h('tr', {}, h('td', { class: 'long' }, a), h('td', {}, periode(b)), h('td', { class: 'long' }, c)))) : '');
  maj(); calcule();
  return [h('section', {}, h('h1', {}, 'De la recherche aux clés'), compte),
    h('section', { class: 'bloc' }, h('h2', {}, 'Mes échéances'), h('label', { class: 'champ' }, h('span', {}, 'Compromis signé reçu le'), date), dates),
    h('ol', { class: 'etapes' }, ETAPES.map(([t, l]) => h('li', { class: 'bloc' }, h('h2', {}, t), h('ul', {}, l.map(([k, nom, aide, lien]) => h('li', {}, h('label', { class: 'case' }, h('input', { type: 'checkbox', checked: !!faits[k], onchange: (e) => { faits[k] = e.target.checked; memoire.ecrire('etapes', faits); maj(); } }), h('span', {}, nom, h('small', {}, aide))), lien && externe(...lien)))))))];
}

export function vueSources() {
  const age = (Date.now() - Date.parse(D.regles.verifieLe)) / 864e5;
  return [h('section', {}, h('h1', {}, 'Les données'), h('p', { class: 'intro' }, `Dernière mise à jour automatique : ${periode(D.meta.genere)}. Toutes les sources sont publiques et gratuites.`)),
    h('section', {}, table(['Source', 'Données de', 'État'], D.meta.sources.map((x) => h('tr', {}, h('td', { class: 'long' }, externe(x.url, x.nom)), h('td', {}, x.date ? periode(x.date) : '–'), h('td', { class: 'long' }, x.etat === 'ok' ? 'À jour' : x.etat === 'ancien' ? `Copie du ${periode(x.recupere)}, source non lue automatiquement` : 'Indisponible'))))),
    h('section', {}, h('h2', {}, 'Contrôles croisés'), h('p', {}, 'À chaque mise à jour, les chiffres clés sont comparés à une seconde source. Un écart trop grand sur les prix bloque la publication.'),
      table(['Donnée', '#Écart', 'Résultat', 'Méthode'], (D.meta.controles ?? []).map((x) => h('tr', {}, h('td', { class: 'long' }, x.nom), h('td', { class: 'n' }, pct(Math.abs(x.ecart))), h('td', { class: x.ok ? '' : 'erreur' }, x.ok ? 'Conforme' : 'À vérifier'), h('td', { class: 'long' }, x.aide))))),
    h('section', {}, h('h2', {}, 'Interrogées en direct'), h('p', {}, "Adresses (Géoplateforme de l'IGN), risques (Géorisques) et diagnostics énergétiques (ADEME). L'adresse saisie leur est envoyée pour obtenir la réponse.")),
    h('section', {}, h('h2', {}, 'Règles fiscales et bancaires'), h('p', { class: age > 200 ? 'erreur' : null }, `Relues le ${periode(D.regles.verifieLe)}. ${age > 200 ? 'Elles datent de plus de six mois : vérifiez-les avant de décider. ' : ''}Aucune API publique ne les fournit : elles se modifient à la main dans le fichier regles.json.`)),
    h('section', {}, h('h2', {}, 'Limites à connaître'), h('ul', {}, ["Les ventes sont publiées avec 4 à 10 mois de retard. L'outil les actualise avec l'indice Notaires-INSEE le plus local disponible.", "L'Alsace, la Moselle et Mayotte ne publient pas leurs prix de vente.", 'Seules les ventes d’un logement unique sont retenues. Les ventes en bloc et le neuf sur plan sont écartés.', 'La surface est celle du cadastre. Elle peut différer de la surface Carrez de l’annonce.', "Les loyers sont des loyers d'annonce, charges comprises. L'outil en retire 10 %. L'encadrement des loyers n'est pas pris en compte.", 'Les impôts sont simplifiés : ni surtaxe sur les plus-values élevées, ni CSG déductible, ni SCI.'].map((x) => h('li', {}, x))))];
}
