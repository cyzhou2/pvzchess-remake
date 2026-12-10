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

  function plantAttackAt(kind, level) {
    var spec = D.PLANTS[kind];
    var steps = (kind === KIND.QUEEN || kind === KIND.KING) ? 0 : Math.min(level - 1, 2);
    return spec.attack + steps * 10;
  }

  function applyDamage(board, row, col, dmg) {
    var victim = B.getCell(board, row, col);
    if (!victim) return null;
    victim.hp -= dmg;
    if (victim.hp > 0) return null;
    B.setCell(board, row, col, null);
    return victim;
  }

  // 玩家攻击：attacker 不移动；targets 1..max 个合法目标
  // 二级兵首击免死不扣血 → 击退（同一发攻击内每单位只结算一次）
  // 返回 { killed, knocked, events } —— events 供 UI 飘字/特效
  function playerAttack(board, attacker, level, targets) {
    if (!attacker || attacker.owner !== OWNER.PLANT) {
      throw E.gameError(REASON.NOT_OWN_PIECE);
    }
    if (attacker.kind === KIND.KING) {
      throw E.gameError(REASON.KING_CANNOT_ATTACK);
    }
    var maxTargets = D.TARGET_COUNTS[attacker.kind][level - 1];
    if (!targets || targets.length === 0 || targets.length > maxTargets) {
      throw E.gameError(REASON.INVALID_TARGET_COUNT, { max: maxTargets });
    }
    var legal = R.playerAttackTargets(attacker, board, level);
    for (var i = 0; i < targets.length; i += 1) {
      var ok = false;
      for (var j = 0; j < legal.length; j += 1) {
        if (legal[j].row === targets[i].row && legal[j].col === targets[i].col) { ok = true; break; }
      }
      if (!ok) throw E.gameError(REASON.NO_TARGET);
    }
    var dmg = plantAttackAt(attacker.kind, level);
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
        events.push({ type: 'knockback', from: { row: sq.row, col: sq.col } });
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
      moved.push({ id: p.id, from: from, to: { row: nr, col: nc } });
    }
    var reshaped = false;
    if (B.isInBounds(target.row, target.col) && B.getCell(board, target.row, target.col) === target) {
      target.kind = KIND.ZOMBIE_PAWN;
      reshaped = true;
    }
    return { moved: moved, dead: dead, reshaped: reshaped };
  }

  // 僵尸攻击：单目标
  function zombieAttack(board, attacker, target) {
    if (!attacker || attacker.owner !== OWNER.ZOMBIE) {
      throw E.gameError(REASON.NOT_OWN_PIECE);
    }
    var dmg = D.ZOMBIES[attacker.kind].attack;
    var killed = applyDamage(board, target.row, target.col, dmg);
    return { damage: dmg, killed: killed };
  }

  // 尸王移动后 3×3 强杀（只杀植物）
  function kingSlay(board, king) {
    if (king.kind !== KIND.ZOMBIE_KING) return [];
    var slain = [];
    for (var dr = -1; dr <= 1; dr += 1) {
      for (var dc = -1; dc <= 1; dc += 1) {
        var r = king.row + dr;
        var c = king.col + dc;
        if (!B.isInBounds(r, c)) continue;
        var cell = B.getCell(board, r, c);
        if (cell && cell.owner === OWNER.PLANT) {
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
    applyKnockback: applyKnockback,
    zombieAttack: zombieAttack,
    kingSlay: kingSlay
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.combat = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
