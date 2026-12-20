// Failure-mode tests: Horizon down / timeout / 5xx, invalid claim checks,
// and balances missing from Horizon. The honesty rule under test: failures
// degrade to clearly labelled evidence or clear errors — never invented
// statuses or numbers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEMO_ENTRIES, TESTNET_EVIDENCE } from "../src/program.js";
import { createGrantProofServer } from "../src/server.js";

async function withServer(options, fn) {
  const server = createGrantProofServer(options);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    server.close();
  }
}

const NOW = () => new Date("2026-12-20T00:00:00Z");

test("failure: Horizon HTTP 500 → labelled static fallback, evidence numbers only", async () => {
  const fetchImpl = async () => ({
    ok: false, status: 500, json: async () => ({ title: "Internal Server Error" }),
  });
  await withServer({ fetchImpl, now: NOW }, async (base) => {
    const res = await fetch(`${base}/api/report/live`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.dataSource, "static-evidence-fallback");
    assert.match(body.horizonError, /Horizon 500/);
    // Exactly the recorded evidence reconciliation — nothing invented.
    assert.equal(body.report.allocated, "1000");
    assert.equal(body.report.claimed, "450");
    assert.equal(body.report.pending, "400");
    assert.equal(body.report.expired, "100");
    assert.equal(body.report.returned, "50");
    assert.equal(body.liveBalanceCount, undefined);
  });
});

test("failure: Horizon timeout/abort → labelled static fallback, not a hang or 500", async () => {
  const fetchImpl = async () => {
    const err = new Error("The operation was aborted due to timeout");
    err.name = "TimeoutError";
    throw err;
  };
  await withServer({ fetchImpl, now: NOW }, async (base) => {
    const body = await (await fetch(`${base}/api/report/live`)).json();
    assert.equal(body.dataSource, "static-evidence-fallback");
    assert.match(body.horizonError, /timeout/i);
    assert.equal(body.report.pending, "400");
    for (const row of body.report.rows) {
      assert.equal(row.existsOnHorizon, null); // unknown, not claimed missing
      assert.equal(row.horizonDiscrepancy, false);
    }
  });
});

test("failure: claim check invalid address and unknown envelope are clear, not invented", async () => {
  const recipient = DEMO_ENTRIES[2];
  const fetchImpl = async (url) => {
    const u = String(url);
    const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });
    if (u.includes("/claimable_balances?claimant=")) {
      return reply(200, { _embedded: { records: [] } }); // no envelopes at all
    }
    if (u.includes("/accounts/")) {
      return reply(200, { account_id: recipient.address, sequence: "999", balances: [] });
    }
    return reply(404, {});
  };
  await withServer({ fetchImpl, now: NOW }, async (base) => {
    const bad = await fetch(`${base}/api/claim/check?address=not-an-address`);
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /Invalid Stellar address/);

    const missing = await fetch(`${base}/api/claim/check?address=`);
    assert.equal(missing.status, 400);

    const none = await fetch(`${base}/api/claim/check?address=${recipient.address}`);
    assert.equal(none.status, 200);
    const body = await none.json();
    assert.deepEqual(body.envelopes, []); // envelope not found → empty, explicit
    assert.equal(body.accountExists, true);
  });
});

test("failure: claim check with Horizon down returns a clear error, no envelopes invented", async () => {
  const fetchImpl = async () => { throw new Error("network down"); };
  await withServer({ fetchImpl, now: NOW }, async (base) => {
    const res = await fetch(`${base}/api/claim/check?address=${DEMO_ENTRIES[2].address}`);
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.error, /network down/);
    assert.equal(body.envelopes, undefined);
  });
});

test("failure: balance missing from Horizon is a labelled discrepancy, never claimed", async () => {
  // Horizon answers, but lists none of the envelopes (e.g. claimed by an
  // unknown party, or Horizon data loss). Pending rows must stay pending
  // with horizonDiscrepancy=true; claimed total must not grow.
  const fetchImpl = async (url) => {
    const u = String(url);
    const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });
    if (u.includes("/claimable_balances?claimant=" + TESTNET_EVIDENCE.organizer)) {
      return reply(200, { _embedded: { records: [] } });
    }
    return reply(404, {});
  };
  await withServer({ fetchImpl, now: NOW }, async (base) => {
    const body = await (await fetch(`${base}/api/report/live`)).json();
    assert.equal(body.dataSource, "horizon-testnet");
    assert.equal(body.liveBalanceCount, 0);
    assert.equal(body.report.claimed, "450"); // unchanged — absence is not proof
    assert.equal(body.report.pending, "400");
    const s3 = body.report.rows.find((r) => r.id === "student-003");
    assert.equal(s3.status, "pending");
    assert.equal(s3.existsOnHorizon, false);
    assert.equal(s3.horizonDiscrepancy, true);
    const discrepancies = body.report.rows.filter((r) => r.horizonDiscrepancy);
    assert.equal(discrepancies.length, 4); // 3 pending + 1 expired still expected on-chain
  });
});

test("commitment provenance is exposed in the API payload", async () => {
  await withServer({ fetchImpl: async () => { throw new Error("unused"); }, now: NOW }, async (base) => {
    const body = await (await fetch(`${base}/api/program`)).json();
    const prov = body.plan.onChainCommitment;
    assert.equal(prov.organizer, TESTNET_EVIDENCE.organizer);
    assert.equal(prov.ledger, 6349036);
    assert.equal(prov.recordedAtUtc, "2026-12-20T12:13:56Z");
    assert.equal(prov.recordedAtWib, "2026-12-20 19:13:56 WIB");
    assert.equal(prov.recordedBeforeEnvelopes, true);
    assert.deepEqual(prov.envelopeLedgers, [6349037, 6349038]);
    assert.match(prov.explorer, /stellar\.expert\/explorer\/testnet\/tx\/dfc6fc49/);
  });
});
