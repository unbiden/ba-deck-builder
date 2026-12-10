// 装备 / 炮塔 / 运输 的端到端测试（v0.7）
// 用法：node _test/transport.js
const { boot } = require('./_boot');
const { ids, dbg, D, core } = boot();
const UNIT = dbg.UNIT;
let fail = 0;
const ok = (n, c, x) => { console.log((c ? 'OK   ' : 'FAIL ') + n + (x !== undefined ? ' :: ' + x : '')); if (!c) fail++; };

function deckFor(country, specs) {
  const d = dbg.newDeck(country);
  d.specs = specs;
  return d;
}
/** 打开某个单位的面板（面板依赖 view.deck） */
function openSheet(deck, uid) {
  dbg.setView({ name: 'build', deck: deck, section: 'veh', q: '' });
  dbg.openUnit(uid);
  return dbg._unit();
}

/* ---------- 1. 装备改属性 ---------- */
console.log('\n[1] 装备改变数值');
// 找一个「装上后机动 profile 的实际数值会变」的选项（只换 id 但数值相同的不算）
let mobUnit = null, mobSlot = null, mobOpt = null;
outer1:
for (const u of D.units) {
  if (!(u.mods || []).length) continue;
  for (const sl of u.mods) {
    for (const o of sl.opts) {
      if (!o.m || o.m === (u.mob || 0)) continue;
      const a = (D.mobility || {})[u.mob || 0] || {};
      const b = (D.mobility || {})[o.m] || {};
      if (JSON.stringify(a) !== JSON.stringify(b)) { mobUnit = u; mobSlot = sl; mobOpt = o; break outer1; }
    }
  }
}
ok('存在改变机动的改装', !!mobUnit, mobUnit ? mobUnit.name : '无');
if (mobUnit) {
  const deck = deckFor(mobUnit.country, [mobUnit.specs[0]]);
  const before = dbg.statOf(deck, mobUnit.id);
  deck.mods[mobUnit.id] = {}; deck.mods[mobUnit.id][mobSlot.id] = mobOpt.id;
  const after = dbg.statOf(deck, mobUnit.id);
  ok('机动数据随装备变化', JSON.stringify(before.mob) !== JSON.stringify(after.mob),
    JSON.stringify(before.mob) + ' -> ' + JSON.stringify(after.mob));
  ok('改装点数计入单位点数',
    dbg.unitCost(deck, mobUnit.id) === (mobUnit.cost || 0) + (mobOpt.c || 0),
    dbg.unitCost(deck, mobUnit.id) + ' = ' + mobUnit.cost + ' + ' + (mobOpt.c || 0));
}

/* ---------- 2. 换炮塔 -> 武器面板 ---------- */
console.log('\n[2] 换炮塔后的武器面板');
let tUnit = null, tSlot = null, tOpt = null;
outer:
for (const u of D.units) {
  if (!(u.tur || []).length) continue;
  for (const sl of (u.mods || [])) {
    for (const o of sl.opts) {
      if (o.tw && o.tw.length && !o.d && dbg.optionWeapons(u, o).length > 0) {
        tUnit = u; tSlot = sl; tOpt = o; break outer;
      }
    }
  }
}
ok('找到可换炮塔且带武器的单位', !!tUnit, tUnit ? tUnit.name + ' / ' + tOpt.n : '无');
if (tUnit) {
  const deck = deckFor(tUnit.country, [tUnit.specs[0]]);
  deck.entries[tUnit.id] = 1;
  const S = openSheet(deck, tUnit.id);
  const baseHtml = S.html('weapons');
  ok('武器页按炮塔分组渲染', /class="turret/.test(baseHtml), (baseHtml.match(/class="turret/g) || []).length + ' 组');
  ok('武器页显示炮塔名', /class="nm"/.test(baseHtml));
  const activeOf = h => Array.from(h.matchAll(/data-equipped="true"[^>]*>[\s\S]*?class="nm">([^<]*)/g), match => match[1]).sort().join('|');
  const baseActive = activeOf(baseHtml);

  deck.mods[tUnit.id] = {}; deck.mods[tUnit.id][tSlot.id] = tOpt.id;
  const S2 = openSheet(deck, tUnit.id);
  const newHtml = S2.html('weapons');
  const newActive = activeOf(newHtml);
  ok('换装后「已装」炮塔集合变化', baseActive !== newActive,
    '[' + baseActive + '] -> [' + newActive + ']');

  const modHtml = S2.html('mods');
  ok('每个槽均显示其当前配置', (modHtml.match(/class="slot-value"/g) || []).length === tUnit.mods.length);
  ok('槽位默认收起且无备选项堆叠', (modHtml.match(/aria-expanded="false"/g) || []).length === tUnit.mods.length && !/data-mod=/.test(modHtml));
  const selectedRow = dbg.modOptionRow(tUnit, tSlot, tOpt, deck, tUnit.id);
  ok('选中项有明确选中状态且再次选择价格不变', /aria-pressed="true"/.test(selectedRow) && /class="choice-price">0 点</.test(selectedRow));

  // 与「默认选项」比较（当前已选中 tOpt，自己和自己比是 0）
  const defOpt = tSlot.opts.find(o => o.d) || tSlot.opts[0];
  const d2 = dbg.weaponDelta(tUnit, defOpt, tOpt);
  ok('weaponDelta 可计算默认→选中的增减', d2.add.length + d2.del.length > 0,
    '+' + d2.add.length + ' / −' + d2.del.length);
  const sw = dbg.unitWeaponSwap(deck, tUnit.id, tUnit);
  ok('unitWeaponSwap 反映整机改装结果', sw.add.length > 0, '+' + sw.add.length);
}

// 旧卡组可能显式保存带价格的默认选项。显示的“单价变化”必须与核心规则的实际账目一致。
{
  let tested = 0;
  const mismatch = [];
  function shownDelta(row) {
    const price = row.match(/class="choice-price">([+−\-]?[\d,]+) 点</);
    return price ? Number(price[1].replace('−', '-').replace(/,/g, '')) : NaN;
  }
  for (const unit of D.units) {
    for (const slot of unit.mods || []) {
      const standard = slot.opts.find(o => o.d) || slot.opts[0];
      if (!standard || !standard.c || slot.opts.length < 2) continue;
      const deck = deckFor(unit.country, unit.specs.slice(0,2));
      for (const transport of [false, true]) {
        const owner = transport ? D.units.find(u => u.country === unit.country && u.id !== unit.id).id : unit.id;
        const selections = transport ? deck.modsTr : deck.mods;
        if (transport) deck.trans[owner] = {id:unit.id, n:1};
        const cost = () => transport ? dbg.transModCost(deck, owner) : dbg.unitCost(deck, owner);
        for (const candidate of slot.opts) {
          selections[owner] = {[slot.id]:standard.id};
          const before = cost();
          const row = dbg.modOptionRow(unit, slot, candidate, deck, owner, transport);
          selections[owner][slot.id] = candidate.id;
          const expected = cost() - before;
          if (shownDelta(row) !== expected) mismatch.push([unit.name, slot.id, candidate.id, transport, shownDelta(row), expected]);
          tested++;
        }
      }
    }
  }
  ok('历史卡组及运输车显式默认配置的差价符合配卡规则', tested > 0 && !mismatch.length,
    mismatch.length ? JSON.stringify(mismatch.slice(0,3)) : tested + ' 项');
}

/* ---------- 2b. 卡片正面直接改装 ---------- */
console.log('\n[2b] 卡片正面直接改装');
{
  const deck = deckFor(1, [7, 8]);
  dbg.setView({ name: 'build', deck: deck, section: 'veh', q: '' });
  const u = D.units.find(x => x.section === 'veh' && x.country === 1 &&
    (x.mods || []).length >= 2 && dbg.unitAllowed(x, deck));
  ok('找到有多槽改装的载具', !!u, u ? u.name + ' ' + u.mods.length + ' 槽' : '无');
  if (u) {
    deck.entries[u.id] = 1;
    const cand = u.mods[0].opts.find(o => !o.d) || u.mods[0].opts[0];
    const row = dbg.modOptionRow(u, u.mods[0], cand, deck, u.id);
    ok('改装行提供可见名称与差价', /class="choice-name">[^<]+/.test(row) && /class="choice-price">[^<]+ 点</.test(row));
    ok('改装行显示槽位类别名', /型号|机动|武器|传感|装甲|防护|班组/.test(dbg.slotTypeName(u.mods[0].t) + ' ' + row));
    const opt = u.mods[0].opts.find(o => !o.d && dbg.optionWeapons(u, o).length > 0);
    if (opt) {
      deck.mods[u.id] = {}; deck.mods[u.id][u.mods[0].id] = opt.id;
      const sw = dbg.unitWeaponSwap(deck, u.id, u);
      ok('选中后能生成卡片上的武器变化摘要', sw.add.length + sw.del.length > 0,
        sw.add.slice(0, 2).map(w => '+' + w.n).join(' ') + ' ' + sw.del.slice(0, 2).map(w => '−' + w.n).join(' '));
    } else {
      ok('该槽没有改变武器的选项（跳过摘要检查）', true);
    }
  }
}

/* ---------- 2c. 步兵班组换装（走 ReplaceUnitId，武器在变体单位里） ---------- */
console.log('\n[2c] 步兵换装的武器变化（回归：曾误报「不影响武器」）');
{
  const hits = [];
  for (const u of D.units) {
    if (u.section !== 'inf') continue;
    for (const sl of (u.mods || [])) {
      const def = sl.opts.filter(o => o.d)[0] || sl.opts[0];
      for (const o of sl.opts) {
        if (!o.ru || o === def) continue;
        const d = dbg.weaponDelta(u, def, o);
        if (d.add.length) hits.push({ u, sl, def, o, d });
      }
    }
  }
  ok('步兵里存在「换装改变武器」的选项', hits.length > 0, hits.length + ' 个');
  ok('步兵换装被判定为有武器变化（不是「不影响武器」）', hits.length >= 20, hits.length + ' 个');

  if (hits.length) {
    const h = hits[0];
    ok('换装能算出新增武器', h.d.add.length > 0,
      h.u.name + ' / ' + h.o.n + ' -> +' + h.d.add.map(w => w.n).join(', '));
    ok('新增武器带有名字（来自变体单位的武器表）', h.d.add.every(w => w.n && w.n.length),
      h.d.add.map(w => w.n).join(', '));

    const deck = { id:'inf', country:h.u.country, specs:[h.u.specs[0]],
      entries:{}, mods:{}, trans:{}, modsTr:{} };
    deck.entries[h.u.id] = 1;
    deck.mods[h.u.id] = {}; deck.mods[h.u.id][h.sl.id] = h.o.id;
    const sw = dbg.unitWeaponSwap(deck, h.u.id, h.u);
    ok('unitWeaponSwap 对步兵生效', sw.add.length > 0, '+' + sw.add.length + ' −' + sw.del.length);

    const lo = dbg.cardLoadout(deck, h.u.id, h.u);
    ok('卡片武器配备里出现改装新增的武器',
      lo.list.some(x => x.isNew && h.d.add.some(a => a.n === x.w.n)),
      lo.list.filter(x => x.isNew).map(x => x.w.n).slice(0, 4).join(', '));
    ok('被换掉的武器不再出现在卡片上',
      lo.list.every(x => !h.d.del.some(dd => dd.n === x.w.n)),
      lo.list.map(x => x.w.n).slice(0, 5).join(', '));

    // 改装行文字要用「未改装」的卡组算，否则自己跟自己比是 0
    const deck0 = { id:'inf0', country:h.u.country, specs:[h.u.specs[0]],
      entries:{}, mods:{}, trans:{}, modsTr:{} };
    deck0.entries[h.u.id] = 1;
    const row = dbg.modOptionRow(h.u, h.sl, h.o, deck0, h.u.id);
    ok('换装备选保留真实选项编号', row.includes('data-opt="' + h.o.id + '"') && /aria-pressed="false"/.test(row));
    ok('单行选择中不重复列出武器清单', !/不影响武器|class="dl"/.test(row));

    // 默认选项本身不产生增减
    const rowDef = dbg.modOptionRow(h.u, h.sl, h.def, deck0, h.u.id);
    ok('基础配置标记默认且差价为零',
      rowDef.includes('默认') && /aria-pressed="true"/.test(rowDef) && /class="choice-price">0 点</.test(rowDef));
  }
}

/* ---------- 3. 步兵运输：座位 ---------- */
console.log('\n[3] 步兵运输');
const inf = D.units.find(u => u.country === 1 && u.squad > 0 && (u.specs || []).length);
const deckI = deckFor(1, [7, 8]);
deckI.entries[inf.id] = 1;
const SI = openSheet(deckI, inf.id);
const transHtml = SI.html('trans');
ok('步兵运输页按「地面载具/直升机/运输机」分组', /地面载具/.test(transHtml));
ok('运输候选显示座位数', /座/.test(transHtml));
ok('步兵运输页有「不搭载」选项', /不搭载/.test(transHtml));

const cands = dbg.transportCandidates(deckI, inf);
const ground = cands.filter(x => x.type === 4);
ok('候选中地面载具占多数', ground.length >= cands.length * 0.4,
  '地面 ' + ground.length + ' / 总 ' + cands.length);
ok('候选含真实运输载具（BTR-82/BMP/BMD 等）',
  cands.some(x => /BTR|BMP|BMD|Kurganets|Typhoon|Stryker|Humvee/i.test(x.name)),
  cands.slice(0, 4).map(x => x.name).join(', '));

deckI.trans[inf.id] = { id: ground[0].id, n: 2 };
const S2I = openSheet(deckI, inf.id);
const t2 = S2I.html('trans');
ok('选中运输后显示数量选项', /运输数量/.test(t2));
ok('选中运输后显示运输车改装（若有）', /运输车改装/.test(t2) || !(ground[0].mods || []).length);
const vI = dbg.validate(deckI);
const seat = vI.checks.filter(c => c[1].indexOf('运输座位') >= 0);
ok('座位校验按份数累计', seat.length === 1 && seat[0][0],
  seat.length ? seat[0][1] + ' ' + seat[0][2] : '缺校验');

/* ---------- 4. 载具装车辆：载重 ---------- */
console.log('\n[4] 载具装车辆');
const tank = D.units.find(u => u.country === 1 && u.section === 'veh' && (u.specs || []).length && (u.w || 0) > 40);
ok('找到重载具', !!tank, tank ? tank.name + ' ' + tank.w + 't' : '无');
const deckV = deckFor(1, [7, 8]);
deckV.entries[tank.id] = 1;
const SV = openSheet(deckV, tank.id);
const vh = SV.html('trans');
ok('载具运输页提示按「整备重量」筛选', /整备重量/.test(vh));
ok('载具运输页显示载重吨位', /吨/.test(vh));
const vc = dbg.transportCandidates(deckV, tank);
ok('重载具候选全部载重达标', vc.every(x => (x.lift || 0) >= tank.w), vc.length + ' 个候选');
ok('重载具候选里没有轻型卡车', vc.every(x => (x.lift || 0) >= 40),
  vc.map(x => x.name + '(' + x.lift + 't)').join(', ') || '无');
if (vc.length) {
  deckV.trans[tank.id] = { id: vc[0].id, n: 1 };
  const vV = dbg.validate(deckV);
  const load = vV.checks.filter(c => c[1].indexOf('运输载重') >= 0);
  ok('载重校验出现在校验项里', load.length === 1, load.length ? load[0][1] + ' ' + load[0][2] : '缺');
  const st = dbg.stats(deckV);
  const expect = dbg.unitCost(deckV, tank.id) + (vc[0].cost || 0);
  ok('运输点数计入条目', st.total === expect, st.total + ' vs ' + expect);
}

/* ---------- 5. 步行的默认状态 ---------- */
console.log('\n[5] 不搭载');
const deckN = deckFor(1, [7, 8]);
deckN.entries[inf.id] = 2;
const st0 = dbg.stats(deckN);
ok('不搭载时只算单位点数', st0.total === dbg.unitCost(deckN, inf.id) * 2,
  st0.total + ' = ' + dbg.unitCost(deckN, inf.id) + ' × 2');

console.log('\n' + (fail ? 'FAILURES: ' + fail : 'ALL PASS'));
process.exit(fail ? 1 : 0);
