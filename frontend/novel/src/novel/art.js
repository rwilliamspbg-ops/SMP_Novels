/**
 * Procedural art for the unified novel shell.
 *
 * The art stream owns frontend/novel/assets/**; this module is the
 * deterministic, dependency-free fallback used when an art file is not
 * present yet (or refuses to load). Backgrounds are 16:16-ish SVG scenes;
 * portraits are transparent silhouettes. Both are generated from a stable
 * seed so the same scene always renders the same fallback.
 */

export const NOVEL_ASSET_BASE = '/novel/assets/';
export const LEGACY_ASSET_BASE = '/visual-novel/assets/';

const PALETTE = {
  oil: '#0B0E10',
  brass: '#C9A227',
  copper: '#B87333',
  amber: '#F0B36A',
  cyan: '#63E0D0',
  red: '#FF6B57',
  violet: '#A78BFA'
};

export function hashString(value) {
  let hash = 2166136261;
  const text = String(value || '');
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function hex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function sha256Hex(text) {
  if (typeof text !== 'string') return null;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle?.digest) return null;
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text));
  return hex(digest);
}

/** Resolve a content art reference to the novel asset root. */
export function resolveNovelAsset(ref) {
  if (!ref) return null;
  if (ref.startsWith('/')) return ref;
  if (ref.startsWith('assets/novel/')) return NOVEL_ASSET_BASE + ref.slice('assets/novel/'.length);
  if (ref.startsWith('assets/')) return NOVEL_ASSET_BASE + ref.slice('assets/'.length);
  if (ref.startsWith('novel/assets/')) return '/novel/' + ref.slice('novel/'.length);
  return NOVEL_ASSET_BASE + ref;
}

/** Resolve a VN pilot art reference (assets/visual-novel/...) to its URL. */
export function resolveLegacyAsset(ref) {
  if (!ref) return null;
  if (ref.startsWith('/')) return ref;
  if (ref.startsWith('assets/visual-novel/')) return `/visual-novel/${ref}`;
  if (ref.startsWith('assets/')) return `/visual-novel/assets/${ref.slice('assets/'.length)}`;
  return `/visual-novel/assets/visual-novel/${ref}`;
}

function tiered(seed, tones) {
  const index = Number.parseInt(hashString(seed), 16) % tones.length;
  return tones[index];
}

/**
 * Deterministic painterly-vector fallback: brass/copper machinery, a warm
 * key light, steam, and a faint rain/vignette layer. Family selects the
 * motif; the seed keeps each scene stable across reloads.
 */
export function proceduralBackground(seed, family = 'F1') {
  const id = Number.parseInt(hashString(`${seed}:${family}`), 16);
  const tones = [
    ['#12161A', '#1B2026', '#0B0E10'],
    ['#171310', '#241A12', '#0B0E10'],
    ['#0E1618', '#122226', '#0B0E10'],
    ['#16121B', '#21182A', '#0B0E10']
  ];
  const [top, middle, bottom] = tiered(`${seed}:family`, tones);
  const accent = family === 'F3' ? PALETTE.cyan : family === 'F4' ? PALETTE.violet : PALETTE.brass;
  const warm = family === 'F5' ? PALETTE.amber : PALETTE.copper;
  const gearA = 180 + (id % 90);
  const gearB = 420 + (id % 120);
  const gearC = 980 + (id % 70);
  const steam = 120 + (id % 80);
  const rain = id % 2 ? 'rain' : 'conduit';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Procedural scene fallback">
  <defs>
    <linearGradient id="bg-${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${top}"/>
      <stop offset="0.55" stop-color="${middle}"/>
      <stop offset="1" stop-color="${bottom}"/>
    </linearGradient>
    <radialGradient id="glow-${id}" cx="0.68" cy="0.3" r="0.65">
      <stop offset="0" stop-color="${accent}" stop-opacity="0.34"/>
      <stop offset="0.55" stop-color="${warm}" stop-opacity="0.1"/>
      <stop offset="1" stop-color="${PALETTE.oil}" stop-opacity="0"/>
    </radialGradient>
    <pattern id="grid-${id}" width="64" height="64" patternUnits="userSpaceOnUse">
      <path d="M64 0H0V64" fill="none" stroke="${PALETTE.cyan}" stroke-opacity="0.07"/>
    </pattern>
  </defs>
  <rect width="1600" height="900" fill="url(#bg-${id})"/>
  <rect width="1600" height="900" fill="url(#grid-${id})"/>
  <ellipse cx="1080" cy="300" rx="520" ry="420" fill="url(#glow-${id})"/>
  <g fill="none" stroke="${PALETTE.brass}" stroke-opacity="0.34" stroke-width="2">
    <circle cx="${gearA}" cy="560" r="150"/>
    <circle cx="${gearA}" cy="560" r="104"/>
    <circle cx="${gearA}" cy="560" r="58"/>
    <circle cx="${gearB}" cy="690" r="118" stroke-opacity="0.22"/>
    <circle cx="${gearC}" cy="250" r="86" stroke-opacity="0.2"/>
  </g>
  <g stroke="${PALETTE.copper}" stroke-opacity="0.4" stroke-width="3" fill="none">
    <path d="M0 742h1600M0 790h1600M0 838h1600"/>
    <path d="M180 0v340M520 0v240M980 0v410M1360 0v300"/>
  </g>
  <g fill="${PALETTE.amber}" fill-opacity="0.16">
    <circle cx="${gearA - 120}" cy="470" r="7"/>
    <circle cx="${gearA + 140}" cy="650" r="5"/>
    <circle cx="${gearB - 90}" cy="610" r="6"/>
  </g>
  <g fill="${PALETTE.cyan}" fill-opacity="0.12">
    <rect x="${steam}" y="180" width="180" height="6" rx="3"/>
    <rect x="${steam + 40}" y="240" width="120" height="4" rx="2"/>
  </g>
  ${rain === 'rain'
    ? `<g stroke="${PALETTE.cyan}" stroke-opacity="0.16" stroke-width="2">
        <path d="M220 900v-120M360 900v-160M700 900v-140M860 900v-110M1180 900v-150M1320 900v-130M1460 900v-170"/>
      </g>`
    : `<g stroke="${PALETTE.copper}" stroke-opacity="0.25" stroke-width="4">
        <path d="M0 620h1600M0 660h1600M0 700h1600"/>
        <path d="M640 620v180M1120 660v140"/>
      </g>`}
  <rect width="1600" height="900" fill="url(#glow-${id})" opacity="0.35"/>
  <rect width="1600" height="900" fill="${PALETTE.oil}" opacity="0.35"/>
</svg>`;
}

/** Deterministic transparent portrait fallback keyed by character id. */
export function proceduralPortrait(seed, character = 'neutral-witness') {
  const id = Number.parseInt(hashString(`${seed}:${character}`), 16);
  const accents = [PALETTE.brass, PALETTE.cyan, PALETTE.violet, PALETTE.copper];
  const accent = accents[id % accents.length];
  const goggles = character === 'elias' || character === 'marcus';
  const holo = character === 'priya' || character === 'echo';
  const coat = character === 'thorne';
  const headY = 300 + (id % 40);
  const shoulderY = 650;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 800" role="img" aria-label="Procedural portrait fallback">
  <defs>
    <linearGradient id="coat-${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1B2026"/>
      <stop offset="1" stop-color="#0B0E10"/>
    </linearGradient>
    <radialGradient id="halo-${id}" cx="0.5" cy="0.34" r="0.5">
      <stop offset="0" stop-color="${accent}" stop-opacity="0.3"/>
      <stop offset="1" stop-color="${PALETTE.oil}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="640" height="800" fill="url(#halo-${id})"/>
  <ellipse cx="320" cy="690" rx="230" ry="190" fill="url(#coat-${id})"/>
  <path d="M190 800c18-150 74-230 130-230s112 80 130 230z" fill="url(#coat-${id})" stroke="${accent}" stroke-opacity="0.5"/>
  <circle cx="320" cy="${headY}" r="112" fill="#1A1F24" stroke="${accent}" stroke-opacity="0.65"/>
  <path d="M224 ${headY - 20}c18-58 76-92 132-84 46 6 78 34 92 84" fill="#22282E" stroke="${accent}" stroke-opacity="0.4"/>
  ${goggles
    ? `<g fill="#0B0E10" stroke="${PALETTE.amber}" stroke-opacity="0.8">
        <rect x="246" y="${headY - 26}" width="76" height="46" rx="12"/>
        <rect x="318" y="${headY - 26}" width="76" height="46" rx="12"/>
        <path d="M322 ${headY - 4}v52"/>
      </g>
      <g fill="${PALETTE.cyan}" fill-opacity="0.55">
        <circle cx="272" cy="${headY - 2}" r="7"/>
        <circle cx="356" cy="${headY - 2}" r="7"/>
      </g>`
    : ''}
  ${holo
    ? `<g fill="none" stroke="${accent}" stroke-opacity="0.55">
        <ellipse cx="320" cy="${headY - 10}" rx="150" ry="190" transform="rotate(-8 320 ${headY - 10})"/>
        <ellipse cx="320" cy="${headY - 10}" rx="118" ry="148" transform="rotate(6 320 ${headY - 10})"/>
      </g>
      <circle cx="320" cy="${headY - 10}" r="58" fill="${accent}" fill-opacity="0.12" stroke="${accent}" stroke-opacity="0.8"/>`
    : ''}
  ${coat
    ? `<path d="M246 330c18-44 86-64 148-48" fill="none" stroke="${PALETTE.brass}" stroke-opacity="0.7" stroke-width="4"/>`
    : ''}
  <g fill="${accent}" fill-opacity="0.5">
    <circle cx="150" cy="520" r="4"/>
    <circle cx="492" cy="560" r="3"/>
    <circle cx="470" cy="300" r="2"/>
  </g>
</svg>`;
}