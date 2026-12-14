// Bottom sheets: dhikr picker & glossary, target, settings, history, about, install, onboarding.
import { h, openSheet, ICON, icon, toggle, seg, fmt, toast } from './dom.js';
import { DHIKR, CATEGORIES, ROUTINES, getDhikr, shortName } from '../core/glossary.js';
import { isIOS, isAndroid, isStandalone, canPromptInstall, promptInstall, wakeLockSupported } from '../platform/platform.js';

// ---------- Dhikr picker / glossary ----------
export function openPicker({ store, onCalibrate, title = 'Choose dhikr' }) {
  let q = '', cat = 'all', open = null;
  const sheet = openSheet({ title, full: true });
  const calibrated = () => Object.keys(store.s.calibrations);

  function item(d) {
    const sel = !store.cur.auto && !store.cur.routine && store.cur.dhikrId === d.id;
    const isCal = !!store.s.calibrations[d.id];
    const more = open === d.id ? h('div', { class: 'item-more' },
      h('div', {}, h('b', {}, d.en)),
      h('div', {}, h('span', { style: { color: 'var(--muted)' } }, 'When: '), d.when),
      h('div', {}, d.virtue),
      h('div', { class: 'refs' }, ...d.refs.map((r) => h('a', { href: r.url, target: '_blank', rel: 'noopener' }, r.label + ' ↗'))),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: () => { store.selectDhikr(d.id); sheet.close(); } }, 'Count this'),
        h('button', { class: 'btn', onclick: () => { sheet.close(); onCalibrate([d.id]); } }, isCal ? 'Recalibrate voice' : 'Calibrate voice')),
      !d.voice ? h('div', { class: 'en' }, 'Long du‘a: tap counting works best. Voice counting is more reliable for short phrases.') : null,
    ) : null;
    return h('div', { class: 'item' + (sel ? ' sel' : '') },
      h('button', { class: 'item-main', onclick: () => { store.selectDhikr(d.id); sheet.close(); } },
        h('div', { class: 'ar' + (d.ar.length > 40 ? ' long' : ''), lang: 'ar', dir: 'rtl' }, d.ar),
        h('div', { class: 't' }, d.tr),
        h('div', { class: 'tags' },
          isCal ? h('span', { class: 'tag cal' }, 'voice ✓') : null,
          h('span', { class: 'tag' }, d.fixed ? `×${d.target}` : 'open')),
        h('div', { class: 'm' }, d.en)),
      h('button', { class: 'info-btn', onclick: () => { open = open === d.id ? null : d.id; draw(); } }, open === d.id ? 'Hide details' : 'Virtue & source'),
      more);
  }

  function draw() {
    const scrollTop = sheet.body.scrollTop;
    const cal = calibrated();
    const ql = q.trim().toLowerCase();
    const list = DHIKR.filter((d) => (cat === 'all' || d.cat === cat) && (!ql || (d.tr + ' ' + d.en + ' ' + d.ar).toLowerCase().includes(ql)));
    const search = h('input', { class: 'search', type: 'search', placeholder: 'Search dhikr, meaning or Arabic', value: q });
    search.addEventListener('input', () => { q = search.value; draw(); const s = sheet.body.querySelector('.search'); s.focus(); s.setSelectionRange(q.length, q.length); });
    sheet.render([
      search,
      h('div', { class: 'tabs' },
        h('button', { class: 'tab' + (cat === 'all' ? ' on' : ''), onclick: () => { cat = 'all'; draw(); } }, 'All'),
        ...CATEGORIES.map((c) => h('button', { class: 'tab' + (cat === c.id ? ' on' : ''), onclick: () => { cat = c.id; draw(); } }, c.label))),
      !ql && cat === 'all' ? [
        h('div', { class: 'section-label' }, 'Hands-free modes'),
        h('button', { class: 'option', disabled: cal.length < 2, onclick: () => { store.setAuto(true); sheet.close(); } },
          h('span', { class: 'ico em', html: ICON.auto }),
          h('div', {}, h('b', {}, 'Auto-detect'), h('span', {}, cal.length < 2 ? 'Calibrate 2 or more dhikr to let Tasbih tell them apart' : `Counts whichever calibrated dhikr you say (${cal.length} ready)`))),
        ...ROUTINES.map((r) => h('button', { class: 'option', onclick: () => { store.startRoutine(r.id); sheet.close(); } },
          h('span', { class: 'ico', html: r.id === 'beforesleep' ? ICON.moon : ICON.list }),
          h('div', {}, h('b', {}, r.name), h('span', {}, `${r.desc} (${r.ref.label})`)))),
        h('div', { class: 'section-label' }, 'Glossary'),
      ] : null,
      list.length ? h('div', { class: 'list' }, ...list.map(item)) : h('p', { class: 'empty' }, 'Nothing matches that search.'),
      h('p', { class: 'en', style: { marginTop: '16px', lineHeight: 1.5 } }, 'References link to sunnah.com and quran.com. Virtues are short paraphrases; please read the full narrations.'),
    ].flat());
    sheet.body.scrollTop = scrollTop;
    const on = sheet.body.querySelector('.tab.on');
    if (on && on.parentElement) on.parentElement.scrollLeft = Math.max(0, on.offsetLeft - 16);
  }
  draw();
  return sheet;
}

// ---------- Target ----------
export function openTarget({ store }) {
  const sheet = openSheet({ title: 'Target' });
  const opts = [33, 34, 99, 100, 300, 1000];
  const input = h('input', { type: 'number', inputmode: 'numeric', min: '1', max: '100000', placeholder: 'Custom number' });
  const d = store.dhikr;
  sheet.render([
    h('div', { class: 'target-grid' }, ...opts.map((n) => h('button', { class: 'btn' + (store.cur.target === n ? ' on' : ''), onclick: () => { store.setTarget(n); sheet.close(); } }, n))),
    h('div', { class: 'field' }, input, h('button', { class: 'btn primary', style: { flex: 'none' }, onclick: () => { const n = parseInt(input.value, 10); if (n > 0) { store.setTarget(n); sheet.close(); } } }, 'Set')),
    h('button', { class: 'btn block ghost', style: { marginTop: '8px' }, onclick: () => { store.setTarget(0); sheet.close(); } }, 'No target (open count)'),
    d.fixed ? h('p', { class: 'en', style: { marginTop: '10px' } }, `${d.tr}: ${d.when}. ${d.refs[0].label}.`) : null,
  ]);
}

// ---------- Settings ----------
export function openSettings({ store, onCalibrate, onInstall, onAbout, onChange }) {
  const sheet = openSheet({ title: 'Settings', full: true });
  const S = store.s.settings;
  const set = (k) => (v) => { store.setSetting(k, v); onChange && onChange(k, v); };
  function draw() {
    const cals = Object.entries(store.s.calibrations);
    sheet.render([
      h('div', { class: 'section-label', style: { marginTop: 0 } }, 'Voice'),
      h('div', { class: 'rows' },
        h('div', { class: 'r' }, h('div', { class: 'grow' }, 'Matching', h('div', { class: 'd' }, 'Voice counting only counts the selected dhikr, said in your voice. Relaxed copes better with a noisy room; Strict is even pickier about other words.')), seg([['strict', 'Strict'], ['balanced', 'Balanced'], ['relaxed', 'Relaxed']], S.strictness, set('strictness'))),
        h('div', { class: 'r' }, h('div', { class: 'grow' }, 'Show match scores', h('div', { class: 'd' }, 'For testing: shows how closely each phrase heard matched your samples.')), toggle({ checked: S.showScores, onChange: set('showScores'), label: 'Show match scores' })),
      ),
      h('div', { class: 'section-label' }, 'Calibrated dhikr'),
      cals.length ? h('div', { class: 'rows' }, ...cals.map(([id, c]) => {
        const d = getDhikr(id);
        return h('div', { class: 'r' },
          h('div', { class: 'grow' }, d ? shortName(d) : id, h('div', { class: 'd' }, (c.v || 1) < 2 ? 'Old setup: redo it for the stricter matching' : `${c.templates.length} samples · ${(c.negatives || []).length} “not this” examples${c.corrections ? ` (${c.corrections} from −1)` : ''} · ${(c.styles || ['normal']).join(' + ')}`)),
          h('button', { class: 'btn', style: { height: '34px', fontSize: '13px' }, onclick: () => { sheet.close(); onCalibrate([id], { append: true, style: (c.styles || []).includes('whisper') ? 'normal' : 'whisper' }); } }, 'Add'),
          h('button', { class: 'btn danger', style: { height: '34px', fontSize: '13px' }, onclick: () => { store.deleteCalibration(id); draw(); } }, 'Delete'));
      })) : h('p', { class: 'empty' }, 'None yet. Each dhikr needs a 20-second voice setup before it can be counted by voice.'),
      h('button', { class: 'btn block', style: { marginTop: '8px' }, onclick: () => { sheet.close(); onCalibrate(['subhanallah', 'alhamdulillah', 'allahuakbar', 'astaghfirullah'].filter((x) => !store.s.calibrations[x])); } }, 'Calibrate the common dhikr'),
      h('div', { class: 'section-label' }, 'Feedback'),
      h('div', { class: 'rows' },
        h('div', { class: 'r' }, h('div', { class: 'grow' }, 'Chime at target'), toggle({ checked: S.chime, onChange: set('chime'), label: 'Chime' })),
        h('div', { class: 'r' }, h('div', { class: 'grow' }, isIOS ? 'Haptics' : 'Vibration', h('div', { class: 'd' }, isIOS ? 'iPhone web apps get limited haptics; the chime is the main signal.' : 'Buzz at your target.')), toggle({ checked: S.haptics, onChange: set('haptics'), label: 'Haptics' })),
        h('div', { class: 'r' }, h('div', { class: 'grow' }, 'Soft tick every 33'), toggle({ checked: S.milestones, onChange: set('milestones'), label: 'Milestones' })),
        h('div', { class: 'r' }, h('div', { class: 'grow' }, 'Keep screen awake while listening', h('div', { class: 'd' }, wakeLockSupported() ? (isIOS ? 'iPhone stops the microphone when the screen locks, so this keeps it on.' : 'Stops the screen sleeping mid-dhikr.') : 'Not supported in this browser.')), toggle({ checked: S.keepAwake, onChange: set('keepAwake'), label: 'Keep awake' })),
      ),
      h('div', { class: 'section-label' }, 'App'),
      h('div', { class: 'rows' },
        !isStandalone() ? h('div', { class: 'r' }, h('div', { class: 'grow' }, 'Install on your home screen', h('div', { class: 'd' }, 'Opens full-screen, works offline.')), h('button', { class: 'btn', style: { height: '34px' }, onclick: onInstall }, 'Install')) : null,
        h('div', { class: 'r' }, h('div', { class: 'grow' }, 'About & sources'), h('button', { class: 'btn', style: { height: '34px' }, onclick: onAbout }, 'Open')),
        h('div', { class: 'r' }, h('div', { class: 'grow' }, 'Erase everything', h('div', { class: 'd' }, 'Sessions, totals and voice calibrations on this device.')),
          h('button', { class: 'btn danger', style: { height: '34px' }, onclick: () => { if (confirm('Erase all Tasbih data on this device? This cannot be undone.')) { store.wipe(); sheet.close(); toast('All data erased'); } } }, 'Erase')),
      ),
      h('p', { class: 'en', style: { marginTop: '14px', textAlign: 'center' } }, h('span', { 'data-version': '' }, document.querySelector('[data-version]')?.textContent || 'v0.4'), ' · Your data stays on this device.'),
    ]);
  }
  draw();
  store.on((t) => { if (t === 'calibration') draw(); });
  return sheet;
}

// ---------- History ----------
export function openHistory({ store }) {
  const sheet = openSheet({ title: 'Past sessions', full: true });
  const draw = () => {
    const ss = store.s.sessions.filter((s) => Object.values(s.items).some((i) => i.count > 0));
    sheet.render(ss.length ? h('div', { class: 'hist' }, ...ss.map((s) => {
      const start = new Date(s.startedAt), end = s.endedAt ? new Date(s.endedAt) : null;
      const total = Object.values(s.items).reduce((a, i) => a + i.count, 0);
      const mins = end ? Math.max(1, Math.round((end - start) / 60000)) : null;
      return h('div', { class: 'h' },
        h('div', { class: 'h-top' }, h('b', {}, start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) + ', ' + start.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })), h('span', {}, s.id === store.cur.sessionId ? 'Current' : mins ? `${mins} min` : '')),
        h('div', { class: 'h-items' }, Object.entries(s.items).filter(([, i]) => i.count).map(([id, i]) => `${shortName(getDhikr(id)) || id} ${fmt(i.count)}${i.rounds ? ` (${i.rounds} round${i.rounds > 1 ? 's' : ''})` : ''}`).join(' · ')),
        h('div', { class: 'h-top', style: { marginTop: '6px' } }, h('span', {}, `Total ${fmt(total)}`),
          s.id !== store.cur.sessionId ? h('button', { class: 'linkish', style: { fontSize: '12.5px', color: 'var(--maroon)' }, onclick: () => { store.deleteSession(s.id); draw(); } }, 'Delete') : null));
    })) : h('p', { class: 'empty' }, 'No sessions yet. Your first one starts as soon as you count.'));
  };
  draw();
}

// ---------- About ----------
export function openAbout() {
  openSheet({ title: 'About Tasbih', full: true, body: [h('div', { class: 'prose' },
    h('p', {}, 'Tasbih counts your dhikr hands-free, so your hands can stay busy while your tongue stays moist with the remembrance of Allah: cooking, cleaning, driving, walking, working.'),
    h('h4', {}, 'Why we built it'),
    h('p', {}, 'Ramadan is the one month when almost every Muslim is trying to do more dhikr, and the verse that prescribes the fast ends with the command to glorify Allah (Qur’an 2:185). It is also when the days are fullest: working while fasting, cooking for iftar, getting up for suhoor. Tasbih keeps the count, so you don’t have to stop what your hands are doing.'),
    h('p', {}, 'It is built around the hadith of the hundred. The Prophet ﷺ said that whoever says “La ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamd, wa huwa ‘ala kulli shay’in qadir” a hundred times in a day gets the reward of freeing ten slaves, has a hundred good deeds written and a hundred sins erased, and is protected from Shaytan until evening (Sahih al-Bukhari 3293, Sahih Muslim 2691). Whoever says “SubhanAllahi wa bihamdihi” a hundred times a day is forgiven their sins, even if they are like the foam of the sea (Sahih al-Bukhari 6405). The Prophet ﷺ himself sought Allah’s forgiveness a hundred times a day (Sahih Muslim 2702).'),
    h('p', {}, 'The reward is tied to a number, so the count matters, in Ramadan and every other month.'),
    h('h4', {}, 'Your privacy'),
    h('p', {}, 'Listening happens entirely on your phone. Audio is analysed in memory a fraction of a second at a time and immediately discarded. It is never recorded, stored or uploaded. Calibration keeps a numeric voice profile (not audio) on this device only. Export or erase it any time.'),
    h('h4', {}, 'Sources'),
    h('p', {}, 'Every dhikr in the glossary links to its source on sunnah.com or quran.com. Virtues are short paraphrases. Please read the full narrations and ask people of knowledge about anything you are unsure of. If you spot an error, let us know.'),
    h('h4', {}, 'How counting works'),
    h('p', {}, 'For each dhikr you want counted by voice, there is a 20-second setup: you say it 5 times, then say a few other phrases and a normal sentence. Tasbih matches every phrase it hears against your samples, and only counts it if it is clearly closer to your dhikr than to anything you’ve said it is not. Other words, other dhikr, people talking and household noise are ignored. If it ever counts something wrong, tap −1 straight away: the count is removed and that sound is never counted again.'),
  )] });
}

// ---------- Install ----------
export function openInstall() {
  if (canPromptInstall()) { promptInstall(); return; }
  openSheet({ title: 'Install Tasbih', body: [h('div', { class: 'prose' },
    isIOS ? [
      h('p', {}, 'Add Tasbih to your Home Screen to open it full-screen like an app:'),
      h('div', { class: 'steps-ios' },
        h('div', {}, 'Tap the Share button ', h('span', { html: ICON.share, style: { display: 'inline-flex', width: '18px', height: '18px', verticalAlign: 'middle', color: 'var(--olive-deep)' } }), ' in Safari'),
        h('div', {}, 'Scroll down and tap “Add to Home Screen”'),
        h('div', {}, 'Tap “Add”, then open Tasbih from your Home Screen')),
      h('p', { class: 'en' }, 'On iPhone the microphone pauses if the screen locks, so keep Tasbih open while counting. “Keep screen awake” is on by default.'),
    ] : isAndroid ? [
      h('p', {}, 'In Chrome, tap the ⋮ menu, then “Install app” or “Add to Home screen”.'),
    ] : [h('p', {}, 'Open this page on your phone to install it. On a computer, use the install icon in the address bar.')],
  )] });
}

// ---------- Onboarding ----------
export function openOnboarding({ store, onMic, onCalibrate, onFinish }) {
  let step = 0;
  let chosen = new Set(['subhanallah', 'alhamdulillah', 'allahuakbar']);
  const sheet = openSheet({ title: null, full: true, closable: false });
  const starSvg = h('div', { class: 'star', html: ICON.star });
  function draw() {
    if (step === 0) sheet.render(h('div', { class: 'ob' },
      starSvg,
      h('h2', {}, 'Dhikr, hands-free'),
      h('p', {}, 'Tasbih listens while you cook, clean, drive or work, and counts every SubhanAllah, Alhamdulillah and Astaghfirullah for you.'),
      h('div', { class: 'points' },
        h('div', {}, h('span', { html: ICON.shield, style: { display: 'contents' } }), h('span', {}, h('b', {}, 'Private by design. '), 'Your voice is processed on your phone and never recorded or uploaded.')),
        h('div', {}, h('span', { html: ICON.wave, style: { display: 'contents' } }), h('span', {}, h('b', {}, 'Counts only your dhikr. '), '20 seconds of setup per dhikr teaches it how you say it; everything else is ignored.')),
        h('div', {}, h('span', { html: ICON.hands, style: { display: 'contents' } }), h('span', {}, h('b', {}, 'Tap still works. '), 'Tap the counter anytime; −1 fixes a miscount.'))),
      h('div', { class: 'grow' }),
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary', onclick: () => { step = 1; draw(); } }, 'Get started'),
        h('button', { class: 'btn ghost', onclick: finish }, 'Skip setup, just tap to count'))));
    if (step === 1) {
      const msg = h('p', { class: 'note' }, '');
      sheet.render(h('div', { class: 'ob' },
        h('div', { class: 'star', html: ICON.mic }),
        h('h2', {}, 'Allow the microphone'),
        h('p', {}, 'Tasbih needs to hear your dhikr to count it. It only listens while you have tapped Start, and you will see when it is on.'),
        isIOS ? h('p', { class: 'note' }, 'On iPhone, keep the app open while counting. The microphone pauses when the screen locks.') : null,
        msg,
        h('div', { class: 'grow' }),
        h('div', { class: 'actions' },
          h('button', { class: 'btn primary', onclick: async () => { const r = await onMic(); if (r === true) { step = 2; draw(); } else msg.textContent = r; } }, 'Allow microphone'),
          h('button', { class: 'btn ghost', onclick: finish }, 'Not now'))));
    }
    if (step === 2) {
      const opts = ['subhanallah', 'alhamdulillah', 'allahuakbar', 'astaghfirullah', 'lailahaillallah', 'subhanallahiwabihamdihi', 'salawat', 'laylatulqadr'];
      sheet.render(h('div', { class: 'ob' },
        h('div', { class: 'star', html: ICON.wave }),
        h('h2', {}, 'Teach it your voice'),
        h('p', {}, 'Pick the dhikr you say most. For each one you say it 5 times, then a few other phrases so it knows what not to count: about 20 seconds each.'),
        h('div', { class: 'pills' }, ...opts.map((id) => h('button', { class: 'pill' + (chosen.has(id) ? ' on' : ''), onclick: () => { chosen.has(id) ? chosen.delete(id) : chosen.add(id); draw(); } }, shortName(getDhikr(id))))),
        h('p', { class: 'note' }, 'Calibrating 2 or more lets Tasbih auto-detect which one you are saying.'),
        h('div', { class: 'grow' }),
        h('div', { class: 'actions' },
          h('button', { class: 'btn primary', disabled: !chosen.size, onclick: () => { const ids = [...chosen]; finish(); onCalibrate(ids); } }, `Start (${chosen.size})`),
          h('button', { class: 'btn ghost', onclick: finish }, 'Later'))));
    }
  }
  function finish() {
    store.s.onboarded = true;
    store.save(true);
    sheet.close();
    onFinish && onFinish();
  }
  draw();
}
