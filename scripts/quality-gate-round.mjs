// GrantProof Final Quality Gate proof round — TESTNET ONLY, no real funds.
// Separate small round (does NOT touch the published 1,000 XLM evidence):
//   Gate 2: organizer reclaim BEFORE the deadline must be rejected by the
//           network; the same envelope reclaimed AFTER the deadline succeeds.
//   Gate 1: recipient claims with the UNSIGNED XDR returned by the public
//           demo endpoint POST https://grantproof-stellar.pages.dev/api/claim/xdr
//           (the same path a judge/recipient uses), signs it with the
//           recipient keypair (the recipient-wallet role), submits to Horizon.
// Fresh demo keypairs; secrets + resumable state live OUTSIDE the repo in
// ~/.grantproof-quality-gate-state.json (chmod 600, never printed).
// Public results only are written to docs/quality-gate-evidence.json.
import { writeFile, readFile, chmod } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import * as sdk from "@stellar/stellar-sdk";
import { TESTNET } from "../src/stellar.js";

const STATE_FILE = join(homedir(), ".grantproof-quality-gate-state.json");
const EVIDENCE_FILE = new URL("../docs/quality-gate-evidence.json", import.meta.url);
const DEMO_XDR_ENDPOINT = "https://grantproof-stellar.pages.dev/api/claim/xdr";
const CLAIM_AMOUNT = "5"; // envelope A: recipient claims via public XDR endpoint
const RECLAIM_AMOUNT = "7"; // envelope B: early reclaim must fail, late reclaim succeeds
const DEADLINE_SECONDS = 180;

const server = new sdk.Horizon.Server(TESTNET.horizonUrl);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const explorer = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`;

if (existsSync(EVIDENCE_FILE) && !existsSync(STATE_FILE)) {
  console.error("docs/quality-gate-evidence.json already exists — refusing to re-run the proof round.");
  process.exit(1);
}

// --- state (secrets stay here, outside the repo) ---
let state;
if (existsSync(STATE_FILE)) {
  state = JSON.parse(await readFile(STATE_FILE, "utf8"));
  console.log("Resuming quality-gate round from saved state; step:", state.step);
} else {
  state = {
    step: "init",
    secrets: {
      organizer: sdk.Keypair.random().secret(),
      recipientClaim: sdk.Keypair.random().secret(),
      recipientReclaim: sdk.Keypair.random().secret(),
    },
    public: { network: "stellar-testnet", round: "final-quality-gate", amounts: { claim: CLAIM_AMOUNT, reclaim: RECLAIM_AMOUNT } },
  };
  await save();
}
async function save() {
  await writeFile(STATE_FILE, JSON.stringify(state, null, 2), { mode: 0o600 });
  await chmod(STATE_FILE, 0o600);
}
const kp = {
  organizer: sdk.Keypair.fromSecret(state.secrets.organizer),
  recipientClaim: sdk.Keypair.fromSecret(state.secrets.recipientClaim),
  recipientReclaim: sdk.Keypair.fromSecret(state.secrets.recipientReclaim),
};
const pub = state.public;
pub.organizer = kp.organizer.publicKey();
pub.recipientClaim = kp.recipientClaim.publicKey();
pub.recipientReclaim = kp.recipientReclaim.publicKey();
console.log("organizer", pub.organizer);
console.log("recipientClaim", pub.recipientClaim);
console.log("recipientReclaim", pub.recipientReclaim);

// --- helpers ---
async function friendbot(address) {
  const existing = await fetch(`${TESTNET.horizonUrl}/accounts/${address}`);
  if (existing.ok) return "already funded";
  const res = await fetch(`https://friendbot.stellar.org?addr=${address}`);
  if (!res.ok) throw new Error(`friendbot ${res.status} for ${address}`);
  return "funded";
}
async function nativeBalance(address) {
  const res = await fetch(`${TESTNET.horizonUrl}/accounts/${address}`);
  if (!res.ok) throw new Error(`Horizon account ${res.status} for ${address}`);
  const data = await res.json();
  return data.balances.find((b) => b.asset_type === "native")?.balance ?? null;
}
async function balanceExists(balanceId) {
  const res = await fetch(`${TESTNET.horizonUrl}/claimable_balances/${balanceId}`);
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`Horizon claimable_balance ${res.status}`);
  return true;
}
async function fetchTx(hash) {
  for (let i = 0; i < 10; i++) {
    const res = await fetch(`${TESTNET.horizonUrl}/transactions/${hash}`);
    if (res.ok) return res.json();
    await sleep(1500);
  }
  throw new Error(`tx ${hash} not found on Horizon after retries`);
}
/** Submit a signed tx via raw Horizon POST so failures return result codes. */
async function submitRaw(tx) {
  const res = await fetch(`${TESTNET.horizonUrl}/transactions`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ tx: tx.toXDR() }),
  });
  const body = await res.json().catch(() => ({}));
  return { httpStatus: res.status, body };
}
async function buildAndSign(signer, build) {
  const account = await server.loadAccount(signer.publicKey());
  const builder = new sdk.TransactionBuilder(account, {
    fee: sdk.BASE_FEE,
    networkPassphrase: TESTNET.networkPassphrase,
  });
  build(builder);
  const tx = builder.setTimeout(300).build();
  tx.sign(signer);
  return tx;
}
const claimantsFor = (recipient, deadlineSec) => [
  new sdk.Claimant(recipient, sdk.Claimant.predicateBeforeAbsoluteTime(String(deadlineSec))),
  new sdk.Claimant(
    kp.organizer.publicKey(),
    sdk.Claimant.predicateNot(sdk.Claimant.predicateBeforeAbsoluteTime(String(deadlineSec))),
  ),
];

// --- fund ---
if (state.step === "init") {
  for (const [role, k] of Object.entries(kp)) {
    console.log("friendbot", role, await friendbot(k.publicKey()));
  }
  state.step = "funded";
  await save();
}

// --- create both envelopes in one tx ---
if (state.step === "funded") {
  const deadlineSec = Math.floor(Date.now() / 1000) + DEADLINE_SECONDS;
  pub.deadlineUnix = deadlineSec;
  pub.deadlineIso = new Date(deadlineSec * 1000).toISOString();
  const tx = await buildAndSign(kp.organizer, (b) => {
    b.addOperation(sdk.Operation.createClaimableBalance({
      asset: sdk.Asset.native(), amount: CLAIM_AMOUNT,
      claimants: claimantsFor(kp.recipientClaim.publicKey(), deadlineSec),
    }));
    b.addOperation(sdk.Operation.createClaimableBalance({
      asset: sdk.Asset.native(), amount: RECLAIM_AMOUNT,
      claimants: claimantsFor(kp.recipientReclaim.publicKey(), deadlineSec),
    }));
  });
  const { httpStatus, body } = await submitRaw(tx);
  if (httpStatus !== 200) throw new Error(`create envelopes failed: ${JSON.stringify(body)}`);
  const check = await fetchTx(body.hash);
  pub.createTx = { hash: body.hash, ledger: check.ledger, successful: check.successful, explorer: explorer(body.hash) };
  const effects = await (await fetch(`${TESTNET.horizonUrl}/transactions/${body.hash}/effects?limit=100`)).json();
  const created = (effects._embedded?.records ?? []).filter((o) => o.type === "claimable_balance_claimant_created");
  const find = (addr, amount) => created.find((o) => o.account === addr && Number(o.amount) === Number(amount))?.balance_id;
  pub.claimBalanceId = find(kp.recipientClaim.publicKey(), CLAIM_AMOUNT);
  pub.reclaimBalanceId = find(kp.recipientReclaim.publicKey(), RECLAIM_AMOUNT);
  if (!pub.claimBalanceId || !pub.reclaimBalanceId) throw new Error("balance ids not found in create tx effects");
  console.log("create tx", pub.createTx.hash, "ledger", pub.createTx.ledger, "deadline", pub.deadlineIso);
  console.log("claim envelope", pub.claimBalanceId);
  console.log("reclaim envelope", pub.reclaimBalanceId);
  state.step = "created";
  await save();
}

// --- Gate 2a: early reclaim MUST be rejected by the network ---
if (state.step === "created") {
  const secondsBeforeDeadline = pub.deadlineUnix - Math.floor(Date.now() / 1000);
  if (secondsBeforeDeadline <= 5) throw new Error("deadline too close for the early-reclaim attempt; state kept for inspection");
  const tx = await buildAndSign(kp.organizer, (b) =>
    b.addOperation(sdk.Operation.claimClaimableBalance({ balanceId: pub.reclaimBalanceId })));
  const hash = tx.hash().toString("hex");
  const { httpStatus, body } = await submitRaw(tx);
  const resultCodes = body?.extras?.result_codes ?? null;
  const onChain = await fetchTx(hash).catch(() => null);
  pub.earlyReclaim = {
    attemptedSecondsBeforeDeadline: secondsBeforeDeadline,
    hash,
    httpStatus,
    successful: onChain?.successful ?? false,
    ledger: onChain?.ledger ?? null,
    createdAt: onChain?.created_at ?? null,
    resultCodes,
    envelopeStillExistsAfter: await balanceExists(pub.reclaimBalanceId),
    explorer: explorer(hash),
  };
  console.log("early reclaim http", httpStatus, "successful", pub.earlyReclaim.successful,
    "result_codes", JSON.stringify(resultCodes), "ledger", pub.earlyReclaim.ledger);
  if (pub.earlyReclaim.successful) throw new Error("GATE 2 FAILED: early reclaim succeeded on-chain");
  state.step = "early-reclaim-rejected";
  await save();
}

// --- Gate 1: recipient claims via the public demo XDR endpoint ---
if (state.step === "early-reclaim-rejected") {
  const balanceBefore = await nativeBalance(kp.recipientClaim.publicKey());
  const res = await fetch(DEMO_XDR_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ address: kp.recipientClaim.publicKey(), balanceId: pub.claimBalanceId }),
  });
  const body = await res.json();
  if (!res.ok || !body.xdr) throw new Error(`demo /api/claim/xdr failed: ${res.status} ${JSON.stringify(body)}`);
  if (body.signed !== false || body.submitted !== false) throw new Error("demo endpoint did not return an unsigned XDR");
  const tx = sdk.TransactionBuilder.fromXDR(body.xdr, TESTNET.networkPassphrase);
  const op = tx.operations[0];
  if (tx.source !== kp.recipientClaim.publicKey() || op.type !== "claimClaimableBalance" || op.balanceId !== pub.claimBalanceId) {
    throw new Error("unsigned XDR from demo endpoint does not match recipient/balance");
  }
  if (tx.signatures.length !== 0) throw new Error("XDR from demo endpoint was already signed");
  tx.sign(kp.recipientClaim); // recipient-wallet role
  const { httpStatus, body: submitBody } = await submitRaw(tx);
  if (httpStatus !== 200) throw new Error(`claim submit failed: ${JSON.stringify(submitBody)}`);
  const check = await fetchTx(submitBody.hash);
  const balanceAfter = await nativeBalance(kp.recipientClaim.publicKey());
  pub.recipientClaimProof = {
    xdrSource: `POST ${DEMO_XDR_ENDPOINT}`,
    xdrUnsignedFromEndpoint: true,
    amount: CLAIM_AMOUNT,
    balanceBefore,
    balanceAfter,
    feeCharged: check.fee_charged,
    claimTx: { hash: submitBody.hash, ledger: check.ledger, successful: check.successful, explorer: explorer(submitBody.hash) },
    envelopeExistsAfter: await balanceExists(pub.claimBalanceId),
  };
  console.log("claim tx", submitBody.hash, "ledger", check.ledger, "balance", balanceBefore, "->", balanceAfter);
  state.step = "claimed";
  await save();
}

// --- Gate 2b: same envelope, reclaim AFTER the deadline succeeds ---
if (state.step === "claimed") {
  const waitMs = pub.deadlineUnix * 1000 + 8000 - Date.now();
  if (waitMs > 0) {
    console.log(`waiting ${Math.ceil(waitMs / 1000)}s for deadline + 8s…`);
    await sleep(waitMs);
  }
  const organizerBefore = await nativeBalance(kp.organizer.publicKey());
  const tx = await buildAndSign(kp.organizer, (b) =>
    b.addOperation(sdk.Operation.claimClaimableBalance({ balanceId: pub.reclaimBalanceId })));
  const { httpStatus, body } = await submitRaw(tx);
  if (httpStatus !== 200) throw new Error(`late reclaim failed: ${JSON.stringify(body)}`);
  const check = await fetchTx(body.hash);
  const organizerAfter = await nativeBalance(kp.organizer.publicKey());
  pub.lateReclaim = {
    amount: RECLAIM_AMOUNT,
    organizerBalanceBefore: organizerBefore,
    organizerBalanceAfter: organizerAfter,
    feeCharged: check.fee_charged,
    reclaimTx: { hash: body.hash, ledger: check.ledger, successful: check.successful, explorer: explorer(body.hash) },
    envelopeExistsAfter: await balanceExists(pub.reclaimBalanceId),
  };
  console.log("late reclaim tx", body.hash, "ledger", check.ledger, "organizer", organizerBefore, "->", organizerAfter);
  state.step = "done";
  await save();
}

if (state.step === "done") {
  pub.completedAt = new Date().toISOString();
  pub.note = "Separate Final Quality Gate proof round on Stellar testnet with fresh demo keypairs. " +
    "Does not change the published 1,000 XLM evidence round. Gate 1 XDR came from the public demo " +
    "endpoint; signing used the recipient demo keypair in the recipient-wallet role (no external wallet app).";
  await writeFile(EVIDENCE_FILE, JSON.stringify(pub, null, 2) + "\n");
  console.log("wrote docs/quality-gate-evidence.json");
  console.log(JSON.stringify(pub, null, 2));
}
