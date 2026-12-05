const METERS_PER_FOOT = 0.3048

export function feetToMeters(feet: number): number {
  return feet * METERS_PER_FOOT
}

export function metersToFeet(meters: number): number {
  return meters / METERS_PER_FOOT
}

export function formatFeet(meters: number): string {
  return `${Math.round(metersToFeet(meters))} ft`
}
