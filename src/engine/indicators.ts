import type { Candle } from './types'

export interface SmaPoint {
  time: number
  value: number
}

/**
 * Простая скользящая средняя цен закрытия за последние n свечей.
 * Первые n - 1 свечей пропускаются: для них не хватает данных.
 * Сумма окна не пересчитывается заново, а «скользит»:
 * прибавляем новую цену и вычитаем ту, что выпала из окна.
 */
export function calcSMA(bars: Candle[], n: number): SmaPoint[] {
  const out: SmaPoint[] = []
  let sum = 0
  for (let i = 0; i < bars.length; i++) {
    sum += bars[i].close
    if (i >= n) sum -= bars[i - n].close
    if (i >= n - 1) out.push({ time: bars[i].time, value: sum / n })
  }
  return out
}
