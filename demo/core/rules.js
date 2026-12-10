/* 断箭配卡台 · 规则层（core/rules.js）
 * 纯函数：输入卡组对象，输出点数/校验/武器配置，不碰 DOM、不碰存储。
 * 浏览器：<script src="core/deck.js"></script> 之后再加载本文件 → window.BACore.rules
 * Node：  require('./core/rules.js')（会自动 require deck.js）
 */

(function (global) {
  'use strict';

  var deckMod = (typeof module !== 'undefined' && module.exports)
    ? require('./deck.js')
    : (global.BACore && global.BACore.deck);
  var normDeck = function (d) { return deckMod.normDeck(d); };

  var D = null, SEC = [], UNITS = [], UNIT = {}, SPEC = {}, COUNTRY = {}, TUR = {}, TURN = {};
  var CFG = { ratio: 1.10 };

  /** 注入游戏数据，建立索引（app 启动时调一次） */
  function useData(d) {
    D = d;
    SEC = d.sections || [];
    UNITS = d.units || [];
    UNIT = {}; (d.units || []).forEach(function (u) { UNIT[u.id] = u; });
    SPEC = {}; (d.specs || []).forEach(function (s) { SPEC[s.id] = s; });
    COUNTRY = {}; (d.countries || []).forEach(function (c) { COUNTRY[c.id] = c; });
    TUR = d.turrets || {};
    TURN = d.turretNames || {};
  }
  /** 分区可超比例等运行期配置 */
  function configure(c) { if (c && c.ratio) CFG.ratio = c.ratio; }
  function getData() { return D; }
  /** 千分位整数（校验文案要用，视图层也用） */
  function fmt(n) {
    n = Number(n || 0);
    var s = String(Math.round(n)), out = '';
    while (s.length > 3) { out = ',' + s.slice(-3) + out; s = s.slice(0, -3); }
    return s + out;
  }

  /* ================= 规则引擎 ================= */
  function capsOf(deck) {
    var out = {};
    SEC.forEach(function (s) {
      var pts = 0, slots = 0;
      (deck.specs || []).forEach(function (id) {
        var sp = SPEC[id]; if (!sp) return;
        pts += (sp.points && sp.points[s.key]) || 0;
        slots += (sp.slots && sp.slots[s.key]) || 0;
      });
      out[s.key] = { points: pts, slots: slots };
    });
    return out;
  }

  function maxSlotsOf(deck) {
    var n = 0;
    (deck.specs || []).forEach(function (id) { n += (SPEC[id] || {}).maxSlots || 0; });
    return n;
  }

  function totalCapOf(deck) {
    var c = COUNTRY[deck.country] || {};
    return c.maxPoints || 10000;
  }

  function unitLimit(u, deck) {
    var best = 0;
    (deck.specs || []).forEach(function (sid) {
      if ((u.specs || []).indexOf(sid) < 0) return;
      var n = (u.maxAvail && u.maxAvail[String(sid)]) || 1;
      if (n > best) best = n;
    });
    return best || 1;
  }

  function unitAllowed(u, deck) {
    if (u.country !== deck.country) return false;
    if (!deck.specs || !deck.specs.length) return false;
    for (var i = 0; i < (u.specs || []).length; i++) {
      if (deck.specs.indexOf(u.specs[i]) >= 0) return true;
    }
    return false;
  }

  function findOpt(slot, oid) {
    for (var i = 0; i < slot.opts.length; i++) if (slot.opts[i].id === oid) return slot.opts[i];
    return null;
  }

  function defaultOpt(slot) {
    for (var i = 0; i < slot.opts.length; i++) if (slot.opts[i].d) return slot.opts[i];
    return slot.opts[0] || null;
  }

  function modsOf(deck, uid) { return (deck.mods || {})[uid] || {}; }

  function modCost(deck, uid, u) {
    var sel = modsOf(deck, uid), extra = 0;
    (u.mods || []).forEach(function (sl) {
      var oid = sel[sl.id]; if (oid == null) return;
      var o = findOpt(sl, oid);
      if (o) extra += (o.c || 0);
    });
    return extra;
  }

  function modsTrOf(deck, uid) { return (deck.modsTr || {})[uid] || {}; }

  function transModCost(deck, uid) {
    var t = transOf(deck, uid); if (!t) return 0;
    var sel = modsTrOf(deck, uid), extra = 0;
    (t.u.mods || []).forEach(function (sl) {
      var oid = sel[sl.id]; if (oid == null) return;
      var o = findOpt(sl, oid);
      if (o) extra += (o.c || 0);
    });
    return extra;
  }

  function transOf(deck, uid) {
    var t = (deck.trans || {})[uid];
    if (!t || !UNIT[t.id]) return null;
    return { u: UNIT[t.id], n: t.n || 1 };
  }

  function unitCost(deck, uid) {
    var u = UNIT[uid]; if (!u) return 0;
    return (u.cost || 0) + modCost(deck, uid, u);
  }

  function entryCost(deck, uid) {
    var u = UNIT[uid], n = deck.entries[uid] || 0;
    if (!u || !n) return 0;
    var total = unitCost(deck, uid) * n;
    var t = transOf(deck, uid);
    if (t) total += ((t.u.cost || 0) + transModCost(deck, uid)) * t.n;
    return total;
  }

  function stats(deck) {
    normDeck(deck);
    var caps = capsOf(deck), points = {}, slots = {};
    SEC.forEach(function (s) { points[s.key] = 0; slots[s.key] = 0; });
    var total = 0, units = 0, entries = 0;
    Object.keys(deck.entries).forEach(function (uid) {
      var u = UNIT[uid], n = deck.entries[uid];
      if (!u || !n) return;
      var c = entryCost(deck, uid);
      if (points[u.section] === undefined) { points[u.section] = 0; slots[u.section] = 0; }
      points[u.section] += c;
      slots[u.section] += 1;
      total += c; units += n; entries += 1;
    });
    return {
      caps: caps, points: points, slots: slots,
      total: total, units: units, entries: entries,
      totalCap: totalCapOf(deck), maxSlots: maxSlotsOf(deck)
    };
  }

  function validate(deck) {
    var st = stats(deck), checks = [];
    checks.push([st.total <= st.totalCap, '总点数', fmt(st.total) + ' / ' + fmt(st.totalCap)]);
    SEC.forEach(function (s) {
      var cap = st.caps[s.key] || { points: 0, slots: 0 };
      var p = st.points[s.key] || 0, sl = st.slots[s.key] || 0;
      if (!cap.points && !cap.slots) return;
      if (cap.points) {
        var lim = Math.round(cap.points * CFG.ratio);
        checks.push([p <= lim, s.name + '点数', fmt(p) + ' / ' + fmt(lim)]);
      }
      if (cap.slots) checks.push([sl <= cap.slots, s.name + '槽位', sl + ' / ' + cap.slots]);
    });
    if (st.maxSlots) checks.push([st.entries <= st.maxSlots, '卡组槽位', st.entries + ' / ' + st.maxSlots]);
    if ((deck.specs || []).length !== 2) checks.push([false, '需要 2 个专精', (deck.specs || []).length + ' / 2']);
    Object.keys(deck.entries).forEach(function (uid) {
      var u = UNIT[uid]; if (!u || !deck.entries[uid]) return;
      var lim = unitLimit(u, deck), n = deck.entries[uid];
      if (n > lim) checks.push([false, u.name + ' 数量上限', n + ' / ' + lim]);
    });
    Object.keys(deck.entries).forEach(function (uid) {
      var t = transOf(deck, uid); if (!t) return;
      var u = UNIT[uid];
      if ((u.squad || 0) > 0) {
        var have = (t.u.seats || 0) * t.n;
        checks.push([have >= u.squad, u.name + ' 运输座位', have + ' / ' + u.squad]);
      } else {
        var lf = t.u.lift || 0;
        checks.push([lf >= (u.w || 0), u.name + ' 运输载重', lf + 't / ' + (u.w || 0) + 't']);
      }
    });
    return { st: st, checks: checks, ok: checks.every(function (c) { return c[0]; }) };
  }

  function statOf(deck, uid) {
    var u = UNIT[uid]; if (!u) return {};
    var mobId = u.mob || 0, senId = u.s || 0, armorId = u.a || 0, stealth = u.stealth || 1;
    var sel = modsOf(deck, uid);
    (u.mods || []).forEach(function (sl) {
      var oid = sel[sl.id]; if (oid == null) return;
      var o = findOpt(sl, oid); if (!o) return;
      if (o.m) mobId = o.m;
      if (o.s) senId = o.s;
      if (o.a) armorId = o.a;
      if (o.st) stealth = o.st;
    });
    return {
      mob: (D.mobility || {})[mobId] || {},
      opt: (D.optics || {})[senId] || {},
      sen: (D.sensors || {})[senId] || {},
      arm: (D.armors || {})[armorId] || {},
      stealth: stealth
    };
  }

  /* ---------- 武器 / 炮塔 ---------- */
  function weaponMap(u) {
    var m = {};
    (u.weapons || []).forEach(function (w) { if (m[w.i] === undefined) m[w.i] = w; });
    return m;
  }

  function activeTurrets(deck, uid, u) {
    var sel = modsOf(deck, uid), act = {}, referenced = {};
    // 哪些炮塔是「能被改装换掉」的
    (u.mods || []).forEach(function (sl) {
      sl.opts.forEach(function (o) { (o.tw || []).forEach(function (t) { referenced[t] = 1; }); });
    });
    // 固定炮塔（没有任何选项能替换）始终在
    (u.tur || []).forEach(function (t) { if (!referenced[t]) act[t] = 1; });
    // 加上默认选项 / 已选选项装上的炮塔
    (u.mods || []).forEach(function (sl) {
      var oid = sel[sl.id];
      var o = (oid != null) ? findOpt(sl, oid) : defaultOpt(sl);
      if (o && o.tw) o.tw.forEach(function (t) { act[t] = 1; });
    });
    return act;
  }

  function weaponGroups(deck, uid, u) {
    var wm = weaponMap(u), act = activeTurrets(deck, uid, u);
    var groups = [], seen = {};
    // A weapon can occur on multiple turret variants. Its visible group must
    // prefer an equipped variant before a collapsed, unequipped one.
    var turrets = (u.tur || []).slice().sort(function (a, b) { return Number(!!act[b]) - Number(!!act[a]); });
    turrets.forEach(function (tid) {
      var list = [];
      (TUR[tid] || []).forEach(function (wid) {
        var w = wm[wid];
        if (w && !seen[wid]) { seen[wid] = 1; list.push(w); }
      });
      if (!list.length) return;
      groups.push({ tid: tid, name: TURN[tid] || ('炮塔 ' + tid), weapons: list, active: !!act[tid] });
    });
    var rest = [];
    (u.weapons || []).forEach(function (w) { if (!seen[w.i]) { seen[w.i] = 1; rest.push(w); } });
    if (rest.length) groups.push({ tid: 0, name: '其它武器', weapons: rest, active: false, other: true });
    groups.sort(function (a, b) { return (a.other ? 1 : 0) - (b.other ? 1 : 0); });
    return groups;
  }

  /** 某个改装选项会带上/变成的武器。
   *  两条链路：
   *    - o.tw：换炮塔（坦克/飞机），武器挂在炮塔上
   *    - o.ru：替换整车型号（步兵班组换装走这条），武器在变体单位记录里
   */
  function weaponById(u, wid) {
    var inline = null;
    (u.weapons || []).forEach(function (w) { if (w.i === wid && !inline) inline = w; });
    if (inline) return inline;
    var info = (D.weaponInfo || {})[String(wid)];
    if (!info) return null;
    return { i: wid, n: info.n, q: 1, ic: info.ic, pen: info.pen, rng: info.rng, dmg: info.dmg };
  }

  function optionWeapons(u, o) {
    if (!o) return [];
    var out = [], seen = {};
    if (o.tw && o.tw.length) {
      var wm = weaponMap(u);
      o.tw.forEach(function (tid) {
        (TUR[tid] || []).forEach(function (wid) {
          if (wm[wid] && !seen[wid]) { seen[wid] = 1; out.push(wm[wid]); }
        });
      });
    }
    if (o.ru) {
      ((D.unitWeapons || {})[String(o.ru)] || []).forEach(function (wid) {
        if (seen[wid]) return;
        var w = weaponById(u, wid);
        if (w) { seen[wid] = 1; out.push(w); }
      });
    }
    return out;
  }

  function slotTypeName(t) { return (D.slotTypeName || {})[String(t)] || '改装'; }

  function currentOpt(deck, uid, slot) {
    var sel = modsOf(deck, uid), oid = sel[slot.id];
    return (oid != null) ? findOpt(slot, oid) : defaultOpt(slot);
  }

  function isSlotDefault(deck, uid, slot) { return modsOf(deck, uid)[slot.id] == null; }

  /** 从 a 选项换到 b 选项，武器增减了什么（按名称比较，同名的弹药变体不算变化） */
  function weaponDelta(u, a, b) {
    var wa = optionWeapons(u, a), wb = optionWeapons(u, b);
    var ka = {}, kb = {};
    wa.forEach(function (w) { ka[w.n] = 1; });
    wb.forEach(function (w) { kb[w.n] = 1; });
    return {
      add: wb.filter(function (w) { return !ka[w.n]; }),
      del: wa.filter(function (w) { return !kb[w.n]; })
    };
  }

  /** 该单位当前选中的改装，相对「全默认」带来的武器增减 */
  function unitWeaponSwap(deck, uid, u) {
    var add = [], del = [], seen = {};
    (u.mods || []).forEach(function (sl) {
      if (isSlotDefault(deck, uid, sl)) return;
      var cur = currentOpt(deck, uid, sl), def = defaultOpt(sl);
      var d = weaponDelta(u, def, cur);
      d.add.forEach(function (w) { if (!seen[w.n]) { seen[w.n] = 'a'; add.push(w); } });
      d.del.forEach(function (w) { if (!seen[w.n]) { seen[w.n] = 'd'; del.push(w); } });
    });
    // 同名的不显示为「删除了」
    del = del.filter(function (w) { return seen[w.n] !== 'a'; });
    return { add: add, del: del };
  }

  /** 按名称去重（同名不同弹药只显示一次） */
  function uniqByName(list) {
    var seen = {}, out = [];
    list.forEach(function (w) { if (!seen[w.n]) { seen[w.n] = 1; out.push(w); } });
    return out;
  }

  /** 卡片上的武器配备：当前配置实际拥有的武器，并标出哪些是改装带来的 */
  function cardLoadout(deck, uid, u) {
    var sw = unitWeaponSwap(deck, uid, u);
    var added = {}, removed = {};
    sw.add.forEach(function (w) { added[w.n] = 1; });
    sw.del.forEach(function (w) { removed[w.n] = 1; });
    var list = [], seen = {};
    (u.weapons || []).forEach(function (w) {
      if (seen[w.n]) return;
      seen[w.n] = 1;
      if (removed[w.n]) return;          // 改装换掉的武器不占位
      list.push({ w: w, isNew: !!added[w.n] });
    });
    sw.add.forEach(function (w) {
      if (seen[w.n]) return;
      seen[w.n] = 1;
      list.push({ w: w, isNew: true });
    });
    return { list: list, added: sw.add.length, removed: sw.del.length };
  }

  /* ---------- 运输候选 ---------- */
  function transportMode(u) { return (u.squad || 0) > 0 ? 'inf' : 'veh'; }

  function transportCandidates(deck, u) {
    var mode = transportMode(u), need = u.squad || 0, wt = u.w || 0;
    var order = { 4: 0, 8: 1, 16: 2, 32: 3 };
    return UNITS.filter(function (x) {
      if (x.country !== u.country) return false;
      if (x.id === u.id) return false;
      if (mode === 'inf') return (x.seats || 0) >= need;
      return (x.lift || 0) > 0 && (x.lift || 0) >= wt;
    }).sort(function (a, b) {
      var oa = order[a.type] === undefined ? 9 : order[a.type];
      var ob = order[b.type] === undefined ? 9 : order[b.type];
      if (oa !== ob) return oa - ob;
      return (a.cost || 0) - (b.cost || 0);
    });
  }

  function transportFits(u, t) {
    if (!t) return true;
    if (transportMode(u) === 'inf') return (t.seats || 0) >= (u.squad || 0);
    return (t.lift || 0) >= (u.w || 0);
  }

  var api = { useData: useData, configure: configure, getData: getData, fmt, capsOf, maxSlotsOf, totalCapOf, unitLimit, unitAllowed, findOpt, defaultOpt, modsOf, modCost, modsTrOf, transModCost, transOf, unitCost, entryCost, stats, validate, statOf, weaponMap, activeTurrets, weaponGroups, weaponById, optionWeapons, slotTypeName, currentOpt, isSlotDefault, weaponDelta, unitWeaponSwap, uniqByName, cardLoadout, transportMode, transportCandidates, transportFits };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BACore = global.BACore || {};
  global.BACore.rules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
