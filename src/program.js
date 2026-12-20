// GrantProof core model: one grant program, one recipient list, one public report.
// Pure logic only — no keys, no network, no signing anywhere in this module.
import { createHash } from "node:crypto";
import { toStroops, fromStroops } from "./split.js";
import evidence from "./testnet-evidence.json" with { type: "json" };

export const STELLAR_ADDRESS = /^G[A-Z2-7]{55}$/;
export const STATUSES = ["claimed", "pending", "expired", "returned"];

/** Parse recipient CSV: header row `id,address,amount` (address may be empty). */
export function parseRecipientsCsv(csv) {
  const lines = String(csv).trim().split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error("CSV needs a header row and at least one recipient");
  const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const idx = { id: header.indexOf("id"), address: header.indexOf("address"), amount: header.indexOf("amount") };
  if (idx.id < 0 || idx.amount < 0) throw new Error("CSV header must include id and amount columns");
  return lines.slice(1).map((line, n) => {
    const cells = line.split(",").map((c) => c.trim());
    const r = {
      id: cells[idx.id] ?? "",
      address: idx.address >= 0 ? cells[idx.address] || null : null,
      amount: cells[idx.amount] ?? "",
    };
    if (!r.id) throw new Error(`Row ${n + 2}: missing recipient id`);
    return r;
  });
}

/**
 * Validate a program + recipient list. Throws with a precise message on the
 * first problem; returns normalized recipients (amounts in stroops) on success.
 * The hard rule: allocations must sum EXACTLY to the program total.
 */
export function validateProgram(program, recipients, { now = new Date(), requireFutureDeadline = false } = {}) {
  if (!program?.name?.trim()) throw new Error("Program name is required");
  if (!program?.asset?.trim()) throw new Error("Program asset is required");
  if (!program?.claimDeadline || Number.isNaN(Date.parse(program.claimDeadline))) {
    throw new Error("Program claimDeadline must be a valid ISO date");
  }
  // Historical rounds (the published testnet evidence) must stay readable
  // after their deadline, so a future deadline is only enforced when a new
  // round is being validated for creation.
  if (requireFutureDeadline && Date.parse(program.claimDeadline) <= now.getTime()) {
    throw new Error("Program claimDeadline must be in the future for a new round");
  }
  const totalStroops = toStroops(program.total);
  if (totalStroops <= 0n) throw new Error("Program total must be positive");
  if (!Array.isArray(recipients) || recipients.length === 0) {
    throw new Error("At least one recipient is required");
  }
  const seen = new Set();
  const seenAddresses = new Set();
  const normalized = recipients.map((r) => {
    if (!r.id?.trim()) throw new Error("Every recipient needs a pseudonymous id");
    if (seen.has(r.id)) throw new Error(`Duplicate recipient id: ${r.id}`);
    seen.add(r.id);
    if (r.address && !STELLAR_ADDRESS.test(r.address)) {
      throw new Error(`Invalid Stellar address for ${r.id}: ${r.address}`);
    }
    if (r.address) {
      if (seenAddresses.has(r.address)) throw new Error(`Duplicate recipient address: ${r.address}`);
      seenAddresses.add(r.address);
    }
    const stroops = toStroops(r.amount);
    if (stroops <= 0n) throw new Error(`Amount for ${r.id} must be positive`);
    return { id: r.id, address: r.address ?? null, amount: fromStroops(stroops), stroops: stroops.toString() };
  });
  const allocated = normalized.reduce((acc, r) => acc + BigInt(r.stroops), 0n);
  if (allocated !== totalStroops) {
    throw new Error(
      `Allocations sum to ${fromStroops(allocated)} but program total is ${fromStroops(totalStroops)}`,
    );
  }
  return { totalStroops: totalStroops.toString(), recipients: normalized };
}

/**
 * Canonical allocation document: the exact bytes the commitment hash covers.
 * Recipients sorted by id, amounts as integer stroops — so anyone with the
 * same list recomputes the same hash, byte for byte.
 */
export function canonicalAllocation(program, recipients) {
  const { recipients: normalized } = validateProgram(program, recipients);
  const doc = {
    v: 1,
    program: program.name.trim(),
    asset: program.asset.trim(),
    totalStroops: toStroops(program.total).toString(),
    claimDeadline: new Date(program.claimDeadline).toISOString(),
    conditions: (program.conditions ?? "").trim(),
    recipients: [...normalized]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((r) => ({ id: r.id, address: r.address, stroops: r.stroops })),
  };
  return JSON.stringify(doc);
}

/** SHA-256 commitment over the canonical allocation. Recorded on-chain
 *  (as a transaction memo hash) BEFORE any funds move, so the allocation
 *  cannot be quietly rewritten afterwards. */
export function commitmentHash(program, recipients) {
  return createHash("sha256").update(canonicalAllocation(program, recipients), "utf8").digest("hex");
}

/** Recompute and compare — the public verification anyone can run. */
export function verifyCommitment(program, recipients, expectedHash) {
  return commitmentHash(program, recipients) === String(expectedHash).toLowerCase();
}

/**
 * Reconcile the public report. `entries` carry a status per recipient.
 * Invariant: claimed + pending + expired + returned === allocated.
 */
export function reconcileReport(program, entries) {
  const { recipients } = validateProgram(program, entries);
  const byId = new Map(entries.map((e) => [e.id, e]));
  const buckets = { claimed: 0n, pending: 0n, expired: 0n, returned: 0n };
  const rows = recipients.map((r) => {
    const e = byId.get(r.id);
    const status = e.status ?? "pending";
    if (!STATUSES.includes(status)) throw new Error(`Unknown status for ${r.id}: ${status}`);
    buckets[status] += BigInt(r.stroops);
    return { ...r, status, txHash: e.txHash ?? null, claimTxHash: e.claimTxHash ?? null, balanceId: e.balanceId ?? null };
  });
  const allocated = Object.values(buckets).reduce((a, b) => a + b, 0n);
  const fmt = (v) => fromStroops(v);
  return {
    allocated: fmt(allocated),
    claimed: fmt(buckets.claimed),
    pending: fmt(buckets.pending),
    expired: fmt(buckets.expired),
    returned: fmt(buckets.returned),
    counts: Object.fromEntries(STATUSES.map((s) => [s, rows.filter((r) => r.status === s).length])),
    rows,
  };
}

/**
 * Escape one CSV cell. Besides quoting, neutralize spreadsheet formula
 * injection: a cell starting with = + - @ (or tab/CR before them) is prefixed
 * with a single quote so Excel/Sheets show it as text, never execute it.
 */
export function escapeCsvCell(value) {
  let s = String(value ?? "");
  if (/^[\t\r ]*[=+\-@]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replaceAll('"', '""')}"`;
  return s;
}

export function reportCsv(program, entries) {
  const report = reconcileReport(program, entries);
  const row = (cells) => cells.map(escapeCsvCell).join(",");
  const lines = [
    "recipient_id,address,amount,asset,status,allocation_tx,claim_tx",
    ...report.rows.map((r) =>
      row([r.id, r.address ?? "", r.amount, program.asset, r.status, r.txHash ?? "", r.claimTxHash ?? ""]),
    ),
    row(["# program", program.name]),
    row(["# allocated", report.allocated, "claimed", report.claimed, "pending", report.pending, "expired", report.expired, "returned", report.returned]),
    row(["# commitment_sha256", commitmentHash(program, entries)]),
  ];
  return lines.join("\n") + "\n";
}

/** Live testnet demo round: real Stellar testnet transactions (20 Dec 2026),
 *  loaded from src/testnet-evidence.json. Demo keypairs, testnet XLM only. */
export const TESTNET_EVIDENCE = evidence;
export const DEMO_PROGRAM = evidence.program;
export const DEMO_ENTRIES = evidence.recipients.map((r) => ({
  id: r.id, address: r.address, amount: r.amount, status: r.status,
  txHash: r.allocationTx, claimTxHash: r.claimTx, balanceId: r.balanceId,
  // student-006/007 used the accelerated expiry deadline in the demo run.
  claimDeadline: ["student-006", "student-007"].includes(r.id)
    ? evidence.acceleratedExpiryDeadline
    : evidence.mainDeadline,
}));
