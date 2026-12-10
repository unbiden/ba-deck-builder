// 主流程冒烟测试（v0.7 新 UI）
// 用法：node _test/smoke.js
const { boot } = require('./_boot');
const { ids, store, dbg, D, core } = boot();

const app = ids['app'];
const snap = () => JSON.stringify(dbg.store.dump());   // 存储快照，用来断言「没写盘」
const log = [];
let fail = 0;
function step(name, fn) {
  try { fn(); log.push('OK   ' + name); }
  catch (e) { log.push('FAIL ' + name + ' :: ' + e.message); fail++; }
}
const need = (cond, msg) => { if (!cond) throw new Error(msg); };

step('首页渲染', () => {
  need(/我的卡组/.test(app.innerHTML), '缺卡组标题');
  need(/新建卡组/.test(app.innerHTML), '缺新建按钮');
});
step('数据规模', () => {
  need(D.units.length === 395, 'units=' + D.units.length);
  need(D.specs.length === 12, 'specs=' + D.specs.length);
  need(D.sections.length === 7, 'sections 应含后勤');
  need(Object.keys(D.turrets || {}).length > 500, 'turrets=' + Object.keys(D.turrets || {}).length);
});
step('进入设置', () => {
  ids['gear'].onclick();
  need(/id="rRatio"/.test(app.innerHTML), 'settings 未渲染');
  need(/配置备份/.test(app.innerHTML), '缺少配置备份');
});
step('返回', () => { ids['back'].onclick(); need(dbg.getView().name === 'list', '回不到首页'); });
step('新建', () => { ids['new'].onclick(); need(/新建卡组/.test(app.innerHTML), 'create 未渲染'); });
step('选国家 RU', () => { ids['nat'].children[0].onclick(); need(ids['spec'].children.length === 6, 'RU 专精数'); });
step('选专精1', () => { ids['spec'].children[0].onclick(); });
step('选专精2', () => { ids['spec'].children[1].onclick(); });
step('专精上限提示', () => {
  const c = ids['spec'].children[0];
  need(c.children.length > 0, '专精 chip 缺小字（点数/槽位）');
});
step('命名', () => { global.document.getElementById('dname').value = '近卫坦克旅 · 测试'; });
step('进入配卡', () => {
  ids['go'].onclick();
  need(ids['hero'].innerHTML.includes('近卫坦克旅 · 测试'), '缺少当前卡组名称');
  need(ids['tabs'].innerHTML.indexOf('data-sec') >= 0, 'tabs 未渲染');
  need(ids['dock'].innerHTML.indexOf('卡组') >= 0, 'dock 未渲染');
});
step('单位列表非空', () => {
  need(ids['grid'].innerHTML.indexOf('ucard') >= 0, 'grid 无卡片');
});
step('加单位', () => {
  const deck = dbg.getView().deck;
  const u = D.units.find(x => x.section === 'veh' && x.country === deck.country &&
    dbg.unitAllowed(x, deck) && (x.maxAvail[String(deck.specs[0])] || 1) >= 2);
  need(!!u, '找不到可加单位');
  dbg.addUnit(u.id, 1);
  const u2 = D.units.find(x => x.section === 'inf' && dbg.unitAllowed(x, dbg.getView().deck));
  if (u2) dbg.addUnit(u2.id, 1);
  const st = dbg.stats(dbg.getView().deck);
  need(st.entries >= 1, 'entries=' + st.entries);
  need(st.total > 0, 'total=' + st.total);
  need(ids['dock'].innerHTML.includes('>' + st.total + '<small>'), '底部卡组点数未更新');
});
step('数量上限生效', () => {
  const deck = dbg.getView().deck;
  const uid = Object.keys(deck.entries)[0];
  const u = dbg.UNIT[uid], lim = dbg.unitLimit(u, deck);
  for (let i = 0; i < 12; i++) dbg.addUnit(Number(uid), 1);
  need(deck.entries[uid] === lim, '数量 ' + deck.entries[uid] + ' 应等于上限 ' + lim);
});
step('槽位 = 条目数', () => {
  const deck = dbg.getView().deck;
  const st = dbg.stats(deck);
  const kinds = Object.keys(deck.entries).filter(k => deck.entries[k] > 0).length;
  need(st.entries === kinds, st.entries + ' != ' + kinds);
  need(st.units >= st.entries, '件数应 >= 槽数');
});
step('单位面板 · 参数页', () => {
  const uid = Number(Object.keys(dbg.getView().deck.entries)[0]);
  dbg.openUnit(uid);
  const sheet = app.children[app.children.length - 1];
  need(sheet && /sheet-card/.test(sheet.innerHTML), '面板未打开');
  const body = sheet.querySelector('#mbody').innerHTML;
  need(/基础点数/.test(body), '参数页缺点数');
  need(/kv/.test(body), '参数页无参数格');
});
step('单位面板 · 武器页按炮塔分组', () => {
  const uid = Number(Object.keys(dbg.getView().deck.entries)[0]);
  const u = dbg.UNIT[uid];
  const g = dbg.weaponGroups(dbg.getView().deck, uid, u);
  need((u.weapons || []).length === 0 || g.length > 0, '武器分组为空');
  if (g.length) need(g[0].weapons.length > 0, '首组无武器');
});
step('完成进入详情', () => {
  ids['save-deck'].onclick();
  need(/校验/.test(app.innerHTML), 'detail 未渲染');
  need(/总点数/.test(app.innerHTML), '缺总点数校验');
  need(/分区构成/.test(app.innerHTML), '缺分区构成');
});
step('分享口令 BA3', () => {
  need(app.innerHTML.indexOf('BA3.') >= 0, '缺分享口令');
});
step('口令往返', () => {
  const deck = dbg.getView().deck;
  const back = dbg.unpackDeck(dbg.packDeck(deck));
  need(back, '口令解析失败');
  need(Object.keys(back.entries).length === Object.keys(deck.entries).length, '条目数不一致');
});
step('删除', () => {
  ids['del'].onclick();
  need(dbg.getView().name === 'detail', '确认删除前不应退出详情');
  need(typeof ids['dialog-confirm'].onclick === 'function', '删除确认按钮未绑定');
  ids['dialog-confirm'].onclick();
  need(dbg.getView().name === 'list', '删除后未回首页');
});

/* ================= 卡组编辑：数量加减 + 草稿保存 ================= */
// 这一段自建卡组，不依赖上面主流程的状态
console.log('\n--- 卡组编辑 ---');

function openDraftDeck(name) {
  const d = dbg.newDeck(1);
  d.id = 'smoke_' + name;
  d.name = name;
  d.specs = [8, 15];
  dbg.upsertDeck(d);
  dbg.setView({ name: 'build', deck: d, section: 'veh', q: '', dirty: false });
  dbg.render();
  return d;
}
function pickUnit(deck) {
  return D.units.find(x => x.section === 'veh' && x.country === 1 &&
    dbg.unitAllowed(x, deck) && dbg.unitLimit(x, deck) >= 2);
}
function savedDeck(id) {
  return dbg.loadDecks().filter(x => x.id === id)[0];
}

step('卡片上有 −/+ 步进器', () => {
  const deck = openDraftDeck('加减测试');
  const u = pickUnit(deck);
  need(!!u, '找不到可用单位');
  dbg.addUnit(u.id, 1);
  const html = ids['grid'].innerHTML;
  need(/data-act="minus"/.test(html), '卡片缺少减号');
  need(/data-act="plus"/.test(html), '卡片缺少加号');
  need(/class="qtybox"/.test(html), '缺少步进器容器');
});
step('减号能减少数量', () => {
  const deck = dbg.getView().deck;
  const uid = Number(Object.keys(deck.entries)[0]);
  const before = deck.entries[uid];
  dbg.addUnit(uid, -1);
  need((deck.entries[uid] || 0) === before - 1, '数量没有减少：' + before + ' -> ' + (deck.entries[uid] || 0));
  dbg.addUnit(uid, 1);
  need(deck.entries[uid] === before, '加回来应恢复');
});
step('减到 0 时保留改装配置', () => {
  const deck = dbg.getView().deck;
  const uid = Object.keys(deck.entries).map(Number).find(id => (dbg.UNIT[id].mods || []).length);
  need(uid !== undefined, '卡组里没有带改装的单位');
  const u = dbg.UNIT[uid], sl = u.mods[0];
  const o = sl.opts.filter(x => !x.d)[0] || sl.opts[0];
  deck.mods[uid] = {}; deck.mods[uid][sl.id] = o.id;
  dbg.addUnit(uid, -deck.entries[uid]);          // 减到 0
  need(!deck.entries[uid], '应已从条目移除');
  need(deck.mods[uid] && deck.mods[uid][sl.id] === o.id, '改装应保留在草稿里');
  dbg.addUnit(uid, 1);
  need(deck.mods[uid] && deck.mods[uid][sl.id] === o.id, '加回后改装应还在');
});
step('编辑只改草稿，不写 localStorage', () => {
  const deck = dbg.getView().deck;
  need(dbg.isDirty(), '改动后应标记 dirty');
  need(/dirtydot/.test(ids['save-deck'].innerHTML || ''), '保存按钮应显示未保存标记');
  const saved = savedDeck(deck.id);
  need(!!saved, '新建时应先落一个空卡组');
  need(Object.keys(saved.entries || {}).length === 0, '草稿里的单位不应被保存');
  need(Object.keys(deck.entries).length > 0, '草稿里应有单位');
});
step('返回：选「不放弃」则不落盘也不退出', () => {
  const deck = dbg.getView().deck;
  const before = snap();
  ids['back'].onclick();
  need(typeof ids['dialog-cancel'].onclick === 'function', '继续编辑按钮未绑定');
  ids['dialog-cancel'].onclick();
  need(dbg.getView().name === 'build', '应留在配卡页');
  need(snap() === before, '放弃确认前不应写盘');
  need(Object.keys(dbg.getView().deck.entries).length > 0, '草稿内容应保留');
});
step('返回：确认放弃后丢弃改动', () => {
  const deck = dbg.getView().deck;
  const before = snap();
  ids['back'].onclick();
  need(typeof ids['dialog-discard'].onclick === 'function', '放弃修改按钮未绑定');
  ids['dialog-discard'].onclick();
  need(dbg.getView().name === 'list', '应回到列表');
  need(snap() === before, '放弃后存储不应变化');
  const saved = savedDeck(deck.id);
  need(saved && Object.keys(saved.entries || {}).length === 0, '存储里仍是空卡组');
});
step('按「完成」才写入 localStorage', () => {
  const deck = openDraftDeck('保存测试');
  const u = pickUnit(deck);
  dbg.addUnit(u.id, 1);
  need(Object.keys(savedDeck(deck.id).entries || {}).length === 0, '完成前不应保存');
  ids['save-deck'].onclick();
  const saved = savedDeck(deck.id);
  need(saved, '完成后应已保存');
  need(Object.keys(saved.entries).length === 1, '保存的条目数应为 1，实际 ' + Object.keys(saved.entries).length);
  need(!dbg.isDirty(), '完成后应清除 dirty');
  need(/校验/.test(app.innerHTML), '完成后应进入详情页');
});
step('提交时清理孤儿改装', () => {
  const d = dbg.newDeck(1);
  d.entries = {}; d.entries[9] = 1;
  d.mods = {}; d.mods[9] = {}; d.mods[9][1] = 2;
  d.mods[999] = {}; d.mods[999][3] = 4;
  d.trans = {}; d.trans[999] = { id: 1, n: 1 };
  dbg.pruneDeck(d);
  need(!d.mods[999], '应删掉不在卡组里的单位的改装');
  need(!d.trans[999], '应删掉不在卡组里的单位的运输');
  need(d.mods[9] && d.mods[9][1] === 2, '卡组内单位的改装应保留');
});

// 清掉测试卡组
dbg.store.replaceAll(dbg.loadDecks().filter(d => String(d.id).indexOf('smoke_') !== 0));

console.log(log.join('\n'));
console.log('decks left:', dbg.loadDecks().length);
if (fail) { console.log('FAILURES: ' + fail); process.exit(1); }
