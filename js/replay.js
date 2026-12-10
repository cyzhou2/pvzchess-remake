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

    function cloneBoard(snapshot) {
      viewBoard = B.createBoard();
      cloneMap = {};
      for (var r = 1; r <= 8; r += 1) {
        for (var c = 1; c <= 8; c += 1) {
          var src = snapshot[r][c];
          if (!src) continue;
          var clone = {
            id: src.id, kind: src.kind, owner: src.owner,
            row: src.row, col: src.col, hp: src.hp, maxHp: src.maxHp
          };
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

    function onAttackEvent(e, instant) {
      var who = UI.kindLabel(e.kind);
      var tLabel = UI.kindLabel(e.targetKind);
      var text = who + ' 攻击 ' + tLabel + '（-' + fmt(e.damage) + '）' + (e.killed ? ' · 击杀' : '');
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

    function applyEvent(e, instant) {
      if (e.action === 'attack') return onAttackEvent(e, instant);
      if (e.action === 'move') return onMoveEvent(e, instant);
      if (e.action === 'king_move') return onKingEvent(e, instant);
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
