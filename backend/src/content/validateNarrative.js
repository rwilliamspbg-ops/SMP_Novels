'use strict';

const fs = require('node:fs');
const path = require('node:path');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function clone(value) {
  return structuredClone(value);
}

function chapterLabel(chapter) {
  return `chapter ${chapter.id} (${chapter.title})`;
}

function assertChapterShape(chapter, label) {
  assert(chapter && typeof chapter === 'object' && !Array.isArray(chapter), `${label}: chapter must be an object`);
  for (const field of ['id', 'number', 'title', 'text', 'choices']) {
    assert(Object.prototype.hasOwnProperty.call(chapter, field), `${label}: missing required field "${field}"`);
  }
  assert(Number.isInteger(chapter.id), `${label}: id must be an integer`);
  assert(Number.isInteger(chapter.number), `${label}: number must be an integer`);
  assert(chapter.id === chapter.number, `${label}: id and number must match`);
  assert(typeof chapter.title === 'string' && chapter.title.trim().length > 0, `${label}: title must be a non-empty string`);
  assert(chapter.title.length <= 120, `${label}: title must be 120 characters or fewer`);
  assert(typeof chapter.text === 'string' && chapter.text.trim().length >= 200, `${label}: text must be at least 200 characters`);
  assert(chapter.text.length <= 20000, `${label}: text must be 20000 characters or fewer`);
  assert(Array.isArray(chapter.choices), `${label}: choices must be an array`);
  assert(chapter.choices.length <= 4, `${label}: at most 4 choices are allowed`);

  const optionIds = new Set();
  const choiceTexts = new Set();
  chapter.choices.forEach((choice, index) => {
    const choiceLabel = `${label}, choice ${index}`;
    assert(choice && typeof choice === 'object' && !Array.isArray(choice), `${choiceLabel}: must be an object`);
    assert(typeof choice.text === 'string' && choice.text.trim().length >= 3, `${choiceLabel}: text must be at least 3 characters`);
    assert(choice.text.length <= 240, `${choiceLabel}: text must be 240 characters or fewer`);
    assert(Number.isInteger(choice.nextChapter), `${choiceLabel}: nextChapter must be an integer`);
    if (choice.optionId !== undefined) {
      assert(Number.isInteger(choice.optionId) && choice.optionId > 0, `${choiceLabel}: optionId must be a positive integer`);
      assert(!optionIds.has(choice.optionId), `${choiceLabel}: duplicate optionId ${choice.optionId}`);
      optionIds.add(choice.optionId);
    }
    assert(!choiceTexts.has(choice.text), `${choiceLabel}: duplicate choice text`);
    choiceTexts.add(choice.text);
  });

  if (chapter.interactiveElement !== undefined) {
    const element = chapter.interactiveElement;
    const elementLabel = `${label}, interactiveElement`;
    assert(element && typeof element === 'object' && !Array.isArray(element), `${elementLabel}: must be an object`);
    assert(typeof element.type === 'string', `${elementLabel}: type must be a string`);
    assert(
      element.type === 'code_snippet' || element.type === 'governance_vote',
      `${elementLabel}: unsupported type "${element.type}"`
    );
    assert(typeof element.description === 'string' && element.description.trim().length > 0, `${elementLabel}: description is required`);
    if (element.type === 'code_snippet') {
      const hasCode = typeof element.initialCode === 'string' && element.initialCode.length > 0;
      const hasLesson = typeof element.lessonId === 'string' && element.lessonId.length > 0;
      assert(hasCode || hasLesson,
        `${elementLabel}: code_snippet requires initialCode or a resolvable lessonId`);
      if (element.lessonId !== undefined) {
        assert(typeof element.lessonId === 'string' && element.lessonId.length > 0,
          `${elementLabel}: lessonId must be a non-empty string`);
      }
    } else {
      assert(typeof element.proposalId === 'string' && element.proposalId.length > 0, `${elementLabel}: governance_vote requires proposalId`);
      assert(Array.isArray(element.options) && element.options.length > 0, `${elementLabel}: governance_vote requires options`);
    }
  }
}

function assertNormalizedText(text, label) {
  assert(typeof text === 'string', `${label}: text must be a string`);
  assert(text === text.trim(), `${label}: text must not start or end with whitespace`);
  assert(!text.includes('\r'), `${label}: text must not contain carriage returns`);
  assert(!text.includes('\t'), `${label}: text must not contain tabs`);
  assert(!text.includes('\n\n\n'), `${label}: text must not contain triple newlines`);
  assert(!text.includes('-\n'), `${label}: text contains a soft-hyphen line break; review dehyphenation`);
  assert(!/\u0000-\u0008|\u000B|\u000C|\u000E-\u001F/.test(text), `${label}: text contains control characters`);
  assert(!/\[(TODO|TBD|FIXME|PLACEHOLDER)\]/i.test(text), `${label}: text contains a placeholder`);
  for (const line of text.split('\n')) {
    assert(line === line.trim(), `${label}: text has leading or trailing whitespace on a line`);
  }

  const paragraphs = text.split('\n\n');
  paragraphs.forEach((paragraph, index) => {
    assert(paragraph.length > 0, `${label}: paragraph ${index} is empty`);
    assert(!paragraph.includes('\n'), `${label}: paragraph ${index} contains a hard line break; use blank lines between paragraphs only`);
    assert(paragraph === paragraph.trim(), `${label}: paragraph ${index} has leading or trailing whitespace`);
  });
}

function loadExpansionPackage(packageJsonPath) {
  const packageDir = path.dirname(path.resolve(packageJsonPath));
  const pkg = JSON.parse(fs.readFileSync(path.resolve(packageJsonPath), 'utf8'));
  assert(pkg && typeof pkg === 'object' && Array.isArray(pkg.chapters), 'expansion package: "chapters" must be an array');

  const chapters = pkg.chapters.map((entry) => {
    assert(entry && typeof entry === 'object' && Number.isInteger(entry.id) && typeof entry.file === 'string',
      'expansion package: each chapter entry needs an integer id and a file');
    const filePath = path.resolve(packageDir, entry.file);
    const chapter = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    assertChapterShape(chapter, `expansion chapter ${entry.id}`);
    assert(chapter.id === entry.id, `expansion chapter ${entry.id}: file ${entry.file} has id ${chapter.id}`);
    assertNormalizedText(chapter.text, `expansion chapter ${entry.id}`);
    return { entry, chapter };
  });

  return { packageDir, pkg, chapters };
}

function assertBaselineChapter(chapter, label) {
  assert(chapter && typeof chapter === 'object' && !Array.isArray(chapter), `${label}: chapter must be an object`);
  assert(Number.isInteger(chapter.id), `${label}: id must be an integer`);
  assert(typeof chapter.text === 'string' && chapter.text.trim().length > 0, `${label}: text must be a non-empty string`);
  assert(Array.isArray(chapter.choices), `${label}: choices must be an array`);
  assert(chapter.choices.length <= 4, `${label}: at most 4 choices are allowed`);
  const optionIds = new Set();
  const choiceTexts = new Set();
  chapter.choices.forEach((choice, index) => {
    const choiceLabel = `${label}, choice ${index}`;
    assert(choice && typeof choice === 'object' && !Array.isArray(choice), `${choiceLabel}: must be an object`);
    assert(typeof choice.text === 'string' && choice.text.trim().length >= 3, `${choiceLabel}: text must be at least 3 characters`);
    assert(Number.isInteger(choice.nextChapter), `${choiceLabel}: nextChapter must be an integer`);
    if (choice.optionId !== undefined) {
      assert(Number.isInteger(choice.optionId) && choice.optionId > 0, `${choiceLabel}: optionId must be a positive integer`);
      assert(!optionIds.has(choice.optionId), `${choiceLabel}: duplicate optionId ${choice.optionId}`);
      optionIds.add(choice.optionId);
    }
    assert(!choiceTexts.has(choice.text), `${choiceLabel}: duplicate choice text`);
    choiceTexts.add(choice.text);
  });
}

function buildProposedGraph(baseline, chapters, insertions) {
  const graph = clone(baseline);
  for (const chapter of chapters) {
    graph[String(chapter.id)] = chapter;
  }
  for (const insertion of insertions) {
    const key = String(insertion.chapterId);
    assert(graph[key], `insertion: unknown chapter ${insertion.chapterId}`);
    assert(Number.isInteger(insertion.atIndex), `insertion: atIndex must be an integer`);
    assert(graph[key].choices.length >= insertion.atIndex, `insertion: chapter ${insertion.chapterId} does not have ${insertion.atIndex} choices`);
    graph[key].choices.splice(insertion.atIndex, 0, insertion.choice);
  }
  return graph;
}

function validateProposedGraph(graph, { startId = 1, expectedTerminals, baseline, insertions = [], strictIds = new Set() } = {}) {
  const ids = Object.keys(graph)
    .map(Number)
    .filter((id) => Number.isInteger(id))
    .sort((a, b) => a - b);
  assert(ids.length > 0, 'proposed graph: no chapters');
  assert(Object.keys(graph).length === ids.length, 'proposed graph: non-integer chapter key');

  for (const id of ids) {
    const chapter = graph[id];
    if (strictIds.has(id)) {
      assertChapterShape(chapter, `proposed chapter ${id}`);
    } else {
      assertBaselineChapter(chapter, `proposed chapter ${id}`);
    }
    assert(chapter.id === id, `proposed chapter ${id}: id field ${chapter.id} does not match key`);
  }

  for (const id of ids) {
    for (const choice of graph[id].choices) {
      assert(graph[String(choice.nextChapter)], `proposed graph: chapter ${id} points at missing chapter ${choice.nextChapter}`);
    }
  }

  const reachable = new Set();
  const queue = [startId];
  while (queue.length > 0) {
    const id = queue.shift();
    if (reachable.has(id)) continue;
    assert(graph[id], `proposed graph: start chapter ${startId} is missing`);
    reachable.add(id);
    for (const choice of graph[id].choices) queue.push(choice.nextChapter);
  }
  const unreachable = ids.filter((id) => !reachable.has(id));
  assert(unreachable.length === 0, `proposed graph: unreachable chapters ${unreachable.join(', ')}`);

  const color = new Map();
  let cyclePath = null;
  function visit(id, stack) {
    color.set(id, 1);
    stack.push(id);
    for (const choice of graph[id].choices) {
      const next = choice.nextChapter;
      if (color.get(next) === 1) {
        cyclePath = [...stack.slice(stack.indexOf(next)), next];
        return;
      }
      if (!color.has(next)) visit(next, stack);
      if (cyclePath) return;
    }
    stack.pop();
    color.set(id, 2);
  }
  visit(startId, []);
  assert(cyclePath === null, `proposed graph: cycle detected ${cyclePath ? cyclePath.join(' > ') : 'unknown'}`);

  const terminals = ids.filter((id) => graph[id].choices.length === 0);
  if (expectedTerminals) {
    assert(JSON.stringify(terminals) === JSON.stringify([...expectedTerminals].sort((a, b) => a - b)),
      `proposed graph: expected terminals ${expectedTerminals.join(', ')}, got ${terminals.join(', ')}`);
  }

  const memo = new Map();
  function longest(id) {
    if (memo.has(id)) return memo.get(id);
    const chapter = graph[id];
    if (chapter.choices.length === 0) {
      const result = { edges: 0, nodes: [id] };
      memo.set(id, result);
      return result;
    }
    let best = { edges: -1, nodes: [] };
    for (const choice of chapter.choices) {
      const sub = longest(choice.nextChapter);
      if (sub.edges + 1 > best.edges) best = { edges: sub.edges + 1, nodes: [id, ...sub.nodes] };
    }
    memo.set(id, best);
    return best;
  }
  const longestResult = longest(startId);

  let pathCount = 0;
  function countPaths(id, seen) {
    const chapter = graph[id];
    if (chapter.choices.length === 0) {
      pathCount += 1;
      return;
    }
    for (const choice of chapter.choices) {
      if (seen.has(choice.nextChapter)) continue;
      countPaths(choice.nextChapter, new Set(seen).add(choice.nextChapter));
    }
  }
  countPaths(startId, new Set([startId]));

  for (const insertion of insertions) {
    const original = baseline[String(insertion.chapterId)];
    const proposed = graph[String(insertion.chapterId)];
    assert(original, `baseline: missing chapter ${insertion.chapterId} for prefix check`);
    assert(proposed.choices.slice(0, insertion.atIndex).every((choice, index) =>
      choice.text === original.choices[index].text && choice.nextChapter === original.choices[index].nextChapter
    ), `baseline: chapter ${insertion.chapterId} choices before the insertion point changed`);
    assert(proposed.choices.length === original.choices.length + 1,
      `baseline: chapter ${insertion.chapterId} should have exactly one added choice`);
  }

  const metrics = {
    chapterCount: ids.length,
    choiceCount: ids.reduce((total, id) => total + graph[id].choices.length, 0),
    terminalCount: terminals.length,
    terminals,
    unreachable,
    longestPathEdges: longestResult.edges,
    longestPathNodes: longestResult.nodes,
    pathCount
  };

  return { metrics, terminals, longestPath: longestResult.nodes };
}

function validateExpansionPackage(loaded, { baseline, expectedTerminals = [4, 5] } = {}) {
  assert(baseline && typeof baseline === 'object', 'validateExpansionPackage: baseline graph is required');
  const baselineIds = Object.keys(baseline).map(Number).filter(Number.isInteger);
  const maxBaselineId = Math.max(...baselineIds);
  const expansionIds = loaded.chapters.map(({ chapter }) => chapter.id);
  assert(new Set(expansionIds).size === expansionIds.length, 'expansion package: duplicate chapter ids');
  for (const id of expansionIds) {
    assert(!baseline[String(id)], `expansion package: chapter id ${id} already exists in the baseline`);
    assert(id > maxBaselineId, `expansion package: chapter id ${id} must be greater than the baseline max ${maxBaselineId}`);
  }

  const insertions = loaded.pkg.insertions || [];
  assert(Array.isArray(insertions), 'expansion package: "insertions" must be an array');
  const targets = new Set([...baselineIds, ...expansionIds]);
  for (const insertion of insertions) {
    assert(insertion && Number.isInteger(insertion.chapterId) && Number.isInteger(insertion.atIndex),
      'expansion package: each insertion needs chapterId and atIndex');
    assert(baseline[String(insertion.chapterId)], `expansion package: insertion targets unknown chapter ${insertion.chapterId}`);
    assert(insertion.atIndex === baseline[String(insertion.chapterId)].choices.length,
      `expansion package: insertion at chapter ${insertion.chapterId} must be additive at index ${baseline[String(insertion.chapterId)].choices.length}`);
    const choice = insertion.choice;
    assert(choice && typeof choice === 'object' && typeof choice.text === 'string' && Number.isInteger(choice.nextChapter),
      'expansion package: each insertion needs a text and nextChapter');
    assert(targets.has(choice.nextChapter), `expansion package: insertion points at unknown chapter ${choice.nextChapter}`);
    assert(!choice.optionId || Number.isInteger(choice.optionId) && choice.optionId > 0,
      'expansion package: insertion optionId must be a positive integer');
  }

  const proposedGraph = buildProposedGraph(
    baseline,
    loaded.chapters.map(({ chapter }) => chapter),
    insertions
  );
  const { metrics, terminals, longestPath } = validateProposedGraph(proposedGraph, {
    startId: 1,
    expectedTerminals,
    baseline,
    insertions,
    strictIds: new Set(expansionIds)
  });

  return {
    chapters: loaded.chapters.map(({ chapter }) => chapter),
    proposedGraph,
    metrics,
    terminals,
    longestPath
  };
}

module.exports = {
  loadExpansionPackage,
  validateExpansionPackage,
  buildProposedGraph,
  validateProposedGraph,
  assertChapterShape,
  assertNormalizedText
};

if (require.main === module) {
  const packagePath = process.argv[2]
    || path.join(__dirname, 'expansions', 'package.json');
  try {
    // eslint-disable-next-line global-require
    const { chapters: baseline } = require('../narrativeData');
    const loaded = loadExpansionPackage(packagePath);
    const { metrics, longestPath } = validateExpansionPackage(loaded, {
      baseline,
      expectedTerminals: [4, 5, 14, 20, 21]
    });
    console.log(
      `OK: ${metrics.chapterCount} chapters, ${metrics.choiceCount} choices, ` +
      `${metrics.terminalCount} terminals, longest path ${metrics.longestPathEdges} edges ` +
      `(${longestPath.join(' > ')})`
    );
  } catch (error) {
    console.error(`CONTENT VALIDATION FAILED: ${error.message}`);
    process.exitCode = 1;
  }
}