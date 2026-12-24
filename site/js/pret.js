import { h, eur, pct, periode, memoire, champ, table, montants, externe } from './ui.js';
import { D } from './donnees.js';
import { fin, champsPret } from './offre.js';
import { pret, capitalPour, comparerPrets, echeancier, mensualite } from './finance.js';
import { tauxReference, tauxUsure, usurePerimee } from './analyse.js';
import { courbe, barresPret } from './graphiques.js';

const p0 = memoire.lire('pret', {});

export function vuePret() {
  const res = h('div', { class: 'resultats', 'aria-live': 'polite' }), ref = tauxReference(D.meta);
  let t; const change = () => { memoire.ecrire('fin', fin); memoire.ecrire('pret', p0); clearTimeout(t); t = setTimeout(montrer, 250); };
  const montrer = () => {
    const annees = Math.min(30, Math.max(1, Math.round(fin.annees ?? 25))), borne = (x, max) => Math.min(max, Math.max(0, x)), taux = borne(fin.taux ?? ref.taux, 25), assurance = borne(fin.assurance ?? 0.3, 5), R = D.regles.credit;
    const maxMens = fin.revenus ? Math.max(0, fin.revenus * R.effortMax / 100 - (fin.credits ?? 0)) : null;
    const capPour = (a, tx = taux) => { const m = pret({ capital: 1e5, taux: tx, annees: a, assurance }).total; return 1e5 * maxMens / m; };
    const capital = p0.capital > 0 ? Math.min(p0.capital, 1e8) : (maxMens ? Math.floor(capPour(annees) / 1000) * 1000 : 0) || 200000;
    const frais = p0.frais >= 0 && p0.frais != null ? p0.frais : 500 + capital * 0.012, x = pret({ capital, taux, annees, assurance, frais }), u = tauxUsure(D.meta, annees), effort = fin.revenus ? 100 * (x.total + (fin.credits ?? 0)) / fin.revenus : null;
    const durees = [10, 15, 20, 25], ecart = fin.taux != null ? fin.taux - ref.taux : null;
    const verdict = fin.taux == null ? ['Saisissez le taux de votre devis pour le juger', `En attendant, le calcul utilise le taux moyen des crédits signés en ${periode(ref.date)} : ${pct(ref.taux, 2)}.`]
      : u && !usurePerimee(D.meta) && x.taeg > u.usure ? ['Ce prêt dépasse le taux légal maximal', `TAEG de ${pct(x.taeg, 2)} pour un plafond de ${pct(u.usure, 2)}. La banque ne peut pas l'accorder : négociez l'assurance et les frais.`]
        : ecart > 0.3 ? [`Taux ${pct(ecart, 2)} au-dessus de la moyenne signée`, `La moyenne était de ${pct(ref.taux, 2)} en ${periode(ref.date)}. Si les taux ont monté depuis, l'écart peut être normal : demandez au moins deux autres devis.`]
          : ecart < -0.15 ? ['Bon taux', `Inférieur à la moyenne des crédits signés en ${periode(ref.date)} (${pct(ref.taux, 2)}). Vérifiez que l'assurance et les frais ne reprennent pas l'avantage.`]
            : ['Taux dans la moyenne', `La moyenne des crédits signés était de ${pct(ref.taux, 2)} en ${periode(ref.date)}.`];
    const dixieme = pret({ capital, taux: taux - 0.2, annees, assurance }), delegation = capital * 0.15 / 100 * annees;
    res.replaceChildren(
      h('section', { class: 'verdict' }, h('h2', { class: 'titre-verdict' }, verdict[0]), h('p', {}, verdict[1])),
      montants([['Mensualité', eur(x.total), `dont ${eur(x.assurance)} d'assurance`, 'phare'], ['Coût du crédit', eur(x.cout), `pour ${eur(capital)} empruntés`], ['Fin du prêt', String(new Date().getFullYear() + annees), `${annees * 12} mensualités`], ['TAEG estimé', pct(x.taeg, 2), u ? `maximum légal ${pct(u.usure, 2)}${usurePerimee(D.meta) ? ', trimestre passé' : ''}` : 'taux d’usure indisponible'], effort != null && ['Endettement', pct(effort, 0), effort > R.effortMax ? `au-dessus des ${R.effortMax} % admis` : `sous les ${R.effortMax} % admis`], maxMens != null && ['Capacité d’emprunt', eur(Math.floor(capPour(Math.min(annees, R.dureeMax)) / 1000) * 1000), `sur ${Math.min(annees, R.dureeMax)} ans, hors apport`]]),
      h('details', { class: 'bloc' }, h('summary', {}, `Dossier et garantie : ${eur(frais)}, c'est quoi ?`), h('ul', {}, h('li', {}, h('strong', {}, 'Frais de dossier : '), 'ce que la banque facture pour étudier votre demande. Souvent 500 à 1 500 €, négociables, parfois offerts.'), h('li', {}, h('strong', {}, 'Garantie : '), "ce qui protège la banque si vous ne payez plus. Soit une caution (un organisme comme Crédit Logement paie à votre place puis vous réclame la somme), soit une hypothèque sur le logement, enregistrée par le notaire. Comptez environ 1 à 2 % du montant emprunté. Une partie de la caution peut vous être rendue à la fin du prêt, jamais l'hypothèque.")), h('p', { class: 'doux' }, 'Ces frais se paient une seule fois, au départ. Ils entrent dans le TAEG. Remplacez notre estimation par les montants de votre offre de prêt.')),
      h('section', {}, h('h2', {}, 'Quelle durée choisir ?'), table(['Durée', '#Mensualité', '#Coût total', ...(maxMens != null ? ['#Capacité'] : [])], durees.map((a) => { const y = pret({ capital, taux, annees: a, assurance, frais }); return h('tr', { class: a === annees ? 'retenu' : null }, h('td', {}, `${a} ans`), h('td', { class: 'n' }, eur(y.total)), h('td', { class: 'n' }, eur(y.cout)), maxMens != null && h('td', { class: 'n' }, eur(Math.floor(capPour(a) / 1000) * 1000))); })), h('p', { class: 'doux' }, 'À taux identique. En pratique, la banque demande un taux plus bas sur une durée courte, ce qui creuse encore l’écart.')),
      h('section', {}, h('h2', {}, 'Où part votre argent'), barresPret(echeancier(capital, taux, annees * 12))),
      h('section', {}, h('h2', {}, 'Ce que vaut une négociation'), montants([['0,20 point de taux en moins', eur(x.interets - dixieme.interets), 'économisés sur la durée'], ['Assurance externe', eur(delegation), 'si elle coûte 0,15 % de moins. Vous pouvez en changer à tout moment'], ['1 point de taux en plus', eur(capitalPour(1000, taux, annees * 12) - capitalPour(1000, taux + 1, annees * 12)), 'empruntés en moins par tranche de 1 000 € de mensualité']])),
      moyenne(ref),
      D.meta.taux?.length > 12 && h('section', {}, h('h2', {}, `Le taux moyen depuis ${D.meta.taux[0][0].slice(0, 4)}`), courbe([{ nom: 'Taux moyen', classe: 'bleu', points: D.meta.taux }], { titre: 'Taux moyen des nouveaux crédits immobiliers en France', format: (v) => pct(v, 2), zero: true }), h('p', { class: 'doux' }, 'Crédits réellement signés, toutes durées confondues, hors assurance. Renégociations comprises avant août 2017. Publié avec environ deux mois de retard sur les offres du jour.')));
  };
  const zone = h('section'), banque = h('input', { type: 'text', placeholder: 'Nom de la banque', autocomplete: 'off', 'aria-label': 'Nom de la banque' }), alerte = h('p', { class: 'erreur', role: 'alert' });
  const garder = () => {
    if (!(p0.capital > 0) || !(fin.taux > 0)) { alerte.textContent = 'Saisissez au moins le montant et le taux de cette offre.'; return; }
    alerte.textContent = '';
    const l = memoire.lire('prets', []), nom = banque.value.trim() || `Offre ${l.length + 1}`;
    memoire.ecrire('prets', [...l.filter((x) => x.banque !== nom), { banque: nom, capital: p0.capital, taux: fin.taux, annees: Math.min(30, Math.max(1, Math.round(fin.annees ?? 25))), assurance: fin.assurance ?? 0.3, frais: p0.frais ?? 500 + p0.capital * 0.012 }].slice(-6));
    banque.value = ''; comparer();
  };
  const comparer = () => zone.replaceChildren(...comparaison(memoire.lire('prets', []), (nom) => { memoire.ecrire('prets', memoire.lire('prets', []).filter((x) => x.banque !== nom)); comparer(); }));
  montrer(); comparer();
  return [h('section', {}, h('h1', {}, 'Ce prêt est-il bon ?')), h('div', { class: 'duo' }, h('form', { class: 'bloc colle', onsubmit: (e) => e.preventDefault() }, h('div', { class: 'champs' }, champ(p0, 'capital', 'Montant emprunté', { unite: '€', large: true, aide: 'vide : le maximum selon vos revenus' }, change), champsPret(change, { taux: ref.taux }).filter((_, i) => i !== 2), champ(p0, 'frais', 'Dossier et garantie', { unite: '€', aide: 'vide : 500 € + 1,2 % du prêt' }, change)), h('div', { class: 'champ' }, h('span', {}, 'Comparer cette offre'), banque), h('button', { type: 'button', class: 'principal', onclick: garder }, 'Garder cette offre'), alerte), h('div', { class: 'resultats' }, zone, res))];
}

/** Le prêt moyen signé en France : taux automatique, autres repères relus à la main et datés. */
function moyenne(ref) {
  const r = D.reperes, u = D.meta.usure ?? {}, mois = r.dureeMois.valeur, m = mensualite(r.montant.valeur, ref.taux, mois), dateU = D.meta.sources.find((x) => x.cle === 'usure')?.date;
  const age = (Date.now() - Date.parse(r.verifieLe)) / 864e5;
  // Le TAEG contient déjà assurance et frais : la mensualité obtenue est tout compris.
  const tout = (taeg, n) => mensualite(1e5, 1200 * ((1 + taeg / 100) ** (1 / 12) - 1), n);
  return h('section', {}, h('h2', {}, 'Le prêt moyen des Français'), h('p', {}, `${eur(r.montant.valeur)} à ${pct(ref.taux, 2)} sur ${Math.floor(mois / 12)} ans et ${mois % 12} mois, soit ${eur(m)} par mois hors assurance.`),
    montants([['Taux moyen', pct(ref.taux, 2), `hors assurance, ${periode(ref.date)}`, 'phare'], ['Montant emprunté', eur(r.montant.valeur), `moyenne ${periode(r.montant.date)}`], ['Durée', `${(mois / 12).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} ans`, periode(r.dureeMois.date)], ['Apport', eur(r.apport.valeur), `environ, ${periode(r.apport.date)}`], ['Endettement', pct(r.effort.valeur), `des revenus, ${periode(r.effort.date)}`], ['Intérêts payés', eur(m * mois - r.montant.valeur), 'sur toute la durée']]),
    u['99'] && [h('h3', {}, 'Quel taux pour quelle durée ?'), table(['Durée', '#TAEG moyen', '#Maximum légal', '#Pour 100 000 €'], [['10', 'Moins de 10 ans', 96, 'sur 8 ans'], ['20', '10 à 20 ans', 180, 'sur 15 ans'], ['99', '20 ans et plus', 300, 'sur 25 ans']].map(([k, t, n, ex]) => h('tr', {}, h('td', {}, t), h('td', { class: 'n' }, pct(u[k].moyen, 2)), h('td', { class: 'n' }, pct(u[k].usure, 2)), h('td', { class: 'n' }, `${eur(tout(u[k].moyen, n))}/mois ${ex}`)))),
      h('p', { class: 'doux' }, `Banque de France, plafonds du ${periode(dateU)}, moyennes du trimestre précédent. Le TAEG comprend l'assurance et les frais : il est donc plus élevé que le taux moyen ci-dessus. `, externe('https://lobservatoire.creditlogement.fr/', 'Taux du mois sur 15, 20 et 25 ans (Crédit Logement/CSA)'))],
    h('p', { class: age > 120 ? 'erreur' : 'doux' }, `Montant, durée, apport et endettement relus le ${periode(r.verifieLe)}${age > 120 ? ', à vérifier' : ''}. Sources : `, externe(r.montant.url, 'ACPR'), ', ', externe(r.dureeMois.url, 'Banque de France'), '.'));
}

/** Tableau des offres gardées, avec la gagnante et ce qu'il faut demander aux autres. */
function comparaison(offres, retirer) {
  if (!offres.length) return [];
  const { memes, liste } = comparerPrets(offres), g = liste[0];
  return [h('h2', {}, offres.length < 2 ? 'Mes offres de prêt' : `La meilleure : ${g.o.banque}`),
    offres.length < 2 ? h('p', {}, 'Première offre gardée. Saisissez la suivante, même montant et même durée, puis gardez-la : l\'outil désigne la moins chère.')
      : h('p', {}, memes ? `Elle coûte ${eur(liste[1].p.cout - g.p.cout)} de moins que la deuxième, tout compris.` : 'Montants ou durées différents : le classement se fait au TAEG. Pour une vraie comparaison, demandez le même montant et la même durée partout.'),
    table(['Banque', '#Taux', '#TAEG', '#Mensualité', '#Coût total', ''], liste.map((x, i) => h('tr', { class: i === 0 && offres.length > 1 ? 'retenu' : null }, h('td', { class: 'long' }, x.o.banque), h('td', { class: 'n' }, pct(x.o.taux, 2)), h('td', { class: 'n' }, pct(x.p.taeg, 2)), h('td', { class: 'n' }, eur(x.p.total)), h('td', { class: 'n' }, eur(x.p.cout)), h('td', {}, h('button', { class: 'lien', type: 'button', 'aria-label': `Retirer ${x.o.banque}`, onclick: () => retirer(x.o.banque) }, 'Retirer'))))),
    offres.length > 1 && h('ul', { class: 'leviers' }, liste.slice(1).map((x) => h('li', {}, h('strong', {}, `À demander à ${x.o.banque}`), h('span', {}, x.tauxCible != null ? `Un taux de ${pct(x.tauxCible, 2)} au lieu de ${pct(x.o.taux, 2)}, ou une assurance moins chère, pour s'aligner sur ${g.o.banque}.` : `Ses frais et son assurance sont trop élevés pour s'aligner par le taux seul : demandez une assurance externe.`))))].filter(Boolean);
}
