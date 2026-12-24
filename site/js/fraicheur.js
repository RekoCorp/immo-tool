// Quand chaque chiffre a été relu, et tous les combien sa source en publie un nouveau.
import { h, periode, table, externe } from './ui.js';
import { D } from './donnees.js';

const RYTHME = {
  jour: 'chaque jour ouvré', taux: 'chaque mois', production: 'chaque mois', etat: 'chaque mois', ventes: 'chaque mois',
  indices: 'chaque trimestre', valeur: 'chaque trimestre', irl: 'chaque trimestre', bri: 'chaque trimestre', usure: 'chaque trimestre, relu à la main',
  dvf: 'deux fois par an', etalab: 'deux fois par an',
  loyers: 'chaque année', revenus: 'chaque année', vacance: 'chaque année', fiscalite: 'chaque année', igedd: 'chaque année', zonage: 'à chaque arrêté', tlv: 'à chaque décret', encadrement: 'à chaque arrêté',
};
const ETAT = { ok: 'À jour', recent: 'À jour, copie récente', ancien: 'Source en panne, copie gardée', absent: 'Indisponible' };
const CLES = [['taux', 'Taux moyen des crédits', 'BCE, Banque de France'], ['jour', 'Taux des États', 'BCE'], ['dvf', 'Ventes réelles', 'DVF, data.gouv.fr'], ['indices', 'Évolution des prix', 'Notaires-INSEE'], ['loyers', 'Loyers', 'ANIL'], ['revenus', 'Revenus par ville', 'INSEE'], ['vacance', 'Logements vides', 'LOVAC, data.gouv.fr'], ['valeur', 'Prix face aux loyers et revenus', 'OCDE'], ['bri', 'Prix depuis 1970', 'BRI'], ['igedd', 'Revenus depuis 1965', 'IGEDD']];
/** Rythme de collecte, en une phrase. Le cron est dans .github/workflows/publier.yml. */
export const COLLECTE = 'L’outil relit ses sources tout seul, avec un passage programmé toutes les 2 heures. GitHub peut en retarder ou en sauter.';

const ligne = (x, nom, etat) => h('tr', {}, h('td', { class: 'long' }, nom, h('br', {}), h('span', { class: x.etat === 'ancien' || x.etat === 'absent' ? 'erreur' : 'doux' }, `${RYTHME[x.cle] ? `publié ${RYTHME[x.cle]}` : ''}${etat ? `. ${etat}` : ''}`)), h('td', {}, x.date ? periode(x.date) : '–'), h('td', {}, x.recupere ? periode(x.recupere) : '–'));
/** Les sources principales, visibles d'emblée sur la première page. */
export function fraicheur() {
  const s = new Map(D.meta.sources.map((x) => [x.cle, x])), l = CLES.filter(([k]) => s.has(k));
  return h('section', { id: 'sources' }, h('h2', {}, 'Les sources'), h('p', {}, h('strong', {}, COLLECTE), ' Les taux sont aussi relus à chaque ouverture, puis toutes les 15 minutes tant que la page reste ouverte. Un chiffre ne change que lorsque l’organisme en publie un nouveau.'),
    table(['Source et rythme', 'Chiffre de', 'Relu le'], l.map(([k, nom, qui]) => ligne(s.get(k), [h('strong', {}, nom), h('br', {}), externe(s.get(k).url, qui)]))),
    h('p', {}, h('a', { href: '#donnees' }, `Voir les ${D.meta.sources.length} sources`)));
}
/** Toutes les sources, avec leur lien et leur état. */
export const tableSources = (lien) => table(['Source et rythme', 'Chiffre de', 'Relu le'], D.meta.sources.map((x) => ligne(x, lien(x), ETAT[x.etat] ?? x.etat)));
