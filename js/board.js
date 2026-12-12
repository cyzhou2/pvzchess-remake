// board.js — 棋盘 / 棋子基础（坐标 row/col ∈ 1-8；board[0] 弃用）
(function (global) {
  'use strict';

  var D = (typeof module !== 'undefined' && module.exports) ? require('./data.js') : global.PVZ.D;

  var nextPieceId = 1;

  function resetPieceIdCounter() {
    nextPieceId = 1;
  }

  function createBoard() {
    var grid = new Array(D.BOARD_SIZE + 1);
    for (var r = 0; r <= D.BOARD_SIZE; r += 1) {
      grid[r] = new Array(D.BOARD_SIZE + 1).fill(null);
    }
    return grid;
  }

  function isInBounds(row, col) {
    return row >= 1 && row <= D.BOARD_SIZE && col >= 1 && col <= D.BOARD_SIZE;
  }

  function getCell(board, row, col) {
    if (!isInBounds(row, col)) return null;
    return board[row][col];
  }

  function setCell(board, row, col, piece) {
    if (!isInBounds(row, col)) throw new Error('out of bounds: (' + row + ',' + col + ')');
    board[row][col] = piece;
  }

  function listPieces(board) {
    var out = [];
    for (var r = 1; r <= D.BOARD_SIZE; r += 1) {
      for (var c = 1; c <= D.BOARD_SIZE; c += 1) {
        if (board[r][c]) out.push(board[r][c]);
      }
    }
    return out;
  }

  function toAlgebraic(row, col) {
    return String.fromCharCode(97 + col - 1) + row;
  }

  function fromAlgebraic(s) {
    return { row: Number(s.slice(1)), col: s.charCodeAt(0) - 97 + 1 };
  }

  function plantHpAt(kind, level, chapter) {
    return D.plantLevelStats(chapter || 1, kind, level || 1).hp;
  }

  function createPiece(opts) {
    var kind = opts.kind;
    var level = opts.level || 1;
    var isPlant = !!D.PLANTS[kind];
    var spec = isPlant ? D.PLANTS[kind] : D.ZOMBIES[kind];
    if (!spec) throw new Error('unknown piece kind: ' + kind);
    var chapter = opts.chapter || (isPlant ? 1 : spec.chapter) || 1;
    var maxHp = isPlant ? plantHpAt(kind, level, chapter) : spec.hp;
    return {
      id: nextPieceId++,
      kind: kind,
      owner: D.KIND_TO_OWNER[kind],
      row: opts.row,
      col: opts.col,
      hp: maxHp,
      maxHp: maxHp,
      chapter: chapter,
      armored: !!opts.armored,
      canDive: !!opts.canDive
    };
  }

  function snapshotPiece(p) {
    if (!p) return null;
    return {
      id: p.id,
      kind: p.kind,
      owner: p.owner,
      row: p.row,
      col: p.col,
      hp: p.hp,
      maxHp: p.maxHp,
      chapter: p.chapter || 1,
      armored: !!p.armored,
      canDive: !!p.canDive
    };
  }

  function snapshotBoard(board) {
    var out = createBoard();
    for (var r = 1; r <= D.BOARD_SIZE; r += 1) {
      for (var c = 1; c <= D.BOARD_SIZE; c += 1) {
        out[r][c] = snapshotPiece(board[r][c]);
      }
    }
    return out;
  }

  var API = {
    resetPieceIdCounter: resetPieceIdCounter,
    createBoard: createBoard,
    isInBounds: isInBounds,
    getCell: getCell,
    setCell: setCell,
    listPieces: listPieces,
    toAlgebraic: toAlgebraic,
    fromAlgebraic: fromAlgebraic,
    createPiece: createPiece,
    snapshotPiece: snapshotPiece,
    snapshotBoard: snapshotBoard
  };

  global.PVZ = global.PVZ || {};
  global.PVZ.board = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof window !== 'undefined' ? window : globalThis));
