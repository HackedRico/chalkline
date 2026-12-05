import { useEffect, useEffectEvent, useState } from 'react'

const STEP_MS = 3500

export function useTour(
  stopIds: string[],
  showStop: (lineId: string | null) => void,
): { touring: boolean; start: () => void; stop: () => void } {
  const [step, setStep] = useState<number | null>(null)

  function goTo(next: number) {
    const lineId = stopIds[next]
    if (lineId === undefined) {
      setStep(null)
      showStop(null)
      return
    }
    setStep(next)
    showStop(lineId)
  }

  const advance = useEffectEvent(() => {
    if (step !== null) goTo(step + 1)
  })

  useEffect(() => {
    if (step === null) return
    const timer = window.setTimeout(advance, STEP_MS)
    return () => window.clearTimeout(timer)
  }, [step])

  return { touring: step !== null, start: () => goTo(0), stop: () => setStep(null) }
}
