/**
 * 葱星漫步 · OnionWalk v2.5 — 2.5D Living Miniature Diorama Camera Engine
 *
 * Replaces procedural primitive geometry with our 6 museum-grade 2K Concept-4
 * tabletop miniature diorama artworks at 100% vibrant clarity, paired with:
 *  - FocusWalk-style smooth close-up camera-following pan/zoom (1.82x ↔ 1.0x ↔ 2.65x)
 *  - Smooth Catmull-Rom closed loop along real painted paths (breadcrumb-only vermilion trail)
 *  - Full-body illustrated 2.5D chibi traveler (6 hats × 6 coats × 10 Onion characters) & hopping buddy
 *  - Localized additive night window / lighthouse / lantern glow pools (zero dark murky veil)
 *  - 60fps atmospheric weather canvas (sunlit motes / rain / snow / aurora ribbons)
 */

import { COATS, TRAVELERS } from '../data/worldview.js';

const SVG_W = 1000;
const SVG_H = 562.5; // 16:9

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function normT(t) {
  return ((t % 1) + 1) % 1;
}

/**
 * Build a corner-filleted polyline with uniform arc-length parameterization.
 * Unlike Catmull-Rom, small quadratic corner fillets NEVER overshoot outside painted roads.
 */
function buildFilletedPolyline(coords, isClosed = false, samples = 480) {
  const n = coords.length;
  if (n < 2) {
    const p = coords[0] || { x: 50, y: 50 };
    return {
      points: [{ x: p.x, y: p.y, tx: 1, ty: 0 }],
      totalDist: 0,
      vertexArcTs: [0],
    };
  }

  const raw = [];
  const vertexRawIdx = new Array(n).fill(0);
  const segCount = isClosed ? n : n - 1;

  // Build dense corner-rounded raw polyline
  for (let i = 0; i < n; i++) {
    const cur = coords[i];
    const hasPrev = isClosed || i > 0;
    const hasNext = isClosed || i < n - 1;

    if (!hasPrev || !hasNext) {
      vertexRawIdx[i] = raw.length;
      raw.push({ x: cur.x, y: cur.y });
      continue;
    }

    const prev = coords[(i - 1 + n) % n];
    const next = coords[(i + 1) % n];
    const v1x = prev.x - cur.x;
    const v1y = prev.y - cur.y;
    const v2x = next.x - cur.x;
    const v2y = next.y - cur.y;
    const d1 = Math.hypot(v1x, v1y);
    const d2 = Math.hypot(v2x, v2y);

    if (d1 < 0.05 || d2 < 0.05) {
      vertexRawIdx[i] = raw.length;
      raw.push({ x: cur.x, y: cur.y });
      continue;
    }

    const dot = (v1x * v2x + v1y * v2y) / (d1 * d2);
    // Skip fillet on straight lines or 180-deg out-and-back reversals
    if (dot < -0.96 || dot > 0.92) {
      vertexRawIdx[i] = raw.length;
      raw.push({ x: cur.x, y: cur.y });
      continue;
    }

    const r = Math.min(1.15, d1 * 0.28, d2 * 0.28);
    const pIn = { x: cur.x + (v1x / d1) * r, y: cur.y + (v1y / d1) * r };
    const pOut = { x: cur.x + (v2x / d2) * r, y: cur.y + (v2y / d2) * r };
    const arcSteps = 5;
    for (let s = 0; s <= arcSteps; s++) {
      const t = s / arcSteps;
      const mt = 1 - t;
      if (s === Math.floor(arcSteps / 2)) vertexRawIdx[i] = raw.length;
      raw.push({
        x: mt * mt * pIn.x + 2 * mt * t * cur.x + t * t * pOut.x,
        y: mt * mt * pIn.y + 2 * mt * t * cur.y + t * t * pOut.y,
      });
    }
  }

  // Arc-length table
  const rawSegs = isClosed ? raw.length : raw.length - 1;
  const cum = [0];
  let total = 0;
  for (let i = 1; i <= rawSegs; i++) {
    const a = raw[i - 1];
    const b = raw[i % raw.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    cum.push(total);
  }

  const vertexArcTs = vertexRawIdx.map((ri) => (total > 0 ? cum[Math.min(ri, cum.length - 1)] / total : 0));
  if (isClosed) vertexArcTs[0] = 0;

  const out = [];
  let cursor = 0;
  const denom = isClosed ? samples : Math.max(1, samples - 1);
  for (let i = 0; i < samples; i++) {
    const target = (i / denom) * total;
    while (cursor < cum.length - 2 && cum[cursor + 1] < target) cursor++;
    const segLen = Math.max(1e-6, cum[cursor + 1] - cum[cursor]);
    const alpha = clamp((target - cum[cursor]) / segLen, 0, 1);
    const a = raw[cursor];
    const b = raw[(cursor + 1) % raw.length];
    out.push({
      x: a.x + (b.x - a.x) * alpha,
      y: a.y + (b.y - a.y) * alpha,
    });
  }

  // Smooth unit tangents
  for (let i = 0; i < samples; i++) {
    const prev = isClosed ? out[(i - 1 + samples) % samples] : out[Math.max(0, i - 1)];
    const next = isClosed ? out[(i + 1) % samples] : out[Math.min(samples - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    out[i].tx = dx / len;
    out[i].ty = dy / len;
  }

  return { points: out, totalDist: total, vertexArcTs, segCount };
}

function buildRoadNetwork(continent) {
  const rg = continent.roadGraph;
  if (!rg || !rg.nodes || !rg.tour?.length) {
    const coords = continent.stops.map((s) => ({ x: s.x, y: s.y }));
    const built = buildFilletedPolyline(coords, true, 480);
    return {
      points: built.points,
      totalDist: built.totalDist,
      stopArcTs: built.vertexArcTs,
      nodeTourTs: {},
      adj: new Map(),
      segments: [],
      nodes: {},
    };
  }

  const adj = new Map();
  const segments = [];
  const addUndirected = (u, v) => {
    const pu = rg.nodes[u];
    const pv = rg.nodes[v];
    if (!pu || !pv) return;
    const w = Math.hypot(pv[0] - pu[0], pv[1] - pu[1]);
    if (!adj.has(u)) adj.set(u, []);
    if (!adj.has(v)) adj.set(v, []);
    if (!adj.get(u).some((e) => e.to === v)) adj.get(u).push({ to: v, w });
    if (!adj.get(v).some((e) => e.to === u)) adj.get(v).push({ to: u, w });
    segments.push({ u, v, ax: pu[0], ay: pu[1], bx: pv[0], by: pv[1], len: w });
  };

  for (const chain of rg.edges || []) {
    for (let i = 0; i < chain.length - 1; i++) {
      addUndirected(chain[i], chain[i + 1]);
    }
  }

  const tourCoords = rg.tour.map((nid) => {
    const p = rg.nodes[nid] || [50, 50];
    return { x: p[0], y: p[1], nid };
  });
  const built = buildFilletedPolyline(tourCoords, true, 720);

  const nodeTourTs = {};
  rg.tour.forEach((nid, i) => {
    if (nodeTourTs[nid] === undefined) {
      nodeTourTs[nid] = built.vertexArcTs[i];
    }
  });

  const stopArcTs = continent.stops.map((stop, idx) => {
    if (stop.nodeId && nodeTourTs[stop.nodeId] !== undefined) {
      return nodeTourTs[stop.nodeId];
    }
    return idx / Math.max(1, continent.stops.length);
  });

  return {
    points: built.points,
    totalDist: built.totalDist,
    stopArcTs,
    nodeTourTs,
    adj,
    segments,
    nodes: rg.nodes,
  };
}

function renderHatSvg(hatId) {
  switch (hatId) {
    case 'cap':
      return `
        <path d="M14 23 C14 13, 34 13, 34 23 Z" fill="#2563eb" stroke="#1e3a8a" stroke-width="1.2"/>
        <path d="M26 22 L40 24.5 C39 27, 30 26.5, 25 25 Z" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="1"/>
        <circle cx="24" cy="14.5" r="2" fill="#facc15"/>
      `;
    case 'headphone':
      return `
        <path d="M12 29 C11 14, 37 14, 36 29" fill="none" stroke="#4f46e5" stroke-width="3.4" stroke-linecap="round"/>
        <rect x="9" y="24" width="5.5" height="9.5" rx="2.6" fill="#e0e7ff" stroke="#4f46e5" stroke-width="1.3"/>
        <rect x="33.5" y="24" width="5.5" height="9.5" rx="2.6" fill="#e0e7ff" stroke="#4f46e5" stroke-width="1.3"/>
      `;
    case 'wizard':
      return `
        <ellipse cx="24" cy="22.5" rx="14" ry="3.4" fill="#5b21b6" stroke="#3b0764" stroke-width="1.1"/>
        <path d="M15 22 L24 4 L33 22 Z" fill="#6d28d9" stroke="#3b0764" stroke-width="1.1"/>
        <path d="M16.5 19.5 Q24 21.5 31.5 19.5" fill="none" stroke="#facc15" stroke-width="2.2"/>
        <circle cx="24" cy="12" r="1.5" fill="#fde047"/>
      `;
    case 'winter':
      return `
        <path d="M13.5 23 C14 12, 34 12, 34.5 23 Z" fill="#e11d48" stroke="#881337" stroke-width="1.1"/>
        <rect x="12.5" y="20.5" width="23" height="4.2" rx="2" fill="#fff1f2" stroke="#fda4af" stroke-width="1"/>
        <circle cx="24" cy="11.5" r="3.8" fill="#ffffff" stroke="#fda4af" stroke-width="1"/>
      `;
    case 'helmet':
      return `
        <circle cx="24" cy="27" r="14.5" fill="rgba(186,230,253,0.34)" stroke="#38bdf8" stroke-width="1.7"/>
        <path d="M15 19 A11 11 0 0 1 25 14" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" opacity="0.85"/>
        <rect x="13" y="38" width="22" height="3.2" rx="1.6" fill="#64748b"/>
      `;
    case 'straw':
    default:
      return `
        <ellipse cx="24" cy="22.5" rx="16.5" ry="4.4" fill="#f2c968" stroke="#b57b16" stroke-width="1.2"/>
        <path d="M15.5 21.5 C16 13.5, 32 13.5, 32.5 21.5 Z" fill="#f7d682" stroke="#b57b16" stroke-width="1.1"/>
        <path d="M15.6 19.8 Q24 22 32.4 19.8" fill="none" stroke="#d64033" stroke-width="2.5"/>
      `;
  }
}

export function buildTravelerFigurineSvg({ traveler, hatId, coat, idSuffix = '' }) {
  const hair = traveler?.hair || '#5a3a22';
  const coatColor = coat?.color || '#7c6bff';
  const trimColor = coat?.trim || '#fde047';
  const hatSvg = renderHatSvg(hatId);
  const shadowId = `figShadow${idSuffix}`;

  return `
    <svg viewBox="0 0 48 64" width="48" height="64" class="chibi-svg" aria-hidden="true">
      <defs>
        <filter id="${shadowId}" x="-25%" y="-15%" width="150%" height="145%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.2" flood-color="#0f172a" flood-opacity="0.38"/>
        </filter>
      </defs>
      <!-- Ground soft shadow -->
      <ellipse cx="24" cy="59.5" rx="11.5" ry="4.2" fill="rgba(15, 23, 42, 0.34)"/>

      <g class="chibi-body-group" filter="url(#${shadowId})">
        <!-- Explorer backpack (behind shoulder) -->
        <rect x="9.5" y="37" width="8.5" height="12.5" rx="3.2" fill="#8b5a2b" stroke="#5c3a1a" stroke-width="1.1"/>
        <path d="M10.5 41.5 H17.2" stroke="#f5deb3" stroke-width="1.2"/>

        <!-- Animated walking legs -->
        <g class="leg-left">
          <rect x="18" y="48.5" width="4.4" height="8.2" rx="2.2" fill="#334155"/>
          <ellipse cx="20.4" cy="57.2" rx="3.3" ry="2.1" fill="#7c2d12"/>
        </g>
        <g class="leg-right">
          <rect x="25.6" y="48.5" width="4.4" height="8.2" rx="2.2" fill="#1e293b"/>
          <ellipse cx="28.2" cy="57.2" rx="3.3" ry="2.1" fill="#7c2d12"/>
        </g>

        <!-- Tailored coat -->
        <path d="M15 37.5 C15.5 34.5, 32.5 34.5, 33 37.5 L35.2 50.5 C31 52.4, 17 52.4, 12.8 50.5 Z"
              fill="${coatColor}" stroke="rgba(15,23,42,0.28)" stroke-width="1.1"/>
        <!-- Trim collar & front clasp -->
        <path d="M18.5 36.2 Q24 39.8 29.5 36.2" fill="none" stroke="${trimColor}" stroke-width="2.2" stroke-linecap="round"/>
        <circle cx="24" cy="43.5" r="1.4" fill="${trimColor}"/>

        <!-- Swinging hand -->
        <circle cx="33.5" cy="44.2" r="2.7" fill="#fde6d0" stroke="rgba(15,23,42,0.18)" stroke-width="0.9"/>

        <!-- Chibi Head -->
        <circle cx="24" cy="27.8" r="10.2" fill="#fde6d0" stroke="rgba(15,23,42,0.16)" stroke-width="1"/>
        <!-- Hair fringe -->
        <path d="M14 26.8 C14.4 17.8, 33.6 17.8, 34 26.8 C30.8 22.8, 17.2 22.8, 14 26.8 Z" fill="${hair}"/>
        <!-- Cute face -->
        <circle cx="20.8" cy="28.6" r="1.45" fill="#1e293b"/>
        <circle cx="27.4" cy="28.6" r="1.45" fill="#1e293b"/>
        <circle cx="18.2" cy="31.2" r="1.9" fill="#fda4af" opacity="0.72"/>
        <circle cx="30" cy="31.2" r="1.9" fill="#fda4af" opacity="0.72"/>
        <path d="M22.2 32.2 Q24.2 34 26.2 32.2" fill="none" stroke="#9a3412" stroke-width="1.35" stroke-linecap="round"/>

        <!-- 2.5D Hat -->
        ${hatSvg}
      </g>
    </svg>
  `;
}

export function buildBuddyFigurineSvg(buddyId, idSuffix = '') {
  switch (buddyId) {
    case 'chen': {
      const orbId = `chenOrb${idSuffix}`;
      return `
        <svg viewBox="0 0 36 36" width="32" height="32" class="buddy-svg" aria-hidden="true">
          <defs>
            <radialGradient id="${orbId}" cx="40%" cy="35%" r="60%">
              <stop offset="0%" stop-color="#ffffff"/>
              <stop offset="45%" stop-color="#fde047"/>
              <stop offset="100%" stop-color="#38bdf8"/>
            </radialGradient>
          </defs>
          <ellipse cx="18" cy="32" rx="7" ry="2.2" fill="rgba(56,189,248,0.32)"/>
          <circle cx="18" cy="17" r="10.5" fill="rgba(125,211,252,0.28)"/>
          <circle cx="18" cy="17" r="7.2" fill="url(#${orbId})" stroke="#ffffff" stroke-width="1.4"/>
          <circle cx="15.8" cy="16.4" r="1.1" fill="#0f172a"/>
          <circle cx="20.2" cy="16.4" r="1.1" fill="#0f172a"/>
          <ellipse cx="18" cy="17" rx="12.5" ry="4.2" fill="none" stroke="#fde047" stroke-width="1.2" transform="rotate(-18 18 17)"/>
        </svg>
      `;
    }
    case 'daidainiao':
      return `
        <svg viewBox="0 0 36 36" width="32" height="32" class="buddy-svg" aria-hidden="true">
          <ellipse cx="18" cy="32" rx="7.5" ry="2.4" fill="rgba(15,23,42,0.3)"/>
          <path d="M18 8 L28 28 Q18 31 8 28 Z" fill="#38bdf8" stroke="#0369a1" stroke-width="1.2"/>
          <ellipse cx="18" cy="23.5" rx="6.2" ry="5" fill="#e0f2fe"/>
          <circle cx="15.2" cy="18.2" r="1.3" fill="#0f172a"/>
          <circle cx="20.8" cy="18.2" r="1.3" fill="#0f172a"/>
          <polygon points="18,19.5 16,22.2 20,22.2" fill="#f97316"/>
        </svg>
      `;
    case 'suruishu':
      return `
        <svg viewBox="0 0 36 36" width="32" height="32" class="buddy-svg" aria-hidden="true">
          <ellipse cx="18" cy="32" rx="7.5" ry="2.4" fill="rgba(15,23,42,0.3)"/>
          <path d="M8 26 C3 19, 8 10, 14 14" fill="none" stroke="#c2783a" stroke-width="4.2" stroke-linecap="round"/>
          <ellipse cx="19.5" cy="23" rx="7" ry="6.2" fill="#d99052" stroke="#854d0e" stroke-width="1.1"/>
          <circle cx="21" cy="15.5" r="5.5" fill="#e3a063" stroke="#854d0e" stroke-width="1"/>
          <circle cx="17.8" cy="10.5" r="2.2" fill="#d99052"/>
          <circle cx="23.5" cy="10.5" r="2.2" fill="#d99052"/>
          <circle cx="22.8" cy="15.2" r="1.2" fill="#0f172a"/>
        </svg>
      `;
    case 'bandi':
      return `
        <svg viewBox="0 0 36 36" width="32" height="32" class="buddy-svg" aria-hidden="true">
          <ellipse cx="18" cy="32" rx="8" ry="2.5" fill="rgba(15,23,42,0.3)"/>
          <ellipse cx="17.5" cy="24" rx="7.5" ry="5.5" fill="#c68b59" stroke="#78350f" stroke-width="1"/>
          <circle cx="21" cy="15" r="5.2" fill="#d49b6a" stroke="#78350f" stroke-width="1"/>
          <ellipse cx="14.5" cy="12.5" rx="3.4" ry="1.8" fill="#d49b6a" transform="rotate(-25 14.5 12.5)"/>
          <ellipse cx="26.5" cy="12.5" rx="3.4" ry="1.8" fill="#d49b6a" transform="rotate(25 26.5 12.5)"/>
          <circle cx="22.5" cy="14.8" r="1.15" fill="#0f172a"/>
          <circle cx="15" cy="23" r="1.2" fill="#fef3c7"/>
          <circle cx="18" cy="25" r="1.2" fill="#fef3c7"/>
        </svg>
      `;
    case 'bunini':
    default:
      return `
        <svg viewBox="0 0 36 36" width="32" height="32" class="buddy-svg" aria-hidden="true">
          <ellipse cx="18" cy="32" rx="7.5" ry="2.4" fill="rgba(15,23,42,0.32)"/>
          <!-- Long bunny ears -->
          <ellipse cx="14.2" cy="10.5" rx="2.6" ry="6.2" fill="#ffffff" stroke="#cbd5e1" stroke-width="1" transform="rotate(-10 14.2 10.5)"/>
          <ellipse cx="21.8" cy="10.5" rx="2.6" ry="6.2" fill="#ffffff" stroke="#cbd5e1" stroke-width="1" transform="rotate(10 21.8 10.5)"/>
          <ellipse cx="14.2" cy="10.8" rx="1.2" ry="3.8" fill="#fbcfe8" transform="rotate(-10 14.2 10.8)"/>
          <ellipse cx="21.8" cy="10.8" rx="1.2" ry="3.8" fill="#fbcfe8" transform="rotate(10 21.8 10.8)"/>
          <!-- Plump white body + head -->
          <ellipse cx="18" cy="25.5" rx="7.2" ry="5.6" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
          <circle cx="18" cy="19.2" r="6.2" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
          <!-- Flower crown -->
          <circle cx="15" cy="14.2" r="1.8" fill="#f472b6"/>
          <circle cx="18" cy="13.5" r="2" fill="#fde047"/>
          <circle cx="21" cy="14.2" r="1.8" fill="#34d399"/>
          <!-- Eyes & rosy cheeks -->
          <circle cx="15.8" cy="19.5" r="1.15" fill="#1e293b"/>
          <circle cx="20.2" cy="19.5" r="1.15" fill="#1e293b"/>
          <circle cx="14.1" cy="21" r="1.4" fill="#fda4af" opacity="0.75"/>
          <circle cx="21.9" cy="21" r="1.4" fill="#fda4af" opacity="0.75"/>
        </svg>
      `;
  }
}

function buildNpcStandeeSvg(enc) {
  const isHuman = /^(名师|教工|稀有彩蛋|隐藏彩蛋)/.test(enc.category || '');
  const coat = enc.coatColor || '#3b82f6';
  if (isHuman) {
    return `
      <svg viewBox="0 0 36 48" width="34" height="45" class="npc-standee-svg" aria-hidden="true">
        <ellipse cx="18" cy="44.2" rx="9" ry="3.2" fill="rgba(15,23,42,0.34)"/>
        <ellipse cx="18" cy="42.5" rx="7.2" ry="2.2" fill="#e7d9bf" stroke="#b59e7a" stroke-width="0.9"/>
        <g class="npc-idle-bob">
          <rect x="13.5" y="34" width="3.4" height="7" rx="1.6" fill="#334155"/>
          <rect x="19.1" y="34" width="3.4" height="7" rx="1.6" fill="#1e293b"/>
          <path d="M11.2 26.5 C11.8 24, 24.2 24, 24.8 26.5 L26.5 36.2 C23 37.6, 13 37.6, 9.5 36.2 Z"
                fill="${coat}" stroke="rgba(255,255,255,0.65)" stroke-width="1"/>
          <path d="M14.2 25.5 Q18 28.4 21.8 25.5" fill="none" stroke="#fef3c7" stroke-width="1.6" stroke-linecap="round"/>
          <circle cx="18" cy="18.2" r="7.5" fill="#fde6d0" stroke="rgba(15,23,42,0.18)" stroke-width="0.9"/>
          <path d="M10.8 17.5 C11 10.5, 25 10.5, 25.2 17.5 C22.5 14.5, 13.5 14.5, 10.8 17.5 Z" fill="#2c2538"/>
          <circle cx="15.6" cy="18.8" r="1.1" fill="#1e293b"/>
          <circle cx="20.4" cy="18.8" r="1.1" fill="#1e293b"/>
          <circle cx="13.6" cy="20.6" r="1.4" fill="#fda4af" opacity="0.65"/>
          <circle cx="22.4" cy="20.6" r="1.4" fill="#fda4af" opacity="0.65"/>
          <path d="M16.5 21.4 Q18 22.8 19.5 21.4" fill="none" stroke="#9a3412" stroke-width="1.1" stroke-linecap="round"/>
          <circle cx="27.5" cy="12" r="5.2" fill="rgba(255,252,245,0.94)" stroke="${coat}" stroke-width="1.1"/>
          <text x="27.5" y="14.7" font-size="7.2" text-anchor="middle">${enc.icon || '✦'}</text>
        </g>
      </svg>
    `;
  }
  // Miniature species / local specialty wooden token standee
  return `
    <svg viewBox="0 0 36 42" width="32" height="38" class="npc-standee-svg" aria-hidden="true">
      <ellipse cx="18" cy="38.2" rx="9.5" ry="3.2" fill="rgba(15,23,42,0.32)"/>
      <ellipse cx="18" cy="36.2" rx="7.6" ry="2.4" fill="#dfc9a3" stroke="#9c7e52" stroke-width="1"/>
      <g class="npc-idle-bob">
        <rect x="8" y="11" width="20" height="22" rx="7" fill="#fffdf7" stroke="${coat}" stroke-width="1.6"/>
        <text x="18" y="26.5" font-size="13.5" text-anchor="middle">${enc.icon || '✦'}</text>
      </g>
    </svg>
  `;
}

export class OnionDiorama25D {
  constructor(viewportEl, weatherCanvas) {
    this.viewport = viewportEl;
    this.weatherCanvas = weatherCanvas;
    this.weatherCtx = weatherCanvas.getContext('2d');

    this.continent = null;
    this.spline = [];
    this.stopArcTs = [];
    this.startStopIdx = 0;
    this.encounters = [];
    this.activeNpcs = [];
    this.onSelectNpc = null;

    this.progress = 0;
    this.sessionStartProgress = 0;
    this.isWalking = false;

    this.travelerCfg = {
      travelerId: 'goudan',
      hatId: 'straw',
      coatId: 'violet',
      buddyId: 'bunini',
    };

    this.atmos = {
      hour: 14.5,
      season: 'spring',
      weather: 'clear',
    };

    // Camera state in 0..100% diorama coordinates
    this.cameraMode = 'follow'; // 'follow' | 'island'
    this.pannedAway = false;
    this.scale = 1.82;
    this.targetScale = 1.82;
    this.camX = 30;
    this.camY = 30;
    this.targetCamX = 30;
    this.targetCamY = 30;

    // Computed transform values for current frame
    this.baseW = 1600;
    this.baseH = 900;
    this.tx = 0;
    this.ty = 0;

    // Traveler current world coordinates (0..100)
    this.travelerPos = { x: 24.8, y: 29.5 };
    this.facingLeft = false;
    this.walkPhase = 0;

    // Road graph & 60fps guided Free-Walk navigation state
    this.roadNet = null;
    this.guidedWalk = null;
    this.guidedPaused = false;
    this.customTrailPts = [];

    // Interaction pointers
    this.pointers = new Map();
    this.dragMoved = false;
    this.lastPinchDist = 0;

    // Weather particles
    this.particles = [];
    this.onFrameOverlay = null;
    this._raf = null;
    this._lastTs = performance.now();

    this._buildDom();
    this._bindInteractions();
    this._onResize();
    window.addEventListener('resize', () => this._onResize());
    this._initParticles();
    this._loop(performance.now());
  }

  _buildDom() {
    this.viewport.innerHTML = '';

    this.stage = document.createElement('div');
    this.stage.className = 'diorama-stage';

    this.bgImg = document.createElement('img');
    this.bgImg.className = 'diorama-art-img';
    this.bgImg.alt = '洋葱星球 2K 微缩沙盘';
    this.bgImg.draggable = false;

    // Ultra-subtle sunlit cloud-drift micro-ambience (daytime only, zero dimming)
    this.sunDriftLayer = document.createElement('div');
    this.sunDriftLayer.className = 'diorama-sun-drift';

    this.nightGlowLayer = document.createElement('div');
    this.nightGlowLayer.className = 'diorama-night-glow';

    // Ground-only walked breadcrumb SVG (NO full-island dashed line!)
    this.trailSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.trailSvg.setAttribute('viewBox', `0 0 ${SVG_W} ${SVG_H}`);
    this.trailSvg.setAttribute('preserveAspectRatio', 'none');
    this.trailSvg.classList.add('diorama-trail-svg');
    this.trailSvg.innerHTML = `
      <path id="walkTrailHalo" fill="none" stroke="rgba(255,248,231,0.78)" stroke-width="6.2" stroke-linecap="round" stroke-linejoin="round"/>
      <path id="walkTrailCore" fill="none" stroke="#e04638" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"/>
      <circle id="walkStartDot" r="4.5" fill="#ffffff" stroke="#e04638" stroke-width="2.2" opacity="0"/>
      <circle id="walkTargetRing" r="7.5" fill="rgba(224,70,56,0.18)" stroke="#e04638" stroke-width="2" opacity="0"/>
    `;
    this.trailHalo = this.trailSvg.querySelector('#walkTrailHalo');
    this.trailCore = this.trailSvg.querySelector('#walkTrailCore');
    this.walkStartDot = this.trailSvg.querySelector('#walkStartDot');
    this.walkTargetRing = this.trailSvg.querySelector('#walkTargetRing');

    // 2.5D Roadside Teacher & Species Miniature Standees
    this.npcLayer = document.createElement('div');
    this.npcLayer.className = 'diorama-npc-layer';

    // Hopping Buddy & 2.5D Chibi Traveler Sprites
    this.buddyEl = document.createElement('div');
    this.buddyEl.className = 'diorama-buddy';

    this.travelerEl = document.createElement('div');
    this.travelerEl.className = 'diorama-traveler';

    this.stage.appendChild(this.bgImg);
    this.stage.appendChild(this.sunDriftLayer);
    this.stage.appendChild(this.nightGlowLayer);
    this.stage.appendChild(this.trailSvg);
    this.stage.appendChild(this.npcLayer);
    this.stage.appendChild(this.buddyEl);
    this.stage.appendChild(this.travelerEl);
    this.viewport.appendChild(this.stage);

    // Subtle atmospheric sky wash (only visible at dusk/night, 0 opacity in day!)
    this.skyWash = document.createElement('div');
    this.skyWash.className = 'diorama-sky-wash';
    this.viewport.appendChild(this.skyWash);
  }

  _bindInteractions() {
    const vp = this.viewport;

    vp.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      vp.setPointerCapture?.(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.dragMoved = false;
      if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    });

    vp.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const prev = this.pointers.get(e.pointerId);
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1) {
        if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5) this.dragMoved = true;
        if (this.dragMoved) {
          this.targetCamX -= (dx / (this.baseW * this.scale)) * 100;
          this.targetCamY -= (dy / (this.baseH * this.scale)) * 100;
          this.targetCamX = clamp(this.targetCamX, 5, 95);
          this.targetCamY = clamp(this.targetCamY, 5, 95);
          this.pannedAway = true;
        }
      } else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.lastPinchDist > 0) {
          const factor = dist / this.lastPinchDist;
          this.targetScale = clamp(this.targetScale * factor, 1.0, 2.65);
          this.pannedAway = true;
        }
        this.lastPinchDist = dist;
      }
    });

    const release = (e) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.lastPinchDist = 0;
    };
    vp.addEventListener('pointerup', release);
    vp.addEventListener('pointercancel', release);

    vp.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.1 : 0.91;
        this.targetScale = clamp(this.targetScale * factor, 1.0, 2.65);
        this.pannedAway = true;
      },
      { passive: false }
    );
  }

  _onResize() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const aspect = 16 / 9;

    // Cover calculation so 1.0x fills screen with zero black bars
    if (vw / vh >= aspect) {
      this.baseW = vw;
      this.baseH = vw / aspect;
    } else {
      this.baseH = vh;
      this.baseW = vh * aspect;
    }

    this.stage.style.width = `${this.baseW}px`;
    this.stage.style.height = `${this.baseH}px`;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.weatherCanvas.width = vw * dpr;
    this.weatherCanvas.height = vh * dpr;
    this.weatherCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _getFollowScale() {
    return window.innerWidth < 768 ? 1.55 : 1.82;
  }

  /* ---------------- Public API (Drop-in for app.js) ---------------- */

  loadContinent(continent, { progress = 0, sessionStartProgress = 0, travelerCfg, encounters = [] }) {
    this.continent = continent;
    this.encounters = encounters;
    this.cancelGuidedWalk();
    this.customTrailPts = [];
    this.roadNet = buildRoadNetwork(continent);
    this.spline = this.roadNet.points;
    this.stopArcTs = this.roadNet.stopArcTs;
    this.startStopIdx = 0;
    this.bgImg.src = continent.image;

    if (travelerCfg) {
      this.travelerCfg = { ...this.travelerCfg, ...travelerCfg };
    }
    this._renderSprites();
    this._buildNightGlowPools();

    this.progress = normT(progress);
    this.sessionStartProgress = normT(sessionStartProgress);
    this.isWalking = false;

    this._refreshVisibleNpcs();
    this._updateTravelerAndTrail(true);
    this.applyAtmosphereVisuals();
  }

  screenToDioramaPct(clientX, clientY) {
    return {
      x: ((clientX - this.tx) / Math.max(1, this.baseW * this.scale)) * 100,
      y: ((clientY - this.ty) / Math.max(1, this.baseH * this.scale)) * 100,
    };
  }

  _projectPointToRoad(px, py) {
    const segs = this.roadNet?.segments || [];
    if (!segs.length) return null;
    let best = null;
    let bestD = Infinity;
    for (const seg of segs) {
      const vx = seg.bx - seg.ax;
      const vy = seg.by - seg.ay;
      const lenSq = vx * vx + vy * vy || 1e-6;
      const t = clamp(((px - seg.ax) * vx + (py - seg.ay) * vy) / lenSq, 0, 1);
      const qx = seg.ax + vx * t;
      const qy = seg.ay + vy * t;
      const d = Math.hypot(px - qx, py - qy);
      if (d < bestD) {
        bestD = d;
        best = {
          projX: qx,
          projY: qy,
          u: seg.u,
          v: seg.v,
          distToRoad: d,
          distToU: Math.hypot(qx - seg.ax, qy - seg.ay),
          distToV: Math.hypot(qx - seg.bx, qy - seg.by),
        };
      }
    }
    return best;
  }

  _dijkstra(startMap, goalSet) {
    const adj = this.roadNet?.adj;
    if (!adj) return null;
    const dist = new Map();
    const prev = new Map();
    const visited = new Set();

    for (const [nid, d] of Object.entries(startMap)) {
      dist.set(nid, d);
    }

    while (true) {
      let bestNode = null;
      let bestVal = Infinity;
      for (const [nid, d] of dist.entries()) {
        if (!visited.has(nid) && d < bestVal) {
          bestVal = d;
          bestNode = nid;
        }
      }
      if (!bestNode) break;
      visited.add(bestNode);

      for (const edge of adj.get(bestNode) || []) {
        const nd = bestVal + edge.w;
        if (nd < (dist.get(edge.to) ?? Infinity)) {
          dist.set(edge.to, nd);
          prev.set(edge.to, bestNode);
        }
      }
    }

    let bestGoal = null;
    let bestTotal = Infinity;
    for (const [gnid, extra] of Object.entries(goalSet)) {
      const total = (dist.get(gnid) ?? Infinity) + extra;
      if (total < bestTotal) {
        bestTotal = total;
        bestGoal = gnid;
      }
    }
    if (!bestGoal || !Number.isFinite(bestTotal)) return null;

    const chain = [];
    let cur = bestGoal;
    while (cur !== undefined) {
      chain.push(cur);
      cur = prev.get(cur);
    }
    chain.reverse();
    return { chain, totalCost: bestTotal };
  }

  _shortestPathCoords(fromPos, target) {
    const nodes = this.roadNet?.nodes || {};
    const startProj = this._projectPointToRoad(fromPos.x, fromPos.y);
    if (!startProj) return null;

    let endProj = null;
    let targetNodeId = null;
    if (target.nodeId && nodes[target.nodeId]) {
      targetNodeId = target.nodeId;
      const [tx, ty] = nodes[targetNodeId];
      endProj = { projX: tx, projY: ty, u: targetNodeId, v: targetNodeId, distToU: 0, distToV: 0, distToRoad: 0 };
    } else {
      endProj = this._projectPointToRoad(target.x, target.y);
      if (!endProj) return null;
    }

    // Same road segment direct walk
    if (
      !targetNodeId &&
      ((startProj.u === endProj.u && startProj.v === endProj.v) ||
        (startProj.u === endProj.v && startProj.v === endProj.u))
    ) {
      return {
        coords: [
          { x: startProj.projX, y: startProj.projY },
          { x: endProj.projX, y: endProj.projY },
        ],
        targetPos: { x: endProj.projX, y: endProj.projY },
        targetNodeId: endProj.distToU <= endProj.distToV ? endProj.u : endProj.v,
        distToRoad: endProj.distToRoad,
      };
    }

    const startMap = { [startProj.u]: startProj.distToU };
    if (startProj.v !== startProj.u) startMap[startProj.v] = startProj.distToV;

    const goalSet = targetNodeId
      ? { [targetNodeId]: 0 }
      : { [endProj.u]: endProj.distToU, [endProj.v]: endProj.distToV };

    const res = this._dijkstra(startMap, goalSet);
    if (!res || !res.chain.length) return null;

    const coords = [{ x: startProj.projX, y: startProj.projY }];
    for (const nid of res.chain) {
      const p = nodes[nid];
      if (!p) continue;
      const last = coords[coords.length - 1];
      if (Math.hypot(p[0] - last.x, p[1] - last.y) > 0.25) {
        coords.push({ x: p[0], y: p[1] });
      }
    }
    const last = coords[coords.length - 1];
    if (Math.hypot(endProj.projX - last.x, endProj.projY - last.y) > 0.25) {
      coords.push({ x: endProj.projX, y: endProj.projY });
    }

    return {
      coords,
      targetPos: { x: endProj.projX, y: endProj.projY },
      targetNodeId: targetNodeId || res.chain[res.chain.length - 1],
      distToRoad: endProj.distToRoad,
    };
  }

  _startGuidedWalkFromPath(pathInfo, { targetStopIdx = -1, keepTrail = false, onProgress = null, onArrive = null } = {}) {
    if (!pathInfo || pathInfo.coords.length < 2) {
      const tourT =
        targetStopIdx >= 0 && targetStopIdx < this.stopArcTs.length
          ? this.stopArcTs[targetStopIdx]
          : this.roadNet?.nodeTourTs?.[pathInfo?.targetNodeId] ?? this.progress;
      onArrive?.({ stopIdx: targetStopIdx, tourT, pos: this.travelerPos });
      return true;
    }

    const built = buildFilletedPolyline(pathInfo.coords, false, Math.max(80, Math.min(320, Math.round(pathInfo.coords.length * 14))));
    if (built.totalDist < 0.3) {
      const tourT =
        targetStopIdx >= 0 && targetStopIdx < this.stopArcTs.length
          ? this.stopArcTs[targetStopIdx]
          : this.roadNet?.nodeTourTs?.[pathInfo.targetNodeId] ?? this.progress;
      onArrive?.({ stopIdx: targetStopIdx, tourT, pos: pathInfo.targetPos });
      return true;
    }

    if (!keepTrail || !this.customTrailPts.length) {
      this.customTrailPts = [{ x: this.travelerPos.x, y: this.travelerPos.y }];
    }

    // Pleasant visible speed: ~13.5..18 %/sec so cross-island walks take ~4-6s
    const speed = clamp(built.totalDist / 3.8, 10.5, 19.5);
    const tourT =
      targetStopIdx >= 0 && targetStopIdx < this.stopArcTs.length
        ? this.stopArcTs[targetStopIdx]
        : this.roadNet?.nodeTourTs?.[pathInfo.targetNodeId] ?? this.progress;

    this.guidedPaused = false;
    this.guidedWalk = {
      pts: built.points,
      totalDist: built.totalDist,
      traveled: 0,
      speed,
      targetPos: pathInfo.targetPos,
      targetStopIdx,
      tourT,
      onProgress,
      onArrive,
    };
    this.isWalking = true;
    this.walkTargetRing.setAttribute('cx', ((pathInfo.targetPos.x / 100) * SVG_W).toFixed(1));
    this.walkTargetRing.setAttribute('cy', ((pathInfo.targetPos.y / 100) * SVG_H).toFixed(1));
    this.walkTargetRing.setAttribute('opacity', '1');
    return true;
  }

  walkToStop(stopIdx, opts = {}) {
    const stop = this.continent?.stops?.[stopIdx];
    if (!stop) return false;
    const pathInfo = this._shortestPathCoords(this.travelerPos, {
      nodeId: stop.nodeId,
      x: stop.x,
      y: stop.y,
    });
    if (!pathInfo) return false;
    return this._startGuidedWalkFromPath(pathInfo, { ...opts, targetStopIdx: stopIdx });
  }

  walkToRoadNear(xPct, yPct, opts = {}) {
    const maxSnapDist = opts.maxSnapDist ?? 11;
    const pathInfo = this._shortestPathCoords(this.travelerPos, { x: xPct, y: yPct });
    if (!pathInfo || pathInfo.distToRoad > maxSnapDist) return false;
    // Detect if clicked spot is right next to a landmark stop
    let nearStopIdx = -1;
    let bestStopD = 4.5;
    (this.continent?.stops || []).forEach((s, idx) => {
      const d = Math.hypot(s.x - pathInfo.targetPos.x, s.y - pathInfo.targetPos.y);
      if (d < bestStopD) {
        bestStopD = d;
        nearStopIdx = idx;
      }
    });
    return this._startGuidedWalkFromPath(pathInfo, { ...opts, targetStopIdx: nearStopIdx });
  }

  isGuidedWalking() {
    return Boolean(this.guidedWalk);
  }

  setGuidedPaused(paused) {
    this.guidedPaused = Boolean(paused);
    if (this.guidedWalk) {
      this.isWalking = !this.guidedPaused;
      this.travelerEl.classList.toggle('walking', this.isWalking);
      this.buddyEl.classList.toggle('walking', this.isWalking);
    }
  }

  cancelGuidedWalk() {
    this.guidedWalk = null;
    this.guidedPaused = false;
    if (this.walkTargetRing) this.walkTargetRing.setAttribute('opacity', '0');
  }

  clearCustomTrail() {
    this.customTrailPts = [];
  }

  _drawCustomTrail() {
    const pts = this.customTrailPts;
    if (pts.length < 2) {
      this.trailHalo.setAttribute('d', '');
      this.trailCore.setAttribute('d', '');
      this.walkStartDot.setAttribute('opacity', '0');
      return;
    }
    let d = '';
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < pts.length; i++) {
      const px = (pts[i].x / 100) * SVG_W;
      const py = (pts[i].y / 100) * SVG_H;
      if (i === 0) {
        d = `M ${px.toFixed(1)} ${py.toFixed(1)}`;
        sx = px;
        sy = py;
      } else {
        d += ` L ${px.toFixed(1)} ${py.toFixed(1)}`;
      }
    }
    this.trailHalo.setAttribute('d', d);
    this.trailCore.setAttribute('d', d);
    this.walkStartDot.setAttribute('cx', sx.toFixed(1));
    this.walkStartDot.setAttribute('cy', sy.toFixed(1));
    this.walkStartDot.setAttribute('opacity', '1');
  }

  _stepGuidedWalk(dt) {
    const gw = this.guidedWalk;
    if (!gw || this.guidedPaused) return;
    const prevTraveled = gw.traveled;
    gw.traveled = Math.min(gw.totalDist, gw.traveled + gw.speed * dt);
    const deltaUnits = gw.traveled - prevTraveled;

    const u = gw.totalDist > 0 ? clamp(gw.traveled / gw.totalDist, 0, 1) : 1;
    const idx = Math.min(gw.pts.length - 1, Math.floor(u * (gw.pts.length - 1)));
    const pt = gw.pts[idx];

    this.travelerPos = { x: pt.x, y: pt.y };
    if (Math.abs(pt.tx) > 0.08) this.facingLeft = pt.tx < 0;

    // Buddy trails ~2.2 units behind along guided path
    const buddyIdx = Math.max(0, idx - Math.round((2.2 / Math.max(1, gw.totalDist)) * (gw.pts.length - 1)));
    const bPt = gw.pts[buddyIdx];

    this.travelerEl.style.left = `${pt.x}%`;
    this.travelerEl.style.top = `${pt.y}%`;
    this.buddyEl.style.left = `${bPt.x}%`;
    this.buddyEl.style.top = `${bPt.y}%`;
    this.travelerEl.classList.add('walking');
    this.buddyEl.classList.add('walking');
    this.travelerEl.classList.toggle('face-left', this.facingLeft);
    this.buddyEl.classList.toggle('face-left', this.facingLeft);

    const lastTrail = this.customTrailPts[this.customTrailPts.length - 1];
    if (!lastTrail || Math.hypot(pt.x - lastTrail.x, pt.y - lastTrail.y) > 0.55) {
      this.customTrailPts.push({ x: pt.x, y: pt.y });
      if (this.customTrailPts.length > 260) this.customTrailPts.shift();
      this._drawCustomTrail();
    }

    if (this.cameraMode === 'follow' && !this.pannedAway) {
      this.targetCamX = pt.x;
      this.targetCamY = pt.y;
    }

    if (deltaUnits > 0 && gw.onProgress) {
      gw.onProgress(deltaUnits);
    }

    if (gw.traveled >= gw.totalDist) {
      const done = gw;
      this.guidedWalk = null;
      this.isWalking = false;
      this.travelerEl.classList.remove('walking');
      this.buddyEl.classList.remove('walking');
      this.walkTargetRing.setAttribute('opacity', '0');
      this.progress = normT(done.tourT);
      done.onArrive?.({ stopIdx: done.targetStopIdx, tourT: done.tourT, pos: this.travelerPos });
    }
  }

  getStopArcTs() {
    return this.stopArcTs.slice();
  }

  getNearestStopIndex(t) {
    if (!this.stopArcTs.length) return 0;
    const nt = normT(t);
    let bestIdx = 0;
    let bestDist = 99;
    this.stopArcTs.forEach((st, i) => {
      const raw = Math.abs(nt - st);
      const d = Math.min(raw, 1 - raw);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    });
    return bestIdx;
  }

  setSegmentMeta({ startStopIdx = 0 } = {}) {
    this.startStopIdx = startStopIdx;
  }

  updateWardrobe(travelerCfg) {
    this.travelerCfg = { ...this.travelerCfg, ...travelerCfg };
    this._renderSprites();
  }

  updateAtmosphere({ hour, season, weather }) {
    const weatherChanged = weather !== this.atmos.weather;
    this.atmos = { hour, season, weather };
    this.applyAtmosphereVisuals();
    this._refreshVisibleNpcs();
    if (weatherChanged) this._initParticles();
  }

  setTravelerProgress(progress, sessionStartProgress, isWalking) {
    if (this.guidedWalk) return;
    this.progress = normT(progress);
    this.sessionStartProgress = normT(sessionStartProgress);
    this.isWalking = isWalking;
    this._updateTravelerAndTrail(false);
  }

  getTravelerPosition() {
    return { x: this.travelerPos.x, y: this.travelerPos.y };
  }

  setCameraMode(mode) {
    this.cameraMode = mode;
    this.pannedAway = false;
    if (mode === 'island') {
      this.targetScale = 1.0;
      this.targetCamX = 50;
      this.targetCamY = 50;
    } else {
      this.targetScale = this._getFollowScale();
      this.targetCamX = this.travelerPos.x;
      this.targetCamY = this.travelerPos.y;
    }
  }

  snapCameraToTraveler() {
    this.pannedAway = false;
    this.cameraMode = 'follow';
    this.targetScale = this._getFollowScale();
    this.targetCamX = this.travelerPos.x;
    this.targetCamY = this.travelerPos.y;
  }

  /* ---------------- Sprites, Trail & Night Glows ---------------- */

  _renderSprites() {
    const traveler = TRAVELERS.find((t) => t.id === this.travelerCfg.travelerId) || TRAVELERS[0];
    const coat = COATS.find((c) => c.id === this.travelerCfg.coatId) || COATS[0];
    this.travelerEl.innerHTML = buildTravelerFigurineSvg({
      traveler,
      hatId: this.travelerCfg.hatId,
      coat,
    });
    this.buddyEl.innerHTML = buildBuddyFigurineSvg(this.travelerCfg.buddyId);
  }

  _buildNightGlowPools() {
    this.nightGlowLayer.innerHTML = '';
    const lights = this.continent?.lights || [];
    lights.forEach((l, idx) => {
      const pool = document.createElement('div');
      pool.className = 'night-glow-pool';
      pool.style.left = `${l.x}%`;
      pool.style.top = `${l.y}%`;
      const sizePct = (l.radius || 12) * 1.65;
      pool.style.width = `${sizePct}%`;
      pool.style.aspectRatio = '1 / 1';
      pool.style.background = `radial-gradient(circle, ${l.color}e6 0%, ${l.color}70 32%, ${l.color}18 62%, transparent 76%)`;
      pool.style.animationDelay = `${(idx * 0.7) % 3.2}s`;
      this.nightGlowLayer.appendChild(pool);
    });
  }

  applyAtmosphereVisuals() {
    const { hour, season, weather } = this.atmos;
    const isNight = hour >= 19.5 || hour < 5.5;
    const isDusk = (hour >= 17 && hour < 19.5) || (hour >= 5.5 && hour < 7.0);

    // Smooth night intensity 0..1
    let nightFactor = 0;
    if (isNight) {
      nightFactor = 1;
    } else if (hour >= 17 && hour < 19.5) {
      nightFactor = (hour - 17) / 2.5;
    } else if (hour >= 5.5 && hour < 7.0) {
      nightFactor = 1 - (hour - 5.5) / 1.5;
    }

    // Preserve 100% pure crisp vibrant 2K artwork in daytime!
    let filterStr = '';
    if (nightFactor > 0.05) {
      const bright = (1 - 0.44 * nightFactor).toFixed(2);
      const sat = (1 + 0.14 * nightFactor).toFixed(2);
      const contrast = (1 + 0.08 * nightFactor).toFixed(2);
      const hue = (-14 * nightFactor).toFixed(1);
      filterStr = `brightness(${bright}) saturate(${sat}) contrast(${contrast}) hue-rotate(${hue}deg)`;
    } else {
      // Subtle seasonal polish while keeping 100% vibrancy
      if (season === 'autumn') filterStr = 'saturate(1.08) sepia(0.06)';
      else if (season === 'winter') filterStr = 'brightness(1.02) saturate(0.95) hue-rotate(-5deg)';
      else if (season === 'summer') filterStr = 'saturate(1.05) contrast(1.02)';
      else filterStr = 'none';
    }

    if (weather === 'rain' && nightFactor < 0.5) {
      filterStr = `${filterStr === 'none' ? '' : filterStr} brightness(0.93) saturate(0.94)`.trim();
    }

    this.bgImg.style.filter = filterStr;
    this.nightGlowLayer.style.opacity = String(clamp(nightFactor * 1.15, 0, 1).toFixed(2));
    this.sunDriftLayer.style.opacity = nightFactor > 0.45 || weather === 'rain' ? '0' : '0.14';

    // Sky wash only for dusk warmth or twilight zenith
    if (isDusk && nightFactor < 0.85) {
      this.skyWash.style.background =
        'linear-gradient(180deg, rgba(251, 146, 60, 0.24) 0%, rgba(251, 191, 36, 0.06) 35%, transparent 65%)';
    } else if (nightFactor >= 0.6) {
      this.skyWash.style.background =
        'linear-gradient(180deg, rgba(15, 23, 66, 0.34) 0%, rgba(30, 41, 82, 0.08) 38%, transparent 68%)';
    } else {
      this.skyWash.style.background = 'none';
    }
  }

  _sampleSpline(t) {
    const len = this.spline.length;
    if (!len) return { x: 50, y: 50, tx: 1, ty: 0 };
    const idx = Math.floor(normT(t) * len) % len;
    return this.spline[idx];
  }

  _updateTravelerAndTrail(snapCamera) {
    if (!this.spline.length) return;
    const pt = this._sampleSpline(this.progress);
    this.travelerPos = { x: pt.x, y: pt.y };
    if (Math.abs(pt.tx) > 0.08) {
      this.facingLeft = pt.tx < 0;
    }

    // Buddy trails gently ~2.2 units behind along tour polyline
    const buddyOffsetT = this.roadNet?.totalDist ? 2.2 / this.roadNet.totalDist : 0.012;
    const buddyPt = this._sampleSpline(this.progress - buddyOffsetT);
    this.travelerEl.style.left = `${pt.x}%`;
    this.travelerEl.style.top = `${pt.y}%`;
    this.buddyEl.style.left = `${buddyPt.x}%`;
    this.buddyEl.style.top = `${buddyPt.y}%`;
    this.travelerEl.classList.toggle('walking', this.isWalking);
    this.buddyEl.classList.toggle('walking', this.isWalking);
    this.travelerEl.classList.toggle('face-left', this.facingLeft);
    this.buddyEl.classList.toggle('face-left', this.facingLeft);

    if (this.customTrailPts.length >= 2) {
      this._drawCustomTrail();
    } else {
      // Subtle ground-only walked breadcrumb along tour (NEVER full-island dashed line!)
      const startT = normT(this.sessionStartProgress);
      const curT = normT(this.progress);
      let delta = curT - startT;
      if (delta < 0) delta += 1;

      if (delta > 0.002 && delta < 0.995) {
        const steps = Math.max(10, Math.min(260, Math.round(delta * 460)));
        let d = '';
        let sx = 0;
        let sy = 0;
        for (let i = 0; i <= steps; i++) {
          const sp = this._sampleSpline(startT + (delta * i) / steps);
          const px = (sp.x / 100) * SVG_W;
          const py = (sp.y / 100) * SVG_H;
          if (i === 0) {
            d = `M ${px.toFixed(1)} ${py.toFixed(1)}`;
            sx = px;
            sy = py;
          } else {
            d += ` L ${px.toFixed(1)} ${py.toFixed(1)}`;
          }
        }
        this.trailHalo.setAttribute('d', d);
        this.trailCore.setAttribute('d', d);
        this.walkStartDot.setAttribute('cx', sx.toFixed(1));
        this.walkStartDot.setAttribute('cy', sy.toFixed(1));
        this.walkStartDot.setAttribute('opacity', '1');
      } else {
        this.trailHalo.setAttribute('d', '');
        this.trailCore.setAttribute('d', '');
        this.walkStartDot.setAttribute('opacity', '0');
      }
    }

    if (snapCamera) {
      if (this.cameraMode === 'follow') {
        this.scale = this._getFollowScale();
        this.targetScale = this.scale;
        this.camX = pt.x;
        this.camY = pt.y;
        this.targetCamX = pt.x;
        this.targetCamY = pt.y;
      } else {
        this.scale = 1.0;
        this.targetScale = 1.0;
        this.camX = 50;
        this.camY = 50;
        this.targetCamX = 50;
        this.targetCamY = 50;
      }
      this.pannedAway = false;
    } else if (this.cameraMode === 'follow' && !this.pannedAway) {
      this.targetCamX = pt.x;
      this.targetCamY = pt.y;
    }
  }

  _refreshVisibleNpcs() {
    if (!this.continent) return;
    const { hour, weather } = this.atmos;
    const isNight = hour >= 19.5 || hour < 6;
    const isDusk = (hour >= 17 && hour < 19.5) || (hour >= 5.5 && hour < 7);

    const list = [];
    const seenStopOffsets = {};
    for (const enc of this.encounters) {
      if (enc.continent !== this.continent.id && enc.continent !== 'any') continue;
      if (enc.condition === 'night' && !isNight) continue;
      if (enc.condition === 'dusk' && !isDusk) continue;
      if (enc.condition === 'rain' && weather !== 'rain') continue;
      if (enc.condition === 'snow' && weather !== 'snow') continue;
      if (enc.condition === 'aurora' && weather !== 'aurora') continue;
      if (enc.condition === 'long_focus' || enc.condition === 'paused') continue;

      const idx = Math.min(this.continent.stops.length - 1, Math.max(0, enc.stopIdx || 0));
      const stop = this.continent.stops[idx];
      if (!stop) continue;

      const slot = seenStopOffsets[idx] || 0;
      seenStopOffsets[idx] = slot + 1;
      // Only place 1 neat roadside NPC per stop so the miniature world stays airy
      if (slot > 0) continue;

      const offsetX = idx % 2 === 0 ? 2.6 : -2.6;
      const offsetY = 1.6;
      list.push({
        enc,
        x: clamp(stop.x + offsetX, 8, 92),
        y: clamp(stop.y + offsetY, 10, 88),
      });
    }
    this.activeNpcs = list;
    this._renderNpcStandees();
  }

  _renderNpcStandees() {
    this.npcLayer.innerHTML = '';
    for (const item of this.activeNpcs) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'diorama-npc-standee';
      el.style.left = `${item.x}%`;
      el.style.top = `${item.y}%`;
      el.title = item.enc.title;
      el.innerHTML = buildNpcStandeeSvg(item.enc);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onSelectNpc?.(item.enc);
      });
      this.npcLayer.appendChild(el);
    }
  }

  /**
   * Project 2.5D diorama landmarks & roadside NPCs to native crisp screen coordinates
   * with collision filtering so zero pills ever overlap.
   */
  projectAnchors() {
    if (!this.continent) return [];
    const out = [];
    const placedBoxes = [];

    const toScreen = (xPct, yPct) => ({
      screenX: this.tx + (xPct / 100) * this.baseW * this.scale,
      screenY: this.ty + (yPct / 100) * this.baseH * this.scale,
    });

    const tryReserve = (sx, sy, bw, bh) => {
      for (const b of placedBoxes) {
        if (Math.abs(sx - b.x) < (bw + b.w) * 0.5 && Math.abs(sy - b.y) < (bh + b.h) * 0.5) {
          return false;
        }
      }
      placedBoxes.push({ x: sx, y: sy, w: bw, h: bh });
      return true;
    };

    // Reserve the chibi traveler's visual silhouette so no pill ever covers the character
    const travScreen = toScreen(this.travelerPos.x, this.travelerPos.y);
    const travCenterY = travScreen.screenY - 24;

    // Show 2.5D roadside standees cleanly in zoomed-in street view
    this.npcLayer.classList.toggle('overview-hidden', this.scale < 1.32);

    // 1. Landmarks first (always priority)
    this.continent.stops.forEach((stop, idx) => {
      const { screenX, screenY } = toScreen(stop.x, stop.y);
      let yAnchor = Math.max(108, screenY - 14);
      let tuckedBelow = false;

      // If this landmark sits right behind the traveler sprite, gently tuck the pill
      // cleanly below the traveler's feet so hat, face, coat, and buddy stay 100% unobstructed
      if (Math.abs(screenX - travScreen.screenX) < 62 && Math.abs(yAnchor - travCenterY) < 46) {
        yAnchor = travScreen.screenY + 34;
        tuckedBelow = true;
      }

      if (tryReserve(screenX, yAnchor, 108, 28)) {
        out.push({
          type: 'landmark',
          id: stop.id,
          stop,
          stopIdx: idx,
          isStartStop: idx === this.startStopIdx,
          tuckedBelow,
          icon: stop.icon,
          title: stop.name,
          screenX,
          screenY: yAnchor,
        });
      }
    });

    // 2. Roadside Teacher / Species NPCs — show cleanly in zoomed-in street view (scale >= 1.32)
    if (this.scale >= 1.32) {
      for (const item of this.activeNpcs) {
        const { screenX, screenY } = toScreen(item.x, item.y);
        let yAnchor = Math.max(108, screenY - 34);
        if (Math.abs(screenX - travScreen.screenX) < 66 && Math.abs(yAnchor - travCenterY) < 46) {
          yAnchor = travScreen.screenY + 34;
        }
        const shortName = item.enc.title.split('·')[0].trim();
        const dist = Math.hypot(this.travelerPos.x - item.x, this.travelerPos.y - item.y);
        const isNearby = dist < 9.2 && this.isWalking;
        if (tryReserve(screenX, yAnchor, 114, 26)) {
          out.push({
            type: 'npc',
            id: item.enc.id,
            enc: item.enc,
            icon: item.enc.icon,
            title: shortName,
            quote: item.enc.quote,
            isNearby,
            bubbleAlignLeft: item.x < this.travelerPos.x,
            screenX,
            screenY: yAnchor,
          });
        }
      }
    }

    return out;
  }

  /* ---------------- 60fps Weather & Camera Animation Loop ---------------- */

  _initParticles() {
    this.particles = [];
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 800;
    const mode = this.atmos.weather;
    const count = mode === 'rain' ? 110 : mode === 'snow' ? 75 : mode === 'aurora' ? 42 : 24;

    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: mode === 'rain' ? -2.2 - Math.random() * 1.4 : (Math.random() - 0.5) * 0.65,
        vy: mode === 'rain' ? 11 + Math.random() * 6 : mode === 'snow' ? 0.8 + Math.random() * 1.3 : -0.15 - Math.random() * 0.25,
        r: mode === 'snow' ? 1.5 + Math.random() * 2.8 : 1.2 + Math.random() * 1.8,
        a: 0.25 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  _drawWeather(dt, nowSec) {
    const ctx = this.weatherCtx;
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    const { weather, hour } = this.atmos;
    const isNight = hour >= 19.5 || hour < 5.5;

    if (weather === 'aurora') {
      // Shimmering upper-sky aurora ribbons (FocusWalk zh_02 vibe)
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let b = 0; b < 3; b++) {
        const yBase = h * (0.09 + b * 0.06);
        const grad = ctx.createLinearGradient(0, yBase - 45, 0, yBase + 95);
        if (b === 0) {
          grad.addColorStop(0, 'rgba(52, 211, 153, 0)');
          grad.addColorStop(0.5, 'rgba(52, 211, 153, 0.28)');
          grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        } else if (b === 1) {
          grad.addColorStop(0, 'rgba(168, 85, 247, 0)');
          grad.addColorStop(0.5, 'rgba(168, 85, 247, 0.24)');
          grad.addColorStop(1, 'rgba(52, 211, 153, 0)');
        } else {
          grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
          grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.2)');
          grad.addColorStop(1, 'rgba(168, 85, 247, 0)');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, yBase + 85);
        for (let x = 0; x <= w; x += 48) {
          const wave = Math.sin(x * 0.004 + nowSec * (0.55 + b * 0.18) + b * 1.6) * 26;
          ctx.lineTo(x, yBase + wave);
        }
        ctx.lineTo(w, yBase + 95);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    for (const p of this.particles) {
      if (weather === 'rain') {
        p.x += p.vx * dt * 60;
        p.y += p.vy * dt * 60;
        if (p.y > h) {
          p.y = -14;
          p.x = Math.random() * (w + 120);
        }
        if (p.x < -20) p.x = w + 10;
        ctx.strokeStyle = `rgba(219, 234, 254, ${(p.a * 0.68).toFixed(2)})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + p.vx * 1.6, p.y + p.vy * 1.4);
        ctx.stroke();
      } else if (weather === 'snow') {
        p.phase += dt * 1.8;
        p.x += (p.vx + Math.sin(p.phase) * 0.45) * dt * 60;
        p.y += p.vy * dt * 60;
        if (p.y > h + 8) {
          p.y = -8;
          p.x = Math.random() * w;
        }
        if (p.x < -8) p.x = w + 8;
        if (p.x > w + 8) p.x = -8;
        ctx.fillStyle = `rgba(255, 255, 255, ${(p.a * 0.92).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Gentle golden sunlit motes or subtle night fireflies/stars
        p.phase += dt * 1.4;
        p.x += Math.sin(p.phase) * 0.22;
        p.y += p.vy * dt * 35;
        if (p.y < -10) {
          p.y = h + 10;
          p.x = Math.random() * w;
        }
        const twinkle = 0.45 + 0.55 * Math.sin(p.phase * 1.7);
        ctx.fillStyle = isNight
          ? `rgba(253, 224, 71, ${(p.a * twinkle * 0.55).toFixed(2)})`
          : `rgba(255, 251, 235, ${(p.a * twinkle * 0.45).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  _loop(ts) {
    this._raf = requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min(0.05, Math.max(0.001, (ts - this._lastTs) / 1000));
    this._lastTs = ts;

    if (this.guidedWalk) {
      this._stepGuidedWalk(dt);
    }

    // Smooth critically-damped camera interpolation
    const ease = 1 - Math.exp(-7.5 * dt);
    this.scale += (this.targetScale - this.scale) * ease;
    this.camX += (this.targetCamX - this.camX) * ease;
    this.camY += (this.targetCamY - this.camY) * ease;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scaledW = this.baseW * this.scale;
    const scaledH = this.baseH * this.scale;

    const px = (this.camX / 100) * this.baseW;
    const py = (this.camY / 100) * this.baseH;

    // Clamp stage translation so viewport NEVER reveals blank margins
    const minTx = vw - scaledW;
    const minTy = vh - scaledH;
    this.tx = clamp(vw / 2 - px * this.scale, minTx, 0);
    this.ty = clamp(vh / 2 - py * this.scale, minTy, 0);

    // Keep figurine comfortably proportioned across 1.0x..2.65x zoom
    const figScale = (1 / Math.pow(this.scale, 0.42)).toFixed(3);
    this.stage.style.setProperty('--fig-scale', figScale);
    this.stage.style.transform = `translate3d(${this.tx.toFixed(2)}px, ${this.ty.toFixed(2)}px, 0) scale(${this.scale.toFixed(4)})`;

    this._drawWeather(dt, ts / 1000);

    if (this.onFrameOverlay) {
      this.onFrameOverlay();
    }
  }
}
