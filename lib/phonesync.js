'use strict';
/*
 * Phone sync (optional, off until you paste an address in Settings > Claude).
 *
 * Sends only the 5-hour and weekly numbers (percent used, reset time, and the pace estimate)
 * to a small web address of your own, so a phone widget can show them. Nothing from your
 * claude.ai sign-in is sent. The address must accept:
 *   POST <address>   header X-Sync-Key: <key>   body { session, weekly, at }
 * The key is made on this PC on first use and kept encrypted in this app's folder; the
 * address remembers the first key it sees and refuses others.
 *
 * To keep writes few, numbers go out at most every 15 minutes while they move, right away
 * after a window resets, and every 2 hours when nothing changes.
 */
const crypto = require('crypto');

const MIN_GAP = 15 * 60e3;      // between sends while usage moves
const HEARTBEAT = 2 * 3600e3;   // when nothing changes
const RESET_GAP = 60e3;         // after a window resets

function cleanUrl(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!s || s.length > 300) return null;
  let u;
  try { u = new URL(s); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.hash) return null;
  return u.toString();
}

function newKey() { return crypto.randomBytes(32).toString('base64url'); }

const r1 = n => Math.round(n * 10) / 10;
function win(w, eta) {
  if (!w || !Number.isFinite(w.pct)) return null;
  const o = { pct: r1(w.pct) };
  if (Number.isFinite(w.resetsAt)) o.resetsAt = w.resetsAt;
  if (eta && eta.beforeReset && Number.isFinite(eta.eta)) o.paceEta = eta.eta;
  return o;
}

// What to send for a view (from merge.buildView) and its forecasts.
function payload(view, fc, now) {
  if (!view || !view.hasData) return null;
  const session = win(view.session, fc && fc.session);
  const weekly = win(view.weekly, null);
  if (!session && !weekly) return null;
  return { session, weekly, at: view.syncedAt || now };
}

// A signature of what the widget shows; the pace estimate alone doesn't count as a change.
function sig(p) {
  if (!p) return '';
  const s = p.session || {}, w = p.weekly || {};
  return [Math.round(s.pct ?? -1), Math.round((s.resetsAt || 0) / 60e3), Math.round(w.pct ?? -1), Math.round((w.resetsAt || 0) / 60e3)].join('|');
}
function resetSig(p) {
  if (!p) return '';
  return [Math.round(((p.session && p.session.resetsAt) || 0) / 600e3), Math.round(((p.weekly && p.weekly.resetsAt) || 0) / 600e3)].join('|');
}

// st: { lastSent, lastTry, sig, resetSig, errors, status }
function due(st, p, now) {
  if (!p) return false;
  if (st.status === 'denied') return false;               // paired with another PC: wait for a new address
  if (st.errors > 0) {
    const wait = Math.min(60 * 60e3, 60e3 * 2 ** Math.min(st.errors, 6));
    if (now - st.lastTry < wait) return false;
  }
  if (!st.lastSent) return true;
  const since = now - st.lastSent;
  if (resetSig(p) !== st.resetSig) return since >= RESET_GAP;
  if (sig(p) !== st.sig) return since >= MIN_GAP;
  return since >= HEARTBEAT;
}

function fresh() { return { lastSent: 0, lastTry: 0, sig: '', resetSig: '', errors: 0, status: null }; }

module.exports = { cleanUrl, newKey, payload, sig, resetSig, due, fresh, MIN_GAP, HEARTBEAT, RESET_GAP };
