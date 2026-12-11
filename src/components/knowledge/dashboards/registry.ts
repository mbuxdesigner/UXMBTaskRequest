import type React from "react"
import type { KnowledgeVisibility } from "@/types/knowledge"
import UxPerformanceDashboard from "./UxPerformanceDashboard"

export interface KnowledgeDashboardEntry {
  id: string
  dashboardKey: string
  title: string
  summary: string
  category: string
  tags: string[]
  defaultVisibility: KnowledgeVisibility
  component: React.ComponentType
  previewMetrics: Array<{ label: string; value: string; tone?: "blue" | "emerald" | "violet" }>
}

export const KNOWLEDGE_DASHBOARDS: KnowledgeDashboardEntry[] = [
  {
    id: "kb-dash-ux-performance",
    dashboardKey: "ux-performance",
    title: "Design Intelligence — Quản trị Vận hành Thiết kế",
    summary:
      "Hệ thống Design Operations Intelligence gồm 6 phân hệ: Overview, Demand, Delivery, Workflow & Bottlenecks, Risk Center và Resources từ dữ liệu Workspace & task_updates[].",
    category: "Báo cáo",
    tags: ["Design Intelligence", "DesignOps", "KPI", "Bottleneck", "Risk Center"],
    defaultVisibility: "all",
    component: UxPerformanceDashboard,
    previewMetrics: [
      { label: "Mô-đun", value: "6 phân hệ", tone: "blue" },
      { label: "Dữ liệu", value: "Live + task_updates[]", tone: "emerald" },
    ],
  },
]

export function getKnowledgeDashboardByKey(key?: string): KnowledgeDashboardEntry | undefined {
  if (!key) return undefined
  return KNOWLEDGE_DASHBOARDS.find((d) => d.dashboardKey === key)
}
