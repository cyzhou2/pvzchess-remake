// training.test.cjs — 训练场（chapter 0）5 关教学回归测试
'use strict';

const test = require('node:test');
const assert = require('node:assert');

const D = require('../js/data.js');
const B = require('../js/board.js');
const R = require('../js/rules.js');
const U = require('../js/upgrades.js');
const SH = require('../js/shop.js');
const ST = require('../js/state.js');
const AI = require('../js/ai.js');
const PROG = require('../js/progression.js');
const STORE = require('../js/storage.js');

const K = D.KIND;

function memStore() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key(i) { return Array.from(m.keys())[i] || null; },
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { m.set(k, String(v)); },
    removeItem(k) { m.delete(k); }
  };
}

function zombiesOf(s) {
  return B.listPieces(s.board).filter((p) => p.owner === D.OWNER.ZOMBIE);
}

function plantsOf(s) {
  return B.listPieces(s.board).filter((p) => p.owner === D.OWNER.PLANT && p.kind !== K.KING);
}

test('训练场配置：chapter 0 沿用第一章规则与 5 关教学', () => {
  assert.strictEqual(D.TRAINING.days, 5);
  assert.strictEqual(D.totalLevels(0), 5);
  assert.strictEqual(D.chapterOf(0), 1);
  assert.strictEqual(D.initialGold(0), 10000);
  assert.deepStrictEqual(
    D.TRAINING.levels.slice(1).map((l) => l.goal),
    ['tutorial', 'tutorial', 'tutorial', 'tutorial', 'tutorial']
  );
  assert.deepStrictEqual(D.buildLevel(0, 1), []);
  assert.ok(D.buildLevel(0, 2).length > 0, 'lesson 2 layout');
  assert.ok(D.buildLevel(0, 3).length > 0, 'lesson 3 layout');
  assert.deepStrictEqual(D.buildLevel(0, 4), []);
  assert.deepStrictEqual(D.buildLevel(0, 5), []);
  for (let lv = 1; lv <= 5; lv += 1) {
    assert.ok(D.trainingLevel(lv).hint.length > 0);
    assert.ok(D.trainingEntry(lv), '入口快照 ' + lv);
    assert.ok(D.trainingEntry(lv).species, '入口兵种等级 ' + lv);
  }
  ['l3Press', 'l4Opening', 'l4Group2', 'l5Scene', 'l5LastWave'].forEach((k) => {
    assert.ok(D.TRAINING.waves[k], '波次 ' + k);
  });
  assert.strictEqual(D.ITEMS.GOLD_GAINER_PLUS.name, '金币人+');
  assert.ok(D.chapterConfig(0).story.opening.length > 0);
});

test('训练场创建：第 1 关等待脚本放王，补给 1 万金币', () => {
  const s = ST.createGameState({ chapter: 0, level: 1 });
  assert.strictEqual(s.chapter, 0);
  assert.strictEqual(s.gold, 10000);
  assert.strictEqual(s.phase, D.PHASE.PLACEMENT);
  assert.strictEqual(zombiesOf(s).length, 0);
  assert.strictEqual(plantsOf(s).length, 0);
  assert.strictEqual(R.findKing(s.board), null);

  const s2 = ST.createGameState({ chapter: 0, level: 2 });
  assert.strictEqual(s2.gold, 10000);
  assert.strictEqual(zombiesOf(s2).length, 7, 'a/b/c/d 列 6 兵 + h7 马');
  const fallback = plantsOf(s2)
    .map((p) => p.kind + '@' + p.row + ',' + p.col)
    .sort();
  assert.deepStrictEqual(fallback, [
    K.KNIGHT + '@1,2', K.BISHOP + '@1,3', K.QUEEN + '@1,4',
    K.ROOK + '@1,1', K.PAWN + '@4,8'
  ].sort());
  assert.ok(R.findKing(s2.board), '回退阵型补全王 e1');
});

test('训练第 1 关脚本：王放 e1 后生成 a8/c5/d8/g8 四只一级兵', () => {
  const script = D.TRAINING.script;
  assert.deepStrictEqual(script.king, { row: 1, col: 5 });
  assert.deepStrictEqual(
    script.pieces.map((p) => [p.kind, p.row, p.col]),
    [
      [K.ROOK, 1, 1],
      [K.KNIGHT, 1, 2],
      [K.BISHOP, 1, 3],
      [K.QUEEN, 1, 4],
      [K.PAWN, 4, 8]
    ]
  );
  const s = ST.createGameState({ chapter: 0, level: 1 });
  ST.placeKing(s, script.king.row, script.king.col);
  const spawned = ST.spawnTrainingZombies(s);
  assert.strictEqual(spawned.length, 4);
  const cells = zombiesOf(s)
    .map((z) => z.row + ',' + z.col)
    .sort();
  assert.deepStrictEqual(cells, ['5,3', '8,1', '8,4', '8,7'].sort());
  assert.ok(spawned.every((z) => z.kind === K.ZOMBIE_PAWN));
  assert.strictEqual(B.toAlgebraic(script.king.row, script.king.col), 'e1');
  assert.strictEqual(ST.spawnTrainingZombies(s).length, 0, '重复生成应跳过已占用格');
});

test('训练场 AI：僵尸只走正下方，正下方有植物才原地攻击', () => {
  const s = ST.createGameState({ chapter: 0, level: 1 });
  ST.placeKing(s, 1, 5);
  ST.spawnTrainingZombies(s);
  // c5 僵尸的左下角放一个诱饵植物：训练 AI 不允许斜走，应继续走向正下方 c4
  B.setCell(s.board, 4, 2, B.createPiece({ kind: K.PAWN, row: 4, col: 2, chapter: 1 }));
  // d8 僵尸正下方放植物：被挡住时只能原地攻击
  B.setCell(s.board, 7, 4, B.createPiece({ kind: K.PAWN, row: 7, col: 4, chapter: 1 }));

  const events = AI.runTrainingZombieTurn(s);
  const at = (row, col) => events.find((e) => e.from && e.from.row === row && e.from.col === col);
  const a8 = at(8, 1);
  const c5 = at(5, 3);
  const d8 = at(8, 4);
  const g8 = at(8, 7);
  assert.deepStrictEqual(a8.to, { row: 7, col: 1 });
  assert.deepStrictEqual(c5.to, { row: 4, col: 3 });
  assert.strictEqual(d8.action, 'attack');
  assert.deepStrictEqual(d8.target, { row: 7, col: 4 });
  assert.deepStrictEqual(g8.to, { row: 7, col: 7 });
  assert.ok(B.getCell(s.board, 4, 2), '斜下方的诱饵植物不应被攻击');
  assert.strictEqual(B.getCell(s.board, 7, 4), null, '正下方植物被击杀');
  const d8Zombie = B.getCell(s.board, 8, 4);
  assert.ok(d8Zombie && d8Zombie.owner === D.OWNER.ZOMBIE, '被挡住的僵尸没有移动');
});

test('训练第 1 关脚本流程：车→后→马→象依次击杀并推进第 2 关', () => {
  const s = ST.createGameState({ chapter: 0, level: 1 });
  ST.placeKing(s, 1, 5);
  ST.spawnTrainingZombies(s);
  const script = D.TRAINING.script;
  script.pieces.forEach((p) => {
    B.setCell(s.board, p.row, p.col, B.createPiece({
      kind: p.kind, row: p.row, col: p.col, chapter: 1
    }));
  });
  const pos = (kind) => {
    const p = B.listPieces(s.board).find((q) => q.owner === D.OWNER.PLANT && q.kind === kind);
    return { row: p.row, col: p.col };
  };
  const zombieAt = (row, col) => {
    const z = B.getCell(s.board, row, col);
    return !!z && z.owner === D.OWNER.ZOMBIE;
  };

  PROG.applyPreChoice(s, D.PRE_CHOICE.FIRST_STRIKE);
  PROG.startWave(s);
  assert.strictEqual(s.phase, D.PHASE.PLAYER_TURN);

  let res = PROG.playerAttackAction(s, pos(K.ROOK), [{ row: 8, col: 1 }]);
  assert.strictEqual(res.killed.length, 1);
  assert.strictEqual(s.phase, D.PHASE.ZOMBIE_TURN);
  let step = PROG.runZombieTurnStep(s);
  assert.strictEqual(step.ended, false);
  assert.ok(zombieAt(7, 4) && zombieAt(4, 3) && zombieAt(7, 7), '首轮僵尸各下一格');

  res = PROG.playerAttackAction(s, pos(K.QUEEN), [{ row: 7, col: 4 }]);
  assert.strictEqual(res.killed.length, 1);
  PROG.runZombieTurnStep(s);
  assert.ok(zombieAt(3, 3) && zombieAt(6, 7), 'c5→c3、g8→g6');

  res = PROG.playerAttackAction(s, pos(K.KNIGHT), [{ row: 3, col: 3 }]);
  assert.strictEqual(res.killed.length, 1);
  PROG.runZombieTurnStep(s);
  assert.ok(zombieAt(5, 7), 'g8 兵走到 g5');

  res = PROG.playerAttackAction(s, pos(K.BISHOP), [{ row: 5, col: 7 }]);
  assert.strictEqual(res.killed.length, 1);
  assert.strictEqual(res.ended, true);
  assert.strictEqual(s.phase, D.PHASE.WON);
  assert.strictEqual(PROG.countZombies(s.board), 0);

  const adv = PROG.advanceToNextLevel(s);
  assert.strictEqual(adv.finished, false);
  assert.strictEqual(s.level, 2);
  assert.strictEqual(s.gold, 10000);
  const zs = zombiesOf(s);
  assert.strictEqual(zs.length, 7);
  assert.deepStrictEqual(
    zs.map((z) => z.kind + '@' + z.row + ',' + z.col).sort(),
    [
      K.ZOMBIE_PAWN + '@8,1', K.ZOMBIE_PAWN + '@7,1', K.ZOMBIE_PAWN + '@6,1',
      K.ZOMBIE_PAWN + '@8,2', K.ZOMBIE_PAWN + '@7,3', K.ZOMBIE_PAWN + '@6,4',
      K.ZOMBIE_KNIGHT + '@7,8'
    ].sort()
  );
  // 第 1 关阵型保留到第 2 关，回退阵型不会重复补植物
  const kept = plantsOf(s).map((p) => p.kind + '@' + p.row + ',' + p.col).sort();
  assert.deepStrictEqual(kept, [
    K.KNIGHT + '@1,2', K.BISHOP + '@1,3', K.QUEEN + '@1,4',
    K.ROOK + '@1,1', K.PAWN + '@4,8'
  ].sort());
});

test('训练第 2 关 AI：同列叠罗汉逐格前进，脚本马 h7→g6→f4→d3', () => {
  const s = ST.createGameState({ chapter: 0, level: 2 });
  AI.runTrainingZombieTurn(s);
  assert.deepStrictEqual(
    zombiesOf(s).map((z) => z.row + ',' + z.col).sort(),
    ['5,1', '6,1', '7,1', '7,2', '6,3', '5,4', '6,7'].sort()
  );
  AI.runTrainingZombieTurn(s);
  assert.deepStrictEqual(
    zombiesOf(s).map((z) => z.row + ',' + z.col).sort(),
    ['4,1', '5,1', '6,1', '6,2', '5,3', '4,4', '4,6'].sort()
  );
  assert.ok(B.getCell(s.board, 4, 6), '马走到 f4');
  // 实际流程中 b/c/d 列三只兵已被象清掉；这里同样清场后再验证最后一步路线
  [[4, 4], [5, 3], [6, 2]].forEach(([r, c]) => B.setCell(s.board, r, c, null));
  AI.runTrainingZombieTurn(s);
  const knight = B.getCell(s.board, 3, 4);
  assert.ok(knight && knight.kind === K.ZOMBIE_KNIGHT, '马最后走到 d3 将军');
});

test('训练第 2 关布阵：能量豆换位、铲子半价、车象药水满级', () => {
  const s = ST.createGameState({ chapter: 0, level: 2 });
  PROG.applyPreChoice(s, D.PRE_CHOICE.LAYOUT);

  SH.relocatePlant(s, { row: 1, col: 3 }, { row: 1, col: 8 });
  SH.relocatePlant(s, { row: 1, col: 4 }, { row: 3, col: 2 });
  assert.ok(B.getCell(s.board, 1, 8).kind === K.BISHOP, '象到 h1');
  assert.ok(B.getCell(s.board, 3, 2).kind === K.QUEEN, '后到 b3');

  assert.strictEqual(SH.sellPlant(s, 1, 2), 125, '马返还半价');
  assert.strictEqual(SH.sellPlant(s, 4, 8), 50, '兵返还半价');
  assert.strictEqual(s.gold, 10175);
  assert.strictEqual(B.getCell(s.board, 1, 2), null);
  assert.strictEqual(B.getCell(s.board, 4, 8), null);

  U.applyPotion(s.species, K.ROOK);
  U.applyPotion(s.species, K.BISHOP);
  assert.strictEqual(s.species.level[K.ROOK], 4);
  assert.strictEqual(s.species.level[K.BISHOP], 4);
  const rook = B.getCell(s.board, 1, 1);
  const bishop = B.getCell(s.board, 1, 8);
  assert.ok(R.playerLegalMoves(rook, s.board, 4, 1).length > 0, '满级车可移动');
  assert.ok(R.playerLegalMoves(bishop, s.board, 4, 1).length > 0, '满级象可移动');
  assert.strictEqual(D.plantLevelStats(1, K.BISHOP, 4).attack, 60);
  assert.strictEqual(D.plantLevelStats(1, K.ROOK, 4).attack, 70);
});

function setupL2Battle() {
  const s = ST.createGameState({ chapter: 0, level: 2 });
  PROG.applyPreChoice(s, D.PRE_CHOICE.LAYOUT);
  SH.relocatePlant(s, { row: 1, col: 3 }, { row: 1, col: 8 });
  SH.relocatePlant(s, { row: 1, col: 4 }, { row: 3, col: 2 });
  SH.sellPlant(s, 1, 2);
  SH.sellPlant(s, 4, 8);
  U.applyPotion(s.species, K.ROOK);
  U.applyPotion(s.species, K.BISHOP);
  PROG.startWave(s);
  PROG.runZombieTurnStep(s);
  return s;
}

test('训练第 2 关：满级象穿透三兵，满级车清 a 列，后吃 d3 过关', () => {
  const s = setupL2Battle();
  assert.strictEqual(s.phase, D.PHASE.PLAYER_TURN);
  assert.ok(B.getCell(s.board, 5, 4) && B.getCell(s.board, 6, 3) && B.getCell(s.board, 7, 2),
    '僵尸首轮走到 d5/c6/b7');

  const bishopPos = { row: 1, col: 8 };
  const bishop = B.getCell(s.board, bishopPos.row, bishopPos.col);
  const targets = R.targetsAlongRay(
    bishop, R.playerAttackTargets(bishop, s.board, 4, 1), { row: 7, col: 2 }, 3);
  assert.deepStrictEqual(
    targets.map((t) => t.row + ',' + t.col).sort(),
    ['5,4', '6,3', '7,2'].sort()
  );
  let res = PROG.playerAttackAction(s, bishopPos, targets);
  assert.strictEqual(res.killed.length, 3, '象一发穿透三只兵');
  assert.strictEqual(s.phase, D.PHASE.ZOMBIE_TURN);

  PROG.runZombieTurnStep(s);
  assert.ok(B.getCell(s.board, 4, 1) && B.getCell(s.board, 5, 1) && B.getCell(s.board, 6, 1),
    '剩余三个兵前进到 a4/a5/a6');
  assert.ok(B.getCell(s.board, 4, 6), '马到 f4');

  const rookPos = { row: 1, col: 1 };
  const rook = B.getCell(s.board, rookPos.row, rookPos.col);
  const rookTargets = R.targetsAlongRay(
    rook, R.playerAttackTargets(rook, s.board, 4, 1), { row: 4, col: 1 }, 3);
  assert.deepStrictEqual(
    rookTargets.map((t) => t.row + ',' + t.col).sort(),
    ['4,1', '5,1', '6,1'].sort()
  );
  res = PROG.playerAttackAction(s, rookPos, rookTargets);
  assert.strictEqual(res.killed.length, 3, '车一发清掉 a4/a5/a6');
  assert.strictEqual(PROG.countZombies(s.board), 1);

  PROG.runZombieTurnStep(s);
  assert.strictEqual(s.phase, D.PHASE.PLAYER_TURN);
  const knight = B.getCell(s.board, 3, 4);
  assert.ok(knight && knight.kind === K.ZOMBIE_KNIGHT, '马走到 d3 将军');

  const queenPos = { row: 3, col: 2 };
  const queen = B.getCell(s.board, queenPos.row, queenPos.col);
  const queenTargets = R.targetsAlongRay(
    queen, R.playerAttackTargets(queen, s.board, 1, 1), { row: 3, col: 4 }, 1);
  res = PROG.playerAttackAction(s, queenPos, queenTargets);
  assert.strictEqual(res.killed.length, 1);
  assert.strictEqual(res.ended, true);
  assert.strictEqual(s.phase, D.PHASE.WON);
  assert.strictEqual(PROG.countZombies(s.board), 0);
});

test('训练第 2 关：双击 b7 或 d5 会被后抢走攻击，只能杀一只', () => {
  const s = setupL2Battle();
  const queenPos = { row: 3, col: 2 };
  const bishopPos = { row: 1, col: 8 };
  const queen = B.getCell(s.board, queenPos.row, queenPos.col);
  const bishop = B.getCell(s.board, bishopPos.row, bishopPos.col);
  assert.strictEqual(D.plantLevelStats(1, K.QUEEN, 1).attack, 100);
  assert.strictEqual(D.plantLevelStats(1, K.BISHOP, 4).attack, 60);

  [ { row: 7, col: 2 }, { row: 5, col: 4 } ].forEach((clicked) => {
    const queenHit = R.playerAttackTargets(queen, s.board, 1, 1)
      .some((t) => t.row === clicked.row && t.col === clicked.col);
    const bishopHit = R.playerAttackTargets(bishop, s.board, 4, 1)
      .some((t) => t.row === clicked.row && t.col === clicked.col);
    assert.ok(queenHit && bishopHit, '后与象都能打到 ' + clicked.row + ',' + clicked.col);
  });
  const c6 = { row: 6, col: 3 };
  assert.ok(R.playerAttackTargets(bishop, s.board, 4, 1)
    .some((t) => t.row === c6.row && t.col === c6.col), '象能打 c6');
  assert.ok(!R.playerAttackTargets(queen, s.board, 1, 1)
    .some((t) => t.row === c6.row && t.col === c6.col), '后打不到 c6');

  const queenTargets = R.targetsAlongRay(
    queen, R.playerAttackTargets(queen, s.board, 1, 1), { row: 7, col: 2 }, 1);
  const res = PROG.playerAttackAction(s, queenPos, queenTargets);
  assert.strictEqual(res.killed.length, 1, '后一次只能吃一只');
  assert.strictEqual(PROG.countZombies(s.board), 6);
  assert.ok(B.getCell(s.board, 6, 3) && B.getCell(s.board, 5, 4), 'c6/d5 仍在，未达成三杀');
});

test('训练第 3 关入口快照：车象已 Lv4、后在 b3、11 只射线僵尸兵；能量豆 + 8 次购买升后 Lv2，弹幕清场', () => {
  const s = ST.createGameState({ chapter: 0, level: 1 });
  s.gold = 5;
  s.species.level[K.BISHOP] = 1;
  B.setCell(s.board, 4, 4, B.createPiece({ kind: K.PAWN, row: 4, col: 4, chapter: 1 }));
  ST.applyTrainingEntry(s, 3);
  assert.strictEqual(s.level, 3);
  assert.strictEqual(s.phase, D.PHASE.PLACEMENT);
  assert.strictEqual(s.preChoice, null);
  assert.strictEqual(s.gold, 10000);
  assert.strictEqual(s.species.level[K.BISHOP], 4, '象已是 Lv4，不重置');
  assert.strictEqual(s.species.level[K.ROOK], 4, '车已是 Lv4，不重置');
  assert.strictEqual(s.species.level[K.QUEEN], 1);
  assert.strictEqual(s.species.level[K.PAWN], 1);
  assert.deepStrictEqual(
    plantsOf(s).map((p) => p.kind + '@' + p.row + ',' + p.col).sort(),
    [K.QUEEN + '@3,2', K.ROOK + '@1,1', K.BISHOP + '@1,8'].sort()
  );
  assert.strictEqual(B.getCell(s.board, 1, 5).kind, K.KING, '王 e1');
  // 后在 b3 的三条射线：a4、b4-b8、c4、d5、e6、f7、g8
  assert.deepStrictEqual(
    zombiesOf(s).map((z) => z.kind + '@' + z.row + ',' + z.col).sort(),
    [
      [4, 1], [4, 2], [5, 2], [6, 2], [7, 2], [8, 2], [4, 3], [5, 4], [6, 5], [7, 6], [8, 7]
    ].map(([r, c]) => K.ZOMBIE_PAWN + '@' + r + ',' + c).sort()
  );

  // 能量豆拖到【后】卡：后 +1 升级能量（三选一走 UPGRADE，不直接开波）
  PROG.applyPreChoice(s, D.PRE_CHOICE.UPGRADE, K.QUEEN);
  assert.strictEqual(s.species.energy[K.QUEEN], 1);
  assert.strictEqual(s.species.level[K.QUEEN], 1);
  assert.strictEqual(s.phase, D.PHASE.PLACEMENT);
  // 再连点【后】卡 8 次，100 金 1 点，凑满 9 点升 Lv2
  for (let i = 0; i < 8; i += 1) {
    assert.strictEqual(U.buyEnergy(s.species, s, K.QUEEN), 100);
  }
  assert.strictEqual(s.species.level[K.QUEEN], 2);
  assert.strictEqual(s.gold, 9200);
  // 后 Lv2 解锁「后·弹幕」：先手开波，花 400 金一发清掉 11 只
  s.firstStrikeActive = true;
  PROG.startWave(s);
  assert.strictEqual(s.phase, D.PHASE.PLAYER_TURN);
  const res = PROG.queenBarrageAction(s);
  assert.strictEqual(res.killed.length, 11, '八方向无限穿透清空射线');
  assert.strictEqual(res.price, 400);
  assert.strictEqual(res.ended, true);
  assert.strictEqual(PROG.countZombies(s.board), 0);
  assert.strictEqual(s.phase, D.PHASE.WON);
  assert.strictEqual(s.gold, 8800);
});

test('训练第 3 关压境兵：a8/b8/c8/d8 共 4 只，e 列留空', () => {
  const press = D.TRAINING.waves.l3Press;
  assert.strictEqual(press.length, 4);
  assert.ok(press.every((z) => z.kind === K.ZOMBIE_PAWN && z.col !== 5), 'e 列无僵尸，王 e1 安全');
  assert.deepStrictEqual(
    press.map((z) => z.row + ',' + z.col).sort(),
    ['8,1', '8,2', '8,3', '8,4'].sort()
  );
  const s = ST.createGameState({ chapter: 0, level: 1 });
  const spawned = ST.spawnTrainingWave(s, press);
  assert.strictEqual(spawned.length, 4);
  assert.strictEqual(ST.spawnTrainingWave(s, press).length, 0, '重复生成应跳过已占用格');
});

test('训练场入口快照：直接进入第 2/4/5 关还原「刚进关」局面，第 4/5 关清掉除王外植物', () => {
  const s = ST.createGameState({ chapter: 0, level: 1 });
  s.gold = 7;
  s.species.level[K.KNIGHT] = 4;
  B.setCell(s.board, 6, 6, B.createPiece({ kind: K.PAWN, row: 6, col: 6, chapter: 1 }));

  ST.applyTrainingEntry(s, 2);
  assert.strictEqual(s.level, 2);
  assert.strictEqual(s.gold, 10000);
  Object.values(s.species.level).forEach((lv) => assert.strictEqual(lv, 1));
  assert.strictEqual(PROG.countZombies(s.board), 7, 'T2_ZOMBIES 7 只');
  assert.deepStrictEqual(
    plantsOf(s).map((p) => p.kind + '@' + p.row + ',' + p.col).sort(),
    [
      K.KNIGHT + '@1,2', K.BISHOP + '@1,3', K.QUEEN + '@1,4',
      K.ROOK + '@1,1', K.PAWN + '@4,8'
    ].sort()
  );
  assert.strictEqual(B.getCell(s.board, 1, 5).kind, K.KING, '王 e1');

  ST.applyTrainingEntry(s, 4);
  assert.strictEqual(s.gold, 7600);
  assert.strictEqual(s.species.level[K.PAWN], 4);
  assert.strictEqual(s.species.level[K.KNIGHT], 1, '第 4 关马从 Lv1 开始');
  assert.strictEqual(s.species.level[K.BISHOP], 4);
  assert.strictEqual(s.species.level[K.ROOK], 4);
  assert.strictEqual(s.species.level[K.QUEEN], 2);
  assert.strictEqual(PROG.countZombies(s.board), 0);
  ST.clearTrainingPlants(s);
  assert.deepStrictEqual(
    B.listPieces(s.board).map((p) => p.kind + '@' + p.row + ',' + p.col),
    [K.KING + '@1,5']
  );

  ST.applyTrainingEntry(s, 5);
  assert.strictEqual(s.gold, 6450);
  assert.strictEqual(s.species.level[K.KNIGHT], 4);
  assert.strictEqual(s.species.level[K.QUEEN], 2);
  assert.strictEqual(s.ownedItems.FREE_CART_X8, 1, '推车×8 每局首次免费');
  ST.clearTrainingPlants(s);
  assert.deepStrictEqual(
    B.listPieces(s.board).map((p) => p.kind + '@' + p.row + ',' + p.col),
    [K.KING + '@1,5']
  );
});

test('训练第 4 关：Lv2 践踏落点、Lv3 连续击倒、Lv4 999 攻击秒后与象', () => {
  const s = ST.createGameState({ chapter: 0, level: 1 });
  ST.applyTrainingEntry(s, 4);
  ST.clearTrainingPlants(s);
  for (let i = 0; i < 3; i += 1) {
    assert.strictEqual(U.buyEnergy(s.species, s, K.KNIGHT), 100);
  }
  assert.strictEqual(s.species.level[K.KNIGHT], 2);
  SH.buyAndPlacePlant(s, K.KNIGHT, 3, 3);
  ST.spawnTrainingWave(s, D.TRAINING.waves.l4Opening);
  PROG.applyPreChoice(s, D.PRE_CHOICE.FIRST_STRIKE);
  PROG.startWave(s);
  assert.strictEqual(s.gold, 7050);
  assert.strictEqual(s.phase, D.PHASE.PLAYER_TURN);

  // Lv2：先手吃 a2 的僵尸兵，践踏落到 a2，没有额外回合
  let res = PROG.playerAttackAction(s, { row: 3, col: 3 }, [{ row: 2, col: 1 }]);
  assert.strictEqual(res.killed.length, 1);
  assert.ok(res.trample, '触发践踏');
  assert.deepStrictEqual(res.trample.to, { row: 2, col: 1 });
  assert.strictEqual(res.trample.extraTurn, false);
  assert.strictEqual(res.extraTurn, false);
  assert.strictEqual(s.phase, D.PHASE.ZOMBIE_TURN);
  // 其余两个兵压上来：b5→b4、d4→d3
  PROG.runZombieTurnStep(s);
  assert.ok(B.getCell(s.board, 4, 2) && B.getCell(s.board, 3, 4), 'b4 与 d3 各有一只僵尸兵');
  assert.strictEqual(s.phase, D.PHASE.PLAYER_TURN);

  // Lv3：连续击倒 b4 → d3，两次践踏都有额外回合
  for (let i = 0; i < 3; i += 1) U.buyEnergy(s.species, s, K.KNIGHT);
  assert.strictEqual(s.species.level[K.KNIGHT], 3);
  res = PROG.playerAttackAction(s, { row: 2, col: 1 }, [{ row: 4, col: 2 }]);
  assert.strictEqual(res.killed.length, 1);
  assert.strictEqual(res.trample.extraTurn, true);
  assert.strictEqual(res.extraTurn, true);
  assert.strictEqual(s.phase, D.PHASE.PLAYER_TURN);
  assert.deepStrictEqual(s.chapterState.knightChain, { row: 4, col: 2, attackOverride: 0 });
  // 教程在连击第二下之前放出 f4 兵、g2 后、h4 象
  ST.spawnTrainingWave(s, D.TRAINING.waves.l4Group2);
  res = PROG.playerAttackAction(s, { row: 4, col: 2 }, [{ row: 3, col: 4 }]);
  assert.strictEqual(res.killed.length, 1);
  assert.strictEqual(res.extraTurn, true);
  assert.strictEqual(PROG.countZombies(s.board), 3);

  // Lv4：践踏后本次行动攻击力 999 → f4 兵 → g2 后（90 血）→ h4 象
  for (let i = 0; i < 3; i += 1) U.buyEnergy(s.species, s, K.KNIGHT);
  assert.strictEqual(s.species.level[K.KNIGHT], 4);
  assert.strictEqual(s.gold, 6450);
  res = PROG.playerAttackAction(s, { row: 3, col: 4 }, [{ row: 4, col: 6 }]);
  assert.strictEqual(res.trample.attackOverride, D.KNIGHT_TRAMPLE_ATTACK);
  assert.strictEqual(res.extraTurn, true);
  res = PROG.playerAttackAction(s, { row: 4, col: 6 }, [{ row: 2, col: 7 }]);
  assert.strictEqual(res.killed.length, 1);
  assert.strictEqual(res.trample.attackOverride, D.KNIGHT_TRAMPLE_ATTACK);
  assert.strictEqual(res.extraTurn, true);
  res = PROG.playerAttackAction(s, { row: 2, col: 7 }, [{ row: 4, col: 8 }]);
  assert.strictEqual(res.killed.length, 1);
  assert.strictEqual(res.ended, true);
  assert.strictEqual(s.phase, D.PHASE.WON);
  assert.strictEqual(PROG.countZombies(s.board), 0);
});

test('训练第 5 关：金币人+ 与金币人二选一、70 攻打 90 血后、时空爆弹、最后一波与推车×8 免费清屏', () => {
  const s = ST.createGameState({ chapter: 0, level: 1 });
  ST.applyTrainingEntry(s, 5);
  ST.clearTrainingPlants(s);
  assert.strictEqual(s.gold, 6450);
  assert.strictEqual(s.ownedItems.FREE_CART_X8, 1);

  assert.strictEqual(SH.buyItem(s, 'GOLD_GAINER_PLUS').price, 800);
  assert.strictEqual(s.ownedItems.GOLD_GAINER_PLUS, 1);
  assert.throws(() => SH.buyItem(s, 'GOLD_GAINER'), (e) => e.reason === 'gold_gainer_already_owned');
  assert.strictEqual(SH.buyItem(s, 'GREEDY_EYE').price, 1500);
  assert.strictEqual(s.ownedItems.GREEDY_EYE, 1);
  assert.strictEqual(s.gold, 4150);

  // 演示局面：e8 僵尸后 90 血 + e2 满级植物车 70 攻
  const scene = ST.placeTrainingScene(s);
  assert.strictEqual(scene.zombie.kind, K.ZOMBIE_QUEEN);
  assert.strictEqual(scene.zombie.hp, 90);
  assert.strictEqual(scene.plant.kind, K.ROOK);
  assert.strictEqual(scene.plant.hp, 70);
  assert.strictEqual(D.plantLevelStats(1, K.ROOK, 4).attack, 70);

  PROG.applyPreChoice(s, D.PRE_CHOICE.FIRST_STRIKE);
  PROG.startWave(s);
  let res = PROG.playerAttackAction(s, { row: 2, col: 5 }, [{ row: 8, col: 5 }]);
  assert.strictEqual(res.killed.length, 0, '70 打不死 90 血的僵尸后');
  assert.strictEqual(res.ended, false);
  assert.strictEqual(B.getCell(s.board, 8, 5).hp, 20, '僵尸后剩 20 血，正常回合会反杀车');
  assert.strictEqual(s.phase, D.PHASE.ZOMBIE_TURN);

  // 教程在第一次攻击后把回合还给玩家：购买时空爆弹（每关限一次），第二发击杀
  s.phase = D.PHASE.PLAYER_TURN;
  s.playerActed = false;
  s.result = null;
  const tb = SH.buyItem(s, 'TIME_BOMB');
  assert.strictEqual(tb.price, 350);
  assert.strictEqual(s.chapterState.timeBombArmed, true);
  assert.strictEqual(s.chapterState.timeBombUsed, true);
  assert.throws(() => SH.buyItem(s, 'TIME_BOMB'), (e) => e.reason === 'time_bomb_already_armed');
  res = PROG.playerAttackAction(s, { row: 2, col: 5 }, [{ row: 8, col: 5 }]);
  assert.strictEqual(res.killed.length, 1);
  assert.strictEqual(res.greedyRewards.length, 1, '贪婪之瞳每击杀 +25 金');
  assert.strictEqual(res.ended, true);
  assert.strictEqual(s.phase, D.PHASE.WON);
  assert.strictEqual(s.gold, 3825, '4150 - 350 + 25');

  // 最后一波：第 5-8 行每一格随机堆僵尸车 / 僵尸后（各 1/2）
  let n = 0;
  const lw = ST.spawnTrainingLastWave(s, () => { n += 1; return (n % 2) ? 0.1 : 0.9; });
  assert.strictEqual(lw.length, 32);
  assert.strictEqual(lw.filter((p) => p.kind === K.ZOMBIE_ROOK).length, 16);
  assert.strictEqual(lw.filter((p) => p.kind === K.ZOMBIE_QUEEN).length, 16);
  assert.ok(lw.every((p) => p.row >= 5 && p.row <= 8));
  assert.strictEqual(PROG.countZombies(s.board), 32);

  // 小推车清一列；推车×8 本局首次免费，清全屏直接过关
  const c1 = SH.buyItem(s, 'CART', { col: 1 });
  assert.strictEqual(c1.price, 500);
  assert.strictEqual(c1.clearedZombies, 4);
  assert.strictEqual(s.gold, 3325);
  const cx = SH.buyItem(s, 'CART_X8');
  assert.strictEqual(cx.price, 0);
  assert.strictEqual(cx.clearedZombies, 28);
  assert.strictEqual(s.ownedItems.FREE_CART_X8, 0);
  assert.strictEqual(s.gold, 3325);
  assert.strictEqual(PROG.checkEndOfLevel(s), true);
  assert.strictEqual(s.phase, D.PHASE.WON);
});

test('训练场存档：chapter 0 保留、关卡上限 5、槽位可写可回溯', () => {
  const s = ST.createGameState({ chapter: 0, level: 2 });
  ST.placeKing(s, 1, 4);
  const starts = {};
  STORE.recordLevelStart(starts, s);
  const data = STORE.toSaveData(s, { levelStarts: starts });
  assert.strictEqual(data.chapter, 0);

  const store = memStore();
  assert.strictEqual(STORE.writeChapterSlot(0, 1, data, store), true);
  const loaded = STORE.loadChapterSlot(0, 1, store);
  assert.strictEqual(loaded.chapter, 0);
  assert.strictEqual(STORE.countChapterSaves(0, store), 1);

  const restored = ST.createGameState({ chapter: 0, level: 1 });
  STORE.applySaveData(restored, loaded);
  assert.strictEqual(restored.chapter, 0);
  assert.strictEqual(restored.level, 2);

  const clamped = STORE.toSaveData(s, { levelStarts: starts });
  clamped.level = 99;
  STORE.applySaveData(restored, clamped);
  assert.strictEqual(restored.level, 5);

  const snap = STORE.rewindSaveData(loaded, 2);
  assert.ok(snap);
  assert.strictEqual(snap.chapter, 0);
  assert.strictEqual(snap.level, 2);
});

test('训练场第 5 关结束后总进度算通关', () => {
  const s = ST.createGameState({ chapter: 0, level: 5 });
  s.phase = D.PHASE.WON;
  const adv = PROG.advanceToNextLevel(s);
  assert.strictEqual(adv.finished, true);
  assert.strictEqual(s.result, 'WON');
  assert.strictEqual(s.phase, D.PHASE.WON);
});
