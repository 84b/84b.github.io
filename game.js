// A small raycasting shooter whose whole state lives in one block of memory.
// The panel beside it reads and writes the same bytes the game does.
{
  const $ = id => document.getElementById(id);
  const rnd = n => Math.random() * n;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- memory ---------- */
  const COUNT = 40;
  const mem = new DataView(new ArrayBuffer(COUNT * 4));
  const int = i => mem.getInt32(i * 4, true), setInt = (i, v) => mem.setInt32(i * 4, v, true);
  const flt = i => mem.getFloat32(i * 4, true), setFlt = (i, v) => mem.setFloat32(i * 4, v, true);
  const raw = i => mem.getUint32(i * 4, true), setRaw = (i, v) => mem.setUint32(i * 4, v, true);

  // Spoilers: this is where everything is.
  const NAME = 1, X = 4, Y = 5, ANGLE = 6, HEALTH = 10, MAX_HEALTH = 11, AMMO = 13, MAG = 14,
        SPEED = 16, KILLS = 18, DEATHS = 19, DAMAGE = 21, BOTS = 24, TICKS = 37;
  const botX = b => BOTS + b * 3, botY = b => BOTS + b * 3 + 1, botHp = b => BOTS + b * 3 + 2;

  [[0, 0x0054D2A8], [2, 0x0BF31C40], [3, 1], [8, 0x0BF31D04], [9, 7], [12, 3], [17, 0x00510A20],
   [22, 0x0BF320B8], [36, 4], [38, 0x0054E0C4], [39, 0x0BF32290]].forEach(([i, v]) => setRaw(i, v));
  [..."84b"].forEach((c, k) => mem.setUint8(NAME * 4 + k, c.charCodeAt(0)));

  const frozen = new Map();
  const applyFrozen = () => frozen.forEach((v, i) => setRaw(i, v));

  /* ---------- level ---------- */
  const MAP = [
    "################",
    "#......#.......#",
    "#......#..==...#",
    "#..%...........#",
    "#..%...#.......#",
    "#......#####.###",
    "####.###.......#",
    "#..............#",
    "#......=.......#",
    "#..==........%.#",
    "#..==....%...%.#",
    "#........%.....#",
    "###.####.%%%...#",
    "#..............#",
    "#......=.......#",
    "################"].map(r => [...r].map(c => ".#%=".indexOf(c)));
  const SIZE = 16;
  const wall = (x, y) => !(x >= 0 && y >= 0 && x < SIZE && y < SIZE) || MAP[y | 0][x | 0] > 0;
  const blocked = (x, y, r = .22) => wall(x - r, y - r) || wall(x + r, y - r) || wall(x - r, y + r) || wall(x + r, y + r);
  const sees = (x0, y0, x1, y1) => {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / .1);
    for (let k = 1; k < n; k++) if (wall(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n)) return false;
    return true;
  };

  /* ---------- art, drawn in code ---------- */
  let lastArt;
  const pixels = (w, h, draw) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"); draw(g); lastArt = c;
    return new Uint32Array(g.getImageData(0, 0, w, h).data.buffer);
  };
  const grain = (g, amount, n = 900) => {
    for (let k = 0; k < n; k++) {
      g.fillStyle = `rgba(${Math.random() < .5 ? "0,0,0" : "255,240,210"},${rnd(amount)})`;
      g.fillRect(rnd(64) | 0, rnd(64) | 0, 1 + rnd(2) | 0, 1);
    }
  };
  const share = (name, tex) => { document.documentElement.style.setProperty("--" + name, `url(${lastArt.toDataURL()})`); return tex; };
  const TEX = [
    pixels(64, 64, g => { // floor
      g.fillStyle = "#a08c69"; g.fillRect(0, 0, 64, 64); grain(g, .16, 1500);
      g.fillStyle = "rgba(60,45,25,.35)"; g.fillRect(0, 0, 64, 1); g.fillRect(0, 0, 1, 64);
    }),
    share("brick", pixels(64, 64, g => { // brick
      g.fillStyle = "#cdb593"; g.fillRect(0, 0, 64, 64);
      for (let r = 0; r < 8; r++) for (let c = -1; c < 4; c++) {
        const x = c * 16 + (r % 2 ? 8 : 0), t = rnd(24) | 0;
        g.fillStyle = `rgb(${160 + t},${82 + t},${58 + t})`; g.fillRect(x + 1, r * 8 + 1, 14, 6);
        g.fillStyle = "rgba(255,220,180,.25)"; g.fillRect(x + 1, r * 8 + 1, 14, 1);
        g.fillStyle = "rgba(40,10,0,.25)"; g.fillRect(x + 1, r * 8 + 6, 14, 1);
      }
      grain(g, .14);
    })),
    share("concrete", pixels(64, 64, g => { // concrete
      g.fillStyle = "#b9b4a6"; g.fillRect(0, 0, 64, 64); grain(g, .14, 1400);
      g.fillStyle = "rgba(50,45,40,.5)"; g.fillRect(0, 31, 64, 2); g.fillRect(31, 0, 2, 64);
      g.fillStyle = "#e0b437"; g.fillRect(0, 48, 64, 8);
      g.fillStyle = "#33302b"; for (let x = -8; x < 64; x += 16) { g.beginPath(); g.moveTo(x, 56); g.lineTo(x + 8, 48); g.lineTo(x + 16, 48); g.lineTo(x + 8, 56); g.fill(); }
    })),
    share("crate", pixels(64, 64, g => { // crate
      g.fillStyle = "#a87b42"; g.fillRect(0, 0, 64, 64);
      g.fillStyle = "rgba(60,35,10,.55)"; for (let y = 0; y < 64; y += 11) g.fillRect(0, y, 64, 1);
      g.strokeStyle = "#8a6030"; g.lineWidth = 9; g.beginPath(); g.moveTo(6, 6); g.lineTo(58, 58); g.stroke();
      g.strokeStyle = "#c4955a"; g.lineWidth = 8; g.strokeRect(4, 4, 56, 56);
      g.strokeStyle = "rgba(50,28,8,.6)"; g.lineWidth = 1; g.strokeRect(8.5, 8.5, 47, 47); g.strokeRect(.5, .5, 63, 63);
      grain(g, .15);
    }))];
  const SW = 48, SH = 64;
  const soldier = (step, firing) => pixels(SW, SH, g => {
    const box = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(x + w * .66, y, w * .34, h); };
    box("#4a4a36", 15, 40 - step, 8, 20 + step); box("#4a4a36", 25, 40 + step, 8, 20 - step);
    box("#1d1a17", 14, 58, 9, 6); box("#1d1a17", 25, 58, 9, 6);
    box("#b3342b", 13, 20, 22, 21); box("#3a2b22", 13, 38, 22, 4);
    box("#7a211b", 17, 24, 14, 11);
    box("#b3342b", 8, 21, 6, 13); box("#b3342b", 34, 21, 6, 13);
    box("#d9a179", 18, 9, 12, 11); box("#5c1f1a", 16, 4, 16, 8);
    g.fillStyle = "#15110e"; g.fillRect(20, 13, 3, 2); g.fillRect(25, 13, 3, 2);
    box("#d9a179", 13, 31, 6, 5); box("#d9a179", 28, 31, 6, 5);
    box("#25272b", 17, 29, 15, 5); box("#0e0f11", 21, 28, 6, 7);
    if (firing) { g.fillStyle = "#ffb52e"; g.beginPath(); g.arc(24, 31, 8, 0, 7); g.fill(); g.fillStyle = "#fff6c9"; g.beginPath(); g.arc(24, 31, 4, 0, 7); g.fill(); }
  });
  const STAND = soldier(0), WALK = [soldier(3), soldier(-3)], FIRE = soldier(0, true);
  const DOWN = pixels(SW, SH, g => {
    g.fillStyle = "#6b1512"; g.beginPath(); g.ellipse(24, 60, 23, 4, 0, 0, 7); g.fill();
    g.fillStyle = "#4a4a36"; g.fillRect(30, 53, 16, 7); g.fillStyle = "#b3342b"; g.fillRect(12, 50, 19, 10);
    g.fillStyle = "#d9a179"; g.fillRect(4, 52, 8, 7); g.fillStyle = "#5c1f1a"; g.fillRect(1, 51, 6, 9);
  });

  /* ---------- renderer ---------- */
  const cv = $("game"), g2 = cv.getContext("2d");
  let W, H, K, img, buf, depth, F, LENS; // K scales the gun and HUD
  function fit() {
    const w = cv.clientWidth || 480, h = cv.clientHeight || 288;
    H = Math.min(432, Math.round(h * .75)); W = Math.min(960, Math.round(H * w / h));
    cv.width = W; cv.height = H;
    img = g2.createImageData(W, H); buf = new Uint32Array(img.data.buffer); depth = new Float32Array(W);
    F = Math.max(H * .55, Math.min(H * 1.19, W * .714)); LENS = W / 2 / F;
    K = Math.min(H / 288, W / 330);
  }
  fit();
  const horizon = () => H / 2 + pitch * H / 288;
  const shade = (c, f) => 0xff000000 | (((c & 0xff00ff) * f >>> 8) & 0xff00ff) | (((c & 0xff00) * f >>> 8) & 0xff00);
  const light = d => Math.max(90, 256 - d * 13) | 0;
  let pitch = 0, bob = 0, kick = 0, hurt = 0;

  const view = b => { // bot position in camera space
    const a = flt(ANGLE), dx = flt(botX(b)) - flt(X), dy = flt(botY(b)) - flt(Y), c = Math.cos(a), s = Math.sin(a);
    return { side: -dx * s + dy * c, ahead: dx * c + dy * s };
  };

  function draw() {
    const px = flt(X), py = flt(Y), a = flt(ANGLE), c = Math.cos(a), s = Math.sin(a), hor = horizon() | 0;
    for (let y = 0; y < H; y++) {
      if (y <= hor) {
        const t = Math.min(1, Math.max(0, (hor - y) / (H * .66)));
        buf.fill(0xff000000 | (226 - 30 * t) << 16 | (208 - 62 * t) << 8 | (186 - 106 * t), y * W, y * W + W);
        continue;
      }
      const d = .5 * F / (y - hor), f = light(d);
      let fx = px + d * (c + s * LENS), fy = py + d * (s - c * LENS);
      const sx = -2 * LENS * s * d / W, sy = 2 * LENS * c * d / W;
      for (let x = 0, o = y * W; x < W; x++, fx += sx, fy += sy) buf[o + x] = shade(TEX[0][((fy * 64) & 63) << 6 | (fx * 64) & 63], f);
    }
    for (let x = 0; x < W; x++) {
      const k = (2 * x / W - 1) * LENS, rx = c - s * k, ry = s + c * k;
      let mx = px | 0, my = py | 0, side = 0;
      const ax = Math.abs(1 / rx), ay = Math.abs(1 / ry), stx = rx < 0 ? -1 : 1, sty = ry < 0 ? -1 : 1;
      let tx = (rx < 0 ? px - mx : mx + 1 - px) * ax, ty = (ry < 0 ? py - my : my + 1 - py) * ay;
      for (let n = 0; n < 64; n++) {
        if (tx < ty) { tx += ax; mx += stx; side = 0; } else { ty += ay; my += sty; side = 1; }
        if (wall(mx, my)) break;
      }
      const d = Math.max(.05, side ? ty - ay : tx - ax); depth[x] = d;
      const row = MAP[my], tex = TEX[(row && row[mx]) || 1], u = ((side ? px + d * rx : py + d * ry) * 64) & 63;
      const h = F / d, top = hor - h / 2, f = light(d) * (side ? .72 : 1) | 0;
      const y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(H, Math.ceil(top + h)), step = 64 / h;
      for (let y = y0, v = (y0 - top) * step; y < y1; y++, v += step) buf[y * W + x] = shade(tex[(v & 63) << 6 | u], f);
    }
    bots.map((b, i) => ({ b, ...view(i) })).filter(o => o.ahead > .2 && !o.b.gone).sort((p, q) => q.ahead - p.ahead).forEach(({ b, side, ahead }) => {
      const tex = b.dead > 0 ? DOWN : b.flash > 0 ? FIRE : b.moving ? WALK[(b.step * 5 | 0) % 2] : STAND;
      const h = F * .78 / ahead, w = h * SW / SH, left = W / 2 + side / ahead * F - w / 2, top = hor + .5 * F / ahead - h, f = light(ahead);
      for (let x = Math.max(0, Math.ceil(left)); x < Math.min(W, left + w); x++) {
        if (ahead >= depth[x]) continue;
        const u = (x - left) / w * SW | 0;
        for (let y = Math.max(0, Math.ceil(top)); y < Math.min(H, top + h); y++) {
          const p = tex[((y - top) / h * SH | 0) * SW + u];
          if (p >>> 24 > 128) buf[y * W + x] = b.hit > 0 ? 0xffffffff : shade(p, f);
        }
      }
    });
    g2.putImageData(img, 0, 0);
    if (started) { drawGun(); drawHud(); }
  }

  const poly = (color, ...p) => { g2.fillStyle = color; g2.beginPath(); p.forEach(([x, y]) => g2.lineTo(x, y)); g2.fill(); };
  function drawGun() {
    if (deadFor > 0) return;
    const low = reload > 0 ? Math.sin(Math.min(1, reload / RELOAD) * Math.PI) * 70 : 0;
    g2.save();
    g2.translate(W / 2 - 240 * K, H - 288 * K); g2.scale(K, K);
    g2.translate((calm ? 0 : Math.sin(bob) * 5) + kick * 10, low + (calm ? 0 : Math.abs(Math.cos(bob)) * 5) + kick * 12);
    if (kick > .6) { poly("#ffb52e", [262, 188], [240, 172], [256, 172], [262, 150], [272, 170], [292, 166], [280, 182]); poly("#fff3bd", [263, 186], [254, 176], [264, 164], [276, 175]); }
    poly("#14161a", [262, 184], [272, 180], [330, 226], [318, 238]);
    poly("#3b4049", [264, 182], [271, 179], [330, 224], [326, 228]);
    poly("#1b1e23", [306, 212], [330, 200], [412, 262], [430, 300], [352, 300], [312, 240]);
    poly("#4a505b", [306, 212], [330, 200], [412, 262], [392, 268]);
    poly("#0d0e11", [322, 203], [328, 188], [335, 190], [336, 207]);
    poly("#23262c", [340, 254], [366, 262], [362, 300], [330, 300]);
    poly("#c98f66", [318, 238], [338, 230], [358, 250], [348, 274], [324, 262]);
    poly("#a06d4a", [324, 262], [348, 274], [358, 250], [354, 282], [336, 300], [314, 300]);
    poly("#2f4aa8", [314, 288], [350, 284], [372, 300], [304, 300]);
    g2.restore();
  }
  const text = (t, x, y, size, align = "left", color = "#fff") => {
    g2.font = `800 ${size}px system-ui,"Segoe UI",sans-serif`; g2.textAlign = align;
    g2.fillStyle = "rgba(0,0,0,.65)"; g2.fillText(t, x + 1.5, y + 1.5); g2.fillStyle = color; g2.fillText(t, x, y);
  };
  function drawHud() {
    if (hurt > 0) { g2.fillStyle = `rgba(200,20,20,${Math.min(.4, hurt * .5)})`; g2.fillRect(0, 0, W, H); }
    if (deadFor > 0) { g2.fillStyle = "rgba(90,0,0,.6)"; g2.fillRect(0, 0, W, H); text("You died", W / 2, H / 2, 34 * K, "center"); return; }
    g2.fillStyle = "#fff"; [[-9, -1, 6, 2], [3, -1, 6, 2], [-1, -9, 2, 6], [-1, 3, 2, 6]].forEach(([x, y, w, h]) => g2.fillRect(W / 2 + x, H / 2 + y, w, h));
    const w = W / K, h = H / K; g2.save(); g2.scale(K, K);
    g2.fillStyle = "#ff5a52"; g2.fillRect(14, h - 26, 14, 5); g2.fillRect(18.5, h - 30.5, 5, 14);
    text(int(HEALTH), 35, h - 14, 26); text("Kills " + int(KILLS), 14, h - 44, 13);
    text(reload > 0 ? "Reloading" : int(AMMO) + " / " + int(MAG), w - 14, h - 14, reload > 0 ? 18 : 24, "right");
    g2.restore();
  }

  /* ---------- sound (off until asked for) ---------- */
  let audio = null;
  const bang = (vol, len, freq) => {
    if (!audio) return;
    const n = audio.sampleRate * len | 0, b = audio.createBuffer(1, n, audio.sampleRate), d = b.getChannelData(0);
    for (let k = 0; k < n; k++) d[k] = (Math.random() * 2 - 1) * (1 - k / n) ** 3;
    const src = audio.createBufferSource(), low = audio.createBiquadFilter(), gain = audio.createGain();
    src.buffer = b; low.type = "lowpass"; low.frequency.value = freq; gain.gain.value = vol;
    src.connect(low).connect(gain).connect(audio.destination); src.start();
  };
  $("sound").onclick = e => {
    if (audio) { audio.close(); audio = null; } else audio = new AudioContext();
    e.target.textContent = audio ? "Sound on" : "Sound off"; e.target.setAttribute("aria-pressed", !!audio);
  };

  /* ---------- game ---------- */
  const RELOAD = 1.1, keys = new Set(), stick = { x: 0, y: 0 };
  let playing = false, started = false, firing = false, cool = 0, reload = 0, deadFor = 0, safe = [2, 7.5];
  const bots = [[6.4, 7.35], [11.5, 9.5], [10.5, 3.5], [4.5, 13.5]].map(([x, y], i) => {
    setFlt(botX(i), x); setFlt(botY(i), y); setInt(botHp(i), 100);
    return { dead: 0, gone: false, hit: 0, flash: 0, step: 0, moving: false, goal: null, next: 2 + i * .6 };
  });
  setFlt(X, 2); setFlt(Y, 7.5); setFlt(ANGLE, .22); setFlt(SPEED, 3);
  setInt(MAX_HEALTH, 100); setInt(HEALTH, 100); setInt(MAG, 20); setInt(AMMO, 20); setInt(DAMAGE, 34);

  const farSpot = () => {
    for (let k = 0; k < 200; k++) {
      const x = (rnd(SIZE) | 0) + .5, y = (rnd(SIZE) | 0) + .5;
      if (!wall(x, y) && Math.hypot(x - flt(X), y - flt(Y)) > 5 && !sees(x, y, flt(X), flt(Y))) return [x, y];
    }
    return [13.5, 13.5];
  };
  function walk(dx, dy) {
    const n = Math.min(40, Math.ceil(Math.hypot(dx, dy) / .12));
    for (let k = 0; k < n; k++) {
      if (!blocked(flt(X) + dx / n, flt(Y))) setFlt(X, flt(X) + dx / n);
      if (!blocked(flt(X), flt(Y) + dy / n)) setFlt(Y, flt(Y) + dy / n);
    }
  }
  const startReload = () => { if (reload <= 0 && int(AMMO) < int(MAG)) reload = RELOAD; };
  function shoot() {
    if (cool > 0 || reload > 0) return;
    if (int(AMMO) <= 0) return startReload();
    setInt(AMMO, int(AMMO) - 1); cool = .14; kick = 1; bang(.35, .16, 2600);
    const target = bots.map((b, i) => ({ b, i, ...view(i) })).filter(({ b, side, ahead }) => {
      if (b.dead > 0 || b.gone || ahead < .2 || ahead > depth[W >> 1]) return false;
      const h = F * .78 / ahead, foot = horizon() + .5 * F / ahead;
      return Math.abs(side / ahead * F) < h * .24 && H / 2 < foot && H / 2 > foot - h;
    }).sort((p, q) => p.ahead - q.ahead)[0];
    if (!target) return;
    const { b, i } = target;
    setInt(botHp(i), int(botHp(i)) - int(DAMAGE)); applyFrozen(); b.hit = .06;
    if (int(botHp(i)) <= 0) { setInt(botHp(i), 0); b.dead = 3; setInt(KILLS, int(KILLS) + 1); }
  }
  function takeHit(amount) {
    if (deadFor > 0) return;
    setInt(HEALTH, int(HEALTH) - amount); applyFrozen(); hurt = .7;
    if (int(HEALTH) <= 0) { setInt(HEALTH, 0); setInt(DEATHS, int(DEATHS) + 1); deadFor = 1.6; }
  }
  function think(b, i, dt, peace) {
    b.hit -= dt; b.flash -= dt; b.moving = false;
    if (b.gone || b.dead > 0) {
      b.dead -= dt;
      if (b.dead <= 0) { const [x, y] = farSpot(); setFlt(botX(i), x); setFlt(botY(i), y); setInt(botHp(i), 100); b.gone = false; b.goal = null; b.next = 1.5; }
      return;
    }
    let x = flt(botX(i)), y = flt(botY(i));
    if (wall(x, y)) { b.gone = true; return; }
    const d = Math.hypot(flt(X) - x, flt(Y) - y), spotted = !peace && deadFor <= 0 && d < 11 && sees(x, y, flt(X), flt(Y));
    b.next -= dt * (spotted ? 1 : .3);
    if (spotted && b.next <= 0) {
      b.next = .9 + rnd(.9); b.flash = .14; bang(.12, .14, 1500);
      if (Math.random() < Math.max(.18, .62 - d * .045)) takeHit(6 + rnd(10) | 0);
    }
    if (spotted && (b.next < .45 || d < 2)) return;
    if (!b.goal || Math.hypot(b.goal[0] - x, b.goal[1] - y) < .08) {
      const open = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([p, q]) => [(x | 0) + p + .5, (y | 0) + q + .5]).filter(p => !wall(...p));
      b.goal = open[rnd(open.length) | 0]; if (!b.goal) return;
    }
    const gd = Math.hypot(b.goal[0] - x, b.goal[1] - y), m = Math.min(gd, 1.3 * dt);
    setFlt(botX(i), x + (b.goal[0] - x) / gd * m); setFlt(botY(i), y + (b.goal[1] - y) / gd * m);
    b.moving = true; b.step += dt;
  }
  function step(dt) {
    applyFrozen();
    setInt(TICKS, int(TICKS) + 1);
    if (!(flt(ANGLE) > -1e4 && flt(ANGLE) < 1e4)) { frozen.delete(ANGLE); setFlt(ANGLE, 0); }
    if (wall(flt(X), flt(Y))) { frozen.delete(X); frozen.delete(Y); setFlt(X, safe[0]); setFlt(Y, safe[1]); } else safe = [flt(X), flt(Y)];
    cool -= dt; kick = Math.max(0, kick - dt * 9); hurt = Math.max(0, hurt - dt * 1.6);
    if (deadFor > 0) {
      deadFor -= dt;
      if (deadFor <= 0) { const [x, y] = farSpot(); setFlt(X, x); setFlt(Y, y); setInt(HEALTH, Math.max(1, int(MAX_HEALTH))); setInt(AMMO, int(MAG)); reload = 0; bots.forEach(b => b.next = 1.5); }
    } else {
      const on = (...k) => k.some(c => keys.has(c)) ? 1 : 0;
      const turn = on("ArrowRight") - on("ArrowLeft"); if (turn) setFlt(ANGLE, (flt(ANGLE) + turn * 2.4 * dt) % (Math.PI * 2));
      let f = on("KeyW", "ArrowUp") - on("KeyS", "ArrowDown") - stick.y, r = on("KeyD") - on("KeyA") + stick.x;
      const len = Math.hypot(f, r);
      if (len > .1) {
        const v = Math.min(30, Math.max(0, flt(SPEED) || 0)) * dt / Math.max(1, len), a = flt(ANGLE), c = Math.cos(a), s = Math.sin(a);
        walk((c * f - s * r) * v, (s * f + c * r) * v); bob += dt * 9;
      }
      if (reload > 0 && (reload -= dt) <= 0) setInt(AMMO, int(MAG));
      if (firing || keys.has("Space")) shoot();
    }
    bots.forEach((b, i) => think(b, i, dt));
    applyFrozen();
  }

  /* ---------- input ---------- */
  const stage = $("stage"), touch = matchMedia("(pointer: coarse)").matches;
  if (touch) stage.classList.add("touch");
  const lock = () => { if (!touch && cv.requestPointerLock) { const p = cv.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } };
  const look = (dx, dy) => { setFlt(ANGLE, (flt(ANGLE) + dx) % (Math.PI * 2)); pitch = Math.max(-90, Math.min(90, pitch - dy)); };
  let last = 0, lastPanel = 0;
  function frame(now) {
    if (!playing) return;
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    step(dt); draw();
    if (now - lastPanel > 90) { lastPanel = now; panel(); }
    requestAnimationFrame(frame);
  }
  function play() {
    if (playing) return;
    if (!started) { started = true; pitch = 0; bots.forEach((b, i) => b.next = 2 + i * .6); stage.classList.add("started"); }
    playing = true; stage.classList.add("on"); cv.focus({ preventScroll: true }); lock();
    last = performance.now(); requestAnimationFrame(frame);
  }
  function pause() {
    if (!playing) return;
    playing = false; firing = false; keys.clear(); stick.x = stick.y = 0;
    stage.classList.remove("on"); $("play").textContent = "Resume";
    if (document.pointerLockElement) document.exitPointerLock();
    if (!frozen.has(HEALTH) && (!found || found.size > 1)) say("Paused. Your health is " + int(HEALTH) + (found ? " now, so scan for " + int(HEALTH) + " to narrow it down." : ", so scan for " + int(HEALTH) + "."));
    draw(); panel();
  }
  // Before the first game the level just runs in the background, camera drifting.
  let idleLast = 0, clock = 0;
  function idle(now) {
    if (started) return;
    requestAnimationFrame(idle);
    if (now - idleLast < 32 || scrollY > innerHeight) return;
    const dt = Math.min(.05, (now - idleLast) / 1000); idleLast = now; clock += dt;
    setInt(TICKS, int(TICKS) + 1); setFlt(ANGLE, .22 + Math.sin(clock * .22) * .32);
    bots.forEach((b, i) => think(b, i, dt, true)); applyFrozen();
    draw(); if (now - lastPanel > 120) { lastPanel = now; panel(); }
  }
  new ResizeObserver(() => { fit(); draw(); }).observe(cv);
  addEventListener("scroll", () => { if (playing && scrollY > innerHeight * .4) pause(); }, { passive: true });
  $("play").onclick = play; $("pause").onclick = pause;
  document.addEventListener("pointerlockchange", () => { if (!document.pointerLockElement) pause(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
  addEventListener("blur", pause);
  document.addEventListener("mousemove", e => { if (playing && document.pointerLockElement === cv) look(e.movementX * .0024, e.movementY * .5); });
  addEventListener("keydown", e => {
    if (!playing) return;
    if (e.code === "Escape") return pause();
    if (e.code === "KeyR") startReload();
    if (/^(Key[WASDR]|Arrow\w+|Space)$/.test(e.code) && !e.ctrlKey && !e.metaKey) { keys.add(e.code); e.preventDefault(); }
  });
  addEventListener("keyup", e => keys.delete(e.code));
  addEventListener("pointerup", e => { if (e.pointerType === "mouse") firing = false; });

  const fingers = new Map();
  cv.addEventListener("pointerdown", e => {
    if (!playing) return;
    if (e.pointerType === "mouse") { if (e.button === 0) firing = true; if (!document.pointerLockElement) lock(); return; }
    const r = cv.getBoundingClientRect();
    fingers.set(e.pointerId, { move: e.clientX - r.left < r.width / 2, x: e.clientX, y: e.clientY }); cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointermove", e => {
    const f = fingers.get(e.pointerId); if (!f || !playing) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y, clip = v => Math.max(-1, Math.min(1, v / 36));
    if (f.move) { stick.x = clip(dx); stick.y = clip(dy); } else { look(dx * .009, dy * .8); f.x = e.clientX; f.y = e.clientY; }
  });
  ["pointerup", "pointercancel"].forEach(t => cv.addEventListener(t, e => { const f = fingers.get(e.pointerId); if (f && f.move) stick.x = stick.y = 0; fingers.delete(e.pointerId); }));
  $("fire").addEventListener("pointerdown", e => { firing = true; e.preventDefault(); });
  ["pointerup", "pointercancel", "pointerleave"].forEach(t => $("fire").addEventListener(t, () => firing = false));

  /* ---------- memory panel ---------- */
  const hex = (n, w = 2) => n.toString(16).toUpperCase().padStart(w, "0");
  const isFloat = i => { const a = Math.abs(flt(i)); return a > 1e-3 && a < 1e6; };
  const show = i => isFloat(i) ? String(+flt(i).toFixed(2)) : String(int(i));
  $("mem").innerHTML = Array.from({ length: COUNT }, (_, i) => (i % 4 ? "" : `<i>${hex(i * 4, 3)}</i>`) + `<button type="button" data-i="${i}"></button>`).join("");
  const cells = [...$("mem").querySelectorAll("button")], seen = cells.map(() => null), changed = cells.map(() => 0);
  let found = null, picked = null;
  const say = t => { $("msg").textContent = t; };

  function panel() {
    const now = performance.now();
    cells.forEach((c, i) => {
      const v = raw(i);
      if (v !== seen[i]) {
        c.textContent = [0, 1, 2, 3].map(k => hex(mem.getUint8(i * 4 + k))).join(" ");
        if (seen[i] !== null) changed[i] = now; seen[i] = v;
      }
      c.className = frozen.has(i) ? "ice" : found && found.has(i) ? "found" : changed[i] && now - changed[i] < 500 ? "new" : "";
      c.setAttribute("aria-pressed", i === picked);
    });
    if (picked !== null) {
      $("addr").textContent = "Address " + hex(picked * 4, 3);
      if (document.activeElement !== $("val")) $("val").value = show(picked);
      $("freeze").textContent = frozen.has(picked) ? "Unfreeze" : "Freeze";
    }
    $("t1").classList.toggle("done", frozen.has(HEALTH));
    $("t2").classList.toggle("done", frozen.has(AMMO));
    $("t3").classList.toggle("done", flt(SPEED) > 3.01);
  }
  const pick = i => { picked = i; $("edit").hidden = false; panel(); };
  $("mem").onclick = e => { const b = e.target.closest("button"); if (b) { pause(); pick(+b.dataset.i); say("This address holds " + show(picked) + ". Change it, or freeze it so the game can’t."); } };
  $("scan").onsubmit = e => {
    e.preventDefault(); pause();
    const t = $("find").value.trim(), v = Number(t);
    if (!t || Number.isNaN(v)) return say("Type a number to scan for, like your health.");
    const again = found !== null;
    found = new Set([...(found || cells.keys())].filter(i => int(i) === v || (isFloat(i) && Math.abs(flt(i) - v) < .006)));
    if (found.size === 1) { pick([...found][0]); say("One match. That’s the address. Change it or freeze it."); }
    else if (found.size) say(found.size + " addresses hold " + t + ". Play until the number changes, then scan for the new one.");
    else { found = null; say(again ? "No match left. Starting over, so scan again." : "Nothing holds " + t + " right now."); }
    panel();
  };
  $("reset").onclick = () => { found = null; $("find").value = ""; say("Scan cleared."); panel(); };
  $("edit").onsubmit = e => {
    e.preventDefault();
    const t = $("val").value.trim(), v = Number(t);
    if (!t || !Number.isFinite(v)) return say("That needs to be a number.");
    if (isFloat(picked) || t.includes(".")) setFlt(picked, v); else setInt(picked, v);
    if (frozen.has(picked)) frozen.set(picked, raw(picked));
    $("val").blur(); say("Written. The game is using " + show(picked) + " now."); draw(); panel();
  };
  $("freeze").onclick = () => {
    if (frozen.delete(picked)) say("Unfrozen."); else { frozen.set(picked, raw(picked)); say("Frozen at " + show(picked) + ". Go try it."); }
    panel();
  };
  ["find", "val"].forEach(id => $(id).addEventListener("focus", pause));

  window.memory = mem; // for anyone who opens the console

  // One still for the projects section, aimed at the first soldier.
  const from = flt(ANGLE); setFlt(ANGLE, -.034); draw(); $("still").src = cv.toDataURL("image/png"); setFlt(ANGLE, from);
  draw(); panel();
  if (!calm) requestAnimationFrame(idle);
}
