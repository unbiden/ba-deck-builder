// 配卡规则回归：校验游戏数据、两国示例、运输、改装及分享。
const { boot } = require('./_boot');
const { isDeepStrictEqual } = require('node:util');
const { dbg, D, ids, decks: DECKS } = boot();

const SEC = D.sections, UNIT = dbg.UNIT, SPEC = dbg.SPEC;

let fail = 0;
const ok = (n, c, x) => { console.log((c?'  OK   ':'  FAIL ') + n + (x!==undefined?' :: '+x:'')); if(!c) fail++; };
const sum = o => Object.values(o).reduce((a,b)=>a+b,0);
const mkDeck = (specs, country) => ({ id:'t', name:'t', country:country||1, specs:specs.slice(),
  entries:{}, mods:{}, trans:{}, modsTr:{} });

/* ---------------- 1. 专精点数 ---------------- */
console.log('\n[1] 专精点数总和');
const totals = D.specs.map(s => sum(s.points));
ok('每个专精点数总和都是 5000', totals.every(t => t===5000), totals.join(','));
ok('两专精相加 = 10000 = 国家表 MaxPoints',
   D.countries.every(c => c.maxPoints === 10000) && totals.every(t => t*2 === 10000),
   JSON.stringify(D.countries.map(c => c.name+':'+c.maxPoints)));

/* ---------------- 2. 示例导入、分区上限与预算 ---------------- */
console.log('\n[2] 示例卡组校验');
const pointTotals = { 1:1005, 2:500 };
ok('两国各有一份示例', isDeepStrictEqual(DECKS.map(d => d.country).sort(), [1,2]));
ids.importmy.click();
const imported = dbg.loadDecks();
ok('首页导入两份示例', imported.length === 2);
const shareFields = ['name', 'country', 'specs', 'entries', 'mods', 'trans', 'modsTr'];
function sameSelection(a, b) {
  return !!b && shareFields.every(field => isDeepStrictEqual(a[field], b[field]));
}
for (const example of DECKS) {
  const saved = imported.find(d => d.country === example.country);
  ok('导入保留示例配置', sameSelection(example, saved), example.name);
  const d = JSON.parse(JSON.stringify(example));
  const v = dbg.validate(d);
  ok('示例通过全部校验', v.ok && v.st.total === pointTotals[d.country], d.name + ' ' + v.st.total + ' 点');
  ok('示例专精与单位属于所选国家', new Set(d.specs).size === 2 &&
    d.specs.every(id => SPEC[id].country === d.country) &&
    Object.keys(d.entries).every(id => UNIT[id] && dbg.unitAllowed(UNIT[id], d)));
  const caps = dbg.capsOf(d);
  ok('各分区点数与槽位均为两项专精之和', SEC.every(s => ['points','slots'].every(key =>
    caps[s.key][key] === d.specs.reduce((n, id) => n + (SPEC[id][key][s.key] || 0), 0))));
}
const overBudget = mkDeck([7,8], 1);
overBudget.entries[236] = 100;
const limits = dbg.validate(overBudget);
ok('超出总预算和单位数量会被拒绝', !limits.ok &&
  limits.checks.some(c => !c[0] && c[1] === '总点数') &&
  limits.checks.some(c => !c[0] && c[1].includes('数量上限')));

/* ---------------- 3. 槽位 = 条目数 ---------------- */
console.log('\n[3] 槽位占用口径');
const probe = mkDeck([3,5], 2);
const someUnit = D.units.find(u => u.section === 'veh') || D.units[0];
probe.entries[someUnit.id] = 3;
const st3 = dbg.stats(probe);
ok('1 个条目数量 3 => 占用 1 个槽', st3.slots[someUnit.section] === 1, '实际 ' + st3.slots[someUnit.section]);
ok('件数统计仍为 3', st3.units === 3, '实际 ' + st3.units);

/* ---------------- 4. 运输载具可达性 ---------------- */
console.log('\n[4] 运输载具可达性');
const transports = D.units.filter(u => !u.specs || !u.specs.length);
ok('无专精单位的数量 = 57（全部是运输载具）', transports.length === 57, transports.length);
const inf = D.units.find(u => u.squad > 0 && (u.specs||[]).length > 0 && u.country === 1);
const deckInf = mkDeck([7,8], 1);
const cands = dbg.transportCandidates(deckInf, inf);
const ground = cands.filter(x => x.type === 4);
const inOrphan = cands.filter(x => !x.specs || !x.specs.length);
ok('步兵的运输候选里包含无专精的地面载具', ground.length > 0 && inOrphan.length > 0,
   '候选 ' + cands.length + '，地面 ' + ground.length + '，其中无专精 ' + inOrphan.length);
ok('第一个候选是地面载具（不是运输机）', cands.length > 0 && cands[0].type === 4,
   cands.length ? cands[0].name + ' type=' + cands[0].type : '无');
ok('候选都满足座位 ≥ 班组', cands.every(x => (x.seats||0) >= inf.squad),
   '班组 ' + inf.squad);
ok('不会混进座位不够的载具', D.units.filter(u => (u.seats||0) < inf.squad).every(x => cands.indexOf(x) < 0));

/* ---------------- 5. 载具装车辆（按载重） ---------------- */
console.log('\n[5] 载具装车辆');
const tank = D.units.find(u => u.country === 1 && (u.w||0) > 40 && !(u.squad>0) && u.section === 'veh');
const deckVeh = mkDeck([7,8], 1);
const vc = dbg.transportCandidates(deckVeh, tank);
ok('找到整备重量 > 40 吨的载具', !!tank, tank ? tank.name + ' ' + tank.w + 't' : '无');
ok('重载具的候选全部载重 ≥ 自重', vc.every(x => (x.lift||0) >= (tank.w||0)),
   '候选 ' + vc.length + ' 个，门槛 ' + tank.w + 't');
ok('重载具的候选不含轻型载具', vc.every(x => (x.lift||0) > 0));
const light = D.units.find(u => u.country === 1 && (u.w||0) > 0 && (u.w||0) < 8 &&
                                !(u.squad>0) && u.section === 'veh' && (u.specs||[]).length);
if(light){
  const lc = dbg.transportCandidates(deckVeh, light);
  ok('轻型载具的候选比重载具多', lc.length > vc.length,
     light.name + ' ' + light.w + 't -> ' + lc.length + ' vs ' + vc.length + '（' + tank.name + ' ' + tank.w + 't）');
  ok('轻型载具的候选含地面卡车', lc.some(x => x.type === 4),
     lc.slice(0, 5).map(x => x.name).join(', '));
} else ok('找到轻型载具', false);

/* ---------------- 6. 换炮塔 -> 武器切换 ---------------- */
console.log('\n[6] 装备换炮塔 / 武器');
// 找一个「装上后真的会带来武器」的改装选项
let turretUnit = null, turretOpt = null, turretSlot = null;
outer:
for(const u of D.units){
  if(!(u.mods||[]).length || !(u.tur||[]).length) continue;
  const base = dbg.weaponGroups(mkDeck([u.specs[0]], u.country), u.id, u);
  if(!base.length) continue;
  for(const sl of u.mods){
    for(const o of sl.opts){
      if(o.tw && o.tw.length && !o.d && dbg.optionWeapons(u, o).length > 0){
        turretUnit = u; turretOpt = o; turretSlot = sl; break outer;
      }
    }
  }
}
ok('存在「带炮塔且带武器」的改装选项', !!turretUnit,
   turretUnit ? turretUnit.name + ' / ' + turretOpt.n : '无');
if(turretUnit){
  const deck = mkDeck([turretUnit.specs[0]], turretUnit.country);
  const before = dbg.weaponGroups(deck, turretUnit.id, turretUnit);
  const activeBefore = before.filter(g => g.active).map(g => g.tid).sort().join(',');

  deck.mods[turretUnit.id] = {};
  deck.mods[turretUnit.id][turretSlot.id] = turretOpt.id;
  const after = dbg.weaponGroups(deck, turretUnit.id, turretUnit);
  const activeAfter = after.filter(g => g.active).map(g => g.tid).sort().join(',');

  ok('装炮塔后「已装」的炮塔集合发生变化', activeBefore !== activeAfter,
     'before=[' + activeBefore + '] after=[' + activeAfter + ']');
  const ow = dbg.optionWeapons(turretUnit, turretOpt);
  ok('该选项能算出它带来的武器', ow.length > 0, ow.map(w => w.n).join(', '));
  ok('新装炮塔在分组里被标记为 active',
     after.some(g => g.active && turretOpt.tw.indexOf(g.tid) >= 0),
     after.filter(g => g.active).map(g => g.name).join(','));
  ok('武器分组覆盖了该单位全部武器',
     before.reduce((a,g)=>a+g.weapons.length,0) === (turretUnit.weapons||[]).length ||
     before.some(g => g.other),
     '分组合计 ' + before.reduce((a,g)=>a+g.weapons.length,0) + ' / 单位 ' + (turretUnit.weapons||[]).length);
} else ok('炮塔换装链路完整', false);

/* ---------------- 7. 运输点数按份数计 ---------------- */
console.log('\n[7] 运输点数');
const deckT = mkDeck([7,8], 1);
deckT.entries[inf.id] = 1;
const tr = dbg.transportCandidates(deckT, inf)[0];
if(tr){
  deckT.trans[inf.id] = { id: tr.id, n: 1 };
  const t1 = dbg.stats(deckT).total;
  deckT.trans[inf.id] = { id: tr.id, n: 3 };
  const t3 = dbg.stats(deckT).total;
  ok('运输点数随份数线性增长', t3 - t1 === (tr.cost||0) * 2, t1 + ' -> ' + t3 + '（载具 ' + tr.cost + ' 点/份）');
  const v = dbg.validate(deckT);
  const seatCheck = v.checks.filter(c => c[1].indexOf('运输座位') >= 0);
  ok('座位校验按份数累计', seatCheck.length > 0 && seatCheck.every(c => c[0]),
     JSON.stringify(seatCheck.map(c => c[1] + ' ' + c[2])));
} else ok('找到运输载具', false);

/* ---------------- 8. 分享口令往返 ---------------- */
console.log('\n[8] 分享口令');
for (const example of DECKS) {
  const back = dbg.unpackDeck(dbg.packDeck(example));
  ok('分享口令往返保留完整配置', sameSelection(example, back), example.name);
}

/* ---------------- 汇总 ---------------- */
console.log('\n' + (fail ? 'FAILURES: ' + fail : 'ALL PASS'));
process.exit(fail ? 1 : 0);
