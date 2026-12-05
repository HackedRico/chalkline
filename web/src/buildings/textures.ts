import { CanvasTexture, NoColorSpace, RepeatWrapping, SRGBColorSpace, type Texture } from 'three'

type Draw = (context: CanvasRenderingContext2D, size: number, random: () => number) => void

export type SurfaceTextures = { map: Texture; bumpMap?: Texture }

const TEXTURE_SIZE = 512
const ANISOTROPY = 8

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function paintCanvas(draw: Draw, seed: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = TEXTURE_SIZE
  canvas.height = TEXTURE_SIZE
  const context = canvas.getContext('2d')
  if (context === null) {
    throw new Error('2D canvas is unavailable, so the viewer cannot paint its materials.')
  }
  draw(context, TEXTURE_SIZE, seededRandom(seed))
  return canvas
}

function toTexture(canvas: HTMLCanvasElement, tileMeters: number, isColor: boolean): Texture {
  const texture = new CanvasTexture(canvas)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.repeat.set(1 / tileMeters, 1 / tileMeters)
  texture.anisotropy = ANISOTROPY
  texture.colorSpace = isColor ? SRGBColorSpace : NoColorSpace
  return texture
}

function surface(input: { tileMeters: number; seed: number; color: Draw; bump?: Draw }): SurfaceTextures {
  const map = toTexture(paintCanvas(input.color, input.seed), input.tileMeters, true)
  if (input.bump === undefined) {
    return { map }
  }
  return { map, bumpMap: toTexture(paintCanvas(input.bump, input.seed), input.tileMeters, false) }
}

function speckle(context: CanvasRenderingContext2D, size: number, random: () => number, input: { count: number; dot: number; colors: string[]; alpha: number }): void {
  context.globalAlpha = input.alpha
  for (let index = 0; index < input.count; index += 1) {
    context.fillStyle = input.colors[Math.floor(random() * input.colors.length)]
    const dot = input.dot * (0.5 + random())
    context.fillRect(random() * size, random() * size, dot, dot)
  }
  context.globalAlpha = 1
}

function shade(hex: string, amount: number): string {
  const value = Number.parseInt(hex.slice(1), 16)
  const channel = (shift: number) => Math.round(Math.min(255, Math.max(0, ((value >> shift) & 255) * (1 + amount))))
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`
}

const SIDING_BOARDS_PER_TILE = 12

export function lapSiding(color: string): SurfaceTextures {
  const boardsColor: Draw = (context, size, random) => {
    const board = size / SIDING_BOARDS_PER_TILE
    for (let row = 0; row < SIDING_BOARDS_PER_TILE; row += 1) {
      const top = row * board
      context.fillStyle = shade(color, (random() - 0.5) * 0.04)
      context.fillRect(0, top, size, board)
      for (let streak = 0; streak < 40; streak += 1) {
        context.fillStyle = random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.035)'
        context.fillRect(random() * size, top + random() * board, 20 + random() * 120, 1)
      }
      const shadow = context.createLinearGradient(0, top, 0, top + board * 0.3)
      shadow.addColorStop(0, 'rgba(0,0,0,0.32)')
      shadow.addColorStop(1, 'rgba(0,0,0,0)')
      context.fillStyle = shadow
      context.fillRect(0, top, size, board * 0.3)
      context.fillStyle = 'rgba(255,255,255,0.25)'
      context.fillRect(0, top + board - 1.5, size, 1.5)
    }
  }
  const boardsBump: Draw = (context, size) => {
    const board = size / SIDING_BOARDS_PER_TILE
    for (let row = 0; row < SIDING_BOARDS_PER_TILE; row += 1) {
      const gradient = context.createLinearGradient(0, row * board, 0, (row + 1) * board)
      gradient.addColorStop(0, '#404040')
      gradient.addColorStop(1, '#e0e0e0')
      context.fillStyle = gradient
      context.fillRect(0, row * board, size, board)
    }
  }
  return surface({ tileMeters: 2.4, seed: 11, color: boardsColor, bump: boardsBump })
}

const SHINGLE_ROWS_PER_TILE = 14

export function asphaltShingles(color: string): SurfaceTextures {
  const rowsColor: Draw = (context, size, random) => {
    const row = size / SHINGLE_ROWS_PER_TILE
    context.fillStyle = color
    context.fillRect(0, 0, size, size)
    for (let index = 0; index < SHINGLE_ROWS_PER_TILE; index += 1) {
      const top = index * row
      const tabWidth = size / 6
      const offset = (index % 2) * tabWidth * 0.5 + random() * 8
      for (let tab = -1; tab < 7; tab += 1) {
        context.fillStyle = shade(color, (random() - 0.5) * 0.22)
        context.fillRect(offset + tab * tabWidth, top, tabWidth - 2, row)
        context.fillStyle = 'rgba(0,0,0,0.45)'
        context.fillRect(offset + tab * tabWidth + tabWidth - 2, top + row * 0.15, 2, row * 0.85)
      }
      const shadow = context.createLinearGradient(0, top, 0, top + row * 0.3)
      shadow.addColorStop(0, 'rgba(0,0,0,0.5)')
      shadow.addColorStop(1, 'rgba(0,0,0,0)')
      context.fillStyle = shadow
      context.fillRect(0, top, size, row * 0.3)
    }
    speckle(context, size, random, { count: 26000, dot: 1.6, colors: ['#111111', '#8a857c', '#5a5650', '#2a2a2a'], alpha: 0.45 })
  }
  const rowsBump: Draw = (context, size, random) => {
    const row = size / SHINGLE_ROWS_PER_TILE
    for (let index = 0; index < SHINGLE_ROWS_PER_TILE; index += 1) {
      const gradient = context.createLinearGradient(0, index * row, 0, (index + 1) * row)
      gradient.addColorStop(0, '#404040')
      gradient.addColorStop(1, '#d0d0d0')
      context.fillStyle = gradient
      context.fillRect(0, index * row, size, row)
    }
    speckle(context, size, random, { count: 20000, dot: 1.4, colors: ['#000000', '#ffffff'], alpha: 0.25 })
  }
  return surface({ tileMeters: 2.2, seed: 23, color: rowsColor, bump: rowsBump })
}

export function concrete(color: string, seed = 31): SurfaceTextures {
  const draw: Draw = (context, size, random) => {
    context.fillStyle = color
    context.fillRect(0, 0, size, size)
    speckle(context, size, random, { count: 30000, dot: 1.5, colors: ['#000000', '#ffffff'], alpha: 0.06 })
    for (let blot = 0; blot < 40; blot += 1) {
      const gradient = context.createRadialGradient(random() * size, random() * size, 0, random() * size, random() * size, 40 + random() * 80)
      gradient.addColorStop(0, random() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)')
      gradient.addColorStop(1, 'rgba(0,0,0,0)')
      context.fillStyle = gradient
      context.fillRect(0, 0, size, size)
    }
  }
  return surface({ tileMeters: 3, seed, color: draw })
}

export function lawn(): SurfaceTextures {
  const draw: Draw = (context, size, random) => {
    context.fillStyle = '#6b804f'
    context.fillRect(0, 0, size, size)
    const blades = ['#59703c', '#728b50', '#7f965c', '#4d6334', '#8a9f68', '#647d46']
    context.lineWidth = 1
    context.globalAlpha = 0.5
    for (let blade = 0; blade < 60000; blade += 1) {
      context.strokeStyle = blades[Math.floor(random() * blades.length)]
      const x = random() * size
      const y = random() * size
      const lean = (random() - 0.5) * 3
      const rise = 2 + random() * 4
      for (const [shiftX, shiftY] of wrapShifts({ x, y, size, reach: 8 })) {
        context.beginPath()
        context.moveTo(x + shiftX, y + shiftY)
        context.lineTo(x + shiftX + lean, y + shiftY - rise)
        context.stroke()
      }
    }
    context.globalAlpha = 1
  }
  return surface({ tileMeters: 1.6, seed: 41, color: draw })
}

function wrapShifts(input: { x: number; y: number; size: number; reach: number }): [number, number][] {
  const { x, y, size, reach } = input
  const shiftsX = [0, ...(x < reach ? [size] : []), ...(x > size - reach ? [-size] : [])]
  const shiftsY = [0, ...(y < reach ? [size] : []), ...(y > size - reach ? [-size] : [])]
  return shiftsX.flatMap((shiftX) => shiftsY.map((shiftY): [number, number] => [shiftX, shiftY]))
}

export function asphalt(): SurfaceTextures {
  const draw: Draw = (context, size, random) => {
    context.fillStyle = '#4a4b4d'
    context.fillRect(0, 0, size, size)
    speckle(context, size, random, { count: 50000, dot: 1.4, colors: ['#2c2c2e', '#6b6b6b', '#808080', '#3a3a3a'], alpha: 0.5 })
  }
  return surface({ tileMeters: 4, seed: 53, color: draw })
}

const PLANKS_PER_TILE = 14

export function oakFloor(): SurfaceTextures {
  const draw: Draw = (context, size, random) => {
    const plank = size / PLANKS_PER_TILE
    const tones = ['#b48a5a', '#a87e50', '#bf9666', '#9f7548', '#b88f5f']
    for (let column = 0; column < PLANKS_PER_TILE; column += 1) {
      let y = -random() * size
      while (y < size) {
        const length = size * (0.3 + random() * 0.45)
        context.fillStyle = tones[Math.floor(random() * tones.length)]
        context.fillRect(column * plank, y, plank, length)
        for (let grain = 0; grain < 22; grain += 1) {
          context.fillStyle = random() > 0.5 ? 'rgba(80,50,20,0.12)' : 'rgba(255,230,190,0.08)'
          context.fillRect(column * plank + random() * plank, y, 1 + random(), length)
        }
        context.fillStyle = 'rgba(40,25,10,0.55)'
        context.fillRect(column * plank, y + length - 1.5, plank, 1.5)
        y += length
      }
      context.fillStyle = 'rgba(40,25,10,0.5)'
      context.fillRect(column * plank, 0, 1.5, size)
    }
  }
  return surface({ tileMeters: 2.1, seed: 61, color: draw })
}

const FLOOR_TILES_PER_TILE = 4

export function floorTile(): SurfaceTextures {
  const draw: Draw = (context, size, random) => {
    const tile = size / FLOOR_TILES_PER_TILE
    const grout = 2
    context.fillStyle = '#aeaba3'
    context.fillRect(0, 0, size, size)
    for (let row = 0; row < FLOOR_TILES_PER_TILE; row += 1) {
      for (let column = 0; column < FLOOR_TILES_PER_TILE; column += 1) {
        context.fillStyle = shade('#d6d3cb', (random() - 0.5) * 0.05)
        context.fillRect(column * tile + grout, row * tile + grout, tile - grout * 2, tile - grout * 2)
      }
    }
    speckle(context, size, random, { count: 9000, dot: 2, colors: ['#000000', '#ffffff'], alpha: 0.02 })
  }
  return surface({ tileMeters: 1.22, seed: 113, color: draw })
}

export function paint(color: string): SurfaceTextures {
  const draw: Draw = (context, size, random) => {
    context.fillStyle = color
    context.fillRect(0, 0, size, size)
    speckle(context, size, random, { count: 18000, dot: 2, colors: ['#000000', '#ffffff'], alpha: 0.018 })
  }
  return surface({ tileMeters: 2, seed: 71, color: draw })
}

export function brick(): SurfaceTextures {
  const draw: Draw = (context, size, random) => {
    context.fillStyle = '#c9c1b5'
    context.fillRect(0, 0, size, size)
    const course = size / 12
    const length = size / 4
    for (let row = 0; row < 12; row += 1) {
      const offset = (row % 2) * length * 0.5
      for (let index = -1; index < 5; index += 1) {
        context.fillStyle = shade('#8d4a35', (random() - 0.5) * 0.3)
        context.fillRect(offset + index * length + 3, row * course + 3, length - 6, course - 6)
      }
    }
    speckle(context, size, random, { count: 12000, dot: 1.4, colors: ['#000000', '#ffffff'], alpha: 0.1 })
  }
  return surface({ tileMeters: 0.8, seed: 83, color: draw })
}

export function panelDoor(color: string, panels: { columns: number; rows: number }): Texture {
  const draw: Draw = (context, size) => {
    context.fillStyle = color
    context.fillRect(0, 0, size, size)
    const margin = size * 0.12
    const gap = size * 0.06
    const width = (size - margin * 2 - gap * (panels.columns - 1)) / panels.columns
    const height = (size - margin * 2 - gap * (panels.rows - 1)) / panels.rows
    for (let column = 0; column < panels.columns; column += 1) {
      for (let row = 0; row < panels.rows; row += 1) {
        const x = margin + column * (width + gap)
        const y = margin + row * (height + gap)
        context.fillStyle = 'rgba(0,0,0,0.22)'
        context.fillRect(x, y, width, 4)
        context.fillRect(x, y, 4, height)
        context.fillStyle = 'rgba(255,255,255,0.2)'
        context.fillRect(x, y + height - 4, width, 4)
        context.fillRect(x + width - 4, y, 4, height)
      }
    }
  }
  const texture = new CanvasTexture(paintCanvas(draw, 97))
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = ANISOTROPY
  return texture
}

export function windowSky(): Texture {
  const draw: Draw = (context, size) => {
    const gradient = context.createLinearGradient(0, 0, 0, size)
    gradient.addColorStop(0, '#a9c8e6')
    gradient.addColorStop(0.7, '#dbe8f2')
    gradient.addColorStop(0.72, '#9db07f')
    gradient.addColorStop(1, '#7d935f')
    context.fillStyle = gradient
    context.fillRect(0, 0, size, size)
  }
  const texture = new CanvasTexture(paintCanvas(draw, 101))
  texture.colorSpace = SRGBColorSpace
  return texture
}
