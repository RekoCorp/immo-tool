import { h, eur, pct, periode, memoire, champ, table, montants } from './ui.js';
import { D } from './donnees.js';
import { fin, champsPret } from './offre.js';
import { pret, capitalPour, echeancier } from './finance.js';
import { tauxReference, tauxUsure, usurePerimee } from './analyse.js';
import { courbe, barresPret } from './graphiques.js';

const p0 = memoire.lire('pret', {});

export function vuePret() {
  const res = h('div', { class: 'resultats', 'aria-live': 'polite' }), ref = tauxReference(D.meta);
  let t; const change = () => { memoire.ecrire('fin', fin); memoire.ecrire('pret', p0); clearTimeout(t); t = setTimeout(montrer, 250); };
  const montrer = () => {
    const annees = Math.min(30, Math.max(1, Math.round(fin.annees ?? 25))), taux = fin.taux ?? ref.taux, assurance = fin.assurance ?? 0.3, R = D.regles.credit;
    const maxMens = fin.revenus ? Math.max(0, fin.revenus * R.effortMax / 100 - (fin.credits ?? 0)) : null;
    const capPour = (a, tx = taux) => { const m = pret({ capital: 1e5, taux: tx, annees: a, assurance }).total; return 1e5 * maxMens / m; };
    const capital = p0.capital ?? (maxMens ? Math.floor(capPour(annees) / 1000) * 1000 : 200000);
    const frais = p0.frais ?? 500 + capital * 0.012, x = pret({ capital, taux, annees, assurance, frais }), u = tauxUsure(D.meta, annees), effort = fin.revenus ? 100 * (x.total + (fin.credits ?? 0)) / fin.revenus : null;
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
      h('section', {}, h('h2', {}, 'Quelle durée choisir ?'), table(['Durée', '#Mensualité', '#Coût total', ...(maxMens != null ? ['#Capacité'] : [])], durees.map((a) => { const y = pret({ capital, taux, annees: a, assurance, frais }); return h('tr', { class: a === annees ? 'retenu' : null }, h('td', {}, `${a} ans`), h('td', { class: 'n' }, eur(y.total)), h('td', { class: 'n' }, eur(y.cout)), maxMens != null && h('td', { class: 'n' }, eur(Math.floor(capPour(a) / 1000) * 1000))); })), h('p', { class: 'doux' }, 'À taux identique. En pratique, la banque demande un taux plus bas sur une durée courte, ce qui creuse encore l’écart.')),
      h('section', {}, h('h2', {}, 'Où part votre argent'), barresPret(echeancier(capital, taux, annees * 12))),
      h('section', {}, h('h2', {}, 'Ce que vaut une négociation'), montants([['0,20 point de taux en moins', eur(x.interets - dixieme.interets), 'économisés sur la durée'], ['Assurance externe', eur(delegation), 'si elle coûte 0,15 % de moins. Vous pouvez en changer à tout moment'], ['1 point de taux en plus', eur(capitalPour(1000, taux, annees * 12) - capitalPour(1000, taux + 1, annees * 12)), 'empruntés en moins par tranche de 1 000 € de mensualité']])),
      D.meta.taux?.length > 12 && h('section', {}, h('h2', {}, 'Le taux moyen depuis 2003'), courbe([{ nom: 'Taux moyen', classe: 'bleu', points: D.meta.taux }], { titre: 'Taux moyen des nouveaux crédits immobiliers en France', format: (v) => pct(v, 2), zero: true }), h('p', { class: 'doux' }, 'Crédits réellement signés, toutes durées confondues, renégociations comprises. Publié avec environ deux mois de retard sur les offres du jour.')));
  };
  montrer();
  return [h('section', {}, h('h1', {}, 'Ce prêt est-il bon ?')), h('div', { class: 'duo' }, h('form', { class: 'bloc colle', onsubmit: (e) => e.preventDefault() }, h('div', { class: 'champs' }, champ(p0, 'capital', 'Montant emprunté', { unite: '€', large: true, aide: 'vide : le maximum selon vos revenus' }, change), champsPret(change, { taux: ref.taux }).filter((_, i) => i !== 2), champ(p0, 'frais', 'Dossier et garantie', { unite: '€', aide: 'vide : environ 1,2 %' }, change))), res)];
}
