// 때맞춤 서비스 워커 — 화면 파일만 저장해 두고(오프라인에서도 열림), 데이터는 항상 구글 시트에서 가져옵니다.
const CACHE = 'ttaematchum-1.0.0';
const SHELL = ['./', './index.html', './styles.css?v=1.0.0', './app.js?v=1.0.0', './manifest.webmanifest', './icon.svg', './apple-touch-icon.png', './icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // 구글 웹 앱 호출은 건드리지 않음
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
