'use strict';

/**
 * Narrative graph loader with an opt-out expansion feature flag.
 *
 * The live graph is the six-chapter baseline in `narrativeData.js` plus the
 * staged expansion package (chapters 7-21). Expansions are enabled by
 * default; only explicit falsey values (`0`, `false`, `no`, `off`, or an
 * empty string) opt out. When enabled, the package is loaded and validated
 * (schema, additive insertions, reachability, cycles, terminals, longest
 * path) and composed onto a clone of the baseline. The baseline object is
 * never mutated.
 */

const path = require('node:path');

const { chapters: baseline } = require('./narrativeData');
const { loadExpansionPackage, validateExpansionPackage } = require('./content/validateNarrative');

const EXPANSION_PACKAGE = path.join(__dirname, 'content', 'expansions', 'package.json');
const FALSEY_VALUES = new Set(['0', 'false', 'no', 'off', '']);

function expansionsEnabled(env = process.env) {
  if (env.EXPANSIONS_ENABLED === undefined || env.EXPANSIONS_ENABLED === null) return true;
  return !FALSEY_VALUES.has(String(env.EXPANSIONS_ENABLED).toLowerCase());
}

function countChoices(graph) {
  return Object.values(graph).reduce((total, chapter) => total + chapter.choices.length, 0);
}

function buildNarrativeGraph(options = {}) {
  const enabled = options.enabled ?? expansionsEnabled();
  const packagePath = path.resolve(options.packagePath || EXPANSION_PACKAGE);
  const baselineGraph = options.baseline || baseline;
  const expectedTerminals = options.expectedTerminals || [4, 5, 14, 20, 21];

  if (!enabled) {
    return {
      graph: baselineGraph,
      source: 'baseline',
      enabled: false,
      metrics: {
        chapterCount: Object.keys(baselineGraph).length,
        choiceCount: countChoices(baselineGraph)
      }
    };
  }

  const loaded = loadExpansionPackage(packagePath);
  const { proposedGraph, metrics, terminals, longestPath } = validateExpansionPackage(
    loaded,
    { baseline: baselineGraph, expectedTerminals }
  );

  return {
    graph: proposedGraph,
    source: 'expanded',
    enabled: true,
    metrics: {
      ...metrics,
      terminals,
      longestPath,
      package: path.relative(process.cwd(), packagePath).split(path.sep).join('/')
    }
  };
}

let cache = null;

function loadNarrativeGraph() {
  const enabled = expansionsEnabled();
  if (cache && cache.enabled === enabled) return cache.value;

  const value = buildNarrativeGraph({ enabled });
  cache = { enabled, value };
  return value;
}

function resetNarrativeGraphCache() {
  cache = null;
}

function getNarrativeChapter(id) {
  if (id === undefined || id === null) return null;
  return loadNarrativeGraph().graph[String(id)] || null;
}

function getAllNarrativeChapters() {
  return loadNarrativeGraph().graph;
}

function getNarrativeManifest() {
  const { graph, source, metrics } = loadNarrativeGraph();
  const ids = Object.keys(graph)
    .map(Number)
    .filter(Number.isInteger)
    .sort((a, b) => a - b);
  const baselineIds = Object.keys(baseline)
    .map(Number)
    .filter(Number.isInteger);
  const baselineMaxId = baselineIds.length > 0 ? Math.max(...baselineIds) : 0;
  const expansionIds = ids.filter((id) => id > baselineMaxId);

  return {
    source,
    enabled: source === 'expanded',
    chapterCount: ids.length,
    choiceCount: countChoices(graph),
    baselineChapterCount: Object.keys(baseline).length,
    expansion: source === 'expanded'
      ? {
        chapters: expansionIds,
        addedChoices: countChoices(graph) - countChoices(baseline),
        terminals: metrics.terminals,
        longestPath: metrics.longestPath,
        package: metrics.package || 'src/content/expansions/package.json'
      }
      : null
  };
}

module.exports = {
  EXPANSION_PACKAGE,
  buildNarrativeGraph,
  expansionsEnabled,
  getAllNarrativeChapters,
  getNarrativeChapter,
  getNarrativeManifest,
  loadNarrativeGraph,
  resetNarrativeGraphCache
};