import { h, memoire } from './ui.js';

let invite = null;                         // proposition d'installation du navigateur, quand il en fait une
const ua = navigator.userAgent;
const IOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), ANDROID = /Android/.test(ua);
const installee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invite = e; dispatchEvent(new Event('installable')); });
addEventListener('appinstalled', () => { invite = null; memoire.ecrire('installation', 'faite'); document.querySelector('.installer')?.remove(); });
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});

/** Bandeau discret, sur téléphone seulement, tant que l'outil n'est pas installé ou le bandeau refusé. */
export function bandeau() {
  if (installee() || !(IOS || ANDROID) || memoire.lire('installation', null)) return null;
  const b = h('aside', { class: 'installer' }, h('p', {}, 'Gardez l’outil à portée de main sur votre écran d’accueil.'),
    h('div', { class: 'actions' }, h('a', { class: 'suite', href: '#installer' }, 'Installer'), h('button', { type: 'button', class: 'lien', onclick: () => { memoire.ecrire('installation', 'refusee'); b.remove(); } }, 'Plus tard')));
  return b;
}

const ETAPES = {
  ios: ['iPhone et iPad', ['Ouvrez cette page dans Safari.', 'Touchez Partager, le carré avec une flèche vers le haut. Sur les versions récentes, il peut se trouver derrière le bouton « … ».', 'Choisissez « Sur l’écran d’accueil ». Faites défiler la liste si besoin.', 'Touchez « Ajouter ».']],
  android: ['Android', ['Ouvrez cette page dans Chrome.', 'Touchez le menu ⋮ en haut à droite.', 'Choisissez « Ajouter à l’écran d’accueil », puis « Installer ».']],
  pc: ['Ordinateur', ['Ouvrez cette page dans Chrome ou Edge.', 'Cliquez sur l’icône d’installation à droite de la barre d’adresse.']],
};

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
