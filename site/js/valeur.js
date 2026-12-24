// Combien un logement devrait coûter, et si une location se paie toute seule. Pur : testé sans navigateur.
import { prixMax } from './finance.js';
import { financer, hypotheses, simulerLocation } from './analyse.js';
import { HORIZON, prixMedian, seuil } from './local.js';

/** Foyers types, en équivalents adultes de l'INSEE : un couple pour un appartement, un couple et deux enfants pour une maison. */
const FOYER = { app: { parts: 1.5, nom: 'un couple' }, mai: { parts: 2.1, nom: 'un couple avec deux enfants' } };
/** Règle prudente d'avant les taux bas : un tiers du revenu, vingt ans. */
const PRUDENT = { effort: 1 / 3, annees: 20 };

/**
 * Prix raisonnable au m², par quatre repères qui ne partent pas de l'avis des vendeurs.
 * La fourchette garde les deux repères du milieu : un seul repère extrême ne la déplace pas.
 */
export function justePrix(c, usage, { regles, meta }, horizon = HORIZON) {
  const pm2 = prixMedian(c, usage.type, usage.surface), f = FOYER[usage.type], l = [];
  if (!pm2 || !f) return null;
  const s = seuil(c, usage, {}, { regles, meta }, horizon);
  if (s) l.push({ cle: 'loyer', nom: 'Face au loyer', m2: s / usage.surface, texte: `au-dessus, louer le même bien coûte moins cher pendant ${horizon} ans` });
  if (c.rev) {
    const mois = c.rev * f.parts / 12, o = { ...usage, code: c.code, projet: 'habiter' };
    const p = prixMax((x) => financer(x, o, hypotheses({ ...o, prix: x }, { annees: PRUDENT.annees }, c, meta), regles).pret.total <= mois * PRUDENT.effort, 5e6);
    l.push({ cle: 'revenu', nom: 'Face aux revenus de la ville', m2: p / usage.surface, texte: `ce que ${f.nom} au revenu médian (${Math.round(mois).toLocaleString('fr-FR')} € par mois) peut payer avec un tiers de ses revenus sur ${PRUDENT.annees} ans`, revenu: mois });
  }
  const r = meta.valeur?.revenu?.at(-1), o = meta.valeur?.loyer?.at(-1);
  if (r) l.push({ cle: 'ocde-revenu', nom: 'Retour à la normale face aux revenus', m2: pm2 * 100 / r[1], texte: `en France, les prix sont ${ecartTexte(r[1])} de leur moyenne de long terme comparés aux revenus (OCDE)` });
  if (o) l.push({ cle: 'ocde-loyer', nom: 'Retour à la normale face aux loyers', m2: pm2 * 100 / o[1], texte: `en France, ils sont ${ecartTexte(o[1])} comparés aux loyers (OCDE)` });
  if (l.length < 2) return null;
  l.sort((a, b) => a.m2 - b.m2);
  const [bas, haut] = l.length > 3 ? [l[1].m2, l.at(-2).m2] : [l[0].m2, l.at(-1).m2];
  return { pm2, bas, haut, reperes: l, ecart: pm2 > haut ? 100 * (pm2 / haut - 1) : pm2 < bas ? 100 * (pm2 / bas - 1) : 0 };
}
const ecartTexte = (x) => { const d = Math.round(x - 100); return d === 0 ? 'au niveau' : `${Math.abs(d)} % ${d > 0 ? 'au-dessus' : 'en dessous'}`; };

/** Cherche la limite entre « non » et « oui » d'un critère qui bascule une seule fois. */
function limite(ok, non, oui, pas) {
  if (!ok(oui)) return null;
  if (ok(non)) return non;
  while (Math.abs(oui - non) > pas) { const m = (non + oui) / 2; if (ok(m)) oui = m; else non = m; }
  return oui;
}

/**
 * Acheter pour louer : le projet se paie-t-il seul ? Sinon, à quel prix, quel loyer, quel taux ou quel apport ?
 * « Se payer seul » : loyer encaissé supérieur au crédit, aux charges et aux impôts, dès la première année et en moyenne.
 */
export function rentabilite(o, fin, c, { regles, meta }, bref = false) {
  const pm2 = c && prixMedian(c, o.type, o.surface), prix = o.prix > 0 ? o.prix : pm2 && o.surface > 0 ? Math.round(pm2 * o.surface) : null;
  if (!prix || !(o.surface > 0)) return null;
  const q = { ...o, prix, code: c.code, projet: 'louer' }, base = hypotheses(q, fin, c, meta);
  if (!base.loyer) return null;
  const H = (x = {}) => ({ ...base, ...(o.taxeFonciere == null && x.loyer ? { taxeFonciere: Math.round(x.loyer) } : {}), ...x });
  const jouer = (p, h) => simulerLocation(p, q, h, regles).filter((x) => x.valide), reste = (x) => Math.min(x.tresorerieAn1, x.tresorerieMois);
  const seul = (p, h) => jouer(p, h).some((x) => reste(x) >= 0);
  // L'apport par défaut suit le prix testé : 10 %.
  const hPrix = (p) => H(fin.apport == null ? { apport: Math.round(p * 0.1) } : {});
  const tous = jouer(prix, H()), meilleur = tous.reduce((a, b) => (reste(b) > reste(a) ? b : a), tous[0]);
  if (!meilleur) return null;
  const F = financer(prix, q, H(), regles), r = { prix, pm2: prix / o.surface, median: pm2 ?? null, H: base, F, regimes: tous, meilleur, reste: reste(meilleur), tri: meilleur.tri, brut: 1200 * base.loyer / F.coutTotal, net: meilleur.net, passe: seul(prix, H()) };
  // Le pire raisonnable : loyer 10 % plus bas, prix et loyers immobiles jusqu'à la revente.
  const pire = jouer(prix, H({ loyer: base.loyer * 0.9, haussePrix: 0, hausseLoyer: 0, taxeFonciere: base.taxeFonciere })).reduce((a, b) => (b.gain > a.gain ? b : a));
  r.pireGain = pire.gain; r.pire = pire.tri;
  if (bref) return r;
  r.prixMax = prixMax((p) => seul(p, hPrix(p)), 5e6);
  if (!r.passe) {
    r.loyerMin = limite((l) => seul(prix, H({ loyer: l })), base.loyer, base.loyer * 4, 1);
    r.tauxMax = limite((t) => seul(prix, H({ taux: t })), base.taux, 0, 0.01);
    r.apportMin = limite((a) => seul(prix, H({ apport: a })), base.apport, prix * 1.3, 100);
  } else r.tauxMax = limite((t) => !seul(prix, H({ taux: t })), base.taux, 15, 0.01);
  r.effort = fin.revenus > 0 ? 100 * (F.pret.total + base.credits) / (fin.revenus + base.loyer * 0.7) : null;
  r.feu = r.passe ? 'vert' : r.tri >= PLACEMENT + 1.5 ? 'orange' : 'non';
  return r;
}
/** Ce que rapporte une épargne sans risque : un projet locatif doit faire nettement mieux. */
const PLACEMENT = 2.5;

/** Louer ou acheter le même logement, au mois. */
export function duel(c, o, fin, { regles, meta }) {
  const pm2 = prixMedian(c, o.type, o.surface); if (!pm2 || !(o.surface > 0)) return null;
  const q = { ...o, prix: pm2 * o.surface, code: c.code, projet: 'habiter' }, H = hypotheses(q, fin, c, meta); if (!H.loyer) return null;
  const F = financer(q.prix, q, H, regles), louer = H.loyer / 0.9, acheter = F.pret.total + (H.copro + H.taxeFonciere) / 12;
  return { louer, acheter, ecart: acheter - louer, interets: F.pret.interets, prix: q.prix };
}

/** Au-delà de cette part de logements vides depuis plus de deux ans, trouver un locataire devient incertain. */
const VIDES = 6;
/**
 * Cinq épreuves tirées des règles d'investisseurs qui ont engagé leur propre argent (voir docs/audit.md).
 * `r` vient de `rentabilite`. Aucune ne compte sur une hausse des prix.
 */
export function epreuves(r, c) {
  const p = (x, d = 1) => `${x.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d })} %`, e0 = (x) => `${Math.round(Math.abs(x)).toLocaleString('fr-FR')} €`, sous = r.median ? 100 * (1 - r.pm2 / r.median) : null;
  return [
    { cle: 'rendement', nom: 'Il rapporte plus que le crédit ne coûte', ok: r.net >= r.H.taux, texte: `${p(r.net)} net de charges, pour un crédit à ${p(r.H.taux, 2)}. Si le net passe sous le taux, emprunter vous appauvrit.` },
    { cle: 'marge', nom: 'Le prix laisse une marge de 10 %', ok: sous != null && sous >= 9.95, texte: sous == null ? 'Pas de prix de ville publié : comparez à cinq ventes récentes.' : sous > 0.5 ? `Il est ${p(sous, 0)} sous le prix courant de la ville.` : sous < -0.5 ? `Il est ${p(-sous, 0)} au-dessus du prix courant de la ville.` : 'Il est au prix courant : aucune marge.' },
    { cle: 'tresorerie', nom: 'Le loyer paie tout', ok: r.reste >= 0, texte: r.reste >= 0 ? `Il reste ${e0(r.reste)} par mois après crédit, charges et impôts.` : `Il manque ${e0(r.reste)} par mois.` },
    { cle: 'pire', nom: 'Il résiste au pire', ok: r.pireGain >= 0, texte: `Loyer 10 % plus bas et prix qui ne montent pas en ${r.H.horizon} ans : ${r.pireGain < 0 ? `vous perdez ${e0(r.pireGain)} au total.` : `vous gagnez encore ${e0(r.pireGain)} au total.`}` },
    { cle: 'demande', nom: 'Il y a des locataires', ok: c.vac != null && c.vac <= VIDES, texte: c.vac == null ? 'Vacance non publiée ici : comptez les annonces concurrentes.' : `${p(c.vac)} de logements vides depuis plus de deux ans, pour ${VIDES} % au plus.` },
  ];
}
/** Le prix où les quatre épreuves qui dépendent du prix passent ensemble. */
export function prixDesEpreuves(o, fin, c, ctx) {
  return prixMax((p) => { const r = rentabilite({ ...o, prix: p }, { ...fin, apport: fin.apport ?? Math.round(p * 0.1) }, c, ctx, true); return !!r && epreuves(r, c).every((x) => x.ok || x.cle === 'demande' || (x.cle === 'marge' && r.median == null)); }, 3e6);
}
