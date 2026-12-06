// ================================================================================
// RaceLab AI Enhancements - AllInOne_NR2003 V1.0.22
// ================================================================================
// This module provides the following enhancements:
// 1. Protected Lines Stay On - AI teammates/allies stay together entire race
// 2. AI Superspeedway Aggression - More passing on superspeedways with Projected Line
// 3. Random Lane Speed Boosts - Variable 80-100% drafting behavior (80-100%, random timing)

'use strict';

let protectedLinesStayOn = true;          // FEATURE 1: Stay together entire race
let superspeedwayAggression = 'aggressive'; // FEATURE 2: More passing on superspeedways (1.5x multiplier)
let randomSpeedBoosts = false;            // FEATURE 3: Variable lane speed boosts (80-100%)
let speedBoostMinPercent = 80;
let speedBoostMaxPercent = 100;

// ================================================================================
// Feature 1: Protected Lines Stay On For Whole Race
// AI teammates/allies stay together for the entire race instead of being reset
// after cautions or pace car periods.
// ================================================================================
function enableProtectedLinesStayOn(enable) {
  protectedLinesStayOn = (enable === true || enable === 'true' || enable === '1');
  console.log('[RaceLab] Protected Lines Stay On:', protectedLinesStayOn);
}

// Check if we should remove protected lines after certain events
function shouldRemoveProtectedLines() {
  return !protectedLinesStayOn;
}

// ================================================================================
// Feature 2: AI Superspeedway Aggression
// When enabled, AI passes more aggressively on superspeedways (Daytona, Talladega)
// when the Projected Line broadcast overlay is active.
// Options: aggressive (1.5x), normal (1.0x), disabled (0.75x)
// ================================================================================
function getSuperspeedwayAggressionFactor() {
  switch (superspeedwayAggression) {
    case 'aggressive': return 1.5;
    case 'normal': return 1.0;
    case 'disabled': return 0.75;
    default: return 1.0;
  }
}

function applySuperspeedwayAggressionBoost() {
  const factor = getSuperspeedwayAggressionFactor();
  console.log(`[RaceLab] Superspeedway Aggression Boost applied (${factor}x)`);
  return factor;
}

// ================================================================================
// Feature 3: Random Lane Speed Boosts
// When enabled, lane speed boosts vary between 80-100% with variable frequency
// instead of being fixed at exactly 120%. This adds more realism.
// Options: random (variable), fixed (consistent 120%), disabled (no changes)
// ================================================================================
function getRandomLaneSpeedBoost() {
  if (!randomSpeedBoosts) {
    // Fixed mode - always 120% boost
    return 1.2;
  }
  
  // Random mode - 80-100% with variable frequency
  const minPercent = speedBoostMinPercent / 100.0;
  const maxPercent = speedBoostMaxPercent / 100.0;
  const randomBoost = Math.random() * (maxPercent - minPercent) + minPercent;
  
  console.log(`[RaceLab] Random Lane Speed Boost: ${randomBoost.toFixed(2)} (${randomBoost * 100.toFixed(0)}%)`);
  return randomBoost;
}

// ================================================================================
// Configuration Functions
// ================================================================================
function loadConfig(config) {
  if (config && config.protectedLinesStayOn !== undefined) {
    protectedLinesStayOn = config.protectedLinesStayOn === true || 
                          config.protectedLinesStayOn === 'true' || 
                          config.protectedLinesStayOn === '1';
    console.log(`[RaceLab] Config loaded - Protected Lines Stay On: ${protectedLinesStayOn}`);
  }
  
  if (config && config.superspeedwayAggression !== undefined) {
    superspeedwayAggression = config.superspeedwayAggression;
    console.log(`[RaceLab] Config loaded - Superspeedway Aggression: ${superspeedwayAggression}`);
  }
  
  if (config && config.randomSpeedBoosts !== undefined) {
    randomSpeedBoosts = config.randomSpeedBoosts === 'random';
    speedBoostMinPercent = parseInt(config.advancedOptions?.speedBoostMinPercent || 80, 10);
    speedBoostMaxPercent = parseInt(config.advancedOptions?.speedBoostMaxPercent || 100, 10);
    console.log(`[RaceLab] Config loaded - Random Speed Boosts: ${randomSpeedBoosts}, Range: ${speedBoostMinPercent}-${speedBoostMaxPercent}%`);
  }
}

function applyConfig(config) {
  loadConfig(config);
}

// ================================================================================
// Module Export
// ================================================================================
module.exports = {
  enableProtectedLinesStayOn,
  shouldRemoveProtectedLines,
  getSuperspeedwayAggressionFactor,
  applySuperspeedwayAggressionBoost,
  getRandomLaneSpeedBoost,
  loadConfig,
  applyConfig,
  protectedLinesStayOn,
  superspeedwayAggression,
  randomSpeedBoosts,
};
