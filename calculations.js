export const CONSTANTS = Object.freeze({
  BBL_TO_HL: 1.17348,
  ML_PER_HL: 100000,
  ML_PER_BBL: 1.17348 * 100000,
  HL_TO_BBL: 1 / 1.17348,
  GAL_PER_BBL: 31,
  ML_PER_GAL: 3785.411784,
  GRAMS_PER_LB: 453.59,
  PUMP_GAL_PER_REV: 0.038,
  BIGBOI_DELIVERY_FACTOR: 0.775,
  HEMOCYTOMETER_SQUARE_ML: 0.000004,
});

const PITCH_RATE_TABLE = Object.freeze([
  { plato: 7,  Ale: 1000000,       Lager: 1250000,       HAZY: 900000 },
  { plato: 8,  Ale: 1000000,       Lager: 1250000,       HAZY: 900000 },
  { plato: 9,  Ale: 1000000,       Lager: 1250000,       HAZY: 900000 },
  { plato: 10, Ale: 1000000,       Lager: 1250000,       HAZY: 900000 },
  { plato: 11, Ale: 1000000,       Lager: 1250000,       HAZY: 900000 },
  { plato: 12, Ale: 1000000,       Lager: 1250000,       HAZY: 900000 },
  { plato: 13, Ale: 1000000,       Lager: 1250000,       HAZY: 900000 },
  { plato: 14, Ale: 1000000,       Lager: 1250000,       HAZY: 900000 },
  { plato: 15, Ale: 1000000,       Lager: 1250000,       HAZY: 900000 },
  { plato: 16, Ale: 1000000,       Lager: 1250000,       HAZY: 900000 },
  { plato: 17, Ale: 1071428.571,   Lager: 1428571.429,   HAZY: 964285.7143 },
  { plato: 18, Ale: 1071428.571,   Lager: 1785714.286,   HAZY: 964285.7143 },
  { plato: 19, Ale: 2142857.143,   Lager: 2380952.381,   HAZY: 1928571.429 },
  { plato: 20, Ale: 1500000,       Lager: 2500000,       HAZY: 1350000 },
  { plato: 21, Ale: 1500000,       Lager: 2500000,       HAZY: 1350000 },
  { plato: 22, Ale: 1500000,       Lager: 2500000,       HAZY: 1350000 },
  { plato: 23, Ale: 1500000,       Lager: 2500000,       HAZY: 1350000 },
  { plato: 24, Ale: 1500000,       Lager: 2500000,       HAZY: 1350000 },
  { plato: 25, Ale: 1500000,       Lager: 2500000,       HAZY: 1350000 },
  { plato: 26, Ale: 1500000,       Lager: 2500000,       HAZY: 1350000 },
  { plato: 27, Ale: 1500000,       Lager: 2500000,       HAZY: 1350000 },
  { plato: 28, Ale: 1500000,       Lager: 2500000,       HAZY: 1350000 },
  { plato: 29, Ale: 1500000,       Lager: 2500000,       HAZY: 1350000 },
  { plato: 30, Ale: 1500000,       Lager: 2500000,       HAZY: 1350000 },
]);

function number(value, label, { min = -Infinity, max = Infinity, allowZero = false } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error(`${label} must be a number.`);
  if (allowZero ? n < min : n <= min) throw new Error(`${label} must be greater than ${min}.`);
  if (n > max) throw new Error(`${label} must be ${max} or less.`);
  return n;
}

function percent(value, label, { allowZero = false } = {}) {
  return number(value, label, { min: allowZero ? 0 : 0, max: 100, allowZero });
}

function yeastType(value) {
  const normalized = String(value || '').trim().toUpperCase();
  const map = { ALE: 'Ale', LAGER: 'Lager', HAZY: 'HAZY' };
  if (!map[normalized]) throw new Error('Yeast type must be Ale, Lager, or HAZY.');
  return map[normalized];
}

export function lookupPitchRate(platoInput, yeastInput) {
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

export function hemocytometerEvaluation({ totalCells, deadCells = 0, dilutionFactor, squaresCounted, squareVolumeMl = CONSTANTS.HEMOCYTOMETER_SQUARE_ML }) {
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

export function calculatePitchSize({ viabilityPct, concentrationCellsMl, yeast, slurrySource, wortVolumeBbl, gravityPlato, applyLegacyCompensation = true, actualPumpRevs = 0, bigBoiDeliveryFactor = CONSTANTS.BIGBOI_DELIVERY_FACTOR }) {
  const viability = percent(viabilityPct, 'Viability') / 100;
  const concentration = number(concentrationCellsMl, 'Cell concentration', { min: 0 });
  const source = String(slurrySource || '').trim().toLowerCase();
  if (!['bigboi', 'brinks'].includes(source)) throw new Error('Slurry source must be BigBoi or Brinks.');
  const pumpFactor = number(bigBoiDeliveryFactor, 'BigBoi delivery factor', { min: 0, max: 2 });
  const viableConcentration = concentration * viability;
  const viableCellsPerLb = viableConcentration * CONSTANTS.GRAMS_PER_LB;
  const needs = requiredCells({ wortVolumeBbl, gravityPlato, yeast, lowViabilityPct: viabilityPct, applyLegacyCompensation });
  const biologicalVolumeMl = needs.requiredCells / viableConcentration;
  const meteredVolumeMl = source === 'bigboi' ? biologicalVolumeMl * pumpFactor : biologicalVolumeMl;
  const volumes = volumeConversions(meteredVolumeMl);
  const targetPumpRevs = source === 'bigboi' ? Math.ceil(volumes.gallons / CONSTANTS.PUMP_GAL_PER_REV) : 0;
  const pumpMinutes = targetPumpRevs / 30;
  const koCount = Number(wortVolumeBbl) % 30 !== 0 ? Number(wortVolumeBbl) / 33 : Number(wortVolumeBbl) / 30;
  const revsPerKo = koCount > 0 ? targetPumpRevs / koCount : 0;
  const actualRevs = number(actualPumpRevs, 'Actual pump revolutions', { min: 0, allowZero: true });
  const actualCells = actualRevs * CONSTANTS.PUMP_GAL_PER_REV * CONSTANTS.ML_PER_GAL * viableConcentration;
  return { viability, viableConcentration, viableCellsPerLb, ...needs, biologicalMassLb: needs.requiredCells / viableCellsPerLb, biologicalVolume: volumeConversions(biologicalVolumeMl), meteredVolume: volumes, targetPumpRevs, pumpMinutes, koCount, revsPerKo, actualCells, actualPitchFraction: needs.requiredCells > 0 ? actualCells / needs.requiredCells : 0, recommendedHalfBblBrinks: source === 'brinks' ? volumes.halfBblBrinks : 0, source, pumpFactor };
}

export function calculateCropEvaluator({ totalCells, deadCells, dilutionFactor = 200, squaresCounted = 5, yeast, wortVolumeBbl, gravityPlato, applyLegacyCompensation = true, pumpRevs = 0 }) {
  const count = hemocytometerEvaluation({ totalCells, deadCells, dilutionFactor, squaresCounted });
  const needs = requiredCells({ wortVolumeBbl, gravityPlato, yeast, lowViabilityPct: count.viability * 100, applyLegacyCompensation });
  const requiredVolumeMl = needs.requiredCells / count.viableConcentration;
  const revs = number(pumpRevs, 'Pump revolutions', { min: 0, allowZero: true });
  const harvestedMl = revs * CONSTANTS.PUMP_GAL_PER_REV * CONSTANTS.ML_PER_GAL;
  const harvestedHealthyCells = harvestedMl * count.viableConcentration;
  return { ...count, ...needs, requiredMassLb: needs.requiredCells / count.viableCellsPerLb, requiredVolume: volumeConversions(requiredVolumeMl), harvestedVolume: volumeConversions(harvestedMl), harvestedHealthyCells, harvestedHealthyMassLb: harvestedHealthyCells / count.viableCellsPerLb };
}

export function calculateFvCellCounter(input) { return calculateCropEvaluator({ dilutionFactor: 10, squaresCounted: 25, deadCells: 0, ...input }); }

export function calculateSlurryTopUp({ existingVolumeBbl, existingConcentrationCellsMl, existingViabilityPct, totalCells, deadCells, dilutionFactor = 200, squaresCounted = 5, pumpRevs, tankCapacityBbl = 7.5 }) {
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

export function calculateBrinkBlend({ yeast, wortVolumeBbl, gravityPlato, brinkCapacityBbl = 0.5, brink1UsePct, brink1ViabilityPct, brink1ConcentrationCellsMl, brink2UsePct, brink2ViabilityPct, brink2ConcentrationCellsMl }) {
  const capacity = number(brinkCapacityBbl, 'Brink capacity', { min: 0 });
  const b1Use = percent(brink1UsePct, 'Brink 1 use', { allowZero: true }) / 100;
  const b2Use = percent(brink2UsePct, 'Brink 2 use', { allowZero: true }) / 100;
  const b1Viability = percent(brink1ViabilityPct, 'Brink 1 viability') / 100;
  const b2Viability = percent(brink2ViabilityPct, 'Brink 2 viability') / 100;
  const b1Conc = number(brink1ConcentrationCellsMl, 'Brink 1 concentration', { min: 0 });
  const b2Conc = number(brink2ConcentrationCellsMl, 'Brink 2 concentration', { min: 0 });
  const b1VolumeMl = capacity * b1Use * CONSTANTS.ML_PER_BBL;
  const b2VolumeMl = capacity * b2Use * CONSTANTS.ML_PER_BBL;
  const b1ViableConc = b1Conc * b1Viability;
  const b2ViableConc = b2Conc * b2Viability;
  const b1Cells = b1VolumeMl * b1ViableConc;
  const b2Cells = b2VolumeMl * b2ViableConc;
  const totalVolumeMl = b1VolumeMl + b2VolumeMl;
  const totalViableCells = b1Cells + b2Cells;
  const blendedViableConcentration = totalVolumeMl > 0 ? totalViableCells / totalVolumeMl : 0;
  const needs = requiredCells({ wortVolumeBbl, gravityPlato, yeast });
  const requiredBlendVolumeMl = blendedViableConcentration > 0 ? needs.requiredCells / blendedViableConcentration : 0;
  const additionalBlendVolumeMl = blendedViableConcentration > 0 ? Math.max(0, needs.requiredCells - totalViableCells) / blendedViableConcentration : 0;
  return { ...needs, brink1ViableConcentration: b1ViableConc, brink2ViableConcentration: b2ViableConc, brink1ViableCells: b1Cells, brink2ViableCells: b2Cells, totalViableCells, totalPitchedVolume: volumeConversions(totalVolumeMl), blendedViableConcentration, pitchFraction: needs.requiredCells > 0 ? totalViableCells / needs.requiredCells : 0, requiredBlendVolume: volumeConversions(requiredBlendVolumeMl), additionalBlendVolume: volumeConversions(additionalBlendVolumeMl) };
}

export function calculateDilution({ turns, targetPlato, waterPlato = 1 }) {
  const target = number(targetPlato, 'Target gravity', { min: 0 });
  const water = number(waterPlato, 'Dilution-water gravity', { min: 0, allowZero: true });
  if (Math.abs(target - water) < 1e-12) throw new Error('Target gravity must differ from dilution-water gravity.');
  const normalized = turns.map((turn, index) => ({ gravity: number(turn.gravity, `Turn ${index + 1} gravity`, { min: 0, allowZero: true }), volume: number(turn.volume, `Turn ${index + 1} volume`, { min: 0, allowZero: true }) }));
  const totalVolume = normalized.reduce((sum, t) => sum + t.volume, 0);
  if (totalVolume <= 0) throw new Error('At least one turn needs volume.');
  const extract = normalized.reduce((sum, t) => sum + t.gravity * t.volume, 0);
  const currentGravity = extract / totalVolume;
  const waterVolume = (target * totalVolume - extract) / (water - target);
  if (waterVolume < 0) return { currentGravity, totalVolume, waterVolume: 0, belowTargetBy: target - currentGravity };
  const finalVolume = totalVolume + waterVolume;
  return { currentGravity, totalVolume, waterVolume, finalVolume, finalGravity: (extract + water * waterVolume) / finalVolume, belowTargetBy: 0 };
}

export function calculateStrikeTemperature({ gristMassLb, gristTempF, strikeVolumeBbl, targetMashTempF }) {
  const gristMass = number(gristMassLb, 'Grist mass', { min: 0 });
  const gristTemp = number(gristTempF, 'Grist temperature', { min: -459.67 });
  const strikeVolume = number(strikeVolumeBbl, 'Strike volume', { min: 0 });
  const target = number(targetMashTempF, 'Target mash temperature', { min: -459.67 });
  const waterMassPerBbl = 8.3454 * 31;
  return { strikeTempF: (((0.4 * gristMass) + (strikeVolume * waterMassPerBbl)) * target - (0.4 * gristMass * gristTemp)) / (strikeVolume * waterMassPerBbl) };
}
