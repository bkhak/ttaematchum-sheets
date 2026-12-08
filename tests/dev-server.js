// 화면 시험용 서버: 가짜 Apps Script(Code.gs) + Dashboard(google.script.run 흉내) + GitHub Pages(docs/) + /exec(doPost)
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { makeEnv } = require('./gas-mock');
const ROOT = path.join(__dirname, '..');
const PORT = +process.argv[2] || 8095;
const fake = (sys, data) => {
  const find = kw => ((data.tasks || []).find(t => t.name.includes(kw)) || {}).id || null;
  if (sys.includes('입력 도우미')) return { actions: [{ type: 'complete', taskId: find('헤어'), name: null, category: null, date: data.today.slice(0, 10), cycleValue: null, cycleUnit: null, target: null, note: null, confidence: 0.92 }], message: '헤어 커트를 오늘 한 것으로 기록할게요.' };
  if (sys.includes('생활 관리 전문가')) return { category: 'life', cycleValue: 2, cycleUnit: 'month', remindDays: 3, reason: '물 경도에 따라 1~3개월이 일반적이에요.', checklist: ['세정제 준비', '헹굼 2회'], caution: null };
  if (sys.includes('비서')) return { headline: '지난 일 2건 — 이번 주에 처리해요', items: data.within30days.slice(0, 3).map(r => ({ taskId: r.id, name: r.name, when: r.daysLeft < 0 ? `D+${-r.daysLeft} (지남)` : `D-${r.daysLeft}`, action: '오늘 저녁에 하세요.' })), combine: null, tip: null };
  if (sys.includes('분석가')) return { summary: '대체로 계획보다 늦어요.', suggestions: [], observations: [] };
  return { isRelevant: true, date: data.today.slice(0, 10), vendor: '카센터', items: ['엔진오일'], amount: 89000, mileage: 45210, taskId: find('차량'), newTaskName: null, category: 'car', note: '엔진오일 교환', confidence: 0.9, message: '엔진오일 교환 영수증이에요.' };
};
const env = makeEnv({ gasDir: path.join(ROOT, 'gas'), quiet: true, url: `http://localhost:${PORT}/exec`, fetch: (u, o) => {
  if (!u.includes('anthropic')) return { code: 200, body: '{}' };
  const b = JSON.parse(o.payload); const t = b.messages[0].content.slice(-1)[0].text;
  const data = JSON.parse(t.match(/```json\n([\s\S]*?)\n```/)[1]);
  return { code: 200, body: JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(fake(b.system, data)) }], usage: { input_tokens: 1800, output_tokens: 220 } }) };
} });
env.ctx.setup();
env.props.ANTHROPIC_API_KEY = 'sk-test';
const KEY = env.props.ACCESS_KEY;
fs.writeFileSync('/tmp/ttm-gas-key', KEY);
const SHIM = `<script>window.google={script:{run:(function(){function mk(s,f){return new Proxy({},{get(_,n){if(n==='withSuccessHandler')return h=>mk(h,f);if(n==='withFailureHandler')return h=>mk(s,h);return(...args)=>{fetch('/rpc',{method:'POST',body:JSON.stringify({fn:n,args})}).then(r=>r.json()).then(j=>j.ok?(s&&s(j.data)):(f&&f({message:j.error})));};}});}return mk(null,null);})()}};</script>`;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  let body = ''; req.on('data', c => (body += c)); req.on('end', () => {
    try {
      if (u.pathname === '/dash') {
        const out = env.ctx.doGet({ parameter: Object.fromEntries(u.searchParams) });
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(out.getContent().replace('<head>', '<head>' + SHIM + '<meta name="viewport" content="width=device-width, initial-scale=1">'));
      }
      if (u.pathname === '/rpc') {
        const { fn, args } = JSON.parse(body); let out;
        try { out = { ok: true, data: env.ctx[fn](...args) }; } catch (e) { out = { ok: false, error: e.message }; }
        res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(out));
      }
      if (u.pathname === '/exec') {
        const out = req.method === 'POST' ? env.ctx.doPost({ postData: { contents: body } }) : env.ctx.doGet({ parameter: Object.fromEntries(u.searchParams) });
        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); return res.end(out.getContent());
      }
      if (u.pathname.startsWith('/pages/')) {
        const f = path.join(ROOT, 'docs', u.pathname.slice(7) || 'index.html');
        if (fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); return res.end(fs.readFileSync(f)); }
      }
      if (u.pathname === '/sheet') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ task: env.sheets['할일'].rows(), log: env.sheets['이행기록'].rows().length, use: env.sheets['AI사용량'].rows().length })); }
      res.writeHead(404); res.end('not found');
    } catch (e) { res.writeHead(500); res.end(String(e.stack)); }
  });
}).listen(PORT, () => console.log('dev server', PORT, 'key', KEY));
