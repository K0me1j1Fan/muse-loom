import {
  TYPES,
  TYPE_KEYS,
  RELATION_PRESETS,
  PROFILE_FIELDS,
  uid,
  nowIso,
  clone,
  emptyData,
  alive,
  scopeOf,
  scopeLabel,
  mentions,
  edgeCount,
  isLoose,
  visibleEntities,
  relationsOf,
  worldState,
  sortedEvents,
  eventTime,
  formatWorldTime,
  exportMarkdownFiles,
  exportAsJson,
  validateImport,
  migrate,
  purgeTrash,
  docMatchesFolder,
  foldersOf,
  trashItems,
  markDeleted,
  restoreDeleted,
  purgeDeleted,
  clearTrash,
  isLoose as isLooseEntity,
  entityEvents,
  entitiesInText,
  shiftWorldTime,
} from './core.js';
import { createGraph, loadPositions, savePositions, loadView, saveView } from './graph.js';
import { vaultSupported, pickVault, writeFiles, readVault } from './vault.js';

const STORAGE_KEY = 'muse-loom/pwa/v1';
let savedPositions = loadPositions(window.localStorage);
let savedView = loadView(window.localStorage);
const APP_VERSION = '0.3.7-pwa';
let installPrompt = null;

const THEME_KEY = 'muse-loom/pwa/theme';
const ONBOARDING_KEY = 'muse-loom/onboarding/v1';
const THEMES = ['system', 'light', 'dark'];
const THEME_LABELS = { system: '跟随系统', light: '浅色', dark: '深色' };

function loadThemePref() {
  try {
    const value = window.localStorage.getItem(THEME_KEY);
    return THEMES.includes(value) ? value : 'system';
  } catch (error) {
    return 'system';
  }
}

function resolvedTheme() {
  if (state.theme === 'light' || state.theme === 'dark') return state.theme;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme() {
  const theme = resolvedTheme();
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#14161a' : '#f6f4ef');
}

function setTheme(pref) {
  state.theme = pref;
  try {
    window.localStorage.setItem(THEME_KEY, pref);
  } catch (error) {
    // session only
  }
  applyTheme();
  render();
}

function cycleTheme() {
  state.theme = THEMES[(THEMES.indexOf(state.theme) + 1) % THEMES.length];
  try {
    window.localStorage.setItem(THEME_KEY, state.theme);
  } catch (error) {
    // preference stays for this session
  }
  applyTheme();
  render();
}

const KIND_LABEL = { doc: '文档', entity: '实体', event: '事件', relation: '关系', folder: '文件夹', snippet: '碎念', timeline: '世界线' };

/* ---------------- storage ---------------- */

function loadData() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return purgeTrash(emptyData());
    return purgeTrash(migrate(JSON.parse(raw)));
  } catch (error) {
    return emptyData();
  }
}

function saveData() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
  } catch (error) {
    toast('保存失败：浏览器存储空间不足');
  }
}

const state = {
  data: loadData(),
  route: 'write',
  detail: null,
  query: '',
  codexFilter: 'all',
  preview: false,
  showScene: false,
  docFolder: 'all',
  addingFolder: false,
  trashFrom: 'write',
  confirmClear: false,
  relView: 'list',
  snap: false,
  graph: null,
  theme: loadThemePref(),
  installReady: false,
  cursor: null,
  updateInfo: null,
  onboarding: (() => { try { return localStorage.getItem(ONBOARDING_KEY) !== '1'; } catch (error) { return true; } })(),
  onboardStep: 0,
  accountOpen: false,
  settingsFrom: 'write',
  contextOpen: false,
  communityServer: (() => { try { return localStorage.getItem('muse-loom/community-server') || ''; } catch (error) { return ''; } })(),
  installHint:
    /Android/i.test(navigator.userAgent) &&
    !/;\s*wv\)/i.test(navigator.userAgent) &&
    !window.matchMedia('(display-mode: standalone)').matches,
};

/* ---------------- tiny DOM helpers ---------------- */

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key === 'value') node.value = value;
    else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2), value);
    } else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, value);
  }
  for (const child of children.flat(4)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

const ICONS = {
  character: ['M12 5.4a3 3 0 1 1 0 6 3 3 0 0 1 0-6', 'M5.6 19.2c.8-3.5 3.2-5.3 6.4-5.3s5.6 1.8 6.4 5.3'],
  place: ['M12 21c4-3.6 6-6.8 6-9.7A6 6 0 0 0 6 11.3c0 2.9 2 6.1 6 9.7z', 'M12 8.6a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2'],
  item: ['M4 8l8-4 8 4v8l-8 4-8-4z', 'M4 8l8 4 8-4', 'M12 12v8'],
  organization: ['M4.5 20h15', 'M6.5 20V9.6L12 5.6l5.5 4V20', 'M10 20v-5h4v5'],
  concept: ['M12 3.5v3.6', 'M12 16.9v3.6', 'M3.5 12h3.6', 'M16.9 12h3.6', 'M6.4 6.4l2.5 2.5', 'M15.1 15.1l2.5 2.5', 'M17.6 6.4l-2.5 2.5', 'M8.9 15.1l-2.5 2.5'],
};

function typeIcon(type, size = 18) {
  const meta = TYPES[type] || TYPES.concept;
  const paths = (ICONS[type] || ICONS.concept)
    .map((d) => '<path d="' + d + '"/>')
    .join('');
  return el('span', {
    class: 'icon',
    style: 'color:' + meta.color + ';background:' + meta.color + '1f',
    html:
      '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
      paths +
      '</svg>',
  });
}

function list(value) {
  return Array.isArray(value) ? value : [value];
}

function field(label, control) {
  return el('label', { class: 'field' }, el('span', {}, label), control);
}

function toast(message) {
  const node = document.getElementById('toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    node.hidden = true;
  }, 2200);
}

function backBar(title, onBack, actions = []) {
  return el(
    'div',
    { class: 'detail-head' },
    el('button', { class: 'btn icon-btn', type: 'button', 'aria-label': '返回', onclick: onBack }, '‹'),
    el('h2', { class: 'grow' }, title),
    ...actions,
  );
}

/* ---------------- markdown ---------------- */

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inlineMarkdown(text) {
  return text
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
}

function renderMarkdown(source) {
  const lines = String(source || '').split('\n');
  const out = [];
  let listOpen = false;
  let codeOpen = false;
  const codeLines = [];
  const closeList = () => {
    if (listOpen) {
      out.push('</ul>');
      listOpen = false;
    }
  };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (/^```/.test(line)) {
      if (codeOpen) {
        out.push('<pre><code>' + escapeHtml(codeLines.join('\n')) + '</code></pre>');
        codeLines.length = 0;
        codeOpen = false;
      } else {
        closeList();
        codeOpen = true;
      }
      continue;
    }
    if (codeOpen) {
      codeLines.push(raw);
      continue;
    }
    if (!line.trim()) {
      closeList();
      continue;
    }
    if (/^---+$/.test(line.trim())) {
      closeList();
      out.push('<hr/>');
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      closeList();
      const level = heading[1].length;
      out.push('<h' + level + '>' + inlineMarkdown(escapeHtml(heading[2])) + '</h' + level + '>');
      continue;
    }
    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      closeList();
      out.push('<blockquote>' + inlineMarkdown(escapeHtml(quote[1])) + '</blockquote>');
      continue;
    }
    const item = /^[-*]\s+(.*)$/.exec(line);
    if (item) {
      if (!listOpen) {
        out.push('<ul>');
        listOpen = true;
      }
      out.push('<li>' + inlineMarkdown(escapeHtml(item[1])) + '</li>');
      continue;
    }
    closeList();
    out.push('<p>' + inlineMarkdown(escapeHtml(line)) + '</p>');
  }
  if (codeOpen) out.push('<pre><code>' + escapeHtml(codeLines.join('\n')) + '</code></pre>');
  closeList();
  return out.join('\n');
}

/* ---------------- mutations ---------------- */

function mutate(recipe) {
  const next = clone(state.data);
  recipe(next);
  state.data = next;
  saveData();
}

function createDoc(folderId) {
  const id = uid('doc');
  mutate((data) => {
    data.docs.push({
      id,
      title: '未命名文档',
      body: '',
      status: 'draft',
      folderId: folderId || null,
      timelineId: 'tl_main',
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
  });
  state.route = 'write';
  state.detail = { kind: 'doc', id };
  render();
}

function createEntity(draft) {
  const id = uid('ent');
  mutate((data) => {
    data.entities.push({
      id,
      type: draft.type || 'character',
      name: draft.name || '未命名',
      aliases: [],
      summary: '',
      profile: {},
      attributes: {},
      scope: { level: 'world' },
      importance: 0.5,
      createdAt: nowIso(),
    });
  });
  state.route = 'codex';
  state.detail = { kind: 'entity', id };
  render();
}

function createEvent(draft) {
  const id = uid('evt');
  mutate((data) => {
    data.events.push({
      id,
      timelineId: 'tl_main',
      title: draft.title || '未命名事件',
      at: { kind: 'point', start: draft.at || 'world:2841-01-01', precision: 'day' },
      participants: [],
      effects: [],
      tags: [],
      createdAt: nowIso(),
    });
  });
  state.route = 'timeline';
  state.detail = { kind: 'event', id };
  render();
}

function eventStart(event) {
  if (!event) return '';
  if (typeof event.at === 'string') return event.at;
  return (event.at && event.at.start) || '';
}

function setEventStart(eventId, value) {
  mutate((data) => {
    const target = data.events.find((item) => item.id === eventId);
    if (!target) return;
    target.at = Object.assign({}, typeof target.at === 'object' ? target.at : {}, { start: value });
  });
  render();
}

function nudgeEvent(eventId, days) {
  mutate((data) => {
    const target = data.events.find((item) => item.id === eventId);
    if (!target) return;
    target.at = Object.assign({}, typeof target.at === 'object' ? target.at : {}, {
      start: shiftWorldTime(eventStart(target), days),
    });
  });
  toast(days > 0 ? '时间 +' + days + ' 天' : '时间 ' + days + ' 天');
  render();
}

function openEntity(id) {
  state.route = 'codex';
  state.detail = { kind: 'entity', id };
  render();
}

function openEvent(id) {
  state.route = 'timeline';
  state.detail = { kind: 'event', id };
  render();
}

function createRelation(from, to, kind) {
  if (!from || !to || from === to) {
    toast('请选择两个不同的实体');
    return;
  }
  mutate((data) => {
    const exists = data.relations.some(
      (rel) => (rel.from === from && rel.to === to) || (rel.from === to && rel.to === from),
    );
    if (exists) return;
    data.relations.push({
      id: uid('rel'),
      from,
      to,
      kind: kind || '认识',
      direction: 'bidirectional',
      strength: 0.5,
      timelineId: null,
      evidence: { quote: '' },
      createdAt: nowIso(),
    });
  });
  toast('已添加关系');
  render();
}

function softDelete(kind, id) {
  state.data = markDeleted(state.data, kind, id);
  saveData();
  state.detail = null;
  toast('已移入回收站（30 天后清理）');
  render();
}

function createFolder(name) {
  const id = uid('fld');
  mutate((data) => {
    data.folders.push({ id, name });
  });
  state.docFolder = id;
  toast('已创建文件夹：' + name);
  render();
}

function restoreTrash(kind, id) {
  state.data = restoreDeleted(state.data, kind, id);
  saveData();
  toast('已恢复');
  render();
}

function purgeTrashItem(kind, id) {
  state.data = purgeDeleted(state.data, kind, id);
  saveData();
  render();
}

function clearAllTrash() {
  state.data = clearTrash(state.data);
  state.confirmClear = false;
  saveData();
  toast('回收站已清空');
  render();
}

function findEntity(id) {
  return alive(state.data.entities).find((entity) => entity.id === id) || null;
}

function findDoc(id) {
  return alive(state.data.docs).find((doc) => doc.id === id) || null;
}

function findEvent(id) {
  return alive(state.data.events).find((event) => event.id === id) || null;
}

/* ---------------- views ---------------- */

function renderTabs() {
  const tabs = document.getElementById('tabs');
  const items = [
    ['write', '写作', '<path d="M4 20h4l10-10a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M13 6l3 3"/>'],
    ['codex', '设定', '<path d="M6 4h9l3 3v13H6z"/><path d="M15 4v3h3"/><path d="M9 12h6M9 16h4"/>'],
    [
      'rel',
      '关系',
      '<circle cx="6" cy="12" r="2.2"/><circle cx="18" cy="6" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M8.1 11.1l7.8-4M8.1 12.9l7.8 4"/>',
    ],
    ['timeline', '编年', '<path d="M5 4v16"/><circle cx="5" cy="9" r="1.6"/><circle cx="5" cy="16" r="1.6"/><path d="M9 9h10M9 16h7"/>'],
  ];
  tabs.replaceChildren(
    ...items.map(([key, label, path]) =>
      el(
        'button',
        {
          type: 'button',
          'aria-current': state.route === key ? 'page' : null,
          onclick: () => {
            state.route = key;
            state.detail = null;
            state.query = '';
            render();
          },
        },
        el('span', {
          html:
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
            path +
            '</svg>',
        }),
        el('span', {}, label),
      ),
    ),
  );
}

function saveOnboardingDone() {
  try {
    localStorage.setItem(ONBOARDING_KEY, '1');
  } catch (error) {
    // ignore
  }
}

function finishOnboarding(action) {
  saveOnboardingDone();
  state.onboarding = false;
  renderOnboarding();
  if (action === 'doc') createDoc(null);
  else if (action === 'entity') { state.route = 'codex'; state.detail = null; render(); }
}

function startOnboarding() {
  state.onboarding = true;
  state.onboardStep = 0;
  renderOnboarding();
}

function renderOnboarding() {
  let root = document.getElementById('onboarding-root');
  if (!root) {
    root = el('div', { id: 'onboarding-root' });
    document.body.append(root);
  }
  if (!state.onboarding) {
    root.replaceChildren();
    return;
  }
  const steps = [
    {
      title: '欢迎来到织灵',
      body: [
        '把灵感、人物、地点、关系和编年放进同一个世界。',
        '四件事：写作、设定、关系图、时间线。',
      ],
    },
    {
      title: '数据只在你手里',
      body: [
        '所有内容保存在本机，不上传、不注册也能用。',
        '换设备时用「导出 JSON」或「库（文件夹）」迁移。',
      ],
    },
    {
      title: '从第一块拼图开始',
      body: ['先建一篇文档，或者先建一个人物。之后随时能补。'],
    },
  ];
  const step = steps[state.onboardStep];
  const last = state.onboardStep === steps.length - 1;
  root.replaceChildren(
    el(
      'div',
      { class: 'onboarding' },
      el(
        'div',
        { class: 'onboarding-card' },
        el(
          'div',
          { class: 'onboarding-dots' },
          ...steps.map((_, index) => el('span', { class: 'dot' + (index === state.onboardStep ? ' on' : '') })),
        ),
        el('h2', {}, step.title),
        ...step.body.map((text) => el('p', {}, text)),
        el(
          'div',
          { class: 'onboarding-actions' },
          el('button', {
            class: 'btn ghost',
            type: 'button',
            onclick: () => finishOnboarding(null),
          }, '跳过'),
          state.onboardStep > 0
            ? el('button', {
                class: 'btn',
                type: 'button',
                onclick: () => { state.onboardStep -= 1; renderOnboarding(); },
              }, '上一步')
            : null,
          last
            ? el('button', { class: 'btn primary', type: 'button', onclick: () => finishOnboarding('doc') }, '开始写作')
            : el('button', {
                class: 'btn primary',
                type: 'button',
                onclick: () => { state.onboardStep += 1; renderOnboarding(); },
              }, '下一步'),
        ),
        last
          ? el('div', { class: 'onboarding-extra' },
              el('button', { class: 'btn', type: 'button', onclick: () => finishOnboarding('entity') }, '先建一个人物'),
            )
          : null,
      ),
    ),
  );
}

function shareSummary() {
  const data = state.data;
  const name = (data.project && data.project.name) || '未命名世界';
  const entities = alive(data.entities);
  const characters = entities.filter((item) => item.type === 'character').map((item) => item.name);
  return [
    '# ' + name,
    '',
    '文档 ' + alive(data.docs).length + ' 篇 · 设定 ' + entities.length + ' 个 · 关系 ' + alive(data.relations).length + ' 条 · 事件 ' + alive(data.events).length + ' 个',
    characters.length ? '人物：' + characters.slice(0, 12).join('、') : '',
    '',
    '来自织灵 MuseLoom（本地写作台）',
  ].filter((line) => line !== '').join('\n');
}

async function copyShareSummary() {
  const text = shareSummary();
  try {
    await navigator.clipboard.writeText(text);
    toast('分享文案已复制');
    return;
  } catch (error) {
    // fall through to textarea copy
  }
  const area = el('textarea', { style: 'position:fixed;left:-9999px' });
  area.value = text;
  document.body.append(area);
  area.select();
  try {
    document.execCommand('copy');
    toast('分享文案已复制');
  } catch (error) {
    toast('复制失败，请手动导出 JSON');
  }
  area.remove();
}

function renderAccountSheet() {
  let root = document.getElementById('account-root');
  if (!root) {
    root = el('div', { id: 'account-root' });
    document.body.append(root);
  }
  if (!state.accountOpen) {
    root.replaceChildren();
    return;
  }
  root.replaceChildren(
    el('div', { class: 'sheet-backdrop', onclick: () => { state.accountOpen = false; renderAccountSheet(); } },
      el('div', { class: 'sheet', onclick: (event) => event.stopPropagation() },
        el('div', { class: 'row' },
          el('h2', { class: 'grow' }, '账户与社区'),
          el('button', { class: 'btn ghost icon-btn', type: 'button', 'aria-label': '关闭', onclick: () => { state.accountOpen = false; renderAccountSheet(); } }, '×'),
        ),
        el('p', { class: 'meta' }, '登录 / 注册为后续社区版预留。当前是本地模式，不需要账号，数据不会上传。'),
        el('input', { placeholder: '邮箱（预留）', disabled: '' }),
        el('input', { placeholder: '密码（预留）', type: 'password', disabled: '' }),
        el('button', { class: 'btn', type: 'button', disabled: '' }, '暂未开放'),
        el('div', { class: 'meta', style: 'margin-top:10px' }, '社区只会发布你明确选择公开的「作品卡」；私人设定默认不上传。'),
      ),
    ),
  );
}

function renderSettings() {
  const themes = [
    ['system', '跟随系统'],
    ['light', '浅色'],
    ['dark', '深色'],
  ];
  return [
    backBar('设置', () => {
      state.route = state.settingsFrom || 'write';
      render();
    }),
    el(
      'div',
      { class: 'card' },
      el('div', { class: 'section-title' }, el('span', {}, '外观')),
      el(
        'div',
        { class: 'chips' },
        ...themes.map(([key, label]) =>
          el('button', {
            class: 'chip',
            type: 'button',
            'aria-pressed': state.theme === key ? 'true' : 'false',
            onclick: () => setTheme(key),
          }, label),
        ),
      ),
    ),
    el(
      'div',
      { class: 'card', style: 'margin-top:12px' },
      el('div', { class: 'section-title' }, el('span', {}, '账户与社区')),
      el('p', { class: 'meta' }, '当前：本地模式（未登录）。社区为可选发布，不上传私人数据。'),
      el('input', {
        id: 'community-server',
        placeholder: '你的私人服务器地址（预留）',
        value: state.communityServer,
        onchange: (input) => {
          state.communityServer = input.target.value.trim();
          try {
            localStorage.setItem('muse-loom/community-server', state.communityServer);
          } catch (error) {
            // ignore
          }
          toast(state.communityServer ? '服务器地址已保存（后端未接入）' : '已清空服务器地址');
        },
      }),
      el(
        'div',
        { class: 'row', style: 'margin-top:8px' },
        el('button', { class: 'btn', type: 'button', onclick: () => { state.accountOpen = true; renderAccountSheet(); } }, '登录 / 注册（预留）'),
        el('button', { class: 'btn', type: 'button', onclick: copyShareSummary }, '复制分享文案'),
      ),
      el('p', { class: 'meta', style: 'margin-top:8px' }, '账户与发布接口尚未接入；这里预留你的服务器地址。'),
    ),
    el(
      'div',
      { class: 'card', style: 'margin-top:12px' },
      el('div', { class: 'section-title' }, el('span', {}, '版本与更新')),
      el(
        'div',
        { class: 'row' },
        el('span', { class: 'meta' }, '当前 v' + APP_VERSION),
        el('span', { class: 'grow' }),
        el('button', { class: 'btn', type: 'button', onclick: () => checkForUpdates(true) }, '检查更新'),
      ),
      state.updateInfo
        ? el(
            'div',
            { class: 'update-box' },
            el('b', {}, '发现新版本 v' + state.updateInfo.latest),
            state.updateInfo.notes ? el('p', { class: 'meta' }, state.updateInfo.notes) : null,
            el(
              'div',
              { class: 'row' },
              el('button', { class: 'btn primary', type: 'button', onclick: openUpdate }, '下载更新'),
              el('button', { class: 'btn', type: 'button', onclick: () => { state.updateInfo = null; render(); } }, '稍后'),
            ),
          )
        : el('p', { class: 'meta' }, '更新不会清除本地数据；建议先导出 JSON 备份。'),
    ),
    el(
      'div',
      { class: 'card', style: 'margin-top:12px' },
      el('div', { class: 'section-title' }, el('span', {}, '数据')),
      el(
        'div',
        { class: 'row' },
        el('button', { class: 'btn', type: 'button', onclick: () => {
          const blob = new Blob([exportAsJson(state.data)], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const anchor = el('a', { href: url, download: 'muse-loom-' + new Date().toISOString().slice(0, 10) + '.json' });
          document.body.append(anchor);
          anchor.click();
          anchor.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          toast('已导出 JSON');
        } }, '导出 JSON'),
        el('button', { class: 'btn', type: 'button', onclick: exportVault }, '导出到文件夹'),
        el('button', { class: 'btn', type: 'button', onclick: importVault }, '从文件夹导入'),
      ),
      el('p', { class: 'meta', style: 'margin-top:8px' }, '数据在当前浏览器 localStorage；导出/导入用于换设备或备份。'),
    ),
    el(
      'div',
      { class: 'card', style: 'margin-top:12px' },
      el('div', { class: 'section-title' }, el('span', {}, '帮助与关于')),
      el('button', { class: 'btn ghost', type: 'button', onclick: startOnboarding }, '重新查看使用引导'),
      el('button', {
        class: 'btn ghost',
        type: 'button',
        style: 'margin-top:6px',
        onclick: () => window.open('https://github.com/K0me1j1Fan/muse-loom', '_blank'),
      }, 'GitHub 项目主页'),
      el('p', { class: 'meta', style: 'margin-top:8px' }, '本地优先、无遥测；社区只发布你明确选择公开的作品卡。'),
    ),
  ];
}

function renderTrash() {
  const items = trashItems(state.data);
  return [
    backBar('回收站', () => {
      state.route = state.trashFrom;
      state.confirmClear = false;
      render();
    }),
    el('div', { class: 'meta', style: 'margin:2px 2px 12px' }, '删除的内容保留 30 天，可恢复或永久删除。'),
    ...list(items.length
      ? items.map((item) =>
          el(
            'div',
            { class: 'card' },
            el(
              'div',
              { class: 'row' },
              el('span', { class: 'badge-type' }, KIND_LABEL[item.kind] || item.kind),
              el('span', { class: 'grow' }, item.label),
              el('span', { class: 'meta' }, String(item.at).slice(0, 10)),
            ),
            el(
              'div',
              { class: 'row', style: 'margin-top:8px;justify-content:flex-end' },
              el('button', { class: 'btn', type: 'button', onclick: () => restoreTrash(item.kind, item.id) }, '恢复'),
              el('button', { class: 'btn danger', type: 'button', onclick: () => purgeTrashItem(item.kind, item.id) }, '永久删除'),
            ),
          ),
        )
      : el('div', { class: 'empty' }, el('b', {}, '回收站是空的'), el('p', {}, '删除的文档、实体、事件、关系会在这里保留 30 天。'))),
    items.length
      ? el(
          'button',
          {
            class: 'btn danger',
            type: 'button',
            style: 'margin-top:6px',
            onclick: () => {
              if (!state.confirmClear) {
                state.confirmClear = true;
                render();
                return;
              }
              clearAllTrash();
            },
          },
          state.confirmClear ? '再点一次确认清空' : '清空回收站',
        )
      : null,
  ];
}

function renderWrite() {
  const doc = state.detail && state.detail.kind === 'doc' ? findDoc(state.detail.id) : null;
  if (doc) return renderEditor(doc);

  const query = state.query.trim().toLowerCase();
  const folders = foldersOf(state.data);
  const allDocs = alive(state.data.docs);
  const docs = allDocs
    .filter((item) => docMatchesFolder(state.data, item, state.docFolder))
    .filter((item) => !query || String(item.title || '').toLowerCase().indexOf(query) >= 0)
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

  const countIn = (folderId) => allDocs.filter((item) => docMatchesFolder(state.data, item, folderId)).length;

  const chip = (key, label, count) =>
    el(
      'button',
      {
        class: 'chip',
        type: 'button',
        'aria-pressed': state.docFolder === key ? 'true' : 'false',
        onclick: () => {
          state.docFolder = key;
          render();
        },
      },
      label + (count !== undefined ? ' ' + count : ''),
    );

  const folderChips = folders.map((folder) =>
    el(
      'span',
      {
        class: 'chip',
        role: 'button',
        tabindex: '0',
        'aria-pressed': state.docFolder === folder.id ? 'true' : 'false',
        onclick: () => {
          state.docFolder = folder.id;
          render();
        },
      },
      folder.name,
      el(
        'button',
        {
          class: 'chip-x',
          type: 'button',
          'aria-label': '删除文件夹',
          onclick: (event) => {
            event.stopPropagation();
            if (state.docFolder === folder.id) state.docFolder = 'all';
            softDelete('folder', folder.id);
          },
        },
        '×',
      ),
    ),
  );

  const folderForm = state.addingFolder
    ? el(
        'div',
        { class: 'card' },
        el('div', { class: 'row' }, el('span', { class: 'grow meta' }, '新建文件夹'), el('button', { class: 'btn ghost icon-btn', type: 'button', onclick: () => { state.addingFolder = false; render(); } }, '×')),
        el('div', { class: 'row', style: 'margin-top:8px' },
          el('input', { id: 'new-folder-name', placeholder: '文件夹名称' }),
          el('button', {
            class: 'btn primary',
            type: 'button',
            onclick: () => {
              const input = document.getElementById('new-folder-name');
              const name = input && input.value.trim();
              if (!name) {
                toast('先写个名字');
                return;
              }
              state.addingFolder = false;
              createFolder(name);
            },
          }, '创建'),
        ),
      )
    : null;

  return [
    el(
      'div',
      { class: 'chips' },
      chip('all', '全部', countIn('all')),
      chip('root', '未分类', countIn('root')),
      ...folderChips,
      el(
        'button',
        {
          class: 'chip',
          type: 'button',
          onclick: () => {
            state.addingFolder = !state.addingFolder;
            render();
          },
        },
        '＋',
      ),
    ),
    folderForm,
    el('input', {
      class: 'search',
      id: 'doc-search',
      type: 'search',
      placeholder: '搜索文档…',
      value: state.query,
      oninput: (event) => {
        state.query = event.target.value;
        render();
      },
    }),
    el(
      'div',
      { class: 'section-title' },
      el('span', {}, docs.length + ' 篇'),
      el('span', { class: 'spacer' }),
      el(
        'button',
        {
          class: 'btn primary',
          type: 'button',
          onclick: () => {
            const folder = folders.some((item) => item.id === state.docFolder) ? state.docFolder : null;
            createDoc(folder);
          },
        },
        '＋ 新文档',
      ),
    ),
    ...list(docs.length
      ? docs.map((item) =>
          el(
            'div',
            {
              class: 'card tap',
              role: 'button',
              tabindex: '0',
              onclick: () => {
                state.detail = { kind: 'doc', id: item.id };
                render();
              },
            },
            el('h3', {}, item.title || '未命名文档'),
            el('p', {}, (item.body || '').replace(/\s/g, '').length + ' 字 · ' + (item.status === 'final' ? '定稿' : '草稿')),
          ),
        )
      : el('div', { class: 'empty' }, el('b', {}, '还没有文档'), el('p', {}, '写下第一段。人物与地点可以稍后在「设定」里补。'))),
  ];
}

function buildDocContext(doc) {
  const mentioned = entitiesInText(state.data, doc.body || '');
  const events = new Map();
  for (const entity of mentioned) {
    for (const event of entityEvents(state.data, entity.id)) events.set(event.id, event);
  }
  return {
    mentioned,
    events: Array.from(events.values()).sort((a, b) => eventTime(a) - eventTime(b)),
  };
}

function renderDocContext(doc) {
  const context = buildDocContext(doc);
  return el(
    'aside',
    { class: 'doc-context', id: 'doc-context' },
    el(
      'div',
      { class: 'row' },
      el('b', {}, '上下文'),
      el('span', { class: 'grow' }),
      el('button', {
        class: 'btn ghost icon-btn',
        type: 'button',
        'aria-label': '关闭上下文',
        onclick: () => { state.contextOpen = false; render(); },
      }, '×'),
    ),
    el('div', { class: 'context-label' }, '提及设定 ' + context.mentioned.length),
    context.mentioned.length
      ? el(
          'div',
          { class: 'context-chips' },
          ...context.mentioned.map((entity) =>
            el('button', {
              class: 'chip',
              type: 'button',
              onclick: () => openEntity(entity.id),
            }, (TYPES[entity.type] || TYPES.concept).label + ' · ' + entity.name),
          ),
        )
      : el('p', { class: 'meta' }, '正文里提到设定名或别名时，会自动出现在这里。'),
    el('div', { class: 'context-label', style: 'margin-top:12px' }, '相关时间线 ' + context.events.length),
    context.events.length
      ? el(
          'div',
          null,
          ...context.events.slice(0, 12).map((event) =>
            el(
              'button',
              {
                class: 'context-event',
                type: 'button',
                onclick: () => openEvent(event.id),
              },
              el('span', { class: 'meta' }, formatWorldTime(eventStart(event))),
              el('span', { class: 'grow' }, event.title),
            ),
          ),
        )
      : el('p', { class: 'meta' }, '给这些设定勾选事件后，时间线会出现在这里。'),
  );
}

function refreshDocContext(doc) {
  if (!state.contextOpen) return;
  const current = document.getElementById('doc-context');
  if (!current) return;
  const latest = findDoc(doc.id);
  if (latest) current.replaceWith(renderDocContext(latest));
}

function renderEditor(doc) {
  const chars = (doc.body || '').replace(/\s/g, '').length;
  const titleInput = el('input', {
    class: 'editor-title',
    id: 'doc-title',
    value: doc.title,
    placeholder: '标题',
    oninput: (event) => {
      mutate((data) => {
        const target = data.docs.find((item) => item.id === doc.id);
        if (target) {
          target.title = event.target.value;
          target.updatedAt = nowIso();
        }
      });
    },
  });
  const bodyInput = el('textarea', {
    class: 'editor-body',
    id: 'doc-body',
    value: doc.body || '',
    placeholder: '在这里写下第一段。',
    oninput: (event) => {
      mutate((data) => {
        const target = data.docs.find((item) => item.id === doc.id);
        if (target) {
          target.body = event.target.value;
          target.updatedAt = nowIso();
        }
      });
      const stats = document.getElementById('doc-stats');
      if (stats) stats.textContent = event.target.value.replace(/\s/g, '').length + ' 字 · 已自动保存';
      if (state.contextOpen) {
        clearTimeout(renderEditor.contextTimer);
        renderEditor.contextTimer = setTimeout(() => refreshDocContext(doc), 450);
      }
    },
  });
  const preview = state.preview
    ? el('div', { class: 'preview', html: renderMarkdown(doc.body) || '<p class="meta">还没有内容。</p>' })
    : bodyInput;

  return [
    backBar('文档', () => {
      state.detail = null;
      render();
    }, [
      el(
        'button',
        {
          class: 'btn',
          type: 'button',
          onclick: () => {
            state.preview = !state.preview;
            render();
          },
        },
        state.preview ? '编辑' : '预览',
      ),
    ]),
    titleInput,
    preview,
    el(
      'div',
      { class: 'editor-bar' },
      el('span', { id: 'doc-stats' }, chars + ' 字 · 已自动保存'),
      el('span', { class: 'grow' }),
      el(
        'select',
        {
          id: 'doc-folder',
          style: 'width:auto;max-width:140px',
          onchange: (event) => {
            mutate((data) => {
              const target = data.docs.find((item) => item.id === doc.id);
              if (target) target.folderId = event.target.value || null;
            });
            toast('已移动');
          },
        },
        el('option', { value: '', selected: !doc.folderId ? '' : null }, '未分类'),
        ...foldersOf(state.data).map((folder) =>
          el('option', { value: folder.id, selected: doc.folderId === folder.id ? '' : null }, folder.name),
        ),
      ),
      el(
        'button',
        {
          class: 'btn',
          type: 'button',
          onclick: () => {
            state.contextOpen = !state.contextOpen;
            render();
          },
        },
        '上下文',
      ),
      el(
        'button',
        {
          class: 'btn',
          type: 'button',
          onclick: () => {
            const blob = new Blob(['# ' + doc.title + '\n\n' + (doc.body || '') + '\n'], {
              type: 'text/markdown;charset=utf-8',
            });
            const url = URL.createObjectURL(blob);
            const anchor = el('a', { href: url, download: (doc.title || '未命名文档') + '.md' });
            document.body.append(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            toast('已导出 ' + doc.title + '.md');
          },
        },
        '导出 md',
      ),
      el('button', { class: 'btn danger', type: 'button', onclick: () => softDelete('doc', doc.id) }, '删除'),
    ),
    state.contextOpen ? renderDocContext(doc) : null,
  ];
}

const UPDATE_INDEX = window.location.protocol === 'file:'
  ? 'https://k0me1j1fan.github.io/muse-loom/version.json'
  : './version.json';

function compareVersions(a, b) {
  const parse = (value) => String(value || '').replace(/^v/, '').split('-')[0].split('.').map((part) => Number(part) || 0);
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const x = left[i] || 0;
    const y = right[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

function updateUrl(info) {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return info.android || info.page;
  if (/Windows/i.test(ua)) return info.windows || info.page;
  if (/Linux/i.test(ua)) return info.linux || info.page;
  return info.page;
}

async function checkForUpdates(manual) {
  try {
    const response = await fetch(UPDATE_INDEX + '?t=' + Date.now(), { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const info = await response.json();
    if (!info || !info.version) throw new Error('清单缺少版本号');
    if (compareVersions(info.version, APP_VERSION) > 0) {
      state.updateInfo = {
        latest: info.version,
        notes: info.notes || '',
        url: updateUrl(info),
        page: info.page || '',
      };
      render();
      if (manual) toast('发现新版本 v' + info.version);
    } else if (manual) {
      toast('已是最新版本 v' + APP_VERSION);
    }
  } catch (error) {
    if (manual) toast('检查更新失败：' + (error && error.message ? error.message : '网络错误'));
  }
}

function openUpdate() {
  if (!state.updateInfo || !state.updateInfo.url) return;
  const url = state.updateInfo.url;
  const opened = window.open(url, '_blank');
  if (!opened) window.location.href = url;
}

async function exportVault() {
  if (!vaultSupported()) {
    toast('当前浏览器不支持写文件夹，请用顶部「导出」JSON');
    return;
  }
  try {
    const directory = await pickVault('readwrite');
    const count = await writeFiles(directory, exportMarkdownFiles(state.data));
    toast('已写入 ' + count + ' 个文件');
  } catch (error) {
    if (error && error.name === 'AbortError') return;
    toast('写入失败：' + (error && error.message ? error.message : '未知错误'));
  }
}

async function importVault() {
  if (!vaultSupported()) {
    toast('当前浏览器不支持读文件夹，请用顶部「导入」JSON');
    return;
  }
  try {
    const directory = await pickVault('read');
    const result = await readVault(directory);
    if (!result.ok) {
      toast('导入失败：' + result.error);
      return;
    }
    state.data = result.data;
    saveData();
    state.route = 'write';
    state.detail = null;
    render();
    toast('已从文件夹导入');
  } catch (error) {
    if (error && error.name === 'AbortError') return;
    toast('读取失败：' + (error && error.message ? error.message : '未知错误'));
  }
}

function renderCodex() {
  if (state.detail && state.detail.kind === 'entity') {
    const entity = findEntity(state.detail.id);
    if (entity) return renderEntity(entity);
  }

  const filters = [['all', '全部'], ['character', '人物'], ['item', '物品'], ['place', '地点'], ['organization', '组织'], ['concept', '概念'], ['loose', '游离']];
  const query = state.query.trim().toLowerCase();
  const entities = visibleEntities(state.data, 'tl_main', state.showScene).filter((entity) => {
    if (state.codexFilter === 'loose') return isLoose(state.data, entity);
    if (state.codexFilter !== 'all' && entity.type !== state.codexFilter) return false;
    return !query || entity.name.toLowerCase().indexOf(query) >= 0;
  });

  const nameInput = el('input', { id: 'new-entity-name', placeholder: '新设定名称' });
  const typeSelect = el(
    'select',
    { id: 'new-entity-type' },
    ...TYPE_KEYS.map((key) => el('option', { value: key }, TYPES[key].label)),
  );

  return [
    el(
      'div',
      { class: 'chips' },
      ...filters.map(([key, label]) =>
        el(
          'button',
          {
            class: 'chip',
            type: 'button',
            'aria-pressed': state.codexFilter === key ? 'true' : 'false',
            onclick: () => {
              state.codexFilter = key;
              render();
            },
          },
          label,
        ),
      ),
    ),
    el('input', {
      class: 'search',
      id: 'codex-search',
      type: 'search',
      placeholder: '搜索名称…',
      value: state.query,
      oninput: (event) => {
        state.query = event.target.value;
        render();
      },
    }),
    el(
      'div',
      { class: 'card' },
      el('div', { class: 'row' }, nameInput, typeSelect),
      el(
        'div',
        { class: 'row', style: 'margin-top:8px' },
        el('span', { class: 'grow meta' }, '创建后进入整页设定'),
        el(
          'button',
          {
            class: 'btn primary',
            type: 'button',
            onclick: () => {
              const name = nameInput.value.trim();
              if (!name) {
                toast('先写个名字');
                return;
              }
              createEntity({ name, type: typeSelect.value });
            },
          },
          '创建',
        ),
      ),
    ),
    ...list(entities.length
      ? entities.map((entity) =>
          el(
            'div',
            {
              class: 'list-item',
              role: 'button',
              tabindex: '0',
              onclick: () => {
                state.detail = { kind: 'entity', id: entity.id };
                render();
              },
            },
            typeIcon(entity.type),
            el('span', { class: 'name' }, entity.name),
            isLoose(state.data, entity) ? el('span', { class: 'badge-type' }, '游离') : null,
            el('span', { class: 'badge-type' }, (TYPES[entity.type] || TYPES.concept).label),
          ),
        )
      : el('div', { class: 'empty' }, el('b', {}, '这里还没有设定'), el('p', {}, '人物、物品、地点、组织、概念都会出现在这里。'))),
  ];
}

function renderEntity(entity) {
  const scope = scopeOf(entity);
  const relations = relationsOf(state.data, entity.id);
  const relatedName = (id) => {
    const other = findEntity(id);
    return other ? other.name : '未命名占位';
  };
  const profile = entity.profile || {};
  const fields = PROFILE_FIELDS[entity.type] || PROFILE_FIELDS.concept;
  const timeline = entityEvents(state.data, entity.id);

  const patch = (recipe) =>
    mutate((data) => {
      const target = data.entities.find((item) => item.id === entity.id);
      if (target) recipe(target);
    });

  const relationForm = el(
    'div',
    { class: 'card' },
    el('div', { class: 'row' }, el('span', { class: 'grow' }, '添加关系'), el('span', { class: 'meta' }, String(relations.length) + ' 条')),
    el(
      'div',
      { class: 'row', style: 'margin-top:8px' },
      el(
        'select',
        { id: 'rel-target' },
        ...alive(state.data.entities)
          .filter((item) => item.id !== entity.id)
          .map((item) => el('option', { value: item.id }, item.name)),
      ),
      el(
        'select',
        { id: 'rel-kind' },
        ...RELATION_PRESETS.map((kind) => el('option', { value: kind }, kind)),
      ),
      el(
        'button',
        {
          class: 'btn',
          type: 'button',
          onclick: () => {
            const target = document.getElementById('rel-target');
            const kind = document.getElementById('rel-kind');
            if (!target || !target.value) {
              toast('先创建另一个实体');
              return;
            }
            createRelation(entity.id, target.value, kind.value);
          },
        },
        '加',
      ),
    ),
  );

  return [
    backBar('设定', () => {
      state.detail = null;
      render();
    }),
    el(
      'div',
      { class: 'detail-head' },
      typeIcon(entity.type, 22),
      el('h2', { class: 'grow' }, entity.name),
      isLoose(state.data, entity) ? el('span', { class: 'badge-type' }, '游离') : null,
    ),
    field(
      '名称',
      el('input', {
        id: 'entity-name',
        value: entity.name,
        oninput: (event) => patch((target) => { target.name = event.target.value; }),
      }),
    ),
    field(
      '类型',
      el(
        'select',
        {
          id: 'entity-type',
          value: entity.type,
          onchange: (event) => {
            patch((target) => { target.type = event.target.value; });
            render();
          },
        },
        ...TYPE_KEYS.map((key) => el('option', { value: key, selected: key === entity.type ? '' : null }, TYPES[key].label)),
      ),
    ),
    field(
      '出现范围',
      el(
        'select',
        {
          id: 'entity-scope',
          onchange: (event) => {
            const level = event.target.value;
            patch((target) => {
              target.scope =
                level === 'timeline'
                  ? { level: 'timeline', timelineIds: ['tl_main'] }
                  : level === 'scene'
                    ? { level: 'scene' }
                    : { level: 'world' };
            });
            render();
          },
        },
        el('option', { value: 'world', selected: scope.level === 'world' ? '' : null }, '全局'),
        el('option', { value: 'timeline', selected: scope.level === 'timeline' ? '' : null }, '仅此线'),
        el('option', { value: 'scene', selected: scope.level === 'scene' ? '' : null }, '仅此场戏'),
      ),
    ),
    field(
      '一句话',
      el('textarea', {
        id: 'entity-summary',
        rows: '2',
        value: entity.summary || '',
        oninput: (event) => patch((target) => { target.summary = event.target.value; }),
      }),
    ),
    field(
      '别名（逗号分隔）',
      el('input', {
        id: 'entity-aliases',
        value: (entity.aliases || []).join('、'),
        oninput: (event) =>
          patch((target) => {
            target.aliases = event.target.value.split(/[,，、\s]+/).filter(Boolean);
          }),
      }),
    ),
    ...fields.map(([key, label]) =>
      field(
        label,
        el('textarea', {
          id: 'profile-' + key,
          rows: '2',
          value: profile[key] || '',
          oninput: (event) =>
            patch((target) => {
              target.profile = Object.assign({}, target.profile, { [key]: event.target.value });
            }),
        }),
      ),
    ),
    el(
      'div',
      { class: 'section-title' },
      el('span', {}, '时间线'),
      el('span', { class: 'meta' }, timeline.length + ' 个事件'),
    ),
    ...list(timeline.length
      ? timeline.map((event) => {
          const at = eventStart(event);
          return el(
            'div',
            { class: 'card' },
            el(
              'div',
              { class: 'row' },
              el('span', { class: 'badge-type' }, formatWorldTime(at)),
              el('button', {
                class: 'btn ghost',
                type: 'button',
                style: 'text-align:left;flex:1',
                onclick: () => openEvent(event.id),
              }, event.title),
              el('button', {
                class: 'btn ghost icon-btn',
                type: 'button',
                'aria-label': '打开事件',
                onclick: () => openEvent(event.id),
              }, '›'),
            ),
            el(
              'div',
              { class: 'row', style: 'margin-top:6px' },
              el('input', {
                class: 'time-input',
                value: at,
                onchange: (input) => setEventStart(event.id, input.target.value),
              }),
              el('button', { class: 'btn', type: 'button', onclick: () => nudgeEvent(event.id, -1) }, '−1 天'),
              el('button', { class: 'btn', type: 'button', onclick: () => nudgeEvent(event.id, 1) }, '+1 天'),
            ),
          );
        })
      : el('div', { class: 'meta' }, '还没有相关事件。在编年页新建事件并勾选这个实体。')),
    el('div', { class: 'section-title' }, el('span', {}, '关系')),
    ...list(relations.length
      ? relations.map((rel) => {
          const otherId = rel.from === entity.id ? rel.to : rel.from;
          return el(
            'div',
            { class: 'relation-line' },
            el('span', {}, relatedName(otherId)),
            el('span', { class: 'kind' }, rel.kind),
            el(
              'button',
              {
                class: 'btn ghost icon-btn',
                type: 'button',
                'aria-label': '删除关系',
                onclick: () => {
                  mutate((data) => {
                    const target = data.relations.find((item) => item.id === rel.id);
                    if (target) target.deletedAt = nowIso();
                  });
                  toast('已移入回收站');
                  render();
                },
              },
              '×',
            ),
          );
        })
      : el('div', { class: 'meta' }, '还没有关系。')),
    relationForm,
    el(
      'div',
      { class: 'row', style: 'margin-top:12px' },
      el('span', { class: 'grow meta' }, '提及 ' + mentions(state.data, entity) + ' 篇'),
      el('button', { class: 'btn danger', type: 'button', onclick: () => softDelete('entity', entity.id) }, '删除'),
    ),
  ];
}

function initGraph() {
  const canvas = document.getElementById('rel-graph');
  if (!canvas || state.graph) return;
  const entities = visibleEntities(state.data, 'tl_main', false);
  const nodes = entities.map((entity) => ({
    id: entity.id,
    name: entity.name,
    color: (TYPES[entity.type] || TYPES.concept).color,
    radius: 15 + Math.min(10, edgeCount(state.data, entity.id) * 2),
    loose: isLooseEntity(state.data, entity),
    stored: savedPositions[entity.id] || null,
  }));
  const ids = new Set(nodes.map((node) => node.id));
  const edges = alive(state.data.relations)
    .filter((rel) => ids.has(rel.from) && ids.has(rel.to))
    .map((rel) => ({ from: rel.from, to: rel.to, kind: rel.kind }));
  state.graph = createGraph({
    canvas,
    nodes,
    edges,
    view: savedView,
    positions: new Map(),
    onOpen: (id) => {
      state.route = 'codex';
      state.detail = { kind: 'entity', id };
      render();
    },
    onPersist: (positions, width, height) => {
      savePositions(window.localStorage, positions, width, height);
      savedPositions = loadPositions(window.localStorage);
    },
    onViewPersist: (view) => {
      saveView(window.localStorage, view);
      savedView = view;
    },
  });
  if (state.graph) {
    state.graph.setSnap(state.snap);
    window.__ML_GRAPH__ = state.graph;
  }
}

function renderRelations() {
  const entities = alive(state.data.entities);
  const toggle = el(
    'div',
    { class: 'chips' },
    el(
      'button',
      {
        class: 'chip',
        type: 'button',
        'aria-pressed': state.relView === 'graph' ? 'true' : 'false',
        onclick: () => {
          state.relView = 'graph';
          render();
        },
      },
      '图谱',
    ),
    el(
      'button',
      {
        class: 'chip',
        type: 'button',
        'aria-pressed': state.relView === 'list' ? 'true' : 'false',
        onclick: () => {
          state.relView = 'list';
          render();
        },
      },
      '列表',
    ),
  );

  if (state.relView === 'graph' && entities.length) {
    const snapButton = el(
      'button',
      {
        class: 'btn',
        type: 'button',
        onclick: () => {
          state.snap = !state.snap;
          snapButton.textContent = state.snap ? '吸附开' : '吸附关';
          if (state.graph) state.graph.setSnap(state.snap);
        },
      },
      state.snap ? '吸附开' : '吸附关',
    );
    return [
      toggle,
      el(
        'div',
        { class: 'graph-wrap' },
        el('canvas', { id: 'rel-graph', 'aria-label': '关系图' }),
        el(
          'div',
          { class: 'graph-controls' },
          el('button', { class: 'btn', type: 'button', 'aria-label': '放大', onclick: () => state.graph && state.graph.zoomIn() }, '＋'),
          el('button', { class: 'btn', type: 'button', 'aria-label': '缩小', onclick: () => state.graph && state.graph.zoomOut() }, '－'),
          el('button', { class: 'btn', type: 'button', onclick: () => state.graph && state.graph.fit() }, '适应'),
          el('button', { class: 'btn', type: 'button', onclick: () => state.graph && state.graph.resetLayout() }, '整理'),
          snapButton,
        ),
      ),
      el(
        'div',
        { class: 'meta', style: 'margin-top:8px' },
        entities.length + ' 个实体 · ' + alive(state.data.relations).length + ' 条关系 · 单指拖动节点 · 双指缩放 · 拖动空白平移',
      ),
    ];
  }

  if (state.relView === 'graph') {
    return [
      toggle,
      el('div', { class: 'empty' }, el('b', {}, '还没有节点'), el('p', {}, '先去「设定」创建两个实体，再回来看关系图。')),
    ];
  }

  const relations = alive(state.data.relations);
  const nameOf = (id) => {
    const entity = entities.find((item) => item.id === id);
    return entity ? entity.name : '未命名占位';
  };

  const fromSelect = el(
    'select',
    { id: 'new-rel-from' },
    ...entities.map((entity) => el('option', { value: entity.id }, entity.name)),
  );
  const toSelect = el(
    'select',
    { id: 'new-rel-to' },
    ...entities.map((entity, index) =>
      el('option', { value: entity.id, selected: index === 1 ? '' : null }, entity.name),
    ),
  );
  const kindSelect = el(
    'select',
    { id: 'new-rel-kind' },
    ...RELATION_PRESETS.map((kind) => el('option', { value: kind }, kind)),
  );

  return [
    toggle,
    el('div', { class: 'section-title' }, el('span', {}, relations.length + ' 条关系')),
    ...list(relations.length
      ? relations.map((rel) =>
          el(
            'div',
            { class: 'card' },
            el(
              'div',
              { class: 'row' },
              el('span', { class: 'grow' }, nameOf(rel.from) + ' → ' + nameOf(rel.to)),
              el('span', { class: 'badge-type' }, rel.kind),
              el(
                'button',
                {
                  class: 'btn ghost icon-btn',
                  type: 'button',
                  'aria-label': '删除关系',
                  onclick: () => {
                    mutate((data) => {
                      const target = data.relations.find((item) => item.id === rel.id);
                      if (target) target.deletedAt = nowIso();
                    });
                    toast('已移入回收站');
                    render();
                  },
                },
                '×',
              ),
            ),
          ),
        )
      : el('div', { class: 'empty' }, el('b', {}, '还没有关系'), el('p', {}, '先建两个实体，再在这里连线。'))),
    el(
      'div',
      { class: 'card' },
      el('div', { class: 'section-title' }, el('span', {}, '新建关系')),
      el('div', { class: 'row' }, fromSelect, toSelect, kindSelect),
      el(
        'div',
        { class: 'row', style: 'margin-top:8px' },
        el('span', { class: 'grow meta' }, '关系只连接，不改变任何设定'),
        el(
          'button',
          {
            class: 'btn primary',
            type: 'button',
            onclick: () => createRelation(fromSelect.value, toSelect.value, kindSelect.value),
          },
          '添加',
        ),
      ),
    ),
  ];
}

function renderTimeline() {
  if (state.detail && state.detail.kind === 'event') {
    const event = findEvent(state.detail.id);
    if (event) return renderEvent(event);
  }
  const events = sortedEvents(state.data, 'tl_main');
  if (events.length) {
    state.cursor = Math.min(Math.max(0, state.cursor === null ? events.length - 1 : state.cursor), events.length - 1);
  }
  const cursor = events.length ? state.cursor : 0;
  const cursorEvent = events[cursor];
  const titleInput = el('input', { id: 'new-event-title', placeholder: '事件标题' });
  const timeInput = el('input', { id: 'new-event-time', value: 'world:2841-01-01', placeholder: 'world:2841-01-01' });

  return [
    el('div', { class: 'section-title' }, el('span', {}, events.length + ' 个事件')),
    events.length
      ? el(
          'div',
          { class: 'card' },
          el(
            'div',
            { class: 'row' },
            el('span', {}, '时间点'),
            el('span', { class: 'grow' }),
            el('span', { class: 'meta' }, formatWorldTime(eventStart(cursorEvent))),
          ),
          el('input', {
            class: 'time-range',
            type: 'range',
            min: '0',
            max: String(events.length - 1),
            value: String(cursor),
            oninput: (input) => {
              state.cursor = Number(input.target.value);
              render();
            },
          }),
          el(
            'div',
            { class: 'row' },
            el('span', { class: 'meta' }, '截至此刻 ' + (cursor + 1) + ' / ' + events.length + ' 个事件'),
            el('span', { class: 'grow' }),
            el('button', { class: 'btn', type: 'button', onclick: () => nudgeEvent(cursorEvent.id, -1) }, '−1 天'),
            el('button', { class: 'btn', type: 'button', onclick: () => nudgeEvent(cursorEvent.id, 1) }, '+1 天'),
          ),
        )
      : null,
    ...list(events.length
      ? events.map((event, index) =>
          el(
            'div',
            {
              class: 'card tap',
              style: index > cursor ? 'opacity:.55' : '',
              role: 'button',
              tabindex: '0',
              onclick: () => {
                state.detail = { kind: 'event', id: event.id };
                render();
              },
            },
            el('div', { class: 'row' }, el('h3', { class: 'grow' }, event.title), el('span', { class: 'meta' }, formatWorldTime(event.at && event.at.start))),
            el('p', {}, (event.participants || []).length + ' 位参与者'),
          ),
        )
      : el('div', { class: 'empty' }, el('b', {}, '还没有事件'), el('p', {}, '事件改变状态：谁死了、东西到了谁手上。'))),
    el(
      'div',
      { class: 'card' },
      el('div', { class: 'section-title' }, el('span', {}, '新建事件')),
      el('div', { class: 'row' }, titleInput, timeInput),
      el(
        'div',
        { class: 'row', style: 'margin-top:8px' },
        el('span', { class: 'grow meta' }, '时间用 world:年-月-日'),
        el(
          'button',
          {
            class: 'btn primary',
            type: 'button',
            onclick: () => {
              if (!titleInput.value.trim()) {
                toast('先写标题');
                return;
              }
              createEvent({ title: titleInput.value.trim(), at: timeInput.value.trim() });
            },
          },
          '添加',
        ),
      ),
    ),
  ];
}

function renderEvent(event) {
  const patch = (recipe) =>
    mutate((data) => {
      const target = data.events.find((item) => item.id === event.id);
      if (target) recipe(target);
    });
  const participants = event.participants || [];

  return [
    backBar('事件', () => {
      state.detail = null;
      render();
    }),
    field(
      '标题',
      el('input', {
        id: 'event-title',
        value: event.title,
        oninput: (event2) => patch((target) => { target.title = event2.target.value; }),
      }),
    ),
    field(
      '世界时间',
      el(
        'div',
        { class: 'row' },
        el('input', {
          id: 'event-time',
          value: (event.at && event.at.start) || '',
          oninput: (event2) =>
            patch((target) => {
              target.at = Object.assign({}, target.at, { start: event2.target.value });
            }),
        }),
        el('button', { class: 'btn', type: 'button', onclick: () => nudgeEvent(event.id, -1) }, '−1 天'),
        el('button', { class: 'btn', type: 'button', onclick: () => nudgeEvent(event.id, 1) }, '+1 天'),
      ),
    ),
    el('div', { class: 'section-title' }, el('span', {}, '参与者')),
    ...alive(state.data.entities).map((entity) =>
      el(
        'div',
        { class: 'list-item' },
        el('input', {
          type: 'checkbox',
          style: 'width:auto',
          checked: participants.indexOf(entity.id) >= 0 ? '' : null,
          onchange: (event2) =>
            patch((target) => {
              const list = (target.participants || []).slice();
              if (event2.target.checked) list.push(entity.id);
              else list.splice(list.indexOf(entity.id), 1);
              target.participants = list;
            }),
        }),
        el('button', {
          class: 'btn ghost',
          type: 'button',
          style: 'text-align:left;flex:1',
          onclick: () => openEntity(entity.id),
        }, entity.name),
        el('span', { class: 'badge-type' }, (TYPES[entity.type] || TYPES.concept).label),
      ),
    ),
    el(
      'div',
      { class: 'row', style: 'margin-top:12px' },
      el('span', { class: 'grow meta' }, ''),
      el('button', { class: 'btn danger', type: 'button', onclick: () => softDelete('event', event.id) }, '删除'),
    ),
  ];
}

/* ---------------- shell ---------------- */

function render() {
  if (state.graph) {
    state.graph.destroy();
    state.graph = null;
    delete window.__ML_GRAPH__;
  }
  const view = document.getElementById('view');
  const active = document.activeElement;
  const activeId = active && active.id;
  const caret = active && typeof active.selectionStart === 'number' ? active.selectionStart : null;

  let content;
  if (state.route === 'trash') content = renderTrash();
  else if (state.route === 'settings') content = renderSettings();
  else if (state.route === 'write') content = renderWrite();
  else if (state.route === 'codex') content = renderCodex();
  else if (state.route === 'rel') content = renderRelations();
  else content = renderTimeline();

  view.replaceChildren(
    ...content
      .flat(4)
      .filter((node) => node !== null && node !== undefined && node !== false && node !== ''),
  );
  renderTabs();
  buildAppbar();
  view.classList.toggle('has-context', Boolean(state.detail && state.detail.kind === 'doc' && state.contextOpen));
  if (state.route === 'rel' && state.relView === 'graph') {
    requestAnimationFrame(initGraph);
  }

  if (activeId) {
    const restored = document.getElementById(activeId);
    if (restored) {
      restored.focus();
      if (caret !== null && typeof restored.setSelectionRange === 'function') {
        try {
          restored.setSelectionRange(caret, caret);
        } catch (error) {
          // ignore
        }
      }
    }
  }
}

function buildAppbar() {
  const target = document.getElementById('appbar-actions');
  const buttons = [];

  if (state.installReady || state.installHint) {
    buttons.push(
      el(
        'button',
        {
          class: 'btn ghost icon-btn',
          type: 'button',
          title: '安装到主屏幕',
          'aria-label': '安装应用',
          onclick: async () => {
            if (!installPrompt) {
              toast('Chrome 菜单 → 安装应用 / 添加到主屏幕');
              return;
            }
            installPrompt.prompt();
            try {
              await installPrompt.userChoice;
            } catch (error) {
              // ignore
            }
            installPrompt = null;
            state.installReady = false;
            state.installHint = false;
            render();
          },
        },
        '⤓',
      ),
    );
  }

  buttons.push(
    el(
      'button',
      {
        class: 'btn ghost icon-btn',
        type: 'button',
        title: '设置',
        'aria-label': '设置',
        onclick: () => {
          if (state.route !== 'settings') state.settingsFrom = state.route;
          state.route = 'settings';
          state.detail = null;
          render();
        },
      },
      '⚙',
    ),
    el(
      'button',
      {
        class: 'btn ghost icon-btn',
        type: 'button',
        title: '回收站',
        onclick: () => {
          if (state.route !== 'trash') state.trashFrom = state.route;
          state.route = 'trash';
          state.detail = null;
          render();
        },
      },
      '♻' + trashItems(state.data).length,
    ),
    el(
      'button',
      {
        class: 'btn ghost icon-btn',
        type: 'button',
        title: '导出全部数据',
        onclick: () => {
          const blob = new Blob([exportAsJson(state.data)], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const anchor = el('a', { href: url, download: 'muse-loom-' + new Date().toISOString().slice(0, 10) + '.json' });
          document.body.append(anchor);
          anchor.click();
          anchor.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          toast('已导出 JSON');
        },
      },
      '导出',
    ),
    el(
      'label',
      { class: 'btn ghost icon-btn', title: '导入 JSON', style: 'position:relative;overflow:hidden' },
      '导入',
      el('input', {
        type: 'file',
        accept: 'application/json,.json',
        style: 'position:absolute;inset:0;opacity:0',
        onchange: (event) => {
          const file = event.target.files && event.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            let parsed;
            try {
              parsed = JSON.parse(String(reader.result));
            } catch (error) {
              toast('不是合法的 JSON');
              return;
            }
            const result = validateImport(parsed);
            if (!result.ok) {
              toast('导入失败：' + result.error);
              return;
            }
            state.data = result.data;
            saveData();
            state.detail = null;
            render();
            toast('已导入');
          };
          reader.readAsText(file);
        },
      }),
    ),
  );

  target.replaceChildren(...buttons);
}

function setupServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const banner = document.getElementById('update-banner');
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });
  navigator.serviceWorker.register('./sw.js').then((registration) => {
    const show = (worker) => {
      banner.hidden = false;
      document.getElementById('update-apply').onclick = () => {
        banner.hidden = true;
        worker.postMessage({ type: 'SKIP_WAITING' });
      };
      document.getElementById('update-dismiss').onclick = () => {
        banner.hidden = true;
      };
    };
    if (registration.waiting && navigator.serviceWorker.controller) show(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) show(worker);
      });
    });
  }).catch(() => {
    // file:// or unsupported: run without offline cache
  });
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  state.installReady = true;
  render();
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  state.installReady = false;
  state.installHint = false;
  toast('已安装到主屏幕');
  render();
});

applyTheme();
if (typeof window.matchMedia === 'function') {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const onSchemeChange = () => {
    if (state.theme === 'system') applyTheme();
  };
  if (typeof media.addEventListener === 'function') media.addEventListener('change', onSchemeChange);
}
buildAppbar();
render();
setupServiceWorker();
renderOnboarding();
setTimeout(() => {
  if (navigator.onLine) checkForUpdates(false);
}, 2000);
