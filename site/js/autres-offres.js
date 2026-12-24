import { h, eur, nb, pct, evo, periode, memoire, champ, choix, liste, suggestions, table, montants, onglets, externe } from './ui.js';
import { D, chercherAdresse, encadrement, ventesAutour } from './donnees.js';
import { DPE, TMI, fin } from './offre.js';
import { departement } from './analyse.js';
import { estimer } from './estimation.js';
import { collerAnnonce } from './trouver.js';
import { analyserBail } from './bail.js';
import { GARAGE, analyserGarage, loyerGarage } from './local.js';

const aujourdhui = () => new Date().toISOString().slice(0, 10);
const adresse = (o, change, exemple) => suggestions('Adresse', o.adresse, chercherAdresse, (a) => { Object.assign(o, a ? { adresse: a.label, code: a.code, lat: a.precis ? a.lat : null, lon: a.precis ? a.lon : null } : { adresse: null, code: null, lat: null, lon: null }); change(); }, { exemple, aide: 'La rue suffit. Sans adresse, saisissez la ville.' });
const alertes = (l) => h('ul', { class: 'alertes' }, l.map((x) => h('li', { class: x.niveau }, h('b', {}, { bloquant: 'Bloquant', attention: 'À vérifier', bon: 'Favorable' }[x.niveau]), h('div', {}, h('strong', {}, x.titre), h('span', {}, x.texte), x.lien && [' ', externe(...x.lien)]))));

/** Écran commun : un formulaire, un résultat, des offres gardées. */
function ecran({ page = 'offre', actif, titre, intro, cle, o, forme, manque, calculer, comparer }) {
  const f = h('form', { novalidate: true }), res = h('div', { 'aria-live': 'polite' }), erreur = h('p', { class: 'erreur', role: 'alert' }), zone = h('section');
  let lance = false, t, tour = 0;
  const sauver = () => { memoire.ecrire(cle, o); memoire.ecrire('fin', fin); };
  const change = () => { sauver(); if (lance) { clearTimeout(t); t = setTimeout(() => aller(false), 350); } };
  const dessiner = () => { const ouvert = f.querySelector('details:not(.coller)')?.open; f.replaceChildren(...forme(change, () => { change(); dessiner(); }, () => { if (!manque().some(Boolean)) aller(true); }).flat().filter(Boolean), h('button', { class: 'principal', type: 'submit' }, "Analyser l'offre"), erreur); const d = f.querySelector('details:not(.coller)'); if (d && ouvert) d.open = true; };
  const reprendre = (x) => { for (const k of Object.keys(o)) delete o[k]; Object.assign(o, x); sauver(); dessiner(); aller(true); };
  const garder = (ligne) => { memoire.ecrire(`${cle}s`, [{ ...ligne, o: { ...o }, date: aujourdhui() }, ...memoire.lire(`${cle}s`, []).filter((x) => x.o.adresse !== o.adresse || x.o.surface !== o.surface)].slice(0, 30)); voir(); };
  const voir = () => { const l = memoire.lire(`${cle}s`, []); zone.replaceChildren(...(l.length ? comparer(l, reprendre, (x) => { memoire.ecrire(`${cle}s`, l.filter((y) => y !== x)); voir(); }) : [])); };
  const aller = async (defiler) => {
    const ici = ++tour, m = manque().filter(Boolean);
    if (m.length) { erreur.textContent = `Il manque ${m.join(' et ')}.`; return; }
    erreur.textContent = ''; lance = true;
    if (defiler) res.replaceChildren(h('p', { class: 'attente' }, 'Analyse en cours…'));
    const contenu = await calculer(garder);
    if (ici !== tour) return;
    res.replaceChildren(h('div', { class: 'resultats' }, contenu, zone));
    if (defiler) res.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  };
  f.addEventListener('submit', (e) => { e.preventDefault(); document.activeElement?.blur(); aller(true); });
  dessiner(); voir();
  res.append(h('div', { class: 'resultats' }, h('p', { class: 'intro' }, intro), zone));
  if (!manque().some(Boolean)) aller(false);
  return [onglets(page, actif), h('section', {}, h('h1', {}, titre)), h('div', { class: 'duo' }, h('div', { class: 'bloc colle' }, f), res)];
}
const bouton = (x, reprendre) => h('button', { class: 'lien', type: 'button', onclick: () => reprendre(x.o) }, x.o.adresse);
const retrait = (x, retirer) => h('td', {}, h('button', { class: 'lien', type: 'button', 'aria-label': `Retirer ${x.o.adresse}`, onclick: () => retirer(x) }, 'Retirer'));

// ------------------------------------------------------------------ louer pour soi
export function vueLocation() {
  const l = { type: 'app', bail: 'vide', ...memoire.lire('location', {}) }, message = h('p', { class: 'doux', role: 'status' });
  return ecran({
    page: 'louer', actif: 'analyser', cle: 'location', o: l, titre: 'Ce loyer est-il juste ?',
    intro: "Saisissez une annonce de location. L'outil la compare au loyer habituel de la ville, au plafond légal du quartier s'il existe, et repère les frais abusifs.",
    forme: (change, redessiner, lancer) => [collerAnnonce(l, true, (m) => { message.textContent = m; redessiner(); lancer(); }), message, adresse(l, change, '12 rue Monge, Dijon'),
      choix(l, 'type', 'Type', [['app', 'Appartement'], ['mai', 'Maison']], change), choix(l, 'bail', 'Bail', [['vide', 'Vide'], ['meuble', 'Meublé']], redessiner),
      h('div', { class: 'champs' }, champ(l, 'surface', 'Surface', { unite: 'm²' }, change), champ(l, 'pieces', 'Pièces', {}, change), champ(l, 'loyer', 'Loyer hors charges', { unite: '€/mois' }, change), champ(l, 'charges', 'Charges', { unite: '€/mois' }, change)),
      h('details', {}, h('summary', {}, 'Préciser'), h('div', { class: 'champs' }, champ(l, 'annee', 'Année de construction', { aide: 'pour le plafond légal' }, change), liste(l, 'dpe', 'DPE', DPE, change),
        champ(l, 'depot', 'Dépôt de garantie', { unite: '€' }, change), champ(l, 'honoraires', "Honoraires d'agence", { unite: '€', aide: 'état des lieux compris' }, change),
        champ(fin, 'revenus', 'Revenus nets du foyer', { unite: '€/mois' }, change), champ(fin, 'credits', 'Crédits en cours', { unite: '€/mois', hypothese: 0 }, change)))],
    manque: () => [!l.code && "l'adresse, à choisir dans la liste", !(l.surface > 0) && 'la surface', !(l.loyer > 0) && 'le loyer'],
    calculer: async (garder) => {
      const c = D.parCode.get(l.code), enc = await encadrement(c).catch(() => null), r = analyserBail({ ...l, meuble: l.bail === 'meuble' }, c, enc, fin, { regles: D.regles, meta: D.meta });
      return [
        h('section', { class: `verdict feu ${r.verdict.feu}` }, h('h2', { class: 'titre-verdict' }, r.verdict.titre), h('p', {}, r.verdict.texte),
          r.bloquants > 0 && h('p', { class: 'erreur' }, `${r.bloquants} point${r.bloquants > 1 ? 's' : ''} à régler avant de signer.`)),
        montants([['Loyer charges comprises', eur(r.cc), r.ecart != null ? `${evo(r.ecart)} par rapport au marché` : null, 'phare'],
          r.plafond ? ['Plafond légal, hors charges', eur(r.plafond.loyer), `${pct(r.plafond.m2).replace(' %', '')} €/m²${r.plafond.exact ? `, ${r.plafond.zone}` : ', au plus : précisez la rue et l’année'}`] : c && !c.enc && ['Plafond légal', 'Aucun', `les loyers ne sont pas plafonnés à ${c.nom}`],
          ["À payer à l'entrée", eur(r.entree), l.depot == null ? 'avec le dépôt maximal' : 'loyer, dépôt et honoraires'], ['Par an', eur(r.annuel), 'charges comprises'],
          r.effort != null && ['Part des revenus', pct(r.effort, 0), `il vous reste ${eur(r.reste)} par mois`], ['Préavis pour partir', `${r.preavis} mois`, l.bail === 'meuble' ? 'logement meublé' : c?.tendue ? 'zone tendue' : 'hors zone tendue']]),
        c?.enc > 0 && !r.plafond && h('p', { class: 'erreur' }, 'Un plafond légal existe ici. Indiquez une adresse précise et le nombre de pièces pour le connaître.'),
        r.atypique && h('p', { class: 'doux' }, r.atypique === 'petit' ? 'Petite surface : le loyer au m² y est normalement plus élevé que la référence. Nuancez l’écart.' : 'Grande surface : le loyer au m² y est normalement plus bas que la référence. Nuancez l’écart.'),
        r.alertes.length > 0 && h('section', {}, h('h2', {}, 'À régler avant de signer'), alertes(r.alertes)),
        h('section', {}, h('h2', {}, 'Vos limites légales'), h('ul', { class: 'leviers' }, [
          ['Dépôt de garantie', `${eur(r.depotMax)} au plus, soit ${l.bail === 'meuble' ? 'deux mois' : 'un mois'} hors charges.`], ["Honoraires d'agence", `${eur(r.honorairesMax)} au plus, état des lieux compris. Zéro sans agence.`],
          r.revision != null && ['Hausse annuelle', `${pct(r.revision, 2)} au plus aujourd'hui, si le bail la prévoit. Aucune si le DPE est F ou G.`]].filter(Boolean).map(([a, b]) => h('li', {}, h('strong', {}, a), h('span', {}, b))))),
        r.achat > 0 && h('section', {}, h('h2', {}, 'Et acheter le même ?'), h('p', {}, `À ce loyer, acheter ne devient gagnant en 8 ans que si ce logement coûte moins de ${eur(Math.floor(r.achat / 1000) * 1000)}, avec 10 % d'apport. ${c?.pa && l.type === 'app' ? `Le prix courant à ${c.nom} serait de ${eur(Math.round(c.pa * l.surface / 1000) * 1000)}.` : ''}`)),
        h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => garder({ cc: r.cc, m2: r.cc / l.surface, ecart: r.ecart ?? null, entree: r.entree, bloquants: r.bloquants }) }, 'Garder pour comparer'), h('a', { href: '#louer/etapes' }, 'Louer sans se faire avoir')),
        h('p', { class: 'doux' }, `Loyer habituel : loyer d'annonce estimé par l'ANIL pour ${c?.nom ?? 'la ville'}, charges comprises${l.bail === 'meuble' ? ', majoré de 10 % pour un meublé' : ''}. C'est une moyenne de ville : le quartier et l'état comptent.`, r.plafond && ' Seul l’arrêté préfectoral fait foi pour le plafond.')];
    },
    comparer: (liste2, reprendre, retirer) => [h('h2', {}, 'Mes locations'), table(['Bien', '#Par mois', '#Au m²', '#Écart marché', "#À l'entrée", 'Points bloquants', ''], [...liste2].sort((a, b) => a.bloquants - b.bloquants || (a.ecart ?? 0) - (b.ecart ?? 0)).map((x, i) => h('tr', { class: i === 0 && liste2.length > 1 && !x.bloquants ? 'retenu' : null }, h('td', { class: 'long' }, bouton(x, reprendre), h('br'), `${nb(x.o.surface)} m²`), h('td', { class: 'n' }, eur(x.cc)), h('td', { class: 'n' }, eur(x.m2)), h('td', { class: 'n' }, evo(x.ecart)), h('td', { class: 'n' }, eur(x.entree)), h('td', {}, x.bloquants || 'Aucun'), retrait(x, retirer)))), h('p', { class: 'doux' }, 'Classées par points bloquants, puis par écart avec le loyer du marché.')],
  });
}

// ------------------------------------------------------------------ garage ou parking
export function vueGarage() {
  const g = memoire.lire('garage', {});
  let cle = '', ventes = [];
  return ecran({
    actif: 'garage', cle: 'garage', o: g, titre: 'Ce garage vaut-il son prix ?',
    intro: `Saisissez une annonce de garage, de box ou de parking. Elle est comparée aux ${nb(D.meta.nbGarages ?? 0)} ventes de garages seuls enregistrées par l'État, puis à ce qu'elle peut rapporter.`,
    forme: (change) => [adresse(g, change, '12 rue Monge, Dijon'), h('div', { class: 'champs' }, champ(g, 'prix', 'Prix demandé', { unite: '€', aide: "frais d'agence inclus" }, change), champ(g, 'loyer', 'Loyer possible', { unite: '€/mois', aide: 'relevé sur 5 annonces du quartier' }, change)),
      h('details', {}, h('summary', {}, 'Préciser'), h('div', { class: 'champs' }, champ(g, 'charges', 'Charges de copropriété', { unite: '€/an', hypothese: GARAGE.charges }, change), champ(g, 'taxe', 'Taxe foncière', { unite: '€/an', hypothese: g.loyer ?? null }, change), champ(g, 'vacance', 'Loyers perdus', { unite: '%', hypothese: GARAGE.vacance }, change), champ(g, 'cible', 'Rendement net voulu', { unite: '%', hypothese: GARAGE.cible }, change), liste(Object.assign(fin, { tmi: fin.tmi ?? '30' }), 'tmi', "Tranche d'impôt", TMI, change)))],
    manque: () => [!g.code && "l'adresse, à choisir dans la liste", !(g.prix > 0) && 'le prix'],
    calculer: async (garder) => {
      const c = D.parCode.get(g.code), dep = departement(g.code), cible = { type: 'gar', surface: 1, pieces: 0, lat: g.lat, lon: g.lon };
      let est = null;
      try { if (cle !== g.code) { ventes = c ? await ventesAutour(c, 'gar', false) : []; cle = g.code; } est = estimer(ventes, cible, null); if ((!est || est.effectif < 8) && c) est = estimer(await ventesAutour(c, 'gar', true), g.lat != null ? cible : { ...cible, lat: c.lat, lon: c.lon }, null) ?? est; } catch { cle = ''; }
      const a = g.loyer > 0 ? analyserGarage({ ...Object.fromEntries(Object.entries(g).filter(([, v]) => v != null)) }, dep, D.regles, +(fin.tmi ?? 30)) : null, marche = est && Math.round(est.mediane / 100) * 100;
      const limites = [marche && ['marché', marche], a && ['rendement', Math.floor(a.plafond / 100) * 100]].filter(Boolean), max = limites.length ? limites.reduce((x, y) => y[1] < x[1] ? y : x) : null;
      const v = !max ? { t: 'Pas assez de ventes ici', x: 'Indiquez le loyer possible : le rendement donnera la limite.', f: 'neutre' } : g.prix <= max[1] ? { t: 'Bon prix', x: a ? `Il rapporte ${pct(a.rendement)} net et reste sous le marché.` : `Sous le prix médian des ventes voisines, ${eur(marche)}.`, f: 'vert' }
        : { t: `Trop cher de ${eur(g.prix - max[1])}`, x: max[0] === 'rendement' ? `À ce prix, il ne rapporte que ${pct(a.rendement)} net, pour ${pct(a.cible, 0)} voulus.` : `Les garages voisins se vendent autour de ${eur(marche)}.`, f: 'orange' };
      return [
        h('section', { class: `verdict feu ${v.f}` }, h('h2', { class: 'titre-verdict' }, v.t), h('p', {}, v.x), est?.confiance === 'faible' && h('p', { class: 'erreur' }, 'Peu de ventes proches ou prix très dispersés : prenez le prix du marché avec prudence.')),
        montants([max && ['Votre prix plafond', eur(max[1]), `limite : ${max[0]}`, 'phare'], est && ['Prix des garages voisins', eur(marche), `la moitié entre ${eur(Math.round(est.bas / 100) * 100)} et ${eur(Math.round(est.haut / 100) * 100)}`],
          a ? ['Rendement net', pct(a.rendement), `${pct(a.apresImpot)} après impôt`] : ['Loyer à obtenir', `${eur(loyerGarage(g.prix, dep, D.regles, g.cible ?? GARAGE.cible))}/mois`, `pour ${g.cible ?? GARAGE.cible} % net`],
          ['Coût total', eur(a?.cout ?? analyserGarage({ prix: g.prix, loyer: 1 }, dep, D.regles).cout), 'frais de notaire compris']]),
        h('section', {}, h('h2', {}, 'À vérifier'), alertes([
          { niveau: 'attention', titre: 'Les frais de notaire pèsent lourd', texte: 'Sur un petit prix, ils peuvent dépasser 15 %. Demandez le montant exact avant de signer.' },
          { niveau: 'attention', titre: 'Dimensions et accès', texte: "Mesurez largeur, hauteur et rampe. Beaucoup de boxes anciens n'acceptent plus les voitures récentes." },
          { niveau: 'attention', titre: 'Copropriété', texte: 'Travaux votés, étanchéité du toit, portail : lisez les trois derniers procès-verbaux, même pour une place.' },
          { niveau: 'attention', titre: 'Demande réelle', texte: "Publiez ou relevez des annonces : combien de places libres à louer dans la rue, à quel prix, depuis quand ?" }])),
        est && h('section', {}, h('h2', {}, 'Les ventes voisines'), table(['Date', 'Rue', '#Prix'], est.comparables.map((x) => h('tr', {}, h('td', {}, periode(x.v[0].slice(0, 7))), h('td', { class: 'long' }, x.v[7] || '–'), h('td', { class: 'n' }, eur(x.v[1]))))), h('p', { class: 'doux' }, 'L’État range garages, parkings et quelques caves sous le même nom. Un prix très bas est souvent une cave.')),
        h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => garder({ prix: g.prix, plafond: max?.[1] ?? null, rendement: a?.rendement ?? null }) }, 'Garder pour comparer'))];
    },
    comparer: (l, reprendre, retirer) => [h('h2', {}, 'Mes garages'), table(['Adresse', '#Prix', '#Plafond', '#Rendement net', ''], l.map((x) => h('tr', {}, h('td', { class: 'long' }, bouton(x, reprendre)), h('td', { class: 'n' }, eur(x.prix)), h('td', { class: 'n' }, eur(x.plafond)), h('td', { class: 'n' }, pct(x.rendement)), retrait(x, retirer))))],
  });
}
