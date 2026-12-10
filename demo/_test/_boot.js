// 测试引导：装好无头 DOM + 逻辑层 + 数据 + 视图层
// 用法：const { boot } = require('./_boot'); const { ids, dbg, D, core } = boot({ search: '?auto=build' });
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');

let cached = null;

/** 逻辑层：core/ 下的四个模块（Node 里直接 require，和浏览器共用同一份源码） */
function loadCore() {
  return {
    deck: require('../core/deck.js'),
    rules: require('../core/rules.js'),
    modVisuals: require('../core/mod-visuals.js'),
    codec: require('../core/codec.js'),
    store: require('../core/store.js'),
    nativeStorage: require('../core/native-storage.js')
  };
}

function boot(opts) {
  opts = opts || {};
  const { setup } = require('./_dom');
  const env = setup(opts);                       // 装 global.window / document / localStorage
  const core = loadCore();
  global.BACore = core;
  global.window.BACore = core;

  (0, eval)(fs.readFileSync(path.join(root, 'data.js'), 'utf8'));
  const myDecks = path.join(root, 'my_decks.js');
  if (opts.myDecks !== false && fs.existsSync(myDecks)) {
    (0, eval)(fs.readFileSync(myDecks, 'utf8'));
  }
  (0, eval)(fs.readFileSync(path.join(root, 'app.js'), 'utf8'));
  // dev.js 只在带 query 时起作用（示例卡组 / 深链），没有 query 会立即返回
  const dev = path.join(root, 'dev.js');
  if (opts.dev !== false && fs.existsSync(dev)) {
    (0, eval)(fs.readFileSync(dev, 'utf8'));
  }

  return Object.assign({}, env, {
    core,
    dbg: global.window.BA_DEBUG,
    D: global.window.BA_DATA,
    decks: global.window.BA_MY_DECKS || []
  });
}

module.exports = { boot, loadCore, root };
