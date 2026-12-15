/**
 * The signal-baseline lesson from the walkthrough plan (chapter 1).
 *
 * Contract: readings are numbers; return the median and flag readings more than
 * 2× the median away from it. Empty input returns nulls.
 */

export const lesson = {
  id: 'lesson-signal-baseline',
  chapterId: 1,
  title: 'Signal baseline: steady vs noisy',
  description:
    'Given a stream of readings, return the median and flag readings that sit outside the normal band.',
  objectives: [
    'Compute a robust baseline',
    'Explain an outlier rule',
    'Handle empty input'
  ],
  hints: [
    'Start with the middle value.',
    "Decide what 'outside' means before coding.",
    'Test the empty array.'
  ],
  practiceLanguage: 'javascript',
  referenceLanguage: 'javascript',
  practiceStarter: `// Signal baseline: return the median and flag outliers outside 2x the median.
function solution(readings) {
  if (readings.length === 0) return { median: null, outliers: [] };
  const sorted = [...readings].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const outliers = readings.filter((r) => Math.abs(r - median) > 2 * median);
  return { median, outliers };
}`,
  referenceCode: `// Reference: same contract, written to be read rather than short.
function solution(readings) {
  // Empty input has no median and no outliers.
  if (readings.length === 0) {
    return { median: null, outliers: [] };
  }

  const sorted = [...readings].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  let median;
  if (sorted.length % 2 === 1) {
    median = sorted[middle];
  } else {
    median = (sorted[middle - 1] + sorted[middle]) / 2;
  }

  // The band is symmetric around the median: more than 2x the median away.
  const outliers = readings.filter((reading) => Math.abs(reading - median) > 2 * median);

  return { median, outliers };
}`,
  tests: [
    {
      name: 'empty input',
      code: `assert.deepEqual(solution([]), { median: null, outliers: [] });`
    },
    {
      name: 'odd count',
      code: `assert.deepEqual(solution([3, 1, 2]), { median: 2, outliers: [] });`
    },
    {
      name: 'outliers flagged',
      code: `assert.deepEqual(solution([1, 2, 3, 100]), { median: 2.5, outliers: [100] });`
    }
  ]
};
