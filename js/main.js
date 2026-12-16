// main.js — 启动与屏幕切换
(function (global) {
  'use strict';

  function boot() {
    var PVZ = global.PVZ;
    var meta = PVZ.storage.loadMeta();
    var audio = PVZ.createAudio({ muted: meta.muted });
    var battle = null;
    var menus = null;
    var codex = null;
    var current = null;

    function showScreen(name) {
      if (current === 'battle' && name !== 'battle' && battle) battle.hide();
      var screens = document.querySelectorAll('.screen');
      for (var i = 0; i < screens.length; i += 1) screens[i].classList.remove('active');
      var target = document.getElementById('screen-' + name);
      if (target) target.classList.add('active');
      current = name;
      if (name === 'battle' && battle) battle.show();
      // 标题 / 章节 / 图鉴 / 占位页沿用第一章 BGM；战斗内由 battle 按章节切换
      if (name === 'title' || name === 'chapters' || name === 'codex' || name === 'placeholder') {
        if (audio && audio.startBgm) audio.startBgm(1);
      }
      if (name === 'title' && menus) menus.refreshTitle();
      if (name === 'chapters' && menus) menus.refreshChapters();
      if (name === 'codex' && codex) codex.open();
    }

    battle = PVZ.createBattle({
      audio: audio,
      onExit: function () { showScreen('chapters'); },
      onOpenTrainingSelect: function () { if (menus) menus.openTrainingLevels(); }
    });

    codex = PVZ.createCodex({ audio: audio, showScreen: showScreen });

    menus = PVZ.createMenus({
      audio: audio,
      battle: battle,
      showScreen: showScreen
    });

    var overlay = document.getElementById('overlay');
    if (overlay) {
      overlay.addEventListener('pointerdown', function (e) {
        if (e.target === overlay && overlay.dataset.dismissible === '1') PVZ.ui.closeModal();
      });
    }

    document.addEventListener('pointerdown', function () { audio.unlock(); }, { passive: true });

    showScreen('title');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}(typeof window !== 'undefined' ? window : globalThis));
