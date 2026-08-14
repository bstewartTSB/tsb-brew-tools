(function attachCompanyWideMaintenance() {
  'use strict';

  const API_URL = 'https://eyfnwrafrnspvafalsos.supabase.co/functions/v1/yeast-tool-config';
  const LEGACY_SETTING_KEY = 'tsb-apply-95-viability-compensation';
  const PITCH_WEIGHT_SETTING_KEY = 'tsb-pitch-weight-correction-factor';
  const PITCH_TABLE_SETTING_KEY = 'tsb-pitch-rate-table-v1';
  const REPITCH_SAMPLE_LIMIT_KEY = 'tsb-repitch-sample-difference-limit-pct';
  const MAINTENANCE_SESSION_KEY = 'tsb-maintenance-unlocked';
  const CACHE_KEY = 'tsb-company-config-cache-v1';
  const MANAGED_KEYS = new Set([LEGACY_SETTING_KEY, PITCH_WEIGHT_SETTING_KEY, PITCH_TABLE_SETTING_KEY, REPITCH_SAMPLE_LIMIT_KEY]);

  const DEFAULT_PITCH_TABLE = [
    {plato:7,Ale:1000000,Lager:1250000,HAZY:900000},{plato:8,Ale:1000000,Lager:1250000,HAZY:900000},{plato:9,Ale:1000000,Lager:1250000,HAZY:900000},{plato:10,Ale:1000000,Lager:1250000,HAZY:900000},
    {plato:11,Ale:1000000,Lager:1250000,HAZY:900000},{plato:12,Ale:1000000,Lager:1250000,HAZY:900000},{plato:13,Ale:1000000,Lager:1250000,HAZY:900000},{plato:14,Ale:1000000,Lager:1250000,HAZY:900000},
    {plato:15,Ale:1000000,Lager:1250000,HAZY:900000},{plato:16,Ale:1000000,Lager:1250000,HAZY:900000},{plato:17,Ale:1071428.571,Lager:1428571.429,HAZY:964285.7143},{plato:18,Ale:1071428.571,Lager:1785714.286,HAZY:964285.7143},
    {plato:19,Ale:2142857.143,Lager:2380952.381,HAZY:1928571.429},{plato:20,Ale:1500000,Lager:2500000,HAZY:1350000},{plato:21,Ale:1500000,Lager:2500000,HAZY:1350000},{plato:22,Ale:1500000,Lager:2500000,HAZY:1350000},
    {plato:23,Ale:1500000,Lager:2500000,HAZY:1350000},{plato:24,Ale:1500000,Lager:2500000,HAZY:1350000},{plato:25,Ale:1500000,Lager:2500000,HAZY:1350000},{plato:26,Ale:1500000,Lager:2500000,HAZY:1350000},
    {plato:27,Ale:1500000,Lager:2500000,HAZY:1350000},{plato:28,Ale:1500000,Lager:2500000,HAZY:1350000},{plato:29,Ale:1500000,Lager:2500000,HAZY:1350000},{plato:30,Ale:1500000,Lager:2500000,HAZY:1350000}
  ];
  const DEFAULT_SETTINGS = Object.freeze({
    pitchWeightCorrectionFactor: 0.775,
    apply95ViabilityCompensation: true,
    repitchSampleDifferenceLimitPct: 18,
    pitchRateTable: DEFAULT_PITCH_TABLE,
  });

  const nativeGetItem = Storage.prototype.getItem;
  const nativeSetItem = Storage.prototype.setItem;
  const nativeRemoveItem = Storage.prototype.removeItem;
  let settings = cloneSettings(DEFAULT_SETTINGS);
  let updatedAt = null;
  let adminPassword = null;
  let loadInFlight = null;

  function cloneSettings(source) {
    return {
      pitchWeightCorrectionFactor: Number(source.pitchWeightCorrectionFactor),
      apply95ViabilityCompensation: Boolean(source.apply95ViabilityCompensation),
      repitchSampleDifferenceLimitPct: Number(source.repitchSampleDifferenceLimitPct),
      pitchRateTable: source.pitchRateTable.map(row => ({ plato:Number(row.plato), Ale:Number(row.Ale), Lager:Number(row.Lager), HAZY:Number(row.HAZY) })),
    };
  }

  function validSettings(candidate) {
    if (!candidate || typeof candidate !== 'object') return false;
    const factor = Number(candidate.pitchWeightCorrectionFactor);
    const sampleLimit = Number(candidate.repitchSampleDifferenceLimitPct);
    if (!Number.isFinite(factor) || factor <= 0 || factor > 2) return false;
    if (typeof candidate.apply95ViabilityCompensation !== 'boolean') return false;
    if (!Number.isFinite(sampleLimit) || sampleLimit < 1 || sampleLimit > 50) return false;
    if (!Array.isArray(candidate.pitchRateTable) || candidate.pitchRateTable.length !== DEFAULT_PITCH_TABLE.length) return false;
    return candidate.pitchRateTable.every((row, index) =>
      Number(row.plato) === DEFAULT_PITCH_TABLE[index].plato &&
      ['Ale','Lager','HAZY'].every(type => Number.isFinite(Number(row[type])) && Number(row[type]) > 0)
    );
  }

  function managedValue(key) {
    if (key === LEGACY_SETTING_KEY) return String(settings.apply95ViabilityCompensation);
    if (key === PITCH_WEIGHT_SETTING_KEY) return String(settings.pitchWeightCorrectionFactor);
    if (key === PITCH_TABLE_SETTING_KEY) return JSON.stringify(settings.pitchRateTable);
    if (key === REPITCH_SAMPLE_LIMIT_KEY) return String(settings.repitchSampleDifferenceLimitPct);
    return null;
  }

  Storage.prototype.getItem = function getItemCompanyWide(key) {
    if (this === window.localStorage && MANAGED_KEYS.has(String(key))) return managedValue(String(key));
    return nativeGetItem.call(this, key);
  };

  Storage.prototype.setItem = function setItemCompanyWide(key, value) {
    if (this === window.localStorage && MANAGED_KEYS.has(String(key))) {
      applyManagedValue(String(key), value);
      return;
    }
    return nativeSetItem.call(this, key, value);
  };

  Storage.prototype.removeItem = function removeItemCompanyWide(key) {
    if (this === window.localStorage && MANAGED_KEYS.has(String(key))) {
      if (key === PITCH_TABLE_SETTING_KEY) settings.pitchRateTable = cloneSettings(DEFAULT_SETTINGS).pitchRateTable;
      else if (key === LEGACY_SETTING_KEY) settings.apply95ViabilityCompensation = DEFAULT_SETTINGS.apply95ViabilityCompensation;
      else if (key === PITCH_WEIGHT_SETTING_KEY) settings.pitchWeightCorrectionFactor = DEFAULT_SETTINGS.pitchWeightCorrectionFactor;
      else if (key === REPITCH_SAMPLE_LIMIT_KEY) settings.repitchSampleDifferenceLimitPct = DEFAULT_SETTINGS.repitchSampleDifferenceLimitPct;
      return;
    }
    return nativeRemoveItem.call(this, key);
  };

  function applyManagedValue(key, value) {
    if (key === LEGACY_SETTING_KEY) settings.apply95ViabilityCompensation = String(value) === 'true';
    if (key === PITCH_WEIGHT_SETTING_KEY) settings.pitchWeightCorrectionFactor = Number(value);
    if (key === PITCH_TABLE_SETTING_KEY) {
      try {
        const parsed = JSON.parse(String(value));
        if (validSettings({ ...settings, pitchRateTable: parsed })) settings.pitchRateTable = cloneSettings({ ...settings, pitchRateTable: parsed }).pitchRateTable;
      } catch (_) {}
    }
    if (key === REPITCH_SAMPLE_LIMIT_KEY) settings.repitchSampleDifferenceLimitPct = Number(value);
  }

  function setStatus(text) {
    const element = document.getElementById('settingsStatus');
    if (element) element.textContent = text;
  }

  function ensureBanner() {
    let banner = document.getElementById('sharedConfigBanner');
    if (banner) return banner;
    banner = document.createElement('div');
    banner.id = 'sharedConfigBanner';
    banner.style.cssText = 'display:none;padding:9px 16px;background:#fff4ce;color:#725500;border-bottom:1px solid #e4c366;font-size:.85rem;text-align:center';
    document.querySelector('header')?.insertAdjacentElement('afterend', banner);
    return banner;
  }

  function showConfigWarning(message) {
    const banner = ensureBanner();
    banner.textContent = message;
    banner.style.display = 'block';
  }

  function clearConfigWarning() {
    const banner = ensureBanner();
    banner.style.display = 'none';
  }

  function cacheSettings() {
    try { nativeSetItem.call(window.localStorage, CACHE_KEY, JSON.stringify({ settings, updatedAt })); } catch (_) {}
  }

  function loadCache() {
    try {
      const parsed = JSON.parse(nativeGetItem.call(window.localStorage, CACHE_KEY));
      if (validSettings(parsed?.settings)) {
        settings = cloneSettings(parsed.settings);
        updatedAt = parsed.updatedAt || null;
      }
    } catch (_) {}
  }

  async function api(body = null) {
    const response = await fetch(API_URL, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    let payload = {};
    try { payload = await response.json(); } catch (_) {}
    if (!response.ok) throw new Error(payload.error || `Shared configuration request failed (${response.status}).`);
    return payload;
  }

  async function loadSharedSettings({ silent = false } = {}) {
    if (loadInFlight) return loadInFlight;
    loadInFlight = (async () => {
      try {
        const payload = await api();
        if (!validSettings(payload.settings)) throw new Error('Shared configuration returned invalid settings.');
        settings = cloneSettings(payload.settings);
        updatedAt = payload.updated_at || null;
        cacheSettings();
        clearConfigWarning();
        applySettingsToPage();
      } catch (error) {
        const stamp = updatedAt ? ` Last known company settings: ${new Date(updatedAt).toLocaleString()}.` : '';
        showConfigWarning(`Company settings could not be refreshed.${stamp} Calculators are using the last known company configuration.`);
        if (!silent) console.warn(error);
      } finally {
        loadInFlight = null;
      }
    })();
    return loadInFlight;
  }

  function updateMaintenanceCopy() {
    const note = document.querySelector('#settings .settings-note');
    if (note) note.innerHTML = '<strong>Restricted maintenance:</strong> these settings are company-wide. Saving a change updates the shared configuration used by all team devices.';
    const passwordHeading = Array.from(document.querySelectorAll('#settings h3')).find(h => h.textContent.includes('Change maintenance password'));
    const passwordNote = passwordHeading?.nextElementSibling;
    if (passwordNote?.classList.contains('note')) passwordNote.textContent = 'Changing the maintenance password updates it company-wide for all devices.';
    const pitchNote = Array.from(document.querySelectorAll('#settings .note')).find(p => p.textContent.includes('Saving changes immediately recalculates'));
    if (pitchNote) pitchNote.textContent = 'Rates are cells/mL/°P. Saving changes updates the company-wide pitch-rate table and immediately recalculates this browser.';
  }

  function applySettingsToPage() {
    updateMaintenanceCopy();
    const legacy = document.getElementById('legacySetting');
    const correction = document.getElementById('pitchWeightCorrectionSetting');
    const sampleLimit = document.getElementById('repitchSampleDifferenceSetting');
    if (legacy) legacy.checked = settings.apply95ViabilityCompensation;
    if (correction) correction.value = (settings.pitchWeightCorrectionFactor * 100).toFixed(1);
    if (sampleLimit) sampleLimit.value = String(settings.repitchSampleDifferenceLimitPct);
    if (typeof window.renderPitchTable === 'function') window.renderPitchTable();
    recalculateAll();
  }

  function recalculateAll() {
    const trigger = id => document.getElementById(id)?.dispatchEvent(new Event('change', { bubbles: true }));
    trigger('pvol');
    trigger('bv');
    trigger('r2v');
  }

  function readPitchTableFromPage() {
    const body = document.getElementById('pitchTableBody');
    if (!body) return cloneSettings(settings).pitchRateTable;
    const table = cloneSettings(DEFAULT_SETTINGS).pitchRateTable;
    body.querySelectorAll('input[data-row][data-type]').forEach(input => {
      const row = Number(input.dataset.row);
      const type = input.dataset.type;
      const n = Number(input.value);
      if (!Number.isFinite(n) || n <= 0) throw new Error(`${type} pitch rate at ${table[row].plato} °P must be greater than zero.`);
      table[row][type] = n;
    });
    return table;
  }

  function collectSettingsFromPage() {
    const correctionInput = document.getElementById('pitchWeightCorrectionSetting');
    const legacyInput = document.getElementById('legacySetting');
    const sampleInput = document.getElementById('repitchSampleDifferenceSetting');
    const factor = correctionInput ? Number(correctionInput.value) / 100 : settings.pitchWeightCorrectionFactor;
    const sampleLimit = sampleInput ? Number(sampleInput.value) : settings.repitchSampleDifferenceLimitPct;
    const candidate = {
      pitchWeightCorrectionFactor: factor,
      apply95ViabilityCompensation: legacyInput ? legacyInput.checked : settings.apply95ViabilityCompensation,
      repitchSampleDifferenceLimitPct: sampleLimit,
      pitchRateTable: readPitchTableFromPage(),
    };
    if (!validSettings(candidate)) throw new Error('One or more company-wide maintenance settings are invalid.');
    return cloneSettings(candidate);
  }

  async function ensureAdminPassword() {
    if (adminPassword) return adminPassword;
    const entered = window.prompt('Maintenance password required to save company-wide settings:\nHint: Just call me. -BS');
    if (entered === null) throw new Error('Company-wide save cancelled.');
    try {
      await api({ action: 'verify', password: entered });
      adminPassword = entered;
      return entered;
    } catch (error) {
      adminPassword = null;
      throw error;
    }
  }

  async function saveCompanySettings(nextSettings = null) {
    try {
      const password = await ensureAdminPassword();
      const candidate = nextSettings ? cloneSettings(nextSettings) : collectSettingsFromPage();
      setStatus('Saving company-wide settings…');
      const payload = await api({ action: 'save', password, settings: candidate });
      if (!validSettings(payload.settings)) throw new Error('Server returned invalid settings after save.');
      settings = cloneSettings(payload.settings);
      updatedAt = payload.updated_at || new Date().toISOString();
      cacheSettings();
      applySettingsToPage();
      setStatus(`Company-wide settings saved${updatedAt ? ` at ${new Date(updatedAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}` : ''}.`);
    } catch (error) {
      if (/Incorrect maintenance password/i.test(error.message)) adminPassword = null;
      setStatus(error.message);
      applySettingsToPage();
    }
  }

  async function unlockMaintenanceCompanyWide(button) {
    if (sessionStorage.getItem(MAINTENANCE_SESSION_KEY) === 'true') {
      if (typeof window.setMaintenanceControlsEnabled === 'function') window.setMaintenanceControlsEnabled(true);
      if (typeof window.activateSection === 'function') window.activateSection(document.getElementById('settings'), button);
      return;
    }
    const password = window.prompt('Maintenance password:\nHint: Just call me. -BS');
    if (password === null) return;
    try {
      await api({ action: 'verify', password });
      adminPassword = password;
      sessionStorage.setItem(MAINTENANCE_SESSION_KEY, 'true');
      button.textContent = 'Maintenance';
      if (typeof window.setMaintenanceControlsEnabled === 'function') window.setMaintenanceControlsEnabled(true);
      setStatus('Maintenance unlocked. Changes on this page are company-wide.');
      if (typeof window.activateSection === 'function') window.activateSection(document.getElementById('settings'), button);
    } catch (error) {
      window.alert(`${error.message}\n\nHint: Just call me. -BS`);
    }
  }

  async function changePasswordCompanyWide() {
    const current = document.getElementById('currentMaintenancePassword')?.value || '';
    const next = document.getElementById('newMaintenancePassword')?.value || '';
    const confirmation = document.getElementById('confirmMaintenancePassword')?.value || '';
    if (!current || !next || !confirmation) return setStatus('Enter the current password, new password, and confirmation.');
    if (next.length < 8) return setStatus('The new password must contain at least 8 characters.');
    if (next !== confirmation) return setStatus('The new passwords do not match.');
    try {
      await api({ action: 'changePassword', password: current, newPassword: next });
      adminPassword = next;
      ['currentMaintenancePassword','newMaintenancePassword','confirmMaintenancePassword'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
      setStatus('Maintenance password changed company-wide.');
    } catch (error) {
      setStatus(error.message);
    }
  }

  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target.closest('button') : null;
    if (!target) return;
    if (target.closest('#nav') && target.textContent.includes('Maintenance')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      unlockMaintenanceCompanyWide(target);
      return;
    }
    if (target.id === 'savePitchTable') {
      event.preventDefault(); event.stopImmediatePropagation(); saveCompanySettings(); return;
    }
    if (target.id === 'resetPitchTable') {
      event.preventDefault(); event.stopImmediatePropagation();
      settings.pitchRateTable = cloneSettings(DEFAULT_SETTINGS).pitchRateTable;
      if (typeof window.renderPitchTable === 'function') window.renderPitchTable();
      saveCompanySettings(settings);
      return;
    }
    if (target.id === 'changeMaintenancePassword') {
      event.preventDefault(); event.stopImmediatePropagation(); changePasswordCompanyWide(); return;
    }
    if (target.id === 'lockMaintenance') adminPassword = null;
  }, true);

  document.addEventListener('change', event => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
    if (!['legacySetting','pitchWeightCorrectionSetting','repitchSampleDifferenceSetting'].includes(target.id)) return;
    event.stopImmediatePropagation();
    saveCompanySettings();
  }, true);

  loadCache();
  setTimeout(() => {
    updateMaintenanceCopy();
    applySettingsToPage();
    loadSharedSettings();
  }, 0);
  setInterval(() => loadSharedSettings({ silent: true }), 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadSharedSettings({ silent: true }); });

  window.TSBCompanyConfig = Object.freeze({ load: loadSharedSettings, save: saveCompanySettings, get: () => cloneSettings(settings) });
}());
