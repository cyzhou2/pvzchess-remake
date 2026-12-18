// chapter2.test.cjs — 第二章（激情轮船）领域规则测试
'use strict';

const test = require('node:test');
const assert = require('node:assert');

const D = require('../js/data.js');
const B = require('../js/board.js');
const R = require('../js/rules.js');
const C = require('../js/combat.js');
const AI = require('../js/ai.js');
const U = require('../js/upgrades.js');
const P = require('../js/promotion.js');
const SH = require('../js/shop.js');
const ST = require('../js/state.js');
const PROG = require('../js/progression.js');
const STORE = require('../js/storage.js');
const BOSS = require('../js/boss.js');

const K = D.KIND;

function ch2State(level) {
  B.resetPieceIdCounter();
  return {
    mode: D.MODE.CLASSIC,
    chapter: 2,
    level: level || 1,
    wave: level || 1,
    phase: D.PHASE.PLACEMENT,
    gold: D.initialGold(2),
    board: B.createBoard(),
    species: U.createSpeciesLevels(2),
    ownedItems: ST.createOwnedItems(2),
    chapterState: ST.createChapterState(2),
    preChoice: null,
    firstStrikeActive: false,
    playerActed: false,
    result: null,
    stats: { kills: 0 },
    log: []
  };
}

function put(s, kind, row, col, opts) {
  const p = B.createPiece(Object.assign({ kind, row, col, chapter: 2 }, opts || {}));
  B.setCell(s.board, row, col, p);
  return p;
}

function throwsReason(fn, reason) {
  assert.throws(fn, (err) => !!err && err.reason === reason);
}

const fixedRand = (v) => () => v;

// —— 配置 ——
test('第二章无需通关第一章即可挑战，后续章节仍按上一章解锁', () => {
  assert.strictEqual(STORE.isChapterUnlocked({ chaptersCleared: {} }, 1), true);
  assert.strictEqual(STORE.isChapterUnlocked({ chaptersCleared: {} }, 2), true);
  assert.strictEqual(STORE.isChapterUnlocked({ chaptersCleared: {} }, 3), false);
  assert.strictEqual(STORE.isChapterUnlocked({ chaptersCleared: { 2: true } }, 3), true);
});

test('第二章配置：4300 金币、20 天、植物数值与目标数', () => {
  assert.strictEqual(D.initialGold(2), 4300);
  assert.strictEqual(D.totalLevels(2), 20);
  assert.strictEqual(D.CH2_PLANTS[K.PAWN].cost, 150);
  assert.strictEqual(D.CH2_PLANTS[K.KNIGHT].cost, 250);
  assert.strictEqual(D.CH2_PLANTS[K.BISHOP].cost, 350);
  assert.strictEqual(D.CH2_PLANTS[K.ROOK].cost, 450);
  assert.strictEqual(D.CH2_PLANTS[K.QUEEN].cost, 850);
  assert.strictEqual(D.CH2_PLANTS[K.KING].maxLevel, 4);
  assert.deepStrictEqual(
    [1, 2, 3, 4].map((lv) => D.plantLevelStats(2, K.PAWN, lv)),
    [{ attack: 20, hp: 10 }, { attack: 20, hp: 20 }, { attack: 30, hp: 40 }, { attack: 30, hp: 40 }]
  );
  assert.deepStrictEqual(
    [1, 2, 3, 4].map((lv) => D.plantLevelStats(2, K.KING, lv).hp),
    [10, 20, 30, 30]
  );
  assert.deepStrictEqual(D.targetCounts(2, K.PAWN), [1, 2, 3, 3]);
  assert.deepStrictEqual(D.targetCounts(2, K.KNIGHT), [1, 1, 1, 1]);
  assert.deepStrictEqual(D.pawnAttackDirs(2, 1), [[1, -1], [1, 0], [1, 1]]);
  assert.strictEqual(D.CH2_ECONOMY.TRAP_BOSS_DAMAGE, 300);
  assert.strictEqual(D.CH2_ECONOMY.BOSS_SUMMON_COST, 150);
  assert.strictEqual(D.ZOMBIES[K.ZOMBIE_CAPTAIN].hp, 900);
  assert.strictEqual(D.ZOMBIES[K.ZOMBIE_KING].hp, 400);
  assert.strictEqual(D.CH2_ECONOMY.STEEL_ARM_REFUND, undefined);
  assert.strictEqual(D.CH2_ITEMS.STEEL_ARM.cost, 250);
  assert.strictEqual(D.CH2_ITEMS.SUPER_POTION.cost, 700);
  assert.ok(D.itemsForChapter(2).SHOVEL_GOLD);
  assert.strictEqual(D.itemsForChapter(2).VAMPIRE_BOOK, undefined);
});

// —— 布局 ——
test('第二章第 1-10 天棋子布局', () => {
  const layout = (level) => D.buildLevel(2, level, fixedRand(0));

  const d1 = layout(1);
  assert.strictEqual(d1.length, 2);
  assert.ok(d1.every((z) => z.kind === K.ZOMBIE_CREW && z.row === 8));

  const d4 = layout(4);
  assert.strictEqual(d4.length, 8);
  assert.deepStrictEqual(d4.map((z) => z.col), [1, 2, 3, 4, 5, 6, 7, 8]);

  const d5 = layout(5);
  assert.strictEqual(d5.length, 9);
  assert.strictEqual(d5.filter((z) => z.kind === K.ZOMBIE_CREW && z.row === 7).length, 8);
  assert.deepStrictEqual(d5.find((z) => z.kind === K.ZOMBIE_SABER), { kind: K.ZOMBIE_SABER, row: 8, col: 2 });

  const d6 = layout(6);
  assert.strictEqual(d6.length, 10);
  assert.deepStrictEqual(d6.filter((z) => z.kind === K.ZOMBIE_SABER).map((z) => z.col), [2, 7]);

  const d7 = layout(7);
  assert.strictEqual(d7.length, 11);
  assert.deepStrictEqual(d7.filter((z) => z.kind === K.ZOMBIE_GUNNER), [{ kind: K.ZOMBIE_GUNNER, row: 8, col: 3 }]);

  const d8 = layout(8);
  assert.strictEqual(d8.length, 12);
  assert.deepStrictEqual(d8.filter((z) => z.kind === K.ZOMBIE_GUNNER).map((z) => z.col), [3, 6]);

  const d9 = layout(9);
  assert.strictEqual(d9.length, 13);
  assert.deepStrictEqual(d9.filter((z) => z.kind === K.ZOMBIE_GUARD), [{ kind: K.ZOMBIE_GUARD, row: 8, col: 1 }]);

  const d10 = layout(10);
  assert.strictEqual(d10.length, 15);
  assert.deepStrictEqual(d10.filter((z) => z.kind === K.ZOMBIE_GUARD).map((z) => z.col), [1, 8]);
  const qm = d10.find((z) => z.kind === K.ZOMBIE_QM);
  assert.deepStrictEqual({ row: qm.row, col: qm.col, canDive: qm.canDive }, { row: 8, col: 4, canDive: true });
});

test('第二章第 11-19 天复制 1-9 天且全部 L2；第 20 天仅船长 e8', () => {
  for (let level = 11; level <= 19; level += 1) {
    const tier2 = D.buildLevel(2, level, fixedRand(0));
    const base = D.buildLevel(2, level - 10, fixedRand(0));
    assert.strictEqual(tier2.length, base.length);
    assert.deepStrictEqual(
      tier2.map((z) => [z.row, z.col]),
      base.map((z) => [z.row, z.col])
    );
    assert.ok(tier2.every((z) => D.ZOMBIES[z.kind].level === 2));
  }
  const d20 = D.buildLevel(2, 20);
  assert.deepStrictEqual(d20, [{ kind: K.ZOMBIE_CAPTAIN, row: 8, col: 5 }]);

  B.resetPieceIdCounter();
  const s = ST.createGameState({ chapter: 2, level: 20 });
  assert.strictEqual(s.chapter, 2);
  assert.strictEqual(PROG.countZombies(s.board), 1);
  assert.ok(BOSS.findBoss(s.board));
  assert.deepStrictEqual(s.chapterState.boss, { wavesSummoned: 0, transformed: false });
});

// —— 商店 / 道具 ——
test('第二章种植：兵限第 2 行、价格 150、半价卖出', () => {
  const s = ch2State();
  throwsReason(() => SH.buyAndPlacePlant(s, K.PAWN, 3, 1), 'pawn_row_only');
  const pawn = SH.buyAndPlacePlant(s, K.PAWN, 2, 1);
  assert.strictEqual(s.gold, 4150);
  assert.strictEqual(pawn.maxHp, 10);
  assert.strictEqual(SH.sellPlant(s, 2, 1), 75);

  s.gold = 100000;
  SH.buyAndPlacePlant(s, K.KNIGHT, 2, 2);
  SH.buyAndPlacePlant(s, K.KNIGHT, 2, 3);
  throwsReason(() => SH.buyAndPlacePlant(s, K.KNIGHT, 3, 4), 'kind_max_count_reached');
});

test('第二章铲子：次数耗尽消失，金铲保留且可强杀 2 次', () => {
  const s = ch2State();
  s.gold = 100000;
  for (let col = 1; col <= 4; col += 1) SH.buyAndPlacePlant(s, K.PAWN, 2, col);
  SH.buyItem(s, 'SHOVEL_WOOD');
  assert.strictEqual(SH.activeShovel(s).usesLeft, 4);
  for (let col = 1; col <= 4; col += 1) {
    assert.strictEqual(SH.useShovelOnPlant(s, 2, col).refund, 75);
  }
  assert.strictEqual(SH.activeShovel(s), null);

  SH.buyItem(s, 'SHOVEL_GOLD');
  const saber = put(s, K.ZOMBIE_SABER, 8, 1);
  assert.strictEqual(SH.goldKillZombie(s, 8, 1).goldKills, 1);
  assert.strictEqual(B.getCell(s.board, 8, 1), null);
  put(s, K.ZOMBIE_QM, 8, 3);
  throwsReason(() => SH.goldKillZombie(s, 8, 3), 'gold_kill_forbidden');
  put(s, K.ZOMBIE_CAPTAIN, 8, 4);
  throwsReason(() => SH.goldKillZombie(s, 8, 4), 'gold_kill_forbidden');
  const gunner = put(s, K.ZOMBIE_GUNNER, 8, 2);
  assert.strictEqual(SH.goldKillZombie(s, 8, 2).goldKills, 0);
  put(s, K.ZOMBIE_CREW, 8, 5);
  throwsReason(() => SH.goldKillZombie(s, 8, 5), 'gold_kill_unavailable');
  assert.ok(SH.activeShovel(s));
  assert.strictEqual(saber.kind, K.ZOMBIE_SABER);
  assert.strictEqual(gunner.kind, K.ZOMBIE_GUNNER);

  SH.buyAndPlacePlant(s, K.PAWN, 2, 1);
  SH.useShovelOnPlant(s, 2, 1);
  assert.ok(SH.activeShovel(s));
});

test('第二章钢铁之臂：最多 2 个、王后不可、铲除不退还装备费', () => {
  const s = ch2State();
  s.gold = 100000;
  const pawn1 = SH.buyAndPlacePlant(s, K.PAWN, 2, 1);
  const pawn2 = SH.buyAndPlacePlant(s, K.PAWN, 2, 2);
  SH.buyAndPlacePlant(s, K.PAWN, 2, 3);
  const king = ST.placeKing(s, 1, 1);
  const queen = SH.buyAndPlacePlant(s, K.QUEEN, 2, 4);

  throwsReason(() => SH.buyItem(s, 'STEEL_ARM', { row: 1, col: 1 }), 'steel_arm_invalid_target');
  throwsReason(() => SH.buyItem(s, 'STEEL_ARM', { row: 2, col: 4 }), 'steel_arm_invalid_target');
  throwsReason(() => SH.buyItem(s, 'STEEL_ARM', { row: 3, col: 3 }), 'steel_arm_invalid_target');

  SH.buyItem(s, 'STEEL_ARM', { row: 2, col: 1 });
  assert.ok(pawn1.armored);
  SH.relocatePlant(s, { row: 2, col: 1 }, { row: 2, col: 5 });
  assert.ok(pawn1.armored);
  assert.deepStrictEqual(R.playerLegalMoves(pawn1, s.board, 4, 2), []);

  SH.buyItem(s, 'STEEL_ARM', { row: 2, col: 2 });
  assert.strictEqual(SH.steelArmCount(s), 2);
  throwsReason(() => SH.buyItem(s, 'STEEL_ARM', { row: 2, col: 3 }), 'steel_arm_limit');

  const refund = SH.sellPlant(s, 2, 5);
  assert.strictEqual(refund, 75);
  assert.strictEqual(SH.steelArmCount(s), 1);
  assert.strictEqual(king.kind, K.KING);
  assert.strictEqual(queen.kind, K.QUEEN);
  assert.strictEqual(pawn2.armored, true);
});

test('第二章陷阱：点选 / 拖到全盘空格购买、最多 1 个、踩中即死、船长 -30', () => {
  const s = ch2State();
  s.gold = 100000;
  put(s, K.ZOMBIE_CREW, 6, 1);
  put(s, K.PAWN, 2, 1);
  throwsReason(() => SH.buyItem(s, 'TRAP'), 'trap_cell_invalid');
  throwsReason(() => SH.buyItem(s, 'TRAP', { row: 6, col: 1 }), 'trap_cell_invalid');
  throwsReason(() => SH.buyItem(s, 'TRAP', { row: 2, col: 1 }), 'trap_cell_invalid');
  throwsReason(() => SH.buyItem(s, 'TRAP', { row: 9, col: 1 }), 'trap_cell_invalid');
  assert.strictEqual(s.chapterState.trap, null);
  assert.strictEqual(s.gold, 100000);

  const res = SH.buyItem(s, 'TRAP', { row: 3, col: 4 });
  assert.strictEqual(res.price, 200);
  assert.deepStrictEqual(res.trap, { row: 3, col: 4 });
  assert.deepStrictEqual(s.chapterState.trap, { row: 3, col: 4 });
  assert.strictEqual(s.gold, 99800);
  assert.strictEqual(SH.trapAt(s, 3, 4), true);
  assert.strictEqual(SH.trapAt(s, 3, 3), false);
  throwsReason(() => SH.buyItem(s, 'TRAP', { row: 7, col: 7 }), 'trap_already_active');
  assert.strictEqual(s.gold, 99800);

  const crew = put(s, K.ZOMBIE_CREW, 3, 4);
  const trip = BOSS.triggerTrapOnZombie(s, crew);
  assert.strictEqual(trip.action, 'trap');
  assert.strictEqual(s.chapterState.trap, null);
  assert.strictEqual(s.stats.kills, 1);
  assert.strictEqual(B.getCell(s.board, 3, 4), null);

  // 全盘 1–8 行任意空格都可布置：第 1 行、第 8 行
  SH.buyItem(s, 'TRAP', { row: 1, col: 8 });
  assert.deepStrictEqual(s.chapterState.trap, { row: 1, col: 8 });
  BOSS.triggerTrapOnZombie(s, put(s, K.ZOMBIE_CREW, 1, 8));
  assert.strictEqual(s.chapterState.trap, null);
  SH.buyItem(s, 'TRAP', { row: 8, col: 8 });
  assert.deepStrictEqual(s.chapterState.trap, { row: 8, col: 8 });

  // 第 20 天：船长所在格不能买陷阱；已在船长脚下的陷阱 -30 血（1/3 最大生命）、随后变身判定
  const bossState = ch2State(20);
  BOSS.initForLevel(bossState);
  const boss = put(bossState, K.ZOMBIE_CAPTAIN, 8, 5);
  throwsReason(() => SH.buyItem(bossState, 'TRAP', { row: 8, col: 5 }), 'trap_cell_invalid');
  assert.strictEqual(bossState.chapterState.trap, null);
  bossState.chapterState.trap = { row: 8, col: 5 };
  const trapBoss = BOSS.triggerTrapOnZombie(bossState, boss);
  assert.strictEqual(trapBoss.action, 'trap_boss');
  assert.strictEqual(trapBoss.damage, 300);
  assert.strictEqual(boss.hp, 600);
  assert.strictEqual(bossState.chapterState.trap, null);

  bossState.chapterState.trap = { row: 8, col: 5 };
  boss.hp = 300;
  const trapTransform = BOSS.triggerTrapOnZombie(bossState, boss);
  assert.strictEqual(trapTransform.transformed, true);
  assert.ok(trapTransform.transformEvent);
  assert.strictEqual(BOSS.findBoss(bossState.board), null);
  assert.strictEqual(BOSS.countNonBossZombies(bossState), 10);
});

test('第二章陷阱：已有陷阱的格子不能种植 / 移动 / 升变落子', () => {
  const s = ch2State();
  s.gold = 100000;
  s.chapterState.trap = { row: 2, col: 2 };
  throwsReason(() => SH.buyAndPlacePlant(s, K.PAWN, 2, 2), 'trap_cell_blocked');
  throwsReason(() => SH.buyAndPlacePlant(s, K.KNIGHT, 2, 2), 'trap_cell_blocked');
  assert.strictEqual(s.gold, 100000);
  assert.strictEqual(B.getCell(s.board, 2, 2), null);

  const knight = put(s, K.KNIGHT, 3, 3);
  throwsReason(() => SH.relocatePlant(s, { row: 3, col: 3 }, { row: 2, col: 2 }), 'trap_cell_blocked');
  assert.strictEqual(B.getCell(s.board, 3, 3), knight);
  assert.strictEqual(B.getCell(s.board, 2, 2), null);
  assert.deepStrictEqual(s.chapterState.trap, { row: 2, col: 2 });

  const s2 = ch2State();
  ST.placeKing(s2, 1, 1);
  s2.chapterState.trap = { row: 3, col: 3 };
  const pawn = put(s2, K.PAWN, 8, 1, { level: 4 });
  throwsReason(() => PROG.finishPromotion(s2, pawn, K.KNIGHT, { row: 3, col: 3 }), 'trap_cell_blocked');
  assert.strictEqual(B.getCell(s2.board, 8, 1), pawn);
  assert.strictEqual(B.getCell(s2.board, 3, 3), null);
  assert.deepStrictEqual(s2.chapterState.trap, { row: 3, col: 3 });
});

test('第二章陷阱友伤：植物移动踩中陷阱被处决（马 / 到第 8 行的兵不升变）', () => {
  const s = ch2State();
  ST.placeKing(s, 1, 1);
  s.species.level[K.KNIGHT] = 2;
  const knight = put(s, K.KNIGHT, 4, 4, { level: 2 });
  put(s, K.ZOMBIE_CREW, 8, 8);
  s.chapterState.trap = { row: 3, col: 6 };
  s.phase = D.PHASE.PLAYER_TURN;
  s.playerActed = false;
  const res = PROG.playerMoveAction(s, { row: 4, col: 4 }, { row: 3, col: 6 });
  assert.deepStrictEqual(res, {
    needsPromotion: null,
    ended: false,
    timePaused: false,
    trapAlly: { action: 'trap_ally', kind: K.KNIGHT, at: { row: 3, col: 6 } }
  });
  assert.strictEqual(B.getCell(s.board, 4, 4), null);
  assert.strictEqual(B.getCell(s.board, 3, 6), null);
  assert.strictEqual(knight.row, 3);
  assert.strictEqual(s.chapterState.trap, null);
  assert.strictEqual(s.stats.kills, 0);
  assert.strictEqual(s.phase, D.PHASE.ZOMBIE_TURN);

  const s2 = ch2State();
  ST.placeKing(s2, 1, 1);
  s2.species.level[K.PAWN] = 4;
  const pawn = put(s2, K.PAWN, 7, 3, { level: 4 });
  put(s2, K.ZOMBIE_CREW, 6, 8);
  s2.chapterState.trap = { row: 8, col: 3 };
  s2.phase = D.PHASE.PLAYER_TURN;
  s2.playerActed = false;
  const res2 = PROG.playerMoveAction(s2, { row: 7, col: 3 }, { row: 8, col: 3 });
  assert.strictEqual(res2.needsPromotion, null);
  assert.deepStrictEqual(res2.trapAlly, { action: 'trap_ally', kind: K.PAWN, at: { row: 8, col: 3 } });
  assert.strictEqual(res2.ended, false);
  assert.strictEqual(B.getCell(s2.board, 8, 3), null);
  assert.strictEqual(pawn.row, 8);
  assert.strictEqual(s2.chapterState.trap, null);
  assert.strictEqual(BOSS.countNonBossZombies(s2), 1);
  assert.strictEqual(s2.phase, D.PHASE.ZOMBIE_TURN);
});

test('第二章陷阱友伤：象后坐落到陷阱格被处决，攻击本身照常结算', () => {
  const s = ch2State();
  ST.placeKing(s, 1, 1);
  const bishop = put(s, K.BISHOP, 4, 4);
  const guard = put(s, K.ZOMBIE_GUARD, 6, 6);
  s.chapterState.trap = { row: 3, col: 3 };
  s.phase = D.PHASE.PLAYER_TURN;
  s.playerActed = false;
  const res = PROG.playerAttackAction(s, { row: 4, col: 4 }, [{ row: 6, col: 6 }]);
  assert.deepStrictEqual(res.trapAlly, { action: 'trap_ally', kind: K.BISHOP, at: { row: 3, col: 3 } });
  assert.strictEqual(res.killed.length, 0);
  assert.strictEqual(res.ended, false);
  assert.strictEqual(res.extraTurn, false);
  assert.strictEqual(guard.hp, 5);
  assert.ok(res.events.some((e) => e.type === 'recoil_move' && e.to.row === 3 && e.to.col === 3));
  assert.strictEqual(B.getCell(s.board, 4, 4), null);
  assert.strictEqual(B.getCell(s.board, 3, 3), null);
  assert.strictEqual(bishop.row, 3);
  assert.strictEqual(bishop.col, 3);
  assert.strictEqual(s.chapterState.trap, null);
  assert.strictEqual(s.phase, D.PHASE.ZOMBIE_TURN);
});

test('第二章陷阱跨天保留：第 19 天放在 e8，第 20 天船长现身立即受 1/3 伤害', () => {
  const s = ch2State(19);
  ST.placeKing(s, 1, 1);
  s.chapterState.trap = { row: 8, col: 5 };
  s.phase = D.PHASE.WON;
  s.result = 'WAVE_CLEARED';
  PROG.advanceToNextLevel(s);
  assert.strictEqual(s.level, 20);
  const boss = BOSS.findBoss(s.board);
  assert.ok(boss);
  assert.deepStrictEqual({ row: boss.row, col: boss.col }, { row: 8, col: 5 });
  assert.strictEqual(boss.hp, 600);
  assert.strictEqual(s.chapterState.trap, null);
  assert.deepStrictEqual(s.chapterState.boss, { wavesSummoned: 0, transformed: false });
});

test('第二章金币人、满级药水（可对王）', () => {
  const s = ch2State();
  s.gold = 10000;
  SH.buyItem(s, 'GOLD_GAINER');
  throwsReason(() => SH.buyItem(s, 'GOLD_GAINER_PLUS'), 'gold_gainer_already_owned');
  const before = s.gold;
  assert.strictEqual(SH.collectWaveIncome(s), 50);
  assert.strictEqual(s.gold, before + 50);

  SH.buyItem(s, 'SUPER_POTION', K.KING);
  assert.strictEqual(s.species.level[K.KING], 4);
  throwsReason(() => SH.buyItem(s, 'SUPER_POTION', K.KING), 'max_level_reached');
  SH.buyItem(s, 'SUPER_POTION', K.PAWN);
  assert.strictEqual(s.species.level[K.PAWN], 4);
});

test('第二章小推车：第 20 天禁单列；×8 首辆免费触发变身，第二辆清场', () => {
  const s = ch2State(20);
  BOSS.initForLevel(s);
  put(s, K.ZOMBIE_CAPTAIN, 8, 5);
  put(s, K.ZOMBIE_CREW2, 8, 1);
  put(s, K.ZOMBIE_SABER2, 7, 2);
  s.gold = 4300;

  throwsReason(() => SH.buyItem(s, 'CART', { col: 1 }), 'cart_disabled_boss');

  const first = SH.buyItem(s, 'CART_X8');
  assert.strictEqual(first.price, 0);
  assert.ok(first.bossTransform);
  assert.strictEqual(BOSS.findBoss(s.board), null);
  assert.strictEqual(PROG.countZombies(s.board), 10);
  assert.strictEqual(s.ownedItems.FREE_CART_X8, 0);

  const second = SH.buyItem(s, 'CART_X8');
  assert.strictEqual(second.price, 1000);
  assert.strictEqual(PROG.countZombies(s.board), 0);
  assert.strictEqual(s.gold, 3300);
});

// —— 植物攻击 ——
test('第二章兵：目标数 1/2/3，L4 可前移一格', () => {
  const s = ch2State();
  const pawn = put(s, K.PAWN, 2, 4, { level: 2 });
  put(s, K.ZOMBIE_CREW, 3, 3);
  put(s, K.ZOMBIE_CREW, 3, 5);
  const targets = R.playerAttackTargets(pawn, s.board, 2, 2);
  assert.strictEqual(targets.length, 2);
  const res = C.playerAttack(s.board, pawn, 2, targets, { chapter: 2 });
  assert.strictEqual(res.killed.length, 2);

  const s2 = ch2State();
  const pawn1 = put(s2, K.PAWN, 2, 4);
  put(s2, K.ZOMBIE_CREW, 3, 3);
  put(s2, K.ZOMBIE_CREW, 3, 5);
  throwsReason(() => C.playerAttack(s2.board, pawn1, 1, [{ row: 3, col: 3 }, { row: 3, col: 5 }], { chapter: 2 }), 'invalid_target_count');

  const s3 = ch2State();
  const pawn4 = put(s3, K.PAWN, 2, 4, { level: 4 });
  assert.deepStrictEqual(R.playerLegalMoves(pawn4, s3.board, 4, 2), [
    { row: 3, col: 4 },
    { row: 4, col: 4 }
  ]);
  assert.strictEqual(s3.species.level[K.PAWN], 1);
});

test('第二章象：L1 射线穿透且反冲，L2 穿透/近战无反冲，L3 四向齐射', () => {
  const s = ch2State();
  const bishop1 = put(s, K.BISHOP, 4, 4);
  put(s, K.ZOMBIE_CREW, 5, 5);
  put(s, K.ZOMBIE_CREW, 6, 6);
  assert.strictEqual(R.playerAttackTargets(bishop1, s.board, 1, 2).length, 2);
  const r1 = C.playerAttack(s.board, bishop1, 1, [{ row: 5, col: 5 }], { chapter: 2 });
  assert.strictEqual(r1.killed.length, 2);
  assert.strictEqual(B.getCell(s.board, 6, 6), null);
  assert.ok(r1.events.some((e) => e.type === 'beam' && e.mode === 'bishop'));
  assert.deepStrictEqual({ row: bishop1.row, col: bishop1.col }, { row: 3, col: 3 });

  const s2 = ch2State();
  const bishop2 = put(s2, K.BISHOP, 2, 2);
  put(s2, K.ZOMBIE_CREW, 3, 3);
  put(s2, K.ZOMBIE_CREW, 4, 4);
  put(s2, K.ZOMBIE_CREW, 5, 5);
  const r2 = C.playerAttack(s2.board, bishop2, 2, [{ row: 3, col: 3 }], { chapter: 2 });
  assert.strictEqual(r2.killed.length, 3);
  assert.deepStrictEqual({ row: bishop2.row, col: bishop2.col }, { row: 1, col: 1 });
  assert.ok(r2.events.some((e) => e.type === 'beam' && e.mode === 'bishop'));

  const s3 = ch2State();
  const bishopM = put(s3, K.BISHOP, 2, 2);
  put(s3, K.ZOMBIE_CREW, 2, 3);
  const r3 = C.playerAttack(s3.board, bishopM, 2, [{ row: 2, col: 3 }], { chapter: 2 });
  assert.strictEqual(r3.killed.length, 1);
  assert.deepStrictEqual({ row: bishopM.row, col: bishopM.col }, { row: 2, col: 2 });

  const s4 = ch2State();
  const bishop3 = put(s4, K.BISHOP, 4, 4);
  [[3, 3], [3, 5], [5, 3], [5, 5]].forEach(([row, col]) => put(s4, K.ZOMBIE_CREW, row, col));
  const r4 = C.playerAttack(s4.board, bishop3, 3, [], { mode: 'volley' });
  assert.strictEqual(r4.killed.length, 4);
  assert.deepStrictEqual({ row: bishop3.row, col: bishop3.col }, { row: 4, col: 4 });
  throwsReason(() => C.playerAttack(s4.board, bishop3, 2, [], { mode: 'volley' }), 'no_target');

  const s5 = ch2State();
  const bishopEdge = put(s5, K.BISHOP, 1, 1);
  put(s5, K.ZOMBIE_CREW, 2, 2);
  const r5 = C.playerAttack(s5.board, bishopEdge, 1, [{ row: 2, col: 2 }], { chapter: 2 });
  assert.strictEqual(r5.lost.length, 1);
  assert.strictEqual(B.getCell(s5.board, 1, 1), null);
});

test('第二章车：L2 穿透子弹，L3 冲撞一次（路径 2 倍/终点 1 倍）', () => {
  const s = ch2State();
  const rook2 = put(s, K.ROOK, 2, 1);
  put(s, K.ZOMBIE_CREW, 2, 4);
  put(s, K.ZOMBIE_GUARD, 2, 8);
  const r2 = C.playerAttack(s.board, rook2, 2, [{ row: 2, col: 4 }], { chapter: 2 });
  assert.strictEqual(r2.events.some((e) => e.type === 'charge'), false);
  const bullet = r2.events.find((e) => e.type === 'bullet');
  assert.deepStrictEqual(bullet.hits.map((h) => h.damage), [70, 70]);
  assert.strictEqual(r2.killed.length, 2);

  const s2 = ch2State();
  const rook3 = put(s2, K.ROOK, 2, 1);
  put(s2, K.ZOMBIE_CREW, 2, 4);
  put(s2, K.ZOMBIE_GUARD, 2, 8);
  const r3 = C.playerAttack(s2.board, rook3, 3, [{ row: 2, col: 4 }], { chapter: 2 });
  const charge3 = r3.events.find((e) => e.type === 'charge');
  assert.strictEqual(charge3.charges, 1);
  assert.deepStrictEqual(charge3.hits.map((h) => h.damage), [160, 80]);
  assert.deepStrictEqual(charge3.hits.map((h) => h.endpoint), [false, true]);
  assert.strictEqual(r3.killed.length, 2);

  const s3 = ch2State();
  const rook4 = put(s3, K.ROOK, 2, 1);
  put(s3, K.ZOMBIE_CREW, 2, 4);
  put(s3, K.ZOMBIE_GUARD, 2, 8);
  const r4 = C.playerAttack(s3.board, rook4, 4, [{ row: 2, col: 4 }], { chapter: 2 });
  const charge4 = r4.events.find((e) => e.type === 'charge');
  assert.strictEqual(charge4.charges, 1);
  assert.deepStrictEqual(charge4.hits.map((h) => h.damage), [170, 85]);
  assert.strictEqual(r4.killed.length, 2);
});

test('第二章全部二级僵尸：首击免疫并沿受击方向击退一格、降级；盾破后再打正常结算', () => {
  const kinds = [
    [K.ZOMBIE_CREW2, K.ZOMBIE_CREW],
    [K.ZOMBIE_SABER2, K.ZOMBIE_SABER],
    [K.ZOMBIE_GUNNER2, K.ZOMBIE_GUNNER],
    [K.ZOMBIE_GUARD2, K.ZOMBIE_GUARD]
  ];
  kinds.forEach(([kind2, base]) => {
    const s = ch2State();
    const rook = put(s, K.ROOK, 4, 1);
    const z = put(s, kind2, 4, 5);
    const hp = z.hp;
    const res = C.playerAttack(s.board, rook, 2, [{ row: 4, col: 5 }], { chapter: 2 });
    assert.strictEqual(res.killed.length, 0, kind2);
    assert.strictEqual(res.knocked.length, 1, kind2);
    const kb = res.events.find((e) => e.type === 'knockback');
    assert.strictEqual(kb.immune, true);
    assert.deepStrictEqual(kb.dir, { dr: 0, dc: 1 });
    assert.strictEqual(B.getCell(s.board, 4, 6), z);
    assert.strictEqual(z.kind, base);
    assert.strictEqual(z.hp, hp);

    const res2 = C.playerAttack(s.board, rook, 2, [{ row: 4, col: 6 }], { chapter: 2 });
    assert.strictEqual(res2.killed.length, 1);
    assert.strictEqual(B.getCell(s.board, 4, 6), null);
  });
});

test('第二章车对二级僵尸：子弹/冲撞各只结算一次伤害，满血二级僵尸不会被秒', () => {
  const s = ch2State();
  const rook2 = put(s, K.ROOK, 4, 1);
  const crew2 = put(s, K.ZOMBIE_CREW2, 4, 4);
  const guard2 = put(s, K.ZOMBIE_GUARD2, 4, 7);
  const r2 = C.playerAttack(s.board, rook2, 2, [{ row: 4, col: 4 }], { chapter: 2 });
  assert.strictEqual(r2.killed.length, 0);
  const kb2 = r2.events.filter((e) => e.type === 'knockback');
  assert.deepStrictEqual(kb2.map((e) => e.step), [3, 6]);
  const bullet2 = r2.events.find((e) => e.type === 'bullet');
  assert.deepStrictEqual(bullet2.hits, []);
  assert.strictEqual(crew2.kind, K.ZOMBIE_CREW);
  assert.deepStrictEqual({ row: crew2.row, col: crew2.col }, { row: 4, col: 5 });
  assert.strictEqual(guard2.kind, K.ZOMBIE_GUARD);
  assert.deepStrictEqual({ row: guard2.row, col: guard2.col }, { row: 4, col: 8 });

  const s2 = ch2State();
  const rook3 = put(s2, K.ROOK, 4, 1);
  const crew2b = put(s2, K.ZOMBIE_CREW2, 4, 4);
  const guard2b = put(s2, K.ZOMBIE_GUARD2, 4, 7);
  const r3 = C.playerAttack(s2.board, rook3, 3, [{ row: 4, col: 4 }], { chapter: 2 });
  const charge3 = r3.events.find((e) => e.type === 'charge');
  assert.strictEqual(charge3.charges, 1);
  assert.deepStrictEqual(charge3.hits, []);
  assert.strictEqual(r3.killed.length, 0);
  assert.strictEqual(r3.knocked.length, 2);
  assert.strictEqual(crew2b.kind, K.ZOMBIE_CREW);
  assert.strictEqual(crew2b.col, 5);
  assert.strictEqual(guard2b.kind, K.ZOMBIE_GUARD);
  assert.strictEqual(guard2b.col, 8);
});

test('第二章钢铁之臂仅本关生效：过关/跳关后全部失效', () => {
  const s = ch2State(1);
  s.gold = 100000;
  ST.placeKing(s, 1, 1);
  const pawn = SH.buyAndPlacePlant(s, K.PAWN, 2, 1);
  SH.buyItem(s, 'STEEL_ARM', { row: 2, col: 1 });
  assert.ok(pawn.armored);

  s.phase = D.PHASE.WON;
  s.result = 'WAVE_CLEARED';
  PROG.advanceToNextLevel(s);
  assert.strictEqual(s.level, 2);
  assert.strictEqual(pawn.armored, false);
  assert.strictEqual(SH.steelArmCount(s), 0);

  SH.buyItem(s, 'STEEL_ARM', { row: 2, col: 1 });
  assert.ok(pawn.armored);
  PROG.jumpToLevel(s, 5);
  assert.strictEqual(pawn.armored, false);
  assert.strictEqual(SH.steelArmCount(s), 0);
});

test('第二章后：正前方两格自动处决（点任意一格），L3 可移动', () => {
  const s = ch2State();
  const queen = put(s, K.QUEEN, 2, 4);
  put(s, K.ZOMBIE_CREW, 3, 4);
  put(s, K.ZOMBIE_GUARD2, 4, 4);
  const r1 = C.playerAttack(s.board, queen, 2, [{ row: 3, col: 4 }], { chapter: 2 });
  assert.strictEqual(r1.killed.length, 2);
  assert.strictEqual(r1.events.filter((e) => e.type === 'execute').length, 2);

  const s2 = ch2State();
  const queen2 = put(s2, K.QUEEN, 2, 4);
  put(s2, K.ZOMBIE_CREW, 3, 4);
  put(s2, K.ZOMBIE_GUARD2, 4, 4);
  const r2 = C.playerAttack(s2.board, queen2, 2, [{ row: 4, col: 4 }], { chapter: 2 });
  assert.strictEqual(r2.killed.length, 2);

  const s3 = ch2State();
  const queen3 = put(s3, K.QUEEN, 2, 4, { level: 3 });
  assert.strictEqual(R.playerLegalMoves(queen3, s3.board, 2, 2).length, 0);
  const moves = R.playerLegalMoves(queen3, s3.board, 3, 2);
  assert.ok(moves.length > 0);
  assert.ok(moves.every((m) => m.row >= 1 && m.row <= 4));
  assert.ok(moves.some((m) => m.row === 3 && m.col === 4));
});

test('第二章王：3×3 单体攻击、4 级移动、跨天回满血量', () => {
  const s = ch2State();
  const king = put(s, K.KING, 2, 2);
  put(s, K.ZOMBIE_CREW, 3, 3);
  const targets = R.playerAttackTargets(king, s.board, 1, 2);
  assert.ok(targets.some((t) => t.row === 3 && t.col === 3));
  const res = C.playerAttack(s.board, king, 1, [{ row: 3, col: 3 }], { chapter: 2 });
  assert.strictEqual(res.killed.length, 1);

  const s2 = ch2State();
  const king4 = put(s2, K.KING, 4, 4, { level: 4 });
  const moves = R.playerLegalMoves(king4, s2.board, 4, 2);
  assert.ok(moves.length > 0);
  assert.ok(moves.every((m) => m.row >= 1 && m.row <= 4));
  assert.ok(!moves.some((m) => m.row === 5));

  const s3 = ch2State(1);
  const kingLv2 = ST.placeKing(s3, 1, 1);
  s3.species.level[K.KING] = 2;
  kingLv2.hp = 5;
  s3.phase = D.PHASE.WON;
  s3.result = 'WAVE_CLEARED';
  const adv = PROG.advanceToNextLevel(s3);
  assert.strictEqual(adv.finished, false);
  assert.strictEqual(s3.level, 2);
  assert.strictEqual(kingLv2.maxHp, 20);
  assert.strictEqual(kingLv2.hp, 20);
});

// —— 僵尸 AI ——
test('第二章行动顺序、船员范围与智商威望', () => {
  assert.deepStrictEqual(AI.CH2_ORDER, [
    K.ZOMBIE_CREW, K.ZOMBIE_CREW2,
    K.ZOMBIE_SABER, K.ZOMBIE_SABER2,
    K.ZOMBIE_GUNNER, K.ZOMBIE_GUNNER2,
    K.ZOMBIE_GUARD, K.ZOMBIE_GUARD2,
    K.ZOMBIE_QM, K.ZOMBIE_CAPTAIN
  ]);
  const s = ch2State();
  const crew = put(s, K.ZOMBIE_CREW, 5, 4);
  assert.strictEqual(R.zombieMoves(crew, s.board).length, 3);
  const sRange = ch2State();
  const crewRange = put(sRange, K.ZOMBIE_CREW, 5, 4);
  [[4, 4], [4, 3], [4, 5], [5, 3], [5, 5]].forEach(([row, col]) => put(sRange, K.PAWN, row, col));
  assert.strictEqual(R.zombieAttacks(crewRange, sRange.board).length, 5);

  const crew2 = put(s, K.ZOMBIE_CREW2, 8, 1);
  assert.strictEqual(AI.onlineProbability(crew, s.board), 10);
  assert.strictEqual(AI.onlineProbability(crew2, s.board), 5);
  B.setCell(s.board, 8, 1, null);
  assert.strictEqual(AI.onlineProbability(crew, s.board), 5);
});

test('第二章刀手攻击或移动二选一；枪手在线跳过；警卫只走两步', () => {
  const s = ch2State();
  ST.placeKing(s, 1, 1);
  const saber = put(s, K.ZOMBIE_SABER, 6, 4);
  const saberEvents = AI.actZombieChapter2(s, saber, true, fixedRand(0));
  assert.strictEqual(saberEvents.length, 1);
  assert.strictEqual(saberEvents[0].action, 'move');

  const sAttack = ch2State();
  const plant = put(sAttack, K.PAWN, 5, 2);
  const saber2 = put(sAttack, K.ZOMBIE_SABER, 6, 4);
  const saberAttack = AI.actZombieChapter2(sAttack, saber2, true, fixedRand(0));
  assert.strictEqual(saberAttack.length, 1);
  assert.strictEqual(saberAttack[0].action, 'attack');
  assert.strictEqual(B.getCell(sAttack.board, 5, 2), null);
  assert.strictEqual(B.getCell(sAttack.board, 6, 4), saber2);
  assert.strictEqual(plant.hp <= 0, true);

  const s2 = ch2State();
  ST.placeKing(s2, 1, 2);
  const gunner = put(s2, K.ZOMBIE_GUNNER, 8, 1);
  assert.deepStrictEqual(AI.actZombieChapter2(s2, gunner, true, fixedRand(0)), [{ action: 'idle' }]);
  const gunnerMove = AI.actZombieChapter2(s2, gunner, false, fixedRand(0));
  assert.strictEqual(gunnerMove[0].action, 'move');

  const s3 = ch2State();
  ST.placeKing(s3, 1, 2);
  const guard = put(s3, K.ZOMBIE_GUARD, 8, 1);
  const guardEvents = AI.actZombieChapter2(s3, guard, true, fixedRand(0));
  assert.strictEqual(guardEvents.length, 2);
  assert.ok(guardEvents.every((e) => e.action === 'move'));

  const s4 = ch2State();
  put(s4, K.KING, 8, 2, { chapter: 2 });
  const guard2 = put(s4, K.ZOMBIE_GUARD, 8, 1);
  const attackEvents = AI.actZombieChapter2(s4, guard2, true, fixedRand(0));
  assert.strictEqual(attackEvents[0].action, 'attack');
});

test('第二章水手长：仅剩自己且可潜水时潜水，次日满血回归', () => {
  const s = ch2State(10);
  ST.placeKing(s, 1, 1);
  const queen = put(s, K.ZOMBIE_QM, 8, 1, { canDive: true });
  const dive = AI.actZombieChapter2(s, queen, true, fixedRand(0));
  assert.strictEqual(dive[0].action, 'dive');
  assert.strictEqual(B.getCell(s.board, 8, 1), null);
  assert.strictEqual(s.chapterState.queenDivePending, true);
  s.phase = D.PHASE.WON;
  s.result = 'WAVE_CLEARED';
  const adv = PROG.advanceToNextLevel(s);
  assert.strictEqual(adv.finished, false);
  assert.strictEqual(s.level, 11);
  assert.strictEqual(s.chapterState.queenDivePending, false);
  const respawn = B.listPieces(s.board).find((p) => p.kind === K.ZOMBIE_QM);
  assert.ok(respawn);
  assert.strictEqual(respawn.canDive, true);
  assert.strictEqual(respawn.hp, 110);

  const s2 = ch2State(10);
  ST.placeKing(s2, 1, 2);
  put(s2, K.ZOMBIE_CREW, 8, 8);
  const queen2 = put(s2, K.ZOMBIE_QM, 8, 1, { canDive: true });
  const notAlone = AI.actZombieChapter2(s2, queen2, true, fixedRand(0));
  assert.ok(notAlone.every((e) => e.action !== 'dive'));
  assert.strictEqual(s2.chapterState.queenDivePending, false);

  const s3 = ch2State(20);
  ST.placeKing(s3, 1, 2);
  const bossQueen = put(s3, K.ZOMBIE_QM, 8, 1, { canDive: false });
  const noDive = AI.actZombieChapter2(s3, bossQueen, true, fixedRand(0));
  assert.ok(noDive.every((e) => e.action !== 'dive'));
  assert.strictEqual(s3.chapterState.queenDivePending, false);
});

// —— Boss ——
test('第二章船长：当前波清空前不召唤，6 波后变身 8 兵 1 马 1 象', () => {
  const s = ch2State(20);
  BOSS.initForLevel(s);
  const boss = put(s, K.ZOMBIE_CAPTAIN, 8, 5);
  assert.strictEqual(R.zombieMoves(boss, s.board).length, 0);
  assert.strictEqual(R.zombieAttacks(boss, s.board).length, 0);

  const wave1 = BOSS.actBoss(s, fixedRand(0));
  assert.strictEqual(wave1[0].action, 'boss_summon');
  assert.strictEqual(wave1[0].spawned.length, 6);
  assert.strictEqual(wave1[0].hpAfter, 750);
  assert.strictEqual(BOSS.countNonBossZombies(s), 6);
  assert.deepStrictEqual(BOSS.actBoss(s, fixedRand(0)), []);

  const clearNonBoss = () => {
    B.listPieces(s.board).forEach((p) => {
      if (p.owner === D.OWNER.ZOMBIE && p.kind !== K.ZOMBIE_CAPTAIN) B.setCell(s.board, p.row, p.col, null);
    });
  };
  for (let wave = 2; wave <= 5; wave += 1) {
    clearNonBoss();
    const evts = BOSS.summonWave(s, fixedRand(0));
    assert.strictEqual(evts[0].action, 'boss_summon');
    assert.strictEqual(evts[0].hpAfter, 900 - 150 * wave);
  }
  clearNonBoss();
  const finalEvts = BOSS.summonWave(s, fixedRand(0));
  assert.strictEqual(finalEvts[0].action, 'boss_summon');
  assert.strictEqual(finalEvts[0].hpAfter, 0);
  const transform = finalEvts.find((e) => e.action === 'boss_transform');
  assert.ok(transform);
  assert.strictEqual(transform.spawned.length, 10);
  assert.strictEqual(transform.kinds.filter((k) => k === K.ZOMBIE_CREW2).length, 8);
  assert.strictEqual(transform.kinds.filter((k) => k === K.ZOMBIE_SABER2).length, 1);
  assert.strictEqual(transform.kinds.filter((k) => k === K.ZOMBIE_GUNNER2).length, 1);
  assert.strictEqual(BOSS.findBoss(s.board), null);
  assert.strictEqual(BOSS.countNonBossZombies(s), 16);
  assert.strictEqual(s.chapterState.boss.transformed, true);
});

test('第二章船长：僵尸回合召唤一波；陷阱可在出生时击杀召唤物', () => {
  B.resetPieceIdCounter();
  const s = ST.createGameState({ chapter: 2, level: 20 });
  ST.placeKing(s, 1, 1);
  s.phase = D.PHASE.ZOMBIE_TURN;
  const out = PROG.runZombieTurnStep(s, fixedRand(0));
  assert.ok(out.events.some((e) => e.action === 'boss_summon'));
  assert.strictEqual(PROG.countZombies(s.board), 7);
  assert.strictEqual(s.phase, D.PHASE.PLAYER_TURN);

  const s2 = ch2State(20);
  BOSS.initForLevel(s2);
  put(s2, K.ZOMBIE_CAPTAIN, 8, 5);
  s2.chapterState.trap = { row: 6, col: 1 };
  put(s2, K.ZOMBIE_QM, 6, 1, { canDive: false });
  const trap = BOSS.handleSpawnTrap(s2);
  assert.strictEqual(trap.action, 'trap');
  assert.strictEqual(trap.kind, K.ZOMBIE_QM);
  assert.strictEqual(s2.chapterState.trap, null);
  assert.strictEqual(s2.stats.kills, 1);
});

// —— 存档 / 计分 ——
test('第二章存档闭环：陷阱/铲子/潜水/铁臂/船长状态', () => {
  const s = ch2State(10);
  ST.placeKing(s, 2, 2);
  s.gold = 1234;
  s.species.level[K.KNIGHT] = 3;
  const pawn = put(s, K.PAWN, 2, 1, { armored: true });
  put(s, K.ZOMBIE_QM, 8, 1, { canDive: true });
  s.chapterState.shovel = { type: 'SHOVEL_IRON', usesLeft: 5, goldKills: 0 };
  s.chapterState.trap = { row: 8, col: 8 };
  s.chapterState.queenDivePending = true;
  const data = STORE.toSaveData(s, { debugUsed: true });

  const s2 = ch2State(1);
  STORE.applySaveData(s2, data);
  assert.strictEqual(s2.chapter, 2);
  assert.strictEqual(s2.level, 10);
  assert.strictEqual(s2.gold, 1234);
  assert.strictEqual(s2.species.level[K.KNIGHT], 3);
  assert.deepStrictEqual(s2.chapterState.shovel, { type: 'SHOVEL_IRON', usesLeft: 5, goldKills: 0 });
  assert.deepStrictEqual(s2.chapterState.trap, { row: 8, col: 8 });
  assert.strictEqual(s2.chapterState.queenDivePending, true);
  assert.ok(B.listPieces(s2.board).some((p) => p.kind === K.PAWN && p.armored));
  assert.ok(B.listPieces(s2.board).some((p) => p.kind === K.ZOMBIE_QM && p.canDive));
  assert.strictEqual(pawn.armored, true);

  const s3 = ch2State(20);
  BOSS.initForLevel(s3);
  put(s3, K.ZOMBIE_CAPTAIN, 8, 5);
  s3.chapterState.boss.wavesSummoned = 3;
  const bossData = STORE.toSaveData(s3);
  const s4 = ch2State(1);
  STORE.applySaveData(s4, bossData);
  assert.deepStrictEqual(s4.chapterState.boss, { wavesSummoned: 3, transformed: false });
  assert.ok(BOSS.findBoss(s4.board));
});

test('第二章陷阱跨天保留；计分含存活植物 50% 清算', () => {
  const s = ch2State(1);
  ST.placeKing(s, 1, 1);
  s.chapterState.trap = { row: 6, col: 1 };
  s.phase = D.PHASE.WON;
  s.result = 'WAVE_CLEARED';
  PROG.advanceToNextLevel(s);
  assert.strictEqual(s.level, 2);
  assert.deepStrictEqual(s.chapterState.trap, { row: 6, col: 1 });

  const s2 = ch2State(3);
  put(s2, K.PAWN, 2, 1);
  put(s2, K.KNIGHT, 2, 2);
  s2.result = 'LOST';
  s2.stats.kills = 5;
  s2.gold = 1000;
  assert.strictEqual(PROG.liquidationValue(s2), 200);
  assert.strictEqual(PROG.computeScore(s2), 2 * 1000 + 5 * 40 + 1000 + 200);

  const s3 = ch2State(20);
  s3.result = 'WON';
  s3.gold = 0;
  assert.strictEqual(PROG.computeScore(s3), 20 * 1000 + 5000);
});
