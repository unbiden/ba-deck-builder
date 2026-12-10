// 无头 DOM 垫片（供 smoke / transport 测试复用）
// 目标：让 app.js 的 innerHTML 渲染路径能在 Node 里跑，并能读回渲染结果。
//   - getElementById 按 id 缓存
//   - querySelector 按选择器缓存（这样 openUnit 里 #mbody 能读到同一元素）
//   - querySelectorAll 返回空数组（跳过事件绑定，需要点击时改用 BA_DEBUG 钩子）

function makeEl(tag) {
  const e = {
    tagName: (tag || 'div').toUpperCase(),
    children: [], _html: '', className: '', textContent: '', value: '',
    style: {}, _q: {},
    classList: { add() {}, remove() {}, contains() { return false; }, toggle() {} },
    setAttribute(k, v) { this['attr_' + k] = v; },
    getAttribute(k) { return this['attr_' + k]; },
    appendChild(c) { this.children.push(c); return c; },
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); },
    remove() {}, focus() {}, blur() {}, select() {}, setSelectionRange() {},
    addEventListener() {}, removeEventListener() {}, scrollIntoView() {},
    querySelector(sel) { if (!this._q[sel]) this._q[sel] = makeEl('div'); return this._q[sel]; },
    querySelectorAll() { return []; },
    click() { if (this.onclick) this.onclick({ stopPropagation() {}, target: this }); }
  };
  Object.defineProperty(e, 'innerHTML', {
    get() { return this._html; },
    set(v) { this._html = String(v); if (this._html === '') this.children.length = 0; }
  });
  return e;
}

function setup(opts) {
  opts = opts || {};
  const ids = {}, store = {};
  global.window = global;
  global.document = {
    getElementById(id) { if (!ids[id]) ids[id] = makeEl('div'); return ids[id]; },
    createElement(tag) { return makeEl(tag); },
    querySelector() { return makeEl('div'); },
    querySelectorAll() { return []; },
    body: makeEl('body'),
    execCommand() { return true; }
  };
  global.localStorage = {
    getItem(k) { return store[k] === undefined ? null : store[k]; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; }
  };
  global.location = { search: opts.search || '' };
  global.scrollTo = () => {};
  global.scrollY = 0;
  global.setTimeout = global.setTimeout || ((f) => f);
  global.clearTimeout = global.clearTimeout || (() => {});
  global.prompt = () => null;
  global.confirm = () => true;
  global.alert = () => {};
  global.navigator = { clipboard: { writeText: () => Promise.resolve() } };
  return { ids, store, makeEl };
}

module.exports = { setup, makeEl };
