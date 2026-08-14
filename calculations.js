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
    DEFAULT_PITCH_WEIGHT_CORRECTION_FACTOR: 0.775,
  });

  const PITCH_WEIGHT_CORRECTION_KEY = 'tsb-pitch-weight-correction-factor';
  const SAMPLE_DIFFERENCE_LIMIT_PCT = 10;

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

  function getStoredPitchWeightCorrectionFactor() {
    try {
      if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
        const stored = globalThis.localStorage.getItem(PITCH_WEIGHT_CORRECTION_KEY);
        if (stored !== null) {
          const parsed = Number(stored);
          if (Number.isFinite(parsed) && parsed > 0 && parsed <= 2) return parsed;
        }
      }
    } catch (_) {
      // Browser storage can be unavailable in private/restricted contexts.
    }
    return CONSTANTS.DEFAULT_PITCH_WEIGHT_CORRECTION_FACTOR;
  }

  function resolvePitchWeightCorrectionFactor(value) {
    if (value === undefined || value === null || value === '') return getStoredPitchWeightCorrectionFactor();
    return number(value, 'Pitch weight correction factor', { min: 0, max: 2 });
  }

  function installMaintenanceSetting() {
    if (typeof document === 'undefined') return;
    const maintenanceCard = document.querySelector('#settings .card');
    const legacySetting = document.getElementById('legacySetting');
    if (!maintenanceCard || !legacySetting || document.getElementById('pitchWeightCorrectionSetting')) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'field';
    wrapper.style.marginTop = '14px';
    wrapper.innerHTML = `
      <label for="pitchWeightCorrectionSetting">Pitch weight correction factor (%)</label>
      <input id="pitchWeightCorrectionSetting" type="number" min="0.1" max="200" step="0.1">
      <p class="note">Applied only to the final pounds-of-yeast-per-batch result. Example: 77.5% multiplies the calculated pounds by 0.775.</p>`;

    const legacyLabel = legacySetting.closest('label');
    maintenanceCard.insertBefore(wrapper, legacyLabel || maintenanceCard.lastElementChild);

    const input = document.getElementById('pitchWeightCorrectionSetting');
    input.value = (getStoredPitchWeightCorrectionFactor() * 100).toFixed(1);
    input.addEventListener('change', () => {
      const factor = Number(input.value) / 100;
      const status = document.getElementById('settingsStatus');
      if (!Number.isFinite(factor) || factor <= 0 || factor > 2) {
        if (status) status.textContent = 'Enter a correction between 0.1% and 200%.';
        input.value = (getStoredPitchWeightCorrectionFactor() * 100).toFixed(1);
        return;
      }
      try {
        globalThis.localStorage.setItem(PITCH_WEIGHT_CORRECTION_KEY, String(factor));
      } catch (_) {
        // The calculation still uses the current value in normal browser contexts.
      }
      if (status) status.textContent = 'Saved on this device.';
      const pitchForm = document.getElementById('pitchF');
      if (pitchForm) pitchForm.dispatchEvent(new Event('submit', { cancelable: true }));
    });
  }

  function lookupPitchRate(platoInput, yeastInput) {
    const plato = number(platoInput, 'Starting gravity', { min: 0 });
    const type = yeastType(yeastInput);
    let row = PITCH_RATE_TABLE[0];
    for (const candidate of PITCH_RATE_TABLE) {
      if (candidate.plato <= plato) row = candidate;
      else break;
    }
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

  function calculatePitchSize({ viabilityPct, concentrationCellsMl, yeast, wortVolumeBbl, gravityPlato, applyLegacyCompensation = true, pitchWeightCorrectionFactor = null }) {
    const viability = percent(viabilityPct, 'Viability') / 100;
    const concentration = number(concentrationCellsMl, 'Cell concentration', { min: 0 });
    const correctionFactor = resolvePitchWeightCorrectionFactor(pitchWeightCorrectionFactor);
    const viableConcentration = concentration * viability;
    const viableCellsPerLb = viableConcentration * CONSTANTS.GRAMS_PER_LB;
    const needs = requiredCells({ wortVolumeBbl, gravityPlato, yeast, lowViabilityPct: viabilityPct, applyLegacyCompensation });
    const unadjustedMassLb = needs.requiredCells / viableCellsPerLb;
    const correctedMassLb = unadjustedMassLb * correctionFactor;
    return {
      viability,
      totalConcentration: concentration,
      viableConcentration,
      viableCellsPerLb,
      ...needs,
      pitchWeightCorrectionFactor: correctionFactor,
      unadjustedMassLb,
      correctedMassLb,
      biologicalMassLb: correctedMassLb,
      biologicalVolume: volumeConversions(needs.requiredCells / viableConcentration),
    };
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

  function calculateRepitchAnalysis({
    requiredPitchCells,
    actualVolumeBbl,
    actualInitialPitchLb,
    sample1CellsMl,
    sample2CellsMl,
    growthTargetMultiplier = 2.5,
    gapReplacePct = 50,
    estimatedInitialCells = null,
  }) {
    const required = number(requiredPitchCells, 'Required initial pitch cells', { min: 0 });
    const volumeBbl = number(actualVolumeBbl, 'Actual tank volume', { min: 0 });
    const initialLb = number(actualInitialPitchLb, 'Actual initial yeast pitch', { min: 0 });
    const sample1 = number(sample1CellsMl, '24 hour sample 1 cell count', { min: 0 });
    const sample2 = number(sample2CellsMl, '24 hour sample 2 cell count', { min: 0 });
    const growthTarget = number(growthTargetMultiplier, '24 hour growth target', { min: 1, max: 3, allowZero: true });
    if (growthTarget < 1) throw new Error('24 hour growth target must be at least 1.0×.');
    const replacePct = percent(gapReplacePct, 'Gap to replace', { allowZero: true });
    const averageCellsMl = (sample1 + sample2) / 2;
    const sampleDifferencePct = Math.abs(sample1 - sample2) / averageCellsMl * 100;
    const samplesAcceptable = sampleDifferencePct <= SAMPLE_DIFFERENCE_LIMIT_PCT;
    const tankVolumeMl = volumeBbl * CONSTANTS.ML_PER_BBL;
    const measured24hCells = averageCellsMl * tankVolumeMl;
    const observed24hCellsPerInitialLb = measured24hCells / initialLb;
    const target24hCells = required * growthTarget;
    const fullGapCells = Math.max(0, target24hCells - measured24hCells);
    const cellsAboveTarget = Math.max(0, measured24hCells - target24hCells);
    const fullGapEquivalentLb = fullGapCells / observed24hCellsPerInitialLb;
    const gapReplaceFraction = replacePct / 100;
    const selectedAddedCells = fullGapCells * gapReplaceFraction;
    const calculatedRepitchLb = fullGapEquivalentLb * gapReplaceFraction;
    const recommendedRepitchLb = samplesAcceptable ? calculatedRepitchLb : null;
    const projectedCellsAfterRepitch = measured24hCells + selectedAddedCells;
    const remainingGrowthGapCells = Math.max(0, target24hCells - projectedCellsAfterRepitch);
    const growthVsRequiredPitch = measured24hCells / required;
    const parsedEstimatedInitialCells = estimatedInitialCells === null || estimatedInitialCells === '' ? null : number(estimatedInitialCells, 'Estimated initial cells pitched', { min: 0 });
    const actualInitialVsRequired = parsedEstimatedInitialCells === null ? null : parsedEstimatedInitialCells / required;
    const observedGrowthFromActualPitch = parsedEstimatedInitialCells === null ? null : measured24hCells / parsedEstimatedInitialCells;
    return {
      sample1CellsMl: sample1,
      sample2CellsMl: sample2,
      averageCellsMl,
      sampleDifferencePct,
      samplesAcceptable,
      sampleDifferenceLimitPct: SAMPLE_DIFFERENCE_LIMIT_PCT,
      tankVolumeMl,
      measured24hCells,
      observed24hCellsPerInitialLb,
      target24hCells,
      fullGapCells,
      cellsAboveTarget,
      fullGapEquivalentLb,
      gapReplacePct: replacePct,
      gapReplaceFraction,
      selectedAddedCells,
      calculatedRepitchLb,
      recommendedRepitchLb,
      projectedCellsAfterRepitch,
      remainingGrowthGapCells,
      growthVsRequiredPitch,
      actualInitialVsRequired,
      observedGrowthFromActualPitch,
      growthTargetMultiplier: growthTarget,
    };
  }

  function sci(value) {
    return Number(value).toExponential(2).replace('e', 'E');
  }

  function pctLabel(value) {
    return `${(Number(value) * 100).toFixed(1)}%`;
  }

  function fmt(value, digits = 2) {
    return Number(value).toLocaleString('en-US', { maximumFractionDigits: digits });
  }

  function resultRow(label, value, className = '', extra = '') {
    return `<div class="r ${className}" ${extra}><span>${label}</span><b>${value}</b></div>`;
  }

  function installRepitchSection() {
    if (typeof document === 'undefined' || document.getElementById('repitch')) return;
    const settings = document.getElementById('settings');
    if (!settings) return;
    const section = document.createElement('section');
    section.className = 'tool';
    section.id = 'repitch';
    section.dataset.name = 'Repitching Calculations';
    section.innerHTML = `
      <h2>Repitching Calculations</h2>
      <div class="grid">
        <form class="card live-form" id="repitchF" novalidate>
          <div class="fields">
            <div class="field"><label for="rv">Initial slurry viability (%)</label><input id="rv" type="number" inputmode="decimal" value="66" step="any"></div>
            <div class="field"><label for="rc">Initial slurry cell concentration (cells/mL)</label><input id="rc" type="text" inputmode="decimal" value="1.5e9" placeholder="Example: 1.5e9"></div>
            <div class="field"><label for="rsource">Yeast source</label><select id="rsource"><option value="bigboi">BigBoi</option><option value="brinks">Brinks</option></select></div>
            <div class="field"><label for="ry">Yeast type</label><select id="ry"><option>Ale</option><option>Lager</option><option>HAZY</option></select></div>
            <div class="field"><label for="rvol">Actual tank volume (bbl)</label><input id="rvol" type="number" inputmode="decimal" value="66" step="any"></div>
            <div class="field"><label for="rg">Actual wort gravity (°P)</label><input id="rg" type="number" inputmode="decimal" value="12.3" step="any"></div>
            <div class="field wide"><label for="ractual">Initial yeast pitch — actual (lb)</label><input id="ractual" type="number" inputmode="decimal" value="30" step="any"></div>
            <div class="field"><label for="rs1">24 h cell count — sample 1 (cells/mL)</label><input id="rs1" type="text" inputmode="decimal" value="2.5e8" placeholder="Example: 2.5e8"></div>
            <div class="field"><label for="rs2">24 h cell count — sample 2 (cells/mL)</label><input id="rs2" type="text" inputmode="decimal" value="2.6e8" placeholder="Example: 2.6e8"></div>
            <div class="field"><label for="rgt">24 h growth target (×)</label><input id="rgt" type="number" inputmode="decimal" min="1" max="3" step="0.1" value="2.5"></div>
            <div class="field"><label for="rgr">Gap to replace (%)</label><input id="rgr" type="number" inputmode="decimal" min="0" max="100" step="5" value="50"></div>
          </div>
          <p class="note">The growth target defines the biological 24-hour target. Gap to replace controls how much of a shortfall is corrected by repitching so some remaining growth can still occur in-tank.</p>
          <div class="warn" id="rw" role="status"></div><div class="err" id="re"></div>
        </form>
        <div class="card"><h3>Results</h3><div class="status pending" id="repitchStatus">Calculating current inputs…</div><div class="results" id="rr"></div><p class="note">Repitch pounds use the observed 24-hour cells per initial pound pitched as the operational conversion. A recommendation is withheld when the two 24-hour samples differ by more than 10%.</p></div>
      </div>`;
    settings.parentNode.insertBefore(section, settings);
  }

  function enhancePitchResults() {
    if (typeof document === 'undefined') return;
    const output = document.getElementById('pr');
    if (!output || !output.children.length || output.querySelector('[data-cells-per-lb="true"]')) return;
    const viability = Number(document.getElementById('pv')?.value);
    const concentration = Number(document.getElementById('pc')?.value);
    if (!Number.isFinite(viability) || viability <= 0 || !Number.isFinite(concentration) || concentration <= 0) return;
    const viableCellsPerLb = concentration * viability / 100 * CONSTANTS.GRAMS_PER_LB;
    const rows = Array.from(output.querySelectorAll('.r'));
    const viableConcentrationRow = rows.find(item => item.querySelector('span')?.textContent === 'Viable concentration');
    const wrapper = document.createElement('div');
    wrapper.innerHTML = resultRow('Viable cells/lb of slurry', `${sci(viableCellsPerLb)} cells/lb`, '', 'data-cells-per-lb="true"');
    const newRow = wrapper.firstElementChild;
    if (viableConcentrationRow?.nextSibling) output.insertBefore(newRow, viableConcentrationRow.nextSibling);
    else output.appendChild(newRow);
  }

  function hideCropViableConcentration() {
    if (typeof document === 'undefined') return;
    const output = document.getElementById('cro');
    if (!output) return;
    const row = Array.from(output.querySelectorAll('.r')).find(item => item.querySelector('span')?.textContent === 'Viable concentration');
    if (row) row.remove();
  }

  function installResultObservers() {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const pitchOutput = document.getElementById('pr');
    const cropOutput = document.getElementById('cro');
    if (pitchOutput) {
      new MutationObserver(enhancePitchResults).observe(pitchOutput, { childList: true, subtree: true });
      enhancePitchResults();
    }
    if (cropOutput) {
      new MutationObserver(hideCropViableConcentration).observe(cropOutput, { childList: true, subtree: true });
      hideCropViableConcentration();
    }
  }

  function setRepitchStatus(state, text) {
    const element = document.getElementById('repitchStatus');
    if (!element) return;
    element.className = `status ${state}`;
    element.textContent = text;
  }

  function repitchBoundaryWarning(gravity, messages) {
    if (typeof globalThis.getPitchTable !== 'function') return;
    const table = globalThis.getPitchTable();
    const minimum = table[0].plato;
    const maximum = table[table.length - 1].plato;
    if (gravity < minimum) messages.push(`Gravity is below the configured pitch-rate table (${minimum}–${maximum} °P). The ${minimum} °P pitch rate is being used with the actual ${fmt(gravity)} °P gravity.`);
    if (gravity > maximum) messages.push(`Gravity is above the configured pitch-rate table (${minimum}–${maximum} °P). The ${maximum} °P pitch rate is being used with the actual ${fmt(gravity)} °P gravity.`);
  }

  function renderRepitchWarnings(analysis, gravity) {
    const warning = document.getElementById('rw');
    const messages = [];
    repitchBoundaryWarning(gravity, messages);
    if (!analysis.samplesAcceptable) messages.push(`24-hour samples differ by ${analysis.sampleDifferencePct.toFixed(1)}% (limit ${analysis.sampleDifferenceLimitPct}%). Repitch recommendation is withheld until the samples are reconciled.`);
    warning.innerHTML = messages.map(message => `<div>${message}</div>`).join('');
    warning.classList.toggle('on', messages.length > 0);
  }

  function calculateRepitchFromPage() {
    const viabilityPct = percent(document.getElementById('rv').value, 'Initial slurry viability');
    const viability = viabilityPct / 100;
    const concentration = number(document.getElementById('rc').value, 'Initial slurry cell concentration', { min: 0 });
    const source = document.getElementById('rsource').value;
    const yeast = document.getElementById('ry').value;
    const volume = number(document.getElementById('rvol').value, 'Actual tank volume', { min: 0 });
    const gravity = number(document.getElementById('rg').value, 'Actual wort gravity', { min: 0 });
    const actualPitchLb = number(document.getElementById('ractual').value, 'Initial yeast pitch — actual', { min: 0 });
    if (typeof globalThis.requiredCells !== 'function') throw new Error('Pitch Size calculation logic is not available yet. Refresh the page and try again.');
    const applyLegacy = typeof globalThis.legacySetting === 'function' ? globalThis.legacySetting() : true;
    const needs = globalThis.requiredCells(volume, gravity, yeast, { viabilityPct, applyLegacy });
    const viableConcentration = concentration * viability;
    const viableCellsPerLb = viableConcentration * CONSTANTS.GRAMS_PER_LB;
    const correction = source === 'bigboi' && typeof globalThis.storedPitchWeightFactor === 'function' ? globalThis.storedPitchWeightFactor() : 1;
    const unadjustedMassLb = needs.requiredCells / viableCellsPerLb;
    const correctedMassLb = unadjustedMassLb * correction;
    const estimatedInitialCells = actualPitchLb * viableCellsPerLb;
    const analysis = calculateRepitchAnalysis({
      requiredPitchCells: needs.requiredCells,
      actualVolumeBbl: volume,
      actualInitialPitchLb: actualPitchLb,
      sample1CellsMl: document.getElementById('rs1').value,
      sample2CellsMl: document.getElementById('rs2').value,
      growthTargetMultiplier: document.getElementById('rgt').value,
      gapReplacePct: document.getElementById('rgr').value,
      estimatedInitialCells,
    });
    return { source, yeast, viabilityPct, viableConcentration, viableCellsPerLb, correction, unadjustedMassLb, correctedMassLb, estimatedInitialCells, needs, volume, gravity, analysis };
  }

  function renderRepitch() {
    const output = document.getElementById('rr');
    const error = document.getElementById('re');
    if (!output || !error) return;
    error.textContent = '';
    try {
      const result = calculateRepitchFromPage();
      const a = result.analysis;
      renderRepitchWarnings(a, result.gravity);
      const repitchRecommendation = a.samplesAcceptable
        ? `${a.recommendedRepitchLb.toFixed(1)} lb`
        : 'WITHHELD — samples >10% apart';
      const gapLabel = a.fullGapCells > 0 ? sci(a.fullGapCells) : '0';
      const surplusRow = a.cellsAboveTarget > 0 ? resultRow('Cells above 24 h target', sci(a.cellsAboveTarget)) : '';
      output.innerHTML = [
        resultRow('Calculated yeast required per batch', `${Math.ceil(result.correctedMassLb)} lb`),
        resultRow('Yeast source', result.source === 'bigboi' ? 'BigBoi' : 'Brinks'),
        resultRow('Pitch rate', `${sci(result.needs.rate)} cells/mL/°P`),
        resultRow('Viable concentration', `${sci(result.viableConcentration)} cells/mL`),
        resultRow('Viable cells/lb of initial slurry', `${sci(result.viableCellsPerLb)} cells/lb`),
        resultRow('Required initial pitch cells', sci(result.needs.requiredCells)),
        resultRow('95% compensation factor', `${result.needs.compensationFactor.toFixed(3)}×`),
        resultRow('Pitch-weight correction', result.source === 'bigboi' ? pctLabel(result.correction) : 'Not applied'),
        resultRow('Initial yeast pitch — actual', `${fmt(document.getElementById('ractual').value)} lb`),
        resultRow('Estimated viable cells initially pitched', sci(result.estimatedInitialCells)),
        resultRow('Actual initial cells vs required', pctLabel(a.actualInitialVsRequired)),
        resultRow('24 h sample average', `${sci(a.averageCellsMl)} cells/mL`),
        resultRow('24 h sample difference', `${a.sampleDifferencePct.toFixed(1)}%`),
        resultRow('Measured 24 h total cells', sci(a.measured24hCells)),
        resultRow('Observed growth vs required initial pitch', `${a.growthVsRequiredPitch.toFixed(2)}×`),
        resultRow('Observed growth from estimated actual pitch', `${a.observedGrowthFromActualPitch.toFixed(2)}×`),
        resultRow('24 h growth target', `${a.growthTargetMultiplier.toFixed(1)}×`),
        resultRow('Target 24 h cells', sci(a.target24hCells)),
        resultRow('Full cell gap to target', gapLabel),
        surplusRow,
        resultRow('Observed 24 h cells per initial lb pitched', `${sci(a.observed24hCellsPerInitialLb)} cells/lb`),
        resultRow('Full-gap equivalent repitch', `${a.fullGapEquivalentLb.toFixed(1)} lb`),
        resultRow('Gap selected to replace', `${a.gapReplacePct.toFixed(0)}%`),
        resultRow('Recommended repitch', repitchRecommendation, 'primary-result'),
        resultRow('Projected cells after selected repitch', sci(a.projectedCellsAfterRepitch)),
        resultRow('Remaining biological growth gap', sci(a.remainingGrowthGapCells)),
      ].filter(Boolean).join('');
      setRepitchStatus(a.samplesAcceptable ? 'good' : 'pending', a.samplesAcceptable ? `Calculated from current inputs at ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}` : 'Calculated, but repitch recommendation is withheld because the duplicate 24-hour samples do not agree closely enough.');
    } catch (err) {
      output.innerHTML = '';
      error.textContent = err.message;
      const warning = document.getElementById('rw');
      if (warning) { warning.innerHTML = ''; warning.classList.remove('on'); }
      setRepitchStatus('bad', 'Current inputs are incomplete or invalid — do not use a previous value.');
    }
  }

  function updateRepitchSource() {
    const source = document.getElementById('rsource');
    const yeast = document.getElementById('ry');
    if (!source || !yeast) return;
    const bigBoi = source.value === 'bigboi';
    if (bigBoi) yeast.value = 'Ale';
    yeast.disabled = bigBoi;
  }

  function wireRepitchTool(attempt = 0) {
    if (typeof document === 'undefined') return;
    const form = document.getElementById('repitchF');
    if (!form) return;
    if (typeof globalThis.requiredCells !== 'function' && attempt < 10) {
      setTimeout(() => wireRepitchTool(attempt + 1), 0);
      return;
    }
    if (form.dataset.wired === 'true') return;
    form.dataset.wired = 'true';
    form.addEventListener('submit', event => event.preventDefault());
    let timer = null;
    const queue = event => {
      const output = document.getElementById('rr');
      const error = document.getElementById('re');
      if (output) output.innerHTML = '';
      if (error) error.textContent = '';
      setRepitchStatus('pending', 'Inputs changed — recalculating…');
      clearTimeout(timer);
      timer = setTimeout(renderRepitch, event.type === 'change' ? 0 : 180);
    };
    form.querySelectorAll('input,select').forEach(control => {
      control.addEventListener('input', queue);
      control.addEventListener('change', queue);
    });
    document.getElementById('rsource').addEventListener('change', () => {
      updateRepitchSource();
      renderRepitch();
    });
    updateRepitchSource();
    renderRepitch();
  }

  if (typeof document !== 'undefined') {
    installRepitchSection();
    installResultObservers();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installMaintenanceSetting);
    else installMaintenanceSetting();
    setTimeout(() => wireRepitchTool(), 0);
  }

  return Object.freeze({
    CONSTANTS,
    PITCH_WEIGHT_CORRECTION_KEY,
    SAMPLE_DIFFERENCE_LIMIT_PCT,
    getStoredPitchWeightCorrectionFactor,
    lookupPitchRate,
    hemocytometerEvaluation,
    calculatePitchSize,
    calculateCropEvaluator,
    calculateFvCellCounter,
    calculateSlurryTopUp,
    calculateBrinkBlend,
    calculateRepitchAnalysis,
  });
}));