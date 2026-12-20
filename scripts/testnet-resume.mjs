// Resume the GrantProof testnet run after commitment + create txs already landed.
// Known txs from the first run (20 Dec 2026); this script only claims/reclaims
// and writes public evidence. TESTNET ONLY.
import { writeFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import * as sdk from "@stellar/stellar-sdk";
import { commitmentHash } from "../src/program.js";
import { TESTNET } from "../src/stellar.js";

const KEYS_FILE = new URL("../.testnet-keys.json", import.meta.url);
const EVIDENCE_FILE = new URL("../src/testnet-evidence.json", import.meta.url);
if (existsSync(EVIDENCE_FILE)) { console.error("evidence exists, abort"); process.exit(1); }

const COMMITMENT_TX = "dfc6fc4952f0ac198af1365b340d85ff6562b828bbbcf37f32fc868919e36bdc";
const CREATE_SHORT_TX = "38c4fcffd6ad59e6e9d4449faf1b8f3a4a8a13dd562d37a43a5c2a20a40a7b4f";
const CREATE_MAIN_TX = "640021e99418f166084dc456f89e85bc05099b214c0d2b7cf38beb85cc89afcb";
const SHORT_DEADLINE_SEC = 1797768910; // from on-chain predicate abs_before_epoch
const MAIN_DEADLINE_SEC = SHORT_DEADLINE_SEC - 150 + 7 * 24 * 3600;
const EXPECTED_HASH = "5b9084de08a3ab9c75e08e28285aed543ec63004b85108ee5f66c056c4b8ead4";

const server = new sdk.Horizon.Server(TESTNET.horizonUrl);
const keys = JSON.parse(await readFile(KEYS_FILE, "utf8"));
const organizer = sdk.Keypair.fromSecret(keys.organizer);
const plan = [
  { id: "student-001", amount: "200", outcome: "claimed", createTx: CREATE_MAIN_TX },
  { id: "student-002", amount: "200", outcome: "claimed", createTx: CREATE_MAIN_TX },
  { id: "student-003", amount: "150", outcome: "pending", createTx: CREATE_MAIN_TX },
  { id: "student-004", amount: "150", outcome: "pending", createTx: CREATE_MAIN_TX },
  { id: "student-005", amount: "100", outcome: "pending", createTx: CREATE_MAIN_TX },
  { id: "student-006", amount: "100", outcome: "expired", createTx: CREATE_SHORT_TX },
  { id: "student-007", amount: "50", outcome: "returned", createTx: CREATE_SHORT_TX },
  { id: "student-008", amount: "50", outcome: "claimed", createTx: CREATE_MAIN_TX },
];
const recipients = plan.map((p) => {
  const kp = sdk.Keypair.fromSecret(keys.recipients[p.id]);
  return { ...p, kp, address: kp.publicKey() };
});
const program = {
  name: "Community Scholarship Fund — December 2026 Round",
  total: "1000", asset: "XLM",
  conditions: "Enrolled student, verified by community coordinator; one grant per student.",
  claimDeadline: new Date(MAIN_DEADLINE_SEC * 1000).toISOString(),
};
const hash = commitmentHash(program, recipients.map((r) => ({ id: r.id, address: r.address, amount: r.amount })));
console.log("recomputed commitment", hash);
if (hash !== EXPECTED_HASH) throw new Error("commitment hash mismatch — aborting before any claim");

// verify prior txs + memo on Horizon
async function txInfo(h) {
  const d = await (await fetch(`${TESTNET.horizonUrl}/transactions/${h}`)).json();
  if (!d.successful) throw new Error(`tx ${h} not successful`);
  return { hash: h, ledger: d.ledger, successful: d.successful, memoType: d.memo_type, memo: d.memo };
}
const commitmentTx = await txInfo(COMMITMENT_TX);
console.log("commitment tx ledger", commitmentTx.ledger, "memo_type", commitmentTx.memoType);
const createMainTx = await txInfo(CREATE_MAIN_TX);
const createShortTx = await txInfo(CREATE_SHORT_TX);

// balance ids from effects
async function balanceIds(txHash) {
  const d = await (await fetch(`${TESTNET.horizonUrl}/transactions/${txHash}/effects?limit=100`)).json();
  return (d._embedded?.records ?? [])
    .filter((e) => e.type === "claimable_balance_claimant_created")
    .map((e) => ({ balanceId: e.balance_id, amount: e.amount, account: e.account }));
}
const allIds = [...(await balanceIds(CREATE_MAIN_TX)), ...(await balanceIds(CREATE_SHORT_TX))];
for (const r of recipients) {
  const f = allIds.find((x) => x.account === r.address && Number(x.amount) === Number(r.amount));
  if (!f) throw new Error(`balance id missing for ${r.id}`);
  r.balanceId = f.balanceId;
  console.log(r.id, r.balanceId);
}

async function submit(kp, balanceId) {
  const account = await server.loadAccount(kp.publicKey());
  const tx = new sdk.TransactionBuilder(account, {
    fee: sdk.BASE_FEE, networkPassphrase: TESTNET.networkPassphrase,
  }).addOperation(sdk.Operation.claimClaimableBalance({ balanceId })).setTimeout(300).build();
  tx.sign(kp);
  const res = await server.submitTransaction(tx);
  const check = await txInfo(res.hash);
  console.log("tx", res.hash, "ledger", check.ledger);
  return { hash: res.hash, ledger: check.ledger, successful: true };
}
for (const r of recipients.filter((x) => x.outcome === "claimed")) {
  r.claimTx = await submit(r.kp, r.balanceId);
  console.log("claimed", r.id);
}
if (Date.now() < SHORT_DEADLINE_SEC * 1000) throw new Error("short deadline not yet passed");
for (const r of recipients.filter((x) => x.outcome === "returned")) {
  r.claimTx = await submit(organizer, r.balanceId);
  console.log("reclaimed", r.id);
}

const explorer = (h) => `https://stellar.expert/explorer/testnet/tx/${h}`;
const evidence = {
  network: "stellar-testnet",
  generatedAt: new Date().toISOString(),
  program,
  organizer: organizer.publicKey(),
  commitmentSha256: hash,
  commitmentTx: { hash: commitmentTx.hash, ledger: commitmentTx.ledger, successful: true, explorer: explorer(commitmentTx.hash) },
  createTxs: {
    main: { hash: createMainTx.hash, ledger: createMainTx.ledger, successful: true, explorer: explorer(createMainTx.hash) },
    acceleratedExpiry: { hash: createShortTx.hash, ledger: createShortTx.ledger, successful: true, explorer: explorer(createShortTx.hash) },
  },
  mainDeadline: program.claimDeadline,
  acceleratedExpiryDeadline: new Date(SHORT_DEADLINE_SEC * 1000).toISOString(),
  note: "student-006/007 envelopes used an accelerated 150-second deadline so expiry + reclaim could be proven in one run; all other envelopes use the program deadline. Demo keypairs, testnet XLM only, not audited.",
  recipients: recipients.map((r) => ({
    id: r.id, address: r.address, amount: r.amount, status: r.outcome,
    balanceId: r.balanceId, allocationTx: r.createTx, claimTx: r.claimTx?.hash ?? null,
  })),
};
await writeFile(EVIDENCE_FILE, JSON.stringify(evidence, null, 2) + "\n");
console.log("Evidence written to src/testnet-evidence.json");
