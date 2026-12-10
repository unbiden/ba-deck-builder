// 轻量加载测试：用 auto=build 跑一遍，确认无异常
const { boot } = require('./_boot');

try {
  const { dbg, D, core } = boot({ search: '?auto=build' });
  const modUnits = D.units.filter(u => u.mods && u.mods.length).length;
  const optTotal = D.units.reduce((a, u) => a + (u.mods || []).reduce((b, m) => b + m.opts.length, 0), 0);
  console.log('OK  units=' + D.units.length + ' modUnits=' + modUnits + ' options=' + optTotal +
    ' myDecks=' + (window.BA_MY_DECKS || []).length);
  console.log('core 模块: ' + Object.keys(core).join(', ') + ' · deck.SCHEMA=' + core.deck.SCHEMA);
  console.log('存储里的卡组:', dbg.loadDecks().length);
} catch (e) {
  console.log('ERR', e.message);
  console.log(e.stack.split('\n').slice(0, 4).join('\n'));
  process.exit(1);
}
