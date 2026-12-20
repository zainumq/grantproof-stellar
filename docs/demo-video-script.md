# GrantProof — demo video (English, rendered)

Status: **rendered** — `docs/grantproof-demo.mp4`, 1280×720, 2:19
(139.1 s, under the 2:30 limit), English TTS narration (not the founder's
voice), burned-in English subtitles, all on-screen text English.
Every number and tx hash matches the testnet evidence. Not uploaded yet;
upload is part of the DoraHacks submission step, pending founder approval.

## Segments

### 0:00–0:17 — The problem
Visual: three question cards (original list? edited later? unclaimed funds?).
Narration: "Small grant organizers still run disbursement from spreadsheets
and transfer screenshots. Donors cannot tell if money reached the original
list, if the list was edited, or what happened to unclaimed funds.
GrantProof makes small grants publicly provable on Stellar."

### 0:17–0:35 — Commitment before funds move
Visual: flow CSV → SHA-256 → memo hash → envelopes; commitment hash
`5b9084de…ead4`, ledger 6349036, tx `dfc6fc4952f0ac19…868919e36bdc`,
envelopes created after (ledgers 6349037/6349038).
Narration: "First, the recipient list is locked. Its SHA-256 hash was
recorded on Stellar testnet at ledger 6349036, before any envelope existed.
The commitment transaction is shown here, so the list cannot be quietly
rewritten later."

### 0:35–1:04 — Final Quality Gate 1: recipient claim
Visual: POST /api/claim/xdr → recipient signs → Horizon testnet; claim tx
`fda03da6f52aad7a…cec7e3e1`, ledger 6352585, balance
10000.0000000 → 10004.9999900 XLM. Caption: "Honest limit: recipient
keypair in the wallet role — no external wallet integration yet."
Narration: "Each grant is a claimable balance envelope. In our quality
gate, the recipient took an unsigned claim transaction from the public demo
endpoint, signed it, and claimed 5 testnet XLM at ledger 6352585. The
balance rose from 10000 to 10004.99999. Honest note: signing used the
recipient keypair in the wallet role. There is no external wallet
integration yet."

### 1:04–1:21 — Final Quality Gate 2a: early reclaim rejected
Visual: RECLAIM REJECTED card — 175 seconds before deadline,
`successful: false`, `tx_failed / op_cannot_claim`, ledger 6352584,
tx `65ba400474fd6621…049a4e43`; envelope still locked.
Narration: "The organizer cannot take funds back early. 175 seconds before
the deadline, reclaim was rejected by the network with op_cannot_claim, at
ledger 6352584. The envelope stayed locked for the recipient."

### 1:21–1:35 — Final Quality Gate 2b: reclaim after deadline
Visual: RECLAIM SUCCESSFUL — same envelope, 7 XLM returned, ledger 6352621,
tx `c1fff4a016c2dfac…ffde816`, organizer balance
9987.9999700 → 9994.9999600 XLM.
Narration: "After the deadline, the same envelope could be reclaimed.
7 testnet XLM returned to the organizer at ledger 6352621. Unclaimed funds
come back. They never vanish, and they cannot be taken early."

### 1:35–1:48 — Final Quality Gate 3: tampering
Visual: published list `matches: true` vs tampered amounts (201/199)
`matches: false`; verify endpoint shown.
Narration: "Tampering is visible. Change one recipient or one amount,
recompute the hash, and verification returns matches: false. The published
list recomputes to the exact commitment recorded on chain."

### 1:48–2:05 — Final Quality Gate 4: public report
Visual: live report screenshot (1,000 / 450 / 400 / 100 / 50 XLM) and the
equation 450+400+100+50 = 1,000.
Narration: "The public report reconciles 100%: 1000 XLM allocated equals
450 claimed, plus 400 pending, plus 100 expired, plus 50 returned. Every
status is cross-checked against Horizon transactions."

### 2:05–2:19 — Close
Visual: logo, live demo and repository URLs, "Stellar testnet prototype ·
not audited · verify every tx yourself".
Narration: "GrantProof is a Stellar testnet prototype, not audited, built
for small community rounds. Try the live demo, inspect the public
repository, and verify every transaction yourself. Small grants, publicly
provable."

## Verification done
- [x] Duration 139.1 s ≤ 150 s, 1280×720, H.264 + AAC audio present
- [x] Frame extracted at the midpoint of every segment and inspected:
      English-only text, subtitles readable, no overlap with evidence cards
- [x] No secret keys or internal files on screen; hashes/ledgers match
      `testnet-evidence.md` and `docs/quality-gate-evidence.json`
- [ ] Upload (YouTube/DoraHacks) — pending founder approval at submission
