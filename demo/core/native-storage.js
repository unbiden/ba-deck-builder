/* Android commits an atomic snapshot before acknowledging a save.
 * localStorage remains a compatibility mirror; plain browsers use it directly.
 */
(function (global) {
  'use strict';
  function create(bridge, mirror) {
    if (!bridge || typeof bridge.load !== 'function' || typeof bridge.save !== 'function') return mirror;
    function readMirror() {
      var out = {};
      Object.keys(mirror).filter(function (key) { return key.indexOf('ba_') === 0; }).forEach(function (key) {
        var value = mirror.getItem(key); if (value !== null) out[key] = String(value);
      });
      return out;
    }
    function valid(map) {
      return map && typeof map === 'object' && !Array.isArray(map) && Object.keys(map).every(function (key) { return key.indexOf('ba_') === 0 && typeof map[key] === 'string'; });
    }
    function mirrorSnapshot(map) {
      try {
        Object.keys(mirror).filter(function (key) { return key.indexOf('ba_') === 0 && !Object.prototype.hasOwnProperty.call(map,key); }).forEach(function (key) { mirror.removeItem(key); });
        Object.keys(map).forEach(function (key) { if (mirror.getItem(key) !== map[key]) mirror.setItem(key,map[key]); });
      } catch (error) { /* The committed native snapshot is authoritative. */ }
    }
    var raw = bridge.load(), values;
    if (raw == null) {
      values = readMirror();
      if (bridge.save(JSON.stringify(values)) !== true) throw new Error('Unable to initialize durable storage');
    } else {
      values = JSON.parse(raw);
      if (!valid(values)) throw new Error('Invalid durable storage snapshot');
    }
    mirrorSnapshot(values);
    function commit(next) {
      if (bridge.save(JSON.stringify(next)) !== true) throw new Error('Unable to commit durable storage');
      values = next;
      mirrorSnapshot(values);
    }
    function keyOf(key) {
      key = String(key); if (key.indexOf('ba_') !== 0) throw new Error('Unsupported storage key'); return key;
    }
    return {
      durable: true,
      writeBatch: function (writes, removals) {
        var next = Object.assign({},values);
        Object.keys(writes || {}).forEach(function (key) { next[keyOf(key)] = String(writes[key]); });
        (removals || []).forEach(function (key) { delete next[keyOf(key)]; });
        commit(next);
      },
      getItem: function (key) { key = keyOf(key); return Object.prototype.hasOwnProperty.call(values,key) ? values[key] : null; },
      setItem: function (key,value) { key = keyOf(key); value = String(value); if (values[key] === value) return; var next = Object.assign({},values); next[key] = value; commit(next); },
      removeItem: function (key) { key = keyOf(key); if (!Object.prototype.hasOwnProperty.call(values,key)) return; var next = Object.assign({},values); delete next[key]; commit(next); }
    };
  }
  var api = { create:create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BACore = global.BACore || {}; global.BACore.nativeStorage = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
