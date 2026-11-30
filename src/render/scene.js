// Emberhold — the shelter, drawn as a 2D side-view cutaway. Flat shapes,
// one ember-and-frost palette, everything animated in place. The canvas
// draws the world; every number and label lives in the DOM.
import { derive, clamp, CONFIG } from '../state.js';
import {
  WORLD_W, GROUND_Y, DOOR_L, DOOR_R, INSIDE_L, INSIDE_R,
  WOOD_PILE_X, FIRE_X, CRATE_X, BED_X,
} from '../world.js';

const WORLD_H = 760;

export function createScene(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1;
  let ox = 0;
  let oy = 0;

  // Fixed star field, generated once from a tiny deterministic LCG so the
  // sky is the same sky every night.
  const stars = [];
  {
    let a = 12345;
    const rnd = () => { a = (a * 1103515245 + 12345) & 0x7fffffff; return a / 0x7fffffff; };
    for (let i = 0; i < 90; i++) stars.push({ x: rnd() * WORLD_W, y: 40 + rnd() * 240, r: 0.6 + rnd() * 1.4, tw: rnd() * 6.28 });
  }
  // Tree silhouettes on the far horizon.
  const trees = [];
  {
    let a = 987;
    const rnd = () => { a = (a * 1103515245 + 12345) & 0x7fffffff; return a / 0x7fffffff; };
    let x = -40;
    while (x < WORLD_W + 60) {
      trees.push({ x, h: 60 + rnd() * 90, w: 14 + rnd() * 16 });
      x += 34 + rnd() * 40;
    }
  }
  const embers = [];
  for (let i = 0; i < 36; i++) embers.push({ t: Math.random(), spd: 0.4 + Math.random() * 0.8, sway: Math.random() * 6.28 });
  const flakes = [];
  for (let i = 0; i < 90; i++) flakes.push({ x: Math.random() * (WORLD_W + 200) - 100, y: Math.random(), spd: 0.35 + Math.random() * 0.9, sway: Math.random() * 6.28, r: 1.2 + Math.random() * 2.2 });

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    scale = Math.min(cw / WORLD_W, ch / WORLD_H);
    ox = (cw - WORLD_W * scale) / 2;
    oy = (ch - WORLD_H * scale) / 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
  }

  function draw(s, time, fx) {
    const d = derive(s);
    const flick = 0.82 + 0.18 * Math.sin(time * 9.3) * Math.sin(time * 4.1 + 1.7);
    const glow = d.intensity * flick;
    const isNight = s.phase === 'night';
    // Dusk blends the sky between day and night.
    let dusk = isNight ? 1 : 0;
    if (s.phase === 'day' && s.phaseT > CONFIG.daySeconds - 9) dusk = (s.phaseT - (CONFIG.daySeconds - 9)) / 9;
    if (isNight && s.phaseT < 7) dusk = 1 - s.phaseT / 7;

    drawSky(s, dusk, time);
    drawTrees(dusk);
    drawSnowGround(dusk);
    drawShelterBack(s, glow);
    drawWalls(s, glow, time);
    drawStations(s, glow, time, fx);
    drawFire(s, d, glow, time);
    drawCrew(s, time);
    if (fx) drawWarden(s, time, fx, glow);
    drawNightEvents(s, time);
    drawWeather(s, time);
    drawLight(s, glow, dusk);
    drawColdVignette(s);
  }

  // ---- layers ----

  function drawSky(s, dusk, time) {
    const day0 = [126, 138, 152], day1 = [186, 196, 204];
    const night0 = [9, 12, 24], night1 = [26, 36, 58];
    const mix = (a, b, t) => Math.round(a + (b - a) * t);
    const top = [mix(day0[0], night0[0], dusk), mix(day0[1], night0[1], dusk), mix(day0[2], night0[2], dusk)];
    const bot = [mix(day1[0], night1[0], dusk), mix(day1[1], night1[1], dusk), mix(day1[2], night1[2], dusk)];
    const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    g.addColorStop(0, `rgb(${top})`);
    g.addColorStop(1, `rgb(${bot})`);
    ctx.fillStyle = g;
    ctx.fillRect(-ox / scale - 10, -oy / scale - 10, WORLD_W + 20 + ox / scale * 2, GROUND_Y + oy / scale + 20);

    if (dusk > 0.45) {
      const a = (dusk - 0.45) / 0.55;
      ctx.fillStyle = `rgba(240,236,220,${0.75 * a})`;
      for (const st of stars) {
        ctx.globalAlpha = a * (0.4 + 0.6 * Math.abs(Math.sin(time * 0.7 + st.tw)));
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, 6.29);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // A low moon.
      ctx.fillStyle = `rgba(226,230,238,${0.85 * a})`;
      ctx.beginPath();
      ctx.arc(WORLD_W - 170, 90, 26, 0, 6.29);
      ctx.fill();
      ctx.fillStyle = `rgb(${top})`;
      ctx.beginPath();
      ctx.arc(WORLD_W - 182, 82, 22, 0, 6.29);
      ctx.fill();
    }
    if (s.weather === 'storm' || s.weather === 'coldsnap') {
      // Low heavy cloud.
      ctx.fillStyle = `rgba(30,34,44,${0.5})`;
      for (let i = 0; i < 6; i++) {
        const y = 40 + i * 16;
        ctx.fillRect(-20 + Math.sin(time * 0.3 + i) * 24, y, WORLD_W + 40, 10);
      }
    }
  }

  function drawTrees(dusk) {
    ctx.fillStyle = `rgba(16,20,26,${0.55 + dusk * 0.3})`;
    for (const t of trees) {
      ctx.beginPath();
      ctx.moveTo(t.x, GROUND_Y + 4);
      ctx.lineTo(t.x + t.w / 2, GROUND_Y + 4 - t.h);
      ctx.lineTo(t.x + t.w, GROUND_Y + 4);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawSnowGround(dusk) {
    const g = ctx.createLinearGradient(0, GROUND_Y, 0, WORLD_H);
    g.addColorStop(0, dusk > 0.5 ? '#31405a' : '#9aa8b6');
    g.addColorStop(0.25, dusk > 0.5 ? '#242f44' : '#c3ccd6');
    g.addColorStop(1, dusk > 0.5 ? '#1a2334' : '#aab6c2');
    ctx.fillStyle = g;
    ctx.fillRect(-ox / scale - 10, GROUND_Y, WORLD_W + 20 + ox / scale * 2, WORLD_H - GROUND_Y + oy / scale + 20);
    // Drift lines.
    ctx.strokeStyle = dusk > 0.5 ? 'rgba(90,110,150,0.35)' : 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      const y = GROUND_Y + 18 + i * 22;
      ctx.moveTo(-10, y);
      for (let x = 0; x < WORLD_W + 20; x += 60) ctx.lineTo(x, y + Math.sin(x * 0.02 + i * 2) * 4);
      ctx.stroke();
    }
  }

  function drawShelterBack(s, glow) {
    // Floor planks inside.
    ctx.fillStyle = '#33271a';
    ctx.fillRect(INSIDE_L, GROUND_Y, INSIDE_R - INSIDE_L, 46);
    ctx.strokeStyle = 'rgba(20,14,9,0.6)';
    ctx.lineWidth = 1.5;
    for (let x = INSIDE_L; x < INSIDE_R; x += 52) {
      ctx.beginPath();
      ctx.moveTo(x, GROUND_Y);
      ctx.lineTo(x, GROUND_Y + 46);
      ctx.stroke();
    }
    // Back wall planks, warm near the fire.
    const g = ctx.createLinearGradient(0, 220, 0, GROUND_Y);
    g.addColorStop(0, '#241b12');
    g.addColorStop(1, '#392a1b');
    ctx.fillStyle = g;
    ctx.fillRect(INSIDE_L, 236, INSIDE_R - INSIDE_L, GROUND_Y - 236);
    for (let x = INSIDE_L; x < INSIDE_R; x += 46) {
      ctx.fillStyle = 'rgba(15,10,6,0.35)';
      ctx.fillRect(x, 236, 3, GROUND_Y - 236);
    }
    // Crossbeams.
    ctx.fillStyle = '#1d150d';
    ctx.fillRect(INSIDE_L, 236, INSIDE_R - INSIDE_L, 10);
    ctx.fillRect(INSIDE_L + 30, 300, 12, GROUND_Y - 300);
    ctx.fillRect(INSIDE_R - 42, 300, 12, GROUND_Y - 300);
    // Hanging tools: an axe and a coil of rope, drawn once.
    ctx.strokeStyle = '#54432c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(INSIDE_L + 90, 246); ctx.lineTo(INSIDE_L + 90, 300); ctx.stroke();
    ctx.fillStyle = '#8f9aa8';
    ctx.fillRect(INSIDE_L + 84, 296, 20, 10);
    // Frost creeping up the back wall when warmth fails.
    if (s.warmth < 45) {
      const f = (45 - s.warmth) / 45;
      ctx.fillStyle = `rgba(150,190,215,${0.28 * f})`;
      for (let i = 0; i < 12; i++) {
        const x = INSIDE_L + 40 + i * 115;
        const hgt = 40 + f * 120 + (i % 3) * 24;
        ctx.beginPath();
        ctx.moveTo(x, GROUND_Y);
        ctx.lineTo(x + 12, GROUND_Y - hgt);
        ctx.lineTo(x + 26, GROUND_Y);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function drawWalls(s, glow, time) {
    // Two palisade sides; damage opens gaps and cracks as walls fall.
    const dmg = 1 - s.walls / 100;
    drawWallSide(INSIDE_L - 34, DOOR_L, dmg, glow, time, -1);
    drawWallSide(DOOR_R, INSIDE_R + 34, dmg, glow, time, 1);
    // Doorways with hide flaps that sway in the wind.
    drawDoor(DOOR_L, -1, s, time, glow);
    drawDoor(DOOR_R, 1, s, time, glow);
  }

  function drawWallSide(x0, x1, dmg, glow, time, dir) {
    const n = Math.max(2, Math.round((x1 - x0) / 22));
    const intact = Math.round(n * (1 - dmg));
    for (let i = 0; i < n; i++) {
      const x = Math.min(x0, x1) + i * ((Math.abs(x1 - x0)) / n);
      const broken = i >= intact;
      const h = broken ? 120 + (i % 3) * 24 : 250;
      const topY = GROUND_Y - h;
      ctx.fillStyle = broken ? '#241a12' : `rgb(${Math.round(74 + glow * 50)},${Math.round(56 + glow * 26)},40)`;
      ctx.fillRect(x, topY, 14, h);
      if (!broken) {
        ctx.fillStyle = 'rgba(30,20,12,0.7)';
        ctx.fillRect(x + 5, topY, 3, h);
        ctx.fillStyle = `rgba(255,160,80,${glow * 0.12})`;
        ctx.fillRect(x, topY, 14, 3);
      } else if (dmg > 0.45) {
        // A snapped stump with splinters.
        ctx.strokeStyle = '#3a2b1d';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 4, topY);
        ctx.lineTo(x - 2, topY - 12);
        ctx.moveTo(x + 9, topY);
        ctx.lineTo(x + 14, topY - 9);
        ctx.stroke();
      }
    }
  }

  function drawDoor(x, dir, s, time, glow) {
    const flapSway = Math.sin(time * 2.1 + (dir > 0 ? 1 : 0)) * 5;
    ctx.fillStyle = '#5a4428';
    ctx.fillRect(x - 7, GROUND_Y - 170, 14, 170);
    // Hide flap pushed aside for the doorway gap.
    ctx.fillStyle = '#6b4f2e';
    ctx.beginPath();
    ctx.moveTo(x - 20 + flapSway, GROUND_Y - 150);
    ctx.lineTo(x - 6 + flapSway * 0.4, GROUND_Y - 150);
    ctx.lineTo(x - 6 + flapSway * 0.2, GROUND_Y - 60);
    ctx.lineTo(x - 26 + flapSway, GROUND_Y - 66);
    ctx.closePath();
    ctx.fill();
  }

  function drawStations(s, glow, time, fx) {
    // Wood pile: stack grows with the pile.
    const logs = clamp(Math.round(s.woodpile), 0, 40);
    const rows = Math.ceil(logs / 5);
    for (let r = 0; r < Math.max(1, Math.min(rows, 4)); r++) {
      const inRow = Math.min(5, logs - r * 5);
      for (let i = 0; i < Math.max(0, inRow); i++) {
        const lx = WOOD_PILE_X - 52 + i * 22;
        const ly = GROUND_Y - 10 - r * 13;
        ctx.fillStyle = r === 0 ? '#5a4326' : '#4d3820';
        ctx.beginPath();
        ctx.ellipse(lx, ly, 10, 6.5, 0, 0, 6.29);
        ctx.fill();
        ctx.fillStyle = `rgba(210,160,90,${0.25 + glow * 0.2})`;
        ctx.beginPath();
        ctx.arc(lx, ly, 4.5, 0, 6.29);
        ctx.fill();
      }
    }
    // The chopping block.
    ctx.fillStyle = '#3f2f1c';
    ctx.fillRect(WOOD_PILE_X + 66, GROUND_Y - 26, 22, 26);
    ctx.fillStyle = '#59452a';
    ctx.fillRect(WOOD_PILE_X + 64, GROUND_Y - 30, 26, 6);

    // Crates and a barrel of stores.
    drawCrate(CRATE_X - 46, GROUND_Y, 46, 40);
    drawCrate(CRATE_X + 8, GROUND_Y, 38, 52);
    ctx.fillStyle = '#4a3a26';
    ctx.beginPath();
    ctx.ellipse(CRATE_X + 62, GROUND_Y - 22, 15, 22, 0, 0, 6.29);
    ctx.fill();
    ctx.strokeStyle = '#2c2115';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(CRATE_X + 62, GROUND_Y - 22, 15, 22, 0, 0, 6.29);
    ctx.stroke();

    // Bedrolls by the left interior wall.
    for (let i = 0; i < 2; i++) {
      const bx = BED_X + i * 58;
      ctx.fillStyle = '#6d5a3e';
      ctx.beginPath();
      ctx.ellipse(bx, GROUND_Y - 6, 26, 8, 0, 0, 6.29);
      ctx.fill();
      ctx.fillStyle = '#8a7350';
      ctx.beginPath();
      ctx.ellipse(bx, GROUND_Y - 9, 20, 5, 0, 0, 6.29);
      ctx.fill();
    }
  }

  function drawCrate(x, y, w, h) {
    ctx.fillStyle = '#57432a';
    ctx.fillRect(x, y - h, w, h);
    ctx.strokeStyle = '#33261a';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x + 1, y - h + 1, w - 2, h - 2);
    ctx.beginPath();
    ctx.moveTo(x, y - h); ctx.lineTo(x + w, y);
    ctx.moveTo(x + w, y - h); ctx.lineTo(x, y);
    ctx.stroke();
  }

  function drawFire(s, d, glow, time) {
    const x = FIRE_X;
    const flick = 0.82 + 0.18 * Math.sin(time * 9.3) * Math.sin(time * 4.1 + 1.7);
    // Stone ring.
    ctx.fillStyle = '#4a4a4e';
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(x + i * 15, GROUND_Y + 2, 7, 0, 6.29);
      ctx.fill();
    }
    // Logs under the flames.
    ctx.save();
    ctx.translate(x, GROUND_Y - 2);
    for (let i = -2; i <= 2; i++) {
      ctx.save();
      ctx.rotate(i * 0.42);
      ctx.fillStyle = '#3a2a18';
      ctx.fillRect(-20, -4, 40, 7);
      ctx.restore();
    }
    ctx.restore();

    if (d.intensity > 0.02) {
      const h = (26 + d.intensity * 86) * flick;
      flame(x, GROUND_Y - 4, h, 30, `rgba(226,88,26,${0.62 + d.intensity * 0.3})`, time, 0);
      flame(x - 9, GROUND_Y - 2, h * 0.66, 20, `rgba(255,150,48,0.8)`, time, 1.3);
      flame(x + 8, GROUND_Y, h * 0.46, 15, `rgba(255,214,120,0.9)`, time, 2.6);
      // Heat shimmer above the flames.
      ctx.strokeStyle = `rgba(255,190,110,${0.2 * d.intensity})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        const yy = GROUND_Y - h - 14 - i * 12;
        ctx.moveTo(x - 16 + i * 3, yy);
        ctx.quadraticCurveTo(x + Math.sin(time * 5 + i) * 8, yy - 8, x + 16 - i * 3, yy);
        ctx.stroke();
      }
      // Embers.
      ctx.fillStyle = `rgba(255,150,60,${0.3 + glow * 0.5})`;
      for (const e of embers) {
        if (e.t > d.intensity) continue;
        const y = GROUND_Y - 10 - e.t * 300;
        const ex = x + Math.sin(time * e.spd * 2 + e.sway) * 20;
        ctx.globalAlpha = Math.max(0, 1 - e.t) * (0.3 + glow * 0.7);
        ctx.fillRect(ex, y, 3, 3);
        e.t += e.spd * 0.004;
        if (e.t > 1) e.t = 0;
      }
      ctx.globalAlpha = 1;
    } else {
      // Dead coals, a thin thread of smoke.
      ctx.fillStyle = '#2a2018';
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.arc(x + i * 12, GROUND_Y - 4, 6, 0, 6.29); ctx.fill(); }
      ctx.strokeStyle = 'rgba(150,150,160,0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, GROUND_Y - 10);
      ctx.quadraticCurveTo(x + Math.sin(time) * 10, GROUND_Y - 60, x + Math.sin(time * 0.7) * 16, GROUND_Y - 120);
      ctx.stroke();
    }
  }

  function flame(x, y, h, w, color, time, seed) {
    const sway = Math.sin(time * 7 + seed * 2.1) * h * 0.15;
    const sway2 = Math.sin(time * 5.1 + seed) * h * 0.06;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.quadraticCurveTo(x - w * 0.95 + sway, y - h * 0.55, x + sway2, y - h);
    ctx.quadraticCurveTo(x + w * 0.95 + sway, y - h * 0.55, x + w / 2, y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function figure(x, y, opts) {
    // A hooded villager: body, head, scarf, simple legs. opts: color, dir,
    // bob, arm (swing angle), sick.
    const { color = '#2c241c', dir = 1, bob = 0, arm = 0, h = 44, scarf = '#c2511a' } = opts;
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.scale(dir, 1);
    // legs
    ctx.strokeStyle = '#1c1712';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-5, -14); ctx.lineTo(-6, 0);
    ctx.moveTo(5, -14); ctx.lineTo(6, 0);
    ctx.stroke();
    // body
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-9, -14);
    ctx.lineTo(-7, -34);
    ctx.lineTo(7, -34);
    ctx.lineTo(9, -14);
    ctx.closePath();
    ctx.fill();
    // head + hood
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(1, -40, 7.5, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = 'rgba(12,10,8,0.85)';
    ctx.beginPath();
    ctx.arc(-1, -41, 6.4, Math.PI * 0.9, Math.PI * 2.1);
    ctx.fill();
    // scarf
    ctx.fillStyle = scarf;
    ctx.fillRect(-7, -35, 14, 4);
    // arm (front)
    ctx.save();
    ctx.translate(7, -30);
    ctx.rotate(arm);
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(13, 2);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  function drawCrew(s, time) {
    s.crew.forEach((c, i) => {
      const spots = { scavenge: CRATE_X - 90, chop: WOOD_PILE_X + 110, repair: s.walls < 60 ? DOOR_R - 60 : DOOR_L + 60, rest: BED_X + 20 };
      const bx = spots[c.task] || BED_X;
      const seed = i * 2.4;
      const working = c.stamina >= 10 && (s.phase === 'day' || c.task === 'rest');
      const bob = working ? Math.sin(time * 6 + seed) * 1.6 : 0;
      const arm = working && c.task === 'chop' ? Math.sin(time * 7 + seed) * 0.9 - 0.4
        : working && c.task === 'scavenge' ? Math.sin(time * 3 + seed) * 0.5 - 0.2 : 0.3;
      const color = c.sick ? '#4a4038' : ['#2c241c', '#242b33', '#2f2620', '#26301f', '#302a33', '#332b24'][i % 6];
      figure(bx + Math.sin(time * 0.5 + seed) * 6, GROUND_Y + 44, { color, bob, arm, dir: c.task === 'chop' ? -1 : 1, scarf: c.sick ? '#7d7d7d' : '#c2511a' });
    });
  }

  function drawWarden(s, time, fx, glow) {
    const p = s.player;
    const moving = Math.abs((s._lastPX ?? p.x) - p.x) > 0.1;
    s._lastPX = p.x;
    const bob = moving ? Math.abs(Math.sin(time * 11)) * 2.4 : Math.sin(time * 2.2) * 1.1;
    // Chop swing animation right after a swing fx.
    let arm = 0.3;
    if (fx) {
      for (const f of fx) {
        if (f.kind === 'chop' && f.x === p.x + (f.x > p.x ? 1 : -1) * 0) arm = -1.1 + f.swing * 0.2;
      }
      if (fx.some((f) => f.kind === 'chop')) arm = -1.2;
      if (fx.some((f) => f.kind === 'dump')) arm = -0.9;
      if (fx.some((f) => f.kind === 'hold' || f.kind === 'patch')) arm = -0.6;
    }
    // Carried logs stacked across the arms.
    if (p.carrying > 0) {
      for (let i = 0; i < p.carrying; i++) {
        ctx.fillStyle = '#5a4326';
        ctx.beginPath();
        ctx.ellipse(p.x + 2, GROUND_Y + 20 - i * 9, 14, 5, 0.08, 0, 6.29);
        ctx.fill();
      }
    }
    figure(p.x, GROUND_Y + 44, { color: '#1f2a36', dir: p.dir, bob, arm, h: 46, scarf: '#ff8a3c' });
    // The warden's lantern at night: a small warm pool where they stand.
    if (s.phase === 'night') {
      const g = ctx.createRadialGradient(p.x, GROUND_Y + 10, 6, p.x, GROUND_Y + 10, 130);
      g.addColorStop(0, 'rgba(255,170,90,0.22)');
      g.addColorStop(1, 'rgba(255,170,90,0)');
      ctx.fillStyle = g;
      ctx.fillRect(p.x - 130, GROUND_Y - 120, 260, 240);
    }
  }

  function drawNightEvents(s, time) {
    // Raiders at a door: dark shapes with crowbars, jittering.
    if (s.activeRaid) {
      const dx = s.activeRaid.side === 'L' ? DOOR_L - 46 : DOOR_R + 46;
      for (let i = 0; i < 3; i++) {
        const jx = dx + (i - 1) * 20 + Math.sin(time * 13 + i * 2) * 3;
        figure(jx, GROUND_Y + 44, { color: '#14161c', dir: s.activeRaid.side === 'L' ? 1 : -1, bob: Math.sin(time * 9 + i) * 2, arm: Math.sin(time * 8 + i * 1.7) * 0.8, scarf: '#3d2b2b' });
      }
    }
    // The thief at the crates.
    if (s.activeThief) {
      figure(CRATE_X + Math.sin(time * 2.6) * 14, GROUND_Y + 44, { color: '#20242c', dir: -1, bob: 1.5, arm: -0.7 + Math.sin(time * 6) * 0.4, scarf: '#33405a' });
    }
    // A catchable thing waiting in the world: a crate on a parachute or a
    // bright flare on the ground, blinking so it reads at a glance.
    if (s.catchEvent) {
      const x = s.catchEvent.x;
      const blink = 0.55 + 0.45 * Math.sin(time * 6);
      if (s.catchEvent.kind === 'drop') {
        ctx.fillStyle = '#5d4a2c';
        ctx.fillRect(x - 16, GROUND_Y - 34, 32, 26);
        ctx.strokeStyle = '#d9b25c';
        ctx.lineWidth = 2;
        ctx.strokeRect(x - 16, GROUND_Y - 34, 32, 26);
        // canopy lines
        ctx.beginPath();
        ctx.arc(x, GROUND_Y - 62, 20, Math.PI, 0);
        ctx.strokeStyle = 'rgba(220,225,235,0.7)';
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(255,190,80,${blink})`;
        ctx.beginPath();
        ctx.arc(x, GROUND_Y - 8, 9, 0, 6.29);
        ctx.fill();
      }
      // A beacon ring so the eye finds it instantly.
      ctx.strokeStyle = `rgba(255,138,60,${0.5 * blink})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, GROUND_Y, 30 + Math.sin(time * 3) * 5, 0, 6.29);
      ctx.stroke();
    }
  }

  function drawWeather(s, time) {
    const snowing = s.weather === 'coldsnap' || s.phase === 'night';
    const raining = s.weather === 'storm';
    const inside = (x, y) => x > INSIDE_L - 8 && x < INSIDE_R + 8 && y > 200;
    if (snowing) {
      ctx.fillStyle = s.weather === 'coldsnap' ? 'rgba(214,226,240,0.8)' : 'rgba(190,200,220,0.45)';
      for (const f of flakes) {
        const y = ((f.y + time * f.spd * 0.06) % 1) * GROUND_Y;
        const x = f.x + Math.sin(time + f.sway) * 14;
        if (inside(x, y)) continue;
        ctx.beginPath();
        ctx.arc(x, y, f.r * (s.weather === 'coldsnap' ? 1.25 : 0.9), 0, 6.29);
        ctx.fill();
        f.y = (f.y + f.spd * 0.0009) % 1;
      }
    }
    if (raining) {
      ctx.strokeStyle = 'rgba(160,190,215,0.4)';
      ctx.lineWidth = 1.5;
      for (const f of flakes) {
        const y = ((f.y + time * f.spd * 0.16) % 1) * GROUND_Y;
        const x = f.x + Math.sin(time + f.sway) * 6;
        if (inside(x, y)) continue;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 4, y + 13);
        ctx.stroke();
        f.y = (f.y + f.spd * 0.002) % 1;
      }
    }
  }

  function drawLight(s, glow, dusk) {
    // The dark of night with a hole where the fire and lantern reach.
    const dark = 0.62 * dusk + (s.weather === 'storm' ? 0.12 : 0) + (s.weather === 'coldsnap' ? 0.08 : 0);
    if (dark > 0.01) {
      ctx.fillStyle = `rgba(6,9,18,${dark})`;
      ctx.fillRect(-ox / scale - 10, -oy / scale - 10, WORLD_W + 20 + ox / scale * 2, WORLD_H + oy / scale + 20);
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      const r = (120 + glow * 320);
      const g = ctx.createRadialGradient(FIRE_X, GROUND_Y - 20, 10, FIRE_X, GROUND_Y - 20, r);
      g.addColorStop(0, `rgba(0,0,0,${0.9 * (0.3 + glow * 0.7)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(FIRE_X - r - 40, 0, r * 2 + 80, WORLD_H);
      if (s.phase === 'night') {
        const pr = 110;
        const g2 = ctx.createRadialGradient(s.player.x, GROUND_Y, 5, s.player.x, GROUND_Y, pr);
        g2.addColorStop(0, 'rgba(0,0,0,0.5)');
        g2.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g2;
        ctx.fillRect(s.player.x - pr - 30, 0, pr * 2 + 60, WORLD_H);
      }
      ctx.restore();
      // Warm tint over the lit area.
      if (glow > 0.02) {
        const wg = ctx.createRadialGradient(FIRE_X, GROUND_Y - 10, 8, FIRE_X, GROUND_Y - 10, 150 + glow * 260);
        wg.addColorStop(0, `rgba(255,150,60,${0.3 * glow})`);
        wg.addColorStop(1, 'rgba(255,150,60,0)');
        ctx.fillStyle = wg;
        ctx.fillRect(0, 0, WORLD_W, WORLD_H);
      }
    }
  }

  function drawColdVignette(s) {
    if (s.warmth >= 45) return;
    const v = (45 - s.warmth) / 45;
    const g = ctx.createRadialGradient(WORLD_W / 2, WORLD_H / 2, WORLD_W * 0.25, WORLD_W / 2, WORLD_H / 2, WORLD_W * 0.62);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(10,16,30,${0.55 * v})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, resize };
}
