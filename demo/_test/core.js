// core/ 层单测：卡组 schema 迁移、持久化结构、分享口令
// 用法：node _test/core.js
const fs = require('fs'), path = require('path');
const { loadCore, root } = require('./_boot');

global.window = global;
(0, eval)(fs.readFileSync(path.join(root, 'data.js'), 'utf8'));
const D = global.window.BA_DATA;

const core = loadCore();
core.rules.useData(D);
core.codec.useData(D);

let fail = 0;
const ok = (n, c, x) => { console.log((c ? 'OK   ' : 'FAIL ') + n + (x !== undefined ? ' :: ' + x : '')); if (!c) fail++; };

/* ================= deck：schema 与迁移 ================= */
console.log('\n[deck] schema');
ok('SCHEMA = 3', core.deck.SCHEMA === 3, core.deck.SCHEMA);
const nd = core.deck.newDeck(1);
ok('newDeck 带版本号 v', nd.v === 3, nd.v);
ok('newDeck 四个容器齐全',
  ['entries', 'mods', 'trans', 'modsTr'].every(k => nd[k] && typeof nd[k] === 'object'));

console.log('\n[deck] 从旧格式迁移（这是之前会静默丢数据的路径）');
const old = {
  id: 'legacy', country: 1, specs: [8],
  entries: { '9': 2 },
  mods: { '9': { '3': '12' } },
  trans: { '9': '89' }                     // v2：transport 直接是 id 字符串
};
const m = core.deck.normDeck(old);
ok('v2 字符串 trans 迁移成 {id,n}', m.trans[9] && m.trans[9].id === 89 && m.trans[9].n === 1,
  JSON.stringify(m.trans));
ok('迁移后写入当前版本号', m.v === 3, m.v);
ok('mods 的值转成数字（否则严格比较会失败）', m.mods[9][3] === 12, typeof m.mods[9][3]);
ok('entries 保留数量', m.entries[9] === 2, m.entries[9]);
ok('迁移是幂等的', (() => {
  const again = core.deck.normDeck(JSON.parse(JSON.stringify(m)));
  return again.v === 3 && again.trans[9].id === 89;
})());

console.log('\n[deck] 规范化与清理');
ok('normDeck 补齐缺失容器',
  ['entries', 'mods', 'trans', 'modsTr'].every(k => k in core.deck.normDeck({})),
  Object.keys(core.deck.normDeck({})).join(','));
const pd = { entries: { 1: 1 }, mods: { 1: { 2: 3 }, 9: { 3: 4 } }, trans: { 9: { id: 1, n: 1 } }, modsTr: {} };
core.deck.pruneDeck(pd);
ok('pruneDeck 清掉不在卡组里的改装', !pd.mods[9]);
ok('pruneDeck 清掉不在卡组里的运输', !pd.trans[9]);
ok('pruneDeck 保留卡组内的改装', pd.mods[1] && pd.mods[1][2] === 3);

/* ================= store：索引 + 每卡组一 key ================= */
function mem() {
  const m = {};
  return {
    m,
    getItem: k => (k in m ? m[k] : null),
    setItem: (k, v) => { m[k] = String(v); },
    removeItem: k => { delete m[k]; }
  };
}

console.log('\n[store] 拆 key 持久化');
const fs1 = mem();
core.store.useStorage(fs1);
const A = core.deck.newDeck(1); A.id = 'deckA'; A.name = 'A';
const B = core.deck.newDeck(1); B.id = 'deckB'; B.name = 'B';
core.store.upsertDeck(A);
core.store.upsertDeck(B);
ok('每张卡组一个独立 key', !!fs1.m['ba_deck_deckA'] && !!fs1.m['ba_deck_deckB'],
  Object.keys(fs1.m).join(','));
ok('有索引键', JSON.parse(fs1.m[core.store.KEY_INDEX] || '[]').length === 2);
ok('loadDecks 读回两张', core.store.loadDecks().length === 2);
ok('最近写入的排最前', core.store.loadDecks()[0].id === 'deckB');
ok('upsert 走覆盖而不是追加', (() => {
  A.name = 'A2'; core.store.upsertDeck(A);
  const l = core.store.loadDecks();
  return l.length === 2 && l.filter(d => d.id === 'deckA')[0].name === 'A2';
})());
core.store.removeDeck('deckA');
ok('removeDeck 同时删 key 与索引',
  !fs1.m['ba_deck_deckA'] && JSON.parse(fs1.m[core.store.KEY_INDEX]).length === 1);

console.log('\n[store] 旧单 key 数据自动迁移');
const fs2 = mem();
fs2.m['ba_decks_v3'] = JSON.stringify([
  { id: 'lg1', country: 1, specs: [8], entries: { 9: 1 }, trans: { 9: '89' } },
  { id: 'lg2', country: 2, specs: [4], entries: { 245: 1 } }
]);
core.store.useStorage(fs2);
ok('旧 blob 被拆成两张', core.store.loadDecks().length === 2);
ok('旧 key 已删除', fs2.m['ba_decks_v3'] === undefined);
ok('迁移后的数据仍是旧 shape（读取时由 normDeck 兜底）', (() => {
  const d = core.store.loadDecks().filter(x => x.id === 'lg1')[0];
  const n = core.deck.normDeck(d);
  return n.trans[9] && n.trans[9].id === 89;
})());

console.log('\n[store] 坏数据不连累其它');
const fs3 = mem();
fs3.m['ba_deck_index'] = JSON.stringify(['good', 'bad']);
fs3.m['ba_deck_good'] = JSON.stringify({ id: 'good', v: 3, country: 1, specs: [], entries: {} });
fs3.m['ba_deck_bad'] = '{ 这不是合法 JSON';
core.store.useStorage(fs3);
ok('坏 JSON 被跳过', core.store.loadDecks().length === 1,
  core.store.loadDecks().map(d => d.id).join(','));

/* ================= codec：分享口令 ================= */
console.log('\n[codec] 分享口令');
const deck = core.deck.newDeck(1);
deck.id = 'share'; deck.name = '中文名字 · 测试'; deck.specs = [8, 15];
deck.entries[9] = 2;
deck.mods[9] = {}; deck.mods[9][1] = 2;
deck.trans[9] = { id: 89, n: 2 };
deck.modsTr[9] = {}; deck.modsTr[9][3] = 4;
const code = core.codec.packDeck(deck);
ok('口令带 BA3. 前缀', code.indexOf('BA3.') === 0, code.slice(0, 16) + '…');
ok('口令是 URL 安全字符', /^[A-Za-z0-9._-]+$/.test(code));
const back = core.codec.unpackDeck(code);
ok('往返后中文名不丢', back && back.name === '中文名字 · 测试', back && back.name);
ok('往返后条目一致', back && back.entries[9] === 2);
ok('往返后改装一致', back && back.mods[9] && back.mods[9][1] === 2);
ok('往返后运输一致', back && back.trans[9] && back.trans[9].id === 89 && back.trans[9].n === 2);
ok('往返后运输改装一致', back && back.modsTr[9] && back.modsTr[9][3] === 4);
ok('导入的卡组带当前 schema 版本', back && back.v === 3, back && back.v);
ok('非法口令返回 null', core.codec.unpackDeck('BA3.###') === null);
ok('别的格式返回 null', core.codec.unpackDeck('BA2.abc') === null);

/* ================= rules：配置注入 ================= */
console.log('\n[rules] 配置注入');
const t = core.deck.newDeck(1);
t.specs = [8, 15];
t.entries[9] = 1;
const v1 = core.rules.validate(t);
core.rules.configure({ ratio: 1.5 });
const v2 = core.rules.validate(t);
ok('configure 影响分区上限文案',
  JSON.stringify(v1.checks) !== JSON.stringify(v2.checks),
  v1.checks[1] && v2.checks[1] ? v1.checks[1][2] + ' -> ' + v2.checks[1][2] : '');
core.rules.configure({ ratio: 1.10 });

console.log('\n' + (fail ? 'FAILURES: ' + fail : 'ALL PASS'));
process.exit(fail ? 1 : 0);
