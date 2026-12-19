/* Six Suits card-table layer, shared by every game.
   Each game renders its seats into #seats (via TableUI.seat) and its centre
   content into #stage. This file positions the seats around the oval, places
   each seat's "front" items (bets, played cards, melds) on the felt toward
   the centre, and fans the player's hand. It never touches game state. */
(function () {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /* Angle (degrees, screen coords: 90 = bottom) for seat i of n, where seat 0 is you at the bottom.
     Seats run clockwise from your left, so the next player sits lower-left. */
  function angle(i, n) { return 90 + i * 360 / n; }

  /* seat options: { a: angle, name, init, red, stat, sub, tag, tagCls, backs, dealer, turn, out, me, team, front, attrs, cls } */
  function seat(o) {
    const backs = o.backs ? `<span class="tbacks" aria-hidden="true">${Array.from({ length: Math.min(o.backs, 3) }, () => `<img src="cards/back.svg" alt="">`).join("")}<b class="${o.backs > 3 ? "" : "few"}">${o.backs}</b></span>` : "";
    const tag = o.tag ? `<span class="ttag ${o.tagCls || ""}">${o.tag}</span>` : "";
    const dl = o.dealer ? `<span class="tdealer" title="Dealer">D</span>` : "";
    const init = o.init != null ? o.init : String(o.name || "?").trim().charAt(0).toUpperCase();
    const cls = ["tseat", o.me ? "me" : "", o.turn ? "turn" : "", o.out ? "out" : "", o.red ? "red" : "", o.cls || ""].join(" ");
    const tagName = o.attrs && /data-/.test(o.attrs) ? "button" : "div";
    const seatEl = o.me ? "" : `<${tagName} class="${cls}" data-a="${o.a}" ${o.attrs || ""} ${tagName === "button" ? 'type="button"' : ""}>
        <span class="tav">${o.team ? `<i class="tteam ${o.teamCls || ""}">${esc(o.team)}</i>` : ""}${esc(init)}</span>${backs}${tag}${dl}
        <span class="tplate"><span class="tn">${esc(o.name)}</span>${o.stat != null ? `<span class="ts">${o.stat}</span>` : ""}${o.sub ? `<span class="tsub">${o.sub}</span>` : ""}</span>
      </${tagName}>`;
    const front = o.front ? `<div class="tfront ${o.me ? "me" : ""} ${o.frontCls || ""}" data-a="${o.a}" data-r="${o.frontR || ""}">${o.front}</div>` : "";
    return seatEl + front;
  }

  function layout(tbl) {
    const box = tbl.getBoundingClientRect();
    const w = box.width, h = box.height;
    if (!w || !h) return;
    const wide = w > h * 1.12;
    tbl.classList.toggle("wide", wide);
    const rail = tbl.querySelector(".trail");
    const r = rail.getBoundingClientRect();
    const cx = r.left - box.left + r.width / 2, cy = r.top - box.top + r.height / 2;
    // the rail is a stadium; an ellipse slightly larger than its half-sizes tracks it closely enough
    const rx = r.width / 2, ry = r.height / 2;
    const pt = (a, k) => { const t = a * Math.PI / 180; const c = Math.cos(t), s = Math.sin(t);
      // stadium-ish: push points toward the straight sides
      const sx = Math.sign(c) * Math.pow(Math.abs(c), wide ? 0.7 : 0.85), sy = Math.sign(s) * Math.pow(Math.abs(s), wide ? 0.85 : 0.7);
      return [cx + rx * k * sx, cy + ry * k * sy]; };
    tbl.querySelectorAll(".tseat[data-a]").forEach(el => {
      const a = +el.dataset.a; let [x, y] = pt(a, 1);
      el.classList.toggle("rside", Math.cos(a * Math.PI / 180) > 0.3); /* right-hand seats keep their card stack on the inner side */
      const sw = el.offsetWidth, sh = el.offsetHeight;
      // keep the medallion on the rail and the name plate outside it, for seats on the top or bottom
      const sn = Math.sin(a * Math.PI / 180);
      y += sn * Math.max(0, sh / 2 - 22) * Math.min(1, Math.abs(sn) * 1.4);
      x = Math.max(sw / 2 + 2, Math.min(w - sw / 2 - 2, x));
      y = Math.max(sh / 2 + 2, Math.min(h - sh / 2 - 2, y));
      el.style.left = (x - sw / 2) + "px"; el.style.top = (y - sh / 2) + "px";
    });
    const seatAt = {};
    tbl.querySelectorAll(".tseat[data-a]").forEach(el => { seatAt[el.dataset.a] = el; });
    tbl.querySelectorAll(".tfront[data-a]").forEach(el => {
      const a = +el.dataset.a, k = +el.dataset.r || (el.classList.contains("me") ? 0.74 : 0.6);
      let [x, y] = pt(a, k);
      const fw = el.offsetWidth, fh = el.offsetHeight;
      // on a tall (phone) table, side seats stack their items under the name plate so they clear the centre
      const cs = Math.cos(a * Math.PI / 180), sn = Math.sin(a * Math.PI / 180), st = seatAt[el.dataset.a];
      el.classList.toggle("side", Math.abs(cs) > 0.45);
      if (!wide && el.classList.contains("stack") && st && sn < -0.55) { /* top seat: its items sit just under its own name plate */
        x = parseFloat(st.style.left) + st.offsetWidth / 2; y = parseFloat(st.style.top) + st.offsetHeight + 4 + fh / 2;
      } else if (!wide && el.classList.contains("stack") && st && Math.abs(cs) > 0.45) {
        const sl = parseFloat(st.style.left), stp = parseFloat(st.style.top);
        x = cs < 0 ? sl + fw / 2 : sl + st.offsetWidth - fw / 2;
        y = stp + st.offsetHeight + 4 + fh / 2;
      }
      x = Math.max(fw / 2 + 4, Math.min(w - fw / 2 - 4, x));
      y = Math.max(fh / 2 + 4, Math.min(h - fh / 2 - 4, y));
      el.style.left = (x - fw / 2) + "px"; el.style.top = (y - fh / 2) + "px";
    });
    /* keep the centre block (Favor, scores, trick status, piles) clear of seats, their card stacks and their melds */
    const tc = tbl.querySelector(".tcenter");
    if (tc) {
      tc.style.top = ""; tc.style.width = ""; tc.style.maxHeight = ""; tc.style.transform = ""; tc.style.alignContent = "";
      const rel = el => { const q = el.getBoundingClientRect(); return { l: q.left - box.left, t: q.top - box.top, r: q.right - box.left, b: q.bottom - box.top, w: q.width }; };
      let topB = 0, botT = h, left = 0, right = w;
      const take = (el, a) => { const q = rel(el); if (!q.w) return; const sn = Math.sin(a), cs = Math.cos(a);
        if (sn < -0.55) topB = Math.max(topB, q.b); else if (sn > 0.55) botT = Math.min(botT, q.t); else if (cs < 0) left = Math.max(left, q.r); else right = Math.min(right, q.l); };
      tbl.querySelectorAll(".tseat[data-a]").forEach(el => { const a = +el.dataset.a * Math.PI / 180; take(el, a); const bk = el.querySelector(".tbacks"); if (bk) take(bk, a); });
      tbl.querySelectorAll(".tfront.stack[data-a]").forEach(el => take(el, +el.dataset.a * Math.PI / 180));
      const avail = right - left - 8;
      if (!wide && avail > 110 && tc.offsetWidth > avail) tc.style.width = avail + "px";
      tc.style.maxHeight = "none"; /* measure the real content, not the capped box (tall content overflowed upward under the top seat) */
      const r0 = tc.getBoundingClientRect(), top0 = r0.top - box.top, ch = r0.height;
      if (top0 < topB + 4 || r0.bottom - box.top > botT - 4) {
        const space = Math.max(80, botT - topB - 8), k = ch > space ? Math.max(0.72, space / ch) : 1;
        tc.style.top = (topB + 4 + ch * k / 2) + "px";
        if (k < 1) tc.style.transform = `translate(-50%, -50%) scale(${k.toFixed(3)})`;
      }
    }
    /* a played card or bet must never sit on the centre's key info: nudge it outward along its seat's angle */
    if (tc) {
      const keys = [...tc.querySelectorAll(".stage-head, .statusbar, .favor, #scores, .pile")].map(e => e.getBoundingClientRect()).filter(r => r.width);
      const hit = r => keys.some(k => !(r.right <= k.left || r.left >= k.right || r.bottom <= k.top || r.top >= k.bottom));
      const seatR = [...tbl.querySelectorAll(".tseat[data-a] .tav, .tseat[data-a] .tplate, .tseat[data-a] .tbacks")].map(e => e.getBoundingClientRect());
      const area = (r, list) => list.reduce((s, k) => s + Math.max(0, Math.min(r.right, k.right) - Math.max(r.left, k.left)) * Math.max(0, Math.min(r.bottom, k.bottom) - Math.max(r.top, k.top)), 0);
      tbl.querySelectorAll(".tfront[data-a]:not(.stack)").forEach(el => {
        const r0 = el.getBoundingClientRect(); if (!hit(r0)) return;
        const a = +el.dataset.a * Math.PI / 180, L0 = parseFloat(el.style.left), T0 = parseFloat(el.style.top);
        let best = null;
        for (let i = 0; i <= 14; i++) { const dx = Math.cos(a) * 4 * i, dy = Math.sin(a) * 4 * i; const r = { left: r0.left + dx, right: r0.right + dx, top: r0.top + dy, bottom: r0.bottom + dy };
          const cost = area(r, keys) * 3 + area(r, seatR); if (!best || cost < best.cost) best = { cost, dx, dy }; if (cost === 0) break; }
        el.style.left = (L0 + best.dx) + "px"; el.style.top = (T0 + best.dy) + "px";
      });
    }
  }

  /* Fan the hand: overlap cards when they don't fit, with a gentle arc. */
  function fitHand(el) {
    const cards = [...el.children].filter(c => c.classList.contains("card"));
    const n = cards.length;
    if (!n) return;
    const avail = el.clientWidth - 20;
    const wide = window.matchMedia("(min-width: 760px)").matches;
    const maxW = Math.min(wide ? 96 : 84, Math.max(52, window.innerHeight * (n > 9 ? 0.09 : 0.115)));
    let cw = Math.min(maxW, Math.max(46, avail / Math.min(n, 6) - 6));
    if (n > 9 && !wide) cw = Math.min(cw, 62);
    cw = Math.min(cw, maxW);
    const natural = n * cw + (n - 1) * 4;
    const step = natural <= avail ? cw + 4 : (avail - cw) / (n - 1);
    const mid = (n - 1) / 2, spread = Math.min(3, 16 / n), drop = 0.22;
    let maxLift = 0;
    cards.forEach((c, i) => {
      c.style.setProperty("--w", cw + "px");
      c.style.marginLeft = i ? (step - cw) + "px" : "0";
      const d = i - mid;
      c.style.setProperty("--rot", (d * spread) + "deg");
      const lift = d * d * spread * drop; maxLift = Math.max(maxLift, lift);
      c.style.setProperty("--lift", lift + "px");
      c.style.zIndex = i + 1;
    });
    el.style.paddingBottom = Math.round(maxLift + 10) + "px";
  }

  function mount() {
    const tbl = document.querySelector(".ttable");
    if (tbl) {
      const go = () => requestAnimationFrame(() => layout(tbl));
      new ResizeObserver(go).observe(tbl);
      new MutationObserver(go).observe(tbl, { childList: true, subtree: true });
      go();
    }
    const hand = document.getElementById("hand");
    if (hand) {
      const go = () => fitHand(hand);
      new MutationObserver(go).observe(hand, { childList: true });
      new ResizeObserver(go).observe(hand);
      go();
    }
  }
  window.TableUI = { seat, angle, layout, fitHand, mount, esc };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})();
