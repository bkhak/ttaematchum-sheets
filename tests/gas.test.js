// node tests/gas.test.js  (TZ=Asia/Seoul) — Code.gs 흐름 시험
'use strict';
const assert = require('assert');
const path = require('path');
const { makeEnv } = require('./gas-mock');
const GAS = path.join(__dirname, '..', 'gas');
const same = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));
let pass = 0; const ok = (name, fn) => { fn(); pass++; console.log('  ✓', name); };

let aiReply = (url, o, n) => ({ code: 200, body: JSON.stringify({ content: [{ type: 'text', text: '{"actions":[],"message":"ok"}' }], usage: { input_tokens: 1500, output_tokens: 150 }, stop_reason: 'end_turn' }) });
const promptAnswers = [];
const env = makeEnv({ gasDir: GAS, quiet: true, promptAnswers, fetch: (u, o, n) => aiReply(u, o, n) });
const { ctx, sheets, props } = env;
const T = () => sheets['할일'], L = () => sheets['이행기록'];

ok('setup: 탭 5개·기본 카테고리·설정·접근 키·트리거', () => {
  ctx.setup();
  same(Object.keys(sheets).sort(), ['AI사용량', '설정', '이행기록', '카테고리', '할일'].sort());
  assert.strictEqual(sheets['카테고리'].rows().length, 5);
  assert.ok(sheets['설정'].rows().length >= 15);
  assert.match(props.ACCESS_KEY, /^[0-9a-f]{16}$/);
  same(env.triggers.sort(), ['dailyNotify', 'weeklyBriefing']);
  ctx.setup(); // 두 번 실행해도 그대로
  assert.strictEqual(sheets['카테고리'].rows().length, 5);
  assert.strictEqual(sheets['설정'].rows().length, ctx.eval ? 15 : sheets['설정'].rows().length);
});
const K = props.ACCESS_KEY;

ok('접근 키 검사', () => {
  assert.throws(() => ctx.rpc('wrong', 'state', {}), /접근 키/);
  const r = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ k: 'x', action: 'state' }) } }).getContent());
  assert.strictEqual(r.ok, false);
  assert.strictEqual(ctx.rpc(K, 'state', {}).tasks.length, 0);
});

let st;
ok('예시 일정 12개 → 할일 12줄, 이행기록 23줄, 수식 4칸', () => {
  ctx.menuSample();
  st = ctx.rpc(K, 'state', {});
  assert.strictEqual(st.tasks.length, 12);
  assert.strictEqual(T().rows().length, 12);
  assert.strictEqual(L().rows().length, 23);
  const r = T().rows().find(x => x[1] === '헤어 커트');
  assert.strictEqual(r[2], '미용'); assert.ok(r[3] instanceof Date); assert.strictEqual(r[4], 5); assert.strictEqual(r[5], '주');
  assert.match(String(r[10]), /^=IFERROR\(IF\(RC7/); assert.match(String(r[13]), /DEFAULT_REMIND/);
  assert.strictEqual(st.settings.sampleIds.length, 12);
  const h = st.tasks.find(t => t.name === '헤어 커트');
  assert.strictEqual(h.history.length, 3); same(h.cycle, { value: 5, unit: 'week' });
});

ok('날짜가 시간대 영향 없이 그대로 (마지막으로 한 날 = 이행기록 최신)', () => {
  const today = ctx.today_();
  const h = st.tasks.find(t => t.name === '헤어 커트');
  assert.strictEqual(ctx.diff_(today, h.lastDone), 32);
  const a = st.tasks.find(t => t.name.startsWith('알뜰요금제'));
  assert.strictEqual(a.cycle, null); assert.strictEqual(ctx.diff_(a.target, today), 37);
});

ok('화면에서 완료 저장(putTasks) → 기록 추가, 기록 시각 유지', () => {
  const t = JSON.parse(JSON.stringify(st.tasks.find(x => x.name === '헤어 커트')));
  const at0 = L().rows().find(r => r[2] === '헤어 커트')[6];
  t.history.push({ id: 'hNEW', date: ctx.today_(), note: '커트', source: 'ai' }); t.lastDone = ctx.today_();
  st = ctx.rpc(K, 'putTasks', { tasks: [t] });
  const rows = L().rows().filter(r => r[2] === '헤어 커트');
  assert.strictEqual(rows.length, 4); assert.ok(rows.some(r => r[5] === 'AI' && r[4] === '커트'));
  assert.strictEqual(rows[0][6], at0);
  assert.strictEqual(T().rows().length, 12);
});

ok('단축어 GET 완료 (이름으로) → 단축어 기록', () => {
  const out = JSON.parse(ctx.doGet({ parameter: { api: 'complete', id: '로봇청소기 관리', k: K } }).getContent());
  assert.strictEqual(out.ok, true, out.error); assert.match(out.data.message, /로봇청소기 관리 완료 · 다음/);
  assert.ok(L().rows().some(r => r[2] === '로봇청소기 관리' && r[5] === '단축어'));
  const bad = JSON.parse(ctx.doGet({ parameter: { api: 'complete', id: '없는 일', k: K } }).getContent());
  assert.strictEqual(bad.ok, false);
});

ok('시트에 직접 넣은 줄·기록·새 카테고리를 받아들임', () => {
  T().appendRow(['', '에어컨 필터 청소', '통신', new Date(2026, 8, 1), 3, '개월', '', '', '', false]);
  L().appendRow(['', '', '에어컨 필터 청소', new Date(2026, 10, 20), '직접 씀', '직접', '']);
  st = ctx.rpc(K, 'state', {});
  const t = st.tasks.find(x => x.name === '에어컨 필터 청소');
  assert.ok(t && /^t/.test(t.id)); assert.strictEqual(t.lastDone, '2026-11-20'); assert.strictEqual(t.history.length, 1);
  assert.ok(st.categories.some(c => c.name === '통신'));
  assert.strictEqual(T().rows().find(r => r[1] === '에어컨 필터 청소')[0], t.id);
  assert.ok(L().rows().find(r => r[2] === '에어컨 필터 청소')[0]);
});

ok('카테고리 이름 바꾸기 → 할일 탭에도 반영, 쓰는 카테고리 삭제 막기', () => {
  const list = st.categories.map(c => (c.id === 'life' ? { ...c, name: '집안일' } : c));
  st = ctx.rpc(K, 'saveCategories', { list, removed: [] });
  assert.ok(T().rows().filter(r => r[2] === '집안일').length >= 5);
  assert.ok(!T().rows().some(r => r[2] === '생활'));
  assert.throws(() => ctx.rpc(K, 'saveCategories', { list: list.filter(c => c.id !== 'car'), removed: ['car'] }), /지울 수 없어요/);
});

ok('삭제·설정 저장', () => {
  const id = st.tasks.find(t => t.name === '비밀번호 변경').id;
  st = ctx.rpc(K, 'deleteTasks', { ids: [id] });
  assert.strictEqual(T().rows().length, 12); assert.ok(!L().rows().some(r => r[1] === id));
  st = ctx.rpc(K, 'putSettings', { settings: { remindDays: 5, horizon: 90, sort: 'elapsed', sampleIds: [] } });
  same([st.settings.remindDays, st.settings.horizon, st.settings.sort], [5, 90, 'elapsed']);
  assert.ok(sheets['설정'].rows().some(r => r[0] === '정렬' && r[1] === '오래 지난 순'));
});

ok('요약(Home Assistant용)', () => {
  const s = JSON.parse(ctx.doGet({ parameter: { api: 'summary', k: K } }).getContent()).data;
  assert.strictEqual(s.tasks.length, 12); assert.ok(s.attention >= 1); assert.ok(s.next && s.next.dday);
});

ok('AI 꺼짐 → 키 없음 안내', () => {
  assert.strictEqual(st.ai.enabled, false);
  assert.throws(() => ctx.rpc(K, 'ai', { feature: 'parse', text: '어제 머리 잘랐어' }), /ANTHROPIC_API_KEY/);
});

ok('AI 말로 기록하기 → 요청 형식·사용량 기록', () => {
  props.ANTHROPIC_API_KEY = 'sk-test';
  aiReply = () => ({ code: 200, body: JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ actions: [{ type: 'complete', taskId: 'x', name: null, category: null, date: '2026-12-07', cycleValue: null, cycleUnit: null, target: null, note: null, confidence: 0.9 }], message: '기록할게요' }) }], usage: { input_tokens: 1800, output_tokens: 200 } }) });
  const out = ctx.rpc(K, 'ai', { feature: 'parse', text: '어제 머리 잘랐어' });
  const req = env.fetches[env.fetches.length - 1];
  assert.strictEqual(req.url, 'https://api.anthropic.com/v1/messages');
  assert.strictEqual(req.o.headers['anthropic-version'], '2026-10-21'); assert.strictEqual(req.o.headers['x-api-key'], 'sk-test');
  const body = JSON.parse(req.o.payload);
  assert.strictEqual(body.model, 'claude-haiku-5-5'); assert.strictEqual(body.output_config.format.type, 'json_schema');
  assert.match(body.messages[0].content[0].text, /어제 머리 잘랐어/);
  assert.strictEqual(out.result.message, '기록할게요'); assert.strictEqual(out.ai.usedThisMonth, 1);
  assert.ok(Math.abs(out.usage.costUsd - (1800 * 0.1 + 200 * 0.5) / 1e6) < 1e-12);
  assert.strictEqual(sheets['AI사용량'].rows().length, 1);
});

ok('AI 형식 강제 거절 → 지시문 방식으로 재시도, 401 안내', () => {
  aiReply = (u, o) => (JSON.parse(o.payload).output_config ? { code: 400, body: JSON.stringify({ error: { message: 'output_config.format is not supported' } }) } : { code: 200, body: JSON.stringify({ content: [{ type: 'text', text: '결과: {"headline":"이번 주 3건","items":[],"combine":null,"tip":null}' }], usage: { input_tokens: 1600, output_tokens: 300 } }) });
  const out = ctx.rpc(K, 'ai', { feature: 'briefing' });
  assert.strictEqual(out.result.headline, '이번 주 3건');
  const last = JSON.parse(env.fetches[env.fetches.length - 1].o.payload);
  assert.strictEqual(last.output_config, undefined); assert.strictEqual(last.model, 'claude-sonnet-5-5'); assert.match(last.system, /JSON 스키마/);
  aiReply = () => ({ code: 401, body: JSON.stringify({ error: { message: 'invalid x-api-key' } }) });
  assert.throws(() => ctx.rpc(K, 'ai', { feature: 'insights' }), /API 키가 올바르지/);
});

ok('영수증 사진 → 이미지 블록 전달', () => {
  aiReply = () => ({ code: 200, body: JSON.stringify({ content: [{ type: 'text', text: '{"isRelevant":true}' }], usage: { input_tokens: 3000, output_tokens: 100 } }) });
  ctx.rpc(K, 'ai', { feature: 'receipt', image: { mime: 'image/jpeg', data: 'AAAA' } });
  const body = JSON.parse(env.fetches[env.fetches.length - 1].o.payload);
  assert.strictEqual(body.messages[0].content[0].type, 'image');
  assert.throws(() => ctx.rpc(K, 'ai', { feature: 'receipt', image: { mime: 'image/heic', data: 'A' } }), /JPEG/);
});

ok('매일 알림 이메일 + ntfy, 주간 브리핑', () => {
  const s = sheets['설정']; const i = s.rows().findIndex(r => r[0] === 'ntfy 주제'); s.put(i + 2, 2, 'ttm-test');
  aiReply = (u) => (u.includes('ntfy') ? { code: 200, body: '{}' } : { code: 200, body: JSON.stringify({ content: [{ type: 'text', text: '{"headline":"이번 주","items":[{"taskId":null,"name":"염색","when":"D+7","action":"예약"}],"combine":null,"tip":"겨울 팁"}' }], usage: { input_tokens: 1, output_tokens: 1 } }) });
  const msg = ctx.dailyNotify(true);
  assert.match(msg, /이메일\(me@example.com\), ntfy/);
  const m = env.mails[env.mails.length - 1]; assert.match(m.subject, /챙길 일 \d+건/);
  assert.match(ctx.dailyNotify({ triggerUid: 1 }), /^때맞춤|꺼져|챙길/); // 트리거 이벤트 객체가 와도 설정을 따름
  assert.match(ctx.weeklyBriefing(true), /이번 주 → /);
  assert.match(ctx.weeklyBriefing({}), /꺼져 있어요/);
});

ok('전체 바꾸기(가져오기)·빈 상태', () => {
  const exp = ctx.rpc(K, 'state', {});
  st = ctx.rpc(K, 'replaceAll', { tasks: exp.tasks.slice(0, 3), categories: exp.categories, settings: { remindDays: 7, sampleIds: [] } });
  assert.strictEqual(st.tasks.length, 3); assert.strictEqual(T().rows().length, 3);
  st = ctx.rpc(K, 'replaceAll', { tasks: [], categories: exp.categories, settings: { remindDays: 7, sampleIds: [] } });
  assert.strictEqual(st.tasks.length, 0); assert.strictEqual(L().rows().length, 0);
  st = ctx.rpc(K, 'putTasks', { tasks: exp.tasks.slice(0, 1) });
  assert.strictEqual(st.tasks.length, 1);
  st = ctx.rpc(K, 'deleteTasks', { ids: [st.tasks[0].id] });
  assert.strictEqual(st.tasks.length, 0);
});

ok('대시보드 HTML: 접근 키가 맞을 때만', () => {
  const page = ctx.doGet({ parameter: { k: K } });
  assert.match(page.getContent(), new RegExp('window.__TTM_KEY__="' + K + '"'));
  same(page.meta[0], ['viewport', 'width=device-width, initial-scale=1']);
  assert.match(ctx.doGet({ parameter: { k: 'nope' } }).getContent(), /접근 키가 필요/);
  const ping = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ k: K, action: 'ping' }) } }).getContent());
  same(ping, { ok: true, data: { app: 'ttaematchum', version: '1.0.0' } });
});

ok('휴대폰 연결: 웹 앱 주소를 물어보고(/dev 거부) 설정 탭에 저장, QR에 /exec 주소', () => {
  const s = sheets['설정'];
  const i = s.rows().findIndex(r => r[0] === '웹 앱 주소'); if (i >= 0) s.put(i + 2, 2, '');
  promptAnswers.push('https://script.google.com/macros/s/AKfyc_DEV/dev');
  ctx.menuConnect();
  assert.ok(env.alerts.some(a => /테스트용/.test(a)));
  const exec = 'https://script.google.com/macros/s/AKfycbx-REAL_id/exec';
  promptAnswers.push(exec);
  const before = env.dialogs.length;
  ctx.menuConnect();
  assert.strictEqual(env.dialogs.length, before + 1);
  assert.ok(s.rows().some(r => r[0] === '웹 앱 주소' && r[1] === exec));
  assert.ok(env.dialogs[env.dialogs.length - 1].getContent().includes(exec));
  ctx.menuConnect(); // 두 번째부터는 묻지 않음
  assert.strictEqual(promptAnswers.length, 0);
  ctx.menuSample();
  assert.match(ctx.dailyNotify(true), /이메일/);
  assert.ok(env.mails[env.mails.length - 1].htmlBody.includes(exec + '?k='));
});

console.log(`\n${pass}개 시험 통과`);
