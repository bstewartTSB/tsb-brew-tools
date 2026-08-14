const test = require('node:test');
const assert = require('node:assert/strict');
const {
  CONSTANTS,
  DEFAULT_SAMPLE_DIFFERENCE_LIMIT_PCT,
  calculateRepitchAnalysis,
  calculateRepitchDose,
} = require('../calculations.js');

const close = (actual, expected, tolerance = 1e-9) => assert.ok(
  Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
  `${actual} != ${expected}`,
);

test('repitch duplicate-sample acceptance defaults to 18 percent', () => {
  assert.equal(DEFAULT_SAMPLE_DIFFERENCE_LIMIT_PCT, 18);
  const r = calculateRepitchAnalysis({
    requiredPitchCells: 8e14,
    actualVolumeBbl: 60,
    actualInitialPitchLb: 30,
    sample1CellsMl: 2e8,
    sample2CellsMl: 2.35e8,
    growthTargetMultiplier: 2.5,
    gapReplacePct: 50,
  });
  assert.ok(r.sampleDifferencePct > 15 && r.sampleDifferencePct < 18);
  assert.equal(r.samplesAcceptable, true);
  assert.equal(r.sampleDifferenceLimitPct, 18);
});

test('repitch duplicate-sample acceptance honors a configured stricter limit', () => {
  const r = calculateRepitchAnalysis({
    requiredPitchCells: 8e14,
    actualVolumeBbl: 60,
    actualInitialPitchLb: 30,
    sample1CellsMl: 2e8,
    sample2CellsMl: 2.35e8,
    growthTargetMultiplier: 2.5,
    gapReplacePct: 50,
    sampleDifferenceLimitPct: 15,
  });
  assert.ok(r.sampleDifferencePct > 15);
  assert.equal(r.samplesAcceptable, false);
});

test('same unchanged repitch source uses the empirical observed cells-per-pound conversion', () => {
  const r = calculateRepitchDose({
    selectedAddedCells: 2e14,
    method: 'same',
    observed24hCellsPerInitialLb: 5e13,
  });
  close(r.recommendedRepitchLb, 4);
  close(r.projectedAddedCells, 2e14);
  assert.equal(r.compensationFactor, 1);
});

test('altered repitch source uses concentration, viability, 95-percent upsize, and BigBoi correction', () => {
  const selected = 1e14;
  const viableCellsPerLb = 1.5e9 * 0.8 * CONSTANTS.GRAMS_PER_LB;
  const compensation = 95 / 80;
  const unadjusted = selected * compensation / viableCellsPerLb;
  const r = calculateRepitchDose({
    selectedAddedCells: selected,
    method: 'different',
    repitchConcentrationCellsMl: '1.5e9',
    repitchViabilityPct: 80,
    repitchSource: 'bigboi',
    applyLegacyCompensation: true,
    pitchWeightCorrectionFactor: 0.775,
  });
  close(r.viableCellsPerLb, viableCellsPerLb);
  close(r.compensationFactor, compensation);
  close(r.unadjustedRepitchLb, unadjusted);
  close(r.recommendedRepitchLb, unadjusted * 0.775);
  close(r.projectedAddedCells, r.recommendedRepitchLb * viableCellsPerLb);
});
