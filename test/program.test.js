import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseRecipientsCsv, validateProgram, commitmentHash, verifyCommitment,
  reconcileReport, reportCsv, DEMO_PROGRAM, DEMO_ENTRIES,
} from "../src/program.js";
import { buildEnvelopePlan } from "../src/claimable.js";

const program = {
  name: "Test Grants", total: "300", asset: "XLM",
  conditions: "Verified student", claimDeadline: "2027-01-15T00:00:00Z",
};
const csv = "id,address,amount\ns-1,," + "100\ns-2," + "G" + "B".repeat(55) + ",200\n";

test("CSV parse + allocation must sum exactly to program total", () => {
  const recipients = parseRecipientsCsv(csv);
  assert.equal(recipients.length, 2);
  assert.equal(recipients[0].address, null);
  validateProgram(program, recipients);
  assert.throws(
    () => validateProgram({ ...program, total: "301" }, recipients),
    /Allocations sum to 300 but program total is 301/,
  );
  assert.throws(
    () => validateProgram(program, [...recipients, { id: "s-1", amount: "0" }]),
    /Duplicate recipient id/,
  );
});

test("commitment hash is deterministic and order-independent, tamper-evident", () => {
  const recipients = parseRecipientsCsv(csv);
  const h1 = commitmentHash(program, recipients);
  const h2 = commitmentHash(program, [...recipients].reverse());
  assert.equal(h1, h2);
  assert.match(h1, /^[0-9a-f]{64}$/);
  assert.equal(verifyCommitment(program, recipients, h1), true);
  const tampered = recipients.map((r) => (r.id === "s-1" ? { ...r, amount: "101" } : { ...r, amount: "199" }));
  assert.equal(verifyCommitment(program, tampered, h1), false);
});

test("report reconciliation: buckets sum back to allocated", () => {
  const report = reconcileReport(DEMO_PROGRAM, DEMO_ENTRIES);
  assert.equal(report.allocated, "1000");
  assert.equal(report.claimed, "450");
  assert.equal(report.pending, "400");
  assert.equal(report.expired, "100");
  assert.equal(report.returned, "50");
  const out = reportCsv(DEMO_PROGRAM, DEMO_ENTRIES);
  assert.match(out, /student-001/);
  assert.match(out, /commitment_sha256,[0-9a-f]{64}/);
});

test("envelope plan: predicates, awaiting address, on-chain commitment field", () => {
  const plan = buildEnvelopePlan(DEMO_PROGRAM, DEMO_ENTRIES);
  assert.equal(plan.envelopes.length, 8);
  assert.equal(plan.onChainCommitment.memoType, "hash");
  assert.equal(plan.onChainCommitment.status, "not_recorded_yet");
  // live testnet demo: every recipient has a real address + envelope
  assert.ok(plan.envelopes.every((e) => e.status === "ready_to_create"));
  const awaitingPlan = buildEnvelopePlan(program, parseRecipientsCsv(csv));
  assert.equal(awaitingPlan.envelopes.find((e) => e.recipientId === "s-1").status, "awaiting_address");
  const ready = plan.envelopes.find((e) => e.recipientId === "student-001");
  assert.equal(ready.claimants[0].predicate.type, "before_absolute_time");
  assert.equal(ready.claimants[1].predicate.type, "not_before_absolute_time");
});
