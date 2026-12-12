// audio.js — Web Audio 合成音效（零音频文件；可静音；首次手势后解锁）
(function (global) {
  'use strict';

  function createAudio(opts) {
    opts = opts || {};
    var muted = !!opts.muted;
    var ctx = null;

    function ensureCtx() {
      if (ctx) return ctx;
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { ctx = null; }
      return ctx;
    }

    function unlock() {
      var c = ensureCtx();
      if (!c) return;
      if (c.state === 'suspended') {
        var p = c.resume();
        if (bgmWanted && !muted && bgmTimer === null) {
          if (p && p.then) p.then(function () { if (bgmWanted && !muted) scheduleBgm(); });
          else scheduleBgm();
        }
      } else if (bgmWanted && !muted && bgmTimer === null) {
        scheduleBgm();
      }
    }

    function tone(freq, dur, type, gainV, when, slideTo) {
      var c = ensureCtx();
      if (!c) return;
      var t0 = c.currentTime + (when || 0);
      var osc = c.createOscillator();
      var g = c.createGain();
      osc.type = type || 'square';
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gainV || 0.08, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    }

    function noise(dur, gainV, when, filterFreq) {
      var c = ensureCtx();
      if (!c) return;
      var t0 = c.currentTime + (when || 0);
      var len = Math.max(1, Math.floor(c.sampleRate * dur));
      var buf = c.createBuffer(1, len, c.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = c.createBufferSource();
      src.buffer = buf;
      var g = c.createGain();
      var f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(filterFreq || 1200, t0);
      g.gain.setValueAtTime(gainV || 0.12, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f);
      f.connect(g);
      g.connect(c.destination);
      src.start(t0);
    }

    var PRESETS = {
      click: function () { tone(600, 0.06, 'square', 0.04); },
      click2: function () { tone(480, 0.05, 'square', 0.035); },
      error: function () { tone(180, 0.16, 'sawtooth', 0.06, 0, 120); },
      plant: function () { tone(360, 0.09, 'triangle', 0.09, 0, 520); noise(0.08, 0.05, 0, 900); },
      coin: function () { tone(880, 0.06, 'square', 0.05); tone(1320, 0.09, 'square', 0.05, 0.06); },
      buy: function () { tone(520, 0.07, 'triangle', 0.08); tone(780, 0.08, 'triangle', 0.07, 0.07); },
      shoot: function () { tone(700, 0.08, 'sawtooth', 0.06, 0, 240); },
      hit: function () { noise(0.12, 0.14, 0, 700); tone(140, 0.1, 'square', 0.07, 0, 90); },
      die: function () { tone(300, 0.18, 'sawtooth', 0.07, 0, 70); noise(0.16, 0.1, 0.02, 500); },
      step: function () { noise(0.06, 0.06, 0, 380); },
      knock: function () { tone(260, 0.14, 'sine', 0.09, 0, 820); },
      slay: function () { tone(90, 0.3, 'sawtooth', 0.12, 0, 40); noise(0.28, 0.16, 0, 400); },
      promote: function () { tone(660, 0.1, 'triangle', 0.07); tone(880, 0.1, 'triangle', 0.07, 0.1); tone(1180, 0.16, 'triangle', 0.08, 0.2); },
      wave: function () { tone(523, 0.1, 'triangle', 0.08); tone(659, 0.1, 'triangle', 0.08, 0.1); tone(784, 0.16, 'triangle', 0.09, 0.2); },
      win: function () {
        tone(523, 0.14, 'square', 0.07); tone(659, 0.14, 'square', 0.07, 0.14);
        tone(784, 0.14, 'square', 0.07, 0.28); tone(1047, 0.34, 'square', 0.08, 0.42);
      },
      lose: function () { tone(392, 0.22, 'sawtooth', 0.07, 0, 330); tone(262, 0.5, 'sawtooth', 0.08, 0.2, 160); },
      turn: function () { tone(520, 0.08, 'sine', 0.05, 0, 700); },
      charge: function () { tone(180, 0.22, 'sawtooth', 0.08, 0, 700); noise(0.18, 0.08, 0.04, 1600); },
      execute: function () { tone(740, 0.06, 'square', 0.07); tone(370, 0.16, 'sawtooth', 0.09, 0.05, 180); noise(0.12, 0.09, 0, 900); },
      volley: function () {
        tone(880, 0.06, 'triangle', 0.05); tone(988, 0.06, 'triangle', 0.05, 0.05);
        tone(1175, 0.08, 'triangle', 0.05, 0.1); tone(1318, 0.1, 'triangle', 0.05, 0.15);
      },
      summon: function () { tone(80, 0.5, 'sawtooth', 0.1, 0, 120); noise(0.4, 0.1, 0.05, 500); tone(120, 0.3, 'square', 0.045, 0.2); },
      trap: function () { noise(0.08, 0.12, 0, 2200); tone(320, 0.08, 'square', 0.06, 0.03, 90); },
      dive: function () { tone(520, 0.3, 'sine', 0.06, 0, 110); noise(0.24, 0.08, 0.04, 700); }
    };

    function play(name) {
      if (muted) return;
      var fn = PRESETS[name];
      if (fn) {
        try { fn(); } catch (e) { /* 静默降级 */ }
      }
    }

    // —— 程序化 BGM（零素材，两个章节各一段循环） ——
    var bgmTimer = null;
    var bgmChapter = 1;
    var bgmWanted = false;
    var bgmStep = 0;

    var BGM1 = {
      stepMs: 205,
      melody: [523, 659, 784, 659, 587, 698, 880, 698, 523, 659, 784, 987, 880, 784, 659, 587],
      bass: [131, 131, 165, 165, 147, 147, 196, 196],
      bassGain: 0.022,
      leadGain: 0.022
    };
    var BGM2 = {
      stepMs: 260,
      melody: [440, 523, 659, 523, 392, 494, 587, 494, 415, 523, 622, 523, 440, 523, 659, 880],
      bass: [110, 98, 110, 82],
      bassGain: 0.026,
      leadGain: 0.02
    };

    function bgmTick() {
      if (!bgmWanted || muted) return;
      var cfg = bgmChapter === 2 ? BGM2 : BGM1;
      var i = bgmStep % cfg.melody.length;
      try {
        tone(cfg.melody[i], 0.16, bgmChapter === 2 ? 'sine' : 'triangle', cfg.leadGain);
        if (i % 4 === 0) {
          var b = cfg.bass[Math.floor(i / 4) % cfg.bass.length];
          tone(b, bgmChapter === 2 ? 0.5 : 0.34, 'sine', cfg.bassGain);
        }
        if (bgmChapter === 2 && i === 0) noise(0.5, 0.018, 0.1, 420);
        if (bgmChapter === 1 && i === 8) tone(cfg.melody[0] / 2, 0.2, 'triangle', 0.012);
      } catch (e) { /* 静默降级 */ }
      bgmStep += 1;
    }

    function scheduleBgm() {
      if (bgmTimer !== null) {
        clearInterval(bgmTimer);
        bgmTimer = null;
      }
      if (!bgmWanted || muted) return;
      var c = ensureCtx();
      if (!c) return;
      if (c.state !== 'running') {
        if (c.state === 'suspended') {
          var p = c.resume();
          if (p && p.then) p.then(function () { if (bgmWanted && !muted) scheduleBgm(); });
        }
        return;
      }
      bgmStep = 0;
      bgmTick();
      bgmTimer = setInterval(bgmTick, bgmChapter === 2 ? BGM2.stepMs : BGM1.stepMs);
    }

    function startBgm(chapter) {
      var next = chapter === 2 ? 2 : 1;
      if (bgmWanted && bgmChapter === next && bgmTimer !== null) return;
      bgmChapter = next;
      bgmWanted = true;
      if (!muted) scheduleBgm();
    }

    function stopBgm() {
      bgmWanted = false;
      if (bgmTimer !== null) {
        clearInterval(bgmTimer);
        bgmTimer = null;
      }
    }

    function setMuted(v) {
      var next = !!v;
      if (next === muted) return;
      muted = next;
      if (muted) {
        if (bgmTimer !== null) {
          clearInterval(bgmTimer);
          bgmTimer = null;
        }
      } else if (bgmWanted) {
        scheduleBgm();
      }
    }
    function isMuted() { return muted; }

    return {
      unlock: unlock,
      play: play,
      setMuted: setMuted,
      isMuted: isMuted,
      startBgm: startBgm,
      stopBgm: stopBgm
    };
  }

  global.PVZ = global.PVZ || {};
  global.PVZ.createAudio = createAudio;
}(typeof window !== 'undefined' ? window : globalThis));
