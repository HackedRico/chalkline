import { BackSide, DoubleSide, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'
import {
  asphalt,
  asphaltShingles,
  brick,
  concrete,
  lapSiding,
  lawn,
  oakFloor,
  paint,
  panelDoor,
  windowSky,
} from './textures.ts'

function once<T>(create: () => T): () => T {
  let value: T | undefined
  return () => {
    value ??= create()
    return value
  }
}

export const houseMaterials = once(() => {
  const siding = lapSiding('#c9c2b3')
  const shingles = asphaltShingles('#4a4946')
  const foundation = concrete('#9d9b94')
  const flatwork = concrete('#c4c1b8', 37)
  const lawnSurface = lawn()
  const road = asphalt()
  const masonry = brick()
  const membrane = concrete('#8f918e', 43)
  return {
    siding: new MeshStandardMaterial({ ...siding, bumpScale: 1.2, roughness: 0.82, color: '#ffffff' }),
    brick: new MeshStandardMaterial({ ...masonry, roughness: 0.9 }),
    trim: new MeshStandardMaterial({ color: '#f4f2ec', roughness: 0.55 }),
    shutter: new MeshStandardMaterial({ color: '#2f3b37', roughness: 0.6 }),
    roof: new MeshStandardMaterial({ ...shingles, bumpScale: 1.6, roughness: 0.92 }),
    membrane: new MeshStandardMaterial({ ...membrane, roughness: 0.95 }),
    soffit: new MeshStandardMaterial({ color: '#ecebe5', roughness: 0.8, side: BackSide }),
    ridgeCap: new MeshStandardMaterial({ color: '#3d3c3a', roughness: 0.9 }),
    foundation: new MeshStandardMaterial({ ...foundation, roughness: 0.95 }),
    flatwork: new MeshStandardMaterial({ ...flatwork, roughness: 0.9 }),
    glass: new MeshPhysicalMaterial({ color: '#33424f', roughness: 0.03, metalness: 0.35, envMapIntensity: 2.4, clearcoat: 1 }),
    frontDoor: new MeshStandardMaterial({ map: panelDoor('#6e2a25', { columns: 2, rows: 3 }), roughness: 0.45 }),
    garageDoor: new MeshStandardMaterial({ map: panelDoor('#efede6', { columns: 4, rows: 4 }), roughness: 0.6 }),
    hardware: new MeshStandardMaterial({ color: '#b08d4a', roughness: 0.3, metalness: 0.9 }),
    lawn: new MeshStandardMaterial({ ...lawnSurface, roughness: 1, vertexColors: true }),
    asphalt: new MeshStandardMaterial({ ...road, roughness: 0.95 }),
    foliage: new MeshStandardMaterial({ color: '#4d6a33', roughness: 0.9 }),
    hedge: new MeshStandardMaterial({ color: '#3f5a2a', roughness: 0.9 }),
    bark: new MeshStandardMaterial({ color: '#5a4636', roughness: 1 }),
    equipment: new MeshStandardMaterial({ color: '#b9bcb8', roughness: 0.5, metalness: 0.4 }),
  }
})

export const roomMaterials = once(() => {
  const walls = paint('#ebe6dc')
  const floor = oakFloor()
  return {
    wall: new MeshStandardMaterial({ ...walls, roughness: 0.92 }),
    floor: new MeshStandardMaterial({ ...floor, roughness: 0.55 }),
    ceiling: new MeshStandardMaterial({ color: '#f7f6f2', roughness: 0.95, side: DoubleSide }),
    cutCeiling: new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.12, depthWrite: false, side: DoubleSide }),
    trim: new MeshStandardMaterial({ color: '#fbfaf6', roughness: 0.45 }),
    door: new MeshStandardMaterial({ map: panelDoor('#f6f4ee', { columns: 2, rows: 3 }), roughness: 0.5 }),
    sky: new MeshStandardMaterial({ map: windowSky(), emissiveMap: windowSky(), emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.1 }),
    cut: new MeshStandardMaterial({ color: '#2c3430', roughness: 0.8 }),
    slab: new MeshStandardMaterial({ color: '#d9d6ce', roughness: 0.9 }),
    hardware: new MeshStandardMaterial({ color: '#8c8f8c', roughness: 0.3, metalness: 0.9 }),
  }
})

export type HouseMaterials = ReturnType<typeof houseMaterials>
export type RoomMaterials = ReturnType<typeof roomMaterials>
