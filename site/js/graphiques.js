import { h, s, eur, nb, periode } from './ui.js';

const PASSES = [1, 2, 2.5, 5, 10];
function echelle(min, max, n = 4) {
  const brut = (max - min || 1) / n, p = 10 ** Math.floor(Math.log10(brut)), pas = PASSES.find((x) => x * p >= brut) * p, a = Math.floor(min / pas) * pas, l = [];
  for (let v = a; v < max + pas * 0.999; v += pas) l.push(+v.toFixed(6));
  return l;
}
const rendre = new WeakMap();
const observateur = new ResizeObserver((es) => es.forEach((e) => { const f = rendre.get(e.target), l = Math.round(e.contentRect.width); if (f && l && l !== f.l) { f.l = l; f(l); } }));

/** Courbes : series = [{ nom, classe: 'bleu'|'orange', points: [[période, valeur, effectif?]] }] */
export function courbe(series, { format = nb, titre, hauteur = 240, zero = false }) {
  const xs = [...new Set(series.flatMap((x) => x.points.map((p) => p[0])))].sort();
  const boite = h('div', { class: 'graphe' });
  if (xs.length < 2) return h('p', { class: 'doux' }, 'Pas assez de ventes pour tracer une évolution fiable.');
  const vals = series.flatMap((x) => x.points.map((p) => p[1])), rang = new Map(xs.map((x, i) => [x, i]));
  const marge = (Math.max(...vals) - Math.min(...vals)) * 0.08;
  const ys = echelle(zero ? 0 : Math.min(...vals) - marge, Math.max(...vals) + marge), y0 = ys[0], y1 = ys[ys.length - 1];
  const f = (L) => {
    const g = 56, d = 12, haut = 12, bas = 26, X = (i) => g + (L - g - d) * i / (xs.length - 1), Y = (v) => haut + (hauteur - haut - bas) * (1 - (v - y0) / (y1 - y0));
    const nT = Math.max(2, Math.min(xs.length, Math.floor((L - g) / 135)));
    const graduations = [...new Set(Array.from({ length: nT }, (_, k) => Math.round(k * (xs.length - 1) / (nT - 1))))];
    const trait = s('line', { y1: haut, y2: hauteur - bas, stroke: 'var(--encre2)', visibility: 'hidden' });
    const points = series.map((x) => s('circle', { r: 4.5, fill: `var(--${x.classe})`, stroke: 'var(--surface)', 'stroke-width': 2, visibility: 'hidden' }));
    const svg = s('svg', { height: hauteur, viewBox: `0 0 ${L} ${hauteur}`, role: 'img', 'aria-label': titre },
      ys.map((v) => [s('line', { x1: g, x2: L - d, y1: Y(v), y2: Y(v), stroke: 'var(--filet)' }), s('text', { x: g - 8, y: Y(v) + 4, 'text-anchor': 'end' }, format(v))]),
      graduations.map((i, k) => s('text', { x: X(i), y: hauteur - 6, 'text-anchor': k === 0 ? 'start' : k === graduations.length - 1 ? 'end' : 'middle' }, periode(xs[i]))),
      series.map((x) => s('path', { d: x.points.map((p, i) => `${i ? 'L' : 'M'}${X(rang.get(p[0])).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join(''), fill: 'none', stroke: `var(--${x.classe})`, 'stroke-width': 2, 'stroke-linejoin': 'round' })),
      trait, points);
    const bulle = h('div', { class: 'bulle', hidden: true });
    const montrer = (e) => {
      const b = svg.getBoundingClientRect(), i = Math.max(0, Math.min(xs.length - 1, Math.round((e.clientX - b.left - g) / (L - g - d) * (xs.length - 1))));
      trait.setAttribute('x1', X(i)); trait.setAttribute('x2', X(i)); trait.setAttribute('visibility', 'visible');
      const l = series.map((x, k) => { const p = x.points.find((q) => q[0] === xs[i]); points[k].setAttribute('visibility', p ? 'visible' : 'hidden'); if (p) { points[k].setAttribute('cx', X(i)); points[k].setAttribute('cy', Y(p[1])); } return p && h('div', {}, `${x.nom} : ${format(p[1])}${p[2] ? `, ${nb(p[2])} ventes` : ''}`); });
      bulle.replaceChildren(h('strong', {}, periode(xs[i])), ...l.filter(Boolean)); bulle.hidden = false;
      bulle.style.left = `${Math.max(0, Math.min(L - bulle.offsetWidth, X(i) - bulle.offsetWidth / 2))}px`;
    };
    svg.addEventListener('pointermove', montrer); svg.addEventListener('pointerdown', montrer);
    svg.addEventListener('pointerleave', () => { bulle.hidden = true; trait.setAttribute('visibility', 'hidden'); points.forEach((p) => p.setAttribute('visibility', 'hidden')); });
    boite.replaceChildren(svg, bulle);
  };
  rendre.set(boite, f); observateur.observe(boite);
  return h('div', {}, series.length > 1 && legende(series), boite, h('details', {}, h('summary', {}, 'Voir les chiffres'), h('div', { class: 'table' }, h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, 'Période'), series.map((x) => h('th', { class: 'n' }, x.nom)))),
    h('tbody', {}, [...xs].reverse().slice(0, 60).map((x) => h('tr', {}, h('td', {}, periode(x)), series.map((se) => { const p = se.points.find((q) => q[0] === x); return h('td', { class: 'n' }, p ? format(p[1]) : '–'); }))))))));
}
const legende = (l, carre) => h('p', { class: 'legende' }, l.map((x) => h('span', {}, h('i', { class: `fond-${x.classe}${carre ? ' carre' : ''}` }), x.nom)));

/** Ce que l'on paie chaque année : intérêts et capital. */
export function barresPret(ans) {
  const boite = h('div', { class: 'graphe' }), hauteur = 220, max = Math.max(...ans.map((a) => a.interets + a.capital)), ys = echelle(0, max), top = ys[ys.length - 1];
  const f = (L) => {
    const g = 56, bas = 24, H = hauteur - bas - 8, w = (L - g) / ans.length, Y = (v) => 8 + H * (1 - v / top), bulle = h('div', { class: 'bulle', hidden: true });
    const svg = s('svg', { height: hauteur, viewBox: `0 0 ${L} ${hauteur}`, role: 'img', 'aria-label': 'Part des intérêts et du capital dans les mensualités, année par année' },
      ys.map((v) => [s('line', { x1: g, x2: L, y1: Y(v), y2: Y(v), stroke: 'var(--filet)' }), s('text', { x: g - 8, y: Y(v) + 4, 'text-anchor': 'end' }, nb(v))]),
      ans.map((a, i) => { const x = g + i * w + 1, l = Math.min(24, Math.max(2, w - 3)); const hi = H * a.interets / top, hc = H * a.capital / top; return [
        s('rect', { x, width: l, y: Y(a.capital), height: hc, fill: 'var(--bleu)' }), hi > 3 && s('rect', { x, width: l, y: Y(a.capital) - hi, height: hi - 2, rx: 2, fill: 'var(--orange)' }),
        (i === 0 || (i + 1) % 5 === 0) && s('text', { x: x + l / 2, y: hauteur - 6, 'text-anchor': 'middle' }, i ? i + 1 : 'an 1')]; }));
    const montrer = (e) => { const i = Math.max(0, Math.min(ans.length - 1, Math.floor((e.clientX - svg.getBoundingClientRect().left - g) / w))), a = ans[i]; bulle.replaceChildren(h('strong', {}, `Année ${i + 1}`), h('div', {}, `Intérêts : ${eur(a.interets)}`), h('div', {}, `Capital : ${eur(a.capital)}`), h('div', {}, `Reste dû : ${eur(a.reste)}`)); bulle.hidden = false; bulle.style.left = `${Math.max(0, Math.min(L - bulle.offsetWidth, g + i * w - bulle.offsetWidth / 2))}px`; };
    svg.addEventListener('pointermove', montrer); svg.addEventListener('pointerdown', montrer); svg.addEventListener('pointerleave', () => { bulle.hidden = true; });
    boite.replaceChildren(svg, bulle);
  };
  rendre.set(boite, f); observateur.observe(boite);
  return h('div', {}, legende([{ nom: 'Intérêts, perdus', classe: 'orange' }, { nom: 'Capital, qui devient à vous', classe: 'bleu' }], true), boite);
}

/**
 * La réglette : chaque trait est une vente réelle ramenée à la surface du bien,
 * la bande contient la moitié centrale du marché, le curseur jaune est le prix demandé.
 */
export function reglette({ estimation: e, surface, prix, travaux, plafond }) {
  const boite = h('div', { class: 'graphe' }), v = (x) => x * surface;
  const total = prix + travaux, ventes = e.retenues.map((r) => [v(r.pm2), r.p]).sort((a, b) => a[0] - b[0]);
  const a = Math.min(v(e.bas) * 0.72, total * 0.94, plafond ? plafond * 0.96 : Infinity), b = Math.max(v(e.haut) * 1.25, total * 1.06), pmax = Math.max(...ventes.map((x) => x[1]));
  const f = (L) => {
    const H = 168, y = 84, m = 4, X = (p) => m + (L - 2 * m) * (p - a) / (b - a), dans = ventes.filter((x) => x[0] > a && x[0] < b);
    const ancre = (x, l = 70) => x < l ? 'start' : x > L - l ? 'end' : 'middle', bord = (x, l = 70) => x < l ? Math.max(0, x - 8) : x > L - l ? Math.min(L, x + 8) : x;
    const xt = X(total), xm = X(v(e.mediane)), gr = echelle(a, b, L < 500 ? 3 : 6).filter((g) => g > a && g < b);
    boite.replaceChildren(s('svg', { class: 'regle', viewBox: `0 0 ${L} ${H}`, height: H, role: 'img', 'aria-label': `Coût du bien ${eur(total)}. Moitié centrale du marché : de ${eur(rond5(v(e.bas)))} à ${eur(rond5(v(e.haut)))}, milieu ${eur(rond5(v(e.mediane)))}.` },
      s('rect', { x: X(v(e.bas)), width: X(v(e.haut)) - X(v(e.bas)), y: y - 28, height: 28, fill: 'var(--r1)' }),
      dans.map((x) => s('line', { x1: X(x[0]), x2: X(x[0]), y1: y, y2: y - 6 - 18 * x[1] / pmax, stroke: 'var(--bleu)', 'stroke-width': 1.5, opacity: 0.25 + 0.6 * x[1] / pmax })),
      s('line', { x1: 0, x2: L, y1: y, y2: y, stroke: 'var(--encre)', 'stroke-width': 2 }),
      gr.map((g) => [s('line', { x1: X(g), x2: X(g), y1: y, y2: y + 7, stroke: 'var(--encre)', 'stroke-width': 1.5 }), s('text', { x: X(g), y: y + 21, 'text-anchor': ancre(X(g), 30) }, `${nb(g / 1000)} k€`)]),
      s('line', { x1: xm, x2: xm, y1: y, y2: y - 38, stroke: 'var(--encre)', 'stroke-width': 2 }),
      s('text', { x: bord(xm), y: y - 44, 'text-anchor': ancre(xm), class: 'fort' }, `Marché ${eur(rond5(v(e.mediane)))}`),
      s('path', { d: `M${xt} ${y + 1}l9 15h-18z`, fill: 'var(--jaune)', stroke: 'var(--encre)', 'stroke-width': 1.5, 'stroke-linejoin': 'round', transform: 'translate(0 26)' }),
      s('line', { x1: xt, x2: xt, y1: y - 30, y2: y + 27, stroke: 'var(--jaune)', 'stroke-width': 3 }),
      s('text', { x: bord(xt, 90), y: y + 60, 'text-anchor': ancre(xt, 90), class: 'fort' }, `${travaux ? 'Prix et travaux' : 'Prix demandé'} ${eur(total)}`)));
  };
  rendre.set(boite, f); observateur.observe(boite);
  return h('div', {}, boite, h('p', { class: 'doux' }, 'Chaque trait bleu est une vente réelle ramenée à votre surface. La bande claire contient la moitié centrale du marché.'));
}
const rond5 = (x) => Math.round(x / 500) * 500;

/** Carte de France en points, colorée par classe de valeur. */
export function carte(communes, valeur, choisir) {
  const c = h('canvas', { class: 'carte', role: 'img', 'aria-label': 'Carte de France des prix au m² par commune' });
  const metro = communes.filter((x) => x.lat != null && !x.dep.startsWith('97') && valeur(x) != null);
  const tri = metro.map(valeur).sort((a, b) => a - b), bornes = [0.2, 0.4, 0.6, 0.8].map((q) => tri[Math.floor(q * tri.length)]);
  const k = Math.cos(46.5 * Math.PI / 180);
  let P;
  const dessiner = (L) => {
    const r = devicePixelRatio || 1; c.width = c.height = L * r;
    const css = getComputedStyle(c), couleurs = [1, 2, 3, 4, 5].map((i) => css.getPropertyValue(`--r${i}`)), g = c.getContext('2d'), e = L / 10.2;
    P = (x) => [L / 2 + (x.lon - 2.4) * k * e, L / 2 - (x.lat - 46.25) * e];
    g.scale(r, r);
    const t = metro.length > 5000 ? Math.max(1.4, L / 260) : 5;
    for (const x of metro) { const [px, py] = P(x), v = valeur(x); let i = 0; while (i < 4 && v >= bornes[i]) i++; g.fillStyle = couleurs[i]; g.fillRect(px - t / 2, py - t / 2, t, t); }
  };
  rendre.set(c, dessiner); observateur.observe(c);
  c.addEventListener('click', (e) => { const b = c.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; let m = null, dm = 400; for (const o of metro) { const [px, py] = P(o), d = (px - x) ** 2 + (py - y) ** 2 - Math.min(60, o.pop / 4000); if (d < dm) { dm = d; m = o; } } if (m) choisir(m); });
  const etiquettes = [`moins de ${nb(bornes[0])} €`, ...[0, 1, 2].map((i) => `${nb(bornes[i])} à ${nb(bornes[i + 1])} €`), `plus de ${nb(bornes[3])} €`];
  return h('div', {}, c, metro.length > 4 && h('p', { class: 'legende' }, etiquettes.map((t, i) => h('span', {}, h('i', { class: `carre r${i + 1}` }), t))));
}

/** Réglette du score national : trois zones graduées et le curseur du jour. */
export function jauge(score, n) {
  const boite = h('div', { class: 'graphe' });
  const f = (L) => {
    const y = 34, m = 8, X = (v) => m + (L - 2 * m) * v / 100, zones = [[0, 45, 'Patience', 'r1'], [45, 65, 'Approche', 'r2'], [65, 100, 'Fenêtre ouverte', 'r3']];
    boite.replaceChildren(s('svg', { class: 'regle', viewBox: `0 0 ${L} 92`, height: 92, role: 'img', 'aria-label': `Score national : ${score} sur 100, ${n.nom}` },
      zones.map(([a, b, t, c]) => [s('rect', { x: X(a), width: X(b) - X(a) - 2, y: y - 22, height: 22, fill: `var(--${c})` }), s('text', { x: X((a + b) / 2), y: y + 48, 'text-anchor': 'middle' }, t)]),
      s('line', { x1: X(0), x2: X(100), y1: y, y2: y, stroke: 'var(--encre)', 'stroke-width': 2 }),
      Array.from({ length: 11 }, (_, i) => s('line', { x1: X(i * 10), x2: X(i * 10), y1: y, y2: y + (i % 5 ? 5 : 9), stroke: 'var(--encre)', 'stroke-width': 1.5 })),
      s('line', { x1: X(score), x2: X(score), y1: y - 28, y2: y + 6, stroke: 'var(--jaune)', 'stroke-width': 3 }), s('path', { d: `M${X(score)} ${y + 3}l9 15h-18z`, fill: 'var(--jaune)', stroke: 'var(--encre)', 'stroke-width': 1.5, 'stroke-linejoin': 'round' })));
  };
  rendre.set(boite, f); observateur.observe(boite);
  return boite;
}

/** Baromètre d'une ville : quatre zones, le curseur du jour et un repère creux pour il y a un an. */
export function barometreVille(b, titre) {
  const boite = h('div', { class: 'graphe' });
  const f = (L) => {
    const y = 30, m = 9, X = (v) => m + (L - 2 * m) * v / 100, zones = [['Attendre', 'r1'], ['Bonne affaire', 'r2'], ['Négocier', 'r3'], ['Acheter', 'r4']], actif = Math.min(3, Math.floor(b.position / 25)), x = X(b.position);
    boite.replaceChildren(s('svg', { class: 'regle', viewBox: `0 0 ${L} 72`, height: 72, role: 'img', 'aria-label': titre },
      zones.map(([t, c], i) => [s('rect', { x: X(i * 25), width: X(25) - X(0) - (i < 3 ? 2 : 0), y: y - 20, height: 20, fill: `var(--${c})` }), s('text', { x: X(i * 25 + 12.5), y: y + 36, 'text-anchor': 'middle', class: i === actif ? 'fort' : null }, t)]),
      s('line', { x1: X(0), x2: X(100), y1: y, y2: y, stroke: 'var(--encre)', 'stroke-width': 2 }),
      b.avant && Math.abs(X(b.avant.position) - x) > 4 && s('path', { d: `M${X(b.avant.position)} ${y + 3}l7 12h-14z`, fill: 'var(--surface)', stroke: 'var(--encre2)', 'stroke-width': 1.5, 'stroke-linejoin': 'round' }),
      s('line', { x1: x, x2: x, y1: y - 26, y2: y + 6, stroke: 'var(--jaune)', 'stroke-width': 3 }), s('path', { d: `M${x} ${y + 3}l9 15h-18z`, fill: 'var(--jaune)', stroke: 'var(--encre)', 'stroke-width': 1.5, 'stroke-linejoin': 'round' })));
  };
  rendre.set(boite, f); observateur.observe(boite);
  return boite;
}

/** Petite courbe sans axe, pour voir une tendance d'un coup d'œil. */
export function tendance(points, titre, format) {
  const boite = h('div', { class: 'graphe' }), v = points.map((p) => p[1]), a = Math.min(...v), b = Math.max(...v);
  const f = (L) => {
    const H = 80, X = (i) => 6 + (L - 12) * i / (points.length - 1), Y = (x) => 18 + 34 * (1 - (x - a) / (b - a || 1)), n = points.length - 1, bas = v.lastIndexOf(a);
    boite.replaceChildren(s('svg', { class: 'regle', viewBox: `0 0 ${L} ${H}`, height: H, role: 'img', 'aria-label': titre },
      s('path', { d: points.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join(''), fill: 'none', stroke: 'var(--bleu)', 'stroke-width': 2, 'stroke-linejoin': 'round' }),
      s('circle', { cx: X(n), cy: Y(v[n]), r: 4.5, fill: 'var(--jaune)', stroke: 'var(--encre)', 'stroke-width': 1.5 }),
      s('text', { x: 0, y: H - 4 }, periode(points[0][0])), s('text', { x: L, y: H - 4, 'text-anchor': 'end' }, periode(points[n][0])),
      s('text', { x: 0, y: 10 }, format(v[0])),
      bas > n * 0.2 && bas < n * 0.85 && s('text', { x: X(bas), y: Y(a) + 14, 'text-anchor': 'middle' }, `plus bas ${format(a)}`)));
  };
  rendre.set(boite, f); observateur.observe(boite);
  return boite;
}

/** Louer ou acheter le même logement : deux barres, au mois. */
export function barresDuel(louer, acheter) {
  const boite = h('div', { class: 'graphe' }), max = Math.max(louer, acheter);
  const f = (L) => {
    const g = 62, d = 78, X = (v) => (L - g - d) * v / max;
    boite.replaceChildren(s('svg', { class: 'regle', viewBox: `0 0 ${L} 64`, height: 64, role: 'img', 'aria-label': `Louer : ${eur(louer)} par mois. Acheter : ${eur(acheter)} par mois.` },
      [['Louer', louer, 'bleu'], ['Acheter', acheter, 'orange']].map(([t, v, c], i) => [s('text', { x: 0, y: 20 + i * 32, class: 'fort' }, t), s('rect', { x: g, y: 4 + i * 32, width: X(v), height: 22, fill: `var(--${c})` }), s('text', { x: g + X(v) + 8, y: 20 + i * 32, class: 'fort' }, eur(v))])));
  };
  rendre.set(boite, f); observateur.observe(boite);
  return boite;
}

/** Fourchette du prix raisonnable, avec chaque repère et le prix actuel. */
export function fourchette(j) {
  const boite = h('div', { class: 'graphe' }), v = [...j.reperes.map((r) => r.m2), j.pm2], a = Math.min(...v) * 0.92, b = Math.max(...v) * 1.06;
  const f = (L) => {
    const y = 34, X = (p) => L * (p - a) / (b - a), x = X(j.pm2), bord = (p, l) => p < l ? 'start' : p > L - l ? 'end' : 'middle', m = X((j.bas + j.haut) / 2);
    boite.replaceChildren(s('svg', { class: 'regle', viewBox: `0 0 ${L} 74`, height: 74, role: 'img', 'aria-label': `Prix raisonnable de ${eur(j.bas)} à ${eur(j.haut)} au m², prix actuel ${eur(j.pm2)}` },
      s('text', { x: m, y: 10, 'text-anchor': bord(m, 60), class: 'fort' }, 'Prix raisonnable'),
      s('rect', { x: X(j.bas), width: X(j.haut) - X(j.bas), y: y - 18, height: 18, fill: 'var(--r3)' }),
      j.reperes.map((r) => s('line', { x1: X(r.m2), x2: X(r.m2), y1: y - 9, y2: y, stroke: 'var(--encre)', 'stroke-width': 2 })),
      s('line', { x1: 0, x2: L, y1: y, y2: y, stroke: 'var(--encre)', 'stroke-width': 2 }),
      s('line', { x1: x, x2: x, y1: y - 22, y2: y + 6, stroke: 'var(--jaune)', 'stroke-width': 3 }), s('path', { d: `M${x} ${y + 3}l9 15h-18z`, fill: 'var(--jaune)', stroke: 'var(--encre)', 'stroke-width': 1.5, 'stroke-linejoin': 'round' }),
      s('text', { x, y: y + 35, 'text-anchor': bord(x, 50), class: 'fort' }, 'Prix actuel')));
  };
  rendre.set(boite, f); observateur.observe(boite);
  return boite;
}

/** Fourchettes de taux qui rendent l'achat gagnant, face au taux du moment. */
export function bandesTaux(lignes, actuel) {
  const boite = h('div', { class: 'graphe' }), max = Math.min(8, Math.ceil(Math.max(actuel, ...lignes.map(([, r]) => r.quart)) + 0.5));
  const f = (L) => {
    const g = 84, X = (v) => g + (L - g - 10) * Math.max(0, v) / max, bas = 22 + lignes.length * 30, x = X(actuel), pas = max > 6 ? 2 : 1, dit = (v) => `${v.toLocaleString('fr-FR', { minimumFractionDigits: 2 })} %`;
    boite.replaceChildren(s('svg', { class: 'regle', viewBox: `0 0 ${L} ${bas + 24}`, height: bas + 24, role: 'img', 'aria-label': `Taux actuel ${dit(actuel)}. ${lignes.map(([t, r]) => `${t} : de ${dit(Math.max(0, r.troisQuarts))} à ${dit(r.quart)}`).join('. ')}` },
      lignes.map(([t, r], i) => [s('text', { x: 0, y: 39 + i * 30, class: 'fort' }, t), s('rect', { x: X(r.troisQuarts), y: 24 + i * 30, width: Math.max(3, X(r.quart) - X(r.troisQuarts)), height: 20, fill: 'var(--r3)' })]),
      s('line', { x1: g, x2: L - 10, y1: bas, y2: bas, stroke: 'var(--encre)', 'stroke-width': 2 }),
      Array.from({ length: Math.floor(max / pas) + 1 }, (_, i) => [s('line', { x1: X(i * pas), x2: X(i * pas), y1: bas, y2: bas + 6, stroke: 'var(--encre)', 'stroke-width': 1.5 }), s('text', { x: X(i * pas), y: bas + 19, 'text-anchor': 'middle' }, `${i * pas} %`)]),
      s('line', { x1: x, x2: x, y1: 14, y2: bas, stroke: 'var(--jaune)', 'stroke-width': 3 }), s('text', { x, y: 10, 'text-anchor': x > L - 60 ? 'end' : 'middle', class: 'fort' }, `Aujourd'hui ${dit(actuel)}`)));
  };
  rendre.set(boite, f); observateur.observe(boite);
  return boite;
}
