/* Party Quirks. No server of our own: phones pass scrambled notes through a free public
   message relay (MQTT). Each person owns exactly one note, so nobody can overwrite anybody.
   The first letter of the party code says which relay that party uses. */
{
const $ = id => document.getElementById(id), show = (id, on) => { $(id).hidden = !on; };
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const params = new URLSearchParams(location.search), slot = params.get('p') || '';   // ?p=2 lets one device hold a second player
const TEST = location.hostname === 'localhost' && params.get('relay');   // testing on our own computer only
const RELAYS = TEST ? { T: TEST } : { H: 'wss://broker.hivemq.com:8884/mqtt', E: 'wss://broker.emqx.io:8084/mqtt', M: 'wss://test.mosquitto.org:8081/mqtt' };
const ABC = 'BCDFGHJKLMNPQRSTVWXZ', KEEP = 3 * 86400;
const rnd = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const rid = () => Array.from({ length: 10 }, () => ABC[rnd(20)]).join('');

let code, room, key, client, me, game = { round: 0 }, people = new Map(), picked = null, open = false, sendQ = Promise.resolve(), toastT, synced = false;
const TURN = 20000;                       // each guest gets 20 seconds
const ROUND = TEST && +params.get('round') * 1000 || 120000;   // the host gets 2 minutes, counted from the first guest
let checks = new Map(), began = new Map(), phase = '';

const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
const myKey = () => 'party-quirks:' + code + ':' + slot;

function toast(t, ms = 3500) { $('toast').textContent = t; show('toast', true); clearTimeout(toastT); toastT = setTimeout(() => show('toast', false), ms); }

/* scrambling */
const enc = new TextEncoder(), dec = new TextDecoder();
async function keys() {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('bunnybox-party-quirks'), iterations: 150000 }, base, 384));
  key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  room = 'bunnybox/pq/' + Array.from(bits.slice(32), b => b.toString(16).padStart(2, '0')).join('');
}
function send(topic, obj) {
  const text = JSON.stringify(obj);
  sendQ = sendQ.then(async () => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text)));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
    client.publish(room + '/' + topic, out, { qos: 1, retain: true, properties: { messageExpiryInterval: KEEP } });
  }).catch(e => console.warn(e));
}
async function unseal(buf) { const b = new Uint8Array(buf); return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12)))); }

const save = () => { me.at = Math.max(Date.now(), (me.at || 0) + 1); people.set(me.id, me); store.set(myKey(), me); send('p/' + me.id, me); render(); };

/* connecting */
const dial = url => mqtt.connect(url, { protocolVersion: TEST ? 4 : 5, clean: true, clientId: 'bbpq' + rid() + rid(), connectTimeout: 7000, reconnectPeriod: 1500, keepalive: 25 });
async function newParty() {
  $('start').disabled = true; $('homeMsg').textContent = 'Blowing up balloons…';
  for (const L of Object.keys(RELAYS)) {
    const ok = await new Promise(r => { const c = dial(RELAYS[L]), done = v => { clearTimeout(t); c.end(true); r(v); }, t = setTimeout(() => done(false), 7000); c.on('connect', () => done(true)); c.on('error', () => {}); });
    if (ok) { location.hash = L + Array.from({ length: 5 }, () => ABC[rnd(20)]).join(''); return; }
  }
  $('start').disabled = false; $('homeMsg').textContent = "Couldn't connect. Check your internet and try again.";
}
async function enterParty(c) {
  code = c; await keys();
  me = store.get(myKey());
  if (me) people.set(me.id, me);
  client = dial(RELAYS[code[0]]);
  let inbox = Promise.resolve();
  client.on('message', (t, buf, pkt) => { inbox = inbox.then(async () => { try { take(t.slice(room.length + 1), await unseal(buf), !pkt.retain); } catch (e) {} }); });
  client.on('connect', () => {
    show('net', false);
    client.subscribe(room + '/#', { qos: 1 }, () => setTimeout(() => {
      // put our own note back in case the relay lost it while we were away
      if (me) send('p/' + me.id, me);
      if (game.round && game.by === me?.id) send('g', game);
      for (const c of checks.values()) if (c.by === me?.id && c.round === game.round) send('c/' + c.id, c);
      synced = true; render();
    }, 1200));
  });
  client.on('close', () => show('net', true));
  client.on('error', () => show('net', true));
  render();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && client && !client.connected) client.reconnect(); });

function take(topic, d, live) {
  if (topic === 'g') {
    if (!Number.isInteger(d.round) || d.round < game.round || (d.round === game.round && d.at <= (game.at || 0))) return;
    const fresh = d.round > game.round; game = d; if (fresh) { picked = null; open = false; }
    if (fresh && synced && me) toast(d.guesser === me.id ? "You're the host!" : lineup().some(p => p.id === me.id) ? "You're a guest! Draw a quirk." : "You're watching this round");
  } else if (topic.startsWith('p/')) {
    if (topic !== 'p/' + d.id || !Array.isArray(d.quirks)) return;
    const old = people.get(d.id); if (old && old.at >= d.at) return;
    if (me && d.id === me.id) { if (d.at <= me.at) return; me = d; store.set(myKey(), me); }
    people.set(d.id, d);
    noteEntry(d, old ? old.rang : d.rang, live);
    settle();
  } else if (topic.startsWith('c/')) {
    if (topic !== 'c/' + d.id || !Number.isInteger(d.round)) return;
    const old = checks.get(d.id); if (old && old.at >= d.at) return;
    const p = people.get(d.id), before = p ? inAt(p) : 0;
    checks.set(d.id, d); if (p) noteEntry(p, before, live);
  }
  render();
}
/* who has come in and who has been guessed. Anybody can check anybody in, so those taps live in
   their own small note (c/<guest>) and never touch the guest's own one. */
const chk = p => { const c = checks.get(p.id); return c && c.round === game.round ? c : null; };
const inAt = p => cur(p) ? chk(p)?.rang || p.rang || 0 : 0;
const isDone = p => { if (!cur(p)) return false; const c = chk(p); return c && typeof c.done === 'boolean' ? c.done : p.done === game.round; };
function mark(id, change) {
  const c = { ...(checks.get(id)?.round === game.round ? checks.get(id) : {}), id, round: game.round, ...change, by: me.id, at: Math.max(Date.now(), (checks.get(id)?.at || 0) + 1) };
  checks.set(id, c); send('c/' + id, c);
}
// start each guest's 20 seconds on this phone's own clock, so phones with a wrong time still agree
function noteEntry(p, before, live) {
  const t = inAt(p); if (!t) return;
  const first = !began.has(p.id + game.round);
  if (first) began.set(p.id + game.round, live && !before ? Date.now() : Math.min(t, Date.now()));
  if (live && first && !before && me) { toast(p.id === me.id ? "You're in! Go, go, go!" : p.name + ' is at the door!', 4000); if (game.guesser === me.id || p.id === me.id) BELLS.play(p.bell); if (p.id === me.id) { open = false; scrollTo(0, 0); } }
}
// A fresh random order every round. Every phone works out the same one from the round's own start stamp.
function shuffleKey(id) {
  let h = 2166136261; for (const ch of id + ':' + game.round + ':' + game.at) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); return (h ^ h >>> 16) >>> 0;
}
// Three guests a round. Whoever starts the round picks them, and the list travels with the round
// so every phone has the same three in the same order, even when more people join.
const SEATS = 3;
const mix = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fewest = (ids, plays) => mix(ids).sort((a, b) => (plays[a] || 0) - (plays[b] || 0));
const lineup = () => game.guests ? game.guests.map(id => people.get(id)).filter(p => p && !p.gone) : here().filter(p => p.id !== game.guesser).sort((a, b) => shuffleKey(a.id) - shuffleKey(b.id) || (a.id < b.id ? -1 : 1));
const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
function clock() {
  const g = lineup(), start = p => began.get(p.id + game.round) || inAt(p);
  const inside = g.filter(inAt).sort((a, b) => start(b) - start(a)), wait = g.filter(p => cur(p) && !inAt(p)), slow = g.filter(p => !cur(p));
  const over = !!game.round && (!!game.reveal || (g.length > 0 && g.every(isDone)));
  const total = inside.length ? Math.max(0, Math.min(...inside.map(start)) + ROUND - Date.now()) : ROUND, final = !over && !total;
  const now = inside[0], left = now && !over && !final && !isDone(now) ? Math.max(0, start(now) + TURN - Date.now()) : 0;
  return { now, left, wait, slow, total, final, over, began: inside.length > 0, next: inside.length || !slow.length ? wait[0] : null };
}
const mmss = ms => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function tick() {
  const on = me && !me.gone && game.round; show('clock', on); if (!on) return;
  const c = clock(), mine = lineup().findIndex(p => p.id === me.id) + 1, names = a => a.map(p => p.id === me.id ? 'you' : p.name).join(', ');
  const host = game.guesser === me.id, ph = game.round + (c.over ? ':over' : c.final ? ':final' : c.left ? ':' + c.now.id : c.next ? ':next:' + c.next.id : c.slow.length ? ':wait' : ':guess');
  const timing = c.began && !c.over && !c.final;
  show('secs', timing); $('secs').textContent = c.left ? Math.ceil(c.left / 1000) : mmss(c.total);
  $('bar').style.width = (!timing ? 0 : c.left ? c.left / TURN : c.total / ROUND) * 100 + '%';
  $('clockT').textContent = c.over ? "Party's over!" : c.final ? 'Final guesses!' : c.left ? (c.now.id === me.id ? "You're on!" : c.now.name + ' is on') : c.next ? (c.next.id === me.id ? "You're up! Ring the bell" : 'Send in ' + c.next.name) : c.slow.length ? 'Waiting on ' + names(c.slow) : host ? 'Who are they?' : 'The host is guessing';
  const sub = c.over ? 'Everybody has been revealed.' : c.final ? (host ? 'One last guess each, then reveal.' : 'The host gets one last guess each.') : c.left ? (c.next ? 'Next up: ' + names([c.next]) : c.slow.length ? 'Still to draw: ' + names(c.slow) : 'Last guest!') : c.next ? 'Anyone can check them in below.' : c.slow.length ? (mine && !c.began ? 'You go in ' + nth(mine) + '. Starts when everyone has drawn.' : c.began ? 'They need to draw a quirk.' : 'Starts when everyone has drawn.') : host ? 'Keep guessing until time runs out.' : 'Stay in character!';
  $('clockS').textContent = sub + (c.left ? ' Round: ' + mmss(c.total) + ' left' : '');
  if (ph === phase) return;
  const was = phase; phase = ph; render();
  if (!was || !synced || was.split(':')[0] !== String(game.round)) return;
  const wasGuest = !/:(over|final|next|wait|guess)/.test(was);
  if (c.over) { BELLS.over(); toast("Party's over!", 4000); }
  else if (c.final) { BELLS.time(); toast('Time! Final guesses', 5000); if (host) scrollTo(0, 0); }
  else if (!c.left && wasGuest && (host || was === game.round + ':' + me.id)) BELLS.time();
  if (!c.left && !c.final && !c.over && c.next?.id === me.id) { BELLS.time(); toast("You're up! Ring the bell", 5000); try { navigator.vibrate?.([200, 100, 200]); } catch (e) {} }
}
setInterval(tick, 200);

/* two people grabbed the same slip at once: the earlier grab keeps it */
function settle() {
  const m = cur(me); if (!m || inAt(me) || isDone(me)) return;
  for (const p of people.values()) {
    const o = p.id !== me.id && cur(p);
    if (o && o.qid === m.qid && (o.ts < m.ts || (o.ts === m.ts && p.id < me.id))) { drawOne(); toast('Somebody grabbed that one first. Here\'s a new one!'); return; }
  }
}

/* the box */
const cur = p => p && p.draw && p.draw.round === game.round && game.round ? p.draw : null;
const here = () => [...people.values()].filter(p => !p.gone).sort((a, b) => a.joined - b.joined);
function pool() {
  const gone = new Set(me.skip || []);
  for (const p of people.values()) { (p.used || []).forEach(q => gone.add(q)); (p.ideas || []).forEach(i => gone.add('house' + i)); if (p.draw) gone.add(p.draw.qid); }
  const get = f => [...people.values()].filter(p => p.id !== me.id && f(p)).flatMap(p => p.quirks).filter(q => !gone.has(q.id));
  let a = get(p => p.id !== game.guesser);
  if (!a.length) a = get(() => true);
  if (!a.length) a = IDEAS.map((t, i) => ({ id: 'house' + i, t })).filter(q => !gone.has(q.id));
  if (!a.length) a = IDEAS.map((t, i) => ({ id: 'house' + i + rid(), t }));
  return a;
}
function drawOne() {
  const a = pool(), q = a[rnd(a.length)];
  if (me.draw && me.draw.round !== game.round) me.used = [...(me.used || []), me.draw.qid];
  me.draw = { qid: q.id, t: q.t, round: game.round, ts: Date.now() }; me.rang = 0; open = true; save();
}

/* screens */
function render() {
  const inRoom = !!code; show('home', !inRoom); show('join', inRoom && (!me || me.gone)); const on = inRoom && me && !me.gone; show('party', on);
  if (!on) return;
  const d = cur(me), host = game.guesser === me.id, r = game.round, done = d && isDone(me), ck = clock(), over = ck.over, all = here(), guests = lineup(), playing = guests.some(p => p.id === me.id);
  show('hostCard', r && host && !ck.final && !over); show('finalCard', ck.final);
  $('finalP').textContent = host ? 'Make one last guess for every guest still standing. Tap Guessed! below for any you get right, then reveal the rest.' : 'The host gets one last guess for every guest still standing. Then reveal the rest.';
  show('drawCard', r && playing && !d && me.quirks.length); show('watchCard', r && !host && !playing && !over);
  show('quirkCard', r && playing && d && !done && !over); show('overCard', over);
  show('doneCard', r && playing && done && !over);
  if (d) {
    $('slip').textContent = open ? d.t : 'Hidden from nosy people'; $('slip').classList.toggle('shut', !open); $('peek').textContent = open ? 'Hide it' : 'Show it';
    const inn = !!inAt(me); show('bellPart', !inn); show('inPart', inn); show('swap', !inn);
    document.querySelectorAll('#bells button').forEach((b, i) => b.setAttribute('aria-pressed', i === (me.bell || 0)));
  }
  $('writeH').textContent = me.quirks.length ? 'Got another one?' : r && playing ? 'Write one to draw one' : 'Write a quirk for somebody';
  show('mineD', me.quirks.length); $('mineS').textContent = 'Quirks I wrote (' + me.quirks.length + ')';
  $('mine').innerHTML = me.quirks.map(q => `<li><div>${esc(q.t)}</div><button class="small" data-del="${esc(q.id)}">Remove</button></li>`).join('');

  const n = all.reduce((s, p) => s + p.quirks.length, 0);
  $('guestH').textContent = r ? 'Round ' + r : 'At the party'; $('count').textContent = `${all.length} ${all.length === 1 ? 'person' : 'people'} here, ${n} ${n === 1 ? 'quirk' : 'quirks'} written so far`;
  const votes = {}; all.forEach(p => { if (p.vote?.round === r) votes[p.vote.id] = (votes[p.vote.id] || 0) + 1; });
  const line = lineup(), shown = r ? [...all.filter(p => p.id === game.guesser), ...line, ...all.filter(p => p.id !== game.guesser && !line.includes(p))] : all;
  if (r && playing) $('turn').textContent = 'You go in ' + nth(line.findIndex(p => p.id === me.id) + 1) + ' of ' + line.length;
  $('guests').innerHTML = shown.map(p => {
    const c = cur(p), got = c && isDone(p), out = c && (got || over), v = votes[p.id] || 0;
    const s = !r ? (p.quirks.length ? p.quirks.length + ' in the box' : 'Still writing') : p.id === game.guesser ? 'Host' : got ? 'Guessed' : out ? 'Got away with it' : c ? (inAt(p) ? 'In the party' : 'Getting ready') : line.includes(p) ? 'Needs to draw' : 'Watching';
    return `<li><div><b>${r && line.includes(p) ? line.indexOf(p) + 1 + '. ' : ''}${esc(p.name)}${p.id === me.id ? ' (you)' : ''}</b>${out ? esc(c.t) : ''}</div><span class="tag">${s}</span>${c && !inAt(p) && !out ? `<button class="small" data-in="${esc(p.id)}">Check in</button>` : c && !out ? `<button class="small" data-got="${esc(p.id)}">Guessed!</button>` : r && !c && line.includes(p) && p.id !== me.id ? `<button class="small" data-sub="${esc(p.id)}">Swap them out</button>` : ''}${out && p.id !== me.id ? `<button class="small" data-vote="${esc(p.id)}">${me.vote?.round === r && me.vote.id === p.id ? 'My favorite' : 'Best guest'}${v ? ' (' + v + ')' : ''}</button>` : out && v ? `<span class="tag">${v} ${v === 1 ? 'vote' : 'votes'}</span>` : ''}</li>`;
  }).join('');

  const busy = r && guests.some(p => cur(p) && !isDone(p)) && !over;
  $('roundH').textContent = r ? 'Next round' : "Who's the host?";
  $('roundP').textContent = busy ? 'Some guests are still a mystery. Starting a new round ends this one.' : r ? 'Pick a new host when everybody is ready.' : 'The host does the guessing. The game picks three guests at random. Start once everyone has put a quirk in the box.';
  $('pick').innerHTML = all.map(p => `<button class="small" data-pick="${esc(p.id)}" aria-pressed="${picked === p.id}" ${picked === p.id ? 'style="background:var(--sun)"' : ''}>${esc(p.name)}</button>`).join('');
  $('begin').disabled = !picked || all.length < 2 || !synced; $('begin').textContent = all.length < 2 ? 'Waiting for more people' : r ? 'Start round ' + (r + 1) : 'Start the round';
}

/* taps */
document.addEventListener('pointerdown', () => BELLS.unlock()); document.addEventListener('click', () => BELLS.unlock());
$('start').onclick = newParty;
$('enter').onclick = () => { const c = $('code').value.toUpperCase().replace(/[^A-Z]/g, ''); if (valid(c)) location.hash = c; else $('homeMsg').textContent = "That code doesn't look right. It should be six letters."; };
$('joinF').onsubmit = e => { e.preventDefault(); const name = $('name').value.trim(); if (!name) return;
  me = me ? { ...me, name, gone: false } : { id: rid(), name, joined: Date.now(), quirks: [], used: [], skip: [], bell: 0 }; save(); scrollTo(0, 0); };
$('qF').onsubmit = e => { e.preventDefault(); const t = $('q').value.trim(); if (!t) return $('q').focus(); me.quirks.push({ id: rid(), t }); $('q').value = ''; $('q').blur(); save(); toast('In the box!', 1600); if (game.round && !cur(me)) scrollTo(0, 0); };
// Every suggestion goes to one person only. Each phone tells the others which ones it has shown, and
// phones prefer different slices of the list so two taps at the same moment don't match either.
function newIdea() {
  const all = [...people.values()], seen = new Set(all.flatMap(p => [...(p.ideas || []), ...(p.used || []), p.draw?.qid].map(x => typeof x === 'string' ? +x.replace('house', '') : x)));
  const texts = new Set(all.flatMap(p => p.quirks.map(q => q.t))), n = here().length, spot = here().findIndex(p => p.id === me.id);
  const free = IDEAS.map((t, i) => i).filter(i => !seen.has(i) && !texts.has(IDEAS[i])), mine = free.filter(i => i % n === spot);
  const best = mine.filter(i => i < HAND), from = best.length && rnd(2) ? best : mine.length ? mine : free;
  if (!from.length) return toast('That was every idea we had. Your turn!');
  const i = from[rnd(from.length)]; $('q').value = IDEAS[i]; me.ideas = [...(me.ideas || []), i]; save();
}
$('idea').onclick = newIdea;
$('draw').onclick = () => { if ($('draw').classList.contains('shake')) return; $('draw').classList.add('shake'); setTimeout(() => { $('draw').classList.remove('shake'); if (!cur(me) && lineup().some(p => p.id === me.id)) { drawOne(); scrollTo(0, 0); } }, 1000); };
$('peek').onclick = () => { open = !open; render(); };
$('swap').onclick = () => { me.skip = [...(me.skip || []), me.draw.qid]; drawOne(); };
$('bells').innerHTML = BELLS.names.map((n, i) => `<button data-bell="${i}">${n}</button>`).join('');
const letIn = p => { if (!p || !cur(p) || inAt(p)) return; const t = Date.now(); began.set(p.id + game.round, t); mark(p.id, { rang: t }); BELLS.play(p.bell); if (p.id === me.id) { me.rang = t; open = false; save(); } else { toast(p.name + ' is in!', 2500); render(); } };
$('ring').onclick = () => letIn(me);
$('again').onclick = () => BELLS.play(me.bell);
$('got').onclick = () => { mark(me.id, { done: true }); me.done = game.round; save(); scrollTo(0, 0); };
$('undo').onclick = () => { mark(me.id, { done: false }); me.done = 0; save(); };
$('begin').onclick = () => {
  const plays = { ...(game.plays || {}) }, guests = mix(fewest(here().map(p => p.id).filter(id => id !== picked), plays).slice(0, SEATS));
  guests.forEach(id => plays[id] = (plays[id] || 0) + 1);
  game = { round: game.round + 1, guesser: picked, guests, plays, by: me.id, at: Date.now() }; picked = null; open = false; send('g', game); render(); scrollTo(0, 0); };
$('leave').onclick = () => { if ($('leave').dataset.sure) { delete $('leave').dataset.sure; $('leave').textContent = 'Leave this party'; me.gone = true; save(); scrollTo(0, 0); } else { $('leave').dataset.sure = 1; $('leave').textContent = 'Tap again to leave'; } };
$('share').onclick = async () => { const url = link(); if (navigator.share) { try { await navigator.share({ title: "You're invited. Bring a quirk.", url }); } catch (e) {} } else { try { await navigator.clipboard.writeText(url); toast('Link copied!', 1800); } catch (e) { toast(url, 9000); } } };
document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
  if (x.del) { me.quirks = me.quirks.filter(q => q.id !== x.del); save(); }
  if (x.vote) { me.vote = { round: game.round, id: x.vote }; save(); }
  if (x.in) letIn(people.get(x.in));
  if (x.sub) subOut(x.sub);
  if (x.got) { mark(x.got, { done: true }); render(); }
  if (x.pick) { picked = x.pick; render(); }
  if (x.bell) { me.bell = +x.bell; BELLS.play(me.bell); save(); } });

$('reveal').onclick = () => { if (clock().final) { game = { ...game, reveal: true, by: me.id, at: Math.max(Date.now(), game.at + 1) }; send('g', game); tick(); scrollTo(0, 0); } };
// somebody wandered off before drawing: give their spot to whoever has played least
function subOut(id) {
  if (!game.guests?.includes(id) || cur(people.get(id))) return;
  const plays = { ...game.plays }, next = fewest(here().map(p => p.id).filter(x => x !== game.guesser && !game.guests.includes(x)), plays)[0];
  plays[id]--; if (next) plays[next] = (plays[next] || 0) + 1;
  game = { ...game, plays, guests: game.guests.map(x => x === id ? next : x).filter(Boolean), by: me.id, at: Math.max(Date.now(), game.at + 1) };
  send('g', game); render();
}
const valid = c => /^[A-Z]{6}$/.test(c) && !!RELAYS[c[0]];
const link = () => location.origin + location.pathname + '#' + code;
addEventListener('hashchange', () => location.reload());
const c0 = location.hash.slice(1).toUpperCase();
if (valid(c0)) {
  enterParty(c0); $('codeOut').textContent = code;
  const q = qrcode(0, 'M'); q.addData(link()); q.make(); $('qr').innerHTML = q.createSvgTag({ scalable: true, margin: 2 });
} else render();
}
