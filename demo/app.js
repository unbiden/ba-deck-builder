/* 断箭配卡台 · demo-0.7
 * 规则引擎以 19 份真实 .dek 存档为地面真值校准：
 *   - 分区上限 = 两个专精相加（每个专精恰好 5000，两专精 = 10000 = 国家表 MaxPoints）
 *   - 槽位 = 条目数，不是件数（一个槽可以放 2/3/4 件）
 *   - 运输：步兵按座位（seats × tranCount ≥ 班组），载具按载重（lift ≥ 整备重量）
 *   - 改装可换炮塔，炮塔决定武器
 */
(function () {
  'use strict';

  var D = window.BA_DATA;
  var APP_VERSION = 'v2.2.0';
  var SEC = D.sections, SPECS = D.specs, UNITS = D.units;
  var UNIT = {}, SPEC = {}, COUNTRY = {}, TUR = D.turrets || {}, TURN = D.turretNames || {};
  UNITS.forEach(function (u) { UNIT[u.id] = u; });
  SPECS.forEach(function (s) { SPEC[s.id] = s; });
  D.countries.forEach(function (c) { COUNTRY[c.id] = c; });

  var LS_DECK = 'ba_decks_v3', LS_CFG = 'ba_config_v3';
  var app = document.getElementById('app');
  var APP_STORAGE = localStorage;
  var view = { name: 'list' };
  var lastUnit = null;   // 最近打开的单位面板（测试用）

  var DEFAULT_CFG = { ratio: 1.10, costs: {} };
  var CFG = JSON.parse(JSON.stringify(DEFAULT_CFG));

  /* ================= 基础工具 ================= */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pct(a, b) { return b > 0 ? Math.min(100, a / b * 100) : 0; }
  function toast(m) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = m;
    t.className = 'toast on';
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.className = 'toast'; }, 1700);
  }
  function countryName(id) { return (COUNTRY[id] || {}).name || ('#' + id); }
  function secName(k) {
    for (var i = 0; i < SEC.length; i++) if (SEC[i].key === k) return SEC[i].name;
    return k;
  }
  function specName(id) { return (SPEC[id] || {}).name || ('专精 ' + id); }
  function specShort(id) {
    var s = SPEC[id] || {};
    return s.nameEn || s.name || ('#' + id);
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }


  /* Shared interaction primitives. The rules and stored deck schema remain in core/. */
  var layers = [], lastHomeQuery = '', lastHomeCountry = 'all';
  function icon(name) {
    var paths = {
      plus: '<path d="M12 5v14M5 12h14"/>',
      back: '<path d="m14 5-7 7 7 7"/>',
      close: '<path d="m6 6 12 12M6 18 18 6"/>',
      search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
      decks: '<rect x="4" y="7" width="13" height="14" rx="3"/><path d="M8 3h9a3 3 0 0 1 3 3v11M8 12h5M8 16h4"/>',
      catalog: '<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/>',
      settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>',
      arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
      import: '<path d="M12 3v12m-4-4 4 4 4-4M5 15v5h14v-5"/>',
      check: '<path d="m5 12 4 4L19 6"/>',
      shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z"/><path d="m8 12 3 3 5-6"/>',
      flag: '<path d="M5 21V4m0 1c5-5 9 5 15 0v10c-6 5-10-5-15 0"/>',
      copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
      chevron: '<path d="m9 5 7 7-7 7"/>',
      filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
      sort: '<path d="M8 4v16m-4-4 4 4 4-4M15 5h6m-6 5h4m-4 5h2"/>',
      edit: '<path d="m16 3 5 5-12 12H4v-5L16 3ZM13 6l5 5"/>'
    };
    return '<span class="icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || paths.decks) + '</svg></span>';
  }
  function buttonIcon(id, label, glyph) {
    return '<button class="iconbtn" id="' + id + '" aria-label="' + label + '">' + icon(glyph) + '</button>';
  }
  function bottomNav(active) {
    return '<nav class="bottom-nav" aria-label="主导航">' + [['list','卡组','decks'],['catalog','兵器库','catalog'],['settings','设置','settings']].map(function (x) {
      return '<button class="nav-item' + (active === x[0] ? ' active' : '') + '" data-nav="' + x[0] + '"' + (active === x[0] ? ' aria-current="page"' : '') + '>' + icon(x[2]) + '<span>' + x[1] + '</span></button>';
    }).join('') + '</nav>';
  }
  function bindNavigation() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-nav]'), function (b) {
      b.onclick = function () { view = { name: b.getAttribute('data-nav') }; render(); };
    });
  }
  function setBackgroundInert() {
    var top = layers.length ? layers[layers.length - 1].node : null;
    Array.prototype.forEach.call(app.children || [], function (node) {
      if (typeof node.inert !== 'undefined') node.inert = !!top && node !== top;
    });
    document.body.style.overflow = top ? 'hidden' : '';
  }
  function mountLayer(m, label) {
    var previous = document.activeElement;
    var owner = previous && previous.closest ? previous.closest('[data-uid]') : null;
    var previousUnit = owner && owner.getAttribute('data-uid');
    var previousAction = previous && previous.getAttribute && previous.getAttribute('data-act');
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', label);
    m.tabIndex = -1;
    var entry = { node: m, previous: previous, close: close };
    layers.push(entry); setBackgroundInert();
    function close(restore) {
      var ix = layers.indexOf(entry); if (ix < 0) return;
      layers.splice(ix, 1);
      if (m.parentNode) m.parentNode.removeChild(m);
      setBackgroundInert();
      if (restore !== false) {
        var focus = previous && previous.isConnected ? previous : previousUnit ? app.querySelector('[data-uid="' + previousUnit + '"] [data-act="' + (previousAction || 'info') + '"]') : null;
        if (!focus) focus = document.getElementById('deckbtn') || document.getElementById('q');
        if (focus && focus.focus) focus.focus({ preventScroll: true });
      }
    }
    m.onkeydown = function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (e.key !== 'Tab') return;
      var focusable = Array.prototype.filter.call(m.querySelectorAll('button:not([disabled]),summary,input,textarea,select,[tabindex="0"]'), function (n) { return n.offsetParent !== null; });
      if (!focusable.length) { e.preventDefault(); m.focus(); return; }
      var first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && (document.activeElement === first || focusable.indexOf(document.activeElement) < 0)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || focusable.indexOf(document.activeElement) < 0)) { e.preventDefault(); first.focus(); }
    };
    m.onclick = function (e) { if (e.target === m) close(); };
    return close;
  }
  function layerHTML(m, h) {
    var card = m.querySelector('.sheet-card');
    var scroll = card ? card.scrollTop : 0;
    var active = document.activeElement;
    var signature = active && m.contains && m.contains(active) ? ['data-tab','data-mod','data-opt','data-tr','data-tcn','data-slot','data-tslot','data-tmod','data-topt','data-unit-plus','data-unit-minus','data-start-deck','data-act'].filter(function (k) { return active.hasAttribute(k); }).map(function (k) { return '[' + k + '="' + active.getAttribute(k) + '"]'; }).join('') : '';
    var focusOwner = signature && active.closest ? active.closest('[data-uid]') : null;
    if (focusOwner && focusOwner !== active) signature = '[data-uid="' + focusOwner.getAttribute('data-uid') + '"] ' + signature;
    m.innerHTML = '<div class="sheet-card" tabindex="-1"><div class="sheet-handle" aria-hidden="true"></div>' + h + '</div>';
    m._layerRestore = { scroll: scroll || 0, signature: signature };
  }
  function restoreLayer(m) {
    var saved = m._layerRestore; if (!saved) return;
    var next = m.querySelector('.sheet-card'); if (next) next.scrollTop = saved.scroll;
    if (saved.signature) { var target = m.querySelector(saved.signature); if (target && target.focus) target.focus({ preventScroll: true }); }
    m._layerRestore = null;
  }
  function focusLayer(m, inputId) {
    var target = inputId ? document.getElementById(inputId) : m.querySelector('[data-act=close]') || m.querySelector('button,input,textarea,select') || m.querySelector('.sheet-card') || m;
    if (target && target.focus) target.focus({ preventScroll: true });
  }
  function showDialog(options) {
    var m = document.createElement('div'); m.className = 'modal-backdrop'; app.appendChild(m);
    var close = mountLayer(m, options.title);
    m.innerHTML = '<section class="dialog"><div class="dialog-symbol">' + icon(options.danger ? 'flag' : 'decks') + '</div><h2>' + esc(options.title) + '</h2>' +
      '<p>' + esc(options.message || '') + '</p>' +
      (options.input ? '<label class="sr-only" for="dialog-input">' + esc(options.label || options.title) + '</label><textarea class="tf dialog-input" id="dialog-input" rows="' + (options.rows || 5) + '" placeholder="' + esc(options.placeholder || '') + '" spellcheck="false">' + esc(options.value || '') + '</textarea>' : '') +
      '<div class="field-error" id="dialog-error" role="alert"></div>' +
      '<div class="dialog-actions"><button class="btn' + (options.danger ? ' danger' : ' primary') + '" id="dialog-confirm">' + esc(options.confirm || '确认') + '</button>' +
      (options.discard ? '<button class="btn danger ghost" id="dialog-discard">' + esc(options.discard) + '</button>' : '') +
      '<button class="btn ghost" id="dialog-cancel">' + esc(options.cancel || '取消') + '</button></div></section>';
    document.getElementById('dialog-cancel').onclick = function () { close(); };
    document.getElementById('dialog-confirm').onclick = function () {
      var input = document.getElementById('dialog-input');
      if (options.onConfirm && options.onConfirm(input ? input.value : '', function (message) {
        document.getElementById('dialog-error').textContent = message;
        if (input) input.setAttribute('aria-invalid', 'true');
      }) === false) return;
      close();
    };
    if (options.discard) document.getElementById('dialog-discard').onclick = function () { close(); if (options.onDiscard) options.onDiscard(); };
    focusLayer(m, options.input ? 'dialog-input' : 'dialog-cancel');
    return close;
  }
  function copyText(text, success) {
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text;
      ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      var copied = false; try { copied = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      if (copied) toast(success || '已复制到剪贴板');
      else showDialog({ title: '复制内容', message: '长按选择并复制下方内容。', input: true, value: text, confirm: '完成' });
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast(success || '已复制到剪贴板'); }, fallback);
    else fallback();
  }
  function importCode() {
    showDialog({ title: '导入卡组', message: '粘贴 BA3 分享码，将卡组保存到本机。', input: true, placeholder: 'BA3.…', confirm: '导入卡组', onConfirm: function (text, error) {
      var d = unpackDeck(text.trim()); if (!d) { error('分享码无效，请检查是否完整。'); return false; }
      d.id = newDeck(d.country).id; // Import a copy; never overwrite an existing deck silently.
      if (!upsertDeck(d)) { error('无法保存，请检查本机存储空间。'); return false; }
      view = { name: 'detail', deck: d }; render(); toast('卡组已导入');
    } });
  }
  function commitDeck(toList) {
    var deck = view.deck; pruneDeck(deck);
    if (!upsertDeck(deck)) { toast('保存失败，请检查本机存储空间'); return false; }
    view = { name: toList ? 'list' : 'detail', deck: clone(deck) }; render(); toast('卡组已保存'); return true;
  }
  function leaveBuild() {
    if (!view.dirty) { view = { name: 'list' }; render(); return; }
    showDialog({ title: '保存这次编成？', message: '当前卡组有未保存的修改。保存后退出，或继续调整。', confirm: '保存后退出', discard: '放弃修改', cancel: '继续编辑', onConfirm: function () { return commitDeck(true); }, onDiscard: function () { view = { name: 'list' }; render(); } });
  }
  function goBack() {
    if (layers.length) { layers[layers.length - 1].close(); return true; }
    if (view.name === 'build') { leaveBuild(); return true; }
    if (view.name !== 'list') { view = { name: 'list' }; render(); return true; }
    return false;
  }
  window.BA_NAV = { back: goBack };

  /* ================= 配置 ================= */
  function loadCfg() {
    try {
      var raw = APP_STORAGE.getItem(LS_CFG);
      if (raw) {
        var c = JSON.parse(raw);
        if (c && c.ratio) CFG.ratio = c.ratio;
        if (c && c.costs) CFG.costs = c.costs;
      }
    } catch (e) {}
    applyCosts();
  }
  function saveCfg() {
    try { APP_STORAGE.setItem(LS_CFG, JSON.stringify(CFG)); } catch (e) { return false; }
    applyCosts();
    return true;
  }
  function applyCosts() {
    R.configure(CFG);                 // 把「分区可超比例」同步给规则层
    UNITS.forEach(function (u) {
      if (u.baseCost === undefined) u.baseCost = u.cost;
      u.cost = (CFG.costs[u.id] !== undefined) ? Number(CFG.costs[u.id]) : u.baseCost;
      u.costEdited = (CFG.costs[u.id] !== undefined);
    });
  }

  /**
   * 草稿语义：配卡页里的所有编辑只改内存里的 view.deck，不落盘。
   * 只有按「完成」才 upsertDeck 覆写；按「返回」若有未保存改动要确认丢弃。
   */
  /** 在同一个保存入口呈现草稿状态。 */
  function paintDoneBtn() {
    var b = document.getElementById('save-deck');
    if (!b) return;
    var dirty = !!(view && view.dirty);
    b.className = 'dock-save' + (dirty ? ' dirty' : '');
    b.innerHTML = '保存' + (dirty ? '<i class="dirtydot" aria-hidden="true"></i>' : '');
    b.setAttribute('aria-label', dirty ? '保存未提交的修改并查看卡组' : '保存并查看卡组');
  }
  function markDirty() {
    if (view && view.name === 'build' && !view.dirty) {
      view.dirty = true;
      paintDoneBtn();
    }
  }

  /* ============ 逻辑层已抽到 core/（见 core/rules.js, core/codec.js） ============ */
  var R = window.BACore.rules, CD = window.BACore.codec, DK = window.BACore.deck, ST = window.BACore.store;
  R.useData(D); CD.useData(D);
  var capsOf = R.capsOf, maxSlotsOf = R.maxSlotsOf, totalCapOf = R.totalCapOf,
    fmt = R.fmt,
    unitLimit = R.unitLimit, unitAllowed = R.unitAllowed, findOpt = R.findOpt,
    defaultOpt = R.defaultOpt, modsOf = R.modsOf, modCost = R.modCost,
    modsTrOf = R.modsTrOf, transModCost = R.transModCost, transOf = R.transOf,
    unitCost = R.unitCost, entryCost = R.entryCost, stats = R.stats,
    validate = R.validate, statOf = R.statOf, weaponMap = R.weaponMap,
    activeTurrets = R.activeTurrets, weaponGroups = R.weaponGroups,
    weaponById = R.weaponById, optionWeapons = R.optionWeapons,
    slotTypeName = R.slotTypeName, currentOpt = R.currentOpt,
    isSlotDefault = R.isSlotDefault, weaponDelta = R.weaponDelta,
    unitWeaponSwap = R.unitWeaponSwap, uniqByName = R.uniqByName,
    cardLoadout = R.cardLoadout, transportMode = R.transportMode,
    transportCandidates = R.transportCandidates, transportFits = R.transportFits;
  var b64e = CD.b64e, b64d = CD.b64d, packDeck = CD.packDeck, unpackDeck = CD.unpackDeck;
  var loadDecks = ST.loadDecks, upsertDeck = ST.upsertDeck,
    removeDeck = ST.removeDeck;
  var newDeck = DK.newDeck, normDeck = DK.normDeck, pruneDeck = DK.pruneDeck;



  /* ---------- 改装：当前选项 / 图标 / 武器增减 ---------- */
  function modIconPath(p) { return p ? 'modicons/' + p + '.png' : ''; }
  /** 武器图标（没有图标返回空串） */
  function wepIcon(w) { return w && w.ic ? 'wepicons/' + w.ic + '.png' : ''; }
  function equipmentImage(visual, selected) {
    return '<span class="equipment-image" aria-hidden="true"><img src="' + esc(visual.src) + '" alt="" decoding="async">' +
      (selected ? '<span class="choice-indicator">' + icon('check') + '</span>' : '') + '</span>';
  }
  function optionImage(u, slot, option, selected) {
    return option ? equipmentImage(window.BACore.modVisuals.option(u, slot, option), selected) : '';
  }
  function portraitThumb(unit) {
    return unit.img.replace(/^imgart\/([0-9]+)\.jpg$/, 'imgart/thumb/$1.webp');
  }
  // The game stores names such as "Weapons SU25T InnerPylons". Retain model
  // identifiers while making repeated slot/option prefixes unnecessary in the UI.
  var hardpointNames = [
    [/inn(?:er|ter)pylon/i, '内侧挂架'], [/middlepylon/i, '中段挂架'], [/outer\s*pylon/i, '外侧挂架'],
    [/centerline|centralpylon/i, '中线挂架'], [/wingtip/i, '翼尖挂架'],
    [/leftpylon/i, '左侧挂架'], [/rightpylon|starboardpylon/i, '右侧挂架'],
    [/wingpylons1/i, '机翼挂架 1'], [/wingpylons2/i, '机翼挂架 2'], [/pylon/i, '挂架'],
    [/forwardbay/i, '前弹舱'], [/rearbay/i, '后弹舱'], [/leftbay/i, '左弹舱'], [/rightbay/i, '右弹舱'],
    [/\bbay\b/i, '弹舱'], [/fuselage/i, '机身挂载'], [/\bwings\b/i, '机翼挂载'],
    [/mainturret/i, '主炮塔'], [/hullturret/i, '车体炮塔'], [/pintleturret/i, '枢轴枪架'],
    [/\bhull\b/i, '机身武器'], [/\btop\b/i, '顶部武器'], [/\bmain\b/i, '主武器'],
    [/\bfront\b/i, '前部武器'], [/\brear\b/i, '后部武器'], [/\bmiddle\b/i, '中部武器'],
    [/\bramp\b/i, '尾舱武器'], [/\bloadout\b/i, '弹药配置'], [/\bmg\b/i, '机枪'],
    [/missiles/i, '导弹'], [/\becm\b/i, '电子对抗']
  ];
  function slotLabel(slot) {
    if (slot.t === 3 || /\becm\b/i.test(slot.n)) {
      for (var i = 0; i < hardpointNames.length; i++) {
        if (hardpointNames[i][0].test(slot.n)) return hardpointNames[i][1];
      }
    }
    return slotTypeName(slot.t);
  }
  var optionNames = new WeakMap();
  function optionLabel(slot, option) {
    if (!option) return '未配置';
    if (!optionNames.has(slot)) {
      var tokens = slot.opts.map(function (o) { return (o.n || ('选项 ' + o.id)).trim().split(/\s+/); });
      var prefix = 0;
      while (tokens.length > 1 && tokens.every(function (parts) {
        return parts.length > prefix + 1 && parts[prefix].toLowerCase() === tokens[0][prefix].toLowerCase();
      })) prefix++;
      var translations = { base:'基础型', standard:'标准型', empty:'空挂载', fast:'高速型', upgraded:'升级型', upgrade:'升级型', armored:'加强装甲', nosmoke:'无烟幕', smoke:'烟幕', radar:'雷达' };
      var names = tokens.map(function (parts) {
        var name = parts.slice(prefix).join(' ');
        return translations[name.toLowerCase()] || name.replace(/\b(\d+)x(?=[A-Z0-9])/g, '$1×');
      });
      var labels = {};
      slot.opts.forEach(function (o, i) {
        labels[o.id] = names.indexOf(names[i]) === names.lastIndexOf(names[i]) ? names[i] : o.n;
      });
      optionNames.set(slot, labels);
    }
    return optionNames.get(slot)[option.id];
  }
  function changesOf(u, selection) {
    var changes = [];
    (u.mods || []).forEach(function (slot) {
      var option = findOpt(slot, selection[slot.id]);
      if (option && option !== defaultOpt(slot)) changes.push({ slot:slot, option:option });
    });
    return changes;
  }
  function primaryChange(changes) {
    return changes.find(function (change) { return change.slot.t === 3; }) || changes[0];
  }
  function configSummary(changes) {
    if (!changes.length) return '标准配置';
    var first = primaryChange(changes);
    return changes.length > 1 ? optionLabel(first.slot, first.option) + ' 等 ' + changes.length + ' 项' :
      slotLabel(first.slot) + ' · ' + optionLabel(first.slot, first.option);
  }
  function effectivePrice(slot, option) {
    return option && option !== defaultOpt(slot) ? Number(option.c) || 0 : 0;
  }
  function signedPoints(value) {
    return (value > 0 ? '+' : value < 0 ? '−' : '') + fmt(Math.abs(value)) + ' 点';
  }
  function modOptionRow(u, slot, o, deck, uid, transport) {
    var selection = transport ? modsTrOf(deck, uid) : modsOf(deck, uid);
    var cur = findOpt(slot, selection[slot.id]) || defaultOpt(slot), on = cur === o;
    var attrs = transport ? ['data-tmod','data-topt'] : ['data-mod','data-opt'];
    // Imported decks can explicitly store a priced default. The rules charge
    // that stored option until a different option is selected.
    var paid = cur && selection[slot.id] === cur.id ? Number(cur.c) || 0 : 0;
    var delta = on ? 0 : effectivePrice(slot, o) - paid;
    return '<button class="mopt' + (on ? ' on' : '') + '" ' + attrs[0] + '="' + slot.id + '" ' + attrs[1] + '="' + o.id + '" aria-pressed="' + on + '" title="' + esc(o.n) + '">' +
      optionImage(u, slot, o, on) +
      '<span class="choice-name">' + esc(optionLabel(slot, o)) + (o === defaultOpt(slot) ? '<small>默认</small>' : '') + '</span>' +
      '<span class="choice-price">' + signedPoints(delta) + '</span></button>';
  }
  function comparison(u, slot, cur) {
    var rows = '';
    slot.opts.forEach(function (option) {
      if (option === cur) return;
      var diff = weaponDelta(u, cur, option);
      if (!diff.add.length && !diff.del.length) return;
      function names(list) { return esc(uniqByName(list).map(function (w) { return w.n; }).join('、')); }
      rows += '<div class="comparison-option">' + optionImage(u, slot, option) + '<div><b>' + esc(optionLabel(slot, option)) + '</b>' +
        (diff.add.length ? '<p>装入 ' + names(diff.add) + '</p>' : '') +
        (diff.del.length ? '<p>移除 ' + names(diff.del) + '</p>' : '') + '</div></div>';
    });
    return rows ? '<details class="loadout-comparison"><summary>对比武器变化' + icon('chevron') + '</summary>' + rows + '</details>' : '';
  }
  function loadoutSlots(u, deck, uid, expanded, transport) {
    var selection = transport ? modsTrOf(deck, uid) : modsOf(deck, uid);
    var scope = transport ? 'tslot' : 'slot';
    return '<div class="loadout-slots">' + (u.mods || []).map(function (slot) {
      var cur = findOpt(slot, selection[slot.id]) || defaultOpt(slot), open = expanded === slot.id;
      var changed = cur !== defaultOpt(slot), panelId = 'choices-' + scope + '-' + uid + '-' + slot.id;
      return '<section class="loadout-slot' + (changed ? ' changed' : '') + '">' +
        '<button class="slot-toggle" data-' + scope + '="' + slot.id + '" aria-expanded="' + open + '" aria-controls="' + panelId + '">' +
        optionImage(u, slot, cur) + '<span class="slot-copy"><span class="slot-label">' + esc(slotLabel(slot)) + '</span>' +
        '<span class="slot-value">' + esc(optionLabel(slot, cur)) + '</span></span>' + icon('chevron') + '</button>' +
        '<div class="slot-options" id="' + panelId + '"' + (open ? '' : ' hidden') + '>' +
        (open ? '<div class="option-head"><span>配置选项</span><span>单价变化</span></div>' +
          slot.opts.map(function (o) { return modOptionRow(u, slot, o, deck, uid, transport); }).join('') + comparison(u, slot, cur) : '') +
        '</div></section>';
    }).join('') + '</div>';
  }
  function bindLoadout(root, u, deck, uid, transport, toggle, repaint) {
    var attr = transport ? 'data-tslot' : 'data-slot';
    Array.prototype.forEach.call(root.querySelectorAll('[' + attr + ']'), function (b) {
      b.onclick = function () { toggle(Number(b.getAttribute(attr))); };
    });
    var mod = transport ? 'data-tmod' : 'data-mod', opt = transport ? 'data-topt' : 'data-opt';
    Array.prototype.forEach.call(root.querySelectorAll('[' + mod + ']'), function (b) {
      b.onclick = function () {
        var slot = u.mods.find(function (s) { return s.id === Number(b.getAttribute(mod)); });
        var option = slot && findOpt(slot, Number(b.getAttribute(opt)));
        if (!option) return;
        var group = transport ? deck.modsTr : deck.mods;
        var selection = group[uid] || {};
        var current = findOpt(slot, selection[slot.id]) || defaultOpt(slot);
        if (option === current) return;
        if (option === defaultOpt(slot)) delete selection[slot.id];
        else selection[slot.id] = option.id;
        if (Object.keys(selection).length) group[uid] = selection;
        else delete group[uid];
        if (view.name === 'build' && !deck.entries[uid]) deck.entries[uid] = 1;
        markDirty(); repaint(); refreshBuild();
      };
    });
  }



  /* ================= 视图外壳 ================= */
  function render(keep) {
    var y = window.scrollY || 0;
    while (layers.length) layers[layers.length - 1].close(false);
    app.setAttribute('data-page', view.name);
    if (view.name === 'list') renderList();
    else if (view.name === 'create') renderCreate();
    else if (view.name === 'build') renderBuild();
    else if (view.name === 'detail') renderDetail();
    else if (view.name === 'settings') renderSettings();
    else if (view.name === 'catalog') renderCatalog();
    bindNavigation();
    try { window.scrollTo(0, keep ? y : 0); } catch (e) {}
  }
  function topbar(title, left, right) {
    return '<div class="topbar"><div class="tb-row">' + (left || '') +
      '<h1 class="tb-title">' + title + '</h1>' + (right || '') + '</div></div>';
  }
  function deckStatus(deck, v) {
    if (!(deck.specs || []).length || !Object.keys(deck.entries).length)
      return '<span class="status mid">卡组未完成</span>';
    if (v.st.total > v.st.totalCap) return '<span class="status bad">超出上限</span>';
    if (!v.ok) return '<span class="status mid">超限</span>';
    return '<span class="status ok">卡组有效</span>';
  }

  /* ================= 卡组列表 ================= */
  function renderList() {
    var decks = loadDecks().slice().sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
    var h = topbar('我的卡组', '<span class="brand-mark">' + icon('decks') + '</span>', buttonIcon('gear', '设置', 'settings'));
    h += '<div class="wrap home-actions"><button class="btn primary" id="new">' + icon('plus') + '新建卡组</button><button class="btn" id="importcode">' + icon('import') + '导入分享码</button></div>';
    h += '<section class="wrap collection-section">';
    h += '<div class="collection-tools searchbox">' + icon('search') + '<input id="deck-search" type="search" placeholder="搜索卡组名称或专精" aria-label="搜索我的卡组" value="' + esc(lastHomeQuery) + '"></div>';
    h += '<div class="filter-chips" role="group" aria-label="按国家筛选">' + [['all','全部'],['1','俄罗斯'],['2','美国']].map(function (x) { return '<button class="filter-chip' + (lastHomeCountry === x[0] ? ' on' : '') + '" data-country="' + x[0] + '" aria-pressed="' + (lastHomeCountry === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div><div class="filter-result" role="status" id="deck-count"></div><div id="deck-list"></div>';
    var mine = window.BA_MY_DECKS || [];
    if (mine.length && !APP_STORAGE.getItem('ba_mydecks_v3')) h += '<button class="sample-import" id="importmy">' + icon('import') + '<span><b>导入示例卡组</b><small>一次导入 ' + mine.length + ' 份</small></span>' + icon('chevron') + '</button>';
    h += '</section>' + bottomNav('list');
    app.innerHTML = h;
    document.getElementById('new').onclick = function () { view = { name: 'create', deck: newDeck(1) }; render(); };
    document.getElementById('gear').onclick = function () { view = { name: 'settings' }; render(); };
    document.getElementById('importcode').onclick = importCode;
    document.getElementById('deck-search').oninput = function () { lastHomeQuery = this.value; paintDecks(); };
    Array.prototype.forEach.call(document.querySelectorAll('[data-country]'), function (b) { b.onclick = function () {
      lastHomeCountry = b.getAttribute('data-country');
      Array.prototype.forEach.call(document.querySelectorAll('[data-country]'), function (x) { var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); }); paintDecks();
    }; });
    var imp = document.getElementById('importmy'); if (imp) imp.onclick = importMyDecks;
    function paintDecks() {
      var q = lastHomeQuery.trim().toLowerCase();
      var filtered = decks.filter(function (d) { return (lastHomeCountry === 'all' || String(d.country) === lastHomeCountry) && (!q || (d.name + ' ' + (d.specs || []).map(specName).join(' ')).toLowerCase().indexOf(q) >= 0); });
      var isFiltered = !!q || lastHomeCountry !== 'all';
      document.getElementById('deck-count').textContent = isFiltered && filtered.length ? '找到 ' + filtered.length + ' 份卡组' : '';
      var cards = filtered.map(function (d) {
        var v = validate(normDeck(clone(d))), st = v.st;
        var imgs = Object.keys(d.entries || {}).filter(function (id) { return UNIT[id] && UNIT[id].img && d.entries[id] > 0; }).slice(0, 4);
        return '<button class="deckcard" data-id="' + esc(d.id) + '"><span class="deck-topline"><span class="natchip country-' + d.country + '">' + esc(countryName(d.country)) + '</span>' + deckStatus(d, v) + '</span><span class="deck-title">' + esc(d.name || '未命名卡组') + '</span><span class="deck-specs">' + esc((d.specs || []).map(specName).join(' · ') || '尚未选择专精') + '</span>' +
          (imgs.length ? '<span class="deck-previews">' + imgs.map(function (id) { return '<img src="' + esc(portraitThumb(UNIT[id])) + '" loading="lazy" decoding="async" alt="">'; }).join('') + '</span>' : '') +
          '<span class="deck-metrics"><span><b class="num">' + fmt(st.total) + '</b><small>/ ' + fmt(st.totalCap) + ' 点</small></span></span><span class="bar' + (st.total > st.totalCap ? ' over' : '') + '"><i style="width:' + pct(st.total, st.totalCap) + '%"></i></span><span class="deck-footer"><span>' + (d.updatedAt ? new Date(d.updatedAt).toLocaleDateString('zh-CN', { month:'short', day:'numeric' }) + ' 更新' : '新建卡组') + '</span>' + icon('chevron') + '</span></button>';
      }).join('');
      if (!filtered.length) cards = '<div class="empty-state"><div class="empty-icon">' + icon(isFiltered ? 'search' : 'decks') + '</div><h2>' + (isFiltered ? '没有匹配的卡组' : '暂无卡组') + '</h2>' + (isFiltered ? '<p>试试其他名称，或切换国家筛选。</p>' : '') + '</div>';
      document.getElementById('deck-list').innerHTML = cards;
      bindCards('[data-id]', function (node) { var d = decks.filter(function (x) { return x.id === node.getAttribute('data-id'); })[0]; if (d) { view = { name:'detail', deck:normDeck(clone(d)) }; render(); } });
    }
    paintDecks();
  }
  function importMyDecks() {
    var mine = window.BA_MY_DECKS || [];
    mine.forEach(function (d, i) {
      var nd = newDeck(d.country);
      nd.id = 'imp_' + i;
      nd.name = d.name;
      nd.specs = (d.specs || []).slice(0, 2);
      nd.entries = {};
      Object.keys(d.entries || {}).forEach(function (k) { if (UNIT[k]) nd.entries[k] = d.entries[k]; });
      (['mods', 'trans', 'modsTr']).forEach(function (k) {
        if (d[k]) { nd[k] = {}; Object.keys(d[k]).forEach(function (u) { if (UNIT[u] && UNIT[String(d.trans && d.trans[u] && d.trans[u].id || u)]) nd[k][u] = d[k][u]; }); }
      });
      upsertDeck(nd);
    });
    try { APP_STORAGE.setItem('ba_mydecks_v3', '1'); } catch (e) {}
    toast('已导入 ' + mine.length + ' 个卡组');
    render();
  }
  function bindCards(sel, fn) {
    var nodes = document.querySelectorAll(sel);
    Array.prototype.forEach.call(nodes, function (n) { n.onclick = function () { fn(n); }; });
  }

  /* ================= 新建 ================= */
  function renderCreate() {
    var deck = view.deck;
    var h = topbar('新建卡组', buttonIcon('back', '返回我的卡组', 'back'));
    h += '<div class="wrap create-form"><div class="field"><label>选择国家</label><div class="country-grid" id="nat"></div></div><div class="field"><div class="section-heading"><label>选择两个专精</label><span id="spec-progress" class="num">0 / 2</span></div><div class="spec-grid" id="spec"></div><div class="specdesc" id="specdesc"></div></div><div class="field"><label for="dname">卡组名称</label><input class="name" id="dname" maxlength="24" placeholder="例如：近卫坦克旅" value="' + esc(deck.name === '新的卡组' ? '' : deck.name || '') + '"><p class="input-help">最多 24 个字符</p></div><button class="btn ghost" id="cancel">取消新建</button></div>';
    h += '<div class="create-footer"><span id="create-hint" role="status"></span><button class="btn primary" id="go" disabled>开始配卡 ' + icon('arrow') + '</button></div>';
    app.innerHTML = h;
    function paint() {
      var nat = document.getElementById('nat'), sp = document.getElementById('spec'); nat.innerHTML = ''; sp.innerHTML = '';
      D.countries.forEach(function (c) {
        var b = document.createElement('button'); b.className = 'country-card' + (deck.country === c.id ? ' on' : '');
        b.setAttribute('aria-pressed', String(deck.country === c.id));
        b.innerHTML = '<span class="country-code num" aria-hidden="true">' + (c.id === 1 ? 'RU' : 'US') + '</span><span><b>' + esc(c.name) + '</b></span>' + icon('check');
        b.onclick = function () { deck.country = c.id; deck.specs = []; paint(); }; nat.appendChild(b);
      });
      SPECS.filter(function (s) { return s.country === deck.country; }).forEach(function (s) {
        var on = deck.specs.indexOf(s.id) >= 0, b = document.createElement('button'); b.className = 'spec-card' + (on ? ' on' : ''); b.setAttribute('aria-pressed', String(on));
        var sum = SEC.reduce(function (a, x) { return a + (s.points[x.key] || 0); }, 0);
        b.innerHTML = '<span class="spec-check">' + (on ? icon('check') : icon('plus')) + '</span><span class="spec-name">' + esc(s.name) + '<small>' + esc(s.nameEn || '') + '</small></span>';
        var sm = document.createElement('small'); sm.className = 'spec-stats'; sm.textContent = fmt(sum) + ' 点 · ' + (s.maxSlots || 0) + ' 槽'; b.appendChild(sm);
        b.onclick = function () { if (on) deck.specs = deck.specs.filter(function (k) { return k !== s.id; }); else if (deck.specs.length >= 2) { toast('已选两个专精，先取消一个再替换'); return; } else deck.specs.push(s.id); paint(); }; sp.appendChild(b);
      });
      var last = deck.specs[deck.specs.length - 1]; document.getElementById('specdesc').textContent = last && SPEC[last] && SPEC[last].desc || '专精决定可用单位，以及各分区的点数和槽位。';
      document.getElementById('spec-progress').textContent = deck.specs.length + ' / 2';
      document.getElementById('go').disabled = deck.specs.length !== 2;
      document.getElementById('create-hint').textContent = deck.specs.length === 2 ? '已选两个专精' : '还需选择 ' + (2 - deck.specs.length) + ' 个专精';
    }
    paint();
    document.getElementById('dname').oninput = function () { deck.name = this.value; };
    document.getElementById('back').onclick = document.getElementById('cancel').onclick = function () { view = { name:'list' }; render(); };
    document.getElementById('go').onclick = function () {
      if (deck.specs.length !== 2) { toast('请选择两个专精'); return; }
      deck.name = (document.getElementById('dname').value || '').trim() || '新的卡组';
      if (!upsertDeck(deck)) { toast('创建失败，请检查本机存储空间'); return; }
      view = { name:'build', deck:normDeck(deck), section:firstSection(deck), q:'', dirty:false }; render();
    };
  }
  function firstSection(deck) {
    var caps = capsOf(deck);
    for (var i = 0; i < SEC.length; i++) if (caps[SEC[i].key] && caps[SEC[i].key].points) return SEC[i].key;
    return 'veh';
  }

  /* ================= 配卡主界面 ================= */
  function renderBuild() {
    app.innerHTML = '<div id="hero"></div><div class="build-sticky"><div class="tabbar" id="tabs" role="tablist" aria-label="单位分区"></div>' +
      '<div class="tools build-tools"><div class="searchbox">' + icon('search') +
      '<input id="q" type="search" aria-label="搜索可用单位" placeholder="搜索单位或型号" value="' + esc(view.q || '') + '"><button id="clear-search" class="search-clear" aria-label="清空搜索">' + icon('close') + '</button></div>' +
      '<button class="filter-toggle' + (view.onlyPicked ? ' on' : '') + '" id="only-picked" aria-label="只看已选单位" aria-pressed="' + !!view.onlyPicked + '">已选</button>' +
      '<label class="sort-control">' + icon('sort') + '<select id="sort-units" aria-label="单位排序"><option value="cost">点数从低到高</option><option value="name">按单位名称</option><option value="selected">已选优先</option></select></label></div></div>' +
      '<div class="secmeta" id="secmeta"></div><div id="result-count" class="filter-result build-result" aria-live="polite"></div><div class="grid" id="grid" role="tabpanel"></div><div id="dock"></div>';
    var q = document.getElementById('q');
    q.oninput = function () { view.q = q.value; paintGrid(); };
    document.getElementById('clear-search').onclick = function () { view.q = ''; q.value = ''; paintGrid(); q.focus(); };
    document.getElementById('only-picked').onclick = function () { view.onlyPicked = !view.onlyPicked; this.classList.toggle('on', view.onlyPicked); this.setAttribute('aria-pressed', String(view.onlyPicked)); paintGrid(); };
    var sort = document.getElementById('sort-units');
    sort.value = view.sort || 'cost';
    sort.onchange = function () { view.sort = this.value; paintGrid(); };
    refreshBuild();
  }
  function refreshBuild() {
    if (view.name !== 'build') return;
    var deck = view.deck, st = stats(deck);
    var caps = st.caps;
    var secTxt = (deck.specs || []).map(specName).join(' · ') || '未选专精';
    var over = st.total > st.totalCap;
    document.getElementById('hero').innerHTML = '<div class="topbar"><div class="tb-row">' +
      buttonIcon('back', '返回', 'back') + '<div class="build-heading"><h1 class="tb-title">' +
      esc(deck.name || '卡组') + '</h1><div class="build-specs">' + esc(secTxt) + '</div></div></div></div>';
    document.getElementById('back').onclick = leaveBuild;

    var t = '';
    SEC.forEach(function (s) {
      var cap = caps[s.key] || {}, used = st.points[s.key] || 0, sl = st.slots[s.key] || 0;
      if (!cap.points && !cap.slots && !sl) return;
      var bad = (cap.points && used > Math.round(cap.points * CFG.ratio)) || (cap.slots && sl > cap.slots);
      var warn = !bad && cap.points && used > cap.points;
      t += '<button class="tab' + (view.section === s.key ? ' on' : '') + (bad ? ' over' : (warn ? ' warn' : '')) +
        '" id="section-tab-' + s.key + '" data-sec="' + s.key + '" role="tab" aria-controls="grid" tabindex="' + (view.section === s.key ? 0 : -1) + '" aria-selected="' + (view.section === s.key) + '">' + esc(s.name) +
        (bad || warn ? '<span class="tab-alert" aria-label="' + (bad ? '超出上限' : '超出基础预算') + '">!</span>' : '') + '</button>';
    });
    document.getElementById('tabs').innerHTML = t;
    document.getElementById('grid').setAttribute('aria-labelledby', 'section-tab-' + view.section);
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (n) {
      n.onclick = function () { view.section = n.getAttribute('data-sec'); refreshBuild(); };
    });
    // 只滚动横向分区栏，调整卡片数量时保留页面阅读位置。
    var tb = document.getElementById('tabs');
    tb.onkeydown = function (event) {
      var keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (keys.indexOf(event.key) < 0) return;
      var tabs = Array.prototype.slice.call(tb.querySelectorAll('.tab'));
      var index = tabs.indexOf(event.target);
      if (index < 0) return;
      event.preventDefault();
      if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = tabs.length - 1;
      else index = (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      tabs[index].click();
      tb.querySelector('.tab.on').focus({ preventScroll:true });
    };
    var act = tb.querySelector && tb.querySelector('.tab.on');
    if (act && typeof tb.scrollTo === 'function') {
      var offset = act.getBoundingClientRect().left - tb.getBoundingClientRect().left;
      if (offset < 0 || offset + act.offsetWidth > tb.clientWidth)
        tb.scrollTo({ left: tb.scrollLeft + offset - (tb.clientWidth - act.offsetWidth) / 2, behavior: 'instant' });
    }

    var cap = caps[view.section] || { points: 0, slots: 0 };
    var used = st.points[view.section] || 0, sl = st.slots[view.section] || 0;
    var lim = Math.round((cap.points || 0) * CFG.ratio);
    document.getElementById('secmeta').innerHTML =
      '<h2>' + esc(secName(view.section)) + '</h2>' +
      '<span class="fig' + (sl > (cap.slots || 0) ? ' bad' : '') + '">' + sl + '/' + (cap.slots || 0) + ' 槽</span>' +
      '<span class="fig' + (used > lim ? ' bad' : '') + '">' + fmt(used) + '/' + fmt(cap.points || 0) + ' 点</span>' +
      (used > cap.points ? '<span class="fig limit-hint">上限 ' + fmt(lim) + ' 点</span>' : '');

    document.getElementById('dock').innerHTML =
      '<div class="dock"><div class="sum">' +
      '<span>卡组点数</span><b class="num' + (over ? ' over' : '') + '">' + fmt(st.total) + '<small> / ' + fmt(st.totalCap) + '</small></b></div>' +
      '<button class="go" id="deckbtn" aria-label="查看当前卡组编成">' + icon('decks') + '编成</button>' +
      '<button class="dock-save" id="save-deck">保存</button></div>';
    document.getElementById('deckbtn').onclick = openDeckSheet;
    document.getElementById('save-deck').onclick = function () { commitDeck(false); };
    paintDoneBtn();

    paintGrid();
  }
  function paintGrid() {
    var deck = view.deck, q = (view.q || '').toLowerCase();
    var list = UNITS.filter(function (u) {
      if (u.section !== view.section) return false;
      if (!unitAllowed(u, deck)) return false;
      if (view.onlyPicked && !deck.entries[u.id]) return false;
      if (!q) return true;
      return (u.name + ' ' + u.id).toLowerCase().indexOf(q) >= 0;
    }).sort(function (a, b) {
      if (view.sort === 'name') return a.name.localeCompare(b.name);
      if (view.sort === 'selected') {
        var pickedFirst = Number(!!deck.entries[b.id]) - Number(!!deck.entries[a.id]);
        if (pickedFirst) return pickedFirst;
      }
      return unitCost(deck, a.id) - unitCost(deck, b.id);
    });

    var count = document.getElementById('result-count'); if (count) count.textContent = q || view.onlyPicked ? '匹配 ' + list.length + ' 个单位' : '';
    var clear = document.getElementById('clear-search'); if (clear) clear.hidden = !view.q;
    var h = '';
    if (!list.length) {
      h = '<div class="empty-state" style="grid-column:1/-1"><div class="empty-icon">' + icon('search') + '</div><h2>' + (q ? '未找到匹配单位' : view.onlyPicked ? '此分区还没有已选单位' : '此分区暂无可用单位') + '</h2><p>' + (q ? '换一个型号，或清空搜索再试试。' : view.onlyPicked ? '关闭「已选」筛选，查看全部可用单位。' : '试试其他分区或专精组合。') + '</p></div>';
    }
    list.forEach(function (u) {
      var n = deck.entries[u.id] || 0, lim = unitLimit(u, deck);
      var c = unitCost(deck, u.id), base = u.cost || 0;
      var tr = transOf(deck, u.id);
      h += '<div class="ucard' + (n ? ' picked' : '') + '" data-uid="' + u.id + '">';
      h += '<button class="thumb unit-open" data-act="info" aria-label="查看 ' + esc(u.name) + ' 详情">';
      if (u.img) h += '<img src="' + esc(u.img) + '" loading="lazy" alt="" onerror="this.style.display=\'none\'">';
      else h += '<div class="fallback">' + esc(String(u.name).slice(0, 3)) + '</div>';
      h += '<div class="scrim"></div>';
      h += '<div class="cost num' + (c > base ? ' up' : '') + '">' + c + '</div>';
      h += '<div class="avail num">×' + lim + '</div>';

      if (n) h += '<span class="qty num">已选 ' + n + '</span>';
      h += '</button>';
      h += '<div class="ubody"><button class="uname" data-act="info">' + esc(u.name) + '</button>';
      // ② 小字：重量/班组/座位
      var meta = [];
      if (u.squad) meta.push('<span class="num">班组 ' + u.squad + '</span>');
      else if (u.seats) meta.push('<span class="num">座 ' + u.seats + '</span>');
      else if (u.w) meta.push('<span class="num">' + u.w + 't</span>');
      if (u.lift) meta.push('<span class="num">载 ' + u.lift + 't</span>');
      if (tr) meta.push('<span class="tag g">运</span>');
      if (u.costEdited) meta.push('<span class="tag o">调价</span>');
      if (meta.length) h += '<div class="umeta">' + meta.join('') + '</div>';
      h += '</div>';
      if ((u.mods || []).length) {
        var changes = changesOf(u, modsOf(deck, u.id));
        var summary = configSummary(changes), primary = primaryChange(changes);
        h += '<button class="configure-entry' + (changes.length ? ' changed' : '') + '" data-act="configure" aria-label="' +
          esc(u.name + '，改装，' + summary) + '">' + (primary ? optionImage(u, primary.slot, primary.option) : '') +
          '<span class="configure-title">' + (primary ? '' : icon('settings')) + '改装</span>' +
          '<span class="loadout-summary">' + esc(summary) + '</span>' + icon('chevron') + '</button>';
      }

      h += '<div class="unit-actions">';
      if (n) h += '<div class="qtybox"><button class="qb" data-act="minus" aria-label="减少 ' + esc(u.name) + '">−</button><span class="qn num">' + n + '</span><button class="qb" data-act="plus" aria-label="增加 ' + esc(u.name) + '"' + (n >= lim ? ' disabled' : '') + '>＋</button></div>';
      else h += '<button class="quick-add" data-act="add" aria-label="加入 ' + esc(u.name) + '">' + icon('plus') + '加入卡组</button>';
      h += '</div></div>';
    });
    document.getElementById('grid').innerHTML = h;

    Array.prototype.forEach.call(document.querySelectorAll('.ucard'), function (node) {
      var uid = Number(node.getAttribute('data-uid'));
      var plus = node.querySelector('[data-act=add]');
      if (plus) plus.onclick = function (e) { if (e && e.stopPropagation) e.stopPropagation(); addUnit(uid, 1); };
      var minus = node.querySelector('[data-act=minus]');
      if (minus) minus.onclick = function (e) { if (e && e.stopPropagation) e.stopPropagation(); addUnit(uid, -1); };
      var qplus = node.querySelector('[data-act=plus]');
      if (qplus) qplus.onclick = function (e) { if (e && e.stopPropagation) e.stopPropagation(); addUnit(uid, 1); };
      Array.prototype.forEach.call(node.querySelectorAll('[data-act=info]'), function (info) { info.onclick = function (e) { if (e && e.stopPropagation) e.stopPropagation(); openUnit(uid); }; });
      var configure = node.querySelector('[data-act=configure]');
      if (configure) configure.onclick = function () { openModSheet(uid); };
    });
  }

  /* ================= 卡片改装面板 ================= */
  function openModSheet(uid, slotId) {
    var u = UNIT[uid], deck = view.deck;
    if (!deck || !u || !(u.mods || []).length) return;
    var expanded = slotId == null ? null : slotId;
    var m = document.createElement('div');
    m.className = 'sheet loadout-sheet';
    app.appendChild(m);
    var close = mountLayer(m, u.name + ' 改装');
    function paint() {
      var h = '<div class="sheet-hd loadout-heading"><div><h2>单位改装</h2><p>' + esc(u.name) + '</p></div>' +
        '<button class="iconbtn" data-act="close" aria-label="关闭改装面板">' + icon('close') + '</button></div>' +
        '<div class="loadout-price"><span>单位点数</span><strong>' + fmt(unitCost(deck, uid)) + '<small>点</small></strong></div>' +
        loadoutSlots(u, deck, uid, expanded, false);
      if (!deck.entries[uid]) h += '<p class="loadout-note">更换配置时，该单位会加入卡组。</p>';
      layerHTML(m, h);
      m.querySelector('[data-act=close]').onclick = close;
      bindLoadout(m, u, deck, uid, false, function (id) { expanded = expanded === id ? null : id; paint(); }, paint);
      restoreLayer(m);
    }
    paint(); focusLayer(m);
  }
  function addUnit(uid, delta) {
    var deck = view.deck, u = UNIT[uid]; if (!u) return;
    var cur = deck.entries[uid] || 0;
    var max = Math.max(1, unitLimit(u, deck));
    var next = Math.max(0, Math.min(max, cur + delta));
    if (next === cur) {
      if (delta > 0) toast('该单位最多 ' + max + ' 个');
      else if (cur === 0 && delta < 0) toast('已经是 0 个');
      return;
    }
    // 减到 0 只从条目里移除，改装/运输保留在草稿里，再加回来仍在（提交时才清理）
    if (next === 0) delete deck.entries[uid];
    else deck.entries[uid] = next;
    markDirty();
    refreshBuild();
  }

  /* ================= 卡组抽屉 ================= */
  function openDeckSheet() {
    var deck = view.deck, st = stats(deck);
    var m = document.createElement('div');
    m.className = 'sheet';
    app.appendChild(m);
    var close = mountLayer(m, '单位与卡组详情');
    function paint() {
      st = stats(deck);
      var h = '<div class="sheet-hd"><h2>卡组 · ' + st.entries + ' 槽</h2>' +
        '<span class="pill num">' + fmt(st.total) + ' / ' + fmt(st.totalCap) + '</span>' +
        '<button class="iconbtn" data-act="close" aria-label="关闭面板">✕</button></div>';
      var any = false;
      SEC.forEach(function (s) {
        var ids = Object.keys(deck.entries).filter(function (k) { return UNIT[k] && UNIT[k].section === s.key; });
        if (!ids.length) return;
        any = true;
        var cap = st.caps[s.key] || {};
        h += '<div class="sectlabel">' + esc(s.name) + ' · ' + ids.length + '/' + (cap.slots || 0) +
          ' 槽 · ' + fmt(st.points[s.key] || 0) + '/' + fmt(cap.points || 0) + '</div>';
        h += '<div class="dlist">';
        ids.sort(function (a, b) { return (UNIT[a].cost || 0) - (UNIT[b].cost || 0); }).forEach(function (uid) {
          var u = UNIT[uid], n = deck.entries[uid], c = entryCost(deck, uid);
          var summary = configSummary(changesOf(u, modsOf(deck, uid)));
          var tr = transOf(deck, uid);
          h += '<div class="drow" data-uid="' + uid + '"><button class="drawer-unit" data-act="unit-detail">';
          if (u.img) h += '<img src="' + esc(portraitThumb(u)) + '" alt="" loading="lazy">';
          h += '<span class="dn"><b>' + esc(u.name) + '</b><span>' + fmt(c) + ' 点' +
            (summary !== '标准配置' ? ' · ' + esc(summary) : '') + '</span>' +
            (tr ? '<span>运输 · ' + esc(tr.u.name) + ' ×' + tr.n + '</span>' : '') + '</span>' + icon('chevron') + '</button>';
          h += '<div class="stepper"><button data-act="minus" aria-label="减少单位数量">−</button>' +
            '<span class="n' + (n ? '' : ' z') + ' num">' + n + '</span>' +
            '<button data-act="plus" aria-label="增加单位数量">＋</button></div>';
          h += '</div>';
        });
        h += '</div>';
      });
      if (!any) h += '<div class="empty"><b>卡组还是空的</b>关闭面板，点击单位卡上的「加入卡组」</div>';
      layerHTML(m, h);
      Array.prototype.forEach.call(m.querySelectorAll('[data-act=close]'), function (b) { b.onclick = close; });
      Array.prototype.forEach.call(m.querySelectorAll('.drow'), function (row) {
        var uid = Number(row.getAttribute('data-uid'));
        var bm = row.querySelector('[data-act=minus]'), bp = row.querySelector('[data-act=plus]');
        bm.onclick = function (e) { e.stopPropagation(); addUnitInSheet(uid, -1); };
        bp.onclick = function (e) { e.stopPropagation(); addUnitInSheet(uid, 1); };
        row.querySelector('[data-act=unit-detail]').onclick = function () { close(); openUnit(uid); };
      });
      m.onclick = function (e) { if (e.target === m) close(); };
      restoreLayer(m);
    }
    function addUnitInSheet(uid, d) {
      addUnit(uid, d);
      if (!deck.entries[uid]) { paint(); return; }
      paint();
    }
    paint(); focusLayer(m);
  }

  /* ================= 单位详情 ================= */
  function openUnit(uid) {
    var u = UNIT[uid]; if (!u) return;
    if (view.name === 'catalog') { view.deck = newDeck(u.country); view.deck.specs = (u.specs || []).slice(0, 2); }
    var deck = view.deck;
    if (!deck) return;
    var tab = 'stats', expandedSlot = null, expandedTransportSlot = null;
    var m = document.createElement('div');
    m.className = 'sheet';
    app.appendChild(m);
    var close = mountLayer(m, '单位与卡组详情');

    function paint() {
      var c = unitCost(deck, uid), n = deck.entries[uid] || 0, lim = unitLimit(u, deck);
      var tr = transOf(deck, uid);
      var h = '<div class="sheet-hd unit-heading">' +
        (tab !== 'stats' && u.img ? '<img class="unit-miniature" src="' + esc(portraitThumb(u)) + '" alt="">' : '') +
        '<h2>' + esc(u.name) + '</h2>' +
        '<span class="pill num">' + c + ' 点</span>' +
        '<button class="iconbtn" data-act="close" aria-label="关闭面板">✕</button></div>';
      if (tab === 'stats') {
        if (u.img) h += '<img class="hero" src="' + esc(u.img) + '" alt="">';
        if (u.id === 60 && u.img) h += '<p class="photo-credit">摄影 Vitaly V. Kuzmin · CC BY-SA 4.0</p>';
        h += '<div class="tagrow"><span class="tag">' + esc(countryName(u.country)) + '</span>' +
          '<span class="tag">' + esc(secName(u.section)) + '</span>' +
          '<span class="tag num">' + n + ' / ' + lim + '</span>';
        if (u.costEdited) h += '<span class="tag o">本地调价</span>';
        if (tr) h += '<span class="tag g">运输 ' + esc(tr.u.name) + '</span>';
        h += '</div>';
        h += '<div class="tagrow">' + (u.specs || []).map(function (sid) {
          return '<span class="tag">' + esc(specName(sid)) + '</span>';
        }).join('') + '</div>';
      }

      h += '<div class="seg" role="tablist" aria-label="单位详情">' +
        segBtn('stats', '参数') +
        segBtn('weapons', '武器') +
        segBtn('mods', '改装') +
        (u.squad || u.lift || u.seats ? segBtn('trans', '运输') : '') +
        '</div>';
      h += '<div id="mbody"></div>' + (view.name === 'catalog' ? '<div class="info-banner">兵器库中的改装仅供预览，不会更改已保存卡组。</div>' : '');
      if (view.name === 'catalog') h += '<div class="sheet-footer"><button class="btn primary" data-start-deck>以此国家新建卡组 ' + icon('arrow') + '</button></div>';
      else h += '<div class="sheet-footer">' + (n ? '<div class="stepper"><button data-unit-minus aria-label="减少单位数量">−</button><span class="n num">' + n + '</span><button data-unit-plus aria-label="增加单位数量"' + (n >= lim ? ' disabled' : '') + '>＋</button></div>' : '<button class="btn primary" data-unit-plus>' + icon('plus') + '加入卡组 · ' + c + ' 点</button>') + '<button class="btn ghost" data-act="close">完成</button></div>';
      layerHTML(m, h);
      Array.prototype.forEach.call(m.querySelectorAll('[data-act=close]'), function (b) { b.onclick = close; });
      var plus = m.querySelector('[data-unit-plus]'), minus = m.querySelector('[data-unit-minus]'), start = m.querySelector('[data-start-deck]');
      if (plus) plus.onclick = function () { addUnit(uid, 1); paint(); };
      if (minus) minus.onclick = function () { addUnit(uid, -1); paint(); };
      if (start) start.onclick = function () { close(); var draft = newDeck(u.country); draft.specs = (u.specs || []).slice(0, 1); view = { name:'create', deck:draft }; render(); };
      Array.prototype.forEach.call(m.querySelectorAll('[data-tab]'), function (b) {
        b.onclick = function () {
          if (tab === b.getAttribute('data-tab')) return;
          tab = b.getAttribute('data-tab');
          paint();
          m.querySelector('.sheet-card').scrollTop = 0;
        };
      });
      m.onclick = function (e) { if (e.target === m) close(); };
      var body = m.querySelector('#mbody');
      body.innerHTML = tab === 'stats' ? htmlStats(uid)
        : tab === 'weapons' ? htmlWeapons(uid)
        : tab === 'mods' ? htmlMods(uid)
        : htmlTrans(uid);
      bindBody(body, uid);
      restoreLayer(m);
    }
    function segBtn(k, label) {
      return '<button data-tab="' + k + '" role="tab" aria-selected="' + (tab === k) + '" class="' + (tab === k ? 'on' : '') + '">' + label + '</button>';
    }

    /* ---- 参数 ---- */
    function htmlStats(uid) {
      var u = UNIT[uid], S = statOf(deck, uid), mob = S.mob || {}, sen = S.sen || {}, opt = S.opt || {}, arm = S.arm || {};
      var h = '';
      if (arm.kf || arm.hf) {
        h += '<div class="sectlabel">装甲' + (arm.n ? ' · ' + esc(arm.n) : '') + '</div>';
        if (arm.hp) h += kv('生命值', arm.hp, '', 'wide');
        h += '<div class="armor">';
        [['正', arm.kf, arm.hf], ['侧', arm.ks, arm.hs], ['后', arm.kr, arm.hr], ['顶', arm.kt, arm.ht]].forEach(function (x) {
          h += '<div class="a"><div class="k">' + x[0] + '</div>' +
            '<div class="v' + (x[1] < 50 ? ' low' : '') + '">' + (x[1] || 0) + '</div>' +
            '<div class="k num" style="color:var(--ink3)">' + (x[2] || 0) + '</div></div>';
        });
        h += '</div><div class="note">上排动能装甲 · 下排破甲装甲（正/侧/后/顶）</div>';
      }
      h += '<div class="kvgrid">';
      if (opt.g) h += kv('观瞄 地面', opt.g, 'm');
      if (opt.l) h += kv('观瞄 低空', opt.l, 'm');
      if (opt.h) h += kv('观瞄 高空', opt.h, 'm');
      if (mob.r) h += kv('公路', mob.r, 'km/h');
      if (mob.c) h += kv('越野', mob.c, 'km/h');
      if (mob.w) h += kv('水上', mob.w, 'km/h');
      if (u.w) h += kv('重量', u.w, 't');
      if (u.seats) h += kv('座位', u.seats, '');
      if (u.squad) h += kv('班组', u.squad, '人');
      if (u.lift) h += kv('可载重', u.lift, 't');
      if (u.stress) h += kv('耐久', u.stress, '');
      if (S.stealth && S.stealth !== 1) h += kv('隐蔽', S.stealth, '');
      h += '</div>';
      var flags = [];
      if (mob.a || u.amph) flags.push('两栖');
      if (mob.d || u.airdrop) flags.push('可空投');
      if (sen.r) flags.push('雷达');
      if (sen.las) flags.push('激光指示');
      if (opt.n) flags.push(opt.n);
      if (flags.length) h += '<div class="tagrow">' + flags.map(function (f) { return '<span class="tag">' + esc(f) + '</span>'; }).join('') + '</div>';
      h += '<div class="kvgrid"><div class="kv"><div class="k">基础点数</div><div class="v num">' + (u.baseCost || u.cost) + '</div></div>' +
        '<div class="kv"><div class="k">当前点数</div><div class="v num">' + unitCost(deck, uid) + '</div></div></div>';
      if (trOf()) h += '<div class="note">运输：' + esc(trOf().u.name) + ' × ' + trOf().n +
        '（+' + fmt((trOf().u.cost || 0) + transModCost(deck, uid)) + ' 点/份）</div>';
      return h;
    }
    function trOf() { return transOf(deck, uid); }
    function kv(k, v, unit, cls) {
      return '<div class="kv' + (cls ? ' ' + cls : '') + '"><div class="k">' + esc(k) + '</div>' +
        '<div class="v num">' + esc(v) + (unit ? '<small>' + esc(unit) + '</small>' : '') + '</div></div>';
    }

    /* ---- 武器 ---- */
    function htmlWeapons(uid) {
      var groups = weaponGroups(deck, uid, u);
      var equipped = groups.filter(function (g) { return g.active; });
      var available = groups.filter(function (g) { return !g.active && !g.other; });
      var ungrouped = groups.filter(function (g) { return g.other; });
      // A squad variant supplies a complete replacement list for its own unit.
      var variantSlot = (u.mods || []).find(function (s) {
        var o = currentOpt(deck, uid, s); return o && o.ru && s.t === 7;
      });
      if (variantSlot) {
        var o = currentOpt(deck, uid, variantSlot), weapons = optionWeapons(u, o);
        if (weapons.length) {
          equipped = [{ name:optionLabel(variantSlot, o), weapons:weapons, active:true }];
          available = []; ungrouped = [];
        }
      }
      function groupRow(g) {
        var h = '<section class="turret weapon-group" data-equipped="' + !!g.active + '"><div class="th">' +
          '<span class="nm">' + esc(g.name) + '</span></div>';
        g.weapons.forEach(function (w) {
          var details = [];
          if (w.a) details.push(w.a);
          if (w.dmg != null) details.push('伤害 ' + w.dmg);
          if (w.pen != null) details.push('穿深 ' + w.pen);
          if (w.rng != null) details.push(w.rng + ' m');
          h += '<div class="wrow">' + equipmentImage(window.BACore.modVisuals.weapon(w)) +
            '<div class="weapon-copy"><span class="wn">' + esc(w.n) + (w.q == null ? '' : '<i>×' + w.q + '</i>') + '</span>' +
            '<span class="wd">' + esc(details.join(' · ')) + '</span></div></div>';
        });
        return h + '</section>';
      }
      var h = '';
      if (equipped.length) h += '<h3 class="equipment-label">当前配置</h3>' + equipped.map(groupRow).join('');
      if (ungrouped.length) h += ungrouped.map(groupRow).join('');
      if (available.length) h += '<details class="weapon-alternatives"><summary>备选武器' + icon('chevron') + '</summary>' +
        available.map(groupRow).join('') + '</details>';
      return h || '<div class="note">该单位没有武器数据</div>';
    }

    function htmlMods(uid) {
      if (!(u.mods || []).length) return '<div class="note">该单位没有改装选项</div>';
      var h = loadoutSlots(u, deck, uid, expandedSlot, false);
      if (view.name === 'build' && !deck.entries[uid]) h += '<p class="loadout-note">更换配置时，该单位会加入卡组。</p>';
      return h;
    }

    /* ---- 运输 ---- */
    function htmlTrans(uid) {
      var u = UNIT[uid];
      var isInf = transportMode(u) === 'inf';
      var cur = transOf(deck, uid);
      var list = transportCandidates(deck, u);
      var h = '<div class="note">' + (isInf
        ? '班组 ' + u.squad + ' 人：只能上座位数 ≥ ' + u.squad + ' 的载具。运输点数按份数计入条目。'
        : '整备重量 ' + (u.w || 0) + ' 吨：只能上载重 ≥ ' + (u.w || 0) + ' 吨的载具。') + '</div>';
      h += '<div class="optlist" style="margin-bottom:10px">' +
        '<button class="opt' + (!cur ? ' on' : '') + '" data-tr="0">' +
        '<span class="chk">✓</span><span class="on">不搭载（步行）</span></button></div>';
      var groups = { 4: '地面载具', 8: '直升机', 16: '运输机', 32: '舰船' };
      var byType = {};
      list.forEach(function (x) { (byType[x.type] = byType[x.type] || []).push(x); });
      [4, 8, 16, 32].forEach(function (ty) {
        var arr = byType[ty]; if (!arr || !arr.length) return;
        h += '<div class="sectlabel">' + groups[ty] + ' · ' + arr.length + '</div>';
        arr.slice(0, 40).forEach(function (x) {
          var on = cur && cur.u.id === x.id;
          var fit = transportFits(u, x);
          var f1 = isInf ? ((x.seats || 0) + ' 座') : ((x.lift || 0) + ' 吨');
          h += '<button class="trow' + (on ? ' on' : '') + (fit ? '' : ' badt') + '" data-tr="' + x.id + '">' +
            '<span class="tn">' + esc(x.name) + '</span>' +
            '<span class="tf">' + f1 + '<br><span class="mute">+' + (x.cost || 0) + ' 点</span></span></button>';
        });
        if (arr.length > 40) h += '<div class="note">还有 ' + (arr.length - 40) + ' 个，用搜索缩小范围</div>';
      });
      if (!list.length) h += '<div class="empty" style="padding:24px 0"><b>没有能装下它的载具</b>' +
        (isInf ? '同国家里没有座位够的载具' : '同国家里没有载重够的载具') + '</div>';
      if (cur) {
        h += '<div class="sectlabel">运输数量</div><div class="chips">';
        [1, 2, 3, 4].forEach(function (k) {
          h += '<button class="chip sm' + (cur.n === k ? ' on' : '') + '" data-tcn="' + k + '">× ' + k + '</button>';
        });
        h += '</div><div class="note">每份运输单独计点，座位/载重也按份数累计。</div>';
        var tm = (cur.u.mods || []);
        if (tm.length) {
          h += '<div class="sectlabel">运输车改装</div>';
          h += loadoutSlots(cur.u, deck, uid, expandedTransportSlot, true);
        }
      }
      return h;
    }

    /* ---- 事件 ---- */
    function bindBody(body, uid) {
      if (tab === 'mods') bindLoadout(body, u, deck, uid, false, function (id) {
        expandedSlot = expandedSlot === id ? null : id; paint();
      }, paint);
      Array.prototype.forEach.call(body.querySelectorAll('[data-tr]'), function (b) {
        b.onclick = function () {
          var tid = Number(b.getAttribute('data-tr'));
          var old = deck.trans[uid];
          if (tid === (old ? old.id : 0)) return;
          delete deck.modsTr[uid];
          expandedTransportSlot = null;
          if (!tid) delete deck.trans[uid];
          else deck.trans[uid] = { id:tid, n:old ? old.n : 1 };
          markDirty(); paint(); refreshBuild();
        };
      });
      Array.prototype.forEach.call(body.querySelectorAll('[data-tcn]'), function (b) {
        b.onclick = function () {
          var k = Number(b.getAttribute('data-tcn'));
          if (!deck.trans[uid]) return;
          deck.trans[uid].n = k;
          markDirty(); paint(); refreshBuild();
        };
      });
      var tr = transOf(deck, uid);
      if (tab === 'trans' && tr) bindLoadout(body, tr.u, deck, uid, true, function (id) {
        expandedTransportSlot = expandedTransportSlot === id ? null : id; paint();
      }, paint);
    }
    lastUnit = {
      deck: deck, uid: uid,
      setTab: function (t) { tab = t; paint(); },
      html: function (t) {
        return t === 'weapons' ? htmlWeapons(uid)
          : t === 'mods' ? htmlMods(uid)
          : t === 'trans' ? htmlTrans(uid)
          : htmlStats(uid);
      }
    };
    paint(); focusLayer(m);
  }

  /* ================= 卡组详情 ================= */
  function renderDetail() {
    var deck = normDeck(view.deck);
    var v = validate(deck), st = v.st;
    var p = pct(st.total, st.totalCap);
    var over = st.total > st.totalCap;
    var specTxt = (deck.specs || []).map(specName).join(' · ');
    var h = topbar('卡组详情', buttonIcon('back', '返回我的卡组', 'back'),
      '<button class="iconbtn t ok" id="edit">编辑</button>');
    h += '<div class="wrap">';
    h += '<section class="deckcard"><div class="deck-topline"><span class="natchip country-' + deck.country + '">' + esc(countryName(deck.country)) + '</span>' + deckStatus(deck, v) + '</div>' +
      '<h2 class="deck-title">' + esc(deck.name || '未命名卡组') + '</h2><span class="deck-specs">' + esc(specTxt || '未选专精') + '</span>' +
      '<div class="deck-metrics"><span><b class="num">' + fmt(st.total) + '</b><small>/ ' + fmt(st.totalCap) + ' 点</small></span></div>' +
      '<div class="bar' + (over ? ' over' : '') + '"><i style="width:' + p.toFixed(1) + '%"></i></div></section>';

    h += '<details class="validation-panel"' + (v.ok ? '' : ' open') + '><summary>' + icon('shield') + '<span>编成校验</span><span class="status ' + (v.ok ? 'ok' : 'mid') + '">' + (v.ok ? '全部通过' : '需关注') + '</span>' + icon('chevron') + '</summary><div class="deckcard" style="padding:6px 12px">';
    v.checks.forEach(function (c) {
      h += '<div class="checkrow' + (c[0] ? '' : ' bad') + '">' +
        '<span class="ci ' + (c[0] ? 'ok' : 'bad') + '">' + (c[0] ? '✓' : '✕') + '</span>' +
        '<span class="cl">' + esc(c[1]) + '</span><span class="cr">' + esc(c[2]) + '</span></div>';
    });
    h += '</div>';

    h += '</details>';
    h += '<div class="sectlabel">分区构成</div><div class="deckcard" style="padding:6px 12px">';
    SEC.forEach(function (s) {
      var pp = st.points[s.key] || 0, sl = st.slots[s.key] || 0, cc = st.caps[s.key] || {};
      if (!pp && !sl && !(cc.points || cc.slots)) return;
      h += '<div class="checkrow"><span class="cl">' + esc(s.name) + '</span>' +
        '<span class="cr">' + sl + '/' + (cc.slots || 0) + ' 槽 · ' + fmt(pp) + '/' + fmt(cc.points || 0) + '</span></div>';
    });
    h += '</div>';

    var ids = Object.keys(deck.entries).filter(function (k) { return UNIT[k] && deck.entries[k] > 0; });
    ids.sort(function (a, b) {
      return SEC.findIndex(function (s) { return s.key === UNIT[a].section; }) -
             SEC.findIndex(function (s) { return s.key === UNIT[b].section; });
    });
    h += '<div class="sectlabel">单位清单 · ' + ids.length + '</div><div class="deckcard" style="padding:6px 12px">';
    if (!ids.length) h += '<div class="checkrow"><span class="cl mute">还没有单位</span></div>';
    ids.forEach(function (uid) {
      var u = UNIT[uid], n = deck.entries[uid], c = entryCost(deck, uid);
      var changes = changesOf(u, modsOf(deck, uid)), tr = transOf(deck, uid);
      var summary = changes.length ? configSummary(changes) : tr ? '运输 · ' + tr.u.name : (u.mods || []).length ? '标准配置' : '';
      var line = '<span class="deck-entry-name"><b>' + esc(u.name) + '</b>' +
        (summary ? '<small>' + esc(summary) + '</small>' : '') + '</span>' +
        '<span class="deck-entry-cost"><b>' + fmt(c) + ' 点</b><small>×' + n + '</small></span>';
      if (!changes.length && !tr) {
        h += '<div class="deck-entry-line">' + line + '</div>';
        return;
      }
      function changeRows(unit, items) {
        return items.map(function (change) {
          return '<div><dt>' + esc(slotLabel(change.slot)) + '</dt><dd>' + optionImage(unit, change.slot, change.option) +
            '<span>' + esc(optionLabel(change.slot, change.option)) + '</span></dd></div>';
        }).join('');
      }
      h += '<details class="deck-entry-config"><summary class="deck-entry-line">' + line + icon('chevron') + '</summary>' +
        '<dl class="deck-entry-parts">' + changeRows(u, changes);
      if (tr) h += '<div><dt>运输</dt><dd>' + esc(tr.u.name) + ' ×' + tr.n + '</dd></div>' + changeRows(tr.u, changesOf(tr.u, modsTrOf(deck, uid)));
      h += '</dl></details>';
    });
    h += '</div>';

    var code = packDeck(deck);
    h += '<details class="share-panel"><summary>分享口令 ' + icon('chevron') + '</summary><div class="codebox" tabindex="0">' + esc(code) + '</div></details>';
    h += '<div style="height:10px"></div><button class="btn" id="copy">复制口令</button>';
    h += '<button class="btn ghost" id="import">粘贴口令 / 导入</button>';
    h += '<button class="btn danger" id="del">删除卡组</button>';
    h += '</div>';
    app.innerHTML = h;

    document.getElementById('back').onclick = function () { view = { name: 'list' }; render(); };
    document.getElementById('edit').onclick = function () {
      view = { name: 'build', deck: normDeck(clone(deck)), section: firstSection(deck), q: '', dirty: false }; render();
    };

    document.getElementById('copy').onclick = function () { copyText(code, '分享码已复制'); };
    document.getElementById('import').onclick = importCode;
    document.getElementById('del').onclick = function () {
      showDialog({ title:'删除这个卡组？', message:'“' + (deck.name || '未命名卡组') + '”将从本机移除。此操作无法撤销。', confirm:'删除卡组', danger:true, onConfirm:function () { if (!removeDeck(deck.id)) { toast('删除失败，请检查设备剩余空间'); return false; } view = { name:'list' }; render(); toast('卡组已删除'); } });
    };
  }


  /* ================= 设置 ================= */

  function renderSettings() {
    var h = topbar('设置', buttonIcon('back', '返回我的卡组', 'back'));
    h += '<div class="wrap"><section class="settings-group"><div class="section-heading"><h2>规则与点数</h2></div>' +
      '<div class="field"><label for="rRatio">分区预算倍率</label><div class="settings-row"><input class="tf" id="rRatio" type="number" min="1" max="2" step="0.01" inputmode="decimal" value="' + CFG.ratio + '"><span class="num">×</span></div>' +
      '<p class="input-help">默认 1.10，允许单个分区超出预算 10%。卡组总预算为 10,000 点。</p><div class="field-error" id="ratio-error" role="alert"></div></div><button class="btn primary" id="save">保存设置</button></section>';
    h += '<section class="settings-group"><div class="section-heading"><h2>配置备份</h2></div><p class="input-help">备份分区倍率与本地点数。备份卡组请在卡组详情中复制分享码。</p>' +
      '<button class="btn" id="export">' + icon('copy') + '复制配置 JSON</button><button class="btn" id="import">' + icon('import') + '导入配置 JSON</button><button class="btn danger ghost" id="reset">恢复默认配置</button></section>';
    h += '<section class="settings-group"><div class="section-heading"><h2>版本信息</h2></div><div class="settings-row"><span>应用版本</span><span class="num">' + APP_VERSION + '</span></div>' +
      '<div class="settings-row"><span>数据版本</span><span class="num">' + esc(D.version) + '</span></div><p class="input-help">' + esc(D.gameVersion) + '</p></section></div>' + bottomNav('settings');
    app.innerHTML = h;
    document.getElementById('back').onclick = function () { view = { name:'list' }; render(); };
    document.getElementById('save').onclick = function () {
      var input = document.getElementById('rRatio'), r = Number(input.value);
      if (!isFinite(r) || r < 1 || r > 2) { document.getElementById('ratio-error').textContent = '请输入 1.00–2.00 之间的数值。'; input.setAttribute('aria-invalid','true'); input.focus(); return; }
      var previous = CFG.ratio; CFG.ratio = r;
      if (!saveCfg()) { CFG.ratio = previous; document.getElementById('ratio-error').textContent = '保存失败，请检查设备剩余空间。'; return; }
      toast('设置已保存'); render(true);
    };
    document.getElementById('export').onclick = function () { copyText(JSON.stringify({ratio:CFG.ratio,costs:CFG.costs},null,2), '配置已复制'); };
    document.getElementById('import').onclick = function () {
      showDialog({ title:'导入配置', message:'粘贴此前备份的配置 JSON。', input:true, placeholder:'{"ratio":1.1,"costs":{}}', confirm:'应用配置', onConfirm:function (text,error) {
        try {
          var o = JSON.parse(text); if (!o || typeof o !== 'object' || Array.isArray(o)) throw Error();
          var ratio = o.ratio === undefined ? CFG.ratio : Number(o.ratio);
          if (!isFinite(ratio) || ratio < 1 || ratio > 2) { error('分区比例必须在 1.00–2.00 之间。'); return false; }
          var costs = o.costs === undefined ? CFG.costs : o.costs;
          if (!costs || typeof costs !== 'object' || Array.isArray(costs) || Object.keys(costs).some(function (k) { return !UNIT[k] || !isFinite(Number(costs[k])) || Number(costs[k]) < 0; })) { error('点数覆盖包含无效单位或数值。'); return false; }
          var previous = clone(CFG); CFG.ratio = ratio; CFG.costs = costs;
          if (!saveCfg()) { CFG = previous; error('保存失败，请检查设备剩余空间。'); return false; }
          render(); toast('配置已导入');
        } catch(e) { error('JSON 格式有误，请检查后重试。'); return false; }
      } });
    };
    document.getElementById('reset').onclick = function () { showDialog({title:'恢复默认配置？',message:'分区比例将恢复为 1.10，并移除本地点数覆盖。已保存卡组会保留。',confirm:'恢复默认',onConfirm:function () { var previous = CFG; CFG = clone(DEFAULT_CFG); if (!saveCfg()) { CFG = previous; toast('保存失败，请检查设备剩余空间'); return false; } render(); toast('已恢复默认配置'); }}); };
  }

  function renderCatalog() {
    var h = topbar('兵器库', '<span class="brand-mark">' + icon('catalog') + '</span>');
    h += '<div class="wrap"><div class="searchbox">' + icon('search') + '<input type="search" id="q" aria-label="搜索兵器库" placeholder="搜索单位名称 / 型号" value="' + esc(view.q || '') + '"><button id="clear-search" class="search-clear" aria-label="清空搜索">' + icon('close') + '</button></div>' +
      '<div class="catalog-filters"><label><span class="sr-only">按国家筛选</span><select class="sort-select" id="catalog-country"><option value="all">全部国家</option>' + D.countries.map(function(c) { return '<option value="' + c.id + '">' + esc(c.name) + '</option>'; }).join('') + '</select></label>' +
      '<label><span class="sr-only">按分区筛选</span><select class="sort-select" id="catalog-section"><option value="all">全部分区</option>' + SEC.map(function(s) { return '<option value="' + s.key + '">' + esc(s.name) + '</option>'; }).join('') + '</select></label></div>' +
      '<div class="filter-result" role="status" id="catalog-count"></div></div><div class="grid catalog-grid" id="grid"></div>' + bottomNav('catalog');
    app.innerHTML = h;
    document.getElementById('q').oninput = function () { view.q = this.value; paint(); };
    document.getElementById('clear-search').onclick = function () { view.q = ''; var input = document.getElementById('q'); input.value = ''; paint(); input.focus(); };
    ['country','section'].forEach(function(k) { var el = document.getElementById('catalog-' + k); el.value = view[k] || 'all'; el.onchange = function () { view[k] = el.value; paint(); }; });
    function paint() {
      var q = (view.q || '').toLowerCase().trim();
      document.getElementById('clear-search').hidden = !q;
      var list = UNITS.filter(function(u) { return (!q || (u.name + ' ' + u.id).toLowerCase().indexOf(q) >= 0) && (!view.country || view.country === 'all' || String(u.country) === view.country) && (!view.section || view.section === 'all' || u.section === view.section); });
      var isFiltered = !!q || (view.country && view.country !== 'all') || (view.section && view.section !== 'all');
      document.getElementById('catalog-count').textContent = isFiltered && list.length ? '找到 ' + list.length + ' 个单位' : '';
      document.getElementById('grid').innerHTML = list.map(function(u) { return '<article class="ucard" data-uid="' + u.id + '"><button class="thumb unit-open" data-catalog="' + u.id + '" aria-label="查看 ' + esc(u.name) + ' 详情">' + (u.img ? '<img src="' + esc(u.img) + '" loading="lazy" alt="">' : '<span class="fallback">' + esc(u.name.slice(0,3)) + '</span>') + '<span class="scrim"></span><span class="cost num">' + u.cost + ' 点</span></button><div class="ubody"><button class="uname" data-catalog="' + u.id + '">' + esc(u.name) + '</button><div class="umeta">' + esc(countryName(u.country)) + ' · ' + esc(secName(u.section)) + '</div></div></article>'; }).join('') || '<div class="empty-state" style="grid-column:1/-1"><div class="empty-icon">' + icon('search') + '</div><h2>未找到匹配单位</h2><p>换一个型号，或调整筛选条件。</p></div>';
      Array.prototype.forEach.call(document.querySelectorAll('[data-catalog]'), function(b) { b.onclick = function () { openUnit(Number(b.getAttribute('data-catalog'))); }; });
    }
    paint();
  }

  /* ================= 启动 ================= */
  try {
    if (window.BACore.nativeStorage) APP_STORAGE = window.BACore.nativeStorage.create(window.BAStorage, localStorage);
  } catch (error) {
    app.innerHTML = '<section class="wrap empty-state"><div class="empty-icon">' + icon('decks') + '</div><h1>暂时无法打开本机存储</h1><p>请检查设备剩余空间后重新打开应用。原有卡组未被覆盖。</p></section>';
    return;
  }
  ST.useStorage(APP_STORAGE);
  loadCfg();
  window.BA_DEBUG = {
    capsOf: capsOf, maxSlotsOf: maxSlotsOf, totalCapOf: totalCapOf,
    unitLimit: unitLimit, unitAllowed: unitAllowed, modCost: modCost,
    transOf: transOf, transModCost: transModCost, unitCost: unitCost, entryCost: entryCost,
    stats: stats, validate: validate, statOf: statOf,
    weaponGroups: weaponGroups, optionWeapons: optionWeapons,
    weaponById: weaponById, cardLoadout: cardLoadout, wepIcon: wepIcon,
    modIconPath: modIconPath, slotTypeName: slotTypeName, currentOpt: currentOpt,
    isSlotDefault: isSlotDefault, weaponDelta: weaponDelta, unitWeaponSwap: unitWeaponSwap,
    modOptionRow: modOptionRow, openModSheet: openModSheet,
    transportCandidates: transportCandidates, transportMode: transportMode,
    packDeck: packDeck, unpackDeck: unpackDeck,
    // 测试钩子
    getView: function () { return view; },
    setView: function (v) { view = v; },
    render: render,
    markDirty: markDirty,
    pruneDeck: pruneDeck,
    isDirty: function () { return !!(view && view.dirty); },
    addUnit: addUnit,
    openUnit: openUnit,
    _unit: function () { return lastUnit; },
    newDeck: newDeck,
    upsertDeck: upsertDeck,
    loadDecks: loadDecks,
    store: ST,
    storage: APP_STORAGE,
    core: { rules: R, deck: DK, codec: CD, store: ST },
    UNIT: UNIT, SPEC: SPEC, COUNTRY: COUNTRY, TUR: TUR, SEC: SEC, CFG: CFG
  };

  // 草稿未保存时，关闭/刷新页面先提醒
  if (typeof window.addEventListener === 'function') {
    var tallestViewport = window.innerHeight || 0;
    function syncKeyboard() {
      var height = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      tallestViewport = Math.max(tallestViewport, height || 0);
      var active = document.activeElement;
      var typing = active && /^(INPUT|TEXTAREA)$/.test(active.tagName);
      document.body.classList.toggle('keyboard-open', !!typing && tallestViewport - height > 120);
    }
    window.addEventListener('resize', syncKeyboard);
    window.addEventListener('focusin', syncKeyboard);
    window.addEventListener('focusout', function () { setTimeout(syncKeyboard, 0); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', syncKeyboard);
    window.addEventListener('keydown', function(e) { if (e.key === 'Escape' && layers.length) { e.preventDefault(); layers[layers.length - 1].close(); } });
    window.addEventListener('beforeunload', function (e) {
      if (view && view.name === 'build' && view.dirty) {
        e.preventDefault();
        e.returnValue = '卡组有未保存的修改';
        return e.returnValue;
      }
    });
  }


  render();
  // 演示数据与深链在 dev.js（仅 demo 用，小程序不需要）
})();
