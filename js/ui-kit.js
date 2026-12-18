// ui-kit.js — DOM 小工具 / 通用弹窗 / 领域错误中文文案
(function (global) {
  'use strict';

  var D = global.PVZ.D;

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
    return node;
  }

  // —— 弹窗 ——
  var overlay = null;

  function ensureOverlay() {
    if (!overlay) overlay = document.getElementById('overlay');
    return overlay;
  }

  function openModal(contentNode, opts) {
    opts = opts || {};
    var ov = ensureOverlay();
    clear(ov);
    var card = el('div', 'modal-card' + (opts.wide ? ' wide' : ''));
    if (opts.title) {
      card.appendChild(el('h2', 'modal-title', opts.title));
    }
    card.appendChild(contentNode);
    ov.appendChild(card);
    ov.classList.remove('hidden');
    ov.dataset.dismissible = opts.dismissible === false ? '0' : '1';
    ov.dataset.onclose = '';
    return card;
  }

  function closeModal() {
    var ov = ensureOverlay();
    if (!ov) return;
    ov.classList.add('hidden');
    clear(ov);
    delete ov.dataset.dismissible;
  }

  function isModalOpen() {
    var ov = ensureOverlay();
    return !!ov && !ov.classList.contains('hidden');
  }

  function confirmModal(opts) {
    var wrap = el('div', 'modal-body');
    wrap.appendChild(el('p', 'modal-text', opts.text || ''));
    var row = el('div', 'modal-actions');
    var cancel = el('button', 'btn', opts.cancelText || '取消');
    var ok = el('button', 'btn primary' + (opts.danger ? ' danger' : ''), opts.okText || '确定');
    cancel.type = 'button';
    ok.type = 'button';
    cancel.addEventListener('click', function () {
      closeModal();
      if (opts.onCancel) opts.onCancel();
    });
    ok.addEventListener('click', function () {
      closeModal();
      if (opts.onOk) opts.onOk();
    });
    row.appendChild(cancel);
    row.appendChild(ok);
    wrap.appendChild(row);
    openModal(wrap, { title: opts.title, dismissible: true });
  }

  // —— 领域错误文案 ——
  var KIND_LABEL = D.KIND_LABEL;

  function kindLabel(kind) { return KIND_LABEL[kind] || kind; }

  var REASON_TEXT = {
    not_placement_phase: function () { return '当前不是战前布局阶段'; },
    out_of_plant_bounds: function () { return '只能放在白方 1-4 行'; },
    pawn_row_only: function (d) { return '兵只能种在第 ' + d.row + ' 行'; },
    out_of_bounds: function () { return '超出棋盘范围'; },
    not_plant_kind: function () { return '该位置没有可操作的己方植物'; },
    cell_occupied: function () { return '该格已被占用'; },
    insufficient_gold: function (d) { return '金币不足：需要 ' + d.need + '，现有 ' + d.have; },
    kind_max_count_reached: function (d) { return (d.kind ? kindLabel(d.kind) : '该植物') + ' 已达场上数量上限'; },
    recycle_empty_cell: function () { return '该格没有棋子'; },
    recycle_not_own: function () { return '只能铲除自己的植物'; },
    king_cannot_be_recycled: function () { return '王不能铲除'; },
    not_player_turn: function () { return '当前不是玩家回合'; },
    not_zombie_turn: function () { return '当前不是僵尸回合'; },
    not_own_piece: function () { return '请选择自己的植物'; },
    invalid_move: function () { return '不是合法的移动格'; },
    no_target: function () { return '不是合法的攻击目标'; },
    invalid_target_count: function (d) { return '目标数不对：最多可选 ' + d.max + ' 个'; },
    invalid_action: function () { return '当前无法执行该操作'; },
    species_at_max_level: function (d) { return kindLabel(d.kind) + ' 已满级，请选择其他兵种'; },
    pre_choice_already_applied: function () { return '本波三选一已决策过'; },
    pre_choice_not_applied: function () { return '请先完成三选一'; },
    already_acted: function () { return '本回合已行动过'; },
    king_cannot_attack: function () { return '王不能攻击'; },
    king_cannot_move: function () { return '王不能移动'; },
    pawn_cannot_promote: function () { return '马象车后均已满额，兵无法升变'; },
    max_level_reached: function (d) { return kindLabel(d.kind) + ' 已满级'; },
    unknown_kind: function () { return '该兵种不可升级'; },
    not_at_promotion_row: function () { return '兵未到达第 8 行，无法升变'; },
    invalid_target_kind: function () { return '升变目标只能是马/象/车/后'; },
    max_count_reached: function (d) { return kindLabel(d.kind) + ' 已达数量上限'; },
    dest_out_of_bounds: function () { return '落子位置必须在白方 1-4 行'; },
    dest_occupied: function () { return '落子位置已被占用'; },
    gold_gainer_already_owned: function () { return '金币人与金币人+ 合计只能持有 1 个'; },
    vampire_book_endless_only: function () { return '吸血书仅在无尽模式出售'; },
    vampire_book_at_max: function () { return '吸血书已满级'; },
    level_out_of_range: function () { return '关卡超出范围'; },
    trap_already_active: function () { return '场上已有 1 个地板陷阱，触发后才能再买'; },
    trap_cell_invalid: function () { return '陷阱只能布置在既没有僵尸也没有植物的空格上'; },
    trap_cell_blocked: function () { return '该格已布置地板陷阱，不能放置植物'; },
    no_empty_cell: function () { return '棋盘上没有空格，无法布置'; },
    shovel_already_owned: function () { return '已有铲子，用完或本章结束后才能买新的'; },
    no_shovel: function () { return '没有可用的铲子'; },
    shovel_no_uses: function () { return '铲子次数已用完'; },
    steel_arm_limit: function () { return '钢铁之臂已达上限（场上最多 2 个）'; },
    steel_arm_invalid_target: function () { return '只能给普通植物装备钢铁之臂（王/后不可）'; },
    gold_kill_unavailable: function () { return '金铲强杀次数已用完'; },
    gold_kill_forbidden: function () { return '水手长与船长不能被强杀'; },
    cart_disabled_boss: function () { return '第 20 天船长甲板禁止使用小推车'; },
    greedy_eye_already_owned: function () { return '贪婪之瞳已经激活，本局永久生效'; },
    time_bomb_already_armed: function () { return '时空爆弹已启动，等本回合结束后触发'; },
    time_bomb_already_used: function () { return '本关已经使用过时空爆弹（每关限一次）'; },
    queen_barrage_unavailable: function () { return '需要场上有一株 Lv2+ 的后才能发动弹幕'; },
    knight_chain_locked: function () { return '践踏连击期间只能由这匹马继续攻击，或结束连击'; }
  };

  function reasonText(err) {
    if (!err) return '未知错误';
    if (err.reason && REASON_TEXT[err.reason]) {
      return REASON_TEXT[err.reason](err.details || {});
    }
    return err.message || String(err);
  }

  global.PVZ = global.PVZ || {};
  global.PVZ.ui = {
    el: el,
    clear: clear,
    openModal: openModal,
    closeModal: closeModal,
    isModalOpen: isModalOpen,
    confirmModal: confirmModal,
    kindLabel: kindLabel,
    reasonText: reasonText
  };
}(typeof window !== 'undefined' ? window : globalThis));
