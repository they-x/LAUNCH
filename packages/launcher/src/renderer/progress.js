/* Progress reported by the pack's server, drawn like the game's own quest book: see docs/INTEGRATIONS.md. */
let integrations = { integrations: [], offline: false, address: '' };
/** What is on screen: an integration and one of its groups, or its overview. */
const book = { key: null, group: null, step: null, version: '', view: { x: 0, y: 0, scale: 1 } };
const UNIT = 58;

const COLOURS = { 0: '#7f8794', 1: '#7d8cff', 2: '#3fc95a', 3: '#35c9c9', 4: '#ff6a5f', 5: '#d56be0', 6: '#ffb02e', 7: '#c3c7cf', 8: '#8d94a1', 9: '#8b8dff', a: '#6bf07c', b: '#66e6f5', c: '#ff7d78', d: '#ff8cf5', e: '#ffe873', f: '#ffffff' };
const CODES = /§(#[0-9a-fA-F]{6}|[0-9a-fk-orA-FK-OR])/g;
const raw = value => typeof value === 'string' ? value : value[language] ?? value.en ?? Object.values(value)[0];
const say = value => raw(value).replace(CODES, '');
function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
/** Text with its Minecraft colours. */
function rich(tag, className, value) {
  const node = make(tag, className);
  let style = {}, at = 0;
  const text = raw(value);
  const add = end => {
    if (end <= at) return;
    const part = make('span', '', text.slice(at, end));
    Object.assign(part.style, style);
    node.append(part);
  };
  for (const match of text.matchAll(CODES)) {
    add(match.index);
    at = match.index + match[0].length;
    const code = match[1].toLowerCase();
    if (code[0] === '#') style = { color: code };
    else if (COLOURS[code]) style = { color: COLOURS[code] };
    else if (code === 'l') style = { ...style, fontWeight: '700' };
    else if (code === 'o') style = { ...style, fontStyle: 'italic' };
    else if (code === 'n') style = { ...style, textDecoration: 'underline' };
    else if (code === 'm') style = { ...style, textDecoration: 'line-through' };
    else if (code === 'r') style = {};
  }
  add(text.length);
  return node;
}
function drawn(tag, attributes) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}
const around = (sides, turn, radius = 46) => Array.from({ length: sides }, (_, i) => {
  const angle = (i + turn) / sides * 2 * Math.PI - Math.PI / 2;
  return `${(50 + radius * Math.cos(angle)).toFixed(1)} ${(50 + radius * Math.sin(angle)).toFixed(1)}`;
}).join('L');
const cog = Array.from({ length: 32 }, (_, i) => {
  const angle = (i - 1.5) / 32 * 2 * Math.PI - Math.PI / 2, radius = i % 4 < 2 ? 47 : 38;
  const lean = i % 4 === 0 ? .03 : i % 4 === 1 ? -.03 : 0;
  return `${(50 + radius * Math.cos(angle + lean)).toFixed(1)} ${(50 + radius * Math.sin(angle + lean)).toFixed(1)}`;
}).join('L');
const SHAPES = {
  circle: 'M50 4A46 46 0 1 1 49.9 4Z', square: 'M6 6H94V94H6Z', rsquare: 'M22 6H78Q94 6 94 22V78Q94 94 78 94H22Q6 94 6 78V22Q6 6 22 6Z',
  diamond: 'M50 1L99 50L50 99L1 50Z', hexagon: `M${around(6, .5, 48)}Z`, pentagon: `M${around(5, 0, 48)}Z`, octagon: `M${around(8, .5, 48)}Z`, gear: `M${cog}Z`,
  heart: 'M50 92L12 52Q-2 32 14 16Q34 2 50 22Q66 2 86 16Q102 32 88 52Z'
};
function outline(shape) {
  const picture = drawn('svg', { viewBox: '0 0 100 100', class: 'shape', 'aria-hidden': 'true' });
  if (SHAPES[shape]) picture.append(drawn('path', { d: SHAPES[shape], class: 'shape-back' }), drawn('path', { d: SHAPES[shape], class: 'shape-tint' }));
  return picture;
}
function icon({ catalog, key }, index, size) {
  const node = make('span', 'quest-icon');
  node.style.width = node.style.height = `${size}px`;
  if (index === undefined || !catalog.icons || !/^https:/.test(integrations.address)) return node;
  const { part, columns } = catalog.icons;
  node.style.backgroundImage = `url(${JSON.stringify(`${integrations.address}/${key}/parts/${part}`)})`;
  node.style.backgroundSize = `${columns * size}px auto`;
  node.style.backgroundPosition = `${-(index % columns) * size}px ${-Math.floor(index / columns) * size}px`;
  return node;
}
function bar(done, total) {
  const node = document.createElement('progress');
  node.max = total || 1; node.value = Math.min(done, total);
  return node;
}
/** The nickname chosen here, or the last player seen with this launcher. */
const playerOf = players => players.find(player => player.name.toLowerCase() === el('username').value.trim().toLowerCase()) ?? players[0];
const countOf = (player, group) => Math.min(group.total, player?.done[group.id] ?? 0);
function totals({ catalog, players }) {
  const player = playerOf(players);
  return { player, total: catalog.groups.reduce((sum, group) => sum + group.total, 0), done: catalog.groups.reduce((sum, group) => sum + countOf(player, group), 0) };
}
function ago(date) {
  const minutes = Math.round((new Date(date) - Date.now()) / 60000);
  const [value, unit] = Math.abs(minutes) < 60 ? [minutes, 'minute'] : Math.abs(minutes) < 1440 ? [Math.round(minutes / 60), 'hour'] : [Math.round(minutes / 1440), 'day'];
  return new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(value, unit);
}

/* Overview */
function stepList(integration, title, list) {
  const card = make('section', 'steps-card');
  const rows = make('ul');
  rows.append(...list.map(step => {
    const group = integration.catalog.groups.find(one => one.id === step.group);
    const row = make('button', 'step-row');
    row.type = 'button'; row.disabled = !group?.page;
    const words = make('span');
    words.append(rich('strong', '', step.title), make('small', '', [group && say(group.title), step.at && ago(step.at)].filter(Boolean).join(' · ')));
    row.append(icon(integration, step.icon ?? group?.icon, 28), words);
    row.onclick = () => openGroup(integration.key, step.group, step.id);
    const item = make('li');
    item.append(row);
    return item;
  }));
  card.append(make('h2', '', title), rows);
  return card;
}
function overview(integration) {
  const { catalog } = integration;
  const { player, total, done } = totals(integration);
  const page = make('article', 'integration');
  const heading = make('header', 'page-heading');
  heading.append(rich('h1', '', catalog.title), make('p', '', player
    ? `${player.name} · ${t('progressCount', { done, total })} · ${t('progressAt', { when: ago(player.updatedAt) })}` : t('progressFirst')), bar(done, total));
  page.append(heading);
  const lists = make('div', 'steps');
  if (player?.next.length) lists.append(stepList(integration, t('progressNext'), player.next));
  if (player?.recent.length) lists.append(stepList(integration, t('progressRecent'), player.recent));
  if (lists.children.length) page.append(lists);
  for (const [name, list] of sections(catalog)) {
    const grid = make('ul', 'chapters');
    grid.append(...list.map(group => {
      const count = countOf(player, group);
      const card = make('li', count && count === group.total ? 'chapter complete' : 'chapter');
      const open = make('button', '');
      open.type = 'button'; open.disabled = !group.page;
      open.append(icon(integration, group.icon, 28), rich('strong', '', group.title), make('small', '', `${count}/${group.total}`), bar(count, group.total));
      open.onclick = () => openGroup(integration.key, group.id);
      card.append(open);
      return card;
    }));
    page.append(make('h2', 'section-title', name), grid);
  }
  return page;
}
function sections(catalog) {
  const all = new Map();
  for (const group of catalog.groups) {
    const name = group.section ? say(group.section) : t('progressUntitled');
    if (!all.has(name)) all.set(name, []);
    all.get(name).push(group);
  }
  return all;
}

/* Chapter list */
function chapterList(list) {
  const nav = make('div', 'quest-chapters');
  for (const integration of list) {
    const { player } = totals(integration);
    const home = make('button', book.key === integration.key && !book.group ? 'selected' : '');
    home.type = 'button';
    home.append(make('span', 'chapter-name', say(integration.catalog.title)));
    home.onclick = () => openGroup(integration.key, null);
    nav.append(home);
    if (!integration.catalog.groups.some(group => group.page)) continue;
    for (const [name, groups] of sections(integration.catalog)) {
      nav.append(make('h3', '', name));
      for (const group of groups.filter(one => one.page)) {
        const count = countOf(player, group), selected = book.key === integration.key && book.group === group.id;
        const row = make('button', [selected && 'selected', count === group.total && group.total && 'complete'].filter(Boolean).join(' '));
        row.type = 'button'; row.dataset.group = group.id; row.title = say(group.title);
        if (selected) row.setAttribute('aria-current', 'true');
        row.append(icon(integration, group.icon, 20), rich('span', 'chapter-name', group.title), make('small', '', `${group.total ? Math.floor(count / group.total * 100) : 0}%`));
        row.onclick = () => openGroup(integration.key, group.id);
        nav.append(row);
      }
    }
  }
  return nav;
}

/* Map of one chapter */
function place(world) {
  const { x, y, scale } = book.view;
  world.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  world.parentElement.style.backgroundPosition = `${x}px ${y}px`;
  world.parentElement.style.backgroundSize = `${UNIT * scale}px ${UNIT * scale}px`;
}
function zoom(map, factor, at = { x: map.clientWidth / 2, y: map.clientHeight / 2 }) {
  const { view } = book;
  const scale = Math.max(.3, Math.min(2.2, view.scale * factor));
  view.x = at.x - (at.x - view.x) * scale / view.scale; view.y = at.y - (at.y - view.y) * scale / view.scale; view.scale = scale;
  place(map.firstChild);
}
/** The whole chapter if it stays readable, otherwise what matters now. */
function frame(map, page, focus) {
  const { view } = book;
  const xs = page.steps.map(step => step.x), ys = page.steps.map(step => step.y);
  const box = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  const fit = Math.min(map.clientWidth / ((box.right - box.left + 2.4) * UNIT), map.clientHeight / ((box.bottom - box.top + 2.4) * UNIT));
  view.scale = Math.max(.6, Math.min(1.3, fit));
  const centre = fit >= .6 || !focus ? { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 } : focus;
  view.x = map.clientWidth / 2 - centre.x * UNIT * view.scale; view.y = map.clientHeight / 2 - centre.y * UNIT * view.scale;
}
function chapterMap(integration, page, player) {
  const map = make('div', 'quest-map'), world = make('div', 'quest-world');
  const state = new Map();
  for (const name of ['locked', 'open', 'started', 'done']) for (const id of player?.steps[name] ?? []) state.set(id, name);
  const stateOf = id => state.get(id) ?? 'locked';
  const byId = new Map(page.steps.map(step => [step.id, step]));
  const lines = drawn('svg', { class: 'quest-lines', 'aria-hidden': 'true' });
  for (const step of page.steps) for (const need of step.unlinked ? [] : step.needs) {
    const from = byId.get(need);
    if (!from) continue;
    const line = drawn('line', { x1: from.x * UNIT, y1: from.y * UNIT, x2: step.x * UNIT, y2: step.y * UNIT, class: stateOf(need) === 'done' ? 'line-done' : stateOf(step.id) === 'locked' ? 'line-locked' : 'line-open' });
    line.dataset.from = need; line.dataset.to = step.id;
    lines.append(line);
  }
  world.append(lines);
  for (const step of page.steps) {
    const size = Math.max(22, step.size * UNIT * .8), is = stateOf(step.id);
    const node = make('button', `quest ${is}`);
    node.type = 'button'; node.dataset.step = step.id;
    node.setAttribute('aria-label', `${say(step.title)}, ${t('quest_' + is)}`);
    Object.assign(node.style, { width: `${size}px`, height: `${size}px`, left: `${step.x * UNIT - size / 2}px`, top: `${step.y * UNIT - size / 2}px` });
    node.append(outline(step.shape), icon(integration, step.icon, Math.round(size * .66)));
    if (is === 'done') node.append(make('span', 'quest-mark', '✓'));
    const light = on => { for (const line of lines.children) line.classList.toggle('lit', on && (line.dataset.from === step.id || line.dataset.to === step.id)); };
    node.onpointerenter = node.onfocus = () => { light(true); hint(map, node, step, is); };
    node.onpointerleave = node.onblur = () => { light(false); map.querySelector('.quest-hint')?.remove(); };
    node.onclick = () => { map.querySelector('.quest-hint')?.remove(); openStep(integration, page, step.id); };
    world.append(node);
  }
  map.append(world);

  let drag = null;
  map.onpointerdown = event => { if (event.button <= 1 && !event.target.closest('.quest-tools, .quest-sheet')) drag = { x: event.clientX - book.view.x, y: event.clientY - book.view.y, moved: false, from: [event.clientX, event.clientY] }; };
  map.onpointermove = event => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.from[0], event.clientY - drag.from[1]) < 5) return;
    if (!drag.moved) { drag.moved = true; map.setPointerCapture(event.pointerId); map.classList.add('dragging'); }
    book.view.x = event.clientX - drag.x; book.view.y = event.clientY - drag.y;
    place(world);
  };
  map.onpointerup = map.onpointercancel = () => { drag = null; map.classList.remove('dragging'); };
  map.addEventListener('wheel', event => {
    if (event.target.closest('.quest-sheet')) return;
    event.preventDefault();
    const box = map.getBoundingClientRect();
    zoom(map, Math.exp(-event.deltaY * .0015), { x: event.clientX - box.left, y: event.clientY - box.top });
  }, { passive: false });
  // A quest reached with the keyboard or a gamepad comes into view by moving the map, not the page.
  map.addEventListener('focusin', event => {
    const step = byId.get(event.target.dataset?.step);
    map.scrollTop = map.scrollLeft = 0;
    if (!step || !event.target.matches(':focus-visible')) return;
    book.view.x = map.clientWidth / 2 - step.x * UNIT * book.view.scale; book.view.y = map.clientHeight / 2 - step.y * UNIT * book.view.scale;
    place(world);
  });
  const tools = make('div', 'quest-tools');
  for (const [sign, label, act] of [['+', 'questZoomIn', () => zoom(map, 1.25)], ['−', 'questZoomOut', () => zoom(map, .8)], ['⤢', 'questFit', () => { frame(map, page); place(world); }]]) {
    const button = make('button', '', sign);
    button.type = 'button'; button.title = t(label); button.setAttribute('aria-label', t(label)); button.onclick = act;
    tools.append(button);
  }
  map.append(tools);
  return map;
}
function hint(map, node, step, is) {
  map.querySelector('.quest-hint')?.remove();
  if (book.step === step.id) return;
  const box = make('div', 'quest-hint');
  box.append(rich('strong', '', step.title));
  if (step.subtitle) box.append(rich('span', 'soft', step.subtitle));
  box.append(make('small', is, t('quest_' + is)));
  map.append(box);
  const at = node.getBoundingClientRect(), area = map.getBoundingClientRect();
  box.style.left = `${Math.max(8, Math.min(area.width - box.offsetWidth - 8, at.left - area.left + at.width / 2 - box.offsetWidth / 2))}px`;
  const above = at.top - area.top - box.offsetHeight - 8;
  box.style.top = `${above > 8 ? above : at.bottom - area.top + 8}px`;
}
function openStep(integration, page, id) {
  const map = document.querySelector('.quest-map');
  map.querySelector('.quest-sheet')?.remove();
  for (const node of map.querySelectorAll('.quest')) node.classList.toggle('chosen', node.dataset.step === id);
  book.step = id;
  const step = page.steps.find(one => one.id === id);
  if (!step) return;
  const is = [...map.querySelectorAll('.quest')].find(node => node.dataset.step === id).classList[1];
  const sheet = make('aside', 'quest-sheet'), head = make('header'), words = make('div'), shut = make('button', 'sheet-close', '×');
  sheet.setAttribute('aria-label', say(step.title));
  shut.type = 'button'; shut.setAttribute('aria-label', t('close'));
  shut.onclick = () => { sheet.remove(); book.step = null; const node = [...map.querySelectorAll('.quest')].find(one => one.dataset.step === id); node?.classList.remove('chosen'); node?.focus({ preventScroll: true }); };
  words.append(rich('h2', '', step.title), make('small', is, t('quest_' + is)));
  head.append(icon(integration, step.icon, 40), words, shut);
  sheet.append(head);
  if (step.subtitle) sheet.append(rich('p', 'quest-subtitle', step.subtitle));
  if (step.tasks.length) {
    const tasks = make('ul', 'quest-tasks');
    tasks.append(...step.tasks.map(task => { const row = make('li'); row.append(icon(integration, task.icon, 24), rich('span', '', task.title)); return row; }));
    sheet.append(make('h3', '', t('questTasks')), tasks);
  }
  if (step.picture && integration.catalog.pictures?.includes(step.picture) && /^https:/.test(integrations.address)) {
    const picture = make('img', 'quest-picture');
    picture.src = `${integrations.address}/${integration.key}/parts/${step.picture}`; picture.alt = '';
    picture.onerror = () => picture.remove();
    sheet.append(picture);
  }
  if (step.text.length) {
    const text = make('div', 'quest-text');
    text.append(...step.text.map(line => rich('p', '', line)));
    sheet.append(text);
  }
  map.append(sheet);
}

/* Page */
function openGroup(key, group, step = null) {
  Object.assign(book, { key, group, step, version: '' });
  tab('progress');
  void renderBook();
}
let drawing = 0;
async function renderBook() {
  const list = integrations.integrations;
  if (!list.length) return;
  const integration = list.find(one => one.key === book.key) ?? list[0];
  const group = integration.catalog.groups.find(one => one.id === book.group && one.page);
  const player = playerOf(integration.players);
  // The same content stays in place: neither the zoom nor the open quest is lost.
  const version = JSON.stringify([language, integration.key, group?.id, integration.catalog, player]);
  if (version === book.version) return;
  const mine = ++drawing, moved = book.version && book.shown === `${integration.key}/${group?.id}`;
  book.key = integration.key;
  let content, settle;
  if (group) {
    let page = null;
    try { page = await api.getIntegrationPage(integration.key, group.page); } catch (error) { log(error.message); }
    if (mine !== drawing) return;
    if (page?.steps.length) {
      content = chapterMap(integration, page, player);
      settle = map => {
        const wanted = page.steps.find(step => step.id === book.step);
        const open = page.steps.find(step => player?.steps.open.includes(step.id) || player?.steps.started.includes(step.id));
        if (!moved) frame(map, page, wanted ?? open ?? page.steps[0]);
        place(map.firstChild);
        if (wanted) openStep(integration, page, wanted.id);
      };
    } else content = make('p', 'quest-empty', t(page ? 'questUnknown' : 'questOffline'));
  } else content = overview(integration);
  const scroll = document.querySelector('.quest-chapters')?.scrollTop ?? 0;
  const maps = list.some(one => one.catalog.groups.some(each => each.page));
  el('progress-list').className = maps ? 'quest-book' : '';
  el('progress-list').replaceChildren(...maps || list.length > 1 ? [chapterList(list), content] : [content]);
  const chapters = document.querySelector('.quest-chapters');
  if (chapters) { chapters.scrollTop = scroll; if (!moved) chapters.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }
  settle?.(content);
  book.version = version; book.shown = `${integration.key}/${group?.id}`;
}
function renderProgressPage() {
  const list = integrations.integrations;
  el('progress-tab').hidden = !list.length;
  if (!list.length && document.body.dataset.tab === 'progress') tab('home');
  el('progress-offline').hidden = !integrations.offline;
  if (document.body.dataset.tab === 'progress') void renderBook();
  const first = list.find(integration => integration.players.length);
  el('home-progress').hidden = !first;
  if (!first) return;
  const { player, total, done } = totals(first);
  el('home-progress-title').textContent = `${say(first.catalog.title)} · ${t('progressCount', { done, total })}`;
  el('home-progress-detail').textContent = player.next.length ? `${t('progressNext')} : ${say(player.next[0].title)}` : '';
  el('home-progress-bar').max = total || 1; el('home-progress-bar').value = done;
}
let readingProgress = false;
async function refreshProgress() {
  if (!config || readingProgress) return;
  readingProgress = true;
  try { integrations = await api.getIntegrations(); renderProgressPage(); }
  catch (error) { log(error.message); }
  finally { readingProgress = false; }
}
setInterval(() => { if (!document.hidden) void refreshProgress(); }, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshProgress(); });
