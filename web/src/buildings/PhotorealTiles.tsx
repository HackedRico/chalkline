import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type RefObject } from 'react'
import { MathUtils, Raycaster, Vector3, type Group } from 'three'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { TilesAttributionOverlay, TilesPlugin, TilesRenderer } from '3d-tiles-renderer/r3f'
import {
  GLTFExtensionsPlugin,
  GoogleCloudAuthPlugin,
  ReorientationPlugin,
  TileCompressionPlugin,
  TilesFadePlugin,
  UpdateOnChangePlugin,
} from '3d-tiles-renderer/plugins'

const DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/'
const GROUND_PROBE_HEIGHT_M = 1500
const GROUND_SETTLE_FRAMES = 240
const PROBE_COUNT = 8

export function PhotorealTiles(props: { apiKey: string; lat: number; lon: number; clearRadius: number; onFailure: () => void }) {
  const { apiKey, lat, lon, clearRadius, onFailure } = props
  const authArgs = useMemo(() => [{ apiToken: apiKey, autoRefreshToken: true }], [apiKey])
  const gltfArgs = useMemo(() => [{ dracoLoader: new DRACOLoader().setDecoderPath(DRACO_DECODER_PATH) }], [])
  const originArgs = useMemo(() => [{ lat: lat * MathUtils.DEG2RAD, lon: lon * MathUtils.DEG2RAD, height: 0 }], [lat, lon])
  const anchor = useGroundSnap(clearRadius)
  return (
    // ReorientationPlugin leaves X pointing west and Z pointing north, so a half turn gives X east and Z south.
    <group ref={anchor} rotation-y={Math.PI}>
      <TilesRenderer key={apiKey} onLoadError={onFailure}>
        <TilesPlugin plugin={GoogleCloudAuthPlugin} args={authArgs} />
        <TilesPlugin plugin={GLTFExtensionsPlugin} args={gltfArgs} />
        <TilesPlugin plugin={TileCompressionPlugin} />
        <TilesPlugin plugin={UpdateOnChangePlugin} />
        <TilesPlugin plugin={TilesFadePlugin} />
        <TilesPlugin plugin={ReorientationPlugin} args={originArgs} />
        <TilesAttributionOverlay className="sv-attribution" style={{ bottom: 'var(--sv-covered-bottom, 0px)', left: '6px' }} />
      </TilesRenderer>
    </group>
  )
}

function useGroundSnap(clearRadius: number): RefObject<Group | null> {
  const anchor = useRef<Group>(null)
  const raycaster = useMemo(() => new Raycaster(new Vector3(), new Vector3(0, -1, 0)), [])
  const frames = useRef(0)
  useFrame(() => {
    const group = anchor.current
    if (group === null || frames.current > GROUND_SETTLE_FRAMES) {
      return
    }
    const heights = Array.from({ length: PROBE_COUNT }, (_, index) => {
      const angle = (index / PROBE_COUNT) * Math.PI * 2
      raycaster.ray.origin.set(Math.cos(angle) * clearRadius, GROUND_PROBE_HEIGHT_M, Math.sin(angle) * clearRadius)
      const [hit] = raycaster.intersectObject(group, true)
      return hit === undefined ? Number.POSITIVE_INFINITY : hit.point.y
    })
    const ground = Math.min(...heights)
    if (Number.isFinite(ground)) {
      frames.current += 1
      group.position.y -= ground
    }
  })
  return anchor
}
