'use strict';

// Stable, filesystem-safe key shared by the Series Editor and broadcast art lookup.
function driverImageSlug(name) {
  return String(name == null ? '' : name)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

module.exports = { driverImageSlug };
