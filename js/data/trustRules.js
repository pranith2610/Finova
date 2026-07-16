// Finova — Trust Score Engine Rules Configuration

export const trustRules = {
  // The baseline trust score when a session starts
  defaultBaseline: 95,

  // Thresholds for system decisions based on the trust score
  thresholds: {
    approve: 70,    // Score >= 70: Auto-Approve transaction
    challenge: 40,  // Score 40-69: Challenge user (Step-up Face ID / OTP)
    block: 40       // Score < 40: Block transaction and trigger high-severity alert
  },

  // Base rules mapping event types to score deltas and analyst reasons
  events: {
    login: {
      baseDelta: 0,
      reason: "Session initialized from a known device and location."
    },
    new_device_login: {
      baseDelta: -15,
      reason: "Login from new/unrecognized device. Device has never been seen before for this customer."
    },
    password_reset: {
      baseDelta: -15,
      reason: "Password reset performed. Password resets are common during account takeover."
    },
    add_beneficiary: {
      baseDelta: -15,
      reason: "New beneficiary added. Fraudsters often add a payee before transferring funds."
    },
    transaction: {
      // Configuration for transactions
      largeThreshold: 200000,
      
      // Contextual deltas for transactions depending on the number of prior risky actions in the session
      // Risky actions = (new_device_login, password_reset, add_beneficiary)
      largeContextualDeltas: {
        0: -5,   // Large transfer in clean session (score: 95 -> 90: Auto-Approve)
        1: -10,  // Large transfer with 1 suspicious indicator (score drops slightly more)
        2: -15,  // Large transfer with 2 suspicious indicators
        3: -25   // Large transfer with 3 suspicious indicators stacked (score: 50 -> 25: Block)
      },
      
      // Standard delta for small/routine transfers
      routineDelta: 0,
      
      // Explanations for different situations
      reasons: {
        routine: "Routine transaction amount is consistent with customer history.",
        largeClean: "Large transaction attempted, but session history shows no security anomalies. Auto-approved.",
        largeRisky: "Large transfer attempted after multiple critical security anomalies in the same session. Suspected Account Takeover (ATO)."
      }
    }
  }
};
