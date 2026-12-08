/**
 * Runs inside every page of a live session (addInitScript). Reports user actions to the server
 * through the `__tlRecord` binding. Locators are built server-side from the element info.
 * Typing is buffered and flushed as one "fill" before the next click, Enter, blur or stop.
 */
export const RECORDER_SCRIPT = String.raw`(() => {
  if (window.__tlInstalled) return;
  window.__tlInstalled = true;
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const INTERACTIVE = 'button,a[href],[role=button],[role=link],[role=option],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=switch],[role=row],input,select,textarea,label,[data-testid],[formcontrolname]';
  const implicitRole = (el) => {
    const t = el.tagName.toLowerCase();
    if (t === 'button') return 'button';
    if (t === 'a' && el.hasAttribute('href')) return 'link';
    if (t === 'select') return 'combobox';
    if (t === 'textarea') return 'textbox';
    if (t === 'tr') return 'row';
    if (/^h[1-6]$/.test(t)) return 'heading';
    if (t === 'input') {
      const ty = (el.getAttribute('type') || 'text').toLowerCase();
      if (ty === 'checkbox') return 'checkbox';
      if (ty === 'radio') return 'radio';
      if (['button', 'submit', 'reset'].includes(ty)) return 'button';
      if (['text', 'email', 'tel', 'url', 'search', 'number', ''].includes(ty)) return ty === 'number' ? 'spinbutton' : 'textbox';
    }
    return '';
  };
  const labelOf = (el) => {
    if (el.labels && el.labels.length) return clean(el.labels[0].innerText);
    const by = el.getAttribute('aria-labelledby');
    if (by) return clean(by.split(/\s+/).map((id) => (document.getElementById(id) || {}).innerText || '').join(' '));
    const wrap = el.closest('label');
    return wrap ? clean(wrap.innerText) : '';
  };
  const nameOf = (el, role) => {
    const aria = el.getAttribute('aria-label');
    if (aria) return clean(aria);
    const lab = labelOf(el);
    if (lab) return lab;
    if (['button', 'link', 'option', 'tab', 'menuitem', 'row', 'heading', 'checkbox', 'radio'].includes(role)) {
      const t = el.tagName.toLowerCase() === 'input' ? el.value : el.innerText;
      if (clean(t)) return clean(t).slice(0, 80);
    }
    return clean(el.getAttribute('title'));
  };
  const cssOf = (el) => {
    const parts = [];
    let cur = el;
    for (let i = 0; cur && cur.nodeType === 1 && cur !== document.body && i < 4; i++) {
      let p = cur.tagName.toLowerCase();
      if (cur.id && !/\d{3,}/.test(cur.id)) { parts.unshift(p + '#' + CSS.escape(cur.id)); break; }
      const cls = [...cur.classList].filter((c) => !/^(ng-|cdk-|mat-mdc-focus|is-|has-)/.test(c)).slice(0, 2);
      if (cls.length) p += '.' + cls.map((c) => CSS.escape(c)).join('.');
      const sib = cur.parentElement ? [...cur.parentElement.children].filter((c) => c.tagName === cur.tagName) : [];
      if (sib.length > 1) p += ':nth-child(' + ([...cur.parentElement.children].indexOf(cur) + 1) + ')';
      parts.unshift(p);
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  };
  const info = (el) => {
    const role = el.getAttribute('role') || implicitRole(el);
    const o = { tag: el.tagName.toLowerCase(), css: cssOf(el) };
    const tid = el.getAttribute('data-testid') || el.getAttribute('data-test-id');
    if (tid) o.testId = tid;
    if (role) o.role = role;
    const name = nameOf(el, role);
    if (name) o.name = name;
    if (['input', 'select', 'textarea'].includes(o.tag)) { const l = labelOf(el); if (l) o.label = l; }
    if (el.getAttribute('placeholder')) o.placeholder = el.getAttribute('placeholder');
    if (el.getAttribute('formcontrolname')) o.formControlName = el.getAttribute('formcontrolname');
    const txt = clean(el.innerText);
    if (txt && !['input', 'select', 'textarea'].includes(o.tag)) o.text = txt.slice(0, 80);
    return o;
  };
  const send = (act, el, value) => { try { window.__tlRecord({ act, el: info(el), value }); } catch (e) {} };
  const isText = (el) => (el.tagName === 'TEXTAREA') || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'file'].includes((el.type || '').toLowerCase()));
  let pending = null;
  const flush = () => {
    if (!pending) return;
    const { el } = pending;
    pending = null;
    send('fill', el, el.type === 'password' ? '<mật khẩu>' : el.value);
  };
  window.__tlFlush = flush;
  document.addEventListener('input', (e) => { const el = e.target; if (el && isText(el)) pending = { el }; }, true);
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (!el) return;
    if (el.tagName === 'SELECT') { const opt = el.selectedOptions[0]; send('select', el, opt ? clean(opt.label || opt.text) : el.value); return; }
    if (isText(el)) { if (pending && pending.el === el) flush(); }
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const el = e.target;
    if (!el || !isText(el)) return;
    flush();
    send('press', el, 'Enter');
  }, true);
  document.addEventListener('click', (e) => {
    const raw = e.target;
    if (!raw || !raw.closest) return;
    const el = raw.closest(INTERACTIVE) || raw;
    if (pending && pending.el !== el) flush();
    if (el.tagName === 'LABEL' && el.control) return; // the click is replayed on the control itself
    if (isText(el) || el.tagName === 'SELECT' || el.tagName === 'OPTION') return;
    if (el.tagName === 'INPUT' && ['checkbox', 'radio'].includes((el.type || '').toLowerCase())) { send(el.checked ? 'check' : 'uncheck', el); return; }
    send('click', el);
  }, true);
  window.addEventListener('pagehide', flush, true);
})();`;
