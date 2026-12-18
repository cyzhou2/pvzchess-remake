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

  function pieceChapter(piece, chapter) {
    return chapter || (piece && piece.chapter) || 1;
  }

  function dedupeSquares(list) {
    var seen = {};
    return list.filter(function (sq) {
      var key = sq.row + ':' + sq.col;
      if (seen[key]) return false;
      seen[key] = true;
      return true;
    });
  }

  function occupiedByEnemy(piece, board, row, col) {
    if (!B.isInBounds(row, col)) return false;
    var cell = B.getCell(board, row, col);
    return !!cell && cell.owner !== piece.owner;
  }

  function frontTwoCells(piece) {
    return [
      { row: piece.row + forwardDir(piece), col: piece.col },
      { row: piece.row + forwardDir(piece) * 2, col: piece.col }
    ];
  }

  function queenExecuteTargets(piece, board, level, chapter) {
    if (pieceChapter(piece, chapter) !== 2 || level < 2) return [];
    return frontTwoCells(piece).filter(function (sq) {
      return occupiedByEnemy(piece, board, sq.row, sq.col);
    });
  }

  function bishopVolleyTargets(piece, board) {
    var all = raySquares(piece, board, BISHOP_DIRS, Infinity);
    var seenDir = {};
    return all.filter(function (sq) {
      var dr = sq.row - piece.row;
      var dc = sq.col - piece.col;
      var key = (dr > 0 ? 's' : 'n') + (dc > 0 ? 'e' : 'w');
      if (seenDir[key]) return false;
      seenDir[key] = true;
      return true;
    });
  }

  // 后·弹幕：八方向全穿透，无视友军阻挡，也不被僵尸阻挡
  function queenBarrageTargets(piece, board) {
    var out = [];
    for (var i = 0; i < QUEEN_DIRS.length; i += 1) {
      var dr = QUEEN_DIRS[i][0];
      var dc = QUEEN_DIRS[i][1];
      var row = piece.row + dr;
      var col = piece.col + dc;
      while (B.isInBounds(row, col)) {
        var cell = B.getCell(board, row, col);
        if (cell && cell.owner !== piece.owner) out.push({ row: row, col: col });
        row += dr;
        col += dc;
      }
    }
    return out;
  }

  // 后·弹幕八条射线的终点（各方向到棋盘边缘），空放时给特效画满射线用
  function queenBarrageRays(piece) {
    var out = [];
    for (var i = 0; i < QUEEN_DIRS.length; i += 1) {
      var dr = QUEEN_DIRS[i][0];
      var dc = QUEEN_DIRS[i][1];
      var row = piece.row + dr;
      var col = piece.col + dc;
      var end = null;
      while (B.isInBounds(row, col)) {
        end = { row: row, col: col };
        row += dr;
        col += dc;
      }
      if (end) out.push(end);
    }
    return out;
  }

  // 车冲刺候选：沿四个方向收集僵尸，遇到己方植物即被挡住；
  // 与 rookChargePath 保持一致，避免把无法冲刺的目标暴露给 UI 与自动攻击
  function rookChargeTargets(piece, board) {
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    var out = [];
    dirs.forEach(function (d) {
      var row = piece.row + d[0];
      var col = piece.col + d[1];
      while (B.isInBounds(row, col)) {
        var cell = B.getCell(board, row, col);
        if (cell) {
          if (cell.owner === piece.owner) break;
          out.push({ row: row, col: col });
        }
        row += d[0];
        col += d[1];
      }
    });
    return out;
  }

  // 车冲刺路径：从车前方一格到棋盘边缘；被己方植物挡住；穿过僵尸
  function rookChargePath(piece, board, dir) {
    var path = [];
    var row = piece.row + dir[0];
    var col = piece.col + dir[1];
    while (B.isInBounds(row, col)) {
      var cell = B.getCell(board, row, col);
      if (cell && cell.owner === piece.owner) break;
      path.push({ row: row, col: col });
      row += dir[0];
      col += dir[1];
    }
    return { path: path, endpoint: path.length ? path[path.length - 1] : null };
  }

  function playerAttackCandidates(piece, board, level, chapter) {
    var kind = piece.kind;
    var ch = pieceChapter(piece, chapter);
    if (kind === KIND.PAWN) {
      var fd = forwardDir(piece);
      var dirs = D.pawnAttackDirs(ch, level).map(function (d) { return [d[0] * fd, d[1]]; });
      return adjacentEnemies(piece, board, dirs);
    }
    if (kind === KIND.KNIGHT) {
      return adjacentEnemies(piece, board, KNIGHT_DELTAS);
    }
    if (kind === KIND.BISHOP) {
      if (ch === 2) {
        var diag = raySquares(piece, board, BISHOP_DIRS, Infinity);
        if (level >= 2) diag = diag.concat(adjacentEnemies(piece, board, ROOK_DIRS));
        return dedupeSquares(diag);
      }
      return raySquares(piece, board, BISHOP_DIRS, D.TARGET_COUNTS[kind][level - 1]);
    }
    if (kind === KIND.ROOK) {
      if (ch === 2) {
        if (level >= 2) return rookChargeTargets(piece, board);
        return raySquares(piece, board, ROOK_DIRS, 1);
      }
      return raySquares(piece, board, ROOK_DIRS, D.TARGET_COUNTS[kind][level - 1]);
    }
    if (kind === KIND.QUEEN) {
      if (ch === 2) {
        return dedupeSquares(raySquares(piece, board, QUEEN_DIRS, 1).concat(queenExecuteTargets(piece, board, level, ch)));
      }
      return raySquares(piece, board, QUEEN_DIRS, D.TARGET_COUNTS[kind][level - 1]);
    }
    if (kind === KIND.KING) {
      return ch === 2 ? adjacentEnemies(piece, board, KING_DELTAS) : [];
    }
    throw new Error('unhandled player kind: ' + kind);
  }

  // 移动候选：马 2 级即可移动；兵4级 / 象车4级 / 后3级 / 王4级（第一章王不可移）
  function playerMoveCandidates(piece, board, level, chapter) {
    var kind = piece.kind;
    var ch = pieceChapter(piece, chapter);
    if (piece.armored) return [];
    if (kind === KIND.PAWN) {
      if (level < 4) return [];
      var fd = forwardDir(piece);
      var moves = [{ row: piece.row + fd, col: piece.col }];
      if (piece.row === D.PAWN_PLANT_ROW) {
        var midRow = piece.row + fd;
        var farRow = piece.row + fd * 2;
        if (B.isInBounds(farRow, piece.col) &&
            B.getCell(board, midRow, piece.col) === null &&
            B.getCell(board, farRow, piece.col) === null) {
          moves.push({ row: farRow, col: piece.col });
        }
      }
      return moves;
    }
    if (kind === KIND.KING) {
      if (ch !== 2 || level < 4) return [];
      return squaresFromDeltas(piece, KING_DELTAS);
    }
    var queenMoveLevel = ch === 2 ? 3 : 2;
    if (kind === KIND.QUEEN && level < queenMoveLevel) return [];
    if (kind === KIND.KNIGHT && level < 2) return [];
    if ((kind === KIND.BISHOP || kind === KIND.ROOK) && level < 4) return [];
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

  function playerLegalMoves(piece, board, level, chapter) {
    level = level || 1;
    if (!piece || piece.owner !== OWNER.PLANT) return [];
    var candidates = playerMoveCandidates(piece, board, level, chapter);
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

  function playerAttackTargets(piece, board, level, chapter) {
    level = level || 1;
    if (!piece || piece.owner !== OWNER.PLANT) return [];
    return playerAttackCandidates(piece, board, level, chapter);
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
    if (move === 'none') return [];
    if (move === 'pawn') return zombiePawnAttackSquares(piece);
    if (move === 'knight') return squaresFromDeltas(piece, KNIGHT_DELTAS);
    if (move === 'king_cn') return squaresFromDeltas(piece, KING_DELTAS);
    var dirs = slidingDirsFor(move);
    return raySquares(piece, board, dirs || [], 1);
  }

  function zombieMoves(piece, board) {
    if (!piece || piece.owner !== OWNER.ZOMBIE) return [];
    var move = zombieMoveSpec(piece);
    if (move === 'none') return [];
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
      if (cell.armored) continue;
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
    pieceChapter: pieceChapter,
    raySquares: raySquares,
    squaresFromDeltas: squaresFromDeltas,
    raySlideEmpty: raySlideEmpty,
    playerAttackCandidates: playerAttackCandidates,
    playerMoveCandidates: playerMoveCandidates,
    playerAttackTargets: playerAttackTargets,
    playerLegalMoves: playerLegalMoves,
    targetsAlongRay: targetsAlongRay,
    frontTwoCells: frontTwoCells,
    queenExecuteTargets: queenExecuteTargets,
    bishopVolleyTargets: bishopVolleyTargets,
    queenBarrageTargets: queenBarrageTargets,
    queenBarrageRays: queenBarrageRays,
    rookChargeTargets: rookChargeTargets,
    rookChargePath: rookChargePath,
    zombieMoves: zombieMoves,
    zombieAttacks: zombieAttacks,
    findKing: findKing,
    findPawnAwaitingPromotion: findPawnAwaitingPromotion
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.rules = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
