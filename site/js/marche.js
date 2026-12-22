import { h, eur, nb, pct, evo, periode, memoire, champ, choix, coche, liste, suggestions, table, montants, externe } from './ui.js';
import { D, chercherCommune, marche } from './donnees.js';
import { fin, preparerOffre, TMI } from './offre.js';
import { evaluer, histoire, ouCaPasse } from './projet.js';
import { indicateurs, surfaceFinancable, prixSurRevenu, baisseEquivalente, scoreHistorique, epreuve, niveau } from './moment.js';
import { courbe, jauge } from './graphiques.js';

const pts = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} point`;
const TEXTES = {
  prix: (i) => [evo(i.v), i.sens > 0 ? 'Les prix baissent : vous pouvez négocier.' : i.sens < 0 ? 'Les prix montent : les vendeurs cèdent moins.' : 'Les prix sont presque stables.'],
  ventes: (i) => [evo(i.v), `${nb(i.n * 1000)} logements anciens vendus en 12 mois. ${i.sens > 0 ? 'Moins de concurrence entre acheteurs.' : i.sens < 0 ? 'Le marché est très actif : les bons biens partent vite.' : "L'activité est stable."}`],
  taux: (i) => [pts(i.v), `Taux moyen de ${pct(i.niveau, 2)}, hors assurance. ${i.sens < 0 ? 'Attendre coûte plus cher en crédit.' : i.sens > 0 ? 'Le crédit devient plus accessible.' : 'Le crédit est stable.'}`],
  pression: (i) => [pts(i.v), `L'État emprunte à ${pct(i.etat, 2)} sur 10 ans, les ménages à ${pct(i.credit, 2)}. ${i.sens < 0 ? "Quand l'État emprunte plus cher que les ménages, les banques finissent en général par relever leurs taux." : i.sens > 0 ? 'Les banques ont de la marge pour baisser leurs taux.' : 'Écart habituel.'}`],
  surface: (i) => [`${nb(i.m2)} m²`, `Ce qu'un ménage moyen finance sans apport, avec 35 % de son revenu. La moyenne depuis 2000 est de ${nb(i.moyenne)} m².`],
  revenu: (i) => [`× ${i.v.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}`, `Les logements coûtent ${i.v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} fois plus, par rapport aux revenus, qu'en moyenne entre 1965 et 2000. ${i.sens < 0 ? 'Le niveau reste élevé.' : ''}`],
};

const P = { but: 'habiter', type: 'app', ...memoire.lire('projet', {}) };
const taux2 = (x) => pct(x, 2);
const duree = (mois) => { const a = Math.floor(mois / 12), m = mois % 12; return [a && `${a} an${a > 1 ? 's' : ''}`, m && `${m} mois`].filter(Boolean).join(' et '); };
const dansMois = (n) => { const d = new Date(); d.setMonth(d.getMonth() + n); return d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); };

export function vueMarche() {
  const corps = h('div', { class: 'resultats', 'aria-live': 'polite' }, h('p', { class: 'attente' }, 'Chargement du marché…')), forme = h('form', { class: 'bloc', onsubmit: (e) => e.preventDefault() });
  let m = null, t;
  const SANS = ['57', '67', '68', '976'], muette = () => { const c = P.code && D.parCode.get(P.code); return c && !(P.type === 'app' ? c.pa : c.pm); };
  const change = () => { memoire.ecrire('projet', P); memoire.ecrire('fin', fin); clearTimeout(t); t = setTimeout(() => m && montrer(corps, m), 300); };
  const dessiner = () => {
    const loc = P.but === 'louer';
    forme.replaceChildren(      choix(P, 'but', 'Je veux', [['habiter', 'Y habiter'], ['louer', 'Louer']], () => { change(); dessiner(); }),
      suggestions('Ville visée', P.nom, async (q) => chercherCommune(q), (x) => { P.code = x?.code ?? null; P.nom = x?.label ?? null; P.pm2 = null; change(); if (x) dessiner(); }, { exemple: 'Nom ou code postal' }),
      choix(P, 'type', 'Type', [['app', 'Appartement'], ['mai', 'Maison']], () => { P.pm2 = null; change(); dessiner(); }),
      muette() ? champ(P, 'pm2', 'Prix au m² constaté', { unite: '€/m²', aide: SANS.includes(P.code.startsWith('97') ? P.code.slice(0, 3) : P.code.slice(0, 2)) ? "l'État ne publie pas les ventes ici : relevez-le sur 5 annonces, ou demandez à un notaire" : 'trop peu de ventes ici : relevez-le sur 5 annonces' }, change) : '',
      h('div', { class: 'champs' }, champ(P, 'surface', 'Surface', { unite: 'm²' }, change), champ(P, 'pieces', 'Pièces', {}, change),
        loc ? champ(fin, 'effortMax', 'Je peux ajouter', { unite: '€/mois', hypothese: 0, aide: 'si le loyer ne couvre pas tout' }, change) : champ(fin, 'mensMax', 'Mensualité maximale', { unite: '€/mois', aide: 'ce qui reste confortable' }, change),
        champ(fin, 'revenus', 'Revenus nets du foyer', { unite: '€/mois', aide: 'avant impôt, pour savoir si la banque suit' }, change), champ(fin, 'apport', 'Apport', { unite: '€', aide: "0 si vous n'en avez pas" }, change)),
      h('details', { open: !!forme.querySelector('details')?.open }, h('summary', {}, 'Préciser'), h('div', { class: 'champs' }, champ(fin, 'epargne', "J'épargne", { unite: '€/mois' }, change), champ(fin, 'credits', 'Crédits en cours', { unite: '€/mois', hypothese: 0 }, change),
        champ(fin, 'taux', 'Taux proposé', { unite: '%', aide: 'vide : taux moyen' }, change), champ(fin, 'annees', 'Durée du prêt', { unite: 'ans', hypothese: 25 }, change), champ(fin, 'age', 'Âge du plus âgé', { unite: 'ans' }, change),
        loc && liste(Object.assign(fin, { tmi: fin.tmi ?? '30' }), 'tmi', "Tranche d'impôt", TMI, change), !loc && coche(fin, 'primo', 'Premier achat de résidence principale', change))));
  };
  dessiner();
  // Projet déjà rempli sur téléphone : la réponse d'abord, le formulaire replié au-dessus.
  const pret0 = P.code && P.surface > 0 && matchMedia('(max-width: 59.99rem)').matches, repli = h('details', { class: 'repli', open: !pret0 }, h('summary', {}, pret0 ? `Modifier mon projet : ${P.nom}, ${nb(P.surface)} m²` : 'Mon projet'), forme);
  marche().then((x) => { if (!x) throw new Error('absent'); m = x; montrer(corps, m); }).catch((e) => { console.error(e); corps.replaceChildren(h('p', { class: 'erreur' }, 'Les séries nationales ne se chargent pas. Rechargez la page.')); });
  return [h('section', {}, h('h1', {}, "Est-ce le moment d'acheter ?")), h('div', { class: 'duo inverse' }, h('div', { class: 'colle' }, repli), corps)];
}

/** La réponse en une phrase. Elle part du projet ; le marché national la nuance. */
function reponse(e, s, c) {
  if (!e) return null;
  const ville = c.nom, limite = e.frein === 'banque' ? 'la banque accepte' : 'votre maximum';
  if (e.cible == null) return { titre: `${eur(e.cout)} par mois à ${ville}`, texte: 'Indiquez votre mensualité maximale ou vos revenus : le feu passera au vert dès que votre projet sera à votre portée.', feu: 'neutre' };
  if (e.passe) return { titre: 'Feu vert : votre projet passe', texte: `${e.loc ? (e.cout <= 0 ? `Le loyer couvre tout à ${ville}, avec ${eur(-e.cout)} de reste par mois.` : `Il faut ajouter ${eur(e.cout)} par mois à ${ville}, dans votre limite de ${eur(e.cible)}.`) : `${eur(e.cout)} par mois à ${ville}, ${e.frein === 'banque' ? `et la banque peut accepter jusqu'à ${eur(e.cible)}` : `pour un maximum de ${eur(e.cible)}`}.`} ${e.banque == null ? 'Ajoutez vos revenus pour vérifier que la banque suit.' : s.score >= 45 ? 'Le marché vous aide : passez aux visites.' : 'Le marché national est moins porteur : soyez exigeant sur le prix.'}`, feu: 'vert' };
  const manque = e.loc && e.frein === 'banque' && e.cout <= e.cible ? `Le loyer suffit, mais à ${ville} le crédit dépasse de ${eur(e.ecart)} par mois ce qu'une banque accepte` : `Il manque ${eur(e.ecart)} par mois à ${ville} par rapport à ce que ${limite === 'votre maximum' ? 'vous acceptez' : limite}`;
  return e.proche ? { titre: 'Vous y êtes presque', texte: `${manque}. Un seul des leviers ci-dessous peut suffire.`, feu: 'orange' } : { titre: 'Pas encore, et voici le chemin', texte: `${manque}. ${e.loc ? 'Visez un prix plus bas ou une ville voisine.' : 'Les pistes concrètes sont juste en dessous.'}`, feu: 'orange' };
}

function leviers(e) {
  if (!e || e.cible == null) return null;
  const l = [];
  if (e.passe) return h('section', {}, h('h2', {}, "Vos critères d'annonce"), h('ul', { class: 'leviers' }, [
    [`Prix : jusqu'à ${eur(Math.floor(e.prixMax / 1000) * 1000)}`, "Votre maximum, frais d'agence inclus et sans travaux. À mettre dans vos alertes d'annonces."],
    !e.loc && e.surfaceMax > e.o.surface && [`Surface : jusqu'à ${nb(e.surfaceMax)} m²`, 'au prix médian de la ville.'],
    [`Marge sur le taux : jusqu'à ${taux2(e.resiste)}`, e.resiste - e.H.taux < 0.3 ? 'Votre feu vert est fragile : une petite hausse le ferme. Faites-vous confirmer un taux par écrit.' : `Le projet passe encore si le taux monte de ${pts(e.resiste - e.H.taux).replace('+', '')}.`],
  ].filter(Boolean).map(([a, b]) => h('li', {}, h('strong', {}, a), h('span', {}, b)))), h('p', {}, h('a', { href: '#offre', class: 'suite', onclick: () => preparerOffre(P) }, 'Analyser une annonce avec ce projet')));
  if (e.prixMax > 0) l.push([`Acheter à ${eur(Math.floor(e.prixMax / 500) * 500)}`, `soit ${pct(e.baisse, 0)} sous le prix médian. ${e.baisse <= 8 ? 'Une bonne négociation y suffit.' : e.baisse <= 20 ? 'Cherchez un bien à rafraîchir ou en vente depuis longtemps, travaux déduits.' : 'Trop loin pour une négociation : combinez avec un autre levier.'}`]);
  if (e.surfaceMax >= 9 && e.surfaceMax < e.o.surface) l.push([`Viser ${nb(e.surfaceMax)} m²`, `au lieu de ${nb(e.o.surface)} m², au même endroit.`]);
  if (e.autreType) l.push(['Choisir un appartement', `Même surface, même ville : ${eur(e.autreType.cout)} par mois, et votre projet passe.`]);
  if (e.apport != null && (e.mois ? e.mois <= 120 : e.apport - e.H.apport <= e.prix * 0.25)) l.push([`Réunir ${eur(e.apport)} d'apport`, `${eur(e.apport - e.H.apport)} de plus qu'aujourd'hui.${e.mois ? ` À votre rythme d'épargne, c'est fait en ${dansMois(e.mois)} (${duree(e.mois)}).` : " Indiquez votre épargne mensuelle dans « Préciser » pour connaître la date."}`]);
  // Au-delà d'un point et demi, attendre une baisse n'est pas un plan : on ne le propose pas.
  if (e.tauxMax != null && e.H.taux - e.tauxMax <= 1.5) l.push([`Obtenir un taux de ${taux2(e.tauxMax)}`, `contre ${taux2(e.H.taux)} aujourd'hui. ${e.H.taux - e.tauxMax <= 0.3 ? "Accessible en comparant les banques et l'assurance." : 'Cela dépend du marché : le guetteur le surveille pour vous.'}`]);
  if (e.mixte && e.mixte.taux < e.H.taux && e.H.taux - e.mixte.taux <= 1.5) l.push(['Combiner prix et taux', `8 % de négociation et un taux de ${taux2(e.mixte.taux)}.`]);
  if (e.duree && e.duree.cout < e.cout) l.push([`Emprunter sur ${e.duree.annees} ans`, `${e.loc ? 'effort' : 'mensualité'} de ${eur(e.duree.cout)}, ${e.duree.passe ? 'et votre projet passe. Le' : 'mais cela ne suffit pas seul. Et le'} crédit coûte plus cher au total.`]);
  return h('section', {}, h('h2', {}, 'Ce qui ouvre la porte'), h('p', { class: 'doux' }, 'Chaque ligne suffit à elle seule, sauf mention contraire.'), h('ul', { class: 'leviers' }, l.map(([a, b]) => h('li', {}, h('strong', {}, a), h('span', {}, b)))));
}

/** Ce qui peut faire tomber le projet ou l'aider, selon la situation de la personne. */
function reserves(e, c) {
  const l = [], fin75 = fin.age > 0 ? fin.age + e.H.annees : 0;
  if (fin75 > 75) l.push([`Prêt terminé à ${nb(fin75)} ans`, `Beaucoup d'assurances s'arrêtent ou coûtent plus cher après 75 ans. Demandez un devis d'assurance d'abord, et testez une durée de ${Math.max(5, 75 - fin.age)} ans dans « Préciser ». Vérifiez aussi que la mensualité tient avec votre retraite.`]);
  else if (fin75 > 64) l.push([`Prêt terminé à ${nb(fin75)} ans`, 'Une partie du prêt court pendant votre retraite. Vérifiez que la mensualité tient avec votre pension, la banque le fera aussi.']);
  if (e.H.apport > 0 && fin.apport > 0 && fin.apport >= e.prix * 0.1 && !(fin.epargne > 0)) l.push(['Gardez une réserve', "N'indiquez en apport que ce que vous pouvez mettre sans toucher à 3 mois de dépenses."]);
  if (!e.loc && fin.primo) l.push(['Aides à vérifier avant de renoncer', `Prêt à taux zéro, prêt Action Logement, aides de votre collectivité : elles ne sont pas comptées ici.${c.zone ? ` ${c.nom} est en zone ${c.zone}.` : ''}`, ['https://www.anil.org/outils/outils-de-calcul/votre-pret-a-taux-zero/', "Simulateur officiel de l'ANIL"]]);
  if (e.loc && c.vac >= 6) l.push([`${pct(c.vac)} de logements vides depuis plus de 2 ans`, `Le loyer peut être difficile à obtenir à ${c.nom}. Comptez les annonces concurrentes avant d'y croire.`]);
  if (e.loc) l.push(['Loyer compté : ' + eur(e.H.loyer) + ' par mois', `Estimation des annonces, hors charges, avec ${nb(e.H.vacance)} % de loyers perdus. Vérifiez aussi le DPE : un logement classé G ne peut plus être reloué.`]);
  return l.length > 0 && h('section', {}, h('h2', {}, 'À savoir pour vous'), h('ul', { class: 'leviers' }, l.map(([a, b, x]) => h('li', {}, h('strong', {}, a), h('span', {}, b), x && [' ', externe(...x)]))));
}

const PLAN = {
  sans: ['Remplir « Mon projet » : ville, surface et mensualité confortable.', "Noter votre épargne mensuelle : l'outil calcule la date où votre projet passe.", 'Repérer deux ou trois villes de repli dans la page Villes.'],
  vert: ['Demander deux accords de principe cette semaine, et les comparer dans la page Prêt.', 'Passer chaque annonce dans la page Offre avant de la visiter.', 'Verrouiller votre prix plafond, puis visiter.'],
  orange: ['Mettre en place un virement automatique le jour du salaire.', 'Demander un accord de principe : il révèle ce que la banque accepte vraiment.', 'Visiter une ville de la liste « Où ça passe déjà ».'],
};
const ERREURS = [['Attendre le point le plus bas', "Il ne se voit qu'après coup. Un projet qui passe, à un prix juste, vaut mieux qu'un marché parfait."], ['Vider son épargne', "Gardez 3 à 6 mois de dépenses : la première panne arrive souvent la première année."], ['Regarder la mensualité, pas le total', 'Allonger le prêt allège le mois et alourdit la facture. Comparez toujours le coût complet.'], ['Tomber amoureux avant de compter', "Le plafond se fixe avant la visite. Un autre bien viendra."]];

function montrer(corps, m) {
  const h0 = scoreHistorique(D.meta, m), s = h0.at(-1), n = niveau(s.score), c = P.code && D.parCode.get(P.code), ctx = { regles: D.regles, meta: D.meta }, e = c ? evaluer(P, fin, c, ctx) : null, r = reponse(e, s, c), ep = epreuve(h0, m);
  const voisines = e && e.cible != null && !e.passe ? ouCaPasse(P, fin, c, D.communes, ctx) : [], suivi = noter(s, e), an = h0.at(-13);
  const hist = e && !e.loc ? histoire(e, P.type, D.meta, D.regles) : null, plan = [...PLAN[!e || e.cible == null ? 'sans' : e.passe ? 'vert' : 'orange']];
  if (e?.passe === false && !voisines.length) plan[2] = 'Tester une autre ville ou une surface plus petite dans « Mon projet ».';
  corps.replaceChildren(...[
    h('section', { class: `verdict feu ${r?.feu ?? 'neutre'}` }, h('h2', { class: 'titre-verdict' }, r?.titre ?? n.nom), h('p', {}, r?.texte ?? 'Voici le marché national. Remplissez « Mon projet » pour obtenir votre feu vert personnel.'),
      c && !e && h('p', { class: 'erreur' }, P.surface > 0 ? `Pas de prix public fiable pour ${P.type === 'app' ? 'les appartements' : 'les maisons'} à ${c.nom}. Saisissez le prix au m² constaté dans « Mon projet » : tout le reste se calcule.` : 'Indiquez la surface voulue.')),
    e && montants([[e.loc ? (e.cout > 0 ? 'À ajouter par mois' : 'Reste par mois') : 'Mensualité', eur(Math.abs(e.cout)), e.loc ? `vous acceptez d'ajouter ${eur(e.cible)}` : e.cible != null ? `${e.frein === 'banque' && !e.loc ? 'limite de la banque' : 'votre limite'} : ${eur(e.cible)}` : 'assurance comprise', 'phare'],
      e.complet != null && ['Budget logement réel', eur(e.complet), `${P.type === 'app' ? 'copropriété et taxe foncière estimées' : 'taxe foncière estimée'}, hors énergie`], ['Prix médian', eur(Math.round(e.prix / 500) * 500), `${nb(P.surface)} m² à ${eur(e.pm2)}/m²${P.pm2 > 0 ? ', votre saisie' : ''}`], ['Apport compté', eur(e.H.apport), fin.apport == null ? 'hypothèse : 10 % du prix. Saisissez le vôtre' : 'le vôtre'], ['Taux utilisé', taux2(e.H.taux), fin.taux ? 'votre devis' : `moyenne signée en ${periode(D.meta.taux.at(-1)[0])}`]]),
    e && reserves(e, c),
    leviers(e),
    voisines.length > 0 && h('section', {}, h('h2', {}, 'Où ça passe déjà'), h('p', { class: 'doux' }, `Même projet, même budget, à moins de 40 km de ${c.nom}.`), table(['Ville', '#Distance', e.loc ? '#Par mois' : '#Mensualité', '#Prix'], voisines.map((v) => h('tr', {}, h('td', { class: 'long' }, h('a', { href: `#villes/${v.c.code}` }, v.c.nom)), h('td', { class: 'n' }, `${nb(v.km)} km`), h('td', { class: 'n' }, e.loc ? `${v.e.cout <= 0 ? '+' : '−'}${eur(Math.abs(v.e.cout))}` : eur(v.e.cout)), h('td', { class: 'n' }, eur(Math.round(v.e.prix / 500) * 500)))))),
    h('section', {}, h('h2', {}, 'Le marché national'), jauge(s.score, n), h('p', {}, `${n.nom} : ${s.score} sur 100${an ? `, contre ${an.score} il y a un an` : ''}. ${s.score >= 65 ? 'Les conditions sont nettement meilleures que d’habitude.' : s.score >= 45 ? 'Les conditions sont correctes. Un bon prix local fait la différence.' : 'Épargnez et repérez : la fenêtre suivante se prépare maintenant.'}`),
      suivi && h('p', { class: 'doux' }, suivi),
      h('h3', {}, 'L’évolution du score'), courbe([{ nom: 'Score', classe: 'bleu', points: h0.map((x) => [x.mois, x.score]) }], { titre: "Score d'opportunité national depuis 2000", format: (x) => nb(x), zero: true }),
      ep.haut != null && ep.bas != null && h('p', { class: 'doux' }, `Mis à l'épreuve depuis 2000 : après un score de 60 ou plus, les prix ont évolué de ${evo(ep.haut)} en 5 ans en moyenne, inflation déduite. Après un score sous 40 : ${evo(ep.bas)}. C'est un indice fondé sur deux cycles, pas une garantie. Le score compte le pouvoir d'achat pour 60 %, la négociation pour 20 %, le crédit pour 20 %.`)),
    h('section', {}, h('h2', {}, 'À faire maintenant'), h('ol', { class: 'plan' }, plan.map((x) => h('li', {}, x)))),
    hist?.length > 8 && h('section', {}, h('h2', {}, 'Votre projet au fil du temps'), courbe([{ nom: 'Mensualité du même bien', classe: 'bleu', points: hist }, ...(e.cible != null ? [{ nom: 'Votre maximum', classe: 'orange', points: hist.map((x) => [x[0], e.cible]) }] : [])], { titre: 'Mensualité de votre projet depuis 2000', format: eur }), h('p', { class: 'doux' }, "Le prix d'aujourd'hui est ramené au passé avec l'indice national, au taux moyen de l'époque et sur la même durée.")),
    h('section', {}, h('h2', {}, 'Les six signaux'), signaux(indicateurs(D.meta, m))),
    h('section', {}, h('h2', {}, 'Quatre erreurs qui coûtent cher'), h('ul', { class: 'leviers' }, ERREURS.map(([a, b]) => h('li', {}, h('strong', {}, a), h('span', {}, b))))),
    historique(m)].filter(Boolean));
}

/** Garde une trace à chaque nouvelle édition des données, pour dire ce qui a changé. */
function noter(s, e) {
  const l = memoire.lire('suivi', []), cle = `${P.code}|${P.type}|${P.surface}|${P.but}`, jour = D.meta.genere.slice(0, 10), dernier = l.at(-1);
  if (!dernier || dernier.jour !== jour) l.push({ jour, score: s.score, cle, cout: e?.cout ?? null }); else Object.assign(dernier, { score: s.score, cle, cout: e?.cout ?? null });
  memoire.ecrire('suivi', l.slice(-60));
  const avant = l.at(-2);
  if (!avant) return null;
  const d = avant.cle === cle && avant.cout != null && e ? ` Votre projet : ${eur(e.cout)} par mois, contre ${eur(avant.cout)}.` : '';
  return `Depuis le ${periode(avant.jour)} : score de ${avant.score} à ${s.score}.${d}`;
}

const signaux = (ind) => h('ul', { class: 'signaux' }, ind.map((i) => { const [val, txt] = TEXTES[i.cle](i); return h('li', { class: i.sens > 0 ? 'bon' : i.sens < 0 ? 'attention' : 'neutre' }, h('b', {}, i.sens > 0 ? 'Pour vous' : i.sens < 0 ? 'Contre vous' : 'Neutre'), h('div', {}, h('strong', {}, i.nom, ' : ', val), h('span', {}, txt), h('small', {}, periode(i.date)))); }));

function historique(m) {
  const p = m.prix.serie, fin0 = p.at(-1), an = p.at(-5), taux = D.meta.taux, t = taux.at(-1), et = m.etat.at(-1), v = m.ventes.at(-1), e = { euros: 'courants' }, zonePrix = h('div'), sf = surfaceFinancable(m, taux), pr = prixSurRevenu(m), pic = p.reduce((a, b) => b[1] > a[1] ? b : a);
  const prixDessin = () => { const k = e.euros === 'courants' ? 1 : 2; zonePrix.replaceChildren(choix(e, 'euros', 'Afficher en', [['courants', "Euros de l'époque"], ['constants', "Euros d'aujourd'hui"]], prixDessin), courbe([{ nom: 'Prix moyen au m²', classe: 'bleu', points: p.map((x) => [x[0], x[k]]) }], { titre: 'Prix moyen du m² en France depuis 1970', format: (x) => eur(x), zero: true, hauteur: 300 })); };
  prixDessin();
  return h('details', { class: 'historique' }, h('summary', {}, 'Tous les chiffres depuis 1970'), h('div', { class: 'resultats' },
    montants([['Prix moyen', `${eur(fin0[1])}/m²`, `${evo(100 * (fin0[1] / an[1] - 1))} sur un an, ${periode(fin0[0])}`], ['Taux moyen des crédits', taux2(t[1]), `hors assurance, ${periode(t[0])}`], ["Taux de l'État à 10 ans", taux2(et[1]), periode(et[0])], ['Ventes en 12 mois', nb(v[1] * 1000), periode(v[0])], ['Depuis le sommet', evo(100 * (fin0[1] / pic[1] - 1)), `sommet au ${periode(pic[0])}`]]),
    h('section', {}, h('h2', {}, 'Prix moyen du m² depuis 1970'), zonePrix, h('p', { class: 'doux' }, `Niveau : moyenne des ventes réelles des 12 derniers mois connus, appartements et maisons. Évolution : indice Notaires-INSEE depuis 1996, BRI avant. Avant 2021, c'est donc une reconstitution. Aujourd'hui = ${periode(m.prix.eurosDe)}.`)),
    h('section', {}, h('h2', {}, 'Taux d’emprunt depuis 1970'), courbe([{ nom: 'Crédit immobilier des ménages', classe: 'bleu', points: taux }, { nom: "Emprunt de l'État à 10 ans", classe: 'orange', points: m.etat }], { titre: 'Taux des crédits immobiliers et de l’État depuis 1970', format: taux2, zero: true, hauteur: 300 }), h('p', { class: 'doux' }, `Aucune source officielle ouverte ne donne le taux des crédits immobiliers avant ${taux[0][0].slice(0, 4)}. Le taux de l'État à 10 ans, dont ils dépendent, montre la tendance plus ancienne. Crédits hors renégociations depuis ${periode(m.bascule)}, renégociations comprises avant.`)),
    h('div', { class: 'grille2' },
      h('section', {}, h('h2', {}, 'Surface finançable'), courbe([{ nom: 'Surface', classe: 'bleu', points: sf.serie }], { titre: 'Surface finançable par un ménage moyen', format: (x) => `${nb(x)} m²`, zero: true }), h('p', { class: 'doux' }, `Revenu moyen par ménage, 35 % consacrés au crédit, sans apport, durée moyenne des prêts de l'année. Aujourd'hui : ${nb(sf.actuel)} m², avec le revenu de ${sf.revenuDe}.`)),
      h('section', {}, h('h2', {}, 'Prix comparés aux revenus'), courbe([{ nom: 'Prix / revenu', classe: 'bleu', points: pr }], { titre: 'Prix des logements rapporté au revenu par ménage', format: (x) => x.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }), zero: true }), h('p', { class: 'doux' }, '1 = moyenne de 1965 à 2000. Des prêts plus longs compensent une partie de la hausse.')),
      h('section', {}, h('h2', {}, 'Ventes de logements anciens'), courbe([{ nom: 'Ventes', classe: 'bleu', points: m.ventes.filter((x) => x[0] >= '2000').map((x) => [x[0], x[1] * 1000]) }], { titre: 'Nombre de ventes cumulé sur 12 mois', format: nb, zero: true }), h('p', { class: 'doux' }, 'Cumul sur 12 mois. Il se retourne souvent avant les prix.')),
      h('section', {}, h('h2', {}, 'Appartements et maisons'), courbe([{ nom: 'Appartements', classe: 'bleu', points: D.meta.indices.app.filter((x) => x[0] >= '2015') }, { nom: 'Maisons', classe: 'orange', points: D.meta.indices.mai.filter((x) => x[0] >= '2015') }], { titre: 'Indices des prix, base 100 en 2015', format: nb }), h('p', { class: 'doux' }, 'Indices Notaires-INSEE, base 100 en 2015.'))),
    h('section', {}, h('h2', {}, 'Si les taux montent pendant que vous attendez'), h('p', {}, `Baisse de prix nécessaire pour garder la même mensualité. Calcul au taux de ${taux2(t[1])}, sur 25 ans.`), table(['Si le taux monte de', '#Les prix doivent baisser de'], [0.25, 0.5, 1, 1.5].map((x) => h('tr', {}, h('td', {}, pts(x)), h('td', { class: 'n' }, pct(baisseEquivalente(t[1], x)))))))));
}
