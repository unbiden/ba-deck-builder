// 资源引用完整性：data.js 里提到的图片/图标是否都存在
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const code = fs.readFileSync(path.join(root, 'data.js'), 'utf8');
const sandbox = { window: {} };
new Function('window', code)(sandbox.window);
const D = sandbox.window.BA_DATA;
const missing = new Map();
function check(p) {
  if (!p) return;
  const f = path.join(root, p);
  if (!fs.existsSync(f)) missing.set(p, (missing.get(p) || 0) + 1);
}
let refs = 0;
(D.units || []).forEach(u => {
  if (u.img) { refs++; check(u.img); }
  (u.weapons || []).forEach(w => {
    if (w.ic) { refs++; check('wepicons/' + w.ic + '.png'); }
  });
  (u.mods || []).forEach(sl => {
    sl.opts.forEach(o => {
      if (o.p) { refs++; check('modicons/' + o.p + '.png'); }
    });
  });
});
console.log('引用总数', refs, '缺失', missing.size);
Array.from(missing.entries()).slice(0, 15).forEach(([k, v]) => console.log('  缺失', k, '×' + v));
