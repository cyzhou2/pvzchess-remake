// state.js — 对局状态创建与重置（棋盘 + 阶段 + 金币 + 兵种等级 + 道具 + 统计）
(function (global) {
  'use strict';

  var IS_NODE = (typeof module !== 'undefined' && module.exports);
  var D = IS_NODE ? require('./data.js') : global.PVZ.D;
  var B = IS_NODE ? require('./board.js') : global.PVZ.board;
  var U = IS_NODE ? require('./upgrades.js') : global.PVZ.upgrades;
  var BOSS = IS_NODE ? require('./boss.js') : global.PVZ.boss;

  var KIND = D.KIND;
  var PHASE = D.PHASE;
  var MODE = D.MODE;

  function createOwnedItems(chapter) {
    if (chapter === 2) {
      return {
        GOLD_GAINER: 0,
        GOLD_GAINER_PLUS: 0,
        GREEDY_EYE: 0,
        FREE_CART_X8: D.CH2_ECONOMY.INITIAL_FREE_CART_X8
      };
    }
    return {
      GOLD_GAINER: 0,
      GOLD_GAINER_PLUS: 0,
      GREEDY_EYE: 0,
      VAMPIRE_BOOK: 0,
      FREE_CART_X8: D.ECONOMY.INITIAL_FREE_CART_X8
    };
  }

  function createChapterState(chapter) {
    if (chapter === 2) {
      return {
        shovel: null,
        trap: null,
        boss: null,
        queenDivePending: false,
        timeBombArmed: false,
        timeBombUsed: false,
        knightChain: null
      };
    }
    return {
      shovel: null,
      trap: null,
      boss: null,
      queenDivePending: false,
      timeBombArmed: false,
      timeBombUsed: false,
      knightChain: null
    };
  }

  function createGameState(opts) {
    opts = opts || {};
    B.resetPieceIdCounter();
    var chapter = opts.chapter === 2 ? 2 : 1;
    var state = {
      mode: opts.mode || MODE.CLASSIC,
      chapter: chapter,
      level: opts.level || 1,
      wave: opts.level || 1,
      phase: PHASE.PLACEMENT,
      gold: D.initialGold(chapter),
      board: B.createBoard(),
      species: U.createSpeciesLevels(chapter),
      ownedItems: createOwnedItems(chapter),
      chapterState: createChapterState(chapter),
      preChoice: null,
      firstStrikeActive: false,
      playerActed: false,
      result: null,
      stats: { kills: 0 },
      log: []
    };
    BOSS.initForLevel(state);
    placeZombiesForLevel(state);
    return state;
  }

  // 把当前关僵尸摆上棋盘（植物保留）
  function placeZombiesForLevel(state) {
    var layout = D.buildLevel(state.chapter, state.level);
    if (!layout || !layout.length) throw new Error('no layout for level ' + state.level);
    layout.forEach(function (z) {
      B.setCell(state.board, z.row, z.col, B.createPiece({
        kind: z.kind,
        row: z.row,
        col: z.col,
        chapter: state.chapter,
        canDive: !!z.canDive
      }));
    });
    if (state.chapter === 2) BOSS.handleSpawnTrap(state);
  }

  function placeKing(state, row, col) {
    var piece = B.createPiece({
      kind: KIND.KING,
      row: row,
      col: col,
      chapter: state.chapter === 2 ? 2 : 1
    });
    B.setCell(state.board, row, col, piece);
    return piece;
  }

  // 第 10 天水手长潜水后，次日满血回归
  function addQueenRespawn(state, rand) {
    if (!state.chapterState || !state.chapterState.queenDivePending) return null;
    var cells = [];
    for (var row = 6; row <= 8; row += 1) {
      for (var col = 1; col <= D.BOARD_SIZE; col += 1) {
        if (B.getCell(state.board, row, col) === null) cells.push({ row: row, col: col });
      }
    }
    if (!cells.length) return null;
    rand = rand || Math.random;
    var pick = cells[Math.floor(rand() * cells.length)];
    var queen = B.createPiece({
      kind: KIND.ZOMBIE_QM,
      row: pick.row,
      col: pick.col,
      chapter: 2,
      canDive: true
    });
    B.setCell(state.board, pick.row, pick.col, queen);
    state.chapterState.queenDivePending = false;
    if (BOSS.handleSpawnTrap(state)) return null;
    return queen;
  }

  // 重开一局（就地重置；mode/chapter 保留）
  function resetGameState(state) {
    B.resetPieceIdCounter();
    var chapter = state.chapter === 2 ? 2 : 1;
    state.level = 1;
    state.wave = 1;
    state.phase = PHASE.PLACEMENT;
    state.gold = D.initialGold(chapter);
    state.board = B.createBoard();
    var fresh = U.createSpeciesLevels(chapter);
    state.species = fresh;
    state.ownedItems = createOwnedItems(chapter);
    state.chapterState = createChapterState(chapter);
    state.preChoice = null;
    state.firstStrikeActive = false;
    state.playerActed = false;
    state.result = null;
    state.stats.kills = 0;
    state.log = [];
    BOSS.initForLevel(state);
    placeZombiesForLevel(state);
  }

  var API = {
    createOwnedItems: createOwnedItems,
    createChapterState: createChapterState,
    createGameState: createGameState,
    placeZombiesForLevel: placeZombiesForLevel,
    placeKing: placeKing,
    addQueenRespawn: addQueenRespawn,
    resetGameState: resetGameState
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.state = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
