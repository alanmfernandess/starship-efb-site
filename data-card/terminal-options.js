export const numberedOptions = values => values.map((value, index) => ({ code: String(index + 1), label: value, value }));

export function createTerminalOptions(panel) {
  const find = name => panel.querySelector('[data-option-' + name + ']');
  const query = find('query');
  const lines = find('lines');
  const prev = find('prev');
  const next = find('next');
  let options, matches, page, apply, returnTo, content, searchable;
  const size = 8;

  function render() {
    const start = page * size;
    const shown = matches.slice(start, start + size);
    lines.replaceChildren(...shown.map(option => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      const code = document.createElement('span');
      const label = document.createElement('span');
      button.type = 'button';
      button.dataset.code = option.code;
      code.textContent = option.code;
      label.textContent = option.label;
      button.append(code, label);
      item.append(button);
      return item;
    }));
    find('page').textContent = shown.length ? `${start + 1}–${start + shown.length} / ${matches.length}` : 'NO MATCHES';
    prev.disabled = page === 0;
    next.disabled = start + shown.length >= matches.length;
  }

  function close(option) {
    if (option) apply(option.value);
    panel.hidden = true;
    if (content) content.hidden = false;
    returnTo.focus();
  }

  function execute(raw) {
    const command = raw.trim().toUpperCase();
    if (!command) return;
    const option = matches.find(item => item.code === command ||
      (/^\d+$/.test(command) && Number(command) === Number(item.code)));
    if (option) return close(option);
    if (searchable && (command === 'ALL' || command.startsWith('FIND '))) {
      const needle = command === 'ALL' ? '' : command.slice(5).trim();
      matches = options.filter(item => item.label.toUpperCase().includes(needle));
      page = 0;
      query.value = '';
      find('status').textContent = needle ? `FIND ${needle} · ${matches.length} MATCHES` : 'FIND <TEXT> · ALL';
      render();
    } else find('status').textContent = 'INVALID OPTION';
  }

  function step(direction) {
    const target = page + direction;
    if (target >= 0 && target * size < matches.length) {
      page = target;
      render();
    }
    query.focus();
  }

  find('enter').addEventListener('click', () => execute(query.value));
  find('back').addEventListener('click', () => close());
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  lines.addEventListener('click', event => {
    const row = event.target.closest('[data-code]');
    if (row) execute(row.dataset.code);
  });
  panel.addEventListener('keydown', event => {
    const actions = { F3: () => close(), Escape: () => close(), F7: () => step(-1), F8: () => step(1),
      Enter: event.target === query ? () => execute(query.value) : null };
    if (!Object.hasOwn(actions, event.key) || !actions[event.key]) return;
    event.preventDefault(); event.stopPropagation(); actions[event.key]();
  });

  return function open(settings) {
    ({options, apply, returnTo, content, searchable} = settings);
    matches = options;
    page = 0;
    find('title').textContent = settings.title;
    find('status').textContent = searchable ? 'FIND <TEXT> · ALL' : '';
    query.value = '';
    if (content) content.hidden = true;
    panel.hidden = false;
    render();
    query.focus();
  };
}

export function bindTerminalSelects(open) {
  for (const select of document.querySelectorAll('select')) {
    const button = document.createElement('button');
    const title = select.getAttribute('aria-label') || select.closest('label')?.querySelector('.label')?.textContent || 'SELECT OPTION';
    button.type = 'button';
    button.className = 'terminal-select';
    button.setAttribute('aria-label', title);
    button.setAttribute('aria-haspopup', 'dialog');
    select.after(button);
    select.hidden = true;
    function sync() { button.textContent = select.selectedOptions[0]?.textContent ?? 'SELECT OPTION'; }
    button.addEventListener('click', () => open({ title: title.toUpperCase(), returnTo: button,
      options: [...select.options].filter(option => !option.disabled).map((option,index) =>
        ({ code:String(index+1), label:option.textContent, value:option.value })),
      apply: value => { select.value=value; select.dispatchEvent(new Event('change',{bubbles:true})); },
    }));
    select.addEventListener('change', sync);
    select.addEventListener('terminal-option-sync', sync);
    new MutationObserver(sync).observe(select, { childList:true, subtree:true });
    const observer = new MutationObserver(() => { button.disabled = select.disabled; });
    observer.observe(select,{ attributes:true,attributeFilter:['disabled'] });
    button.disabled = select.disabled;
    sync();
  }
}
