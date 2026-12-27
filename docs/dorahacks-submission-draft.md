# GrantProof — Verifiable Grant Distribution on Stellar

## Summary

Small grant organizers — community scholarship funds, prize committees,
local foundations, cooperatives, small CSR programs — still run
disbursement from spreadsheets and transfer screenshots. Donors and auditors
cannot tell whether the money reached the people on the original list,
whether the list was quietly edited afterwards, or what happened to
unclaimed funds.

GrantProof gives a small organizer one program, one recipient list, and one
public report — with every step provable on Stellar:

1. **Commitment before disbursement.** The recipient list (pseudonymous ids,
   allocations summing exactly to the program total, checked in stroops) is
   hashed with SHA-256, and the hash is recorded on-chain as the memo hash
   of a 1-stroop self-payment by the organizer — before any envelope is
   created. Change one amount afterwards and verification fails; anyone can
   recompute the hash from the published list.
2. **Claimable envelopes.** Each grant becomes a native Stellar claimable
   balance. The recipient can claim any time before the deadline; the
   organizer can reclaim only after the deadline, via a
   `NOT before-deadline` predicate. Unclaimed funds return, they never
   vanish — and they cannot be taken back early.
3. **Public accountability report.** Allocated / claimed / pending /
   expired / returned on one public page, per-recipient status with
   transaction hashes, live readback from Horizon, and a one-click CSV
   export. The buckets always reconcile to the allocated total.

## Live demo and repository

- Live demo: https://grantproof-stellar.pages.dev
- Repository: https://github.com/zainumq/grantproof-stellar
- Repository mirror (same code, history and video): https://gitlab.com/agentquest1/grantproof-stellar
- Demo video: 2:19, English narration and subtitles, also in the repository at `docs/grantproof-demo.mp4`

## Proof it runs on Stellar testnet

GrantProof uses native claimable balances — **there is no smart contract,
so there is no contract ID; the proof is transaction hashes**.

A full 1,000 XLM scholarship round ran on Stellar testnet (8 recipients):
commitment memo-hash recorded at ledger 6349036
(tx `dfc6fc4952f0ac198af1365b340d85ff6562b828bbbcf37f32fc868919e36bdc`,
commitment `5b9084de08a3ab9c75e08e28285aed543ec63004b85108ee5f66c056c4b8ead4`)
before the envelope transactions (ledgers 6349037/6349038). Three recipients claimed, four envelopes expired unclaimed, and one was reclaimed after expiry; no envelopes remain pending. As of 27 Dec 2026, after the 2026-12-27T12:12:40Z claim deadline, the public report reconciles 1000 = 450 claimed + 0 pending + 500 expired + 50 returned, verified against Horizon testnet. (At evidence generation on 20 Dec 2026 the split was 450 claimed + 400 pending + 100 expired + 50 returned; the three pending envelopes, 400 XLM, expired at the deadline — the figures shown in the demo video.)

A separate Final Quality Gate proof round (fresh keypairs, 5 + 7 XLM,
180-second deadline) verified four things end to end:

1. **Recipient claim** — an unsigned claim XDR from the public demo
   endpoint `POST /api/claim/xdr` was signed and submitted; 5 XLM claimed
   at ledger 6352585
   (tx `fda03da6f52aad7a9ae5ff9f921525d2ec8fcea55d36dec03b64a508cec7e3e1`),
   balance 10000 → 10004.99999 XLM.
2. **Early reclaim rejected, late reclaim works** — reclaim 175 seconds
   before the deadline was rejected by the network
   (`tx_failed` / `op_cannot_claim`, ledger 6352584,
   tx `65ba400474fd662185c2dbf3e443686ffdbc15e0f3e4139a0328e405049a4e43`);
   the same envelope was reclaimed successfully after the deadline
   (ledger 6352621,
   tx `c1fff4a016c2dfac1d6dd81341e6d8ccabcba6be6de72b3ee92473803ffde816`).
3. **Tampering fails verification** — changing one amount makes
   `POST /api/program/verify` return `matches: false`.
4. **Report matches Horizon** — a read-only script cross-checks every
   evidence transaction and the live report against Horizon testnet; all
   checks pass (`node scripts/verify-horizon.mjs`).

Automated tests: **24/24 passing** (`npm test`), including failure modes
(Horizon down, invalid address, missing envelope, balance discrepancy).

Full evidence: `testnet-evidence.md` and `docs/quality-gate-evidence.json`
in the repository.

## How to run

```bash
npm install
npm test                          # 24/24
node scripts/verify-horizon.mjs   # read-only report vs Horizon cross-check
npm start                         # http://localhost:8787
```

Or just open the live demo — no install needed to verify the commitment,
check a recipient envelope, build an unsigned claim XDR, and export the
accountability CSV.

## Scope of this prototype

What is proven above runs end to end on Stellar testnet. The boundaries
below are deliberate scope choices for this round, stated so judges do not
have to guess:

- **Signing stays with the recipient.** The demo builds an unsigned claim
  XDR and never asks for or touches a secret key. In Quality Gate 1 that
  XDR was signed with the recipient demo keypair acting in the wallet
  role; wiring the same XDR into an external wallet app such as Freighter
  is the natural next step, not part of this submission.
- **Address first, envelope second.** A recipient without an address yet
  is committed on the hashed list, and the envelope is created once an
  address is provided — until then those funds stay with the organizer,
  and the public report shows them as awaiting address, never as escrowed.
- **XLM round, asset-ready design.** Native XLM needs no trustline, so the
  demo round is XLM-only; a non-native asset such as USDC would require
  the recipient to hold a trustline before claiming, and the recipient
  account must exist on the network to sign.
- **Testnet scope.** This is a testnet prototype with demo keypairs: no
  real funds, not audited, no mainnet or KYC in this round, one program
  per round. Personal data never goes on-chain; recipients appear under
  pseudonymous ids, while addresses and amounts are public, as on any
  public ledger.

## Built by

Solo builder Zainu Mutaqin (KingKong AI), Jakarta, Indonesia —
DoraHacks @kingkoung. Built for Stellar Hacks: Full Orbit.
