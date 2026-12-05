import { useEffect } from 'react'

export function useDisposal(resource: { dispose: () => void }): void {
  useEffect(() => () => resource.dispose(), [resource])
}
