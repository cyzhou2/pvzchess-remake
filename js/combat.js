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

  function hitZombie(board, row, col, dmg, killed, events) {
    var victim = B.getCell(board, row, col);
    if (!victim || victim.owner !== OWNER.ZOMBIE) return false;
    events.push({ type: 'impact', at: { row: row, col: col }, damage: dmg, kind: victim.kind });
    var dead = applyDamage(board, row, col, dmg);
    if (dead) killed.push(dead);
    return true;
  }

  // 第二章：象的选择射线（点击一个斜线目标 → 整条射线穿透；点击相邻正交 → 单目标近战）
  function ch2BishopAttack(board, attacker, level, targets, events, killed) {
    var t0 = targets[0];
    var dr = Math.sign(t0.row - attacker.row);
    var dc = Math.sign(t0.col - attacker.col);
    var orthogonal = level >= 2 && (dr === 0 || dc === 0);
    if (orthogonal) {
      if (targets.length !== 1) throw E.gameError(REASON.INVALID_TARGET_COUNT, { max: 1 });
      var dmgMelee = plantAttackAt(attacker.kind, level, 2);
      hitZombie(board, t0.row, t0.col, dmgMelee, killed, events);
      return { recoil: false };
    }
    if (dr === 0 || dc === 0 || Math.abs(dr) !== Math.abs(dc)) throw E.gameError(REASON.NO_TARGET);
    var dmg = plantAttackAt(attacker.kind, level, 2);
    var ray = [];
    var r = attacker.row + dr;
    var c = attacker.col + dc;
    while (B.isInBounds(r, c)) {
      var cell = B.getCell(board, r, c);
      if (cell && cell.owner === attacker.owner) break;
      if (cell && cell.owner === OWNER.ZOMBIE) ray.push({ row: r, col: c });
      r += dr;
      c += dc;
    }
    if (ray.length === 0) throw E.gameError(REASON.NO_TARGET);
    ray.forEach(function (sq) { hitZombie(board, sq.row, sq.col, dmg, killed, events); });
    eventBeam(events, attacker, { row: ray[ray.length - 1].row, col: ray[ray.length - 1].col }, 'bishop');
    return { recoil: true, dr: dr, dc: dc };
  }

  function ch2BishopVolley(board, attacker, level, events, killed) {
    if (level < 3) throw E.gameError(REASON.NO_TARGET);
    var targets = R.bishopVolleyTargets(attacker, board);
    if (targets.length === 0) throw E.gameError(REASON.NO_TARGET);
    var dmg = plantAttackAt(attacker.kind, level, 2);
    targets.forEach(function (sq) {
      hitZombie(board, sq.row, sq.col, dmg, killed, events);
      eventBeam(events, attacker, sq, 'volley');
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

  // 第二章：车直线冲刺。路径上除终点外 2 段，终点 1 段；3 级连冲两次。
  function ch2RookCharge(board, attacker, level, targets, events, killed) {
    var clicked = targets[0];
    var legal = R.rookChargeTargets(attacker, board);
    if (!isLegalTarget(legal, clicked)) throw E.gameError(REASON.NO_TARGET);
    var dr = Math.sign(clicked.row - attacker.row);
    var dc = Math.sign(clicked.col - attacker.col);
    if ((dr === 0) === (dc === 0)) throw E.gameError(REASON.NO_TARGET);
    var dir = [dr, dc];
    var charge = R.rookChargePath(attacker, board, dir);
    if (!charge.path.length) throw E.gameError(REASON.NO_TARGET);
    var charges = level >= 3 ? 2 : 1;
    var atk = plantAttackAt(attacker.kind, level, 2);
    var endpoint = charge.endpoint;
    var hits = [];
    charge.path.forEach(function (sq) {
      var victim = B.getCell(board, sq.row, sq.col);
      if (!victim || victim.owner !== OWNER.ZOMBIE) return;
      var isEndpoint = sq.row === endpoint.row && sq.col === endpoint.col;
      var dmg = atk * (isEndpoint ? 1 : 2) * charges;
      hits.push({ row: sq.row, col: sq.col, damage: dmg, endpoint: isEndpoint, kind: victim.kind });
      hitZombie(board, sq.row, sq.col, dmg, killed, events);
    });
    events.push({
      type: 'charge',
      from: { row: attacker.row, col: attacker.col },
      to: { row: endpoint.row, col: endpoint.col },
      path: charge.path,
      charges: charges,
      hits: hits
    });
    return { recoil: false };
  }

  // 后·弹幕：八个方向无限穿透，无视友军阻挡；每个僵尸只结算一次
  function queenBarrage(board, attacker, level, chapter) {
    if (!attacker || attacker.owner !== OWNER.PLANT || attacker.kind !== KIND.QUEEN) {
      throw E.gameError(REASON.NO_TARGET);
    }
    var targets = R.queenBarrageTargets(attacker, board);
    if (!targets.length) throw E.gameError(REASON.NO_TARGET);
    var dmg = plantAttackAt(KIND.QUEEN, level, chapter || 1);
    var killed = [];
    var events = [];
    var hits = [];
    targets.forEach(function (sq) {
      var victim = B.getCell(board, sq.row, sq.col);
      if (!victim || victim.owner !== OWNER.ZOMBIE) return;
      hits.push({ row: sq.row, col: sq.col, damage: dmg, kind: victim.kind });
      hitZombie(board, sq.row, sq.col, dmg, killed, events);
    });
    if (!hits.length) throw E.gameError(REASON.NO_TARGET);
    events.push({
      type: 'barrage',
      from: { row: attacker.row, col: attacker.col },
      hits: hits,
      damage: dmg
    });
    return { killed: killed, knocked: [], events: events, lost: [], hits: hits, damage: dmg };
  }

  function ch2PlayerAttack(board, attacker, level, targets, opts) {
    var chapter = 2;
    var kind = attacker.kind;
    if (attacker.kind === KIND.KING && level < 1) {
      throw E.gameError(REASON.KING_CANNOT_ATTACK);
    }
    var legal = R.playerAttackTargets(attacker, board, level, chapter);
    var killed = [];
    var lost = [];
    var events = [];

    if (kind === KIND.BISHOP) {
      var bishopResult;
      if (opts.mode === 'volley') {
        bishopResult = ch2BishopVolley(board, attacker, level, events, killed);
      } else {
        if (!targets || !targets.length) throw E.gameError(REASON.INVALID_TARGET_COUNT, { max: 1 });
        for (var b = 0; b < targets.length; b += 1) {
          if (!isLegalTarget(legal, targets[b])) throw E.gameError(REASON.NO_TARGET);
        }
        bishopResult = ch2BishopAttack(board, attacker, level, targets, events, killed);
      }
      // 钢铁之臂禁锢象的后撤步：照常攻击但不后坐
      if (bishopResult.recoil && !attacker.armored) applyBishopRecoil(board, attacker, bishopResult, events, lost);
      return { killed: killed, knocked: [], events: events, lost: lost };
    }

    if (kind === KIND.ROOK && level >= 2) {
      if (!targets || targets.length !== 1) throw E.gameError(REASON.INVALID_TARGET_COUNT, { max: 1 });
      ch2RookCharge(board, attacker, level, targets, events, killed);
      return { killed: killed, knocked: [], events: events, lost: lost };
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
        return { killed: killed, knocked: [], events: events, lost: lost };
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
    targets.forEach(function (sq) {
      var victim = B.getCell(board, sq.row, sq.col);
      if (!victim || victim.owner !== OWNER.ZOMBIE || settled[victim.id]) return;
      settled[victim.id] = true;
      hitZombie(board, sq.row, sq.col, dmg, killed, events);
    });
    return { killed: killed, knocked: [], events: events, lost: lost };
  }

  // 玩家攻击：attacker 不移动；targets 1..max 个合法目标
  // 二级兵首击免死不扣血 → 击退（同一发攻击内每单位只结算一次）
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
    for (var t = 0; t < targets.length; t += 1) {
      var sq = targets[t];
      var victim = B.getCell(board, sq.row, sq.col);
      if (!victim || settled[victim.id]) continue;
      settled[victim.id] = true;
      if (victim.kind === KIND.ZOMBIE_PAWN2) {
        var kb = applyKnockback(board, victim, attacker);
        knocked.push(kb);
        events.push({
          type: 'knockback',
          from: { row: sq.row, col: sq.col },
          dir: kb.dir,
          moved: kb.moved,
          dead: kb.dead.map(function (p) {
            return {
              id: p.id,
              kind: p.kind,
              owner: p.owner,
              from: { row: p.row, col: p.col },
              to: { row: p.row + kb.dir.dr, col: p.col + kb.dir.dc }
            };
          })
        });
        continue;
      }
      events.push({ type: 'impact', at: { row: sq.row, col: sq.col }, damage: dmg, kind: victim.kind });
      var dead = applyDamage(board, sq.row, sq.col, dmg);
      if (dead) killed.push(dead);
    }
    return { killed: killed, knocked: knocked, events: events };
  }

  // 二级兵击退：沿 attacker→target 方向推 1 格，连锁推移路径上所有单位；离盘死（无视免死）
  // 返回 { moved: [{id,from,to}], dead: [piece], reshaped: bool }
  function applyKnockback(board, target, attacker) {
    var dr = Math.sign(target.row - attacker.row);
    var dc = Math.sign(target.col - attacker.col);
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
      target.kind = KIND.ZOMBIE_PAWN;
      reshaped = true;
    }
    return { moved: moved, dead: dead, reshaped: reshaped, dir: { dr: dr, dc: dc } };
  }

  // 僵尸攻击：单目标；钢铁之臂免疫
  function zombieAttack(board, attacker, target) {
    if (!attacker || attacker.owner !== OWNER.ZOMBIE) {
      throw E.gameError(REASON.NOT_OWN_PIECE);
    }
    var dmg = D.ZOMBIES[attacker.kind].attack;
    var victim = B.getCell(board, target.row, target.col);
    if (victim && victim.owner === OWNER.PLANT && victim.armored) {
      return { damage: 0, killed: null, blocked: true };
    }
    var killed = applyDamage(board, target.row, target.col, dmg);
    return { damage: dmg, killed: killed, blocked: false };
  }

  // 尸王移动后 3×3 强杀（只杀植物；钢铁之臂免疫）
  function kingSlay(board, king) {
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
    zombieAttack: zombieAttack,
    kingSlay: kingSlay
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.combat = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
