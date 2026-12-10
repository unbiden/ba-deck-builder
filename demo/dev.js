/* 断箭配卡台 · Demo 专用引导（dev.js）
 *
 * 这里放的全是「演示/截图/深链」用的东西，不属于产品逻辑：
 *   ?auto=build                     生成一份带改装的示例卡组并直接进配卡页
 *     &sec=inf                      指定进入时的分区
 *   ?unit=9                         打开某单位的面板
 *     &tab=weapons|mods|trans        指定页签
 *     &modslot=<槽id|0>              直接开单槽改装快选
 *
 * 小程序移植时整个文件都不需要。
 * 依赖 app.js 暴露的 window.BA_DEBUG（同时也是测试用的桥）。
 */
(function () {
  'use strict';
  var dbg = window.BA_DEBUG;
  if (!dbg) return;
  var D = window.BA_DATA;
  var qs = (window.location && window.location.search) || '';
  if (!qs) return;

  var UNIT = dbg.UNIT;
  var UNITS = D.units;

  /* ---------- 示例卡组 ---------- */
  if (qs.indexOf('auto=build') >= 0) {
    var SEED_SPECS = [8, 15];
    var inSeed = function (u) {
      return (u.specs || []).some(function (s) { return SEED_SPECS.indexOf(s) >= 0; });
    };
    var d0 = dbg.newDeck(1);
    d0.id = 'demo_seed';                 // 固定 id，重复打开只覆盖不重复创建
    d0.name = '近卫坦克旅 · 示例';
    d0.specs = SEED_SPECS;

    var vehS = UNITS.filter(function (u) {
      return u.section === 'veh' && u.country === 1 && inSeed(u) && (u.mods || []).length;
    }).sort(function (a, b) { return (a.cost || 0) - (b.cost || 0); }).slice(0, 4);
    var infS = UNITS.filter(function (u) {
      return u.section === 'inf' && u.country === 1 && inSeed(u);
    }).slice(0, 2);
    var sample = vehS.concat(infS);
    sample.forEach(function (u, i) { d0.entries[u.id] = 1 + (i % 2); });

    // 带上改装，优先选会改变武器的选项，卡片上一眼能看到变化
    sample.forEach(function (u) {
      (u.mods || []).slice(0, 2).forEach(function (sl) {
        var cands = sl.opts.filter(function (x) { return !x.d; });
        if (!cands.length) return;
        var def = sl.opts.filter(function (x) { return x.d; })[0] || sl.opts[0];
        var pick = null;
        for (var i = 0; i < cands.length; i++) {
          if (dbg.weaponDelta(u, def, cands[i]).add.length) { pick = cands[i]; break; }
        }
        if (!pick) pick = cands[0];
        d0.mods[u.id] = d0.mods[u.id] || {};
        d0.mods[u.id][sl.id] = pick.id;
      });
    });
    dbg.upsertDeck(d0);

    var ms0 = qs.match(/[?&]sec=(\w+)/);
    dbg.setView({ name: 'build', deck: d0, section: (ms0 && ms0[1]) || 'veh', q: '', dirty: false });
    dbg.render();
  }

  /* ---------- 单位 / 改装深链 ---------- */
  var mu = qs.match(/[?&]unit=(\d+)/);
  if (!mu || !UNIT[mu[1]]) return;
  var uid = Number(mu[1]);
  var view = dbg.getView();
  if (view.name !== 'build') {
    dbg.setView({ name: 'build', deck: dbg.newDeck(1), section: UNIT[uid].section, q: '', dirty: false });
  }
  view = dbg.getView();
  if (!(view.deck.specs || []).length) view.deck.specs = [(UNIT[uid].specs || [8])[0]];

  var ms = qs.match(/[?&]modslot=(\d+)/);
  if (ms) {
    var slots = UNIT[uid].mods || [];
    var sid = Number(ms[1]) || (slots[0] && slots[0].id);
    if (!view.deck.entries[uid]) view.deck.entries[uid] = 1;
    dbg.openModSheet(uid, sid);
  } else {
    dbg.openUnit(uid);
    var mt = qs.match(/[?&]tab=(\w+)/);
    var lu = dbg._unit();
    if (mt && lu) lu.setTab(mt[1]);
  }
})();
