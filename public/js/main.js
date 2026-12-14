// Tasbih app controller: wires the UI to the store, the microphone and the voice engine.
import { $, h, toast, fmt, sliderFill, ICON } from './ui/dom.js';
import { Store } from './core/store.js';
import { getDhikr, ROUTINES, shortName } from './core/glossary.js';
import { VoiceEngine } from './core/engine.js';
import { buildModel, STRICTNESS } from './core/calibration.js';
import { sensToDb, dbToSens, sensLabel } from './core/level.js';
import { Mic } from './audio/mic.js';
import { haptic, chime, keepAwake, isIOS } from './platform/platform.js';
import { openCalibration, micError } from './ui/calibrate.js';
import { openPicker, openTarget, openSettings, openHistory, openAbout, openInstall, openOnboarding } from './ui/sheets.js';

export const VERSION = 'v0.5 · 14 Dec';
// How much closer a sound must be to your dhikr than to your "not this" examples to count.
const VERIFY = { strict: 0.7, balanced: 0.8, relaxed: 0.9 };
const store = new Store(window.localStorage);
const mic = new Mic();
const app = { listening: false, engine: null, model: null, modelKey: '', lastOther: 0, banner: null, resumeOnVisible: false };
window.tasbih = { store, app }; // handy for debugging in the console

// ---------- model ----------
function getModel() {
  const S = store.s.settings;
  const ready = store.readyCalibrations;
  const key = JSON.stringify([Object.entries(ready).map(([k, c]) => [k, c.templates.length, (c.negatives || []).length]), S.strictness]);
  if (key !== app.modelKey) {
    app.model = buildModel(ready, { strictness: STRICTNESS[S.strictness] || STRICTNESS.balanced });
    app.modelKey = key;
  }
  return app.model;
}

// Voice counting ONLY counts a matched dhikr. A dhikr without a voice sample can't be
// recognised, so it needs the 20-second setup first (never "count any sound").
function voicePlan() {
  const cur = store.cur;
  const model = getModel();
  if (cur.auto) return model ? { mode: 'auto', model, cal: null } : { mode: 'needs-cal', ids: nextUncalibrated() };
  const cal = store.isReady(cur.dhikrId) ? store.s.calibrations[cur.dhikrId] : null;
  if (cal && model && model.classes.some((c) => c.id === cur.dhikrId)) return { mode: 'match', model, cal };
  return { mode: 'needs-cal', ids: [cur.dhikrId] };
}

function buildEngine(sampleRate) {
  const S = store.s.settings, plan = voicePlan();
  const settings = { sensDb: sensToDb(S.sens), floorDb: app.engine ? app.engine.floorDb : store.s.floorDb, verifyRatio: VERIFY[S.strictness] ?? 0.8 };
  if (plan.cal) Object.assign(settings, { paceMs: plan.cal.paceMs, gapMs: plan.cal.gapMs });
  app.engine = new VoiceEngine({ sampleRate, settings, model: plan.model || null, activeId: store.cur.dhikrId, auto: plan.mode === 'auto' });
  app.plan = plan;
}

// ---------- voice on/off ----------
async function startVoice() {
  if (!Mic.supported()) { toast('This browser can’t use the microphone. Try Safari on iPhone or Chrome on Android.'); return; }
  const plan = voicePlan();
  if (plan.mode === 'needs-cal') { calibrate(plan.ids, { thenListen: true }); return; }
  try {
    const rate = await mic.start(onAudio);
    mic.onEnded = () => { if (app.listening) { stopVoice(); showBanner('The microphone stopped (another app may have taken it). Tap Start to continue.'); } };
    buildEngine(rate);
    app.listening = true;
    if (store.s.settings.keepAwake) keepAwake(true);
    clearBanner();
    render();
  } catch (e) {
    app.listening = false;
    showBanner(micError(e));
    render();
  }
}

function stopVoice() {
  app.listening = false;
  mic.stop();
  keepAwake(false);
  if (app.engine && app.engine.floorDb != null) store.s.floorDb = Math.round(app.engine.floorDb * 10) / 10;
  app.engine = null;
  setHeard(false);
  render();
}

function restartEngineIfListening() {
  if (!app.listening || !mic.ctx) return;
  if (voicePlan().mode === 'needs-cal') {
    stopVoice();
    showBanner(`Voice counting paused: ${shortName(store.dhikr)} hasn’t been set up for your voice yet.`, [['Set up now (20 s)', () => { clearBanner(); calibrate([store.cur.dhikrId], { thenListen: true }); }]]);
    return;
  }
  buildEngine(mic.sampleRate);
}

function onAudio(chunk) {
  const eng = app.engine;
  if (!eng) return;
  const events = eng.process(chunk);
  for (const ev of events) {
    switch (ev.type) {
      case 'level': app.level = ev; scheduleMeter(); break;
      case 'count':
        store.add(ev.id || store.cur.dhikrId, ev.delta, 'voice');
        app.lastVoice = { id: ev.id || store.cur.dhikrId, frames: ev.frames, at: Date.now(), score: ev.score, ratio: ev.ratio };
        setHeard('ok', ev);
        break;
      case 'unmatched': setHeard('miss'); break;
      case 'rejected': setHeard('miss', ev); break;
      case 'other': {
        const now = Date.now();
        if (now - app.lastOther > 8000) {
          app.lastOther = now;
          const d = getDhikr(ev.id);
          toast(`Heard ${d ? d.tr : 'another dhikr'}, not counted.`, { action: 'Switch', onAction: () => store.selectDhikr(ev.id), ms: 5000 });
        }
        break;
      }
      case 'hint':
        showBanner(`Hearing speech that isn’t ${shortName(store.dhikr)}, so it’s not being counted. If that was you saying ${shortName(store.dhikr)}, add a few samples in the voice you’re using now.`, [
          ['Add samples', () => { stopVoice(); calibrate([store.cur.dhikrId], { append: true, style: 'whisper' }); }],
          ['Recalibrate', () => { stopVoice(); calibrate([store.cur.dhikrId], { thenListen: true }); }],
        ]);
        break;
    }
  }
}

// ---------- feedback ----------
store.on((type, data) => {
  const S = store.s.settings;
  const ctx = app.listening ? mic.ctx : null;
  const ding = (kind) => { if (S.chime) { const ms = chime(kind, ctx); app.engine && app.engine.suppress(ms); } };
  if (type === 'count' && data.delta > 0) {
    bump();
    if (data.reached) { ding('target'); if (S.haptics) haptic('target'); toast(`${shortName(getDhikr(data.id))}: ${data.count}, target reached`); }
    else if (data.milestone && S.milestones) { ding('tick'); if (S.haptics) haptic('tick'); }
    else if (data.source === 'tap' && S.haptics) haptic('tap');
  }
  if (type === 'routine-step') { const d = getDhikr(data.id); toast(`Next: ${d.tr} ×${store.cur.target}`); restartEngineIfListening(); }
  if (type === 'routine-done') { ding('done'); if (S.haptics) haptic('done'); toast(`${data.name} complete. May Allah accept it.`, { ms: 5000 }); }
  if (type === 'select' || type === 'calibration') restartEngineIfListening();
  if (type === 'settings' && data.k === 'showScores') render();
  if (type === 'settings' && data.k === 'strictness') restartEngineIfListening();
  if (type === 'settings' && data.k === 'keepAwake' && app.listening) keepAwake(data.v);
  if (type === 'error') toast(data.message);
  render();
});

// ---------- rendering ----------
const el = {
  stats: $('#stats'), pickLabel: $('#pick-label'), pickDhikr: $('#pick-dhikr'), targetLabel: $('#target-label'),
  counter: $('#counter'), ar: $('#d-ar'), tr: $('#d-tr'), count: $('#d-count'), of: $('#d-of'), hint: $('#d-hint'), prog: $('#d-prog'), steps: $('#d-steps'), heard: $('#heard'),
  voiceBtn: $('#btn-voice'), meter: $('#meter'), voiceLine: $('#voice-line'),
  sens: $('#sl-sens'), sensV: $('#sl-sens-v'), pace: $('#sl-pace'), paceLabel: $('#sl-pace-label'),
  sessTable: $('#sess-table'), sessMeta: $('#sess-meta'), bars: $('#bars'), barLabels: $('#bar-labels'), weekTotal: $('#week-total'), bannerSlot: $('#banner-slot'),
};

function render() {
  const cur = store.cur, d = store.dhikr, S = store.s.settings;
  const st = store.stats(d.id);
  el.stats.innerHTML = `Streak: <b>${st.streak}d</b> • Today: <b>${fmt(st.today)}</b> • Total: <b>${fmt(st.total)}</b>`;

  // pickers
  const routine = cur.routine && ROUTINES.find((r) => r.id === cur.routine.id);
  el.pickLabel.textContent = cur.auto ? 'Auto-detect' : routine ? routine.name : shortName(d);
  el.pickDhikr.classList.toggle('is-auto', !!cur.auto);
  const target = store.targetFor(d.id);
  el.targetLabel.textContent = target ? `Target: ${target}` : 'Target: none';

  // counter
  el.ar.textContent = d.ar;
  el.ar.classList.toggle('long', d.ar.length > 40);
  el.tr.textContent = d.tr;
  const n = store.count;
  el.count.textContent = fmt(n);
  el.of.textContent = target ? `${fmt(n)} of ${fmt(target)}` : `${fmt(n)} counted`;
  el.of.classList.toggle('done', !!target && n >= target);
  el.counter.classList.toggle('reached', !!target && n >= target);
  el.prog.style.width = target ? `${Math.min(100, (n / target) * 100)}%` : '0';
  el.hint.textContent = app.listening
    ? (app.plan?.mode === 'auto' ? 'Listening — say any calibrated dhikr' : 'Listening — say it however you like: fast, slow, or run together. Tap to add one.')
    : 'Tap anywhere in this box or enable voice below';
  if (routine) {
    el.steps.hidden = false;
    el.steps.innerHTML = '';
    routine.steps.forEach((s, i) => el.steps.append(h('i', { class: i < cur.routine.step ? 'done' : i === cur.routine.step ? 'on' : '', title: getDhikr(s.id).tr })));
  } else el.steps.hidden = true;

  // voice button
  el.voiceBtn.classList.toggle('live', app.listening);
  el.voiceBtn.innerHTML = app.listening ? '<span class="live-dot"></span><span>Stop Listening</span>' : `${ICON.mic}<span>Start Voice Counting</span>`;
  if (!app.listening) { el.meter.querySelector('.lvl').style.width = '0'; el.meter.querySelector('.peak').style.width = '0'; }

  // voice status line
  const plan = app.listening ? app.plan : voicePlan();
  el.voiceLine.innerHTML = '';
  const chip = (cls, text, ic) => h('span', { class: 'chip ' + cls }, ic ? h('span', { html: ICON[ic], style: { display: 'contents' } }) : null, text);
  const link = (text, fn) => h('button', { class: 'linkish', onclick: fn }, text);
  if (!Mic.supported()) el.voiceLine.append(chip('warn', 'Microphone not available in this browser'));
  else if (plan.mode === 'auto') el.voiceLine.append(chip('ok', `Auto-detect · ${Object.keys(store.s.calibrations).length} dhikr`, 'check'), link('Add another', () => calibrate(nextUncalibrated())));
  else if (plan.mode === 'match') el.voiceLine.append(chip('ok', `Listens for ${shortName(d)} only`, 'check'), link('Recalibrate', () => calibrate([d.id])));
  else {
    const outdated = !cur.auto && store.s.calibrations[d.id] && !store.isReady(d.id);
    el.voiceLine.append(chip('warn', cur.auto ? 'Teach it 2+ dhikr to auto-detect' : outdated ? `${shortName(d)} needs a quick re-setup` : `Not set up for ${shortName(d)} yet`), link(cur.auto ? 'Set up voice' : outdated ? 'Redo setup (20 s)' : 'Teach it my voice (20 s)', () => calibrate(plan.ids)));
  }

  // sliders
  el.sens.value = S.sens; sliderFill(el.sens);
  el.sensV.textContent = sensLabel(S.sens);
  el.pace.min = 0; el.pace.max = 2; el.pace.step = 1;
  el.pace.value = { strict: 0, balanced: 1, relaxed: 2 }[S.strictness] ?? 1;
  el.paceLabel.innerHTML = `Matching: <b>${S.strictness[0].toUpperCase() + S.strictness.slice(1)}</b>`;
  el.pace.disabled = false;
  sliderFill(el.pace);

  renderSession();
  renderWeek(st);
}

function renderSession() {
  const sess = store.session, cur = store.cur;
  const items = sess ? { ...sess.items } : {};
  if (!cur.auto && !items[cur.dhikrId]) items[cur.dhikrId] = { count: 0, rounds: 0 };
  const rows = Object.entries(items).filter(([id, it]) => it.count > 0 || id === cur.dhikrId);
  const total = rows.reduce((a, [, it]) => a + it.count, 0);
  if (sess) {
    const start = new Date(sess.startedAt);
    const mins = Math.max(0, Math.round((Date.now() - start) / 60000));
    el.sessMeta.innerHTML = `Started ${start.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}${mins ? ` · ${mins} min` : ''}${rows.length > 1 ? ` · <b>${fmt(total)}</b>` : ''}`;
  }
  el.sessTable.innerHTML = '';
  if (!rows.length) { el.sessTable.append(h('p', { class: 'empty' }, 'Nothing counted yet in this session.')); return; }
  el.sessTable.append(h('table', { class: 'tbl' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Dhikr'), h('th', { class: 'num' }, 'Rounds'), h('th', { class: 'num' }, 'Count'))),
    h('tbody', {}, ...rows.map(([id, it]) => {
      const d = getDhikr(id);
      const roundsNow = it.rounds + ((cur.counts[id] || 0) > 0 ? 1 : 0);
      return h('tr', { class: id === cur.dhikrId ? 'current' : '' },
        h('td', { class: 'name' }, d ? shortName(d) : id, d && d.ar.length < 30 ? h('small', { lang: 'ar' }, d.ar) : null),
        h('td', { class: 'num' }, roundsNow || '–'),
        h('td', { class: 'num' }, h('b', {}, fmt(it.count))));
    }))));
}

function renderWeek(st) {
  const max = Math.max(1, ...st.week.map((w) => w.phrase));
  el.bars.innerHTML = ''; el.barLabels.innerHTML = '';
  for (const w of st.week) {
    el.bars.append(h('div', { class: 'bar', title: `${w.label}: ${w.phrase}` }, h('i', { class: w.phrase ? '' : 'zero', style: { height: `${w.phrase ? Math.max(6, (w.phrase / max) * 100) : 2}%` } })));
    el.barLabels.append(h('span', {}, w.label));
  }
  el.weekTotal.textContent = fmt(st.phraseWeek);
}

let bumpT = null;
function bump() {
  el.count.classList.remove('bump'); void el.count.offsetWidth; el.count.classList.add('bump');
  clearTimeout(bumpT); bumpT = setTimeout(() => el.count.classList.remove('bump'), 260);
}

let heardT = null;
function setHeard(kind, ev) {
  const hEl = el.heard;
  if (!kind) { hEl.classList.remove('show'); return; }
  hEl.classList.add('show');
  hEl.classList.toggle('miss', kind === 'miss');
  // Diagnostics: match = how close to your samples (under 1 passes); vs-not = how much closer
  // to your dhikr than to your "not this" examples (must be under the Matching setting).
  const sc = store.s.settings.showScores && ev && ev.score != null ? ` · match ${ev.score.toFixed(2)}${ev.ratio ? `, vs-not ${ev.ratio.toFixed(2)}` : ''}` : '';
  hEl.querySelector('span').textContent = (kind === 'miss' ? 'Heard, not counted' : 'Counted') + sc;
  clearTimeout(heardT);
  heardT = setTimeout(() => { if (app.listening) { hEl.classList.remove('miss'); hEl.querySelector('span').textContent = 'Listening'; } else hEl.classList.remove('show'); }, 1200);
}

let meterRaf = 0;
function scheduleMeter() {
  if (meterRaf) return;
  meterRaf = requestAnimationFrame(() => {
    meterRaf = 0;
    const L = app.level; if (!L || !app.listening) return;
    const lo = Math.min(L.floor - 6, -75), hi = -10;
    const pos = (db) => Math.max(0, Math.min(100, ((db - lo) / (hi - lo)) * 100));
    el.meter.querySelector('.lvl').style.width = pos(L.db) + '%';
    app.peak = Math.max((app.peak || 0) * 0.97, pos(L.db));
    el.meter.querySelector('.peak').style.width = app.peak + '%';
    el.meter.querySelector('.thr').style.left = pos(L.thr) + '%';
    el.meter.classList.toggle('speaking', L.speaking);
    if (!el.heard.classList.contains('show')) { el.heard.classList.add('show'); el.heard.querySelector('span').textContent = 'Listening'; }
  });
}

// ---------- banners ----------
function showBanner(msg, actions = []) {
  clearBanner();
  const b = h('div', { class: 'banner' },
    h('div', {}, msg, actions.length ? h('div', { style: { display: 'flex', gap: '12px', marginTop: '6px' } }, ...actions.map(([t, fn]) => h('button', { class: 'linkish', style: { color: 'inherit' }, onclick: fn }, t))) : null),
    h('button', { class: 'x', 'aria-label': 'Dismiss', onclick: clearBanner }, '×'));
  el.bannerSlot.append(b);
  app.banner = b;
}
function clearBanner() { if (app.banner) { app.banner.remove(); app.banner = null; } }

// ---------- calibration ----------
function nextUncalibrated() {
  return ['subhanallah', 'alhamdulillah', 'allahuakbar', 'astaghfirullah', 'lailahaillallah'].filter((id) => !store.s.calibrations[id]).slice(0, 3);
}
function calibrate(ids, opts = {}) {
  if (!ids || !ids.length) ids = [store.cur.dhikrId];
  if (!Mic.supported()) { toast('This browser can’t use the microphone.'); return; }
  const { thenListen, ...calOpts } = opts;
  if (app.listening) stopVoice();
  openCalibration({
    store, mic, ids, ...calOpts,
    intro: thenListen ? 'Before Tasbih can recognise it, say it 5 times so it learns how you say it. It will then count this dhikr only.' : null,
    // (step 2 then asks for a few other phrases, so it knows what NOT to count)
    onDone: (done) => {
      if (done.length) {
        const c = store.s.calibrations[done[done.length - 1]];
        if (c && c.sensDb) store.setSetting('sens', Math.max(store.s.settings.sens, dbToSens(c.sensDb)));
        if (thenListen && voicePlan().mode !== 'needs-cal') { startVoice(); return; }
        toast(done.length > 1 ? `${done.length} dhikr set up. Tap Start Voice Counting.` : 'Set up. Tap Start Voice Counting.');
      }
      render();
    },
  });
}

// ---------- wiring ----------
el.counter.addEventListener('click', () => store.add(null, 1, 'tap'));
el.counter.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); store.add(null, 1, 'tap'); } });
$('#btn-voice').addEventListener('click', () => (app.listening ? stopVoice() : startVoice()));
// −1 right after a wrong voice count also teaches Tasbih never to count that sound again.
$('#btn-minus').addEventListener('click', () => {
  const lv = app.lastVoice, id = store.cur.dhikrId;
  const removed = store.add(null, -1, 'tap');
  // Ask before learning: if the count was actually right, teaching it "not this" would hurt.
  if (removed && lv && lv.id === id && Date.now() - lv.at < 15000 && lv.frames && lv.frames.length >= 10 && store.isReady(id)) {
    app.lastVoice = null;
    toast('Removed 1.', { action: 'Never count that sound', ms: 6000, onAction: () => {
      // Guard: if that sound is as close to your samples as they are to each other, it really
      // was your dhikr. Learning it as "not this" would stop real repetitions being counted.
      // A wrong sound that slipped through sits near the limits; a real repetition matches
      // your samples far better (match well under 1 and far from your "not this" examples).
      if (lv.score != null && lv.score < 0.75 && (lv.ratio ?? 0) < 0.45) {
        toast(`That sounded just like your ${shortName(getDhikr(id))}, so I’ll keep counting it. If it miscounts often, redo the setup.`, { ms: 6000 });
        return;
      }
      store.addNegative(id, lv.frames);
      toast('Got it. That sound won’t be counted again.');
    } });
  }
});
$('#btn-reset').addEventListener('click', () => {
  const id = store.cur.dhikrId, prev = store.reset();
  if (prev) toast(`Counter reset (was ${prev})`, { action: 'Undo', onAction: () => store.undoReset(id, prev), ms: 5000 });
});
$('#pick-dhikr').addEventListener('click', () => openPicker({ store, onCalibrate: (ids) => calibrate(ids) }));
$('#pick-target').addEventListener('click', () => openTarget({ store }));
$('#btn-settings').addEventListener('click', () => openSettings({ store, onCalibrate: calibrate, onInstall: openInstall, onAbout: openAbout }));
$('#btn-history').addEventListener('click', () => openHistory({ store }));
$('#btn-about').addEventListener('click', openAbout);
$('#btn-new-dhikr').addEventListener('click', () => { if (store.count) store.repeatDhikr(); openPicker({ store, title: 'New dhikr', onCalibrate: (ids) => calibrate(ids) }); });
$('#btn-repeat').addEventListener('click', () => {
  const d = store.dhikr;
  if (store.repeatDhikr()) toast(`Round of ${d.tr} saved. Starting again.`); else toast('Count something first, then Repeat starts a new round.');
});
$('#btn-new-session').addEventListener('click', () => {
  const ended = store.newSession();
  const total = ended ? Object.values(ended.items).reduce((a, i) => a + i.count, 0) : 0;
  toast(total ? `Session saved: ${fmt(total)} dhikr. New session started.` : 'New session started.');
});
el.sens.addEventListener('input', () => {
  store.s.settings.sens = +el.sens.value; sliderFill(el.sens); el.sensV.textContent = sensLabel(+el.sens.value);
  if (app.engine) app.engine.updateSettings({ sensDb: sensToDb(+el.sens.value) });
});
el.sens.addEventListener('change', () => store.setSetting('sens', +el.sens.value));
el.pace.addEventListener('input', () => {
  sliderFill(el.pace);
  const v = ['strict', 'balanced', 'relaxed'][+el.pace.value];
  el.paceLabel.innerHTML = `Matching: <b>${v[0].toUpperCase() + v.slice(1)}</b>`;
});
el.pace.addEventListener('change', () => store.setSetting('strictness', ['strict', 'balanced', 'relaxed'][+el.pace.value]));

// backup
$('#btn-export').addEventListener('click', () => {
  const blob = new Blob([store.exportJSON()], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `tasbih-backup-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Backup downloaded');
});
$('#btn-import').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try { store.importJSON(await f.text()); toast('Backup restored'); } catch (err) { toast(err.message || 'Could not read that file'); }
  e.target.value = '';
});

// iPhone pauses the mic in the background; resume when the app comes back.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'hidden') {
    if (app.listening && isIOS) { app.resumeOnVisible = true; stopVoice(); }
    store.save(true);
  } else if (app.resumeOnVisible) {
    app.resumeOnVisible = false;
    await startVoice();
    if (!app.listening) showBanner('Listening paused while the app was in the background. Tap Start to continue.');
  } else if (app.listening && !mic.active) {
    stopVoice();
    showBanner('Listening paused while the app was in the background. Tap Start to continue.');
  }
});
window.addEventListener('pagehide', () => store.save(true));
setInterval(() => { if (!document.hidden) renderSession(); }, 30000);

// first run
document.querySelectorAll('[data-version]').forEach((n) => { n.textContent = VERSION; });
render();
if (!store.s.onboarded) {
  openOnboarding({
    store,
    onMic: async () => { try { await Mic.requestPermission(); return true; } catch (e) { return micError(e); } },
    onCalibrate: (ids) => calibrate(ids),
    onFinish: render,
  });
}

// offline support
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
