/**
 * Pure content resolution and run-summary helpers for the Visual Novel pilot.
 *
 * These modules intentionally touch no DOM or network so they can be unit
 * tested with node:test and reused by the app. Content shapes supported:
 *   - {manifest, scenes} with scenes as objects or ids in manifest.chapters
 *   - scenes with journal as an array or the backend's
 *     {entry, clues[], terms[], characters[]} object
 *   - choices with next (scene id or link object), voteOption, flags, ending
 */

export function asArray(value) {
  return Array.isArray(value) ? value : [];
}

export function asObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

export function positiveEnding(value) {
  if (value === true) return null;
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

export function normalizeJournalEntry(entry, fallbackId) {
  if (typeof entry === 'string' || entry === null || entry === undefined) {
    return {
      id: fallbackId,
      kind: 'note',
      title: 'Journal note',
      text: String(entry ?? '')
    };
  }
  if (typeof entry !== 'object') return null;
  const text = typeof entry.text === 'string' ? entry.text : String(entry.text ?? '');
  return {
    id: String(entry.id || fallbackId),
    kind: String(entry.kind || 'note'),
    title: String(entry.title || 'Journal note'),
    text
  };
}

function normalizeJournal(raw, sceneId) {
  if (Array.isArray(raw)) {
    return raw
      .map((entry, index) => normalizeJournalEntry(entry, `${sceneId}-journal-${index + 1}`))
      .filter(Boolean);
  }
  if (!raw || typeof raw !== 'object') return [];
  const entries = [];
  if (raw.entry) entries.push(normalizeJournalEntry(raw.entry, `${sceneId}-entry`));
  asArray(raw.clues).forEach((clue, index) => {
    entries.push({
      id: `${sceneId}-clue-${index + 1}`,
      kind: 'clue',
      title: `Clue ${index + 1}`,
      text: String(clue)
    });
  });
  asArray(raw.terms).forEach((term, index) => {
    entries.push({
      id: `${sceneId}-term-${index + 1}`,
      kind: 'term',
      title: String(term),
      text: `Term: ${term}`
    });
  });
  asArray(raw.characters).forEach((name, index) => {
    entries.push({
      id: `${sceneId}-character-${index + 1}`,
      kind: 'character',
      title: String(name),
      text: `Character: ${name}`
    });
  });
  return entries;
}

function normalizeChoices(scene) {
  return asArray(scene.choices).map((choice, index) => {
    if (!choice || typeof choice !== 'object') return null;
    const hasNext = choice.next !== undefined && choice.next !== null;
    const link = choice.link && typeof choice.link === 'object' ? choice.link : null;
    return {
      ...choice,
      id: String(choice.id || `choice-${index + 1}`),
      text: String(choice.text ?? ''),
      flags: asArray(choice.flags).map((flag) => String(flag)),
      voteOption: choice.voteOption === undefined || choice.voteOption === null
        ? null
        : Number(choice.voteOption),
      next: hasNext ? choice.next : (link ?? null),
      link,
      ending: choice.ending ?? null
    };
  }).filter(Boolean);
}

function normalizeScene(raw, fallbackChapter) {
  if (!raw || typeof raw !== 'object') return null;
  if (!raw.id) return null;
  const chapterNumber = Number.isInteger(Number(raw.chapter))
    ? Number(raw.chapter)
    : (Number.isInteger(Number(fallbackChapter)) ? Number(fallbackChapter) : null);
  return {
    ...raw,
    id: String(raw.id),
    chapter: chapterNumber,
    scene: raw.scene === undefined || raw.scene === null ? null : String(raw.scene),
    background: raw.background === undefined || raw.background === null ? null : String(raw.background),
    portrait: raw.portrait === undefined || raw.portrait === null ? null : String(raw.portrait),
    alt: raw.alt === undefined || raw.alt === null ? '' : String(raw.alt),
    text: String(raw.text ?? ''),
    choices: normalizeChoices(raw).filter(Boolean),
    journal: normalizeJournal(raw.journal, String(raw.id)),
    codeBeat: raw.codeBeat === undefined || raw.codeBeat === null ? null : String(raw.codeBeat),
    vote: raw.vote && typeof raw.vote === 'object'
      ? {
          ...raw.vote,
          proposalId: String(raw.vote.proposalId ?? ''),
          title: String(raw.vote.title ?? raw.vote.description ?? ''),
          description: String(raw.vote.description ?? ''),
          options: asArray(raw.vote.options).map((option, index) => ({
            ...asObject(option),
            id: option?.id ?? option?.voteOption ?? index + 1,
            text: String(option?.text ?? option?.label ?? `Option ${index + 1}`),
            voteOption: option?.voteOption === undefined ? (Number.isInteger(Number(option?.id)) ? Number(option.id) : index + 1) : Number(option.voteOption)
          }))
        }
      : null,
    ending: raw.ending === true
      ? true
      : (raw.ending === false
        ? false
        : (positiveEnding(raw.ending) ?? false)),
    audio: raw.audio && typeof raw.audio === 'object' ? { ...raw.audio } : null
  };
}

function normalizeChapter(raw, index) {
  if (!raw || typeof raw !== 'object') return null;
  const number = Number.isInteger(Number(raw.number)) ? Number(raw.number) : index + 1;
  const scenes = asArray(raw.scenes).map((scene, sceneIndex) => {
    if (typeof scene === 'string') return scene;
    if (scene && typeof scene === 'object') return String(scene.id || `chapter-${number}-scene-${sceneIndex + 1}`);
    return null;
  }).filter(Boolean);
  const ending = raw.ending === true
    ? number
    : (raw.ending === false
      ? false
      : (positiveEnding(raw.ending) ?? false));
  return {
    ...raw,
    number,
    title: String(raw.title ?? `Chapter ${number}`),
    scenes,
    ending
  };
}

function rawChapterScenes(sourceManifest, payload, number) {
  const source = asArray(payload.chapters).length
    ? payload.chapters
    : asArray(sourceManifest.chapters);
  const chapter = source.find((candidate) => Number(candidate?.number) === Number(number));
  return asArray(chapter?.scenes);
}

/**
 * Normalize a content payload into a deterministic shape with a scene index.
 *
 * Supports the documented `{manifest, scenes}` envelope, payloads that nest
 * scenes inside `manifest.chapters[].scenes`, and the backend envelope that
 * also returns top-level `chapters`/`startScene`.
 */
export function normalizeContent(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Content payload must be an object.');
  }
  const sourceManifest = asObject(payload.manifest);
  const sourceChapters = asArray(payload.chapters).length
    ? payload.chapters
    : asArray(sourceManifest.chapters);
  const manifest = {
    ...sourceManifest,
    version: sourceManifest.version == null ? 'unknown' : String(sourceManifest.version),
    title: String(sourceManifest.title ?? 'The Brass Protocol'),
    startChapter: Number.isInteger(Number(sourceManifest.startChapter))
      ? Number(sourceManifest.startChapter)
      : 1,
    startScene: sourceManifest.startScene
      ? String(sourceManifest.startScene)
      : (payload.startScene ? String(payload.startScene) : null),
    chapters: sourceChapters.map(normalizeChapter).filter(Boolean),
    characters: asArray(sourceManifest.characters).map((character, index) => ({
      ...asObject(character),
      id: String(character?.id ?? `character-${index + 1}`),
      name: String(character?.name ?? 'Unknown'),
      role: String(character?.role ?? ''),
      description: String(character?.description ?? ''),
      portrait: character?.portrait ? String(character.portrait) : null
    })),
    assets: {
      backgrounds: asArray(sourceManifest.assets?.backgrounds).map(String),
      portraits: asArray(sourceManifest.assets?.portraits).map(String)
    },
    codeBeats: asArray(sourceManifest.codeBeats).map((beat, index) => ({
      ...asObject(beat),
      id: String(beat?.id ?? `codebeat-${index + 1}`),
      lessonId: beat?.lessonId ? String(beat.lessonId) : String(beat?.id ?? ''),
      title: String(beat?.title ?? 'Engineering challenge'),
      storyNote: String(beat?.storyNote ?? beat?.note ?? '')
    })),
    votes: asArray(sourceManifest.votes).map((vote, index) => ({
      ...asObject(vote),
      proposalId: String(vote?.proposalId ?? `vote-${index + 1}`),
      title: String(vote?.title ?? vote?.description ?? 'Governance vote'),
      description: String(vote?.description ?? ''),
      options: asArray(vote?.options).map((option, optionIndex) => ({
        ...asObject(option),
        id: option?.id ?? option?.voteOption ?? optionIndex + 1,
        text: String(option?.text ?? option?.label ?? `Option ${optionIndex + 1}`),
        voteOption: option?.voteOption === undefined
          ? (Number.isInteger(Number(option?.id)) ? Number(option.id) : optionIndex + 1)
          : Number(option.voteOption)
      }))
    }))
  };

  const scenes = [];
  const seen = new Set();
  const warnings = [];
  const addScene = (raw, fallbackChapter) => {
    const scene = normalizeScene(raw, fallbackChapter);
    if (!scene) return;
    if (seen.has(scene.id)) {
      warnings.push(`Duplicate scene id "${scene.id}"; keeping the first definition.`);
      return;
    }
    seen.add(scene.id);
    scenes.push(scene);
  };

  const topLevel = Array.isArray(payload.scenes)
    ? payload.scenes
    : (payload.scenes && typeof payload.scenes === 'object' ? Object.values(payload.scenes) : []);
  topLevel.forEach((scene) => addScene(scene, null));

  for (const chapter of manifest.chapters) {
    for (const entry of rawChapterScenes(sourceManifest, payload, chapter.number)) {
      if (typeof entry === 'string') continue;
      if (entry && typeof entry === 'object') addScene(entry, chapter.number);
    }
  }

  for (const scene of scenes) {
    if (scene.chapter === null && manifest.chapters.length > 0) {
      const chapter = manifest.chapters.find((candidate) => candidate.scenes.includes(scene.id));
      if (chapter) scene.chapter = chapter.number;
    }
  }

  for (const chapter of manifest.chapters) {
    if (chapter.scenes.length === 0) {
      const matching = scenes.filter((scene) => scene.chapter === chapter.number).map((scene) => scene.id);
      if (matching.length > 0) chapter.scenes = matching;
    }
  }

  const sceneIndex = new Map(scenes.map((scene) => [scene.id, scene]));
  return { manifest, scenes, sceneIndex, warnings };
}

/**
 * Validate a normalized content object. Returns `{ok, errors, warnings}`.
 * Broken edges and duplicate ids are errors; missing lesson/vote metadata is a
 * warning because the sandbox catalog and vote registry may live elsewhere.
 */
export function validateContent(content) {
  const errors = [];
  const warnings = [];
  const manifest = content?.manifest;
  const scenes = Array.isArray(content?.scenes) ? content.scenes : [];
  const sceneIndex = content?.sceneIndex instanceof Map
    ? content.sceneIndex
    : new Map(scenes.map((scene) => [scene.id, scene]));

  if (!manifest) {
    return { ok: false, errors: ['Content is missing a manifest.'], warnings };
  }
  if (!manifest.title) warnings.push('Manifest has no title.');
  if (!Number.isInteger(manifest.startChapter)) warnings.push('Manifest startChapter is not an integer.');
  if (!manifest.startScene && !manifest.chapters.some((chapter) => chapter.scenes.length > 0)) {
    errors.push('Manifest has no startScene and no chapter with scenes.');
  }
  if (manifest.startScene && !sceneIndex.has(manifest.startScene)) {
    errors.push(`Start scene "${manifest.startScene}" does not exist.`);
  }

  const chapterNumbers = new Set(manifest.chapters.map((chapter) => chapter.number));
  for (const chapter of manifest.chapters) {
    if (!Number.isInteger(chapter.number)) errors.push(`Chapter has a non-integer number: ${JSON.stringify(chapter.number)}.`);
    if (!chapter.title) warnings.push(`Chapter ${chapter.number} has no title.`);
    for (const sceneId of chapter.scenes) {
      if (!sceneIndex.has(sceneId)) errors.push(`Chapter ${chapter.number} references missing scene "${sceneId}".`);
    }
  }

  for (const scene of scenes) {
    if (!scene.id) errors.push('A scene is missing an id.');
    if (scene.chapter === null) warnings.push(`Scene "${scene.id}" has no chapter.`);
    if (!chapterNumbers.has(scene.chapter)) warnings.push(`Scene "${scene.id}" references unknown chapter ${scene.chapter}.`);
    if (!scene.text.trim()) warnings.push(`Scene "${scene.id}" has empty text.`);

    const choiceIds = new Set();
    for (const choice of scene.choices) {
      if (!choice.id) errors.push(`Scene "${scene.id}" has a choice without an id.`);
      if (choiceIds.has(choice.id)) errors.push(`Scene "${scene.id}" has duplicate choice id "${choice.id}".`);
      choiceIds.add(choice.id);
      if (!choice.text.trim()) warnings.push(`Choice "${choice.id}" in scene "${scene.id}" has empty text.`);

      const next = choice.next ?? choice.link ?? null;
      if (next === null || next === undefined) {
        if (!choice.ending) warnings.push(`Choice "${choice.id}" in scene "${scene.id}" has no next, link, or ending.`);
      } else if (typeof next === 'object') {
        if (next.type === 'link' || next.href) {
          if (!next.href) errors.push(`Choice "${choice.id}" in scene "${scene.id}" has a link without href.`);
        } else {
          errors.push(`Choice "${choice.id}" in scene "${scene.id}" has an invalid link object.`);
        }
        if (next.voteOption !== undefined && next.voteOption !== null && Number.isNaN(Number(next.voteOption))) {
          errors.push(`Choice "${choice.id}" in scene "${scene.id}" has a non-numeric voteOption.`);
        }
      } else if (!sceneIndex.has(String(next))) {
        errors.push(`Choice "${choice.id}" in scene "${scene.id}" targets missing scene "${next}".`);
      }
    }

    if (scene.codeBeat && !manifest.codeBeats.some((beat) => beat.id === scene.codeBeat || beat.lessonId === scene.codeBeat)) {
      warnings.push(`Code beat "${scene.codeBeat}" in scene "${scene.id}" is not listed in manifest.codeBeats; the app will look it up in the sandbox catalog.`);
    }
    if (scene.vote && !manifest.votes.some((vote) => vote.proposalId === scene.vote.proposalId)) {
      warnings.push(`Vote "${scene.vote.proposalId}" in scene "${scene.id}" is not listed in manifest.votes.`);
    }
    if (scene.choices.some((choice) => choice.voteOption !== null) && !scene.vote) {
      warnings.push(`Scene "${scene.id}" has vote options but no scene.vote metadata; the UI will still show a vote confirmation.`);
    }
    const chapter = manifest.chapters.find((candidate) => candidate.number === scene.chapter);
    if (isEndingScene(scene, chapter) && !resolveEnding(scene, chapter)) {
      errors.push(`Ending scene "${scene.id}" has no resolvable ending number.`);
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

export function getScene(content, sceneId) {
  if (!content) return null;
  if (content.sceneIndex instanceof Map) return content.sceneIndex.get(sceneId) || null;
  return content.scenes?.find((scene) => scene.id === sceneId) || null;
}

export function resolveStartScene(content) {
  if (!content) return null;
  const start = content.manifest?.startScene;
  if (start && getScene(content, start)) return start;
  const startChapter = Number(content.manifest?.startChapter) || 1;
  const chapter = content.manifest?.chapters?.find((candidate) => candidate.number === startChapter);
  const firstId = chapter?.scenes?.[0];
  if (firstId && getScene(content, firstId)) return firstId;
  return content.scenes?.[0]?.id ?? null;
}

export function resolveNext(choice, sceneIndex) {
  const raw = choice?.next ?? choice?.link ?? null;
  if (raw === null || raw === undefined) return { kind: 'none' };
  if (typeof raw === 'object') {
    if (raw.type === 'link' || raw.href) {
      return { kind: 'link', href: String(raw.href), label: String(raw.label ?? choice?.text ?? 'Continue') };
    }
    return { kind: 'none' };
  }
  const sceneId = String(raw);
  if (sceneIndex instanceof Map ? sceneIndex.has(sceneId) : (sceneIndex || []).some((scene) => scene.id === sceneId)) {
    return { kind: 'scene', sceneId };
  }
  return { kind: 'missing', sceneId };
}

export function resolveChoice(choice, sceneIndex) {
  const next = resolveNext(choice, sceneIndex);
  const voteOption = choice?.voteOption === undefined || choice?.voteOption === null
    ? null
    : Number(choice.voteOption);
  return {
    ...choice,
    next,
    voteOption,
    isVote: voteOption !== null || Boolean(choice?.vote)
  };
}

export function getChapter(content, number) {
  return content?.manifest?.chapters?.find((chapter) => chapter.number === Number(number)) || null;
}

export function isEndingScene(scene, chapter) {
  if (!scene) return false;
  if (scene.ending === true || positiveEnding(scene.ending)) return true;
  if (chapter && chapter.ending === true) return true;
  if (chapter && positiveEnding(chapter.ending)) return asArray(scene.choices).length === 0;
  if ((chapter?.number === 4 || chapter?.number === 5) && asArray(scene.choices).length === 0) return true;
  return false;
}

export function resolveEnding(scene, chapter) {
  if (!scene) return null;
  if (scene.ending === true) return chapter?.number ?? null;
  const sceneEnding = positiveEnding(scene.ending);
  if (sceneEnding) return sceneEnding;
  if (chapter && chapter.ending === true) return chapter.number;
  if (chapter && positiveEnding(chapter.ending) && asArray(scene.choices).length === 0) {
    return positiveEnding(chapter.ending);
  }
  if ((chapter?.number === 4 || chapter?.number === 5) && asArray(scene.choices).length === 0) return chapter.number;
  return null;
}

export function chapterEnding(content, chapter) {
  if (!chapter) return null;
  const direct = resolveEnding(null, chapter);
  if (direct) return direct;
  const scenes = asArray(chapter.scenes).map((id) => getScene(content, id)).filter(Boolean);
  const endingScene = scenes.find((scene) => isEndingScene(scene, chapter));
  return endingScene ? resolveEnding(endingScene, chapter) : null;
}

export function currentRunScene(content, run) {
  if (!run || !content) return null;
  const sceneId = run.path?.length ? run.path[run.path.length - 1].sceneId : run.currentSceneId;
  return getScene(content, sceneId);
}

export function currentRunChapter(content, run) {
  const scene = currentRunScene(content, run);
  return scene?.chapter ?? null;
}

export function chapterStatuses(content, run) {
  const chapters = [...(content?.manifest?.chapters ?? [])].sort((a, b) => a.number - b.number);
  const path = run?.path?.length
    ? run.path
    : [{ sceneId: run?.currentSceneId, choiceId: null }].filter((step) => step.sceneId);
  const visitedIds = new Set(path.map((step) => step.sceneId));
  const currentScene = currentRunScene(content, run);
  const currentChapter = currentScene?.chapter ?? null;
  const visitedScenes = new Set();
  const reachableChapters = new Set();

  const enqueue = (sceneId) => {
    const scene = getScene(content, sceneId);
    if (!scene || visitedScenes.has(scene.id)) return;
    visitedScenes.add(scene.id);
    reachableChapters.add(scene.chapter);
    for (const choice of scene.choices) {
      const next = resolveChoice(choice, content.sceneIndex).next;
      if (next.kind !== 'scene') continue;
      const target = getScene(content, next.sceneId);
      if (target && !isEndingScene(target, getChapter(content, target.chapter))) enqueue(next.sceneId);
    }
  };
  path.forEach((step) => enqueue(step.sceneId));

  return chapters.map((chapter) => {
    const chapterScenes = chapter.scenes.map((id) => getScene(content, id)).filter(Boolean);
    const firstScene = chapterScenes[0] || null;
    const ending = chapterEnding(content, chapter);
    const visited = chapterScenes.some((scene) => visitedIds.has(scene.id));
    let status;
    if (chapter.number === currentChapter) status = run?.ending != null ? 'completed' : 'current';
    else if (visited) status = 'completed';
    else if (ending) status = 'locked';
    else if (reachableChapters.has(chapter.number) || chapter.number === currentChapter + 1) status = 'available';
    else status = 'locked';
    return {
      ...chapter,
      status,
      ending: ending || null,
      isEnding: Boolean(ending),
      firstSceneId: firstScene?.id || chapter.scenes[0] || null
    };
  });
}

export function summarizeRun(content, run) {
  const path = run?.path?.length
    ? run.path
    : [{ sceneId: run?.currentSceneId, choiceId: null }].filter((step) => step.sceneId);
  const scenes = path.map((step) => getScene(content, step.sceneId)).filter(Boolean);
  const chapterNumbers = new Set(scenes.map((scene) => scene.chapter));
  const choices = path.filter((step) => step.choiceId).length;
  const codeBeats = Array.isArray(run?.codeBeats) ? run.codeBeats : [];
  const current = currentRunScene(content, run);
  const ending = run?.ending != null
    ? run.ending
    : resolveEnding(current, getChapter(content, current?.chapter));
  const endingChapter = content?.manifest?.chapters?.find((chapter) => chapter.number === ending);
  return {
    chaptersVisited: chapterNumbers.size,
    choicesMade: choices,
    codeBeatsCompleted: codeBeats.filter((beat) => beat.status === 'completed').length,
    codeBeatsSkipped: codeBeats.filter((beat) => beat.status === 'skipped').length,
    hintsUsed: Number(run?.hintsUsed) || 0,
    aiUsed: Boolean(run?.aiUsed),
    ending,
    endingTitle: endingChapter?.title || (ending ? `Ending ${ending}` : 'The story continues')
  };
}

export function findLessonById(lessons, lessonId) {
  return asArray(lessons).find((lesson) => lesson?.id === lessonId) || null;
}