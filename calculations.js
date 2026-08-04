(function attachYeastCalculations(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.YeastCalculations = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function buildYeastCalculations() {
  'use strict';

  const CONSTANTS = Object.freeze({
    BBL_TO_HL: 1.17348,
    ML_PER_HL: 100000,
    ML_PER_BBL: 1.17348 * 100000,
    HL_TO_BBL: 1 / 1.17348,
    GAL_PER_BBL: 31,
    ML_PER_GAL: 3785.411784,
    GRAMS_PER_LB: 453.59,
    PUMP_GAL_PER_REV: 0.038,
    HEMOCYTOMETER_SQUARE_ML: 0.000004,
  });

  const PITCH_RATE_TABLE = Object.freeze([
    { plato: 7, Ale: 1000000, Lager: 1250000, HAZY: 900000 },
    { plato: 8, Ale: 1000000, Lager: 1250000, HAZY: 900000 },
    { plato: 9, Ale: 1000000, Lager: 1250000, HAZY: 900000 },
    { plato: 10, Ale: 1000000, Lager: 1250000, HAZY: 900000 },
    { plato: 11, Ale: 1000000, Lager: 1250000, HAZY: 900000 },
    { plato: 12, Ale: 1000000, Lager: 1250000, HAZY: 900000 },
    { plato: 13, Ale: 1000000, Lager: 1250000, HAZY: 900000 },
    { plato: 14, Ale: 1000000, Lager: 1250000, HAZY: 900000 },
    { plato: 15, Ale: 1000000, Lager: 1250000, HAZY: 900000 },
    { plato: 16, Ale: 1000000, Lager: 1250000, HAZY: 900000 },
    { plato: 17, Ale: 1071428.571, Lager: 1428571.429, HAZY: 964285.7143 },
    { plato: 18, Ale: 1071428.571, Lager: 1785714.286, HAZY: 964285.7143 },
    { plato: 19, Ale: 2142857.143, Lager: 2380952.381, HAZY: 1928571.429 },
    { plato: 20, Ale: 1500000, Lager: 2500000, HAZY: 1350000 },
    { plato: 21, Ale: 1500000, Lager: 2500000, HAZY: 1350000 },
    { plato: 22, Ale: 1500000, Lager: 2500000, HAZY: 1350000 },
    { plato: 23, Ale: 1500000, Lager: 2500000, HAZY: 1350000 },
    { plato: 24, Ale: 1500000, Lager: 2500000, HAZY: 1350000 },
    { plato: 25, Ale: 1500000, Lager: 2500000, HAZY: 1350000 },
    { plato: 26, Ale: 1500000, Lager: 2500000, HAZY: 1350000 },
    { plato: 27, Ale: 1500000, Lager: 2500000, HAZY: 1350000 },
    { plato: 28, Ale: 1500000, Lager: 2500000, HAZY: 1350000 },
    { plato: 29, Ale: 1500000, Lager: 2500000, HAZY: 1350000 },
    { plato: 30, Ale: 1500000, Lager: 2500000, HAZY: 1350000 },
  ]);

  function number(value, label, { min = -Infinity, max = Infinity, allowZero = false } = {}) {
    const n = Number(typeof value === 'string' ? value.trim() : value);
    if (!Number.isFinite(n)) throw new Error(`${label} must be a number. Scientific notation such as 1.5e9 is accepted.`);
    if (allowZero ? n < min : n <= min) throw new Error(`${label} must be greater than ${min}.`);
    if (n > max) throw new Error(`${label} must be ${max} or less.`);
    return n;
  }

  function percent(value, label, { allowZero = false } = {}) {
    return number(value, label, { min: 0, max: 100, allowZero });
  }

  function yeastType(value) {
    const normalized = String(value || '').trim().toUpperCase();
    const map = { ALE: 'Ale', LAGER: 'Lager', HAZY: 'HAZY' };
    if (!map[normalized]) throw new Error('Yeast type must be Ale, Lager, or HAZY.');
    return map[normalized];
  }

  function lookupPitchRate(platoInput, yeastInput) {
    const plato = number(platoInput, 'Starting gravity', { min: 0 });
    const type = yeastType(yeastInput);
    let row = null;
    for (const candidate of PITCH_RATE_TABLE) {
      if (candidate.plato <= plato) row = candidate;
      else break;
    }
    if (!row) throw new Error('Starting gravity must be at least 7 °P for the workbook pitch-rate table.');
    return { rate: row[type], tablePlato: row.plato, yeastType: type };
  }

  function hemocytometerEvaluation({ totalCells, deadCells = 0, dilutionFactor, squaresCounted, squareVolumeMl = CONSTANTS.HEMOCYTOMETER_SQUARE_ML }) {
    const total = number(totalCells, 'Total cells counted', { min: 0 });
    const dead = number(deadCells, 'Dead/dyed cells counted', { min: 0, allowZero: true });
    const dilution = number(dilutionFactor, 'Dilution factor', { min: 0 });
    const squares = number(squaresCounted, 'Squares counted', { min: 0 });
    const squareMl = number(squareVolumeMl, 'Hemocytometer square volume', { min: 0 });
    if (dead > total) throw new Error('Dead/dyed cells cannot exceed total cells counted.');
    const viability = (total - dead) / total;
    const totalConcentration = total * dilution / (squareMl * squares);
    const viableConcentration = totalConcentration * viability;
    return { viability, totalConcentration, viableConcentration, viableCellsPerLb: viableConcentration * CONSTANTS.GRAMS_PER_LB };
  }

  function requiredCells({ wortVolumeBbl, gravityPlato, yeast, lowViabilityPct = null, applyLegacyCompensation = false }) {
    const volumeBbl = number(wortVolumeBbl, 'Wort volume', { min: 0 });
    const plato = number(gravityPlato, 'Wort gravity', { min: 0 });
    const lookup = lookupPitchRate(plato, yeast);
    const base = volumeBbl * CONSTANTS.ML_PER_BBL * plato * lookup.rate;
    let factor = 1;
    if (applyLegacyCompensation && lowViabilityPct !== null) {
      const viabilityPct = percent(lowViabilityPct, 'Viability');
      if (viabilityPct < 95) factor = 95 / viabilityPct;
    }
    return { baseRequiredCells: base, requiredCells: base * factor, compensationFactor: factor, pitchRate: lookup.rate, lookupPlato: lookup.tablePlato };
  }

  function volumeConversions(volumeMl) {
    return { ml: volumeMl, liters: volumeMl / 1000, hl: volumeMl / CONSTANTS.ML_PER_HL, bbl: volumeMl / CONSTANTS.ML_PER_BBL, gallons: volumeMl / CONSTANTS.ML_PER_GAL, halfBblBrinks: volumeMl / CONSTANTS.ML_PER_BBL * 2 };
  }

  function calculatePitchSize({ viabilityPct, concentrationCellsMl, yeast, wortVolumeBbl, gravityPlato, applyLegacyCompensation = true }) {
    const viability = percent(viabilityPct, 'Viability') / 100;
    const concentration = number(concentrationCellsMl, 'Cell concentration', { min: 0 });
    const viableConcentration = concentration * viability;
    const viableCellsPerLb = viableConcentration * CONSTANTS.GRAMS_PER_LB;
    const needs = requiredCells({ wortVolumeBbl, gravityPlato, yeast, lowViabilityPct: viabilityPct, applyLegacyCompensation });
    return { viability, totalConcentration: concentration, viableConcentration, viableCellsPerLb, ...needs, biologicalMassLb: needs.requiredCells / viableCellsPerLb, biologicalVolume: volumeConversions(needs.requiredCells / viableConcentration) };
  }

  function calculateCropEvaluator({ totalCells, deadCells, dilutionFactor = 200, squaresCounted = 5, yeast, wortVolumeBbl, gravityPlato, applyLegacyCompensation = true, pumpRevs = 0 }) {
    const count = hemocytometerEvaluation({ totalCells, deadCells, dilutionFactor, squaresCounted });
    const needs = requiredCells({ wortVolumeBbl, gravityPlato, yeast, lowViabilityPct: count.viability * 100, applyLegacyCompensation });
    const requiredVolumeMl = needs.requiredCells / count.viableConcentration;
    const revs = number(pumpRevs, 'Pump revolutions', { min: 0, allowZero: true });
    const harvestedMl = revs * CONSTANTS.PUMP_GAL_PER_REV * CONSTANTS.ML_PER_GAL;
    const harvestedHealthyCells = harvestedMl * count.viableConcentration;
    return { ...count, ...needs, requiredMassLb: needs.requiredCells / count.viableCellsPerLb, requiredVolume: volumeConversions(requiredVolumeMl), harvestedVolume: volumeConversions(harvestedMl), harvestedHealthyCells, harvestedHealthyMassLb: harvestedHealthyCells / count.viableCellsPerLb };
  }

  function calculateFvCellCounter(input) {
    return calculateCropEvaluator({ dilutionFactor: 10, squaresCounted: 25, deadCells: 0, ...input });
  }

  function calculateSlurryTopUp({ existingVolumeBbl, existingConcentrationCellsMl, existingViabilityPct, totalCells, deadCells, dilutionFactor = 200, squaresCounted = 5, pumpRevs, tankCapacityBbl = 7.5 }) {
    const existingVolume = number(existingVolumeBbl, 'Existing slurry volume', { min: 0, allowZero: true });
    const existingConcentration = number(existingConcentrationCellsMl, 'Existing cell concentration', { min: 0 });
    const existingViability = percent(existingViabilityPct, 'Existing viability') / 100;
    const capacity = number(tankCapacityBbl, 'Tank capacity', { min: 0 });
    if (existingVolume > capacity) throw new Error('Existing volume exceeds tank capacity.');
    const count = hemocytometerEvaluation({ totalCells, deadCells, dilutionFactor, squaresCounted });
    const revs = number(pumpRevs, 'Pump revolutions', { min: 0, allowZero: true });
    const freeVolumeBbl = capacity - existingVolume;
    const maximumPumpRevs = Math.floor(freeVolumeBbl * CONSTANTS.GAL_PER_BBL / CONSTANTS.PUMP_GAL_PER_REV);
    const addedVolumeMl = revs * CONSTANTS.PUMP_GAL_PER_REV * CONSTANTS.ML_PER_GAL;
    const addedVolumeBbl = volumeConversions(addedVolumeMl).bbl;
    const existingVolumeMl = existingVolume * CONSTANTS.ML_PER_BBL;
    const existingTotalCells = existingVolumeMl * existingConcentration;
    const existingViableCells = existingTotalCells * existingViability;
    const addedTotalCells = addedVolumeMl * count.totalConcentration;
    const addedViableCells = addedVolumeMl * count.viableConcentration;
    const totalCellsAfter = existingTotalCells + addedTotalCells;
    const viableCellsAfter = existingViableCells + addedViableCells;
    const newTotalVolumeMl = existingVolumeMl + addedVolumeMl;
    return { ...count, capacityBbl: capacity, freeVolumeBbl, maximumPumpRevs, exceedsCapacity: revs > maximumPumpRevs, addedVolume: volumeConversions(addedVolumeMl), newTotalVolumeBbl: existingVolume + addedVolumeBbl, addedViableCells, addedHealthyMassLb: addedViableCells / count.viableCellsPerLb, blendedTotalConcentration: newTotalVolumeMl > 0 ? totalCellsAfter / newTotalVolumeMl : 0, blendedViableConcentration: newTotalVolumeMl > 0 ? viableCellsAfter / newTotalVolumeMl : 0, blendedViability: totalCellsAfter > 0 ? viableCellsAfter / totalCellsAfter : 0 };
  }

  function calculateBrinkBlend({ yeast, wortVolumeBbl, gravityPlato, brinkCapacityBbl = 0.5, brink1UsePct, brink1ViabilityPct, brink1ConcentrationCellsMl, brink2UsePct, brink2ViabilityPct, brink2ConcentrationCellsMl }) {
    const capacity = number(brinkCapacityBbl, 'Brink capacity', { min: 0 });
    const b1Use = percent(brink1UsePct, 'Brink 1 use', { allowZero: true }) / 100;
    const b2Use = percent(brink2UsePct, 'Brink 2 use', { allowZero: true }) / 100;
    const b1Viability = percent(brink1ViabilityPct, 'Brink 1 viability') / 100;
    const b2Viability = percent(brink2ViabilityPct, 'Brink 2 viability') / 100;
    const b1Conc = number(brink1ConcentrationCellsMl, 'Brink 1 concentration', { min: 0 });
    const b2Conc = number(brink2ConcentrationCellsMl, 'Brink 2 concentration', { min: 0 });
    const b1VolumeMl = capacity * b1Use * CONSTANTS.ML_PER_BBL;
    const b2VolumeMl = capacity * b2Use * CONSTANTS.ML_PER_BBL;
    const b1Cells = b1VolumeMl * b1Conc * b1Viability;
    const b2Cells = b2VolumeMl * b2Conc * b2Viability;
    const totalVolumeMl = b1VolumeMl + b2VolumeMl;
    const totalViableCells = b1Cells + b2Cells;
    const blendedViableConcentration = totalVolumeMl > 0 ? totalViableCells / totalVolumeMl : 0;
    const needs = requiredCells({ wortVolumeBbl, gravityPlato, yeast });
    const requiredBlendVolumeMl = blendedViableConcentration > 0 ? needs.requiredCells / blendedViableConcentration : Infinity;
    return { ...needs, totalPitchedVolume: volumeConversions(totalVolumeMl), totalViableCells, blendedViableConcentration, pitchFraction: needs.requiredCells > 0 ? totalViableCells / needs.requiredCells : 0, requiredBlendVolume: volumeConversions(requiredBlendVolumeMl), additionalBlendVolume: volumeConversions(Math.max(0, requiredBlendVolumeMl - totalVolumeMl)) };
  }

  return Object.freeze({ CONSTANTS, lookupPitchRate, hemocytometerEvaluation, calculatePitchSize, calculateCropEvaluator, calculateFvCellCounter, calculateSlurryTopUp, calculateBrinkBlend });
}));
