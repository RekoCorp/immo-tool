// Guetteur : compare le score national et l'avis d'achat des villes suivies au dernier état connu,
// et rédige une alerte dès que l'un d'eux change de niveau.
//   node scripts/veille.mjs donnees secours
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { AVIS, SUIVIES, USAGES, avisDe, occasion } from '../site/js/local.js';
import { completerVilles } from '../site/js/projet.js';
import { NIVEAUX, niveau, scoreHistorique } from '../site/js/moment.js';

/** Une marge de 3 points évite une alerte à chaque frémissement autour d'un seuil. */
export function changement(score, ancien) {
  const n = niveau(score);
  if (!ancien) return n;
  if (n.cle === ancien.niveau) return null;
  const monte = score > ancien.score, seuil = monte ? n.min : NIVEAUX.find((x) => x.cle === ancien.niveau).min;
  return Math.abs(score - seuil) >= 3 ? n : null;
}

/** Avis des villes suivies. Une marge de 2 points évite les allers-retours autour d'un seuil. */
export function avisVilles(communes, ctx, avant = {}) {
  const etat = {}, bouge = [];
  for (const code of SUIVIES) {
    const c = communes.find((x) => x.code === code);
    for (const u of USAGES.filter((x) => x.type !== 'gar')) {
      const o = c && occasion(c, u, {}, ctx), cle = `${code}|${u.cle}`, a = avant[cle];
      if (!o) { if (a) etat[cle] = a; continue; }
      const stable = a && (avisDe(o.baisse - 2) === a.avis || avisDe(o.baisse + 2) === a.avis);
      etat[cle] = { avis: stable ? a.avis : o.avis, pm2: o.pm2, seuil: Math.round(o.seuilM2) };
      if (!stable && a?.avis !== o.avis) bouge.push({ ville: c.nom, usage: u.nom, avant: a?.avis ?? null, ...etat[cle] });
    }
  }
  return { etat, bouge };
}
const e0 = (x) => `${Math.round(x).toLocaleString('fr-FR')} €/m²`;
export const messageVilles = (bouge) => !bouge.length ? '' : '## Vos villes\n\n| Ville | Bien | Avis | Prix estimé aujourd’hui | Prix à viser |\n|---|---|---|---|---|\n'
  + bouge.map((b) => `| ${b.ville} | ${b.usage} | **${AVIS[b.avis].titre}**${b.avant ? ` (avant : ${AVIS[b.avant].titre.toLowerCase()})` : ''} | ${e0(b.pm2)} | ${e0(b.seuil)} |`).join('\n') + '\n\n';

const CONSEILS = {
  ouvert: 'Les conditions sont nettement meilleures que d’habitude. Reprenez votre projet, demandez deux accords de principe et visitez.',
  proche: 'Les conditions deviennent intéressantes. Préparez le dossier : apport, accord de principe, quartiers ciblés. Vous serez prêt avant les autres.',
  patience: 'Les conditions ne sont pas favorables. C’est le bon moment pour épargner et repérer les villes où votre projet passe déjà.',
};
const n1 = (x) => x.toLocaleString('fr-FR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

export function message(x, avant, n) {
  return `## ${n.nom} : ${x.score} sur 100\n\n${CONSEILS[n.cle]}\n\n${avant ? `Le score était de ${avant.score} le ${avant.date}.` : 'Première mesure. Vous recevrez un message ici quand le niveau changera.'}\n\n`
    + `| Indicateur | Valeur |\n|---|---|\n| Surface finançable par un ménage moyen | ${Math.round(x.surface)} m² |\n| Prix sur un an | ${x.prix1 > 0 ? '+' : ''}${n1(x.prix1)} % |\n| Taux moyen des crédits | ${x.taux.toLocaleString('fr-FR')} % |\n| Taux sur six mois | ${x.dt > 0 ? '+' : ''}${x.dt.toFixed(2).replace('.', ',')} point |\n\n`
    + 'Le score décrit le marché national. Votre feu vert personnel s’affiche sur la page d’accueil du site, avec votre ville et votre budget.\n';
}

if (process.argv[1]?.endsWith('veille.mjs')) {
  const [, , donnees, secours] = process.argv, lire = (f) => JSON.parse(readFileSync(f, 'utf8')), meta = lire(`${donnees}/meta.json`), t = lire(`${donnees}/communes.json`);
  const x = scoreHistorique(meta, lire(`${donnees}/marche.json`)).at(-1), f = `${secours}/veille.json`, avant = existsSync(f) ? lire(f) : null, n = changement(x.score, avant);
  const communes = completerVilles(t.lignes.map((l) => Object.fromEntries(t.colonnes.map((k, i) => [k, l[i]]))), meta);
  const { etat, bouge } = avisVilles(communes, { meta, regles: lire(new URL('../site/regles.json', import.meta.url)) }, avant?.villes);
  console.log(`Score ${x.score} (${niveau(x.score).nom}), mois ${x.mois}. ${n ? 'Le niveau national change.' : 'Niveau national inchangé.'}`);
  for (const [k, v] of Object.entries(etat)) console.log(`::notice title=Avis ${k}::${v.avis} ; prix ${v.pm2} €/m² ; à viser ${v.seuil} €/m²`);
  // L'état n'est réécrit que s'il change de niveau : pas de commit pour un frémissement.
  if (n || bouge.length) {
    writeFileSync(`${secours}/veille-message.md`, messageVilles(bouge) + (n ? message(x, avant, n) : ''));
    writeFileSync(f, JSON.stringify({ score: n ? x.score : avant.score, niveau: n ? n.cle : avant.niveau, date: n ? new Date().toISOString().slice(0, 10) : avant.date, villes: etat }));
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'alerte=oui\n');
  }
}
