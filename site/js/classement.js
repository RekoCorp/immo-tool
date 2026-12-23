// Classement des villes. Pur : testé sans navigateur.
import { VILLES } from './donnees.js';

export const col = (c, t) => t === 'gar' ? { pm2: c.pg, n: c.ng, np: c.npg, e1: c.e1g, e5: c.e5g, loyer: null } : t === 'app' ? { pm2: c.pa, n: c.na, np: c.npa, e1: c.e1a, e5: c.e5a, loyer: c.la } : { pm2: c.pm, n: c.nm, np: c.npm, e1: c.e1m, e5: c.e5m, loyer: c.lm };

/** Rendement brut indicatif : loyer hors charges (−10 %) rapporté au prix majoré de 8 % de frais. */
export const rendement = (c, t) => { const x = col(c, t); return x.pm2 && x.loyer ? 100 * x.loyer * 0.9 * 12 / (x.pm2 * 1.08) : null; };

/** Les villes les plus chères. Paris, Lyon et Marseille comptent pour une seule ville. */
export function plusCheres(communes, type, popMin = 10000, combien = 20) {
  const arrondissement = (c) => /^(751\d\d|6938\d|132\d\d)$/.test(c.code) && c.nom.includes('Arrondissement');
  return communes.filter((c) => !arrondissement(c) && c.pop >= popMin && col(c, type).pm2 && col(c, type).n >= 30)
    .map((c) => ({ c, ...col(c, type) })).sort((a, b) => b.pm2 - a.pm2).slice(0, combien);
}

export function classer(communes, f) {
  const l = communes.filter((c) => { const x = col(c, f.type); return x.pm2 && x.n >= 15 && c.pop >= (f.popMin ?? 0) && !VILLES.has(c.code) && (!f.dep || c.dep === f.dep) && (!f.budget || x.pm2 * f.surface * 1.08 <= f.budget); })
    .map((c) => ({ c, ...col(c, f.type), r: rendement(c, f.type) }));
  const rang = (g, inverse) => { const v = l.map(g).filter((x) => x != null).sort((a, b) => a - b); return (x) => { const y = g(x); if (y == null || v.length < 2) return 0.5; let i = 0; while (i < v.length && v[i] < y) i++; const q = i / (v.length - 1); return Math.min(1, inverse ? 1 - q : q); }; };
  const crit = f.projet === 'louer'
    ? [[rang((x) => x.r), 45], [rang((x) => x.c.vac, true), 25], [rang((x) => x.n / Math.max(1, x.c.pop)), 15], [rang((x) => x.e1), 15]]
    : [[rang((x) => x.pm2, true), 40], [rang((x) => x.n / Math.max(1, x.c.pop)), 20], [rang((x) => x.c.tf, true), 20], [rang((x) => x.e1), 20]];
  for (const x of l) x.note = Math.round(crit.reduce((s, [g, p]) => s + g(x) * p, 0));
  return l.sort((a, b) => b.note - a.note);
}
