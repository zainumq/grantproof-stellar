// GrantProof testnet evidence run — TESTNET ONLY, demo keypairs, no real funds.
// Generates organizer + recipient keypairs (secrets -> .testnet-keys.json, chmod 600,
// gitignored, never printed), funds via friendbot, then:
//   1. commitment tx (memo hash = SHA-256 of canonical allocation) BEFORE funds move
//   2. create claimable-balance envelopes (main deadline +7d; two accelerated
//      short-deadline envelopes to prove expiry/reclaim in one run)
//   3. three recipient claims, one organizer reclaim after expiry
// Public evidence only is written to src/testnet-evidence.json.
import { writeFile, readFile, chmod } from "node:fs/promises";
import { existsSync } from "node:fs";
import * as sdk from "@stellar/stellar-sdk";
import { commitmentHash } from "../src/program.js";
import { TESTNET } from "../src/stellar.js";

const KEYS_FILE = new URL("../.testnet-keys.json", import.meta.url);
const EVIDENCE_FILE = new URL("../src/testnet-evidence.json", import.meta.url);
if (existsSync(EVIDENCE_FILE)) {
  console.error("src/testnet-evidence.json already exists — refusing to re-run and duplicate envelopes.");
  process.exit(1);
}

const server = new sdk.Horizon.Server(TESTNET.horizonUrl);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- demo program (amounts mirror the public report buckets) ---
const nowSec = Math.floor(Date.now() / 1000);
const mainDeadlineSec = nowSec + 7 * 24 * 3600;
const shortDeadlineSec = nowSec + 150; // accelerated expiry proof
const plan = [
  { id: "student-001", amount: "200", outcome: "claimed", deadline: mainDeadlineSec },
  { id: "student-002", amount: "200", outcome: "claimed", deadline: mainDeadlineSec },
  { id: "student-003", amount: "150", outcome: "pending", deadline: mainDeadlineSec },
  { id: "student-004", amount: "150", outcome: "pending", deadline: mainDeadlineSec },
  { id: "student-005", amount: "100", outcome: "pending", deadline: mainDeadlineSec },
  { id: "student-006", amount: "100", outcome: "expired", deadline: shortDeadlineSec },
  { id: "student-007", amount: "50", outcome: "returned", deadline: shortDeadlineSec },
  { id: "student-008", amount: "50", outcome: "claimed", deadline: mainDeadlineSec },
];
const program = {
  name: "Community Scholarship Fund — December 2026 Round",
  total: "1000",
  asset: "XLM",
  conditions: "Enrolled student, verified by community coordinator; one grant per student.",
  claimDeadline: new Date(mainDeadlineSec * 1000).toISOString(),
};

// --- keypairs: reuse if present, else create + persist secrets locally only ---
let keys;
if (existsSync(KEYS_FILE)) {
  keys = JSON.parse(await readFile(KEYS_FILE, "utf8"));
  console.log("Reusing existing testnet keypairs from .testnet-keys.json");
} else {
  keys = { organizer: sdk.Keypair.random().secret(), recipients: {} };
  for (const p of plan) keys.recipients[p.id] = sdk.Keypair.random().secret();
  await writeFile(KEYS_FILE, JSON.stringify(keys, null, 2), { mode: 0o600 });
  await chmod(KEYS_FILE, 0o600);
  console.log("Created testnet keypairs; secrets saved to .testnet-keys.json (chmod 600, gitignored)");
}
const organizer = sdk.Keypair.fromSecret(keys.organizer);
const recipients = plan.map((p) => ({ ...p, kp: sdk.Keypair.fromSecret(keys.recipients[p.id]) }));
for (const r of recipients) r.address = r.kp.publicKey();
console.log("Organizer:", organizer.publicKey());
for (const r of recipients) console.log(r.id, r.address, r.amount, "XLM", r.outcome);

// --- friendbot funding (testnet only) ---
async function friendbot(address) {
  const existing = await fetch(`${TESTNET.horizonUrl}/accounts/${address}`);
  if (existing.ok) return "already funded";
  const res = await fetch(`https://friendbot.stellar.org?addr=${address}`);
  if (!res.ok) throw new Error(`friendbot ${res.status} for ${address}: ${await res.text()}`);
  return "funded";
}
for (const addr of [organizer.publicKey(), ...recipients.map((r) => r.address)]) {
  console.log("friendbot", addr.slice(0, 8) + "…", await friendbot(addr));
}

// --- helpers ---
async function submit(kp, build) {
  const account = await server.loadAccount(kp.publicKey());
  const builder = new sdk.TransactionBuilder(account, {
    fee: sdk.BASE_FEE,
    networkPassphrase: TESTNET.networkPassphrase,
  });
  build(builder);
  const tx = builder.setTimeout(300).build();
  tx.sign(kp);
  const res = await server.submitTransaction(tx);
  // verify on Horizon
  const check = await (await fetch(`${TESTNET.horizonUrl}/transactions/${res.hash}`)).json();
  if (!check.successful) throw new Error(`tx ${res.hash} not successful on Horizon`);
  console.log("tx", res.hash, "ledger", check.ledger, "successful", check.successful);
  return { hash: res.hash, ledger: check.ledger, successful: check.successful };
}
const claimants = (r) => [
  new sdk.Claimant(r.address, sdk.Claimant.predicateBeforeAbsoluteTime(String(r.deadline))),
  new sdk.Claimant(
    organizer.publicKey(),
    sdk.Claimant.predicateNot(sdk.Claimant.predicateBeforeAbsoluteTime(String(r.deadline))),
  ),
];
async function balanceIdsFor(txHash) {
  // balance_id lives on effects (claimable_balance_claimant_created), not operations
  const data = await (await fetch(`${TESTNET.horizonUrl}/transactions/${txHash}/effects?limit=100`)).json();
  return (data._embedded?.records ?? [])
    .filter((o) => o.type === "claimable_balance_claimant_created")
    .map((o) => ({ balanceId: o.balance_id, amount: o.amount, claimants: [o.account] }));
}

// --- 1. commitment BEFORE funds move: memo hash on a 1-stroop self-payment ---
const recipientsForHash = recipients.map((r) => ({ id: r.id, address: r.address, amount: r.amount }));
const hash = commitmentHash(program, recipientsForHash);
console.log("commitment sha256", hash);
const commitmentTx = await submit(organizer, (b) =>
  b
    .addMemo(sdk.Memo.hash(Buffer.from(hash, "hex")))
    .addOperation(
      sdk.Operation.payment({
        destination: organizer.publicKey(),
        asset: sdk.Asset.native(),
        amount: "0.0000001",
      }),
    ),
);

// --- 2. envelopes: short-deadline batch first (clock ticking), then main batch ---
const shortBatch = recipients.filter((r) => r.deadline === shortDeadlineSec);
const mainBatch = recipients.filter((r) => r.deadline === mainDeadlineSec);
async function createBatch(batch, label) {
  const tx = await submit(organizer, (b) => {
    for (const r of batch) {
      b.addOperation(
        sdk.Operation.createClaimableBalance({
          asset: sdk.Asset.native(),
          amount: r.amount,
          claimants: claimants(r),
        }),
      );
    }
  });
  const ids = await balanceIdsFor(tx.hash);
  for (const r of batch) {
    const found = ids.find((x) => x.claimants?.includes(r.address) && Number(x.amount) === Number(r.amount));
    if (!found) throw new Error(`balance id not found for ${r.id} in ${label} tx`);
    r.balanceId = found.balanceId;
    r.createTx = tx;
    console.log(label, r.id, "balance", r.balanceId);
  }
  return tx;
}
const createShortTx = await createBatch(shortBatch, "short");
const createMainTx = await createBatch(mainBatch, "main");

// --- 3. claims ---
for (const r of recipients.filter((x) => x.outcome === "claimed")) {
  r.claimTx = await submit(r.kp, (b) =>
    b.addOperation(sdk.Operation.claimClaimableBalance({ balanceId: r.balanceId })),
  );
  console.log("claimed", r.id);
}

// --- 4. reclaim after short deadline ---
const waitMs = shortDeadlineSec * 1000 + 8000 - Date.now();
if (waitMs > 0) {
  console.log(`waiting ${Math.ceil(waitMs / 1000)}s for short-deadline expiry…`);
  await sleep(waitMs);
}
for (const r of recipients.filter((x) => x.outcome === "returned")) {
  r.claimTx = await submit(organizer, (b) =>
    b.addOperation(sdk.Operation.claimClaimableBalance({ balanceId: r.balanceId })),
  );
  console.log("reclaimed", r.id);
}

// --- evidence (public data only) ---
const explorer = (h) => `https://stellar.expert/explorer/testnet/tx/${h}`;
const evidence = {
  network: "stellar-testnet",
  generatedAt: new Date().toISOString(),
  program,
  organizer: organizer.publicKey(),
  commitmentSha256: hash,
  commitmentTx: { ...commitmentTx, explorer: explorer(commitmentTx.hash) },
  createTxs: {
    main: { ...createMainTx, explorer: explorer(createMainTx.hash) },
    acceleratedExpiry: { ...createShortTx, explorer: explorer(createShortTx.hash) },
  },
  mainDeadline: new Date(mainDeadlineSec * 1000).toISOString(),
  acceleratedExpiryDeadline: new Date(shortDeadlineSec * 1000).toISOString(),
  note:
    "student-006/007 envelopes used an accelerated 150-second deadline so expiry + reclaim could be proven in one run; all other envelopes use the program deadline. Demo keypairs, testnet XLM only, not audited.",
  recipients: recipients.map((r) => ({
    id: r.id,
    address: r.address,
    amount: r.amount,
    status: r.outcome,
    balanceId: r.balanceId,
    allocationTx: r.createTx.hash,
    claimTx: r.claimTx?.hash ?? null,
  })),
};
await writeFile(EVIDENCE_FILE, JSON.stringify(evidence, null, 2) + "\n");
console.log("Evidence written to src/testnet-evidence.json");
console.log(JSON.stringify({ commitmentTx: commitmentTx.hash, createMainTx: createMainTx.hash, createShortTx: createShortTx.hash }, null, 2));
