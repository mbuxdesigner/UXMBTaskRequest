import {
  evaluatePoPendingStatus,
  getRequestDisplayTitle,
  type TaskUpdateRecord,
  type UXRequest,
} from "@/data/mockData"
import {
  isExcludedReportDesigner,
  isValidTask,
  parseDateMs,
  resolveTaskDesigner,
  toSafeString,
} from "@/components/dashboard/ai-ops/kpiMetrics"

export type TimeRangeKey =
  | "all"
  | "this_month"
  | "30d"
  | "this_quarter"
  | "90d"
  | "7d"

export type DesignIntelligenceModule =
  | "overview"
  | "demand"
  | "delivery"
  | "workflow"
  | "risk"
  | "resources"

export interface GlobalFilters {
  timeRange: TimeRangeKey
  product: string
  squad: string
  designer: string
}

export type RiskCode =
  | "release_at_risk"
  | "overdue"
  | "deadline_at_risk"
  | "po_sla_breach"
  | "blocked"
  | "stale"
  | "deadline_instability"
  | "unassigned"
  | "scheduling_risk"
  | "long_freeze"

export interface RiskFlag {
  code: RiskCode
  label: string
  severity: "critical" | "high" | "medium"
  detail: string
}

export interface TimelineEventItem {
  id: string
  timestampMs: number
  timestampLabel: string
  actor: string
  role: string
  phaseLabel: string
  statusLabel: string
  note: string
  isComment: boolean
  isRework: boolean
  isReopen: boolean
  deadlineChangedTo?: string
  deliverableLink?: string
}

export interface TaskLifecycleMetrics {
  request: UXRequest
  displayTitle: string
  product: string
  squad: string
  designer: string
  priorityLevel: "Lv1" | "Lv2" | "Lv3" | "Lv4"
  requestTypeGroup: "New" | "Redesign" | "Improve" | "Research" | "Review" | "Other"
  requestTypeLabel: string
  deadlineDriver: string
  submittedMs: number
  completedMs: number | null
  initialDeadlineMs: number
  currentDeadlineMs: number
  plannedWorkMs: number
  releaseDateMs: number
  isCompleted: boolean
  isRejected: boolean
  isFrozen: boolean
  isBlockedOrPending: boolean
  isPoPending: boolean
  isActiveBacklog: boolean
  canonicalPhaseIdx: number // 0..5 for stages, 6 for completed
  canonicalPhaseLabel: string
  phaseDwellDays: number[] // length 6
  currentPhaseDwellDays: number
  totalLeadDays: number
  scheduleWaitDays: number | null
  activeDays: number
  poWaitDays: number
  freezeDays: number
  blockedDays: number
  poReviewRounds: number
  poResponseHours: number[]
  poSlaCompliantRounds: number
  poSlaBreachRounds: number
  activePoWaitHours: number
  reworkCount: number
  reopenCount: number
  deadlineRevisionCount: number
  daysSinceLastRealUpdate: number
  hasUpdateLogs: boolean
  onTimeDesignDelivery: boolean | null
  onTimeE2E: boolean | null
  riskFlags: RiskFlag[]
  riskScore: number
  timeline: TimelineEventItem[]
}

export interface AttentionAlert {
  id: string
  severity: "critical" | "warning" | "info"
  title: string
  description: string
  targetModule: DesignIntelligenceModule
  filterPatch?: Partial<GlobalFilters>
  riskFilter?: RiskCode
}

export interface AdvancedIndexItem {
  id: string
  name: string
  valueLabel: string
  subtitle: string
  tone: "emerald" | "amber" | "rose" | "blue" | "violet"
  sourceNote: string
}

export interface WorkflowStageSummary {
  idx: number
  code: string
  label: string
  activeCount: number
  medianDwellDays: number
  overdueCount: number
  maxDwellDays: number
  isBottleneck: boolean
  squads: string[]
  tasks: TaskLifecycleMetrics[]
}

export interface SquadCollabRow {
  squad: string
  totalTasks: number
  activeTasks: number
  poResponseHoursMedian: number | null
  poSlaCompliancePct: number | null
  avgReviewCycles: number
  reworkRatePct: number
  deadlineRevisionRatePct: number
  onTimeRatePct: number | null
}

export interface DesignerResourceRow {
  designer: string
  active: number
  working: number
  waiting: number
  blocked: number
  completed: number
  onTimeRatePct: number | null
  contextProducts: number
  contextSquads: number
  upcoming7dDeadlines: number
  urgentCount: number
  productMix: Array<{ product: string; count: number; pct: number }>
  tasks: TaskLifecycleMetrics[]
}

export interface ProductScorecard {
  product: string
  total: number
  active: number
  completed: number
  onTimeRatePct: number | null
  overdueCount: number
  riskCount: number
}

export interface DesignIntelligenceResult {
  totalRawCount: number
  filteredCount: number
  timeWindowLabel: string
  filterOptions: {
    products: string[]
    squads: string[]
    designers: string[]
  }
  overview: {
    incomingCount: number
    incomingDeltaPct: number | null
    completedCount: number
    completedDeltaPct: number | null
    activeBacklogCount: number
    overdueCount: number
    onTimeRatePct: number | null
    onTimeNumerator: number
    onTimeDenominator: number
    medianLeadDays: number | null
    leadDeltaDays: number | null
    blockedCount: number
    releaseAtRiskCount: number
    poSlaBreachCount: number
    demandVsDeliverySeries: Array<{
      bucket: string
      incoming: number
      completed: number
    }>
    workflowHealthBuckets: {
      onTrack: number
      watch: number
      overdue: number
    }
    managementAttention: AttentionAlert[]
    advancedIndices: AdvancedIndexItem[]
    productScorecards: ProductScorecard[]
    dataQuality: {
      missingDeadlinePct: number
      unassignedPct: number
      missingLogsPct: number
      rejectedCount: number
      reopenedTaskCount: number
    }
  }
  demand: {
    byProduct: Array<{ name: string; count: number; pct: number }>
    bySquad: Array<{ name: string; count: number }>
    byRequestType: Array<{ name: string; count: number; pct: number }>
    byPriority: Array<{
      level: "Lv1" | "Lv2" | "Lv3" | "Lv4"
      slaLabel: string
      count: number
      pct: number
    }>
    byDeadlineDriver: Array<{ name: string; count: number; pct: number }>
    heatmap: {
      products: string[]
      types: Array<"New" | "Redesign" | "Improve" | "Research" | "Review">
      rows: Array<{
        product: string
        counts: Record<"New" | "Redesign" | "Improve" | "Research" | "Review", number>
        total: number
      }>
      maxCell: number
    }
    demandTrend: Array<{ bucket: string; total: number; urgent: number }>
  }
  delivery: {
    onTimeDesignPct: number | null
    onTimeDesignNum: number
    onTimeDesignDen: number
    onTimeE2EPct: number | null
    onTimeE2ENum: number
    onTimeE2EDen: number
    medianLeadDays: number | null
    medianScheduleWaitDays: number | null
    backlogChange: number
    completionToIncomingRatio: number | null
    deadlineRevisionRatePct: number
    onTimeTrend: Array<{ bucket: string; actualPct: number | null; targetPct: number; sample: number }>
    backlogTrend: Array<{ bucket: string; incoming: number; completed: number; netDelta: number }>
  }
  workflow: {
    stages: WorkflowStageSummary[]
    completedInPeriodCount: number
    bottleneckStage: WorkflowStageSummary | null
    timeSplit: {
      medianTotalDays: number | null
      activePct: number
      poWaitPct: number
      freezePct: number
      blockedPct: number
      activeDays: number
      poWaitDays: number
      freezeDays: number
      blockedDays: number
    }
    squadCollaboration: SquadCollabRow[]
  }
  risk: {
    counts: Record<RiskCode, number> & { atRiskTotal: number }
    watchlist: TaskLifecycleMetrics[]
  }
  resources: {
    designers: DesignerResourceRow[]
  }
}

export const CANONICAL_STAGES = [
  { code: "01", label: "Chờ xác nhận" },
  { code: "02", label: "Define đầu bài" },
  { code: "03", label: "Wireframe" },
  { code: "04", label: "UI Design" },
  { code: "05", label: "Ready to dev" },
  { code: "06", label: "Nghiệm thu UI" },
] as const

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

export function formatDaysVi(val: number | null | undefined): string {
  if (val === null || val === undefined || isNaN(val)) return "—"
  return `${val.toFixed(1).replace(".", ",")} ngày`
}

export function formatHoursVi(val: number | null | undefined): string {
  if (val === null || val === undefined || isNaN(val)) return "—"
  if (val < 1) return `${Math.round(val * 60)}p`
  return `${Math.round(val)}h`
}

export function formatPctVi(val: number | null | undefined): string {
  if (val === null || val === undefined || isNaN(val)) return "—"
  return `${Math.round(val)}%`
}

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

function normalizeStr(v?: string | null): string {
  return toSafeString(v)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
}

function isStatusCompleted(status?: string): boolean {
  const s = normalizeStr(status)
  return s.includes("hoan thanh") || s.includes("completed") || s === "done"
}

function isStatusRejected(status?: string): boolean {
  const s = normalizeStr(status)
  return s.includes("tu choi") || s.includes("rejected")
}

function isStatusFrozen(status?: string): boolean {
  const s = normalizeStr(status)
  return s.includes("freeze") || s.includes("frozen") || s.includes("tam dung")
}

function isStatusPoPending(status?: string): boolean {
  const s = normalizeStr(status)
  return s.includes("po pending") || s.includes("cho po") || s.includes("da gui po")
}

function isStatusBlocked(status?: string): boolean {
  const s = normalizeStr(status)
  if (isStatusFrozen(s) || isStatusCompleted(s) || isStatusRejected(s)) return false
  return s.includes("pending") || s.includes("bi chan") || s.includes("blocked")
}

function normalizeWorkflowPhaseIdx(phase?: string, status?: string): number {
  if (isStatusCompleted(status)) return 6
  const p = normalizeStr(phase)
  const s = normalizeStr(status)
  const combined = `${p} ${s}`

  if (
    p.includes("nghiem thu") ||
    p.includes("uat") ||
    p.includes("review ui") ||
    p.includes("06")
  ) {
    return 5
  }
  if (
    p.includes("ready") ||
    p.includes("ban giao") ||
    p.includes("handoff") ||
    p.includes("da gui po") ||
    p.includes("05")
  ) {
    return 4
  }
  if (
    p.includes("ui design") ||
    p.includes("prototype") ||
    p.includes("04") ||
    s.includes("ui design")
  ) {
    return 3
  }
  if (
    p.includes("wireframe") ||
    p.includes("user flow") ||
    p.includes("flow") ||
    p.includes("03")
  ) {
    return 2
  }
  if (
    p.includes("define") ||
    p.includes("discovery") ||
    p.includes("kham pha") ||
    p.includes("phan loai") ||
    p.includes("02")
  ) {
    return 1
  }
  if (
    combined.includes("cho xac nhan") ||
    combined.includes("cho tiep nhan") ||
    combined.includes("moi tao") ||
    combined.includes("da gui") ||
    combined.includes("01")
  ) {
    return 0
  }
  // Fallback for active tasks without explicit phase string
  if (s.includes("dang thuc hien") || s.includes("dang lam")) return 3
  return 0
}

/**
 * Compute working hours between startMs and endMs (Mon–Fri, 08:30–17:30 => 8h/day, skipping lunch 12:00–13:00).
 */
export function businessHoursBetween(startMs: number, endMs: number): number {
  if (!startMs || !endMs || endMs <= startMs) return 0
  // Fast approximation for very long spans > 120 days
  const diffDays = (endMs - startMs) / DAY_MS
  if (diffDays > 120) {
    return Math.max(0, (diffDays * 5 * 8) / 7)
  }

  let totalHours = 0
  const cur = new Date(startMs)
  cur.setHours(0, 0, 0, 0)
  const endDay = new Date(endMs)
  endDay.setHours(0, 0, 0, 0)

  while (cur.getTime() <= endDay.getTime()) {
    const day = cur.getDay()
    if (day >= 1 && day <= 5) {
      const morningStart = new Date(cur.getTime())
      morningStart.setHours(8, 30, 0, 0)
      const morningEnd = new Date(cur.getTime())
      morningEnd.setHours(12, 0, 0, 0)

      const afternoonStart = new Date(cur.getTime())
      afternoonStart.setHours(13, 0, 0, 0)
      const afternoonEnd = new Date(cur.getTime())
      afternoonEnd.setHours(17, 30, 0, 0)

      const mOverlap = Math.max(
        0,
        Math.min(endMs, morningEnd.getTime()) - Math.max(startMs, morningStart.getTime()),
      )
      const aOverlap = Math.max(
        0,
        Math.min(endMs, afternoonEnd.getTime()) - Math.max(startMs, afternoonStart.getTime()),
      )
      totalHours += (mOverlap + aOverlap) / HOUR_MS
    }
    cur.setDate(cur.getDate() + 1)
  }
  return totalHours
}

function classifyPriority(priority?: string): "Lv1" | "Lv2" | "Lv3" | "Lv4" {
  const p = normalizeStr(priority)
  if (p.includes("lv1") || p.includes("khan cap") || p.includes("urgent") || p.includes("p0") || p.includes("cao nhat")) {
    return "Lv1"
  }
  if (p.includes("lv2") || p.includes("cao") || p.includes("high") || p.includes("p1")) {
    return "Lv2"
  }
  if (p.includes("lv4") || p.includes("thap") || p.includes("low") || p.includes("p3")) {
    return "Lv4"
  }
  return "Lv3"
}

function classifyRequestType(rt?: string): {
  group: "New" | "Redesign" | "Improve" | "Research" | "Review" | "Other"
  label: string
} {
  const raw = toSafeString(rt)
  const s = normalizeStr(raw)
  if (s.includes("research") || s.includes("nghien cuu")) {
    return { group: "Research", label: "UX Research" }
  }
  if (s.includes("review") || s.includes("danh gia")) {
    return { group: "Review", label: "UX Review" }
  }
  if (s.includes("redesign") || s.includes("thiet ke lai") || s.includes("lam lai")) {
    return { group: "Redesign", label: "Thiết kế lại trải nghiệm" }
  }
  if (s.includes("new") || s.includes("tinh nang moi") || s.includes("moi")) {
    return { group: "New", label: "Tính năng mới" }
  }
  if (s.includes("improve") || s.includes("cai thien") || s.includes("toi uu")) {
    return { group: "Improve", label: "Cải thiện trải nghiệm" }
  }
  return { group: "Other", label: raw || "Khác" }
}

function classifyDeadlineDriver(reason?: string): string {
  const s = normalizeStr(reason)
  if (!s) return "Kinh doanh / Sản phẩm"
  if (s.includes("quy dinh") || s.includes("nhnn") || s.includes("phap ly") || s.includes("compliance") || s.includes("tuan thu")) {
    return "Quy định / Tuân thủ"
  }
  if (s.includes("marketing") || s.includes("chien dich") || s.includes("su kien") || s.includes("campaign") || s.includes("pr")) {
    return "Marketing / Chiến dịch"
  }
  if (s.includes("release") || s.includes("sprint") || s.includes("dev") || s.includes("go-live")) {
    return "Lịch Release / Dev"
  }
  return "Kinh doanh / Sản phẩm"
}

function formatShortDate(ms: number): string {
  if (!ms) return "—"
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(ms))
}

function getTimeWindowBounds(
  range: TimeRangeKey,
  nowMs: number,
): {
  startMs: number
  endMs: number
  prevStartMs: number
  prevEndMs: number
  label: string
} {
  const now = new Date(nowMs)
  if (range === "all") {
    return {
      startMs: 0,
      endMs: nowMs,
      prevStartMs: 0,
      prevEndMs: 0,
      label: "Toàn thời gian",
    }
  }
  if (range === "7d") {
    const startMs = nowMs - 7 * DAY_MS
    return {
      startMs,
      endMs: nowMs,
      prevStartMs: startMs - 7 * DAY_MS,
      prevEndMs: startMs,
      label: "7 ngày qua",
    }
  }
  if (range === "30d") {
    const startMs = nowMs - 30 * DAY_MS
    return {
      startMs,
      endMs: nowMs,
      prevStartMs: startMs - 30 * DAY_MS,
      prevEndMs: startMs,
      label: "30 ngày qua",
    }
  }
  if (range === "90d") {
    const startMs = nowMs - 90 * DAY_MS
    return {
      startMs,
      endMs: nowMs,
      prevStartMs: startMs - 90 * DAY_MS,
      prevEndMs: startMs,
      label: "90 ngày qua",
    }
  }
  if (range === "this_quarter") {
    const qStartMonth = Math.floor(now.getMonth() / 3) * 3
    const startMs = new Date(now.getFullYear(), qStartMonth, 1).getTime()
    const prevStartMs = new Date(now.getFullYear(), qStartMonth - 3, 1).getTime()
    return {
      startMs,
      endMs: nowMs,
      prevStartMs,
      prevEndMs: startMs,
      label: "Quý này",
    }
  }
  // this_month
  const startMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  const prevStartMs = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime()
  return {
    startMs,
    endMs: nowMs,
    prevStartMs,
    prevEndMs: startMs,
    label: "Tháng này",
  }
}

function analyzeBaseLifecycle(rawReq: UXRequest, nowMs: number): TaskLifecycleMetrics {
  const req = evaluatePoPendingStatus(rawReq)
  const product = toSafeString(req.product_name || req.product) || "Khác"
  const squad = toSafeString(req.squad_name || req.preferred_squad || req.squad) || "Chưa gán Squad"
  const designer = resolveTaskDesigner(req)
  const priorityLevel = classifyPriority(req.priority)
  const rtInfo = classifyRequestType(req.request_type)
  const deadlineDriver = classifyDeadlineDriver(req.deadline_reason)

  const submittedMs = parseDateMs(req.submitted_at, nowMs) || parseDateMs(req.last_updated, nowMs)
  const lastUpdatedMs = parseDateMs(req.last_updated, nowMs) || submittedMs
  const currentDeadlineMs = parseDateMs(req.design_deadline || req.expected_deadline, nowMs)
  const plannedWorkMs = parseDateMs(req.planned_work_date, nowMs)
  const releaseDateMs = parseDateMs(req.release_date, nowMs)
  const sentToPoMs = parseDateMs(req.sent_to_po_at, nowMs)

  const isRejected = isStatusRejected(req.status)
  const isCompleted = !isRejected && isStatusCompleted(req.status)
  const isFrozen = !isCompleted && !isRejected && isStatusFrozen(req.status)
  const isPoPending = !isCompleted && !isRejected && isStatusPoPending(req.status)
  const isBlockedOrPending =
    !isCompleted && !isRejected && !isFrozen && (isStatusBlocked(req.status) || isPoPending)
  const isActiveBacklog = !isCompleted && !isRejected

  const canonicalPhaseIdx = normalizeWorkflowPhaseIdx(req.current_phase, req.status)
  const canonicalPhaseLabel =
    canonicalPhaseIdx >= 6
      ? "Hoàn thành"
      : `${CANONICAL_STAGES[canonicalPhaseIdx].code} ${CANONICAL_STAGES[canonicalPhaseIdx].label}`

  const updatesRaw = Array.isArray(req.task_updates) ? req.task_updates : []
  const sortedUpdates = [...updatesRaw]
    .map((u) => ({ u, ms: parseDateMs(u.timestamp, nowMs) }))
    .filter((entry) => entry.ms > 0)
    .sort((a, b) => a.ms - b.ms)

  const hasUpdateLogs = sortedUpdates.length > 0
  const phaseDwellMs = [0, 0, 0, 0, 0, 0]
  let activeMs = 0
  let poWaitMs = 0
  let freezeMs = 0
  let blockedMs = 0

  let reworkCount = 0
  let reopenCount = 0
  const deadlineHistoryMs: number[] = []
  let completedMs: number | null = null
  let firstDesignDeliveryMs: number | null = sentToPoMs > 0 ? sentToPoMs : null

  const poResponseHours: number[] = []
  let poSlaCompliantRounds = 0
  let poSlaBreachRounds = 0
  let poReviewRounds = sentToPoMs > 0 ? 1 : 0
  let openPoSentMs: number | null = sentToPoMs > 0 && isPoPending ? sentToPoMs : null

  let prevStateMs = submittedMs || (sortedUpdates[0]?.ms ?? nowMs)
  let prevPhaseIdx = 0
  let prevStatusStr = "Chờ xác nhận"
  let lastRealUpdateMs = submittedMs

  const timeline: TimelineEventItem[] = []
  if (submittedMs > 0) {
    timeline.push({
      id: `sub-${req.request_id}`,
      timestampMs: submittedMs,
      timestampLabel: formatShortDate(submittedMs),
      actor: req.requester_name || req.requester_email || "PO / Business",
      role: "PO",
      phaseLabel: "01 Chờ xác nhận",
      statusLabel: "Tiếp nhận yêu cầu",
      note: req.business_need || req.description || "Khởi tạo bài toán thiết kế trên Portal.",
      isComment: false,
      isRework: false,
      isReopen: false,
    })
  }

  sortedUpdates.forEach(({ u, ms }, idx) => {
    const dt = Math.max(0, ms - prevStateMs)
    if (prevPhaseIdx >= 0 && prevPhaseIdx < 6) {
      phaseDwellMs[prevPhaseIdx] += dt
    }

    if (isStatusFrozen(prevStatusStr)) {
      freezeMs += dt
    } else if (isStatusPoPending(prevStatusStr)) {
      poWaitMs += dt
    } else if (isStatusBlocked(prevStatusStr)) {
      blockedMs += dt
    } else if (!isStatusCompleted(prevStatusStr) && !isStatusRejected(prevStatusStr)) {
      activeMs += dt
    }

    const nextPhaseStr = u.new_phase || u.previous_phase || ""
    const nextStatusStr = u.new_status || u.previous_status || prevStatusStr
    const nextPhaseIdx = normalizeWorkflowPhaseIdx(nextPhaseStr, nextStatusStr)

    const isRework = !u.is_comment && nextPhaseIdx < prevPhaseIdx && prevPhaseIdx < 6
    if (isRework) reworkCount += 1

    const isReopen = isStatusCompleted(prevStatusStr) && !isStatusCompleted(nextStatusStr) && !isStatusRejected(nextStatusStr)
    if (isReopen) reopenCount += 1

    if (!u.is_comment && isStatusCompleted(nextStatusStr)) {
      completedMs = ms
    }

    if (
      firstDesignDeliveryMs === null &&
      (nextPhaseIdx >= 4 || isStatusPoPending(nextStatusStr) || isStatusCompleted(nextStatusStr))
    ) {
      firstDesignDeliveryMs = ms
    }

    // Track PO review rounds
    if (isStatusPoPending(nextStatusStr) && openPoSentMs === null) {
      openPoSentMs = ms
      poReviewRounds += 1
    } else if (openPoSentMs !== null && !isStatusPoPending(nextStatusStr)) {
      const respHrs = businessHoursBetween(openPoSentMs, ms)
      poResponseHours.push(respHrs)
      if (respHrs <= 24) poSlaCompliantRounds += 1
      else poSlaBreachRounds += 1
      openPoSentMs = null
    }

    if (u.design_deadline) {
      const dlMs = parseDateMs(u.design_deadline, nowMs)
      if (dlMs > 0 && deadlineHistoryMs[deadlineHistoryMs.length - 1] !== dlMs) {
        deadlineHistoryMs.push(dlMs)
      }
    }

    if (!u.is_comment) {
      lastRealUpdateMs = Math.max(lastRealUpdateMs, ms)
    }

    timeline.push({
      id: u.id || `upd-${idx}`,
      timestampMs: ms,
      timestampLabel: formatShortDate(ms),
      actor: u.updated_by || designer || "UX Team",
      role: u.author_role || "Designer",
      phaseLabel:
        nextPhaseIdx >= 6
          ? "Hoàn thành"
          : `${CANONICAL_STAGES[nextPhaseIdx].code} ${CANONICAL_STAGES[nextPhaseIdx].label}`,
      statusLabel: nextStatusStr,
      note: u.note || (u.is_comment ? "Bình luận" : "Cập nhật tiến độ"),
      isComment: Boolean(u.is_comment),
      isRework,
      isReopen,
      deadlineChangedTo: u.design_deadline,
      deliverableLink: u.deliverable_link,
    })

    if (!u.is_comment) {
      prevStateMs = ms
      prevPhaseIdx = nextPhaseIdx < 6 ? nextPhaseIdx : prevPhaseIdx
      prevStatusStr = nextStatusStr
    }
  })

  if (isCompleted && completedMs === null) {
    completedMs = lastUpdatedMs || submittedMs || nowMs
  }

  // Tail interval from last transition to completedMs or nowMs
  const tailEndMs = isCompleted && completedMs ? completedMs : nowMs
  const tailDt = Math.max(0, tailEndMs - prevStateMs)
  if (!isCompleted && !isRejected) {
    const tailPhaseIdx = canonicalPhaseIdx < 6 ? canonicalPhaseIdx : 5
    phaseDwellMs[tailPhaseIdx] += tailDt
    if (isFrozen) freezeMs += tailDt
    else if (isPoPending) poWaitMs += tailDt
    else if (isBlockedOrPending) blockedMs += tailDt
    else activeMs += tailDt
  }

  const activePoWaitHours =
    openPoSentMs !== null && isPoPending ? businessHoursBetween(openPoSentMs, nowMs) : 0

  if (currentDeadlineMs > 0 && deadlineHistoryMs[deadlineHistoryMs.length - 1] !== currentDeadlineMs) {
    deadlineHistoryMs.push(currentDeadlineMs)
  }
  const initialDeadlineMs = deadlineHistoryMs[0] || currentDeadlineMs
  const deadlineRevisionCount = Math.max(0, deadlineHistoryMs.length - 1)

  const phaseDwellDays = phaseDwellMs.map((ms) => Number((ms / DAY_MS).toFixed(2)))
  const currentPhaseDwellDays =
    canonicalPhaseIdx >= 0 && canonicalPhaseIdx < 6 ? phaseDwellDays[canonicalPhaseIdx] : 0

  const totalLeadDays =
    submittedMs > 0
      ? Number((Math.max(0, (completedMs ?? nowMs) - submittedMs) / DAY_MS).toFixed(2))
      : 0

  const scheduleWaitDays =
    submittedMs > 0 && plannedWorkMs > 0
      ? Number(((plannedWorkMs - submittedMs) / DAY_MS).toFixed(2))
      : null

  const activeDays = Number((activeMs / DAY_MS).toFixed(2))
  const poWaitDays = Number((poWaitMs / DAY_MS).toFixed(2))
  const freezeDays = Number((freezeMs / DAY_MS).toFixed(2))
  const blockedDays = Number((blockedMs / DAY_MS).toFixed(2))

  const daysSinceLastRealUpdate =
    lastRealUpdateMs > 0 ? Math.max(0, (nowMs - lastRealUpdateMs) / DAY_MS) : 0

  // Design Delivery & E2E On-Time checks (use initial deadline if available for honesty, fallback to current)
  const effectiveDeadlineMs = currentDeadlineMs || initialDeadlineMs
  const onTimeDesignDelivery =
    effectiveDeadlineMs > 0 && firstDesignDeliveryMs !== null
      ? firstDesignDeliveryMs <= effectiveDeadlineMs
      : effectiveDeadlineMs > 0 && isCompleted && completedMs !== null
        ? completedMs <= effectiveDeadlineMs
        : null

  const onTimeE2E =
    isCompleted && completedMs !== null && effectiveDeadlineMs > 0
      ? completedMs <= effectiveDeadlineMs
      : null

  return {
    request: req,
    displayTitle: getRequestDisplayTitle(req),
    product,
    squad,
    designer,
    priorityLevel,
    requestTypeGroup: rtInfo.group,
    requestTypeLabel: rtInfo.label,
    deadlineDriver,
    submittedMs,
    completedMs,
    initialDeadlineMs,
    currentDeadlineMs,
    plannedWorkMs,
    releaseDateMs,
    isCompleted,
    isRejected,
    isFrozen,
    isBlockedOrPending,
    isPoPending,
    isActiveBacklog,
    canonicalPhaseIdx,
    canonicalPhaseLabel,
    phaseDwellDays,
    currentPhaseDwellDays,
    totalLeadDays,
    scheduleWaitDays,
    activeDays,
    poWaitDays,
    freezeDays,
    blockedDays,
    poReviewRounds,
    poResponseHours,
    poSlaCompliantRounds,
    poSlaBreachRounds,
    activePoWaitHours,
    reworkCount,
    reopenCount,
    deadlineRevisionCount,
    daysSinceLastRealUpdate,
    hasUpdateLogs,
    onTimeDesignDelivery,
    onTimeE2E,
    riskFlags: [],
    riskScore: 0,
    timeline,
  }
}

function evaluateTaskRisks(
  task: TaskLifecycleMetrics,
  remainingMedianByTypePhase: Map<string, number>,
  nowMs: number,
): TaskLifecycleMetrics {
  if (!task.isActiveBacklog) return task

  const flags: RiskFlag[] = []
  let score = 0

  const dl = task.currentDeadlineMs
  const isOverdue = dl > 0 && dl < nowMs
  const hoursToDeadline = dl > 0 ? (dl - nowMs) / HOUR_MS : Infinity
  const daysToRelease = task.releaseDateMs > 0 ? (task.releaseDateMs - nowMs) / DAY_MS : Infinity

  // 1. Release at Risk
  if (
    task.releaseDateMs > 0 &&
    daysToRelease <= 7 &&
    task.canonicalPhaseIdx < 4 &&
    (isOverdue || hoursToDeadline <= 48 || daysToRelease <= 3)
  ) {
    flags.push({
      code: "release_at_risk",
      label: "Release có rủi ro",
      severity: "critical",
      detail:
        daysToRelease < 0
          ? `Quá ngày Release ${Math.abs(Math.round(daysToRelease))} ngày, thiết kế đang ở ${task.canonicalPhaseLabel}`
          : `Còn ${Math.max(0, Math.round(daysToRelease))} ngày tới Release, thiết kế mới ở ${task.canonicalPhaseLabel}`,
    })
    score += 40
  }

  // 2. Overdue
  if (isOverdue) {
    const lateDays = Math.max(1, Math.round((nowMs - dl) / DAY_MS))
    flags.push({
      code: "overdue",
      label: "Quá hạn thiết kế",
      severity: "critical",
      detail: `Trễ deadline thiết kế ${lateDays} ngày (${formatShortDate(dl)})`,
    })
    score += 35
  }

  // 3. Deadline at Risk (historical remaining phase benchmark vs time left)
  if (!isOverdue && dl > 0) {
    const benchmarkDays =
      remainingMedianByTypePhase.get(`${task.requestTypeGroup}:${task.canonicalPhaseIdx}`) ??
      Math.max(1, (4 - Math.min(4, task.canonicalPhaseIdx)) * 1.5)
    const remainingDays = (dl - nowMs) / DAY_MS
    if (remainingDays <= 2 || remainingDays < benchmarkDays) {
      flags.push({
        code: "deadline_at_risk",
        label: "Sắp đến deadline",
        severity: "high",
        detail: `Còn ${Math.max(0, Math.round(remainingDays * 24))}h trước hạn trong khi các khâu còn lại thường cần ~${benchmarkDays.toFixed(1).replace(".", ",")} ngày`,
      })
      score += 24
    }
  }

  // 4. PO SLA Breach (>24 working hours)
  if (task.isPoPending && task.activePoWaitHours >= 24) {
    flags.push({
      code: "po_sla_breach",
      label: "PO quá SLA",
      severity: "high",
      detail: `Đang chờ PO phản hồi ${Math.round(task.activePoWaitHours)}h làm việc (SLA 24h)`,
    })
    score += 22
  }

  // 5. Blocked
  if (task.isBlockedOrPending && !task.isPoPending) {
    flags.push({
      code: "blocked",
      label: "Đang bị chặn",
      severity: "high",
      detail: task.request.pending_reason || "Task đang ở trạng thái Pending / Bị chặn",
    })
    score += 20
  }

  // 6. Stale (> 3 days no substantive update)
  if (!task.isFrozen && task.daysSinceLastRealUpdate > 3) {
    flags.push({
      code: "stale",
      label: "Không cập nhật > 3 ngày",
      severity: "medium",
      detail: `Chưa có cập nhật tiến độ thực chất trong ${Math.round(task.daysSinceLastRealUpdate)} ngày`,
    })
    score += 12
  }

  // 7. Deadline Instability (>= 2 revisions)
  if (task.deadlineRevisionCount >= 2) {
    flags.push({
      code: "deadline_instability",
      label: "Đổi deadline nhiều lần",
      severity: "medium",
      detail: `Đã điều chỉnh deadline ${task.deadlineRevisionCount} lần`,
    })
    score += 10
  }

  // 8. Unassigned
  if (!task.designer) {
    flags.push({
      code: "unassigned",
      label: "Chưa phân công",
      severity: "medium",
      detail: "Chưa gán Designer phụ trách",
    })
    score += 14
  }

  // 9. Scheduling Risk (planned_work_date >= design_deadline)
  if (task.plannedWorkMs > 0 && dl > 0 && task.plannedWorkMs >= dl) {
    flags.push({
      code: "scheduling_risk",
      label: "Rủi ro lịch làm",
      severity: "high",
      detail: "Ngày dự kiến bắt đầu bằng hoặc muộn hơn deadline cam kết",
    })
    score += 18
  }

  // 10. Long-term Freeze (> 7 days)
  if (task.isFrozen && task.freezeDays >= 7) {
    flags.push({
      code: "long_freeze",
      label: "Freeze kéo dài",
      severity: "medium",
      detail: `Đang tạm dừng ${Math.round(task.freezeDays)} ngày`,
    })
    score += 9
  }

  return {
    ...task,
    riskFlags: flags,
    riskScore: score,
  }
}

export function computeDesignIntelligence(
  rawRequests: UXRequest[],
  filters: GlobalFilters,
  nowMs: number = Date.now(),
): DesignIntelligenceResult {
  const validRaw = (Array.isArray(rawRequests) ? rawRequests : []).filter(
    (r) => isValidTask(r) && !r.is_test,
  )

  const baseTasks = validRaw.map((r) => analyzeBaseLifecycle(r, nowMs))

  // Compute historical remaining-phase benchmarks from completed tasks
  const remainingSamples = new Map<string, number[]>()
  baseTasks.forEach((t) => {
    if (!t.isCompleted) return
    for (let stageIdx = 0; stageIdx < 5; stageIdx++) {
      let rem = 0
      for (let j = stageIdx; j < 5; j++) rem += t.phaseDwellDays[j]
      if (rem > 0) {
        const key = `${t.requestTypeGroup}:${stageIdx}`
        const arr = remainingSamples.get(key) || []
        arr.push(rem)
        remainingSamples.set(key, arr)
      }
    }
  })
  const remainingMedianByTypePhase = new Map<string, number>()
  remainingSamples.forEach((arr, key) => {
    const med = median(arr)
    if (med !== null) remainingMedianByTypePhase.set(key, med)
  })

  const allEvaluated = baseTasks.map((t) =>
    evaluateTaskRisks(t, remainingMedianByTypePhase, nowMs),
  )

  // Global filter option lists (from full dataset, excluding lead.cuong)
  const productSet = new Set<string>()
  const squadSet = new Set<string>()
  const designerSet = new Set<string>()
  allEvaluated.forEach((t) => {
    if (t.product) productSet.add(t.product)
    if (t.squad) squadSet.add(t.squad)
    if (t.designer && !isExcludedReportDesigner(t.designer)) designerSet.add(t.designer)
  })

  const filterOptions = {
    products: Array.from(productSet).sort((a, b) => a.localeCompare(b, "vi")),
    squads: Array.from(squadSet).sort((a, b) => a.localeCompare(b, "vi")),
    designers: Array.from(designerSet).sort((a, b) => a.localeCompare(b, "vi")),
  }

  // Apply Product, Squad, Designer context filters
  const scopedTasks = allEvaluated.filter((t) => {
    if (filters.product !== "all" && t.product !== filters.product) return false
    if (filters.squad !== "all" && t.squad !== filters.squad) return false
    if (filters.designer !== "all" && t.designer !== filters.designer) return false
    return true
  })

  const bounds = getTimeWindowBounds(filters.timeRange, nowMs)
  const inPeriod = (ms: number | null) =>
    Boolean(ms && ms >= bounds.startMs && ms <= bounds.endMs)
  const inPrevPeriod = (ms: number | null) =>
    Boolean(
      bounds.prevEndMs > 0 &&
        ms &&
        ms >= bounds.prevStartMs &&
        ms < bounds.prevEndMs,
    )

  const incomingTasks =
    filters.timeRange === "all"
      ? scopedTasks
      : scopedTasks.filter((t) => inPeriod(t.submittedMs))

  const completedTasks =
    filters.timeRange === "all"
      ? scopedTasks.filter((t) => t.isCompleted)
      : scopedTasks.filter((t) => t.isCompleted && inPeriod(t.completedMs))

  const prevIncomingTasks =
    bounds.prevEndMs > 0 ? scopedTasks.filter((t) => inPrevPeriod(t.submittedMs)) : []
  const prevCompletedTasks =
    bounds.prevEndMs > 0
      ? scopedTasks.filter((t) => t.isCompleted && inPrevPeriod(t.completedMs))
      : []

  const activeBacklogTasks = scopedTasks.filter((t) => t.isActiveBacklog)
  const overdueTasks = activeBacklogTasks.filter((t) =>
    t.riskFlags.some((f) => f.code === "overdue"),
  )
  const blockedTasks = activeBacklogTasks.filter(
    (t) => t.isBlockedOrPending || t.isFrozen,
  )
  const releaseRiskTasks = activeBacklogTasks.filter((t) =>
    t.riskFlags.some((f) => f.code === "release_at_risk"),
  )
  const poSlaBreachTasks = activeBacklogTasks.filter((t) =>
    t.riskFlags.some((f) => f.code === "po_sla_breach"),
  )

  const incomingDeltaPct =
    prevIncomingTasks.length > 0
      ? Math.round(
          ((incomingTasks.length - prevIncomingTasks.length) / prevIncomingTasks.length) *
            100,
        )
      : null
  const completedDeltaPct =
    prevCompletedTasks.length > 0
      ? Math.round(
          ((completedTasks.length - prevCompletedTasks.length) / prevCompletedTasks.length) *
            100,
        )
      : null

  // On-time rate in period (tasks due or completed in period with a known deadline)
  const deliveryDuePool = scopedTasks.filter((t) => {
    if (t.isRejected) return false
    const hasDl = t.currentDeadlineMs > 0
    if (!hasDl) return false
    if (filters.timeRange === "all") return t.isCompleted || t.currentDeadlineMs <= nowMs
    return inPeriod(t.currentDeadlineMs) || inPeriod(t.completedMs)
  })
  const onTimeDesignDen = deliveryDuePool.filter((t) => t.onTimeDesignDelivery !== null).length
  const onTimeDesignNum = deliveryDuePool.filter((t) => t.onTimeDesignDelivery === true).length
  const onTimeRatePct =
    onTimeDesignDen > 0 ? Math.round((onTimeDesignNum / onTimeDesignDen) * 100) : null

  const e2ePool = completedTasks.filter((t) => t.onTimeE2E !== null)
  const onTimeE2EDen = e2ePool.length
  const onTimeE2ENum = e2ePool.filter((t) => t.onTimeE2E === true).length
  const onTimeE2EPct = onTimeE2EDen > 0 ? Math.round((onTimeE2ENum / onTimeE2EDen) * 100) : null

  const leadSamples = completedTasks.map((t) => t.totalLeadDays).filter((d) => d > 0)
  const prevLeadSamples = prevCompletedTasks.map((t) => t.totalLeadDays).filter((d) => d > 0)
  const medianLeadDays = median(leadSamples)
  const prevMedianLeadDays = median(prevLeadSamples)
  const leadDeltaDays =
    medianLeadDays !== null && prevMedianLeadDays !== null
      ? Number((medianLeadDays - prevMedianLeadDays).toFixed(1))
      : null

  // Demand vs Delivery time series (4 weekly buckets for <=31d, or monthly buckets)
  const demandVsDeliverySeries: Array<{ bucket: string; incoming: number; completed: number }> = []
  const backlogTrend: Array<{ bucket: string; incoming: number; completed: number; netDelta: number }> = []
  const onTimeTrend: Array<{ bucket: string; actualPct: number | null; targetPct: number; sample: number }> = []

  const useWeekly =
    filters.timeRange === "7d" ||
    filters.timeRange === "30d" ||
    filters.timeRange === "this_month"

  if (useWeekly) {
    const start = bounds.startMs || nowMs - 28 * DAY_MS
    const span = Math.max(7 * DAY_MS, nowMs - start)
    const bucketCount = 4
    const step = span / bucketCount
    for (let i = 0; i < bucketCount; i++) {
      const bStart = start + i * step
      const bEnd = i === bucketCount - 1 ? nowMs + 1 : start + (i + 1) * step
      const inc = scopedTasks.filter((t) => t.submittedMs >= bStart && t.submittedMs < bEnd).length
      const compList = scopedTasks.filter(
        (t) => t.isCompleted && t.completedMs && t.completedMs >= bStart && t.completedMs < bEnd,
      )
      const dueInB = compList.filter((t) => t.onTimeDesignDelivery !== null)
      const onTimePct =
        dueInB.length > 0
          ? Math.round(
              (dueInB.filter((t) => t.onTimeDesignDelivery === true).length / dueInB.length) * 100,
            )
          : null
      const label = `Tuần ${i + 1}`
      demandVsDeliverySeries.push({ bucket: label, incoming: inc, completed: compList.length })
      backlogTrend.push({
        bucket: label,
        incoming: inc,
        completed: compList.length,
        netDelta: inc - compList.length,
      })
      onTimeTrend.push({ bucket: label, actualPct: onTimePct, targetPct: 90, sample: dueInB.length })
    }
  } else {
    const monthCount = 6
    const base = new Date(nowMs)
    for (let i = monthCount - 1; i >= 0; i--) {
      const mStart = new Date(base.getFullYear(), base.getMonth() - i, 1).getTime()
      const mEnd = new Date(base.getFullYear(), base.getMonth() - i + 1, 1).getTime()
      const mLabel = `T${new Date(mStart).getMonth() + 1}`
      const inc = scopedTasks.filter((t) => t.submittedMs >= mStart && t.submittedMs < mEnd).length
      const compList = scopedTasks.filter(
        (t) => t.isCompleted && t.completedMs && t.completedMs >= mStart && t.completedMs < mEnd,
      )
      const dueInM = compList.filter((t) => t.onTimeDesignDelivery !== null)
      const onTimePct =
        dueInM.length > 0
          ? Math.round(
              (dueInM.filter((t) => t.onTimeDesignDelivery === true).length / dueInM.length) * 100,
            )
          : null
      demandVsDeliverySeries.push({ bucket: mLabel, incoming: inc, completed: compList.length })
      backlogTrend.push({
        bucket: mLabel,
        incoming: inc,
        completed: compList.length,
        netDelta: inc - compList.length,
      })
      onTimeTrend.push({ bucket: mLabel, actualPct: onTimePct, targetPct: 90, sample: dueInM.length })
    }
  }

  // Workflow health buckets on active backlog
  let whOverdue = 0
  let whWatch = 0
  let whOnTrack = 0
  activeBacklogTasks.forEach((t) => {
    if (t.riskFlags.some((f) => f.code === "overdue")) whOverdue += 1
    else if (t.riskFlags.length > 0) whWatch += 1
    else whOnTrack += 1
  })

  // Workflow 6 stages
  const stages: WorkflowStageSummary[] = CANONICAL_STAGES.map((st, idx) => {
    const stageActive = activeBacklogTasks.filter((t) => t.canonicalPhaseIdx === idx)
    const dwellSamples = scopedTasks
      .map((t) => t.phaseDwellDays[idx])
      .filter((d) => d > 0)
    const medDwell = median(dwellSamples) ?? 0
    const maxDwell = dwellSamples.length > 0 ? Math.max(...dwellSamples) : 0
    const stageOverdue = stageActive.filter((t) =>
      t.riskFlags.some((f) => f.code === "overdue"),
    ).length
    const squadList = Array.from(new Set(stageActive.map((t) => t.squad))).slice(0, 6)
    return {
      idx,
      code: st.code,
      label: st.label,
      activeCount: stageActive.length,
      medianDwellDays: Number(medDwell.toFixed(1)),
      overdueCount: stageOverdue,
      maxDwellDays: Number(maxDwell.toFixed(1)),
      isBottleneck: false,
      squads: squadList,
      tasks: stageActive.sort((a, b) => b.currentPhaseDwellDays - a.currentPhaseDwellDays),
    }
  })

  // Identify single biggest bottleneck stage by median dwell (with activeCount > 0)
  const bottleneckCandidate = [...stages]
    .filter((s) => s.activeCount > 0 || s.medianDwellDays > 0)
    .sort((a, b) => b.medianDwellDays - a.medianDwellDays || b.activeCount - a.activeCount)[0]
  if (bottleneckCandidate) {
    stages[bottleneckCandidate.idx].isBottleneck = true
  }

  // Time split (active vs PO wait vs freeze vs blocked) across period tasks
  const splitPool = completedTasks.length > 0 ? completedTasks : scopedTasks.filter((t) => t.totalLeadDays > 0)
  const avgActive =
    splitPool.length > 0
      ? splitPool.reduce((sum, t) => sum + t.activeDays, 0) / splitPool.length
      : 0
  const avgPo =
    splitPool.length > 0
      ? splitPool.reduce((sum, t) => sum + t.poWaitDays, 0) / splitPool.length
      : 0
  const avgFreeze =
    splitPool.length > 0
      ? splitPool.reduce((sum, t) => sum + t.freezeDays, 0) / splitPool.length
      : 0
  const avgBlocked =
    splitPool.length > 0
      ? splitPool.reduce((sum, t) => sum + t.blockedDays, 0) / splitPool.length
      : 0
  const splitSum = avgActive + avgPo + avgFreeze + avgBlocked
  const activePct = splitSum > 0 ? Math.round((avgActive / splitSum) * 100) : 100
  const poWaitPct = splitSum > 0 ? Math.round((avgPo / splitSum) * 100) : 0
  const freezePct = splitSum > 0 ? Math.round((avgFreeze / splitSum) * 100) : 0
  const blockedPct = splitSum > 0 ? Math.max(0, 100 - activePct - poWaitPct - freezePct) : 0

  // Management Attention (data-driven automated executive insights)
  const managementAttention: AttentionAlert[] = []
  if (incomingTasks.length > completedTasks.length && incomingTasks.length > 0) {
    managementAttention.push({
      id: "att-demand-pressure",
      severity: "warning",
      title: "Nhu cầu tăng nhanh hơn khả năng hoàn thành",
      description: `${incomingTasks.length} yêu cầu mới so với ${completedTasks.length} task hoàn thành trong kỳ (${bounds.label}).`,
      targetModule: "delivery",
    })
  }
  if (releaseRiskTasks.length > 0) {
    managementAttention.push({
      id: "att-release-risk",
      severity: "critical",
      title: `${releaseRiskTasks.length} task có nguy cơ ảnh hưởng kế hoạch Release`,
      description: "Deadline thiết kế trễ hoặc gấp trong khi ngày Release đang đến gần.",
      targetModule: "risk",
      riskFilter: "release_at_risk",
    })
  }
  if (poSlaBreachTasks.length > 0) {
    managementAttention.push({
      id: "att-po-sla",
      severity: "warning",
      title: "PO Review cần được rà soát",
      description: `${poSlaBreachTasks.length} task đang chờ PO phản hồi quá SLA 24h làm việc.`,
      targetModule: "workflow",
    })
  }
  if (overdueTasks.length > 0) {
    managementAttention.push({
      id: "att-overdue",
      severity: "critical",
      title: `${overdueTasks.length} task đang quá hạn thiết kế`,
      description: "Cần rà soát lại ưu tiên phân bổ hoặc điều chỉnh phạm vi bàn giao.",
      targetModule: "risk",
      riskFilter: "overdue",
    })
  }
  if (bottleneckCandidate && bottleneckCandidate.medianDwellDays >= 2) {
    managementAttention.push({
      id: "att-bottleneck",
      severity: "info",
      title: `Điểm nghẽn tập trung ở khâu ${bottleneckCandidate.label}`,
      description: `Thời gian lưu trung vị ${formatDaysVi(bottleneckCandidate.medianDwellDays)} (${bottleneckCandidate.activeCount} task đang mở).`,
      targetModule: "workflow",
    })
  }

  // 6 Advanced Indices
  const demandPressureRatio =
    completedTasks.length > 0 ? incomingTasks.length / completedTasks.length : null
  const urgentTasksCount = incomingTasks.filter(
    (t) => t.priorityLevel === "Lv1" || t.priorityLevel === "Lv2",
  ).length
  const urgencyPct =
    incomingTasks.length > 0 ? Math.round((urgentTasksCount / incomingTasks.length) * 100) : 0
  const stableDeadlinesCount = scopedTasks.filter(
    (t) => !t.isRejected && t.deadlineRevisionCount === 0,
  ).length
  const planningReliabilityPct =
    scopedTasks.length > 0 ? Math.round((stableDeadlinesCount / scopedTasks.length) * 100) : 100
  const reworkTaskCount = scopedTasks.filter((t) => t.reworkCount > 0).length
  const reworkRatePct =
    scopedTasks.length > 0 ? Math.round((reworkTaskCount / scopedTasks.length) * 100) : 0
  const allPoResp = scopedTasks.flatMap((t) => t.poResponseHours)
  const medianPoRespHours = median(allPoResp)

  const advancedIndices: AdvancedIndexItem[] = [
    {
      id: "demand-pressure",
      name: "Demand Pressure",
      valueLabel: demandPressureRatio !== null ? `${demandPressureRatio.toFixed(2).replace(".", ",")}x` : "—",
      subtitle: "Tỷ lệ yêu cầu mới / hoàn thành",
      tone:
        demandPressureRatio === null
          ? "blue"
          : demandPressureRatio > 1.2
            ? "rose"
            : demandPressureRatio > 1.0
              ? "amber"
              : "emerald",
      sourceNote: "submitted_at, task_updates",
    },
    {
      id: "urgency-pressure",
      name: "Urgency Pressure",
      valueLabel: `${urgencyPct}%`,
      subtitle: "Tỷ trọng yêu cầu Lv1–Lv2 khẩn cấp",
      tone: urgencyPct >= 40 ? "rose" : urgencyPct >= 25 ? "amber" : "emerald",
      sourceNote: "priority, submitted_at",
    },
    {
      id: "process-efficiency",
      name: "Process Efficiency",
      valueLabel: `${activePct}%`,
      subtitle: "Thời gian xử lý / tổng vòng đời",
      tone: activePct >= 60 ? "emerald" : activePct >= 40 ? "amber" : "rose",
      sourceNote: "task_updates[]",
    },
    {
      id: "planning-reliability",
      name: "Planning Reliability",
      valueLabel: `${planningReliabilityPct}%`,
      subtitle: "Tỷ lệ task giữ nguyên deadline gốc",
      tone: planningReliabilityPct >= 80 ? "emerald" : planningReliabilityPct >= 60 ? "amber" : "rose",
      sourceNote: "design_deadline, task_updates",
    },
    {
      id: "rework-rate",
      name: "Rework Rate",
      valueLabel: `${reworkRatePct}%`,
      subtitle: "Tỷ lệ task phải quay lại khâu trước",
      tone: reworkRatePct <= 10 ? "emerald" : reworkRatePct <= 25 ? "amber" : "rose",
      sourceNote: "previous_phase → new_phase",
    },
    {
      id: "collab-delay",
      name: "Collaboration Delay",
      valueLabel: formatHoursVi(medianPoRespHours),
      subtitle: "Thời gian phản hồi PO trung vị",
      tone:
        medianPoRespHours === null
          ? "blue"
          : medianPoRespHours <= 24
            ? "emerald"
            : medianPoRespHours <= 36
              ? "amber"
              : "rose",
      sourceNote: "sent_to_po_at, task_updates",
    },
  ]

  // Product scorecards (Level 02 drill-down)
  const productMap = new Map<string, TaskLifecycleMetrics[]>()
  scopedTasks.forEach((t) => {
    const arr = productMap.get(t.product) || []
    arr.push(t)
    productMap.set(t.product, arr)
  })
  const productScorecards: ProductScorecard[] = Array.from(productMap.entries())
    .map(([product, list]) => {
      const due = list.filter((t) => t.onTimeDesignDelivery !== null)
      const onTime =
        due.length > 0
          ? Math.round(
              (due.filter((t) => t.onTimeDesignDelivery === true).length / due.length) * 100,
            )
          : null
      return {
        product,
        total: list.length,
        active: list.filter((t) => t.isActiveBacklog).length,
        completed: list.filter((t) => t.isCompleted).length,
        onTimeRatePct: onTime,
        overdueCount: list.filter((t) => t.riskFlags.some((f) => f.code === "overdue")).length,
        riskCount: list.filter((t) => t.isActiveBacklog && t.riskFlags.length > 0).length,
      }
    })
    .sort((a, b) => b.total - a.total)

  // Data Quality metrics
  const openAndDone = scopedTasks.filter((t) => !t.isRejected)
  const missingDeadlinePct =
    openAndDone.length > 0
      ? Math.round((openAndDone.filter((t) => !t.currentDeadlineMs).length / openAndDone.length) * 100)
      : 0
  const unassignedPct =
    openAndDone.length > 0
      ? Math.round((openAndDone.filter((t) => !t.designer).length / openAndDone.length) * 100)
      : 0
  const missingLogsPct =
    openAndDone.length > 0
      ? Math.round((openAndDone.filter((t) => !t.hasUpdateLogs).length / openAndDone.length) * 100)
      : 0
  const rejectedCount = scopedTasks.filter((t) => t.isRejected).length
  const reopenedTaskCount = scopedTasks.filter((t) => t.reopenCount > 0).length

  // ─── DEMAND INTELLIGENCE ───────────────────────────────────────────────────
  const demandSource = incomingTasks.length > 0 ? incomingTasks : scopedTasks
  const countBy = (fn: (t: TaskLifecycleMetrics) => string) => {
    const map = new Map<string, number>()
    demandSource.forEach((t) => {
      const k = fn(t)
      map.set(k, (map.get(k) || 0) + 1)
    })
    return Array.from(map.entries())
      .map(([name, count]) => ({
        name,
        count,
        pct: demandSource.length > 0 ? Math.round((count / demandSource.length) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count)
  }

  const byProduct = countBy((t) => t.product)
  const bySquad = countBy((t) => t.squad).slice(0, 12)
  const byRequestType = countBy((t) => t.requestTypeLabel)
  const byDeadlineDriver = countBy((t) => t.deadlineDriver)

  const priorityOrder: Array<{ level: "Lv1" | "Lv2" | "Lv3" | "Lv4"; slaLabel: string }> = [
    { level: "Lv1", slaLabel: "24h" },
    { level: "Lv2", slaLabel: "72h" },
    { level: "Lv3", slaLabel: "120h" },
    { level: "Lv4", slaLabel: "240h" },
  ]
  const byPriority = priorityOrder.map((p) => {
    const count = demandSource.filter((t) => t.priorityLevel === p.level).length
    return {
      ...p,
      count,
      pct: demandSource.length > 0 ? Math.round((count / demandSource.length) * 100) : 0,
    }
  })

  // Product × Request Type Heatmap
  const heatmapTypes: Array<"New" | "Redesign" | "Improve" | "Research" | "Review"> = [
    "New",
    "Redesign",
    "Improve",
    "Research",
    "Review",
  ]
  const topProducts = byProduct.slice(0, 8).map((p) => p.name)
  let maxCell = 0
  const heatmapRows = topProducts.map((prod) => {
    const counts: Record<"New" | "Redesign" | "Improve" | "Research" | "Review", number> = {
      New: 0,
      Redesign: 0,
      Improve: 0,
      Research: 0,
      Review: 0,
    }
    let total = 0
    demandSource
      .filter((t) => t.product === prod)
      .forEach((t) => {
        if (t.requestTypeGroup !== "Other") {
          counts[t.requestTypeGroup] += 1
          total += 1
          if (counts[t.requestTypeGroup] > maxCell) maxCell = counts[t.requestTypeGroup]
        }
      })
    return { product: prod, counts, total }
  })

  const demandTrend = demandVsDeliverySeries.map((d) => ({
    bucket: d.bucket,
    total: d.incoming,
    urgent: Math.round(d.incoming * (urgencyPct / 100)),
  }))

  // ─── DELIVERY METRICS ──────────────────────────────────────────────────────
  const schedSamples = scopedTasks
    .map((t) => t.scheduleWaitDays)
    .filter((d): d is number => d !== null && d >= 0)
  const medianScheduleWaitDays = median(schedSamples)
  const deadlineRevisedCount = scopedTasks.filter((t) => t.deadlineRevisionCount > 0).length
  const deadlineRevisionRatePct =
    scopedTasks.length > 0 ? Math.round((deadlineRevisedCount / scopedTasks.length) * 100) : 0
  const completionToIncomingRatio =
    incomingTasks.length > 0
      ? Number((completedTasks.length / incomingTasks.length).toFixed(2))
      : null

  // ─── SQUAD COLLABORATION ───────────────────────────────────────────────────
  const squadMap = new Map<string, TaskLifecycleMetrics[]>()
  scopedTasks.forEach((t) => {
    const arr = squadMap.get(t.squad) || []
    arr.push(t)
    squadMap.set(t.squad, arr)
  })
  const squadCollaboration: SquadCollabRow[] = Array.from(squadMap.entries())
    .map(([squad, list]) => {
      const respHrs = list.flatMap((t) => t.poResponseHours)
      const compliant = list.reduce((s, t) => s + t.poSlaCompliantRounds, 0)
      const totalRounds = list.reduce(
        (s, t) => s + t.poSlaCompliantRounds + t.poSlaBreachRounds,
        0,
      )
      const poRoundsList = list.filter((t) => t.poReviewRounds > 0).map((t) => t.poReviewRounds)
      const avgCycles =
        poRoundsList.length > 0
          ? Number(
              (poRoundsList.reduce((s, v) => s + v, 0) / poRoundsList.length).toFixed(1),
            )
          : 1.0
      const due = list.filter((t) => t.onTimeDesignDelivery !== null)
      const onTime =
        due.length > 0
          ? Math.round(
              (due.filter((t) => t.onTimeDesignDelivery === true).length / due.length) * 100,
            )
          : null
      return {
        squad,
        totalTasks: list.length,
        activeTasks: list.filter((t) => t.isActiveBacklog).length,
        poResponseHoursMedian: median(respHrs),
        poSlaCompliancePct: totalRounds > 0 ? Math.round((compliant / totalRounds) * 100) : null,
        avgReviewCycles: avgCycles,
        reworkRatePct:
          list.length > 0
            ? Math.round((list.filter((t) => t.reworkCount > 0).length / list.length) * 100)
            : 0,
        deadlineRevisionRatePct:
          list.length > 0
            ? Math.round(
                (list.filter((t) => t.deadlineRevisionCount > 0).length / list.length) * 100,
              )
            : 0,
        onTimeRatePct: onTime,
      }
    })
    .sort((a, b) => b.totalTasks - a.totalTasks)

  // ─── RISK CENTER ───────────────────────────────────────────────────────────
  const riskCounts: Record<RiskCode, number> & { atRiskTotal: number } = {
    release_at_risk: 0,
    overdue: 0,
    deadline_at_risk: 0,
    po_sla_breach: 0,
    blocked: 0,
    stale: 0,
    deadline_instability: 0,
    unassigned: 0,
    scheduling_risk: 0,
    long_freeze: 0,
    atRiskTotal: 0,
  }
  const watchlist = activeBacklogTasks
    .filter((t) => t.riskFlags.length > 0)
    .sort((a, b) => b.riskScore - a.riskScore)

  watchlist.forEach((t) => {
    riskCounts.atRiskTotal += 1
    t.riskFlags.forEach((f) => {
      riskCounts[f.code] += 1
    })
  })

  // ─── RESOURCE ALLOCATION ───────────────────────────────────────────────────
  const designerMap = new Map<string, TaskLifecycleMetrics[]>()
  scopedTasks.forEach((t) => {
    const key = t.designer || "Chưa phân công"
    if (isExcludedReportDesigner(key)) return
    const arr = designerMap.get(key) || []
    arr.push(t)
    designerMap.set(key, arr)
  })
  const resourcesDesigners: DesignerResourceRow[] = Array.from(designerMap.entries())
    .map(([designer, list]) => {
      const activeList = list.filter((t) => t.isActiveBacklog)
      const blocked = activeList.filter(
        (t) => t.isFrozen || (t.isBlockedOrPending && !t.isPoPending),
      ).length
      const waiting = activeList.filter((t) => t.isPoPending).length
      const working = Math.max(0, activeList.length - blocked - waiting)
      const completed = list.filter((t) => t.isCompleted).length
      const due = list.filter((t) => t.onTimeDesignDelivery !== null)
      const onTime =
        due.length > 0
          ? Math.round(
              (due.filter((t) => t.onTimeDesignDelivery === true).length / due.length) * 100,
            )
          : null
      const prodCounts = new Map<string, number>()
      activeList.forEach((t) => {
        prodCounts.set(t.product, (prodCounts.get(t.product) || 0) + 1)
      })
      const sortedProds = Array.from(prodCounts.entries()).sort((a, b) => b[1] - a[1])
      const topTwo = sortedProds.slice(0, 2)
      const otherCount = sortedProds.slice(2).reduce((s, x) => s + x[1], 0)
      const mixRaw = [
        ...topTwo.map(([product, count]) => ({ product, count })),
        ...(otherCount > 0 ? [{ product: "Sản phẩm khác", count: otherCount }] : []),
      ]
      const productMix = mixRaw.map((m) => ({
        product: m.product,
        count: m.count,
        pct: activeList.length > 0 ? Math.round((m.count / activeList.length) * 100) : 0,
      }))
      const upcoming7dDeadlines = activeList.filter(
        (t) =>
          t.currentDeadlineMs > 0 &&
          t.currentDeadlineMs >= nowMs &&
          t.currentDeadlineMs <= nowMs + 7 * DAY_MS,
      ).length

      return {
        designer,
        active: activeList.length,
        working,
        waiting,
        blocked,
        completed,
        onTimeRatePct: onTime,
        contextProducts: new Set(activeList.map((t) => t.product)).size,
        contextSquads: new Set(activeList.map((t) => t.squad)).size,
        upcoming7dDeadlines,
        urgentCount: activeList.filter(
          (t) => t.priorityLevel === "Lv1" || t.priorityLevel === "Lv2",
        ).length,
        productMix,
        tasks: activeList,
      }
    })
    .sort((a, b) => b.active - a.active || b.completed - a.completed)

  return {
    totalRawCount: validRaw.length,
    filteredCount: scopedTasks.length,
    timeWindowLabel: bounds.label,
    filterOptions,
    overview: {
      incomingCount: incomingTasks.length,
      incomingDeltaPct,
      completedCount: completedTasks.length,
      completedDeltaPct,
      activeBacklogCount: activeBacklogTasks.length,
      overdueCount: overdueTasks.length,
      onTimeRatePct,
      onTimeNumerator: onTimeDesignNum,
      onTimeDenominator: onTimeDesignDen,
      medianLeadDays: medianLeadDays !== null ? Number(medianLeadDays.toFixed(1)) : null,
      leadDeltaDays,
      blockedCount: blockedTasks.length,
      releaseAtRiskCount: releaseRiskTasks.length,
      poSlaBreachCount: poSlaBreachTasks.length,
      demandVsDeliverySeries,
      workflowHealthBuckets: {
        onTrack: whOnTrack,
        watch: whWatch,
        overdue: whOverdue,
      },
      managementAttention,
      advancedIndices,
      productScorecards,
      dataQuality: {
        missingDeadlinePct,
        unassignedPct,
        missingLogsPct,
        rejectedCount,
        reopenedTaskCount,
      },
    },
    demand: {
      byProduct,
      bySquad,
      byRequestType,
      byPriority,
      byDeadlineDriver,
      heatmap: {
        products: topProducts,
        types: heatmapTypes,
        rows: heatmapRows,
        maxCell,
      },
      demandTrend,
    },
    delivery: {
      onTimeDesignPct: onTimeRatePct,
      onTimeDesignNum,
      onTimeDesignDen,
      onTimeE2EPct,
      onTimeE2ENum,
      onTimeE2EDen,
      medianLeadDays: medianLeadDays !== null ? Number(medianLeadDays.toFixed(1)) : null,
      medianScheduleWaitDays:
        medianScheduleWaitDays !== null ? Number(medianScheduleWaitDays.toFixed(1)) : null,
      backlogChange: incomingTasks.length - completedTasks.length,
      completionToIncomingRatio,
      deadlineRevisionRatePct,
      onTimeTrend,
      backlogTrend,
    },
    workflow: {
      stages,
      completedInPeriodCount: completedTasks.length,
      bottleneckStage: bottleneckCandidate || null,
      timeSplit: {
        medianTotalDays: medianLeadDays !== null ? Number(medianLeadDays.toFixed(1)) : null,
        activePct,
        poWaitPct,
        freezePct,
        blockedPct,
        activeDays: Number(avgActive.toFixed(1)),
        poWaitDays: Number(avgPo.toFixed(1)),
        freezeDays: Number(avgFreeze.toFixed(1)),
        blockedDays: Number(avgBlocked.toFixed(1)),
      },
      squadCollaboration,
    },
    risk: {
      counts: riskCounts,
      watchlist,
    },
    resources: {
      designers: resourcesDesigners,
    },
  }
}
