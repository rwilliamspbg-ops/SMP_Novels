#!/usr/bin/env node
'use strict';

/**
 * Validator for the The Brass Protocol visual-novel pilot (chapters 1-5).
 *
 * Usage: node content/visual-novel/validate.cjs
 *
 * Checks:
 *   - manifest shape and chapter/scene indexing
 *   - scene files parse and every scene has the required fields
 *   - scene IDs and choice IDs are globally unique
 *   - every choice.next is a real scene ID or a '/' link
 *   - every scene is reachable from the configured start scene
 *   - chapters 4 and 5 contain the ending 4 / ending 5 terminals
 *   - chapter 1 opening carries codeBeat 'chapter1_framepool'
 *   - chapter 2 carries vote G-2029-047 with options 1 and 2
 *   - chapter 3 has a branch back to chapter 2 and a bridge link to '/'
 *   - the pilot arc 1 -> 2 -> 4 and 1 -> 2 -> 5 is reachable
 *   - word count (text + journal + choice text) is reported
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const CONTENT_DIR = path.join(ROOT, 'content', 'visual-novel');
const MANIFEST_PATH = path.join(CONTENT_DIR, 'manifest.json');
const SCENES_DIR = path.join(CONTENT_DIR, 'scenes');

const errors = [];
const warnings = [];
const err = (message) => errors.push(message);
const warn = (message) => warnings.push(message);

function readJson(file, label) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    err(`${label}: cannot read/parse ${path.relative(ROOT, file)}: ${error.message}`);
    return null;
  }
}

function words(value) {
  return typeof value === 'string' ? value.trim().split(/\s+/).filter(Boolean).length : 0;
}

function isLink(value) {
  return value && typeof value === 'object' && value.type === 'link';
}

function chapterScenes(manifest, chapterNumber) {
  const chapter = manifest.chapters.find((c) => c.number === chapterNumber);
  return chapter ? chapter.scenes : [];
}

function sceneChapter(sceneById, sceneId) {
  return sceneById.get(sceneId)?.chapter;
}

function findPathTo(sceneById, startId, targetId, maxDepth = 40) {
  if (startId === targetId) return [startId];
  const queue = [[startId, [startId]]];
  const seen = new Set([startId]);

  while (queue.length > 0) {
    const [current, pathNodes] = queue.shift();
    if (pathNodes.length > maxDepth) continue;

    const scene = sceneById.get(current);
    if (!scene) continue;

    for (const choice of scene.choices) {
      if (isLink(choice.next)) continue;
      const next = choice.next;
      if (next === targetId) return [...pathNodes, next];
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push([next, [...pathNodes, next]]);
    }
  }

  return null;
}

function main() {
  const manifest = readJson(MANIFEST_PATH, 'manifest');
  if (!manifest) {
    printSummary();
    process.exitCode = 1;
    return;
  }

  // ---------------------------------------------------------------- manifest
  if (typeof manifest.version !== 'string' || manifest.version.length === 0) {
    err('manifest.version must be a non-empty string');
  }
  if (typeof manifest.title !== 'string' || manifest.title.length === 0) {
    err('manifest.title must be a non-empty string');
  }
  if (typeof manifest.subtitle !== 'string' || manifest.subtitle.length === 0) {
    err('manifest.subtitle must be a non-empty string');
  }
  if (!Number.isInteger(manifest.startChapter)) {
    err('manifest.startChapter must be an integer');
  }
  if (typeof manifest.startScene !== 'string' || manifest.startScene.length === 0) {
    err('manifest.startScene must be a non-empty string');
  }
  if (!Array.isArray(manifest.chapters) || manifest.chapters.length === 0) {
    err('manifest.chapters must be a non-empty array');
  }
  if (!Array.isArray(manifest.characters)) {
    err('manifest.characters must be an array');
  }
  if (!manifest.assets || !Array.isArray(manifest.assets.backgrounds) || !Array.isArray(manifest.assets.portraits)) {
    err('manifest.assets.backgrounds and manifest.assets.portraits must be arrays');
  }
  if (!Array.isArray(manifest.codeBeats)) {
    err('manifest.codeBeats must be an array');
  }
  if (!Array.isArray(manifest.votes)) {
    err('manifest.votes must be an array');
  }

  const chapterNumbers = (manifest.chapters || []).map((chapter) => chapter.number);
  const expectedChapters = [1, 2, 3, 4, 5];
  const duplicateChapters = chapterNumbers.filter((number, index) => chapterNumbers.indexOf(number) !== index);
  for (const duplicate of new Set(duplicateChapters)) {
    err(`manifest.chapters contains duplicate chapter ${duplicate}`);
  }
  for (const expected of expectedChapters) {
    if (!chapterNumbers.includes(expected)) err(`manifest.chapters is missing chapter ${expected}`);
  }
  for (const chapter of manifest.chapters || []) {
    if (!Number.isInteger(chapter.number)) err(`manifest chapter has a non-integer number: ${JSON.stringify(chapter.number)}`);
    if (!Array.isArray(chapter.scenes) || chapter.scenes.length === 0) {
      err(`chapter ${chapter.number} must have a non-empty scenes array`);
    }
    if (chapter.ending !== undefined && ![4, 5].includes(chapter.ending)) {
      err(`chapter ${chapter.number} has an invalid ending ${chapter.ending}`);
    }
  }

  // --------------------------------------------------------------- scene files
  const sceneFiles = fs.existsSync(SCENES_DIR)
    ? fs.readdirSync(SCENES_DIR).filter((file) => /^ch-\d{2}\.json$/.test(file)).sort()
    : [];

  if (sceneFiles.length === 0) err(`no scene files found in ${path.relative(ROOT, SCENES_DIR)}`);

  const sceneById = new Map();
  const choiceIds = new Set();
  const sceneIds = new Set();
  const fileScenes = new Map();

  for (const file of sceneFiles) {
    const data = readJson(path.join(SCENES_DIR, file), 'scene file');
    if (!data) continue;

    if (!Array.isArray(data)) {
      err(`${file}: expected a JSON array of scenes`);
      continue;
    }
    if (data.length === 0) err(`${file}: scene array is empty`);

    const chapterNumber = Number(file.match(/ch-(\d{2})\.json/)[1]);
    fileScenes.set(chapterNumber, data);

    for (const scene of data) {
      const label = `${file}:${scene?.id || '<no id>'}`;

      if (!scene || typeof scene !== 'object' || Array.isArray(scene)) {
        err(`${file}: every entry must be a scene object`);
        continue;
      }
      for (const field of ['id', 'scene', 'background', 'portrait', 'alt', 'text']) {
        if (typeof scene[field] !== 'string' || scene[field].length === 0) {
          err(`${label} missing non-empty string field "${field}"`);
        }
      }
      if (!Number.isInteger(scene.chapter)) err(`${label} chapter must be an integer`);

      if (scene.chapter !== chapterNumber) {
        err(`${label} chapter ${scene.chapter} does not match file chapter ${chapterNumber}`);
      }

      if (sceneIds.has(scene.id)) err(`duplicate scene ID "${scene.id}" (${label})`);
      sceneIds.add(scene.id);
      if (sceneById.has(scene.id)) err(`duplicate scene ID "${scene.id}"`);
      sceneById.set(scene.id, scene);

      if (!Array.isArray(scene.choices) || scene.choices.length === 0) {
        // A scene may legitimately be a terminal with no choices.
        if (scene.ending === undefined) err(`${label} must have at least one choice or an ending`);
      }

      if (typeof scene.alt !== 'string' || scene.alt.length < 40) {
        err(`${label} alt text must be a descriptive image hint of at least 40 characters`);
      }
      if (scene.alt === scene.background || scene.alt === scene.portrait) {
        err(`${label} alt text must not simply repeat the asset path`);
      }

      if (!Array.isArray(scene.journal)) {
        // journal is an object in the pilot schema; check it below.
      }
      if (!scene.journal || typeof scene.journal !== 'object' || Array.isArray(scene.journal)) {
        err(`${label} journal must be an object with entry/clues/terms/characters`);
      } else {
        if (typeof scene.journal.entry !== 'string' || scene.journal.entry.trim().length === 0) {
          err(`${label} journal.entry must be a non-empty string`);
        }
        for (const key of ['clues', 'terms', 'characters']) {
          if (!Array.isArray(scene.journal[key]) || scene.journal[key].length === 0) {
            err(`${label} journal.${key} must be a non-empty array`);
          }
          if (Array.isArray(scene.journal[key]) && scene.journal[key].some((item) => typeof item !== 'string')) {
            err(`${label} journal.${key} must contain only strings`);
          }
        }
      }

      if (!Array.isArray(scene.choices)) {
        err(`${label} choices must be an array`);
        continue;
      }

      for (const choice of scene.choices) {
        if (!choice || typeof choice !== 'object') {
          err(`${label} contains a non-object choice`);
          continue;
        }
        if (typeof choice.id !== 'string' || choice.id.length === 0) {
          err(`${label} contains a choice with a missing id`);
          continue;
        }
        if (choiceIds.has(choice.id)) err(`duplicate choice ID "${choice.id}" (${label})`);
        choiceIds.add(choice.id);

        if (typeof choice.text !== 'string' || choice.text.length === 0) {
          err(`${label} choice "${choice.id}" must have non-empty text`);
        }

        if (!isLink(choice.next)) {
          if (typeof choice.next !== 'string' || choice.next.length === 0) {
            err(`${label} choice "${choice.id}" has an invalid next target`);
          } else if (!sceneById.has(choice.next)) {
            // Scene map is complete only after all files load; defer dangling checks.
            choice.__pendingTarget = choice.next;
          }
        } else {
          if (choice.next.href !== '/') err(`${label} choice "${choice.id}" link href must be "/"`);
          if (typeof choice.next.label !== 'string' || choice.next.label.length === 0) {
            err(`${label} choice "${choice.id}" link must have a non-empty label`);
          }
        }

        if (choice.voteOption !== undefined && ![1, 2].includes(choice.voteOption)) {
          err(`${label} choice "${choice.id}" voteOption must be 1 or 2`);
        }
        if (choice.flags !== undefined && !Array.isArray(choice.flags)) {
          err(`${label} choice "${choice.id}" flags must be an array`);
        }
      }

      if (scene.codeBeat !== undefined) {
        if (typeof scene.codeBeat !== 'string' || scene.codeBeat.length === 0) {
          err(`${label} codeBeat must be a non-empty string`);
        }
      }

      if (scene.vote !== undefined) {
        if (!scene.vote || typeof scene.vote !== 'object' || typeof scene.vote.proposalId !== 'string') {
          err(`${label} vote must be an object with a proposalId string`);
        }
      }

      if (scene.ending !== undefined && ![4, 5].includes(scene.ending)) {
        err(`${label} ending must be 4 or 5`);
      }
      if (scene.ending !== undefined && scene.ending !== scene.chapter) {
        err(`${label} ending ${scene.ending} must live in chapter ${scene.ending}`);
      }
      if (scene.ending !== undefined && scene.choices.length > 0) {
        err(`${label} ending scenes must be terminals with no choices`);
      }
    }
  }

  // ------------------------------------------------------------- manifest index
  for (const chapter of manifest.chapters || []) {
    const scenes = fileScenes.get(chapter.number) || [];
    const fileIds = new Set(scenes.map((scene) => scene.id));
    for (const sceneId of chapter.scenes) {
      if (!fileIds.has(sceneId)) err(`chapter ${chapter.number} references missing scene "${sceneId}"`);
    }
    for (const scene of scenes) {
      if (!chapter.scenes.includes(scene.id)) err(`scene "${scene.id}" is not listed in manifest chapter ${chapter.number}`);
    }
    if (chapter.ending !== undefined) {
      const endingScenes = scenes.filter((scene) => scene.ending === chapter.ending);
      if (endingScenes.length !== 1) {
        err(`chapter ${chapter.number} must declare exactly one ending ${chapter.ending} scene`);
      }
    }
  }

  // ------------------------------------------------------------ dangling targets
  for (const scene of sceneById.values()) {
    for (const choice of scene.choices) {
      if (isLink(choice.next)) continue;
      if (choice.__pendingTarget && !sceneById.has(choice.__pendingTarget)) {
        err(`${scene.id} -> "${choice.__pendingTarget}" is a dangling next target`);
      }
    }
  }

  // -------------------------------------------------------------- reachability
  const reachable = new Set();
  const queue = [];
  if (manifest.startScene && sceneById.has(manifest.startScene)) {
    reachable.add(manifest.startScene);
    queue.push(manifest.startScene);
  } else {
    err(`start scene "${manifest.startScene}" does not exist`);
  }

  while (queue.length > 0) {
    const current = queue.shift();
    const scene = sceneById.get(current);
    if (!scene) continue;
    for (const choice of scene.choices) {
      if (isLink(choice.next)) continue; // links exit the pilot to the Simulation
      if (!reachable.has(choice.next)) {
        reachable.add(choice.next);
        queue.push(choice.next);
      }
    }
  }

  for (const sceneId of sceneById.keys()) {
    if (!reachable.has(sceneId)) err(`scene "${sceneId}" is not reachable from "${manifest.startScene}"`);
  }

  // ------------------------------------------------------------------- endings
  const ending4 = [...sceneById.values()].filter((scene) => scene.ending === 4);
  const ending5 = [...sceneById.values()].filter((scene) => scene.ending === 5);

  if (ending4.length !== 1) err(`expected exactly one ending 4 scene, found ${ending4.length}`);
  if (ending5.length !== 1) err(`expected exactly one ending 5 scene, found ${ending5.length}`);
  if (ending4.length === 1 && ending4[0].chapter !== 4) err('ending 4 scene must be in chapter 4');
  if (ending5.length === 1 && ending5[0].chapter !== 5) err('ending 5 scene must be in chapter 5');

  const chapter4 = manifest.chapters.find((c) => c.number === 4);
  const chapter5 = manifest.chapters.find((c) => c.number === 5);
  if (chapter4?.ending !== 4) err('manifest chapter 4 must declare ending 4');
  if (chapter5?.ending !== 5) err('manifest chapter 5 must declare ending 5');

  // -------------------------------------------------------------- chapter 1 beat
  const chapter1 = manifest.chapters.find((c) => c.number === 1);
  const openingId = chapter1?.scenes?.[0];
  const opening = openingId ? sceneById.get(openingId) : null;
  if (!opening) {
    err('chapter 1 has no opening scene');
  } else if (opening.codeBeat !== 'chapter1_framepool') {
    err(`chapter 1 opening "${opening.id}" must carry codeBeat "chapter1_framepool"`);
  }

  const frameBeat = (manifest.codeBeats || []).find((beat) => beat.id === 'chapter1_framepool');
  if (!frameBeat) err('manifest.codeBeats must register chapter1_framepool');
  if (frameBeat && frameBeat.lessonId !== 'chapter1_framepool') {
    err('chapter1_framepool codeBeat must resolve to lessonId chapter1_framepool');
  }

  // ----------------------------------------------------------------- chapter 2 vote
  const voteScene = [...sceneById.values()].find((scene) => scene.vote?.proposalId === 'G-2029-047');
  if (!voteScene) {
    err('chapter 2 must contain a vote scene with proposalId "G-2029-047"');
  } else {
    if (voteScene.chapter !== 2) err('vote scene G-2029-047 must be in chapter 2');
    const options = new Set(voteScene.choices.map((choice) => choice.voteOption).filter((n) => n === 1 || n === 2));
    if (!options.has(1)) err('vote scene G-2029-047 must have a choice with voteOption 1');
    if (!options.has(2)) err('vote scene G-2029-047 must have a choice with voteOption 2');
    if (voteScene.choices.some((choice) => choice.voteOption === undefined)) {
      err('every choice in the G-2029-047 vote scene must carry a voteOption');
    }

    const voteOptionIds = new Set(
      (voteScene.vote.options || [])
        .map((option) => option?.id ?? option?.voteOption ?? option?.optionId)
        .filter((id) => id === 1 || id === 2)
    );
    if (!voteOptionIds.has(1)) err('vote G-2029-047 options must include 1');
    if (!voteOptionIds.has(2)) err('vote G-2029-047 options must include 2');
    for (const choice of voteScene.choices) {
      if (choice.voteOption !== undefined && !voteOptionIds.has(choice.voteOption)) {
        err(`vote choice "${choice.id}" voteOption ${choice.voteOption} is not declared in vote.options`);
      }
    }

    const option1 = voteScene.choices.find((choice) => choice.voteOption === 1);
    const option2 = voteScene.choices.find((choice) => choice.voteOption === 2);
    if (option1 && sceneChapter(sceneById, option1.next) !== 4) {
      err('voteOption 1 must advance to chapter 4 (centralization)');
    }
    if (option2 && sceneChapter(sceneById, option2.next) !== 5) {
      err('voteOption 2 must advance to chapter 5 (resilience)');
    }

    const voteManifest = (manifest.votes || []).find((vote) => vote.proposalId === 'G-2029-047');
    if (!voteManifest) err('manifest.votes must register G-2029-047');
    if (voteManifest && voteManifest.scene !== voteScene.id) {
      err(`manifest vote G-2029-047 must reference scene "${voteScene.id}"`);
    }
  }

  // ----------------------------------------------------------------- chapter 3 branch/bridge
  const chapter3 = manifest.chapters.find((c) => c.number === 3);
  const chapter3Ids = new Set(chapterScenes(manifest, 3));
  const branchScenes = [];
  const bridgeScenes = [];

  for (const sceneId of chapter3Ids) {
    const scene = sceneById.get(sceneId);
    if (!scene) continue;
    for (const choice of scene.choices) {
      if (!isLink(choice.next) && sceneChapter(sceneById, choice.next) === 2) {
        branchScenes.push(`${scene.id} -> ${choice.next}`);
      }
      if (isLink(choice.next) && choice.next.href === '/') {
        bridgeScenes.push(`${scene.id} -> / (${choice.next.label})`);
      }
    }
  }

  if (branchScenes.length === 0) err('chapter 3 must contain a branch back to chapter 2');
  if (bridgeScenes.length === 0) err('chapter 3 must contain a bridge scene linking to "/"');

  // ------------------------------------------------------------------ pilot arc
  if (manifest.startChapter !== 1) {
    err('manifest.startChapter should be 1 for the five-chapter pilot');
  }
  const startSceneRecord = sceneById.get(manifest.startScene);
  if (startSceneRecord && startSceneRecord.chapter !== manifest.startChapter) {
    err(`start scene ${manifest.startScene} belongs to chapter ${startSceneRecord.chapter}, not chapter ${manifest.startChapter}`);
  }

  const path4 = findPathTo(sceneById, manifest.startScene, ending4[0]?.id);
  const path5 = findPathTo(sceneById, manifest.startScene, ending5[0]?.id);
  if (!path4) err('no path from the start scene to ending 4');
  if (!path5) err('no path from the start scene to ending 5');

  // ------------------------------------------------------------------- assets
  const backgrounds = new Set(manifest.assets?.backgrounds || []);
  const portraits = new Set(manifest.assets?.portraits || []);
  for (const scene of sceneById.values()) {
    if (!backgrounds.has(scene.background)) err(`scene "${scene.id}" background is not registered in manifest.assets.backgrounds`);
    if (!portraits.has(scene.portrait)) err(`scene "${scene.portrait}" portrait is not registered in manifest.assets.portraits`);
  }

  // ---------------------------------------------------------------- code beats
  const beatIds = new Set((manifest.codeBeats || []).map((beat) => beat.id));
  for (const scene of sceneById.values()) {
    if (scene.codeBeat && !beatIds.has(scene.codeBeat)) {
      err(`scene "${scene.id}" uses unregistered codeBeat "${scene.codeBeat}"`);
    }
  }

  // ------------------------------------------------------------------- word count
  const perChapter = [];
  let textWords = 0;
  let journalWords = 0;
  let choiceWords = 0;

  for (const chapter of manifest.chapters || []) {
    let chapterText = 0;
    let chapterJournal = 0;
    let chapterChoices = 0;

    for (const sceneId of chapter.scenes) {
      const scene = sceneById.get(sceneId);
      if (!scene) continue;
      chapterText += words(scene.text);
      const journalText = [
        scene.journal?.entry,
        ...(scene.journal?.clues || []),
        ...(scene.journal?.terms || []),
        ...(scene.journal?.characters || [])
      ];
      chapterJournal += journalText.reduce((total, item) => total + words(item), 0);
      for (const choice of scene.choices) {
        chapterChoices += words(choice.text);
        if (isLink(choice.next)) chapterChoices += words(choice.next.label);
      }
    }

    textWords += chapterText;
    journalWords += chapterJournal;
    choiceWords += chapterChoices;
    perChapter.push({
      number: chapter.number,
      scenes: chapter.scenes.length,
      text: chapterText,
      journal: chapterJournal,
      choices: chapterChoices,
      total: chapterText + chapterJournal + chapterChoices
    });
  }

  const wordTotal = textWords + journalWords + choiceWords;
  if (wordTotal < 2500) warn(`word count ${wordTotal} is below the 2,500 pilot target`);
  if (wordTotal > 4000) warn(`word count ${wordTotal} is above the 4,000 pilot target`);

  // -------------------------------------------------------------------- summary
  function printSummary() {
    const line = '='.repeat(72);
    console.log(line);
    console.log('The Brass Protocol — content/visual-novel validation');
    console.log(line);
    console.log(`Manifest: ${path.relative(ROOT, MANIFEST_PATH)} (version ${manifest?.version ?? 'missing'})`);
    console.log(`Scene files: ${sceneFiles.length} (${sceneFiles.map((f) => f.replace('.json', '')).join(', ')})`);
    console.log(`Scenes loaded: ${sceneById.size}`);
    console.log(`Unique scene IDs: ${sceneIds.size}`);
    console.log(`Unique choice IDs: ${choiceIds.size}`);
    console.log(`Characters: ${manifest?.characters?.length ?? 0}`);
    console.log(`Backgrounds / portraits: ${manifest?.assets?.backgrounds?.length ?? 0} / ${manifest?.assets?.portraits?.length ?? 0}`);
    console.log(`Code beats: ${(manifest?.codeBeats || []).length} · Votes: ${(manifest?.votes || []).length}`);
    console.log('');
    console.log('Reachability from ' + (manifest?.startScene || '?'));

    if (manifest?.startScene) {
      const reachableCount = [...sceneById.keys()].filter((id) => reachable.has(id)).length;
      console.log(`  ${reachableCount}/${sceneById.size} scenes reachable`);
      for (const sceneId of [...sceneById.keys()].sort()) {
        if (!reachable.has(sceneId)) console.log(`  UNREACHABLE: ${sceneId}`);
      }
    }

    console.log('');
    console.log('Pilots:');
    console.log(`  ending 4: ${ending4.length === 1 ? ending4[0].id : 'missing'}`);
    console.log(`  ending 5: ${ending5.length === 1 ? ending5[0].id : 'missing'}`);
    console.log(`  path to ending 4: ${path4 ? path4.join(' > ') : 'none'}`);
    console.log(`  path to ending 5: ${path5 ? path5.join(' > ') : 'none'}`);
    console.log(`  chapter 1 code beat: ${opening ? `${opening.id} -> ${opening.codeBeat ?? 'none'}` : 'missing opening'}`);
    console.log(`  chapter 2 vote: ${voteScene ? `${voteScene.id} -> ${voteScene.vote.proposalId}` : 'missing'}`);
    if (voteScene) {
      console.log(`    options: ${voteScene.choices.map((choice) => `${choice.voteOption}: ${choice.next}`).join(' | ')}`);
    }
    console.log(`  chapter 3 branch: ${branchScenes.length > 0 ? branchScenes.join(' ; ') : 'none'}`);
    console.log(`  chapter 3 bridge: ${bridgeScenes.length > 0 ? bridgeScenes.join(' ; ') : 'none'}`);

    console.log('');
    console.log('Word count:');
    for (const row of perChapter) {
      console.log(`  ch ${row.number}: ${row.scenes} scenes · text ${row.text} · journal ${row.journal} · choices ${row.choices} · ${row.total} total`);
    }
    console.log(`  TOTAL: ${wordTotal} words (text ${textWords} + journal ${journalWords} + choices ${choiceWords})`);

    console.log('');
    if (errors.length > 0) {
      console.log(`Errors (${errors.length}):`);
      for (const message of errors) console.log(`  ✗ ${message}`);
    }
    if (warnings.length > 0) {
      console.log(`Warnings (${warnings.length}):`);
      for (const message of warnings) console.log(`  ! ${message}`);
    }
    if (errors.length === 0 && warnings.length === 0) {
      console.log('Result: PASS — 0 errors, 0 warnings');
    } else if (errors.length === 0) {
      console.log(`Result: PASS WITH WARNINGS — 0 errors, ${warnings.length} warning(s)`);
    } else {
      console.log(`Result: FAIL — ${errors.length} error(s), ${warnings.length} warning(s)`);
    }
    console.log(line);
  }

  printSummary();

  if (errors.length > 0) process.exitCode = 1;
}

main();
