import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TYPES,
  emptyData,
  alive,
  scopeOf,
  scopeLabel,
  parseWorldTime,
  timeKey,
  formatWorldTime,
  mentions,
  edgeCount,
  isLoose,
  visibleEntities,
  worldState,
  sortedEvents,
  exportMarkdownFiles,
  exportAsJson,
  validateImport,
  migrate,
  purgeTrash,
  uid,
  docMatchesFolder,
  markDeleted,
  restoreDeleted,
  purgeDeleted,
  clearTrash,
  trashItems,
  foldersOf,
  relationsOf,
  entityEvents,
  entitiesInText,
  inferEntitiesFromText,
  relationKindsFor,
  relationPairKey,
  relationKindAllowed,
  addRelations,
  addRelationAssignments,
  shiftWorldTime,
} from '../src/core.js';

function sample() {
  const data = emptyData();
  data.docs.push({
    id: 'doc_1',
    title: '第一章',
    body: '某人物走进某地点。',
    folderId: null,
    timelineId: 'tl_main',
  });
  data.entities.push(
    { id: 'ent_a', type: 'character', name: '某人物', aliases: [], summary: '', attributes: {}, scope: { level: 'world' } },
    { id: 'ent_b', type: 'place', name: '某地点', attributes: {}, scope: { level: 'world' } },
    { id: 'ent_c', type: 'item', name: '某物品', attributes: {}, scope: { level: 'world' } },
    { id: 'ent_d', type: 'concept', name: '只有 IF 线有的概念', attributes: {}, scope: { level: 'timeline', timelineIds: ['tl_if'] } },
  );
  data.relations.push({
    id: 'rel_1',
    from: 'ent_a',
    to: 'ent_b',
    kind: '居住于',
    timelineId: null,
  });
  data.events.push({
    id: 'evt_1',
    timelineId: 'tl_main',
    title: '某事件',
    at: { kind: 'point', start: 'world:2841-03-12' },
    participants: ['ent_a', 'ent_b'],
    effects: [
      { op: 'remove', entityId: 'ent_a', path: 'carries', value: 'ent_c' },
      { op: 'set', entityId: 'ent_b', path: 'status', value: '得手' },
    ],
  });
  return data;
}

test('emptyData has the expected shape', () => {
  const data = emptyData();
  assert.equal(data.schemaVersion, 1);
  assert.equal(data.timelines.length, 1);
  assert.deepEqual(data.docs, []);
  assert.deepEqual(data.entities, []);
});

test('alive filters soft-deleted records', () => {
  const list = [{ id: 'a' }, { id: 'b', deletedAt: '2026-01-01T00:00:00.000Z' }];
  assert.deepEqual(alive(list).map((item) => item.id), ['a']);
  assert.deepEqual(alive(null), []);
});

test('scope helpers default to world', () => {
  assert.equal(scopeOf({}).level, 'world');
  assert.equal(scopeLabel({ level: 'timeline' }), '仅此线');
  assert.equal(scopeLabel({ level: 'scene' }), '仅此场戏');
});

test('world time parsing and formatting', () => {
  assert.deepEqual(parseWorldTime('world:2841-03-12'), { year: 2841, month: 3, day: 12 });
  assert.equal(timeKey('2841-03-12') < timeKey('2841-04-01'), true);
  assert.equal(formatWorldTime('world:2841-3-2'), '2841-03-02');
  assert.equal(formatWorldTime(''), '时间待定');
});

test('mentions counts docs, loose means no edges and no mentions', () => {
  const data = sample();
  const lin = data.entities[0];
  assert.equal(mentions(data, lin), 1);
  assert.equal(edgeCount(data, lin.id), 1);
  assert.equal(isLoose(data, lin), false);
  assert.equal(isLoose(data, data.entities[2]), true);
});

test('visibleEntities applies world / timeline / scene scopes', () => {
  const data = sample();
  assert.deepEqual(visibleEntities(data, 'tl_main').map((entity) => entity.id), [
    'ent_a',
    'ent_b',
    'ent_c',
  ]);
  assert.deepEqual(visibleEntities(data, 'tl_if').map((entity) => entity.id), [
    'ent_a',
    'ent_b',
    'ent_c',
    'ent_d',
  ]);
});

test('worldState folds effects in time order', () => {
  const data = sample();
  data.entities[0].attributes = { carries: ['ent_c'] };
  const before = worldState(data, 'tl_main', 'world:2841-03-11');
  assert.deepEqual(before.ent_a.carries, ['ent_c']);
  const after = worldState(data, 'tl_main', 'world:2841-03-12');
  assert.deepEqual(after.ent_a.carries, []);
  assert.equal(after.ent_b.status, '得手');
});

test('worldState ignores other timelines and the future', () => {
  const data = sample();
  data.events.push({
    id: 'evt_2',
    timelineId: 'tl_if',
    title: 'IF 线事件',
    at: { kind: 'point', start: 'world:2841-03-12' },
    effects: [{ op: 'set', entityId: 'ent_b', path: 'status', value: 'IF' }],
  });
  assert.equal(worldState(data, 'tl_main', 'world:2841-12-31').ent_b.status, '得手');
  assert.equal(worldState(data, 'tl_if', 'world:2841-12-31').ent_b.status, 'IF');
  assert.equal(worldState(data, 'tl_main', 'world:2840-01-01').ent_b.status, undefined);
});

test('sortedEvents orders by world time', () => {
  const data = sample();
  data.events.push({
    id: 'evt_0',
    timelineId: 'tl_main',
    title: '更早',
    at: { kind: 'point', start: 'world:2841-01-01' },
    effects: [],
  });
  assert.deepEqual(sortedEvents(data, 'tl_main').map((event) => event.id), ['evt_0', 'evt_1']);
});

test('exportMarkdownFiles writes docs by folder and metadata tables', () => {
  const data = sample();
  data.folders.push({ id: 'fld_1', name: '世界观' });
  data.docs[0].folderId = 'fld_1';
  const files = exportMarkdownFiles(data);
  const paths = files.map((file) => file.path);
  assert.ok(paths.includes('project.json'));
  assert.ok(paths.includes('文档/世界观/第一章.md'));
  assert.ok(paths.includes('设定/实体.md'));
  assert.ok(paths.includes('设定/关系.md'));
  assert.ok(paths.includes('编年/事件.md'));
  const doc = files.find((file) => file.path.includes('第一章'));
  assert.match(doc.content, /^# 第一章/);
});

test('validateImport rejects garbage and accepts our own payload', () => {
  assert.equal(validateImport(null).ok, false);
  assert.equal(validateImport({}).ok, false);
  assert.equal(validateImport({ entities: [], docs: [], schemaVersion: 99 }).ok, false);
  const data = sample();
  const parsed = validateImport(JSON.parse(JSON.stringify(data)));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.entities.length, 4);
});

test('migrate fills missing collections', () => {
  const migrated = migrate({ schemaVersion: 1, docs: [] });
  assert.deepEqual(migrated.entities, []);
  assert.equal(migrated.timelines.length, 1);
  assert.ok(migrated.project.name);
});

test('purgeTrash removes records older than the retention window', () => {
  const data = sample();
  const old = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();
  const recent = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString();
  data.entities[0].deletedAt = old;
  data.entities[1].deletedAt = recent;
  const purged = purgeTrash(data, 30);
  assert.deepEqual(purged.entities.map((entity) => entity.id).sort(), ['ent_b', 'ent_c', 'ent_d']);
});

test('uid keeps the prefix and stays unique', () => {
  const ids = new Set(Array.from({ length: 50 }, () => uid('ent')));
  assert.equal(ids.size, 50);
  assert.ok(Array.from(ids).every((id) => id.startsWith('ent_')));
});

test('docMatchesFolder handles all / root / deleted folders', () => {
  const data = sample();
  data.folders.push({ id: 'fld_a', name: '世界观' }, { id: 'fld_b', name: '人物' });
  data.docs[0].folderId = 'fld_a';
  const doc = data.docs[0];
  assert.equal(docMatchesFolder(data, doc, 'all'), true);
  assert.equal(docMatchesFolder(data, doc, 'fld_a'), true);
  assert.equal(docMatchesFolder(data, doc, 'fld_b'), false);
  assert.equal(docMatchesFolder(data, doc, 'root'), false);
  data.folders[0].deletedAt = 'x';
  assert.equal(docMatchesFolder(data, doc, 'root'), true);
  assert.equal(foldersOf(data).length, 1);
});

test('delete / restore / purge / clear trash helpers', () => {
  const data = sample();
  const deleted = markDeleted(data, 'entity', 'ent_a', '2026-11-01T00:00:00.000Z');
  assert.equal(deleted.entities.find((item) => item.id === 'ent_a').deletedAt, '2026-11-01T00:00:00.000Z');
  assert.equal(alive(deleted.entities).length, 3);
  const restored = restoreDeleted(deleted, 'entity', 'ent_a');
  assert.equal(alive(restored.entities).length, 4);
  const purged = purgeDeleted(deleted, 'entity', 'ent_a');
  assert.equal(purged.entities.length, 3);
  const many = markDeleted(markDeleted(restored, 'doc', 'doc_1', '2026-11-01T00:00:00.000Z'), 'event', 'evt_1', '2026-11-02T00:00:00.000Z');
  assert.equal(clearTrash(many).docs.length, 0);
  assert.equal(clearTrash(many).events.length, 0);
});

test('trashItems labels records and sorts newest first', () => {
  const data = sample();
  data.relations[0].id = 'rel_1';
  const first = markDeleted(data, 'doc', 'doc_1', '2026-11-01T00:00:00.000Z');
  const second = markDeleted(first, 'relation', 'rel_1', '2026-11-05T00:00:00.000Z');
  const items = trashItems(second);
  assert.equal(items.length, 2);
  assert.equal(items[0].kind, 'relation');
  assert.match(items[0].label, /某人物 → 某地点/);
  assert.equal(items[1].kind, 'doc');
  assert.equal(items[1].label, '第一章');
});

test('soft-deleted relation is hidden by relationsOf', () => {
  const data = sample();
  data.relations[0].deletedAt = '2026-11-01T00:00:00.000Z';
  assert.equal(relationsOf(data, 'ent_a').length, 0);
});

test('entityEvents links participants and effect endpoints, sorted by time', () => {
  const data = sample();
  data.events.push(
    { id: 'evt_late', title: '晚', at: { start: 'world:2841-05-01' }, participants: ['ent_a'], effects: [] },
    { id: 'evt_early', title: '早', at: { start: 'world:2841-01-02' }, participants: [], effects: [{ entityId: 'ent_a', op: 'set', path: 'x', value: 1 }] },
    { id: 'evt_other', title: '无关', at: { start: 'world:2841-02-01' }, participants: ['ent_b'], effects: [] },
  );
  const linked = entityEvents(data, 'ent_a').filter((event) => ['evt_early', 'evt_late'].includes(event.id));
  assert.deepEqual(linked.map((event) => event.id), ['evt_early', 'evt_late']);
  assert.equal(entityEvents(data, 'ent_b').length >= 1, true);
});

test('shiftWorldTime keeps the world: prefix and crosses months', () => {
  assert.equal(shiftWorldTime('world:2841-01-31', 1), 'world:2841-02-01');
  assert.equal(shiftWorldTime('2841-12-31', 1), '2842-01-01');
  assert.equal(shiftWorldTime('world:2841-03-12', -1), 'world:2841-03-11');
  assert.equal(shiftWorldTime('bad', 1), 'bad');
});

test('entitiesInText finds names and aliases', () => {
  const data = sample();
  data.entities[0].aliases = ['小砚'];
  const found = entitiesInText(data, '小砚走进某地点。');
  assert.equal(found.length >= 2, true);
  assert.equal(found.some((entity) => entity.id === 'ent_a'), true);
  assert.equal(entitiesInText(data, '').length, 0);
});

test('inferEntitiesFromText identifies editable role, place, and item candidates', () => {
  const text = [
    '彩华医院 重症监护室',
    '临山镇区',
    '庭砚走进彩华医院，手里握着名叫咎因的剑。',
    '庭砚看见林星灿，林星灿说：“先别动。”',
    '班主任刘枫然赶到临山镇区。',
  ].join('\n');
  const inferred = inferEntitiesFromText(text);
  const byName = new Map(inferred.map((candidate) => [candidate.name, candidate.type]));
  assert.equal(byName.get('庭砚'), 'character');
  assert.equal(byName.get('林星灿'), 'character');
  assert.equal(byName.get('刘枫然'), 'character');
  assert.equal(byName.get('彩华医院'), 'place');
  assert.equal(byName.get('临山镇区'), 'place');
  assert.equal(byName.get('咎因'), 'item');
  assert.equal(byName.has('东西'), false);
  assert.ok(inferred.every((candidate) => candidate.evidence));
});

test('relation kinds are scoped by entity type pair and support custom kinds', () => {
  const data = sample();
  assert.equal(TYPES.character.label, '角色');
  assert.equal(relationPairKey('item', 'character'), 'character:item');
  const characterItem = relationKindsFor(data, 'character', 'item');
  assert.ok(characterItem.includes('持有'));
  assert.ok(characterItem.includes('隶属') === false);
  assert.ok(relationKindsFor(data, 'organization', 'character').includes('隶属'));
  assert.equal(characterItem.includes('师徒'), false);
  assert.equal(relationKindAllowed(data, 'character', 'character', '师徒'), true);
  assert.equal(relationKindAllowed(data, 'character', 'item', '师徒'), false);
  data.relationKinds['character:item'] = ['契约'];
  assert.ok(relationKindsFor(data, 'item', 'character').includes('契约'));
});

test('addRelationAssignments preserves a different kind per child', () => {
  const data = sample();
  data.entities.push({ id: 'ent_org', type: 'organization', name: '某组织', attributes: {}, scope: { level: 'world' } });
  const result = addRelationAssignments(data, 'ent_a', [
    { to: 'ent_c', kind: '持有' },
    { to: 'ent_org', kind: '隶属' },
  ]);
  assert.equal(result.added, 2);
  assert.equal(result.data.relations.find((relation) => relation.to === 'ent_c').kind, '持有');
  assert.equal(result.data.relations.find((relation) => relation.to === 'ent_org').kind, '隶属');
  assert.equal(data.relations.length, 1, 'input history is not mutated');
});

test('migrate adds relationKinds without touching existing relations', () => {
  const migrated = migrate({ entities: [], docs: [], relations: [{ id: 'r1', from: 'a', to: 'b', kind: '旧关系' }] });
  assert.deepEqual(migrated.relationKinds, {});
  assert.equal(migrated.relations[0].kind, '旧关系');
});

test('addRelations adds valid unique links without mutating history', () => {
  const data = sample();
  data.entities.push(
    { id: 'ent_e', type: 'organization', name: '某组织', attributes: {}, scope: { level: 'world' } },
    { id: 'ent_f', type: 'organization', name: '另一组织', attributes: {}, scope: { level: 'world' } },
  );
  const before = JSON.parse(JSON.stringify(data));
  const first = addRelations(data, 'ent_e', ['ent_a', 'ent_f', 'ent_e'], '成员');
  assert.equal(first.added, 1, 'relation matrix rejects organization → organization member links');
  assert.equal(first.data.relations.length, 2);
  assert.deepEqual(data.relations, before.relations, 'input is not mutated');
  assert.equal(first.data.relations.find((relation) => relation.id === 'rel_1').kind, '居住于');

  const second = addRelations(first.data, 'ent_e', ['ent_a'], '成员');
  assert.equal(second.added, 0, 'duplicates are skipped');
  assert.equal(second.data.relations.length, 2);
});

test('legacy relation fields and tombstones survive JSON export/import', () => {
  const legacyRelation = {
    id: 'rel_legacy',
    from: 'ent_a',
    to: 'ent_b',
    kind: '旧关系',
    strength: 0.7,
    legacyNote: '保留我',
    deletedAt: '2026-11-01T00:00:00.000Z',
  };
  const migrated = migrate({
    schemaVersion: 1,
    docs: [],
    entities: [{ id: 'ent_a', name: '甲', type: 'character' }],
    relations: [legacyRelation],
  });
  const imported = validateImport(JSON.parse(exportAsJson(migrated)));
  assert.equal(imported.ok, true);
  assert.deepEqual(imported.data.relations[0], legacyRelation);
});
