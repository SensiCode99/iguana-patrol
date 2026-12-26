/* Headless tests for Iguana Patrol.
   Loads the game's <script> in a Node vm with DOM/canvas/audio stubs,
   then drives it through the window.IP test hooks.
   Run: node test-headless.js   (exit 0 = all pass) */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const m = html.match(/<script>([\s\S]*)<\/script>/);
if (!m) { console.error('FAIL: no <script> block found'); process.exit(1); }
const SRC = m[1];

/* ---------------- stubs ---------------- */
function makeCtx(canvas) {
  const t = {
    canvas,
    measureText: () => ({ width: 10 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  return new Proxy(t, {
    get(o, k) { if (k in o) return o[k]; return function () {}; },
    set(o, k, v) { o[k] = v; return true; },
  });
}
function makeEl(id) {
  const el = {
    id, style: {}, textContent: '', innerHTML: '', width: 960, height: 600,
    _cls: new Set(),
    _listeners: {},
    classList: {
      add: c => el._cls.add(c),
      remove: c => el._cls.delete(c),
      toggle: (c, f) => { if (f === undefined) f = !el._cls.has(c); f ? el._cls.add(c) : el._cls.delete(c); },
      contains: c => el._cls.has(c),
    },
    addEventListener: (ev, fn) => { (el._listeners[ev] = el._listeners[ev] || []).push(fn); },
    getContext: () => el._ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 600 }),
    setPointerCapture: () => {},
  };
  el._ctx = makeCtx(el);
  return el;
}
function makeGame(src) {
  const els = {};
  const docListeners = {};
  const sandbox = {
    console, Math, JSON, Float32Array, Uint8Array,
    innerWidth: 960, innerHeight: 600,
    localStorage: { _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = String(v); }, removeItem(k) { delete this._d[k]; } },
    requestAnimationFrame: () => 0,   /* tests drive IP.step() manually */
    addEventListener: () => {},
    document: {
      hidden: false,
      getElementById: id => (els[id] = els[id] || makeEl(id)),
      addEventListener: (ev, fn) => { (docListeners[ev] = docListeners[ev] || []).push(fn); },
      createElement: () => makeEl('anon'),
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'game-script.js' });
  return sandbox.IP;
}

/* ---------------- tiny assert kit ---------------- */
let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ FAIL: ' + name); }
}
function stepN(IP, n, dt) { for (let i = 0; i < n; i++) IP.step(dt || 0.05); }
function stepUntil(IP, fn, cap) {
  let n = 0;
  while (!fn(IP.state()) && n < (cap || 200)) { IP.step(0.05); n++; }
  return IP.state();
}
function basking(IP) { return IP.state().iguanas.filter(g => g.state === 'bask'); }
function findSpot(IP, spot) { return IP.state().iguanas.filter(g => g.spot === spot)[0]; }
function netResolved(IP) { return IP.state().net === null; }
function catchOne(IP) {
  /* net whatever is basking; returns true if the crate count went up */
  const before = IP.state().crated;
  const targets = basking(IP);
  if (!targets.length) { stepN(IP, 10); return false; }
  const g = targets[0];
  IP.throwAt(g.x, g.y);
  stepUntil(IP, () => netResolved(IP), 120);
  stepN(IP, 2);
  return IP.state().crated > before;
}

/* ---------------- 1. clean boot ---------------- */
console.log('boot:');
let IP = makeGame(SRC);
ok(!!IP, 'IP test hooks exposed');
ok(IP.state().mode === 'menu', 'boots to menu');
IP.start();
let s = IP.state();
ok(s.mode === 'playing', 'start() enters playing');
ok(s.quota === 12, 'quota is 12 (got ' + s.quota + ')');
ok(Math.abs(s.timeLeft - 150) < 0.01, 'round clock starts at 150s');
ok(basking(IP).length >= 3, 'iguanas are basking at start (' + basking(IP).length + ')');
ok(s.crated === 0 && s.score === 0, 'nothing crated or scored yet');
ok(s.paused === false, 'not paused at start');

/* ---------------- 2. a catch scores and crates ---------------- */
console.log('catch:');
IP = makeGame(SRC); IP.start();
let roof = findSpot(IP, 'roof');
if (!roof) { IP.debugSpawnAt('roof'); roof = findSpot(IP, 'roof'); }
ok(!!roof && roof.state === 'bask', 'iguana basking on the roof');
IP.throwAt(roof.x, roof.y);
s = stepUntil(IP, st => st.crated >= 1, 160);
ok(s.crated === 1, 'net caught the roof iguana (crated=' + s.crated + ')');
ok(s.score >= 100, 'catch scored at least 100 (got ' + s.score + ')');
ok(s.combo === 1, 'combo started (×' + s.combo + ')');
ok(!IP.state().iguanas.some(g => g.spot === 'roof' && g.state === 'bask' && g.x === roof.x),
   'caught iguana left its basking spot');

/* ---------------- 3. combo on a quick second catch ---------------- */
console.log('combo:');
IP = makeGame(SRC); IP.start();
IP.debugSetEric(40);                       /* park Eric away from the pool deck —
                                              a bystander dive would reset the combo */
let chained = false, comboPaid = 0;
for (let k = 0; k < 10 && !chained; k++) {
  const prevScore = IP.state().score;
  if (!catchOne(IP)) { stepN(IP, 6); continue; }
  const st = IP.state();
  if (st.combo >= 2) { chained = true; comboPaid = st.score - prevScore; }
}
ok(chained, 'two catches inside the combo window chained to ×2');
ok(comboPaid >= 115, 'combo catch paid the +15 bonus (paid ' + comboPaid + ')');

/* ---------------- 4. charged throw flies and resolves ---------------- */
console.log('charged throw:');
IP = makeGame(SRC); IP.start();
IP.setAim(60);
IP.charge(true);
stepN(IP, 10);
ok(IP.state().charging === true && IP.state().aimPower > 0.3, 'holding charges the power meter');
IP.charge(false);
ok(IP.state().net !== null, 'release throws the net');
s = stepUntil(IP, st => st.net === null, 240);
ok(s.net === null, 'the thrown net resolved (landed or left the yard)');

/* ---------------- 5. a miss spooks a nearby iguana ---------------- */
console.log('miss spook:');
IP = makeGame(SRC); IP.start();
IP.debugSpawnAt('roof');
roof = findSpot(IP, 'roof');
IP.throwAt(roof.x + 100, roof.y);           /* close, but outside catch radius */
stepUntil(IP, st => st.net === null, 160);
stepN(IP, 4);
s = IP.state();
const after = s.iguanas.filter(g => g.spot === 'roof')[0];
ok(IP.state().crated === 0, 'the miss caught nothing');
ok(!after || after.state !== 'bask', 'nearby iguana spooked off its bask (state=' + (after && after.state) + ')');

/* ---------------- 6. dive escape: combo reset + time cost ---------------- */
console.log('dive escape:');
IP = makeGame(SRC); IP.start();
IP.debugSetEric(40);                       /* keep Eric clear of the deck iguana */
let setupTries = 0;
while (IP.state().combo < 1 && setupTries++ < 8) { if (!catchOne(IP)) stepN(IP, 6); }
ok(IP.state().combo >= 1, 'combo is live before the escape');
if (!findSpot(IP, 'deck')) IP.debugSpawnAt('deck');
const deckIdx = IP.state().iguanas.findIndex(g => g.spot === 'deck' && g.state === 'bask');
ok(deckIdx >= 0, 'an iguana is basking on the pool deck');
const esc0 = IP.state().escaped;
const t0 = IP.state().timeLeft;
IP.debugForceSpook(deckIdx, 'dive');
let stepped = 0;
while (IP.state().escaped <= esc0 && stepped < 200) { IP.step(0.05); stepped++; }
s = IP.state();
ok(s.escaped === esc0 + 1, 'the spooked deck iguana dove into the pool and escaped');
ok(s.combo === 0, 'escape reset the combo');
const extraDrop = (t0 - stepped * 0.05) - s.timeLeft;
ok(extraDrop > 2.4 && extraDrop < 3.7,
   'escape cost 3s off the clock (extra drop ' + extraDrop.toFixed(2) + 's beyond elapsed time)');

/* ---------------- 7. dart to a new spot ---------------- */
console.log('dart:');
IP = makeGame(SRC); IP.start();
if (!findSpot(IP, 'roof')) IP.debugSpawnAt('roof');
const roofG = findSpot(IP, 'roof');
const roofIdx = IP.state().iguanas.findIndex(g => g.id === roofG.id);
IP.debugForceSpook(roofIdx, 'dart');
s = stepUntil(IP, st => {
  const g = st.iguanas.filter(x => x.id === roofG.id)[0];
  return !g || g.state === 'bask';
}, 300);
const dg = IP.state().iguanas.filter(x => x.id === roofG.id)[0];
ok(!!dg && dg.state === 'bask' && dg.spot !== 'roof',
   'darted iguana settled at a new spot (' + (dg && dg.spot) + ')');

/* ---------------- 8. crowding spooks a ground iguana ---------------- */
console.log('crowding:');
IP = makeGame(SRC); IP.start();
IP.debugSpawnAt('planter');
const pl = findSpot(IP, 'planter');
IP.debugSetEric(pl.x + 20);                /* stand right next to it */
s = stepUntil(IP, st => {
  const g = st.iguanas.filter(x => x.spot === 'planter')[0];
  return !g || g.state !== 'bask';
}, 80);
const cg = IP.state().iguanas.filter(x => x.spot === 'planter')[0];
ok(!cg || cg.state !== 'bask', 'crowded iguana bolted (state=' + (cg && cg.state) + ')');

/* ---------------- 9. pause freezes state ---------------- */
console.log('pause:');
IP = makeGame(SRC); IP.start();
IP.debugSpawnAt('roof');
roof = findSpot(IP, 'roof');
IP.throwAt(roof.x, roof.y);
stepN(IP, 4);                              /* net mid-flight */
IP.setPaused(true);
const fz = IP.state();
ok(fz.paused === true, 'paused flag set');
ok(fz.net !== null, 'net is mid-flight at freeze time');
stepN(IP, 30);
const fz2 = IP.state();
ok(Math.abs(fz2.timeLeft - fz.timeLeft) < 1e-9, 'round clock frozen while paused');
ok(Math.abs(fz2.net.x - fz.net.x) < 1e-9 && Math.abs(fz2.net.y - fz.net.y) < 1e-9, 'net frozen mid-flight');
ok(fz2.iguanas.length === fz.iguanas.length && fz2.score === fz.score, 'iguanas and score frozen while paused');
IP.setPaused(false);
stepN(IP, 5);
ok(IP.state().timeLeft < fz.timeLeft, 'clock runs again after resume');
IP.togglePause();
ok(IP.state().paused === true, 'togglePause pauses');
IP.togglePause();
ok(IP.state().paused === false, 'togglePause resumes');

/* ---------------- 10. quota win ---------------- */
console.log('win:');
IP = makeGame(SRC); IP.start();
let guard = 0;
while (IP.state().mode === 'playing' && guard < 300) {
  guard++;
  if (!catchOne(IP)) stepN(IP, 6);
}
s = IP.state();
ok(s.mode === 'won', 'crating the quota wins the round (mode=' + s.mode + ', rounds=' + guard + ')');
ok(s.crated >= 12, 'all 12 iguanas crated (' + s.crated + ')');
ok(s.score >= 12 * 100 + 250, 'win score includes catches + clear bonus (' + s.score + ')');

/* ---------------- 11. timer runs out ---------------- */
console.log('game over:');
IP = makeGame(SRC); IP.start();
IP.debugSetTime(0.1);
stepN(IP, 5);
ok(IP.state().mode === 'gameover', 'clock hitting zero ends the round');

/* ---------------- 12. negative control A: idle hands catch nothing ---------------- */
console.log('negative control (idle):');
IP = makeGame(SRC); IP.start();
stepN(IP, 60);                             /* 3 seconds of doing nothing */
s = IP.state();
ok(s.crated === 0 && s.score === 0, 'no catches or points without a throw');

/* ---------------- 13. negative control B: mutated catch switch ---------------- */
console.log('negative control (mutated CATCH_ENABLED=false):');
const MUT = SRC.replace('var CATCH_ENABLED = true;', 'var CATCH_ENABLED = false;');
ok(MUT !== SRC, 'mutation applied to source copy');
IP = makeGame(MUT); IP.start();
IP.debugSpawnAt('roof');
roof = findSpot(IP, 'roof');
IP.throwAt(roof.x, roof.y);
stepUntil(IP, st => st.net === null, 160);
stepN(IP, 3);
ok(IP.state().crated === 0, 'mutated build: a dead-on net catches nothing');
ok(IP.state().score === 0, 'mutated build: no points scored');

/* ---------------- 14. tap-to-net range cap ---------------- */
console.log('tap range cap:');
IP = makeGame(SRC); IP.start();
IP.debugSpawnAt('roof');
roof = findSpot(IP, 'roof');
const ericHome = IP.state().eric;            /* Eric starts at x=470, throw height GROUND_Y-74=438 */
const farD = Math.hypot(roof.x - ericHome.x, roof.y - 438);
ok(farD > 260, 'roof iguana starts beyond the 260px tap range (dist ' + farD.toFixed(0) + ')');
const clamped = IP.tapTarget(roof.x, roof.y);
const clampD = Math.hypot(clamped.x - ericHome.x, clamped.y - 438);
ok(Math.abs(clampD - 260) < 0.01, 'far tap target is clamped to exactly 260px from Eric (got ' + clampD.toFixed(2) + ')');
ok(clamped.x !== roof.x || clamped.y !== roof.y, 'far tap target no longer sits on the iguana');
IP.tapThrow(roof.x, roof.y);
s = IP.state();
ok(s.net !== null, 'far tap still throws a net');
ok(Math.abs(s.net.tx - clamped.x) < 0.01 && Math.abs(s.net.ty - clamped.y) < 0.01,
   'far tap net flies to the clamped point, not the iguana');
stepUntil(IP, st => st.net === null, 160);
stepN(IP, 2);
ok(IP.state().crated === 0, 'far tap does not crate the out-of-range iguana');

IP = makeGame(SRC); IP.start();
IP.debugSpawnAt('planter');
const pl2 = findSpot(IP, 'planter');
IP.debugSetEric(pl2.x);                      /* stand under the planter iguana: well inside range */
const near = IP.tapTarget(pl2.x, pl2.y);
ok(near.x === pl2.x && near.y === pl2.y, 'near tap target passes through unchanged');
IP.tapThrow(pl2.x, pl2.y);
s = stepUntil(IP, st => st.crated >= 1, 160);
ok(s.crated >= 1, 'near tap still nets the iguana (crated=' + s.crated + ')');

/* ---------------- summary ---------------- */
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
