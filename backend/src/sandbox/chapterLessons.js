'use strict';

/**
 * Chapter-linked coding lessons for the expansion arc (chapters 7-21).
 *
 * The narrative JSON points at these lessons with `lessonId`; the catalog
 * below is the source of truth for the reference, starter, checks, and hints.
 * Keeping the code here (instead of embedding it in every chapter file) means
 * one lesson can be referenced by the story console and the Sandbox catalog
 * without duplicating the exercise in the narrative package.
 */

const chapterLessons = {
  chapter7_null_triage: {
    id: 'chapter7_null_triage',
    kind: 'story',
    chapterId: 7,
    title: 'Null-sink triage: live, shadow, and stale frames',
    description: 'Classify the frames in the shadow pool before the next collection cycle. Live frames belong to the running Core, shadow frames are the earlier run, and stale frames have outlived their lease.',
    difficulty: 'intermediate',
    tags: ['javascript', 'frames', 'memory', 'null-sink', 'chapter-7'],
    objectives: [
      'Return the ids of live frames and shadow frames separately.',
      'Classify a frame as stale when its age exceeds the lease.',
      'Give stale frames precedence over ownership.',
      'Report the total number of frames examined.'
    ],
    referenceLanguage: 'javascript',
    referenceCode: `function solution(frames, now, leaseMs = 5000) {
  const live = [];
  const shadow = [];
  const stale = [];

  for (const frame of frames) {
    if (now - frame.timestamp > leaseMs) {
      stale.push(frame.id);
    } else if (frame.owner === 'shadow') {
      shadow.push(frame.id);
    } else {
      live.push(frame.id);
    }
  }

  return { live, shadow, stale };
}`,
    practiceLanguage: 'javascript',
    practiceStarter: `function solution(frames, now, leaseMs = 5000) {
  const live = [];
  const shadow = [];
  const stale = [];

  for (const frame of frames) {
    // TODO: classify the frame. A frame older than leaseMs is stale; otherwise
    // route it by owner: 'shadow' goes to shadow, everything else goes to live.
    if (frame.owner === 'shadow') {
      shadow.push(frame.id);
    } else {
      live.push(frame.id);
    }
  }

  return { live, shadow, stale };
}`,
    tests: [
      {
        name: 'Splits live and shadow frames by owner',
        code: `const result = solution([{id:'a',owner:'live',timestamp:100},{id:'b',owner:'shadow',timestamp:200}], 1000, 5000); assert.deepEqual(result.live, ['a']); assert.deepEqual(result.shadow, ['b']); assert.deepEqual(result.stale, []);`
      },
      {
        name: 'Marks frames past the lease as stale',
        code: `const result = solution([{id:'old',owner:'live',timestamp:0},{id:'new',owner:'shadow',timestamp:4000}], 6000, 5000); assert.deepEqual(result.stale, ['old']); assert.deepEqual(result.shadow, ['new']);`
      },
      {
        name: 'Gives stale frames precedence over owner',
        code: `const result = solution([{id:'dead-shadow',owner:'shadow',timestamp:0}], 10000, 5000); assert.deepEqual(result.stale, ['dead-shadow']); assert.deepEqual(result.shadow, []); assert.deepEqual(result.live, []);`
      },
      {
        name: 'Handles an empty frame set',
        code: `const result = solution([], 1000, 5000); assert.deepEqual(result, { live: [], shadow: [], stale: [] });`
      }
    ],
    hints: [
      'Walk the frames once and compare now - frame.timestamp with leaseMs.',
      'Check staleness before ownership so an expired shadow frame is not counted as shadow.',
      'Push frame.id into the matching array and return all three arrays in one object.'
    ]
  },

  chapter8_frozen_loop: {
    id: 'chapter8_frozen_loop',
    kind: 'story',
    chapterId: 8,
    title: 'Frozen loop: tell a stalled shadow from a converging one',
    description: 'The Mirror Layer votes in a loop. Classify the recent votes by freshness and by how many distinct voters are taking part, and return a verdict: frozen, loop, or converging.',
    difficulty: 'foundation',
    tags: ['javascript', 'votes', 'freshness', 'mirror-layer', 'chapter-8'],
    objectives: [
      'Count the votes that are still inside the lease window.',
      'Count the votes older than the lease as stale.',
      'Count the distinct voters among the fresh votes.',
      'Return frozen when nothing is fresh, loop when fewer than two distinct voters are fresh, and converging otherwise.'
    ],
    referenceLanguage: 'javascript',
    referenceCode: `function solution(votes, now, leaseMs = 5000) {
  const fresh = votes.filter((vote) => now - vote.timestamp <= leaseMs);
  const stale = votes.length - fresh.length;
  const voters = new Set(fresh.map((vote) => vote.voter));

  let verdict = 'frozen';
  if (fresh.length > 0 && voters.size >= 2) verdict = 'converging';
  else if (fresh.length > 0) verdict = 'loop';

  return { fresh: fresh.length, stale, distinctVoters: voters.size, verdict };
}`,
    practiceLanguage: 'javascript',
    practiceStarter: `function solution(votes, now, leaseMs = 5000) {
  const fresh = [];
  const stale = [];

  for (const vote of votes) {
    // TODO: a vote is fresh when now - vote.timestamp is within leaseMs.
    if (now - vote.timestamp <= leaseMs) fresh.push(vote);
    else stale.push(vote);
  }

  const voters = new Set(fresh.map((vote) => vote.voter));

  return {
    fresh: fresh.length,
    stale: stale.length,
    distinctVoters: voters.size,
    verdict: 'frozen'
  };
}`,
    tests: [
      {
        name: 'Calls a mixed, multi-voter window converging',
        code: `const result = solution([{voter:'a',timestamp:1000},{voter:'b',timestamp:1200},{voter:'a',timestamp:1400}], 2000, 5000); assert.equal(result.fresh, 3); assert.equal(result.stale, 0); assert.equal(result.distinctVoters, 2); assert.equal(result.verdict, 'converging');`
      },
      {
        name: 'Calls a single-voter loop a loop',
        code: `const result = solution([{voter:'a',timestamp:1000},{voter:'a',timestamp:1200}], 2000, 5000); assert.equal(result.distinctVoters, 1); assert.equal(result.verdict, 'loop');`
      },
      {
        name: 'Calls an all-stale window frozen',
        code: `const result = solution([{voter:'a',timestamp:0},{voter:'b',timestamp:100}], 6000, 5000); assert.equal(result.fresh, 0); assert.equal(result.stale, 2); assert.equal(result.verdict, 'frozen');`
      },
      {
        name: 'Handles an empty vote list',
        code: `const result = solution([], 1000, 5000); assert.deepEqual(result, { fresh: 0, stale: 0, distinctVoters: 0, verdict: 'frozen' });`
      }
    ],
    hints: [
      'A vote is fresh when now - vote.timestamp is less than or equal to leaseMs; everything else is stale.',
      'Build a Set from the fresh voters so repeated votes by the same node count once.',
      'Start the verdict at frozen, move to loop when there are fresh votes but fewer than two distinct voters, and to converging when there are at least two.'
    ]
  },

  chapter9_frozen_quorum: {
    id: 'chapter9_frozen_quorum',
    kind: 'story',
    chapterId: 9,
    title: 'Frozen quorum: decide with the nodes that can answer',
    description: 'The shadow loop is holding nodes out of the vote. Recompute the quorum from the nodes that can still answer, and let a decision require that active quorum.',
    difficulty: 'intermediate',
    tags: ['javascript', 'consensus', 'quorum', 'fault-tolerance', 'chapter-9'],
    objectives: [
      'Compute the number of nodes that can still answer.',
      'Compute the quorum from the active count, not the full membership.',
      'Count only yes votes and require the active quorum.',
      'Return zero quorum and no decision when every node is frozen.'
    ],
    referenceLanguage: 'javascript',
    referenceCode: `function solution(n, frozen = 0) {
  const active = Math.max(0, n - frozen);
  const quorum = () => (active === 0 ? 0 : Math.floor(active / 2) + 1);
  const tally = (votes) => (Array.isArray(votes) ? votes.filter((vote) => vote === 'yes').length : 0);
  const canDecide = (votes) => active > 0 && tally(votes) >= quorum();

  return { n, frozen, active, quorum, tally, canDecide };
}`,
    practiceLanguage: 'javascript',
    practiceStarter: `function solution(n, frozen = 0) {
  const active = Math.max(0, n - frozen);

  return {
    n,
    frozen,
    active,
    quorum: () => 0,
    tally: () => 0,
    canDecide: () => false
  };
}`,
    tests: [
      {
        name: 'Computes the quorum from active nodes',
        code: `const group = solution(5, 2); assert.equal(group.active, 3); assert.equal(group.quorum(), 2); assert.equal(group.canDecide(['yes','yes','no']), true); assert.equal(group.canDecide(['yes','no','no']), false);`
      },
      {
        name: 'Ignores frozen nodes in the threshold',
        code: `const group = solution(7, 3); assert.equal(group.active, 4); assert.equal(group.quorum(), 3); assert.equal(group.canDecide(['yes','yes','yes','no']), true); assert.equal(group.canDecide(['yes','yes','no','no']), false);`
      },
      {
        name: 'Has no quorum or decision when every node is frozen',
        code: `const group = solution(4, 4); assert.equal(group.active, 0); assert.equal(group.quorum(), 0); assert.equal(group.canDecide(['yes','yes','yes','yes']), false);`
      },
      {
        name: 'Counts only yes votes and tolerates a non-array',
        code: `const group = solution(3, 1); assert.equal(group.tally(['yes','no','yes']), 2); assert.equal(group.tally(null), 0); assert.equal(group.canDecide(['no','no']), false);`
      }
    ],
    hints: [
      'Start with active = max(0, n - frozen); the quorum is floor(active / 2) + 1.',
      'Guard the active === 0 case so the group has no quorum and cannot decide.',
      'canDecide should require active > 0 and compare the yes tally with the current quorum.'
    ]
  },

  chapter11_evidence_ledger: {
    id: 'chapter11_evidence_ledger',
    kind: 'story',
    chapterId: 11,
    title: 'Evidence ledger: dedupe records and keep their order',
    description: 'Two kinds of evidence are in the room, and the same record can arrive twice. Keep the highest-sequence version of each id, sort the ledger by sequence, and report how many duplicates were folded away.',
    difficulty: 'foundation',
    tags: ['javascript', 'data', 'ledger', 'dedupe', 'chapter-11'],
    objectives: [
      'Index records by id and keep the highest sequence for each id.',
      'Sort the surviving ledger by sequence, then by id for ties.',
      'Report the ledger count and the number of duplicates folded away.',
      'Handle an empty input without throwing.'
    ],
    referenceLanguage: 'javascript',
    referenceCode: `function solution(records) {
  const byId = new Map();

  for (const record of records) {
    const existing = byId.get(record.id);
    if (!existing || record.sequence > existing.sequence) {
      byId.set(record.id, record);
    }
  }

  const ledger = [...byId.values()].sort((a, b) =>
    a.sequence - b.sequence || a.id.localeCompare(b.id)
  );

  return { ledger, count: ledger.length, duplicates: records.length - ledger.length };
}`,
    practiceLanguage: 'javascript',
    practiceStarter: `function solution(records) {
  const byId = new Map();

  return {
    ledger: [],
    count: 0,
    duplicates: 0
  };
}`,
    tests: [
      {
        name: 'Keeps the highest sequence for each id',
        code: `const result = solution([{id:'a',sequence:1},{id:'a',sequence:3},{id:'b',sequence:2}]); assert.equal(result.count, 2); assert.equal(result.ledger[0].id, 'b'); assert.equal(result.ledger[1].id, 'a'); assert.equal(result.ledger[1].sequence, 3); assert.equal(result.duplicates, 1);`
      },
      {
        name: 'Sorts the ledger by sequence',
        code: `const result = solution([{id:'c',sequence:3},{id:'a',sequence:1},{id:'b',sequence:2}]); assert.deepEqual(result.ledger.map((record) => record.id), ['a','b','c']);`
      },
      {
        name: 'Breaks sequence ties by id',
        code: `const result = solution([{id:'b',sequence:2},{id:'a',sequence:2},{id:'c',sequence:1}]); assert.deepEqual(result.ledger.map((record) => record.id), ['c','a','b']);`
      },
      {
        name: 'Handles an empty ledger',
        code: `const result = solution([]); assert.deepEqual(result, { ledger: [], count: 0, duplicates: 0 });`
      }
    ],
    hints: [
      'Use a Map keyed by record.id; replace the entry only when the new sequence is greater.',
      'Copy the map values into an array and sort by sequence, using id as a deterministic tie-breaker.',
      'The duplicate count is the number of input records minus the number of unique ids.'
    ]
  },

  chapter12_pattern_check: {
    id: 'chapter12_pattern_check',
    kind: 'story',
    chapterId: 12,
    title: 'Pattern check: find the shortest repeating unit',
    description: 'The pattern is understood, not solved. Test possible frame lengths from one upward and return the shortest unit that reproduces the whole sequence.',
    difficulty: 'intermediate',
    tags: ['javascript', 'strings', 'arrays', 'pattern', 'chapter-12'],
    objectives: [
      'Try candidate unit sizes from 1 up to the sequence length.',
      'Reject sizes that do not divide the sequence evenly.',
      'Verify that the unit reproduces every position.',
      'Return the full sequence when no smaller unit repeats.'
    ],
    referenceLanguage: 'javascript',
    referenceCode: `function solution(frames) {
  const length = frames.length;

  for (let size = 1; size <= length; size += 1) {
    if (length % size !== 0) continue;

    const unit = frames.slice(0, size);
    let matches = true;

    for (let index = size; index < length; index += 1) {
      if (frames[index] !== unit[index % size]) {
        matches = false;
        break;
      }
    }

    if (matches) return unit;
  }

  return frames.slice();
}`,
    practiceLanguage: 'javascript',
    practiceStarter: `function solution(frames) {
  return frames.slice();
}`,
    tests: [
      {
        name: 'Finds a two-frame repeating unit',
        code: `assert.deepEqual(solution([1,2,1,2,1,2]), [1,2]);`
      },
      {
        name: 'Finds a three-frame repeating unit',
        code: `assert.deepEqual(solution(['a','b','c','a','b','c']), ['a','b','c']);`
      },
      {
        name: 'Returns the full sequence when it does not repeat',
        code: `assert.deepEqual(solution([1,2,3]), [1,2,3]);`
      },
      {
        name: 'Handles a single frame and an empty sequence',
        code: `assert.deepEqual(solution([9]), [9]); assert.deepEqual(solution([]), []);`
      }
    ],
    hints: [
      'A repeating unit must divide the sequence length; skip sizes that do not.',
      'For each candidate, compare every position against unit[index % size].',
      'Return the first size that matches, which is the shortest repeating unit.'
    ]
  },

  chapter13_frame_sequence: {
    id: 'chapter13_frame_sequence',
    kind: 'story',
    chapterId: 13,
    title: 'Frame sequence: accept monotone frames, reject repeats',
    description: 'The next frame carries a sequence number. Accept frames in strict increasing order, count the stale duplicates, and return the accepted ids.',
    difficulty: 'intermediate',
    tags: ['javascript', 'frames', 'sequence', 'validation', 'chapter-13'],
    objectives: [
      'Accept a frame only when its sequence is greater than the last accepted sequence.',
      'Reject equal or older sequences as stale duplicates.',
      'Return the accepted ids and the rejected count.',
      'Handle an empty frame list.'
    ],
    referenceLanguage: 'javascript',
    referenceCode: `function solution(frames) {
  const accepted = [];
  let lastSequence = -Infinity;
  let rejected = 0;

  for (const frame of frames) {
    if (frame.sequence > lastSequence) {
      accepted.push(frame.id);
      lastSequence = frame.sequence;
    } else {
      rejected += 1;
    }
  }

  return { accepted, rejected };
}`,
    practiceLanguage: 'javascript',
    practiceStarter: `function solution(frames) {
  return { accepted: frames.map((frame) => frame.id), rejected: 0 };
}`,
    tests: [
      {
        name: 'Accepts strictly increasing sequences',
        code: `const result = solution([{id:'a',sequence:1},{id:'b',sequence:2},{id:'c',sequence:3}]); assert.deepEqual(result.accepted, ['a','b','c']); assert.equal(result.rejected, 0);`
      },
      {
        name: 'Rejects out-of-order and repeated sequences',
        code: `const result = solution([{id:'a',sequence:1},{id:'b',sequence:3},{id:'c',sequence:2},{id:'d',sequence:3}]); assert.deepEqual(result.accepted, ['a','b']); assert.equal(result.rejected, 2);`
      },
      {
        name: 'Rejects a frame equal to the last sequence',
        code: `const result = solution([{id:'a',sequence:5},{id:'b',sequence:5}]); assert.deepEqual(result.accepted, ['a']); assert.equal(result.rejected, 1);`
      },
      {
        name: 'Handles an empty frame list',
        code: `const result = solution([]); assert.deepEqual(result, { accepted: [], rejected: 0 });`
      }
    ],
    hints: [
      'Keep lastSequence starting below any valid sequence, such as -Infinity.',
      'Accept only when frame.sequence is strictly greater than lastSequence, then update it.',
      'Increment a rejected counter for every frame that fails the strict check.'
    ]
  },

  chapter14_quorum_reconciliation: {
    id: 'chapter14_quorum_reconciliation',
    kind: 'story',
    chapterId: 14,
    title: 'Quorum reconciliation: merge partial vote lists',
    description: 'The living nodes sent partial vote lists. Merge them into one tally, count each voter once, and decide whether the merged roster reaches quorum.',
    difficulty: 'advanced',
    tags: ['javascript', 'consensus', 'quorum', 'merge', 'chapter-14'],
    objectives: [
      'Count each voter once even when their vote appears in several lists.',
      'Ignore votes from voters who are not in the roster.',
      'Compute the quorum as floor(n / 2) + 1 for the roster size.',
      'Report yes, no, quorum, and whether the merged vote decides.'
    ],
    referenceLanguage: 'javascript',
    referenceCode: `function solution(voters, lists) {
  const tally = new Map();

  for (const list of lists) {
    for (const vote of list) {
      if (!voters.has(vote.voter)) continue;
      if (tally.has(vote.voter)) continue;
      tally.set(vote.voter, vote.value);
    }
  }

  const yes = [...tally.values()].filter((value) => value === 'yes').length;
  const no = tally.size - yes;
  const quorum = Math.floor(voters.size / 2) + 1;

  return { yes, no, quorum, decided: yes >= quorum };
}`,
    practiceLanguage: 'javascript',
    practiceStarter: `function solution(voters, lists) {
  return { yes: 0, no: 0, quorum: 0, decided: false };
}`,
    tests: [
      {
        name: 'Counts each voter once across partial lists',
        code: `const voters = new Map([['a', true],['b', true],['c', true],['d', true]]); const result = solution(voters, [[{voter:'a',value:'yes'},{voter:'b',value:'no'}],[{voter:'b',value:'yes'},{voter:'c',value:'yes'}]]); assert.equal(result.yes, 2); assert.equal(result.no, 1); assert.equal(result.quorum, 3); assert.equal(result.decided, false);`
      },
      {
        name: 'Decides when the merged votes reach quorum',
        code: `const voters = new Map([['a', true],['b', true],['c', true]]); const result = solution(voters, [[{voter:'a',value:'yes'}],[{voter:'b',value:'yes'},{voter:'c',value:'yes'}]]); assert.equal(result.yes, 3); assert.equal(result.quorum, 2); assert.equal(result.decided, true);`
      },
      {
        name: 'Ignores unknown voters',
        code: `const voters = new Map([['a', true],['b', true]]); const result = solution(voters, [[{voter:'ghost',value:'yes'},{voter:'a',value:'yes'}]]); assert.equal(result.yes, 1); assert.equal(result.no, 0); assert.equal(result.quorum, 2); assert.equal(result.decided, false);`
      },
      {
        name: 'Handles empty lists and an empty roster',
        code: `const result = solution(new Map(), []); assert.deepEqual(result, { yes: 0, no: 0, quorum: 1, decided: false });`
      }
    ],
    hints: [
      'Use a Map keyed by voter; the first vote you see for a voter is the one that counts.',
      'Check voters.has(vote.voter) before recording, and tally.has(voter) before overwriting.',
      'Quorum is floor(voters.size / 2) + 1; decided is yes >= quorum.'
    ]
  },

  chapter15_ring_drain: {
    id: 'chapter15_ring_drain',
    kind: 'story',
    chapterId: 15,
    title: 'Ring drain: consume in order and recycle slots',
    description: 'The Echo drains the descriptor ring after the witness statement. Push values, drain them in submission order, and make room again for the next frame.',
    difficulty: 'intermediate',
    tags: ['javascript', 'ring-buffer', 'queues', 'descriptors', 'chapter-15'],
    objectives: [
      'Push values until the ring is full, then reject further pushes.',
      'Drain values in submission order, including after wrap-around.',
      'Reset the ring size to zero so the next frame can reuse the slots.',
      'Handle draining an empty ring.'
    ],
    referenceLanguage: 'javascript',
    referenceCode: `function solution(capacity) {
  const slots = new Array(capacity).fill(null);
  let head = 0;
  let size = 0;

  return {
    push(value) {
      if (size === capacity) return false;
      slots[(head + size) % capacity] = value;
      size += 1;
      return true;
    },
    drain() {
      const drained = [];
      while (size > 0) {
        drained.push(slots[head]);
        slots[head] = null;
        head = (head + 1) % capacity;
        size -= 1;
      }
      return drained;
    },
    get size() {
      return size;
    }
  };
}`,
    practiceLanguage: 'javascript',
    practiceStarter: `function solution(capacity) {
  const slots = new Array(capacity).fill(null);
  let head = 0;
  let size = 0;

  return {
    push(value) {
      return true;
    },
    drain() {
      return [];
    },
    get size() {
      return size;
    }
  };
}`,
    tests: [
      {
        name: 'Drains values in submission order',
        code: `const ring = solution(4); assert.equal(ring.push('a'), true); assert.equal(ring.push('b'), true); assert.deepEqual(ring.drain(), ['a','b']); assert.equal(ring.size, 0);`
      },
      {
        name: 'Rejects pushes when the ring is full',
        code: `const ring = solution(2); assert.equal(ring.push('a'), true); assert.equal(ring.push('b'), true); assert.equal(ring.push('c'), false); assert.equal(ring.size, 2);`
      },
      {
        name: 'Drains across a wrap-around in order',
        code: `const ring = solution(3); ring.push('a'); ring.push('b'); ring.push('c'); assert.deepEqual(ring.drain(), ['a','b','c']); ring.push('d'); ring.push('e'); assert.deepEqual(ring.drain(), ['d','e']);`
      },
      {
        name: 'Allows reuse after a full drain',
        code: `const ring = solution(2); ring.push('a'); ring.push('b'); assert.deepEqual(ring.drain(), ['a','b']); assert.equal(ring.push('c'), true); assert.deepEqual(ring.drain(), ['c']);`
      },
      {
        name: 'Drains an empty ring to an empty array',
        code: `const ring = solution(2); assert.deepEqual(ring.drain(), []); assert.equal(ring.size, 0);`
      }
    ],
    hints: [
      'Use head as the read index and size as the number of stored values; write at (head + size) % capacity.',
      'Drain while size > 0, copy slots[head], clear the slot, advance head with modulo, and decrement size.',
      'The ring is reusable after a full drain because head and size return to their starting relationship.'
    ]
  },

  chapter16_correction_window: {
    id: 'chapter16_correction_window',
    kind: 'story',
    chapterId: 16,
    title: 'Correction window: append a fix without rewriting history',
    description: 'An append-only ledger can only gain entries. Apply a correction when it names a record that exists and carries a sequence greater than the ledger’s latest, and reject it otherwise with a reason.',
    difficulty: 'intermediate',
    tags: ['javascript', 'ledger', 'append-only', 'correction', 'chapter-16'],
    objectives: [
      'Find the highest sequence already in the ledger.',
      'Check that the correction names a record that is present.',
      'Reject a correction whose sequence is not greater than the latest.',
      'Append the correction without mutating the input ledger, and report why a correction was rejected.'
    ],
    referenceLanguage: 'javascript',
    referenceCode: `function solution(ledger, correction) {
  const maxSequence = ledger.reduce((max, entry) => Math.max(max, entry.sequence), 0);
  const targetExists = ledger.some((entry) => entry.id === correction.corrects);

  if (!targetExists) {
    return { ledger, applied: false, reason: 'unknown-target' };
  }

  if (correction.sequence <= maxSequence) {
    return { ledger, applied: false, reason: 'stale-sequence' };
  }

  return { ledger: [...ledger, correction], applied: true, reason: 'appended' };
}`,
    practiceLanguage: 'javascript',
    practiceStarter: `function solution(ledger, correction) {
  // TODO: reject a correction that names a record not in the ledger.
  // TODO: reject a correction whose sequence is not greater than the latest sequence.
  // TODO: otherwise append the correction and return the new ledger.

  return { ledger, applied: false, reason: 'not-applied' };
}`,
    tests: [
      {
        name: 'Appends a correction that names an existing record',
        code: `const ledger = [{id:'r1',sequence:1}]; const result = solution(ledger, {id:'r1-fix',sequence:2,corrects:'r1'}); assert.equal(result.applied, true); assert.equal(result.reason, 'appended'); assert.equal(result.ledger.length, 2); assert.equal(result.ledger[1].id, 'r1-fix');`
      },
      {
        name: 'Rejects a correction that is not newer than the latest entry',
        code: `const ledger = [{id:'r1',sequence:1},{id:'r2',sequence:3}]; const result = solution(ledger, {id:'r2-fix',sequence:3,corrects:'r2'}); assert.equal(result.applied, false); assert.equal(result.reason, 'stale-sequence'); assert.equal(result.ledger.length, 2);`
      },
      {
        name: 'Rejects a correction that names a missing record',
        code: `const ledger = [{id:'r1',sequence:1}]; const result = solution(ledger, {id:'ghost-fix',sequence:9,corrects:'nope'}); assert.equal(result.applied, false); assert.equal(result.reason, 'unknown-target'); assert.equal(result.ledger.length, 1);`
      },
      {
        name: 'Checks the target before the sequence',
        code: `const ledger = [{id:'r1',sequence:5}]; const result = solution(ledger, {id:'bad',sequence:1,corrects:'missing'}); assert.equal(result.reason, 'unknown-target');`
      },
      {
        name: 'Does not mutate the input ledger when it rejects',
        code: `const ledger = [{id:'r1',sequence:1}]; const snapshot = ledger.slice(); const result = solution(ledger, {id:'r1-fix',sequence:1,corrects:'r1'}); assert.equal(result.applied, false); assert.deepEqual(ledger, snapshot);`
      }
    ],
    hints: [
      'The latest sequence is the maximum of entry.sequence; start at 0 so an empty ledger has no newer correction.',
      'Check the target id first, then the sequence, so a bad target reports unknown-target even when the sequence is low.',
      'Build the new ledger with a spread instead of push so the input array stays untouched.'
    ]
  },

  chapter17_unregistered_voters: {
    id: 'chapter17_unregistered_voters',
    kind: 'story',
    chapterId: 17,
    title: 'Unregistered voters: quarantine the unknown, keep the newest vote',
    description: 'Split votes into accepted voters from the roster and quarantined voters who are not on it, keeping only the highest-sequence vote for each known voter.',
    difficulty: 'intermediate',
    tags: ['javascript', 'votes', 'validation', 'roster', 'chapter-17'],
    objectives: [
      'Put every vote from a voter that is not on the roster into the quarantine set.',
      'For each known voter, keep only the vote with the highest sequence.',
      'Sort the accepted votes by voter and return both lists with their counts.',
      'Handle empty input without throwing.'
    ],
    referenceLanguage: 'javascript',
    referenceCode: `function solution(voters, votes) {
  const known = new Set(voters);
  const best = new Map();
  const quarantined = new Set();

  for (const vote of votes) {
    if (!known.has(vote.voter)) {
      quarantined.add(vote.voter);
      continue;
    }
    const current = best.get(vote.voter);
    if (!current || vote.sequence > current.sequence) best.set(vote.voter, vote);
  }

  const accepted = [...best.entries()]
    .map(([voter, vote]) => ({ voter, value: vote.value }))
    .sort((a, b) => a.voter.localeCompare(b.voter));

  return {
    accepted,
    quarantined: [...quarantined].sort(),
    acceptedCount: accepted.length,
    quarantinedCount: quarantined.size
  };
}`,
    practiceLanguage: 'javascript',
    practiceStarter: `function solution(voters, votes) {
  const known = new Set(voters);
  const accepted = [];
  const quarantined = new Set();

  for (const vote of votes) {
    // TODO: quarantine votes from voters that are not on the roster.
    // TODO: keep only the highest-sequence vote for each known voter.
  }

  return {
    accepted,
    quarantined: [...quarantined].sort(),
    acceptedCount: accepted.length,
    quarantinedCount: quarantined.size
  };
}`,
    tests: [
      {
        name: 'Quarantines an unknown voter and keeps the known vote',
        code: `const result = solution(['a','b'], [{voter:'a',value:'yes',sequence:1},{voter:'ghost',value:'yes',sequence:2}]); assert.deepEqual(result.accepted, [{voter:'a',value:'yes'}]); assert.deepEqual(result.quarantined, ['ghost']); assert.equal(result.acceptedCount, 1); assert.equal(result.quarantinedCount, 1);`
      },
      {
        name: 'Keeps only the highest-sequence vote per known voter',
        code: `const result = solution(['a'], [{voter:'a',value:'no',sequence:1},{voter:'a',value:'yes',sequence:3}]); assert.deepEqual(result.accepted, [{voter:'a',value:'yes'}]); assert.equal(result.acceptedCount, 1);`
      },
      {
        name: 'Returns empty lists when every voter is unknown',
        code: `const result = solution(['a'], [{voter:'ghost',value:'yes',sequence:1}]); assert.deepEqual(result.accepted, []); assert.deepEqual(result.quarantined, ['ghost']); assert.equal(result.acceptedCount, 0);`
      },
      {
        name: 'Handles empty input',
        code: `const result = solution([], []); assert.deepEqual(result, { accepted: [], quarantined: [], acceptedCount: 0, quarantinedCount: 0 });`
      },
      {
        name: 'Sorts accepted votes by voter',
        code: `const result = solution(['c','a','b'], [{voter:'c',value:'yes',sequence:1},{voter:'a',value:'no',sequence:1},{voter:'b',value:'yes',sequence:1}]); assert.deepEqual(result.accepted.map((vote) => vote.voter), ['a','b','c']);`
      }
    ],
    hints: [
      'Build a Set from the roster once, then check known.has(vote.voter) before anything else.',
      'Keep a Map keyed by voter and replace the entry only when the new sequence is greater; ties keep the first vote.',
      'Return quarantined as a sorted array of voter ids, and derive both counts from the lists you return.'
    ]
  },

  chapter18_backpressure: {
    id: 'chapter18_backpressure',
    kind: 'story',
    chapterId: 18,
    title: 'Backpressure: refuse to drop when the ring is full',
    description: 'Implement a fixed-capacity queue where a full ring rejects the producer with a backpressure signal instead of dropping the frame, and drains in submission order.',
    difficulty: 'intermediate',
    tags: ['javascript', 'queue', 'backpressure', 'ring-buffer', 'chapter-18'],
    objectives: [
      'Accept a push while the queue has room and report accepted.',
      'Reject a push when full with reason backpressure and count it, never as dropped.',
      'Drain values in submission order, including after wrap-around.',
      'Report the current size, the backpressure count, and a dropped count of zero.'
    ],
    referenceLanguage: 'javascript',
    referenceCode: `function solution(capacity) {
  const slots = new Array(capacity).fill(null);
  let head = 0;
  let size = 0;
  let backpressured = 0;

  return {
    push(item) {
      if (size === capacity) {
        backpressured += 1;
        return { accepted: false, reason: 'backpressure' };
      }
      slots[(head + size) % capacity] = item;
      size += 1;
      return { accepted: true, reason: 'accepted' };
    },
    drain() {
      const drained = [];
      while (size > 0) {
        drained.push(slots[head]);
        slots[head] = null;
        head = (head + 1) % capacity;
        size -= 1;
      }
      return drained;
    },
    get size() { return size; },
    get backpressured() { return backpressured; },
    get dropped() { return 0; }
  };
}`,
    practiceLanguage: 'javascript',
    practiceStarter: `function solution(capacity) {
  const slots = new Array(capacity).fill(null);
  let head = 0;
  let size = 0;
  let backpressured = 0;

  return {
    push(item) {
      // TODO: return { accepted: false, reason: 'backpressure' } and count it when full.
      // TODO: otherwise store the item, advance size, and return { accepted: true, reason: 'accepted' }.
      return { accepted: false, reason: 'backpressure' };
    },
    drain() {
      // TODO: remove and return values in submission order.
      return [];
    },
    get size() { return size; },
    get backpressured() { return backpressured; },
    get dropped() { return 0; }
  };
}`,
    tests: [
      {
        name: 'Accepts until full and then backpressures',
        code: `const ring = solution(2); assert.deepEqual(ring.push('a'), { accepted: true, reason: 'accepted' }); assert.deepEqual(ring.push('b'), { accepted: true, reason: 'accepted' }); assert.deepEqual(ring.push('c'), { accepted: false, reason: 'backpressure' }); assert.equal(ring.size, 2); assert.equal(ring.backpressured, 1); assert.equal(ring.dropped, 0);`
      },
      {
        name: 'Drains in submission order and reuses the space',
        code: `const ring = solution(2); ring.push('a'); ring.push('b'); assert.deepEqual(ring.drain(), ['a','b']); assert.equal(ring.size, 0); ring.push('c'); assert.deepEqual(ring.drain(), ['c']);`
      },
      {
        name: 'Recovers after a refused push once the ring drains',
        code: `const ring = solution(2); ring.push('a'); ring.push('b'); ring.push('c'); assert.equal(ring.backpressured, 1); assert.deepEqual(ring.drain(), ['a','b']); assert.equal(ring.push('c').accepted, true); assert.equal(ring.size, 1);`
      },
      {
        name: 'Drains an empty ring to an empty array',
        code: `const ring = solution(3); assert.deepEqual(ring.drain(), []); assert.equal(ring.size, 0); assert.equal(ring.backpressured, 0);`
      },
      {
        name: 'Counts every refused push and never drops',
        code: `const ring = solution(1); ring.push('a'); ring.push('b'); ring.push('c'); assert.equal(ring.backpressured, 2); assert.equal(ring.dropped, 0); assert.deepEqual(ring.drain(), ['a']);`
      }
    ],
    hints: [
      'Use head as the read index and size as the number of stored items; write at (head + size) % capacity.',
      'When full, increment backpressured and return before writing. Never increment dropped.',
      'Drain while size > 0, copy slots[head], clear the slot, advance head with modulo, and decrement size.'
    ]
  },

  chapter19_hash_chain: {
    id: 'chapter19_hash_chain',
    kind: 'story',
    chapterId: 19,
    title: 'Hash chain: verify every link and find the first break',
    description: 'Verify a chain of signed records where each link commits to the previous digest, and report the first invalid link or null when the chain is sound.',
    difficulty: 'advanced',
    tags: ['javascript', 'hash-chain', 'integrity', 'verification', 'chapter-19'],
    objectives: [
      'Recompute each expected digest from the previous digest, the id, and the payload.',
      'Compare the stored prev and digest with the recomputed values.',
      'Return the index of the first invalid link, or null when every link checks out.',
      'Handle an empty chain as valid.'
    ],
    referenceLanguage: 'javascript',
    referenceCode: `function digest(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function solution(chain) {
  let expected = 'GENESIS';
  let firstInvalid = null;

  for (let index = 0; index < chain.length; index += 1) {
    const link = chain[index];
    if (link.prev !== expected) firstInvalid = firstInvalid ?? index;
    if (link.digest !== digest(\`\${expected}|\${link.id}|\${link.payload}\`)) {
      firstInvalid = firstInvalid ?? index;
    }
    expected = link.digest;
  }

  return { valid: firstInvalid === null, firstInvalid };
}`,
    practiceLanguage: 'javascript',
    practiceStarter: `function digest(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function solution(chain) {
  let expected = 'GENESIS';
  let firstInvalid = null;

  for (let index = 0; index < chain.length; index += 1) {
    const link = chain[index];
    // TODO: check link.prev against expected and link.digest against
    // digest(expected + '|' + link.id + '|' + link.payload).
    // TODO: record the first index that fails and keep walking.
    // TODO: advance expected to link.digest after the checks.
  }

  return { valid: firstInvalid === null, firstInvalid };
}`,
    tests: [
      {
        name: 'Accepts a chain built with the same digest rule',
        code: `function digest(value) { let hash = 2166136261; for (let index = 0; index < value.length; index += 1) { hash ^= value.charCodeAt(index); hash = Math.imul(hash, 16777619); } return (hash >>> 0).toString(16).padStart(8, '0'); } function build(entries) { const chain = []; let prev = 'GENESIS'; for (const entry of entries) { const value = digest(\`\${prev}|\${entry.id}|\${entry.payload}\`); chain.push({ id: entry.id, payload: entry.payload, prev, digest: value }); prev = value; } return chain; } const result = solution(build([{id:'a',payload:'one'},{id:'b',payload:'two'}])); assert.equal(result.valid, true); assert.equal(result.firstInvalid, null);`
      },
      {
        name: 'Finds a tampered payload in the middle of the chain',
        code: `function digest(value) { let hash = 2166136261; for (let index = 0; index < value.length; index += 1) { hash ^= value.charCodeAt(index); hash = Math.imul(hash, 16777619); } return (hash >>> 0).toString(16).padStart(8, '0'); } function build(entries) { const chain = []; let prev = 'GENESIS'; for (const entry of entries) { const value = digest(\`\${prev}|\${entry.id}|\${entry.payload}\`); chain.push({ id: entry.id, payload: entry.payload, prev, digest: value }); prev = value; } return chain; } const chain = build([{id:'a',payload:'one'},{id:'b',payload:'two'},{id:'c',payload:'three'}]); chain[1].payload = 'TWO'; const result = solution(chain); assert.equal(result.valid, false); assert.equal(result.firstInvalid, 1);`
      },
      {
        name: 'Finds a broken prev link after a removed entry',
        code: `function digest(value) { let hash = 2166136261; for (let index = 0; index < value.length; index += 1) { hash ^= value.charCodeAt(index); hash = Math.imul(hash, 16777619); } return (hash >>> 0).toString(16).padStart(8, '0'); } function build(entries) { const chain = []; let prev = 'GENESIS'; for (const entry of entries) { const value = digest(\`\${prev}|\${entry.id}|\${entry.payload}\`); chain.push({ id: entry.id, payload: entry.payload, prev, digest: value }); prev = value; } return chain; } const chain = build([{id:'a',payload:'one'},{id:'b',payload:'two'}]); chain.shift(); const result = solution(chain); assert.equal(result.valid, false); assert.equal(result.firstInvalid, 0);`
      },
      {
        name: 'Handles an empty chain and a single link',
        code: `function digest(value) { let hash = 2166136261; for (let index = 0; index < value.length; index += 1) { hash ^= value.charCodeAt(index); hash = Math.imul(hash, 16777619); } return (hash >>> 0).toString(16).padStart(8, '0'); } function build(entries) { const chain = []; let prev = 'GENESIS'; for (const entry of entries) { const value = digest(\`\${prev}|\${entry.id}|\${entry.payload}\`); chain.push({ id: entry.id, payload: entry.payload, prev, digest: value }); prev = value; } return chain; } assert.deepEqual(solution([]), { valid: true, firstInvalid: null }); const one = solution(build([{id:'only',payload:'single'}])); assert.equal(one.valid, true); assert.equal(one.firstInvalid, null);`
      }
    ],
    hints: [
      'Start expected at GENESIS and advance it to each link’s stored digest after checking that link.',
      'Recompute the digest from expected, link.id, and link.payload with the same helper; compare both prev and digest.',
      'Keep the first invalid index and do not stop early, so the caller always learns where the chain breaks.'
    ]
  },

  chapter20_gap_audit: {
    id: 'chapter20_gap_audit',
    kind: 'story',
    chapterId: 20,
    title: 'Gap audit: find missing and duplicate sequence numbers',
    description: 'Audit a ledger’s sequence numbers from 1 to the maximum, report every missing number and every duplicated sequence, and say whether the ledger is complete.',
    difficulty: 'foundation',
    tags: ['javascript', 'audit', 'sequences', 'arrays', 'chapter-20'],
    objectives: [
      'Count the entries and find the maximum sequence number.',
      'Collect every number from 1 to the maximum that has no entry.',
      'Collect every sequence number that appears more than once.',
      'Return complete true only when there are no gaps and no duplicates.'
    ],
    referenceLanguage: 'javascript',
    referenceCode: `function solution(entries) {
  const count = entries.length;
  const sequences = entries.map((entry) => entry.sequence);
  const max = sequences.length > 0 ? Math.max(...sequences) : 0;

  const present = new Set(sequences);
  const missing = [];
  for (let sequence = 1; sequence <= max; sequence += 1) {
    if (!present.has(sequence)) missing.push(sequence);
  }

  const seen = new Set();
  const duplicates = [];
  for (const sequence of sequences) {
    if (seen.has(sequence) && !duplicates.includes(sequence)) duplicates.push(sequence);
    seen.add(sequence);
  }
  duplicates.sort((a, b) => a - b);

  return { count, missing, duplicates, complete: missing.length === 0 && duplicates.length === 0 };
}`,
    practiceLanguage: 'javascript',
    practiceStarter: `function solution(entries) {
  const count = entries.length;
  const sequences = entries.map((entry) => entry.sequence);
  const max = sequences.length > 0 ? Math.max(...sequences) : 0;

  // TODO: collect the numbers from 1 to max that are not present.
  // TODO: collect every sequence that appears more than once, sorted.

  return { count, missing: [], duplicates: [], complete: true };
}`,
    tests: [
      {
        name: 'Reports a complete contiguous ledger',
        code: `const result = solution([{id:'a',sequence:1},{id:'b',sequence:2},{id:'c',sequence:3},{id:'d',sequence:4},{id:'e',sequence:5}]); assert.equal(result.complete, true); assert.deepEqual(result.missing, []); assert.deepEqual(result.duplicates, []); assert.equal(result.count, 5);`
      },
      {
        name: 'Reports the missing sequence in a gapped ledger',
        code: `const result = solution([{id:'a',sequence:1},{id:'b',sequence:2},{id:'c',sequence:4}]); assert.equal(result.complete, false); assert.deepEqual(result.missing, [3]); assert.deepEqual(result.duplicates, []);`
      },
      {
        name: 'Reports duplicate sequences',
        code: `const result = solution([{id:'a',sequence:1},{id:'b',sequence:2},{id:'c',sequence:2},{id:'d',sequence:3}]); assert.equal(result.complete, false); assert.deepEqual(result.missing, []); assert.deepEqual(result.duplicates, [2]);`
      },
      {
        name: 'Handles an empty ledger',
        code: `const result = solution([]); assert.deepEqual(result, { count: 0, missing: [], duplicates: [], complete: true });`
      },
      {
        name: 'Finds gaps in unsorted input',
        code: `const result = solution([{id:'d',sequence:4},{id:'b',sequence:2},{id:'a',sequence:1}]); assert.deepEqual(result.missing, [3]); assert.equal(result.complete, false);`
      }
    ],
    hints: [
      'The maximum sequence defines the range you expect; an empty ledger has maximum 0 and is complete.',
      'Use a Set for the present sequences, then loop from 1 to max and collect what is missing.',
      'Build a second Set to detect the first repeat of each sequence, sort the duplicates, and set complete from both lists.'
    ]
  },
  chapter21_quantum_mimic_key: {
  "id": "walkthrough-chapter-21-quantum-mimic-key",
  "kind": "story",
  "chapterId": 21,
  "title": "Bit manipulation: quantum-mimic key",
  "description": "A key generator must be reproducible from a seed and still avoid the degenerate all-zero state. Run a 32-bit xorshift generator, mask every step to unsigned 32 bits, and emit fixed-width lowercase hexadecimal words.",
  "difficulty": "advanced",
  "tags": [
    "javascript",
    "bit-manipulation",
    "prng",
    "cryptography",
    "chapter-21"
  ],
  "objectives": [
    "Return a key built from fixed-width lowercase hex words.",
    "Produce the same key for the same seed and round count.",
    "Produce different keys for different seeds.",
    "Avoid the all-zero state when the seed is zero.",
    "Handle a zero round count by returning an empty key and word list."
  ],
  "referenceLanguage": "javascript",
  "referenceCode": "function xorshift32(state) {\n  let value = state >>> 0;\n  value ^= value << 13;\n  value >>>= 0;\n  value ^= value >>> 17;\n  value ^= value << 5;\n  return value >>> 0;\n}\n\nfunction solution(seed, rounds = 4) {\n  let state = Number(seed) >>> 0;\n  if (state === 0) state = 0x00000001;\n  const words = [];\n  for (let index = 0; index < rounds; index += 1) {\n    state = xorshift32(state);\n    words.push(state.toString(16).padStart(8, '0'));\n  }\n  return { key: words.join(''), words, rounds };\n}",
  "practiceLanguage": "javascript",
  "practiceStarter": "function solution(seed, rounds = 4) {\n  let state = Number(seed) >>> 0;\n  const words = [];\n\n  // TODO: replace a zero state with a nonzero seed so xorshift never stalls at zero.\n  // TODO: apply xorshift32 once per round and keep the result unsigned.\n  // TODO: format each word as eight lowercase hexadecimal characters.\n  // TODO: join the words into the key and keep the word list.\n  // TODO: return the requested round count alongside the result.\n\n  return { key: words.join(''), words, rounds };\n}",
  "tests": [
    {
      "name": "Is deterministic for a given seed and round count",
      "code": "const first = solution(42, 3); const second = solution(42, 3); assert.equal(first.key, second.key); assert.deepEqual(first.words, second.words);"
    },
    {
      "name": "Produces different keys for different seeds",
      "code": "const a = solution(1, 4); const b = solution(2, 4); assert.notEqual(a.key, b.key); assert.notEqual(JSON.stringify(a.words), JSON.stringify(b.words));"
    },
    {
      "name": "Uses eight lowercase hex characters per round",
      "code": "const result = solution(7, 2); assert.equal(result.key.length, 16); assert.equal(result.words.length, 2); for (const word of result.words) assert.ok(/^[0-9a-f]{8}$/.test(word));"
    },
    {
      "name": "Avoids an all-zero key when the seed is zero",
      "code": "const result = solution(0, 2); assert.equal(result.key, '0004202104080601'); assert.notEqual(result.key, '0000000000000000');"
    },
    {
      "name": "Returns an empty key for zero rounds",
      "code": "const result = solution(123, 0); assert.equal(result.key, ''); assert.deepEqual(result.words, []); assert.equal(result.rounds, 0);"
    }
  ],
  "hints": [
    "Mask after every shift with >>> 0 so signed intermediate values do not leak into the next step.",
    "A zero state is absorbing for xorshift; substitute a fixed nonzero seed before the first step.",
    "padStart(8, '0') keeps each word a fixed width so the key length stays predictable.",
    "Do not use Math.random; determinism comes from the seed alone."
  ]
}
};

module.exports = chapterLessons;