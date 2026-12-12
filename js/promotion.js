// promotion.js — 兵升变：兵到达行 8 → 选马/象/车/后落回白方 1-4 行（继承兵种等级；超上限禁止）
(function (global) {
  'use strict';

  var IS_NODE = (typeof module !== 'undefined' && module.exports);
  var D = IS_NODE ? require('./data.js') : global.PVZ.D;
  var B = IS_NODE ? require('./board.js') : global.PVZ.board;
  var E = IS_NODE ? require('./errors.js') : global.PVZ;

  var KIND = D.KIND;
  var OWNER = D.OWNER;
  var REASON = E.REASON;
  var VALID_TARGETS = [KIND.KNIGHT, KIND.BISHOP, KIND.ROOK, KIND.QUEEN];

  function countKind(board, kind) {
    var n = 0;
    B.listPieces(board).forEach(function (p) { if (p.kind === kind) n += 1; });
    return n;
  }

  function chapterOf(piece, chapter) { return chapter || (piece && piece.chapter) || 1; }

  function canPromote(board, pawn, targetKind, chapter) {
    if (!pawn || pawn.kind !== KIND.PAWN || pawn.owner !== OWNER.PLANT) return false;
    if (pawn.row !== D.PROMOTION_ROW) return false;
    if (VALID_TARGETS.indexOf(targetKind) < 0) return false;
    return countKind(board, targetKind) < D.plantSpec(chapterOf(pawn, chapter), targetKind).maxCount;
  }

  // 马象车后全部满额时，禁止兵从行 7 移至行 8
  function canPawnMoveToRow8(board, chapter) {
    for (var i = 0; i < VALID_TARGETS.length; i += 1) {
      if (countKind(board, VALID_TARGETS[i]) < D.plantSpec(chapter || 1, VALID_TARGETS[i]).maxCount) return true;
    }
    return false;
  }

  function promote(board, pawn, targetKind, dest, targetLevel, chapter) {
    if (!pawn || pawn.kind !== KIND.PAWN || pawn.owner !== OWNER.PLANT) {
      throw E.gameError(REASON.INVALID_TARGET_KIND);
    }
    if (pawn.row !== D.PROMOTION_ROW) throw E.gameError(REASON.NOT_AT_PROMOTION_ROW);
    if (VALID_TARGETS.indexOf(targetKind) < 0) throw E.gameError(REASON.INVALID_TARGET_KIND);
    if (!B.isInBounds(dest.row, dest.col) || dest.row < D.PLANT_ROW_MIN || dest.row > D.PLANT_ROW_MAX) {
      throw E.gameError(REASON.DEST_OUT_OF_BOUNDS);
    }
    if (B.getCell(board, dest.row, dest.col) !== null) throw E.gameError(REASON.DEST_OCCUPIED);
    var ch = chapterOf(pawn, chapter);
    if (countKind(board, targetKind) >= D.plantSpec(ch, targetKind).maxCount) {
      throw E.gameError(REASON.MAX_COUNT_REACHED, { kind: targetKind });
    }
    B.setCell(board, pawn.row, pawn.col, null);
    var newPiece = B.createPiece({
      kind: targetKind,
      row: dest.row,
      col: dest.col,
      level: targetLevel || 1,
      chapter: ch
    });
    B.setCell(board, dest.row, dest.col, newPiece);
    return newPiece;
  }

  var API = {
    VALID_TARGETS: VALID_TARGETS,
    canPromote: canPromote,
    canPawnMoveToRow8: canPawnMoveToRow8,
    promote: promote
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.promotion = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
