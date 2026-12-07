'use strict';

const {
  loadNarrativeGraph,
  getNarrativeManifest,
  resetNarrativeGraphCache
} = require('./narrative-loader');

function collectIds(graph) {
  return Object.keys(graph)
    .map(Number)
    .filter((id) => Number.isInteger(id))
    .sort((a, b) => a - b);
}

function findCycles(graph, ids) {
  const color = new Map();
  const stack = [];
  const cycles = [];

  function visit(id) {
    color.set(id, 1);
    stack.push(id);
    for (const choice of graph[id].choices) {
      const next = choice.nextChapter;
      if (!graph[next]) continue;
      if (color.get(next) === 1) {
        cycles.push([...stack.slice(stack.indexOf(next)), next]);
      } else if (!color.has(next)) {
        visit(next);
      }
    }
    stack.pop();
    color.set(id, 2);
  }

  for (const id of ids) {
    if (!color.has(id)) visit(id);
  }
  return cycles;
}

function analyzeGraph(graph, startId = 1) {
  const ids = collectIds(graph);
  const reachable = new Set();
  const queue = [startId];

  while (queue.length > 0) {
    const id = queue.shift();
    if (reachable.has(id) || !graph[id]) continue;
    reachable.add(id);
    for (const choice of graph[id].choices) queue.push(choice.nextChapter);
  }

  const unreachable = ids.filter((id) => !reachable.has(id));
  const dangling = [];
  for (const id of ids) {
    for (const choice of graph[id].choices) {
      if (!graph[choice.nextChapter]) dangling.push(`${id} -> ${choice.nextChapter}`);
    }
  }

  const terminals = ids.filter((id) => graph[id].choices.length === 0);
  const cycles = findCycles(graph, ids);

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
      if (!graph[choice.nextChapter]) continue;
      const sub = longest(choice.nextChapter);
      if (sub.edges + 1 > best.edges) best = { edges: sub.edges + 1, nodes: [id, ...sub.nodes] };
    }
    memo.set(id, best);
    return best;
  }
  const longestPath = graph[startId] ? longest(startId) : { edges: -1, nodes: [] };

  return { ids, reachable, unreachable, dangling, terminals, cycles, longestPath };
}

function main() {
  resetNarrativeGraphCache();
  const result = loadNarrativeGraph();
  const manifest = getNarrativeManifest();
  const analysis = analyzeGraph(result.graph, 1);
  const flag = process.env.EXPANSIONS_ENABLED;
  const sourceLabel = manifest.source === 'expanded'
    ? `expanded${flag === undefined ? ' (default)' : ` (EXPANSIONS_ENABLED=${flag})`}`
    : `baseline (opt-out${flag === undefined ? '; unset now expands' : `, EXPANSIONS_ENABLED=${flag}`})`;
  const choiceCount = analysis.ids.reduce((total, id) => total + result.graph[id].choices.length, 0);

  console.log('--- Narrative Audit ---');
  console.log(`Source: ${sourceLabel}`);
  console.log(`Chapters: ${analysis.ids.length}`);
  console.log(`Choices: ${choiceCount}`);
  console.log(`Terminals (${analysis.terminals.length}): ${analysis.terminals.join(', ')}`);
  console.log(`Reachable from 1: ${analysis.reachable.size}/${analysis.ids.length}`);
  console.log(`Unreachable chapters: ${analysis.unreachable.length > 0 ? analysis.unreachable.join(', ') : 'none'}`);
  console.log(`Dangling edges: ${analysis.dangling.length > 0 ? analysis.dangling.join('; ') : 'none'}`);
  console.log(`Cycles: ${analysis.cycles.length > 0 ? analysis.cycles.map((cycle) => cycle.join(' > ')).join('; ') : 'none'}`);
  console.log(`Longest path: ${analysis.longestPath.edges} edges (${analysis.longestPath.nodes.length} chapters)`);
  console.log(analysis.longestPath.nodes.join(' > '));

  const problems = analysis.unreachable.length > 0
    || analysis.dangling.length > 0
    || analysis.cycles.length > 0;
  if (problems) {
    console.error('Narrative audit found problems.');
    process.exitCode = 1;
  }
}

main();