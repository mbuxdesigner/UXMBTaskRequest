import type { UXRequest } from "../data/mockData.ts"
import { getRequestPendingClassification } from "../config/statusConfig.ts"

export type TaskGroupId = "overload" | "unassigned" | "running" | "pending" | "completed" | "frozen_rejected"

export function parseEndOfDayMs(dateStr?: string): number {
  if (!dateStr || !dateStr.trim()) return 0
  const trimmed = dateStr.trim()

  // 1. DD/MM/YYYY hoặc DD/MM/YYYY HH:mm:ss
  const dmyMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/)
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10)
    const month = parseInt(dmyMatch[2], 10) - 1
    const year = parseInt(dmyMatch[3], 10)
    const hasTime = Boolean(dmyMatch[4])
    const hour = hasTime ? parseInt(dmyMatch[4], 10) : 23
    const minute = hasTime ? parseInt(dmyMatch[5], 10) : 59
    const second = dmyMatch[6] ? parseInt(dmyMatch[6], 10) : (hasTime ? 0 : 59)
    return new Date(year, month, day, hour, minute, second, hasTime ? 0 : 999).getTime()
  }

  // 2. YYYY-MM-DD hoặc ISO
  const ymdMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/)
  if (ymdMatch) {
    const year = parseInt(ymdMatch[1], 10)
    const month = parseInt(ymdMatch[2], 10) - 1
    const day = parseInt(ymdMatch[3], 10)
    const hasTime = Boolean(ymdMatch[4])
    const hour = hasTime ? parseInt(ymdMatch[4], 10) : 23
    const minute = hasTime ? parseInt(ymdMatch[5], 10) : 59
    const second = ymdMatch[6] ? parseInt(ymdMatch[6], 10) : (hasTime ? 0 : 59)
    return new Date(year, month, day, hour, minute, second, hasTime ? 0 : 999).getTime()
  }

  const parsed = new Date(trimmed).getTime()
  return isNaN(parsed) ? 0 : parsed
}

export function getTaskGroup(r: UXRequest): TaskGroupId {
  const status = (r.status || "").toLowerCase().trim()
  const progress = typeof r.progress === "number" ? r.progress : 0
  const phaseLower = (r.current_phase || "").toLowerCase().trim()
  const pendingInfo = getRequestPendingClassification(r)

  // 1. Tạm dừng & Từ chối (Toàn bộ task reject và freeze / tạm dừng)
  const isRejectOrFreeze =
    pendingInfo.type === "rejected" ||
    pendingInfo.type === "frozen" ||
    status === "từ chối" ||
    status === "rejected" ||
    status === "tạm dừng" ||
    status === "freeze" ||
    status === "frozen" ||
    Boolean(r.rejected_reason && status !== "đang thực hiện" && status !== "hoàn thành" && status !== "done") ||
    Boolean(r.freeze_reason && status !== "đang thực hiện" && status !== "hoàn thành" && status !== "done")

  if (isRejectOrFreeze) {
    return "frozen_rejected"
  }

  // 2. Hoàn thành (Chỉ các task thực sự hoàn thành/done/progress >= 100)
  if (
    status === "hoàn thành" ||
    status === "done" ||
    progress >= 100
  ) {
    return "completed"
  }

  // 3. Pending (Chờ PO duyệt nghiệm thu / phản hồi):
  // User: "chỗ danh sách task pending thì vẫn ở cụm pending"
  // Ưu tiên cao hơn Overload: các bài toán đang Pending luôn nằm ở cụm Pending
  const isPendingTask =
    pendingInfo.isPending ||
    status === "pending" ||
    status === "po pending" ||
    status === "đã gửi po" ||
    status === "chờ duyệt" ||
    status === "chờ phản hồi" ||
    Boolean(r.pending_reason && r.pending_reason.trim())

  if (isPendingTask) {
    return "pending"
  }

  // 4. Overload (Theo quy tắc mới):
  // Loại 1: Thuộc trạng thái/khâu "Chờ xác nhận" và ngày hiện tại > ngày release
  const isChoXacNhan =
    phaseLower.includes("chờ xác nhận") ||
    phaseLower.startsWith("1.") ||
    status === "chờ xác nhận" ||
    status === "1. chờ xác nhận"
  const releaseDateStr = r.release_date || r.expected_deadline
  const releaseMs = parseEndOfDayMs(releaseDateStr)
  const isReleaseOverdue = isChoXacNhan && releaseMs > 0 && Date.now() > releaseMs

  // Loại 2: Thuộc các trạng thái/khâu "Wireframe" hoặc "UI Design" và ngày hiện tại > ngày designer chọn ngày gửi
  const isNghiemThuUI = phaseLower.includes("nghiệm thu") || phaseLower.startsWith("6.")
  const isWireframeOrUI =
    !isNghiemThuUI &&
    (
      phaseLower.includes("wireframe") ||
      phaseLower.startsWith("3.") ||
      phaseLower.includes("ui design") ||
      phaseLower === "ui" ||
      phaseLower.startsWith("4.") ||
      status.includes("wireframe") ||
      status.includes("ui design")
    )
  const designerDateStr = r.design_deadline
  const designerDateMs = parseEndOfDayMs(designerDateStr)
  const isDesignerDateOverdue = isWireframeOrUI && designerDateMs > 0 && Date.now() > designerDateMs

  const isExplicitBlocked = status === "bị chặn" || status === "blocked" || status.includes("overload") || status.includes("quá tải")

  if (isReleaseOverdue || isDesignerDateOverdue || isExplicitBlocked) {
    return "overload"
  }

  // 5. Chờ xác nhận (Chưa có Designer hoặc khâu tiếp nhận/phân loại/chờ xác nhận)
  const isUnassigned =
    !r.assigned_designer ||
    r.assigned_designer === "Chưa phân công" ||
    r.assigned_designer === "Unassigned" ||
    r.assigned_designer === "Đang phân công" ||
    r.assigned_designer.trim() === ""
  const isTriage =
    status === "đang phân loại" ||
    status === "chờ tiếp nhận" ||
    status === "phân loại" ||
    status === "chờ phân bổ" ||
    status === "chờ xác nhận" ||
    status === "1. chờ xác nhận" ||
    status === "mới tạo" ||
    phaseLower === "phân loại" ||
    phaseLower === "chờ tiếp nhận" ||
    phaseLower === "chờ xác nhận" ||
    phaseLower === "1. chờ xác nhận"
  if (isUnassigned || isTriage) {
    return "unassigned"
  }

  // 6. Đang thực hiện (Tất cả các task còn lại)
  return "running"
}

export function isDoingTask(r: UXRequest): boolean {
  const group = getTaskGroup(r)
  return group === "overload" || group === "unassigned" || group === "running"
}
