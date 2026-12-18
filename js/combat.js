// combat.js — 攻击结算（立即结算）/ 二级兵击退连锁 / 尸王 3×3 强杀
(function (global) {
  'use strict';

  var IS_NODE = (typeof module !== 'undefined' && module.exports);
  var D = IS_NODE ? require('./data.js') : global.PVZ.D;
  var B = IS_NODE ? require('./board.js') : global.PVZ.board;
  var R = IS_NODE ? require('./rules.js') : global.PVZ.rules;
  var E = IS_NODE ? require('./errors.js') : global.PVZ;

  var KIND = D.KIND;
  var OWNER = D.OWNER;
  var REASON = E.REASON;

  function plantAttackAt(kind, level, chapter) {
    return D.plantLevelStats(chapter || 1, kind, level || 1).attack;
  }

  function attackDamage(attacker, level, chapter, opts) {
    if (opts && attacker.kind === KIND.KNIGHT && opts.attackOverride > 0) return opts.attackOverride;
    return plantAttackAt(attacker.kind, level, chapter);
  }

  // 贪婪之瞳：非推车击杀结算金币；返回 { kind,row,col,gold } 供 UI 做飞金币动画
  function grantGreedyReward(state, zombieKind, at) {
    if (!state || !state.ownedItems || !state.ownedItems.GREEDY_EYE) return null;
    var gold = D.greedyGoldForZombie(state.chapter || 1, zombieKind);
    if (gold <= 0) return null;
    state.gold += gold;
    return { kind: zombieKind, row: at.row, col: at.col, gold: gold };
  }

  function grantGreedyKills(state, killed) {
    var rewards = [];
    (killed || []).forEach(function (p) {
      var r = grantGreedyReward(state, p.kind, { row: p.row, col: p.col });
      if (r) rewards.push(r);
    });
    return rewards;
  }

  function applyDamage(board, row, col, dmg) {
    var victim = B.getCell(board, row, col);
    if (!victim) return null;
    victim.hp -= dmg;
    if (victim.hp > 0) return null;
    B.setCell(board, row, col, null);
    return victim;
  }

  function isLegalTarget(legal, sq) {
    for (var i = 0; i < legal.length; i += 1) {
      if (legal[i].row === sq.row && legal[i].col === sq.col) return true;
    }
    return false;
  }

  function zombieLevelOf(kind) {
    var z = D.ZOMBIES[kind];
    return z ? (z.level || 0) : 0;
  }

  function weakenZombieKind(kind) {
    switch (kind) {
      case KIND.ZOMBIE_PAWN2: return KIND.ZOMBIE_PAWN;
      case KIND.ZOMBIE_CREW2: return KIND.ZOMBIE_CREW;
      case KIND.ZOMBIE_SABER2: return KIND.ZOMBIE_SABER;
      case KIND.ZOMBIE_GUNNER2: return KIND.ZOMBIE_GUNNER;
      case KIND.ZOMBIE_GUARD2: return KIND.ZOMBIE_GUARD;
      default: return kind;
    }
  }

  function directionFrom(source, target) {
    return {
      dr: Math.sign(target.row - source.row),
      dc: Math.sign(target.col - source.col)
    };
  }

  function knockbackEvent(from, kb, dmg) {
    return {
      type: 'knockback',
      from: from,
      dir: kb.dir,
      moved: kb.moved.map(function (p) {
        return {
          id: p.id,
          kind: p.kind,
          owner: p.owner,
          from: { row: p.from.row, col: p.from.col },
          to: { row: p.to.row, col: p.to.col }
        };
      }),
      dead: kb.dead.map(function (p) {
        return {
          id: p.id,
          kind: p.kind,
          owner: p.owner,
          from: { row: p.row, col: p.col },
          to: { row: p.row + kb.dir.dr, col: p.col + kb.dir.dc }
        };
      }),
      immune: true,
      damage: dmg
    };
  }

  // 所有二级僵尸：首个 <= 10 倍最大生命的伤害被免疫并朝受击方向击退 1 格；
  // 超过阈值的单次伤害（处决 / 践踏 999）直接生效
  function applyZombieHit(board, victim, dmg, dir, killed, events, knocked) {
    if (!victim || victim.owner !== OWNER.ZOMBIE) return { hit: false };
    if (B.getCell(board, victim.row, victim.col) !== victim) return { hit: false };
    var at = { row: victim.row, col: victim.col };
    if (zombieLevelOf(victim.kind) === 2 && dmg <= victim.maxHp * D.TIER2_IMMUNE_DAMAGE_MULTIPLIER) {
      var kb = applyKnockback(board, victim, dir);
      if (knocked) knocked.push(kb);
      events.push(knockbackEvent(at, kb, dmg));
      return { hit: true, immune: true, killed: null, at: at };
    }
    events.push({ type: 'impact', at: at, damage: dmg, kind: victim.kind });
    var dead = applyDamage(board, victim.row, victim.col, dmg);
    if (dead) killed.push(dead);
    return { hit: true, immune: false, killed: dead, at: at };
  }

  // 第二章：象的选择射线（点击一个斜线目标 → 整条射线穿透；点击相邻正交 → 单目标近战）
  function ch2BishopAttack(board, attacker, level, targets, events, killed, knocked) {
    var t0 = targets[0];
    var dr = Math.sign(t0.row - attacker.row);
    var dc = Math.sign(t0.col - attacker.col);
    var orthogonal = level >= 2 && (dr === 0 || dc === 0);
    if (orthogonal) {
      if (targets.length !== 1) throw E.gameError(REASON.INVALID_TARGET_COUNT, { max: 1 });
      var dmgMelee = plantAttackAt(attacker.kind, level, 2);
      var meleeVictim = B.getCell(board, t0.row, t0.col);
      applyZombieHit(board, meleeVictim, dmgMelee, { dr: dr, dc: dc }, killed, events, knocked);
      return { recoil: false };
    }
    if (dr === 0 || dc === 0 || Math.abs(dr) !== Math.abs(dc)) throw E.gameError(REASON.NO_TARGET);
    var dmg = plantAttackAt(attacker.kind, level, 2);
    var ray = [];
    var victims = [];
    var r = attacker.row + dr;
    var c = attacker.col + dc;
    while (B.isInBounds(r, c)) {
      var cell = B.getCell(board, r, c);
      if (cell && cell.owner === attacker.owner) break;
      if (cell && cell.owner === OWNER.ZOMBIE) {
        ray.push({ row: r, col: c });
        victims.push(cell);
      }
      r += dr;
      c += dc;
    }
    if (ray.length === 0) throw E.gameError(REASON.NO_TARGET);
    victims.forEach(function (victim) {
      applyZombieHit(board, victim, dmg, { dr: dr, dc: dc }, killed, events, knocked);
    });
    eventBeam(events, attacker, { row: ray[ray.length - 1].row, col: ray[ray.length - 1].col }, 'bishop');
    return { recoil: true, dr: dr, dc: dc };
  }

  function ch2BishopVolley(board, attacker, level, events, killed, knocked) {
    if (level < 3) throw E.gameError(REASON.NO_TARGET);
    var targets = R.bishopVolleyTargets(attacker, board);
    if (targets.length === 0) throw E.gameError(REASON.NO_TARGET);
    var dmg = plantAttackAt(attacker.kind, level, 2);
    var entries = [];
    targets.forEach(function (sq) {
      var victim = B.getCell(board, sq.row, sq.col);
      if (victim && victim.owner === OWNER.ZOMBIE) {
        entries.push({ victim: victim, dir: directionFrom(attacker, sq), at: sq });
      }
    });
    entries.forEach(function (entry) {
      applyZombieHit(board, entry.victim, dmg, entry.dir, killed, events, knocked);
      eventBeam(events, attacker, entry.at, 'volley');
    });
    return { recoil: false };
  }

  function eventBeam(events, attacker, target, mode) {
    events.push({
      type: 'beam',
      mode: mode,
      from: { row: attacker.row, col: attacker.col },
      to: { row: target.row, col: target.col }
    });
  }

  function applyBishopRecoil(board, attacker, dir, events, lost) {
    var br = -dir.dr;
    var bc = -dir.dc;
    var nr = attacker.row + br;
    var nc = attacker.col + bc;
    var from = { row: attacker.row, col: attacker.col };
    if (!B.isInBounds(nr, nc)) {
      B.setCell(board, attacker.row, attacker.col, null);
      lost.push(attacker);
      events.push({ type: 'recoil_death', from: from, to: { row: nr, col: nc } });
      return;
    }
    if (B.getCell(board, nr, nc) !== null) return;
    B.setCell(board, attacker.row, attacker.col, null);
    attacker.row = nr;
    attacker.col = nc;
    B.setCell(board, nr, nc, attacker);
    events.push({ type: 'recoil_move', from: from, to: { row: nr, col: nc } });
  }

  function rookRaySetup(attacker, board, targets) {
    var clicked = targets[0];
    var legal = R.rookChargeTargets(attacker, board);
    if (!isLegalTarget(legal, clicked)) throw E.gameError(REASON.NO_TARGET);
    var dr = Math.sign(clicked.row - attacker.row);
    var dc = Math.sign(clicked.col - attacker.col);
    if ((dr === 0) === (dc === 0)) throw E.gameError(REASON.NO_TARGET);
    var dir = { dr: dr, dc: dc };
    var ray = R.rookChargePath(attacker, board, [dr, dc]);
    if (!ray.path.length) throw E.gameError(REASON.NO_TARGET);
    return { dir: dir, ray: ray };
  }

  // 第二章 2 级车：一颗穿透子弹，命中路径上所有僵尸（队友挡枪）
  function ch2RookShot(board, attacker, level, targets, events, killed, knocked) {
    var setup = rookRaySetup(attacker, board, targets);
    var atk = plantAttackAt(attacker.kind, level, 2);
    var hits = [];
    var victims = [];
    setup.ray.path.forEach(function (sq, idx) {
      var victim = B.getCell(board, sq.row, sq.col);
      if (!victim || victim.owner !== OWNER.ZOMBIE) return;
      victims.push({ victim: victim, step: idx + 1 });
    });
    victims.forEach(function (entry) {
      var before = events.length;
      var res = applyZombieHit(board, entry.victim, atk, setup.dir, killed, events, knocked);
      if (!res.hit) return;
      if (res.immune) {
        events[before].step = entry.step;
        return;
      }
      hits.push({ row: res.at.row, col: res.at.col, damage: atk, kind: entry.victim.kind, step: entry.step });
    });
    events.push({
      type: 'bullet',
      from: { row: attacker.row, col: attacker.col },
      to: { row: setup.ray.endpoint.row, col: setup.ray.endpoint.col },
      path: setup.ray.path,
      damage: atk,
      hits: hits
    });
    return { recoil: false };
  }

  // 第二章 3 级起：冲撞一次。路径上除终点外 2 倍，终点 1 倍。
  function ch2RookCharge(board, attacker, level, targets, events, killed, knocked) {
    var setup = rookRaySetup(attacker, board, targets);
    var atk = plantAttackAt(attacker.kind, level, 2);
    var endpoint = setup.ray.endpoint;
    var hits = [];
    var victims = [];
    setup.ray.path.forEach(function (sq, idx) {
      var victim = B.getCell(board, sq.row, sq.col);
      if (!victim || victim.owner !== OWNER.ZOMBIE) return;
      victims.push({
        victim: victim,
        step: idx + 1,
        isEndpoint: sq.row === endpoint.row && sq.col === endpoint.col
      });
    });
    victims.forEach(function (entry) {
      var dmg = atk * (entry.isEndpoint ? 1 : 2);
      var before = events.length;
      var res = applyZombieHit(board, entry.victim, dmg, setup.dir, killed, events, knocked);
      if (!res.hit) return;
      if (res.immune) {
        events[before].step = entry.step;
        return;
      }
      hits.push({
        row: res.at.row,
        col: res.at.col,
        damage: dmg,
        endpoint: entry.isEndpoint,
        kind: entry.victim.kind,
        step: entry.step
      });
    });
    events.push({
      type: 'charge',
      from: { row: attacker.row, col: attacker.col },
      to: { row: endpoint.row, col: endpoint.col },
      path: setup.ray.path,
      charges: 1,
      hits: hits
    });
    return { recoil: false };
  }

  // 后·弹幕：八个方向无限穿透，无视友军阻挡；每个僵尸只结算一次；允许空放（0 命中仍然出弹幕事件）
  function queenBarrage(board, attacker, level, chapter) {
    if (!attacker || attacker.owner !== OWNER.PLANT || attacker.kind !== KIND.QUEEN) {
      throw E.gameError(REASON.NO_TARGET);
    }
    var targets = R.queenBarrageTargets(attacker, board);
    var dmg = plantAttackAt(KIND.QUEEN, level, chapter || 1);
    var killed = [];
    var knocked = [];
    var events = [];
    var hits = [];
    var entries = [];
    targets.forEach(function (sq) {
      var victim = B.getCell(board, sq.row, sq.col);
      if (!victim || victim.owner !== OWNER.ZOMBIE) return;
      entries.push({ victim: victim, dir: directionFrom(attacker, sq) });
    });
    entries.forEach(function (entry) {
      var before = events.length;
      var res = applyZombieHit(board, entry.victim, dmg, entry.dir, killed, events, knocked);
      if (!res.hit) return;
      if (res.immune) return;
      hits.push({ row: res.at.row, col: res.at.col, damage: dmg, kind: entry.victim.kind });
    });
    events.push({
      type: 'barrage',
      from: { row: attacker.row, col: attacker.col },
      hits: hits,
      rays: R.queenBarrageRays(attacker),
      damage: dmg
    });
    return { killed: killed, knocked: knocked, events: events, lost: [], hits: hits, damage: dmg };
  }

  function ch2PlayerAttack(board, attacker, level, targets, opts) {
    var chapter = 2;
    var kind = attacker.kind;
    if (attacker.kind === KIND.KING && level < 1) {
      throw E.gameError(REASON.KING_CANNOT_ATTACK);
    }
    var legal = R.playerAttackTargets(attacker, board, level, chapter);
    var killed = [];
    var knocked = [];
    var lost = [];
    var events = [];

    if (kind === KIND.BISHOP) {
      var bishopResult;
      if (opts.mode === 'volley') {
        bishopResult = ch2BishopVolley(board, attacker, level, events, killed, knocked);
      } else {
        if (!targets || !targets.length) throw E.gameError(REASON.INVALID_TARGET_COUNT, { max: 1 });
        for (var b = 0; b < targets.length; b += 1) {
          if (!isLegalTarget(legal, targets[b])) throw E.gameError(REASON.NO_TARGET);
        }
        bishopResult = ch2BishopAttack(board, attacker, level, targets, events, killed, knocked);
      }
      // 钢铁之臂禁锢象的后撤步：照常攻击但不后坐
      if (bishopResult.recoil && !attacker.armored) applyBishopRecoil(board, attacker, bishopResult, events, lost);
      return { killed: killed, knocked: knocked, events: events, lost: lost };
    }

    if (kind === KIND.ROOK && level >= 2) {
      if (!targets || targets.length !== 1) throw E.gameError(REASON.INVALID_TARGET_COUNT, { max: 1 });
      if (level === 2) ch2RookShot(board, attacker, level, targets, events, killed, knocked);
      else ch2RookCharge(board, attacker, level, targets, events, killed, knocked);
      return { killed: killed, knocked: knocked, events: events, lost: lost };
    }

    if (kind === KIND.QUEEN && level >= 2) {
      if (!targets || !targets.length) throw E.gameError(REASON.INVALID_TARGET_COUNT, { max: 2 });
      var front = R.queenExecuteTargets(attacker, board, level, chapter);
      var execute = targets.some(function (sq) {
        return front.some(function (f) { return f.row === sq.row && f.col === sq.col; });
      });
      if (execute) {
        if (front.length === 0) throw E.gameError(REASON.NO_TARGET);
        front.forEach(function (sq) {
          var victim = B.getCell(board, sq.row, sq.col);
          if (!victim || victim.owner !== OWNER.ZOMBIE) return;
          B.setCell(board, sq.row, sq.col, null);
          killed.push(victim);
          events.push({ type: 'execute', at: { row: sq.row, col: sq.col }, kind: victim.kind });
        });
        return { killed: killed, knocked: knocked, events: events, lost: lost };
      }
    }

    var maxTargets = D.targetCounts(chapter, kind)[level - 1];
    if (!targets || targets.length === 0 || targets.length > maxTargets) {
      throw E.gameError(REASON.INVALID_TARGET_COUNT, { max: maxTargets });
    }
    for (var i = 0; i < targets.length; i += 1) {
      if (!isLegalTarget(legal, targets[i])) throw E.gameError(REASON.NO_TARGET);
    }
    var dmg = attackDamage(attacker, level, chapter, opts);
    var settled = {};
    var entries = [];
    targets.forEach(function (sq) {
      var victim = B.getCell(board, sq.row, sq.col);
      if (!victim || victim.owner !== OWNER.ZOMBIE || settled[victim.id]) return;
      settled[victim.id] = true;
      entries.push({ victim: victim, dir: directionFrom(attacker, victim) });
    });
    entries.forEach(function (entry) {
      applyZombieHit(board, entry.victim, dmg, entry.dir, killed, events, knocked);
    });
    return { killed: killed, knocked: knocked, events: events, lost: lost };
  }

  // 玩家攻击：attacker 不移动；targets 1..max 个合法目标
  // 二级僵尸首击免疫（不超过 10 倍最大生命）→ 不扣血、击退（同一发攻击内每单位只结算一次）
  // 返回 { killed, knocked, events } —— events 供 UI 飘字/特效
  function playerAttack(board, attacker, level, targets, opts) {
    if (!attacker || attacker.owner !== OWNER.PLANT) {
      throw E.gameError(REASON.NOT_OWN_PIECE);
    }
    opts = opts || {};
    var chapter = opts.chapter || attacker.chapter || 1;
    if (chapter === 2) return ch2PlayerAttack(board, attacker, level, targets, opts);
    if (attacker.kind === KIND.KING) {
      throw E.gameError(REASON.KING_CANNOT_ATTACK);
    }
    var maxTargets = D.TARGET_COUNTS[attacker.kind][level - 1];
    if (!targets || targets.length === 0 || targets.length > maxTargets) {
      throw E.gameError(REASON.INVALID_TARGET_COUNT, { max: maxTargets });
    }
    var legal = R.playerAttackTargets(attacker, board, level);
    for (var i = 0; i < targets.length; i += 1) {
      if (!isLegalTarget(legal, targets[i])) throw E.gameError(REASON.NO_TARGET);
    }
    var dmg = attackDamage(attacker, level, 1, opts);
    var killed = [];
    var knocked = [];
    var events = [];
    var settled = {};
    var entries = [];
    for (var t = 0; t < targets.length; t += 1) {
      var sq = targets[t];
      var victim = B.getCell(board, sq.row, sq.col);
      if (!victim || settled[victim.id]) continue;
      settled[victim.id] = true;
      entries.push({ victim: victim, dir: directionFrom(attacker, victim) });
    }
    entries.forEach(function (entry) {
      applyZombieHit(board, entry.victim, dmg, entry.dir, killed, events, knocked);
    });
    return { killed: killed, knocked: knocked, events: events };
  }

  // 击退：沿给定方向或 attacker→target 方向推 1 格，连锁推移路径上所有单位；离盘死
  function applyKnockback(board, target, source) {
    var dir = source && typeof source.dr === 'number'
      ? { dr: source.dr, dc: source.dc }
      : directionFrom(source, target);
    return applyKnockbackDir(board, target, dir);
  }

  function applyKnockbackDir(board, target, dir) {
    var dr = dir.dr;
    var dc = dir.dc;
    var chain = [target];
    var r = target.row + dr;
    var c = target.col + dc;
    while (B.isInBounds(r, c)) {
      var cell = B.getCell(board, r, c);
      if (cell === null) break;
      chain.push(cell);
      r += dr;
      c += dc;
    }
    var moved = [];
    var dead = [];
    for (var i = chain.length - 1; i >= 0; i -= 1) {
      var p = chain[i];
      var from = { row: p.row, col: p.col };
      B.setCell(board, p.row, p.col, null);
      var nr = p.row + dr;
      var nc = p.col + dc;
      if (!B.isInBounds(nr, nc)) {
        dead.push(p);
        continue;
      }
      p.row = nr;
      p.col = nc;
      B.setCell(board, nr, nc, p);
      moved.push({ id: p.id, kind: p.kind, owner: p.owner, from: from, to: { row: nr, col: nc } });
    }
    var reshaped = false;
    if (B.isInBounds(target.row, target.col) && B.getCell(board, target.row, target.col) === target) {
      var weakened = weakenZombieKind(target.kind);
      if (weakened !== target.kind) {
        target.kind = weakened;
        reshaped = true;
      }
    }
    return { moved: moved, dead: dead, reshaped: reshaped, dir: { dr: dr, dc: dc } };
  }

  // 被击败的植物变异（config.js DEFEATED_PLANT_MUTATES）：原地生成同兵种同等级的僵尸，
  // 植物等级超过该类僵尸最高形态时取最高形态。开关关闭时什么都不做。
  function spawnMutant(state, board, victim) {
    if (!D.CONFIG || !D.CONFIG.DEFEATED_PLANT_MUTATES) return null;
    if (!victim || victim.owner !== OWNER.PLANT) return null;
    board = board || (state && state.board);
    if (!board || !B.isInBounds(victim.row, victim.col)) return null;
    if (B.getCell(board, victim.row, victim.col) !== null) return null;
    var chapter = state && state.chapter === 2 ? 2 : 1;
    var level = (state && state.species && state.species.level && state.species.level[victim.kind]) || 1;
    var zKind = D.mutantZombieKind(chapter, victim.kind, level);
    if (!zKind) return null;
    var piece = B.createPiece({ kind: zKind, row: victim.row, col: victim.col, chapter: chapter });
    B.setCell(board, victim.row, victim.col, piece);
    return piece;
  }

  // 僵尸攻击：单目标；钢铁之臂免疫。state 可选（变异需要兵种等级）
  function zombieAttack(board, attacker, target, state) {
    if (!attacker || attacker.owner !== OWNER.ZOMBIE) {
      throw E.gameError(REASON.NOT_OWN_PIECE);
    }
    var dmg = D.ZOMBIES[attacker.kind].attack;
    var victim = B.getCell(board, target.row, target.col);
    if (victim && victim.owner === OWNER.PLANT && victim.armored) {
      return { damage: 0, killed: null, blocked: true, mutated: null };
    }
    var killed = applyDamage(board, target.row, target.col, dmg);
    var mutated = killed ? spawnMutant(state || { chapter: attacker.chapter, board: board }, board, killed) : null;
    return { damage: dmg, killed: killed, blocked: false, mutated: mutated };
  }

  // 尸王移动后 3×3 强杀（只杀植物；钢铁之臂免疫）；被处决的植物按开关变异，追加到 mutatedOut
  function kingSlay(board, king, state, mutatedOut) {
    if (king.kind !== KIND.ZOMBIE_KING) return [];
    var slain = [];
    for (var dr = -1; dr <= 1; dr += 1) {
      for (var dc = -1; dc <= 1; dc += 1) {
        var r = king.row + dr;
        var c = king.col + dc;
        if (!B.isInBounds(r, c)) continue;
        var cell = B.getCell(board, r, c);
        if (cell && cell.owner === OWNER.PLANT && !cell.armored) {
          slain.push(cell);
          B.setCell(board, r, c, null);
          var mutant = spawnMutant(state || { chapter: 1, board: board }, board, cell);
          if (mutant && mutatedOut) mutatedOut.push(mutant);
        }
      }
    }
    return slain;
  }

  var API = {
    plantAttackAt: plantAttackAt,
    playerAttack: playerAttack,
    queenBarrage: queenBarrage,
    grantGreedyReward: grantGreedyReward,
    grantGreedyKills: grantGreedyKills,
    applyKnockback: applyKnockback,
    spawnMutant: spawnMutant,
    zombieAttack: zombieAttack,
    kingSlay: kingSlay
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.combat = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
