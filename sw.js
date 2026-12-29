// Phare de voix : garde une copie de l’appli dans le téléphone, pour qu’elle s’ouvre sans réseau.
// Le réseau passe en premier : une mise à jour arrive tout de suite, sans numéro de version à changer.
const CACHE = 'phare-de-voix';
const FICHIERS = ['./', 'style.css', 'moteur.js', 'mesure.js', 'app.js', 'manifest.webmanifest', 'favicon-32.png', 'icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const copies = await caches.open(CACHE);
    try {
      const reponse = await fetch(e.request);
      if (reponse.ok) e.waitUntil(copies.put(e.request, reponse.clone()));
      return reponse;
    } catch (erreur) {
      const copie = await copies.match(e.request, { ignoreSearch: true });
      if (copie) return copie;
      throw erreur;
    }
  })());
});
