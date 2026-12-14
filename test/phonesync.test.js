'use strict';
const test = require('node:test');
const assert = require('node:assert');
const PS = require('../lib/phonesync.js');
const ST = require('../lib/state.js');

const now = 1.8e12;
const view = (s, w, sr = now + 3 * 3600e3, wr = now + 4 * 86400e3) => ({ hasData: true, syncedAt: now - 1000, session: { pct: s, resetsAt: sr }, weekly: { pct: w, resetsAt: wr } });

test('cleanUrl keeps https addresses only', () => {
  assert.strictEqual(PS.cleanUrl(' https://x.vercel.app/api/usage '), 'https://x.vercel.app/api/usage');
  assert.strictEqual(PS.cleanUrl('http://x.vercel.app/api/usage'), null);
  assert.strictEqual(PS.cleanUrl('https://u:p@x.app/'), null);
  assert.strictEqual(PS.cleanUrl('not a url'), null);
  assert.strictEqual(PS.cleanUrl(''), null);
});

test('payload sends numbers only, with pace when it lands before the reset', () => {
  const p = PS.payload(view(62.34, 41), { session: { eta: now + 3600e3, beforeReset: true }, weekly: null }, now);
  assert.deepStrictEqual(Object.keys(p).sort(), ['at', 'session', 'weekly']);
  assert.strictEqual(p.session.pct, 62.3);
  assert.strictEqual(p.session.paceEta, now + 3600e3);
  assert.strictEqual(p.weekly.paceEta, undefined);
  assert.strictEqual(PS.payload(view(1, 1), { session: { eta: now, beforeReset: false } }, now).session.paceEta, undefined);
  assert.strictEqual(PS.payload({ hasData: false }, null, now), null);
});

test('due throttles writes', () => {
  const st = PS.fresh();
  const p1 = PS.payload(view(10, 20), null, now);
  assert.ok(PS.due(st, p1, now), 'first send');
  Object.assign(st, { lastSent: now, sig: PS.sig(p1), resetSig: PS.resetSig(p1), status: 'ok' });
  const p2 = PS.payload(view(12, 20), null, now);
  assert.ok(!PS.due(st, p2, now + 5 * 60e3), 'changed but too soon');
  assert.ok(PS.due(st, p2, now + 15 * 60e3), 'changed after 15 min');
  assert.ok(!PS.due(st, p1, now + 60 * 60e3), 'unchanged within heartbeat');
  assert.ok(PS.due(st, p1, now + 2 * 3600e3), 'heartbeat');
  const p3 = PS.payload(view(0, 20, now + 5 * 3600e3), null, now);
  assert.ok(PS.due(st, p3, now + 2 * 60e3), 'window reset goes out quickly');
});

test('due backs off after errors and stops when denied', () => {
  const p = PS.payload(view(10, 20), null, now);
  const st = Object.assign(PS.fresh(), { lastTry: now, errors: 2, status: 'error' });
  assert.ok(!PS.due(st, p, now + 60e3));
  assert.ok(PS.due(st, p, now + 5 * 60e3));
  assert.ok(!PS.due(Object.assign(PS.fresh(), { status: 'denied' }), p, now));
});

test('state keeps a clean phone address', () => {
  assert.strictEqual(ST.clean({ phoneUrl: 'https://a.b/api/usage' }).phoneUrl, 'https://a.b/api/usage');
  assert.strictEqual(ST.clean({ phoneUrl: 'javascript:alert(1)' }).phoneUrl, null);
  assert.strictEqual(ST.clean({}).phoneUrl, null);
});
