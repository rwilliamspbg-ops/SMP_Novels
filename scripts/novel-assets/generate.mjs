#!/usr/bin/env node
/**
 * Deterministic generator for The Brass Protocol — unified novel art set.
 *
 * Writes:
 *   frontend/novel/assets/backgrounds/prologue.svg
 *   frontend/novel/assets/backgrounds/f1-machine-hall.svg
 *   ... f2-quorum-chamber, f3-null-sink-relay, f4-glass-office, f5-green-engine-room
 *   ... f6-quorum-rings, f7-mirror-shards, f8-triage-grid, f9-audit-stack,
 *       f10-ledger-graph, f11-quantum-fringe, f12-court-sunrise
 *   frontend/novel/assets/portraits/*.svg (5 characters x 3 expressions + witness-neutral)
 *   frontend/novel/assets/fallbacks/generic-background.svg
 *   frontend/novel/assets/fallbacks/generic-portrait.svg
 *   frontend/novel/assets/manifest.json
 *   frontend/novel/assets/contact-sheet.svg
 *
 * Rules:
 *   - Palette is exactly seven hex values; no other colors, no raster images,
 *     no external references, no scripts, no runtime fonts.
 *   - SVG bytes and manifest.json are deterministic (no timestamps or random
 *     values; the manifest has no generatedAt field).
 *   - Manifest hashes are computed over the exact bytes written.
 *
 * Usage: node scripts/novel-assets/generate.mjs
 */
import { mkdirSync, writeFileSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const ASSETS = join(REPO, 'frontend', 'novel', 'assets');

const P = {
  brass: '#C9A227',
  copper: '#B87333',
  amber: '#F0B36A',
  oil: '#0B0E10',
  cyan: '#63E0D0',
  red: '#FF6B57',
  violet: '#A78BFA',
};
const HEXES = Object.values(P);

const n = (x) => Number(x.toFixed(2));
const rnd = (seed) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/* ------------------------------------------------------------------ */
/* Shared SVG primitives                                              */
/* ------------------------------------------------------------------ */

function gearPath(cx, cy, r, teeth, innerRatio = 0.72) {
  const inner = r * innerRatio;
  let d = '';
  for (let i = 0; i < teeth; i += 1) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = a0 + (Math.PI * 2 / teeth) * 0.42;
    const a2 = a0 + (Math.PI * 2 / teeth) * 0.58;
    d += `M ${n(cx + Math.cos(a0) * r)} ${n(cy + Math.sin(a0) * r)} `;
    d += `L ${n(cx + Math.cos(a1) * inner)} ${n(cy + Math.sin(a1) * inner)} `;
    d += `L ${n(cx + Math.cos(a2) * r)} ${n(cy + Math.sin(a2) * r)} `;
  }
  return `${d}Z`;
}

function gear(cx, cy, r, teeth, fill = P.brass, stroke = P.copper, sw = 2, opacity = 1) {
  return `<path d="${gearPath(cx, cy, r, teeth)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${opacity}" stroke-linejoin="round"/>`;
}

function pipe(x1, y1, x2, y2, w = 10, color = P.copper, opacity = 0.8) {
  return `<path d="M ${n(x1)} ${n(y1)} L ${n(x2)} ${n(y2)}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" opacity="${opacity}"/>`;
}

function curvePipe(d, w = 10, color = P.copper, opacity = 0.8) {
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}"/>`;
}

function gauge(cx, cy, r, needle = -45, color = P.brass, ticks = 12) {
  let tickMarks = '';
  for (let i = 0; i < ticks; i += 1) {
    const a = ((135 + (i * 270) / (ticks - 1)) * Math.PI) / 180;
    const r1 = r * 0.76;
    const r2 = r * 0.9;
    tickMarks += `<line x1="${n(cx + Math.cos(a) * r1)}" y1="${n(cy + Math.sin(a) * r1)}" x2="${n(cx + Math.cos(a) * r2)}" y2="${n(cy + Math.sin(a) * r2)}" stroke="${color}" stroke-width="3" opacity="0.8"/>`;
  }
  const na = (needle * Math.PI) / 180;
  return `<g>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${P.oil}" stroke="${P.brass}" stroke-width="6"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.86}" fill="none" stroke="${P.copper}" stroke-width="2" opacity="0.85"/>
    ${tickMarks}
    <line x1="${cx}" y1="${cy}" x2="${n(cx + Math.cos(na) * r * 0.72)}" y2="${n(cy + Math.sin(na) * r * 0.72)}" stroke="${P.amber}" stroke-width="4" stroke-linecap="round"/>
    <circle cx="${cx}" cy="${cy}" r="7" fill="${P.brass}" stroke="${P.copper}" stroke-width="3"/>
  </g>`;
}

function valve(cx, cy, r) {
  const spokes = [0, 45, 90, 135, 180, 225, 270, 315]
    .map((a) => {
      const ar = (a * Math.PI) / 180;
      return `<line x1="${n(cx + Math.cos(ar) * r * 0.55)}" y1="${n(cy + Math.sin(ar) * r * 0.55)}" x2="${n(cx + Math.cos(ar) * r * 0.95)}" y2="${n(cy + Math.sin(ar) * r * 0.95)}" stroke="${P.brass}" stroke-width="4" stroke-linecap="round"/>`;
    })
    .join('');
  return `<g>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${P.oil}" stroke="${P.brass}" stroke-width="6"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.6}" fill="none" stroke="${P.copper}" stroke-width="3"/>
    ${spokes}
    <line x1="${cx}" y1="${n(cy - r * 1.55)}" x2="${cx}" y2="${n(cy - r * 0.72)}" stroke="${P.brass}" stroke-width="8" stroke-linecap="round"/>
    <circle cx="${cx}" cy="${n(cy - r * 1.85)}" r="${r * 0.42}" fill="none" stroke="${P.brass}" stroke-width="5"/>
  </g>`;
}

function steam(x, y, s = 1, opacity = 0.18) {
  return `<g opacity="${opacity}" fill="none" stroke-linecap="round">
    <path d="M ${n(x)} ${n(y)} c ${n(-22 * s)} ${n(-34 * s)} ${n(10 * s)} ${n(-58 * s)} 0 ${n(-86 * s)} c ${n(18 * s)} ${n(24 * s)} ${n(8 * s)} ${n(48 * s)} 0 ${n(76 * s)}" stroke="${P.amber}" stroke-width="${n(3 * s)}"/>
    <path d="M ${n(x + 26 * s)} ${n(y + 8 * s)} c ${n(-18 * s)} ${n(-30 * s)} ${n(8 * s)} ${n(-50 * s)} 0 ${n(-72 * s)}" stroke="${P.cyan}" stroke-width="${n(2 * s)}" opacity="0.7"/>
  </g>`;
}

function osc(x, y, w, h, color = P.cyan, opacity = 0.6) {
  let d = '';
  const steps = 22;
  for (let i = 0; i <= steps; i += 1) {
    const xx = x + (i / steps) * w;
    const yy = y + h / 2 + Math.sin(i * 0.8) * h * 0.34 + Math.cos(i * 0.37) * h * 0.12;
    d += `${i === 0 ? 'M' : 'L'} ${n(xx)} ${n(yy)} `;
  }
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${P.oil}" stroke="${P.brass}" stroke-width="3" opacity="0.96"/>
    <path d="${d}" fill="none" stroke="${color}" stroke-width="2" opacity="${opacity}"/>`;
}

function rain(count, seed, color = P.cyan, maxOpacity = 0.18) {
  return Array.from({ length: count }, (_, i) => {
    const x = rnd(i + seed) * 1920;
    const y = rnd(i + seed + 900) * 1080;
    const len = 120 + rnd(i + seed + 300) * 240;
    return `<line x1="${n(x)}" y1="${n(y)}" x2="${n(x - 42)}" y2="${n(y + len)}" stroke="${color}" stroke-width="1.5" opacity="${n(0.05 + rnd(i + seed + 500) * maxOpacity)}"/>`;
  }).join('');
}

function bokeh(cx, cy, r, color = P.cyan, opacity = 0.16) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" opacity="${opacity}" filter="url(#soft)"/>`;
}

function archedWindow(x, y, w, h, glow = P.cyan, opacity = 0.5) {
  return `<g>
    <path d="M ${x} ${y + h} L ${x} ${y + h * 0.3} Q ${x + w / 2} ${y} ${x + w} ${y + h * 0.3} L ${x + w} ${y + h} Z" fill="${P.oil}" stroke="${P.brass}" stroke-width="6"/>
    <path d="M ${x + 6} ${y + h - 6} L ${x + 6} ${y + h * 0.32} Q ${x + w / 2} ${y + 8} ${x + w - 6} ${y + h * 0.32} L ${x + w - 6} ${y + h - 6}" fill="none" stroke="${glow}" stroke-width="2" opacity="${opacity}"/>
    <line x1="${x + w / 2}" y1="${y + h * 0.18}" x2="${x + w / 2}" y2="${y + h}" stroke="${P.brass}" stroke-width="4" opacity="0.9"/>
    <line x1="${x}" y1="${y + h * 0.58}" x2="${x + w}" y2="${y + h * 0.58}" stroke="${P.brass}" stroke-width="4" opacity="0.9"/>
  </g>`;
}

function relayUnit(cx, cy, w, h, color = P.cyan) {
  return `<g>
    <rect x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" rx="10" fill="${P.oil}" stroke="${P.brass}" stroke-width="6"/>
    <rect x="${cx - w / 2 + 18}" y="${cy - h / 2 + 18}" width="${w - 36}" height="${h - 36}" fill="none" stroke="${P.copper}" stroke-width="3"/>
    <circle cx="${cx}" cy="${cy - h * 0.18}" r="${h * 0.2}" fill="${color}" opacity="0.85"/>
    <circle cx="${cx}" cy="${cy + h * 0.2}" r="${h * 0.12}" fill="${P.red}" opacity="0.9"/>
    <path d="M ${cx - w * 0.3} ${cy + h * 0.38} h ${w * 0.6}" stroke="${P.amber}" stroke-width="4" opacity="0.7"/>
  </g>`;
}

function monitor(x, y, w, h, color = P.cyan, opacity = 0.6) {
  let d = '';
  const steps = 16;
  for (let i = 0; i <= steps; i += 1) {
    const xx = x + 16 + (i / steps) * (w - 32);
    const yy = y + h / 2 + Math.sin(i * 1.1) * h * 0.3 + Math.cos(i * 0.4) * h * 0.12;
    d += `${i === 0 ? 'M' : 'L'} ${n(xx)} ${n(yy)} `;
  }
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${P.oil}" stroke="${P.brass}" stroke-width="5"/>
    <rect x="${x + 10}" y="${y + 10}" width="${w - 20}" height="${h - 20}" fill="none" stroke="${P.copper}" stroke-width="2" opacity="0.8"/>
    <path d="${d}" fill="none" stroke="${color}" stroke-width="2" opacity="${opacity}"/>
    <line x1="${x + 12}" y1="${y + h - 18}" x2="${x + w - 12}" y2="${y + h - 18}" stroke="${P.brass}" stroke-width="2" opacity="0.5"/>`;
}

/* ------------------------------------------------------------------ */
/* Background defs + wrapper                                          */
/* ------------------------------------------------------------------ */

function bgDefs(p) {
  return `<defs>
    <linearGradient id="${p}-base" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${P.oil}" stop-opacity="1"/>
      <stop offset="55%" stop-color="${P.oil}" stop-opacity="1"/>
      <stop offset="100%" stop-color="${P.copper}" stop-opacity="0.22"/>
    </linearGradient>
    <radialGradient id="${p}-glowCyan" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${P.cyan}" stop-opacity="0.38"/>
      <stop offset="55%" stop-color="${P.cyan}" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="${P.cyan}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${p}-glowAmber" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${P.amber}" stop-opacity="0.28"/>
      <stop offset="55%" stop-color="${P.amber}" stop-opacity="0.1"/>
      <stop offset="100%" stop-color="${P.amber}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${p}-glowViolet" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${P.violet}" stop-opacity="0.26"/>
      <stop offset="55%" stop-color="${P.violet}" stop-opacity="0.1"/>
      <stop offset="100%" stop-color="${P.violet}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${p}-scrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="55%" stop-color="${P.oil}" stop-opacity="0"/>
      <stop offset="100%" stop-color="${P.oil}" stop-opacity="0.88"/>
    </linearGradient>
    <filter id="${p}-soft" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="22"/>
    </filter>
    <filter id="${p}-grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/>
      <feColorMatrix type="saturate" values="0"/>
    </filter>
    <pattern id="${p}-scan" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="4" height="2" fill="${P.cyan}" opacity="0.05"/>
    </pattern>
  </defs>`;
}

function backgroundSVG(cfg) {
  const p = cfg.key.replace(/[^a-zA-Z0-9]+/g, '-');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080" role="img" aria-labelledby="${p}-title ${p}-desc">
<title id="${p}-title">${cfg.title}</title>
<desc id="${p}-desc">${cfg.desc}</desc>
${bgDefs(p)}
<rect width="1920" height="1080" fill="${P.oil}"/>
${cfg.body}
<rect width="1920" height="1080" fill="url(#${p}-scrim)"/>
<rect width="1920" height="1080" filter="url(#${p}-grain)" opacity="0.05"/>
<rect width="1920" height="1080" fill="url(#${p}-scan)"/>
</svg>`;
}

/* ------------------------------------------------------------------ */
/* Prologue — the approach / Aegis Core at first light                 */
/* ------------------------------------------------------------------ */

function prologueBody(p) {
  const stars = Array.from({ length: 70 }, (_, i) => {
    const x = rnd(i + 101) * 1920;
    const y = rnd(i + 211) * 540;
    return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(0.8 + rnd(i + 41) * 1.8)}" fill="${i % 6 === 0 ? P.violet : P.cyan}" opacity="${n(0.15 + rnd(i + 51) * 0.45)}"/>`;
  }).join('');

  const windows = Array.from({ length: 90 }, (_, i) => {
    const x = rnd(i + 701) * 1920;
    const y = 700 + rnd(i + 811) * 180;
    const w = 4 + rnd(i + 911) * 10;
    const h = 6 + rnd(i + 1011) * 18;
    return `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${P.amber}" opacity="${n(0.12 + rnd(i + 1111) * 0.5)}"/>`;
  }).join('');

  const beams = `
    <path d="M 120 1080 L 420 1080 L 980 260 L 360 260 Z" fill="${P.amber}" opacity="0.055"/>
    <path d="M 1800 1080 L 1500 1080 L 960 300 L 1560 300 Z" fill="${P.cyan}" opacity="0.05"/>
    <path d="M 760 1080 L 1160 1080 L 1320 120 L 600 120 Z" fill="${P.violet}" opacity="0.045"/>
  `;

  const city = `
    <path d="M0,780 L160,720 L300,760 L430,690 L590,740 L740,680 L900,750 L1060,700 L1220,760 L1380,710 L1540,770 L1700,720 L1860,780 L1920,750 L1920,1080 L0,1080 Z" fill="${P.oil}" opacity="0.96"/>
    <path d="M0,800 L160,745 L300,780 L430,720 L590,770 L740,710 L900,780 L1060,730 L1220,790 L1380,740 L1540,800 L1700,750 L1860,810 L1920,780 L1920,1080 L0,1080 Z" fill="${P.copper}" opacity="0.22"/>
    ${windows}
  `;

  const core = `
    <g>
      <ellipse cx="960" cy="560" rx="470" ry="360" fill="url(#${p}-glowAmber)"/>
      <circle cx="960" cy="540" r="340" fill="none" stroke="${P.brass}" stroke-width="24" opacity="0.92"/>
      <circle cx="960" cy="540" r="300" fill="none" stroke="${P.copper}" stroke-width="8"/>
      <circle cx="960" cy="540" r="258" fill="${P.oil}" stroke="${P.cyan}" stroke-width="8" opacity="0.96"/>
      <circle cx="960" cy="540" r="214" fill="${P.cyan}" opacity="0.16"/>
      <circle cx="960" cy="540" r="156" fill="${P.amber}" opacity="0.5"/>
      <circle cx="960" cy="540" r="96" fill="${P.cyan}" opacity="0.85"/>
      <circle cx="960" cy="540" r="42" fill="${P.oil}"/>
      ${Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return `<line x1="${n(960 + Math.cos(a) * 250)}" y1="${n(540 + Math.sin(a) * 250)}" x2="${n(960 + Math.cos(a) * 320)}" y2="${n(540 + Math.sin(a) * 320)}" stroke="${P.brass}" stroke-width="5" opacity="0.8"/>`;
      }).join('')}
      <circle cx="960" cy="540" r="360" fill="none" stroke="${P.cyan}" stroke-width="3" stroke-dasharray="2 16" opacity="0.7"/>
      <line x1="960" y1="200" x2="960" y2="96" stroke="${P.brass}" stroke-width="10"/>
      ${gear(960, 76, 46, 10, P.brass, P.copper, 4, 0.95)}
      ${gear(700, 320, 74, 10, P.brass, P.copper, 4, 0.5)}
      ${gear(1230, 300, 92, 12, P.brass, P.copper, 4, 0.45)}
      ${gear(960, 880, 118, 14, P.brass, P.copper, 4, 0.35)}
    </g>
  `;

  const bridges = `
    <path d="M0 820 C 220 800 420 760 640 720" fill="none" stroke="${P.copper}" stroke-width="34" opacity="0.9"/>
    <path d="M0 820 C 220 800 420 760 640 720" fill="none" stroke="${P.amber}" stroke-width="6" opacity="0.45"/>
    <path d="M1920 820 C 1700 800 1500 760 1280 720" fill="none" stroke="${P.copper}" stroke-width="34" opacity="0.9"/>
    <path d="M1920 820 C 1700 800 1500 760 1280 720" fill="none" stroke="${P.amber}" stroke-width="6" opacity="0.45"/>
    <path d="M0 900 C 260 880 520 840 760 800" fill="none" stroke="${P.brass}" stroke-width="8" opacity="0.5"/>
    <path d="M1920 900 C 1660 880 1400 840 1160 800" fill="none" stroke="${P.brass}" stroke-width="8" opacity="0.5"/>
    ${valve(420, 790, 42)}
    ${valve(1500, 790, 42)}
    ${gauge(260, 900, 62, -30)}
    ${gauge(1660, 900, 62, -120)}
  `;

  const foreground = `
    <path d="M0 1080 L0 840 C 140 820 250 880 330 970 L 380 1080 Z" fill="${P.oil}"/>
    <path d="M1920 1080 L1920 820 C 1780 840 1660 910 1570 1000 L 1520 1080 Z" fill="${P.oil}"/>
    <path d="M0 860 C 160 840 270 900 340 990" fill="none" stroke="${P.brass}" stroke-width="5" opacity="0.5"/>
    <path d="M1920 840 C 1760 860 1650 930 1570 1020" fill="none" stroke="${P.brass}" stroke-width="5" opacity="0.5"/>
    <path d="M120 1080 L 220 900 L 300 900 L 240 1080 Z" fill="${P.oil}" opacity="0.9"/>
    <path d="M1720 1080 L 1640 910 L 1560 910 L 1640 1080 Z" fill="${P.oil}" opacity="0.9"/>
  `;

  return `
<g data-layer="back">
  <rect width="1920" height="1080" fill="url(#${p}-base)"/>
  <ellipse cx="960" cy="520" rx="920" ry="540" fill="url(#${p}-glowCyan)"/>
  ${stars}
  ${city}
</g>
<g data-layer="mid">
  ${beams}
  ${core}
  ${bridges}
  ${rain(110, 7, P.cyan, 0.16)}
</g>
<g data-layer="front">
  ${foreground}
  ${rain(80, 91, P.cyan, 0.14)}
  ${steam(980, 980, 1.6, 0.1)}
</g>`;
}

/* ------------------------------------------------------------------ */
/* F1 — machine hall                                                  */
/* ------------------------------------------------------------------ */

function f1Body(p) {
  const ribs = `
    <path d="M0 1080 L0 420 Q 480 240 960 180 Q 1440 240 1920 420 L1920 1080 Z" fill="none" stroke="${P.brass}" stroke-width="18" opacity="0.55"/>
    <path d="M0 1080 L0 520 Q 520 320 960 250 Q 1400 320 1920 520 L1920 1080 Z" fill="none" stroke="${P.brass}" stroke-width="8" opacity="0.35"/>
    <path d="M0 1080 L0 640 Q 600 440 960 360 Q 1320 440 1920 640 L1920 1080 Z" fill="none" stroke="${P.copper}" stroke-width="5" opacity="0.3"/>
  `;

  const backWall = `
    ${osc(180, 240, 380, 180, P.cyan, 0.5)}
    ${osc(1360, 240, 380, 180, P.violet, 0.45)}
    ${osc(560, 180, 300, 140, P.amber, 0.4)}
    ${gauge(330, 620, 86, -40)}
    ${gauge(1590, 620, 86, -140)}
    ${valve(760, 300, 54)}
    ${valve(1160, 300, 54)}
  `;

  const core = `
    <g>
      <ellipse cx="960" cy="470" rx="520" ry="420" fill="url(#${p}-glowCyan)"/>
      <circle cx="960" cy="450" r="330" fill="none" stroke="${P.brass}" stroke-width="18" opacity="0.9"/>
      <circle cx="960" cy="450" r="286" fill="none" stroke="${P.copper}" stroke-width="8"/>
      <circle cx="960" cy="450" r="240" fill="${P.oil}" stroke="${P.cyan}" stroke-width="8" opacity="0.96"/>
      <circle cx="960" cy="450" r="196" fill="${P.cyan}" opacity="0.14"/>
      <circle cx="960" cy="450" r="138" fill="${P.amber}" opacity="0.48"/>
      <circle cx="960" cy="450" r="82" fill="${P.cyan}" opacity="0.88"/>
      <circle cx="960" cy="450" r="36" fill="${P.oil}"/>
      ${Array.from({ length: 16 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2;
        return `<line x1="${n(960 + Math.cos(a) * 232)}" y1="${n(450 + Math.sin(a) * 232)}" x2="${n(960 + Math.cos(a) * 318)}" y2="${n(450 + Math.sin(a) * 318)}" stroke="${P.brass}" stroke-width="4" opacity="0.75"/>`;
      }).join('')}
      <circle cx="960" cy="450" r="352" fill="none" stroke="${P.cyan}" stroke-width="3" stroke-dasharray="2 18" opacity="0.65"/>
      ${gear(960, 830, 120, 14, P.brass, P.copper, 4, 0.4)}
      ${gear(640, 260, 82, 10, P.brass, P.copper, 3, 0.45)}
      ${gear(1280, 250, 96, 12, P.brass, P.copper, 3, 0.4)}
    </g>
  `;

  const pipes = `
    ${curvePipe('M120 1080 L120 420 Q120 300 260 300 L560 300', 54, P.copper, 0.9)}
    ${curvePipe('M120 1080 L120 620 Q120 540 260 540 L620 540', 30, P.copper, 0.75)}
    ${curvePipe('M1800 1080 L1800 380 Q1800 260 1660 260 L1360 260', 52, P.copper, 0.9)}
    ${curvePipe('M1800 1080 L1800 700 Q1800 620 1660 620 L1300 620', 28, P.copper, 0.72)}
    ${curvePipe('M360 1080 L360 560 Q360 480 480 480 L820 480', 24, P.copper, 0.6)}
    ${curvePipe('M1560 1080 L1560 520 Q1560 440 1440 440 L1100 440', 22, P.copper, 0.58)}
    ${valve(300, 300, 44)}
    ${valve(1620, 260, 44)}
    ${gauge(520, 300, 64, -60)}
    ${gauge(1400, 260, 64, -110)}
  `;

  const floor = `
    <path d="M0 780 L1920 780 L1920 1080 L0 1080 Z" fill="${P.oil}"/>
    <line x1="0" y1="780" x2="1920" y2="780" stroke="${P.brass}" stroke-width="6" opacity="0.4"/>
    ${Array.from({ length: 18 }, (_, i) => `<line x1="${n(960 + (i - 9) * 240)}" y1="780" x2="${n(960 + (i - 9) * 520)}" y2="1080" stroke="${P.brass}" stroke-width="3" opacity="0.16"/>`).join('')}
    <line x1="0" y1="840" x2="1920" y2="840" stroke="${P.brass}" stroke-width="2" opacity="0.16"/>
    <line x1="0" y1="920" x2="1920" y2="920" stroke="${P.brass}" stroke-width="2" opacity="0.16"/>
    <line x1="0" y1="1010" x2="1920" y2="1010" stroke="${P.brass}" stroke-width="4" opacity="0.16"/>
  `;

  const foreground = `
    <path d="M0 960 L430 960 L430 1080 L0 1080 Z" fill="${P.oil}"/>
    <path d="M1490 960 L1920 960 L1920 1080 L1490 1080 Z" fill="${P.oil}"/>
    <line x1="0" y1="960" x2="430" y2="960" stroke="${P.copper}" stroke-width="8"/>
    <line x1="1490" y1="960" x2="1920" y2="960" stroke="${P.copper}" stroke-width="8"/>
    <rect x="60" y="840" width="300" height="130" fill="${P.oil}" stroke="${P.brass}" stroke-width="8"/>
    <rect x="1560" y="840" width="300" height="130" fill="${P.oil}" stroke="${P.brass}" stroke-width="8"/>
    ${osc(100, 990, 240, 150, P.cyan, 0.55)}
    ${osc(1600, 990, 240, 150, P.violet, 0.5)}
    ${steam(480, 900, 1.4, 0.12)}
    ${steam(1440, 900, 1.4, 0.1)}
  `;

  return `
<g data-layer="back">
  <rect width="1920" height="1080" fill="url(#${p}-base)"/>
  <ellipse cx="960" cy="470" rx="900" ry="560" fill="url(#${p}-glowCyan)"/>
  ${ribs}
  ${backWall}
</g>
<g data-layer="mid">
  ${core}
  ${pipes}
  ${floor}
</g>
<g data-layer="front">
  ${foreground}
  ${rain(50, 31, P.cyan, 0.08)}
</g>`;
}

/* ------------------------------------------------------------------ */
/* F2 — quorum chamber                                                 */
/* ------------------------------------------------------------------ */

function f2Body(p) {
  const windows = `
    ${archedWindow(120, 220, 280, 560, P.cyan, 0.4)}
    ${archedWindow(450, 260, 220, 520, P.violet, 0.3)}
    ${archedWindow(1520, 220, 280, 560, P.cyan, 0.4)}
    ${archedWindow(1250, 260, 220, 520, P.violet, 0.3)}
  `;

  const ceiling = `
    <path d="M0 0 L960 220 L1920 0 L1920 180 L960 400 L0 180 Z" fill="${P.oil}" opacity="0.8"/>
    <path d="M0 180 L960 400 L1920 180" fill="none" stroke="${P.brass}" stroke-width="10" opacity="0.6"/>
    ${gear(960, 120, 120, 14, P.brass, P.copper, 5, 0.7)}
    ${gear(960, 120, 80, 10, P.copper, P.brass, 3, 0.6)}
  `;

  const rings = `
    <g>
      <ellipse cx="960" cy="430" rx="430" ry="330" fill="url(#${p}-glowViolet)"/>
      <circle cx="960" cy="420" r="250" fill="none" stroke="${P.brass}" stroke-width="16" opacity="0.9"/>
      <circle cx="960" cy="420" r="206" fill="none" stroke="${P.copper}" stroke-width="6"/>
      <circle cx="960" cy="420" r="160" fill="none" stroke="${P.cyan}" stroke-width="4" stroke-dasharray="10 16" opacity="0.8"/>
      <circle cx="960" cy="420" r="110" fill="${P.oil}" stroke="${P.violet}" stroke-width="5"/>
      <circle cx="960" cy="420" r="64" fill="${P.cyan}" opacity="0.35"/>
      ${Array.from({ length: 3 }, (_, i) => {
        const r = 120 - i * 34;
        return `<circle cx="960" cy="${420 - i * 10}" r="${r}" fill="none" stroke="${i === 1 ? P.cyan : P.brass}" stroke-width="${i === 1 ? 8 : 4}" opacity="${0.9 - i * 0.15}" transform="rotate(${i * 18} 960 ${420 - i * 10})"/>`;
      }).join('')}
      ${Array.from({ length: 3 }, (_, i) => {
        const cx = 960 + (i - 1) * 330;
        const cy = 330 + i * 60;
        return `<g>
          <circle cx="${cx}" cy="${cy}" r="92" fill="none" stroke="${P.brass}" stroke-width="12" opacity="0.9"/>
          <circle cx="${cx}" cy="${cy}" r="70" fill="none" stroke="${i === 1 ? P.cyan : P.violet}" stroke-width="4" opacity="0.8"/>
          ${gear(cx, cy, 46, 10, P.brass, P.copper, 3, 0.8)}
        </g>`;
      }).join('')}
      ${Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2 + 0.4;
        return `<path d="M ${n(960 + Math.cos(a) * 180)} ${n(420 + Math.sin(a) * 180)} L ${n(960 + Math.cos(a) * 280)} ${n(420 + Math.sin(a) * 280)}" stroke="${P.cyan}" stroke-width="3" opacity="0.55"/>`;
      }).join('')}
      ${Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return `<circle cx="${n(960 + Math.cos(a) * 250)}" cy="${n(420 + Math.sin(a) * 250)}" r="7" fill="${P.amber}" opacity="0.8"/>`;
      }).join('')}
    </g>
  `;

  const dais = `
    <path d="M420 1080 L420 860 Q 960 760 1500 860 L1500 1080 Z" fill="${P.oil}" stroke="${P.brass}" stroke-width="8"/>
    <path d="M560 1080 L560 930 Q 960 840 1360 930 L1360 1080 Z" fill="${P.copper}" opacity="0.25"/>
    <path d="M0 1080 L0 980 Q 960 880 1920 980 L1920 1080 Z" fill="${P.oil}" opacity="0.9"/>
    ${Array.from({ length: 12 }, (_, i) => `<line x1="${n(960 + (i - 6) * 220)}" y1="1080" x2="${n(960 + (i - 6) * 420)}" y2="1080" stroke="${P.brass}" stroke-width="3" opacity="0.18"/>`).join('')}
  `;

  const rows = `
    ${Array.from({ length: 5 }, (_, row) => {
      const y = 820 + row * 44;
      return Array.from({ length: 7 }, (_, seat) => {
        const x = 300 + seat * 210 + (row % 2) * 60;
        return `<rect x="${x - 60}" y="${y}" width="120" height="34" rx="12" fill="${P.oil}" stroke="${P.copper}" stroke-width="3" opacity="${0.75 - row * 0.08}"/>`;
      }).join('');
    }).join('')}
  `;

  const beacon = `
    <circle cx="960" cy="120" r="26" fill="${P.red}" opacity="0.9"/>
    <circle cx="960" cy="120" r="60" fill="none" stroke="${P.red}" stroke-width="4" opacity="0.5"/>
    <circle cx="960" cy="120" r="100" fill="none" stroke="${P.red}" stroke-width="2" opacity="0.25"/>
  `;

  const foreground = `
    <path d="M0 1080 L0 940 Q 960 840 1920 940 L1920 1080 Z" fill="${P.oil}"/>
    <line x1="0" y1="940" x2="1920" y2="940" stroke="${P.brass}" stroke-width="6" opacity="0.45"/>
    ${steam(760, 900, 1.4, 0.1)}
    ${steam(1160, 900, 1.4, 0.1)}
    ${rain(40, 51, P.cyan, 0.07)}
  `;

  return `
<g data-layer="back">
  <rect width="1920" height="1080" fill="url(#${p}-base)"/>
  <ellipse cx="960" cy="430" rx="900" ry="560" fill="url(#${p}-glowViolet)"/>
  ${windows}
  ${ceiling}
</g>
<g data-layer="mid">
  ${rings}
  ${dais}
  ${rows}
  ${beacon}
</g>
<g data-layer="front">
  ${foreground}
</g>`;
}

/* ------------------------------------------------------------------ */
/* F3 — null-sink relay                                               */
/* ------------------------------------------------------------------ */

function f3Body(p) {
  const conduits = `
    ${curvePipe('M0 260 L520 260 Q 760 260 960 340 L1200 420 Q 1500 500 1920 500', 40, P.copper, 0.9)}
    ${curvePipe('M0 360 L420 360 Q 700 360 960 460 L1300 560 Q 1600 630 1920 630', 26, P.copper, 0.7)}
    ${curvePipe('M0 900 L300 900 Q 600 900 900 980 L1300 1060 L1920 1060', 30, P.brass, 0.6)}
    ${valve(360, 260, 48)}
    ${valve(1560, 630, 48)}
    ${gauge(700, 300, 72, -50)}
    ${gauge(1240, 660, 72, -120)}
  `;

  const units = `
    ${relayUnit(380, 620, 300, 420, P.cyan)}
    ${relayUnit(1540, 620, 300, 420, P.violet)}
    <g>
      <rect x="760" y="180" width="400" height="220" rx="16" fill="${P.oil}" stroke="${P.brass}" stroke-width="8"/>
      <rect x="790" y="210" width="340" height="160" fill="none" stroke="${P.copper}" stroke-width="3"/>
      <path d="M820 300 H1100" stroke="${P.cyan}" stroke-width="6" opacity="0.8"/>
      <path d="M820 340 H1040" stroke="${P.violet}" stroke-width="4" opacity="0.7"/>
      <circle cx="1060" cy="250" r="14" fill="${P.red}" opacity="0.9"/>
      <circle cx="1120" cy="250" r="14" fill="${P.cyan}" opacity="0.9"/>
    </g>
  `;

  const sink = `
    <g>
      <ellipse cx="960" cy="760" rx="520" ry="360" fill="url(#${p}-glowViolet)"/>
      <ellipse cx="960" cy="760" rx="420" ry="300" fill="none" stroke="${P.brass}" stroke-width="22" opacity="0.9"/>
      <ellipse cx="960" cy="760" rx="360" ry="250" fill="none" stroke="${P.copper}" stroke-width="8"/>
      <ellipse cx="960" cy="760" rx="300" ry="210" fill="none" stroke="${P.cyan}" stroke-width="5" stroke-dasharray="12 20" opacity="0.8"/>
      <path d="M660 760 A 300 210 0 1 1 1260 760 A 300 210 0 1 1 660 760" fill="none" stroke="${P.violet}" stroke-width="8" opacity="0.8"/>
      <path d="M720 760 A 240 170 0 1 0 1200 760 A 240 170 0 1 0 720 760" fill="none" stroke="${P.cyan}" stroke-width="4" opacity="0.7"/>
      <circle cx="960" cy="760" r="110" fill="${P.oil}" stroke="${P.violet}" stroke-width="6"/>
      <circle cx="960" cy="760" r="64" fill="${P.violet}" opacity="0.4"/>
      ${Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return `<line x1="${n(960 + Math.cos(a) * 280)}" y1="${n(760 + Math.sin(a) * 280)}" x2="${n(960 + Math.cos(a) * 380)}" y2="${n(760 + Math.sin(a) * 380)}" stroke="${P.brass}" stroke-width="5" opacity="0.7"/>`;
      }).join('')}
    </g>
  `;

  const streams = `
    ${Array.from({ length: 26 }, (_, i) => {
      const x = 180 + (i % 13) * 130;
      const y0 = 200 + (i % 7) * 110;
      return `<path d="M ${x} ${y0} q 40 60 -10 120 t -10 120" fill="none" stroke="${i % 4 === 0 ? P.red : P.cyan}" stroke-width="3" opacity="0.45"/>`;
    }).join('')}
    ${Array.from({ length: 60 }, (_, i) => {
      const x = rnd(i + 301) * 1920;
      const y = rnd(i + 401) * 1080;
      return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(1 + rnd(i + 501) * 2.4)}" fill="${i % 5 === 0 ? P.violet : P.cyan}" opacity="${n(0.2 + rnd(i + 601) * 0.5)}"/>`;
    }).join('')}
  `;

  const floor = `
    <path d="M0 980 L1920 980 L1920 1080 L0 1080 Z" fill="${P.oil}"/>
    <path d="M0 980 L1920 980" stroke="${P.brass}" stroke-width="8" opacity="0.5"/>
    ${Array.from({ length: 24 }, (_, i) => `<line x1="${(i * 80) % 1920}" y1="980" x2="${(i * 80) % 1920 + 60}" y2="1080" stroke="${P.copper}" stroke-width="6" opacity="0.35"/>`).join('')}
    <path d="M0 1040 L1920 1040" stroke="${P.red}" stroke-width="6" opacity="0.35" stroke-dasharray="24 18"/>
  `;

  const foreground = `
    <path d="M0 1080 L0 960 Q 960 880 1920 960 L1920 1080 Z" fill="${P.oil}"/>
    ${curvePipe('M0 940 Q 480 900 960 980 T 1920 940', 34, P.copper, 0.8)}
    ${steam(700, 940, 1.8, 0.12)}
    ${steam(1240, 940, 1.8, 0.1)}
    ${rain(50, 61, P.cyan, 0.08)}
  `;

  return `
<g data-layer="back">
  <rect width="1920" height="1080" fill="url(#${p}-base)"/>
  <ellipse cx="960" cy="700" rx="900" ry="600" fill="url(#${p}-glowViolet)"/>
  ${conduits}
</g>
<g data-layer="mid">
  ${units}
  ${sink}
  ${streams}
  ${floor}
</g>
<g data-layer="front">
  ${foreground}
</g>`;
}

/* ------------------------------------------------------------------ */
/* F4 — glass office                                                  */
/* ------------------------------------------------------------------ */

function f4Body(p) {
  const truss = `
    <path d="M0 0 L1920 0 L1920 140 L1720 260 L1520 140 L1320 260 L1120 140 L920 260 L720 140 L520 260 L320 140 L120 260 L0 140 Z" fill="${P.oil}" opacity="0.9"/>
    <path d="M0 140 L1920 140" stroke="${P.brass}" stroke-width="10" opacity="0.7"/>
    <path d="M120 260 L320 140 M520 260 L720 140 M920 260 L1120 140 M1320 260 L1520 140 M1720 260 L1920 140" stroke="${P.brass}" stroke-width="6" opacity="0.5"/>
  `;

  const windows = `
    ${archedWindow(140, 300, 260, 520, P.cyan, 0.45)}
    ${archedWindow(450, 320, 220, 500, P.violet, 0.35)}
    ${archedWindow(1250, 320, 220, 500, P.violet, 0.35)}
    ${archedWindow(1560, 300, 260, 520, P.cyan, 0.45)}
    <g>
      <rect x="720" y="330" width="480" height="480" fill="${P.oil}" stroke="${P.brass}" stroke-width="8"/>
      <rect x="750" y="360" width="420" height="420" fill="none" stroke="${P.copper}" stroke-width="3"/>
      <path d="M760 720 H1160" stroke="${P.cyan}" stroke-width="4" opacity="0.7"/>
      <path d="M760 680 H1040" stroke="${P.violet}" stroke-width="3" opacity="0.6"/>
      <path d="M760 640 H1120" stroke="${P.amber}" stroke-width="3" opacity="0.5"/>
      <circle cx="960" cy="560" r="80" fill="none" stroke="${P.cyan}" stroke-width="3" opacity="0.6"/>
    </g>
  `;

  const monitors = `
    ${monitor(180, 330, 340, 240, P.cyan, 0.55)}
    ${monitor(580, 300, 300, 220, P.violet, 0.5)}
    ${monitor(1040, 300, 300, 220, P.amber, 0.45)}
    ${monitor(1400, 340, 340, 240, P.cyan, 0.5)}
    <g>
      <rect x="620" y="600" width="720" height="260" rx="10" fill="${P.oil}" stroke="${P.red}" stroke-width="8"/>
      <rect x="650" y="630" width="660" height="200" fill="none" stroke="${P.copper}" stroke-width="3"/>
      <path d="M680 760 H1280" stroke="${P.red}" stroke-width="6" opacity="0.8"/>
      <path d="M680 720 H1160" stroke="${P.amber}" stroke-width="4" opacity="0.7"/>
      <circle cx="1240" cy="680" r="16" fill="${P.red}" opacity="0.9"/>
      <circle cx="1160" cy="680" r="16" fill="${P.cyan}" opacity="0.9"/>
    </g>
  `;

  const desk = `
    <path d="M0 1080 L0 820 Q 960 720 1920 820 L1920 1080 Z" fill="${P.oil}" stroke="${P.brass}" stroke-width="8"/>
    <path d="M0 860 Q 960 760 1920 860" fill="none" stroke="${P.copper}" stroke-width="6" opacity="0.8"/>
    <rect x="620" y="700" width="340" height="180" fill="${P.oil}" stroke="${P.brass}" stroke-width="6"/>
    <rect x="650" y="730" width="280" height="120" fill="none" stroke="${P.copper}" stroke-width="3"/>
    <path d="M680 790 H900" stroke="${P.cyan}" stroke-width="3" opacity="0.7"/>
    <path d="M680 820 H840" stroke="${P.violet}" stroke-width="3" opacity="0.6"/>
    <circle cx="1280" cy="780" r="60" fill="${P.red}" opacity="0.85"/>
    <circle cx="1280" cy="780" r="100" fill="none" stroke="${P.red}" stroke-width="4" opacity="0.5"/>
    <rect x="1420" y="740" width="180" height="120" fill="${P.oil}" stroke="${P.brass}" stroke-width="5"/>
    <path d="M1450 800 H1570" stroke="${P.amber}" stroke-width="4" opacity="0.7"/>
  `;

  const floor = `
    <path d="M0 1080 L0 900 Q 960 820 1920 900 L1920 1080 Z" fill="${P.oil}" opacity="0.95"/>
    <line x1="0" y1="900" x2="1920" y2="900" stroke="${P.brass}" stroke-width="4" opacity="0.3"/>
    ${Array.from({ length: 14 }, (_, i) => `<line x1="${n(960 + (i - 7) * 260)}" y1="900" x2="${n(960 + (i - 7) * 520)}" y2="1080" stroke="${P.brass}" stroke-width="2" opacity="0.12"/>`).join('')}
  `;

  const foreground = `
    ${desk}
    ${floor}
    ${steam(960, 900, 1.4, 0.08)}
    ${rain(30, 71, P.cyan, 0.06)}
  `;

  return `
<g data-layer="back">
  <rect width="1920" height="1080" fill="url(#${p}-base)"/>
  <ellipse cx="960" cy="520" rx="900" ry="560" fill="url(#${p}-glowAmber)"/>
  ${truss}
  ${windows}
</g>
<g data-layer="mid">
  ${monitors}
</g>
<g data-layer="front">
  ${foreground}
</g>`;
}

/* ------------------------------------------------------------------ */
/* F5 — green engine room                                              */
/* ------------------------------------------------------------------ */

function f5Body(p) {
  const overhead = `
    ${curvePipe('M0 220 L420 220 Q 700 220 960 300 L1300 400 Q 1600 470 1920 470', 46, P.copper, 0.9)}
    ${curvePipe('M0 340 L380 340 Q 700 340 960 440 L1400 560 Q 1650 620 1920 620', 28, P.copper, 0.7)}
    ${curvePipe('M0 1000 L300 1000 Q 700 1000 1100 920 L1500 840 L1920 840', 34, P.brass, 0.6)}
    ${valve(420, 220, 52)}
    ${valve(1500, 470, 52)}
    ${gauge(720, 280, 80, -40)}
    ${gauge(1220, 620, 80, -130)}
  `;

  const turbine = `
    <g>
      <ellipse cx="960" cy="560" rx="560" ry="420" fill="url(#${p}-glowAmber)"/>
      <circle cx="960" cy="540" r="330" fill="none" stroke="${P.brass}" stroke-width="22" opacity="0.92"/>
      <circle cx="960" cy="540" r="286" fill="none" stroke="${P.copper}" stroke-width="8"/>
      <g transform="translate(960 540)">
        ${Array.from({ length: 12 }, (_, i) => {
          const a = i * 30;
          return `<ellipse cx="0" cy="${-n(250 + (i % 3) * 26)}" rx="${n(46 + (i % 4) * 8)}" ry="${n(180 + (i % 5) * 24)}" fill="${i % 3 === 0 ? P.copper : P.brass}" stroke="${P.oil}" stroke-width="6" opacity="0.92" transform="rotate(${a})"/>`;
        }).join('')}
        <circle r="150" fill="${P.oil}" stroke="${P.cyan}" stroke-width="8"/>
        <circle r="110" fill="${P.amber}" opacity="0.5"/>
        <circle r="62" fill="${P.cyan}" opacity="0.85"/>
        <circle r="28" fill="${P.oil}"/>
        ${Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * Math.PI * 2;
          return `<line x1="${n(Math.cos(a) * 130)}" y1="${n(Math.sin(a) * 130)}" x2="${n(Math.cos(a) * 250)}" y2="${n(Math.sin(a) * 250)}" stroke="${P.brass}" stroke-width="5" opacity="0.8"/>`;
        }).join('')}
      </g>
      <circle cx="960" cy="540" r="360" fill="none" stroke="${P.cyan}" stroke-width="3" stroke-dasharray="2 20" opacity="0.6"/>
      ${gear(960, 940, 120, 14, P.brass, P.copper, 4, 0.35)}
    </g>
  `;

  const pipes = `
    ${curvePipe('M120 1080 L120 620 Q120 520 260 520 L700 520', 40, P.copper, 0.85)}
    ${curvePipe('M1800 1080 L1800 700 Q1800 600 1660 600 L1260 600', 38, P.copper, 0.8)}
    ${curvePipe('M420 1080 L420 760 Q420 700 540 700 L900 700', 24, P.brass, 0.55)}
    ${curvePipe('M1500 1080 L1500 820 Q1500 760 1380 760 L1020 760', 22, P.brass, 0.5)}
    ${valve(260, 520, 46)}
    ${valve(1700, 600, 46)}
  `;

  const floor = `
    <path d="M0 980 L1920 980 L1920 1080 L0 1080 Z" fill="${P.oil}"/>
    <path d="M0 980 L1920 980" stroke="${P.brass}" stroke-width="8" opacity="0.5"/>
    ${Array.from({ length: 30 }, (_, i) => `<line x1="${(i * 64) % 1920}" y1="980" x2="${(i * 64) % 1920 + 80}" y2="1080" stroke="${P.copper}" stroke-width="8" opacity="0.3"/>`).join('')}
    <path d="M0 1040 L1920 1040" stroke="${P.red}" stroke-width="6" opacity="0.3" stroke-dasharray="30 20"/>
  `;

  const heat = `
    ${Array.from({ length: 7 }, (_, i) => `<path d="M ${-100 + i * 320} 1080 Q ${0 + i * 320} 760 ${200 + i * 320} 520" fill="none" stroke="${P.amber}" stroke-width="18" opacity="${0.05 + (i % 3) * 0.03}"/>`).join('')}
    ${steam(600, 900, 2, 0.12)}
    ${steam(1320, 900, 2, 0.1)}
  `;

  const foreground = `
    <path d="M0 1080 L0 940 Q 960 860 1920 940 L1920 1080 Z" fill="${P.oil}"/>
    ${heat}
    ${floor}
    ${rain(30, 81, P.cyan, 0.06)}
  `;

  return `
<g data-layer="back">
  <rect width="1920" height="1080" fill="url(#${p}-base)"/>
  <ellipse cx="960" cy="600" rx="900" ry="600" fill="url(#${p}-glowAmber)"/>
  ${overhead}
</g>
<g data-layer="mid">
  ${turbine}
  ${pipes}
  ${floor}
</g>
<g data-layer="front">
  ${foreground}
</g>`;
}

/* ------------------------------------------------------------------ */
/* F6 — quorum rings / ballot tally                                    */
/* ------------------------------------------------------------------ */

function f6Body(p) {
  const ledgerColumns = Array.from({ length: 5 }, (_, i) => {
    const x = 140 + i * 360;
    return `<g opacity="0.9">
      <rect x="${x}" y="170" width="250" height="740" fill="${P.oil}" stroke="${P.brass}" stroke-width="4"/>
      <rect x="${x + 18}" y="196" width="${250 - 36}" height="690" fill="none" stroke="${P.copper}" stroke-width="2" opacity="0.7"/>
      ${Array.from({ length: 9 }, (_, j) => `<line x1="${x + 38}" y1="${260 + j * 64}" x2="${x + 212}" y2="${260 + j * 64}" stroke="${j % 3 === 0 ? P.cyan : P.copper}" stroke-width="3" opacity="${0.3 + (j % 3) * 0.14}"/>`).join('')}
      <circle cx="${x + 125}" cy="900" r="28" fill="none" stroke="${P.amber}" stroke-width="4"/>
      <circle cx="${x + 125}" cy="900" r="10" fill="${P.amber}" opacity="0.7"/>
    </g>`;
  }).join('');

  const rings = `
    <g>
      <ellipse cx="960" cy="470" rx="560" ry="420" fill="url(#${p}-glowAmber)"/>
      <circle cx="960" cy="460" r="320" fill="none" stroke="${P.brass}" stroke-width="22" opacity="0.92"/>
      <circle cx="960" cy="460" r="272" fill="none" stroke="${P.copper}" stroke-width="8"/>
      <circle cx="960" cy="460" r="220" fill="none" stroke="${P.cyan}" stroke-width="5" stroke-dasharray="14 22" opacity="0.85"/>
      <circle cx="960" cy="460" r="156" fill="${P.oil}" stroke="${P.amber}" stroke-width="7"/>
      <circle cx="960" cy="460" r="96" fill="${P.amber}" opacity="0.34"/>
      <circle cx="960" cy="460" r="48" fill="${P.cyan}" opacity="0.8"/>
      ${Array.from({ length: 3 }, (_, i) => {
        const cx = 960 + (i - 1) * 390;
        const cy = 340 + i * 110;
        return `<g>
          <circle cx="${cx}" cy="${cy}" r="112" fill="none" stroke="${P.brass}" stroke-width="14" opacity="0.9"/>
          <circle cx="${cx}" cy="${cy}" r="82" fill="none" stroke="${i === 1 ? P.cyan : P.amber}" stroke-width="5" opacity="0.9"/>
          ${gear(cx, cy, 48, 10, P.brass, P.copper, 3, 0.85)}
        </g>`;
      }).join('')}
      ${Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return `<line x1="${n(960 + Math.cos(a) * 250)}" y1="${n(460 + Math.sin(a) * 250)}" x2="${n(960 + Math.cos(a) * 360)}" y2="${n(460 + Math.sin(a) * 360)}" stroke="${P.brass}" stroke-width="5" opacity="0.7"/>`;
      }).join('')}
      ${Array.from({ length: 24 }, (_, i) => {
        const a = (i / 24) * Math.PI * 2 + 0.2;
        return `<circle cx="${n(960 + Math.cos(a) * 300)}" cy="${n(460 + Math.sin(a) * 300)}" r="${i % 5 === 0 ? 10 : 5}" fill="${i % 5 === 0 ? P.amber : P.cyan}" opacity="0.8"/>`;
      }).join('')}
    </g>
  `;

  const tallies = `
    <g>
      <path d="M360 1080 L360 820 Q 960 720 1560 820 L1560 1080 Z" fill="${P.oil}" stroke="${P.brass}" stroke-width="8"/>
      <path d="M520 1080 L520 900 Q 960 810 1400 900 L1400 1080 Z" fill="${P.copper}" opacity="0.28"/>
      ${Array.from({ length: 7 }, (_, i) => {
        const h = 120 + ((i * 97) % 220);
        const x = 560 + i * 110;
        return `<rect x="${x}" y="${1080 - h}" width="58" height="${h}" fill="${i % 3 === 0 ? P.cyan : i % 3 === 1 ? P.amber : P.brass}" opacity="0.82"/>
          <rect x="${x - 8}" y="${1080 - h - 18}" width="74" height="18" fill="${P.oil}" stroke="${P.copper}" stroke-width="2"/>`;
      }).join('')}
      <path d="M0 1080 L0 980 Q 960 880 1920 980 L1920 1080 Z" fill="${P.oil}" opacity="0.92"/>
    </g>
  `;

  const foreground = `
    <path d="M0 1080 L0 920 Q 960 820 1920 920 L1920 1080 Z" fill="${P.oil}"/>
    <line x1="0" y1="920" x2="1920" y2="920" stroke="${P.brass}" stroke-width="6" opacity="0.45"/>
    ${steam(720, 900, 1.4, 0.1)}
    ${steam(1220, 900, 1.4, 0.09)}
    ${rain(30, 61, P.cyan, 0.05)}
  `;

  return `
<g data-layer="back">
  <rect width="1920" height="1080" fill="url(#${p}-base)"/>
  <ellipse cx="960" cy="500" rx="940" ry="620" fill="url(#${p}-glowAmber)"/>
  <ellipse cx="960" cy="420" rx="760" ry="460" fill="url(#${p}-glowCyan)"/>
  ${ledgerColumns}
</g>
<g data-layer="mid">
  ${rings}
  ${tallies}
</g>
<g data-layer="front">
  ${foreground}
</g>`;
}

/* ------------------------------------------------------------------ */
/* F7 — mirror shards / byte grid                                      */
/* ------------------------------------------------------------------ */

function f7Body(p) {
  const grid = `
    <g opacity="0.34">
      ${Array.from({ length: 24 }, (_, i) => `<line x1="${i * 84}" y1="0" x2="${i * 84}" y2="1080" stroke="${P.cyan}" stroke-width="2" opacity="0.28"/>`).join('')}
      ${Array.from({ length: 14 }, (_, i) => `<line x1="0" y1="${i * 84}" x2="1920" y2="${i * 84}" stroke="${P.violet}" stroke-width="2" opacity="0.22"/>`).join('')}
    </g>
  `;

  const racks = `
    <g opacity="0.8">
      <rect x="120" y="180" width="420" height="720" fill="${P.oil}" stroke="${P.brass}" stroke-width="6"/>
      <rect x="150" y="210" width="360" height="660" fill="none" stroke="${P.copper}" stroke-width="3"/>
      ${Array.from({ length: 8 }, (_, row) => Array.from({ length: 5 }, (_, col) => `<rect x="${190 + col * 62}" y="${270 + row * 70}" width="40" height="44" fill="${row % 3 === 0 ? P.cyan : P.violet}" opacity="0.42"/>`).join('')).join('')}
      <rect x="1380" y="240" width="420" height="660" fill="${P.oil}" stroke="${P.brass}" stroke-width="6"/>
      <rect x="1410" y="270" width="360" height="600" fill="none" stroke="${P.copper}" stroke-width="3"/>
      ${Array.from({ length: 7 }, (_, row) => Array.from({ length: 4 }, (_, col) => `<rect x="${1470 + col * 76}" y="${340 + row * 80}" width="46" height="50" fill="${row % 4 === 0 ? P.amber : P.cyan}" opacity="0.36"/>`).join('')).join('')}
    </g>
  `;

  const shards = `
    <g>
      <ellipse cx="960" cy="540" rx="620" ry="440" fill="url(#${p}-glowCyan)"/>
      <polygon points="960,180 1320,420 1180,760 760,700 560,420" fill="${P.cyan}" opacity="0.16" stroke="${P.cyan}" stroke-width="6"/>
      <polygon points="960,260 1210,440 1100,710 820,660 690,430" fill="${P.violet}" opacity="0.18" stroke="${P.violet}" stroke-width="5"/>
      <polygon points="960,360 1110,500 1040,690 880,650 810,490" fill="${P.amber}" opacity="0.18" stroke="${P.amber}" stroke-width="4"/>
      <polygon points="960,140 1120,360 1040,620 880,560" fill="none" stroke="${P.cyan}" stroke-width="4" opacity="0.8"/>
      <polygon points="960,300 1240,520 1120,820 760,760" fill="none" stroke="${P.violet}" stroke-width="3" stroke-dasharray="12 18" opacity="0.8"/>
      <circle cx="960" cy="540" r="150" fill="${P.oil}" stroke="${P.brass}" stroke-width="12"/>
      <circle cx="960" cy="540" r="104" fill="none" stroke="${P.cyan}" stroke-width="5"/>
      <circle cx="960" cy="540" r="58" fill="${P.cyan}" opacity="0.55"/>
      ${Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2 + 0.3;
        const x = 960 + Math.cos(a) * 430;
        const y = 540 + Math.sin(a) * 320;
        return `<polygon points="${n(x)},${n(y - 34)} ${n(x + 46)},${n(y + 12)} ${n(x - 8)},${n(y + 46)}" fill="${i % 3 === 0 ? P.amber : P.cyan}" opacity="0.7" stroke="${P.oil}" stroke-width="3"/>`;
      }).join('')}
    </g>
  `;

  const foreground = `
    <g opacity="0.8">
      <rect x="0" y="0" width="90" height="1080" fill="${P.oil}" opacity="0.85"/>
      <rect x="1830" y="0" width="90" height="1080" fill="${P.oil}" opacity="0.85"/>
      <line x1="90" y1="0" x2="90" y2="1080" stroke="${P.brass}" stroke-width="4" opacity="0.5"/>
      <line x1="1830" y1="0" x2="1830" y2="1080" stroke="${P.brass}" stroke-width="4" opacity="0.5"/>
    </g>
    ${rain(40, 71, P.cyan, 0.06)}
    ${steam(500, 940, 1.2, 0.07)}
  `;

  return `
<g data-layer="back">
  <rect width="1920" height="1080" fill="url(#${p}-base)"/>
  <ellipse cx="960" cy="520" rx="900" ry="620" fill="url(#${p}-glowCyan)"/>
  <ellipse cx="960" cy="520" rx="700" ry="500" fill="url(#${p}-glowViolet)"/>
  ${grid}
  ${racks}
</g>
<g data-layer="mid">
  ${shards}
</g>
<g data-layer="front">
  ${foreground}
</g>`;
}

/* ------------------------------------------------------------------ */
/* F8 — triage grid / audit scanner                                    */
/* ------------------------------------------------------------------ */

function f8Body(p) {
  const wallPanels = Array.from({ length: 6 }, (_, row) => Array.from({ length: 8 }, (_, col) => {
    const x = 90 + col * 220;
    const y = 130 + row * 130;
    return `<g opacity="${0.45 + (row % 3) * 0.12}">
      <rect x="${x}" y="${y}" width="170" height="96" fill="${P.oil}" stroke="${P.brass}" stroke-width="3"/>
      <rect x="${x + 12}" y="${y + 12}" width="${170 - 24}" height="${96 - 24}" fill="none" stroke="${row % 2 === 0 ? P.cyan : P.amber}" stroke-width="2" opacity="0.65"/>
      <circle cx="${x + 42}" cy="${y + 42}" r="14" fill="${row % 3 === 0 ? P.amber : P.cyan}" opacity="0.75"/>
      <path d="M${x + 76} ${y + 64} h${90}" stroke="${P.copper}" stroke-width="4" opacity="0.6"/>
    </g>`;
  }).join('')).join('');

  const firewall = `
    <g opacity="0.5">
      ${Array.from({ length: 32 }, (_, i) => `<line x1="${(i % 8) * 240}" y1="${Math.floor(i / 8) * 120}" x2="${(i % 8) * 240 + 120}" y2="${Math.floor(i / 8) * 120 + 120}" stroke="${P.cyan}" stroke-width="4" opacity="0.35"/>`).join('')}
    </g>
  `;

  const scanner = `
    <g>
      <path d="M960 720 L360 1080 L1560 1080 Z" fill="${P.amber}" opacity="0.12"/>
      <path d="M960 720 L560 1080 L1360 1080 Z" fill="none" stroke="${P.cyan}" stroke-width="5" opacity="0.7"/>
      <ellipse cx="960" cy="700" rx="460" ry="340" fill="url(#${p}-glowAmber)"/>
      <circle cx="960" cy="690" r="250" fill="none" stroke="${P.brass}" stroke-width="18" opacity="0.9"/>
      <circle cx="960" cy="690" r="204" fill="none" stroke="${P.cyan}" stroke-width="6" stroke-dasharray="14 22" opacity="0.9"/>
      <circle cx="960" cy="690" r="140" fill="${P.oil}" stroke="${P.amber}" stroke-width="7"/>
      <circle cx="960" cy="690" r="82" fill="${P.cyan}" opacity="0.55"/>
      ${Array.from({ length: 16 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2;
        return `<line x1="${n(960 + Math.cos(a) * 210)}" y1="${n(690 + Math.sin(a) * 210)}" x2="${n(960 + Math.cos(a) * 310)}" y2="${n(690 + Math.sin(a) * 310)}" stroke="${P.brass}" stroke-width="5" opacity="0.7"/>`;
      }).join('')}
      ${relayUnit(300, 760, 300, 360, P.cyan)}
      ${relayUnit(1620, 760, 300, 360, P.violet)}
    </g>
  `;

  const floorGrid = `
    <g>
      <path d="M0 980 L1920 980 L1920 1080 L0 1080 Z" fill="${P.oil}"/>
      ${Array.from({ length: 18 }, (_, i) => `<line x1="${(i * 110) % 1920}" y1="980" x2="${(i * 110) % 1920 + 240}" y2="1080" stroke="${P.brass}" stroke-width="4" opacity="0.24"/>`).join('')}
      <path d="M0 1040 H1920" stroke="${P.red}" stroke-width="6" opacity="0.3" stroke-dasharray="26 18"/>
    </g>
  `;

  const foreground = `
    <path d="M0 1080 L0 940 Q 960 850 1920 940 L1920 1080 Z" fill="${P.oil}"/>
    ${floorGrid}
    ${steam(660, 900, 1.4, 0.1)}
    ${steam(1260, 900, 1.4, 0.09)}
    ${rain(30, 81, P.cyan, 0.05)}
  `;

  return `
<g data-layer="back">
  <rect width="1920" height="1080" fill="url(#${p}-base)"/>
  <ellipse cx="960" cy="520" rx="920" ry="620" fill="url(#${p}-glowAmber)"/>
  <ellipse cx="960" cy="480" rx="760" ry="520" fill="url(#${p}-glowCyan)"/>
  ${wallPanels}
  ${firewall}
</g>
<g data-layer="mid">
  ${scanner}
  ${floorGrid}
</g>
<g data-layer="front">
  ${foreground}
</g>`;
}

/* ------------------------------------------------------------------ */
/* F9 — audit stack / certification                                    */
/* ------------------------------------------------------------------ */

function f9Body(p) {
  const shelves = `
    <g opacity="0.9">
      ${Array.from({ length: 4 }, (_, row) => {
        const y = 220 + row * 170;
        return `<g>
          <rect x="160" y="${y}" width="1600" height="26" fill="${P.oil}" stroke="${P.brass}" stroke-width="5"/>
          ${Array.from({ length: 8 }, (_, col) => {
            const x = 220 + col * 190;
            const h = 140 + ((row * 37 + col * 53) % 120);
            return `<rect x="${x}" y="${y - h}" width="118" height="${h}" fill="${col % 4 === 0 ? P.copper : P.oil}" stroke="${P.brass}" stroke-width="3" opacity="${0.82 - row * 0.08}"/>`;
          }).join('')}
        </g>`;
      }).join('')}
      <path d="M0 1080 L0 900 Q 960 820 1920 900 L1920 1080 Z" fill="${P.oil}" opacity="0.95"/>
    </g>
  `;

  const seals = `
    <g>
      <ellipse cx="960" cy="560" rx="600" ry="440" fill="url(#${p}-glowAmber)"/>
      <circle cx="960" cy="560" r="330" fill="none" stroke="${P.brass}" stroke-width="20" opacity="0.92"/>
      <circle cx="960" cy="560" r="282" fill="none" stroke="${P.copper}" stroke-width="8"/>
      <circle cx="960" cy="560" r="230" fill="none" stroke="${P.cyan}" stroke-width="4" stroke-dasharray="12 24" opacity="0.85"/>
      <circle cx="960" cy="560" r="170" fill="${P.oil}" stroke="${P.amber}" stroke-width="7"/>
      <circle cx="960" cy="560" r="112" fill="${P.amber}" opacity="0.3"/>
      <circle cx="960" cy="560" r="60" fill="${P.cyan}" opacity="0.6"/>
      ${Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return `<line x1="${n(960 + Math.cos(a) * 250)}" y1="${n(560 + Math.sin(a) * 250)}" x2="${n(960 + Math.cos(a) * 360)}" y2="${n(560 + Math.sin(a) * 360)}" stroke="${P.brass}" stroke-width="6" opacity="0.7"/>`;
      }).join('')}
      <path d="M880 560 H1040 M960 480 V640" stroke="${P.oil}" stroke-width="12" opacity="0.8"/>
      <path d="M900 560 H1020 M960 500 V620" stroke="${P.cyan}" stroke-width="4" opacity="0.8"/>
    </g>
  `;

  const stack = `
    <g>
      ${Array.from({ length: 7 }, (_, i) => `<rect x="${560 + i * 22}" y="${760 - i * 26}" width="800" height="180" fill="${i % 2 === 0 ? P.oil : P.copper}" stroke="${P.brass}" stroke-width="4" opacity="0.94" transform="rotate(${-2 + i * 2} 960 850)"/>`).join('')}
      <path d="M0 1080 L0 980 Q 960 890 1920 980 L1920 1080 Z" fill="${P.oil}" opacity="0.92"/>
    </g>
  `;

  const foreground = `
    <path d="M0 1080 L0 960 Q 960 880 1920 960 L1920 1080 Z" fill="${P.oil}"/>
    ${steam(700, 920, 1.3, 0.09)}
    ${steam(1240, 920, 1.3, 0.08)}
    ${rain(24, 91, P.cyan, 0.04)}
  `;

  return `
<g data-layer="back">
  <rect width="1920" height="1080" fill="url(#${p}-base)"/>
  <ellipse cx="960" cy="540" rx="920" ry="620" fill="url(#${p}-glowAmber)"/>
  <ellipse cx="960" cy="500" rx="760" ry="520" fill="url(#${p}-glowCyan)"/>
  ${shelves}
</g>
<g data-layer="mid">
  ${seals}
  ${stack}
</g>
<g data-layer="front">
  ${foreground}
</g>`;
}

/* ------------------------------------------------------------------ */
/* F10 — ledger graph / hash chain                                     */
/* ------------------------------------------------------------------ */

function f10Body(p) {
  const constellation = `
    <g opacity="0.8">
      ${Array.from({ length: 34 }, (_, i) => {
        const x = rnd(i + 401) * 1920;
        const y = rnd(i + 501) * 1080;
        return `<circle cx="${n(x)}" cy="${n(y)}" r="${i % 6 === 0 ? 9 : 4}" fill="${i % 5 === 0 ? P.amber : P.cyan}" opacity="0.7"/>`;
      }).join('')}
      ${Array.from({ length: 30 }, (_, i) => {
        const x1 = rnd(i + 601) * 1920;
        const y1 = rnd(i + 701) * 1080;
        const x2 = rnd(i + 801) * 1920;
        const y2 = rnd(i + 901) * 1080;
        return `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${i % 4 === 0 ? P.violet : P.cyan}" stroke-width="2" opacity="0.22"/>`;
      }).join('')}
    </g>
  `;

  const ledgerPages = `
    <g opacity="0.8">
      ${Array.from({ length: 5 }, (_, i) => `<rect x="${180 + i * 340}" y="${220 + (i % 2) * 80}" width="240" height="620" fill="${P.oil}" stroke="${P.brass}" stroke-width="4" transform="rotate(${-3 + i * 3} ${300 + i * 340} ${530})"/>`).join('')}
      <path d="M0 1080 L0 940 Q 960 860 1920 940 L1920 1080 Z" fill="${P.oil}" opacity="0.95"/>
    </g>
  `;

  const graph = `
    <g>
      <ellipse cx="960" cy="540" rx="620" ry="430" fill="url(#${p}-glowViolet)"/>
      <circle cx="960" cy="540" r="320" fill="none" stroke="${P.brass}" stroke-width="18" opacity="0.9"/>
      <circle cx="960" cy="540" r="260" fill="none" stroke="${P.cyan}" stroke-width="5" stroke-dasharray="10 20" opacity="0.85"/>
      ${Array.from({ length: 18 }, (_, i) => {
        const a = (i / 18) * Math.PI * 2;
        const x = 960 + Math.cos(a) * 290;
        const y = 540 + Math.sin(a) * 250;
        return `<g>
          <circle cx="${n(x)}" cy="${n(y)}" r="16" fill="${P.oil}" stroke="${i % 3 === 0 ? P.amber : P.cyan}" stroke-width="5"/>
          <circle cx="${n(x)}" cy="${n(y)}" r="6" fill="${i % 3 === 0 ? P.amber : P.cyan}" opacity="0.9"/>
        </g>`;
      }).join('')}
      ${Array.from({ length: 24 }, (_, i) => {
        const a1 = (i / 18) * Math.PI * 2;
        const a2 = ((i * 7 + 3) % 18 / 18) * Math.PI * 2;
        return `<line x1="${n(960 + Math.cos(a1) * 290)}" y1="${n(540 + Math.sin(a1) * 250)}" x2="${n(960 + Math.cos(a2) * 290)}" y2="${n(540 + Math.sin(a2) * 250)}" stroke="${i % 3 === 0 ? P.violet : P.cyan}" stroke-width="2" opacity="0.35"/>`;
      }).join('')}
      <circle cx="960" cy="540" r="120" fill="${P.oil}" stroke="${P.amber}" stroke-width="8"/>
      <circle cx="960" cy="540" r="72" fill="${P.violet}" opacity="0.45"/>
      <circle cx="960" cy="540" r="34" fill="${P.cyan}" opacity="0.8"/>
      ${Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return `<line x1="${n(960 + Math.cos(a) * 120)}" y1="${n(540 + Math.sin(a) * 120)}" x2="${n(960 + Math.cos(a) * 240)}" y2="${n(540 + Math.sin(a) * 240)}" stroke="${P.brass}" stroke-width="4" opacity="0.7"/>`;
      }).join('')}
    </g>
  `;

  const foreground = `
    <path d="M0 1080 L0 960 Q 960 880 1920 960 L1920 1080 Z" fill="${P.oil}"/>
    ${rain(34, 101, P.cyan, 0.05)}
    ${steam(600, 920, 1.2, 0.07)}
  `;

  return `
<g data-layer="back">
  <rect width="1920" height="1080" fill="url(#${p}-base)"/>
  <ellipse cx="960" cy="540" rx="940" ry="620" fill="url(#${p}-glowViolet)"/>
  <ellipse cx="960" cy="500" rx="760" ry="520" fill="url(#${p}-glowCyan)"/>
  ${constellation}
  ${ledgerPages}
</g>
<g data-layer="mid">
  ${graph}
</g>
<g data-layer="front">
  ${foreground}
</g>`;
}

/* ------------------------------------------------------------------ */
/* F11 — quantum fringe / interference                                */
/* ------------------------------------------------------------------ */

function f11Body(p) {
  const bitGrid = `
    <g opacity="0.36">
      ${Array.from({ length: 30 }, (_, i) => `<line x1="${i * 66}" y1="0" x2="${i * 66}" y2="1080" stroke="${P.violet}" stroke-width="2" opacity="0.3"/>`).join('')}
      ${Array.from({ length: 18 }, (_, i) => `<line x1="0" y1="${i * 66}" x2="1920" y2="${i * 66}" stroke="${P.cyan}" stroke-width="2" opacity="0.24"/>`).join('')}
    </g>
  `;

  const horizon = `
    <g>
      <path d="M0 720 Q 480 620 960 700 T 1920 680 L1920 1080 L0 1080 Z" fill="${P.oil}" opacity="0.96"/>
      <path d="M0 720 Q 480 620 960 700 T 1920 680" fill="none" stroke="${P.brass}" stroke-width="8" opacity="0.6"/>
      <path d="M0 780 Q 480 700 960 780 T 1920 760" fill="none" stroke="${P.violet}" stroke-width="4" opacity="0.5"/>
      ${Array.from({ length: 16 }, (_, i) => `<circle cx="${(i * 137) % 1920}" cy="${620 + (i % 5) * 40}" r="${i % 4 === 0 ? 12 : 5}" fill="${i % 3 === 0 ? P.amber : P.cyan}" opacity="0.55"/>`).join('')}
    </g>
  `;

  const fringes = `
    <g>
      <ellipse cx="960" cy="560" rx="620" ry="440" fill="url(#${p}-glowViolet)"/>
      ${Array.from({ length: 7 }, (_, i) => {
        const r = 150 + i * 74;
        return `<ellipse cx="960" cy="560" rx="${r}" ry="${r * 0.62}" fill="none" stroke="${i % 2 === 0 ? P.violet : P.cyan}" stroke-width="${i === 3 ? 10 : 4}" opacity="${0.75 - i * 0.07}" transform="rotate(${i * 9} 960 560)"/>`;
      }).join('')}
      <circle cx="960" cy="560" r="190" fill="${P.oil}" stroke="${P.brass}" stroke-width="14"/>
      <circle cx="960" cy="560" r="132" fill="none" stroke="${P.cyan}" stroke-width="5"/>
      <circle cx="960" cy="560" r="76" fill="${P.violet}" opacity="0.5"/>
      <circle cx="960" cy="560" r="34" fill="${P.amber}" opacity="0.85"/>
      ${Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2 + 0.4;
        return `<polygon points="${n(960 + Math.cos(a) * 430)},${n(560 + Math.sin(a) * 320)} ${n(960 + Math.cos(a + 0.18) * 470)},${n(560 + Math.sin(a + 0.18) * 350)} ${n(960 + Math.cos(a - 0.12) * 470)},${n(560 + Math.sin(a - 0.12) * 350)}" fill="${i % 3 === 0 ? P.amber : P.violet}" opacity="0.65"/>`;
      }).join('')}
    </g>
  `;

  const foreground = `
    <path d="M0 1080 L0 980 Q 960 900 1920 980 L1920 1080 Z" fill="${P.oil}"/>
    ${rain(40, 111, P.cyan, 0.05)}
    ${steam(760, 930, 1.2, 0.07)}
  `;

  return `
<g data-layer="back">
  <rect width="1920" height="1080" fill="url(#${p}-base)"/>
  <ellipse cx="960" cy="540" rx="940" ry="620" fill="url(#${p}-glowViolet)"/>
  <ellipse cx="960" cy="500" rx="760" ry="520" fill="url(#${p}-glowCyan)"/>
  ${bitGrid}
  ${horizon}
</g>
<g data-layer="mid">
  ${fringes}
</g>
<g data-layer="front">
  ${foreground}
</g>`;
}

/* ------------------------------------------------------------------ */
/* F12 — court sunrise / harbor                                        */
/* ------------------------------------------------------------------ */

function f12Body(p) {
  const wood = `
    <g opacity="0.9">
      ${Array.from({ length: 9 }, (_, i) => `<line x1="${i * 220}" y1="0" x2="${i * 220 - 120}" y2="1080" stroke="${P.copper}" stroke-width="18" opacity="0.5"/>`).join('')}
      <path d="M0 0 H1920 V180 H0 Z" fill="${P.copper}" opacity="0.35"/>
      <path d="M0 1080 V900 H1920 V1080 Z" fill="${P.oil}" opacity="0.95"/>
    </g>
  `;

  const harbor = `
    <g>
      <path d="M0 760 Q 480 680 960 760 T 1920 740 L1920 1080 L0 1080 Z" fill="${P.oil}" opacity="0.98"/>
      <path d="M0 760 Q 480 680 960 760 T 1920 740" fill="none" stroke="${P.brass}" stroke-width="8" opacity="0.65"/>
      <path d="M0 820 Q 480 750 960 820 T 1920 800" fill="none" stroke="${P.copper}" stroke-width="4" opacity="0.5"/>
      <path d="M620 760 V560 H1300 V760" fill="none" stroke="${P.brass}" stroke-width="14" opacity="0.8"/>
      <path d="M680 560 H1240" stroke="${P.brass}" stroke-width="10" opacity="0.8"/>
      <path d="M720 560 L960 380 L1200 560" fill="none" stroke="${P.copper}" stroke-width="8" opacity="0.8"/>
      <circle cx="960" cy="420" r="110" fill="${P.amber}" opacity="0.85"/>
      <circle cx="960" cy="420" r="170" fill="none" stroke="${P.amber}" stroke-width="4" opacity="0.5"/>
      ${Array.from({ length: 12 }, (_, i) => `<rect x="${260 + i * 130}" y="${820 + (i % 3) * 40}" width="70" height="260" fill="${P.oil}" stroke="${P.copper}" stroke-width="4" opacity="0.8"/>`).join('')}
    </g>
  `;

  const columns = `
    <g>
      <path d="M420 1080 V360 Q 960 180 1500 360 V1080 Z" fill="${P.oil}" stroke="${P.brass}" stroke-width="14"/>
      <path d="M560 1080 V420 Q 960 260 1360 420 V1080 Z" fill="${P.copper}" opacity="0.35"/>
      <path d="M0 1080 V760 Q 960 620 1920 760 V1080 Z" fill="${P.oil}" opacity="0.92"/>
      ${Array.from({ length: 12 }, (_, i) => `<line x1="${n(960 + (i - 6) * 240)}" y1="1080" x2="${n(960 + (i - 6) * 460)}" y2="1080" stroke="${P.brass}" stroke-width="3" opacity="0.22"/>`).join('')}
    </g>
  `;

  const foreground = `
    <path d="M0 1080 L0 980 Q 960 900 1920 980 L1920 1080 Z" fill="${P.oil}"/>
    ${steam(700, 940, 1.2, 0.08)}
    ${rain(24, 121, P.cyan, 0.04)}
  `;

  return `
<g data-layer="back">
  <rect width="1920" height="1080" fill="url(#${p}-base)"/>
  <ellipse cx="960" cy="620" rx="940" ry="620" fill="url(#${p}-glowAmber)"/>
  ${wood}
  ${harbor}
</g>
<g data-layer="mid">
  ${columns}
</g>
<g data-layer="front">
  ${foreground}
</g>`;
}

/* ------------------------------------------------------------------ */
/* Fallbacks                                                          */
/* ------------------------------------------------------------------ */

function fallbackBackground(p) {
  return backgroundSVG({
    key: p,
    title: 'Deterministic fallback scene',
    desc: 'A flat brass-and-oil gradient with a cyan gear mark and a dashed data ring, used when a scene background is missing or fails to load.',
    body: `<g data-layer="back">
  <rect width="1920" height="1080" fill="url(#${p}-base)"/>
  <ellipse cx="960" cy="520" rx="700" ry="460" fill="url(#${p}-glowCyan)"/>
</g>
<g data-layer="mid">
  <circle cx="960" cy="520" r="260" fill="none" stroke="${P.brass}" stroke-width="14" opacity="0.8"/>
  <circle cx="960" cy="520" r="200" fill="none" stroke="${P.cyan}" stroke-width="4" stroke-dasharray="8 18" opacity="0.8"/>
  ${gear(960, 520, 150, 12, P.brass, P.copper, 5, 0.9)}
  <circle cx="960" cy="520" r="70" fill="${P.oil}" stroke="${P.cyan}" stroke-width="6"/>
  <path d="M960 430 H1120 M1120 520 H960 M960 610 H800 M800 520 H960" stroke="${P.amber}" stroke-width="6" opacity="0.8"/>
</g>
<g data-layer="front">
  <path d="M0 1080 L0 940 Q 960 840 1920 940 L1920 1080 Z" fill="${P.oil}"/>
</g>`,
  });
}

function fallbackPortrait(p) {
  const soft = `<filter id="${p}-soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="12"/></filter>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800" viewBox="0 0 640 800" role="img" aria-labelledby="${p}-title ${p}-desc">
<title id="${p}-title">Deterministic fallback portrait</title>
<desc id="${p}-desc">A neutral brass gear and dark coat silhouette on a transparent background, used when a character portrait is missing or fails to load.</desc>
<defs>${soft}</defs>
<path d="M120 800 C140 650 220 590 320 590 C420 590 500 650 520 800 Z" fill="${P.oil}" stroke="${P.copper}" stroke-width="6"/>
<path d="M250 600 L320 700 L390 600" fill="none" stroke="${P.brass}" stroke-width="8" opacity="0.8"/>
${gear(320, 430, 180, 12, P.brass, P.copper, 6, 0.95)}
<circle cx="320" cy="430" r="110" fill="${P.oil}" stroke="${P.cyan}" stroke-width="6"/>
<circle cx="320" cy="430" r="60" fill="${P.amber}" opacity="0.6"/>
<circle cx="320" cy="430" r="26" fill="${P.oil}"/>
</svg>`;
}

/* ------------------------------------------------------------------ */
/* Portraits                                                          */
/* ------------------------------------------------------------------ */

function portraitDefs(p, extra = '') {
  return `<defs>
    <filter id="${p}-soft" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="12"/>
    </filter>
    <radialGradient id="${p}-glowCyan" cx="50%" cy="45%" r="55%">
      <stop offset="0%" stop-color="${P.cyan}" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="${P.cyan}" stop-opacity="0"/>
    </radialGradient>
    ${extra}
  </defs>`;
}

function headBase() {
  return `
    <path d="M286 438 L354 438 L366 566 L274 566 Z" fill="${P.amber}"/>
    <path d="M330 440 L366 566 L330 566 Z" fill="${P.copper}" opacity="0.55"/>
    <path d="M214 318 C214 236 256 172 320 172 C384 172 426 236 426 318 C426 400 384 468 320 470 C256 468 214 400 214 318 Z" fill="${P.amber}"/>
    <path d="M218 330 C220 404 262 462 320 464 C292 430 276 372 280 316 C258 300 236 310 218 330 Z" fill="${P.copper}" opacity="0.35"/>
    <circle cx="214" cy="342" r="18" fill="${P.amber}" stroke="${P.copper}" stroke-width="4"/>
    <circle cx="426" cy="342" r="18" fill="${P.amber}" stroke="${P.copper}" stroke-width="4"/>
    <path d="M214 342 q-14 6 -18 20" fill="none" stroke="${P.copper}" stroke-width="4" opacity="0.8"/>
    <path d="M426 342 q14 6 18 20" fill="none" stroke="${P.copper}" stroke-width="4" opacity="0.8"/>
  `;
}

function shoulders(trims = true) {
  return `
    <path d="M108 800 C128 646 214 578 320 578 C426 578 512 646 532 800 Z" fill="${P.oil}" stroke="${P.copper}" stroke-width="6"/>
    <path d="M236 606 C270 640 370 640 404 606 L424 800 L216 800 Z" fill="${P.oil}" stroke="${P.brass}" stroke-width="4" opacity="0.9"/>
    <path d="M320 600 L320 800" stroke="${P.copper}" stroke-width="5" opacity="0.7"/>
    ${trims ? `<path d="M250 596 Q320 636 390 596" fill="none" stroke="${P.brass}" stroke-width="8" opacity="0.9"/>` : ''}
  `;
}

function gearBadge(cx = 320, cy = 690, r = 34) {
  return `${gear(cx, cy, r, 8, P.brass, P.copper, 3, 0.95)}
    <circle cx="${cx}" cy="${cy}" r="${r * 0.45}" fill="${P.oil}" stroke="${P.amber}" stroke-width="3"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.16}" fill="${P.cyan}"/>`;
}

function eye(cx, cy, w, h, sclera = P.amber, pupil = P.oil, glint = P.cyan) {
  return `<path d="M ${n(cx - w / 2)} ${n(cy)} Q ${n(cx)} ${n(cy - h)} ${n(cx + w / 2)} ${n(cy)} Q ${n(cx)} ${n(cy + h * 0.55)} ${n(cx - w / 2)} ${n(cy)} Z" fill="${sclera}" stroke="${P.copper}" stroke-width="2"/>
    <circle cx="${cx}" cy="${n(cy + h * 0.1)}" r="${n(Math.max(4, h * 0.32))}" fill="${pupil}"/>
    <circle cx="${n(cx - w * 0.12)}" cy="${n(cy - h * 0.28)}" r="${n(Math.max(1.5, h * 0.11))}" fill="${glint}" opacity="0.9"/>`;
}

function brow(x1, y1, x2, y2, color = P.brass, opacity = 0.9, w = 7) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${w}" stroke-linecap="round" opacity="${opacity}"/>`;
}

function mouth(kind = 'smile', cx = 320, cy = 410) {
  if (kind === 'flat') {
    return `<path d="M ${cx - 24} ${cy} Q ${cx} ${cy + 5} ${cx + 24} ${cy}" fill="none" stroke="${P.copper}" stroke-width="5" stroke-linecap="round"/>`;
  }
  if (kind === 'open') {
    return `<ellipse cx="${cx}" cy="${cy + 10}" rx="18" ry="16" fill="${P.oil}" stroke="${P.brass}" stroke-width="4"/>
      <path d="M ${cx - 12} ${cy + 22} q 12 10 24 0" fill="none" stroke="${P.copper}" stroke-width="4" opacity="0.8"/>`;
  }
  if (kind === 'frown') {
    return `<path d="M ${cx - 24} ${cy + 10} Q ${cx} ${cy - 8} ${cx + 24} ${cy + 10}" fill="none" stroke="${P.copper}" stroke-width="5" stroke-linecap="round"/>`;
  }
  return `<path d="M ${cx - 26} ${cy} Q ${cx} ${cy + 20} ${cx + 26} ${cy}" fill="none" stroke="${P.copper}" stroke-width="5" stroke-linecap="round"/>`;
}

/* ---- Elias ---- */

function eliasPortrait(key, expression) {
  const focused = expression === 'focused';
  const alert = expression === 'alert';
  const gogglesY = focused ? 296 : 224;
  const eyeY = focused ? 320 : 314;
  const eyeH = focused ? 10 : alert ? 26 : 18;
  const browY = alert ? 272 : focused ? 288 : 294;
  const mouthKind = alert ? 'open' : focused ? 'flat' : 'smile';
  const extra = alert
    ? `<radialGradient id="${key}-glowRed" cx="50%" cy="75%" r="55%"><stop offset="0%" stop-color="${P.red}" stop-opacity="0.26"/><stop offset="100%" stop-color="${P.red}" stop-opacity="0"/></radialGradient>`
    : '';
  const body = `
    <ellipse cx="320" cy="700" rx="330" ry="330" fill="url(#${key}-glowCyan)" opacity="${alert ? 0.6 : 0.9}"/>
    ${alert ? `<ellipse cx="320" cy="760" rx="420" ry="330" fill="url(#${key}-glowRed)"/>` : ''}
    ${shoulders()}
    ${alert ? gearBadge(320, 700, 40) : gearBadge()}
    <path d="M214 330 C206 220 254 158 320 158 C386 158 434 220 428 330 C420 250 388 214 320 214 C252 214 220 250 214 330 Z" fill="${P.oil}"/>
    <path d="M224 292 C240 212 278 182 320 182 C362 182 400 212 416 292" fill="none" stroke="${P.brass}" stroke-width="8" opacity="0.55"/>
    ${headBase()}
    ${eye(268, eyeY, 52, eyeH)}
    ${eye(372, eyeY, 52, eyeH)}
    ${brow(236, browY - 14, 300, browY - 6, P.brass, 0.95, 8)}
    ${brow(340, browY - 6, 404, browY - 14, P.brass, 0.95, 8)}
    ${mouth(mouthKind)}
    <g>
      <path d="M 214 ${gogglesY} Q 320 ${gogglesY - 58} 426 ${gogglesY}" fill="none" stroke="${P.brass}" stroke-width="14" stroke-linecap="round"/>
      <circle cx="268" cy="${gogglesY + 26}" r="42" fill="${P.oil}" stroke="${P.brass}" stroke-width="14"/>
      <circle cx="268" cy="${gogglesY + 26}" r="30" fill="${focused ? P.oil : P.amber}" opacity="${focused ? 1 : 0.55}" stroke="${P.copper}" stroke-width="4"/>
      <path d="M 250 ${gogglesY + 14} Q 266 ${gogglesY + 4} 284 ${gogglesY + 16}" fill="none" stroke="${P.cyan}" stroke-width="5" opacity="0.9"/>
      <circle cx="372" cy="${gogglesY + 26}" r="42" fill="${P.oil}" stroke="${P.brass}" stroke-width="14"/>
      <circle cx="372" cy="${gogglesY + 26}" r="30" fill="${focused ? P.oil : P.amber}" opacity="${focused ? 1 : 0.55}" stroke="${P.copper}" stroke-width="4"/>
      <path d="M 354 ${gogglesY + 14} Q 370 ${gogglesY + 4} 388 ${gogglesY + 16}" fill="none" stroke="${P.cyan}" stroke-width="5" opacity="0.9"/>
      <path d="M 310 ${gogglesY + 26} Q 320 ${gogglesY + 10} 330 ${gogglesY + 26}" fill="none" stroke="${P.brass}" stroke-width="12"/>
      <path d="M 224 ${gogglesY + 24} L 206 ${gogglesY + 20} M 416 ${gogglesY + 24} L 434 ${gogglesY + 20}" stroke="${P.brass}" stroke-width="12" stroke-linecap="round"/>
    </g>
    <path d="M292 470 Q320 486 348 470" fill="none" stroke="${P.oil}" stroke-width="7" stroke-linecap="round"/>
  `;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800" viewBox="0 0 640 800" role="img" aria-labelledby="${key}-title ${key}-desc">
<title id="${key}-title">Elias Vance — ${expression}</title>
<desc id="${key}-desc">Portrait of Elias Vance, a brass-goggled engineer in a dark coat. ${expression === 'neutral' ? 'Goggles pushed up on his forehead, calm neutral expression, brass gear badge on his coat.' : expression === 'focused' ? 'Goggles lowered over his eyes, brows drawn, mouth set in a flat determined line, brass gear badge on his coat.' : 'Goggles pushed up, brows raised, eyes wide, mouth open in alert tension, a red glow at his collar, brass gear badge on his coat.'} Transparent background.</desc>
${portraitDefs(key, extra)}
${body}
</svg>`;
}

/* ---- Priya ---- */

function priyaPortrait(key, expression) {
  const holo = expression === 'holo';
  const glitch = expression === 'glitch';
  const opacity = holo ? 0.9 : 1;
  const body = `
    <g opacity="${opacity}">
      <ellipse cx="320" cy="420" rx="360" ry="420" fill="url(#${key}-glowCyan)"/>
      ${shoulders()}
      <path d="M250 560 Q320 620 390 560 L410 800 L230 800 Z" fill="${P.oil}" stroke="${P.brass}" stroke-width="5"/>
      <path d="M214 340 C208 220 256 150 320 150 C384 150 432 220 426 340 C420 240 386 200 320 200 C254 200 220 240 214 340 Z" fill="${P.oil}"/>
      <circle cx="320" cy="140" r="54" fill="${P.oil}" stroke="${P.cyan}" stroke-width="4" opacity="0.92"/>
      <circle cx="320" cy="140" r="38" fill="none" stroke="${P.violet}" stroke-width="3" stroke-dasharray="4 10" opacity="0.8"/>
      ${headBase()}
      <path d="M240 330 Q320 286 400 330" fill="none" stroke="${P.cyan}" stroke-width="5" opacity="0.6"/>
      <path d="M252 360 Q320 336 388 360" fill="none" stroke="${P.violet}" stroke-width="3" opacity="0.5"/>
      ${eye(268, 322, 50, 16, P.cyan, P.oil, P.amber)}
      ${eye(372, 322, 50, 16, P.cyan, P.oil, P.amber)}
      ${brow(240, 286, 300, 292, P.cyan, 0.8, 6)}
      ${brow(340, 292, 400, 286, P.cyan, 0.8, 6)}
      ${mouth(expression === 'glitch' ? 'flat' : 'smile')}
      <path d="M320 470 L320 560" stroke="${P.copper}" stroke-width="6" opacity="0.8"/>
      <g transform="translate(438 250) rotate(-12)">
        <rect x="-46" y="-60" width="92" height="120" fill="${P.oil}" stroke="${P.cyan}" stroke-width="3"/>
        <line x1="-30" y1="-34" x2="30" y2="-34" stroke="${P.cyan}" stroke-width="3" opacity="0.8"/>
        <line x1="-30" y1="-16" x2="24" y2="-16" stroke="${P.violet}" stroke-width="3" opacity="0.7"/>
        <line x1="-30" y1="2" x2="28" y2="2" stroke="${P.amber}" stroke-width="3" opacity="0.7"/>
        <circle cx="0" cy="42" r="12" fill="none" stroke="${P.brass}" stroke-width="3"/>
      </g>
      ${Array.from({ length: 5 }, (_, i) => {
        const a = -2.4 + i * 0.55;
        return `<path d="M ${n(320 + Math.cos(a) * 250)} ${n(420 + Math.sin(a) * 250)} Q ${n(320 + Math.cos(a - 0.4) * 330)} ${n(420 + Math.sin(a - 0.4) * 330)} ${n(320 + Math.cos(a - 0.8) * 400)} ${n(420 + Math.sin(a - 0.8) * 400)}" fill="none" stroke="${i % 2 ? P.cyan : P.violet}" stroke-width="2" opacity="0.35" stroke-dasharray="6 14"/>`;
      }).join('')}
    </g>
    ${glitch ? `
      <g opacity="0.5" transform="translate(7 -4)">
        <path d="M214 318 C214 236 256 172 320 172 C384 172 426 236 426 318 C426 400 384 468 320 470 C256 468 214 400 214 318 Z" fill="${P.cyan}"/>
        <path d="M214 340 C208 220 256 150 320 150 C384 150 432 220 426 340 C420 240 386 200 320 200 C254 200 220 240 214 340 Z" fill="${P.violet}"/>
      </g>
      <rect x="180" y="220" width="280" height="260" fill="none" stroke="${P.red}" stroke-width="3" opacity="0.5" stroke-dasharray="18 12"/>
      <rect x="200" y="260" width="240" height="20" fill="${P.cyan}" opacity="0.18"/>
      <rect x="240" y="420" width="160" height="14" fill="${P.violet}" opacity="0.16"/>
    ` : ''}
  `;
  const desc = expression === 'neutral'
    ? 'Portrait of Priya, a holographic archivist and techno oracle: dark hair in a high bun, a high-collared dark coat with brass trim, a warm copper-hued face, calm cyan-lit eyes, translucent cyan and violet data arcs, and a floating page. Transparent background.'
    : expression === 'holo'
      ? 'Portrait of Priya as a brighter, more translucent holographic projection: high bun, high collar, cyan-lit eyes, strong data arcs, and a floating ledger page, with a faint cyan rim. Transparent background.'
      : 'Portrait of Priya in a glitch state: high bun and high collar, cyan-lit eyes, offset cyan/violet head duplicates, a red warning frame, and horizontal scan bands over her data arcs. Transparent background.';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800" viewBox="0 0 640 800" role="img" aria-labelledby="${key}-title ${key}-desc">
<title id="${key}-title">Priya — ${expression}</title>
<desc id="${key}-desc">${desc}</desc>
${portraitDefs(key)}
${body}
</svg>`;
}

/* ---- Marcus ---- */

function marcusPortrait(key, expression) {
  const helm = expression === 'helm';
  const grit = expression === 'grit';
  const gogglesY = helm ? 224 : 660;
  const eyeY = helm ? 314 : 318;
  const eyeH = helm ? 12 : grit ? 24 : 18;
  const browY = grit ? 282 : helm ? 290 : 296;
  const mouthKind = grit ? 'frown' : helm ? 'flat' : 'smile';
  const stubble = Array.from({ length: 46 }, (_, i) => {
    const x = 246 + rnd(i + 501) * 148;
    const y = 386 + rnd(i + 601) * 78;
    return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(1 + rnd(i + 701) * 1.8)}" fill="${P.copper}" opacity="0.35"/>`;
  }).join('');
  const body = `
    <ellipse cx="320" cy="720" rx="350" ry="340" fill="url(#${key}-glowCyan)"/>
    <path d="M70 800 C96 630 200 560 320 560 C440 560 544 630 570 800 Z" fill="${P.oil}" stroke="${P.copper}" stroke-width="8"/>
    <path d="M150 700 Q320 620 490 700" fill="none" stroke="${P.copper}" stroke-width="16" opacity="0.9"/>
    <path d="M250 580 L320 720 L390 580" fill="none" stroke="${P.copper}" stroke-width="12"/>
    <line x1="320" y1="580" x2="320" y2="800" stroke="${P.copper}" stroke-width="8" opacity="0.8"/>
    ${Array.from({ length: 3 }, (_, i) => `<circle cx="320" cy="${640 + i * 46}" r="10" fill="${P.brass}" stroke="${P.copper}" stroke-width="3"/>`).join('')}
    <path d="M214 330 C208 230 254 172 320 172 C386 172 432 230 426 330 C420 248 388 214 320 214 C252 214 220 248 214 330 Z" fill="${P.oil}"/>
    ${headBase()}
    ${stubble}
    <path d="M352 286 L374 330" stroke="${P.red}" stroke-width="6" stroke-linecap="round"/>
    ${eye(268, eyeY, 54, eyeH)}
    ${eye(372, eyeY, 54, eyeH)}
    ${brow(234, browY - 14, 300, browY - 4, P.brass, 0.95, 9)}
    ${brow(340, browY - 4, 406, browY - 14, P.brass, 0.95, 9)}
    ${mouth(mouthKind)}
    ${grit ? `<path d="M392 300 q-16 22 0 34 q16 -12 0 -34" fill="${P.cyan}" opacity="0.85"/>` : ''}
    <g>
      <path d="M 200 560 Q 320 630 440 560" fill="none" stroke="${P.brass}" stroke-width="10"/>
      <circle cx="268" cy="${gogglesY + 26}" r="40" fill="${P.oil}" stroke="${P.brass}" stroke-width="13"/>
      <circle cx="268" cy="${gogglesY + 26}" r="28" fill="${helm ? P.oil : P.amber}" opacity="${helm ? 1 : 0.55}" stroke="${P.copper}" stroke-width="4"/>
      <path d="M 250 ${gogglesY + 14} Q 266 ${gogglesY + 4} 284 ${gogglesY + 16}" fill="none" stroke="${P.cyan}" stroke-width="5" opacity="0.9"/>
      <circle cx="372" cy="${gogglesY + 26}" r="40" fill="${P.oil}" stroke="${P.brass}" stroke-width="13"/>
      <circle cx="372" cy="${gogglesY + 26}" r="28" fill="${helm ? P.oil : P.amber}" opacity="${helm ? 1 : 0.55}" stroke="${P.copper}" stroke-width="4"/>
      <path d="M 354 ${gogglesY + 14} Q 370 ${gogglesY + 4} 388 ${gogglesY + 16}" fill="none" stroke="${P.cyan}" stroke-width="5" opacity="0.9"/>
      <path d="M 310 ${gogglesY + 26} Q 320 ${gogglesY + 10} 330 ${gogglesY + 26}" fill="none" stroke="${P.brass}" stroke-width="12"/>
      <path d="M 224 ${gogglesY + 24} L 206 ${gogglesY + 20} M 416 ${gogglesY + 24} L 434 ${gogglesY + 20}" stroke="${P.brass}" stroke-width="12" stroke-linecap="round"/>
    </g>
    <path d="M292 470 Q320 486 348 470" fill="none" stroke="${P.oil}" stroke-width="7" stroke-linecap="round"/>
  `;
  const desc = expression === 'neutral'
    ? 'Portrait of Marcus, a pilot and mechanic with a broad build, dark cropped hair, a copper-hued face, a small red cheek scar, stubble, a dark flight jacket with copper trim and brass buttons, brass goggles hanging at his chest, and a gear badge. Transparent background.'
    : expression === 'helm'
      ? 'Portrait of Marcus with his brass goggles pushed up on his forehead, focused brows and a flat determined mouth, oil-stained flight jacket and gear badge. Transparent background.'
      : 'Portrait of Marcus in a gritted state: narrowed goggles on his chest, angled brows, a frown, a cyan sweat drop at his temple, visible stubble and cheek scar, oil-stained jacket. Transparent background.';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800" viewBox="0 0 640 800" role="img" aria-labelledby="${key}-title ${key}-desc">
<title id="${key}-title">Marcus — ${expression}</title>
<desc id="${key}-desc">${desc}</desc>
${portraitDefs(key)}
${body}
</svg>`;
}

/* ---- The Echo ---- */

function echoPortrait(key, expression) {
  const cascade = expression === 'cascade';
  const murmur = expression === 'murmur';
  const ripples = murmur || cascade;
  const spokes = cascade;
  const body = `
    <ellipse cx="320" cy="420" rx="380" ry="440" fill="url(#${key}-glowCyan)"/>
    <g>
      <circle cx="320" cy="380" r="240" fill="none" stroke="${P.brass}" stroke-width="26"/>
      <circle cx="320" cy="380" r="208" fill="none" stroke="${P.copper}" stroke-width="6"/>
      <circle cx="320" cy="380" r="224" fill="none" stroke="${P.cyan}" stroke-width="3" stroke-dasharray="2 18" opacity="0.85"/>
      <circle cx="320" cy="380" r="230" fill="${P.cyan}" opacity="0.22" filter="url(#${key}-soft)"/>
      <circle cx="320" cy="380" r="175" fill="${P.oil}" stroke="${P.cyan}" stroke-width="6"/>
      <circle cx="320" cy="380" r="150" fill="none" stroke="${P.violet}" stroke-width="3" stroke-dasharray="8 14" opacity="0.9"/>
      <rect x="300" y="240" width="40" height="280" rx="20" fill="${P.cyan}"/>
      <rect x="312" y="252" width="16" height="256" rx="8" fill="${P.oil}"/>
      <rect x="308" y="560" width="24" height="90" rx="12" fill="${P.violet}"/>
      <rect x="315" y="570" width="10" height="70" rx="5" fill="${P.oil}"/>
    </g>
    ${Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return `<path d="M ${n(320 + Math.cos(a) * 250)} ${n(380 + Math.sin(a) * 250)} L ${n(320 + Math.cos(a) * 330)} ${n(380 + Math.sin(a) * 330)}" stroke="${i % 3 === 0 ? P.red : P.cyan}" stroke-width="3" opacity="0.6"/>`;
    }).join('')}
    ${Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2 + 0.4;
      return `<path d="M ${n(320 + Math.cos(a) * 360)} ${n(380 + Math.sin(a) * 360)} L ${n(320 + Math.cos(a) * 430)} ${n(380 + Math.sin(a) * 430)}" stroke="${P.brass}" stroke-width="4" opacity="0.5"/>`;
    }).join('')}
    ${spokes ? Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return `<line x1="${n(320 + Math.cos(a) * 240)}" y1="${n(380 + Math.sin(a) * 240)}" x2="${n(320 + Math.cos(a) * 470)}" y2="${n(380 + Math.sin(a) * 470)}" stroke="${P.violet}" stroke-width="2" opacity="0.45"/>`;
    }).join('') : ''}
    ${ripples ? Array.from({ length: 3 }, (_, i) => `<circle cx="320" cy="380" r="${180 + i * 90}" fill="none" stroke="${i === 1 ? P.cyan : P.brass}" stroke-width="3" opacity="0.45 - i * 0.1"/>`).join('') : ''}
    ${Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * Math.PI * 2 + 0.7;
      const sx = Math.round(320 + Math.cos(a) * (470 + (i % 2) * 40));
      const sy = Math.round(380 + Math.sin(a) * (470 + (i % 2) * 40));
      return gear(sx, sy, 34, 8, P.brass, P.copper, 3, 0.75);
    }).join('')}
    ${Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * Math.PI * 2 + 1.9;
      return `<path d="M ${n(320 + Math.cos(a) * 430)} ${n(380 + Math.sin(a) * 430)} q 24 -24 44 0 q -24 24 -44 0" fill="none" stroke="${P.cyan}" stroke-width="3" opacity="0.5"/>`;
    }).join('')}
    <path d="M292 470 Q320 486 348 470" fill="none" stroke="${P.oil}" stroke-width="7" stroke-linecap="round"/>
  `;
  const desc = expression === 'neutral'
    ? 'Portrait of the Echo, a murmuring machine intelligence: a dark faceted core inside a large brass ring with twelve gear teeth, a bright cyan vertical aperture and a violet secondary aperture, floating data shards, dotted tendrils, and two orbiting small gears. Transparent background.'
    : expression === 'murmur'
      ? 'Portrait of the Echo in a murmur state: the brass ring and cyan aperture remain, with three expanding ripple rings, more data shards, dotted tendrils, and a softer violet secondary aperture. Transparent background.'
      : 'Portrait of the Echo in a cascade state: the brass ring fills with twelve radial spokes, bright cyan and violet shards, orbiting gears, and a wider scanning aperture, suggesting a full diagnostic sweep. Transparent background.';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800" viewBox="0 0 640 800" role="img" aria-labelledby="${key}-title ${key}-desc">
<title id="${key}-title">The Echo — ${expression}</title>
<desc id="${key}-desc">${desc}</desc>
${portraitDefs(key)}
${body}
</svg>`;
}

/* ---- Thorne / OmniCorp ---- */

function thornePortrait(key, expression) {
  const offer = expression === 'offer';
  const coat = expression === 'coat';
  const mouthKind = offer ? 'smile' : 'flat';
  const body = `
    <ellipse cx="320" cy="700" rx="340" ry="340" fill="url(#${key}-glowCyan)"/>
    <path d="M120 800 C140 650 220 590 320 590 C420 590 500 650 520 800 Z" fill="${P.oil}" stroke="${P.brass}" stroke-width="6"/>
    <path d="M240 610 Q320 660 400 610 L424 800 L216 800 Z" fill="${P.oil}" stroke="${P.copper}" stroke-width="5"/>
    ${coat ? `
      <path d="M190 620 C240 650 280 668 320 668 C360 668 400 650 450 620 L470 800 L170 800 Z" fill="${P.oil}" stroke="${P.brass}" stroke-width="7"/>
      <path d="M240 610 Q320 676 400 610" fill="none" stroke="${P.brass}" stroke-width="9"/>
      <path d="M250 646 L302 712" fill="none" stroke="${P.copper}" stroke-width="5" opacity="0.9"/>
      <path d="M390 646 L338 712" fill="none" stroke="${P.copper}" stroke-width="5" opacity="0.9"/>
      <path d="M320 668 L320 800" stroke="${P.copper}" stroke-width="4" opacity="0.7"/>
      <path d="M268 730 L372 730" stroke="${P.copper}" stroke-width="3" opacity="0.6"/>
      <circle cx="320" cy="758" r="9" fill="${P.brass}" stroke="${P.copper}" stroke-width="2"/>
      <circle cx="320" cy="788" r="9" fill="${P.brass}" stroke="${P.copper}" stroke-width="2"/>
    ` : ''}
    <path d="M286 470 L354 470 L366 610 L274 610 Z" fill="${P.amber}"/>
    <path d="M330 474 L366 610 L330 610 Z" fill="${P.copper}" opacity="0.5"/>
    <path d="M214 300 C206 220 254 168 320 168 C386 168 434 220 428 300 C420 240 388 210 320 210 C252 210 220 240 214 300 Z" fill="${P.oil}"/>
    <path d="M170 300 Q320 190 470 300 L470 250 Q320 140 170 250 Z" fill="${P.oil}" stroke="${P.brass}" stroke-width="6"/>
    <path d="M190 286 Q320 210 450 286" fill="none" stroke="${P.copper}" stroke-width="4" opacity="0.7"/>
    <path d="M214 318 C214 236 256 192 320 192 C384 192 426 236 426 318 C426 390 384 458 320 460 C256 458 214 390 214 318 Z" fill="${P.amber}"/>
    <path d="M218 330 C220 396 262 452 320 454 C292 420 276 364 280 316 C258 300 236 310 218 330 Z" fill="${P.copper}" opacity="0.35"/>
    <circle cx="214" cy="332" r="17" fill="${P.amber}" stroke="${P.copper}" stroke-width="4"/>
    <circle cx="426" cy="332" r="17" fill="${P.amber}" stroke="${P.copper}" stroke-width="4"/>
    ${eye(268, 340, 48, 16)}
    ${eye(372, 340, 48, 16)}
    <path d="M238 306 Q320 286 402 306" fill="none" stroke="${P.brass}" stroke-width="14"/>
    <circle cx="268" cy="340" r="34" fill="none" stroke="${P.brass}" stroke-width="6"/>
    <circle cx="372" cy="340" r="34" fill="none" stroke="${P.brass}" stroke-width="6"/>
    <path d="M234 340 Q320 366 406 340" fill="none" stroke="${P.brass}" stroke-width="6"/>
    <path d="M250 340 Q268 332 286 340" fill="none" stroke="${P.cyan}" stroke-width="3" opacity="0.8"/>
    <path d="M354 340 Q372 332 390 340" fill="none" stroke="${P.cyan}" stroke-width="3" opacity="0.8"/>
    ${mouth(mouthKind)}
    ${gearBadge(320, 690, 34)}
    ${offer ? `
      <path d="M420 620 C460 650 480 680 492 706" fill="none" stroke="${P.copper}" stroke-width="56" stroke-linecap="round"/>
      <path d="M492 706 C505 680 515 668 532 660" fill="none" stroke="${P.copper}" stroke-width="46" stroke-linecap="round"/>
      <path d="M420 620 C460 650 480 680 492 706" fill="none" stroke="${P.brass}" stroke-width="12" stroke-linecap="round" opacity="0.7"/>
      <path d="M505 688 L542 666" stroke="${P.brass}" stroke-width="20" stroke-linecap="round"/>
      <ellipse cx="558" cy="640" rx="31" ry="27" fill="${P.amber}" stroke="${P.copper}" stroke-width="4"/>
      <path d="M580 624 q16 -14 26 -8" fill="none" stroke="${P.copper}" stroke-width="6" stroke-linecap="round" opacity="0.9"/>
      <path d="M586 642 q18 -6 26 10" fill="none" stroke="${P.copper}" stroke-width="6" stroke-linecap="round" opacity="0.9"/>
      <path d="M584 660 q16 4 22 20" fill="none" stroke="${P.copper}" stroke-width="6" stroke-linecap="round" opacity="0.9"/>
      <path d="M570 674 q14 12 20 26" fill="none" stroke="${P.copper}" stroke-width="6" stroke-linecap="round" opacity="0.9"/>
      <path d="M534 620 q-18 -12 -28 -2" fill="none" stroke="${P.copper}" stroke-width="6" stroke-linecap="round" opacity="0.9"/>
    ` : ''}
  `;
  const desc = expression === 'neutral'
    ? 'Portrait of Thorne, OmniCorp’s representative: a long dark coat with a wide-brim hat, brass-rimmed glasses, a calm expression, and a brass gear badge, against a transparent background.'
    : expression === 'coat'
      ? 'Portrait of Thorne in a commanding stance: long dark coat with a visible front panel and button line, wide-brim hat, brass-rimmed glasses, level brows, and a flat calm mouth.'
      : 'Portrait of Thorne making an offer: a smile, one extended arm with an open hand, a long coat, a wide-brim hat, and brass-rimmed glasses.';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800" viewBox="0 0 640 800" role="img" aria-labelledby="${key}-title ${key}-desc">
<title id="${key}-title">Thorne — ${expression}</title>
<desc id="${key}-desc">${desc}</desc>
${portraitDefs(key)}
${body}
</svg>`;
}

/* ---- Witness / neutral stand-in ---- */

function witnessPortrait(key) {
  const body = `
    <ellipse cx="320" cy="720" rx="330" ry="330" fill="url(#${key}-glowCyan)"/>
    <path d="M110 800 C130 650 215 585 320 585 C425 585 510 650 530 800 Z" fill="${P.oil}" stroke="${P.copper}" stroke-width="6"/>
    <path d="M240 610 Q320 660 400 610 L424 800 L216 800 Z" fill="${P.oil}" stroke="${P.brass}" stroke-width="4"/>
    <path d="M250 590 L320 700 L390 590" fill="none" stroke="${P.copper}" stroke-width="10"/>
    <path d="M286 450 L354 450 L366 600 L274 600 Z" fill="${P.amber}"/>
    <path d="M330 454 L366 600 L330 600 Z" fill="${P.copper}" opacity="0.5"/>
    <path d="M214 318 C214 236 256 182 320 182 C384 182 426 236 426 318 C426 392 384 462 320 470 C256 462 214 392 214 318 Z" fill="${P.amber}"/>
    <path d="M218 330 C220 396 262 452 320 454 C292 420 276 364 280 316 C258 300 236 310 218 330 Z" fill="${P.copper}" opacity="0.35"/>
    <path d="M214 330 C208 230 254 172 320 172 C386 172 432 230 426 330 C420 248 388 214 320 214 C252 214 220 248 214 330 Z" fill="${P.oil}"/>
    <path d="M236 340 C240 402 276 452 320 454 C292 420 278 368 282 322 C262 308 244 318 236 340 Z" fill="${P.copper}" opacity="0.25"/>
    <ellipse cx="268" cy="342" rx="17" ry="9" fill="${P.oil}" opacity="0.9"/>
    <ellipse cx="372" cy="342" rx="17" ry="9" fill="${P.oil}" opacity="0.9"/>
    <path d="M244 372 Q272 360 300 372" fill="none" stroke="${P.copper}" stroke-width="4" opacity="0.8"/>
    <path d="M340 372 Q368 360 396 372" fill="none" stroke="${P.copper}" stroke-width="4" opacity="0.8"/>
    <path d="M296 420 Q320 432 344 420" fill="none" stroke="${P.copper}" stroke-width="5" stroke-linecap="round" opacity="0.9"/>
    <path d="M250 560 Q320 620 390 560 L400 600 L240 600 Z" fill="${P.oil}" stroke="${P.brass}" stroke-width="5"/>
    <g transform="rotate(-4 320 700)">
      <rect x="260" y="640" width="130" height="120" rx="8" fill="${P.oil}" stroke="${P.brass}" stroke-width="6"/>
      <rect x="300" y="622" width="56" height="26" rx="6" fill="${P.brass}" stroke="${P.copper}" stroke-width="3"/>
      <line x1="282" y1="682" x2="358" y2="682" stroke="${P.cyan}" stroke-width="3" opacity="0.8"/>
      <line x1="282" y1="712" x2="342" y2="712" stroke="${P.violet}" stroke-width="3" opacity="0.7"/>
      <line x1="282" y1="742" x2="356" y2="742" stroke="${P.amber}" stroke-width="3" opacity="0.7"/>
    </g>
    ${gear(320, 610, 30, 8, P.brass, P.copper, 3, 0.95)}
  `;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800" viewBox="0 0 640 800" role="img" aria-labelledby="${key}-title ${key}-desc">
<title id="${key}-title">Neutral witness</title>
<desc id="${key}-desc">Portrait of a neutral witness in a dark coat: a shadowed face with minimal features, a brass gear badge, and a ledger with cyan, violet, and amber ledger lines. Transparent background.</desc>
${portraitDefs(key)}
${body}
</svg>`;
}

/* ------------------------------------------------------------------ */
/* Config + manifest                                                  */
/* ------------------------------------------------------------------ */

const BACKGROUNDS = [
  {
    key: 'prologue',
    file: 'backgrounds/prologue.svg',
    title: 'The Brass Protocol — Prologue: The Approach',
    desc: 'A rain-lit night view of the brass-and-glass Aegis Core on a ridge, with a distant city skyline, searchlight beams, conduit bridges, gauges, and foreground silhouettes. Cold cyan rain against warm amber windows.',
    family: 'prologue',
    motif: 'rain, brass city, conduit bridges, searchlight, giant core',
    ambient: 'rain-hum',
    accent: P.cyan,
    body: prologueBody,
  },
  {
    key: 'f1-machine-hall',
    file: 'backgrounds/f1-machine-hall.svg',
    title: 'The Brass Protocol — F1: Brass Machine Hall',
    desc: 'A vast brass machine hall with a glowing cyan-and-amber quantum core, arched ceiling ribs, copper pipe runs, valves, gauges, oscilloscope benches, and a perspective floor.',
    family: 'F1',
    motif: 'quantum core, brass ribs, copper pipes, gauges, oscilloscope traces',
    ambient: 'steam-hum',
    accent: P.cyan,
    body: f1Body,
  },
  {
    key: 'f2-quorum-chamber',
    file: 'backgrounds/f2-quorum-chamber.svg',
    title: 'The Brass Protocol — F2: Quorum Chamber',
    desc: 'A brass quorum chamber with tall arched windows, a ring chandelier, three floating voting rings tied by cyan and violet holographic arcs, a central dais, seated rows, and a red beacon.',
    family: 'F2',
    motif: 'voting rings, holographic arcs, brass windows, dais, red beacon',
    ambient: 'hum-rumble',
    accent: P.violet,
    body: f2Body,
  },
  {
    key: 'f3-null-sink-relay',
    file: 'backgrounds/f3-null-sink-relay.svg',
    title: 'The Brass Protocol — F3: Null-Sink Relay',
    desc: 'A dark relay chamber with overhead copper conduits, two relay units, a large brass-ringed null-sink with a violet-cyan spiral, packet streams, particles, warning stripes, and a red beacon.',
    family: 'F3',
    motif: 'null-sink ring, relay units, packet streams, conduits, warning stripes',
    ambient: 'relay-hum',
    accent: P.violet,
    body: f3Body,
  },
  {
    key: 'f4-glass-office',
    file: 'backgrounds/f4-glass-office.svg',
    title: 'The Brass Protocol — F4: Glass Office',
    desc: 'A polished brass-and-black control room with a truss ceiling, floor-to-ceiling windows showing a city grid, a hierarchy of brass-framed monitors, a red alert panel, a foreground desk, and reflective floor lines.',
    family: 'F4',
    motif: 'glass windows, monitor hierarchy, red alert panel, desk, reflective floor',
    ambient: 'office-hum',
    accent: P.amber,
    body: f4Body,
  },
  {
    key: 'f5-green-engine-room',
    file: 'backgrounds/f5-green-engine-room.svg',
    title: 'The Brass Protocol — F5: Green Engine Room',
    desc: 'An overloaded engine room with a large brass-and-copper turbine and twelve blades, an amber-cyan green-energy core, overhead pipes and struts, gauges with red needles, heat-shimmer bands, steam vents, and a grated floor.',
    family: 'F5',
    motif: 'turbine, twelve blades, green-energy core, heat shimmer, grated floor',
    ambient: 'engine-roar',
    accent: P.amber,
    body: f5Body,
  },
  {
    key: 'f6-quorum-rings',
    file: 'backgrounds/f6-quorum-rings.svg',
    title: 'The Brass Protocol — F6: Quorum Rings',
    desc: 'A gold-lit quorum chamber with ledger columns, a massive ring of brass and amber, three floating ballot rings, tally bars on a stepped dais, steam, and a cyan data halo.',
    family: 'F6',
    motif: 'ballot rings, quorum arcs, tally bars, ledger columns, gold light',
    ambient: 'quorum-hum',
    accent: P.amber,
    body: f6Body,
  },
  {
    key: 'f7-mirror-shards',
    file: 'backgrounds/f7-mirror-shards.svg',
    title: 'The Brass Protocol — F7: Mirror Shards',
    desc: 'A cyan-and-violet mirror hall with a byte grid, mirrored server racks, fractured glass shards, a central brass ring, orbiting shards, and a foreground glass frame.',
    family: 'F7',
    motif: 'mirrors, byte-grid, reflections, fractured shards, data halo',
    ambient: 'mirror-hum',
    accent: P.cyan,
    body: f7Body,
  },
  {
    key: 'f8-triage-grid',
    file: 'backgrounds/f8-triage-grid.svg',
    title: 'The Brass Protocol — F8: Triage Grid',
    desc: 'An amber-cyan triage hall with wall panels, a firewall lattice, a central audit scanner, relay units, a striped hazard floor, and a foreground counter.',
    family: 'F8',
    motif: 'triage-grid, firewall, scan, relay units, hazard floor',
    ambient: 'triage-hum',
    accent: P.amber,
    body: f8Body,
  },
  {
    key: 'f9-audit-stack',
    file: 'backgrounds/f9-audit-stack.svg',
    title: 'The Brass Protocol — F9: Audit Stack',
    desc: 'An amber-cyan audit hall with stacked shelves and certification pages, a large brass seal, a layered page stack, dust, and a foreground desk.',
    family: 'F9',
    motif: 'audit-stack, seals, certification pages, trail, desk',
    ambient: 'audit-hum',
    accent: P.amber,
    body: f9Body,
  },
  {
    key: 'f10-ledger-graph',
    file: 'backgrounds/f10-ledger-graph.svg',
    title: 'The Brass Protocol — F10: Ledger Graph',
    desc: 'A violet-and-cyan ledger room with a constellation, floating pages, a node-and-hash-chain graph, a central core, and a foreground console.',
    family: 'F10',
    motif: 'ledger, hash-chain, node-graph, constellation, core',
    ambient: 'ledger-hum',
    accent: P.violet,
    body: f10Body,
  },
  {
    key: 'f11-quantum-fringe',
    file: 'backgrounds/f11-quantum-fringe.svg',
    title: 'The Brass Protocol — F11: Quantum Fringe',
    desc: 'A violet-and-cyan quantum hall with a bit grid, a brass horizon, overlapping interference fringes, orbiting shards, a central core, and a foreground glass frame.',
    family: 'F11',
    motif: 'fringes, bit-grid, interference, orbiting shards, quantum core',
    ambient: 'quantum-hum',
    accent: P.violet,
    body: f11Body,
  },
  {
    key: 'f12-court-sunrise',
    file: 'backgrounds/f12-court-sunrise.svg',
    title: 'The Brass Protocol — F12: Court Sunrise',
    desc: 'An amber-copper court hall with wood paneling, a colonnade, a harbor sunrise, a dock, moored silhouettes, a foreground floor, and warm haze.',
    family: 'F12',
    motif: 'columns, wood, harbor, sunrise, dock',
    ambient: 'court-hum',
    accent: P.amber,
    body: f12Body,
  },
];

const CHARACTERS = [
  {
    id: 'elias',
    name: 'Elias Vance',
    role: 'Lead Architect',
    expressions: ['neutral', 'focused', 'alert'],
    build: (key, expression) => eliasPortrait(`${key}-${expression}`, expression),
  },
  {
    id: 'priya',
    name: 'Priya',
    role: 'Holographic archivist / techno oracle',
    expressions: ['neutral', 'holo', 'glitch'],
    build: (key, expression) => priyaPortrait(`${key}-${expression}`, expression),
  },
  {
    id: 'marcus',
    name: 'Marcus',
    role: 'Pilot / mechanic',
    expressions: ['neutral', 'helm', 'grit'],
    build: (key, expression) => marcusPortrait(`${key}-${expression}`, expression),
  },
  {
    id: 'echo',
    name: 'The Echo',
    role: 'Machine intelligence / witness',
    expressions: ['neutral', 'murmur', 'cascade'],
    build: (key, expression) => echoPortrait(`${key}-${expression}`, expression),
  },
  {
    id: 'thorne',
    name: 'Thorne / OmniCorp',
    role: 'Antagonist / OmniCorp representative',
    expressions: ['neutral', 'coat', 'offer'],
    build: (key, expression) => thornePortrait(`${key}-${expression}`, expression),
  },
];

const SUPPORTING = [
  {
    id: 'witness',
    name: 'Neutral witness',
    role: 'Stand-in / ledger avatar',
    expressions: ['neutral'],
    build: (key, expression) => witnessPortrait(key),
  },
];

const FALLBACKS = [
  {
    key: 'generic-background',
    file: 'fallbacks/generic-background.svg',
    title: 'Deterministic fallback background',
    desc: 'A flat brass-and-oil gradient with a cyan gear mark and a dashed data ring, used when a scene background is missing or fails to load.',
    build: () => fallbackBackground('generic-background'),
  },
  {
    key: 'generic-portrait',
    file: 'fallbacks/generic-portrait.svg',
    title: 'Deterministic fallback portrait',
    desc: 'A neutral brass gear and dark coat silhouette on a transparent background, used when a character portrait is missing or fails to load.',
    build: () => fallbackPortrait('generic-portrait'),
  },
];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function paletteOf(svg) {
  const found = new Set();
  for (const m of svg.matchAll(/#[0-9A-Fa-f]{6}/g)) found.add(m[0].toUpperCase());
  return HEXES.filter((h) => found.has(h));
}

function writeAsset(asset) {
  const path = join(ASSETS, asset.file);
  const svg = asset.build();
  const buf = Buffer.from(svg, 'utf8');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, buf);
  return {
    key: asset.key,
    type: asset.file.startsWith('backgrounds/') ? 'background' : asset.file.startsWith('portraits/') ? 'portrait' : 'fallback',
    file: asset.file,
    alt: asset.desc,
    motif: asset.motif || 'fallback gear and data ring',
    dimensions: { width: 640, height: 800 },
    viewBox: '0 0 640 800',
    aspectRatio: '4:5',
    format: 'image/svg+xml',
    bytes: buf.length,
    sha256: sha256(buf),
    palette: paletteOf(svg),
    transparent: asset.file.startsWith('portraits/') || asset.file.startsWith('fallbacks/generic-portrait'),
    reducedMotionSafe: true,
    animatedLayers: 0,
  };
}

function writeBackground(asset) {
  const path = join(ASSETS, asset.file);
  const svg = backgroundSVG({
    key: asset.key,
    title: asset.title,
    desc: asset.desc,
    body: asset.body(ASSET_PREFIX(asset.key)),
  });
  const buf = Buffer.from(svg, 'utf8');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, buf);
  return {
    key: asset.key,
    type: 'background',
    file: asset.file,
    alt: asset.desc,
    motif: asset.motif,
    dimensions: { width: 1920, height: 1080 },
    viewBox: '0 0 1920 1080',
    aspectRatio: '16:9',
    format: 'image/svg+xml',
    bytes: buf.length,
    sha256: sha256(buf),
    palette: paletteOf(svg),
    transparent: false,
    reducedMotionSafe: true,
    animatedLayers: 3,
    sceneFamily: asset.family,
    ambient: asset.ambient,
    accent: asset.accent,
  };
}

function ASSET_PREFIX(key) {
  return key.replace(/[^a-zA-Z0-9]+/g, '-');
}

function writePortrait(character, expression) {
  const key = `${character.id}-${expression}`;
  const svg = character.build(key, expression);
  const path = join(ASSETS, 'portraits', `${key}.svg`);
  const buf = Buffer.from(svg, 'utf8');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, buf);
  const desc = svg.match(/<desc[^>]*>(.*?)<\/desc>/s)?.[1] || '';
  return {
    key,
    type: 'portrait',
    file: `portraits/${key}.svg`,
    alt: `${character.name} — ${expression} expression. ${desc}`,
    motif: `${character.id} / ${expression}`,
    dimensions: { width: 640, height: 800 },
    viewBox: '0 0 640 800',
    aspectRatio: '4:5',
    format: 'image/svg+xml',
    bytes: buf.length,
    sha256: sha256(buf),
    palette: paletteOf(svg),
    transparent: true,
    reducedMotionSafe: true,
    animatedLayers: 0,
    character: character.id,
    characterName: character.name,
    expression,
  };
}

const manifestAssets = {};

for (const bg of BACKGROUNDS) {
  manifestAssets[bg.key] = writeBackground(bg);
}
for (const character of CHARACTERS) {
  for (const expression of character.expressions) {
    manifestAssets[`${character.id}-${expression}`] = writePortrait(character, expression);
  }
}
for (const character of SUPPORTING) {
  for (const expression of character.expressions) {
    manifestAssets[`${character.id}-${expression}`] = writePortrait(character, expression);
  }
}
for (const fb of FALLBACKS) {
  const svg = fb.build();
  const path = join(ASSETS, fb.file);
  const buf = Buffer.from(svg, 'utf8');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, buf);
  const isBackground = fb.key === 'generic-background';
  manifestAssets[fb.key] = {
    key: fb.key,
    type: 'fallback',
    file: fb.file,
    alt: fb.desc,
    motif: 'fallback gear and data ring',
    dimensions: isBackground ? { width: 1920, height: 1080 } : { width: 640, height: 800 },
    viewBox: isBackground ? '0 0 1920 1080' : '0 0 640 800',
    aspectRatio: isBackground ? '16:9' : '4:5',
    format: 'image/svg+xml',
    bytes: buf.length,
    sha256: sha256(buf),
    palette: paletteOf(svg),
    transparent: !isBackground,
    reducedMotionSafe: true,
    animatedLayers: isBackground ? 3 : 0,
  };
}

/* ------------------------------------------------------------------ */
/* Contact sheet                                                      */
/* ------------------------------------------------------------------ */

function contactSheet() {
  const W = 1920;
  const bgW = 420;
  const bgH = 236;
  const bgX = [60, 504, 948, 1392];
  const bgY = [240, 550, 860, 1170];
  const portW = 160;
  const portH = 200;
  const portX = 60;
  const portY = 1540;
  const fbY = 2140;
  const gap = 24;

  const bgTiles = BACKGROUNDS.map((bg, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = bgX[col];
    const y = bgY[row];
    return `<g>
      <rect x="${x}" y="${y}" width="${bgW}" height="${bgH}" fill="${P.oil}" stroke="${P.brass}" stroke-width="3"/>
      <image href="${bg.file}" x="${x + 12}" y="${y + 12}" width="${bgW - 24}" height="${bgH - 24}" preserveAspectRatio="xMidYMid slice"/>
      <text x="${x}" y="${y + bgH + 26}" font-family="monospace" font-size="20" fill="${P.amber}">${bg.key}</text>
      <text x="${x}" y="${y + bgH + 50}" font-family="monospace" font-size="15" fill="${P.copper}">${bg.family} · ${bg.ambient}</text>
    </g>`;
  }).join('');

  const allPortraits = [...CHARACTERS, ...SUPPORTING].flatMap((c) => c.expressions.map((e) => `${c.id}-${e}`));
  const portTiles = allPortraits.map((key, i) => {
    const col = i % 8;
    const row = Math.floor(i / 8);
    const x = portX + col * (portW + gap);
    const y = portY + row * (portH + 74);
    return `<g>
      <rect x="${x}" y="${y}" width="${portW}" height="${portH}" fill="${P.oil}" stroke="${P.copper}" stroke-width="2"/>
      <image href="portraits/${key}.svg" x="${x + 6}" y="${y + 6}" width="${portW - 12}" height="${portH - 12}" preserveAspectRatio="xMidYMid meet"/>
      <text x="${x}" y="${y + portH + 26}" font-family="monospace" font-size="15" fill="${P.amber}">${key}</text>
    </g>`;
  }).join('');

  const fbTiles = FALLBACKS.map((fb, i) => {
    const x = portX + i * (portW + gap);
    const y = fbY;
    return `<g>
      <rect x="${x}" y="${y}" width="${portW}" height="${portH}" fill="${P.oil}" stroke="${P.red}" stroke-width="2" stroke-dasharray="8 6"/>
      <image href="${fb.file}" x="${x + 6}" y="${y + 6}" width="${portW - 12}" height="${portH - 12}" preserveAspectRatio="xMidYMid meet"/>
      <text x="${x}" y="${y + portH + 26}" font-family="monospace" font-size="15" fill="${P.red}">${fb.key}</text>
    </g>`;
  }).join('');

  const paletteChips = Object.entries(P)
    .map(([k, v], i) => `<rect x="${60 + i * 180}" y="120" width="150" height="34" fill="${v}" stroke="${P.brass}" stroke-width="2"/>
      <text x="${75 + i * 180}" y="142" font-family="monospace" font-size="14" fill="${k === 'oil' ? P.brass : P.oil}">${k}</text>`)
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="2550" viewBox="0 0 ${W} 2550" role="img" aria-labelledby="cs-title cs-desc">
<title id="cs-title">The Brass Protocol — unified art contact sheet</title>
<desc id="cs-desc">Contact sheet of thirteen prologue/F1-F12 backgrounds, sixteen character expressions including the neutral witness, and two deterministic fallbacks.</desc>
<rect width="${W}" height="2550" fill="${P.oil}"/>
<text x="60" y="70" font-family="monospace" font-size="40" fill="${P.amber}">THE BRASS PROTOCOL — UNIFIED ART CONTACT SHEET</text>
<text x="60" y="104" font-family="monospace" font-size="18" fill="${P.copper}">prologue + F1–F12 backgrounds · 5 characters × 3 expressions + neutral witness · 2 fallbacks</text>
${paletteChips}
<text x="60" y="214" font-family="monospace" font-size="18" fill="${P.cyan}">BACKGROUNDS · PROLOGUE + F1–F12</text>
${bgTiles}
<text x="60" y="1500" font-family="monospace" font-size="18" fill="${P.cyan}">CHARACTERS · 5 × 3 EXPRESSIONS + NEUTRAL WITNESS</text>
${portTiles}
<text x="60" y="2400" font-family="monospace" font-size="16" fill="${P.red}">FALLBACKS · DETERMINISTIC PLACEHOLDERS</text>
${fbTiles}
<text x="60" y="2460" font-family="monospace" font-size="16" fill="${P.cyan}">Generated by scripts/novel-assets/generate.mjs · manifest: manifest.json · review artifact, not a runtime asset</text>
</svg>`;
}

/* ------------------------------------------------------------------ */
/* Main                                                               */
/* ------------------------------------------------------------------ */

mkdirSync(join(ASSETS, 'backgrounds'), { recursive: true });
mkdirSync(join(ASSETS, 'portraits'), { recursive: true });
mkdirSync(join(ASSETS, 'fallbacks'), { recursive: true });

const contactSheetSvg = contactSheet();
writeFileSync(join(ASSETS, 'contact-sheet.svg'), contactSheetSvg);

const manifest = {
  schemaVersion: '2.0.0',
  project: 'The Brass Protocol — unified novel art',
  mode: 'novel',
  generator: 'scripts/novel-assets/generate.mjs',
  palette: P,
  canonicalPalette: Object.values(P),
  families: Object.fromEntries(BACKGROUNDS.map((bg) => [bg.key, {
    type: 'background',
    file: bg.file,
    sceneFamily: bg.family,
    motif: bg.motif,
    ambient: bg.ambient,
    accent: bg.accent,
  }])),
  characters: Object.fromEntries([...CHARACTERS, ...SUPPORTING].map((c) => [c.id, {
    name: c.name,
    role: c.role,
    expressions: c.expressions,
  }])),
  assets: manifestAssets,
  review: {
    contactSheet: {
      file: 'contact-sheet.svg',
      bytes: statSync(join(ASSETS, 'contact-sheet.svg')).size,
      sha256: sha256(readFileSync(join(ASSETS, 'contact-sheet.svg'))),
    },
  },
};

writeFileSync(join(ASSETS, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

const keys = Object.keys(manifestAssets);
console.log(`generated ${keys.length} runtime assets`);
for (const k of keys) {
  const a = manifestAssets[k];
  console.log(`  ${k.padEnd(28)} ${a.bytes.toString().padStart(6)} B  ${a.sha256.slice(0, 12)}  ${a.file}`);
}