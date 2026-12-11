import type {
  CanvasEdge,
  CanvasFillPreset,
  CanvasFreehandStroke,
  CanvasNode,
  CanvasNodeType,
  KnowledgeCanvasData,
} from "@/types/knowledge"

export const FILL_PRESETS: Record<
  CanvasFillPreset,
  { label: string; bg: string; text: string; border: string; swatch: string }
> = {
  transparent: {
    label: "Trắng",
    bg: "#ffffff",
    text: "#0f172a",
    border: "#cbd5e1",
    swatch: "#ffffff",
  },
  amber: {
    label: "Vàng",
    bg: "#fef3c7",
    text: "#78350f",
    border: "#fcd34d",
    swatch: "#f59e0b",
  },
  blue: {
    label: "Xanh dương",
    bg: "#dbeafe",
    text: "#1e3a8a",
    border: "#93c5fd",
    swatch: "#3b82f6",
  },
  coral: {
    label: "Hồng đỏ",
    bg: "#ffe4e6",
    text: "#881337",
    border: "#fda4af",
    swatch: "#f43f5e",
  },
  green: {
    label: "Xanh lá",
    bg: "#dcfce7",
    text: "#14532d",
    border: "#86efac",
    swatch: "#22c55e",
  },
  violet: {
    label: "Tím",
    bg: "#ede9fe",
    text: "#4c1d95",
    border: "#c4b5fd",
    swatch: "#8b5cf6",
  },
  slate: {
    label: "Xám nhạt",
    bg: "#f1f5f9",
    text: "#1e293b",
    border: "#cbd5e1",
    swatch: "#94a3b8",
  },
}

export const STROKE_SWATCHES = [
  "#334155",
  "#ef4444",
  "#16a34a",
  "#2563eb",
  "#d97706",
  "#7c3aed",
  "transparent",
] as const

export type ResolvedShapeKind = "frame" | "rect" | "diamond" | "ellipse" | "sticky" | "text"

export interface ResolvedNodeVisuals {
  shapeKind: ResolvedShapeKind
  width: number
  height: number
  fill: CanvasFillPreset
  stroke: string
  strokeStyle: "solid" | "dashed" | "dotted"
  fontSize: "sm" | "md" | "lg"
  opacity: number
}

function normalizeLegacyStroke(rawStroke: string | undefined, fallback: string, isFrame = false): string {
  if (!rawStroke) return fallback
  const lower = rawStroke.toLowerCase()
  if (lower === "#e2e8f0" || lower === "#cbd5e1") return isFrame ? "#cbd5e1" : "#334155"
  if (lower === "#4b5563" && isFrame) return "#cbd5e1"
  return rawStroke
}

export function resolveNodeVisuals(node: CanvasNode): ResolvedNodeVisuals {
  let shapeKind: ResolvedShapeKind = "rect"
  let defaultW = 152
  let defaultH = 62
  let defaultFill: CanvasFillPreset = "transparent"
  let defaultStroke = node.color || "#334155"

  switch (node.type) {
    case "frame":
      shapeKind = "frame"
      defaultW = 360
      defaultH = 260
      defaultFill = "transparent"
      defaultStroke = "#cbd5e1"
      break
    case "start":
    case "ellipse":
      shapeKind = "ellipse"
      defaultW = 148
      defaultH = 62
      defaultFill = node.type === "start" ? "green" : "transparent"
      defaultStroke = node.type === "start" ? "#16a34a" : "#334155"
      break
    case "decision":
    case "diamond":
      shapeKind = "diamond"
      defaultW = 144
      defaultH = 92
      defaultFill = "transparent"
      defaultStroke = node.type === "decision" ? "#d97706" : "#334155"
      break
    case "system":
      shapeKind = "rect"
      defaultW = 156
      defaultH = 62
      defaultFill = "violet"
      defaultStroke = "#7c3aed"
      break
    case "note":
    case "sticky":
      shapeKind = "sticky"
      defaultW = 196
      defaultH = 74
      defaultFill = "amber"
      defaultStroke = "transparent"
      break
    case "text":
      shapeKind = "text"
      defaultW = 220
      defaultH = 38
      defaultFill = "transparent"
      defaultStroke = "transparent"
      break
    case "step":
    case "rect":
    default:
      shapeKind = "rect"
      defaultW = 152
      defaultH = 62
      defaultFill = "transparent"
      defaultStroke = node.color || "#334155"
      break
  }

  return {
    shapeKind,
    width: Math.max(48, node.width ?? defaultW),
    height: Math.max(28, node.height ?? defaultH),
    fill: node.fill ?? defaultFill,
    stroke: normalizeLegacyStroke(node.stroke, defaultStroke, shapeKind === "frame"),
    strokeStyle: node.strokeStyle ?? "solid",
    fontSize: node.fontSize ?? (shapeKind === "text" ? "sm" : "md"),
    opacity: node.opacity ?? 100,
  }
}

export function getFramesAndMembership(nodes: CanvasNode[]) {
  const frames: CanvasNode[] = []
  const items: CanvasNode[] = []
  nodes.forEach((node) => {
    if (node.type === "frame") frames.push(node)
    else items.push(node)
  })

  const membersByFrameId: Record<string, CanvasNode[]> = {}
  frames.forEach((f) => {
    membersByFrameId[f.id] = []
  })

  items.forEach((item) => {
    const iv = resolveNodeVisuals(item)
    const cx = item.x + iv.width / 2
    const cy = item.y + iv.height / 2
    for (const frame of frames) {
      const fv = resolveNodeVisuals(frame)
      if (
        cx >= frame.x &&
        cx <= frame.x + fv.width &&
        cy >= frame.y &&
        cy <= frame.y + fv.height
      ) {
        membersByFrameId[frame.id].push(item)
        break
      }
    }
  })

  return { frames, items, membersByFrameId }
}

export function computeEdgeGeometry(
  src: CanvasNode,
  tgt: CanvasNode,
  style: CanvasEdge["style"] = "elbow",
): { path: string; midX: number; midY: number } {
  const sv = resolveNodeVisuals(src)
  const tv = resolveNodeVisuals(tgt)

  const scx = src.x + sv.width / 2
  const scy = src.y + sv.height / 2
  const tcx = tgt.x + tv.width / 2
  const tcy = tgt.y + tv.height / 2

  const dx = tcx - scx
  const dy = tcy - scy

  let x1: number
  let y1: number
  let x2: number
  let y2: number
  const horizontalDominant = Math.abs(dx) >= Math.abs(dy)

  if (horizontalDominant) {
    if (dx >= 0) {
      x1 = src.x + sv.width
      y1 = scy
      x2 = tgt.x
      y2 = tcy
    } else {
      x1 = src.x
      y1 = scy
      x2 = tgt.x + tv.width
      y2 = tcy
    }
  } else {
    if (dy >= 0) {
      x1 = scx
      y1 = src.y + sv.height
      x2 = tcx
      y2 = tgt.y
    } else {
      x1 = scx
      y1 = src.y
      x2 = tcx
      y2 = tgt.y + tv.height
    }
  }

  if (style === "straight") {
    return {
      path: `M ${x1} ${y1} L ${x2} ${y2}`,
      midX: (x1 + x2) / 2,
      midY: (y1 + y2) / 2,
    }
  }

  if (style === "curved") {
    const offset = horizontalDominant
      ? Math.max(44, Math.abs(x2 - x1) * 0.45) * (x2 >= x1 ? 1 : -1)
      : Math.max(44, Math.abs(y2 - y1) * 0.45) * (y2 >= y1 ? 1 : -1)
    const cx1 = horizontalDominant ? x1 + offset : x1
    const cy1 = horizontalDominant ? y1 : y1 + offset
    const cx2 = horizontalDominant ? x2 - offset : x2
    const cy2 = horizontalDominant ? y2 : y2 - offset
    return {
      path: `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`,
      midX: (x1 + x2) / 2,
      midY: (y1 + y2) / 2,
    }
  }

  if (horizontalDominant) {
    const mx = Math.round((x1 + x2) / 2)
    return {
      path: `M ${x1} ${y1} L ${mx} ${y1} L ${mx} ${y2} L ${x2} ${y2}`,
      midX: mx,
      midY: (y1 + y2) / 2,
    }
  }
  const my = Math.round((y1 + y2) / 2)
  return {
    path: `M ${x1} ${y1} L ${x1} ${my} L ${x2} ${my} L ${x2} ${y2}`,
    midX: (x1 + x2) / 2,
    midY: my,
  }
}

export const CANVAS_TEMPLATES: Array<{
  id: string
  label: string
  description: string
  data: KnowledgeCanvasData
}> = [
  {
    id: "product-discovery",
    label: "Product Discovery Map",
    description: "5 frames: Goals, User Flow, UI Notes, Open Questions, Decisions",
    data: {
      nodes: [
        { id: "f-goals", type: "frame", label: "Goals", x: 40, y: 40, width: 236, height: 292, stroke: "#cbd5e1" },
        { id: "g1", type: "sticky", label: "Giảm thao tác nhập tay cho user", x: 60, y: 66, width: 196, height: 68, fill: "amber" },
        { id: "g2", type: "sticky", label: "Mục tiêu: giảm 30% thời gian thao tác", x: 60, y: 150, width: 196, height: 72, fill: "blue" },
        { id: "g3", type: "sticky", label: "Adoption: đạt 70% sau 30 ngày launch", x: 60, y: 238, width: 196, height: 72, fill: "blue" },

        { id: "f-flow", type: "frame", label: "User Flow", x: 312, y: 40, width: 780, height: 320, stroke: "#cbd5e1" },
        { id: "uf1", type: "rect", label: "Mở app", x: 340, y: 92, width: 112, height: 50, fill: "transparent", stroke: "#334155" },
        { id: "uf2", type: "rect", label: "Chọn luồng", x: 488, y: 92, width: 116, height: 50, fill: "transparent", stroke: "#334155" },
        { id: "uf3", type: "diamond", label: "Hợp lệ?", x: 642, y: 74, width: 118, height: 86, fill: "transparent", stroke: "#d97706" },
        { id: "uf4", type: "rect", label: "Xác thực OTP", x: 816, y: 92, width: 120, height: 50, fill: "transparent", stroke: "#334155" },
        { id: "uf5", type: "rect", label: "Hoàn tất", x: 968, y: 92, width: 100, height: 50, fill: "green", stroke: "#16a34a" },
        { id: "uf6", type: "rect", label: "Lưu nháp", x: 642, y: 232, width: 118, height: 50, fill: "transparent", stroke: "#334155" },
        { id: "uf-note", type: "sticky", label: "User thường hủy nếu bước OTP chậm", x: 340, y: 214, width: 224, height: 68, fill: "coral" },
        { id: "uf-cap", type: "text", label: "App MBBank — Luồng giao dịch chính", x: 340, y: 300, width: 260, height: 32, fontSize: "sm" },

        { id: "f-screen", type: "frame", label: "UI Screen Notes", x: 40, y: 392, width: 320, height: 274, stroke: "#cbd5e1" },
        { id: "sc1", type: "sticky", label: "Hiển thị phí dự kiến realtime khi nhập", x: 62, y: 418, width: 276, height: 64, fill: "amber" },
        { id: "sc2", type: "sticky", label: "Thu gọn các bước đã xong xuống cuối", x: 62, y: 498, width: 276, height: 64, fill: "blue" },
        { id: "sc3", type: "sticky", label: "Cảnh báo lỗi rõ ràng ngay dưới ô nhập", x: 62, y: 578, width: 276, height: 64, fill: "coral" },

        { id: "f-questions", type: "frame", label: "Open Questions", x: 396, y: 392, width: 396, height: 244, stroke: "#cbd5e1" },
        { id: "q1", type: "sticky", label: "PO chốt rule ưu tiên?\n— Anh Minh", x: 418, y: 422, width: 168, height: 84, fill: "amber" },
        { id: "q2", type: "sticky", label: "Cho phép undo 1 chạm?\n— Cường", x: 602, y: 422, width: 168, height: 84, fill: "amber" },
        { id: "q3", type: "sticky", label: "User tin cậy auto-fill?\n— Research", x: 418, y: 522, width: 168, height: 84, fill: "blue" },
        { id: "q4", type: "sticky", label: "Hỗ trợ offline cache?\n— Mobile", x: 602, y: 522, width: 168, height: 84, fill: "violet" },

        { id: "f-decisions", type: "frame", label: "Decisions", x: 828, y: 392, width: 264, height: 264, stroke: "#cbd5e1" },
        { id: "d1", type: "sticky", label: "Kéo thả sắp xếp ưu tiên — Chốt, T6", x: 850, y: 418, width: 220, height: 64, fill: "green" },
        { id: "d2", type: "sticky", label: "Beta: 200 user nội bộ từ thứ 4", x: 850, y: 498, width: 220, height: 64, fill: "blue" },
        { id: "d3", type: "sticky", label: "Offline fallback ra mắt ở v1.1", x: 850, y: 578, width: 220, height: 64, fill: "green" },
      ],
      edges: [
        { id: "e1", source: "uf1", target: "uf2", style: "elbow" },
        { id: "e2", source: "uf2", target: "uf3", style: "elbow" },
        { id: "e3", source: "uf3", target: "uf4", label: "Có", style: "elbow" },
        { id: "e4", source: "uf4", target: "uf5", label: "OK", style: "elbow" },
        { id: "e5", source: "uf3", target: "uf6", label: "Chưa", style: "elbow" },
        { id: "e6", source: "uf6", target: "uf4", style: "elbow" },
      ],
      strokes: [],
      notes: "Board tổng hợp Discovery, User Flow và các quyết định thiết kế sản phẩm.",
    },
  },
  {
    id: "user-flow-mb",
    label: "User Flow MBBank",
    description: "Luồng tương tác tiêu chuẩn có nhánh quyết định & API",
    data: {
      nodes: [
        { id: "f-main", type: "frame", label: "Luồng chính", x: 40, y: 40, width: 760, height: 280, stroke: "#cbd5e1" },
        { id: "n1", type: "ellipse", label: "Mở tính năng", x: 68, y: 120, width: 136, height: 56, fill: "green", stroke: "#16a34a" },
        { id: "n2", type: "rect", label: "Nhập thông tin", description: "Validate realtime", x: 248, y: 118, width: 152, height: 60, fill: "transparent", stroke: "#334155" },
        { id: "n3", type: "diamond", label: "Hợp lệ?", x: 444, y: 102, width: 128, height: 92, fill: "transparent", stroke: "#d97706" },
        { id: "n4", type: "rect", label: "Gọi API xác nhận", x: 620, y: 80, width: 154, height: 58, fill: "violet", stroke: "#7c3aed" },
        { id: "n5", type: "sticky", label: "Hiển thị lỗi inline", x: 620, y: 196, width: 154, height: 64, fill: "coral" },
      ],
      edges: [
        { id: "e1", source: "n1", target: "n2", style: "elbow" },
        { id: "e2", source: "n2", target: "n3", style: "elbow" },
        { id: "e3", source: "n3", target: "n4", label: "Đúng", style: "elbow" },
        { id: "e4", source: "n3", target: "n5", label: "Sai", style: "elbow" },
      ],
      strokes: [],
      notes: "Luồng tương tác chuẩn cho biểu mẫu trên App MBBank.",
    },
  },
  {
    id: "service-blueprint",
    label: "Service Blueprint",
    description: "3 tầng: Khách hàng, Frontstage UI, Backstage / Core Bank",
    data: {
      nodes: [
        { id: "f-cust", type: "frame", label: "Khách hàng", x: 40, y: 40, width: 560, height: 124, stroke: "#cbd5e1" },
        { id: "f-front", type: "frame", label: "Frontstage UI", x: 40, y: 196, width: 560, height: 124, stroke: "#cbd5e1" },
        { id: "f-back", type: "frame", label: "Backstage / Core", x: 40, y: 352, width: 560, height: 124, stroke: "#cbd5e1" },
        { id: "sb1", type: "sticky", label: "Quét QR tại quầy", x: 70, y: 68, width: 180, height: 64, fill: "amber" },
        { id: "sb2", type: "rect", label: "Màn hình xác nhận", x: 70, y: 224, width: 180, height: 64, fill: "blue" },
        { id: "sb3", type: "rect", label: "Core Banking / Napas", x: 70, y: 380, width: 180, height: 64, fill: "violet" },
        { id: "sb4", type: "sticky", label: "Nhận thông báo tức thì", x: 340, y: 68, width: 200, height: 64, fill: "green" },
      ],
      edges: [
        { id: "e1", source: "sb1", target: "sb2", style: "elbow" },
        { id: "e2", source: "sb2", target: "sb3", label: "API", style: "elbow" },
        { id: "e3", source: "sb2", target: "sb4", label: "Push", style: "curved" },
      ],
      strokes: [],
      notes: "Service Blueprint kết nối trải nghiệm đa điểm chạm.",
    },
  },
  {
    id: "blank",
    label: "Board trống",
    description: "Bắt đầu nhanh với 1 Frame trắng",
    data: {
      nodes: [
        { id: "f-1", type: "frame", label: "Frame 1", x: 80, y: 80, width: 420, height: 280, stroke: "#cbd5e1" },
      ],
      edges: [],
      strokes: [],
      notes: "",
    },
  },
]

export const PERSONAL_LIBRARY_BLOCKS: Array<{
  id: string
  label: string
  type: CanvasNodeType
  fill: CanvasFillPreset
  stroke?: string
  dotColor: string
}> = [
  { id: "idea", label: "Ý tưởng", type: "sticky", fill: "amber", dotColor: "#f59e0b" },
  { id: "note", label: "Ghi chú", type: "sticky", fill: "blue", dotColor: "#3b82f6" },
  { id: "finding", label: "Vấn đề", type: "sticky", fill: "coral", dotColor: "#f43f5e" },
  { id: "question", label: "Câu hỏi", type: "sticky", fill: "violet", dotColor: "#8b5cf6" },
  { id: "decision", label: "Quyết định", type: "sticky", fill: "green", dotColor: "#22c55e" },
  { id: "flow-step", label: "Bước xử lý", type: "rect", fill: "transparent", stroke: "#334155", dotColor: "#334155" },
  { id: "branch", label: "Điều kiện ?", type: "diamond", fill: "transparent", stroke: "#d97706", dotColor: "#d97706" },
  { id: "frame", label: "Frame nhóm", type: "frame", fill: "transparent", stroke: "#cbd5e1", dotColor: "#94a3b8" },
]

function escapeXml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

export function buildCanvasSvg(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
  strokes: CanvasFreehandStroke[],
  options: { background: "dark" | "light" | "transparent" },
): { svg: string; width: number; height: number } {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  nodes.forEach((n) => {
    const v = resolveNodeVisuals(n)
    minX = Math.min(minX, n.x)
    minY = Math.min(minY, n.y - (v.shapeKind === "frame" ? 26 : 0))
    maxX = Math.max(maxX, n.x + v.width)
    maxY = Math.max(maxY, n.y + v.height)
  })

  strokes.forEach((st) => {
    st.points.forEach((pt) => {
      minX = Math.min(minX, pt.x)
      minY = Math.min(minY, pt.y)
      maxX = Math.max(maxX, pt.x)
      maxY = Math.max(maxY, pt.y)
    })
  })

  if (!Number.isFinite(minX)) {
    minX = 0
    minY = 0
    maxX = 800
    maxY = 500
  }

  const pad = 48
  const vbX = Math.floor(minX - pad)
  const vbY = Math.floor(minY - pad)
  const width = Math.max(400, Math.ceil(maxX - minX + pad * 2))
  const height = Math.max(260, Math.ceil(maxY - minY + pad * 2))

  const isDark = options.background === "dark"
  const bgFill =
    options.background === "transparent"
      ? "none"
      : isDark
        ? "#111214"
        : "#f8fafc"

  const parts: string[] = []
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${vbX} ${vbY} ${width} ${height}">`,
  )
  parts.push(
    `<defs><marker id="mesh-arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M1,1 L9,5 L1,9" fill="none" stroke="${isDark ? "#cbd5e1" : "#475569"}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>`,
  )
  if (bgFill !== "none") {
    parts.push(`<rect x="${vbX}" y="${vbY}" width="${width}" height="${height}" fill="${bgFill}"/>`)
  }

  const orderedNodes = [...nodes].sort((a, b) => {
    if (a.type === "frame" && b.type !== "frame") return -1
    if (a.type !== "frame" && b.type === "frame") return 1
    return 0
  })

  orderedNodes.forEach((node) => {
    const v = resolveNodeVisuals(node)
    const preset = FILL_PRESETS[v.fill]
    const opacityAttr = v.opacity < 100 ? ` opacity="${(v.opacity / 100).toFixed(2)}"` : ""
    const dashAttr =
      v.strokeStyle === "dashed"
        ? ` stroke-dasharray="7 5"`
        : v.strokeStyle === "dotted"
          ? ` stroke-dasharray="2 4"`
          : ""
    const strokeCol = v.stroke === "transparent" ? preset.border : v.stroke
    const textColor = isDark && v.fill === "transparent" ? "#f1f5f9" : preset.text

    if (v.shapeKind === "frame") {
      parts.push(
        `<g${opacityAttr}><text x="${node.x + 4}" y="${node.y - 8}" fill="${isDark ? "#94a3b8" : "#64748b"}" font-family="Inter,system-ui,sans-serif" font-size="12" font-weight="600">${escapeXml(node.label)}</text><rect x="${node.x}" y="${node.y}" width="${v.width}" height="${v.height}" rx="14" fill="${isDark ? "none" : "rgba(255,255,255,0.55)"}" stroke="${strokeCol}" stroke-width="1.25"${dashAttr}/></g>`,
      )
      return
    }

    if (v.shapeKind === "text") {
      parts.push(
        `<text x="${node.x + 4}" y="${node.y + 20}" fill="${isDark ? "#cbd5e1" : "#475569"}" font-family="Inter,system-ui,sans-serif" font-size="13"${opacityAttr}>${escapeXml(node.label)}</text>`,
      )
      return
    }

    const fillVal = isDark && v.fill === "transparent" ? "#181a1f" : preset.bg
    if (v.shapeKind === "diamond") {
      const cx = node.x + v.width / 2
      const cy = node.y + v.height / 2
      const pts = `${cx},${node.y} ${node.x + v.width},${cy} ${cx},${node.y + v.height} ${node.x},${cy}`
      parts.push(
        `<polygon points="${pts}" fill="${fillVal}" stroke="${strokeCol}" stroke-width="1.6"${dashAttr}${opacityAttr}/>`,
      )
    } else if (v.shapeKind === "ellipse") {
      parts.push(
        `<ellipse cx="${node.x + v.width / 2}" cy="${node.y + v.height / 2}" rx="${v.width / 2}" ry="${v.height / 2}" fill="${fillVal}" stroke="${strokeCol}" stroke-width="1.6"${dashAttr}${opacityAttr}/>`,
      )
    } else {
      parts.push(
        `<rect x="${node.x}" y="${node.y}" width="${v.width}" height="${v.height}" rx="${v.shapeKind === "sticky" ? 10 : 12}" fill="${fillVal}" stroke="${strokeCol}" stroke-width="1.5"${dashAttr}${opacityAttr}/>`,
      )
    }

    const lines = String(node.label || "").split("\n")
    const lineHeight = 16
    const startY = node.y + v.height / 2 - ((lines.length - 1) * lineHeight) / 2 + 4
    lines.forEach((line, idx) => {
      parts.push(
        `<text x="${node.x + v.width / 2}" y="${startY + idx * lineHeight}" text-anchor="middle" fill="${textColor}" font-family="Inter,system-ui,sans-serif" font-size="12.5" font-weight="500">${escapeXml(line)}</text>`,
      )
    })
  })

  edges.forEach((edge) => {
    const src = nodes.find((n) => n.id === edge.source)
    const tgt = nodes.find((n) => n.id === edge.target)
    if (!src || !tgt) return
    const geom = computeEdgeGeometry(src, tgt, edge.style || "elbow")
    const strokeCol = edge.stroke || (isDark ? "#cbd5e1" : "#475569")
    const dashAttr =
      edge.strokeStyle === "dashed"
        ? ` stroke-dasharray="6 4"`
        : edge.strokeStyle === "dotted"
          ? ` stroke-dasharray="2 4"`
          : ""
    parts.push(
      `<path d="${geom.path}" fill="none" stroke="${strokeCol}" stroke-width="1.6" marker-end="url(#mesh-arrow)"${dashAttr}/>`,
    )
    if (edge.label) {
      const pillW = Math.max(30, edge.label.length * 7.5 + 14)
      parts.push(
        `<rect x="${geom.midX - pillW / 2}" y="${geom.midY - 10}" width="${pillW}" height="20" rx="6" fill="${isDark ? "#181a1f" : "#ffffff"}" stroke="${isDark ? "#334155" : "#cbd5e1"}" stroke-width="1"/>`,
      )
      parts.push(
        `<text x="${geom.midX}" y="${geom.midY + 4}" text-anchor="middle" fill="${isDark ? "#e2e8f0" : "#0f172a"}" font-family="Inter,system-ui,sans-serif" font-size="11" font-weight="500">${escapeXml(edge.label)}</text>`,
      )
    }
  })

  strokes.forEach((st) => {
    if (st.points.length < 2) return
    const d = st.points
      .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(" ")
    parts.push(
      `<path d="${d}" fill="none" stroke="${st.stroke}" stroke-width="${st.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`,
    )
  })

  parts.push("</svg>")
  return { svg: parts.join(""), width, height }
}

export async function exportCanvasFile(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
  strokes: CanvasFreehandStroke[],
  title: string,
  options: { format: "svg" | "png"; scale: 1 | 2; background: "dark" | "light" | "transparent" },
) {
  const safeName = (title || "knowledge-board")
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/gi, "-")
    .replace(/^-|-$/g, "") || "knowledge-board"

  const { svg, width, height } = buildCanvasSvg(nodes, edges, strokes, {
    background: options.background,
  })

  if (options.format === "svg") {
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${safeName}.svg`
    a.click()
    URL.revokeObjectURL(url)
    return
  }

  const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" })
  const svgUrl = URL.createObjectURL(svgBlob)
  await new Promise<void>((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas")
        canvas.width = width * options.scale
        canvas.height = height * options.scale
        const ctx = canvas.getContext("2d")
        if (!ctx) {
          reject(new Error("Canvas context unavailable"))
          return
        }
        ctx.scale(options.scale, options.scale)
        ctx.drawImage(img, 0, 0)
        canvas.toBlob((pngBlob) => {
          URL.revokeObjectURL(svgUrl)
          if (!pngBlob) {
            reject(new Error("PNG encoding failed"))
            return
          }
          const pngUrl = URL.createObjectURL(pngBlob)
          const a = document.createElement("a")
          a.href = pngUrl
          a.download = `${safeName}.png`
          a.click()
          URL.revokeObjectURL(pngUrl)
          resolve()
        }, "image/png")
      } catch (err) {
        URL.revokeObjectURL(svgUrl)
        reject(err)
      }
    }
    img.onerror = (err) => {
      URL.revokeObjectURL(svgUrl)
      reject(err)
    }
    img.src = svgUrl
  })
}
