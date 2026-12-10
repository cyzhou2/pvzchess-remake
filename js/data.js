// data.js — 全部游戏数值与文案配置（玩法权威见 docs/01_game_design.md）
// 血量/攻击以整数 ×10 存储（马 3.5 → 35），避免浮点累计误差。
(function (global) {
  'use strict';

  var BOARD_SIZE = 8;
  var PLANT_ROW_MIN = 1; // 白方半场起始行
  var PLANT_ROW_MAX = 4; // 白方半场结束行
  var PROMOTION_ROW = 8; // 兵升变行（黑方底线）
  var PAWN_PLANT_ROW = 2; // 兵只能种在此行（强度平衡）
  var INITIAL_GOLD = 4000;

  var KIND = Object.freeze({
    PAWN: 'PAWN',
    KNIGHT: 'KNIGHT',
    BISHOP: 'BISHOP',
    ROOK: 'ROOK',
    QUEEN: 'QUEEN',
    KING: 'KING',
    ZOMBIE_PAWN: 'ZOMBIE_PAWN',
    ZOMBIE_PAWN2: 'ZOMBIE_PAWN2',
    ZOMBIE_KNIGHT: 'ZOMBIE_KNIGHT',
    ZOMBIE_BISHOP: 'ZOMBIE_BISHOP',
    ZOMBIE_ROOK: 'ZOMBIE_ROOK',
    ZOMBIE_QUEEN: 'ZOMBIE_QUEEN',
    ZOMBIE_KING: 'ZOMBIE_KING'
  });

  var OWNER = Object.freeze({ PLANT: 'PLANT', ZOMBIE: 'ZOMBIE' });

  var KIND_TO_OWNER = {};
  KIND_TO_OWNER[KIND.PAWN] = OWNER.PLANT;
  KIND_TO_OWNER[KIND.KNIGHT] = OWNER.PLANT;
  KIND_TO_OWNER[KIND.BISHOP] = OWNER.PLANT;
  KIND_TO_OWNER[KIND.ROOK] = OWNER.PLANT;
  KIND_TO_OWNER[KIND.QUEEN] = OWNER.PLANT;
  KIND_TO_OWNER[KIND.KING] = OWNER.PLANT;
  KIND_TO_OWNER[KIND.ZOMBIE_PAWN] = OWNER.ZOMBIE;
  KIND_TO_OWNER[KIND.ZOMBIE_PAWN2] = OWNER.ZOMBIE;
  KIND_TO_OWNER[KIND.ZOMBIE_KNIGHT] = OWNER.ZOMBIE;
  KIND_TO_OWNER[KIND.ZOMBIE_BISHOP] = OWNER.ZOMBIE;
  KIND_TO_OWNER[KIND.ZOMBIE_ROOK] = OWNER.ZOMBIE;
  KIND_TO_OWNER[KIND.ZOMBIE_QUEEN] = OWNER.ZOMBIE;
  KIND_TO_OWNER[KIND.ZOMBIE_KING] = OWNER.ZOMBIE;

  var PHASE = Object.freeze({
    PLACEMENT: 'PLACEMENT', // 战前：放王 / 三选一 / 商店
    PLAYER_TURN: 'PLAYER_TURN',
    ZOMBIE_TURN: 'ZOMBIE_TURN',
    LOST: 'LOST',
    WON: 'WON'
  });

  var PRE_CHOICE = Object.freeze({
    UPGRADE: 'UPGRADE', // 升级植物：选定兵种免费攒 1 能量
    LAYOUT: 'LAYOUT', // 调整布局
    FIRST_STRIKE: 'FIRST_STRIKE' // 先下手为强
  });

  var MODE = Object.freeze({ CLASSIC: 'CLASSIC', ENDLESS: 'ENDLESS' });

  // 方向向量（植物视角：forward = +row，向僵尸方向）
  var DIR = Object.freeze({
    FORWARD: [1, 0],
    BACKWARD: [-1, 0],
    LEFT: [0, -1],
    RIGHT: [0, 1],
    FORWARD_LEFT: [1, -1],
    FORWARD_RIGHT: [1, 1],
    BACKWARD_LEFT: [-1, -1],
    BACKWARD_RIGHT: [-1, 1]
  });

  var GLYPH = {};
  GLYPH[KIND.PAWN] = '\u2659';
  GLYPH[KIND.KNIGHT] = '\u2658';
  GLYPH[KIND.BISHOP] = '\u2657';
  GLYPH[KIND.ROOK] = '\u2656';
  GLYPH[KIND.QUEEN] = '\u2655';
  GLYPH[KIND.KING] = '\u2654';
  GLYPH[KIND.ZOMBIE_PAWN] = '\u265F';
  GLYPH[KIND.ZOMBIE_PAWN2] = '\u265F';
  GLYPH[KIND.ZOMBIE_KNIGHT] = '\u265E';
  GLYPH[KIND.ZOMBIE_BISHOP] = '\u265D';
  GLYPH[KIND.ZOMBIE_ROOK] = '\u265C';
  GLYPH[KIND.ZOMBIE_QUEEN] = '\u265B';
  GLYPH[KIND.ZOMBIE_KING] = '\u265A';

  var KIND_LABEL = {};
  KIND_LABEL[KIND.PAWN] = '兵';
  KIND_LABEL[KIND.KNIGHT] = '马';
  KIND_LABEL[KIND.BISHOP] = '象';
  KIND_LABEL[KIND.ROOK] = '车';
  KIND_LABEL[KIND.QUEEN] = '后';
  KIND_LABEL[KIND.KING] = '王';
  KIND_LABEL[KIND.ZOMBIE_PAWN] = '尸兵';
  KIND_LABEL[KIND.ZOMBIE_PAWN2] = '二级尸兵';
  KIND_LABEL[KIND.ZOMBIE_KNIGHT] = '尸马';
  KIND_LABEL[KIND.ZOMBIE_BISHOP] = '尸象';
  KIND_LABEL[KIND.ZOMBIE_ROOK] = '尸车';
  KIND_LABEL[KIND.ZOMBIE_QUEEN] = '尸后';
  KIND_LABEL[KIND.ZOMBIE_KING] = '尸王';

  // 植物数值表（文档 01 第 3 节）
  var PLANTS = {};
  PLANTS[KIND.PAWN] = { attack: 10, hp: 10, cost: 100, maxCount: 8, upgradeEnergy: [1, 2, 3], maxLevel: 4 };
  PLANTS[KIND.KNIGHT] = { attack: 30, hp: 35, cost: 200, maxCount: 2, upgradeEnergy: [3, 3, 3], maxLevel: 4 };
  PLANTS[KIND.BISHOP] = { attack: 35, hp: 40, cost: 300, maxCount: 2, upgradeEnergy: [4, 4, 4], maxLevel: 4 };
  PLANTS[KIND.ROOK] = { attack: 50, hp: 50, cost: 500, maxCount: 2, upgradeEnergy: [5, 5, 5], maxLevel: 4 };
  PLANTS[KIND.QUEEN] = { attack: 100, hp: 90, cost: 900, maxCount: 1, upgradeEnergy: [9], maxLevel: 2 };
  PLANTS[KIND.KING] = { attack: 0, hp: 0, cost: 0, maxCount: 1, upgradeEnergy: [], maxLevel: 1 };

  // 每级攻击目标数（文档 01 第 3.3 节）
  var TARGET_COUNTS = {};
  TARGET_COUNTS[KIND.PAWN] = [1, 2, 3, 3];
  TARGET_COUNTS[KIND.KNIGHT] = [1, 2, 4, 4];
  TARGET_COUNTS[KIND.BISHOP] = [1, 2, 3, 3];
  TARGET_COUNTS[KIND.ROOK] = [1, 2, 3, 3];
  TARGET_COUNTS[KIND.QUEEN] = [1, 1];
  TARGET_COUNTS[KIND.KING] = [0];

  // 兵攻击方向逐级解锁（攻击距离恒为一格；dr 为"前"，实际乘 forwardDir）
  var PAWN_ATTACK_DIRS = {
    1: [[1, -1], [1, 1]],
    2: [[1, -1], [1, 1], [1, 0]],
    3: [[1, -1], [1, 1], [1, 0], [0, -1], [0, 1]],
    4: [[1, -1], [1, 1], [1, 0], [0, -1], [0, 1]]
  };

  // 僵尸数值表（文档 01 第 8-9 节）
  var ZOMBIES = {};
  ZOMBIES[KIND.ZOMBIE_PAWN] = { attack: 10, hp: 10, move: 'pawn', iqBase: 0, iqPrestige: 0, special: null };
  ZOMBIES[KIND.ZOMBIE_PAWN2] = { attack: 10, hp: 10, move: 'pawn', iqBase: 0, iqPrestige: 0, special: 'knockback' };
  ZOMBIES[KIND.ZOMBIE_KNIGHT] = { attack: 30, hp: 35, move: 'knight', iqBase: 30, iqPrestige: 20, special: null };
  ZOMBIES[KIND.ZOMBIE_BISHOP] = { attack: 35, hp: 40, move: 'bishop', iqBase: 40, iqPrestige: 30, special: null };
  ZOMBIES[KIND.ZOMBIE_ROOK] = { attack: 50, hp: 50, move: 'rook', iqBase: 60, iqPrestige: 50, special: null };
  ZOMBIES[KIND.ZOMBIE_QUEEN] = { attack: 100, hp: 90, move: 'queen', iqBase: 80, iqPrestige: 70, special: null };
  ZOMBIES[KIND.ZOMBIE_KING] = { attack: 0, hp: 500, move: 'king_cn', iqBase: 90, iqPrestige: 80, special: 'slay' };

  // 20 关固定布局（文档 01 第 14 节）
  function pawns(row, from, count) {
    var out = [];
    for (var i = 0; i < count; i += 1) {
      out.push({ kind: KIND.ZOMBIE_PAWN, row: row, col: from + i });
    }
    return out;
  }
  var FOUR_PAWNS = [
    { kind: KIND.ZOMBIE_PAWN, row: 8, col: 3 },
    { kind: KIND.ZOMBIE_PAWN, row: 7, col: 4 },
    { kind: KIND.ZOMBIE_PAWN, row: 7, col: 5 },
    { kind: KIND.ZOMBIE_PAWN, row: 8, col: 6 }
  ];
  var THREE_PAWN2 = [
    { kind: KIND.ZOMBIE_PAWN2, row: 8, col: 3 },
    { kind: KIND.ZOMBIE_PAWN2, row: 7, col: 4 },
    { kind: KIND.ZOMBIE_PAWN2, row: 7, col: 5 }
  ];
  function zs(kind, row, col) { return { kind: kind, row: row, col: col }; }
  var KNIGHT_D8_E8 = [zs(KIND.ZOMBIE_KNIGHT, 8, 4), zs(KIND.ZOMBIE_KNIGHT, 8, 5)];
  var BISHOP_D8_E8 = [zs(KIND.ZOMBIE_BISHOP, 8, 4), zs(KIND.ZOMBIE_BISHOP, 8, 5)];
  var ROOK_D8_E8 = [zs(KIND.ZOMBIE_ROOK, 8, 4), zs(KIND.ZOMBIE_ROOK, 8, 5)];
  var QUEEN_D8 = [zs(KIND.ZOMBIE_QUEEN, 8, 4)];

  var LEVELS = [
    null,
    pawns(8, 1, 1),
    pawns(8, 1, 2),
    pawns(8, 1, 3),
    pawns(8, 1, 4),
    pawns(8, 1, 5),
    pawns(8, 1, 6),
    pawns(8, 1, 7),
    pawns(8, 1, 8),
    FOUR_PAWNS.concat(KNIGHT_D8_E8),
    FOUR_PAWNS.concat(BISHOP_D8_E8),
    FOUR_PAWNS.concat(ROOK_D8_E8),
    FOUR_PAWNS.concat(QUEEN_D8),
    THREE_PAWN2.concat(KNIGHT_D8_E8),
    THREE_PAWN2.concat(BISHOP_D8_E8),
    THREE_PAWN2.concat(ROOK_D8_E8),
    THREE_PAWN2.concat(QUEEN_D8),
    [zs(KIND.ZOMBIE_KNIGHT, 8, 3), zs(KIND.ZOMBIE_KNIGHT, 8, 6)].concat(BISHOP_D8_E8),
    [zs(KIND.ZOMBIE_BISHOP, 8, 3), zs(KIND.ZOMBIE_BISHOP, 8, 6)].concat(ROOK_D8_E8),
    [zs(KIND.ZOMBIE_ROOK, 8, 3), zs(KIND.ZOMBIE_ROOK, 8, 5)].concat(QUEEN_D8),
    pawns(7, 1, 8).concat([zs(KIND.ZOMBIE_KING, 8, 5)], QUEEN_D8)
  ];
  var TOTAL_LEVELS = LEVELS.length - 1;

  // 道具（文档 01 第 13 节）
  var ITEMS = {
    SUPER_POTION: { id: 'SUPER_POTION', name: '超能药水', cost: 900, desc: '选定兵种瞬间满级' },
    GOLD_GAINER: { id: 'GOLD_GAINER', name: '金币人', cost: 400, desc: '每波结束 +50 金币' },
    GOLD_GAINER_PLUS: { id: 'GOLD_GAINER_PLUS', name: '金币人 PLUS', cost: 800, desc: '每波结束 +100 金币' },
    CART: { id: 'CART', name: '小推车', cost: 500, desc: '清除一列僵尸（无视二级兵免死）' },
    CART_X8: { id: 'CART_X8', name: '小推车 ×8', cost: 1000, desc: '清除全屏僵尸（直接过关）' },
    SHOVEL: { id: 'SHOVEL', name: '铲子', cost: 0, desc: '免费：点击或拖到植物上铲除，返还半价金币' },
    VAMPIRE_BOOK: { id: 'VAMPIRE_BOOK', name: '吸血书', cost: 1000, desc: '每级 +10% 金币转化率，满 5 级（仅无尽）' }
  };

  // 经济系数
  var ECONOMY = Object.freeze({
    ENERGY_PRICE_BASE: 50,
    SELL_REFUND_RATIO: 0.5,
    GOLD_GAINER_INCOME: 50,
    GOLD_GAINER_PLUS_INCOME: 100,
    VAMPIRE_RATE_PER_LEVEL: 0.1,
    VAMPIRE_PRICE_GROWTH_BASE: 2,
    VAMPIRE_BOOK_MAX_LEVEL: 5,
    GOLD_GAINER_TOTAL_MAX: 1,
    INITIAL_FREE_CART_X8: 1,
    DEBUG_GOLD_GRANT: 999999,
    SCORE_PER_LEVEL: 1000,
    SCORE_PER_KILL: 40,
    SCORE_WIN_BONUS: 5000
  });

  // 章节：第一至第五章；第一章 20 天已开放，其余留白（解锁链已实现）
  var CHAPTERS = [
    { id: 1, name: '第一章', theme: '白天 · 前院草坪', days: 20, playable: true, desc: '经典 20 天冒险：8×8 棋盘，守住白方王。' },
    { id: 2, name: '第二章', theme: '黑夜 · 墓园', days: 20, playable: false, desc: '未制作' },
    { id: 3, name: '第三章', theme: '泳池 · 后院', days: 20, playable: false, desc: '未制作' },
    { id: 4, name: '第四章', theme: '迷雾 · 沼泽', days: 20, playable: false, desc: '未制作' },
    { id: 5, name: '第五章', theme: '屋顶 · 决战', days: 20, playable: false, desc: '未制作' }
  ];

  var GAME_NAME = '植物大战僵尸国际象棋版';

  var DATA = {
    BOARD_SIZE: BOARD_SIZE,
    PLANT_ROW_MIN: PLANT_ROW_MIN,
    PLANT_ROW_MAX: PLANT_ROW_MAX,
    PROMOTION_ROW: PROMOTION_ROW,
    PAWN_PLANT_ROW: PAWN_PLANT_ROW,
    INITIAL_GOLD: INITIAL_GOLD,
    KIND: KIND,
    OWNER: OWNER,
    KIND_TO_OWNER: KIND_TO_OWNER,
    PHASE: PHASE,
    PRE_CHOICE: PRE_CHOICE,
    MODE: MODE,
    DIR: DIR,
    GLYPH: GLYPH,
    KIND_LABEL: KIND_LABEL,
    PLANTS: PLANTS,
    TARGET_COUNTS: TARGET_COUNTS,
    PAWN_ATTACK_DIRS: PAWN_ATTACK_DIRS,
    ZOMBIES: ZOMBIES,
    LEVELS: LEVELS,
    TOTAL_LEVELS: TOTAL_LEVELS,
    ITEMS: ITEMS,
    ECONOMY: ECONOMY,
    CHAPTERS: CHAPTERS,
    GAME_NAME: GAME_NAME
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.D = DATA;
  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
}(typeof window !== 'undefined' ? window : globalThis));
