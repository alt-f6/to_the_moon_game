import { useEffect, useRef, useState } from 'react'
import {
  CandlestickSeries, ColorType, CrosshairMode, LineSeries, LineStyle, createChart,
  type CandlestickData, type IChartApi, type IPriceLine, type ISeriesApi, type LineData, type UTCTimestamp,
} from 'lightweight-charts'
import { useGameStore } from '../store/gameStore'
import { calcSMA, type SmaPoint } from '../engine/indicators'
import type { Candle } from '../engine/types'

const TIMEFRAMES = [
  { label: '1ч', period: 3600 },
  { label: '4ч', period: 4 * 3600 },
  { label: '1д', period: 24 * 3600 },
]

const COLORS = { up: '#16c784', down: '#ea3943', text: '#8b93a7', grid: '#1e2433', border: '#2a3142', sma: '#22d3ee' }

// Сколько свечей берём в скользящую среднюю
const SMA_PERIOD = 20

const toBar = (c: Candle): CandlestickData<UTCTimestamp> => ({ ...c, time: c.time as UTCTimestamp })
const toLine = (p: SmaPoint): LineData<UTCTimestamp> => ({ ...p, time: p.time as UTCTimestamp })

function aggregate(candles: Candle[], period: number): Candle[] {
  if (period === 3600) return candles
  const out: Candle[] = []
  for (const c of candles) {
    const t = Math.floor(c.time / period) * period
    const last = out.at(-1)
    if (last && last.time === t) {
      last.high = Math.max(last.high, c.high)
      last.low = Math.min(last.low, c.low)
      last.close = c.close
    } else out.push({ ...c, time: t })
  }
  return out
}

/** The aggregated bar containing candles[index]. */
function bucketAt(candles: Candle[], index: number, period: number): Candle {
  const t = Math.floor(candles[index].time / period) * period
  let i = index
  while (i > 0 && candles[i - 1].time >= t) i--
  return aggregate(candles.slice(i, index + 1), period)[0]
}

export function PriceChart() {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const smaRef = useRef<ISeriesApi<'Line'> | null>(null)
  const linesRef = useRef<IPriceLine[]>([])
  const rendered = useRef<{ period: number; lastTime: number } | null>(null)
  const [period, setPeriod] = useState(3600)
  const [showSma, setShowSma] = useState(true)

  const candles = useGameStore((s) => s.candles)
  const positions = useGameStore((s) => s.account.positions)
  const orders = useGameStore((s) => s.account.orders)

  useEffect(() => {
    const chart = createChart(containerRef.current!, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: COLORS.text, fontFamily: 'inherit' },
      grid: { vertLines: { color: COLORS.grid }, horzLines: { color: COLORS.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: COLORS.border },
      timeScale: { borderColor: COLORS.border, timeVisible: true, secondsVisible: false, rightOffset: 8 },
      localization: { locale: 'ru-RU' },
    })
    seriesRef.current = chart.addSeries(CandlestickSeries, {
      upColor: COLORS.up, downColor: COLORS.down, borderVisible: false,
      wickUpColor: COLORS.up, wickDownColor: COLORS.down,
    })
    // Линия SMA поверх свечей. Свою метку цены справа ей не показываем, чтобы не путать с текущей ценой
    smaRef.current = chart.addSeries(LineSeries, {
      color: COLORS.sma, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
    })
    chartRef.current = chart
    return () => {
      chart.remove()
      chartRef.current = null
      seriesRef.current = null
      smaRef.current = null
      linesRef.current = []
      rendered.current = null
    }
  }, [])

  useEffect(() => {
    const series = seriesRef.current
    const sma = smaRef.current
    if (!series || !sma || candles.length === 0) return
    const last = candles[candles.length - 1]
    const prev = rendered.current
    const startIdx = prev && prev.period === period ? candles.findIndex((c) => c.time === prev.lastTime) : -1
    if (startIdx === -1) {
      // First render, timeframe switch or a new game: redraw everything.
      const bars = aggregate(candles, period)
      series.setData(bars.map(toBar))
      // SMA считаем по свечам выбранного таймфрейма, а не по часовым
      sma.setData(calcSMA(bars, SMA_PERIOD).map(toLine))
    } else if (startIdx + 1 < candles.length) {
      for (let i = startIdx + 1; i < candles.length; i++) series.update(toBar(bucketAt(candles, i, period)))
      // Обновляем точки SMA, начиная с первого бара, который поменялся.
      // На 4ч и 1д последний бар ещё «растёт», поэтому его точку надо заменить, а не добавить.
      const firstChanged = Math.floor(candles[startIdx + 1].time / period) * period
      const points = calcSMA(aggregate(candles, period), SMA_PERIOD)
      let k = points.length
      while (k > 0 && points[k - 1].time >= firstChanged) k--
      for (; k < points.length; k++) sma.update(toLine(points[k]))
    }
    rendered.current = { period, lastTime: last.time }
  }, [candles, period])

  // Кнопка «SMA» прячет и показывает линию, данные при этом не пересчитываются
  useEffect(() => {
    smaRef.current?.applyOptions({ visible: showSma })
  }, [showSma])

  useEffect(() => {
    const series = seriesRef.current
    if (!series) return
    for (const l of linesRef.current) series.removePriceLine(l)
    const add = (price: number, color: string, title: string, lineStyle = LineStyle.Dashed) =>
      linesRef.current.push(series.createPriceLine({ price, color, title, lineStyle, lineWidth: 1, axisLabelVisible: true }))
    linesRef.current = []
    for (const p of positions) {
      add(p.entry, '#3b82f6', `${p.side === 'long' ? 'Лонг' : 'Шорт'} x${p.leverage}`, LineStyle.Solid)
      add(p.liq, '#f59e0b', 'Ликв.')
      if (p.sl !== undefined) add(p.sl, COLORS.down, 'SL')
      if (p.tp !== undefined) add(p.tp, COLORS.up, 'TP')
    }
    const orderTitle = { 'spot-buy': 'Лимит покупка', 'spot-sell': 'Лимит продажа', 'futures-long': 'Лимит лонг', 'futures-short': 'Лимит шорт' }
    for (const o of orders) add(o.price, '#a855f7', orderTitle[o.kind], LineStyle.Dotted)
  }, [positions, orders])

  return (
    <div className="panel chart-panel">
      <div className="chart-toolbar">
        <span className="chart-title">BTC / USD</span>
        <div className="seg-group">
          {TIMEFRAMES.map((tf) => (
            <button key={tf.period} className={period === tf.period ? 'active' : ''} onClick={() => setPeriod(tf.period)}>
              {tf.label}
            </button>
          ))}
        </div>
        <div className="seg-group">
          <button className={showSma ? 'active' : ''} onClick={() => setShowSma((v) => !v)} title="Средняя цена за 20 свечей">
            SMA {SMA_PERIOD}
          </button>
        </div>
        <button className="ghost small" onClick={() => chartRef.current?.timeScale().scrollToRealTime()}>
          ⟶ к текущей цене
        </button>
      </div>
      <div ref={containerRef} className="chart-container" />
    </div>
  )
}
