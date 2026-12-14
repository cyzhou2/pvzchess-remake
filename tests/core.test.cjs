// core.test.cjs — 领域规则测试（node --test tests/）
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

const K = D.KIND;

function emptyState() {
  B.resetPieceIdCounter();
  return {
    mode: D.MODE.CLASSIC,
    chapter: 1,
    level: 1,
    wave: 1,
    phase: D.PHASE.PLACEMENT,
    gold: D.INITIAL_GOLD,
    board: B.createBoard(),
    species: U.createSpeciesLevels(),
    ownedItems: ST.createOwnedItems(),
    preChoice: null,
    firstStrikeActive: false,
    playerActed: false,
    result: null,
    stats: { kills: 0 },
    log: []
  };
}

function put(s, kind, row, col, opts) {
  const p = B.createPiece(Object.assign({ kind, row, col }, opts || {}));
  B.setCell(s.board, row, col, p);
  return p;
}

const fixedRand = (v) => () => v;

// —— 基础 ——
test('代数坐标互转', () => {
  assert.strictEqual(B.toAlgebraic(4, 5), 'e4');
  assert.deepStrictEqual(B.fromAlgebraic('a8'), { row: 8, col: 1 });
});

test('植物数值随等级变化（×10）', () => {
  assert.strictEqual(C.plantAttackAt(K.PAWN, 1), 10);
  assert.strictEqual(C.plantAttackAt(K.PAWN, 3), 30);
  assert.strictEqual(C.plantAttackAt(K.PAWN, 4), 30); // 4 级仅解锁移动
  assert.strictEqual(C.plantAttackAt(K.QUEEN, 2), 100); // 后升级不加数值
  const pawn3 = B.createPiece({ kind: K.PAWN, row: 2, col: 1, level: 3 });
  assert.strictEqual(pawn3.maxHp, 30);
});

// —— 攻击候选 ——
test('1 级兵只打斜前 1 格（不沿射线延伸）', () => {
  const s = emptyState();
  const pawn = put(s, K.PAWN, 2, 4);
  put(s, K.ZOMBIE_PAWN, 3, 3);
  put(s, K.ZOMBIE_PAWN, 5, 5); // 远距离斜线，不可打
  const targets = R.playerAttackTargets(pawn, s.board, 1);
  assert.deepStrictEqual(targets, [{ row: 3, col: 3 }]);
});

test('3 级兵五个方向、恒一格', () => {
  const s = emptyState();
  const pawn = put(s, K.PAWN, 4, 4);
  put(s, K.ZOMBIE_PAWN, 5, 4);
  put(s, K.ZOMBIE_PAWN, 5, 3);
  put(s, K.ZOMBIE_PAWN, 5, 5);
  put(s, K.ZOMBIE_PAWN, 4, 3);
  put(s, K.ZOMBIE_PAWN, 4, 5);
  put(s, K.ZOMBIE_PAWN, 6, 5); // 远处
  const targets = R.playerAttackTargets(pawn, s.board, 3);
  assert.strictEqual(targets.length, 5);
});

test('车穿透：沿方向打前 N 个，遇己方停', () => {
  const s = emptyState();
  const rook = put(s, K.ROOK, 2, 1);
  put(s, K.ZOMBIE_PAWN, 4, 1);
  put(s, K.ZOMBIE_PAWN, 5, 1);
  put(s, K.ZOMBIE_PAWN, 6, 1);
  put(s, K.ZOMBIE_PAWN, 7, 1);
  // 3 级打前 3 个
  let targets = R.playerAttackTargets(rook, s.board, 3);
  assert.deepStrictEqual(targets, [{ row: 4, col: 1 }, { row: 5, col: 1 }, { row: 6, col: 1 }]);
  // 中间插入己方兵，阻断射线
  put(s, K.PAWN, 7, 1);
  targets = R.playerAttackTargets(rook, s.board, 4);
  assert.strictEqual(targets.length, 3);
  assert.strictEqual(targets[2].row, 6);
});

test('后每方向只打最近 1 个', () => {
  const s = emptyState();
  const queen = put(s, K.QUEEN, 2, 4);
  put(s, K.ZOMBIE_PAWN, 4, 4);
  put(s, K.ZOMBIE_PAWN, 6, 4);
  const targets = R.playerAttackTargets(queen, s.board, 1);
  assert.deepStrictEqual(targets, [{ row: 4, col: 4 }]);
});

test('马攻击候选为 8 个马步格内敌人', () => {
  const s = emptyState();
  const knight = put(s, K.KNIGHT, 4, 4);
  put(s, K.ZOMBIE_PAWN, 6, 5);
  put(s, K.ZOMBIE_PAWN, 2, 3);
  const targets = R.playerAttackTargets(knight, s.board, 1);
  assert.strictEqual(targets.length, 2);
});

test('targetsAlongRay 同方向按距离取前 N', () => {
  const attacker = { row: 1, col: 1 };
  const targets = [{ row: 3, col: 1 }, { row: 2, col: 1 }, { row: 2, col: 2 }];
  const picked = R.targetsAlongRay(attacker, targets, { row: 5, col: 1 }, 2);
  assert.deepStrictEqual(picked, [{ row: 2, col: 1 }, { row: 3, col: 1 }]);
});

// —— 移动 ——
test('未满级不可移动；4 级兵可直进至行 5-8', () => {
  const s = emptyState();
  const pawn = put(s, K.PAWN, 2, 2);
  assert.strictEqual(R.playerLegalMoves(pawn, s.board, 3).length, 0);
  const moves = R.playerLegalMoves(pawn, s.board, 4);
  assert.deepStrictEqual(moves, [{ row: 3, col: 2 }, { row: 4, col: 2 }]);
  put(s, K.ZOMBIE_PAWN, 3, 2);
  assert.deepStrictEqual(R.playerLegalMoves(pawn, s.board, 4), []);
  B.setCell(s.board, 3, 2, null);
  pawn.row = 5;
  s.board[2][2] = null;
  B.setCell(s.board, 5, 2, pawn);
  assert.deepStrictEqual(R.playerLegalMoves(pawn, s.board, 4), [{ row: 6, col: 2 }]);
});

test('满级马限白方 1-4 行、不吃子', () => {
  const s = emptyState();
  const knight = put(s, K.KNIGHT, 3, 3);
  put(s, K.ZOMBIE_PAWN, 5, 4); // 目标格被占
  const moves = R.playerLegalMoves(knight, s.board, 4);
  assert.ok(moves.every((m) => m.row >= 1 && m.row <= 4));
  assert.ok(!moves.some((m) => m.row === 5 && m.col === 4));
});

test('王不可移动/攻击', () => {
  const s = emptyState();
  const king = put(s, K.KING, 1, 5);
  assert.strictEqual(R.playerLegalMoves(king, s.board, 1).length, 0);
  assert.strictEqual(R.playerAttackTargets(king, s.board, 1).length, 0);
});

// —— 升级 ——
test('能量自动升级与满级清零', () => {
  const s = emptyState();
  U.addEnergy(s.species, K.PAWN, 1);
  assert.strictEqual(s.species.level[K.PAWN], 2);
  U.addEnergy(s.species, K.PAWN, 10);
  assert.strictEqual(s.species.level[K.PAWN], 4);
  assert.strictEqual(s.species.energy[K.PAWN], 0);
});

test('买能量统一 100 金（不随等级变化）；药水直接满级', () => {
  const s = emptyState();
  assert.strictEqual(U.energyPrice(K.PAWN, 1), 100);
  assert.strictEqual(U.energyPrice(K.PAWN, 2), 100);
  assert.strictEqual(U.energyPrice(K.ROOK, 3), 100);
  const price = U.buyEnergy(s.species, s, K.KNIGHT);
  assert.strictEqual(price, 100);
  assert.strictEqual(s.gold, D.INITIAL_GOLD - 100);
  U.buyEnergy(s.species, s, K.KNIGHT);
  assert.strictEqual(s.species.level[K.KNIGHT], 1);
  assert.strictEqual(s.gold, D.INITIAL_GOLD - 200);
  assert.strictEqual(U.buyEnergy(s.species, s, K.KNIGHT), 100);
  assert.strictEqual(s.species.level[K.KNIGHT], 2);
  assert.strictEqual(s.gold, D.INITIAL_GOLD - 300);
  U.applyPotion(s.species, K.QUEEN);
  assert.strictEqual(s.species.level[K.QUEEN], 2);
});

// —— 升变 ——
test('升变继承兵种等级血量；马象车后满额时禁行 7→8', () => {
  const s = emptyState();
  s.species.level[K.ROOK] = 3;
  const pawn = put(s, K.PAWN, 8, 2);
  assert.ok(P.canPawnMoveToRow8(s.board));
  const upgraded = P.promote(s.board, pawn, K.ROOK, { row: 1, col: 1 }, s.species.level[K.ROOK]);
  assert.strictEqual(upgraded.maxHp, 70); // 车 3 级 5+2 血 = 70
  // 塞满其余三兵种后禁行
  const s2 = emptyState();
  put(s2, K.KNIGHT, 1, 1); put(s2, K.KNIGHT, 1, 2);
  put(s2, K.BISHOP, 1, 3); put(s2, K.BISHOP, 1, 4);
  put(s2, K.ROOK, 1, 5); put(s2, K.ROOK, 1, 6);
  put(s2, K.QUEEN, 1, 7);
  assert.strictEqual(P.canPawnMoveToRow8(s2.board), false);
});

// —— 战斗 ——
test('攻击扣血与击杀；越目标数报错', () => {
  const s = emptyState();
  const pawn = put(s, K.PAWN, 2, 4);
  put(s, K.ZOMBIE_PAWN, 3, 3);
  const res = C.playerAttack(s.board, pawn, 1, [{ row: 3, col: 3 }]);
  assert.strictEqual(res.killed.length, 1);
  assert.strictEqual(B.getCell(s.board, 3, 3), null);
  assert.throws(() => C.playerAttack(s.board, pawn, 1, [{ row: 3, col: 3 }]));
});

test('二级兵首击免死+击退连锁；离盘死；同发只结算一次', () => {
  const s = emptyState();
  const rook = put(s, K.ROOK, 2, 1);
  const pawn2 = put(s, K.ZOMBIE_PAWN2, 3, 1);
  const blocker = put(s, K.ZOMBIE_PAWN, 4, 1);
  const moved = C.applyKnockback(s.board, pawn2, rook);
  assert.strictEqual(pawn2.row, 4);
  assert.strictEqual(pawn2.kind, K.ZOMBIE_PAWN); // 机制用完变普通兵
  assert.strictEqual(blocker.row, 5);
  assert.strictEqual(moved.moved.length, 2);

  // 离盘死
  const s2 = emptyState();
  const rook2 = put(s2, K.ROOK, 2, 1);
  const p2 = put(s2, K.ZOMBIE_PAWN2, 8, 1);
  const kb = C.applyKnockback(s2.board, p2, rook2);
  assert.strictEqual(kb.dead.length, 1);
  assert.strictEqual(B.getCell(s2.board, 8, 1), null);
});

test('一发穿透攻击中二级兵只结算一次（不因击退落点再挨打）', () => {
  const s = emptyState();
  s.species.level[K.ROOK] = 3;
  const rook = put(s, K.ROOK, 2, 1);
  put(s, K.ZOMBIE_PAWN, 3, 1);
  const pawn2 = put(s, K.ZOMBIE_PAWN2, 5, 1);
  // 目标列表：先兵后二级兵；二级兵被击退到 6，不在后续目标列表
  const res = C.playerAttack(s.board, rook, 3, [{ row: 3, col: 1 }, { row: 5, col: 1 }]);
  assert.strictEqual(res.killed.length, 1);
  assert.ok(res.knocked.length === 1);
  assert.strictEqual(B.getCell(s.board, 6, 1), pawn2);
});

test('尸王强杀只清植物', () => {
  const s = emptyState();
  const zking = put(s, K.ZOMBIE_KING, 5, 5);
  put(s, K.PAWN, 4, 4);
  put(s, K.KING, 6, 6);
  const zpawn = put(s, K.ZOMBIE_PAWN, 4, 5);
  const slain = C.kingSlay(s.board, zking);
  assert.strictEqual(slain.length, 2);
  assert.strictEqual(B.getCell(s.board, 4, 5), zpawn); // 僵尸不受伤
});

// —— AI ——
test('上线概率 = 基础 + 高威望存活之和（封顶95）', () => {
  const s = emptyState();
  const knight = put(s, K.ZOMBIE_KNIGHT, 8, 1);
  put(s, K.ZOMBIE_QUEEN, 8, 8);
  // 马：30 + 70 = 100 → 封顶 95
  assert.strictEqual(AI.onlineProbability(knight, s.board), 95);
  const queen = R.findKing(s.board) || null;
  const q = B.listPieces(s.board).find((p) => p.kind === K.ZOMBIE_QUEEN);
  assert.strictEqual(AI.onlineProbability(q, s.board), 80);
  put(s, K.ZOMBIE_KING, 7, 8);
  assert.strictEqual(AI.onlineProbability(q, s.board), 95);
});

test('僵尸能攻则攻；目标优先血最低（王视为最低）', () => {
  const s = emptyState();
  const zrook = put(s, K.ZOMBIE_ROOK, 8, 1);
  put(s, K.PAWN, 8, 4); // 兵 10 血
  put(s, K.KING, 4, 1); // 王 0 血
  const evt = AI.actZombie(s, zrook, true, fixedRand(0.5));
  assert.strictEqual(evt.action, 'attack');
  assert.deepStrictEqual(evt.target, { row: 4, col: 1 });
});

test('尸王 3 步每步强杀；上线朝白方王推进', () => {
  const s = emptyState();
  const zking = put(s, K.ZOMBIE_KING, 8, 4);
  put(s, K.KING, 1, 4);
  const evt = AI.actZombie(s, zking, true, fixedRand(0.5));
  assert.strictEqual(evt.action, 'king_move');
  assert.strictEqual(evt.events.length, 3);
  assert.strictEqual(zking.row, 5);
});

// —— 商店 ——
test('兵只能种第 2 行；上限与金币校验；半价卖出', () => {
  const s = emptyState();
  assert.throws(() => SH.buyAndPlacePlant(s, K.PAWN, 3, 1));
  const p = SH.buyAndPlacePlant(s, K.PAWN, 2, 1);
  assert.strictEqual(s.gold, 3900);
  assert.strictEqual(p.maxHp, 10);
  const refund = SH.sellPlant(s, 2, 1);
  assert.strictEqual(refund, 50);
  s.gold = 100000;
  for (let i = 0; i < 8; i += 1) {
    const col = 1 + i;
    if (B.getCell(s.board, 2, col)) continue;
    SH.buyAndPlacePlant(s, K.PAWN, 2, col);
  }
  assert.throws(() => SH.buyAndPlacePlant(s, K.PAWN, 2, 1));
});

test('金币人与PLUS共享一个额度；推车×8首次免费', () => {
  const s = emptyState();
  s.gold = 10000;
  SH.buyItem(s, 'GOLD_GAINER');
  assert.throws(() => SH.buyItem(s, 'GOLD_GAINER_PLUS'));
  const before = s.gold;
  const res = SH.buyItem(s, 'CART_X8');
  assert.strictEqual(res.price, 0);
  assert.strictEqual(s.gold, before);
  assert.strictEqual(s.ownedItems.FREE_CART_X8, 0);
  const res2 = SH.buyItem(s, 'CART_X8');
  assert.strictEqual(res2.price, 1000);
});

test('推车清列计入击杀；吸血书仅无尽', () => {
  const s = emptyState();
  s.gold = 10000;
  put(s, K.ZOMBIE_PAWN, 8, 3);
  put(s, K.ZOMBIE_PAWN, 7, 3);
  put(s, K.ZOMBIE_PAWN, 8, 4);
  const res = SH.buyItem(s, 'CART', { col: 3 });
  assert.strictEqual(res.clearedZombies, 2);
  assert.strictEqual(s.stats.kills, 2);
  assert.throws(() => SH.buyItem(s, 'VAMPIRE_BOOK'));
});

// —— 波次编排 ——
test('完整一波：三选一→先手→攻击清场→过关推进', () => {
  B.resetPieceIdCounter();
  const s = ST.createGameState();
  ST.placeKing(s, 1, 5);
  PROG.applyPreChoice(s, D.PRE_CHOICE.FIRST_STRIKE);
  PROG.startWave(s);
  assert.strictEqual(s.phase, D.PHASE.PLAYER_TURN);
  // 关卡1 只有 a8 一只兵；放个 3 级兵斜打不到，直接用车
  s.species.level[K.ROOK] = 1;
  const rook = put(s, K.ROOK, 5, 1); // 临时放黑方半场打得到
  s.phase = D.PHASE.PLAYER_TURN;
  s.playerActed = false;
  const res = PROG.playerAttackAction(s, { row: 5, col: 1 }, [{ row: 8, col: 1 }]);
  assert.strictEqual(res.ended, true);
  assert.strictEqual(s.result, 'WAVE_CLEARED');
  const adv = PROG.advanceToNextLevel(s);
  assert.strictEqual(adv.finished, false);
  assert.strictEqual(s.level, 2);
  assert.strictEqual(s.phase, D.PHASE.PLACEMENT);
  assert.strictEqual(PROG.countZombies(s.board), 2);
});

test('僵尸回合：玩家行动后僵尸全动并轮转到玩家', () => {
  B.resetPieceIdCounter();
  const s = ST.createGameState({ level: 1 });
  ST.placeKing(s, 1, 5);
  put(s, K.PAWN, 2, 1);
  PROG.applyPreChoice(s, D.PRE_CHOICE.FIRST_STRIKE);
  PROG.startWave(s);
  PROG.playerSkipAction(s);
  assert.strictEqual(s.phase, D.PHASE.ZOMBIE_TURN);
  const step = PROG.runZombieTurnStep(s, fixedRand(0));
  assert.strictEqual(step.ended, false);
  assert.strictEqual(s.phase, D.PHASE.PLAYER_TURN);
  assert.strictEqual(s.playerActed, false);
});

test('王死亡判负', () => {
  B.resetPieceIdCounter();
  const s = ST.createGameState({ level: 1 });
  ST.placeKing(s, 1, 5);
  B.setCell(s.board, 1, 5, null);
  assert.strictEqual(PROG.checkEndOfLevel(s), true);
  assert.strictEqual(s.result, 'LOST');
});

test('结算分公式', () => {
  B.resetPieceIdCounter();
  const s = ST.createGameState();
  s.result = 'WON';
  s.gold = 1000;
  s.stats.kills = 10;
  assert.strictEqual(PROG.computeScore(s), 20 * 1000 + 10 * 40 + 1000 + 5000);
});

// —— 存档 ——
test('存档序列化-还原闭环', () => {
  B.resetPieceIdCounter();
  const s = ST.createGameState({ level: 5 });
  ST.placeKing(s, 2, 3);
  s.gold = 1234;
  s.species.level[K.KNIGHT] = 3;
  const zombie = B.listPieces(s.board).find((p) => p.owner === D.OWNER.ZOMBIE);
  zombie.hp -= 10;
  const data = STORE.toSaveData(s, { debugUsed: true });
  const s2 = ST.createGameState({ level: 1 });
  STORE.applySaveData(s2, data);
  assert.strictEqual(s2.level, 5);
  assert.strictEqual(s2.gold, 1234);
  assert.strictEqual(s2.species.level[K.KNIGHT], 3);
  assert.strictEqual(s2.board[zombie.row][zombie.col].hp, zombie.hp);
  assert.strictEqual(PROG.countZombies(s2.board), PROG.countZombies(s.board));
});

test('关卡开头快照：记录、回溯并清除之后的天数', () => {
  B.resetPieceIdCounter();
  const starts = {};
  const s = ST.createGameState({ level: 1 });
  ST.placeKing(s, 1, 4);
  STORE.recordLevelStart(starts, s);
  s.phase = D.PHASE.WON;
  PROG.advanceToNextLevel(s);
  assert.strictEqual(s.level, 2);
  const goldAt2 = s.gold;
  STORE.recordLevelStart(starts, s);
  s.phase = D.PHASE.WON;
  PROG.advanceToNextLevel(s);
  assert.strictEqual(s.level, 3);
  STORE.recordLevelStart(starts, s);
  s.gold = 7777;
  assert.deepStrictEqual(STORE.levelStartLevels(starts), [1, 2, 3]);

  const data = STORE.toSaveData(s, { levelStarts: starts });
  assert.deepStrictEqual(STORE.levelStartLevels(data.levelStarts), [1, 2, 3]);
  assert.strictEqual(data.levelStarts[2].gold, goldAt2);
  assert.strictEqual(data.levelStarts[2].level, 2);
  // 快照自身不再嵌套 levelStarts，避免存档体积膨胀
  assert.strictEqual(data.levelStarts[2].levelStarts, undefined);

  const rewound = STORE.rewindSaveData(data, 2);
  assert.strictEqual(rewound.level, 2);
  assert.strictEqual(rewound.gold, goldAt2);
  assert.deepStrictEqual(STORE.levelStartLevels(rewound.levelStarts), [1, 2]);
  assert.strictEqual(STORE.rewindSaveData(data, 9), null);

  const s2 = ST.createGameState({ level: 1 });
  STORE.applySaveData(s2, rewound);
  assert.strictEqual(s2.level, 2);
  assert.strictEqual(s2.gold, goldAt2);
  const rewoundZombies = (rewound.pieces || []).filter((p) => p.owner === D.OWNER.ZOMBIE).length;
  assert.strictEqual(PROG.countZombies(s2.board), rewoundZombies);
});

test('槽位存档暴露可回溯天数', () => {
  const mem = new Map();
  const store = {
    get length() { return mem.size; },
    key(i) { return Array.from(mem.keys())[i] || null; },
    getItem(k) { return mem.has(k) ? mem.get(k) : null; },
    setItem(k, v) { mem.set(k, String(v)); },
    removeItem(k) { mem.delete(k); }
  };
  B.resetPieceIdCounter();
  const s = ST.createGameState({ level: 1 });
  ST.placeKing(s, 1, 4);
  const starts = {};
  STORE.recordLevelStart(starts, s);
  s.phase = D.PHASE.WON;
  PROG.advanceToNextLevel(s);
  STORE.recordLevelStart(starts, s);
  assert.strictEqual(STORE.saveGameToSlot(1, 2, s, { levelStarts: starts }, store), true);
  const slots = STORE.listChapterSlots(1, store);
  assert.strictEqual(slots[1].empty, false);
  assert.strictEqual(slots[1].level, 2);
  assert.deepStrictEqual(slots[1].rewindLevels, [1, 2]);
  const raw = JSON.parse(store.getItem(STORE.PREFIX + 'ch1:slot:2'));
  assert.strictEqual(raw.version, 7);
  assert.deepStrictEqual(STORE.levelStartLevels(raw.levelStarts), [1, 2]);
  const next = STORE.rewindSaveData(raw, 1);
  assert.ok(next);
  assert.strictEqual(STORE.writeChapterSlot(1, 2, next, store), true);
  assert.deepStrictEqual(STORE.listChapterSlots(1, store)[1].rewindLevels, [1]);
  assert.strictEqual(STORE.loadChapterSlot(1, 2, store).level, 1);
});
