/* 断箭配卡台 · 分享口令（core/codec.js）
 * BA3.<base64url(JSON)>：UTF-8 安全、无 btoa/unescape 依赖（小程序也能用）。
 * 浏览器：window.BACore.codec　Node：require('./core/codec.js')
 */

(function (global) {
  'use strict';

  var deckMod = (typeof module !== 'undefined' && module.exports)
    ? require('./deck.js')
    : (global.BACore && global.BACore.deck);
  var newDeck = function (c) { return deckMod.newDeck(c); };

  var D = null, UNIT = {}, SPEC = {};
  /** 注入游戏数据（校验 unitId / specId 是否合法） */
  function useData(d) {
    D = d;
    UNIT = {}; (d.units || []).forEach(function (u) { UNIT[u.id] = u; });
    SPEC = {}; (d.specs || []).forEach(function (s) { SPEC[s.id] = s; });
  }

  /* ================= 分享口令 ================= */
  function b64e(s) {
    var bytes = [], i, c;
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) { bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63)); }
      else if (c < 0x10000) { bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
      else { bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
    }
    var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', out = '', b;
    for (i = 0; i < bytes.length; i += 3) {
      b = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
      out += B[(b >> 18) & 63] + B[(b >> 12) & 63];
      if (i + 1 < bytes.length) out += B[(b >> 6) & 63];
      if (i + 2 < bytes.length) out += B[b & 63];
    }
    return out;
  }

  function b64d(s) {
    var B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    var idx = {}, bytes = [], i, b, buf = 0, bits = 0;
    for (i = 0; i < B.length; i++) idx[B[i]] = i;
    for (i = 0; i < s.length; i++) {
      var v = idx[s[i]];
      if (v === undefined) continue;
      buf = (buf << 6) | v; bits += 6;
      if (bits >= 8) { bits -= 8; bytes.push((buf >> bits) & 255); }
    }
    var out = '', j = 0;
    while (j < bytes.length) {
      var c = bytes[j++];
      if (c < 0x80) out += String.fromCharCode(c);
      else if (c < 0xe0) out += String.fromCharCode(((c & 31) << 6) | (bytes[j++] & 63));
      else if (c < 0xf0) out += String.fromCharCode(((c & 15) << 12) | ((bytes[j++] & 63) << 6) | (bytes[j++] & 63));
      else out += String.fromCharCode(((c & 7) << 18) | ((bytes[j++] & 63) << 12) | ((bytes[j++] & 63) << 6) | (bytes[j++] & 63));
    }
    return out;
  }

  function packDeck(d) {
    var e = [], m = {}, t = {}, tm = {};
    Object.keys(d.entries).forEach(function (uid) {
      if (UNIT[uid] && d.entries[uid] > 0) e.push([Number(uid), d.entries[uid]]);
    });
    Object.keys(d.mods || {}).forEach(function (uid) {
      var s = d.mods[uid]; if (s && Object.keys(s).length) m[uid] = s;
    });
    Object.keys(d.trans || {}).forEach(function (uid) {
      var x = d.trans[uid];
      if (x && UNIT[x.id]) t[uid] = [x.id, x.n || 1];
    });
    Object.keys(d.modsTr || {}).forEach(function (uid) {
      var s = d.modsTr[uid]; if (s && Object.keys(s).length) tm[uid] = s;
    });
    var o = { n: d.name || '', c: d.country, s: d.specs, e: e };
    if (Object.keys(m).length) o.m = m;
    if (Object.keys(t).length) o.t = t;
    if (Object.keys(tm).length) o.tm = tm;
    return 'BA3.' + b64e(JSON.stringify(o));
  }

  function unpackDeck(code) {
    try {
      if (code.indexOf('BA3.') !== 0) return null;
      var p = JSON.parse(b64d(code.slice(4)));
      var d = newDeck(p.c);
      d.name = p.n || '导入的卡组';
      d.specs = (p.s || []).filter(function (s) { return !!SPEC[s]; });
      (p.e || []).forEach(function (x) { if (UNIT[x[0]]) d.entries[x[0]] = x[1]; });
      Object.keys(p.m || {}).forEach(function (uid) { if (UNIT[uid]) d.mods[uid] = p.m[uid]; });
      Object.keys(p.t || {}).forEach(function (uid) {
        var x = p.t[uid];
        if (UNIT[uid] && x && UNIT[x[0]]) d.trans[uid] = { id: x[0], n: x[1] || 1 };
      });
      Object.keys(p.tm || {}).forEach(function (uid) { if (UNIT[uid]) d.modsTr[uid] = p.tm[uid]; });
      return d;
    } catch (e) { return null; }
  }

  var api = { useData: useData, b64e, b64d, packDeck, unpackDeck };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BACore = global.BACore || {};
  global.BACore.codec = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
