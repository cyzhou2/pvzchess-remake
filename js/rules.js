// rules.js — 攻击候选 / 移动候选 / 僵尸走法（纯函数，坐标 1-8）
(function (global) {
  'use strict';

  var IS_NODE = (typeof module !== 'undefined' && module.exports);
  var D = IS_NODE ? require('./data.js') : global.PVZ.D;
  var B = IS_NODE ? require('./board.js') : global.PVZ.board;

  var KIND = D.KIND;
  var OWNER = D.OWNER;

  var KNIGHT_DELTAS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  var KING_DELTAS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  var BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  var ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  var QUEEN_DIRS = BISHOP_DIRS.concat(ROOK_DIRS);
  var CN_KING_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  // 植物视角 forward = +row；僵尸视角 forward = -row
  function forwardDir(piece) {
    return piece.owner === OWNER.ZOMBIE ? -1 : 1;
  }

  // 沿 dirs 收集敌方目标（穿透打前 N 个；遇己方立即停；空格跳过）
  function raySquares(piece, board, dirs, perDirLimit) {
    var squares = [];
    for (var i = 0; i < dirs.length; i += 1) {
      var dr = dirs[i][0];
      var dc = dirs[i][1];
      var row = piece.row + dr;
      var col = piece.col + dc;
      var count = 0;
      while (B.isInBounds(row, col) && count < perDirLimit) {
        var cell = B.getCell(board, row, col);
        if (cell !== null) {
          if (cell.owner === piece.owner) break;
          squares.push({ row: row, col: col });
          count += 1;
        }
        row += dr;
        col += dc;
      }
    }
    return squares;
  }

  // 相邻格取敌：只看每个 delta 指向的那一格
  function adjacentEnemies(piece, board, dirs) {
    var out = [];
    for (var i = 0; i < dirs.length; i += 1) {
      var row = piece.row + dirs[i][0];
      var col = piece.col + dirs[i][1];
      if (!B.isInBounds(row, col)) continue;
      var cell = B.getCell(board, row, col);
      if (cell && cell.owner !== piece.owner) out.push({ row: row, col: col });
    }
    return out;
  }

  function playerAttackCandidates(piece, board, level) {
    var kind = piece.kind;
    if (kind === KIND.PAWN) {
      var fd = forwardDir(piece);
      var dirs = D.PAWN_ATTACK_DIRS[level].map(function (d) { return [d[0] * fd, d[1]]; });
      return adjacentEnemies(piece, board, dirs);
    }
    if (kind === KIND.KNIGHT) {
      return adjacentEnemies(piece, board, KNIGHT_DELTAS);
    }
    if (kind === KIND.BISHOP || kind === KIND.ROOK || kind === KIND.QUEEN) {
      var rayDirs = kind === KIND.BISHOP ? BISHOP_DIRS : kind === KIND.ROOK ? ROOK_DIRS : QUEEN_DIRS;
      return raySquares(piece, board, rayDirs, D.TARGET_COUNTS[kind][level - 1]);
    }
    if (kind === KIND.KING) return [];
    throw new Error('unhandled player kind: ' + kind);
  }

  // 移动候选：仅满级解锁（兵4级 / 马象车4级 / 后2级 / 王不可移）
  function playerMoveCandidates(piece, board, level) {
    var kind = piece.kind;
    if (kind === KIND.PAWN) {
      if (level < 4) return [];
      return [{ row: piece.row + forwardDir(piece), col: piece.col }];
    }
    if (kind === KIND.KING) return [];
    if (kind === KIND.QUEEN && level < 2) return [];
    if ((kind === KIND.KNIGHT || kind === KIND.BISHOP || kind === KIND.ROOK) && level < 4) return [];
    if (kind === KIND.KNIGHT) return squaresFromDeltas(piece, KNIGHT_DELTAS);
    var dirs = kind === KIND.BISHOP ? BISHOP_DIRS : kind === KIND.ROOK ? ROOK_DIRS : kind === KIND.QUEEN ? QUEEN_DIRS : null;
    if (dirs) return raySlideEmpty(piece, board, dirs);
    throw new Error('unhandled player kind: ' + kind);
  }

  function squaresFromDeltas(piece, deltas) {
    var out = [];
    for (var i = 0; i < deltas.length; i += 1) {
      out.push({ row: piece.row + deltas[i][0], col: piece.col + deltas[i][1] });
    }
    return out;
  }

  // 象棋滑行：遇任何棋子停，只返回沿途空格
  function raySlideEmpty(piece, board, dirs) {
    var squares = [];
    for (var i = 0; i < dirs.length; i += 1) {
      var dr = dirs[i][0];
      var dc = dirs[i][1];
      var row = piece.row + dr;
      var col = piece.col + dc;
      while (B.isInBounds(row, col)) {
        if (B.getCell(board, row, col) !== null) break;
        squares.push({ row: row, col: col });
        row += dr;
        col += dc;
      }
    }
    return squares;
  }

  function moveWithinBounds(piece, level, row) {
    if (piece.kind === KIND.PAWN && level >= 4) {
      return row >= 1 && row <= D.BOARD_SIZE;
    }
    return row >= D.PLANT_ROW_MIN && row <= D.PLANT_ROW_MAX;
  }

  function playerLegalMoves(piece, board, level) {
    level = level || 1;
    if (!piece || piece.owner !== OWNER.PLANT) return [];
    var candidates = playerMoveCandidates(piece, board, level);
    var out = [];
    for (var i = 0; i < candidates.length; i += 1) {
      var sq = candidates[i];
      if (!B.isInBounds(sq.row, sq.col)) continue;
      if (B.getCell(board, sq.row, sq.col) !== null) continue;
      if (!moveWithinBounds(piece, level, sq.row)) continue;
      out.push({ row: sq.row, col: sq.col });
    }
    return out;
  }

  function playerAttackTargets(piece, board, level) {
    level = level || 1;
    if (!piece || piece.owner !== OWNER.PLANT) return [];
    return playerAttackCandidates(piece, board, level);
  }

  // 穿透点选：与点击格同射线同方向的目标，按距离升序取前 maxT 个
  function targetsAlongRay(attacker, targets, clicked, maxT) {
    var dr = Math.sign(clicked.row - attacker.row);
    var dc = Math.sign(clicked.col - attacker.col);
    function onRay(t) {
      var tr = t.row - attacker.row;
      var tc = t.col - attacker.col;
      return Math.sign(tr) === dr && Math.sign(tc) === dc && tr * dc === tc * dr;
    }
    function dist(t) {
      return Math.abs(t.row - attacker.row) + Math.abs(t.col - attacker.col);
    }
    return targets.filter(onRay).sort(function (a, b) { return dist(a) - dist(b); }).slice(0, maxT);
  }

  // 僵尸兵：移动前/左/右 1 格
  function zombiePawnMoves(piece) {
    var fd = forwardDir(piece);
    return [
      { row: piece.row + fd, col: piece.col },
      { row: piece.row, col: piece.col - 1 },
      { row: piece.row, col: piece.col + 1 }
    ];
  }

  // 僵尸兵攻击：前/左/右/左前/右前 5 格
  function zombiePawnAttackSquares(piece) {
    var fd = forwardDir(piece);
    return [
      { row: piece.row + fd, col: piece.col },
      { row: piece.row, col: piece.col - 1 },
      { row: piece.row, col: piece.col + 1 },
      { row: piece.row + fd, col: piece.col - 1 },
      { row: piece.row + fd, col: piece.col + 1 }
    ];
  }

  function slidingDirsFor(move) {
    if (move === 'bishop') return BISHOP_DIRS;
    if (move === 'rook') return ROOK_DIRS;
    if (move === 'queen') return QUEEN_DIRS;
    return null;
  }

  function zombieStepSquares(piece, move) {
    if (move === 'pawn') return zombiePawnMoves(piece);
    if (move === 'knight') return squaresFromDeltas(piece, KNIGHT_DELTAS);
    return squaresFromDeltas(piece, CN_KING_DIRS);
  }

  function zombieMoveSpec(piece) {
    return D.ZOMBIES[piece.kind].move;
  }

  function zombieAttackCandidates(piece, board) {
    var move = zombieMoveSpec(piece);
    if (move === 'pawn') return zombiePawnAttackSquares(piece);
    if (move === 'knight') return squaresFromDeltas(piece, KNIGHT_DELTAS);
    if (move === 'king_cn') return squaresFromDeltas(piece, KING_DELTAS);
    var dirs = slidingDirsFor(move);
    return raySquares(piece, board, dirs || [], 1);
  }

  function zombieMoves(piece, board) {
    if (!piece || piece.owner !== OWNER.ZOMBIE) return [];
    var move = zombieMoveSpec(piece);
    var sliding = slidingDirsFor(move);
    if (sliding) return raySlideEmpty(piece, board, sliding);
    var out = [];
    var candidates = zombieStepSquares(piece, move);
    for (var i = 0; i < candidates.length; i += 1) {
      var sq = candidates[i];
      if (!B.isInBounds(sq.row, sq.col)) continue;
      if (B.getCell(board, sq.row, sq.col) !== null) continue;
      out.push({ row: sq.row, col: sq.col });
    }
    return out;
  }

  function zombieAttacks(piece, board) {
    if (!piece || piece.owner !== OWNER.ZOMBIE) return [];
    var out = [];
    var candidates = zombieAttackCandidates(piece, board);
    for (var i = 0; i < candidates.length; i += 1) {
      var sq = candidates[i];
      if (!B.isInBounds(sq.row, sq.col)) continue;
      var cell = B.getCell(board, sq.row, sq.col);
      if (cell === null || cell.owner === piece.owner) continue;
      out.push({ row: sq.row, col: sq.col });
    }
    return out;
  }

  function findKing(board) {
    var pieces = B.listPieces(board);
    for (var i = 0; i < pieces.length; i += 1) {
      if (pieces[i].kind === KIND.KING && pieces[i].owner === OWNER.PLANT) return pieces[i];
    }
    return null;
  }

  // 找兵到达升变行（读档兜底：恢复未完成的升变）
  function findPawnAwaitingPromotion(board) {
    var pieces = B.listPieces(board);
    for (var i = 0; i < pieces.length; i += 1) {
      var p = pieces[i];
      if (p.kind === KIND.PAWN && p.owner === OWNER.PLANT && p.row === D.PROMOTION_ROW) return p;
    }
    return null;
  }

  var API = {
    KNIGHT_DELTAS: KNIGHT_DELTAS,
    KING_DELTAS: KING_DELTAS,
    BISHOP_DIRS: BISHOP_DIRS,
    ROOK_DIRS: ROOK_DIRS,
    QUEEN_DIRS: QUEEN_DIRS,
    CN_KING_DIRS: CN_KING_DIRS,
    forwardDir: forwardDir,
    raySquares: raySquares,
    squaresFromDeltas: squaresFromDeltas,
    raySlideEmpty: raySlideEmpty,
    playerAttackTargets: playerAttackTargets,
    playerLegalMoves: playerLegalMoves,
    targetsAlongRay: targetsAlongRay,
    zombieMoves: zombieMoves,
    zombieAttacks: zombieAttacks,
    findKing: findKing,
    findPawnAwaitingPromotion: findPawnAwaitingPromotion
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.rules = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
