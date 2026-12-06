import { useLayoutEffect, useState, useSyncExternalStore, type RefObject } from 'react'
import type { Size } from './layout.ts'

const NOT_MEASURED: Size = { width: 0, height: 0 }

export function useMediaQuery(media: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(media)
      query.addEventListener('change', notify)
      return () => query.removeEventListener('change', notify)
    },
    () => window.matchMedia(media).matches,
  )
}

export function useElementSize(elementRef: RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>(NOT_MEASURED)
  useLayoutEffect(() => {
    const element = elementRef.current
    if (element === null) {
      return
    }
    const measure = () => {
      const { width, height } = element.getBoundingClientRect()
      setSize((last) => (last.width === width && last.height === height ? last : { width, height }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [elementRef])
  return size
}
