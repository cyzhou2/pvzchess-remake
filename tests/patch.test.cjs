// patch.test.cjs — 贪婪之瞳 / 时空爆弹 / 后弹幕 / 马践踏 / 数值补丁
'use strict';

const test = require('node:test');
const assert = require('node:assert');

const D = require('../js/data.js');
const B = require('../js/board.js');
const R = require('../js/rules.js');
const C = require('../js/combat.js');
const SH = require('../js/shop.js');
const ST = require('../js/state.js');
const PROG = require('../js/progression.js');
const STORE = require('../js/storage.js');
const BOSS = require('../js/boss.js');
const U = require('../js/upgrades.js');

const K = D.KIND;

function stateOf(chapter, level) {
  chapter = chapter || 1;
  B.resetPieceIdCounter();
  return {
    mode: D.MODE.CLASSIC,
    chapter: chapter,
    level: level || 1,
    wave: level || 1,
    phase: D.PHASE.PLACEMENT,
    gold: D.initialGold(chapter),
    board: B.createBoard(),
    species: U.createSpeciesLevels(chapter),
    ownedItems: ST.createOwnedItems(chapter),
    chapterState: ST.createChapterState(chapter),
    preChoice: null,
    firstStrikeActive: false,
    playerActed: false,
    result: null,
    stats: { kills: 0 },
    log: []
  };
}

function put(s, kind, row, col, opts) {
  const p = B.createPiece(Object.assign({ kind, row, col, chapter: s.chapter }, opts || {}));
  B.setCell(s.board, row, col, p);
  return p;
}

function beginTurn(s) {
  ST.placeKing(s, 1, 1);
  s.phase = D.PHASE.PLAYER_TURN;
  s.playerActed = false;
}

function throwsReason(fn, reason) {
  assert.throws(fn, (err) => !!err && err.reason === reason);
}

test('马/象数值、马价 250、马 L2 移动、L4 兵二线两格', () => {
  assert.strictEqual(D.plantSpec(1, K.KNIGHT).cost, 250);
  assert.strictEqual(D.plantSpec(2, K.KNIGHT).cost, 250);
  assert.deepStrictEqual(D.plantLevelStats(1, K.KNIGHT, 1), { attack: 40, hp: 40 });
  assert.deepStrictEqual(D.plantLevelStats(2, K.KNIGHT, 1), { attack: 40, hp: 40 });
  assert.deepStrictEqual([2, 3, 4].map((lv) => D.plantLevelStats(2, K.KNIGHT, lv)), [
    { attack: 50, hp: 50 },
    { attack: 60, hp: 60 },
    { attack: 70, hp: 70 }
  ]);
  assert.deepStrictEqual(D.targetCounts(1, K.KNIGHT), [1, 1, 1, 1]);
  assert.deepStrictEqual(D.targetCounts(2, K.KNIGHT), [1, 1, 1, 1]);
  assert.deepStrictEqual(D.plantLevelStats(1, K.BISHOP, 1), { attack: 40, hp: 40 });
  assert.deepStrictEqual(D.plantLevelStats(2, K.BISHOP, 1), { attack: 40, hp: 40 });

  const s = stateOf(2);
  const knight = put(s, K.KNIGHT, 3, 3);
  assert.strictEqual(R.playerLegalMoves(knight, s.board, 1, 2).length, 0);
  assert.ok(R.playerLegalMoves(knight, s.board, 2, 2).length > 0);

  const s2 = stateOf(2);
  const pawn = put(s2, K.PAWN, 2, 4);
  assert.deepStrictEqual(R.playerLegalMoves(pawn, s2.board, 4, 2), [
    { row: 3, col: 4 },
    { row: 4, col: 4 }
  ]);
  put(s2, K.ZOMBIE_CREW, 3, 4);
  assert.deepStrictEqual(R.playerLegalMoves(pawn, s2.board, 4, 2), []);
});

test('马 L2 践踏、L3 连击锁操作、L4 践踏后 999 攻击', () => {
  const s = stateOf(2);
  beginTurn(s);
  s.species.level[K.KNIGHT] = 2;
  const knight = put(s, K.KNIGHT, 4, 4);
  put(s, K.ZOMBIE_CREW, 2, 3);
  put(s, K.ZOMBIE_CREW, 8, 8);
  const r2 = PROG.playerAttackAction(s, { row: 4, col: 4 }, [{ row: 2, col: 3 }]);
  assert.strictEqual(r2.trample.extraTurn, false);
  assert.deepStrictEqual({ row: knight.row, col: knight.col }, { row: 2, col: 3 });
  assert.strictEqual(s.phase, D.PHASE.ZOMBIE_TURN);
  assert.strictEqual(PROG.getKnightChain(s), null);
  assert.ok(r2.events.some((e) => e.type === 'trample' && e.text === '践踏他们！'));

  const s3 = stateOf(2);
  beginTurn(s3);
  s3.species.level[K.KNIGHT] = 3;
  const knight3 = put(s3, K.KNIGHT, 4, 4);
  put(s3, K.ZOMBIE_CREW, 2, 3);
  put(s3, K.ZOMBIE_CREW, 3, 1);
  put(s3, K.ZOMBIE_CREW, 8, 8);
  const r3 = PROG.playerAttackAction(s3, { row: 4, col: 4 }, [{ row: 2, col: 3 }]);
  assert.strictEqual(r3.extraTurn, true);
  assert.strictEqual(s3.phase, D.PHASE.PLAYER_TURN);
  assert.strictEqual(s3.playerActed, false);
  assert.deepStrictEqual(PROG.getKnightChain(s3), { row: 2, col: 3, attackOverride: 0 });
  throwsReason(() => PROG.playerMoveAction(s3, { row: 2, col: 3 }, { row: 3, col: 5 }), 'knight_chain_locked');
  const rook = put(s3, K.ROOK, 1, 2);
  throwsReason(() => PROG.playerAttackAction(s3, { row: 1, col: 2 }, [{ row: 5, col: 2 }]), 'knight_chain_locked');
  assert.ok(rook);
  // 连击中的马踩第二只，仍然获得额外回合
  const r3b = PROG.playerAttackAction(s3, { row: 2, col: 3 }, [{ row: 3, col: 1 }]);
  assert.strictEqual(r3b.extraTurn, true);
  assert.deepStrictEqual({ row: knight3.row, col: knight3.col }, { row: 3, col: 1 });
  assert.strictEqual(PROG.getKnightChain(s3).row, 3);

  const s4 = stateOf(2);
  beginTurn(s4);
  s4.species.level[K.KNIGHT] = 4;
  const knight4 = put(s4, K.KNIGHT, 4, 4);
  put(s4, K.ZOMBIE_CREW, 2, 3);
  put(s4, K.ZOMBIE_KING, 4, 2);
  put(s4, K.ZOMBIE_QUEEN, 2, 1);
  put(s4, K.ZOMBIE_CREW, 8, 8);
  const r4 = PROG.playerAttackAction(s4, { row: 4, col: 4 }, [{ row: 2, col: 3 }]);
  assert.strictEqual(r4.killed[0].kind, K.ZOMBIE_CREW);
  assert.strictEqual(r4.trample.attackOverride, D.KNIGHT_TRAMPLE_ATTACK);
  assert.deepStrictEqual({ row: knight4.row, col: knight4.col }, { row: 2, col: 3 });
  assert.strictEqual(PROG.getKnightChain(s4).attackOverride, D.KNIGHT_TRAMPLE_ATTACK);
  const r4b = PROG.playerAttackAction(s4, { row: 2, col: 3 }, [{ row: 4, col: 2 }]);
  assert.strictEqual(r4b.killed[0].kind, K.ZOMBIE_KING);
  assert.strictEqual(r4b.extraTurn, true);
  assert.strictEqual(PROG.getKnightChain(s4).attackOverride, D.KNIGHT_TRAMPLE_ATTACK);
  const r4c = PROG.playerAttackAction(s4, { row: 4, col: 2 }, [{ row: 2, col: 1 }]);
  assert.strictEqual(r4c.killed[0].kind, K.ZOMBIE_QUEEN);
  assert.strictEqual(r4c.extraTurn, true);
  assert.strictEqual(PROG.getKnightChain(s4).attackOverride, D.KNIGHT_TRAMPLE_ATTACK);
});

test('第二章二级僵尸盾：普通攻击只破盾，践踏状态 999 直接踩死', () => {
  const s = stateOf(2);
  beginTurn(s);
  s.species.level[K.KNIGHT] = 4;
  put(s, K.KNIGHT, 4, 4);
  const crew2 = put(s, K.ZOMBIE_CREW2, 2, 3);
  put(s, K.ZOMBIE_CREW, 8, 8);
  const r = PROG.playerAttackAction(s, { row: 4, col: 4 }, [{ row: 2, col: 3 }]);
  assert.strictEqual(r.killed.length, 0);
  assert.strictEqual(r.trample, null);
  assert.strictEqual(crew2.kind, K.ZOMBIE_CREW);
  assert.deepStrictEqual({ row: crew2.row, col: crew2.col }, { row: 1, col: 2 });
  assert.strictEqual(s.phase, D.PHASE.ZOMBIE_TURN);

  const s2 = stateOf(2);
  beginTurn(s2);
  s2.species.level[K.KNIGHT] = 4;
  put(s2, K.KNIGHT, 4, 4);
  put(s2, K.ZOMBIE_CREW, 2, 3);
  put(s2, K.ZOMBIE_CREW2, 3, 1);
  put(s2, K.ZOMBIE_GUARD2, 4, 3);
  put(s2, K.ZOMBIE_CREW, 8, 8);
  const r1 = PROG.playerAttackAction(s2, { row: 4, col: 4 }, [{ row: 2, col: 3 }]);
  assert.strictEqual(r1.extraTurn, true);
  assert.strictEqual(PROG.getKnightChain(s2).attackOverride, D.KNIGHT_TRAMPLE_ATTACK);
  const r2 = PROG.playerAttackAction(s2, { row: 2, col: 3 }, [{ row: 3, col: 1 }]);
  assert.strictEqual(r2.killed[0].kind, K.ZOMBIE_CREW2);
  assert.strictEqual(r2.trample.to.row, 3);
  const r3 = PROG.playerAttackAction(s2, { row: 3, col: 1 }, [{ row: 4, col: 3 }]);
  assert.strictEqual(r3.killed[0].kind, K.ZOMBIE_GUARD2);
  assert.strictEqual(r3.extraTurn, true);
});

test('铲掉连击中的马立即结束额外回合', () => {
  const s = stateOf(2);
  beginTurn(s);
  s.species.level[K.KNIGHT] = 3;
  put(s, K.KNIGHT, 4, 4);
  put(s, K.ZOMBIE_CREW, 2, 3);
  put(s, K.ZOMBIE_CREW, 8, 8);
  const r = PROG.playerAttackAction(s, { row: 4, col: 4 }, [{ row: 2, col: 3 }]);
  assert.strictEqual(r.extraTurn, true);
  assert.ok(PROG.getKnightChain(s));

  SH.buyItem(s, 'SHOVEL_WOOD');
  const chainBefore = PROG.getKnightChain(s);
  SH.useShovelOnPlant(s, 2, 3);
  const fin = PROG.endKnightChainByRemoval(s);
  assert.strictEqual(!!chainBefore, true);
  assert.strictEqual(fin.chainEnded, true);
  assert.strictEqual(fin.ended, false);
  assert.strictEqual(fin.timePaused, false);
  assert.strictEqual(PROG.getKnightChain(s), null);
  assert.strictEqual(s.phase, D.PHASE.ZOMBIE_TURN);
});

test('贪婪之瞳：攻击/陷阱/金铲掉钱，推车不掉钱，船长同样 25', () => {
  const s = stateOf(2);
  beginTurn(s);
  s.ownedItems.GREEDY_EYE = 1;
  s.species.level[K.KNIGHT] = 2;
  put(s, K.KNIGHT, 4, 4);
  put(s, K.ZOMBIE_CREW, 2, 3);
  put(s, K.ZOMBIE_CREW, 8, 8);
  const goldBefore = s.gold;
  const res = PROG.playerAttackAction(s, { row: 4, col: 4 }, [{ row: 2, col: 3 }]);
  assert.strictEqual(res.greedyRewards.length, 1);
  assert.strictEqual(res.greedyRewards[0].gold, 25);
  assert.strictEqual(s.gold, goldBefore + 25);

  const cartState = stateOf(2);
  cartState.ownedItems.GREEDY_EYE = 1;
  put(cartState, K.ZOMBIE_CREW, 8, 3);
  put(cartState, K.ZOMBIE_CREW, 7, 3);
  const cartBefore = cartState.gold;
  const cartRes = SH.buyItem(cartState, 'CART', { col: 3 });
  assert.strictEqual(cartRes.clearedZombies, 2);
  assert.strictEqual(cartState.gold, cartBefore - cartRes.price);

  const shovelState = stateOf(2);
  shovelState.ownedItems.GREEDY_EYE = 1;
  SH.buyItem(shovelState, 'SHOVEL_GOLD');
  put(shovelState, K.ZOMBIE_CREW, 8, 2);
  const shovelBefore = shovelState.gold;
  const killed = SH.goldKillZombie(shovelState, 8, 2);
  assert.strictEqual(killed.greedyReward.gold, 25);
  assert.strictEqual(shovelState.gold, shovelBefore + 25);

  const trapState = stateOf(2);
  trapState.ownedItems.GREEDY_EYE = 1;
  trapState.chapterState.trap = { row: 6, col: 1 };
  put(trapState, K.ZOMBIE_CREW, 6, 1);
  const trapBefore = trapState.gold;
  const trapEvt = BOSS.handleSpawnTrap(trapState);
  assert.strictEqual(trapEvt.greedyReward.gold, 25);
  assert.strictEqual(trapState.gold, trapBefore + 25);

  const bossState = stateOf(2);
  bossState.ownedItems.GREEDY_EYE = 1;
  const bossGold = bossState.gold;
  const reward = C.grantGreedyReward(bossState, K.ZOMBIE_CAPTAIN, { row: 8, col: 4 });
  assert.strictEqual(reward.gold, D.GREEDY_KILL_GOLD);
  assert.strictEqual(bossState.gold, bossGold + 25);

  assert.strictEqual(D.itemSpec(1, 'GREEDY_EYE').cost, 1500);
  assert.strictEqual(D.itemSpec(2, 'GREEDY_EYE').cost, 1500);
  const buyState = stateOf(2);
  buyState.gold = 100000;
  SH.buyItem(buyState, 'GREEDY_EYE');
  throwsReason(() => SH.buyItem(buyState, 'GREEDY_EYE'), 'greedy_eye_already_owned');
});

test('时空爆弹：行动后暂停一回合、过关吞掉、布阵可用', () => {
  const s = stateOf(2);
  beginTurn(s);
  put(s, K.ZOMBIE_CREW, 8, 8);
  const buy = SH.buyItem(s, 'TIME_BOMB');
  assert.strictEqual(buy.price, 350);
  assert.strictEqual(s.chapterState.timeBombArmed, true);
  assert.strictEqual(s.chapterState.timeBombUsed, true);
  const first = PROG.playerSkipAction(s);
  assert.strictEqual(first.timePaused, true);
  assert.strictEqual(first.ended, false);
  assert.strictEqual(s.phase, D.PHASE.PLAYER_TURN);
  assert.strictEqual(s.playerActed, false);
  assert.strictEqual(s.chapterState.timeBombArmed, false);
  throwsReason(() => SH.buyItem(s, 'TIME_BOMB'), 'time_bomb_already_used');
  const second = PROG.playerSkipAction(s);
  assert.strictEqual(second.timePaused, false);
  assert.strictEqual(s.phase, D.PHASE.ZOMBIE_TURN);

  const clearState = stateOf(2);
  clearState.phase = D.PHASE.PLAYER_TURN;
  ST.placeKing(clearState, 1, 1);
  clearState.chapterState.timeBombArmed = true;
  const cleared = PROG.playerSkipAction(clearState);
  assert.strictEqual(cleared.ended, true);
  assert.strictEqual(clearState.result, 'WAVE_CLEARED');
  assert.strictEqual(clearState.chapterState.timeBombArmed, false);

  const placeState = stateOf(2);
  SH.buyItem(placeState, 'TIME_BOMB');
  assert.strictEqual(placeState.chapterState.timeBombArmed, true);
  throwsReason(() => SH.buyItem(placeState, 'TIME_BOMB'), 'time_bomb_already_armed');

  const nextLevel = stateOf(2);
  nextLevel.chapterState.timeBombUsed = true;
  nextLevel.phase = D.PHASE.WON;
  PROG.advanceToNextLevel(nextLevel);
  assert.strictEqual(nextLevel.level, 2);
  assert.strictEqual(nextLevel.chapterState.timeBombUsed, false);
  nextLevel.chapterState.timeBombUsed = true;
  PROG.jumpToLevel(nextLevel, 3);
  assert.strictEqual(nextLevel.chapterState.timeBombUsed, false);
});

test('后·弹幕：Lv2 解锁、穿队友、400 金币、八方向命中并消耗行动', () => {
  const s = stateOf(2);
  beginTurn(s);
  s.species.level[K.QUEEN] = 2;
  const queen = put(s, K.QUEEN, 4, 4);
  put(s, K.PAWN, 4, 5);
  put(s, K.ZOMBIE_CREW, 4, 6);
  put(s, K.ZOMBIE_CREW, 6, 6);
  put(s, K.ZOMBIE_CREW, 8, 1);
  const targets = R.queenBarrageTargets(queen, s.board);
  assert.ok(targets.some((t) => t.row === 4 && t.col === 6));
  assert.ok(targets.some((t) => t.row === 6 && t.col === 6));
  assert.strictEqual(targets.some((t) => t.row === 4 && t.col === 5), false);
  const goldBefore = s.gold;
  const res = PROG.queenBarrageAction(s);
  assert.strictEqual(res.price, 400);
  assert.strictEqual(s.gold, goldBefore - 400);
  assert.strictEqual(res.killed.length, 2);
  assert.strictEqual(s.phase, D.PHASE.ZOMBIE_TURN);
  assert.strictEqual(s.playerActed, true);
  assert.ok(res.events.some((e) => e.type === 'barrage' && e.hits.length === 2));

  const noQueen = stateOf(2);
  beginTurn(noQueen);
  throwsReason(() => PROG.queenBarrageAction(noQueen), 'queen_barrage_unavailable');

  const lowLevel = stateOf(2);
  beginTurn(lowLevel);
  put(lowLevel, K.QUEEN, 4, 4);
  put(lowLevel, K.ZOMBIE_CREW, 4, 6);
  throwsReason(() => PROG.queenBarrageAction(lowLevel), 'queen_barrage_unavailable');

  const poor = stateOf(2);
  beginTurn(poor);
  poor.gold = 399;
  poor.species.level[K.QUEEN] = 2;
  put(poor, K.QUEEN, 4, 4);
  put(poor, K.ZOMBIE_CREW, 4, 6);
  throwsReason(() => PROG.queenBarrageAction(poor), 'insufficient_gold');
});

test('车冲撞：己方植物阻挡目标枚举，钢铁之臂不阻止冲撞', () => {
  assert.strictEqual(D.itemSpec(2, 'STEEL_ARM').cost, 250);
  assert.strictEqual(D.itemSpec(2, 'SUPER_POTION').cost, 700);

  const s = stateOf(2);
  beginTurn(s);
  const rookA = put(s, K.ROOK, 2, 1, { armored: true });
  const rookB = put(s, K.ROOK, 2, 2, { armored: true });
  put(s, K.ZOMBIE_CREW, 2, 4);
  put(s, K.ZOMBIE_CREW, 7, 8);

  const targetsA = R.rookChargeTargets(rookA, s.board);
  assert.strictEqual(targetsA.some((t) => t.row === 2 && t.col === 4), false);
  const targetsB = R.rookChargeTargets(rookB, s.board);
  assert.strictEqual(targetsB.some((t) => t.row === 2 && t.col === 4), true);

  throwsReason(() => PROG.playerAttackAction(s, { row: 2, col: 1 }, [{ row: 2, col: 4 }]), 'no_target');
  const res = PROG.playerAttackAction(s, { row: 2, col: 2 }, [{ row: 2, col: 4 }]);
  assert.ok(res.killed.some((k) => k.kind === K.ZOMBIE_CREW));
  assert.strictEqual(s.phase, D.PHASE.ZOMBIE_TURN);
});

test('钢铁之臂：象不后撤、马不践踏连击，攻击照常结算', () => {
  const bishopState = stateOf(2);
  beginTurn(bishopState);
  const bishop = put(bishopState, K.BISHOP, 4, 4, { armored: true });
  put(bishopState, K.ZOMBIE_CREW, 6, 6);
  put(bishopState, K.ZOMBIE_CREW, 8, 8);
  const bres = PROG.playerAttackAction(bishopState, { row: 4, col: 4 }, [{ row: 6, col: 6 }]);
  assert.ok(bres.killed.some((k) => k.kind === K.ZOMBIE_CREW));
  assert.deepStrictEqual({ row: bishop.row, col: bishop.col }, { row: 4, col: 4 });
  assert.strictEqual(bres.events.some((e) => e.type === 'recoil_move' || e.type === 'recoil_death'), false);

  const plainState = stateOf(2);
  beginTurn(plainState);
  const plainBishop = put(plainState, K.BISHOP, 4, 4);
  put(plainState, K.ZOMBIE_CREW, 6, 6);
  put(plainState, K.ZOMBIE_CREW, 8, 8);
  const pres = PROG.playerAttackAction(plainState, { row: 4, col: 4 }, [{ row: 6, col: 6 }]);
  assert.deepStrictEqual({ row: plainBishop.row, col: plainBishop.col }, { row: 3, col: 3 });
  assert.ok(pres.events.some((e) => e.type === 'recoil_move'));

  const knightState = stateOf(2);
  beginTurn(knightState);
  knightState.species.level[K.KNIGHT] = 3;
  const knight = put(knightState, K.KNIGHT, 4, 4, { armored: true });
  put(knightState, K.ZOMBIE_CREW, 2, 3);
  put(knightState, K.ZOMBIE_CREW, 3, 1);
  put(knightState, K.ZOMBIE_CREW, 8, 8);
  const kres = PROG.playerAttackAction(knightState, { row: 4, col: 4 }, [{ row: 2, col: 3 }]);
  assert.ok(kres.killed.some((k) => k.kind === K.ZOMBIE_CREW));
  assert.strictEqual(!!kres.extraTurn, false);
  assert.deepStrictEqual({ row: knight.row, col: knight.col }, { row: 4, col: 4 });
  assert.strictEqual(PROG.getKnightChain(knightState), null);
  assert.strictEqual(kres.events.some((e) => e.type === 'trample'), false);
  assert.strictEqual(knightState.phase, D.PHASE.ZOMBIE_TURN);
});

test('存档保存时空爆弹/践踏连击/贪婪之瞳', () => {
  const s = stateOf(2);
  s.ownedItems.GREEDY_EYE = 1;
  s.chapterState.timeBombArmed = true;
  s.chapterState.timeBombUsed = true;
  const knight = put(s, K.KNIGHT, 2, 3);
  s.chapterState.knightChain = { row: 2, col: 3, attackOverride: D.KNIGHT_TRAMPLE_ATTACK };
  const data = STORE.toSaveData(s);
  assert.strictEqual(data.version, 7);
  const s2 = stateOf(2);
  STORE.applySaveData(s2, data);
  assert.strictEqual(s2.ownedItems.GREEDY_EYE, 1);
  assert.strictEqual(s2.chapterState.timeBombArmed, true);
  assert.strictEqual(s2.chapterState.timeBombUsed, true);
  assert.deepStrictEqual(s2.chapterState.knightChain, {
    row: 2,
    col: 3,
    attackOverride: D.KNIGHT_TRAMPLE_ATTACK
  });
  assert.strictEqual(B.getCell(s2.board, 2, 3).id, knight.id);
});
