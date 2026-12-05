import { requestJson } from '../shared/http.ts'
import { projectSchema, type Anchor, type LineStatus, type Project, type Role } from './schemas.ts'

export type NewProject = {
  address: string
  title: string
  contractor_name: string
  customer_name: string
}

export type LineFields = {
  title: string
  reason: string
  status: LineStatus
  price_cents: number | null
  space: string
  anchor: Anchor | null
}

export type NewRoom = { name: string; width_m: number; depth_m: number; height_m: number }

async function sendForProject(path: string, method: string, body?: unknown): Promise<Project> {
  const init = body === undefined ? { method } : { method, body: JSON.stringify(body) }
  return projectSchema.parse(await requestJson(path, init))
}

export function createProject(project: NewProject): Promise<Project> {
  return sendForProject('/api/projects', 'POST', project)
}

export function getProject(projectId: string): Promise<Project> {
  return sendForProject(`/api/projects/${projectId}`, 'GET')
}

export function addLine(projectId: string, line: LineFields): Promise<Project> {
  return sendForProject(`/api/projects/${projectId}/lines`, 'POST', line)
}

export function updateLine(
  projectId: string,
  lineId: string,
  changes: Partial<LineFields>,
): Promise<Project> {
  return sendForProject(`/api/projects/${projectId}/lines/${lineId}`, 'PATCH', changes)
}

export function deleteLine(projectId: string, lineId: string): Promise<Project> {
  return sendForProject(`/api/projects/${projectId}/lines/${lineId}`, 'DELETE')
}

export function addRoom(projectId: string, room: NewRoom): Promise<Project> {
  return sendForProject(`/api/projects/${projectId}/rooms`, 'POST', room)
}

export function deleteRoom(projectId: string, roomId: string): Promise<Project> {
  return sendForProject(`/api/projects/${projectId}/rooms/${roomId}`, 'DELETE')
}

export function askQuestion(
  projectId: string,
  lineId: string,
  question: { author: Role; text: string },
): Promise<Project> {
  return sendForProject(`/api/projects/${projectId}/lines/${lineId}/questions`, 'POST', question)
}

export function agreeToScope(projectId: string): Promise<Project> {
  return sendForProject(`/api/projects/${projectId}/agreement`, 'POST')
}
