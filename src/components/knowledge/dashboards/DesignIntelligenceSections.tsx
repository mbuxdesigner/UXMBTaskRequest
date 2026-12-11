import React, { useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { AnimatePresence, motion } from "framer-motion"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitBranch,
  Info,
  Layers,
  ShieldAlert,
  Sparkles,
  Users,
  X,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { UserAvatar } from "@/components/common/UserAvatar"
import { easings, springs, staggerContainerVariants, staggerItemVariants } from "@/lib/motion"
import { cn } from "@/lib/utils"
import {
  formatDaysVi,
  formatHoursVi,
  formatPctVi,
  type DesignIntelligenceResult,
  type GlobalFilters,
  type RiskCode,
  type TaskLifecycleMetrics,
} from "./designIntelligenceEngine"

const MIX_COLORS = ["#2563EB", "#7C3AED", "#10B981", "#F59E0B", "#EC4899", "#64748B"]

function SectionCard({
  title,
  subtitle,
  right,
  children,
  className,
}: {
  title: string
  subtitle?: string
  right?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-2xs",
        className,
      )}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {right}
      </div>
      {children}
    </div>
  )
}

// ─── 1. DEMAND INTELLIGENCE TAB ──────────────────────────────────────────────
export function DemandIntelligenceTab({
  data,
  onFilterPatch,
}: {
  data: DesignIntelligenceResult
  onFilterPatch: (patch: Partial<GlobalFilters>) => void
}) {
  const { demand } = data
  const topProducts = demand.byProduct.slice(0, 8)
  const maxProdCount = Math.max(1, ...topProducts.map((p) => p.count))

  const priorityColors: Record<string, string> = {
    Lv1: "bg-rose-500",
    Lv2: "bg-amber-500",
    Lv3: "bg-blue-500",
    Lv4: "bg-slate-400",
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-4 py-2.5 text-xs text-slate-600 flex items-center gap-2">
        <Sparkles className="h-3.5 w-3.5 text-blue-600 shrink-0" />
        <span>
          <strong>Câu hỏi quản trị:</strong> Nguồn lực thiết kế đang được sử dụng để giải quyết những nhu cầu kinh doanh nào? Nhấn vào Sản phẩm hoặc Squad để khoan sâu (drill-down).
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Demand by Product */}
        <SectionCard
          title="Nhu cầu theo sản phẩm"
          subtitle={`Số yêu cầu phát sinh (${data.timeWindowLabel})`}
          className="lg:col-span-5"
        >
          <div className="space-y-2.5">
            {topProducts.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">Chưa có dữ liệu trong kỳ</p>
            ) : (
              topProducts.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => onFilterPatch({ product: p.name })}
                  className="group w-full text-left cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-slate-800 group-hover:text-blue-600 truncate">
                      {p.name}
                    </span>
                    <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                      {p.count} <span className="text-[11px] font-normal text-slate-400">({p.pct}%)</span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.max(4, Math.round((p.count / maxProdCount) * 100))}%` }}
                      transition={springs.gentle}
                      className="h-full rounded-full bg-slate-900 group-hover:bg-blue-600 transition-colors"
                    />
                  </div>
                </button>
              ))
            )}
          </div>
        </SectionCard>

        {/* Request Type Mix Donut */}
        <SectionCard
          title="Cơ cấu loại yêu cầu"
          subtitle="Phát triển mới vs Cải thiện vs Research / Review"
          className="lg:col-span-4"
        >
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={demand.byRequestType}
                  dataKey="count"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={44}
                  outerRadius={72}
                  paddingAngle={2}
                >
                  {demand.byRequestType.map((entry, idx) => (
                    <Cell key={entry.name} fill={MIX_COLORS[idx % MIX_COLORS.length]} />
                  ))}
                </Pie>
                <RechartsTooltip contentStyle={{ borderRadius: 12, borderColor: "#E2E8F0", fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {demand.byRequestType.map((rt, idx) => (
              <span
                key={rt.name}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: MIX_COLORS[idx % MIX_COLORS.length] }}
                />
                <span>{rt.name}:</span>
                <strong className="tabular-nums">{rt.count}</strong>
              </span>
            ))}
          </div>
        </SectionCard>

        {/* Priority Mix & Deadline Drivers */}
        <SectionCard
          title="Mức độ ưu tiên & Nguồn gốc hạn"
          subtitle="Tỷ trọng yêu cầu khẩn cấp (Lv1–Lv4)"
          className="lg:col-span-3"
        >
          <div className="space-y-4">
            <div>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                {demand.byPriority.map((pr) =>
                  pr.pct > 0 ? (
                    <div
                      key={pr.level}
                      style={{ width: `${pr.pct}%` }}
                      title={`${pr.level} (${pr.slaLabel}): ${pr.count} (${pr.pct}%)`}
                      className={cn("h-full", priorityColors[pr.level])}
                    />
                  ) : null,
                )}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {demand.byPriority.map((pr) => (
                  <div
                    key={pr.level}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                        <span className={cn("h-2 w-2 rounded-full", priorityColors[pr.level])} />
                        {pr.level}
                      </span>
                      <span className="text-slate-400">{pr.slaLabel}</span>
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-900 tabular-nums">
                      {pr.pct}% <span className="text-[11px] font-normal text-slate-500">({pr.count})</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Nguồn gốc Deadline
              </p>
              {demand.byDeadlineDriver.slice(0, 4).map((d) => (
                <div key={d.name} className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 truncate">{d.name}</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{d.pct}%</span>
                </div>
              ))}
            </div>
          </div>
        </SectionCard>
      </div>

      {/* Product x Request Type Heatmap Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <SectionCard
          title="Ma trận Product × Request Type"
          subtitle="Mật độ nhu cầu thiết kế theo từng sản phẩm và loại yêu cầu"
          right={
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <span>Thấp</span>
              <span className="h-2.5 w-3 rounded bg-slate-100 border border-slate-200" />
              <span className="h-2.5 w-3 rounded bg-blue-100" />
              <span className="h-2.5 w-3 rounded bg-blue-300" />
              <span className="h-2.5 w-3 rounded bg-blue-600" />
              <span>Cao</span>
            </div>
          }
          className="lg:col-span-7"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 text-left font-semibold">Sản phẩm</th>
                  {demand.heatmap.types.map((t) => (
                    <th key={t} className="py-2 px-2 text-center font-semibold">
                      {t}
                    </th>
                  ))}
                  <th className="py-2 pl-2 text-right font-semibold">Tổng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {demand.heatmap.rows.map((row) => (
                  <tr key={row.product} className="hover:bg-slate-50/70">
                    <td className="py-2 pr-3 font-medium text-slate-800">
                      <button
                        type="button"
                        onClick={() => onFilterPatch({ product: row.product })}
                        className="hover:text-blue-600 cursor-pointer text-left"
                      >
                        {row.product}
                      </button>
                    </td>
                    {demand.heatmap.types.map((t) => {
                      const val = row.counts[t]
                      const ratio = demand.heatmap.maxCell > 0 ? val / demand.heatmap.maxCell : 0
                      const cellCls =
                        val === 0
                          ? "bg-slate-50 text-slate-300"
                          : ratio >= 0.7
                            ? "bg-blue-600 text-white font-bold"
                            : ratio >= 0.35
                              ? "bg-blue-200 text-blue-950 font-semibold"
                              : "bg-blue-50 text-blue-800 font-medium"
                      return (
                        <td key={t} className="p-1 text-center">
                          <span
                            className={cn(
                              "inline-flex h-7 w-12 items-center justify-center rounded-lg tabular-nums",
                              cellCls,
                            )}
                          >
                            {val}
                          </span>
                        </td>
                      )
                    })}
                    <td className="py-2 pl-2 text-right font-bold text-slate-900 tabular-nums">
                      {row.total}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>

        {/* Top Squads Demand */}
        <SectionCard
          title="Nhu cầu theo Squad"
          subtitle="Top Squad sử dụng nhiều nguồn lực thiết kế nhất"
          className="lg:col-span-5"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={demand.bySquad.slice(0, 8)}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: "#64748B" }} allowDecimals={false} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={90}
                  tick={{ fontSize: 11, fill: "#334155" }}
                />
                <RechartsTooltip contentStyle={{ borderRadius: 12, borderColor: "#E2E8F0", fontSize: 12 }} />
                <Bar
                  dataKey="count"
                  name="Yêu cầu"
                  fill="#0F172A"
                  radius={[0, 6, 6, 0]}
                  className="cursor-pointer"
                  onClick={(entry: { name?: string }) => {
                    if (entry?.name) onFilterPatch({ squad: entry.name })
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>
    </div>
  )
}

// ─── 2. DELIVERY & PERFORMANCE TAB ───────────────────────────────────────────
export function DeliveryPerformanceTab({
  data,
}: {
  data: DesignIntelligenceResult
}) {
  const { delivery, overview } = data

  return (
    <div className="space-y-4">
      {/* Top Delivery KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-medium text-slate-500">Design Delivery đúng hạn</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {formatPctVi(delivery.onTimeDesignPct)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {delivery.onTimeDesignNum}/{delivery.onTimeDesignDen} cam kết gửi PO
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-medium text-slate-500">End-to-End đúng hạn</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {formatPctVi(delivery.onTimeE2EPct)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {delivery.onTimeE2ENum}/{delivery.onTimeE2EDen} hoàn tất nghiệm thu
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-medium text-slate-500">Median Lead Time</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {formatDaysVi(delivery.medianLeadDays)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Toàn vòng đời</p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-medium text-slate-500">Biến động Backlog</p>
          <p
            className={cn(
              "mt-1.5 text-2xl font-bold tabular-nums",
              delivery.backlogChange > 0 ? "text-amber-600" : "text-emerald-600",
            )}
          >
            {delivery.backlogChange > 0 ? `+${delivery.backlogChange}` : delivery.backlogChange}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Incoming − Completed</p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-medium text-slate-500">Completion / Incoming</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {delivery.completionToIncomingRatio !== null
              ? `${Math.round(delivery.completionToIncomingRatio * 100)}%`
              : "—"}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Tỷ lệ tiêu hóa nhu cầu</p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-medium text-slate-500">Tỷ lệ đổi Deadline</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {delivery.deadlineRevisionRatePct}%
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Chờ lập lịch: {formatDaysVi(delivery.medianScheduleWaitDays)}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <SectionCard
          title="Tỷ lệ đáp ứng deadline theo thời gian"
          subtitle="Đường thực tế so với mục tiêu 90%"
          className="lg:col-span-6"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={delivery.onTimeTrend} margin={{ top: 10, right: 16, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: "#64748B" }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#64748B" }} unit="%" />
                <RechartsTooltip contentStyle={{ borderRadius: 12, borderColor: "#E2E8F0", fontSize: 12 }} />
                <ReferenceLine y={90} stroke="#94A3B8" strokeDasharray="4 4" label={{ value: "Mục tiêu 90%", fontSize: 10, fill: "#64748B" }} />
                <Line
                  type="monotone"
                  dataKey="actualPct"
                  name="Đúng hạn (%)"
                  stroke="#0F172A"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: "#0F172A" }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard
          title="Biến động Backlog & Thông lượng"
          subtitle="So sánh Yêu cầu mới (Incoming) và Hoàn thành (Throughput)"
          className="lg:col-span-6"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={delivery.backlogTrend} margin={{ top: 10, right: 16, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: "#64748B" }} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} allowDecimals={false} />
                <RechartsTooltip contentStyle={{ borderRadius: 12, borderColor: "#E2E8F0", fontSize: 12 }} />
                <Bar dataKey="incoming" name="Yêu cầu mới" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="completed" name="Hoàn thành" fill="#10B981" radius={[4, 4, 0, 0]} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>

      {/* Methodology & Data Completeness Note */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl border border-blue-200/70 bg-blue-50/50 p-4 text-xs text-slate-700 space-y-1.5">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <Info className="h-4 w-4 text-blue-600" />
            <span>Nguyên tắc đo lường Delivery & Cam kết</span>
          </div>
          <p className="leading-relaxed">
            <strong>Tách biệt 2 loại cam kết:</strong> <em>Design Delivery</em> đo khả năng Designer gửi thiết kế cho PO đúng hạn; <em>End-to-End Completion</em> đo toàn bộ vòng đời gồm cả nghiệm thu UI. Không lấy trung bình trường <code>progress %</code> để đánh giá hiệu suất team khi chưa có trọng số độ phức tạp.
          </p>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-4 text-xs space-y-2">
          <p className="font-bold text-slate-900">Tính toàn vẹn dữ liệu (Data Completeness)</p>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 flex justify-between">
              <span className="text-slate-500">Thiếu deadline:</span>
              <strong className="text-slate-900 tabular-nums">{overview.dataQuality.missingDeadlinePct}%</strong>
            </div>
            <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 flex justify-between">
              <span className="text-slate-500">Chưa gán Designer:</span>
              <strong className="text-slate-900 tabular-nums">{overview.dataQuality.unassignedPct}%</strong>
            </div>
            <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 flex justify-between">
              <span className="text-slate-500">Task bị từ chối:</span>
              <strong className="text-slate-900 tabular-nums">{overview.dataQuality.rejectedCount}</strong>
            </div>
            <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 flex justify-between">
              <span className="text-slate-500">Task mở lại:</span>
              <strong className="text-slate-900 tabular-nums">{overview.dataQuality.reopenedTaskCount}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── 3. WORKFLOW & BOTTLENECKS TAB ───────────────────────────────────────────
export function WorkflowBottlenecksTab({
  data,
  onSelectTask,
  onFilterPatch,
}: {
  data: DesignIntelligenceResult
  onSelectTask: (task: TaskLifecycleMetrics) => void
  onFilterPatch: (patch: Partial<GlobalFilters>) => void
}) {
  const { workflow } = data
  const [selectedStageIdx, setSelectedStageIdx] = useState<number>(
    workflow.bottleneckStage?.idx ?? 3,
  )
  const activeStage = workflow.stages[selectedStageIdx] || workflow.stages[0]

  return (
    <div className="space-y-4">
      {/* 5.1 Design Workflow Health */}
      <SectionCard
        title="Design Workflow Health — Sức khỏe từng công đoạn"
        subtitle="Số lượng task đang mở và thời gian trung vị lưu lại ở mỗi khâu (nhấn vào khâu để xem chi tiết)"
        right={
          <Badge variant="success" size="xs">
            Hoàn thành trong kỳ: {workflow.completedInPeriodCount} task
          </Badge>
        }
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {workflow.stages.map((st) => {
            const selected = activeStage?.idx === st.idx
            return (
              <motion.button
                key={st.code}
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                transition={springs.snappy}
                onClick={() => setSelectedStageIdx(st.idx)}
                className={cn(
                  "flex flex-col justify-between rounded-xl border p-3 text-left transition-all cursor-pointer",
                  st.isBottleneck
                    ? "border-rose-300 bg-rose-50/70"
                    : selected
                      ? "border-slate-900 bg-slate-50"
                      : "border-slate-200/80 bg-white hover:border-slate-300",
                  selected && "ring-2 ring-slate-900/15",
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold text-slate-400">{st.code}</span>
                  {st.isBottleneck && (
                    <Badge variant="destructive" size="xs">Nghẽn</Badge>
                  )}
                </div>
                <p className="mt-1 text-xs font-bold text-slate-900">{st.label}</p>
                <div className="mt-3 flex items-baseline justify-between gap-1">
                  <span className="text-base font-bold text-slate-900 tabular-nums">
                    {formatDaysVi(st.medianDwellDays)}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                    {st.activeCount} task
                  </span>
                </div>
                {st.overdueCount > 0 && (
                  <p className="mt-1 text-[10px] font-semibold text-rose-600">
                    {st.overdueCount} quá hạn
                  </p>
                )}
              </motion.button>
            )
          })}
        </div>

        {workflow.bottleneckStage && (
          <div className="mt-4 rounded-xl border border-amber-200/80 bg-amber-50/60 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold">
                Điểm cần phân tích: {workflow.bottleneckStage.label}
              </p>
              <p className="text-amber-800 mt-0.5">
                Thời gian lưu trung vị cao nhất ({formatDaysVi(workflow.bottleneckStage.medianDwellDays)}, tối đa {formatDaysVi(workflow.bottleneckStage.maxDwellDays)}). Cần kiểm tra phụ thuộc, phản hồi PO hoặc lịch triển khai.
              </p>
            </div>
          </div>
        )}

        {/* Stage Drill-down Task List */}
        {activeStage && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900">
                Danh sách task tại khâu {activeStage.code} {activeStage.label} ({activeStage.tasks.length})
              </p>
              {activeStage.squads.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {activeStage.squads.map((sq) => (
                    <span
                      key={sq}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium text-slate-600"
                    >
                      {sq}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {activeStage.tasks.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                Không có task đang dừng ở khâu này.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {activeStage.tasks.slice(0, 20).map((t) => (
                  <button
                    key={t.request.request_id}
                    type="button"
                    onClick={() => onSelectTask(t)}
                    className="w-full py-2.5 px-2 flex items-center justify-between gap-3 text-left hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {t.displayTitle}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {t.product} · {t.squad} · {t.designer || "Chưa phân công"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-mono text-slate-600 tabular-nums">
                        {formatDaysVi(t.currentPhaseDwellDays)}
                      </span>
                      <Badge
                        variant={t.riskFlags.some((f) => f.code === "overdue") ? "destructive" : "secondary"}
                        size="xs"
                      >
                        {t.request.status}
                      </Badge>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </SectionCard>

      {/* 5.2 Processing vs Waiting Split */}
      <SectionCard
        title="Phân tích thời gian xử lý và thời gian chờ"
        subtitle="Tách bạch thời gian Designer thực hiện với thời gian chờ PO phản hồi, Freeze và Pending/Blocked"
        right={
          <span className="text-xs font-semibold text-slate-700 tabular-nums">
            Total Lead Time trung vị: {formatDaysVi(workflow.timeSplit.medianTotalDays)}
          </span>
        }
      >
        <div className="space-y-3">
          <div className="flex h-4 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              style={{ width: `${workflow.timeSplit.activePct}%` }}
              className="h-full bg-blue-600"
              title={`Đang thực hiện: ${workflow.timeSplit.activePct}%`}
            />
            <div
              style={{ width: `${workflow.timeSplit.poWaitPct}%` }}
              className="h-full bg-amber-500"
              title={`Chờ PO phản hồi: ${workflow.timeSplit.poWaitPct}%`}
            />
            <div
              style={{ width: `${workflow.timeSplit.freezePct}%` }}
              className="h-full bg-cyan-500"
              title={`Freeze: ${workflow.timeSplit.freezePct}%`}
            />
            <div
              style={{ width: `${workflow.timeSplit.blockedPct}%` }}
              className="h-full bg-rose-500"
              title={`Pending / Blocked: ${workflow.timeSplit.blockedPct}%`}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
              <div className="flex items-center gap-1.5 text-slate-600">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
                <span>Đang thực hiện</span>
              </div>
              <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                {workflow.timeSplit.activePct}% · {formatDaysVi(workflow.timeSplit.activeDays)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
              <div className="flex items-center gap-1.5 text-slate-600">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                <span>Chờ PO phản hồi</span>
              </div>
              <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                {workflow.timeSplit.poWaitPct}% · {formatDaysVi(workflow.timeSplit.poWaitDays)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
              <div className="flex items-center gap-1.5 text-slate-600">
                <span className="h-2.5 w-2.5 rounded-full bg-cyan-500" />
                <span>Freeze</span>
              </div>
              <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                {workflow.timeSplit.freezePct}% · {formatDaysVi(workflow.timeSplit.freezeDays)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
              <div className="flex items-center gap-1.5 text-slate-600">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                <span>Pending / Blocked</span>
              </div>
              <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                {workflow.timeSplit.blockedPct}% · {formatDaysVi(workflow.timeSplit.blockedDays)}
              </p>
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            Lưu ý: Thời gian ở trạng thái <em>Đang thực hiện</em> không đồng nghĩa số giờ Designer thực tế ngồi vẽ (cần tách thêm công suất/effort trong giai đoạn tiếp theo).
          </p>
        </div>
      </SectionCard>

      {/* 5.3 Squad Collaboration */}
      <SectionCard
        title="Collaboration Performance — Hiệu quả phối hợp theo Squad"
        subtitle="So sánh tốc độ phản hồi PO, tuân thủ SLA 24h làm việc, số vòng duyệt và tỷ lệ Rework"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 font-semibold">Squad</th>
                <th className="py-2 font-semibold text-right">PO phản hồi</th>
                <th className="py-2 font-semibold text-right">Đúng SLA 24h</th>
                <th className="py-2 font-semibold text-right">Vòng duyệt TB</th>
                <th className="py-2 font-semibold text-right">Rework</th>
                <th className="py-2 font-semibold text-right">Đổi deadline</th>
                <th className="py-2 font-semibold text-right">Đúng hạn</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {workflow.squadCollaboration.slice(0, 15).map((row) => (
                <tr
                  key={row.squad}
                  onClick={() => onFilterPatch({ squad: row.squad })}
                  className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                >
                  <td className="py-2.5 font-semibold text-slate-900">
                    {row.squad}{" "}
                    <span className="text-[11px] font-normal text-slate-400">
                      ({row.activeTasks} mở)
                    </span>
                  </td>
                  <td className="py-2.5 text-right tabular-nums text-slate-700">
                    {formatHoursVi(row.poResponseHoursMedian)}
                  </td>
                  <td className="py-2.5 text-right tabular-nums">
                    {row.poSlaCompliancePct !== null ? (
                      <Badge
                        variant={
                          row.poSlaCompliancePct >= 85
                            ? "success"
                            : row.poSlaCompliancePct >= 65
                              ? "warning"
                              : "destructive"
                        }
                        size="xs"
                      >
                        {row.poSlaCompliancePct}%
                      </Badge>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-2.5 text-right tabular-nums text-slate-700">
                    {row.avgReviewCycles.toFixed(1).replace(".", ",")}
                  </td>
                  <td className="py-2.5 text-right tabular-nums text-slate-700">
                    {row.reworkRatePct}%
                  </td>
                  <td className="py-2.5 text-right tabular-nums text-slate-700">
                    {row.deadlineRevisionRatePct}%
                  </td>
                  <td className="py-2.5 text-right tabular-nums font-semibold text-slate-900">
                    {formatPctVi(row.onTimeRatePct)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  )
}

// ─── 4. RISK & RELEASE READINESS TAB ─────────────────────────────────────────
export function RiskCenterTab({
  data,
  initialRiskFilter,
  onSelectTask,
}: {
  data: DesignIntelligenceResult
  initialRiskFilter?: RiskCode | "all"
  onSelectTask: (task: TaskLifecycleMetrics) => void
}) {
  const [selectedRisk, setSelectedRisk] = useState<RiskCode | "all">(
    initialRiskFilter || "all",
  )

  const primaryRiskTiles: Array<{
    code: RiskCode
    label: string
    count: number
    tone: string
  }> = [
    {
      code: "release_at_risk",
      label: "Release có rủi ro",
      count: data.risk.counts.release_at_risk,
      tone: "border-rose-200 bg-rose-50/70 text-rose-800",
    },
    {
      code: "overdue",
      label: "Quá hạn thiết kế",
      count: data.risk.counts.overdue,
      tone: "border-rose-200 bg-white text-rose-700",
    },
    {
      code: "deadline_at_risk",
      label: "Sắp đến deadline",
      count: data.risk.counts.deadline_at_risk,
      tone: "border-amber-200 bg-amber-50/60 text-amber-800",
    },
    {
      code: "po_sla_breach",
      label: "PO quá SLA 24h",
      count: data.risk.counts.po_sla_breach,
      tone: "border-amber-200 bg-white text-amber-700",
    },
    {
      code: "blocked",
      label: "Đang bị chặn",
      count: data.risk.counts.blocked,
      tone: "border-slate-200 bg-white text-slate-800",
    },
    {
      code: "stale",
      label: "Không cập nhật > 3 ngày",
      count: data.risk.counts.stale,
      tone: "border-slate-200 bg-white text-slate-800",
    },
  ]

  const secondaryChips: Array<{ code: RiskCode; label: string; count: number }> = [
    { code: "unassigned", label: "Chưa phân công", count: data.risk.counts.unassigned },
    { code: "deadline_instability", label: "Đổi deadline nhiều lần", count: data.risk.counts.deadline_instability },
    { code: "scheduling_risk", label: "Rủi ro lịch làm", count: data.risk.counts.scheduling_risk },
    { code: "long_freeze", label: "Freeze kéo dài", count: data.risk.counts.long_freeze },
  ]

  const filteredWatchlist = useMemo(() => {
    if (selectedRisk === "all") return data.risk.watchlist
    return data.risk.watchlist.filter((t) =>
      t.riskFlags.some((f) => f.code === selectedRisk),
    )
  }, [data.risk.watchlist, selectedRisk])

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {primaryRiskTiles.map((tile) => {
          const active = selectedRisk === tile.code
          return (
            <motion.button
              key={tile.code}
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              transition={springs.snappy}
              onClick={() => setSelectedRisk(active ? "all" : tile.code)}
              className={cn(
                "rounded-2xl border p-4 text-left shadow-2xs transition-all cursor-pointer",
                tile.tone,
                active && "ring-2 ring-slate-900",
              )}
            >
              <div className="text-2xl font-bold tabular-nums">{tile.count}</div>
              <div className="mt-1 text-xs font-semibold">{tile.label}</div>
            </motion.button>
          )
        })}
      </div>

      {/* Secondary Rule Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedRisk("all")}
          className={cn(
            "rounded-full border px-3 py-1 text-xs font-medium cursor-pointer transition-colors",
            selectedRisk === "all"
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
          )}
        >
          Tất cả ({data.risk.watchlist.length})
        </button>
        {secondaryChips.map((c) => (
          <button
            key={c.code}
            type="button"
            onClick={() => setSelectedRisk(selectedRisk === c.code ? "all" : c.code)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium cursor-pointer transition-colors",
              selectedRisk === c.code
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
            )}
          >
            {c.label} ({c.count})
          </button>
        ))}
      </div>

      <SectionCard
        title="Critical Watchlist — Danh sách đầu việc cần can thiệp"
        subtitle="Nhấn vào từng task để mở timeline chi tiết từ task_updates[] (dự báo theo dữ liệu vận hành, không bao gồm tiến độ Dev/QA)"
      >
        {filteredWatchlist.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            Không có đầu việc nào khớp tín hiệu rủi ro đang chọn.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredWatchlist.slice(0, 30).map((t) => (
              <button
                key={t.request.request_id}
                type="button"
                onClick={() => onSelectTask(t)}
                className="w-full py-3 px-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-slate-50/80 rounded-xl transition-colors cursor-pointer"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs sm:text-sm font-bold text-slate-900">
                      {t.displayTitle}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {t.product} · {t.squad} · {t.canonicalPhaseLabel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {t.riskFlags[0]?.detail}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {t.riskFlags.slice(0, 3).map((flag) => (
                    <Badge
                      key={flag.code}
                      variant={
                        flag.severity === "critical"
                          ? "destructive"
                          : flag.severity === "high"
                            ? "warning"
                            : "secondary"
                      }
                      size="xs"
                    >
                      {flag.label}
                    </Badge>
                  ))}
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400 ml-1" />
                </div>
              </button>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  )
}

// ─── 5. RESOURCE ALLOCATION TAB ──────────────────────────────────────────────
export function ResourceAllocationTab({
  data,
  onFilterPatch,
}: {
  data: DesignIntelligenceResult
  onFilterPatch: (patch: Partial<GlobalFilters>) => void
}) {
  const { resources } = data
  const maxActive = Math.max(1, ...resources.designers.map((d) => d.active))
  const mixColors = ["bg-slate-900", "bg-blue-600", "bg-slate-300"]

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Stacked Active Load by Designer */}
        <SectionCard
          title="Resource Distribution — Cơ cấu task mở theo Designer"
          subtitle="Đang xử lý vs Đang chờ PO vs Bị chặn (nhấn để lọc theo Designer)"
          right={
            <div className="flex items-center gap-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-blue-600" />Đang xử lý</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400" />Đang chờ</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-500" />Bị chặn</span>
            </div>
          }
          className="lg:col-span-6"
        >
          <div className="space-y-3">
            {resources.designers.map((d) => {
              const workW = Math.round((d.working / maxActive) * 100)
              const waitW = Math.round((d.waiting / maxActive) * 100)
              const blkW = Math.round((d.blocked / maxActive) * 100)
              return (
                <button
                  key={d.designer}
                  type="button"
                  onClick={() =>
                    d.designer !== "Chưa phân công" && onFilterPatch({ designer: d.designer })
                  }
                  className="w-full text-left group cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="flex items-center gap-2 font-medium text-slate-800 group-hover:text-blue-600">
                      <UserAvatar name={d.designer} size="xs" />
                      <span>{d.designer}</span>
                    </span>
                    <span className="font-bold text-slate-900 tabular-nums">{d.active}</span>
                  </div>
                  <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                    {d.working > 0 && (
                      <div style={{ width: `${workW}%` }} className="h-full bg-blue-600" title={`Đang xử lý: ${d.working}`} />
                    )}
                    {d.waiting > 0 && (
                      <div style={{ width: `${waitW}%` }} className="h-full bg-amber-400" title={`Đang chờ: ${d.waiting}`} />
                    )}
                    {d.blocked > 0 && (
                      <div style={{ width: `${blkW}%` }} className="h-full bg-rose-500" title={`Bị chặn: ${d.blocked}`} />
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        </SectionCard>

        {/* Product Allocation per Designer */}
        <SectionCard
          title="Phân bổ công việc theo sản phẩm"
          subtitle="Mức độ tập trung & chuyển đổi ngữ cảnh giữa các sản phẩm"
          className="lg:col-span-6"
        >
          <div className="space-y-3">
            {resources.designers.slice(0, 10).map((d) => (
              <div key={d.designer} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 truncate">{d.designer}</span>
                  <span className="text-[11px] text-slate-500">
                    {d.contextProducts} SP · {d.contextSquads} Squad
                  </span>
                </div>
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                  {d.productMix.map((pm, idx) => (
                    <div
                      key={pm.product}
                      style={{ width: `${pm.pct}%` }}
                      title={`${pm.product}: ${pm.count} task (${pm.pct}%)`}
                      className={cn("h-full", mixColors[idx % mixColors.length])}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 text-[10.5px] text-slate-500">
                  {d.productMix.map((pm, idx) => (
                    <span key={pm.product} className="inline-flex items-center gap-1">
                      <span className={cn("h-1.5 w-1.5 rounded-full", mixColors[idx % mixColors.length])} />
                      {pm.product} {pm.pct}%
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>

      {/* Resource Governance Table */}
      <SectionCard
        title="Bảng chỉ số quản trị nguồn lực"
        subtitle="Theo dõi Context Switching, công việc chờ/chặn và áp lực deadline 7 ngày tới"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 font-semibold">Designer</th>
                <th className="py-2 font-semibold text-right">Đang mở</th>
                <th className="py-2 font-semibold text-right">WIP xử lý</th>
                <th className="py-2 font-semibold text-right">Hoàn thành</th>
                <th className="py-2 font-semibold text-right">Đúng hạn</th>
                <th className="py-2 font-semibold text-right">Context Switching</th>
                <th className="py-2 font-semibold text-right">Hạn 7 ngày tới</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {resources.designers.map((d) => (
                <tr key={d.designer} className="hover:bg-slate-50/80">
                  <td className="py-2.5 font-semibold text-slate-900 flex items-center gap-2">
                    <UserAvatar name={d.designer} size="xs" />
                    <span>{d.designer}</span>
                  </td>
                  <td className="py-2.5 text-right tabular-nums font-bold text-slate-900">{d.active}</td>
                  <td className="py-2.5 text-right tabular-nums text-blue-600 font-semibold">{d.working}</td>
                  <td className="py-2.5 text-right tabular-nums text-emerald-600 font-semibold">{d.completed}</td>
                  <td className="py-2.5 text-right tabular-nums">{formatPctVi(d.onTimeRatePct)}</td>
                  <td className="py-2.5 text-right tabular-nums text-slate-600">
                    {d.contextProducts} SP · {d.contextSquads} Squad
                  </td>
                  <td className="py-2.5 text-right tabular-nums">
                    {d.upcoming7dDeadlines > 0 ? (
                      <Badge variant="warning" size="xs">{d.upcoming7dDeadlines} task</Badge>
                    ) : (
                      <span className="text-slate-400">0</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-[11px] text-slate-600 leading-relaxed">
          <strong>Lưu ý quản trị:</strong> Không xếp hạng Designer dựa trên số lượng task hoàn thành (một task UX Review chỉ mất vài giờ, trong khi Tính năng mới có thể mất nhiều tuần). Dữ liệu hiện tại đo được <em>phân bổ khối lượng</em>, chưa đo được chính xác <em>tỷ lệ sử dụng công suất (Resource Utilization)</em> do chưa có trường <code>complexity</code> / <code>effort</code>.
        </div>
      </SectionCard>
    </div>
  )
}

// ─── 6. LEVEL 04: TASK TIMELINE DRILL-DOWN SHEET ─────────────────────────────
export function TaskTimelineDrawer({
  task,
  onClose,
}: {
  task: TaskLifecycleMetrics | null
  onClose: () => void
}) {
  if (typeof document === "undefined") return null

  return createPortal(
    <AnimatePresence>
      {task && (
        <div className="fixed inset-0 z-[9999] flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-950/35 backdrop-blur-[1px]"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={springs.gentle}
            className="relative z-10 flex h-full w-full max-w-[480px] flex-col border-l border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                  Level 04 · Task Lifecycle Timeline
                </p>
                <h3 className="mt-0.5 text-sm sm:text-base font-bold text-slate-900 leading-snug">
                  {task.displayTitle}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {task.product} · {task.squad} · {task.designer || "Chưa phân công"}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
              {/* Risk Flags */}
              {task.riskFlags.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-rose-600">
                    Tín hiệu rủi ro ({task.riskFlags.length})
                  </p>
                  <div className="space-y-1.5">
                    {task.riskFlags.map((rf) => (
                      <div
                        key={rf.code}
                        className="rounded-xl border border-rose-200/80 bg-rose-50/70 px-3 py-2 text-xs text-rose-900"
                      >
                        <span className="font-bold">{rf.label}: </span>
                        <span>{rf.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Key Lifecycle Metrics */}
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
                  <p className="text-[10.5px] text-slate-500">Lead Time</p>
                  <p className="mt-0.5 font-bold text-slate-900 tabular-nums">
                    {formatDaysVi(task.totalLeadDays)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
                  <p className="text-[10.5px] text-slate-500">Chờ PO</p>
                  <p className="mt-0.5 font-bold text-amber-700 tabular-nums">
                    {formatDaysVi(task.poWaitDays)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
                  <p className="text-[10.5px] text-slate-500">Đổi Deadline</p>
                  <p className="mt-0.5 font-bold text-slate-900 tabular-nums">
                    {task.deadlineRevisionCount} lần
                  </p>
                </div>
              </div>

              {/* Links */}
              {(task.request.figma_url || task.request.deliverables?.figma_url) && (
                <a
                  href={task.request.figma_url || task.request.deliverables?.figma_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Mở file Figma</span>
                </a>
              )}

              {/* Chronological Timeline from task_updates[] */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Lịch sử vận hành thực tế ({task.timeline.length} mốc)
                </p>
                <div className="relative space-y-3 pl-4 before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
                  {task.timeline.map((ev) => (
                    <div key={ev.id} className="relative">
                      <span
                        className={cn(
                          "absolute -left-4 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white",
                          ev.isRework
                            ? "bg-rose-500"
                            : ev.isComment
                              ? "bg-slate-300"
                              : "bg-slate-900",
                        )}
                      />
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">
                            {ev.phaseLabel} · {ev.statusLabel}
                          </span>
                          <span className="text-[10.5px] text-slate-400 tabular-nums">
                            {ev.timestampLabel}
                          </span>
                        </div>
                        <p className="text-slate-600 leading-relaxed">{ev.note}</p>
                        <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-slate-400">
                          <span>Bởi {ev.actor} ({ev.role})</span>
                          {ev.isRework && (
                            <Badge variant="destructive" size="xs">Rework</Badge>
                          )}
                          {ev.deadlineChangedTo && (
                            <span className="text-amber-700 font-medium">
                              Deadline: {ev.deadlineChangedTo}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
