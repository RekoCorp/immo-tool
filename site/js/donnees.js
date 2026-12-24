// Accès aux données : fichiers du site (rafraîchis chaque semaine) et services publics interrogés en direct.
import { VILLES, completerVilles } from './projet.js';

const cache = new Map();
function json(chemin) {
  if (!cache.has(chemin)) cache.set(chemin, fetch(chemin).then((r) => { if (r.status === 404) return null; if (!r.ok) throw new Error(`${chemin} : ${r.status}`); return r.json(); }).catch((e) => { cache.delete(chemin); throw e; }));
  return cache.get(chemin);
}
export const D = { meta: null, regles: null, communes: [], parCode: new Map() };

export async function demarrer() {
  const [meta, regles, reperes, c] = await Promise.all([json('data/meta.json'), json('regles.json'), json('reperes.json'), json('data/communes.json')]);
  if (!meta || !c) throw new Error('données absentes');
  D.meta = meta; D.regles = regles; D.reperes = reperes;
  D.communes = c.lignes.map((l) => { const o = {}; c.colonnes.forEach((k, i) => { o[k] = l[i]; }); o.cle = simplifier(o.nom); return o; });
  completerVilles(D.communes, meta);
  D.parCode = new Map(D.communes.map((x) => [x.code, x]));
}
export const marche = () => json('data/marche.json');
export const serieCommune = (code) => json(`data/communes/${code}.json`);
export const serieDepartement = (dep) => json(`data/departements/${dep}.json`);

/** Loyers plafonds légaux du quartier, là où un arrêté les fixe. */
export const encadrement = (c) => c?.enc && !VILLES.has(c.code) ? json(`data/encadrement/${c.code}.json`) : Promise.resolve(null);

export async function ventesAutour(commune, type, avecVoisines) {
  const propres = (await json(`data/ventes/${commune.code}.json`))?.[type] ?? [];
  if (!avecVoisines || commune.lat == null) return propres;
  const l = Math.cos(commune.lat * Math.PI / 180);
  const proches = D.communes.filter((c) => c !== commune && c.lat != null && c[{ app: 'na', mai: 'nm', gar: 'ng' }[type]] > 0 && !VILLES.has(c.code))
    .map((c) => [Math.hypot((c.lat - commune.lat) * 111, (c.lon - commune.lon) * 111 * l), c]).filter((x) => x[0] < 20).sort((a, b) => a[0] - b[0]).slice(0, 8);
  const autres = await Promise.all(proches.map(([, c]) => json(`data/ventes/${c.code}.json`).catch(() => null)));
  return propres.concat(...autres.map((a) => a?.[type] ?? []));
}
export { VILLES };

const simplifier = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').trim();
export function chercherCommune(q) {
  const m = simplifier(q), chiffres = /^\d{2,5}$/.test(q.trim());
  return D.communes.filter((c) => chiffres ? c.cp.startsWith(q.trim()) : c.cle.startsWith(m) || c.cle.includes(` ${m}`))
    .sort((a, b) => (b.cle === m) - (a.cle === m) || b.pop - a.pop).slice(0, 8).map((c) => ({ ...c, label: `${c.nom} (${c.dep})` }));
}

/** Dernières valeurs d'une série de la BCE, lues à l'instant. */
async function bce(jeu, serie, n) {
  const r = await fetch(`https://data-api.ecb.europa.eu/service/data/${jeu}/${serie}?format=csvdata&detail=dataonly&lastNObservations=${n}`, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(r.status);
  const [tete, ...l] = (await r.text()).trim().split(/\r?\n/).map((x) => x.split(',')), d = tete.indexOf('TIME_PERIOD'), v = tete.indexOf('OBS_VALUE');
  if (d < 0 || v < 0) throw new Error('format');
  return l.map((x) => [x[d], +x[v]]);
}
/** Copie de la même série chez DBnomics, si la BCE ne répond pas à ce navigateur. */
async function copie(jeu, serie, n) {
  const s = (await direct(`https://api.db.nomics.world/v22/series/ECB/${jeu}/${serie}?observations=1&metadata=0`)).series.docs[0];
  return s.period.map((p, i) => [p, +s.value[i]]).slice(-n);
}
/** Ajoute à une série les seuls points plus récents et plausibles. */
export function completer(serie, neufs) {
  const ajouts = neufs.filter(([p, v]) => p > serie.at(-1)[0] && v > 0 && v < 15 && Math.abs(v - serie.at(-1)[1]) < 1);
  serie.push(...ajouts); return ajouts.length;
}
let enDirect = null;
const CREDIT = ['MIR', 'M.FR.B.A2C.A.R.A.2250.EUR.P', 3], JOUR = ['YC', 'B.U2.EUR.4F.G_N_C.SV_C_YM.SR_10Y', 10];
export const strategies = () => json('data/strategies.json');

/**
 * Relit les deux taux à l'ouverture, sans attendre la prochaine collecte. Chacun vit sa vie : l'un peut échouer sans l'autre.
 * Le taux du jour n'a pas de repli : sa copie a plusieurs jours de retard sur notre collecte.
 */
export const tauxEnDirect = () => enDirect ??= Promise.allSettled([bce(...CREDIT).catch(() => copie(...CREDIT)), bce(...JOUR)]).then(([credit, jour]) => {
  const lire = (r, serie) => r.status === 'fulfilled' ? completer(serie, r.value.map(([p, v]) => [p, Math.round(v * 100) / 100])) : 0;
  return { lu: credit.status === 'fulfilled', jourLu: jour.status === 'fulfilled', quand: new Date(), ajouts: lire(credit, D.meta.taux) + lire(jour, D.meta.jour) };
});
/** Oublie la dernière relecture : la suivante interrogera de nouveau les sources. */
export const relire = () => { enDirect = null; return tauxEnDirect(); };
/** Une collecte plus récente que celle affichée est-elle en ligne ? */
export const collecteNeuve = async () => (await (await fetch('data/meta.json', { cache: 'reload', signal: AbortSignal.timeout(12000) })).json()).genere > D.meta.genere;

async function direct(url, essais = 2) {
  let r;
  try { r = await fetch(url, { signal: AbortSignal.timeout(12000) }); if (r.status >= 500) throw new Error(r.status); }
  catch (e) { if (essais > 1) { await new Promise((f) => setTimeout(f, 1200)); return direct(url, essais - 1); } throw e; }
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
export async function chercherAdresse(q) {
  const r = await direct(`https://data.geopf.fr/geocodage/search?${new URLSearchParams({ q, limit: 6, autocomplete: 1 })}`);
  return r.features.filter((f) => f.properties.citycode).map((f) => ({
    label: f.properties.label, code: f.properties.citycode, precis: f.properties.type !== 'municipality',
    lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
  }));
}
export async function risques(lat, lon) {
  const r = await direct(`https://www.georisques.gouv.fr/api/v1/resultats_rapport_risque?latlon=${lon.toFixed(5)},${lat.toFixed(5)}`);
  const l = Object.values({ ...r.risquesNaturels, ...r.risquesTechnologiques }).filter((x) => /^Risque (Existant|Concerne)/i.test(x.libelleStatutAdresse ?? ''))
    .map((x) => ({ nom: x.libelle, niveau: (x.libelleStatutAdresse.split(' - ')[1] ?? '').trim() }));
  return { liste: l, url: /^https:\/\/www\.georisques\.gouv\.fr\//.test(r.url) ? r.url : 'https://www.georisques.gouv.fr/' };
}
export async function dpeAutour(lat, lon) {
  const q = new URLSearchParams({ size: 500, geo_distance: `${lon.toFixed(5)},${lat.toFixed(5)},60`, select: 'etiquette_dpe,surface_habitable_logement,date_etablissement_dpe,cout_total_5_usages' });
  const r = await direct(`https://data.ademe.fr/data-fair/api/v1/datasets/dpe03existant/lines?${q}`);
  return r.results.filter((x) => /^[A-G]$/.test(x.etiquette_dpe));
}
