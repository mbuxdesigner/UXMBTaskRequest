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
    title: "Báo cáo Hiệu suất & Tải trọng UX Team",
    summary:
      "Dashboard tổng hợp số lượng bài toán, tỷ lệ hoàn thành, phân bổ theo Squad và tải trọng từng Designer trực tiếp từ dữ liệu Workspace.",
    category: "Báo cáo",
    tags: ["Dashboard", "KPI", "Hiệu suất", "Workload"],
    defaultVisibility: "all",
    component: UxPerformanceDashboard,
    previewMetrics: [
      { label: "Nguồn dữ liệu", value: "Live Tasks", tone: "blue" },
      { label: "Phạm vi", value: "Squad & UX", tone: "emerald" },
    ],
  },
]

export function getKnowledgeDashboardByKey(key?: string): KnowledgeDashboardEntry | undefined {
  if (!key) return undefined
  return KNOWLEDGE_DASHBOARDS.find((d) => d.dashboardKey === key)
}
