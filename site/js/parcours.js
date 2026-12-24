import { h, memoire, pct, table, externe, onglets, periode } from './ui.js';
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

const ETAPES_LOUER = [
  ['Fixer mon budget', [
    ['l-budget', 'Viser un loyer charges comprises sous un tiers de mes revenus', "Ajoutez l'énergie, l'assurance et internet : c'est le vrai coût du logement."],
    ['l-aides', 'Simuler mes aides avant de chercher', "L'aide au logement dépend de vos revenus, de la ville et du loyer.", ['https://www.caf.fr/', 'Simulateur de la CAF']],
    ['l-visale', 'Demander une garantie Visale', 'Elle remplace un garant, gratuitement, pour les moins de 31 ans et beaucoup de salariés.', ['https://www.visale.fr/', 'Tester mon éligibilité']],
    ['l-entree', "Prévoir l'argent du premier mois", 'Loyer, dépôt de garantie, honoraires, déménagement : souvent trois mois de loyer. Action Logement peut avancer le dépôt sans intérêts.']]],
  ['Préparer un dossier solide', [
    ['l-dossier', 'Créer un DossierFacile', "Service public gratuit : dossier vérifié, documents marqués contre l'usurpation d'identité.", ['https://www.dossierfacile.logement.gouv.fr/', 'DossierFacile']],
    ['l-interdits', 'Refuser les pièces interdites', "Relevé de compte, carte Vitale, chèque de réservation, dossier médical : un bailleur n'a pas le droit de les demander."],
    ['l-reactif', 'Répondre aux annonces dans la journée', 'Message court : qui, revenus, garant, date, disponibilités de visite.']]],
  ['Repérer les pièges avant la visite', [
    ['l-arnaque', "Ne jamais payer avant la visite et la signature", "Loyer très bas, propriétaire à l'étranger, virement ou coupon demandé : c'est une arnaque."],
    ['l-loyer', 'Passer l’annonce dans « Analyser une annonce »', 'Elle le compare au marché et, là où il existe, au plafond légal du quartier.'],
    ['l-dpe', "Écarter les logements classés G, chiffrer les F et E", "Un petit loyer avec de grosses factures coûte plus cher qu'un loyer moyen bien isolé."]]],
  ['Visiter', [
    ['l-humidite', 'Chercher humidité, moisissures, aérations bouchées', 'Ouvrez les placards, touchez les murs froids, sentez.'],
    ['l-tests', "Tester eau chaude, pression, chauffage, prises, fenêtres, réseau mobile", 'Demandez les factures d’énergie de l’an dernier.'],
    ['l-voisins', 'Revenir le soir et parler à un voisin', 'Bruit, ascenseur, charges, relation avec le bailleur.'],
    ['l-charges', 'Demander ce que couvrent les charges', 'Une provision est régularisée chaque année sur justificatifs. Un forfait ne l’est jamais.']]],
  ['Signer le bail', [
    ['l-bail', 'Lire tout le bail avant de signer', "Surface, loyer hors charges, charges, durée, dernier loyer du locataire précédent, plafond légal s'il existe."],
    ['l-depot', 'Vérifier le dépôt : un mois en vide, deux en meublé', 'Hors charges. Interdit pour un bail mobilité.'],
    ['l-frais', "Vérifier les honoraires d'agence", "Plafonnés au m². La visite, le dossier, le bail et l'état des lieux seulement. Rien à payer si vous louez à un particulier."],
    ['l-assurance', "Assurer le logement avant la remise des clés", "Obligatoire. Comparez : celle de l'agence n'est jamais imposée."]]],
  ['Entrer', [
    ['l-edl', "Faire un état des lieux minutieux, avec photos datées", "C'est lui qui décide si vous récupérez votre dépôt. Notez chaque rayure."],
    ['l-10j', "Le compléter dans les 10 jours si besoin", 'Et pendant le premier mois de chauffe pour les radiateurs.'],
    ['l-compteurs', 'Relever les compteurs et choisir son énergie', "Le contrat du locataire précédent ne vous engage pas."]]],
  ['Vivre et partir sans rien perdre', [
    ['l-revision', "Contrôler chaque hausse de loyer", "Une fois par an au plus, si le bail le prévoit, dans la limite de l'indice officiel. Aucune hausse pour un DPE F ou G."],
    ['l-regul', 'Demander les justificatifs des charges', 'Vous pouvez réclamer un trop-payé sur trois ans.'],
    ['l-preavis', 'Donner son préavis par lettre recommandée', "Un mois en meublé ou en zone tendue, trois mois sinon, sauf motif prévu par la loi : mutation, perte d'emploi, santé."],
    ['l-retour', 'Récupérer son dépôt de garantie', "Un mois si l'état des lieux est conforme, deux sinon. Au-delà, 10 % du loyer hors charges s'ajoutent par mois de retard."],
    ['l-litige', 'En cas de conflit, saisir la conciliation', "Gratuit. L'ADIL de votre département conseille aussi gratuitement.", ['https://www.anil.org/lanil-et-les-adil/votre-adil/', 'Trouver mon ADIL']]]],
];

const plus = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x; };
const iso = (x) => x.toISOString().slice(0, 10);
export function echeances(reception) {
  let r = plus(reception, 10);
  while ([0, 6].includes(r.getUTCDay())) r = plus(iso(r), 1);
  return [['Fin du droit de rétractation', iso(r), '10 jours après réception du compromis signé, reporté si ce jour tombe un week-end ou un jour férié (fériés non calculés)'], ['Demandes de prêt déposées', iso(plus(reception, 15)), 'recommandé, pour garder de la marge'], ["Durée minimale légale de la condition de prêt", iso(plus(reception, 30)), '1 mois. Vérifiez la date écrite dans votre compromis'], ['Accord de prêt', iso(plus(reception, 60)), 'si vous avez négocié 60 jours'], ["Signature de l'acte", iso(plus(reception, 90)), 'délai courant, environ 3 mois']];
}

export function vueParcours(arg) {
  const louer = arg === 'louer', LISTE = louer ? ETAPES_LOUER : ETAPES, cles = LISTE.flatMap((e) => e[1].map((x) => x[0]));
  const faits = memoire.lire('etapes', {}), total = LISTE.flatMap((e) => e[1]).length, compte = h('p', { class: 'intro' });
  const maj = () => { compte.textContent = `${cles.filter((k) => faits[k]).length} points réglés sur ${total}.`; };
  const dates = h('div'), date = h('input', { type: 'date', value: memoire.lire('compromis', ''), onchange: () => { memoire.ecrire('compromis', date.value); calcule(); } });
  const calcule = () => dates.replaceChildren(date.value ? table(['Étape', 'Date', 'À savoir'], echeances(date.value).map(([a, b, c]) => h('tr', {}, h('td', { class: 'long' }, a), h('td', {}, periode(b)), h('td', { class: 'long' }, c)))) : '');
  maj(); calcule();
  return [onglets(louer ? 'louer' : 'offre', 'etapes'), h('section', {}, h('h1', {}, louer ? 'Louer sans se faire avoir' : 'De la recherche aux clés'), compte),
    !louer && h('section', { class: 'bloc' }, h('h2', {}, 'Mes échéances'), h('label', { class: 'champ' }, h('span', {}, 'Compromis signé reçu le'), date), dates),
    h('ol', { class: 'etapes' }, LISTE.map(([t, l]) => h('li', { class: 'bloc' }, h('h2', {}, t), h('ul', {}, l.map(([k, nom, aide, lien]) => h('li', {}, h('label', { class: 'case' }, h('input', { type: 'checkbox', checked: !!faits[k], onchange: (e) => { faits[k] = e.target.checked; memoire.ecrire('etapes', faits); maj(); } }), h('span', {}, nom, h('small', {}, aide))), lien && externe(...lien)))))))];
}

export function vueSources() {
  const age = (Date.now() - Date.parse(D.regles.verifieLe)) / 864e5;
  return [h('section', {}, h('h1', {}, 'Les données'), h('p', { class: 'intro' }, `Dernière mise à jour automatique : ${periode(D.meta.genere)}. Toutes les sources sont publiques et gratuites.`)),
    h('section', {}, table(['Source', 'Données de', 'État'], D.meta.sources.map((x) => h('tr', {}, h('td', { class: 'long' }, externe(x.url, x.nom)), h('td', {}, x.date ? periode(x.date) : '–'), h('td', { class: 'long' }, x.etat === 'ok' ? 'À jour' : x.etat === 'recent' ? 'À jour, relue dans les dix derniers jours' : x.etat === 'ancien' ? `Copie du ${periode(x.recupere)}, source non lue automatiquement` : 'Indisponible'))))),
    h('section', {}, h('h2', {}, 'Contrôles croisés'), h('p', {}, 'À chaque mise à jour, les chiffres clés sont comparés à une seconde source. Un écart trop grand sur les prix bloque la publication.'),
      table(['Donnée', '#Écart', 'Résultat', 'Méthode'], (D.meta.controles ?? []).map((x) => h('tr', {}, h('td', { class: 'long' }, x.nom), h('td', { class: 'n' }, pct(Math.abs(x.ecart))), h('td', { class: x.ok ? '' : 'erreur' }, x.ok ? 'Conforme' : 'À vérifier'), h('td', { class: 'long' }, x.aide))))),
    h('section', {}, h('h2', {}, 'Interrogées en direct'), h('p', {}, "Adresses (Géoplateforme de l'IGN), risques (Géorisques) et diagnostics énergétiques (ADEME). L'adresse saisie leur est envoyée pour obtenir la réponse.")),
    h('section', {}, h('h2', {}, 'Règles fiscales et bancaires'), h('p', { class: age > 200 ? 'erreur' : null }, `Relues le ${periode(D.regles.verifieLe)}. ${age > 200 ? 'Elles datent de plus de six mois : vérifiez-les avant de décider. ' : ''}Aucune API publique ne les fournit : elles se modifient à la main dans le fichier regles.json.`)),
    h('section', {}, h('h2', {}, 'Limites à connaître'), h('ul', {}, ["Les ventes sont publiées avec 4 à 10 mois de retard. L'outil les actualise avec l'indice Notaires-INSEE le plus local disponible.", "L'Alsace, la Moselle et Mayotte ne publient pas leurs prix de vente.", 'Seules les ventes d’un logement unique sont retenues. Les ventes en bloc et le neuf sur plan sont écartés.', 'La surface est celle du cadastre. Elle peut différer de la surface Carrez de l’annonce.', "Les loyers sont des loyers d'annonce, charges comprises. L'outil en retire 10 %. Le plafond légal n'est vérifié que dans l'analyse d'une location.", 'Un garage vendu seul est classé « dépendance » : quelques caves s’y glissent et tirent le prix médian vers le bas.', 'Les impôts sont simplifiés : ni surtaxe sur les plus-values élevées, ni CSG déductible, ni SCI.'].map((x) => h('li', {}, x))))];
}
