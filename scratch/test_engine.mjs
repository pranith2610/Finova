// Trust Score Engine Verification Test

import { computeTrustScore, generateNarrativeExplanation } from '../js/lib/trustScore.js';

console.log("=== TRUST SCORE ENGINE VERIFICATION ===");

// 1. Defining the escalating suspicious session events
const suspiciousEvents = [
  {
    type: "new_device_login",
    timestamp: "2026-07-16T12:00:00Z",
    deltaReason: "device never seen before for this customer"
  },
  {
    type: "password_reset",
    timestamp: "2026-07-16T12:01:00Z",
    deltaReason: "password resets are common during account takeover"
  },
  {
    type: "add_beneficiary",
    timestamp: "2026-07-16T12:02:00Z",
    deltaReason: "fraudsters often add a payee before transferring funds"
  },
  {
    type: "transaction",
    timestamp: "2026-07-16T12:03:00Z",
    metadata: { amount: 200000 },
    // will be computed as -25
  }
];

const result = computeTrustScore(suspiciousEvents);

console.log("\nEscalating suspicious session result:");
console.log(`Final Score: ${result.score}`);
console.log(`Decision: ${result.decision}`);
console.log("\nHistory Timeline:");
result.history.forEach(h => {
  console.log(`Step ${h.step}: ${h.action} | Score: ${h.scoreBefore} -> ${h.scoreAfter} | Reason: ${h.reason}`);
});

// Assertions
const expectedScores = [95, 80, 65, 50, 25];
let success = true;

result.history.forEach((h, index) => {
  if (h.scoreAfter !== expectedScores[index]) {
    console.error(`Assertion failed at step ${index}: expected ${expectedScores[index]}, got ${h.scoreAfter}`);
    success = false;
  }
});

if (success) {
  console.log("\nSUCCESS: Calculated score decay pattern matches reference table exactly! (95 -> 80 -> 65 -> 50 -> 25)");
} else {
  console.error("\nFAILURE: Score decay pattern does not match the reference table.");
}

// 2. Normal Session Verification
console.log("\n=== NORMAL SESSION VERIFICATION ===");
const normalEvents = [
  {
    type: "login",
    timestamp: "2026-07-16T12:00:00Z"
  },
  {
    type: "transaction",
    timestamp: "2026-07-16T12:05:00Z",
    metadata: { amount: 15000 }
  }
];

const normalResult = computeTrustScore(normalEvents);
console.log(`Normal Session Final Score: ${normalResult.score}`);
console.log(`Normal Session Decision: ${normalResult.decision}`);

if (normalResult.score >= 90 && normalResult.decision === "APPROVE") {
  console.log("SUCCESS: Normal session stays high and is APPROVED!");
} else {
  console.error("FAILURE: Normal session score or decision is incorrect.");
}

// 3. Large transaction on clean session (Context sensitivity verification)
console.log("\n=== CONTEXT SENSITIVITY VERIFICATION ===");
const largeCleanEvents = [
  {
    type: "login",
    timestamp: "2026-07-16T12:00:00Z"
  },
  {
    type: "transaction",
    timestamp: "2026-07-16T12:05:00Z",
    metadata: { amount: 250000 } // Large transaction, but session is clean
  }
];

const largeCleanResult = computeTrustScore(largeCleanEvents);
console.log(`Large transaction in clean session score: ${largeCleanResult.score}`);
console.log(`Decision: ${largeCleanResult.decision}`);

if (largeCleanResult.score === 90 && largeCleanResult.decision === "APPROVE") {
  console.log("SUCCESS: Large transaction alone in clean session is APPROVED (score 90)!");
} else {
  console.error("FAILURE: Context-sensitive scoring failed for large transaction.");
}

// Test narrative explanation
console.log("\nNarrative explanation for block:");
console.log(generateNarrativeExplanation(result, "Rahul"));
