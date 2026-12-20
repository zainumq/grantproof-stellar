# GrantProof — demo video script (English, 2–3 minutes)

Status: script + shot list only. Not rendered, not uploaded.
Format: screen recording of the local demo (or live demo once deployed),
English voiceover, English subtitles. Target runtime ≈ 2:30 at a calm pace
(~330 spoken words). Every number shown must match the testnet evidence:
1,000 XLM, 8 recipients, 450 claimed / 400 pending / 100 expired / 50 returned,
commitment ledger 6349036. If recorded after 27 Dec 2026, refresh the report
from Horizon first and narrate the statuses actually on screen.

## Shot list + narration

### 0:00–0:25 — The problem (report page, slow scroll)
Visual: GrantProof header and public report stats.
Narration: "Small grant organizers — a scholarship fund, a prize committee,
a local foundation — still run disbursement from spreadsheets and transfer
screenshots. Donors can't tell whether the money reached the people on the
original list, whether the list was quietly edited, or what happened to
unclaimed funds. GrantProof fixes that on Stellar."

### 0:25–0:55 — Commitment before funds move (commitment card + Verify button)
Visual: commitment hash, click "Verify published list" → green Match.
Then swap two amounts in the CSV, verify again → red No match. Undo.
Narration: "First, the organizer publishes the recipient list, and its
SHA-256 hash is recorded on Stellar — in our testnet round, at ledger
6349036 — before any envelope is created. Anyone can recompute it. Change
one amount, and the verification fails. The list cannot be rewritten in
secret after the money moves."

### 0:55–1:30 — Envelopes, claim, reclaim (recipient table + explorer links)
Visual: recipient rows with status pills; open one claim tx and the reclaim
tx on stellar.expert.
Narration: "Each grant becomes a Stellar claimable balance: an envelope the
recipient can claim any time before the deadline, and that only the
organizer can reclaim after it. In this round, three students claimed,
one envelope expired, and the organizer reclaimed one after expiry —
every step is a public transaction. Native XLM needs no trustline; a
non-native asset like USDC would need the recipient's trustline first."

### 1:30–2:00 — Recipient check + unsigned claim XDR (claim section)
Visual: paste a pending recipient address (student-003), Check envelopes,
then Build unsigned claim XDR.
Narration: "Recipients don't need an account with us. They paste their
Stellar address, see their envelope and deadline straight from Horizon,
and build an unsigned claim transaction to sign in their own wallet.
GrantProof never touches a secret key."

### 2:00–2:30 — Accountability report + honest limits (stats, CSV export)
Visual: stats row reconciling to 1,000, Export accountability CSV, footer.
Narration: "And the whole round reconciles on one public page: allocated,
claimed, pending, expired, returned — exportable as CSV for auditors.
Honest limits: this is a testnet prototype, not audited, and a recipient
without an address yet is committed on the list but not escrowed until
their envelope exists. GrantProof: small grants, publicly provable."

## Recording checklist
- [ ] Refresh report from Horizon; confirm on-screen statuses before narrating
- [ ] Browser zoom so hash, pills, and tx links are readable at 720p
- [ ] English voiceover + burned-in English subtitles (no Indonesian text on screen)
- [ ] No secret keys, no `.testnet-keys.json`, no internal research files on screen
- [ ] End card: GrantProof, DoraHacks @kingkoung, repo + demo links once public
