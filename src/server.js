import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import {
  DEMO_PROGRAM, DEMO_ENTRIES, TESTNET_EVIDENCE, STELLAR_ADDRESS, parseRecipientsCsv,
  validateProgram, commitmentHash, verifyCommitment, reconcileReport, reportCsv,
} from "./program.js";
import { buildEnvelopePlan, buildClaimXdr } from "./claimable.js";
import { fetchAccount, fetchClaimableBalances, predicateDeadlineUnix } from "./stellar.js";
import { liveReport } from "./live-report.js";

function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body, null, 2));
}

async function readJson(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return JSON.parse(raw || "{}");
}

function programPayload(report, extra = {}) {
  return {
    program: DEMO_PROGRAM,
    commitmentSha256: commitmentHash(DEMO_PROGRAM, DEMO_ENTRIES),
    report,
    plan: {
      ...buildEnvelopePlan(DEMO_PROGRAM, DEMO_ENTRIES),
      onChainCommitment: {
        memoType: "hash",
        memoValueHex: TESTNET_EVIDENCE.commitmentSha256,
        status: "recorded",
        txHash: TESTNET_EVIDENCE.commitmentTx.hash,
        ledger: TESTNET_EVIDENCE.commitmentTx.ledger,
        explorer: TESTNET_EVIDENCE.commitmentTx.explorer,
        organizer: TESTNET_EVIDENCE.organizer,
        recordedAtUtc: TESTNET_EVIDENCE.commitmentTx.createdAt,
        recordedAtWib: "2026-12-20 19:13:56 WIB",
        recordedBeforeEnvelopes: true,
        envelopeLedgers: [
          TESTNET_EVIDENCE.createTxs.acceleratedExpiry.ledger,
          TESTNET_EVIDENCE.createTxs.main.ledger,
        ],
      },
    },
    evidence: TESTNET_EVIDENCE,
    note: "Stellar testnet round — real tx hashes, demo keypairs, testnet XLM only, not audited.",
    ...extra,
  };
}

/**
 * GrantProof HTTP server. `fetchImpl` is injectable so tests can mock
 * Horizon; production uses the global fetch against Horizon testnet.
 * Nothing here signs or submits a transaction.
 */
export function createGrantProofServer({ fetchImpl = fetch, now = () => new Date() } = {}) {
  return createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    try {
      if (url.pathname === "/" || url.pathname === "/report") {
        const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        return res.end(html);
      }
      if (url.pathname === "/api/program") {
        return json(res, 200, programPayload(reconcileReport(DEMO_PROGRAM, DEMO_ENTRIES), {
          dataSource: "static-evidence",
          checkedAt: TESTNET_EVIDENCE.generatedAt,
        }));
      }
      if (url.pathname === "/api/report/live") {
        const checkedAt = now();
        try {
          // The organizer is a claimant on every envelope (reclaim side),
          // so one Horizon query lists every envelope that still exists.
          const live = await fetchClaimableBalances(TESTNET_EVIDENCE.organizer, fetchImpl);
          const liveIds = live.map((b) => b.id);
          return json(res, 200, programPayload(liveReport(DEMO_PROGRAM, DEMO_ENTRIES, liveIds, checkedAt), {
            dataSource: "horizon-testnet",
            checkedAt: checkedAt.toISOString(),
            liveBalanceCount: liveIds.length,
          }));
        } catch (err) {
          // Honest fallback: static evidence, clearly labelled, with
          // deadline expiry still applied to stale "pending" rows.
          return json(res, 200, programPayload(liveReport(DEMO_PROGRAM, DEMO_ENTRIES, null, checkedAt), {
            dataSource: "static-evidence-fallback",
            checkedAt: checkedAt.toISOString(),
            horizonError: String(err.message ?? err),
          }));
        }
      }
      if (url.pathname === "/api/report.csv") {
        res.writeHead(200, {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="grantproof-report.csv"',
        });
        return res.end(reportCsv(DEMO_PROGRAM, DEMO_ENTRIES));
      }
      if (url.pathname === "/api/program/validate" && req.method === "POST") {
        const { program, csv } = await readJson(req);
        const recipients = parseRecipientsCsv(csv);
        const validated = validateProgram(program, recipients, {
          now: now(),
          requireFutureDeadline: true,
        });
        return json(res, 200, {
          ok: true,
          recipients: validated.recipients,
          commitmentSha256: commitmentHash(program, recipients),
          plan: buildEnvelopePlan(program, recipients),
          note: "Dry-run only — no transaction built, signed, or submitted.",
        });
      }
      if (url.pathname === "/api/program/verify" && req.method === "POST") {
        const { program, csv, expectedHash } = await readJson(req);
        const recipients = parseRecipientsCsv(csv);
        const computedHash = commitmentHash(program, recipients);
        return json(res, 200, {
          matches: verifyCommitment(program, recipients, expectedHash),
          computedHash,
          expectedHash: String(expectedHash ?? "").toLowerCase(),
        });
      }
      if (url.pathname === "/api/account") {
        const address = url.searchParams.get("address") ?? "";
        if (!STELLAR_ADDRESS.test(address)) return json(res, 400, { error: "Invalid Stellar address" });
        const [account, claimable] = await Promise.all([
          fetchAccount(address, fetchImpl),
          fetchClaimableBalances(address, fetchImpl),
        ]);
        return json(res, 200, { address, funded: account !== null, account, claimable });
      }
      if (url.pathname === "/api/claim/check") {
        const address = url.searchParams.get("address") ?? "";
        if (!STELLAR_ADDRESS.test(address)) return json(res, 400, { error: "Invalid Stellar address" });
        const [account, balances] = await Promise.all([
          fetchAccount(address, fetchImpl),
          fetchClaimableBalances(address, fetchImpl),
        ]);
        const byBalanceId = new Map(DEMO_ENTRIES.map((e) => [e.balanceId, e]));
        const checkedAt = now();
        const envelopes = balances
          .filter((b) => b.sponsor === TESTNET_EVIDENCE.organizer)
          .map((b) => {
            const mine = b.claimants.find((c) => c.destination === address);
            const deadlineUnix = predicateDeadlineUnix(mine?.predicate);
            const known = byBalanceId.get(b.id);
            return {
              balanceId: b.id,
              amount: b.amount,
              asset: b.asset,
              sponsor: b.sponsor,
              recipientId: known?.id ?? null,
              claimDeadline: deadlineUnix ? new Date(deadlineUnix * 1000).toISOString() : null,
              claimableNow: deadlineUnix ? checkedAt.getTime() < deadlineUnix * 1000 : null,
            };
          });
        return json(res, 200, {
          address,
          accountExists: account !== null,
          dataSource: "horizon-testnet",
          checkedAt: checkedAt.toISOString(),
          envelopes,
          note: account === null
            ? "This account does not exist on testnet yet; it must be created/funded before it can sign a claim."
            : "Read-only check — nothing signed or submitted.",
        });
      }
      if (url.pathname === "/api/claim/xdr" && req.method === "POST") {
        const { address, balanceId } = await readJson(req);
        if (!STELLAR_ADDRESS.test(address ?? "")) return json(res, 400, { error: "Invalid Stellar address" });
        const account = await fetchAccount(address, fetchImpl);
        if (account === null) {
          return json(res, 400, {
            error: "Account does not exist on testnet yet; create/fund it before claiming.",
          });
        }
        const built = await buildClaimXdr({ address, balanceId, sequence: account.sequence });
        return json(res, 200, {
          ...built,
          warning: "Unsigned testnet XDR. Sign it only in your own wallet; never paste a secret key into this page.",
        });
      }
      return json(res, 404, { error: "not found" });
    } catch (err) {
      return json(res, 400, { error: String(err.message ?? err) });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 8787);
  createGrantProofServer().listen(port, () =>
    console.log(`GrantProof prototype: http://localhost:${port}`),
  );
}
