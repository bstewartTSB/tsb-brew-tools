const test = require('node:test');
const assert = require('node:assert/strict');
const {
  CONSTANTS,
  calculateBrinkBlend,
  calculateCropEvaluator,
  calculatePitchSize,
  calculateSlurryTopUp,
  hemocytometerEvaluation,
  lookupPitchRate,
} = require('../calculations.js');

const close = (actual, expected, tolerance = 1e-9) => assert.ok(
  Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
  `${actual} != ${expected}`,
);

test('pitch-rate lookup supports all yeast categories and high gravity', () => {
  assert.equal(lookupPitchRate(12.3, 'Ale').rate, 1000000);
  assert.equal(lookupPitchRate(12.3, 'HAZY').rate, 900000);
  close(lookupPitchRate(17, 'Lager').rate, 1428571.429);
  assert.equal(lookupPitchRate(24, 'Lager').rate, 2500000);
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

test('pitch size accepts scientific notation and returns corrected pounds per batch', () => {
  const r = calculatePitchSize({ viabilityPct: 66, concentrationCellsMl: '1.5e9', yeast: 'Ale', wortVolumeBbl: 66, gravityPlato: 12.3, applyLegacyCompensation: true });
  close(r.viableConcentration, 0.99e9);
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
