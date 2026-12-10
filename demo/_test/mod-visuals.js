// Check exact ZIP-path spelling as well as existence, even on case-insensitive Windows.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const visuals = require('../core/mod-visuals.js');
const root = path.join(__dirname, '..');
const scope = {};
new Function('window', fs.readFileSync(path.join(root, 'data.js'), 'utf8'))(scope);
const data = scope.BA_DATA;
const pictures = new Set(['modicons', 'wepicons'].flatMap(dir =>
  fs.readdirSync(path.join(root, dir)).map(file => dir + '/' + file)));
const options = new Map();
let optionCount = 0;

function checkWeapon(weapon) {
  const visual = visuals.weapon(weapon);
  assert.equal(visual.kind, 'weapon', weapon.n);
  assert.ok(pictures.has(visual.src), visual.src);
}

for (const unit of data.units) {
  (unit.weapons || []).forEach(checkWeapon);
  for (const slot of unit.mods || []) {
    for (const item of slot.opts) {
      const visual = visuals.option(unit, slot, item);
      assert.equal(visual.kind, 'option', item.n);
      assert.ok(pictures.has(visual.src), visual.src);
      options.set(item.id, visual.src);
      optionCount++;
    }
  }
}
Object.values(data.weaponInfo).forEach(checkWeapon);

// The base-data generator used to miss case-only texture names, non-ASCII
// filenames and DLC illustrations. Keep these representative associations exact.
assert.equal(options.get(1398), 'modicons/Kh_101.png');
assert.equal(options.get(65), 'modicons/Stinger_x4.png');
assert.equal(options.get(438), 'modicons/TOS_1_.png');
assert.equal(options.get(1746), 'modicons/MOD_KINZHAL_HE.png');
assert.equal(options.get(1747), 'modicons/MOD_KINZHAL_CLUSTER.png');
assert.equal(options.get(3331), 'modicons/US_STINGER_F-Label.png');
assert.equal(options.get(1336), 'modicons/EMPTY.png');

const generic = [
  visuals.option(null, {t:7}, {}),
  visuals.option(null, {t:3}, {n:'Pylons Empty'}),
  visuals.weapon({})
];
const symbols = fs.readFileSync(path.join(root, 'core/equipment-symbols.svg'), 'utf8');
assert.deepEqual(generic.map(v => v.src.split('#')[1]), ['squad', 'empty', 'weapon']);
generic.forEach(v => {
  assert.equal(v.kind, 'symbol');
  assert.ok(symbols.includes('id="' + v.src.split('#')[1] + '"'));
});
console.log(optionCount + ' option references and ' + Object.keys(data.weaponInfo).length + ' weapon records passed.');
