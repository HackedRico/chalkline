import { useEffect, useState } from 'react'
import { SRGBColorSpace, TextureLoader, type Texture } from 'three'

export type AerialPhoto = { status: 'absent' } | { status: 'loading' } | { status: 'ready'; texture: Texture }

export const AERIAL_SIDE_M = 200
const ANISOTROPY = 16
const ABSENT: AerialPhoto = { status: 'absent' }
const LOADING: AerialPhoto = { status: 'loading' }

export function useAerialPhoto(url: string | null): AerialPhoto {
  const [settled, setSettled] = useState<{ url: string; texture: Texture | null } | null>(null)
  useEffect(() => {
    if (url === null) {
      return
    }
    let abandoned = false
    let loaded: Texture | null = null
    new TextureLoader().load(
      url,
      (texture) => {
        if (abandoned) {
          texture.dispose()
          return
        }
        texture.colorSpace = SRGBColorSpace
        texture.anisotropy = ANISOTROPY
        loaded = texture
        setSettled({ url, texture })
      },
      undefined,
      () => {
        if (!abandoned) {
          setSettled({ url, texture: null })
        }
      },
    )
    return () => {
      abandoned = true
      loaded?.dispose()
    }
  }, [url])
  if (url === null) {
    return ABSENT
  }
  if (settled === null || settled.url !== url) {
    return LOADING
  }
  return settled.texture === null ? ABSENT : { status: 'ready', texture: settled.texture }
}
