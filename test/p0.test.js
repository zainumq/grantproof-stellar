import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseRecipientsCsv, validateProgram, escapeCsvCell, reportCsv,
  DEMO_PROGRAM, DEMO_ENTRIES, TESTNET_EVIDENCE,
} from "../src/program.js";
import { mapLiveEntries, liveReport } from "../src/live-report.js";
import { predicateDeadlineUnix } from "../src/stellar.js";
import { buildClaimXdr } from "../src/claimable.js";
import { createGrantProofServer } from "../src/server.js";

const A = "G" + "A".repeat(55);
const B = "G" + "B".repeat(55);
const program = {
  name: "Test Grants", total: "300", asset: "XLM",
  conditions: "Verified student", claimDeadline: "2027-01-15T00:00:00Z",
};

test("duplicate recipient address is rejected (empty addresses are fine)", () => {
  assert.throws(
    () => validateProgram(program, [
      { id: "s-1", address: A, amount: "100" },
      { id: "s-2", address: A, amount: "200" },
    ]),
    /Duplicate recipient address/,
  );
  validateProgram(program, [
    { id: "s-1", address: null, amount: "100" },
    { id: "s-2", address: null, amount: "200" },
  ]);
});

test("past deadline rejected for new rounds, historical rounds stay readable", () => {
  const recipients = parseRecipientsCsv("id,address,amount\ns-1,,300\n");
  const past = { ...program, claimDeadline: "2020-01-01T00:00:00Z" };
  assert.throws(
    () => validateProgram(past, recipients, { requireFutureDeadline: true, now: new Date("2026-12-20T00:00:00Z") }),
    /must be in the future/,
  );
  // Without the flag (evidence/report path) the same program validates.
  validateProgram(past, recipients);
});

test("CSV export neutralizes formula injection and quotes separators", () => {
  assert.equal(escapeCsvCell("=2+5"), "'=2+5");
  assert.equal(escapeCsvCell("+cmd"), "'+cmd");
  assert.equal(escapeCsvCell("-cmd"), "'-cmd");
  assert.equal(escapeCsvCell("@cmd"), "'@cmd");
  assert.equal(escapeCsvCell("\t=cmd"), "'\t=cmd");
  assert.equal(escapeCsvCell('a,"b"'), '"a,""b"""');
  const evil = { ...program, name: "=HYPERLINK(evil)", total: "300" };
  const out = reportCsv(evil, [
    { id: "=evil-id", address: A, amount: "100", status: "pending" },
    { id: "s-2", address: B, amount: "200", status: "claimed" },
  ]);
  assert.match(out, /'=evil-id/);
  assert.match(out, /'=HYPERLINK/);
  assert.doesNotMatch(out, /\n=evil/);
});

test("live mapping: pending past deadline becomes expired, claimed/returned untouched", () => {
  const pendingIds = DEMO_ENTRIES.filter((e) => e.status === "pending").map((e) => e.balanceId);
  const before = liveReport(DEMO_PROGRAM, DEMO_ENTRIES, pendingIds, new Date("2026-12-20T00:00:00Z"));
  assert.equal(before.pending, "400");
  assert.equal(before.rows.find((r) => r.id === "student-003").statusSource, "horizon");

  const after = liveReport(DEMO_PROGRAM, DEMO_ENTRIES, pendingIds, new Date("2026-12-28T00:00:00Z"));
  assert.equal(after.pending, "0");
  assert.equal(after.expired, "500"); // 100 already expired + 400 newly expired
  assert.equal(after.claimed, "450");
  assert.equal(after.returned, "50");
  assert.equal(after.allocated, "1000");
});

test("live mapping: missing balance never invents claimed/returned", () => {
  const mapped = mapLiveEntries(DEMO_PROGRAM, DEMO_ENTRIES, [], new Date("2026-12-20T00:00:00Z"));
  const s3 = mapped.find((e) => e.id === "student-003");
  assert.equal(s3.status, "pending"); // not "claimed" without proof
  assert.equal(s3.horizonDiscrepancy, true);
  assert.equal(mapped.find((e) => e.id === "student-001").status, "claimed");
  assert.equal(mapped.find((e) => e.id === "student-007").status, "returned");
});

test("live mapping: static fallback still expires stale pending", () => {
  const report = liveReport(DEMO_PROGRAM, DEMO_ENTRIES, null, new Date("2026-12-28T00:00:00Z"));
  assert.equal(report.pending, "0");
  assert.equal(report.rows.find((r) => r.id === "student-003").existsOnHorizon, null);
});

test("predicate deadline extraction ignores the reclaim NOT branch", () => {
  // Real Horizon shape:
  assert.equal(
    predicateDeadlineUnix({ abs_before: "2026-12-27T12:12:40Z", abs_before_epoch: "1798373560" }),
    1798373560,
  );
  assert.equal(predicateDeadlineUnix({ not: { abs_before_epoch: "1798373560" } }), null);
  assert.equal(predicateDeadlineUnix({ before_absolute_time: "1798761600" }), 1798761600);
  assert.equal(predicateDeadlineUnix({ unconditional: true }), null);
});

test("unsigned claim XDR builds without any secret", async (t) => {
  try {
    await import("@stellar/stellar-sdk");
  } catch {
    t.skip("stellar-sdk not installed");
    return;
  }
  const balanceId = DEMO_ENTRIES[2].balanceId;
  const built = await buildClaimXdr({ address: DEMO_ENTRIES[2].address, balanceId, sequence: "12345" });
  assert.equal(built.signed, false);
  assert.equal(built.submitted, false);
  assert.match(built.xdr, /^[A-Za-z0-9+/=]+$/);
  await assert.rejects(() => buildClaimXdr({ address: "nope", balanceId, sequence: "1" }), /Invalid Stellar address/);
  await assert.rejects(
    () => buildClaimXdr({ address: DEMO_ENTRIES[2].address, balanceId: "zz", sequence: "1" }),
    /Invalid claimable balance id/,
  );
});

// --- API tests with a mocked Horizon (no network) ---
function mockHorizon({ liveIds = [], account = null, balances = [] } = {}) {
  return async (url) => {
    const u = String(url);
    const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });
    if (u.includes("/claimable_balances?claimant=" + TESTNET_EVIDENCE.organizer)) {
      return reply(200, { _embedded: { records: liveIds.map((id) => ({ id, amount: "1", asset: "native", sponsor: TESTNET_EVIDENCE.organizer, claimants: [] })) } });
    }
    if (u.includes("/claimable_balances?claimant=")) {
      return reply(200, { _embedded: { records: balances } });
    }
    if (u.includes("/accounts/")) {
      return account ? reply(200, account) : reply(404, {});
    }
    return reply(404, {});
  };
}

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

test("API validate rejects past deadline; verify reports match and mismatch", async () => {
  await withServer({ fetchImpl: mockHorizon(), now: () => new Date("2026-12-20T00:00:00Z") }, async (base) => {
    const csv = "id,address,amount\ns-1,,300\n";
    const past = await fetch(`${base}/api/program/validate`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ program: { ...program, claimDeadline: "2020-01-01T00:00:00Z" }, csv }),
    });
    assert.equal(past.status, 400);
    assert.match((await past.json()).error, /in the future/);

    const ok = await fetch(`${base}/api/program/validate`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ program, csv }),
    });
    assert.equal(ok.status, 200);
    const { commitmentSha256 } = await ok.json();

    const match = await fetch(`${base}/api/program/verify`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ program, csv, expectedHash: commitmentSha256 }),
    });
    assert.equal((await match.json()).matches, true);

    const tampered = await fetch(`${base}/api/program/verify`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ program: { ...program, total: "301" }, csv: "id,address,amount\ns-1,,301\n", expectedHash: commitmentSha256 }),
    });
    const tamperedBody = await tampered.json();
    assert.equal(tamperedBody.matches, false);
    assert.notEqual(tamperedBody.computedHash, commitmentSha256);
  });
});

test("API live report uses Horizon ids; fallback is labelled when Horizon fails", async () => {
  const pendingIds = DEMO_ENTRIES.filter((e) => e.status === "pending").map((e) => e.balanceId);
  await withServer(
    { fetchImpl: mockHorizon({ liveIds: pendingIds }), now: () => new Date("2026-12-28T00:00:00Z") },
    async (base) => {
      const body = await (await fetch(`${base}/api/report/live`)).json();
      assert.equal(body.dataSource, "horizon-testnet");
      assert.equal(body.report.pending, "0");
      assert.equal(body.report.expired, "500");
    },
  );
  await withServer(
    { fetchImpl: async () => { throw new Error("network down"); }, now: () => new Date("2026-12-20T00:00:00Z") },
    async (base) => {
      const body = await (await fetch(`${base}/api/report/live`)).json();
      assert.equal(body.dataSource, "static-evidence-fallback");
      assert.match(body.horizonError, /network down/);
      assert.equal(body.report.pending, "400");
    },
  );
});

test("API claim check filters to GrantProof envelopes and reports deadline", async () => {
  const recipient = DEMO_ENTRIES[2]; // student-003, pending
  const deadlineUnix = Math.floor(Date.parse("2026-12-27T12:12:40Z") / 1000);
  const balances = [
    {
      id: recipient.balanceId, amount: "150.0000000", asset: "native",
      sponsor: TESTNET_EVIDENCE.organizer,
      claimants: [
        { destination: recipient.address, predicate: { abs_before: "2026-12-27T12:12:40Z", abs_before_epoch: String(deadlineUnix) } },
        { destination: TESTNET_EVIDENCE.organizer, predicate: { not: { abs_before_epoch: String(deadlineUnix) } } },
      ],
    },
    { id: "f".repeat(72), amount: "5", asset: "native", sponsor: B, claimants: [] },
  ];
  await withServer(
    {
      fetchImpl: mockHorizon({
        balances,
        account: { account_id: recipient.address, sequence: "999", balances: [] },
      }),
      now: () => new Date("2026-12-20T00:00:00Z"),
    },
    async (base) => {
      const body = await (await fetch(`${base}/api/claim/check?address=${recipient.address}`)).json();
      assert.equal(body.envelopes.length, 1);
      assert.equal(body.envelopes[0].recipientId, "student-003");
      assert.equal(body.envelopes[0].claimableNow, true);
      assert.equal(body.envelopes[0].claimDeadline, "2026-12-27T12:12:40.000Z");

      const bad = await fetch(`${base}/api/claim/check?address=nope`);
      assert.equal(bad.status, 400);
    },
  );
});
