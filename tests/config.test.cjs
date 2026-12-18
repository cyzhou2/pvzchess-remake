// config.test.cjs — config.js 数值入口 / 被击败变异开关 / 后·弹幕空放
'use strict';

const test = require('node:test');
const assert = require('node:assert');

const CFG = require('../js/config.js');
const D = require('../js/data.js');
const B = require('../js/board.js');
const R = require('../js/rules.js');
const C = require('../js/combat.js');
const SH = require('../js/shop.js');
const U = require('../js/upgrades.js');
const PROG = require('../js/progression.js');
const ST = require('../js/state.js');
const AI = require('../js/ai.js');
require('../js/ui-kit.js');
require('../js/replay.js');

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

function enableMutation() {
  const prev = CFG.DEFEATED_PLANT_MUTATES;
  CFG.DEFEATED_PLANT_MUTATES = true;
  return () => { CFG.DEFEATED_PLANT_MUTATES = prev; };
}

test('config.js 是数值唯一入口：植物/僵尸/道具/经济/规则表全部由 CFG 派生', () => {
  assert.strictEqual(D.CONFIG, CFG);
  assert.strictEqual(CFG.DEFEATED_PLANT_MUTATES, false);

  assert.strictEqual(D.BOARD_SIZE, CFG.BOARD.SIZE);
  assert.strictEqual(D.PLANT_ROW_MIN, CFG.BOARD.PLANT_ROW_MIN);
  assert.strictEqual(D.PLANT_ROW_MAX, CFG.BOARD.PLANT_ROW_MAX);
  assert.strictEqual(D.PROMOTION_ROW, CFG.BOARD.PROMOTION_ROW);
  assert.strictEqual(D.PAWN_PLANT_ROW, CFG.BOARD.PAWN_PLANT_ROW);

  [1, 2].forEach((ch) => {
    Object.keys(CFG.PLANTS[ch]).forEach((kind) => {
      const c = CFG.PLANTS[ch][kind];
      const spec = D.plantSpec(ch, kind);
      assert.strictEqual(spec.cost, c.cost, ch + ' ' + kind + ' cost');
      assert.strictEqual(spec.maxCount, c.maxCount);
      assert.strictEqual(spec.maxLevel, c.maxLevel);
      assert.deepStrictEqual(spec.upgradeEnergy, c.upgradeEnergy);
      assert.deepStrictEqual(D.plantLevelStats(ch, kind, 1), { attack: c.attackByLevel[0], hp: c.hpByLevel[0] });
      c.attackByLevel.forEach((atk, i) => {
        assert.deepStrictEqual(D.plantLevelStats(ch, kind, i + 1), { attack: atk, hp: c.hpByLevel[i] });
      });
      assert.deepStrictEqual(D.targetCounts(ch, kind), c.targets);
    });
    Object.keys(CFG.ZOMBIES[ch]).forEach((kind) => {
      const z = CFG.ZOMBIES[ch][kind];
      const dz = D.ZOMBIES[kind];
      assert.strictEqual(dz.attack, z.attack, kind + ' attack');
      assert.strictEqual(dz.hp, z.hp, kind + ' hp');
      assert.strictEqual(dz.iqBase, z.iqBase, kind + ' iqBase');
      assert.strictEqual(dz.iqPrestige, z.iqPrestige, kind + ' iqPrestige');
      assert.strictEqual(dz.rank, z.rank, kind + ' rank');
      assert.strictEqual(dz.level, z.level, kind + ' level');
    });
    Object.keys(CFG.ITEMS[ch]).forEach((id) => {
      const c = CFG.ITEMS[ch][id];
      const spec = D.itemSpec(ch, id);
      assert.ok(spec, ch + ' ' + id + ' meta exists');
      assert.strictEqual(spec.cost, c.cost, ch + ' ' + id + ' cost');
      if (c.uses !== undefined) assert.strictEqual(spec.uses, c.uses);
      if (c.goldKills !== undefined) assert.strictEqual(spec.goldKills, c.goldKills);
    });
  });

  assert.strictEqual(D.ECONOMY.INITIAL_GOLD, CFG.ECONOMY.INITIAL_GOLD);
  assert.strictEqual(D.CH2_ECONOMY.INITIAL_GOLD, CFG.CHAPTER_ECONOMY[2].INITIAL_GOLD);
  assert.strictEqual(D.CH2_ECONOMY.BOSS_SUMMON_COST, CFG.CHAPTER_ECONOMY[2].BOSS_SUMMON_COST);
  assert.strictEqual(D.CH2_ECONOMY.BOSS_SUMMON_WAVES, CFG.CHAPTER_ECONOMY[2].BOSS_SUMMON_WAVES);
  assert.strictEqual(D.CH2_ECONOMY.TRAP_BOSS_DAMAGE, CFG.CHAPTER_ECONOMY[2].TRAP_BOSS_DAMAGE);
  assert.strictEqual(D.initialGold(1), CFG.ECONOMY.INITIAL_GOLD);
  assert.strictEqual(D.initialGold(2), CFG.CHAPTER_ECONOMY[2].INITIAL_GOLD);
  assert.strictEqual(D.initialGold(0), CFG.TRAINING.INITIAL_GOLD);

  assert.strictEqual(D.GREEDY_KILL_GOLD, CFG.RULES.GREEDY_KILL_GOLD);
  assert.strictEqual(D.KNIGHT_TRAMPLE_ATTACK, CFG.RULES.KNIGHT_TRAMPLE_ATTACK);
  assert.strictEqual(D.QUEEN_BARRAGE_MIN_LEVEL, CFG.RULES.QUEEN_BARRAGE_MIN_LEVEL);
  assert.strictEqual(D.TIER2_IMMUNE_DAMAGE_MULTIPLIER, CFG.RULES.TIER2_IMMUNE_DAMAGE_MULTIPLIER);
  assert.strictEqual(D.ONLINE_PROBABILITY_CAP, CFG.RULES.ONLINE_PROBABILITY_CAP);

  assert.strictEqual(D.TRAINING.initialGold, CFG.TRAINING.INITIAL_GOLD);
  for (let lv = 1; lv <= D.TRAINING.days; lv += 1) {
    assert.strictEqual(D.trainingLevel(lv).gold, CFG.TRAINING.LESSON_GOLD[lv], 'lesson ' + lv + ' gold');
  }
});

test('被击败变异：开关默认关闭，僵尸攻击击杀植物不生成变异体', () => {
  assert.strictEqual(CFG.DEFEATED_PLANT_MUTATES, false);

  const s = stateOf(1);
  put(s, K.PAWN, 4, 4);
  const zombie = put(s, K.ZOMBIE_PAWN, 5, 4);
  const res = C.zombieAttack(s.board, zombie, { row: 4, col: 4 }, s);
  assert.ok(res.killed);
  assert.strictEqual(res.mutated, null);
  assert.strictEqual(B.getCell(s.board, 4, 4), null);
  assert.strictEqual(C.spawnMutant(s, s.board, res.killed), null);

  const s2 = stateOf(1);
  const king = put(s2, K.ZOMBIE_KING, 4, 4);
  put(s2, K.PAWN, 4, 5);
  const mutated = [];
  const slain = C.kingSlay(s2.board, king, s2, mutated);
  assert.strictEqual(slain.length, 1);
  assert.strictEqual(mutated.length, 0);
  assert.strictEqual(B.getCell(s2.board, 4, 5), null);
});

test('被击败变异：第一章植物等级映射到僵尸形态，超过形态数取最高形态', () => {
  const restore = enableMutation();
  try {
    const cases = [
      { plant: K.PAWN, level: 1, attacker: K.ZOMBIE_PAWN, expect: K.ZOMBIE_PAWN },
      { plant: K.PAWN, level: 2, attacker: K.ZOMBIE_QUEEN, expect: K.ZOMBIE_PAWN2 },
      { plant: K.PAWN, level: 4, attacker: K.ZOMBIE_QUEEN, expect: K.ZOMBIE_PAWN2 },
      { plant: K.KNIGHT, level: 3, attacker: K.ZOMBIE_QUEEN, expect: K.ZOMBIE_KNIGHT },
      { plant: K.BISHOP, level: 2, attacker: K.ZOMBIE_QUEEN, expect: K.ZOMBIE_BISHOP },
      { plant: K.ROOK, level: 1, attacker: K.ZOMBIE_QUEEN, expect: K.ZOMBIE_ROOK },
      { plant: K.QUEEN, level: 1, attacker: K.ZOMBIE_QUEEN, expect: K.ZOMBIE_QUEEN }
    ];
    cases.forEach((c) => {
      const s = stateOf(1);
      s.species.level[c.plant] = c.level;
      const victim = put(s, c.plant, 4, 4);
      const attacker = put(s, c.attacker, 5, 4);
      const res = C.zombieAttack(s.board, attacker, { row: 4, col: 4 }, s);
      const tag = c.plant + ' Lv' + c.level;
      assert.ok(res.killed, tag + ' killed');
      assert.ok(res.mutated, tag + ' mutated');
      const cell = B.getCell(s.board, 4, 4);
      assert.strictEqual(cell, res.mutated, tag + ' spawns in place');
      assert.strictEqual(cell.id, res.mutated.id);
      assert.strictEqual(cell.kind, c.expect, tag + ' kind');
      assert.strictEqual(cell.owner, D.OWNER.ZOMBIE);
      assert.strictEqual(cell.row, 4);
      assert.strictEqual(cell.col, 4);
      assert.strictEqual(cell.chapter, 1);
      assert.strictEqual(cell.hp, D.ZOMBIES[c.expect].hp, tag + ' hp');
      assert.strictEqual(cell.maxHp, D.ZOMBIES[c.expect].hp);
      assert.notStrictEqual(cell.id, victim.id);
    });

    assert.strictEqual(D.mutantZombieKind(1, K.KING, 1), K.ZOMBIE_KING);
    assert.strictEqual(D.mutantZombieKind(2, K.KING, 4), K.ZOMBIE_CAPTAIN);
    assert.strictEqual(D.mutantZombieKind(0, K.PAWN, 2), K.ZOMBIE_PAWN2); // 训练场按第一章映射
    assert.strictEqual(D.mutantZombieKind(1, K.PAWN, 4), K.ZOMBIE_PAWN2);
  } finally {
    restore();
  }
});

test('被击败变异：第二章兵种映射与等级封顶', () => {
  const restore = enableMutation();
  try {
    const cases = [
      { plant: K.PAWN, level: 1, expect: K.ZOMBIE_CREW },
      { plant: K.PAWN, level: 2, expect: K.ZOMBIE_CREW2 },
      { plant: K.PAWN, level: 4, expect: K.ZOMBIE_CREW2 },
      { plant: K.KNIGHT, level: 1, expect: K.ZOMBIE_SABER },
      { plant: K.KNIGHT, level: 4, expect: K.ZOMBIE_SABER2 },
      { plant: K.BISHOP, level: 1, expect: K.ZOMBIE_GUNNER },
      { plant: K.BISHOP, level: 3, expect: K.ZOMBIE_GUNNER2 },
      { plant: K.ROOK, level: 1, expect: K.ZOMBIE_GUARD },
      { plant: K.ROOK, level: 2, expect: K.ZOMBIE_GUARD2 },
      { plant: K.ROOK, level: 4, expect: K.ZOMBIE_GUARD2 },
      { plant: K.QUEEN, level: 1, expect: K.ZOMBIE_QM },
      { plant: K.QUEEN, level: 3, expect: K.ZOMBIE_QM }
    ];
    cases.forEach((c) => {
      const s = stateOf(2);
      s.species.level[c.plant] = c.level;
      put(s, c.plant, 4, 4);
      const captain = put(s, K.ZOMBIE_CAPTAIN, 5, 4);
      const res = C.zombieAttack(s.board, captain, { row: 4, col: 4 }, s);
      const tag = 'ch2 ' + c.plant + ' Lv' + c.level;
      assert.ok(res.mutated, tag + ' mutated');
      const cell = B.getCell(s.board, 4, 4);
      assert.strictEqual(cell.kind, c.expect, tag + ' kind');
      assert.strictEqual(cell.owner, D.OWNER.ZOMBIE);
      assert.strictEqual(cell.chapter, 2);
      assert.strictEqual(cell.hp, D.ZOMBIES[c.expect].hp);
    });
  } finally {
    restore();
  }
});

test('被击败变异：钢铁之臂免疫不变异；尸王处决进 mutatedOut；出售不变异', () => {
  const restore = enableMutation();
  try {
    const s = stateOf(1);
    const armored = put(s, K.PAWN, 4, 4, { armored: true });
    const zombie = put(s, K.ZOMBIE_PAWN, 5, 4);
    assert.strictEqual(R.zombieAttacks(zombie, s.board).length, 0);
    const blocked = C.zombieAttack(s.board, zombie, { row: 4, col: 4 }, s);
    assert.strictEqual(blocked.blocked, true);
    assert.strictEqual(blocked.killed, null);
    assert.strictEqual(blocked.mutated, null);
    assert.strictEqual(B.getCell(s.board, 4, 4), armored);

    const sk = stateOf(1);
    sk.species.level[K.ROOK] = 4;
    const king = put(sk, K.ZOMBIE_KING, 4, 4);
    put(sk, K.PAWN, 4, 5);
    put(sk, K.ROOK, 3, 3);
    put(sk, K.PAWN, 5, 4, { armored: true });
    const mutated = [];
    const slain = C.kingSlay(sk.board, king, sk, mutated);
    assert.strictEqual(slain.length, 2);
    assert.strictEqual(mutated.length, 2);
    assert.deepStrictEqual(mutated.map((m) => m.kind).sort(), [K.ZOMBIE_PAWN, K.ZOMBIE_ROOK].sort());
    assert.strictEqual(B.getCell(sk.board, 4, 5).kind, K.ZOMBIE_PAWN);
    assert.strictEqual(B.getCell(sk.board, 3, 3).kind, K.ZOMBIE_ROOK);
    assert.strictEqual(B.getCell(sk.board, 3, 3).owner, D.OWNER.ZOMBIE);
    assert.strictEqual(B.getCell(sk.board, 5, 4).owner, D.OWNER.PLANT);
    assert.strictEqual(B.getCell(sk.board, 5, 4).armored, true);
    assert.strictEqual(B.getCell(sk.board, 4, 4).kind, K.ZOMBIE_KING);

    const ss = stateOf(2);
    put(ss, K.PAWN, 2, 3);
    const goldBefore = ss.gold;
    const refund = SH.sellPlant(ss, 2, 3);
    assert.strictEqual(refund, Math.floor(CFG.PLANTS[2].PAWN.cost * CFG.ECONOMY.SELL_REFUND_RATIO));
    assert.strictEqual(ss.gold, goldBefore + refund);
    assert.strictEqual(B.getCell(ss.board, 2, 3), null);
  } finally {
    restore();
  }
});

test('被击败变异：僵尸回合当回合不行动，下回合才行动；攻击事件带 mutated 快照', () => {
  const restore = enableMutation();
  try {
    const s = stateOf(1);
    const zombie = put(s, K.ZOMBIE_PAWN, 6, 4);
    put(s, K.PAWN, 5, 4);
    const events = AI.runZombieTurn(s, () => 0.99);
    assert.strictEqual(events.length, 1);
    const ev = events[0];
    assert.strictEqual(ev.action, 'attack');
    assert.strictEqual(ev.id, zombie.id);
    assert.ok(ev.mutated);
    assert.strictEqual(ev.mutated.kind, K.ZOMBIE_PAWN);
    assert.strictEqual(ev.mutated.row, 5);
    assert.strictEqual(ev.mutated.col, 4);
    const mutant = B.getCell(s.board, 5, 4);
    assert.ok(mutant);
    assert.strictEqual(mutant.kind, K.ZOMBIE_PAWN);
    assert.notStrictEqual(mutant.id, zombie.id);

    const nextEvents = AI.runZombieTurn(s, () => 0.99);
    assert.ok(nextEvents.some((e) => e.id === mutant.id && e.action === 'move'));
  } finally {
    restore();
  }
});

test('被击败变异回放：攻击事件带 mutated 时原地生成变异体', async () => {
  const restore = enableMutation();
  try {
    const s = stateOf(1);
    const zombie = put(s, K.ZOMBIE_PAWN, 6, 4);
    const pawn = put(s, K.PAWN, 5, 4);
    const snapshot = B.snapshotBoard(s.board);
    const res = C.zombieAttack(s.board, zombie, { row: 5, col: 4 }, s);
    assert.ok(res.mutated);
    const mutant = res.mutated;
    const events = [{
      action: 'attack',
      kind: K.ZOMBIE_PAWN,
      id: zombie.id,
      from: { row: 6, col: 4 },
      target: { row: 5, col: 4 },
      targetKind: K.PAWN,
      damage: res.damage,
      killed: B.snapshotPiece(pawn),
      mutated: B.snapshotPiece(mutant),
      hpAfter: 0
    }];
    const seen = { spawned: false, message: '' };
    let replay = null;
    replay = global.PVZ.createReplay({
      audio: null,
      setMessage: (text) => { seen.message = text; },
      pushFx: (fx) => {
        if (fx.type === 'ring' && fx.color === '#8be06a') {
          const cell = B.getCell(replay.board(), 5, 4);
          seen.spawned = !!cell && cell.id === mutant.id && cell.kind === K.ZOMBIE_PAWN;
        }
      }
    });
    const done = replay.run(snapshot, events);
    replay.skip();
    await done;
    assert.strictEqual(seen.spawned, true);
    assert.ok(seen.message.indexOf('变异') >= 0);
    assert.strictEqual(replay.board(), null);
  } finally {
    restore();
  }
});

test('后·弹幕空放：射程内没有僵尸也能发动（扣金币与行动），事件带 8 条射线', () => {
  assert.deepStrictEqual(R.queenBarrageRays({ row: 4, col: 4 }), [
    { row: 1, col: 1 }, { row: 1, col: 7 }, { row: 7, col: 1 }, { row: 8, col: 8 },
    { row: 1, col: 4 }, { row: 8, col: 4 }, { row: 4, col: 1 }, { row: 4, col: 8 }
  ]);

  const s = stateOf(1);
  beginTurn(s);
  s.species.level[K.QUEEN] = 2;
  const queen = put(s, K.QUEEN, 4, 4);
  const zombie = put(s, K.ZOMBIE_PAWN, 5, 6);
  assert.strictEqual(R.queenBarrageTargets(queen, s.board).length, 0);
  const goldBefore = s.gold;
  const res = PROG.queenBarrageAction(s);
  assert.strictEqual(res.price, CFG.ITEMS[1].QUEEN_BARRAGE.cost);
  assert.strictEqual(s.gold, goldBefore - CFG.ITEMS[1].QUEEN_BARRAGE.cost);
  assert.strictEqual(res.killed.length, 0);
  assert.strictEqual(res.knocked.length, 0);
  assert.strictEqual(s.stats.kills, 0);
  assert.strictEqual(s.playerActed, true);
  assert.strictEqual(s.phase, D.PHASE.ZOMBIE_TURN);
  const ev = res.events.filter((e) => e.type === 'barrage')[0];
  assert.ok(ev);
  assert.deepStrictEqual(ev.hits, []);
  assert.strictEqual(ev.rays.length, 8);
  assert.ok(ev.rays.some((r) => r.row === 4 && r.col === 8));
  assert.ok(ev.rays.some((r) => r.row === 8 && r.col === 4));
  assert.strictEqual(B.getCell(s.board, 5, 6), zombie);
  assert.strictEqual(zombie.hp, zombie.maxHp);

  const s2 = stateOf(2);
  beginTurn(s2);
  s2.species.level[K.QUEEN] = 2;
  put(s2, K.QUEEN, 4, 4);
  put(s2, K.ZOMBIE_CREW, 5, 6);
  const gold2 = s2.gold;
  const res2 = PROG.queenBarrageAction(s2);
  assert.strictEqual(res2.killed.length, 0);
  assert.strictEqual(s2.gold, gold2 - CFG.ITEMS[2].QUEEN_BARRAGE.cost);
  assert.strictEqual(s2.phase, D.PHASE.ZOMBIE_TURN);
  assert.strictEqual(res2.events.filter((e) => e.type === 'barrage')[0].rays.length, 8);
});

test('后·弹幕空放：缺后 / 未到 Lv2 / 金币不足仍被拦截', () => {
  const noQueen = stateOf(1);
  beginTurn(noQueen);
  throwsReason(() => PROG.queenBarrageAction(noQueen), 'queen_barrage_unavailable');

  const lowLevel = stateOf(1);
  beginTurn(lowLevel);
  put(lowLevel, K.QUEEN, 4, 4);
  assert.strictEqual(R.queenBarrageTargets(B.getCell(lowLevel.board, 4, 4), lowLevel.board).length, 0);
  throwsReason(() => PROG.queenBarrageAction(lowLevel), 'queen_barrage_unavailable');

  const poor = stateOf(1);
  beginTurn(poor);
  poor.species.level[K.QUEEN] = 2;
  put(poor, K.QUEEN, 4, 4);
  put(poor, K.ZOMBIE_PAWN, 5, 6);
  poor.gold = CFG.ITEMS[1].QUEEN_BARRAGE.cost - 1;
  throwsReason(() => PROG.queenBarrageAction(poor), 'insufficient_gold');
  assert.strictEqual(poor.gold, CFG.ITEMS[1].QUEEN_BARRAGE.cost - 1);
  assert.strictEqual(poor.phase, D.PHASE.PLAYER_TURN);
  assert.strictEqual(poor.playerActed, false);
});
