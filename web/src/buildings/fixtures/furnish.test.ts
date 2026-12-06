import { describe, expect, test } from 'vitest'
import type { Room, RoomKind, RoomSetting } from '../schemas.ts'
import { COUNTER_TOP_M } from './cabinets.ts'
import { inStandardPosition } from '../room.ts'
import { fixturesInView, furnish, typicalLayout } from './furnish.ts'
import { overlaps, partBox, type Fixture, type RoomBox } from './parts.ts'
import { keepClear } from './placement.ts'

const FOOT_M = 0.3048
const FURNISHED_KINDS: RoomKind[] = ['kitchen', 'bathroom', 'bedroom', 'living_room']
const SIDES_FT = [3, 5, 6, 8, 10, 12, 16, 24]
const CEILINGS_FT = [7, 8, 10]
const TALL_ENOUGH_TO_BLOCK_THE_VIEW_M = 1.25
const LIES_FLAT_ON_THE_FLOOR = new Set(['rug'])

function roomInFeet(kind: RoomKind, width: number, depth: number, height = 8, setting: RoomSetting | null = null): Room {
  return { id: 'r_1', name: kind, kind, width_m: width * FOOT_M, depth_m: depth * FOOT_M, height_m: height * FOOT_M, setting, layout: null }
}

const PLACES_IN_A_HOUSE: RoomSetting[] = [
  { outsideWalls: ['north', 'west'], doorWall: 'east', belowGround: false },
  { outsideWalls: ['south', 'east'], doorWall: 'north', belowGround: false },
  { outsideWalls: ['south'], doorWall: 'west', belowGround: false },
  { outsideWalls: ['west'], doorWall: 'east', belowGround: false },
  { outsideWalls: [], doorWall: 'south', belowGround: false },
  { outsideWalls: ['north', 'east', 'south'], doorWall: 'west', belowGround: false },
  { outsideWalls: ['north', 'east'], doorWall: 'south', belowGround: true },
]
const SIDES_IN_A_HOUSE_FT = [5, 8, 12, 16]

const EVERY_ROOM: Room[] = FURNISHED_KINDS.flatMap((kind) => [
  ...SIDES_FT.flatMap((width) => SIDES_FT.flatMap((depth) => CEILINGS_FT.map((height) => roomInFeet(kind, width, depth, height)))),
  ...PLACES_IN_A_HOUSE.flatMap((setting) =>
    SIDES_IN_A_HOUSE_FT.flatMap((width) => SIDES_IN_A_HOUSE_FT.map((depth) => roomInFeet(kind, width, depth, 8, setting))),
  ),
])

function label(room: Room): string {
  const feet = (meters: number) => Math.round(meters / FOOT_M)
  const place = room.setting === null ? 'with no place in the house' : `with outside walls ${room.setting.outsideWalls.join(' and ') || 'nowhere'} and its door ${room.setting.doorWall}`
  return `${room.kind} ${feet(room.width_m)} by ${feet(room.depth_m)} by ${feet(room.height_m)} ft ${place}`
}

function boxesOf(fixture: Fixture): RoomBox[] {
  return fixture.parts.map(partBox)
}

function names(room: Room): string[] {
  return furnish(room).map((fixture) => fixture.name)
}

function toTheMillimeter(fixtures: Fixture[]): Fixture[] {
  const mm = (meters: number) => Math.round(meters * 1000) + 0
  return fixtures.map((fixture) => ({
    ...fixture,
    parts: fixture.parts.map((part) => ({
      ...part,
      center: [mm(part.center[0]), mm(part.center[1]), mm(part.center[2])],
      size: [mm(part.size[0]), mm(part.size[1]), mm(part.size[2])],
    })),
  }))
}

function topOf(fixture: Fixture): number {
  return Math.max(...boxesOf(fixture).map((box) => box.max[1]))
}

test('a room of no special kind stays empty', () => {
  expect(furnish(roomInFeet('other', 14, 12))).toEqual([])
})

describe.each(FURNISHED_KINDS)('a %s of any size', (kind) => {
  const rooms = EVERY_ROOM.filter((room) => room.kind === kind)

  test('keeps every fixture inside the room', () => {
    for (const room of rooms) {
      const outside = furnish(room)
        .flatMap(boxesOf)
        .filter(
          (box) =>
            box.min[0] < -room.width_m / 2 - 1e-6 ||
            box.max[0] > room.width_m / 2 + 1e-6 ||
            box.min[2] < -room.depth_m / 2 - 1e-6 ||
            box.max[2] > room.depth_m / 2 + 1e-6 ||
            box.min[1] < -1e-6 ||
            box.max[1] > room.height_m + 1e-6,
        )
      expect(outside, label(room)).toEqual([])
    }
  })

  test('keeps the door swing and the window clear', () => {
    for (const room of rooms) {
      const zones = keepClear(room)
      const blocking = furnish(room).filter((fixture) => boxesOf(fixture).some((box) => zones.some((zone) => overlaps(box, zone))))
      expect(blocking.map((fixture) => fixture.name), label(room)).toEqual([])
    }
  })

  test('never puts one fixture inside another', () => {
    for (const room of rooms) {
      const standing = furnish(room).filter((fixture) => !LIES_FLAT_ON_THE_FLOOR.has(fixture.name))
      const clashes = standing.flatMap((first, index) =>
        standing
          .slice(index + 1)
          .filter((second) => boxesOf(first).some((box) => boxesOf(second).some((other) => overlaps(box, other))))
          .map((second) => `${first.name} and ${second.name}`),
      )
      expect(clashes, label(room)).toEqual([])
    }
  })

  test('looks the same when its typical layout is saved as its own, unless the typical plan was mirrored to fit', () => {
    for (const room of rooms.filter((room) => !inStandardPosition(room).turn.mirrored)) {
      expect(toTheMillimeter(furnish({ ...room, layout: typicalLayout(room) })), label(room)).toEqual(toTheMillimeter(furnish(room)))
    }
  })

  test('hides anything tall with the wall it stands against', () => {
    for (const room of rooms) {
      const blockingTheView = furnish(room).filter((fixture) => topOf(fixture) > TALL_ENOUGH_TO_BLOCK_THE_VIEW_M && fixture.hidesWith === null)
      expect(blockingTheView.map((fixture) => fixture.name), label(room)).toEqual([])
    }
  })
})

const MAINS_TYPICAL_ROOMS: [Room, [string, number[], number[], number[]][]][] = [
  [
    roomInFeet('bathroom', 5, 5),
    [
      ['toilet', [-69, 0, -75], [-27, 83, -5], [-48, 50, -49]],
      ['vanity', [-76, 0, -4], [-29, 98, 76], [-52, 71, 36]],
    ],
  ],
  [
    roomInFeet('bathroom', 8, 12, 8, {
      outsideWalls: ['south', 'east'],
      doorWall: 'north',
      belowGround: false,
    }),
    [
      ['tub', [44, 0, 13], [122, 65, 183], [82, 39, 130]],
      ['toilet', [-6, 0, -182], [36, 83, -112], [15, 50, -156]],
      ['vanity', [52, 0, -183], [122, 98, -127], [87, 71, -154]],
      ['mirror', [57, 108, -183], [117, 185, -181], [87, 147, -182]],
    ],
  ],
  [
    roomInFeet('kitchen', 12, 10),
    [
      ['fridge', [-180, 0, 74], [-109, 176, 150], [-123, 81, 112]],
      ['base cabinets', [-183, 0, -152], [-120, 87, 72], [-134, 51, -10]],
      ['base cabinets', [-120, 0, -152], [70, 87, -90], [-29, 52, -102]],
      ['counter', [-183, 87, -152], [-120, 101, 72], [-158, 90, -16]],
      ['counter', [-120, 87, -152], [70, 101, -90], [-25, 91, -131]],
      ['sink', [-183, 0, -40], [-120, 108, 40], [-143, 69, 0]],
      ['range', [-63, 0, -152], [12, 92, -86], [-25, 72, -104]],
      ['upper cabinets', [-183, 137, -152], [70, 213, -117], [-69, 166, -123]],
      ['backsplash', [-183, 101, -152], [70, 137, -151], [-56, 119, -152]],
      ['range hood', [-63, 162, -152], [12, 213, -102], [-25, 178, -132]],
    ],
  ],
  [
    roomInFeet('kitchen', 12, 12, 8, {
      outsideWalls: ['north', 'west'],
      doorWall: 'east',
      belowGround: false,
    }),
    [
      ['fridge', [-181, 0, -180], [-105, 176, -109], [-143, 81, -123]],
      ['base cabinets', [-103, 0, -183], [183, 87, -120], [26, 51, -134]],
      ['base cabinets', [120, 0, -120], [183, 87, 70], [132, 52, -29]],
      ['counter', [-103, 87, -183], [183, 101, -120], [16, 90, -158]],
      ['counter', [120, 87, -120], [183, 101, 70], [162, 91, -25]],
      ['sink', [-40, 0, -183], [40, 108, -120], [0, 69, -143]],
      ['range', [117, 0, -63], [183, 92, 12], [134, 72, -25]],
      ['dishwasher', [40, 0, -183], [100, 87, -119], [70, 51, -134]],
      ['upper cabinets', [147, 137, -183], [183, 213, 70], [153, 166, -69]],
      ['backsplash', [182, 101, -183], [183, 137, 70], [182, 119, -56]],
      ['range hood', [133, 162, -63], [183, 213, 12], [163, 178, -25]],
    ],
  ],
  [
    roomInFeet('bedroom', 12, 5, 8, {
      outsideWalls: ['south', 'east'],
      doorWall: 'north',
      belowGround: false,
    }),
    [['closet door', [-171, 0, 71], [-70, 211, 76], [-114, 120, 74]]],
  ],
  [
    roomInFeet('living_room', 8, 8, 8, {
      outsideWalls: ['south', 'east'],
      doorWall: 'north',
      belowGround: false,
    }),
    [
      ['sofa', [27, 0, -115], [118, 78, 115], [77, 36, 0]],
      ['media console', [-122, 0, -27], [-74, 54, 122], [-87, 27, 49]],
      ['television', [-110, 54, -17], [-92, 132, 112], [-101, 70, 47]],
    ],
  ],
]

test.each(MAINS_TYPICAL_ROOMS.map(([room, expected]) => [label(room), room, expected] as const))(
  'a %s with no saved layout is drawn as it was before layouts could be saved',
  (_label, room, expected) => {
    const centimeters = (meters: number) => Math.round(meters * 100)
    const extents = furnish(room).map((fixture) => {
      const boxes = boxesOf(fixture)
      const axes = [0, 1, 2] as const
      return [
        fixture.name,
        axes.map((axis) => centimeters(Math.min(...boxes.map((box) => box.min[axis])))),
        axes.map((axis) => centimeters(Math.max(...boxes.map((box) => box.max[axis])))),
        axes.map((axis) => centimeters(fixture.parts.reduce((sum, part) => sum + part.center[axis], 0) / fixture.parts.length)),
      ]
    })

    const inAnyOrder = (fixtures: unknown[]) => fixtures.map((fixture) => JSON.stringify(fixture)).sort()
    expect(inAnyOrder(extents)).toEqual(inAnyOrder(expected))
  },
)

test('a typical kitchen has an L of cabinets with a sink, a range and a fridge', () => {
  const found = names(roomInFeet('kitchen', 12, 12))

  expect(found.filter((name) => name === 'base cabinets')).toHaveLength(2)
  expect(found).toEqual(expect.arrayContaining(['counter', 'upper cabinets', 'sink', 'range', 'fridge', 'range hood']))
})

test('a kitchen counter is a flat surface at counter height', () => {
  const counters = furnish(roomInFeet('kitchen', 12, 12)).filter((fixture) => fixture.name === 'counter')
  const slabs = counters.flatMap((fixture) => fixture.parts).filter((part) => part.material === 'counter')

  expect(slabs.length).toBeGreaterThan(0)
  for (const slab of slabs) {
    expect(slab.center[1] + slab.size[1] / 2).toBeCloseTo(COUNTER_TOP_M)
  }
})

test('a small kitchen keeps the sink and the range', () => {
  expect(names(roomInFeet('kitchen', 6, 8))).toEqual(expect.arrayContaining(['base cabinets', 'counter', 'sink', 'range']))
})

test('a typical bathroom has a tub, a toilet and a vanity under a mirror', () => {
  expect(names(roomInFeet('bathroom', 5, 8))).toEqual(['tub', 'toilet', 'vanity', 'mirror'])
})

test('a tiny bathroom keeps the tub and the toilet and leaves out the vanity', () => {
  expect(names(roomInFeet('bathroom', 5, 6))).toEqual(['tub', 'toilet'])
})

test('a bathroom too small for a tub gets fewer fixtures', () => {
  const found = names(roomInFeet('bathroom', 3, 5))

  expect(found).not.toContain('tub')
  expect(found).toContain('toilet')
})

test('a typical bedroom has a bed with a headboard, two nightstands and a closet door', () => {
  const found = names(roomInFeet('bedroom', 12, 12))

  expect(found).toEqual(expect.arrayContaining(['bed', 'headboard', 'closet door']))
  expect(found.filter((name) => name === 'nightstand')).toHaveLength(2)
})

test('a small bedroom drops a nightstand before it drops the bed', () => {
  const found = names(roomInFeet('bedroom', 8, 10))

  expect(found).toContain('bed')
  expect(found.filter((name) => name === 'nightstand').length).toBeLessThan(2)
})

test('a typical living room has a sofa on a rug facing a media console', () => {
  const fixtures = furnish(roomInFeet('living_room', 16, 14))
  const sofa = fixtures.find((fixture) => fixture.name === 'sofa')
  const media = fixtures.find((fixture) => fixture.name === 'media console')

  expect(fixtures.map((fixture) => fixture.name)).toEqual(expect.arrayContaining(['sofa', 'rug', 'coffee table', 'media console']))
  expect(sofa?.parts[0].center[2]).toBeLessThan(0)
  expect(media?.parts[0].center[2]).toBeGreaterThan(0)
})

test('fixtures against a cut away wall leave the view with it', () => {
  const fixtures = furnish(roomInFeet('kitchen', 12, 12))

  const fromTheBack = fixturesInView(fixtures, new Set(['north', 'west'])).map((fixture) => fixture.name)

  expect(fromTheBack).not.toContain('upper cabinets')
  expect(fromTheBack).not.toContain('fridge')
  expect(fromTheBack).toContain('counter')
  expect(fixturesInView(fixtures, new Set(['south', 'east']))).toEqual(fixtures)
})

test('a kitchen in the back left corner keeps its sink under a window and its tall fridge against a wall that hides with it', () => {
  const corner = roomInFeet('kitchen', 12, 12, 8, { outsideWalls: ['north', 'west'], doorWall: 'east', belowGround: false })
  const fixtures = furnish(corner)
  const fridge = fixtures.find((fixture) => fixture.name === 'fridge')

  expect(fixtures.map((fixture) => fixture.name)).toEqual(expect.arrayContaining(['counter', 'sink', 'range', 'fridge']))
  expect(fridge?.hidesWith).not.toBeNull()
  expect(fixturesInView(fixtures, new Set(fridge?.hidesWith === null || fridge === undefined ? [] : [fridge.hidesWith]))).not.toContain(fridge)
})

test('turning a room with its house turns its fixtures with it', () => {
  const doorAtTheBack = roomInFeet('bedroom', 12, 10, 8, { outsideWalls: ['west'], doorWall: 'north', belowGround: false })
  const doorOnTheRight = roomInFeet('bedroom', 10, 12, 8, { outsideWalls: ['north'], doorWall: 'east', belowGround: false })
  const bedOf = (room: Room) => furnish(room).find((fixture) => fixture.name === 'bed')?.parts[0]

  const bed = bedOf(doorAtTheBack)
  const turnedBed = bedOf(doorOnTheRight)

  expect(turnedBed?.center[0]).toBeCloseTo(-(bed?.center[2] ?? 0))
  expect(turnedBed?.center[2]).toBeCloseTo(bed?.center[0] ?? 0)
  expect(turnedBed?.size).toEqual([bed?.size[2], bed?.size[1], bed?.size[0]])
})
