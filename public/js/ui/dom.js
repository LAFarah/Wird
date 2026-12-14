// Tiny DOM helpers, icons, toast and bottom-sheet primitives.

export const $ = (sel, root = document) => root.querySelector(sel);

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.appendChild(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const svg = (body, attrs = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"') =>
  `<svg viewBox="0 0 24 24" ${attrs}>${body}</svg>`;

export const ICON = {
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  stop: svg('<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  check: svg('<path d="m5 12 5 5 9-10"/>'),
  star: svg('<g stroke-width="1.6"><rect x="5" y="5" width="14" height="14"/><rect x="5" y="5" width="14" height="14" transform="rotate(45 12 12)"/></g><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/>'),
  auto: svg('<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/>'),
  list: svg('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'),
  shield: svg('<path d="M12 3 5 6v6c0 4 3 7.5 7 9 4-1.5 7-5 7-9V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>'),
  hands: svg('<path d="M7 11V6a2 2 0 1 1 4 0v5M11 10V4a2 2 0 1 1 4 0v6M15 10V6a2 2 0 1 1 4 0v8a7 7 0 0 1-7 7h-1a6 6 0 0 1-5.2-3L3 13.5a1.8 1.8 0 0 1 3-2L7 13"/>'),
  wave: svg('<path d="M3 12h2M7 8v8M11 5v14M15 9v6M19 11v2M21 12h0"/>'),
  info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  share: svg('<path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  moon: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
};
export const icon = (name) => h('span', { html: ICON[name] || '', style: { display: 'contents' } });

// ---------- toast ----------
let toastTimer = null;
export function toast(msg, { action, onAction, ms = 3200 } = {}) {
  const el = $('#toast');
  el.innerHTML = '';
  el.append(h('span', {}, msg));
  if (action) el.append(h('button', { onclick: () => { el.classList.remove('show'); onAction && onAction(); } }, action));
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// ---------- sheets ----------
const stack = [];
export function openSheet({ title, body, full = false, onClose, closable = true }) {
  const scrim = h('div', { class: 'scrim', onclick: () => closable && close() });
  const head = title != null ? h('div', { class: 'sheet-head' },
    h('h3', {}, title),
    closable ? h('button', { class: 'icon-btn', 'aria-label': 'Close', html: ICON.close, onclick: () => close() }) : null) : null;
  const bodyEl = h('div', { class: 'sheet-body' });
  const sheet = h('div', { class: 'sheet' + (full ? ' full' : ''), role: 'dialog', 'aria-modal': 'true' }, full ? null : h('div', { class: 'grabber' }), head, bodyEl);
  document.body.append(scrim, sheet);
  document.body.style.overflow = 'hidden';
  const api = {
    el: sheet, body: bodyEl,
    setTitle: (t) => { const x = sheet.querySelector('.sheet-head h3'); if (x) x.textContent = t; },
    render: (content) => { bodyEl.innerHTML = ''; bodyEl.append(...[].concat(content).flat(Infinity).filter((x) => x != null && x !== false)); },
    close,
  };
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    scrim.classList.remove('show'); sheet.classList.remove('show');
    setTimeout(() => { scrim.remove(); sheet.remove(); }, 260);
    stack.splice(stack.indexOf(api), 1);
    if (!stack.length) document.body.style.overflow = '';
    onClose && onClose();
  }
  if (typeof body === 'function') body(api); else if (body) api.render(body);
  requestAnimationFrame(() => requestAnimationFrame(() => { scrim.classList.add('show'); sheet.classList.add('show'); }));
  stack.push(api);
  return api;
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && stack.length) stack[stack.length - 1].close(); });

export function toggle({ checked, onChange, label }) {
  const input = h('input', { type: 'checkbox', 'aria-label': label });
  input.checked = !!checked;
  input.addEventListener('change', () => onChange(input.checked));
  return h('span', { class: 'switch' }, input, h('i'));
}

export function seg(options, value, onChange) {
  const wrap = h('div', { class: 'seg', role: 'radiogroup' });
  const render = (v) => {
    wrap.innerHTML = '';
    for (const [val, lab] of options) wrap.append(h('button', { class: v === val ? 'on' : '', role: 'radio', 'aria-checked': String(v === val), onclick: () => { render(val); onChange(val); } }, lab));
  };
  render(value);
  return wrap;
}

export const fmt = (n) => Number(n || 0).toLocaleString();
export function sliderFill(input) {
  const p = ((input.value - input.min) / (input.max - input.min)) * 100;
  input.style.setProperty('--p', p + '%');
}
