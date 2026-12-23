import { h, eur, nb, pct, evo, periode, memoire, champ, choix, liste, suggestions, table, montants } from './ui.js';
import { D, chercherCommune, serieCommune, serieDepartement } from './donnees.js';
import { capitalPour } from './finance.js';
import { classer, col, plusCheres, rendement } from './classement.js';
import { courbe, carte } from './graphiques.js';

const f = { projet: 'louer', type: 'app', surface: 45, popMin: 20000, dep: '', ...memoire.lire('filtre', {}) };
export function vueVilles(code) {
  const c = code && D.parCode.get(code);
  return c ? vueVille(c) : vueClassement();
}

function vueClassement() {
  const res = h('div', { class: 'resultats', 'aria-live': 'polite' });
  const deps = [...new Set(D.communes.map((c) => c.dep))].sort();
  let t; const change = () => { memoire.ecrire('filtre', f); clearTimeout(t); t = setTimeout(montrer, 250); };
  const top = h('section'), t20 = { type: 'app', pop: '10000' };
  const montrerTop = () => {
    const l = plusCheres(D.communes, t20.type, +t20.pop);
    top.replaceChildren(h('h2', {}, 'Les 20 villes les plus chères de France'), h('div', { class: 'champs deux' }, choix(t20, 'type', 'Type', [['app', 'Appartement'], ['mai', 'Maison']], montrerTop), liste(t20, 'pop', 'Taille', [['50000', 'Plus de 50 000 habitants'], ['10000', 'Plus de 10 000 habitants'], ['0', 'Toutes les communes']], montrerTop)),
      table(['#Rang', 'Ville', '#Prix/m²', '#Sur 1 an', '#Ventes'], l.map((x, i) => h('tr', {}, h('td', { class: 'n' }, i + 1), h('td', { class: 'long' }, h('a', { href: `#villes/${x.c.code}` }, x.c.nom), ` (${x.c.dep})`), h('td', { class: 'n' }, eur(x.pm2)), h('td', { class: 'n' }, evo(x.e1)), h('td', { class: 'n' }, nb(x.n))))),
      h('p', { class: 'doux' }, `Prix médian des ventes signées sur les 12 mois finissant au ${periode(D.meta.dvfFin)}, au moins 30 ventes, ramené à aujourd'hui avec l'indice Notaires-INSEE. Alsace et Moselle absentes : leurs ventes ne sont pas publiées.`));
  };
  const montrer = () => {
    const l = classer(D.communes, { ...f, surface: f.surface || 45 }), loc = f.projet === 'louer';
    res.replaceChildren(
      h('section', {}, h('h2', {}, l.length ? `${nb(l.length)} ville${l.length > 1 ? 's' : ''} dans vos critères` : 'Aucune ville ne correspond'), !l.length ? h('p', {}, 'Augmentez le budget, réduisez la surface ou baissez la population minimale.')
        : table(['Ville', '#Note', '#Prix/m²', '#Sur 1 an', loc ? '#Rendement brut' : `#Prix pour ${nb(f.surface || 45)} m²`, '#Logements vides'], l.slice(0, 40).map((x) => h('tr', {}, h('td', { class: 'long' }, h('a', { href: `#villes/${x.c.code}` }, x.c.nom), ` (${x.c.dep})`), h('td', { class: 'n' }, x.note), h('td', { class: 'n' }, eur(x.pm2)), h('td', { class: 'n' }, evo(x.e1)), h('td', { class: 'n' }, loc ? pct(x.r) : eur(x.pm2 * (f.surface || 45))), h('td', { class: 'n' }, x.c.vac == null ? '–' : pct(x.c.vac))))),
        h('p', { class: 'doux' }, loc ? 'Note sur 100 : rendement 45, peu de logements vides 25, facilité de revente 15, tendance 15. Un rendement très élevé signale souvent un marché où l’on peine à louer et à revendre.' : 'Note sur 100 : prix 40, facilité de revente 20, taxe foncière basse 20, tendance 20. Elle ignore ce qui compte pour vivre : travail, écoles, transports.')),
      h('section', {}, h('h2', {}, `Prix au m² des ${f.type === 'app' ? 'appartements' : 'maisons'}`), h('p', { class: 'doux' }, 'Touchez un point pour ouvrir la ville.'), carte(D.communes, (x) => col(x, f.type).pm2, (x) => { location.hash = `villes/${x.code}`; })), top);
  };
  montrerTop(); montrer();
  return [h('section', {}, h('h1', {}, 'Où acheter ?')), h('div', { class: 'duo' }, h('form', { class: 'bloc colle', onsubmit: (e) => e.preventDefault() },
    suggestions('Aller à une ville', '', async (q) => chercherCommune(q), (x) => { if (x) location.hash = `villes/${x.code}`; }, { exemple: 'Nom ou code postal' }),
    choix(f, 'projet', 'Vous achetez pour', [['habiter', 'Y habiter'], ['louer', 'Louer']], change), choix(f, 'type', 'Type', [['app', 'Appartement'], ['mai', 'Maison']], change),
    h('div', { class: 'champs' }, champ(f, 'budget', 'Budget, frais compris', { unite: '€' }, change), champ(f, 'surface', 'Surface voulue', { unite: 'm²' }, change), champ(f, 'popMin', 'Population minimale', { unite: 'hab.' }, change), liste(f, 'dep', 'Département', [['', 'Tous'], ...deps.map((d) => [d, d])], change))), res)];
}

/** Ce qui pousse les prix : chaque ligne est calculée, aucune n'est une prédiction. */
export function moteurs(c, type, dep, meta, mediane) {
  const x = col(c, type), l = [], t = meta.taux ?? [];
  if (t.length > 13) {
    const a = t.at(-1), b = t.at(-13), d = 100 * (capitalPour(1000, a[1], 240) / capitalPour(1000, b[1], 240) - 1);
    l.push([d, 'Pouvoir d’emprunt', `En un an, le taux moyen est passé de ${pct(b[1], 2)} à ${pct(a[1], 2)}. À mensualité égale, les acheteurs empruntent ${pct(Math.abs(d))} de ${d < 0 ? 'moins, ce qui pèse sur les prix' : 'plus, ce qui soutient les prix'}.`]);
  }
  if (x.np >= 20) { const d = 100 * (x.n / x.np - 1); l.push([d, 'Nombre de ventes', `${nb(x.n)} ventes sur 12 mois contre ${nb(x.np)} l'année précédente. ${d < -5 ? 'Moins d’acheteurs : la négociation est plus facile.' : d > 5 ? 'Le marché s’accélère : les bons biens partent vite.' : 'Le volume est stable.'}`]); }
  const ed = dep?.[type]?.resume?.e1;
  if (x.e1 != null && ed != null) l.push([x.e1 - ed, 'Écart avec le département', `Les prix évoluent de ${evo(x.e1)} ici et de ${evo(ed)} dans le département.`]);
  if (c.vac != null && mediane) l.push([-(c.vac - mediane), 'Logements vides', `${pct(c.vac)} des logements privés sont vides depuis plus de 2 ans, contre ${pct(mediane)} en valeur médiane là où le chiffre est publié. ${c.vac > mediane * 1.3 ? 'Trop d’offre tire les prix vers le bas.' : c.vac < mediane * 0.7 ? 'Peu d’offre disponible soutient les prix.' : ''}`]);
  return l;
}

function vueVille(c) {
  const e = { type: c.na >= c.nm ? 'app' : 'mai', pas: 't' }, corps = h('div', { class: 'resultats' }), vacs = D.communes.map((x) => x.vac).filter((x) => x != null).sort((a, b) => a - b), med = vacs[Math.floor(vacs.length / 2)];
  let serie, dep;
  const montrer = () => {
    const x = col(c, e.type), s = serie?.[e.type], dispo = [['m', 'Par mois'], ['t', 'Par trimestre'], ['a', 'Par an']].filter(([k]) => s?.[k]?.length > 1);
    if (dispo.length && !dispo.some(([k]) => k === e.pas)) e.pas = dispo[0][0];
    const ref = dep?.[e.type]?.[e.pas] ?? [], per = new Set(s?.[e.pas]?.map((p) => p[0]));
    corps.replaceChildren(...[
      choix(e, 'type', 'Type', [['app', 'Appartements'], ['mai', 'Maisons'], ...(c.ng >= 5 ? [['gar', 'Garages']] : [])], montrer),
      montants([['Prix médian', x.pm2 ? `${eur(x.pm2)}${e.type === 'gar' ? '' : '/m²'}` : 'Trop peu de ventes', `${nb(x.n)} ventes sur 12 mois`], ['Sur un an', evo(x.e1), x.e1 == null ? 'pas assez de ventes pour comparer' : 'médiane des ventes'], x.e5 != null && [`Depuis ${periode(D.meta.dvfDebut.slice(0, 7))}`, evo(x.e5)], x.loyer && ['Loyer', `${pct(x.loyer).replace(' %', '')} €/m²`, `charges comprises${c.lf === 0 ? ', estimé sur les communes voisines' : ''}`], rendement(c, e.type) && ['Rendement brut', pct(rendement(c, e.type)), 'indicatif, frais d’achat compris'], c.tf && ['Taux de taxe foncière', pct(c.tf)], c.zone && ['Zone', c.zone, 'tension du logement, de A bis (très tendue) à C']]),
      e.type === 'gar' ? h('p', { class: 'doux' }, 'Prix à l’unité. Quelques caves peuvent s’y glisser et tirer la médiane vers le bas.') : verif(c, e.type),
      h('section', {}, h('h2', {}, 'Évolution des prix'), dispo.length ? [choix(e, 'pas', 'Détail', dispo, montrer), courbe([{ nom: c.nom, classe: 'bleu', points: s[e.pas] }, ...(ref.length ? [{ nom: `Département ${c.dep}`, classe: 'orange', points: ref.filter((p) => per.has(p[0])) }] : [])], { format: (v) => `${nb(v)} €`, titre: `Prix médian ${e.type === 'gar' ? 'd’un garage' : 'au m²'} à ${c.nom}` })] : h('p', {}, ['57', '67', '68', '976'].includes(c.dep) ? "En Alsace, en Moselle et à Mayotte, l'État ne publie pas les prix de vente." : 'Trop peu de ventes pour tracer une évolution fiable. Regardez le département ou une ville voisine.'), h('p', { class: 'doux' }, `La médiane varie aussi avec le type de biens vendus : fiez-vous à la tendance, pas à un seul point. Ventes connues jusqu'au ${periode(D.meta.dvfFin)}.`)),
      h('section', {}, h('h2', {}, 'Ce qui pousse les prix ici'), h('ul', { class: 'moteurs' }, moteurs(c, e.type, dep, D.meta, med).map(([d, t, x2]) => h('li', {}, h('b', { 'aria-label': d > 1 ? 'pousse à la hausse' : d < -1 ? 'pousse à la baisse' : 'neutre' }, d > 1 ? '↑' : d < -1 ? '↓' : '='), h('div', {}, h('strong', {}, t), h('br'), x2))))),
      e.type !== 'gar' && france(e.type)].filter(Boolean));
  };
  corps.append(h('p', { class: 'attente' }, 'Chargement des ventes…'));
  Promise.all([serieCommune(c.code).catch(() => null), serieDepartement(c.dep).catch(() => null)]).then(([a, b]) => { serie = a; dep = b; montrer(); });
  return [h('section', {}, h('p', {}, h('a', { href: '#villes' }, 'Toutes les villes')), h('h1', {}, c.nom), h('p', { class: 'intro' }, `${c.cp}, ${nb(c.pop)} habitants`)), corps];
}

function verif(c, type) {
  const x = type === 'app' ? c.ca : c.cm;
  return x == null ? null : h('p', { class: Math.abs(x) > 10 ? 'erreur' : 'doux' }, Math.abs(x) <= 10 ? `Prix vérifié : ${pct(Math.abs(x))} d'écart avec la statistique officielle d'Etalab sur toute la période.` : `Écart de ${pct(Math.abs(x))} avec la statistique officielle d'Etalab : prenez ce prix avec prudence.`);
}

function france(type) {
  const i = D.meta.indices?.[type]; if (!i?.length) return null;
  const fin = i.at(-1), an = i.at(-5), pic = i.reduce((a, b) => b[1] > a[1] ? b : a), v = 100 * (fin[1] / pic[1] - 1);
  return h('section', {}, h('h2', {}, 'La tendance nationale, plus récente'), h('p', {}, `Les prix des ${type === 'app' ? 'appartements' : 'maisons'} anciens évoluent de ${evo(100 * (fin[1] / an[1] - 1))} sur un an au ${periode(fin[0])}${v < -0.5 ? `, et restent ${pct(-v)} sous leur sommet du ${periode(pic[0])}` : ', au plus haut ou presque'}.`), courbe([{ nom: 'Indice Notaires-INSEE', classe: 'bleu', points: i }], { titre: 'Indice national des prix, base 100 en 2015', format: (x) => nb(x) }), h('p', { class: 'doux' }, 'Indice corrigé des variations saisonnières, base 100 en 2015.'));
}
