// Réseau d'abord : les données restent à jour. La dernière copie ne sert que hors connexion ou pendant une mise à jour du site.
const CACHE = 'immo-1';
const cle = (url) => { const u = new URL(url); return u.origin + u.pathname; };
/** Page d'attente servie par GitHub pendant une ou deux minutes à chaque publication. */
const attente = async (r) => (r.headers.get('content-type') ?? '').includes('text/html') && (await r.clone().text()).includes('id="attente"');

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  // Une ancienne version a pu garder la page d'attente à la place du site.
  const c = await caches.open(CACHE), page = await c.match(self.registration.scope);
  if (page && !(await page.text()).includes('js/app.js')) await c.delete(self.registration.scope);
  await self.clients.claim();
})()));

async function repondre(requete) {
  const c = await caches.open(CACHE), k = cle(requete.url);
  let r;
  try {
    // « no-cache » : le navigateur redemande au serveur au lieu de resservir une version vieille de dix minutes.
    r = await fetch(requete.mode === 'navigate' ? requete.url : requete, { cache: 'no-cache' });
    if (r.redirected && requete.mode === 'navigate') return Response.redirect(r.url);
  } catch (erreur) { const copie = await c.match(k); if (copie) return copie; throw erreur; }
  if (r.ok && !(await attente(r))) { c.put(k, r.clone()).catch(() => {}); return r; }
  return await c.match(k) ?? r;
}

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  // Les ventes détaillées pèsent lourd : elles ne sont pas gardées. Les autres sites ne passent pas par ici.
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/data/ventes/')) return;
  e.respondWith(repondre(e.request));
});
