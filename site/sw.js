// Réseau d'abord : les données restent à jour. La dernière copie ne sert que hors connexion.
const CACHE = 'prix-plafond-1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k.startsWith('prix-plafond-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  // Les ventes détaillées pèsent lourd : elles ne sont pas gardées. Les autres sites ne passent pas par ici.
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/data/ventes/')) return;
  const cle = u.origin + u.pathname;
  // « no-cache » : le navigateur redemande au serveur au lieu de resservir l'ancienne version pendant dix minutes.
  e.respondWith((e.request.mode === 'navigate' ? fetch(e.request) : fetch(e.request, { cache: 'no-cache' })).then((r) => {
    if (r.status === 200) { const copie = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(cle, copie)).catch(() => {})); }
    return r;
  }).catch(async (erreur) => { const r = await caches.match(cle); if (r) return r; throw erreur; }));
});
