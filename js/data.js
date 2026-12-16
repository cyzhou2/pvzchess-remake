// data.js — 全部游戏数值与文案配置（玩法权威见 docs/01_game_design.md、docs/02_chapter2_design.md）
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
    ZOMBIE_KING: 'ZOMBIE_KING',
    // 第二章：普通船员 / 刀手警卫 / 枪手 / 特种警卫 / 水手长 / 僵尸船长
    ZOMBIE_CREW: 'ZOMBIE_CREW',
    ZOMBIE_CREW2: 'ZOMBIE_CREW2',
    ZOMBIE_SABER: 'ZOMBIE_SABER',
    ZOMBIE_SABER2: 'ZOMBIE_SABER2',
    ZOMBIE_GUNNER: 'ZOMBIE_GUNNER',
    ZOMBIE_GUNNER2: 'ZOMBIE_GUNNER2',
    ZOMBIE_GUARD: 'ZOMBIE_GUARD',
    ZOMBIE_GUARD2: 'ZOMBIE_GUARD2',
    ZOMBIE_QM: 'ZOMBIE_QM',
    ZOMBIE_CAPTAIN: 'ZOMBIE_CAPTAIN'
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
  KIND_TO_OWNER[KIND.ZOMBIE_CREW] = OWNER.ZOMBIE;
  KIND_TO_OWNER[KIND.ZOMBIE_CREW2] = OWNER.ZOMBIE;
  KIND_TO_OWNER[KIND.ZOMBIE_SABER] = OWNER.ZOMBIE;
  KIND_TO_OWNER[KIND.ZOMBIE_SABER2] = OWNER.ZOMBIE;
  KIND_TO_OWNER[KIND.ZOMBIE_GUNNER] = OWNER.ZOMBIE;
  KIND_TO_OWNER[KIND.ZOMBIE_GUNNER2] = OWNER.ZOMBIE;
  KIND_TO_OWNER[KIND.ZOMBIE_GUARD] = OWNER.ZOMBIE;
  KIND_TO_OWNER[KIND.ZOMBIE_GUARD2] = OWNER.ZOMBIE;
  KIND_TO_OWNER[KIND.ZOMBIE_QM] = OWNER.ZOMBIE;
  KIND_TO_OWNER[KIND.ZOMBIE_CAPTAIN] = OWNER.ZOMBIE;

  var PHASE = Object.freeze({
    PLACEMENT: 'PLACEMENT',
    PLAYER_TURN: 'PLAYER_TURN',
    ZOMBIE_TURN: 'ZOMBIE_TURN',
    LOST: 'LOST',
    WON: 'WON'
  });

  var PRE_CHOICE = Object.freeze({
    UPGRADE: 'UPGRADE',
    LAYOUT: 'LAYOUT',
    FIRST_STRIKE: 'FIRST_STRIKE'
  });

  var MODE = Object.freeze({ CLASSIC: 'CLASSIC', ENDLESS: 'ENDLESS' });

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
  GLYPH[KIND.ZOMBIE_CREW] = '\u265F';
  GLYPH[KIND.ZOMBIE_CREW2] = '\u265F';
  GLYPH[KIND.ZOMBIE_SABER] = '\u265E';
  GLYPH[KIND.ZOMBIE_SABER2] = '\u265E';
  GLYPH[KIND.ZOMBIE_GUNNER] = '\u265D';
  GLYPH[KIND.ZOMBIE_GUNNER2] = '\u265D';
  GLYPH[KIND.ZOMBIE_GUARD] = '\u265C';
  GLYPH[KIND.ZOMBIE_GUARD2] = '\u265C';
  GLYPH[KIND.ZOMBIE_QM] = '\u265B';
  GLYPH[KIND.ZOMBIE_CAPTAIN] = '\u265A';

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
  KIND_LABEL[KIND.ZOMBIE_CREW] = '普通船员';
  KIND_LABEL[KIND.ZOMBIE_CREW2] = '普通船员·2';
  KIND_LABEL[KIND.ZOMBIE_SABER] = '刀手警卫';
  KIND_LABEL[KIND.ZOMBIE_SABER2] = '刀手警卫·2';
  KIND_LABEL[KIND.ZOMBIE_GUNNER] = '枪手';
  KIND_LABEL[KIND.ZOMBIE_GUNNER2] = '枪手·2';
  KIND_LABEL[KIND.ZOMBIE_GUARD] = '特种警卫';
  KIND_LABEL[KIND.ZOMBIE_GUARD2] = '特种警卫·2';
  KIND_LABEL[KIND.ZOMBIE_QM] = '水手长';
  KIND_LABEL[KIND.ZOMBIE_CAPTAIN] = '僵尸船长';

  // —— 第一章植物数值表（文档 01 第 3 节） ——
  var PLANTS = {};
  PLANTS[KIND.PAWN] = { attack: 10, hp: 10, cost: 100, maxCount: 8, upgradeEnergy: [1, 2, 3], maxLevel: 4 };
  PLANTS[KIND.KNIGHT] = { attack: 40, hp: 40, cost: 250, maxCount: 2, upgradeEnergy: [3, 3, 3], maxLevel: 4 };
  PLANTS[KIND.BISHOP] = { attack: 40, hp: 40, cost: 300, maxCount: 2, upgradeEnergy: [4, 4, 4], maxLevel: 4 };
  PLANTS[KIND.ROOK] = { attack: 50, hp: 50, cost: 500, maxCount: 2, upgradeEnergy: [5, 5, 5], maxLevel: 4 };
  PLANTS[KIND.QUEEN] = { attack: 100, hp: 90, cost: 900, maxCount: 1, upgradeEnergy: [9], maxLevel: 2 };
  PLANTS[KIND.KING] = { attack: 0, hp: 0, cost: 0, maxCount: 1, upgradeEnergy: [], maxLevel: 1 };

  // 逐级数值（第一章沿用原公式：非后/王每级 +1 攻 / +1 血，最多累计两级）
  var PLANT_LEVELS = { 1: {}, 2: {} };
  PLANT_LEVELS[1][KIND.PAWN] = { attack: [10, 20, 30, 30], hp: [10, 20, 30, 30] };
  PLANT_LEVELS[1][KIND.KNIGHT] = { attack: [40, 50, 60, 70], hp: [40, 50, 60, 70] };
  PLANT_LEVELS[1][KIND.BISHOP] = { attack: [40, 50, 60, 60], hp: [40, 50, 60, 60] };
  PLANT_LEVELS[1][KIND.ROOK] = { attack: [50, 60, 70, 70], hp: [50, 60, 70, 70] };
  PLANT_LEVELS[1][KIND.QUEEN] = { attack: [100, 100], hp: [90, 90] };
  PLANT_LEVELS[1][KIND.KING] = { attack: [0], hp: [0] };

  // —— 第二章植物数值表 ——
  var CH2_PLANTS = {};
  CH2_PLANTS[KIND.PAWN] = { cost: 150, maxCount: 8, upgradeEnergy: [2, 2, 2], maxLevel: 4 };
  CH2_PLANTS[KIND.KNIGHT] = { cost: 250, maxCount: 2, upgradeEnergy: [4, 4, 4], maxLevel: 4 };
  CH2_PLANTS[KIND.BISHOP] = { cost: 350, maxCount: 2, upgradeEnergy: [4, 4, 4], maxLevel: 4 };
  CH2_PLANTS[KIND.ROOK] = { cost: 450, maxCount: 2, upgradeEnergy: [6, 6, 6], maxLevel: 4 };
  CH2_PLANTS[KIND.QUEEN] = { cost: 850, maxCount: 1, upgradeEnergy: [8, 8], maxLevel: 3 };
  CH2_PLANTS[KIND.KING] = { cost: 0, maxCount: 1, upgradeEnergy: [2, 2, 2], maxLevel: 4 };
  PLANT_LEVELS[2][KIND.PAWN] = { attack: [20, 20, 30, 30], hp: [10, 20, 40, 40] };
  PLANT_LEVELS[2][KIND.KNIGHT] = { attack: [40, 50, 60, 70], hp: [40, 50, 60, 70] };
  PLANT_LEVELS[2][KIND.BISHOP] = { attack: [40, 45, 45, 55], hp: [40, 40, 50, 50] };
  PLANT_LEVELS[2][KIND.ROOK] = { attack: [70, 70, 80, 85], hp: [45, 50, 60, 75] };
  PLANT_LEVELS[2][KIND.QUEEN] = { attack: [90, 90, 120], hp: [90, 90, 100] };
  PLANT_LEVELS[2][KIND.KING] = { attack: [20, 30, 50, 50], hp: [10, 20, 30, 30] };

  var TARGET_COUNTS = {};
  TARGET_COUNTS[KIND.PAWN] = [1, 2, 3, 3];
  TARGET_COUNTS[KIND.KNIGHT] = [1, 1, 1, 1];
  TARGET_COUNTS[KIND.BISHOP] = [1, 2, 3, 3];
  TARGET_COUNTS[KIND.ROOK] = [1, 2, 3, 3];
  TARGET_COUNTS[KIND.QUEEN] = [1, 1];
  TARGET_COUNTS[KIND.KING] = [0];

  // 第二章目标数（象为穿透/齐射特殊处理，车为冲刺单目标）
  var CH2_TARGET_COUNTS = {};
  CH2_TARGET_COUNTS[KIND.PAWN] = [1, 2, 3, 3];
  CH2_TARGET_COUNTS[KIND.KNIGHT] = [1, 1, 1, 1];
  CH2_TARGET_COUNTS[KIND.BISHOP] = [1, 99, 99, 99];
  CH2_TARGET_COUNTS[KIND.ROOK] = [1, 1, 1, 1];
  CH2_TARGET_COUNTS[KIND.QUEEN] = [1, 2, 2];
  CH2_TARGET_COUNTS[KIND.KING] = [1, 1, 1, 1];

  // 兵攻击方向逐级解锁（第一章；dr 为"前"，实际乘 forwardDir）
  var PAWN_ATTACK_DIRS = {
    1: [[1, -1], [1, 1]],
    2: [[1, -1], [1, 1], [1, 0]],
    3: [[1, -1], [1, 1], [1, 0], [0, -1], [0, 1]],
    4: [[1, -1], [1, 1], [1, 0], [0, -1], [0, 1]]
  };
  // 第二章兵：始终只有左前 / 正前 / 右前三个方向，目标数逐级 1/2/3/3
  var CH2_PAWN_ATTACK_DIRS = {
    1: [[1, -1], [1, 0], [1, 1]],
    2: [[1, -1], [1, 0], [1, 1]],
    3: [[1, -1], [1, 0], [1, 1]],
    4: [[1, -1], [1, 0], [1, 1]]
  };

  // —— 第一章僵尸数值表 ——
  var ZOMBIES = {};
  ZOMBIES[KIND.ZOMBIE_PAWN] = { attack: 10, hp: 10, move: 'pawn', iqBase: 0, iqPrestige: 0, rank: 0, chapter: 1, level: 1, special: null };
  ZOMBIES[KIND.ZOMBIE_PAWN2] = { attack: 10, hp: 10, move: 'pawn', iqBase: 0, iqPrestige: 0, rank: 1, chapter: 1, level: 2, special: 'knockback' };
  ZOMBIES[KIND.ZOMBIE_KNIGHT] = { attack: 30, hp: 35, move: 'knight', iqBase: 30, iqPrestige: 20, rank: 2, chapter: 1, level: 1, special: null };
  ZOMBIES[KIND.ZOMBIE_BISHOP] = { attack: 35, hp: 40, move: 'bishop', iqBase: 40, iqPrestige: 30, rank: 3, chapter: 1, level: 1, special: null };
  ZOMBIES[KIND.ZOMBIE_ROOK] = { attack: 50, hp: 50, move: 'rook', iqBase: 60, iqPrestige: 50, rank: 4, chapter: 1, level: 1, special: null };
  ZOMBIES[KIND.ZOMBIE_QUEEN] = { attack: 100, hp: 90, move: 'queen', iqBase: 80, iqPrestige: 70, rank: 5, chapter: 1, level: 1, special: null };
  ZOMBIES[KIND.ZOMBIE_KING] = { attack: 0, hp: 500, move: 'king_cn', iqBase: 90, iqPrestige: 80, rank: 6, chapter: 1, level: 1, special: 'slay' };

  // —— 第二章僵尸数值表（1/2 级） ——
  ZOMBIES[KIND.ZOMBIE_CREW] = { attack: 10, hp: 20, move: 'pawn', iqBase: 5, iqPrestige: 5, rank: 0, chapter: 2, level: 1, style: 'crew', special: null };
  ZOMBIES[KIND.ZOMBIE_CREW2] = { attack: 20, hp: 35, move: 'pawn', iqBase: 5, iqPrestige: 5, rank: 1, chapter: 2, level: 2, style: 'crew', special: null };
  ZOMBIES[KIND.ZOMBIE_SABER] = { attack: 30, hp: 35, move: 'knight', iqBase: 20, iqPrestige: 20, rank: 2, chapter: 2, level: 1, style: 'saber', special: null };
  ZOMBIES[KIND.ZOMBIE_SABER2] = { attack: 40, hp: 45, move: 'knight', iqBase: 20, iqPrestige: 20, rank: 3, chapter: 2, level: 2, style: 'saber', special: null };
  ZOMBIES[KIND.ZOMBIE_GUNNER] = { attack: 35, hp: 40, move: 'bishop', iqBase: 25, iqPrestige: 25, rank: 4, chapter: 2, level: 1, style: 'gunner', special: null };
  ZOMBIES[KIND.ZOMBIE_GUNNER2] = { attack: 50, hp: 50, move: 'bishop', iqBase: 25, iqPrestige: 25, rank: 5, chapter: 2, level: 2, style: 'gunner', special: null };
  ZOMBIES[KIND.ZOMBIE_GUARD] = { attack: 50, hp: 45, move: 'rook', iqBase: 50, iqPrestige: 50, rank: 6, chapter: 2, level: 1, style: 'guard', special: null };
  ZOMBIES[KIND.ZOMBIE_GUARD2] = { attack: 70, hp: 60, move: 'rook', iqBase: 50, iqPrestige: 50, rank: 7, chapter: 2, level: 2, style: 'guard', special: null };
  ZOMBIES[KIND.ZOMBIE_QM] = { attack: 130, hp: 110, move: 'queen', iqBase: 80, iqPrestige: 80, rank: 8, chapter: 2, level: 0, style: 'dive', special: 'dive' };
  ZOMBIES[KIND.ZOMBIE_CAPTAIN] = { attack: 200, hp: 450, move: 'none', iqBase: 90, iqPrestige: 90, rank: 9, chapter: 2, level: 0, style: 'boss', special: 'boss' };

  // —— 第一章 20 关固定布局 ——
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

  // —— 第二章 20 天布局 ——
  function pick(rand, a, b) { return rand() < 0.5 ? a : b; }
  function ch2LevelLayout(level, rand) {
    rand = rand || Math.random;
    if (level === 20) return [zs(KIND.ZOMBIE_CAPTAIN, 8, 5)];
    var tier2 = level >= 11;
    var base = tier2 ? level - 10 : level;
    var CREW = tier2 ? KIND.ZOMBIE_CREW2 : KIND.ZOMBIE_CREW;
    var SABER = tier2 ? KIND.ZOMBIE_SABER2 : KIND.ZOMBIE_SABER;
    var GUNNER = tier2 ? KIND.ZOMBIE_GUNNER2 : KIND.ZOMBIE_GUNNER;
    var GUARD = tier2 ? KIND.ZOMBIE_GUARD2 : KIND.ZOMBIE_GUARD;
    var out = [];
    if (base <= 4) {
      for (var i = 0; i < base * 2; i += 1) out.push(zs(CREW, 8, 1 + i));
      return out;
    }
    for (var c = 1; c <= 8; c += 1) out.push(zs(CREW, 7, c));
    if (base === 5) out.push(zs(SABER, 8, pick(rand, 2, 7)));
    if (base >= 6) { out.push(zs(SABER, 8, 2)); out.push(zs(SABER, 8, 7)); }
    if (base === 7) out.push(zs(GUNNER, 8, pick(rand, 3, 6)));
    if (base >= 8) { out.push(zs(GUNNER, 8, 3)); out.push(zs(GUNNER, 8, 6)); }
    if (base === 9) out.push(zs(GUARD, 8, pick(rand, 1, 8)));
    if (base >= 10) {
      out.push(zs(GUARD, 8, 1));
      out.push(zs(GUARD, 8, 8));
      out.push({ kind: KIND.ZOMBIE_QM, row: 8, col: 4, canDive: true });
    }
    return out;
  }
  var CH2_TOTAL_LEVELS = 20;

  // —— 训练场：第一章之前的 5 关新手教程（chapter 0，规则沿用第一章） ——
  // 第 3 关能量豆关：后在 b3，沿 a4←(b4..b8)←(c4,d5,e6,f7,g8) 三条射线的 11 只僵尸兵
  var T3_RAY_PAWNS = [
    zs(KIND.ZOMBIE_PAWN, 4, 1),
    zs(KIND.ZOMBIE_PAWN, 4, 2), zs(KIND.ZOMBIE_PAWN, 5, 2), zs(KIND.ZOMBIE_PAWN, 6, 2),
    zs(KIND.ZOMBIE_PAWN, 7, 2), zs(KIND.ZOMBIE_PAWN, 8, 2),
    zs(KIND.ZOMBIE_PAWN, 4, 3), zs(KIND.ZOMBIE_PAWN, 5, 4), zs(KIND.ZOMBIE_PAWN, 6, 5),
    zs(KIND.ZOMBIE_PAWN, 7, 6), zs(KIND.ZOMBIE_PAWN, 8, 7)
  ];
  // 第 3 关后半压境的小兵：a8/b8/c8/d8 共 4 只（等弹幕清场并停顿片刻后才出现）
  var T3_PRESS_PAWNS = [
    zs(KIND.ZOMBIE_PAWN, 8, 1), zs(KIND.ZOMBIE_PAWN, 8, 2),
    zs(KIND.ZOMBIE_PAWN, 8, 3), zs(KIND.ZOMBIE_PAWN, 8, 4)
  ];
  // 第 4 关：先手的 a2 目标与另外两个兵（b5、d4），它们下一轮挪到 b4、d3
  var T4_OPENING = [zs(KIND.ZOMBIE_PAWN, 2, 1), zs(KIND.ZOMBIE_PAWN, 5, 2), zs(KIND.ZOMBIE_PAWN, 4, 4)];
  // 第 4 关后半：f4 僵尸兵、g2 僵尸后、h4 僵尸象
  var T4_GROUP2 = [zs(KIND.ZOMBIE_PAWN, 4, 6), zs(KIND.ZOMBIE_QUEEN, 2, 7), zs(KIND.ZOMBIE_BISHOP, 4, 8)];
  // 第 5 关：e8 僵尸后 + e2 满级植物车；最后一波僵尸半场（第 5-8 行）逐格随机堆砌车/后
  var T5_SCENE = { zombie: zs(KIND.ZOMBIE_QUEEN, 8, 5), plant: { kind: KIND.ROOK, row: 2, col: 5 } };
  var T5_LAST_WAVE = { rowMin: 5, rowMax: 8 };
  var T2_ZOMBIES = [
    zs(KIND.ZOMBIE_PAWN, 8, 1), zs(KIND.ZOMBIE_PAWN, 7, 1), zs(KIND.ZOMBIE_PAWN, 6, 1),
    zs(KIND.ZOMBIE_PAWN, 8, 2), zs(KIND.ZOMBIE_PAWN, 7, 3), zs(KIND.ZOMBIE_PAWN, 6, 4),
    zs(KIND.ZOMBIE_KNIGHT, 7, 8)
  ];
  var TRAINING = {
    id: 0,
    name: '训练场',
    theme: '新兵营',
    days: 5,
    initialGold: 10000,
    levels: [
      null,
      {
        title: '实战演练',
        goal: 'tutorial',
        gold: 10000,
        hint: '跟着训练官：王放 e1，依次摆好车、马、象、后、兵，再按提示消灭 4 只僵尸。',
        done: '第 1 课完成：放王、按指定格布阵、拖动先手开波、双击自动攻击与任意方式击杀僵尸。双击僵尸会自动让能造成最大伤害的植物出手。'
      },
      {
        title: '布阵与升级',
        goal: 'tutorial',
        gold: 10000,
        hint: '拖能量豆调整站位：象→h1、后→b3，铲掉马与兵，再给车、象灌满级药水，开战后用满级象一次穿透三只兵。',
        done: '第 2 课完成：能量豆调整站位、铲子返还半价、药水瞬间满级。车与象升级会提高攻击与穿透目标数，升到满级还可以移动。',
        knightPath: [
          { from: { row: 7, col: 8 }, to: { row: 6, col: 7 } },
          { from: { row: 6, col: 7 }, to: { row: 4, col: 6 } },
          { from: { row: 4, col: 6 }, to: { row: 3, col: 4 } }
        ],
        // 正常流程沿用第 1 关留下的阵型；直接进入 / 缺少快照时按这套阵型补全
        plants: [
          { kind: KIND.PAWN, cells: [[4, 8]] },
          { kind: KIND.ROOK, cells: [[1, 1]] },
          { kind: KIND.KNIGHT, cells: [[1, 2]] },
          { kind: KIND.BISHOP, cells: [[1, 3]] },
          { kind: KIND.QUEEN, cells: [[1, 4]] },
          { kind: KIND.KING, cells: [[1, 5]] }
        ]
      },
      {
        title: '后·弹幕与兵升变',
        goal: 'tutorial',
        gold: 10000,
        hint: '能量豆给某个兵种 +1 升级能量（升级能量也能花 100 金购买）：把能量豆拖到【后】卡上，再连点【后】卡把它升到 Lv2，解锁移动与「后·弹幕」。',
        done: '第 3 课完成：能量豆 = 指定兵种 +1 升级能量（也可 100 金购买）；后 Lv2 解锁移动与「后·弹幕」；铲子半价返还；药水秒满级；兵走到底线要升变为马/象/车/后并落回白方 1-4 行。'
      },
      {
        title: '践踏与连击',
        goal: 'tutorial',
        gold: 7600,
        hint: '不用能量豆：点【马】卡花金币买升级能量升到 Lv2，放到 c3，先下手为强践踏 a2 的僵尸兵，再学会连续击倒与 999 攻击力。',
        done: '第 4 课完成：马 Lv2 践踏落到尸体格，Lv3 践踏后获得额外回合并可用同一匹马连续击倒，Lv4 践踏后本回合攻击力临时变为 999，可秒杀后与王等高血量僵尸。'
      },
      {
        title: '紧急时刻 · 道具',
        goal: 'tutorial',
        gold: 6450,
        hint: '清空己方植物（王除外）后，学习金币人+（与金币人二选一）、贪婪之瞳、时空爆弹，以及小推车与全屏的推车×8。',
        done: '第 5 课完成：金币人+ 每波 +100 金（与金币人二选一）、贪婪之瞳每击杀 +25 金、时空爆弹让僵尸暂停一回合（需预先购买）、小推车清一列、推车×8 清全屏直接过关。'
      }
    ],
    layouts: [
      null,
      [],
      T2_ZOMBIES,
      T3_RAY_PAWNS,
      [],
      []
    ],
    // 每关「正常流程刚进关时」的入口快照：直接选关 / 自然推进都从这里开始
    // species 为各兵种等级；plants / zombies 为 { kind, row, col }
    entries: [
      null,
      {
        gold: 10000,
        species: { PAWN: 1, KNIGHT: 1, BISHOP: 1, ROOK: 1, QUEEN: 1, KING: 1 },
        plants: [],
        zombies: []
      },
      {
        gold: 10000,
        species: { PAWN: 1, KNIGHT: 1, BISHOP: 1, ROOK: 1, QUEEN: 1, KING: 1 },
        plants: [
          zs(KIND.ROOK, 1, 1), zs(KIND.KNIGHT, 1, 2), zs(KIND.BISHOP, 1, 3),
          zs(KIND.QUEEN, 1, 4), zs(KIND.KING, 1, 5), zs(KIND.PAWN, 4, 8)
        ],
        zombies: T2_ZOMBIES
      },
      {
        gold: 10000,
        species: { PAWN: 1, KNIGHT: 1, BISHOP: 4, ROOK: 4, QUEEN: 1, KING: 1 },
        plants: [
          zs(KIND.KING, 1, 5), zs(KIND.QUEEN, 3, 2), zs(KIND.ROOK, 1, 1), zs(KIND.BISHOP, 1, 8)
        ],
        zombies: T3_RAY_PAWNS
      },
      {
        gold: 7600,
        species: { PAWN: 4, KNIGHT: 1, BISHOP: 4, ROOK: 4, QUEEN: 2, KING: 1 },
        plants: [
          zs(KIND.KING, 1, 5), zs(KIND.QUEEN, 3, 2), zs(KIND.KNIGHT, 4, 1),
          zs(KIND.PAWN, 2, 2), zs(KIND.PAWN, 2, 3), zs(KIND.PAWN, 2, 4), zs(KIND.PAWN, 2, 8)
        ],
        zombies: []
      },
      {
        gold: 6450,
        species: { PAWN: 4, KNIGHT: 4, BISHOP: 4, ROOK: 4, QUEEN: 2, KING: 1 },
        plants: [
          zs(KIND.KING, 1, 5), zs(KIND.QUEEN, 3, 2), zs(KIND.KNIGHT, 4, 1),
          zs(KIND.PAWN, 2, 3), zs(KIND.PAWN, 2, 4), zs(KIND.PAWN, 2, 8)
        ],
        zombies: []
      }
    ],
    // 教程中途由训练官临时生成的波次
    waves: {
      l3Press: T3_PRESS_PAWNS,
      l4Opening: T4_OPENING,
      l4Group2: T4_GROUP2,
      l5Scene: T5_SCENE,
      l5LastWave: T5_LAST_WAVE
    },
    // 第 1 关脚本：放王后生成僵尸，随后按步骤免费布阵
    script: {
      king: { row: 1, col: 5 },
      pieces: [
        { kind: KIND.ROOK, row: 1, col: 1 },
        { kind: KIND.KNIGHT, row: 1, col: 2 },
        { kind: KIND.BISHOP, row: 1, col: 3 },
        { kind: KIND.QUEEN, row: 1, col: 4 },
        { kind: KIND.PAWN, row: 4, col: 8 }
      ],
      zombies: [
        { kind: KIND.ZOMBIE_PAWN, row: 8, col: 1 },
        { kind: KIND.ZOMBIE_PAWN, row: 5, col: 3 },
        { kind: KIND.ZOMBIE_PAWN, row: 8, col: 4 },
        { kind: KIND.ZOMBIE_PAWN, row: 8, col: 7 }
      ]
    }
  };
  function trainingLevel(level) { return TRAINING.levels[level] || null; }
  function trainingEntry(level) { return TRAINING.entries[level] || null; }
  function trainingLayout(level) { return TRAINING.layouts[level] || []; }

  // —— 第一章道具 ——
  var ITEMS = {
    SUPER_POTION: { id: 'SUPER_POTION', name: '超能药水', cost: 900, desc: '选定兵种瞬间满级' },
    GOLD_GAINER: { id: 'GOLD_GAINER', name: '金币人', cost: 400, desc: '每波结束 +50 金币' },
    GOLD_GAINER_PLUS: { id: 'GOLD_GAINER_PLUS', name: '金币人+', cost: 800, desc: '每波结束 +100 金币' },
    CART: { id: 'CART', name: '小推车', cost: 500, desc: '清除一列僵尸（无视二级兵免死）' },
    CART_X8: { id: 'CART_X8', name: '小推车 ×8', cost: 1000, desc: '清除全屏僵尸（直接过关）' },
    SHOVEL: { id: 'SHOVEL', name: '铲子', cost: 0, desc: '免费：点击或拖到植物上铲除，返还半价金币' },
    VAMPIRE_BOOK: { id: 'VAMPIRE_BOOK', name: '吸血书', cost: 1000, desc: '每级 +10% 金币转化率，满 5 级（仅无尽）' },
    GREEDY_EYE: { id: 'GREEDY_EYE', name: '贪婪之瞳', cost: 1500, desc: '被动：非推车每击杀 1 个僵尸掉 25 金币' },
    TIME_BOMB: { id: 'TIME_BOMB', name: '时空爆弹', cost: 350, desc: '购买即启动：本次行动结束后僵尸时间暂停一回合；每关限一次，清空当日则吞掉' },
    QUEEN_BARRAGE: { id: 'QUEEN_BARRAGE', name: '后·弹幕', cost: 400, desc: '后 Lv2+：向八个方向发射无限穿透、无视友军阻挡的弹幕' }
  };

  // —— 第二章道具 ——
  var CH2_ITEMS = {
    SUPER_POTION: { id: 'SUPER_POTION', name: '满级药水', cost: 700, desc: '选定兵种瞬间满级（可对王使用）' },
    GOLD_GAINER: { id: 'GOLD_GAINER', name: '金币人', cost: 550, desc: '每波结束 +50 金币；点击需二次确认' },
    GOLD_GAINER_PLUS: { id: 'GOLD_GAINER_PLUS', name: '金币人+', cost: 1000, desc: '每波结束 +100 金币；点击需二次确认' },
    SHOVEL_WOOD: { id: 'SHOVEL_WOOD', name: '木铲', cost: 150, uses: 4, desc: '最多铲除 4 个植物，返还半价' },
    SHOVEL_IRON: { id: 'SHOVEL_IRON', name: '铁铲', cost: 250, uses: 8, desc: '最多铲除 8 个植物，返还半价' },
    SHOVEL_GOLD: { id: 'SHOVEL_GOLD', name: '金铲', cost: 600, uses: Infinity, goldKills: 2, desc: '无限铲植物；可强杀 2 个非后/非王僵尸' },
    TRAP: { id: 'TRAP', name: '地板陷阱', cost: 200, desc: '随机埋在 6-8 行；踩中即死，最多 1 个' },
    STEEL_ARM: { id: 'STEEL_ARM', name: '钢铁之臂', cost: 250, desc: '装备植物本关免疫伤害；象不后撤、马不践踏，车仍可冲撞；铲除不退还；场上最多 2 个' },
    CART: { id: 'CART', name: '小推车', cost: 200, desc: '清除一列僵尸；第 20 天禁用' },
    CART_X8: { id: 'CART_X8', name: '小推车 ×8', cost: 1000, desc: '清除全屏僵尸；开局赠送一次' },
    GREEDY_EYE: { id: 'GREEDY_EYE', name: '贪婪之瞳', cost: 1500, desc: '被动：非推车每击杀 1 个僵尸掉 25 金币' },
    TIME_BOMB: { id: 'TIME_BOMB', name: '时空爆弹', cost: 350, desc: '购买即启动：本次行动结束后僵尸时间暂停一回合；每关限一次，清空当日则吞掉' },
    QUEEN_BARRAGE: { id: 'QUEEN_BARRAGE', name: '后·弹幕', cost: 400, desc: '后 Lv2+：向八个方向发射无限穿透、无视友军阻挡的弹幕' }
  };

  // 经济系数（共用部分）
  var ECONOMY = Object.freeze({
    ENERGY_PRICE_FLAT: 100,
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

  var CH2_ECONOMY = Object.freeze(Object.assign({}, ECONOMY, {
    INITIAL_GOLD: 4300,
    STEEL_ARM_MAX: 2,
    BOSS_MAX_HP: 450,
    BOSS_SUMMON_COST: 75,
    BOSS_SUMMON_WAVES: 6,
    BOSS_SUMMON_COUNT: 6,
    TRAP_BOSS_DAMAGE: 150
  }));

  var GREEDY_KILL_GOLD = 25; // 非推车击杀固定掉落
  var KNIGHT_TRAMPLE_ATTACK = 9990; // 临时攻击力 999（内部 ×10）
  var QUEEN_BARRAGE_MIN_LEVEL = 2;

  var CHAPTERS = [
    {
      id: 1, name: '第一章', theme: '草地家园', days: 20, playable: true,
      desc: '经典 20 天冒险：8×8 棋盘，守住白方王。',
      initialGold: 4000
    },
    {
      id: 2, name: '第二章', theme: '激情轮船', days: 20, playable: true,
      desc: '登上被感染的轮船，在甲板上迎战船员僵尸与僵尸船长。',
      initialGold: 4300
    },
    { id: 3, name: '第三章', theme: '幽静森林', days: 20, playable: false, desc: '未制作' },
    { id: 4, name: '第四章', theme: '死亡城市', days: 20, playable: false, desc: '未制作' },
    { id: 5, name: '第五章', theme: '黑暗田园', days: 20, playable: false, desc: '未制作' }
  ];

  // 章节剧情：进入章节与通关时展示
  var STORY = {
    0: {
      opening: '新兵报到！训练场共 5 关，可直接在关卡列表里任选一关练习：布阵与双击攻击、能量豆与药水、后·弹幕与兵升变、马的践踏连击、道具与推车×8。\n每关都按「正常流程刚进关」的局面开始，跟着训练官提示操作即可。',
      ending: ''
    },
    1: {
      opening: '2062年13月32日，答不溜博士发明了一种叫“不长生”的药水，传言会长寿。许多人上了他的道，结果喝下去之后变成了疯狂的丧尸。\n你是一名军队的营长，这天你奉命去清缴丧尸，在草地上排兵布阵，在僵尸的包围下抵御20天。你能坚持住吗？',
      ending: ''
    },
    2: {
      opening: '草地家园的硝烟未散，残余僵尸抢下一艘轮船，妄图从海路逃窜。\n我方主力追至码头，强行登船。甲板之下，被感染的船员正成群涌出——\n这一战，退无可退。',
      ending: '船长的最后一波召唤被击溃，海面恢复平静。\n主角团走下舷梯，踏上下一段旅程……'
    }
  };

  // —— 章节通用读取 ——
  function chapterOf(chapter) { return chapter === 2 ? 2 : 1; }
  function plantSpec(chapter, kind) {
    return chapterOf(chapter) === 2 ? CH2_PLANTS[kind] : PLANTS[kind];
  }
  function plantLevelStats(chapter, kind, level) {
    var table = PLANT_LEVELS[chapterOf(chapter)][kind];
    var idx = Math.max(0, Math.min(table.attack.length - 1, (level || 1) - 1));
    return { attack: table.attack[idx], hp: table.hp[idx] };
  }
  function plantMaxLevel(chapter, kind) { return plantSpec(chapter, kind).maxLevel; }
  function targetCounts(chapter, kind) {
    return chapterOf(chapter) === 2 ? CH2_TARGET_COUNTS[kind] : TARGET_COUNTS[kind];
  }
  function pawnAttackDirs(chapter, level) {
    var table = chapterOf(chapter) === 2 ? CH2_PAWN_ATTACK_DIRS : PAWN_ATTACK_DIRS;
    return table[level] || table[1];
  }
  function itemsForChapter(chapter) { return chapterOf(chapter) === 2 ? CH2_ITEMS : ITEMS; }
  function itemSpec(chapter, itemId) { return itemsForChapter(chapter)[itemId] || null; }
  function economyForChapter(chapter) { return chapterOf(chapter) === 2 ? CH2_ECONOMY : ECONOMY; }
  function initialGold(chapter) {
    if (chapter === 0) return TRAINING.initialGold;
    return chapterOf(chapter) === 2 ? CH2_ECONOMY.INITIAL_GOLD : INITIAL_GOLD;
  }
  function totalLevels(chapter) {
    if (chapter === 0) return TRAINING.days;
    return chapterOf(chapter) === 2 ? CH2_TOTAL_LEVELS : TOTAL_LEVELS;
  }
  function buildLevel(chapter, level, rand) {
    if (chapter === 0) return trainingLayout(level);
    if (chapterOf(chapter) === 2) return ch2LevelLayout(level, rand);
    return LEVELS[level] || [];
  }
  function chapterConfig(chapter) {
    if (chapter === 0) {
      return {
        id: 0,
        theme: TRAINING.theme,
        plants: PLANTS,
        plantLevels: PLANT_LEVELS[1],
        targetCounts: TARGET_COUNTS,
        items: ITEMS,
        economy: ECONOMY,
        initialGold: initialGold(0),
        totalLevels: TRAINING.days,
        story: STORY[0] || { opening: '', ending: '' }
      };
    }
    var ch = CHAPTERS[Math.max(0, Math.min(4, (chapter || 1) - 1))];
    return {
      id: ch.id,
      theme: ch.theme,
      plants: chapterOf(chapter) === 2 ? CH2_PLANTS : PLANTS,
      plantLevels: PLANT_LEVELS[chapterOf(chapter)],
      targetCounts: chapterOf(chapter) === 2 ? CH2_TARGET_COUNTS : TARGET_COUNTS,
      items: itemsForChapter(chapter),
      economy: economyForChapter(chapter),
      initialGold: initialGold(chapter),
      totalLevels: totalLevels(chapter),
      story: STORY[ch.id] || { opening: '', ending: '' }
    };
  }

  // 贪婪之瞳：非推车击杀固定掉落 25 金币（含尸王 / 船长）
  function greedyGoldForZombie(chapter, zombieKind) {
    return ZOMBIES[zombieKind] ? GREEDY_KILL_GOLD : 0;
  }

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
    CH2_PLANTS: CH2_PLANTS,
    PLANT_LEVELS: PLANT_LEVELS,
    TARGET_COUNTS: TARGET_COUNTS,
    CH2_TARGET_COUNTS: CH2_TARGET_COUNTS,
    PAWN_ATTACK_DIRS: PAWN_ATTACK_DIRS,
    CH2_PAWN_ATTACK_DIRS: CH2_PAWN_ATTACK_DIRS,
    ZOMBIES: ZOMBIES,
    LEVELS: LEVELS,
    TOTAL_LEVELS: TOTAL_LEVELS,
    CH2_TOTAL_LEVELS: CH2_TOTAL_LEVELS,
    ITEMS: ITEMS,
    CH2_ITEMS: CH2_ITEMS,
    ECONOMY: ECONOMY,
    CH2_ECONOMY: CH2_ECONOMY,
    GREEDY_KILL_GOLD: GREEDY_KILL_GOLD,
    KNIGHT_TRAMPLE_ATTACK: KNIGHT_TRAMPLE_ATTACK,
    QUEEN_BARRAGE_MIN_LEVEL: QUEEN_BARRAGE_MIN_LEVEL,
    CHAPTERS: CHAPTERS,
    STORY: STORY,
    TRAINING: TRAINING,
    GAME_NAME: GAME_NAME,
    chapterOf: chapterOf,
    trainingLevel: trainingLevel,
    trainingEntry: trainingEntry,
    trainingLayout: trainingLayout,
    plantSpec: plantSpec,
    plantLevelStats: plantLevelStats,
    plantMaxLevel: plantMaxLevel,
    targetCounts: targetCounts,
    pawnAttackDirs: pawnAttackDirs,
    itemsForChapter: itemsForChapter,
    itemSpec: itemSpec,
    economyForChapter: economyForChapter,
    initialGold: initialGold,
    totalLevels: totalLevels,
    buildLevel: buildLevel,
    chapterConfig: chapterConfig,
    greedyGoldForZombie: greedyGoldForZombie
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.D = DATA;
  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
}(typeof window !== 'undefined' ? window : globalThis));
