// config.js — 数值策划配置：全部可调数值的唯一入口
// 直接改本文件里的数字并刷新 index.html 即可生效；文案 / 关卡布局 / 剧情在 js/data.js。
// 约定：血量 / 攻击以整数 ×10 存储（40 表示 4.0，35 表示 3.5），避免浮点累计误差。
// 本文件的开关游戏内没有修改入口。
(function (global) {
  'use strict';

  var CONFIG = {
    // ══════════ 玩法开关（游戏内无入口） ══════════
    // 被击败的植物变异：true 时，白方植物被僵尸击败（被僵尸攻击打死 / 被尸王处决）后，
    // 原地生成一只同兵种、同等级的僵尸；植物等级超过该类僵尸的最高形态时取最高形态。
    // 铲除、出售、象后坐坠亡不算被击败，不会变异；钢铁之臂保护的植物免疫伤害，也不会变异。
    DEFEATED_PLANT_MUTATES: false,

    // ══════════ 棋盘 ══════════
    BOARD: {
      SIZE: 8,              // 棋盘边长（8×8）
      PLANT_ROW_MIN: 1,     // 白方可布阵起始行（放王 / 种植物）
      PLANT_ROW_MAX: 4,     // 白方可布阵结束行
      PROMOTION_ROW: 8,     // 兵升变行（黑方底线）
      PAWN_PLANT_ROW: 2     // 兵只能种在此行
    },

    // ══════════ 通用规则常量 ══════════
    RULES: {
      GREEDY_KILL_GOLD: 25,               // 贪婪之瞳：非推车每击杀 1 只僵尸掉落的金币
      KNIGHT_TRAMPLE_ATTACK: 9990,        // 马 Lv4 践踏后本回合攻击力（999，×10 存储）
      QUEEN_BARRAGE_MIN_LEVEL: 2,         // 「后·弹幕」所需最低等级
      TIER2_IMMUNE_DAMAGE_MULTIPLIER: 10, // 二级僵尸首次受击免疫：单次伤害 > 最大生命 × 该倍数 时免疫失效
      ONLINE_PROBABILITY_CAP: 95          // 僵尸上线概率上限（%），其余为离线随机移动
    },

    // ══════════ 植物数值表（章节 → 兵种） ══════════
    // cost: 购买价格；maxCount: 场上数量上限；maxLevel: 满级；
    // upgradeEnergy: 升到下一级所需升级能量（长度 = maxLevel - 1）；
    // attackByLevel / hpByLevel: Lv1..满级 的逐级攻击 / 血量（×10 存储）；
    // targets: Lv1..满级 单次攻击可命中的目标数（99 = 整条穿透不限）。
    PLANTS: {
      1: {
        PAWN:   { cost: 100, maxCount: 8, maxLevel: 4, upgradeEnergy: [1, 2, 3], attackByLevel: [10, 20, 30, 30],  hpByLevel: [10, 20, 30, 30],  targets: [1, 2, 3, 3] },
        KNIGHT: { cost: 250, maxCount: 2, maxLevel: 4, upgradeEnergy: [3, 3, 3], attackByLevel: [40, 50, 60, 70],  hpByLevel: [40, 50, 60, 70],  targets: [1, 1, 1, 1] },
        BISHOP: { cost: 300, maxCount: 2, maxLevel: 4, upgradeEnergy: [4, 4, 4], attackByLevel: [40, 50, 60, 60],  hpByLevel: [40, 50, 60, 60],  targets: [1, 2, 3, 3] },
        ROOK:   { cost: 500, maxCount: 2, maxLevel: 4, upgradeEnergy: [5, 5, 5], attackByLevel: [50, 60, 70, 70],  hpByLevel: [50, 60, 70, 70],  targets: [1, 2, 3, 3] },
        QUEEN:  { cost: 900, maxCount: 1, maxLevel: 2, upgradeEnergy: [9],       attackByLevel: [100, 100],        hpByLevel: [90, 90],          targets: [1, 1] },
        KING:   { cost: 0,   maxCount: 1, maxLevel: 1, upgradeEnergy: [],        attackByLevel: [0],               hpByLevel: [0],               targets: [0] }
      },
      2: {
        PAWN:   { cost: 150, maxCount: 8, maxLevel: 4, upgradeEnergy: [2, 2, 2], attackByLevel: [20, 20, 30, 30],  hpByLevel: [10, 20, 40, 40],  targets: [1, 2, 3, 3] },
        KNIGHT: { cost: 250, maxCount: 2, maxLevel: 4, upgradeEnergy: [4, 4, 4], attackByLevel: [40, 50, 60, 70],  hpByLevel: [40, 50, 60, 70],  targets: [1, 1, 1, 1] },
        BISHOP: { cost: 350, maxCount: 2, maxLevel: 4, upgradeEnergy: [4, 4, 4], attackByLevel: [40, 45, 45, 55],  hpByLevel: [40, 40, 50, 50],  targets: [1, 99, 99, 99] },
        ROOK:   { cost: 450, maxCount: 2, maxLevel: 4, upgradeEnergy: [6, 6, 6], attackByLevel: [70, 70, 80, 85],  hpByLevel: [45, 50, 60, 75],  targets: [1, 1, 1, 1] },
        QUEEN:  { cost: 850, maxCount: 1, maxLevel: 3, upgradeEnergy: [8, 8],    attackByLevel: [90, 90, 120],     hpByLevel: [90, 90, 100],     targets: [1, 2, 2] },
        KING:   { cost: 0,   maxCount: 1, maxLevel: 4, upgradeEnergy: [2, 2, 2], attackByLevel: [20, 30, 50, 50],  hpByLevel: [10, 20, 30, 30],  targets: [1, 1, 1, 1] }
      }
    },

    // ══════════ 僵尸数值表（章节 → 兵种） ══════════
    // attack / hp ×10 存储；iqBase: 上线智商(%)；iqPrestige: 威望智商(%)（存活且威望更高的僵尸为其叠加）；
    // rank: 行动顺序（数字小先动）；level: 阶级（2 = 二级免疫并击退；0 = 特殊僵尸不参与免疫）。
    ZOMBIES: {
      1: {
        ZOMBIE_PAWN:   { attack: 10,  hp: 10,  iqBase: 0,  iqPrestige: 0,  rank: 0, level: 1 },
        ZOMBIE_PAWN2:  { attack: 10,  hp: 10,  iqBase: 0,  iqPrestige: 0,  rank: 1, level: 2 },
        ZOMBIE_KNIGHT: { attack: 30,  hp: 35,  iqBase: 30, iqPrestige: 20, rank: 2, level: 1 },
        ZOMBIE_BISHOP: { attack: 35,  hp: 40,  iqBase: 40, iqPrestige: 30, rank: 3, level: 1 },
        ZOMBIE_ROOK:   { attack: 50,  hp: 50,  iqBase: 60, iqPrestige: 50, rank: 4, level: 1 },
        ZOMBIE_QUEEN:  { attack: 100, hp: 90,  iqBase: 80, iqPrestige: 70, rank: 5, level: 1 },
        ZOMBIE_KING:   { attack: 0,   hp: 400, iqBase: 90, iqPrestige: 80, rank: 6, level: 1 }
      },
      2: {
        ZOMBIE_CREW:    { attack: 10,  hp: 20,  iqBase: 5,  iqPrestige: 5,  rank: 0, level: 1 },
        ZOMBIE_CREW2:   { attack: 20,  hp: 35,  iqBase: 5,  iqPrestige: 5,  rank: 1, level: 2 },
        ZOMBIE_SABER:   { attack: 30,  hp: 35,  iqBase: 20, iqPrestige: 20, rank: 2, level: 1 },
        ZOMBIE_SABER2:  { attack: 40,  hp: 45,  iqBase: 20, iqPrestige: 20, rank: 3, level: 2 },
        ZOMBIE_GUNNER:  { attack: 35,  hp: 40,  iqBase: 25, iqPrestige: 25, rank: 4, level: 1 },
        ZOMBIE_GUNNER2: { attack: 50,  hp: 50,  iqBase: 25, iqPrestige: 25, rank: 5, level: 2 },
        ZOMBIE_GUARD:   { attack: 50,  hp: 45,  iqBase: 50, iqPrestige: 50, rank: 6, level: 1 },
        ZOMBIE_GUARD2:  { attack: 70,  hp: 60,  iqBase: 50, iqPrestige: 50, rank: 7, level: 2 },
        ZOMBIE_QM:      { attack: 130, hp: 110, iqBase: 80, iqPrestige: 80, rank: 8, level: 0 },
        ZOMBIE_CAPTAIN: { attack: 200, hp: 900, iqBase: 90, iqPrestige: 90, rank: 9, level: 0 }
      }
    },

    // ══════════ 道具价格表（章节 → 道具） ══════════
    // cost: 购买价格；uses: 可用次数（不填 = 一次性 / 按道具逻辑）；
    // goldKills: 金铲可强杀次数。
    ITEMS: {
      1: {
        SUPER_POTION:     { cost: 900 },
        GOLD_GAINER:      { cost: 400 },
        GOLD_GAINER_PLUS: { cost: 800 },
        CART:             { cost: 500 },
        CART_X8:          { cost: 1000 },
        SHOVEL:           { cost: 0 },
        VAMPIRE_BOOK:     { cost: 1000 },
        GREEDY_EYE:       { cost: 1500 },
        TIME_BOMB:        { cost: 350 },
        QUEEN_BARRAGE:    { cost: 400 }
      },
      2: {
        SUPER_POTION:     { cost: 700 },
        GOLD_GAINER:      { cost: 550 },
        GOLD_GAINER_PLUS: { cost: 1000 },
        SHOVEL_WOOD:      { cost: 150, uses: 4 },
        SHOVEL_IRON:      { cost: 250, uses: 8 },
        SHOVEL_GOLD:      { cost: 600, uses: Infinity, goldKills: 2 },
        TRAP:             { cost: 200 },
        STEEL_ARM:        { cost: 250 },
        CART:             { cost: 200 },
        CART_X8:          { cost: 1000 },
        GREEDY_EYE:       { cost: 1500 },
        TIME_BOMB:        { cost: 350 },
        QUEEN_BARRAGE:    { cost: 400 }
      }
    },

    // ══════════ 通用经济 ══════════
    ECONOMY: {
      INITIAL_GOLD: 4000,               // 默认初始金币（章节可用 CHAPTER_ECONOMY 覆盖）
      ENERGY_PRICE_FLAT: 100,           // 购买 1 点升级能量的金币
      SELL_REFUND_RATIO: 0.5,           // 铲除 / 出售返还比例
      GOLD_GAINER_INCOME: 50,           // 金币人：每波结束 +金币
      GOLD_GAINER_PLUS_INCOME: 100,     // 金币人+：每波结束 +金币
      VAMPIRE_RATE_PER_LEVEL: 0.1,      // 吸血书：每级金币转化率（仅无尽模式）
      VAMPIRE_PRICE_GROWTH_BASE: 2,     // 吸血书：价格增长底数
      VAMPIRE_BOOK_MAX_LEVEL: 5,        // 吸血书：最高等级
      GOLD_GAINER_TOTAL_MAX: 1,         // 金币人 / 金币人+ 合计持有上限
      INITIAL_FREE_CART_X8: 1,          // 开局赠送的推车×8 次数
      DEBUG_GOLD_GRANT: 999999,         // 调试面板「加金币」金额
      SCORE_PER_LEVEL: 1000,            // 计分：每过一天
      SCORE_PER_KILL: 40,               // 计分：每击杀 1 只僵尸
      SCORE_WIN_BONUS: 5000             // 计分：通关奖励
    },

    // ══════════ 各章覆盖：初始金币 / 章节专属经济 / Boss 数值 ══════════
    CHAPTER_ECONOMY: {
      1: {},
      2: {
        INITIAL_GOLD: 4300,
        STEEL_ARM_MAX: 2,       // 钢铁之臂场上上限
        BOSS_SUMMON_COST: 150,  // 船长每次召唤自损血量（= 1/6 最大生命，900 / 6）
        BOSS_SUMMON_WAVES: 6,   // 船长召唤波数
        BOSS_SUMMON_COUNT: 6,   // 每波召唤数量
        TRAP_BOSS_DAMAGE: 300   // 地板陷阱对船长的伤害（= 1/3 最大生命，900 / 3）
      }
    },

    // ══════════ 第二章 Boss（僵尸船长） ══════════
    BOSS_CH2: {
      // 每次召唤从袋中洗牌后取前 BOSS_SUMMON_COUNT 只
      SUMMON_BAG: { ZOMBIE_CREW2: 8, ZOMBIE_SABER2: 2, ZOMBIE_GUNNER2: 2, ZOMBIE_GUARD2: 2, ZOMBIE_QM: 1 },
      // 6 波结束后变身：在 TRANSFORM_ROWS 行的空格依次生成
      TRANSFORM_ROWS: [6, 7, 8],
      TRANSFORM_SPAWN: { ZOMBIE_CREW2: 8, ZOMBIE_SABER2: 1, ZOMBIE_GUNNER2: 1 }
    },

    // ══════════ 训练场（5 关新手教程）补贴 ══════════
    TRAINING: {
      INITIAL_GOLD: 10000,
      LESSON_GOLD: { 1: 10000, 2: 10000, 3: 10000, 4: 7600, 5: 6450 }
    }
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.CONFIG = CONFIG;
  if (typeof module !== 'undefined' && module.exports) module.exports = CONFIG;
}(typeof window !== 'undefined' ? window : globalThis));
