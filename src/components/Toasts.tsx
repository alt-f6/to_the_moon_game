import { useEffect } from 'react'
import { useGameStore, type Toast } from '../store/gameStore'

function ToastItem({ t }: { t: Toast }) {
  const dismiss = useGameStore((s) => s.dismissToast)
  useEffect(() => {
    const id = setTimeout(() => dismiss(t.id), t.kind.startsWith('news') ? 6000 : 3500)
    return () => clearTimeout(id)
  }, [t, dismiss])
  return (
    <div className={`toast ${t.kind}`} onClick={() => dismiss(t.id)}>
      {t.kind.startsWith('news') && <div className="toast-tag">СРОЧНАЯ НОВОСТЬ</div>}
      {t.text}
    </div>
  )
}

export function Toasts() {
  const toasts = useGameStore((s) => s.toasts)
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => <ToastItem key={t.id} t={t} />)}
    </div>
  )
}
