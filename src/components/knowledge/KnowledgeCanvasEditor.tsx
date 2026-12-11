import React, { useCallback, useEffect, useRef, useState } from "react"
import {
  ArrowLeft,
  Bot,
  Circle,
  Cpu,
  Diamond,
  Download,
  Maximize2,
  Plus,
  Redo2,
  Save,
  Send,
  Square,
  StickyNote,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
  X,
} from "lucide-react"
import type { UserRole } from "@/data/mockData"
import {
  KNOWLEDGE_CATEGORIES,
  type CanvasEdge,
  type CanvasNode,
  type CanvasNodeType,
  type KnowledgeCanvasData,
  type KnowledgeItem,
  type KnowledgeStatus,
  type KnowledgeVisibility,
} from "@/types/knowledge"
import { KnowledgeVisibilityControl } from "./KnowledgeVisibilityControl"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { toast } from "@/components/ui/toast"
import { cn } from "@/lib/utils"

interface KnowledgeCanvasEditorProps {
  initialItem: KnowledgeItem
  readOnly: boolean
  onCancel?: () => void
  onSave?: (updated: KnowledgeItem) => Promise<void>
}

const NODE_TYPE_META: Record<
  CanvasNodeType,
  { label: string; color: string; bg: string; border: string; icon: React.ComponentType<{ className?: string }> }
> = {
  start: { label: "Start / End", color: "#10B981", bg: "bg-emerald-50", border: "border-emerald-300", icon: Circle },
  step: { label: "Màn hình / Bước", color: "#3B82F6", bg: "bg-blue-50", border: "border-blue-300", icon: Square },
  decision: { label: "Quyết định", color: "#F59E0B", bg: "bg-amber-50", border: "border-amber-300", icon: Diamond },
  system: { label: "Hệ thống / API", color: "#8B5CF6", bg: "bg-violet-50", border: "border-violet-300", icon: Cpu },
  note: { label: "Ghi chú", color: "#EC4899", bg: "bg-rose-50", border: "border-rose-300", icon: StickyNote },
}

const CANVAS_TEMPLATES: Array<{ id: string; label: string; data: KnowledgeCanvasData }> = [
  {
    id: "user-flow",
    label: "User Flow cơ bản",
    data: {
      nodes: [
        { id: "n1", type: "start", label: "Mở tính năng", x: 80, y: 140, color: "#10B981" },
        { id: "n2", type: "step", label: "Nhập thông tin", description: "Validate realtime", x: 300, y: 140, color: "#3B82F6" },
        { id: "n3", type: "decision", label: "Hợp lệ?", x: 540, y: 140, color: "#F59E0B" },
        { id: "n4", type: "system", label: "Gọi API xác nhận", x: 780, y: 90, color: "#8B5CF6" },
        { id: "n5", type: "note", label: "Hiển thị lỗi inline", x: 780, y: 230, color: "#EC4899" },
      ],
      edges: [
        { id: "e1", source: "n1", target: "n2" },
        { id: "e2", source: "n2", target: "n3" },
        { id: "e3", source: "n3", target: "n4", label: "Đúng" },
        { id: "e4", source: "n3", target: "n5", label: "Sai" },
      ],
      notes: "Luồng tương tác chuẩn cho biểu mẫu trên App MBBank.",
    },
  },
  {
    id: "po-review",
    label: "Luồng duyệt PO",
    data: {
      nodes: [
        { id: "n1", type: "start", label: "Nhận Brief", x: 80, y: 140, color: "#10B981" },
        { id: "n2", type: "step", label: "Thiết kế Wireframe", x: 300, y: 140, color: "#3B82F6" },
        { id: "n3", type: "step", label: "Gửi /sentopo", x: 520, y: 140, color: "#3B82F6" },
        { id: "n4", type: "decision", label: "PO Phê duyệt?", x: 740, y: 140, color: "#F59E0B" },
        { id: "n5", type: "start", label: "Lên UI Final", x: 960, y: 140, color: "#10B981" },
      ],
      edges: [
        { id: "e1", source: "n1", target: "n2" },
        { id: "e2", source: "n2", target: "n3" },
        { id: "e3", source: "n3", target: "n4" },
        { id: "e4", source: "n4", target: "n5", label: "Approved" },
      ],
    },
  },
  {
    id: "service-blueprint",
    label: "Service Blueprint",
    data: {
      nodes: [
        { id: "n1", type: "step", label: "Touchpoint Khách hàng", x: 100, y: 80, color: "#3B82F6" },
        { id: "n2", type: "step", label: "Frontstage UI", x: 100, y: 200, color: "#10B981" },
        { id: "n3", type: "system", label: "Backstage / Core Bank", x: 100, y: 320, color: "#8B5CF6" },
      ],
      edges: [
        { id: "e1", source: "n1", target: "n2" },
        { id: "e2", source: "n2", target: "n3", label: "API" },
      ],
    },
  },
]

const NODE_WIDTH = 176
const NODE_HEIGHT = 68

export function KnowledgeCanvasEditor({
  initialItem,
  readOnly,
  onCancel,
  onSave,
}: KnowledgeCanvasEditorProps) {
  const [title, setTitle] = useState(initialItem.title)
  const [summary, setSummary] = useState(initialItem.summary)
  const [category, setCategory] = useState(initialItem.category || KNOWLEDGE_CATEGORIES[2])
  const [tags, setTags] = useState<string[]>(initialItem.tags || [])
  const [tagInput, setTagInput] = useState("")
  const [visibility, setVisibility] = useState<KnowledgeVisibility>(initialItem.visibility)
  const [allowedRoles, setAllowedRoles] = useState<UserRole[]>(initialItem.allowedRoles || [])

  const initialCanvas: KnowledgeCanvasData = initialItem.canvasData?.nodes?.length
    ? initialItem.canvasData
    : CANVAS_TEMPLATES[0].data

  const [nodes, setNodes] = useState<CanvasNode[]>(initialCanvas.nodes)
  const [edges, setEdges] = useState<CanvasEdge[]>(initialCanvas.edges)
  const [notes, setNotes] = useState<string>(initialCanvas.notes || "")
  const [history, setHistory] = useState<Array<{ nodes: CanvasNode[]; edges: CanvasEdge[] }>>([])
  const [redoStack, setRedoStack] = useState<Array<{ nodes: CanvasNode[]; edges: CanvasEdge[] }>>([])

  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 24, y: 24 })
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [connectingFromId, setConnectingFromId] = useState<string | null>(null)
  const [pointerWorld, setPointerWorld] = useState<{ x: number; y: number } | null>(null)
  const [saving, setSaving] = useState(false)

  const canvasRef = useRef<HTMLDivElement>(null)
  const dragStateRef = useRef<
    | { mode: "pan"; startX: number; startY: number; origPanX: number; origPanY: number }
    | { mode: "node"; nodeId: string; startX: number; startY: number; origX: number; origY: number }
    | null
  >(null)

  const pushHistory = useCallback((currNodes: CanvasNode[], currEdges: CanvasEdge[]) => {
    setHistory((prev) => [...prev.slice(-20), { nodes: currNodes, edges: currEdges }])
    setRedoStack([])
  }, [])

  const handleUndo = () => {
    if (history.length === 0) return
    const prev = history[history.length - 1]
    setRedoStack((r) => [...r, { nodes, edges }])
    setNodes(prev.nodes)
    setEdges(prev.edges)
    setHistory((h) => h.slice(0, -1))
  }

  const handleRedo = () => {
    if (redoStack.length === 0) return
    const next = redoStack[redoStack.length - 1]
    setHistory((h) => [...h, { nodes, edges }])
    setNodes(next.nodes)
    setEdges(next.edges)
    setRedoStack((r) => r.slice(0, -1))
  }

  const toWorldCoords = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return { x: 0, y: 0 }
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    }
  }

  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    if (e.target !== canvasRef.current && !(e.target as HTMLElement).dataset.canvasBg) return
    setSelectedNodeId(null)
    setSelectedEdgeId(null)
    setConnectingFromId(null)
    dragStateRef.current = {
      mode: "pan",
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    }
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (connectingFromId) {
      setPointerWorld(toWorldCoords(e.clientX, e.clientY))
    }
    const drag = dragStateRef.current
    if (!drag) return
    if (drag.mode === "pan") {
      setPan({
        x: drag.origPanX + (e.clientX - drag.startX),
        y: drag.origPanY + (e.clientY - drag.startY),
      })
    } else if (drag.mode === "node" && !readOnly) {
      const dx = (e.clientX - drag.startX) / zoom
      const dy = (e.clientY - drag.startY) / zoom
      const snap = (v: number) => Math.round(v / 16) * 16
      setNodes((prev) =>
        prev.map((n) =>
          n.id === drag.nodeId
            ? { ...n, x: snap(drag.origX + dx), y: snap(drag.origY + dy) }
            : n,
        ),
      )
    }
  }

  const handlePointerUp = () => {
    dragStateRef.current = null
    setConnectingFromId(null)
    setPointerWorld(null)
  }

  const addNode = (type: CanvasNodeType) => {
    pushHistory(nodes, edges)
    const id = `n-${Date.now()}`
    const meta = NODE_TYPE_META[type]
    const offset = (nodes.length % 5) * 28
    const newNode: CanvasNode = {
      id,
      type,
      label: meta.label,
      x: Math.round((180 + offset - pan.x) / zoom / 16) * 16,
      y: Math.round((140 + offset - pan.y) / zoom / 16) * 16,
      color: meta.color,
    }
    setNodes([...nodes, newNode])
    setSelectedNodeId(id)
    setSelectedEdgeId(null)
  }

  const deleteSelected = useCallback(() => {
    if (readOnly) return
    if (selectedNodeId) {
      pushHistory(nodes, edges)
      setNodes(nodes.filter((n) => n.id !== selectedNodeId))
      setEdges(edges.filter((ed) => ed.source !== selectedNodeId && ed.target !== selectedNodeId))
      setSelectedNodeId(null)
    } else if (selectedEdgeId) {
      pushHistory(nodes, edges)
      setEdges(edges.filter((ed) => ed.id !== selectedEdgeId))
      setSelectedEdgeId(null)
    }
  }, [edges, nodes, pushHistory, readOnly, selectedEdgeId, selectedNodeId])

  useEffect(() => {
    if (readOnly) return
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
      if (e.key === "Delete" || e.key === "Backspace") {
        deleteSelected()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [deleteSelected, readOnly])

  const handleExportSvg = () => {
    const svgLines = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="720" viewBox="0 0 1200 720" style="background:#F8FAFC;font-family:Inter,sans-serif">`,
      ...edges.map((ed) => {
        const s = nodes.find((n) => n.id === ed.source)
        const t = nodes.find((n) => n.id === ed.target)
        if (!s || !t) return ""
        const x1 = s.x + NODE_WIDTH
        const y1 = s.y + NODE_HEIGHT / 2
        const x2 = t.x
        const y2 = t.y + NODE_HEIGHT / 2
        const cx = (x1 + x2) / 2
        return `<path d="M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}" fill="none" stroke="#64748B" stroke-width="2" />`
      }),
      ...nodes.map(
        (n) =>
          `<g transform="translate(${n.x},${n.y})"><rect width="${NODE_WIDTH}" height="${NODE_HEIGHT}" rx="12" fill="#FFFFFF" stroke="${n.color || "#94A3B8"}" stroke-width="2"/><text x="14" y="30" font-size="13" font-weight="600" fill="#0F172A">${n.label.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text></g>`,
      ),
      `</svg>`,
    ].join("")
    const blob = new Blob([svgLines], { type: "image/svg+xml;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${title.trim() || "canvas-flow"}.svg`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleSubmit = async (targetStatus: KnowledgeStatus) => {
    if (!onSave) return
    if (!title.trim()) {
      toast.error("Vui lòng nhập tiêu đề Canvas Flow")
      return
    }
    setSaving(true)
    try {
      await onSave({
        ...initialItem,
        title: title.trim(),
        summary: summary.trim(),
        category,
        tags,
        status: targetStatus,
        visibility,
        allowedRoles: visibility === "custom" ? allowedRoles : undefined,
        canvasData: { nodes, edges, notes },
      })
    } finally {
      setSaving(false)
    }
  }

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null
  const selectedEdge = edges.find((e) => e.id === selectedEdgeId) || null

  return (
    <div className="space-y-4">
      {!readOnly && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-2xs">
            <div className="flex items-center gap-2.5">
              {onCancel && (
                <Button type="button" variant="outline" size="sm" onClick={onCancel} className="h-8 gap-1.5 text-xs">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Quay lại</span>
                </Button>
              )}
              <Badge variant={initialItem.status === "published" ? "success" : "warning"} size="xs">
                {initialItem.status === "published" ? "Đã đăng" : "Bản nháp"}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => handleSubmit("draft")} className="h-8 gap-1.5 text-xs">
                <Save className="h-3.5 w-3.5" />
                <span>Lưu nháp</span>
              </Button>
              <Button type="button" size="sm" disabled={saving} onClick={() => handleSubmit("published")} className="h-8 gap-1.5 bg-slate-900 text-white hover:bg-slate-800 text-xs">
                <Send className="h-3.5 w-3.5" />
                <span>{saving ? "Đang lưu..." : "Xuất bản"}</span>
              </Button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-8 space-y-2.5">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Tiêu đề Canvas Flow..."
                  className="w-full text-lg font-bold text-slate-950 border-b border-slate-200 pb-1.5 focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="text"
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Mô tả ngắn luồng thiết kế..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="lg:col-span-4 space-y-2">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50/60 px-3 text-xs font-medium text-slate-800"
                >
                  {KNOWLEDGE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <div className="flex flex-wrap items-center gap-1.5">
                  {tags.map((t) => (
                    <span key={t} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      #{t}
                      <button type="button" onClick={() => setTags(tags.filter((x) => x !== t))} className="cursor-pointer"><X className="h-2.5 w-2.5" /></button>
                    </span>
                  ))}
                  <input
                    type="text"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        const clean = tagInput.trim()
                        if (clean && !tags.includes(clean)) setTags([...tags, clean])
                        setTagInput("")
                      }
                    }}
                    placeholder="+ Tag"
                    className="h-6 w-20 rounded border border-dashed border-slate-300 px-1.5 text-[11px]"
                  />
                </div>
              </div>
            </div>
            <KnowledgeVisibilityControl
              visibility={visibility}
              allowedRoles={allowedRoles}
              onChange={(v, roles) => {
                setVisibility(v)
                setAllowedRoles(roles)
              }}
            />
          </div>
        </>
      )}

      {/* Canvas Toolbar */}
      <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/70 px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {!readOnly && (
              <>
                {(Object.keys(NODE_TYPE_META) as CanvasNodeType[]).map((t) => {
                  const meta = NODE_TYPE_META[t]
                  const Icon = meta.icon
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => addNode(t)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-medium text-slate-700 hover:border-slate-300 hover:text-slate-950 shadow-2xs cursor-pointer"
                    >
                      <Plus className="h-3 w-3 text-slate-400" />
                      <Icon className="h-3 w-3" />
                      <span>{meta.label}</span>
                    </button>
                  )
                })}
                <span className="h-4 w-px bg-slate-200 mx-0.5" />
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const tpl = CANVAS_TEMPLATES.find((x) => x.id === e.target.value)
                    if (tpl) {
                      pushHistory(nodes, edges)
                      setNodes(tpl.data.nodes)
                      setEdges(tpl.data.edges)
                      setNotes(tpl.data.notes || "")
                    }
                    e.target.value = ""
                  }}
                  className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-medium text-slate-700"
                >
                  <option value="" disabled>Mẫu nhanh...</option>
                  {CANVAS_TEMPLATES.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>{tpl.label}</option>
                  ))}
                </select>
              </>
            )}
          </div>

          <div className="flex items-center gap-1">
            {!readOnly && (
              <>
                <button type="button" onClick={handleUndo} disabled={history.length === 0} title="Undo" className="p-1.5 rounded-lg hover:bg-slate-200/70 disabled:opacity-40 cursor-pointer"><Undo2 className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={handleRedo} disabled={redoStack.length === 0} title="Redo" className="p-1.5 rounded-lg hover:bg-slate-200/70 disabled:opacity-40 cursor-pointer"><Redo2 className="h-3.5 w-3.5" /></button>
                {(selectedNodeId || selectedEdgeId) && (
                  <button type="button" onClick={deleteSelected} title="Xóa mục đang chọn" className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                )}
                <span className="h-4 w-px bg-slate-200 mx-0.5" />
              </>
            )}
            <button type="button" onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))} className="p-1.5 rounded-lg hover:bg-slate-200/70 cursor-pointer"><ZoomOut className="h-3.5 w-3.5" /></button>
            <span className="text-[11px] font-mono text-slate-600 w-10 text-center">{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))} className="p-1.5 rounded-lg hover:bg-slate-200/70 cursor-pointer"><ZoomIn className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => { setZoom(1); setPan({ x: 24, y: 24 }) }} title="Reset view" className="p-1.5 rounded-lg hover:bg-slate-200/70 cursor-pointer"><Maximize2 className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={handleExportSvg} title="Xuất SVG" className="p-1.5 rounded-lg hover:bg-slate-200/70 cursor-pointer"><Download className="h-3.5 w-3.5" /></button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Interactive Dot-Grid Canvas */}
          <div
            ref={canvasRef}
            data-canvas-bg="true"
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            style={{
              backgroundImage: "radial-gradient(#CBD5E1 1px, transparent 1px)",
              backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
              backgroundPosition: `${pan.x}px ${pan.y}px`,
            }}
            className={cn(
              "relative h-[480px] overflow-hidden bg-slate-50/70 select-none touch-none",
              selectedNode || selectedEdge ? "lg:col-span-9" : "lg:col-span-12",
            )}
          >
            <div
              data-canvas-bg="true"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: "0 0",
              }}
              className="absolute inset-0"
            >
              {/* SVG Edges */}
              <svg className="absolute inset-0 overflow-visible pointer-events-none" width="2000" height="1400">
                <defs>
                  <marker id="kb-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748B" />
                  </marker>
                </defs>
                {edges.map((ed) => {
                  const s = nodes.find((n) => n.id === ed.source)
                  const t = nodes.find((n) => n.id === ed.target)
                  if (!s || !t) return null
                  const x1 = s.x + NODE_WIDTH
                  const y1 = s.y + NODE_HEIGHT / 2
                  const x2 = t.x
                  const y2 = t.y + NODE_HEIGHT / 2
                  const cx = (x1 + x2) / 2
                  const isSelected = selectedEdgeId === ed.id
                  return (
                    <g
                      key={ed.id}
                      className="pointer-events-auto cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedEdgeId(ed.id)
                        setSelectedNodeId(null)
                      }}
                    >
                      <path
                        d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={14}
                      />
                      <path
                        d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                        fill="none"
                        stroke={isSelected ? "#2563EB" : "#64748B"}
                        strokeWidth={isSelected ? 2.5 : 1.8}
                        markerEnd="url(#kb-arrow)"
                      />
                      {ed.label && (
                        <g transform={`translate(${(x1 + x2) / 2}, ${(y1 + y2) / 2})`}>
                          <rect x="-32" y="-11" width="64" height="22" rx="6" fill="#FFFFFF" stroke="#CBD5E1" />
                          <text textAnchor="middle" dominantBaseline="central" fontSize="11" fontWeight="600" fill="#334155">
                            {ed.label}
                          </text>
                        </g>
                      )}
                    </g>
                  )
                })}

                {connectingFromId && pointerWorld && (() => {
                  const s = nodes.find((n) => n.id === connectingFromId)
                  if (!s) return null
                  const x1 = s.x + NODE_WIDTH
                  const y1 = s.y + NODE_HEIGHT / 2
                  return (
                    <line
                      x1={x1}
                      y1={y1}
                      x2={pointerWorld.x}
                      y2={pointerWorld.y}
                      stroke="#3B82F6"
                      strokeDasharray="4 4"
                      strokeWidth={2}
                    />
                  )
                })()}
              </svg>

              {/* Nodes */}
              {nodes.map((node) => {
                const meta = NODE_TYPE_META[node.type] || NODE_TYPE_META.step
                const Icon = meta.icon
                const isSelected = selectedNodeId === node.id
                return (
                  <div
                    key={node.id}
                    style={{ left: node.x, top: node.y, width: NODE_WIDTH, minHeight: NODE_HEIGHT }}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      setSelectedNodeId(node.id)
                      setSelectedEdgeId(null)
                      if (!readOnly) {
                        pushHistory(nodes, edges)
                        dragStateRef.current = {
                          mode: "node",
                          nodeId: node.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          origX: node.x,
                          origY: node.y,
                        }
                      }
                    }}
                    onPointerUp={(e) => {
                      if (!readOnly && connectingFromId && connectingFromId !== node.id) {
                        e.stopPropagation()
                        const exists = edges.some((ed) => ed.source === connectingFromId && ed.target === node.id)
                        if (!exists) {
                          pushHistory(nodes, edges)
                          setEdges([...edges, { id: `e-${Date.now()}`, source: connectingFromId, target: node.id }])
                        }
                        setConnectingFromId(null)
                        setPointerWorld(null)
                      }
                    }}
                    className={cn(
                      "absolute rounded-xl border-2 bg-white px-3 py-2 shadow-sm transition-shadow cursor-pointer",
                      !readOnly && "cursor-grab active:cursor-grabbing",
                      isSelected ? "ring-2 ring-blue-500/30 border-blue-500 shadow-md" : "border-slate-200 hover:border-slate-300",
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: node.color || meta.color }} />
                      <Icon className="h-3 w-3 shrink-0" />
                      <span className="truncate">{meta.label}</span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-slate-900 leading-snug line-clamp-2">
                      {node.label}
                    </p>
                    {node.description && (
                      <p className="mt-0.5 text-[10.5px] text-slate-500 truncate">{node.description}</p>
                    )}

                    {/* Connector handle on right */}
                    {!readOnly && (
                      <button
                        type="button"
                        title="Kéo sang khối khác để nối mũi tên"
                        onPointerDown={(e) => {
                          e.stopPropagation()
                          setConnectingFromId(node.id)
                          setPointerWorld({ x: node.x + NODE_WIDTH, y: node.y + NODE_HEIGHT / 2 })
                        }}
                        className="absolute -right-2 top-1/2 -translate-y-1/2 h-4 w-4 rounded-full border-2 border-white bg-blue-600 shadow hover:scale-110 transition-transform cursor-crosshair"
                      />
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Right Inspector Panel */}
          {(selectedNode || selectedEdge) && (
            <div className="lg:col-span-3 border-t lg:border-t-0 lg:border-l border-slate-200/80 bg-white p-4 space-y-3">
              {selectedNode && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">Chi tiết khối</span>
                    <button type="button" onClick={() => setSelectedNodeId(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="h-3.5 w-3.5" /></button>
                  </div>
                  <div className="space-y-2">
                    <label className="block text-[11px] font-semibold text-slate-600">Nhãn khối</label>
                    <input
                      type="text"
                      readOnly={readOnly}
                      value={selectedNode.label}
                      onChange={(e) =>
                        setNodes((prev) => prev.map((n) => (n.id === selectedNode.id ? { ...n, label: e.target.value } : n)))
                      }
                      className="w-full h-8 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-900"
                    />
                    <label className="block text-[11px] font-semibold text-slate-600">Ghi chú / Mô tả</label>
                    <textarea
                      readOnly={readOnly}
                      rows={3}
                      value={selectedNode.description || ""}
                      onChange={(e) =>
                        setNodes((prev) => prev.map((n) => (n.id === selectedNode.id ? { ...n, description: e.target.value } : n)))
                      }
                      placeholder="Mô tả điều kiện, API hoặc lưu ý..."
                      className="w-full rounded-lg border border-slate-200 p-2 text-xs text-slate-800 resize-none"
                    />
                    {!readOnly && (
                      <>
                        <label className="block text-[11px] font-semibold text-slate-600">Màu sắc</label>
                        <div className="flex gap-1.5">
                          {["#3B82F6", "#10B981", "#F59E0B", "#8B5CF6", "#EC4899"].map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() =>
                                setNodes((prev) => prev.map((n) => (n.id === selectedNode.id ? { ...n, color: c } : n)))
                              }
                              style={{ backgroundColor: c }}
                              className={cn(
                                "h-5 w-5 rounded-full cursor-pointer",
                                selectedNode.color === c && "ring-2 ring-offset-1 ring-slate-900",
                              )}
                            />
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </>
              )}

              {selectedEdge && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">Đường nối</span>
                    <button type="button" onClick={() => setSelectedEdgeId(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="h-3.5 w-3.5" /></button>
                  </div>
                  <label className="block text-[11px] font-semibold text-slate-600">Nhãn điều kiện (tùy chọn)</label>
                  <input
                    type="text"
                    readOnly={readOnly}
                    value={selectedEdge.label || ""}
                    onChange={(e) =>
                      setEdges((prev) => prev.map((ed) => (ed.id === selectedEdge.id ? { ...ed, label: e.target.value } : ed)))
                    }
                    placeholder="VD: Hợp lệ, Lỗi, Approved..."
                    className="w-full h-8 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-900"
                  />
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Notes */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-2">
        <span className="text-xs font-bold text-slate-800 block">Ghi chú luồng (Flow Notes)</span>
        {readOnly ? (
          <p className="text-xs sm:text-sm text-slate-600 whitespace-pre-wrap">
            {notes || "Chưa có ghi chú bổ sung."}
          </p>
        ) : (
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Bổ sung giải thích, edge cases hoặc link Figma..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 focus:bg-white focus:outline-none resize-none"
          />
        )}
      </div>
    </div>
  )
}
