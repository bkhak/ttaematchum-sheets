// 때맞춤 1.1 — 예전 버전이 저장해 둔 화면을 지우고 스스로 해제합니다. (이 파일은 지우지 마세요)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('ttaematchum-')).map(k => caches.delete(k)))).then(() => self.registration.unregister())); });
 
