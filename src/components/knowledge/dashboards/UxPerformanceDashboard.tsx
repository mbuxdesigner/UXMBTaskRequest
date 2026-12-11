import React, { useEffect, useMemo, useState } from "react"
import { motion } from "framer-motion"
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts"
import {
  Activity,
  CalendarCheck2,
  CheckCircle2,
  Layers,
  RefreshCw,
  Users,
} from "lucide-react"
import { fetchRequests } from "@/api/api"
import { getLocalUXRequests } from "@/services/calendarService"
import { isTaskCompleted, getTaskDeadline, getTaskPlannedDate } from "@/lib/designerPlanner"
import { getRequestDisplayTitle, type UXRequest } from "@/data/mockData"
import { Badge } from "@/components/ui/badge"
import { UserAvatar } from "@/components/common/UserAvatar"
import { springs, staggerContainerVariants, staggerItemVariants } from "@/lib/motion"

const PIE_COLORS = ["#3B82F6", "#10B981", "#F59E0B", "#8B5CF6", "#EC4899", "#64748B"]

export default function UxPerformanceDashboard() {
  const [requests, setRequests] = useState<UXRequest[]>(() => getLocalUXRequests())
  const [loading, setLoading] = useState(false)
  const [selectedProduct, setSelectedProduct] = useState<string>("all")

  useEffect(() => {
    let active = true
    setLoading(true)
    fetchRequests()
      .then((res) => {
        if (active && Array.isArray(res) && res.length > 0) {
          setRequests(res)
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const productOptions = useMemo(() => {
    const set = new Set<string>()
    requests.forEach((r) => {
      const p = String(r.product || r.product_name || "").trim()
      if (p) set.add(p)
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"))
  }, [requests])

  const filteredRequests = useMemo(() => {
    if (selectedProduct === "all") return requests
    return requests.filter((r) => String(r.product || r.product_name || "").trim() === selectedProduct)
  }, [requests, selectedProduct])

  const stats = useMemo(() => {
    const total = filteredRequests.length
    const completed = filteredRequests.filter(isTaskCompleted).length
    const active = total - completed
    const scheduled = filteredRequests.filter((r) => !isTaskCompleted(r) && (getTaskPlannedDate(r) || getTaskDeadline(r))).length
    const scheduledPct = active > 0 ? Math.round((scheduled / active) * 100) : 100
    const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0

    const squadCounts = new Map<string, { squad: string; active: number; completed: number }>()
    const statusCounts = new Map<string, number>()
    const designerMap = new Map<string, { name: string; active: number; completed: number; total: number }>()

    filteredRequests.forEach((r) => {
      const done = isTaskCompleted(r)
      const squad = String(r.squad_name || r.preferred_squad || "Khác").trim() || "Khác"
      const sq = squadCounts.get(squad) || { squad, active: 0, completed: 0 }
      if (done) sq.completed += 1
      else sq.active += 1
      squadCounts.set(squad, sq)

      const st = String(r.status || "Chưa phân loại").trim()
      statusCounts.set(st, (statusCounts.get(st) || 0) + 1)

      const designer = String(r.assigned_designer || r.ux_owner || "Chưa phân công").trim() || "Chưa phân công"
      const dObj = designerMap.get(designer) || { name: designer, active: 0, completed: 0, total: 0 }
      dObj.total += 1
      if (done) dObj.completed += 1
      else dObj.active += 1
      designerMap.set(designer, dObj)
    })

    const squadChart = Array.from(squadCounts.values())
      .sort((a, b) => b.active + b.completed - (a.active + a.completed))
      .slice(0, 8)

    const statusChart = Array.from(statusCounts.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6)

    const designerRows = Array.from(designerMap.values())
      .sort((a, b) => b.active - a.active || b.total - a.total)
      .slice(0, 10)

    return {
      total,
      completed,
      active,
      scheduled,
      scheduledPct,
      completionPct,
      squadChart,
      statusChart,
      designerRows,
    }
  }, [filteredRequests])

  const recentHighlightTasks = useMemo(
    () => filteredRequests.filter((r) => !isTaskCompleted(r)).slice(0, 5),
    [filteredRequests],
  )

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          <span className="font-semibold text-slate-800">Dữ liệu đồng bộ trực tiếp từ Workspace</span>
          {loading && <RefreshCw className="h-3.5 w-3.5 animate-spin text-blue-600" />}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-500">Sản phẩm:</span>
          <select
            value={selectedProduct}
            onChange={(e) => setSelectedProduct(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800 focus:outline-none focus:border-slate-400"
          >
            <option value="all">Tất cả sản phẩm ({requests.length})</option>
            {productOptions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <motion.div
        variants={staggerContainerVariants}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3.5"
      >
        <motion.div
          variants={staggerItemVariants}
          whileHover={{ y: -2 }}
          transition={springs.snappy}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Tổng bài toán</span>
            <Layers className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{stats.total}</div>
          <p className="mt-1 text-[11px] text-slate-500">Toàn bộ yêu cầu ghi nhận</p>
        </motion.div>

        <motion.div
          variants={staggerItemVariants}
          whileHover={{ y: -2 }}
          transition={springs.snappy}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Đang triển khai</span>
            <Activity className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{stats.active}</div>
          <p className="mt-1 text-[11px] text-slate-500">Task chưa hoàn thành</p>
        </motion.div>

        <motion.div
          variants={staggerItemVariants}
          whileHover={{ y: -2 }}
          transition={springs.snappy}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Đã hoàn thành</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">{stats.completed}</span>
            <Badge variant="success" size="xs">{stats.completionPct}%</Badge>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">Tỷ lệ đóng bài toán</p>
        </motion.div>

        <motion.div
          variants={staggerItemVariants}
          whileHover={{ y: -2 }}
          transition={springs.snappy}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Đã có lịch / Hạn</span>
            <CalendarCheck2 className="h-4 w-4 text-violet-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">{stats.scheduled}</span>
            <Badge variant="purple" size="xs">{stats.scheduledPct}%</Badge>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">Trong số task đang làm</p>
        </motion.div>
      </motion.div>

      {/* Charts Grid */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...springs.gentle, delay: 0.08 }}
        className="grid grid-cols-1 lg:grid-cols-12 gap-4"
      >
        <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-2xs">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Phân bổ khối lượng theo Squad</h3>
              <p className="text-xs text-slate-500">Top 8 Squad có số lượng bài toán lớn nhất</p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.squadChart} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="squad" tick={{ fontSize: 11, fill: "#64748B" }} interval={0} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} allowDecimals={false} />
                <RechartsTooltip
                  contentStyle={{ borderRadius: 12, borderColor: "#E2E8F0", fontSize: 12 }}
                />
                <Bar dataKey="active" name="Đang làm" stackId="a" fill="#3B82F6" radius={[0, 0, 4, 4]} />
                <Bar dataKey="completed" name="Hoàn thành" stackId="a" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-2xs">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-slate-900">Cơ cấu trạng thái</h3>
            <p className="text-xs text-slate-500">Phân nhóm theo trạng thái xử lý hiện tại</p>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats.statusChart}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={78}
                  paddingAngle={2}
                >
                  {stats.statusChart.map((entry, idx) => (
                    <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <RechartsTooltip contentStyle={{ borderRadius: 12, borderColor: "#E2E8F0", fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {stats.statusChart.map((s, idx) => (
              <span
                key={s.name}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 border border-slate-200/80 px-2 py-0.5 text-[11px] font-medium text-slate-700"
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }} />
                <span>{s.name}:</span>
                <strong className="tabular-nums">{s.value}</strong>
              </span>
            ))}
          </div>
        </div>
      </motion.div>

      {/* Designer Workload & Highlight */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...springs.gentle, delay: 0.14 }}
        className="grid grid-cols-1 lg:grid-cols-12 gap-4"
      >
        <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-2xs">
          <div className="mb-3 flex items-center gap-2">
            <Users className="h-4 w-4 text-slate-700" />
            <h3 className="text-sm font-bold text-slate-900">Tải trọng theo nhân sự</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 font-semibold">Designer / Owner</th>
                  <th className="py-2 font-semibold text-right">Đang làm</th>
                  <th className="py-2 font-semibold text-right">Hoàn thành</th>
                  <th className="py-2 font-semibold text-right">Tổng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.designerRows.map((row) => (
                  <tr key={row.name} className="hover:bg-slate-50/70">
                    <td className="py-2.5 flex items-center gap-2 font-medium text-slate-800">
                      <UserAvatar name={row.name} size="xs" />
                      <span className="truncate">{row.name}</span>
                    </td>
                    <td className="py-2.5 text-right font-semibold text-blue-600 tabular-nums">{row.active}</td>
                    <td className="py-2.5 text-right font-semibold text-emerald-600 tabular-nums">{row.completed}</td>
                    <td className="py-2.5 text-right font-bold text-slate-900 tabular-nums">{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-2xs">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Bài toán đang triển khai gần đây</h3>
          <div className="divide-y divide-slate-100">
            {recentHighlightTasks.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">Không có bài toán đang mở.</p>
            ) : (
              recentHighlightTasks.map((t) => (
                <div key={t.request_id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">{getRequestDisplayTitle(t)}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {t.squad_name || t.preferred_squad || "Chưa gán Squad"} · {t.assigned_designer || t.ux_owner || "Chưa phân công"}
                    </p>
                  </div>
                  <Badge variant="info" size="xs">{t.status || "Đang làm"}</Badge>
                </div>
              ))
            )}
          </div>
        </div>
      </motion.div>
    </div>
  )
}
