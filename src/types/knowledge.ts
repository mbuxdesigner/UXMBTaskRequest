import type { UserRole } from "../data/mockData.ts"

export type KnowledgeType = "doc" | "canvas" | "dashboard"
export type KnowledgeStatus = "draft" | "published"
export type KnowledgeVisibility = "internal" | "all" | "custom"

export const KNOWLEDGE_CATEGORIES = [
  "Quy trình & Chuẩn",
  "Design System",
  "Báo cáo",
  "Onboarding",
  "Khác",
] as const

export type KnowledgeCategory = (typeof KNOWLEDGE_CATEGORIES)[number] | string

export interface KnowledgeComment {
  id: string
  authorName: string
  authorEmail: string
  authorRole: UserRole
  authorAvatar?: string
  content: string
  createdAt: string
  updatedAt?: string
}

export type CanvasNodeType =
  | "start"
  | "step"
  | "decision"
  | "system"
  | "note"
  | "rect"
  | "diamond"
  | "ellipse"
  | "sticky"
  | "text"
  | "frame"

export type CanvasFillPreset =
  | "transparent"
  | "amber"
  | "blue"
  | "coral"
  | "green"
  | "violet"
  | "slate"

export interface CanvasNode {
  id: string
  type: CanvasNodeType
  label: string
  description?: string
  x: number
  y: number
  width?: number
  height?: number
  fill?: CanvasFillPreset
  stroke?: string
  strokeStyle?: "solid" | "dashed" | "dotted"
  fontSize?: "sm" | "md" | "lg"
  opacity?: number
  color?: string
}

export interface CanvasEdge {
  id: string
  source: string
  target: string
  label?: string
  style?: "elbow" | "curved" | "straight"
  stroke?: string
  strokeStyle?: "solid" | "dashed" | "dotted"
}

export interface CanvasFreehandStroke {
  id: string
  points: Array<{ x: number; y: number }>
  stroke: string
  strokeWidth: number
  opacity?: number
}

export interface KnowledgeCanvasData {
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  strokes?: CanvasFreehandStroke[]
  notes?: string
}

export interface KnowledgeItemMeta {
  id: string
  type: KnowledgeType
  title: string
  summary: string
  category: string
  tags: string[]
  coverUrl?: string
  coverTintRgb?: [number, number, number]
  status: KnowledgeStatus
  visibility: KnowledgeVisibility
  allowedRoles?: UserRole[]
  commentsLocked: boolean
  aiEnabled: boolean
  pinned?: boolean
  pinnedAt?: string
  pinnedOrder?: number
  authorName: string
  authorEmail: string
  authorRole: UserRole
  authorAvatar?: string
  createdAt: string
  updatedAt: string
  commentCount: number
  driveFileId?: string
  dashboardKey?: string
  isSeed?: boolean
  previewNodes?: number
  previewEdges?: number
}

export interface KnowledgeItem extends KnowledgeItemMeta {
  content?: string
  canvasData?: KnowledgeCanvasData
  comments: KnowledgeComment[]
}
