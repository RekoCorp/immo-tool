// Guetteur : compare le score national au dernier état connu et rédige une alerte s'il change de niveau.
//   node scripts/veille.mjs donnees secours
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { NIVEAUX, niveau, scoreHistorique } from '../site/js/moment.js';

/** Une marge de 3 points évite une alerte à chaque frémissement autour d'un seuil. */
export function changement(score, ancien) {
  const n = niveau(score);
  if (!ancien) return n;
  if (n.cle === ancien.niveau) return null;
  const monte = score > ancien.score, seuil = monte ? n.min : NIVEAUX.find((x) => x.cle === ancien.niveau).min;
  return Math.abs(score - seuil) >= 3 ? n : null;
}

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
  const [, , donnees, secours] = process.argv, lire = (f) => JSON.parse(readFileSync(f, 'utf8'));
  const x = scoreHistorique(lire(`${donnees}/meta.json`), lire(`${donnees}/marche.json`)).at(-1), f = `${secours}/veille.json`, avant = existsSync(f) ? lire(f) : null, n = changement(x.score, avant);
  console.log(`Score ${x.score} (${niveau(x.score).nom}), mois ${x.mois}. ${n ? 'Alerte.' : 'Pas de changement de niveau.'}`);
  if (n) {
    writeFileSync(`${secours}/veille-message.md`, message(x, avant, n));
    writeFileSync(f, JSON.stringify({ score: x.score, niveau: n.cle, date: new Date().toISOString().slice(0, 10) }));
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'alerte=oui\n');
  }
}
