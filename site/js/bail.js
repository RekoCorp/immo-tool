// Analyse d'une offre de location pour se loger soi-même. Pur : testé sans navigateur.
import { loyerM2 } from './analyse.js';
import { seuil } from './local.js';

function dedans(x, y, anneau) {
  let r = false;
  for (let i = 0, j = anneau.length - 1; i < anneau.length; j = i++) {
    const [a, b] = anneau[i], [c, d] = anneau[j];
    if (b > y !== d > y && x < (c - a) * (y - b) / (d - b) + a) r = !r;
  }
  return r;
}

/** Loyer plafond légal au m². Sans année de construction, on retient le plus élevé : un dépassement est alors certain. */
export function plafondLegal(enc, l) {
  if (!enc || !(l.surface > 0) || !(l.pieces > 0)) return null;
  const trouve = l.lat != null ? enc.zones.find((z) => z.p.some((a) => dedans(l.lon, l.lat, a))) : null;
  const zones = trouve ? [trouve] : enc.zones, p = String(Math.min(4, l.pieces)), v = [];
  for (const z of zones) {
    const g = Object.entries(enc.grilles[z.g]).map(([k, x]) => { const [pi, debut, m, t] = k.split('|'); return { pi, debut: +debut, m, t, med: x[0], maj: x[1] }; })
      .filter((x) => x.pi === p && x.m === (l.meuble ? '1' : '0') && (!x.t || x.t === l.type));
    const debut = l.annee > 0 ? Math.max(...g.filter((x) => x.debut <= l.annee).map((x) => x.debut)) : null;
    v.push(...g.filter((x) => debut == null || x.debut === debut));
  }
  if (!v.length) return null;
  const m = v.reduce((a, b) => b.maj > a.maj ? b : a);
  return { m2: m.maj, reference: m.med, loyer: m.maj * l.surface, exact: !!trouve && l.annee > 0, zone: trouve?.nom ?? null, fin: (trouve ?? enc.zones[0]).fin };
}

const REFERENCES = { mai: 92, petit: 37, grand: 72, tous: 52 };   // surfaces types de la carte des loyers

export function analyserBail(l, c, enc, fin, { regles, meta }) {
  const R = regles.location, charges = l.charges ?? 0, cc = l.loyer + charges, r = { cc, alertes: [] };
  const alerte = (niveau, titre, texte, lien) => r.alertes.push({ niveau, titre, texte, lien });
  const e0 = (x) => `${Math.round(x).toLocaleString('fr-FR')} €`;
  const m2 = loyerM2(c, l.type, l.pieces, l.surface);
  if (m2) {
    r.marche = m2 * l.surface * (l.meuble ? 1.1 : 1); r.ecart = 100 * (cc / r.marche - 1);
    const ref = l.type === 'mai' ? REFERENCES.mai : l.pieces > 0 ? (l.pieces <= 2 ? REFERENCES.petit : REFERENCES.grand) : REFERENCES.tous;
    const [petit, grand] = l.type !== 'mai' && c.lp && c.lg ? [18, 110] : [ref * 0.65, ref * 1.5];   // entre 18 et 110 m², le loyer suit déjà la surface
    r.atypique = l.surface < petit ? 'petit' : l.surface > grand ? 'grand' : null;
  }
  r.plafond = plafondLegal(enc, l);
  if (r.plafond && l.loyer > r.plafond.loyer * 1.001) alerte('bloquant', `Loyer au-dessus du plafond légal de ${e0(l.loyer - r.plafond.loyer)} par mois`, `Maximum : ${e0(r.plafond.loyer)} hors charges. Un « complément de loyer » n'est possible que pour un atout rare, et doit être écrit dans le bail. Vous pouvez demander la baisse, au plus tard un an après.`, ['https://www.service-public.gouv.fr/particuliers/vosdroits/F1314', 'Vos droits']);
  const dep = l.meuble ? 2 : 1;
  r.depotMax = dep * l.loyer;
  if (l.depot > r.depotMax + 1) alerte('bloquant', 'Dépôt de garantie trop élevé', `Maximum légal : ${dep} mois de loyer hors charges, soit ${e0(r.depotMax)}. Zéro pour un bail mobilité.`);
  const h = c?.zone === 'A bis' ? R.honoraires.tresTendue : c?.tendue ? R.honoraires.tendue : R.honoraires.autre;
  r.honorairesMax = (h + R.honoraires.etatLieux) * l.surface;
  if (l.honoraires > r.honorairesMax + 1) alerte('bloquant', "Honoraires d'agence trop élevés", `Maximum : ${e0(r.honorairesMax)} pour ${l.surface} m², état des lieux compris. Vous ne payez jamais plus que la moitié de la facture.`, ['https://www.service-public.gouv.fr/particuliers/vosdroits/F375', 'Le barème']);
  r.entree = cc + (l.depot ?? r.depotMax) + (l.honoraires ?? 0);
  r.annuel = 12 * cc;
  if (fin.revenus > 0) {
    r.effort = 100 * (cc + (fin.credits ?? 0)) / fin.revenus; r.reste = fin.revenus - cc - (fin.credits ?? 0);
    if (r.effort > 35) alerte('attention', `${Math.round(r.effort)} % de vos revenus`, `Beaucoup de bailleurs demandent des revenus de trois fois le loyer. Il vous resterait ${e0(r.reste)} par mois. Une garantie gratuite comme Visale peut débloquer le dossier.`, ['https://www.visale.fr/', 'Tester Visale']);
  }
  const g = regles.dpe.interdictions, an = new Date(meta.genere).getFullYear();
  if (l.dpe === 'G') alerte('bloquant', 'DPE G : location interdite', `Depuis ${g.G}, un logement classé G ne peut plus être proposé à un nouveau locataire. ${regles.dpe.note}`);
  else if (l.dpe === 'F' || l.dpe === 'E') alerte('attention', `DPE ${l.dpe} : factures élevées`, `Demandez les factures d'énergie de l'an dernier.${l.dpe === 'F' ? ` Le loyer ne peut pas dépasser celui du locataire précédent, ni augmenter. Location interdite à partir de ${g.F}.` : ` Location interdite à partir de ${g.E}.`}`);
  else if (!l.dpe) alerte('attention', 'DPE absent', "Il est obligatoire dans l'annonce. Demandez-le avant de vous déplacer.");
  if (r.ecart < -20) alerte('bloquant', 'Loyer anormalement bas : possible arnaque', "Ne payez rien et n'envoyez aucun papier avant d'avoir visité et vu le bail. Un propriétaire « à l'étranger » qui réclame un virement est un escroc.");
  if (l.surface < 9) alerte('bloquant', 'Moins de 9 m²', "La surface est trop petite pour un logement décent, sauf volume d'au moins 20 m³.");
  if (l.charges == null) alerte('attention', 'Charges non précisées', "Demandez leur montant, ce qu'elles couvrent, et si elles sont une provision ou un forfait.");
  r.preavis = l.meuble || c?.tendue ? 1 : 3;
  const irl = meta.irl;
  if (irl?.length > 4) r.revision = 100 * (irl.at(-1)[1] / irl.at(-5)[1] - 1);
  if (c && l.loyer > 0) r.achat = seuil(c, { type: l.type, surface: l.surface, pieces: l.pieces, but: 'habiter', loyer: l.loyer }, fin, { regles, meta });
  const ordre = { bloquant: 0, attention: 1, bon: 2 };
  r.alertes.sort((a, b) => ordre[a.niveau] - ordre[b.niveau]); r.bloquants = r.alertes.filter((x) => x.niveau === 'bloquant').length;
  r.verdict = r.plafond && l.loyer > r.plafond.loyer * 1.001 ? { titre: 'Loyer au-dessus de la loi', texte: `Il devrait être d'au plus ${e0(r.plafond.loyer)} hors charges.`, feu: 'orange' }
    : r.ecart == null ? { titre: 'Pas de loyer de référence ici', texte: 'Comparez avec cinq annonces du même quartier.', feu: 'neutre' }
      : r.ecart < -20 ? { titre: 'Trop beau pour être vrai ?', texte: `${e0(r.marche - cc)} sous le loyer habituel. Vérifiez avant tout paiement.`, feu: 'orange' }
        : r.ecart > 10 ? { titre: `Cher d'environ ${e0(cc - r.marche)} par mois`, texte: `Un bien comparable se loue autour de ${e0(r.marche)}, charges comprises.`, feu: 'orange' }
          : { titre: r.ecart < -5 ? 'Bon loyer' : 'Loyer dans le marché', texte: `Un bien comparable se loue autour de ${e0(r.marche)}, charges comprises.`, feu: 'vert' };
  return r;
}
