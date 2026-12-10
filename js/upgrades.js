// upgrades.js — 兵种全局等级与能量（三途径：药水满级 / 三选一免费能量 / 商店买能量）
(function (global) {
  'use strict';

  var IS_NODE = (typeof module !== 'undefined' && module.exports);
  var D = IS_NODE ? require('./data.js') : global.PVZ.D;
  var E = IS_NODE ? require('./errors.js') : global.PVZ;

  var KIND = D.KIND;
  var REASON = E.REASON;
  var UPGRADABLE = [KIND.PAWN, KIND.KNIGHT, KIND.BISHOP, KIND.ROOK, KIND.QUEEN];

  function createSpeciesLevels() {
    var level = {};
    var energy = {};
    Object.keys(D.PLANTS).forEach(function (k) {
      level[k] = 1;
      energy[k] = 0;
    });
    return { level: level, energy: energy };
  }

  // 尝试消耗能量连升多级
  function tryConsumeUpgrades(s, kind) {
    var table = D.PLANTS[kind].upgradeEnergy;
    var max = D.PLANTS[kind].maxLevel;
    while (s.level[kind] < max) {
      var need = table[s.level[kind] - 1];
      if (need === undefined) break;
      if (s.energy[kind] < need) break;
      s.energy[kind] -= need;
      s.level[kind] += 1;
    }
    if (s.level[kind] >= max) s.energy[kind] = 0;
  }

  function addEnergy(s, kind, amount) {
    if (UPGRADABLE.indexOf(kind) < 0) throw E.gameError(REASON.UNKNOWN_KIND);
    if (s.level[kind] >= D.PLANTS[kind].maxLevel) {
      s.energy[kind] = 0;
      return;
    }
    s.energy[kind] += amount;
    tryConsumeUpgrades(s, kind);
  }

  function energyPrice(kind, currentLevel) {
    return D.ECONOMY.ENERGY_PRICE_BASE * (currentLevel + 1);
  }

  function buyEnergy(s, wallet, kind) {
    if (UPGRADABLE.indexOf(kind) < 0) throw E.gameError(REASON.UNKNOWN_KIND);
    if (s.level[kind] >= D.PLANTS[kind].maxLevel) {
      throw E.gameError(REASON.MAX_LEVEL_REACHED, { kind: kind });
    }
    var price = energyPrice(kind, s.level[kind]);
    if (wallet.gold < price) {
      throw E.gameError(REASON.INSUFFICIENT_GOLD, { need: price, have: wallet.gold });
    }
    wallet.gold -= price;
    addEnergy(s, kind, 1);
    return price;
  }

  function applyPotion(s, kind) {
    if (UPGRADABLE.indexOf(kind) < 0) throw E.gameError(REASON.UNKNOWN_KIND);
    s.level[kind] = D.PLANTS[kind].maxLevel;
    s.energy[kind] = 0;
  }

  var API = {
    UPGRADABLE: UPGRADABLE,
    createSpeciesLevels: createSpeciesLevels,
    addEnergy: addEnergy,
    energyPrice: energyPrice,
    buyEnergy: buyEnergy,
    applyPotion: applyPotion
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.upgrades = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
