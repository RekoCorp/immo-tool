// Trouver une location pour y vivre : le bon loyer, les annonces, les pièges.
import { h, eur, nb, pct, memoire, champ, choix, suggestions, table, montants, onglets, externe } from './ui.js';
import { D, chercherCommune, encadrement } from './donnees.js';
import { loyerM2 } from './analyse.js';
import { plafondLegal } from './bail.js';
import { recherches } from './chasse.js';
import { SUIVIES } from './local.js';
import { fin } from './offre.js';
import { budgetLoyer, rappel } from './profil.js';
import { TAILLES } from './suivi.js';

export function vueChercherLocation() {
  const P = { ...memoire.lire('projet', {}) }, l = { type: 'app', bail: 'vide', ...memoire.lire('cherche', {}) }, villes = (memoire.lire('suivies', {}).villes ?? SUIVIES).map((x) => D.parCode.get(x)).filter(Boolean);
  if (!P.code || !D.parCode.has(P.code)) { const c = villes[0] ?? D.parCode.get(SUIVIES[0]); if (c) Object.assign(P, { code: c.code, nom: `${c.nom} (${c.dep})` }); }
  P.surface ??= 45;
  const forme = h('form', { class: 'bloc', onsubmit: (e) => e.preventDefault() }), corps = h('div', { class: 'resultats', 'aria-live': 'polite' });
  let t, tour = 0;
  const change = () => { memoire.ecrire('projet', { ...memoire.lire('projet', {}), code: P.code, nom: P.nom, surface: P.surface, pieces: P.pieces }); memoire.ecrire('cherche', l); memoire.ecrire('fin', fin); clearTimeout(t); t = setTimeout(montrer, 300); };
  const dessiner = () => {
    const e = { ville: P.code };
    forme.replaceChildren(...[
      villes.length > 1 && choix(e, 'ville', 'Mes villes', villes.slice(0, 4).map((c) => [c.code, c.nom]), () => { const c = D.parCode.get(e.ville); Object.assign(P, { code: c.code, nom: `${c.nom} (${c.dep})` }); change(); dessiner(); }),
      suggestions('Ville', P.nom, async (q) => chercherCommune(q), (x) => { if (x) { Object.assign(P, { code: x.code, nom: x.label }); change(); dessiner(); } }, { exemple: 'Nom ou code postal' }),
      choix(l, 'type', 'Type', [['app', 'Appartement'], ['mai', 'Maison']], change), choix(l, 'bail', 'Bail', [['vide', 'Vide'], ['meuble', 'Meublé']], change),
      h('div', { class: 'champs' }, champ(P, 'surface', 'Surface', { unite: 'm²' }, change), champ(P, 'pieces', 'Pièces', {}, change), champ(fin, 'loyerMax', 'Loyer maximal', { unite: '€/mois', aide: fin.revenus > 0 ? 'vide : un tiers de vos revenus' : 'charges comprises' }, change)), rappel()].filter(Boolean));
  };
  async function montrer() {
    const ici = ++tour, c = D.parCode.get(P.code), surface = P.surface > 0 ? P.surface : 45, pieces = P.pieces > 0 ? P.pieces : surface <= 50 ? 2 : 3, meuble = l.bail === 'meuble', plus = meuble ? 1.1 : 1;
    const m2 = c && loyerM2(c, l.type, pieces, surface);
    if (!m2) { corps.replaceChildren(h('p', {}, c ? `Pas de loyer publié pour ${c.nom}. Relevez-le sur cinq annonces.` : 'Choisissez une ville.')); return; }
    const enc = await encadrement(c).catch(() => null);
    if (ici !== tour) return;
    const loyer = m2 * surface * plus, b = budgetLoyer(), legal = plafondLegal(enc, { surface, pieces, meuble, type: l.type }), R = D.regles.location.honoraires, max = b ?? loyer * 1.1, m2max = b ? Math.floor(b / (m2 * plus)) : null;
    const hono = ((c.zone === 'A bis' ? R.tresTendue : c.tendue ? R.tendue : R.autre) + R.etatLieux) * surface, hc = loyer * 0.9;
    const tailles = [...new Set([...TAILLES, surface])].sort((a, b) => a - b);
    corps.replaceChildren(...[
      h('section', { class: `verdict feu ${b == null ? 'neutre' : loyer <= b ? 'vert' : loyer <= b * 1.1 ? 'orange' : 'non'}` }, h('h2', { class: 'titre-verdict' }, b == null ? `Comptez ${eur(loyer)} par mois à ${c.nom}` : loyer <= b ? `Votre budget passe à ${c.nom}` : loyer <= b * 1.1 ? `C'est juste à ${c.nom}` : `Trop cher pour vous à ${c.nom}`),
        h('p', {}, `${nb(surface)} m² s'y louent autour de ${eur(loyer)} par mois, charges comprises.`, b == null ? ' Ajoutez vos revenus pour savoir si cela passe.' : loyer <= b ? ` Il vous reste ${eur(b - loyer)} de marge sur votre maximum de ${eur(b)}.` : ` Votre maximum est de ${eur(b)}, ce qui correspond à ${nb(m2max)} m².`)),
      montants([['Loyer habituel', `${eur(loyer)}/mois`, `${pct(m2 * plus).replace(' %', '')} €/m², charges comprises`, 'phare'], ['Négociez au-dessus de', eur(loyer * 1.1), 'soit 10 % au-dessus de l’habitude'], ['Méfiez-vous en dessous de', eur(loyer * 0.8), 'souvent une arnaque : ne payez rien avant la visite'],
        legal && ['Plafond légal, au plus', eur(legal.loyer), 'hors charges, dans le quartier le plus cher'], ["À prévoir à l'entrée", eur(loyer + hc * (meuble ? 2 : 1) + hono), 'premier loyer, dépôt et honoraires maximaux'], m2max && ['Surface pour votre budget', `${nb(m2max)} m²`, `à ${eur(b)} par mois`]]),
      h('section', {}, h('h2', {}, 'Voir les annonces'), h('p', {}, `Recherches déjà réglées : ${eur(Math.ceil(max / 10) * 10)} au plus, à partir de ${nb(surface * 0.85)} m², les plus récentes d'abord. Créez une alerte et répondez dans la journée.`),
        h('div', { class: 'actions' }, recherches(c, { type: l.type, prix: max, surface, louer: true }).map(([nom, url]) => externe(url, `Chercher sur ${nom}`))),
        h('p', {}, h('a', { class: 'suite', href: '#louer/analyser' }, 'Analyser une annonce'))),
      villes.length > 0 && h('section', {}, h('h2', {}, 'Le loyer par mois dans mes villes'), table(['Ville', ...tailles.map((m) => `#${nb(m)} m²`), 'Plafonné'], villes.map((v) => ({ v, x: loyerM2(v, l.type, pieces, surface) })).filter((v) => v.x).sort((x, y) => x.x - y.x).map(({ v, x }) => h('tr', { class: v.code === c.code ? 'retenu' : null }, h('td', { class: 'long' }, v.nom), tailles.map((m) => h('td', { class: 'n' }, eur(loyerM2(v, l.type, pieces, m) * m * plus))), h('td', {}, v.enc ? 'Oui' : 'Non'))))),
      h('p', { class: 'doux' }, `Loyers d'annonce estimés par l'ANIL${meuble ? ', majorés de 10 % pour un meublé' : ''}. C'est une moyenne de ville : le quartier et l'état comptent. Les annonces restent sur leurs sites, l'outil ne les copie pas.`)].filter(Boolean));
  }
  dessiner(); montrer();
  return [onglets('louer', ''), h('section', {}, h('h1', {}, 'Trouver ma location')), h('div', { class: 'duo inverse' }, h('div', { class: 'colle' }, forme), corps)];
}
