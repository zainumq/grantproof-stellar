// Read-only Stellar testnet access via Horizon. No keys, no signing here.
export const TESTNET = {
  horizonUrl: "https://horizon-testnet.stellar.org",
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
};

function horizonFetch(fetchImpl, url) {
  // Bound every Horizon read so a slow network degrades to the static
  // evidence fallback instead of hanging the report.
  return fetchImpl(url, { signal: AbortSignal.timeout(8000) });
}

export async function fetchAccount(address, fetchImpl = fetch) {
  const res = await horizonFetch(fetchImpl, `${TESTNET.horizonUrl}/accounts/${address}`);
  if (res.status === 404) return null; // account does not exist yet
  if (!res.ok) throw new Error(`Horizon ${res.status} for ${address}`);
  const data = await res.json();
  return {
    accountId: data.account_id,
    sequence: data.sequence,
    balances: (data.balances ?? []).map((b) => ({
      asset: b.asset_type === "native" ? "XLM" : `${b.asset_code}:${b.asset_issuer}`,
      balance: b.balance,
    })),
  };
}

function mapClaimable(r) {
  return {
    id: r.id,
    amount: r.amount,
    asset: r.asset === "native" ? "XLM" : r.asset,
    sponsor: r.sponsor,
    lastModifiedLedger: r.last_modified_ledger ?? null,
    lastModifiedTime: r.last_modified_time ?? null,
    claimants: (r.claimants ?? []).map((c) => ({
      destination: c.destination,
      predicate: c.predicate ?? null,
    })),
  };
}

/** Claimable balances where `claimant` is one of the claimants. */
export async function fetchClaimableBalances(claimant, fetchImpl = fetch) {
  const url = `${TESTNET.horizonUrl}/claimable_balances?claimant=${encodeURIComponent(claimant)}&limit=50`;
  const res = await horizonFetch(fetchImpl, url);
  if (!res.ok) throw new Error(`Horizon ${res.status} claimable_balances`);
  const data = await res.json();
  return (data?._embedded?.records ?? []).map(mapClaimable);
}

/** One claimable balance by id, or null when Horizon no longer lists it. */
export async function fetchClaimableBalance(balanceId, fetchImpl = fetch) {
  const res = await horizonFetch(
    fetchImpl,
    `${TESTNET.horizonUrl}/claimable_balances/${encodeURIComponent(balanceId)}`,
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Horizon ${res.status} claimable_balance ${balanceId}`);
  return mapClaimable(await res.json());
}

/**
 * Extract the recipient claim deadline (unix seconds) from a Horizon
 * predicate tree. GrantProof recipients get `before_absolute_time`; the
 * organizer reclaim predicate is NOT(before_absolute_time), which this
 * deliberately does not descend into.
 */
export function predicateDeadlineUnix(predicate) {
  if (!predicate || typeof predicate !== "object") return null;
  // Horizon renders the predicate as abs_before / abs_before_epoch.
  if (predicate.abs_before_epoch) return Number(predicate.abs_before_epoch);
  if (predicate.abs_before) return Math.floor(Date.parse(predicate.abs_before) / 1000);
  if (predicate.before_absolute_time) return Number(predicate.before_absolute_time);
  for (const key of ["and", "or"]) {
    for (const sub of predicate[key] ?? []) {
      const found = predicateDeadlineUnix(sub);
      if (found) return found;
    }
  }
  return null;
}
