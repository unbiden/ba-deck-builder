/* 断箭配卡台 · 卡组模型（core/deck.js）
 *
 * 卡组对象的 schema 版本号放在数据里（`v`），不再靠 localStorage 的 key 名区分。
 * 这样升级模型时可以就地迁移，而不是丢掉用户数据。
 *
 * 历史：
 *   v2（v0.6）trans[uid] = "运输单位id"（字符串）
 *   v3（v0.7）trans[uid] = { id, n }；新增 modsTr（运输车改装）
 *
 * 浏览器：window.BACore.deck　Node：require('./core/deck.js')
 */
(function (global) {
  'use strict';

  var SCHEMA = 3;

  /** 新建一张空卡组 */
  function newDeck(country) {
    return {
      v: SCHEMA,
      id: 'd' + Date.now().toString(36) + Math.floor(Math.random() * 1e3).toString(36),
      name: '', country: country || 1, specs: [],
      entries: {},      // uid -> 数量（1 个条目 = 1 个槽）
      mods: {},         // uid -> { 改装槽id: 选项id }
      trans: {},        // uid -> { id: 运输单位id, n: 运输数量 }
      modsTr: {},       // uid -> { 改装槽id: 选项id }（运输车自己的改装）
      createdAt: Date.now()
    };
  }

  function toNum(x) {
    var n = Number(x);
    return isFinite(n) ? n : x;
  }

  /** 旧格式 -> 当前 schema（就地修改，返回同一个对象） */
  function migrate(d) {
    var from = Number(d.v) || 0;

    // entries：确保是「uid -> 正整数」
    var e = {};
    Object.keys(d.entries || {}).forEach(function (k) {
      var n = Number(d.entries[k]);
      if (isFinite(n) && n > 0) e[toNum(k)] = Math.round(n);
    });
    d.entries = e;

    // trans：v2 是字符串，v3 起是 { id, n }
    var t = {};
    Object.keys(d.trans || {}).forEach(function (uid) {
      var x = d.trans[uid];
      if (x == null) return;
      if (typeof x === 'string' || typeof x === 'number') {
        t[toNum(uid)] = { id: toNum(x), n: 1 };          // v2 迁移
      } else if (typeof x === 'object' && x.id != null) {
        t[toNum(uid)] = { id: toNum(x.id), n: Math.max(1, Math.round(Number(x.n) || 1)) };
      }
    });
    d.trans = t;

    // mods / modsTr：值统一成数字，避免严格相等比较失败
    ['mods', 'modsTr'].forEach(function (key) {
      var m = {};
      Object.keys(d[key] || {}).forEach(function (uid) {
        var sel = d[key][uid];
        if (!sel || typeof sel !== 'object') return;
        var o = {};
        Object.keys(sel).forEach(function (slot) { o[toNum(slot)] = toNum(sel[slot]); });
        if (Object.keys(o).length) m[toNum(uid)] = o;
      });
      d[key] = m;
    });

    d.specs = (d.specs || []).map(toNum);
    d.country = toNum(d.country) || 1;
    d.name = d.name || '';
    d.v = SCHEMA;
    if (from && from !== SCHEMA) d._migratedFrom = from;
    return d;
  }

  /** 规范化：保证形状 + 必要时迁移。已是最新版本时走快路径。 */
  function normDeck(d) {
    if (!d || typeof d !== 'object') return newDeck();
    if (d.v === SCHEMA) {
      d.specs = d.specs || [];
      d.entries = d.entries || {};
      d.mods = d.mods || {};
      d.trans = d.trans || {};
      d.modsTr = d.modsTr || {};
      return d;
    }
    return migrate(d);
  }

  /** 提交前清理：把已经不在卡组里的单位的改装/运输数据删掉 */
  function pruneDeck(d) {
    normDeck(d);
    ['mods', 'trans', 'modsTr'].forEach(function (k) {
      Object.keys(d[k] || {}).forEach(function (uid) {
        if (!d.entries[uid]) delete d[k][uid];
      });
    });
    return d;
  }

  var api = {
    SCHEMA: SCHEMA,
    newDeck: newDeck,
    migrate: migrate,
    normDeck: normDeck,
    pruneDeck: pruneDeck
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BACore = global.BACore || {};
  global.BACore.deck = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
