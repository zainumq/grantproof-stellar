// Gate 4 cross-check, READ-ONLY: does the public report match Horizon?
// Fetches every evidence transaction + the organizer's claimable balances
// from Horizon testnet and compares them against the live public report
// (https://grantproof-stellar.pages.dev/api/report/live):
//   - commitment tx memo hash == commitmentSha256, source == organizer,
//     ledger before both create-envelope txs
//   - create txs carry create_claimable_balance ops matching each recipient
//     (amount + recipient claimant + organizer reclaim claimant)
//   - claim/reclaim txs carry a claim_claimable_balance op for the right
//     balance id, sourced by the recipient (organizer for the reclaim)
//   - envelopes Horizon still lists == report rows with existsOnHorizon
//   - per-recipient status + reconciliation buckets match the report
// No keys, no signing, no submission. Exit 1 on any mismatch.
import { TESTNET_EVIDENCE as ev, DEMO_PROGRAM, DEMO_ENTRIES, commitmentHash } from "../src/program.js";
import { TESTNET, fetchClaimableBalances } from "../src/stellar.js";

const REPORT_URL = process.env.GRANTPROOF_REPORT_URL ?? "https://grantproof-stellar.pages.dev/api/report/live";
let failures = 0;
function check(label, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}
async function horizon(path) {
  const res = await fetch(`${TESTNET.horizonUrl}${path}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Horizon ${res.status} ${path}`);
  return res.json();
}
const opsOf = async (hash) =>
  (await horizon(`/transactions/${hash}/operations?limit=100`))._embedded?.records ?? [];

// --- live public report ---
const reportRes = await fetch(REPORT_URL, { signal: AbortSignal.timeout(15000) });
if (!reportRes.ok) throw new Error(`report ${reportRes.status} ${REPORT_URL}`);
const live = await reportRes.json();
console.log(`report: ${REPORT_URL} dataSource=${live.dataSource} checkedAt=${live.checkedAt}`);
check("report dataSource is horizon-testnet", live.dataSource === "horizon-testnet", live.dataSource);
check("report commitment == evidence commitment", live.commitmentSha256 === ev.commitmentSha256);
check(
  "commitment recomputes from published list",
  commitmentHash(DEMO_PROGRAM, DEMO_ENTRIES) === ev.commitmentSha256,
);

// --- commitment tx ---
const commitment = await horizon(`/transactions/${ev.commitmentTx.hash}`);
const memoHex = commitment.memo_type === "hash"
  ? Buffer.from(commitment.memo, "base64").toString("hex")
  : null;
check("commitment tx successful", commitment.successful === true);
check("commitment tx ledger matches evidence", commitment.ledger === ev.commitmentTx.ledger, `ledger ${commitment.ledger}`);
check("commitment memo hash == commitmentSha256", memoHex === ev.commitmentSha256);
check("commitment source == organizer", commitment.source_account === ev.organizer);
check(
  "commitment ledger before both create txs",
  commitment.ledger < ev.createTxs.acceleratedExpiry.ledger && commitment.ledger < ev.createTxs.main.ledger,
  `${commitment.ledger} < ${ev.createTxs.acceleratedExpiry.ledger}/${ev.createTxs.main.ledger}`,
);

// --- create txs: one create_claimable_balance op per recipient ---
for (const [label, createTx] of Object.entries(ev.createTxs)) {
  const tx = await horizon(`/transactions/${createTx.hash}`);
  check(`create tx (${label}) successful + ledger`, tx.successful === true && tx.ledger === createTx.ledger,
    `ledger ${tx.ledger}`);
}
const createOpsByTx = new Map();
for (const r of ev.recipients) {
  if (!createOpsByTx.has(r.allocationTx)) createOpsByTx.set(r.allocationTx, await opsOf(r.allocationTx));
  const ops = createOpsByTx.get(r.allocationTx).filter((o) => o.type === "create_claimable_balance");
  const mine = ops.find((o) =>
    Number(o.amount) === Number(r.amount) &&
    (o.claimants ?? []).some((c) => c.destination === r.address));
  check(`create op for ${r.id} (${r.amount} XLM)`, Boolean(mine));
  if (mine) {
    check(`  ${r.id} organizer is reclaim claimant`,
      (mine.claimants ?? []).some((c) => c.destination === ev.organizer));
  }
}

// --- claim / reclaim txs ---
for (const r of ev.recipients.filter((x) => x.claimTx)) {
  const tx = await horizon(`/transactions/${r.claimTx}`);
  const ops = await opsOf(r.claimTx);
  const op = ops.find((o) => o.type === "claim_claimable_balance" && o.balance_id === r.balanceId);
  const expectedSource = r.status === "returned" ? ev.organizer : r.address;
  check(`${r.id} ${r.status} tx successful`, tx.successful === true, `ledger ${tx.ledger}`);
  if (r.claimLedger) check(`  ${r.id} ledger matches evidence`, tx.ledger === r.claimLedger);
  check(`  ${r.id} claim op for its balance id`, Boolean(op));
  check(`  ${r.id} tx source is ${r.status === "returned" ? "organizer (reclaim)" : "recipient"}`,
    tx.source_account === expectedSource);
}

// --- claimable balances still on Horizon vs report rows ---
const horizonBalances = await fetchClaimableBalances(ev.organizer);
const horizonIds = new Set(horizonBalances.map((b) => b.id));
const rows = live.report.rows;
for (const r of ev.recipients) {
  const row = rows.find((x) => x.id === r.id);
  check(`${r.id} existsOnHorizon matches Horizon`, row?.existsOnHorizon === horizonIds.has(r.balanceId),
    `report=${row?.existsOnHorizon} horizon=${horizonIds.has(r.balanceId)}`);
  check(`  ${r.id} no horizon discrepancy`, row?.horizonDiscrepancy === false);
}
check("liveBalanceCount matches Horizon", live.liveBalanceCount === horizonIds.size,
  `report=${live.liveBalanceCount} horizon=${horizonIds.size}`);

// --- statuses + reconciliation (pending past deadline displays expired) ---
const now = Date.now();
const expectedBuckets = { claimed: 0, pending: 0, expired: 0, returned: 0 };
for (const r of ev.recipients) {
  const deadline = r.id === "student-006" || r.id === "student-007"
    ? ev.acceleratedExpiryDeadline
    : ev.mainDeadline;
  const expected = r.status === "pending" && now > Date.parse(deadline) ? "expired" : r.status;
  expectedBuckets[expected] += Number(r.amount);
  const row = rows.find((x) => x.id === r.id);
  check(`${r.id} status ${expected}`, row?.status === expected, `report=${row?.status}`);
}
const rep = live.report;
check("reconciliation allocated", Number(rep.allocated) === Number(ev.program.total), rep.allocated);
for (const bucket of Object.keys(expectedBuckets)) {
  check(`reconciliation ${bucket} = ${expectedBuckets[bucket]}`,
    Number(rep[bucket]) === expectedBuckets[bucket], `report=${rep[bucket]}`);
}
check("buckets sum to allocated",
  Number(rep.claimed) + Number(rep.pending) + Number(rep.expired) + Number(rep.returned) === Number(rep.allocated),
  `${rep.claimed}+${rep.pending}+${rep.expired}+${rep.returned}=${rep.allocated}`);

console.log(failures === 0 ? "\nGate 4: ALL CHECKS PASS" : `\nGate 4: ${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
