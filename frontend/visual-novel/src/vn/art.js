/**
 * Procedural SVG art for the Visual Novel pilot.
 *
 * Backend content supplies background/portrait references (paths or keys). If a
 * matching asset exists under the Visual Novel static root, the renderer prefers
 * it; otherwise these deterministic SVG scenes provide the brass/steam look with
 * no external runtime assets or network requests.
 */

const PALETTE = {
  oil: '#0b0e10',
  brass: '#c9a227',
  copper: '#b87333',
  amber: '#f0b36a',
  cyan: '#63e0d0',
  violet: '#a78bfa',
  red: '#ff6b57',
  paper: '#f4efe4'
};

function gear(cx, cy, r, teeth, fill, stroke, opacity = 1) {
  let path = '';
  const inner = r * 0.72;
  for (let i = 0; i < teeth; i += 1) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = a0 + (Math.PI * 2 / teeth) * 0.42;
    const a2 = a0 + (Math.PI * 2 / teeth) * 0.58;
    path += `M ${cx + Math.cos(a0) * r} ${cy + Math.sin(a0) * r} `;
    path += `L ${cx + Math.cos(a1) * inner} ${cy + Math.sin(a1) * inner} `;
    path += `L ${cx + Math.cos(a2) * r} ${cy + Math.sin(a2) * r} `;
  }
  path += 'Z';
  return `<path d="${path}" fill="${fill}" stroke="${stroke}" stroke-width="2" opacity="${opacity}"/>`;
}

function pipe(x1, y1, x2, y2, color = PALETTE.copper, width = 10, opacity = 0.7) {
  return `<path d="M ${x1} ${y1} L ${x2} ${y2}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" opacity="${opacity}"/>`;
}

function steam(cx, cy, scale = 1, opacity = 0.25) {
  return `<g opacity="${opacity}">
    <path d="M ${cx} ${cy} c -${18 * scale} ${-30 * scale} ${10 * scale} ${-55 * scale} 0 ${-80 * scale} c ${16 * scale} ${22 * scale} ${8 * scale} ${45 * scale} 0 ${70 * scale}" fill="none" stroke="${PALETTE.paper}" stroke-width="${3 * scale}" stroke-linecap="round"/>
    <path d="M ${cx + 26 * scale} ${cy + 10 * scale} c -${16 * scale} ${-26 * scale} ${8 * scale} ${-46 * scale} 0 ${-68 * scale}" fill="none" stroke="${PALETTE.paper}" stroke-width="${2 * scale}" stroke-linecap="round" opacity="0.7"/>
  </g>`;
}

function oscilloscope(cx, cy, width, height, color = PALETTE.cyan, opacity = 0.6) {
  const steps = 24;
  let d = '';
  for (let i = 0; i <= steps; i += 1) {
    const x = cx + (i / steps) * width;
    const y = cy + Math.sin(i * 0.9) * height * (0.4 + (i % 5) * 0.08);
    d += `${i === 0 ? 'M' : 'L'} ${x} ${y} `;
  }
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" opacity="${opacity}"/>`;
}

export function backgroundSVG(key, chapter = 1) {
  const motif = String(key || 'machine-hall');
  const ch = Number(chapter) || 1;
  const accent = motif.includes('quorum') ? PALETTE.cyan
    : motif.includes('null') ? PALETTE.violet
      : motif.includes('glass') ? PALETTE.amber
        : motif.includes('green') ? '#7fd18b'
          : PALETTE.brass;
  const deep = motif.includes('null') ? '#070a0c' : '#0b0e10';

  let body = '';
  if (motif.includes('quorum')) {
    body = `
      <rect width="1600" height="900" fill="url(#bgGrad)"/>
      <circle cx="800" cy="450" r="330" fill="none" stroke="${PALETTE.brass}" stroke-width="3" opacity="0.55"/>
      <circle cx="800" cy="450" r="250" fill="none" stroke="${accent}" stroke-width="2" opacity="0.5"/>
      <circle cx="800" cy="450" r="160" fill="none" stroke="${PALETTE.brass}" stroke-width="4" opacity="0.7"/>
      ${Array.from({ length: 12 }).map((_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return `<circle cx="${800 + Math.cos(a) * 330}" cy="${450 + Math.sin(a) * 330}" r="18" fill="${PALETTE.oil}" stroke="${PALETTE.brass}" stroke-width="3"/>`;
      }).join('')}
      ${Array.from({ length: 8 }).map((_, i) => {
        const a = (i / 8) * Math.PI * 2 + 0.3;
        return `<path d="M ${800 + Math.cos(a) * 250} ${450 + Math.sin(a) * 250} L ${800 + Math.cos(a) * 160} ${450 + Math.sin(a) * 160}" stroke="${accent}" stroke-width="2" opacity="0.55"/>`;
      }).join('')}
      <circle cx="800" cy="450" r="46" fill="url(#coreGrad)" opacity="0.9"/>
      ${Array.from({ length: 24 }).map((_, i) => {
        const a = (i / 24) * Math.PI * 2;
        return `<circle cx="${800 + Math.cos(a) * 160}" cy="${450 + Math.sin(a) * 160}" r="4" fill="${PALETTE.paper}" opacity="0.7"/>`;
      }).join('')}
    `;
  } else if (motif.includes('null')) {
    body = `
      <rect width="1600" height="900" fill="url(#bgGrad)"/>
      <rect x="0" y="0" width="1600" height="900" fill="url(#sinkGrad)"/>
      ${pipe(220, 120, 220, 780, PALETTE.copper, 26, 0.8)}
      ${pipe(300, 160, 760, 160, PALETTE.copper, 14, 0.65)}
      ${pipe(1380, 140, 1380, 760, PALETTE.copper, 22, 0.75)}
      ${Array.from({ length: 18 }).map((_, i) => {
        const y = 120 + i * 42;
        return `<path d="M ${360 + (i % 4) * 90} ${y} L ${1240 - (i % 5) * 70} ${y + 20}" stroke="${i % 3 === 0 ? PALETTE.red : PALETTE.cyan}" stroke-width="2" opacity="0.45"/>`;
      }).join('')}
      <ellipse cx="800" cy="760" rx="420" ry="90" fill="none" stroke="${PALETTE.copper}" stroke-width="4" opacity="0.6"/>
      <ellipse cx="800" cy="760" rx="300" ry="60" fill="none" stroke="${PALETTE.violet}" stroke-width="2" opacity="0.5"/>
      ${steam(800, 620, 1.4, 0.16)}
    `;
  } else if (motif.includes('glass')) {
    body = `
      <rect width="1600" height="900" fill="url(#bgGrad)"/>
      ${Array.from({ length: 6 }).map((_, i) => `<rect x="${160 + i * 220}" y="120" width="140" height="520" rx="8" fill="${PALETTE.oil}" stroke="${PALETTE.brass}" stroke-width="2" opacity="0.9"/>`).join('')}
      ${Array.from({ length: 6 }).map((_, i) => `<rect x="${190 + i * 220}" y="170" width="80" height="300" fill="none" stroke="${PALETTE.cyan}" stroke-width="1.5" opacity="0.4"/>`).join('')}
      <rect x="560" y="220" width="480" height="260" fill="none" stroke="${PALETTE.red}" stroke-width="4" opacity="0.7"/>
      <circle cx="800" cy="350" r="60" fill="none" stroke="${PALETTE.red}" stroke-width="3" opacity="0.8"/>
      <path d="M 560 480 L 1040 480" stroke="${PALETTE.brass}" stroke-width="6" opacity="0.7"/>
      <ellipse cx="800" cy="820" rx="520" ry="90" fill="url(#floorGrad)" opacity="0.7"/>
      ${steam(800, 300, 1.1, 0.12)}
    `;
  } else if (motif.includes('green')) {
    body = `
      <rect width="1600" height="900" fill="url(#bgGrad)"/>
      ${Array.from({ length: 7 }).map((_, i) => `<ellipse cx="${300 + i * 170}" cy="520" rx="90" ry="240" fill="none" stroke="${PALETTE.copper}" stroke-width="10" opacity="0.65"/>`).join('')}
      ${Array.from({ length: 7 }).map((_, i) => `<ellipse cx="${300 + i * 170}" cy="520" rx="55" ry="170" fill="none" stroke="#7fd18b" stroke-width="4" opacity="0.5"/>`).join('')}
      ${Array.from({ length: 12 }).map((_, i) => `<path d="M ${240 + (i % 6) * 210} ${180 + (i % 3) * 120} L ${240 + (i % 6) * 210} ${420 + (i % 3) * 80}" stroke="${PALETTE.brass}" stroke-width="4" opacity="0.6"/>`).join('')}
      <ellipse cx="800" cy="780" rx="600" ry="110" fill="url(#floorGrad)" opacity="0.8"/>
      ${Array.from({ length: 8 }).map((_, i) => `<path d="M ${100 + i * 190} 900 Q ${220 + i * 190} 680 ${340 + i * 190} 900" fill="none" stroke="${accent}" stroke-width="2" opacity="0.25"/>`).join('')}
    `;
  } else {
    body = `
      <rect width="1600" height="900" fill="url(#bgGrad)"/>
      ${pipe(180, 100, 180, 800, PALETTE.copper, 24, 0.8)}
      ${pipe(1420, 120, 1420, 780, PALETTE.copper, 20, 0.7)}
      ${pipe(240, 240, 1360, 240, PALETTE.copper, 12, 0.6)}
      ${pipe(240, 660, 1360, 660, PALETTE.copper, 12, 0.6)}
      ${gear(320, 300, 150, 14, PALETTE.brass, PALETTE.oil, 0.35)}
      ${gear(1280, 620, 190, 16, PALETTE.copper, PALETTE.oil, 0.3)}
      ${gear(800, 470, 240, 18, 'none', PALETTE.brass, 0.4)}
      ${Array.from({ length: 16 }).map((_, i) => {
        const x = 160 + (i % 8) * 170;
        const y = 140 + Math.floor(i / 8) * 360;
        return `<circle cx="${x}" cy="${y}" r="10" fill="${PALETTE.oil}" stroke="${PALETTE.brass}" stroke-width="2" opacity="0.8"/>`;
      }).join('')}
      ${oscilloscope(520, 700, 620, 110, accent, 0.5)}
      ${steam(800, 380, 1.3, 0.18)}
    `;
  }

  return `<svg class="vn-svg-art" viewBox="0 0 1600 900" role="img" aria-label="Brass and steam machinery" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#141a1d"/>
        <stop offset="0.55" stop-color="${deep}"/>
        <stop offset="1" stop-color="#050708"/>
      </linearGradient>
      <linearGradient id="sinkGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#0a1014"/>
        <stop offset="1" stop-color="#020405"/>
      </linearGradient>
      <linearGradient id="floorGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${accent}" stop-opacity="0.22"/>
        <stop offset="1" stop-color="${accent}" stop-opacity="0"/>
      </linearGradient>
      <radialGradient id="coreGrad" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stop-color="${accent}" stop-opacity="0.9"/>
        <stop offset="1" stop-color="${accent}" stop-opacity="0.05"/>
      </radialGradient>
      <filter id="grain">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/>
        <feColorMatrix type="saturate" values="0"/>
      </filter>
    </defs>
    ${body}
    <rect width="1600" height="900" filter="url(#grain)" opacity="0.08"/>
    <rect width="1600" height="900" fill="url(#floorGrad)" opacity="0.35"/>
    <rect width="1600" height="900" fill="#000" opacity="0.28"/>
  </svg>`;
}

const PORTRAITS = {
  elias: { palette: [PALETTE.brass, PALETTE.copper, PALETTE.amber], caption: 'Elias Vance' },
  priya: { palette: [PALETTE.cyan, PALETTE.violet, PALETTE.paper], caption: 'Priya' },
  marcus: { palette: [PALETTE.copper, PALETTE.brass, PALETTE.paper], caption: 'Marcus' },
  thorne: { palette: [PALETTE.violet, PALETTE.brass, PALETTE.paper], caption: 'Thorne' },
  witness: { palette: [PALETTE.copper, PALETTE.paper, PALETTE.brass], caption: 'The witness' },
  echo: { palette: [PALETTE.violet, PALETTE.cyan, PALETTE.brass], caption: 'The Echo' }
};

export function portraitSVG(characterKey, alt = '') {
  const key = String(characterKey || 'echo');
  const config = PORTRAITS[key] || PORTRAITS.echo;
  const [a, b, c] = config.palette;
  const isEcho = key === 'echo';
  const head = isEcho
    ? `<circle cx="200" cy="190" r="92" fill="url(#headGrad)" stroke="${a}" stroke-width="4"/>
       ${Array.from({ length: 12 }).map((_, i) => {
         const angle = (i / 12) * Math.PI * 2;
         return `<circle cx="${200 + Math.cos(angle) * 128}" cy="${190 + Math.sin(angle) * 128}" r="7" fill="${i % 3 === 0 ? b : c}" opacity="0.9"/>`;
       }).join('')}`
    : `<path d="M 112 360 C 104 230 142 142 200 142 C 258 142 296 230 288 360 Z" fill="url(#headGrad)" stroke="${a}" stroke-width="4"/>
       <path d="M 142 250 Q 200 210 258 250" fill="none" stroke="${b}" stroke-width="8" stroke-linecap="round" opacity="0.8"/>`;

  return `<svg class="vn-portrait-svg" viewBox="0 0 400 520" role="img" aria-label="${alt || config.caption + ' portrait'}" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="portraitGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#1a2024"/>
        <stop offset="1" stop-color="#080a0b"/>
      </linearGradient>
      <radialGradient id="headGrad" cx="0.5" cy="0.4" r="0.65">
        <stop offset="0" stop-color="${b}" stop-opacity="0.9"/>
        <stop offset="1" stop-color="${a}" stop-opacity="0.25"/>
      </radialGradient>
    </defs>
    <rect width="400" height="520" fill="url(#portraitGrad)"/>
    <circle cx="200" cy="250" r="190" fill="none" stroke="${a}" stroke-width="2" opacity="0.4"/>
    ${head}
    ${isEcho ? '' : `<path d="M 128 360 L 118 520 L 282 520 L 272 360 Z" fill="${a}" opacity="0.9"/>
      <path d="M 150 390 L 250 390 L 262 520 L 138 520 Z" fill="${b}" opacity="0.55"/>`}
    ${isEcho ? '' : `<rect x="160" y="236" width="80" height="34" rx="17" fill="${c}" opacity="0.9"/>
      <circle cx="176" cy="253" r="9" fill="${PALETTE.oil}"/><circle cx="224" cy="253" r="9" fill="${PALETTE.oil}"/>`}
    <rect width="400" height="520" fill="#000" opacity="0.22"/>
  </svg>`;
}

function isPathLike(value) {
  return value.includes('/') || /\.(svg|webp|avif|jpg|jpeg|png)$/i.test(value);
}

export function assetCandidates(baseUrl, kind, key) {
  const value = String(key || '');
  if (/^(https?:)?\/\//.test(value) || value.startsWith('data:')) return [value];
  if (value.startsWith('/')) return [new URL(value, baseUrl).href];
  if (isPathLike(value)) {
    const candidates = [new URL(value, baseUrl).href];
    const basename = value.split('/').pop();
    const withoutExt = basename.replace(/\.[^.]+$/, '');
    const folder = kind === 'portrait' ? 'portraits' : 'backgrounds';
    const extensions = ['.svg', '.webp', '.avif', '.jpg', '.jpeg', '.png'];
    for (const extension of extensions) {
      candidates.push(new URL(`assets/${folder}/${encodeURIComponent(withoutExt)}${extension}`, baseUrl).href);
      candidates.push(new URL(`assets/${folder}/${encodeURIComponent(basename)}`, baseUrl).href);
    }
    return [...new Set(candidates)];
  }
  const folder = kind === 'portrait' ? 'portraits' : 'backgrounds';
  const extensions = ['.svg', '.webp', '.avif', '.jpg', '.jpeg', '.png'];
  return extensions.map((extension) => new URL(`assets/${folder}/${encodeURIComponent(value)}${extension}`, baseUrl).href);
}

export function loadImage(url) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

export async function resolveArt(baseUrl, kind, key) {
  const candidates = assetCandidates(baseUrl, kind, key);
  for (const url of candidates) {
    const image = await loadImage(url);
    if (image) return { url, image };
  }
  return null;
}

const PORTRAIT_KEYS = ['elias', 'priya', 'marcus', 'thorne', 'witness', 'echo'];

export function portraitKeyFromRef(ref, content) {
  if (!ref) return null;
  const value = String(ref);
  const basename = value.split('/').pop().replace(/\.[^.]+$/, '');
  const direct = PORTRAIT_KEYS.find((key) => basename === key || basename.startsWith(`${key}-`) || basename.startsWith(`${key}_`));
  if (direct) return direct;
  const character = content?.manifest?.characters?.find((entry) => {
    const portrait = entry.portrait ? String(entry.portrait) : '';
    return portrait === value || portrait.endsWith(`/${basename}`) || portrait.endsWith(basename);
  });
  return character?.id || null;
}

export { PALETTE };