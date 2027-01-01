import { getAccount } from '@/features/account/account'
import { backendFor, supabase } from '@/lib/backend'

/**
 * Pictures. They are cut and made small on the phone, before they go anywhere:
 * that is quicker on a bad connection, and drawing one again leaves behind what
 * a camera writes into it, such as where it was taken.
 */

export interface Shape {
  width: number
  height: number
}
/** People and bands. */
export const SQUARE: Shape = { width: 720, height: 720 }
/** Events, like the posters that they get. */
export const POSTER: Shape = { width: 960, height: 1200 }

const SMALL = 0.25

/** What part of a picture is wanted: the middle, from 0 to 1, and how much closer than "all of it". */
export interface Cut {
  x: number
  y: number
  zoom: number
}
export const WHOLE: Cut = { x: 0.5, y: 0.5, zoom: 1 }

/** The biggest piece of this shape that fits, closer by `zoom`, never beyond the edge. */
export function pieceOf(picture: Shape, shape: Shape, { x, y, zoom }: Cut): { left: number; top: number; width: number; height: number } {
  const scale = Math.max(shape.width / picture.width, shape.height / picture.height) * Math.max(1, zoom)
  const width = shape.width / scale
  const height = shape.height / scale
  const within = (middle: number, size: number, all: number) => Math.min(all - size, Math.max(0, middle * all - size / 2))
  return { left: within(x, width, picture.width), top: within(y, height, picture.height), width, height }
}

/** Where the picture really ends up, for somebody who drags it further than it goes. */
export function kept(picture: Shape, shape: Shape, cut: Cut): Cut {
  const piece = pieceOf(picture, shape, cut)
  return { x: (piece.left + piece.width / 2) / picture.width, y: (piece.top + piece.height / 2) / picture.height, zoom: Math.max(1, cut.zoom) }
}

/**
 * Fills a canvas with that piece. The whole picture is drawn, with the rest of
 * it beside the canvas: a piece can come out a trillionth of a pixel larger than
 * the picture, and Safari draws nothing at all when it is asked for more than
 * there is.
 */
export function paint(context: CanvasRenderingContext2D, picture: ImageBitmap, shape: Shape, cut: Cut): void {
  const { left, top, width, height } = pieceOf(picture, shape, cut)
  const across = context.canvas.width / width
  const down = context.canvas.height / height
  context.imageSmoothingQuality = 'high'
  context.drawImage(picture, -left * across, -top * down, picture.width * across, picture.height * down)
}

export class NoPicture extends Error {}

export async function openPicture(file: Blob): Promise<ImageBitmap> {
  try {
    // The way up that the camera says.
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new NoPicture('This file does not open as a picture. A JPEG or PNG does.')
  }
}

async function draw(picture: ImageBitmap, shape: Shape, cut: Cut, size: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(shape.width * size)
  canvas.height = Math.round(shape.height * size)
  paint(canvas.getContext('2d')!, picture, shape, cut)
  const as = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.84))
  // Safari writes a PNG when it is asked for WebP.
  const webp = await as('image/webp')
  return webp?.type === 'image/webp' ? webp : (await as('image/jpeg'))!
}

/** To show before it is anywhere else. */
export function previewOf(picture: ImageBitmap, shape: Shape, cut: Cut): string {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(shape.width / 2)
  canvas.height = Math.round(shape.height / 2)
  paint(canvas.getContext('2d')!, picture, shape, cut)
  return canvas.toDataURL('image/jpeg', 0.85)
}

/** Stores it and gives the name that goes into the database. */
export async function uploadPhoto(picture: ImageBitmap, shape: Shape, cut: Cut): Promise<string> {
  const { userId } = getAccount()
  if (!userId) throw { code: '42501' }
  const [large, small] = await Promise.all([draw(picture, shape, cut, 1), draw(picture, shape, cut, SMALL)])
  const path = `${userId}/${crypto.randomUUID()}.${large.type === 'image/webp' ? 'webp' : 'jpg'}`
  const bucket = (await supabase()).storage.from('photos')
  // The name is never used again, so it can be kept for good.
  const options = { contentType: large.type, cacheControl: '31536000' }
  const stored = await Promise.all([bucket.upload(path, large, options), bucket.upload(smallOf(path), small, options)])
  const error = stored.find((s) => s.error)?.error
  if (error) throw error
  return path
}

const smallOf = (path: string) => path.replace(/\.(\w+)$/, '.small.$1')

/** One's own old picture. It does not matter much if that fails. */
export async function removePhoto(path: string | null | undefined): Promise<void> {
  if (!path?.startsWith(`${getAccount().userId}/`)) return
  await (await supabase()).storage.from('photos').remove([path, smallOf(path)]).catch(() => {})
}

export function photoUrl(path: string, size: 'small' | 'large' = 'large'): string {
  // One that was only just taken, or that comes with the app. Any other path is one that
  // somebody saved, and it may not lead to another site.
  if (path.startsWith('data:') || /^\/(assets|src)\//.test(path)) return path
  const { url } = backendFor(window.location.hostname)
  return `${url}/storage/v1/object/public/photos/${size === 'small' ? smallOf(path) : path}`
}
