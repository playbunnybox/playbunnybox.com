/* Six Suits shared sound layer: looped music (handed between pages), synthesized card sounds, haptics,
   a mute button in the header and Music / Sound effects / Haptics switches for each game's menu.
   Settings are shared with Six Pillars and the home screen (localStorage "sp-settings-v1").
   Games hook in with SSound.onLog(rules) and SSound.wrapIO(...); none of this touches game rules or the bot sims. */
(function () {
  const KEY = "sp-settings-v1", LOOP = { start: 50.85, end: 118.467 };
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { return {}; } };
  const st = Object.assign({ music: true, sfx: true, haptics: true }, read());
  function save() { const v = read(); v.music = st.music; v.sfx = st.sfx; v.haptics = st.haptics; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} paint(); }

  /* ---------- audio graph ---------- */
  let ctx = null, gm = null, gs = null, noise = null, buf = null, src = null, loading = false, off = 0, t0 = 0;
  function ac() {
    if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
      ctx = new C(); gm = ctx.createGain(); gm.gain.value = 0; gm.connect(ctx.destination);
      gs = ctx.createGain(); gs.gain.value = .8; gs.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    if (ctx.state === "suspended" && !document.hidden) ctx.resume();
    return ctx;
  }
  /* music, with its position handed between pages so the song carries on */
  const wrapPos = p => p >= LOOP.end ? LOOP.start + (p - LOOP.start) % (LOOP.end - LOOP.start) : p;
  function pos() { return src ? wrapPos(off + (ctx.currentTime - t0)) : null; }
  function savePos() { const p = pos(); if (p != null && st.music) try { sessionStorage.setItem("ss-music-pos", JSON.stringify({ p, t: Date.now() })); } catch (e) {} }
  function takePos() { try { const o = JSON.parse(sessionStorage.getItem("ss-music-pos") || "null"); sessionStorage.removeItem("ss-music-pos"); if (!o || Date.now() - o.t > 30000) return 0; return wrapPos(o.p + (Date.now() - o.t) / 1000); } catch (e) { return 0; } }
  async function music() {
    const c = ac(); if (!c) return;
    gm.gain.setTargetAtTime(st.music ? .32 : 0, c.currentTime, .4);
    if (src || loading || !st.music) return;
    loading = true;
    try { if (!buf) { const ab = await (await fetch("audio/six-pillars-music.mp3")).arrayBuffer(); buf = await new Promise((ok, no) => c.decodeAudioData(ab, ok, no)); } } catch (e) { loading = false; return; }
    loading = false; if (src) return;
    src = c.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = LOOP.start; src.loopEnd = Math.min(LOOP.end, buf.duration);
    off = takePos(); t0 = c.currentTime; src.connect(gm); src.start(0, off);
  }
  /* dip the music for a moment (win celebrations), then bring it back */
  function duck(sec = 3) { if (!ctx || !gm || !st.music) return; const t = ctx.currentTime; gm.gain.cancelScheduledValues(t); gm.gain.setTargetAtTime(.1, t, .15); gm.gain.setTargetAtTime(.32, t + sec, .9); }
  function setMusic(on) { st.music = on; save(); if (on) music(); else if (ctx) gm.gain.setTargetAtTime(0, ctx.currentTime, .15); }

  /* ---------- sound effects (same voices as Six Pillars) ---------- */
  function burst(t, dur, freq, q, gain, attack = .002) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(gs); s.start(t, Math.random() * .8, dur + .05);
  }
  function tone(t, f0, dur, gain, type = "sine", f1 = f0 * .55) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    o.connect(g); g.connect(gs); o.start(t); o.stop(t + dur + .02);
  }
  const SFX = {
    place(t) { burst(t, .045, 2600, 1.1, .55); tone(t, 190, .05, .28); burst(t + .016, .03, 5200, 2.2, .16); },
    pillar(t) { SFX.place(t); burst(t + .028, .05, 6800, 3, .12); },
    flip(t) { burst(t, .09, 3800, .7, .22, .012); burst(t + .05, .035, 2200, 1.2, .2); },
    lift(t) { burst(t, .035, 4200, 1.2, .1, .006); },
    slide(t) { burst(t, .2, 1600, .6, .14, .06); burst(t + .17, .035, 2400, 1.1, .18); },
    shuffle(t) { let u = t; for (let i = 0; i < 30; i++) { u += .022 + Math.random() * .012; burst(u, .022, 2200 + Math.random() * 2200, 1.6, .1 + .12 * Math.sin(Math.PI * i / 30)); }
      burst(u + .05, .28, 1700, .5, .16, .12); tone(u + .36, 150, .06, .3); burst(u + .36, .04, 2500, 1, .3); },
    win(t) { for (let i = 0; i < 12; i++) SFX.pillar(t + i * .075); },
    /* extras for the table games */
    deal(t, n = 8) { for (let i = 0; i < n; i++) SFX.flip(t + i * .07); },
    sweep(t) { burst(t, .16, 2000, .6, .2, .05); SFX.place(t + .15); },
    clash(t) { SFX.place(t); SFX.place(t + .03); tone(t + .01, 120, .09, .3); },
    knock(t) { tone(t, 160, .06, .35); burst(t, .02, 900, 1, .25); tone(t + .11, 160, .06, .3); burst(t + .11, .02, 900, 1, .2); },
    chip(t) { tone(t, 2400 + Math.random() * 500, .05, .07, "triangle", 2200); burst(t, .03, 5200, 4, .12); },
    chips(t, n = 3) { for (let i = 0; i < n; i++) SFX.chip(t + i * .045 + Math.random() * .015); },
    good(t) { [784, 988, 1319].forEach((f, i) => tone(t + i * .07, f, .32, .06, "triangle", f)); },
  };
  let quiet = 0;
  function play(name, ...a) { if (!st.sfx || quiet || !SFX[name]) return; const c = ac(); if (!c) return; SFX[name](c.currentTime + .005, ...a); }
  /* haptics: Android vibrates; iPhone (iOS 18+) gets a tick from a hidden switch control */
  let hx = null;
  function buzz(ms = 8) {
    if (!st.haptics || quiet) return;
    if (navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} return; }
    if (!hx) { hx = document.createElement("label"); hx.style.cssText = "position:fixed;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none"; hx.innerHTML = '<input type="checkbox" switch tabindex="-1">'; document.body.appendChild(hx); }
    try { hx.click(); } catch (e) {}
  }

  /* ---------- hooks ---------- */
  const plain = h => String(h).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
  /* rules: [regex, (match, cls, text) => void] — first match wins. Wraps the game's global log(). */
  function onLog(rules) {
    const orig = window.log; if (typeof orig !== "function") return;
    window.log = function (txt, cls) { const r = orig.apply(this, arguments);
      try { const t = plain(txt); for (const [re, fn] of rules) { const m = t.match(re); if (m) { fn(m, cls, t); break; } } } catch (e) {}
      return r; };
  }
  /* wrap a global function: run after it (fn gets the args and result) */
  function after(name, fn) { const orig = window[name]; if (typeof orig !== "function") return;
    window[name] = function () { const r = orig.apply(this, arguments); try { fn([...arguments], r); } catch (e) {} return r; }; }
  /* wrap methods on the object a factory (e.g. liveIO) returns; fn runs when the method's promise resolves */
  function wrapIO(factory, methods) { const orig = window[factory]; if (typeof orig !== "function") return;
    window[factory] = function () { const io = orig.apply(this, arguments);
      for (const [k, fn] of Object.entries(methods)) { const m = io[k]; if (typeof m !== "function") continue;
        io[k] = async function () { const r = await m.apply(this, arguments); try { fn([...arguments], r); } catch (e) {} return r; }; }
      return io; }; }
  function quietDuring(name) { const orig = window[name]; if (typeof orig !== "function") return;
    window[name] = async function () { quiet++; try { return await orig.apply(this, arguments); } finally { quiet--; } }; }
  const later = (ms, f) => setTimeout(f, ms);

  /* ---------- UI: header mute button + menu switches ---------- */
  const ON = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M2 6h2.6L8 3v10L4.6 10H2z" fill="currentColor"/><path d="M10.4 5.4a3.6 3.6 0 0 1 0 5.2M12.2 3.6a6.1 6.1 0 0 1 0 8.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
  const OFF = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M2 6h2.6L8 3v10L4.6 10H2z" fill="currentColor"/><path d="M10.5 5.8l4 4.4M14.5 5.8l-4 4.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
  let btn = null;
  function paint() { if (!btn) return; const on = st.music || st.sfx; btn.innerHTML = on ? ON : OFF; btn.setAttribute("aria-label", on ? "Mute" : "Unmute"); btn.setAttribute("aria-pressed", String(!on)); }
  const seg = (k, v) => `<div class="seg">${[["1", "On"], ["0", "Off"]].map(([x, l]) => `<button class="btn sm" data-ssnd="${k}" data-v="${x}" aria-pressed="${String(v) === x}">${l}</button>`).join("")}</div>`;
  function menuHTML() { return `<h3>Music</h3>${seg("music", st.music ? 1 : 0)}<h3>Sound effects</h3>${seg("sfx", st.sfx ? 1 : 0)}<h3>Haptics</h3>${seg("haptics", st.haptics ? 1 : 0)}`; }
  function bindMenu(root = document) {
    root.querySelectorAll("[data-ssnd]").forEach(b => b.addEventListener("click", e => { e.stopPropagation();
      const k = b.dataset.ssnd, on = b.dataset.v === "1";
      if (k === "music") setMusic(on); else { st[k] = on; save(); if (k === "sfx" && on) play("place"); if (k === "haptics" && on) buzz(15); }
      root.querySelectorAll(`[data-ssnd="${k}"]`).forEach(x => x.setAttribute("aria-pressed", String(x === b))); }));
  }
  function boot() {
    const tools = document.querySelector(".tools");
    if (tools && !document.getElementById("btnSound")) { btn = document.createElement("button"); btn.className = "tbtn"; btn.id = "btnSound"; btn.type = "button";
      const home = tools.querySelector('a[href="index.html"]'); home ? home.after(btn) : tools.prepend(btn);
      btn.onclick = () => { const on = !(st.music || st.sfx); st.sfx = on; setMusic(on); }; paint(); }
    const kick = () => { ac(); if (st.music) music(); };
    ["pointerdown", "keydown"].forEach(t => document.addEventListener(t, kick, { once: true, capture: true }));
    document.addEventListener("visibilitychange", () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume(); });
    window.addEventListener("pagehide", savePos);
    document.querySelectorAll('a[href="index.html"]').forEach(a => a.addEventListener("click", savePos));
    try { if (st.music && sessionStorage.getItem("ss-music-pos")) { const c = ac(); if (c && c.state === "running") music(); } } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();

  window.SSound = { play, buzz, duck, music, setMusic, onLog, after, wrapIO, quietDuring, later, menuHTML, bindMenu, settings: st };
})();
