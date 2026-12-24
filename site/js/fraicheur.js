// Quand chaque chiffre a été relu, et tous les combien sa source en publie un nouveau.
import { h, periode, table } from './ui.js';
import { D } from './donnees.js';

const RYTHME = {
  jour: 'chaque jour ouvré', taux: 'chaque mois', production: 'chaque mois', etat: 'chaque mois', ventes: 'chaque mois',
  indices: 'chaque trimestre', valeur: 'chaque trimestre', irl: 'chaque trimestre', bri: 'chaque trimestre', usure: 'chaque trimestre, relu à la main',
  dvf: 'deux fois par an', etalab: 'deux fois par an',
  loyers: 'chaque année', revenus: 'chaque année', vacance: 'chaque année', fiscalite: 'chaque année', igedd: 'chaque année', zonage: 'à chaque arrêté', tlv: 'à chaque décret', encadrement: 'à chaque arrêté',
};
const ETAT = { ok: 'À jour', recent: 'À jour, copie récente', ancien: 'Source en panne, copie gardée', absent: 'Indisponible' };
const CLES = [['taux', 'Taux moyen des crédits'], ['jour', 'Taux des États, zone euro'], ['indices', 'Évolution des prix'], ['dvf', 'Ventes réelles'], ['loyers', 'Loyers'], ['revenus', 'Revenus par ville'], ['valeur', 'Prix comparés aux revenus et loyers']];

const ligne = (x, nom, etat) => h('tr', {}, h('td', { class: 'long' }, nom, h('br', {}), h('span', { class: x.etat === 'ancien' || x.etat === 'absent' ? 'erreur' : 'doux' }, `${RYTHME[x.cle] ?? ''}${etat ? `. ${etat}` : ''}`)), h('td', {}, x.date ? periode(x.date) : '–'), h('td', {}, x.recupere ? periode(x.recupere) : '–'));
/** L'essentiel, sur la première page. */
export function fraicheur() {
  const s = new Map(D.meta.sources.map((x) => [x.cle, x]));
  return h('details', {}, h('summary', {}, 'Quand les chiffres ont été actualisés'),
    h('p', {}, 'L’outil relit toutes ses sources plusieurs fois par jour, tout seul. Un chiffre ne change que lorsque l’organisme en publie un nouveau.'),
    table(['Mis à jour par la source', 'Chiffre de', 'Relu le'], CLES.filter(([k]) => s.has(k)).map(([k, n]) => ligne(s.get(k), n))), h('p', {}, h('a', { href: '#donnees' }, 'Toutes les sources')));
}
/** Toutes les sources, avec leur lien et leur état. */
export const tableSources = (lien) => table(['Mis à jour par la source', 'Chiffre de', 'Relu le'], D.meta.sources.map((x) => ligne(x, lien(x), ETAT[x.etat] ?? x.etat)));
