// menus.js — 标题 / 章节选择 / 存档管理 / 占位页 / 重置进度 / 音效
(function (global) {
  'use strict';

  var PVZ = global.PVZ;
  var D = PVZ.D;
  var STORE = PVZ.storage;
  var UI = PVZ.ui;

  function createMenus(deps) {
    deps = deps || {};
    var audio = deps.audio || null;
    var battle = deps.battle || null;
    var showScreen = deps.showScreen || function () {};

    var meta = STORE.loadMeta();
    var placeholderReturn = 'title';

    var titleProgress = document.getElementById('title-progress');
    var chapterCards = document.getElementById('chapter-cards');
    var chaptersSub = document.getElementById('chapters-sub');
    var placeholderTitle = document.getElementById('placeholder-title');
    var placeholderText = document.getElementById('placeholder-text');
    var placeholderGlyph = document.getElementById('placeholder-glyph');

    function sfx(name) { if (audio) audio.play(name); }

    // —— 音效按钮 ——
    var soundButtons = [
      document.getElementById('btn-title-sound'),
      document.getElementById('btn-chapters-sound'),
      document.getElementById('btn-codex-sound')
    ].filter(Boolean);

    function updateSoundUI() {
      var muted = audio ? audio.isMuted() : meta.muted;
      soundButtons.forEach(function (btn) {
        btn.textContent = muted ? '音效：关' : '音效：开';
        btn.classList.toggle('muted', muted);
      });
    }

    function toggleSound() {
      if (audio) audio.unlock();
      var next = !(audio ? audio.isMuted() : meta.muted);
      if (audio) audio.setMuted(next);
      meta = STORE.loadMeta();
      meta.muted = next;
      STORE.saveMeta(meta);
      updateSoundUI();
      sfx('click');
    }

    soundButtons.forEach(function (btn) { btn.addEventListener('click', toggleSound); });

    // —— 标题 ——
    function refreshTitle() {
      meta = STORE.loadMeta();
      if (titleProgress) {
        var clearedNames = D.CHAPTERS.filter(function (ch) {
          return meta.chaptersCleared && meta.chaptersCleared[ch.id];
        }).map(function (ch) { return ch.theme; });
        var bits = ['最高到达：第 ' + meta.bestDay + ' 天'];
        if (clearedNames.length) bits.push('已通关：' + clearedNames.join(' · '));
        if (meta.bestScore > 0) bits.push('最佳得分：' + meta.bestScore);
        bits.push(meta.trainingDone ? '训练场已毕业' : '训练场未完成');
        titleProgress.textContent = bits.join(' · ');
      }
      updateSoundUI();
    }

    // —— 训练场 · 选关直入（第 1-5 关，无存档槽） ——
    function openTrainingLevels() {
      meta = STORE.loadMeta();
      var ch = D.TRAINING;
      var wrap = UI.el('div', 'save-body');
      wrap.appendChild(UI.el('p', 'panel-sub',
        '5 关任选直入，无需存档：每关都从「刚进关」的教学局面开始（植物、站位、兵种等级与金币和顺序推进时完全一致）。'));
      for (var i = 1; i <= ch.days; i += 1) {
        (function (lv) {
          var lesson = D.trainingLevel(lv);
          if (!lesson) return;
          var row = UI.el('div', 'save-row');
          var info = UI.el('div', 'save-info');
          info.appendChild(UI.el('span', 'save-name', '第 ' + lv + ' 关 · ' + lesson.title));
          info.appendChild(UI.el('span', 'save-sub', lesson.hint));
          row.appendChild(info);
          var actions = UI.el('div', 'save-actions');
          var btn = UI.el('button', 'btn small primary', '开始训练');
          btn.type = 'button';
          btn.addEventListener('click', function () {
            sfx('click');
            UI.closeModal();
            if (battle) battle.startTrainingLevel(lv);
            showScreen('battle');
          });
          actions.appendChild(btn);
          row.appendChild(actions);
          wrap.appendChild(row);
        }(i));
      }
      var foot = UI.el('div', 'modal-actions');
      var back = UI.el('button', 'btn', '返回章节');
      back.type = 'button';
      back.addEventListener('click', function () { sfx('click2'); UI.closeModal(); });
      foot.appendChild(back);
      wrap.appendChild(foot);
      UI.openModal(wrap, { title: ch.name + ' · ' + ch.theme + ' · 选关', wide: true });
    }

    function renderTrainingCard() {
      var ch = D.TRAINING;
      var done = !!meta.trainingDone;
      var card = UI.el('div', 'chapter-card training unlocked playable' + (done ? ' cleared' : ''));
      var head = UI.el('div', 'chapter-head');
      head.appendChild(UI.el('span', 'chapter-num', ch.name));
      head.appendChild(UI.el('span', 'chapter-theme', ch.theme + ' · ' + ch.days + ' 关教程'));
      card.appendChild(head);
      card.appendChild(UI.el('p', 'chapter-status' + (done ? ' cleared-text' : ''),
        (done ? '已毕业 · 可重温 5 关教学' : '未完成 · 建议先完成教程') +
        ' · 5 关选关直入（无需存档）'));
      var actions = UI.el('div', 'chapter-actions');
      var enter = UI.el('button', 'btn ' + (done ? 'small' : 'primary'), done ? '重温训练' : '进入训练');
      enter.type = 'button';
      enter.addEventListener('click', function () {
        sfx('click');
        openTrainingLevels();
      });
      actions.appendChild(enter);
      card.appendChild(actions);
      chapterCards.appendChild(card);
    }

    function refreshChapters() {
      meta = STORE.loadMeta();
      updateSoundUI();
      if (chaptersSub) {
        chaptersSub.textContent = '训练场：5 关新手教程，选关直入（无需存档） · 每章 ' +
          STORE.SLOTS_PER_CHAPTER + ' 个存档槽位 · 第二章可直接挑战 · 通关一章解锁下一章';
      }
      if (!chapterCards) return;
      UI.clear(chapterCards);
      renderTrainingCard();
      D.CHAPTERS.forEach(function (ch) {
        var unlocked = STORE.isChapterUnlocked(meta, ch.id);
        var cleared = !!(meta.chaptersCleared && meta.chaptersCleared[ch.id]);
        var card = UI.el('div', 'chapter-card' + (unlocked ? ' unlocked' : ' locked') + (!ch.playable ? ' placeholder' : ''));
        if (unlocked && ch.playable) card.classList.add('playable');

        var head = UI.el('div', 'chapter-head');
        head.appendChild(UI.el('span', 'chapter-num', ch.name));
        head.appendChild(UI.el('span', 'chapter-theme', ch.theme));
        card.appendChild(head);

        var statusText;
        var statusCls = 'chapter-status';
        if (!unlocked) {
          statusText = '未解锁 · 通关上一章后开放';
          statusCls += ' locked-text';
        } else if (cleared) {
          statusText = '已通关 · 存档 ' + STORE.countChapterSaves(ch.id) + '/' + STORE.SLOTS_PER_CHAPTER;
          statusCls += ' cleared-text';
        } else if (ch.playable) {
          var bestLevel = 0;
          STORE.listChapterSlots(ch.id).forEach(function (s) {
            if (!s.empty && s.level > bestLevel) bestLevel = s.level;
          });
          bestLevel = Math.min(bestLevel, ch.days);
          var saveCount = STORE.countChapterSaves(ch.id);
          statusText = (bestLevel > 0 ? '进度：最高第 ' + bestLevel + ' 天 / ' + ch.days : '未开始') +
            ' · 存档 ' + saveCount + '/' + STORE.SLOTS_PER_CHAPTER;
          if (ch.id === 2 && !(meta.chaptersCleared && meta.chaptersCleared[1]) && !cleared) {
            statusText = '未通关第一章 · 难度很高 · ' + statusText;
            statusCls += ' warn-text';
          }
        } else {
          statusText = '内容制作中 · 敬请期待';
        }
        card.appendChild(UI.el('p', statusCls, statusText));

        var actions = UI.el('div', 'chapter-actions');
        if (!ch.playable) {
          var viewBtn = UI.el('button', 'btn small', unlocked ? '查看' : '未解锁');
          viewBtn.type = 'button';
          viewBtn.disabled = !unlocked;
          viewBtn.addEventListener('click', function () {
            if (!unlocked) return;
            showPlaceholder(ch.name + ' · ' + ch.theme, '本章内容制作中，敬请期待！', '♟', 'chapters');
          });
          actions.appendChild(viewBtn);
        } else if (unlocked) {
          var enterBtn = UI.el('button', 'btn primary', cleared ? '再次挑战' : '进入冒险');
          enterBtn.type = 'button';
          enterBtn.addEventListener('click', function () {
            sfx('click');
            if (ch.id === 2 && !(meta.chaptersCleared && meta.chaptersCleared[1]) && !cleared) {
              UI.confirmModal({
                title: '难度警告 · 第二章 ' + ch.theme,
                text: '你还没有通关第一章「草地家园」。第二章的僵尸更强、机制更多，直接挑战会非常困难。确定要现在进入第二章吗？',
                okText: '仍要进入',
                cancelText: '先去第一章',
                onOk: function () { openChapterSaves(ch); }
              });
              return;
            }
            openChapterSaves(ch);
          });
          actions.appendChild(enterBtn);
        } else {
          var lockBtn = UI.el('button', 'btn small', '未解锁');
          lockBtn.type = 'button';
          lockBtn.disabled = true;
          actions.appendChild(lockBtn);
        }
        card.appendChild(actions);
        chapterCards.appendChild(card);
      });
    }

    // —— 占位页 ——
    function showPlaceholder(title, text, glyph, backTo) {
      placeholderReturn = backTo || 'title';
      if (placeholderTitle) placeholderTitle.textContent = title;
      if (placeholderText) placeholderText.textContent = text;
      if (placeholderGlyph) placeholderGlyph.textContent = glyph || '♟';
      showScreen('placeholder');
    }

    // —— 存档管理（章节界面） ——
    function snapshotTime(data, level) {
      var snap = data.levelStarts && data.levelStarts[level];
      if (!snap || !snap.ts) return '';
      return String(snap.ts).slice(0, 16).replace('T', ' ');
    }

    function openSaveRewind(ch, slot) {
      var data = STORE.loadChapterSlot(ch.id, slot.slot);
      if (!data) return;
      var unit = ch.id === 0 ? '关' : '天';
      var levels = STORE.levelStartLevels(data.levelStarts);
      var wrap = UI.el('div', 'save-body');
      wrap.appendChild(UI.el('p', 'panel-sub', levels.length
        ? '选择要回到的' + (ch.id === 0 ? '关卡' : '天数') + '开头。回溯会覆盖槽位存档，并清除所选' + (ch.id === 0 ? '关卡' : '天数') + '之后的进度，且无法恢复。'
        : '该存档没有可回溯的关卡开头（旧版存档会在进入下一关后开始记录）。'));
      levels.forEach(function (lv) {
        var row = UI.el('div', 'save-row');
        var info = UI.el('div', 'save-info');
        info.appendChild(UI.el('span', 'save-name', '第 ' + lv + ' ' + unit + ' 开头'));
        var bits = [];
        if (typeof data.level === 'number' && lv === data.level) bits.push(ch.id === 0 ? '存档当前关卡' : '存档当前天数');
        var t = snapshotTime(data, lv);
        if (t) bits.push('快照 ' + t);
        info.appendChild(UI.el('span', 'save-sub', bits.join(' · ') || '—'));
        row.appendChild(info);
        var actions = UI.el('div', 'save-actions');
        var btn = UI.el('button', 'btn small' + (typeof data.level === 'number' && lv === data.level ? ' primary' : ''),
          (typeof data.level === 'number' && lv === data.level) ? '回溯到本关开头' : '回溯到第 ' + lv + ' ' + unit);
        btn.type = 'button';
        btn.addEventListener('click', function () { confirmSaveRewind(ch, slot, data, lv); });
        actions.appendChild(btn);
        row.appendChild(actions);
        wrap.appendChild(row);
      });
      var foot = UI.el('div', 'modal-actions');
      var back = UI.el('button', 'btn', '返回存档列表');
      back.type = 'button';
      back.addEventListener('click', function () { openChapterSaves(ch); });
      foot.appendChild(back);
      wrap.appendChild(foot);
      UI.openModal(wrap, { title: ch.name + ' · ' + ch.theme + ' · 槽位 ' + slot.slot + ' 回溯', wide: true });
    }

    function confirmSaveRewind(ch, slot, data, level) {
      var cur = typeof data.level === 'number' ? data.level : level;
      var unit = ch.id === 0 ? '关' : '天';
      UI.confirmModal({
        title: '确认回溯',
        text: '将槽位 ' + slot.slot + ' 回溯到第 ' + level + ' ' + unit + '开头？' + (level < cur
          ? '第 ' + level + ' ' + unit + '之后的进度与回溯点会被清除，'
          : '第 ' + level + ' ' + unit + '当前已进行的进度会被清除，') + '且无法撤销。',
        okText: '确认回溯',
        cancelText: '取消',
        danger: true,
        onOk: function () {
          var next = STORE.rewindSaveData(data, level);
          if (!next) return;
          STORE.writeChapterSlot(ch.id, slot.slot, next);
          sfx('click');
          UI.closeModal();
          if (battle) battle.resume(next, ch.id, slot.slot);
          showScreen('battle');
        },
        onCancel: function () { openSaveRewind(ch, slot); }
      });
    }

    function openChapterSaves(ch) {
      meta = STORE.loadMeta();
      var slots = STORE.listChapterSlots(ch.id);
      var used = slots.filter(function (s) { return !s.empty; }).length;
      var wrap = UI.el('div', 'save-body');
      wrap.appendChild(UI.el('p', 'panel-sub', used === 0
        ? '本章还没有存档，请新建一个存档开始冒险。'
        : '本章存档 ' + used + ' / ' + STORE.SLOTS_PER_CHAPTER + '：可直接打开，或删除后新建。'));
      slots.forEach(function (slot) {
        var row = UI.el('div', 'save-row');
        var info = UI.el('div', 'save-info');
        info.appendChild(UI.el('span', 'save-name', '槽位 ' + slot.slot + (slot.empty ? '（空）' : '')));
        if (slot.empty) {
          info.appendChild(UI.el('span', 'save-sub', '—'));
        } else {
          var date = slot.ts ? String(slot.ts).slice(0, 16).replace('T', ' ') : '';
          var bits = ['第 ' + slot.level + (ch.id === 0 ? ' 关' : ' 天') + ' · ' + slot.gold + ' 金币'];
          if (slot.result === 'WON') bits.push('已通关');
          if (date) bits.push(date);
          if (slot.debugUsed) bits.push('debug');
          info.appendChild(UI.el('span', 'save-sub', bits.join(' · ')));
        }
        row.appendChild(info);

        if (slot.empty) {
          var newBtn = UI.el('button', 'btn small primary', '新建存档');
          newBtn.type = 'button';
          newBtn.addEventListener('click', function () {
            sfx('click');
            UI.closeModal();
            if (battle) battle.startNewRun(ch.id, slot.slot);
            showScreen('battle');
          });
          row.appendChild(newBtn);
        } else {
          var slotActions = UI.el('div', 'save-actions');
          var openBtn = UI.el('button', 'btn small primary', '打开存档');
          openBtn.type = 'button';
          openBtn.addEventListener('click', function () {
            var data = STORE.loadChapterSlot(ch.id, slot.slot);
            if (!data) return;
            sfx('click');
            UI.closeModal();
            if (battle) battle.resume(data, ch.id, slot.slot);
            showScreen('battle');
          });
          slotActions.appendChild(openBtn);

          if (slot.rewindLevels && slot.rewindLevels.length) {
            var rewindBtn = UI.el('button', 'btn small', '回溯');
            rewindBtn.type = 'button';
            rewindBtn.addEventListener('click', function () {
              sfx('click');
              openSaveRewind(ch, slot);
            });
            slotActions.appendChild(rewindBtn);
          }

          var delBtn = UI.el('button', 'btn small', '删除');
          delBtn.type = 'button';
          delBtn.addEventListener('click', function () {
            UI.confirmModal({
              title: '删除存档',
              text: '确定删除「' + ch.name + ' · ' + ch.theme + ' · 槽位 ' + slot.slot + '」的存档？此操作不可恢复。',
              okText: '确认删除',
              cancelText: '取消',
              danger: true,
              onOk: function () {
                STORE.deleteChapterSlot(ch.id, slot.slot);
                sfx('error');
                refreshChapters();
                openChapterSaves(ch);
              },
              onCancel: function () {
                openChapterSaves(ch);
              }
            });
          });
          slotActions.appendChild(delBtn);
          row.appendChild(slotActions);
        }
        wrap.appendChild(row);
      });
      UI.openModal(wrap, { title: ch.name + ' · ' + ch.theme + ' · 存档', wide: true });
    }

    // —— 按钮接线 ——
    var btnMode20 = document.getElementById('btn-mode-20day');
    if (btnMode20) btnMode20.addEventListener('click', function () {
      sfx('click');
      refreshChapters();
      showScreen('chapters');
    });

    var btnEndless = document.getElementById('btn-mode-endless');
    if (btnEndless) btnEndless.addEventListener('click', function () {
      sfx('click');
      showPlaceholder('无尽模式', '无尽生存模式内容制作中，敬请期待！', '♾', 'title');
    });

    var btnTitleCodex = document.getElementById('btn-title-codex');
    if (btnTitleCodex) btnTitleCodex.addEventListener('click', function () {
      sfx('click');
      showScreen('codex');
    });

    var btnTitleHelp = document.getElementById('btn-title-help');
    if (btnTitleHelp) btnTitleHelp.addEventListener('click', function () {
      sfx('click');
      if (battle && battle.openHelp) battle.openHelp();
    });

    var btnReset = document.getElementById('btn-title-reset');
    if (btnReset) btnReset.addEventListener('click', function () {
      UI.confirmModal({
        title: '重置全部进度',
        text: '将清空所有存档、章节解锁与最高纪录，且不可恢复。确定继续？',
        okText: '确认重置',
        cancelText: '取消',
        danger: true,
        onOk: function () {
          STORE.clearAllProgress();
          meta = STORE.loadMeta();
          refreshTitle();
          refreshChapters();
          sfx('error');
        }
      });
    });

    var btnChaptersBack = document.getElementById('btn-chapters-back');
    if (btnChaptersBack) btnChaptersBack.addEventListener('click', function () {
      sfx('click2');
      showScreen('title');
    });

    var btnPlaceholderBack = document.getElementById('btn-placeholder-back');
    if (btnPlaceholderBack) btnPlaceholderBack.addEventListener('click', function () {
      sfx('click2');
      showScreen(placeholderReturn);
    });

    refreshTitle();

    return {
      refreshTitle: refreshTitle,
      refreshChapters: refreshChapters,
      showPlaceholder: showPlaceholder,
      openTrainingLevels: openTrainingLevels
    };
  }

  global.PVZ = global.PVZ || {};
  global.PVZ.createMenus = createMenus;
}(typeof window !== 'undefined' ? window : globalThis));
