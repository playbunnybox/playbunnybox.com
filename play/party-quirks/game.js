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
  client = dial(RELAYS[code[0]]);
  let inbox = Promise.resolve();
  client.on('message', (t, buf) => { inbox = inbox.then(async () => { try { take(t.slice(room.length + 1), await unseal(buf)); } catch (e) {} }); });
  client.on('connect', () => {
    show('net', false);
    client.subscribe(room + '/#', { qos: 1 }, () => setTimeout(() => {
      // put our own note back in case the relay lost it while we were away
      if (me) send('p/' + me.id, me);
      if (game.round && game.by === me?.id) send('g', game);
      synced = true; render();
    }, 1200));
  });
  client.on('close', () => show('net', true));
  client.on('error', () => show('net', true));
  render();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && client && !client.connected) client.reconnect(); });

function take(topic, d) {
  if (topic === 'g') {
    if (!Number.isInteger(d.round) || d.round < game.round || (d.round === game.round && d.at <= (game.at || 0))) return;
    const fresh = d.round > game.round; game = d; if (fresh) { picked = null; open = false; }
    if (fresh && synced && me) toast(d.guesser === me.id ? "You're the host!" : 'New round! Draw a quirk.');
  } else if (topic.startsWith('p/')) {
    if (topic !== 'p/' + d.id || !Array.isArray(d.quirks)) return;
    const old = people.get(d.id); if (old && old.at >= d.at) return;
    if (me && d.id === me.id) { if (d.at <= me.at) return; me = d; store.set(myKey(), me); }
    people.set(d.id, d);
    if (synced && old && d.id !== me?.id && d.rang && d.rang !== old.rang && d.draw?.round === game.round) {
      toast(d.name + ' is at the door!', 5000);
      if (game.guesser === me?.id) BELLS.play(d.bell);
    }
    settle();
  }
  render();
}
/* two people grabbed the same slip at once: the earlier grab keeps it */
function settle() {
  const m = cur(me); if (!m || me.rang || me.done === game.round) return;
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
  for (const p of people.values()) { (p.used || []).forEach(q => gone.add(q)); if (p.draw) gone.add(p.draw.qid); }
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
  const d = cur(me), host = game.guesser === me.id, r = game.round, done = d && me.done === r, all = here(), guests = all.filter(p => p.id !== game.guesser);
  show('hostCard', r && host);
  show('drawCard', r && !host && !d && me.quirks.length);
  show('quirkCard', r && !host && d && !done);
  show('doneCard', r && !host && done);
  if (d) {
    $('slip').textContent = open ? d.t : 'Hidden from nosy people'; $('slip').classList.toggle('shut', !open); $('peek').textContent = open ? 'Hide it' : 'Show it';
    show('bellPart', !me.rang); show('inPart', !!me.rang); show('swap', !me.rang);
    document.querySelectorAll('#bells button').forEach((b, i) => b.setAttribute('aria-pressed', i === (me.bell || 0)));
  }
  $('writeH').textContent = me.quirks.length ? 'Got another one?' : r && !host ? 'Write one to draw one' : 'Write a quirk for somebody';
  show('mineD', me.quirks.length); $('mineS').textContent = 'Quirks I wrote (' + me.quirks.length + ')';
  $('mine').innerHTML = me.quirks.map(q => `<li><div>${esc(q.t)}</div><button class="small" data-del="${esc(q.id)}">Remove</button></li>`).join('');

  const n = all.reduce((s, p) => s + p.quirks.length, 0);
  $('guestH').textContent = r ? 'Round ' + r : 'At the party'; $('count').textContent = `${all.length} ${all.length === 1 ? 'person' : 'people'} here, ${n} ${n === 1 ? 'quirk' : 'quirks'} written so far`;
  const votes = {}; all.forEach(p => { if (p.vote?.round === r) votes[p.vote.id] = (votes[p.vote.id] || 0) + 1; });
  $('guests').innerHTML = all.map(p => {
    const c = cur(p), out = c && p.done === r, v = votes[p.id] || 0;
    const s = !r ? (p.quirks.length ? p.quirks.length + ' in the box' : 'Still writing') : p.id === game.guesser ? 'Host' : out ? 'Guessed' : c ? (p.rang ? 'In the party' : 'Getting ready') : 'Needs to draw';
    return `<li><div><b>${esc(p.name)}${p.id === me.id ? ' (you)' : ''}</b>${out ? esc(c.t) : ''}</div><span class="tag">${s}</span>${out && p.id !== me.id ? `<button class="small" data-vote="${esc(p.id)}">${me.vote?.round === r && me.vote.id === p.id ? 'My favorite' : 'Best guest'}${v ? ' (' + v + ')' : ''}</button>` : out && v ? `<span class="tag">${v} ${v === 1 ? 'vote' : 'votes'}</span>` : ''}</li>`;
  }).join('');

  const busy = r && guests.some(p => cur(p) && p.done !== r);
  $('roundH').textContent = r ? 'Next round' : "Who's the host?";
  $('roundP').textContent = busy ? 'Some guests are still a mystery. Starting a new round ends this one.' : r ? 'Pick a new host when everybody is ready.' : 'The host does the guessing. Start once everyone has put a quirk in the box.';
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
$('idea').onclick = () => { $('q').value = IDEAS[rnd(IDEAS.length)]; };
$('draw').onclick = () => { if ($('draw').classList.contains('shake')) return; $('draw').classList.add('shake'); setTimeout(() => { $('draw').classList.remove('shake'); if (!cur(me) && game.guesser !== me.id) { drawOne(); scrollTo(0, 0); } }, 1000); };
$('peek').onclick = () => { open = !open; render(); };
$('swap').onclick = () => { me.skip = [...(me.skip || []), me.draw.qid]; drawOne(); };
$('bells').innerHTML = BELLS.names.map((n, i) => `<button data-bell="${i}">${n}</button>`).join('');
$('ring').onclick = $('again').onclick = () => { BELLS.play(me.bell); me.rang = Date.now(); open = false; save(); };
$('got').onclick = () => { me.done = game.round; save(); scrollTo(0, 0); };
$('undo').onclick = () => { me.done = 0; save(); };
$('begin').onclick = () => { game = { round: game.round + 1, guesser: picked, by: me.id, at: Date.now() }; picked = null; open = false; send('g', game); render(); scrollTo(0, 0); };
$('leave').onclick = () => { if ($('leave').dataset.sure) { delete $('leave').dataset.sure; $('leave').textContent = 'Leave this party'; me.gone = true; save(); scrollTo(0, 0); } else { $('leave').dataset.sure = 1; $('leave').textContent = 'Tap again to leave'; } };
$('share').onclick = async () => { const url = link(); if (navigator.share) { try { await navigator.share({ title: "You're invited. Bring a quirk.", url }); } catch (e) {} } else { try { await navigator.clipboard.writeText(url); toast('Link copied!', 1800); } catch (e) { toast(url, 9000); } } };
document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
  if (x.del) { me.quirks = me.quirks.filter(q => q.id !== x.del); save(); }
  if (x.vote) { me.vote = { round: game.round, id: x.vote }; save(); }
  if (x.pick) { picked = x.pick; render(); }
  if (x.bell) { me.bell = +x.bell; BELLS.play(me.bell); save(); } });

const valid = c => /^[A-Z]{6}$/.test(c) && !!RELAYS[c[0]];
const link = () => location.origin + location.pathname + '#' + code;
addEventListener('hashchange', () => location.reload());
const c0 = location.hash.slice(1).toUpperCase();
if (valid(c0)) {
  enterParty(c0); $('codeOut').textContent = code;
  const q = qrcode(0, 'M'); q.addData(link()); q.make(); $('qr').innerHTML = q.createSvgTag({ scalable: true, margin: 2 });
} else render();
}
