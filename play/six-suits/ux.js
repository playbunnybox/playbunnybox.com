/* Six Suits shared UX layer, used by every game:
   - SUX.celebrate(): the peacock win celebration + results card (and a quieter card for a loss)
   - SUX.tips(): first-time walkthrough, shown once per game
   - SUX.Timer: a play clock that pauses when you leave the app or a sheet is open
   - SUX.motion(): cards slide to their new place whenever the game re-renders (FLIP animation)
   - SUX.store: small localStorage helpers for save / resume
   Needs nothing else; plays nicer with sound.js (SSound) when present. */
(function () {
  const $ = id => document.getElementById(id);
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const store = {
    get(k, d = null) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  /* never leave one word alone on the last line: bind the last two words */
  const tie = h => String(h).replace(/\s+(\S+)\s*$/, "\u00a0$1");
  const fmtTime = ms => { const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); };

  /* ---------- styles ---------- */
  const css = `
  .sux-ov { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; background: rgba(5,4,3,0); transition: background .5s; padding: max(12px, env(safe-area-inset-top, 0px)) 14px max(12px, env(safe-area-inset-bottom, 0px)); box-sizing: border-box; overflow-y: auto; }
  .sux-ov.in { background: rgba(5,4,3,.86); }
  .sux-wrap { width: min(440px, 100%); display: grid; justify-items: center; gap: 6px; }
  .sux-glow { position: absolute; left: 50%; top: 34%; width: 120vmin; height: 120vmin; transform: translate(-50%, -50%) scale(.4); border-radius: 50%; pointer-events: none; opacity: 0;
    background: radial-gradient(circle, rgba(197,158,89,.32) 0%, rgba(197,158,89,.08) 35%, transparent 62%); transition: opacity 1.2s, transform 1.6s cubic-bezier(.2,.7,.2,1); }
  .sux-ov.in .sux-glow { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  .sux-pk { width: min(360px, 86vw); position: relative; }
  .sux-pk svg { width: 100%; height: auto; display: block; overflow: visible; }
  .sux-pk .pk-f { transform: rotate(var(--fold, 0deg)) scale(.5); opacity: 0; transition: transform .9s cubic-bezier(.18,1.25,.4,1), opacity .35s; }
  .sux-pk.open .pk-f { transform: none; opacity: 1; }
  .sux-pk .pk-body { transform: translateY(60px) scale(.85); opacity: 0; transition: transform .8s cubic-bezier(.2,.8,.2,1), opacity .5s; }
  .sux-pk.rise .pk-body { transform: none; opacity: 1; }
  .sux-pk .pk-eye { transition: filter .5s, transform .5s cubic-bezier(.2,1.6,.4,1); }
  .sux-pk .pk-eye.lit { filter: brightness(1.45) drop-shadow(0 0 6px rgba(197,158,89,.9)); transform: scale(1.12); }
  .sux-spark { position: absolute; width: 4px; height: 4px; border-radius: 50%; background: #f3dca6; box-shadow: 0 0 6px 2px rgba(243,220,166,.7); pointer-events: none; opacity: 0; }
  .sux-card { width: 100%; box-sizing: border-box; background: #1a1815; border: 1px solid #8a7142; border-radius: 14px; padding: 16px 16px 14px; display: grid; gap: 10px; text-align: center;
    transform: translateY(24px); opacity: 0; transition: transform .5s cubic-bezier(.2,.8,.2,1), opacity .4s; color: #ece4d2; font-family: "Josefin Sans", "Futura", "Avenir Next", system-ui, sans-serif; }
  .sux-card.in { transform: none; opacity: 1; }
  .sux-card h2 { margin: 0; font-family: "Limelight", "LM Demi", Didot, Georgia, serif; font-weight: 400; color: #c59e59; font-size: 26px; line-height: 1.15; letter-spacing: .02em; text-wrap: balance; }
  .sux-card .sub { margin: -4px 0 0; color: #a69b86; font-size: 14px; line-height: 1.4; text-wrap: balance; }
  .sux-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(72px, 1fr)); gap: 6px; }
  .sux-stat { background: #24211c; border: 1px solid #3a352c; border-radius: 9px; padding: 7px 4px; display: grid; gap: 1px; }
  .sux-stat b { font-size: 19px; font-variant-numeric: tabular-nums; color: #fbf5e5; }
  .sux-stat span { font-size: 9px; letter-spacing: .14em; text-transform: uppercase; color: #a69b86; }
  .sux-stat.best { border-color: #c59e59; } .sux-stat.best span { color: #c59e59; }
  .sux-flag { justify-self: center; font-size: 10px; letter-spacing: .16em; text-transform: uppercase; color: #1a1408; background: #c59e59; border-radius: 999px; padding: 4px 10px; font-weight: 700; }
  .sux-acts { display: flex; gap: 8px; } .sux-acts button { flex: 1 1 0; min-height: 44px; border-radius: 9px; border: 1px solid #3a352c; background: #24211c; color: #ece4d2; font: 700 14px/1 inherit; font-family: inherit; cursor: pointer; }
  .sux-acts button.primary { background: #c59e59; border-color: #c59e59; color: #1a1408; }
  .sux-acts button:focus-visible { outline: 2px solid #c59e59; outline-offset: 2px; }
  .sux-skip { color: #a69b86; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; min-height: 14px; }
  .sux-tipwrap { position: fixed; inset: 0; z-index: 55; display: grid; place-items: center; padding: 16px; box-sizing: border-box; background: rgba(5,4,3,0); transition: background .3s; }
  .sux-tipwrap.in { background: rgba(5,4,3,.62); }
  .sux-tip { position: relative; transform: translateY(16px); opacity: 0; transition: transform .35s, opacity .3s;
    width: min(400px, 100%); box-sizing: border-box; background: #1a1815; border: 1px solid #c59e59; border-radius: 14px; padding: 14px 16px 12px; color: #ece4d2; display: grid; gap: 8px;
    box-shadow: 0 14px 40px rgba(0,0,0,.65); font-family: "Josefin Sans", "Futura", system-ui, sans-serif; }
  .sux-tip.in { transform: none; opacity: 1; }
  .sux-flash { position: fixed; z-index: 70; pointer-events: none; font: 700 15px/1 "Josefin Sans", system-ui, sans-serif; color: #ff8a9c; text-shadow: 0 1px 3px rgba(0,0,0,.8); }
  .sux-tip h3 { margin: 0; font-size: 11px; letter-spacing: .16em; text-transform: uppercase; color: #c59e59; display: flex; justify-content: space-between; }
  .sux-tip p { margin: 0; font-size: 15px; line-height: 1.45; text-wrap: pretty; }
  .sux-tip .row { display: flex; gap: 8px; justify-content: flex-end; }
  .sux-tip button { min-height: 38px; padding: 0 14px; border-radius: 8px; border: 1px solid #3a352c; background: #24211c; color: #ece4d2; font: 700 13px/1 inherit; font-family: inherit; cursor: pointer; }
  .sux-tip button.primary { background: #c59e59; border-color: #c59e59; color: #1a1408; }
  @media (prefers-reduced-motion: reduce) { .sux-pk .pk-f, .sux-pk .pk-body, .sux-card, .sux-tip, .sux-glow { transition: opacity .3s !important; transform: none !important; } }`;
  function injectCSS() { if ($("sux-css")) return; const s = document.createElement("style"); s.id = "sux-css"; s.textContent = css; document.head.appendChild(s); }

  /* ---------- peacock celebration ---------- */
  let PK = null;
  const loadPeacock = () => PK || (PK = fetch("peacock.svg").then(r => r.ok ? r.text() : "").catch(() => ""));
  const snd = (n, ...a) => window.SSound && SSound.play(n, ...a);
  const buzz = ms => window.SSound && SSound.buzz(ms);
  let OPEN = null;
  /* o: { title, sub, stats: [[label, value, isBest]], flag, actions: [{label, primary, fn}], lose } */
  async function celebrate(o) {
    injectCSS(); if (OPEN) OPEN.close(true);
    const win = !o.lose, svg = win ? await loadPeacock() : "";
    const ov = document.createElement("div"); ov.className = "sux-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", o.title);
    ov.innerHTML = `${win ? '<div class="sux-glow"></div>' : ""}<div class="sux-wrap">${win && svg ? `<div class="sux-pk">${svg}</div>` : ""}
      <div class="sux-card"><h2>${tie(esc(o.title))}</h2>${o.sub ? `<p class="sub">${tie(o.sub)}</p>` : ""}${o.flag ? `<span class="sux-flag">${esc(o.flag)}</span>` : ""}
      ${o.stats && o.stats.length ? `<div class="sux-stats">${o.stats.map(([l, v, b]) => `<div class="sux-stat ${b ? "best" : ""}"><b>${esc(v)}</b><span>${esc(b ? "Best " + l : l)}</span></div>`).join("")}</div>` : ""}
      <div class="sux-acts">${(o.actions || []).map((a, i) => `<button type="button" data-i="${i}" class="${a.primary ? "primary" : ""}">${esc(a.label)}</button>`).join("")}</div></div>
      <div class="sux-skip">${win && svg && !reduce() ? "Tap to skip" : ""}</div></div>`;
    document.body.appendChild(ov);
    const pk = ov.querySelector(".sux-pk"), card = ov.querySelector(".sux-card"), timers = [];
    const at = (ms, f) => timers.push(setTimeout(f, ms));
    let done = false;
    const finish = () => { if (done) return; done = true; timers.forEach(clearTimeout); ov.classList.add("in");
      if (pk) { pk.classList.add("rise", "open"); pk.querySelectorAll(".pk-eye").forEach(e => e.classList.add("lit")); }
      card.classList.add("in"); const sk = ov.querySelector(".sux-skip"); if (sk) sk.textContent = ""; const b = card.querySelector("button.primary") || card.querySelector("button"); b && b.focus({ preventScroll: true }); };
    const close = quiet => { timers.forEach(clearTimeout); ov.remove(); if (OPEN && OPEN.ov === ov) OPEN = null; };
    OPEN = { ov, close };
    card.querySelectorAll("button[data-i]").forEach(b => b.onclick = e => { e.stopPropagation(); const a = o.actions[+b.dataset.i]; close(); a && a.fn && a.fn(); });
    ov.addEventListener("click", e => { if (!card.contains(e.target)) finish(); });
    if (window.SSound && SSound.duck) SSound.duck(win ? 4.5 : 2);
    requestAnimationFrame(() => ov.classList.add("in"));
    if (!win || !pk || reduce()) { at(80, finish); if (win) at(120, () => snd("good")); else at(120, () => snd("slide")); return; }
    /* folded: every feather tucked toward the neck */
    const fs = [...pk.querySelectorAll(".pk-f")];
    fs.forEach(f => f.style.setProperty("--fold", (-parseFloat(f.dataset.a) * .92) + "deg"));
    at(250, () => { pk.classList.add("rise"); snd("lift"); });
    /* fan out from the middle feathers to the outside ones */
    const order = fs.map((f, i) => [Math.abs(parseFloat(f.dataset.a)), i]).sort((a, b) => a[0] - b[0]);
    order.forEach(([, i], k) => at(800 + k * 150, () => { fs[i].style.transitionDelay = "0s"; fs[i].style.transform = "none"; fs[i].style.opacity = "1"; snd("flip"); if (k % 2) buzz(6); }));
    at(800 + 6 * 150 + 250, () => { pk.querySelectorAll(".pk-eye").forEach((e, k) => at(k * 90, () => { e.classList.add("lit"); snd("chip"); })); snd("win"); buzz(30); sparkle(pk); });
    at(2900, () => card.classList.add("in"));
    at(3300, finish);
  }
  function sparkle(host) {
    if (reduce()) return; const r = host.getBoundingClientRect();
    for (let i = 0; i < 26; i++) { const s = document.createElement("i"); s.className = "sux-spark"; host.appendChild(s);
      const x = r.width / 2, y = r.height * .78, a = -Math.PI * (Math.random()), d = r.width * (.25 + Math.random() * .45);
      s.style.left = x + "px"; s.style.top = y + "px";
      s.animate([{ opacity: 0, transform: "translate(0,0) scale(.4)" }, { opacity: 1, offset: .2 }, { opacity: 0, transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) scale(1)` }], { duration: 900 + Math.random() * 700, delay: Math.random() * 300, easing: "cubic-bezier(.2,.7,.2,1)", fill: "forwards" }).onfinish = () => s.remove(); }
  }

  /* ---------- first-time tips ---------- */
  function tips(key, steps, force = false) {
    injectCSS(); const k = "ss-tips-" + key; if (!force && store.get(k)) return; if (!steps.length) return;
    if (document.querySelector(".sux-tipwrap")) return;
    let i = 0; const wrap = document.createElement("div"); wrap.className = "sux-tipwrap"; const el = document.createElement("div"); el.className = "sux-tip"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-live", "polite"); wrap.appendChild(el); document.body.appendChild(wrap);
    const draw = () => { const [t, p] = steps[i];
      el.innerHTML = `<h3><span>${esc(t)}</span><span>${i + 1} / ${steps.length}</span></h3><p>${tie(p)}</p><div class="row">${i < steps.length - 1 ? '<button type="button" data-x="skip">Skip</button><button type="button" class="primary" data-x="next">Next</button>' : '<button type="button" class="primary" data-x="done">Got it</button>'}</div>`;
      el.querySelectorAll("button").forEach(b => b.onclick = e => { e.stopPropagation(); if (b.dataset.x === "next") { i++; draw(); } else { store.set(k, 1); el.classList.remove("in"); wrap.classList.remove("in"); setTimeout(() => wrap.remove(), 350); } }); const f = el.querySelector("button.primary"); f && f.focus({ preventScroll: true }); };
    draw(); setTimeout(() => { wrap.classList.add("in"); el.classList.add("in"); }, 400);
  }

  /* ---------- timer ---------- */
  class Timer {
    constructor(onTick) { this.ms = 0; this.run = false; this.t = 0; this.onTick = onTick; this.blocked = () => false;
      this.iv = setInterval(() => { if (this.run && !this.blocked() && !document.hidden) { const n = performance.now(); this.ms += n - this.t; this.t = n; } else this.t = performance.now(); this.onTick && this.onTick(this); }, 500); }
    start() { if (!this.run) { this.run = true; this.t = performance.now(); } }
    stop() { this.tick(); this.run = false; }
    reset(ms = 0) { this.ms = ms; this.run = false; this.t = performance.now(); }
    tick() { if (this.run && !this.blocked() && !document.hidden) { const n = performance.now(); this.ms += n - this.t; this.t = n; } }
    get text() { return fmtTime(this.ms); }
  }

  /* ---------- card motion ----------
     Wrap the game's global render(). Before it runs, remember where every [data-cid] element sits;
     after, slide each card from its old spot to its new one. New cards fade and drop in, or fly from origin(cid). */
  const M = { skip: 0, on: true };
  function motion(opts = {}) {
    const root = () => document.querySelector(opts.root || "#app") || document.body;
    const orig = window.render; if (typeof orig !== "function") return;
    window.render = function () {
      const anim = M.on && !M.skip && !reduce();
      let before = null;
      if (anim) { before = new Map(); root().querySelectorAll("[data-cid]").forEach(el => { if (el.offsetParent !== null) { const r = el.getBoundingClientRect(); if (r.width) before.set(el.dataset.cid, r); } }); }
      const res = orig.apply(this, arguments);
      if (M.skip > 0) M.skip--;
      if (anim && before.size) {
        const after = root().querySelectorAll("[data-cid]"); let moved = 0; const jobs = [];
        after.forEach(el => { if (el.offsetParent === null || el.closest(".sux-ov")) return; const r = el.getBoundingClientRect(); if (!r.width) return; const b = before.get(el.dataset.cid);
          if (b) { const dx = b.left - r.left, dy = b.top - r.top; if (Math.abs(dx) + Math.abs(dy) > 3) { moved++; jobs.push([el, dx, dy, Math.hypot(dx, dy)]); } }
          else if (opts.enter !== false) { const o = opts.origin && opts.origin(el.dataset.cid, el); if (o) { const dx = o.left + o.width / 2 - (r.left + r.width / 2), dy = o.top + o.height / 2 - (r.top + r.height / 2); jobs.push([el, dx, dy, Math.hypot(dx, dy), true]); } else jobs.push([el, 0, -10, 0, "fade"]); } });
        if (moved <= (opts.max || 30)) for (const [el, dx, dy, d, fresh] of jobs) {
          const dur = Math.min(340, 170 + d * .25);
          try {
            if (fresh === "fade") el.animate([{ opacity: 0, translate: `0 ${dy}px` }, { opacity: 1, translate: "0 0" }], { duration: 200, easing: "ease-out" });
            else el.animate([{ translate: `${dx}px ${dy}px`, zIndex: 30 }, { translate: "0 0", zIndex: 30 }], { duration: dur, easing: "cubic-bezier(.2,.75,.25,1)" });
          } catch (e) {}
        }
      }
      return res;
    };
  }


  /* ---------- table-game kit: save / resume, match timer, results card, win record, tips ----------
     c: { key, tips, getState() -> object|null, title } — the game supplies its own resume logic. */
  function tableKit(c) {
    const K = { timer: new Timer(), key: c.key };
    K.timer.blocked = () => { const o = $("overlay"); return (o && !o.hidden) || !!document.querySelector(".sux-ov, .sux-tipwrap"); };
    const SK = c.key + "-save-v1", WK = c.key + "-wins-v1";
    const ser = (k, v) => v instanceof Set ? { __set: [...v] } : v;
    const des = (k, v) => v && typeof v === "object" && Array.isArray(v.__set) ? new Set(v.__set) : v;
    let T = 0, off = false;
    K.saveNow = () => { clearTimeout(T); if (off) return; try { const st = c.getState(); if (!st) { store.del(SK); return; } st.__v = 1; st.__ms = Math.round(K.timer.ms); localStorage.setItem(SK, JSON.stringify(st, ser)); } catch (e) {} };
    K.schedule = () => { clearTimeout(T); T = setTimeout(K.saveNow, 500); };
    K.clear = () => { clearTimeout(T); store.del(SK); };
    K.load = () => { try { const t = localStorage.getItem(SK); if (!t) return null; const d = JSON.parse(t, des); return d && d.__v === 1 ? d : null; } catch (e) { return null; } };
    K.pause = on => { off = on; };
    K.wins = () => Object.assign({ played: 0, won: 0, fastest: null, streak: 0, bestStreak: 0 }, store.get(WK, {}));
    K.matchStart = () => { K.timer.reset(0); K.timer.start(); };
    K.restoreTimer = d => { K.timer.reset((d && d.__ms) || 0); K.timer.start(); };
    /* r: { won, title, sub, stats: [[label, value]], actions: [{label, primary, fn}] } */
    K.matchOver = r => {
      K.timer.stop(); K.clear(); const W = K.wins(); W.played++; let fast = false;
      if (r.won) { W.won++; W.streak++; W.bestStreak = Math.max(W.bestStreak, W.streak); if (W.fastest == null || K.timer.ms < W.fastest) { fast = W.won > 1; W.fastest = Math.round(K.timer.ms); } }
      else W.streak = 0;
      store.set(WK, W);
      const flag = r.won ? (W.won === 1 ? "First win" : fast ? "Fastest win yet" : W.streak > 1 ? `${W.streak} wins in a row` : "") : "";
      const stats = [...(r.stats || []), ["Time", fmtTime(K.timer.ms), fast]];
      setTimeout(() => celebrate({ title: r.title, sub: r.sub, lose: !r.won, flag, stats, actions: r.actions || [{ label: "Close", primary: true }] }), r.delay ?? 900);
    };
    K.statsHTML = () => { const W = K.wins(); return `<h3>Your matches</h3><dl class="kv"><dt>Won</dt><dd>${W.won} of ${W.played}${W.played ? ` (${Math.round(100 * W.won / W.played)}%)` : ""}</dd><dt>Fastest win</dt><dd>${W.fastest != null ? fmtTime(W.fastest) : "–"}</dd><dt>Win streak</dt><dd>${W.streak} now · best ${W.bestStreak}</dd></dl>`; };
    K.tipsButton = () => `<div class="row"><button class="btn" type="button" data-sux-tips="${c.key}">Show the tips again</button></div>`;
    document.addEventListener("click", e => { const b = e.target.closest && e.target.closest(`[data-sux-tips="${c.key}"]`); if (!b) return; const o = $("overlay"); if (o) o.hidden = true; tips(c.key, c.tips || [], true); });
    const orig = window.render; if (typeof orig === "function") window.render = function () { const x = orig.apply(this, arguments); K.schedule(); return x; };
    window.addEventListener("pagehide", K.saveNow); document.addEventListener("visibilitychange", () => { if (document.hidden) K.saveNow(); });
    if (c.tips) setTimeout(() => { if (!document.querySelector(".sux-ov")) tips(c.key, c.tips); }, 800);
    /* "X is thinking…" lines get a pulsing dot, so a bot's pause never looks like a freeze */
    const markWait = () => document.querySelectorAll("#prompt .msg, .stage-foot").forEach(e => e.classList.toggle("sux-wait", /…\s*$/.test(e.textContent.trim()) && !/^\s*…\s*$/.test(e.textContent)));
    const pr = $("prompt"), st = $("stage") || document.querySelector(".tcenter");
    [pr, st].forEach(n => n && new MutationObserver(markWait).observe(n, { childList: true, subtree: true, characterData: true })); markWait();
    return K;
  }
  /* where a seat sits on screen, for cards that fly in from another player */
  const seatRect = i => { const el = document.querySelectorAll("#seats .tseat")[i]; return el ? el.getBoundingClientRect() : null; };

  function flash(el, text) { if (!el) return; const r = el.getBoundingClientRect(), f = document.createElement("div"); f.className = "sux-flash"; f.textContent = text; f.style.left = (r.left + r.width / 2 - 14) + "px"; f.style.top = (r.top - 4) + "px"; document.body.appendChild(f);
    if (reduce()) { setTimeout(() => f.remove(), 900); return; }
    f.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, offset: .15 }, { opacity: 0, transform: "translateY(-26px)" }], { duration: 1100, easing: "ease-out" }).onfinish = () => f.remove(); }
  window.SUX = { flash, tie, tableKit, seatRect, celebrate, tips, Timer, motion, motionCtl: M, store, fmtTime, esc, closeCelebration: () => OPEN && OPEN.close() };
})();
