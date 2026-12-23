import { h, eur, nb, pct, memoire, champ, choix, suggestions, table, montants, onglets, externe } from './ui.js';
import { D, chercherAdresse, chercherCommune, serieCommune } from './donnees.js';
import { fin, preparerOffre } from './offre.js';
import { evaluer } from './projet.js';
import { AVIS, SUIVIES, declencheur, viser } from './local.js';
import { frequences, lireAnnonce, recherches, surX } from './chasse.js';

const arrondi = (x) => Math.floor(x / 500) * 500;
const SIGNAUX = [
  ['En ligne depuis plus de deux mois', 'Triez par date et regardez la fin de liste. Le vendeur a déjà entendu des refus.'],
  ['Prix déjà baissé', 'Plusieurs sites l’affichent. Une baisse en annonce souvent une autre.'],
  ['« À rafraîchir », « gros potentiel », DPE F ou G', 'Beaucoup d’acheteurs fuient. Chiffrez les travaux avec un artisan, puis déduisez-les du prix.'],
  ['Succession, divorce, mutation', 'La vente est pressée : soyez prêt, avec un accord de principe de la banque.'],
  ['Vendu loué', 'Le prix est plus bas, mais vous reprenez le bail. À éviter pour y habiter tout de suite.'],
];
const VENTES = [
  ['Ventes interactives des notaires', 'Offres en ligne, parfois avec une mise à prix basse.', 'https://www.immobilier.notaires.fr/'],
  ['Ventes de l’État', 'Logements et bâtiments publics, par appel d’offres.', 'https://cessions.immobilier-etat.gouv.fr/'],
  ['Ventes judiciaires', 'Saisies, avec un avocat obligatoire.', 'https://www.licitor.com/'],
];

/** Page « Trouver » : où et comment dénicher un bien au prix à viser. */
export function vueTrouver() {
  const P = { but: 'habiter', type: 'app', ...memoire.lire('projet', {}) }, S = memoire.lire('suivies', {}), forme = h('form', { class: 'bloc', onsubmit: (e) => e.preventDefault() }), corps = h('div', { class: 'resultats', 'aria-live': 'polite' });
  if (!P.code || !D.parCode.has(P.code)) { const c = D.parCode.get((S.villes ?? SUIVIES)[0]); if (c) Object.assign(P, { code: c.code, nom: `${c.nom} (${c.dep})` }); }
  P.surface ??= P.type === 'app' ? 60 : 90;
  let t, tour = 0;
  const change = () => { memoire.ecrire('projet', P); memoire.ecrire('fin', fin); clearTimeout(t); t = setTimeout(montrer, 300); };
  const dessiner = () => {
    const suivies = (S.villes ?? SUIVIES).map((x) => D.parCode.get(x)).filter(Boolean), e = { ville: P.code };
    forme.replaceChildren(...[
      suivies.length > 1 && choix(e, 'ville', 'Mes villes', suivies.map((c) => [c.code, c.nom]), () => { const c = D.parCode.get(e.ville); Object.assign(P, { code: c.code, nom: `${c.nom} (${c.dep})`, pm2: null }); change(); dessiner(); }),
      suggestions('Ville', P.nom, async (q) => chercherCommune(q), (x) => { if (x) { Object.assign(P, { code: x.code, nom: x.label, pm2: null }); change(); dessiner(); } }, { exemple: 'Nom ou code postal' }),
      choix(P, 'type', 'Type', [['app', 'Appartement'], ['mai', 'Maison']], change), choix(P, 'but', 'Pour', [['habiter', 'Y habiter'], ['louer', 'Louer']], () => { change(); dessiner(); }),
      h('div', { class: 'champs' }, champ(P, 'surface', 'Surface', { unite: 'm²' }, change), P.but === 'habiter' && champ(fin, 'mensMax', 'Mensualité maximale', { unite: '€/mois' }, change), champ(fin, 'apport', 'Apport', { unite: '€', aide: 'vide : 10 % du prix' }, change))].filter(Boolean));
  };
  async function montrer() {
    const ici = ++tour, c = D.parCode.get(P.code), ctx = { regles: D.regles, meta: D.meta }, horizon = +(S.horizon ?? 8);
    const e = c && evaluer(P, fin, c, ctx);
    if (!e) { corps.replaceChildren(h('p', {}, c ? `Pas de prix public fiable pour ${P.type === 'app' ? 'les appartements' : 'les maisons'} à ${c.nom}. Essayez l'autre type ou une ville voisine.` : 'Choisissez une ville.')); return; }
    const v = viser(e, c, P, fin, ctx, horizon), m2 = v.prix / P.surface, s = await serieCommune(c.code).catch(() => null);
    if (ici !== tour) return;
    const f = frequences(s?.[P.type]?.chasse, m2), feu = !f ? 'neutre' : f.part >= 15 ? 'vert' : f.part >= 4 ? 'orange' : 'neutre', dec = declencheur(c, { ...P }, e.prix, fin, ctx, horizon);
    const secteurs = f?.secteurs.filter((x) => x.part >= 1).slice(0, 10) ?? [], prixMax = Math.min(v.prix * 1.1, e.cible != null ? Math.max(e.prixMax, v.prix) : Infinity);
    corps.replaceChildren(...[
      h('section', { class: `verdict feu ${feu}` }, h('h2', { class: 'titre-verdict' }, !f ? `Visez ${eur(arrondi(v.prix))} à ${c.nom}` : f.part >= 15 ? `Il s'en vend régulièrement à ${c.nom}` : f.part >= 4 ? `C'est rare, mais ça existe à ${c.nom}` : `Presque introuvable à ${c.nom} aujourd'hui`),
        h('p', {}, f ? `À ${eur(m2)}/m² ou moins : ${surX(f.part)} depuis deux ans, soit environ ${nb(f.parAn)} par an, toutes tailles confondues. ${f.part >= 4 ? 'Il faut être prêt avant les autres.' : 'Changez de taille, de secteur ou de ville, ou attendez le déclencheur.'}` : 'Pas assez de ventes pour dire à quelle fréquence ce prix se présente.')),
      montants([['Prix à viser', eur(arrondi(v.prix)), `${nb(P.surface)} m², travaux à déduire`, 'phare'], ['Prix médian', eur(arrondi(e.prix)), `${eur(e.pm2)}/m², ramené à aujourd'hui`], ['Écart à obtenir', pct(v.baisse, 0), 'sous le prix médian'],
        dec.seul === dec.actuel ? ['Déclencheur', 'Atteint', 'au prix courant, l’achat est gagnant'] : dec.seul != null && dec.actuel - dec.seul <= 2.5 ? ['Déclencheur', `Crédit à ${pct(dec.seul, 2)}`, `sans baisse de prix. Aujourd'hui ${pct(dec.actuel, 2)}`] : dec.avec ? ['Déclencheur', `Crédit à ${pct(dec.avec[1], 2)}`, `avec des prix ${dec.avec[0]} % plus bas`] : ['Déclencheur', 'Le prix', 'le crédit seul ne suffira pas']]),
      h('section', {}, h('h2', {}, 'Voir les annonces à ce prix'), h('p', {}, `Recherches déjà réglées : ${eur(Math.ceil(prixMax / 1000) * 1000)} au plus, à partir de ${nb(P.surface * 0.85)} m², les plus récentes d'abord. Créez une alerte sur chaque site : vous serez prévenu le premier.`),
        h('div', { class: 'actions' }, recherches(c, { type: P.type, prix: prixMax, surface: P.surface }).map(([nom, url]) => externe(url, `Chercher sur ${nom}`))),
        h('p', { class: 'doux' }, 'L’annonce s’ouvre sur leur site. Copiez son texte, puis collez-le dans « Acheter un logement » pour l’analyser.'), h('p', {}, h('a', { class: 'suite', href: '#offre/acheter', onclick: () => preparerOffre(P) }, 'Analyser une annonce'))),
      secteurs.length > 0 && h('section', {}, h('h2', {}, 'Où ces prix se trouvent'), table(['Autour de', '#Ventes à ce prix', '#Prix médian'], secteurs.map((x) => h('tr', {}, h('td', { class: 'long' }, x.nom || 'Secteur sans nom'), h('td', { class: 'n' }, `${pct(x.part, 0)} sur ${nb(x.n)}`), h('td', { class: 'n' }, `${eur(x.mediane)}/m²`)))),
        h('p', { class: 'doux' }, 'Zones d’environ 500 mètres, ventes des deux dernières années. Un secteur moins cher n’est pas une affaire en soi : le loyer et la revente y sont aussi plus bas. La vraie affaire est un bien sous le prix de son propre secteur, et c’est ce que vérifie l’analyse d’une annonce.')),
      f?.tailles.length > 1 && h('section', {}, h('h2', {}, 'Quelle taille viser'), table(['Surface', '#Ventes à ce prix au m²', '#Prix médian'], f.tailles.map((x) => h('tr', { class: P.surface >= x.de && (x.a == null || P.surface < x.a) ? 'retenu' : null }, h('td', {}, x.a == null ? `${x.de} m² et plus` : x.de === 0 ? `Moins de ${x.a} m²` : `${x.de} à ${x.a} m²`), h('td', { class: 'n' }, pct(x.part, 0)), h('td', { class: 'n' }, `${eur(x.mediane)}/m²`))))),
      h('section', {}, h('h2', {}, 'Repérer un vendeur prêt à négocier'), h('ul', { class: 'leviers' }, SIGNAUX.map(([a, b]) => h('li', {}, h('strong', {}, a), h('span', {}, b))))),
      h('section', {}, h('h2', {}, 'Les ventes que peu de gens regardent'), h('ul', { class: 'leviers' }, VENTES.map(([a, b, u]) => h('li', {}, h('strong', {}, externe(u, a)), h('span', {}, b)))), h('p', { class: 'doux' }, 'Aux enchères, aucune annulation si la banque refuse : ayez votre financement avant. Visitez, lisez le cahier des conditions de vente et comptez les frais en plus du prix.')),
    ].filter(Boolean));
  }
  dessiner(); montrer();
  return [onglets('offre', ''), h('section', {}, h('h1', {}, 'Trouver une bonne affaire')), h('div', { class: 'duo inverse' }, h('div', { class: 'colle' }, forme), corps)];
}

/** Boîte « Coller une annonce » : remplit l'offre `o`, puis appelle `fini`. */
export function collerAnnonce(o, location, fini) {
  const zone = h('textarea', { rows: 5, 'aria-label': "Texte de l'annonce", placeholder: "Copiez tout le texte de l'annonce, puis collez-le ici" }), etat = h('p', { class: 'doux', role: 'status' });
  const NOMS = { prix: 'prix', loyer: 'loyer', surface: 'surface', pieces: 'pièces', type: 'type', dpe: 'DPE', charges: 'charges', copro: 'copropriété', taxeFonciere: 'taxe foncière', terrain: 'terrain', depot: 'dépôt', honoraires: 'honoraires', annee: 'année', bail: 'bail' };
  const lire = async () => {
    const r = lireAnnonce(zone.value, location), trouves = Object.keys(NOMS).filter((k) => r[k] != null);
    if (!trouves.length) { etat.textContent = "Rien de reconnu. Vérifiez que le texte contient le prix et la surface."; return; }
    if (r.type === 'gar') { etat.textContent = 'C’est un garage ou un parking : utilisez « Acheter un garage ».'; return; }
    etat.textContent = 'Lecture…';
    // Une nouvelle annonce remplace l'ancienne : rien ne doit traîner du bien précédent.
    for (const k of ['adresse', 'code', 'lat', 'lon', 'prix', 'surface', 'pieces', 'terrain', 'travaux', 'copro', 'taxeFonciere', 'loyer', 'charges', 'depot', 'honoraires', 'annee', 'dpe']) delete o[k];
    for (const k of trouves) o[k] = r[k];
    let a = null;
    if (r.cp || r.ville) {
      try { a = (await chercherAdresse([r.rue, r.cp, r.ville].filter(Boolean).join(' '))).find((x) => !r.cp || x.code.slice(0, 2) === r.cp.slice(0, 2) || r.cp.startsWith('20')) ?? null; } catch { /* service indisponible : on se rabat sur la commune */ }
      if (!a) { const c = chercherCommune(r.cp ?? r.ville)[0]; if (c) a = { label: `${c.cp} ${c.nom}`, code: c.code, precis: false }; }
      if (a) Object.assign(o, { adresse: a.label, code: a.code, lat: a.precis ? a.lat : null, lon: a.precis ? a.lon : null });
    }
    fini(`Trouvé : ${[...(a ? [a.label] : []), ...trouves.map((k) => NOMS[k])].join(', ')}. Vérifiez avant de décider.${a ? '' : ' Indiquez l’adresse ou la ville.'}`);
  };
  return h('details', { class: 'coller' }, h('summary', {}, 'Coller une annonce'), zone, h('button', { type: 'button', onclick: lire }, 'Remplir avec cette annonce'), etat);
}
