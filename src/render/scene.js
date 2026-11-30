// Emberhold — the shelter scene, drawn on canvas. Canvas is reserved for the
// real-time part of the game: fire, light, weather, crew silhouettes. Every
// number and label lives in the DOM.
import { derive } from '../state.js';

export function createScene(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0;
  let H = 0;
  let dpr = 1;
  const embers = [];   // fixed pool, never allocated in the draw loop
  const flakes = [];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener('resize', resize);

  const EMBER_COUNT = 42;
  for (let i = 0; i < EMBER_COUNT; i++) {
    embers.push({ t: Math.random(), x: Math.random(), spd: 0.4 + Math.random() * 0.8, sway: Math.random() * 6.28 });
  }
  const FLAKE_COUNT = 60;
  for (let i = 0; i < FLAKE_COUNT; i++) {
    flakes.push({ t: Math.random(), x: Math.random(), spd: 0.5 + Math.random() * 0.9, sway: Math.random() * 6.28 });
  }

  // time in seconds; s is live state
  function draw(s, time) {
    const d = derive(s);
    const flick = 0.82 + 0.18 * Math.sin(time * 9.3) * Math.sin(time * 4.1 + 1.7);
    const glow = d.intensity * flick;

    // Background: the dark. Warmer and less black when the fire lives.
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    const warm = Math.round(18 + glow * 30);
    bg.addColorStop(0, `rgb(${warm},${Math.round(warm * 0.8)},${Math.round(warm * 0.6)})`);
    bg.addColorStop(1, `rgb(${Math.round(warm * 0.6)},${Math.round(warm * 0.45)},${Math.round(warm * 0.35)})`);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const cx = W * 0.5;
    const fy = H * 0.72;

    // Fire glow on floor and walls
    if (glow > 0.01) {
      const g = ctx.createRadialGradient(cx, fy, 8, cx, fy, Math.max(W, H) * 0.55 * (0.35 + glow * 0.65));
      g.addColorStop(0, `rgba(255,150,60,${0.34 * glow})`);
      g.addColorStop(0.4, `rgba(220,90,30,${0.14 * glow})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // Walls: an arc of stones around the shelter, darker as integrity drops.
    const wallSegs = 14;
    for (let i = 0; i < wallSegs; i++) {
      const a0 = Math.PI * (0.08 + (i / wallSegs) * 0.84);
      const a1 = Math.PI * (0.08 + ((i + 0.86) / wallSegs) * 0.84);
      const r = Math.min(W, H) * 0.46;
      const segOk = (i / wallSegs) < s.walls / 100;
      ctx.beginPath();
      ctx.arc(cx, fy, r, a0 - Math.PI, a1 - Math.PI);
      ctx.strokeStyle = segOk
        ? `rgba(${90 + glow * 60},${70 + glow * 30},${58},0.9)`
        : 'rgba(38,32,28,0.9)';
      ctx.lineWidth = 14;
      ctx.stroke();
    }

    // Logs
    ctx.fillStyle = 'rgba(52,36,24,0.95)';
    for (let i = -2; i <= 2; i++) {
      ctx.save();
      ctx.translate(cx + i * 12, fy + 6);
      ctx.rotate(i * 0.5);
      ctx.fillRect(-16, -3, 32, 6);
      ctx.restore();
    }

    // Flames: three tongues whose height tracks intensity.
    const flameH = (14 + d.intensity * 52) * flick;
    if (d.intensity > 0.02) {
      drawFlame(cx, fy, flameH, 22, `rgba(255,120,40,${0.75 * (0.4 + d.intensity)})`, time, 0);
      drawFlame(cx - 5, fy, flameH * 0.72, 15, `rgba(255,190,80,${0.8 * (0.4 + d.intensity)})`, time, 1.3);
      drawFlame(cx + 6, fy + 2, flameH * 0.5, 11, `rgba(255,230,150,0.85)`, time, 2.6);
    }

    // Embers rising
    ctx.fillStyle = `rgba(255,140,60,${0.25 + glow * 0.5})`;
    for (const e of embers) {
      if (e.t > d.intensity) continue;
      const y = fy - e.t * H * 0.6;
      const x = cx + Math.sin(time * e.spd * 2 + e.sway) * 14;
      ctx.globalAlpha = Math.max(0, 1 - e.t) * (0.3 + glow * 0.7);
      ctx.fillRect(x, y, 2, 2);
      e.t += e.spd * 0.003;
      if (e.t > 1) { e.t = 0; e.x = Math.random(); }
    }
    ctx.globalAlpha = 1;

    // Weather outside the walls
    if (s.weather === 'coldsnap' || (s.weather === 'clear' && s.phase === 'night')) {
      const showSnow = s.weather === 'coldsnap';
      ctx.fillStyle = showSnow ? 'rgba(210,220,235,0.5)' : 'rgba(140,150,170,0.18)';
      for (const f of flakes) {
        const y = ((f.t + time * f.spd * 0.05) % 1) * H * 0.9;
        const x = f.x * W + Math.sin(time + f.sway) * 12;
        ctx.fillRect(x, y, showSnow ? 2.4 : 1.2, showSnow ? 2.4 : 6);
        f.t = (f.t + f.spd * 0.004) % 1;
      }
    }

    // Crew silhouettes near the fire
    s.crew.forEach((c, i) => {
      const spread = (i - (s.crew.length - 1) / 2) * 26;
      const working = c.task !== 'rest' && c.stamina >= 10 && s.phase === 'day';
      const px = cx + spread + (working ? Math.sin(time * 0.7 + i) * 22 + 46 : 0);
      const py = fy + 16 + (working ? 8 : 0);
      ctx.fillStyle = c.sick ? 'rgba(140,120,110,0.8)' : 'rgba(30,24,20,0.85)';
      const bh = 26 + (c.id.charCodeAt(1) % 5);
      ctx.beginPath();
      ctx.arc(px, py - bh, 5, 0, 6.29);
      ctx.fill();
      ctx.fillRect(px - 5, py - bh + 4, 10, bh - 4);
    });

    // Cold vignette when warmth is low: the room visibly closes in.
    if (s.warmth < 40) {
      const v = (40 - s.warmth) / 40;
      const vg = ctx.createRadialGradient(cx, fy, Math.min(W, H) * 0.25, cx, fy, Math.max(W, H) * 0.6);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(8,10,18,${0.55 * v})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawFlame(x, y, h, w, color, time, seed) {
    ctx.beginPath();
    const sway = Math.sin(time * 7 + seed * 2.1) * h * 0.14;
    ctx.moveTo(x - w / 2, y);
    ctx.quadraticCurveTo(x - w * 0.9 + sway, y - h * 0.5, x + sway * 1.6, y - h);
    ctx.quadraticCurveTo(x + w * 0.9 + sway, y - h * 0.5, x + w / 2, y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  return { draw, resize };
}
