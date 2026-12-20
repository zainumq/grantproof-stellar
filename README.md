# GrantProof — Verifiable Grant Distribution on Stellar

**The problem.** Small grant organizers — community scholarship funds, prize
committees, local foundations, cooperatives, small CSR programs — still run
disbursement from spreadsheets and transfer screenshots. Donors and auditors
cannot tell whether the money reached the people on the original list, whether
the list was quietly edited afterwards, or what happened to unclaimed funds.
Humanitarian-scale platforms (Rahat, the Stellar Disbursement Platform behind
UNHCR's Aid Assist) solve this for agencies; they are far too heavy for a
20-recipient community round.

**What GrantProof does.** One program, one recipient list, one public report:

1. The organizer defines a program (name, total, asset, eligibility
   conditions, claim deadline) and uploads a recipient CSV
   (`id,address,amount`; pseudonymous ids, address may be empty at first —
   see the awaiting-address limit below). Allocations must sum **exactly**
   to the program total — checked in stroops with BigInt, no dust, no
   rounding drift.
2. **Commitment before disbursement.** The canonical allocation document
   (recipients sorted by id, amounts as integer stroops) is hashed with
   SHA-256. That hash is recorded on-chain as the memo hash of a 1-stroop
   self-payment by the organizer, *before* the envelope transactions.
   Change one amount or one recipient afterwards and the hash no longer
   matches — anyone can recompute it from the published list and verify
   (one click in the UI, or `POST /api/program/verify`).
3. **Claimable envelopes.** Each grant becomes a Stellar claimable balance.
   The recipient can claim any time before the deadline; the organizer can
   reclaim only *after* the deadline, via a `NOT before-deadline` predicate —
   unclaimed funds return, they never vanish. For native XLM the recipient
   needs no trustline; for a non-native asset such as USDC the recipient
   must hold a trustline for that asset before claiming (the demo round is
   XLM-only). The recipient account must exist on the network to sign a claim.
4. **Public accountability report.** Allocated / claimed / pending / expired /
   returned, per-recipient status with transaction hashes, and a one-click
   CSV export. The buckets always reconcile back to the allocated total.
   Personal data never goes on-chain; recipients appear under pseudonymous
   ids (addresses and amounts are public, as on any public ledger).

```mermaid
flowchart LR
  A[Organizer: program + recipient CSV] --> B[Validate: allocations sum exactly]
  B --> C[SHA-256 commitment of canonical list]
  C --> D[Record memo hash on Stellar<br/>1-stroop self-payment]
  D --> E[Create claimable-balance envelopes]
  E --> F[Recipient claims before deadline]
  E --> G[Unclaimed after deadline:<br/>organizer reclaims]
  F --> H[Public report + CSV export]
  G --> H
  C -. anyone recomputes .-> H
```

## Honest limits

- **Awaiting address ≠ escrowed.** A recipient without an address yet is
  `awaiting_address`: the commitment hash locks their allocation on the
  list, but no envelope exists and the funds still sit with the organizer
  until an address is provided and the envelope is created.
- **Status provenance.** `claimed` / `returned` are only ever shown from a
  recorded claim/reclaim transaction. The live report asks Horizon which
  envelopes still exist and expires stale `pending` rows past their
  deadline; a balance missing from Horizon is flagged, never silently
  relabelled as claimed. If Horizon is unreachable the report falls back to
  the static evidence file and says so, with the check time.
- Stellar **testnet** prototype, **not audited**, no real funds, demo
  keypairs. No mainnet, no KYC, no multi-program support in this scope.

## Status

Working today: program model + CSV validation (duplicate id/address,
future-deadline for new rounds), deterministic commitment hash + one-click
public re-verification, envelope planning (predicates, awaiting-address
handling), unsigned XDR construction via `@stellar/stellar-sdk` (create /
claim / reclaim), recipient envelope check + unsigned claim XDR, public
report with Horizon live readback + labelled static fallback, CSV export
with spreadsheet formula-injection escaping.

**Live testnet evidence (20 Dec 2026)** — a full 1,000 XLM scholarship round
ran on Stellar testnet: commitment memo-hash recorded before disbursement
([tx `dfc6fc4952f0ac19…`](https://stellar.expert/explorer/testnet/tx/dfc6fc4952f0ac198af1365b340d85ff6562b828bbbcf37f32fc868919e36bdc),
ledger 6349036, 2026-12-20T12:13:56Z / 19:13:56 WIB, by the organizer below —
before the envelope ledgers 6349037/6349038), 8 claimable-balance envelopes created,
3 recipients claimed, 1 envelope expired unclaimed, 1 was reclaimed by the
organizer after expiry, 3 remain pending until 2026-12-27.
Two envelopes used an accelerated 150-second deadline so expiry + reclaim
could be proven in one run. Full hashes, balance ids and explorer links:
[`testnet-evidence.md`](testnet-evidence.md) and `src/testnet-evidence.json`
— no placeholder hashes anywhere. The published recipient list is
[`examples/demo-recipients.csv`](examples/demo-recipients.csv); it recomputes
to commitment `5b9084de08a3ab9c75e08e28285aed543ec63004b85108ee5f66c056c4b8ead4`.
Organizer (demo): `GDLOIJOAPVYEWQM2IBYLRSXSMK7ZDKAZ4CH3V37TMK3WXLJJTPPOKLF3`.

**Final Quality Gate (20 Dec 2026)** — a separate small proof round (fresh
keypairs, 5 + 7 XLM, 180-second deadline; the 1,000 XLM round above is
unchanged) proving: (1) a recipient claim signed from the unsigned XDR of the
public demo endpoint `POST /api/claim/xdr` (balance 10000 → 10004.99999 XLM,
ledger 6352585); (2) an organizer reclaim 175 s before the deadline rejected
by the network (`tx_failed` / `op_cannot_claim`, ledger 6352584), then the
same envelope reclaimed successfully after the deadline (ledger 6352621);
(3) tampered amounts fail commitment verification (tests); (4) the public
report cross-checked against every evidence transaction on Horizon
(`node scripts/verify-horizon.mjs`, read-only, all checks pass,
1000 = 450 + 400 + 100 + 50). Details:
[`testnet-evidence.md`](testnet-evidence.md#final-quality-gate-20-dec-2026-separate-proof-round)
and [`docs/quality-gate-evidence.json`](docs/quality-gate-evidence.json).

## How to run

```bash
npm install       # @stellar/stellar-sdk (unsigned XDR + testnet evidence scripts)
npm test          # validation, commitment, live-status mapping, API + failure modes (mocked Horizon)
node scripts/verify-horizon.mjs  # read-only: live report vs every evidence tx on Horizon testnet
npm start         # http://localhost:8787 — public report, verify, claim check, dry-run
```

- `GET /` and `GET /report` — public report page (demo scholarship round)
- `GET /api/program` — demo program, commitment hash, static-evidence report, envelope plan
- `GET /api/report/live` — same report with Horizon testnet readback
  (`dataSource` + `checkedAt` say where the statuses came from)
- `GET /api/report.csv` — accountability CSV export
- `POST /api/program/validate` — `{ program, csv }` → validation, commitment hash, dry-run envelope plan (nothing signed)
- `POST /api/program/verify` — `{ program, csv, expectedHash }` → `{ matches, computedHash, expectedHash }`
- `GET /api/account?address=G...` — read-only Horizon testnet account + claimable balances
- `GET /api/claim/check?address=G...` — GrantProof envelopes waiting for an address (amount, deadline, claimable now)
- `POST /api/claim/xdr` — `{ address, balanceId }` → unsigned claim XDR for the recipient's own wallet (never send a secret key)

Example inputs: [`examples/demo-recipients.csv`](examples/demo-recipients.csv)
(the published round) and [`examples/sample-round.csv`](examples/sample-round.csv)
(a 300 XLM round with awaiting-address recipients).

No environment variables. The testnet evidence scripts
(`scripts/testnet-run.mjs`) generate demo keypairs into `.testnet-keys.json`
(chmod 600, gitignored) — testnet only, never commit or reuse those keys,
and do not re-run them against the published evidence round.

## Demo / submission checklist

Built for Stellar Hacks: Full Orbit (submission deadline 30 Dec 2026,
03:00 WIB). Demo video script and shot list:
[`docs/demo-video-script.md`](docs/demo-video-script.md).

- [x] Registered on DoraHacks as @kingkoung
- [x] Working Stellar testnet round with tx hashes (above)
- [x] README with run instructions, honest limits, example CSVs
- [x] One-click commitment verification + recipient envelope check
- [x] Horizon live report with labelled static fallback
- [x] Public open-source repository — https://github.com/zainumq/grantproof-stellar
- [x] Live demo URL a judge can open without installing — https://grantproof-stellar.pages.dev
- [ ] Demo video (script ready, not yet rendered)

MIT licensed — see [`LICENSE`](LICENSE).
