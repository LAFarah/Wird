// Setup ("calibration") flow, two short steps per dhikr:
//  1. Say the dhikr 5 times — Tasbih learns how YOU say it.
//  2. Say a few other phrases and a normal sentence — Tasbih learns what NOT to count.
import { h, openSheet, ICON, seg } from './dom.js';
import { getDhikr } from '../core/glossary.js';
import { CalibrationRecorder } from '../core/engine.js';
import { analyseCalibration, analyseNegatives } from '../core/calibration.js';
import { LevelTracker, Segmenter } from '../core/level.js';
import { haptic } from '../platform/platform.js';

const REPS = 5;
const CONTRAST = [['subhanallah', 'SubhanAllah'], ['alhamdulillah', 'Alhamdulillah'], ['allahuakbar', 'Allahu Akbar'], ['astaghfirullah', 'Astaghfirullah'], ['bismillah', 'Bismillah']];
const contrastFor = (id) => CONTRAST.filter(([k]) => k !== id).slice(0, 3).map(([, t]) => t);

export function openCalibration({ store, mic, ids, style = 'normal', append = false, intro = null, onDone }) {
  let idx = 0;
  let curStyle = style;
  let curAppend = append;
  let phase = 'samples';          // 'samples' | 'contrast'
  let pending = null;             // step-1 result waiting for step 2
  let recording = false;
  let rec = null, lt = null, sg = null, bursts = 0, lastEnd = 0, frameNo = 0, voiced = 0, stopTimer = null;
  const results = [];

  const sheet = openSheet({ title: 'Teach Tasbih your voice', full: true, onClose: () => { stopRec(false); onDone && onDone(results); } });

  function render(state = 'ready', msg = '') {
    const d = getDhikr(ids[idx]);
    const existing = store.s.calibrations[d.id];
    const twoSteps = !curAppend;
    const recBtn = h('button', { class: 'rec' + (recording ? ' live' : ''), 'aria-label': recording ? 'Stop' : 'Record', html: recording ? ICON.stop : ICON.mic, onclick: () => (recording ? stopRec(true) : startRec()) });
    let body;
    if (phase === 'samples') {
      const dots = h('div', { class: 'dots' }, ...Array.from({ length: REPS }, (_, i) => h('i', { class: i < bursts ? 'on' : '' })));
      body = h('div', { class: 'cal-wrap' },
        ids.length > 1 ? h('div', { class: 'section-label', style: { marginTop: 0 } }, `Dhikr ${idx + 1} of ${ids.length}`) : null,
        twoSteps && state !== 'done' ? h('div', { class: 'section-label', style: { marginTop: ids.length > 1 ? '2px' : 0 } }, 'Step 1 of 2 · your dhikr') : null,
        h('div', { class: 'ar' + (d.ar.length > 40 ? ' long' : ''), lang: 'ar', dir: 'rtl' }, d.ar),
        h('div', { class: 'tr' }, d.tr),
        intro && state === 'ready' && idx === 0 ? h('p', { class: 'cal-steps', style: { margin: '10px 0 0' } }, h('b', {}, intro)) : null,
        h('div', { class: 'cal-steps' },
          state === 'ready' ? [`Tap the button and say it `, h('b', {}, `${REPS} times`), `, the way you normally do dhikr. Any speed is fine; just take a breath between each so it can tell them apart.`] :
          state === 'recording' ? 'Listening… say it the way you normally do.' : ''),
        state !== 'done' ? h('div', {}, seg([['normal', 'Normal voice'], ['whisper', 'Whisper']], curStyle, (v) => { curStyle = v; })) : null,
        state !== 'done' ? dots : null,
        state !== 'done' ? recBtn : null,
        h('div', { class: 'cal-msg' + (state === 'error' ? ' err' : state === 'done' ? ' ok' : '') }, msg),
        state === 'done' ? doneActions(d) : null,
        state === 'ready' && existing ? h('p', { class: 'en', style: { marginTop: '16px' } },
          curAppend ? `Adding samples to your existing setup (${existing.samples} so far).` : `Already set up. Recording again replaces it.`) : null,
        state === 'ready' || state === 'error' ? h('button', { class: 'btn ghost', style: { marginTop: '18px' }, onclick: skip }, ids.length > 1 && idx < ids.length - 1 ? 'Skip this one' : 'Not now') : null,
      );
      sheet.dots = dots;
    } else {
      const phrases = contrastFor(d.id);
      body = h('div', { class: 'cal-wrap' },
        h('div', { class: 'section-label', style: { marginTop: 0 } }, 'Step 2 of 2 · what not to count'),
        h('p', { class: 'cal-steps', style: { marginTop: '6px' } }, h('b', {}, `So Tasbih never mistakes other words for ${d.tr}, tap the button and say:`)),
        h('div', { class: 'pills' }, ...phrases.map((p) => h('span', { class: 'pill', style: { display: 'inline-flex', alignItems: 'center' } }, p))),
        h('p', { class: 'cal-steps', style: { margin: '4px 0 12px' } }, 'then one normal sentence, like “It’s cold outside today.”'),
        h('div', { class: 'meter', style: { maxWidth: '240px', margin: '8px auto 6px' } }, h('i', { class: 'lvl', style: { width: `${Math.min(100, voiced / 3.5)}%` } })),
        recBtn,
        h('div', { class: 'cal-msg' + (state === 'error' ? ' err' : '') }, state === 'recording' ? 'Listening… tap stop when you’ve finished.' : msg),
        state === 'ready' || state === 'error' ? h('button', { class: 'btn ghost', style: { marginTop: '12px' }, onclick: () => finish([]) }, 'Skip this step (less accurate)') : null,
      );
      sheet.meter = body.querySelector('.meter .lvl');
    }
    sheet.render(body);
    sheet.recBtn = recBtn;
  }

  function doneActions(d) {
    const next = idx < ids.length - 1 ? getDhikr(ids[idx + 1]) : null;
    return h('div', { style: { display: 'grid', gap: '8px', marginTop: '14px' } },
      next ? h('button', { class: 'btn primary block', style: { height: '46px' }, onclick: () => { idx++; curAppend = append; curStyle = style; bursts = 0; phase = 'samples'; render(); } }, `Next: ${next.tr}`) : h('button', { class: 'btn primary block', style: { height: '46px' }, onclick: () => sheet.close() }, intro ? 'Start counting' : 'Done'),
      h('button', { class: 'btn block', onclick: () => { curAppend = true; curStyle = curStyle === 'whisper' ? 'normal' : 'whisper'; bursts = 0; phase = 'samples'; render('ready'); } },
        curStyle === 'whisper' ? 'Also add normal-voice samples' : 'Also add whisper samples'),
      h('p', { class: 'en' }, 'If it ever counts something you didn’t say, tap −1 straight away: it removes the count and learns never to count that sound.'),
    );
  }

  function skip() {
    if (idx < ids.length - 1) { idx++; bursts = 0; phase = 'samples'; render(); } else sheet.close();
  }

  async function startRec() {
    try {
      bursts = 0; frameNo = 0; lastEnd = 0; voiced = 0;
      recording = true;
      render('recording', '');
      const rate = await mic.start(onChunk);
      rec = new CalibrationRecorder(rate);
      lt = new LevelTracker({ sensDb: curStyle === 'whisper' ? 6 : 9 });
      sg = new Segmenter({ gapFrames: 25 });
      clearTimeout(stopTimer);
      stopTimer = setTimeout(() => recording && stopRec(true), phase === 'samples' ? 25000 : 20000);
    } catch (e) {
      recording = false;
      render('error', micError(e));
    }
  }

  function onChunk(chunk) {
    if (!rec) return;
    const frames = rec.process(chunk);
    let peak = -100;
    for (const f of frames) {
      frameNo++;
      lt.update(f.e);
      peak = Math.max(peak, f.e);
      if (!lt.ready) continue;
      const ev = sg.update(frameNo, f.e, lt.thrHigh, lt.thrLow);
      if (sg.inSpeech) voiced++;
      if (ev && ev.type === 'end' && ev.end - ev.start > 15) {
        lastEnd = frameNo;
        if (phase === 'samples') {
          bursts = Math.min(REPS, bursts + 1);
          haptic('tap');
          if (sheet.dots) [...sheet.dots.children].forEach((d, i) => d.classList.toggle('on', i < bursts));
        }
      }
    }
    if (sheet.recBtn && lt.ready) {
      const r = Math.max(0, Math.min(1, (peak - lt.floor) / 35));
      sheet.recBtn.style.setProperty('--ring', `${8 + r * 16}px`);
    }
    if (phase === 'contrast' && sheet.meter) sheet.meter.style.width = `${Math.min(100, voiced / 3.5)}%`;
    // auto-stop: step 1 after 5 reps and a second of quiet; step 2 after ~3.5 s of speech and 1.5 s of quiet
    if (phase === 'samples' && bursts >= REPS && !sg.inSpeech && frameNo - lastEnd > 90) stopRec(true);
    if (phase === 'contrast' && voiced >= 350 && !sg.inSpeech && frameNo - lastEnd > 150) stopRec(true);
  }

  function stopRec(analyse) {
    clearTimeout(stopTimer);
    if (!recording) return;
    recording = false;
    mic.stop();
    const frames = rec ? rec.frames : [];
    rec = null;
    if (!analyse) return;
    const d = getDhikr(ids[idx]);
    if (phase === 'samples') {
      const r = analyseCalibration(frames, REPS);
      if (!r.ok) { haptic('error'); bursts = 0; render('error', r.message); return; }
      r.style = curStyle;
      haptic('target');
      if (curAppend) { save(d, r, []); return; }
      pending = { r, note: r.dropped ? ' (One sample sounded different, so it was left out.)' : '' };
      phase = 'contrast';
      voiced = 0;
      render('ready');
      return;
    }
    const n = analyseNegatives(frames);
    if (!n.ok) { haptic('error'); render('error', n.message); return; }
    finish(n.negatives);
  }

  function finish(negatives) {
    const d = getDhikr(ids[idx]);
    save(d, pending.r, negatives, pending.note);
  }

  function save(d, r, negatives, note = '') {
    r.negatives = negatives;
    store.saveCalibration(d.id, r, { append: curAppend });
    results.push(d.id);
    haptic('target');
    phase = 'samples';
    render('done', `Got it. Tasbih will now count ${d.tr} only, and ignore other words and sounds.${note}`);
  }

  render();
  return sheet;
}

export function micError(e) {
  const n = e && e.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Microphone access is blocked. Allow it in your browser settings (on iPhone: Settings › Safari › Microphone), then try again.';
  if (n === 'NotFoundError') return 'No microphone was found on this device.';
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return 'The microphone only works over https. Open the app from its https link.';
  return 'Could not start the microphone: ' + (e && e.message ? e.message : 'unknown error');
}
