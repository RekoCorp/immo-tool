import { h, periode } from './ui.js';
import { D, demarrer } from './donnees.js';
import { vueProjet } from './marche.js';
import { vueSuivi } from './suivi.js';
import { vueChercherLocation } from './louer.js';
import { vueInvestir } from './investir.js';
import { vuePlus, vueProfil } from './profil.js';
import { vueOffre } from './offre.js';
import { vueGarage, vueLocation } from './autres-offres.js';
import { vueVilles } from './villes.js';
import { vuePret } from './pret.js';
import { vueTrouver } from './trouver.js';
import { bandeau, vueInstaller } from './installer.js';
import { vueParcours, vueSources } from './parcours.js';

const OFFRE = { louer: vueLocation, garage: vueGarage, acheter: vueOffre, projet: vueProjet, etapes: () => vueParcours() }, LOUER = { analyser: vueLocation, etapes: () => vueParcours('louer') };
const VUES = { marche: vueSuivi, louer: (arg) => (LOUER[arg] ?? vueChercherLocation)(), offre: (arg) => (OFFRE[arg] ?? vueTrouver)(), investir: vueInvestir, plus: vuePlus, profil: vueProfil, villes: vueVilles, pret: vuePret, parcours: vueParcours, donnees: vueSources, installer: vueInstaller };
/** Onglet allumé dans la barre du bas pour chaque page. */
const onglet = (cle, arg) => ['marche', 'louer', 'investir'].includes(cle) ? cle : cle === 'offre' ? (arg === 'louer' ? 'louer' : 'offre') : cle === 'parcours' ? (arg === 'louer' ? 'louer' : 'offre') : 'plus';
const main = document.getElementById('contenu');

function aller(premier) {
  const [nom, arg] = location.hash.slice(1).split('/'), cle = Object.hasOwn(VUES, nom) ? nom : 'marche';
  main.replaceChildren(...[cle === 'marche' && bandeau(), ...VUES[cle](arg)].filter(Boolean));
  document.querySelectorAll('nav a').forEach((a) => a.getAttribute('href') === `#${onglet(cle, arg)}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (premier !== true) { scrollTo(0, 0); main.focus({ preventScroll: true }); }
}

try {
  await demarrer();
  const ko = D.meta.sources.filter((x) => !['ok', 'recent'].includes(x.etat)).length;
  document.getElementById('fraicheur').append(`Données du ${periode(D.meta.genere)}, ventes connues jusqu'au ${periode(D.meta.dvfFin)}${ko ? `, ${ko} source${ko > 1 ? 's' : ''} à vérifier` : ''}. `, h('a', { href: '#donnees' }, 'Sources et limites'), '. ', h('a', { href: '#installer' }, 'Installer l’application'));
  addEventListener('hashchange', aller);
  document.querySelector('.evitement').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
  aller(true);
} catch (e) {
  console.error(e);
  main.replaceChildren(h('section', {}, h('h1', {}, 'Les données ne se chargent pas'), h('p', {}, "Vérifiez votre connexion et rechargez la page. Si le site vient d'être créé, la première collecte prend une vingtaine de minutes : suivez-la dans l'onglet Actions du dépôt GitHub.")));
}
