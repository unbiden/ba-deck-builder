/* Offline illustrations for loadout slots and individual weapons. */
(function (global) {
  'use strict';

  var slotSymbols = { 1:'variant', 2:'mobility', 3:'weapon', 4:'sensor', 5:'armor', 6:'protection', 7:'squad' };

  function symbol(name) {
    return { src:'core/equipment-symbols.svg#' + name, kind:'symbol' };
  }

  function option(unit, slot, item) {
    if (item && item.p) return { src:'modicons/' + item.p + '.png', kind:'option' };
    if (item && /(?:^|\s)empty(?:\s|$)/i.test(item.n || '')) return symbol('empty');
    return symbol(slotSymbols[slot && slot.t] || 'variant');
  }

  function weapon(item) {
    return item && item.ic ? { src:'wepicons/' + item.ic + '.png', kind:'weapon' } : symbol('weapon');
  }

  var api = { option:option, weapon:weapon };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    global.BACore = global.BACore || {};
    global.BACore.modVisuals = api;
  }
})(typeof window !== 'undefined' ? window : this);
