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

  function normalizeChapter(chapter) {
    if (chapter === 0) return 0;
    return chapter === 2 ? 2 : 1;
  }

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
    var chapter = normalizeChapter(opts.chapter);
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
    if (state.chapter === 0) {
      var lesson = D.trainingLevel(state.level);
      if (!lesson) throw new Error('no training lesson ' + state.level);
      B.listPieces(state.board).forEach(function (p) {
        if (p.owner === D.OWNER.ZOMBIE) B.setCell(state.board, p.row, p.col, null);
      });
      state.gold = typeof lesson.gold === 'number' ? lesson.gold : D.initialGold(0);
      (lesson.plants || []).forEach(function (spec) {
        var cells = spec.cells || [];
        for (var i = 0; i < cells.length; i += 1) {
          if (!B.getCell(state.board, cells[i][0], cells[i][1])) {
            B.setCell(state.board, cells[i][0], cells[i][1], B.createPiece({
              kind: spec.kind,
              row: cells[i][0],
              col: cells[i][1],
              chapter: 1
            }));
            break;
          }
        }
      });
    }
    var layout = D.buildLevel(state.chapter, state.level);
    if (!layout || !layout.length) {
      // 训练第 1 关的僵尸由教程脚本在放王后生成
      if (state.chapter === 0) return;
      throw new Error('no layout for level ' + state.level);
    }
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

  // 训练第 1 关：放王后按脚本生成 4 只一级尸兵
  function spawnTrainingZombies(state) {
    if (!state || state.chapter !== 0) return [];
    var lesson = D.trainingLevel(state.level);
    var script = (lesson && lesson.script) || (state.level === 1 ? D.TRAINING.script : null);
    if (!script || !script.zombies) return [];
    var spawned = [];
    script.zombies.forEach(function (z) {
      if (B.getCell(state.board, z.row, z.col)) return;
      var piece = B.createPiece({
        kind: z.kind,
        row: z.row,
        col: z.col,
        chapter: 1
      });
      B.setCell(state.board, z.row, z.col, piece);
      spawned.push(piece);
    });
    return spawned;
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
    var chapter = normalizeChapter(state.chapter);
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

  // —— 训练场：入口快照与教程波次 ——
  // 按条目重建整局：直接选关与自然推进共用同一份「刚进关」状态（植物 / 站位 / 兵种等级 / 金币）
  function applyTrainingEntry(state, level) {
    var entry = D.trainingEntry(level);
    if (!entry) throw new Error('no training entry ' + level);
    B.resetPieceIdCounter();
    state.level = level;
    state.wave = level;
    state.phase = PHASE.PLACEMENT;
    state.board = B.createBoard();
    var species = U.createSpeciesLevels(0);
    Object.keys(entry.species || {}).forEach(function (kind) {
      if (species.level[kind] !== undefined) species.level[kind] = entry.species[kind];
    });
    state.species = species;
    state.ownedItems = createOwnedItems(0);
    state.chapterState = createChapterState(0);
    state.gold = entry.gold;
    state.preChoice = null;
    state.firstStrikeActive = false;
    state.playerActed = false;
    state.result = null;
    state.stats = { kills: 0 };
    state.log = [];
    (entry.plants || []).forEach(function (p) {
      B.setCell(state.board, p.row, p.col, B.createPiece({
        kind: p.kind,
        row: p.row,
        col: p.col,
        level: species.level[p.kind] || 1,
        chapter: 1
      }));
    });
    (entry.zombies || []).forEach(function (z) {
      B.setCell(state.board, z.row, z.col, B.createPiece({
        kind: z.kind,
        row: z.row,
        col: z.col,
        chapter: 1
      }));
    });
    return state;
  }

  // 教程中途生成的僵尸波次（占用格自动跳过）
  function spawnTrainingWave(state, list) {
    var spawned = [];
    (list || []).forEach(function (z) {
      if (B.getCell(state.board, z.row, z.col)) return;
      var piece = B.createPiece({ kind: z.kind, row: z.row, col: z.col, chapter: 1 });
      B.setCell(state.board, z.row, z.col, piece);
      spawned.push(piece);
    });
    return spawned;
  }

  // 第 5 关最后一波：僵尸半场每一格随机堆一只僵尸车或僵尸后（各 1/2）
  function spawnTrainingLastWave(state, rand) {
    rand = rand || Math.random;
    var spec = (D.TRAINING.waves && D.TRAINING.waves.l5LastWave) || { rowMin: 5, rowMax: 8 };
    var spawned = [];
    for (var row = spec.rowMin; row <= spec.rowMax; row += 1) {
      for (var col = 1; col <= D.BOARD_SIZE; col += 1) {
        if (B.getCell(state.board, row, col)) continue;
        var kind = rand() < 0.5 ? KIND.ZOMBIE_ROOK : KIND.ZOMBIE_QUEEN;
        var piece = B.createPiece({ kind: kind, row: row, col: col, chapter: 1 });
        B.setCell(state.board, row, col, piece);
        spawned.push(piece);
      }
    }
    return spawned;
  }

  // 训练场自动清场：移除除王以外的所有己方植物
  function clearTrainingPlants(state) {
    var removed = 0;
    B.listPieces(state.board).forEach(function (p) {
      if (p.owner !== D.OWNER.PLANT || p.kind === KIND.KING) return;
      B.setCell(state.board, p.row, p.col, null);
      removed += 1;
    });
    return removed;
  }

  // 第 5 关演示局面：e8 僵尸后 + e2 植物车（按当前兵种等级）
  function placeTrainingScene(state) {
    var scene = D.TRAINING.waves && D.TRAINING.waves.l5Scene;
    if (!scene) return null;
    var out = { zombie: null, plant: null };
    if (!B.getCell(state.board, scene.zombie.row, scene.zombie.col)) {
      out.zombie = B.createPiece({ kind: scene.zombie.kind, row: scene.zombie.row, col: scene.zombie.col, chapter: 1 });
      B.setCell(state.board, scene.zombie.row, scene.zombie.col, out.zombie);
    }
    if (!B.getCell(state.board, scene.plant.row, scene.plant.col)) {
      out.plant = B.createPiece({
        kind: scene.plant.kind,
        row: scene.plant.row,
        col: scene.plant.col,
        level: state.species.level[scene.plant.kind] || 1,
        chapter: 1
      });
      B.setCell(state.board, scene.plant.row, scene.plant.col, out.plant);
    }
    return out;
  }

  var API = {
    createOwnedItems: createOwnedItems,
    createChapterState: createChapterState,
    createGameState: createGameState,
    placeZombiesForLevel: placeZombiesForLevel,
    spawnTrainingZombies: spawnTrainingZombies,
    applyTrainingEntry: applyTrainingEntry,
    spawnTrainingWave: spawnTrainingWave,
    spawnTrainingLastWave: spawnTrainingLastWave,
    clearTrainingPlants: clearTrainingPlants,
    placeTrainingScene: placeTrainingScene,
    placeKing: placeKing,
    addQueenRespawn: addQueenRespawn,
    resetGameState: resetGameState
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.state = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
