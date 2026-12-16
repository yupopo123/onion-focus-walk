/**
 * 2D Cartographic Watercolor Map & Multi-Shape Ink Stamp Canvas Engine (v2.7)
 *
 * Replicates FocusWalk (`zh_03` & `zh_04`) crisp illustrated watercolor geographic maps:
 *  - Bespoke organic coastlines, waterbodies, parks, dunes & islets for all 5 Onion continents
 *  - Clipped fine neighborhood street grid & curved footpaths
 *  - Deterministic meandering Catmull-Rom loop road synced to 2.5D diorama stop arc-lengths
 *  - Bold vermilion active route [startT -> endT] with ○ start & ● destination markers
 *  - Collision-free white stop pills + clickable hit targets to switch start landmark
 */

const CONTINENT_MAPS = {
  fanyi: {
    ocean: '#8ac7e4',
    land: '#f0eee4',
    park: '#c6df9b',
    accent: '#dcecc1',
    water: '#8ac7e4',
    // Main landmass & northern Qinzhiyu islet in 0..100 diorama coordinates
    landPolys: [
      [
        [18, 28], [26, 19], [42, 20], [56, 25], [70, 32], [82, 46],
        [79, 64], [68, 72], [53, 76], [37, 79], [24, 70], [18, 52],
      ],
      // Qinzhiyu northern islet
      [[48, 12], [58, 10], [64, 16], [58, 22], [49, 20]],
    ],
    parks: [
      [[34, 24], [48, 26], [51, 45], [38, 46]],
      [[66, 38], [80, 46], [78, 60], [67, 56]],
      [[50, 12], [61, 13], [59, 20], [51, 18]],
    ],
    waters: [
      // Minghao Lake + outlet channel
      { type: 'poly', pts: [[23, 52], [32, 48], [38, 54], [36, 64], [27, 65], [22, 58]] },
      { type: 'river', width: 5, pts: [[34, 62], [38, 70], [42, 78]] },
      // Harbor cove
      { type: 'poly', pts: [[48, 72], [57, 68], [64, 72], [56, 79]] },
    ],
  },
  qinglan: {
    ocean: '#8bc9e6',
    land: '#eef2e4',
    park: '#cbe3a0',
    accent: '#efe0a4',
    water: '#8bc9e6',
    landPolys: [
      [
        [20, 56], [26, 38], [38, 24], [54, 16], [71, 10], [82, 22],
        [84, 48], [76, 66], [58, 74], [38, 72], [22, 66],
      ],
    ],
    parks: [
      // Golden terraced rice valleys
      { color: '#ede0a4', pts: [[34, 55], [52, 56], [62, 70], [38, 69]] },
      // Lavender Menglei forest
      { color: '#d8d2ef', pts: [[34, 26], [52, 24], [55, 39], [36, 40]] },
      // Wetland pasture
      { color: '#c4df9e', pts: [[67, 40], [82, 42], [80, 56], [66, 54]] },
    ],
    waters: [
      { type: 'river', width: 5.5, pts: [[56, 30], [63, 44], [65, 53], [74, 64]] },
      { type: 'poly', pts: [[19, 57], [28, 55], [30, 64], [21, 65]] },
    ],
  },
  yawa: {
    ocean: '#89c4d8',
    land: '#f3e5cc',
    park: '#bdd99b',
    accent: '#ecd19f',
    water: '#82c3cc',
    landPolys: [
      [
        [21, 64], [25, 44], [36, 32], [53, 22], [70, 23], [80, 40],
        [81, 62], [68, 72], [46, 72], [28, 73],
      ],
    ],
    parks: [
      // Western mangrove & glowing forest
      { color: '#bcd99f', pts: [[31, 40], [49, 31], [53, 46], [35, 54]] },
      // Eastern sand sea dunes
      { color: '#edd09c', pts: [[63, 44], [80, 46], [78, 66], [62, 64]] },
      // Volcanic ridge
      { color: '#e2b398', pts: [[56, 23], [71, 24], [73, 36], [58, 36]] },
    ],
    waters: [
      { type: 'river', width: 5, pts: [[36, 46], [42, 54], [34, 66]] },
      // Emerald oasis pool
      { type: 'poly', color: '#7cc7b2', pts: [[53, 58], [60, 57], [62, 64], [54, 65]] },
    ],
  },
  snowland: {
    ocean: '#9acbe3',
    land: '#f2f7fc',
    park: '#dbeaf7',
    accent: '#cbe2f6',
    water: '#9acbe3',
    landPolys: [
      [
        [19, 56], [24, 34], [40, 22], [62, 13], [79, 14], [83, 38],
        [79, 58], [62, 66], [40, 68], [23, 66],
      ],
    ],
    parks: [
      { color: '#d7e8f6', pts: [[26, 32], [44, 30], [45, 46], [28, 46]] },
      { color: '#cfe4f5', pts: [[64, 35], [80, 36], [78, 52], [64, 52]] },
    ],
    waters: [
      // Glacial river through ice melon valley
      { type: 'river', width: 6, pts: [[66, 24], [55, 42], [49, 52], [34, 62]] },
      { type: 'poly', pts: [[20, 56], [29, 54], [31, 63], [22, 64]] },
    ],
  },
  thunder: {
    ocean: '#9db4ce',
    land: '#e6e4ef',
    park: '#d5cdef',
    accent: '#c8c0e4',
    water: '#9db4ce',
    // Three-island vortex archipelago
    landPolys: [
      // West dock islet
      [[18, 66], [28, 62], [33, 72], [24, 78], [17, 74]],
      // Central crystal plateau
      [[29, 42], [43, 34], [49, 46], [42, 58], [31, 52]],
      // East main volcanic island
      [[55, 24], [73, 16], [82, 32], [79, 60], [64, 68], [54, 56], [56, 40]],
    ],
    parks: [
      { color: '#d3c8ee', pts: [[32, 39], [44, 37], [45, 49], [33, 48]] },
      { color: '#c9c2e6', pts: [[61, 22], [75, 20], [77, 36], [63, 35]] },
    ],
    waters: [],
  },
};

function toMapXY(x, y, width, height, pad = 28) {
  // Diorama island coords span roughly x:[16..84], y:[10..79] in 0..100%
  const nx = Math.max(0, Math.min(1, (x - 14) / 72));
  const ny = Math.max(0, Math.min(1, (y - 8) / 73));
  return {
    x: pad + nx * (width - pad * 2),
    y: pad + ny * (height - pad * 2),
  };
}

function traceSmoothClosedPoly(ctx, pts, w, h, pad) {
  const s = pts.map(([x, y]) => toMapXY(x, y, w, h, pad));
  const n = s.length;
  if (n < 3) return;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const cur = s[i];
    const next = s[(i + 1) % n];
    const midX = (cur.x + next.x) * 0.5;
    const midY = (cur.y + next.y) * 0.5;
    if (i === 0) {
      const prev = s[n - 1];
      ctx.moveTo((prev.x + cur.x) * 0.5, (prev.y + cur.y) * 0.5);
    }
    ctx.quadraticCurveTo(cur.x, cur.y, midX, midY);
  }
  ctx.closePath();
}

/**
 * Build a meandering Catmull-Rom closed road path through stops,
 * adding subtle deterministic road bends so it looks like real streets/footpaths.
 */
function buildMeanderingLoop(stopPts) {
  const n = stopPts.length;
  if (n < 2) return { samples: stopPts, stopSampleIdx: [0] };

  // Insert 2 organic street bends between every pair of consecutive stops
  const ctrl = [];
  const stopCtrlIdx = [];
  for (let i = 0; i < n; i++) {
    const a = stopPts[i];
    const b = stopPts[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const bend = Math.min(14, len * 0.14);
    const sign = i % 2 === 0 ? 1 : -1;

    stopCtrlIdx.push(ctrl.length);
    ctrl.push({ x: a.x, y: a.y });
    ctrl.push({
      x: a.x + dx * 0.34 + nx * bend * sign * 0.85,
      y: a.y + dy * 0.34 + ny * bend * sign * 0.85,
    });
    ctrl.push({
      x: a.x + dx * 0.68 - nx * bend * sign * 0.55,
      y: a.y + dy * 0.68 - ny * bend * sign * 0.55,
    });
  }

  const m = ctrl.length;
  const sub = 10;
  const raw = [];
  const stopRawIdx = [];
  let nextStopPtr = 0;

  for (let i = 0; i < m; i++) {
    if (nextStopPtr < stopCtrlIdx.length && i === stopCtrlIdx[nextStopPtr]) {
      stopRawIdx.push(raw.length);
      nextStopPtr++;
    }
    const p0 = ctrl[(i - 1 + m) % m];
    const p1 = ctrl[i];
    const p2 = ctrl[(i + 1) % m];
    const p3 = ctrl[(i + 2) % m];
    for (let s = 0; s < sub; s++) {
      const t = s / sub;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      raw.push({ x, y });
    }
  }

  // Arc-length table for smooth uniform slicing
  const cum = [0];
  let total = 0;
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1];
    const b = raw[i % raw.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    cum.push(total);
  }

  const stopTs = stopRawIdx.map((ri) => (total > 0 ? cum[ri] / total : 0));

  const sampleAt = (t) => {
    const nt = ((t % 1) + 1) % 1;
    const target = nt * total;
    let lo = 0;
    let hi = raw.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid + 1] < target) lo = mid + 1;
      else hi = mid;
    }
    const segLen = Math.max(1e-6, cum[lo + 1] - cum[lo]);
    const alpha = (target - cum[lo]) / segLen;
    const a = raw[lo];
    const b = raw[(lo + 1) % raw.length];
    return {
      x: a.x + (b.x - a.x) * alpha,
      y: a.y + (b.y - a.y) * alpha,
    };
  };

  return { raw, stopTs, sampleAt };
}

/**
 * Build a clean filleted loop directly from continent.roadGraph.tour so the 2D
 * cartographic map matches the exact painted roads & bridges of the 2K diorama.
 */
function buildMapTourLoop(continent, w, h, pad) {
  const rg = continent.roadGraph;
  if (!rg || !rg.nodes || !rg.tour?.length) {
    const pts = continent.stops.map((s) => toMapXY(s.x, s.y, w, h, pad));
    return buildMeanderingLoop(pts);
  }

  const raw = rg.tour.map((nid) => {
    const p = rg.nodes[nid] || [50, 50];
    return toMapXY(p[0], p[1], w, h, pad);
  });

  const cum = [0];
  let total = 0;
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1];
    const b = raw[i % raw.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    cum.push(total);
  }

  const nodeFirstT = {};
  rg.tour.forEach((nid, i) => {
    if (nodeFirstT[nid] === undefined) {
      nodeFirstT[nid] = total > 0 ? cum[i] / total : 0;
    }
  });

  const stopTs = continent.stops.map((s, idx) =>
    s.nodeId && nodeFirstT[s.nodeId] !== undefined ? nodeFirstT[s.nodeId] : idx / continent.stops.length
  );

  const sampleAt = (t) => {
    const nt = ((t % 1) + 1) % 1;
    const target = nt * total;
    let lo = 0;
    let hi = raw.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid + 1] < target) lo = mid + 1;
      else hi = mid;
    }
    const segLen = Math.max(1e-6, cum[lo + 1] - cum[lo]);
    const alpha = (target - cum[lo]) / segLen;
    const a = raw[lo];
    const b = raw[(lo + 1) % raw.length];
    return {
      x: a.x + (b.x - a.x) * alpha,
      y: a.y + (b.y - a.y) * alpha,
    };
  };

  return { raw, stopTs, sampleAt };
}

export function drawCartographicMap(canvas, continent, startT, endT, opts = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 440;
  const h = canvas.clientHeight || 276;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const pad = opts.pad ?? 28;
  const cfg = CONTINENT_MAPS[continent.id] || CONTINENT_MAPS.fanyi;

  // 1. Cartographic ocean fill
  ctx.fillStyle = cfg.ocean;
  ctx.fillRect(0, 0, w, h);

  // Subtle concentric vortex rings for Thunder Isles
  if (continent.id === 'thunder') {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.4;
    [0.24, 0.36, 0.48].forEach((r) => {
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.52, w * r, h * r * 0.9, -0.2, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.restore();
  }

  // 2. Organic continent landmass contour(s) with soft coastal shallow water rim
  ctx.save();
  cfg.landPolys.forEach((poly) => {
    traceSmoothClosedPoly(ctx, poly, w, h, pad);
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.stroke();
    ctx.fillStyle = cfg.land;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.stroke();
  });

  // 3. Clip terrain parks, local street blocks & footpaths inside landmass
  ctx.beginPath();
  cfg.landPolys.forEach((poly) => {
    const s = poly.map(([x, y]) => toMapXY(x, y, w, h, pad));
    const n = s.length;
    for (let i = 0; i < n; i++) {
      const cur = s[i];
      const next = s[(i + 1) % n];
      const midX = (cur.x + next.x) * 0.5;
      const midY = (cur.y + next.y) * 0.5;
      if (i === 0) {
        const prev = s[n - 1];
        ctx.moveTo((prev.x + cur.x) * 0.5, (prev.y + cur.y) * 0.5);
      }
      ctx.quadraticCurveTo(cur.x, cur.y, midX, midY);
    }
    ctx.closePath();
  });
  ctx.clip();

  // Parks / terrain zones
  (cfg.parks || []).forEach((pk) => {
    const pts = Array.isArray(pk) ? pk : pk.pts;
    const fill = Array.isArray(pk) ? cfg.park : pk.color || cfg.park;
    traceSmoothClosedPoly(ctx, pts, w, h, pad);
    ctx.fillStyle = fill;
    ctx.fill();
  });

  // Fine local neighborhood blocks & organic white footpaths (FocusWalk zh_03/04 vibe)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.80)';
  ctx.lineWidth = 1.35;
  for (let i = 1; i <= 10; i++) {
    const x0 = (w / 11) * i;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.bezierCurveTo(x0 + (i % 2 ? 12 : -10), h * 0.35, x0 + (i % 2 ? -8 : 11), h * 0.7, x0 + (i % 3 ? 6 : -6), h);
    ctx.stroke();
  }
  for (let j = 1; j <= 8; j++) {
    const y0 = (h / 9) * j;
    ctx.beginPath();
    ctx.moveTo(0, y0);
    ctx.bezierCurveTo(w * 0.33, y0 + (j % 2 ? -7 : 8), w * 0.66, y0 + (j % 2 ? 8 : -7), w, y0);
    ctx.stroke();
  }

  // Subtle cream architectural block fills
  ctx.fillStyle = 'rgba(215, 208, 192, 0.32)';
  for (let i = 0; i < 16; i++) {
    const bx = ((i * 53 + 19) % 72) + 14;
    const by = ((i * 37 + 17) % 62) + 14;
    const pt = toMapXY(bx, by, w, h, pad);
    ctx.beginPath();
    ctx.roundRect(pt.x, pt.y, 10 + (i % 4) * 4, 7 + (i % 3) * 3, 2);
    ctx.fill();
  }

  // Inland lakes & rivers
  (cfg.waters || []).forEach((wt) => {
    if (wt.type === 'river') {
      const rp = wt.pts.map(([x, y]) => toMapXY(x, y, w, h, pad));
      ctx.strokeStyle = wt.color || cfg.water;
      ctx.lineWidth = wt.width || 5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      rp.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    } else {
      traceSmoothClosedPoly(ctx, wt.pts, w, h, pad);
      ctx.fillStyle = wt.color || cfg.water;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.stroke();
    }
  });
  ctx.restore();

  // 4. Compute exact road-graph street loop matching the 2K diorama's painted roads & bridges
  const stopPts = continent.stops.map((s, idx) => ({
    ...toMapXY(s.x, s.y, w, h, pad),
    idx,
    stop: s,
  }));
  const loop = buildMapTourLoop(continent, w, h, pad);

  // Draw full road network edges (all branches & bridges) in crisp white with subtle casing
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const rg = continent.roadGraph;
  if (rg && rg.nodes && rg.edges?.length) {
    const drawAllEdges = (color, width) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      for (const chain of rg.edges) {
        ctx.beginPath();
        chain.forEach((nid, i) => {
          const rawP = rg.nodes[nid];
          if (!rawP) return;
          const pt = toMapXY(rawP[0], rawP[1], w, h, pad);
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
      }
    };
    drawAllEdges('rgba(130, 145, 160, 0.28)', 5.6);
    drawAllEdges('#ffffff', 3.8);
  } else {
    ctx.beginPath();
    loop.raw.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = 'rgba(130, 145, 160, 0.28)';
    ctx.lineWidth = 6.2;
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.2;
    ctx.stroke();
  }
  ctx.restore();

  // 5. Map external [startT, endT] onto loop's meandering arc-length cleanly
  const norm = (v) => ((v % 1) + 1) % 1;
  const sT = norm(startT);
  let delta = norm(endT) - sT;
  if (delta <= 0) delta += 1;
  if (endT - startT >= 0.99) delta = 0.99;

  // Map diorama arcT (opts.stopArcTs) -> map loop.stopTs piecewise so stops align 1:1
  const srcTs = opts.stopArcTs && opts.stopArcTs.length === stopPts.length ? opts.stopArcTs : loop.stopTs;
  const mapT = (tVal) => {
    const nt = norm(tVal);
    const n = srcTs.length;
    for (let i = 0; i < n; i++) {
      const a = srcTs[i];
      const b = i + 1 < n ? srcTs[i + 1] : 1;
      if (nt >= a && nt <= b) {
        const local = (nt - a) / Math.max(1e-6, b - a);
        const ma = loop.stopTs[i];
        const mb = i + 1 < n ? loop.stopTs[i + 1] : 1;
        return ma + (mb - ma) * local;
      }
    }
    return nt;
  };

  const steps = 110;
  const routePts = [];
  for (let i = 0; i <= steps; i++) {
    routePts.push(loop.sampleAt(mapT(sT + (delta * i) / steps)));
  }

  // Vermilion active route with white casing (zh_03 / zh_04 signature)
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  routePts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 6.0;
  ctx.stroke();
  ctx.strokeStyle = '#d64033';
  ctx.lineWidth = 3.6;
  ctx.stroke();

  // Subtle stop dots on all stops so user can click any landmark to change start
  stopPts.forEach((p) => {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });

  // Start ring (○ white with dark border) & End solid red dot (● with white border)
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
  ctx.arc(pEnd.x, pEnd.y, 5.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 6. Smart uncluttered FocusWalk-style white stop pills (collision-checked!)
  // Prioritize start stop, end stop, then passed stops along route
  const nearestIdx = (tVal) => {
    const nt = norm(tVal);
    let best = 0;
    let bestD = 99;
    srcTs.forEach((st, i) => {
      const rawD = Math.abs(nt - st);
      const d = Math.min(rawD, 1 - rawD);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };
  const startStopIdx = nearestIdx(sT);
  const endStopIdx = nearestIdx(sT + delta);

  const priorityOrder = [startStopIdx, endStopIdx];
  stopPts.forEach((_, idx) => {
    if (priorityOrder.includes(idx)) return;
    const rel = norm(srcTs[idx] - sT);
    if (rel <= delta + 0.04) priorityOrder.push(idx);
  });
  // Add a couple extra landmarks if room allows (especially on compact maps)
  stopPts.forEach((_, idx) => {
    if (!priorityOrder.includes(idx)) priorityOrder.push(idx);
  });

  const maxLabels = opts.compact ? 4 : 5;
  const placedRects = [];
  ctx.font = '700 10.5px -apple-system, "PingFang SC", sans-serif';
  ctx.textBaseline = 'middle';

  let drawn = 0;
  for (const idx of priorityOrder) {
    if (drawn >= maxLabels) break;
    const p = stopPts[idx];
    const label = p.stop.name;
    const tw = ctx.measureText(label).width;
    const bw = tw + 13;
    const bh = 19;

    // Try above first, then below if near top edge or colliding
    const candidates = [
      { bx: Math.max(8, Math.min(w - bw - 8, p.x - bw / 2)), by: p.y - bh - 8 },
      { bx: Math.max(8, Math.min(w - bw - 8, p.x - bw / 2)), by: p.y + 9 },
    ];

    for (const cPos of candidates) {
      if (cPos.by < 8 || cPos.by + bh > h - 8) continue;
      // Avoid top-left menu button & top-right close button / postcard stamp corner
      if (cPos.bx < 46 && cPos.by < 44) continue;
      if (opts.reserveStampCorner) {
        if (cPos.bx + bw > w - 152 && cPos.by < 148) continue;
      } else if (cPos.bx + bw > w - 46 && cPos.by < 44) {
        continue;
      }

      const overlaps = placedRects.some(
        (r) =>
          cPos.bx < r.x + r.w + 6 &&
          cPos.bx + bw + 6 > r.x &&
          cPos.by < r.y + r.h + 5 &&
          cPos.by + bh + 5 > r.y
      );
      if (overlaps) continue;

      placedRects.push({ x: cPos.bx, y: cPos.by, w: bw, h: bh });
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 1.5;
      ctx.fillStyle = 'rgba(255, 254, 250, 0.95)';
      ctx.strokeStyle = idx === endStopIdx ? 'rgba(214, 64, 51, 0.45)' : 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(cPos.bx, cPos.by, bw, bh, 6.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = idx === endStopIdx ? '#b83227' : '#262b33';
      ctx.fillText(label, cPos.bx + 6.5, cPos.by + bh / 2 + 0.5);
      drawn++;
      break;
    }
  }

  return { stopScreenPts: stopPts };
}

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1337;
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Draw bespoke monochrome linocut / woodblock architectural & scenic line-art
 * directly in the stamp's ink color — zero multicolor system emojis!
 */
function drawLandmarkLinocut(ctx, kind, r) {
  const s = r * 0.44;
  ctx.save();
  ctx.translate(0, -r * 0.05);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1.4, r * 0.034);

  const wave = (y, w, amp = s * 0.08) => {
    ctx.beginPath();
    ctx.moveTo(-w, y);
    ctx.quadraticCurveTo(-w * 0.5, y - amp, 0, y);
    ctx.quadraticCurveTo(w * 0.5, y + amp, w, y);
    ctx.stroke();
  };

  switch (kind) {
    case 'spire':
      // Crystal energy spire + radiating aura & base steps
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.95);
      ctx.lineTo(s * 0.34, 0);
      ctx.lineTo(s * 0.22, s * 0.52);
      ctx.lineTo(-s * 0.22, s * 0.52);
      ctx.lineTo(-s * 0.34, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.95);
      ctx.lineTo(0, s * 0.52);
      ctx.moveTo(-s * 0.34, 0);
      ctx.lineTo(s * 0.34, 0);
      // Flanking energy fins
      ctx.moveTo(-s * 0.62, s * 0.52);
      ctx.quadraticCurveTo(-s * 0.65, -s * 0.15, -s * 0.38, -s * 0.32);
      ctx.moveTo(s * 0.62, s * 0.52);
      ctx.quadraticCurveTo(s * 0.65, -s * 0.15, s * 0.38, -s * 0.32);
      // Base platform
      ctx.moveTo(-s * 0.78, s * 0.52);
      ctx.lineTo(s * 0.78, s * 0.52);
      ctx.moveTo(-s * 0.64, s * 0.72);
      ctx.lineTo(s * 0.64, s * 0.72);
      ctx.stroke();
      break;

    case 'academy':
      // Classical school pediment, clock gable & 4 columns
      ctx.beginPath();
      ctx.moveTo(-s * 0.85, -s * 0.22);
      ctx.lineTo(0, -s * 0.82);
      ctx.lineTo(s * 0.85, -s * 0.22);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -s * 0.44, s * 0.14, 0, Math.PI * 2);
      ctx.stroke();
      [-0.56, -0.19, 0.19, 0.56].forEach((k) => {
        ctx.beginPath();
        ctx.moveTo(s * k, -s * 0.22);
        ctx.lineTo(s * k, s * 0.48);
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.moveTo(-s * 0.85, s * 0.48);
      ctx.lineTo(s * 0.85, s * 0.48);
      ctx.moveTo(-s * 0.94, s * 0.68);
      ctx.lineTo(s * 0.94, s * 0.68);
      ctx.stroke();
      break;

    case 'lakePavilion':
    case 'islandPavilion':
      // Traditional curved-eaves pavilion over arched bridge & water ripples
      ctx.beginPath();
      ctx.moveTo(-s * 0.8, -s * 0.18);
      ctx.quadraticCurveTo(-s * 0.3, -s * 0.42, 0, -s * 0.76);
      ctx.quadraticCurveTo(s * 0.3, -s * 0.42, s * 0.8, -s * 0.18);
      ctx.lineTo(-s * 0.8, -s * 0.18);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * 0.48, -s * 0.18);
      ctx.lineTo(-s * 0.48, s * 0.34);
      ctx.moveTo(s * 0.48, -s * 0.18);
      ctx.lineTo(s * 0.48, s * 0.34);
      ctx.moveTo(-s * 0.72, s * 0.34);
      ctx.lineTo(s * 0.72, s * 0.34);
      ctx.stroke();
      wave(s * 0.56, s * 0.82);
      wave(s * 0.76, s * 0.6);
      break;

    case 'noodlePier':
      // Hanging lantern + steaming noodle bowl with chopsticks
      ctx.beginPath();
      ctx.arc(0, s * 0.12, s * 0.64, 0, Math.PI);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * 0.34, s * 0.76);
      ctx.lineTo(s * 0.34, s * 0.76);
      // Chopsticks
      ctx.moveTo(-s * 0.56, -s * 0.45);
      ctx.lineTo(s * 0.76, -s * 0.08);
      ctx.moveTo(-s * 0.42, -s * 0.62);
      ctx.lineTo(s * 0.78, -s * 0.24);
      // Steam curls
      ctx.moveTo(-s * 0.24, -s * 0.12);
      ctx.quadraticCurveTo(-s * 0.34, -s * 0.35, -s * 0.2, -s * 0.54);
      ctx.moveTo(s * 0.06, -s * 0.12);
      ctx.quadraticCurveTo(s * 0.18, -s * 0.35, s * 0.04, -s * 0.64);
      ctx.stroke();
      break;

    case 'bridge':
      // Twin-pylon suspension bridge over waves
      ctx.beginPath();
      ctx.moveTo(-s * 0.46, -s * 0.68);
      ctx.lineTo(-s * 0.46, s * 0.38);
      ctx.moveTo(s * 0.46, -s * 0.68);
      ctx.lineTo(s * 0.46, s * 0.38);
      ctx.moveTo(-s * 0.94, s * 0.24);
      ctx.lineTo(s * 0.94, s * 0.24);
      // Cables
      ctx.moveTo(-s * 0.94, s * 0.12);
      ctx.quadraticCurveTo(-s * 0.66, -s * 0.05, -s * 0.46, -s * 0.62);
      ctx.quadraticCurveTo(0, s * 0.16, s * 0.46, -s * 0.62);
      ctx.quadraticCurveTo(s * 0.66, -s * 0.05, s * 0.94, s * 0.12);
      ctx.stroke();
      wave(s * 0.58, s * 0.84);
      wave(s * 0.78, s * 0.56);
      break;

    case 'windmill':
      // Timber windmill tower + 4 lattice sails
      ctx.beginPath();
      ctx.moveTo(-s * 0.36, s * 0.68);
      ctx.lineTo(-s * 0.22, -s * 0.22);
      ctx.lineTo(0, -s * 0.44);
      ctx.lineTo(s * 0.22, -s * 0.22);
      ctx.lineTo(s * 0.36, s * 0.68);
      ctx.closePath();
      ctx.stroke();
      // 4 sails angled 45 deg
      for (let a = 0; a < 4; a++) {
        const ang = Math.PI / 4 + (a * Math.PI) / 2;
        const dx = Math.cos(ang) * s * 0.74;
        const dy = Math.sin(ang) * s * 0.74;
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.18);
        ctx.lineTo(dx, -s * 0.18 + dy);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(-s * 0.82, s * 0.68);
      ctx.lineTo(s * 0.82, s * 0.68);
      ctx.stroke();
      break;

    case 'sailHarbor':
    case 'airshipDock':
      // Twin-sail vessel / shuttlecraft over harbor wave
      ctx.beginPath();
      ctx.moveTo(-s * 0.06, -s * 0.78);
      ctx.lineTo(-s * 0.06, s * 0.28);
      ctx.moveTo(-s * 0.06, -s * 0.72);
      ctx.lineTo(s * 0.56, s * 0.18);
      ctx.lineTo(-s * 0.06, s * 0.18);
      ctx.moveTo(-s * 0.14, -s * 0.56);
      ctx.lineTo(-s * 0.62, s * 0.16);
      ctx.lineTo(-s * 0.14, s * 0.16);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * 0.72, s * 0.28);
      ctx.lineTo(s * 0.74, s * 0.28);
      ctx.lineTo(s * 0.52, s * 0.54);
      ctx.lineTo(-s * 0.54, s * 0.54);
      ctx.closePath();
      ctx.stroke();
      wave(s * 0.74, s * 0.84);
      break;

    case 'whaleCliff':
      // Coastal lighthouse on cliff + breaching whale fluke
      ctx.beginPath();
      ctx.moveTo(-s * 0.62, s * 0.56);
      ctx.lineTo(-s * 0.52, -s * 0.58);
      ctx.lineTo(-s * 0.30, -s * 0.58);
      ctx.lineTo(-s * 0.20, s * 0.56);
      ctx.moveTo(-s * 0.56, -s * 0.58);
      ctx.lineTo(-s * 0.41, -s * 0.80);
      ctx.lineTo(-s * 0.26, -s * 0.58);
      // Whale tail fluke rising right
      ctx.moveTo(s * 0.36, s * 0.48);
      ctx.quadraticCurveTo(s * 0.36, 0, s * 0.08, -s * 0.18);
      ctx.quadraticCurveTo(s * 0.36, -s * 0.08, s * 0.46, -s * 0.32);
      ctx.quadraticCurveTo(s * 0.56, -s * 0.08, s * 0.84, -s * 0.18);
      ctx.quadraticCurveTo(s * 0.54, 0, s * 0.54, s * 0.48);
      ctx.stroke();
      wave(s * 0.64, s * 0.86);
      break;

    case 'terrace':
    case 'pasture':
    case 'snowPasture':
      // Sweeping contoured hills + rising sun
      ctx.beginPath();
      ctx.arc(0, -s * 0.38, s * 0.22, Math.PI, 0);
      ctx.stroke();
      [0.0, 0.24, 0.48, 0.72].forEach((yy, i) => {
        ctx.beginPath();
        ctx.moveTo(-s * 0.84, s * yy);
        ctx.quadraticCurveTo(i % 2 ? s * 0.15 : -s * 0.15, s * (yy - 0.22), s * 0.84, s * yy);
        ctx.stroke();
      });
      break;

    case 'seawall':
      // Curved stone seawall battlement & watchtower over waves
      ctx.beginPath();
      ctx.strokeRect(-s * 0.72, -s * 0.52, s * 0.42, s * 0.96);
      ctx.moveTo(-s * 0.76, -s * 0.52);
      ctx.lineTo(-s * 0.26, -s * 0.52);
      ctx.moveTo(-s * 0.30, -s * 0.08);
      ctx.quadraticCurveTo(s * 0.26, -s * 0.02, s * 0.80, s * 0.22);
      ctx.moveTo(-s * 0.30, s * 0.44);
      ctx.quadraticCurveTo(s * 0.26, s * 0.42, s * 0.80, s * 0.44);
      ctx.stroke();
      wave(s * 0.68, s * 0.86);
      break;

    case 'volcano':
    case 'stormBeacon':
      // Volcano peak + lava/lightning plume
      ctx.beginPath();
      ctx.moveTo(-s * 0.86, s * 0.66);
      ctx.lineTo(-s * 0.26, -s * 0.26);
      ctx.lineTo(s * 0.26, -s * 0.26);
      ctx.lineTo(s * 0.86, s * 0.66);
      ctx.closePath();
      ctx.stroke();
      // Rising lightning / plume
      ctx.beginPath();
      ctx.moveTo(-s * 0.08, -s * 0.36);
      ctx.lineTo(s * 0.12, -s * 0.60);
      ctx.lineTo(-s * 0.06, -s * 0.60);
      ctx.lineTo(s * 0.16, -s * 0.88);
      ctx.stroke();
      break;

    case 'snowCamp':
      // Cozy A-frame snow cabin + pine tree
      ctx.beginPath();
      ctx.moveTo(-s * 0.74, s * 0.12);
      ctx.lineTo(-s * 0.24, -s * 0.56);
      ctx.lineTo(s * 0.26, s * 0.12);
      ctx.moveTo(-s * 0.58, s * 0.12);
      ctx.lineTo(-s * 0.58, s * 0.64);
      ctx.lineTo(s * 0.10, s * 0.64);
      ctx.lineTo(s * 0.10, s * 0.12);
      // Pine tree right
      ctx.moveTo(s * 0.56, -s * 0.52);
      ctx.lineTo(s * 0.32, s * 0.16);
      ctx.lineTo(s * 0.80, s * 0.16);
      ctx.closePath();
      ctx.moveTo(s * 0.56, s * 0.16);
      ctx.lineTo(s * 0.56, s * 0.64);
      ctx.moveTo(-s * 0.84, s * 0.64);
      ctx.lineTo(s * 0.84, s * 0.64);
      ctx.stroke();
      break;

    case 'observatory':
      // Observatory dome + armillary rings & aurora arcs
      ctx.beginPath();
      ctx.arc(0, s * 0.24, s * 0.50, Math.PI, 0);
      ctx.lineTo(s * 0.62, s * 0.66);
      ctx.lineTo(-s * 0.62, s * 0.66);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -s * 0.44, s * 0.26, 0, Math.PI * 2);
      ctx.moveTo(-s * 0.40, -s * 0.44);
      ctx.lineTo(s * 0.40, -s * 0.44);
      ctx.moveTo(0, -s * 0.78);
      ctx.lineTo(0, -s * 0.10);
      ctx.stroke();
      break;

    case 'melonValley':
    case 'crystalCave':
    case 'stormCrystals':
    case 'echoPillars':
      // Cluster of faceted crystal prisms
      ctx.beginPath();
      ctx.moveTo(-s * 0.24, s * 0.66);
      ctx.lineTo(-s * 0.24, -s * 0.42);
      ctx.lineTo(0, -s * 0.82);
      ctx.lineTo(s * 0.24, -s * 0.42);
      ctx.lineTo(s * 0.24, s * 0.66);
      ctx.moveTo(0, -s * 0.82);
      ctx.lineTo(0, s * 0.66);
      // Left & right side crystals
      ctx.moveTo(-s * 0.62, s * 0.66);
      ctx.lineTo(-s * 0.58, -s * 0.08);
      ctx.lineTo(-s * 0.40, -s * 0.34);
      ctx.lineTo(-s * 0.24, -s * 0.08);
      ctx.moveTo(s * 0.62, s * 0.66);
      ctx.lineTo(s * 0.58, -s * 0.04);
      ctx.lineTo(s * 0.42, -s * 0.28);
      ctx.lineTo(s * 0.24, -s * 0.04);
      ctx.moveTo(-s * 0.78, s * 0.66);
      ctx.lineTo(s * 0.78, s * 0.66);
      ctx.stroke();
      break;

    case 'beach':
    case 'oasis':
    case 'crocDune':
      // Palm tree / dune waves & sun
      ctx.beginPath();
      ctx.arc(s * 0.48, -s * 0.46, s * 0.20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * 0.20, s * 0.56);
      ctx.quadraticCurveTo(-s * 0.14, 0, -s * 0.26, -s * 0.42);
      ctx.moveTo(-s * 0.26, -s * 0.42);
      ctx.quadraticCurveTo(-s * 0.66, -s * 0.58, -s * 0.78, -s * 0.24);
      ctx.moveTo(-s * 0.26, -s * 0.42);
      ctx.quadraticCurveTo(s * 0.12, -s * 0.68, s * 0.24, -s * 0.28);
      ctx.moveTo(-s * 0.26, -s * 0.42);
      ctx.quadraticCurveTo(-s * 0.44, -s * 0.82, -s * 0.08, -s * 0.74);
      ctx.stroke();
      wave(s * 0.56, s * 0.84);
      wave(s * 0.76, s * 0.62);
      break;

    case 'mountain':
    case 'park':
    case 'purpleForest':
    case 'mangrove':
    default:
      // Twin mountain peaks & pine woodland silhouette
      ctx.beginPath();
      ctx.moveTo(-s * 0.86, s * 0.62);
      ctx.lineTo(-s * 0.26, -s * 0.68);
      ctx.lineTo(s * 0.16, s * 0.26);
      ctx.moveTo(-s * 0.04, -s * 0.08);
      ctx.lineTo(s * 0.38, -s * 0.54);
      ctx.lineTo(s * 0.86, s * 0.62);
      ctx.moveTo(-s * 0.86, s * 0.62);
      ctx.lineTo(s * 0.86, s * 0.62);
      // Snow cap lines
      ctx.moveTo(-s * 0.44, -s * 0.30);
      ctx.lineTo(-s * 0.26, -s * 0.18);
      ctx.lineTo(-s * 0.10, -s * 0.30);
      ctx.stroke();
      break;
  }

  ctx.restore();
}

/**
 * Draw FocusWalk-style (`zh_03` & `zh_05`) textured monochrome woodblock commemorative rubber stamp
 */
export function drawStampCanvas(
  canvas,
  {
    shape = 'circle',
    color = '#c43b33',
    header = 'ONION PLANET',
    kind = 'spire',
    title = '霖泽能源塔',
    dateStr = '2026.12.16',
    isRare = false,
  }
) {
  const size = canvas.width || 240;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.42;

  ctx.save();
  ctx.translate(cx, cy);
  const seed = hashSeed(`${title}_${dateStr}_${shape}`);
  const rng = makeRng(seed);
  const tilt = shape === 'rect' ? 0.10 : shape === 'octagon' ? -0.09 : -0.13;
  ctx.rotate(tilt);

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.86;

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

  // Subtle translucent paper-tint wash inside stamp so it reads cleanly over bright map lines
  ctx.save();
  ctx.globalAlpha = 0.08;
  if (shape === 'rect') {
    const rw = r * 1.92;
    const rh = r * 1.66;
    ctx.beginPath();
    ctx.roundRect(-rw / 2, -rh / 2, rw, rh, size * 0.045);
    ctx.fill();
  } else if (shape === 'octagon') {
    drawPolygon(8, r, Math.PI / 8);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Outer + inner classic postal stamp borders
  if (shape === 'rect') {
    const rw = r * 1.92;
    const rh = r * 1.66;
    const rad = size * 0.045;
    ctx.lineWidth = Math.max(2, size * 0.022);
    ctx.beginPath();
    ctx.roundRect(-rw / 2, -rh / 2, rw, rh, rad);
    ctx.stroke();

    ctx.lineWidth = Math.max(1, size * 0.009);
    const ins = size * 0.03;
    ctx.beginPath();
    ctx.roundRect(-rw / 2 + ins, -rh / 2 + ins, rw - ins * 2, rh - ins * 2, rad * 0.65);
    ctx.stroke();

    // Subtle horizontal header/footer rule lines (zh_03 Higashiyama Kyoto stamp style!)
    ctx.beginPath();
    ctx.moveTo(-rw / 2 + ins * 1.8, -rh * 0.28);
    ctx.lineTo(rw / 2 - ins * 1.8, -rh * 0.28);
    ctx.moveTo(-rw / 2 + ins * 1.8, rh * 0.22);
    ctx.lineTo(rw / 2 - ins * 1.8, rh * 0.22);
    ctx.stroke();
  } else if (shape === 'octagon') {
    ctx.lineWidth = Math.max(2, size * 0.022);
    drawPolygon(8, r, Math.PI / 8);
    ctx.stroke();
    ctx.lineWidth = Math.max(1, size * 0.009);
    drawPolygon(8, r * 0.87, Math.PI / 8);
    ctx.stroke();
  } else {
    ctx.lineWidth = Math.max(2, size * 0.022);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = Math.max(1, size * 0.009);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.87, 0, Math.PI * 2);
    ctx.stroke();
    // Delicate postal ring dots
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.935, Math.sin(a) * r * 0.935, Math.max(0.8, size * 0.0055), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Header typography
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const hdrTxt = (isRare ? `✦ ${header.slice(0, 10)} ✦` : header.slice(0, 14)).toUpperCase();
  ctx.font = `700 ${Math.round(size * 0.058)}px -apple-system, "SF Pro Text", sans-serif`;
  ctx.fillText(hdrTxt, 0, shape === 'rect' ? -r * 0.62 : -r * 0.59);

  // Centerpiece monochrome woodblock architectural illustration
  drawLandmarkLinocut(ctx, kind, r * 0.92);

  // Chinese landmark title + date
  ctx.font = `800 ${Math.round(size * 0.102)}px "Songti SC", "STSong", "PingFang SC", serif`;
  ctx.fillText(title.slice(0, 6), 0, shape === 'rect' ? r * 0.42 : r * 0.40);

  ctx.font = `600 ${Math.round(size * 0.058)}px ui-monospace, SFMono-Regular, Menlo, sans-serif`;
  ctx.fillText(dateStr, 0, shape === 'rect' ? r * 0.65 : r * 0.62);

  ctx.restore();

  // Authentic weathered hand-pressed rubber-ink texture (deterministic speckle grain)
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const grainCount = Math.round(size * 0.95);
  for (let i = 0; i < grainCount; i++) {
    const gx = rng() * size;
    const gy = rng() * size;
    const gr = 0.6 + rng() * (size * 0.009);
    ctx.globalAlpha = 0.18 + rng() * 0.38;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fill();
  }
  // Subtle dry-ink paper fiber lines
  ctx.lineWidth = Math.max(0.7, size * 0.005);
  for (let i = 0; i < 7; i++) {
    const x1 = rng() * size;
    const y1 = rng() * size;
    const len = size * (0.08 + rng() * 0.16);
    const ang = -0.3 + rng() * 0.6;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
    ctx.stroke();
  }
  ctx.restore();
}
