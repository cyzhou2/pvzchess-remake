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
      if (c && c.state === 'suspended') c.resume();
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
      turn: function () { tone(520, 0.08, 'sine', 0.05, 0, 700); }
    };

    function play(name) {
      if (muted) return;
      var fn = PRESETS[name];
      if (fn) {
        try { fn(); } catch (e) { /* 静默降级 */ }
      }
    }

    function setMuted(v) { muted = !!v; }
    function isMuted() { return muted; }

    return { unlock: unlock, play: play, setMuted: setMuted, isMuted: isMuted };
  }

  global.PVZ = global.PVZ || {};
  global.PVZ.createAudio = createAudio;
}(typeof window !== 'undefined' ? window : globalThis));
