// errors.js — 带 reason 的领域错误（UI 层统一翻译为中文提示）
(function (global) {
  'use strict';

  var REASON = Object.freeze({
    NOT_PLACEMENT_PHASE: 'not_placement_phase',
    OUT_OF_PLANT_BOUNDS: 'out_of_plant_bounds',
    PAWN_ROW_ONLY: 'pawn_row_only',
    OUT_OF_BOUNDS: 'out_of_bounds',
    NOT_PLANT_KIND: 'not_plant_kind',
    CELL_OCCUPIED: 'cell_occupied',
    INSUFFICIENT_GOLD: 'insufficient_gold',
    KIND_MAX_COUNT_REACHED: 'kind_max_count_reached',
    RECYCLE_EMPTY_CELL: 'recycle_empty_cell',
    RECYCLE_NOT_OWN: 'recycle_not_own',
    KING_CANNOT_BE_RECYCLED: 'king_cannot_be_recycled',
    NOT_PLAYER_TURN: 'not_player_turn',
    NOT_ZOMBIE_TURN: 'not_zombie_turn',
    NOT_OWN_PIECE: 'not_own_piece',
    INVALID_MOVE: 'invalid_move',
    NO_TARGET: 'no_target',
    INVALID_TARGET_COUNT: 'invalid_target_count',
    INVALID_ACTION: 'invalid_action',
    SPECIES_AT_MAX_LEVEL: 'species_at_max_level',
    PRE_CHOICE_ALREADY_APPLIED: 'pre_choice_already_applied',
    PRE_CHOICE_NOT_APPLIED: 'pre_choice_not_applied',
    ALREADY_ACTED: 'already_acted',
    KING_CANNOT_ATTACK: 'king_cannot_attack',
    PAWN_CANNOT_PROMOTE: 'pawn_cannot_promote',
    MAX_LEVEL_REACHED: 'max_level_reached',
    UNKNOWN_KIND: 'unknown_kind',
    NOT_AT_PROMOTION_ROW: 'not_at_promotion_row',
    INVALID_TARGET_KIND: 'invalid_target_kind',
    MAX_COUNT_REACHED: 'max_count_reached',
    DEST_OUT_OF_BOUNDS: 'dest_out_of_bounds',
    DEST_OCCUPIED: 'dest_occupied',
    GOLD_GAINER_ALREADY_OWNED: 'gold_gainer_already_owned',
    VAMPIRE_BOOK_ENDLESS_ONLY: 'vampire_book_endless_only',
    VAMPIRE_BOOK_AT_MAX: 'vampire_book_at_max',
    LEVEL_OUT_OF_RANGE: 'level_out_of_range',
    TRAP_ALREADY_ACTIVE: 'trap_already_active',
    TRAP_CELL_INVALID: 'trap_cell_invalid',
    TRAP_CELL_BLOCKED: 'trap_cell_blocked',
    NO_EMPTY_CELL: 'no_empty_cell',
    SHOVEL_ALREADY_OWNED: 'shovel_already_owned',
    NO_SHOVEL: 'no_shovel',
    SHOVEL_NO_USES: 'shovel_no_uses',
    STEEL_ARM_LIMIT: 'steel_arm_limit',
    STEEL_ARM_INVALID_TARGET: 'steel_arm_invalid_target',
    GOLD_KILL_UNAVAILABLE: 'gold_kill_unavailable',
    GOLD_KILL_FORBIDDEN: 'gold_kill_forbidden',
    CART_DISABLED_BOSS: 'cart_disabled_boss',
    GREEDY_EYE_ALREADY_OWNED: 'greedy_eye_already_owned',
    TIME_BOMB_ALREADY_ARMED: 'time_bomb_already_armed',
    TIME_BOMB_ALREADY_USED: 'time_bomb_already_used',
    QUEEN_BARRAGE_UNAVAILABLE: 'queen_barrage_unavailable',
    KNIGHT_CHAIN_LOCKED: 'knight_chain_locked'
  });

  function GameError(reason, details) {
    this.name = 'GameError';
    this.reason = reason;
    this.details = details || {};
    this.message = reason;
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, GameError);
    } else {
      this.stack = new Error(reason).stack;
    }
  }
  GameError.prototype = Object.create(Error.prototype);
  GameError.prototype.constructor = GameError;

  function gameError(reason, details) {
    return new GameError(reason, details);
  }

  global.PVZ = global.PVZ || {};
  global.PVZ.REASON = REASON;
  global.PVZ.GameError = GameError;
  global.PVZ.gameError = gameError;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { REASON: REASON, GameError: GameError, gameError: gameError };
  }
}(typeof window !== 'undefined' ? window : globalThis));
