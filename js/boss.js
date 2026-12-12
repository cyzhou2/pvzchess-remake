// boss.js — 第二章第 20 天僵尸船长：召唤、扣血、变身、陷阱联动
(function (global) {
  'use strict';

  var IS_NODE = (typeof module !== 'undefined' && module.exports);
  var D = IS_NODE ? require('./data.js') : global.PVZ.D;
  var B = IS_NODE ? require('./board.js') : global.PVZ.board;
  var C = IS_NODE ? require('./combat.js') : global.PVZ.combat;

  var KIND = D.KIND;
  var OWNER = D.OWNER;
  var ECO = D.CH2_ECONOMY;

  function shuffle(arr, rand) {
    rand = rand || Math.random;
    for (var i = arr.length - 1; i > 0; i -= 1) {
      var j = Math.floor(rand() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function emptyCells(board, rows) {
    var out = [];
    rows.forEach(function (row) {
      for (var col = 1; col <= D.BOARD_SIZE; col += 1) {
        if (B.getCell(board, row, col) === null) out.push({ row: row, col: col });
      }
    });
    return shuffle(out);
  }

  function findBoss(board) {
    var pieces = B.listPieces(board);
    for (var i = 0; i < pieces.length; i += 1) {
      if (pieces[i].kind === KIND.ZOMBIE_CAPTAIN) return pieces[i];
    }
    return null;
  }

  function ensureState(state) {
    if (!state.chapterState) state.chapterState = {};
    if (!state.chapterState.boss) {
      state.chapterState.boss = { wavesSummoned: 0, transformed: false };
    }
    return state.chapterState.boss;
  }

  function initForLevel(state) {
    if (state.chapter !== 2 || state.level !== 20) {
      state.chapterState.boss = null;
      return;
    }
    state.chapterState.boss = { wavesSummoned: 0, transformed: false };
  }

  function summonBag() {
    var bag = [];
    for (var i = 0; i < 8; i += 1) bag.push(KIND.ZOMBIE_CREW2);
    for (var k = 0; k < 2; k += 1) bag.push(KIND.ZOMBIE_SABER2);
    for (var b = 0; b < 2; b += 1) bag.push(KIND.ZOMBIE_GUNNER2);
    for (var r = 0; r < 2; r += 1) bag.push(KIND.ZOMBIE_GUARD2);
    bag.push(KIND.ZOMBIE_QM);
    return bag;
  }

  function transformBoss(state, removedBoss) {
    var boss = removedBoss || findBoss(state.board);
    if (!boss) {
      var st = state.chapterState && state.chapterState.boss;
      if (st) st.transformed = true;
      return null;
    }
    var from = { row: boss.row, col: boss.col };
    if (B.getCell(state.board, boss.row, boss.col) === boss) B.setCell(state.board, boss.row, boss.col, null);
    var st = ensureState(state);
    st.transformed = true;
    st.wavesSummoned = st.wavesSummoned || 0;

    var kinds = [];
    for (var i = 0; i < 8; i += 1) kinds.push(KIND.ZOMBIE_CREW2);
    kinds.push(KIND.ZOMBIE_SABER2);
    kinds.push(KIND.ZOMBIE_GUNNER2);
    var cells = emptyCells(state.board, [6, 7, 8]);
    var spawned = [];
    for (var j = 0; j < kinds.length && j < cells.length; j += 1) {
      var piece = B.createPiece({
        kind: kinds[j],
        row: cells[j].row,
        col: cells[j].col,
        chapter: 2,
        canDive: false
      });
      B.setCell(state.board, cells[j].row, cells[j].col, piece);
      spawned.push(B.snapshotPiece(piece));
    }
    var trapEvent = handleSpawnTrap(state);
    return { action: 'boss_transform', from: from, spawned: spawned, kinds: kinds, trapEvent: trapEvent };
  }

  function summonWave(state, rand) {
    var boss = findBoss(state.board);
    var st = ensureState(state);
    if (!boss || st.transformed) return [];
    if (st.wavesSummoned >= ECO.BOSS_SUMMON_WAVES) {
      var evt = transformBoss(state);
      return evt ? [evt] : [];
    }
    var cells = emptyCells(state.board, [6, 7, 8]).slice(0, ECO.BOSS_SUMMON_COUNT);
    if (!cells.length) return [];
    var bag = shuffle(summonBag(), rand);
    var take = Math.min(ECO.BOSS_SUMMON_COUNT, cells.length);
    var spawned = [];
    for (var i = 0; i < take; i += 1) {
      var kind = bag[i];
      var piece = B.createPiece({
        kind: kind,
        row: cells[i].row,
        col: cells[i].col,
        chapter: 2,
        canDive: false
      });
      B.setCell(state.board, cells[i].row, cells[i].col, piece);
      spawned.push(B.snapshotPiece(piece));
    }
    st.wavesSummoned += 1;
    boss.hp -= ECO.BOSS_SUMMON_COST;
    if (boss.hp < 0) boss.hp = 0;
    var summonTrapEvent = handleSpawnTrap(state);
    var events = [{
      action: 'boss_summon',
      wave: st.wavesSummoned,
      totalWaves: ECO.BOSS_SUMMON_WAVES,
      spawned: spawned,
      hpAfter: boss.hp,
      kind: KIND.ZOMBIE_CAPTAIN,
      id: boss.id,
      trapEvent: summonTrapEvent
    }];
    if (boss.hp <= 0) {
      var transform = transformBoss(state);
      if (transform) events.push(transform);
    }
    return events;
  }

  function countNonBossZombies(state) {
    return B.listPieces(state.board).filter(function (p) {
      return p.owner === OWNER.ZOMBIE && p.kind !== KIND.ZOMBIE_CAPTAIN;
    }).length;
  }

  function actBoss(state, rand) {
    if (state.chapter !== 2 || state.level !== 20) return [];
    var boss = findBoss(state.board);
    if (!boss) return [];
    if (boss.hp <= 0) {
      var evt = transformBoss(state);
      return evt ? [evt] : [];
    }
    if (countNonBossZombies(state) > 0) return [];
    var st = ensureState(state);
    if (st.wavesSummoned >= ECO.BOSS_SUMMON_WAVES) {
      var done = transformBoss(state);
      return done ? [done] : [];
    }
    return summonWave(state, rand);
  }

  // 玩家攻击/陷阱后触发变身
  function afterDamage(state, killedBoss) {
    if (killedBoss && killedBoss.kind === KIND.ZOMBIE_CAPTAIN) return transformBoss(state, killedBoss);
    var boss = findBoss(state.board);
    if (!boss) return null;
    if (boss.hp <= 0) return transformBoss(state, boss);
    return null;
  }

  // 僵尸在陷阱格出生：普通僵尸即死，船长扣 15 血
  function handleSpawnTrap(state) {
    var trap = state.chapterState && state.chapterState.trap;
    if (!trap) return null;
    var cell = B.getCell(state.board, trap.row, trap.col);
    if (!cell || cell.owner !== OWNER.ZOMBIE) return null;
    var at = { row: trap.row, col: trap.col };
    if (cell.kind === KIND.ZOMBIE_CAPTAIN) {
      cell.hp -= ECO.TRAP_BOSS_DAMAGE;
      if (cell.hp < 0) cell.hp = 0;
      state.chapterState.trap = null;
      var transform = cell.hp <= 0 ? transformBoss(state) : null;
      var bossReward = transform ? C.grantGreedyReward(state, KIND.ZOMBIE_CAPTAIN, at) : null;
      return {
        action: 'trap_boss',
        at: at,
        damage: ECO.TRAP_BOSS_DAMAGE,
        transformed: !!transform,
        transformEvent: transform,
        greedyReward: bossReward
      };
    }
    var kind = cell.kind;
    B.setCell(state.board, trap.row, trap.col, null);
    state.chapterState.trap = null;
    state.stats.kills += 1;
    var reward = C.grantGreedyReward(state, kind, at);
    state.log.push({ text: '陷阱触发：' + (D.KIND_LABEL[kind] || kind) + ' 被消灭' });
    return { action: 'trap', kind: kind, at: at, greedyReward: reward };
  }

  // 僵尸移动后踩中陷阱
  function triggerTrapOnZombie(state, zombie) {
    var trap = state.chapterState && state.chapterState.trap;
    if (!trap) return null;
    if (zombie.row !== trap.row || zombie.col !== trap.col) return null;
    if (zombie.kind === KIND.ZOMBIE_CAPTAIN) {
      zombie.hp -= ECO.TRAP_BOSS_DAMAGE;
      if (zombie.hp < 0) zombie.hp = 0;
      state.chapterState.trap = null;
      var transform = zombie.hp <= 0 ? transformBoss(state) : null;
      var bossReward = transform ? C.grantGreedyReward(state, KIND.ZOMBIE_CAPTAIN, { row: trap.row, col: trap.col }) : null;
      return {
        action: 'trap_boss',
        at: { row: trap.row, col: trap.col },
        damage: ECO.TRAP_BOSS_DAMAGE,
        transformed: !!transform,
        transformEvent: transform,
        greedyReward: bossReward
      };
    }
    B.setCell(state.board, zombie.row, zombie.col, null);
    state.chapterState.trap = null;
    state.stats.kills += 1;
    var reward = C.grantGreedyReward(state, zombie.kind, { row: zombie.row, col: zombie.col });
    return { action: 'trap', kind: zombie.kind, at: { row: zombie.row, col: zombie.col }, greedyReward: reward };
  }

  var API = {
    findBoss: findBoss,
    ensureState: ensureState,
    initForLevel: initForLevel,
    summonWave: summonWave,
    transformBoss: transformBoss,
    countNonBossZombies: countNonBossZombies,
    actBoss: actBoss,
    afterDamage: afterDamage,
    handleSpawnTrap: handleSpawnTrap,
    triggerTrapOnZombie: triggerTrapOnZombie
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.boss = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
