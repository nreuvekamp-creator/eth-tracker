import { describe, it, expect } from 'vitest'
import { netWei, weiToEth, isValidEthAddress, WEI_PER_ETH } from './eth'

const A = '0xd8da6bf26964af9d7eed9e03e53415d37aa96045'
const B = '0x1db3439a222c519ab44bb1144fc28167b4fa6ee6'

describe('netWei', () => {
  it('telt inkomende waarde positief (ontvanger)', () => {
    const tx = { from: B, to: A, value: '250000000000000000', hash: '0x1', timeStamp: '1', isError: '0' }
    expect(netWei(tx, A, false)).toBe(250000000000000000n)
  })
  it('telt uitgaande waarde negatief (zender), case-insensitive', () => {
    const tx = { from: A.toUpperCase(), to: B, value: '1000000000000000000', hash: '0x2', timeStamp: '1', isError: '0' }
    expect(netWei(tx, A, false)).toBe(-1000000000000000000n)
  })
  it('mislukte tx: value telt niet, gas wel als includeGas', () => {
    const tx = { from: A, to: B, value: '1000000000000000000', gasUsed: '21000', gasPrice: '50000000000', hash: '0x3', timeStamp: '1', isError: '1' }
    expect(netWei(tx, A, false)).toBe(0n)
    expect(netWei(tx, A, true)).toBe(-(21000n * 50000000000n))
  })
  it('trekt gas af bij includeGas voor de zender', () => {
    const tx = { from: A, to: B, value: '0', gasUsed: '21000', gasPrice: '50000000000', hash: '0x4', timeStamp: '1', isError: '0' }
    expect(netWei(tx, A, true)).toBe(-(21000n * 50000000000n))
  })
  it('gas telt niet mee voor de ontvanger', () => {
    const tx = { from: B, to: A, value: '1000000000000000000', gasUsed: '21000', gasPrice: '50000000000', hash: '0x5', timeStamp: '1', isError: '0' }
    expect(netWei(tx, A, true)).toBe(1000000000000000000n)
  })
})

describe('weiToEth', () => {
  it('converteert 1 ETH', () => { expect(weiToEth(WEI_PER_ETH)).toBeCloseTo(1, 9) })
  it('converteert 0.25 ETH', () => { expect(weiToEth(250000000000000000n)).toBeCloseTo(0.25, 9) })
  it('behoudt teken', () => { expect(weiToEth(-500000000000000000n)).toBeCloseTo(-0.5, 9) })
})

describe('isValidEthAddress', () => {
  it('accepteert geldig adres', () => { expect(isValidEthAddress(A)).toBe(true) })
  it('accepteert checksummed adres', () => { expect(isValidEthAddress('0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045')).toBe(true) })
  it('weigert onzin', () => { expect(isValidEthAddress('bc1qxy')).toBe(false) })
  it('weigert te kort', () => { expect(isValidEthAddress('0x1234')).toBe(false) })
})
