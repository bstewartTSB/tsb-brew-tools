(function loadYeastCalculations() {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    const core = require('./calculations-core.js');
    const repitching = require('./repitching.js');
    module.exports = Object.freeze({ ...core, ...repitching });
    return;
  }
  const source = document.currentScript && document.currentScript.src ? document.currentScript.src : 'calculations.js';
  const base = source.slice(0, source.lastIndexOf('/') + 1);
  document.write(`<script src="${base}calculations-core.js"></script>`);
  document.write(`<script src="${base}repitching.js"></script>`);
  document.write(`<script src="${base}shared-config.js"></script>`);
}());
