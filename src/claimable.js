// Claimable-balance envelope engine — DRY-RUN ONLY in this slice.
// Builds an operation plan and, when @stellar/stellar-sdk is installed,
// unsigned XDR envelopes. Nothing here creates keys, signs, or submits:
// signing/submission is a later slice behind explicit approval.
import { validateProgram, commitmentHash } from "./program.js";
import { TESTNET } from "./stellar.js";

/**
 * Pure plan: one claimable balance ("envelope") per recipient.
 * Predicate design:
 *  - recipient may claim any time BEFORE the deadline;
 *  - sponsor (organizer) may reclaim only AFTER the deadline
 *    (predicate: NOT before-deadline), so unclaimed funds return, never vanish.
 * Recipients without an address yet are marked awaiting_address — their
 * envelope is created once they provide one. Honest limit: until that
 * envelope exists the funds are NOT escrowed on-chain; they still sit with
 * the organizer. The commitment hash locks the allocation list, not the
 * money, for awaiting_address recipients.
 */
export function buildEnvelopePlan(program, recipients) {
  const { recipients: normalized } = validateProgram(program, recipients);
  const deadlineUnix = Math.floor(Date.parse(program.claimDeadline) / 1000);
  return {
    program: program.name,
    asset: program.asset,
    commitmentSha256: commitmentHash(program, recipients),
    // On-chain record: the commitment hash goes in the memo (hash type) of a
    // 1-stroop self-payment by the organizer, recorded BEFORE the envelope
    // transactions — exactly how the published testnet evidence was made.
    onChainCommitment: { memoType: "hash", memoValueHex: commitmentHash(program, recipients), status: "not_recorded_yet" },
    claimDeadline: program.claimDeadline,
    envelopes: normalized.map((r) => ({
      recipientId: r.id,
      claimant: r.address,
      amount: r.amount,
      status: r.address ? "ready_to_create" : "awaiting_address",
      claimants: r.address
        ? [
            { destination: r.address, predicate: { type: "before_absolute_time", unix: deadlineUnix } },
            { destination: "SPONSOR", predicate: { type: "not_before_absolute_time", unix: deadlineUnix } },
          ]
        : [],
    })),
  };
}

/**
 * Build UNSIGNED XDR for create / claim / reclaim using the Stellar SDK.
 * Requires @stellar/stellar-sdk (declared in package.json; run `npm install`).
 * The caller supplies public account ids + sequence numbers only — no secret
 * keys ever enter this module, and the returned XDR is not signed.
 */
export async function buildUnsignedXdrs({ program, recipients, sponsorAddress, sponsorSequence, balanceIds = {} }) {
  let sdk;
  try {
    sdk = await import("@stellar/stellar-sdk");
  } catch {
    throw new Error("@stellar/stellar-sdk is not installed — run `npm install` first (dry-run plan works without it)");
  }
  const plan = buildEnvelopePlan(program, recipients);
  const deadlineUnix = Math.floor(Date.parse(program.claimDeadline) / 1000);
  const asset = program.asset === "XLM" ? sdk.Asset.native() : null;
  if (!asset) throw new Error(`Asset ${program.asset} needs an issuer — only native XLM is wired in this slice`);

  const sponsorAccount = new sdk.Account(sponsorAddress, String(sponsorSequence));
  const createTx = new sdk.TransactionBuilder(sponsorAccount, {
    fee: sdk.BASE_FEE,
    networkPassphrase: TESTNET.networkPassphrase,
  }).addMemo(sdk.Memo.hash(Buffer.from(plan.commitmentSha256, "hex")));

  for (const env of plan.envelopes) {
    if (!env.claimant) continue; // awaiting_address envelopes are created later
    createTx.addOperation(
      sdk.Operation.createClaimableBalance({
        asset,
        amount: env.amount,
        claimants: [
          new sdk.Claimant(env.claimant, sdk.Claimant.predicateBeforeAbsoluteTime(String(deadlineUnix))),
          new sdk.Claimant(
            sponsorAddress,
            sdk.Claimant.predicateNot(sdk.Claimant.predicateBeforeAbsoluteTime(String(deadlineUnix))),
          ),
        ],
      }),
    );
  }
  const createXdr = createTx.setTimeout(300).build().toXDR();

  // Claim / reclaim templates: one unsigned envelope per known balance id.
  // Claim is sourced by the recipient, reclaim by the sponsor after expiry;
  // sequence numbers are placeholders the signer refreshes before signing.
  const claimXdrs = {};
  const reclaimXdrs = {};
  for (const [recipientId, balanceId] of Object.entries(balanceIds)) {
    const env = plan.envelopes.find((e) => e.recipientId === recipientId);
    if (!env?.claimant) continue;
    claimXdrs[recipientId] = new sdk.TransactionBuilder(new sdk.Account(env.claimant, "0"), {
      fee: sdk.BASE_FEE,
      networkPassphrase: TESTNET.networkPassphrase,
    })
      .addOperation(sdk.Operation.claimClaimableBalance({ balanceId }))
      .setTimeout(300)
      .build()
      .toXDR();
    reclaimXdrs[recipientId] = new sdk.TransactionBuilder(new sdk.Account(sponsorAddress, "0"), {
      fee: sdk.BASE_FEE,
      networkPassphrase: TESTNET.networkPassphrase,
    })
      .addOperation(sdk.Operation.claimClaimableBalance({ balanceId }))
      .setTimeout(300)
      .build()
      .toXDR();
  }
  return { plan, createXdr, claimXdrs, reclaimXdrs, signed: false, submitted: false };
}

export const CLAIMABLE_BALANCE_ID = /^[0-9a-fA-F]{72}$/;

/**
 * Build ONE unsigned claim transaction for a recipient to sign in their own
 * wallet. The caller supplies the recipient's public address, the balance id,
 * and the account's current sequence (read from Horizon). No secret key is
 * accepted or needed; the returned XDR is unsigned and unsubmitted, and it
 * expires after 300 seconds so a stale sequence fails safe.
 */
export async function buildClaimXdr({ address, balanceId, sequence }) {
  if (!/^G[A-Z2-7]{55}$/.test(address ?? "")) throw new Error("Invalid Stellar address");
  if (!CLAIMABLE_BALANCE_ID.test(balanceId ?? "")) throw new Error("Invalid claimable balance id");
  if (!/^\d+$/.test(String(sequence ?? ""))) throw new Error("Account sequence is required");
  let sdk;
  try {
    sdk = await import("@stellar/stellar-sdk");
  } catch {
    throw new Error("@stellar/stellar-sdk is not installed — run `npm install` first");
  }
  const tx = new sdk.TransactionBuilder(new sdk.Account(address, String(sequence)), {
    fee: sdk.BASE_FEE,
    networkPassphrase: TESTNET.networkPassphrase,
  })
    .addOperation(sdk.Operation.claimClaimableBalance({ balanceId }))
    .setTimeout(300)
    .build();
  return { xdr: tx.toXDR(), signed: false, submitted: false, network: "stellar-testnet" };
}
