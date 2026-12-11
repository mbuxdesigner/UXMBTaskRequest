import React, { useCallback, useEffect, useMemo, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  GitBranch,
  Layers,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  TrendingUp,
  Users,
} from "lucide-react"
import { fetchRequests } from "@/api/api"
import { getLocalUXRequests } from "@/services/calendarService"
import type { UXRequest } from "@/data/mockData"
import { Badge } from "@/components/ui/badge"
import { easings, springs, staggerContainerVariants, staggerItemVariants } from "@/lib/motion"
import { cn } from "@/lib/utils"
import {
  computeDesignIntelligence,
  formatDaysVi,
  formatPctVi,
  type DesignIntelligenceModule,
  type GlobalFilters,
  type RiskCode,
  type TaskLifecycleMetrics,
  type TimeRangeKey,
} from "./designIntelligenceEngine"
import {
  DeliveryPerformanceTab,
  DemandIntelligenceTab,
  ResourceAllocationTab,
  RiskCenterTab,
  TaskTimelineDrawer,
  WorkflowBottlenecksTab,
} from "./DesignIntelligenceSections"

const MODULES: Array<{
  id: DesignIntelligenceModule
  label: string
  subtitle: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: "overview", label: "Overview", subtitle: "Tổng quan vận hành", icon: Compass },
  { id: "demand", label: "Demand", subtitle: "Nhu cầu kinh doanh", icon: BarChart3 },
  { id: "delivery", label: "Delivery", subtitle: "Hiệu quả thực hiện", icon: TrendingUp },
  { id: "workflow", label: "Workflow", subtitle: "Quy trình & phối hợp", icon: GitBranch },
  { id: "risk", label: "Risk Center", subtitle: "Rủi ro cần can thiệp", icon: ShieldAlert },
  { id: "resources", label: "Resources", subtitle: "Phân bổ nguồn lực", icon: Users },
]

const TIME_RANGE_OPTIONS: Array<{ value: TimeRangeKey; label: string }> = [
  { value: "all", label: "Toàn thời gian" },
  { value: "this_month", label: "Tháng này" },
  { value: "30d", label: "30 ngày qua" },
  { value: "this_quarter", label: "Quý này" },
  { value: "90d", label: "90 ngày qua" },
  { value: "7d", label: "7 ngày qua" },
]

export default function UxPerformanceDashboard() {
  const [requests, setRequests] = useState<UXRequest[]>(() => getLocalUXRequests())
  const [loading, setLoading] = useState(false)
  const [activeModule, setActiveModule] = useState<DesignIntelligenceModule>("overview")
  const [riskFilterHint, setRiskFilterHint] = useState<RiskCode | "all">("all")
  const [selectedTask, setSelectedTask] = useState<TaskLifecycleMetrics | null>(null)
  const [filters, setFilters] = useState<GlobalFilters>({
    timeRange: "all",
    product: "all",
    squad: "all",
    designer: "all",
  })

  const refreshData = useCallback(() => {
    setLoading(true)
    fetchRequests()
      .then((res) => {
        if (Array.isArray(res) && res.length > 0) {
          setRequests(res)
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    refreshData()
  }, [refreshData])

  const intelligence = useMemo(
    () => computeDesignIntelligence(requests, filters),
    [requests, filters],
  )

  const patchFilters = useCallback((patch: Partial<GlobalFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }))
  }, [])

  const resetContextFilters = useCallback(() => {
    setFilters((prev) => ({
      ...prev,
      product: "all",
      squad: "all",
      designer: "all",
    }))
  }, [])

  const hasContextFilter =
    filters.product !== "all" || filters.squad !== "all" || filters.designer !== "all"

  const openModule = useCallback(
    (mod: DesignIntelligenceModule, opts?: { filterPatch?: Partial<GlobalFilters>; riskFilter?: RiskCode }) => {
      if (opts?.filterPatch) patchFilters(opts.filterPatch)
      if (mod === "risk") {
        setRiskFilterHint(opts?.riskFilter || "all")
      }
      setActiveModule(mod)
    },
    [patchFilters],
  )

  const { overview } = intelligence
  const totalHealthCount =
    overview.workflowHealthBuckets.onTrack +
    overview.workflowHealthBuckets.watch +
    overview.workflowHealthBuckets.overdue

  return (
    <div className="space-y-4">
      {/* ─── TOP BRANDING & PHILOSOPHY HEADER ─── */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Design Operations Intelligence
              </span>
              <span className="text-[11px] text-slate-400">
                · {intelligence.filteredCount}/{intelligence.totalRawCount} task hợp lệ
              </span>
            </div>
            <h2 className="mt-1 text-lg sm:text-xl font-bold text-slate-950 tracking-tight">
              Design Intelligence
            </h2>
            <p className="text-xs text-slate-500">
              From design operations to business impact — Visibility (WHAT) · Diagnosis (WHY) · Prediction (WHAT&apos;S NEXT) · Action (NOW WHAT)
            </p>
          </div>

          <button
            type="button"
            onClick={refreshData}
            disabled={loading}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer transition-colors"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin text-blue-600")} />
            <span>{loading ? "Đang đồng bộ..." : "Làm mới dữ liệu"}</span>
          </button>
        </div>

        {/* ─── GLOBAL FILTER BAR (Preserved across all 6 modules) ─── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 border-t border-slate-100 pt-3.5">
          <div className="space-y-1">
            <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              Thời gian
            </label>
            <select
              value={filters.timeRange}
              onChange={(e) => patchFilters({ timeRange: e.target.value as TimeRangeKey })}
              className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 text-xs font-medium text-slate-800 focus:bg-white focus:border-slate-400 focus:outline-none cursor-pointer"
            >
              {TIME_RANGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              Sản phẩm
            </label>
            <select
              value={filters.product}
              onChange={(e) => patchFilters({ product: e.target.value })}
              className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 text-xs font-medium text-slate-800 focus:bg-white focus:border-slate-400 focus:outline-none cursor-pointer"
            >
              <option value="all">Tất cả sản phẩm</option>
              {intelligence.filterOptions.products.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              Squad
            </label>
            <select
              value={filters.squad}
              onChange={(e) => patchFilters({ squad: e.target.value })}
              className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 text-xs font-medium text-slate-800 focus:bg-white focus:border-slate-400 focus:outline-none cursor-pointer"
            >
              <option value="all">Tất cả Squad</option>
              {intelligence.filterOptions.squads.map((sq) => (
                <option key={sq} value={sq}>
                  {sq}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              Designer
            </label>
            <select
              value={filters.designer}
              onChange={(e) => patchFilters({ designer: e.target.value })}
              className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 text-xs font-medium text-slate-800 focus:bg-white focus:border-slate-400 focus:outline-none cursor-pointer"
            >
              <option value="all">Tất cả Designer</option>
              {intelligence.filterOptions.designers.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Drill-down Context Breadcrumb */}
        {hasContextFilter && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900 px-3 py-2 text-xs text-white">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-400">Ngữ cảnh Drill-down:</span>
              <span className="font-semibold">Organization</span>
              {filters.product !== "all" && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
                  <span className="rounded bg-white/15 px-1.5 py-0.5 font-semibold">
                    {filters.product}
                  </span>
                </>
              )}
              {filters.squad !== "all" && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
                  <span className="rounded bg-white/15 px-1.5 py-0.5 font-semibold">
                    {filters.squad}
                  </span>
                </>
              )}
              {filters.designer !== "all" && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
                  <span className="rounded bg-white/15 px-1.5 py-0.5 font-semibold">
                    {filters.designer}
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={resetContextFilters}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2 py-1 text-[11px] font-medium cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Xem toàn bộ</span>
            </button>
          </div>
        )}

        {/* ─── 6-MODULE NAVIGATION TABS ─── */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 rounded-xl bg-slate-100/90 p-1">
          {MODULES.map((mod) => {
            const Icon = mod.icon
            const active = activeModule === mod.id
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => openModule(mod.id)}
                className={cn(
                  "relative flex items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer",
                  active ? "text-slate-950" : "text-slate-600 hover:text-slate-900",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="di-module-tab"
                    transition={springs.indicator}
                    className="absolute inset-0 rounded-lg bg-white shadow-2xs"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4 shrink-0" />
                <div className="relative z-10 min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold truncate">{mod.label}</span>
                    {mod.id === "risk" && intelligence.risk.watchlist.length > 0 && (
                      <span className="rounded-full bg-rose-600 px-1.5 py-0.2 text-[9.5px] font-bold text-white tabular-nums">
                        {intelligence.risk.watchlist.length}
                      </span>
                    )}
                  </div>
                  <p className="text-[10.5px] text-slate-400 truncate hidden sm:block">
                    {mod.subtitle}
                  </p>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* ─── MODULE CONTENT ─── */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeModule}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.16, ease: easings.easeOutCubic }}
        >
          {activeModule === "overview" && (
            <div className="space-y-4">
              {/* 6 Core Executive KPIs */}
              <motion.div
                variants={staggerContainerVariants}
                initial="hidden"
                animate="visible"
                className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3"
              >
                <motion.button
                  type="button"
                  variants={staggerItemVariants}
                  whileHover={{ y: -2 }}
                  transition={springs.snappy}
                  onClick={() => openModule("demand")}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-2xs hover:border-slate-300 cursor-pointer"
                >
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                    <span>Yêu cầu mới</span>
                    <Layers className="h-3.5 w-3.5 text-blue-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-950 tabular-nums">
                    {overview.incomingCount}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {overview.incomingDeltaPct !== null
                      ? `${overview.incomingDeltaPct >= 0 ? "+" : ""}${overview.incomingDeltaPct}% so với kỳ trước`
                      : intelligence.timeWindowLabel}
                  </p>
                </motion.button>

                <motion.button
                  type="button"
                  variants={staggerItemVariants}
                  whileHover={{ y: -2 }}
                  transition={springs.snappy}
                  onClick={() => openModule("delivery")}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-2xs hover:border-slate-300 cursor-pointer"
                >
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                    <span>Đã hoàn thành</span>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-950 tabular-nums">
                    {overview.completedCount}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {overview.completedDeltaPct !== null
                      ? `${overview.completedDeltaPct >= 0 ? "+" : ""}${overview.completedDeltaPct}% so với kỳ trước`
                      : "Sản lượng hoàn tất"}
                  </p>
                </motion.button>

                <motion.button
                  type="button"
                  variants={staggerItemVariants}
                  whileHover={{ y: -2 }}
                  transition={springs.snappy}
                  onClick={() => openModule("workflow")}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-2xs hover:border-slate-300 cursor-pointer"
                >
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                    <span>Backlog hiện tại</span>
                    <Activity className="h-3.5 w-3.5 text-amber-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-950 tabular-nums">
                    {overview.activeBacklogCount}
                  </div>
                  <p className="mt-1 text-[11px] text-rose-600 font-medium">
                    {overview.overdueCount} task quá hạn
                  </p>
                </motion.button>

                <motion.button
                  type="button"
                  variants={staggerItemVariants}
                  whileHover={{ y: -2 }}
                  transition={springs.snappy}
                  onClick={() => openModule("delivery")}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-2xs hover:border-slate-300 cursor-pointer"
                >
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                    <span>Đáp ứng deadline</span>
                    <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-950 tabular-nums">
                    {formatPctVi(overview.onTimeRatePct)}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                    {overview.onTimeNumerator}/{overview.onTimeDenominator} cam kết
                  </p>
                </motion.button>

                <motion.button
                  type="button"
                  variants={staggerItemVariants}
                  whileHover={{ y: -2 }}
                  transition={springs.snappy}
                  onClick={() => openModule("workflow")}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-2xs hover:border-slate-300 cursor-pointer"
                >
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                    <span>Thời gian xử lý trung vị</span>
                    <Clock className="h-3.5 w-3.5 text-blue-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-950 tabular-nums">
                    {formatDaysVi(overview.medianLeadDays)}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {overview.leadDeltaDays !== null
                      ? `${overview.leadDeltaDays > 0 ? "Tăng" : "Giảm"} ${Math.abs(overview.leadDeltaDays)} ngày`
                      : "Từ lúc tiếp nhận"}
                  </p>
                </motion.button>

                <motion.button
                  type="button"
                  variants={staggerItemVariants}
                  whileHover={{ y: -2 }}
                  transition={springs.snappy}
                  onClick={() => openModule("risk", { riskFilter: "blocked" })}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-2xs hover:border-slate-300 cursor-pointer"
                >
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                    <span>Đang bị chặn / Chờ</span>
                    <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-950 tabular-nums">
                    {overview.blockedCount}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Cần rà soát nguyên nhân
                  </p>
                </motion.button>
              </motion.div>

              {/* Charts Row: Demand vs Delivery + Workflow Health */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-2xs">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Nhu cầu và năng lực đáp ứng
                      </h3>
                      <p className="text-xs text-slate-500">
                        So sánh Yêu cầu mới phát sinh với Task hoàn thành theo kỳ
                      </p>
                    </div>
                  </div>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={overview.demandVsDeliverySeries}
                        margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                        <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: "#64748B" }} />
                        <YAxis tick={{ fontSize: 11, fill: "#64748B" }} allowDecimals={false} />
                        <RechartsTooltip
                          contentStyle={{ borderRadius: 12, borderColor: "#E2E8F0", fontSize: 12 }}
                        />
                        <Bar dataKey="incoming" name="Yêu cầu mới" fill="#0F172A" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="completed" name="Hoàn thành" fill="#10B981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-2xs flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Sức khỏe luồng công việc
                    </h3>
                    <p className="text-xs text-slate-500">
                      Phân loại {totalHealthCount} task đang mở theo mức độ rủi ro
                    </p>
                  </div>

                  <div className="my-4 space-y-3">
                    {[
                      {
                        label: "Đúng kế hoạch",
                        count: overview.workflowHealthBuckets.onTrack,
                        barCls: "bg-emerald-500",
                        onClick: () => openModule("workflow"),
                      },
                      {
                        label: "Cần theo dõi (có tín hiệu rủi ro)",
                        count: overview.workflowHealthBuckets.watch,
                        barCls: "bg-amber-500",
                        onClick: () => openModule("risk"),
                      },
                      {
                        label: "Quá hạn thiết kế",
                        count: overview.workflowHealthBuckets.overdue,
                        barCls: "bg-rose-500",
                        onClick: () => openModule("risk", { riskFilter: "overdue" }),
                      },
                    ].map((row) => {
                      const pct =
                        totalHealthCount > 0 ? Math.round((row.count / totalHealthCount) * 100) : 0
                      return (
                        <button
                          key={row.label}
                          type="button"
                          onClick={row.onClick}
                          className="w-full text-left group cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-medium text-slate-700 group-hover:text-slate-950">
                              {row.label}
                            </span>
                            <span className="font-bold text-slate-900 tabular-nums">
                              {row.count} <span className="text-[11px] font-normal text-slate-400">({pct}%)</span>
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              style={{ width: `${pct}%` }}
                              className={cn("h-full rounded-full transition-all", row.barCls)}
                            />
                          </div>
                        </button>
                      )
                    })}
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <span>Release có rủi ro: <strong className="text-rose-600">{overview.releaseAtRiskCount}</strong></span>
                    <span>PO quá SLA 24h: <strong className="text-amber-700">{overview.poSlaBreachCount}</strong></span>
                  </div>
                </div>
              </div>

              {/* Management Attention (Automated Executive Insights) */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Management Attention — Vấn đề lãnh đạo cần lưu ý
                    </h3>
                    <p className="text-xs text-slate-500">
                      Hệ thống tự phân tích từ dữ liệu vận hành &amp; task_updates[], nhấn để đi thẳng tới nguyên nhân
                    </p>
                  </div>
                </div>

                {overview.managementAttention.length === 0 ? (
                  <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-4 py-3 text-xs text-emerald-900">
                    Vận hành đang trong ngưỡng ổn định, chưa phát hiện điểm nghẽn hoặc rủi ro vượt ngưỡng cảnh báo.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {overview.managementAttention.map((alert) => (
                      <button
                        key={alert.id}
                        type="button"
                        onClick={() =>
                          openModule(alert.targetModule, {
                            filterPatch: alert.filterPatch,
                            riskFilter: alert.riskFilter,
                          })
                        }
                        className={cn(
                          "group flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer hover:shadow-xs",
                          alert.severity === "critical"
                            ? "border-rose-200/90 bg-rose-50/60 hover:bg-rose-50"
                            : alert.severity === "warning"
                              ? "border-amber-200/90 bg-amber-50/60 hover:bg-amber-50"
                              : "border-blue-200/90 bg-blue-50/50 hover:bg-blue-50",
                        )}
                      >
                        <div className="space-y-1">
                          <p className="text-xs font-bold text-slate-900">{alert.title}</p>
                          <p className="text-[11.5px] text-slate-600 leading-relaxed">
                            {alert.description}
                          </p>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-slate-900 group-hover:translate-x-0.5 transition-transform mt-0.5" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 6 Advanced DesignOps Indices */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    6 Chỉ số Quản trị Vận hành Chuyên sâu
                  </h3>
                  <p className="text-xs text-slate-500">
                    Đánh giá chất lượng hệ thống vận hành thiết kế từ dữ liệu vòng đời task_updates[]
                  </p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  {overview.advancedIndices.map((idx) => (
                    <div
                      key={idx.id}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 space-y-1"
                    >
                      <p className="text-[11px] font-semibold text-slate-500">{idx.name}</p>
                      <p
                        className={cn(
                          "text-xl font-bold tabular-nums",
                          idx.tone === "emerald"
                            ? "text-emerald-700"
                            : idx.tone === "amber"
                              ? "text-amber-700"
                              : idx.tone === "rose"
                                ? "text-rose-700"
                                : "text-slate-900",
                        )}
                      >
                        {idx.valueLabel}
                      </p>
                      <p className="text-[10.5px] text-slate-500 leading-snug">{idx.subtitle}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Level 02 Drill-down Strip: Product Health */}
              {overview.productScorecards.length > 0 && (
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Level 02 · Sức khỏe theo Sản phẩm
                      </h3>
                      <p className="text-xs text-slate-500">
                        Nhấn vào sản phẩm để giữ nguyên ngữ cảnh lọc và khoan sâu xuống Squad / Task
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {overview.productScorecards.slice(0, 8).map((prod) => (
                      <button
                        key={prod.product}
                        type="button"
                        onClick={() =>
                          openModule("workflow", { filterPatch: { product: prod.product } })
                        }
                        className="group rounded-xl border border-slate-200/80 bg-slate-50/50 p-3 text-left hover:border-slate-400 hover:bg-white transition-all cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {prod.product}
                          </span>
                          <Badge
                            variant={
                              prod.onTimeRatePct === null
                                ? "secondary"
                                : prod.onTimeRatePct >= 85
                                  ? "success"
                                  : prod.onTimeRatePct >= 70
                                    ? "warning"
                                    : "destructive"
                            }
                            size="xs"
                          >
                            {formatPctVi(prod.onTimeRatePct)}
                          </Badge>
                        </div>
                        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                          <span>{prod.active} đang mở · {prod.completed} xong</span>
                          {prod.riskCount > 0 && (
                            <span className="font-semibold text-rose-600">{prod.riskCount} rủi ro</span>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeModule === "demand" && (
            <DemandIntelligenceTab data={intelligence} onFilterPatch={patchFilters} />
          )}

          {activeModule === "delivery" && (
            <DeliveryPerformanceTab data={intelligence} />
          )}

          {activeModule === "workflow" && (
            <WorkflowBottlenecksTab
              data={intelligence}
              onSelectTask={setSelectedTask}
              onFilterPatch={patchFilters}
            />
          )}

          {activeModule === "risk" && (
            <RiskCenterTab
              data={intelligence}
              initialRiskFilter={riskFilterHint}
              onSelectTask={setSelectedTask}
            />
          )}

          {activeModule === "resources" && (
            <ResourceAllocationTab data={intelligence} onFilterPatch={patchFilters} />
          )}
        </motion.div>
      </AnimatePresence>

      {/* Level 04 Task Detail Timeline Sheet */}
      <TaskTimelineDrawer task={selectedTask} onClose={() => setSelectedTask(null)} />
    </div>
  )
}
