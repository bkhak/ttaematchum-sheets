"""src/ → gas/ (Apps Script에 붙여 넣을 파일) + docs/ (GitHub Pages 웹앱)

  python tools/build.py

src/app.js · styles.css · index.html 은 설치형(FastAPI)·Claude 앱 버전과 같은 화면 코드입니다.
src/ai_spec.json(AI 지시문·출력 형식)을 고쳤다면 다시 빌드해서 gas/Code.gs 를 Apps Script에 붙여 넣으세요.
"""
from __future__ import annotations

import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC, GAS, DOCS = ROOT / "src", ROOT / "gas", ROOT / "docs"
VERSION = "1.0.0"


def read(name: str) -> str:
    return (SRC / name).read_text(encoding="utf-8")


def strip_head(html: str) -> str:
    html = re.sub(r'\s*<meta name="claude:search"[^>]*>', "", html)
    html = re.sub(r'\s*<link rel="manifest"[^>]*>', "", html)
    html = re.sub(r'\s*<link rel="(icon|apple-touch-icon)"[^>]*>', "", html)
    return html


def build_gas() -> None:
    GAS.mkdir(exist_ok=True)
    spec = json.loads(read("ai_spec.json"))["features"]
    code = read("Code.template.gs")
    block = "const AI_SPEC = " + json.dumps(spec, ensure_ascii=False, indent=1) + ";"
    code = re.sub(r"/\* AI_SPEC_START \*/.*?/\* AI_SPEC_END \*/", lambda m: "/* AI_SPEC_START — src/ai_spec.json에서 자동 생성 */\n" + block + "\n/* AI_SPEC_END */", code, flags=re.S)
    (GAS / "Code.gs").write_text(code, encoding="utf-8")

    js, css = read("app.js"), read("styles.css")
    for part in (js, css):
        assert "<?" not in part and "?>" not in part, "Apps Script 템플릿 기호(<? ?>)가 들어 있으면 안 됩니다"
    assert "</script" not in js.lower()
    html = strip_head(read("index.html"))
    html = re.sub(r'\s*<meta name="viewport"[^>]*>', "", html)       # Apps Script는 Code.gs의 addMetaTag로 넣음
    html = re.sub(r'\s*<meta name="theme-color"[^>]*>', "", html)
    html = html.replace('<link rel="stylesheet" href="styles.css">', "<style>\n" + css + "</style>")
    cfg = "<script>window.__TTM_BUILD__='gas';window.__TTM_KEY__=<?!= JSON.stringify(key) ?>;</script>"
    html = html.replace('<script src="app.js"></script>', cfg + "\n<script>\n" + js + "</script>")
    (GAS / "Dashboard.html").write_text(html, encoding="utf-8")

    manifest = {
        "timeZone": "Asia/Seoul",
        "dependencies": {},
        "exceptionLogging": "STACKDRIVER",
        "runtimeVersion": "V8",
        "webapp": {"executeAs": "USER_DEPLOYING", "access": "ANYONE_ANONYMOUS"},
    }
    (GAS / "appsscript.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def build_pages() -> None:
    DOCS.mkdir(exist_ok=True)
    html = strip_head(read("index.html"))
    head_extra = (
        '<link rel="manifest" href="manifest.webmanifest">\n'
        '<link rel="icon" href="icon.svg" type="image/svg+xml">\n'
        '<link rel="apple-touch-icon" href="apple-touch-icon.png">\n'
        '<meta name="apple-mobile-web-app-capable" content="yes">\n'
        '<meta name="mobile-web-app-capable" content="yes">\n'
        '<meta name="apple-mobile-web-app-title" content="때맞춤">\n'
        '<meta name="apple-mobile-web-app-status-bar-style" content="default">\n'
    )
    html = html.replace('<link rel="stylesheet" href="https://cdn.jsdelivr.net', head_extra + '<link rel="stylesheet" href="https://cdn.jsdelivr.net', 1)
    html = html.replace('<script src="app.js"></script>', "<script>window.__TTM_BUILD__='pages';</script>\n<script src=\"app.js?v=" + VERSION + "\"></script>")
    html = html.replace('<link rel="stylesheet" href="styles.css">', '<link rel="stylesheet" href="styles.css?v=' + VERSION + '">')
    (DOCS / "index.html").write_text(html, encoding="utf-8")
    for f in ("app.js", "styles.css", "icon.svg"):
        shutil.copy(SRC / f, DOCS / f)
    for f in ("apple-touch-icon.png", "icon-192.png", "icon-512.png"):
        if (SRC / f).exists():
            shutil.copy(SRC / f, DOCS / f)
    (DOCS / ".nojekyll").write_text("", encoding="utf-8")
    manifest = {
        "name": "때맞춤 — 반복 일과 D-day", "short_name": "때맞춤", "scope": "./", "display": "standalone",  # start_url 없음 = 추가할 때의 주소(연결 정보 포함)
        "background_color": "#f3f3f1", "theme_color": "#191919", "lang": "ko",
        "icons": [
            {"src": "icon-192.png", "sizes": "192x192", "type": "image/png"},
            {"src": "icon-512.png", "sizes": "512x512", "type": "image/png"},
            {"src": "icon.svg", "sizes": "any", "type": "image/svg+xml"},
        ],
    }
    (DOCS / "manifest.webmanifest").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    sw = """// 때맞춤 서비스 워커 — 화면 파일만 저장해 두고(오프라인에서도 열림), 데이터는 항상 구글 시트에서 가져옵니다.
const CACHE = 'ttaematchum-%s';
const SHELL = ['./', './index.html', './styles.css?v=%s', './app.js?v=%s', './manifest.webmanifest', './icon.svg', './apple-touch-icon.png', './icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // 구글 웹 앱 호출은 건드리지 않음
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
""" % (VERSION, VERSION, VERSION)
    (DOCS / "sw.js").write_text(sw, encoding="utf-8")


if __name__ == "__main__":
    build_gas()
    build_pages()
    for p in sorted(list(GAS.iterdir()) + list(DOCS.iterdir())):
        print(f"{p.relative_to(ROOT)}  {p.stat().st_size // 1024} KB")
