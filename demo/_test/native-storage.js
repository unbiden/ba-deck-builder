// Durable Android storage: acknowledge only native commits, recover from stale WebView mirrors.
// Run: node demo/_test/native-storage.js
'use strict';
const assert = require('assert/strict');
const path = require('path');
const { create } = require('../core/native-storage.js');
const deckModel = require('../core/deck.js');
let failed = 0, passed = 0;
function test(name, fn) {
  try { fn(); console.log('OK   ' + name); passed++; }
  catch (error) { console.log('FAIL ' + name + ' :: ' + error.message); failed++; }
}
function mirror(initial, control) {
  const storage = Object.assign({}, initial || {}), mode = control || {};
  Object.defineProperties(storage, {
    getItem: { value(key) { return Object.prototype.hasOwnProperty.call(storage, String(key)) ? storage[String(key)] : null; } },
    setItem: { value(key, value) { if (mode.throwWrites) throw Error('WebView mirror unavailable'); if (!mode.dropWrites) storage[String(key)] = String(value); } },
    removeItem: { value(key) { if (mode.throwWrites) throw Error('WebView mirror unavailable'); if (!mode.dropWrites) delete storage[String(key)]; } }
  });
  return storage;
}
function bridge(initial) {
  let raw = initial == null ? null : JSON.stringify(initial);
  const native = {
    calls: 0, failAt: 0, throwAt: 0,
    load() { return raw; },
    save(snapshot) {
      native.calls++;
      if (native.calls === native.throwAt) throw Error('Native commit exception');
      if (native.calls === native.failAt) return false;
      const values = JSON.parse(snapshot);
      assert.ok(values && !Array.isArray(values));
      assert.ok(Object.keys(values).every(key => key.startsWith('ba_') && typeof values[key] === 'string'));
      raw = snapshot;
      return true;
    },
    snapshot() { return raw == null ? null : JSON.parse(raw); }
  };
  return native;
}
function freshStore() {
  const file = path.resolve(__dirname, '../core/store.js'); delete require.cache[file];
  return require(file);
}
function fixture(id, name) {
  const deck = deckModel.newDeck(1); deck.id = id; deck.name = name; deck.specs = [8, 15];
  deck.entries[9] = 2; deck.mods[9] = { 1: 2 }; deck.trans[9] = { id: 10, n: 1 }; deck.modsTr[9] = { 3: 4 };
  return deck;
}

test('首次初始化完整迁移索引、卡组、配置三键，保留无关 WebView 键', () => {
  const deck = fixture('migration', '近卫 · 中文编成 🛡️');
  const values = { ba_deck_index: JSON.stringify([deck.id]), ba_deck_migration: JSON.stringify(deck), ba_config_v3: JSON.stringify({ ratio: 1.1, costs: { 9: 35 }, label: '默认配置' }) };
  const local = mirror(Object.assign({ unrelated: '不归配卡器管理' }, values)), native = bridge(null);
  const adapter = create(native, local);
  assert.equal(adapter.durable, true); assert.equal(native.calls, 1); assert.deepEqual(native.snapshot(), values);
  Object.keys(values).forEach(key => assert.equal(adapter.getItem(key), values[key]));
  assert.equal(local.getItem('unrelated'), '不归配卡器管理');
});

test('提交返回失败时抛错，原生快照、适配器读取和镜像均不改变', () => {
  const native = bridge({ ba_value: '原值' }), local = mirror({ ba_value: '原值' }), adapter = create(native, local);
  const before = native.load(); native.failAt = native.calls + 1;
  assert.throws(() => adapter.setItem('ba_value', '新值'), /commit/);
  assert.equal(native.load(), before); assert.equal(adapter.getItem('ba_value'), '原值'); assert.equal(local.getItem('ba_value'), '原值');
  native.failAt = native.calls + 1;
  assert.throws(() => adapter.removeItem('ba_value'), /commit/);
  assert.equal(native.load(), before); assert.equal(adapter.getItem('ba_value'), '原值');
});

test('原生提交抛异常时不发布未提交值；首次迁移失败不假装初始化成功', () => {
  const native = bridge({ ba_value: '原值' }), adapter = create(native, mirror({ ba_value: '原值' }));
  native.throwAt = native.calls + 1;
  assert.throws(() => adapter.setItem('ba_value', '未提交'), /Native commit exception/);
  assert.equal(adapter.getItem('ba_value'), '原值'); assert.deepEqual(native.snapshot(), { ba_value: '原值' });
  const empty = bridge(null); empty.failAt = 1;
  assert.throws(() => create(empty, mirror({ ba_value: '待迁移' })), /initialize/); assert.equal(empty.load(), null);
});

test('真实 store/schema 注入：新增与更新提交后，旧 localStorage 镜像重启恢复最新卡组和索引', () => {
  const old = fixture('durable-main', '原始编成'), oldValues = { ba_deck_index: JSON.stringify([old.id]), ['ba_deck_' + old.id]: JSON.stringify(old) };
  const mode = {}, local = mirror(oldValues, mode), native = bridge(null), adapter = create(native, local);
  let store = freshStore(); store.useStorage(adapter); mode.dropWrites = true;
  const updated = deckModel.normDeck(JSON.parse(JSON.stringify(store.getDeck(old.id)))); updated.name = '更新后的中文编成 🛡️'; updated.entries[9] = 3;
  assert.equal(store.upsertDeck(updated), true);
  const added = fixture('durable-new', '新建卡组 🚁'); assert.equal(store.upsertDeck(added), true);
  assert.deepEqual(JSON.parse(local.getItem('ba_deck_index')), [old.id]); assert.equal(JSON.parse(local.getItem('ba_deck_' + old.id)).name, '原始编成');
  const staleAfterKill = mirror(Object.assign({}, local)), recovered = create(native, staleAfterKill);
  store = freshStore(); store.useStorage(recovered);
  assert.deepEqual(store.loadDecks().map(deck => deck.id), [added.id, old.id]);
  assert.equal(store.getDeck(old.id).name, updated.name); assert.equal(store.getDeck(old.id).entries[9], 3);
  assert.equal(store.getDeck(added.id).v, deckModel.SCHEMA); assert.deepEqual(store.getDeck(added.id).trans, added.trans);
  assert.deepEqual(JSON.parse(staleAfterKill.getItem('ba_deck_index')), [added.id, old.id]);
});

test('真实 store 删除后以旧镜像重启不会复活已删除卡组', () => {
  const deck = fixture('delete-after-kill', '待删除编成');
  const oldValues = { ba_deck_index: JSON.stringify([deck.id]), ['ba_deck_' + deck.id]: JSON.stringify(deck) };
  const native = bridge(oldValues), stale = mirror(oldValues, { dropWrites: true }), adapter = create(native, stale);
  let store = freshStore(); store.useStorage(adapter); store.removeDeck(deck.id);
  assert.equal(stale.getItem('ba_deck_' + deck.id), oldValues['ba_deck_' + deck.id]);
  const reloadedMirror = mirror(oldValues), recovered = create(native, reloadedMirror);
  store = freshStore(); store.useStorage(recovered);
  assert.deepEqual(store.loadDecks(), []); assert.equal(store.getDeck(deck.id), null);
  assert.equal(reloadedMirror.getItem('ba_deck_' + deck.id), null); assert.equal(reloadedMirror.getItem('ba_deck_index'), '[]');
});

test('镜像写入失效不影响已提交的中文配置、导入标记和卡组数据', () => {
  const native = bridge({}), local = mirror({}, { throwWrites: true }), adapter = create(native, local);
  const config = JSON.stringify({ ratio: 1.25, costs: { 9: 123 }, title: '配置「甲」🚁' });
  adapter.setItem('ba_config_v3', config); adapter.setItem('ba_mydecks_v3', '1');
  const store = freshStore(); store.useStorage(adapter);
  const deck = fixture('unicode', '海军陆战队 · 测试 🛡️'); assert.equal(store.upsertDeck(deck), true);
  const recovered = create(native, mirror({}));
  assert.equal(recovered.getItem('ba_config_v3'), config); assert.equal(recovered.getItem('ba_mydecks_v3'), '1');
  assert.deepEqual(JSON.parse(recovered.getItem('ba_deck_unicode')), deck);
});

test('没有完整原生桥接时原样返回浏览器存储对象', () => {
  const local = mirror({ ba_value: '浏览器' });
  assert.equal(create(undefined, local), local); assert.equal(create(null, local), local);
  assert.equal(create({ load() {} }, local), local); assert.equal(create({ save() {} }, local), local);
});

test('不接受损坏的原生快照或越界键，不静默覆盖已提交数据', () => {
  const native = bridge({ ba_value: '安全' }), adapter = create(native, mirror({}));
  const before = native.load(), calls = native.calls;
  assert.throws(() => adapter.setItem('unrelated', '越界'), /Unsupported/);
  assert.equal(native.calls, calls); assert.equal(native.load(), before);
  assert.throws(() => create({ load() { return '{bad json'; }, save() { throw Error('must not overwrite'); } }, mirror({})), SyntaxError);
  assert.throws(() => create({ load() { return '{"ba_value":5}'; }, save() { throw Error('must not overwrite'); } }, mirror({})), /Invalid/);
});

test('原生 store 新增/更新每次只提交一次，失败不出现孤儿卡组或改变索引', () => {
  const native = bridge({}), adapter = create(native, mirror({})), store = freshStore(); store.useStorage(adapter);
  const kept = fixture('batch-kept', '原子提交编成'), callsBefore = native.calls;
  assert.equal(store.upsertDeck(kept), true); assert.equal(native.calls, callsBefore + 1);
  assert.deepEqual(JSON.parse(adapter.getItem('ba_deck_index')), [kept.id]); assert.deepEqual(store.getDeck(kept.id), kept);
  const before = native.load(), visibleBefore = store.dump(); native.failAt = native.calls + 1;
  assert.equal(store.upsertDeck(fixture('batch-new-fail', '不应成为孤儿的卡组')), false);
  assert.equal(native.load(), before); assert.deepEqual(store.dump(), visibleBefore);
  assert.equal(adapter.getItem('ba_deck_batch-new-fail'), null);
  const edited = deckModel.normDeck(JSON.parse(JSON.stringify(kept))); edited.name = '未提交的修改'; native.failAt = native.calls + 1;
  assert.equal(store.upsertDeck(edited), false); assert.equal(native.load(), before); assert.deepEqual(store.getDeck(kept.id), kept);
});

test('原生 store 批量删除失败时卡组和索引都保留，成功删除只提交一次', () => {
  const deck = fixture('batch-delete', '原子删除编成');
  const values = { ba_deck_index: JSON.stringify([deck.id]), ['ba_deck_' + deck.id]: JSON.stringify(deck) };
  const native = bridge(values), adapter = create(native, mirror(values)), store = freshStore(); store.useStorage(adapter);
  const before = native.load(); native.failAt = native.calls + 1;
  assert.equal(store.removeDeck(deck.id), false); assert.equal(native.load(), before);
  assert.deepEqual(store.getDeck(deck.id), deck); assert.deepEqual(store.loadDecks().map(d => d.id), [deck.id]);
  const callsBefore = native.calls;
  assert.equal(store.removeDeck(deck.id), true); assert.equal(native.calls, callsBefore + 1);
  assert.equal(adapter.getItem('ba_deck_' + deck.id), null); assert.equal(adapter.getItem('ba_deck_index'), '[]');
});

test('非批量后端新增时索引提交失败不能返回保存成功', () => {
  const native = bridge({}), adapter = create(native, mirror({}));
  const noBatch = { getItem: adapter.getItem, setItem: adapter.setItem, removeItem: adapter.removeItem };
  const store = freshStore(); store.useStorage(noBatch);
  native.failAt = native.calls + 2; // Card payload succeeds, following index commit fails.
  assert.equal(store.upsertDeck(fixture('index-failure', '索引失败测试')), false, 'upsertDeck acknowledged success despite a failed index commit');
  assert.deepEqual(store.loadDecks(), []);
});

console.log('TOTAL ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
