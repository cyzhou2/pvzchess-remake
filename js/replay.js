// replay.js — 僵尸回合可视回放（快照 + 事件流逐步驱动，支持点击跳过）
(function (global) {
  'use strict';

  var B = global.PVZ.board;
  var D = global.PVZ.D;
  var UI = global.PVZ.ui;

  function fmt(v) {
    return v % 10 === 0 ? String(v / 10) : (v / 10).toFixed(1);
  }

  function createReplay(deps) {
    var audio = deps.audio;
    var setMessage = deps.setMessage || function () {};
    var pushFx = deps.pushFx || function () {};

    var active = false;
    var viewBoard = null;
    var cloneMap = {};
    var skipFlag = false;
    var timer = null;
    var pendingResolve = null;

    function now() { return (global.performance && global.performance.now) ? global.performance.now() : Date.now(); }

    function wait(ms) {
      if (skipFlag) return Promise.resolve();
      return new Promise(function (resolve) {
        pendingResolve = resolve;
        timer = setTimeout(function () {
          timer = null;
          pendingResolve = null;
          resolve();
        }, ms);
      });
    }

    function skip() {
      skipFlag = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (pendingResolve) {
        var r = pendingResolve;
        pendingResolve = null;
        r();
      }
    }

    function makeClone(src) {
      return {
        id: src.id, kind: src.kind, owner: src.owner,
        row: src.row, col: src.col, hp: src.hp, maxHp: src.maxHp,
        chapter: src.chapter, armored: !!src.armored, canDive: !!src.canDive
      };
    }

    function cloneBoard(snapshot) {
      viewBoard = B.createBoard();
      cloneMap = {};
      for (var r = 1; r <= 8; r += 1) {
        for (var c = 1; c <= 8; c += 1) {
          var src = snapshot[r][c];
          if (!src) continue;
          var clone = makeClone(src);
          viewBoard[r][c] = clone;
          cloneMap[src.id] = clone;
        }
      }
    }

    function viewMove(piece, to) {
      B.setCell(viewBoard, piece.row, piece.col, null);
      piece.animFrom = { row: piece.row, col: piece.col };
      piece.animStart = now();
      piece.animDur = 230;
      piece.row = to.row;
      piece.col = to.col;
      B.setCell(viewBoard, to.row, to.col, piece);
    }

    function killClone(clone) {
      if (!clone || clone.dead) return;
      clone.dead = true;
      clone.deadAt = now();
      var cell = B.getCell(viewBoard, clone.row, clone.col);
      if (cell && cell.id === clone.id) B.setCell(viewBoard, clone.row, clone.col, null);
    }

    function findBossClone() {
      var keys = Object.keys(cloneMap);
      for (var i = 0; i < keys.length; i += 1) {
        var pc = cloneMap[keys[i]];
        if (pc && pc.kind === D.KIND.ZOMBIE_CAPTAIN && !pc.dead) return pc;
      }
      return null;
    }

    function spawnClones(list, color) {
      (list || []).forEach(function (sp) {
        if (!sp || cloneMap[sp.id]) return;
        var clone = makeClone(sp);
        viewBoard[sp.row][sp.col] = clone;
        cloneMap[sp.id] = clone;
        pushFx({ type: 'ring', row: sp.row, col: sp.col, color: color || '#ff9a5c' });
        pushFx({ type: 'float', row: sp.row, col: sp.col, text: '登场', color: color || '#ffb07a' });
      });
    }

    // 被击败的植物原地变异（config.js DEFEATED_PLANT_MUTATES）
    function spawnMutants(list) {
      (list || []).forEach(function (sp) {
        if (!sp || cloneMap[sp.id]) return;
        var clone = makeClone(sp);
        viewBoard[sp.row][sp.col] = clone;
        cloneMap[sp.id] = clone;
        pushFx({ type: 'ring', row: sp.row, col: sp.col, color: '#8be06a' });
        pushFx({ type: 'float', row: sp.row, col: sp.col, text: '变异！', color: '#b6ff8a' });
      });
    }

    function onAttackEvent(e, instant) {
      var who = UI.kindLabel(e.kind);
      var tLabel = UI.kindLabel(e.targetKind);
      var text = who + ' 攻击 ' + tLabel + '（-' + fmt(e.damage) + '）' + (e.killed ? ' · 击杀' : '') + (e.mutated ? ' · 变异！' : '');
      setMessage(text, e.killed ? 'warn' : 'info');
      pushFx({
        type: 'beam',
        from: e.from,
        to: e.target,
        color: '#b04cff'
      });
      if (audio) audio.play('hit');
      return wait(instant ? 0 : 160).then(function () {
        var victim = cloneMap[e.killed ? e.killed.id : null];
        var target = B.getCell(viewBoard, e.target.row, e.target.col);
        pushFx({ type: 'ring', row: e.target.row, col: e.target.col, color: '#ff8866' });
        if (e.killed) {
          if (e.killed.id && cloneMap[e.killed.id]) killClone(cloneMap[e.killed.id]);
          else if (target) killClone(target);
          pushFx({ type: 'float', row: e.target.row, col: e.target.col, text: '-' + fmt(e.damage), color: '#ff6a55' });
          pushFx({ type: 'shake' });
          if (audio) setTimeout(function () { audio.play('die'); }, 60);
        } else if (target) {
          target.hp = e.hpAfter;
          target.flashUntil = now() + 180;
          pushFx({ type: 'float', row: e.target.row, col: e.target.col, text: '-' + fmt(e.damage), color: '#ffb199' });
        }
        if (e.mutated) spawnMutants([e.mutated]);
        return wait(instant ? 0 : 340);
      });
    }

    function onMoveEvent(e, instant) {
      var who = UI.kindLabel(e.kind);
      setMessage(who + ' ' + B.toAlgebraic(e.from.row, e.from.col) + ' → ' + B.toAlgebraic(e.to.row, e.to.col), 'info');
      var clone = cloneMap[e.id];
      if (clone) viewMove(clone, e.to);
      if (audio) audio.play('step');
      return wait(instant ? 0 : 270);
    }

    function onKingEvent(e, instant) {
      var slainTotal = 0;
      var chain = Promise.resolve();
      (e.events || []).forEach(function (step) {
        chain = chain.then(function () {
          var clone = cloneMap[e.id];
          if (clone) viewMove(clone, step.to);
          if (audio) audio.play('step');
          return wait(instant ? 0 : 200).then(function () {
            (step.slain || []).forEach(function (s) {
              if (!s) return;
              slainTotal += 1;
              var target = cloneMap[s.id];
              if (target) killClone(target);
              else {
                var cell = B.getCell(viewBoard, s.row, s.col);
                if (cell && cell.id === s.id) killClone(cell);
              }
              pushFx({ type: 'ring', row: s.row, col: s.col, color: '#d44cff' });
              pushFx({ type: 'float', row: s.row, col: s.col, text: '碾杀', color: '#e170ff' });
            });
            if (step.mutated && step.mutated.length) spawnMutants(step.mutated);
            if (step.slain && step.slain.length) {
              if (audio) audio.play('slay');
              pushFx({ type: 'shake' });
              return wait(instant ? 0 : 180);
            }
            return Promise.resolve();
          });
        });
      });
      setMessage('尸王 推进 ' + (e.events || []).length + ' 步' + (slainTotal > 0 ? '，碾杀 ' + slainTotal + ' 株植物' : ''), slainTotal > 0 ? 'warn' : 'info');
      return chain.then(function () {
        return wait(instant ? 0 : 160);
      });
    }

    function onTrapEvent(e, instant) {
      if (e.action === 'trap_boss') {
        var boss = findBossClone();
        if (boss) {
          boss.hp = Math.max(0, boss.hp - e.damage);
          boss.flashUntil = now() + 250;
        }
        setMessage('船长踩中地板陷阱：-' + fmt(e.damage) + ' 血' + (e.transformed ? '，HP 归零变身！' : ''), 'warn');
        pushFx({ type: 'shake' });
        if (e.at) pushFx({ type: 'ring', row: e.at.row, col: e.at.col, color: '#c07bff' });
        if (audio) audio.play('trap');
        var chain = wait(instant ? 0 : 360);
        if (e.transformEvent) chain = chain.then(function () { return onTransformEvent(e.transformEvent, instant); });
        return chain;
      }
      var target = null;
      if (e.at) {
        var cell = B.getCell(viewBoard, e.at.row, e.at.col);
        if (cell) target = cell;
      }
      setMessage('地板陷阱触发：' + UI.kindLabel(e.kind) + ' 被瞬间消灭！', 'warn');
      if (target) killClone(target);
      if (e.at) {
        pushFx({ type: 'ring', row: e.at.row, col: e.at.col, color: '#c07bff' });
        pushFx({ type: 'float', row: e.at.row, col: e.at.col, text: '陷阱!', color: '#d6a3ff' });
      }
      pushFx({ type: 'shake' });
      if (audio) audio.play('trap');
      return wait(instant ? 0 : 420);
    }

    function onDiveEvent(e, instant) {
      var clone = cloneMap[e.id];
      if (clone) killClone(clone);
      setMessage('水手长潜入水中，本日不再出现，明日卷土重来……', 'warn');
      if (e.from) pushFx({ type: 'ring', row: e.from.row, col: e.from.col, color: '#3fa9ff' });
      pushFx({ type: 'float', row: e.from ? e.from.row : 0, col: e.from ? e.from.col : 0, text: '潜水', color: '#7cc8ff' });
      if (audio) audio.play('dive');
      return wait(instant ? 0 : 520);
    }

    function onSummonEvent(e, instant) {
      spawnClones(e.spawned, '#ff9a5c');
      var boss = findBossClone();
      if (boss && typeof e.hpAfter === 'number') {
        boss.hp = e.hpAfter;
        boss.flashUntil = now() + 200;
      }
      setMessage('船长召唤第 ' + e.wave + '/' + e.totalWaves + ' 波：' +
        (e.spawned || []).length + ' 只僵尸登船！', 'warn');
      pushFx({ type: 'shake' });
      if (audio) audio.play('summon');
      var chain = wait(instant ? 0 : 620);
      if (e.trapEvent) chain = chain.then(function () { return onTrapEvent(e.trapEvent, instant); });
      if (e.transformEvent) chain = chain.then(function () { return onTransformEvent(e.transformEvent, instant); });
      return chain;
    }

    function onTransformEvent(e, instant) {
      var boss = findBossClone();
      if (boss && e.from && boss.row === e.from.row && boss.col === e.from.col) {
        boss.dead = true;
        B.setCell(viewBoard, boss.row, boss.col, null);
      }
      spawnClones(e.spawned, '#ff5c3c');
      setMessage('船长 HP 归零——变身！' + (e.spawned || []).length + ' 只僵尸从甲板下涌出', 'warn');
      pushFx({ type: 'shake' });
      if (audio) audio.play('summon');
      var chain = wait(instant ? 0 : 700);
      if (e.trapEvent) chain = chain.then(function () { return onTrapEvent(e.trapEvent, instant); });
      return chain;
    }

    function onIdleEvent(e, instant) {
      if (e.kind) setMessage(UI.kindLabel(e.kind) + (e.online ? ' 判断局势，按兵不动' : ' 发呆中……'), 'info');
      return wait(instant ? 0 : 120);
    }

    function applyEvent(e, instant) {
      if (e.action === 'attack') return onAttackEvent(e, instant);
      if (e.action === 'move') return onMoveEvent(e, instant);
      if (e.action === 'king_move') return onKingEvent(e, instant);
      if (e.action === 'boss_summon') return onSummonEvent(e, instant);
      if (e.action === 'boss_transform') return onTransformEvent(e, instant);
      if (e.action === 'trap' || e.action === 'trap_boss') return onTrapEvent(e, instant);
      if (e.action === 'dive') return onDiveEvent(e, instant);
      if (e.action === 'idle') return onIdleEvent(e, instant);
      return wait(instant ? 0 : 110);
    }

    // 返回 Promise；回放结束（或跳过完成）后 view 失效
    function run(snapshot, events) {
      active = true;
      skipFlag = false;
      cloneBoard(snapshot);
      var chain = Promise.resolve();
      events.forEach(function (e) {
        chain = chain.then(function () { return applyEvent(e, skipFlag); });
        chain = chain.then(function () { return wait(skipFlag ? 0 : 70); });
      });
      return chain.then(function () {
        active = false;
        viewBoard = null;
        cloneMap = {};
        skipFlag = false;
      });
    }

    return {
      run: run,
      skip: skip,
      isActive: function () { return active; },
      board: function () { return viewBoard; }
    };
  }

  global.PVZ = global.PVZ || {};
  global.PVZ.createReplay = createReplay;
}(typeof window !== 'undefined' ? window : globalThis));
