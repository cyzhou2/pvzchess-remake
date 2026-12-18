// progression.js — 波次编排：三选一 → 玩家单动 → NPC 全动 → 波次结束 / 关卡推进
(function (global) {
  'use strict';

  var IS_NODE = (typeof module !== 'undefined' && module.exports);
  var D = IS_NODE ? require('./data.js') : global.PVZ.D;
  var B = IS_NODE ? require('./board.js') : global.PVZ.board;
  var E = IS_NODE ? require('./errors.js') : global.PVZ;
  var R = IS_NODE ? require('./rules.js') : global.PVZ.rules;
  var C = IS_NODE ? require('./combat.js') : global.PVZ.combat;
  var AI = IS_NODE ? require('./ai.js') : global.PVZ.ai;
  var SH = IS_NODE ? require('./shop.js') : global.PVZ.shop;
  var PR = IS_NODE ? require('./promotion.js') : global.PVZ.promotion;
  var U = IS_NODE ? require('./upgrades.js') : global.PVZ.upgrades;
  var BOSS = IS_NODE ? require('./boss.js') : global.PVZ.boss;

  var KIND = D.KIND;
  var OWNER = D.OWNER;
  var PHASE = D.PHASE;
  var PRE = D.PRE_CHOICE;
  var REASON = E.REASON;

  function chapterOf(state) { return state.chapter === 2 ? 2 : 1; }

  function countZombies(board) {
    return B.listPieces(board).filter(function (p) { return p.owner === OWNER.ZOMBIE; }).length;
  }

  // —— 三选一 ——
  function applyPreChoice(state, choice, arg) {
    if (state.preChoice !== null) throw E.gameError(REASON.PRE_CHOICE_ALREADY_APPLIED);
    if (choice === PRE.UPGRADE) {
      if (!arg) throw E.gameError(REASON.INVALID_ACTION);
      if (state.species.level[arg] >= D.plantMaxLevel(chapterOf(state), arg)) {
        throw E.gameError(REASON.SPECIES_AT_MAX_LEVEL, { kind: arg });
      }
      U.addEnergy(state.species, arg, 1);
    } else if (choice === PRE.FIRST_STRIKE) {
      state.firstStrikeActive = true;
    } else if (choice === PRE.LAYOUT) {
      // 保持 PLACEMENT，玩家点「完成布局」再开波
    } else {
      throw E.gameError(REASON.INVALID_ACTION);
    }
    state.preChoice = choice;
  }

  function startWave(state) {
    if (state.preChoice === null) throw E.gameError(REASON.PRE_CHOICE_NOT_APPLIED);
    state.phase = state.firstStrikeActive ? PHASE.PLAYER_TURN : PHASE.ZOMBIE_TURN;
    state.playerActed = false;
  }

  // —— 玩家行动 ——
  function ensurePlayerTurn(state) {
    if (state.phase !== PHASE.PLAYER_TURN) throw E.gameError(REASON.NOT_PLAYER_TURN);
    if (state.playerActed) throw E.gameError(REASON.ALREADY_ACTED);
  }

  function getKnightChain(state) {
    var chain = state.chapterState && state.chapterState.knightChain;
    if (!chain) return null;
    var piece = B.getCell(state.board, chain.row, chain.col);
    if (!piece || piece.owner !== OWNER.PLANT || piece.kind !== KIND.KNIGHT) {
      state.chapterState.knightChain = null;
      return null;
    }
    return chain;
  }

  function clearKnightChain(state) {
    if (state.chapterState) state.chapterState.knightChain = null;
  }

  // 连击中的马被铲除：立即结束额外回合，交给僵尸行动
  function endKnightChainByRemoval(state) {
    var chain = state.chapterState && state.chapterState.knightChain;
    if (!chain) return { chainEnded: false, ended: false, timePaused: false };
    clearKnightChain(state);
    var fin = finalizePlayerAction(state);
    return { chainEnded: true, ended: fin.ended, timePaused: fin.timePaused };
  }

  // 践踏他们：击杀 1-4 行僵尸后强制落到尸体格；Lv3+ 继续追加攻击，Lv4 追加攻击力 999
  function applyKnightTrample(board, attacker, level, killed, events) {
    if (attacker.kind !== KIND.KNIGHT || level < 2) return null;
    var victim = null;
    for (var i = 0; i < killed.length; i += 1) {
      if (killed[i].row >= D.PLANT_ROW_MIN && killed[i].row <= D.PLANT_ROW_MAX) {
        victim = killed[i];
        break;
      }
    }
    if (!victim) return null;
    var from = { row: attacker.row, col: attacker.col };
    var to = { row: victim.row, col: victim.col };
    B.setCell(board, attacker.row, attacker.col, null);
    attacker.row = to.row;
    attacker.col = to.col;
    B.setCell(board, to.row, to.col, attacker);
    var extraTurn = level >= 3;
    events.push({
      type: 'trample',
      from: from,
      to: to,
      victim: { kind: victim.kind, row: victim.row, col: victim.col },
      extraTurn: extraTurn,
      attackOverride: level >= 4 ? D.KNIGHT_TRAMPLE_ATTACK : 0,
      text: '践踏他们！'
    });
    return {
      from: from,
      to: to,
      victim: { kind: victim.kind, row: victim.row, col: victim.col },
      extraTurn: extraTurn,
      attackOverride: level >= 4 ? D.KNIGHT_TRAMPLE_ATTACK : 0
    };
  }

  // 攻击（立即结算）；返回 { killed, knocked, events, trample, extraTurn, timePaused, greedyRewards }
  function playerAttackAction(state, attackerPos, targets, opts) {
    ensurePlayerTurn(state);
    var attacker = B.getCell(state.board, attackerPos.row, attackerPos.col);
    if (!attacker || attacker.owner !== OWNER.PLANT) throw E.gameError(REASON.NOT_OWN_PIECE);
    var level = state.species.level[attacker.kind];
    opts = opts || {};
    opts.chapter = chapterOf(state);
    var chain = getKnightChain(state);
    if (chain) {
      if (attacker.row !== chain.row || attacker.col !== chain.col) {
        throw E.gameError(REASON.KNIGHT_CHAIN_LOCKED);
      }
      if (chain.attackOverride > 0) opts.attackOverride = chain.attackOverride;
    }
    var res = C.playerAttack(state.board, attacker, level, targets, opts);
    res.killed.forEach(function (k) { SH.vampireGain(state, k.kind); });
    state.stats.kills += res.killed.length;
    var greedyRewards = C.grantGreedyKills(state, res.killed);
    var bossTransform = null;
    if (chapterOf(state) === 2) {
      var killedBoss = res.killed.filter(function (k) { return k.kind === KIND.ZOMBIE_CAPTAIN; })[0];
      bossTransform = BOSS.afterDamage(state, killedBoss);
    }
    // 钢铁之臂禁锢马的践踏与连击：照常攻击但不触发践踏
    var trample = attacker.armored ? null : applyKnightTrample(state.board, attacker, level, res.killed, res.events);
    // 友伤：攻击后位移（象后坐 / 马践踏）落到陷阱格 -> 植物被处决
    var trapAlly = BOSS.triggerTrapOnPlant(state, attacker);
    if (trapAlly) {
      clearKnightChain(state);
      var finTrap = finalizePlayerAction(state);
      return {
        killed: res.killed,
        knocked: res.knocked,
        events: res.events,
        lost: res.lost || [],
        bossTransform: bossTransform,
        trample: trample,
        trapAlly: trapAlly,
        extraTurn: false,
        timePaused: finTrap.timePaused,
        greedyRewards: greedyRewards,
        ended: finTrap.ended
      };
    }
    if (trample && trample.extraTurn && countZombies(state.board) > 0) {
      state.chapterState.knightChain = {
        row: attacker.row,
        col: attacker.col,
        attackOverride: trample.attackOverride
      };
      state.playerActed = false;
      state.phase = PHASE.PLAYER_TURN;
      return {
        killed: res.killed,
        knocked: res.knocked,
        events: res.events,
        lost: res.lost || [],
        bossTransform: bossTransform,
        trample: trample,
        extraTurn: true,
        timePaused: false,
        greedyRewards: greedyRewards,
        ended: false
      };
    }
    clearKnightChain(state);
    var fin = finalizePlayerAction(state);
    return {
      killed: res.killed,
      knocked: res.knocked,
      events: res.events,
      lost: res.lost || [],
      bossTransform: bossTransform,
      trample: trample,
      extraTurn: false,
      timePaused: fin.timePaused,
      greedyRewards: greedyRewards,
      ended: fin.ended
    };
  }

  // 后·弹幕：消耗 400 金币与本次行动，八方向无限穿透；不要求射程内有僵尸，可空放
  function queenBarrageAction(state) {
    ensurePlayerTurn(state);
    if (getKnightChain(state)) throw E.gameError(REASON.KNIGHT_CHAIN_LOCKED);
    var chapter = chapterOf(state);
    var queen = null;
    B.listPieces(state.board).forEach(function (p) {
      if (!queen && p.owner === OWNER.PLANT && p.kind === KIND.QUEEN) queen = p;
    });
    var level = queen ? state.species.level[KIND.QUEEN] : 0;
    if (!queen || level < D.QUEEN_BARRAGE_MIN_LEVEL) throw E.gameError(REASON.QUEEN_BARRAGE_UNAVAILABLE);
    var price = D.itemSpec(chapter, 'QUEEN_BARRAGE').cost;
    if (state.gold < price) {
      throw E.gameError(REASON.INSUFFICIENT_GOLD, { need: price, have: state.gold });
    }
    state.gold -= price;
    var res = C.queenBarrage(state.board, queen, level, chapter);
    res.killed.forEach(function (k) { SH.vampireGain(state, k.kind); });
    state.stats.kills += res.killed.length;
    var greedyRewards = C.grantGreedyKills(state, res.killed);
    var bossTransform = null;
    if (chapter === 2) {
      var killedBoss = res.killed.filter(function (k) { return k.kind === KIND.ZOMBIE_CAPTAIN; })[0];
      bossTransform = BOSS.afterDamage(state, killedBoss);
    }
    var fin = finalizePlayerAction(state);
    return {
      queen: { row: queen.row, col: queen.col },
      price: price,
      killed: res.killed,
      knocked: res.knocked || [],
      events: res.events,
      lost: [],
      bossTransform: bossTransform,
      greedyRewards: greedyRewards,
      timePaused: fin.timePaused,
      ended: fin.ended
    };
  }

  // 移动；若兵到行 8 → 返回 { needsPromotion: pawn }，不结束回合、不推进僵尸
  function playerMoveAction(state, fromPos, toPos) {
    ensurePlayerTurn(state);
    if (getKnightChain(state)) throw E.gameError(REASON.KNIGHT_CHAIN_LOCKED);
    var piece = B.getCell(state.board, fromPos.row, fromPos.col);
    if (!piece || piece.owner !== OWNER.PLANT) throw E.gameError(REASON.NOT_OWN_PIECE);
    var level = state.species.level[piece.kind];
    var moves = R.playerLegalMoves(piece, state.board, level, chapterOf(state));
    var legal = moves.some(function (m) { return m.row === toPos.row && m.col === toPos.col; });
    if (!legal) throw E.gameError(REASON.INVALID_MOVE);
    if (piece.kind === KIND.PAWN && piece.row === 7 && toPos.row === 8) {
      if (!PR.canPawnMoveToRow8(state.board, chapterOf(state))) throw E.gameError(REASON.PAWN_CANNOT_PROMOTE);
    }
    B.setCell(state.board, fromPos.row, fromPos.col, null);
    piece.row = toPos.row;
    piece.col = toPos.col;
    B.setCell(state.board, toPos.row, toPos.col, piece);
    // 友伤：己方植物移动到陷阱格 -> 植物被处决（不再升变）
    var trapAlly = BOSS.triggerTrapOnPlant(state, piece);
    if (trapAlly) {
      var finTrapMove = finalizePlayerAction(state);
      return { needsPromotion: null, ended: finTrapMove.ended, timePaused: finTrapMove.timePaused, trapAlly: trapAlly };
    }
    if (piece.kind === KIND.PAWN && piece.row === D.PROMOTION_ROW) {
      return { needsPromotion: piece, ended: false, timePaused: false };
    }
    var finMove = finalizePlayerAction(state);
    return { needsPromotion: null, ended: finMove.ended, timePaused: finMove.timePaused };
  }

  function playerSkipAction(state) {
    ensurePlayerTurn(state);
    clearKnightChain(state);
    return finalizePlayerAction(state);
  }

  // 升变完成：落子后立即结束玩家行动（僵尸回合在升变后才结算）
  function finishPromotion(state, pawn, targetKind, dest) {
    if (dest && SH.trapAt(state, dest.row, dest.col)) throw E.gameError(REASON.TRAP_CELL_BLOCKED);
    var level = state.species.level[targetKind];
    var newPiece = PR.promote(state.board, pawn, targetKind, dest, level, chapterOf(state));
    var fin = finalizePlayerAction(state);
    return { piece: newPiece, ended: fin.ended, timePaused: fin.timePaused };
  }

  function finalizePlayerAction(state) {
    state.playerActed = true;
    clearKnightChain(state);
    if (checkEndOfLevel(state)) {
      if (state.chapterState) state.chapterState.timeBombArmed = false;
      return { ended: true, timePaused: false };
    }
    if (state.chapterState && state.chapterState.timeBombArmed) {
      state.chapterState.timeBombArmed = false;
      state.playerActed = false;
      state.phase = PHASE.PLAYER_TURN;
      return { ended: false, timePaused: true };
    }
    state.phase = PHASE.ZOMBIE_TURN;
    return { ended: false, timePaused: false };
  }

  // —— NPC 回合 ——
  function runZombieTurnStep(state, rand) {
    if (state.phase !== PHASE.ZOMBIE_TURN) throw E.gameError(REASON.NOT_ZOMBIE_TURN);
    var events = AI.runZombieTurn(state, rand);
    if (checkEndOfLevel(state)) return { events: events, ended: true };
    state.phase = PHASE.PLAYER_TURN;
    state.playerActed = false;
    return { events: events, ended: false };
  }

  // —— 胜负判定 ——
  function checkEndOfLevel(state) {
    var king = R.findKing(state.board);
    if (!king) {
      state.phase = PHASE.LOST;
      state.result = 'LOST';
      return true;
    }
    if (countZombies(state.board) === 0) {
      state.phase = PHASE.WON;
      state.result = 'WAVE_CLEARED';
      return true;
    }
    return false;
  }

  // 玩家回合可行动植物（供高亮/无可行动提示；第一章王不计）
  function listActionablePlants(state) {
    if (state.phase !== PHASE.PLAYER_TURN || state.playerActed) return [];
    var chain = getKnightChain(state);
    if (chain) {
      var chained = B.getCell(state.board, chain.row, chain.col);
      var chainedLv = state.species.level[KIND.KNIGHT];
      return R.playerAttackTargets(chained, state.board, chainedLv, chapterOf(state)).length
        ? [{ row: chained.row, col: chained.col }] : [];
    }
    var out = [];
    var chapter = chapterOf(state);
    B.listPieces(state.board).forEach(function (p) {
      if (p.owner !== OWNER.PLANT) return;
      if (p.kind === KIND.KING && chapter !== 2) return;
      var lvl = state.species.level[p.kind];
      if (R.playerAttackTargets(p, state.board, lvl, chapter).length > 0 ||
          R.playerLegalMoves(p, state.board, lvl, chapter).length > 0) {
        out.push({ row: p.row, col: p.col });
      }
    });
    return out;
  }

  // —— 关卡推进 ——
  function advanceToNextLevel(state) {
    if (state.phase !== PHASE.WON) return { income: 0, finished: false };
    var income = SH.collectWaveIncome(state);
    var total = D.totalLevels(state.chapter);
    if (state.level >= total) {
      state.result = 'WON';
      state.phase = PHASE.WON;
      return { income: income, finished: true };
    }
    state.level += 1;
    state.wave = state.level;
    expireSteelArm(state);
    refillPlantHp(state);
    if (chapterOf(state) === 2) BOSS.initForLevel(state);
    S.placeZombiesForLevel(state);
    if (chapterOf(state) === 2) S.addQueenRespawn(state);
    state.phase = PHASE.PLACEMENT;
    state.preChoice = null;
    state.firstStrikeActive = false;
    state.playerActed = false;
    state.result = null;
    if (state.chapterState) {
      state.chapterState.timeBombArmed = false;
      state.chapterState.timeBombUsed = false;
    }
    clearKnightChain(state);
    return { income: income, finished: false };
  }

  var S = IS_NODE ? require('./state.js') : global.PVZ.state;

  // 钢铁之臂只在本关生效，过关 / 跳关时全部失效
  function expireSteelArm(state) {
    B.listPieces(state.board).forEach(function (p) {
      if (p.owner === OWNER.PLANT && p.armored) p.armored = false;
    });
  }

  // 血量回满（按当前兵种等级；王维持 hp 0）
  function refillPlantHp(state) {
    var chapter = chapterOf(state);
    B.listPieces(state.board).forEach(function (p) {
      if (p.owner !== OWNER.PLANT) return;
      if (p.kind === KIND.KING && chapter !== 2) { p.hp = 0; p.maxHp = 0; return; }
      var lvl = state.species.level[p.kind];
      var max = D.plantLevelStats(chapter, p.kind, lvl).hp;
      p.hp = max;
      p.maxHp = max;
    });
  }

  // 调试跳关：清僵尸 → 摆目标关 → 血量回满 → 回 PLACEMENT
  function jumpToLevel(state, targetLevel) {
    var total = D.totalLevels(state.chapter);
    if (!Number.isInteger(targetLevel) || targetLevel < 1 || targetLevel > total) {
      throw E.gameError(REASON.LEVEL_OUT_OF_RANGE, { max: total });
    }
    B.listPieces(state.board).forEach(function (p) {
      if (p.owner === OWNER.ZOMBIE) B.setCell(state.board, p.row, p.col, null);
    });
    state.level = targetLevel;
    state.wave = targetLevel;
    expireSteelArm(state);
    refillPlantHp(state);
    if (chapterOf(state) === 2) BOSS.initForLevel(state);
    S.placeZombiesForLevel(state);
    state.phase = PHASE.PLACEMENT;
    state.preChoice = null;
    state.firstStrikeActive = false;
    state.playerActed = false;
    state.result = null;
    if (state.chapterState) {
      state.chapterState.timeBombArmed = false;
      state.chapterState.timeBombUsed = false;
    }
    clearKnightChain(state);
  }

  // 存活植物清算：按购入价 50%（不含王、不含升级投入），仅第二章
  function liquidationValue(state) {
    if (chapterOf(state) !== 2) return 0;
    var total = 0;
    B.listPieces(state.board).forEach(function (p) {
      if (p.owner !== OWNER.PLANT || p.kind === KIND.KING) return;
      total += Math.floor(D.plantSpec(2, p.kind).cost * D.CH2_ECONOMY.SELL_REFUND_RATIO);
    });
    return total;
  }

  // 结算分：过关数×1000 + 击杀×40 + 剩余金币 + 通关奖 5000（第二章另加植物清算）
  function computeScore(state) {
    var e = D.economyForChapter(chapterOf(state));
    var total = D.totalLevels(state.chapter);
    var cleared = state.result === 'WON' ? total : Math.max(0, state.level - 1);
    return cleared * e.SCORE_PER_LEVEL + state.stats.kills * e.SCORE_PER_KILL + state.gold +
      liquidationValue(state) + (state.result === 'WON' ? e.SCORE_WIN_BONUS : 0);
  }

  var API = {
    countZombies: countZombies,
    applyPreChoice: applyPreChoice,
    startWave: startWave,
    playerAttackAction: playerAttackAction,
    queenBarrageAction: queenBarrageAction,
    playerMoveAction: playerMoveAction,
    playerSkipAction: playerSkipAction,
    finishPromotion: finishPromotion,
    getKnightChain: getKnightChain,
    clearKnightChain: clearKnightChain,
    endKnightChainByRemoval: endKnightChainByRemoval,
    runZombieTurnStep: runZombieTurnStep,
    checkEndOfLevel: checkEndOfLevel,
    listActionablePlants: listActionablePlants,
    advanceToNextLevel: advanceToNextLevel,
    refillPlantHp: refillPlantHp,
    jumpToLevel: jumpToLevel,
    liquidationValue: liquidationValue,
    computeScore: computeScore
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.progression = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
