// 시험용 가짜 Apps Script 환경 (SpreadsheetApp 등). 실제 구글 서버 없이 Code.gs의 흐름을 확인합니다.
'use strict';
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const chain = (onCall) => new Proxy(function () {}, {
  get: (t, k) => (k === 'build' ? () => ({}) : k === 'create' ? () => { onCall && onCall('create'); return {}; } : (...a) => { onCall && onCall(k, a); return chain(onCall); }),
});

function colNum(s) { let n = 0; for (const ch of s) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }

class Range {
  constructor(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc;
    const p = new Proxy(this, { get: (t, k) => (k in t ? t[k] : () => p) }); return p; }
  getValues() { const out = []; for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) row.push(this.sh.cell(this.r + i, this.c + j)); out.push(row); } return out; }
  getValue() { return this.sh.cell(this.r, this.c); }
  setValues(v) {
    if (v.length !== this.nr || v.some(r => r.length !== this.nc)) throw new Error(`setValues 크기 불일치: ${v.length}x${v[0] && v[0].length} vs ${this.nr}x${this.nc}`);
    v.forEach((row, i) => row.forEach((x, j) => this.sh.put(this.r + i, this.c + j, x))); return this;
  }
  setValue(x) { this.sh.put(this.r, this.c, x); return this; }
  setFormulasR1C1(f) { f.forEach((row, i) => row.forEach((x, j) => this.sh.put(this.r + i, this.c + j, x))); this.sh.formulaCalls++; return this; }
  clearContent() { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sh.put(this.r + i, this.c + j, ''); return this; }
}

class Sheet {
  constructor(name) { this.name = name; this.data = []; this.maxRows = 1000; this.formulaCalls = 0; this.deleted = 0; }
  getName() { return this.name; }
  cell(r, c) { const row = this.data[r - 1]; const v = row ? row[c - 1] : undefined; return v === undefined ? '' : v; }
  put(r, c, x) { while (this.data.length < r) this.data.push([]); this.data[r - 1][c - 1] = x; }
  getLastRow() { for (let i = this.data.length; i > 0; i--) if ((this.data[i - 1] || []).some(v => v !== '' && v !== undefined)) return i; return 0; }
  getLastColumn() { let m = 0; this.data.forEach(r => r.forEach((v, j) => { if (v !== '' && v !== undefined) m = Math.max(m, j + 1); })); return m; }
  getMaxRows() { return this.maxRows; }
  getRange(a, b, c, d) {
    if (typeof a === 'string') { const m = a.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d*))?$/); const c1 = colNum(m[1]), r1 = +m[2], c2 = m[3] ? colNum(m[3]) : c1, r2 = m[4] ? +m[4] : (m[3] ? this.maxRows : r1); return new Range(this, r1, c1, r2 - r1 + 1, c2 - c1 + 1); }
    return new Range(this, a, b, c || 1, d || 1);
  }
  appendRow(arr) { const r = this.getLastRow() + 1; arr.forEach((x, j) => this.put(r, j + 1, x)); return this; }
  deleteRow(r) { if (this.maxRows - 1 < 2) throw new Error('모든 행 삭제 불가'); this.data.splice(r - 1, 1); this.maxRows--; this.deleted++; return this; }
  deleteRows(r, n) { if (this.maxRows - n < 2) throw new Error('모든 행 삭제 불가'); this.data.splice(r - 1, n); this.maxRows -= n; return this; }
  insertRowsAfter(r, n) { this.maxRows += n; return this; }
  rows() { return this.data.slice(1).filter(r => r.some(v => v !== '' && v !== undefined)); }
}
for (const k of ['setFrozenRows', 'setColumnWidth', 'setConditionalFormatRules']) Sheet.prototype[k] = function () { return this; };

function makeEnv(opts = {}) {
  const sheets = {}, props = {}, mails = [], fetches = [], triggers = [], alerts = [], dialogs = [];
  const ss = {
    getSheetByName: n => sheets[n] || null,
    insertSheet: n => (sheets[n] = new Sheet(n)),
    setSpreadsheetTimeZone() {}, getSpreadsheetTimeZone: () => 'Asia/Seoul',
    setNamedRange(n, r) { ss.named = { n, r }; }, getId: () => 'SHEET',
  };
  const fmt = (d, tz, f) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(d).map(x => [x.type, x.value]));
    return f.replace("'T'", 'T').replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour === '24' ? '00' : p.hour).replace('mm', p.minute).replace('ss', p.second);
  };
  const tmpl = (src, vars) => {
    // <?!= expr ?>, <?= expr ?> 만 지원 (시험용)
    return src.replace(/<\?!?=\s*([\s\S]*?)\?>/g, (m, expr) => String(Function(...Object.keys(vars), 'return (' + expr + ')')(...Object.values(vars))));
  };
  const output = s => { const o = { content: s, title: '', meta: [], getContent: () => o.content, setTitle: x => { o.title = x; return o; }, addMetaTag: (...a) => { o.meta.push(a); return o; }, setWidth: () => o, setHeight: () => o, setXFrameOptionsMode: () => o }; return o; };
  const ctx = {
    console, Date, JSON, Math, Intl,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss, openById: () => ss,
      getUi: () => ({ alert: (m) => { alerts.push(m); return 'YES'; }, prompt: () => { const a = (opts.promptAnswers || []).shift() || ''; return { getSelectedButton: () => 'OK', getResponseText: () => a }; }, createMenu: () => chain(), ButtonSet: { YES_NO: 'YES_NO', OK_CANCEL: 'OK_CANCEL' }, Button: { YES: 'YES', OK: 'OK' }, showModalDialog: (h, t) => { alerts.push('dialog:' + t); dialogs.push(h); } }),
      newDataValidation: () => chain(), newConditionalFormatRule: () => chain(),
    },
    Session: { getScriptTimeZone: () => 'Asia/Seoul', getEffectiveUser: () => ({ getEmail: () => 'me@example.com' }) },
    Utilities: { formatDate: fmt, getUuid: () => crypto.randomUUID() },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    UrlFetchApp: { fetch: (url, o) => { fetches.push({ url, o }); const r = (opts.fetch || (() => ({ code: 200, body: '{}' })))(url, o, fetches.length); return { getResponseCode: () => r.code, getContentText: () => r.body }; } },
    MailApp: { sendEmail: o => mails.push(o) },
    ContentService: { createTextOutput: s => ({ content: s, setMimeType() { return this; }, getContent() { return s; } }), MimeType: { JSON: 'JSON' } },
    HtmlService: {
      createTemplateFromFile: name => { const t = { evaluate: () => output(tmpl(fs.readFileSync(path.join(opts.gasDir, name + '.html'), 'utf8'), t)) }; return t; },
      createTemplate: src => { const t = { evaluate: () => output(tmpl(src.replace(/<\? if[\s\S]*?<\? } \?>/g, ''), t)) }; return t; },
      createHtmlOutput: s => output(s),
    },
    ScriptApp: {
      getService: () => ({ getUrl: () => opts.url || 'https://script.google.com/macros/s/MOCK/exec' }),
      getProjectTriggers: () => triggers.map(t => ({ getHandlerFunction: () => t })), deleteTrigger: () => triggers.splice(0),
      newTrigger: fn => chain(k => { if (k === 'create') triggers.push(fn); }), WeekDay: { MONDAY: 'MONDAY' },
    },
    Logger: { log: m => (opts.quiet ? null : console.log('[Logger]', m)) },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(opts.gasDir, 'Code.gs'), 'utf8'), ctx, { filename: 'Code.gs' });
  return { ctx, ss, sheets, props, mails, fetches, triggers, alerts, dialogs };
}
module.exports = { makeEnv };
