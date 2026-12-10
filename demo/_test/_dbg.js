// 临时诊断：炮塔→武器映射
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
const rules = require(path.join(root, 'core', 'rules.js'));
const data = (() => { const code = fs.readFileSync(path.join(root,'data.js'),'utf8'); const sandbox = { window: {} }; const fn = new Function('window', code); fn(sandbox.window); return sandbox.window.BA_DATA; })();
rules.useData(data);
const D = data;
const withTw = D.units.filter(u => (u.mods || []).some(s => s.opts.some(o => o.tw && o.tw.length)));
console.log('units with tw options:', withTw.length);
let explain = [];
for (const u of withTw.slice(0, 8)) {
  const slot = u.mods.find(s => s.opts.some(o => o.tw && o.tw.length));
  const opt = slot.opts.find(o => o.tw && o.tw.length);
  const wm = rules.weaponMap(u);
  const wmKeys = Object.keys(wm);
  const tid = opt.tw[0];
  const tw = (D.turrets || {})[String(tid)] || [];
  const hit = tw.filter(id => wm[id]).length;
  explain.push({ u: u.name, tid, turretWeapons: tw.length, unitWeapons: wmKeys.length, hit });
}
console.log(JSON.stringify(explain, null, 1).slice(0, 1200));
