// Bunny Box Games — small site behaviors. No libraries needed.
(function () {
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

  // Mobile menu
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('site-nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  // Games dropdown: hover on desktop, tap the arrow on phones, Escape closes
  document.querySelectorAll('.has-drop').forEach(function (wrap) {
    var btn = wrap.querySelector('.drop-toggle');
    btn.addEventListener('click', function () {
      var open = wrap.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    wrap.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { wrap.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); btn.focus(); }
    });
    document.addEventListener('click', function (e) {
      if (!wrap.contains(e.target)) { wrap.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }
    });
  });

  // Click-to-load YouTube (keeps pages fast; no YouTube cookies until someone presses play)
  document.querySelectorAll('.video[data-yt]').forEach(function (box) {
    var id = box.getAttribute('data-yt');
    var title = box.getAttribute('data-title') || 'Video';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Play video: ' + title);
    btn.style.backgroundImage = 'url(https://i.ytimg.com/vi/' + id + '/hqdefault.jpg)';
    btn.addEventListener('click', function () {
      var f = document.createElement('iframe');
      f.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0';
      f.title = title;
      f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
      f.allowFullscreen = true;
      box.innerHTML = '';
      box.appendChild(f);
    });
    box.appendChild(btn);
  });

  // Hero background video: shows only once assets/video/hero.mp4 exists
  var hero = document.querySelector('.hero');
  var vid = hero && hero.querySelector('video');
  if (vid) {
    var pause = hero.querySelector('.pause');
    var showVideo = function () { hero.classList.remove('no-video'); hero.classList.add('has-video'); };
    vid.addEventListener('loadeddata', showVideo);
    vid.addEventListener('error', function () { vid.remove(); }, true);
    var src = vid.querySelector('source');
    if (src) src.addEventListener('error', function () { vid.remove(); });
    if (reduce && reduce.matches) { vid.removeAttribute('autoplay'); vid.pause(); }
    if (pause) pause.addEventListener('click', function () {
      if (vid.paused) { vid.play(); pause.setAttribute('aria-label', 'Pause background video'); pause.innerHTML = pause.dataset.pauseIcon; }
      else { vid.pause(); pause.setAttribute('aria-label', 'Play background video'); pause.innerHTML = pause.dataset.playIcon; }
    });
  }

  // Forms: post to Web3Forms (emails studio@); falls back to opening an email if that fails
  document.querySelectorAll('form[data-bb-form]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      var action = form.getAttribute('action') || '';
      if (form.querySelector('.hp input') && form.querySelector('.hp input').value) { e.preventDefault(); return; }
      if (action.indexOf('REPLACE_WITH_FORM_ID') === -1) {
        e.preventDefault();
        var send = function (url, body) {
          return fetch(url, { method: 'POST', body: body, headers: { Accept: 'application/json' } })
            .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
            .then(function (j) { if (j && String(j.success) === 'false') throw new Error(); });
        };
        var viaForms = function () { return send(action, new FormData(form)); };
        // Insiders form: goes to the sign-up sheet once data-sheet is filled in, with the form service as backup
        var sheet = form.getAttribute('data-sheet');
        var btn = form.querySelector('[type="submit"]');
        if (btn) btn.disabled = true;
        joinInsiders(form);
        (sheet ? send(sheet, new URLSearchParams(new FormData(form))).catch(viaForms) : viaForms())
          .then(function () { done(form); })
          .catch(function () { mailto(form); });
        return;
      }
      e.preventDefault();
      mailto(form);
    });
  });
  // Contact forms: a ticked Insiders box also adds them to the sign-up sheet, which sends the welcome email.
  // The message email says "Join Insiders: Yes" too, so a sign-up is never lost if this fails.
  var INSIDERS = 'https://script.google.com/macros/s/AKfycbyOsR2_5-5YIdL90LLClVNrR9yB_-s4iB8loAmYwkX7zdFXeEJAjBdijKWszlDZEGtR/exec';
  function joinInsiders(form) {
    var box = form.querySelector('[name="Join Insiders"]');
    if (!box || !box.checked) return;
    var who = form.querySelector('[name="Name"]'); // the waiting list form asks for email only
    var first = who ? who.value.trim().split(/\s+/)[0] : '';
    fetch(INSIDERS, { method: 'POST', keepalive: true, body: new URLSearchParams({ Name: first, Email: form.querySelector('[name="Email"]').value }) })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        var p = form.parentNode.querySelector('.form-done p');
        if (r.success && p) p.insertAdjacentText('beforeend', ' And welcome to The Rabbit Hole!');
      }).catch(function () {});
  }
  function done(form) {
    var d = form.parentNode.querySelector('.form-done');
    form.style.display = 'none';
    if (d) { d.style.display = 'block'; d.focus(); }
  }
  function mailto(form) {
    var to = form.getAttribute('data-email');
    var lines = [];
    new FormData(form).forEach(function (v, k) { if (k.charAt(0) !== '_' && ['access_key','from_name','subject','botcheck'].indexOf(k) < 0 && v) lines.push(k + ': ' + v); });
    var subject = form.getAttribute('data-subject') || 'Hello from playbunnybox.com';
    window.location.href = 'mailto:' + to + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(lines.join('\n'));
    done(form);
  }

  // Assembly line: point at, tap or tab to a stop and the game rolls there. Runs by itself until someone does.
  document.querySelectorAll('[data-bunny-line]').forEach(function (line) {
    var stops = [].slice.call(line.querySelectorAll('.ln-stop'));
    var item = line.querySelector('.ln-item'), art = item.children, call = line.querySelector('.ln-call');
    var still = reduce && reduce.matches, now = 0, seen = false, timer;
    function place() {
      var b = stops[now].querySelector('.ln-belt').getBoundingClientRect(), l = line.getBoundingClientRect();
      var x = b.left - l.left - line.clientLeft + b.width / 2;
      item.style.transform = 'translate(' + x + 'px,' + (b.top - l.top - line.clientTop + 36) + 'px)';
      call.classList.toggle('no-tip', b.bottom < stops[stops.length - 1].querySelector('.ln-belt').getBoundingClientRect().top); // top row on phones
      call.style.setProperty('--at', (x - call.offsetLeft - call.clientLeft) + 'px');
    }
    function go(i) {
      now = i;
      stops.forEach(function (s, k) {
        s.classList.toggle('on', k === i);
        art[k].classList.toggle('on', k === i);
        var v = s.querySelector('video');
        if (k === i && seen && !still) { var p = v.play(); if (p) p.catch(function () {}); } else v.pause();
      });
      call.firstChild.textContent = stops[i].querySelector('.ln-name').textContent;
      call.lastChild.textContent = stops[i].querySelector('small').textContent;
      place();
    }
    function stop() { clearInterval(timer); timer = null; }
    function run() { stop(); if (!still && seen) timer = setInterval(function () { go((now + 1) % stops.length); }, 3200); }
    stops.forEach(function (s, i) {
      ['mouseenter', 'focus', 'click'].forEach(function (ev) {
        s.addEventListener(ev, function () { stop(); if (now !== i) go(i); });
      });
    });
    line.addEventListener('mouseleave', run);
    line.classList.add('live');
    go(0);
    window.addEventListener('resize', place);
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) {
      seen = e[0].isIntersecting;
      go(now);
      if (seen) run(); else stop();
    }, { threshold: .25 }).observe(line);
  });

  // Spin-the-box viewer: drag or use arrow keys
  document.querySelectorAll('.box3d').forEach(function (box) {
    var ry = -28, dragging = false, lastX = 0, auto = !(reduce && reduce.matches), raf;
    function set() { box.style.setProperty('--ry', ry + 'deg'); }
    function tick() { if (auto && !dragging) { ry -= 0.25; set(); } raf = requestAnimationFrame(tick); }
    if (auto) raf = requestAnimationFrame(tick);
    if (reduce) reduce.addEventListener && reduce.addEventListener('change', function (m) { auto = !m.matches; });
    box.addEventListener('pointerdown', function (e) { dragging = true; auto = false; lastX = e.clientX; box.classList.add('dragging'); box.setPointerCapture(e.pointerId); });
    box.addEventListener('pointermove', function (e) { if (!dragging) return; ry += (e.clientX - lastX) * 0.6; lastX = e.clientX; set(); });
    ['pointerup', 'pointercancel'].forEach(function (t) { box.addEventListener(t, function () { dragging = false; box.classList.remove('dragging'); }); });
    box.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { auto = false; ry -= 20; set(); e.preventDefault(); }
      if (e.key === 'ArrowRight') { auto = false; ry += 20; set(); e.preventDefault(); }
    });
  });

  // Boulder Bender spinner
  document.querySelectorAll('[data-spinner]').forEach(function (wrap) {
    var arrow = wrap.querySelector('.spin-arrow');
    var out = wrap.querySelector('.spin-out');
    var btn = wrap.querySelector('button');
    var colors = ['Burnt orange', 'Teal', 'Purple', 'Lime'];
    var limbs = ['Left hand', 'Right hand', 'Left foot', 'Right foot'];
    var angle = 180;
    btn.addEventListener('click', function () {
      var c = Math.floor(Math.random() * 4);
      var l = limbs[Math.floor(Math.random() * 4)];
      var target = c * 90 + 15 + Math.random() * 60; // degrees clockwise from top
      var base = angle - (angle % 360);
      angle = base + 360 * 3 + target + 180; // arrow is drawn pointing down
      arrow.style.setProperty('--a', angle + 'deg');
      out.textContent = '…';
      setTimeout(function () { out.textContent = l + ' → ' + colors[c]; }, reduce && reduce.matches ? 0 : 1600);
    });
  });
})();

/* Header logo: the bunny ducks into the box and pops back out every so often */
(function () {
  var el = document.querySelector('.brand-pop');
  if (!el || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  var LAST = 13, busy = false;
  function show(f) { el.style.setProperty('--f', f); }
  function pop() {
    if (busy || document.hidden) return; busy = true;
    var seq = [], i;
    for (i = LAST; i >= 0; i -= 2) seq.push([i, 35]);      // duck in, fast
    seq.push([0, 260]);                                     // beat
    for (i = 1; i <= LAST; i++) seq.push([i, 70]);          // pop out
    (function step(n) {
      if (n >= seq.length) { busy = false; return; }
      show(seq[n][0]); setTimeout(function () { step(n + 1); }, seq[n][1]);
    })(0);
  }
  setTimeout(pop, 2500);
  setInterval(pop, 11000);
  el.parentNode.addEventListener('mouseenter', pop);
})();

/* Deal-a-hand: tap the deck to deal real cards from the game */
(function () {
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelectorAll('[data-dealer]').forEach(function (root) {
    var decks = JSON.parse(root.querySelector('.deal-data').textContent);
    var tabs = root.querySelectorAll('.deal-tab'), deckBtn = root.querySelector('.deal-deck'), pile = root.querySelector('.deal-pile');
    var count = root.querySelector('.deal-count'), hand = root.querySelector('.deal-hand'), shuffleBtn = root.querySelector('.deal-shuffle');
    var zoom = root.querySelector('.deal-zoom'), zimg = zoom.querySelector('img');
    var cur = 0, order = [], dealt = [];
    function ch() { return parseFloat(getComputedStyle(root).getPropertyValue('--ch')) || 180; }
    function deckH(d) { var r = d.cards[0].r; return r > 1.15 ? ch() * 0.72 : ch(); }
    function shuffled(n) { var a = []; for (var i = 0; i < n; i++) a.push(i); for (i = n - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    function label() {
      var d = decks[cur], left = order.length;
      count.textContent = left ? left + (left === 1 ? ' card' : ' cards') + ' left in ' + d.name : 'That’s the sample! Shuffle to deal again.';
      deckBtn.classList.toggle('empty', !left);
      deckBtn.setAttribute('aria-label', left ? 'Deal a card from ' + d.name : 'Deck is empty');
    }
    function layout() {
      var n = dealt.length; if (!n) return;
      var W = hand.clientWidth, widths = dealt.map(function (c) { return c.w; });
      var maxw = Math.max.apply(null, widths);
      var step = n > 1 ? Math.min(maxw * 0.7, (W - maxw) / (n - 1)) : 0;
      var total = step * (n - 1) + maxw, x0 = Math.max(0, (W - total) / 2);
      dealt.forEach(function (c, k) {
        var mid = (n - 1) / 2, rot = n > 1 ? (k - mid) * Math.min(4, 24 / n) : 0, y = Math.pow(k - mid, 2) * (n > 1 ? 18 / (n * n) * 4 : 0);
        c.x = x0 + k * step + (maxw - c.w) / 2; c.y = y; c.rot = rot;
        c.el.style.zIndex = k + 1;
        c.el.style.transform = 'translate(' + c.x + 'px,' + c.y + 'px) rotate(' + rot + 'deg)';
      });
    }
    function setDeck(i) {
      cur = i; var d = decks[i];
      tabs.forEach(function (t, k) { t.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
      hand.innerHTML = ''; dealt = []; order = shuffled(d.cards.length);
      var h = deckH(d), w = h * (d.back ? d.cards[0].r : Math.min(d.cards[0].r, 1));
      deckBtn.style.setProperty('--dw', w + 'px'); deckBtn.style.height = h + 'px';
      if (d.back) { pile.classList.remove('plain'); pile.style.backgroundImage = 'url(' + d.back + ')'; }
      else { pile.classList.add('plain'); pile.style.backgroundImage = ''; }
      label();
    }
    function deal() {
      if (!order.length) return;
      var d = decks[cur], card = d.cards[order.shift()], h = deckH(d), w = h * card.r;
      var el = document.createElement('button'); el.type = 'button';
      el.className = 'dcard' + (d.shape === 'round' ? ' round' : '') + (d.shape === 'bits' ? ' bits' : '');
      el.style.width = w + 'px'; el.style.height = h + 'px';
      el.setAttribute('aria-label', 'See this ' + d.name + ' card up close');
      el.innerHTML = '<span class="in"><img class="f" alt="" src="' + card.src + '">' + (d.back ? '<img class="b" alt="" src="' + d.back + '">' : '') + '</span>';
      el.addEventListener('click', function () { zimg.src = card.src; if (zoom.showModal) zoom.showModal(); });
      hand.appendChild(el);
      var c = { el: el, w: w }; dealt.push(c); layout();
      if (!reduce && el.animate) {
        var hr = hand.getBoundingClientRect(), dr = deckBtn.getBoundingClientRect();
        var sx = dr.left - hr.left, sy = dr.top - hr.top - 18;
        el.style.transition = 'none';
        el.animate([{ transform: 'translate(' + sx + 'px,' + sy + 'px) rotate(-8deg)' }, { transform: el.style.transform }], { duration: 520, easing: 'cubic-bezier(.2,.8,.3,1.1)' });
        if (d.back) el.querySelector('.in').animate([{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(180deg)', offset: .25 }, { transform: 'rotateY(0)' }], { duration: 620, easing: 'ease-out' });
        setTimeout(function () { el.style.transition = ''; }, 540);
      }
      label();
    }
    tabs.forEach(function (t, k) { t.addEventListener('click', function () { setDeck(k); }); });
    deckBtn.addEventListener('click', deal);
    shuffleBtn.addEventListener('click', function () { setDeck(cur); });
    zoom.querySelector('.deal-close').addEventListener('click', function () { zoom.close(); });
    zoom.addEventListener('click', function (e) { if (e.target === zoom) zoom.close(); });
    window.addEventListener('resize', layout);
    setDeck(0);
  });
})();

// Bunny loops: hold still for people who prefer reduced motion
(function(){
  if(!window.matchMedia || !matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('.bun-scene.anim video, .pm-vid').forEach(function(v){ v.removeAttribute('autoplay'); v.pause(); });
})();
