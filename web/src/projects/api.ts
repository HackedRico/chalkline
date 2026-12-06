import type { LonLat, Place, Point2, RoomKind, RoomLayout } from '../buildings/index.ts'
import { requestJson } from '../shared/http.ts'
import type { ProjectAccess } from './links.ts'
import {
  createdProjectSchema,
  projectSchema,
  type Anchor,
  type CreatedProject,
  type LineStatus,
  type Project,
} from './schemas.ts'

export type NewProject = {
  address: string
  title: string
  contractor_name: string
  customer_name: string
  picked?: LonLat
}

export type LineFields = {
  title: string
  reason: string
  status: LineStatus
  price_cents: number | null
  space: string
  anchor: Anchor | null
  place: Place | null
}

export type NewRoom = { name: string; kind: RoomKind; width_m: number; depth_m: number; height_m: number; level: number; center: Point2 }

type Send = { method: string; path?: string; body?: unknown }

async function sendForProject(access: ProjectAccess, send: Send): Promise<Project> {
  const init: RequestInit = { method: send.method }
  if (send.body !== undefined) init.body = JSON.stringify(send.body)
  if (access.editKey !== null) init.headers = { 'X-Edit-Key': access.editKey }
  const path = `/api/projects/${access.projectId}${send.path ?? ''}`
  return projectSchema.parse(await requestJson(path, init))
}

export async function createProject(project: NewProject): Promise<CreatedProject> {
  const init = { method: 'POST', body: JSON.stringify(project) }
  return createdProjectSchema.parse(await requestJson('/api/projects', init))
}

export function getProject(access: ProjectAccess): Promise<Project> {
  return sendForProject(access, { method: 'GET' })
}

export function addLine(access: ProjectAccess, line: LineFields): Promise<Project> {
  return sendForProject(access, { method: 'POST', path: '/lines', body: line })
}

export function updateLine(
  access: ProjectAccess,
  lineId: string,
  changes: Partial<LineFields>,
): Promise<Project> {
  return sendForProject(access, { method: 'PATCH', path: `/lines/${lineId}`, body: changes })
}

export function deleteLine(access: ProjectAccess, lineId: string): Promise<Project> {
  return sendForProject(access, { method: 'DELETE', path: `/lines/${lineId}` })
}

export function addRoom(access: ProjectAccess, room: NewRoom): Promise<Project> {
  return sendForProject(access, { method: 'POST', path: '/rooms', body: room })
}

export function deleteRoom(access: ProjectAccess, roomId: string): Promise<Project> {
  return sendForProject(access, { method: 'DELETE', path: `/rooms/${roomId}` })
}

export function setRoomLayout(access: ProjectAccess, roomId: string, layout: RoomLayout): Promise<Project> {
  return sendForProject(access, { method: 'PUT', path: `/rooms/${roomId}/layout`, body: layout })
}

export function clearRoomLayout(access: ProjectAccess, roomId: string): Promise<Project> {
  return sendForProject(access, { method: 'DELETE', path: `/rooms/${roomId}/layout` })
}

export async function addPhoto(
  access: ProjectAccess,
  lineId: string,
  jpeg: Blob,
): Promise<Project> {
  const headers: Record<string, string> = { 'Content-Type': 'image/jpeg' }
  if (access.editKey !== null) headers['X-Edit-Key'] = access.editKey
  const path = `/api/projects/${access.projectId}/lines/${lineId}/photos`
  return projectSchema.parse(await requestJson(path, { method: 'POST', body: jpeg, headers }))
}

export function deletePhoto(
  access: ProjectAccess,
  lineId: string,
  photoId: string,
): Promise<Project> {
  return sendForProject(access, { method: 'DELETE', path: `/lines/${lineId}/photos/${photoId}` })
}

export function askQuestion(access: ProjectAccess, lineId: string, text: string): Promise<Project> {
  const path = `/lines/${lineId}/questions`
  return sendForProject(access, { method: 'POST', path, body: { text } })
}

export function agreeToScope(access: ProjectAccess, revision: number): Promise<Project> {
  return sendForProject(access, { method: 'POST', path: '/agreement', body: { revision } })
}
