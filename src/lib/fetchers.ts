import type { RawTx } from './eth'
import { mergeUsdWithFx, type PriceMaps } from './prices'

export const BLOCKSCOUT = 'https://eth.blockscout.com/api'

// Laat leeg voor keyless werking via Blockscout.
// Vul een gratis Etherscan API-key in om Etherscan te gebruiken als fallback.
export const ETHERSCAN_API_KEY = ''

const ETH_GENESIS = 1438905600 // 2015-07-07
const DAY = 86400

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function txBase(): string {
  return ETHERSCAN_API_KEY ? 'https://api.etherscan.io/api' : BLOCKSCOUT
}

async function fetchAction(
  action: 'txlist' | 'txlistinternal',
  address: string,
  onStatus: (s: string) => void,
): Promise<RawTx[]> {
  const out: RawTx[] = []
  const OFFSET = 1000
  const MAX_PAGES = 20
  const keyPart = ETHERSCAN_API_KEY ? `&apikey=${ETHERSCAN_API_KEY}` : ''
  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = `${txBase()}?module=account&action=${action}&address=${address}&startblock=0&endblock=99999999&page=${page}&offset=${OFFSET}&sort=asc${keyPart}`
    const res = await fetch(url)
    if (res.status === 429) {
      onStatus('Rate limit bereikt, wachten...')
      await sleep(5000)
      page--
      continue
    }
    if (!res.ok) throw new Error(`Ophalen ${action} faalde: ${res.status}`)
    const json = await res.json()
    const rows: RawTx[] = Array.isArray(json.result) ? json.result : []
    out.push(...rows)
    onStatus(`${action}: ${out.length} opgehaald voor ${address}`)
    if (rows.length < OFFSET) break
    await sleep(1100)
  }
  return out
}

/** Haalt normale én interne transacties op voor een adres. */
export async function fetchAddressTxs(
  address: string,
  onStatus: (s: string) => void,
  onProgress: (p: number) => void,
): Promise<RawTx[]> {
  onProgress(10)
  const normal = await fetchAction('txlist', address, onStatus)
  onProgress(55)
  const internal = await fetchAction('txlistinternal', address, onStatus)
  onProgress(100)
  return [...normal, ...internal]
}

/**
 * Haalt ETH/USD-dagkoersen (DefiLlama, terug tot ETH-genesis) op vanaf fromTsSeconds,
 * plus USD->EUR-koersen (Frankfurter) en combineert ze tot EUR+USD prijsmaps.
 */
export async function fetchPriceMaps(fromTsSeconds: number): Promise<PriceMaps> {
  const nowSec = Math.floor(Date.now() / 1000)
  const start = Math.max(ETH_GENESIS, fromTsSeconds - DAY)

  // DefiLlama: gechainde calls van span=400 (cap ~500 punten per call).
  const llama: { timestamp: number; price: number }[] = []
  let cursor = start
  for (let i = 0; i < 25 && cursor < nowSec; i++) {
    const url = `https://coins.llama.fi/chart/coingecko:ethereum?start=${cursor}&span=400&period=1d&searchWidth=600`
    const res = await fetch(url)
    if (!res.ok) break
    const json = await res.json()
    const prices = json?.coins?.['coingecko:ethereum']?.prices
    if (!Array.isArray(prices) || prices.length === 0) break
    for (const p of prices) llama.push({ timestamp: p.timestamp, price: p.price })
    const last = prices[prices.length - 1].timestamp
    if (last <= cursor) break
    cursor = last + DAY
    await sleep(300)
  }

  // Frankfurter USD->EUR over de hele periode (weekdagen; forward-fill gebeurt in mergeUsdWithFx).
  const startDate = new Date(start * 1000).toISOString().split('T')[0]
  const endDate = new Date(nowSec * 1000).toISOString().split('T')[0]
  const fx: Record<string, number> = {}
  try {
    const fxRes = await fetch(
      `https://api.frankfurter.dev/v1/${startDate}..${endDate}?base=USD&symbols=EUR`,
    )
    if (fxRes.ok) {
      const fxJson = await fxRes.json()
      for (const [date, obj] of Object.entries(fxJson.rates || {})) {
        fx[date] = (obj as { EUR: number }).EUR
      }
    }
  } catch {
    // EUR blijft leeg; USD blijft werken.
  }

  return mergeUsdWithFx(llama, fx)
}
