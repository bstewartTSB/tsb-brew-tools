(function attachRepitching(root, factory) {
  const core = typeof module === 'object' && module.exports ? require('./calculations-core.js') : root.YeastCalculations;
  const api = factory(core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.RepitchingCalculations = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function buildRepitching(core) {
  'use strict';

  if (!core) throw new Error('Yeast calculation core is required.');
  const { CONSTANTS } = core;
  const REPITCH_SAMPLE_LIMIT_KEY = 'tsb-repitch-sample-difference-limit-pct';
  const DEFAULT_SAMPLE_DIFFERENCE_LIMIT_PCT = 18;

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

  function getStoredSampleDifferenceLimitPct() {
    try {
      if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
        const stored = Number(globalThis.localStorage.getItem(REPITCH_SAMPLE_LIMIT_KEY));
        if (Number.isFinite(stored) && stored >= 1 && stored <= 50) return stored;
      }
    } catch (_) {}
    return DEFAULT_SAMPLE_DIFFERENCE_LIMIT_PCT;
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
    sampleDifferenceLimitPct = DEFAULT_SAMPLE_DIFFERENCE_LIMIT_PCT,
  }) {
    const required = number(requiredPitchCells, 'Required initial pitch cells', { min: 0 });
    const volumeBbl = number(actualVolumeBbl, 'Actual tank volume', { min: 0 });
    const initialLb = number(actualInitialPitchLb, 'Actual initial yeast pitch', { min: 0 });
    const sample1 = number(sample1CellsMl, '24 hour sample 1 cell count', { min: 0 });
    const sample2 = number(sample2CellsMl, '24 hour sample 2 cell count', { min: 0 });
    const growthTarget = number(growthTargetMultiplier, '24 hour growth target', { min: 1, max: 3, allowZero: true });
    if (growthTarget < 1) throw new Error('24 hour growth target must be at least 1.0×.');
    const replacePct = percent(gapReplacePct, 'Gap to replace', { allowZero: true });
    const sampleLimit = number(sampleDifferenceLimitPct, 'Duplicate sample acceptance limit', { min: 0, max: 50 });
    const averageCellsMl = (sample1 + sample2) / 2;
    const sampleDifferencePct = Math.abs(sample1 - sample2) / averageCellsMl * 100;
    const samplesAcceptable = sampleDifferencePct <= sampleLimit;
    const tankVolumeMl = volumeBbl * CONSTANTS.ML_PER_BBL;
    const measured24hCells = averageCellsMl * tankVolumeMl;
    const observed24hCellsPerInitialLb = measured24hCells / initialLb;
    const target24hCells = required * growthTarget;
    const fullGapCells = Math.max(0, target24hCells - measured24hCells);
    const cellsAboveTarget = Math.max(0, measured24hCells - target24hCells);
    const gapReplaceFraction = replacePct / 100;
    const selectedAddedCells = fullGapCells * gapReplaceFraction;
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
      sampleDifferenceLimitPct: sampleLimit,
      tankVolumeMl,
      measured24hCells,
      observed24hCellsPerInitialLb,
      target24hCells,
      fullGapCells,
      cellsAboveTarget,
      gapReplacePct: replacePct,
      gapReplaceFraction,
      selectedAddedCells,
      growthVsRequiredPitch,
      actualInitialVsRequired,
      observedGrowthFromActualPitch,
      growthTargetMultiplier: growthTarget,
    };
  }

  function calculateRepitchDose({
    selectedAddedCells,
    method = 'same',
    observed24hCellsPerInitialLb = null,
    repitchConcentrationCellsMl = null,
    repitchViabilityPct = null,
    repitchSource = 'bigboi',
    applyLegacyCompensation = true,
    pitchWeightCorrectionFactor = null,
  }) {
    const targetCells = number(selectedAddedCells, 'Selected repitch cell gap', { min: 0, allowZero: true });
    if (method === 'same') {
      const empiricalCellsPerLb = number(observed24hCellsPerInitialLb, 'Observed 24 hour cells per initial pound', { min: 0 });
      const pounds = targetCells / empiricalCellsPerLb;
      return {
        method: 'same',
        methodLabel: 'Exact same unchanged source / harvest',
        doseBasisCells: targetCells,
        compensationFactor: 1,
        pitchWeightCorrectionFactor: 1,
        viableConcentration: null,
        viableCellsPerLb: empiricalCellsPerLb,
        unadjustedRepitchLb: pounds,
        recommendedRepitchLb: pounds,
        projectedAddedCells: pounds * empiricalCellsPerLb,
      };
    }
    if (method !== 'different') throw new Error('Repitch source method must be same or different.');
    const viabilityPct = percent(repitchViabilityPct, 'Repitch slurry viability');
    const concentration = number(repitchConcentrationCellsMl, 'Repitch slurry cell concentration', { min: 0 });
    const source = String(repitchSource || '').toLowerCase();
    if (!['bigboi', 'brinks'].includes(source)) throw new Error('Repitch yeast source must be BigBoi or Brinks.');
    const viableConcentration = concentration * viabilityPct / 100;
    const viableCellsPerLb = viableConcentration * CONSTANTS.GRAMS_PER_LB;
    const compensationFactor = applyLegacyCompensation && viabilityPct < 95 ? 95 / viabilityPct : 1;
    const doseBasisCells = targetCells * compensationFactor;
    const correction = source === 'bigboi'
      ? number(pitchWeightCorrectionFactor ?? core.getStoredPitchWeightCorrectionFactor(), 'Pitch weight correction factor', { min: 0, max: 2 })
      : 1;
    const unadjustedRepitchLb = doseBasisCells / viableCellsPerLb;
    const recommendedRepitchLb = unadjustedRepitchLb * correction;
    return {
      method: 'different',
      methodLabel: 'Altered or different repitch source',
      repitchSource: source,
      repitchViabilityPct: viabilityPct,
      repitchConcentrationCellsMl: concentration,
      viableConcentration,
      viableCellsPerLb,
      compensationFactor,
      doseBasisCells,
      pitchWeightCorrectionFactor: correction,
      unadjustedRepitchLb,
      recommendedRepitchLb,
      projectedAddedCells: recommendedRepitchLb * viableCellsPerLb,
    };
  }

  function sci(value) { return Number(value).toExponential(2).replace('e', 'E'); }
  function pctLabel(value) { return `${(Number(value) * 100).toFixed(1)}%`; }
  function fmt(value, digits = 2) { return Number(value).toLocaleString('en-US', { maximumFractionDigits: digits }); }
  function resultRow(label, value) { return `<div class="r"><span>${label}</span><b>${value}</b></div>`; }

  function installStyles() {
    if (typeof document === 'undefined' || document.getElementById('repitchV2Styles')) return;
    const style = document.createElement('style');
    style.id = 'repitchV2Styles';
    style.textContent = `
      .repitch-action{border:3px solid var(--g);border-radius:10px;background:#e4f2df;padding:16px;margin-bottom:12px;text-align:center}
      .repitch-action span{display:block;font-size:.82rem;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:#45604d}
      .repitch-action strong{display:block;font-size:1.75rem;line-height:1.15;margin:5px 0;color:#174c29}
      .repitch-action small{display:block;color:#45604d}
      .repitch-action.hold{background:#fde5df;border-color:var(--bad)}
      .repitch-action.hold strong{color:var(--bad)}
      .repitch-action.none{background:#edf1ee;border-color:#7b8980}
      .repitch-action.none strong{color:#304238}
      .calc-details{margin-top:12px;border:1px solid var(--l);border-radius:8px;background:#fafcfb}
      .calc-details summary{cursor:pointer;padding:11px 12px;font-weight:700}
      .calc-details .results{padding:0 10px 10px}
      .repitch-source-fields{margin-top:10px;padding:10px;border:1px solid var(--l);border-radius:8px;background:#f8faf8}
    `;
    document.head.appendChild(style);
  }

  function replaceRepitchSection() {
    if (typeof document === 'undefined') return;
    document.getElementById('repitch')?.remove();
    const settings = document.getElementById('settings');
    if (!settings) return;
    const section = document.createElement('section');
    section.className = 'tool';
    section.id = 'repitch';
    section.dataset.name = 'Repitching Calculations';
    section.innerHTML = `
      <h2>Repitching Calculations</h2>
      <div class="grid">
        <form class="card live-form" id="repitchF2" novalidate>
          <div class="fields">
            <div class="field"><label for="r2v">Initial slurry viability (%)</label><input id="r2v" type="number" inputmode="decimal" value="66" step="any"></div>
            <div class="field"><label for="r2c">Initial slurry cell concentration (cells/mL)</label><input id="r2c" type="text" inputmode="decimal" value="1.5e9" placeholder="Example: 1.5e9"></div>
            <div class="field"><label for="r2source">Initial yeast source</label><select id="r2source"><option value="bigboi">BigBoi</option><option value="brinks">Brinks</option></select></div>
            <div class="field"><label for="r2y">Yeast type</label><select id="r2y"><option>Ale</option><option>Lager</option><option>HAZY</option></select></div>
            <div class="field"><label for="r2vol">Actual tank volume (bbl)</label><input id="r2vol" type="number" inputmode="decimal" value="66" step="any"></div>
            <div class="field"><label for="r2g">Actual wort gravity (°P)</label><input id="r2g" type="number" inputmode="decimal" value="12.3" step="any"></div>
            <div class="field wide"><label for="r2actual">Initial yeast pitch — actual (lb)</label><input id="r2actual" type="number" inputmode="decimal" value="30" step="any"></div>
            <div class="field"><label for="r2s1">24 h cell count — sample 1 (cells/mL)</label><input id="r2s1" type="text" inputmode="decimal" value="2.5e8" placeholder="Example: 2.5e8"></div>
            <div class="field"><label for="r2s2">24 h cell count — sample 2 (cells/mL)</label><input id="r2s2" type="text" inputmode="decimal" value="2.6e8" placeholder="Example: 2.6e8"></div>
            <div class="field"><label for="r2gt">24 h growth target (×)</label><input id="r2gt" type="number" inputmode="decimal" min="1" max="3" step="0.1" value="2.5"></div>
            <div class="field"><label for="r2gr">Gap to replace (%)</label><input id="r2gr" type="number" inputmode="decimal" min="0" max="100" step="5" value="50"></div>
            <div class="field wide"><label for="r2mode">Is the yeast being added for the repitch the exact same unchanged source / harvest as the initial pitch?</label><select id="r2mode"><option value="same">Yes — exact same source/harvest; nothing has been added, blended, harvested into, or otherwise changed</option><option value="different">No — it was altered, blended, harvested into, or I am using a different source</option></select></div>
          </div>
          <div id="r2newFields" class="repitch-source-fields" hidden>
            <p class="note"><strong>Characterize the yeast you will add now.</strong> The tank’s required-cell gap is already based on its actual volume, gravity, yeast type, and 24-hour target. These inputs only convert that gap into pounds using the normal Pitch Size slurry logic.</p>
            <div class="fields">
              <div class="field"><label for="r2newv">Repitch slurry viability (%)</label><input id="r2newv" type="number" inputmode="decimal" placeholder="Enter measured/calculated viability" step="any"></div>
              <div class="field"><label for="r2newc">Repitch slurry concentration (cells/mL)</label><input id="r2newc" type="text" inputmode="decimal" placeholder="Example: 1.5e9"></div>
              <div class="field wide"><label for="r2newsource">Repitch yeast source</label><select id="r2newsource"><option value="bigboi">BigBoi</option><option value="brinks">Brinks</option></select></div>
            </div>
          </div>
          <p class="note">The growth target defines the biological 24-hour target. Gap to replace controls how much of a shortfall is corrected by repitching so some remaining growth can still occur in-tank.</p>
          <div class="warn" id="r2w" role="status"></div><div class="err" id="r2e"></div>
        </form>
        <div class="card"><h3>Recommended Action</h3><div class="status pending" id="r2status">Calculating current inputs…</div><div id="r2action"></div><div id="r2results"></div><p class="note">If duplicate samples exceed the Maintenance acceptance limit, the repitch recommendation is withheld.</p></div>
      </div>`;
    settings.parentNode.insertBefore(section, settings);
  }

  function installMaintenanceSetting() {
    if (typeof document === 'undefined' || document.getElementById('repitchSampleDifferenceSetting')) return;
    const card = document.querySelector('#settings .card');
    if (!card) return;
    const wrapper = document.createElement('div');
    wrapper.className = 'field';
    wrapper.style.marginBottom = '14px';
    wrapper.innerHTML = `
      <label for="repitchSampleDifferenceSetting">Repitch duplicate-sample acceptance limit (%)</label>
      <input id="repitchSampleDifferenceSetting" type="number" inputmode="decimal" min="1" max="50" step="1">
      <p class="note">Maximum percent difference between the two 24-hour counts before the recommendation is withheld. Deployed default: ${DEFAULT_SAMPLE_DIFFERENCE_LIMIT_PCT}%.</p>`;
    const pitchSetting = document.getElementById('pitchWeightCorrectionSetting')?.closest('.field');
    if (pitchSetting?.nextSibling) card.insertBefore(wrapper, pitchSetting.nextSibling);
    else if (pitchSetting) card.appendChild(wrapper);
    else card.insertBefore(wrapper, card.firstChild);
    const input = wrapper.querySelector('input');
    input.value = String(getStoredSampleDifferenceLimitPct());
    input.addEventListener('change', () => {
      const value = Number(input.value);
      const status = document.getElementById('settingsStatus');
      if (!Number.isFinite(value) || value < 1 || value > 50) {
        input.value = String(getStoredSampleDifferenceLimitPct());
        if (status) status.textContent = 'Enter a repitch sample acceptance limit between 1% and 50%.';
        return;
      }
      try { globalThis.localStorage.setItem(REPITCH_SAMPLE_LIMIT_KEY, String(value)); } catch (_) {}
      if (status) status.textContent = `Repitch duplicate-sample acceptance limit saved at ${value}% on this browser.`;
      renderRepitch();
    });
  }

  function setStatus(state, text) {
    const element = document.getElementById('r2status');
    if (!element) return;
    element.className = `status ${state}`;
    element.textContent = text;
  }

  function boundaryWarning(gravity, messages) {
    if (typeof globalThis.getPitchTable !== 'function') return;
    const table = globalThis.getPitchTable();
    const minimum = table[0].plato;
    const maximum = table[table.length - 1].plato;
    if (gravity < minimum) messages.push(`Gravity is below the configured pitch-rate table (${minimum}–${maximum} °P). The ${minimum} °P pitch rate is being used with the actual ${fmt(gravity)} °P gravity.`);
    if (gravity > maximum) messages.push(`Gravity is above the configured pitch-rate table (${minimum}–${maximum} °P). The ${maximum} °P pitch rate is being used with the actual ${fmt(gravity)} °P gravity.`);
  }

  function renderWarnings(analysis, gravity) {
    const warning = document.getElementById('r2w');
    const messages = [];
    boundaryWarning(gravity, messages);
    if (!analysis.samplesAcceptable) messages.push(`24-hour samples differ by ${analysis.sampleDifferencePct.toFixed(1)}% (limit ${analysis.sampleDifferenceLimitPct}%). Do not repitch from this calculation until the samples are reconciled.`);
    warning.innerHTML = messages.map(message => `<div>${message}</div>`).join('');
    warning.classList.toggle('on', messages.length > 0);
  }

  function calculateFromPage() {
    const viabilityPct = percent(document.getElementById('r2v').value, 'Initial slurry viability');
    const viability = viabilityPct / 100;
    const concentration = number(document.getElementById('r2c').value, 'Initial slurry cell concentration', { min: 0 });
    const source = document.getElementById('r2source').value;
    const yeast = document.getElementById('r2y').value;
    const volume = number(document.getElementById('r2vol').value, 'Actual tank volume', { min: 0 });
    const gravity = number(document.getElementById('r2g').value, 'Actual wort gravity', { min: 0 });
    const actualPitchLb = number(document.getElementById('r2actual').value, 'Initial yeast pitch — actual', { min: 0 });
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
      sample1CellsMl: document.getElementById('r2s1').value,
      sample2CellsMl: document.getElementById('r2s2').value,
      growthTargetMultiplier: document.getElementById('r2gt').value,
      gapReplacePct: document.getElementById('r2gr').value,
      estimatedInitialCells,
      sampleDifferenceLimitPct: getStoredSampleDifferenceLimitPct(),
    });
    const repitchMode = document.getElementById('r2mode').value;
    let dose = null;
    if (analysis.samplesAcceptable && analysis.selectedAddedCells > 0) {
      if (repitchMode === 'same') {
        dose = calculateRepitchDose({ selectedAddedCells: analysis.selectedAddedCells, method: 'same', observed24hCellsPerInitialLb: analysis.observed24hCellsPerInitialLb });
      } else {
        dose = calculateRepitchDose({
          selectedAddedCells: analysis.selectedAddedCells,
          method: 'different',
          repitchConcentrationCellsMl: document.getElementById('r2newc').value,
          repitchViabilityPct: document.getElementById('r2newv').value,
          repitchSource: document.getElementById('r2newsource').value,
          applyLegacyCompensation: applyLegacy,
          pitchWeightCorrectionFactor: typeof globalThis.storedPitchWeightFactor === 'function' ? globalThis.storedPitchWeightFactor() : core.getStoredPitchWeightCorrectionFactor(),
        });
      }
    }
    const projectedAddedCells = dose ? dose.projectedAddedCells : 0;
    const projectedCellsAfterRepitch = analysis.measured24hCells + projectedAddedCells;
    const remainingGrowthGapCells = Math.max(0, analysis.target24hCells - projectedCellsAfterRepitch);
    return { source, yeast, viabilityPct, viableConcentration, viableCellsPerLb, correction, unadjustedMassLb, correctedMassLb, estimatedInitialCells, needs, volume, gravity, analysis, repitchMode, dose, projectedCellsAfterRepitch, remainingGrowthGapCells };
  }

  function renderAction(result) {
    const action = document.getElementById('r2action');
    const a = result.analysis;
    if (!a.samplesAcceptable) {
      action.innerHTML = `<div class="repitch-action hold"><span>Recommended action</span><strong>DO NOT REPITCH — VERIFY SAMPLES</strong><small>Duplicate counts differ by ${a.sampleDifferencePct.toFixed(1)}%; current Maintenance limit is ${a.sampleDifferenceLimitPct}%.</small></div>`;
      return;
    }
    if (a.selectedAddedCells <= 0) {
      action.innerHTML = `<div class="repitch-action none"><span>Recommended action</span><strong>NO REPITCH NEEDED</strong><small>The measured 24-hour cell population meets or exceeds the selected target.</small></div>`;
      return;
    }
    const method = result.repitchMode === 'same' ? 'Same unchanged source — empirical cells/lb method' : 'Altered/different source — fresh Pitch Size slurry method';
    action.innerHTML = `<div class="repitch-action"><span>Recommended action</span><strong>ADD ${result.dose.recommendedRepitchLb.toFixed(1)} lb YEAST</strong><small>${method} • ${a.gapReplacePct.toFixed(0)}% of the biological cell gap selected for replacement.</small></div>`;
  }

  function renderRepitch() {
    const output = document.getElementById('r2results');
    const error = document.getElementById('r2e');
    const action = document.getElementById('r2action');
    if (!output || !error || !action) return;
    error.textContent = '';
    try {
      const result = calculateFromPage();
      const a = result.analysis;
      renderWarnings(a, result.gravity);
      renderAction(result);
      const doseRows = result.dose ? (result.repitchMode === 'same' ? [
        resultRow('Repitch conversion method', 'Same unchanged source / harvest'),
        resultRow('Observed 24 h cells per initial lb pitched', `${sci(result.dose.viableCellsPerLb)} cells/lb`),
        resultRow('Recommended repitch', `${result.dose.recommendedRepitchLb.toFixed(1)} lb`),
      ] : [
        resultRow('Repitch conversion method', 'Altered / different source'),
        resultRow('Repitch yeast source', result.dose.repitchSource === 'bigboi' ? 'BigBoi' : 'Brinks'),
        resultRow('Repitch slurry concentration', `${sci(result.dose.repitchConcentrationCellsMl)} cells/mL`),
        resultRow('Repitch slurry viability', `${result.dose.repitchViabilityPct.toFixed(1)}%`),
        resultRow('Repitch viable concentration', `${sci(result.dose.viableConcentration)} cells/mL`),
        resultRow('Repitch viable cells/lb', `${sci(result.dose.viableCellsPerLb)} cells/lb`),
        resultRow('Repitch 95% compensation factor', `${result.dose.compensationFactor.toFixed(3)}×`),
        resultRow('Repitch pitch-weight correction', result.dose.repitchSource === 'bigboi' ? pctLabel(result.dose.pitchWeightCorrectionFactor) : 'Not applied'),
        resultRow('Cell basis after repitch compensation', sci(result.dose.doseBasisCells)),
        resultRow('Unadjusted repitch weight', `${result.dose.unadjustedRepitchLb.toFixed(1)} lb`),
        resultRow('Recommended repitch', `${result.dose.recommendedRepitchLb.toFixed(1)} lb`),
      ]) : [];
      const details = [
        resultRow('Calculated initial yeast required per batch', `${Math.ceil(result.correctedMassLb)} lb`),
        resultRow('Initial yeast source', result.source === 'bigboi' ? 'BigBoi' : 'Brinks'),
        resultRow('Pitch rate', `${sci(result.needs.rate)} cells/mL/°P`),
        resultRow('Initial viable concentration', `${sci(result.viableConcentration)} cells/mL`),
        resultRow('Initial viable cells/lb of slurry', `${sci(result.viableCellsPerLb)} cells/lb`),
        resultRow('Required initial pitch cells', sci(result.needs.requiredCells)),
        resultRow('Initial 95% compensation factor', `${result.needs.compensationFactor.toFixed(3)}×`),
        resultRow('Initial pitch-weight correction', result.source === 'bigboi' ? pctLabel(result.correction) : 'Not applied'),
        resultRow('Initial yeast pitch — actual', `${fmt(document.getElementById('r2actual').value)} lb`),
        resultRow('Estimated viable cells initially pitched', sci(result.estimatedInitialCells)),
        resultRow('Actual initial cells vs required', pctLabel(a.actualInitialVsRequired)),
        resultRow('24 h sample average', `${sci(a.averageCellsMl)} cells/mL`),
        resultRow('24 h sample difference', `${a.sampleDifferencePct.toFixed(1)}%`),
        resultRow('Duplicate sample acceptance limit', `${a.sampleDifferenceLimitPct.toFixed(0)}%`),
        resultRow('Measured 24 h total cells', sci(a.measured24hCells)),
        resultRow('Observed growth vs required initial pitch', `${a.growthVsRequiredPitch.toFixed(2)}×`),
        resultRow('Observed growth from estimated actual pitch', `${a.observedGrowthFromActualPitch.toFixed(2)}×`),
        resultRow('24 h growth target', `${a.growthTargetMultiplier.toFixed(1)}×`),
        resultRow('Target 24 h cells', sci(a.target24hCells)),
        resultRow('Full cell gap to target', a.fullGapCells > 0 ? sci(a.fullGapCells) : '0'),
        a.cellsAboveTarget > 0 ? resultRow('Cells above 24 h target', sci(a.cellsAboveTarget)) : '',
        resultRow('Gap selected to replace', `${a.gapReplacePct.toFixed(0)}%`),
        resultRow('Selected cell gap to replace', sci(a.selectedAddedCells)),
        ...doseRows,
        resultRow('Projected cells after recommended repitch', sci(result.projectedCellsAfterRepitch)),
        resultRow('Remaining biological growth gap', sci(result.remainingGrowthGapCells)),
      ].filter(Boolean).join('');
      output.innerHTML = `<details class="calc-details"><summary>Show calculation details</summary><div class="results">${details}</div></details>`;
      setStatus(a.samplesAcceptable ? 'good' : 'pending', a.samplesAcceptable ? `Calculated from current inputs at ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}` : 'Calculation completed, but the repitch action is withheld because duplicate 24-hour samples do not agree within the configured limit.');
    } catch (err) {
      action.innerHTML = '';
      output.innerHTML = '';
      error.textContent = err.message;
      const warning = document.getElementById('r2w');
      if (warning) { warning.innerHTML = ''; warning.classList.remove('on'); }
      setStatus('bad', 'Current inputs are incomplete or invalid — do not use a previous value.');
    }
  }

  function updateInitialSource() {
    const source = document.getElementById('r2source');
    const yeast = document.getElementById('r2y');
    if (!source || !yeast) return;
    const bigBoi = source.value === 'bigboi';
    if (bigBoi) yeast.value = 'Ale';
    yeast.disabled = bigBoi;
  }

  function updateMode() {
    const mode = document.getElementById('r2mode');
    const fields = document.getElementById('r2newFields');
    if (mode && fields) fields.hidden = mode.value !== 'different';
  }

  function wire(attempt = 0) {
    if (typeof document === 'undefined') return;
    const form = document.getElementById('repitchF2');
    if (!form) return;
    if (typeof globalThis.requiredCells !== 'function' && attempt < 10) {
      setTimeout(() => wire(attempt + 1), 0);
      return;
    }
    if (form.dataset.wired === 'true') return;
    form.dataset.wired = 'true';
    form.addEventListener('submit', event => event.preventDefault());
    let timer = null;
    const queue = event => {
      document.getElementById('r2results').innerHTML = '';
      document.getElementById('r2action').innerHTML = '';
      document.getElementById('r2e').textContent = '';
      setStatus('pending', 'Inputs changed — recalculating…');
      clearTimeout(timer);
      timer = setTimeout(renderRepitch, event.type === 'change' ? 0 : 180);
    };
    form.querySelectorAll('input,select').forEach(control => {
      control.addEventListener('input', queue);
      control.addEventListener('change', queue);
    });
    document.getElementById('r2source').addEventListener('change', () => { updateInitialSource(); renderRepitch(); });
    document.getElementById('r2mode').addEventListener('change', () => { updateMode(); renderRepitch(); });
    ['legacySetting','pitchWeightCorrectionSetting'].forEach(id => document.getElementById(id)?.addEventListener('change', () => setTimeout(renderRepitch, 0)));
    ['savePitchTable','resetPitchTable'].forEach(id => document.getElementById(id)?.addEventListener('click', () => setTimeout(renderRepitch, 0)));
    updateInitialSource();
    updateMode();
    renderRepitch();
  }

  if (typeof document !== 'undefined') {
    installStyles();
    replaceRepitchSection();
    installMaintenanceSetting();
    setTimeout(() => wire(), 0);
  }

  return Object.freeze({
    REPITCH_SAMPLE_LIMIT_KEY,
    DEFAULT_SAMPLE_DIFFERENCE_LIMIT_PCT,
    getStoredSampleDifferenceLimitPct,
    calculateRepitchAnalysis,
    calculateRepitchDose,
  });
}));
