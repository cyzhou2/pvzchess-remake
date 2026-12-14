// storage.js — 按章节划分的存档槽（每章固定 3 个）+ 元进度
(function (global) {
  'use strict';

  var IS_NODE = (typeof module !== 'undefined' && module.exports);
  var D = IS_NODE ? require('./data.js') : global.PVZ.D;
  var B = IS_NODE ? require('./board.js') : global.PVZ.board;
  var ST = IS_NODE ? require('./state.js') : global.PVZ.state;

  var PREFIX = 'pvzchess-remake:';
  var SAVE_VERSION = 7;
  var SLOTS_PER_CHAPTER = 3;

  function chapterSlotKey(chapter, slot) { return PREFIX + 'ch' + chapter + ':slot:' + slot; }
  var META_KEY = PREFIX + 'meta';

  function getStore() {
    if (typeof window === 'undefined') return null;
    try { return window.localStorage; } catch (e) { return null; }
  }

  // —— 元进度 ——
  function defaultMeta() {
    return {
      bestDay: 1,
      chaptersCleared: {},
      bestScore: 0,
      tutorialDone: false,
      trainingDone: false,
      muted: false
    };
  }

  function loadMeta(store) {
    store = store || getStore();
    var meta = defaultMeta();
    if (!store) return meta;
    try {
      var raw = store.getItem(META_KEY);
      if (!raw) return meta;
      var data = JSON.parse(raw);
      if (typeof data.bestDay === 'number') meta.bestDay = data.bestDay;
      if (data.chaptersCleared && typeof data.chaptersCleared === 'object') meta.chaptersCleared = data.chaptersCleared;
      if (typeof data.bestScore === 'number') meta.bestScore = data.bestScore;
      if (data.tutorialDone) meta.tutorialDone = true;
      if (data.trainingDone) meta.trainingDone = true;
      if (data.muted) meta.muted = true;
      return meta;
    } catch (e) {
      return meta;
    }
  }

  function saveMeta(meta, store) {
    store = store || getStore();
    if (!store) return;
    try { store.setItem(META_KEY, JSON.stringify(meta)); } catch (e) { /* 存储满时静默 */ }
  }

  function isChapterUnlocked(meta, chapterId) {
    if (chapterId <= 2) return true;
    return !!(meta.chaptersCleared && meta.chaptersCleared[chapterId - 1]);
  }

  // —— 存档数据 ——
  function toSaveData(state, opts) {
    opts = opts || {};
    var pieces = B.listPieces(state.board).map(B.snapshotPiece);
    var data = {
      version: SAVE_VERSION,
      ts: new Date().toISOString(),
      mode: state.mode,
      chapter: state.chapter === 0 ? 0 : (state.chapter === 2 ? 2 : 1),
      level: state.level,
      gold: state.gold,
      speciesLevel: Object.assign({}, state.species.level),
      speciesEnergy: Object.assign({}, state.species.energy),
      ownedItems: Object.assign({}, state.ownedItems),
      chapterState: JSON.parse(JSON.stringify(state.chapterState || {})),
      stats: { kills: state.stats.kills },
      pieces: pieces,
      wave: state.wave,
      phase: state.phase,
      preChoice: state.preChoice,
      firstStrikeActive: state.firstStrikeActive,
      playerActed: state.playerActed,
      result: state.result,
      debugUsed: !!opts.debugUsed
    };
    if (opts.levelStarts) data.levelStarts = JSON.parse(JSON.stringify(opts.levelStarts));
    return data;
  }

  // —— 每一关开头快照（存于槽位存档的 levelStarts 字段） ——
  function recordLevelStart(levelStarts, state) {
    levelStarts[state.level] = toSaveData(state);
    return levelStarts;
  }

  function levelStartLevels(levelStarts) {
    if (!levelStarts) return [];
    return Object.keys(levelStarts)
      .map(function (k) { return parseInt(k, 10); })
      .filter(function (n) { return Number.isInteger(n) && n >= 1; })
      .sort(function (a, b) { return a - b; });
  }

  // 回溯到第 level 天开头；同时删除该天之后的回溯点 —— 回溯不可撤销
  function rewindSaveData(data, level) {
    if (!data || !data.levelStarts) return null;
    var snap = data.levelStarts[level];
    if (!snap) return null;
    var out = JSON.parse(JSON.stringify(snap));
    var kept = {};
    levelStartLevels(data.levelStarts).forEach(function (lv) {
      if (lv <= level) kept[lv] = data.levelStarts[lv];
    });
    out.levelStarts = kept;
    out.ts = new Date().toISOString();
    return out;
  }

  function parse(raw) {
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }

  function writeChapterSlot(chapter, slot, data, store) {
    store = store || getStore();
    if (!store) return false;
    if (!Number.isInteger(chapter) || chapter < 0) return false;
    if (!Number.isInteger(slot) || slot < 1 || slot > SLOTS_PER_CHAPTER) return false;
    try {
      store.setItem(chapterSlotKey(chapter, slot), JSON.stringify(data));
      return true;
    } catch (e) { return false; }
  }

  function saveGameToSlot(chapter, slot, state, opts, store) {
    return writeChapterSlot(chapter, slot, toSaveData(state, opts), store);
  }

  function loadChapterSlot(chapter, slot, store) {
    store = store || getStore();
    if (!store) return null;
    return parse(store.getItem(chapterSlotKey(chapter, slot)));
  }

  function deleteChapterSlot(chapter, slot, store) {
    store = store || getStore();
    if (!store) return;
    store.removeItem(chapterSlotKey(chapter, slot));
  }

  function listChapterSlots(chapter, store) {
    store = store || getStore();
    var out = [];
    for (var slot = 1; slot <= SLOTS_PER_CHAPTER; slot += 1) {
      var data = store ? parse(store.getItem(chapterSlotKey(chapter, slot))) : null;
      out.push(data ? {
        slot: slot,
        empty: false,
        level: data.level,
        gold: data.gold,
        ts: data.ts,
        result: data.result || null,
        debugUsed: !!data.debugUsed,
        rewindLevels: levelStartLevels(data.levelStarts)
      } : { slot: slot, empty: true });
    }
    return out;
  }

  function countChapterSaves(chapter, store) {
    return listChapterSlots(chapter, store).filter(function (s) { return !s.empty; }).length;
  }

  // 把存档写回 state（就地 mutate）
  function applySaveData(state, data) {
    var chapter = data.chapter === 0 ? 0 : (data.chapter === 2 ? 2 : 1);
    var meta = {
      mode: data.mode || 'CLASSIC',
      chapter: chapter,
      level: Math.max(1, Math.min(D.totalLevels(chapter), data.level || 1)),
      gold: typeof data.gold === 'number' ? data.gold : D.initialGold(chapter)
    };
    state.mode = meta.mode;
    state.chapter = meta.chapter;
    state.level = meta.level;
    state.wave = data.wave || meta.level;
    state.gold = meta.gold;
    var fresh = ST.createOwnedItems(chapter);
    state.ownedItems = fresh;
    Object.keys(fresh).forEach(function (k) {
      var src = data.ownedItems || {};
      state.ownedItems[k] = typeof src[k] === 'number' ? src[k] : fresh[k];
    });
    var levels = {};
    var energies = {};
    Object.keys(D.PLANTS).forEach(function (k) {
      var lv = data.speciesLevel && data.speciesLevel[k];
      var en = data.speciesEnergy && data.speciesEnergy[k];
      var max = D.plantMaxLevel(chapter, k);
      levels[k] = Math.max(1, Math.min(max, (typeof lv === 'number' && lv >= 1) ? lv : 1));
      energies[k] = (typeof en === 'number' && en >= 0) ? en : 0;
    });
    state.species = { chapter: chapter === 2 ? 2 : 1, level: levels, energy: energies };

    var cs = ST.createChapterState(chapter);
    var srcCs = data.chapterState || {};
    if (srcCs.shovel && typeof srcCs.shovel === 'object') {
      cs.shovel = {
        type: srcCs.shovel.type,
        usesLeft: typeof srcCs.shovel.usesLeft === 'number' ? srcCs.shovel.usesLeft : -1,
        goldKills: typeof srcCs.shovel.goldKills === 'number' ? srcCs.shovel.goldKills : 0
      };
    }
    if (srcCs.trap && typeof srcCs.trap.row === 'number' && typeof srcCs.trap.col === 'number') {
      cs.trap = { row: srcCs.trap.row, col: srcCs.trap.col };
    }
    if (srcCs.boss && typeof srcCs.boss === 'object') {
      cs.boss = {
        wavesSummoned: typeof srcCs.boss.wavesSummoned === 'number' ? srcCs.boss.wavesSummoned : 0,
        transformed: !!srcCs.boss.transformed
      };
    }
    cs.queenDivePending = !!srcCs.queenDivePending;
    cs.timeBombArmed = !!srcCs.timeBombArmed;
    cs.timeBombUsed = !!srcCs.timeBombUsed;
    if (srcCs.knightChain &&
        typeof srcCs.knightChain.row === 'number' &&
        typeof srcCs.knightChain.col === 'number') {
      cs.knightChain = {
        row: srcCs.knightChain.row,
        col: srcCs.knightChain.col,
        attackOverride: typeof srcCs.knightChain.attackOverride === 'number'
          ? srcCs.knightChain.attackOverride : 0
      };
    }
    if (chapter === 2 && meta.level === 20 && !cs.boss) {
      cs.boss = { wavesSummoned: 0, transformed: false };
    }
    state.chapterState = cs;

    state.stats.kills = (data.stats && typeof data.stats.kills === 'number') ? data.stats.kills : 0;
    state.board = B.createBoard();
    B.resetPieceIdCounter();
    var valid = {};
    Object.keys(D.KIND).forEach(function (k) { valid[D.KIND[k]] = true; });
    (data.pieces || []).forEach(function (sp) {
      if (!sp || !valid[sp.kind]) return;
      if (typeof sp.row !== 'number' || typeof sp.col !== 'number') return;
      if (!B.isInBounds(sp.row, sp.col)) return;
      var p = B.createPiece({
        kind: sp.kind,
        row: sp.row,
        col: sp.col,
        chapter: sp.chapter || chapter,
        armored: !!sp.armored,
        canDive: !!sp.canDive
      });
      if (typeof sp.hp === 'number') p.hp = sp.hp;
      if (typeof sp.maxHp === 'number') p.maxHp = sp.maxHp;
      B.setCell(state.board, sp.row, sp.col, p);
    });
    state.phase = data.phase || D.PHASE.PLACEMENT;
    state.preChoice = data.preChoice || null;
    state.firstStrikeActive = !!data.firstStrikeActive;
    state.playerActed = !!data.playerActed;
    state.result = data.result || null;
    state.log = [];
    return data;
  }

  function clearAllProgress(store) {
    store = store || getStore();
    if (!store) return;
    try {
      var stale = [];
      for (var i = 0; i < store.length; i += 1) {
        var k = store.key(i);
        if (k && k.indexOf(PREFIX) === 0) stale.push(k);
      }
      stale.forEach(function (key) { store.removeItem(key); });
    } catch (e) { /* ignore */ }
  }

  var API = {
    PREFIX: PREFIX,
    SLOTS_PER_CHAPTER: SLOTS_PER_CHAPTER,
    getStore: getStore,
    defaultMeta: defaultMeta,
    loadMeta: loadMeta,
    saveMeta: saveMeta,
    isChapterUnlocked: isChapterUnlocked,
    toSaveData: toSaveData,
    recordLevelStart: recordLevelStart,
    levelStartLevels: levelStartLevels,
    rewindSaveData: rewindSaveData,
    writeChapterSlot: writeChapterSlot,
    saveGameToSlot: saveGameToSlot,
    loadChapterSlot: loadChapterSlot,
    deleteChapterSlot: deleteChapterSlot,
    listChapterSlots: listChapterSlots,
    countChapterSaves: countChapterSaves,
    applySaveData: applySaveData,
    clearAllProgress: clearAllProgress
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.storage = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
