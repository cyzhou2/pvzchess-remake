// battle.js — 战斗界面控制器（画布交互 / 面板 / 商店 / 三选一 / 升变 / 回放 / 自动存档）
(function (global) {
  'use strict';

  var PVZ = global.PVZ;
  var D = PVZ.D;
  var B = PVZ.board;
  var R = PVZ.rules;
  var C = PVZ.combat;
  var U = PVZ.upgrades;
  var PR = PVZ.promotion;
  var SH = PVZ.shop;
  var ST = PVZ.state;
  var PROG = PVZ.progression;
  var STORE = PVZ.storage;
  var UI = PVZ.ui;

  var PHASE = D.PHASE;
  var PRE = D.PRE_CHOICE;
  var KIND = D.KIND;

  function fmtHp(v) {
    return v % 10 === 0 ? String(v / 10) : (v / 10).toFixed(1);
  }

  function nowMs() {
    return (global.performance && global.performance.now) ? global.performance.now() : Date.now();
  }

  function plantHpAt(kind, level) {
    var steps = (kind === KIND.QUEEN || kind === KIND.KING) ? 0 : Math.min(level - 1, 2);
    return D.PLANTS[kind].hp + steps * 10;
  }

  function inList(list, sq) {
    return list.some(function (s) { return s.row === sq.row && s.col === sq.col; });
  }

  function createBattle(deps) {
    deps = deps || {};
    var audio = deps.audio || null;
    var onExit = deps.onExit || function () {};

    var screen = document.getElementById('screen-battle');
    var canvas = document.getElementById('battle-canvas');
    var hudEl = document.getElementById('battle-hud');
    var speciesBar = document.getElementById('species-bar');
    var panelEl = document.getElementById('battle-panel');
    var beanSlot = document.getElementById('bean-slot');
    var itemBar = document.getElementById('item-bar');
    var messageEl = document.getElementById('battle-message');
    var btnSound = document.getElementById('btn-battle-sound');
    var btnHelp = document.getElementById('btn-battle-help');
    var btnMenu = document.getElementById('btn-battle-menu');

    var renderer = PVZ.createRenderer(canvas);
    var replay = PVZ.createReplay({ audio: audio, setMessage: setMessage, pushFx: pushFx });

    var meta = STORE.loadMeta();
    var state = null;
    var ui = null;
    var fx = null;
    var rafId = 0;
    var actionToken = 0;
    var runSlot = null; // { chapter, slot }
    var cursorGhostEl = document.getElementById('cursor-ghost');
    var lastPointer = { x: 0, y: 0 };
    var shovelProbe = null;
    var lastShovelDragAt = 0;
    var canvasPress = null;
    var tilePress = null;
    var beanPress = null;
    var itemProbe = null;
    var lastTapInfo = null;

    function sfx(name) { if (audio) audio.play(name); }

    // —— 提示与特效 ——
    function setMessage(text, kind) {
      if (!messageEl) return;
      messageEl.textContent = text || '';
      messageEl.className = 'battle-message' + (kind ? ' ' + kind : '');
      void messageEl.offsetWidth;
    }

    function pushFx(item) {
      if (!fx) return;
      if (!item) return;
      var t = nowMs();
      if (item.type === 'shake') { fx.shakeT0 = t; return; }
      if (item.type === 'beam') fx.beams.push({ from: item.from, to: item.to, color: item.color, t0: t });
      else if (item.type === 'ring') fx.rings.push({ row: item.row, col: item.col, color: item.color, t0: t });
      else if (item.type === 'float') fx.floats.push({ row: item.row, col: item.col, text: item.text, color: item.color, t0: t });
    }

    function pruneFx() {
      var t = nowMs();
      fx.beams = fx.beams.filter(function (b) { return t - b.t0 < 320; });
      fx.rings = fx.rings.filter(function (r) { return t - r.t0 < 430; });
      fx.floats = fx.floats.filter(function (f) { return t - f.t0 < 900; });
      return fx;
    }

    // —— UI 状态 ——
    function freshUi() {
      return {
        mode: 'IDLE', // IDLE | PLACE_PLANT | SHOVEL | CART | POTION_KIND | PROMOTION_PICK
        pendingKind: null,
        selected: null,
        picked: [],
        attackTargets: [],
        moveHints: [],
        placeHints: [],
        promotionHints: [],
        layoutPick: null,
        promotionPawn: null,
        promotionKind: null,
        hover: null,
        pointer: null,
        dragShovel: false,
        dragKind: null,
        dragPlant: null,
        dragAttack: null,
        dragBean: false,
        dragItem: null,
        cartX8Armed: false,
        energyConfirmKind: null,
        attackableZombies: [],
        cartCol: 0,
        locked: false,
        transitioning: false,
        debugOn: false,
        debugUsed: false,
        actionables: []
      };
    }

    function resetUi() {
      ui = freshUi();
      fx = { beams: [], rings: [], floats: [], shakeT0: 0 };
    }

    function clearSelection() {
      if (!ui) return;
      ui.selected = null;
      ui.picked = [];
      ui.attackTargets = [];
      ui.moveHints = [];
    }

    function shopOpen() {
      if (!state || !ui || ui.locked || ui.transitioning) return false;
      if (replay.isActive()) return false;
      if (ui.mode === 'PROMOTION_PICK') return false;
      if (!R.findKing(state.board)) return false;
      return state.phase === PHASE.PLACEMENT || state.phase === PHASE.PLAYER_TURN;
    }

    // —— 跟随鼠标的虚影 ——
    function computeCellGhost() {
      if (!state || !ui || ui.locked || ui.transitioning || replay.isActive()) return null;
      var hover = ui.hover;
      if (!hover) return null;
      var cell = B.getCell(state.board, hover.row, hover.col);
      if (!R.findKing(state.board)) {
        var ok = hover.row >= D.PLANT_ROW_MIN && hover.row <= D.PLANT_ROW_MAX && !cell;
        return { row: hover.row, col: hover.col, kind: KIND.KING, valid: ok };
      }
      if (ui.mode === 'PLACE_PLANT' && ui.pendingKind) {
        return { row: hover.row, col: hover.col, kind: ui.pendingKind, valid: inList(ui.placeHints, hover) };
      }
      if (ui.dragKind) {
        return { row: hover.row, col: hover.col, kind: ui.dragKind.kind, valid: inList(computePlaceHints(ui.dragKind.kind), hover) };
      }
      if (ui.dragPlant) {
        var dp = B.getCell(state.board, ui.dragPlant.from.row, ui.dragPlant.from.col);
        if (!dp) return null;
        if (hover.row === ui.dragPlant.from.row && hover.col === ui.dragPlant.from.col) return null;
        var okCell = !B.getCell(state.board, hover.row, hover.col) &&
          hover.row >= D.PLANT_ROW_MIN && hover.row <= D.PLANT_ROW_MAX &&
          (dp.kind !== KIND.PAWN || hover.row === D.PAWN_PLANT_ROW);
        return { row: hover.row, col: hover.col, kind: dp.kind, valid: okCell };
      }
      if (ui.dragAttack) {
        var okDrop = inList(ui.attackTargets, hover) ||
          (ui.dragAttack.mode === 'action' && inList(ui.moveHints, hover));
        if (!okDrop) return null;
        return { row: hover.row, col: hover.col, kind: ui.dragAttack.kind, valid: true };
      }
      if (ui.mode === 'PROMOTION_PICK' && ui.promotionKind) {
        return { row: hover.row, col: hover.col, kind: ui.promotionKind, valid: inList(ui.promotionHints, hover) };
      }
      if (ui.selected && ui.moveHints.length) {
        if (hover.row === ui.selected.row && hover.col === ui.selected.col) return null;
        var piece = B.getCell(state.board, ui.selected.row, ui.selected.col);
        if (piece) return { row: hover.row, col: hover.col, kind: piece.kind, valid: inList(ui.moveHints, hover) };
      }
      return null;
    }

    var GHOST_GLYPH = { CART: '☄', SHOVEL: '⛏', POTION_KIND: '✚' };

    function cursorGhostGlyph() {
      if (!state || !ui) return null;
      if (screen && !screen.classList.contains('active')) return null;
      if (UI.isModalOpen() || replay.isActive() || ui.locked || ui.transitioning) return null;
      if (!R.findKing(state.board)) return D.GLYPH[KIND.KING];
      if (ui.mode === 'PLACE_PLANT' && ui.pendingKind) return D.GLYPH[ui.pendingKind];
      if (ui.dragBean) return '☀';
      if (ui.dragItem) {
        if (ui.dragItem.id === 'SUPER_POTION') return '✚';
        if (ui.dragItem.id === 'CART_X8') return '☄☄';
        return '☄';
      }
      if (ui.dragKind) return D.GLYPH[ui.dragKind.kind];
      if (ui.dragPlant) {
        var dpg = B.getCell(state.board, ui.dragPlant.from.row, ui.dragPlant.from.col);
        if (dpg) return D.GLYPH[dpg.kind];
      }
      if (ui.dragAttack) return D.GLYPH[ui.dragAttack.kind];
      if (ui.dragShovel) return GHOST_GLYPH.SHOVEL;
      if (GHOST_GLYPH[ui.mode]) return GHOST_GLYPH[ui.mode];
      if (ui.selected && ui.moveHints.length && ui.pointer) {
        var p = B.getCell(state.board, ui.selected.row, ui.selected.col);
        if (p) return D.GLYPH[p.kind];
      }
      return null;
    }

    function updateCursorGhost() {
      if (!cursorGhostEl) return;
      var glyph = cursorGhostGlyph();
      if (!glyph) {
        cursorGhostEl.classList.add('hidden');
        return;
      }
      cursorGhostEl.textContent = glyph;
      cursorGhostEl.classList.remove('hidden');
      cursorGhostEl.style.left = lastPointer.x + 'px';
      cursorGhostEl.style.top = lastPointer.y + 'px';
    }

    document.addEventListener('pointermove', function (e) {
      lastPointer.x = e.clientX;
      lastPointer.y = e.clientY;
      if (cursorGhostEl && !cursorGhostEl.classList.contains('hidden')) {
        cursorGhostEl.style.left = e.clientX + 'px';
        cursorGhostEl.style.top = e.clientY + 'px';
      }
    }, { passive: true });

    // —— 渲染循环 ——
    function presentation() {
      var board = (replay.isActive() && replay.board()) ? replay.board() : state.board;
      var picked = ui.picked.slice();
      if (ui.layoutPick) picked.push(ui.layoutPick);
      return {
        board: board,
        selected: ui.selected,
        moveHints: ui.moveHints,
        attackTargets: ui.attackTargets,
        picked: picked,
        actionable: ui.actionables,
        placeHints: ui.placeHints,
        promotionHints: ui.promotionHints,
        cartCol: ui.cartCol,
        hover: ui.hover,
        ghost: computeCellGhost(),
        attackableZombies: ui.attackableZombies,
        fx: pruneFx(),
        levelOf: function (p) { return state.species.level[p.kind] || 1; }
      };
    }

    function frame(now) {
      if (!state) return;
      renderer.draw(presentation(), now);
      rafId = global.requestAnimationFrame(frame);
    }

    function show() {
      if (screen) screen.classList.add('active');
      renderer.resize();
      if (!rafId) rafId = global.requestAnimationFrame(frame);
      updateSoundBtn();
    }

    function hide() {
      if (screen) screen.classList.remove('active');
      if (rafId) {
        global.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      replay.skip();
      actionToken += 1;
      ui.hover = null;
      ui.pointer = null;
      if (cursorGhostEl) cursorGhostEl.classList.add('hidden');
    }

    // —— 存档辅助 ——
    function saveMetaSafe() { STORE.saveMeta(meta); }

    function saveToBoundSlot() {
      if (!state || !runSlot) return false;
      return STORE.saveGameToSlot(runSlot.chapter, runSlot.slot, state, { debugUsed: ui ? ui.debugUsed : false });
    }

    function autoSaveIfPossible() {
      if (!state || !ui) return;
      if (state.phase !== PHASE.PLACEMENT && state.phase !== PHASE.PLAYER_TURN) return;
      if (!R.findKing(state.board)) return;
      saveToBoundSlot();
    }

    function maybeSaveOnExit() {
      if (!state || !ui) return;
      if (!R.findKing(state.board)) return;
      // 只在布阵期落盘：波中残局可能是必败态，写入会覆盖可用的开波存档
      if (state.phase === PHASE.PLACEMENT) {
        saveToBoundSlot();
      }
    }

    // —— 开始 / 恢复 ——
    function startNewRun(chapter, slot) {
      actionToken += 1;
      meta = STORE.loadMeta();
      state = ST.createGameState({ chapter: chapter || 1, level: 1 });
      runSlot = { chapter: chapter || 1, slot: slot || 1 };
      resetUi();
      setMessage('新存档：第 1 天，点击白方 1-4 行空格放置你的王（右上角「教程」可查看玩法）。', 'info');
      UI.closeModal();
      saveToBoundSlot();
      refreshAll();
    }

    function resume(data, chapter, slot) {
      actionToken += 1;
      state = ST.createGameState({ level: 1 });
      STORE.applySaveData(state, data);
      runSlot = { chapter: chapter || state.chapter || 1, slot: slot || 1 };
      resetUi();
      ui.debugUsed = !!data.debugUsed;
      ui.debugOn = !!data.debugUsed;
      UI.closeModal();
      normalizeAfterLoad();
      refreshAll();
    }

    function resetRun() {
      actionToken += 1;
      ST.resetGameState(state);
      resetUi();
      UI.closeModal();
      setMessage('已在存档槽 ' + (runSlot ? runSlot.slot : '-') + ' 重新开始：点击白方 1-4 行空格放置你的王。', 'info');
      saveToBoundSlot();
      sfx('turn');
      refreshAll();
    }

    function normalizeAfterLoad() {
      var king = R.findKing(state.board);
      if (state.result === 'LOST' || state.phase === PHASE.LOST) {
        ui.locked = true;
        setMessage('王被击倒……第 ' + state.level + ' 天失守。', 'error');
        showResult();
        return;
      }
      if (state.result === 'WON' || (state.phase === PHASE.WON && state.result === 'WON')) {
        ui.locked = true;
        showResult();
        return;
      }
      if (state.phase === PHASE.WON) {
        setMessage('存档恢复：第 ' + state.level + ' 天已清空，正在推进……', 'info');
        handleWaveCleared();
        return;
      }
      if (!king) {
        setMessage('存档已载入：请先放置你的王。', 'success');
        return;
      }
      if (state.phase === PHASE.PLACEMENT) {
        setMessage('存档已载入：第 ' + state.level + ' 天，战前布局。', 'success');
        return;
      }
      if (state.phase === PHASE.PLAYER_TURN) {
        var pawn = R.findPawnAwaitingPromotion(state.board);
        if (pawn) {
          beginPromotion({ row: pawn.row, col: pawn.col });
          setMessage('存档恢复：兵已抵达底线，请完成升变。', 'warn');
        } else {
          setMessage('存档已载入：第 ' + state.level + ' 天，你的回合。', 'success');
        }
        return;
      }
      if (state.phase === PHASE.ZOMBIE_TURN) {
        setMessage('存档恢复：继续僵尸回合……', 'info');
        runZombiePhase();
      }
    }

    // —— 整体刷新 ——
    function refreshAll() {
      if (!state) return;
      ui.actionables = PROG.listActionablePlants(state);
      ui.attackableZombies = computeAttackableZombies();
      refreshHud();
      refreshSpecies();
      refreshBean();
      refreshItems();
      refreshPanel();
      updateCursorGhost();
    }

    // 可被任一植物打到的僵尸（渲染脚下橙圈 / 双击自动攻击用；先手阶段也提示）
    function computeAttackableZombies() {
      if (!state) return [];
      var strikeReady = state.phase === PHASE.PLACEMENT && state.preChoice === null;
      var playerReady = state.phase === PHASE.PLAYER_TURN && !state.playerActed;
      if (!strikeReady && !playerReady) return [];
      if (ui.mode === 'PROMOTION_PICK') return [];
      var seen = {};
      var out = [];
      B.listPieces(state.board).forEach(function (p) {
        if (p.owner !== D.OWNER.PLANT || p.kind === KIND.KING) return;
        var lvl = state.species.level[p.kind];
        R.playerAttackTargets(p, state.board, lvl).forEach(function (t) {
          var key = t.row + ',' + t.col;
          if (seen[key]) return;
          var cell = B.getCell(state.board, t.row, t.col);
          if (cell && cell.owner === D.OWNER.ZOMBIE) {
            seen[key] = 1;
            out.push({ row: t.row, col: t.col });
          }
        });
      });
      return out;
    }

    function refreshHud() {
      if (!hudEl) return;
      UI.clear(hudEl);
      function chip(label, value, cls) {
        var node = UI.el('div', 'hud-chip' + (cls ? ' ' + cls : ''));
        node.appendChild(UI.el('span', 'hud-label', label));
        node.appendChild(UI.el('span', 'hud-value', String(value)));
        return node;
      }
      hudEl.appendChild(chip('金币', state.gold, 'gold'));
      hudEl.appendChild(chip('天', state.level + '/' + D.TOTAL_LEVELS));
      hudEl.appendChild(chip('僵尸', PROG.countZombies(state.board)));
      if (ui.debugOn) hudEl.appendChild(chip('调试', 'ON', 'debug'));
    }

    // —— 兵种卡（2 行 × 3：兵马象车后王） ——
    var SPECIES_ORDER = [KIND.PAWN, KIND.KNIGHT, KIND.BISHOP, KIND.ROOK, KIND.QUEEN, KIND.KING];

    function refreshSpecies() {
      if (!speciesBar) return;
      UI.clear(speciesBar);
      SPECIES_ORDER.forEach(function (kind) {
        var tile = UI.el('div', 'species-tile');
        tile.dataset.kind = kind;
        if (kind === KIND.KING) {
          tile.classList.add('king');
          var khead = UI.el('div', 'st-head');
          khead.appendChild(UI.el('span', 'st-glyph', D.GLYPH[kind]));
          khead.appendChild(UI.el('span', 'st-name', D.KIND_LABEL[kind]));
          tile.appendChild(khead);
          tile.appendChild(UI.el('div', 'st-stat', R.findKing(state.board) ? '镇守底线 · 不可升级' : '先点棋盘放置王'));
          speciesBar.appendChild(tile);
          return;
        }
        var cfg = D.PLANTS[kind];
        var lv = state.species.level[kind];
        var max = cfg.maxLevel;
        var count = countOnBoard(kind);
        var full = count >= cfg.maxCount;
        if (full) tile.classList.add('full');
        var potionReady = ui.mode === 'POTION_KIND' || (ui.dragItem && ui.dragItem.id === 'SUPER_POTION');
        if (potionReady && lv < max) tile.classList.add('choosable');
        if (ui.mode === 'PLACE_PLANT' && ui.pendingKind === kind) tile.classList.add('armed');

        var head = UI.el('div', 'st-head');
        head.appendChild(UI.el('span', 'st-glyph', D.GLYPH[kind]));
        head.appendChild(UI.el('span', 'st-name', D.KIND_LABEL[kind]));
        head.appendChild(UI.el('span', 'st-lv', lv >= max ? 'MAX' : 'Lv' + lv));
        tile.appendChild(head);
        tile.appendChild(UI.el('div', 'st-stat',
          '攻' + fmtHp(C.plantAttackAt(kind, lv)) + ' 血' + fmtHp(plantHpAt(kind, lv)) + ' · 场' + count + '/' + cfg.maxCount));

        if (lv < max) {
          var need = cfg.upgradeEnergy[lv - 1];
          var bar = UI.el('div', 'energy-bar');
          var fill = UI.el('i');
          fill.style.width = Math.max(0, Math.min(100, Math.round((state.species.energy[kind] / need) * 100))) + '%';
          bar.appendChild(fill);
          tile.appendChild(bar);
          var confirming = ui.energyConfirmKind === kind;
          tile.appendChild(UI.el('div', 'st-energy' + (confirming ? ' confirm' : ''),
            confirming
              ? '＋能量 ' + U.energyPrice(kind, lv) + '金？点我'
              : '能量' + state.species.energy[kind] + '/' + need + ' · 买' + U.energyPrice(kind, lv) + '金'));
        } else {
          tile.appendChild(UI.el('div', 'st-energy max', '满级' + (kind !== KIND.QUEEN ? ' · 可移动' : '')));
        }
        speciesBar.appendChild(tile);
      });
    }

    // 兵种卡单击：装填种植 + 出现能量确认；确认后每点一次买 1 能量
    function onSpeciesTap(kind) {
      if (!state || !ui) return;
      if (ui.locked || ui.transitioning || replay.isActive() || UI.isModalOpen()) return;
      if (kind === KIND.KING) {
        if (ui.mode === 'PLACE_PLANT' && ui.pendingKind) {
          putDownHeldPlant();
          return;
        }
        if (R.findKing(state.board)) {
          setMessage('王镇守底线：不能攻击、移动或被铲除。', 'info');
          return;
        }
        cancelModeSilent();
        ui.placeHints = computePlaceHints(KIND.KING);
        sfx('click');
        setMessage('点击白方 1-4 行空格放下王；也可以直接把王卡拖到棋盘格上。', 'info');
        refreshAll();
        return;
      }
      if (ui.mode === 'POTION_KIND') { applyPotionTo(kind); return; }
      if (!shopOpen()) {
        sfx('error');
        setMessage('当前不是你的操作阶段。', 'warn');
        return;
      }
      var lv = state.species.level[kind];
      var max = D.PLANTS[kind].maxLevel;
      var full = countOnBoard(kind) >= D.PLANTS[kind].maxCount;
      if (ui.energyConfirmKind === kind && lv < max) {
        buyEnergyClick(kind);
        return;
      }
      ui.energyConfirmKind = lv < max ? kind : null;
      ui.cartCol = 0;
      if (!full) {
        ui.mode = 'PLACE_PLANT';
        ui.pendingKind = kind;
        ui.placeHints = computePlaceHints(kind);
        clearSelection();
      }
      var bits = [];
      if (lv < max) bits.push('再点【' + UI.kindLabel(kind) + '】买 1 能量（' + U.energyPrice(kind, lv) + '金）');
      if (!full) bits.push('点棋盘绿格或拖兵种卡到棋盘种下（' + D.PLANTS[kind].cost + '金）');
      else bits.push(UI.kindLabel(kind) + ' 场上已满');
      sfx('click');
      setMessage(bits.join(' · '), 'info');
      refreshAll();
    }

    function applyPotionTo(kind) {
      cancelModeSilent();
      try {
        var res = SH.buyItem(state, 'SUPER_POTION', kind);
        clearSelection();
        sfx('promote');
        setMessage(D.ITEMS.SUPER_POTION.name + '：' + UI.kindLabel(kind) + ' 已满级（-' + res.price + ' 金币）', 'success');
        refreshAll();
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
        refreshAll();
      }
    }

    function buyEnergyClick(kind) {
      if (!shopOpen()) return;
      try {
        var price = U.buyEnergy(state.species, state, kind);
        sfx('buy');
        var lv = state.species.level[kind];
        var maxed = lv >= D.PLANTS[kind].maxLevel;
        if (maxed) ui.energyConfirmKind = null;
        setMessage('获得 1 能量：' + UI.kindLabel(kind) + (maxed ? '（已满级！）' : '') + '（-' + price + ' 金币）', 'success');
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
      }
      refreshAll();
    }

    // —— 能量豆槽（开局三选一的替代：拖到兵种=升级能量 / 拖到棋盘=调整站位） ——
    function refreshBean() {
      if (!beanSlot) return;
      UI.clear(beanSlot);
      if (!state) { beanSlot.classList.add('hidden'); return; }
      var king = R.findKing(state.board);
      var inPlacement = state.phase === PHASE.PLACEMENT && !!king;
      var showBean = inPlacement && state.preChoice === null;
      var showGo = inPlacement && state.preChoice === PRE.LAYOUT;
      beanSlot.classList.toggle('hidden', !showBean && !showGo);
      if (showBean) {
        var orb = UI.el('div', 'bean');
        orb.textContent = '☀';
        beanSlot.appendChild(orb);
        beanSlot.appendChild(UI.el('div', 'bean-hint',
          '能量豆：拖到兵种卡 = 升级能量 · 拖到棋盘 = 调整站位。不用豆、点植物或双击可攻击的僵尸开打 = 先下手为强'));
      } else if (showGo) {
        var go = UI.el('button', 'btn primary bean-go', '开战 · 第 ' + state.level + ' 天');
        go.type = 'button';
        go.addEventListener('click', startWaveFromLayout);
        beanSlot.appendChild(go);
        beanSlot.appendChild(UI.el('div', 'bean-hint', '调整站位：拖动植物到白方 1-4 行空格（兵限第 2 行）'));
      }
    }

    function startWaveFromLayout() {
      if (!state) return;
      try {
        ui.layoutPick = null;
        PROG.startWave(state);
        sfx('turn');
        setMessage('布局完成，本波僵尸先行动……', 'info');
        autoSaveIfPossible();
        refreshAll();
        runZombiePhase();
      } catch (err) { setMessage(UI.reasonText(err), 'error'); }
    }

    function beanToSpecies(kind) {
      if (!state) return;
      if (kind === KIND.KING) {
        sfx('error');
        setMessage('能量豆不能给王。', 'warn');
        return;
      }
      if (state.preChoice !== null) { setMessage('本波能量豆已用过。', 'warn'); return; }
      try {
        PROG.applyPreChoice(state, PRE.UPGRADE, kind);
        ui.energyConfirmKind = null;
        ui.mode = 'IDLE';
        clearSelection();
        PROG.startWave(state);
        sfx('turn');
        setMessage('能量豆：' + UI.kindLabel(kind) + ' +1 能量。本波僵尸先行动……', 'success');
        autoSaveIfPossible();
        refreshAll();
        runZombiePhase();
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
        refreshAll();
      }
    }

    function beanToBoard() {
      if (!state || state.preChoice !== null) return;
      try {
        PROG.applyPreChoice(state, PRE.LAYOUT);
        sfx('click2');
        setMessage('调整站位：拖动植物到新位置，或点植物再点空格；完成后点「开战」。', 'info');
        refreshAll();
      } catch (err) { setMessage(UI.reasonText(err), 'error'); }
    }

    // —— 道具栏 ——
    function refreshItems() {
      if (!itemBar) return;
      UI.clear(itemBar);
      if (!state) return;
      var usable = (state.phase === PHASE.PLACEMENT || state.phase === PHASE.PLAYER_TURN) &&
        ui.mode !== 'PROMOTION_PICK' && !!R.findKing(state.board);
      function addTile(glyph, name, priceText, opts) {
        opts = opts || {};
        var btn = UI.el('button', 'item-tile' + (opts.armed ? ' armed' : ''));
        btn.type = 'button';
        btn.disabled = !usable || !!opts.disabled;
        if (opts.item) btn.dataset.item = opts.item;
        btn.appendChild(UI.el('span', 'it-glyph', glyph));
        btn.appendChild(UI.el('span', 'it-name', name));
        btn.appendChild(UI.el('span', 'it-price', priceText));
        btn.addEventListener('click', opts.onClick || function () {});
        itemBar.appendChild(btn);
        return btn;
      }
      addTile('✚', '药水', D.ITEMS.SUPER_POTION.cost, {
        item: 'SUPER_POTION',
        disabled: state.gold < D.ITEMS.SUPER_POTION.cost,
        onClick: function () { buyItemClick('SUPER_POTION'); }
      });
      var gainerOwned = SH.goldGainerCount(state) >= D.ECONOMY.GOLD_GAINER_TOTAL_MAX;
      addTile('◉', '金币人', gainerOwned ? '已持' : D.ITEMS.GOLD_GAINER.cost, {
        disabled: gainerOwned || state.gold < D.ITEMS.GOLD_GAINER.cost,
        onClick: function () { buyItemClick('GOLD_GAINER'); }
      });
      addTile('◉', '金币+', gainerOwned ? '已持' : D.ITEMS.GOLD_GAINER_PLUS.cost, {
        disabled: gainerOwned || state.gold < D.ITEMS.GOLD_GAINER_PLUS.cost,
        onClick: function () { buyItemClick('GOLD_GAINER_PLUS'); }
      });
      addTile('☄', '推车', D.ITEMS.CART.cost, {
        item: 'CART',
        disabled: state.gold < D.ITEMS.CART.cost,
        onClick: function () { buyItemClick('CART'); }
      });
      var x8Price = SH.cartX8Price(state);
      addTile('☄☄', '推车×8', ui.cartX8Armed ? '再点确认' : (x8Price === 0 ? '免费' : String(x8Price)), {
        item: 'CART_X8',
        armed: ui.cartX8Armed,
        disabled: state.gold < x8Price,
        onClick: onCartX8Tap
      });
      var shovelBtn = UI.el('button', 'item-tile shovel' + (ui.mode === 'SHOVEL' ? ' active' : ''));
      shovelBtn.type = 'button';
      shovelBtn.disabled = !usable;
      shovelBtn.appendChild(UI.el('span', 'it-glyph', '⛏'));
      shovelBtn.appendChild(UI.el('span', 'it-name', '铲子'));
      shovelBtn.appendChild(UI.el('span', 'it-price', '返还半价'));
      shovelBtn.addEventListener('click', function () {
        if (nowMs() - lastShovelDragAt < 350) return;
        if (ui.mode === 'SHOVEL') { cancelMode(); return; }
        armShovelMode();
      });
      itemBar.appendChild(shovelBtn);
    }

    // —— 底部操作条（模式提示 / 选中植物 / 升变 / 跳过 / 调试） ——
    var MODE_HINT = {
      PLACE_PLANT: '种植模式',
      SHOVEL: '铲子模式',
      CART: '推车模式',
      POTION_KIND: '超能药水'
    };

    function stripBtn(label, handler, opts) {
      opts = opts || {};
      var btn = UI.el('button', 'btn tiny' + (opts.primary ? ' primary' : '') + (opts.cls ? ' ' + opts.cls : ''), label);
      btn.type = 'button';
      btn.disabled = !!opts.disabled;
      if (opts.active) btn.classList.add('active');
      btn.addEventListener('click', handler);
      return btn;
    }

    function stripRow(text) {
      var row = UI.el('div', 'strip-row');
      if (text) row.appendChild(UI.el('span', 'strip-text', text));
      return row;
    }

    function modeText() {
      if (ui.mode === 'PLACE_PLANT' && ui.pendingKind) {
        return '种植【' + UI.kindLabel(ui.pendingKind) + '】' + D.PLANTS[ui.pendingKind].cost + ' 金：点绿格种下';
      }
      if (ui.mode === 'SHOVEL') return '铲子：点或拖到植物上铲除（半价返还）';
      if (ui.mode === 'CART') return '小推车：点一列清除该列僵尸';
      if (ui.mode === 'POTION_KIND') return '药水：点一个兵种卡使其瞬间满级';
      return MODE_HINT[ui.mode] || '';
    }

    function refreshPanel() {
      if (!panelEl) return;
      UI.clear(panelEl);
      if (!state) { panelEl.classList.add('hidden'); return; }
      var king = R.findKing(state.board);

      if (!king) {
        panelEl.appendChild(stripRow('点击白方 1-4 行空格放王，也可以把王卡拖到棋盘（王不能攻击、移动或被铲除）'));
      }

      if (MODE_HINT[ui.mode]) {
        var row = stripRow(modeText());
        row.appendChild(stripBtn('取消', cancelMode));
        panelEl.appendChild(row);
      }

      if (ui.mode === 'PROMOTION_PICK') {
        panelEl.appendChild(stripRow('兵升变：选择兵种，再点白方 1-4 行绿格落子'));
        var kindsRow = UI.el('div', 'strip-row');
        PR.VALID_TARGETS.forEach(function (kind) {
          var full = countOnBoard(kind) >= D.PLANTS[kind].maxCount;
          kindsRow.appendChild(stripBtn(
            UI.kindLabel(kind) + (full ? '·满' : '') + (ui.promotionKind === kind ? ' ✓' : ''),
            function () { choosePromotionKind(kind); },
            { disabled: full, active: ui.promotionKind === kind }
          ));
        });
        panelEl.appendChild(kindsRow);
        if (ui.promotionKind) panelEl.appendChild(stripRow('点击白方 1-4 行绿色空格落子（仅空格）'));
      }

      var sel = ui.selected;
      if (sel && state.phase === PHASE.PLAYER_TURN) {
        var piece = B.getCell(state.board, sel.row, sel.col);
        if (piece) {
          var lv = state.species.level[piece.kind];
          var maxT = D.TARGET_COUNTS[piece.kind][lv - 1];
          var srow = stripRow('【' + UI.kindLabel(piece.kind) + '】Lv' + lv + ' @' + B.toAlgebraic(sel.row, sel.col) +
            ' · 红格攻击' + (ui.moveHints.length ? ' · 蓝点移动' : ''));
          if (ui.attackTargets.length > 0 && maxT > 1) {
            srow.appendChild(stripBtn('发射 ' + ui.picked.length + '/' + maxT, function () {
              var p = B.getCell(state.board, sel.row, sel.col);
              if (p) fireAttack(p, ui.picked.slice());
            }, { primary: true, disabled: ui.picked.length < 1 }));
          }
          srow.appendChild(stripBtn('取消', cancelMode));
          panelEl.appendChild(srow);
        }
      }

      if (state.phase === PHASE.PLAYER_TURN && ui.mode === 'IDLE' && !ui.selected && king) {
        var skipRow = stripRow('每回合 1 株植物行动 · 双击僵尸自动攻击');
        skipRow.appendChild(stripBtn('跳过行动', doSkipAction, { primary: true, cls: 'skip-action' }));
        panelEl.appendChild(skipRow);
      }

      if (state.phase === PHASE.ZOMBIE_TURN) {
        panelEl.appendChild(stripRow('僵尸行动中……点击棋盘可跳过回放'));
      }

      if (ui.debugOn) {
        var drow = UI.el('div', 'strip-row');
        drow.appendChild(stripBtn('+999999 金币', function () {
          state.gold += D.ECONOMY.DEBUG_GOLD_GRANT;
          ui.debugUsed = true;
          sfx('coin');
          setMessage('调试：金币 +' + D.ECONOMY.DEBUG_GOLD_GRANT, 'warn');
          refreshAll();
        }));
        drow.appendChild(stripBtn('等级重置', function () {
          var fresh = U.createSpeciesLevels();
          Object.keys(fresh.level).forEach(function (k) {
            state.species.level[k] = fresh.level[k];
            state.species.energy[k] = fresh.energy[k];
          });
          ui.debugUsed = true;
          clearSelection();
          setMessage('调试：全部兵种回到 1 级。', 'warn');
          refreshAll();
        }));
        var selJump = UI.el('select', 'debug-select');
        for (var i = 1; i <= D.TOTAL_LEVELS; i += 1) {
          var opt = UI.el('option');
          opt.value = String(i);
          opt.textContent = '第 ' + i + ' 天';
          selJump.appendChild(opt);
        }
        selJump.value = String(state.level);
        drow.appendChild(selJump);
        drow.appendChild(stripBtn('跳转', function () {
          try {
            ui.debugUsed = true;
            clearSelection();
            cancelModeSilent();
            PROG.jumpToLevel(state, parseInt(selJump.value, 10));
            sfx('turn');
            setMessage('调试：跳转到第 ' + state.level + ' 天。', 'warn');
            refreshAll();
          } catch (err) { setMessage(UI.reasonText(err), 'error'); }
        }));
        panelEl.appendChild(drow);
      }

      if (!panelEl.firstChild) panelEl.classList.add('empty');
      else panelEl.classList.remove('empty');
      panelEl.classList.remove('hidden');
    }

    // —— 画布交互 ——
    function cellAtClientPoint(x, y) {
      var rect = canvas.getBoundingClientRect();
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
      return renderer.cellAtPoint(x - rect.left, y - rect.top);
    }

    function cellFromEvent(e) {
      return cellAtClientPoint(e.clientX, e.clientY);
    }

    canvas.addEventListener('pointerdown', function (e) {
      if (!state) return;
      // 抑制双击选字/默认手势（触屏双击棋盘会出现文字选区蓝影）
      if (e.cancelable) e.preventDefault();
      if (audio) audio.unlock();
      if (replay.isActive()) { replay.skip(); return; }
      if (UI.isModalOpen()) return;
      if (ui.locked || ui.transitioning) return;
      var sq = cellFromEvent(e);
      if (!sq) return;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 合成事件无捕获 */ }
      var piece = B.getCell(state.board, sq.row, sq.col);
      var plantPiece = !!piece && piece.owner === D.OWNER.PLANT;
      var fighter = plantPiece && piece.kind !== KIND.KING;
      var layoutDrag = state.phase === PHASE.PLACEMENT && state.preChoice === PRE.LAYOUT && plantPiece;
      var strikeDrag = state.phase === PHASE.PLACEMENT && state.preChoice === null && fighter && ui.mode === 'IDLE';
      var actionDrag = state.phase === PHASE.PLAYER_TURN && fighter && !state.playerActed && ui.mode === 'IDLE';
      canvasPress = {
        sq: sq, x0: e.clientX, y0: e.clientY, moved: false,
        couldDrag: layoutDrag || strikeDrag || actionDrag,
        dragMode: layoutDrag ? 'layout' : (strikeDrag ? 'strike' : (actionDrag ? 'action' : null))
      };
    });

    canvas.addEventListener('pointermove', function (e) {
      if (!state) return;
      var sq = cellFromEvent(e);
      ui.hover = sq;
      ui.pointer = sq ? { row: sq.row, col: sq.col } : null;
      if (ui.mode === 'CART' && !ui.locked) ui.cartCol = sq ? sq.col : 0;
      if (canvasPress && !ui.locked) {
        var dx = e.clientX - canvasPress.x0;
        var dy = e.clientY - canvasPress.y0;
        if (dx * dx + dy * dy > 100) canvasPress.moved = true;
        if (canvasPress.moved && canvasPress.couldDrag && !ui.dragPlant && !ui.dragAttack) {
          var p0 = B.getCell(state.board, canvasPress.sq.row, canvasPress.sq.col);
          if (p0 && p0.owner === D.OWNER.PLANT) {
            if (canvasPress.dragMode === 'layout') {
              ui.dragPlant = { from: { row: p0.row, col: p0.col } };
              ui.layoutPick = null;
              sfx('click');
              setMessage('拖动【' + UI.kindLabel(p0.kind) + '】到白方 1-4 行空位放开' +
                (p0.kind === KIND.PAWN ? '（兵限第 2 行）' : '') + '。', 'info');
              refreshAll();
            } else if (canvasPress.dragMode) {
              ui.dragAttack = { from: { row: p0.row, col: p0.col }, kind: p0.kind, mode: canvasPress.dragMode };
              selectPlant(p0);
              setMessage(canvasPress.dragMode === 'strike'
                ? '拖到红格僵尸上松开 = 先下手为强并开火；松开在其他位置取消。'
                : '拖到红格攻击、蓝点移动，松开即释放。', 'info');
            }
          }
        }
      }
      updateCursorGhost();
    });

    canvas.addEventListener('pointerup', function (e) {
      if (!state) return;
      var press = canvasPress;
      canvasPress = null;
      if (!press) return;
      if (ui.dragPlant) {
        var from = ui.dragPlant.from;
        ui.dragPlant = null;
        updateCursorGhost();
        if (ui.locked || ui.transitioning || UI.isModalOpen() || replay.isActive()) return;
        var sq = cellAtClientPoint(e.clientX, e.clientY);
        if (sq && (sq.row !== from.row || sq.col !== from.col)) {
          layoutMove(from, sq);
        } else if (sq) {
          // 拖回原格视为点选
          layoutClick(press.sq, B.getCell(state.board, press.sq.row, press.sq.col));
        } else {
          setMessage('已取消拖动。', 'info');
          refreshAll();
        }
        return;
      }
      if (ui.dragAttack) {
        var dFrom = ui.dragAttack.from;
        var dMode = ui.dragAttack.mode;
        ui.dragAttack = null;
        updateCursorGhost();
        if (ui.locked || ui.transitioning || UI.isModalOpen() || replay.isActive()) return;
        var attacker = B.getCell(state.board, dFrom.row, dFrom.col);
        if (!attacker || attacker.owner !== D.OWNER.PLANT) { clearSelection(); refreshAll(); return; }
        var drop = cellAtClientPoint(e.clientX, e.clientY);
        if (drop && inList(ui.attackTargets, drop)) {
          if (dMode === 'strike' && state.phase === PHASE.PLACEMENT) {
            try {
              PROG.applyPreChoice(state, PRE.FIRST_STRIKE);
              PROG.startWave(state);
            } catch (err) {
              sfx('error');
              setMessage(UI.reasonText(err), 'error');
              clearSelection();
              refreshAll();
              return;
            }
            sfx('turn');
            autoSaveIfPossible();
          }
          var dLv = state.species.level[attacker.kind];
          var dMaxT = D.TARGET_COUNTS[attacker.kind][dLv - 1];
          var dSliding = attacker.kind === KIND.BISHOP || attacker.kind === KIND.ROOK || attacker.kind === KIND.QUEEN;
          var dPicked = (dSliding && dMaxT > 1)
            ? R.targetsAlongRay(attacker, ui.attackTargets, drop, dMaxT)
            : [{ row: drop.row, col: drop.col }];
          fireAttack(attacker, dPicked);
          return;
        }
        if (dMode === 'action' && drop && inList(ui.moveHints, drop)) {
          moveSelectedTo(drop);
          return;
        }
        if (dMode === 'strike' || (drop && drop.row === dFrom.row && drop.col === dFrom.col)) {
          clearSelection();
          setMessage('已取消拖动。', 'info');
          refreshAll();
          return;
        }
        setMessage('未释放到合法目标：红格攻击' + (ui.moveHints.length ? '、蓝点移动' : '') + '。', 'warn');
        refreshAll();
        return;
      }
      updateCursorGhost();
      if (!press.moved) handleTap(press.sq);
    });

    canvas.addEventListener('pointercancel', function () {
      canvasPress = null;
      if (!ui) return;
      if (ui.dragPlant) {
        ui.dragPlant = null;
        setMessage('已取消拖动。', 'info');
        updateCursorGhost();
        refreshAll();
      }
      if (ui.dragAttack) {
        var dModeCancel = ui.dragAttack.mode;
        ui.dragAttack = null;
        if (dModeCancel === 'strike') clearSelection();
        setMessage('已取消拖动。', 'info');
        updateCursorGhost();
        refreshAll();
      }
    });

    canvas.addEventListener('pointerleave', function () {
      if (!state) return;
      if (canvasPress && canvasPress.moved) return; // 拖拽中保留悬停
      ui.hover = null;
      ui.pointer = null;
      if (ui.mode === 'CART') ui.cartCol = 0;
      updateCursorGhost();
    });

    canvas.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      if (replay.isActive()) return;
      if (UI.isModalOpen()) return;
      cancelMode();
    });

    // 单击（pointerup 且未拖动）；同一格 340ms 内二击 = 双击
    function handleTap(sq) {
      if (!state || ui.locked || ui.transitioning || replay.isActive() || UI.isModalOpen()) return;
      var t = nowMs();
      var dbl = lastTapInfo && lastTapInfo.row === sq.row && lastTapInfo.col === sq.col &&
        (t - lastTapInfo.t) < 340;
      lastTapInfo = { row: sq.row, col: sq.col, t: t };
      if (dbl) {
        var cell = B.getCell(state.board, sq.row, sq.col);
        if (cell && cell.owner === D.OWNER.ZOMBIE && tryAutoAttackZombie(sq)) return;
      }
      handleCellClick(sq);
    }

    // 双击僵尸：自动用攻击力最高且能命中的植物开火（象/车/后保留穿透多选）
    function tryAutoAttackZombie(sq) {
      if (!state) return false;
      var strikeReady = state.phase === PHASE.PLACEMENT && state.preChoice === null;
      var playerReady = state.phase === PHASE.PLAYER_TURN && !state.playerActed;
      if (!strikeReady && !playerReady) return false;
      if (ui.mode !== 'IDLE' || ui.selected) return false;
      var best = null;
      B.listPieces(state.board).forEach(function (p) {
        if (p.owner !== D.OWNER.PLANT || p.kind === KIND.KING) return;
        var lvl = state.species.level[p.kind];
        var targets = R.playerAttackTargets(p, state.board, lvl);
        if (!inList(targets, sq)) return;
        var maxT = D.TARGET_COUNTS[p.kind][lvl - 1];
        var sliding = p.kind === KIND.BISHOP || p.kind === KIND.ROOK || p.kind === KIND.QUEEN;
        var picked = (sliding && maxT > 1) ? R.targetsAlongRay(p, targets, sq, maxT) : [sq];
        var score = C.plantAttackAt(p.kind, lvl) * 100 + picked.length;
        if (!best || score > best.score) best = { piece: p, picked: picked, score: score };
      });
      if (!best) {
        sfx('error');
        setMessage('没有植物能攻击到这只僵尸。', 'warn');
        return true;
      }
      if (strikeReady) {
        try {
          PROG.applyPreChoice(state, PRE.FIRST_STRIKE);
          PROG.startWave(state);
        } catch (err) {
          sfx('error');
          setMessage(UI.reasonText(err), 'error');
          return true;
        }
        sfx('turn');
        autoSaveIfPossible();
      }
      fireAttack(best.piece, best.picked);
      return true;
    }

    // 放下王（点击棋盘或拖王卡到棋盘均走这里）
    function placeKingAt(sq) {
      var cell = B.getCell(state.board, sq.row, sq.col);
      if (sq.row < D.PLANT_ROW_MIN || sq.row > D.PLANT_ROW_MAX || cell) {
        sfx('error');
        setMessage('王必须放在白方 1-4 行空格。', 'warn');
        return false;
      }
      ST.placeKing(state, sq.row, sq.col);
      ui.placeHints = [];
      sfx('plant');
      setMessage('王已就位：' + B.toAlgebraic(sq.row, sq.col) + '。拖能量豆到兵种卡（升级能量）或棋盘（调整站位），也可以直接点植物先手开波。', 'success');
      autoSaveIfPossible();
      refreshAll();
      return true;
    }

    function handleCellClick(sq) {
      if (state.phase === PHASE.LOST || state.phase === PHASE.WON || state.result === 'WON' || state.result === 'LOST') return;
      var cell = B.getCell(state.board, sq.row, sq.col);

      if (!R.findKing(state.board)) {
        placeKingAt(sq);
        return;
      }

      if (ui.mode === 'PROMOTION_PICK') {
        if (ui.promotionKind && inList(ui.promotionHints, sq)) finishPromotionTo(sq);
        else {
          sfx('error');
          setMessage('先选择升变兵种，再点击白方 1-4 行绿色空格。', 'warn');
        }
        return;
      }

      if (ui.mode === 'POTION_KIND') {
        cancelMode();
        return;
      }

      if (state.phase === PHASE.PLACEMENT) {
        handlePlacementClick(sq, cell);
        return;
      }
      if (state.phase === PHASE.PLAYER_TURN) {
        handlePlayerClick(sq, cell);
      }
    }

    function handlePlacementClick(sq, cell) {
      if (ui.mode === 'PLACE_PLANT') { tryPlacePlant(sq); return; }
      if (ui.mode === 'SHOVEL') { tryShovel(sq); return; }
      if (ui.mode === 'CART') { tryCart(sq); return; }

      if (state.preChoice === PRE.LAYOUT) { layoutClick(sq, cell); return; }

      if (cell && cell.owner === D.OWNER.PLANT) {
        if (cell.kind === KIND.KING) {
          setMessage('王不能行动，只能镇守底线。', 'info');
          return;
        }
        if (state.preChoice === null) {
          try {
            PROG.applyPreChoice(state, PRE.FIRST_STRIKE);
            PROG.startWave(state);
            sfx('turn');
            setMessage('先下手为强！本波由你先行动。', 'success');
            autoSaveIfPossible();
            selectPlant(cell);
          } catch (err) {
            sfx('error');
            setMessage(UI.reasonText(err), 'error');
          }
        }
        return;
      }
      if (!cell && state.preChoice === null) {
        setMessage('拖能量豆到兵种卡 = 升级能量、到棋盘 = 调整站位；或直接点击己方植物先手开波。', 'info');
      } else if (cell && cell.owner === D.OWNER.ZOMBIE && state.preChoice === null) {
        if (inList(ui.attackableZombies, sq)) {
          setMessage('双击这只僵尸 = 自动用攻击力最高的植物先手开火。', 'info');
        } else {
          setMessage('僵尸占据此格。先用能量豆做开局选择，或直接点击己方植物先手开波。', 'info');
        }
      }
    }

    function handlePlayerClick(sq, cell) {
      if (ui.mode === 'PLACE_PLANT') { tryPlacePlant(sq); return; }
      if (ui.mode === 'SHOVEL') { tryShovel(sq); return; }
      if (ui.mode === 'CART') { tryCart(sq); return; }

      var sel = ui.selected;
      if (cell && cell.owner === D.OWNER.PLANT) {
        if (cell.kind === KIND.KING) {
          if (sel) clearSelection();
          setMessage('王不能攻击或移动。', 'info');
          refreshAll();
          return;
        }
        if (sel && sel.row === sq.row && sel.col === sq.col) {
          clearSelection();
          refreshAll();
          return;
        }
        selectPlant(cell);
        return;
      }
      if (!sel) {
        if (cell && cell.owner === D.OWNER.ZOMBIE) {
          if (inList(ui.attackableZombies, sq)) setMessage('双击这只僵尸：自动用攻击力最高的植物开火。', 'info');
          else setMessage('没有植物能攻击到这只僵尸。', 'info');
          return;
        }
        if (cell) setMessage('先点击己方植物，再选择目标。', 'info');
        return;
      }

      if (inList(ui.attackTargets, sq)) {
        var attacker = B.getCell(state.board, sel.row, sel.col);
        if (!attacker) { clearSelection(); refreshAll(); return; }
        var level = state.species.level[attacker.kind];
        var maxT = D.TARGET_COUNTS[attacker.kind][level - 1];
        var sliding = attacker.kind === KIND.BISHOP || attacker.kind === KIND.ROOK || attacker.kind === KIND.QUEEN;
        if (sliding && maxT > 1) {
          fireAttack(attacker, R.targetsAlongRay(attacker, ui.attackTargets, sq, maxT));
          return;
        }
        var idx = ui.picked.findIndex(function (p) { return p.row === sq.row && p.col === sq.col; });
        if (idx >= 0) ui.picked.splice(idx, 1);
        else {
          ui.picked.push({ row: sq.row, col: sq.col });
          if (ui.picked.length >= maxT) {
            fireAttack(attacker, ui.picked.slice());
            return;
          }
        }
        sfx('click2');
        refreshPanel();
        return;
      }

      if (inList(ui.moveHints, sq)) {
        moveSelectedTo(sq);
        return;
      }

      if (cell) {
        setMessage('不是合法的攻击目标。', 'warn');
      } else {
        clearSelection();
        refreshAll();
      }
    }

    function selectPlant(piece) {
      var level = state.species.level[piece.kind];
      ui.selected = { row: piece.row, col: piece.col };
      ui.picked = [];
      ui.attackTargets = R.playerAttackTargets(piece, state.board, level);
      ui.moveHints = R.playerLegalMoves(piece, state.board, level);
      sfx('click2');
      var bits = ['【' + UI.kindLabel(piece.kind) + '】Lv' + level];
      if (ui.attackTargets.length) bits.push('红格攻击');
      if (ui.moveHints.length) bits.push('蓝点移动');
      setMessage(bits.join(' · ') + '（可拖到目标松开释放；右键或再点自身取消）', 'info');
      refreshAll();
    }

    function moveSelectedTo(to) {
      var from = ui.selected;
      try {
        var res = PROG.playerMoveAction(state, from, to);
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
        refreshAll();
        return;
      }
      sfx('step');
      pushFx({ type: 'ring', row: to.row, col: to.col, color: '#8fd14f' });
      clearSelection();
      if (res.needsPromotion) {
        beginPromotion({ row: to.row, col: to.col });
        sfx('promote');
        setMessage('兵抵达黑方底线！选择升变兵种并点击白方 1-4 行空位落子。', 'warn');
        refreshAll();
        return;
      }
      refreshAll();
      if (res.ended) { handleWaveCleared(); return; }
      runZombiePhase();
    }

    function beginPromotion(pos) {
      ui.mode = 'PROMOTION_PICK';
      ui.promotionPawn = { row: pos.row, col: pos.col };
      ui.promotionKind = null;
      ui.promotionHints = [];
      clearSelection();
    }

    function getPromotionPawnPiece() {
      if (!ui.promotionPawn) return null;
      var p = B.getCell(state.board, ui.promotionPawn.row, ui.promotionPawn.col);
      if (!p || p.kind !== KIND.PAWN || p.owner !== D.OWNER.PLANT) return null;
      return p;
    }

    function choosePromotionKind(kind) {
      var pawn = getPromotionPawnPiece();
      if (!pawn) { ui.mode = 'IDLE'; refreshAll(); return; }
      if (!PR.canPromote(state.board, pawn, kind)) {
        sfx('error');
        setMessage(UI.kindLabel(kind) + ' 已达数量上限，换一个兵种。', 'warn');
        return;
      }
      ui.promotionKind = kind;
      ui.promotionHints = emptyPlantCells();
      sfx('click');
      setMessage('升变为【' + UI.kindLabel(kind) + '】Lv' + state.species.level[kind] + '：点击白方 1-4 行绿色空格落子。', 'info');
      refreshAll();
    }

    function emptyPlantCells() {
      var out = [];
      for (var r = D.PLANT_ROW_MIN; r <= D.PLANT_ROW_MAX; r += 1) {
        for (var c = 1; c <= 8; c += 1) {
          if (!B.getCell(state.board, r, c)) out.push({ row: r, col: c });
        }
      }
      return out;
    }

    function finishPromotionTo(dest) {
      var pawn = getPromotionPawnPiece();
      if (!pawn) { ui.mode = 'IDLE'; refreshAll(); return; }
      var res;
      try {
        res = PROG.finishPromotion(state, pawn, ui.promotionKind, dest);
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
        refreshAll();
        return;
      }
      sfx('promote');
      pushFx({ type: 'ring', row: dest.row, col: dest.col, color: '#ffd94d' });
      pushFx({ type: 'float', row: dest.row, col: dest.col, text: '升变!', color: '#ffe27a' });
      ui.mode = 'IDLE';
      ui.promotionPawn = null;
      ui.promotionKind = null;
      ui.promotionHints = [];
      setMessage('升变完成：' + UI.kindLabel(res.piece.kind) + ' 落于 ' + B.toAlgebraic(dest.row, dest.col) + '。', 'success');
      refreshAll();
      if (res.ended) { handleWaveCleared(); return; }
      runZombiePhase();
    }

    function fireAttack(attacker, targets) {
      var level = state.species.level[attacker.kind];
      var maxT = D.TARGET_COUNTS[attacker.kind][level - 1];
      if (!targets.length || targets.length > maxT) {
        sfx('error');
        setMessage('目标数不对：最多可选 ' + maxT + ' 个。', 'error');
        return;
      }
      var atkPos = { row: attacker.row, col: attacker.col };
      var res;
      try {
        res = PROG.playerAttackAction(state, atkPos, targets);
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
        refreshAll();
        return;
      }
      sfx('shoot');
      var dmg = C.plantAttackAt(attacker.kind, level);
      (res.events || []).forEach(function (ev) {
        if (ev.type === 'impact') {
          pushFx({ type: 'beam', from: atkPos, to: ev.at, color: '#ffe558' });
          pushFx({ type: 'ring', row: ev.at.row, col: ev.at.col, color: '#ffb84d' });
          pushFx({ type: 'float', row: ev.at.row, col: ev.at.col, text: '-' + fmtHp(ev.damage), color: '#ffd166' });
        } else if (ev.type === 'knockback') {
          pushFx({ type: 'beam', from: atkPos, to: ev.from, color: '#ffe558' });
          pushFx({ type: 'ring', row: ev.from.row, col: ev.from.col, color: '#9c7bff' });
          pushFx({ type: 'float', row: ev.from.row, col: ev.from.col, text: '击退!', color: '#c9a7ff' });
        }
      });
      if (res.killed.length > 0) {
        pushFx({ type: 'shake' });
        setTimeout(function () { sfx('die'); }, 80);
      }
      var msg = '【' + UI.kindLabel(attacker.kind) + '】攻击 ' + targets.length + ' 个目标（-' + fmtHp(dmg) + '）';
      if (res.killed.length) msg += ' · 击杀 ' + res.killed.length;
      if (res.knocked.length) msg += ' · 击退 ' + res.knocked.length;
      setMessage(msg, res.killed.length ? 'warn' : 'success');
      clearSelection();
      refreshAll();
      if (res.ended) { handleWaveCleared(); return; }
      runZombiePhase();
    }

    function doSkipAction() {
      if (!state || state.phase !== PHASE.PLAYER_TURN || ui.locked) return;
      var res;
      try {
        res = PROG.playerSkipAction(state);
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
        return;
      }
      clearSelection();
      sfx('click2');
      setMessage('你选择跳过本回合行动。', 'info');
      refreshAll();
      if (res.ended) { handleWaveCleared(); return; }
      runZombiePhase();
    }

    // —— 僵尸回合回放 ——
    function runZombiePhase() {
      if (!state || state.phase !== PHASE.ZOMBIE_TURN) { refreshAll(); return; }
      var token = actionToken;
      var snapshot = B.snapshotBoard(state.board);
      var out;
      try {
        out = PROG.runZombieTurnStep(state, Math.random);
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
        refreshAll();
        return;
      }
      ui.locked = true;
      ui.hover = null;
      ui.cartCol = 0;
      clearSelection();
      sfx('turn');
      refreshAll();
      replay.run(snapshot, out.events).then(function () {
        if (token !== actionToken) return;
        ui.locked = false;
        if (state.result === 'LOST' || state.phase === PHASE.LOST) {
          ui.locked = true;
          meta.bestDay = Math.max(meta.bestDay, state.level);
          saveMetaSafe();
          sfx('lose');
          setMessage('王被击倒……第 ' + state.level + ' 天失守。', 'error');
          refreshAll();
          showResult();
          return;
        }
        if (state.phase === PHASE.WON) {
          refreshAll();
          handleWaveCleared();
          return;
        }
        setMessage('僵尸行动结束，回到你的回合。', 'info');
        refreshAll();
        // 不在波中每个回合覆盖存档：若残局已必败，重载后会困死在同一个回合。
        // 存档点保留在每波开始（三选一/开局）与章节返回时。
      });
    }

    // —— 过关推进 ——
    function handleWaveCleared() {
      if (!state || state.phase !== PHASE.WON || ui.transitioning) return;
      var token = actionToken;
      ui.transitioning = true;
      ui.locked = true;
      sfx('wave');
      setMessage('第 ' + state.level + ' 天 僵尸清空！', 'success');
      refreshAll();
      setTimeout(function () {
        if (token !== actionToken) return;
        ui.transitioning = false;
        ui.locked = false;
        var adv = PROG.advanceToNextLevel(state);
        if (adv.finished) {
          finishAdventure();
          return;
        }
        meta.bestDay = Math.max(meta.bestDay, state.level);
        saveMetaSafe();
        var msg = '第 ' + state.level + ' 天开始：新的僵尸已进场。';
        if (adv.income > 0) msg += '金币人产出 +' + adv.income + ' 金币。';
        setMessage(msg, 'info');
        sfx('turn');
        autoSaveIfPossible();
        refreshAll();
      }, 950);
    }

    function finishAdventure() {
      meta.chaptersCleared = meta.chaptersCleared || {};
      meta.chaptersCleared[state.chapter || 1] = true;
      meta.bestDay = Math.max(meta.bestDay, D.TOTAL_LEVELS);
      var score = PROG.computeScore(state);
      if (score > meta.bestScore) meta.bestScore = score;
      saveMetaSafe();
      saveToBoundSlot();
      sfx('win');
      setMessage('第 ' + (state.chapter || 1) + ' 章 · 20 天全部通关！', 'success');
      refreshAll();
      showResult();
    }

    // —— 结果结算 ——
    function kvRow(label, value) {
      var row = UI.el('div', 'kv-row');
      row.appendChild(UI.el('span', 'kv-label', label));
      row.appendChild(UI.el('span', 'kv-value', String(value)));
      return row;
    }

    function showResult() {
      if (!state) return;
      ui.locked = true;
      var isWin = state.result === 'WON';
      var chapterNo = state.chapter || 1;
      var wrap = UI.el('div', 'result-body');
      wrap.appendChild(UI.el('p', 'result-sub', isWin
        ? '你完成了第 ' + chapterNo + ' 章全部 20 天，下一章已解锁（内容制作中，敬请期待）。'
        : '你的王倒下了。调整阵型与升级路线，再来一次！'));

      var stats = UI.el('div', 'result-stats');
      stats.appendChild(kvRow('到达天数', '第 ' + state.level + ' 天 / ' + D.TOTAL_LEVELS));
      stats.appendChild(kvRow('击杀僵尸', state.stats.kills));
      stats.appendChild(kvRow('剩余金币', state.gold));
      var score = PROG.computeScore(state);
      if (isWin) {
        var e = D.ECONOMY;
        stats.appendChild(kvRow('清关分', D.TOTAL_LEVELS + ' × ' + e.SCORE_PER_LEVEL));
        stats.appendChild(kvRow('击杀分', state.stats.kills + ' × ' + e.SCORE_PER_KILL));
        stats.appendChild(kvRow('通关奖金', e.SCORE_WIN_BONUS));
      }
      stats.appendChild(kvRow('总得分', score));
      wrap.appendChild(stats);

      if (runSlot) {
        wrap.appendChild(UI.el('p', 'panel-sub', isWin
          ? '通关记录已写入 第 ' + runSlot.chapter + ' 章 · 槽位 ' + runSlot.slot + '。'
          : '本局最后一次自动存档保留在 第 ' + runSlot.chapter + ' 章 · 槽位 ' + runSlot.slot + '，可从章节界面重新打开或删除。'));
      }

      if (ui.debugUsed) wrap.appendChild(UI.el('p', 'result-debug', '（本次进度使用过 debug 调试）'));

      var row = UI.el('div', 'modal-actions');
      if (isWin) {
        var back1 = UI.el('button', 'btn primary', '返回章节');
        back1.type = 'button';
        back1.addEventListener('click', exitToChapters);
        row.appendChild(back1);
      } else {
        var again = UI.el('button', 'btn primary', '重开一局');
        again.type = 'button';
        again.addEventListener('click', resetRun);
        row.appendChild(again);
        var back2 = UI.el('button', 'btn', '返回章节');
        back2.type = 'button';
        back2.addEventListener('click', exitToChapters);
        row.appendChild(back2);
      }
      wrap.appendChild(row);
      UI.openModal(wrap, {
        title: isWin ? '冒险胜利！' : '第 ' + state.level + ' 天 失守',
        dismissible: false,
        wide: true
      });
    }

    // —— 商店操作 ——
    function countOnBoard(kind) {
      var n = 0;
      B.listPieces(state.board).forEach(function (p) { if (p.kind === kind) n += 1; });
      return n;
    }

    function computePlaceHints(kind) {
      var out = [];
      var rowMin = kind === KIND.PAWN ? D.PAWN_PLANT_ROW : D.PLANT_ROW_MIN;
      var rowMax = kind === KIND.PAWN ? D.PAWN_PLANT_ROW : D.PLANT_ROW_MAX;
      for (var r = rowMin; r <= rowMax; r += 1) {
        for (var c = 1; c <= 8; c += 1) {
          if (!B.getCell(state.board, r, c)) out.push({ row: r, col: c });
        }
      }
      return out;
    }

    function armShovelMode() {
      if (!shopOpen()) return;
      ui.mode = 'SHOVEL';
      ui.pendingKind = null;
      ui.placeHints = [];
      clearSelection();
      sfx('click');
      setMessage('铲子：点击目标植物，或把铲子拖到植物上铲除（半价返还，王不可铲除）。', 'info');
      refreshAll();
    }

    // 调整布局：点植物 → 点白方 1-4 行空位，免费且不限次数；兵仍限第 2 行
    function layoutCellValid(piece, sq) {
      if (B.getCell(state.board, sq.row, sq.col)) return 'occupied';
      if (sq.row < D.PLANT_ROW_MIN || sq.row > D.PLANT_ROW_MAX) return 'row';
      if (piece.kind === KIND.PAWN && sq.row !== D.PAWN_PLANT_ROW) return 'pawnrow';
      return null;
    }

    function layoutMove(from, to) {
      var piece = B.getCell(state.board, from.row, from.col);
      if (!piece || piece.owner !== D.OWNER.PLANT) {
        ui.layoutPick = null;
        refreshAll();
        return;
      }
      var invalid = layoutCellValid(piece, to);
      if (invalid) {
        sfx('error');
        if (invalid === 'occupied') setMessage('目标格已被占用，无法移动到该位置。', 'warn');
        else if (invalid === 'row') setMessage('布局调整只能移动到白方 1-4 行。', 'warn');
        else setMessage('兵只能留在第 2 行。', 'warn');
        refreshAll();
        return;
      }
      B.setCell(state.board, from.row, from.col, null);
      piece.row = to.row;
      piece.col = to.col;
      B.setCell(state.board, to.row, to.col, piece);
      ui.layoutPick = null;
      sfx('step');
      pushFx({ type: 'ring', row: to.row, col: to.col, color: '#8fd14f' });
      setMessage('已将【' + UI.kindLabel(piece.kind) + '】移动到 ' + B.toAlgebraic(to.row, to.col) + '。', 'success');
      refreshAll();
    }

    function layoutClick(sq, cell) {
      if (!ui.layoutPick) {
        if (cell && cell.owner === D.OWNER.PLANT) {
          ui.layoutPick = { row: sq.row, col: sq.col };
          sfx('click');
          setMessage('已选中【' + UI.kindLabel(cell.kind) + '】@ ' + B.toAlgebraic(sq.row, sq.col) + '，点击白方 1-4 行空位或直接拖动到新位置。', 'info');
          refreshAll();
          return;
        }
        setMessage('调整站位：点击或拖动一个己方植物。', 'info');
        return;
      }
      var from = ui.layoutPick;
      var piece = B.getCell(state.board, from.row, from.col);
      if (!piece || piece.owner !== D.OWNER.PLANT) {
        ui.layoutPick = null;
        refreshAll();
        return;
      }
      if (cell && cell.owner === D.OWNER.PLANT) {
        if (sq.row === from.row && sq.col === from.col) {
          ui.layoutPick = null;
          setMessage('已取消选择。', 'info');
          refreshAll();
          return;
        }
        ui.layoutPick = { row: sq.row, col: sq.col };
        sfx('click');
        setMessage('已改选【' + UI.kindLabel(cell.kind) + '】@ ' + B.toAlgebraic(sq.row, sq.col) + '。', 'info');
        refreshAll();
        return;
      }
      layoutMove(from, sq);
    }

    function dropPlantAt(kind, sq) {
      if (!sq || !kind) return false;
      if (!shopOpen()) {
        setMessage('当前不是你的操作阶段。', 'warn');
        return false;
      }
      try {
        SH.buyAndPlacePlant(state, kind, sq.row, sq.col);
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
        refreshAll();
        return false;
      }
      sfx('plant');
      pushFx({ type: 'ring', row: sq.row, col: sq.col, color: '#8fd14f' });
      setMessage('种植成功：【' + UI.kindLabel(kind) + '】@ ' + B.toAlgebraic(sq.row, sq.col) + '，-' + D.PLANTS[kind].cost + ' 金币。', 'success');
      ui.mode = 'IDLE';
      ui.pendingKind = null;
      ui.placeHints = [];
      ui.energyConfirmKind = null;
      clearSelection();
      refreshAll();
      return true;
    }

    function tryPlacePlant(sq) {
      var cell = B.getCell(state.board, sq.row, sq.col);
      if (cell && cell.owner === D.OWNER.PLANT && cell.kind === KIND.KING && ui.pendingKind) {
        putDownHeldPlant();
        return;
      }
      dropPlantAt(ui.pendingKind, sq);
    }

    // 手上捏着非王兵种时点到王：自动把兵种放下（取消种植）
    function putDownHeldPlant() {
      if (!ui || !ui.pendingKind) return false;
      var held = ui.pendingKind;
      cancelModeSilent();
      clearSelection();
      sfx('click');
      setMessage('已放下【' + UI.kindLabel(held) + '】：取消种植。', 'info');
      refreshAll();
      return true;
    }

    function startPlantDrag(kind, e) {
      ui.dragKind = { kind: kind };
      ui.mode = 'IDLE';
      ui.pendingKind = null;
      ui.placeHints = [];
      ui.energyConfirmKind = null;
      ui.cartX8Armed = false;
      clearSelection();
      lastPointer.x = e.clientX;
      lastPointer.y = e.clientY;
      sfx('click');
      if (kind === KIND.KING) {
        setMessage('拖动【王】到白方 1-4 行空格放下。', 'info');
      } else {
        setMessage('拖动【' + UI.kindLabel(kind) + '】到棋盘绿格种下（' + D.PLANTS[kind].cost + ' 金）。', 'info');
      }
      refreshAll();
    }

    // —— 道具拖拽：药水 → 兵种卡；推车 → 指定列；推车×8 → 任意格触发 ——
    function startItemDrag(id, e) {
      if (!state || !ui || !shopOpen()) { itemProbe = null; return; }
      ui.dragItem = { id: id };
      ui.dragKind = null;
      ui.cartX8Armed = false;
      lastPointer.x = e.clientX;
      lastPointer.y = e.clientY;
      sfx('click');
      if (id === 'SUPER_POTION') setMessage('药水：拖到兵种卡上，使其瞬间满级。', 'info');
      else if (id === 'CART') setMessage('推车：拖到棋盘某一列，清除该列僵尸。', 'info');
      else setMessage('推车×8：拖到棋盘任意处，清空全屏僵尸！', 'info');
      refreshAll();
    }

    function dropItemAt(id, x, y) {
      if (id === 'SUPER_POTION') {
        var el = document.elementFromPoint(x, y);
        var tileEl = el && el.closest ? el.closest('.species-tile[data-kind]') : null;
        if (!tileEl) { setMessage('已取消药水。', 'info'); refreshAll(); return; }
        var kind = tileEl.dataset.kind;
        if (kind === KIND.KING) {
          sfx('error');
          setMessage('王不能使用药水。', 'warn');
          refreshAll();
          return;
        }
        applyPotionTo(kind);
        return;
      }
      var sq = cellAtClientPoint(x, y);
      if (!sq) { setMessage('已取消。', 'info'); refreshAll(); return; }
      if (id === 'CART') { buyCartColumn(sq.col); return; }
      if (id === 'CART_X8') { buyItemClick('CART_X8'); return; }
      refreshAll();
    }

    function tryShovel(sq) {
      var piece = B.getCell(state.board, sq.row, sq.col);
      try {
        var refund = SH.sellPlant(state, sq.row, sq.col);
        sfx('buy');
        setMessage('已铲除【' + UI.kindLabel(piece.kind) + '】@ ' + B.toAlgebraic(sq.row, sq.col) + '，返还 ' + refund + ' 金币。', 'success');
        ui.mode = 'IDLE';
        ui.dragShovel = false;
        clearSelection();
        refreshAll();
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'warn');
      }
    }

    function buyCartColumn(col) {
      cancelModeSilent();
      try {
        var res = SH.buyItem(state, 'CART', { col: col });
        clearSelection();
        afterItemPurchase(res);
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
        refreshAll();
      }
    }

    function tryCart(sq) {
      buyCartColumn(sq.col);
    }

    function onCartX8Tap() {
      if (!shopOpen()) return;
      if (ui.cartX8Armed) { buyItemClick('CART_X8'); return; }
      ui.cartX8Armed = true;
      sfx('click');
      setMessage('推车×8：清空全屏僵尸直接过关。再点一次确认，或直接把推车×8拖到棋盘上触发。', 'warn');
      refreshAll();
      setTimeout(function () {
        if (!ui || !ui.cartX8Armed) return;
        ui.cartX8Armed = false;
        refreshAll();
      }, 3000);
    }

    function buyItemClick(itemId) {
      if (!shopOpen()) return;
      if (itemId === 'SUPER_POTION') {
        ui.cartX8Armed = false;
        ui.mode = 'POTION_KIND';
        ui.pendingKind = null;
        ui.placeHints = [];
        ui.cartCol = 0;
        clearSelection();
        sfx('click');
        setMessage('超能药水（' + D.ITEMS.SUPER_POTION.cost + ' 金币）：点一个兵种卡使其瞬间满级，也可以把药水直接拖到兵种卡上。', 'info');
        refreshAll();
        return;
      }
      if (itemId === 'CART') {
        ui.cartX8Armed = false;
        ui.mode = 'CART';
        ui.pendingKind = null;
        ui.placeHints = [];
        clearSelection();
        sfx('click');
        setMessage('小推车（' + D.ITEMS.CART.cost + ' 金币）：点击要清除的列，或把推车拖到棋盘该列上。', 'info');
        refreshAll();
        return;
      }
      cancelModeSilent();
      try {
        var res = SH.buyItem(state, itemId);
        clearSelection();
        afterItemPurchase(res);
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
        refreshAll();
      }
    }

    function afterItemPurchase(res) {
      sfx('buy');
      var msg = '购买成功：' + D.ITEMS[res.itemId].name + (res.price > 0 ? '（-' + res.price + ' 金币）' : '（免费）');
      if (res.clearedZombies > 0) {
        msg += '，清除 ' + res.clearedZombies + ' 只僵尸';
        pushFx({ type: 'shake' });
      }
      setMessage(msg, 'success');
      if (res.clearedZombies > 0) {
        var ended = PROG.checkEndOfLevel(state);
        refreshAll();
        if (ended && state.phase === PHASE.WON) { handleWaveCleared(); return; }
        return;
      }
      refreshAll();
    }

    // —— 模式取消 ——
    function cancelModeSilent() {
      ui.mode = 'IDLE';
      ui.pendingKind = null;
      ui.placeHints = [];
      ui.cartCol = 0;
      ui.layoutPick = null;
      ui.dragShovel = false;
      ui.dragKind = null;
      ui.dragPlant = null;
      ui.dragAttack = null;
      ui.dragBean = false;
      ui.dragItem = null;
      ui.cartX8Armed = false;
      ui.energyConfirmKind = null;
    }

    function cancelMode() {
      if (!ui) return;
      if (ui.mode === 'PROMOTION_PICK') {
        setMessage('升变必须完成：请选择兵种并落子。', 'warn');
        return;
      }
      cancelModeSilent();
      if (ui.selected || ui.picked.length) clearSelection();
      setMessage('已取消操作。', 'info');
      refreshAll();
    }

    // —— 退出 / 帮助 / 存档弹窗 ——
    function exitToChapters() {
      UI.closeModal();
      maybeSaveOnExit();
      hide();
      onExit('chapters');
    }

    function confirmExit() {
      if (!state) { exitToChapters(); return; }
      UI.confirmModal({
        title: '返回章节',
        text: '返回章节选择？布阵阶段的进度会自动保存到当前存档槽，之后可在章节界面继续。',
        okText: '返回章节',
        cancelText: '继续游戏',
        onOk: exitToChapters
      });
    }

    // —— 教学（分页，常驻入口，不主动弹出） ——
    var HELP_PAGES = [
      {
        glyph: '♞',
        title: '攻击僵尸',
        lines: [
          '你的回合：点带金环的植物，再点红格里的僵尸开火；也可以直接把植物拖到红格（攻击）或蓝点（移动）上松开。象/车/后可一次选多个目标。',
          '能被打到的僵尸脚下有橙色圈印；双击僵尸 = 自动用攻击力最高的植物攻击它（先手开波前同样可用）。',
          '每回合只有 1 株植物能行动；不想动就点「跳过行动」。'
        ]
      },
      {
        glyph: '⛏',
        title: '购买植物与道具',
        lines: [
          '点兵种卡选兵种，再点棋盘绿格种下；也可以直接把兵种卡拖到棋盘格子上。',
          '兵只能种在第 2 行；马/象/车/后限白方 1-4 行；每种植物有场上数量上限。',
          '道具可点击或拖拽：药水拖到兵种卡秒满级；推车拖到棋盘清一列；推车×8 点击需再点一次确认、拖到棋盘直接清屏；铲子拖到植物上半价返还。'
        ]
      },
      {
        glyph: '☀',
        title: '升级植物',
        lines: [
          '点兵种卡出现「＋能量」确认，再点一次买 1 能量（可连续点）；能量集满自动升级，攻/血提升。',
          '开局能量豆：拖到兵种卡 = 该兵种 +1 能量；拖到棋盘 = 调整站位（拖动植物换位）。',
          '不用能量豆、直接点植物（或双击可攻击的僵尸、把植物拖到僵尸上松开）= 先下手为强，本波由你先行动。'
        ]
      },
      {
        glyph: '♔',
        title: '守住你的王',
        lines: [
          '王不能攻击、移动或被铲除；王被击倒即失守。',
          '清空场上所有僵尸即进入下一天，共 20 天。',
          '兵走到第 8 行可升变为马/象/车/后，落回白方 1-4 行；进度会自动存档。'
        ]
      }
    ];

    function openHelpPage(idx) {
      idx = Math.max(0, Math.min(HELP_PAGES.length - 1, idx || 0));
      var page = HELP_PAGES[idx];
      var wrap = UI.el('div', 'help-tutorial');
      var dots = UI.el('div', 'tutorial-dots');
      HELP_PAGES.forEach(function (_p, i) {
        dots.appendChild(UI.el('span', 'tutorial-dot' + (i === idx ? ' on' : '')));
      });
      wrap.appendChild(dots);
      wrap.appendChild(UI.el('div', 'tutorial-glyph', page.glyph));
      wrap.appendChild(UI.el('h4', 'tutorial-title', page.title));
      page.lines.forEach(function (line) {
        wrap.appendChild(UI.el('p', 'tutorial-line', line));
      });
      var row = UI.el('div', 'modal-actions');
      if (idx > 0) {
        var prev = UI.el('button', 'btn', '上一页');
        prev.type = 'button';
        prev.addEventListener('click', function () { openHelpPage(idx - 1); });
        row.appendChild(prev);
      }
      if (idx < HELP_PAGES.length - 1) {
        var next = UI.el('button', 'btn primary', '下一页（' + (idx + 2) + '/' + HELP_PAGES.length + '）');
        next.type = 'button';
        next.addEventListener('click', function () { openHelpPage(idx + 1); });
        row.appendChild(next);
      } else {
        var done = UI.el('button', 'btn primary', '开始冒险');
        done.type = 'button';
        done.addEventListener('click', UI.closeModal);
        row.appendChild(done);
      }
      wrap.appendChild(row);
      UI.openModal(wrap, { title: '玩法教程（' + (idx + 1) + '/' + HELP_PAGES.length + '）', wide: false });
    }

    function openHelpModal() {
      openHelpPage(0);
    }

    // —— 顶部按钮 ——
    function updateSoundBtn() {
      if (!btnSound) return;
      var muted = audio ? audio.isMuted() : meta.muted;
      btnSound.textContent = muted ? '音效：关' : '音效：开';
      btnSound.classList.toggle('muted', muted);
    }

    btnSound.addEventListener('click', function () {
      if (audio) audio.unlock();
      var next = !(audio ? audio.isMuted() : meta.muted);
      if (audio) audio.setMuted(next);
      meta.muted = next;
      saveMetaSafe();
      updateSoundBtn();
      sfx('click');
    });

    btnHelp.addEventListener('click', openHelpModal);
    btnMenu.addEventListener('click', confirmExit);

    global.addEventListener('resize', function () {
      if (rafId) renderer.resize();
    });
    if (global.ResizeObserver) {
      var ro = new global.ResizeObserver(function () { if (rafId) renderer.resize(); });
      ro.observe(canvas);
      var boardWrapEl = document.getElementById('board-wrap');
      if (boardWrapEl) ro.observe(boardWrapEl);
    }

    // debug 键入
    var keyBuf = '';
    global.addEventListener('keydown', function (e) {
      var tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        if (UI.isModalOpen()) {
          var ov = document.getElementById('overlay');
          if (ov && ov.dataset.dismissible === '1') UI.closeModal();
        } else if (state && !replay.isActive() && ui.mode !== 'PROMOTION_PICK') {
          cancelMode();
        }
        return;
      }
      if (!state) return;
      if (e.key && e.key.length === 1) {
        keyBuf = (keyBuf + e.key.toLowerCase()).slice(-5);
        if (keyBuf === 'debug') {
          ui.debugOn = !ui.debugOn;
          if (ui.debugOn) ui.debugUsed = true;
          sfx('click2');
          setMessage(ui.debugOn ? '调试模式已开启。' : '调试模式已关闭。', 'warn');
          refreshAll();
        }
      }
    });

    // —— 拖拽：铲子 / 兵种卡 / 能量豆 ——
    document.addEventListener('pointerdown', function (e) {
      if (!e.target || !e.target.closest) return;
      if (!state || !ui) return;
      var shovelEl = e.target.closest('.item-tile.shovel');
      if (shovelEl) {
        if (shopOpen()) shovelProbe = { x: e.clientX, y: e.clientY };
        return;
      }
      var itemEl = e.target.closest('.item-tile[data-item]');
      if (itemEl) {
        if (shopOpen() && !itemEl.disabled) itemProbe = { id: itemEl.dataset.item, x: e.clientX, y: e.clientY };
        return;
      }
      var tileEl = e.target.closest('.species-tile[data-kind]');
      if (tileEl) {
        tilePress = { kind: tileEl.dataset.kind, x: e.clientX, y: e.clientY };
        return;
      }
      if (e.target.closest('.bean')) {
        beanPress = { x: e.clientX, y: e.clientY };
      }
    });

    document.addEventListener('pointermove', function (e) {
      if (!ui) return;
      if (shovelProbe && !ui.dragShovel) {
        if (Math.abs(e.clientX - shovelProbe.x) + Math.abs(e.clientY - shovelProbe.y) >= 10) {
          ui.dragShovel = true;
          clearSelection();
          updateCursorGhost();
        }
      }
      if (tilePress && !ui.dragKind && state) {
        var dx = e.clientX - tilePress.x;
        var dy = e.clientY - tilePress.y;
        if (dx * dx + dy * dy > 144) {
          var kind = tilePress.kind;
          var kingDraggable = kind === KIND.KING && !R.findKing(state.board) &&
            (state.phase === PHASE.PLACEMENT || state.phase === PHASE.PLAYER_TURN) &&
            !ui.locked && !ui.transitioning && !UI.isModalOpen() && !replay.isActive();
          if (kind !== KIND.KING && shopOpen() && ui.mode !== 'POTION_KIND' &&
              (ui.mode === 'IDLE' || ui.mode === 'PLACE_PLANT')) {
            if (countOnBoard(kind) >= D.PLANTS[kind].maxCount) {
              sfx('error');
              setMessage(UI.kindLabel(kind) + ' 已达场上数量上限。', 'warn');
              tilePress = null;
              return;
            }
            startPlantDrag(kind, e);
          } else if (kingDraggable) {
            startPlantDrag(kind, e);
          } else {
            tilePress = null;
          }
        }
      }
      if (itemProbe && !ui.dragItem && state) {
        var idx = e.clientX - itemProbe.x;
        var idy = e.clientY - itemProbe.y;
        if (idx * idx + idy * idy > 100) startItemDrag(itemProbe.id, e);
      }
      if (ui.dragItem && ui.dragItem.id === 'CART') {
        var sqCart = cellAtClientPoint(e.clientX, e.clientY);
        ui.cartCol = sqCart ? sqCart.col : 0;
      }
      if (beanPress && !ui.dragBean && state) {
        var bdx = e.clientX - beanPress.x;
        var bdy = e.clientY - beanPress.y;
        if (bdx * bdx + bdy * bdy > 144) {
          if (state.phase === PHASE.PLACEMENT && state.preChoice === null) {
            ui.dragBean = true;
            lastPointer.x = e.clientX;
            lastPointer.y = e.clientY;
            sfx('click2');
            setMessage('能量豆：拖到兵种卡 = 升级能量，拖到棋盘 = 调整站位。', 'info');
            updateCursorGhost();
          } else {
            beanPress = null;
          }
        }
      }
    });

    document.addEventListener('pointerup', function (e) {
      var ip = itemProbe;
      itemProbe = null;
      if (ip && state && ui && ui.dragItem) {
        var dragged = ui.dragItem;
        ui.dragItem = null;
        ui.cartCol = 0;
        updateCursorGhost();
        if (!ui.locked && !ui.transitioning && !UI.isModalOpen() && !replay.isActive()) {
          dropItemAt(dragged.id, e.clientX, e.clientY);
        } else {
          refreshAll();
        }
      }

      if (shovelProbe) {
        shovelProbe = null;
        if (ui && ui.dragShovel) {
          ui.dragShovel = false;
          lastShovelDragAt = nowMs();
          updateCursorGhost();
          if (!state || ui.locked || ui.transitioning || UI.isModalOpen() || replay.isActive()) return;
          var sqShovel = cellAtClientPoint(e.clientX, e.clientY);
          if (sqShovel) tryShovel(sqShovel);
        }
      }

      var tp = tilePress;
      tilePress = null;
      if (tp && state && ui) {
        if (ui.dragKind) {
          var dk = ui.dragKind;
          ui.dragKind = null;
          updateCursorGhost();
          if (!ui.locked && !ui.transitioning && !UI.isModalOpen() && !replay.isActive()) {
            var sqDrop = cellAtClientPoint(e.clientX, e.clientY);
            if (dk.kind === KIND.KING) {
              if (R.findKing(state.board)) {
                setMessage('王已就位，不能移动。', 'warn');
                refreshAll();
              } else if (sqDrop) {
                placeKingAt(sqDrop);
              } else {
                setMessage('已取消拖动。', 'info');
                refreshAll();
              }
            } else if (sqDrop) {
              dropPlantAt(dk.kind, sqDrop);
            } else {
              setMessage('已取消拖动。', 'info');
              refreshAll();
            }
          }
        } else if (!ui.locked && !ui.transitioning && !UI.isModalOpen() && !replay.isActive()) {
          onSpeciesTap(tp.kind);
        }
      }

      var bp = beanPress;
      beanPress = null;
      if (bp && state && ui) {
        if (ui.dragBean) {
          ui.dragBean = false;
          updateCursorGhost();
          if (!ui.locked && !ui.transitioning && !UI.isModalOpen() && !replay.isActive()) {
            var el = document.elementFromPoint(e.clientX, e.clientY);
            var tileTarget = el && el.closest ? el.closest('.species-tile[data-kind]') : null;
            var sqBean = cellAtClientPoint(e.clientX, e.clientY);
            if (tileTarget) beanToSpecies(tileTarget.dataset.kind);
            else if (sqBean) beanToBoard();
            else setMessage('已取消能量豆。', 'info');
          }
        } else if (state.phase === PHASE.PLACEMENT && state.preChoice === null) {
          setMessage('能量豆只能拖动：拖到兵种卡 = 升级能量，拖到棋盘 = 调整站位。', 'info');
        }
      }
    });

    document.addEventListener('pointercancel', function () {
      shovelProbe = null;
      tilePress = null;
      beanPress = null;
      itemProbe = null;
      if (!ui) return;
      if (ui.dragShovel) {
        ui.dragShovel = false;
        updateCursorGhost();
      }
      if (ui.dragKind) {
        ui.dragKind = null;
        updateCursorGhost();
        refreshAll();
      }
      if (ui.dragBean) {
        ui.dragBean = false;
        updateCursorGhost();
        refreshAll();
      }
      if (ui.dragItem) {
        ui.dragItem = null;
        ui.cartCol = 0;
        updateCursorGhost();
        refreshAll();
      }
    });

    return {
      startNewRun: startNewRun,
      resume: resume,
      show: show,
      hide: hide,
      openHelp: openHelpModal,
      isRunning: function () { return !!state; },
      hasState: function () { return !!state; }
    };
  }

  global.PVZ = global.PVZ || {};
  global.PVZ.createBattle = createBattle;
}(typeof window !== 'undefined' ? window : globalThis));
