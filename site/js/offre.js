import { h, eur, nb, pct, evo, periode, memoire, champ, choix, liste, coche, suggestions, table, montants, onglets, externe } from './ui.js';
import { D, VILLES, chercherAdresse, ventesAutour, risques, dpeAutour } from './donnees.js';
import { estimer } from './estimation.js';
import { REGIMES } from './finance.js';
import { DECOTE, analyser, hypotheses, indiceLocal } from './analyse.js';
import { collerAnnonce } from './trouver.js';
import { reglette } from './graphiques.js';

const o = { type: 'app', projet: 'habiter', ...memoire.lire('offre', {}) };
export const fin = memoire.lire('fin', {});
/** Reprend le projet déjà saisi, sans effacer une annonce déjà saisie du même type. */
export function preparerOffre(p) {
  if (o.type !== p.type || o.projet !== p.but) for (const k of Object.keys(o)) delete o[k];
  Object.assign(o, { type: p.type, projet: p.but, surface: o.surface ?? p.surface, pieces: o.pieces ?? p.pieces });
  // Un prix saisi ailleurs décrit un bien précis : il remplace l'annonce précédente.
  if (p.prix > 0) Object.assign(o, { prix: p.prix, surface: p.surface, pieces: p.pieces, loyer: p.loyer ?? null, travaux: p.travaux ?? null, adresse: p.nom ?? null, code: p.code ?? null, lat: null, lon: null });
  memoire.ecrire('offre', o);
}
const sauver = () => { memoire.ecrire('offre', o); memoire.ecrire('fin', fin); };
export const DPE = [['', 'Inconnu'], ...'ABCDEFG'.split('').map((x) => [x, x])];
export const TMI = [['0', '0 %'], ['11', '11 %'], ['30', '30 %'], ['41', '41 %'], ['45', '45 %']];

export function champsPret(change, H = {}) {
  return [
    champ(fin, 'revenus', 'Revenus nets du foyer', { unite: '€/mois', aide: 'avant impôt' }, change), champ(fin, 'credits', 'Crédits en cours', { unite: '€/mois', hypothese: 0 }, change),
    champ(fin, 'apport', 'Apport', { unite: '€', hypothese: H.apport }, change), champ(fin, 'annees', 'Durée', { unite: 'ans', hypothese: 25 }, change),
    champ(fin, 'taux', 'Taux hors assurance', { unite: '%', hypothese: H.taux }, change), champ(fin, 'assurance', 'Assurance', { unite: '%/an', hypothese: 0.3 }, change),
  ];
}

export function vueOffre() {
  const resultat = h('div', { 'aria-live': 'polite' }), erreur = h('p', { class: 'erreur', role: 'alert' }), forme = h('form', { novalidate: true }), lu = h('p', { class: 'doux', role: 'status' });
  let ventes = null, est = null, cleVentes = '', tour = 0, lance = false, minuterie;
  const change = () => { sauver(); if (lance) { clearTimeout(minuterie); minuterie = setTimeout(() => calculer(false), 350); } };
  const redessiner = () => { change(); dessiner(); };

  if (!o.code && !o.surface) { const p = memoire.lire('projet', {}); if (p.surface > 0) preparerOffre({ ...p, type: p.type ?? 'app', but: p.but ?? 'habiter' }); }

  function dessiner() {
    const c = D.parCode.get(o.code), H = hypotheses(o, fin, c, D.meta), loc = o.projet === 'louer', ouvert = [...forme.querySelectorAll('details:not(.coller)')].map((d) => d.open);
    forme.replaceChildren(
      collerAnnonce(o, false, (message) => { change(); dessiner(); erreur.textContent = ''; lu.textContent = message; if (o.code && o.surface > 0 && o.prix > 0) calculer(true); }), lu,
      suggestions('Adresse du bien', o.adresse, chercherAdresse, (a) => { if (a) Object.assign(o, { adresse: a.label, code: a.code, lat: a.precis ? a.lat : null, lon: a.precis ? a.lon : null }); else Object.assign(o, { adresse: null, code: null, lat: null, lon: null }); change(); }, { exemple: '12 rue Victor Hugo, Angers', aide: 'La rue suffit. Sans adresse, saisissez la ville.' }),
      choix(o, 'type', 'Type', [['app', 'Appartement'], ['mai', 'Maison']], redessiner),
      h('div', { class: 'champs' }, champ(o, 'surface', 'Surface', { unite: 'm²' }, change), champ(o, 'pieces', 'Pièces', {}, change), o.type === 'mai' && champ(o, 'terrain', 'Terrain', { unite: 'm²' }, change),
        champ(o, 'prix', 'Prix demandé', { unite: '€', aide: "frais d'agence inclus", large: true }, change)),
      choix(o, 'projet', 'Vous achetez pour', [['habiter', 'Y habiter'], ['louer', 'Louer']], redessiner),
      h('button', { class: 'principal', type: 'submit' }, "Analyser l'offre"), erreur,
      h('details', { open: ouvert[0] }, h('summary', {}, 'Préciser le bien'), h('div', { class: 'champs' }, liste(o, 'dpe', 'DPE', DPE, change), champ(o, 'travaux', 'Travaux', { unite: '€', hypothese: 0 }, change),
        o.type === 'app' && champ(o, 'copro', loc ? 'Copropriété non récupérable' : 'Charges de copropriété', { unite: '€/an', hypothese: H.copro }, change), champ(o, 'taxeFonciere', 'Taxe foncière', { unite: '€/an', hypothese: H.taxeFonciere }, change), coche(o, 'neuf', 'Logement neuf', change))),
      h('details', { open: ouvert[1] }, h('summary', {}, 'Préciser mon financement'), h('div', { class: 'champs' }, champsPret(change, H), !loc && coche(fin, 'primo', "Je n'ai pas été propriétaire de mon logement depuis 2 ans", change))),
      h('details', { open: ouvert[2] }, h('summary', {}, loc ? 'Préciser la location' : 'Préciser mes hypothèses'), h('div', { class: 'champs' },
        champ(o, 'loyer', loc ? 'Loyer hors charges' : 'Loyer pour le même bien', { unite: '€/mois', hypothese: H.loyer }, change), loc && champ(o, 'vacance', 'Loyers perdus', { unite: '%', hypothese: H.vacance }, change), loc && champ(o, 'gestion', "Frais d'agence de gestion", { unite: '%', hypothese: 0 }, change),
        loc && liste(Object.assign(fin, { tmi: fin.tmi ?? '30' }), 'tmi', "Tranche d'impôt", TMI, change), loc && champ(o, 'tresorerieMin', 'Trésorerie minimale acceptée', { unite: '€/mois', hypothese: 0, aide: 'négatif si vous acceptez de compléter' }, change),
        champ(fin, 'decote', 'Décote exigée', { unite: '%', hypothese: DECOTE, aide: 'sous le prix du marché' }, change), champ(o, 'horizon', 'Durée de détention', { unite: 'ans', hypothese: H.horizon }, change), champ(o, 'haussePrix', 'Évolution des prix', { unite: '%/an', hypothese: 1 }, change), champ(o, 'hausseLoyer', 'Évolution des loyers', { unite: '%/an', hypothese: 1 }, change))),
    );
  }

  async function calculer(defiler) {
    const t = ++tour, manque = [!o.code && "l'adresse, à choisir dans la liste", !(o.surface > 0) && 'la surface', !(o.prix > 0) && 'le prix'].filter(Boolean);
    if (manque.length) { erreur.textContent = `Il manque ${manque.join(' et ')}.`; return; }
    erreur.textContent = ''; lance = true;
    const c = D.parCode.get(o.code), cle = `${o.code}${o.type}`, cible = { type: o.type, surface: o.surface, pieces: o.pieces, terrain: o.terrain, lat: o.lat, lon: o.lon };
    if (defiler) resultat.replaceChildren(h('p', { class: 'attente' }, 'Comparaison avec les ventes voisines…'));
    let panne = false;
    try {
      const idx = indiceLocal(D.meta, o.code.startsWith('97') ? o.code.slice(0, 3) : o.code.slice(0, 2), o.type);
      if (cle !== cleVentes) { ventes = c ? await ventesAutour(c, o.type, false) : []; cleVentes = cle; }
      est = estimer(ventes, cible, idx);
      if ((!est || est.effectif < 10) && c && !VILLES.has(c.code)) {
        const larges = await ventesAutour(c, o.type, true);
        est = estimer(larges, o.lat != null ? cible : { ...cible, lat: c.lat, lon: c.lon }, idx) ?? est;
      }
    } catch { est = null; panne = true; cleVentes = ''; }
    if (t !== tour) return;
    montrer(c, panne);
    if (defiler) resultat.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }

  function montrer(c, panne) {
    const a = analyser(o, fin, est, { commune: c, regles: D.regles, meta: D.meta }), H = a.H, p = a.financement.pret;
    const verrous = memoire.lire('verrous', {}), cleBien = `${o.adresse}|${o.type}|${o.surface}`, verrou = verrous[cleBien];
    const dep = o.code.startsWith('97') ? o.code.slice(0, 3) : o.code.slice(0, 2);
    if (panne) a.verdict = { titre: 'Les ventes voisines ne se chargent pas', texte: 'Vérifiez votre connexion et relancez l’analyse. Le financement ci-dessous reste valable.' };
    else if (!est && VILLES.has(o.code)) a.verdict = { titre: "Précisez la rue ou l'arrondissement", texte: `${c.nom} est trop étendue pour un prix unique. Choisissez une adresse dans la liste.` };
    else if (!est && ['57', '67', '68', '976'].includes(dep)) a.verdict = { titre: 'Prix de vente non publiés ici', texte: "En Alsace, en Moselle et à Mayotte, l'État ne diffuse pas les ventes. Demandez des références à un notaire. Le financement ci-dessous reste valable." };

    const sansPrix = panne || !est, tete = sansPrix ? { ...a.verdict, feu: 'neutre' } : a.affaire, ETATS = { ok: ['bon', 'Réussi'], presque: ['attention', 'Presque'], non: ['bloquant', 'Raté'], inconnu: ['neutre', 'À confirmer'] };
    resultat.replaceChildren(h('div', { class: 'resultats' },
      h('section', { class: `verdict feu ${tete.feu}` }, h('h2', { class: 'titre-verdict' }, tete.titre), h('p', {}, tete.texte),
        a.bloquants > 0 && h('p', { class: 'erreur' }, `${a.bloquants} point${a.bloquants > 1 ? 's' : ''} bloquant${a.bloquants > 1 ? 's' : ''} : ne signez rien avant de ${a.bloquants > 1 ? 'les' : "l'"} avoir réglé${a.bloquants > 1 ? 's' : ''}.`),
        a.verdict.reserve && h('p', { class: 'erreur' }, a.verdict.reserve)),
      h('section', {}, h('h2', {}, 'Les trois examens'), h('ul', { class: 'alertes' }, a.examens.map((x) => h('li', { class: ETATS[x.etat][0] }, h('b', {}, ETATS[x.etat][1]), h('div', {}, h('strong', {}, x.nom), h('span', {}, x.texte))))),
        a.planB && h('p', { class: 'doux' }, `Si vous deviez partir : loué ${eur(a.planB.loyer)} par mois, pour ${eur(a.planB.cout)} de crédit, charges et taxe foncière. ${a.planB.loyer >= a.planB.cout ? 'Le bien se paierait seul.' : `Il manquerait ${eur(a.planB.cout - a.planB.loyer)} par mois.`}`)),
      est && reglette({ estimation: est, surface: o.surface, prix: o.prix, travaux: H.travaux, plafond: a.plafond }),
      montants([
        a.plafond != null && ['Votre prix plafond', a.plafond > 0 ? eur(a.plafond) : 'Aucun prix ne convient', a.plafond > 0 ? `au-delà, renoncez. Limite : ${a.limite.nom.toLowerCase()}` : a.limite.nom === 'Banque' ? "l'endettement dépasse déjà la limite" : 'même à prix nul, vos critères ne sont pas remplis', 'phare'],
        a.offre > 0 && ['Première offre', eur(a.offre), a.offre >= o.prix ? 'le prix demandé est déjà bas' : `${pct(100 * (1 - a.offre / o.prix), 0)} sous le prix demandé`],
        a.valeur && ['Valeur de marché', eur(Math.round(a.valeur.milieu / 500) * 500), `${eur(est.mediane)}/m², contre ${eur(o.prix / o.surface)}/m² demandés`],
      ]),
      a.limites.length > 1 && h('p', { class: 'doux' }, 'Le plafond est la plus basse de vos limites : ', a.limites.map((l, i) => `${i ? ' ; ' : ''}${l.nom.toLowerCase()} ${eur(Math.floor(l.prix / 500) * 500)} (${l.aide})`).join(''), '.'),
      a.plafond > 0 && h('div', {}, verrou
        ? h('p', { class: o.prix > verrou.prix ? 'erreur' : '' }, `Plafond verrouillé à ${eur(verrou.prix)} le ${periode(verrou.date)}. ${o.prix > verrou.prix ? `Le prix demandé le dépasse de ${eur(o.prix - verrou.prix)}.` : 'Le prix demandé le respecte.'}`)
        : h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => { verrous[cleBien] = { prix: a.plafond, date: aujourdhui() }; memoire.ecrire('verrous', verrous); montrer(c, panne); } }, 'Verrouiller ce plafond avant la visite')),
        !verrou && h('p', { class: 'doux' }, "Fixé à froid, il vous protège du coup de cœur. Il ne pourra plus être relevé pour ce bien.")),

      h('section', {}, h('h2', {}, 'À régler avant de signer'), h('ul', { class: 'alertes' }, a.alertes.map((x) => h('li', { class: x.niveau }, h('b', {}, { bloquant: 'Bloquant', attention: 'À vérifier', bon: 'Favorable' }[x.niveau]), h('div', {}, h('strong', {}, x.titre), h('span', {}, x.texte), x.lien && [' ', externe(...x.lien)]))))),

      h('section', {}, h('h2', {}, 'Ce que ça coûte'), montants([
        ['Coût total', eur(a.financement.coutTotal), `dont ${eur(a.financement.notaire.total)} de frais de notaire`], ['Mensualité', eur(p.total), `${eur(p.capital)} sur ${H.annees} ans à ${pct(H.taux, 2)}, assurance comprise`],
        ['Coût du crédit', eur(p.cout), `TAEG estimé ${pct(p.taeg, 2)}`], a.effort != null && ['Endettement', pct(a.effort, 0), `maximum usuel ${D.regles.credit.effortMax} %`]]),
        !fin.taux && h('p', { class: 'doux' }, `Taux moyen des crédits signés en ${periode(D.meta.taux?.at(-1)?.[0])}. Les offres du jour peuvent être plus élevées : saisissez votre devis dans « Préciser mon financement ».`)),

      a.location && h('section', {}, h('h2', {}, 'Ce que ça rapporte'), montants([
        ['Trésorerie', `${eur(a.location.tresorerieMois)}/mois`, `moyenne sur ${H.horizon} ans, après crédit, charges et impôts`], ['Rendement brut', pct(a.location.brut), `${pct(a.location.net)} après charges`],
        ['Rendement annuel réel', a.location.tri == null ? '–' : pct(a.location.tri), 'TRI sur votre apport, revente et impôts compris']]),
        table(['Régime fiscal', '#Trésorerie/mois', '#Impôts la 1re année', '#Gain final'], a.regimes.map((x, i) => h('tr', { class: i === 0 ? 'retenu' : null }, h('td', { class: 'long' }, REGIMES[x.regime], !x.valide && ' (plafond de loyers dépassé)'), h('td', { class: 'n' }, eur(x.tresorerieMois)), h('td', { class: 'n' }, eur(x.ans[0].impot)), h('td', { class: 'n' }, eur(x.gain))))),
        h('p', { class: 'doux' }, `Meublé : loyer majoré de 10 % et ${eur(70 * o.surface)} de meubles. ${c?.lf === 0 ? "Le loyer de marché est estimé sur plusieurs communes voisines, faute d'annonces ici : vérifiez-le. " : ''}Un impôt négatif est une économie sur vos autres revenus.`)),

      est && h('section', {}, h('h2', {}, 'Les ventes comparables'), h('p', { class: 'doux' }, `${nb(est.retenues.length)} ventes utilisées${est.portee ? `, surtout à moins de ${est.portee < 1 ? `${est.portee * 1000} m` : `${nb(est.portee)} km`}` : ' dans la commune'}. ${est.ecartees ? `${nb(est.ecartees)} vente${est.ecartees > 1 ? 's' : ''} à prix anormal écartée${est.ecartees > 1 ? 's' : ''} (famille, parts, viager). ` : ''}${est.erreur != null ? `Rejouée sur les ventes voisines, cette méthode se trompe de ${pct(est.erreur, 0)} en médiane. ` : ''}${est.seconde ? `Un second calcul indépendant donne ${eur(est.seconde)}/m², soit ${pct(Math.abs(est.divergence), 0)} d'écart. ` : ''}Confiance ${est.confiance}.`),
        table(['Date', 'Rue', '#Surface', '#Prix', '#€/m² actualisé'], est.comparables.map((x) => h('tr', {}, h('td', {}, periode(x.v[0].slice(0, 7))), h('td', { class: 'long' }, x.v[7] || '–'), h('td', { class: 'n' }, `${nb(x.v[2])} m²`), h('td', { class: 'n' }, eur(x.v[1])), h('td', { class: 'n' }, nb(x.pm2))))),
        h('p', { class: 'doux' }, "L'état, l'étage, la vue et l'extérieur ne figurent pas dans ces ventes. À vous de les juger sur place.")),
      autour(),
      h('section', {}, h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => { const avant = memoire.lire('offres', []), vu = avant.find((x) => x.cle === cleBien), l = avant.filter((x) => x.cle !== cleBien); l.unshift({ cle: cleBien, histo: [...(vu?.histo ?? []), ...(vu && vu.prix !== o.prix ? [{ prix: vu.prix, date: vu.date }] : [])].slice(-12), o: { ...o }, prix: o.prix, plafond: a.plafond ?? null, verdict: a.verdict.titre, affaire: sansPrix ? 'À confirmer' : a.affaire.court, rang: sansPrix ? 3 : a.affaire.rang, ecart: a.ecart ?? null, mens: p.total, treso: a.location?.tresorerieMois ?? null, date: aujourdhui() }); memoire.ecrire('offres', l.slice(0, 30)); comparer(); } }, 'Garder pour comparer'), c && h('a', { href: `#villes/${VILLES.has(c.code) ? c.code : o.code}` }, `Voir le marché à ${c.nom}`))), zoneCompare));
  }

  let dernierLieu = '', zoneLieu = null;
  function autour() {
    if (o.lat == null) return null;
    const cle = `${o.lat},${o.lon}`;
    if (cle === dernierLieu) return zoneLieu;
    dernierLieu = cle;
    const r = h('div', {}, h('p', { class: 'attente' }, 'Lecture des risques…')), d = h('div', {}, h('p', { class: 'attente' }, 'Lecture des diagnostics…'));
    risques(o.lat, o.lon).then((x) => r.replaceChildren(x.liste.length ? h('ul', { class: 'alertes' }, x.liste.map((y) => h('li', { class: /important|fort|élevé/i.test(y.niveau) ? 'attention' : '' }, h('b', {}, y.niveau || 'présent'), h('span', {}, y.nom)))) : h('p', {}, "Aucun risque recensé à l'adresse."), h('p', {}, externe(x.url, 'Rapport officiel Géorisques'))))
      .catch(() => r.replaceChildren(h('p', {}, 'Géorisques ne répond pas. ', externe('https://www.georisques.gouv.fr/', "Vérifier l'adresse sur leur site"))));
    dpeAutour(o.lat, o.lon).then((x) => {
      if (!x.length) return d.replaceChildren(h('p', {}, 'Aucun diagnostic trouvé à moins de 60 m.'));
      const n = 'ABCDEFG'.split('').map((k) => [k, x.filter((y) => y.etiquette_dpe === k).length]), m = Math.max(...n.map((y) => y[1]));
      d.replaceChildren(h('div', { class: 'dpe', role: 'img', 'aria-label': n.map(([k, v]) => `${k} : ${v}`).join(', ') }, n.map(([k, v]) => { const i = h('i'); i.style.height = `${62 * v / m}px`; return h('div', {}, v || '', i, k); })), h('p', { class: 'doux' }, `${nb(x.length)} diagnostics à moins de 60 m. Si celui de l'annonce est bien meilleur que ses voisins, demandez le rapport complet.`));
    }).catch(() => d.replaceChildren(h('p', {}, "La base de l'ADEME ne répond pas. ", externe('https://observatoire-dpe-audit.ademe.fr/', 'Chercher le DPE sur leur site'))));
    zoneLieu = h('section', {}, h('h2', {}, "À cette adresse"), h('h3', {}, 'Risques recensés'), r, h('h3', {}, 'Diagnostics énergétiques voisins'), d);
    return zoneLieu;
  }

  const zoneCompare = h('section');
  function comparer() {
    const l = memoire.lire('offres', []);
    zoneCompare.replaceChildren(...(l.length ? [h('h2', {}, 'Mes offres'), table(['Bien', 'Avis', '#Prix', '#Plafond', '#Écart marché', '#Mensualité', ''], [...l].sort((x, y) => (x.rang ?? 9) - (y.rang ?? 9) || (x.ecart ?? 0) - (y.ecart ?? 0)).map((x) => h('tr', { class: x.rang === 0 ? 'retenu' : null }, h('td', { class: 'long' }, h('button', { class: 'lien', type: 'button', onclick: () => { for (const k of Object.keys(o)) delete o[k]; Object.assign(o, x.o); sauver(); dessiner(); calculer(true); } }, x.o.adresse), h('br'), `${nb(x.o.surface)} m², ${x.o.projet === 'louer' ? 'à louer' : 'à habiter'}`), h('td', {}, x.affaire ?? 'À relancer'), h('td', { class: 'n' }, eur(x.prix), x.histo?.length > 0 && h('small', { class: 'bloc-petit' }, `${evo(100 * (x.prix / x.histo[0].prix - 1))} depuis le ${periode(x.histo[0].date)}`)), h('td', { class: 'n' }, eur(x.plafond)), h('td', { class: 'n' }, evo(x.ecart)), h('td', { class: 'n' }, eur(x.mens)), h('td', {}, h('button', { class: 'lien', type: 'button', 'aria-label': `Retirer ${x.o.adresse}`, onclick: () => { memoire.ecrire('offres', l.filter((y) => y !== x)); comparer(); } }, 'Retirer')))))] : []));
  }

  forme.addEventListener('submit', (e) => { e.preventDefault(); document.activeElement?.blur(); calculer(true); });
  dessiner(); comparer();
  if (!o.code) resultat.append(h('div', { class: 'resultats' }, h('p', { class: 'intro' }, `Saisissez une annonce. Elle est comparée aux ${nb(D.meta.nbVentes)} ventes de logements enregistrées par l'État depuis ${D.meta.dvfAnnees[0]}, puis à votre budget.`), zoneCompare));
  else if (o.surface && o.prix) calculer(false);
  return [onglets('offre', 'acheter'), h('section', {}, h('h1', {}, 'Cette offre vaut-elle son prix ?')), h('div', { class: 'duo' }, h('div', { class: 'bloc colle' }, forme), resultat)];
}
const aujourdhui = () => new Date().toISOString().slice(0, 10);
