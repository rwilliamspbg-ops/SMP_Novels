/**
 * Generate the persistent "hum" trace: a slow waveform whose visible length
 * tracks reading progress and whose amplitude tracks chapter energy.
 */

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function humPath({
  width = 800,
  height = 120,
  progress = 1,
  energy = 0.5,
  seed = 0,
  step = 4
} = {}) {
  const w = Math.max(1, Number(width) || 800);
  const h = Math.max(1, Number(height) || 120);
  const p = clamp(Number.isFinite(Number(progress)) ? Number(progress) : 1, 0, 1);
  const e = clamp(Number.isFinite(Number(energy)) ? Number(energy) : 0.5, 0, 1);
  const s = Number.isFinite(Number(seed)) ? Number(seed) : 0;
  const visible = Math.max(1, Math.floor(w * p));
  const cycles = 5;
  const baseline = h * 0.5;

  let d = `M0 ${baseline.toFixed(2)}`;
  for (let x = 0; x <= visible; x += step) {
    const t = x / w;
    const envelope = Math.sin(Math.PI * Math.min(1, t * 1.15));
    const wave = Math.sin((x / w) * Math.PI * 2 * cycles + s) * (4 + e * 12);
    const y = baseline + wave * envelope * (0.35 + e * 0.65);
    d += ` L${x.toFixed(2)} ${y.toFixed(2)}`;
  }

  return d;
}
