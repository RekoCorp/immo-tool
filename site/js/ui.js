// Construction de la page. Aucun innerHTML : une donnée externe ne peut pas devenir du code.
const SVG = 'http://www.w3.org/2000/svg';

// Typographie française : pas de ponctuation ni d'unité seule en début de ligne.
const insecable = (t) => t.replace(/-(il|elle|on|ce|t-)(?![\p{L}])/gu, '-\u2060$1').replace(/ ([:;?!»€%]|m²)/g, '\u00a0$1').replace(/« /g, '«\u00a0');

function creer(el, attrs, enfants) {
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...enfants.flat(Infinity).filter((x) => x != null && x !== false).map((x) => typeof x === 'string' ? insecable(x) : x));
  return el;
}
export const h = (tag, attrs, ...enfants) => creer(document.createElement(tag), attrs, enfants);
export const s = (tag, attrs, ...enfants) => creer(document.createElementNS(SVG, tag), attrs, enfants);

const f0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
export const nb = (x) => f0.format(x);
export const eur = (x) => x == null ? '–' : `${f0.format(Math.round(x) || 0).replace('-', '−')} €`;
export const pct = (x, d = 1) => x == null ? '–' : `${x.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d })} %`;
export const evo = (x) => x == null ? '–' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${pct(Math.abs(x))}`;
const lireNombre = (v) => { const x = parseFloat(String(v ?? '').replace(/[\s\u202f\u00a0€]/g, '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export function periode(p) {
  if (!p) return 'date inconnue';
  let m;
  if ((m = /^(\d{4})-T(\d)$/.exec(p))) return `${m[2] === '1' ? '1er' : `${m[2]}e`} trim. ${m[1]}`;
  if ((m = /^(\d{4})-(\d\d)(?:-(\d\d))?/.exec(p))) return `${m[3] ? `${+m[3]} ` : ''}${MOIS[m[2] - 1]} ${m[1]}`;
  return p;
}

const CLE = 'immo.v1', ANCIENNE = 'prix-plafond.v1';   // ancien nom de l'outil : ses saisies sont reprises
export const memoire = (() => {
  let d = {};
  try { d = JSON.parse(localStorage.getItem(CLE) ?? localStorage.getItem(ANCIENNE)) ?? {}; } catch { /* stockage bloqué : on garde en mémoire vive */ }
  return {
    lire: (k, defaut) => d[k] ?? defaut,
    ecrire(k, v) { d[k] = v; try { localStorage.setItem(CLE, JSON.stringify(d)); } catch { /* idem */ } },
  };
})();

/** Champ numérique. Laissé vide, il affiche l'hypothèse utilisée à la place. */
export function champ(etat, cle, nom, { unite, aide, hypothese, large } = {}, change) {
  const i = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', name: cle, placeholder: hypothese != null ? nb2(hypothese) : null, value: etat[cle] != null ? nb2(etat[cle]) : '' });
  i.addEventListener('input', () => { etat[cle] = lireNombre(i.value); change?.(); });
  i.addEventListener('blur', () => { i.value = etat[cle] != null ? nb2(etat[cle]) : ''; });
  return h('label', { class: `champ${large ? ' large' : ''}` }, h('span', {}, nom), h('span', { class: 'unite' }, i, unite && h('i', {}, unite)), aide && h('small', {}, aide));
}
const nb2 = (x) => x.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

export function choix(etat, cle, nom, options, change) {
  return h('fieldset', { class: 'champ large' }, h('legend', {}, nom), h('div', { class: 'choix' }, options.map(([v, t]) =>
    h('label', {}, h('input', { type: 'radio', name: cle, checked: etat[cle] === v, onchange: () => { etat[cle] = v; change?.(); } }), h('span', {}, t)))));
}
export function liste(etat, cle, nom, options, change) {
  const e = h('select', { name: cle, onchange: () => { etat[cle] = e.value; change?.(); } }, options.map(([v, t]) => h('option', { value: v, selected: String(etat[cle] ?? '') === v }, t)));
  return h('label', { class: 'champ' }, h('span', {}, nom), e);
}
export const coche = (etat, cle, nom, change) => h('label', { class: 'case large' }, h('input', { type: 'checkbox', checked: !!etat[cle], onchange: (e) => { etat[cle] = e.target.checked; change?.(); } }), h('span', {}, nom));

let numero = 0;
/** Champ à suggestions, utilisable au clavier et au lecteur d'écran. */
export function suggestions(nom, valeur, chercher, choisir, { aide, exemple } = {}) {
  const id = `sug${++numero}`, ul = h('ul', { class: 'liste-suggestions', role: 'listbox', id, hidden: true });
  const i = h('input', { type: 'text', role: 'combobox', autocomplete: 'off', 'aria-controls': id, 'aria-expanded': 'false', 'aria-autocomplete': 'list', placeholder: exemple, value: valeur ?? '' });
  let res = [], actif = -1, tour = 0, attente;
  const fermer = () => { ul.hidden = true; i.setAttribute('aria-expanded', 'false'); i.removeAttribute('aria-activedescendant'); actif = -1; };
  const prendre = (r) => { i.value = r.label; fermer(); choisir(r); };
  const marquer = (k) => { actif = k; [...ul.children].forEach((li, j) => li.setAttribute('aria-selected', j === k)); if (k >= 0) { i.setAttribute('aria-activedescendant', `${id}-${k}`); ul.children[k].scrollIntoView({ block: 'nearest' }); } };
  i.addEventListener('input', () => {
    clearTimeout(attente); const t = ++tour; choisir(null);
    attente = setTimeout(async () => {
      if (i.value.trim().length < 2) return fermer();
      let r; try { r = await chercher(i.value.trim()); } catch { r = null; }
      if (t !== tour) return;
      res = r ?? [];
      ul.replaceChildren(...res.map((x, k) => h('li', { role: 'option', id: `${id}-${k}`, 'aria-selected': 'false', onmousedown: (e) => { e.preventDefault(); prendre(x); } }, x.label)));
      if (!res.length) ul.append(h('li', { role: 'option', 'aria-disabled': 'true' }, r ? 'Aucun résultat' : "Recherche d'adresse indisponible, réessayez dans un instant"));
      ul.hidden = false; i.setAttribute('aria-expanded', 'true'); actif = -1;
    }, 180);
  });
  i.addEventListener('keydown', (e) => {
    if (ul.hidden || !res.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); marquer((actif + (e.key === 'ArrowDown' ? 1 : -1) + res.length) % res.length); }
    else if (e.key === 'Enter') { e.preventDefault(); prendre(res[Math.max(0, actif)]); }
    else if (e.key === 'Escape') fermer();
  });
  i.addEventListener('blur', fermer);
  return h('label', { class: 'champ large' }, h('span', {}, nom), i, ul, aide && h('small', {}, aide));
}

export const table = (entetes, lignes) => h('div', { class: 'table', tabindex: 0, role: 'region', 'aria-label': 'Tableau' }, h('table', {},
  h('thead', {}, h('tr', {}, entetes.map((e) => h('th', { scope: 'col', class: e.startsWith('#') ? 'n' : null }, e.replace('#', ''))))),
  h('tbody', {}, lignes)));
export const montants = (l) => h('dl', { class: 'montants' }, l.filter(Boolean).map(([t, v, d, c]) => h('div', { class: c }, h('dt', {}, t), h('dd', {}, v, d && h('small', {}, d)))));
/** Sous-pages d'un même écran. */
const ONGLETS = { louer: [['', 'Trouver'], ['analyser', 'Analyser'], ['etapes', 'Étapes']], offre: [['', 'Trouver'], ['acheter', 'Analyser'], ['projet', 'Mon projet'], ['garage', 'Garage'], ['etapes', 'Étapes']] };
export const onglets = (page, actif) => h('div', { class: 'onglets', role: 'navigation', 'aria-label': 'Que voulez-vous faire ?' }, ONGLETS[page].map(([k, t]) => h('a', { href: `#${page}${k ? `/${k}` : ''}`, 'aria-current': k === actif ? 'page' : null }, t)));
export const externe = (url, texte) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, texte);
