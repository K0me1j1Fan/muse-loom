/**
 * MuseLoom core — framework-free domain logic.
 * No DOM, no storage, no network: safe to unit-test and to reuse on every shell.
 */

export const TYPES = {
  character: { label: '角色', color: '#B4791F' },
  place: { label: '地点', color: '#2F6FA8' },
  item: { label: '物品', color: '#8B4FA8' },
  organization: { label: '组织', color: '#2E7D5B' },
  concept: { label: '概念', color: '#5A667A' },
};

export const TYPE_KEYS = Object.keys(TYPES);

/**
 * Relation kinds are scoped by the pair of entity types (order-independent).
 * Overlap between pairs is intentional; no two pairs share the same full set.
 */
export const RELATION_MATRIX = {
  'character:character': ['亲属', '师徒', '朋友', '敌对', '恋人', '同事', '主仆'],
  'character:item': ['持有', '使用', '打造', '遗失', '觊觎'],
  'character:place': ['居住于', '出生地', '常去', '守护', '毁坏'],
  'character:organization': ['隶属', '成员', '领袖', '叛徒', '雇佣'],
  'character:concept': ['信仰', '践行', '象征'],
  'concept:concept': ['相关', '因果', '对立'],
  'concept:item': ['象征', '源于'],
  'concept:organization': ['信奉', '代表'],
  'concept:place': ['传说', '象征'],
  'item:item': ['组合', '同源', '冲突', '仿制'],
  'item:organization': ['收藏', '制造', '交易'],
  'item:place': ['存放于', '发现于', '产地'],
  'organization:organization': ['同盟', '敌对', '隶属', '竞争'],
  'organization:place': ['驻地', '管辖'],
  'place:place': ['相邻', '包含', '通往'],
};

/** Legacy flat list kept for imports/older shells. */
export const RELATION_PRESETS = Array.from(new Set(Object.values(RELATION_MATRIX).flat()));

export function relationPairKey(typeA, typeB) {
  return [typeA || 'concept', typeB || 'concept'].sort().join(':');
}

export function relationKindsFor(data, typeA, typeB) {
  const key = relationPairKey(typeA, typeB);
  const defaults = RELATION_MATRIX[key] || ['关联'];
  const custom = data && data.relationKinds && Array.isArray(data.relationKinds[key]) ? data.relationKinds[key] : [];
  return Array.from(new Set(defaults.concat(custom)));
}

export function relationKindAllowed(data, typeA, typeB, kind) {
  return relationKindsFor(data, typeA, typeB).includes(kind);
}

/** Add one relation per target while preserving every existing relation record. */
export function addRelationAssignments(data, from, assignments) {
  const next = clone(data);
  const fromEntity = alive(next.entities).find((entity) => entity.id === from);
  if (!fromEntity) return { data: next, added: 0 };
  const seen = new Set(
    alive(next.relations).map((rel) =>
      rel.kind + ':' + [rel.from, rel.to].sort().join(':'),
    ),
  );
  let added = 0;
  for (const assignment of assignments || []) {
    const id = assignment && (assignment.to || assignment.id);
    const finalKind = (assignment && assignment.kind) || '关联';
    if (!id || id === from) continue;
    const target = alive(next.entities).find((entity) => entity.id === id);
    if (!target || !relationKindAllowed(next, fromEntity.type, target.type, finalKind)) continue;
    const key = finalKind + ':' + [from, id].sort().join(':');
    if (seen.has(key)) continue;
    seen.add(key);
    next.relations.push({
      id: uid('rel'),
      from,
      to: id,
      kind: finalKind,
      direction: 'bidirectional',
      strength: 0.5,
      timelineId: null,
      evidence: { quote: '' },
      createdAt: nowIso(),
    });
    added += 1;
  }
  return { data: next, added };
}

export function addRelations(data, from, targetIds, kind) {
  return addRelationAssignments(
    data,
    from,
    (targetIds || []).map((to) => ({ to, kind: kind || '关联' })),
  );
}

export const PROFILE_FIELDS = {
  character: [
    ['appearance', '外貌'],
    ['personality', '性格'],
    ['background', '来历'],
    ['motive', '动机'],
    ['arc', '变化'],
  ],
  item: [
    ['appearance', '外观'],
    ['origin', '来历'],
    ['power', '用途'],
    ['owner', '持有者'],
  ],
  place: [
    ['geography', '地理'],
    ['atmosphere', '氛围'],
    ['faction', '势力'],
  ],
  organization: [
    ['purpose', '宗旨'],
    ['members', '成员'],
    ['base', '据点'],
  ],
  concept: [
    ['meaning', '含义'],
    ['rules', '规则'],
  ],
};

export const TRASH_DAYS = 30;

export function uid(prefix) {
  return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export function nowIso() {
  return new Date().toISOString();
}

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function emptyData() {
  return {
    schemaVersion: 1,
    project: { name: '未命名世界' },
    timelines: [{ id: 'tl_main', name: '主线', isMain: true, eras: [] }],
    folders: [],
    docs: [],
    entities: [],
    relations: [],
    relationKinds: {},
    events: [],
    snippets: [],
  };
}

export function alive(list) {
  return Array.isArray(list) ? list.filter((item) => item && !item.deletedAt) : [];
}

export function scopeOf(entity) {
  const scope = entity && entity.scope;
  return scope && scope.level ? scope : { level: 'world' };
}

export function scopeLabel(scope) {
  if (!scope || scope.level === 'world') return '全局';
  if (scope.level === 'timeline') return '仅此线';
  return '仅此场戏';
}

export function parseWorldTime(text) {
  const match = /(\d{3,4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/.exec(String(text || ''));
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2] || 1),
    day: Number(match[3] || 1),
  };
}

export function timeKey(text) {
  const parts = parseWorldTime(text);
  if (!parts) return Number.MAX_SAFE_INTEGER;
  return parts.year * 10000 + parts.month * 100 + parts.day;
}

export function formatWorldTime(text) {
  const parts = parseWorldTime(text);
  if (!parts) return '时间待定';
  const pad = (value) => (value < 10 ? '0' + value : String(value));
  return parts.year + '-' + pad(parts.month) + '-' + pad(parts.day);
}

/** Entities whose name or alias appears in a piece of text. */
export function entitiesInText(data, text) {
  const haystack = String(text || '');
  if (!haystack) return [];
  return alive(data.entities).filter((entity) => {
    const names = [entity.name].concat(entity.aliases || []).filter(Boolean);
    return names.some((name) => haystack.indexOf(name) >= 0);
  });
}

export function mentions(data, entity) {
  const names = [entity.name].concat(entity.aliases || []).filter(Boolean);
  let count = 0;
  for (const doc of alive(data.docs)) {
    for (const name of names) {
      if ((doc.body || '').indexOf(name) >= 0) {
        count += 1;
        break;
      }
    }
  }
  return count;
}

export function edgeCount(data, id) {
  return alive(data.relations).filter((rel) => rel.from === id || rel.to === id).length;
}

export function isLoose(data, entity) {
  return edgeCount(data, entity.id) === 0 && mentions(data, entity) === 0;
}

export function visibleEntities(data, timelineId, showScene = false) {
  return alive(data.entities).filter((entity) => {
    const scope = scopeOf(entity);
    if (scope.level === 'world') return true;
    if (scope.level === 'timeline') return (scope.timelineIds || []).indexOf(timelineId) >= 0;
    return showScene;
  });
}

export function relationsOf(data, entityId) {
  const ids = new Set(alive(data.entities).map((entity) => entity.id));
  return alive(data.relations).filter(
    (rel) =>
      (rel.from === entityId || rel.to === entityId) &&
      ids.has(rel.from) &&
      ids.has(rel.to),
  );
}

/**
 * Fold every event at or before `atText` on one timeline into entity state.
 * Effects: set / add / remove / transfer. Unknown paths are created.
 */
export function worldState(data, timelineId, atText) {
  const limit = timeKey(atText);
  const state = {};
  for (const entity of alive(data.entities)) {
    state[entity.id] = Object.assign({}, entity.attributes || {});
  }
  const events = alive(data.events)
    .filter((event) => event.timelineId === timelineId)
    .filter((event) => timeKey(event.at && event.at.start ? event.at.start : event.at) <= limit)
    .sort((a, b) => {
      const left = timeKey(a.at && a.at.start ? a.at.start : a.at);
      const right = timeKey(b.at && b.at.start ? b.at.start : b.at);
      return left - right;
    });

  for (const event of events) {
    for (const effect of event.effects || []) {
      const target = state[effect.entityId];
      if (!target) continue;
      if (effect.op === 'set') {
        target[effect.path] = effect.value;
      } else if (effect.op === 'add') {
        const list = Array.isArray(target[effect.path]) ? target[effect.path] : [];
        list.push(effect.value);
        target[effect.path] = list;
      } else if (effect.op === 'remove') {
        const list = Array.isArray(target[effect.path]) ? target[effect.path] : [];
        target[effect.path] = list.filter((value) => value !== effect.value);
      } else if (effect.op === 'transfer') {
        const from = state[effect.from];
        const to = state[effect.to];
        if (from && Array.isArray(from[effect.path])) {
          from[effect.path] = from[effect.path].filter((value) => value !== effect.value);
        }
        if (to) {
          const list = Array.isArray(to[effect.path]) ? to[effect.path].slice() : [];
          list.push(effect.value);
          to[effect.path] = list;
        }
      }
    }
  }
  return state;
}

export function eventTime(event) {
  const at = event && event.at;
  return timeKey(typeof at === 'string' ? at : at && at.start);
}

export function sortedEvents(data, timelineId) {
  return alive(data.events)
    .filter((event) => event.timelineId === timelineId)
    .slice()
    .sort((a, b) => eventTime(a) - eventTime(b));
}

function safeName(value) {
  return (
    String(value || '')
      .replace(/[\\/:*?"<>|]/g, '_')
      .trim()
      .slice(0, 60) || '未命名'
  );
}

export const KIND_LISTS = {
  doc: 'docs',
  entity: 'entities',
  relation: 'relations',
  event: 'events',
  folder: 'folders',
  snippet: 'snippets',
  timeline: 'timelines',
};

export function kindToList(data, kind) {
  const key = KIND_LISTS[kind];
  return key && Array.isArray(data[key]) ? data[key] : [];
}

export function foldersOf(data) {
  return alive(data.folders);
}

/** A doc matches "all", "root" (no folder or a deleted folder), or one folder id. */
export function docMatchesFolder(data, doc, folderId) {
  if (folderId === 'all') return true;
  const folders = foldersOf(data);
  if (folderId === 'root') {
    return !doc.folderId || !folders.some((folder) => folder.id === doc.folderId);
  }
  return doc.folderId === folderId;
}

export function markDeleted(data, kind, id, at = nowIso()) {
  const next = clone(data);
  const record = kindToList(next, kind).find((item) => item.id === id);
  if (record) record.deletedAt = at;
  return next;
}

export function restoreDeleted(data, kind, id) {
  const next = clone(data);
  const record = kindToList(next, kind).find((item) => item.id === id);
  if (record) delete record.deletedAt;
  return next;
}

export function purgeDeleted(data, kind, id) {
  const next = clone(data);
  const key = KIND_LISTS[kind];
  if (key) next[key] = (next[key] || []).filter((item) => item.id !== id);
  return next;
}

export function clearTrash(data) {
  const next = clone(data);
  for (const key of Object.values(KIND_LISTS)) {
    if (Array.isArray(next[key])) next[key] = next[key].filter((item) => !item.deletedAt);
  }
  return next;
}

export function trashItems(data) {
  const items = [];
  const entityName = (id) => {
    const entity = (data.entities || []).find((item) => item.id === id);
    return entity ? entity.name : '未命名占位';
  };
  const labelOf = {
    doc: (record) => record.title || '未命名文档',
    entity: (record) => record.name || '未命名实体',
    event: (record) => record.title || '未命名事件',
    relation: (record) =>
      entityName(record.from) + ' → ' + entityName(record.to) + ' · ' + (record.kind || ''),
    folder: (record) => record.name || '文件夹',
    snippet: (record) => String(record.text || '').slice(0, 26),
    timeline: (record) => record.name || '世界线',
  };
  for (const kind of Object.keys(KIND_LISTS)) {
    for (const record of data[KIND_LISTS[kind]] || []) {
      if (!record || !record.deletedAt) continue;
      items.push({ kind, id: record.id, label: labelOf[kind](record), at: record.deletedAt });
    }
  }
  return items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/** Events that touch one entity: participant, effect target, or transfer endpoint. */
export function entityEvents(data, entityId) {
  return alive(data.events)
    .filter((event) => {
      if ((event.participants || []).indexOf(entityId) >= 0) return true;
      return (event.effects || []).some(
        (effect) => effect.entityId === entityId || effect.from === entityId || effect.to === entityId,
      );
    })
    .sort((a, b) => eventTime(a) - eventTime(b));
}

/** Move a world:YYYY-MM-DD time by N days, keeping the same format. */
export function shiftWorldTime(text, days) {
  const parts = parseWorldTime(text);
  if (!parts) return text;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  date.setUTCDate(date.getUTCDate() + Number(days || 0));
  const pad = (value) => (value < 10 ? '0' + value : String(value));
  const prefix = /^\s*world:/i.test(String(text || '')) ? 'world:' : '';
  return prefix + date.getUTCFullYear() + '-' + pad(date.getUTCMonth() + 1) + '-' + pad(date.getUTCDate());
}

export function exportMarkdownFiles(data) {
  const files = [
    {
      path: 'project.json',
      content: JSON.stringify(data, null, 2),
    },
  ];
  const folderName = (id) => {
    const folder = (data.folders || []).find((item) => item.id === id);
    return folder ? safeName(folder.name) + '/' : '';
  };
  for (const doc of alive(data.docs)) {
    files.push({
      path: '文档/' + folderName(doc.folderId) + safeName(doc.title) + '.md',
      content: '# ' + (doc.title || '未命名文档') + '\n\n' + (doc.body || '') + '\n',
    });
  }
  const entityLines = ['# 实体', ''];
  for (const entity of alive(data.entities)) {
    entityLines.push('## ' + entity.name);
    entityLines.push(
      '- 类型：' + (TYPES[entity.type] || TYPES.concept).label + '　范围：' + scopeLabel(scopeOf(entity)),
    );
    if (entity.summary) entityLines.push('- 一句话：' + entity.summary);
    if (entity.aliases && entity.aliases.length) {
      entityLines.push('- 别名：' + entity.aliases.join('、'));
    }
    for (const [key, label] of PROFILE_FIELDS[entity.type] || []) {
      const value = entity.profile && entity.profile[key];
      if (value) entityLines.push('- ' + label + '：' + value);
    }
    entityLines.push('');
  }
  files.push({ path: '设定/实体.md', content: entityLines.join('\n') });

  const nameOf = (id) => {
    const entity = alive(data.entities).find((item) => item.id === id);
    return entity ? entity.name : '未命名占位';
  };
  const relationLines = ['# 关系', ''];
  for (const rel of alive(data.relations)) {
    relationLines.push('- ' + nameOf(rel.from) + ' → ' + nameOf(rel.to) + '（' + rel.kind + '）');
  }
  files.push({ path: '设定/关系.md', content: relationLines.join('\n') });

  const eventLines = ['# 编年', ''];
  for (const event of sortedEvents(data, 'tl_main')) {
    eventLines.push('- ' + formatWorldTime(typeof event.at === 'string' ? event.at : event.at.start) + ' · ' + event.title);
  }
  files.push({ path: '编年/事件.md', content: eventLines.join('\n') });
  return files;
}

export function exportAsJson(data) {
  return JSON.stringify(data, null, 2);
}

export function migrate(raw) {
  const base = emptyData();
  if (!raw || typeof raw !== 'object') return base;
  const data = Object.assign(base, raw);
  data.project = Object.assign(base.project, raw.project || {});
  data.timelines = Array.isArray(raw.timelines) && raw.timelines.length ? raw.timelines : base.timelines;
  data.timelines = data.timelines.map((timeline) => Object.assign({ eras: [] }, timeline, { eras: Array.isArray(timeline.eras) ? timeline.eras : [] }));
  for (const key of ['folders', 'docs', 'entities', 'relations', 'events', 'snippets']) {
    if (!Array.isArray(data[key])) data[key] = [];
  }
  if (!data.relationKinds || typeof data.relationKinds !== 'object' || Array.isArray(data.relationKinds)) data.relationKinds = {};
  data.schemaVersion = Number(data.schemaVersion) || 1;
  return data;
}

export function validateImport(value) {
  if (!value || typeof value !== 'object') return { ok: false, error: '不是 JSON 对象' };
  if (!Array.isArray(value.entities) || !Array.isArray(value.docs)) {
    return { ok: false, error: '缺少 entities/docs 数组' };
  }
  const version = Number(value.schemaVersion || 1);
  if (version > 1) return { ok: false, error: '数据版本过新（' + version + '）' };
  return { ok: true, data: migrate(value) };
}

export function purgeTrash(data, days = TRASH_DAYS) {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const next = clone(data);
  for (const key of ['folders', 'docs', 'entities', 'relations', 'events', 'snippets', 'timelines']) {
    next[key] = (next[key] || []).filter((record) => {
      if (!record || !record.deletedAt) return true;
      const at = Date.parse(record.deletedAt);
      return Number.isFinite(at) && at > cutoff;
    });
  }
  return next;
}
