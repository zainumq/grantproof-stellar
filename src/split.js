// Pure split logic. Amounts are handled in stroops (1 XLM = 10^7 stroops)
// with BigInt so a split always sums back to the exact total — no dust lost.
export const STROOPS_PER_UNIT = 10_000_000n;

export function toStroops(amount) {
  const [whole, frac = ""] = String(amount).trim().split(".");
  if (!/^\d+$/.test(whole) || !/^\d{0,7}$/.test(frac)) {
    throw new Error(`Invalid amount (max 7 decimals): ${amount}`);
  }
  return BigInt(whole) * STROOPS_PER_UNIT + BigInt(frac.padEnd(7, "0") || "0");
}

export function fromStroops(stroops) {
  const whole = stroops / STROOPS_PER_UNIT;
  const frac = String(stroops % STROOPS_PER_UNIT).padStart(7, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

const STELLAR_ADDRESS = /^G[A-Z2-7]{55}$/;

/**
 * Split `total` across recipients by basis points (10000 = 100%).
 * Remainder stroops go to the first recipient so the sum is exact.
 */
export function splitPayment(total, recipients) {
  const totalStroops = toStroops(total);
  if (totalStroops <= 0n) throw new Error("Total must be positive");
  if (!Array.isArray(recipients) || recipients.length === 0) {
    throw new Error("At least one recipient is required");
  }
  let bpsSum = 0;
  for (const r of recipients) {
    if (!STELLAR_ADDRESS.test(r.address ?? "")) {
      throw new Error(`Invalid Stellar address: ${r.address}`);
    }
    if (!Number.isInteger(r.bps) || r.bps <= 0 || r.bps > 10000) {
      throw new Error(`Invalid bps for ${r.address}: ${r.bps}`);
    }
    bpsSum += r.bps;
  }
  if (bpsSum !== 10000) throw new Error(`Shares must sum to 10000 bps, got ${bpsSum}`);

  const shares = recipients.map((r) => ({
    address: r.address,
    label: r.label ?? "",
    bps: r.bps,
    stroops: (totalStroops * BigInt(r.bps)) / 10000n,
  }));
  const allocated = shares.reduce((acc, s) => acc + s.stroops, 0n);
  shares[0].stroops += totalStroops - allocated;
  return shares.map((s) => ({ ...s, stroops: s.stroops.toString(), amount: fromStroops(s.stroops) }));
}

/** Claim-link payload: everything a recipient needs to find & claim their share. */
export function claimLink(baseUrl, { balanceId, address, amount, asset = "XLM", expiresAt }) {
  const url = new URL("/claim", baseUrl);
  url.searchParams.set("balance", balanceId ?? "PENDING_TESTNET_TX");
  url.searchParams.set("to", address);
  url.searchParams.set("amount", amount);
  url.searchParams.set("asset", asset);
  if (expiresAt) url.searchParams.set("expires", expiresAt);
  return url.toString();
}
