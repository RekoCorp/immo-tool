// Où et à quelle fréquence se font les bonnes affaires ? Et lecture d'une annonce collée. Pur : testé sans navigateur.

/** Part des ventes conclues à ce prix ou moins, en %. `q` : quantiles réguliers, sans les extrêmes. */
export function partSous(q, seuil) {
  if (!q?.length) return null;
  const pas = 100 / (q.length + 1);
  if (seuil < q[0]) return seuil < q[0] * 0.7 ? 0 : pas * Math.max(0, (seuil / q[0] - 0.7) / 0.3);
  for (let i = 1; i < q.length; i++) if (seuil < q[i]) return pas * (i + (seuil - q[i - 1]) / (q[i] - q[i - 1] || 1));
  return 100 - pas / 2;
}
export const mediane = (q) => q[(q.length - 1) / 2];

/** Fréquence des ventes au prix visé, par secteur et par taille, du plus fréquent au plus rare. */
export function frequences(ch, m2) {
  if (!ch) return null;
  const part = partSous(ch.q, m2);
  return { part, parAn: ch.n / 2 * part / 100, mediane: mediane(ch.q),
    secteurs: ch.secteurs.map(([nom, lat, lon, n, q]) => ({ nom, lat, lon, n, part: partSous(q, m2), mediane: mediane(q) })).sort((a, b) => b.part - a.part),
    tailles: ch.tailles.map(([de, a, n, q]) => ({ de, a, n, part: partSous(q, m2), mediane: mediane(q) })) };
}
export const surX = (part) => part >= 50 ? 'plus d’une vente sur deux' : part < 1 ? 'moins d’une vente sur cent' : `environ une vente sur ${Math.round(100 / part)}`;

const brut = (t) => t.replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[’]/g, "'");
const nombre = (t) => { const x = parseFloat(t.replace(/\s/g, '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
const N = '(\\d{1,3}(?:[ .]\\d{3})+|\\d+)(?:,\\d{1,2})?';
const entier = (t) => nombre(t.replace(/[ .]/g, ''));

/** Extrait d'un texte d'annonce ce qui sert à l'analyse. Ce qui n'est pas trouvé reste absent : rien n'est deviné. */
export function lireAnnonce(texte, location = false) {
  const t = brut(texte), r = {};
  const apres = (motif) => { const m = t.match(new RegExp(`${motif}[^\\d€\\n]{0,40}${N}\\s*(?:€|euros?)`, 'i')); return m ? entier(m[1]) : null; };
  const montants = [...t.matchAll(new RegExp(`${N}\\s*(?:€|euros?)(?!\\s*(?:/|par|le|du|au)\\s*m)`, 'gi'))].map((m) => ({ v: entier(m[1]), avant: t.slice(Math.max(0, m.index - 32), m.index).toLowerCase(), apres: t.slice(m.index + m[0].length, m.index + m[0].length + 14).toLowerCase() }));
  const annexe = /charge|taxe|honoraire|garantie|syndic|copropri|frais|travaux|énerg|energ|mensualit|hors honoraires/;
  if (location) {
    const l = montants.find((x) => x.v >= 150 && x.v <= 9000 && /loyer/.test(x.avant) && !/garantie|honoraire/.test(x.avant)) ?? montants.find((x) => x.v >= 150 && x.v <= 9000 && !annexe.test(x.avant));
    r.charges = apres('(?:dont|provisions?(?: sur| pour)?(?: les)?|\\+)?\\s*charges(?! comprises)(?: locatives| mensuelles)?') ?? (() => { const m = t.match(new RegExp(`(?:dont|\\+)\\s*${N}\\s*€[^\\n]{0,12}charges`, 'i')); return m ? entier(m[1]) : null; })();
    if (l) { const cc = /cc|charges comprises|\/mois cc/.test(l.apres) || /charges comprises|\bcc\b/i.test(t.slice(t.indexOf(String(l.v)), t.indexOf(String(l.v)) + 60)); r.loyer = cc && r.charges ? l.v - r.charges : l.v; if (cc && !r.charges) r.cc = true; }
    r.depot = apres('d[ée]p[ôo]t de garantie'); r.honoraires = apres('honoraires[^\\n\\d€]{0,30}');
    if (/non[ -]meubl/i.test(t) || /\bvide\b/i.test(t)) r.bail = 'vide'; else if (/meubl[ée]/i.test(t)) r.bail = 'meuble';
  } else {
    const c = montants.filter((x) => x.v >= 5000 && x.v <= 2e7 && !annexe.test(x.avant));
    const p = c.find((x) => /prix/.test(x.avant)) ?? c[0]; if (p) r.prix = p.v;
    const copro = t.match(new RegExp(`charges[^\\d€\\n]{0,45}${N}\\s*€\\s*(?:/|par)?\\s*(an|mois|trimestre)?`, 'i'));
    if (copro) r.copro = entier(copro[1]) * ({ mois: 12, trimestre: 4 }[copro[2]?.toLowerCase()] ?? (/mensuel/i.test(copro[0]) ? 12 : 1));
    r.taxeFonciere = apres('taxe fonci[èe]re');
  }
  for (const m of t.matchAll(/(\d{1,4}(?:[.,]\d{1,2})?)\s*m(?:²|2|ètres carrés)/gi)) {
    const avant = t.slice(Math.max(0, m.index - 28), m.index).toLowerCase(), v = nombre(m[1]);
    if (/€\s*\/?\s*$|\/\s*$/.test(avant)) continue;
    if (/terrain|parcelle|jardin/.test(avant)) { r.terrain ??= v; continue; }
    if (/balcon|terrasse|cave|garage|cuisine|séjour|sejour|salon|chambre|loggia|parking|box/.test(avant)) continue;
    if (r.surface == null && v >= 8 && v <= 900) r.surface = v;
  }
  const p = t.match(/(\d{1,2})\s*pi[èe]ces?/i) ?? t.match(/\b[TF]\s?([1-9])\b/); if (p) r.pieces = +p[1]; else if (/\bstudio\b/i.test(t)) r.pieces = 1;
  const d = t.match(/(?:DPE|classe [ée]nergie|classe [ée]nerg[ée]tique|[ée]tiquette [ée]nergie|performance [ée]nerg[ée]tique)[^A-Za-z0-9]{0,6}(?:classe\s*|class[ée]e?\s*)?:?\s*([A-G])(?![A-Za-zÀ-ÿ'])/i); if (d) r.dpe = d[1].toUpperCase();
  if (/\b(garage|box|parking|stationnement)\b/i.test(t.slice(0, 90)) && !/appartement|maison|studio|villa|pi[èe]ces/i.test(t.slice(0, 90))) r.type = 'gar';
  else { const a = t.search(/appartement|studio|duplex|\b[TF]\s?[1-9]\b/i), m = t.search(/\bmaison|villa|pavillon/i); if (a >= 0 || m >= 0) r.type = m >= 0 && (a < 0 || m < a) ? 'mai' : 'app'; }
  const an = t.match(/(?:construi[a-z]*|construction|b[âa]ti|immeuble)[^\d\n]{0,25}((?:18|19|20)\d\d)\b/i); if (an) r.annee = +an[1];
  const rue = t.match(/\b(\d{1,4}(?:\s?(?:bis|ter))?,?\s+)?(rue|avenue|boulevard|place|quai|cours|impasse|allée|allee|chemin)\s+(?:de la |de l'|du |des |de |d')?[A-ZÀ-Ý][^\n,.;:()0-9]{2,40}/);
  const cp = t.match(/\b((?:0[1-9]|[1-8]\d|9[0-8])\d{3})\b(?!\s*€)(?:\s+([A-ZÀ-Ý][A-Za-zÀ-ÿ'-]+(?:[ -][A-ZÀ-Ý][A-Za-zÀ-ÿ'-]+){0,3}))?/), inv = t.match(/([A-ZÀ-Ý][A-Za-zÀ-ÿ'-]+(?:[ -][A-ZÀ-Ý]?[A-Za-zÀ-ÿ'-]+){0,3})\s*\(?((?:0[1-9]|[1-8]\d|9[0-8])\d{3})\)?/);
  if (cp && +cp[1] !== r.prix) { r.cp = cp[1]; r.ville = cp[2] ?? inv?.[1] ?? null; }
  if (rue) r.rue = rue[0].trim();
  for (const k of Object.keys(r)) if (r[k] == null) delete r[k];
  return r;
}

/** Liens de recherche déjà réglés. Ils s'ouvrent sur le site d'annonces : l'outil n'en copie rien. */
export function recherches(c, { type, prix, surface, louer }) {
  const slug = c.nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), max = louer ? Math.ceil(prix / 10) * 10 : Math.ceil(prix / 1000) * 1000, min = Math.max(9, Math.round(surface * 0.85)), ville = { 75056: '75000', 69123: '69000', 13055: '13000' }[c.code];
  const l = [];
  const b = new URLSearchParams({ 'prix-max': max, ...(type === 'gar' ? {} : { 'surface-min': min }), tri: 'publication-desc' });
  l.push(["Bien'ici", `https://www.bienici.com/recherche/${louer ? 'location' : 'achat'}/${slug}-${ville ?? c.cp}/${{ app: 'appartement', mai: 'maisonvilla', gar: 'parking' }[type]}?${b}`]);
  const q = new URLSearchParams({ category: louer ? 10 : 9, real_estate_type: { app: 2, mai: 1, gar: 4 }[type], price: `min-${max}`, ...(type === 'gar' ? {} : { square: `${min}-max` }), sort: 'time', order: 'desc' });
  l.push(['leboncoin', `https://www.leboncoin.fr/recherche?${q}&locations=${encodeURIComponent(`${c.nom}${ville ? '' : `_${c.cp}`}__${c.lat}_${c.lon}_5000`)}`]);
  return l;
}
