// shop.js — 商店经济：买植物 / 半价卖出 / 布局调整 / 6 种道具 / 波次收入 / 吸血书
(function (global) {
  'use strict';

  var IS_NODE = (typeof module !== 'undefined' && module.exports);
  var D = IS_NODE ? require('./data.js') : global.PVZ.D;
  var B = IS_NODE ? require('./board.js') : global.PVZ.board;
  var E = IS_NODE ? require('./errors.js') : global.PVZ;
  var U = IS_NODE ? require('./upgrades.js') : global.PVZ.upgrades;
  var BOSS = IS_NODE ? require('./boss.js') : global.PVZ.boss;
  var C = IS_NODE ? require('./combat.js') : global.PVZ.combat;

  var KIND = D.KIND;
  var OWNER = D.OWNER;
  var PHASE = D.PHASE;
  var MODE = D.MODE;
  var REASON = E.REASON;
  var PLANT_KINDS = [KIND.PAWN, KIND.KNIGHT, KIND.BISHOP, KIND.ROOK, KIND.QUEEN];

  function chapterOf(state) { return state.chapter === 2 ? 2 : 1; }
  function itemCfg(state, itemId) { return D.itemSpec(chapterOf(state), itemId); }
  function economyOf(state) { return D.economyForChapter(chapterOf(state)); }

  function countKind(board, kind) {
    var n = 0;
    B.listPieces(board).forEach(function (p) { if (p.kind === kind) n += 1; });
    return n;
  }

  // 兵只能落第 2 行；其余限白方 1-4 行
  function canPlantAtRow(kind, row) {
    if (kind === KIND.PAWN) return row === D.PAWN_PLANT_ROW;
    return row >= D.PLANT_ROW_MIN && row <= D.PLANT_ROW_MAX;
  }

  function trapAt(state, row, col) {
    var trap = state.chapterState && state.chapterState.trap;
    return !!trap && trap.row === row && trap.col === col;
  }

  function buyAndPlacePlant(state, kind, row, col) {
    if (PLANT_KINDS.indexOf(kind) < 0) throw E.gameError(REASON.NOT_PLANT_KIND);
    if (!B.isInBounds(row, col)) throw E.gameError(REASON.OUT_OF_BOUNDS);
    if (!canPlantAtRow(kind, row)) {
      if (kind === KIND.PAWN) throw E.gameError(REASON.PAWN_ROW_ONLY, { row: D.PAWN_PLANT_ROW });
      throw E.gameError(REASON.OUT_OF_PLANT_BOUNDS);
    }
    if (B.getCell(state.board, row, col) !== null) throw E.gameError(REASON.CELL_OCCUPIED);
    if (trapAt(state, row, col)) throw E.gameError(REASON.TRAP_CELL_BLOCKED);
    var spec = D.plantSpec(chapterOf(state), kind);
    if (countKind(state.board, kind) >= spec.maxCount) {
      throw E.gameError(REASON.KIND_MAX_COUNT_REACHED, { kind: kind });
    }
    var price = spec.cost;
    if (state.gold < price) {
      throw E.gameError(REASON.INSUFFICIENT_GOLD, { need: price, have: state.gold });
    }
    state.gold -= price;
    var piece = B.createPiece({
      kind: kind,
      row: row,
      col: col,
      level: state.species.level[kind],
      chapter: chapterOf(state)
    });
    B.setCell(state.board, row, col, piece);
    return piece;
  }

  // 半价卖出（残血可，王不可）；钢铁之臂不退还装备费
  function sellPlant(state, row, col) {
    var piece = B.getCell(state.board, row, col);
    if (!piece) throw E.gameError(REASON.RECYCLE_EMPTY_CELL);
    if (piece.owner !== OWNER.PLANT) throw E.gameError(REASON.RECYCLE_NOT_OWN);
    if (piece.kind === KIND.KING) throw E.gameError(REASON.KING_CANNOT_BE_RECYCLED);
    var economy = economyOf(state);
    var refund = Math.floor(D.plantSpec(chapterOf(state), piece.kind).cost * economy.SELL_REFUND_RATIO);
    state.gold += refund;
    B.setCell(state.board, row, col, null);
    return refund;
  }

  // 布局调整：不花金币；兵仍限第 2 行
  function relocatePlant(state, from, to) {
    if (state.phase !== PHASE.PLACEMENT) throw E.gameError(REASON.NOT_PLACEMENT_PHASE);
    var piece = B.getCell(state.board, from.row, from.col);
    if (!piece || piece.owner !== OWNER.PLANT) throw E.gameError(REASON.NOT_PLANT_KIND);
    if (!B.isInBounds(to.row, to.col)) throw E.gameError(REASON.OUT_OF_BOUNDS);
    if (!canPlantAtRow(piece.kind, to.row)) {
      if (piece.kind === KIND.PAWN) throw E.gameError(REASON.PAWN_ROW_ONLY, { row: D.PAWN_PLANT_ROW });
      throw E.gameError(REASON.OUT_OF_PLANT_BOUNDS);
    }
    if (B.getCell(state.board, to.row, to.col) !== null) throw E.gameError(REASON.CELL_OCCUPIED);
    if (trapAt(state, to.row, to.col)) throw E.gameError(REASON.TRAP_CELL_BLOCKED);
    B.setCell(state.board, from.row, from.col, null);
    piece.row = to.row;
    piece.col = to.col;
    B.setCell(state.board, to.row, to.col, piece);
    return piece;
  }

  function goldGainerCount(state) {
    return state.ownedItems.GOLD_GAINER + state.ownedItems.GOLD_GAINER_PLUS;
  }

  function cartX8Price(state) {
    return state.ownedItems.FREE_CART_X8 > 0 ? 0 : itemCfg(state, 'CART_X8').cost;
  }

  function vampireBookPrice(state) {
    return D.ITEMS.VAMPIRE_BOOK.cost * Math.pow(D.ECONOMY.VAMPIRE_PRICE_GROWTH_BASE, state.ownedItems.VAMPIRE_BOOK);
  }

  function activeShovel(state) {
    return state.chapterState ? state.chapterState.shovel : null;
  }

  function steelArmCount(state) {
    return B.listPieces(state.board).filter(function (p) {
      return p.owner === OWNER.PLANT && p.armored;
    }).length;
  }

  function countCaptains(board) {
    return B.listPieces(board).filter(function (p) { return p.kind === KIND.ZOMBIE_CAPTAIN; }).length;
  }

  function resolvePurchaseChapter1(state, itemId, arg) {
    var cfg = D.ITEMS[itemId];
    if (!cfg) throw new Error('unknown item: ' + itemId);
    if (itemId === 'SUPER_POTION') {
      if (!arg) throw E.gameError(REASON.INVALID_ACTION);
      if (state.species.level[arg] >= D.PLANTS[arg].maxLevel) {
        throw E.gameError(REASON.MAX_LEVEL_REACHED, { kind: arg });
      }
    }
    if (itemId === 'GOLD_GAINER' || itemId === 'GOLD_GAINER_PLUS') {
      if (goldGainerCount(state) >= D.ECONOMY.GOLD_GAINER_TOTAL_MAX) {
        throw E.gameError(REASON.GOLD_GAINER_ALREADY_OWNED);
      }
    }
    if (itemId === 'CART' && (!arg || typeof arg.col !== 'number')) {
      throw E.gameError(REASON.INVALID_ACTION);
    }
    if (itemId === 'CART_X8') return cartX8Price(state);
    if (itemId === 'VAMPIRE_BOOK') {
      if (state.mode !== MODE.ENDLESS) throw E.gameError(REASON.VAMPIRE_BOOK_ENDLESS_ONLY);
      if (state.ownedItems.VAMPIRE_BOOK >= D.ECONOMY.VAMPIRE_BOOK_MAX_LEVEL) {
        throw E.gameError(REASON.VAMPIRE_BOOK_AT_MAX);
      }
      return vampireBookPrice(state);
    }
    return cfg.cost;
  }

  function resolvePurchaseChapter2(state, itemId, arg) {
    var cfg = itemCfg(state, itemId);
    if (!cfg) throw new Error('unknown item: ' + itemId);
    if (itemId === 'SUPER_POTION') {
      if (!arg || !D.CH2_PLANTS[arg]) throw E.gameError(REASON.INVALID_ACTION);
      if (state.species.level[arg] >= D.plantMaxLevel(2, arg)) {
        throw E.gameError(REASON.MAX_LEVEL_REACHED, { kind: arg });
      }
    }
    if (itemId === 'GOLD_GAINER' || itemId === 'GOLD_GAINER_PLUS') {
      if (goldGainerCount(state) >= D.CH2_ECONOMY.GOLD_GAINER_TOTAL_MAX) {
        throw E.gameError(REASON.GOLD_GAINER_ALREADY_OWNED);
      }
    }
    if (itemId === 'SHOVEL_WOOD' || itemId === 'SHOVEL_IRON' || itemId === 'SHOVEL_GOLD') {
      if (activeShovel(state)) throw E.gameError(REASON.SHOVEL_ALREADY_OWNED);
    }
    if (itemId === 'TRAP') {
      if (state.chapterState && state.chapterState.trap) throw E.gameError(REASON.TRAP_ALREADY_ACTIVE);
      validateTrapTarget(state, arg);
    }
    if (itemId === 'STEEL_ARM') {
      if (steelArmCount(state) >= D.CH2_ECONOMY.STEEL_ARM_MAX) throw E.gameError(REASON.STEEL_ARM_LIMIT);
      validateSteelArmTarget(state, arg);
    }
    if (itemId === 'CART') {
      if (state.level === 20) throw E.gameError(REASON.CART_DISABLED_BOSS);
      if (!arg || typeof arg.col !== 'number') throw E.gameError(REASON.INVALID_ACTION);
    }
    if (itemId === 'CART_X8') return cartX8Price(state);
    return cfg.cost;
  }

  // 前置校验 + 实付价（无副作用）
  function resolvePurchase(state, itemId, arg) {
    if (itemId === 'QUEEN_BARRAGE') throw E.gameError(REASON.INVALID_ACTION);
    if (itemId === 'GREEDY_EYE' && state.ownedItems.GREEDY_EYE) {
      throw E.gameError(REASON.GREEDY_EYE_ALREADY_OWNED);
    }
    if (itemId === 'TIME_BOMB') {
      if (state.chapterState && state.chapterState.timeBombArmed) {
        throw E.gameError(REASON.TIME_BOMB_ALREADY_ARMED);
      }
      if (state.chapterState && state.chapterState.timeBombUsed) {
        throw E.gameError(REASON.TIME_BOMB_ALREADY_USED);
      }
      if (state.phase !== PHASE.PLACEMENT && state.phase !== PHASE.PLAYER_TURN) {
        throw E.gameError(REASON.INVALID_ACTION);
      }
    }
    return chapterOf(state) === 2
      ? resolvePurchaseChapter2(state, itemId, arg)
      : resolvePurchaseChapter1(state, itemId, arg);
  }

  function validateSteelArmTarget(state, arg) {
    if (!arg || typeof arg.row !== 'number' || typeof arg.col !== 'number') {
      throw E.gameError(REASON.STEEL_ARM_INVALID_TARGET);
    }
    var piece = B.getCell(state.board, arg.row, arg.col);
    if (!piece || piece.owner !== OWNER.PLANT || piece.kind === KIND.KING || piece.kind === KIND.QUEEN) {
      throw E.gameError(REASON.STEEL_ARM_INVALID_TARGET);
    }
    if (piece.armored) throw E.gameError(REASON.STEEL_ARM_INVALID_TARGET);
  }

  function validateTrapTarget(state, arg) {
    if (!arg || typeof arg.row !== 'number' || typeof arg.col !== 'number') {
      throw E.gameError(REASON.TRAP_CELL_INVALID);
    }
    if (!B.isInBounds(arg.row, arg.col)) throw E.gameError(REASON.TRAP_CELL_INVALID);
    if (B.getCell(state.board, arg.row, arg.col) !== null) throw E.gameError(REASON.TRAP_CELL_INVALID);
  }

  function availableTrapCells(state) {
    var out = [];
    for (var row = 1; row <= D.BOARD_SIZE; row += 1) {
      for (var col = 1; col <= D.BOARD_SIZE; col += 1) {
        if (B.getCell(state.board, row, col) === null) out.push({ row: row, col: col });
      }
    }
    return out;
  }

  function placeTrap(state, arg) {
    validateTrapTarget(state, arg);
    state.chapterState.trap = { row: arg.row, col: arg.col };
    return state.chapterState.trap;
  }

  function equipSteelArm(state, arg) {
    validateSteelArmTarget(state, arg);
    if (steelArmCount(state) >= D.CH2_ECONOMY.STEEL_ARM_MAX) throw E.gameError(REASON.STEEL_ARM_LIMIT);
    var piece = B.getCell(state.board, arg.row, arg.col);
    piece.armored = true;
    return piece;
  }

  function useCartX8(state) {
    if (chapterOf(state) === 2 && state.level === 20 && BOSS.findBoss(state.board)) {
      var cleared = 0;
      B.listPieces(state.board).forEach(function (p) {
        if (p.owner === OWNER.ZOMBIE && p.kind !== KIND.ZOMBIE_CAPTAIN) {
          B.setCell(state.board, p.row, p.col, null);
          state.stats.kills += 1;
          cleared += 1;
        }
      });
      var boss = BOSS.findBoss(state.board);
      boss.hp = 0;
      var transform = BOSS.transformBoss(state);
      return { clearedZombies: cleared, bossTransform: transform };
    }
    return { clearedZombies: clearAllZombies(state), bossTransform: null };
  }

  function buyItemChapter1(state, itemId, arg, price, result) {
    switch (itemId) {
      case 'SUPER_POTION':
        U.applyPotion(state.species, arg);
        break;
      case 'GOLD_GAINER':
        state.ownedItems.GOLD_GAINER += 1;
        break;
      case 'GOLD_GAINER_PLUS':
        state.ownedItems.GOLD_GAINER_PLUS += 1;
        break;
      case 'GREEDY_EYE':
        state.ownedItems.GREEDY_EYE = 1;
        break;
      case 'TIME_BOMB':
        state.chapterState.timeBombArmed = true;
        state.chapterState.timeBombUsed = true;
        result.timeBombArmed = true;
        result.timeBombUsed = true;
        break;
      case 'CART':
        result.clearedZombies = clearColumn(state, arg.col);
        break;
      case 'CART_X8':
        if (state.ownedItems.FREE_CART_X8 > 0) state.ownedItems.FREE_CART_X8 -= 1;
        result.clearedZombies = clearAllZombies(state);
        break;
      case 'VAMPIRE_BOOK':
        state.ownedItems.VAMPIRE_BOOK += 1;
        break;
      default:
        throw new Error('unhandled item: ' + itemId);
    }
    return result;
  }

  function buyItemChapter2(state, itemId, arg, price, result) {
    switch (itemId) {
      case 'SUPER_POTION':
        U.applyPotion(state.species, arg);
        break;
      case 'GOLD_GAINER':
        state.ownedItems.GOLD_GAINER += 1;
        break;
      case 'GOLD_GAINER_PLUS':
        state.ownedItems.GOLD_GAINER_PLUS += 1;
        break;
      case 'GREEDY_EYE':
        state.ownedItems.GREEDY_EYE = 1;
        break;
      case 'TIME_BOMB':
        state.chapterState.timeBombArmed = true;
        state.chapterState.timeBombUsed = true;
        result.timeBombArmed = true;
        result.timeBombUsed = true;
        break;
      case 'SHOVEL_WOOD':
      case 'SHOVEL_IRON':
      case 'SHOVEL_GOLD': {
        var spec = itemCfg(state, itemId);
        state.chapterState.shovel = {
          type: itemId,
          usesLeft: spec.uses === Infinity ? -1 : spec.uses,
          goldKills: spec.goldKills || 0
        };
        break;
      }
      case 'TRAP':
        result.trap = placeTrap(state, arg);
        break;
      case 'STEEL_ARM':
        result.steelArmAt = { row: arg.row, col: arg.col };
        equipSteelArm(state, arg);
        break;
      case 'CART':
        result.clearedZombies = clearColumn(state, arg.col);
        break;
      case 'CART_X8': {
        if (state.ownedItems.FREE_CART_X8 > 0) state.ownedItems.FREE_CART_X8 -= 1;
        var cart = useCartX8(state);
        result.clearedZombies = cart.clearedZombies;
        result.bossTransform = cart.bossTransform;
        break;
      }
      default:
        throw new Error('unhandled item: ' + itemId);
    }
    return result;
  }

  // 购买道具；返回 { itemId, price, clearedZombies, refund? }
  function buyItem(state, itemId, arg) {
    var price = resolvePurchase(state, itemId, arg);
    if (state.gold < price) {
      throw E.gameError(REASON.INSUFFICIENT_GOLD, { need: price, have: state.gold });
    }
    state.gold -= price;
    var result = { itemId: itemId, price: price, clearedZombies: 0 };
    return chapterOf(state) === 2
      ? buyItemChapter2(state, itemId, arg, price, result)
      : buyItemChapter1(state, itemId, arg, price, result);
  }

  function useShovelOnPlant(state, row, col) {
    var shovel = activeShovel(state);
    if (!shovel) throw E.gameError(REASON.NO_SHOVEL);
    var piece = B.getCell(state.board, row, col);
    if (!piece || piece.owner !== OWNER.PLANT) throw E.gameError(REASON.NOT_PLANT_KIND);
    if (piece.kind === KIND.KING) throw E.gameError(REASON.KING_CANNOT_BE_RECYCLED);
    var refund = sellPlant(state, row, col);
    if (shovel.usesLeft > 0) {
      shovel.usesLeft -= 1;
      if (shovel.usesLeft <= 0 && shovel.type !== 'SHOVEL_GOLD') state.chapterState.shovel = null;
    }
    return { refund: refund, shovel: state.chapterState.shovel, piece: piece };
  }

  function goldKillZombie(state, row, col) {
    var shovel = activeShovel(state);
    if (!shovel || shovel.type !== 'SHOVEL_GOLD' || shovel.goldKills <= 0) {
      throw E.gameError(REASON.GOLD_KILL_UNAVAILABLE);
    }
    var piece = B.getCell(state.board, row, col);
    if (!piece || piece.owner !== OWNER.ZOMBIE) throw E.gameError(REASON.NO_TARGET);
    if (piece.kind === KIND.ZOMBIE_QM || piece.kind === KIND.ZOMBIE_CAPTAIN) {
      throw E.gameError(REASON.GOLD_KILL_FORBIDDEN);
    }
    B.setCell(state.board, row, col, null);
    state.stats.kills += 1;
    shovel.goldKills -= 1;
    var greedyReward = C.grantGreedyReward(state, piece.kind, { row: row, col: col });
    return { piece: piece, goldKills: shovel.goldKills, greedyReward: greedyReward };
  }

  function clearColumn(state, col) {
    var n = 0;
    B.listPieces(state.board).forEach(function (p) {
      if (p.col === col && p.owner === OWNER.ZOMBIE) {
        B.setCell(state.board, p.row, p.col, null);
        vampireGain(state, p.kind);
        state.stats.kills += 1;
        n += 1;
      }
    });
    return n;
  }

  function clearAllZombies(state) {
    var n = 0;
    B.listPieces(state.board).forEach(function (p) {
      if (p.owner === OWNER.ZOMBIE) {
        B.setCell(state.board, p.row, p.col, null);
        vampireGain(state, p.kind);
        state.stats.kills += 1;
        n += 1;
      }
    });
    return n;
  }

  // 每波结束金币人产出
  function collectWaveIncome(state) {
    var eco = economyOf(state);
    var gain =
      state.ownedItems.GOLD_GAINER * eco.GOLD_GAINER_INCOME +
      state.ownedItems.GOLD_GAINER_PLUS * eco.GOLD_GAINER_PLUS_INCOME;
    state.gold += gain;
    return gain;
  }

  // 吸血书：击杀按对应植物购入价 × 转化率给金币（仅无尽）
  function vampireGain(state, zombieKind) {
    if (state.mode !== MODE.ENDLESS) return 0;
    var level = state.ownedItems.VAMPIRE_BOOK;
    if (level === 0) return 0;
    var rate = level * D.ECONOMY.VAMPIRE_RATE_PER_LEVEL;
    var eq = plantEquivalentCost(zombieKind);
    var gain = Math.floor(eq * rate);
    state.gold += gain;
    return gain;
  }

  function plantEquivalentCost(zombieKind) {
    switch (zombieKind) {
      case KIND.ZOMBIE_PAWN:
      case KIND.ZOMBIE_PAWN2: return D.PLANTS[KIND.PAWN].cost;
      case KIND.ZOMBIE_KNIGHT: return D.PLANTS[KIND.KNIGHT].cost;
      case KIND.ZOMBIE_BISHOP: return D.PLANTS[KIND.BISHOP].cost;
      case KIND.ZOMBIE_ROOK: return D.PLANTS[KIND.ROOK].cost;
      case KIND.ZOMBIE_QUEEN: return D.PLANTS[KIND.QUEEN].cost;
      default: return 0;
    }
  }

  var API = {
    PLANT_KINDS: PLANT_KINDS,
    canPlantAtRow: canPlantAtRow,
    buyAndPlacePlant: buyAndPlacePlant,
    sellPlant: sellPlant,
    relocatePlant: relocatePlant,
    goldGainerCount: goldGainerCount,
    cartX8Price: cartX8Price,
    vampireBookPrice: vampireBookPrice,
    activeShovel: activeShovel,
    steelArmCount: steelArmCount,
    trapAt: trapAt,
    availableTrapCells: availableTrapCells,
    resolvePurchase: resolvePurchase,
    buyItem: buyItem,
    useShovelOnPlant: useShovelOnPlant,
    goldKillZombie: goldKillZombie,
    collectWaveIncome: collectWaveIncome,
    vampireGain: vampireGain
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.shop = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
