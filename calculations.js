(function loadYeastCalculations() {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    const core = require('./calculations-core.js');
    const repitching = require('./repitching.js');
    module.exports = Object.freeze({ ...core, ...repitching });
    return;
  }
  document.write('<script src="calculations-core.js"></script>');
  document.write('<script src="repitching.js"></script>');
}());
