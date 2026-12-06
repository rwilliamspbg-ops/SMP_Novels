const { loadManuscriptData, readManifest } = require('./manuscript-data');

const TOKEN_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;

function tokenize(text) {
  return text.toLowerCase().match(TOKEN_RE) || [];
}

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

class NgramModel {
  constructor(order = 3) {
    this.order = order;
    this.contexts = new Map(); // context key -> Map(next token -> count)
    this.starts = new Map(); // first N tokens -> count
    this.vocabulary = new Set();
    this.totalTokens = 0;
    this.uniqueContexts = 0;
  }

  train(texts) {
    this.contexts.clear();
    this.starts.clear();
    this.vocabulary.clear();
    this.totalTokens = 0;
    this.uniqueContexts = 0;

    for (const text of texts) {
      const tokens = tokenize(text);
      if (tokens.length === 0) continue;

      const startKey = tokens.slice(0, this.order).join('\u0000');
      this.starts.set(startKey, (this.starts.get(startKey) || 0) + 1);

      for (let index = 0; index < tokens.length; index++) {
        const token = tokens[index];
        this.vocabulary.add(token);
        this.totalTokens++;

        if (index >= this.order) {
          const key = tokens.slice(index - this.order, index).join('\u0000');
          let counts = this.contexts.get(key);
          if (!counts) {
            counts = new Map();
            this.contexts.set(key, counts);
            this.uniqueContexts++;
          }
          counts.set(token, (counts.get(token) || 0) + 1);
        }
      }
    }

    return this.stats();
  }

  stats() {
    return {
      trained: this.totalTokens > 0,
      order: this.order,
      tokens: this.totalTokens,
      vocabulary: this.vocabulary.size,
      contexts: this.uniqueContexts,
      chapters: readManifest().chapters.length
    };
  }

  reset() {
    this.contexts.clear();
    this.starts.clear();
    this.vocabulary.clear();
    this.totalTokens = 0;
    this.uniqueContexts = 0;
    return this.stats();
  }

  pickStart(random) {
    const keys = [...this.starts.keys()];
    if (keys.length === 0) return null;
    return keys[Math.floor(random() * keys.length)].split('\u0000');
  }

  findContext(seedTokens, random) {
    if (seedTokens.length === 0) return this.pickStart(random);
    if (seedTokens.length >= this.order) return seedTokens.slice(-this.order);

    const prefix = seedTokens.join('\u0000');
    for (const key of this.contexts.keys()) {
      const parts = key.split('\u0000');
      if (parts.length !== this.order) continue;
      if (parts.slice(0, seedTokens.length).join('\u0000') === prefix) return parts;
    }
    return this.pickStart(random);
  }

  generate(seed, wordCount, random = Math.random) {
    if (this.totalTokens === 0) throw new Error('Model is not trained');

    const count = Math.max(1, Math.min(2000, Math.floor(Number(wordCount)) || 120));
    const seedTokens = tokenize(seed || '').slice(-this.order);
    let context = seedTokens.length >= this.order
      ? seedTokens.slice(-this.order)
      : this.findContext(seedTokens, random);
    if (!context) {
      return { text: seedTokens.join(' '), words: seedTokens.length, order: this.order, seed: seed || '' };
    }

    const output = seedTokens.slice();
    let guard = 0;
    while (output.length < seedTokens.length + count && guard < 10000) {
      guard++;
      const key = context.slice(-this.order).join('\u0000');
      let next = this.contexts.get(key);
      if (!next || next.size === 0) {
        if (context.length > 0) {
          context = context.slice(1);
          continue;
        }
        const start = this.pickStart(random);
        if (!start) break;
        context = start;
        continue;
      }

      const entries = [...next.entries()];
      let roll = random() * entries.reduce((sum, [, count]) => sum + count, 0);
      let chosen = entries[entries.length - 1][0];
      for (const [word, weight] of entries) {
        roll -= weight;
        if (roll <= 0) {
          chosen = word;
          break;
        }
      }

      output.push(chosen);
      context = [...context.slice(1), chosen];
    }

    return {
      text: output.join(' '),
      words: output.length,
      order: this.order,
      seed: seed || ''
    };
  }
}

const model = new NgramModel(3);
let trainedAt = null;

function train(order = 3) {
  const nextOrder = Math.max(1, Math.min(5, Math.floor(Number(order)) || 3));
  model.order = nextOrder;
  const started = Date.now();
  const result = model.train(loadManuscriptData().chapters.map((chapter) => chapter.text));
  trainedAt = new Date().toISOString();
  return { ...result, trainedAt, elapsedMs: Date.now() - started };
}

function isTrained() {
  return model.totalTokens > 0;
}

function status() {
  return { ...model.stats(), trainedAt };
}

function generate(seed, words) {
  if (!isTrained()) {
    const error = new Error('Train the model first');
    error.status = 409;
    throw error;
  }
  const random = mulberry32(hashString(`${model.order}:${seed || 'default'}`));
  return model.generate(seed, words, random);
}

function reset() {
  trainedAt = null;
  return model.reset();
}

module.exports = { train, generate, reset, status, isTrained };