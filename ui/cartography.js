/**
 * 2D Cartographic Street Map & Multi-Shape Ink Stamp Canvas Engine
 * Replicates FocusWalk (`zh_03` & `zh_04`) crisp cream-paper illustrated maps,
 * dynamic red route segments, and textured postal stamps for Postcards & Travel Journal (`zh_05`).
 */

function toMapXY(x, y, width, height, pad = 38) {
  // Diorama island coords span roughly x:[18..82], y:[10..78] in 0..100%
  const nx = Math.max(0, Math.min(1, (x - 16) / 68));
  const ny = Math.max(0, Math.min(1, (y - 9) / 70));
  return {
    x: pad + nx * (width - pad * 2),
    y: pad + ny * (height - pad * 2),
  };
}

export function drawCartographicMap(canvas, continent, startT, endT, opts = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 440;
  const h = canvas.clientHeight || 260;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Cream cartographic base (FocusWalk zh_03/04 palette)
  ctx.fillStyle = '#f2efe4';
  ctx.fillRect(0, 0, w, h);

  // Soft ocean margin
  ctx.fillStyle = continent.id === 'thunder' ? '#cbd5e1' : '#8ecae6';
  ctx.fillRect(0, 0, w, h);

  // Stylized landmass island contour
  ctx.save();
  ctx.beginPath();
  const cx = w * 0.5;
  const cy = h * 0.5;
  ctx.ellipse(cx, cy, w * 0.44, h * 0.43, 0, 0, Math.PI * 2);
  ctx.fillStyle = continent.id === 'snowland' ? '#eff6ff' : continent.id === 'yawa' ? '#f3dfc1' : '#eef1e6';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.stroke();

  // Green park blocks
  ctx.fillStyle = continent.id === 'snowland' ? '#dbeafe' : continent.id === 'yawa' ? '#f5d0a9' : '#c7df9e';
  const parks = [
    [w * 0.24, h * 0.30, w * 0.16, h * 0.18],
    [w * 0.62, h * 0.26, w * 0.14, h * 0.16],
    [w * 0.36, h * 0.64, w * 0.18, h * 0.14],
  ];
  parks.forEach(([px, py, pw, ph]) => {
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 14);
    ctx.fill();
  });

  // Subtle white local street grid lines
  ctx.strokeStyle = 'rgba(255,255,255,0.88)';
  ctx.lineWidth = 1.6;
  for (let i = 1; i <= 7; i++) {
    const gx = (w / 8) * i;
    const gy = (h / 8) * i;
    ctx.beginPath();
    ctx.moveTo(gx, h * 0.12);
    ctx.lineTo(gx + (i % 2 ? 14 : -10), h * 0.88);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w * 0.1, gy);
    ctx.lineTo(w * 0.9, gy + (i % 2 ? -8 : 10));
    ctx.stroke();
  }

  // Inland lake / river accent
  if (continent.id === 'fanyi' || continent.id === 'qinglan') {
    ctx.fillStyle = '#8ecae6';
    ctx.beginPath();
    ctx.ellipse(w * 0.32, h * 0.62, w * 0.08, h * 0.09, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Compute full loop screen coords
  const stopPts = continent.stops.map((s) => ({
    ...toMapXY(s.x, s.y, w, h, 38),
    stop: s,
  }));

  // Draw faint full loop street path
  ctx.save();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4.5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  stopPts.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  // Sample & draw bold vermilion red walked/planned route
  const norm = (v) => ((v % 1) + 1) % 1;
  const sT = norm(startT);
  let delta = norm(endT) - sT;
  if (delta <= 0) delta += 1;
  if (endT - startT >= 0.99) delta = 0.99;

  const sampleStopPos = (t) => {
    const n = stopPts.length;
    const f = norm(t) * n;
    const i0 = Math.floor(f) % n;
    const i1 = (i0 + 1) % n;
    const alpha = f - Math.floor(f);
    return {
      x: stopPts[i0].x + (stopPts[i1].x - stopPts[i0].x) * alpha,
      y: stopPts[i0].y + (stopPts[i1].y - stopPts[i0].y) * alpha,
    };
  };

  const steps = 64;
  const routePts = [];
  for (let i = 0; i <= steps; i++) {
    routePts.push(sampleStopPos(sT + (delta * i) / steps));
  }

  ctx.save();
  ctx.strokeStyle = '#d64033';
  ctx.lineWidth = 3.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  routePts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();

  // Start ring (white with black border) & End red dot
  const pStart = routePts[0];
  const pEnd = routePts[routePts.length - 1];
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(pStart.x, pStart.y, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#d64033';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(pEnd.x, pEnd.y, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Crisp FocusWalk-style rounded white stop pills
  ctx.font = '600 10.5px -apple-system, "PingFang SC", sans-serif';
  ctx.textBaseline = 'middle';
  stopPts.forEach((p, idx) => {
    // Only draw half the pills if compact so labels stay uncluttered
    if (opts.compact && idx % 2 === 1 && idx !== stopPts.length - 1) return;
    const label = p.stop.name;
    const tw = ctx.measureText(label).width;
    const bw = tw + 12;
    const bh = 18;
    const bx = Math.max(6, Math.min(w - bw - 6, p.x - bw / 2));
    const by = Math.max(6, p.y - 22);

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeStyle = 'rgba(148,163,184,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.fillText(label, bx + 6, by + bh / 2 + 0.5);
  });
}

/**
 * Draw FocusWalk-style textured multi-shape commemorative rubber postal stamp
 */
export function drawStampCanvas(canvas, { shape = 'circle', color = '#c43b33', header = 'ONION PLANET', icon = '🗼', title = '霖泽能源塔', dateStr = '2026.12.16' }) {
  const size = canvas.width || 160;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.41;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.14);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.88;

  const drawPolygon = (sides, radius, rot = 0) => {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (i / sides) * Math.PI * 2;
      const px = Math.cos(a) * radius;
      const py = Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  if (shape === 'rect') {
    const rw = r * 1.95;
    const rh = r * 1.55;
    ctx.lineWidth = size * 0.025;
    ctx.strokeRect(-rw / 2, -rh / 2, rw, rh);
    ctx.lineWidth = size * 0.012;
    ctx.strokeRect(-rw / 2 + 5, -rh / 2 + 5, rw - 10, rh - 10);
  } else if (shape === 'octagon') {
    ctx.lineWidth = size * 0.026;
    drawPolygon(8, r, Math.PI / 8);
    ctx.stroke();
    ctx.lineWidth = size * 0.012;
    drawPolygon(8, r * 0.86, Math.PI / 8);
    ctx.stroke();
  } else {
    ctx.lineWidth = size * 0.026;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = size * 0.012;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(size * 0.075)}px -apple-system, sans-serif`;
  ctx.fillText(header.slice(0, 12), 0, -r * 0.54);

  ctx.font = `${Math.round(size * 0.25)}px sans-serif`;
  ctx.fillText(icon, 0, -r * 0.04);

  ctx.font = `800 ${Math.round(size * 0.11)}px -apple-system, "PingFang SC", sans-serif`;
  ctx.fillText(title.slice(0, 6), 0, r * 0.36);

  ctx.font = `600 ${Math.round(size * 0.068)}px -apple-system, sans-serif`;
  ctx.fillText(dateStr, 0, r * 0.62);

  ctx.restore();
}
