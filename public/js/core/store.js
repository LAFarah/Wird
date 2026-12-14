// App state + persistence (sessions, daily totals, calibrations, settings).
// Pure JS with a pluggable storage backend (localStorage in the browser).
import { getDhikr, ROUTINES } from './glossary.js';
import { CAL_VERSION } from './calibration.js';

const KEY = 'tasbih.v1';
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function defaultState() {
  return {
    v: 1,
    onboarded: false,
    settings: {
      sens: 55,            // sensitivity slider 0..100
      paceMs: 700,         // phrase pace when not calibrated
      autoPace: true,      // learn pace automatically when not calibrated
      voiceMatch: true,    // ignore speech that doesn't match calibration
      strictness: 'balanced',
      showScores: false,   // show the match score of each phrase heard (diagnostics)
      chime: true,
      haptics: true,
      milestones: true,    // gentle tick every 33
      keepAwake: true,
    },
    calibrations: {},
    floorDb: null,
    current: { dhikrId: 'subhanallah', target: 33, counts: {}, auto: false, routine: null, sessionId: null },
    sessions: [],
    daily: {},
  };
}

export class Store {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.listeners = new Set();
    this.state = this._load();
    if (!this.session) this._startSession();
    this._timer = null;
  }

  _load() {
    try {
      const raw = this.storage?.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        const d = defaultState();
        // v0.3: drop samples the old "keep learning" feature added (they could loosen matching).
        for (const c of Object.values(s.calibrations || {})) {
          if (c.learned > 0) { c.templates.splice(c.templates.length - c.learned, c.learned); c.learned = 0; c.samples = c.templates.length; }
        }
        return { ...d, ...s, settings: { ...d.settings, ...s.settings }, current: { ...d.current, ...s.current } };
      }
    } catch (e) { console.warn('Could not load saved data', e); }
    return defaultState();
  }

  save(now = false) {
    clearTimeout(this._timer);
    const write = () => {
      try { this.storage?.setItem(KEY, JSON.stringify(this.state)); }
      catch (e) { console.warn('Save failed', e); this.emit('error', { message: 'Storage is full — export a backup and clear old sessions.' }); }
    };
    if (now) write(); else this._timer = setTimeout(write, 400);
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(type, data) { for (const fn of this.listeners) fn(type, data); }
  _changed(type = 'change', data) { this.save(); this.emit(type, data); }

  get s() { return this.state; }
  get cur() { return this.state.current; }
  get session() { return this.state.sessions.find((x) => x.id === this.state.current.sessionId) || null; }
  get dhikr() { return getDhikr(this.cur.dhikrId) || getDhikr('subhanallah'); }
  get count() { return this.cur.counts[this.cur.dhikrId] || 0; }

  _startSession() {
    const s = { id: uid(), startedAt: new Date().toISOString(), endedAt: null, items: {}, log: [] };
    this.state.sessions.unshift(s);
    this.state.current.sessionId = s.id;
    this.state.current.counts = {};
    return s;
  }

  // ---- counting ----
  add(dhikrId, delta = 1, source = 'tap') {
    const id = dhikrId || this.cur.dhikrId;
    const before = this.cur.counts[id] || 0;
    const after = Math.max(0, before + delta);
    const real = after - before;
    if (!real) return 0;
    this.cur.counts[id] = after;
    const sess = this.session || this._startSession();
    const it = (sess.items[id] ??= { count: 0, rounds: 0, voice: 0, tap: 0 });
    it.count = Math.max(0, it.count + real);
    if (real > 0) it[source === 'voice' ? 'voice' : 'tap'] += real;
    const dk = dayKey();
    const day = (this.state.daily[dk] ??= {});
    day[id] = Math.max(0, (day[id] || 0) + real);
    if (this.cur.auto && real > 0) this.cur.dhikrId = id;
    const target = this.targetFor(id);
    const reached = target > 0 && before < target && after >= target;
    const milestone = real > 0 && after % 33 === 0 && !reached;
    this._changed('count', { id, delta: real, count: after, reached, milestone, source });
    if (reached && this.cur.routine && id === this.cur.dhikrId) this._advanceRoutine();
    return real;
  }

  targetFor(id) {
    if (this.cur.routine) {
      const r = ROUTINES.find((x) => x.id === this.cur.routine.id);
      const step = r?.steps[this.cur.routine.step];
      if (step && step.id === id) return step.target;
    }
    if (id === this.cur.dhikrId) return this.cur.target;
    return getDhikr(id)?.target || 0;
  }

  // Close the current round of a dhikr (logs it, keeps totals).
  _closeRound(id = this.cur.dhikrId) {
    const n = this.cur.counts[id] || 0;
    if (!n) return false;
    const sess = this.session;
    if (sess) {
      const it = (sess.items[id] ??= { count: 0, rounds: 0, voice: 0, tap: 0 });
      it.rounds += 1;
      sess.log.push({ id, count: n, target: this.targetFor(id), at: new Date().toISOString() });
    }
    this.cur.counts[id] = 0;
    return true;
  }

  _closeAll() { for (const id of Object.keys(this.cur.counts)) this._closeRound(id); }

  reset() {
    const id = this.cur.dhikrId, prev = this.cur.counts[id] || 0;
    this.cur.counts[id] = 0;
    this._changed('reset', { id, prev });
    return prev;
  }
  undoReset(id, prev) { this.cur.counts[id] = prev; this._changed(); }

  repeatDhikr() {
    const closed = this._closeRound();
    this._changed('round', { id: this.cur.dhikrId, closed });
    return closed;
  }

  selectDhikr(id, { target } = {}) {
    if (this.cur.auto || this.cur.routine) this._closeAll();
    else if (this.cur.dhikrId !== id) this._closeRound();
    this.cur.dhikrId = id;
    this.cur.auto = false;
    this.cur.routine = null;
    this.cur.target = target ?? getDhikr(id)?.target ?? 33;
    this._changed('select', { id });
  }

  setAuto(on) {
    this._closeAll();
    this.cur.auto = !!on;
    this.cur.routine = null;
    this._changed('select', { auto: on });
  }

  startRoutine(rid) {
    const r = ROUTINES.find((x) => x.id === rid);
    if (!r) return;
    this._closeAll();
    this.cur.routine = { id: rid, step: 0 };
    this.cur.auto = false;
    this.cur.dhikrId = r.steps[0].id;
    this.cur.target = r.steps[0].target;
    this.cur.counts[this.cur.dhikrId] = 0;
    this._changed('select', { routine: rid });
  }

  _advanceRoutine() {
    const r = ROUTINES.find((x) => x.id === this.cur.routine.id);
    this._closeRound();
    const next = this.cur.routine.step + 1;
    if (next >= r.steps.length) {
      this.cur.routine = null;
      this._changed('routine-done', { name: r.name });
      return;
    }
    this.cur.routine.step = next;
    this._closeRound(r.steps[next].id);
    this.cur.dhikrId = r.steps[next].id;
    this.cur.target = r.steps[next].target;
    this.cur.counts[this.cur.dhikrId] = 0;
    this._changed('routine-step', { id: this.cur.dhikrId, step: next, of: r.steps.length });
  }

  setTarget(n) { this.cur.target = Math.max(0, n | 0); this._changed(); }

  newSession() {
    this._closeAll();
    const s = this.session;
    if (s) {
      s.endedAt = new Date().toISOString();
      if (!Object.values(s.items).some((i) => i.count > 0)) this.state.sessions = this.state.sessions.filter((x) => x !== s);
    }
    this._startSession();
    this.cur.routine = null;
    this._changed('session', { ended: s });
    return s;
  }

  deleteSession(id) {
    this.state.sessions = this.state.sessions.filter((x) => x.id !== id || x.id === this.cur.sessionId);
    this._changed();
  }

  // ---- settings & calibration ----
  setSetting(k, v) { this.state.settings[k] = v; this._changed('settings', { k, v }); }

  // A dhikr is ready for voice counting only with a current-format setup (5 samples + contrast).
  isReady(id) { const c = this.state.calibrations[id]; return !!c && (c.v || 1) >= CAL_VERSION && c.templates?.length >= 2; }
  get readyCalibrations() { return Object.fromEntries(Object.entries(this.state.calibrations).filter(([id]) => this.isReady(id))); }

  saveCalibration(id, cal, { append = false } = {}) {
    const prev = this.state.calibrations[id];
    const templates = append && prev ? [...prev.templates, ...cal.templates].slice(-14) : cal.templates;
    const negatives = [...(append && prev ? prev.negatives || [] : []), ...(cal.negatives || [])].slice(-30);
    this.state.calibrations[id] = {
      v: append && prev ? prev.v || 1 : CAL_VERSION,
      templates,
      negatives,
      corrections: append && prev ? prev.corrections || 0 : 0,
      paceMs: append && prev ? Math.round((prev.paceMs + cal.paceMs) / 2) : cal.paceMs,
      gapMs: append && prev ? Math.max(prev.gapMs, cal.gapMs) : cal.gapMs,
      sensDb: append && prev ? Math.min(prev.sensDb, cal.sensDb) : cal.sensDb,
      floorDb: cal.floorDb,
      speechDb: cal.speechDb ?? (append && prev ? prev.speechDb : undefined),
      createdAt: prev && append ? prev.createdAt : cal.createdAt,
      samples: templates.length,
      styles: append && prev ? [...new Set([...(prev.styles || ['normal']), cal.style || 'normal'])] : [cal.style || 'normal'],
    };
    if (cal.floorDb != null) this.state.floorDb = cal.floorDb;
    this.save(true);
    this.emit('calibration', { id });
  }

  // "Never count this": a sound the user corrected with −1 becomes an example of what
  // this dhikr is NOT. Kept per dhikr, newest 30.
  addNegative(id, frames) {
    const c = this.state.calibrations[id];
    if (!c || !frames || frames.length < 10) return false;
    c.negatives = [...(c.negatives || []), frames].slice(-30);
    c.corrections = (c.corrections || 0) + 1;
    this.save(true);
    this.emit('calibration', { id, correction: true });
    return true;
  }

  deleteCalibration(id) { delete this.state.calibrations[id]; this._changed('calibration', { id }); }

  // ---- stats ----
  stats(dhikrId = this.cur.dhikrId) {
    const daily = this.state.daily;
    const sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
    const today = sum(daily[dayKey()]);
    let total = 0;
    for (const d of Object.values(daily)) total += sum(d);
    let streak = 0;
    const d = new Date();
    if (!today) d.setDate(d.getDate() - 1);
    while (sum(daily[dayKey(d)]) > 0) { streak++; d.setDate(d.getDate() - 1); }
    const week = [];
    for (let i = 6; i >= 0; i--) {
      const x = new Date(); x.setDate(x.getDate() - i);
      const day = daily[dayKey(x)] || {};
      week.push({ key: dayKey(x), label: i === 0 ? 'Today' : x.toLocaleDateString(undefined, { weekday: 'short' }), phrase: day[dhikrId] || 0, all: sum(day) });
    }
    return { today, total, streak, week, phraseWeek: week.reduce((a, w) => a + w.phrase, 0) };
  }

  // ---- backup ----
  exportJSON() { return JSON.stringify({ app: 'tasbih', exportedAt: new Date().toISOString(), ...this.state }, null, 1); }
  importJSON(text) {
    const s = JSON.parse(text);
    if (!s || s.app !== 'tasbih' || !Array.isArray(s.sessions)) throw new Error('This doesn’t look like a Tasbih backup file.');
    delete s.app; delete s.exportedAt;
    const d = defaultState();
    this.state = { ...d, ...s, settings: { ...d.settings, ...s.settings }, current: { ...d.current, ...s.current } };
    if (!this.session) this._startSession();
    this.save(true);
    this.emit('import');
  }
  wipe() { this.state = defaultState(); this._startSession(); this.save(true); this.emit('import'); }
}
