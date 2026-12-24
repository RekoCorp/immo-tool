// Combien un logement devrait coûter, et si une location se paie toute seule. Pur : testé sans navigateur.
import { prixMax } from './finance.js';
import { financer, hypotheses, simulerLocation } from './analyse.js';
import { HORIZON, gagne, prixMedian, seuil } from './local.js';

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
export function rentabilite(o, fin, c, { regles, meta }) {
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

/**
 * Taux de crédit au-dessous duquel l'achat est gagnant, au prix courant moins `remise` %.
 * But « habiter » : mieux que louer au bout de l'horizon. « louer » : le loyer paie tout.
 * « gain » : au moins 1,5 point de mieux qu'une épargne sans risque, revente comprise, quitte à compléter chaque mois.
 * null : même un crédit gratuit ne suffit pas. undefined : pas de prix ou de loyer publié.
 */
export function tauxSeuil(c, usage, remise, { regles, meta }, horizon = HORIZON) {
  const pm2 = prixMedian(c, usage.type, usage.surface);
  if (!pm2) return undefined;
  const prix = pm2 * usage.surface * (1 - remise / 100), o = { ...usage, prix, code: c.code, projet: usage.but === 'habiter' ? 'habiter' : 'louer' }, H = hypotheses(o, {}, c, meta);
  if (!H.loyer) return undefined;
  const ok = usage.but === 'gain' ? (h) => simulerLocation(prix, o, h, regles).some((x) => x.valide && x.tri >= PLACEMENT + 1.5) : (h) => gagne(prix, o, h, regles, horizon);
  const t = limite((x) => ok({ ...H, taux: x }), TAUX_MAX, 0, 0.02);
  return t == null ? null : Math.floor(t * 20) / 20;
}
/** Au-delà, la recherche s'arrête : aucun crédit immobilier courant n'atteint ce taux. */
const TAUX_MAX = 8;
