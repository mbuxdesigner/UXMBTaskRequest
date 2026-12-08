import {
  mockSquads,
  Squad,
  UXRequest,
  getRequestDisplayTitle,
  buildPhases,
} from "../data/mockData"
import {
  logRequestToGoogleSheet,
  fetchSelectionsFromSheet,
  fetchRequestsFromSheet,
  normalizeSheetRequest,
  updateTaskProgressInSheet,
  deduplicateTaskIds,
  SelectionsData,
  isLastRemoteFetchSuccessful,
} from "../services/googleSheetService"
import { getAppEnvironment } from "../config/googleSheetConfig"
import { searchProtectedData } from "../services/otpAuthService"
import { broadcastTaskEvent } from "../services/realtimeSyncService"

export { isLastRemoteFetchSuccessful }

export async function fetchRequests(forceRefresh = false): Promise<UXRequest[]> {
  return fetchRequestsFromSheet(forceRefresh)
}

export async function fetchSquads(forceRefresh = false): Promise<Squad[]> {
  const [selections, requests] = await Promise.all([
    fetchSelectionsFromSheet(forceRefresh),
    fetchRequestsFromSheet(forceRefresh),
  ])

  const baseSquads = selections.squads && selections.squads.length > 0
    ? selections.squads
    : [...mockSquads]

  // Compute active & queued tasks dynamically from REAL Google Sheet requests
  return baseSquads.map((squad: any) => {
    const squadName = (squad?.squad_name || squad?.name || "").trim()
    const matchingRequests = requests.filter(
      (r) =>
        (squadName && r.preferred_squad && r.preferred_squad.toLowerCase() === squadName.toLowerCase()) ||
        (squadName && r.product && r.product.toLowerCase() === squadName.toLowerCase())
    )

    const activeRequests = matchingRequests.filter((r) => r.status === "Đang thực hiện")
    const queuedRequests = matchingRequests.filter((r) => r.status === "Đang phân loại" || r.status === "Chờ tiếp nhận")

    return {
      ...squad,
      squad_id: squad.squad_id || squad.id || `sq-${squadName}`,
      squad_name: squadName || "Squad",
      product_id: squad.product_id || squad.productId || "",
      product_name: squad.product_name || squad.productName || "",
      domain: squad.domain || "",
      active_tasks: activeRequests.length,
      queued_tasks: queuedRequests.length,
      capacity_threshold: squad.capacity_threshold || squad.capacityThreshold || 6,
      ux_owner: squad.ux_owner || squad.leadDesigner || "",
      active_task_titles: activeRequests.map(getRequestDisplayTitle),
      queued_task_titles: queuedRequests.map(getRequestDisplayTitle),
    }
  })
}

export async function fetchFormSelections(): Promise<SelectionsData> {
  return fetchSelectionsFromSheet()
}

export async function searchRequests(query: string): Promise<UXRequest[]> {
  const q = query.toLowerCase().trim()
  if (!q) return []

  // If user has a valid Teams OTP session, use the secure backend search
  const secureResult = await searchProtectedData(q)
  if (secureResult.success && secureResult.data && secureResult.data.length > 0) {
    return secureResult.data.map((item: any) =>
      normalizeSheetRequest({
        request_id: item.id || item.request_id,
        title: item.title,
        nickname: item.nickname,
        product: item.product,
        ux_owner: item.ux_owner,
        assigned_designer: item.assigned_designer,
        design_owner: item.design_owner,
        status: item.status,
        release_date: item.release_date || item.expected_deadline,
        description: item.description,
        doc_link: item.doc_link,
        requester_email: item.requester_email,
        phases: item.phases,
        latest_update: item.latest_update,
        submitted_at: item.submitted_at,
        task_updates: item.task_updates,
      })
    )
  }

  // Fallback to locally cached requests
  const allRequests = await fetchRequestsFromSheet()

  return allRequests.filter((r) => {
    const id = (r.request_id || "").toLowerCase()
    const email = (r.requester_email || "").toLowerCase()
    const designer = (r.assigned_designer || "").toLowerCase()
    const owner = (r.design_owner || "").toLowerCase()
    const title = (r.title || "").toLowerCase()
    const nickname = (r.nickname || "").toLowerCase()
    const product = (r.product || "").toLowerCase()
    const squad = (r.preferred_squad || r.squad_name || "").toLowerCase()
    const journey = (r.feature_journey || "").toLowerCase()

    return (
      id.includes(q) ||
      email.includes(q) ||
      designer.includes(q) ||
      owner.includes(q) ||
      title.includes(q) ||
      nickname.includes(q) ||
      product.includes(q) ||
      squad.includes(q) ||
      journey.includes(q)
    )
  })
}

export async function fetchRequest(id: string): Promise<UXRequest | null> {
  const allRequests = await fetchRequestsFromSheet()
  const targetId = id.toLowerCase().trim()
  return (
    allRequests.find((r) => (r.request_id || "").toLowerCase().trim() === targetId) ?? null
  )
}

export async function submitRequest(data: Record<string, unknown>): Promise<{
  requestId: string
  googleSheetResult: { success: boolean; message: string }
}> {
  const envConfig = getAppEnvironment()
  const isTest = envConfig.appEnv !== "production"
  const now = new Date()
  const formattedDate = `${String(now.getDate()).padStart(2, "0")}/${String(
    now.getMonth() + 1,
  ).padStart(2, "0")}/${now.getFullYear()}`

  const rawTitle = String(data.title || "Yêu cầu thiết kế UX").trim()
  const finalTitle = isTest
    ? rawTitle.startsWith("[TEST]")
      ? rawTitle
      : `[TEST] ${rawTitle}`
    : rawTitle

  // Initial ID placeholder
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`
  const initialId = isTest
    ? `REQ-TEST-${ymd}-${Math.floor(100 + Math.random() * 900)}`
    : `UXMB-PENDING`

  // Log to Google Sheet first to get the official atomic sequential Request ID
  const fullPayload = {
    ...data,
    title: finalTitle,
    request_id: initialId,
    submitted_at: formattedDate,
    client_environment: envConfig.appEnv,
    is_test: isTest,
  }

  const googleSheetResult = await logRequestToGoogleSheet(fullPayload)
  
  // Use the server-assigned sequential ID from Google Sheet (UXMB-001, UXMB-002...), or fallback to timestamp
  const finalRequestId = (googleSheetResult.requestId && !googleSheetResult.requestId.includes("PENDING"))
    ? googleSheetResult.requestId
    : isTest
    ? initialId
    : `UXMB-${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${Math.floor(100 + Math.random() * 900)}`

  // Create complete local request object and cache immediately in localStorage
  const newRequest: UXRequest = normalizeSheetRequest({
    ...data,
    request_id: finalRequestId,
    title: finalTitle,
    submitted_at: formattedDate,
    last_updated: formattedDate,
    client_environment: envConfig.appEnv,
    is_test: isTest,
    current_phase: "Chờ xác nhận",
    status: "Chờ xác nhận",
    progress: 10,
    phases: buildPhases("Chờ xác nhận"),
    latest_update: {
      date: formattedDate,
      phase: "Chờ xác nhận",
      message: "Yêu cầu đã được ghi nhận trên hệ thống và đang chờ xác nhận xử lý.",
    },
    deliverables: data.deliverables || (typeof data.figma_url === "string" && !data.figma_url.includes("viewpage") ? { figma_url: data.figma_url } : {}),
  })

  // Prepend to localStorage cache so it shows up in "Tra cứu", "Quản lý", and "Tổng quan" immediately
  try {
    const cached = localStorage.getItem("ux_portal_real_requests")
    const existingList: UXRequest[] = cached ? JSON.parse(cached) : []
    const updated = deduplicateTaskIds([newRequest, ...existingList.filter((r) => r.request_id !== finalRequestId)])
    localStorage.setItem("ux_portal_real_requests", JSON.stringify(updated))
    // Broadcast real-time 0ms task creation event across tabs and listeners
    broadcastTaskEvent("TASK_CREATED", finalRequestId, newRequest, "Bài toán mới được tạo")
  } catch (e) {
    console.warn("Could not cache new request locally:", e)
  }

  return {
    requestId: finalRequestId,
    googleSheetResult,
  }
}

export async function updateTaskProgress(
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
    planned_work_date?: string
    coalesce_key?: string
  }
) {
  return updateTaskProgressInSheet(requestId, params)
}
