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
  var BOSS = PVZ.boss;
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
    var runLevelStarts = {}; // 每关开头快照（随槽位存档落盘）
    var cursorGhostEl = document.getElementById('cursor-ghost');
    var lastPointer = { x: 0, y: 0 };
    var shovelProbe = null;
    var lastShovelDragAt = 0;
    var canvasPress = null;
    var tilePress = null;
    var beanPress = null;
    var itemProbe = null;
    var lastTapInfo = null;
    var lastBarrageTap = 0;
    var goldDisplay = null;
    // —— 训练场 5 关脚本教学 ——
    var TUT = {
      active: false,
      steps: null,
      index: 0,
      boxEl: null,
      textEl: null,
      btnEl: null,
      tipHandler: null,
      posRaf: 0,
      retrySnapshot: null, // 第 2 关攻击步骤开始时的局面快照：失败只重来这一步
      boxExtra: '',        // 浮窗附加进度（如「已点击 N 次」）
      energyClicks: 0,
      promoted: false,
      scenePlaced: false,
      tipPending: null,    // 动画 / 回放锁定期间点下的「继续」，解锁后自动推进
      dockMaxH: 0          // 停靠模式下本关已预留过的最大浮窗高度（避免步骤间棋盘反复缩放）
    };

    function chapterOf() { return state && state.chapter === 2 ? 2 : 1; }
    function plantHpAt(kind, level) { return D.plantLevelStats(chapterOf(), kind, level || 1).hp; }
    function specOf(kind) { return D.plantSpec(chapterOf(), kind); }
    function maxTargetsOf(kind, level) {
      var counts = D.targetCounts(chapterOf(), kind);
      return counts[Math.max(0, Math.min(counts.length - 1, (level || 1) - 1))] || 1;
    }
    function isImmediateAttack(kind, level) {
      if (chapterOf() !== 2) {
        return maxTargetsOf(kind, level) <= 1;
      }
      if (kind === KIND.BISHOP) return true;
      if (kind === KIND.ROOK && level >= 2) return true;
      if (kind === KIND.QUEEN && level >= 2) return true;
      return maxTargetsOf(kind, level) <= 1;
    }
    function canMoveAtMaxLevel(kind, level) {
      if (kind === KIND.KNIGHT) return level >= 2;
      if (kind === KIND.QUEEN) return level >= (chapterOf() === 2 ? 3 : 2);
      return level >= 4;
    }
    function applyChapterTheme() {
      if (!screen) return;
      screen.classList.toggle('ch2', !!state && state.chapter === 2);
    }

    function isTraining() { return !!state && state.chapter === 0; }
    function trainingLessonNow() { return isTraining() ? D.trainingLevel(state.level) : null; }
    function levelUnit() { return isTraining() ? '关' : '天'; }
    function chapterTitle() {
      if (isTraining()) return D.TRAINING.name + ' · ' + D.TRAINING.theme;
      var ch = D.CHAPTERS[(chapterOf() || 1) - 1];
      return ch ? ch.name + ' · ' + ch.theme : '剧情';
    }

    function sfx(name) { if (audio) audio.play(name); }

    // —— 提示与特效 ——
    function setMessage(text, kind) {
      if (!messageEl) return;
      messageEl.textContent = text || '';
      messageEl.className = 'battle-message' + (kind ? ' ' + kind : '');
      void messageEl.offsetWidth;
      // 提示条换行后高度会变，教学浮窗要让位（停靠模式下重新压缩棋盘）；同步重排，不等下一帧
      if (tutorialActive()) tutorialPositionBox();
    }

    function pushFx(item) {
      if (!fx) return;
      if (!item) return;
      var t = nowMs() + (item.delay || 0);
      if (item.type === 'shake') { fx.shakeT0 = t; return; }
      if (item.type === 'beam') fx.beams.push({ from: item.from, to: item.to, color: item.color, t0: t });
      else if (item.type === 'ring') fx.rings.push({ row: item.row, col: item.col, color: item.color, t0: t });
      else if (item.type === 'float') fx.floats.push({ row: item.row, col: item.col, text: item.text, color: item.color, t0: t });
      else if (item.type === 'projectile') {
        fx.projectiles.push({ from: item.from, to: item.to, color: item.color, dur: item.dur || 400, t0: t });
      }
      else if (item.type === 'move') {
        fx.motions.push({
          piece: item.piece,
          path: item.path,
          dur: Math.max(120, item.dur || 230),
          t0: t,
          hideId: item.hideId || null,
          hideLead: Math.max(0, item.hideLead || 0),
          fade: !!item.fade
        });
      }
    }

    function pruneFx() {
      var t = nowMs();
      fx.beams = fx.beams.filter(function (b) { return t - b.t0 < 320; });
      fx.rings = fx.rings.filter(function (r) { return t - r.t0 < 430; });
      fx.floats = fx.floats.filter(function (f) { return t - f.t0 < 900; });
      fx.motions = fx.motions.filter(function (m) { return t < m.t0 || t - m.t0 < m.dur + 150; });
      fx.projectiles = fx.projectiles.filter(function (pr) { return t - pr.t0 < pr.dur + 120; });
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
        gainerArmed: null,
        itemArmed: null,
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
      fx = { beams: [], rings: [], floats: [], motions: [], projectiles: [], shakeT0: 0 };
    }

    // —— 训练场 5 关：脚本化教学 ——
    function tutorialActive() {
      return !!(TUT.active && state && state.chapter === 0);
    }

    function tutorialStep() {
      return tutorialActive() && TUT.steps ? TUT.steps[TUT.index] : null;
    }

    // 当前步骤允许使用的道具（拖拽 / 点击 / 道具栏启用共用）
    function tutorialAllowedItems() {
      if (!tutorialActive()) return [];
      var step = tutorialStep();
      if (!step) return [];
      if (step.items) return step.items;
      if (state.level === 2) {
        if (step.mode === 'shovel') return ['SHOVEL'];
        if (step.mode === 'potion') return ['SUPER_POTION'];
      }
      return [];
    }

    function tutorialAllowsItem(id) {
      return tutorialAllowedItems().indexOf(id) >= 0;
    }

    function tutorialToolId() {
      var list = tutorialAllowedItems();
      return list.length ? list[0] : null;
    }

    function tutorialShopAllowed() {
      if (!tutorialActive()) return true;
      var step = tutorialStep();
      if (!step) return false;
      return !!step.shop || tutorialAllowedItems().length > 0;
    }

    function tutorialHasZombie(row, col) {
      var p = B.getCell(state.board, row, col);
      return !!p && p.owner === D.OWNER.ZOMBIE;
    }

    function tutorialKindAt(kind, row, col) {
      var p = B.getCell(state.board, row, col);
      return !!p && p.owner === D.OWNER.PLANT && p.kind === kind;
    }

    function tutorialIsTarget(sq, step) {
      if (!step || !sq) return false;
      if (step.cells) {
        return step.cells.some(function (cell) { return cell.row === sq.row && cell.col === sq.col; });
      }
      return !!step.cell && sq.row === step.cell.row && sq.col === step.cell.col;
    }

    function tutorialCellName(cell) {
      return cell ? B.toAlgebraic(cell.row, cell.col) : '';
    }

    function tutorialBuildSteps() {
      var script = D.TRAINING.script;
      var steps = [];
      function pushSelect(species, extra) {
        steps.push({
          id: 'select_' + String(species).toLowerCase(),
          mode: 'select',
          species: species,
          anchor: 'species',
          text: '先点击兵种栏里的【' + D.KIND_LABEL[species] + '】。' + (extra || '')
        });
      }
      function pushPlace(species, cell) {
        steps.push({
          id: 'place_' + String(species).toLowerCase(),
          mode: 'place',
          species: species,
          cell: { row: cell.row, col: cell.col },
          anchor: 'cell',
          text: '把【' + D.KIND_LABEL[species] + '】放到 ' + tutorialCellName(cell) + '。'
        });
      }
      function pushWait(id) {
        steps.push({
          id: id,
          mode: 'wait',
          anchor: 'species',
          text: '僵尸行动中……等它们停下，再按训练官提示操作。'
        });
      }
      pushSelect(KIND.KING, '本关只能把王放在 e1，选错或放错都要重新开始本关。');
      pushPlace(KIND.KING, script.king);
      script.pieces.forEach(function (p) {
        pushSelect(p.kind);
        pushPlace(p.kind, p);
      });
      var z = script.zombies;
      var a8 = { row: z[0].row, col: z[0].col };
      var d7 = { row: z[2].row - 1, col: z[2].col };
      var c3 = { row: 3, col: z[1].col };
      var g5 = { row: 5, col: z[3].col };
      var rook = script.pieces[0];
      steps.push({
        id: 'first_strike',
        mode: 'drag',
        anchor: 'cell',
        cell: a8,
        from: { row: rook.row, col: rook.col },
        fromKind: KIND.ROOK,
        text: '三选一：能量豆出现了。本关请拖动【车】到 ' + tutorialCellName(a8) +
          ' 的僵尸上松开，选择「先下手为强」。'
      });
      pushWait('wait_1');
      steps.push({
        id: 'double_d7',
        mode: 'dblclick',
        anchor: 'cell',
        cell: d7,
        text: '双击走到 ' + tutorialCellName(d7) +
          ' 的僵尸：系统会让攻击力最高的【后】自动开火。'
      });
      pushWait('wait_2');
      steps.push({
        id: 'kill_c3',
        mode: 'any',
        anchor: 'cell',
        cell: c3,
        text: '消灭 ' + tutorialCellName(c3) + ' 的僵尸：把【马】拖到它身上，或直接双击。'
      });
      pushWait('wait_3');
      steps.push({
        id: 'kill_g5',
        mode: 'any',
        anchor: 'cell',
        cell: g5,
        text: '消灭 ' + tutorialCellName(g5) + ' 的僵尸：双击，或把【象】/【兵】拖到它身上。'
      });
      steps.push({
        id: 'tip',
        mode: 'tip',
        anchor: 'cell',
        cell: g5,
        button: '完成训练',
        text: '记住：双击僵尸会自动让能造成最大伤害的植物出手。第 1 课完成，点「完成训练」继续。'
      });
      return steps;
    }

    function tutorialBuildSteps2() {
      var steps = [];
      function pushWait(id) {
        steps.push({
          id: id,
          mode: 'wait',
          anchor: 'species',
          text: '僵尸行动中……等它们全部停下再继续。'
        });
      }
      steps.push({
        id: 'bean_layout',
        mode: 'bean',
        anchor: 'bean',
        text: '把能量豆拖到棋盘上，选择「调整站位」。本关要重新摆好象和后。'
      });
      steps.push({
        id: 'move_bishop',
        mode: 'layout',
        species: KIND.BISHOP,
        from: { row: 1, col: 3 },
        cell: { row: 1, col: 8 },
        anchor: 'cell',
        text: '把【象】从 c1 移到 h1：先点象再点 h1，或按住象直接拖过去。'
      });
      steps.push({
        id: 'move_queen',
        mode: 'layout',
        species: KIND.QUEEN,
        from: { row: 1, col: 4 },
        cell: { row: 3, col: 2 },
        anchor: 'cell',
        text: '把【后】从 d1 移到 b3，准备照顾 d 列与斜线。'
      });
      steps.push({
        id: 'shovel_knight',
        mode: 'shovel',
        species: KIND.KNIGHT,
        targetItem: 'SHOVEL',
        cell: { row: 1, col: 2 },
        anchor: 'cell',
        text: '点道具栏的【铲子】，再点 b1 的马把它铲掉。铲除会返还半价金币（马返还 125 金）。'
      });
      steps.push({
        id: 'shovel_pawn',
        mode: 'shovel',
        species: KIND.PAWN,
        targetItem: 'SHOVEL',
        cell: { row: 4, col: 8 },
        anchor: 'cell',
        text: '再用铲子铲掉 h4 的兵（兵返还 50 金）。本关不需要马和兵守家。'
      });
      steps.push({
        id: 'potion_rook',
        mode: 'potion',
        species: KIND.ROOK,
        targetItem: 'SUPER_POTION',
        anchor: 'species',
        text: '点道具栏的【药水】，再点【车】的兵种卡：药水让车立刻满级，穿透目标数变为 3，满级还能移动。'
      });
      steps.push({
        id: 'potion_bishop',
        mode: 'potion',
        species: KIND.BISHOP,
        targetItem: 'SUPER_POTION',
        anchor: 'species',
        text: '再买一瓶【药水】点【象】卡：象满级后一次能穿透 3 只兵，升级会增加数值，满级也可以移动。'
      });
      steps.push({
        id: 'start_war',
        mode: 'start',
        anchor: 'bean',
        text: '布阵完成，点「开战」。开战后所有僵尸会先行动一步。'
      });
      pushWait('wait_1');
      steps.push({
        id: 'bishop_attack',
        mode: 'attack',
        attackerKind: KIND.BISHOP,
        cells: [{ row: 7, col: 2 }, { row: 6, col: 3 }, { row: 5, col: 4 }],
        cell: { row: 7, col: 2 },
        anchor: 'cell',
        failText: '双击 b7 或 d5 时，攻击力更高的【后】会抢先开火，只能击杀一只。',
        retryText: '不用从本关开头重来：重来这一步后，按住【象】把它拖到 b7 / c6 / d5 的任意一只兵身上。',
        text: '按住【象】把它拖到 b7 / c6 / d5 的任意一只兵身上：满级象会沿斜线一次穿透三只兵。'
      });
      pushWait('wait_2');
      steps.push({
        id: 'rook_attack',
        mode: 'attack',
        attackerKind: KIND.ROOK,
        cells: [{ row: 4, col: 1 }, { row: 5, col: 1 }, { row: 6, col: 1 }],
        cell: { row: 4, col: 1 },
        anchor: 'cell',
        failText: '这一步要让【车】沿 a 列一次穿透 a4、a5、a6 三只兵。',
        retryText: '不用从本关开头重来：重来这一步后，按住【车】把它拖到 a4 / a5 / a6 的任意一只兵身上。',
        text: '剩下的三个兵走到了 a4 / a5 / a6。按住满级【车】拖到任意一只兵身上，沿 a 列一次穿透三只。'
      });
      pushWait('wait_3');
      steps.push({
        id: 'queen_capture',
        mode: 'attack',
        attackerKind: KIND.QUEEN,
        cells: [{ row: 3, col: 4 }],
        cell: { row: 3, col: 4 },
        anchor: 'cell',
        failText: '这一步要用【后】吃掉 d3 的尸马。',
        retryText: '不用从本关开头重来：重来这一步后，把【后】拖到 d3 的尸马身上。',
        text: '尸马已经绕到 d3，正对 e1 的王。把【后】拖到 d3 吃掉它，结束本关！'
      });
      steps.push({
        id: 'tip',
        mode: 'tip',
        anchor: 'cell',
        cell: { row: 3, col: 4 },
        button: '完成训练',
        text: '第 2 课完成：能量豆调整站位、铲子返还半价、药水随时满级；车与象升级会增加攻击和穿透目标数，升到满级还能移动。点「完成训练」继续。'
      });
      return steps;
    }

    function tutorialBuildSteps3() {
      var steps = [];
      steps.push({
        id: 'bean_queen',
        mode: 'bean',
        species: KIND.QUEEN,
        anchor: 'bean',
        text: '开局三选一：把能量豆拖到【后】的兵种卡上。能量豆会给指定兵种 +1 升级能量（集满自动升级）；升级能量也可以点兵种卡花 100 金购买。'
      });
      steps.push({
        id: 'queen_energy',
        mode: 'energy',
        species: KIND.QUEEN,
        shop: true,
        anchor: 'species',
        text: '连点【后】卡买升级能量：第 1 下出现「＋能量 100金？点我」，之后每点 1 下花 100 金买 1 能量；连同能量豆的 1 点，共 9 点把后升到 Lv2（Lv2 解锁移动与技能「后·弹幕」）。'
      });
      steps.push({
        id: 'shovel_rook',
        mode: 'shovel',
        items: ['SHOVEL'],
        targetItem: 'SHOVEL',
        species: KIND.ROOK,
        cell: { row: 1, col: 1 },
        anchor: 'cell',
        text: '后升到 Lv2：解锁移动（蓝点）与技能「后·弹幕」。先点道具栏的【铲子】，再点 a1 的车把它铲掉（返还半价 250 金）。'
      });
      steps.push({
        id: 'shovel_bishop',
        mode: 'shovel',
        items: ['SHOVEL'],
        targetItem: 'SHOVEL',
        species: KIND.BISHOP,
        cell: { row: 1, col: 8 },
        anchor: 'cell',
        text: '再点【铲子】，把 h1 的象也铲掉（返还 150 金）。本关用「后·弹幕」清场，不需要车和象。'
      });
      steps.push({
        id: 'queen_barrage',
        mode: 'barrage',
        items: ['QUEEN_BARRAGE'],
        targetItem: 'QUEEN_BARRAGE',
        anchor: 'item',
        text: '后·弹幕（后 Lv2 技能，400 金 + 本次行动）：向八个方向各射一枚无限穿透、无视友军阻挡的子弹。双击道具栏的【后·弹幕】两次（或把它拖到后身上）发动，清除 b3 后射线上的 11 只僵尸兵！'
      });
      steps.push({
        id: 'pawn_upgrade',
        mode: 'upgrade',
        items: ['SUPER_POTION'],
        targetItem: 'SUPER_POTION',
        species: KIND.PAWN,
        shop: true,
        anchor: 'species',
        text: '射线清空了，但 4 只敌方小兵从 a8–d8 压了上来！把【兵】升到 Lv4：点道具栏【药水】再点【兵】卡一键满级（900 金）；或者直接连点【兵】卡花金币买能量（共 6 点，600 金）。'
      });
      steps.push({
        id: 'plant_pawns',
        mode: 'plant',
        species: KIND.PAWN,
        cells: [{ row: 2, col: 8 }],
        shop: true,
        anchor: 'species',
        text: '点【兵】卡进入种植模式，把满级兵种在 h2（白方第 2 行）：只需 1 个，100 金。'
      });
      steps.push({
        id: 'march',
        mode: 'march',
        anchor: 'species',
        text: '敌方小兵压境！本关只能操控己方【兵】：点兵再点蓝点前进（Lv4 首次从第 2 行可走 1 格或 2 格），点红格或把兵拖到僵尸上攻击。后能扛好几下，一直把兵往前拱，直到有兵走到底线（第 8 行）！'
      });
      steps.push({
        id: 'promote',
        mode: 'promote',
        anchor: 'species',
        text: '有兵抵达底线（第 8 行）！兵到底线必须升变：在底部操作条选择升变兵种（马 / 象 / 车 / 后），再点白方 1-4 行的绿色空格落子——升成什么、摆在哪里由你决定。'
      });
      steps.push({
        id: 'tip',
        mode: 'tip',
        anchor: 'species',
        button: '完成训练',
        text: '升变知识：兵走到第 8 行必须升变为马 / 象 / 车 / 后，并落回白方 1-4 行的空格；升变后直接继承该兵种当前的等级；受场上数量上限限制（后 1、马 / 象 / 车各 2，已达上限的兵种不可选）。点「完成训练」继续。'
      });
      return steps;
    }

    function tutorialBuildSteps4() {
      var steps = [];
      steps.push({
        id: 'knight_lv2',
        mode: 'energy',
        species: KIND.KNIGHT,
        shop: true,
        anchor: 'species',
        text: '本关没有能量豆：连点【马】卡 4 次（第 1 下确认，之后每下 100 金买 1 点能量，共 300 金），用升级能量把马升到 Lv2！'
      });
      steps.push({
        id: 'place_knight',
        mode: 'place_piece',
        species: KIND.KNIGHT,
        cell: { row: 3, col: 3 },
        shop: true,
        anchor: 'species',
        text: '点【马】卡装填，再点 c3 种下 Lv2 的马（250 金）。'
      });
      steps.push({
        id: 'strike_a2',
        mode: 'strike',
        attackerKind: KIND.KNIGHT,
        cell: { row: 2, col: 1 },
        anchor: 'cell',
        text: '先下手为强！按住 c3 的马拖到 a2 的僵尸兵身上松开（也可以先点马再点 a2，或双击 a2）。Lv2 马击杀 1-4 行的僵尸会立刻落到尸体格——「践踏他们！」'
      });
      steps.push({
        id: 'ack_trample',
        mode: 'ack',
        button: '继续',
        next: 'knight_lv3',
        anchor: 'species',
        text: '践踏状态：马从 Lv2 起击杀 1-4 行的僵尸时，会立刻践踏落到尸体所在的格子。Lv3 起践踏后获得额外回合，Lv4 践踏后本回合攻击力临时变为 999。点「继续」。'
      });
      steps.push({
        id: 'knight_lv3',
        mode: 'energy',
        species: KIND.KNIGHT,
        shop: true,
        anchor: 'species',
        text: '另外两个僵尸兵挪到了 b4 和 d3。连点【马】卡 4 次（300 金）把马升到 Lv3，解锁「连续击倒」：践踏后获得额外回合，进入践踏连击——只能继续用这匹马攻击，商店仍可用，点「结束连击」或铲掉马即交出回合。'
      });
      steps.push({
        id: 'chain_b4',
        mode: 'chain',
        attackerKind: KIND.KNIGHT,
        cell: { row: 4, col: 2 },
        anchor: 'cell',
        text: '连续击倒！按住 a2 的马拖到 b4 的僵尸兵上（或双击 b4）——践踏落到 b4 后，你还有额外回合。'
      });
      steps.push({
        id: 'chain_d3',
        mode: 'chain',
        attackerKind: KIND.KNIGHT,
        cell: { row: 3, col: 4 },
        anchor: 'cell',
        text: '继续连击：把 b4 的马拖到 d3 的僵尸兵上（或双击 d3）击杀它，践踏落到 d3。'
      });
      steps.push({
        id: 'knight_lv4',
        mode: 'energy',
        species: KIND.KNIGHT,
        shop: true,
        anchor: 'species',
        text: '连击期间商店仍可用：连点【马】卡 4 次（300 金）把马升到 Lv4！Lv4 践踏后本回合攻击力临时变为 999，可以秒杀血量很高的后和王。'
      });
      steps.push({
        id: 'chain_f4',
        mode: 'chain',
        attackerKind: KIND.KNIGHT,
        cell: { row: 4, col: 6 },
        anchor: 'cell',
        text: '把 d3 的马拖到 f4 的僵尸兵上（或双击 f4）：击杀并践踏后，本回合马攻击力变为 999！'
      });
      steps.push({
        id: 'chain_g2',
        mode: 'chain',
        attackerKind: KIND.KNIGHT,
        cell: { row: 2, col: 7 },
        anchor: 'cell',
        text: '把 f4 的马拖到 g2 的僵尸后上（或双击 g2）：999 攻击力一击秒杀高血量的后！'
      });
      steps.push({
        id: 'chain_h4',
        mode: 'chain',
        attackerKind: KIND.KNIGHT,
        cell: { row: 4, col: 8 },
        anchor: 'cell',
        text: '最后把 g2 的马拖到 h4 的僵尸象上（或双击 h4）：践踏连击解决最后一个敌人！'
      });
      steps.push({
        id: 'tip',
        mode: 'tip',
        anchor: 'species',
        button: '完成训练',
        text: '第 4 课完成：升级能量还能这样花金币购买；马 Lv2 践踏落到尸体格，Lv3 践踏后获得额外回合并可连续击倒，Lv4 践踏后本回合攻击力变为 999，可秒杀后与王。点「完成训练」继续。'
      });
      return steps;
    }

    function tutorialBuildSteps5() {
      var steps = [];
      steps.push({
        id: 'buy_gainer_plus',
        mode: 'item',
        itemId: 'GOLD_GAINER_PLUS',
        targetItem: 'GOLD_GAINER_PLUS',
        items: ['GOLD_GAINER_PLUS'],
        anchor: 'item',
        text: '道具栏里的【金币人+】每波结束额外产出 100 金币（800 金）。双击它两次确认购买。注意：金币人（每波 +50）与金币人+ 二选一，合计只能持有 1 个，不能同时买。'
      });
      steps.push({
        id: 'buy_greedy',
        mode: 'item',
        itemId: 'GREEDY_EYE',
        targetItem: 'GREEDY_EYE',
        items: ['GREEDY_EYE'],
        anchor: 'item',
        text: '再双击道具栏的【贪婪之瞳】（1500 金）确认购买：被动效果，非推车每击杀 1 个僵尸额外掉落 25 金币。'
      });
      steps.push({
        id: 'place_scene',
        mode: 'auto',
        anchor: 'cell',
        cell: { row: 8, col: 5 },
        text: '看棋盘：e8 出现了一只僵尸后，我方 e2 就位一辆满级车。'
      });
      steps.push({
        id: 'strike_queen',
        mode: 'strike',
        attackerKind: KIND.ROOK,
        cell: { row: 8, col: 5 },
        anchor: 'cell',
        text: '先下手为强！按住 e2 的车拖到 e8 的僵尸后身上（或先点车再点 e8，或双击 e8）：满级车沿 e 列开火，打掉僵尸后 7 点血量（它还剩 2）。'
      });
      steps.push({
        id: 'buy_time_bomb',
        mode: 'item',
        itemId: 'TIME_BOMB',
        targetItem: 'TIME_BOMB',
        items: ['TIME_BOMB'],
        anchor: 'item',
        text: '通常这回合结束后，僵尸后会反击打死 e2 的车！训练官已替你按下「时间暂停」：僵尸暂停一回合，你可以连续行动两次。现在双击【时空爆弹】两次（350 金）确认购买——实际对局里，时空爆弹必须在第一次出手前预先买好，购买即启动。'
      });
      steps.push({
        id: 'second_strike',
        mode: 'strike',
        attackerKind: KIND.ROOK,
        cell: { row: 8, col: 5 },
        anchor: 'cell',
        text: '第二回合：再让 e2 的车攻击 e8 的僵尸后（拖动 / 点选 / 双击皆可），击败它！'
      });
      steps.push({
        id: 'last_wave',
        mode: 'last_wave',
        targetItem: 'CART_X8',
        items: ['CART', 'CART_X8'],
        anchor: 'item',
        text: '非常紧急的时刻！最后一波：僵尸半场（第 5-8 行）每一格都堆满了僵尸车或僵尸后！【小推车】只能清除一列（500 金），根本清不完；【推车×8】能清空全屏直接过关（1000 金，本关赠送一次免费额度）。双击道具栏的【推车×8】两次清场！'
      });
      steps.push({
        id: 'tip',
        mode: 'tip',
        anchor: 'species',
        button: '完成训练',
        text: '第 5 课完成：金币人+ 与金币人二选一、贪婪之瞳击杀掉金币、时空爆弹需预先购买（购买即启动，暂停僵尸一回合）、小推车清一列、推车×8 清全屏。点「完成训练」结束训练营！'
      });
      return steps;
    }

    function tutorialClearModes() {
      if (!ui) return;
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
      ui.gainerArmed = null;
      ui.itemArmed = null;
      ui.energyConfirmKind = null;
    }

    function tutorialEnsureBox() {
      if (TUT.boxEl) return;
      var box = document.createElement('div');
      box.className = 'tutorial-box hidden';
      box.id = 'tutorial-box';
      var label = document.createElement('div');
      label.className = 'tb-label';
      label.textContent = '训练官';
      var text = document.createElement('div');
      text.className = 'tb-text';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn primary tb-btn hidden';
      btn.addEventListener('click', function () {
        if (TUT.tipHandler) TUT.tipHandler();
      });
      box.appendChild(label);
      box.appendChild(text);
      box.appendChild(btn);
      document.body.appendChild(box);
      TUT.boxEl = box;
      TUT.textEl = text;
      TUT.btnEl = btn;
    }

    function tutorialHideBox() {
      if (TUT.boxEl) TUT.boxEl.classList.add('hidden');
      tutorialUndock();
      tutorialSyncCanvasSize();
    }

    // 停靠 / 退出停靠会改变棋盘的 CSS 尺寸，需立刻同步画布像素尺寸与渲染器缓存，
    // 否则 cellAtPoint 仍按旧尺寸换算，落点 / 拖拽会算到相邻格甚至界外
    function tutorialSyncCanvasSize() {
      if (!canvas || !renderer || !screen || !screen.classList.contains('active')) return;
      var cr = canvas.getBoundingClientRect();
      if (cr.width < 2 || cr.height < 2) return;
      var cssSize = Math.max(120, Math.min(cr.width, cr.height || cr.width));
      var dpr = global.devicePixelRatio || 1;
      var want = Math.round(cssSize * dpr);
      if (canvas.width !== want || canvas.height !== want) renderer.resize();
    }

    function tutorialBoxText(step) {
      var base = typeof step.text === 'function' ? step.text() : step.text;
      return (base || '') + (TUT.boxExtra || '');
    }

    function tutorialUpdateBox() {
      var step = tutorialStep();
      if (!step || !TUT.boxEl || TUT.boxEl.classList.contains('hidden')) return;
      TUT.textEl.textContent = tutorialBoxText(step);
      tutorialPositionBox();
    }

    function tutorialShowBox(step) {
      if (!step) { tutorialHideBox(); return; }
      tutorialEnsureBox();
      TUT.textEl.textContent = tutorialBoxText(step);
      var showBtn = step.mode === 'tip' || step.mode === 'ack';
      TUT.btnEl.classList.toggle('hidden', !showBtn);
      if (showBtn) {
        TUT.btnEl.textContent = step.button || (step.mode === 'ack' ? '继续' : '完成训练');
        if (step.mode === 'tip') {
          TUT.tipHandler = tutorialCompleteLesson;
        } else {
          TUT.tipHandler = function () {
            if (!ui || !TUT.active || tutorialStep() !== step) return;
            if (ui.locked || ui.transitioning) {
              TUT.tipPending = step;
              setMessage('训练官：好的，这一步结算完就继续。', 'info');
              return;
            }
            if (step.next) tutorialAdvanceTo(step.next);
            refreshAll();
          };
        }
      } else {
        TUT.tipHandler = null;
      }
      TUT.boxEl.classList.remove('hidden');
      tutorialPositionBox();
      tutorialPositionSoon();
    }

    function tutorialPositionSoon() {
      if (!TUT.active) return;
      var raf = global.requestAnimationFrame || function (fn) { return global.setTimeout(fn, 16); };
      if (TUT.posRaf) return;
      TUT.posRaf = raf(function () {
        TUT.posRaf = 0;
        tutorialPositionBox();
      });
    }

    function tutorialVisibleRect(el) {
      if (!el || !el.getBoundingClientRect) return null;
      var cs = global.getComputedStyle ? global.getComputedStyle(el) : null;
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return null;
      var r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return null;
      return r;
    }

    // 道具格查找：贪婪之瞳 / 时空爆弹没有 data-item（不能拖拽），按名称回退
    function tutorialFindItemTile(id) {
      if (!itemBar || !id) return null;
      var tile = itemBar.querySelector('.item-tile[data-item="' + id + '"]');
      if (tile) return tile;
      var names = { GREEDY_EYE: '贪婪之瞳', TIME_BOMB: '时空爆弹' };
      var name = names[id];
      if (!name) return null;
      var tiles = itemBar.querySelectorAll('.item-tile');
      for (var i = 0; i < tiles.length; i += 1) {
        var n = tiles[i].querySelector('.it-name');
        if (n && n.textContent === name) return tiles[i];
      }
      return null;
    }

    function tutorialAnchorRect(step) {
      if (step.anchor === 'item') {
        var tile = tutorialFindItemTile(step.targetItem || step.itemId);
        var tr = tutorialVisibleRect(tile);
        if (tr) return tr;
      }
      if (step.anchor === 'bean' && beanSlot) {
        return tutorialVisibleRect(beanSlot.querySelector('.bean')) || tutorialVisibleRect(beanSlot);
      }
      if (step.anchor === 'species' && speciesBar) {
        if (step.species) {
          var st = speciesBar.querySelector('.species-tile[data-kind="' + step.species + '"]');
          var sr = tutorialVisibleRect(st);
          if (sr) return sr;
        }
        return tutorialVisibleRect(speciesBar);
      }
      if (step.cell && canvas) {
        // 直接按 canvas 当前矩形换算：停靠压缩棋盘后棋盘格坐标会变，不能用渲染器缓存的旧尺寸
        var cr = canvas.getBoundingClientRect();
        if (cr.width < 2 || cr.height < 2) return null;
        var size = Math.max(120, Math.min(cr.width, cr.height || cr.width));
        var pad = Math.max(8, Math.round(size * 0.02));
        var cs = (size - pad * 2) / 8;
        var x = cr.left + pad + (step.cell.col - 1) * cs;
        var y = cr.top + pad + (8 - step.cell.row) * cs;
        return { left: x, top: y, right: x + cs, bottom: y + cs };
      }
      return null;
    }

    function tutorialRectOverlap(a, b) {
      var w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      var h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return (w > 0 && h > 0) ? w * h : 0;
    }

    function tutorialUnionRect(list) {
      var u = null;
      list.forEach(function (r) {
        if (!u) { u = { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; return; }
        u.left = Math.min(u.left, r.left);
        u.top = Math.min(u.top, r.top);
        u.right = Math.max(u.right, r.right);
        u.bottom = Math.max(u.bottom, r.bottom);
      });
      return u;
    }

    // 退出停靠布局（恢复常规棋盘尺寸与浮窗宽度）
    function tutorialUndock() {
      if (screen && screen.classList.contains('tut-dock')) {
        screen.classList.remove('tut-dock');
        screen.style.removeProperty('--tut-board');
      }
      if (TUT.boxEl) TUT.boxEl.classList.remove('tut-dock');
    }

    // 底部操作控件（能量豆槽 / 兵种卡 / 道具 / 操作条）的可见外接矩形
    function tutorialControlsRect() {
      var list = [];
      function add(el) {
        var r = tutorialVisibleRect(el);
        if (r) list.push(r);
      }
      add(beanSlot);
      if (speciesBar) {
        var tiles = speciesBar.querySelectorAll('.species-tile');
        for (var s = 0; s < tiles.length; s += 1) add(tiles[s]);
      }
      if (itemBar) {
        var items = itemBar.querySelectorAll('.item-tile');
        for (var t = 0; t < items.length; t += 1) add(items[t]);
      }
      add(panelEl);
      return tutorialUnionRect(list);
    }

    // 停靠模式：常规位置全都会压到棋盘或控件时（手机竖屏等窄屏），
    // 加宽浮窗以减少行数，并用 --tut-board 临时压缩棋盘腾出独立停靠位：
    // 竖屏停在底部操作区正上方（提示条之下）；横屏停在棋盘列里棋盘与提示条之间。
    function tutorialDockBox(vw, vh, ctrl, headerRect) {
      var boxEl = TUT.boxEl;
      var col = screen.querySelector ? screen.querySelector('.board-col') : null;
      if (!col || !ctrl || !canvas) return false;
      var portrait = global.matchMedia ? global.matchMedia('(orientation: portrait)').matches : (vh >= vw);
      var canvas0 = canvas.getBoundingClientRect();
      var boardPx = Math.round(portrait ? canvas0.width : canvas0.height);
      boxEl.classList.add('tut-dock');
      screen.classList.add('tut-dock');
      screen.style.setProperty('--tut-board', boardPx + 'px');
      // 加停靠类后短屏会压缩提示条与底部控制区：必须按压缩后的真实布局重新量测停靠边界，
      // 否则仍按压缩前的位置预留，多出来的空间就无法还给棋盘
      var bw = boxEl.offsetWidth;
      var bh = boxEl.offsetHeight;
      var reserveH = Math.max(bh, TUT.dockMaxH || 0);
      var headerNow = tutorialVisibleRect(screen.querySelector ? screen.querySelector('.battle-top') : null) || headerRect;
      var ctrlNow = tutorialControlsRect() || ctrl;
      var colRect0 = col.getBoundingClientRect();
      var dockBottom;
      if (portrait) dockBottom = Math.min(ctrlNow.top, colRect0.bottom) - 6;
      else dockBottom = colRect0.bottom - 6;
      var dockTop = Math.max(headerNow ? headerNow.bottom + 4 : 6, dockBottom - reserveH);
      function contentBottom() {
        var cR = canvas.getBoundingClientRect();
        var mR = tutorialVisibleRect(messageEl);
        return Math.max(cR.bottom, mR ? mR.bottom : cR.bottom);
      }
      // 逐步压缩棋盘，直到棋盘（竖屏连同提示条）的底边让出停靠位；下限 96px 防止极端小屏把棋盘压没
      for (var iter = 0; iter < 4; iter += 1) {
        var over = contentBottom() - (dockTop - 4);
        if (over <= 0) break;
        var next = Math.max(96, Math.floor(boardPx - over));
        if (next >= boardPx) break;
        boardPx = next;
        screen.style.setProperty('--tut-board', boardPx + 'px');
      }
      var colRect = col.getBoundingClientRect();
      var left = Math.max(6, Math.min(vw - bw - 6, colRect.left + colRect.width / 2 - bw / 2));
      var top = dockBottom - bh;
      var floorTop = contentBottom() + 4;
      if (top < floorTop) top = floorTop;
      top = Math.max(6, Math.min(vh - bh - 6, top));
      boxEl.style.left = Math.round(left) + 'px';
      boxEl.style.top = Math.round(top) + 'px';
      TUT.dockMaxH = reserveH;
      return true;
    }

    // 浮窗定位：锚定目标元素（兵种卡 / 道具 / 能量豆 / 棋盘格），依次尝试目标、底部操作区、
    // 屏幕边缘四周的候选位，避开所有操作控件、棋盘与目标本身；
    // 找不到零重叠位置时进入停靠模式（压缩棋盘让位）。
    function tutorialPositionBox() {
      if (!TUT.active || !TUT.boxEl || TUT.boxEl.classList.contains('hidden')) return;
      if (!screen || !screen.classList.contains('active')) return;
      var step = tutorialStep();
      if (!step) return;
      var boxEl = TUT.boxEl;
      tutorialUndock();
      var bw = boxEl.offsetWidth;
      var bh = boxEl.offsetHeight;
      var vw = global.innerWidth || 800;
      var vh = global.innerHeight || 600;
      var anchor = tutorialAnchorRect(step);
      var controls = [];
      var obstacles = [];
      function addControl(el) {
        var r = tutorialVisibleRect(el);
        if (r) { controls.push(r); obstacles.push(r); }
      }
      addControl(beanSlot);
      if (speciesBar) {
        var speciesTiles = speciesBar.querySelectorAll('.species-tile');
        for (var s = 0; s < speciesTiles.length; s += 1) addControl(speciesTiles[s]);
      }
      if (itemBar) {
        var itemTiles = itemBar.querySelectorAll('.item-tile');
        for (var t = 0; t < itemTiles.length; t += 1) addControl(itemTiles[t]);
      }
      addControl(panelEl);
      var topBtns = document.querySelectorAll('.battle-top-right .btn');
      for (var k = 0; k < topBtns.length; k += 1) {
        var br = tutorialVisibleRect(topBtns[k]);
        if (br) obstacles.push(br);
      }
      var ctrl = tutorialUnionRect(controls);
      var msgRect = tutorialVisibleRect(messageEl);
      if (msgRect) obstacles.push(msgRect);
      var header = tutorialVisibleRect(screen.querySelector ? screen.querySelector('.battle-top') : null);
      if (header) obstacles.push(header);
      var board = tutorialVisibleRect(canvas);
      if (board) obstacles.push(board);
      if (anchor) obstacles.push(anchor);
      function clampBox(left, top) {
        left = Math.max(6, Math.min(vw - bw - 6, left));
        top = Math.max(6, Math.min(vh - bh - 6, top));
        return { left: left, top: top, right: left + bw, bottom: top + bh };
      }
      var cands = [];
      function addCand(left, top) { cands.push(clampBox(left, top)); }
      function addAround(r, gap) {
        var cx = (r.left + r.right) / 2;
        var cy = (r.top + r.bottom) / 2;
        addCand(cx - bw / 2, r.top - bh - gap);
        addCand(cx - bw / 2, r.bottom + gap);
        addCand(r.left - bw - gap, cy - bh / 2);
        addCand(r.right + gap, cy - bh / 2);
        addCand(r.left, r.top - bh - gap);
        addCand(r.right - bw, r.top - bh - gap);
        addCand(r.left, r.bottom + gap);
        addCand(r.right - bw, r.bottom + gap);
        addCand(r.left - bw - gap, r.top);
        addCand(r.right + gap, r.top);
        addCand(r.left - bw - gap, r.bottom - bh);
        addCand(r.right + gap, r.bottom - bh);
      }
      if (anchor) addAround(anchor, 10);
      if (ctrl) addAround(ctrl, 10);
      addAround({ left: 0, top: 0, right: vw, bottom: vh }, 12);
      var best = null;
      var bestArea = Infinity;
      for (var i = 0; i < cands.length; i += 1) {
        var c = cands[i];
        var area = 0;
        for (var j = 0; j < obstacles.length; j += 1) area += tutorialRectOverlap(c, obstacles[j]);
        if (area < 1) { best = c; bestArea = 0; break; }
        if (area < bestArea) { bestArea = area; best = c; }
      }
      if (bestArea === 0 && best) {
        boxEl.style.left = Math.round(best.left) + 'px';
        boxEl.style.top = Math.round(best.top) + 'px';
        tutorialSyncCanvasSize();
        return;
      }
      if (tutorialDockBox(vw, vh, ctrl, header)) {
        tutorialSyncCanvasSize();
        return;
      }
      if (!best) best = clampBox(vw / 2 - bw / 2, 80);
      boxEl.style.left = Math.round(best.left) + 'px';
      boxEl.style.top = Math.round(best.top) + 'px';
      tutorialSyncCanvasSize();
    }

    function tutorialApplyStep() {
      var step = tutorialStep();
      if (!step || !ui) return;
      // 升变步骤沿用已打开的升变选择条，不要清掉 PROMOTION_PICK
      var keepPromo = step.mode === 'promote' && ui.mode === 'PROMOTION_PICK';
      tutorialClearModes();
      if (keepPromo) ui.mode = 'PROMOTION_PICK';
      clearSelection();
      TUT.boxExtra = '';
      if (step.mode === 'place') {
        ui.mode = 'PLACE_PLANT';
        ui.pendingKind = step.species;
        ui.placeHints = [{ row: step.cell.row, col: step.cell.col }];
      }
      tutorialShowBox(step);
    }

    function tutorialSetIndex(idx) {
      if (!TUT.steps || idx < 0 || idx >= TUT.steps.length) return;
      TUT.index = idx;
      TUT.energyClicks = 0;
      TUT.tipPending = null;
      tutorialApplyStep();
      if (state && ui) {
        var cur = tutorialStep();
        TUT.retrySnapshot = (cur && cur.mode === 'attack' && state.chapter === 0 && state.level === 2)
          ? JSON.parse(JSON.stringify(STORE.toSaveData(state, {})))
          : null;
        ui.attackableZombies = computeAttackableZombies();
        refreshSpecies();
        refreshBean();
        refreshItems();
      }
    }

    function tutorialAdvanceTo(id) {
      if (!TUT.steps) return;
      for (var i = 0; i < TUT.steps.length; i += 1) {
        if (TUT.steps[i].id === id) {
          if (i !== TUT.index) tutorialSetIndex(i);
          return;
        }
      }
    }

    function tutorialStart() {
      if (!state || state.chapter !== 0) return;
      if (state.level < 1 || state.level > 5) return;
      if (state.phase === PHASE.WON || state.phase === PHASE.LOST) return;
      var builders = {
        1: tutorialBuildSteps, 2: tutorialBuildSteps2, 3: tutorialBuildSteps3,
        4: tutorialBuildSteps4, 5: tutorialBuildSteps5
      };
      var lesson = D.trainingLevel(state.level);
      TUT.active = true;
      TUT.steps = builders[state.level]();
      TUT.index = 0;
      TUT.tipHandler = null;
      TUT.retrySnapshot = null;
      TUT.boxExtra = '';
      TUT.energyClicks = 0;
      TUT.promoted = false;
      TUT.scenePlaced = false;
      TUT.group2Spawned = false;
      TUT.tipPending = null;
      TUT.dockMaxH = 0;
      lastTapInfo = null;
      if (ui) {
        ui.locked = false;
        ui.transitioning = false;
      }
      tutorialApplyStep();
      setMessage('训练场 · 第 ' + state.level + '/5 关「' + lesson.title + '」：跟着训练官一步步操作。', 'info');
      refreshAll();
    }

    function tutorialStop() {
      TUT.active = false;
      TUT.steps = null;
      TUT.index = 0;
      TUT.tipHandler = null;
      TUT.retrySnapshot = null;
      TUT.posRaf = 0;
      TUT.boxExtra = '';
      TUT.energyClicks = 0;
      TUT.promoted = false;
      TUT.scenePlaced = false;
      TUT.group2Spawned = false;
      TUT.tipPending = null;
      TUT.dockMaxH = 0;
      tutorialHideBox();
    }

    function tutorialSync() {
      if (!tutorialActive()) return;
      // 锁定期间点下的「继续」：解锁后自动推进到下一步
      if (TUT.tipPending) {
        var pend = TUT.tipPending;
        if (tutorialStep() !== pend) {
          TUT.tipPending = null;
        } else if (ui && !ui.locked && !ui.transitioning) {
          TUT.tipPending = null;
          if (pend.next) tutorialAdvanceTo(pend.next);
        }
      }
      var step = tutorialStep();
      if (!step) return;
      if (state.level === 2) {
        tutorialSync2(step);
        tutorialPositionSoon();
        return;
      }
      if (state.level === 3) {
        tutorialSync3(step);
        tutorialPositionSoon();
        return;
      }
      if (state.level === 4) {
        tutorialSync4(step);
        tutorialPositionSoon();
        return;
      }
      if (state.level === 5) {
        tutorialSync5(step);
        tutorialPositionSoon();
        return;
      }
      if (step.id === 'first_strike' && !tutorialHasZombie(step.cell.row, step.cell.col)) {
        tutorialAdvanceTo('wait_1');
        return;
      }
      if (step.id === 'wait_1' && !ui.locked && state.phase === PHASE.PLAYER_TURN &&
          tutorialHasZombie(7, 4)) {
        tutorialAdvanceTo('double_d7');
        return;
      }
      if (step.id === 'double_d7' && !tutorialHasZombie(7, 4)) {
        if (!ui.locked && state.phase === PHASE.PLAYER_TURN && tutorialHasZombie(3, 3)) tutorialAdvanceTo('kill_c3');
        else tutorialAdvanceTo('wait_2');
        return;
      }
      if (step.id === 'wait_2' && !ui.locked && state.phase === PHASE.PLAYER_TURN && tutorialHasZombie(3, 3)) {
        tutorialAdvanceTo('kill_c3');
        return;
      }
      if (step.id === 'kill_c3' && !tutorialHasZombie(3, 3)) {
        if (!ui.locked && state.phase === PHASE.PLAYER_TURN && tutorialHasZombie(5, 7)) tutorialAdvanceTo('kill_g5');
        else tutorialAdvanceTo('wait_3');
        return;
      }
      if (step.id === 'wait_3' && !ui.locked && state.phase === PHASE.PLAYER_TURN && tutorialHasZombie(5, 7)) {
        tutorialAdvanceTo('kill_g5');
        return;
      }
      if (step.id === 'kill_g5' && state.phase === PHASE.WON) {
        tutorialAdvanceTo('tip');
        return;
      }
      tutorialPositionSoon();
    }

    function tutorialSync2(step) {
      function ready() {
        return !ui.locked && !ui.transitioning && state.phase === PHASE.PLAYER_TURN;
      }
      function cellsEmpty(cells) {
        return cells.every(function (cell) { return !B.getCell(state.board, cell.row, cell.col); });
      }
      if (step.id === 'bean_layout' && state.preChoice === PRE.LAYOUT) {
        tutorialAdvanceTo('move_bishop');
        return;
      }
      if (step.id === 'move_bishop' && tutorialKindAt(KIND.BISHOP, 1, 8)) {
        tutorialAdvanceTo('move_queen');
        return;
      }
      if (step.id === 'move_queen' && tutorialKindAt(KIND.QUEEN, 3, 2)) {
        tutorialAdvanceTo('shovel_knight');
        return;
      }
      if (step.id === 'shovel_knight' && !B.getCell(state.board, 1, 2)) {
        tutorialAdvanceTo('shovel_pawn');
        return;
      }
      if (step.id === 'shovel_pawn' && !B.getCell(state.board, 4, 8)) {
        tutorialAdvanceTo('potion_rook');
        return;
      }
      if (step.id === 'potion_rook' &&
          state.species.level[KIND.ROOK] >= specOf(KIND.ROOK).maxLevel) {
        tutorialAdvanceTo('potion_bishop');
        return;
      }
      if (step.id === 'potion_bishop' &&
          state.species.level[KIND.BISHOP] >= specOf(KIND.BISHOP).maxLevel) {
        tutorialAdvanceTo('start_war');
        return;
      }
      if (step.id === 'start_war' && state.phase !== PHASE.PLACEMENT) {
        tutorialAdvanceTo('wait_1');
        return;
      }
      if (step.id === 'wait_1' && ready() &&
          tutorialHasZombie(7, 2) && tutorialHasZombie(6, 3) && tutorialHasZombie(5, 4)) {
        tutorialAdvanceTo('bishop_attack');
        return;
      }
      if (step.id === 'bishop_attack' &&
          cellsEmpty([{ row: 7, col: 2 }, { row: 6, col: 3 }, { row: 5, col: 4 }])) {
        tutorialAdvanceTo('wait_2');
        return;
      }
      if (step.id === 'wait_2' && ready() &&
          tutorialHasZombie(4, 1) && tutorialHasZombie(5, 1) && tutorialHasZombie(6, 1)) {
        tutorialAdvanceTo('rook_attack');
        return;
      }
      if (step.id === 'rook_attack' &&
          cellsEmpty([{ row: 4, col: 1 }, { row: 5, col: 1 }, { row: 6, col: 1 }])) {
        tutorialAdvanceTo('wait_3');
        return;
      }
      if (step.id === 'wait_3' && ready() && tutorialHasZombie(3, 4)) {
        tutorialAdvanceTo('queen_capture');
        return;
      }
      if (step.id === 'queen_capture' &&
          (state.phase === PHASE.WON || !tutorialHasZombie(3, 4))) {
        tutorialAdvanceTo('tip');
        return;
      }
      tutorialPositionSoon();
    }

    function tutorialReady() {
      return !!ui && !ui.locked && !ui.transitioning &&
        state.phase === PHASE.PLAYER_TURN && !state.playerActed;
    }

    function tutorialCanAct() {
      if (!ui || ui.locked || ui.transitioning) return false;
      if (state.phase === PHASE.PLACEMENT) return true;
      return state.phase === PHASE.PLAYER_TURN && !state.playerActed;
    }

    function tutorialArmPlant(kind, cells) {
      ui.mode = 'PLACE_PLANT';
      ui.pendingKind = kind;
      ui.placeHints = cells.slice();
      ui.energyConfirmKind = null;
      clearSelection();
    }

    function tutorialRefreshAfterAdvance() {
      if (!ui || !state) return;
      ui.attackableZombies = computeAttackableZombies();
      refreshHud();
      refreshSpecies();
      refreshBean();
      refreshItems();
      refreshPanel();
      updateCursorGhost();
    }

    var L3_PAWN_CELLS = [
      { row: 2, col: 8 }
    ];

    function tutorialSync3(step) {
      var remain = L3_PAWN_CELLS.filter(function (c) { return !B.getCell(state.board, c.row, c.col); });
      if (step.id === 'bean_queen' && state.preChoice === PRE.UPGRADE) {
        tutorialAdvanceTo('queen_energy');
        tutorialRefreshAfterAdvance();
        return;
      }
      if (step.id === 'queen_energy' && state.species.level[KIND.QUEEN] >= 2) {
        if (state.phase === PHASE.PLACEMENT) {
          state.firstStrikeActive = true;
          PROG.startWave(state);
          sfx('turn');
          setMessage('后已升到 Lv2：本关自动先手，先铲除多余植物，再用「后·弹幕」。', 'success');
        }
        tutorialAdvanceTo('shovel_rook');
        tutorialRefreshAfterAdvance();
        return;
      }
      if (step.id === 'shovel_rook' && !B.getCell(state.board, 1, 1)) {
        tutorialAdvanceTo('shovel_bishop');
        tutorialRefreshAfterAdvance();
        return;
      }
      if (step.id === 'shovel_bishop' && !B.getCell(state.board, 1, 8)) {
        tutorialAdvanceTo('queen_barrage');
        tutorialRefreshAfterAdvance();
        return;
      }
      if (step.id === 'pawn_upgrade' && state.species.level[KIND.PAWN] >= 4) {
        tutorialAdvanceTo('plant_pawns');
        if (tutorialReady()) tutorialArmPlant(KIND.PAWN, remain);
        setMessage('兵已升到 Lv4！把满级兵种到 h2（100 金）。', 'success');
        tutorialRefreshAfterAdvance();
        return;
      }
      if (step.id === 'plant_pawns') {
        if (!remain.length) {
          tutorialAdvanceTo('march');
          setMessage('满级兵已就位！敌方小兵压境：点兵再点蓝点前进、点红格攻击。', 'warn');
          tutorialRefreshAfterAdvance();
          return;
        }
        if (tutorialReady() && (ui.mode !== 'PLACE_PLANT' || ui.pendingKind !== KIND.PAWN)) {
          tutorialArmPlant(KIND.PAWN, remain);
          refreshPanel();
          updateCursorGhost();
        }
        return;
      }
      if (step.id === 'march' && ui.mode === 'PROMOTION_PICK') {
        tutorialAdvanceTo('promote');
        refreshPanel();
        return;
      }
      if (step.id === 'promote' && TUT.promoted) {
        tutorialAdvanceTo('tip');
        refreshPanel();
        return;
      }
    }

    function tutorialSync4(step) {
      if (step.id === 'knight_lv2' && state.species.level[KIND.KNIGHT] >= 2) {
        tutorialAdvanceTo('place_knight');
        if (tutorialCanAct() && !(ui.mode === 'PLACE_PLANT' && ui.pendingKind === KIND.KNIGHT)) {
          tutorialArmPlant(KIND.KNIGHT, [{ row: 3, col: 3 }]);
        }
        setMessage('马已升到 Lv2！点【马】卡装填，再点 c3 种下（250 金）。', 'success');
        tutorialRefreshAfterAdvance();
        return;
      }
      if (step.id === 'place_knight') {
        if (tutorialKindAt(KIND.KNIGHT, 3, 3)) {
          ST.spawnTrainingWave(state, D.TRAINING.waves.l4Opening);
          if (state.phase === PHASE.PLACEMENT && state.preChoice === null) {
            PROG.applyPreChoice(state, PRE.FIRST_STRIKE);
            PROG.startWave(state);
          }
          sfx('turn');
          tutorialAdvanceTo('strike_a2');
          setMessage('a2、b5、d4 出现 3 只僵尸兵！先下手为强：用 c3 的马攻击 a2。', 'warn');
          tutorialRefreshAfterAdvance();
          return;
        }
        if (tutorialCanAct() && !(ui.mode === 'PLACE_PLANT' && ui.pendingKind === KIND.KNIGHT)) {
          tutorialArmPlant(KIND.KNIGHT, [{ row: 3, col: 3 }]);
          refreshPanel();
          updateCursorGhost();
        }
        return;
      }
      if (step.id === 'strike_a2' && tutorialKindAt(KIND.KNIGHT, 2, 1)) {
        tutorialAdvanceTo('ack_trample');
        return;
      }
      if (step.id === 'knight_lv3' && state.species.level[KIND.KNIGHT] >= 3) {
        tutorialAdvanceTo('chain_b4');
        tutorialRefreshAfterAdvance();
        return;
      }
      if (step.id === 'chain_b4' && tutorialKindAt(KIND.KNIGHT, 4, 2)) {
        tutorialAdvanceTo('chain_d3');
        tutorialRefreshAfterAdvance();
        return;
      }
      if (step.id === 'chain_d3' && tutorialKindAt(KIND.KNIGHT, 3, 4)) {
        tutorialAdvanceTo('knight_lv4');
        tutorialRefreshAfterAdvance();
        return;
      }
      if (step.id === 'knight_lv4' && state.species.level[KIND.KNIGHT] >= 4) {
        tutorialAdvanceTo('chain_f4');
        tutorialRefreshAfterAdvance();
        return;
      }
      if (step.id === 'chain_f4' && tutorialKindAt(KIND.KNIGHT, 4, 6)) {
        tutorialAdvanceTo('chain_g2');
        tutorialRefreshAfterAdvance();
        return;
      }
      if (step.id === 'chain_g2' && tutorialKindAt(KIND.KNIGHT, 2, 7)) {
        tutorialAdvanceTo('chain_h4');
        tutorialRefreshAfterAdvance();
        return;
      }
    }

    function tutorialSync5(step) {
      if (step.id === 'buy_gainer_plus' && state.ownedItems.GOLD_GAINER_PLUS >= 1) {
        tutorialAdvanceTo('buy_greedy');
        tutorialRefreshAfterAdvance();
        return;
      }
      if (step.id === 'buy_greedy' && state.ownedItems.GREEDY_EYE >= 1) {
        tutorialAdvanceTo('place_scene');
        tutorialSync5(tutorialStep());
        tutorialPositionSoon();
        return;
      }
      if (step.id === 'place_scene') {
        if (!TUT.scenePlaced) {
          TUT.scenePlaced = true;
          ST.placeTrainingScene(state);
          tutorialAdvanceTo('strike_queen');
          setMessage('看棋盘：e8 出现了一只僵尸后（9 血），我方 e2 就位一辆满级车（攻 7 / 血 7）。用「先下手为强」让车攻击它！', 'warn');
          tutorialRefreshAfterAdvance();
        }
        return;
      }
      if (step.id === 'buy_time_bomb' && state.chapterState && state.chapterState.timeBombArmed) {
        tutorialAdvanceTo('second_strike');
        tutorialRefreshAfterAdvance();
        return;
      }
      if (step.id === 'last_wave') {
        var n = PROG.countZombies(state.board);
        if (n > 0) {
          var extra = '（场上还剩 ' + n + ' 只僵尸）';
          if (TUT.boxExtra !== extra) {
            TUT.boxExtra = extra;
            tutorialUpdateBox();
          }
        }
        return;
      }
    }

    // 攻击前的教程钩子：第 4 关连击第二步前生成 f4 / g2 / h4 的伏兵
    function tutorialBeforeAttack(step) {
      if (!step || !tutorialActive()) return;
      if (state.level === 4 && step.id === 'chain_d3' && !TUT.group2Spawned) {
        TUT.group2Spawned = true;
        ST.spawnTrainingWave(state, D.TRAINING.waves.l4Group2);
      }
    }

    // 攻击后的教程钩子：第 5 关第一击后模拟「时间暂停」，让玩家先买时空爆弹再补第二击
    function tutorialAfterAttack(step, res) {
      if (!step || !tutorialActive()) return false;
      if (state.level === 5 && step.id === 'strike_queen') {
        state.phase = PHASE.PLAYER_TURN;
        state.playerActed = false;
        state.result = null;
        ui.locked = false;
        tutorialAdvanceTo('buy_time_bomb');
        setMessage('僵尸后还剩 2 血！通常这回合结束后它就会反击打死 e2 的车——训练官替你按下了「时间暂停」：僵尸暂停一回合，你可以连续行动两次。', 'warn');
        refreshAll();
        return true;
      }
      return false;
    }

    function tutorialFail(reason) {
      if (!state) return;
      TUT.active = false;
      TUT.steps = null;
      TUT.tipHandler = null;
      TUT.retrySnapshot = null;
      tutorialHideBox();
      lastTapInfo = null;
      if (ui) {
        ui.locked = true;
        ui.transitioning = true;
        tutorialClearModes();
        clearSelection();
      }
      refreshAll();
      sfx('lose');
      setMessage('训练失败：' + reason, 'error');
      var wrap = UI.el('div', 'result-body');
      wrap.appendChild(UI.el('p', 'result-sub', '训练失败：' + reason));
      wrap.appendChild(UI.el('p', 'panel-sub', state.level === 1
        ? '本关要求先选择【王】，再把王放到 e1。失败后必须重新开始本关。'
        : '本关是脚本教学，失败后请从能量豆调整站位开始重做。'));
      var row = UI.el('div', 'modal-actions');
      var btn = UI.el('button', 'btn primary', '重新开始本关');
      btn.type = 'button';
      btn.addEventListener('click', function () {
        UI.closeModal();
        restartTutorialLevel();
      });
      row.appendChild(btn);
      wrap.appendChild(row);
      UI.openModal(wrap, { title: '训练失败', dismissible: false, wide: true });
    }

    // 第 2 关攻击步骤失败：回滚到本步骤开始时的快照，只重来这一步
    function tutorialAttackFail(step) {
      if (!state || !TUT.retrySnapshot) return;
      var reason = (step && step.failText) || '这一击没有按训练要求完成。';
      actionToken += 1;
      STORE.applySaveData(state, JSON.parse(JSON.stringify(TUT.retrySnapshot)));
      lastTapInfo = null;
      if (ui) {
        ui.locked = true;
        ui.transitioning = true;
        tutorialClearModes();
        clearSelection();
      }
      tutorialHideBox();
      refreshAll();
      sfx('lose');
      setMessage('训练失败：' + reason, 'error');
      var wrap = UI.el('div', 'result-body');
      wrap.appendChild(UI.el('p', 'result-sub', '训练失败：' + reason));
      wrap.appendChild(UI.el('p', 'panel-sub', (step && step.retryText) ||
        '本关不用从头开始，重来这一步即可。'));
      var row = UI.el('div', 'modal-actions');
      var btn = UI.el('button', 'btn primary', '重来这一步');
      btn.type = 'button';
      btn.addEventListener('click', function () {
        UI.closeModal();
        retryTutorialStep();
      });
      row.appendChild(btn);
      wrap.appendChild(row);
      UI.openModal(wrap, { title: '训练失败', dismissible: false, wide: true });
    }

    function retryTutorialStep() {
      if (!state || !tutorialActive()) return;
      actionToken += 1;
      lastTapInfo = null;
      if (ui) {
        ui.locked = false;
        ui.transitioning = false;
      }
      UI.closeModal();
      tutorialApplyStep();
      refreshAll();
      setMessage('训练官：重来这一步，按浮窗提示操作。', 'info');
      sfx('turn');
    }

    function restartTutorialLevel() {
      if (!state || state.chapter !== 0) return;
      startTrainingLevel(state.level === 2 ? 2 : 1);
    }

    function tutorialPlace(species, cell) {
      if (!state || state.phase !== PHASE.PLACEMENT) return false;
      if (B.getCell(state.board, cell.row, cell.col)) {
        sfx('error');
        setMessage('这一格已经有棋子了。', 'warn');
        return false;
      }
      if (species === KIND.KING) {
        ST.placeKing(state, cell.row, cell.col);
        var spawned = ST.spawnTrainingZombies(state);
        sfx('plant');
        setMessage('王已就位 e1，' + spawned.length + ' 只僵尸从上方出现。', 'success');
      } else {
        B.setCell(state.board, cell.row, cell.col, B.createPiece({
          kind: species,
          row: cell.row,
          col: cell.col,
          chapter: 1
        }));
        sfx('plant');
        setMessage('【' + UI.kindLabel(species) + '】已放到 ' + tutorialCellName(cell) + '。', 'success');
      }
      pushFx({ type: 'ring', row: cell.row, col: cell.col, color: '#8fd14f' });
      if (TUT.index + 1 < TUT.steps.length) tutorialSetIndex(TUT.index + 1);
      refreshAll();
      return true;
    }

    function tutorialSpeciesTap(kind) {
      var step = tutorialStep();
      if (!step) return;
      if (state.level === 2) {
        tutorialSpeciesTap2(kind, step);
        return;
      }
      if (state.level >= 3) {
        tutorialSpeciesTapAdv(kind, step);
        return;
      }
      if (step.mode === 'select') {
        if (kind === step.species) {
          sfx('click');
          if (TUT.index + 1 < TUT.steps.length) tutorialSetIndex(TUT.index + 1);
          var next = tutorialStep();
          if (next && next.mode === 'place') {
            setMessage('训练官：把【' + UI.kindLabel(kind) + '】放到 ' + tutorialCellName(next.cell) + '。', 'info');
          }
          refreshAll();
          return;
        }
        if (step.id === 'select_king') {
          tutorialFail('第一步必须先选择【王】。');
          return;
        }
        sfx('error');
        setMessage('训练官：请先点击【' + UI.kindLabel(step.species) + '】。', 'warn');
        return;
      }
      if (step.mode === 'place') {
        setMessage('训练官：请在 ' + tutorialCellName(step.cell) + ' 放置【' +
          UI.kindLabel(step.species) + '】。', 'info');
        return;
      }
      setMessage('训练官：现在请按浮窗提示操作。', 'info');
    }

    function tutorialSpeciesTap2(kind, step) {
      if (step.mode === 'potion') {
        if (kind !== step.species) {
          sfx('error');
          setMessage('训练官：这一瓶药水请给【' + UI.kindLabel(step.species) + '】。', 'warn');
          return;
        }
        if (ui.mode !== 'POTION_KIND') {
          sfx('error');
          setMessage('训练官：先点道具栏里的【药水】，再点【' +
            UI.kindLabel(step.species) + '】的兵种卡。', 'warn');
          return;
        }
        applyPotionTo(kind);
        return;
      }
      if (step.mode === 'layout') {
        setMessage('训练官：请在棋盘上把【' + UI.kindLabel(step.species) + '】移到 ' +
          tutorialCellName(step.cell) + '。', 'info');
        return;
      }
      if (step.mode === 'shovel') {
        setMessage('训练官：先点道具栏的【铲子】，再点 ' + tutorialCellName(step.cell) +
          ' 的【' + UI.kindLabel(step.species) + '】。', 'info');
        return;
      }
      setMessage('训练官：现在请按浮窗提示操作。', 'info');
    }

    // 第 3-5 关兵种卡点击：购买升级能量（第 4 关）/ 药水满级或点卡买能量（第 3 关）/ 装填种植
    function tutorialSpeciesTapAdv(kind, step) {
      var label = UI.kindLabel(kind);
      function sayErr(msg) { sfx('error'); setMessage(msg, 'warn'); }
      if (step.mode === 'energy' || step.mode === 'upgrade') {
        if (step.mode === 'upgrade' && ui.mode === 'POTION_KIND') {
          if (kind !== step.species) {
            sayErr('训练官：这一瓶药水请给【' + UI.kindLabel(step.species) + '】。');
            return;
          }
          applyPotionTo(kind);
          return;
        }
        if (kind !== step.species) {
          sayErr('训练官：本步骤请点击【' + UI.kindLabel(step.species) + '】的兵种卡。');
          return;
        }
        var cfg = specOf(kind);
        var lv = state.species.level[kind];
        var max = cfg.maxLevel;
        if (lv >= max) {
          sayErr('【' + label + '】已经是满级了。');
          return;
        }
        if (ui.energyConfirmKind !== kind) {
          ui.energyConfirmKind = kind;
          ui.mode = 'IDLE';
          ui.pendingKind = null;
          ui.placeHints = [];
          clearSelection();
          sfx('click');
          TUT.energyClicks += 1;
          var need = cfg.upgradeEnergy[lv - 1];
          var left = Math.max(0, need - state.species.energy[kind]);
          setMessage('再点【' + label + '】开始花金币购买升级能量（每点 1 下 100 金 = 1 能量，升到 Lv' + (lv + 1) + ' 还差 ' + left + ' 点）。', 'info');
          if (tutorialStep() === step) TUT.boxExtra = '（已点击 ' + TUT.energyClicks + ' 次）';
          refreshAll();
          if (tutorialStep() === step) tutorialUpdateBox();
          return;
        }
        var price;
        var leveled = false;
        try {
          price = U.buyEnergy(state.species, state, kind);
          sfx('buy');
          var newLv = state.species.level[kind];
          leveled = newLv > lv;
          if (newLv >= max) ui.energyConfirmKind = null;
          setMessage('获得 1 能量：' + label + (leveled ? '（升到 Lv' + newLv + '！）' : '') + '（-' + price + ' 金币）', 'success');
        } catch (err) {
          sfx('error');
          setMessage(UI.reasonText(err), 'error');
        }
        TUT.energyClicks += 1;
        if (tutorialStep() === step) TUT.boxExtra = '（已点击 ' + TUT.energyClicks + ' 次）';
        refreshAll();
        if (tutorialStep() === step) tutorialUpdateBox();
        return;
      }
      if (step.mode === 'plant' || step.mode === 'place_piece') {
        if (kind !== step.species) {
          sayErr('训练官：本步骤请种【' + UI.kindLabel(step.species) + '】。');
          return;
        }
        if (state.phase === PHASE.PLAYER_TURN && state.playerActed) {
          setMessage('本回合已经行动过了。', 'info');
          return;
        }
        var cells = step.cells
          ? step.cells.filter(function (c) { return !B.getCell(state.board, c.row, c.col); })
          : [step.cell];
        if (!cells.length) return;
        ui.energyConfirmKind = null;
        ui.mode = 'PLACE_PLANT';
        ui.pendingKind = kind;
        ui.placeHints = cells;
        clearSelection();
        sfx('click');
        setMessage('【' + label + '】已装填：点击绿格种植（' + cells.map(tutorialCellName).join(' / ') + '，每个 ' + specOf(kind).cost + ' 金）。', 'info');
        refreshAll();
        return;
      }
      setMessage('训练官：现在请按浮窗提示操作。', 'info');
    }

    function tutorialAttackAllowed(attacker, targets) {
      var step = tutorialStep();
      if (state.level === 2) {
        if (!step || step.mode !== 'attack' || !targets || !targets.length) return false;
        return targets.every(function (t) { return tutorialIsTarget(t, step); });
      }
      if (state.level === 3) {
        if (!step || step.mode !== 'march' || !targets || targets.length !== 1) return false;
        return !!attacker && attacker.owner === D.OWNER.PLANT && attacker.kind === KIND.PAWN;
      }
      if (state.level >= 4) {
        if (!step || (step.mode !== 'strike' && step.mode !== 'chain') || !targets || targets.length !== 1) return false;
        if (!attacker || attacker.owner !== D.OWNER.PLANT || attacker.kind !== step.attackerKind) return false;
        return targets[0].row === step.cell.row && targets[0].col === step.cell.col;
      }
      if (!step || !step.cell || !targets || targets.length !== 1) return false;
      if (targets[0].row !== step.cell.row || targets[0].col !== step.cell.col) return false;
      if (step.mode === 'drag') {
        return !!attacker && attacker.kind === step.fromKind &&
          attacker.row === step.from.row && attacker.col === step.from.col;
      }
      return step.mode === 'dblclick' || step.mode === 'any';
    }

    function tutorialBlockedAttack() {
      var step = tutorialStep();
      if (!step) return;
      sfx('error');
      if (state.level === 2 && step.mode === 'attack' && step.cells) {
        setMessage('训练官：按住【' + UI.kindLabel(step.attackerKind) + '】拖到 ' +
          step.cells.map(tutorialCellName).join(' / ') + ' 的僵尸上。', 'warn');
        return;
      }
      if (state.level === 3 && step.mode === 'march') {
        setMessage('训练官：本关只能操控己方【兵】：点兵再点红格僵尸，或把兵拖到僵尸上。', 'warn');
        return;
      }
      if (state.level >= 4 && (step.mode === 'strike' || step.mode === 'chain')) {
        setMessage('训练官：现在只能用【' + UI.kindLabel(step.attackerKind) + '】攻击 ' +
          tutorialCellName(step.cell) + ' 的僵尸。', 'warn');
        return;
      }
      if (step.mode === 'drag') {
        setMessage('训练官：本关请拖动【车】到 ' + tutorialCellName(step.cell) + ' 的僵尸上。', 'warn');
        return;
      }
      setMessage('训练官：现在只能攻击 ' + tutorialCellName(step.cell) + ' 的僵尸。', 'warn');
    }

    function tutorialHandleTap(sq, dbl) {
      var step = tutorialStep();
      if (!step) return true;
      if (state.level === 2) {
        tutorialHandleTap2(sq, dbl, step);
        return true;
      }
      if (state.level >= 3) {
        tutorialHandleTapAdv(sq, dbl, step);
        return true;
      }
      var cell = B.getCell(state.board, sq.row, sq.col);
      if (step.mode === 'select') {
        setMessage('训练官：先在兵种栏点击【' + UI.kindLabel(step.species) + '】。', 'info');
        return true;
      }
      if (step.mode === 'place') {
        if (tutorialIsTarget(sq, step)) {
          tutorialPlace(step.species, step.cell);
          return true;
        }
        if (step.species === KIND.KING) {
          tutorialFail('王必须放到 e1。');
          return true;
        }
        sfx('error');
        setMessage('训练官：请把【' + UI.kindLabel(step.species) + '】放到 ' +
          tutorialCellName(step.cell) + '。', 'warn');
        return true;
      }
      if (step.mode === 'drag') {
        setMessage('训练官：按住【车】拖到 ' + tutorialCellName(step.cell) + ' 的僵尸上松开。', 'info');
        return true;
      }
      if (step.mode === 'dblclick') {
        if (dbl && tutorialIsTarget(sq, step)) {
          if (state.phase !== PHASE.PLAYER_TURN) {
            setMessage('等僵尸行动结束再攻击。', 'info');
            return true;
          }
          tryAutoAttackZombie(sq);
          return true;
        }
        if (dbl) sfx('error');
        setMessage('训练官：双击 ' + tutorialCellName(step.cell) + ' 的僵尸。', 'info');
        return true;
      }
      if (step.mode === 'any') {
        var target = { row: step.cell.row, col: step.cell.col };
        if (dbl && tutorialIsTarget(sq, step)) {
          if (ui.selected) {
            var pickedAtk = B.getCell(state.board, ui.selected.row, ui.selected.col);
            if (pickedAtk) {
              fireAttack(pickedAtk, [target]);
              return true;
            }
          }
          if (tryAutoAttackZombie(sq)) return true;
        }
        if (tutorialIsTarget(sq, step)) {
          if (ui.selected) {
            var atk = B.getCell(state.board, ui.selected.row, ui.selected.col);
            if (atk) {
              fireAttack(atk, [target]);
              return true;
            }
          }
          setMessage('训练官：双击僵尸，或先点击能打到它的植物再点它。', 'info');
          return true;
        }
        if (cell && cell.owner === D.OWNER.PLANT) {
          if (cell.kind === KIND.KING) {
            setMessage('王不能攻击。', 'info');
            return true;
          }
          var reach = R.playerAttackTargets(cell, state.board,
            state.species.level[cell.kind], chapterOf());
          if (!inList(reach, target)) {
            sfx('error');
            setMessage('这个植物打不到 ' + tutorialCellName(target) + ' 的僵尸。', 'warn');
            return true;
          }
          ui.mode = 'IDLE';
          ui.selected = { row: cell.row, col: cell.col };
          ui.picked = [];
          ui.attackTargets = [target];
          ui.moveHints = [];
          sfx('click2');
          setMessage('已选中【' + UI.kindLabel(cell.kind) + '】：点 ' +
            tutorialCellName(target) + ' 或双击僵尸开火。', 'info');
          refreshAll();
          return true;
        }
        if (ui.selected) clearSelection();
        setMessage('训练官：选中能打到 ' + tutorialCellName(target) + ' 的植物，或双击僵尸。', 'info');
        return true;
      }
      if (step.mode === 'wait') {
        setMessage('僵尸行动中……', 'info');
        return true;
      }
      if (step.mode === 'tip') {
        setMessage('点训练官文字框里的「完成训练」。', 'info');
        return true;
      }
      return true;
    }

    function tutorialHandleTap2(sq, dbl, step) {
      var cell = B.getCell(state.board, sq.row, sq.col);
      if (step.mode === 'bean') {
        setMessage('训练官：按住能量豆，拖到棋盘任意格上松开。', 'info');
        return;
      }
      if (step.mode === 'layout') {
        if (ui.layoutPick) {
          if (tutorialIsTarget(sq, step)) {
            handleCellClick(sq);
            return;
          }
          if (sq.row === step.from.row && sq.col === step.from.col) {
            handleCellClick(sq);
            return;
          }
          sfx('error');
          setMessage('训练官：请把【' + UI.kindLabel(step.species) + '】移到 ' +
            tutorialCellName(step.cell) + '。', 'warn');
          return;
        }
        if (cell && cell.owner === D.OWNER.PLANT && cell.kind === step.species &&
            sq.row === step.from.row && sq.col === step.from.col) {
          handleCellClick(sq);
          return;
        }
        sfx('error');
        setMessage('训练官：先点 ' + tutorialCellName(step.from) + ' 的【' +
          UI.kindLabel(step.species) + '】，再点 ' + tutorialCellName(step.cell) + '。', 'warn');
        return;
      }
      if (step.mode === 'shovel') {
        if (sq.row === step.cell.row && sq.col === step.cell.col) {
          if (ui.mode === 'SHOVEL') tryShovel(sq);
          else {
            sfx('error');
            setMessage('训练官：先点道具栏的【铲子】，再点这株植物。', 'warn');
          }
          return;
        }
        sfx('error');
        setMessage('训练官：本课请铲除 ' + tutorialCellName(step.cell) + ' 的【' +
          UI.kindLabel(step.species) + '】。', 'warn');
        return;
      }
      if (step.mode === 'potion') {
        sfx('error');
        setMessage('训练官：先点道具栏的【药水】，再点【' +
          UI.kindLabel(step.species) + '】的兵种卡。', 'warn');
        return;
      }
      if (step.mode === 'attack') {
        if (tutorialIsTarget(sq, step)) {
          if (dbl) {
            tryAutoAttackZombie(sq);
            return;
          }
          if (ui.selected) {
            handleCellClick(sq);
            return;
          }
          setMessage('训练官：按住【' + UI.kindLabel(step.attackerKind) +
            '】拖到目标兵身上（也可以先点它再点目标）。', 'info');
          return;
        }
        if (cell && cell.owner === D.OWNER.PLANT) {
          handleCellClick(sq);
          return;
        }
        sfx('error');
        setMessage('训练官：请攻击 ' + step.cells.map(tutorialCellName).join(' / ') + ' 的僵尸。', 'warn');
        return;
      }
      if (step.mode === 'start') {
        setMessage('训练官：点「开战」让僵尸先行动一步。', 'info');
        return;
      }
      if (step.mode === 'wait') {
        setMessage('僵尸行动中……', 'info');
        return;
      }
      if (step.mode === 'tip') {
        setMessage('点训练官文字框里的「完成训练」。', 'info');
      }
    }

    // 第 3-5 关棋盘点击：按当前步骤只放行教学允许的操作
    function tutorialHandleTapAdv(sq, dbl, step) {
      var cell = B.getCell(state.board, sq.row, sq.col);
      var pendingY = ui.mode === 'CART' || ui.mode === 'SHOVEL';
      if (pendingY) {
        handleCellClick(sq);
        return;
      }
      if (step.mode === 'march') {
        if (ui.mode === 'PROMOTION_PICK') {
          handleCellClick(sq);
          return;
        }
        if (state.phase !== PHASE.PLAYER_TURN || state.playerActed) {
          setMessage(state.phase === PHASE.ZOMBIE_TURN ? '僵尸行动中……' : '本回合已经行动过了。', 'info');
          return;
        }
        if (dbl) {
          if (cell && cell.owner === D.OWNER.ZOMBIE) {
            tutorialPawnAutoAttack(sq);
            return;
          }
          setMessage('训练官：双击僵尸，会自动选一个能打它的【兵】开火。', 'info');
          return;
        }
        if (cell && cell.owner === D.OWNER.PLANT && cell.kind !== KIND.PAWN) {
          sfx('error');
          setMessage('训练官：本关只能操控己方【兵】：点兵再点蓝点前进、点红格僵尸攻击。', 'warn');
          return;
        }
        if (ui.selected && cell && cell.owner === D.OWNER.ZOMBIE && inList(ui.attackTargets, sq)) {
          var pawnAtk = B.getCell(state.board, ui.selected.row, ui.selected.col);
          if (pawnAtk) {
            fireAttack(pawnAtk, [{ row: sq.row, col: sq.col }]);
            return;
          }
        }
        handlePlayerClick(sq, cell);
        return;
      }
      if (step.mode === 'promote') {
        handleCellClick(sq);
        return;
      }
      if (step.mode === 'strike' || step.mode === 'chain') {
        var who = UI.kindLabel(step.attackerKind);
        var where = tutorialCellName(step.cell);
        if (state.phase !== PHASE.PLAYER_TURN || state.playerActed) {
          setMessage(state.phase === PHASE.ZOMBIE_TURN ? '僵尸行动中……' : '本回合已经行动过了。', 'info');
          return;
        }
        if (dbl && tutorialIsTarget(sq, step)) {
          tryAutoAttackZombie(sq);
          return;
        }
        if (cell && cell.owner === D.OWNER.PLANT) {
          if (cell.kind === step.attackerKind) {
            handlePlayerClick(sq, cell);
          } else {
            sfx('error');
            setMessage('训练官：请用【' + who + '】攻击 ' + where + ' 的僵尸。', 'warn');
          }
          return;
        }
        if (tutorialIsTarget(sq, step)) {
          if (ui.selected) {
            handlePlayerClick(sq, cell);
          } else {
            setMessage('训练官：先点己方【' + who + '】，再点 ' + where + ' 的僵尸（或直接双击目标）。', 'info');
          }
          return;
        }
        if (ui.selected) {
          clearSelection();
          refreshAll();
        }
        sfx('error');
        setMessage('训练官：现在只能用【' + who + '】攻击 ' + where + ' 的僵尸。', 'warn');
        return;
      }
      if (step.mode === 'plant' || step.mode === 'place_piece') {
        if (tutorialIsTarget(sq, step) && !cell) {
          handleCellClick(sq);
          return;
        }
        sfx('error');
        setMessage('训练官：请把【' + UI.kindLabel(step.species) + '】放到 ' +
          (step.cells ? step.cells.map(tutorialCellName).join(' / ') : tutorialCellName(step.cell)) + '。', 'warn');
        return;
      }
      if (step.mode === 'shovel') {
        if (sq.row === step.cell.row && sq.col === step.cell.col) {
          if (ui.mode === 'SHOVEL') tryShovel(sq);
          else {
            sfx('error');
            setMessage('训练官：先点道具栏的【铲子】，再点这株植物。', 'warn');
          }
          return;
        }
        sfx('error');
        setMessage('训练官：本课请铲除 ' + tutorialCellName(step.cell) + ' 的【' +
          UI.kindLabel(step.species) + '】。', 'warn');
        return;
      }
      if (step.mode === 'ack' || step.mode === 'tip') {
        setMessage('训练官：点文字框里的「' + (step.button || (step.mode === 'ack' ? '继续' : '完成训练')) + '」。', 'info');
        return;
      }
      if (step.mode === 'upgrade' && ui.mode === 'POTION_KIND') {
        setMessage('训练官：点击【' + UI.kindLabel(step.species) + '】的兵种卡使用药水，或直接点兵种卡买能量。', 'info');
        return;
      }
      if (step.mode === 'energy' || step.mode === 'upgrade') {
        setMessage('训练官：请在兵种栏点击【' + UI.kindLabel(step.species) + '】的兵种卡。', 'info');
        return;
      }
      setMessage('训练官：现在请按浮窗提示操作。', 'info');
    }

    // 第 3 关双击自动攻击：只用己方兵开火
    function tutorialPawnAutoAttack(sq) {
      if (!state || state.phase !== PHASE.PLAYER_TURN || state.playerActed || ui.locked || ui.transitioning) return;
      var target = { row: sq.row, col: sq.col };
      var victim = B.getCell(state.board, sq.row, sq.col);
      if (!victim || victim.owner !== D.OWNER.ZOMBIE) return;
      var best = null;
      var bestScore = -1;
      var chapter = chapterOf();
      B.listPieces(state.board).forEach(function (p) {
        if (p.owner !== D.OWNER.PLANT || p.kind !== KIND.PAWN) return;
        var reach = R.playerAttackTargets(p, state.board, state.species.level[p.kind], chapter);
        if (!inList(reach, target)) return;
        var dmg = C.plantAttackAt(p.kind, state.species.level[p.kind], chapter);
        if (dmg > bestScore) { best = p; bestScore = dmg; }
      });
      if (!best) {
        sfx('error');
        setMessage('训练官：现在没有己方【兵】能打到 ' + tutorialCellName(target) + '。', 'warn');
        return;
      }
      clearSelection();
      fireAttack(best, [target]);
    }

    function tutorialCompleteLesson() {
      if (!state || state.chapter !== 0 || !TUT.active) return;
      var level = state.level;
      if (level < 1 || level > D.TRAINING.days) return;
      if (state.phase !== PHASE.WON) {
        if (level < 3) return;
        state.phase = PHASE.WON;
        state.result = 'WAVE_CLEARED';
      }
      var lesson = D.trainingLevel(level);
      TUT.active = false;
      TUT.steps = null;
      TUT.tipHandler = null;
      TUT.tipPending = null;
      TUT.retrySnapshot = null;
      tutorialHideBox();
      saveToBoundSlot();
      ui.transitioning = true;
      ui.locked = true;
      setMessage('训练 ' + level + '/5 完成：' + lesson.title + '！', 'success');
      refreshAll();
      openTrainingLessonModal(lesson);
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
      if (tutorialActive()) return tutorialShopAllowed();
      if (!R.findKing(state.board)) return false;
      return state.phase === PHASE.PLACEMENT || state.phase === PHASE.PLAYER_TURN;
    }

    function activeChain() {
      return state ? PROG.getKnightChain(state) : null;
    }

    function isChainKnight(piece) {
      var chain = activeChain();
      return !!chain && !!piece && piece.row === chain.row && piece.col === chain.col &&
        piece.kind === KIND.KNIGHT && piece.owner === D.OWNER.PLANT;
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
      if (ui.mode === 'TRAP' || (ui.dragItem && ui.dragItem.id === 'TRAP')) {
        return { row: hover.row, col: hover.col, kind: 'TRAP', glyph: GHOST_GLYPH.TRAP, valid: !cell };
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
          !SH.trapAt(state, hover.row, hover.col) &&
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

    var GHOST_GLYPH = { CART: '☄', SHOVEL: '⛏', POTION_KIND: '✚', STEEL_ARM: '⛨', QUEEN_BARRAGE: '✹', TRAP: '⌗' };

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
        if (ui.dragItem.id === 'STEEL_ARM') return '⛨';
        if (ui.dragItem.id === 'QUEEN_BARRAGE') return '✹';
        if (ui.dragItem.id === 'TRAP') return GHOST_GLYPH.TRAP;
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
        chapter: chapterOf(),
        trap: state.chapterState && state.chapterState.trap,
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
      applyChapterTheme();
      if (state && audio && audio.startBgm) audio.startBgm(state.chapter);
      renderer.resize();
      if (!rafId) rafId = global.requestAnimationFrame(frame);
      updateSoundBtn();
      if (tutorialActive()) tutorialShowBox(tutorialStep());
    }

    function hide() {
      if (screen) screen.classList.remove('active');
      screen && screen.classList.remove('ch2');
      tutorialHideBox();
      if (rafId) {
        global.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      replay.skip();
      if (audio && audio.stopBgm) audio.stopBgm();
      actionToken += 1;
      ui.hover = null;
      ui.pointer = null;
      if (cursorGhostEl) cursorGhostEl.classList.add('hidden');
    }

    // —— 存档辅助 ——
    function saveMetaSafe() { STORE.saveMeta(meta); }

    function saveToBoundSlot() {
      if (!state || !runSlot) return false;
      return STORE.saveGameToSlot(runSlot.chapter, runSlot.slot, state, {
        debugUsed: ui ? ui.debugUsed : false,
        levelStarts: runLevelStarts
      });
    }

    function recordCurrentLevelStart() {
      if (!state || !runSlot) return;
      runLevelStarts = STORE.recordLevelStart(runLevelStarts, state);
    }

    function autoSaveIfPossible() {
      if (!state || !ui) return;
      if (tutorialActive()) return;
      if (state.phase !== PHASE.PLACEMENT && state.phase !== PHASE.PLAYER_TURN) return;
      if (!R.findKing(state.board)) return;
      saveToBoundSlot();
    }

    function maybeSaveOnExit() {
      if (!state || !ui) return;
      if (tutorialActive()) return;
      if (!R.findKing(state.board)) return;
      // 只在布阵期落盘：波中残局可能是必败态，写入会覆盖可用的开波存档
      if (state.phase === PHASE.PLACEMENT) {
        saveToBoundSlot();
      }
    }

    // —— 开始 / 恢复 ——
    // 训练场：选关直入（不读写存档槽），按「刚进关」条目重建局面
    function startTrainingLevel(level) {
      var n = Math.floor(Number(level));
      if (!(n >= 1 && n <= D.TRAINING.days)) n = 1;
      actionToken += 1;
      tutorialStop();
      meta = STORE.loadMeta();
      if (!state || state.chapter !== 0) {
        state = ST.createGameState({ chapter: 0, level: 1 });
      }
      runSlot = null;
      runLevelStarts = {};
      ST.applyTrainingEntry(state, n);
      if (n >= 4) ST.clearTrainingPlants(state);
      resetUi();
      applyChapterTheme();
      UI.closeModal();
      var lesson = D.trainingLevel(n);
      setMessage('训练场 · 第 ' + n + '/' + D.TRAINING.days + ' 关「' + lesson.title + '」：' + lesson.hint, 'info');
      if (audio && audio.startBgm) audio.startBgm(0);
      var story = D.STORY && D.STORY[0];
      if (n === 1 && story && story.opening) {
        refreshAll();
        openStoryModal(story.opening, '开始训练', tutorialStart);
        return;
      }
      tutorialStart();
      sfx('turn');
    }

    function startNewRun(chapter, slot) {
      var chapterId = chapter === 0 ? 0 : (chapter || 1);
      if (chapterId === 0) {
        startTrainingLevel(1);
        return;
      }
      actionToken += 1;
      tutorialStop();
      meta = STORE.loadMeta();
      state = ST.createGameState({ chapter: chapterId, level: 1 });
      runSlot = { chapter: chapterId, slot: slot || 1 };
      runLevelStarts = {};
      recordCurrentLevelStart();
      resetUi();
      applyChapterTheme();
      setMessage('新存档：第 1 天，点击白方 1-4 行空格放置你的王（右上角「教程」可查看玩法）。', 'info');
      UI.closeModal();
      saveToBoundSlot();
      refreshAll();
      var story = D.STORY && D.STORY[state.chapter];
      if (story && story.opening) {
        openStoryModal(story.opening, '进入第 1 天', null);
      }
    }

    // 剧情弹窗：零素材文字演出，多段以换行呈现
    function openStoryModal(text, buttonLabel, onContinue) {
      var wrap = UI.el('div', 'story-body' + (chapterOf() === 2 ? ' ch2' : ''));
      wrap.appendChild(UI.el('div', 'story-rule'));
      var body = UI.el('p', 'story-text');
      body.textContent = text;
      wrap.appendChild(body);
      wrap.appendChild(UI.el('div', 'story-rule'));
      var row = UI.el('div', 'modal-actions');
      var btn = UI.el('button', 'btn primary', buttonLabel || '继续');
      btn.type = 'button';
      btn.addEventListener('click', function () {
        UI.closeModal();
        if (onContinue) onContinue();
      });
      row.appendChild(btn);
      wrap.appendChild(row);
      UI.openModal(wrap, {
        title: chapterTitle(),
        dismissible: false,
        wide: true
      });
    }

    function resume(data, chapter, slot) {
      var chapterId = chapter === 0 ? 0 : (chapter || 1);
      if (chapterId === 0) {
        startTrainingLevel(data && data.level ? data.level : 1);
        return;
      }
      actionToken += 1;
      tutorialStop();
      state = ST.createGameState({ chapter: chapterId, level: 1 });
      STORE.applySaveData(state, data);
      runSlot = { chapter: chapterId, slot: slot || 1 };
      runLevelStarts = JSON.parse(JSON.stringify(data.levelStarts || {}));
      resetUi();
      ui.debugUsed = !!data.debugUsed;
      ui.debugOn = !!data.debugUsed;
      applyChapterTheme();
      UI.closeModal();
      normalizeAfterLoad();
      refreshAll();
    }

    function resetRun() {
      if (!state) return;
      if (isTraining()) {
        startTrainingLevel(1);
        return;
      }
      actionToken += 1;
      tutorialStop();
      ST.resetGameState(state);
      runLevelStarts = {};
      recordCurrentLevelStart();
      resetUi();
      UI.closeModal();
      applyChapterTheme();
      if (audio && audio.startBgm) audio.startBgm(state.chapter);
      setMessage('已在存档槽 ' + (runSlot ? runSlot.slot : '-') + ' 重新开始：点击白方 1-4 行空格放置你的王。', 'info');
      saveToBoundSlot();
      sfx('turn');
      refreshAll();
    }

    function normalizeAfterLoad() {
      var king = R.findKing(state.board);
      if (state.result === 'LOST' || state.phase === PHASE.LOST) {
        ui.locked = true;
        setMessage(isTraining()
          ? '王被击倒……训练第 ' + state.level + ' 关失守。'
          : '王被击倒……第 ' + state.level + ' 天失守。', 'error');
        showResult();
        return;
      }
      if (isTraining() && (state.result === 'WON' || state.phase === PHASE.WON)) {
        ui.locked = true;
        if (state.level >= D.TRAINING.days) showTrainingResult();
        else handleWaveCleared();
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
      tutorialSync();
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
      var chapter = chapterOf();
      var chain = activeChain();
      B.listPieces(state.board).forEach(function (p) {
        if (p.owner !== D.OWNER.PLANT) return;
        if (p.kind === KIND.KING && chapter !== 2) return;
        if (chain && (p.row !== chain.row || p.col !== chain.col)) return;
        var lvl = state.species.level[p.kind];
        R.playerAttackTargets(p, state.board, lvl, chapter).forEach(function (t) {
          var key = t.row + ',' + t.col;
          if (seen[key]) return;
          var cell = B.getCell(state.board, t.row, t.col);
          if (cell && cell.owner === D.OWNER.ZOMBIE) {
            seen[key] = 1;
            out.push({ row: t.row, col: t.col });
          }
        });
      });
      if (tutorialActive()) {
        var tStep = tutorialStep();
        if (!tStep) return [];
        if (state.level === 2) {
          if (tStep.mode !== 'attack' || !tStep.cells) return [];
          return tStep.cells.filter(function (cell) {
            var zc = B.getCell(state.board, cell.row, cell.col);
            return !!zc && zc.owner === D.OWNER.ZOMBIE;
          });
        }
        if (state.level === 3) {
          if (tStep.mode !== 'march') return [];
          return out;
        }
        if (state.level >= 4) {
          if (tStep.mode !== 'strike' && tStep.mode !== 'chain') return [];
          var tc4 = B.getCell(state.board, tStep.cell.row, tStep.cell.col);
          return tc4 && tc4.owner === D.OWNER.ZOMBIE ? [{ row: tStep.cell.row, col: tStep.cell.col }] : [];
        }
        if (!tStep.cell) return [];
        if (tStep.mode !== 'drag' && tStep.mode !== 'dblclick' && tStep.mode !== 'any') return [];
        var tc = B.getCell(state.board, tStep.cell.row, tStep.cell.col);
        return tc && tc.owner === D.OWNER.ZOMBIE ? [{ row: tStep.cell.row, col: tStep.cell.col }] : [];
      }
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
      hudEl.appendChild(chip('金币', goldDisplay ? goldDisplay.value : state.gold, 'gold'));
      hudEl.appendChild(chip(isTraining() ? '训练' : '天', state.level + '/' + D.totalLevels(state.chapter)));
      hudEl.appendChild(chip('僵尸', PROG.countZombies(state.board)));
      if (chapterOf() === 2 && state.level === 20) {
        var boss = BOSS.findBoss(state.board);
        var bossState = state.chapterState && state.chapterState.boss;
        if (boss) {
          hudEl.appendChild(chip('船长', fmtHp(boss.hp) + '/' + fmtHp(boss.maxHp), 'boss'));
          if (bossState) hudEl.appendChild(chip('召唤', bossState.wavesSummoned + '/' + D.CH2_ECONOMY.BOSS_SUMMON_WAVES, 'boss'));
        } else if (bossState && bossState.transformed) {
          hudEl.appendChild(chip('船长', '已变身', 'boss'));
        }
      }
      if (ui.debugOn) hudEl.appendChild(chip('调试', 'ON', 'debug'));
    }

    // —— 兵种卡（2 行 × 3：兵马象车后王） ——
    var SPECIES_ORDER = [KIND.PAWN, KIND.KNIGHT, KIND.BISHOP, KIND.ROOK, KIND.QUEEN, KIND.KING];

    function refreshSpecies() {
      if (!speciesBar) return;
      UI.clear(speciesBar);
      var chapter = chapterOf();
      var tutStep = tutorialActive() ? tutorialStep() : null;
      SPECIES_ORDER.forEach(function (kind) {
        var tile = UI.el('div', 'species-tile');
        tile.dataset.kind = kind;
        if (tutStep && tutStep.species === kind &&
            (tutStep.mode === 'select' || tutStep.mode === 'energy' || tutStep.mode === 'upgrade' ||
              tutStep.mode === 'plant' || tutStep.mode === 'place_piece' || tutStep.mode === 'potion' ||
              tutStep.mode === 'bean')) {
          tile.classList.add('tutorial-target');
        }
        var kingOnBoard = !!R.findKing(state.board);
        if (kind === KIND.KING && chapter !== 2) {
          tile.classList.add('king');
          var khead = UI.el('div', 'st-head');
          khead.appendChild(UI.el('span', 'st-glyph', D.GLYPH[kind]));
          khead.appendChild(UI.el('span', 'st-name', D.KIND_LABEL[kind]));
          tile.appendChild(khead);
          tile.appendChild(UI.el('div', 'st-stat', kingOnBoard ? '镇守底线 · 不可升级' : '先点棋盘放置王'));
          speciesBar.appendChild(tile);
          return;
        }
        var cfg = specOf(kind);
        var lv = state.species.level[kind];
        var max = cfg.maxLevel;
        var count = countOnBoard(kind);
        var full = count >= cfg.maxCount;
        var kingMissing = kind === KIND.KING && !kingOnBoard;
        if (kind === KIND.KING) tile.classList.add('king');
        if (full) tile.classList.add('full');
        var potionReady = ui.mode === 'POTION_KIND' || (ui.dragItem && ui.dragItem.id === 'SUPER_POTION');
        if (potionReady && lv < max) tile.classList.add('choosable');
        if (ui.mode === 'PLACE_PLANT' && ui.pendingKind === kind) tile.classList.add('armed');

        var head = UI.el('div', 'st-head');
        head.appendChild(UI.el('span', 'st-glyph', D.GLYPH[kind]));
        head.appendChild(UI.el('span', 'st-name', D.KIND_LABEL[kind]));
        head.appendChild(UI.el('span', 'st-lv', lv >= max ? 'MAX' : 'Lv' + lv));
        tile.appendChild(head);
        var stat = '攻' + fmtHp(C.plantAttackAt(kind, lv, chapter)) + ' 血' + fmtHp(plantHpAt(kind, lv)) +
          ' · 场' + count + '/' + cfg.maxCount;
        if (kind === KIND.KING && kingMissing) stat = '先点棋盘放置王';
        tile.appendChild(UI.el('div', 'st-stat', stat));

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
              : '能量' + state.species.energy[kind] + '/' + need + ' · 价格' + cfg.cost + '金'));
        } else {
          tile.appendChild(UI.el('div', 'st-energy max',
            '满级' + (canMoveAtMaxLevel(kind, lv) ? ' · 可移动' : '')));
        }
        speciesBar.appendChild(tile);
      });
    }

    // 兵种卡单击：装填种植 + 出现能量确认；确认后每点一次买 1 能量
    function onSpeciesTap(kind) {
      if (!state || !ui) return;
      if (ui.locked || ui.transitioning || replay.isActive() || UI.isModalOpen()) return;
      if (tutorialActive()) {
        tutorialSpeciesTap(kind);
        return;
      }
      if (kind === KIND.KING && chapterOf() !== 2) {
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
      var spec = specOf(kind);
      var lv = state.species.level[kind];
      var max = spec.maxLevel;
      var full = countOnBoard(kind) >= spec.maxCount;
      var kingOnBoard = !!R.findKing(state.board);
      var kingTile = kind === KIND.KING && kingOnBoard;
      if (ui.energyConfirmKind === kind && lv < max) {
        buyEnergyClick(kind);
        return;
      }
      ui.energyConfirmKind = lv < max ? kind : null;
      ui.cartCol = 0;
      ui.mode = 'IDLE';
      ui.pendingKind = null;
      ui.placeHints = [];
      if (!full) {
        ui.mode = 'PLACE_PLANT';
        ui.pendingKind = kind;
        ui.placeHints = computePlaceHints(kind);
        clearSelection();
      }
      var bits = [];
      if (lv < max) bits.push('再点【' + UI.kindLabel(kind) + '】买 1 能量（' + U.energyPrice(kind, lv) + '金）');
      if (!full) bits.push('点棋盘绿格或拖兵种卡到棋盘种下' + (spec.cost > 0 ? '（' + spec.cost + '金）' : ''));
      else bits.push(UI.kindLabel(kind) + ' 场上已满');
      if (kingTile && kind === KIND.KING) bits = bits.filter(function (s) { return s.indexOf('种下') < 0; });
      sfx('click');
      setMessage(bits.join(' · '), 'info');
      refreshAll();
    }

    function applyPotionTo(kind) {
      if (tutorialActive()) {
        var tStep = tutorialStep();
        var potionOk = !!tStep && tStep.species === kind &&
          ((state.level === 2 && tStep.mode === 'potion') ||
            (state.level >= 3 && tStep.mode === 'upgrade'));
        if (!potionOk) {
          sfx('error');
          setMessage('训练官：现在请按浮窗提示使用药水。', 'warn');
          refreshAll();
          return;
        }
      }
      if (kind === KIND.KING && chapterOf() !== 2) {
        sfx('error');
        setMessage('王不能使用药水。', 'warn');
        refreshAll();
        return;
      }
      cancelModeSilent();
      try {
        var res = SH.buyItem(state, 'SUPER_POTION', kind);
        var spec = D.itemSpec(chapterOf(), 'SUPER_POTION');
        clearSelection();
        sfx('promote');
        setMessage(spec.name + '：' + UI.kindLabel(kind) + ' 已满级（-' + res.price + ' 金币）', 'success');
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
        var maxed = lv >= D.plantMaxLevel(chapterOf(), kind);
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
      var tutorialBean = false;
      if (isTraining() && tutorialActive()) {
        var tStep = tutorialStep();
        if (state.level === 1) {
          tutorialBean = !!tStep && tStep.id === 'first_strike';
        } else if (state.level === 2) {
          tutorialBean = true;
        } else if (state.level === 3) {
          tutorialBean = !!tStep && tStep.id === 'bean_queen';
        }
      }
      if (isTraining() && !tutorialBean) { beanSlot.classList.add('hidden'); return; }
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
        var go = UI.el('button', 'btn primary bean-go', '开战 · 第 ' + state.level + ' ' + levelUnit());
        go.type = 'button';
        go.addEventListener('click', startWaveFromLayout);
        beanSlot.appendChild(go);
        beanSlot.appendChild(UI.el('div', 'bean-hint', '调整站位：拖动植物到白方 1-4 行空格（兵限第 2 行）'));
      }
    }

    function startWaveFromLayout() {
      if (!state) return;
      if (tutorialActive() && state.level === 2) {
        var step = tutorialStep();
        if (!step || step.id !== 'start_war') {
          sfx('error');
          setMessage('训练官：先按提示完成站位、铲除与药水升级，再点「开战」。', 'warn');
          return;
        }
        tutorialAdvanceTo('wait_1');
      }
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
      if (tutorialActive()) {
        if (state.level === 3) {
          var bStep = tutorialStep();
          if (!bStep || bStep.id !== 'bean_queen') {
            setMessage('训练官：能量豆已经用过了，请按浮窗继续。', 'info');
            return;
          }
          if (kind !== KIND.QUEEN) {
            sfx('error');
            setMessage('训练官：请把能量豆拖到【后】的兵种卡上。', 'warn');
            return;
          }
          try {
            PROG.applyPreChoice(state, PRE.UPGRADE, kind);
            ui.energyConfirmKind = null;
            ui.mode = 'IDLE';
            clearSelection();
            sfx('click2');
            setMessage('能量豆：后 +1 升级能量（1/9）。接着连点【后】卡花金币买满其余 8 点。', 'success');
            refreshAll();
          } catch (err) {
            sfx('error');
            setMessage(UI.reasonText(err), 'error');
            refreshAll();
          }
          return;
        }
        setMessage(state.level === 1
          ? '训练官：能量豆已经出现；本关请先拖动【车】到 a8 的僵尸上。'
          : '训练官：本关请把能量豆拖到棋盘上调整站位。', 'info');
        return;
      }
      if (kind === KIND.KING && chapterOf() !== 2) {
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
      if (tutorialActive()) {
        if (state.level === 1) {
          setMessage('训练官：能量豆已经出现；本关请先拖动【车】到 a8 的僵尸上。', 'info');
          return;
        }
        if (state.level === 3) {
          var bStep3 = tutorialStep();
          setMessage(bStep3 && bStep3.id === 'bean_queen'
            ? '训练官：本关请把能量豆拖到【后】的兵种卡上，不要拖到棋盘。'
            : '训练官：现在请按浮窗提示操作。', 'warn');
          return;
        }
        var step = tutorialStep();
        if (!step || step.id !== 'bean_layout') {
          setMessage('训练官：能量豆已经用过了，请按浮窗继续。', 'info');
          return;
        }
        try {
          PROG.applyPreChoice(state, PRE.LAYOUT);
          tutorialAdvanceTo('move_bishop');
          sfx('click2');
          setMessage('调整站位：先把【象】从 c1 移到 h1。', 'info');
          refreshAll();
        } catch (err) { setMessage(UI.reasonText(err), 'error'); }
        return;
      }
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
      var chapter = chapterOf();
      itemBar.classList.toggle('ch2', chapter === 2);
      var usable = (state.phase === PHASE.PLACEMENT || state.phase === PHASE.PLAYER_TURN) &&
        ui.mode !== 'PROMOTION_PICK' && !!R.findKing(state.board);
      var tutStep = tutorialActive() ? tutorialStep() : null;
      function addTile(glyph, name, priceText, opts) {
        opts = opts || {};
        var gateId = opts.gate || opts.item || null;
        var allowedInTutorial = !tutorialActive() || (!!gateId && tutorialAllowsItem(gateId));
        var btn = UI.el('button', 'item-tile' + (opts.armed ? ' armed' : '') + (opts.cls ? ' ' + opts.cls : ''));
        btn.type = 'button';
        btn.disabled = !usable || !!opts.disabled || !allowedInTutorial;
        if (opts.item) btn.dataset.item = opts.item;
        if (tutStep && tutStep.targetItem && (opts.item || opts.gate) === tutStep.targetItem) btn.classList.add('tutorial-target');
        btn.appendChild(UI.el('span', 'it-glyph', glyph));
        btn.appendChild(UI.el('span', 'it-name', name));
        btn.appendChild(UI.el('span', 'it-price', priceText));
        btn.addEventListener('click', opts.onClick || function () {});
        itemBar.appendChild(btn);
        return btn;
      }
      function addGreedyEyeTile(items) {
        var owned = !!state.ownedItems.GREEDY_EYE;
        var confirming = ui.itemArmed === 'GREEDY_EYE';
        var spec = items.GREEDY_EYE;
        addTile('◎', '贪婪之瞳', owned ? '已激活' : (confirming ? '再点确认' : spec.cost), {
          gate: 'GREEDY_EYE',
          cls: owned ? 'passive' : '',
          armed: owned || confirming,
          disabled: owned || state.gold < spec.cost,
          onClick: function () { onSimpleItemTap('GREEDY_EYE'); }
        });
      }
      function addTimeBombTile(items) {
        var cs = state.chapterState || {};
        var armed = !!cs.timeBombArmed;
        var used = !!cs.timeBombUsed;
        var confirming = ui.itemArmed === 'TIME_BOMB';
        var spec = items.TIME_BOMB;
        var priceText = armed ? '已启动' : (used ? '本关已用' : (confirming ? '再点确认' : spec.cost));
        addTile('◷', '时空爆弹', priceText, {
          gate: 'TIME_BOMB',
          armed: armed || confirming,
          disabled: armed || used || state.gold < spec.cost,
          onClick: function () { onSimpleItemTap('TIME_BOMB'); }
        });
      }
      function addQueenBarrageTile(items) {
        var st = queenBarrageStatus();
        addTile('✹', '后·弹幕', st.hint, {
          item: 'QUEEN_BARRAGE',
          disabled: !st.ready,
          onClick: onQueenBarrageTap
        });
      }
      if (chapter === 2) {
        var items = D.itemsForChapter(2);
        var shovel = SH.activeShovel(state);
        addTile('✚', '满级药水', items.SUPER_POTION.cost, {
          item: 'SUPER_POTION',
          disabled: state.gold < items.SUPER_POTION.cost,
          onClick: function () { buyItemClick('SUPER_POTION'); }
        });
        var gainerOwned = SH.goldGainerCount(state) >= D.CH2_ECONOMY.GOLD_GAINER_TOTAL_MAX;
        addTile('◉', '金币人', gainerOwned ? '已持' : (ui.gainerArmed === 'GOLD_GAINER' ? '再点确认' : items.GOLD_GAINER.cost), {
          gate: 'GOLD_GAINER',
          armed: ui.gainerArmed === 'GOLD_GAINER',
          disabled: gainerOwned || state.gold < items.GOLD_GAINER.cost,
          onClick: function () { onGainerTap('GOLD_GAINER'); }
        });
        addTile('◉', '金币人+', gainerOwned ? '已持' : (ui.gainerArmed === 'GOLD_GAINER_PLUS' ? '再点确认' : items.GOLD_GAINER_PLUS.cost), {
          gate: 'GOLD_GAINER_PLUS',
          armed: ui.gainerArmed === 'GOLD_GAINER_PLUS',
          disabled: gainerOwned || state.gold < items.GOLD_GAINER_PLUS.cost,
          onClick: function () { onGainerTap('GOLD_GAINER_PLUS'); }
        });
        var trap = state.chapterState && state.chapterState.trap;
        addTile('⌗', '地板陷阱', trap ? '已布置' : items.TRAP.cost, {
          item: 'TRAP',
          armed: ui.mode === 'TRAP',
          disabled: !!trap || state.gold < items.TRAP.cost,
          onClick: function () {
            if (ui.mode === 'TRAP') cancelMode();
            else armTrapMode();
          }
        });
        var armFull = SH.steelArmCount(state) >= D.CH2_ECONOMY.STEEL_ARM_MAX;
        addTile('⛨', '钢铁之臂', armFull ? '已满' : items.STEEL_ARM.cost, {
          item: 'STEEL_ARM',
          armed: ui.mode === 'STEEL_ARM',
          disabled: armFull || state.gold < items.STEEL_ARM.cost,
          onClick: function () {
            if (ui.mode === 'STEEL_ARM') cancelMode();
            else armSteelMode();
          }
        });

        function shovelTile(id, label) {
          var spec = items[id];
          var active = shovel && shovel.type === id;
          var blocked = !!shovel && !active;
          var priceText;
          if (active) {
            if (id === 'SHOVEL_GOLD') priceText = '∞ · 强杀' + shovel.goldKills;
            else priceText = (shovel.usesLeft > 0 ? shovel.usesLeft : 1) + ' 次';
          } else {
            priceText = blocked ? '已有铲' : spec.cost;
          }
          var btn = addTile('⛏', label, priceText, {
            item: id,
            cls: 'shovel' + (active ? ' active' : ''),
            armed: active && ui.mode === 'SHOVEL',
            disabled: blocked || (!active && state.gold < spec.cost),
            onClick: function () {
              if (nowMs() - lastShovelDragAt < 350) return;
              if (active) {
                if (ui.mode === 'SHOVEL') cancelMode();
                else armShovelMode();
              } else {
                buyShovel(id);
              }
            }
          });
          return btn;
        }
        shovelTile('SHOVEL_WOOD', '木铲');
        shovelTile('SHOVEL_IRON', '铁铲');
        shovelTile('SHOVEL_GOLD', '金铲');
        addTile('☄', '小推车', state.level === 20 ? '第20天禁用' : items.CART.cost, {
          item: 'CART',
          disabled: state.level === 20 || state.gold < items.CART.cost,
          onClick: function () { buyItemClick('CART'); }
        });
        var x8Price = SH.cartX8Price(state);
        addTile('☄☄', '推车×8', ui.cartX8Armed ? '再点确认' : (x8Price === 0 ? '免费' : String(x8Price)), {
          item: 'CART_X8',
          armed: ui.cartX8Armed,
          disabled: state.gold < x8Price,
          onClick: onCartX8Tap
        });
        addGreedyEyeTile(items);
        addTimeBombTile(items);
        addQueenBarrageTile(items);
        return;
      }

      var items1 = D.itemsForChapter(1);
      addTile('✚', '药水', items1.SUPER_POTION.cost, {
        item: 'SUPER_POTION',
        disabled: state.gold < items1.SUPER_POTION.cost,
        onClick: function () { buyItemClick('SUPER_POTION'); }
      });
      var gainerOwned1 = SH.goldGainerCount(state) >= D.economyForChapter(1).GOLD_GAINER_TOTAL_MAX;
      addTile('◉', '金币人', gainerOwned1 ? '已持' : (ui.gainerArmed === 'GOLD_GAINER' ? '再点确认' : items1.GOLD_GAINER.cost), {
        gate: 'GOLD_GAINER',
        armed: ui.gainerArmed === 'GOLD_GAINER',
        disabled: gainerOwned1 || state.gold < items1.GOLD_GAINER.cost,
        onClick: function () { onGainerTap('GOLD_GAINER'); }
      });
      addTile('◉', '金币人+', gainerOwned1 ? '已持' : (ui.gainerArmed === 'GOLD_GAINER_PLUS' ? '再点确认' : items1.GOLD_GAINER_PLUS.cost), {
        gate: 'GOLD_GAINER_PLUS',
        armed: ui.gainerArmed === 'GOLD_GAINER_PLUS',
        disabled: gainerOwned1 || state.gold < items1.GOLD_GAINER_PLUS.cost,
        onClick: function () { onGainerTap('GOLD_GAINER_PLUS'); }
      });
      addTile('☄', '推车', items1.CART.cost, {
        item: 'CART',
        disabled: state.gold < items1.CART.cost,
        onClick: function () { buyItemClick('CART'); }
      });
      var x8Price1 = SH.cartX8Price(state);
      addTile('☄☄', '推车×8', ui.cartX8Armed ? '再点确认' : (x8Price1 === 0 ? '免费' : String(x8Price1)), {
        item: 'CART_X8',
        armed: ui.cartX8Armed,
        disabled: state.gold < x8Price1,
        onClick: onCartX8Tap
      });
      var shovelBtn = UI.el('button', 'item-tile shovel' + (ui.mode === 'SHOVEL' ? ' active' : ''));
      shovelBtn.type = 'button';
      shovelBtn.disabled = !usable || (tutorialActive() && !tutorialAllowsItem('SHOVEL'));
      if (tutStep && tutStep.targetItem === 'SHOVEL') shovelBtn.classList.add('tutorial-target');
      shovelBtn.appendChild(UI.el('span', 'it-glyph', '⛏'));
      shovelBtn.appendChild(UI.el('span', 'it-name', '铲子'));
      shovelBtn.appendChild(UI.el('span', 'it-price', '返还半价'));
      shovelBtn.addEventListener('click', function () {
        if (nowMs() - lastShovelDragAt < 350) return;
        if (ui.mode === 'SHOVEL') { cancelMode(); return; }
        armShovelMode();
      });
      itemBar.appendChild(shovelBtn);
      addGreedyEyeTile(items1);
      addTimeBombTile(items1);
      addQueenBarrageTile(items1);
    }

    function findQueenPiece() {
      var found = null;
      B.listPieces(state.board).forEach(function (p) {
        if (!found && p.owner === D.OWNER.PLANT && p.kind === KIND.QUEEN) found = p;
      });
      return found;
    }

    function queenBarrageStatus() {
      var price = D.itemSpec(chapterOf(), 'QUEEN_BARRAGE').cost;
      var queen = findQueenPiece();
      if (!queen) return { queen: null, level: 0, ready: false, price: price, hint: '无后' };
      var level = state.species.level[KIND.QUEEN];
      if (level < D.QUEEN_BARRAGE_MIN_LEVEL) {
        return { queen: queen, level: level, ready: false, price: price, hint: '需Lv2' };
      }
      if (state.phase !== PHASE.PLAYER_TURN) {
        return { queen: queen, level: level, ready: false, price: price, hint: '等开战' };
      }
      if (state.playerActed) {
        return { queen: queen, level: level, ready: false, price: price, hint: '已行动' };
      }
      if (activeChain()) {
        return { queen: queen, level: level, ready: false, price: price, hint: '连击中' };
      }
      if (state.gold < price) {
        return { queen: queen, level: level, ready: false, price: price, hint: String(price) };
      }
      return { queen: queen, level: level, ready: true, price: price, hint: String(price) };
    }

    function onQueenBarrageTap() {
      if (!shopOpen()) return;
      var st = queenBarrageStatus();
      if (!st.ready) {
        sfx('error');
        setMessage(st.queen ? '后·弹幕暂不可用（' + st.hint + '）：需要 Lv2+ 的后、你的回合与足够金币。' :
          '场上没有后，无法发动弹幕。', 'warn');
        refreshAll();
        return;
      }
      var t = nowMs();
      if (t - lastBarrageTap < 420) {
        lastBarrageTap = 0;
        fireQueenBarrage();
        return;
      }
      lastBarrageTap = t;
      sfx('click');
      setMessage('后·弹幕（' + st.price + ' 金币，消耗本回合行动）：再点一次发动，或把道具拖到场上的后身上。', 'warn');
      setTimeout(function () {
        if (nowMs() - lastBarrageTap >= 400) lastBarrageTap = 0;
      }, 450);
    }

    function fireQueenBarrage() {
      if (!state || !ui || !shopOpen()) return;
      var st = queenBarrageStatus();
      if (!st.ready) {
        sfx('error');
        setMessage('后·弹幕暂不可用（' + st.hint + '）。', 'warn');
        refreshAll();
        return;
      }
      var res;
      try {
        res = PROG.queenBarrageAction(state);
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
        refreshAll();
        return;
      }
      cancelModeSilent();
      var from = res.queen;
      var hits = [];
      (res.events || []).forEach(function (ev) {
        if (ev.type === 'barrage') {
          hits = ev.hits || [];
          if (!hits.length) {
            (ev.rays || []).forEach(function (ray) {
              pushFx({ type: 'beam', from: from, to: { row: ray.row, col: ray.col }, color: '#f3a6ff' });
            });
          }
          hits.forEach(function (hit) {
            pushFx({ type: 'beam', from: from, to: { row: hit.row, col: hit.col }, color: '#f3a6ff' });
            pushFx({ type: 'ring', row: hit.row, col: hit.col, color: '#d982ff' });
            pushFx({ type: 'float', row: hit.row, col: hit.col, text: '-' + fmtHp(hit.damage), color: '#f0c8ff' });
          });
        } else if (ev.type === 'knockback') {
          pushFx({ type: 'ring', row: ev.from.row, col: ev.from.col, color: '#9c7bff' });
          pushFx({ type: 'float', row: ev.from.row, col: ev.from.col, text: '击退!', color: '#c9a7ff' });
          (ev.moved || []).forEach(function (mv, i) {
            var d = i * 55;
            pushFx({
              type: 'move',
              piece: { id: mv.id, kind: mv.kind, owner: mv.owner || D.OWNER.ZOMBIE, hp: 0, maxHp: 0 },
              path: [mv.from, mv.to],
              dur: 220,
              delay: d,
              hideId: mv.id,
              hideLead: d
            });
          });
          (ev.dead || []).forEach(function (dd, i) {
            var d2 = ((ev.moved || []).length + i) * 55;
            pushFx({
              type: 'move',
              piece: { id: dd.id, kind: dd.kind, owner: dd.owner || D.OWNER.ZOMBIE, hp: 0, maxHp: 0 },
              path: [dd.from, dd.to],
              dur: 280,
              delay: d2,
              fade: true
            });
          });
        }
      });
      sfx('volley');
      if (res.killed.length) {
        pushFx({ type: 'shake' });
        setTimeout(function () { sfx('die'); }, 80);
      }
      var msg = hits.length
        ? '【后】八方向弹幕，命中 ' + hits.length + ' 个目标（-' + fmtHp(D.plantLevelStats(chapterOf(), KIND.QUEEN, st.level).attack) + '）'
        : '【后】八方向弹幕空放，未命中任何目标（-' + fmtHp(D.plantLevelStats(chapterOf(), KIND.QUEEN, st.level).attack) + '）';
      if (res.killed.length) msg += ' · 击杀 ' + res.killed.length;
      if (res.knocked && res.knocked.length) msg += ' · 击退 ' + res.knocked.length;
      if (res.bossTransform) {
        msg += ' · 船长变身！';
        (res.bossTransform.spawned || []).forEach(function (sp) {
          pushFx({ type: 'ring', row: sp.row, col: sp.col, color: '#ff7a4d' });
        });
        sfx('summon');
      }
      var greedy = collectGreedyRewards(res.greedyRewards, res.bossTransform);
      var greedySum = greedy.reduce(function (s, r) { return s + r.gold; }, 0);
      if (greedySum > 0) msg += ' · 贪婪金币 +' + greedySum;
      clearSelection();
      setMessage(msg, res.killed.length ? 'warn' : 'success');
      refreshAll();
      if (greedy.length) playGreedyCoins(greedy);
      if (res.ended) { handleWaveCleared(); return; }
      if (res.timePaused) {
        setMessage(msg + ' · 时空爆弹：僵尸时间暂停，你可以再行动一次。', 'success');
        refreshAll();
        return;
      }
      ui.locked = true;
      var token = actionToken;
      setTimeout(function () {
        if (token !== actionToken) return;
        ui.locked = false;
        runZombiePhase();
      }, 360);
    }

    function onGainerTap(itemId) {      if (!shopOpen()) return;
      var chapter = chapterOf();
      var limit = chapter === 2 ? D.CH2_ECONOMY.GOLD_GAINER_TOTAL_MAX : D.ECONOMY.GOLD_GAINER_TOTAL_MAX;
      if (SH.goldGainerCount(state) >= limit) {
        sfx('error');
        setMessage(UI.reasonText({ reason: 'gold_gainer_already_owned' }), 'warn');
        refreshAll();
        return;
      }
      if (ui.gainerArmed !== itemId) {
        ui.gainerArmed = itemId;
        ui.itemArmed = null;
        sfx('click');
        setMessage('【' + D.itemSpec(chapter, itemId).name + '】再点一次确认购买（3 秒内有效）。', 'warn');
        refreshAll();
        setTimeout(function () {
          if (!ui || ui.gainerArmed !== itemId) return;
          ui.gainerArmed = null;
          refreshAll();
        }, 3000);
        return;
      }
      ui.gainerArmed = null;
      buyItemClick(itemId);
    }

    function onSimpleItemTap(itemId) {
      if (!shopOpen()) return;
      var chapter = chapterOf();
      var spec = D.itemSpec(chapter, itemId);
      if (!spec) return;
      if (ui.itemArmed !== itemId) {
        ui.itemArmed = itemId;
        ui.gainerArmed = null;
        ui.cartX8Armed = false;
        sfx('click');
        setMessage('【' + spec.name + '】再点一次确认购买（3 秒内有效）。', 'warn');
        refreshAll();
        setTimeout(function () {
          if (!ui || ui.itemArmed !== itemId) return;
          ui.itemArmed = null;
          refreshAll();
        }, 3000);
        return;
      }
      ui.itemArmed = null;
      buyItemClick(itemId);
    }

    function collectGreedyRewards(base, bossTransform) {
      var out = (base || []).filter(Boolean).slice();
      if (bossTransform && bossTransform.trapEvent && bossTransform.trapEvent.greedyReward) {
        out.push(bossTransform.trapEvent.greedyReward);
      }
      return out;
    }

    function collectGreedyFromEvents(events) {
      var out = [];
      var seen = [];
      function walk(value, depth) {
        if (!value || depth > 6) return;
        if (Array.isArray(value)) {
          value.forEach(function (v) { walk(v, depth + 1); });
          return;
        }
        if (typeof value !== 'object') return;
        if (value.greedyReward && typeof value.greedyReward.gold === 'number' &&
            seen.indexOf(value.greedyReward) < 0) {
          seen.push(value.greedyReward);
          out.push(value.greedyReward);
        }
        if (value.trapEvent) walk(value.trapEvent, depth + 1);
        if (value.transformEvent) walk(value.transformEvent, depth + 1);
        if (value.bossTransform) walk(value.bossTransform, depth + 1);
      }
      walk(events, 0);
      return out;
    }

    function applyGoldDisplay() {
      if (!hudEl || !state) return;
      var valueEl = hudEl.querySelector('.hud-chip.gold .hud-value');
      if (valueEl) valueEl.textContent = String(goldDisplay ? goldDisplay.value : state.gold);
    }

    function playGreedyCoins(rewards) {
      if (!state || !rewards || !rewards.length || !canvas || !hudEl) return;
      var total = rewards.reduce(function (s, r) { return s + (r.gold || 0); }, 0);
      if (total <= 0) return;
      if (!goldDisplay) goldDisplay = { value: state.gold - total };
      applyGoldDisplay();
      var goldChip = hudEl.querySelector('.hud-chip.gold .hud-value');
      var targetRect = goldChip ? goldChip.getBoundingClientRect() : null;
      var targetX = targetRect ? targetRect.left + targetRect.width / 2 : global.innerWidth - 60;
      var targetY = targetRect ? targetRect.top + targetRect.height / 2 : 24;
      var canvasRect = canvas.getBoundingClientRect();
      rewards.forEach(function (reward, i) {
        var at = renderer.center(reward.row, reward.col);
        var startX = canvasRect.left + at.x;
        var startY = canvasRect.top + at.y;
        var size = Math.max(12, Math.min(28, 10 + Math.round(Math.log2(reward.gold + 1) * 2.8)));
        var el = document.createElement('div');
        el.className = 'greedy-coin';
        el.textContent = '¤';
        el.style.left = startX + 'px';
        el.style.top = startY + 'px';
        el.style.width = size + 'px';
        el.style.height = size + 'px';
        el.style.fontSize = Math.round(size * 0.52) + 'px';
        document.body.appendChild(el);
        setTimeout(function () {
          requestAnimationFrame(function () {
            el.style.left = targetX + 'px';
            el.style.top = targetY + 'px';
            el.style.width = '9px';
            el.style.height = '9px';
            el.style.opacity = '0.4';
          });
          setTimeout(function () {
            if (el.parentNode) el.parentNode.removeChild(el);
            if (!goldDisplay) return;
            goldDisplay.value = Math.min(state.gold, goldDisplay.value + reward.gold);
            applyGoldDisplay();
            sfx('coin');
          }, 650);
        }, i * 110);
      });
      setTimeout(function () {
        if (!goldDisplay) return;
        goldDisplay.value = state.gold;
        applyGoldDisplay();
        setTimeout(function () { goldDisplay = null; }, 100);
      }, rewards.length * 110 + 780);
    }

    function armTrapMode() {
      if (!shopOpen()) return;
      var spec = D.itemSpec(2, 'TRAP');
      var trap = state.chapterState && state.chapterState.trap;
      if (trap) {
        sfx('error');
        setMessage(UI.reasonText({ reason: 'trap_already_active' }), 'warn');
        return;
      }
      if (state.gold < spec.cost) {
        sfx('error');
        setMessage(UI.reasonText({ reason: 'insufficient_gold', details: { need: spec.cost, have: state.gold } }), 'warn');
        return;
      }
      ui.gainerArmed = null;
      ui.cartX8Armed = false;
      ui.itemArmed = null;
      ui.mode = 'TRAP';
      ui.pendingKind = null;
      ui.placeHints = [];
      clearSelection();
      sfx('click');
      setMessage('地板陷阱（' + spec.cost + ' 金币）：点一个没有僵尸和植物的空格布置（全盘任意行），也可把道具拖到空格上。僵尸踩中即死；植物踩中同样会被处决。', 'info');
      refreshAll();
    }

    function tryTrap(sq) {
      if (!state || !ui) return;
      if (!shopOpen()) return;
      try {
        var res = SH.buyItem(state, 'TRAP', { row: sq.row, col: sq.col });
        sfx('trap');
        pushFx({ type: 'ring', row: sq.row, col: sq.col, color: '#9c7bff' });
        ui.mode = 'IDLE';
        ui.placeHints = [];
        setMessage('地板陷阱已布置在 ' + B.toAlgebraic(sq.row, sq.col) + '（-' + res.price +
          ' 金币）：僵尸踩中即死，船长踩中 -' + fmtHp(D.CH2_ECONOMY.TRAP_BOSS_DAMAGE) +
          ' 血；植物踩中同样会被处决。', 'success');
        refreshAll();
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
        refreshAll();
      }
    }

    function buyShovel(id) {
      if (!shopOpen()) return;
      cancelModeSilent();
      try {
        var res = SH.buyItem(state, id);
        sfx('buy');
        setMessage('购买成功：' + D.itemSpec(2, id).name + '（-' + res.price + ' 金币）。点植物铲除，返还半价。', 'success');
        armShovelMode();
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
        refreshAll();
      }
    }

    function armSteelMode() {
      if (!shopOpen()) return;
      if (SH.steelArmCount(state) >= D.CH2_ECONOMY.STEEL_ARM_MAX) {
        sfx('error');
        setMessage('钢铁之臂已达上限（场上最多 2 个）。', 'warn');
        return;
      }
      ui.gainerArmed = null;
      ui.cartX8Armed = false;
      ui.itemArmed = null;
      ui.mode = 'STEEL_ARM';
      ui.pendingKind = null;
      ui.placeHints = [];
      clearSelection();
      sfx('click');
      setMessage('钢铁之臂：点击一个植物装备（免疫伤害、不可移动；象不后撤、马不践踏，车仍可冲撞；仅本关生效，铲除不退还装备费；王/后不可装备）。', 'info');
      refreshAll();
    }

    // —— 底部操作条（模式提示 / 选中植物 / 升变 / 跳过 / 调试） ——
    var MODE_HINT = {
      PLACE_PLANT: '种植模式',
      SHOVEL: '铲子模式',
      CART: '推车模式',
      POTION_KIND: '超能药水',
      STEEL_ARM: '钢铁之臂',
      TRAP: '地板陷阱'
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

    function promoIconBtn(kind, full) {
      var label = UI.kindLabel(kind) + (full ? '（已达场上上限）' : '') + (ui.promotionKind === kind ? '（已选择）' : '');
      var btn = UI.el('button', 'btn tiny promo-btn' + (ui.promotionKind === kind ? ' active' : ''));
      btn.type = 'button';
      btn.disabled = full;
      btn.title = label;
      btn.setAttribute('aria-label', label);
      btn.appendChild(UI.el('span', 'promo-glyph', D.GLYPH[kind]));
      if (full) btn.appendChild(UI.el('span', 'promo-full', '满'));
      btn.addEventListener('click', function () { choosePromotionKind(kind); });
      return btn;
    }

    function modeText() {
      if (ui.mode === 'PLACE_PLANT' && ui.pendingKind) {
        var cost = specOf(ui.pendingKind).cost;
        return '种植【' + UI.kindLabel(ui.pendingKind) + '】' + (cost > 0 ? cost + ' 金' : '免费') + '：点绿格种下';
      }
      if (ui.mode === 'SHOVEL') {
        if (chapterOf() === 2) return '铲子：点植物铲除；金铲还可点非水手长/船长僵尸强杀';
        return '铲子：点或拖到植物上铲除（半价返还）';
      }
      if (ui.mode === 'CART') return '小推车：点一列清除该列僵尸';
      if (ui.mode === 'POTION_KIND') return '药水：点一个兵种卡使其瞬间满级';
      if (ui.mode === 'STEEL_ARM') return '钢铁之臂：点一个植物装备（仅本关生效、铲除不退装备费；象不后撤、马不践踏，车仍可冲撞）';
      if (ui.mode === 'TRAP') return '地板陷阱：点一个没有僵尸和植物的空格布置（全盘任意行；僵尸踩中即死，植物踩中同样会被处决，船长 -1/3 血）';
      return MODE_HINT[ui.mode] || '';
    }

    function refreshPanel() {
      if (!panelEl) return;
      UI.clear(panelEl);
      if (!state) { panelEl.classList.add('hidden'); return; }
      var king = R.findKing(state.board);

      if (!king) {
        panelEl.appendChild(stripRow(tutorialActive()
          ? '训练官正在讲解：按浮窗提示操作。'
          : '点击白方 1-4 行空格放王，也可以把王卡拖到棋盘（王不能攻击、移动或被铲除）'));
      }

      if (MODE_HINT[ui.mode]) {
        var row = stripRow(modeText());
        if (!tutorialActive()) row.appendChild(stripBtn('取消', cancelMode));
        panelEl.appendChild(row);
      }

      if (ui.mode === 'PROMOTION_PICK') {
        panelEl.appendChild(stripRow('兵升变：选择兵种，再点白方 1-4 行绿格落子'));
        var kindsRow = UI.el('div', 'strip-row promo-row');
        PR.VALID_TARGETS.forEach(function (kind) {
          var full = countOnBoard(kind) >= specOf(kind).maxCount;
          kindsRow.appendChild(promoIconBtn(kind, full));
        });
        panelEl.appendChild(kindsRow);
        if (ui.promotionKind) panelEl.appendChild(stripRow('点击白方 1-4 行绿色空格落子（仅空格）'));
      }

      var sel = ui.selected;
      if (sel && state.phase === PHASE.PLAYER_TURN) {
        var piece = B.getCell(state.board, sel.row, sel.col);
        if (piece) {
          var lv = state.species.level[piece.kind];
          var maxT = maxTargetsOf(piece.kind, lv);
          var srow = stripRow('【' + UI.kindLabel(piece.kind) + '】Lv' + lv + ' @' + B.toAlgebraic(sel.row, sel.col) +
            ' · 红格攻击' + (ui.moveHints.length ? ' · 蓝点移动' : ''));
          if (ui.attackTargets.length > 0 && maxT > 1 && !isImmediateAttack(piece.kind, lv) &&
              !(tutorialActive() && state.level === 3)) {
            srow.appendChild(stripBtn('发射 ' + ui.picked.length + '/' + maxT, function () {
              var p = B.getCell(state.board, sel.row, sel.col);
              if (p) fireAttack(p, ui.picked.slice());
            }, { primary: true, disabled: ui.picked.length < 1 }));
          }
          if (chapterOf() === 2 && piece.kind === KIND.BISHOP && lv >= 3 && ui.attackTargets.length > 0) {
            srow.appendChild(stripBtn('四向齐射', function () {
              var p = B.getCell(state.board, sel.row, sel.col);
              if (p) fireAttack(p, [], { mode: 'volley' });
            }, { primary: true }));
          }
          srow.appendChild(stripBtn('取消', cancelMode));
          panelEl.appendChild(srow);
        }
      }

      if (state.phase === PHASE.PLAYER_TURN && ui.mode === 'IDLE' && !ui.selected && king && !tutorialActive()) {
        var chainNow = activeChain();
        var skipRow = stripRow(chainNow
          ? '践踏连击：只能用这匹马继续攻击（商店仍可用）'
          : '每回合 1 株植物行动 · 双击僵尸自动攻击');
        skipRow.appendChild(stripBtn(chainNow ? '结束连击' : '跳过行动', doSkipAction, {
          primary: true,
          cls: 'skip-action'
        }));
        panelEl.appendChild(skipRow);
      }

      if (state.phase === PHASE.ZOMBIE_TURN) {
        panelEl.appendChild(stripRow('僵尸行动中……点击棋盘可跳过回放'));
      }

      if (ui.debugOn && !tutorialActive()) {
        var drow = UI.el('div', 'strip-row');
        drow.appendChild(stripBtn('+999999 金币', function () {
          var grant = D.economyForChapter(chapterOf()).DEBUG_GOLD_GRANT;
          state.gold += grant;
          ui.debugUsed = true;
          sfx('coin');
          setMessage('调试：金币 +' + grant, 'warn');
          refreshAll();
        }));
        drow.appendChild(stripBtn('等级重置', function () {
          var fresh = U.createSpeciesLevels(chapterOf());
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
        for (var i = 1; i <= D.totalLevels(state.chapter); i += 1) {
          var opt = UI.el('option');
          opt.value = String(i);
          opt.textContent = '第 ' + i + ' ' + levelUnit();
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
            recordCurrentLevelStart();
            sfx('turn');
            setMessage('调试：跳转到第 ' + state.level + ' ' + levelUnit() + '。', 'warn');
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
      var fighter = plantPiece && (piece.kind !== KIND.KING || chapterOf() === 2);
      var layoutDrag = state.phase === PHASE.PLACEMENT && state.preChoice === PRE.LAYOUT && plantPiece;
      var strikeDrag = state.phase === PHASE.PLACEMENT && state.preChoice === null && fighter && ui.mode === 'IDLE';
      var actionChainOk = !activeChain() || isChainKnight(piece);
      var actionDrag = state.phase === PHASE.PLAYER_TURN && fighter && !state.playerActed &&
        ui.mode === 'IDLE' && actionChainOk;
      canvasPress = {
        sq: sq, x0: e.clientX, y0: e.clientY, moved: false,
        couldDrag: layoutDrag || strikeDrag || actionDrag,
        dragMode: layoutDrag ? 'layout' : (strikeDrag ? 'strike' : (actionDrag ? 'action' : null))
      };
      if (tutorialActive() && canvasPress.couldDrag) {
        var tStep = tutorialStep();
        if (tStep && tStep.mode === 'drag') {
          canvasPress.couldDrag = piece && piece.kind === tStep.fromKind &&
            sq.row === tStep.from.row && sq.col === tStep.from.col;
        } else if (tStep && tStep.mode === 'any') {
          canvasPress.couldDrag = true;
        } else if (tStep && tStep.mode === 'layout') {
          canvasPress.couldDrag = piece && piece.owner === D.OWNER.PLANT &&
            piece.kind === tStep.species && sq.row === tStep.from.row && sq.col === tStep.from.col;
        } else if (tStep && tStep.mode === 'attack') {
          canvasPress.couldDrag = true;
        } else if (tStep && tStep.mode === 'march') {
          canvasPress.couldDrag = plantPiece && piece.kind === KIND.PAWN;
        } else if (tStep && (tStep.mode === 'strike' || tStep.mode === 'chain')) {
          canvasPress.couldDrag = plantPiece && piece.kind === tStep.attackerKind;
        } else {
          canvasPress.couldDrag = false;
        }
      }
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
          if (tutorialActive()) {
            var tutTargets = targetsFromClick(attacker, drop);
            if (!tutorialAttackAllowed(attacker, tutTargets)) {
              clearSelection();
              tutorialBlockedAttack();
              updateCursorGhost();
              refreshAll();
              return;
            }
          }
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
          fireAttack(attacker, targetsFromClick(attacker, drop));
          return;
        }
        if (dMode === 'action' && drop && inList(ui.moveHints, drop)) {
          if (tutorialActive()) {
            var mvStep = tutorialStep();
            if (!(state.level === 3 && mvStep && mvStep.mode === 'march')) {
              clearSelection();
              setMessage('训练官：本关只需消灭目标僵尸，不能移动植物。', 'warn');
              refreshAll();
              return;
            }
          }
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
      if (tutorialActive()) {
        setMessage('训练官：按浮窗提示操作。', 'info');
        return;
      }
      cancelMode();
    });

    // 点击/拖放一个目标时的目标集合：第二章象穿透、车冲锋、后处决由战斗层展开
    function targetsFromClick(attacker, drop) {
      var level = state.species.level[attacker.kind];
      if (chapterOf() !== 2) {
        var maxT = maxTargetsOf(attacker.kind, level);
        var sliding = attacker.kind === KIND.BISHOP || attacker.kind === KIND.ROOK || attacker.kind === KIND.QUEEN;
        return (sliding && maxT > 1)
          ? R.targetsAlongRay(attacker, ui.attackTargets, drop, maxT)
          : [{ row: drop.row, col: drop.col }];
      }
      if (attacker.kind === KIND.QUEEN && level >= 2) {
        var front = R.queenExecuteTargets(attacker, state.board, level, 2);
        if (inList(front, drop)) return front;
      }
      return [{ row: drop.row, col: drop.col }];
    }

    // 单击（pointerup 且未拖动）；同一格 340ms 内二击 = 双击
    function handleTap(sq) {
      if (!state || ui.locked || ui.transitioning || replay.isActive() || UI.isModalOpen()) return;
      var t = nowMs();
      var dbl = lastTapInfo && lastTapInfo.row === sq.row && lastTapInfo.col === sq.col &&
        (t - lastTapInfo.t) < 340;
      lastTapInfo = { row: sq.row, col: sq.col, t: t };
      if (tutorialActive()) {
        tutorialHandleTap(sq, dbl);
        return;
      }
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
      if (tutorialActive()) {
        var tStep = tutorialStep();
        if (!tStep) { tutorialBlockedAttack(); return true; }
        if (state.level === 2) {
          if (tStep.mode !== 'attack' || !tutorialIsTarget(sq, tStep)) {
            tutorialBlockedAttack();
            return true;
          }
        } else if (state.level === 3) {
          if (tStep.mode !== 'march') {
            tutorialBlockedAttack();
            return true;
          }
        } else if (state.level >= 4) {
          if ((tStep.mode !== 'strike' && tStep.mode !== 'chain') || !tutorialIsTarget(sq, tStep)) {
            tutorialBlockedAttack();
            return true;
          }
        } else if ((tStep.mode !== 'dblclick' && tStep.mode !== 'any') || !tutorialIsTarget(sq, tStep)) {
          tutorialBlockedAttack();
          return true;
        }
      }
      if (ui.mode !== 'IDLE' || ui.selected) return false;
      var best = null;
      var chapter = chapterOf();
      var chain = activeChain();
      var tutPick = tutorialActive() ? tutorialStep() : null;
      B.listPieces(state.board).forEach(function (p) {
        if (p.owner !== D.OWNER.PLANT) return;
        if (p.kind === KIND.KING && chapter !== 2) return;
        if (tutPick && state.level === 3 && p.kind !== KIND.PAWN) return;
        if (tutPick && state.level >= 4 && p.kind !== tutPick.attackerKind) return;
        if (chain && (p.row !== chain.row || p.col !== chain.col)) return;
        var lvl = state.species.level[p.kind];
        var targets = R.playerAttackTargets(p, state.board, lvl, chapter);
        if (!inList(targets, sq)) return;
        var picked;
        if (chapter === 2) {
          picked = targetsFromClick(p, sq);
          if (p.kind === KIND.QUEEN && lvl >= 2) {
            var front = R.queenExecuteTargets(p, state.board, lvl, 2);
            if (inList(front, sq)) picked = front;
          }
        } else {
          var maxT = maxTargetsOf(p.kind, lvl);
          var sliding = p.kind === KIND.BISHOP || p.kind === KIND.ROOK || p.kind === KIND.QUEEN;
          picked = (sliding && maxT > 1) ? R.targetsAlongRay(p, targets, sq, maxT) : [sq];
        }
        var score = C.plantAttackAt(p.kind, lvl, chapter) * 100 + picked.length;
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
      if (tutorialActive()) {
        var tStep = tutorialStep();
        if (tStep && tStep.mode === 'place' && tStep.species === KIND.KING) {
          if (tutorialIsTarget(sq, tStep)) return tutorialPlace(KIND.KING, tStep.cell);
          tutorialFail('王必须放到 e1。');
          return false;
        }
        setMessage('训练官：先按浮窗提示点击【王】并放到 e1。', 'info');
        return false;
      }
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

      if (ui.mode === 'STEEL_ARM') {
        trySteelArm(sq);
        return;
      }

      if (ui.mode === 'TRAP') {
        tryTrap(sq);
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
        if (cell.kind === KIND.KING && chapterOf() !== 2) {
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
        if (cell.kind === KIND.KING && chapterOf() !== 2) {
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
        var maxT = maxTargetsOf(attacker.kind, level);
        if (chapterOf() === 2) {
          if (isImmediateAttack(attacker.kind, level)) {
            fireAttack(attacker, targetsFromClick(attacker, sq));
            return;
          }
        } else {
          var sliding = attacker.kind === KIND.BISHOP || attacker.kind === KIND.ROOK || attacker.kind === KIND.QUEEN;
          if (sliding && maxT > 1) {
            fireAttack(attacker, R.targetsAlongRay(attacker, ui.attackTargets, sq, maxT));
            return;
          }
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
      var chapter = chapterOf();
      var chain = activeChain();
      if (chain && !isChainKnight(piece)) {
        sfx('error');
        setMessage('践踏连击期间只能操控这匹马：继续攻击，或点「结束连击」交出回合。', 'warn');
        refreshAll();
        return;
      }
      ui.selected = { row: piece.row, col: piece.col };
      ui.picked = [];
      ui.attackTargets = R.playerAttackTargets(piece, state.board, level, chapter);
      ui.moveHints = chain ? [] : R.playerLegalMoves(piece, state.board, level, chapter);
      sfx('click2');
      var bits = ['【' + UI.kindLabel(piece.kind) + '】Lv' + level];
      if (chain) bits.push('践踏连击：只能继续攻击，商店可用，结束连击则交出回合');
      if (ui.attackTargets.length) bits.push('红格攻击');
      if (ui.moveHints.length) bits.push('蓝点移动');
      if (chapter === 2 && piece.kind === KIND.BISHOP && level >= 3) bits.push('可点「四向齐射」');
      if (chapter === 2 && piece.kind === KIND.QUEEN && level >= 2) bits.push('正前方两格自动处决');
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
      sfx(res.trapAlly ? 'trap' : 'step');
      pushFx({ type: 'ring', row: to.row, col: to.col, color: res.trapAlly ? '#c07bff' : '#8fd14f' });
      if (res.trapAlly) {
        pushFx({ type: 'float', row: to.row, col: to.col, text: '友伤!', color: '#d6a3ff', delay: 120 });
        pushFx({ type: 'shake' });
      }
      clearSelection();
      var trapMsg = res.trapAlly
        ? '友伤：' + UI.kindLabel(res.trapAlly.kind) + ' 踩中地板陷阱被处决！陷阱已消耗。'
        : null;
      if (res.needsPromotion) {
        beginPromotion({ row: to.row, col: to.col });
        sfx('promote');
        setMessage('兵抵达黑方底线！选择升变兵种并点击白方 1-4 行空位落子。', 'warn');
        refreshAll();
        return;
      }
      refreshAll();
      if (res.ended) {
        if (state.phase === PHASE.LOST) {
          finishLose(trapMsg ? trapMsg + ' 第 ' + state.level + ' 天失守。' : null);
          return;
        }
        if (trapMsg) setMessage(trapMsg, 'warn');
        handleWaveCleared();
        return;
      }
      if (res.timePaused) {
        setMessage(trapMsg
          ? trapMsg + ' 时空爆弹：僵尸时间暂停，你可以再行动一次。'
          : '时空爆弹：僵尸时间暂停，你可以再行动一次。', trapMsg ? 'warn' : 'success');
        refreshAll();
        return;
      }
      if (trapMsg) setMessage(trapMsg, 'warn');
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
          if (!B.getCell(state.board, r, c) && !SH.trapAt(state, r, c)) out.push({ row: r, col: c });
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
      if (tutorialActive() && state.level === 3) {
        TUT.promoted = true;
        state.phase = PHASE.PLAYER_TURN;
        state.playerActed = false;
        state.result = null;
        ui.locked = false;
        ui.transitioning = false;
        refreshAll();
        return;
      }
      refreshAll();
      if (res.ended) { handleWaveCleared(); return; }
      if (res.timePaused) {
        setMessage('时空爆弹：僵尸时间暂停，你可以再行动一次。', 'success');
        refreshAll();
        return;
      }
      runZombiePhase();
    }

    function motionPiece(piece) {
      return {
        id: piece.id,
        kind: piece.kind,
        owner: piece.owner,
        armored: !!piece.armored,
        hp: 0,
        maxHp: 0
      };
    }

    function rookChargeMotionPath(ev, charges) {
      var origin = { row: ev.from.row, col: ev.from.col };
      var cells = ev.path || [{ row: ev.to.row, col: ev.to.col }];
      var end = cells[cells.length - 1] || origin;
      var out = [origin].concat(cells);
      var hold = [{ row: end.row, col: end.col }];
      var back = cells.slice(0, -1).reverse().concat([origin]);
      var cycle = out.concat(hold, back);
      var full = cycle.slice();
      for (var i = 1; i < (charges || 1); i += 1) full = full.concat(cycle.slice(1));
      return { path: full, segments: Math.max(1, full.length - 1) };
    }

    function fireAttack(attacker, targets, opts) {
      opts = opts || {};
      if (tutorialActive() && !tutorialAttackAllowed(attacker, targets)) {
        tutorialBlockedAttack();
        return false;
      }
      var tutStepNow = tutorialActive() ? tutorialStep() : null;
      tutorialBeforeAttack(tutStepNow);
      var chapter = chapterOf();
      var level = state.species.level[attacker.kind];
      var maxT = maxTargetsOf(attacker.kind, level);
      var volley = opts.mode === 'volley';
      var countOk;
      if (volley) {
        countOk = attacker.kind === KIND.BISHOP && level >= 3;
      } else if (chapter === 2 && (attacker.kind === KIND.BISHOP ||
          (attacker.kind === KIND.ROOK && level >= 2))) {
        countOk = targets.length === 1;
      } else if (chapter === 2 && attacker.kind === KIND.QUEEN && level >= 2) {
        countOk = targets.length >= 1 && targets.length <= 2;
      } else {
        countOk = targets.length >= 1 && targets.length <= maxT;
      }
      if (!countOk) {
        sfx('error');
        setMessage(volley ? '四向齐射需要象达到 3 级。' : '目标数不对：最多可选 ' + Math.max(1, maxT) + ' 个。', 'error');
        return;
      }
      var atkPos = { row: attacker.row, col: attacker.col };
      var res;
      try {
        res = PROG.playerAttackAction(state, atkPos, targets, { mode: opts.mode });
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'error');
        refreshAll();
        return;
      }
      if (tutStepNow && state.chapter === 0 && state.level === 2 && tutStepNow.mode === 'attack') {
        var expectedCellsClear = (tutStepNow.cells || []).every(function (cell) {
          return !B.getCell(state.board, cell.row, cell.col);
        });
        if (attacker.kind !== tutStepNow.attackerKind || !expectedCellsClear) {
          if (TUT.retrySnapshot) tutorialAttackFail(tutStepNow);
          else tutorialFail(tutStepNow.failText || '这一击没有按训练要求完成。');
          return true;
        }
      }
      sfx('shoot');
      var dmg = C.plantAttackAt(attacker.kind, level, chapter);
      var hadCharge = false;
      var hadExecute = false;
      var hadVolley = volley;
      var hadTrample = false;
      var displayDmg = dmg;
      var animMs = 0;
      var hasChargeEvent = (res.events || []).some(function (ev) { return ev.type === 'charge'; });
      var chargeEv = (res.events || []).filter(function (ev) { return ev.type === 'charge'; })[0] || null;
      var chargeMotion = chargeEv ? rookChargeMotionPath(chargeEv, chargeEv.charges) : null;
      var chargeDur = chargeEv ? Math.min(1100, 260 + chargeMotion.segments * 40) : 0;
      var bulletEv = (res.events || []).filter(function (ev) { return ev.type === 'bullet'; })[0] || null;
      var bulletDur = bulletEv ? Math.min(760, 150 + (bulletEv.path || []).length * 55) : 0;
      var hadBullet = false;
      var bulletHitCount = 0;
      function stepDelay(step) {
        if (!step) return 0;
        if (chargeEv) return chargeDur * (step / chargeMotion.segments);
        if (bulletEv) return bulletDur * (step / Math.max(1, (bulletEv.path || []).length));
        return 0;
      }
      (res.events || []).forEach(function (ev) {
        if (ev.type === 'impact') {
          if (ev.damage > 0) displayDmg = ev.damage;
          if (chapter !== 2) pushFx({ type: 'beam', from: atkPos, to: ev.at, color: '#ffe558' });
          // 冲锋/子弹命中特效跟随投射物的位置延迟播放，避免在起步瞬间全部弹出
          if (!hasChargeEvent && !bulletEv) {
            pushFx({ type: 'ring', row: ev.at.row, col: ev.at.col, color: '#ffb84d' });
            pushFx({ type: 'float', row: ev.at.row, col: ev.at.col, text: '-' + fmtHp(ev.damage), color: '#ffd166' });
          }
        } else if (ev.type === 'trample') {
          hadTrample = true;
          pushFx({
            type: 'move',
            piece: motionPiece(attacker),
            path: [ev.from, ev.to],
            dur: 260,
            hideId: attacker.id
          });
          animMs = Math.max(animMs, 300);
          pushFx({ type: 'ring', row: ev.to.row, col: ev.to.col, color: '#ffcf4d', delay: 140 });
          pushFx({ type: 'float', row: ev.to.row, col: ev.to.col, text: '践踏他们！', color: '#ffe27a', delay: 120 });
        } else if (ev.type === 'beam') {
          pushFx({ type: 'beam', from: ev.from, to: ev.to, color: ev.mode === 'volley' ? '#ffb5ff' : '#ffe558' });
        } else if (ev.type === 'knockback') {
          var kbDelay = stepDelay(ev.step);
          pushFx({ type: 'beam', from: atkPos, to: ev.from, color: bulletEv || chargeEv ? '#8fd1ff' : '#ffe558', delay: kbDelay });
          pushFx({ type: 'ring', row: ev.from.row, col: ev.from.col, color: '#9c7bff', delay: kbDelay });
          pushFx({ type: 'float', row: ev.from.row, col: ev.from.col, text: '击退!', color: '#c9a7ff', delay: kbDelay });
          var kbMoves = ev.moved || [];
          kbMoves.forEach(function (mv, i) {
            var d = kbDelay + i * 55;
            pushFx({
              type: 'move',
              piece: { id: mv.id, kind: mv.kind, owner: mv.owner || D.OWNER.ZOMBIE, hp: 0, maxHp: 0 },
              path: [mv.from, mv.to],
              dur: 220,
              delay: d,
              hideId: mv.id,
              hideLead: d
            });
            animMs = Math.max(animMs, d + 220);
          });
          (ev.dead || []).forEach(function (dd, i) {
            var d2 = (kbMoves.length + i) * 55;
            pushFx({
              type: 'move',
              piece: { id: dd.id, kind: dd.kind, owner: dd.owner || D.OWNER.ZOMBIE, hp: 0, maxHp: 0 },
              path: [dd.from, dd.to],
              dur: 280,
              delay: d2,
              fade: true
            });
            animMs = Math.max(animMs, d2 + 280);
          });
        } else if (ev.type === 'charge') {
          hadCharge = true;
          pushFx({ type: 'beam', from: ev.from, to: ev.to, color: '#8fd1ff' });
          var motion = chargeMotion;
          pushFx({
            type: 'move',
            piece: motionPiece(attacker),
            path: motion.path,
            dur: chargeDur,
            hideId: attacker.id
          });
          animMs = Math.max(animMs, chargeDur);
          var pathCells = ev.path || [];
          (ev.hits || []).forEach(function (hit) {
            var idx = 0;
            for (var pi = 0; pi < pathCells.length; pi += 1) {
              if (pathCells[pi].row === hit.row && pathCells[pi].col === hit.col) { idx = pi; break; }
            }
            var at = chargeDur * ((idx + 1) / motion.segments);
            pushFx({ type: 'ring', row: hit.row, col: hit.col, color: '#8fd1ff', delay: at });
            pushFx({ type: 'float', row: hit.row, col: hit.col, text: '-' + fmtHp(hit.damage), color: '#bfe6ff', delay: at });
          });
          pushFx({ type: 'float', row: ev.to.row, col: ev.to.col, text: '冲锋!', color: '#8fd1ff', delay: chargeDur * 0.42 });
        } else if (ev.type === 'bullet') {
          hadBullet = true;
          bulletHitCount = (ev.hits || []).length;
          pushFx({ type: 'projectile', from: ev.from, to: ev.to, color: '#8fd1ff', dur: bulletDur });
          (ev.hits || []).forEach(function (hit) {
            var at = stepDelay(hit.step);
            pushFx({ type: 'ring', row: hit.row, col: hit.col, color: '#8fd1ff', delay: at });
            pushFx({ type: 'float', row: hit.row, col: hit.col, text: '-' + fmtHp(hit.damage), color: '#bfe6ff', delay: at });
          });
          animMs = Math.max(animMs, bulletDur + 160);
        } else if (ev.type === 'execute') {
          hadExecute = true;
          pushFx({ type: 'ring', row: ev.at.row, col: ev.at.col, color: '#ff4d4d' });
          pushFx({ type: 'float', row: ev.at.row, col: ev.at.col, text: '处决!', color: '#ff8a7a' });
        } else if (ev.type === 'recoil_move') {
          pushFx({
            type: 'move',
            piece: motionPiece(attacker),
            path: [ev.from, ev.to],
            dur: 240,
            hideId: attacker.id
          });
          animMs = Math.max(animMs, 240);
          pushFx({ type: 'ring', row: ev.to.row, col: ev.to.col, color: '#c9a7ff', delay: 160 });
          pushFx({ type: 'float', row: ev.to.row, col: ev.to.col, text: '反冲', color: '#c9a7ff', delay: 160 });
        } else if (ev.type === 'recoil_death') {
          pushFx({
            type: 'move',
            piece: motionPiece(attacker),
            path: [ev.from, ev.to || ev.from],
            dur: 320,
            fade: true
          });
          animMs = Math.max(animMs, 340);
          pushFx({ type: 'ring', row: ev.from.row, col: ev.from.col, color: '#ff6a55' });
          pushFx({ type: 'float', row: ev.from.row, col: ev.from.col, text: '坠海!', color: '#ff6a55', delay: 180 });
          pushFx({ type: 'shake', delay: 120 });
        }
      });
      if (res.trapAlly) {
        var trapAllyMsg = '友伤：' + UI.kindLabel(res.trapAlly.kind) + ' 踩中地板陷阱被处决！陷阱已消耗';
        pushFx({ type: 'ring', row: res.trapAlly.at.row, col: res.trapAlly.at.col, color: '#c07bff', delay: 180 });
        pushFx({ type: 'float', row: res.trapAlly.at.row, col: res.trapAlly.at.col, text: '友伤!', color: '#d6a3ff', delay: 220 });
        pushFx({ type: 'shake', delay: 180 });
        animMs = Math.max(animMs, 380);
        sfx('trap');
      }
      if (hadCharge) sfx('charge');
      if (hadExecute) sfx('execute');
      if (hadVolley) sfx('volley');
      if (res.killed.length > 0) {
        pushFx({ type: 'shake' });
        setTimeout(function () { sfx('die'); }, 80);
      }
      var hitCount = (res.events || []).filter(function (ev) {
        return ev.type === 'impact' || ev.type === 'execute';
      }).length;
      var msg;
      if (hadVolley) msg = '【象】四向齐射，命中 ' + hitCount + ' 个目标（-' + fmtHp(displayDmg) + '）';
      else if (hadBullet) msg = '【车】穿透子弹，命中 ' + bulletHitCount + ' 个目标（-' + fmtHp(displayDmg) + '）';
      else if (hadCharge) msg = '【车】冲锋，横扫路径上的僵尸';
      else if (hadExecute) msg = '【后】处决正前方两格目标';
      else if (chapter === 2 && attacker.kind === KIND.BISHOP) msg = '【象】射线穿透（-' + fmtHp(displayDmg) + '）';
      else msg = '【' + UI.kindLabel(attacker.kind) + '】攻击 ' + targets.length + ' 个目标（-' + fmtHp(displayDmg) + '）';
      if (res.killed.length) msg += ' · 击杀 ' + res.killed.length;
      if (res.knocked.length) msg += ' · 击退 ' + res.knocked.length;
      if (res.lost.length) msg += ' · 反冲坠海 ' + res.lost.length;
      if (hadTrample) msg += ' · 践踏他们！';
      if (res.extraTurn) msg += ' · 获得额外回合';
      if (typeof trapAllyMsg === 'string') msg += ' · ' + trapAllyMsg;
      if (res.bossTransform) {
        msg += ' · 船长变身！';
        (res.bossTransform.spawned || []).forEach(function (sp) {
          pushFx({ type: 'ring', row: sp.row, col: sp.col, color: '#ff7a4d' });
        });
        sfx('summon');
      }
      var greedy = collectGreedyRewards(res.greedyRewards, res.bossTransform);
      var greedySum = greedy.reduce(function (s, r) { return s + r.gold; }, 0);
      if (greedySum > 0) msg += ' · 贪婪金币 +' + greedySum;
      setMessage(msg, (res.killed.length || res.trapAlly) ? 'warn' : 'success');
      clearSelection();
      var coinsPlayed = false;
      function playCoinsOnce() {
        if (coinsPlayed) return;
        coinsPlayed = true;
        if (greedy.length) playGreedyCoins(greedy);
      }
      if (res.ended) {
        refreshAll();
        playCoinsOnce();
        if (state.phase === PHASE.LOST) {
          finishLose(typeof trapAllyMsg === 'string' ? trapAllyMsg + '……第 ' + state.level + ' 天失守。' : null);
          return;
        }
        handleWaveCleared();
        return;
      }
      function conclude() {
        if (tutorialAfterAttack(tutStepNow, res)) return;
        if (res.extraTurn) {
          ui.locked = false;
          setMessage(msg + ' · 践踏连击：你可以继续用这匹马攻击，或点「结束连击」交出回合。', 'success');
          refreshAll();
          return;
        }
        if (res.timePaused) {
          ui.locked = false;
          setMessage(msg + ' · 时空爆弹：僵尸时间暂停，你可以再行动一次。', 'success');
          refreshAll();
          return;
        }
        runZombiePhase();
      }
      if (animMs > 0) {
        ui.locked = true;
        var token = actionToken;
        refreshAll();
        playCoinsOnce();
        setTimeout(function () {
          if (token !== actionToken) return;
          conclude();
        }, Math.min(1350, animMs + 80));
        return;
      }
      refreshAll();
      playCoinsOnce();
      conclude();
    }

    function doSkipAction() {
      if (!state || state.phase !== PHASE.PLAYER_TURN || ui.locked) return;
      var hadChain = !!activeChain();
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
      setMessage(hadChain ? '你结束了践踏连击，交出本回合。' : '你选择跳过本回合行动。', 'info');
      refreshAll();
      if (res.ended) { handleWaveCleared(); return; }
      if (res.timePaused) {
        setMessage('时空爆弹：僵尸时间暂停，你可以再行动一次。', 'success');
        refreshAll();
        return;
      }
      runZombiePhase();
    }

    // —— 僵尸回合回放 ——
    function finishLose(msg) {
      ui.locked = true;
      meta.bestDay = Math.max(meta.bestDay, state.level);
      saveMetaSafe();
      sfx('lose');
      setMessage(msg || ('王被击倒……第 ' + state.level + ' 天失守。'), 'error');
      refreshAll();
      showResult();
    }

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
      var greedy = collectGreedyFromEvents(out.events);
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
          if (greedy.length) playGreedyCoins(greedy);
          handleWaveCleared();
          return;
        }
        setMessage('僵尸行动结束，回到你的回合。', 'info');
        refreshAll();
        if (greedy.length) playGreedyCoins(greedy);
        // 不在波中每个回合覆盖存档：若残局已必败，重载后会困死在同一个回合。
        // 存档点保留在每波开始（三选一/开局）与章节返回时。
      });
    }

    // —— 过关推进 ——
    function handleWaveCleared() {
      if (!state || state.phase !== PHASE.WON || ui.transitioning) return;
      if (state.chapter === 0 && state.level === 1 && tutorialActive()) {
        ui.transitioning = true;
        ui.locked = true;
        setMessage('训练官：4 只僵尸全部清理完毕！', 'success');
        refreshAll();
        return;
      }
      if (state.chapter === 0 && state.level === 2 && tutorialActive()) {
        ui.transitioning = true;
        ui.locked = true;
        setMessage('训练官：尸马被吃掉，第 2 关目标完成！', 'success');
        refreshAll();
        return;
      }
      if (state.chapter === 0 && state.level >= 3 && tutorialActive()) {
        var stepW = tutorialStep();
        if (!stepW) return;
        function resumePlayerTurn() {
          state.phase = PHASE.PLAYER_TURN;
          state.playerActed = false;
          state.result = null;
          ui.locked = false;
          ui.transitioning = false;
        }
        if (state.level === 3 && stepW.mode === 'barrage') {
          resumePlayerTurn();
          ui.locked = true;
          setMessage('弹幕清场！射线上的 11 只僵尸兵全部被清除。', 'success');
          refreshAll();
          var pressToken = actionToken;
          setTimeout(function () {
            if (pressToken !== actionToken || !tutorialActive()) return;
            var cur = tutorialStep();
            if (!cur || cur.mode !== 'barrage') return;
            var spawned = ST.spawnTrainingWave(state, D.TRAINING.waves.l3Press);
            spawned.forEach(function (sp) { pushFx({ type: 'ring', row: sp.row, col: sp.col, color: '#ff7a4d' }); });
            ui.locked = false;
            tutorialAdvanceTo('pawn_upgrade');
            setMessage('新的敌方小兵在 a8、b8、c8、d8 出现（共 4 只）！先补强：把【兵】升到 Lv4 并种下。', 'warn');
            refreshAll();
          }, 1000);
          return;
        }
        if (state.level === 3) {
          resumePlayerTurn();
          setMessage(stepW.mode === 'march' ? '又清掉一批僵尸——继续推进你的兵！' : '继续完成本关吧。', 'success');
          refreshAll();
          return;
        }
        if (state.level === 4) {
          ui.transitioning = true;
          ui.locked = true;
          sfx('wave');
          setMessage('H4 的僵尸象倒下，第 4 关目标完成！', 'success');
          tutorialAdvanceTo('tip');
          refreshAll();
          return;
        }
        if (state.level === 5 && stepW.id === 'second_strike') {
          resumePlayerTurn();
          ST.spawnTrainingLastWave(state, Math.random);
          tutorialAdvanceTo('last_wave');
          setMessage('僵尸后倒下了！但最后一波来了：敌方半场（第 5-8 行）每一格都堆满了僵尸车或僵尸后——紧急时刻！', 'warn');
          refreshAll();
          return;
        }
        if (state.level === 5 && stepW.id === 'last_wave') {
          resumePlayerTurn();
          tutorialAdvanceTo('tip');
          setMessage('推车×8 清空了全屏僵尸！', 'success');
          refreshAll();
          return;
        }
        resumePlayerTurn();
        setMessage('继续完成本关吧。', 'success');
        refreshAll();
        return;
      }
      if (state.chapter === 0) {
        ui.transitioning = true;
        ui.locked = true;
        sfx('wave');
        var lessonNow = trainingLessonNow();
        setMessage('训练 ' + state.level + '/' + D.TRAINING.days + ' 完成' +
          (lessonNow ? '：' + lessonNow.title : '') + '！', 'success');
        refreshAll();
        openTrainingLessonModal(lessonNow);
        return;
      }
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
        recordCurrentLevelStart();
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

    function chapterMapName(no) {
      if (no === 0) return D.TRAINING.name;
      var ch = D.CHAPTERS[(no || 1) - 1];
      return ch ? ch.theme : '';
    }

    // —— 训练场：完成一课 / 整场训练 ——
    function openTrainingLessonModal(lesson) {
      if (!lesson) { advanceTraining(); return; }
      var wrap = UI.el('div', 'result-body');
      wrap.appendChild(UI.el('p', 'result-sub', lesson.done));
      var next = state.level < D.TRAINING.days ? D.trainingLevel(state.level + 1) : null;
      if (next) {
        wrap.appendChild(UI.el('p', 'panel-sub', '下一课「' + next.title + '」：' + next.hint));
      } else {
        wrap.appendChild(UI.el('p', 'panel-sub', '训练场 5 关全部完成！点「完成训练」查看毕业总结，之后可以回到选关重温任意一关，也可以前往「经典模式」第一章开始 20 天防线。'));
      }
      var row = UI.el('div', 'modal-actions');
      if (state.level < D.TRAINING.days) {
        var backBtn = UI.el('button', 'btn', '返回选关');
        backBtn.type = 'button';
        backBtn.addEventListener('click', exitToTrainingSelect);
        row.appendChild(backBtn);
      }
      var btn = UI.el('button', 'btn primary', state.level < D.TRAINING.days ? '进入下一关' : '完成训练');
      btn.type = 'button';
      btn.addEventListener('click', advanceTraining);
      row.appendChild(btn);
      wrap.appendChild(row);
      UI.openModal(wrap, {
        title: '训练完成 · 第 ' + state.level + '/' + D.TRAINING.days + ' 关「' + lesson.title + '」',
        dismissible: false,
        wide: true
      });
    }

    function advanceTraining() {
      if (!state || state.chapter !== 0) return;
      UI.closeModal();
      tutorialStop();
      cancelModeSilent();
      clearSelection();
      ui.layoutPick = null;
      actionToken += 1;
      if (state.level >= D.TRAINING.days) {
        state.phase = PHASE.WON;
        state.result = 'WON';
        ui.transitioning = false;
        ui.locked = false;
        finishAdventure();
        return;
      }
      startTrainingLevel(state.level + 1);
    }

    function showTrainingResult() {
      if (!state) return;
      ui.locked = true;
      var wrap = UI.el('div', 'result-body');
      wrap.appendChild(UI.el('p', 'result-sub',
        '训练场 ' + D.TRAINING.days + ' 关全部完成！你已经学会：布阵与先手、后·弹幕与兵升变、马的践踏连击、金币人 / 贪婪之瞳 / 时空爆弹 / 推车。'));
      wrap.appendChild(UI.el('p', 'panel-sub',
        '可以回到选关重温任意一关，也可以前往「经典模式」第一章「草地家园」，开始真正的 20 天防线。'));
      var row = UI.el('div', 'modal-actions');
      var go = UI.el('button', 'btn primary', '回到选关');
      go.type = 'button';
      go.addEventListener('click', exitToTrainingSelect);
      var again = UI.el('button', 'btn', '重温训练');
      again.type = 'button';
      again.addEventListener('click', function () { startTrainingLevel(1); });
      row.appendChild(go);
      row.appendChild(again);
      wrap.appendChild(row);
      UI.openModal(wrap, { title: '训练营结束！', dismissible: false, wide: true });
    }

    function finishAdventure() {
      if (state.chapter === 0) {
        meta.trainingDone = true;
        saveMetaSafe();
        saveToBoundSlot();
        sfx('win');
        setMessage('训练场 ' + D.TRAINING.days + ' 关全部完成！', 'success');
        refreshAll();
        showTrainingResult();
        return;
      }
      var chapterNo = state.chapter === 2 ? 2 : 1;
      meta.chaptersCleared = meta.chaptersCleared || {};
      meta.chaptersCleared[chapterNo] = true;
      meta.bestDay = Math.max(meta.bestDay, D.totalLevels(state.chapter));
      var score = PROG.computeScore(state);
      if (score > meta.bestScore) meta.bestScore = score;
      saveMetaSafe();
      saveToBoundSlot();
      sfx('win');
      setMessage('第 ' + chapterNo + ' 章「' + chapterMapName(chapterNo) + '」' +
        D.totalLevels(state.chapter) + ' 天全部通关！', 'success');
      refreshAll();
      ui.locked = true;
      var story = D.STORY && D.STORY[chapterNo];
      if (story && story.ending) {
        openStoryModal(story.ending, '查看结算', showResult);
      } else {
        showResult();
      }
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
      if (isTraining() && isWin) { showTrainingResult(); return; }
      var training = isTraining();
      var chapterNo = training ? 0 : (state.chapter || 1);
      var wrap = UI.el('div', 'result-body');
      var totalDays = D.totalLevels(state.chapter);
      var unit = levelUnit();
      wrap.appendChild(UI.el('p', 'result-sub', training
        ? '训练第 ' + state.level + ' 关失守。选关直入即可立刻重来，训练场不会影响正式进度！'
        : (isWin
          ? (chapterNo === 1
            ? '你完成了第 1 章「' + chapterMapName(1) + '」全部 20 天，第 2 章「激情轮船」已解锁！'
            : '你完成了第 ' + chapterNo + ' 章「' + chapterMapName(chapterNo) + '」全部 20 天，下一章内容制作中，敬请期待。')
          : '你的王倒下了。调整阵型与升级路线，再来一次！')));

      var stats = UI.el('div', 'result-stats');
      stats.appendChild(kvRow(training ? '到达关卡' : '到达天数', '第 ' + state.level + ' ' + unit + ' / ' + totalDays));
      stats.appendChild(kvRow('击杀僵尸', state.stats.kills));
      stats.appendChild(kvRow('剩余金币', state.gold));
      if (!training) {
        var score = PROG.computeScore(state);
        if (isWin) {
          var e = D.economyForChapter(chapterOf());
          stats.appendChild(kvRow('清关分', totalDays + ' × ' + e.SCORE_PER_LEVEL));
          stats.appendChild(kvRow('击杀分', state.stats.kills + ' × ' + e.SCORE_PER_KILL));
          var liq = PROG.liquidationValue(state);
          if (liq > 0) stats.appendChild(kvRow('植物清算', liq));
          stats.appendChild(kvRow('通关奖金', e.SCORE_WIN_BONUS));
        }
        stats.appendChild(kvRow('总得分', score));
      }
      wrap.appendChild(stats);

      if (runSlot) {
        var slotPlace = training ? '训练场' : '第 ' + runSlot.chapter + ' 章';
        wrap.appendChild(UI.el('p', 'panel-sub', isWin
          ? '通关记录已写入 ' + slotPlace + ' · 槽位 ' + runSlot.slot + '。'
          : '本局最后一次自动存档保留在 ' + slotPlace + ' · 槽位 ' + runSlot.slot + '，可从章节界面重新打开或删除。'));
      }

      if (ui.debugUsed) wrap.appendChild(UI.el('p', 'result-debug', '（本次进度使用过 debug 调试）'));

      var row = UI.el('div', 'modal-actions');
      if (isWin) {
        var back1 = UI.el('button', 'btn primary', '返回章节');
        back1.type = 'button';
        back1.addEventListener('click', exitToChapters);
        row.appendChild(back1);
      } else if (training) {
        var retryL = UI.el('button', 'btn primary', '重新开始本关');
        retryL.type = 'button';
        retryL.addEventListener('click', function () { startTrainingLevel(state.level); });
        row.appendChild(retryL);
        var backT = UI.el('button', 'btn', '返回选关');
        backT.type = 'button';
        backT.addEventListener('click', exitToTrainingSelect);
        row.appendChild(backT);
      } else {
        if (runLevelStarts[state.level]) {
          var rewindBtn = UI.el('button', 'btn', '回到第 ' + state.level + ' ' + unit + '开头');
          rewindBtn.type = 'button';
          rewindBtn.addEventListener('click', function () { confirmRewind(state.level, showResult); });
          row.appendChild(rewindBtn);
        }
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
        title: isWin ? '冒险胜利！' : (training ? '训练第 ' + state.level + ' 关 失败' : '第 ' + state.level + ' 天 失守'),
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
          if (!B.getCell(state.board, r, c) && !SH.trapAt(state, r, c)) out.push({ row: r, col: c });
        }
      }
      return out;
    }

    function armShovelMode() {
      if (!shopOpen()) return;
      ui.gainerArmed = null;
      ui.cartX8Armed = false;
      ui.itemArmed = null;
      ui.mode = 'SHOVEL';
      ui.pendingKind = null;
      ui.placeHints = [];
      clearSelection();
      sfx('click');
      var shovel = state.chapterState && state.chapterState.shovel;
      var shovelMsg = '铲子：点击目标植物，或把铲子拖到植物上铲除（半价返还，王不可铲除）。';
      if (shovel && shovel.type === 'SHOVEL_GOLD') {
        shovelMsg = '金铲：点击植物铲除（半价返还）；也可点击非水手长 / 船长僵尸强杀，剩余强杀 ' +
          shovel.goldKills + ' 次。';
      } else if (shovel && shovel.usesLeft > 0) {
        shovelMsg = '铲子：点击目标植物铲除（半价返还，王不可铲除）；剩余 ' + shovel.usesLeft + ' 次。';
      }
      setMessage(shovelMsg, 'info');
      refreshAll();
    }

    // 调整布局：点植物 → 点白方 1-4 行空位，免费且不限次数；兵仍限第 2 行
    function layoutCellValid(piece, sq) {
      if (B.getCell(state.board, sq.row, sq.col)) return 'occupied';
      if (sq.row < D.PLANT_ROW_MIN || sq.row > D.PLANT_ROW_MAX) return 'row';
      if (piece.kind === KIND.PAWN && sq.row !== D.PAWN_PLANT_ROW) return 'pawnrow';
      if (SH.trapAt(state, sq.row, sq.col)) return 'trap';
      return null;
    }

    function layoutMove(from, to) {
      var piece = B.getCell(state.board, from.row, from.col);
      if (!piece || piece.owner !== D.OWNER.PLANT) {
        ui.layoutPick = null;
        refreshAll();
        return;
      }
      if (tutorialActive() && state.level === 2) {
        var layoutStep = tutorialStep();
        var expected = layoutStep && layoutStep.mode === 'layout' &&
          layoutStep.species === piece.kind &&
          from.row === layoutStep.from.row && from.col === layoutStep.from.col &&
          to.row === layoutStep.cell.row && to.col === layoutStep.cell.col;
        if (!expected) {
          ui.layoutPick = null;
          sfx('error');
          setMessage(layoutStep && layoutStep.mode === 'layout'
            ? '训练官：请把【' + UI.kindLabel(layoutStep.species) + '】从 ' +
              tutorialCellName(layoutStep.from) + ' 移到 ' + tutorialCellName(layoutStep.cell) + '。'
            : '训练官：现在不是调整站位的时候。', 'warn');
          refreshAll();
          return;
        }
      }
      var invalid = layoutCellValid(piece, to);
      if (invalid) {
        sfx('error');
        if (invalid === 'occupied') setMessage('目标格已被占用，无法移动到该位置。', 'warn');
        else if (invalid === 'row') setMessage('布局调整只能移动到白方 1-4 行。', 'warn');
        else if (invalid === 'trap') setMessage('该格已布置地板陷阱，不能放植物。', 'warn');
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
      setMessage('种植成功：【' + UI.kindLabel(kind) + '】@ ' + B.toAlgebraic(sq.row, sq.col) + '，-' + specOf(kind).cost + ' 金币。', 'success');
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
      if (tutorialActive()) {
        tilePress = null;
        setMessage('训练官：本关请点击兵种卡，再点击棋盘格。', 'info');
        return;
      }
      ui.dragKind = { kind: kind };
      ui.mode = 'IDLE';
      ui.pendingKind = null;
      ui.placeHints = [];
      ui.energyConfirmKind = null;
      ui.cartX8Armed = false;
      ui.gainerArmed = null;
      ui.itemArmed = null;
      clearSelection();
      lastPointer.x = e.clientX;
      lastPointer.y = e.clientY;
      sfx('click');
      if (kind === KIND.KING) {
        setMessage('拖动【王】到白方 1-4 行空格放下。', 'info');
      } else {
        setMessage('拖动【' + UI.kindLabel(kind) + '】到棋盘绿格种下（' + specOf(kind).cost + ' 金）。', 'info');
      }
      refreshAll();
    }

    // —— 道具拖拽：药水 → 兵种卡；推车 → 指定列；推车×8 → 任意格触发 ——
    function startItemDrag(id, e) {
      if (!state || !ui || !shopOpen()) { itemProbe = null; return; }
      if (tutorialActive() && !tutorialAllowsItem(id)) {
        itemProbe = null;
        setMessage('训练官：现在请按浮窗提示使用道具。', 'info');
        return;
      }
      ui.dragItem = { id: id };
      ui.dragKind = null;
      ui.cartX8Armed = false;
      ui.gainerArmed = null;
      ui.itemArmed = null;
      lastPointer.x = e.clientX;
      lastPointer.y = e.clientY;
      sfx('click');
      if (id === 'SUPER_POTION') setMessage('药水：拖到兵种卡上，使其瞬间满级。', 'info');
      else if (id === 'CART') setMessage('推车：拖到棋盘某一列，清除该列僵尸。', 'info');
      else if (id === 'STEEL_ARM') setMessage('钢铁之臂：拖到一个植物上装备（仅本关生效、铲除不退装备费；象不后撤、马不践踏，车仍可冲撞；王/后不可装备）。', 'info');
      else if (id === 'TRAP') setMessage('地板陷阱：拖到棋盘上的一个空格布置（不能有僵尸或植物；全盘任意行）。', 'info');
      else if (id === 'QUEEN_BARRAGE') setMessage('后·弹幕：拖到场上的后身上，向八个方向发射穿透弹幕。', 'info');
      else setMessage('推车×8：拖到棋盘任意处，清空全屏僵尸！', 'info');
      refreshAll();
    }

    function dropItemAt(id, x, y) {
      if (id === 'SUPER_POTION') {
        var el = document.elementFromPoint(x, y);
        var tileEl = el && el.closest ? el.closest('.species-tile[data-kind]') : null;
        if (!tileEl) { setMessage('已取消药水。', 'info'); refreshAll(); return; }
        var kind = tileEl.dataset.kind;
        if (kind === KIND.KING && chapterOf() !== 2) {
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
      if (id === 'QUEEN_BARRAGE') {
        var queen = B.getCell(state.board, sq.row, sq.col);
        if (!queen || queen.owner !== D.OWNER.PLANT || queen.kind !== KIND.QUEEN) {
          sfx('error');
          setMessage('后·弹幕需要拖到场上的后身上才能发动。', 'warn');
          refreshAll();
          return;
        }
        fireQueenBarrage();
        return;
      }
      if (id === 'CART') { buyCartColumn(sq.col); return; }
      if (id === 'CART_X8') { buyItemClick('CART_X8'); return; }
      if (id === 'TRAP') { tryTrap(sq); return; }
      if (id === 'STEEL_ARM') { trySteelArm(sq); return; }
      refreshAll();
    }

    function trySteelArm(sq) {
      if (!state || !ui) return;
      if (!shopOpen()) return;
      try {
        var res = SH.buyItem(state, 'STEEL_ARM', { row: sq.row, col: sq.col });
        sfx('buy');
        pushFx({ type: 'ring', row: sq.row, col: sq.col, color: '#b9c8d8' });
        setMessage('已装备钢铁之臂：' + UI.kindLabel(B.getCell(state.board, sq.row, sq.col).kind) +
          ' @ ' + B.toAlgebraic(sq.row, sq.col) + '（-' + res.price + ' 金币，场上 ' +
          SH.steelArmCount(state) + '/' + D.CH2_ECONOMY.STEEL_ARM_MAX + '）', 'success');
        if (SH.steelArmCount(state) >= D.CH2_ECONOMY.STEEL_ARM_MAX) ui.mode = 'IDLE';
        refreshAll();
      } catch (err) {
        sfx('error');
        setMessage(UI.reasonText(err), 'warn');
        refreshAll();
      }
    }

    function endChainIfShoveled(chainBefore, piece, row, col) {
      if (!chainBefore || chainBefore.row !== row || chainBefore.col !== col) return null;
      if (!piece || piece.kind !== KIND.KNIGHT) return null;
      return PROG.endKnightChainByRemoval(state);
    }

    function afterChainRemoval(fin, msg) {
      if (!fin) return false;
      if (fin.ended) { handleWaveCleared(); return true; }
      if (fin.timePaused) {
        setMessage(msg + ' 时空爆弹：僵尸时间暂停，你可以再行动一次。', 'success');
        refreshAll();
        return true;
      }
      setMessage(msg + ' 践踏连击结束，僵尸开始行动。', 'warn');
      runZombiePhase();
      return true;
    }

    function tryShovel(sq) {
      var piece = B.getCell(state.board, sq.row, sq.col);
      if (!state) return;
      if (tutorialActive()) {
        var shovelStep = tutorialStep();
        var tutorialShovelOk = false;
        if (shovelStep && shovelStep.mode === 'shovel') {
          tutorialShovelOk = sq.row === shovelStep.cell.row && sq.col === shovelStep.cell.col &&
            !!piece && piece.owner === D.OWNER.PLANT && piece.kind === shovelStep.species;
        } else if (shovelStep && tutorialAllowsItem('SHOVEL')) {
          tutorialShovelOk = !!piece && piece.owner === D.OWNER.PLANT && piece.kind !== KIND.KING;
        }
        if (!tutorialShovelOk) {
          sfx('error');
          setMessage(shovelStep && shovelStep.mode === 'shovel'
            ? '训练官：本课请铲除 ' + tutorialCellName(shovelStep.cell) + ' 的【' +
              UI.kindLabel(shovelStep.species) + '】。'
            : '训练官：现在请按浮窗提示操作。', 'warn');
          refreshAll();
          return;
        }
      }
      if (chapterOf() === 2) {
        if (piece && piece.owner === D.OWNER.ZOMBIE) {
          try {
            var killed = SH.goldKillZombie(state, sq.row, sq.col);
            sfx('slay');
            pushFx({ type: 'ring', row: sq.row, col: sq.col, color: '#ffd94d' });
            pushFx({ type: 'float', row: sq.row, col: sq.col, text: '强杀!', color: '#ffe27a' });
            setMessage('金铲强杀【' + UI.kindLabel(killed.piece.kind) + '】@ ' + B.toAlgebraic(sq.row, sq.col) +
              '，剩余强杀 ' + killed.goldKills + ' 次。', 'success');
            var ended = PROG.checkEndOfLevel(state);
            refreshAll();
            if (killed.greedyReward) playGreedyCoins([killed.greedyReward]);
            if (ended && state.phase === PHASE.WON) handleWaveCleared();
          } catch (err) {
            sfx('error');
            setMessage(UI.reasonText(err), 'warn');
          }
          return;
        }
        try {
          var chainBefore = PROG.getKnightChain(state);
          var res = SH.useShovelOnPlant(state, sq.row, sq.col);
          var chainFin = endChainIfShoveled(chainBefore, res.piece, sq.row, sq.col);
          sfx('buy');
          pushFx({ type: 'ring', row: sq.row, col: sq.col, color: '#c9a7ff' });
          var left = res.shovel ? (res.shovel.type === 'SHOVEL_GOLD' ? '无限' :
            (res.shovel.usesLeft > 0 ? res.shovel.usesLeft + ' 次' : '0 次')) : '已用完';
          var shovelMsg = '已铲除【' + UI.kindLabel(res.piece.kind) + '】@ ' + B.toAlgebraic(sq.row, sq.col) +
            '，返还 ' + res.refund + ' 金币；铲子剩余：' + left + '。';
          setMessage(shovelMsg, 'success');
          if (!res.shovel) ui.mode = 'IDLE';
          ui.dragShovel = false;
          clearSelection();
          refreshAll();
          afterChainRemoval(chainFin, shovelMsg);
        } catch (err) {
          sfx('error');
          setMessage(UI.reasonText(err), 'warn');
        }
        return;
      }
      try {
        var chainBefore1 = PROG.getKnightChain(state);
        var refund = SH.sellPlant(state, sq.row, sq.col);
        var chainFin1 = chainBefore1 && chainBefore1.row === sq.row && chainBefore1.col === sq.col &&
          piece && piece.kind === KIND.KNIGHT ? PROG.endKnightChainByRemoval(state) : null;
        sfx('buy');
        var sellMsg = '已铲除【' + UI.kindLabel(piece.kind) + '】@ ' + B.toAlgebraic(sq.row, sq.col) +
          '，返还 ' + refund + ' 金币。';
        setMessage(sellMsg, 'success');
        ui.mode = 'IDLE';
        ui.dragShovel = false;
        clearSelection();
        refreshAll();
        afterChainRemoval(chainFin1, sellMsg);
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
      ui.gainerArmed = null;
      ui.itemArmed = null;
      if (ui.cartX8Armed) { buyItemClick('CART_X8'); return; }
      ui.cartX8Armed = true;
      sfx('click');
      if (chapterOf() === 2 && state.level === 20) {
        setMessage('推车×8：第 20 天首次使用会清空召唤物并将船长打入变身；再点一次确认。', 'warn');
      } else {
        setMessage('推车×8：清空全屏僵尸直接过关。再点一次确认，或直接把推车×8拖到棋盘上触发。', 'warn');
      }
      refreshAll();
      setTimeout(function () {
        if (!ui || !ui.cartX8Armed) return;
        ui.cartX8Armed = false;
        refreshAll();
      }, 3000);
    }

    function buyItemClick(itemId) {
      if (!shopOpen()) return;
      var chapter = chapterOf();
      var spec = D.itemSpec(chapter, itemId);
      if (!spec) return;
      ui.itemArmed = null;
      if (itemId === 'SUPER_POTION') {
        ui.cartX8Armed = false;
        ui.gainerArmed = null;
        ui.mode = 'POTION_KIND';
        ui.pendingKind = null;
        ui.placeHints = [];
        ui.cartCol = 0;
        clearSelection();
        sfx('click');
        setMessage(spec.name + '（' + spec.cost + ' 金币）：点一个兵种卡使其瞬间满级' +
          (chapter === 2 ? '（可对王使用）' : '') + '，也可以把药水直接拖到兵种卡上。', 'info');
        refreshAll();
        return;
      }
      if (itemId === 'CART') {
        if (chapter === 2 && state.level === 20) {
          sfx('error');
          setMessage('第 20 天船长甲板禁止使用小推车。', 'warn');
          return;
        }
        ui.cartX8Armed = false;
        ui.gainerArmed = null;
        ui.mode = 'CART';
        ui.pendingKind = null;
        ui.placeHints = [];
        clearSelection();
        sfx('click');
        setMessage('小推车（' + spec.cost + ' 金币）：点击要清除的列，或把推车拖到棋盘该列上。', 'info');
        refreshAll();
        return;
      }
      if (itemId === 'STEEL_ARM') {
        armSteelMode();
        return;
      }
      if (chapter === 2 && (itemId === 'SHOVEL_WOOD' || itemId === 'SHOVEL_IRON' || itemId === 'SHOVEL_GOLD')) {
        buyShovel(itemId);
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
      var spec = D.itemSpec(chapterOf(), res.itemId);
      var msg = '购买成功：' + (spec ? spec.name : res.itemId) + (res.price > 0 ? '（-' + res.price + ' 金币）' : '（免费）');
      if (res.clearedZombies > 0) {
        msg += '，清除 ' + res.clearedZombies + ' 只僵尸';
        pushFx({ type: 'shake' });
      }
      if (res.bossTransform) {
        msg += '；船长 HP 归零，变身！新一批僵尸涌上甲板';
        pushFx({ type: 'shake' });
        (res.bossTransform.spawned || []).forEach(function (sp) {
          pushFx({ type: 'ring', row: sp.row, col: sp.col, color: '#ff7a4d' });
        });
        sfx('summon');
      }
      if (res.itemId === 'GREEDY_EYE') {
        msg = '贪婪之瞳已激活（-' + res.price + ' 金币）：非推车每击杀 1 个僵尸掉 ' + D.GREEDY_KILL_GOLD + ' 金币。';
      } else if (res.itemId === 'TIME_BOMB') {
        msg = '时空爆弹已启动（-' + res.price + ' 金币）：本次行动结束后，僵尸时间暂停，你可以连续行动两回合；本关仅限一次。';
      }
      setMessage(msg, 'success');
      var greedy = collectGreedyRewards([], res.bossTransform);
      if (res.clearedZombies > 0) {
        var ended = PROG.checkEndOfLevel(state);
        refreshAll();
        if (greedy.length) playGreedyCoins(greedy);
        if (ended && state.phase === PHASE.WON) { handleWaveCleared(); return; }
        return;
      }
      refreshAll();
      if (greedy.length) playGreedyCoins(greedy);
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
      ui.gainerArmed = null;
      ui.itemArmed = null;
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
      if (isTraining()) tutorialStop();
      UI.closeModal();
      maybeSaveOnExit();
      hide();
      onExit('chapters');
    }

    // 训练场专用：离开战斗并直接打开 5 关选关弹窗
    function exitToTrainingSelect() {
      tutorialStop();
      UI.closeModal();
      maybeSaveOnExit();
      hide();
      onExit('chapters');
      if (deps.onOpenTrainingSelect) deps.onOpenTrainingSelect();
    }

    // —— 回溯：每关开头快照 ——
    function levelSnapshotTime(level) {
      var snap = runLevelStarts[level];
      if (!snap || !snap.ts) return '';
      return String(snap.ts).slice(0, 16).replace('T', ' ');
    }

    function rewindToLevel(level) {
      if (!state || !runSlot) return false;
      var keepDebug = !!(ui && ui.debugUsed);
      var keepDebugOn = !!(ui && ui.debugOn);
      var cur = STORE.toSaveData(state, { debugUsed: keepDebug, levelStarts: runLevelStarts });
      var next = STORE.rewindSaveData(cur, level);
      if (!next) {
        setMessage('回溯失败：找不到第 ' + level + ' 天的开头快照。', 'error');
        return false;
      }
      actionToken += 1;
      replay.skip();
      UI.closeModal();
      var nextState = ST.createGameState({ chapter: next.chapter === 0 ? 0 : (next.chapter || 1), level: 1 });
      STORE.applySaveData(nextState, next);
      state = nextState;
      runLevelStarts = JSON.parse(JSON.stringify(next.levelStarts || {}));
      resetUi();
      ui.debugUsed = keepDebug || !!next.debugUsed;
      ui.debugOn = keepDebugOn;
      applyChapterTheme();
      if (audio && audio.startBgm) audio.startBgm(state.chapter);
      if (state.chapter === 0 && (state.level === 1 || state.level === 2) &&
          state.phase === PHASE.PLACEMENT) {
        tutorialStart();
        saveToBoundSlot();
        sfx('turn');
        return true;
      }
      var msg = '已回溯到第 ' + level + ' ' + levelUnit() + '开头：之后的进度已清除，无法恢复。';
      if (!R.findKing(state.board)) msg += ' 请先在白方 1-4 行放置你的王。';
      setMessage(msg, 'warn');
      saveToBoundSlot();
      sfx('turn');
      refreshAll();
      return true;
    }

    function confirmRewind(level, backFn) {
      var unit = levelUnit();
      var text = '回到第 ' + level + ' ' + unit + '开头？' + (level < state.level
        ? '第 ' + level + ' ' + unit + '之后的进度与回溯点将被清除，'
        : '第 ' + level + ' ' + unit + '当前已进行的进度将被清除，') + '且无法撤销。';
      UI.confirmModal({
        title: '确认回溯',
        text: text,
        okText: '确认回溯',
        cancelText: '取消',
        danger: true,
        onOk: function () { rewindToLevel(level); },
        onCancel: function () { if (backFn) backFn(); }
      });
    }

    function openRewindPicker() {
      if (!state) return;
      var unit = levelUnit();
      var levels = STORE.levelStartLevels(runLevelStarts);
      var wrap = UI.el('div', 'save-body');
      wrap.appendChild(UI.el('p', 'panel-sub', levels.length
        ? '选择要回到的' + (isTraining() ? '关卡' : '天数') + '开头。回溯后，所选' + (isTraining() ? '关卡' : '天数') + '之后的进度与回溯点会被清除，且无法恢复。'
        : '当前存档还没有可回溯的关卡开头（旧版存档会在进入下一关后开始记录）。'));
      levels.forEach(function (lv) {
        var row = UI.el('div', 'save-row');
        var info = UI.el('div', 'save-info');
        info.appendChild(UI.el('span', 'save-name', '第 ' + lv + ' ' + unit + ' 开头'));
        var bits = [];
        if (lv === state.level) bits.push(isTraining() ? '当前关卡' : '当前天数');
        var t = levelSnapshotTime(lv);
        if (t) bits.push('快照 ' + t);
        info.appendChild(UI.el('span', 'save-sub', bits.join(' · ') || '—'));
        row.appendChild(info);
        var actions = UI.el('div', 'save-actions');
        var btn = UI.el('button', 'btn small' + (lv === state.level ? ' primary' : ''),
          lv === state.level ? '回到本关开头' : '回溯到第 ' + lv + ' ' + unit);
        btn.type = 'button';
        btn.addEventListener('click', function () { confirmRewind(lv, openRewindPicker); });
        actions.appendChild(btn);
        row.appendChild(actions);
        wrap.appendChild(row);
      });
      var foot = UI.el('div', 'modal-actions');
      var back = UI.el('button', 'btn', '返回');
      back.type = 'button';
      back.addEventListener('click', confirmExit);
      foot.appendChild(back);
      wrap.appendChild(foot);
      UI.openModal(wrap, { title: '回溯关卡', wide: true });
    }

    function confirmExit() {
      if (!state) { exitToChapters(); return; }
      if (isTraining()) {
        var tw = UI.el('div', 'modal-body');
        tw.appendChild(UI.el('p', 'modal-text',
          '训练场不使用存档槽，也不会影响正式进度。可以随时回到选关，重选任意一关从「刚进关」的局面重新开始。'));
        var trow = UI.el('div', 'modal-actions');
        var resumeBtn = UI.el('button', 'btn primary', '继续训练');
        resumeBtn.type = 'button';
        resumeBtn.addEventListener('click', UI.closeModal);
        trow.appendChild(resumeBtn);
        var selectBtn = UI.el('button', 'btn danger-ghost', '返回选关');
        selectBtn.type = 'button';
        selectBtn.addEventListener('click', exitToTrainingSelect);
        trow.appendChild(selectBtn);
        tw.appendChild(trow);
        UI.openModal(tw, { title: '游戏菜单' });
        return;
      }
      var wrap = UI.el('div', 'modal-body');
      wrap.appendChild(UI.el('p', 'modal-text',
        '布阵阶段的进度会自动保存到当前存档槽。也可以回溯到某一关的开头——回溯会清除之后的进度，且无法恢复。'));
      var row = UI.el('div', 'modal-actions');
      var backBtn = UI.el('button', 'btn primary', '继续游戏');
      backBtn.type = 'button';
      backBtn.addEventListener('click', UI.closeModal);
      row.appendChild(backBtn);
      var rwBtn = UI.el('button', 'btn', '回溯关卡');
      rwBtn.type = 'button';
      rwBtn.disabled = STORE.levelStartLevels(runLevelStarts).length === 0;
      rwBtn.addEventListener('click', openRewindPicker);
      row.appendChild(rwBtn);
      var exitBtn = UI.el('button', 'btn danger-ghost', '返回章节');
      exitBtn.type = 'button';
      exitBtn.addEventListener('click', exitToChapters);
      row.appendChild(exitBtn);
      wrap.appendChild(row);
      UI.openModal(wrap, { title: '游戏菜单' });
    }

    // —— 教学（分页，常驻入口，不主动弹出） ——
    var HELP_PAGES = [
      {
        glyph: '♞',
        title: '攻击僵尸',
        lines: [
          '你的回合：点带金环的植物，再点红格里的僵尸开火；也可以直接把植物拖到红格（攻击）或蓝点（移动）上松开。象/车/后可一次选多个目标。',
          '能被打到的僵尸脚下有橙色圈印；双击僵尸 = 自动用攻击力最高的植物攻击它（先手开波前同样可用）。',
          '每回合只有 1 株植物能行动；不想动就点「跳过行动」。',
          '马 Lv2 起可移动；击杀 1-4 行僵尸会「践踏他们」，Lv3 触发后可继续用这匹马连击，Lv4 践踏后本轮攻击力临时变为 999。'
        ]
      },
      {
        glyph: '⛏',
        title: '购买植物与道具',
        lines: [
          '点兵种卡选兵种，再点棋盘绿格种下；也可以直接把兵种卡拖到棋盘格子上。',
          '兵只能种在第 2 行；马/象/车/后限白方 1-4 行；每种植物有场上数量上限。',
          '道具可点击或拖拽：药水拖到兵种卡秒满级；推车拖到棋盘清一列；推车×8 点击需再点一次确认、拖到棋盘直接清屏；铲子拖到植物上半价返还。',
          '贪婪之瞳 / 时空爆弹也需再点一次确认购买；贪婪之瞳：非推车每击杀 1 个僵尸掉 25 金币；时空爆弹：本回合结束后僵尸暂停一回合，每关限一次；后·弹幕：后 Lv2+ 时双击道具或拖到后身上，消耗 400 金币与本次行动。',
          '所有二级僵尸（含第一章二级兵）首次受击免疫伤害并被击退一格；单次伤害超过其 10 倍生命时免疫失效（如后处决、践踏 999）。第二章车 Lv2 发射一颗穿透子弹，Lv3 起冲撞一次。',
          '钢铁之臂：装备植物本关免疫伤害且战斗中不能移动；会禁锢象的后撤步与马的践踏连击，但不会阻止车的冲撞；仅装备的关卡生效，铲除只按植物半价返还。',
          '地板陷阱（第二章）：点道具卡再点棋盘空格（或把道具拖到空格）布置，该格必须没有僵尸和植物，全盘 1-8 行任意格；场上最多 1 个、触发前不能再买；僵尸踩中即死，船长 -1/3 最大生命；植物踩中同样会被处决（陷阱格不能种 / 移 / 升变植物）。'
        ]
      },
      {
        glyph: '☀',
        title: '升级植物',
        lines: [
          '点兵种卡出现「＋能量」确认，再点一次买 1 能量（可连续点）；能量集满自动升级，攻/血提升。',
          '兵 Lv4 首次从第 2 行出发可以走一格或两格（两格路径必须为空）。',
          '开局能量豆：拖到兵种卡 = 该兵种 +1 能量；拖到棋盘 = 调整站位（拖动植物换位）。',
          '不用能量豆、直接点植物（或双击可攻击的僵尸、把植物拖到僵尸上松开）= 先下手为强，本波由你先行动。'
        ]
      },
      {
        glyph: '♔',
        title: '守住你的王',
        lines: [
          '王不能攻击、移动或被铲除；王被击倒即失守。',
          '清空场上所有僵尸即进入下一天，共 20 天；训练场为 5 个关卡，完成目标即过关。',
          '兵走到第 8 行可升变为马/象/车/后，落回白方 1-4 行；进度会自动存档。',
          '右上角「菜单」→「回溯关卡」可回到本关或更早关卡的开头；确认后该关之后的进度会被清除，不可撤销。'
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
      if (audio && !next && state && audio.startBgm) audio.startBgm(state.chapter);
      meta.muted = next;
      saveMetaSafe();
      updateSoundBtn();
      sfx('click');
    });

    btnHelp.addEventListener('click', function () {
      openHelpModal();
    });
    btnMenu.addEventListener('click', function () {
      confirmExit();
    });

    global.addEventListener('resize', function () {
      if (rafId) renderer.resize();
      if (tutorialActive()) {
        TUT.dockMaxH = 0;
        tutorialPositionSoon();
      }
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
        } else if (tutorialActive()) {
          setMessage('训练官：请按浮窗提示操作。', 'info');
        } else if (state && !replay.isActive() && ui.mode !== 'PROMOTION_PICK') {
          cancelMode();
        }
        return;
      }
      if (!state) return;
      if (tutorialActive()) return;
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
        var shovelActive = chapterOf() !== 2 ||
          (!!SH.activeShovel(state) && shovelEl.classList.contains('active'));
        if (tutorialActive() && !tutorialAllowsItem('SHOVEL')) return;
        if (shopOpen() && shovelActive) shovelProbe = { x: e.clientX, y: e.clientY };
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
          if (tutorialActive()) {
            tilePress = null;
            setMessage('训练官：本关请点击兵种卡，再点击棋盘格。', 'info');
            return;
          }
          var kind = tilePress.kind;
          var kingDraggable = kind === KIND.KING && !R.findKing(state.board) &&
            (state.phase === PHASE.PLACEMENT || state.phase === PHASE.PLAYER_TURN) &&
            !ui.locked && !ui.transitioning && !UI.isModalOpen() && !replay.isActive();
          if (kind !== KIND.KING && shopOpen() && ui.mode !== 'POTION_KIND' &&
              (ui.mode === 'IDLE' || ui.mode === 'PLACE_PLANT')) {
            if (countOnBoard(kind) >= specOf(kind).maxCount) {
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
          if (tutorialActive()) {
            var beanStep = tutorialStep();
            var beanOk = (state.level === 2 && beanStep && beanStep.id === 'bean_layout') ||
              (state.level === 3 && beanStep && beanStep.id === 'bean_queen');
            if (!beanOk) {
              beanPress = null;
              setMessage(state.level === 1
                ? '训练官：能量豆已经出现；本关请先拖动【车】到 a8 的僵尸上。'
                : '训练官：现在请按浮窗提示操作。', 'info');
              return;
            }
          }
          if (state.phase === PHASE.PLACEMENT && state.preChoice === null) {
            ui.dragBean = true;
            lastPointer.x = e.clientX;
            lastPointer.y = e.clientY;
            sfx('click2');
            setMessage(state.level === 2 && tutorialActive()
              ? '能量豆：拖到棋盘上松开，调整站位。'
              : (state.level === 3 && tutorialActive()
                ? '能量豆：拖到【后】的兵种卡上松开，给它 +1 升级能量。'
                : '能量豆：拖到兵种卡 = 升级能量，拖到棋盘 = 调整站位。'), 'info');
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
        } else if (tutorialActive()) {
          setMessage(state.level === 1
            ? '训练官：能量豆已经出现；本关请先拖动【车】到 a8 的僵尸上。'
            : (state.level === 3
              ? '训练官：按住能量豆，拖到【后】的兵种卡上松开。'
              : '训练官：按住能量豆，拖到棋盘上松开。'), 'info');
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
      startTrainingLevel: startTrainingLevel,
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
