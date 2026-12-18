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

  // 第二章：轮船甲板 / 海面配色
  var DECK_COLORS = {
    frame: '#1d4356',
    frameDark: '#0b2430',
    frameLight: '#3a7089',
    whiteLight: '#d9c08b',
    whiteDark: '#c6a970',
    blackLight: '#8c6d48',
    blackDark: '#785b3a',
    boundary: 'rgba(255,236,190,0.5)',
    coord: 'rgba(255,244,214,0.62)',
    plank: 'rgba(70,42,18,0.28)',
    nail: 'rgba(30,20,10,0.35)',
    band: 'rgba(8,30,42,0.72)',
    bandText: 'rgba(236,246,255,0.92)',
    emblem: 'rgba(255,240,205,0.22)',
    trapFill: 'rgba(136,84,196,0.24)',
    trapEdge: 'rgba(186,126,255,0.95)',
    bossHp: '#ff5c3c'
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

    function drawBoardBase(p, now) {
      var cs = cellSize();
      var ch2 = p.chapter === 2;
      // 木框 / 船舷
      var grd = ctx.createLinearGradient(0, 0, size, size);
      grd.addColorStop(0, ch2 ? DECK_COLORS.frameLight : COLORS.frameLight);
      grd.addColorStop(0.5, ch2 ? DECK_COLORS.frame : COLORS.frame);
      grd.addColorStop(1, ch2 ? DECK_COLORS.frameDark : COLORS.frameDark);
      ctx.fillStyle = grd;
      roundRect(0, 0, size, size, pad);
      ctx.fill();

      for (var row = 8; row >= 1; row -= 1) {
        for (var col = 1; col <= 8; col += 1) {
          var r = cellRect(row, col);
          // 国际象棋：a1 为黑格（row 1 + col 1 为奇数）
          var light = (row + col) % 2 === 1;
          var white = row <= D.PLANT_ROW_MAX;
          var fill;
          if (ch2) {
            if (white) fill = light ? DECK_COLORS.whiteLight : DECK_COLORS.whiteDark;
            else fill = light ? DECK_COLORS.blackLight : DECK_COLORS.blackDark;
          } else {
            if (white) fill = light ? COLORS.whiteLight : COLORS.whiteDark;
            else fill = light ? COLORS.blackLight : COLORS.blackDark;
          }
          ctx.fillStyle = fill;
          ctx.fillRect(r.x, r.y, r.w, r.h);
          if (ch2) {
            // 甲板木板缝 + 铆钉
            ctx.strokeStyle = DECK_COLORS.plank;
            ctx.lineWidth = Math.max(1, cs * 0.018);
            ctx.beginPath();
            ctx.moveTo(r.x + 1, r.y + r.h - 1);
            ctx.lineTo(r.x + r.w - 1, r.y + r.h - 1);
            ctx.stroke();
            var seamX = r.x + (light ? r.w * 0.34 : r.w * 0.66);
            ctx.beginPath();
            ctx.moveTo(seamX, r.y + 2);
            ctx.lineTo(seamX, r.y + r.h - 2);
            ctx.stroke();
            ctx.fillStyle = DECK_COLORS.nail;
            var nr = Math.max(1, cs * 0.035);
            ctx.beginPath();
            ctx.arc(r.x + r.w * 0.16, r.y + r.h * 0.2, nr, 0, Math.PI * 2);
            ctx.arc(r.x + r.w * 0.84, r.y + r.h * 0.78, nr, 0, Math.PI * 2);
            ctx.fill();
          } else if ((col - 1) % 2 === 0) {
            // 草坪竖条纹理
            ctx.fillStyle = 'rgba(255,255,255,0.055)';
            ctx.fillRect(r.x, r.y, r.w, r.h);
          }
        }
      }
      // 半场分界线
      var lineY = pad + 4 * cs;
      ctx.strokeStyle = ch2 ? DECK_COLORS.boundary : COLORS.boundary;
      ctx.lineWidth = Math.max(2, cs * 0.035);
      ctx.setLineDash([cs * 0.25, cs * 0.18]);
      ctx.beginPath();
      ctx.moveTo(pad, lineY);
      ctx.lineTo(size - pad, lineY);
      ctx.stroke();
      ctx.setLineDash([]);

      // 坐标
      ctx.fillStyle = ch2 ? DECK_COLORS.coord : COLORS.coord;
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
      ctx.fillStyle = ch2 ? DECK_COLORS.band : 'rgba(46,32,12,0.55)';
      ctx.fillRect(pad, pad * 0.25, size - pad * 2, pad * 0.55);
      ctx.fillRect(pad, size - pad * 0.8, size - pad * 2, pad * 0.55);
      ctx.fillStyle = ch2 ? DECK_COLORS.bandText : 'rgba(255,244,214,0.9)';
      ctx.font = '600 ' + Math.max(9, Math.round(pad * 0.75)) + 'px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch2 ? '← 僵尸登船方向 · 黑方甲板 →' : '← 僵尸来袭方向 · 黑方半场 →', size / 2, pad * 0.53);
      ctx.fillText(ch2 ? '← 我方防线 · 白方甲板 →' : '← 我方底线 · 白方半场 →', size / 2, size - pad * 0.53);

      // 半场中线小徽标
      ctx.fillStyle = ch2 ? DECK_COLORS.emblem : 'rgba(40,52,20,0.16)';
      ctx.font = 'italic 700 ' + Math.round(cs * 0.22) + 'px "Times New Roman", serif';
      ctx.fillText(ch2 ? 'S.S.  CHESS  ·  DECK' : 'CHESS  GARDEN', size / 2, pad + 4 * cs);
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

    function drawPiece(piece, now, p, view) {
      var cs = cellSize();
      var pos = view && view.pos ? view.pos : pieceScreenPos(piece, now);
      var alpha = view && view.alpha !== undefined ? view.alpha : 1;
      var scale = 1;
      if (!view && piece.dead) {
        var ddt = (now - (piece.deadAt || now)) / 320;
        alpha = Math.max(0, 1 - ddt);
        scale = 1 - ddt * 0.45;
        if (alpha <= 0) return;
      }
      var isPlant = piece.owner === D.OWNER.PLANT;
      var isKing = piece.kind === D.KIND.KING || piece.kind === D.KIND.ZOMBIE_KING;
      var isBoss = piece.kind === D.KIND.ZOMBIE_CAPTAIN;
      var r = cs * (isBoss ? 0.44 : isKing ? 0.4 : 0.35) * scale;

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
      } else if (isBoss) {
        grd.addColorStop(0, '#ffd0ae');
        grd.addColorStop(1, '#8c2f22');
      } else {
        grd.addColorStop(0, COLORS.zombieFill1);
        grd.addColorStop(1, COLORS.zombieFill2);
      }
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.fillStyle = grd;
      ctx.fill();
      ctx.strokeStyle = isBoss ? '#3d0f0a' :
        (isPlant ? (piece.kind === D.KIND.KING ? COLORS.kingStroke : COLORS.plantStroke) : (piece.kind === D.KIND.ZOMBIE_KING ? COLORS.zkingStroke : COLORS.zombieStroke));
      ctx.lineWidth = Math.max(1.5, cs * 0.035) * (isBoss ? 2 : isKing ? 1.6 : 1);
      ctx.stroke();

      // 钢铁之臂外圈
      if (piece.armored) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r * 1.14, 0, Math.PI * 2);
        ctx.strokeStyle = '#c9d6e6';
        ctx.lineWidth = Math.max(2, cs * 0.05);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r * 1.24, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(120,140,165,0.75)';
        ctx.lineWidth = Math.max(1, cs * 0.02);
        ctx.stroke();
      }

      // 棋子字形
      ctx.fillStyle = isPlant ? (piece.kind === D.KIND.KING ? COLORS.kingGlyph : COLORS.plantGlyph) : (isBoss ? '#2b0704' : COLORS.zombieGlyph);
      ctx.font = Math.round(cs * (isBoss ? 0.54 : isKing ? 0.52 : 0.46)) + 'px "Segoe UI Symbol", "Apple Symbols", "DejaVu Sans", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(D.GLYPH[piece.kind], pos.x, pos.y + cs * 0.02);

      // 等级角标（植物 2 级起；第二章王可升级）
      if (isPlant && (piece.kind !== D.KIND.KING || p.chapter === 2)) {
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

      // 僵尸精锐标记（二级兵 / 可潜水的水手长）
      var zcfg = !isPlant ? D.ZOMBIES[piece.kind] : null;
      if (zcfg && zcfg.level >= 2) {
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
      if (piece.kind === D.KIND.ZOMBIE_QM && piece.canDive) {
        var wbR = cs * 0.12;
        var wbx = pos.x - r * 0.72;
        var wby = pos.y + r * 0.72;
        ctx.beginPath();
        ctx.arc(wbx, wby, wbR, 0, Math.PI * 2);
        ctx.fillStyle = '#dff1ff';
        ctx.fill();
        ctx.strokeStyle = '#2f6f95';
        ctx.lineWidth = Math.max(1, cs * 0.02);
        ctx.stroke();
        ctx.fillStyle = '#1d587a';
        ctx.font = '700 ' + Math.round(cs * 0.15) + 'px "Microsoft YaHei", sans-serif';
        ctx.fillText('水', wbx, wby + 0.5);
      }

      // 血条（受损时；船长常显）
      if (piece.maxHp > 0 && (piece.hp < piece.maxHp || isBoss)) {
        var ratio = Math.max(0, piece.hp / piece.maxHp);
        var w = cs * (isBoss ? 0.72 : 0.58);
        var h = Math.max(isBoss ? 5 : 3, cs * (isBoss ? 0.1 : 0.07));
        var x0 = pos.x - w / 2;
        var y0 = pos.y - r - h - cs * 0.06;
        ctx.fillStyle = COLORS.hpBack;
        roundRect(x0, y0, w, h, h / 2);
        ctx.fill();
        if (isBoss) {
          ctx.fillStyle = DECK_COLORS.bossHp;
          roundRect(x0, y0, Math.max(h, w * ratio), h, h / 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,226,180,0.85)';
          ctx.lineWidth = Math.max(1, cs * 0.015);
          roundRect(x0, y0, w, h, h / 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = ratio > 0.55 ? COLORS.hpHigh : ratio > 0.28 ? COLORS.hpMid : COLORS.hpLow;
          if (ratio > 0) {
            roundRect(x0, y0, Math.max(h, w * ratio), h, h / 2);
            ctx.fill();
          }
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

      // 高亮环（移动残影不画）
      if (!view || !view.noRings) {
        if (p.actionable.some(function (sq) { return sq.row === piece.row && sq.col === piece.col; }) && !piece.dead) {
          var pulse = 0.5 + 0.35 * Math.sin(now / 300);
          drawRingAt(piece.row, piece.col, r * 1.18, COLORS.actionable + pulse + ')', Math.max(2, cs * 0.04), 1);
        }
        if (p.selected && p.selected.row === piece.row && p.selected.col === piece.col) {
          drawRingAt(piece.row, piece.col, r * 1.22, COLORS.selected, Math.max(2.5, cs * 0.05), 1);
        }
      }
    }

    // —— 棋子移动特效（车冲撞 / 象后坐力 / 二级兵击退）——
    function motionPosition(m, now) {
      var age = now - m.t0;
      if (age < 0) return null;
      var t = age / m.dur;
      if (t >= 1) return null;
      var path = m.path || [];
      if (path.length < 2) return null;
      var segs = path.length - 1;
      var raw = t * segs;
      var i = Math.min(segs - 1, Math.floor(raw));
      var f = raw - i;
      // 单格移动沿用僵尸移动的缓出；多格冲刺匀速，终点重复点形成停顿
      var e = segs === 1 ? 1 - Math.pow(1 - f, 3) : f;
      var a = center(path[i].row, path[i].col);
      var b = center(path[i + 1].row, path[i + 1].col);
      return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
    }

    function drawMotions(p, now) {
      (p.fx.motions || []).forEach(function (m) {
        var pos = motionPosition(m, now);
        if (!pos) return;
        var alpha = 1;
        if (m.fade) {
          var t = (now - m.t0) / m.dur;
          alpha = Math.max(0, 1 - t * t);
        }
        drawPiece(m.piece, now, p, { pos: pos, alpha: alpha, noRings: true });
      });
    }

    function hiddenMotionIds(p, now) {
      var ids = {};
      (p.fx.motions || []).forEach(function (m) {
        if (!m.hideId) return;
        var start = m.t0 - (m.hideLead || 0);
        if (now >= start && now < m.t0 + m.dur) ids[m.hideId] = true;
      });
      return ids;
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
      (p.fx.projectiles || []).forEach(function (pr) {
        var t = (now - pr.t0) / pr.dur;
        if (t < 0 || now - pr.t0 > pr.dur + 120) return;
        var k = Math.min(1, t);
        var a = center(pr.from.row, pr.from.col);
        var b = center(pr.to.row, pr.to.col);
        var x = a.x + (b.x - a.x) * k;
        var y = a.y + (b.y - a.y) * k;
        ctx.globalAlpha = t > 1 ? Math.max(0, 1 - (now - pr.t0 - pr.dur) / 120) : 1;
        var tail = Math.max(0, k - 0.2);
        var tx = a.x + (b.x - a.x) * tail;
        var ty = a.y + (b.y - a.y) * tail;
        ctx.strokeStyle = pr.color || '#8fd1ff';
        ctx.lineWidth = Math.max(2, cs * 0.055);
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(x, y);
        ctx.stroke();
        var r = cs * 0.15;
        var grd = ctx.createRadialGradient(x, y, r * 0.15, x, y, r);
        grd.addColorStop(0, '#ffffff');
        grd.addColorStop(0.45, pr.color || '#8fd1ff');
        grd.addColorStop(1, 'rgba(80,160,255,0)');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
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
      var isTrap = g.kind === 'TRAP';
      var r = cs * (isKing ? 0.4 : 0.35);
      var grd = ctx.createRadialGradient(c.x - r * 0.35, c.y - r * 0.4, r * 0.2, c.x, c.y, r);
      if (isKing) {
        grd.addColorStop(0, COLORS.kingFill1);
        grd.addColorStop(1, COLORS.kingFill2);
      } else if (isTrap) {
        grd.addColorStop(0, '#e8d4ff');
        grd.addColorStop(1, '#7d4bc0');
      } else {
        grd.addColorStop(0, COLORS.plantFill1);
        grd.addColorStop(1, COLORS.plantFill2);
      }
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.fillStyle = grd;
      ctx.fill();
      ctx.strokeStyle = valid ? (isTrap ? 'rgba(150,90,220,0.95)' : COLORS.plantStroke) : 'rgba(180,40,30,0.9)';
      ctx.lineWidth = Math.max(1.5, cs * 0.03);
      ctx.stroke();
      ctx.fillStyle = isKing ? COLORS.kingGlyph : (isTrap ? '#f1e3ff' : COLORS.plantGlyph);
      ctx.font = Math.round(cs * (isKing ? 0.52 : 0.46)) + 'px "Segoe UI Symbol", "Apple Symbols", "DejaVu Sans", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(g.glyph || D.GLYPH[g.kind], c.x, c.y + cs * 0.02);
      ctx.restore();
    }

    // 地板陷阱：仅玩家可见（紫色隐蔽标记 + 尖齿）
    function drawTrap(p, now) {
      if (!p.trap) return;
      var cs = cellSize();
      var c = center(p.trap.row, p.trap.col);
      var pulse = 0.6 + 0.3 * Math.sin(now / 340);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(c.x, c.y, cs * 0.32, 0, Math.PI * 2);
      ctx.fillStyle = DECK_COLORS.trapFill;
      ctx.fill();
      ctx.strokeStyle = DECK_COLORS.trapEdge;
      ctx.lineWidth = Math.max(1.5, cs * 0.03);
      ctx.setLineDash([cs * 0.1, cs * 0.07]);
      ctx.stroke();
      ctx.setLineDash([]);
      // 四向尖齿
      ctx.strokeStyle = 'rgba(210,170,255,0.9)';
      ctx.lineWidth = Math.max(1, cs * 0.02);
      for (var i = 0; i < 8; i += 1) {
        var a = (Math.PI * 2 * i) / 8;
        var x1 = c.x + Math.cos(a) * cs * 0.17;
        var y1 = c.y + Math.sin(a) * cs * 0.17;
        var x2 = c.x + Math.cos(a) * cs * 0.28;
        var y2 = c.y + Math.sin(a) * cs * 0.28;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(238,215,255,0.95)';
      ctx.font = '700 ' + Math.round(cs * 0.24) + 'px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('陷', c.x, c.y + cs * 0.01);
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
      drawBoardBase(p, now);
      drawHints(p, now);
      drawTrap(p, now);
      drawZombieMarks(p, now);
      // 棋子（按行排序绘制，视觉遮挡自然；移动特效期间隐藏终点棋子）
      var hiddenIds = hiddenMotionIds(p, now);
      for (var row = 1; row <= 8; row += 1) {
        for (var col = 1; col <= 8; col += 1) {
          var piece = p.board[row][col];
          if (piece && !hiddenIds[piece.id]) drawPiece(piece, now, p);
        }
      }
      drawMotions(p, now);
      drawGhost(p);
      drawFx(p, now);
      ctx.restore();
    }

    return {
      resize: resize,
      draw: draw,
      cellAtPoint: cellAtPoint,
      cellRect: cellRect,
      center: center,
      pieceById: pieceById
    };
  }

  global.PVZ = global.PVZ || {};
  global.PVZ.createRenderer = createRenderer;
  global.PVZ.RENDER_COLORS = COLORS;
}(typeof window !== 'undefined' ? window : globalThis));
