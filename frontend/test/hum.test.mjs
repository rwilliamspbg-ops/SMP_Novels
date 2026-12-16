import test from 'node:test';
import assert from 'node:assert/strict';

import { humPath } from '../src/scene/hum.mjs';

test('humPath spans the requested progress', () => {
  const full = humPath({ width: 400, height: 100, progress: 1 });
  const quarter = humPath({ width: 400, height: 100, progress: 0.25 });

  assert.ok(full.startsWith('M0 '));
  assert.match(full, /L400(?:\.0+)? /);
  assert.ok(!quarter.match(/L400(?:\.0+)? /));
  assert.ok(quarter.length < full.length);
});

test('humPath is deterministic and responds to energy', () => {
  const a = humPath({ width: 300, height: 80, progress: 0.8, energy: 0.2, seed: 1 });
  const b = humPath({ width: 300, height: 80, progress: 0.8, energy: 0.2, seed: 1 });
  const loud = humPath({ width: 300, height: 80, progress: 0.8, energy: 1, seed: 1 });

  assert.equal(a, b);
  assert.notEqual(a, loud);
});

test('humPath clamps invalid values', () => {
  const clamped = humPath({ width: 200, height: 60, progress: 5, energy: -3 });
  assert.match(clamped, /L200(?:\.0+)? /);
});
