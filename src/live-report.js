// Live report mapping: static evidence + Horizon existence check.
//
// Honesty rules:
// - "claimed" / "returned" only ever come from the recorded evidence
//   (a claim/reclaim tx hash). A balance disappearing from Horizon is NOT
//   proof of who claimed it, so absence never invents those statuses.
// - Horizon proves a claimable balance still exists. If it exists and the
//   claim deadline has passed, a "pending" envelope is shown "expired"
//   (still on-chain, reclaimable by the organizer — not yet returned).
// - If Horizon is unreachable, callers fall back to the static evidence and
//   must label the source as such; deadline expiry is still applied so a
//   stale "pending" never survives its deadline.
import { reconcileReport } from "./program.js";

/**
 * Map evidence entries to display statuses.
 * @param program demo program (claimDeadline = main deadline)
 * @param entries evidence entries (status, balanceId, optional claimDeadline)
 * @param liveBalanceIds Set/array of balance ids Horizon says still exist,
 *   or null when Horizon could not be checked (static fallback).
 * @param now Date used for deadline comparison (injectable for tests)
 */
export function mapLiveEntries(program, entries, liveBalanceIds, now = new Date()) {
  const live = liveBalanceIds === null ? null : new Set(liveBalanceIds);
  return entries.map((e) => {
    const deadline = e.claimDeadline ?? program.claimDeadline;
    const pastDeadline = now.getTime() > Date.parse(deadline);
    const existsOnHorizon = live === null ? null : live.has(e.balanceId);
    let status = e.status ?? "pending";
    let statusSource = "evidence";
    if (status === "pending" && pastDeadline) {
      status = "expired";
      statusSource = existsOnHorizon ? "horizon+deadline" : "evidence+deadline";
    } else if (status === "pending" && existsOnHorizon) {
      statusSource = "horizon";
    } else if (status === "expired" && existsOnHorizon) {
      statusSource = "horizon";
    }
    return {
      ...e,
      status,
      evidenceStatus: e.status ?? "pending",
      statusSource,
      existsOnHorizon,
      // A pending/expired envelope Horizon cannot find is a discrepancy to
      // surface, not a claim to invent.
      horizonDiscrepancy:
        existsOnHorizon === false && ["pending", "expired"].includes(e.status ?? "pending"),
    };
  });
}

/** Reconciled report with live-mapped statuses and per-row provenance. */
export function liveReport(program, entries, liveBalanceIds, now = new Date()) {
  const mapped = mapLiveEntries(program, entries, liveBalanceIds, now);
  const report = reconcileReport(program, mapped);
  const byId = new Map(mapped.map((e) => [e.id, e]));
  report.rows = report.rows.map((r) => {
    const e = byId.get(r.id);
    return {
      ...r,
      evidenceStatus: e.evidenceStatus,
      statusSource: e.statusSource,
      existsOnHorizon: e.existsOnHorizon,
      horizonDiscrepancy: e.horizonDiscrepancy,
      claimDeadline: e.claimDeadline ?? program.claimDeadline,
    };
  });
  return report;
}
