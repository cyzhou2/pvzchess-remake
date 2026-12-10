// state.js — 对局状态创建与重置（棋盘 + 阶段 + 金币 + 兵种等级 + 道具 + 统计）
(function (global) {
  'use strict';

  var IS_NODE = (typeof module !== 'undefined' && module.exports);
  var D = IS_NODE ? require('./data.js') : global.PVZ.D;
  var B = IS_NODE ? require('./board.js') : global.PVZ.board;
  var U = IS_NODE ? require('./upgrades.js') : global.PVZ.upgrades;

  var KIND = D.KIND;
  var PHASE = D.PHASE;
  var MODE = D.MODE;

  function createOwnedItems() {
    return {
      GOLD_GAINER: 0,
      GOLD_GAINER_PLUS: 0,
      VAMPIRE_BOOK: 0,
      FREE_CART_X8: D.ECONOMY.INITIAL_FREE_CART_X8
    };
  }

  function createGameState(opts) {
    opts = opts || {};
    B.resetPieceIdCounter();
    var state = {
      mode: opts.mode || MODE.CLASSIC,
      chapter: opts.chapter || 1,
      level: opts.level || 1,
      wave: opts.level || 1,
      phase: PHASE.PLACEMENT,
      gold: D.INITIAL_GOLD,
      board: B.createBoard(),
      species: U.createSpeciesLevels(),
      ownedItems: createOwnedItems(),
      preChoice: null,
      firstStrikeActive: false,
      playerActed: false,
      result: null,
      stats: { kills: 0 },
      log: []
    };
    placeZombiesForLevel(state);
    return state;
  }

  // 把当前关僵尸摆上棋盘（植物保留）
  function placeZombiesForLevel(state) {
    var layout = D.LEVELS[state.level];
    if (!layout) throw new Error('no layout for level ' + state.level);
    layout.forEach(function (z) {
      B.setCell(state.board, z.row, z.col, B.createPiece({ kind: z.kind, row: z.row, col: z.col }));
    });
  }

  function placeKing(state, row, col) {
    var piece = B.createPiece({ kind: KIND.KING, row: row, col: col });
    B.setCell(state.board, row, col, piece);
    return piece;
  }

  // 重开一局（就地重置；mode/chapter 保留）
  function resetGameState(state) {
    B.resetPieceIdCounter();
    state.level = 1;
    state.wave = 1;
    state.phase = PHASE.PLACEMENT;
    state.gold = D.INITIAL_GOLD;
    state.board = B.createBoard();
    var fresh = U.createSpeciesLevels();
    Object.keys(fresh.level).forEach(function (k) {
      state.species.level[k] = fresh.level[k];
      state.species.energy[k] = fresh.energy[k];
    });
    var items = createOwnedItems();
    Object.keys(items).forEach(function (k) { state.ownedItems[k] = items[k]; });
    state.preChoice = null;
    state.firstStrikeActive = false;
    state.playerActed = false;
    state.result = null;
    state.stats.kills = 0;
    state.log = [];
    placeZombiesForLevel(state);
  }

  var API = {
    createOwnedItems: createOwnedItems,
    createGameState: createGameState,
    placeZombiesForLevel: placeZombiesForLevel,
    placeKing: placeKing,
    resetGameState: resetGameState
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.state = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
