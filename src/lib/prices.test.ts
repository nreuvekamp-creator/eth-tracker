import { describe, it, expect } from 'vitest'
import { mergeUsdWithFx, closestPastPrice, dayKey } from './prices'

describe('dayKey', () => {
  it('geeft UTC datum', () => {
    expect(dayKey(1443398400)).toBe('2015-09-28')
  })
})

describe('mergeUsdWithFx', () => {
  const llama = [
    { timestamp: 1443398400, price: 10 }, // 2015-09-28
    { timestamp: 1443484800, price: 20 }, // 2015-09-29 (gat in fx)
  ]
  const fx = { '2015-09-28': 0.9 } // 2015-09-29 ontbreekt -> forward-fill 0.9
  it('bouwt USD-map', () => {
    const m = mergeUsdWithFx(llama, fx)
    expect(m.USD[1443398400]).toBe(10)
    expect(m.USD[1443484800]).toBe(20)
  })
  it('rekent EUR via forward-filled fx', () => {
    const m = mergeUsdWithFx(llama, fx)
    expect(m.EUR[1443398400]).toBeCloseTo(9, 6) // 10 * 0.9
    expect(m.EUR[1443484800]).toBeCloseTo(18, 6) // 20 * 0.9 (forward-fill)
  })
  it('laat EUR leeg tot eerste fx-koers bekend is', () => {
    const m = mergeUsdWithFx([{ timestamp: 1443312000, price: 5 }, ...llama], {
      '2015-09-28': 0.9,
    })
    expect(m.EUR[1443312000]).toBeUndefined() // 2015-09-27, vóór eerste fx
    expect(m.EUR[1443398400]).toBeCloseTo(9, 6)
  })
})

describe('closestPastPrice', () => {
  const map = { 100: 1, 200: 2, 300: 3 }
  it('pakt exacte match', () => { expect(closestPastPrice(map, 200)).toBe(2) })
  it('pakt dichtstbijzijnde eerdere', () => { expect(closestPastPrice(map, 250)).toBe(2) })
  it('valt terug op vroegste als ts vóór alles ligt', () => { expect(closestPastPrice(map, 50)).toBe(1) })
  it('pakt laatste als ts na alles ligt', () => { expect(closestPastPrice(map, 9999)).toBe(3) })
})
