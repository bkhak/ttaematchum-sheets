/* 때맞춤 — 반복 일과 D-day·경과일 대시보드 (화면 스크립트)
 * 한 파일로 세 가지 방식에서 동작합니다.
 *   server     : 설치형 서버(FastAPI)의 /api 사용 — 가족이 함께 쓰는 SQLite 저장, Claude API(서버에 키 보관)
 *   artifact   : Claude 앱에 게시한 버전 — 내 계정 저장소(db), Claude 호출(sample), 설치·API 키 불필요
 *   standalone : HTML 파일만 열어 쓰는 버전 — 이 브라우저(localStorage)에 저장, AI 없음
 *   gas        : 구글 Apps Script 웹 앱(Dashboard.html) — google.script.run으로 구글 시트에 저장, Claude API는 Code.gs가 호출
 *   pages      : GitHub Pages 웹앱 — 같은 Apps Script 웹 앱 주소를 fetch로 호출(접근 키 필요)
 * D-day 계산 규칙은 app/dday.py 와 같습니다. 한쪽을 바꾸면 다른 쪽도 맞춰 주세요.
 */
{
'use strict';
const BUILD = window.__TTM_BUILD__ || 'server';
const AI_SPEC = window.__AI_SPEC__ || null;
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

/* ---------- 날짜 (모두 'YYYY-MM-DD' 문자열, 시간대 영향 없이 일 단위 계산) ---------- */
const pad = n => String(n).padStart(2, '0');
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dn = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const isoOf = n => { const d = new Date(n * 864e5); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const addDays = (iso, k) => isoOf(dn(iso) + k);
const diff = (a, b) => dn(a) - dn(b);
const validISO = s => typeof s === 'string' && ISO_RE.test(s) && isoOf(dn(s)) === s;
function addCycle(iso, v, u) {
  v = Math.max(1, parseInt(v, 10) || 1);
  if (u === 'day') return addDays(iso, v);
  if (u === 'week') return addDays(iso, 7 * v);
  const [y, m, d] = iso.split('-').map(Number);
  const t = (m - 1) + v * (u === 'year' ? 12 : 1);
  const ny = y + Math.floor(t / 12), nm = t % 12 + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${pad(nm)}-${pad(Math.min(d, last))}`;
}
const wd = iso => WD[new Date(dn(iso) * 864e5).getUTCDay()];
function fmt(iso) {
  if (!iso) return '-';
  const [y, m, d] = iso.split('-').map(Number);
  return `${y !== +S.today.slice(0, 4) ? y + '년 ' : ''}${m}월 ${d}일(${wd(iso)})`;
}
const fmtS = iso => { if (!iso) return '-'; const [, m, d] = iso.split('-').map(Number); return `${m}.${d}(${wd(iso)})`; };
const longDate = iso => { const [y, m, d] = iso.split('-').map(Number); return `${y}년 ${m}월 ${d}일 ${wd(iso)}요일`; };

/* ---------- 계산 ---------- */
const UNIT_KO = { day: '일', week: '주', month: '개월', year: '년' };
const UNIT_DAYS = { day: 1, week: 7, month: 30.44, year: 365.25 };
const cycleLabel = c => (c && c.value ? `${c.value}${UNIT_KO[c.unit] || '일'}마다` : '반복 없음');
const cycleDays = c => (c && c.value ? Math.round(c.value * (UNIT_DAYS[c.unit] || 1) * 10) / 10 : null);
const ddayText = left => (left == null ? '—' : left === 0 ? 'D-Day' : left > 0 ? `D-${left}` : `D+${-left}`);

function computeTask(t, today, remindDefault) {
  const last = t.lastDone || null;
  const autoDue = last && t.cycle && t.cycle.value ? addCycle(last, t.cycle.value, t.cycle.unit) : null;
  const due = t.target || autoDue;
  const elapsed = last ? diff(today, last) : null;
  const left = due ? diff(due, today) : null;
  const span = due && last ? diff(due, last) : null;
  let progress = null;
  if (span && span > 0 && elapsed != null) progress = Math.max(0, elapsed / span);
  else if (left != null && left <= 0) progress = 1;
  const remind = t.remindDays == null || t.remindDays === '' ? remindDefault : +t.remindDays;
  const status = left == null ? 'none' : left < 0 ? 'overdue' : left === 0 ? 'today' : left <= remind ? 'soon' : 'ok';
  return { last, due, autoDue, elapsed, left, progress, status, remind };
}
function intervals(t) {
  const ds = [...new Set((t.history || []).map(h => h.date).filter(validISO))].sort();
  return ds.slice(1).map((d, i) => diff(d, ds[i]));
}

/* ---------- 기본값·아이콘·예시 ---------- */
const ICONS = { home: '집', briefcase: '가방', scissors: '가위', car: '자동차', heart: '하트', tag: '태그', phone: '휴대폰', coffee: '커피', drop: '물방울', wrench: '공구', leaf: '잎', book: '책', wallet: '지갑', cal: '달력', spark: '반짝' };
const icon = k => (ICONS[k] ? k : 'tag');
const svgI = (k, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${k}"/></svg>`;
const DEFAULT_CATS = [
  { id: 'life', name: '생활', color: 1, icon: 'home', order: 1 },
  { id: 'work', name: '일', color: 2, icon: 'briefcase', order: 2 },
  { id: 'beauty', name: '미용', color: 3, icon: 'scissors', order: 3 },
  { id: 'car', name: '자동차', color: 4, icon: 'car', order: 4 },
  { id: 'health', name: '건강', color: 5, icon: 'heart', order: 5 },
];
const DEFAULT_SETTINGS = { remindDays: 7, horizon: 60, sort: 'urgent' };
const STATUS = {
  overdue: { label: '지남', order: 0 }, today: { label: '오늘', order: 1 }, soon: { label: '임박', order: 2 },
  ok: { label: '여유', order: 3 }, none: { label: '목표 없음', order: 4 },
};
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function sampleTasks(today) {
  const ago = n => addDays(today, -n);
  const mk = (name, category, cycle, hist, extra = {}) => ({
    id: uid('t'), name, category, cycle, lastDone: hist.length ? ago(Math.min(...hist)) : null, target: null, remindDays: null, notes: '',
    history: [...hist].sort((a, b) => b - a).map(n => ({ id: uid('h'), date: ago(n), note: '', source: 'manual' })), archived: false, ...extra,
  });
  return [
    mk('수전필터 교체', 'life', { value: 3, unit: 'month' }, [171, 79], { notes: '주방 언더싱크 정수필터' }),
    mk('헤어 커트', 'beauty', { value: 5, unit: 'week' }, [108, 71, 32]),
    mk('염색', 'beauty', { value: 2, unit: 'month' }, [130, 68], { remindDays: 10 }),
    mk('유리창 청소', 'life', { value: 3, unit: 'month' }, [148, 57]),
    mk('알뜰요금제 (개통일)', 'life', null, [176], { target: addDays(today, 37), remindDays: 14, notes: '7개월 할인 끝나기 전 요금제 비교' }),
    mk('차량 정비 (엔진오일)', 'car', { value: 6, unit: 'month' }, [339, 156], { remindDays: 14, notes: '5,000~10,000km 중 먼저 오는 때' }),
    mk('로봇청소기 관리', 'life', { value: 2, unit: 'week' }, [39, 25, 11], { remindDays: 3, notes: '먼지통·브러시·물걸레 패드' }),
    mk('커피머신 디스케일링', 'life', { value: 2, unit: 'month' }, [140, 66]),
    mk('타이어 공기압 점검', 'car', { value: 1, unit: 'month' }, [49, 18], { remindDays: 3 }),
    mk('업무 PC 백업', 'work', { value: 1, unit: 'month' }, [61, 30], { remindDays: 2 }),
    mk('비밀번호 변경', 'work', { value: 3, unit: 'month' }, [84]),
    mk('치과 스케일링', 'health', { value: 1, unit: 'year' }, [301], { remindDays: 21 }),
  ];
}

/* ---------- 들어온 데이터 정리 (저장소·가져오기 데이터는 믿지 않음) ---------- */
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
function cleanTask(v) {
  if (!v || typeof v !== 'object' || !str(v.id, 64) || !str(v.name, 60)) return null;
  const units = ['day', 'week', 'month', 'year'];
  const cyc = v.cycle && +v.cycle.value >= 1 ? { value: Math.min(3650, Math.round(+v.cycle.value)), unit: units.includes(v.cycle.unit) ? v.cycle.unit : 'day' } : null;
  const hist = Array.isArray(v.history) ? v.history.filter(h => h && validISO(h.date)).slice(-200).map(h => ({
    id: str(h.id, 40) || uid('h'), date: h.date, note: str(h.note, 120), source: ['manual', 'ai', 'receipt', 'import', 'shortcut'].includes(h.source) ? h.source : 'manual',
  })) : [];
  const rd = v.remindDays == null || v.remindDays === '' ? null : Math.max(0, Math.min(365, Math.round(+v.remindDays) || 0));
  return {
    id: v.id.slice(0, 64), name: v.name.slice(0, 60), category: str(v.category, 64) || 'life', cycle: cyc,
    lastDone: validISO(v.lastDone) ? v.lastDone : null, target: validISO(v.target) ? v.target : null, remindDays: rd,
    notes: str(v.notes, 500), history: hist, archived: !!v.archived, createdAt: str(v.createdAt, 40) || null, updatedAt: str(v.updatedAt, 40) || null,
  };
}
function cleanCat(v) {
  if (!v || typeof v !== 'object' || !str(v.id, 64) || !str(v.name, 20)) return null;
  return { id: v.id.slice(0, 64), name: v.name.slice(0, 20), color: Math.min(8, Math.max(1, Math.round(+v.color) || 1)), icon: icon(v.icon), order: +v.order || 0 };
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));

/* ---------- 앱 상태 ---------- */
const S = {
  today: todayISO(), mode: '', loaded: false, store: null, ai: null, catsStored: false, sampleIds: null,
  data: { tasks: [], categories: DEFAULT_CATS.map(c => ({ ...c })), settings: { ...DEFAULT_SETTINGS } },
  filter: { cat: 'all', status: 'all', q: '' }, aiOut: null, busy: false, proposal: null,
};
const set = () => S.data.settings;
const catOf = id => S.data.categories.find(c => c.id === id) || { id, name: '기타', color: 8, icon: 'tag', order: 99 };
const taskOf = id => S.data.tasks.find(t => t.id === id);
const rowsAll = () => S.data.tasks.filter(t => !t.archived).map(t => ({ t, c: computeTask(t, S.today, set().remindDays) }));

/* ---------- 저장소 3종: 같은 메서드, 다른 저장 위치 ---------- */
class LocalStore {
  constructor(note) { this.kind = 'local'; this.key = 'ttaematchum.v1'; this.label = note || '이 브라우저(localStorage)에만 저장됩니다. 다른 기기와 공유되지 않으니 가끔 내보내기로 백업하세요.'; }
  read() { try { return JSON.parse(localStorage.getItem(this.key) || 'null') || {}; } catch { return {}; } }
  write(d) { try { localStorage.setItem(this.key, JSON.stringify(d)); } catch { toast('브라우저 저장 공간에 저장하지 못했어요.'); } this.onData(clone(d)); }
  async open(onData) { this.onData = onData; const d = this.read(); this.d = { tasks: d.tasks || [], categories: d.categories || [], settings: d.settings || {} }; onData(clone(this.d)); }
  async putTask(t) { this.putTasks([t]); }
  async putTasks(list) { for (const t of list) { const i = this.d.tasks.findIndex(x => x.id === t.id); if (i >= 0) this.d.tasks[i] = t; else this.d.tasks.push(t); } this.write(this.d); }
  async deleteTasks(ids) { this.d.tasks = this.d.tasks.filter(t => !ids.includes(t.id)); this.write(this.d); }
  async saveCategories(list) { this.d.categories = list; this.write(this.d); }
  async putSettings(s) { this.d.settings = s; this.write(this.d); }
  async replaceAll(d) { this.d = clone(d); this.write(this.d); }
}

class ServerStore {
  constructor() { this.kind = 'server'; this.label = '설치한 서버의 SQLite 파일(data/ttaematchum.db)에 저장됩니다. 같은 주소로 접속하는 가족 모두가 같은 목록을 봅니다.'; }
  token() { try { return localStorage.getItem('ttaematchum.token') || ''; } catch { return ''; } }
  async req(method, path, body, isForm) {
    const h = {}; const tk = this.token(); if (tk) h['X-Access-Token'] = tk;
    if (body && !isForm) h['Content-Type'] = 'application/json';
    let r;
    try { r = await fetch('api/' + path, { method, headers: h, body: body ? (isForm ? body : JSON.stringify(body)) : undefined }); }
    catch { throw new Error('서버에 연결하지 못했어요. 서버가 켜져 있는지 확인하세요.'); }
    if (r.status === 401) { askToken(); throw new Error('접근 토큰이 필요해요.'); }
    if (!r.ok) { let m = ''; try { m = (await r.json()).detail; } catch {} throw new Error(typeof m === 'string' && m ? m : `서버 오류(${r.status})`); }
    return r.json();
  }
  async open(onData) { this.onData = onData; await this.refresh(); }
  async refresh() { const s = await this.req('GET', 'state'); this.ai = s.ai; this.notify = s.notify; this.onData({ tasks: s.tasks, categories: s.categories, settings: s.settings, catsStored: true }); }
  async putTask(t) { await this.req('PUT', 'tasks/' + encodeURIComponent(t.id), t); await this.refresh(); }
  async putTasks(list) { for (const t of list) await this.req('PUT', 'tasks/' + encodeURIComponent(t.id), t); await this.refresh(); }
  async deleteTasks(ids) { for (const id of ids) await this.req('DELETE', 'tasks/' + encodeURIComponent(id)); await this.refresh(); }
  async saveCategories(list, removed) {
    for (const id of removed) await this.req('DELETE', 'categories/' + encodeURIComponent(id));
    for (const c of list) await this.req('PUT', 'categories/' + encodeURIComponent(c.id), c);
    await this.refresh();
  }
  async putSettings(s) { await this.req('PUT', 'settings', s); await this.refresh(); }
  async replaceAll(d) { await this.req('POST', 'import', d); await this.refresh(); }
}

class DbStore { // Claude 앱 버전: 내 계정 전용 경로 data/users/<id>/ 에 항목마다 문서 하나
  constructor() { this.kind = 'db'; this.label = 'Claude 계정의 이 아티팩트 저장소에 저장됩니다(나만 볼 수 있음). 휴대폰·PC 어디서 열어도 같은 목록이 보입니다.'; this.q = {}; }
  async open(onData) {
    const db = await window.claude.use('db');
    if (!db) throw new Error('db');
    const user = await window.claude.use('user');
    const me = user && await user.id();
    if (!me) throw new Error('user');
    this.col = db.collection('data/users/' + me);
    const slow = setTimeout(() => banner('저장소 응답을 기다리는 중이에요…'), 10000);
    this.unsub = this.col.onSnapshot(snap => {
      clearTimeout(slow); banner('');
      const d = { tasks: [], categories: [], settings: {}, fromCache: !!(snap.metadata && snap.metadata.fromCache) };
      for (const doc of snap.docs) {
        const v = doc.data();
        if (!v || typeof v !== 'object') continue;
        if (v.kind === 'task') d.tasks.push(v); else if (v.kind === 'category') d.categories.push(v); else if (v.kind === 'settings') d.settings = v;
      }
      onData(d);
    }, () => { clearTimeout(slow); banner('저장소에서 읽지 못했어요. 잠시 뒤 다시 열어 주세요.'); });
  }
  w(id, fn) { const p = (this.q[id] || Promise.resolve()).then(fn, fn); this.q[id] = p.catch(() => {}); return p; } // 문서마다 한 번에 하나씩
  async putTask(t) { await this.w('task_' + t.id, () => this.col.doc('task_' + t.id).set({ ...t, kind: 'task' })); }
  async putTasks(list) { await Promise.all(list.map(t => this.putTask(t))); }
  async deleteTasks(ids) { await Promise.all(ids.map(id => this.w('task_' + id, () => this.col.doc('task_' + id).delete()))); }
  async saveCategories(list, removed) {
    await Promise.all([...removed.map(id => this.w('cat_' + id, () => this.col.doc('cat_' + id).delete())),
      ...list.map(c => this.w('cat_' + c.id, () => this.col.doc('cat_' + c.id).set({ ...c, kind: 'category' })))]);
  }
  async putSettings(s) { await this.w('settings', () => this.col.doc('settings').set({ ...s, kind: 'settings' })); }
  async replaceAll(d) {
    const keep = new Set(d.tasks.map(t => t.id));
    await this.deleteTasks(S.data.tasks.filter(t => !keep.has(t.id)).map(t => t.id));
    await this.putTasks(d.tasks);
    const ids = new Set(d.categories.map(c => c.id));
    await this.saveCategories(d.categories, S.catsStored ? S.data.categories.filter(c => !ids.has(c.id)).map(c => c.id) : []);
    if (d.settings) await this.putSettings(d.settings);
  }
}

/* ---------- AI: 서버(Claude API) / Claude 앱(sample) ---------- */
function buildAiContext(feature, extra = {}) { // app/context.py 와 같은 모양
  const active = S.data.tasks.filter(t => !t.archived);
  const cats = [...S.data.categories].sort((a, b) => a.order - b.order).map(c => ({ id: c.id, name: c.name }));
  const base = { today: `${S.today} (${wd(S.today)})` };
  if (feature === 'parse') return { ...base, categories: cats, tasks: active.map(t => ({ id: t.id, name: t.name, category: t.category, cycle: cycleLabel(t.cycle).replace('마다', ''), lastDone: t.lastDone, target: t.target })), text: extra.text };
  if (feature === 'suggest') return { ...base, categories: cats, name: extra.name, notes: extra.notes || '' };
  if (feature === 'receipt') return { ...base, categories: cats, tasks: active.map(t => ({ id: t.id, name: t.name, category: t.category })) };
  if (feature === 'briefing') {
    const counts = { overdue: 0, today: 0, soon: 0, ok: 0, none: 0 }; const rows = [];
    for (const { t, c } of rowsAll()) {
      counts[c.status]++;
      if (c.left != null && c.left <= 30) rows.push({ id: t.id, name: t.name, category: catOf(t.category).name, status: c.status, daysLeft: c.left, due: c.due, lastDone: c.last, elapsed: c.elapsed, cycle: cycleLabel(t.cycle).replace('마다', '') });
    }
    rows.sort((a, b) => a.daysLeft - b.daysLeft);
    return { ...base, counts, within30days: rows.slice(0, 20) };
  }
  if (feature === 'insights') {
    const rows = [];
    for (const t of active) {
      const iv = intervals(t); if (!iv.length) continue;
      rows.push({ id: t.id, name: t.name, category: catOf(t.category).name, cycle: cycleLabel(t.cycle).replace('마다', ''), cycleDays: cycleDays(t.cycle), intervals: iv.slice(-8), avgInterval: Math.round(iv.reduce((a, b) => a + b, 0) / iv.length * 10) / 10, records: iv.length + 1, lastDone: t.lastDone });
    }
    return { ...base, tasks: rows };
  }
  throw new Error('unknown feature');
}
const userText = data => '입력 데이터(JSON):\n```json\n' + JSON.stringify(data, null, 1) + '\n```';

class ServerAI {
  constructor(store) { this.store = store; this.where = 'server'; }
  async init() {}
  get available() { return !!(this.store.ai && this.store.ai.enabled); }
  canImages() { return this.available; }
  async run(feature, extra = {}) {
    let out;
    if (feature === 'receipt') { const fd = new FormData(); fd.append('file', extra.blob, 'receipt.jpg'); out = await this.store.req('POST', 'ai/receipt', fd, true); }
    else if (feature === 'parse') out = await this.store.req('POST', 'ai/parse', { text: extra.text });
    else if (feature === 'suggest') out = await this.store.req('POST', 'ai/suggest', { name: extra.name, notes: extra.notes || '' });
    else out = await this.store.req('POST', 'ai/' + feature);
    this.store.refresh().catch(() => {}); // 사용량 표시 갱신
    return out;
  }
}

const SAMPLE_MSG = {
  rate_limited: '요청이 많아 잠시 쉬어야 해요. 조금 뒤 다시 눌러 주세요.', session_expired: 'Claude에 다시 로그인해 주세요.',
  image_rejected: '이 사진은 쓸 수 없어요. JPEG·PNG 사진으로 다시 시도해 주세요.', refused: '이 요청은 처리할 수 없어요. 표현을 바꿔 보세요.',
  invalid_json: '응답을 해석하지 못했어요. 한 번 더 눌러 주세요.', empty_completion: '응답이 비었어요. 더 짧게 다시 써 주세요.',
  prompt_too_large: '데이터가 너무 많아요. 할 일 일부를 보관해 주세요.', cancelled: '취소했어요.',
};
const OFF_CODES = ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'];
class SampleAI {
  constructor() { this.where = 'artifact'; this.fn = null; this.off = false; }
  async init() {
    try { this.fn = window.claude ? await window.claude.use('sample') : null; } catch { this.fn = null; }
    if (this.fn) this.limits = await this.fn.limits().catch(() => null);
  }
  get available() { return !!this.fn && !this.off && !!AI_SPEC; }
  canImages() { return this.available && !!(this.limits && this.limits.images); }
  async run(feature, extra = {}) {
    const spec = AI_SPEC.features[feature];
    const prompt = spec.instructions + '\n\n' + userText(buildAiContext(feature, extra)) +
      '\n\n출력: 아래 JSON 스키마를 만족하는 JSON 객체 하나만 답하세요. 다른 문장은 쓰지 마세요.\n' + JSON.stringify(spec.schema);
    const opts = { modelTier: spec.tier };
    if (extra.blob) opts.images = [extra.blob];
    try { return { result: await this.fn.json(prompt, opts) }; }
    catch (e) {
      const code = e && e.code;
      if (OFF_CODES.includes(code)) { this.off = true; renderAside(); renderAiBar(); throw new Error('Claude 사용이 허용되지 않아 AI 기능을 껐어요.'); }
      if (code === 'images_unavailable') { this.limits = null; renderAiBar(); }
      throw new Error(SAMPLE_MSG[code] || '잠시 문제가 생겼어요. 다시 시도해 주세요.');
    }
  }
}

/* ---------- 구글 시트 버전: Apps Script(google.script.run) 또는 GitHub Pages(fetch) ---------- */
class GasStore {
  constructor(transport) { this.kind = 'gas'; this.t = transport; this.label = '구글 시트(할일·이행기록 탭)에 저장됩니다. 시트에서 직접 고쳐도 다음에 열 때 반영돼요. 웹 앱 주소와 접근 키를 아는 가족 모두 같은 목록을 봅니다.'; }
  call(action, payload) { return this.t(action, payload || {}); }
  async open(onData) { this.onData = onData; await this.refresh(); }
  apply(s) { this.ai = s.ai; this.notify = s.notify; this.onData({ tasks: s.tasks, categories: s.categories, settings: s.settings, catsStored: true }); }
  async refresh() { this.apply(await this.call('state')); }
  async putTask(t) { await this.putTasks([t]); }
  async putTasks(list) { this.apply(await this.call('putTasks', { tasks: list })); }
  async deleteTasks(ids) { this.apply(await this.call('deleteTasks', { ids })); }
  async saveCategories(list, removed) { this.apply(await this.call('saveCategories', { list, removed })); }
  async putSettings(st) { this.apply(await this.call('putSettings', { settings: st })); }
  async replaceAll(d) { this.apply(await this.call('replaceAll', d)); }
}
const gasRunTransport = key => (action, payload) => new Promise((res, rej) => {
  google.script.run.withSuccessHandler(res).withFailureHandler(e => rej(new Error((e && e.message) || String(e)))).rpc(key, action, payload);
});
const fetchTransport = (url, key) => async (action, payload) => {
  let r, j;
  try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ k: key, action, payload }) }); }
  catch { throw new Error('구글 웹 앱에 연결하지 못했어요. ① 웹 앱 주소가 배포 관리의 …/exec 주소인지 ② 배포의 액세스 권한이 \'모든 사용자\'인지 확인하세요.'); }
  try { j = await r.json(); } catch { throw new Error('웹 앱 응답을 읽지 못했어요. 배포의 액세스 권한이 \'모든 사용자\'인지 확인하세요.'); }
  if (!j || !j.ok) throw new Error((j && j.error) || '웹 앱 오류');
  return j.data;
};
const blobB64 = b => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = () => rej(new Error('사진을 읽지 못했어요.')); fr.readAsDataURL(b); });
class GasAI {
  constructor(store) { this.store = store; this.where = 'gas'; }
  async init() {}
  get available() { return !!(this.store.ai && this.store.ai.enabled); }
  canImages() { return this.available; }
  async run(feature, extra = {}) {
    const p = { feature };
    if (extra.text) p.text = extra.text;
    if (extra.name) { p.name = extra.name; p.notes = extra.notes || ''; }
    if (extra.blob) p.image = { mime: extra.blob.type || 'image/jpeg', data: await blobB64(extra.blob) };
    const out = await this.store.call('ai', p);
    if (out && out.ai) this.store.ai = out.ai; // 이번 달 사용량 갱신
    return out;
  }
}
const CONN = { u: 'ttaematchum.gasUrl', k: 'ttaematchum.gasKey' };
function loadConn() { try { return { url: localStorage.getItem(CONN.u) || '', key: localStorage.getItem(CONN.k) || '' }; } catch { return { url: '', key: '' }; } }
function saveConn(url, key) { try { localStorage.setItem(CONN.u, url); localStorage.setItem(CONN.k, key); } catch {} }

/* ---------- 데이터 반영 ---------- */
function onData(d) {
  S.data.tasks = (d.tasks || []).map(cleanTask).filter(Boolean);
  const cats = (d.categories || []).map(cleanCat).filter(Boolean).sort((a, b) => a.order - b.order);
  S.catsStored = cats.length > 0;
  S.data.categories = S.catsStored ? cats : DEFAULT_CATS.map(c => ({ ...c }));
  const st = d.settings || {};
  S.data.settings = {
    remindDays: Number.isFinite(+st.remindDays) && st.remindDays !== '' && st.remindDays != null ? Math.max(0, Math.min(60, +st.remindDays)) : 7,
    horizon: [30, 60, 90, 180].includes(+st.horizon) ? +st.horizon : 60,
    sort: ['urgent', 'elapsed', 'name', 'category'].includes(st.sort) ? st.sort : 'urgent',
    sampleIds: Array.isArray(st.sampleIds) ? st.sampleIds.filter(x => typeof x === 'string').slice(0, 50) : [],
  };
  S.fromCache = !!d.fromCache;
  S.loaded = true;
  renderAll();
}
async function act(fn, okMsg, undo) { // 저장 작업 공통: 실패 알림 + 되돌리기
  try { await fn(); if (okMsg) toast(okMsg, undo); return true; }
  catch (e) { toast((e && e.message) || '저장하지 못했어요.'); return false; }
}

/* ---------- 그리기 ---------- */
function renderAll() {
  if (!S.loaded) return;
  renderHeader(); renderTiles(); renderTimeline(); renderChips(); renderCards(); renderAside(); renderCatStatus(); renderRecent(); renderAiBar();
  if ($('#dlgHist').open && taskOf(histId)) { renderHist(); drawHistFig(); }
}

function renderHeader() {
  const rows = rowsAll();
  const n = k => rows.filter(r => r.c.status === k).length;
  const o = n('overdue'), td = n('today'), s = n('soon');
  let h;
  if (!rows.length) h = '반복 일과를 등록해 보세요';
  else if (o + td + s === 0) h = '모두 여유 있어요';
  else h = [o && `지난 일 ${o}건`, td && `오늘 ${td}건`, s && `곧 할 일 ${s}건`].filter(Boolean).join(', ');
  $('#headline').textContent = h;
  const next = rows.filter(r => r.c.left != null && r.c.left >= 0).sort((a, b) => a.c.left - b.c.left)[0];
  $('#subline').textContent = rows.length ? `· 관리 중 ${rows.length}건${next ? ` · 다음: ${next.t.name} ${ddayText(next.c.left)}` : ''}` : '';
  $('#todayLabel').textContent = longDate(S.today);
  $('#btnRefresh').hidden = !(S.store && typeof S.store.refresh === 'function');
  $('#modeBadge').textContent = { server: '서버 · 가족 공용', gas: '구글 시트 · 가족 공용', db: 'Claude 앱 · 내 계정', local: '이 브라우저' }[S.store ? S.store.kind : ''] || '';
}

function renderTiles() {
  const rows = rowsAll();
  const by = k => rows.filter(r => k.includes(r.c.status));
  const over = by(['overdue']).sort((a, b) => a.c.left - b.c.left);
  const soon = by(['today', 'soon']).sort((a, b) => a.c.left - b.c.left);
  const ok = by(['ok']).sort((a, b) => a.c.left - b.c.left);
  const none = by(['none']);
  const tiles = [
    { k: 'overdue', cls: 't-over', ic: 'alert', lab: '지남', val: over.length, sub: over[0] ? `${over[0].t.name} ${ddayText(over[0].c.left)}` : '없음' },
    { k: 'soon', cls: 't-soon', ic: 'clock', lab: '오늘·임박', val: soon.length, sub: soon[0] ? `${soon[0].t.name} ${ddayText(soon[0].c.left)}` : '없음' },
    { k: 'ok', cls: '', ic: 'cal', lab: '여유', val: ok.length, sub: ok[0] ? `가까운 일 ${ok[0].t.name} ${ddayText(ok[0].c.left)}` : '없음' },
    { k: 'all', cls: '', ic: 'list', lab: '관리 중', val: rows.length, sub: none.length ? `목표일 없이 경과만 ${none.length}건` : `카테고리 ${new Set(rows.map(r => r.t.category)).size}개` },
  ];
  $('#tiles').innerHTML = tiles.map(t => `<button type="button" class="tile ${t.cls}" data-k="${t.k}" aria-pressed="${t.k !== 'all' && S.filter.status === t.k}">
    <span class="lab">${svgI(t.ic)}${t.lab}</span><span class="val num">${t.val}</span><span class="sub">${esc(t.sub)}</span></button>`).join('');
}

/* 일정 띠: 카테고리 줄 × 날짜. 왼쪽 칸 = 이미 지난 일, 세로선 = 오늘 */
let measureCtx;
function textW(s, size = 12, weight = 600) {
  measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
  measureCtx.font = `${weight} ${size}px Pretendard, system-ui, sans-serif`;
  return measureCtx.measureText(s).width;
}
const short = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
function renderTimeline() {
  const el = $('#timeline');
  const H = set().horizon;
  $$('#horizonSeg button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.h === H)));
  const rows = visibleRows(true).filter(r => r.c.left != null);
  if (!rows.length) {
    el.innerHTML = `<div class="tl-empty">${S.data.tasks.length ? '목표일이 있는 할 일이 없어요. 반복 주기나 목표일을 정하면 여기에 나타나요.' : '할 일을 추가하면 앞으로의 일정이 여기에 그려져요.'}</div>`;
    $('#tlLegend').innerHTML = ''; return;
  }
  const W = Math.max(300, el.clientWidth || 800), narrow = W < 560;
  const LG = narrow ? 40 : 96, OZ = narrow ? 44 : 70, R = 10, TOP = 28, ROWH = 24;
  const x0 = LG + OZ, pw = W - x0 - R;
  const X = d => (d < 0 ? LG + 10 + (OZ - 24) * (1 - Math.min(-d, 60) / 60) : x0 + Math.min(d, H) / H * pw);
  const cats = S.data.categories.filter(c => rows.some(r => r.t.category === c.id));
  rows.filter(r => !S.data.categories.some(c => c.id === r.t.category)).forEach(r => { if (!cats.some(c => c.id === r.t.category)) cats.push(catOf(r.t.category)); });
  let y = TOP, lanes = '', marks = '';
  for (const [li, cat] of cats.entries()) {
    const items = rows.filter(r => r.t.category === cat.id).sort((a, b) => a.c.left - b.c.left);
    const inR = items.filter(r => r.c.left <= H), beyond = items.length - inR.length;
    const ends = [];
    const placed = inR.map(r => {
      const x = X(r.c.left), lab = short(r.t.name, narrow ? 7 : 12), w = textW(lab);
      const right = x + 12 + w <= W - R - (beyond ? 26 : 0);
      const a = right ? x - 8 : x - 12 - w, b = right ? x + 12 + w : x + 8;
      let k = 0; while (ends[k] != null && ends[k] > a) k++;
      ends[k] = b + 8;
      return { r, x, k, lab, right };
    });
    const sub = Math.max(1, ends.length), lh = sub * ROWH + 10;
    if (li % 2 === 0) lanes += `<rect x="0" y="${y}" width="${W}" height="${lh}" fill="var(--paper-2)" opacity=".6"/>`;
    lanes += `<g transform="translate(0 ${y + 5 + ROWH / 2})"><circle cx="12" cy="0" r="9" fill="var(--c${cat.color})"/><use href="#i-${icon(cat.icon)}" x="5" y="-7" width="14" height="14" style="color:#fff;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round"/>${narrow ? '' : `<text x="28" y="4" font-size="13" font-weight="600" fill="var(--ink)">${esc(short(cat.name, 5))}</text>`}</g>`;
    for (const p of placed) {
      const cy = y + 5 + p.k * ROWH + ROWH / 2;
      marks += `<g class="hit" tabindex="0" role="button" data-id="${esc(p.r.t.id)}" aria-label="${esc(p.r.t.name)} ${ddayText(p.r.c.left)}">
        <rect x="${p.right ? p.x - 9 : p.x - 14 - textW(p.lab)}" y="${cy - 11}" width="${textW(p.lab) + 24}" height="22" fill="transparent"/>
        <circle class="m" cx="${p.x}" cy="${cy}" r="6" fill="var(--c${cat.color})" stroke="var(--paper)" stroke-width="2"/>
        <text x="${p.right ? p.x + 11 : p.x - 11}" y="${cy + 4}" font-size="12" font-weight="600" text-anchor="${p.right ? 'start' : 'end'}" fill="${p.r.c.status === 'overdue' || p.r.c.status === 'today' ? 'var(--red)' : 'var(--ink-2)'}">${esc(p.lab)}</text></g>`;
    }
    if (beyond) marks += `<text x="${W - R}" y="${y + 5 + ROWH / 2 + 4}" font-size="12" text-anchor="end" fill="var(--ink-2)">+${beyond}<title>${H}일 이후 ${beyond}건</title></text>`;
    y += lh;
  }
  const HH = y + 4;
  let grid = '';
  const ticks = [];
  if (H <= 60) for (let d = 7; d < H; d += narrow && H > 30 ? 14 : 7) ticks.push(d);
  else { let m = addCycle(S.today.slice(0, 8) + '01', 1, 'month'); while (diff(m, S.today) < H) { ticks.push(diff(m, S.today)); m = addCycle(m, 1, 'month'); } }
  for (const d of ticks) {
    if (X(d) - x0 < 34) continue; // '오늘' 글자와 겹치지 않게
    const x = X(d), iso = addDays(S.today, d), [, mm, dd] = iso.split('-').map(Number);
    grid += `<line x1="${x}" x2="${x}" y1="${TOP - 6}" y2="${HH}" stroke="var(--line)"/><text x="${x}" y="${TOP - 12}" font-size="11" text-anchor="middle" fill="var(--ink-2)" class="num">${H > 60 ? mm + '월' : mm + '.' + dd}</text>`;
  }
  const zone = `<rect x="${LG}" y="${TOP - 6}" width="${OZ - 12}" height="${HH - TOP + 6}" rx="6" fill="var(--red-bg)"/><text x="${LG + (OZ - 12) / 2}" y="${TOP - 12}" font-size="11" font-weight="700" text-anchor="middle" fill="var(--red)">지남</text>`;
  const todayL = `<line x1="${x0}" x2="${x0}" y1="${TOP - 6}" y2="${HH}" stroke="var(--ink)" stroke-width="1.5"/><text x="${x0}" y="${TOP - 12}" font-size="11" font-weight="700" text-anchor="middle" fill="var(--ink)">오늘</text>`;
  el.innerHTML = `<svg width="${W}" height="${HH}" viewBox="0 0 ${W} ${HH}" role="img" aria-label="앞으로 ${H}일 일정. 카테고리별 줄에 할 일이 목표일 위치에 점으로 표시됩니다.">${lanes}${zone}${grid}${todayL}${marks}</svg>`;
  $('#tlLegend').innerHTML = narrow ? cats.map(c => `<span><i class="dot" style="background:var(--c${c.color})"></i>${esc(c.name)}</span>`).join('') : '';
}

function visibleRows(ignoreStatus) {
  const f = S.filter, q = f.q.trim().toLowerCase();
  return rowsAll().filter(({ t, c }) =>
    (f.cat === 'all' || t.category === f.cat) &&
    (!q || t.name.toLowerCase().includes(q) || (t.notes || '').toLowerCase().includes(q)) &&
    (ignoreStatus || f.status === 'all' || (f.status === 'soon' ? ['today', 'soon'].includes(c.status) : c.status === f.status)));
}
function sortRows(rows) {
  const s = set().sort, far = 1e9;
  const key = {
    urgent: r => [r.c.left == null ? far : r.c.left, -(r.c.elapsed || 0)],
    elapsed: r => [-(r.c.elapsed == null ? -far : r.c.elapsed), 0],
    name: r => [r.t.name, 0],
    category: r => [catOf(r.t.category).order, r.c.left == null ? far : r.c.left],
  }[s];
  return rows.sort((a, b) => { const A = key(a), B = key(b); for (let i = 0; i < 2; i++) { if (A[i] < B[i]) return -1; if (A[i] > B[i]) return 1; } return 0; });
}

function renderChips() {
  const rows = rowsAll();
  const chip = (id, label, n, c) => `<button type="button" class="fchip" data-cat="${esc(id)}" aria-pressed="${S.filter.cat === id}">${c ? `<span class="dot" style="background:var(--c${c.color})"></span>` : ''}${esc(label)} <span class="n num">${n}</span></button>`;
  $('#catChips').innerHTML = chip('all', '전체', rows.length) + S.data.categories.map(c => chip(c.id, c.name, rows.filter(r => r.t.category === c.id).length, c)).join('');
  $('#sort').value = set().sort;
  const note = $('#filterNote');
  if (S.filter.status !== 'all') {
    note.hidden = false;
    note.innerHTML = `<span>${esc({ overdue: '지난 일', soon: '오늘·임박', ok: '여유 있는 일' }[S.filter.status])}만 보는 중</span><button type="button" class="btn ghost sm" data-clear>모두 보기</button>`;
  } else note.hidden = true;
}

function cardHTML({ t, c }) {
  const cat = catOf(t.category);
  const big = c.left != null ? ddayText(c.left) : c.elapsed != null ? `D+${c.elapsed}` : '—';
  const chip = { overdue: `${c.left != null ? -c.left : ''}일 지남`, today: '오늘', soon: '임박', ok: '여유', none: c.elapsed != null ? '경과' : '날짜 없음' }[c.status];
  const dueLine = c.due ? `목표 ${fmt(c.due)}${t.target ? ' · 직접 정함' : ''}` : '목표일 없이 경과일만 셉니다';
  const lastLine = c.last ? (c.elapsed < 0 ? `${fmtS(c.last)} 시작 예정` : `마지막 ${fmtS(c.last)} · ${c.elapsed}일 경과`) : '아직 기록 없음';
  const pct = c.progress == null ? 0 : Math.min(1, c.progress) * 100;
  return `<article class="card ${c.status}" data-id="${esc(t.id)}">
    <div class="head">
      <span class="cat-ic" style="background:var(--c${cat.color})" title="${esc(cat.name)}">${svgI(icon(cat.icon))}</span>
      <div data-act="open" style="cursor:pointer"><div class="title">${esc(t.name)}</div><div class="meta">${esc(cat.name)} · ${cycleLabel(t.cycle)}</div></div>
      <button type="button" class="icon-btn more" data-act="open" aria-label="${esc(t.name)} 기록 보기·수정">${svgI('more')}</button>
    </div>
    <div class="big"><span class="dnum">${big}</span><button type="button" class="btn sm done" data-act="done" aria-label="${esc(t.name)} 오늘 완료">${svgI('check')}완료</button></div>
    <div class="due"><span class="chip ${c.status}">${chip}</span> ${dueLine}</div>
    <div class="bar" role="img" aria-label="주기 진행 ${Math.round(pct)}%"><i style="width:${c.status === 'none' ? 0 : pct}%"></i></div>
    <div class="foot">${lastLine}</div>
  </article>`;
}
function renderCards() {
  const el = $('#cards');
  if (!S.data.tasks.length && S.fromCache) { el.innerHTML = '<div class="empty"><div class="thinking" style="justify-content:center">저장된 목록을 불러오는 중…</div></div>'; return; }
  if (!S.data.tasks.length) {
    el.innerHTML = `<div class="empty"><h3>아직 관리 중인 일이 없어요</h3><p>수전필터 교체, 헤어 커트, 차량 정비처럼 주기적으로 하는 일을 등록하면<br>마지막으로 한 날부터 며칠 지났는지, 다음까지 며칠 남았는지 보여 드려요.</p>
      <div class="row"><button class="btn primary" type="button" data-empty="add">${svgI('plus')}직접 추가</button><button class="btn" type="button" data-empty="sample">예시 일정으로 시작</button></div></div>`;
    $('#sampleNote').hidden = true; return;
  }
  const rows = sortRows(visibleRows(false));
  el.innerHTML = rows.length ? rows.map(cardHTML).join('') : `<div class="empty"><h3>조건에 맞는 할 일이 없어요</h3><p>필터나 검색어를 바꿔 보세요.</p><div class="row"><button class="btn" type="button" data-clear>필터 풀기</button></div></div>`;
  const ids = set().sampleIds || [];
  $('#sampleNote').hidden = !ids.some(id => taskOf(id));
}

/* ---------- 오른쪽: AI 도우미 · 카테고리별 상태 · 최근 기록 ---------- */
function aiReady() { return !!(S.ai && S.ai.available); }
function renderAside() {
  const box = $('#aiPanel');
  if (!aiReady()) {
    const why = {
      server: '서버의 .env 파일에 ANTHROPIC_API_KEY를 넣고 다시 시작하면 말로 기록하기, 주기 추천, 이번 주 브리핑, 패턴 분석, 영수증 인식을 쓸 수 있어요.',
      gas: 'Apps Script 편집기 › 프로젝트 설정(톱니) › 스크립트 속성에 ANTHROPIC_API_KEY를 넣으면 말로 기록하기, 주기 추천, 이번 주 브리핑, 패턴 분석, 영수증 인식을 쓸 수 있어요. 시트 설정 탭의 \'AI 사용\'이 켜기인지도 확인하세요.',
      db: 'Claude 사용을 허용하지 않았거나 이 화면에서 Claude를 부를 수 없어요. 아티팩트를 Claude 앱에서 열면 쓸 수 있어요.',
      local: 'AI 기능은 서버 설치 버전(Claude API 키)이나 Claude 앱에 게시한 버전에서 쓸 수 있어요.',
    }[S.store ? S.store.kind : 'local'];
    box.innerHTML = `<p class="muted small" style="margin:0">${esc(why)}</p>`; return;
  }
  let html = `<div class="ai-actions"><button class="btn sm" type="button" data-ai="briefing">${svgI('list')}이번 주 브리핑</button><button class="btn sm" type="button" data-ai="insights">${svgI('chart')}패턴 분석</button></div><div class="ai-out" id="aiOut">`;
  const o = S.aiOut;
  if (o && o.loading) html += `<div class="thinking">${esc(o.loading)}</div>`;
  else if (o && o.error) html += `<p class="note">${esc(o.error)}</p>`;
  else if (o && o.kind === 'briefing') {
    const r = o.result || {};
    html += `<p class="headline">${esc(r.headline)}</p><ol>${(r.items || []).slice(0, 8).map(i => `<li><b>${taskOf(i.taskId) ? `<a href="#" data-open="${esc(i.taskId)}">${esc(i.name)}</a>` : esc(i.name)}</b><span class="when">${esc(i.when)}</span><div>${esc(i.action)}</div></li>`).join('')}</ol>`;
    if (r.combine) html += `<p class="note">함께 하면 좋아요 · ${esc(r.combine)}</p>`;
    if (r.tip) html += `<p class="note">${esc(r.tip)}</p>`;
  } else if (o && o.kind === 'insights') {
    const r = o.result || {};
    html += `<p class="headline">${esc(r.summary)}</p>`;
    const sug = (r.suggestions || []).filter(x => taskOf(x.taskId)).slice(0, 5);
    if (sug.length) html += `<ul>${sug.map((x, i) => { const same = taskOf(x.taskId).cycle && taskOf(x.taskId).cycle.value === x.cycleValue && taskOf(x.taskId).cycle.unit === x.cycleUnit;
      return `<li><div class="sug"><b>${esc(x.name)}</b>${same ? '<span class="chip">주기 유지</span>' : `<button class="btn sm" type="button" data-sug="${i}">${esc(x.currentCycle)} → ${esc(x.cycleValue + (UNIT_KO[x.cycleUnit] || '일'))} 적용</button>`}</div><div class="when">${esc(x.reason)}</div></li>`; }).join('')}</ul>`;
    else html += '<p class="note">주기를 바꿀 만한 일은 없어요.</p>';
    if ((r.observations || []).length) html += `<ul style="margin-top:8px">${r.observations.slice(0, 3).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  } else html += '<p class="note" style="margin:0">버튼을 누르면 지금 목록으로 정리해 드려요.</p>';
  html += '</div>';
  if ((S.store.kind === 'server' || S.store.kind === 'gas') && S.store.ai) {
    const a = S.store.ai;
    html += `<div class="usage">이번 달 AI ${a.usedThisMonth}회 · 약 ${Number(a.costKrwThisMonth || 0).toLocaleString('ko-KR')}원${a.monthlyLimit ? ` · 한도 ${a.monthlyLimit}회` : ''}</div>`;
  } else if (S.store.kind === 'db') html += '<div class="usage">Claude 앱 사용량에서 차감돼요. 처음 누를 때 허용 여부를 물어요.</div>';
  box.innerHTML = html;
}
function renderCatStatus() {
  const rows = rowsAll(), keys = ['overdue', 'today', 'soon', 'ok', 'none'];
  const data = S.data.categories.map(c => { const rs = rows.filter(r => r.t.category === c.id); return { c, n: rs.length, k: keys.map(k => rs.filter(r => r.c.status === k).length) }; }).filter(x => x.n);
  const max = Math.max(1, ...data.map(x => x.n));
  $('#catStatus').innerHTML = data.length ? data.map(x => `<div class="srow"><span class="nm"><i class="dot" style="background:var(--c${x.c.color})"></i>${esc(x.c.name)}</span>
    <div class="stack" style="width:${x.n / max * 100}%">${x.k.map((v, i) => v ? `<i class="s-${keys[i]}" style="flex:${v}" title="${esc(x.c.name)} · ${STATUS[keys[i]].label} ${v}건"></i>` : '').join('')}</div><span class="n">${x.n}</span></div>`).join('')
    : '<p class="muted small" style="margin:0">할 일이 생기면 카테고리별로 보여 드려요.</p>';
}
function renderRecent() {
  const all = [];
  for (const t of S.data.tasks) for (const h of t.history || []) all.push({ t, h });
  all.sort((a, b) => (a.h.date < b.h.date ? 1 : -1));
  const src = { ai: 'AI', receipt: '영수증', shortcut: '단축어' };
  $('#recent').innerHTML = all.length ? all.slice(0, 8).map(({ t, h }) => `<li><span class="d">${fmtS(h.date)}</span><span class="t"><i class="dot" style="background:var(--c${catOf(t.category).color})"></i><a href="#" data-open="${esc(t.id)}">${esc(t.name)}</a>${src[h.source] ? `<span class="chip">${src[h.source]}</span>` : ''}${h.note ? `<span class="muted">${esc(h.note)}</span>` : ''}</span></li>`).join('')
    : '<li class="muted small">완료를 누르면 여기에 쌓여요.</li>';
}

/* ---------- AI 빠른 입력 · 제안 확인 ---------- */
function renderAiBar() {
  const on = aiReady();
  $('#aiBar').hidden = !on || !S.loaded;
  $('#receiptBtn').hidden = !(on && S.ai.canImages());
  $('#btnSuggest').hidden = !on;
  renderProposal();
}
function describe(a) {
  const t = a.taskId ? taskOf(a.taskId) : null;
  if (a.type === 'complete') return t ? `완료 기록 · ${t.name} · ${fmt(a.date)}${a.note ? ' · ' + a.note : ''}` : '';
  if (a.type === 'create') return a.name ? `새로 등록 · ${a.name} · ${catOf(a.category).name} · ${a.cycleValue ? a.cycleValue + (UNIT_KO[a.cycleUnit] || '일') + '마다' : '반복 없음'}${a.date ? ' · 마지막 ' + fmt(a.date) : ''}${a.target ? ' · 목표 ' + fmt(a.target) : ''}` : '';
  if (a.type === 'update' && t) {
    const ch = [];
    if (a.name && a.name !== t.name) ch.push(`이름 → ${a.name}`);
    if (a.category && a.category !== t.category) ch.push(`카테고리 → ${catOf(a.category).name}`);
    if (a.cycleValue) ch.push(`주기 → ${a.cycleValue}${UNIT_KO[a.cycleUnit] || '일'}`);
    if (a.target) ch.push(`목표일 → ${fmt(a.target)}`);
    if (a.date) ch.push(`마지막으로 한 날 → ${fmt(a.date)}`);
    return ch.length ? `변경 · ${t.name} · ${ch.join(', ')}` : '';
  }
  return '';
}
function normAction(a) { // AI가 준 값 검증: 날짜 형식·미래 완료일·카테고리
  if (!a || !['complete', 'create', 'update'].includes(a.type)) return null;
  const units = ['day', 'week', 'month', 'year'];
  const x = {
    type: a.type, taskId: typeof a.taskId === 'string' ? a.taskId : null, name: str(a.name, 60) || null,
    category: S.data.categories.some(c => c.id === a.category) ? a.category : null,
    date: validISO(a.date) ? a.date : null, cycleValue: Number.isInteger(a.cycleValue) && a.cycleValue > 0 ? Math.min(a.cycleValue, 3650) : null,
    cycleUnit: units.includes(a.cycleUnit) ? a.cycleUnit : null, target: validISO(a.target) ? a.target : null,
    note: str(a.note, 120), confidence: typeof a.confidence === 'number' ? a.confidence : 0.5, source: a.source || 'ai',
  };
  if (x.cycleValue && !x.cycleUnit) x.cycleUnit = 'day';
  if (x.type === 'complete') { if (!x.date) x.date = S.today; if (x.date > S.today) return null; }
  if (x.type === 'create' && !x.category) x.category = S.data.categories[0].id;
  if (x.type === 'create' && x.date && x.date > S.today) x.date = null;
  return describe(x) ? x : null;
}
function renderProposal() {
  const el = $('#proposal'), p = S.proposal;
  if (!p) { el.innerHTML = ''; return; }
  if (p.loading) { el.innerHTML = `<div class="proposal"><div class="thinking">${esc(p.loading)}</div></div>`; return; }
  el.innerHTML = `<div class="proposal"><p class="msg">${esc(p.message || '')}</p>${p.extra ? `<p class="muted small" style="margin:-4px 0 8px">${esc(p.extra)}</p>` : ''}
    ${p.actions.map((a, i) => `<label class="act"><input type="checkbox" data-pi="${i}" ${a.confidence >= 0.5 ? 'checked' : ''}><span>${esc(describe(a))}${a.confidence < 0.6 ? ' <span class="chip soon">확인 필요</span>' : ''}</span></label>`).join('')}
    <div class="row"><button class="btn sm" type="button" data-prop="cancel">닫기</button>${p.actions.length ? '<button class="btn sm primary" type="button" data-prop="apply">선택한 내용 반영</button>' : ''}</div></div>`;
}
async function runParse(text) {
  if (S.busy) return; S.busy = true;
  S.proposal = { loading: 'Claude가 문장을 읽는 중…' }; renderProposal();
  try {
    const out = await S.ai.run('parse', { text });
    const r = out.result || {};
    S.proposal = { message: r.message || '', actions: (r.actions || []).slice(0, 5).map(normAction).filter(Boolean) };
    if (!S.proposal.actions.length && !S.proposal.message) S.proposal.message = '기록할 내용을 찾지 못했어요. 예: "어제 머리 잘랐어"';
    $('#aiInput').value = '';
  } catch (e) { S.proposal = { message: e.message, actions: [] }; }
  S.busy = false; renderProposal();
}
async function shrink(file) { // 1280px로 줄여 보내 비용·시간 절약
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    return await new Promise(res => cv.toBlob(b => res(b || file), 'image/jpeg', 0.85));
  } catch { return file; }
}
async function runReceipt(file) {
  if (S.busy || !file) return; S.busy = true;
  S.proposal = { loading: '사진을 읽는 중… (10~30초)' }; renderProposal();
  try {
    const blob = await shrink(file);
    const r = (await S.ai.run('receipt', { blob })).result || {};
    const acts = [];
    if (r.isRelevant && validISO(r.date)) {
      const note = str(r.note, 120);
      if (r.taskId && taskOf(r.taskId)) acts.push({ type: 'complete', taskId: r.taskId, date: r.date, note, confidence: r.confidence, source: 'receipt' });
      else if (r.newTaskName) acts.push({ type: 'create', name: r.newTaskName, category: r.category, date: r.date, note, confidence: Math.min(r.confidence || 0.5, 0.59), source: 'receipt' });
    }
    const extra = [r.vendor, (r.items || []).slice(0, 4).join(', '), r.amount ? Number(r.amount).toLocaleString('ko-KR') + '원' : '', r.mileage ? Number(r.mileage).toLocaleString('ko-KR') + 'km' : ''].filter(Boolean).join(' · ');
    S.proposal = { message: r.message || '사진에서 기록할 내용을 찾지 못했어요.', extra, actions: acts.map(normAction).filter(Boolean) };
  } catch (e) { S.proposal = { message: e.message, actions: [] }; }
  S.busy = false; renderProposal();
}
function applyOne(a, now) { // 동작 하나를 할 일 객체로 바꿔 돌려줌
  if (a.type === 'complete') return completeCopy(taskOf(a.taskId), a.date, a.note || '', undefined, a.source);
  if (a.type === 'create') {
    const t = { id: uid('t'), name: a.name, category: a.category, cycle: a.cycleValue ? { value: a.cycleValue, unit: a.cycleUnit } : null, lastDone: a.date, target: a.target, remindDays: null, notes: '', history: a.date ? [{ id: uid('h'), date: a.date, note: a.note || '', source: a.source }] : [], archived: false, createdAt: now };
    return t;
  }
  const t = clone(taskOf(a.taskId));
  if (a.name) t.name = a.name; if (a.category) t.category = a.category;
  if (a.cycleValue) t.cycle = { value: a.cycleValue, unit: a.cycleUnit };
  if (a.target) t.target = a.target; if (a.date) t.lastDone = a.date;
  return t;
}
async function applyProposal() {
  const p = S.proposal; if (!p) return;
  const picked = $$('#proposal input[data-pi]').filter(x => x.checked).map(x => p.actions[+x.dataset.pi]);
  if (!picked.length) { S.proposal = null; renderProposal(); return; }
  const now = new Date().toISOString();
  const before = {}, created = [], out = new Map();
  for (const a of picked) {
    const prevId = a.taskId;
    if (prevId && taskOf(prevId) && !before[prevId]) before[prevId] = clone(taskOf(prevId));
    const base = prevId && out.has(prevId) ? out.get(prevId) : null;
    let t;
    if (base) { const keep = S.data.tasks; S.data.tasks = keep.map(x => (x.id === prevId ? base : x)); t = applyOne(a, now); S.data.tasks = keep; }
    else t = applyOne(a, now);
    if (!t) continue;
    if (a.type === 'create') created.push(t.id);
    out.set(t.id, t);
  }
  S.proposal = null; renderProposal();
  await act(() => S.store.putTasks([...out.values()]), `${out.size}건 반영했어요`, async () => {
    if (created.length) await S.store.deleteTasks(created);
    if (Object.keys(before).length) await S.store.putTasks(Object.values(before));
  });
}

/* ---------- 완료 처리 ---------- */
function completeCopy(t0, date, note, nextTarget, source = 'manual') {
  if (!t0) return null;
  const t = clone(t0);
  t.history = [...(t.history || []), { id: uid('h'), date, note: note || '', source }].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(-200);
  t.lastDone = t.history[t.history.length - 1].date;
  const auto = t.cycle ? addCycle(t.lastDone, t.cycle.value, t.cycle.unit) : null;
  if (nextTarget === undefined) t.target = t.cycle ? null : (t.target && t.target > date ? t.target : null);
  else t.target = nextTarget && nextTarget !== auto ? nextTarget : null;
  return t;
}
async function quickDone(id) {
  const t = taskOf(id); if (!t) return;
  if (!t.cycle) { openDone(id); return; } // 반복 없는 일은 다음 목표일을 물어봄
  if ((t.history || []).some(h => h.date === S.today)) { toast('오늘 이미 완료로 기록돼 있어요.'); return; }
  const prev = clone(t), nt = completeCopy(t, S.today, '');
  const c = computeTask(nt, S.today, set().remindDays);
  await act(() => S.store.putTask(nt), `${t.name} 완료 · 다음 ${fmt(c.due)}`, () => S.store.putTask(prev));
}

/* ---------- 할 일 추가·수정 ---------- */
let editId = null;
function openTask(id) {
  editId = id || null;
  const t = id ? taskOf(id) : null;
  $('#taskTitle').textContent = t ? '할 일 수정' : '할 일 추가';
  $('#fCat').innerHTML = S.data.categories.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  $('#fName').value = t ? t.name : '';
  $('#fCat').value = t ? t.category : (S.filter.cat !== 'all' ? S.filter.cat : S.data.categories[0].id);
  $('#fLast').value = t ? (t.lastDone || '') : S.today;
  $('#fNoCycle').checked = !!t && !t.cycle;
  $('#fCycleVal').value = t && t.cycle ? t.cycle.value : '';
  $('#fCycleUnit').value = t && t.cycle ? t.cycle.unit : 'month';
  $('#fTarget').value = t ? (t.target || '') : '';
  $('#fRemind').value = t && t.remindDays != null ? t.remindDays : '';
  $('#fRemind').placeholder = String(set().remindDays);
  $('#fNotes').value = t ? t.notes : '';
  $('#btnDelete').hidden = !t;
  $('#suggestBox').innerHTML = '';
  syncCycle(); taskPreview();
  $('#dlgTask').showModal();
  if (!t) $('#fName').focus();
}
function syncCycle() { const off = $('#fNoCycle').checked; $('#fCycleVal').disabled = off; $('#fCycleUnit').disabled = off; }
function readForm() {
  const v = parseInt($('#fCycleVal').value, 10), r = $('#fRemind').value;
  return {
    name: $('#fName').value.trim().slice(0, 60), category: $('#fCat').value,
    lastDone: validISO($('#fLast').value) ? $('#fLast').value : null,
    cycle: !$('#fNoCycle').checked && v >= 1 ? { value: Math.min(v, 3650), unit: $('#fCycleUnit').value } : null,
    target: validISO($('#fTarget').value) ? $('#fTarget').value : null,
    remindDays: r === '' ? null : Math.max(0, Math.min(365, parseInt(r, 10) || 0)), notes: $('#fNotes').value.slice(0, 500),
  };
}
function taskPreview() {
  const f = readForm(), c = computeTask(f, S.today, set().remindDays);
  $('#taskPreview').innerHTML = c.due
    ? `다음 목표 <b>${fmt(c.due)}</b> · <b>${ddayText(c.left)}</b>${c.elapsed != null && c.elapsed >= 0 ? ` · 마지막으로 한 날부터 ${c.elapsed}일 경과` : ''}`
    : c.elapsed != null ? `목표일 없음 · 경과 <b>D+${c.elapsed}</b>` : '마지막으로 한 날이나 목표일을 넣으면 D-day를 계산해요.';
}
async function saveTask(e) {
  e.preventDefault();
  const f = readForm();
  if (!f.name) { $('#fName').focus(); return; }
  const now = new Date().toISOString();
  let t, prev = null;
  if (editId && taskOf(editId)) { prev = clone(taskOf(editId)); t = { ...clone(prev), ...f, updatedAt: now }; }
  else t = { id: uid('t'), ...f, history: f.lastDone && f.lastDone <= S.today ? [{ id: uid('h'), date: f.lastDone, note: '', source: 'manual' }] : [], archived: false, createdAt: now, updatedAt: now };
  $('#dlgTask').close();
  await act(() => S.store.putTask(t), prev ? '저장했어요' : `${t.name}을(를) 추가했어요`, prev ? () => S.store.putTask(prev) : () => S.store.deleteTasks([t.id]));
}
async function deleteTask() {
  const t = taskOf(editId); if (!t) return;
  if (!(await confirmBox('할 일 삭제', `'${t.name}'과(와) 이행 기록 ${t.history.length}개를 지울까요?`, '삭제'))) return;
  const prev = clone(t);
  $('#dlgTask').close();
  await act(() => S.store.deleteTasks([t.id]), '삭제했어요', () => S.store.putTask(prev));
}
async function runSuggest() {
  const name = $('#fName').value.trim(); const box = $('#suggestBox');
  if (!name) { $('#fName').focus(); return; }
  if (S.busy) return; S.busy = true;
  box.innerHTML = '<div class="suggest"><div class="thinking">알맞은 주기를 찾는 중…</div></div>';
  try {
    const r = (await S.ai.run('suggest', { name, notes: $('#fNotes').value })).result || {};
    const units = ['day', 'week', 'month', 'year'];
    const ok = Number.isInteger(r.cycleValue) && r.cycleValue > 0 && units.includes(r.cycleUnit);
    S.suggest = { category: S.data.categories.some(c => c.id === r.category) ? r.category : null, cycleValue: ok ? r.cycleValue : null, cycleUnit: ok ? r.cycleUnit : null,
      remindDays: Number.isInteger(r.remindDays) ? Math.max(0, Math.min(60, r.remindDays)) : null, checklist: (r.checklist || []).filter(x => typeof x === 'string').slice(0, 5) };
    const s = S.suggest;
    box.innerHTML = `<div class="suggest"><b>${esc(s.category ? catOf(s.category).name : '')}${s.cycleValue ? ` · ${s.cycleValue}${UNIT_KO[s.cycleUnit]}마다` : ''}${s.remindDays != null ? ` · ${s.remindDays}일 전 알림` : ''}</b>
      <span>${esc(r.reason)}</span>${s.checklist.length ? `<ul>${s.checklist.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${r.caution ? `<span class="muted">${esc(r.caution)}</span>` : ''}
      <div><button class="btn sm primary" type="button" data-sg="apply">이대로 채우기</button></div></div>`;
  } catch (err) { box.innerHTML = `<div class="suggest">${esc(err.message)}</div>`; }
  S.busy = false;
}
function applySuggest() {
  const s = S.suggest; if (!s) return;
  if (s.category) $('#fCat').value = s.category;
  if (s.cycleValue) { $('#fNoCycle').checked = false; $('#fCycleVal').value = s.cycleValue; $('#fCycleUnit').value = s.cycleUnit; }
  if (s.remindDays != null) $('#fRemind').value = s.remindDays;
  if (!$('#fNotes').value.trim() && s.checklist.length) $('#fNotes').value = s.checklist.map(x => '· ' + x).join('\n');
  $('#suggestBox').innerHTML = ''; syncCycle(); taskPreview();
}

/* ---------- 완료 기록 대화상자 ---------- */
let doneId = null;
function openDone(id) {
  const t = taskOf(id); if (!t) return;
  doneId = id;
  $('#doneTitle').textContent = `${t.name} 완료`;
  $('#dDate').value = S.today; $('#dDate').max = S.today; $('#dNote').value = '';
  updDoneNext(true);
  $('#dlgDone').showModal();
}
function updDoneNext(reset) {
  const t = taskOf(doneId); if (!t) return;
  const d = validISO($('#dDate').value) ? $('#dDate').value : S.today;
  const auto = t.cycle ? addCycle(d, t.cycle.value, t.cycle.unit) : '';
  if (reset || $('#dNext').dataset.auto === '1') { $('#dNext').value = auto || (t.target && t.target > d ? t.target : ''); $('#dNext').dataset.auto = '1'; }
  $('#dNextHint').textContent = t.cycle ? `${cycleLabel(t.cycle).replace('마다', '')} 주기로 계산한 날짜예요. 바꾸면 이번 한 번만 그 날짜를 써요.` : '반복하지 않는 일이에요. 다음 목표일이 있으면 넣고, 없으면 비워 두세요.';
}
async function saveDone(e) {
  e.preventDefault();
  const t = taskOf(doneId); if (!t) return;
  const d = $('#dDate').value;
  if (!validISO(d) || d > S.today) { $('#dDate').focus(); return; }
  const next = validISO($('#dNext').value) ? $('#dNext').value : '';
  const prev = clone(t), nt = completeCopy(t, d, $('#dNote').value.trim().slice(0, 120), next);
  $('#dlgDone').close();
  const c = computeTask(nt, S.today, set().remindDays);
  await act(() => S.store.putTask(nt), `${t.name} 완료${c.due ? ' · 다음 ' + fmt(c.due) : ''}`, () => S.store.putTask(prev));
}

/* ---------- 이행 기록 대화상자 (간격 막대 + 설정 주기 기준선) ---------- */
let histId = null;
function openHist(id) { if (!taskOf(id)) return; histId = id; renderHist(); $('#dlgHist').showModal(); drawHistFig(); }
function renderHist() {
  const t = taskOf(histId); if (!t) return;
  const iv = intervals(t), c = computeTask(t, S.today, set().remindDays);
  $('#histTitle').textContent = t.name;
  const avg = iv.length ? Math.round(iv.reduce((a, b) => a + b, 0) / iv.length) : null;
  $('#histKv').innerHTML = `<div><b>${t.history.length}회</b><span>이행 기록</span></div><div><b>${avg != null ? avg + '일' : '-'}</b><span>실제 평균 간격</span></div><div><b>${t.cycle ? esc(cycleLabel(t.cycle).replace('마다', '')) : '없음'}</b><span>설정 주기${c.due ? ' · ' + ddayText(c.left) : ''}</span></div>`;
  const hs = [...t.history].sort((a, b) => (a.date < b.date ? 1 : -1));
  const src = { ai: 'AI', receipt: '영수증', import: '가져옴', shortcut: '단축어' };
  $('#histList').innerHTML = hs.length ? hs.map((h, i) => { const g = hs[i + 1] ? diff(h.date, hs[i + 1].date) : null;
    return `<li><span class="num">${fmt(h.date)}</span>${src[h.source] ? `<span class="chip">${src[h.source]}</span>` : ''}<span class="muted">${esc(h.note)}</span><span class="gap">${g != null ? g + '일 간격' : '첫 기록'}</span><button class="icon-btn" type="button" data-hdel="${esc(h.id)}" aria-label="${fmt(h.date)} 기록 지우기">${svgI('x')}</button></li>`; }).join('')
    : `<li class="muted">아직 기록이 없어요.${t.lastDone ? ` 마지막으로 한 날은 ${fmt(t.lastDone)}로 설정돼 있어요.` : ''}</li>`;
}
function drawHistFig() {
  const el = $('#histFig'), t = taskOf(histId); if (!t) return;
  const ds = [...new Set(t.history.map(h => h.date))].sort();
  const iv = ds.slice(1).map((d, i) => ({ v: diff(d, ds[i]), d })).slice(-12);
  if (!iv.length) { el.style.height = 'auto'; el.innerHTML = '<p class="muted small" style="margin:0">기록이 두 번 이상 쌓이면 실제 간격을 막대로 보여 드려요.</p>'; return; }
  el.style.height = '150px';
  const W = el.clientWidth || 460, H = 150, pl = 8, pr = 62, pt = 20, pb = 24;
  const cd = cycleDays(t.cycle), max = Math.max(...iv.map(x => x.v), cd || 0) * 1.15;
  const step = (W - pl - pr) / iv.length, bw = Math.min(34, step * 0.62), Y = v => H - pb - v / max * (H - pb - pt);
  const color = `var(--c${catOf(t.category).color})`;
  let g = `<line x1="${pl}" x2="${W - pr}" y1="${H - pb}" y2="${H - pb}" stroke="var(--axis)"/>`;
  iv.forEach((x, i) => {
    const bx = pl + i * step + (step - bw) / 2, by = Y(x.v), r = Math.min(4, bw / 2), base = H - pb;
    const [, mm, dd] = x.d.split('-').map(Number);
    g += `<g><title>${fmt(x.d)}까지 ${x.v}일 간격</title><path d="M${bx} ${base}V${by + r}Q${bx} ${by} ${bx + r} ${by}H${bx + bw - r}Q${bx + bw} ${by} ${bx + bw} ${by + r}V${base}Z" fill="${color}"/>`;
    if (iv.length <= 8 || i === iv.length - 1) g += `<text x="${bx + bw / 2}" y="${by - 5}" font-size="11" font-weight="700" text-anchor="middle" fill="var(--ink)">${x.v}</text>`;
    if (iv.length <= 8 || (iv.length - 1 - i) % 2 === 0) g += `<text x="${bx + bw / 2}" y="${H - 8}" font-size="11" text-anchor="middle" fill="var(--ink-2)">${mm}.${dd}</text>`;
    g += '</g>';
  });
  if (cd) { const y = Y(cd); g += `<line x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}" stroke="var(--ink)" stroke-dasharray="4 4"/><text x="${W - pr + 6}" y="${y - 2}" font-size="11" fill="var(--ink)">설정 주기</text><text x="${W - pr + 6}" y="${y + 12}" font-size="11" font-weight="700" fill="var(--ink)">${Math.round(cd)}일</text>`; }
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="이행 간격(일) 막대그래프, 점선은 설정 주기">${g}</svg>`;
}
async function delHist(hid) {
  const t = taskOf(histId); if (!t) return;
  const prev = clone(t), nt = clone(t);
  nt.history = nt.history.filter(h => h.id !== hid);
  if (nt.history.length) nt.lastDone = nt.history.map(h => h.date).sort().pop();
  await act(() => S.store.putTask(nt), '기록을 지웠어요', () => S.store.putTask(prev));
  renderHist(); drawHistFig();
}

/* ---------- 카테고리 관리 ---------- */
let catDraft = [];
function openCats() { catDraft = S.data.categories.map(c => ({ ...c })); drawCatEdit(); $('#dlgCats').showModal(); }
function drawCatEdit() {
  $('#catEdit').innerHTML = catDraft.map((c, i) => {
    const used = S.data.tasks.some(t => t.category === c.id);
    return `<div class="cat-row"><button type="button" class="swatch" style="background:var(--c${c.color})" data-cc="${i}" aria-label="${esc(c.name)} 색 바꾸기">${svgI(icon(c.icon))}</button>
      <select data-ci="${i}" aria-label="${esc(c.name)} 아이콘">${Object.entries(ICONS).map(([k, v]) => `<option value="${k}" ${k === c.icon ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <input data-cn="${i}" value="${esc(c.name)}" maxlength="20" aria-label="카테고리 이름">
      <button type="button" class="icon-btn" data-cd="${i}" ${used ? 'disabled title="이 카테고리를 쓰는 할 일이 있어요"' : ''} aria-label="${esc(c.name)} 삭제">${svgI('x')}</button></div>`;
  }).join('');
}
async function saveCats(e) {
  e.preventDefault();
  const seen = new Set(), list = [];
  for (const [i, c] of catDraft.entries()) {
    const name = c.name.trim().slice(0, 20);
    if (!name || seen.has(name)) { toast(name ? `'${name}' 이름이 겹쳐요.` : '이름이 빈 카테고리가 있어요.'); return; }
    seen.add(name); list.push({ ...c, name, order: i + 1 });
  }
  if (!list.length) { toast('카테고리는 하나 이상 있어야 해요.'); return; }
  const ids = new Set(list.map(c => c.id));
  const removed = S.data.categories.filter(c => !ids.has(c.id)).map(c => c.id);
  $('#dlgCats').close();
  await act(() => S.store.saveCategories(list, removed), '카테고리를 저장했어요');
}

/* ---------- 설정·백업 ---------- */
function aiText() {
  const k = S.store ? S.store.kind : 'local';
  if (k === 'server' || k === 'gas') { const a = S.store.ai || {}; return a.enabled ? `켜짐 · 빠른 작업 ${a.quickModel}, 브리핑·분석 ${a.smartModel} · 이번 달 ${a.usedThisMonth}회(약 ${Number(a.costKrwThisMonth || 0).toLocaleString('ko-KR')}원) / 한도 ${a.monthlyLimit}회` : (k === 'gas' ? '꺼짐 — Apps Script 스크립트 속성에 ANTHROPIC_API_KEY를 넣고, 설정 탭의 AI 사용을 켜기로 두세요.' : '꺼짐 — 서버 .env에 ANTHROPIC_API_KEY를 넣고 서버를 다시 시작하세요.'); }
  if (k === 'db') return aiReady() ? '켜짐 — Claude 앱 사용량으로 동작해요(API 키 필요 없음). 처음 쓸 때 허용 여부를 물어요.' : '꺼짐 — Claude 사용이 허용되지 않았거나 이 화면에서 쓸 수 없어요.';
  return '없음 — 서버 설치 버전이나 Claude 앱 버전에서 쓸 수 있어요.';
}
function openSettings() {
  $('#sRemind').value = set().remindDays; $('#sStorage').textContent = S.store ? S.store.label : ''; $('#sAi').textContent = aiText();
  $('#btnReconnect').hidden = BUILD !== 'pages';
  $('#ioBox').hidden = true; $('#ioRow').hidden = true;
  $('#dlgSettings').showModal();
}
const canDownload = () => BUILD !== 'artifact' && BUILD !== 'gas';
function showExport() {
  const data = { app: 'ttaematchum', version: 1, exportedAt: new Date().toISOString(), tasks: S.data.tasks, categories: S.data.categories, settings: set() };
  const box = $('#ioBox'); box.hidden = false; box.readOnly = true; box.value = JSON.stringify(data, null, 1);
  $('#ioRow').hidden = false; $('#ioRow').dataset.mode = 'export';
  $('#ioHint').textContent = `할 일 ${S.data.tasks.length}개 · 복사해서 메모 앱 등에 보관하세요.`;
  $('#ioCopy').hidden = false; $('#ioSave').hidden = !canDownload(); $('#ioSave').textContent = '파일로 저장'; $('#ioApply').hidden = true;
}
function showImport() {
  const box = $('#ioBox'); box.hidden = false; box.readOnly = false; box.value = ''; box.placeholder = '내보낸 JSON을 붙여 넣으세요';
  $('#ioRow').hidden = false; $('#ioRow').dataset.mode = 'import';
  $('#ioHint').textContent = '붙여 넣거나 파일을 고른 뒤 바꾸기를 누르세요.';
  $('#ioCopy').hidden = true; $('#ioSave').hidden = false; $('#ioSave').textContent = '파일 고르기'; $('#ioApply').hidden = false;
  box.focus();
}
async function applyImport() {
  let d; try { d = JSON.parse($('#ioBox').value); } catch { toast('JSON 형식이 아니에요.'); return; }
  const tasks = (Array.isArray(d.tasks) ? d.tasks : []).map(cleanTask).filter(Boolean);
  const cats = (Array.isArray(d.categories) ? d.categories : []).map(cleanCat).filter(Boolean);
  if (!tasks.length && !cats.length) { toast('가져올 할 일이 없어요.'); return; }
  if (!(await confirmBox('가져오기', `지금 목록(${S.data.tasks.length}개)을 가져온 목록(${tasks.length}개)으로 바꿀까요? 먼저 내보내기로 백업해 두면 안전해요.`, '바꾸기'))) return;
  const settings = { ...set(), ...(d.settings && typeof d.settings === 'object' ? { remindDays: +d.settings.remindDays || set().remindDays } : {}), sampleIds: [] };
  $('#dlgSettings').close();
  await act(() => S.store.replaceAll({ tasks, categories: cats.length ? cats : S.data.categories, settings }), `할 일 ${tasks.length}개를 가져왔어요`);
}
async function addSample() {
  const list = sampleTasks(S.today);
  await act(async () => { await S.store.putTasks(list); await S.store.putSettings({ ...set(), sampleIds: [...(set().sampleIds || []), ...list.map(t => t.id)].slice(-50) }); }, `예시 일정 ${list.length}개를 넣었어요`);
}
async function clearSample() {
  const ids = (set().sampleIds || []).filter(id => taskOf(id));
  if (!ids.length || !(await confirmBox('예시 지우기', `예시로 넣은 할 일 ${ids.length}개를 지울까요? 직접 추가한 일은 그대로예요.`, '지우기'))) return;
  await act(async () => { await S.store.deleteTasks(ids); await S.store.putSettings({ ...set(), sampleIds: [] }); }, '예시를 지웠어요');
}
async function wipe() {
  if (!(await confirmBox('모두 지우기', `할 일 ${S.data.tasks.length}개와 이행 기록을 모두 지울까요? 되돌릴 수 없어요.`, '모두 지우기'))) return;
  $('#dlgSettings').close();
  await act(() => S.store.replaceAll({ tasks: [], categories: S.data.categories, settings: { ...set(), sampleIds: [] } }), '모두 지웠어요');
}

/* ---------- 공용 UI: 확인창·토큰·알림·배너·툴팁 ---------- */
function confirmBox(title, msg, yes = '확인', input) {
  return new Promise(res => {
    const d = $('#dlgConfirm');
    $('#cfTitle').textContent = title; $('#cfMsg').textContent = msg; $('#cfYes').textContent = yes;
    let inp = null;
    if (input) { inp = document.createElement('input'); inp.type = 'password'; inp.className = 'field'; inp.style.cssText = 'min-height:44px;border:1px solid var(--line);border-radius:10px;padding:0 12px;width:100%;margin-top:10px;font-size:16px;background:var(--paper)'; inp.placeholder = input; $('#cfMsg').append(inp); }
    const done = v => { d.onclose = null; d.close(); res(v); };
    $('#cfYes').onclick = () => done(inp ? inp.value : true);
    $('#cfNo').onclick = () => done(inp ? null : false);
    d.onclose = () => res(inp ? null : false);
    d.showModal(); (inp || $('#cfYes')).focus();
  });
}
let asking = false;
async function askToken() {
  if (asking) return; asking = true;
  const v = await confirmBox('접근 토큰', '이 서버는 접근 토큰이 걸려 있어요. 서버 .env의 ACCESS_TOKEN 값을 입력하세요.', '확인', '접근 토큰');
  asking = false;
  if (v) { try { localStorage.setItem('ttaematchum.token', v); } catch {} S.store.refresh().then(() => banner('')).catch(e => banner(e.message)); }
}
let toastTimer;
function toast(msg, undo) {
  const el = $('#toast'), b = $('#toastAct');
  $('#toastMsg').textContent = msg; b.hidden = !undo;
  b.onclick = undo ? async () => { el.hidden = true; await act(undo, '되돌렸어요'); } : null;
  el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, undo ? 7000 : 3500);
}
function banner(msg) { const b = $('#banner'); b.textContent = msg || ''; b.hidden = !msg; }
function tipFor(id) {
  const t = taskOf(id); if (!t) return '';
  const c = computeTask(t, S.today, set().remindDays);
  return `<b>${esc(t.name)}</b>${esc(catOf(t.category).name)} · 목표 ${fmt(c.due)}<br>${ddayText(c.left)}${c.last ? ` · 마지막 ${fmtS(c.last)}(${c.elapsed}일 경과)` : ''}`;
}
function showTip(html, x, y) {
  const tip = $('#tip'); tip.innerHTML = html; tip.hidden = false;
  const r = tip.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(window.innerWidth - r.width - 8, x + 14)) + 'px';
  tip.style.top = Math.max(8, y - r.height - 12 < 8 ? y + 18 : y - r.height - 12) + 'px';
}
const hideTip = () => { $('#tip').hidden = true; };

/* ---------- 이벤트 연결 ---------- */
async function runAiPanel(kind) {
  if (S.busy || !aiReady()) return;
  if (kind === 'insights' && !S.data.tasks.some(t => intervals(t).length)) { S.aiOut = { error: '이행 기록이 2번 이상 있는 할 일이 있어야 분석할 수 있어요.' }; renderAside(); return; }
  S.busy = true; S.aiOut = { loading: kind === 'briefing' ? '이번 주 할 일을 정리하는 중… (10~40초)' : '이행 기록을 살펴보는 중… (10~40초)' }; renderAside();
  try { const out = await S.ai.run(kind); S.aiOut = { kind, result: out.result || {} }; } catch (e) { S.aiOut = { error: e.message }; }
  S.busy = false; renderAside();
}
async function applySug(i) {
  const list = ((S.aiOut && S.aiOut.result && S.aiOut.result.suggestions) || []).filter(x => taskOf(x.taskId)).slice(0, 5);
  const x = list[i]; if (!x || !['day', 'week', 'month', 'year'].includes(x.cycleUnit) || !(x.cycleValue > 0)) return;
  const t = taskOf(x.taskId), prev = clone(t), nt = { ...clone(t), cycle: { value: Math.min(3650, Math.round(x.cycleValue)), unit: x.cycleUnit } };
  await act(() => S.store.putTask(nt), `${t.name} 주기를 ${cycleLabel(nt.cycle)}로 바꿨어요`, () => S.store.putTask(prev));
}
function setSetting(k, v) { S.data.settings[k] = v; renderAll(); S.store.putSettings({ ...set() }).catch(() => {}); }
function bind() {
  $('#btnAdd').onclick = () => openTask();
  $('#btnRefresh').onclick = refreshData;
  $('#btnCats').onclick = openCats;
  $('#btnSettings').onclick = openSettings;
  document.addEventListener('click', e => { const c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close(); });
  $('#tiles').onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k; S.filter.status = k === 'all' || S.filter.status === k ? 'all' : k; renderAll(); };
  $('#horizonSeg').onclick = e => { const b = e.target.closest('[data-h]'); if (b) setSetting('horizon', +b.dataset.h); };
  $('#catChips').onclick = e => { const b = e.target.closest('[data-cat]'); if (!b) return; S.filter.cat = b.dataset.cat === S.filter.cat ? 'all' : b.dataset.cat; renderAll(); };
  $('#q').oninput = e => { S.filter.q = e.target.value; renderCards(); renderTimeline(); };
  $('#sort').onchange = e => setSetting('sort', e.target.value);
  document.addEventListener('click', e => { if (e.target.closest('[data-clear]')) { S.filter = { cat: 'all', status: 'all', q: '' }; $('#q').value = ''; renderAll(); } });
  $('#cards').onclick = e => {
    const em = e.target.closest('[data-empty]'); if (em) { em.dataset.empty === 'add' ? openTask() : addSample(); return; }
    const a = e.target.closest('[data-act]'); if (!a) return; const id = a.closest('[data-id]').dataset.id;
    if (a.dataset.act === 'done') quickDone(id); else openHist(id);
  };
  const tl = $('#timeline');
  tl.onclick = e => { const g = e.target.closest('.hit'); if (g) { hideTip(); openHist(g.dataset.id); } };
  tl.onkeydown = e => { const g = e.target.closest('.hit'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openHist(g.dataset.id); } };
  tl.onpointermove = e => { const g = e.target.closest('.hit'); if (g) showTip(tipFor(g.dataset.id), e.clientX, e.clientY); else hideTip(); };
  tl.onpointerleave = hideTip;
  tl.addEventListener('focusin', e => { const g = e.target.closest('.hit'); if (g) { const r = g.getBoundingClientRect(); showTip(tipFor(g.dataset.id), r.left, r.top); } });
  tl.addEventListener('focusout', hideTip);
  let lastW = 0;
  new ResizeObserver(() => { const w = tl.clientWidth; if (Math.abs(w - lastW) > 2) { lastW = w; if (S.loaded) renderTimeline(); } }).observe(tl);
  $('#aiPanel').onclick = e => {
    const b = e.target.closest('[data-ai]'); if (b) { runAiPanel(b.dataset.ai); return; }
    const s = e.target.closest('[data-sug]'); if (s) { applySug(+s.dataset.sug); return; }
    const o = e.target.closest('[data-open]'); if (o) { e.preventDefault(); openHist(o.dataset.open); }
  };
  $('#recent').onclick = e => { const o = e.target.closest('[data-open]'); if (o) { e.preventDefault(); openHist(o.dataset.open); } };
  $('#aiForm').onsubmit = e => { e.preventDefault(); const v = $('#aiInput').value.trim(); if (v && aiReady()) runParse(v); };
  $('#receiptFile').onchange = e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) runReceipt(f); };
  $('#proposal').onclick = e => { const b = e.target.closest('[data-prop]'); if (!b) return; if (b.dataset.prop === 'apply') applyProposal(); else { S.proposal = null; renderProposal(); } };
  $('#taskForm').onsubmit = saveTask;
  $('#taskForm').oninput = taskPreview;
  $('#fNoCycle').onchange = () => { syncCycle(); taskPreview(); };
  $('#fLastToday').onclick = () => { $('#fLast').value = S.today; taskPreview(); };
  $('#btnSuggest').onclick = runSuggest;
  $('#suggestBox').onclick = e => { if (e.target.closest('[data-sg]')) applySuggest(); };
  $('#btnDelete').onclick = deleteTask;
  $('#doneForm').onsubmit = saveDone;
  $('#dDate').oninput = () => updDoneNext(false);
  $('#dNext').oninput = () => { $('#dNext').dataset.auto = '0'; };
  $('#histList').onclick = e => { const b = e.target.closest('[data-hdel]'); if (b) delHist(b.dataset.hdel); };
  $('#histEdit').onclick = () => { $('#dlgHist').close(); openTask(histId); };
  $('#histDone').onclick = () => { $('#dlgHist').close(); openDone(histId); };
  $('#catEdit').onclick = e => {
    const cc = e.target.closest('[data-cc]'); if (cc) { const c = catDraft[+cc.dataset.cc]; c.color = c.color % 8 + 1; drawCatEdit(); return; }
    const cd = e.target.closest('[data-cd]'); if (cd && !cd.disabled) { catDraft.splice(+cd.dataset.cd, 1); drawCatEdit(); }
  };
  $('#catEdit').oninput = e => { const n = e.target.closest('[data-cn]'); if (n) catDraft[+n.dataset.cn].name = n.value; };
  $('#catEdit').onchange = e => { const s = e.target.closest('[data-ci]'); if (s) { catDraft[+s.dataset.ci].icon = icon(s.value); drawCatEdit(); } };
  $('#catAdd').onclick = () => { const used = new Set(catDraft.map(c => c.color)); const color = [1, 2, 3, 4, 5, 6, 7, 8].find(n => !used.has(n)) || catDraft.length % 8 + 1; catDraft.push({ id: uid('c'), name: '', color, icon: 'tag', order: catDraft.length + 1 }); drawCatEdit(); const ins = $$('#catEdit [data-cn]'); ins[ins.length - 1].focus(); };
  $('#catsForm').onsubmit = saveCats;
  $('#btnSaveSettings').onclick = async () => { const v = Math.max(0, Math.min(60, parseInt($('#sRemind').value, 10) || 0)); $('#dlgSettings').close(); await act(() => S.store.putSettings({ ...set(), remindDays: v }), '설정을 저장했어요'); };
  $('#btnExport').onclick = showExport;
  $('#btnImport').onclick = showImport;
  $('#btnSample').onclick = async () => { $('#dlgSettings').close(); await addSample(); };
  $('#btnWipe').onclick = wipe;
  $('#clearSample').onclick = clearSample;
  $('#ioCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#ioBox').value); toast('복사했어요'); } catch { $('#ioBox').select(); toast('자동 복사가 막혀 있어요. 선택된 글을 직접 복사하세요.'); } };
  $('#ioSave').onclick = () => {
    if ($('#ioRow').dataset.mode === 'import') { $('#ioFile').click(); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([$('#ioBox').value], { type: 'application/json' }));
    a.download = `ttaematchum-backup-${S.today}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#ioFile').onchange = async e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) $('#ioBox').value = await f.text(); };
  $('#ioApply').onclick = applyImport;
}

/* ---------- 새로고침: 시트·서버의 최신 내용 다시 불러오기 (가족이 고친 내용, 시트에서 직접 고친 내용) ---------- */
async function refreshData() {
  const b = $('#btnRefresh');
  if (!S.store || typeof S.store.refresh !== 'function' || b.disabled) return;
  b.disabled = true; b.classList.add('spin');
  S.today = todayISO();
  try { await S.store.refresh(); toast('최신 내용으로 새로 불러왔어요'); }
  catch (e) { toast((e && e.message) || '불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.'); }
  b.disabled = false; b.classList.remove('spin');
}

/* ---------- 시작 ---------- */
async function probeServer() {
  try { const r = await fetch('api/health', { cache: 'no-store' }); if (!r.ok) return false; const j = await r.json(); return !!j && j.app === 'ttaematchum'; }
  catch { return false; }
}
function openConnect(c, msg) {
  $('#headline').textContent = '구글 시트에 연결해 주세요';
  $('#cUrl').value = (c && c.url) || ''; $('#cKey').value = (c && c.key) || ''; $('#cMsg').textContent = msg || '';
  if (!$('#dlgConnect').open) $('#dlgConnect').showModal();
}
async function connectPages(url, key) { // GitHub Pages 웹앱 → Apps Script 웹 앱
  const st = new GasStore(fetchTransport(url, key));
  await st.call('ping');
  S.store = st; S.ai = new GasAI(st);
  await st.open(onData);
}
async function submitConnect(e) {
  e.preventDefault();
  const url = $('#cUrl').value.trim(), key = $('#cKey').value.trim();
  if (/\/dev\/?$/.test(url)) { $('#cMsg').textContent = '/dev로 끝나는 주소는 테스트용이라 연결되지 않아요. 배포 › 배포 관리의 …/exec 주소를 넣으세요.'; return; }
  if (!/^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec\/?$/.test(url)) { $('#cMsg').textContent = 'https://script.google.com/macros/s/…/exec 형태의 주소를 넣으세요.'; return; }
  $('#cMsg').textContent = '연결하는 중…';
  try { await connectPages(url, key); saveConn(url, key); $('#dlgConnect').close(); banner(''); toast('구글 시트에 연결했어요'); }
  catch (err) { $('#cMsg').textContent = err.message; }
}
async function init() {
  bind();
  $('#todayLabel').textContent = longDate(S.today);
  $('#connectForm').onsubmit = submitConnect;
  $('#btnReconnect').onclick = () => { $('#dlgSettings').close(); openConnect(loadConn()); };
  let mode = BUILD;
  if (mode === 'server' && !(await probeServer())) mode = 'standalone';
  const aiLater = () => S.ai.init().then(() => { renderAside(); renderAiBar(); });
  try {
    if (mode === 'server') { S.store = new ServerStore(); S.ai = new ServerAI(S.store); await S.store.open(onData); }
    else if (mode === 'gas') { S.store = new GasStore(gasRunTransport(window.__TTM_KEY__ || '')); S.ai = new GasAI(S.store); await S.store.open(onData); }
    else if (mode === 'pages') {
      if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
      // 시트 메뉴의 QR 링크(?u=웹앱주소&k=접근키). 주소에 그대로 두어야 '홈 화면에 추가'한 앱도 이 정보를 가지고 시작함
      // (아이폰 홈 화면 앱은 사파리와 저장 공간이 따로라 사파리에 저장한 연결을 못 봄)
      const qs = new URLSearchParams(location.search), c0 = loadConn();
      const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
      if (qs.get('u') && qs.get('k') && (!standalone || !c0.url || !c0.key)) saveConn(qs.get('u'), qs.get('k'));
      const c = loadConn();
      if (!c.url || !c.key) openConnect(c);
      else await connectPages(c.url, c.key).catch(err => openConnect(c, err.message));
    }
    else if (mode === 'artifact') { S.store = new DbStore(); S.ai = new SampleAI(); aiLater(); await S.store.open(onData); }
    else { S.store = new LocalStore(); await S.store.open(onData); }
  } catch (e) {
    if (mode === 'artifact') {
      S.store = new LocalStore('Claude 계정 저장소를 쓸 수 없어 이 브라우저에 임시로 저장합니다. 꼭 내보내기로 백업하세요.');
      banner('Claude 계정 저장소에 연결하지 못해 이 브라우저에 임시 저장 중이에요.');
      await S.store.open(onData);
    } else { S.loaded = true; renderAll(); banner((e && e.message) || '목록을 읽지 못했어요.'); }
  }
  setInterval(() => { const t = todayISO(); if (t !== S.today) { S.today = t; renderAll(); } }, 60000); // 자정 넘으면 다시 계산
}
init();
}
