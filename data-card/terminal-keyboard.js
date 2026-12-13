import { bindFieldEntries, finalizeEntry, normalizeEntry } from './field-entry.js';

const layouts = {
  digits: ['123', '456', '789', '0'],
  decimal: ['123', '456', '789', '−0.'],
  wind: ['123', '456', '789', ['0', 'VRB']],
  time: ['123', '456', '789', '0'],
  duration: ['123', '456', '789', ['0', ':']],
  'history-date': ['123', '456', '789', '0'],
  'maintenance-hours': ['123', '456', '789', '0'],
  runway: ['123', '456', '789', '0LCR'],
  text: ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', ['SHIFT', 'SPACE', 'SYM']],
  symbols: ['@._-:/+?&=', '!#%(),;[]', 'áàâãéêíóôõúç', ['SHIFT', 'SPACE', 'ABC']],
};
const commandButtons = {
  'sl-main-command': 'sl-main-enter',
  'sl-catalog-query': 'sl-option-enter',
  'global-option-catalog-query': 'global-option-option-enter',
};
const touchDevice = matchMedia('(any-pointer: coarse)');

export function bindTerminalKeyboard(dialog) {
  bindFieldEntries(document);
  const label = dialog.querySelector('strong');
  const status = dialog.querySelector('#terminal-keyboard-status');
  const keys = dialog.querySelector('#terminal-keyboard-keys');
  const preview = dialog.querySelector('#terminal-keyboard-draft');
  const [before, cursor, after] = preview.children;
  let touchStart;
  let suppressTapClick = false;
  let field, draft, caret, mode, uppercase, symbols;

  function draw() {
    const visible = field.type === 'password' ? '•'.repeat(draft.length) : draft;
    before.textContent = visible.slice(0, caret);
    after.textContent = visible.slice(caret);
    const bounds = preview.getBoundingClientRect();
    const cursorBounds = cursor.getBoundingClientRect();
    if (cursorBounds.bottom > bounds.bottom) preview.scrollTop += cursorBounds.bottom - bounds.bottom;
    else if (cursorBounds.top < bounds.top) preview.scrollTop -= bounds.top - cursorBounds.top;
  }

  function drawKeys() {
    const rows = layouts[symbols ? 'symbols' : mode];
    const active = document.activeElement.dataset.key;
    const buttons = rows.map(row => {
      const group = document.createElement('div');
      for (const key of row) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.key = key;
        button.textContent = uppercase && key.length === 1 ? key.toUpperCase() : key;
        if (key === 'SHIFT') button.setAttribute('aria-pressed', String(uppercase));
        group.append(button);
      }
      return group;
    });
    keys.replaceChildren(...buttons);
    if (active) [...keys.querySelectorAll('button')].find(button =>
      button.dataset.key === active || (active === 'SYM' && button.dataset.key === 'ABC') ||
        (active === 'ABC' && button.dataset.key === 'SYM'))?.focus();
  }

  function open(input) {
    field = input;
    draft = field.value;
    caret = draft.length;
    mode = field.dataset.keyboard;
    uppercase = false;
    symbols = false;
    label.textContent = (field.getAttribute('aria-label') || field.labels?.[0]?.textContent.trim() ||
      field.placeholder || field.id.replaceAll('-', ' ')).toUpperCase();
    status.textContent = '';
    drawKeys();
    draw();
    dialog.showModal();
    preview.focus();
    draw();
  }

  function edit(text, start = caret, end = caret) {
    const room = field.maxLength < 0 ? text.length : Math.max(0, field.maxLength - draft.length + end - start);
    text = text.slice(0, room);
    const proposed = draft.slice(0, start) + text + draft.slice(end);
    const next = normalizeEntry(mode,proposed);
    if (next===null) {
      status.textContent = mode==='time' ? 'USE 00:00–23:59' : 'INVALID ENTRY';
      return;
    }
    draft = next;
    caret = start + text.length + Math.max(0,next.length-proposed.length);
    status.textContent = '';
    draw();
  }

  function close(commit) {
    const final = commit ? finalizeEntry(mode,draft) : draft;
    if (commit && final===null) {
      status.textContent = mode==='time' ? 'ENTER COMPLETE TIME · HH:MM' : 'COMPLETE THE ENTRY';
      return;
    }
    const input = field;
    const value = final;
    // Prevent the dialog from restoring focus to an editable field on touch platforms.
    const wasReadOnly = input.readOnly;
    input.readOnly = true;
    dialog.close();
    input.blur();
    input.readOnly = wasReadOnly;
    field = null;
    if (!commit) return;
    if (input.value !== value) {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    document.getElementById(commandButtons[input.id])?.click();
  }

  function insert(text) {
    if (mode === 'wind' && text === 'VRB') edit(text, 0, draft.length);
    else if (mode === 'wind' && /^VRB$/i.test(draft)) edit(text, 0, draft.length);
    else edit(text);
  }

  // On touch, open from the activation itself without focusing the original editor.
  // inputmode=none also covers programmatic focus and preserves hardware input.
  function inputFor(target) {
    return target.closest('[data-keyboard]') || target.closest('label')?.control;
  }
  document.addEventListener('pointerdown', event => {
    suppressTapClick = false;
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    const input = inputFor(event.target);
    if (!input?.dataset.keyboard || input.disabled || input.readOnly) return;
    event.preventDefault();
    touchStart = { input, id: event.pointerId, x: event.clientX, y: event.clientY };
  }, true);
  document.addEventListener('pointercancel', event => {
    if (touchStart?.id === event.pointerId) touchStart = null;
  }, true);
  document.addEventListener('pointerup', event => {
    if (touchStart?.id !== event.pointerId) return;
    const { input, x, y } = touchStart;
    touchStart = null;
    if (dialog.open || input.disabled || input.readOnly || input !== inputFor(event.target) ||
        Math.hypot(event.clientX - x, event.clientY - y) > 12) return;
    event.preventDefault();
    // Some engines retarget the tap's subsequent click to a newly shown key.
    suppressTapClick = true;
    open(input);
  }, true);
  document.addEventListener('click', event => {
    if (suppressTapClick && event.detail > 0) {
      suppressTapClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (!touchDevice.matches || event.target.closest('button, a')) return;
    const input = inputFor(event.target);
    if (!input?.dataset.keyboard || input.disabled || input.readOnly || dialog.open) return;
    event.preventDefault();
    open(input);
  }, true);

  dialog.addEventListener('cancel', event => { event.preventDefault(); close(false); });
  dialog.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { key, keyAction } = button.dataset;
    if (key === 'SHIFT') { uppercase = !uppercase; drawKeys(); return; }
    if (key === 'SYM' || key === 'ABC') { symbols = !symbols; drawKeys(); return; }
    if (key) { insert(key === 'SPACE' ? ' ' : key === '−' ? '-' : button.textContent); return; }
    switch (keyAction) {
      case 'left': caret = Math.max(0, caret - 1); draw(); break;
      case 'right': caret = Math.min(draft.length, caret + 1); draw(); break;
      case 'erase': if (caret) edit('', caret - 1); break;
      case 'clear': edit('', 0, draft.length); break;
      case 'cancel': close(false); break;
      case 'enter': close(true); break;
      case 'paste': {
        const active = field;
        try {
          const text = await navigator.clipboard.readText();
          if (field !== active || !text) return;
          insert(mode==='text' ? text : text.trim());
        } catch {
          if (field === active) status.textContent = 'PASTE UNAVAILABLE';
        }
        break;
      }
    }
  });
  dialog.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Backspace') { if (caret) edit('', caret - 1); }
    else if (event.key === 'ArrowLeft') { caret = Math.max(0, caret - 1); draw(); }
    else if (event.key === 'ArrowRight') { caret = Math.min(draft.length, caret + 1); draw(); }
    else if (event.key === 'Enter' && event.target === preview) close(true);
    else if ((event.key !== ' ' || event.target === preview) && [...event.key].length === 1) insert(event.key);
    else return;
    event.preventDefault();
  });
  dialog.addEventListener('paste', event => {
    const text = event.clipboardData.getData('text/plain');
    if (text) insert(mode==='text' ? text : text.trim());
    event.preventDefault();
  });
}
