export const LONG_SIDE_PX = 1600

const JPEG = 'image/jpeg'
const JPEG_QUALITY = 0.82
const BEHIND_CLEAR_PIXELS = '#ffffff'
const NOT_A_PHOTO = 'Chalkline could not read that file as a photo. Choose a JPEG or PNG photo.'
const NOT_SHRUNK =
  'This browser could not make the photo smaller. Try another photo, or another browser.'

export type PixelSize = { width: number; height: number }

export class UnreadablePhoto extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'UnreadablePhoto'
  }
}

export function fitWithin(size: PixelSize, longSide: number): PixelSize {
  const scale = Math.min(1, longSide / Math.max(size.width, size.height))
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  }
}

async function decoded(url: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.src = url
  try {
    await image.decode()
  } catch (cause) {
    throw new UnreadablePhoto(NOT_A_PHOTO, { cause })
  }
  return image
}

function encodedAsJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (jpeg) => (jpeg === null ? reject(new UnreadablePhoto(NOT_SHRUNK)) : resolve(jpeg)),
      JPEG,
      JPEG_QUALITY,
    )
  })
}

export async function shrinkToJpeg(photo: Blob): Promise<Blob> {
  const url = URL.createObjectURL(photo)
  try {
    const image = await decoded(url)
    const size = fitWithin({ width: image.naturalWidth, height: image.naturalHeight }, LONG_SIDE_PX)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const context = canvas.getContext('2d')
    if (context === null) throw new UnreadablePhoto(NOT_SHRUNK)
    context.fillStyle = BEHIND_CLEAR_PIXELS
    context.fillRect(0, 0, size.width, size.height)
    context.drawImage(image, 0, 0, size.width, size.height)
    return await encodedAsJpeg(canvas)
  } finally {
    URL.revokeObjectURL(url)
  }
}
