const test = require('node:test');
const assert = require('node:assert/strict');
const {
  CONSTANTS,
  calculateBrinkBlend,
  calculateCropEvaluator,
  calculatePitchSize,
  calculateRepitchAnalysis,
  calculateSlurryTopUp,
  hemocytometerEvaluation,
  lookupPitchRate,
} = require('../calculations.js');

const close = (actual, expected, tolerance = 1e-9) => assert.ok(
  Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
  `${actual} != ${expected}`,
);

test('pitch-rate lookup supports all yeast categories and endpoint extrapolation', () => {
  assert.equal(lookupPitchRate(12.3, 'Ale').rate, 1000000);
  assert.equal(lookupPitchRate(12.3, 'HAZY').rate, 900000);
  close(lookupPitchRate(17, 'Lager').rate, 1428571.429);
  assert.equal(lookupPitchRate(24, 'Lager').rate, 2500000);
  assert.equal(lookupPitchRate(5, 'Ale').rate, 1000000);
  assert.equal(lookupPitchRate(5, 'Ale').tablePlato, 7);
  assert.equal(lookupPitchRate(35, 'Lager').rate, 2500000);
  assert.equal(lookupPitchRate(35, 'Lager').tablePlato, 30);
});

test('hemocytometer math matches the workbook count method', () => {
  const r = hemocytometerEvaluation({ totalCells: 139, deadCells: 31, dilutionFactor: 200, squaresCounted: 5 });
  close(r.viability, 108 / 139);
  close(r.totalConcentration, 1.39e9);
  close(r.viableConcentration, 1.08e9);
});

test('wort volume uses the correct bbl-to-mL conversion', () => {
  close(CONSTANTS.ML_PER_BBL, 117348);
  const r = calculateCropEvaluator({ totalCells: 139, deadCells: 31, dilutionFactor: 200, squaresCounted: 5, yeast: 'Ale', wortVolumeBbl: 34, gravityPlato: 10, applyLegacyCompensation: false, pumpRevs: 1000 });
  close(r.baseRequiredCells, 34 * 117348 * 10 * 1e6);
});

test('pitch size accepts scientific notation and returns viable cells per pound', () => {
  const r = calculatePitchSize({ viabilityPct: 66, concentrationCellsMl: '1.5e9', yeast: 'Ale', wortVolumeBbl: 66, gravityPlato: 12.3, applyLegacyCompensation: true });
  close(r.viableConcentration, 0.99e9);
  close(r.viableCellsPerLb, 0.99e9 * 453.59);
  close(r.unadjustedMassLb, r.requiredCells / (0.99e9 * 453.59));
  close(r.biologicalMassLb, r.unadjustedMassLb * 0.775);
  assert.ok(r.biologicalMassLb > 0);
});

test('95-percent viability compensation remains enabled when requested', () => {
  const compensated = calculatePitchSize({ viabilityPct: 66, concentrationCellsMl: '1.5E9', yeast: 'Ale', wortVolumeBbl: 66, gravityPlato: 12.3, applyLegacyCompensation: true });
  const uncompensated = calculatePitchSize({ viabilityPct: 66, concentrationCellsMl: '1.5E9', yeast: 'Ale', wortVolumeBbl: 66, gravityPlato: 12.3, applyLegacyCompensation: false });
  close(compensated.compensationFactor, 95 / 66);
  close(compensated.biologicalMassLb / uncompensated.biologicalMassLb, 95 / 66);
});

test('pitch weight correction defaults to 77.5 percent and can be overridden', () => {
  const defaulted = calculatePitchSize({ viabilityPct: 66, concentrationCellsMl: '1.5e9', yeast: 'Ale', wortVolumeBbl: 66, gravityPlato: 12.3, applyLegacyCompensation: true });
  close(defaulted.pitchWeightCorrectionFactor, 0.775);
  close(defaulted.correctedMassLb, defaulted.unadjustedMassLb * 0.775);
  const custom = calculatePitchSize({ viabilityPct: 66, concentrationCellsMl: '1.5E9', yeast: 'Ale', wortVolumeBbl: 66, gravityPlato: 12.3, applyLegacyCompensation: true, pitchWeightCorrectionFactor: 0.8 });
  close(custom.correctedMassLb, custom.unadjustedMassLb * 0.8);
});

test('slurry top-up calculates total volume and blended viability', () => {
  const r = calculateSlurryTopUp({ existingVolumeBbl: 2, existingConcentrationCellsMl: '1.7e9', existingViabilityPct: 86, totalCells: 148, deadCells: 51, dilutionFactor: 200, squaresCounted: 5, pumpRevs: 1000, tankCapacityBbl: 7.5 });
  close(r.addedVolume.gallons, 38);
  close(r.newTotalVolumeBbl, 2 + r.addedVolume.bbl);
  assert.equal(r.exceedsCapacity, false);
  assert.ok(r.blendedViableConcentration > 0);
});

test('brink blend weights concentration by actual volume', () => {
  const r = calculateBrinkBlend({ yeast: 'Ale', wortVolumeBbl: 30, gravityPlato: 15, brinkCapacityBbl: 0.5, brink1UsePct: 100, brink1ViabilityPct: 85, brink1ConcentrationCellsMl: '1.3e9', brink2UsePct: 100, brink2ViabilityPct: 84, brink2ConcentrationCellsMl: '1.1E9' });
  const expected = ((1.3e9 * .85) + (1.1e9 * .84)) / 2;
  close(r.blendedViableConcentration, expected);
  close(r.totalViableCells, expected * CONSTANTS.ML_PER_BBL);
});

test('repitch analysis averages duplicate samples and applies only the selected fraction of the gap', () => {
  const requiredPitchCells = 8e14;
  const actualVolumeBbl = 60;
  const actualInitialPitchLb = 30;
  const sample1 = 2e8;
  const sample2 = 2.1e8;
  const average = 2.05e8;
  const measured = average * actualVolumeBbl * CONSTANTS.ML_PER_BBL;
  const target = requiredPitchCells * 2.5;
  const fullGap = Math.max(0, target - measured);
  const cellsPerInitialLb = measured / actualInitialPitchLb;
  const r = calculateRepitchAnalysis({
    requiredPitchCells,
    actualVolumeBbl,
    actualInitialPitchLb,
    sample1CellsMl: sample1,
    sample2CellsMl: sample2,
    growthTargetMultiplier: 2.5,
    gapReplacePct: 50,
    estimatedInitialCells: 7.6e14,
  });
  close(r.averageCellsMl, average);
  close(r.measured24hCells, measured);
  close(r.target24hCells, target);
  close(r.fullGapCells, fullGap);
  close(r.observed24hCellsPerInitialLb, cellsPerInitialLb);
  close(r.fullGapEquivalentLb, fullGap / cellsPerInitialLb);
  close(r.recommendedRepitchLb, (fullGap / cellsPerInitialLb) * 0.5);
  close(r.remainingGrowthGapCells, fullGap * 0.5);
  assert.equal(r.samplesAcceptable, true);
});

test('repitch recommendation is withheld when duplicate 24-hour samples differ by more than 10 percent', () => {
  const r = calculateRepitchAnalysis({
    requiredPitchCells: 8e14,
    actualVolumeBbl: 60,
    actualInitialPitchLb: 30,
    sample1CellsMl: 2e8,
    sample2CellsMl: 2.5e8,
    growthTargetMultiplier: 2.5,
    gapReplacePct: 50,
  });
  assert.ok(r.sampleDifferencePct > 10);
  assert.equal(r.samplesAcceptable, false);
  assert.equal(r.recommendedRepitchLb, null);
  assert.ok(r.calculatedRepitchLb >= 0);
});
