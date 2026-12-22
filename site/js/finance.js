// Moteur financier. Fonctions pures, sans accès à la page ni au réseau : tout est testé.

export function mensualite(capital, tauxAn, mois) {
  if (capital <= 0) return 0;
  const i = tauxAn / 1200;
  return i === 0 ? capital / mois : capital * i / (1 - (1 + i) ** -mois);
}

export function capitalPour(mens, tauxAn, mois) {
  const i = tauxAn / 1200;
  return i === 0 ? mens * mois : mens * (1 - (1 + i) ** -mois) / i;
}

/** Tableau annuel : intérêts, capital remboursé, capital restant dû. */
export function echeancier(capital, tauxAn, mois) {
  const m = mensualite(capital, tauxAn, mois), i = tauxAn / 1200, ans = [];
  let reste = capital;
  for (let k = 0; k < mois; k++) {
    if (k % 12 === 0) ans.push({ interets: 0, capital: 0, reste });
    const a = ans[ans.length - 1], int = reste * i;
    a.interets += int;
    a.capital += m - int;
    reste = Math.max(0, reste - (m - int));
    a.reste = reste;
  }
  return ans;
}

/** TAEG actuariel, assurance et frais obligatoires compris. */
export function taeg(capital, frais, mensTotale, mois) {
  const net = capital - frais;
  if (net <= 0 || mensTotale * mois <= net) return 0;
  let a = 0, b = 0.05;
  for (let k = 0; k < 80; k++) {
    const i = (a + b) / 2;
    if (mensTotale * (1 - (1 + i) ** -mois) / i > net) a = i; else b = i;
  }
  return 100 * ((1 + a) ** 12 - 1);
}

export function pret({ capital, taux, annees, assurance = 0, frais = 0 }) {
  const mois = annees * 12, m = mensualite(capital, taux, mois), ass = capital * assurance / 1200;
  return {
    capital, mois, mensualite: m, assurance: ass, total: m + ass,
    interets: m * mois - capital, coutAssurance: ass * mois,
    cout: m * mois - capital + ass * mois + frais, taeg: taeg(capital, frais, m + ass, mois),
  };
}

/** Compare des offres de prêt et chiffre l'effort à demander aux moins bonnes. */
export function comparerPrets(offres) {
  const l = offres.map((o) => ({ o, p: pret(o) }));
  const memes = l.every((x) => x.o.annees === l[0].o.annees && Math.abs(x.o.capital - l[0].o.capital) < 1);
  l.sort((a, b) => memes ? a.p.cout - b.p.cout : a.p.taeg - b.p.taeg);
  for (const x of l.slice(1)) {
    const cible = (t) => memes ? pret({ ...x.o, taux: t }).cout <= l[0].p.cout : pret({ ...x.o, taux: t }).taeg <= l[0].p.taeg;
    if (!cible(0)) continue;
    let a = 0, b = x.o.taux;
    for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (cible(m)) a = m; else b = m; }
    x.tauxCible = Math.floor(a * 100) / 100;
  }
  return { memes, liste: l };
}

export function fraisAcquisition(prix, dep, { neuf = false, primo = false } = {}, r) {
  let brut = 0, bas = 0;
  for (const [haut, t] of r.notaire.tranches) {
    const h = haut ?? Infinity;
    if (prix > bas) brut += (Math.min(prix, h) - bas) * t / 100;
    bas = h;
  }
  const emoluments = brut * (1 + r.notaire.tva / 100);
  let droits;
  if (neuf) droits = prix * r.mutation.neuf / 100;
  else {
    let t = r.mutation.exceptions[dep] ?? r.mutation.defaut;
    if (primo) t = Math.min(t, r.mutation.plafondPrimo);
    droits = prix * (t * (1 + r.mutation.fraisAssiette / 100) + r.mutation.taxeCommunale) / 100;
  }
  const autres = r.notaire.debours + prix * r.notaire.securiteImmobiliere / 100;
  return { emoluments, droits, autres, total: emoluments + droits + autres };
}

/** Taux de rendement interne annuel d'une suite de flux annuels. */
export function tri(flux) {
  const van = (t) => flux.reduce((s, f, k) => s + f / (1 + t) ** k, 0);
  if (!flux.some((f) => f > 0) || !flux.some((f) => f < 0)) return null;
  let a = -0.95, b = 1;
  if (van(a) * van(b) > 0) return null;
  for (let k = 0; k < 100; k++) {
    const m = (a + b) / 2;
    if (van(a) * van(m) <= 0) b = m; else a = m;
  }
  return 100 * (a + b) / 2;
}

export function impotPlusValue({ achat, vente, frais, annees, amortissements = 0 }, r) {
  const base = vente - achat - Math.max(frais, achat * 0.075) - (annees >= 5 ? achat * 0.15 : 0) + amortissements;
  if (base <= 0) return 0;
  const n = Math.max(0, Math.min(annees, 21) - 5);
  const abIr = annees >= 22 ? 100 : n * 6;
  const abPs = annees >= 30 ? 100 : annees >= 22 ? 28 + (annees - 22) * 9 : n * 1.65;
  const f = r.fiscalite;
  return base * ((1 - abIr / 100) * f.irPlusValue + (1 - abPs / 100) * f.psPlusValue) / 100;
}

export const REGIMES = {
  microFoncier: 'Vide, micro-foncier',
  reelFoncier: 'Vide, régime réel',
  microBic: 'Meublé, micro-BIC',
  reelBic: 'Meublé, régime réel',
};

/** Simule une location année par année, impôts et revente compris. */
export function location(e, regime, r) {
  const meuble = regime.endsWith('Bic'), f = r.fiscalite, tmi = e.tmi / 100;
  const meubles = meuble ? e.meubles : 0;
  const coutTotal = e.prix + e.fraisNotaire + e.travaux + meubles + e.fraisBanque;
  const capital = Math.max(0, coutTotal - e.apport), apport = coutTotal - capital;
  const p = pret({ capital, taux: e.taux, annees: e.annees, assurance: e.assurance });
  const ech = echeancier(capital, e.taux, e.annees * 12);
  const loyerAn = e.loyer * (meuble ? 1 + e.primeMeuble / 100 : 1) * 12 * (1 - e.vacance / 100);
  const ps = (meuble ? f.psMeuble : f.psFoncier) / 100;
  const amortAn = (k) => (e.prix + e.fraisNotaire) * 0.85 / 30 + (k < 10 ? e.travaux / 10 : 0) + (k < 7 ? meubles / 7 : 0);
  const ans = [];
  let deficit = 0, stockAmort = 0, amortUtilise = 0, valide = true;
  for (let k = 0; k < e.horizon; k++) {
    const L = loyerAn * (1 + e.hausseLoyer / 100) ** k;
    const compta = regime === 'reelBic' ? 500 : 0;
    const charges = (e.copro + e.taxeFonciere + e.assurancePno) * 1.02 ** k + L * (e.gestion + e.entretien) / 100 + compta;
    const a = ech[k] ?? { interets: 0, capital: 0, reste: 0 };
    const ass = k < e.annees ? p.assurance * 12 : 0, annuite = a.interets + a.capital + ass;
    let impot = 0;
    if (regime === 'microFoncier') {
      if (L > f.microFoncier.plafond) valide = false;
      impot = L * (1 - f.microFoncier.abattement / 100) * (tmi + ps);
    } else if (regime === 'microBic') {
      if (L > f.microBic.plafond) valide = false;
      impot = L * (1 - f.microBic.abattement / 100) * (tmi + ps);
    } else if (regime === 'reelFoncier') {
      const net = L - a.interets - ass, dep = charges + (k === 0 ? e.travaux : 0);
      if (net < 0) deficit += -net;                       // les intérêts ne creusent pas le revenu global
      const res = Math.max(0, net) - dep;
      if (res < 0) {
        const global = Math.min(-res, f.deficitFoncier);
        impot = -global * tmi;
        deficit += -res - global;
      } else {
        const u = Math.min(res, deficit);
        deficit -= u;
        impot = (res - u) * (tmi + ps);
      }
    } else {
      const res = L - charges - a.interets - ass;
      stockAmort += amortAn(k);
      if (res < 0) deficit += -res;
      else {
        const u = Math.min(res, deficit); deficit -= u;
        const am = Math.min(res - u, stockAmort); stockAmort -= am; amortUtilise += am;
        impot = (res - u - am) * (tmi + ps);
      }
    }
    ans.push({ loyer: L, charges, annuite, impot, tresorerie: L - charges - annuite - impot, reste: a.reste });
  }
  const vente = e.prix * (1 + e.haussePrix / 100) ** e.horizon;
  const pv = impotPlusValue({ achat: e.prix, vente, frais: e.fraisNotaire, annees: e.horizon, amortissements: amortUtilise }, r);
  const reste = e.horizon <= ech.length ? ans[ans.length - 1].reste : 0;
  const netVente = vente - reste - pv;
  const flux = [-apport, ...ans.map((a) => a.tresorerie)];
  flux[flux.length - 1] += netVente;
  const a0 = ans[0];
  return {
    regime, meuble, valide, coutTotal, apport, pret: p, ans, vente, impotRevente: pv, netVente,
    brut: 100 * (loyerAn / (1 - e.vacance / 100)) / coutTotal,
    net: 100 * (a0.loyer - a0.charges) / coutTotal,
    // Moyenne : la première année est faussée par les travaux déduits.
    tresorerieMois: ans.reduce((s, a) => s + a.tresorerie, 0) / ans.length / 12,
    tresorerieAn1: a0.tresorerie / 12,
    gain: flux.reduce((s, x) => s + x, 0), tri: apport > 0 ? tri(flux) : null,
  };
}

export function meilleurRegime(e, r) {
  return Object.keys(REGIMES).map((k) => location(e, k, r)).sort((a, b) => (b.valide - a.valide) || (b.gain - a.gain));
}

/** Compare le patrimoine de l'acheteur et celui du locataire qui place la différence. */
export function acheterOuLouer(e) {
  const p = pret(e.pret), ech = echeancier(e.pret.capital, e.pret.taux, e.pret.annees * 12), ans = [];
  let place = e.apport, achat = 0;
  for (let k = 0; k < 30; k++) {
    const a = ech[k];
    const coutAchat = (a ? p.total * 12 : 0) + e.chargesProprio * 1.02 ** k;
    const coutLoc = e.loyer * 12 * (1 + e.hausseLoyer / 100) ** k;
    const d = coutAchat - coutLoc, g = 1 + e.placement / 100;
    place = place * g + Math.max(0, d);
    achat = achat * g + Math.max(0, -d);
    const valeur = e.valeur * (1 + e.haussePrix / 100) ** (k + 1);
    ans.push({ acheteur: valeur * (1 - e.fraisRevente / 100) - (a?.reste ?? 0) + achat, locataire: place });
  }
  const i = ans.findIndex((x, k) => ans.slice(k).every((y) => y.acheteur >= y.locataire));
  return { ans, bascule: i < 0 ? null : i + 1 };
}

/** Plus grand prix qui satisfait une condition monotone. */
export function prixMax(ok, haut) {
  if (!ok(1000)) return 0;
  if (ok(haut)) return haut;
  let a = 1000, b = haut;
  while (b - a > 250) { const m = (a + b) / 2; if (ok(m)) a = m; else b = m; }
  return a;
}
