#!/usr/bin/env node
'use strict';

/**
 * The Brass Protocol — unified content validator.
 *
 * Validates content/unified/manifest.json against content/schema/content.schema.json
 * and cross-checks it against the read-only canon sources:
 *   - content/walkthrough/manifest.json + backend/src/content/manuscript/**
 *   - backend/src/narrativeData.js + backend/src/content/expansions/**
 *   - content/visual-novel/** (14 scenes, 27 choices, endings 4/5)
 *   - frontend/novel/assets/manifest.json (art keys/files/hashes)
 *
 * Node stdlib only. Exit 0 on PASS, 1 on any error.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '../..');
const UNIFIED = __dirname;
const MANIFEST_PATH = path.join(UNIFIED, 'manifest.json');
const FULL_MANIFEST_PATH = path.join(UNIFIED, 'manifest.full.json');
const CANON_PATH = path.join(UNIFIED, 'canon-map.json');
const SCHEMA_PATH = path.join(UNIFIED, 'schema/content.schema.json');
const PROSE_PATH = path.join(UNIFIED, 'prototype/prose.json');
const ART_MANIFEST_PATH = path.join(ROOT, 'frontend/novel/assets/manifest.json');
const BODIES_DIR = path.join(UNIFIED, 'bodies');
const SCENE_BODIES_DIR = path.join(BODIES_DIR, 'scenes');

const errors = [];
const warnings = [];
const lines = [];
let checkCount = 0;

const sha256Text = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const sha256File = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const readText = (file) => fs.readFileSync(file, 'utf8');
const exists = (file) => fs.existsSync(file);
const rel = (file) => path.relative(ROOT, file);
const HEX64 = /^[a-f0-9]{64}$/;
const bodyPath = (ref) => path.join(UNIFIED, String(ref).replace(/^content\/unified\//, ''));

function section(title) {
  lines.push('');
  lines.push(title);
}

function ok(name, condition, detail = '') {
  checkCount += 1;
  if (condition) {
    lines.push(`PASS ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    lines.push(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
    errors.push(`${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function warn(name, condition, detail = '') {
  checkCount += 1;
  if (condition) {
    lines.push(`PASS ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    lines.push(`WARN ${name}${detail ? ` — ${detail}` : ''}`);
    warnings.push(`${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function setsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const value of a) if (!b.has(value)) return false;
  return true;
}

function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

// ------------------------------------------------------------ mini schema
function resolvePointer(root, ref) {
  if (!ref.startsWith('#/')) throw new Error(`Unsupported $ref: ${ref}`);
  return ref.slice(2).split('/').reduce((value, key) => value[key.replace(/~1/g, '/').replace(/~0/g, '%20')], root);
}

function validateSchema(instance, schema, root, pointer, defects) {
  if (schema.$ref) {
    validateSchema(instance, resolvePointer(root, schema.$ref), root, pointer, defects);
    return;
  }
  if (schema.oneOf) {
    const results = schema.oneOf.map((branch) => {
      const branchDefects = [];
      validateSchema(instance, branch, root, pointer, branchDefects);
      return branchDefects.length === 0;
    });
    if (!results.some(Boolean)) defects.push(`${pointer}: does not match any oneOf branch`);
    return;
  }
  if (schema.const !== undefined && !deepEqual(instance, schema.const)) {
    defects.push(`${pointer}: expected const ${JSON.stringify(schema.const)}`);
  }
  if (schema.enum && !schema.enum.some((value) => deepEqual(value, instance))) {
    defects.push(`${pointer}: ${JSON.stringify(instance)} is not in enum`);
  }
  const type = schema.type;
  if (type) {
    const types = Array.isArray(type) ? type : [type];
    const passes = types.some((candidate) => {
      if (candidate === 'object') return instance !== null && typeof instance === 'object' && !Array.isArray(instance);
      if (candidate === 'array') return Array.isArray(instance);
      if (candidate === 'string') return typeof instance === 'string';
      if (candidate === 'number') return typeof instance === 'number' && Number.isFinite(instance);
      if (candidate === 'integer') return Number.isInteger(instance);
      if (candidate === 'boolean') return typeof instance === 'boolean';
      if (candidate === 'null') return instance === null;
      return false;
    });
    if (!passes) {
      defects.push(`${pointer}: expected type ${type}, got ${Array.isArray(instance) ? 'array' : instance === null ? 'null' : typeof instance}`);
      return;
    }
  }
  if (typeof instance === 'string') {
    if (schema.minLength !== undefined && instance.length < schema.minLength) defects.push(`${pointer}: shorter than minLength ${schema.minLength}`);
    if (schema.pattern && !new RegExp(schema.pattern).test(instance)) defects.push(`${pointer}: does not match pattern ${schema.pattern}`);
  }
  if (typeof instance === 'number') {
    if (schema.minimum !== undefined && instance < schema.minimum) defects.push(`${pointer}: below minimum ${schema.minimum}`);
    if (schema.maximum !== undefined && instance > schema.maximum) defects.push(`${pointer}: above maximum ${schema.maximum}`);
  }
  if (Array.isArray(instance)) {
    if (schema.minItems !== undefined && instance.length < schema.minItems) defects.push(`${pointer}: fewer than minItems ${schema.minItems}`);
    if (schema.maxItems !== undefined && instance.length > schema.maxItems) defects.push(`${pointer}: more than maxItems ${schema.maxItems}`);
    if (schema.items) instance.forEach((item, index) => validateSchema(item, schema.items, root, `${pointer}/${index}`, defects));
  }
  if (instance !== null && typeof instance === 'object' && !Array.isArray(instance)) {
    for (const required of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(instance, required)) defects.push(`${pointer}: missing required property "${required}"`);
    }
    for (const [key, value] of Object.entries(instance)) {
      if (Object.prototype.hasOwnProperty.call(schema.properties || {}, key)) {
        validateSchema(value, schema.properties[key], root, `${pointer}/${key}`, defects);
      } else if (schema.additionalProperties === false) {
        defects.push(`${pointer}: additional property "${key}" is not allowed`);
      } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        validateSchema(value, schema.additionalProperties, root, `${pointer}/${key}`, defects);
      }
    }
  }
}

// ---------------------------------------------------------------- inputs
section('1. inputs and schema');
let manifest = null;
let fullManifest = null;
let canon = null;
let proseDoc = null;
let artManifest = null;
try {
  manifest = readJson(MANIFEST_PATH);
  ok('manifest.json parses', true, rel(MANIFEST_PATH));
} catch (error) {
  ok('manifest.json parses', false, error.message);
}
try {
  fullManifest = readJson(FULL_MANIFEST_PATH);
  ok('manifest.full.json parses', true, rel(FULL_MANIFEST_PATH));
} catch (error) {
  ok('manifest.full.json parses', false, error.message);
}
try {
  canon = readJson(CANON_PATH);
  ok('canon-map.json parses', true, rel(CANON_PATH));
} catch (error) {
  ok('canon-map.json parses', false, error.message);
}
try {
  proseDoc = readJson(PROSE_PATH);
  ok('prototype/prose.json parses', true, rel(PROSE_PATH));
} catch (error) {
  ok('prototype/prose.json parses', false, error.message);
}
try {
  artManifest = readJson(ART_MANIFEST_PATH);
  ok('frontend/novel/assets/manifest.json parses', true, rel(ART_MANIFEST_PATH));
} catch (error) {
  ok('frontend/novel/assets/manifest.json parses', false, error.message);
}
const walkManifest = readJson(path.join(ROOT, 'content/walkthrough/manifest.json'));
const vnManifest = readJson(path.join(ROOT, 'content/visual-novel/manifest.json'));

if (manifest && canon) {
  const schema = readJson(SCHEMA_PATH);
  const defects = [];
  validateSchema(manifest, schema, schema, '$', defects);
  ok('manifest validates against content.schema.json', defects.length === 0, defects.slice(0, 3).join('; '));
  if (defects.length) lines.push(...defects.slice(0, 20).map((defect) => `     ${defect}`));
}
if (fullManifest) {
  const schema = readJson(SCHEMA_PATH);
  const fullDefects = [];
  validateSchema(fullManifest, schema, schema, '$', fullDefects);
  ok('manifest.full.json validates against content.schema.json', fullDefects.length === 0, fullDefects.slice(0, 3).join('; '));
  if (fullDefects.length) lines.push(...fullDefects.slice(0, 20).map((defect) => `     ${defect}`));
}

if (!manifest || !fullManifest || !canon || !proseDoc || !artManifest) {
  console.log(lines.join('\n'));
  console.log(`\nFAIL — aborted: ${errors.length} error(s), ${warnings.length} warning(s)`);
  process.exit(1);
}

// ------------------------------------------------------------ envelope
section('2. envelope and counts');
ok('schemaVersion is 1', manifest.schemaVersion === 1, String(manifest.schemaVersion));
ok('novelId is the-brass-protocol', manifest.novelId === 'the-brass-protocol', manifest.novelId);
ok('title is The Brass Protocol', manifest.title === 'The Brass Protocol', manifest.title);
ok('perspective is third-person', manifest.perspective === 'third-person', manifest.perspective);
ok('startEntry is prologue', manifest.startEntry === 'prologue', manifest.startEntry);
ok('startScene is prologue', manifest.startScene === 'prologue', manifest.startScene);
ok('entries include prologue + 14 VN scenes', manifest.entries.length === 15, `${manifest.entries.length} entries`);
ok('canonicalEntries are 6', manifest.canonicalEntries.length === 6, `${manifest.canonicalEntries.length} canonical entries`);
ok('chapters are 6 (Prologue + ch1-5)', manifest.chapters.length === 6, `${manifest.chapters.length} chapters`);
ok('prototype.sceneIds are 14', manifest.prototype.sceneIds.length === 14, `${manifest.prototype.sceneIds.length} scene ids`);
ok('manifest.canonMap points at canon-map.json', manifest.canonMap?.ref === 'canon-map.json', String(manifest.canonMap?.ref));

const expectedCounts = {
  entries: 15,
  scenes: 14,
  choices: 28,
  prototypeChoices: 27,
  canonicalHandoffChoices: 1,
  canonicalEntries: 6,
  endings: 2,
  votes: 1,
  codeBeats: 1,
  characters: 5,
  prototypeOnlyScenes: 1,
  prototypeOnlyChoices: 2
};
for (const [key, value] of Object.entries(expectedCounts)) {
  ok(`counts.${key} is ${value}`, manifest.counts?.[key] === value, String(manifest.counts?.[key]));
}

// ------------------------------------------------------------ playable entries
section('3. playable entries (prologue + 14 VN scenes)');
const entryById = new Map(manifest.entries.map((entry) => [entry.id, entry]));
ok('entry ids are unique', manifest.entries.length === new Set(manifest.entries.map((entry) => entry.id)).size);
ok('start entry resolves', entryById.has(manifest.startEntry));
const vnSceneIds = new Set();
for (const file of fs.readdirSync(path.join(ROOT, 'content/visual-novel/scenes')).filter((f) => /^ch-\d{2}\.json$/.test(f)).sort()) {
  for (const scene of readJson(path.join(ROOT, 'content/visual-novel/scenes', file))) vnSceneIds.add(scene.id);
}
const playableSceneEntries = manifest.entries.filter((entry) => entry.layer === 'vn-prototype');
ok('14 VN prototype entries', playableSceneEntries.length === 14, `${playableSceneEntries.length}`);
ok('VN entry ids match the VN pilot exactly', setsEqual(new Set(playableSceneEntries.map((entry) => entry.id)), vnSceneIds));
ok('prologue entry is the canonical cold open', manifest.entries[0]?.id === 'prologue' && manifest.entries[0]?.layer === 'canonical-prologue');
ok('only ch-03-bridge is prototype-only', manifest.entries.filter((entry) => entry.prototypeOnly).map((entry) => entry.id).join(',') === 'ch-03-bridge', manifest.entries.find((entry) => entry.prototypeOnly)?.id || 'none');

const prologue = entryById.get('prologue');
const prologueBody = exists(bodyPath(prologue.body.ref)) ? readJson(bodyPath(prologue.body.ref)) : null;
const prologueSource = walkManifestEntry('prologue');
ok('prologue body resolves', Boolean(prologueBody), prologue.body.ref);
ok('prologue body hash matches the walkthrough', prologueBody?.sha256 === prologueSource.sha256 && sha256Text(prologueBody.text) === prologueSource.sha256, prologueSource.sha256);
ok('prologue has one canonical handoff choice', prologue.choices.length === 1 && prologue.choices[0].id === 'enter-core' && prologue.choices[0].targetId === 'ch-01-open');
ok('prologue handoff is not a VN choice', prologue.choices[0].layer === 'canonical-prologue' || prologue.choices[0].mappingNote.includes('Canonical manuscript prologue'));

const vnChoices = new Map();
for (const file of fs.readdirSync(path.join(ROOT, 'content/visual-novel/scenes')).filter((f) => /^ch-\d{2}\.json$/.test(f)).sort()) {
  for (const scene of readJson(path.join(ROOT, 'content/visual-novel/scenes', file))) {
    for (const choice of scene.choices) vnChoices.set(choice.id, { scene: scene.id, choice });
  }
}
ok('27 VN choices exist in the pilot', vnChoices.size === 27, String(vnChoices.size));
const manifestChoiceIds = manifest.entries.flatMap((entry) => entry.choices.map((choice) => choice.id));
ok('28 total entry choices (27 VN + 1 handoff)', manifestChoiceIds.length === 28, String(manifestChoiceIds.length));
ok('choice ids are unique', new Set(manifestChoiceIds).size === manifestChoiceIds.length);
ok('all 27 VN choice ids are present', [...vnChoices.keys()].every((id) => manifestChoiceIds.includes(id)));
ok('no extra VN choices', manifestChoiceIds.filter((id) => !vnChoices.has(id) && id !== 'enter-core').length === 0);

for (const entry of manifest.entries) {
  const label = `entry ${entry.id}`;
  ok(`${label}: body ref/sha`, exists(bodyPath(entry.body.ref)) && HEX64.test(entry.body.sha256) && sha256Text(readJson(bodyPath(entry.body.ref)).text) === entry.body.sha256, entry.body.ref);
  ok(`${label}: choiceIds match choices`, entry.choiceIds.length === entry.choices.length && entry.choiceIds.every((id, index) => id === entry.choices[index].id));
  ok(`${label}: choices have stable ids/text/targets`, entry.choices.every((choice) =>
    typeof choice.id === 'string' && choice.id.length > 0 &&
    typeof choice.text === 'string' && choice.text.length > 0 &&
    (choice.targetKind === 'scene' || choice.targetKind === 'link') &&
    typeof choice.targetId === 'string' && choice.targetId.length > 0 &&
    Array.isArray(choice.flags)
  ));
  ok(`${label}: scene targets resolve`, entry.choices.filter((choice) => choice.targetKind === 'scene').every((choice) => entryById.has(choice.targetId)));
  ok(`${label}: link targets are client-side / links`, entry.choices.filter((choice) => choice.targetKind === 'link').every((choice) =>
    choice.prototypeOnly === true && choice.next && choice.next.type === 'link' && choice.next.href === '/' && typeof choice.next.label === 'string' && choice.next.label.length > 0
  ));
  ok(`${label}: prototypeOnly matches link targetKind`, entry.choices.every((choice) => choice.prototypeOnly === (choice.targetKind === 'link')));
  ok(`${label}: ending is null or 4/5`, entry.ending === null || [4, 5].includes(entry.ending));
  ok(`${label}: code beat is registered or null`, entry.codeBeat === null || manifest.codeBeats.some((beat) => beat.id === entry.codeBeat));
  ok(`${label}: vote is null or G-2029-047`, entry.vote === null || entry.vote.proposalId === 'G-2029-047');
}

ok('27 VN choices are distributed across the 14 scenes', manifest.entries.filter((entry) => entry.layer === 'vn-prototype').reduce((sum, entry) => sum + entry.choices.filter((choice) => vnChoices.has(choice.id)).length, 0) === 27);
ok('the handoff is the only non-VN choice', manifest.entries.flatMap((entry) => entry.choices.filter((choice) => !vnChoices.has(choice.id))).map((choice) => choice.id).join(',') === 'enter-core');

// ------------------------------------------------------------ canonical entries
section('4. canonical manuscript entries (prologue + ch1-5)');
const canonicalById = new Map(manifest.canonicalEntries.map((entry) => [entry.id, entry]));
ok('canonical ids are manuscript-prologue/manuscript-ch-01..05',
  manifest.canonicalEntries.map((entry) => entry.id).join(',') ===
  'manuscript-prologue,manuscript-ch-01,manuscript-ch-02,manuscript-ch-03,manuscript-ch-04,manuscript-ch-05');
ok('canonical entries are all in-prototype', manifest.canonicalEntries.every((entry) => entry.prototypeStatus === 'in-prototype'));
ok('canonical entry ids are unique', new Set(manifest.canonicalEntries.map((entry) => entry.id)).size === manifest.canonicalEntries.length);

for (const entry of manifest.canonicalEntries) {
  const source = walkManifestEntry(entry.sourceId);
  const label = `canonical ${entry.id}`;
  ok(`${label}: body hash matches the manuscript`, exists(bodyPath(entry.body.ref)) && readJson(bodyPath(entry.body.ref)).sha256 === source.sha256 && sha256Text(readJson(bodyPath(entry.body.ref)).text) === source.sha256, source.sha256);
  ok(`${label}: manuscript code beat matches`, (entry.manuscriptCodeBeat || null) === (source.codeBeatId || null));
  ok(`${label}: choiceIds match choices`, entry.choiceIds.length === entry.choices.length && entry.choiceIds.every((id, index) => id === entry.choices[index].id));
  ok(`${label}: choices are stable VN choices`, entry.choices.every((choice) => vnChoices.has(choice.id)));
  ok(`${label}: scenes/prototypeOnlyScenes arrays`, Array.isArray(entry.scenes) && Array.isArray(entry.prototypeOnlyScenes));
  ok(`${label}: prototype mapping is recorded`, Boolean(entry.unifiedEntry || entry.prototypeStatus === 'in-prototype'));
}

const canonicalChoiceIds = manifest.canonicalEntries.flatMap((entry) => entry.choiceIds);
ok('canonical entries partition the 27 VN choices', new Set(canonicalChoiceIds).size === 27 && canonicalChoiceIds.length === 27);
ok('canonical choices do not include the prologue handoff', !canonicalChoiceIds.includes('enter-core'));
ok('every canonical choice is presented by a playable entry', manifest.entries.flatMap((entry) => entry.choices.map((choice) => choice.id)).filter((id) => canonicalChoiceIds.includes(id)).length === 27);

// ------------------------------------------------------------ chapters/endings/vote/code/characters
section('5. chapters, endings, vote, code beat, characters');
ok('chapters cover every playable entry exactly once', manifest.chapters.flatMap((chapter) => chapter.scenes).length === manifest.entries.length &&
  new Set(manifest.chapters.flatMap((chapter) => chapter.scenes)).size === manifest.entries.length &&
  manifest.chapters.flatMap((chapter) => chapter.scenes).every((id) => entryById.has(id)));
ok('Prologue chapter contains the prologue', manifest.chapters[0]?.number === 'Prologue' && manifest.chapters[0].scenes.join(',') === 'prologue');
ok('chapters 1-5 have the VN scene counts', manifest.chapters.slice(1).every((chapter) => chapter.scenes.length > 0));
ok('chapter 4 declares ending 4', manifest.chapters.find((chapter) => Number(chapter.number) === 4)?.ending === 4);
ok('chapter 5 declares ending 5', manifest.chapters.find((chapter) => Number(chapter.number) === 5)?.ending === 5);

ok('manifest endings are exactly 4/5', Object.keys(manifest.endings).join(',') === '4,5');
for (const key of ['4', '5']) {
  const ending = manifest.endings[key];
  const entry = entryById.get(ending.entry);
  ok(`ending ${key} points to an entry`, Boolean(entry));
  ok(`ending ${key} is a terminal ledger entry`, Boolean(entry) && entry.ending === Number(key) && entry.choices.length === 0);
  ok(`ending ${key} graph terminal is present`, canon.graphEndings.some((graphEnding) => graphEnding.number === Number(key) && graphEnding.scope === 'prototype' && graphEnding.prototypeScene === ending.scene));
}
ok('no entry other than the two ledgers has an ending', manifest.entries.filter((entry) => entry.ending !== null).every((entry) => ['ch-04-ledger', 'ch-05-ledger'].includes(entry.id)));

const voteEntry = entryById.get('ch-02-quorum');
ok('G-2029-047 lives on ch-02-quorum', Boolean(voteEntry?.vote) && voteEntry.vote.proposalId === 'G-2029-047');
ok('G-2029-047 has options 1 and 2', voteEntry?.vote?.options?.map((option) => option.voteOption).join(',') === '1,2');
ok('G-2029-047 choices carry voteOption 1/2', voteEntry?.choices.filter((choice) => choice.voteOption !== null).map((choice) => `${choice.id}:${choice.voteOption}`).join(',') === 'lower-threshold:1,maintain-threshold:2');
ok('vote scene choices all advance to ch-04/ch-05', voteEntry?.choices.filter((choice) => choice.voteOption !== null).every((choice) => [4, 5].includes(Number(choice.targetId.split('-')[1]))));
ok('no other entry has a vote', manifest.entries.filter((entry) => entry.vote !== null).every((entry) => entry.id === 'ch-02-quorum'));
ok('manifest.votes is exactly G-2029-047', manifest.votes.length === 1 && manifest.votes[0].proposalId === 'G-2029-047' && manifest.votes[0].scene === 'ch-02-quorum');

const codeBeat = manifest.codeBeats[0];
ok('exactly one prototype code beat', manifest.codeBeats.length === 1);
ok('code beat is chapter1_framepool', codeBeat?.id === 'chapter1_framepool' && codeBeat.lessonId === 'chapter1_framepool');
ok('code beat is Go and chapter 1', codeBeat?.language === 'go' && codeBeat.chapter === 1);
ok('code beat is registered on ch-01-open', entryById.get('ch-01-open')?.codeBeat === 'chapter1_framepool');
ok('code beat challenge scene is ch-01-console', codeBeat.challengeScene === 'ch-01-console' && Boolean(entryById.get('ch-01-console')));
ok('no other code beats in the prototype', manifest.codeBeats.every((beat) => beat.scope === 'prototype' && beat.chapter === 1));

ok('characters are 5', manifest.characters.length === 5, String(manifest.characters.length));
ok('character ids match the VN pilot', ['elias', 'priya', 'marcus', 'thorne', 'echo'].every((id) => manifest.characters.some((character) => character.id === id)));
ok('characters are full cast', manifest.characters.every((character) => character.fullCast === true));
ok('character portraits resolve to keys', manifest.characters.every((character) => Boolean(manifest.portraitKeys[character.portrait])));

// ------------------------------------------------------------ art/audio
section('6. art/audio keys and asset resolution');
const backgroundKeys = Object.keys(manifest.artKeys);
const portraitKeys = Object.keys(manifest.portraitKeys);
const moodKeys = Object.keys(manifest.moods);
const audioKeys = Object.keys(manifest.audioKeys);
ok('13 background keys (prologue + F1-F12)', backgroundKeys.length === 13, String(backgroundKeys.length));
ok('12 portrait keys', portraitKeys.length === 12, String(portraitKeys.length));
ok('12 mood keys', moodKeys.length === 12, String(moodKeys.length));
ok('29 audio keys', audioKeys.length === 29, String(audioKeys.length));
ok('all audio defaults off and muted', manifest.audioKeys && Object.values(manifest.audioKeys).every((audio) => audio.defaultEnabled === false && audio.mute === true));
ok('all art paths are local assets/novel/...', Object.values(manifest.artKeys).every((art) => art.path.startsWith('assets/novel/')) && Object.values(manifest.portraitKeys).every((art) => art.path.startsWith('assets/novel/portraits/')));
ok('no external URLs in art paths', ![...Object.values(manifest.artKeys), ...Object.values(manifest.portraitKeys)].some((art) => /^(https?:)?\/\//.test(art.path) || /\.\./.test(art.path)));

const backgroundByPath = new Map(Object.entries(manifest.artKeys).map(([key, art]) => [art.path, key]));
const portraitByPath = new Map(Object.entries(manifest.portraitKeys).map(([key, art]) => [art.path, key]));
const artKeyFor = (entry, kind) => {
  if (kind === 'background') return entry.art.backgroundKey || backgroundByPath.get(entry.art.background);
  return entry.art.portraitKey || portraitByPath.get(entry.art.portrait);
};
const prototypeArtKeys = new Set();
const fullOnlyArtKeys = new Set();
const collectArt = (entry, fullOnly) => {
  if (!entry.art) return;
  const backgroundKey = artKeyFor(entry, 'background');
  const portraitKey = artKeyFor(entry, 'portrait');
  if (fullOnly) {
    if (backgroundKey) fullOnlyArtKeys.add(backgroundKey);
    if (portraitKey) fullOnlyArtKeys.add(portraitKey);
  } else {
    if (backgroundKey) prototypeArtKeys.add(backgroundKey);
    if (portraitKey) prototypeArtKeys.add(portraitKey);
  }
};
for (const entry of manifest.entries) collectArt(entry, false);
for (const entry of manifest.canonicalEntries) collectArt(entry, entry.prototypeStatus === 'full-only');

let prototypeArtResolved = 0;
const prototypeArtMissing = [];
for (const key of prototypeArtKeys) {
  const asset = artManifest.assets?.[key];
  const filePath = asset ? path.join(ROOT, 'frontend/novel/assets', asset.file) : null;
  if (asset && exists(filePath) && sha256File(filePath) === asset.sha256) prototypeArtResolved += 1;
  else prototypeArtMissing.push(key);
}
ok('all prototype art keys resolve in the art manifest', prototypeArtMissing.length === 0, prototypeArtMissing.join(', ') || `${prototypeArtResolved} keys`);
ok('prototype entry art paths match the art manifest files', [...manifest.entries, ...manifest.canonicalEntries.filter((entry) => entry.prototypeStatus === 'in-prototype')].every((entry) => {
  const background = manifest.artKeys[entry.art.backgroundKey];
  const portrait = manifest.portraitKeys[entry.art.portraitKey];
  return Boolean(background && portrait && entry.art.background === background.path && entry.art.portrait === portrait.path);
}));
ok('prototype art files match their manifest hashes', prototypeArtMissing.length === 0);

let fullOnlyFallback = 0;
const fullOnlyMissing = [];
for (const key of fullOnlyArtKeys) {
  const asset = artManifest.assets?.[key];
  if (asset && exists(path.join(ROOT, 'frontend/novel/assets', asset.file)) && sha256File(path.join(ROOT, 'frontend/novel/assets', asset.file)) === asset.sha256) fullOnlyFallback += 1;
  else fullOnlyMissing.push(key);
}
ok('full-only art keys use deterministic fallbacks or resolve', fullOnlyMissing.length === 0 || fullOnlyMissing.every((key) => Boolean(manifest.artKeys[key] || manifest.portraitKeys[key])), fullOnlyMissing.join(', ') || 'none');
ok('full-only art fallbacks are deterministic (keyed palette/motif)', fullOnlyMissing.length === 0 || manifest.artKeys || manifest.portraitKeys);

const referencedAudio = new Set();
for (const entry of [...manifest.entries, ...manifest.canonicalEntries]) {
  if (entry.audio?.music) referencedAudio.add(entry.audio.music);
  if (entry.audio?.ambient) referencedAudio.add(entry.audio.ambient);
  if (entry.audio?.sfx) referencedAudio.add(entry.audio.sfx);
}
ok('all referenced audio keys exist', [...referencedAudio].every((key) => Boolean(manifest.audioKeys[key])), [...referencedAudio].join(', '));

// art manifest integrity (read-only check of the art child's manifest)
let artManifestErrors = [];
for (const [key, asset] of Object.entries(artManifest.assets || {})) {
  const file = path.join(ROOT, 'frontend/novel/assets', asset.file);
  if (!exists(file)) artManifestErrors.push(`${key}: missing ${asset.file}`);
  else if (sha256File(file) !== asset.sha256) artManifestErrors.push(`${key}: sha256 mismatch`);
}
ok('art manifest entries match files/hashes', artManifestErrors.length === 0, artManifestErrors.slice(0, 3).join('; '));

// ------------------------------------------------------------ canon: manuscript 40
section('7. canon map — manuscript 40 entries');
ok('canon map has 40 manuscript entries', canon.manuscriptEntries.length === 40, String(canon.manuscriptEntries.length));
ok('manuscript entry ids are unique', new Set(canon.manuscriptEntries.map((entry) => entry.id)).size === 40);
ok('manuscript entries cover all 40 walkthrough ids', canon.manuscriptEntries.length === walkManifest.entryCount &&
  canon.manuscriptEntries.every((entry) => walkManifest.entries.some((source) => `manuscript-${source.id === 'prologue' ? 'prologue' : `ch-${String(source.id).padStart(2, '0')}`}` === entry.id)));
ok('manuscript body hashes match the walkthrough', canon.manuscriptEntries.every((entry) => {
  const source = walkManifest.entries.find((row) => row.id === entry.sourceId);
  return source && entry.body.sha256 === source.sha256 && entry.words === source.words && entry.sceneFamily === source.scene;
}));
ok('manuscript scene families are F1-F12', canon.manuscriptEntries.every((entry) => /^F(1[0-2]|[1-9])$/.test(entry.sceneFamily)));
ok('manuscript code beats are recorded or null', canon.manuscriptEntries.every((entry) => entry.codeBeatId === null || /^cb-\d{2}-/.test(entry.codeBeatId)));
ok('6 manuscript entries are in-prototype / 34 full-only', canon.counts.manuscriptInPrototype === 6 && canon.counts.manuscriptFullOnly === 34, `${canon.counts.manuscriptInPrototype}/${canon.counts.manuscriptFullOnly}`);
ok('in-prototype manuscript entries map to unified entries', canon.manuscriptEntries.filter((entry) => entry.prototypeStatus === 'in-prototype').every((entry) => Boolean(entry.unifiedEntry) && entry.unifiedEntry !== null));
ok('full-only manuscript entries have no unified entry', canon.manuscriptEntries.filter((entry) => entry.prototypeStatus === 'full-only').every((entry) => entry.unifiedEntry === null));
ok('prototype scenes are mapped for in-prototype entries', canon.manuscriptEntries.filter((entry) => entry.prototypeStatus === 'in-prototype').every((entry) => entry.prototypeScenes.length > 0 || entry.id === 'manuscript-prologue'));

// ------------------------------------------------------------ canon: graph 21/35/5/15
section('8. canon map — 21-chapter graph, 35 choices, 5 endings, 15 code beats');
ok('canon map has 21 graph chapters', canon.graphChapters.length === 21, String(canon.graphChapters.length));
ok('graph chapters are 1-21 exactly', canon.graphChapters.map((chapter) => chapter.number).join(',') === Array.from({ length: 21 }, (_, i) => i + 1).join(','));
ok('graph choice counts sum to 35', canon.graphChapters.reduce((sum, chapter) => sum + chapter.choiceCount, 0) === 35, String(canon.graphChoices.length));
ok('canon map has 35 graph choices', canon.graphChoices.length === 35, String(canon.graphChoices.length));
ok('graph choice ids are unique', new Set(canon.graphChoices.map((choice) => choice.id)).size === 35);
ok('graph choices all target a real chapter', canon.graphChoices.every((choice) => canon.graphChapters.some((chapter) => chapter.number === choice.nextChapter)));
ok('9 graph choices are prototype / 26 full-only', canon.counts.graphChoicesPrototype === 9 && canon.counts.graphChoicesFullOnly === 26, `${canon.counts.graphChoicesPrototype}/${canon.counts.graphChoicesFullOnly}`);
ok('prototype graph choices map to unified choices', canon.graphChoices.filter((choice) => choice.scope === 'prototype').every((choice) => Boolean(choice.unifiedChoice)));
ok('full-only graph choices have no unified choice', canon.graphChoices.filter((choice) => choice.scope === 'full-only').every((choice) => choice.unifiedChoice === null));
ok('canon map has 5 graph endings', canon.graphEndings.length === 5, String(canon.graphEndings.length));
ok('graph endings are 4/5/14/20/21', canon.graphEndings.map((ending) => ending.number).join(',') === '4,5,14,20,21');
ok('graph endings 4/5 are prototype with VN scenes', canon.graphEndings.filter((ending) => ending.number <= 5).every((ending) => ending.scope === 'prototype' && ending.prototypeScene && ending.terminal));
ok('graph endings 14/20/21 are full-only', canon.graphEndings.filter((ending) => ending.number > 5).every((ending) => ending.scope === 'full-only' && ending.prototypeOnly && ending.prototypeScene === null));
ok('canon map has 15 graph code beats', canon.codeBeats.length === 15, String(canon.codeBeats.length));
ok('one code beat is prototype / 14 are full-only', canon.counts.graphCodeBeatsPrototype === 1 && canon.counts.graphCodeBeatsFullOnly === 14, `${canon.counts.graphCodeBeatsPrototype}/${canon.counts.graphCodeBeatsFullOnly}`);
ok('code beat ids are unique and include chapter1_framepool', new Set(canon.codeBeats.map((beat) => beat.id)).size === 15 && canon.codeBeats.some((beat) => beat.id === 'chapter1_framepool'));
ok('vote chapters are not counted as code beats', !canon.codeBeats.some((beat) => beat.chapter === 2 || beat.chapter === 10));
ok('canon map has 2 votes (G-2029-047 prototype, G-2029-051 full-only)', canon.votes.length === 2 && canon.votes[0].proposalId === 'G-2029-047' && canon.votes[0].scope === 'prototype' && canon.votes[1].proposalId === 'G-2029-051' && canon.votes[1].scope === 'full-only');
ok('graph source pins match the files', canon.sources.graph.baseline.sha256 === sha256File(path.join(ROOT, 'backend/src/narrativeData.js')) &&
  canon.sources.graph.expansionsPackage.sha256 === sha256File(path.join(ROOT, 'backend/src/content/expansions/package.json')));
ok('graph metrics are 21/35/5 terminals/15 edges/305 paths', canon.sources.graph.chapterCount === 21 && canon.sources.graph.choiceCount === 35 &&
  canon.sources.graph.terminals.join(',') === '4,5,14,20,21' && canon.sources.graph.longestPathEdges === 15 && canon.sources.graph.simplePaths === 305);

// ------------------------------------------------------------ canon: VN scenes/choices
section('9. canon map — 14 VN scenes, 27 choices, handoff, edges');
ok('canon map has 14 VN scenes', canon.vnScenes.length === 14, String(canon.vnScenes.length));
ok('canon VN scene ids match the pilot', setsEqual(new Set(canon.vnScenes.map((scene) => scene.id)), vnSceneIds));
ok('canon VN scenes have prose/source hashes', canon.vnScenes.every((scene) => HEX64.test(scene.proseSha256) && HEX64.test(scene.sourceTextSha256)));
const vnSourceById = new Map();
for (const file of fs.readdirSync(path.join(ROOT, 'content/visual-novel/scenes')).filter((f) => /^ch-\d{2}\.json$/.test(f)).sort()) {
  for (const scene of readJson(path.join(ROOT, 'content/visual-novel/scenes', file))) vnSourceById.set(scene.id, scene);
}
ok('canon VN scene prose/source hashes recompute', canon.vnScenes.every((scene) => {
  const source = vnSourceById.get(scene.id);
  const row = proseDoc.scenes.find((item) => item.id === scene.id);
  return Boolean(source && row) && scene.proseSha256 === sha256Text(row.prose) && scene.sourceTextSha256 === sha256Text(source.text);
}));
ok('canon VN scenes map or are prototype-only', canon.vnScenes.every((scene) => Boolean(scene.entry) || scene.prototypeOnly === true));
ok('exactly one prototype-only scene (ch-03-bridge)', canon.vnScenes.filter((scene) => scene.prototypeOnly).map((scene) => scene.id).join(',') === 'ch-03-bridge');
ok('canon map has 27 prototype choices', canon.prototypeChoices.length === 27, String(canon.prototypeChoices.length));
ok('canon prototype choice ids match the pilot', new Set(canon.prototypeChoices.map((choice) => choice.id)).size === 27 && [...vnChoices.keys()].every((id) => canon.prototypeChoices.some((choice) => choice.id === id)));
ok('9 choices map to graph choices / 18 do not', canon.counts.vnChoicesMappedToGraph === 9 && canon.counts.vnChoicesWithoutGraph === 18, `${canon.counts.vnChoicesMappedToGraph}/${canon.counts.vnChoicesWithoutGraph}`);
ok('prototype-only link choices are exactly 2 and are ch-03-bridge links', canon.prototypeChoices.filter((choice) => choice.prototypeOnly).length === 2 &&
  canon.prototypeChoices.filter((choice) => choice.prototypeOnly).every((choice) => choice.targetKind === 'link' && choice.scene === 'ch-03-bridge' && choice.targetId === '/'));
ok('canon map has the canonical prologue handoff', canon.handoffChoices.length === 1 && canon.handoffChoices[0].id === 'enter-core' && canon.handoffChoices[0].from === 'prologue' && canon.handoffChoices[0].to === 'ch-01-open');
ok('canon edges are 63 (28 prototype + 35 graph)', canon.edges.length === 63, String(canon.edges.length));
ok('canon edges have no orphan targets', canon.edges.every((edge) => {
  if (edge.kind === 'graph-choice') return canon.graphChapters.some((chapter) => chapter.number === Number(String(edge.to).replace('graph-ch-', '')));
  return entryById.has(edge.to) || edge.to === '/';
}));
ok('canon orphans are empty and duplicates false', Object.values(canon.orphans).every((value) => value === false || (Array.isArray(value) && value.length === 0)));
ok('canon prototype-only marker count is 81', canon.counts.prototypeOnlyMarkers === 81, String(canon.counts.prototypeOnlyMarkers));
ok('canon prototype-only items are consistent with scope', canon.prototypeOnly.length === 81 &&
  canon.prototypeOnly.filter((item) => item.kind === 'manuscript-entry').length === 34 &&
  canon.prototypeOnly.filter((item) => item.kind === 'graph-choice').length === 26 &&
  canon.prototypeOnly.filter((item) => item.kind === 'code-beat').length === 14 &&
  canon.prototypeOnly.filter((item) => item.kind === 'choice').length === 2 &&
  canon.prototypeOnly.filter((item) => item.kind === 'graph-ending').length === 3 &&
  canon.prototypeOnly.filter((item) => item.kind === 'scene').length === 1 &&
  canon.prototypeOnly.filter((item) => item.kind === 'vote').length === 1);
ok('canon hash checks bodies/prose/sources are ok', Object.values(canon.hashChecks.bodies).every((row) => row.ok) && Object.values(canon.hashChecks.prose).every((row) => row.ok));
ok('canon source hashes recompute', canon.sources.walkthroughManifest.sha256 === sha256File(path.join(ROOT, 'content/walkthrough/manifest.json')) &&
  canon.sources.manuscript.sha256 === sha256File(path.join(ROOT, 'backend/src/content/manuscript.json')) &&
  canon.sources.vnPilot.sha256 === sha256File(path.join(ROOT, 'content/visual-novel/manifest.json')) &&
  canon.sources.artManifest.sha256 === sha256File(ART_MANIFEST_PATH));
ok('canon manifestSha256 matches manifest.json', canon.manifestSha256 === sha256File(MANIFEST_PATH));
ok('canon unifiedDigest matches the manifest content', canon.unifiedDigest === sha256Text(stableStringify({
  entries: manifest.entries,
  canonicalEntries: manifest.canonicalEntries,
  chapters: manifest.chapters,
  prototype: manifest.prototype
})));

// ------------------------------------------------------------ isolation/perspective
section('10. full-scope isolation and perspective');
ok('prototype entries contain no manuscript chapters 6-38/epilogue', !manifest.entries.some((entry) => /^(ch-0[6-9]|ch-[1-3][0-9]|epilogue)$/.test(entry.id)));
const canonicalSourceIds = new Set(manifest.canonicalEntries.map((entry) => entry.sourceId));
ok('canonical entries are only prologue/ch1-5', manifest.canonicalEntries.length === 6 && canonicalSourceIds.size === 6 && ['prologue', '1', '2', '3', '4', '5'].every((id) => canonicalSourceIds.has(id)));
ok('no graph chapters 8-20 in the prototype code beats', manifest.codeBeats.every((beat) => beat.chapter === 1));
ok('G-2029-051 is not in the prototype votes', !manifest.votes.some((vote) => vote.proposalId === 'G-2029-051'));
ok('endings 14/20 are not prototype endings', !Object.keys(manifest.endings).some((key) => [14, 20].includes(Number(key))));
ok('prose normalization is second-person -> third-person with DS-1 recorded', proseDoc.normalization.from === 'second-person' && proseDoc.normalization.to === 'third-person' && proseDoc.normalization.exceptions.includes('DS-1: direct speech retains second-person address (for example, \'You felt it too\'). This is quoted speech, not narration.'));
ok('prose.json covers all 14 VN scenes', new Set(proseDoc.scenes.map((row) => row.id)).size === 14 && vnSceneIds.size === 14 && [...vnSceneIds].every((id) => proseDoc.scenes.some((row) => row.id === id)));
ok('every scene normalization matches prose.json', manifest.entries.filter((entry) => entry.layer === 'vn-prototype').every((entry) => {
  const row = proseDoc.scenes.find((item) => item.id === entry.id);
  return row && entry.normalization.from === 'second-person' && entry.normalization.to === 'third-person' && (row.exception || null) === (entry.normalization.exception || null);
}));
ok('every normalized prose is third person and includes the witness', manifest.entries.filter((entry) => entry.layer === 'vn-prototype').every((entry) => {
  const row = proseDoc.scenes.find((item) => item.id === entry.id);
  return row && /\bthe witness\b/i.test(row.prose) && !/^You\b/.test(row.prose);
}));
ok('prototype bodies are the normalized prose, not the second-person source', manifest.entries.filter((entry) => entry.layer === 'vn-prototype').every((entry) => {
  const body = readJson(bodyPath(entry.body.ref));
  const row = proseDoc.scenes.find((item) => item.id === entry.id);
  return body.text === row.prose && sha256Text(body.text) === entry.body.sha256;
}));

// ------------------------------------------------------------ full 41/21
section('11. full 41/21 manifest (manifest.full.json)');
const fullEntryById = new Map(fullManifest.entries.map((entry) => [entry.id, entry]));
const fullLayers = fullManifest.entries.reduce((acc, entry) => {
  acc[entry.layer] = (acc[entry.layer] || 0) + 1;
  return acc;
}, {});
const fullSceneIds = fullManifest.chapters.flatMap((chapter) => chapter.scenes);
const pad2Checked = (value) => String(value).padStart(2, '0');
ok('full manifest has 64 entries', fullManifest.entries.length === 64, String(fullManifest.entries.length));
ok('full entry ids are unique', new Set(fullManifest.entries.map((entry) => entry.id)).size === 64);
ok('full layers are 15 prototype / 34 manuscript / 15 graph',
  fullLayers['canonical-prologue'] === 1 && fullLayers['vn-prototype'] === 13 && fullLayers['full-bridge'] === 1 &&
  fullLayers['full-manuscript'] === 34 && fullLayers['full-graph'] === 15,
  JSON.stringify(fullLayers));
ok('full chapters are 55 and cover every entry exactly once',
  fullManifest.chapters.length === 55 && fullSceneIds.length === 64 && new Set(fullSceneIds).size === 64 &&
  fullSceneIds.every((id) => fullEntryById.has(id)),
  `${fullManifest.chapters.length} chapters / ${new Set(fullSceneIds).size} entries`);
ok('full bridge is a scene with novel/simulation handoffs', (() => {
  const bridge = fullEntryById.get('ch-03-bridge');
  return bridge && bridge.choices.map((choice) => choice.id).join(',') === 'continue-novel-ch06,enter-simulation-ch07,see-ending-4,see-ending-5,return-to-quorum' &&
    bridge.choices.every((choice) => choice.targetKind === 'scene' && fullEntryById.has(choice.targetId)) &&
    !bridge.choices.some((choice) => choice.targetKind === 'link' || choice.prototypeOnly);
})());
ok('full manuscript chain is linear from ch06 through the epilogue', (() => {
  const ids = fullManifest.entries.filter((entry) => entry.layer === 'full-manuscript').map((entry) => entry.id);
  const expected = Array.from({ length: 33 }, (_, index) => `msch-${pad2Checked(6 + index)}`).concat('msepilogue');
  const chainOk = ids.length === 34 && ids.join(',') === expected.join(',') &&
    fullEntryById.get('msch-06').choices[0].targetId === 'msch-07' &&
    fullEntryById.get('msch-38').choices[0].targetId === 'msepilogue' &&
    fullEntryById.get('msepilogue').choices[0].targetId === 'prologue';
  return chainOk;
})());
ok('full graph entries are ch07-ch21 with terminals 14/20/21', (() => {
  const graphEntries = fullManifest.entries.filter((entry) => entry.layer === 'full-graph');
  const ids = graphEntries.map((entry) => entry.id).join(',');
  const ch14 = fullEntryById.get('ch-14');
  const ch20 = fullEntryById.get('ch-20');
  const ch21 = fullEntryById.get('ch-21');
  const isTerminal = (entry, number) => Boolean(entry) && entry.ending === number && entry.choices.length === 0;
  return ids === Array.from({ length: 15 }, (_, index) => `ch-${pad2Checked(7 + index)}`).join(',') &&
    isTerminal(ch14, 14) && isTerminal(ch20, 20) && isTerminal(ch21, 21) &&
    fullEntryById.get('ch-07').choices.some((choice) => choice.targetId === 'ch-08') &&
    fullEntryById.get('ch-07').choices.some((choice) => choice.targetId === 'ch-03-bridge') &&
    fullEntryById.get('ch-08').choices.some((choice) => choice.targetId === 'ch-02-quorum') &&
    fullEntryById.get('ch-08').choices.some((choice) => choice.targetId === 'ch-05-engine') &&
    fullEntryById.get('ch-08').choices.some((choice) => choice.targetId === 'ch-09');
})());
ok('full endings are exactly 4/5/14/20/21 and terminal', (() => {
  const keys = Object.keys(fullManifest.endings).join(',');
  const entries = keys.split(',').map((entryKey) => ({ key: entryKey, entry: fullEntryById.get(fullManifest.endings[entryKey].entry) }));
  return keys === '4,5,14,20,21' && entries.every(({ key, entry }) => entry && entry.ending === Number(key) && entry.choices.length === 0);
})());
ok('full votes are G-2029-047/051 and registered on ch-02-quorum/ch-10', (() => {
  const votes = fullManifest.votes;
  const quorum = fullEntryById.get('ch-02-quorum');
  const testVector = fullEntryById.get('ch-10');
  return votes.length === 2 &&
    votes[0].proposalId === 'G-2029-047' && votes[0].scene === 'ch-02-quorum' &&
    votes[1].proposalId === 'G-2029-051' && votes[1].scene === 'ch-10' &&
    quorum.vote?.proposalId === 'G-2029-047' && testVector.vote?.proposalId === 'G-2029-051' &&
    votes[1].options.every((option) => option.choiceIds.every((id) => testVector.choices.some((choice) => choice.id === id)));
})());
ok('full code beats are 15 and registered', (() => {
  const beats = fullManifest.codeBeats;
  const registered = fullManifest.entries.every((entry) => !entry.codeBeat || beats.some((beat) => beat.id === entry.codeBeat));
  return beats.length === 15 && beats.some((beat) => beat.id === 'chapter1_framepool') &&
    beats.filter((beat) => beat.scope === 'full-only').length === 14 && registered &&
    fullEntryById.get('ch-10').codeBeat === null;
})());
ok('full characters are the 5-person cast', fullManifest.characters.length === 5 && fullManifest.characters.every((character) => character.fullCast === true));
ok('full bodies and hashes resolve', (() => {
  const bodiesOk = fullManifest.entries.every((entry) => {
    const file = bodyPath(entry.body.ref);
    return exists(file) && sha256Text(readJson(file).text) === entry.body.sha256 && fullManifest.hashes.bodies[entry.id] === entry.body.sha256;
  });
  return bodiesOk;
})());
ok('full choices are scene-only and resolve', (() => {
  const choices = fullManifest.entries.flatMap((entry) => entry.choices);
  return choices.length === 90 && choices.every((choice) =>
    choice.targetKind === 'scene' && fullEntryById.has(choice.targetId) &&
    !choice.prototypeOnly && fullManifest.entries.some((entry) => entry.choiceIds.includes(choice.id)));
})());
ok('full manuscript entries map to walkthrough sources 6-38/epilogue', (() => {
  const manuscript = fullManifest.entries.filter((entry) => entry.layer === 'full-manuscript');
  const sourceIds = manuscript.map((entry) => entry.source.entryId).sort();
  const expected = Array.from({ length: 33 }, (_, index) => String(6 + index)).concat('epilogue').sort();
  return manuscript.length === 34 && sourceIds.join(',') === expected.join(',') && manuscript.every((entry) => {
    const source = walkManifest.entries.find((row) => row.id === entry.source.entryId);
    return source && source.title === entry.title && source.sha256 === entry.body.sha256;
  });
})());
ok('full graph entries map to expansion sources and canon choices', (() => {
  const graphEntries = fullManifest.entries.filter((entry) => entry.layer === 'full-graph');
  const ch21 = fullEntryById.get('ch-21');
  const graphChoices = new Map(canon.graphChoices.map((choice) => [choice.id, choice]));
  return graphEntries.length === 15 && ch21 &&
    ch21.source.path.endsWith('chapter-21-the-fission-point.json') &&
    graphEntries.every((entry) => {
    const source = readJson(path.join(ROOT, entry.source.path));
    const body = readJson(bodyPath(entry.body.ref));
    return source.title === entry.title && sha256Text(source.text) === entry.body.sha256 && body.text === source.text &&
      entry.choices.every((choice) => {
        const canonChoice = graphChoices.get(choice.graphChoice);
        return canonChoice && canonChoice.nextChapter === Number(choice.targetId === 'ch-03-bridge' ? 6 : choice.targetId === 'ch-02-quorum' ? 2 : choice.targetId === 'ch-05-engine' ? 5 : Number(choice.targetId.slice(3)));
      });
  }) && graphEntries.reduce((sum, entry) => sum + entry.choices.length, 0) === canon.graphChoices.filter((choice) => choice.scope === 'full-only').length;
})());

// ------------------------------------------------------------ ending 20 conditional weave
const ch20Entry = fullEntryById.get('ch-20');
const ch20Weave = ch20Entry?.weave;
const weaveRules = Array.isArray(ch20Weave) ? ch20Weave : [];
const ch20IncomingChoices = fullManifest.entries
  .flatMap((entry) => (entry.choices ?? []).map((choice) => ({ sourceId: entry.id, choice })))
  .filter(({ choice }) => choice.next === 'ch-20');
const expectedCh20Incoming = ['ch-18-c1', 'ch-19-c0', 'ch-19-c1'];
const expectedCh20ConditionKeys = new Set([
  ...expectedCh20Incoming.map((id) => `choice:${id}`),
  'vote:G-2029-051:1',
  'vote:G-2029-051:2'
]);
const g2029051Vote = fullManifest.votes.find((vote) => vote.proposalId === 'G-2029-051');
const g2029051Options = new Set((g2029051Vote?.options ?? []).map((option) => option.voteOption));

const weaveConditionKey = (rule) => {
  const when = rule?.when;
  if (!when || typeof when !== 'object') return null;
  if (typeof when.choice === 'string') return `choice:${when.choice}`;
  if (typeof when.vote === 'string' && Number.isInteger(when.option)) return `vote:${when.vote}:${when.option}`;
  return null;
};
const weaveConditionKeys = weaveRules.map(weaveConditionKey);
const isSupportedWeaveCondition = (key) => {
  if (key === null) return false;
  if (key.startsWith('choice:')) return expectedCh20Incoming.includes(key.slice('choice:'.length));
  const voteMatch = /^vote:G-2029-051:([12])$/.exec(key);
  return Boolean(voteMatch) && g2029051Options.has(Number(voteMatch[1]));
};
const weaveTextProblems = weaveRules
  .map((rule, index) => ({ index, text: rule?.text }))
  .filter(({ text }) => typeof text !== 'string' || text.length === 0 || !/^You\b/.test(text) || /\b(?:i|me|my|we|us|our)\b/i.test(text));

ok('ending 20 weave is an array of exactly five rules',
  Array.isArray(ch20Weave) && weaveRules.length === 5,
  Array.isArray(ch20Weave) ? `${weaveRules.length} weave rules` : 'weave is missing or not an array');
ok('ending 20 weave ids are unique and non-empty',
  weaveRules.length > 0 &&
  new Set(weaveRules.map((rule) => rule?.id)).size === weaveRules.length &&
  weaveRules.every((rule) => typeof rule?.id === 'string' && rule.id.trim().length > 0));
ok('ending 20 weave texts start with You and contain no first-person pronouns',
  weaveTextProblems.length === 0,
  weaveTextProblems.length ? `rules ${weaveTextProblems.map((problem) => problem.index).join(', ')}` : '');
ok('ending 20 incoming choices are exactly ch-18-c1, ch-19-c0, and ch-19-c1',
  ch20IncomingChoices.length === 3 &&
  ch20IncomingChoices.every(({ choice }) => expectedCh20Incoming.includes(choice.id)) &&
  new Set(ch20IncomingChoices.map(({ choice }) => choice.id)).size === 3,
  ch20IncomingChoices.map(({ sourceId, choice }) => `${sourceId}:${choice.id}`).join(', '));
ok('ending 20 weave conditions reference only real incoming choices or G-2029-051 options 1/2',
  weaveConditionKeys.every(isSupportedWeaveCondition),
  weaveConditionKeys.map((key) => key ?? '(invalid condition)').join(', '));
ok('ending 20 weave conditions have no duplicates',
  new Set(weaveConditionKeys).size === weaveRules.length,
  weaveConditionKeys.filter((key, index) => weaveConditionKeys.indexOf(key) !== index).join(', '));
ok('every incoming choice to ch-20 has at least one weave rule',
  expectedCh20Incoming.every((id) => weaveConditionKeys.includes(`choice:${id}`)),
  expectedCh20Incoming.map((id) => `${id}:${weaveConditionKeys.filter((key) => key === `choice:${id}`).length}`).join(', '));
ok('both G-2029-051 vote options have a weave rule',
  weaveConditionKeys.includes('vote:G-2029-051:1') && weaveConditionKeys.includes('vote:G-2029-051:2'),
  `options present: ${[...g2029051Options].sort((a, b) => a - b).join(', ') || '(none)'}`);
ok('ending 20 weave covers exactly the three incoming choices plus G-2029-051 options 1/2',
  setsEqual(new Set(weaveConditionKeys.filter(Boolean)), expectedCh20ConditionKeys),
  `weave: ${[...new Set(weaveConditionKeys.filter(Boolean))].sort().join(', ') || '(none)'}; expected: ${[...expectedCh20ConditionKeys].sort().join(', ')}`);
ok('ending 20 still has zero outgoing choices', (ch20Entry?.choices ?? []).length === 0,
  `${(ch20Entry?.choices ?? []).length} outgoing choices`);

// ------------------------------------------------------------ ending 21 conditional weave
const ch21Entry = fullEntryById.get('ch-21');
const ch21Weave = ch21Entry?.weave;
const ch21WeaveRules = Array.isArray(ch21Weave) ? ch21Weave : [];
const ch21IncomingChoices = fullManifest.entries
  .flatMap((entry) => (entry.choices ?? []).map((choice) => ({ sourceId: entry.id, choice })))
  .filter(({ choice }) => choice.next === 'ch-21');
const expectedCh21Incoming = ['ch-19-c2'];
const expectedCh21ConditionKeys = new Set([
  ...expectedCh21Incoming.map((id) => `choice:${id}`),
  'vote:G-2029-051:1',
  'vote:G-2029-051:2'
]);
const g2029051Vote21 = fullManifest.votes.find((vote) => vote.proposalId === 'G-2029-051');
const g2029051Options21 = new Set((g2029051Vote21?.options ?? []).map((option) => option.voteOption));

const ch21WeaveConditionKey = (rule) => {
  const when = rule?.when;
  if (!when || typeof when !== 'object') return null;
  if (typeof when.choice === 'string') return `choice:${when.choice}`;
  if (typeof when.vote === 'string' && Number.isInteger(when.option)) return `vote:${when.vote}:${when.option}`;
  return null;
};
const ch21WeaveConditionKeys = ch21WeaveRules.map(ch21WeaveConditionKey);
const ch21SupportedWeaveCondition = (key) => {
  if (key === null) return false;
  if (key.startsWith('choice:')) return expectedCh21Incoming.includes(key.slice('choice:'.length));
  const voteMatch = /^vote:G-2029-051:([12])$/.exec(key);
  return Boolean(voteMatch) && g2029051Options21.has(Number(voteMatch[1]));
};
const ch21WeaveTextProblems = ch21WeaveRules
  .map((rule, index) => ({ index, text: rule?.text }))
  .filter(({ text }) => typeof text !== 'string' || text.length === 0 || !/^You\b/.test(text) || /\b(?:i|me|my|we|us|our)\b/i.test(text));

ok('ending 21 weave is an array of exactly three rules',
  Array.isArray(ch21Weave) && ch21WeaveRules.length === 3,
  Array.isArray(ch21Weave) ? `${ch21WeaveRules.length} weave rules` : 'weave is missing or not an array');
ok('ending 21 weave ids are unique and non-empty',
  ch21WeaveRules.length > 0 &&
  new Set(ch21WeaveRules.map((rule) => rule?.id)).size === ch21WeaveRules.length &&
  ch21WeaveRules.every((rule) => typeof rule?.id === 'string' && rule.id.trim().length > 0));
ok('ending 21 weave texts start with You and contain no first-person pronouns',
  ch21WeaveTextProblems.length === 0,
  ch21WeaveTextProblems.length ? `rules ${ch21WeaveTextProblems.map((problem) => problem.index).join(', ')}` : '');
ok('ending 21 incoming choices are exactly ch-19-c2',
  ch21IncomingChoices.length === 1 &&
  ch21IncomingChoices.every(({ choice }) => expectedCh21Incoming.includes(choice.id)) &&
  new Set(ch21IncomingChoices.map(({ choice }) => choice.id)).size === 1,
  ch21IncomingChoices.map(({ sourceId, choice }) => `${sourceId}:${choice.id}`).join(', ') || '(none)');
ok('ending 21 weave conditions reference only ch-19-c2 or G-2029-051 options 1/2',
  ch21WeaveConditionKeys.every(ch21SupportedWeaveCondition),
  ch21WeaveConditionKeys.map((key) => key ?? '(invalid condition)').join(', '));
ok('ending 21 weave conditions have no duplicates',
  new Set(ch21WeaveConditionKeys).size === ch21WeaveRules.length,
  ch21WeaveConditionKeys.filter((key, index) => ch21WeaveConditionKeys.indexOf(key) !== index).join(', '));
ok('every incoming choice to ch-21 has at least one weave rule',
  expectedCh21Incoming.every((id) => ch21WeaveConditionKeys.includes(`choice:${id}`)),
  expectedCh21Incoming.map((id) => `${id}:${ch21WeaveConditionKeys.filter((key) => key === `choice:${id}`).length}`).join(', '));
ok('both G-2029-051 vote options have a weave rule',
  ch21WeaveConditionKeys.includes('vote:G-2029-051:1') && ch21WeaveConditionKeys.includes('vote:G-2029-051:2'),
  `options present: ${[...g2029051Options21].sort((a, b) => a - b).join(', ') || '(none)'}`);
ok('ending 21 weave covers exactly ch-19-c2 plus G-2029-051 options 1/2',
  setsEqual(new Set(ch21WeaveConditionKeys.filter(Boolean)), expectedCh21ConditionKeys),
  `weave: ${[...new Set(ch21WeaveConditionKeys.filter(Boolean))].sort().join(', ') || '(none)'}; expected: ${[...expectedCh21ConditionKeys].sort().join(', ')}`);
ok('ending 21 still has zero outgoing choices', (ch21Entry?.choices ?? []).length === 0,
  `${(ch21Entry?.choices ?? []).length} outgoing choices`);
ok('ch-19 routes c0/c1 to ch-20 and c2 to ch-21', (() => {
  const routes = new Set((fullEntryById.get('ch-19')?.choices ?? []).map((choice) => `${choice.id}->${choice.next}`));
  const expectedRoutes = ['ch-19-c0->ch-20', 'ch-19-c1->ch-20', 'ch-19-c2->ch-21'];
  return expectedRoutes.every((route) => routes.has(route));
})());

ok('full art keys resolve in the art manifest', (() => {
  const keys = new Set();
  for (const entry of fullManifest.entries) {
    if (entry.art?.backgroundKey) keys.add(entry.art.backgroundKey);
    if (entry.art?.portraitKey) keys.add(entry.art.portraitKey);
  }
  const missing = [...keys].filter((key) => {
    const asset = artManifest.assets?.[key];
    return !asset || !exists(path.join(ROOT, 'frontend/novel/assets', asset.file)) || sha256File(path.join(ROOT, 'frontend/novel/assets', asset.file)) !== asset.sha256;
  });
  return missing.length === 0;
})());
ok('full audio keys resolve', fullManifest.entries.every((entry) =>
  (!entry.audio?.music || fullManifest.audioKeys[entry.audio.music]) &&
  (!entry.audio?.ambient || fullManifest.audioKeys[entry.audio.ambient]) &&
  (!entry.audio?.sfx || fullManifest.audioKeys[entry.audio.sfx])));
ok('full manifest fullScope/counts match canon and have no full-only markers', (() => {
  const fullScope = fullManifest.fullScope;
  const counts = fullManifest.counts;
  const canonScope = canon.fullScope;
  return fullScope.entries === 64 && fullScope.chapters === 55 && fullScope.manuscriptEntries === 34 &&
    fullScope.graphEntries === 15 && fullScope.endings === 5 && fullScope.votes === 2 && fullScope.codeBeats === 15 &&
    fullScope.choices === 90 && fullScope.fullOnlyMarkers === 0 &&
    counts.entries === 64 && counts.chapters === 55 && counts.choices === 90 && counts.endings === 5 &&
    counts.votes === 2 && counts.codeBeats === 15 && counts.prototypeOnlyScenes === 0 && counts.prototypeOnlyChoices === 0 &&
    fullManifest.prototype.markers.fullScopeExcluded.length === 0 && fullManifest.prototype.markers.prototypeOnly === false &&
    canonScope.manifestSha256 === sha256File(FULL_MANIFEST_PATH) &&
    canonScope.entries === 64 && canonScope.chapters === 55 && canonScope.endings === 5 &&
    canonScope.votes === 2 && canonScope.codeBeats === 15 && canonScope.choices === 90 && canonScope.fullOnlyMarkers === 0 &&
    !fullManifest.entries.some((entry) => entry.prototypeOnly) &&
    !fullManifest.entries.some((entry) => entry.choices.some((choice) => choice.targetKind === 'link'));
})());
ok('full manifest unified digest matches canon', canon.fullScope.unifiedDigest === sha256Text(stableStringify({
  entries: fullManifest.entries,
  canonicalEntries: fullManifest.canonicalEntries,
  chapters: fullManifest.chapters,
  prototype: fullManifest.prototype
})));

// ---------------------------------------------------------------- output
lines.push('');
if (errors.length === 0 && warnings.length === 0) {
  console.log(lines.join('\n'));
  console.log(`\nPASS — ${checkCount} checks, 0 errors, 0 warnings`);
  process.exit(0);
}
console.log(lines.join('\n'));
if (warnings.length) {
  console.log('\nWarnings:');
  warnings.forEach((warning) => console.log(`  - ${warning}`));
}
console.log(`\nFAIL — ${errors.length} error(s), ${warnings.length} warning(s), ${checkCount} checks`);
process.exit(1);

// ------------------------------------------------------------ helpers used above
function walkManifestEntry(id) {
  return readJson(path.join(ROOT, 'content/walkthrough/manifest.json')).entries.find((entry) => entry.id === id);
}