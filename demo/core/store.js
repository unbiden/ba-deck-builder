/* 断箭配卡台 · 持久化（core/store.js）
 *
 * 结构：一条索引键 + 每张卡组一个独立键
 *   ba_deck_index        ["最近打开的id", ...]
 *   ba_deck_<id>         单张卡组的 JSON
 *
 * 为什么拆 key：
 *   - 每次编辑只写一张卡组，而不是把所有卡组重新序列化一遍
 *   - 一张卡组写坏不会连累其它
 *   - 小程序 Storage 单 key 上限 1 MB，拆开后不容易撞墙
 * 兼容：首次加载时会把旧的单 key（ba_decks_v3 / v2）自动拆开并删除旧键。
 *
 * 存储可注入：小程序里 useStorage({ getItem, setItem, removeItem }) 换成 wx 的同步存储。
 *
 * 浏览器：window.BACore.store　Node：require('./core/store.js')
 */
(function (global) {
  'use strict';

  var IDX = 'ba_deck_index';
  var PREFIX = 'ba_deck_';
  var LEGACY = ['ba_decks_v3', 'ba_decks_v2', 'ba_decks'];
  var backend = null;

  function autoBackend() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
    } catch (e) {}
    return null;
  }

  function useStorage(s) {
    backend = s || autoBackend();
    if (backend) migrateLegacy();
    return backend;
  }
  function bk() {
    if (!backend) useStorage(null);
    return backend;
  }
  function rawGet(k) { try { return bk().getItem(k); } catch (e) { return null; } }
  function rawSet(k, v) { try { bk().setItem(k, v); return true; } catch (e) { return false; } }
  function rawDel(k) { try { bk().removeItem(k); return true; } catch (e) { return false; } }

  function readIndex() {
    try {
      var a = JSON.parse(rawGet(IDX) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }
  function writeIndex(ids) { return rawSet(IDX, JSON.stringify(ids)); }

  /** 读出全部卡组（按索引顺序，最近更新的在前） */
  function loadDecks() {
    var out = [];
    readIndex().forEach(function (id) {
      var s = rawGet(PREFIX + id);
      if (!s) return;
      try {
        var d = JSON.parse(s);
        if (d && d.id) out.push(d);
      } catch (e) {}
    });
    return out;
  }

  function getDeck(id) {
    try {
      var s = rawGet(PREFIX + id);
      return s ? JSON.parse(s) : null;
    } catch (e) { return null; }
  }

  /** 新增或覆盖一张卡组 */
  function upsertDeck(d) {
    d.updatedAt = Date.now();
    var ids = readIndex().filter(function (x) { return x !== d.id; });
    ids.unshift(d.id);
    var writes = {}; writes[PREFIX + d.id] = JSON.stringify(d); writes[IDX] = JSON.stringify(ids);
    if (bk() && typeof bk().writeBatch === 'function') {
      try { bk().writeBatch(writes, []); return true; } catch (error) { return false; }
    }
    if (!rawSet(PREFIX + d.id, writes[PREFIX + d.id])) return false;
    return writeIndex(ids);
  }

  function removeDeck(id) {
    var ids = readIndex().filter(function (x) { return x !== id; });
    if (bk() && typeof bk().writeBatch === 'function') {
      var writes = {}; writes[IDX] = JSON.stringify(ids);
      try { bk().writeBatch(writes, [PREFIX + id]); return true; } catch (error) { return false; }
    }
    if (!rawDel(PREFIX + id)) return false;
    return writeIndex(ids);
  }

  /** 整体替换（导入用）；list 里的卡组会被逐张写入 */
  function replaceAll(list) {
    readIndex().forEach(function (id) { rawDel(PREFIX + id); });
    writeIndex([]);
    (list || []).forEach(upsertDeck);
  }

  function clearAll() {
    readIndex().forEach(function (id) { rawDel(PREFIX + id); });
    writeIndex([]);
    LEGACY.forEach(rawDel);
  }

  /** 旧版单 key 数据 -> 每卡组一 key */
  function migrateLegacy() {
    if (readIndex().length) {
      // 已经有新结构，只清理可能残留的旧键
      var hasNew = loadDecks().length > 0;
      if (hasNew) LEGACY.forEach(function (k) { if (rawGet(k) != null) rawDel(k); });
      return;
    }
    LEGACY.forEach(function (k) {
      var s = rawGet(k);
      if (s == null) return;
      var list;
      try { list = JSON.parse(s); } catch (e) { list = null; }
      if (Array.isArray(list)) {
        list.forEach(function (d) { if (d && d.id) upsertDeck(d); });
      }
      rawDel(k);
    });
  }

  /** 调试/测试用：把底层键值整体快照出来比对 */
  function dump() {
    var idx = readIndex(), o = { index: idx.slice() };
    idx.forEach(function (id) { o[id] = rawGet(PREFIX + id); });
    return o;
  }

  var api = {
    useStorage: useStorage,
    loadDecks: loadDecks,
    getDeck: getDeck,
    upsertDeck: upsertDeck,
    removeDeck: removeDeck,
    replaceAll: replaceAll,
    clearAll: clearAll,
    migrateLegacy: migrateLegacy,
    dump: dump,
    KEY_INDEX: IDX,
    KEY_PREFIX: PREFIX
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BACore = global.BACore || {};
  global.BACore.store = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
