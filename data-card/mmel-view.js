import { entries } from './mmel-data.js';

const get = (id) => document.getElementById(id);
const view = get('mmel-view');
const search = get('mmel-search');
const list = get('mmel-list');
const detail = get('mmel-copy');
const prev = get('mmel-prev');
const next = get('mmel-next');
const landing = get('mmel-landing');
const pageSize = 6;
const aliases = {'22-01':'AP', '22-02':'YD', '23-01':'radio comms', '32-02':'brakes', '34-11':'FMS', '34-15':'GPWS'};
const normalize = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, '');
const index = entries.map(entry => ({
  entry,
  text: normalize([entry.ata, entry.system, entry.title, entry.scope, aliases[entry.ata.split('(')[0]]].join(' '))
}));

let results = entries;
let selected = entries.find(entry => entry.ata === '32-02');
let page = Math.max(0, Math.floor(entries.indexOf(selected) / pageSize));

function node(tag, value, className) {
  const element = document.createElement(tag);
  if (value !== undefined) element.textContent = value;
  if (className) element.className = className;
  return element;
}

function row(entry) {
  const item = node('li');
  const button = node('button');
  button.type = 'button';
  button.dataset.item = entry.key;
  if (entry === selected) button.setAttribute('aria-current', 'true');
  const title = node('span', entry.title);
  if (entry.scope) title.append(node('small', ' · ' + entry.scope));
  button.append(node('span', entry.ata), title);
  item.append(button);
  return item;
}

function renderOption(option) {
  const block = node('div', undefined, 'mmel-option');
  if (option.explicitOr) block.append(node('div', 'OR', 'mmel-or'));
  const criteria = node('dl', undefined, 'mmel-criteria');
  const fields = [
    ['CAT', 'Repair category', option.category],
    ['INST', 'Number installed', option.installed],
    ['REQD', 'Number required', option.required],
    ['PROC', 'Procedure reference', option.procedures]
  ];
  for (const [label, description, value] of fields) {
    const pair = node('div');
    const term = node('dt', label);
    term.setAttribute('aria-label', description);
    pair.append(term, node('dd', value && value !== '-' ? value : '—'));
    criteria.append(pair);
  }
  const remarks = node('div', undefined, 'mmel-remarks');
  for (const text of option.remarks) remarks.append(node('p', text));
  if (!option.remarks.length && !option.procedures) remarks.append(node('p', 'NO REMARKS IN SOURCE'));
  block.append(criteria, remarks);
  return block;
}

function renderDetail() {
  detail.replaceChildren();
  landing.hidden = selected?.ata !== '32-02';
  if (!selected) {
    detail.append(indexNotice());
    return;
  }
  const {ata, system, title, page: sourcePage, pdfPage, optional, scope, options} = selected;
  detail.append(node('p', `ATA ${ata} / ${system}`, 'mmel-muted'), node('h2', title));
  if (scope) detail.append(node('p', scope));
  if (optional) detail.append(node('p', '*** IF INSTALLED', 'mmel-muted'));
  for (const option of options) detail.append(renderOption(option));
  if (!options.length) {
    const subitems = node('ul', undefined, 'mmel-subitems');
    for (const entry of entries.filter(entry => entry.ata.startsWith(ata + '('))) subitems.append(row(entry));
    detail.append(subitems);
  }
  const source = node('a', `FAA BE-2000 · REV 0b · 02 APR 1998 · P. ${sourcePage}`);
  source.href = new URL(`./assets/be-2000-mmel-rev-0b.pdf#page=${pdfPage}`, import.meta.url);
  source.target = '_blank';
  source.rel = 'noopener';
  const citation = node('p', undefined, 'mmel-source');
  citation.append(source);
  detail.append(citation);
}

function indexNotice(tag = 'p') {
  const notice = node(tag, entries.length ? 'NO MATCHING ITEMS' : 'MMEL INDEX UNAVAILABLE');
  notice.dataset.alertCode = notice.textContent;
  return notice;
}

function renderList() {
  const start = page * pageSize;
  list.replaceChildren(...results.slice(start, start + pageSize).map(row));
  if (!results.length) list.append(indexNotice('li'));
  get('mmel-count').value = results.length
    ? `${start + 1}–${Math.min(start + pageSize, results.length)} / ${results.length}`
    : '0 ITEMS';
  prev.disabled = page === 0;
  next.disabled = start + pageSize >= results.length;
}

search.addEventListener('input', () => {
  const terms = search.value.trim().split(/\s+/).map(normalize).filter(Boolean);
  results = index.filter(({text}) => terms.every(term => text.includes(term))).map(({entry}) => entry);
  page = 0;
  selected = results[0];
  renderList();
  renderDetail();
});

function selectItem(event) {
  const button = event.target.closest('button[data-item]');
  if (!button) return;
  selected = entries.find(entry => entry.key === button.dataset.item);
  if (!selected) {
    detail.replaceChildren(node('p', 'MMEL ITEM UNAVAILABLE'));
    detail.firstElementChild.dataset.alertCode = 'MMEL ITEM UNAVAILABLE';
    landing.hidden = true;
    return;
  }
  for (const row of list.querySelectorAll('button')) {
    if (row.dataset.item === selected.key) row.setAttribute('aria-current', 'true');
    else row.removeAttribute('aria-current');
  }
  renderDetail();
  view.setAttribute('data-detail', '');
  const back = get('mmel-back');
  if (back.getClientRects().length) back.focus();
  else if (event.currentTarget === detail) detail.querySelector('a').focus();
}
list.addEventListener('click', selectItem);
detail.addEventListener('click', selectItem);

function changePage(step) {
  page += step;
  renderList();
  if (document.activeElement === document.body) (step > 0 ? prev : next).focus();
}
prev.addEventListener('click', () => changePage(-1));
next.addEventListener('click', () => changePage(1));
get('mmel-back').addEventListener('click', () => {
  view.removeAttribute('data-detail');
  (list.querySelector('[aria-current="true"]') || search).focus();
});
landing.addEventListener('click', () => {
  const tab = document.querySelector('[data-phase="landing"]');
  tab.click();
  tab.focus();
});
renderList();
renderDetail();
