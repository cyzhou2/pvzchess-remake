// ai.js — 僵尸 AI：智商两态（上线/离线）+ 行动顺序 + 能攻则攻否则移动否则不动
(function (global) {
  'use strict';

  var IS_NODE = (typeof module !== 'undefined' && module.exports);
  var D = IS_NODE ? require('./data.js') : global.PVZ.D;
  var B = IS_NODE ? require('./board.js') : global.PVZ.board;
  var R = IS_NODE ? require('./rules.js') : global.PVZ.rules;
  var C = IS_NODE ? require('./combat.js') : global.PVZ.combat;
  var BOSS = IS_NODE ? require('./boss.js') : global.PVZ.boss;

  var KIND = D.KIND;
  var OWNER = D.OWNER;

  // 威望排序 = 行动顺序：兵 → 二级兵 → 马 → 象 → 车 → 后 → 王
  var PRESTIGE_ORDER = [
    KIND.ZOMBIE_PAWN, KIND.ZOMBIE_PAWN2, KIND.ZOMBIE_KNIGHT,
    KIND.ZOMBIE_BISHOP, KIND.ZOMBIE_ROOK, KIND.ZOMBIE_QUEEN, KIND.ZOMBIE_KING
  ];

  // 第二章行动顺序：普通船员 L1/L2 → 刀手 L1/L2 → 枪手 L1/L2 → 特种警卫 L1/L2 → 水手长 → 船长
  var CH2_ORDER = [
    KIND.ZOMBIE_CREW, KIND.ZOMBIE_CREW2,
    KIND.ZOMBIE_SABER, KIND.ZOMBIE_SABER2,
    KIND.ZOMBIE_GUNNER, KIND.ZOMBIE_GUNNER2,
    KIND.ZOMBIE_GUARD, KIND.ZOMBIE_GUARD2,
    KIND.ZOMBIE_QM, KIND.ZOMBIE_CAPTAIN
  ];

  function prestigeIndex(kind) {
    if (D.ZOMBIES[kind] && typeof D.ZOMBIES[kind].rank === 'number') return D.ZOMBIES[kind].rank;
    return PRESTIGE_ORDER.indexOf(kind);
  }

  // 上线概率（0-100）= 基础智商 + 所有存活更高威望僵尸的威望智商之和，封顶 95
  // 留出 5% 离线随机移动，避免第二章高智商枪手原地不动导致僵局
  function onlineProbability(zombie, board) {
    var cfg = D.ZOMBIES[zombie.kind];
    var p = cfg.iqBase;
    var selfIdx = prestigeIndex(zombie.kind);
    B.listPieces(board).forEach(function (other) {
      if (other.owner !== OWNER.ZOMBIE) return;
      if (other.id === zombie.id) return;
      if (prestigeIndex(other.kind) > selfIdx) p += D.ZOMBIES[other.kind].iqPrestige;
    });
    return Math.min(D.ONLINE_PROBABILITY_CAP, p);
  }

  function isOnline(zombie, board, rand) {
    return rand() * 100 < onlineProbability(zombie, board);
  }

  // 选攻击目标：优先血量最低（白方王视为最低）
  function pickAttackTarget(board, targets) {
    var best = targets[0];
    var bestHp = Infinity;
    targets.forEach(function (t) {
      var cell = B.getCell(board, t.row, t.col);
      if (!cell) return;
      var hp = cell.kind === KIND.KING ? -1 : cell.hp;
      if (hp < bestHp) { bestHp = hp; best = t; }
    });
    return best;
  }

  function manhattan(a, b) {
    return Math.abs(a.row - b.row) + Math.abs(a.col - b.col);
  }

  // 趋利避害：选靠近白方王的移动
  function pickOnlineMove(moves, board) {
    var king = R.findKing(board);
    if (!king) return moves[0];
    var best = moves[0];
    var bestDist = Infinity;
    moves.forEach(function (m) {
      var d = manhattan(m, king);
      if (d < bestDist) { bestDist = d; best = m; }
    });
    return best;
  }

  function pickRandom(arr, rand) {
    return arr[Math.floor(rand() * arr.length)];
  }

  function moveZombie(board, zombie, dest) {
    B.setCell(board, zombie.row, zombie.col, null);
    zombie.row = dest.row;
    zombie.col = dest.col;
    B.setCell(board, dest.row, dest.col, zombie);
  }

  // 单只僵尸行动；返回 ZombieAction（entity 层事件形状，供回放/摘要）
  function actZombie(state, zombie, online, rand) {
    var board = state.board;
    if (zombie.kind === KIND.ZOMBIE_KING) {
      return actZombieKing(state, zombie, online, rand);
    }
    var attacks = R.zombieAttacks(zombie, board);
    if (attacks.length > 0) {
      var target = pickAttackTarget(board, attacks);
      var victim = B.getCell(board, target.row, target.col);
      if (!victim) return { action: 'idle' };
      var targetKind = victim.kind;
      var res = C.zombieAttack(board, zombie, target, state);
      return {
        action: 'attack',
        from: { row: zombie.row, col: zombie.col },
        target: target,
        targetKind: targetKind,
        damage: res.damage,
        killed: B.snapshotPiece(res.killed),
        mutated: B.snapshotPiece(res.mutated),
        hpAfter: res.killed ? 0 : victim.hp
      };
    }
    var moves = R.zombieMoves(zombie, board);
    if (moves.length === 0) return { action: 'idle' };
    var dest = online ? pickOnlineMove(moves, board) : pickRandom(moves, rand);
    var from = { row: zombie.row, col: zombie.col };
    moveZombie(board, zombie, dest);
    return { action: 'move', from: from, to: dest };
  }

  // 尸王：每回合 3 步，每步触发 3×3 强杀
  function actZombieKing(state, king, online, rand) {
    var events = [];
    for (var i = 0; i < 3; i += 1) {
      var moves = R.zombieMoves(king, state.board);
      if (moves.length === 0) break;
      var dest = online ? pickOnlineMove(moves, state.board) : pickRandom(moves, rand);
      var from = { row: king.row, col: king.col };
      moveZombie(state.board, king, dest);
      var mutated = [];
      var slain = C.kingSlay(state.board, king, state, mutated);
      events.push({
        step: i + 1,
        from: from,
        to: dest,
        slain: slain.map(B.snapshotPiece),
        mutated: mutated.map(B.snapshotPiece)
      });
    }
    return { action: 'king_move', events: events };
  }

  function ch2AttackEvent(state, zombie) {
    var board = state.board;
    var attacks = R.zombieAttacks(zombie, board);
    if (!attacks.length) return null;
    var target = pickAttackTarget(board, attacks);
    var victim = B.getCell(board, target.row, target.col);
    if (!victim) return null;
    var targetKind = victim.kind;
    var res = C.zombieAttack(board, zombie, target, state);
    return {
      action: 'attack',
      from: { row: zombie.row, col: zombie.col },
      target: target,
      targetKind: targetKind,
      damage: res.damage,
      killed: B.snapshotPiece(res.killed),
      mutated: B.snapshotPiece(res.mutated),
      hpAfter: res.killed ? 0 : victim.hp
    };
  }

  function ch2MoveEvent(state, zombie, dest) {
    var from = { row: zombie.row, col: zombie.col };
    moveZombie(state.board, zombie, dest);
    var events = [{ action: 'move', from: from, to: dest }];
    var trap = BOSS.triggerTrapOnZombie(state, zombie);
    if (trap) {
      events.push(trap);
      if (trap.transformEvent) events.push(trap.transformEvent);
      return { events: events, alive: false };
    }
    return { events: events, alive: true };
  }

  function ch2MoveOne(state, zombie, online, rand) {
    var moves = R.zombieMoves(zombie, state.board);
    if (!moves.length) return { events: [{ action: 'idle' }], alive: true };
    var dest = online ? pickOnlineMove(moves, state.board) : pickRandom(moves, rand);
    return ch2MoveEvent(state, zombie, dest);
  }

  function ch2ActionStandard(state, zombie, online, rand) {
    var attack = ch2AttackEvent(state, zombie);
    if (attack) return [attack];
    return ch2MoveOne(state, zombie, online, rand).events;
  }

  function ch2ActionGuard(state, zombie, online, rand) {
    var attack = ch2AttackEvent(state, zombie);
    if (attack) return [attack];
    if (!online) return ch2ActionStandard(state, zombie, online, rand);
    var events = [];
    for (var step = 0; step < 2; step += 1) {
      var move = ch2MoveOne(state, zombie, true, rand);
      events = events.concat(move.events);
      if (!move.alive) break;
      if (move.events[0] && move.events[0].action === 'idle') break;
    }
    return events.length ? events : [{ action: 'idle' }];
  }

  function ch2ActionGunner(state, zombie, online, rand) {
    var attack = ch2AttackEvent(state, zombie);
    if (attack) return [attack];
    if (online) return [{ action: 'idle' }];
    return ch2MoveOne(state, zombie, false, rand).events;
  }

  function ch2QueenDive(state, zombie) {
    B.setCell(state.board, zombie.row, zombie.col, null);
    if (state.chapterState) state.chapterState.queenDivePending = true;
    return [{ action: 'dive', from: { row: zombie.row, col: zombie.col } }];
  }

  function actZombieChapter2(state, zombie, online, rand) {
    if (zombie.kind === KIND.ZOMBIE_CAPTAIN) {
      return BOSS.actBoss(state, rand);
    }
    var allZombies = B.listPieces(state.board).filter(function (p) { return p.owner === OWNER.ZOMBIE; });
    if (zombie.kind === KIND.ZOMBIE_QM && zombie.canDive && allZombies.length === 1) {
      return ch2QueenDive(state, zombie);
    }
    var style = D.ZOMBIES[zombie.kind].style;
    if (style === 'guard') return ch2ActionGuard(state, zombie, online, rand);
    if (style === 'gunner') return ch2ActionGunner(state, zombie, online, rand);
    return ch2ActionStandard(state, zombie, online, rand);
  }

  // 回合开始时已在场的僵尸 id（本回合中途变异 / 召唤出来的僵尸不当回合行动）
  function actingSet(board) {
    var out = {};
    B.listPieces(board).forEach(function (p) {
      if (p.owner === OWNER.ZOMBIE) out[p.id] = true;
    });
    return out;
  }

  // 训练场：普通僵尸只沿正下方行动；第 2 关的脚本尸马按固定路线绕后将军
  function runTrainingZombieTurn(state) {
    var board = state.board;
    var events = [];
    var acting = actingSet(board);
    var lesson = D.trainingLevel(state.level);
    var knightPath = lesson && lesson.knightPath;
    PRESTIGE_ORDER.forEach(function (kind) {
      var cohort = B.listPieces(board).filter(function (p) {
        return p.owner === OWNER.ZOMBIE && p.kind === kind && acting[p.id];
      });
      // 同列叠罗汉时由最下方的兵先走，整列才能一起前进一格
      if (kind === KIND.ZOMBIE_PAWN) {
        cohort = cohort.slice().sort(function (a, b) {
          return a.row - b.row || a.col - b.col;
        });
      }
      cohort.forEach(function (z) {
        var cell = B.getCell(board, z.row, z.col);
        if (!cell || cell.id !== z.id) return;
        var from = { row: z.row, col: z.col };
        var base = { kind: z.kind, id: z.id, online: true, from: from };
        if (kind === KIND.ZOMBIE_KNIGHT && knightPath) {
          var step = null;
          for (var i = 0; i < knightPath.length; i += 1) {
            var pathStep = knightPath[i];
            if (pathStep.from.row === z.row && pathStep.from.col === z.col) { step = pathStep; break; }
          }
          if (!step || B.getCell(board, step.to.row, step.to.col)) {
            base.action = 'idle';
            events.push(base);
            return;
          }
          moveZombie(board, z, step.to);
          base.action = 'move';
          base.to = { row: step.to.row, col: step.to.col };
          events.push(base);
          return;
        }
        var down = { row: z.row - 1, col: z.col };
        if (down.row < 1) {
          base.action = 'idle';
          events.push(base);
          return;
        }
        var occupant = B.getCell(board, down.row, down.col);
        if (occupant) {
          if (occupant.owner !== OWNER.PLANT) {
            base.action = 'idle';
            events.push(base);
            return;
          }
          var targetKind = occupant.kind;
          var res = C.zombieAttack(board, z, down, state);
          base.action = 'attack';
          base.target = down;
          base.targetKind = targetKind;
          base.damage = res.damage;
          base.killed = B.snapshotPiece(res.killed);
          base.mutated = B.snapshotPiece(res.mutated);
          base.hpAfter = res.killed ? 0 : occupant.hp;
          events.push(base);
          return;
        }
        moveZombie(board, z, down);
        base.action = 'move';
        base.to = down;
        events.push(base);
      });
    });
    return events;
  }

  // NPC 全动：按行动顺序遍历所有存活僵尸
  function runZombieTurn(state, rand) {
    var board = state.board;
    var events = [];
    if (state.chapter === 0) return runTrainingZombieTurn(state);
    var acting = actingSet(board);
    if (state.chapter === 2) {
      CH2_ORDER.forEach(function (kind) {
        var cohort = B.listPieces(board).filter(function (p) {
          return p.owner === OWNER.ZOMBIE && p.kind === kind && acting[p.id];
        });
        cohort.forEach(function (z) {
          var cell = B.getCell(board, z.row, z.col);
          if (!cell || cell.id !== z.id) return;
          var online = isOnline(z, board, rand);
          var sub = actZombieChapter2(state, z, online, rand);
          sub.forEach(function (evt) {
            evt.kind = z.kind;
            evt.id = z.id;
            evt.online = online;
            events.push(evt);
          });
        });
      });
      return events;
    }
    PRESTIGE_ORDER.forEach(function (kind) {
      var cohort = B.listPieces(board).filter(function (p) {
        return p.owner === OWNER.ZOMBIE && p.kind === kind && acting[p.id];
      });
      cohort.forEach(function (z) {
        var cell = B.getCell(board, z.row, z.col);
        if (!cell || cell.id !== z.id) return; // 已被击退离盘
        var online = isOnline(z, board, rand);
        var evt = actZombie(state, z, online, rand);
        events.push({
          kind: z.kind,
          id: z.id,
          online: online,
          action: evt.action,
          from: evt.from,
          to: evt.to,
          target: evt.target,
          targetKind: evt.targetKind,
          damage: evt.damage,
          killed: evt.killed,
          mutated: evt.mutated,
          hpAfter: evt.hpAfter,
          events: evt.events
        });
      });
    });
    return events;
  }

  var API = {
    PRESTIGE_ORDER: PRESTIGE_ORDER,
    CH2_ORDER: CH2_ORDER,
    onlineProbability: onlineProbability,
    isOnline: isOnline,
    actZombie: actZombie,
    actZombieChapter2: actZombieChapter2,
    runTrainingZombieTurn: runTrainingZombieTurn,
    runZombieTurn: runZombieTurn
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.ai = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
