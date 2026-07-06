export interface PriceMaps {
  USD: Record<number, number>
  EUR: Record<number, number>
}

/** YYYY-MM-DD (UTC) voor een timestamp in seconden. */
export function dayKey(tsSeconds: number): string {
  return new Date(tsSeconds * 1000).toISOString().split('T')[0]
}

/**
 * Bouwt USD- en EUR-prijsmaps. USD komt direct uit DefiLlama.
 * EUR = USD * dagelijkse USD->EUR-koers, forward-filled voor gaten (weekenden).
 * Zolang er nog geen fx-koers bekend is, blijft EUR voor die dag leeg.
 */
export function mergeUsdWithFx(
  llamaPrices: { timestamp: number; price: number }[],
  fx: Record<string, number>,
): PriceMaps {
  const USD: Record<number, number> = {}
  const EUR: Record<number, number> = {}
  const sorted = [...llamaPrices].sort((a, b) => a.timestamp - b.timestamp)
  let lastFx: number | null = null
  for (const p of sorted) {
    USD[p.timestamp] = p.price
    const k = dayKey(p.timestamp)
    if (fx[k] != null) lastFx = fx[k] // forward-fill
    if (lastFx != null) EUR[p.timestamp] = p.price * lastFx
  }
  return { USD, EUR }
}

/** Prijs op de dichtstbijzijnde timestamp <= tsSeconds; anders de vroegst beschikbare. */
export function closestPastPrice(map: Record<number, number>, tsSeconds: number): number {
  const keys = Object.keys(map).map(Number)
  if (keys.length === 0) return 0
  const past = keys.filter((t) => t <= tsSeconds)
  if (past.length === 0) return map[Math.min(...keys)]
  return map[Math.max(...past)]
}
