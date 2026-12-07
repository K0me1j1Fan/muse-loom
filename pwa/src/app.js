import {
  TYPES,
  TYPE_KEYS,
  RELATION_PRESETS,
  relationKindsFor,
  relationPairKey,
  addRelations,
  addRelationAssignments,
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
  inferEntitiesFromText,
  shiftWorldTime,
  timeKey,
} from './core.js';
import { createGraph, loadPositions, savePositions, loadView, saveView } from './graph.js';
import { lobbyScene } from './lobby.js';
import { vaultSupported, pickVault, writeFiles, readVault } from './vault.js';
import { readImportedDocument, applyParagraphIndent, paginateTextByLayout } from './import-doc.js';

const STORAGE_KEY = 'muse-loom/pwa/v1';
let savedPositions = loadPositions(window.localStorage);
let savedView = loadView(window.localStorage);
const APP_VERSION = '0.4.9-pwa';
let installPrompt = null;

const THEME_KEY = 'muse-loom/pwa/theme';
const ONBOARDING_KEY = 'muse-loom/onboarding/v1';
const EDITOR_FONT_KEY = 'muse-loom/pwa/font-size/editor';
const PREVIEW_FONT_KEY = 'muse-loom/pwa/font-size/preview';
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

function loadFontSize(key, fallback = 18) {
  try {
    const value = Number(window.localStorage.getItem(key));
    return Number.isFinite(value) ? Math.min(26, Math.max(14, value)) : fallback;
  } catch (error) {
    return fallback;
  }
}

function applyFontSizes() {
  document.documentElement.style.setProperty('--editor-font-size', state.editorFontSize + 'px');
  document.documentElement.style.setProperty('--preview-font-size', state.previewFontSize + 'px');
}

function setFontSize(kind, value) {
  const size = Math.min(26, Math.max(14, Number(value) || 18));
  if (kind === 'editor') {
    state.editorFontSize = size;
    try { localStorage.setItem(EDITOR_FONT_KEY, String(size)); } catch (error) {}
  } else {
    state.previewFontSize = size;
    try { localStorage.setItem(PREVIEW_FONT_KEY, String(size)); } catch (error) {}
  }
  applyFontSizes();
}

const ADD_RELATION_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 15l6-6"/><path d="M11 6l1-1a4 4 0 0 1 6 6l-1 1"/><path d="M13 18l-1 1a4 4 0 0 1-6-6l1-1"/><path d="M18 3v4M16 5h4"/></svg>';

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
    state.lastSaveOk = true;
    return true;
  } catch (error) {
    state.lastSaveOk = false;
    toast('保存失败：浏览器存储空间不足');
    return false;
  }
}

const state = {
  data: loadData(),
  route: 'write',
  lastViewKey: null,
  lastFocusId: null,
  lastFocusCaret: null,
  floor: 1,
  lobbyStyle: (() => { try { return localStorage.getItem('muse-loom/lobby-style') || 'euro'; } catch (error) { return 'euro'; } })(),
  lastRoute: null,
  timelineEntity: null,
  timelineQuery: '',
  entityFilterQuery: '',
  entityFilterType: 'all',
  entityFilterOrganization: 'all',
  relationSourceQuery: '',
  relationSourceType: 'all',
  relationSourceOrganization: 'all',
  relationTargetQuery: '',
  relationTargetType: 'all',
  relationTargetOrganization: 'all',
  relationTargetIds: [],
  relationParentId: null,
  relationKindsByTarget: {},
  entityRelationQuery: '',
  entityRelationType: 'all',
  entityRelationOrganization: 'all',
  entityRelationTargetIds: [],
  bookPage: 0,
  bookDocId: null,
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
  updateInstalling: false,
  onboarding: (() => { try { return localStorage.getItem(ONBOARDING_KEY) !== '1'; } catch (error) { return true; } })(),
  onboardStep: 0,
  accountOpen: false,
  settingsFrom: 'write',
  contextOpen: false,
  communityServer: (() => { try { return localStorage.getItem('muse-loom/community-server') || ''; } catch (error) { return ''; } })(),
  cloudToken: (() => { try { return localStorage.getItem('muse-loom/cloud-token') || ''; } catch (error) { return ''; } })(),
  account: null,
  cloudResult: '',
  lastSaveOk: true,
  moreOpen: false,
  addingEntity: false,
  cloudAdvanced: false,
  editorFontSize: loadFontSize(EDITOR_FONT_KEY),
  previewFontSize: loadFontSize(PREVIEW_FONT_KEY),
  recognitionOpen: false,
  recognitionDocId: null,
  recognitionProposals: [],
  importOpen: false,
  importDraft: null,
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

function savedLabel(iso) {
  const date = new Date(iso || Date.now());
  if (!Number.isFinite(date.getTime())) return '等待输入';
  return '已保存 ' + date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

function pageHeader(title, subtitle, ...actions) {
  return el(
    'div',
    { class: 'page-head' },
    el('div', { class: 'page-head-copy' }, el('h1', {}, title), subtitle ? el('p', {}, subtitle) : null),
    ...actions,
  );
}

function cardGrid(nodes) {
  return el('div', { class: 'content-grid' }, ...nodes);
}

function downloadTextFile(text, filename, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function nativeFileBridge() {
  try {
    return window.MuseLoomNative && window.MuseLoomNative.supportsFileTransfer() ? window.MuseLoomNative : null;
  } catch (error) {
    return null;
  }
}

function desktopUpdateBridge() {
  const bridge = window.MuseLoomDesktop;
  return bridge && typeof bridge.getUpdateContext === 'function' && typeof bridge.installUpdate === 'function' ? bridge : null;
}

function exportJsonData() {
  const text = exportAsJson(state.data);
  const filename = 'muse-loom-' + new Date().toISOString().slice(0, 10) + '.json';
  const bridge = nativeFileBridge();
  if (bridge) {
    try {
      bridge.exportText(text, filename);
      toast('请选择备份保存位置');
      return;
    } catch (error) {
      // Fall through to browser download.
    }
  }
  try {
    downloadTextFile(text, filename, 'application/json;charset=utf-8');
    toast('已导出 JSON');
  } catch (error) {
    toast('下载未启动，请在设置中使用「复制 JSON」');
  }
}

async function copyJsonData() {
  const text = exportAsJson(state.data);
  try {
    await navigator.clipboard.writeText(text);
    toast('项目 JSON 已复制');
    return;
  } catch (error) {
    // Fall through for WebViews without clipboard permission.
  }
  const area = el('textarea', { style: 'position:fixed;left:-9999px' });
  area.value = text;
  document.body.append(area);
  area.select();
  try {
    document.execCommand('copy');
    toast('项目 JSON 已复制');
  } catch (error) {
    toast('复制失败，请改用导出到文件夹');
  }
  area.remove();
}

function importJsonFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => importJsonText(String(reader.result));
  reader.readAsText(file);
}

function importJsonText(text) {
  let parsed;
  try {
    parsed = JSON.parse(String(text || ''));
  } catch (error) {
    toast('不是合法的 JSON');
    return false;
  }
  const result = validateImport(parsed);
  if (!result.ok) {
    toast('导入失败：' + result.error);
    return false;
  }
  state.data = result.data;
  saveData();
  state.detail = null;
  state.moreOpen = false;
  render();
  toast('已导入');
  return true;
}

function importJsonNative() {
  const bridge = nativeFileBridge();
  if (!bridge) {
    toast('当前环境不支持系统文件选择器');
    return;
  }
  bridge.importText();
}

window.__MUSE_LOOM_IMPORT__ = importJsonText;
window.__MUSE_LOOM_UPDATE_STATUS__ = (status, message) => {
  state.updateInstalling = status === 'downloading';
  if (status === 'error' || status === 'permission' || status === 'installing') {
    state.updateInstalling = false;
    render();
  }
  if (message) toast(message);
};

function fileImportButton(id, label, onFile, className = 'btn', accept = 'application/json,.json') {
  return el(
    'label',
    {
      class: className,
      role: className.indexOf('menu-item') >= 0 ? 'menuitem' : null,
      tabindex: className.indexOf('menu-item') >= 0 ? '0' : null,
      style: 'position:relative;overflow:hidden',
    },
    label,
    el('input', {
      id,
      type: 'file',
      accept,
      style: 'position:absolute;inset:0;opacity:0;cursor:pointer',
      onchange: (event) => {
        onFile(event.target.files && event.target.files[0]);
        event.target.value = '';
      },
    }),
  );
}

function closeDocumentImport() {
  state.importOpen = false;
  state.importDraft = null;
  const root = document.getElementById('import-root');
  if (root) root.replaceChildren();
}

async function beginDocumentImport(file) {
  if (!file) return;
  try {
    const imported = await readImportedDocument(file);
    state.importDraft = Object.assign({ indent: false }, imported);
    state.importOpen = true;
    renderDocumentImport();
  } catch (error) {
    toast('导入失败：' + (error && error.message ? error.message : '无法读取文件'));
  }
}

function renderDocumentImport() {
  let root = document.getElementById('import-root');
  if (!root) {
    root = el('div', { id: 'import-root' });
    document.body.append(root);
  }
  if (!state.importOpen || !state.importDraft) {
    root.replaceChildren();
    return;
  }
  const draft = state.importDraft;
  const folderOptions = foldersOf(state.data);
  root.replaceChildren(
    el('div', { class: 'sheet-backdrop', onclick: closeDocumentImport },
      el('div', { class: 'sheet import-sheet', onclick: (event) => event.stopPropagation() },
        el('div', { class: 'row' },
          el('h2', { class: 'grow' }, '导入文本文档'),
          el('button', { class: 'btn ghost icon-btn', type: 'button', 'aria-label': '关闭', onclick: closeDocumentImport }, '×'),
        ),
        el('p', { class: 'meta' }, (draft.extension === 'docx' ? 'DOCX' : 'TXT') + ' · ' + (draft.body.replace(/\s/g, '').length) + ' 字'),
        el('label', { class: 'field' }, el('span', {}, '文档名'),
          el('input', {
            id: 'import-doc-title',
            value: draft.title,
            oninput: (event) => { draft.title = event.target.value; },
          }),
        ),
        el('label', { class: 'field' }, el('span', {}, '文件夹'),
          el('select', { id: 'import-doc-folder' },
            el('option', { value: '' }, '未分类'),
            ...folderOptions.map((folder) => el('option', { value: folder.id }, folder.name)),
          ),
        ),
        el('label', { class: 'checkbox-field' },
          el('input', {
            id: 'import-auto-indent',
            type: 'checkbox',
            checked: draft.indent ? '' : null,
            onchange: (event) => { draft.indent = event.target.checked; },
          }),
          el('span', {}, '自动为普通段落首行缩进两字'),
        ),
        el('div', { class: 'import-preview' }, draft.body.slice(0, 180) || '（空）'),
        el('div', { class: 'row wrap recognition-actions' },
          el('span', { class: 'grow meta' }, '确认前不会写入项目数据'),
          el('button', { class: 'btn', type: 'button', onclick: closeDocumentImport }, '取消'),
          el('button', {
            class: 'btn primary',
            type: 'button',
            onclick: () => {
              const title = String(document.getElementById('import-doc-title').value || '').trim();
              if (!title) {
                toast('先填写文档名');
                return;
              }
              const folderId = document.getElementById('import-doc-folder').value || null;
              const body = draft.indent ? applyParagraphIndent(draft.body) : draft.body;
              closeDocumentImport();
              createDoc(folderId, { title, body });
              toast('已导入文档');
            },
          }, '创建文档'),
        ),
      ),
    ),
  );
}

function openRecognition(doc) {
  const existingEntities = alive(state.data.entities);
  const proposals = inferEntitiesFromText(doc.body || '').map((candidate) => {
    const existingEntity = existingEntities.find((entity) =>
      [entity.name].concat(entity.aliases || []).some((name) => String(name).trim() === candidate.name),
    ) || null;
    return Object.assign({ selected: true, existingEntity }, candidate);
  });
  state.recognitionDocId = doc.id;
  state.recognitionProposals = proposals;
  state.recognitionOpen = true;
  renderRecognitionSheet();
  if (!proposals.length) toast('没有发现可新增的实体候选');
}

function closeRecognition() {
  state.recognitionOpen = false;
  state.recognitionProposals = [];
  renderRecognitionSheet();
}

function renderRecognitionSheet() {
  let root = document.getElementById('recognition-root');
  if (!root) {
    root = el('div', { id: 'recognition-root' });
    document.body.append(root);
  }
  if (!state.recognitionOpen) {
    root.replaceChildren();
    return;
  }
  const doc = findDoc(state.recognitionDocId);
  const selected = state.recognitionProposals.filter((proposal) => proposal.selected);
  const existingCount = state.recognitionProposals.filter((proposal) => proposal.existingEntity).length;
  root.replaceChildren(
    el('div', { class: 'sheet-backdrop', onclick: closeRecognition },
      el('div', { class: 'sheet recognition-sheet', onclick: (event) => event.stopPropagation() },
        el('div', { class: 'row' },
          el('h2', { class: 'grow' }, '文档识别'),
          el('button', { class: 'btn ghost icon-btn', type: 'button', 'aria-label': '关闭', onclick: closeRecognition }, '×'),
        ),
        el('p', { class: 'meta' }, (doc ? '来源：' + (doc.title || '未命名文档') + ' · ' : '') + '识别到 ' + state.recognitionProposals.length + ' 个候选；' + (existingCount ? existingCount + ' 个已存在，只需确认对应，不会重复创建。' : '请核对名称和类型后再添加。')),
        state.recognitionProposals.length
          ? el('div', { class: 'recognition-list' },
              ...state.recognitionProposals.map((proposal, index) =>
                el('div', {
                  class: 'recognition-row',
                  title: proposal.evidence || '来自正文上下文',
                },
                  el('label', { class: 'recognition-select' },
                    el('input', {
                      type: 'checkbox',
                      checked: proposal.selected ? '' : null,
                      'aria-label': '选择 ' + proposal.name,
                      onchange: (event) => { proposal.selected = event.target.checked; renderRecognitionSheet(); },
                    }),
                  ),
                  el('input', {
                    class: 'recognition-name',
                    id: 'recognition-name-' + index,
                    value: proposal.name,
                    readonly: proposal.existingEntity ? '' : null,
                    'aria-label': '实体名称',
                    oninput: (event) => { proposal.name = event.target.value; },
                  }),
                  el('select', {
                    class: 'recognition-type',
                    disabled: proposal.existingEntity ? '' : null,
                    'aria-label': '实体类型',
                    onchange: (event) => { proposal.type = event.target.value; },
                  }, ...TYPE_KEYS.map((key) => el('option', {
                    value: key,
                    selected: proposal.type === key ? '' : null,
                  }, TYPES[key].label))),
                  proposal.existingEntity
                    ? el('span', {
                        class: 'badge-type recognition-existing',
                        title: '对应已有实体：' + proposal.existingEntity.name,
                      }, '已存在')
                    : el('span', {
                        class: 'badge-type recognition-confidence',
                        title: proposal.confidence >= 0.9 ? '高可信' : proposal.confidence >= 0.8 ? '待核对' : '低可信',
                      }, proposal.confidence >= 0.9 ? '高' : proposal.confidence >= 0.8 ? '待核' : '低'),
                )),
            )
          : el('div', { class: 'empty' }, el('b', {}, '没有可新增的候选'), el('p', {}, '可能是正文较短，或候选已存在于设定中。')),
        el('div', { class: 'row wrap recognition-actions' },
          el('span', { class: 'grow meta' }, '已选 ' + selected.length + ' 个'),
          el('button', { class: 'btn', type: 'button', onclick: closeRecognition }, '取消'),
          el('button', {
            class: 'btn primary',
            type: 'button',
            disabled: selected.length ? null : '',
            onclick: () => {
              const currentEntities = alive(state.data.entities);
              const confirmedExisting = selected.filter((proposal) => proposal.existingEntity && currentEntities.some((entity) => entity.id === proposal.existingEntity.id));
              const existing = new Set(currentEntities.flatMap((entity) => [entity.name].concat(entity.aliases || [])));
              const chosen = selected
                .filter((proposal) => !proposal.existingEntity)
                .map((proposal) => Object.assign({}, proposal, { name: String(proposal.name || '').trim() }))
                .filter((proposal) => proposal.name && !existing.has(proposal.name))
                .filter((proposal) => {
                  if (existing.has(proposal.name)) return false;
                  existing.add(proposal.name);
                  return true;
                });
              if (!chosen.length && !confirmedExisting.length) {
                toast('请至少确认一个实体');
                return;
              }
              if (chosen.length) {
                mutate((data) => {
                  for (const proposal of chosen) {
                    data.entities.push({
                      id: uid('ent'),
                      type: proposal.type,
                      name: proposal.name,
                      aliases: [],
                      summary: doc ? '识别自《' + (doc.title || '未命名文档') + '》' : '',
                      profile: {},
                      attributes: {},
                      scope: { level: 'world' },
                      importance: 0.5,
                      createdAt: nowIso(),
                    });
                  }
                });
              }
              closeRecognition();
              state.route = 'codex';
              state.detail = null;
              render();
              toast((chosen.length ? '已添加 ' + chosen.length + ' 个实体' : '') + (chosen.length && confirmedExisting.length ? '；' : '') + (confirmedExisting.length ? '已确认 ' + confirmedExisting.length + ' 个已有实体对应' : ''));
            },
          }, selected.every((proposal) => proposal.existingEntity) ? '确认实体对应' : '确认并添加'),
        ),
      ),
    ),
  );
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

function createDoc(folderId, options = {}) {
  const id = uid('doc');
  mutate((data) => {
    data.docs.push({
      id,
      title: options.title || '未命名文档',
      body: options.body || '',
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
  state.addingEntity = false;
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
      at: { kind: 'point', start: draft.at || 'world:0001-01-01', precision: 'day' },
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

function addCustomRelationKind(fromType, toType, kind) {
  const key = relationPairKey(fromType, toType);
  mutate((data) => {
    if (!data.relationKinds || typeof data.relationKinds !== 'object') data.relationKinds = {};
    const list = Array.isArray(data.relationKinds[key]) ? data.relationKinds[key].slice() : [];
    if (list.indexOf(kind) < 0) list.push(kind);
    data.relationKinds[key] = list;
  });
}

function promptCustomRelation(fromType, toType, onAdded) {
  const label = (TYPES[fromType] || TYPES.concept).label + ' ↔ ' + (TYPES[toType] || TYPES.concept).label;
  const value = window.prompt('自定义关系类型（' + label + '）');
  if (!value || !value.trim()) return;
  const kind = value.trim().slice(0, 20);
  addCustomRelationKind(fromType, toType, kind);
  toast('已添加自定义关系：' + kind);
  if (onAdded) onAdded(kind);
}

function createRelationBatch(from, targets, kind) {
  if (!from) {
    toast('先选择起点实体');
    return;
  }
  if (!targets.length) {
    toast('至少选择一个目标实体');
    return;
  }
  const result = addRelations(state.data, from, targets, kind);
  state.data = result.data;
  saveData();
  toast(result.added ? '已添加 ' + result.added + ' 条关系' : '没有可新增的关系（可能已存在或类型不匹配）');
  render();
}

function createRelationDrafts(from, targetIds, kindsByTarget) {
  if (!from) {
    toast('先选择父实体');
    return;
  }
  if (!targetIds.length) {
    toast('至少选择一个子实体');
    return;
  }
  const result = addRelationAssignments(
    state.data,
    from,
    targetIds.map((to) => ({ to, kind: kindsByTarget[to] })),
  );
  state.data = result.data;
  saveData();
  toast(result.added ? '已建立 ' + result.added + ' 条关系' : '没有可新增的关系（可能已存在或类型不匹配）');
  state.relationTargetIds = [];
  state.relationKindsByTarget = {};
  render();
}

function linkedToOrganization(entityId, organizationId) {
  return relationsOf(state.data, entityId).some((relation) => {
    const otherId = relation.from === entityId ? relation.to : relation.from;
    const other = findEntity(otherId);
    return other && other.type === 'organization' && other.id === organizationId;
  });
}

function entityMatchesFilter(entity, query, type, organization) {
  const needle = String(query || '').trim().toLowerCase();
  if (type !== 'all' && entity.type !== type) return false;
  if (organization !== 'all' && !linkedToOrganization(entity.id, organization)) return false;
  if (!needle) return true;
  return [entity.name].concat(entity.aliases || []).some((value) => String(value || '').toLowerCase().indexOf(needle) >= 0);
}

function commonRelationKinds(fromType, targetIds) {
  const targets = targetIds.map(findEntity).filter(Boolean);
  if (!targets.length) return [];
  return targets
    .map((target) => relationKindsFor(state.data, fromType, target.type))
    .reduce((common, kinds) => common.filter((kind) => kinds.indexOf(kind) >= 0));
}

function defaultRelationKind(fromType, toType) {
  const kinds = relationKindsFor(state.data, fromType, toType);
  return kinds.indexOf('隶属') >= 0 ? '隶属' : kinds[0] || '关联';
}

function relationTargetPicker(candidates, selectedIds, onToggle) {
  return el(
    'div',
    { class: 'target-picker', role: 'group', 'aria-label': '目标实体' },
    ...candidates.map((entity) => el(
      'label',
      { class: 'target-option' },
      el('input', {
        type: 'checkbox',
        value: entity.id,
        checked: selectedIds.indexOf(entity.id) >= 0 ? '' : null,
        onchange: (event) => onToggle(entity.id, event.target.checked),
      }),
      typeIcon(entity.type, 16),
      el('span', { class: 'name' }, entity.name),
      el('span', { class: 'badge-type' }, (TYPES[entity.type] || TYPES.concept).label),
    )),
    candidates.length ? null : el('p', { class: 'meta' }, '没有符合筛选条件的实体。'),
  );
}

function entityFilterControls(prefix, filterQuery, filterType, filterOrganization, filterKeys) {
  const organizations = alive(state.data.entities).filter((entity) => entity.type === 'organization');
  const update = (value, key) => {
    state[key] = value;
    const input = document.getElementById(prefix + '-query');
    state.lastFocusId = prefix + '-query';
    state.lastFocusCaret = input && typeof input.selectionStart === 'number' ? input.selectionStart : null;
    render();
  };
  return el(
    'div',
    { class: 'entity-filter' },
    el('input', {
      id: prefix + '-query',
      type: 'search',
      placeholder: '搜索名称或别名…',
      value: filterQuery,
      oninput: (event) => {
        update(event.target.value, filterKeys[0]);
      },
    }),
    el('select', {
      id: prefix + '-type',
      'aria-label': '按实体类型筛选',
      oninput: (event) => {
        state[filterKeys[1]] = event.target.value;
        state.lastFocusId = prefix + '-type';
        render();
      },
    },
      el('option', { value: 'all', selected: filterType === 'all' ? '' : null }, '全部类型'),
      ...TYPE_KEYS.map((key) => el('option', { value: key, selected: filterType === key ? '' : null }, TYPES[key].label)),
    ),
    organizations.length ? el('select', {
      id: prefix + '-organization',
      'aria-label': '按关联组织筛选',
      oninput: (event) => {
        state[filterKeys[2]] = event.target.value;
        state.lastFocusId = prefix + '-organization';
        render();
      },
    },
      el('option', { value: 'all', selected: filterOrganization === 'all' ? '' : null }, '全部组织'),
      ...organizations.map((organization) => el('option', {
        value: organization.id,
        selected: filterOrganization === organization.id ? '' : null,
      }, organization.name)),
    ) : null,
  );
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

const NAV_ITEMS = [
  ['write', '写作', '<path d="M4 20h4l10-10a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M13 6l3 3"/>'],
  ['codex', '设定', '<path d="M6 4h9l3 3v13H6z"/><path d="M15 4v3h3"/><path d="M9 12h6M9 16h4"/>'],
  ['rel', '关系', '<circle cx="6" cy="12" r="2.2"/><circle cx="18" cy="6" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M8.1 11.1l7.8-4M8.1 12.9l7.8 4"/>'],
  ['timeline', '编年', '<path d="M5 4v16"/><circle cx="5" cy="9" r="1.6"/><circle cx="5" cy="16" r="1.6"/><path d="M9 9h10M9 16h7"/>'],
];

function navIcon(path, size = 20) {
  return '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>';
}

function renderTabs() {
  const tabs = document.getElementById('tabs');
  tabs.replaceChildren(
    ...NAV_ITEMS.map(([key, label, path]) =>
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
          html: navIcon(path, 22),
        }),
        el('span', {}, label),
      ),
    ),
  );
}

function renderSideNav() {
  const nav = document.getElementById('side-nav');
  if (!nav) return;
  const go = (route) => {
    state.route = route;
    state.detail = null;
    state.query = '';
    state.moreOpen = false;
    render();
  };
  nav.replaceChildren(
    el('div', { class: 'side-brand' },
      el('span', { class: 'side-mark', 'aria-hidden': 'true' }, '织'),
      el('span', { class: 'side-brand-copy' }, el('b', {}, '织灵'), el('span', {}, '写作世界')),
    ),
    el('div', { class: 'side-section-label' }, '工作台'),
    ...NAV_ITEMS.map(([key, label, path]) =>
      el('button', {
        class: 'side-link',
        type: 'button',
        'aria-current': state.route === key ? 'page' : null,
        onclick: () => go(key),
      }, el('span', { class: 'side-link-icon', html: navIcon(path) }), el('span', {}, label)),
    ),
    el('div', { class: 'side-spacer' }),
    el('div', { class: 'side-section-label' }, '工具'),
    el('button', {
      class: 'side-link',
      type: 'button',
      'aria-current': state.route === 'settings' ? 'page' : null,
      onclick: () => {
        state.settingsFrom = state.route === 'settings' ? state.settingsFrom : state.route;
        go('settings');
      },
    }, el('span', { class: 'side-link-icon', html: navIcon('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>') }), el('span', {}, '设置')),
    el('button', {
      class: 'side-link',
      type: 'button',
      'aria-current': state.route === 'trash' ? 'page' : null,
      onclick: () => {
        state.trashFrom = state.route === 'trash' ? state.trashFrom : state.route;
        go('trash');
      },
    }, el('span', { class: 'side-link-icon', html: navIcon('<path d="M5 7h14M9 7V5h6v2M8 7l1 13h6l1-13"/>') }), el('span', {}, '回收站'), el('span', { class: 'side-count' }, String(trashItems(state.data).length))),
    el('p', { class: 'side-status' }, '本地保存 · 离线可用'),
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
        '把灵感、角色、地点、关系和编年放进同一个世界。',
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
      body: ['先建一篇文档，或者先建一个角色。之后随时能补。'],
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
              el('button', { class: 'btn', type: 'button', onclick: () => finishOnboarding('entity') }, '先建一个角色'),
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
    characters.length ? '角色：' + characters.slice(0, 12).join('、') : '',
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

function cloudBase() {
  return String(state.communityServer || '').replace(/\/+$/, '');
}

function cloudHeaders(extra) {
  const headers = Object.assign({}, extra || {});
  if (state.cloudToken) headers.authorization = 'Bearer ' + state.cloudToken;
  return headers;
}

async function cloudFetch(path, options) {
  const base = cloudBase();
  if (!base) throw new Error('先填写服务器地址');
  const response = await fetch(base + path, Object.assign({}, options, { headers: cloudHeaders(options && options.headers) }));
  let data = {};
  try {
    data = await response.json();
  } catch (error) {
    // empty body
  }
  if (!response.ok) throw new Error(data.error || 'HTTP ' + response.status);
  return data;
}

async function cloudAuth(mode) {
  const email = (document.getElementById('account-email') || {}).value || '';
  const password = (document.getElementById('account-password') || {}).value || '';
  try {
    const data = await cloudFetch('/api/auth/' + mode, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
    });
    state.cloudToken = data.token || '';
    state.account = { email: data.email, name: data.name || data.email };
    try { localStorage.setItem('muse-loom/cloud-token', state.cloudToken); } catch (error) {}
    renderAccountSheet();
    render();
    toast(mode === 'register' ? '注册成功，已登录' : '已登录');
  } catch (error) {
    toast('登录失败：' + error.message);
  }
}

async function cloudLogout() {
  try { await cloudFetch('/api/auth/logout', { method: 'POST' }); } catch (error) {}
  state.cloudToken = '';
  state.account = null;
  try { localStorage.removeItem('muse-loom/cloud-token'); } catch (error) {}
  renderAccountSheet();
  render();
  toast('已退出云端账号');
}

async function cloudUploadSnapshot() {
  if (!state.account) { state.accountOpen = true; renderAccountSheet(); toast('先登录云端账号'); return; }
  try {
    const name = (state.data.project && state.data.project.name) || '未命名世界';
    const data = await cloudFetch('/api/works', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: name,
        summary: alive(state.data.docs).length + ' 篇文档 · ' + alive(state.data.entities).length + ' 个设定',
        snapshot: exportAsJson(state.data),
        visibility: 'private',
      }),
    });
    state.cloudResult = '已上传作品 ' + data.id;
    toast('已上传到云端（私有）');
    render();
  } catch (error) {
    toast('上传失败：' + error.message);
  }
}

async function cloudUploadBackup() {
  if (!state.account) { state.accountOpen = true; renderAccountSheet(); toast('先登录云端账号'); return; }
  try {
    const blob = new Blob([exportAsJson(state.data)], { type: 'application/json' });
    const response = await fetch(cloudBase() + '/api/files', {
      method: 'POST',
      headers: cloudHeaders({ 'content-type': 'application/json', 'x-filename': encodeURIComponent('muse-loom-backup.json') }),
      body: blob,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'HTTP ' + response.status);
    state.cloudResult = '已上传备份文件 ' + data.id + '（' + Math.round(data.size / 1024) + ' KB）';
    toast('备份文件已上传');
    render();
  } catch (error) {
    toast('上传失败：' + error.message);
  }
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
  const connected = Boolean(state.communityServer);
  const body = state.account
    ? [
        el('p', { class: 'meta' }, '已登录：' + state.account.email),
        el('button', { class: 'btn', type: 'button', onclick: cloudLogout }, '退出登录'),
      ]
    : connected
      ? [
          el('p', { class: 'meta' }, '连接到：' + state.communityServer),
          el('input', { id: 'account-email', placeholder: '邮箱', autocomplete: 'email' }),
          el('input', { id: 'account-password', placeholder: '密码（至少 8 位）', type: 'password', autocomplete: 'current-password' }),
          el('div', { class: 'row' },
            el('button', { class: 'btn primary', type: 'button', onclick: () => cloudAuth('login') }, '登录'),
            el('button', { class: 'btn', type: 'button', onclick: () => cloudAuth('register') }, '注册'),
          ),
          el('p', { class: 'meta' }, '密码只发送到你的服务器；客户端不保存明文。'),
        ]
      : [
          el('p', { class: 'meta' }, '先在设置里填写你的服务器地址，登录/注册即可使用云端作品库。'),
        ];
  root.replaceChildren(
    el('div', { class: 'sheet-backdrop', onclick: () => { state.accountOpen = false; renderAccountSheet(); } },
      el('div', { class: 'sheet', onclick: (event) => event.stopPropagation() },
        el('div', { class: 'row' },
          el('h2', { class: 'grow' }, '账户与社区'),
          el('button', { class: 'btn ghost icon-btn', type: 'button', 'aria-label': '关闭', onclick: () => { state.accountOpen = false; renderAccountSheet(); } }, '×'),
        ),
        ...body,
        el('p', { class: 'meta', style: 'margin-top:10px' }, '云端只存你主动上传的作品快照/备份；本地数据不被改动。'),
      ),
    ),
  );
}

function renderSettings() {
  const themes = [['system', '跟随系统'], ['light', '浅色'], ['dark', '深色']];
  const hasNativeFiles = Boolean(nativeFileBridge());
  const cloudPanel = state.cloudAdvanced
    ? [
        el('p', { class: 'meta' }, state.account ? '已登录：' + state.account.email : '当前：本地模式（未登录）。'),
        el('input', {
          id: 'community-server',
          placeholder: '私人服务器地址，例如 https://cloud.example.com',
          value: state.communityServer,
          onchange: (input) => {
            state.communityServer = input.target.value.trim().replace(/\/+$/, '');
            try { localStorage.setItem('muse-loom/community-server', state.communityServer); } catch (error) {}
            toast(state.communityServer ? '服务器地址已保存' : '已清空服务器地址');
          },
        }),
        el('div', { class: 'row wrap settings-actions' },
          el('button', { class: 'btn', type: 'button', onclick: () => { state.accountOpen = true; renderAccountSheet(); } }, state.account ? '账户' : '登录 / 注册'),
          el('button', { class: 'btn', type: 'button', onclick: () => cloudFetch('/api/health').then((data) => toast('服务器可用：' + (data.service || 'ok'))).catch((error) => toast('连接失败：' + error.message)) }, '连接测试'),
          el('button', { class: 'btn', type: 'button', onclick: copyShareSummary }, '复制分享文案'),
        ),
        el('div', { class: 'row wrap settings-actions' },
          el('button', { class: 'btn', type: 'button', onclick: cloudUploadSnapshot }, '上传世界快照'),
          el('button', { class: 'btn', type: 'button', onclick: cloudUploadBackup }, '上传备份文件'),
        ),
        state.cloudResult ? el('p', { class: 'meta' }, state.cloudResult) : null,
        el('p', { class: 'meta' }, '只有在这里主动登录或上传时，才会连接你填写的服务器；本地数据不会被改动。'),
      ]
    : [el('p', { class: 'meta' }, '可选功能。默认全部数据留在本机，不会连接云端。')];

  return [
    backBar('设置', () => {
      state.route = state.settingsFrom || 'write';
      render();
    }),
    el('div', { class: 'card' },
      el('div', { class: 'section-title' }, el('span', {}, '外观')),
      el('div', { class: 'chips' },
        ...themes.map(([key, label]) => el('button', {
          class: 'chip',
          type: 'button',
          'aria-pressed': state.theme === key ? 'true' : 'false',
          onclick: () => setTheme(key),
        }, label)),
      ),
      el('div', { class: 'font-setting' },
        el('label', { class: 'field' },
          el('span', { class: 'row' }, el('span', { class: 'grow' }, '编辑字号'), el('output', { id: 'editor-font-value' }, state.editorFontSize + ' px')),
          el('input', {
            id: 'editor-font-size',
            type: 'range',
            min: '14',
            max: '26',
            step: '1',
            value: String(state.editorFontSize),
            oninput: (event) => {
              setFontSize('editor', event.target.value);
              document.getElementById('editor-font-value').textContent = state.editorFontSize + ' px';
            },
          }),
        ),
        el('label', { class: 'field' },
          el('span', { class: 'row' }, el('span', { class: 'grow' }, '预览字号'), el('output', { id: 'preview-font-value' }, state.previewFontSize + ' px')),
          el('input', {
            id: 'preview-font-size',
            type: 'range',
            min: '14',
            max: '26',
            step: '1',
            value: String(state.previewFontSize),
            oninput: (event) => {
              setFontSize('preview', event.target.value);
              document.getElementById('preview-font-value').textContent = state.previewFontSize + ' px';
            },
          }),
        ),
      ),
    ),
    el('div', { class: 'card' },
      el('div', { class: 'section-title' }, el('span', {}, '数据')),
      el('div', { class: 'row wrap settings-actions' },
        el('button', { class: 'btn primary', type: 'button', onclick: exportJsonData }, '导出 JSON'),
        el('button', { class: 'btn', type: 'button', onclick: copyJsonData }, '复制 JSON'),
        hasNativeFiles
          ? el('button', { class: 'btn', type: 'button', onclick: importJsonNative }, '从文件恢复')
          : fileImportButton('settings-import-json', '导入 JSON', importJsonFile),
        el('button', { class: 'btn', type: 'button', onclick: exportVault }, '导出到文件夹'),
        el('button', { class: 'btn', type: 'button', onclick: importVault }, '从文件夹导入'),
      ),
      el('p', { class: 'meta' }, '数据保存在当前设备的 localStorage；换设备或升级前建议先导出备份。'),
    ),
    el('div', { class: 'card' },
      el('div', { class: 'section-title' }, el('span', {}, '版本与更新')),
      el('div', { class: 'row' },
        el('span', { class: 'meta' }, '当前 v' + APP_VERSION),
        el('span', { class: 'grow' }),
        el('button', { class: 'btn', type: 'button', onclick: () => checkForUpdates(true) }, '检查更新'),
      ),
      state.updateInfo
        ? el('div', { class: 'update-box' },
            el('b', {}, '发现新版本 v' + state.updateInfo.latest),
            state.updateInfo.notes ? el('p', { class: 'meta' }, state.updateInfo.notes) : null,
            el('div', { class: 'row' },
              el('button', {
                class: 'btn primary',
                type: 'button',
                disabled: state.updateInstalling ? '' : null,
                onclick: openUpdate,
              }, state.updateInstalling ? '正在下载并安装…' : state.updateInfo.autoInstall ? '下载并安装更新' : '下载更新'),
              el('button', {
                class: 'btn',
                type: 'button',
                disabled: state.updateInstalling ? '' : null,
                onclick: () => { state.updateInfo = null; render(); },
              }, '稍后'),
            ),
          )
        : el('p', { class: 'meta' }, '更新不会清除本地数据；建议先导出 JSON 备份。'),
    ),
    el('div', { class: 'card' },
      el('div', { class: 'section-title' }, el('span', {}, '帮助与关于')),
      el('button', { class: 'btn ghost', type: 'button', onclick: startOnboarding }, '重新查看使用引导'),
      el('button', { class: 'btn ghost', type: 'button', style: 'margin-top:6px', onclick: () => window.open('https://github.com/K0me1j1Fan/muse-loom', '_blank') }, 'GitHub 项目主页'),
      el('p', { class: 'meta', style: 'margin-top:8px' }, '本地优先、无遥测。更新检查只读取项目版本清单。'),
    ),
    el('div', { class: 'card advanced-card' },
      el('div', { class: 'section-title' }, el('span', {}, '高级选项'), el('span', { class: 'spacer' }), el('span', { class: 'badge-type' }, '可选')),
      el('button', {
        class: 'btn ghost advanced-toggle',
        type: 'button',
        'aria-expanded': state.cloudAdvanced ? 'true' : 'false',
        onclick: () => { state.cloudAdvanced = !state.cloudAdvanced; render(); },
      }, state.cloudAdvanced ? '收起账户与云端' : '展开账户与云端'),
      ...cloudPanel,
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

const ROOM_ICONS = {
  write: '<path d="M4 20h4l10-10a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M13 6l3 3"/>',
  codex: '<path d="M6 4h9l3 3v13H6z"/><path d="M15 4v3h3"/><path d="M9 12h6M9 16h4"/>',
  rel: '<circle cx="6" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M8 7l3 9M16 7l-3 9M8 6h8"/>',
  timeline: '<path d="M5 4v16"/><circle cx="5" cy="8" r="1.7"/><circle cx="5" cy="15" r="1.7"/><path d="M9 8h10M9 15h7"/>',
  trash: '<path d="M5 7h14M9 7V5h6v2M8 7l1 13h6l1-13"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  star: '<path d="M12 3l2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.3 9.4l6-.9z"/>',
};

function roomNav(current) {
  const rooms = [
    ['写作间', 'write'],
    ['设定档案馆', 'codex'],
    ['关系会客厅', 'rel'],
    ['编年长廊', 'timeline'],
  ];
  return el(
    'div',
    { class: 'room-nav' },
    el('span', { class: 'meta' }, '其他房间'),
    ...rooms
      .filter(([, route]) => route !== current)
      .map(([name, route]) =>
        el('button', {
          class: 'chip',
          type: 'button',
          onclick: () => { state.route = route; state.detail = null; render(); },
        }, name),
      ),
  );
}

function openLobbyRoom(route, loose) {
  if (loose) state.codexFilter = 'loose';
  state.detail = null;
  state.route = route;
  render();
}

function renderLobby() {
  const data = state.data;
  const stats = {
    docs: alive(data.docs).length,
    entities: alive(data.entities).length,
    relations: alive(data.relations).length,
    events: alive(data.events).length,
    loose: alive(data.entities).filter((entity) => isLoose(state.data, entity)).length,
    trash: trashItems(data).length,
  };
  return [
    el('div', { class: 'lobby-head' },
      el('div', null,
        el('h1', {}, (data.project && data.project.name) || '织灵'),
        el('p', { class: 'meta' }, '点击房间进入；中央书桌上是正在写的书。'),
      ),
      el('div', { class: 'chips' },
        el('button', { class: 'chip', type: 'button', 'aria-pressed': state.lobbyStyle === 'euro' ? 'true' : 'false', onclick: () => { state.lobbyStyle = 'euro'; try { localStorage.setItem('muse-loom/lobby-style', 'euro'); } catch (error) {} render(); } }, '欧式'),
        el('button', { class: 'chip', type: 'button', 'aria-pressed': state.lobbyStyle === 'chinese' ? 'true' : 'false', onclick: () => { state.lobbyStyle = 'chinese'; try { localStorage.setItem('muse-loom/lobby-style', 'chinese'); } catch (error) {} render(); } }, '国风'),
      ),
    ),
    el('div', { class: 'lobby-scene', html: lobbyScene({ style: state.lobbyStyle, stats }) }),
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

  const newDocButton = el(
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
  );
  const importDocButton = fileImportButton(
    'doc-import-file',
    '导入文档',
    beginDocumentImport,
    'btn',
    '.txt,.docx,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  );
  const documentActions = el('div', { class: 'page-actions' }, newDocButton, importDocButton);

  return [
    pageHeader('写作', allDocs.length ? allDocs.length + ' 篇文档 · ' + folders.length + ' 个文件夹' : '从第一段开始，慢慢长出一个世界。', documentActions),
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
          'aria-label': '新建文件夹',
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
    docs.length
      ? cardGrid(docs.map((item) =>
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
        ))
      : el('div', { class: 'empty' }, el('b', {}, '还没有文档'), el('p', {}, '写下第一段。角色与地点可以稍后在「设定」里补。')),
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

function bookPageMetrics() {
  const mobile = window.matchMedia('(max-width: 760px)').matches;
  const view = document.getElementById('view');
  const viewWidth = view ? view.clientWidth : Math.min(760, window.innerWidth);
  const pageWidth = mobile ? Math.max(220, viewWidth - 44) : Math.max(240, (viewWidth - 60) / 2);
  const charsPerLine = Math.max(8, Math.floor((pageWidth - 44) / (state.editorFontSize * 0.95)));
  const contentHeight = mobile ? 420 : 520;
  const linesPerPage = Math.max(4, Math.floor(contentHeight / (state.editorFontSize * 1.9)));
  return { charsPerLine, linesPerPage };
}

function paginateBook(text) {
  const metrics = bookPageMetrics();
  return paginateTextByLayout(text, metrics.charsPerLine, metrics.linesPerPage);
}

function replaceBookPage(body, pageIndex, value) {
  const pages = paginateBook(body || '');
  const index = Math.min(Math.max(0, pageIndex), pages.length - 1);
  pages[index] = value;
  return pages.join('');
}

function renderEditor(doc) {
  const latestDoc = findDoc(doc.id) || doc;
  const chars = (latestDoc.body || '').replace(/\s/g, '').length;
  const updateSaveStatus = (bodyText) => {
    const stats = document.getElementById('doc-stats');
    if (!stats) return;
    const status = state.lastSaveOk ? savedLabel() : '保存失败';
    stats.textContent = String(bodyText || '').replace(/\s/g, '').length + ' 字 · ' + status;
  };
  const titleInput = el('input', {
    class: 'editor-title',
    id: 'doc-title',
    value: latestDoc.title,
    placeholder: '标题',
    oninput: (event) => {
      mutate((data) => {
        const target = data.docs.find((item) => item.id === doc.id);
        if (target) {
          target.title = event.target.value;
          target.updatedAt = nowIso();
        }
      });
      const coverTitle = document.querySelector('.page-cover-title');
      if (coverTitle) coverTitle.textContent = event.target.value || '未命名文档';
      const mobileTitle = document.querySelector('.mobile-cover b');
      if (mobileTitle) mobileTitle.textContent = event.target.value || '未命名文档';
      updateSaveStatus(latestDoc.body || '');
    },
  });
  const pages = paginateBook(latestDoc.body || '');
  if (state.bookDocId !== doc.id) {
    state.bookDocId = doc.id;
    state.bookPage = 0;
  }
  state.bookPage = Math.min(Math.max(0, state.bookPage), pages.length - 1);
  const pageIndex = state.bookPage;
  const pageText = pages[pageIndex] || '';
  const bodyInput = el('textarea', {
    class: 'editor-body page-editor',
    id: 'doc-body',
    value: pageText,
    placeholder: pageIndex === 0 ? '在这里写下第一页。' : '继续写这一页。',
    oninput: (event) => {
      let nextBody = latestDoc.body || '';
      mutate((data) => {
        const target = data.docs.find((item) => item.id === doc.id);
        if (target) {
          nextBody = replaceBookPage(target.body, pageIndex, event.target.value);
          target.body = nextBody;
          target.updatedAt = nowIso();
        }
      });
      updateSaveStatus(nextBody);
      const nextPageCount = paginateBook(nextBody).length;
      const pageTotal = document.getElementById('book-page-total');
      if (pageTotal) pageTotal.textContent = '第 ' + (pageIndex + 1) + ' / ' + nextPageCount + ' 页';
      const nextButton = document.getElementById('book-next');
      if (nextButton) nextButton.disabled = pageIndex >= nextPageCount - 1;
      if (state.contextOpen) {
        clearTimeout(renderEditor.contextTimer);
        renderEditor.contextTimer = setTimeout(() => refreshDocContext(doc), 450);
      }
    },
  });
  const preview = state.preview
    ? el('div', { class: 'preview page-preview', html: renderMarkdown(pageText) || '<p class="meta">这一页还空着。</p>' })
    : bodyInput;
  const cover = el('div', { class: 'page-cover' },
    el('span', { class: 'meta' }, '文档'),
    el('h2', { class: 'page-cover-title' }, latestDoc.title || '未命名文档'),
    el('div', { class: 'cover-rule' }),
    el('p', {}, '作者：未填写'),
    el('span', { class: 'meta' }, pages.length + ' 页'),
  );
  const leftPage = pageIndex === 0
    ? el('div', { class: 'book-page left book-cover-page' }, cover)
    : el('div', { class: 'book-page left' },
        el('div', { class: 'book-page-label' }, '第 ' + pageIndex + ' 页'),
        el('div', { class: 'book-page-body', html: renderMarkdown(pages[pageIndex - 1] || '') || '<p class="meta">这一页还空着。</p>' }),
      );
  const book = el(
    'div',
    { class: 'book' },
    leftPage,
    el(
      'div',
      { class: 'book-page right book-edit-page' },
      pageIndex === 0 ? el('div', { class: 'mobile-cover' },
        el('span', { class: 'meta' }, '文档'),
        el('b', {}, latestDoc.title || '未命名文档'),
        el('span', { class: 'meta' }, '作者：未填写'),
      ) : null,
      el('div', { class: 'book-page-label' }, '第 ' + (pageIndex + 1) + ' 页'),
      titleInput,
      preview,
    ),
  );
  const bookControls = el(
    'div',
    { class: 'book-controls' },
    el('button', {
      id: 'book-prev',
      class: 'btn ghost icon-btn',
      type: 'button',
      'aria-label': '上一页',
      disabled: pageIndex <= 0 ? '' : null,
      onclick: () => { state.bookPage = Math.max(0, pageIndex - 1); render(); },
    }, '‹'),
    el('span', { class: 'meta', id: 'book-page-total' }, '第 ' + (pageIndex + 1) + ' / ' + pages.length + ' 页'),
    el('button', {
      id: 'book-next',
      class: 'btn ghost icon-btn',
      type: 'button',
      'aria-label': '下一页',
      disabled: pageIndex >= pages.length - 1 ? '' : null,
      onclick: () => {
        const current = findDoc(doc.id) || doc;
        const latestPages = paginateBook(current.body || '');
        state.bookPage = Math.min(latestPages.length - 1, pageIndex + 1);
        render();
      },
    }, '›'),
  );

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
            const latest = findDoc(doc.id) || doc;
            if (!String(latest.body || '').trim()) {
              toast('文档还没有内容');
              return;
            }
            openRecognition(latest);
          },
        },
        '识别实体',
      ),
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
    el('div', { class: 'book-wrap' }, book, bookControls),
    el(
      'div',
      { class: 'editor-bar' },
      el('span', { id: 'doc-stats', role: 'status', 'aria-live': 'polite' }, chars + ' 字 · ' + savedLabel(doc.updatedAt)),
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
            const current = findDoc(doc.id) || doc;
            const blob = new Blob(['# ' + current.title + '\n\n' + (current.body || '') + '\n'], {
              type: 'text/markdown;charset=utf-8',
            });
            const url = URL.createObjectURL(blob);
            const anchor = el('a', { href: url, download: (current.title || '未命名文档') + '.md' });
            document.body.append(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            toast('已导出 ' + current.title + '.md');
          },
        },
        '导出 md',
      ),
      el('button', { class: 'btn danger', type: 'button', onclick: () => softDelete('doc', doc.id) }, '删除'),
    ),
    state.contextOpen ? renderDocContext(findDoc(doc.id) || doc) : null,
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

function selectUpdate(info, desktopContext) {
  if (desktopContext) {
    if (desktopContext.platform === 'linux') {
      if (desktopContext.installKind === 'appimage') {
        return {
          url: info.linuxAppImage || info.linux,
          sha256: info.linuxAppImageSha256 || '',
          kind: 'appimage',
          autoInstall: true,
        };
      }
      return {
        url: info.linuxDeb || info.page,
        sha256: info.linuxDebSha256 || '',
        kind: 'deb',
        autoInstall: true,
      };
    }
    if (desktopContext.platform === 'win32') {
      return { url: info.windows || info.page, sha256: info.windowsSha256 || '', kind: 'exe', autoInstall: true };
    }
  }
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return { url: info.android || info.page, sha256: info.androidSha256 || '', kind: 'apk', autoInstall: false };
  if (/Windows/i.test(ua)) return { url: info.windows || info.page, sha256: info.windowsSha256 || '', kind: 'exe', autoInstall: false };
  if (/Linux/i.test(ua)) return { url: info.linux || info.page, sha256: info.linuxSha256 || '', kind: 'appimage', autoInstall: false };
  return { url: info.page, sha256: '', kind: 'page', autoInstall: false };
}

async function checkForUpdates(manual) {
  try {
    const response = await fetch(UPDATE_INDEX + '?t=' + Date.now(), { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const info = await response.json();
    if (!info || !info.version) throw new Error('清单缺少版本号');
    if (compareVersions(info.version, APP_VERSION) > 0) {
      let desktopContext = null;
      try {
        if (desktopUpdateBridge()) desktopContext = await desktopUpdateBridge().getUpdateContext();
      } catch (error) {
        // Browser mode remains available when the desktop bridge is unavailable.
      }
      const selected = selectUpdate(info, desktopContext);
      state.updateInfo = {
        latest: info.version,
        notes: info.notes || '',
        url: selected.url,
        sha256: selected.sha256,
        kind: selected.kind,
        autoInstall: selected.autoInstall,
        page: info.page || '',
      };
      render();
      if (manual) toast('发现新版本 v' + info.version);
    } else {
      state.updateInfo = null;
      render();
      if (manual) toast('已是最新版本 v' + APP_VERSION);
    }
  } catch (error) {
    if (manual) toast('检查更新失败：' + (error && error.message ? error.message : '网络错误'));
  }
}

async function openUpdate() {
  if (!state.updateInfo || !state.updateInfo.url) return;
  if (state.updateInstalling) return;
  const url = state.updateInfo.url;
  const desktop = desktopUpdateBridge();
  const androidInstall = /Android/i.test(navigator.userAgent) && nativeFileBridge() && typeof nativeFileBridge().installUpdate === 'function';
  if ((desktop || androidInstall) && !/^[a-f0-9]{64}$/i.test(state.updateInfo.sha256 || '')) {
    toast('更新清单缺少 SHA-256 校验值，已停止自动安装');
    return;
  }
  if (desktop && state.updateInfo.autoInstall) {
    state.updateInstalling = true;
    render();
    toast('正在下载并校验更新，请稍候…');
    try {
      const result = await desktop.installUpdate({
        url,
        sha256: state.updateInfo.sha256,
        kind: state.updateInfo.kind,
      });
      if (!result || !result.ok) throw new Error(result && result.error ? result.error : '安装未启动');
    } catch (error) {
      state.updateInstalling = false;
      render();
      toast('更新失败：' + (error && error.message ? error.message : '未知错误'));
    }
    return;
  }
  if (androidInstall) {
    state.updateInstalling = true;
    render();
    toast('开始下载 APK…');
    nativeFileBridge().installUpdate(url, state.updateInfo.sha256 || '');
    return;
  }
  const bridge = nativeFileBridge();
  if (bridge && typeof bridge.openExternal === 'function') {
    try {
      bridge.openExternal(url);
      toast('正在打开下载页面');
      return;
    } catch (error) {
      toast('打开下载页面失败');
      return;
    }
  }
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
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

  const filters = [['all', '全部'], ...TYPE_KEYS.map((key) => [key, TYPES[key].label]), ['loose', '游离']];
  const query = state.query.trim().toLowerCase();
  const filterQuery = state.entityFilterQuery.trim().toLowerCase();
  const filterType = state.entityFilterType;
  const entities = visibleEntities(state.data, 'tl_main', state.showScene).filter((entity) => {
    if (state.codexFilter === 'loose') return isLoose(state.data, entity);
    if (state.codexFilter !== 'all' && entity.type !== state.codexFilter) return false;
    if (!entityMatchesFilter(entity, filterQuery, filterType, state.entityFilterOrganization)) return false;
    return !query || entity.name.toLowerCase().indexOf(query) >= 0;
  });

  const nameInput = el('input', { id: 'new-entity-name', placeholder: '新设定名称' });
  const typeSelect = el(
    'select',
    { id: 'new-entity-type' },
    ...TYPE_KEYS.map((key) => el('option', { value: key }, TYPES[key].label)),
  );
  const entityForm = state.addingEntity
    ? el(
        'div',
        { class: 'card entity-form' },
        el('div', { class: 'row' }, nameInput, typeSelect),
        el(
          'div',
          { class: 'row', style: 'margin-top:8px' },
          el('span', { class: 'grow meta' }, '创建后进入整页设定'),
          el('button', { class: 'btn ghost', type: 'button', onclick: () => { state.addingEntity = false; render(); } }, '取消'),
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
      )
    : null;

  return [
    pageHeader(
      '设定',
      entities.length + ' 个设定 · 角色、地点、物品、组织与概念',
      el('button', {
        class: 'btn primary',
        type: 'button',
        'aria-expanded': state.addingEntity ? 'true' : 'false',
        onclick: () => { state.addingEntity = !state.addingEntity; render(); },
      }, state.addingEntity ? '收起' : '＋ 新设定'),
    ),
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
    entityFilterControls(
      'codex-filter',
      state.entityFilterQuery,
      state.entityFilterType,
      state.entityFilterOrganization,
      ['entityFilterQuery', 'entityFilterType', 'entityFilterOrganization'],
    ),
    entityForm,
    entities.length
      ? cardGrid(entities.map((entity) =>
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
        ))
      : el('div', { class: 'empty' }, el('b', {}, '这里还没有设定'), el('p', {}, '角色、物品、地点、组织、概念都会出现在这里。')),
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

  const candidates = alive(state.data.entities).filter((item) => item.id !== entity.id);
  const filteredCandidates = candidates.filter((item) => entityMatchesFilter(
    item,
    state.entityRelationQuery,
    state.entityRelationType,
    state.entityRelationOrganization,
  ));
  const kindSelect = el('select', { id: 'rel-kind' });
  const selectedCount = el('span', { class: 'meta' }, '已选 ' + state.entityRelationTargetIds.length + ' 个');

  function syncKinds(selected) {
    const kinds = commonRelationKinds(entity.type, state.entityRelationTargetIds);
    if (!kinds.length) {
      kindSelect.replaceChildren();
      return;
    }
    kindSelect.replaceChildren(...kinds.map((kind) => el('option', { value: kind }, kind)));
    kindSelect.value = selected && kinds.indexOf(selected) >= 0 ? selected : kinds[0];
  }
  function toggleTarget(id, checked) {
    const current = state.entityRelationTargetIds.filter((targetId) => targetId !== id);
    if (checked) current.push(id);
    state.entityRelationTargetIds = current;
    selectedCount.textContent = '已选 ' + current.length + ' 个';
    syncKinds();
  }
  syncKinds();

  const relationForm = el(
    'div',
    { class: 'card' },
    el('div', { class: 'row' }, el('span', { class: 'grow' }, '添加关系'), el('span', { class: 'meta' }, String(relations.length) + ' 条'), selectedCount),
    candidates.length
      ? el(
          'div',
          { style: 'margin-top:8px' },
          entityFilterControls(
            'entity-relation',
            state.entityRelationQuery,
            state.entityRelationType,
            state.entityRelationOrganization,
            ['entityRelationQuery', 'entityRelationType', 'entityRelationOrganization'],
          ),
          relationTargetPicker(filteredCandidates, state.entityRelationTargetIds, toggleTarget),
          el('div', { class: 'row wrap', style: 'margin-top:8px' },
            kindSelect,
            el('button', {
              class: 'btn icon-btn',
              type: 'button',
              title: '自定义关系类型',
              'aria-label': '自定义关系类型',
              onclick: () => {
                const target = findEntity(state.entityRelationTargetIds[0]);
                if (!target) return;
                promptCustomRelation(entity.type, target.type, (kind) => syncKinds(kind));
              },
            }, '＋'),
            el('button', {
              class: 'btn primary',
              type: 'button',
              'aria-label': '添加关系',
              html: ADD_RELATION_ICON,
              onclick: () => createRelationBatch(entity.id, state.entityRelationTargetIds, kindSelect.value),
            }),
          ),
        )
      : el('div', { class: 'meta', style: 'margin-top:8px' }, '先创建另一个实体，才能建立关系。'),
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
  const header = pageHeader(
    '关系',
    entities.length + ' 个实体 · ' + alive(state.data.relations).length + ' 条关系',
  );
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
      header,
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
      header,
      toggle,
      el('div', { class: 'empty' }, el('b', {}, '还没有节点'), el('p', {}, '先去「设定」创建两个实体，再回来看关系图。')),
    ];
  }

  const relations = alive(state.data.relations);
  const nameOf = (id) => {
    const entity = entities.find((item) => item.id === id);
    return entity ? entity.name : '未命名占位';
  };

  const sources = entities.filter((entity) => entityMatchesFilter(
    entity,
    state.relationSourceQuery,
    state.relationSourceType,
    state.relationSourceOrganization,
  ));
  const targets = entities.filter((entity) => entityMatchesFilter(
    entity,
    state.relationTargetQuery,
    state.relationTargetType,
    state.relationTargetOrganization,
  ));
  const nextParent = sources.find((entity) => entity.id === state.relationParentId) || sources[0] || null;
  if (state.relationParentId !== (nextParent && nextParent.id)) {
    state.relationParentId = nextParent && nextParent.id;
    state.relationTargetIds = [];
    state.relationKindsByTarget = {};
  }
  const parent = nextParent;
  const childCandidates = targets.filter((entity) => !parent || entity.id !== parent.id);
  const fromSelect = el(
    'select',
    {
      id: 'new-rel-from',
      onchange: () => {
        state.relationParentId = fromSelect.value || null;
        state.relationTargetIds = [];
        state.relationKindsByTarget = {};
        render();
      },
    },
    ...sources.map((entity) => el('option', {
      value: entity.id,
      selected: parent && parent.id === entity.id ? '' : null,
    }, entity.name)),
  );
  const selectedCount = el('span', { class: 'meta' }, '已选 ' + state.relationTargetIds.length + ' 个');
  const selectedChildren = state.relationTargetIds.map(findEntity).filter(Boolean);
  const sameChildType = selectedChildren.length > 0 && selectedChildren.every((entity) => entity.type === selectedChildren[0].type);
  const batchKinds = parent && sameChildType ? relationKindsFor(state.data, parent.type, selectedChildren[0].type) : [];

  function toggleTarget(id, checked) {
    const current = state.relationTargetIds.filter((targetId) => targetId !== id);
    if (checked) {
      current.push(id);
      const child = findEntity(id);
      if (parent && child) state.relationKindsByTarget[id] = defaultRelationKind(parent.type, child.type);
    } else {
      delete state.relationKindsByTarget[id];
    }
    state.relationTargetIds = current;
    selectedCount.textContent = '已选 ' + current.length + ' 个';
    render();
  }

  const confirmationRows = selectedChildren.map((child) => {
    const kinds = parent ? relationKindsFor(state.data, parent.type, child.type) : [];
    const currentKind = kinds.indexOf(state.relationKindsByTarget[child.id]) >= 0
      ? state.relationKindsByTarget[child.id]
      : kinds[0] || '关联';
    state.relationKindsByTarget[child.id] = currentKind;
    return el('div', { class: 'relation-confirm-row' },
      el('div', { class: 'relation-confirm-name' },
        typeIcon(child.type, 18),
        el('span', { class: 'grow' }, child.name),
        el('span', { class: 'badge-type' }, (TYPES[child.type] || TYPES.concept).label),
      ),
      el('select', {
        class: 'relation-confirm-kind',
        'aria-label': '设置 ' + child.name + ' 的关系',
        onchange: (event) => { state.relationKindsByTarget[child.id] = event.target.value; },
      }, ...kinds.map((kind) => el('option', {
        value: kind,
        selected: kind === currentKind ? '' : null,
      }, kind))),
    );
  });

  const confirmation = selectedChildren.length
    ? el('div', { class: 'relation-confirm-panel' },
        el('div', { class: 'section-title' }, el('span', {}, '关系确认'), el('span', { class: 'spacer' }), el('span', { class: 'meta' }, '逐项可改')),
        sameChildType
          ? el('div', { class: 'relation-batch-row' },
              el('span', { class: 'meta' }, '同类型子实体可统一设置：'),
              el('select', { id: 'relation-batch-kind' },
                ...batchKinds.map((kind) => el('option', { value: kind, selected: kind === defaultRelationKind(parent.type, selectedChildren[0].type) ? '' : null }, kind)),
              ),
              el('button', {
                class: 'btn',
                type: 'button',
                onclick: () => {
                  const value = document.getElementById('relation-batch-kind').value;
                  for (const child of selectedChildren) state.relationKindsByTarget[child.id] = value;
                  render();
                },
              }, '应用到所有子实体'),
            )
          : el('p', { class: 'meta' }, '子实体类型不同，请逐项确认关系。'),
        ...confirmationRows,
        el('div', { class: 'row wrap relation-confirm-actions' },
          parent ? el('span', { class: 'grow meta' }, '父实体：' + parent.name) : null,
          el('button', {
            class: 'btn primary',
            type: 'button',
            onclick: () => createRelationDrafts(parent && parent.id, state.relationTargetIds, state.relationKindsByTarget),
          }, '确认建立关系'),
        ),
      )
    : null;

  const addRelationForm = el(
    'div',
    { class: 'relation-workbench' },
    el('div', { class: 'relation-pane relation-parent-pane' },
      el('div', { class: 'section-title' }, el('span', {}, '父实体'), el('span', { class: 'spacer' }), el('span', { class: 'meta' }, parent ? parent.name : '未选择')),
      el('div', { class: 'relation-builder' },
        el('div', { class: 'field' }, el('span', {}, '选择父实体'),
        entityFilterControls(
          'relation-source',
          state.relationSourceQuery,
          state.relationSourceType,
          state.relationSourceOrganization,
          ['relationSourceQuery', 'relationSourceType', 'relationSourceOrganization'],
        ),
        fromSelect,
      ),
      ),
    ),
    el('div', { class: 'relation-pane relation-child-pane' },
      el('div', { class: 'section-title' }, el('span', {}, '子实体'), el('span', { class: 'spacer' }), selectedCount),
      el('div', { class: 'relation-builder' },
        el('div', { class: 'field' }, el('span', {}, '选择子实体'),
        entityFilterControls(
          'relation-target',
          state.relationTargetQuery,
          state.relationTargetType,
          state.relationTargetOrganization,
          ['relationTargetQuery', 'relationTargetType', 'relationTargetOrganization'],
        ),
        relationTargetPicker(childCandidates, state.relationTargetIds, toggleTarget),
      ),
      ),
    ),
    confirmation,
    el('div', { class: 'row wrap', style: 'margin-top:8px' },
      el('button', {
        class: 'btn icon-btn',
        type: 'button',
        title: '自定义关系类型',
        'aria-label': '自定义关系类型',
        onclick: () => {
          const from = parent;
          const to = selectedChildren[0];
          if (!from || !to) return;
          promptCustomRelation(from.type, to.type, (kind) => {
            for (const child of selectedChildren) {
              if (relationKindsFor(state.data, from.type, child.type).indexOf(kind) >= 0) state.relationKindsByTarget[child.id] = kind;
            }
            render();
          });
        },
      }, '＋'),
      el('span', { class: 'grow meta' }, '先定父实体，再选子实体；关系词按两端类型限制'),
    ),
  );

  return [
    header,
    toggle,
    addRelationForm,
    relations.length
      ? cardGrid(relations.map((rel) =>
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
        ))
      : el('div', { class: 'empty' }, el('b', {}, '还没有关系'), el('p', {}, '先建两个实体，再在这里连线。')),
  ];
}

function currentTimeline() {
  return (state.data.timelines || []).find((timeline) => timeline.id === 'tl_main') || { id: 'tl_main', name: '主线', eras: [] };
}

function patchTimeline(recipe) {
  mutate((data) => {
    const timeline = (data.timelines || []).find((item) => item.id === 'tl_main');
    if (timeline) recipe(timeline);
  });
}

function eraFor(eras, timeText) {
  const key = timeKey(timeText);
  let found = null;
  for (const era of (eras || []).slice().sort((a, b) => timeKey(a.start) - timeKey(b.start))) {
    if (timeKey(era.start) <= key) found = era;
  }
  return found;
}

function relatedNamesOf(event, entityId) {
  const ids = new Set();
  for (const participant of event.participants || []) if (participant !== entityId) ids.add(participant);
  for (const effect of event.effects || []) {
    if (effect.entityId && effect.entityId !== entityId) ids.add(effect.entityId);
    if (effect.from && effect.from !== entityId) ids.add(effect.from);
    if (effect.to && effect.to !== entityId) ids.add(effect.to);
  }
  return Array.from(ids)
    .map((id) => findEntity(id))
    .filter(Boolean)
    .map((entity) => entity.name);
}

function renderEntityTimeline(entity) {
  const timeline = currentTimeline();
  const events = entityEvents(state.data, entity.id).filter((event) => event.timelineId === 'tl_main');
  const related = alive(state.data.relations)
    .filter((rel) => rel.from === entity.id || rel.to === entity.id)
    .map((rel) => findEntity(rel.from === entity.id ? rel.to : rel.from))
    .filter(Boolean);
  if (!events.length) {
    return el('div', { class: 'empty' }, el('b', {}, '时间线还是空的'), el('p', {}, '在编年里给事件勾选「' + entity.name + '」，这里就会出现它随时间的变化。'));
  }
  return el(
    'div',
    { class: 'entity-timeline' },
    el(
      'div',
      { class: 'et-related' },
      el('span', { class: 'meta' }, '相关设定'),
      ...related.slice(0, 10).map((item) =>
        el('button', { class: 'chip', type: 'button', onclick: () => openEntity(item.id) }, (TYPES[item.type] || TYPES.concept).label + ' · ' + item.name),
      ),
    ),
    el('div', { class: 'et-axis' },
      ...(timeline.eras || []).map((era) => el('span', { class: 'et-era' }, era.name + ' · ' + formatWorldTime(era.start))),
    ),
    ...events.map((event) => {
      const at = eventStart(event);
      const era = eraFor(timeline.eras, at);
      const names = relatedNamesOf(event, entity.id);
      return el(
        'div',
        { class: 'et-row' },
        el('div', { class: 'et-time' }, formatWorldTime(at)),
        el('span', { class: 'et-dot' }),
        el(
          'button',
          { class: 'et-card', type: 'button', onclick: () => openEvent(event.id) },
          el('div', { class: 'row' }, el('b', { class: 'grow' }, event.title), era ? el('span', { class: 'badge-type' }, era.name) : null),
          names.length ? el('div', { class: 'et-links' }, ...names.map((name) => el('span', { class: 'et-link' }, name))) : el('span', { class: 'meta' }, '无其他关联'),
        ),
      );
    }),
  );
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
  const timeInput = el('input', { id: 'new-event-time', value: 'world:0001-01-01', placeholder: 'world:0001-01-01' });

  const timeline = currentTimeline();
  const entities = alive(state.data.entities);
  const query = (state.timelineQuery || '').trim().toLowerCase();
  const matches = entities.filter((entity) => !query || entity.name.toLowerCase().indexOf(query) >= 0);
  const selected = state.timelineEntity ? findEntity(state.timelineEntity) : null;
  return [
    pageHeader('编年', events.length + ' 个事件 · ' + entities.length + ' 个可检索设定'),
    el(
      'div',
      { class: 'card' },
      el('div', { class: 'section-title' }, el('span', {}, '时间线')),
      el('div', { class: 'row' },
        el('input', {
          id: 'timeline-name',
          value: timeline.name,
          onchange: (input) => { patchTimeline((item) => { item.name = input.target.value.trim() || '主线'; }); toast('时间线已重命名'); },
        }),
        el('button', { class: 'btn', type: 'button', onclick: () => {
          const nameInput = document.getElementById('timeline-era-name');
          const startInput = document.getElementById('timeline-era-start');
          const name = (nameInput && nameInput.value.trim()) || '';
          const start = (startInput && startInput.value.trim()) || 'world:0001-01-01';
          if (!name) { toast('先写纪元名称'); return; }
          patchTimeline((item) => { item.eras = (item.eras || []).concat({ id: uid('era'), name, start }); });
          toast('已添加纪元：' + name);
          render();
        } }, '＋ 纪元'),
      ),
      el('div', { class: 'row', style: 'margin-top:8px' },
        el('input', { id: 'timeline-era-name', placeholder: '纪元名称（自定义）' }),
        el('input', { id: 'timeline-era-start', value: 'world:0001-01-01', placeholder: 'world:0001-01-01' }),
      ),
      timeline.eras && timeline.eras.length
        ? el('div', { class: 'row', style: 'margin-top:8px;flex-wrap:wrap' },
            ...timeline.eras.map((era) =>
              el('span', { class: 'chip' },
                era.name + ' · ' + formatWorldTime(era.start),
                el('button', { class: 'chip-x', type: 'button', 'aria-label': '删除纪元', onclick: () => {
                  patchTimeline((item) => { item.eras = (item.eras || []).filter((entry) => entry.id !== era.id); });
                  render();
                } }, '×'),
              ),
            ),
          )
        : el('p', { class: 'meta', style: 'margin-top:8px' }, '还没有纪元；添加后事件会按起始时间归入纪元。'),
    ),
    el(
      'div',
      { class: 'card', style: 'margin-top:12px' },
      el('div', { class: 'section-title' }, el('span', {}, '实体时间线')),
      el('input', {
        class: 'search',
        id: 'timeline-entity-search',
        type: 'search',
        placeholder: '检索实体名称…',
        value: state.timelineQuery || '',
        oninput: (input) => { state.timelineQuery = input.target.value; render(); },
      }),
      el('div', { class: 'chips', style: 'margin-top:8px' },
        ...matches.slice(0, 12).map((entity) =>
          el('button', {
            class: 'chip',
            type: 'button',
            'aria-pressed': state.timelineEntity === entity.id ? 'true' : 'false',
            onclick: () => { state.timelineEntity = entity.id; render(); },
          }, entity.name),
        ),
      ),
      selected ? renderEntityTimeline(selected) : el('p', { class: 'meta', style: 'margin-top:8px' }, '选一个实体，查看它参与的事件与相关角色/物品。'),
    ),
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
    events.length
      ? cardGrid(events.map((event, index) =>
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
        ))
      : el('div', { class: 'empty' }, el('b', {}, '还没有事件'), el('p', {}, '事件改变状态：谁死了、东西到了谁手上。')),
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
  const activeId = state.lastFocusId || (active && view.contains(active) ? active.id : null);
  state.lastFocusId = null;
  const caret = state.lastFocusCaret === null && active && typeof active.selectionStart === 'number'
    ? active.selectionStart
    : state.lastFocusCaret;
  state.lastFocusCaret = null;

  let content;
  if (state.route === 'lobby') content = renderLobby();
  else if (state.route === 'trash') content = renderTrash();
  else if (state.route === 'settings') content = renderSettings();
  else if (state.route === 'write') content = renderWrite();
  else if (state.route === 'codex') content = renderCodex();
  else if (state.route === 'rel') content = renderRelations();
  else content = renderTimeline();

  const nodes = content
    .flat(4)
    .filter((node) => node !== null && node !== undefined && node !== false && node !== '');
  const routeChanged = state.lastRoute !== state.route;
  state.lastRoute = state.route;
  const viewKey = state.route + ':' + (state.detail ? state.detail.kind + ':' + state.detail.id : 'list');
  const resetScroll = state.lastViewKey !== viewKey;
  state.lastViewKey = viewKey;
  view.replaceChildren(...nodes);
  if (resetScroll) view.scrollTop = 0;
  view.classList.toggle('view-enter', routeChanged);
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

  const menu = state.moreOpen
    ? el(
        'div',
        { id: 'appbar-menu', class: 'appbar-menu', role: 'menu', 'aria-label': '更多操作' },
        el('button', {
          class: 'menu-item',
          type: 'button',
          role: 'menuitem',
          onclick: () => {
            if (state.route !== 'settings') state.settingsFrom = state.route;
            state.moreOpen = false;
            state.route = 'settings';
            state.detail = null;
            render();
          },
        }, el('span', {}, '设置'), el('span', { class: 'menu-hint' }, '外观与数据')),
        el('button', {
          class: 'menu-item',
          type: 'button',
          role: 'menuitem',
          onclick: () => {
            if (state.route !== 'trash') state.trashFrom = state.route;
            state.moreOpen = false;
            state.route = 'trash';
            state.detail = null;
            render();
          },
        }, el('span', {}, '回收站'), el('span', { class: 'menu-hint' }, String(trashItems(state.data).length))),
        el('div', { class: 'menu-separator', role: 'separator' }),
        el('button', {
          class: 'menu-item',
          type: 'button',
          role: 'menuitem',
          onclick: () => { state.moreOpen = false; buildAppbar(); exportJsonData(); },
        }, el('span', {}, '导出 JSON'), el('span', { class: 'menu-hint' }, '备份')),
        nativeFileBridge()
          ? el('button', {
              class: 'menu-item',
              type: 'button',
              role: 'menuitem',
              onclick: () => { state.moreOpen = false; buildAppbar(); importJsonNative(); },
            }, el('span', {}, '从文件恢复'), el('span', { class: 'menu-hint' }, 'JSON'))
          : fileImportButton('appbar-import-json', '导入 JSON', importJsonFile, 'menu-item file-menu-item'),
      )
    : null;

  buttons.push(
    el('div', { class: 'more-wrap' },
      el('button', {
        id: 'more-menu-button',
        class: 'btn ghost icon-btn more-button',
        type: 'button',
        title: '更多操作',
        'aria-label': '更多操作',
        'aria-expanded': state.moreOpen ? 'true' : 'false',
        onclick: (event) => {
          event.stopPropagation();
          state.moreOpen = !state.moreOpen;
          buildAppbar();
        },
      }, '⋯'),
      menu,
    ),
  );

  target.replaceChildren(...buttons);
  renderSideNav();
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
applyFontSizes();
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
const viewEl = document.getElementById('view');
viewEl.addEventListener('click', (event) => {
  const hit = event.target && event.target.closest ? event.target.closest('[data-room]') : null;
  if (hit) openLobbyRoom(hit.getAttribute('data-room'), hit.getAttribute('data-loose') === '1');
});
viewEl.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const hit = event.target && event.target.closest ? event.target.closest('[data-room]') : null;
  if (hit) {
    event.preventDefault();
    openLobbyRoom(hit.getAttribute('data-room'), hit.getAttribute('data-loose') === '1');
    return;
  }
  const actionable = event.target && event.target.closest ? event.target.closest('[role="button"]') : null;
  if (actionable && actionable === event.target) {
    event.preventDefault();
    actionable.click();
  }
});
document.addEventListener('click', (event) => {
  if (!state.moreOpen) return;
  if (event.target.closest && (event.target.closest('#appbar-menu') || event.target.closest('#more-menu-button'))) return;
  state.moreOpen = false;
  buildAppbar();
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !state.moreOpen) return;
  state.moreOpen = false;
  buildAppbar();
  const button = document.getElementById('more-menu-button');
  if (button) button.focus();
});
renderOnboarding();
setTimeout(() => {
  if (navigator.onLine) checkForUpdates(false);
}, 2000);
