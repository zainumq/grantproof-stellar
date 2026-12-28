# GrantProof — Stellar testnet evidence (20 Dec 2026)

> **Update 28 Dec 2026:** the three envelopes shown as `pending` below
> (student-003/004/005, 400 XLM) expired unclaimed at the
> 2026-12-27T12:12:40Z claim deadline. Current reconciliation, re-verified
> against Horizon testnet on 28 Dec 2026 (`node scripts/verify-horizon.mjs`,
> all checks pass): 1000 = 450 claimed + 0 pending + 500 expired +
> 50 returned. The table below is the 20 Dec 2026 evidence snapshot.

Network: **Stellar testnet only**. Demo keypairs, friendbot-funded testnet XLM,
no real funds, not audited. Machine-readable copy: `src/testnet-evidence.json`
(the public report reads it directly).

- Program: Community Scholarship Fund — December 2026 Round — 1000 XLM, 8 recipients
- Organizer: `GDLOIJOAPVYEWQM2IBYLRSXSMK7ZDKAZ4CH3V37TMK3WXLJJTPPOKLF3`
- Commitment SHA-256: `5b9084de08a3ab9c75e08e28285aed543ec63004b85108ee5f66c056c4b8ead4`
- Commitment recorded: 2026-12-20T12:13:56Z (19:13:56 WIB), ledger 6349036, by organizer `GDLOIJOAPVYEWQM2IBYLRSXSMK7ZDKAZ4CH3V37TMK3WXLJJTPPOKLF3` — before the envelope transactions (ledgers 6349037/6349038). Timestamp source: Horizon testnet `created_at` for the commitment tx.
- Main claim deadline: 2026-12-27T12:12:40.000Z
- Accelerated expiry deadline (student-006/007 only): 2026-12-20T12:15:10.000Z

## Transactions (all verified successful on Horizon testnet)

| Step | Ledger | Tx | Explorer |
|---|---:|---|---|
| Commitment memo-hash (before funds move) | 6349036 | `dfc6fc4952f0ac198af1365b340d85ff6562b828bbbcf37f32fc868919e36bdc` | [stellar.expert](https://stellar.expert/explorer/testnet/tx/dfc6fc4952f0ac198af1365b340d85ff6562b828bbbcf37f32fc868919e36bdc) |
| Create envelopes — accelerated expiry batch | 6349037 | `38c4fcffd6ad59e6e9d4449faf1b8f3a4a8a13dd562d37a43a5c2a20a40a7b4f` | [stellar.expert](https://stellar.expert/explorer/testnet/tx/38c4fcffd6ad59e6e9d4449faf1b8f3a4a8a13dd562d37a43a5c2a20a40a7b4f) |
| Create envelopes — main batch | 6349038 | `640021e99418f166084dc456f89e85bc05099b214c0d2b7cf38beb85cc89afcb` | [stellar.expert](https://stellar.expert/explorer/testnet/tx/640021e99418f166084dc456f89e85bc05099b214c0d2b7cf38beb85cc89afcb) |

| Claim by student-001 | 6349065 | `249863d57d6b01847b56bb68dd5adb9366e9ac45f24985c5cbbe93e07cbbe608` | [stellar.expert](https://stellar.expert/explorer/testnet/tx/249863d57d6b01847b56bb68dd5adb9366e9ac45f24985c5cbbe93e07cbbe608) |
| Claim by student-002 | 6349066 | `b19c654dd585929bbc89d286c92581e1a2c10111c424fbcae0c42f84269a147a` | [stellar.expert](https://stellar.expert/explorer/testnet/tx/b19c654dd585929bbc89d286c92581e1a2c10111c424fbcae0c42f84269a147a) |
| Organizer reclaim after expiry | 6349068 | `f9d8807ab74aff6ef00fa685699226ad4d445268c85be782b7aa61d64b2152d1` | [stellar.expert](https://stellar.expert/explorer/testnet/tx/f9d8807ab74aff6ef00fa685699226ad4d445268c85be782b7aa61d64b2152d1) |
| Claim by student-008 | 6349067 | `afe65bf879efcca89ba31c5a4bdd32e1826b5f7a34123efd5494a522020b8f2c` | [stellar.expert](https://stellar.expert/explorer/testnet/tx/afe65bf879efcca89ba31c5a4bdd32e1826b5f7a34123efd5494a522020b8f2c) |

## Recipients

| ID | Address | Amount (XLM) | Status | Claimable balance ID |
|---|---|---:|---|---|

| student-001 | `GBNXN2BXJKCYIYCAQCCWOPBRSWOKCGVRCKTYJXZ6M7VOPGZMEFWRLGX6` | 200 | claimed | `000000009ada052bf0f96b4d3e37bc168396f7a352463902b9a5fa6df0ff1a876daf3179` |
| student-002 | `GAMRZOKAUI5W7HQ4UUBVRNABG3YS6H3N6TMISYDHPPPQVSZJHN2ODLGN` | 200 | claimed | `000000007c87e2fc5468435ea58b1041f7fbd01268394336bc6ed91dc5dcf9d548845e6e` |
| student-003 | `GDGEBQZZVHVUU3FQBRHF4NOOBP223LVJG6IX3SO5PU5PWACFITXLDKD2` | 150 | pending | `000000008c1130885d0c0af719a60fb27cab6e14c3c6d92d2f368c8705602008707b036e` |
| student-004 | `GBUJQ5DO26TLZRK777ELAXRRNA4YRAX3DVTVXDDGSSOLIGALWM3XQF4A` | 150 | pending | `00000000a11ca7ad3bfcf72b29a69486bf6970dd4fda46cda913ea1c2024a700396c3f55` |
| student-005 | `GA24TIWGVWX4SOR2M7W7YLEGQQ5U5IOXZ2EEGWMNHQFGRK2D3CJKGQTH` | 100 | pending | `0000000065f6fccf73e3e70a75bfc74cbecdc4c618ec627420f5c3eb7bed9f73ad3a429f` |
| student-006 | `GBSMRK7E77U6LNSYVKM3W2PPWSPMSOHDSRM5JXSD2QN3K3BU3X637Q5T` | 100 | expired | `00000000128e81c0daff64dbcd52aeb19c6a940d356452d9149dba8951f5011dbba74753` |
| student-007 | `GBLIHNKRMT6WTHTXQAFNYLPH4AU3RDMXJXIVE6MATT23OOPIDVM4NR2X` | 50 | returned | `0000000079c59020ff658ee65ba8b28c4d44efa0c87d51f3f154dc6661b4f7fb3444e01c` |
| student-008 | `GDXA6YGSQ47E3MWRMO2QKW7FO6TLHCDPDE6OK7MUBUQIBU7LULMXX3MQ` | 50 | claimed | `000000001bbc67cc29c122f65246bce0025343653d639bd27f6fc54f7fcaf04de6009d67` |

Report reconciliation: allocated 1000 = claimed 450 + pending 400 + expired 100 + returned 50.

Note: student-006/007 envelopes used an accelerated 150-second deadline so expiry + reclaim could be proven in one run; all other envelopes use the program deadline. Demo keypairs, testnet XLM only, not audited.
Commitment method: memo hash (SHA-256 of the canonical allocation document) on a
1-stroop self-payment by the organizer, recorded in ledger 6349036 —
before either create-envelope transaction — so the recipient list cannot be
quietly rewritten after disbursement. Anyone can recompute the hash from the
published list via `POST /api/program/verify`.

## Final Quality Gate (20 Dec 2026, separate proof round)

A separate small round with fresh demo keypairs (5 + 7 XLM testnet, 180-second
deadline) proving the four audit gates. It does not change the 1,000 XLM round
above. Machine-readable copy: `docs/quality-gate-evidence.json`; reproducible
via `scripts/quality-gate-round.mjs` (secrets stay outside the repo).

- Organizer: `GAGCVC3MBHKGENULNOKWB5T3AUKCJX5HJ73EEHPZE7SWWSIIBJ6YVUY3`
- Claim recipient: `GCJAVEZQDLEMI6VOMPR2F3CVQ35YHOBIRSULU3NQMYOW64D25LKJA22X`
- Reclaim recipient: `GBZETRNJ25UAHD22RRPAIGBJTC4A7LZRIW5WEYVQN27SNQH45UKCO437`
- Deadline: 2026-12-20T17:12:26Z
- Create both envelopes: ledger 6352583, tx
  [`b66cdf72b16e6213…`](https://stellar.expert/explorer/testnet/tx/b66cdf72b16e6213bffcfb58557d1ade4f0bacd3183fbb1648e3c7dcf47602fc)

| Gate | Proof | Result |
|---|---|---|
| 1. Recipient claims via wallet path | Unsigned XDR from public `POST https://grantproof-stellar.pages.dev/api/claim/xdr`, signed with the recipient keypair (recipient-wallet role), submitted to Horizon. Claim tx ledger 6352585, [`fda03da6f52aad7a…`](https://stellar.expert/explorer/testnet/tx/fda03da6f52aad7a9ae5ff9f921525d2ec8fcea55d36dec03b64a508cec7e3e1) | Successful; recipient balance 10000.0000000 → 10004.9999900 XLM (5 XLM envelope − 100-stroop fee); envelope gone from Horizon |
| 2a. Organizer cannot reclaim before deadline | Reclaim attempt 175 s before deadline, tx [`65ba400474fd6621…`](https://stellar.expert/explorer/testnet/tx/65ba400474fd662185c2dbf3e443686ffdbc15e0f3e4139a0328e405049a4e43), ledger 6352584 | **Rejected by the network**: `successful: false`, result codes `tx_failed` / `op_cannot_claim`; envelope still existed afterwards |
| 2b. Organizer can reclaim after deadline | Same envelope reclaimed after deadline, tx ledger 6352621, [`c1fff4a016c2dfac…`](https://stellar.expert/explorer/testnet/tx/c1fff4a016c2dfac1d6dd81341e6d8ccabcba6be6de72b3ee92473803ffde816) | Successful; organizer balance 9987.9999700 → 9994.9999600 XLM (7 XLM envelope − fee); envelope gone from Horizon |
| 3. Tampered list/amount fails verification | `npm test` — tamper test changes amounts, `verifyCommitment` returns `false`; API verify reports `matches: false` | Pass (24/24 tests) |
| 4. Public report matches Horizon | `node scripts/verify-horizon.mjs` (read-only): every evidence tx fetched from Horizon (commitment memo hash + source + ledger order, create ops per recipient, claim/reclaim ops + sources), organizer claimable balances vs report `existsOnHorizon`, statuses and reconciliation 1000 = 450 + 400 + 100 + 50 vs live report | All checks pass |

Honest boundary for Gate 1: the unsigned XDR came from the exact public demo
endpoint a recipient uses, and it was signed with the recipient demo keypair
in the recipient-wallet role — no external wallet app (e.g. Freighter) was
involved, and the demo `/api/claim/check` view only lists envelopes of the
published round's organizer, so this proof round's envelope was claimed by
balance id rather than discovered through that view.
