// Doorbells, made from scratch with the browser's own sound. No audio files.
const BELLS = (() => {
  let ac;
  const ctx = () => { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); return ac; };
  // one note: start time, pitch, length, loudness, wave, pitch to slide to
  function note(t, f, d, v = .4, type = 'sine', to) {
    const a = ctx(), o = a.createOscillator(), g = a.createGain(), s = a.currentTime + t + .03;
    o.type = type; o.frequency.setValueAtTime(f, s);
    if (to) o.frequency.exponentialRampToValueAtTime(to, s + d);
    g.gain.setValueAtTime(.0001, s); g.gain.exponentialRampToValueAtTime(v, s + .012); g.gain.exponentialRampToValueAtTime(.0001, s + d);
    o.connect(g).connect(a.destination); o.start(s); o.stop(s + d + .05);
  }
  const bell = (t, f, d = 1.3, v = .4) => { note(t, f, d, v); note(t, f * 2.01, d * .6, v * .35); note(t, f * 3.02, d * .3, v * .2); };
  function thump(t, v = .9) { note(t, 170, .13, v, 'sine', 60); note(t, 420, .04, v * .4, 'square', 120); }
  const list = [
    ['Classic ding-dong', () => { bell(0, 659); bell(.55, 523, 1.8); }],
    ['Fancy mansion', () => [392, 523, 587, 784, 587, 784, 523].forEach((f, i) => bell(i * .34, f, 1.8, .32))],
    ['Angry buzzer', () => { note(0, 110, .5, .35, 'sawtooth'); note(0, 117, .5, .3, 'square'); note(.65, 110, 1.1, .35, 'sawtooth'); note(.65, 117, 1.1, .3, 'square'); }],
    ['Police knock', () => [0, .17, .34, .51, .95, 1.12, 1.29].forEach(t => thump(t))],
    ['Haunted house', () => { bell(0, 196, 3, .45); bell(.9, 185, 3, .45); note(.4, 300, 2.6, .12, 'triangle', 900); note(.5, 313, 2.6, .1, 'triangle', 880); }],
    ['Dying battery', () => { note(0, 659, .8, .35, 'triangle', 520); note(.75, 523, 1.9, .35, 'triangle', 90); }],
    ['Clown horn', () => [0, .38].forEach(t => { note(t, 330, .28, .3, 'sawtooth', 220); note(t, 495, .28, .2, 'square', 330); })],
    ['Way too eager', () => { for (let i = 0; i < 9; i++) bell(i * .15, i % 2 ? 523 : 659, .5, .32); }],
  ];
  return { names: list.map(b => b[0]), play(i) { try { (list[i] || list[0])[1](); } catch (e) {} }, time() { try { note(0, 880, .16, .35, 'square'); note(.22, 880, .16, .35, 'square'); note(.44, 587, .5, .35, 'square'); } catch (e) {} },
    over() { try { bell(0, 131, 3.5, .6); bell(.05, 196, 3, .3); [523, 659, 784, 1047].forEach((f, i) => note(.5 + i * .13, f, .5, .25, 'triangle')); } catch (e) {} }, unlock() { try { ctx(); } catch (e) {} } };
})();
