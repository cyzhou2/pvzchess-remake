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
        mode: 'IDLE', // IDLE | PLACE_PLANT | SHOVEL | CART | POTION_KIND | UPGRADE_KIND | PROMOTION_PICK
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

    var GHOST_GLYPH = { CART: '☄', SHOVEL: '⛏', POTION_KIND: '✚', UPGRADE_KIND: '✦' };

    function cursorGhostGlyph() {
      if (!state || !ui) return null;
      if (screen && !screen.classList.contains('active')) return null;
      if (UI.isModalOpen() || replay.isActive() || ui.locked || ui.transitioning) return null;
      if (!R.findKing(state.board)) return D.GLYPH[KIND.KING];
      if (ui.mode === 'PLACE_PLANT' && ui.pendingKind) return D.GLYPH[ui.pendingKind];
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
      setMessage('新存档：第 1 天，点击白方 1-4 行空格放置你的王。', 'info');
      UI.closeModal();
      saveToBoundSlot();
      refreshAll();
      showTutorialIfNeeded();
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
      refreshHud();
      refreshSpecies();
      refreshPanel();
      updateCursorGhost();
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
      hudEl.appendChild(chip('天数', state.level + ' / ' + D.TOTAL_LEVELS, 'day'));
      if (runSlot) hudEl.appendChild(chip('存档', '槽 ' + runSlot.slot + '/' + STORE.SLOTS_PER_CHAPTER, 'save'));
      hudEl.appendChild(chip('击杀', state.stats.kills, 'kills'));
      hudEl.appendChild(chip('剩余僵尸', PROG.countZombies(state.board), 'zombies'));
      if (ui.debugOn) hudEl.appendChild(chip('调试', 'ON', 'debug'));
    }

    function refreshSpecies() {
      if (!speciesBar) return;
      UI.clear(speciesBar);
      U.UPGRADABLE.forEach(function (kind) {
        var cfg = D.PLANTS[kind];
        var lv = state.species.level[kind];
        var max = cfg.maxLevel;
        var tile = UI.el('div', 'species-tile' + (ui.mode === 'POTION_KIND' || ui.mode === 'UPGRADE_KIND' ? ' choosable' : ''));
        tile.title = '攻击 ' + fmtHp(C.plantAttackAt(kind, lv)) + ' · 血量 ' + fmtHp(plantHpAt(kind, lv));

        var glyph = UI.el('span', 'species-glyph', D.GLYPH[kind]);
        var info = UI.el('div', 'species-info');
        var line1 = UI.el('div', 'species-line1');
        line1.appendChild(UI.el('span', 'species-name', D.KIND_LABEL[kind]));
        line1.appendChild(UI.el('span', 'species-lv', lv >= max ? 'MAX' : 'Lv' + lv));
        info.appendChild(line1);
        var statText = '攻 ' + fmtHp(C.plantAttackAt(kind, lv)) + ' / 血 ' + fmtHp(plantHpAt(kind, lv));
        info.appendChild(UI.el('div', 'species-stats', statText));

        if (lv < max) {
          var need = cfg.upgradeEnergy[lv - 1];
          var bar = UI.el('div', 'energy-bar');
          var fill = UI.el('i');
          fill.style.width = Math.max(0, Math.min(100, Math.round((state.species.energy[kind] / need) * 100))) + '%';
          bar.appendChild(fill);
          info.appendChild(bar);
          var btnBuy = UI.el('button', 'btn tiny energy-buy', '能量 ' + state.species.energy[kind] + '/' + need + ' · 买 ' + U.energyPrice(kind, lv));
          btnBuy.type = 'button';
          btnBuy.disabled = !shopOpen();
          btnBuy.addEventListener('click', function (e) {
            e.stopPropagation();
            buyEnergyClick(kind);
          });
          info.appendChild(btnBuy);
        } else {
          info.appendChild(UI.el('div', 'energy-max', '已满级' + (kind === KIND.PAWN || kind === KIND.KNIGHT || kind === KIND.BISHOP || kind === KIND.ROOK ? ' · 可移动' : '')));
        }

        tile.appendChild(glyph);
        tile.appendChild(info);
        tile.addEventListener('click', function () { onSpeciesTileClick(kind); });
        speciesBar.appendChild(tile);
      });
    }

    function onSpeciesTileClick(kind) {
      if (!state) return;
      if (ui.mode === 'POTION_KIND') {
        try {
          var res = SH.buyItem(state, 'SUPER_POTION', kind);
          ui.mode = 'IDLE';
          clearSelection();
          sfx('promote');
          setMessage(D.ITEMS.SUPER_POTION.name + '：' + UI.kindLabel(kind) + ' 已满级（-' + res.price + ' 金币）', 'success');
          refreshAll();
        } catch (err) {
          sfx('error');
          setMessage(UI.reasonText(err), 'error');
        }
        return;
      }
      if (ui.mode === 'UPGRADE_KIND') {
        try {
          PROG.applyPreChoice(state, PRE.UPGRADE, kind);
          PROG.startWave(state);
          ui.mode = 'IDLE';
          sfx('turn');
          setMessage('三选一：' + UI.kindLabel(kind) + ' +1 能量。本波僵尸先行动……', 'success');
          refreshAll();
          autoSaveIfPossible();
          runZombiePhase();
        } catch (err) {
          sfx('error');
          setMessage(UI.reasonText(err), 'error');
        }
        return;
      }
    }

    function buyEnergyClick(kind) {
      if (!shopOpen()) return;
      try {
        var price = U.buyEnergy(state.species, state, kind);
        clearSelection();
        sfx('buy');
        setMessage('获得 1 能量：' + UI.kindLabel(kind) + '（-' + price + ' 金币）', 'success');
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
      }
      refreshAll();
    }

    // —— 面板 ——
    function section(title) {
      var card = UI.el('div', 'panel-card');
      if (title) card.appendChild(UI.el('h3', null, title));
      return card;
    }

    function refreshPanel() {
      if (!panelEl) return;
      UI.clear(panelEl);
      if (!state) return;
      panelEl.appendChild(buildStatusCard());
      var king = R.findKing(state.board);

      if (!king) {
        panelEl.appendChild(buildPlaceKingCard());
      } else {
        if (state.phase === PHASE.PLACEMENT) {
          if (state.preChoice === null) panelEl.appendChild(buildPreChoiceCard());
          else if (state.preChoice === PRE.LAYOUT) panelEl.appendChild(buildLayoutCard());
        }
        if (ui.mode === 'PROMOTION_PICK') panelEl.appendChild(buildPromotionCard());
        else if (state.phase === PHASE.PLAYER_TURN) panelEl.appendChild(buildTurnCard());
        else if (state.phase === PHASE.ZOMBIE_TURN) panelEl.appendChild(buildZombieWaitCard());
        if ((state.phase === PHASE.PLACEMENT || state.phase === PHASE.PLAYER_TURN) && ui.mode !== 'PROMOTION_PICK') {
          panelEl.appendChild(buildShopCard());
        }
      }
      panelEl.appendChild(buildSystemCard());
      if (ui.debugOn) panelEl.appendChild(buildDebugCard());
    }

    var PHASE_TEXT = {};
    PHASE_TEXT[PHASE.PLACEMENT] = '战前布局';
    PHASE_TEXT[PHASE.PLAYER_TURN] = '你的回合';
    PHASE_TEXT[PHASE.ZOMBIE_TURN] = '僵尸行动中';
    PHASE_TEXT[PHASE.LOST] = '失守';
    PHASE_TEXT[PHASE.WON] = '已通关';

    var MODE_HINT = {
      PLACE_PLANT: '种植模式',
      SHOVEL: '铲子模式',
      CART: '推车模式',
      POTION_KIND: '超能药水',
      UPGRADE_KIND: '升级植物'
    };

    function buildStatusCard() {
      var card = section();
      var head = UI.el('div', 'status-head');
      head.appendChild(UI.el('h3', null, '第 ' + state.level + ' 天'));
      head.appendChild(UI.el('span', 'phase-tag ' + String(state.phase).toLowerCase(), PHASE_TEXT[state.phase] || state.phase));
      card.appendChild(head);
      card.appendChild(UI.el('p', 'panel-sub', '先手：' +
        (state.preChoice === null ? '待三选一' : (state.preChoice === PRE.UPGRADE ? '升级植物' : state.preChoice === PRE.LAYOUT ? '调整布局' : '先下手为强')) +
        ' · 击杀 ' + state.stats.kills));

      if (MODE_HINT[ui.mode]) {
        var row = UI.el('div', 'mode-hint');
        var text = MODE_HINT[ui.mode];
        if (ui.mode === 'PLACE_PLANT' && ui.pendingKind) text += '：' + UI.kindLabel(ui.pendingKind) + '（点击绿格，一次一株）';
        else if (ui.mode === 'SHOVEL') text += '：点击或拖到植物上铲除（半价返还）';
        else if (ui.mode === 'CART') text += '：点击一列清除僵尸';
        else if (ui.mode === 'POTION_KIND') text += '：点击顶部兵种卡';
        else if (ui.mode === 'UPGRADE_KIND') text += '：点击顶部兵种卡';
        row.appendChild(UI.el('span', null, text));
        var cancel = UI.el('button', 'btn tiny', '取消');
        cancel.type = 'button';
        cancel.addEventListener('click', cancelMode);
        row.appendChild(cancel);
        card.appendChild(row);
      }
      return card;
    }

    function buildPlaceKingCard() {
      var card = section('放置国王');
      card.appendChild(UI.el('p', null, '点击白方 1-4 行空格放下你的王。王不能攻击、移动或被铲除，王被击倒即失守。'));
      if (runSlot) {
        card.appendChild(UI.el('p', 'panel-sub', '本局绑定 第 ' + runSlot.chapter + ' 章 · 槽位 ' + runSlot.slot + '（自动存档）；要切换存档请返回章节。'));
      }
      return card;
    }

    function buildPreChoiceCard() {
      var card = section('三选一 · 开战准备');
      card.appendChild(UI.el('p', 'panel-sub', '选择一项立即开波；直接点击己方植物视为「先下手为强」。'));
      var choices = [
        ['升级植物', '选定兵种 +1 能量', function () {
          ui.mode = 'UPGRADE_KIND';
          sfx('click');
          setMessage('三选一：点击顶部兵种卡，为它 +1 能量。', 'info');
          refreshAll();
        }],
        ['调整布局', '免费搬动植物', function () {
          try {
            PROG.applyPreChoice(state, PRE.LAYOUT);
            sfx('click2');
            setMessage('调整布局：点击植物 → 点空格移动，完成后开始本波。', 'info');
            refreshAll();
          } catch (err) { setMessage(UI.reasonText(err), 'error'); }
        }],
        ['先下手为强', '本波由你先行动', function () {
          try {
            PROG.applyPreChoice(state, PRE.FIRST_STRIKE);
            PROG.startWave(state);
            sfx('turn');
            setMessage('先下手为强！本波由你先行动。', 'success');
            autoSaveIfPossible();
            refreshAll();
          } catch (err) { setMessage(UI.reasonText(err), 'error'); }
        }]
      ];
      choices.forEach(function (c) {
        var btn = UI.el('button', 'btn choice');
        btn.type = 'button';
        btn.appendChild(UI.el('span', 'choice-name', c[0]));
        btn.appendChild(UI.el('span', 'choice-desc', c[1]));
        btn.addEventListener('click', c[2]);
        card.appendChild(btn);
      });
      return card;
    }

    function buildLayoutCard() {
      var card = section('调整布局');
      card.appendChild(UI.el('p', null, '点击植物 → 点击白方空位移动（兵仍限第 2 行）。完成后开始本波。'));
      if (ui.layoutPick) {
        card.appendChild(UI.el('p', 'panel-sub', '已选中：' + B.toAlgebraic(ui.layoutPick.row, ui.layoutPick.col)));
      }
      var btn = UI.el('button', 'btn primary', '完成布局，开始第 ' + state.level + ' 天');
      btn.type = 'button';
      btn.addEventListener('click', function () {
        try {
          ui.layoutPick = null;
          PROG.startWave(state);
          sfx('turn');
          setMessage('布局完成，本波僵尸先行动……', 'info');
          autoSaveIfPossible();
          refreshAll();
          runZombiePhase();
        } catch (err) { setMessage(UI.reasonText(err), 'error'); }
      });
      card.appendChild(btn);
      return card;
    }

    function buildPromotionCard() {
      var card = section('兵升变 · 选择兵种');
      card.appendChild(UI.el('p', null, '兵抵达黑方底线！选择升变兵种（继承其兵种等级），再点击白方 1-4 行空位落子。'));
      PR.VALID_TARGETS.forEach(function (kind) {
        var cfg = D.PLANTS[kind];
        var lv = state.species.level[kind];
        var count = countOnBoard(kind);
        var full = count >= cfg.maxCount;
        var btn = UI.el('button', 'btn choice' + (ui.promotionKind === kind ? ' active' : ''));
        btn.type = 'button';
        btn.disabled = full;
        btn.appendChild(UI.el('span', 'choice-name', '升变为【' + UI.kindLabel(kind) + '】 Lv' + lv));
        btn.appendChild(UI.el('span', 'choice-desc', full ? '已达上限 ' + count + '/' + cfg.maxCount : '场上 ' + count + '/' + cfg.maxCount + ' · 攻 ' + fmtHp(C.plantAttackAt(kind, lv)) + ' / 血 ' + fmtHp(plantHpAt(kind, lv))));
        btn.addEventListener('click', function () { choosePromotionKind(kind); });
        card.appendChild(btn);
      });
      if (ui.promotionKind) {
        card.appendChild(UI.el('p', 'panel-sub', '落子目标：白方 1-4 行绿色空格（仅空格）'));
      }
      return card;
    }

    function buildTurnCard() {
      var card = section('你的回合');
      var sel = ui.selected;
      if (sel) {
        var piece = B.getCell(state.board, sel.row, sel.col);
        if (piece) {
          var lv = state.species.level[piece.kind];
          var info = UI.el('p', null, '已选【' + UI.kindLabel(piece.kind) + '】Lv' + lv + ' @ ' + B.toAlgebraic(sel.row, sel.col));
          card.appendChild(info);
          card.appendChild(UI.el('p', 'panel-sub', '红格可攻击' + (ui.moveHints.length ? ' · 蓝点可移动' : '') + '（再点自身取消）'));
          var maxT = D.TARGET_COUNTS[piece.kind][lv - 1];
          if (ui.attackTargets.length > 0) {
            var pickedText = ui.picked.map(function (p) { return B.toAlgebraic(p.row, p.col); }).join('、');
            if (pickedText) card.appendChild(UI.el('p', 'panel-sub', '已锁定目标：' + pickedText));
            var fire = UI.el('button', 'btn primary', '发射' + (maxT > 1 ? '（' + ui.picked.length + '/' + maxT + '）' : ''));
            fire.type = 'button';
            fire.disabled = ui.picked.length < 1;
            fire.addEventListener('click', function () {
              var p = B.getCell(state.board, sel.row, sel.col);
              if (p) fireAttack(p, ui.picked.slice());
            });
            card.appendChild(fire);
          }
        }
      } else if (ui.actionables.length === 0) {
        card.appendChild(UI.el('p', 'warn-text', '当前没有可行动的植物（升级或移动解锁后即可行动）。'));
      } else {
        card.appendChild(UI.el('p', null, '点击带金环的植物行动；每回合只能行动 1 次。'));
      }
      var skip = UI.el('button', 'btn small ghost', '跳过行动');
      skip.type = 'button';
      skip.addEventListener('click', doSkipAction);
      card.appendChild(skip);
      return card;
    }

    function buildZombieWaitCard() {
      var card = section('僵尸回合');
      card.appendChild(UI.el('p', null, '僵尸正在行动……点击棋盘可跳过回放。'));
      return card;
    }

    function buildShopCard() {
      var card = section('商店');
      var goldRow = UI.el('div', 'shop-gold', '金币 ' + state.gold);
      card.appendChild(goldRow);
      var grid = UI.el('div', 'shop-grid');
      SH.PLANT_KINDS.forEach(function (kind) {
        var cfg = D.PLANTS[kind];
        var count = countOnBoard(kind);
        var full = count >= cfg.maxCount;
        var btn = UI.el('button', 'shop-item plant' + (ui.pendingKind === kind && ui.mode === 'PLACE_PLANT' ? ' active' : ''));
        btn.type = 'button';
        btn.disabled = full;
        btn.appendChild(UI.el('span', 'item-glyph', D.GLYPH[kind]));
        var txt = UI.el('span', 'item-text');
        txt.appendChild(UI.el('span', 'item-name', UI.kindLabel(kind) + (full ? '（已满）' : '')));
        txt.appendChild(UI.el('span', 'item-sub', cfg.cost + ' 金 · ' + count + '/' + cfg.maxCount));
        btn.appendChild(txt);
        btn.addEventListener('click', function () { armPlantMode(kind); });
        grid.appendChild(btn);
      });
      card.appendChild(grid);

      var itemGrid = UI.el('div', 'shop-grid items');
      function addItem(itemId, label, sub, opts) {
        opts = opts || {};
        var btn = UI.el('button', 'shop-item item');
        btn.type = 'button';
        btn.disabled = !!opts.disabled;
        btn.appendChild(UI.el('span', 'item-glyph', opts.glyph || '✦'));
        var txt = UI.el('span', 'item-text');
        txt.appendChild(UI.el('span', 'item-name', label));
        txt.appendChild(UI.el('span', 'item-sub', sub));
        btn.appendChild(txt);
        btn.addEventListener('click', function () { buyItemClick(itemId); });
        itemGrid.appendChild(btn);
      }
      addItem('SUPER_POTION', '超能药水', D.ITEMS.SUPER_POTION.cost + ' 金 · 选兵种满级',
        { glyph: '✚', disabled: state.gold < D.ITEMS.SUPER_POTION.cost });
      var gainerOwned = SH.goldGainerCount(state) >= D.ECONOMY.GOLD_GAINER_TOTAL_MAX;
      addItem('GOLD_GAINER', '金币人', gainerOwned ? '已持有' : D.ITEMS.GOLD_GAINER.cost + ' 金 · 每波 +50',
        { glyph: '◉', disabled: gainerOwned || state.gold < D.ITEMS.GOLD_GAINER.cost });
      addItem('GOLD_GAINER_PLUS', '金币人 PLUS', gainerOwned ? '已持有' : D.ITEMS.GOLD_GAINER_PLUS.cost + ' 金 · 每波 +100',
        { glyph: '◉', disabled: gainerOwned || state.gold < D.ITEMS.GOLD_GAINER_PLUS.cost });
      addItem('CART', '小推车', D.ITEMS.CART.cost + ' 金 · 清一列',
        { glyph: '☄', disabled: state.gold < D.ITEMS.CART.cost });
      var x8Price = SH.cartX8Price(state);
      addItem('CART_X8', '小推车 ×8', x8Price === 0 ? '首次免费 · 清全场' : x8Price + ' 金 · 清全场',
        { glyph: '☄☄', disabled: state.gold < x8Price });

      var shovelBtn = UI.el('button', 'shop-item item shovel' + (ui.mode === 'SHOVEL' ? ' active' : ''));
      shovelBtn.type = 'button';
      shovelBtn.appendChild(UI.el('span', 'item-glyph', '⛏'));
      var shovelTxt = UI.el('span', 'item-text');
      shovelTxt.appendChild(UI.el('span', 'item-name', D.ITEMS.SHOVEL.name));
      shovelTxt.appendChild(UI.el('span', 'item-sub', '免费 · 点击或拖到植物上铲除（半价返还）'));
      shovelBtn.appendChild(shovelTxt);
      shovelBtn.addEventListener('click', function () {
        if (nowMs() - lastShovelDragAt < 350) return;
        if (ui.mode === 'SHOVEL') { cancelMode(); return; }
        armShovelMode();
      });
      itemGrid.appendChild(shovelBtn);
      card.appendChild(itemGrid);
      return card;
    }

    function buildSystemCard() {
      var card = section('系统');
      if (runSlot) {
        card.appendChild(UI.el('p', 'panel-sub', '自动存档：第 ' + runSlot.chapter + ' 章 · 槽位 ' + runSlot.slot + '（每波开始时写入）'));
      }
      var row = UI.el('div', 'btn-row');
      var helpBtn = UI.el('button', 'btn small ghost', '玩法说明');
      helpBtn.type = 'button';
      helpBtn.addEventListener('click', openHelpModal);
      row.appendChild(helpBtn);
      var exitBtn = UI.el('button', 'btn small ghost', '返回章节');
      exitBtn.type = 'button';
      exitBtn.addEventListener('click', confirmExit);
      row.appendChild(exitBtn);
      card.appendChild(row);
      return card;
    }

    function buildDebugCard() {
      var card = section('调试（debug）');
      var row = UI.el('div', 'btn-row');
      var goldBtn = UI.el('button', 'btn small', '+999999 金币');
      goldBtn.type = 'button';
      goldBtn.addEventListener('click', function () {
        state.gold += D.ECONOMY.DEBUG_GOLD_GRANT;
        ui.debugUsed = true;
        sfx('coin');
        setMessage('调试：金币 +' + D.ECONOMY.DEBUG_GOLD_GRANT, 'warn');
        refreshAll();
      });
      row.appendChild(goldBtn);
      var resetLv = UI.el('button', 'btn small ghost', '兵种等级重置');
      resetLv.type = 'button';
      resetLv.addEventListener('click', function () {
        var fresh = U.createSpeciesLevels();
        Object.keys(fresh.level).forEach(function (k) {
          state.species.level[k] = fresh.level[k];
          state.species.energy[k] = fresh.energy[k];
        });
        ui.debugUsed = true;
        clearSelection();
        setMessage('调试：全部兵种回到 1 级。', 'warn');
        refreshAll();
      });
      row.appendChild(resetLv);
      card.appendChild(row);
      var jumpRow = UI.el('div', 'debug-row');
      jumpRow.appendChild(UI.el('span', null, '跳关：'));
      var sel = UI.el('select', 'debug-select');
      for (var i = 1; i <= D.TOTAL_LEVELS; i += 1) {
        var opt = UI.el('option');
        opt.value = String(i);
        opt.textContent = '第 ' + i + ' 天';
        sel.appendChild(opt);
      }
      sel.value = String(state.level);
      jumpRow.appendChild(sel);
      var jumpBtn = UI.el('button', 'btn small', '跳转');
      jumpBtn.type = 'button';
      jumpBtn.addEventListener('click', function () {
        try {
          ui.debugUsed = true;
          clearSelection();
          cancelModeSilent();
          PROG.jumpToLevel(state, parseInt(sel.value, 10));
          sfx('turn');
          setMessage('调试：跳转到第 ' + state.level + ' 天。', 'warn');
          refreshAll();
        } catch (err) { setMessage(UI.reasonText(err), 'error'); }
      });
      jumpRow.appendChild(jumpBtn);
      card.appendChild(jumpRow);
      return card;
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
      if (audio) audio.unlock();
      if (replay.isActive()) { replay.skip(); return; }
      if (UI.isModalOpen()) return;
      if (ui.locked || ui.transitioning) return;
      var sq = cellFromEvent(e);
      if (!sq) return;
      handleCellClick(sq);
    });

    canvas.addEventListener('pointermove', function (e) {
      if (!state) return;
      var sq = cellFromEvent(e);
      ui.hover = sq;
      ui.pointer = sq ? { row: sq.row, col: sq.col } : null;
      if (ui.mode === 'CART') ui.cartCol = sq ? sq.col : 0;
      updateCursorGhost();
    });

    canvas.addEventListener('pointerleave', function () {
      if (!state) return;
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

    function handleCellClick(sq) {
      if (state.phase === PHASE.LOST || state.phase === PHASE.WON || state.result === 'WON' || state.result === 'LOST') return;
      var cell = B.getCell(state.board, sq.row, sq.col);

      if (!R.findKing(state.board)) {
        if (sq.row < 1 || sq.row > D.PLANT_ROW_MAX || cell) {
          sfx('error');
          setMessage('王必须放在白方 1-4 行空格。', 'warn');
          return;
        }
        ST.placeKing(state, sq.row, sq.col);
        sfx('plant');
        setMessage('王已就位：' + B.toAlgebraic(sq.row, sq.col) + '。选择三选一，或点击植物直接先手开波。', 'success');
        autoSaveIfPossible();
        refreshAll();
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

      if (ui.mode === 'POTION_KIND' || ui.mode === 'UPGRADE_KIND') {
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
        setMessage('先在右侧三选一；或直接点击己方植物先手开波。', 'info');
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
      setMessage(bits.join(' · ') + '（右键或再点自身取消）', 'info');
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

    function armPlantMode(kind) {
      if (!shopOpen()) return;
      if (countOnBoard(kind) >= D.PLANTS[kind].maxCount) {
        sfx('error');
        setMessage(UI.kindLabel(kind) + ' 已达场上数量上限。', 'warn');
        return;
      }
      if (ui.mode === 'PLACE_PLANT' && ui.pendingKind === kind) { cancelMode(); return; }
      ui.mode = 'PLACE_PLANT';
      ui.pendingKind = kind;
      ui.placeHints = computePlaceHints(kind);
      clearSelection();
      sfx('click');
      var hint = kind === KIND.PAWN ? '（兵只能种在第 2 行）' : '（白方 1-4 行）';
      setMessage('种植【' + UI.kindLabel(kind) + '】：点击绿色格子' + hint + '，' + D.PLANTS[kind].cost + ' 金币。', 'info');
      refreshAll();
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
    function layoutClick(sq, cell) {
      if (!ui.layoutPick) {
        if (cell && cell.owner === D.OWNER.PLANT) {
          ui.layoutPick = { row: sq.row, col: sq.col };
          sfx('click');
          setMessage('已选中【' + UI.kindLabel(cell.kind) + '】@ ' + B.toAlgebraic(sq.row, sq.col) + '，点击白方 1-4 行空位移动。', 'info');
          refreshAll();
          return;
        }
        setMessage('调整布局：先点击一个己方植物。', 'info');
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
      if (cell) {
        sfx('error');
        setMessage('目标格已被占用，无法移动到该位置。', 'warn');
        return;
      }
      if (sq.row > 4) {
        sfx('error');
        setMessage('布局调整只能移动到白方 1-4 行。', 'warn');
        return;
      }
      if (piece.kind === KIND.PAWN && sq.row !== 2) {
        sfx('error');
        setMessage('兵只能留在第 2 行。', 'warn');
        return;
      }
      B.setCell(state.board, from.row, from.col, null);
      piece.row = sq.row;
      piece.col = sq.col;
      B.setCell(state.board, sq.row, sq.col, piece);
      ui.layoutPick = null;
      sfx('step');
      setMessage('已将【' + UI.kindLabel(piece.kind) + '】移动到 ' + B.toAlgebraic(sq.row, sq.col) + '。', 'success');
      refreshAll();
    }

    function tryPlacePlant(sq) {
      var kind = ui.pendingKind;
      try {
        SH.buyAndPlacePlant(state, kind, sq.row, sq.col);
        sfx('plant');
        setMessage('种植成功：【' + UI.kindLabel(kind) + '】@ ' + B.toAlgebraic(sq.row, sq.col) + '，-' + D.PLANTS[kind].cost + ' 金币。需要更多请重新点击商店。', 'success');
        ui.mode = 'IDLE';
        ui.pendingKind = null;
        ui.placeHints = [];
        clearSelection();
        refreshAll();
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
        refreshAll();
      }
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

    function tryCart(sq) {
      try {
        var res = SH.buyItem(state, 'CART', { col: sq.col });
        ui.mode = 'IDLE';
        ui.cartCol = 0;
        clearSelection();
        afterItemPurchase(res);
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
      }
    }

    function buyItemClick(itemId) {
      if (!shopOpen()) return;
      if (itemId === 'SUPER_POTION') {
        ui.mode = 'POTION_KIND';
        clearSelection();
        sfx('click');
        setMessage('超能药水（' + D.ITEMS.SUPER_POTION.cost + ' 金币）：点击顶部兵种卡，使其瞬间满级。', 'info');
        refreshAll();
        return;
      }
      if (itemId === 'CART') {
        ui.mode = 'CART';
        clearSelection();
        sfx('click');
        setMessage('小推车（' + D.ITEMS.CART.cost + ' 金币）：点击要清除的列。', 'info');
        refreshAll();
        return;
      }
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

    function openHelpModal() {
      var wrap = UI.el('div', 'help-body');
      var items = [
        ['目标', '守住底线的白方王，清空场上所有僵尸即可过关；第一章共 20 天，第二至第五章待解锁开放。'],
        ['存档', '每章有 3 个存档槽。冒险会自动写入当前槽位；章节界面可新建、打开或删除存档。'],
        ['开局', '在 1-4 行空格放置王。王不能攻击、移动或被铲除，王被击倒即失守。'],
        ['三选一', '每波开始前选择：升级植物（选定兵种 +1 能量）/ 调整布局（免费搬动）/ 先下手为强（本波你先行动）。直接点击己方植物视为先手开波。'],
        ['回合', '每回合只能选择 1 株植物攻击或移动（满级解锁移动），之后全部僵尸按威望顺序行动。'],
        ['种植限制', '兵只能种在第 2 行；马 / 象 / 车 / 后限白方 1-4 行；每种植物有场上数量上限。'],
        ['购买与铲子', '点击植物一次只种一株。铲子免费：点击铲子再点植物，或把铲子拖到植物上，均可铲除并半价返还金币。'],
        ['二级尸兵', '首次受击免死并被击退一格（连锁推移），之后变成普通尸兵；被推离棋盘直接死亡。'],
        ['升变', '兵走到第 8 行后，选择马 / 象 / 车 / 后之一落回白方 1-4 行；若四者全满则兵不能走 7→8。'],
        ['僵尸顺序', '尸兵 → 二级尸兵 → 尸马 → 尸象 → 尸车 → 尸后 → 尸王；活着的更高威望僵尸会提高低威望僵尸的「上线」概率。'],
        ['尸王', '每回合推进 3 步，每步碾杀周围 3×3 的植物，无法被伤害。']
      ];
      items.forEach(function (it) {
        var sec = UI.el('div', 'help-sec');
        sec.appendChild(UI.el('h4', null, it[0]));
        sec.appendChild(UI.el('p', null, it[1]));
        wrap.appendChild(sec);
      });
      var row = UI.el('div', 'modal-actions');
      var ok = UI.el('button', 'btn primary', '知道了');
      ok.type = 'button';
      ok.addEventListener('click', UI.closeModal);
      row.appendChild(ok);
      wrap.appendChild(row);
      UI.openModal(wrap, { title: '玩法说明', wide: true });
    }

    // —— 教学 ——
    function showTutorialIfNeeded() {
      if (meta.tutorialDone) return;
      var wrap = UI.el('div', 'help-body');
      var items = [
        ['1. 放王', '点击白方 1-4 行空格放下你的王——王不能攻击、移动或被铲除，被击倒即失守。'],
        ['2. 三选一', '每波开始前：升级植物（选兵种 +1 能量）/ 调整布局 / 先下手为强。点植物直接行动也算先手。'],
        ['3. 商店', '用金币种植植物：一次点击只种一株。铲子免费，点击铲子再点植物或拖到植物上即可铲除并半价返还。'],
        ['4. 回合', '点击带金环的植物，红格攻击 / 蓝点移动；每回合只能行动一次，然后僵尸全部行动。'],
        ['5. 升变', '兵走到第 8 行可升变为马 / 象 / 车 / 后，落回白方 1-4 行，继承兵种等级。'],
        ['6. 过关', '清空全部僵尸进入下一天，共 20 天。守好你的王，冒险开始吧！'],
        ['7. 存档', '每章 3 个存档槽，冒险自动保存在当前槽位；返回章节后可打开、删除或新建存档。']
      ];
      items.forEach(function (it) {
        var sec = UI.el('div', 'help-sec');
        sec.appendChild(UI.el('h4', null, it[0]));
        sec.appendChild(UI.el('p', null, it[1]));
        wrap.appendChild(sec);
      });
      var row = UI.el('div', 'modal-actions');
      var ok = UI.el('button', 'btn primary', '开始冒险');
      ok.type = 'button';
      ok.addEventListener('click', function () {
        meta.tutorialDone = true;
        saveMetaSafe();
        UI.closeModal();
      });
      row.appendChild(ok);
      wrap.appendChild(row);
      UI.openModal(wrap, { title: '欢迎来到 ' + D.GAME_NAME, wide: true });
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

    // —— 铲子拖拽 ——
    document.addEventListener('pointerdown', function (e) {
      if (!e.target || !e.target.closest) return;
      if (!e.target.closest('.shop-item.shovel')) return;
      if (!state || !ui || !shopOpen()) return;
      shovelProbe = { x: e.clientX, y: e.clientY };
    });

    document.addEventListener('pointermove', function (e) {
      if (!shovelProbe || !ui || ui.dragShovel) return;
      if (Math.abs(e.clientX - shovelProbe.x) + Math.abs(e.clientY - shovelProbe.y) < 10) return;
      ui.dragShovel = true;
      clearSelection();
      updateCursorGhost();
    });

    document.addEventListener('pointerup', function (e) {
      if (!shovelProbe) return;
      shovelProbe = null;
      if (!ui || !ui.dragShovel) return;
      ui.dragShovel = false;
      lastShovelDragAt = nowMs();
      updateCursorGhost();
      if (!state || ui.locked || ui.transitioning || UI.isModalOpen() || replay.isActive()) return;
      var sq = cellAtClientPoint(e.clientX, e.clientY);
      if (sq) tryShovel(sq);
    });

    document.addEventListener('pointercancel', function () {
      shovelProbe = null;
      if (ui && ui.dragShovel) {
        ui.dragShovel = false;
        updateCursorGhost();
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
