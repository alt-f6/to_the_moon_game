import { useEffect } from 'react'
import { useGameStore } from '../store/gameStore'

/** Ticks the market at `speed` game-hours per second; Space toggles pause. */
export function useGameLoop() {
  const speed = useGameStore((s) => s.speed)

  useEffect(() => {
    if (!speed) return
    const id = setInterval(() => useGameStore.getState().tick(), 1000 / speed)
    return () => clearInterval(id)
  }, [speed])

  useEffect(() => {
    let lastSpeed: Exclude<typeof speed, 0> = 1
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) return
      e.preventDefault()
      const { speed: cur, setSpeed, bankrupt } = useGameStore.getState()
      if (bankrupt) return
      if (cur) { lastSpeed = cur; setSpeed(0) } else setSpeed(lastSpeed)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
