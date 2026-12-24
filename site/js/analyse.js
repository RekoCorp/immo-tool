// Transforme une offre, une estimation et des règles en décision. Pur : testé sans navigateur.
import { pret, fraisAcquisition, meilleurRegime, acheterOuLouer, prixMax } from './finance.js';

export const departement = (code) => code.startsWith('97') ? code.slice(0, 3) : code.slice(0, 2);
/** Surfaces types de la carte des loyers de l'ANIL : une ou deux pièces, trois pièces et plus. */
const PETIT = 37, GRAND = 72;
/**
 * Loyer d'annonce au m², charges comprises. Plus un appartement est petit, plus le m² est cher :
 * les deux loyers publiés donnent la pente de la ville. Contrôle : la courbe retrouve le troisième loyer publié à 1 % près en médiane.
 */
export function loyerM2(c, type, pieces, surface) {
  if (!c) return null;
  if (type === 'mai') return c.lm;
  if (surface > 0 && c.lp > 0 && c.lg > 0) {
    const pente = Math.min(0, Math.max(-0.6, Math.log(c.lg / c.lp) / Math.log(GRAND / PETIT)));
    return c.lp * (Math.min(110, Math.max(18, surface)) / PETIT) ** pente;
  }
  return (pieces > 0 && pieces <= 2 ? c.lp : pieces >= 3 ? c.lg : null) ?? c.la;
}

/** Indice INSEE le plus local disponible pour ramener une vente passée au prix d'aujourd'hui. */
export function indiceLocal(meta, dep, type) {
  const zone = dep === '69' && type === 'app' ? 'A_69123' : ['75', '77', '78', '91', '92', '93', '94', '95'].includes(dep) ? `D${dep}`
    : ['02', '59', '60', '62', '80'].includes(dep) ? 'R32' : ['01', '03', '07', '15', '26', '38', '42', '43', '63', '69', '73', '74'].includes(dep) ? 'R84'
      : ['04', '05', '06', '13', '83', '84'].includes(dep) ? 'R93' : dep.startsWith('97') ? 'FR-D976' : 'PR';
  return meta.indicesLocaux?.[zone]?.[type] ?? meta.indices?.[type];
}

/**
 * Passe du prix médian des 12 mois finissant à `finVentes` au prix du dernier trimestre publié par l'INSEE.
 * `recul` décale tout le calcul de quelques trimestres : 4 donne la même mesure un an plus tôt.
 */
export function facteurActuel(indice, finVentes, recul = 0) {
  if (!indice?.length || !finVentes) return 1;
  const l = indice.map((x) => x[0]), i = l.indexOf(`${finVentes.slice(0, 4)}-T${Math.ceil(+finVentes.slice(5, 7) / 3)}`) - recul, fin = l.length - 1 - recul;
  if (i < 3 || fin < i) return 1;
  const f = indice[fin][1] / (indice.slice(i - 3, i + 1).reduce((t, x) => t + x[1], 0) / 4);
  return f > 0.85 && f < 1.15 ? f : 1;
}

/** Taux retenu à défaut de devis : dernière moyenne publiée des crédits signés en France. */
export function tauxReference(meta) {
  const t = meta.taux?.length ? meta.taux[meta.taux.length - 1] : null;
  return t ? { taux: t[1], date: t[0] } : { taux: 4, date: null };
}
export const tauxUsure = (meta, annees) => meta.usure?.[annees < 10 ? '10' : annees < 20 ? '20' : '99'] ?? null;

/** Le plafond change chaque trimestre : périmé, il alerte mais ne bloque plus. */
export function usurePerimee(meta) {
  const d = meta.sources?.find((x) => x.cle === 'usure')?.date, g = new Date(meta.genere);
  return !!d && d !== `${g.getUTCFullYear()}-T${Math.floor(g.getUTCMonth() / 3) + 1}`;
}

/** Complète les champs laissés vides par des hypothèses affichées comme telles. */
export function hypotheses(o, fin, commune, meta) {
  const loc = o.projet === 'louer', s = o.surface ?? 0, lm2 = loyerM2(commune, o.type, o.pieces, s);
  const loyer = o.loyer ?? (lm2 ? Math.round(lm2 * 0.9 * s) : null);   // la source inclut les charges : on retire 10 %
  return {
    travaux: o.travaux ?? 0, annees: Math.min(30, Math.max(1, fin.annees ?? 25)), taux: fin.taux ?? tauxReference(meta).taux,
    assurance: fin.assurance ?? 0.3, apport: fin.apport ?? Math.round((o.prix ?? 0) * 0.1), credits: fin.credits ?? 0,
    revenus: fin.revenus ?? null, tmi: fin.tmi != null ? +fin.tmi : 30, primo: !!fin.primo && !loc, loyer,
    copro: o.copro ?? (o.type === 'app' ? Math.round((loc ? 12 : 30) * s) : 0), taxeFonciere: o.taxeFonciere ?? Math.round(loyer ?? 0),
    vacance: o.vacance ?? (['A bis', 'A', 'B1'].includes(commune?.zone) ? 5 : 8), horizon: Math.min(30, Math.max(1, Math.round(o.horizon ?? (loc ? 15 : 8)))),
    haussePrix: o.haussePrix ?? 1, hausseLoyer: o.hausseLoyer ?? 1, tresorerieMin: o.tresorerieMin ?? 0, gestion: o.gestion ?? 0,
  };
}

const fraisBanque = (capital) => capital > 0 ? 500 + capital * 0.012 : 0;   // dossier et garantie, ordre de grandeur

export function financer(prix, o, H, regles) {
  const notaire = fraisAcquisition(prix, departement(o.code ?? '00'), { neuf: !!o.neuf, primo: H.primo }, regles);
  const avant = prix + notaire.total + H.travaux;
  const capital = avant > H.apport ? (avant + 500 - H.apport) / (1 - 0.012) : 0;
  const frais = fraisBanque(capital);
  return { notaire, frais, coutTotal: avant + frais, ...{ pret: pret({ capital, taux: H.taux, annees: H.annees, assurance: H.assurance, frais }) } };
}

/** Acheter comparé à louer le même bien. Un locataire paie aussi des charges (10 % du loyer affiché) : on ne les compte pas deux fois. */
export function comparerLocation(prix, valeur, H, F) {
  const copro = Math.max(H.copro * 0.4, H.copro - H.loyer * 12 / 9);
  return acheterOuLouer({ pret: { capital: F.pret.capital, taux: H.taux, annees: H.annees, assurance: H.assurance }, apport: Math.min(H.apport, F.coutTotal), valeur, chargesProprio: copro + H.taxeFonciere + (prix + H.travaux) * 0.007, loyer: H.loyer, hausseLoyer: H.hausseLoyer, haussePrix: H.haussePrix, placement: 2.5, fraisRevente: 5 });
}

/** Exigence par défaut : acheter au moins 10 % sous le marché. C'est la marge qui paie les frais et protège à la revente. */
export const DECOTE = 10;

/** Un taux est bon s'il ne dépasse pas la moyenne signée. Sans devis, on ne peut pas le savoir. */
export function jugerTaux(fin, meta) {
  const ref = tauxReference(meta), d = fin.taux > 0 ? fin.taux - ref.taux : null;
  return { ref: ref.taux, date: ref.date, ecart: d, etat: d == null ? 'inconnu' : d <= 0.005 ? 'ok' : d <= 0.2 ? 'presque' : 'non' };
}

/** Les quatre régimes fiscaux d'une location à ce prix, du plus rentable au moins rentable. */
export function simulerLocation(prix, o, H, regles) {
  const f = financer(prix, o, H, regles);
  return meilleurRegime({ prix, fraisNotaire: f.notaire.total, travaux: H.travaux, meubles: 70 * o.surface, fraisBanque: f.frais, apport: H.apport, taux: H.taux, annees: H.annees, assurance: H.assurance, loyer: H.loyer, primeMeuble: 10, vacance: H.vacance, copro: H.copro, taxeFonciere: H.taxeFonciere, assurancePno: 150, gestion: H.gestion, entretien: 4, tmi: H.tmi, horizon: H.horizon, haussePrix: H.haussePrix, hausseLoyer: H.hausseLoyer }, regles);
}

export function analyser(o, fin, est, { commune, regles, meta }) {
  const H = hypotheses(o, fin, commune, meta), loc = o.projet === 'louer', F = financer(o.prix, o, H, regles);
  const valeur = est && { bas: est.bas * o.surface, milieu: est.mediane * o.surface, haut: est.haut * o.surface };
  const decote = fin.decote ?? DECOTE, total = o.prix + H.travaux, r = { H, financement: F, valeur, total, alertes: [], limites: [] };
  const alerte = (niveau, titre, texte, lien) => r.alertes.push({ niveau, titre, texte, lien });
  const e0 = (x) => `${Math.round(x).toLocaleString('fr-FR')} €`;

  // --- argent
  const revenusBanque = H.revenus == null ? null : H.revenus + (loc && H.loyer ? H.loyer * 0.7 : 0);
  r.effort = revenusBanque ? 100 * (F.pret.total + H.credits) / revenusBanque : null;
  if (loc && H.loyer) {
    const base = (prix) => simulerLocation(prix, o, H, regles);
    r.regimes = base(o.prix); r.location = r.regimes[0];
    r.limites.push({ nom: 'Rentabilité', aide: `trésorerie d'au moins ${e0(H.tresorerieMin)} par mois`, prix: prixMax((p) => base(p).some((x) => x.valide && x.tresorerieAn1 >= H.tresorerieMin && x.tresorerieMois >= H.tresorerieMin), 3e6) });
  } else if (!loc && H.loyer) {
    const vaut = (p) => valeur ? Math.min(valeur.milieu, p + H.travaux) : p + H.travaux, bat = (p) => comparerLocation(p, vaut(p), H, financer(p, o, H, regles));
    r.acheterLouer = bat(o.prix);
    r.limites.push({ nom: 'Achat gagnant', aide: `mieux que louer en ${H.horizon} ans`, prix: prixMax((p) => { const b = bat(p).bascule; return b != null && b <= H.horizon; }, 3e6) });
  }
  if (valeur) r.limites.push({ nom: 'Bon prix', aide: `${String(decote).replace('.', ',')} % sous le marché${H.travaux ? ', travaux déduits' : ''}`, prix: Math.max(0, valeur.milieu * (1 - decote / 100) - H.travaux) });
  if (revenusBanque) {
    const max = regles.credit.effortMax / 100 * revenusBanque - H.credits;
    r.limites.push({ nom: 'Banque', aide: `${regles.credit.effortMax} % d'endettement`, prix: max <= 0 ? 0 : prixMax((p) => financer(p, o, H, regles).pret.total <= max, 5e6) });
  }
  if (!loc && fin.mensMax > 0) r.limites.push({ nom: 'Votre maximum', aide: `${e0(fin.mensMax)} par mois`, prix: prixMax((p) => financer(p, o, H, regles).pret.total <= fin.mensMax, 5e6) });
  if (r.limites.length) { r.limite = r.limites.reduce((a, b) => b.prix < a.prix ? b : a); r.plafond = Math.floor(r.limite.prix / 500) * 500; }
  // Entre 4 et 8 % sous le plafond : assez pour négocier, pas assez bas pour ne pas être lue.
  if (valeur) r.offre = Math.max(0, Math.floor(Math.min(Math.max(valeur.bas - H.travaux, r.plafond * 0.92), r.plafond * 0.96, o.prix) / 500) * 500);

  // --- points à traiter
  const g = regles.dpe.interdictions, annee = new Date(meta.genere).getFullYear();
  if (loc && g[o.dpe]) {
    if (g[o.dpe] <= annee) alerte('bloquant', `DPE ${o.dpe} : nouvelle location interdite`, `Depuis ${g[o.dpe]}, il faut des travaux avant de louer. ${regles.dpe.note}`);
    else alerte(g[o.dpe] - annee <= 3 ? 'bloquant' : 'attention', `DPE ${o.dpe} : location interdite à partir de ${g[o.dpe]}`, `Chiffrez les travaux et déduisez-les du prix. ${regles.dpe.note}`);
  } else if (['F', 'G'].includes(o.dpe)) alerte('attention', `DPE ${o.dpe}`, 'Factures élevées, revente plus difficile. Faites chiffrer la rénovation avant de faire une offre et déduisez-la du prix.');
  if (!o.dpe) alerte('attention', 'DPE inconnu', "Il doit figurer dans l'annonce. Son absence est un premier signal : demandez-le avant la visite.");
  if (r.effort > regles.credit.effortMax) alerte('bloquant', `Endettement de ${r.effort.toFixed(0)} %`, `Au-dessus de ${regles.credit.effortMax} %, la plupart des banques refusent. Augmentez l'apport, soldez un crédit ou baissez le prix.`);
  if (H.annees > regles.credit.dureeMax) alerte('bloquant', `Prêt sur ${H.annees} ans`, `La durée est limitée à ${regles.credit.dureeMax} ans (27 dans le neuf ou avec de gros travaux).`);
  const u = tauxUsure(meta, H.annees);
  if (u && F.pret.capital > 0 && F.pret.taeg > u.usure) alerte(usurePerimee(meta) ? 'attention' : 'bloquant', `TAEG de ${F.pret.taeg.toFixed(2).replace('.', ',')} %, au-dessus du ${usurePerimee(meta) ? 'dernier ' : ''}taux d'usure${usurePerimee(meta) ? ' connu' : ''}`, `${usurePerimee(meta) ? 'Ce plafond date du trimestre précédent : vérifiez le nouveau. ' : ''}La banque n'a pas le droit de prêter au-delà de ${String(u.usure).replace('.', ',')} %. Changez d'assurance ou négociez les frais.`);
  if (r.location && r.location.tresorerieMois < H.tresorerieMin) alerte('attention', `Il faut ajouter ${e0(-r.location.tresorerieMois)} par mois`, `En moyenne sur ${H.horizon} ans, le loyer ne couvre pas crédit, charges et impôts.`);
  if (r.acheterLouer) {
    const b = r.acheterLouer.bascule;
    if (b == null || b > H.horizon) alerte('attention', b == null ? 'Rester locataire coûte moins cher, même après 30 ans' : `Acheter devient gagnant après ${b} ans`, b == null ? 'À ces prix et à ce taux, acheter est un choix de vie plus que de placement. Un prix plus bas ou un apport plus élevé change la réponse.' : `Vous prévoyez d'y rester ${H.horizon} ans. Une revente trop tôt ne rembourse pas les frais d'achat.`);
    else alerte('bon', `Acheter devient gagnant après ${b} an${b > 1 ? 's' : ''}`, `Vous prévoyez d'y rester ${H.horizon} ans, comparé à une location équivalente à ${e0(H.loyer)} par mois.`);
  }
  if (commune) {
    const ev = o.type === 'app' ? commune.e1a : commune.e1m, n = o.type === 'app' ? commune.na : commune.nm;
    if (ev != null && ev <= -3) alerte('attention', `Prix en baisse de ${Math.abs(ev).toFixed(1).replace('.', ',')} % sur un an`, 'Le temps joue pour vous : ne vous laissez pas presser et appuyez-vous sur les ventes les plus récentes.');
    if (loc && commune.vac >= 6) alerte('attention', `${commune.vac.toFixed(1).replace('.', ',')} % de logements vides depuis plus de 2 ans`, 'La demande est faible. Vérifiez le nombre de locations concurrentes avant de croire au loyer annoncé.');
    if (n > 0 && n < 30) alerte('attention', `${n} vente${n > 1 ? 's' : ''} en un an`, 'Peu de ventes : le bien sera long à revendre et sa valeur est plus incertaine.');
    if (commune.tf >= 50) alerte('attention', `Taxe foncière élevée (taux de ${commune.tf.toFixed(1).replace('.', ',')} %)`, "Demandez le dernier avis d'imposition du vendeur.");
    if (!loc && fin.primo && ['A bis', 'A', 'B1', 'B2', 'C'].includes(commune.zone)) alerte('bon', 'Prêt à taux zéro à vérifier', `Zone ${commune.zone}. Il peut être ouvert aux primo-accédants dans le neuf, et dans l'ancien avec travaux en zones B2 et C, sous conditions de revenus.`, ['https://www.anil.org/outils/outils-de-calcul/votre-pret-a-taux-zero/', "Simulateur officiel de l'ANIL"]);
  }
  if (loc && o.surface < 9) alerte('bloquant', 'Moins de 9 m²', "La surface est trop petite pour être louée comme logement décent, sauf volume d'au moins 20 m³.");
  const manque = [o.type === 'app' && o.copro == null && 'charges de copropriété', o.taxeFonciere == null && 'taxe foncière', o.travaux == null && 'montant des travaux'].filter(Boolean);
  if (manque.length) alerte('attention', `À demander au vendeur : ${manque.join(', ')}`, "En attendant, le calcul utilise l'hypothèse grisée dans chaque champ vide.");
  const ordre = { bloquant: 0, attention: 1, bon: 2 };
  r.alertes.sort((a, b) => ordre[a.niveau] - ordre[b.niveau]);
  r.bloquants = r.alertes.filter((a) => a.niveau === 'bloquant').length;

  // --- verdict sur le prix
  if (!valeur) r.verdict = { cle: 'inconnu', titre: 'Pas assez de ventes pour juger ce prix', texte: "N'achetez pas sur la seule parole de l'agence : demandez deux avis de valeur écrits et l'avis d'un notaire." };
  else {
    const ecart = total - valeur.milieu; r.ecart = 100 * ecart / valeur.milieu;
    const arr = e0(Math.round(Math.abs(ecart) / 500) * 500);
    if (total > valeur.haut) r.verdict = { cle: 'cher', titre: `Trop cher d'environ ${arr}`, texte: 'Plus des trois quarts des ventes comparables se sont faites moins cher.' };
    else if (r.ecart > 3) r.verdict = { cle: 'negocier', titre: 'Dans la fourchette, mais à négocier', texte: `Environ ${arr} au-dessus du milieu du marché.` };
    else if (total < valeur.bas * 0.88) r.verdict = { cle: 'suspect', titre: 'Prix étonnamment bas : cherchez pourquoi', texte: `Environ ${arr} sous le marché. Travaux votés, servitude, locataire en place, sinistre ou succession : la raison doit être écrite avant votre offre.` };
    else r.verdict = { cle: 'bon', titre: r.ecart < -3 ? `Bon prix, environ ${arr} sous le marché` : 'Prix conforme au marché', texte: r.ecart < -3 ? 'Vérifiez l’état et les charges, puis décidez vite.' : 'Reste à négocier sur les défauts constatés pendant la visite.' };
    if (est.confiance === 'faible') r.verdict.reserve = "Indice fragile : trop peu de ventes proches ou trop dispersées. Ne décidez pas sur ce seul chiffre.";
  }

  // --- est-ce une bonne affaire ? Trois examens, tous obligatoires, même pour y habiter.
  const n1 = (x, k = 1) => x.toFixed(k).replace('.', ','), t = jugerTaux(fin, meta), gagnant = r.limites.find((x) => x.nom === 'Achat gagnant' || x.nom === 'Rentabilité'), emprunte = F.pret.capital > 0;
  r.examens = [
    !valeur ? { cle: 'prix', nom: 'Bon prix', etat: 'inconnu', texte: 'Pas assez de ventes comparables pour le dire.' }
      : { cle: 'prix', nom: 'Bon prix', etat: r.ecart <= -decote + 0.05 ? 'ok' : r.ecart <= 0 ? 'presque' : 'non', texte: `${Math.abs(r.ecart) < 0.5 ? 'Au prix du marché' : `${n1(Math.abs(r.ecart), 0)} % ${r.ecart < 0 ? 'sous le' : 'au-dessus du'} marché`}, pour ${n1(decote, 0)} % en dessous exigés.${est.erreur > 15 ? ` L'estimation peut se tromper de ${n1(est.erreur, 0)} % : confirmez-la en visitant.` : ''}` },
    { cle: 'taux', nom: 'Bon taux', etat: emprunte ? t.etat : 'ok', texte: !emprunte ? 'Aucun crédit nécessaire.' : t.etat === 'inconnu' ? `Aucun devis saisi. Visez ${n1(t.ref, 2)} % ou moins, la moyenne signée.` : `${n1(fin.taux, 2)} % proposé, pour ${n1(t.ref, 2)} % en moyenne.` },
    !gagnant ? { cle: 'gagnant', nom: 'Achat gagnant', etat: 'inconnu', texte: 'Pas de loyer de référence ici : saisissez-en un pour comparer.' }
      : { cle: 'gagnant', nom: loc ? 'Le loyer paie tout' : 'Achat gagnant', etat: o.prix <= gagnant.prix ? 'ok' : o.prix * 0.9 <= gagnant.prix ? 'presque' : 'non', texte: loc ? `Le loyer couvre crédit, charges et impôts jusqu'à ${e0(Math.floor(gagnant.prix / 500) * 500)}.` : `Mieux que louer en ${H.horizon} ans jusqu'à ${e0(Math.floor(gagnant.prix / 500) * 500)}.` },
  ];
  const etats = r.examens.map((x) => x.etat), reussis = etats.filter((x) => x === 'ok').length, cher = r.plafond != null && o.prix > r.plafond, cibleP = r.plafond > 0 ? `Elle le devient à ${e0(r.plafond)} ou moins.` : 'Aucun prix réaliste ne la rend intéressante.';
  r.affaire = r.verdict.cle === 'suspect' ? { rang: 2, feu: 'orange', court: 'À éclaircir', titre: r.verdict.titre, texte: r.verdict.texte }
    : reussis === 3 && r.bloquants ? { rang: 2, feu: 'orange', court: 'À débloquer', titre: 'Bonne affaire, si vous levez les blocages', texte: 'Le prix, le taux et le calcul sont bons. Réglez les points bloquants avant toute signature.' }
      : reussis === 3 && !cher ? { rang: 0, feu: 'vert', court: 'Bonne affaire', titre: "C'est une bonne affaire", texte: 'Bon prix, bon taux, achat gagnant. Visitez vite et vérifiez l’état.' }
        : reussis === 3 ? { rang: 2, feu: 'orange', court: 'Hors budget', titre: 'Bonne affaire, mais hors de votre budget', texte: `Votre limite est de ${e0(r.plafond)}.` }
          : etats[0] === 'ok' && etats[2] === 'ok' ? { rang: 1, feu: 'orange', court: 'Taux à obtenir', titre: 'Bonne affaire si vous obtenez un bon taux', texte: etats[1] === 'inconnu' ? 'Le prix est bon. Saisissez votre devis de prêt pour confirmer.' : 'Le prix est bon, pas le taux. Faites jouer deux autres banques.' }
            : etats.includes('non') ? { rang: 4, feu: 'non', court: 'Pas une affaire', titre: "Ce n'est pas une bonne affaire à ce prix", texte: cibleP }
              : etats[0] === 'inconnu' || etats[2] === 'inconnu' ? { rang: 3, feu: 'neutre', court: 'À confirmer', titre: 'Impossible de confirmer une bonne affaire', texte: 'Il manque une donnée ci-dessous. Sans certitude, ne vous engagez pas.' }
                : { rang: 2, feu: 'orange', court: 'À négocier', titre: 'Presque une bonne affaire : négociez', texte: cibleP };
  if (!loc && H.loyer) r.planB = { loyer: H.loyer, cout: F.pret.total + (H.copro * 0.4 + H.taxeFonciere) / 12 };
  return r;
}
