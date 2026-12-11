import {
  PRODUCTS as DEFAULT_PRODUCTS,
  REQUEST_TYPES as DEFAULT_REQUEST_TYPES,
  EXPECTED_OUTPUTS as DEFAULT_EXPECTED_OUTPUTS,
  DEADLINE_REASONS as DEFAULT_DEADLINE_REASONS,
  mockSquads,
  type Squad,
  type UXRequest,
  type TaskUpdateRecord,
  type UserRole,
  buildPhases,
  mockRequests,
  isDemoRequest,
} from "../data/mockData.ts"
import {
  getGoogleSheetConfig,
  saveGoogleSheetConfig,
  getAppEnvironment,
  isTestEnvironment,
  resolveApiUrl,
  ROOT_DRIVE_FOLDER_ID,
  ROOT_DRIVE_FOLDER_URL,
  DRIVE_STORAGE_STRUCTURE,
} from "../config/googleSheetConfig.ts"
import { getStoredSession, handleSessionExpired } from "./otpAuthService.ts"
import { broadcastTaskEvent } from "./realtimeSyncService.ts"
import { getMemberDisplayName } from "../lib/userAvatarUtils.ts"
import {
  mergeRemoteRequestsPreservingNicknames,
  preserveCachedNickname,
} from "../lib/nicknameSync.ts"
import {
  enqueueTaskMutation,
  getTaskMutationSeq,
  isTaskMutationBusy,
} from "../lib/taskMutationQueue.ts"

export interface RequestPayloadMeta {
  client_environment: "production" | "preview" | "development"
  is_test?: boolean
  csrf_token?: string
  session_token?: string
}

/**
 * Check if a task is a test task generated in preview or development
 */
export function isTestTask(req: Partial<UXRequest> | Record<string, any> | null | undefined): boolean {
  if (!req) return false
  const id = String(req.request_id || "").trim()
  const title = String(req.title || "").trim()
  return (
    Boolean(req.is_test) ||
        id.startsWith("REQ-TEST-") ||
    id.startsWith("TEST-") ||
    title.startsWith("[TEST]")
  )
}

/**
 * Defensive filtering: Exclude test tasks on production dashboard and KPI calculations
 */
export function filterProductionTasks(requests: UXRequest[]): UXRequest[] {
  return requests.filter((r) => !isTestTask(r))
}

export interface SelectionsData {
  products: string[]
  request_types: string[]
  expected_outputs: string[]
  deadline_reasons: string[]
  squads?: Squad[]
  product_squad_map?: Record<string, string>
}

export const FALLBACK_SELECTIONS: SelectionsData = {
  products: DEFAULT_PRODUCTS,
  request_types: DEFAULT_REQUEST_TYPES,
  expected_outputs: DEFAULT_EXPECTED_OUTPUTS,
  deadline_reasons: DEFAULT_DEADLINE_REASONS,
  squads: mockSquads,
  product_squad_map: {
    "App MBBank": "eSaving",
    "Biz MBBank": "Biz Lending",
    "BaaS & Open API": "BaaS Gateway",
    "Design System & Nền tảng": "Design System MB",
  },
}

let cachedSelections: SelectionsData | null = null
let cachedRequestsMemory: UXRequest[] | null = null
let inflightRequestsPromise: Promise<UXRequest[]> | null = null
let inflightBackgroundSyncPromise: Promise<void> | null = null
let inflightSelectionsPromise: Promise<SelectionsData> | null = null
let lastRemoteFetchSucceeded: boolean | null = null
let didWarnAboutEmptyRemoteList = false

type RequestReadConfig = {
  scriptUrl?: string
  fallbackScriptUrl?: string
}

function getRequestReadEndpoints(config: RequestReadConfig): string[] {
  const candidates = [config.scriptUrl, config.fallbackScriptUrl]
    .map((value) => String(value || "").trim())
    .filter(Boolean)
  return candidates.filter((value, index) => candidates.indexOf(value) === index)
}

async function fetchRemoteRequestRows(
  config: RequestReadConfig,
  cacheBust: boolean,
): Promise<any[]> {
  const endpoints = getRequestReadEndpoints(config)
  let lastError: unknown = new Error("No request endpoint configured")

  for (let index = 0; index < endpoints.length; index += 1) {
    const url = resolveApiUrl(endpoints[index])
    if (cacheBust || index > 0) url.searchParams.set("_t", Date.now().toString())

    const session = getStoredSession()
    if (!session?.sessionToken) {
      throw new Error("UNAUTHORIZED: Phiên đăng nhập không hợp lệ hoặc đã hết hạn.")
    }

    const controller = new AbortController()
    const isSameOriginGateway =
      typeof window !== "undefined" && url.origin === window.location.origin
    const timeoutId = setTimeout(() => controller.abort(), isSameOriginGateway ? 12000 : 25000)

    try {
      let data: any = null

      // 1. Thử gửi qua POST trước (nếu backend hỗ trợ POST action: get_requests)
      try {
        const response = await fetch(url.toString(), {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8", Accept: "application/json" },
          body: JSON.stringify({
            action: "get_requests",
            session_token: session.sessionToken,
            client_environment: "production",
          }),
          cache: "no-store",
          signal: controller.signal,
        })
        const responseText = await response.text()
        if (response.ok) {
          try {
            data = JSON.parse(responseText)
          } catch {}
        }
      } catch (postErr) {
        console.warn("POST get_requests failed, will try GET fallback:", postErr)
      }

      // 2. Nếu POST thất bại hoặc backend GAS trả về 'Unknown POST action' -> Fallback qua GET
      if (!data || data.status !== "success" || !Array.isArray(data.requests)) {
        if (data && (data.status === "unauthorized" || data.status === "forbidden")) {
          const isLocalHost = typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" || window.location.hostname === "0.0.0.0");
          if (data.status === "unauthorized" && !isLocalHost && !session.sessionToken.startsWith("MOCK_") && !session.sessionToken.startsWith("DEMO_")) {
            handleSessionExpired(data.message, session.sessionToken);
          }
          throw new Error(`${data.status === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED"}: ${data.message || "Phiên đăng nhập không hợp lệ."}`);
        }

        const getUrl = new URL(url.toString())
        getUrl.searchParams.set("action", "get_requests")
        getUrl.searchParams.set("_t", Date.now().toString())
        if (session.sessionToken) {
          getUrl.searchParams.set("session_token", session.sessionToken)
        }

        const getRes = await fetch(getUrl.toString(), {
          method: "GET",
          headers: { Accept: "application/json" },
          cache: "no-store",
          signal: controller.signal,
        })
        const getText = await getRes.text()
        if (getRes.ok) {
          try {
            data = JSON.parse(getText)
          } catch {}
        }
      }

      if (data?.status === "success" && Array.isArray(data.requests)) {
        return data.requests
      }
      throw new Error(data?.message || "Request endpoint returned an invalid payload")
    } catch (error) {
      lastError = error
      console.warn(`Could not load requests from ${url.origin}; trying the next endpoint.`, error)
    } finally {
      clearTimeout(timeoutId)
    }
  }

  throw lastError
}

function warnAboutEmptyRemoteListOnce(message: string): void {
  if (didWarnAboutEmptyRemoteList) return
  didWarnAboutEmptyRemoteList = true
  console.warn(message)
}

function markRemoteListHealthy(): void {
  didWarnAboutEmptyRemoteList = false
}

export function isLastRemoteFetchSuccessful(): boolean {
  return lastRemoteFetchSucceeded !== false
}

const REQUESTS_CACHE_KEY_PREFIX = "ux_portal_real_requests"
const SELECTIONS_CACHE_KEY = "ux_portal_selections_cache"
export const TASK_VIEWERS_STORE_KEY = "ux_task_viewers_map"

function getRequestsCacheKey(): string {
  const session = getStoredSession()
  const identity = String(session?.teamsEmail || session?.personalEmail || "anonymous")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9@._-]/g, "_")
  // Không đọc lại cache legacy dùng chung giữa nhiều tài khoản.
  try {
    localStorage.removeItem(REQUESTS_CACHE_KEY_PREFIX)
  } catch {}
  return `${REQUESTS_CACHE_KEY_PREFIX}:${identity}`
}

function getCachedRequestsSnapshot(): UXRequest[] {
  if (cachedRequestsMemory) return cachedRequestsMemory

  try {
    const raw = localStorage.getItem(getRequestsCacheKey())
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function normalizeRemoteRequestsPreservingNicknames(remoteRequests: any[]): UXRequest[] {
  return mergeRemoteRequestsPreservingNicknames(
    remoteRequests,
    normalizeSheetRequest,
    getCachedRequestsSnapshot()
  )
}

export function clearSelectionsCache(): void {
  cachedSelections = null
  inflightSelectionsPromise = null
  try {
    localStorage.removeItem(SELECTIONS_CACHE_KEY)
  } catch {}
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === "mbbank_admin_products" || e.key === "mbbank_admin_squads") {
      clearSelectionsCache()
    }
  })
  window.addEventListener("admin_products_changed", () => {
    clearSelectionsCache()
  })
  window.addEventListener("ux_data_refreshed", () => {
    clearSelectionsCache()
  })
}

export function getStoredTaskViewers(requestId?: string): string[] {
  if (!requestId) return []
  try {
    const raw = localStorage.getItem(TASK_VIEWERS_STORE_KEY)
    if (raw) {
      const map = JSON.parse(raw)
      if (map && Array.isArray(map[requestId])) {
        return map[requestId]
          .map((v: any) => (typeof v === "object" && v !== null ? String(v.name || v.displayName || v.email || "").trim() : String(v || "").trim()))
          .filter(Boolean)
      }
    }
  } catch {}
  return []
}

export function saveStoredTaskViewers(requestId: string, viewers: string[]) {
  if (!requestId) return
  try {
    const cleanList = Array.from(new Set(
      viewers
        .map((v: any) => (typeof v === "object" && v !== null ? String(v.name || v.displayName || v.email || "").trim() : String(v || "").trim()))
        .filter(Boolean)
    ))
    const raw = localStorage.getItem(TASK_VIEWERS_STORE_KEY)
    const map = raw ? JSON.parse(raw) : {}
    map[requestId] = cleanList
    localStorage.setItem(TASK_VIEWERS_STORE_KEY, JSON.stringify(map))
  } catch (e) {
    console.warn("Could not save task viewers to store:", e)
  }
}

/**
 * Helper chuẩn xác chuyển đổi chuỗi ngày giờ (DD/MM/YYYY HH:mm:ss hoặc ISO) sang milliseconds
 */
export function parseDateTimeToMs(ts?: string): number {
  if (!ts) return 0
  const trimmed = String(ts).trim()
  if (!trimmed) return 0

  // 1. Định dạng Việt Nam DD/MM/YYYY HH:mm:ss hoặc DD/MM/YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/)
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10)
    const month = parseInt(dmyMatch[2], 10) - 1
    const year = parseInt(dmyMatch[3], 10)
    const hour = dmyMatch[4] ? parseInt(dmyMatch[4], 10) : 0
    const minute = dmyMatch[5] ? parseInt(dmyMatch[5], 10) : 0
    const second = dmyMatch[6] ? parseInt(dmyMatch[6], 10) : 0
    return new Date(year, month, day, hour, minute, second).getTime()
  }

  // 2. Định dạng chuẩn ISO 8601 hoặc new Date()
  const parsed = new Date(trimmed).getTime()
  return isNaN(parsed) ? 0 : parsed
}

const EXCLUDED_DEFAULT_USER_EMAILS = new Set([
  "lead.cuong@mbbank.com.vn",
  "lead.cuong@gmail.com",
  "leader.cuong@mbbank.com.vn",
])

function sanitizeExcludedUserValue(raw: unknown): string {
  const value = String(raw || "").trim()
  if (!value) return ""
  return EXCLUDED_DEFAULT_USER_EMAILS.has(value.toLowerCase()) ? "" : value
}

/**
 * Normalizes raw object from Google Sheet into a complete UXRequest object
 */
export function normalizeSheetRequest(data: any): UXRequest {
  let rawPhase = String(data.current_phase || "").trim()
  if (
    !rawPhase ||
    rawPhase === "Phân loại" ||
    rawPhase === "Đang phân loại" ||
    rawPhase === "Chờ tiếp nhận" ||
    rawPhase === "Đã gửi yêu cầu" ||
    rawPhase === "Đã gửi" ||
    rawPhase === "Mới tạo"
  ) {
    rawPhase = "Chờ xác nhận"
  }
  const currentPhase = rawPhase
  const submittedAt = String(data.submitted_at || data.submitted_at_vn || data.timestamp || "Vừa xong")
  const formattedDate = submittedAt.includes("T")
    ? new Date(submittedAt).toLocaleDateString("vi-VN")
    : submittedAt

  const taskUpdates: TaskUpdateRecord[] = Array.isArray(data.task_updates)
    ? data.task_updates
    : data.latest_update && data.latest_update.message
    ? [
        {
          id: `LOG-${data.request_id || "INIT"}-01`,
          request_id: String(data.request_id || ""),
          timestamp: String(data.last_updated || formattedDate),
          updated_by: String(data.assigned_designer || data.ux_owner || "Hệ thống"),
          author_role: (data.author_role as UserRole) || "Designer",
          new_phase: currentPhase,
          new_progress: typeof data.progress === "number" ? data.progress : (currentPhase === "Chờ xác nhận" ? 10 : 15),
          note: String(data.latest_update.message || "Yêu cầu đã được ghi nhận trên hệ thống và đang chờ xác nhận."),
          deliverable_link: String(data.deliverables?.figma_url || data.doc_link || ""),
        },
      ]
    : []

  const rawDocLink = String(data.doc_link || "")
  let docLinks: string[] = []
  if (Array.isArray(data.doc_links) && data.doc_links.length > 0) {
    docLinks = data.doc_links
  } else if (rawDocLink) {
    docLinks = rawDocLink.split("\n").map((s: string) => s.trim()).filter(Boolean)
  }

  let attachments: Array<{ name: string; url: string; size?: number }> = []
  if (Array.isArray(data.attachments) && data.attachments.length > 0) {
    attachments = data.attachments
  } else if (data.raw_data && Array.isArray(data.raw_data.attachments)) {
    attachments = data.raw_data.attachments
  } else if (docLinks.length > 0) {
    attachments = docLinks.map((url, idx) => {
      const fileName = url.includes("/") ? url.split("/").pop() || `Tài liệu ${idx + 1}` : `Tài liệu ${idx + 1}`
      return {
        name: decodeURIComponent(fileName.split("?")[0]),
        url,
      }
    })
  }

  let rawProduct = String(data.product || "Khác").trim()
  const pLower = rawProduct.toLowerCase().replace(/[\s\-_]+/g, "")
  if (pLower === "appmb" || pLower === "appmbbank" || pLower === "mbapp") {
    rawProduct = "APP MB"
  }
  const rawPreferredSquad = String(data.preferred_squad || "").trim()
  const rawSquadName = String(data.squad_name || "").trim()

  // Giữ nguyên squad người dùng đã gắn (kể cả sản phẩm BaaS có squad là BaaS)
  const cleanSquad = rawSquadName || rawPreferredSquad || ""

  const rawSentToPo = data.sent_to_po_at ? String(data.sent_to_po_at).trim() : undefined
  const effectiveSentToPo = rawSentToPo || (data.status === "Đã gửi PO" ? new Date().toISOString() : undefined)

  return {
    request_id: String(data.request_id || "UXMB-PENDING"),
    title: String(data.title || "Yêu cầu thiết kế UX"),
    nickname: data.nickname ? String(data.nickname).trim() : undefined,
    product: rawProduct,
    request_type: String(data.request_type || "Tính năng mới"),
    feature_journey: String(data.feature_journey || data.title || "Core Journey"),
    description: String(data.description || ""),
    business_need: String(data.business_need || ""),
    user_problem: String(data.user_problem || ""),
    target_user: String(data.target_user || "Người dùng chung"),
    expected_output: Array.isArray(data.expected_output)
      ? data.expected_output
      : ["User Flow", "UI Design"],
    expected_deadline: String(data.release_date || data.expected_deadline || ""),
    release_date: String(data.release_date || data.expected_deadline || ""),
    design_deadline: String(data.design_deadline || data.ux_deadline || ""),
    planned_work_date: String(data.planned_work_date || ""),
    deadline_reason: String(data.deadline_reason || "Ra mắt sản phẩm"),
    preferred_squad: cleanSquad,
    requester_email: String(data.requester_email || ""),
    requester_name: getMemberDisplayName(String(data.requester_name || ""), String(data.requester_email || "")),
    assigned_designer: sanitizeExcludedUserValue(data.assigned_designer),
    design_owner: sanitizeExcludedUserValue(data.design_owner),
    squad_name: cleanSquad,
    ux_owner: sanitizeExcludedUserValue(data.ux_owner) || "Chưa phân công",
    doc_link: rawDocLink,
    doc_links: docLinks,
    attachments: attachments,
    current_phase: currentPhase,
    status: (() => {
      let currentSt = String(data.status || "").trim()
      if (
        !currentSt ||
        currentSt === "Đang phân loại" ||
        currentSt === "Phân loại" ||
        currentSt === "Chờ tiếp nhận" ||
        currentSt === "Đã gửi yêu cầu" ||
        currentSt === "Đã gửi" ||
        currentSt === "Mới tạo"
      ) {
        currentSt = "Chờ xác nhận"
      }
      // CHỈ tự động chuyển sang PO pending nếu:
      // 1. Task đang ở trạng thái "Đã gửi PO"
      // 2. ĐÃ có mốc thời gian sent_to_po_at cụ thể
      // 3. Thời gian đã trôi qua THỰC SỰ >= 24 giờ
      if (currentSt === "Đã gửi PO" && rawSentToPo) {
        const sentMs = parseDateTimeToMs(rawSentToPo)
        if (sentMs > 0) {
          const elapsedHours = (Date.now() - sentMs) / (1000 * 60 * 60)
          if (elapsedHours >= 24) {
            currentSt = "PO pending"
          }
        }
      }
      return currentSt
    })(),
    progress: typeof data.progress === "number"
      ? (data.progress === 15 && currentPhase === "Chờ xác nhận" ? 10 : data.progress)
      : (currentPhase === "Chờ xác nhận" ? 10 : 15),
    last_updated: String(data.last_updated || formattedDate),
    phases: Array.isArray(data.phases) && data.phases.length ? data.phases : buildPhases(currentPhase),
    latest_update: data.latest_update || {
      date: formattedDate,
      phase: currentPhase,
      message: "Yêu cầu đã được ghi nhận vào hệ thống Google Sheet.",
    },
    deliverables: (data.deliverables?.figma_url && !data.deliverables.figma_url.includes("viewpage") && (data.deliverables.figma_url.includes("figma") || !data.doc_links?.includes(data.deliverables.figma_url)))
      ? data.deliverables
      : (data.figma_url && !data.figma_url.includes("viewpage") && data.figma_url.includes("figma"))
      ? { figma_url: data.figma_url }
      : {},
    submitted_at: formattedDate,
    priority: String(data.priority || "Lv3"),
    task_updates: taskUpdates,
    sent_to_po_at: effectiveSentToPo,
    viewers: (() => {
      const rawViewers = data.viewers ?? data.Viewers ?? data["Người theo dõi"] ?? data.nguoi_theo_doi ?? data.watchers
      let parsedList: string[] = []
      if (Array.isArray(rawViewers)) {
        parsedList = rawViewers
          .map((v: any) => (typeof v === "object" && v !== null ? String(v.name || v.displayName || v.email || "").trim() : String(v || "").trim()))
          .filter(Boolean)
      } else if (typeof rawViewers === "string" && rawViewers.trim()) {
        try {
          const parsed = JSON.parse(rawViewers)
          if (Array.isArray(parsed)) {
            parsedList = parsed
              .map((v: any) => (typeof v === "object" && v !== null ? String(v.name || v.displayName || v.email || "").trim() : String(v || "").trim()))
              .filter(Boolean)
          }
        } catch {}
        if (parsedList.length === 0) {
          parsedList = rawViewers.split(/[,;\n]+/).map((v: string) => v.trim()).filter(Boolean)
        }
      }

      const reqId = String(data.request_id || data.id || "").trim()
      if (parsedList.length > 0) {
        if (reqId) saveStoredTaskViewers(reqId, parsedList)
        return parsedList
      }

      if (reqId) {
        const stored = getStoredTaskViewers(reqId)
        if (stored.length > 0) {
          return stored
        }
      }

      return []
    })(),
    is_test: Boolean(
      data.is_test ||
      String(data.request_id || "").startsWith("REQ-TEST-") ||
      String(data.request_id || "").startsWith("TEST-") ||
      String(data.title || "").startsWith("[TEST]")
    ),
    client_environment:
      data.client_environment ||
      (isTestTask(data) ? "preview" : "production"),
  }
}

/**
 * Trích xuất thời điểm khởi tạo của task để phục vụ sắp xếp thứ tự ưu tiên giữ mã gốc
 */
function getTaskCreatedTimestamp(t: UXRequest): string {
  if (t.task_updates && t.task_updates.length > 0) {
    for (const u of t.task_updates) {
      if (u.id && u.id.startsWith("LOG-")) {
        return u.id.replace("LOG-", "")
      }
    }
  }
  return String(t.submitted_at || "")
}

/**
 * Tự động phát hiện và sửa trùng lặp mã Request ID (Self-Healing Deduplication)
 * Đảm bảo mỗi bài toán đều có mã định danh duy nhất (Unique Primary Key)
 */
export function deduplicateTaskIds(requests: UXRequest[]): UXRequest[] {
  if (!Array.isArray(requests) || requests.length <= 1) return requests

  const items = requests.map((r) => ({ ...r }))
  const idGroups = new Map<string, { index: number; item: UXRequest }[]>()

  items.forEach((item, index) => {
    const id = (item.request_id || "").trim()
    if (!idGroups.has(id)) {
      idGroups.set(id, [])
    }
    idGroups.get(id)!.push({ index, item })
  })

  const allUsedIds = new Set<string>()
  idGroups.forEach((group, id) => {
    if (group.length === 1 && id && id !== "UXMB-PENDING") {
      allUsedIds.add(id)
    }
  })

  idGroups.forEach((group, id) => {
    if (group.length > 1 || !id || id === "UXMB-PENDING") {
      // Sắp xếp các task bị trùng ID theo thời gian tạo tăng dần (task tạo trước giữ mã ban đầu)
      group.sort((a, b) => {
        const timeA = getTaskCreatedTimestamp(a.item)
        const timeB = getTaskCreatedTimestamp(b.item)
        return timeA.localeCompare(timeB)
      })

      group.forEach((entry, i) => {
        if (i === 0 && id && id !== "UXMB-PENDING" && !allUsedIds.has(id)) {
          allUsedIds.add(id)
          items[entry.index].request_id = id
        } else {
          let baseId = id || "UXMB-20260908-001"
          let candidate = baseId
          const match = baseId.match(/^(UXMB-\d{8}-)(\d+)$/)
          const matchYear = baseId.match(/^(UXMB-\d{4}-)(\d+)$/)

          if (match) {
            const prefix = match[1]
            const digits = match[2]
            let seq = parseInt(digits, 10) + 1
            candidate = prefix + String(seq).padStart(digits.length, "0")
            while (allUsedIds.has(candidate)) {
              seq++
              candidate = prefix + String(seq).padStart(digits.length, "0")
            }
          } else if (matchYear) {
            const prefix = matchYear[1]
            const digits = matchYear[2]
            let seq = parseInt(digits, 10) + 1
            candidate = prefix + String(seq).padStart(digits.length, "0")
            while (allUsedIds.has(candidate)) {
              seq++
              candidate = prefix + String(seq).padStart(digits.length, "0")
            }
          } else {
            let s = 1
            candidate = `${baseId}-${s}`
            while (allUsedIds.has(candidate)) {
              s++
              candidate = `${baseId}-${s}`
            }
          }

          allUsedIds.add(candidate)
          items[entry.index].request_id = candidate
        }
      })
    }
  })

  return items
}

/**
 * Fetch real requests list from Google Sheet Web App with SWR (Stale-While-Revalidate)
 */
export async function fetchRequestsFromSheet(forceRefresh = false): Promise<UXRequest[]> {
  // 1. In-memory fast cache (0ms)
  if (!forceRefresh && cachedRequestsMemory && cachedRequestsMemory.length > 0) {
    return cachedRequestsMemory
  }

  // 2. LocalStorage fast cache (1ms)
  const envConfig = getAppEnvironment()
  if (!forceRefresh) {
    try {
      const localCached = localStorage.getItem(getRequestsCacheKey())
      if (localCached) {
        const parsed = JSON.parse(localCached)
        if (Array.isArray(parsed) && parsed.length > 0) {
          const envFiltered = envConfig.isProduction ? filterProductionTasks(parsed) : parsed
          const cleaned = envFiltered.filter((r) => !isDemoRequest(r))
          if (cleaned.length !== parsed.length) {
            try {
              localStorage.setItem(getRequestsCacheKey(), JSON.stringify(cleaned))
            } catch {}
          }
          if (cleaned.length > 0) {
            cachedRequestsMemory = deduplicateTaskIds(cleaned.map(normalizeSheetRequest))
            // Trigger background fetch without blocking UI
            backgroundSyncRequests()
            return cachedRequestsMemory
          }
        }
      }
    } catch (e) {
      console.warn("Could not read localStorage cache:", e)
    }
  }

  // 3. Always deduplicate concurrent reads. A force refresh bypasses stored
  // cache, but must not create several simultaneous GAS calls on login.
  if (inflightRequestsPromise) {
    return inflightRequestsPromise
  }

  inflightRequestsPromise = (async () => {
    const config = getGoogleSheetConfig()

    if (config.scriptUrl && config.scriptUrl.trim()) {
      try {
        const remoteRows = await fetchRemoteRequestRows(config, forceRefresh)
        const envFiltered = envConfig.isProduction
          ? filterProductionTasks(remoteRows)
          : remoteRows
        const cleanRemote = envFiltered.filter((r: any) => !isDemoRequest(r))
        const normalized = deduplicateTaskIds(
          normalizeRemoteRequestsPreservingNicknames(cleanRemote)
        )

        // Preserve a valid device cache if the backend unexpectedly responds
        // with an empty list.
        if (normalized.length === 0) {
          try {
            const localCached = localStorage.getItem(getRequestsCacheKey())
            const localList = localCached ? JSON.parse(localCached) : []
            if (Array.isArray(localList) && localList.length > 0) {
              lastRemoteFetchSucceeded = false
              const preserved = deduplicateTaskIds(localList.map(normalizeSheetRequest))
              cachedRequestsMemory = preserved
              warnAboutEmptyRemoteListOnce("Google Sheet returned an unexpected empty task list; preserved the existing cache.")
              return preserved
            }
          } catch {}
        }

        lastRemoteFetchSucceeded = true
        markRemoteListHealthy()
        cachedRequestsMemory = normalized
        try {
          localStorage.setItem(getRequestsCacheKey(), JSON.stringify(normalized))
          saveGoogleSheetConfig({ lastSyncedAt: new Date().toISOString() })
        } catch (e) {
          console.warn("Could not save requests to localStorage:", e)
        }
        return normalized
      } catch (err) {
        lastRemoteFetchSucceeded = false
        console.warn("Could not fetch requests from Google Sheet, falling back to cache:", err)
      }
    }

    // Fallback to local cache if offline or not configured
    try {
      const cached = localStorage.getItem(getRequestsCacheKey())
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Array.isArray(parsed)) {
          const envFiltered = envConfig.isProduction ? filterProductionTasks(parsed) : parsed
          const cleaned = envFiltered.filter((r) => !isDemoRequest(r))
          if (cleaned.length !== parsed.length) {
            try {
              localStorage.setItem(getRequestsCacheKey(), JSON.stringify(cleaned))
            } catch {}
          }
          const normalized = deduplicateTaskIds(cleaned.map(normalizeSheetRequest))
          cachedRequestsMemory = normalized
          return normalized
        }
      }
    } catch (e) {
      console.warn("Could not read cached requests:", e)
    }

    // Return starter mock requests if cache/sheet is empty (đã dọn sạch demo data)
    const fallbackRaw = envConfig.isProduction ? filterProductionTasks(mockRequests) : mockRequests
    const fallback = deduplicateTaskIds(fallbackRaw.filter((r) => !isDemoRequest(r)).map(normalizeSheetRequest))
    cachedRequestsMemory = fallback
    return fallback
  })().finally(() => {
    inflightRequestsPromise = null
  })

  return inflightRequestsPromise
}

function backgroundSyncRequests(): Promise<void> {
  if (inflightBackgroundSyncPromise) return inflightBackgroundSyncPromise

  inflightBackgroundSyncPromise = runBackgroundSyncRequests().finally(() => {
    inflightBackgroundSyncPromise = null
  })
  return inflightBackgroundSyncPromise
}

async function runBackgroundSyncRequests(): Promise<void> {
  try {
    const config = getGoogleSheetConfig()
    if (!config.scriptUrl || !config.scriptUrl.trim()) return

    const envConfig = getAppEnvironment()
    const remoteRows = await fetchRemoteRequestRows(config, true)
    const envFiltered = envConfig.isProduction
      ? filterProductionTasks(remoteRows)
      : remoteRows
    const normalized = deduplicateTaskIds(
      normalizeRemoteRequestsPreservingNicknames(envFiltered)
    )
    if (normalized.length === 0 && cachedRequestsMemory && cachedRequestsMemory.length > 0) {
      lastRemoteFetchSucceeded = false
      warnAboutEmptyRemoteListOnce("Background sync returned an unexpected empty task list; preserved the existing cache.")
      return
    }
    lastRemoteFetchSucceeded = true
    markRemoteListHealthy()
    cachedRequestsMemory = normalized
    localStorage.setItem(getRequestsCacheKey(), JSON.stringify(normalized))
    broadcastTaskEvent("GLOBAL_REFRESH")
  } catch {
    // Silently ignore background sync errors
  }
}

/**
 * Fetch dynamic selection options from Google Sheets Web App with fast caching
 */
export async function fetchSelectionsFromSheet(forceRefresh = false): Promise<SelectionsData> {
  if (!forceRefresh && cachedSelections) {
    return cachedSelections
  }

  // Check localStorage cache
  if (!forceRefresh) {
    try {
      const local = localStorage.getItem(SELECTIONS_CACHE_KEY)
      if (local) {
        const parsed = JSON.parse(local)
        // If cached selections contain obsolete dummy products like App/Core, purge
        if (parsed && Array.isArray(parsed.products) && !parsed.products.some((p: string) => p.startsWith("App/"))) {
          cachedSelections = parsed
          return parsed
        } else {
          localStorage.removeItem(SELECTIONS_CACHE_KEY)
        }
      }
    } catch (e) {
      console.warn("Could not read selections cache:", e)
    }
  }

  if (inflightSelectionsPromise) {
    return inflightSelectionsPromise
  }

  inflightSelectionsPromise = (async () => {
    const config = getGoogleSheetConfig()
    if (!config.scriptUrl || !config.scriptUrl.trim()) {
      cachedSelections = FALLBACK_SELECTIONS
      return FALLBACK_SELECTIONS
    }

    try {
      const url = resolveApiUrl(config.scriptUrl)
      url.searchParams.set("action", "get_selections")

      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 4000)

      try {
        const res = await fetch(url.toString(), {
          method: "GET",
          headers: {
            Accept: "application/json",
          },
          signal: controller.signal,
        })

        if (res.ok) {
          const data = await res.json()
          if (data.status === "success" && data.selections) {
            let fetchedProducts: string[] = data.selections.products?.length
              ? data.selections.products
              : FALLBACK_SELECTIONS.products

            // If fetched products contain legacy dummy data, filter them out
            fetchedProducts = fetchedProducts.filter(
              (p: string) => !p.startsWith("App/") && p !== "Digi" && p !== "Internet Banking"
            )

            // Overlay active products from Admin Settings if available
            try {
              const adminRaw = localStorage.getItem("mbbank_admin_products")
              if (adminRaw) {
                const parsedAdmin = JSON.parse(adminRaw)
                if (Array.isArray(parsedAdmin) && parsedAdmin.length > 0) {
                  const activeAdmin = parsedAdmin
                    .filter((p: any) => p.status !== "Inactive")
                    .map((p: any) => p.name)
                  if (activeAdmin.length > 0) {
                    fetchedProducts = activeAdmin
                  }
                }
              }
            } catch {}

            if (fetchedProducts.length === 0) {
              fetchedProducts = FALLBACK_SELECTIONS.products
            }

            let fetchedSquads = data.selections.squads?.length
              ? data.selections.squads
              : FALLBACK_SELECTIONS.squads

            const fetchedProductSquadMap = data.selections.product_squad_map
              ? { ...data.selections.product_squad_map }
              : { ...FALLBACK_SELECTIONS.product_squad_map }

            // Overlay active squads & product_squad_map from Admin Settings if available (preserving configured order)
            try {
              const adminSquadsRaw = localStorage.getItem("mbbank_admin_squads")
              if (adminSquadsRaw) {
                const parsedAdminSquads = JSON.parse(adminSquadsRaw)
                if (Array.isArray(parsedAdminSquads) && parsedAdminSquads.length > 0) {
                  fetchedSquads = parsedAdminSquads.map((s: any) => ({
                    ...s,
                    squad_id: s.id || s.squad_id,
                    squad_name: s.name || s.squad_name,
                    product_name: s.productName || s.product_name,
                  }))
                  parsedAdminSquads.forEach((sq: any) => {
                    const pName = sq.productName || sq.product_name
                    const sName = sq.name || sq.squad_name
                    if (pName && sName && !fetchedProductSquadMap[pName]) {
                      fetchedProductSquadMap[pName] = sName
                    }
                  })
                }
              }
            } catch {}

            const merged: SelectionsData = {
              products: fetchedProducts,
              request_types: data.selections.request_types?.length
                ? data.selections.request_types
                : FALLBACK_SELECTIONS.request_types,
              expected_outputs: data.selections.expected_outputs?.length
                ? data.selections.expected_outputs
                : FALLBACK_SELECTIONS.expected_outputs,
              deadline_reasons: data.selections.deadline_reasons?.length
                ? data.selections.deadline_reasons
                : FALLBACK_SELECTIONS.deadline_reasons,
              squads: fetchedSquads,
              product_squad_map: fetchedProductSquadMap,
            }
            cachedSelections = merged
            try {
              localStorage.setItem(SELECTIONS_CACHE_KEY, JSON.stringify(merged))
            } catch {}
            saveGoogleSheetConfig({ lastSyncedAt: new Date().toISOString() })
            return merged
          }
        }
      } finally {
        clearTimeout(timeoutId)
      }
    } catch (err) {
      console.warn("Could not fetch selections from Google Sheet, using defaults:", err)
    }

    cachedSelections = FALLBACK_SELECTIONS
    return FALLBACK_SELECTIONS
  })().finally(() => {
    inflightSelectionsPromise = null
  })

  return inflightSelectionsPromise
}

/**
 * Log submitted UX Request data to Google Sheet as JSON
 */
export async function logRequestToGoogleSheet(
  requestData: Record<string, unknown>
): Promise<{ success: boolean; message: string; sheetRow?: number; requestId?: string }> {
  const config = getGoogleSheetConfig()
  const envConfig = getAppEnvironment()
  const isTestMode = envConfig.appEnv !== "production"

  // 1. In preview or development mode, automatically prepend [TEST] to task titles
  const rawTitle = String(requestData.title || "Yêu cầu thiết kế UX").trim()
  const finalTitle = isTestMode
    ? rawTitle.startsWith("[TEST]")
      ? rawTitle
      : `[TEST] ${rawTitle}`
    : rawTitle

  // 2. Generate IDs with prefix REQ-TEST-YYYYMMDD-xxx in preview or development mode
  const now = new Date()
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`
  let finalRequestId = String(requestData.request_id || "").trim()

  if (isTestMode) {
    if (
      !finalRequestId ||
      finalRequestId.includes("PENDING") ||
      finalRequestId.includes("TMP") ||
      !finalRequestId.startsWith("REQ-TEST-")
    ) {
      const randSeq = Math.floor(100 + Math.random() * 900)
      finalRequestId = `REQ-TEST-${ymd}-${randSeq}`
    }
  }

  // 3. Enriched payload with client_environment and is_test
  const enrichedRequestData = {
    ...requestData,
    request_id: finalRequestId || requestData.request_id,
    title: finalTitle,
    client_environment: envConfig.appEnv,
    is_test: isTestMode,
  }

  const session = getStoredSession()

  const payload = {
    action: "log_request",
    session_token: session?.sessionToken || "",
    csrf_token: session?.csrfToken || "",
    timestamp: now.toISOString(),
    submitted_at_vn: now.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
    request_id: finalRequestId || requestData.request_id,
    title: finalTitle,
    product: requestData.product,
    request_type: requestData.request_type,
    requester_email: requestData.requester_email || session?.teamsEmail || session?.personalEmail || "requester@bank.com",
    preferred_squad: requestData.preferred_squad,
    expected_deadline: requestData.release_date || requestData.expected_deadline,
    deadline_reason: requestData.deadline_reason,
    description: requestData.description,
    business_need: requestData.business_need,
    user_problem: requestData.user_problem,
    target_user: requestData.target_user,
    doc_link: requestData.doc_link,
    client_environment: envConfig.appEnv,
    is_test: isTestMode,
    json_payload: JSON.stringify(enrichedRequestData, null, 2),
    raw_data: enrichedRequestData,
  }

  if (!config.scriptUrl || !config.scriptUrl.trim()) {
    return {
      success: true,
      message: "Yêu cầu đã được lưu thành công (Chế độ nội bộ / Local)",
      requestId: finalRequestId || String(payload.request_id),
    }
  }

  try {
    const res = await fetch(config.scriptUrl, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
      },
      body: JSON.stringify(payload),
    })

    try {
      const data = await res.json()
      if (data.status === "success") {
        return {
          success: true,
          message: `Đã ghi log thành công vào Google Sheet (Dòng ${data.row || "mới"})!`,
          sheetRow: data.row,
          requestId: data.request_id || finalRequestId,
        }
      }
      if (data.status === "unauthorized") {
        if (!envConfig.isLocal && !session?.sessionToken?.startsWith("MOCK_") && !session?.sessionToken?.startsWith("DEMO_")) handleSessionExpired(data.message, session?.sessionToken)
        return {
          success: false,
          message: data.message || "Phiên đăng nhập đã hết hạn. Vui lòng xác thực lại qua Teams.",
          requestId: finalRequestId,
        }
      }
    } catch {
      // Fallback
    }

    return {
      success: true,
      message: "Đã đồng bộ và ghi log thành công vào Google Sheet!",
      requestId: finalRequestId || String(payload.request_id),
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      message: `Không thể gửi log tới Google Sheet: ${errorMsg}`,
      requestId: finalRequestId,
    }
  }
}

/**
 * Update task phase, progress, and note with RBAC validation
 */
export async function updateTaskProgressInSheet(
  requestId: string,
  params: {
    new_phase: string
    new_status: string
    new_progress: number
    note: string
    figma_url?: string
    assigned_designer?: string
    sent_to_po_at?: string
    priority?: string
    design_deadline?: string
    release_date?: string
    planned_work_date?: string
    product?: string
    squad_name?: string
    preferred_squad?: string
    title?: string
    nickname?: string
    description?: string
    business_need?: string
    user_problem?: string
    target_user?: string
    request_type?: string
    deadline_reason?: string
    doc_links?: string[]
    is_comment?: boolean
    is_po_edit?: boolean
    viewers?: string[]
    pending_reason?: string
    freeze_reason?: string
    frozen_at?: string
    rejected_reason?: string
    rejected_at?: string
    coalesce_key?: string
  }
): Promise<{ success: boolean; message: string; updatedRequest?: UXRequest; superseded?: boolean }> {
  const session = getStoredSession()
  const config = getGoogleSheetConfig()
  const now = new Date()
  const formattedDate = `${String(now.getDate()).padStart(2, "0")}/${String(
    now.getMonth() + 1
  ).padStart(2, "0")}/${now.getFullYear()} ${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes()
  ).padStart(2, "0")}`

  const newLogRecord: TaskUpdateRecord = {
    id: `LOG-${Date.now()}`,
    request_id: requestId,
    timestamp: formattedDate,
    updated_by: session ? session.teamsEmail : "nam.designer@mbbank.com.vn",
    author_role: session ? session.role : "Designer",
    new_phase: params.new_phase,
    new_status: params.new_status,
    new_progress: params.new_progress,
    note: params.note,
    deliverable_link: params.figma_url || "",
    is_comment: params.is_comment === true,
  }

  // Cập nhật LocalStorage và Memory Cache ngay tức thì
  let updatedReq: UXRequest | undefined
  let previousPhaseBeforeUpdate: string | undefined
  try {
    const cached = localStorage.getItem(getRequestsCacheKey())
    let existingList: UXRequest[] = cached ? JSON.parse(cached) : []
    const targetIdx = existingList.findIndex((r) => r.request_id === requestId)

    if (targetIdx !== -1) {
      const oldReq = existingList[targetIdx]
      previousPhaseBeforeUpdate = oldReq.current_phase
      newLogRecord.previous_phase = oldReq.current_phase
      newLogRecord.previous_status = oldReq.status
      newLogRecord.design_deadline = params.design_deadline !== undefined
        ? params.design_deadline
        : (oldReq.design_deadline || "")
      const rawDocLink = (params.doc_links && params.doc_links.length > 0) ? params.doc_links.join("\n") : oldReq.doc_link
      const isEnteringDesignPhase = (
        (params.new_phase === "Wireframe" || params.new_phase === "UI Design" ||
         params.new_phase?.toLowerCase().includes("wireframe") || params.new_phase?.toLowerCase().includes("ui design") ||
         params.new_phase?.startsWith("3.") || params.new_phase?.startsWith("4.")) &&
        params.new_phase !== oldReq.current_phase
      )

      updatedReq = {
        ...oldReq,
        current_phase: params.new_phase,
        status: params.new_status,
        progress: params.new_progress,
        priority: params.priority !== undefined ? params.priority : (oldReq.priority || "Lv3"),
        product: params.product !== undefined ? params.product : oldReq.product,
        squad_name: params.squad_name !== undefined ? params.squad_name : oldReq.squad_name,
        preferred_squad: params.preferred_squad !== undefined ? params.preferred_squad : (params.squad_name !== undefined ? params.squad_name : oldReq.preferred_squad),
        title: params.title !== undefined ? params.title : oldReq.title,
        nickname: params.nickname !== undefined ? (params.nickname.trim() || undefined) : oldReq.nickname,
        description: params.description !== undefined ? params.description : oldReq.description,
        business_need: params.business_need !== undefined ? params.business_need : oldReq.business_need,
        user_problem: params.user_problem !== undefined ? params.user_problem : oldReq.user_problem,
        target_user: params.target_user !== undefined ? params.target_user : oldReq.target_user,
        request_type: params.request_type !== undefined ? params.request_type : oldReq.request_type,
        deadline_reason: params.deadline_reason !== undefined ? params.deadline_reason : oldReq.deadline_reason,
        doc_links: params.doc_links !== undefined ? params.doc_links : oldReq.doc_links,
        doc_link: rawDocLink,
        design_deadline: params.design_deadline !== undefined
          ? params.design_deadline
          : (isEnteringDesignPhase ? "" : (oldReq.design_deadline || "")),
        release_date: params.release_date !== undefined ? params.release_date : (oldReq.release_date || oldReq.expected_deadline),
        planned_work_date: params.planned_work_date !== undefined ? params.planned_work_date : oldReq.planned_work_date,
        expected_deadline: params.release_date || oldReq.expected_deadline,
        last_updated: formattedDate,
        assigned_designer: params.assigned_designer !== undefined ? params.assigned_designer : oldReq.assigned_designer,
        ux_owner: params.assigned_designer !== undefined ? (params.assigned_designer || "Chưa phân công") : (oldReq.ux_owner || "Chưa phân công"),
        sent_to_po_at: (params.sent_to_po_at !== undefined)
          ? (params.sent_to_po_at === "" ? undefined : params.sent_to_po_at)
          : (params.new_status === "Đã gửi PO" || params.new_status === "PO pending" ? oldReq.sent_to_po_at : undefined),
        pending_reason: (params.new_status === "Pending" || params.new_status === "PO pending")
          ? (params.pending_reason !== undefined ? params.pending_reason : oldReq.pending_reason)
          : undefined,
        freeze_reason: (params.new_status === "Tạm dừng" || params.new_status === "Freeze" || params.new_status === "Frozen")
          ? (params.freeze_reason !== undefined ? params.freeze_reason : (oldReq.freeze_reason || params.note))
          : undefined,
        frozen_at: (params.new_status === "Tạm dừng" || params.new_status === "Freeze" || params.new_status === "Frozen")
          ? (params.frozen_at !== undefined ? params.frozen_at : (oldReq.frozen_at || formattedDate))
          : undefined,
        rejected_reason: (params.new_status === "Từ chối" || params.new_status === "Rejected")
          ? (params.rejected_reason !== undefined ? params.rejected_reason : (oldReq.rejected_reason || params.note))
          : undefined,
        rejected_at: (params.new_status === "Từ chối" || params.new_status === "Rejected")
          ? (params.rejected_at !== undefined ? params.rejected_at : (oldReq.rejected_at || formattedDate))
          : undefined,
        phases: buildPhases(params.new_phase),
        latest_update: {
          date: formattedDate,
          phase: params.new_phase,
          message: params.note,
        },
        deliverables: {
          ...oldReq.deliverables,
          figma_url: params.figma_url || oldReq.deliverables?.figma_url,
        },
        task_updates: [newLogRecord, ...(oldReq.task_updates || [])],
        viewers: (() => {
          if (params.viewers !== undefined) {
            saveStoredTaskViewers(requestId, params.viewers)
            return params.viewers
          }
          const stored = getStoredTaskViewers(requestId)
          return stored.length > 0 ? stored : (oldReq.viewers || [])
        })(),
      }

      existingList[targetIdx] = updatedReq
      cachedRequestsMemory = existingList
      localStorage.setItem(getRequestsCacheKey(), JSON.stringify(existingList))
      // Phát tín hiệu đồng bộ thời gian thực cho toàn bộ các tab và component
      broadcastTaskEvent(
        params.is_comment ? "COMMENT_ADDED" : "TASK_UPDATED",
        requestId,
        updatedReq,
        params.note
      )
    }
  } catch (e) {
    console.warn("Could not update request in localStorage:", e)
  }

  // Đồng bộ lên Google Sheet nếu có cấu hình
  if (config.scriptUrl && config.scriptUrl.trim()) {
    try {
      const currentReq = updatedReq || cachedRequestsMemory?.find((r) => r.request_id === requestId)

      const envConfig = getAppEnvironment()
      const isTestMode = envConfig.appEnv !== "production" || isTestTask(currentReq) || requestId.startsWith("REQ-TEST-")
      const isMockToken = !session?.sessionToken || session.sessionToken.startsWith("MOCK_") || session.sessionToken === "DEMO_TOKEN"

      // Khi chạy local dev với token mock/demo, không gọi lên Apps Script Production
      if (envConfig.isLocal && isMockToken) {
        return {
          success: true,
          message: "Đã cập nhật tiến độ vào bộ nhớ nội bộ (Chế độ Local Dev)!",
          updatedRequest: updatedReq,
        }
      }

      const isEnteringDesignPhaseSync = (
        (params.new_phase === "Wireframe" || params.new_phase === "UI Design" ||
         params.new_phase?.toLowerCase().includes("wireframe") || params.new_phase?.toLowerCase().includes("ui design") ||
         params.new_phase?.startsWith("3.") || params.new_phase?.startsWith("4.")) &&
        params.new_phase !== previousPhaseBeforeUpdate
      )

      const payload = {
        action: "update_task_progress",
        session_token: session?.sessionToken || "DEMO_TOKEN",
        csrf_token: session?.csrfToken || "",
        user_email: session?.teamsEmail || session?.personalEmail || "",
        user_role: session?.role || "",
        request_id: requestId,
        client_environment: envConfig.appEnv,
        is_test: isTestMode,
        new_phase: params.new_phase,
        new_status: params.new_status,
        new_progress: params.new_progress,
        priority: params.priority !== undefined ? params.priority : (currentReq?.priority || "Lv3"),
        product: params.product !== undefined ? params.product : (currentReq?.product || ""),
        squad_name: params.squad_name !== undefined
          ? params.squad_name
          : (currentReq?.squad_name || currentReq?.preferred_squad || ""),
        preferred_squad: params.preferred_squad !== undefined
          ? params.preferred_squad
          : (currentReq?.preferred_squad || currentReq?.squad_name || ""),
        title: params.title !== undefined ? params.title : (currentReq?.title || ""),
        // Chỉ gửi field khi người dùng thực sự sửa tên gợi nhớ; tránh chặn các thao tác PO khác.
        nickname: params.nickname !== undefined ? params.nickname.trim() : undefined,
        description: params.description !== undefined ? params.description : (currentReq?.description || ""),
        business_need: params.business_need !== undefined ? params.business_need : (currentReq?.business_need || ""),
        user_problem: params.user_problem !== undefined ? params.user_problem : (currentReq?.user_problem || ""),
        target_user: params.target_user !== undefined ? params.target_user : (currentReq?.target_user || ""),
        request_type: params.request_type !== undefined ? params.request_type : (currentReq?.request_type || ""),
        deadline_reason: params.deadline_reason !== undefined ? params.deadline_reason : (currentReq?.deadline_reason || ""),
        doc_links: params.doc_links !== undefined ? params.doc_links : (currentReq?.doc_links || []),
        is_po_edit: params.is_po_edit || false,
        design_deadline: params.design_deadline !== undefined
          ? params.design_deadline
          : (isEnteringDesignPhaseSync ? "" : (currentReq?.design_deadline || "")),
        release_date: params.release_date !== undefined ? params.release_date : (currentReq?.release_date || currentReq?.expected_deadline || ""),
        planned_work_date: params.planned_work_date !== undefined ? params.planned_work_date : (currentReq?.planned_work_date || ""),
        note: params.note || `Cập nhật tiến độ sang khâu [${params.new_phase}]`,
        is_comment: params.is_comment === true,
        figma_url: params.figma_url || (currentReq?.deliverables?.figma_url || ""),
        assigned_designer: params.assigned_designer !== undefined ? params.assigned_designer : (currentReq?.assigned_designer || ""),
        sent_to_po_at: params.sent_to_po_at !== undefined ? params.sent_to_po_at : (currentReq?.sent_to_po_at || ""),
        viewers: params.viewers !== undefined ? params.viewers : (currentReq?.viewers || []),
        timestamp: now.toISOString(),
      }

      const enqueueResult = await enqueueTaskMutation(
        requestId,
        async ({ isLatest }) => {
          const res = await fetch(config.scriptUrl.trim(), {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify(payload),
          })

          if (!res.ok) {
            if (!isLatest()) {
              return { success: true, superseded: true, message: "Superseded", updatedRequest: updatedReq }
            }
            return {
              success: false,
              message: `Máy chủ Google Sheet trả về lỗi HTTP ${res.status}`,
            }
          }

          const data = await res.json()
          if (data.status === "success") {
            if (
              params.nickname !== undefined &&
              (data.nickname_persistence_version !== 1 || data.nickname_persisted !== true)
            ) {
              return {
                success: false,
                message: "Google Apps Script hiện tại chưa xác nhận đã lưu tên gợi nhớ. Cần deploy backend version mới.",
                updatedRequest: updatedReq,
              }
            }

            const rawUpdatedItem = data.updated_item
            if (rawUpdatedItem && typeof rawUpdatedItem === "object") {
              if (!isLatest()) {
                return {
                  success: true,
                  superseded: true,
                  message: data.message || "OK",
                  updatedRequest: updatedReq,
                }
              }

              const serverUpdated = preserveCachedNickname(
                rawUpdatedItem,
                normalizeSheetRequest(rawUpdatedItem),
                currentReq
              )
              const currentList = getCachedRequestsSnapshot()
              const targetIndex = currentList.findIndex((request) => request.request_id === requestId)
              if (targetIndex >= 0) {
                currentList[targetIndex] = serverUpdated
              } else {
                currentList.unshift(serverUpdated)
              }
              cachedRequestsMemory = currentList
              try {
                localStorage.setItem(getRequestsCacheKey(), JSON.stringify(currentList))
              } catch {}
              broadcastTaskEvent("TASK_UPDATED", requestId, serverUpdated, params.note)
              return {
                success: true,
                message: data.message || "Cập nhật tiến độ thành công!",
                updatedRequest: serverUpdated,
              }
            }
            return {
              success: true,
              message: data.message || "Cập nhật tiến độ thành công!",
              updatedRequest: updatedReq,
            }
          }
          if (envConfig.isLocal && (data.status === "unauthorized" || data.status === "forbidden")) {
            return {
              success: true,
              message: "Đã cập nhật tiến độ vào bộ nhớ nội bộ (Chế độ Local Dev)!",
              updatedRequest: updatedReq,
            }
          }
          if (data.status === "unauthorized") {
            handleSessionExpired(data.message, payload.session_token)
          }
          if (!isLatest()) {
            return { success: true, superseded: true, message: "Superseded", updatedRequest: updatedReq }
          }
          return { success: false, message: data.message || "Không thể cập nhật trên Google Sheet." }
        },
        { coalesceKey: params.coalesce_key }
      )

      if (enqueueResult.superseded) {
        return {
          success: true,
          superseded: true,
          message: "Superseded by newer action",
          updatedRequest: updatedReq,
        }
      }
      return enqueueResult.result!
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err)
      return {
        success: false,
        message: `Lỗi đồng bộ Google Sheet: ${errorMsg}`,
      }
    }
  }

  return {
    success: true,
    message: "Đã cập nhật tiến độ và ghi nhận nhật ký thành công!",
  }
}

const inflightSingleTaskMap = new Map<string, Promise<UXRequest | null>>()
const lastSingleTaskFetchTimes = new Map<string, number>()

/**
 * Tải và đối chiếu cập nhật của riêng một bài toán (dùng cho Smart Poller khi mở Task Drawer)
 */
export async function fetchSingleTaskUpdate(requestId: string): Promise<UXRequest | null> {
  if (!requestId) return null
  if (isTaskMutationBusy(requestId)) return null

  const seqBefore = getTaskMutationSeq(requestId)

  // Fast throttle: If fetched recently (< 3000ms), return memory or cached copy
  const now = Date.now()
  const lastFetched = lastSingleTaskFetchTimes.get(requestId) || 0
  if (now - lastFetched < 3000 && cachedRequestsMemory) {
    const memFound = cachedRequestsMemory.find((r) => r.request_id === requestId)
    if (memFound) return memFound
  }

  // Deduplicate inflight requests for the same task
  if (inflightSingleTaskMap.has(requestId)) {
    return inflightSingleTaskMap.get(requestId)!
  }

  const fetchPromise = (async () => {
    const config = getGoogleSheetConfig()
    if (!config.scriptUrl || !config.scriptUrl.trim()) {
      try {
        const cached = localStorage.getItem(getRequestsCacheKey())
        if (cached) {
          const list: UXRequest[] = JSON.parse(cached)
          const found = list.find((r) => r.request_id === requestId)
          if (found) {
            const storedV = getStoredTaskViewers(requestId)
            if ((!found.viewers || found.viewers.length === 0) && storedV.length > 0) {
              found.viewers = storedV
            }
            return found
          }
          return null
        }
      } catch {}
      return null
    }

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 10000)

    try {
      const url = resolveApiUrl(config.scriptUrl.trim())
      url.searchParams.set("action", "get_requests")
      url.searchParams.set("_t", Date.now().toString())

      const res = await fetch(url.toString(), {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      })

      if (res.ok) {
        const data = await res.json()
        if (data.status === "success" && Array.isArray(data.requests)) {
          if (isTaskMutationBusy(requestId) || getTaskMutationSeq(requestId) !== seqBefore) {
            return null
          }
          lastSingleTaskFetchTimes.set(requestId, Date.now())
          const normalized = normalizeRemoteRequestsPreservingNicknames(data.requests)
          cachedRequestsMemory = normalized
          try {
            localStorage.setItem(getRequestsCacheKey(), JSON.stringify(normalized))
          } catch {}
          const found = normalized.find((r: UXRequest) => r.request_id === requestId)
          if (found) {
            broadcastTaskEvent("TASK_UPDATED", requestId, found)
            return found
          }
        }
      }
    } catch (e) {
      console.warn("Could not fetch single task update:", e)
    } finally {
      clearTimeout(timeoutId)
    }

    return null
  })().finally(() => {
    inflightSingleTaskMap.delete(requestId)
  })

  inflightSingleTaskMap.set(requestId, fetchPromise)
  return fetchPromise
}

/**
 * Test connection to Google Apps Script Web App
 */
export async function testGoogleSheetConnection(scriptUrl: string): Promise<{
  connected: boolean
  message: string
  selectionsCount?: { products: number; request_types: number }
}> {
  if (!scriptUrl || !scriptUrl.trim()) {
    return { connected: false, message: "Vui lòng nhập URL Google Apps Script Web App" }
  }

  try {
    const url = resolveApiUrl(scriptUrl.trim())
    url.searchParams.set("action", "ping")

    const res = await fetch(url.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
    })

    if (!res.ok) {
      return { connected: false, message: `Lỗi máy chủ Google: HTTP ${res.status}` }
    }

    const data = await res.json()
    if (data.status === "success") {
      return {
        connected: true,
        message: data.message || "Kết nối Google Sheet thành công!",
        selectionsCount: {
          products: data.selections?.products?.length || 0,
          request_types: data.selections?.request_types?.length || 0,
        },
      }
    }
    return { connected: false, message: data.message || "Phản hồi không hợp lệ từ Google Sheet" }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    return {
      connected: false,
      message: `Không thể kết nối đến Web App: ${errorMsg}. Đảm bảo bạn đã Deploy Web App ở chế độ 'Anyone' (Bất kỳ ai).`,
    }
  }
}

/**
 * Trigger Auto-Projection on Google Apps Script Backend (Sync JSON Core -> Views)
 */
export async function syncProjectionsFromSheet(): Promise<{
  success: boolean
  message: string
  tasksCount?: number
  logsCount?: number
}> {
  const config = getGoogleSheetConfig()
  const scriptUrl = config?.scriptUrl

  if (!scriptUrl || !scriptUrl.trim()) {
    return {
      success: false,
      message: "Chưa cấu hình URL Google Apps Script Web App trong Cài đặt.",
    }
  }

  try {
    const session = getStoredSession()
    const res = await fetch(scriptUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "sync_projections",
        session_token: session?.sessionToken || "",
        csrf_token: session?.csrfToken || "",
      }),
    })

    if (!res.ok) {
      return {
        success: false,
        message: `Lỗi máy chủ Google: HTTP ${res.status}`,
      }
    }

    const data = await res.json()
    if (data.status === "success") {
      return {
        success: true,
        message: data.message || "Đồng bộ phân tách dữ liệu thành công!",
        tasksCount: data.result?.tasks?.tasksCount,
        logsCount: data.result?.tasks?.logsCount,
      }
    }
    return {
      success: false,
      message: data.message || "Không thể đồng bộ phân tách bảng.",
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      message: `Lỗi kết nối khi đồng bộ: ${errorMsg}`,
    }
  }
}

/**
 * Convert browser File to Base64 data string (without header)
 */
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = () => {
      const result = reader.result as string
      // Tách bỏ header "data:image/jpeg;base64," lấy chuỗi raw base64
      const base64 = result.includes(",") ? result.split(",")[1] : result
      resolve(base64)
    }
    reader.onerror = (error) => reject(error)
  })
}

/**
 * Lấy URL Thư mục gốc Google Drive lưu trữ hệ thống
 */
export function getDriveRootFolderUrl(): string {
  return ROOT_DRIVE_FOLDER_URL
}

/**
 * Bảng ánh xạ thư mục lưu trữ chuẩn hóa trên Google Drive (Taxonomy)
 */
const DRIVE_TAXONOMY_MAP: Record<string, string> = {
  "UX_AI_Chat_History": "01_AI_Chat_History",
  "chat": "01_AI_Chat_History",
  "UX_AI_Artifacts": "02_AI_Documents_Artifacts",
  "doc": "02_AI_Documents_Artifacts",
  "artifacts": "02_AI_Documents_Artifacts",
  "UX_Planner_Event_Attachments": "03_Event_Photos_Media",
  "event": "03_Event_Photos_Media",
  "event_photos": "03_Event_Photos_Media",
  "UX_Portal_Attachments": "04_Task_Attachments",
  "attachments": "04_Task_Attachments",
  "tasks": "04_Task_Attachments",
  "UX_Portal_Avatars": "05_User_Avatars",
  "avatars": "05_User_Avatars",
  "UX_Knowledge_Hub": "06_Knowledge",
  "knowledge": "06_Knowledge",
  "06_Knowledge": "06_Knowledge",
}

/**
 * Tải file đính kèm lên Google Drive (Theo quy hoạch chuẩn 5 thư mục)
 */
export async function uploadFileToDrive(
  file: File,
  folderName: string = "04_Task_Attachments"
): Promise<{
  success: boolean
  fileUrl?: string
  downloadUrl?: string
  directUrl?: string
  thumbnailUrl?: string
  fileId?: string
  fileName?: string
  fileSize?: number
  folderName?: string
  error?: string
}> {
  const config = getGoogleSheetConfig()
  const scriptUrl = config?.scriptUrl

  if (!scriptUrl || !scriptUrl.trim()) {
    // Fallback URL blob cục bộ nếu chưa kết nối Google Sheet
    return {
      success: true,
      fileUrl: URL.createObjectURL(file),
      fileName: file.name,
      fileSize: file.size,
      folderName,
    }
  }

  const normalizedFolder = DRIVE_TAXONOMY_MAP[folderName] || folderName

  try {
    const session = getStoredSession()
    const base64Data = await fileToBase64(file)
    const payload = {
      action: "upload_file",
      session_token: session?.sessionToken || "",
      csrf_token: session?.csrfToken || "",
      base64Data,
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      folderName: normalizedFolder,
    }

    const res = await fetch(scriptUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    })

    if (!res.ok) {
      throw new Error(`Google Apps Script trả về lỗi HTTP ${res.status}`)
    }

    const data = await res.json()
    if (data.status === "success") {
      const fileId = String(data.file_id || "").trim()
      return {
        success: true,
        fileUrl: data.file_url,
        downloadUrl: data.download_url,
        directUrl:
          data.direct_url ||
          (fileId ? `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}` : undefined),
        thumbnailUrl: data.thumbnail_url || (fileId ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1200` : undefined),
        fileId: fileId || undefined,
        fileName: data.file_name || file.name,
        fileSize: data.file_size || file.size,
        folderName: data.folder_name || normalizedFolder,
      }
    }
    return {
      success: false,
      error: data.message || "Không thể tải tệp lên Google Drive.",
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      error: `Lỗi tải file lên Drive: ${errorMsg}`,
    }
  }
}

/**
 * Khởi tạo & quy hoạch cây thư mục lưu trữ Google Drive (5 thư mục chuẩn)
 */
export async function initDriveFolderStructureOnCloud(): Promise<{
  success: boolean
  message: string
  rootFolderUrl?: string
  subFolders?: any[]
}> {
  const config = getGoogleSheetConfig()
  const scriptUrl = config?.scriptUrl

  if (!scriptUrl || !scriptUrl.trim()) {
    return {
      success: false,
      message: "Chưa cấu hình URL kết nối Google Apps Script.",
    }
  }

  try {
    const res = await fetch(scriptUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "init_drive_folders" }),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    return {
      success: data.status === "success",
      message: data.message || "Khởi tạo thư mục hoàn tất",
      rootFolderUrl: data.rootFolderUrl,
      subFolders: data.subFolders,
    }
  } catch (err: any) {
    return {
      success: false,
      message: `Lỗi kết nối: ${err.message || String(err)}`,
    }
  }
}

/**
 * Tải ảnh Avatar lên Google Drive (Folder: UX_Portal_Avatars) và tự động cập nhật vào Google Sheet
 */
export async function uploadAvatarToDrive(
  file: File,
  email: string
): Promise<{
  success: boolean
  avatarUrl?: string
  error?: string
}> {
  const config = getGoogleSheetConfig()
  const scriptUrl = config?.scriptUrl

  if (!scriptUrl || !scriptUrl.trim()) {
    // Persistent Base64 Data URL for Local/Offline Mode
    try {
      const b64 = await fileToBase64(file)
      const mime = file.type || "image/jpeg"
      return {
        success: true,
        avatarUrl: `data:${mime};base64,${b64}`,
      }
    } catch {
      return {
        success: true,
        avatarUrl: URL.createObjectURL(file),
      }
    }
  }

  try {
    const session = getStoredSession()
    const base64Data = await fileToBase64(file)
    const payload = {
      action: "upload_avatar",
      session_token: session?.sessionToken || "",
      csrf_token: session?.csrfToken || "",
      base64Data,
      email: email.trim().toLowerCase(),
      fileName: file.name,
      mimeType: file.type || "image/jpeg",
    }

    const res = await fetch(scriptUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    })

    if (!res.ok) {
      throw new Error(`Google Apps Script trả về lỗi HTTP ${res.status}`)
    }

    const data = await res.json()
    if (data.status === "success" && data.avatar_url) {
      return {
        success: true,
        avatarUrl: data.avatar_url,
      }
    }
    return {
      success: false,
      error: data.message || "Không thể tải Avatar lên Google Drive.",
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      error: `Lỗi tải Avatar lên Drive: ${errorMsg}`,
    }
  }
}

/**
 * Khởi tạo toàn bộ cấu trúc Google Sheet thông qua Apps Script Backend
 */
export async function initSheetsViaApi(): Promise<{ success: boolean; message: string; sheets_created?: string[] }> {
  const config = getGoogleSheetConfig()
  if (!config.scriptUrl) {
    return { success: false, message: "Chưa cấu hình Google Sheet Web App URL" }
  }

  try {
    const url = `${config.scriptUrl}${config.scriptUrl.includes("?") ? "&" : "?"}action=init_sheets`
    const res = await fetch(url)
    const data = await res.json()
    return {
      success: data.status === "success",
      message: data.message || "Đã khởi tạo cấu trúc Sheet thành công!",
      sheets_created: data.result?.sheets_created
    }
  } catch (err: any) {
    return { success: false, message: err.message || "Lỗi kết nối tới Google Apps Script" }
  }
}

/**
 * Đồng bộ danh sách nhân sự lên Google Sheet (RAW_SETTINGS, USERS, Users_View)
 */
export async function syncTeamMembersToSheet(
  members: any[],
  actorEmail?: string
): Promise<{ success: boolean; message: string; membersCount?: number }> {
  const config = getGoogleSheetConfig()
  const scriptUrl = config?.scriptUrl

  if (!scriptUrl || !scriptUrl.trim()) {
    return {
      success: false,
      message: "Chưa cấu hình Google Sheet Web App URL nên không thể đồng bộ nhân sự.",
      membersCount: members.length,
    }
  }

  try {
    const session = getStoredSession()
    const envConfig = getAppEnvironment()
    const isMockToken = !session?.sessionToken || session.sessionToken.startsWith("MOCK_") || session.sessionToken === "DEMO_TOKEN"

    if (envConfig.isLocal && isMockToken) {
      return {
        success: true,
        message: `Đã đồng bộ ${members.length} nhân sự vào bộ nhớ nội bộ (Chế độ Local Dev)!`,
        membersCount: members.length,
      }
    }

    const payload = {
      action: "sync_team_members",
      members,
      session_token: session?.sessionToken || "",
      csrf_token: session?.csrfToken || "",
      user_email: actorEmail || session?.teamsEmail || session?.personalEmail || "admin@mbbank.com.vn",
      updated_by: session?.displayName || "Admin Portal",
    }

    const res = await fetch(scriptUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    })

    if (!res.ok) {
      throw new Error(`Máy chủ Google Sheet trả về mã lỗi HTTP ${res.status}`)
    }

    const data = await res.json()
    if (data.status === "success") {
      saveGoogleSheetConfig({ lastSyncedAt: new Date().toISOString() })
      return {
        success: true,
        message: data.message || `Đã đồng bộ ${members.length} nhân sự lên Google Sheet thành công!`,
        membersCount: data.members_count || members.length,
      }
    }

    if (envConfig.isLocal && (data.status === "unauthorized" || data.status === "forbidden")) {
      return {
        success: true,
        message: `Đã đồng bộ ${members.length} nhân sự vào bộ nhớ nội bộ (Chế độ Local Dev)!`,
        membersCount: members.length,
      }
    }

    if (data.status === "unauthorized") {
      if (!envConfig.isLocal && !session?.sessionToken?.startsWith("MOCK_") && !session?.sessionToken?.startsWith("DEMO_")) {
        handleSessionExpired(data.message, session?.sessionToken);
      }
    }

    return {
      success: false,
      message: data.message || "Không thể đồng bộ nhân sự lên Google Sheet.",
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      message: `Lỗi đồng bộ nhân sự: ${errorMsg}`,
    }
  }
}

/**
 * Cập nhật Teams Webhook URL lên Google Apps Script Backend (yêu cầu quyền Admin - Item 2)
 */
export async function setTeamsWebhookToSheet(webhookUrl: string): Promise<{ success: boolean; message: string }> {
  const config = getGoogleSheetConfig()
  const scriptUrl = config?.scriptUrl
  if (!scriptUrl || !scriptUrl.trim()) {
    return { success: true, message: "Đã lưu Webhook URL nội bộ." }
  }

  try {
    const session = getStoredSession()
    const payload = {
      action: "set_teams_webhook",
      webhook_url: webhookUrl.trim(),
      session_token: session?.sessionToken || "",
      csrf_token: session?.csrfToken || "",
      user_email: session?.teamsEmail || session?.personalEmail || "",
    }

    const res = await fetch(scriptUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    })

    if (!res.ok) {
      throw new Error(`Máy chủ Google Sheet trả về mã lỗi HTTP ${res.status}`)
    }

    const data = await res.json()
    if (data.status === "success") {
      return { success: true, message: data.message || "Đã lưu Microsoft Teams Webhook URL thành công!" }
    }
    return { success: false, message: data.message || "Không thể lưu Microsoft Teams Webhook URL." }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    return { success: false, message: `Lỗi cấu hình Teams Webhook: ${errorMsg}` }
  }
}

/**
 * Làm sạch Node IA trước khi lưu lên Google Sheet:
 * - Bỏ qua thuộc tính runtime (metrics)
 * - Bỏ qua các thuộc tính undefined, null hoặc rỗng ("")
 * - Bỏ qua các mảng rỗng []
 * - Đệ quy làm sạch các node con (children)
 */
function sanitizeNodeForStorage(node: any): any {
  if (!node || typeof node !== "object") return node
  const clean: Record<string, any> = {}
  for (const [key, value] of Object.entries(node)) {
    if (key === "metrics") continue
    if (value === undefined || value === null || value === "") continue
    if (Array.isArray(value)) {
      if (value.length === 0) continue
      if (key === "children") {
        clean.children = value.map(sanitizeNodeForStorage)
      } else {
        clean[key] = value
      }
    } else if (typeof value === "object") {
      const cleanedObj = sanitizeNodeForStorage(value)
      if (Object.keys(cleanedObj).length > 0) {
        clean[key] = cleanedObj
      }
    } else {
      clean[key] = value
    }
  }
  return clean
}

function sanitizeIATrees(trees: Record<string, any>): Record<string, any> {
  if (!trees || typeof trees !== "object") return trees
  const clean: Record<string, any> = {}
  for (const [key, root] of Object.entries(trees)) {
    clean[key] = sanitizeNodeForStorage(root)
  }
  return clean
}

/**
 * Đồng bộ Master Data (Squads, Products, Phases, Form Config) lên Google Sheet
 */
export async function syncMasterDataToSheet(params: {
  squads?: any[]
  products?: any[]
  phases?: any[]
  selections?: any
  status_rules?: any[]
  audit_logs?: any[]
  rbac?: any
  nav_items?: any
  nav_order?: any
  form_config?: any
  ia_trees?: any
  session_policies?: any
  team_events?: any[]
  ai_artifacts?: any[]
  actorEmail?: string
}): Promise<{ success: boolean; message: string }> {
  const config = getGoogleSheetConfig()
  const scriptUrl = config?.scriptUrl

  if (!scriptUrl || !scriptUrl.trim()) {
    return {
      success: true,
      message: "Đã lưu cấu hình nội bộ (Chế độ Local).",
    }
  }

  try {
    const session = getStoredSession()
    const envConfig = getAppEnvironment()
    const isMockToken = !session?.sessionToken || session.sessionToken.startsWith("MOCK_") || session.sessionToken === "DEMO_TOKEN"

    if (envConfig.isLocal && isMockToken) {
      return {
        success: true,
        message: "Đã đồng bộ Master Data vào bộ nhớ nội bộ (Chế độ Local Dev)!",
      }
    }

    const sanitizedIATrees = params.ia_trees ? sanitizeIATrees(params.ia_trees) : undefined
    const payload = {
      action: "sync_master_data",
      ...params,
      session_token: session?.sessionToken || "",
      csrf_token: session?.csrfToken || "",
      ...(sanitizedIATrees ? { ia_trees: sanitizedIATrees } : {}),
      user_email: params.actorEmail || session?.teamsEmail || session?.personalEmail || "admin@mbbank.com.vn",
      updated_by: session?.displayName || "Admin Portal",
    }

    const res = await fetch(scriptUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    })

    if (!res.ok) {
      throw new Error(`Máy chủ Google Sheet trả về mã lỗi HTTP ${res.status}`)
    }

    const data = await res.json()
    if (data.status === "success") {
      saveGoogleSheetConfig({ lastSyncedAt: new Date().toISOString() })
      return {
        success: true,
        message: data.message || "Đã đồng bộ Master Data lên Google Sheet!",
      }
    }

    if (envConfig.isLocal && (data.status === "unauthorized" || data.status === "forbidden")) {
      return {
        success: true,
        message: "Đã đồng bộ Master Data vào bộ nhớ nội bộ (Chế độ Local Dev)!",
      }
    }

    if (data.status === "unauthorized") {
      if (!envConfig.isLocal && !session?.sessionToken?.startsWith("MOCK_") && !session?.sessionToken?.startsWith("DEMO_")) handleSessionExpired(data.message, session?.sessionToken)
    }

    return {
      success: false,
      message: data.message || "Không thể đồng bộ Master Data lên Google Sheet.",
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      message: `Lỗi đồng bộ Master Data: ${errorMsg}`,
    }
  }
}

/**
 * Tải Master Data (Squads, Products, Phases, Status Rules, Audit Logs, RBAC, Form Config) từ Google Sheet về máy
 */
export async function fetchMasterDataFromSheet(): Promise<{
  success: boolean
  message: string
  data?: {
    squads?: any[]
    products?: any[]
    phases?: any[]
    status_rules?: any[]
    audit_logs?: any[]
    rbac?: any
    nav_items?: any
    nav_order?: any
    selections?: any
    team_members?: any[]
    form_config?: any
    ia_trees?: any
    session_policies?: any
    team_events?: any[]
    ai_artifacts?: any[]
  }
}> {
  const config = getGoogleSheetConfig()
  const scriptUrl = config?.scriptUrl
  if (!scriptUrl || !scriptUrl.trim()) {
    return {
      success: false,
      message: "Chưa cấu hình Google Apps Script URL.",
    }
  }

  // 1. Ưu tiên gửi qua POST (text/plain) để tránh caching và URL query length limits
  const postController = new AbortController()
  const postTimeoutId = setTimeout(() => postController.abort(), 12000)
  try {
    const postRes = await fetch(scriptUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "get_master_data" }),
      signal: postController.signal,
    })

    if (postRes.ok) {
      const json = await postRes.json()
      if (json.status === "success") {
        return {
          success: true,
          message: "Tải Master Data từ Google Sheet thành công!",
          data: {
            squads: json.squads || json.master_data?.SQUADS_CONFIG,
            products: json.products || json.master_data?.PRODUCTS_CONFIG,
            phases: json.phases || json.master_data?.PHASES_CONFIG,
            status_rules: json.status_rules || json.master_data?.STATUS_RULES_CONFIG,
            audit_logs: json.audit_logs || json.master_data?.AUDIT_LOGS_CONFIG,
            rbac: json.rbac || json.master_data?.RBAC_CONFIG,
            nav_items: json.nav_items || json.master_data?.NAV_ITEMS_CONFIG,
            nav_order: json.nav_order || json.master_data?.NAV_ORDER_CONFIG,
            selections: json.selections || json.master_data?.SELECTIONS_CONFIG,
            team_members: json.team_members || json.master_data?.USERS_LIST,
            form_config: json.form_config || json.master_data?.FORM_CONFIG,
            ia_trees: json.ia_trees || json.master_data?.IA_TREES_DATA,
            session_policies: json.session_policies || json.master_data?.SESSION_POLICIES_CONFIG,
            team_events: json.team_events || json.master_data?.TEAM_EVENTS_CONFIG,
            ai_artifacts: json.ai_artifacts || json.master_data?.AI_ARTIFACTS_CONFIG,
          },
        }
      }
    }
  } catch (err) {
    console.warn("Could not fetch master data via POST, trying GET...", err)
  } finally {
    clearTimeout(postTimeoutId)
  }

  // 2. Dự phòng qua GET. Nếu gateway cùng origin bị 504, tự chuyển sang
  // Apps Script trực tiếp để máy mới vẫn nhận cấu hình Admin.
  let lastGetError: unknown = new Error("Không thể tải Master Data từ Google Sheet.")
  const masterReadEndpoints =
    config.fallbackScriptUrl && config.fallbackScriptUrl !== scriptUrl
      ? [config.fallbackScriptUrl]
      : getRequestReadEndpoints(config)
  for (const endpoint of masterReadEndpoints) {
    const url = resolveApiUrl(endpoint)
    url.searchParams.set("action", "get_master_data")
    url.searchParams.set("t", String(Date.now()))
    const controller = new AbortController()
    const isSameOriginGateway =
      typeof window !== "undefined" && url.origin === window.location.origin
    const timeoutId = setTimeout(() => controller.abort(), isSameOriginGateway ? 12000 : 25000)

    try {
      const res = await fetch(url.toString(), {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
      })
      const responseText = await res.text()
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${responseText.slice(0, 160)}`)
      const json = JSON.parse(responseText)
      if (json.status === "success") {
        return {
          success: true,
          message: "Tải Master Data từ Google Sheet thành công!",
          data: {
            squads: json.squads || json.master_data?.SQUADS_CONFIG,
            products: json.products || json.master_data?.PRODUCTS_CONFIG,
            phases: json.phases || json.master_data?.PHASES_CONFIG,
            status_rules: json.status_rules || json.master_data?.STATUS_RULES_CONFIG,
            audit_logs: json.audit_logs || json.master_data?.AUDIT_LOGS_CONFIG,
            rbac: json.rbac || json.master_data?.RBAC_CONFIG,
            nav_items: json.nav_items || json.master_data?.NAV_ITEMS_CONFIG,
            nav_order: json.nav_order || json.master_data?.NAV_ORDER_CONFIG,
            selections: json.selections || json.master_data?.SELECTIONS_CONFIG,
            team_members: json.team_members || json.master_data?.USERS_LIST,
            form_config: json.form_config || json.master_data?.FORM_CONFIG,
            ia_trees: json.ia_trees || json.master_data?.IA_TREES_DATA,
            session_policies: json.session_policies || json.master_data?.SESSION_POLICIES_CONFIG,
            team_events: json.team_events || json.master_data?.TEAM_EVENTS_CONFIG,
            ai_artifacts: json.ai_artifacts || json.master_data?.AI_ARTIFACTS_CONFIG,
          },
        }
      }
      lastGetError = new Error(json.message || "Không thể tải Master Data từ Google Sheet.")
    } catch (error) {
      lastGetError = error
    } finally {
      clearTimeout(timeoutId)
    }
  }

  const errorMsg = lastGetError instanceof Error ? lastGetError.message : String(lastGetError)
  return {
    success: false,
    message: `Lỗi kết nối Google Sheet: ${errorMsg}`,
  }
}

/**
 * Đồng bộ cấu hình Form tiếp nhận yêu cầu UX lên Google Sheet (RAW_SETTINGS -> FORM_CONFIG)
 */
export async function syncFormConfigToSheet(
  formConfig: any,
  actorEmail?: string
): Promise<{ success: boolean; message: string }> {
  return syncMasterDataToSheet({
    form_config: formConfig,
    actorEmail,
  })
}

/**
 * Tải cấu hình Form tiếp nhận yêu cầu UX từ Google Sheet (RAW_SETTINGS -> FORM_CONFIG)
 */
export async function fetchFormConfigFromSheet(): Promise<{
  success: boolean
  message: string
  formConfig?: any
}> {
  const res = await fetchMasterDataFromSheet()
  if (res.success && res.data?.form_config) {
    return {
      success: true,
      message: "Tải cấu hình Form từ Google Sheet thành công!",
      formConfig: res.data.form_config,
    }
  }
  return {
    success: false,
    message: res.message || "Chưa có cấu hình Form trong RAW_SETTINGS trên Google Sheet.",
  }
}

function parseCsvSimple(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [""]
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    const next = text[i + 1]
    if (c === '"') {
      if (inQuotes && next === '"') {
        row[row.length - 1] += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (c === "," && !inQuotes) {
      row.push("")
    } else if ((c === "\r" || c === "\n") && !inQuotes) {
      if (c === "\r" && next === "\n") i++
      rows.push(row)
      row = [""]
    } else {
      row[row.length - 1] += c
    }
  }
  if (row.length > 1 || (row.length === 1 && row[0].trim() !== "")) {
    rows.push(row)
  }
  return rows
}

/**
 * Lấy danh sách nhân sự từ Google Sheet (Ưu tiên Apps Script Web App vì chứa 100% JSON squads & products trong RAW_SETTINGS)
 */
export async function fetchTeamMembersFromSheet(): Promise<any[] | null> {
  const config = getGoogleSheetConfig()
  const scriptUrl = config?.scriptUrl
  const sheetId = config?.sheetId || "1gpe5W7whAMxIZLjsjVxEW23vcaa9ny0m9Qj327zKYzw"

  // 1. ƯU TIÊN SỐ 1: Thử qua POST text/plain tới Apps Script Web App (action: get_team_members)
  // Đây là nơi đọc từ RAW_SETTINGS (USERS_LIST) có đầy đủ mảng squads, products, vai trò, avatar
  if (scriptUrl && scriptUrl.trim()) {
    try {
      const res = await fetch(scriptUrl.trim(), {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "get_team_members" }),
      })

      if (res.ok) {
        const data = await res.json()
        const list = data.members || data.users || []
        if (data.status === "success" && Array.isArray(list) && list.length > 0) {
          return list
        }
      }
    } catch (e) {
      console.warn("Could not fetch team members via POST, trying GET...", e)
    }

    // 2. Thử qua GET URL Query Params
    try {
      const url = resolveApiUrl(scriptUrl.trim())
      url.searchParams.set("action", "get_team_members")
      url.searchParams.set("_t", Date.now().toString())

      const res = await fetch(url.toString(), {
        method: "GET",
        headers: { Accept: "application/json" },
      })

      if (res.ok) {
        const data = await res.json()
        const list = data.members || data.users || []
        if (data.status === "success" && Array.isArray(list) && list.length > 0) {
          return list
        }
      }
    } catch (e) {
      console.warn("Could not fetch team members from Google Sheet via GET:", e)
    }
  }

  // 3. Dự phòng qua GViz CSV sheet USERS (Khi Apps Script không phản hồi)
  // GIỮ NGUYÊN squads & products đã có từ bộ nhớ thay vì gán đè bừa bãi "All Squads"
  if (sheetId && sheetId.trim()) {
    try {
      const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId.trim()}/gviz/tq?tqx=out:csv&sheet=USERS&_t=${Date.now()}`
      const res = await fetch(gvizUrl)
      if (res.ok) {
        const text = await res.text()
        const rows = parseCsvSimple(text)
        if (rows.length > 1) {
          // Lấy cấu hình nhân sự hiện tại trong máy để giữ lại squads & products
          const existingMap = new Map<string, any>()
          try {
            const savedLocal = localStorage.getItem("mbbank_admin_team") || localStorage.getItem("mbbank_team_members")
            if (savedLocal) {
              const parsed = JSON.parse(savedLocal)
              if (Array.isArray(parsed)) {
                for (const m of parsed) {
                  const key1 = (m.email || "").trim().toLowerCase()
                  const key2 = (m.teamsEmail || "").trim().toLowerCase()
                  const key3 = (m.name || "").trim().toLowerCase()
                  if (key1) existingMap.set(key1, m)
                  if (key2) existingMap.set(key2, m)
                  if (key3) existingMap.set(key3, m)
                }
              }
            }
          } catch {}

          const members: any[] = []
          for (let i = 1; i < rows.length; i++) {
            const r = rows[i]
            if (!r[0] && !r[2] && !r[3]) continue
            const rawRole = (r[5] || "Designer").trim()
            let role = "Designer"
            if (rawRole.toLowerCase().includes("admin")) role = "Admin"
            else if (rawRole.toLowerCase().includes("owner")) role = "Design Owner"
            else if (rawRole.toLowerCase().includes("po")) role = "PO"
            else if (rawRole.toLowerCase().includes("business") || rawRole.toLowerCase().includes("biz")) role = "Business"
            else role = "Designer"

            const rawEmail = (r[3] || r[2] || "").trim()
            const name = (r[0] || "Thành viên UX").trim()
            const existing = existingMap.get(rawEmail.toLowerCase()) || existingMap.get(name.toLowerCase())

            const teamsEmail = (r[3] && String(r[3]).trim()) ? String(r[3]).trim() : (existing?.teamsEmail || "").trim()
            const personalEmail = (r[2] && String(r[2]).trim()) ? String(r[2]).trim() : (existing?.personalEmail || "").trim()
            const email = teamsEmail || personalEmail || rawEmail || ""

            members.push({
              id: existing?.id || `mem-${i}`,
              name: name,
              avatarUrl: r[1] || existing?.avatarUrl || "",
              personalEmail: personalEmail,
              teamsEmail: teamsEmail,
              email: email,
              status: r[4] || existing?.status || "Active",
              role: role,
              squad: existing?.squad || (existing?.squads && existing.squads[0]) || (role === "Admin" || role === "Design Owner" ? "All Squads" : "Chưa phân bổ"),
              squads: existing?.squads && existing.squads.length > 0 ? existing.squads : (role === "Admin" || role === "Design Owner" ? ["All Squads"] : ["Chưa phân bổ"]),
              products: existing?.products && existing.products.length > 0 ? existing.products : (role === "Admin" || role === "Design Owner" ? ["Toàn hàng"] : ["Chưa gán"]),
              capacityLimit: existing?.capacityLimit || 8,
              activeTasks: existing?.activeTasks || 0,
              permissions: existing?.permissions || {
                canAssign: role === "Admin" || role === "Design Owner",
                canApprovePo: true,
                canExport: true,
                canManageSystem: role === "Admin",
              },
              sessionPolicy: (r[12] && (r[12] === "sliding_24h" || r[12] === "fixed_8h" || r[12] === "inherit"))
                ? r[12]
                : (existing?.sessionPolicy || "inherit"),
            })
          }
          if (members.length > 0) {
            return members
          }
        }
      }
    } catch (e) {
      console.warn("Could not fetch team members directly via GViz:", e)
    }
  }

  return null
}

/**
 * Đồng bộ toàn bộ các cuộc trò chuyện của người dùng lên Google Drive & Google Sheet
 */
export async function syncUserChatThreadsToCloud(params: {
  userEmail: string
  userName?: string
  threads: any[]
}): Promise<{ success: boolean; message: string; file_id?: string }> {
  const config = getGoogleSheetConfig()
  const scriptUrl = config?.scriptUrl

  if (!scriptUrl || !scriptUrl.trim()) {
    return {
      success: true,
      message: "Chế độ Local: Đã lưu trên bộ nhớ trình duyệt.",
    }
  }

  try {
    const session = getStoredSession()
    const payload = {
      action: "save_chat_threads",
      session_token: session?.sessionToken || "",
      csrf_token: session?.csrfToken || "",
      user_email: params.userEmail,
      user_name: params.userName || session?.displayName || "",
      threads: params.threads,
    }

    const res = await fetch(scriptUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
    })

    if (!res.ok) {
      throw new Error(`Máy chủ Google Apps Script trả về lỗi HTTP ${res.status}`)
    }

    const data = await res.json()
    if (data.status === "success") {
      return {
        success: true,
        message: data.message || "Đồng bộ lịch sử chat lên Google Drive thành công!",
        file_id: data.file_id,
      }
    }
    if (data.status === "unauthorized") {
      const isLocalHost = typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" || window.location.hostname === "0.0.0.0")
      if (!isLocalHost && !session?.sessionToken?.startsWith("MOCK_") && !session?.sessionToken?.startsWith("DEMO_")) {
        handleSessionExpired(data.message, session?.sessionToken)
      }
    }
    return {
      success: false,
      message: data.message || "Lỗi khi lưu lịch sử chat lên máy chủ.",
    }
  } catch (err: any) {
    console.error("[syncUserChatThreadsToCloud] Error:", err)
    return {
      success: false,
      message: err.message || "Không thể kết nối đến máy chủ Google Drive.",
    }
  }
}

/**
 * Tải danh sách các cuộc trò chuyện của người dùng từ Google Drive
 */
export async function fetchUserChatThreadsFromCloud(
  userEmail: string
): Promise<{ success: boolean; threads: any[]; message?: string }> {
  const config = getGoogleSheetConfig()
  const scriptUrl = config?.scriptUrl

  if (!scriptUrl || !scriptUrl.trim()) {
    return {
      success: false,
      threads: [],
      message: "Chưa cấu hình URL Google Apps Script.",
    }
  }

  // 1. Thử POST trước
  try {
    const session = getStoredSession()
    const payload = {
      action: "get_chat_threads",
      session_token: session?.sessionToken || "",
      csrf_token: session?.csrfToken || "",
      user_email: userEmail,
    }

    const postController = new AbortController()
    const postTimeout = setTimeout(() => postController.abort(), 12000)

    const postRes = await fetch(scriptUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      signal: postController.signal,
    })
    clearTimeout(postTimeout)

    if (postRes.ok) {
      const data = await postRes.json()
      if (data.status === "success" && Array.isArray(data.threads)) {
        return {
          success: true,
          threads: data.threads,
        }
      }
      if (data.status === "unauthorized" || data.status === "forbidden") {
        const isLocalHost = typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" || window.location.hostname === "0.0.0.0")
        if (data.status === "unauthorized" && !isLocalHost && !session?.sessionToken?.startsWith("MOCK_") && !session?.sessionToken?.startsWith("DEMO_")) {
          handleSessionExpired(data.message, session?.sessionToken)
        }
        return {
          success: false,
          threads: [],
          message: data.message || "Không có quyền tải lịch sử chat.",
        }
      }
    }
  } catch (e) {
    console.warn("[fetchUserChatThreadsFromCloud] Authenticated POST failed.", e)
  }

  return {
    success: false,
    threads: [],
    message: "Không thể lấy lịch sử chat từ máy chủ Google Drive.",
  }
}
