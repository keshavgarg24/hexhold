import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/figtree';
import { type Doc, type Hit, buildIndex, fold } from './search';

const topics = [...document.querySelectorAll<HTMLElement>('.topic')];
const docs: Doc[] = topics.map((el) => ({
  id: el.id,
  title: el.querySelector('h3')?.textContent ?? '',
  chapter: el.dataset.chapter ?? '',
  also: el.dataset.also ?? '',
  // Table cells and list items are joined with spaces, so their words are not run together.
  text: [...el.querySelectorAll('p, li, td, th, aside strong')].map((n) => n.textContent ?? '').join(' '),
}));
const search = buildIndex(docs);

const input = document.querySelector<HTMLInputElement>('#search')!;
const panel = document.querySelector<HTMLElement>('#results')!;
const count = document.querySelector<HTMLElement>('#count')!;
let hits: Hit[] = [];
let active = 0;

const escapeText = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const pattern = (words: string[]) =>
  words.length
    ? new RegExp(
        `(${words
          .sort((a, b) => b.length - a.length)
          .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('|')})`,
        'gi',
      )
    : null;
const marked = (text: string, words: string[]) => {
  const find = pattern([...words]);
  return find
    ? text
        .split(find)
        .map((part, i) => (i % 2 ? `<mark>${escapeText(part)}</mark>` : escapeText(part)))
        .join('')
    : escapeText(text);
};

function snippet({ doc, words }: Hit) {
  const text = doc.text.replace(/\s+/g, ' ');
  const folded = fold(text);
  const at =
    words
      .map((w) => folded.indexOf(w))
      .filter((i) => i >= 0)
      .sort((a, b) => a - b)[0] ?? 0;
  const from = Math.max(0, at - 50);
  return `${from ? '…' : ''}${marked(text.slice(from, from + 150), words)}…`;
}

function render() {
  const query = input.value.trim();
  hits = search(query);
  active = 0;
  panel.hidden = !query;
  input.setAttribute('aria-expanded', String(!!query));
  panel.innerHTML = hits.length
    ? `<ul role="listbox">${hits
        .map(
          (h, i) =>
            `<li><a role="option" id="hit-${i}" href="#${h.doc.id}" aria-selected="${i === 0}"><small>${escapeText(h.doc.chapter)}</small><strong>${marked(h.doc.title, h.words)}</strong><span>${snippet(h)}</span></a></li>`,
        )
        .join('')}</ul>`
    : `<p>Nothing matches “${escapeText(query)}”. Try a shorter word, such as “room”, “check” or “supply”.</p>`;
  count.textContent = query ? `${hits.length} results` : '';
  const url = new URL(location.href);
  if (query) url.searchParams.set('q', query);
  else url.searchParams.delete('q');
  history.replaceState(null, '', url);
}

function clearMarks() {
  for (const mark of document.querySelectorAll('main mark'))
    mark.replaceWith(document.createTextNode(mark.textContent ?? ''));
  document.querySelector('main')!.normalize();
}

/** Marks the searched words inside the topic that was opened. */
function highlight(target: HTMLElement, words: string[]) {
  clearMarks();
  const find = pattern([...words]);
  if (!find) return;
  const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    const parts = (node.textContent ?? '').split(find);
    if (parts.length < 2) continue;
    node.replaceWith(
      ...parts.map((part, i) => {
        if (!(i % 2)) return document.createTextNode(part);
        const mark = document.createElement('mark');
        mark.textContent = part;
        return mark;
      }),
    );
  }
}

function open(index: number) {
  const hit = hits[index];
  const target = hit && document.getElementById(hit.doc.id);
  if (!hit || !target) return;
  panel.hidden = true;
  input.setAttribute('aria-expanded', 'false');
  input.blur();
  highlight(target, hit.words);
  history.pushState(null, '', `${location.search}#${hit.doc.id}`);
  target.scrollIntoView({ block: 'start' });
  target.classList.add('found');
  setTimeout(() => target.classList.remove('found'), 2000);
}

input.addEventListener('input', render);
input.addEventListener('focus', () => input.value.trim() && render());
input.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (!hits.length) return;
    active = (active + (event.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
    panel
      .querySelectorAll('[role=option]')
      .forEach((el, i) => el.setAttribute('aria-selected', String(i === active)));
    panel.querySelector(`#hit-${active}`)?.scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', `hit-${active}`);
  } else if (event.key === 'Enter') {
    event.preventDefault();
    open(active);
  } else if (event.key === 'Escape') {
    input.value = '';
    clearMarks();
    render();
  }
});
panel.addEventListener('click', (event) => {
  const link = (event.target as HTMLElement).closest('a');
  if (!link) return;
  event.preventDefault();
  open(Number(link.id.slice(4)));
});
document.addEventListener('click', (event) => {
  if (!(event.target as HTMLElement).closest('.search')) panel.hidden = true;
});
document.addEventListener('keydown', (event) => {
  if (event.key === '/' && document.activeElement !== input) {
    event.preventDefault();
    input.focus();
  }
});

// Contents: a drawer on small screens, and the section being read is marked.
const menu = document.querySelector<HTMLButtonElement>('#menu')!;
const toc = document.querySelector<HTMLElement>('#toc')!;
const showMenu = (on: boolean) => {
  toc.classList.toggle('open', on);
  menu.setAttribute('aria-expanded', String(on));
};
menu.addEventListener('click', () => showMenu(!toc.classList.contains('open')));
toc.addEventListener('click', (event) => (event.target as HTMLElement).closest('a') && showMenu(false));

const links = new Map([...toc.querySelectorAll('a')].map((a) => [a.getAttribute('href')!.slice(1), a]));
const visible = new Set<string>();
const observer = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) visible.add(entry.target.id);
      else visible.delete(entry.target.id);
    }
    const current = topics.find((t) => visible.has(t.id))?.id;
    for (const [id, link] of links) {
      const here = id === current;
      link.toggleAttribute('data-current', here);
      if (here && matchMedia('(min-width: 901px)').matches) link.scrollIntoView({ block: 'nearest' });
    }
  },
  { rootMargin: '-80px 0px -60% 0px' },
);
for (const topic of topics) observer.observe(topic);

const asked = new URL(location.href).searchParams.get('q');
if (asked) {
  input.value = asked.slice(0, 80);
  render();
}
// The page is filled by now, so a link to a section can be followed.
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
