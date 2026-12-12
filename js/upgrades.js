// upgrades.js — 兵种全局等级与能量（三途径：药水满级 / 三选一免费能量 / 商店买能量）
(function (global) {
  'use strict';

  var IS_NODE = (typeof module !== 'undefined' && module.exports);
  var D = IS_NODE ? require('./data.js') : global.PVZ.D;
  var E = IS_NODE ? require('./errors.js') : global.PVZ;

  var KIND = D.KIND;
  var REASON = E.REASON;
  var UPGRADABLE = [KIND.PAWN, KIND.KNIGHT, KIND.BISHOP, KIND.ROOK, KIND.QUEEN];
  var CH2_UPGRADABLE = [KIND.PAWN, KIND.KNIGHT, KIND.BISHOP, KIND.ROOK, KIND.QUEEN, KIND.KING];

  function speciesChapter(s) { return (s && s.chapter) === 2 ? 2 : 1; }

  function createSpeciesLevels(chapter) {
    var level = {};
    var energy = {};
    Object.keys(D.PLANTS).forEach(function (k) {
      level[k] = 1;
      energy[k] = 0;
    });
    return { chapter: chapter === 2 ? 2 : 1, level: level, energy: energy };
  }

  function upgradableFor(s) {
    return speciesChapter(s) === 2 ? CH2_UPGRADABLE : UPGRADABLE;
  }

  // 尝试消耗能量连升多级
  function tryConsumeUpgrades(s, kind) {
    var chapter = speciesChapter(s);
    var spec = D.plantSpec(chapter, kind);
    var table = spec.upgradeEnergy;
    var max = spec.maxLevel;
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
    if (upgradableFor(s).indexOf(kind) < 0) throw E.gameError(REASON.UNKNOWN_KIND);
    var spec = D.plantSpec(speciesChapter(s), kind);
    if (s.level[kind] >= spec.maxLevel) {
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
    if (upgradableFor(s).indexOf(kind) < 0) throw E.gameError(REASON.UNKNOWN_KIND);
    var spec = D.plantSpec(speciesChapter(s), kind);
    if (s.level[kind] >= spec.maxLevel) {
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
    if (upgradableFor(s).indexOf(kind) < 0) throw E.gameError(REASON.UNKNOWN_KIND);
    s.level[kind] = D.plantSpec(speciesChapter(s), kind).maxLevel;
    s.energy[kind] = 0;
  }

  var API = {
    UPGRADABLE: UPGRADABLE,
    CH2_UPGRADABLE: CH2_UPGRADABLE,
    createSpeciesLevels: createSpeciesLevels,
    upgradableFor: upgradableFor,
    addEnergy: addEnergy,
    energyPrice: energyPrice,
    buyEnergy: buyEnergy,
    applyPotion: applyPotion
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.upgrades = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
