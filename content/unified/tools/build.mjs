// Builds content/unified/manifest.json and content/unified/canon-map.json
// from the read-only canon sources (walkthrough manuscript, 20-chapter graph,
// VN pilot) plus the hand-normalized third-person prototype prose.
//
// Manifest contract (app-child adapter):
//   entries[]        = playable entries: prologue + 14 VN scenes. Choices point
//                      at entry ids; endings point at ledger entry ids.
//   canonicalEntries[] = the 6 canonical manuscript entries (prologue/ch1-5)
//                      with manuscript prose hashes and prototype mappings.
//   chapters[]       = 6 chapter records (Prologue + ch1-5) for the chapter map.
//
// Run: node content/unified/tools/build.mjs
// Deterministic: identical inputs produce identical JSON (2-space, stable key
// order, trailing newline).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const UNIFIED = path.join(ROOT, 'content/unified');
const WALK = path.join(ROOT, 'content/walkthrough');
const VN = path.join(ROOT, 'content/visual-novel');
const GRAPH_BASE = path.join(ROOT, 'backend/src/narrativeData.js');
const EXPANSIONS = path.join(ROOT, 'backend/src/content/expansions');
const ART_MANIFEST = path.join(ROOT, 'frontend/novel/assets/manifest.json');
const require = createRequire(import.meta.url);

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const sha256Text = (text) => sha256(Buffer.from(text, 'utf8'));
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const readText = (file) => fs.readFileSync(file, 'utf8');

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

// ------------------------------------------------------------------ sources
const walkManifest = readJson(path.join(WALK, 'manifest.json'));
const vnManifest = readJson(path.join(VN, 'manifest.json'));
const graphBase = require(GRAPH_BASE);
const expansionsPkg = readJson(path.join(EXPANSIONS, 'package.json'));
const artManifest = readJson(ART_MANIFEST);

const expansionChapters = new Map();
for (const entry of expansionsPkg.chapters) {
  expansionChapters.set(entry.id, readJson(path.join(EXPANSIONS, entry.file)));
}

const graphChapters = new Map();
for (const [key, value] of Object.entries(graphBase.chapters)) {
  graphChapters.set(Number(key), JSON.parse(JSON.stringify(value)));
}
for (const chapter of expansionChapters.values()) graphChapters.set(chapter.id, chapter);
for (const insertion of expansionsPkg.insertions) {
  graphChapters.get(insertion.chapterId).choices.splice(insertion.atIndex, 0, insertion.choice);
}
const graphIds = [...graphChapters.keys()].sort((a, b) => a - b);

const vnScenes = [];
for (const file of fs.readdirSync(path.join(VN, 'scenes')).filter((f) => /^ch-\d{2}\.json$/.test(f)).sort()) {
  for (const scene of readJson(path.join(VN, 'scenes', file))) vnScenes.push(scene);
}
const proseDoc = readJson(path.join(UNIFIED, 'prototype/prose.json'));
const proseById = new Map(proseDoc.scenes.map((row) => [row.id, row]));

// --------------------------------------------------------------- registries
const BACKGROUNDS = {
  prologue: { family: 'prologue', path: 'assets/novel/backgrounds/prologue.svg', alt: 'A rain-lit night view of the brass-and-glass Aegis Core on a ridge, with a distant city skyline, searchlight beams, conduit bridges, gauges, and foreground silhouettes.', palette: ['#0B0E10', '#C9A227', '#B87333', '#F0B36A', '#63E0D0'], motifs: ['rain', 'brass-city', 'conduit-bridges', 'searchlight', 'core'] },
  'f1-machine-hall': { family: 'F1', path: 'assets/novel/backgrounds/f1-machine-hall.svg', alt: 'A brass-and-glass machine hall at night, gears and steam conduits, amber terminal glow.', palette: ['#0B0E10', '#C9A227', '#B87333', '#F0B36A'], motifs: ['gears', 'steam', 'conduits'] },
  'f2-quorum-chamber': { family: 'F2', path: 'assets/novel/backgrounds/f2-quorum-chamber.svg', alt: 'A round brass quorum chamber with voting rings, seals and ruled paper columns.', palette: ['#0C0B09', '#C9A86A', '#E0B45C', '#D9D0BF'], motifs: ['rings', 'seals', 'ruled-lines'] },
  'f3-null-sink-relay': { family: 'F3', path: 'assets/novel/backgrounds/f3-null-sink-relay.svg', alt: 'A brass relay room with a dark null-sink, red warning walls and copper conduits.', palette: ['#100A08', '#FF6B57', '#F0B36A', '#F0D9CF'], motifs: ['relay', 'null-sink', 'warning'] },
  'f4-glass-office': { family: 'F4', path: 'assets/novel/backgrounds/f4-glass-office.svg', alt: 'A polished glass office with copper pipes behind the glass and rows of monitors.', palette: ['#0A0710', '#B69BFF', '#D8D8E8', '#F0D9CF'], motifs: ['glass', 'monitors', 'copper'] },
  'f5-green-engine-room': { family: 'F5', path: 'assets/novel/backgrounds/f5-green-engine-room.svg', alt: 'A hot green engine room with brass gauges, steam and sweating conduits.', palette: ['#0A0C0A', '#B8C79A', '#F0B36A', '#DCE0D8'], motifs: ['gauges', 'steam', 'engine'] },
  'f6-quorum-rings': { family: 'F6', path: 'assets/novel/backgrounds/f6-quorum-rings.svg', alt: 'Layered ballot rings and quorum arcs over a gold-lit ledger.', palette: ['#0B0906', '#E0B45C', '#63E0D0', '#E6DCC4'], motifs: ['ballot-rings', 'quorum-arcs', 'tallies'] },
  'f7-mirror-shards': { family: 'F7', path: 'assets/novel/backgrounds/f7-mirror-shards.svg', alt: 'Mirrored shards and a byte grid reflecting a dark brass rack.', palette: ['#061012', '#63E0D0', '#D8F4EF', '#2A5A58'], motifs: ['mirrors', 'byte-grid', 'reflections'] },
  'f8-triage-grid': { family: 'F8', path: 'assets/novel/backgrounds/f8-triage-grid.svg', alt: 'Hospital grids, firewall patterns and a scanning audit beam.', palette: ['#07100A', '#9AD08A', '#DCE8D8', '#3A5A3A'], motifs: ['triage-grid', 'firewall', 'scan'] },
  'f9-audit-stack': { family: 'F9', path: 'assets/novel/backgrounds/f9-audit-stack.svg', alt: 'Stacked certification pages, seals and an audit trail under sage light.', palette: ['#0A0C0A', '#B8C79A', '#DCE0D8', '#4A5A4A'], motifs: ['audit-stack', 'seals', 'trail'] },
  'f10-ledger-graph': { family: 'F10', path: 'assets/novel/backgrounds/f10-ledger-graph.svg', alt: 'Brass ledger pages, hash chains and a blue node graph in a dark room.', palette: ['#070A14', '#7C9CFF', '#DCE3FF', '#2B3A6B'], motifs: ['ledger', 'hash-chain', 'node-graph'] },
  'f11-quantum-fringe': { family: 'F11', path: 'assets/novel/backgrounds/f11-quantum-fringe.svg', alt: 'Interference fringes and a violet bit grid over a dark brass horizon.', palette: ['#0B0710', '#A78BFA', '#E2D9FF', '#4A3A7A'], motifs: ['fringes', 'bit-grid', 'interference'] },
  'f12-court-sunrise': { family: 'F12', path: 'assets/novel/backgrounds/f12-court-sunrise.svg', alt: 'Wood paneling, columns and a harbor sunrise at court height.', palette: ['#0D0B08', '#C8B08A', '#E8DFCC', '#5A4A38'], motifs: ['columns', 'wood', 'sunrise'] }
};

const PORTRAITS = {
  'elias-neutral': { path: 'assets/novel/portraits/elias-neutral.svg', family: 'F1', palette: ['#0B0E10', '#C9A227', '#B87333', '#F0B36A', '#63E0D0'], motifs: ['face', 'goggles', 'brass'], alt: 'Elias Vance in neutral profile, brass goggles pushed up, coat and tools.' },
  'elias-focused': { path: 'assets/novel/portraits/elias-focused.svg', family: 'F1', palette: ['#0B0E10', '#C9A227', '#B87333', '#F0B36A', '#63E0D0'], motifs: ['face', 'goggles', 'terminal'], alt: 'Elias Vance focused over a terminal, goggles lowered, hands precise.' },
  'elias-alert': { path: 'assets/novel/portraits/elias-alert.svg', family: 'F1', palette: ['#0B0E10', '#C9A227', '#B87333', '#F0B36A', '#63E0D0'], motifs: ['face', 'alert-light', 'brass'], alt: 'Elias Vance alert, brass goggles down, warning light reflected in the lenses.' },
  'priya-holo': { path: 'assets/novel/portraits/priya-holo.svg', family: 'F2', palette: ['#0C0B09', '#C9A86A', '#E0B45C', '#A78BFA', '#D9D0BF'], motifs: ['hologram', 'violet-light'], alt: 'Priya as a flickering holographic archivist, silver-violet light.' },
  'priya-glitch': { path: 'assets/novel/portraits/priya-glitch.svg', family: 'F2', palette: ['#0C0B09', '#C9A86A', '#E0B45C', '#A78BFA', '#D9D0BF'], motifs: ['hologram', 'glitch'], alt: 'Priya as a glitching holographic archivist, fragmented light.' },
  'marcus-helm': { path: 'assets/novel/portraits/marcus-helm.svg', family: 'F5', palette: ['#0A0C0A', '#B8C79A', '#F0B36A', '#DCE0D8'], motifs: ['helm', 'mechanic'], alt: 'Marcus in a pilot helm, oil under his nails, mechanic silhouette.' },
  'marcus-grit': { path: 'assets/novel/portraits/marcus-grit.svg', family: 'F5', palette: ['#0A0C0A', '#B8C79A', '#F0B36A', '#DCE0D8'], motifs: ['helm', 'grit'], alt: 'Marcus with grease and grit, mechanic silhouette.' },
  'thorne-coat': { path: 'assets/novel/portraits/thorne-coat.svg', family: 'F4', palette: ['#0A0710', '#B87333', '#7C9CFF', '#D8D8E8'], motifs: ['coat', 'profile'], alt: 'Alistair Thorne in a dark coat, calm and well-dressed.' },
  'thorne-offer': { path: 'assets/novel/portraits/thorne-offer.svg', family: 'F4', palette: ['#0A0710', '#B87333', '#7C9CFF', '#D8D8E8'], motifs: ['coat', 'offer'], alt: 'Alistair Thorne extending an offer, calm and well-dressed.' },
  'echo-murmur': { path: 'assets/novel/portraits/echo-murmur.svg', family: 'F3', palette: ['#100A08', '#FF6B57', '#F0B36A', '#7A2B22'], motifs: ['echo', 'frames'], alt: 'The Echo as a murmuring machine intelligence, layered voices and frame traces.' },
  'echo-cascade': { path: 'assets/novel/portraits/echo-cascade.svg', family: 'F3', palette: ['#100A08', '#FF6B57', '#F0B36A', '#7A2B22'], motifs: ['echo', 'cascade'], alt: 'The Echo in cascade, layered voices and frame traces breaking apart.' },
  'witness-neutral': { path: 'assets/novel/portraits/witness-neutral.svg', family: 'F1', palette: ['#0B0E10', '#C9A227', '#B87333', '#F0B36A', '#63E0D0'], motifs: ['witness', 'profile'], alt: 'The witness in neutral profile, no identifying insignia, hands ready.' }
};

const MOODS = {
  'amber-cyan': { family: 'F1', accent: '#F0B36A', secondary: '#63E0D0', palette: ['#0B0E10', '#C9A227', '#B87333', '#F0B36A', '#63E0D0'] },
  'amber-violet': { family: 'F2', accent: '#E0B45C', secondary: '#A78BFA', palette: ['#0C0B09', '#C9A86A', '#E0B45C', '#A78BFA', '#D9D0BF'] },
  'red-amber': { family: 'F3', accent: '#FF6B57', secondary: '#F0B36A', palette: ['#100A08', '#FF6B57', '#F0B36A', '#7A2B22'] },
  'copper-blue': { family: 'F4', accent: '#B87333', secondary: '#7C9CFF', palette: ['#0A0710', '#B87333', '#7C9CFF', '#D8D8E8'] },
  'green-amber': { family: 'F5', accent: '#B8C79A', secondary: '#F0B36A', palette: ['#0A0C0A', '#B8C79A', '#F0B36A', '#DCE0D8'] },
  'gold-cyan': { family: 'F6', accent: '#E0B45C', secondary: '#63E0D0', palette: ['#0B0906', '#E0B45C', '#63E0D0', '#E6DCC4'] },
  'cyan-violet': { family: 'F7', accent: '#63E0D0', secondary: '#A78BFA', palette: ['#061012', '#63E0D0', '#A78BFA', '#D8F4EF'] },
  'green-cyan': { family: 'F8', accent: '#9AD08A', secondary: '#63E0D0', palette: ['#07100A', '#9AD08A', '#63E0D0', '#DCE8D8'] },
  'sage-amber': { family: 'F9', accent: '#B8C79A', secondary: '#F0B36A', palette: ['#0A0C0A', '#B8C79A', '#F0B36A', '#DCE0D8'] },
  'blue-violet': { family: 'F10', accent: '#7C9CFF', secondary: '#A78BFA', palette: ['#070A14', '#7C9CFF', '#A78BFA', '#DCE3FF'] },
  'violet-cyan': { family: 'F11', accent: '#A78BFA', secondary: '#63E0D0', palette: ['#0B0710', '#A78BFA', '#63E0D0', '#E2D9FF'] },
  'amber-brown': { family: 'F12', accent: '#C8B08A', secondary: '#F0B36A', palette: ['#0D0B08', '#C8B08A', '#F0B36A', '#E8DFCC'] }
};

const AUDIO = {
  'sub-drone': { kind: 'music', defaultEnabled: false, mute: true, gainDb: -22, loop: true },
  'charter-pulse': { kind: 'music', defaultEnabled: false, mute: true, gainDb: -22, loop: true },
  'ember-hum': { kind: 'music', defaultEnabled: false, mute: true, gainDb: -22, loop: true },
  'static-bed': { kind: 'music', defaultEnabled: false, mute: true, gainDb: -24, loop: true },
  'rain-loop': { kind: 'music', defaultEnabled: false, mute: true, gainDb: -24, loop: true },
  'quorum-choir': { kind: 'music', defaultEnabled: false, mute: true, gainDb: -22, loop: true },
  'mirror-tone': { kind: 'music', defaultEnabled: false, mute: true, gainDb: -24, loop: true },
  'triage-tone': { kind: 'music', defaultEnabled: false, mute: true, gainDb: -24, loop: true },
  'audit-chime': { kind: 'music', defaultEnabled: false, mute: true, gainDb: -22, loop: true },
  'ledger-pulse': { kind: 'music', defaultEnabled: false, mute: true, gainDb: -22, loop: true },
  'quantum-drone': { kind: 'music', defaultEnabled: false, mute: true, gainDb: -24, loop: true },
  'court-amber': { kind: 'music', defaultEnabled: false, mute: true, gainDb: -22, loop: true },
  'rain-hum': { kind: 'ambient', defaultEnabled: false, mute: true, gainDb: -20, loop: true },
  'steam-hum': { kind: 'ambient', defaultEnabled: false, mute: true, gainDb: -20, loop: true },
  'hum-rumble': { kind: 'ambient', defaultEnabled: false, mute: true, gainDb: -20, loop: true },
  'relay-hum': { kind: 'ambient', defaultEnabled: false, mute: true, gainDb: -22, loop: true },
  'office-hum': { kind: 'ambient', defaultEnabled: false, mute: true, gainDb: -22, loop: true },
  'engine-roar': { kind: 'ambient', defaultEnabled: false, mute: true, gainDb: -20, loop: true },
  'quorum-hum': { kind: 'ambient', defaultEnabled: false, mute: true, gainDb: -22, loop: true },
  'mirror-hum': { kind: 'ambient', defaultEnabled: false, mute: true, gainDb: -24, loop: true },
  'triage-hum': { kind: 'ambient', defaultEnabled: false, mute: true, gainDb: -24, loop: true },
  'audit-hum': { kind: 'ambient', defaultEnabled: false, mute: true, gainDb: -22, loop: true },
  'ledger-hum': { kind: 'ambient', defaultEnabled: false, mute: true, gainDb: -22, loop: true },
  'quantum-hum': { kind: 'ambient', defaultEnabled: false, mute: true, gainDb: -24, loop: true },
  'court-hum': { kind: 'ambient', defaultEnabled: false, mute: true, gainDb: -22, loop: true },
  'terminal-boot': { kind: 'sfx', defaultEnabled: false, mute: true, gainDb: -14, loop: false },
  'vote-chime': { kind: 'sfx', defaultEnabled: false, mute: true, gainDb: -14, loop: false },
  'alert-sting': { kind: 'sfx', defaultEnabled: false, mute: true, gainDb: -12, loop: false },
  'seal-chime': { kind: 'sfx', defaultEnabled: false, mute: true, gainDb: -14, loop: false }
};

const MUSIC_FOR_FAMILY = {
  F1: 'sub-drone', F2: 'charter-pulse', F3: 'ember-hum', F4: 'static-bed', F5: 'rain-loop',
  F6: 'quorum-choir', F7: 'mirror-tone', F8: 'triage-tone', F9: 'audit-chime',
  F10: 'ledger-pulse', F11: 'quantum-drone', F12: 'court-amber'
};

const AMBIENT_FOR_FAMILY = {
  F1: 'steam-hum', F2: 'hum-rumble', F3: 'relay-hum', F4: 'office-hum', F5: 'engine-roar',
  F6: 'quorum-hum', F7: 'mirror-hum', F8: 'triage-hum', F9: 'audit-hum',
  F10: 'ledger-hum', F11: 'quantum-hum', F12: 'court-hum'
};

// ------------------------------------------------------------ prototype map
const SCENE_TITLES = {
  'ch-01-open': 'The Waking',
  'ch-01-elias': 'Elias Explains',
  'ch-01-console': 'The Console',
  'ch-01-seal': 'The Seal',
  'ch-02-warning': 'The Quorum Chamber',
  'ch-02-quorum': 'The Vote',
  'ch-03-alert': 'The Alert',
  'ch-03-patch': 'The Patch',
  'ch-03-trace': 'The Trace',
  'ch-03-bridge': 'The Bridge',
  'ch-04-office': 'The Glass Office',
  'ch-04-ledger': 'The Ledger of Gaps',
  'ch-05-engine': 'The Green Engine Room',
  'ch-05-ledger': 'The Resilience Ledger'
};

const CHAPTER_TITLES = { 1: 'The Waking', 2: 'The Quorum Chamber', 3: 'The Null-Sink Relay', 4: 'The Glass Office', 5: 'The Green Engine Room' };

const SCENE_MAP = {
  'ch-01-open': { entry: 'prologue', relation: 'cold-open', prototypeOnly: false, note: 'Atmospheric cold open; shares the hum, the terminal and the waking motif with the prologue.' },
  'ch-01-elias': { entry: 'ch-01', relation: 'character-beat', prototypeOnly: false, note: 'Elias explains the FramePool; manuscript ch1 is the hum/terminal chapter.' },
  'ch-01-console': { entry: 'ch-01', relation: 'code-beat', prototypeOnly: false, note: 'FramePool challenge; maps to manuscript cb-01 and prototype chapter1_framepool.' },
  'ch-01-seal': { entry: 'ch-01', relation: 'consequence-beat', prototypeOnly: false, note: 'Sealing the pool closes the hum/protocol arc in manuscript ch1.' },
  'ch-02-warning': { entry: 'ch-02', relation: 'governance-setup', prototypeOnly: false, note: 'Byzantine failure and BFT threshold; manuscript ch2 is the OmniCorp offer.' },
  'ch-02-quorum': { entry: 'ch-02', relation: 'vote-scene', prototypeOnly: false, note: 'G-2029-047 vote; manuscript ch2 introduces Thorne/OmniCorp pressure.' },
  'ch-03-alert': { entry: 'ch-03', relation: 'attack-alert', prototypeOnly: false, note: 'AF_XDP and the coordinated attack; manuscript ch3 is the charter/legal attack.' },
  'ch-03-patch': { entry: 'ch-03', relation: 'manual-patch', prototypeOnly: false, note: 'Manual patch fails; the memory fabric, not the ring, is leaking.' },
  'ch-03-trace': { entry: 'ch-04', relation: 'trace-staging', prototypeOnly: false, note: 'Shadow pool and staging area; manuscript ch4 is the first real code attack.' },
  'ch-03-bridge': { entry: null, anchorEntry: 'ch-05', relation: 'simulation-bridge', prototypeOnly: true, note: 'Prototype-only bridge to the wider Simulation; its exits are client-side links to graph chapters 6/8.' },
  'ch-04-office': { entry: 'ch-04', relation: 'centralization-setup', prototypeOnly: false, note: 'Efficiency and centralization; manuscript ch4 is the first blood/attack chapter.' },
  'ch-04-ledger': { entry: 'ch-04', relation: 'ending-4', prototypeOnly: false, note: 'Ending 4, the centralization ledger; graph terminal 4.' },
  'ch-05-engine': { entry: 'ch-05', relation: 'resilience-setup', prototypeOnly: false, note: 'Resilience and latency; manuscript ch5 is the Ghost Update/DAO flood.' },
  'ch-05-ledger': { entry: 'ch-05', relation: 'ending-5', prototypeOnly: false, note: 'Ending 5, the resilience ledger; graph terminal 5.' }
};

const CHOICE_GRAPH = {
  'ask-elias': 'g-ch-01-c0',
  'examine-terminal': 'g-ch-01-c1',
  'lower-threshold': 'g-ch-02-c0',
  'maintain-threshold': 'g-ch-02-c1',
  'alert-elias': 'g-ch-03-c0',
  'patch-manually': 'g-ch-03-c1',
  'alert-trace-null-sink': 'g-ch-03-c2',
  'open-simulation-8': 'g-ch-07-c0',
  'open-simulation-6': 'g-ch-07-c1'
};

const CHOICE_NOTES = {
  'ask-elias': 'Same text as graph ch1 c0; the prototype retargets the beat to scene ch-01-elias.',
  'examine-terminal': 'Same text as graph ch1 c1; the prototype retargets the beat to scene ch-01-console.',
  'lower-threshold': 'Graph ch2 c0 is the lower-threshold branch; the prototype realizes it as vote option 1.',
  'maintain-threshold': 'Graph ch2 c1 is the resilience branch; the prototype realizes it as vote option 2.',
  'alert-elias': 'Same text as graph ch3 c0; the prototype loops back to ch-02-quorum.',
  'patch-manually': 'Same text as graph ch3 c1; the prototype continues to ch-03-patch.',
  'alert-trace-null-sink': 'Same text as the graph ch3 insertion c2; the prototype traces to ch-03-trace.',
  'open-simulation-8': 'Graph ch7 c0 (follow frames -> 8) realized as the bridge link to Chapter 8.',
  'open-simulation-6': 'Graph ch7 c1 (seal -> 6) realized as the bridge link to Chapter 6.',
  'follow-leak': 'VN-only exposition beat; no graph equivalent in prototype scope.',
  'seal-pool': 'VN-only consequence beat; no graph equivalent in prototype scope.',
  'console-trace-null-sink': 'VN-only trace beat; the graph equivalent is the ch3 insertion, already mapped above.',
  'report-seal': 'VN-only consequence beat; no graph equivalent in prototype scope.',
  'inspect-seal': 'VN-only consequence beat; no graph equivalent in prototype scope.',
  'ask-mechanism': 'VN-only exposition beat; no graph equivalent in prototype scope.',
  'ask-risk': 'VN-only exposition beat; no graph equivalent in prototype scope.',
  'ask-bft': 'VN-only exposition beat; no graph equivalent in prototype scope.',
  'ask-threshold': 'VN-only exposition beat; no graph equivalent in prototype scope.',
  'patch-seal-sink': 'VN-only patch outcome; the graph ch7 seal choice is the later bridge link.',
  'patch-follow-write': 'VN-only patch outcome; the graph ch7 follow choice is the later bridge link.',
  'trace-seal-sink': 'VN-only trace outcome; the graph ch7 seal choice is the later bridge link.',
  'follow-frames': 'VN-only trace outcome; the graph ch7 follow choice is the later bridge link.',
  'return-to-quorum': 'VN-only loop back to the vote; no graph equivalent in prototype scope.',
  'accept-efficiency': 'VN-only centralization beat; graph ch4 is a terminal with no choices.',
  'ask-cost': 'VN-only centralization beat; graph ch4 is a terminal with no choices.',
  'accept-cost': 'VN-only resilience beat; graph ch5 is a terminal with no choices.',
  'ask-latency': 'VN-only resilience beat; graph ch5 is a terminal with no choices.'
};

// ---------------------------------------------------------------- helpers
const prototypeSourceIds = { prologue: 'prologue', 'ch-01': '1', 'ch-02': '2', 'ch-03': '3', 'ch-04': '4', 'ch-05': '5' };
const unifiedForSource = Object.fromEntries(Object.entries(prototypeSourceIds).map(([unifiedId, sourceId]) => [sourceId, unifiedId]));
const prototypeEntryNumbers = { prologue: 'Prologue', 'ch-01': 1, 'ch-02': 2, 'ch-03': 3, 'ch-04': 4, 'ch-05': 5 };
const prototypeFamilyForEntry = { prologue: 'F1', 'ch-01': 'F1', 'ch-02': 'F2', 'ch-03': 'F3', 'ch-04': 'F4', 'ch-05': 'F5' };

const entryById = new Map();
for (const sourceId of Object.values(prototypeSourceIds)) {
  const source = walkManifest.entries.find((entry) => entry.id === sourceId);
  if (!source) throw new Error(`walkthrough entry missing: ${sourceId}`);
  entryById.set(sourceId, source);
}

function artForFamily(family, portrait) {
  const background = Object.entries(BACKGROUNDS).find(([, value]) => value.family === family)?.[0];
  if (!background) throw new Error(`no background for family ${family}`);
  const mood = Object.entries(MOODS).find(([, value]) => value.family === family)?.[0] || 'amber-cyan';
  const backgroundMeta = BACKGROUNDS[background];
  const portraitMeta = PORTRAITS[portrait || 'elias-neutral'];
  return {
    background: backgroundMeta.path,
    backgroundKey: background,
    portrait: portraitMeta.path,
    portraitKey: portrait || 'elias-neutral',
    mood,
    ambient: family === 'prologue' ? 'rain-hum' : AMBIENT_FOR_FAMILY[family] || 'steam-hum'
  };
}

function audioFor(family, sfx) {
  return {
    music: MUSIC_FOR_FAMILY[family] || 'sub-drone',
    ambient: family === 'prologue' ? 'rain-hum' : AMBIENT_FOR_FAMILY[family] || 'steam-hum',
    sfx: sfx || null,
    enabled: false,
    mute: true
  };
}

// ---------------------------------------------------------------- choices
const choiceRecords = new Map();
for (const scene of vnScenes) {
  for (const raw of scene.choices) {
    const link = Boolean(raw.next && typeof raw.next === 'object' && !Array.isArray(raw.next));
    const graphId = CHOICE_GRAPH[raw.id] || null;
    const targetKind = link ? 'link' : 'scene';
    choiceRecords.set(raw.id, {
      id: raw.id,
      text: raw.text,
      next: link ? raw.next : raw.next,
      targetKind,
      targetId: link ? raw.next.href : raw.next,
      flags: Array.isArray(raw.flags) ? raw.flags : [],
      voteOption: raw.voteOption ?? null,
      graphChoice: graphId,
      graphChapter: graphId ? Number(graphId.match(/ch-(\d+)-c/)?.[1]) || null : null,
      prototypeOnly: link,
      mappingNote: CHOICE_NOTES[raw.id] || 'VN-only beat; no graph equivalent in prototype scope.',
      scene: scene.id,
      sceneChapter: scene.chapter
    });
  }
}

const handoffChoice = {
  id: 'enter-core',
  text: 'Enter the Aegis Core',
  next: 'ch-01-open',
  targetKind: 'scene',
  targetId: 'ch-01-open',
  flags: ['prologue-complete'],
  voteOption: null,
  graphChoice: null,
  graphChapter: null,
  prototypeOnly: false,
  mappingNote: 'Canonical manuscript prologue cold open; hands off to the VN prototype scene ch-01-open.',
  scene: 'prologue',
  sceneChapter: 0,
  layer: 'canonical-prologue'
};

// -------------------------------------------------------- canonical entries
const canonicalEntries = Object.keys(prototypeSourceIds).map((unifiedId) => {
  const sourceId = prototypeSourceIds[unifiedId];
  const source = entryById.get(sourceId);
  const family = source.scene;
  const homeScenes = Object.entries(SCENE_MAP).filter(([, map]) => map.entry === unifiedId || map.anchorEntry === unifiedId);
  const ordered = [];
  for (const scene of vnScenes) {
    const map = SCENE_MAP[scene.id];
    const home = map.prototypeOnly ? map.anchorEntry : map.entry;
    if (home !== unifiedId) continue;
    for (const choice of scene.choices) if (!ordered.includes(choice.id)) ordered.push(choice.id);
  }
  return {
    id: `manuscript-${sourceId === 'prologue' ? 'prologue' : `ch-${String(sourceId).padStart(2, '0')}`}`,
    sourceId,
    kind: source.kind,
    number: prototypeEntryNumbers[unifiedId],
    title: source.title,
    sceneFamily: family,
    prototypeSceneFamily: prototypeFamilyForEntry[unifiedId],
    body: {
      ref: `content/unified/bodies/${unifiedId === 'prologue' ? 'prologue' : unifiedId}.json`,
      sha256: source.sha256
    },
    source: {
      path: 'content/walkthrough/manifest.json',
      entryId: sourceId,
      sha256: walkManifest.source.sha256
    },
    art: artForFamily(family, unifiedId === 'ch-01' ? 'elias-focused' : 'elias-neutral'),
    audio: audioFor(family, unifiedId === 'ch-01' ? 'terminal-boot' : unifiedId === 'ch-02' ? 'vote-chime' : unifiedId === 'ch-03' ? 'alert-sting' : 'seal-chime'),
    codeBeat: unifiedId === 'ch-01' ? 'chapter1_framepool' : null,
    manuscriptCodeBeat: source.codeBeatId || null,
    ending: null,
    scenes: homeScenes.filter(([, map]) => !map.prototypeOnly && map.entry === unifiedId).map(([id]) => id),
    prototypeOnlyScenes: homeScenes.filter(([, map]) => map.prototypeOnly && map.anchorEntry === unifiedId).map(([id]) => id),
    choiceIds: ordered,
    choices: ordered.map((id) => choiceRecords.get(id)),
    prototypeStatus: 'in-prototype',
    notes: source.guide && source.guide.status === 'placeholder' ? 'Canonical manuscript body; guide/lesson metadata remains a placeholder in the source.' : null
  };
});

// -------------------------------------------------------- playable entries
const prologueSource = entryById.get('prologue');
const playableEntries = [
  {
    id: 'prologue',
    kind: 'prologue',
    number: 'Prologue',
    chapterNumber: 'Prologue',
    title: prologueSource.title,
    chapterTitle: prologueSource.title,
    sceneLabel: 'Cold open',
    sceneFamily: 'F1',
    prototypeSceneFamily: 'F1',
    body: { ref: 'content/unified/bodies/prologue.json', sha256: prologueSource.sha256 },
    source: {
      path: 'content/walkthrough/manifest.json',
      entryId: 'prologue',
      sha256: walkManifest.source.sha256
    },
    art: artForFamily('prologue', 'elias-neutral'),
    audio: audioFor('prologue', null),
    choices: [handoffChoice],
    choiceIds: ['enter-core'],
    codeBeat: null,
    manuscriptCodeBeat: null,
    vote: null,
    ending: null,
    prototypeOnly: false,
    anchorEntry: null,
    relation: 'canonical-cold-open',
    prototypeOnlyReason: null,
    normalization: { from: 'third-person', to: 'third-person', exception: null, notes: 'Canonical manuscript prose, already third person.' },
    mappingNote: 'Canonical prologue cold open; hands off to the VN prototype scene ch-01-open.',
    journal: {
      entry: 'The first success: the hum is heard before it is understood, in a basement beneath the frost line.',
      clues: ['the hum', 'the Aegis Core', 'Elias Vance'],
      terms: ['hum', 'Aegis Core', 'Byzantine consensus'],
      characters: ['Elias Vance']
    },
    alt: 'A rain-lit brass-and-glass Aegis Core on a ridge at night, searchlight beams and a distant city.',
    prototypeStatus: 'in-prototype',
    layer: 'canonical-prologue'
  },
  ...vnScenes.map((source) => {
    const map = SCENE_MAP[source.id];
    const proseRow = proseById.get(source.id);
    if (!proseRow) throw new Error(`missing normalized prose for ${source.id}`);
    const chapter = source.chapter;
    const prototypeFamily = map.prototypeOnly ? 'F3' : `F${Math.min(5, Math.max(1, chapter))}`;
    const mood = Object.entries(MOODS).find(([, value]) => value.family === prototypeFamily)?.[0] || 'amber-cyan';
    const background = Object.entries(BACKGROUNDS).find(([, value]) => value.family === prototypeFamily)?.[0] || 'f1-machine-hall';
    const sourcePortrait = source.portrait.split('/').pop().replace('.svg', '');
    const portrait = sourcePortrait === 'neutral-witness' ? 'witness-neutral' : sourcePortrait;
    return {
      id: source.id,
      kind: 'scene',
      number: chapter,
      chapterNumber: chapter,
      title: SCENE_TITLES[source.id] || source.id,
      chapterTitle: CHAPTER_TITLES[chapter] || `Chapter ${chapter}`,
      sceneLabel: `Chapter ${chapter} · ${SCENE_TITLES[source.id] || source.id}`,
      sceneFamily: map.prototypeOnly ? 'F3' : `F${chapter}`,
      prototypeSceneFamily: prototypeFamily,
      body: { ref: `content/unified/bodies/scenes/${source.id}.json`, sha256: sha256Text(proseRow.prose) },
      source: {
        path: `content/visual-novel/scenes/ch-${String(chapter).padStart(2, '0')}.json`,
        sceneId: source.id,
        sha256: sha256(readText(path.join(VN, 'manifest.json')))
      },
      art: { background: BACKGROUNDS[background].path, backgroundKey: background, portrait: PORTRAITS[portrait].path, portraitKey: portrait, mood, ambient: AMBIENT_FOR_FAMILY[prototypeFamily] || 'steam-hum' },
      audio: audioFor(prototypeFamily, source.id === 'ch-01-console' ? 'terminal-boot' : source.id === 'ch-02-quorum' ? 'vote-chime' : source.id.startsWith('ch-03') ? 'alert-sting' : source.id.endsWith('ledger') ? 'seal-chime' : null),
      choices: source.choices.map((raw) => choiceRecords.get(raw.id)),
      choiceIds: source.choices.map((choice) => choice.id),
      codeBeat: source.codeBeat || null,
      manuscriptCodeBeat: null,
      vote: source.vote ? {
        proposalId: source.vote.proposalId,
        description: source.vote.description,
        options: source.vote.options.map((option) => ({ voteOption: option.voteOption, text: option.text, impact: option.impact, id: option.id }))
      } : null,
      ending: source.ending ?? null,
      prototypeOnly: map.prototypeOnly,
      anchorEntry: map.prototypeOnly ? map.anchorEntry : map.entry,
      relation: map.relation,
      prototypeOnlyReason: map.prototypeOnly ? map.note : null,
      normalization: { from: 'second-person', to: 'third-person', exception: proseRow.exception || null, notes: proseRow.notes },
      mappingNote: map.note,
      journal: source.journal,
      alt: source.alt,
      sourcePortrait,
      artPortrait: portrait,
      prototypeStatus: 'in-prototype',
      layer: 'vn-prototype'
    };
  })
];

// ------------------------------------------------------------ chapters/votes
const chapters = [
  { number: 'Prologue', title: 'Prologue: The First Success', scenes: ['prologue'], ending: null },
  { number: 1, title: CHAPTER_TITLES[1], scenes: ['ch-01-open', 'ch-01-elias', 'ch-01-console', 'ch-01-seal'], ending: null },
  { number: 2, title: CHAPTER_TITLES[2], scenes: ['ch-02-warning', 'ch-02-quorum'], ending: null },
  { number: 3, title: CHAPTER_TITLES[3], scenes: ['ch-03-alert', 'ch-03-patch', 'ch-03-trace', 'ch-03-bridge'], ending: null },
  { number: 4, title: CHAPTER_TITLES[4], scenes: ['ch-04-office', 'ch-04-ledger'], ending: 4 },
  { number: 5, title: CHAPTER_TITLES[5], scenes: ['ch-05-engine', 'ch-05-ledger'], ending: 5 }
];

const prototypeEndings = {
  '4': { entry: 'ch-04-ledger', scene: 'ch-04-ledger', title: 'Ending 4 — The Ledger of Gaps (Centralization)', graphEnding: 4, terminal: true },
  '5': { entry: 'ch-05-ledger', scene: 'ch-05-ledger', title: 'Ending 5 — The Ledger of Gaps (Resilience)', graphEnding: 5, terminal: true }
};

const prototypeVotes = [{
  proposalId: 'G-2029-047',
  chapter: 2,
  scene: 'ch-02-quorum',
  description: 'Adjust the BFT Threshold for the Aegis Core Consensus Layer.',
  options: [
    { voteOption: 1, text: 'Lower to 40% for speed', impact: 'Vulnerability opens; centralization increases.', choiceIds: ['lower-threshold'] },
    { voteOption: 2, text: 'Maintain the 55.5% threshold', impact: 'OmniCorp attack increases tension; resilience holds.', choiceIds: ['maintain-threshold'] }
  ]
}];

const prototypeCodeBeats = [{
  id: 'chapter1_framepool',
  lessonId: 'chapter1_framepool',
  chapter: 1,
  scene: 'ch-01-open',
  challengeScene: 'ch-01-console',
  language: 'go',
  title: 'FramePool: zero-copy buffer reuse',
  description: 'Elias needs a frame pool that recycles buffers instead of allocating a new one for every frame. Implement acquire/release so a released buffer can be reused.',
  scope: 'prototype'
}];

const characters = vnManifest.characters.map((character) => ({
  ...character,
  portrait: character.portrait.split('/').pop().replace(/\.svg$/, ''),
  portraitPath: character.portrait,
  fullCast: true,
  prototype: true
}));

const counts = {
  entries: playableEntries.length,
  scenes: vnScenes.length,
  choices: playableEntries.reduce((sum, entry) => sum + entry.choices.length, 0),
  prototypeChoices: vnScenes.reduce((sum, scene) => sum + scene.choices.length, 0),
  canonicalHandoffChoices: 1,
  canonicalEntries: canonicalEntries.length,
  endings: Object.keys(prototypeEndings).length,
  votes: prototypeVotes.length,
  codeBeats: prototypeCodeBeats.length,
  characters: characters.length,
  prototypeOnlyScenes: playableEntries.filter((entry) => entry.prototypeOnly).length,
  prototypeOnlyChoices: playableEntries.reduce((sum, entry) => sum + entry.choices.filter((choice) => choice.prototypeOnly).length, 0)
};

const bodyHashes = Object.fromEntries(canonicalEntries.map((entry) => [entry.id, entry.body.sha256]));
const proseHashes = Object.fromEntries(vnScenes.map((scene) => [scene.id, sha256Text(proseById.get(scene.id).prose)]));
const sceneBodyHashes = Object.fromEntries(vnScenes.map((scene) => [scene.id, sha256Text(proseById.get(scene.id).prose)]));

const manifest = {
  schemaVersion: 1,
  novelId: 'the-brass-protocol',
  title: 'The Brass Protocol',
  perspective: 'third-person',
  startEntry: 'prologue',
  startScene: 'prologue',
  entries: playableEntries,
  chapters,
  canonicalEntries,
  prototype: {
    version: '1.0.0',
    scope: 'prologue + chapters 1-5',
    sceneIds: vnScenes.map((scene) => scene.id),
    endings: prototypeEndings,
    votes: prototypeVotes,
    codeBeats: prototypeCodeBeats,
    characters,
    markers: {
      prototypeOnly: true,
      fullScopeExcluded: [
        'manuscript chapters 6-38 and epilogue',
        'graph chapters 8-20 and endings 14/20',
        'vote G-2029-051',
        'code beats outside chapter 1'
      ],
      linkPolicy: 'Client-side links exit the prototype to the Simulation (/); they are marked prototypeOnly and are not unified entries.',
      handoff: 'The canonical prologue entry hands off to ch-01-open; it is not a VN scene.'
    }
  },
  endings: prototypeEndings,
  votes: prototypeVotes,
  codeBeats: prototypeCodeBeats,
  characters,
  artKeys: BACKGROUNDS,
  portraitKeys: PORTRAITS,
  moods: MOODS,
  audioKeys: AUDIO,
  assets: {
    root: 'frontend/novel/assets',
    manifest: 'frontend/novel/assets/manifest.json',
    fallbacks: 'frontend/novel/assets/fallbacks',
    note: 'Art keys resolve under frontend/novel/assets; missing files use the deterministic procedural fallback.'
  },
  counts,
  hashes: {
    bodies: bodyHashes,
    prose: proseHashes,
    sceneBodies: sceneBodyHashes,
    sources: {
      walkthroughManifest: sha256(readText(path.join(WALK, 'manifest.json'))),
      manuscript: walkManifest.source.sha256,
      vnManifest: sha256(readText(path.join(VN, 'manifest.json'))),
      narrativeData: sha256(readText(GRAPH_BASE)),
      expansionsPackage: sha256(readText(path.join(EXPANSIONS, 'package.json'))),
      artManifest: sha256(readText(ART_MANIFEST)),
      expansionsChapters: Object.fromEntries([...expansionChapters.entries()].map(([id]) => [id, sha256(readText(path.join(EXPANSIONS, expansionsPkg.chapters.find((entry) => entry.id === id).file)))]))
    }
  },
  canonMap: { ref: 'canon-map.json', note: 'Complete 40-entry / 20-chapter / 14-scene canon map, hash pins, edges, orphans and scope markers.' }
};

const unifiedDigest = sha256Text(stableStringify({ entries: manifest.entries, canonicalEntries: manifest.canonicalEntries, chapters: manifest.chapters, prototype: manifest.prototype }));

// --------------------------------------------------------------- full 40/20 manifest
const pad2 = (value) => String(value).padStart(2, '0');
const manuscriptEntryId = (source) => (source.id === 'epilogue' ? 'msepilogue' : `msch-${pad2(source.id)}`);
const graphEntryId = (id) => `ch-${pad2(id)}`;
const nextManuscriptId = (source) => {
  const index = walkManifest.entries.indexOf(source);
  const next = walkManifest.entries[index + 1];
  return next ? manuscriptEntryId(next) : 'prologue';
};

const fullManuscriptEntry = (source) => {
  const id = manuscriptEntryId(source);
  const body = readJson(path.join(ROOT, 'backend/src/content/manuscript', source.body));
  if (body.sha256 !== source.sha256) throw new Error(`full manuscript body hash mismatch for ${source.id}`);
  const isEpilogue = source.id === 'epilogue';
  const nextId = nextManuscriptId(source);
  const choices = isEpilogue
    ? [{
        id: 'return-to-title',
        text: 'Return to the title',
        next: 'prologue',
        targetKind: 'scene',
        targetId: 'prologue',
        flags: [],
        voteOption: null,
        graphChoice: null,
        graphChapter: null,
        prototypeOnly: false,
        mappingNote: 'Full-scope epilogue handoff back to the title.',
        scene: id,
        sceneChapter: 0
      }]
    : [{
        id: `continue-${nextId}`,
        text: 'Continue',
        next: nextId,
        targetKind: 'scene',
        targetId: nextId,
        flags: [],
        voteOption: null,
        graphChoice: null,
        graphChapter: null,
        prototypeOnly: false,
        mappingNote: 'Linear manuscript continuation.',
        scene: id,
        sceneChapter: isEpilogue ? 0 : source.number
      }];
  return {
    id,
    kind: source.kind,
    number: source.number,
    chapterNumber: source.number,
    title: source.title,
    chapterTitle: isEpilogue ? 'Epilogue: The Hum Returns' : source.title,
    sceneLabel: isEpilogue ? 'Epilogue' : `Chapter ${source.number}`,
    sceneFamily: source.scene,
    prototypeSceneFamily: source.scene,
    body: { ref: `content/unified/bodies/${id}.json`, sha256: source.sha256 },
    source: { path: 'content/walkthrough/manifest.json', entryId: source.id, sha256: source.sourceSha256 },
    art: artForFamily(source.scene, 'elias-neutral'),
    audio: audioFor(source.scene, null),
    choices,
    choiceIds: choices.map((choice) => choice.id),
    codeBeat: null,
    manuscriptCodeBeat: source.codeBeatId || null,
    vote: null,
    ending: null,
    scenes: [],
    prototypeOnlyScenes: [],
    prototypeOnly: false,
    anchorEntry: null,
    relation: 'full-manuscript',
    prototypeOnlyReason: null,
    normalization: { from: 'third-person', to: 'third-person', exception: null, notes: 'Canonical manuscript prose, already third person.' },
    mappingNote: isEpilogue ? 'Full-scope epilogue.' : 'Full-scope manuscript chapter.',
    journal: {
      entry: source.title,
      clues: [],
      terms: source.guide?.terms || [],
      characters: []
    },
    alt: null,
    prototypeStatus: 'full',
    layer: 'full-manuscript'
  };
};

const fullGraphEntry = (id) => {
  const data = expansionChapters.get(id);
  const chapter = graphChapters.get(id);
  if (!data || !chapter) throw new Error(`missing expansion chapter ${id}`);
  const entryId = graphEntryId(id);
  const family = id === 21 ? 'F11' : `F${Math.min(12, Math.max(6, id))}`;
  const choices = chapter.choices.map((choice, index) => {
    const target = Number(choice.nextChapter);
    const targetId = target === 6 ? 'ch-03-bridge' : target === 2 ? 'ch-02-quorum' : target === 5 ? 'ch-05-engine' : graphEntryId(target);
    const choiceId = `${entryId}-c${index}`;
    return {
      id: choiceId,
      text: choice.text,
      next: targetId,
      targetKind: 'scene',
      targetId,
      flags: [],
      voteOption: choice.optionId ?? null,
      graphChoice: `g-ch-${pad2(id)}-c${index}`,
      graphChapter: id,
      prototypeOnly: false,
      mappingNote: 'Full-scope simulation choice.',
      scene: entryId,
      sceneChapter: id
    };
  });
  const interactive = chapter.interactiveElement;
  const vote = interactive?.type === 'governance_vote'
    ? {
        proposalId: interactive.proposalId,
        description: interactive.description,
        options: chapter.choices.map((choice, index) => ({
          voteOption: choice.optionId ?? index + 1,
          text: choice.text,
          impact: interactive.options[index]?.impact || '',
          choiceIds: [`${entryId}-c${index}`]
        }))
      }
    : null;
  return {
    id: entryId,
    kind: 'chapter',
    number: `S${id}`,
    chapterNumber: `S${id}`,
    title: data.title || chapter.title || `Chapter ${id}`,
    chapterTitle: data.title || chapter.title || `Chapter ${id}`,
    sceneLabel: `Simulation · Chapter ${id}`,
    sceneFamily: family,
    prototypeSceneFamily: family,
    body: { ref: `content/unified/bodies/${entryId}.json`, sha256: sha256Text(data.text) },
    source: {
      path: `backend/src/content/expansions/${expansionsPkg.chapters.find((entry) => entry.id === id).file}`,
      entryId: id,
      sha256: sha256(readText(path.join(EXPANSIONS, expansionsPkg.chapters.find((entry) => entry.id === id).file)))
    },
    art: artForFamily(family, 'elias-neutral'),
    audio: audioFor(family, null),
    choices,
    choiceIds: choices.map((choice) => choice.id),
    codeBeat: interactive?.type === 'code_snippet' ? interactive.id || interactive.lessonId || null : null,
    manuscriptCodeBeat: null,
    vote,
    ...(Array.isArray(data.weave) ? { weave: data.weave } : {}),
    ending: id === 14 || id === 20 || id === 21 ? id : null,
    scenes: [],
    prototypeOnlyScenes: [],
    prototypeOnly: false,
    anchorEntry: null,
    relation: 'full-graph',
    prototypeOnlyReason: null,
    normalization: { from: 'third-person', to: 'third-person', exception: null, notes: 'Expansion chapter prose, third person.' },
    mappingNote: 'Full-scope simulation chapter.',
    journal: { entry: data.title, clues: [], terms: [], characters: [] },
    alt: null,
    prototypeStatus: 'full',
    layer: 'full-graph'
  };
};

const fullBridgeEntry = (entry) => {
  const choices = [
    {
      id: 'continue-novel-ch06',
      text: 'Continue the novel at Chapter 6',
      next: 'msch-06',
      targetKind: 'scene',
      targetId: 'msch-06',
      flags: [],
      voteOption: null,
      graphChoice: null,
      graphChapter: null,
      prototypeOnly: false,
      mappingNote: 'Full-scope handoff to the linear manuscript chapter 6.',
      scene: 'ch-03-bridge',
      sceneChapter: 3
    },
    {
      id: 'enter-simulation-ch07',
      text: 'Enter the Simulation at Chapter 7',
      next: 'ch-07',
      targetKind: 'scene',
      targetId: 'ch-07',
      flags: [],
      voteOption: null,
      graphChoice: null,
      graphChapter: null,
      prototypeOnly: false,
      mappingNote: 'Full-scope handoff to the interactive simulation chapter 7.',
      scene: 'ch-03-bridge',
      sceneChapter: 3
    },
    {
      id: 'see-ending-4',
      text: 'See Ending 4 — Centralization',
      next: 'ch-04-office',
      targetKind: 'scene',
      targetId: 'ch-04-office',
      flags: [],
      voteOption: null,
      graphChoice: null,
      graphChapter: null,
      prototypeOnly: false,
      mappingNote: 'Full-scope handoff to the centralization ledger.',
      scene: 'ch-03-bridge',
      sceneChapter: 3
    },
    {
      id: 'see-ending-5',
      text: 'See Ending 5 — Resilience',
      next: 'ch-05-engine',
      targetKind: 'scene',
      targetId: 'ch-05-engine',
      flags: [],
      voteOption: null,
      graphChoice: null,
      graphChapter: null,
      prototypeOnly: false,
      mappingNote: 'Full-scope handoff to the resilience ledger.',
      scene: 'ch-03-bridge',
      sceneChapter: 3
    },
    ...entry.choices.filter((choice) => choice.id === 'return-to-quorum')
  ];
  return {
    ...entry,
    choices,
    choiceIds: choices.map((choice) => choice.id),
    prototypeOnly: false,
    prototypeStatus: 'full',
    layer: 'full-bridge',
    mappingNote: 'Full-scope bridge with scene targets to the novel and simulation.',
    prototypeOnlyReason: null
  };
};

const fullEntries = [
  ...playableEntries.map((entry) => (entry.id === 'ch-03-bridge' ? fullBridgeEntry(entry) : entry)),
  ...walkManifest.entries.filter((source) => source.id === 'epilogue' || Number(source.id) > 5).map(fullManuscriptEntry),
  ...expansionChapters.keys().map(fullGraphEntry)
];

const fullChapters = [
  ...manifest.chapters,
  { number: 6, title: 'Chapter 6 — Novel', scenes: ['msch-06'], ending: null },
  ...Array.from({ length: 15 }, (_, index) => {
    const number = 7 + index;
    return [
      { number, title: `Chapter ${number} — Novel`, scenes: [`msch-${pad2(number)}`], ending: null },
      { number: `S${number}`, title: `Simulation · Chapter ${number}`, scenes: [graphEntryId(number)], ending: number === 14 || number === 20 || number === 21 ? number : null }
    ];
  }).flat(),
  ...Array.from({ length: 17 }, (_, index) => {
    const number = 22 + index;
    return { number, title: `Chapter ${number} — Novel`, scenes: [`msch-${pad2(number)}`], ending: null };
  }),
  { number: 'Epilogue', title: 'Epilogue: The Hum Returns', scenes: ['msepilogue'], ending: null }
];

const fullEndings = {
  '4': { entry: 'ch-04-ledger', scene: 'ch-04-ledger', title: 'Ending 4 — Centralization', graphEnding: 4, terminal: true, scope: 'full' },
  '5': { entry: 'ch-05-ledger', scene: 'ch-05-ledger', title: 'Ending 5 — Resilience', graphEnding: 5, terminal: true, scope: 'full' },
  '14': { entry: 'ch-14', scene: 'ch-14', title: 'Ending 14 — The Consensus Reborn', graphEnding: 14, terminal: true, scope: 'full' },
  '20': { entry: 'ch-20', scene: 'ch-20', title: 'Ending 20 — The Ledger of Gaps', graphEnding: 20, terminal: true, scope: 'full' },
  '21': { entry: 'ch-21', scene: 'ch-21', title: 'Ending 21 — The Fission Point', graphEnding: 21, terminal: true, scope: 'full' }
};

const fullVotes = [
  {
    proposalId: 'G-2029-047',
    chapter: 2,
    scene: 'ch-02-quorum',
    description: 'Adjust the BFT Threshold for the Aegis Core Consensus Layer.',
    scope: 'full',
    prototypeOnly: false,
    options: [
      { voteOption: 1, text: 'Lower to 40% for speed', impact: 'Vulnerability opens; centralization increases.', choiceIds: ['lower-threshold'] },
      { voteOption: 2, text: 'Maintain the 55.5% threshold', impact: 'OmniCorp attack increases tension; resilience holds.', choiceIds: ['maintain-threshold'] }
    ]
  },
  {
    proposalId: 'G-2029-051',
    chapter: 10,
    scene: 'ch-10',
    description: "Adopt the first run's test vector as the FramePool acceptance criterion.",
    scope: 'full',
    prototypeOnly: false,
    options: [
      { voteOption: 1, text: 'Adopt the test vector as acceptance', impact: "The living pool inherits the first run's blind spots as a standard.", choiceIds: ['ch-10-c0'] },
      { voteOption: 2, text: 'Reject the test vector and seal the mirror', impact: 'The living Echo stays clean, but the reproducible account of the blackout is sealed.', choiceIds: ['ch-10-c1'] }
    ]
  }
];

const fullCodeBeats = [
  ...prototypeCodeBeats,
  ...graphIds.filter((id) => id !== 1).flatMap((id) => {
    const element = graphChapters.get(id).interactiveElement;
    if (!element || element.type !== 'code_snippet') return [];
    return [{
      id: element.id || element.lessonId,
      lessonId: element.lessonId || element.id,
      chapter: id,
      language: element.language || null,
      type: element.type,
      title: element.title || element.lessonId || `Chapter ${id} code`,
      description: element.description || null,
      scope: 'full-only',
      prototypeOnly: false,
      scene: null,
      challengeScene: null
    }];
  })
];

const fullCounts = {
  entries: fullEntries.length,
  scenes: vnScenes.length,
  choices: fullEntries.reduce((sum, entry) => sum + entry.choices.length, 0),
  prototypeChoices: 27,
  canonicalHandoffChoices: 1,
  canonicalEntries: 6,
  endings: 5,
  votes: 2,
  codeBeats: 15,
  characters: characters.length,
  prototypeOnlyScenes: 0,
  prototypeOnlyChoices: 0,
  manuscriptEntries: 34,
  graphEntries: expansionChapters.size,
  chapters: fullChapters.length
};

const fullManifest = {
  schemaVersion: 1,
  novelId: 'the-brass-protocol',
  title: 'The Brass Protocol',
  perspective: 'third-person',
  startEntry: 'prologue',
  startScene: 'prologue',
  entries: fullEntries,
  chapters: fullChapters,
  canonicalEntries,
  prototype: {
    ...manifest.prototype,
    scope: 'prologue + chapters 1-5 (subset of the full manifest)',
    markers: {
      prototypeOnly: false,
      fullScopeExcluded: [],
      linkPolicy: 'The full manifest replaces client-side links with scene targets to ch-06/ch-07.',
      handoff: 'The canonical prologue entry hands off to ch-01-open; the bridge hands off to msch-06 and ch-07.'
    }
  },
  endings: fullEndings,
  votes: fullVotes,
  codeBeats: fullCodeBeats,
  characters,
  artKeys: BACKGROUNDS,
  portraitKeys: PORTRAITS,
  moods: MOODS,
  audioKeys: AUDIO,
  assets: {
    root: 'frontend/novel/assets',
    manifest: 'frontend/novel/assets/manifest.json',
    fallbacks: 'frontend/novel/assets/fallbacks',
    note: 'Art keys resolve under frontend/novel/assets; missing files use the deterministic procedural fallback.'
  },
  counts: fullCounts,
  hashes: {
    bodies: Object.fromEntries(fullEntries.map((entry) => [entry.id, entry.body.sha256])),
    prose: proseHashes,
    sceneBodies: sceneBodyHashes,
    sources: {
      walkthroughManifest: sha256(readText(path.join(WALK, 'manifest.json'))),
      manuscript: walkManifest.source.sha256,
      vnManifest: sha256(readText(path.join(VN, 'manifest.json'))),
      narrativeData: sha256(readText(GRAPH_BASE)),
      expansionsPackage: sha256(readText(path.join(EXPANSIONS, 'package.json'))),
      artManifest: sha256(readText(ART_MANIFEST)),
      expansionsChapters: Object.fromEntries([...expansionChapters.entries()].map(([id]) => [id, sha256(readText(path.join(EXPANSIONS, expansionsPkg.chapters.find((entry) => entry.id === id).file)))]))
    }
  },
  canonMap: { ref: 'canon-map.json', note: 'Complete 40-entry / 21-chapter / 14-scene canon map; fullScope records the full manifest.' },
  fullScope: {
    entries: fullEntries.length,
    chapters: fullChapters.length,
    manuscriptEntries: 34,
    graphEntries: expansionChapters.size,
    endings: 5,
    votes: 2,
    codeBeats: 15,
    choices: fullCounts.choices,
    fullOnlyMarkers: 0
  }
};

const fullManifestPath = path.join(UNIFIED, 'manifest.full.json');
fs.writeFileSync(fullManifestPath, `${JSON.stringify(fullManifest, null, 2)}\n`);
const fullManifestSha256 = sha256(readText(fullManifestPath));
const fullUnifiedDigest = sha256Text(stableStringify({ entries: fullManifest.entries, canonicalEntries: fullManifest.canonicalEntries, chapters: fullManifest.chapters, prototype: fullManifest.prototype }));

// --------------------------------------------------------------- bodies
fs.mkdirSync(path.join(UNIFIED, 'bodies', 'scenes'), { recursive: true });
for (const [unifiedId, sourceId] of Object.entries(prototypeSourceIds)) {
  const source = entryById.get(sourceId);
  const body = readJson(path.join(ROOT, 'backend/src/content/manuscript', source.body));
  if (body.sha256 !== source.sha256) throw new Error(`body hash mismatch for ${sourceId}`);
  fs.writeFileSync(
    path.join(UNIFIED, 'bodies', `${unifiedId}.json`),
    `${JSON.stringify({ id: `manuscript-${sourceId}`, sha256: body.sha256, text: body.text }, null, 2)}\n`
  );
}
for (const scene of vnScenes) {
  const prose = proseById.get(scene.id);
  fs.writeFileSync(
    path.join(UNIFIED, 'bodies', 'scenes', `${scene.id}.json`),
    `${JSON.stringify({ id: scene.id, sha256: sha256Text(prose.prose), text: prose.prose, sourceTextSha256: sha256Text(scene.text) }, null, 2)}\n`
  );
}
fs.mkdirSync(path.join(UNIFIED, 'bodies', 'manuscript'), { recursive: true });
fs.mkdirSync(path.join(UNIFIED, 'bodies', 'graph'), { recursive: true });
for (const entry of fullEntries) {
  if (entry.layer === 'full-manuscript') {
    const source = walkManifest.entries.find((row) => manuscriptEntryId(row) === entry.id);
    if (!source) throw new Error(`missing manuscript source for ${entry.id}`);
    const body = readJson(path.join(ROOT, 'backend/src/content/manuscript', source.body));
    fs.writeFileSync(
      path.join(UNIFIED, 'bodies', `${entry.id}.json`),
      `${JSON.stringify({ id: `manuscript-${source.id}`, sha256: body.sha256, text: body.text }, null, 2)}\n`
    );
  } else if (entry.layer === 'full-graph') {
    const id = Number(entry.id.slice(3));
    const data = expansionChapters.get(id);
    fs.writeFileSync(
      path.join(UNIFIED, 'bodies', `${entry.id}.json`),
      `${JSON.stringify({ id: entry.id, sha256: sha256Text(data.text), text: data.text }, null, 2)}\n`
    );
  }
}

// --------------------------------------------------------------- canon map
const manuscriptEntries = walkManifest.entries.map((source) => {
  const unifiedId = unifiedForSource[source.id] || null;
  const mappedScenes = unifiedId
    ? Object.entries(SCENE_MAP).filter(([, map]) => map.entry === unifiedId || map.anchorEntry === unifiedId).map(([id]) => id)
    : [];
  const family = source.scene;
  return {
    id: `manuscript-${source.id === 'prologue' ? 'prologue' : `ch-${String(source.id).padStart(2, '0')}`}`,
    sourceId: source.id,
    kind: source.kind,
    number: source.number,
    title: source.title,
    sceneFamily: family,
    words: source.words,
    body: { ref: `backend/src/content/manuscript/${source.body}`, sha256: source.sha256 },
    sourceSha256: source.sourceSha256,
    codeBeatId: source.codeBeatId || null,
    art: artForFamily(family, unifiedId === 'ch-01' ? 'elias-focused' : 'elias-neutral'),
    audio: audioFor(family, null),
    prototypeStatus: unifiedId ? 'in-prototype' : 'full-only',
    unifiedEntry: unifiedId,
    prototypeScenes: mappedScenes,
    note: unifiedId ? 'Mapped into the prologue/ch1-5 prototype.' : 'Full scope only; not part of the ch1-5 prototype.'
  };
});

const graphChoiceRecords = [];
const graphChoiceMap = new Map();
for (const id of graphIds) {
  const chapter = graphChapters.get(id);
  chapter.choices.forEach((choice, index) => {
    const graphId = `g-ch-${String(id).padStart(2, '0')}-c${index}`;
    const record = { id: graphId, chapter: id, index, text: choice.text, nextChapter: choice.nextChapter };
    graphChoiceMap.set(graphId, record);
    const unifiedId = Object.entries(CHOICE_GRAPH).find(([, value]) => value === graphId)?.[0] || null;
    record.unifiedChoice = unifiedId;
    record.scope = unifiedId ? 'prototype' : 'full-only';
    record.prototypeOnly = !unifiedId;
    record.note = unifiedId ? 'Mapped to prototype choice.' : 'Outside the ch1-5 prototype; full scope only.';
    graphChoiceRecords.push(record);
  });
}

const graphEndingRecords = [4, 5, 14, 20, 21].map((number) => {
  const chapter = graphChapters.get(number);
  const vnScene = number === 4 ? 'ch-04-ledger' : number === 5 ? 'ch-05-ledger' : null;
  const manuscriptId = number <= 38 ? `manuscript-ch-${String(number).padStart(2, '0')}` : null;
  return {
    number,
    chapter: number,
    title: number === 4 ? 'Ending 4 — Centralization' : number === 5 ? 'Ending 5 — Resilience' : chapter.title,
    titleSource: number <= 5 ? 'VN pilot ending' : 'expansion chapter',
    terminal: chapter.choices.length === 0,
    codeBeat: chapter.interactiveElement?.id || null,
    vote: chapter.interactiveElement?.type === 'governance_vote' ? chapter.interactiveElement.proposalId : null,
    scope: number <= 5 ? 'prototype' : 'full-only',
    prototypeOnly: number > 5,
    prototypeScene: vnScene,
    manuscriptEntry: manuscriptId,
    note: number <= 5 ? 'Prototype ending 4/5.' : 'Full-scope terminal; not reachable in the ch1-5 prototype.'
  };
});

const graphChapterRecords = graphIds.map((id) => {
  const chapter = graphChapters.get(id);
  const title = chapter.title || (id <= 5 ? (vnManifest.chapters.find((item) => item.number === id)?.title || `Chapter ${id}`) : id === 6 ? 'The Simulation Bridge' : null);
  const titleSource = chapter.title ? 'expansion' : id <= 5 ? 'VN pilot' : id === 6 ? 'VN bridge' : 'baseline (untitled)';
  return {
    number: id,
    title,
    titleSource,
    source: id <= 6 ? 'backend/src/narrativeData.js' : `backend/src/content/expansions/${expansionsPkg.chapters.find((entry) => entry.id === id).file}`,
    choiceCount: chapter.choices.length,
    terminal: chapter.choices.length === 0,
    codeBeat: chapter.interactiveElement?.id || null,
    vote: chapter.interactiveElement?.type === 'governance_vote' ? chapter.interactiveElement.proposalId : null,
    scope: id <= 5 || id === 7 ? 'prototype' : 'full-only',
    prototypeOnly: !(id <= 5 || id === 7),
    choices: chapter.choices.map((choice, index) => {
      const record = graphChoiceMap.get(`g-ch-${String(id).padStart(2, '0')}-c${index}`) || {};
      return {
        id: `g-ch-${String(id).padStart(2, '0')}-c${index}`,
        index,
        text: choice.text,
        nextChapter: choice.nextChapter,
        unifiedChoice: record.unifiedChoice || null,
        scope: record.scope || 'full-only',
        prototypeOnly: record.prototypeOnly ?? false
      };
    })
  };
});

const voteRecords = [
  {
    proposalId: 'G-2029-047',
    chapter: 2,
    scene: 'ch-02-quorum',
    description: 'Adjust the BFT Threshold for the Aegis Core Consensus Layer.',
    scope: 'prototype',
    prototypeOnly: false,
    options: [
      { voteOption: 1, text: 'Lower to 40% for speed', impact: 'Vulnerability opens; centralization increases.', choiceIds: ['lower-threshold'] },
      { voteOption: 2, text: 'Maintain the 55.5% threshold', impact: 'OmniCorp attack increases tension; resilience holds.', choiceIds: ['maintain-threshold'] }
    ]
  },
  {
    proposalId: 'G-2029-051',
    chapter: 10,
    scene: null,
    description: "Adopt the first run's test vector as the FramePool acceptance criterion.",
    scope: 'full-only',
    prototypeOnly: true,
    options: [
      { voteOption: 1, text: 'Adopt the test vector as acceptance', impact: 'The living pool inherits the first run\'s blind spots as a standard.' },
      { voteOption: 2, text: 'Reject the test vector and seal the mirror', impact: 'The living Echo stays clean, but the reproducible account of the blackout is sealed.' }
    ]
  }
];

const graphCodeBeats = graphIds.flatMap((id) => {
  const element = graphChapters.get(id).interactiveElement;
  if (!element || element.type !== 'code_snippet') return [];
  return [{
    id: element.id || element.lessonId,
    lessonId: element.lessonId || element.id,
    chapter: id,
    language: element.language || null,
    type: element.type,
    title: element.title || null,
    description: element.description || null,
    scope: id === 1 ? 'prototype' : 'full-only',
    prototypeOnly: id !== 1,
    scene: id === 1 ? 'ch-01-open' : null,
    challengeScene: id === 1 ? 'ch-01-console' : null
  }];
});

const prototypeChoiceRecords = [...choiceRecords.values()].map((choice) => ({
  id: choice.id,
  scene: choice.scene,
  sceneChapter: choice.sceneChapter,
  text: choice.text,
  next: choice.next,
  targetKind: choice.targetKind,
  targetId: choice.targetId,
  flags: choice.flags,
  voteOption: choice.voteOption,
  graphChoice: choice.graphChoice,
  graphChapter: choice.graphChapter,
  prototypeOnly: choice.prototypeOnly,
  mappingNote: choice.mappingNote
}));

const handoffRecords = [{
  id: 'enter-core',
  from: 'prologue',
  to: 'ch-01-open',
  targetKind: 'scene',
  text: handoffChoice.text,
  layer: 'canonical-prologue',
  note: handoffChoice.mappingNote
}];

const vnSceneRecords = playableEntries.filter((entry) => entry.layer === 'vn-prototype').map((entry) => ({
  id: entry.id,
  chapter: entry.number,
  entry: entry.anchorEntry || null,
  anchorEntry: entry.anchorEntry,
  prototypeOnly: entry.prototypeOnly,
  prototypeOnlyReason: entry.prototypeOnlyReason,
  relation: entry.relation,
  sceneFamily: entry.sceneFamily,
  prototypeSceneFamily: entry.prototypeSceneFamily,
  background: entry.art.background,
  portrait: entry.art.portrait,
  sourcePortrait: entry.sourcePortrait,
  mood: entry.art.mood,
  ambient: entry.art.ambient,
  proseSha256: entry.body.sha256,
  sourceTextSha256: sha256Text(vnScenes.find((scene) => scene.id === entry.id).text),
  choiceIds: entry.choiceIds,
  vote: entry.vote?.proposalId || null,
  codeBeat: entry.codeBeat,
  ending: entry.ending,
  alt: entry.alt
}));

const edges = [
  ...playableEntries.flatMap((entry) => entry.choices.map((choice) => ({
    from: entry.id,
    to: choice.targetId,
    kind: choice.targetKind,
    choiceId: choice.id,
    scope: choice.prototypeOnly ? 'prototype-only' : 'prototype'
  }))),
  ...graphChoiceRecords.map((choice) => ({ from: `graph-ch-${choice.chapter}`, to: `graph-ch-${choice.nextChapter}`, kind: 'graph-choice', choiceId: choice.id, scope: choice.scope }))
];

const orphanSceneChoices = playableEntries.flatMap((entry) => entry.choices.filter((choice) => choice.targetKind === 'scene' && !playableEntries.some((item) => item.id === choice.targetId)).map((choice) => ({ scene: entry.id, choiceId: choice.id })));
const orphanChoiceTargets = [...choiceRecords.values()].filter((choice) => choice.targetKind === 'scene' && !vnScenes.some((scene) => scene.id === choice.targetId)).map((choice) => ({ choiceId: choice.id, targetId: choice.targetId }));
const orphanGraphChoices = graphChoiceRecords.filter((choice) => !graphIds.includes(choice.nextChapter)).map((choice) => ({ choiceId: choice.id, nextChapter: choice.nextChapter }));
const duplicateEntryIds = playableEntries.length !== new Set(playableEntries.map((entry) => entry.id)).size;
const duplicateSceneIds = vnScenes.length !== new Set(vnScenes.map((scene) => scene.id)).size;
const duplicateChoiceIds = choiceRecords.size !== new Set([...choiceRecords.keys()]).size;

const prototypeOnlyItems = [
  ...vnSceneRecords.filter((scene) => scene.prototypeOnly).map((scene) => ({ kind: 'scene', id: scene.id, reason: scene.prototypeOnlyReason })),
  ...prototypeChoiceRecords.filter((choice) => choice.prototypeOnly).map((choice) => ({ kind: 'choice', id: choice.id, reason: 'Client-side link to the Simulation; not a unified entry.' })),
  ...graphChoiceRecords.filter((choice) => choice.prototypeOnly).map((choice) => ({ kind: 'graph-choice', id: choice.id, reason: 'Outside the ch1-5 prototype; full scope only.' })),
  ...graphEndingRecords.filter((ending) => ending.prototypeOnly).map((ending) => ({ kind: 'graph-ending', id: `ending-${ending.number}`, reason: 'Full-scope terminal; not reachable in the ch1-5 prototype.' })),
  ...voteRecords.filter((vote) => vote.prototypeOnly).map((vote) => ({ kind: 'vote', id: `vote-${vote.proposalId}`, reason: 'Full-scope governance vote; not in the prototype.' })),
  ...graphCodeBeats.filter((beat) => beat.prototypeOnly).map((beat) => ({ kind: 'code-beat', id: `beat-${beat.id}`, reason: 'Full-scope code beat; not in the prototype.' })),
  ...manuscriptEntries.filter((entry) => entry.prototypeStatus === 'full-only').map((entry) => ({ kind: 'manuscript-entry', id: entry.id, reason: 'Full-scope manuscript chapter; not in the ch1-5 prototype.' }))
];

const canonMap = {
  schemaVersion: 1,
  novelId: 'the-brass-protocol',
  generatedBy: 'content/unified/tools/build.mjs',
  unifiedDigest,
  manifestSha256: null,
  sources: {
    walkthroughManifest: { path: 'content/walkthrough/manifest.json', sha256: sha256(readText(path.join(WALK, 'manifest.json'))), entryCount: walkManifest.entryCount, wordCount: walkManifest.wordCount },
    manuscript: { path: 'backend/src/content/manuscript.json', sha256: walkManifest.source.sha256 },
    vnPilot: { path: 'content/visual-novel/manifest.json', sha256: sha256(readText(path.join(VN, 'manifest.json'))), sceneCount: vnScenes.length, choiceCount: vnScenes.reduce((sum, scene) => sum + scene.choices.length, 0), endings: [4, 5] },
    artManifest: { path: 'frontend/novel/assets/manifest.json', sha256: sha256(readText(ART_MANIFEST)) },
    graph: {
      baseline: { path: 'backend/src/narrativeData.js', sha256: sha256(readText(GRAPH_BASE)) },
      expansionsPackage: { path: 'backend/src/content/expansions/package.json', sha256: sha256(readText(path.join(EXPANSIONS, 'package.json'))) },
      expansionsChapters: Object.fromEntries([...expansionChapters.entries()].map(([id]) => [id, sha256(readText(path.join(EXPANSIONS, expansionsPkg.chapters.find((entry) => entry.id === id).file)))])),
      chapterCount: graphIds.length,
      choiceCount: graphChoiceRecords.length,
      terminals: [4, 5, 14, 20, 21],
      longestPathEdges: 15,
      simplePaths: 305
    }
  },
  manuscriptEntries,
  graphChapters: graphChapterRecords,
  graphChoices: graphChoiceRecords,
  graphEndings: graphEndingRecords,
  votes: voteRecords,
  codeBeats: graphCodeBeats,
  characters,
  vnScenes: vnSceneRecords,
  prototypeChoices: prototypeChoiceRecords,
  handoffChoices: handoffRecords,
  edges,
  orphans: {
    sceneChoices: orphanSceneChoices,
    choiceTargets: orphanChoiceTargets,
    graphChoices: orphanGraphChoices,
    duplicateEntryIds,
    duplicateSceneIds,
    duplicateChoiceIds
  },
  prototypeOnly: prototypeOnlyItems,
  hashChecks: {
    bodies: Object.fromEntries(canonicalEntries.map((entry) => {
      const body = readJson(path.join(UNIFIED, entry.body.ref.replace(/^content\/unified\//, '')));
      return [entry.id, { source: entry.body.sha256, unified: sha256Text(body.text), bodyDeclared: body.sha256, ok: body.sha256 === entry.body.sha256 && sha256Text(body.text) === entry.body.sha256 }];
    })),
    prose: Object.fromEntries(vnScenes.map((scene) => {
      const row = proseById.get(scene.id);
      const sourceText = sha256Text(scene.text);
      const normalized = sha256Text(row.prose);
      return [scene.id, {
        sourceText,
        normalized,
        declaredSource: row.sourceTextSha256,
        declaredProse: row.proseSha256,
        ok: sourceText === row.sourceTextSha256 && normalized === row.proseSha256
      }];
    })),
    sources: {
      walkthroughManifest: sha256(readText(path.join(WALK, 'manifest.json'))),
      manuscript: walkManifest.source.sha256,
      vnManifest: sha256(readText(path.join(VN, 'manifest.json'))),
      narrativeData: sha256(readText(GRAPH_BASE)),
      expansionsPackage: sha256(readText(path.join(EXPANSIONS, 'package.json'))),
      artManifest: sha256(readText(ART_MANIFEST))
    }
  },
  counts: {
    manuscriptEntries: manuscriptEntries.length,
    manuscriptInPrototype: manuscriptEntries.filter((entry) => entry.prototypeStatus === 'in-prototype').length,
    manuscriptFullOnly: manuscriptEntries.filter((entry) => entry.prototypeStatus === 'full-only').length,
    graphChapters: graphChapterRecords.length,
    graphChoices: graphChoiceRecords.length,
    graphChoicesPrototype: graphChoiceRecords.filter((choice) => choice.scope === 'prototype').length,
    graphChoicesFullOnly: graphChoiceRecords.filter((choice) => choice.scope === 'full-only').length,
    graphEndings: graphEndingRecords.length,
    graphEndingsPrototype: graphEndingRecords.filter((ending) => ending.scope === 'prototype').length,
    graphCodeBeats: graphCodeBeats.length,
    graphCodeBeatsPrototype: graphCodeBeats.filter((beat) => beat.scope === 'prototype').length,
    graphCodeBeatsFullOnly: graphCodeBeats.filter((beat) => beat.scope === 'full-only').length,
    votes: voteRecords.length,
    votesPrototype: voteRecords.filter((vote) => vote.scope === 'prototype').length,
    vnScenes: vnSceneRecords.length,
    vnChoices: prototypeChoiceRecords.length,
    vnChoicesMappedToGraph: prototypeChoiceRecords.filter((choice) => choice.graphChoice).length,
    vnChoicesWithoutGraph: prototypeChoiceRecords.filter((choice) => !choice.graphChoice).length,
    handoffChoices: handoffRecords.length,
    prototypeOnlyScenes: vnSceneRecords.filter((scene) => scene.prototypeOnly).length,
    prototypeOnlyChoices: prototypeChoiceRecords.filter((choice) => choice.prototypeOnly).length,
    edges: edges.length,
    prototypeOnlyMarkers: prototypeOnlyItems.length
  },
  fullScope: {
    manifest: 'manifest.full.json',
    manifestSha256: fullManifestSha256,
    unifiedDigest: fullUnifiedDigest,
    entries: fullManifest.fullScope.entries,
    chapters: fullManifest.fullScope.chapters,
    manuscriptEntries: 34,
    graphEntries: expansionChapters.size,
    endings: 5,
    votes: 2,
    codeBeats: 15,
    choices: fullManifest.fullScope.choices,
    fullOnlyMarkers: 0,
    note: 'The full manifest includes all 40 manuscript entries and all 21 graph chapters; manifest.json remains the ch1-5 prototype slice.'
  }
};

fs.writeFileSync(path.join(UNIFIED, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
canonMap.manifestSha256 = sha256(readText(path.join(UNIFIED, 'manifest.json')));
fs.writeFileSync(path.join(UNIFIED, 'canon-map.json'), `${JSON.stringify(canonMap, null, 2)}\n`);

console.log(`wrote manifest.json (${playableEntries.length} playable entries, ${canonicalEntries.length} canonical entries, ${vnScenes.length} scenes, ${[...choiceRecords.values()].length} VN choices + 1 handoff)`);
console.log(`wrote manifest.full.json (${fullEntries.length} entries, ${fullChapters.length} chapters, ${fullCounts.choices} choices, endings ${Object.keys(fullEndings).map(Number).sort((a, b) => a - b).join('/')})`);
console.log(`wrote canon-map.json (${manuscriptEntries.length} manuscript entries, ${graphChoiceRecords.length} graph choices, ${vnSceneRecords.length} VN scenes)`);
console.log(`unifiedDigest ${unifiedDigest}`);
console.log(`manifestSha256 ${canonMap.manifestSha256}`);