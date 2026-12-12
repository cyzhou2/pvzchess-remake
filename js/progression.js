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

  // 攻击（立即结算）；返回 { killed, knocked, events }
  function playerAttackAction(state, attackerPos, targets, opts) {
    ensurePlayerTurn(state);
    var attacker = B.getCell(state.board, attackerPos.row, attackerPos.col);
    if (!attacker || attacker.owner !== OWNER.PLANT) throw E.gameError(REASON.NOT_OWN_PIECE);
    var level = state.species.level[attacker.kind];
    opts = opts || {};
    opts.chapter = chapterOf(state);
    var res = C.playerAttack(state.board, attacker, level, targets, opts);
    res.killed.forEach(function (k) { SH.vampireGain(state, k.kind); });
    state.stats.kills += res.killed.length;
    var bossTransform = null;
    if (chapterOf(state) === 2) {
      var killedBoss = res.killed.filter(function (k) { return k.kind === KIND.ZOMBIE_CAPTAIN; })[0];
      bossTransform = BOSS.afterDamage(state, killedBoss);
    }
    var ended = finalizePlayerAction(state);
    return {
      killed: res.killed,
      knocked: res.knocked,
      events: res.events,
      lost: res.lost || [],
      bossTransform: bossTransform,
      ended: ended
    };
  }

  // 移动；若兵到行 8 → 返回 { needsPromotion: pawn }，不结束回合、不推进僵尸
  function playerMoveAction(state, fromPos, toPos) {
    ensurePlayerTurn(state);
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
    if (piece.kind === KIND.PAWN && piece.row === D.PROMOTION_ROW) {
      return { needsPromotion: piece, ended: false };
    }
    return { needsPromotion: null, ended: finalizePlayerAction(state) };
  }

  function playerSkipAction(state) {
    ensurePlayerTurn(state);
    return { ended: finalizePlayerAction(state) };
  }

  // 升变完成：落子后立即结束玩家行动（僵尸回合在升变后才结算）
  function finishPromotion(state, pawn, targetKind, dest) {
    var level = state.species.level[targetKind];
    var newPiece = PR.promote(state.board, pawn, targetKind, dest, level, chapterOf(state));
    var ended = finalizePlayerAction(state);
    return { piece: newPiece, ended: ended };
  }

  function finalizePlayerAction(state) {
    state.playerActed = true;
    if (checkEndOfLevel(state)) return true;
    state.phase = PHASE.ZOMBIE_TURN;
    return false;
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
    var total = D.totalLevels(chapterOf(state));
    if (state.level >= total) {
      state.result = 'WON';
      state.phase = PHASE.WON;
      return { income: income, finished: true };
    }
    state.level += 1;
    state.wave = state.level;
    refillPlantHp(state);
    if (chapterOf(state) === 2) BOSS.initForLevel(state);
    S.placeZombiesForLevel(state);
    if (chapterOf(state) === 2) S.addQueenRespawn(state);
    state.phase = PHASE.PLACEMENT;
    state.preChoice = null;
    state.firstStrikeActive = false;
    state.playerActed = false;
    state.result = null;
    return { income: income, finished: false };
  }

  var S = IS_NODE ? require('./state.js') : global.PVZ.state;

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
    var total = D.totalLevels(chapterOf(state));
    if (!Number.isInteger(targetLevel) || targetLevel < 1 || targetLevel > total) {
      throw E.gameError(REASON.LEVEL_OUT_OF_RANGE, { max: total });
    }
    B.listPieces(state.board).forEach(function (p) {
      if (p.owner === OWNER.ZOMBIE) B.setCell(state.board, p.row, p.col, null);
    });
    state.level = targetLevel;
    state.wave = targetLevel;
    refillPlantHp(state);
    if (chapterOf(state) === 2) BOSS.initForLevel(state);
    S.placeZombiesForLevel(state);
    state.phase = PHASE.PLACEMENT;
    state.preChoice = null;
    state.firstStrikeActive = false;
    state.playerActed = false;
    state.result = null;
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
    var total = D.totalLevels(chapterOf(state));
    var cleared = state.result === 'WON' ? total : Math.max(0, state.level - 1);
    return cleared * e.SCORE_PER_LEVEL + state.stats.kills * e.SCORE_PER_KILL + state.gold +
      liquidationValue(state) + (state.result === 'WON' ? e.SCORE_WIN_BONUS : 0);
  }

  var API = {
    countZombies: countZombies,
    applyPreChoice: applyPreChoice,
    startWave: startWave,
    playerAttackAction: playerAttackAction,
    playerMoveAction: playerMoveAction,
    playerSkipAction: playerSkipAction,
    finishPromotion: finishPromotion,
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
