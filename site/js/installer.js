import { h, memoire } from './ui.js';

let invite = null;                         // proposition d'installation du navigateur, quand il en fait une
const ua = navigator.userAgent;
const IOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), ANDROID = /Android/.test(ua);
const installee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

/** Navigateur intégré à une autre application : il ne sait pas installer. */
const INTEGRE = /FBAN|FBAV|Instagram|Line\/|Snapchat|TikTok|musical_ly|LinkedInApp|GSA\/|; wv\)/.test(ua);
const PLUS_TARD = 3 * 864e5;               // « plus tard » cache le bandeau trois jours

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); invite = e;
  if (memoire.lire('installation', null) === 'faite') memoire.ecrire('installation', null);   // désinstallée depuis
  poserBandeau(); dispatchEvent(new Event('installable'));
});
addEventListener('appinstalled', () => { invite = null; memoire.ecrire('installation', 'faite'); document.querySelector('.installer')?.remove(); });
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});

const ETAPES = {
  ios: ['iPhone et iPad', ['Ouvrez cette page dans Safari.', 'Touchez Partager, le carré avec une flèche vers le haut. Sur les versions récentes, il peut se trouver derrière le bouton « … ».', 'Choisissez « Sur l’écran d’accueil ». Faites défiler la liste si besoin.', 'Touchez « Ajouter ».']],
  android: ['Android', ['Ouvrez cette page dans Chrome.', 'Touchez le menu ⋮ en haut à droite.', 'Choisissez « Ajouter à l’écran d’accueil », puis « Installer ».']],
  pc: ['Ordinateur', ['Ouvrez cette page dans Chrome ou Edge.', 'Cliquez sur l’icône d’installation à droite de la barre d’adresse.']],
};

/** Bandeau tout en haut du site, tant que l'outil n'est pas installé. Sur ordinateur, seulement si le navigateur sait installer. */
export function poserBandeau() {
  const vu = memoire.lire('installation', null);
  if (installee() || document.querySelector('.installer') || !(IOS || ANDROID || invite) || vu === 'faite' || (vu > 0 && Date.now() - vu < PLUS_TARD)) return;
  const aide = h('div', { class: 'installer-aide', id: 'installer-aide', hidden: true }), bouton = h('button', { type: 'button', class: 'suite', onclick: installer }, 'Installer');
  async function installer() {
    if (invite) { const i = invite; invite = null; i.prompt(); if ((await i.userChoice).outcome === 'accepted') b.remove(); return; }
    aide.hidden = !aide.hidden; bouton.setAttribute('aria-expanded', String(!aide.hidden));
    if (aide.hidden) return;
    const copier = h('button', { type: 'button', class: 'lien', onclick: async () => { try { await navigator.clipboard.writeText(location.origin + location.pathname); copier.textContent = 'Lien copié'; } catch { copier.textContent = location.origin + location.pathname; } } }, 'Copier le lien');
    const etapes = ETAPES[IOS ? 'ios' : ANDROID ? 'android' : 'pc'][1];
    aide.replaceChildren(...(INTEGRE ? [h('p', {}, `Vous êtes dans une autre application, qui ne sait pas installer. Copiez le lien, puis ouvrez-le dans ${IOS ? 'Safari' : 'Chrome'}.`), copier]
      : [h('ol', { class: 'plan' }, etapes.slice(1).map((x) => h('li', {}, x))), h('p', { class: 'doux' }, `Vous ne trouvez pas ? Ouvrez le lien dans ${IOS ? 'Safari' : 'Chrome'}. `, copier)]));
  }
  const b = h('aside', { class: 'installer', 'aria-label': 'Installer l’application' }, h('div', { class: 'installer-ligne' }, h('img', { src: 'icone-192.png', alt: '', width: 40, height: 40 }), h('p', {}, h('strong', {}, 'L’appli Immo'), h('span', {}, 'Gratuit, plein écran')), bouton,
    h('button', { type: 'button', class: 'fermer', 'aria-label': 'Plus tard', onclick: () => { memoire.ecrire('installation', Date.now()); b.remove(); } }, '×')), aide);
  document.querySelector('.tete').before(b);
}

export function vueInstaller() {
  const zone = h('div'), ordre = IOS ? ['ios', 'android', 'pc'] : ANDROID ? ['android', 'ios', 'pc'] : ['pc', 'ios', 'android'];
  const dessiner = () => {
    const direct = h('button', { type: 'button', class: 'principal', onclick: async () => { const i = invite; if (!i) return; invite = null; i.prompt(); await i.userChoice; dessiner(); } }, 'Installer maintenant');
    zone.replaceChildren(...(installee() ? [h('p', {}, 'C’est fait : vous utilisez l’application installée.')] : invite ? [direct] : []));
  };
  dessiner(); addEventListener('installable', dessiner);
  return [h('section', {}, h('h1', {}, 'Installer sur mon téléphone'), h('p', {}, 'L’outil s’ouvre alors en plein écran, depuis sa propre icône. Rien à télécharger, gratuit, et toujours à jour.'), zone),
    ...ordre.map((k) => h('section', {}, h('h2', {}, ETAPES[k][0]), h('ol', { class: 'plan' }, ETAPES[k][1].map((x) => h('li', {}, x))))),
    h('section', {}, h('h2', {}, 'Bon à savoir'), h('ul', { class: 'leviers' },
      h('li', {}, h('strong', {}, 'Vos saisies'), h('span', {}, 'Elles restent sur l’appareil. Sur iPhone, l’application a sa propre mémoire : installez-la d’abord, puis remplissez votre projet dedans.')),
      h('li', {}, h('strong', {}, 'Accès direct'), h('span', {}, 'Sur Android, un appui long sur l’icône ouvre directement l’analyse d’un logement, d’une location ou d’un prêt.')),
      h('li', {}, h('strong', {}, 'Sans connexion'), h('span', {}, 'La dernière version consultée s’ouvre quand même. L’analyse d’une adresse demande internet.'))))];
}
