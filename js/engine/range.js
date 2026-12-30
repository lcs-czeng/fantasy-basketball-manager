// The range of results around a projection, fitted to 6,872 games from weeks 1-10 of 2026-27
// (check it with: node tools/spread.mjs). Results average about a point under the projection
// and lean toward occasional big games, so the curve is a skewed one (Wilson-Hilferty form).
const BIAS = -.9, SKEW = .5;
export const spread = mean => 4.1 + .15 * mean;

function phi(z) {
  const t = 1 / (1 + .3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-z * z / 2);
  return z < 0 ? (1 - y) / 2 : (1 + y) / 2;
}

// z is a standard normal draw. sd and bias shrink for a game already under way.
export function sample(mean, z, sd = spread(mean), bias = BIAS) {
  const b = 1 + SKEW * z / 6 - SKEW * SKEW / 36;
  return mean + bias + sd * (2 / SKEW) * (b * b * b - 1);
}

export function chanceAbove(x, mean, sd = spread(mean), bias = BIAS) {
  if (sd <= 0) return mean > x ? 1 : 0;
  const w = 1 + SKEW * (x - mean - bias) / sd / 2;
  if (w <= 0) return 1;
  return 1 - phi(6 / SKEW * (Math.cbrt(w) - 1 + SKEW * SKEW / 36));
}
export { BIAS };
