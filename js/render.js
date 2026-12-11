// render.js — Canvas 棋盘渲染器（草坪棋格 / 棋子 / 高亮 / 特效）
(function (global) {
  'use strict';

  var D = global.PVZ.D;

  var COLORS = {
    frame: '#6b4a24',
    frameDark: '#4a3114',
    frameLight: '#8a6335',
    whiteLight: '#eef3cf',
    whiteDark: '#d8e5b0',
    blackLight: '#cdd2a8',
    blackDark: '#b3bd8c',
    boundary: 'rgba(60,70,30,0.45)',
    coord: 'rgba(40,50,20,0.4)',
    plantFill1: '#f8ffe8',
    plantFill2: '#b9e87b',
    plantStroke: '#4c8a1f',
    plantGlyph: '#1c4d0e',
    kingFill1: '#fff3c4',
    kingFill2: '#e8c253',
    kingStroke: '#8a6a12',
    kingGlyph: '#5c4408',
    zombieFill1: '#e6e0ec',
    zombieFill2: '#9c92ab',
    zombieStroke: '#4d4358',
    zombieGlyph: '#2c2536',
    zkingStroke: '#33283f',
    hpBack: 'rgba(20,20,20,0.4)',
    hpHigh: '#58c93a',
    hpMid: '#e0b32c',
    hpLow: '#d43c2c',
    attack: 'rgba(220,60,40,0.30)',
    attackEdge: 'rgba(220,60,40,0.9)',
    picked: 'rgba(220,30,20,0.55)',
    move: 'rgba(60,120,220,0.32)',
    moveEdge: 'rgba(60,120,220,0.85)',
    place: 'rgba(70,180,60,0.30)',
    placeEdge: 'rgba(40,140,40,0.9)',
    promotion: 'rgba(255,200,60,0.30)',
    promotionEdge: 'rgba(230,170,20,0.95)',
    sell: 'rgba(220,120,40,0.22)',
    cart: 'rgba(220,60,40,0.18)',
    selected: '#ffd94d',
    actionable: 'rgba(255,214,64,',
    attackRing: 'rgba(255,138,40,0.95)',
    hover: 'rgba(255,255,255,0.85)',
    beamPlant: '#ffe558',
    beamZombie: '#b04cff'
  };

  function pieceById(board, id) {
    for (var r = 1; r <= D.BOARD_SIZE; r += 1) {
      for (var c = 1; c <= D.BOARD_SIZE; c += 1) {
        var p = board[r][c];
        if (p && p.id === id) return p;
      }
    }
    return null;
  }

  function createRenderer(canvas) {
    var ctx = canvas.getContext('2d');
    var size = 0;
    var pad = 12;

    function resize() {
      var rect = canvas.getBoundingClientRect();
      var cssSize = Math.max(120, Math.min(rect.width, rect.height || rect.width));
      var dpr = global.devicePixelRatio || 1;
      size = cssSize;
      canvas.width = Math.round(cssSize * dpr);
      canvas.height = Math.round(cssSize * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      pad = Math.max(8, Math.round(cssSize * 0.02));
    }

    function cellSize() {
      return (size - pad * 2) / D.BOARD_SIZE;
    }

    // 屏幕坐标（相对 canvas 的 CSS px）→ 棋盘格
    function cellAtPoint(x, y) {
      var cs = cellSize();
      var col = Math.floor((x - pad) / cs) + 1;
      var row = 8 - Math.floor((y - pad) / cs);
      if (col < 1 || col > 8 || row < 1 || row > 8) return null;
      return { row: row, col: col };
    }

    function cellRect(row, col) {
      var cs = cellSize();
      return {
        x: pad + (col - 1) * cs,
        y: pad + (8 - row) * cs,
        w: cs,
        h: cs
      };
    }

    function center(row, col) {
      var r = cellRect(row, col);
      return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    }

    function roundRect(x, y, w, h, radius) {
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.arcTo(x + w, y, x + w, y + h, radius);
      ctx.arcTo(x + w, y + h, x, y + h, radius);
      ctx.arcTo(x, y + h, x, y, radius);
      ctx.arcTo(x, y, x + w, y, radius);
      ctx.closePath();
    }

    function drawBoardBase(now) {
      var cs = cellSize();
      // 木框
      var grd = ctx.createLinearGradient(0, 0, size, size);
      grd.addColorStop(0, COLORS.frameLight);
      grd.addColorStop(0.5, COLORS.frame);
      grd.addColorStop(1, COLORS.frameDark);
      ctx.fillStyle = grd;
      roundRect(0, 0, size, size, pad);
      ctx.fill();

      for (var row = 8; row >= 1; row -= 1) {
        for (var col = 1; col <= 8; col += 1) {
          var r = cellRect(row, col);
          var light = (row + col) % 2 === 0;
          var white = row <= D.PLANT_ROW_MAX;
          var fill;
          if (white) fill = light ? COLORS.whiteLight : COLORS.whiteDark;
          else fill = light ? COLORS.blackLight : COLORS.blackDark;
          ctx.fillStyle = fill;
          ctx.fillRect(r.x, r.y, r.w, r.h);
          // 草坪竖条纹理
          if ((col - 1) % 2 === 0) {
            ctx.fillStyle = 'rgba(255,255,255,0.055)';
            ctx.fillRect(r.x, r.y, r.w, r.h);
          }
        }
      }
      // 半场分界线
      var lineY = pad + 4 * cs;
      ctx.strokeStyle = COLORS.boundary;
      ctx.lineWidth = Math.max(2, cs * 0.035);
      ctx.setLineDash([cs * 0.25, cs * 0.18]);
      ctx.beginPath();
      ctx.moveTo(pad, lineY);
      ctx.lineTo(size - pad, lineY);
      ctx.stroke();
      ctx.setLineDash([]);

      // 坐标
      ctx.fillStyle = COLORS.coord;
      ctx.font = Math.max(8, Math.round(cs * 0.2)) + 'px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      for (var c2 = 1; c2 <= 8; c2 += 1) {
        var rect2 = cellRect(1, c2);
        ctx.fillText(String.fromCharCode(96 + c2), rect2.x + 3, rect2.y + rect2.h - cs * 0.24);
      }
      for (var r2 = 1; r2 <= 8; r2 += 1) {
        var rect3 = cellRect(r2, 1);
        ctx.fillText(String(r2), rect3.x + 3, rect3.y + 2);
      }

      // 场外标识：上方僵尸区，下方我方底线（细带 + 文字）
      ctx.fillStyle = 'rgba(46,32,12,0.55)';
      ctx.fillRect(pad, pad * 0.25, size - pad * 2, pad * 0.55);
      ctx.fillRect(pad, size - pad * 0.8, size - pad * 2, pad * 0.55);
      ctx.fillStyle = 'rgba(255,244,214,0.9)';
      ctx.font = '600 ' + Math.max(9, Math.round(pad * 0.75)) + 'px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('← 僵尸来袭方向 · 黑方半场 →', size / 2, pad * 0.53);
      ctx.fillText('← 我方底线 · 白方半场 →', size / 2, size - pad * 0.53);

      // 半场中线小徽标
      ctx.fillStyle = 'rgba(40,52,20,0.16)';
      ctx.font = 'italic 700 ' + Math.round(cs * 0.22) + 'px "Times New Roman", serif';
      ctx.fillText('CHESS  GARDEN', size / 2, pad + 4 * cs);
    }

    function fillCells(cells, fillStyle, edgeStyle, now, pulse) {
      var cs = cellSize();
      var alpha = 1;
      if (pulse) alpha = 0.6 + 0.4 * Math.sin(now / 260);
      ctx.globalAlpha = alpha;
      cells.forEach(function (sq) {
        var r = cellRect(sq.row, sq.col);
        ctx.fillStyle = fillStyle;
        ctx.fillRect(r.x, r.y, r.w, r.h);
        if (edgeStyle) {
          ctx.strokeStyle = edgeStyle;
          ctx.lineWidth = Math.max(1.5, cs * 0.03);
          ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
        }
      });
      ctx.globalAlpha = 1;
    }

    function drawHints(p, now) {
      if (p.cartCol) {
        for (var r = 1; r <= 8; r += 1) {
          var rect = cellRect(r, p.cartCol);
          ctx.fillStyle = COLORS.cart;
          ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        }
      }
      if (p.placeHints && p.placeHints.length) {
        fillCells(p.placeHints, COLORS.place, COLORS.placeEdge, now, false);
      }
      if (p.promotionHints && p.promotionHints.length) {
        fillCells(p.promotionHints, COLORS.promotion, COLORS.promotionEdge, now, true);
      }
      if (p.moveHints && p.moveHints.length) {
        var cs = cellSize();
        p.moveHints.forEach(function (sq) {
          var c = center(sq.row, sq.col);
          ctx.beginPath();
          ctx.arc(c.x, c.y, cs * 0.16, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.move;
          ctx.fill();
          ctx.strokeStyle = COLORS.moveEdge;
          ctx.lineWidth = Math.max(1, cs * 0.025);
          ctx.stroke();
        });
      }
      if (p.attackTargets && p.attackTargets.length) {
        fillCells(p.attackTargets, COLORS.attack, COLORS.attackEdge, now, false);
      }
      if (p.picked && p.picked.length) {
        fillCells(p.picked, COLORS.picked, COLORS.attackEdge, now, false);
      }
      if (p.hover) {
        var hr = cellRect(p.hover.row, p.hover.col);
        ctx.strokeStyle = COLORS.hover;
        ctx.lineWidth = Math.max(2, cellSize() * 0.035);
        ctx.strokeRect(hr.x + 2, hr.y + 2, hr.w - 4, hr.h - 4);
      }
    }

    function drawRingAt(row, col, radius, strokeStyle, lineWidth, alpha) {
      var c = center(row, col);
      ctx.globalAlpha = alpha === undefined ? 1 : alpha;
      ctx.beginPath();
      ctx.arc(c.x, c.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    function pieceScreenPos(piece, now) {
      var cs = cellSize();
      if (piece.animFrom && piece.animStart !== undefined && piece.animDur) {
        var t = Math.min(1, (now - piece.animStart) / piece.animDur);
        var e = 1 - Math.pow(1 - t, 3);
        var from = cellRect(piece.animFrom.row, piece.animFrom.col);
        var to = cellRect(piece.row, piece.col);
        return {
          x: from.x + (to.x - from.x) * e + cs / 2,
          y: from.y + (to.y - from.y) * e + cs / 2
        };
      }
      return center(piece.row, piece.col);
    }

    function drawPiece(piece, now, p) {
      var cs = cellSize();
      var pos = pieceScreenPos(piece, now);
      var alpha = 1;
      var scale = 1;
      if (piece.dead) {
        var ddt = (now - (piece.deadAt || now)) / 320;
        alpha = Math.max(0, 1 - ddt);
        scale = 1 - ddt * 0.45;
        if (alpha <= 0) return;
      }
      var isPlant = piece.owner === D.OWNER.PLANT;
      var isKing = piece.kind === D.KIND.KING || piece.kind === D.KIND.ZOMBIE_KING;
      var r = cs * (isKing ? 0.4 : 0.35) * scale;

      ctx.globalAlpha = alpha;

      // 阴影
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y + r * 0.72, r * 0.82, r * 0.3, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20,30,10,0.18)';
      ctx.fill();

      // 饼盘
      var grd = ctx.createRadialGradient(pos.x - r * 0.35, pos.y - r * 0.4, r * 0.2, pos.x, pos.y, r);
      if (isPlant && piece.kind === D.KIND.KING) {
        grd.addColorStop(0, COLORS.kingFill1);
        grd.addColorStop(1, COLORS.kingFill2);
      } else if (isPlant) {
        grd.addColorStop(0, COLORS.plantFill1);
        grd.addColorStop(1, COLORS.plantFill2);
      } else {
        grd.addColorStop(0, COLORS.zombieFill1);
        grd.addColorStop(1, COLORS.zombieFill2);
      }
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.fillStyle = grd;
      ctx.fill();
      ctx.strokeStyle = isPlant ? (piece.kind === D.KIND.KING ? COLORS.kingStroke : COLORS.plantStroke) : (piece.kind === D.KIND.ZOMBIE_KING ? COLORS.zkingStroke : COLORS.zombieStroke);
      ctx.lineWidth = Math.max(1.5, cs * 0.035) * (isKing ? 1.6 : 1);
      ctx.stroke();

      // 棋子字形
      ctx.fillStyle = isPlant ? (piece.kind === D.KIND.KING ? COLORS.kingGlyph : COLORS.plantGlyph) : COLORS.zombieGlyph;
      ctx.font = Math.round(cs * (isKing ? 0.52 : 0.46)) + 'px "Segoe UI Symbol", "Apple Symbols", "DejaVu Sans", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(D.GLYPH[piece.kind], pos.x, pos.y + cs * 0.02);

      // 等级角标（植物 2 级起）
      if (isPlant && piece.kind !== D.KIND.KING) {
        var lv = p.levelOf ? p.levelOf(piece) : 1;
        if (lv >= 2) {
          var badgeR = cs * 0.13;
          var bx = pos.x + r * 0.72;
          var by = pos.y - r * 0.72;
          ctx.beginPath();
          ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
          ctx.fillStyle = '#fff8e0';
          ctx.fill();
          ctx.strokeStyle = COLORS.kingStroke;
          ctx.lineWidth = Math.max(1, cs * 0.02);
          ctx.stroke();
          ctx.fillStyle = '#6b4a12';
          ctx.font = '700 ' + Math.round(cs * 0.18) + 'px "Segoe UI", sans-serif';
          ctx.fillText(String(lv), bx, by + 0.5);
        }
      }

      // 二级尸兵标记
      if (piece.kind === D.KIND.ZOMBIE_PAWN2) {
        var badgeR2 = cs * 0.12;
        var bx2 = pos.x - r * 0.72;
        var by2 = pos.y - r * 0.72;
        ctx.beginPath();
        ctx.arc(bx2, by2, badgeR2, 0, Math.PI * 2);
        ctx.fillStyle = '#eee6f6';
        ctx.fill();
        ctx.strokeStyle = COLORS.zombieStroke;
        ctx.lineWidth = Math.max(1, cs * 0.02);
        ctx.stroke();
        ctx.fillStyle = '#4a3a5c';
        ctx.font = '700 ' + Math.round(cs * 0.16) + 'px "Segoe UI", sans-serif';
        ctx.fillText('2', bx2, by2 + 0.5);
      }

      // 血条（受损时）
      if (piece.maxHp > 0 && piece.hp < piece.maxHp) {
        var ratio = Math.max(0, piece.hp / piece.maxHp);
        var w = cs * 0.58;
        var h = Math.max(3, cs * 0.07);
        var x0 = pos.x - w / 2;
        var y0 = pos.y - r - h - cs * 0.06;
        ctx.fillStyle = COLORS.hpBack;
        roundRect(x0, y0, w, h, h / 2);
        ctx.fill();
        ctx.fillStyle = ratio > 0.55 ? COLORS.hpHigh : ratio > 0.28 ? COLORS.hpMid : COLORS.hpLow;
        if (ratio > 0) {
          roundRect(x0, y0, Math.max(h, w * ratio), h, h / 2);
          ctx.fill();
        }
      }

      // 受击闪白
      if (piece.flashUntil && now < piece.flashUntil) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.fill();
      }

      ctx.globalAlpha = 1;

      // 高亮环
      if (p.actionable.some(function (sq) { return sq.row === piece.row && sq.col === piece.col; }) && !piece.dead) {
        var pulse = 0.5 + 0.35 * Math.sin(now / 300);
        drawRingAt(piece.row, piece.col, r * 1.18, COLORS.actionable + pulse + ')', Math.max(2, cs * 0.04), 1);
      }
      if (p.selected && p.selected.row === piece.row && p.selected.col === piece.col) {
        drawRingAt(piece.row, piece.col, r * 1.22, COLORS.selected, Math.max(2.5, cs * 0.05), 1);
      }
    }

    function drawFx(p, now) {
      var cs = cellSize();
      (p.fx.beams || []).forEach(function (b) {
        var age = now - b.t0;
        if (age < 0 || age > 280) return;
        var a = 1 - age / 280;
        var from = center(b.from.row, b.from.col);
        var to = center(b.to.row, b.to.col);
        var grd = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
        grd.addColorStop(0, (b.color || COLORS.beamPlant));
        grd.addColorStop(1, '#ffffff');
        ctx.globalAlpha = a * 0.9;
        ctx.strokeStyle = grd;
        ctx.lineWidth = Math.max(2, cs * 0.09 * a + cs * 0.02);
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
        ctx.globalAlpha = 1;
      });
      (p.fx.rings || []).forEach(function (ring) {
        var age = now - ring.t0;
        if (age < 0 || age > 400) return;
        var f = age / 400;
        var c = center(ring.row, ring.col);
        ctx.globalAlpha = 1 - f;
        ctx.beginPath();
        ctx.arc(c.x, c.y, cs * (0.2 + f * 0.4), 0, Math.PI * 2);
        ctx.strokeStyle = ring.color || '#ffdd55';
        ctx.lineWidth = Math.max(1.5, cs * 0.04 * (1 - f));
        ctx.stroke();
        ctx.globalAlpha = 1;
      });
      (p.fx.floats || []).forEach(function (f2) {
        var age = now - f2.t0;
        if (age < 0 || age > 850) return;
        var prog = age / 850;
        var c = center(f2.row, f2.col);
        ctx.globalAlpha = 1 - prog * prog;
        ctx.font = '800 ' + Math.round(cs * 0.26) + 'px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = Math.max(2, cs * 0.03);
        ctx.strokeStyle = 'rgba(30,20,10,0.8)';
        ctx.strokeText(f2.text, c.x, c.y - cs * 0.4 - prog * cs * 0.5);
        ctx.fillStyle = f2.color || '#fff';
        ctx.fillText(f2.text, c.x, c.y - cs * 0.4 - prog * cs * 0.5);
        ctx.globalAlpha = 1;
      });
    }

    function drawGhost(p) {
      var g = p.ghost;
      if (!g) return;
      var cs = cellSize();
      var rect = cellRect(g.row, g.col);
      var c = center(g.row, g.col);
      var valid = g.valid !== false;
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = valid ? 'rgba(80,200,70,0.18)' : 'rgba(220,60,40,0.18)';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.setLineDash([Math.max(3, cs * 0.09), Math.max(3, cs * 0.06)]);
      ctx.strokeStyle = valid ? 'rgba(60,170,50,0.9)' : 'rgba(210,50,40,0.9)';
      ctx.lineWidth = Math.max(2, cs * 0.035);
      ctx.strokeRect(rect.x + 2, rect.y + 2, rect.w - 4, rect.h - 4);
      ctx.setLineDash([]);

      var isKing = g.kind === D.KIND.KING;
      var r = cs * (isKing ? 0.4 : 0.35);
      var grd = ctx.createRadialGradient(c.x - r * 0.35, c.y - r * 0.4, r * 0.2, c.x, c.y, r);
      if (isKing) {
        grd.addColorStop(0, COLORS.kingFill1);
        grd.addColorStop(1, COLORS.kingFill2);
      } else {
        grd.addColorStop(0, COLORS.plantFill1);
        grd.addColorStop(1, COLORS.plantFill2);
      }
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.fillStyle = grd;
      ctx.fill();
      ctx.strokeStyle = valid ? COLORS.plantStroke : 'rgba(180,40,30,0.9)';
      ctx.lineWidth = Math.max(1.5, cs * 0.03);
      ctx.stroke();
      ctx.fillStyle = isKing ? COLORS.kingGlyph : COLORS.plantGlyph;
      ctx.font = Math.round(cs * (isKing ? 0.52 : 0.46)) + 'px "Segoe UI Symbol", "Apple Symbols", "DejaVu Sans", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(D.GLYPH[g.kind], c.x, c.y + cs * 0.02);
      ctx.restore();
    }

    // 可攻击僵尸：脚下橙色印记（玩家回合辅助）
    function drawZombieMarks(p, now) {
      if (!p.attackableZombies || !p.attackableZombies.length) return;
      var cs = cellSize();
      var pulse = 0.55 + 0.35 * Math.sin(now / 250);
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = COLORS.attackRing;
      ctx.lineWidth = Math.max(2.5, cs * 0.06);
      ctx.setLineDash([cs * 0.16, cs * 0.11]);
      p.attackableZombies.forEach(function (sq) {
        var c = center(sq.row, sq.col);
        ctx.beginPath();
        ctx.ellipse(c.x, c.y + cs * 0.26, cs * 0.4, cs * 0.17, 0, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    function draw(p, now) {
      if (!size) resize();
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      if (p.fx && p.fx.shakeT0 && now - p.fx.shakeT0 < 220) {
        var k = (1 - (now - p.fx.shakeT0) / 220) * cellSize() * 0.06;
        ctx.translate(Math.sin(now / 22) * k, Math.cos(now / 17) * k);
      }
      drawBoardBase(now);
      drawHints(p, now);
      drawZombieMarks(p, now);
      // 棋子（按行排序绘制，视觉遮挡自然）
      for (var row = 1; row <= 8; row += 1) {
        for (var col = 1; col <= 8; col += 1) {
          var piece = p.board[row][col];
          if (piece) drawPiece(piece, now, p);
        }
      }
      drawGhost(p);
      drawFx(p, now);
      ctx.restore();
    }

    return {
      resize: resize,
      draw: draw,
      cellAtPoint: cellAtPoint,
      pieceById: pieceById
    };
  }

  global.PVZ = global.PVZ || {};
  global.PVZ.createRenderer = createRenderer;
  global.PVZ.RENDER_COLORS = COLORS;
}(typeof window !== 'undefined' ? window : globalThis));
