export const WEI_PER_ETH = 10n ** 18n

export interface RawTx {
  from: string
  to: string
  value: string
  gasUsed?: string
  gasPrice?: string
  isError?: string
  hash: string
  timeStamp: string
}

export function isValidEthAddress(addr: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(addr.trim())
}

/**
 * Netto wei-verandering voor `address` in deze transactie.
 * +value als ontvanger, -value als zender. Mislukte tx: value telt niet mee.
 * Als includeGas en address de zender is: trek gasUsed*gasPrice af.
 */
export function netWei(tx: RawTx, address: string, includeGas: boolean): bigint {
  const addr = address.toLowerCase()
  const from = (tx.from || '').toLowerCase()
  const to = (tx.to || '').toLowerCase()
  const failed = tx.isError === '1'
  let wei = 0n
  if (!failed) {
    const value = BigInt(tx.value || '0')
    if (to === addr) wei += value
    if (from === addr) wei -= value
  }
  if (includeGas && from === addr && tx.gasUsed && tx.gasPrice) {
    wei -= BigInt(tx.gasUsed) * BigInt(tx.gasPrice)
  }
  return wei
}

/** Converteert wei (BigInt) naar ETH (float) met behoud van precisie. */
export function weiToEth(wei: bigint): number {
  const negative = wei < 0n
  const abs = negative ? -wei : wei
  const gwei = abs / 1_000_000_000n // wei -> gwei (integer deel)
  const remainder = abs % 1_000_000_000n
  const eth = Number(gwei) / 1_000_000_000 + Number(remainder) / 1e18
  return negative ? -eth : eth
}
