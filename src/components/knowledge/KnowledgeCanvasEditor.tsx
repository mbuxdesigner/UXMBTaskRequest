import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Diamond,
  Download,
  Eraser,
  Frame as FrameIcon,
  Grid,
  Hand,
  HelpCircle,
  Loader2,
  Lock,
  Magnet,
  Maximize2,
  MessageSquare,
  MousePointer2,
  PanelRight,
  Pencil,
  Pin,
  Plus,
  Redo2,
  Save,
  Search,
  Send,
  Square,
  StickyNote,
  Trash2,
  Type as TypeIcon,
  Undo2,
  Unlock,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react"
import type { UserRole } from "@/data/mockData"
import {
  KNOWLEDGE_CATEGORIES,
  type CanvasEdge,
  type CanvasFillPreset,
  type CanvasFreehandStroke,
  type CanvasNode,
  type CanvasNodeType,
  type KnowledgeCanvasData,
  type KnowledgeItem,
  type KnowledgeStatus,
  type KnowledgeVisibility,
} from "@/types/knowledge"
import { KnowledgeVisibilityControl } from "./KnowledgeVisibilityControl"
import {
  CANVAS_TEMPLATES,
  computeEdgeGeometry,
  exportCanvasFile,
  FILL_PRESETS,
  getFramesAndMembership,
  PERSONAL_LIBRARY_BLOCKS,
  resolveNodeVisuals,
  STROKE_SWATCHES,
} from "./canvas/canvasConfig"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import { easings, springs } from "@/lib/motion"
import { cn } from "@/lib/utils"

interface KnowledgeCanvasEditorProps {
  initialItem: KnowledgeItem
  readOnly: boolean
  fullViewport?: boolean
  onBack?: () => void
  onCancel?: () => void
  onSave?: (updated: KnowledgeItem) => Promise<void>
  headerRightExtra?: React.ReactNode
  overlaySheet?: React.ReactNode
}

type ToolMode =
  | "hand"
  | "select"
  | "frame"
  | "rect"
  | "diamond"
  | "ellipse"
  | "sticky"
  | "arrow"
  | "draw"
  | "text"
  | "eraser"

type BoardPanelTab = "frames" | "library" | "settings"
type PortDir = "right" | "bottom" | "left" | "top"

interface HistorySnapshot {
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  strokes: CanvasFreehandStroke[]
}

const TOOL_ITEMS: Array<{
  id: ToolMode
  label: string
  shortcut: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: "hand", label: "Kéo trang", shortcut: "H", icon: Hand },
  { id: "select", label: "Chọn & Di chuyển", shortcut: "V", icon: MousePointer2 },
  { id: "sticky", label: "Sticky Note", shortcut: "S", icon: StickyNote },
  { id: "rect", label: "Bước / Hình chữ nhật", shortcut: "R", icon: Square },
  { id: "diamond", label: "Điều kiện (Hình thoi)", shortcut: "D", icon: Diamond },
  { id: "ellipse", label: "Điểm đầu/cuối", shortcut: "O", icon: Circle },
  { id: "arrow", label: "Nối mũi tên", shortcut: "A", icon: ArrowRight },
  { id: "frame", label: "Frame nhóm", shortcut: "F", icon: FrameIcon },
  { id: "draw", label: "Vẽ tay", shortcut: "P", icon: Pencil },
  { id: "text", label: "Chữ chú thích", shortcut: "T", icon: TypeIcon },
  { id: "eraser", label: "Tẩy", shortcut: "E", icon: Eraser },
]

export function KnowledgeCanvasEditor({
  initialItem,
  readOnly,
  fullViewport = false,
  onBack,
  onCancel,
  onSave,
  headerRightExtra,
  overlaySheet,
}: KnowledgeCanvasEditorProps) {
  const [title, setTitle] = useState(initialItem.title)
  const [summary, setSummary] = useState(initialItem.summary)
  const [category, setCategory] = useState(initialItem.category || KNOWLEDGE_CATEGORIES[2])
  const [tags, setTags] = useState<string[]>(initialItem.tags || [])
  const [tagInput, setTagInput] = useState("")
  const [visibility, setVisibility] = useState<KnowledgeVisibility>(initialItem.visibility)
  const [allowedRoles, setAllowedRoles] = useState<UserRole[]>(initialItem.allowedRoles || [])
  const [commentsLocked, setCommentsLocked] = useState<boolean>(Boolean(initialItem.commentsLocked))
  const [pinned, setPinned] = useState<boolean>(Boolean(initialItem.pinned))

  const initialCanvas: KnowledgeCanvasData = initialItem.canvasData?.nodes?.length
    ? initialItem.canvasData
    : CANVAS_TEMPLATES[0].data

  const [nodes, setNodes] = useState<CanvasNode[]>(initialCanvas.nodes)
  const [edges, setEdges] = useState<CanvasEdge[]>(initialCanvas.edges)
  const [strokes, setStrokes] = useState<CanvasFreehandStroke[]>(initialCanvas.strokes || [])
  const [notes, setNotes] = useState<string>(initialCanvas.notes || "")
  const [history, setHistory] = useState<HistorySnapshot[]>([])
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([])

  const [tool, setTool] = useState<ToolMode>(readOnly ? "hand" : "select")
  const [viewOnlyLock, setViewOnlyLock] = useState(false)
  const [showGrid, setShowGrid] = useState(true)
  const [snapToGrid, setSnapToGrid] = useState(true)
  const [zoom, setZoom] = useState(0.9)
  const [pan, setPan] = useState({ x: 32, y: 32 })

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null)
  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null)
  const [connectingFromId, setConnectingFromId] = useState<string | null>(null)
  const [pointerWorld, setPointerWorld] = useState<{ x: number; y: number } | null>(null)
  const [activeStroke, setActiveStroke] = useState<CanvasFreehandStroke | null>(null)

  const [panelOpen, setPanelOpen] = useState(!readOnly)
  const [panelTab, setPanelTab] = useState<BoardPanelTab>("frames")
  const [boardSearch, setBoardSearch] = useState("")
  const [frameMenuOpen, setFrameMenuOpen] = useState(false)
  const [activeFrameIdx, setActiveFrameIdx] = useState<number>(0)

  const [exportModalOpen, setExportModalOpen] = useState(false)
  const [exportFormat, setExportFormat] = useState<"png" | "svg">("png")
  const [exportScale, setExportScale] = useState<1 | 2>(2)
  const [exportBg, setExportBg] = useState<"dark" | "light" | "transparent">("light")
  const [exporting, setExporting] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [savingTarget, setSavingTarget] = useState<KnowledgeStatus | null>(null)
  const isSaving = savingTarget !== null
  const isPublished = initialItem.status === "published"
  const [dirty, setDirty] = useState(false)

  const stageRef = useRef<HTMLDivElement>(null)
  const zoomRef = useRef(zoom)
  const panRef = useRef(pan)
  useEffect(() => {
    zoomRef.current = zoom
  }, [zoom])
  useEffect(() => {
    panRef.current = pan
  }, [pan])

  // Lock outer page scroll in Edit Mode or Full-Viewport Viewer so Canvas fits inside the viewport frame without screen scrolling
  useEffect(() => {
    if ((readOnly && !fullViewport) || typeof window === "undefined") return
    window.scrollTo(0, 0)
    const prevHtmlOverflow = document.documentElement.style.overflow
    const prevBodyOverflow = document.body.style.overflow
    document.documentElement.style.overflow = "hidden"
    document.body.style.overflow = "hidden"
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow
      document.body.style.overflow = prevBodyOverflow
    }
  }, [fullViewport, readOnly])
  const didAutoFitRef = useRef(false)
  const portDragRef = useRef<{ sourceId: string; dir: PortDir; moved: boolean } | null>(null)
  const dragStateRef = useRef<
    | { mode: "pan"; startX: number; startY: number; origPanX: number; origPanY: number }
    | {
        mode: "node"
        nodeId: string
        startX: number
        startY: number
        origX: number
        origY: number
        childOrigPositions: Array<{ id: string; x: number; y: number }>
      }
    | {
        mode: "resize"
        nodeId: string
        startX: number
        startY: number
        origW: number
        origH: number
      }
    | null
  >(null)

  const isInteractiveEdit = !readOnly && !viewOnlyLock

  const pushHistory = useCallback(
    (currNodes: CanvasNode[], currEdges: CanvasEdge[], currStrokes: CanvasFreehandStroke[]) => {
      setHistory((prev) => [...prev.slice(-24), { nodes: currNodes, edges: currEdges, strokes: currStrokes }])
      setRedoStack([])
      setDirty(true)
    },
    [],
  )

  const handleUndo = useCallback(() => {
    if (!isInteractiveEdit || history.length === 0) return
    const prev = history[history.length - 1]
    setRedoStack((r) => [...r, { nodes, edges, strokes }])
    setNodes(prev.nodes)
    setEdges(prev.edges)
    setStrokes(prev.strokes)
    setHistory((h) => h.slice(0, -1))
    setDirty(true)
  }, [edges, history, isInteractiveEdit, nodes, strokes])

  const handleRedo = useCallback(() => {
    if (!isInteractiveEdit || redoStack.length === 0) return
    const next = redoStack[redoStack.length - 1]
    setHistory((h) => [...h, { nodes, edges, strokes }])
    setNodes(next.nodes)
    setEdges(next.edges)
    setStrokes(next.strokes)
    setRedoStack((r) => r.slice(0, -1))
    setDirty(true)
  }, [edges, isInteractiveEdit, nodes, redoStack, strokes])

  const { frames, items: nonFrameItems, membersByFrameId } = useMemo(
    () => getFramesAndMembership(nodes),
    [nodes],
  )

  const applyZoomAndPan = useCallback((nextZoom: number, nextPan: { x: number; y: number }) => {
    zoomRef.current = nextZoom
    panRef.current = nextPan
    setZoom(nextZoom)
    setPan(nextPan)
  }, [])

  const fitBoundsToViewport = useCallback(
    (targetNodes: CanvasNode[], pad = 64) => {
      const rect = stageRef.current?.getBoundingClientRect()
      if (!rect || targetNodes.length === 0) {
        applyZoomAndPan(1, { x: 32, y: 32 })
        return
      }
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      targetNodes.forEach((n) => {
        const v = resolveNodeVisuals(n)
        minX = Math.min(minX, n.x)
        minY = Math.min(minY, n.y - (v.shapeKind === "frame" ? 24 : 0))
        maxX = Math.max(maxX, n.x + v.width)
        maxY = Math.max(maxY, n.y + v.height)
      })
      const contentW = Math.max(120, maxX - minX)
      const contentH = Math.max(120, maxY - minY)
      const availW = Math.max(240, rect.width - pad * 2)
      const availH = Math.max(200, rect.height - pad * 2)
      const nextZoom = Math.min(1.25, Math.max(0.35, Math.min(availW / contentW, availH / contentH)))
      const cx = (minX + maxX) / 2
      const cy = (minY + maxY) / 2
      applyZoomAndPan(Number(nextZoom.toFixed(2)), {
        x: Math.round(rect.width / 2 - cx * nextZoom),
        y: Math.round(rect.height / 2 - cy * nextZoom),
      })
    },
    [applyZoomAndPan],
  )

  const fitWholeBoard = useCallback(() => {
    fitBoundsToViewport(nodes, 64)
  }, [fitBoundsToViewport, nodes])

  const focusFrame = useCallback(
    (frame: CanvasNode, idx?: number) => {
      const children = membersByFrameId[frame.id] || []
      fitBoundsToViewport([frame, ...children], 88)
      setSelectedNodeId(frame.id)
      setSelectedEdgeId(null)
      if (typeof idx === "number") setActiveFrameIdx(idx)
    },
    [fitBoundsToViewport, membersByFrameId],
  )

  useEffect(() => {
    if (didAutoFitRef.current) return
    const timer = window.setTimeout(() => {
      if (nodes.length > 0 && stageRef.current) {
        fitBoundsToViewport(nodes, 56)
        didAutoFitRef.current = true
      }
    }, 60)
    return () => window.clearTimeout(timer)
  }, [fitBoundsToViewport, nodes])

  const zoomAtPoint = useCallback(
    (clientX: number, clientY: number, multiplier: number) => {
      const rect = stageRef.current?.getBoundingClientRect()
      const prevZoom = zoomRef.current
      const prevPan = panRef.current
      const nextZoom = Math.min(2.5, Math.max(0.25, Number((prevZoom * multiplier).toFixed(3))))
      if (nextZoom === prevZoom) return

      const anchorX = rect ? clientX - rect.left : 0
      const anchorY = rect ? clientY - rect.top : 0
      const nextPan = rect
        ? {
            x: anchorX - ((anchorX - prevPan.x) / prevZoom) * nextZoom,
            y: anchorY - ((anchorY - prevPan.y) / prevZoom) * nextZoom,
          }
        : prevPan

      applyZoomAndPan(nextZoom, nextPan)
    },
    [applyZoomAndPan],
  )

  const zoomAtCenter = useCallback(
    (delta: number) => {
      const rect = stageRef.current?.getBoundingClientRect()
      const cx = rect ? rect.left + rect.width / 2 : 0
      const cy = rect ? rect.top + rect.height / 2 : 0
      zoomAtPoint(cx, cy, delta > 0 ? 1.15 : 1 / 1.15)
    },
    [zoomAtPoint],
  )

  const resetZoom100 = useCallback(() => {
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect) {
      applyZoomAndPan(1, { x: 32, y: 32 })
      return
    }
    const prevZoom = zoomRef.current
    const prevPan = panRef.current
    const cx = rect.width / 2
    const cy = rect.height / 2
    applyZoomAndPan(1, {
      x: Math.round(cx - (cx - prevPan.x) / prevZoom),
      y: Math.round(cy - (cy - prevPan.y) / prevZoom),
    })
  }, [applyZoomAndPan])

  // Non-passive native wheel listener so mouse-wheel & trackpad pinch zoom the canvas cleanly without scrolling the page
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.shiftKey) {
        const nextPan = {
          x: panRef.current.x - (e.deltaX || e.deltaY),
          y: panRef.current.y - (e.deltaX ? e.deltaY : 0),
        }
        panRef.current = nextPan
        setPan(nextPan)
        return
      }
      const rawFactor =
        e.ctrlKey || e.metaKey
          ? Math.exp(-e.deltaY * 0.008)
          : Math.exp(-e.deltaY * 0.0018)
      const multiplier = Math.min(1.28, Math.max(0.78, rawFactor))
      zoomAtPoint(e.clientX, e.clientY, multiplier)
    }
    el.addEventListener("wheel", handleWheel, { passive: false })
    return () => el.removeEventListener("wheel", handleWheel)
  }, [zoomAtPoint])

  const toWorldCoords = useCallback(
    (clientX: number, clientY: number) => {
      const rect = stageRef.current?.getBoundingClientRect()
      if (!rect) return { x: 0, y: 0 }
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      }
    },
    [pan.x, pan.y, zoom],
  )

  const snapValue = useCallback(
    (val: number) => (snapToGrid ? Math.round(val / 16) * 16 : Math.round(val)),
    [snapToGrid],
  )

  const createNodeAt = useCallback(
    (
      type: CanvasNodeType,
      worldX: number,
      worldY: number,
      overrides?: Partial<CanvasNode>,
    ) => {
      pushHistory(nodes, edges, strokes)
      const id = `n-${Date.now()}-${Math.floor(Math.random() * 1000)}`
      const defaultLabels: Partial<Record<CanvasNodeType, string>> = {
        frame: `Frame ${frames.length + 1}`,
        rect: "Bước mới",
        diamond: "Điều kiện?",
        ellipse: "Bắt đầu",
        sticky: "Ý tưởng mới",
        text: "Ghi chú",
      }
      const base: CanvasNode = {
        id,
        type,
        label: overrides?.label ?? defaultLabels[type] ?? "Khối mới",
        x: snapValue(worldX),
        y: snapValue(worldY),
        ...overrides,
      }
      const v = resolveNodeVisuals(base)
      const centered: CanvasNode = {
        ...base,
        x: snapValue(worldX - v.width / 2),
        y: snapValue(worldY - v.height / 2),
        width: v.width,
        height: v.height,
      }
      setNodes((prev) => [...prev, centered])
      setSelectedNodeId(id)
      setSelectedEdgeId(null)
      return id
    },
    [edges, frames.length, nodes, pushHistory, snapValue, strokes],
  )

  // Quick-add connected node when clicking a + port on any node
  const quickAddConnectedNode = useCallback(
    (sourceNode: CanvasNode, dir: PortDir) => {
      if (!isInteractiveEdit) return
      const sv = resolveNodeVisuals(sourceNode)
      const gap = 72
      const nextType: CanvasNodeType =
        sourceNode.type === "sticky" || sourceNode.type === "note" ? "sticky" : "rect"
      const templateNode: CanvasNode = {
        id: `n-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        type: nextType,
        label: nextType === "sticky" ? "Ghi chú tiếp theo" : "Bước tiếp theo",
        x: 0,
        y: 0,
        fill: nextType === "sticky" ? sourceNode.fill || "amber" : "transparent",
        stroke: sourceNode.stroke,
      }
      const tv = resolveNodeVisuals(templateNode)

      let nx = sourceNode.x
      let ny = sourceNode.y
      if (dir === "right") {
        nx = sourceNode.x + sv.width + gap
        ny = sourceNode.y + (sv.height - tv.height) / 2
      } else if (dir === "left") {
        nx = sourceNode.x - tv.width - gap
        ny = sourceNode.y + (sv.height - tv.height) / 2
      } else if (dir === "bottom") {
        nx = sourceNode.x + (sv.width - tv.width) / 2
        ny = sourceNode.y + sv.height + gap
      } else {
        nx = sourceNode.x + (sv.width - tv.width) / 2
        ny = sourceNode.y - tv.height - gap
      }

      const newNode: CanvasNode = {
        ...templateNode,
        x: snapValue(nx),
        y: snapValue(ny),
        width: tv.width,
        height: tv.height,
      }
      const newEdge: CanvasEdge = {
        id: `e-${Date.now()}`,
        source: sourceNode.id,
        target: newNode.id,
        style: "elbow",
      }
      pushHistory(nodes, edges, strokes)
      setNodes((prev) => [...prev, newNode])
      setEdges((prev) => [...prev, newEdge])
      setSelectedNodeId(newNode.id)
      setSelectedEdgeId(null)
      setEditingNodeId(newNode.id)
    },
    [edges, isInteractiveEdit, nodes, pushHistory, snapValue, strokes],
  )

  const addLibraryBlockToCenter = useCallback(
    (block: (typeof PERSONAL_LIBRARY_BLOCKS)[number]) => {
      if (!isInteractiveEdit) return
      const rect = stageRef.current?.getBoundingClientRect()
      const cx = rect ? (rect.width / 2 - pan.x) / zoom : 320
      const cy = rect ? (rect.height / 2 - pan.y) / zoom : 240
      const jitter = ((nodes.length % 5) - 2) * 20
      createNodeAt(block.type, cx + jitter, cy + jitter, {
        label: block.label,
        fill: block.fill,
        stroke: block.stroke,
      })
      setTool("select")
    },
    [createNodeAt, isInteractiveEdit, nodes.length, pan.x, pan.y, zoom],
  )

  const deleteSelected = useCallback(() => {
    if (!isInteractiveEdit) return
    if (selectedNodeId) {
      pushHistory(nodes, edges, strokes)
      setNodes((prev) => prev.filter((n) => n.id !== selectedNodeId))
      setEdges((prev) => prev.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId))
      setSelectedNodeId(null)
    } else if (selectedEdgeId) {
      pushHistory(nodes, edges, strokes)
      setEdges((prev) => prev.filter((e) => e.id !== selectedEdgeId))
      setSelectedEdgeId(null)
    }
  }, [edges, isInteractiveEdit, nodes, pushHistory, selectedEdgeId, selectedNodeId, strokes])

  const duplicateSelectedNode = useCallback(() => {
    if (!isInteractiveEdit || !selectedNodeId) return
    const target = nodes.find((n) => n.id === selectedNodeId)
    if (!target) return
    pushHistory(nodes, edges, strokes)
    const id = `n-${Date.now()}`
    const copy: CanvasNode = {
      ...target,
      id,
      x: target.x + 28,
      y: target.y + 28,
    }
    setNodes((prev) => [...prev, copy])
    setSelectedNodeId(id)
  }, [edges, isInteractiveEdit, nodes, pushHistory, selectedNodeId, strokes])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault()
        if (e.shiftKey) handleRedo()
        else handleUndo()
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault()
        duplicateSelectedNode()
        return
      }
      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault()
        setShortcutsOpen((v) => !v)
        return
      }
      if (e.key === "Escape") {
        setConnectingFromId(null)
        setEditingNodeId(null)
        setEditingEdgeId(null)
        setFrameMenuOpen(false)
        setShortcutsOpen(false)
        setExportModalOpen(false)
        setSelectedNodeId(null)
        setSelectedEdgeId(null)
        return
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        deleteSelected()
        return
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === "=" || e.key === "+")) {
        e.preventDefault()
        zoomAtCenter(0.15)
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "-") {
        e.preventDefault()
        zoomAtCenter(-0.15)
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "0") {
        e.preventDefault()
        resetZoom100()
        return
      }
      if (e.shiftKey && e.key === "1") {
        e.preventDefault()
        fitWholeBoard()
        return
      }
      if (e.key === "[" && frames.length > 0) {
        const nextIdx = (activeFrameIdx - 1 + frames.length) % frames.length
        focusFrame(frames[nextIdx], nextIdx)
        return
      }
      if (e.key === "]" && frames.length > 0) {
        const nextIdx = (activeFrameIdx + 1) % frames.length
        focusFrame(frames[nextIdx], nextIdx)
        return
      }
      if (!isInteractiveEdit) return

      const lower = e.key.toLowerCase()
      const shortcutMap: Record<string, ToolMode> = {
        h: "hand",
        v: "select",
        f: "frame",
        r: "rect",
        d: "diamond",
        o: "ellipse",
        s: "sticky",
        a: "arrow",
        p: "draw",
        t: "text",
        e: "eraser",
      }
      if (shortcutMap[lower]) {
        e.preventDefault()
        setTool(shortcutMap[lower])
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [
    activeFrameIdx,
    deleteSelected,
    duplicateSelectedNode,
    fitWholeBoard,
    focusFrame,
    frames,
    handleRedo,
    handleUndo,
    isInteractiveEdit,
    resetZoom100,
    zoomAtCenter,
  ])

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setFrameMenuOpen(false)
    const target = e.target as HTMLElement
    const isBg = target === stageRef.current || Boolean(target.dataset.canvasBg)
    if (!isBg) return

    setSelectedNodeId(null)
    setSelectedEdgeId(null)
    setEditingNodeId(null)
    setEditingEdgeId(null)

    if (tool === "arrow") {
      setConnectingFromId(null)
      return
    }

    if (isInteractiveEdit && tool === "draw") {
      const world = toWorldCoords(e.clientX, e.clientY)
      setActiveStroke({
        id: `st-${Date.now()}`,
        points: [world],
        stroke: "#334155",
        strokeWidth: 2.2,
      })
      return
    }

    if (
      isInteractiveEdit &&
      (tool === "frame" ||
        tool === "rect" ||
        tool === "diamond" ||
        tool === "ellipse" ||
        tool === "sticky" ||
        tool === "text")
    ) {
      const world = toWorldCoords(e.clientX, e.clientY)
      const newId = createNodeAt(tool, world.x, world.y)
      if (tool !== "frame") setEditingNodeId(newId)
      setTool("select")
      return
    }

    dragStateRef.current = {
      mode: "pan",
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    }
  }

  const handleStageDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isInteractiveEdit) return
    const target = e.target as HTMLElement
    const isBg = target === stageRef.current || Boolean(target.dataset.canvasBg)
    if (!isBg) return
    const world = toWorldCoords(e.clientX, e.clientY)
    const id = createNodeAt("sticky", world.x, world.y, {
      label: "",
      fill: "amber",
    })
    setEditingNodeId(id)
    setTool("select")
  }

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (portDragRef.current) {
      portDragRef.current.moved = true
      setPointerWorld(toWorldCoords(e.clientX, e.clientY))
      return
    }
    if (connectingFromId) {
      setPointerWorld(toWorldCoords(e.clientX, e.clientY))
    }
    if (activeStroke && isInteractiveEdit && tool === "draw") {
      const world = toWorldCoords(e.clientX, e.clientY)
      setActiveStroke((prev) =>
        prev ? { ...prev, points: [...prev.points, world] } : null,
      )
      return
    }
    const drag = dragStateRef.current
    if (!drag) return
    if (drag.mode === "pan") {
      setPan({
        x: drag.origPanX + (e.clientX - drag.startX),
        y: drag.origPanY + (e.clientY - drag.startY),
      })
    } else if (drag.mode === "node" && isInteractiveEdit) {
      const dx = (e.clientX - drag.startX) / zoom
      const dy = (e.clientY - drag.startY) / zoom
      const nextX = snapValue(drag.origX + dx)
      const nextY = snapValue(drag.origY + dy)
      const appliedDx = nextX - drag.origX
      const appliedDy = nextY - drag.origY
      const childMap = new Map(drag.childOrigPositions.map((c) => [c.id, c]))

      setNodes((prev) =>
        prev.map((n) => {
          if (n.id === drag.nodeId) {
            return { ...n, x: nextX, y: nextY }
          }
          const childOrig = childMap.get(n.id)
          if (childOrig) {
            return { ...n, x: childOrig.x + appliedDx, y: childOrig.y + appliedDy }
          }
          return n
        }),
      )
    } else if (drag.mode === "resize" && isInteractiveEdit) {
      const dx = (e.clientX - drag.startX) / zoom
      const dy = (e.clientY - drag.startY) / zoom
      setNodes((prev) =>
        prev.map((n) =>
          n.id === drag.nodeId
            ? {
                ...n,
                width: Math.max(64, snapValue(drag.origW + dx)),
                height: Math.max(36, snapValue(drag.origH + dy)),
              }
            : n,
        ),
      )
    }
  }

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (portDragRef.current) {
      const { sourceId, dir, moved } = portDragRef.current
      portDragRef.current = null
      const world = toWorldCoords(e.clientX, e.clientY)
      const hitTarget = nonFrameItems.find((n) => {
        if (n.id === sourceId) return false
        const v = resolveNodeVisuals(n)
        return (
          world.x >= n.x &&
          world.x <= n.x + v.width &&
          world.y >= n.y &&
          world.y <= n.y + v.height
        )
      })
      if (hitTarget) {
        const exists = edges.some(
          (ed) => ed.source === sourceId && ed.target === hitTarget.id,
        )
        if (!exists) {
          pushHistory(nodes, edges, strokes)
          setEdges((prev) => [
            ...prev,
            { id: `e-${Date.now()}`, source: sourceId, target: hitTarget.id, style: "elbow" },
          ])
        }
      } else if (!moved) {
        const srcNode = nodes.find((n) => n.id === sourceId)
        if (srcNode) quickAddConnectedNode(srcNode, dir)
      }
      setConnectingFromId(null)
      setPointerWorld(null)
      return
    }

    if (activeStroke && activeStroke.points.length > 1) {
      pushHistory(nodes, edges, strokes)
      setStrokes((prev) => [...prev, activeStroke])
    }
    setActiveStroke(null)
    dragStateRef.current = null
    setPointerWorld(null)
  }

  const handleNodePointerDown = (e: React.PointerEvent, node: CanvasNode) => {
    e.stopPropagation()

    if (tool === "eraser" && isInteractiveEdit) {
      pushHistory(nodes, edges, strokes)
      setNodes((prev) => prev.filter((n) => n.id !== node.id))
      setEdges((prev) => prev.filter((ed) => ed.source !== node.id && ed.target !== node.id))
      setSelectedNodeId(null)
      return
    }

    if (tool === "arrow" && isInteractiveEdit) {
      if (!connectingFromId) {
        setConnectingFromId(node.id)
      } else if (connectingFromId !== node.id) {
        const exists = edges.some(
          (ed) => ed.source === connectingFromId && ed.target === node.id,
        )
        if (!exists) {
          pushHistory(nodes, edges, strokes)
          setEdges((prev) => [
            ...prev,
            {
              id: `e-${Date.now()}`,
              source: connectingFromId,
              target: node.id,
              style: "elbow",
            },
          ])
        }
        setConnectingFromId(null)
        setPointerWorld(null)
      }
      return
    }

    if (tool === "hand" || !isInteractiveEdit) {
      setSelectedNodeId(node.id)
      setSelectedEdgeId(null)
      dragStateRef.current = {
        mode: "pan",
        startX: e.clientX,
        startY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y,
      }
      return
    }

    setSelectedNodeId(node.id)
    setSelectedEdgeId(null)
    pushHistory(nodes, edges, strokes)

    const childOrigPositions =
      node.type === "frame"
        ? (membersByFrameId[node.id] || []).map((c) => ({ id: c.id, x: c.x, y: c.y }))
        : []

    dragStateRef.current = {
      mode: "node",
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: node.x,
      origY: node.y,
      childOrigPositions,
    }
  }

  const handleResizePointerDown = (e: React.PointerEvent, node: CanvasNode) => {
    e.stopPropagation()
    if (!isInteractiveEdit) return
    const v = resolveNodeVisuals(node)
    pushHistory(nodes, edges, strokes)
    dragStateRef.current = {
      mode: "resize",
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origW: v.width,
      origH: v.height,
    }
  }

  const updateNode = (nodeId: string, patch: Partial<CanvasNode>) => {
    setNodes((prev) => prev.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)))
    setDirty(true)
  }

  const updateEdge = (edgeId: string, patch: Partial<CanvasEdge>) => {
    setEdges((prev) => prev.map((ed) => (ed.id === edgeId ? { ...ed, ...patch } : ed)))
    setDirty(true)
  }

  const applyTemplate = (templateId: string) => {
    const tpl = CANVAS_TEMPLATES.find((t) => t.id === templateId)
    if (!tpl) return
    pushHistory(nodes, edges, strokes)
    setNodes(tpl.data.nodes)
    setEdges(tpl.data.edges)
    setStrokes(tpl.data.strokes || [])
    setNotes(tpl.data.notes || "")
    setSelectedNodeId(null)
    setSelectedEdgeId(null)
    window.setTimeout(() => fitBoundsToViewport(tpl.data.nodes, 56), 30)
    toast.success(`Đã áp dụng mẫu "${tpl.label}"`)
  }

  const handleSave = async (targetStatus: KnowledgeStatus) => {
    if (!onSave || isSaving) return
    if (!title.trim()) {
      toast.error("Vui lòng nhập tiêu đề cho Canvas Flow")
      return
    }
    setSavingTarget(targetStatus)
    try {
      await onSave({
        ...initialItem,
        title: title.trim(),
        summary: summary.trim() || `Sơ đồ ${nodes.length} khối, ${edges.length} kết nối.`,
        category,
        tags,
        visibility,
        allowedRoles: visibility === "custom" ? allowedRoles : undefined,
        commentsLocked,
        pinned,
        pinnedAt: pinned ? initialItem.pinnedAt || new Date().toISOString() : undefined,
        status: targetStatus,
        canvasData: { nodes, edges, strokes, notes },
      })
      setDirty(false)
    } finally {
      setSavingTarget(null)
    }
  }

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || null,
    [nodes, selectedNodeId],
  )
  const selectedEdge = useMemo(
    () => edges.find((e) => e.id === selectedEdgeId) || null,
    [edges, selectedEdgeId],
  )

  const orderedRenderNodes = useMemo(
    () =>
      [...nodes].sort((a, b) => {
        if (a.type === "frame" && b.type !== "frame") return -1
        if (a.type !== "frame" && b.type === "frame") return 1
        return 0
      }),
    [nodes],
  )

  const filteredSearchNodes = useMemo(() => {
    const q = boardSearch.trim().toLowerCase()
    if (!q) return []
    return nodes.filter((n) => n.label.toLowerCase().includes(q)).slice(0, 12)
  }, [boardSearch, nodes])

  return (
    <div
      className={cn(
        "relative flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-[#F8FAFC] text-slate-900 shadow-sm select-none",
        !readOnly || fullViewport
          ? "h-[calc(100dvh-88px)] sm:h-[calc(100dvh-104px)] lg:h-[calc(100dvh-120px)] min-h-0"
          : "h-[660px]",
      )}
    >
      {/* ─── TOP HEADER BAR (Clean Light Mode) ─── */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {((!readOnly && onCancel) || (readOnly && onBack)) && (
            <button
              type="button"
              onClick={onCancel || onBack}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Quay lại</span>
            </button>
          )}
          <div className="flex items-center gap-2 min-w-0">
            {readOnly ? (
              <span className="truncate text-xs sm:text-sm font-semibold text-slate-900">
                {title || "Canvas Flow"}
              </span>
            ) : (
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value)
                  setDirty(true)
                }}
                placeholder="Nhập tên Canvas Flow..."
                className="h-7 w-44 sm:w-64 rounded-md border border-transparent bg-transparent px-1.5 text-xs sm:text-sm font-semibold text-slate-900 placeholder:text-slate-400 hover:border-slate-200 focus:border-slate-400 focus:bg-slate-50 focus:outline-none"
              />
            )}
            {!readOnly && (
              <span className="hidden md:inline text-xs text-slate-400 shrink-0">
                • {dirty ? "Chưa lưu" : "Đã lưu"}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {headerRightExtra}
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export</span>
          </button>

          {!readOnly && onSave && (
            <>
              <button
                type="button"
                disabled={isSaving}
                aria-busy={savingTarget === "draft"}
                onClick={() => handleSave("draft")}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer",
                  savingTarget === "draft" && "disabled:opacity-85 border-slate-300 bg-slate-50 text-slate-900",
                )}
              >
                {savingTarget === "draft" ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span className="hidden sm:inline">Đang lưu nháp...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Lưu nháp</span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={isSaving}
                aria-busy={savingTarget === "published"}
                onClick={() => handleSave("published")}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer",
                  savingTarget === "published" && "disabled:opacity-85",
                )}
              >
                {savingTarget === "published" ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{isPublished ? "Đang cập nhật..." : "Đang xuất bản..."}</span>
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    <span>{isPublished ? "Cập nhật" : "Xuất bản"}</span>
                  </>
                )}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            aria-pressed={panelOpen}
            title="Đóng/Mở bảng bên phải"
            className={cn(
              "inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors cursor-pointer",
              panelOpen
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
            )}
          >
            <PanelRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* ─── WORKSPACE BODY ─── */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* CENTER INTERACTIVE STAGE */}
        <section
          ref={stageRef}
          aria-label="Knowledge Whiteboard"
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onDoubleClick={handleStageDoubleClick}
          data-canvas-bg="true"
          className={cn(
            "relative flex-1 min-w-0 overflow-hidden overscroll-none touch-none bg-[#F8FAFC]",
            tool === "hand" || !isInteractiveEdit
              ? "cursor-grab active:cursor-grabbing"
              : tool === "draw" || tool === "arrow"
                ? "cursor-crosshair"
                : "cursor-default",
          )}
          style={
            showGrid
              ? {
                  backgroundImage: "radial-gradient(#cbd5e1 1px, transparent 1px)",
                  backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
                  backgroundPosition: `${pan.x}px ${pan.y}px`,
                }
              : undefined
          }
        >
          {/* Transformed World Layer */}
          <div
            data-canvas-bg="true"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: "0 0",
            }}
            className="absolute inset-0 pointer-events-none"
          >
            {/* SVG Layer: Edges + Freehand Strokes + Active Connecting Preview */}
            <svg className="overflow-visible absolute top-0 left-0 w-1 h-1 pointer-events-auto">
              <defs>
                <marker
                  id="mesh-canvas-arrow"
                  markerWidth="10"
                  markerHeight="10"
                  refX="8"
                  refY="5"
                  orient="auto"
                >
                  <path
                    d="M1,1 L9,5 L1,9"
                    fill="none"
                    stroke="#475569"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </marker>
                <marker
                  id="mesh-canvas-arrow-active"
                  markerWidth="10"
                  markerHeight="10"
                  refX="8"
                  refY="5"
                  orient="auto"
                >
                  <path
                    d="M1,1 L9,5 L1,9"
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </marker>
              </defs>

              {edges.map((edge) => {
                const src = nodes.find((n) => n.id === edge.source)
                const tgt = nodes.find((n) => n.id === edge.target)
                if (!src || !tgt) return null
                const geom = computeEdgeGeometry(src, tgt, edge.style || "elbow")
                const isSelected = selectedEdgeId === edge.id
                const strokeColor = isSelected ? "#2563eb" : edge.stroke || "#475569"
                const dashArray =
                  edge.strokeStyle === "dashed"
                    ? "6 4"
                    : edge.strokeStyle === "dotted"
                      ? "2 4"
                      : undefined

                return (
                  <g
                    key={edge.id}
                    className="cursor-pointer"
                    onPointerDown={(ev) => {
                      ev.stopPropagation()
                      if (tool === "eraser" && isInteractiveEdit) {
                        pushHistory(nodes, edges, strokes)
                        setEdges((prev) => prev.filter((ed) => ed.id !== edge.id))
                        setSelectedEdgeId(null)
                        return
                      }
                      setSelectedEdgeId(edge.id)
                      setSelectedNodeId(null)
                    }}
                    onDoubleClick={(ev) => {
                      ev.stopPropagation()
                      if (isInteractiveEdit) setEditingEdgeId(edge.id)
                    }}
                  >
                    <path d={geom.path} fill="none" stroke="transparent" strokeWidth={14} />
                    <path
                      d={geom.path}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 2.4 : 1.75}
                      strokeDasharray={dashArray}
                      markerEnd={
                        isSelected
                          ? "url(#mesh-canvas-arrow-active)"
                          : "url(#mesh-canvas-arrow)"
                      }
                    />
                    {edge.label && editingEdgeId !== edge.id && (
                      <g transform={`translate(${geom.midX}, ${geom.midY})`}>
                        <rect
                          x={-Math.max(18, edge.label.length * 4.2 + 8)}
                          y={-11}
                          width={Math.max(36, edge.label.length * 8.4 + 16)}
                          height={22}
                          rx={6}
                          fill="#ffffff"
                          stroke={isSelected ? "#2563eb" : "#cbd5e1"}
                          strokeWidth={1}
                        />
                        <text
                          textAnchor="middle"
                          y={4}
                          fill="#0f172a"
                          fontSize={11.5}
                          fontWeight={500}
                        >
                          {edge.label}
                        </text>
                      </g>
                    )}
                  </g>
                )
              })}

              {/* Freehand Strokes */}
              {[...strokes, ...(activeStroke ? [activeStroke] : [])].map((st) => {
                if (st.points.length < 2) return null
                const d = st.points
                  .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x} ${pt.y}`)
                  .join(" ")
                return (
                  <path
                    key={st.id}
                    d={d}
                    fill="none"
                    stroke={st.stroke}
                    strokeWidth={st.strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={tool === "eraser" ? "cursor-pointer hover:opacity-50" : undefined}
                    onPointerDown={(ev) => {
                      if (tool === "eraser" && isInteractiveEdit) {
                        ev.stopPropagation()
                        pushHistory(nodes, edges, strokes)
                        setStrokes((prev) => prev.filter((item) => item.id !== st.id))
                      }
                    }}
                  />
                )
              })}

              {/* Preview Connecting Line */}
              {connectingFromId && pointerWorld && (() => {
                const src = nodes.find((n) => n.id === connectingFromId)
                if (!src) return null
                const sv = resolveNodeVisuals(src)
                return (
                  <line
                    x1={src.x + sv.width / 2}
                    y1={src.y + sv.height / 2}
                    x2={pointerWorld.x}
                    y2={pointerWorld.y}
                    stroke="#2563eb"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                  />
                )
              })()}
            </svg>

            {/* Inline Edge Label Editor */}
            {editingEdgeId &&
              (() => {
                const edge = edges.find((ed) => ed.id === editingEdgeId)
                const src = edge ? nodes.find((n) => n.id === edge.source) : null
                const tgt = edge ? nodes.find((n) => n.id === edge.target) : null
                if (!edge || !src || !tgt) return null
                const geom = computeEdgeGeometry(src, tgt, edge.style || "elbow")
                return (
                  <input
                    autoFocus
                    type="text"
                    value={edge.label || ""}
                    onChange={(e) => updateEdge(edge.id, { label: e.target.value })}
                    onBlur={() => setEditingEdgeId(null)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === "Escape") setEditingEdgeId(null)
                    }}
                    placeholder="Nhãn..."
                    style={{ left: geom.midX - 44, top: geom.midY - 14 }}
                    className="pointer-events-auto absolute z-40 h-7 w-24 rounded-md border border-blue-500 bg-white px-2 text-center text-xs text-slate-900 shadow-sm focus:outline-none"
                  />
                )
              })()}

            {/* Nodes & Frames */}
            {orderedRenderNodes.map((node) => {
              const v = resolveNodeVisuals(node)
              const preset = FILL_PRESETS[v.fill]
              const isSelected = selectedNodeId === node.id
              const isConnectSource = connectingFromId === node.id
              const borderStyleCss =
                v.strokeStyle === "dashed"
                  ? "dashed"
                  : v.strokeStyle === "dotted"
                    ? "dotted"
                    : "solid"
              const fontSizeClass =
                v.fontSize === "sm"
                  ? "text-[11.5px]"
                  : v.fontSize === "lg"
                    ? "text-sm sm:text-base"
                    : "text-[12.5px]"

              // FRAME NODE (Non-intrusive: interior passes clicks through so double-click/pan always works!)
              if (v.shapeKind === "frame") {
                return (
                  <div
                    key={node.id}
                    style={{
                      left: node.x,
                      top: node.y,
                      width: v.width,
                      height: v.height,
                      borderColor: isSelected ? "#3b82f6" : v.stroke || "#cbd5e1",
                      borderStyle: borderStyleCss,
                      opacity: v.opacity / 100,
                    }}
                    className={cn(
                      "pointer-events-none absolute rounded-2xl border bg-white/50 transition-colors",
                      isSelected && "ring-2 ring-blue-500/30",
                    )}
                  >
                    <div
                      onPointerDown={(e) => handleNodePointerDown(e, node)}
                      onDoubleClick={(e) => {
                        e.stopPropagation()
                        if (isInteractiveEdit) setEditingNodeId(node.id)
                      }}
                      className="pointer-events-auto absolute -top-7 left-0 flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-0.5 shadow-2xs cursor-grab active:cursor-grabbing"
                    >
                      {editingNodeId === node.id ? (
                        <input
                          autoFocus
                          type="text"
                          value={node.label}
                          onChange={(e) => updateNode(node.id, { label: e.target.value })}
                          onBlur={() => setEditingNodeId(null)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === "Escape") setEditingNodeId(null)
                          }}
                          className="h-5 w-40 rounded bg-slate-50 px-1 text-xs font-semibold text-slate-800 outline-none ring-1 ring-blue-500"
                        />
                      ) : (
                        <span className="text-xs font-semibold text-slate-600">
                          {node.label}
                        </span>
                      )}
                    </div>

                    {isSelected && isInteractiveEdit && (
                      <div
                        onPointerDown={(e) => handleResizePointerDown(e, node)}
                        className="pointer-events-auto absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border-2 border-blue-500 bg-white shadow-xs"
                      />
                    )}
                  </div>
                )
              }

              // TEXT NODE
              if (v.shapeKind === "text") {
                return (
                  <div
                    key={node.id}
                    onPointerDown={(e) => handleNodePointerDown(e, node)}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      if (isInteractiveEdit) setEditingNodeId(node.id)
                    }}
                    style={{
                      left: node.x,
                      top: node.y,
                      width: v.width,
                      minHeight: v.height,
                      opacity: v.opacity / 100,
                    }}
                    className={cn(
                      "pointer-events-auto absolute flex items-center px-1.5 py-1 rounded-md",
                      isSelected && "ring-1 ring-blue-500 bg-blue-50/40",
                    )}
                  >
                    {editingNodeId === node.id ? (
                      <input
                        autoFocus
                        type="text"
                        value={node.label}
                        onChange={(e) => updateNode(node.id, { label: e.target.value })}
                        onBlur={() => setEditingNodeId(null)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === "Escape") setEditingNodeId(null)
                        }}
                        className="w-full bg-transparent text-xs text-slate-800 outline-none"
                      />
                    ) : (
                      <span className={cn("text-slate-600 font-medium leading-snug", fontSizeClass)}>
                        {node.label || "Nhãn chú thích"}
                      </span>
                    )}
                  </div>
                )
              }

              // 4-direction quick-add / drag-connect ports for non-frame nodes
              const renderPorts = () => {
                if (!isInteractiveEdit || (tool !== "select" && !isSelected)) return null
                const portDefs: Array<{ dir: PortDir; posClass: string; title: string }> = [
                  { dir: "right", posClass: "-right-2.5 top-1/2 -translate-y-1/2", title: "Thêm hoặc kéo nối sang phải" },
                  { dir: "bottom", posClass: "left-1/2 -bottom-2.5 -translate-x-1/2", title: "Thêm hoặc kéo nối xuống dưới" },
                  { dir: "left", posClass: "-left-2.5 top-1/2 -translate-y-1/2", title: "Thêm hoặc kéo nối sang trái" },
                  { dir: "top", posClass: "left-1/2 -top-2.5 -translate-x-1/2", title: "Thêm hoặc kéo nối lên trên" },
                ]
                return portDefs.map((p) => (
                  <button
                    key={p.dir}
                    type="button"
                    title={p.title}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      portDragRef.current = { sourceId: node.id, dir: p.dir, moved: false }
                      setConnectingFromId(node.id)
                      setPointerWorld(toWorldCoords(e.clientX, e.clientY))
                    }}
                    className={cn(
                      "absolute z-20 flex h-4 w-4 items-center justify-center rounded-full border border-blue-500 bg-white text-blue-600 shadow-xs transition-all hover:scale-110 hover:bg-blue-500 hover:text-white cursor-crosshair",
                      p.posClass,
                      isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                    )}
                  >
                    <Plus className="h-2.5 w-2.5" />
                  </button>
                ))
              }

              // DIAMOND NODE
              if (v.shapeKind === "diamond") {
                return (
                  <div
                    key={node.id}
                    onPointerDown={(e) => handleNodePointerDown(e, node)}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      if (isInteractiveEdit) setEditingNodeId(node.id)
                    }}
                    style={{
                      left: node.x,
                      top: node.y,
                      width: v.width,
                      height: v.height,
                      opacity: v.opacity / 100,
                    }}
                    className={cn(
                      "pointer-events-auto group absolute flex items-center justify-center",
                      isSelected && "ring-2 ring-blue-500/40 rounded-lg",
                      isConnectSource && "ring-2 ring-blue-500 rounded-lg",
                    )}
                  >
                    <svg className="absolute inset-0 size-full overflow-visible pointer-events-none">
                      <polygon
                        points={`${v.width / 2},2 ${v.width - 2},${v.height / 2} ${v.width / 2},${v.height - 2} 2,${v.height / 2}`}
                        fill={preset.bg}
                        stroke={isSelected ? "#2563eb" : v.stroke === "transparent" ? preset.border : v.stroke}
                        strokeWidth={1.75}
                        strokeDasharray={
                          v.strokeStyle === "dashed"
                            ? "6 4"
                            : v.strokeStyle === "dotted"
                              ? "2 4"
                              : undefined
                        }
                      />
                    </svg>
                    <div className="relative z-10 px-4 text-center">
                      {editingNodeId === node.id ? (
                        <input
                          autoFocus
                          type="text"
                          value={node.label}
                          onChange={(e) => updateNode(node.id, { label: e.target.value })}
                          onBlur={() => setEditingNodeId(null)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === "Escape") setEditingNodeId(null)
                          }}
                          className="w-24 bg-transparent text-center text-xs font-medium text-slate-900 outline-none"
                        />
                      ) : (
                        <span
                          style={{ color: preset.text }}
                          className={cn("font-medium leading-tight block", fontSizeClass)}
                        >
                          {node.label}
                        </span>
                      )}
                    </div>
                    {renderPorts()}
                    {isSelected && isInteractiveEdit && (
                      <div
                        onPointerDown={(e) => handleResizePointerDown(e, node)}
                        className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border-2 border-blue-500 bg-white shadow-xs"
                      />
                    )}
                  </div>
                )
              }

              // RECT, ELLIPSE, STICKY CARD
              const isEllipse = v.shapeKind === "ellipse"
              const isSticky = v.shapeKind === "sticky"
              const resolvedBorder =
                isSelected
                  ? "#2563eb"
                  : v.stroke === "transparent"
                    ? preset.border
                    : v.stroke

              return (
                <div
                  key={node.id}
                  onPointerDown={(e) => handleNodePointerDown(e, node)}
                  onDoubleClick={(e) => {
                    e.stopPropagation()
                    if (isInteractiveEdit) setEditingNodeId(node.id)
                  }}
                  style={{
                    left: node.x,
                    top: node.y,
                    width: v.width,
                    height: v.height,
                    backgroundColor: preset.bg,
                    borderColor: resolvedBorder,
                    borderStyle: borderStyleCss,
                    opacity: v.opacity / 100,
                  }}
                  className={cn(
                    "pointer-events-auto group absolute flex flex-col items-center justify-center px-3 py-2 text-center border-[1.5px] transition-shadow",
                    isEllipse
                      ? "rounded-full shadow-xs"
                      : isSticky
                        ? "rounded-xl shadow-sm"
                        : "rounded-xl shadow-xs",
                    isSelected && "ring-2 ring-blue-500/35",
                    isConnectSource && "ring-2 ring-blue-500",
                  )}
                >
                  {editingNodeId === node.id ? (
                    <textarea
                      autoFocus
                      rows={2}
                      value={node.label}
                      onChange={(e) => updateNode(node.id, { label: e.target.value })}
                      onBlur={() => setEditingNodeId(null)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setEditingNodeId(null)
                      }}
                      placeholder="Nhập nội dung..."
                      className="w-full resize-none bg-transparent text-center text-xs font-medium text-slate-900 placeholder:text-slate-400 outline-none"
                    />
                  ) : (
                    <>
                      <span
                        style={{ color: preset.text }}
                        className={cn("font-medium leading-snug whitespace-pre-line", fontSizeClass)}
                      >
                        {node.label || (isSticky ? "Nhấp đúp để viết..." : "Bước mới")}
                      </span>
                      {node.description && (
                        <span className="mt-0.5 text-[10.5px] text-slate-500 line-clamp-1">
                          {node.description}
                        </span>
                      )}
                    </>
                  )}

                  {renderPorts()}

                  {isSelected && isInteractiveEdit && (
                    <div
                      onPointerDown={(e) => handleResizePointerDown(e, node)}
                      className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border-2 border-blue-500 bg-white shadow-xs"
                    />
                  )}
                </div>
              )
            })}
          </div>

          {/* ─── FLOATING TOP-CENTER: TOOL DOCK ─── */}
          {isInteractiveEdit && (
            <div className="absolute top-3.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-0.5 rounded-xl border border-slate-200/90 bg-white/95 p-1 shadow-md backdrop-blur-md">
              {TOOL_ITEMS.map((t) => {
                const Icon = t.icon
                const active = tool === t.id
                return (
                  <motion.button
                    key={t.id}
                    type="button"
                    whileTap={{ scale: 0.9 }}
                    transition={springs.snappy}
                    title={`${t.label} (${t.shortcut})`}
                    onClick={() => {
                      setTool(t.id)
                      setConnectingFromId(null)
                    }}
                    className={cn(
                      "relative flex h-7 w-7 items-center justify-center rounded-lg transition-colors cursor-pointer",
                      active
                        ? "text-white"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-950",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="kb-canvas-tool-pill"
                        transition={springs.indicator}
                        className="absolute inset-0 rounded-lg bg-slate-900 shadow-2xs"
                      />
                    )}
                    <Icon className="relative z-10 h-3.5 w-3.5" />
                  </motion.button>
                )
              })}
            </div>
          )}

          {/* ─── FLOATING CONTEXTUAL FORMAT BAR & IDLE HELPER HINT ─── */}
          {isInteractiveEdit && (
            <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-30 flex max-w-[calc(100%-2rem)] justify-center">
              <AnimatePresence mode="wait">
                {selectedNode || selectedEdge ? (
                  <motion.div
                    key="canvas-format-bar"
                    initial={{ opacity: 0, y: -6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.96 }}
                    transition={springs.popover}
                    className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/90 bg-white/95 px-2.5 py-1.5 shadow-lg backdrop-blur-md text-xs"
                  >
              {selectedNode && (() => {
                const v = resolveNodeVisuals(selectedNode)
                return (
                  <>
                    {selectedNode.type !== "frame" && selectedNode.type !== "text" && (
                      <div className="flex items-center gap-1 pr-2 border-r border-slate-200">
                        {(Object.keys(FILL_PRESETS) as CanvasFillPreset[]).map((key) => {
                          const preset = FILL_PRESETS[key]
                          return (
                            <button
                              key={key}
                              type="button"
                              title={`Nền: ${preset.label}`}
                              onClick={() => updateNode(selectedNode.id, { fill: key })}
                              style={{ backgroundColor: preset.swatch }}
                              className={cn(
                                "h-4 w-4 rounded-full border cursor-pointer transition-transform hover:scale-110",
                                v.fill === key
                                  ? "border-slate-900 ring-2 ring-blue-500/40"
                                  : "border-slate-300",
                              )}
                            />
                          )
                        })}
                      </div>
                    )}

                    {selectedNode.type !== "text" && (
                      <div className="flex items-center gap-1 pr-2 border-r border-slate-200">
                        {STROKE_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            title={hex === "transparent" ? "Không viền" : "Màu viền"}
                            onClick={() => updateNode(selectedNode.id, { stroke: hex })}
                            style={{
                              backgroundColor: hex === "transparent" ? "#ffffff" : hex,
                            }}
                            className={cn(
                              "h-4 w-4 rounded-sm border cursor-pointer transition-transform hover:scale-110",
                              v.stroke === hex
                                ? "border-slate-900 ring-2 ring-blue-500/40"
                                : "border-slate-300",
                            )}
                          />
                        ))}
                      </div>
                    )}

                    <div className="flex items-center gap-0.5 pr-2 border-r border-slate-200">
                      {(["solid", "dashed"] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => updateNode(selectedNode.id, { strokeStyle: st })}
                          className={cn(
                            "rounded-md px-2 py-0.5 text-[11px] font-medium cursor-pointer",
                            v.strokeStyle === st
                              ? "bg-slate-900 text-white"
                              : "text-slate-600 hover:bg-slate-100",
                          )}
                        >
                          {st === "solid" ? "Liền" : "Đứt"}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-0.5 pr-2 border-r border-slate-200">
                      {(["sm", "md", "lg"] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => updateNode(selectedNode.id, { fontSize: sz })}
                          className={cn(
                            "rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase cursor-pointer",
                            v.fontSize === sz
                              ? "bg-slate-900 text-white"
                              : "text-slate-600 hover:bg-slate-100",
                          )}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setEditingNodeId(selectedNode.id)}
                      className="rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Sửa chữ
                    </button>
                    <button
                      type="button"
                      title="Nhân bản (Ctrl+D)"
                      onClick={duplicateSelectedNode}
                      className="rounded-md p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Xóa (Delete)"
                      onClick={deleteSelected}
                      className="rounded-md p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )
              })()}

              {selectedEdge && (
                <>
                  <input
                    type="text"
                    value={selectedEdge.label || ""}
                    onChange={(e) => updateEdge(selectedEdge.id, { label: e.target.value })}
                    placeholder="Nhãn đường nối..."
                    className="h-6 w-28 rounded-md border border-slate-200 bg-slate-50 px-2 text-xs text-slate-800 focus:bg-white focus:border-slate-400 focus:outline-none"
                  />
                  <div className="flex items-center gap-0.5 border-l border-slate-200 pl-2">
                    {(["elbow", "curved", "straight"] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => updateEdge(selectedEdge.id, { style: st })}
                        className={cn(
                          "rounded-md px-2 py-0.5 text-[11px] font-medium cursor-pointer",
                          (selectedEdge.style || "elbow") === st
                            ? "bg-slate-900 text-white"
                            : "text-slate-600 hover:bg-slate-100",
                        )}
                      >
                        {st === "elbow" ? "Gấp khúc" : st === "curved" ? "Cong" : "Thẳng"}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-0.5 border-l border-slate-200 pl-2">
                    {(["solid", "dashed"] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => updateEdge(selectedEdge.id, { strokeStyle: st })}
                        className={cn(
                          "rounded-md px-2 py-0.5 text-[11px] font-medium cursor-pointer",
                          (selectedEdge.strokeStyle || "solid") === st
                            ? "bg-slate-900 text-white"
                            : "text-slate-600 hover:bg-slate-100",
                        )}
                      >
                        {st === "solid" ? "Liền" : "Đứt"}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    title="Xóa mũi tên"
                    onClick={deleteSelected}
                    className="rounded-md p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
                  </motion.div>
                ) : (
                  <motion.div
                    key="canvas-idle-hint"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: easings.easeOutCubic }}
                    className="hidden md:flex items-center rounded-full border border-slate-200/80 bg-white/85 px-3 py-1 text-[11px] text-slate-500 shadow-2xs backdrop-blur-xs whitespace-nowrap"
                  >
                    Nhấp đúp nền trống để thêm ghi chú · Bấm dấu + quanh khối để nối bước tiếp theo · Nhấp đúp khối để sửa chữ
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* ─── FLOATING TOP-RIGHT: SHORTCUTS BUTTON ─── */}
          <div className="absolute top-3.5 right-3.5 z-30 flex items-center gap-2">
            <AnimatePresence>
              {connectingFromId && (
                <motion.span
                  initial={{ opacity: 0, x: 10, scale: 0.95 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: 8, scale: 0.95 }}
                  transition={springs.snappy}
                  className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 shadow-xs"
                >
                  Chọn khối đích để nối (Esc để hủy)
                </motion.span>
              )}
            </AnimatePresence>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              title="Phím tắt (?)"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200/90 bg-white/95 text-slate-600 shadow-sm backdrop-blur-md hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
          </div>

          {/* ─── FLOATING BOTTOM-LEFT: ZOOM, FIT, VIEW TOGGLES, HISTORY ─── */}
          <div className="absolute bottom-3.5 left-3.5 z-30 flex flex-wrap items-center gap-2">
            <div className="flex h-8 items-center rounded-lg border border-slate-200/90 bg-white/95 shadow-sm backdrop-blur-md">
              <button
                type="button"
                onClick={() => zoomAtCenter(-0.12)}
                title="Thu nhỏ"
                className="flex h-full w-8 items-center justify-center text-slate-600 hover:text-slate-950 cursor-pointer"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={resetZoom100}
                title="Nhấn để reset góc nhìn 100%"
                className="px-2 text-xs font-medium tabular-nums text-slate-700 hover:text-slate-950 cursor-pointer"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => zoomAtCenter(0.12)}
                title="Phóng to"
                className="flex h-full w-8 items-center justify-center text-slate-600 hover:text-slate-950 cursor-pointer"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={fitWholeBoard}
              title="Vừa màn hình (Shift+1)"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200/90 bg-white/95 text-slate-600 shadow-sm backdrop-blur-md hover:bg-slate-50 hover:text-slate-950 cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>

            <div className="flex h-8 items-center rounded-lg border border-slate-200/90 bg-white/95 p-0.5 shadow-sm backdrop-blur-md">
              <button
                type="button"
                onClick={() => setShowGrid((v) => !v)}
                title="Bật/Tắt lưới"
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-md cursor-pointer transition-colors",
                  showGrid ? "bg-slate-100 text-slate-900" : "text-slate-400 hover:text-slate-700",
                )}
              >
                <Grid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSnapToGrid((v) => !v)}
                title="Bám lưới 16px"
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-md cursor-pointer transition-colors",
                  snapToGrid ? "bg-slate-100 text-slate-900" : "text-slate-400 hover:text-slate-700",
                )}
              >
                <Magnet className="h-3.5 w-3.5" />
              </button>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => setViewOnlyLock((v) => !v)}
                  title={viewOnlyLock ? "Mở khóa chỉnh sửa" : "Khóa chế độ chỉ xem"}
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-md cursor-pointer transition-colors",
                    viewOnlyLock ? "bg-amber-100 text-amber-700" : "text-slate-400 hover:text-slate-700",
                  )}
                >
                  {viewOnlyLock ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                </button>
              )}
            </div>

            {isInteractiveEdit && (
              <div className="flex h-8 items-center rounded-lg border border-slate-200/90 bg-white/95 shadow-sm backdrop-blur-md">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={history.length === 0}
                  title="Hoàn tác (Ctrl+Z)"
                  className="flex h-full w-8 items-center justify-center text-slate-600 hover:text-slate-950 disabled:opacity-35 cursor-pointer"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={redoStack.length === 0}
                  title="Làm lại (Ctrl+Shift+Z)"
                  className="flex h-full w-8 items-center justify-center text-slate-600 hover:text-slate-950 disabled:opacity-35 cursor-pointer"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* ─── FLOATING BOTTOM-RIGHT: FRAME STEPPER ─── */}
          {frames.length > 0 && (
            <div className="absolute right-3.5 bottom-3.5 z-30">
              <AnimatePresence>
                {frameMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: 6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 6 }}
                    transition={springs.popover}
                    style={{ transformOrigin: "bottom right" }}
                    className="mb-2 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        fitWholeBoard()
                        setFrameMenuOpen(false)
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <span>Toàn bộ Board</span>
                      <span className="text-[10px] text-slate-400">{nonFrameItems.length}</span>
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    {frames.map((fr, idx) => (
                      <button
                        key={fr.id}
                        type="button"
                        onClick={() => {
                          focusFrame(fr, idx)
                          setFrameMenuOpen(false)
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <span className="truncate">{fr.label}</span>
                        <span className="text-[10px] text-slate-400">
                          {(membersByFrameId[fr.id] || []).length}
                        </span>
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex h-8 items-center rounded-lg border border-slate-200/90 bg-white/95 shadow-sm backdrop-blur-md">
                <button
                  type="button"
                  title="Frame trước ([)"
                  onClick={() => {
                    const nextIdx = (activeFrameIdx - 1 + frames.length) % frames.length
                    focusFrame(frames[nextIdx], nextIdx)
                  }}
                  className="flex h-full w-8 items-center justify-center text-slate-600 hover:text-slate-950 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setFrameMenuOpen((v) => !v)}
                  className="flex items-center gap-1.5 px-2.5 text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer"
                >
                  <span># {frames.length} Frames</span>
                  <ChevronDown className="h-3 w-3 text-slate-400" />
                </button>
                <button
                  type="button"
                  title="Frame tiếp (])"
                  onClick={() => {
                    const nextIdx = (activeFrameIdx + 1) % frames.length
                    focusFrame(frames[nextIdx], nextIdx)
                  }}
                  className="flex h-full w-8 items-center justify-center text-slate-600 hover:text-slate-950 cursor-pointer"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* ─── RIGHT DOCKED BOARD PANEL (Clean Light Mode) ─── */}
        <AnimatePresence initial={false}>
          {panelOpen && (
            <motion.aside
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 288, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={springs.gentle}
              className="shrink-0 overflow-hidden border-l border-slate-200/90 bg-white"
            >
              <div className="flex h-full w-72 flex-col">
                <div className="shrink-0 border-b border-slate-100 p-2">
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5 text-xs">
                    {(
                      [
                        { id: "frames", label: "Frames" },
                        { id: "library", label: readOnly ? "Tổng quan" : "Mẫu & Khối" },
                        { id: "settings", label: readOnly ? "Ghi chú" : "Cài đặt" },
                      ] as const
                    ).map((tab) => {
                      const active = panelTab === tab.id
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setPanelTab(tab.id)}
                          className={cn(
                            "relative rounded-md py-1 font-medium transition-colors cursor-pointer",
                            active ? "text-slate-900" : "text-slate-500 hover:text-slate-900",
                          )}
                        >
                          {active && (
                            <motion.span
                              layoutId="kb-canvas-panel-tab"
                              transition={springs.indicator}
                              className="absolute inset-0 rounded-md bg-white shadow-2xs"
                            />
                          )}
                          <span className="relative z-10">{tab.label}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 text-xs">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={panelTab}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.14, ease: easings.easeOutCubic }}
                      className="space-y-3"
                    >
              {panelTab === "frames" && (
                <>
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={boardSearch}
                      onChange={(e) => setBoardSearch(e.target.value)}
                      placeholder="Tìm trên board..."
                      className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-7 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-slate-400 focus:outline-none"
                    />
                    {boardSearch && (
                      <button
                        type="button"
                        onClick={() => setBoardSearch("")}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {boardSearch.trim() ? (
                    <div className="space-y-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Kết quả ({filteredSearchNodes.length})
                      </span>
                      {filteredSearchNodes.length === 0 ? (
                        <p className="py-6 text-center text-slate-400">Không tìm thấy khối phù hợp</p>
                      ) : (
                        filteredSearchNodes.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              fitBoundsToViewport([n], 160)
                              setSelectedNodeId(n.id)
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
                          >
                            <span className="truncate font-medium text-slate-800">{n.label}</span>
                            <span className="text-[10px] text-slate-400 shrink-0">{n.type}</span>
                          </button>
                        ))
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={fitWholeBoard}
                        className="flex w-full items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-2.5 py-2 text-left hover:bg-slate-100 cursor-pointer"
                      >
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-700">
                          <Maximize2 className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">Toàn bộ Board</p>
                          <p className="text-[11px] text-slate-500">
                            {frames.length} frames · {nonFrameItems.length} khối
                          </p>
                        </div>
                      </button>

                      {frames.map((frame, idx) => {
                        const count = (membersByFrameId[frame.id] || []).length
                        const active = selectedNodeId === frame.id
                        return (
                          <button
                            key={frame.id}
                            type="button"
                            onClick={() => focusFrame(frame, idx)}
                            className={cn(
                              "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer",
                              active
                                ? "bg-blue-50/80 ring-1 ring-blue-200"
                                : "hover:bg-slate-100",
                            )}
                          >
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600">
                              <FrameIcon className="h-3.5 w-3.5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-medium text-slate-800">{frame.label}</p>
                              <p className="text-[11px] text-slate-500">{count} khối</p>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </>
              )}

              {panelTab === "library" && !readOnly && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Khối nhanh (Nhấn để thêm)
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {PERSONAL_LIBRARY_BLOCKS.map((blk) => (
                        <button
                          key={blk.id}
                          type="button"
                          onClick={() => addLibraryBlockToCenter(blk)}
                          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-2 text-left text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: blk.dotColor }}
                          />
                          <span className="truncate font-medium">{blk.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Mẫu có sẵn ({CANVAS_TEMPLATES.length})
                    </span>
                    <div className="space-y-1.5">
                      {CANVAS_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => applyTemplate(tpl.id)}
                          className="w-full rounded-xl border border-slate-200/80 bg-slate-50/50 px-3 py-2 text-left hover:bg-slate-100 cursor-pointer"
                        >
                          <p className="font-semibold text-slate-900">{tpl.label}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">
                            {tpl.description}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {panelTab === "library" && readOnly && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-1.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Thống kê Board
                    </p>
                    <p className="text-slate-700">{frames.length} Frames nhóm</p>
                    <p className="text-slate-700">{nonFrameItems.length} Khối nội dung</p>
                    <p className="text-slate-700">{edges.length} Đường kết nối</p>
                  </div>
                  {summary && (
                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Mô tả
                      </p>
                      <p className="text-slate-600 leading-relaxed">{summary}</p>
                    </div>
                  )}
                </div>
              )}

              {panelTab === "settings" && (
                <div className="space-y-3">
                  {readOnly ? (
                    <div className="space-y-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Ghi chú bổ sung
                      </span>
                      <p className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-slate-600 leading-relaxed whitespace-pre-wrap">
                        {notes || "Chưa có ghi chú bổ sung cho bảng vẽ này."}
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Mô tả ngắn
                        </label>
                        <textarea
                          rows={2}
                          value={summary}
                          onChange={(e) => {
                            setSummary(e.target.value)
                            setDirty(true)
                          }}
                          placeholder="Mục đích của luồng này..."
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-slate-400 focus:outline-none resize-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Danh mục
                        </label>
                        <select
                          value={category}
                          onChange={(e) => {
                            setCategory(e.target.value)
                            setDirty(true)
                          }}
                          className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs text-slate-800 focus:outline-none"
                        >
                          {KNOWLEDGE_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Tags
                        </label>
                        <div className="flex flex-wrap gap-1">
                          {tags.map((t) => (
                            <span
                              key={t}
                              className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700"
                            >
                              #{t}
                              <button
                                type="button"
                                onClick={() => setTags(tags.filter((x) => x !== t))}
                                className="text-slate-400 hover:text-slate-800 cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={tagInput}
                          onChange={(e) => setTagInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && tagInput.trim()) {
                              e.preventDefault()
                              if (!tags.includes(tagInput.trim())) {
                                setTags([...tags, tagInput.trim()])
                              }
                              setTagInput("")
                            }
                          }}
                          placeholder="Thêm tag + Enter"
                          className="h-7 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Ghi chú Board
                        </label>
                        <textarea
                          rows={3}
                          value={notes}
                          onChange={(e) => {
                            setNotes(e.target.value)
                            setDirty(true)
                          }}
                          placeholder="Ghi chú bối cảnh, liên kết Figma..."
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-slate-400 focus:outline-none resize-none"
                        />
                      </div>

                      <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer">
                        <span className="inline-flex items-center gap-2">
                          <Pin className="h-3.5 w-3.5 text-amber-500" />
                          <span>Ghim lên đầu trang</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={pinned}
                          onChange={(e) => {
                            setPinned(e.target.checked)
                            setDirty(true)
                          }}
                          className="accent-amber-500 rounded"
                        />
                      </label>

                      <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer">
                        <span className="inline-flex items-center gap-2">
                          <MessageSquare className="h-3.5 w-3.5 text-slate-500" />
                          <span>Cho phép bình luận</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={!commentsLocked}
                          onChange={(e) => {
                            setCommentsLocked(!e.target.checked)
                            setDirty(true)
                          }}
                          className="accent-slate-900 rounded"
                        />
                      </label>

                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-2.5">
                        <KnowledgeVisibilityControl
                          stacked
                          visibility={visibility}
                          allowedRoles={allowedRoles}
                          onChange={(v, roles) => {
                            setVisibility(v)
                            setAllowedRoles(roles)
                            setDirty(true)
                          }}
                        />
                      </div>

                      <div className="space-y-1.5 border-t border-slate-100 pt-3">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Thao tác bảng vẽ
                        </span>
                        <button
                          type="button"
                          onClick={() => setExportModalOpen(true)}
                          className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5 text-slate-500" />
                          <span>Xuất ảnh PNG / SVG</span>
                        </button>
                        {isInteractiveEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              pushHistory(nodes, edges, strokes)
                              setNodes([])
                              setEdges([])
                              setStrokes([])
                              setSelectedNodeId(null)
                              setSelectedEdgeId(null)
                              toast.success("Đã xóa sạch bảng vẽ (Ctrl+Z để hoàn tác)")
                            }}
                            className="flex w-full items-center gap-2 rounded-xl border border-rose-200/80 bg-rose-50/60 px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-100/70 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Xóa sạch bảng vẽ</span>
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {overlaySheet}
      </div>

      {/* ─── EXPORT MODAL (Light Mode) ─── */}
      <AnimatePresence>
        {exportModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setExportModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={springs.modal}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl space-y-4"
            >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Export Board</h3>
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 font-medium">Định dạng</span>
                <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5">
                  {(["png", "svg"] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setExportFormat(fmt)}
                      className={cn(
                        "rounded-md px-3 py-1 font-semibold uppercase cursor-pointer",
                        exportFormat === fmt ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500",
                      )}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              {exportFormat === "png" && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 font-medium">Độ phân giải</span>
                  <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5">
                    {([1, 2] as const).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => setExportScale(sc)}
                        className={cn(
                          "rounded-md px-3 py-1 font-semibold cursor-pointer",
                          exportScale === sc ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500",
                        )}
                      >
                        {sc}x
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="text-slate-600 font-medium">Nền xuất file</span>
                <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5">
                  {(
                    [
                      { id: "light", label: "Sáng" },
                      { id: "transparent", label: "Trong suốt" },
                      { id: "dark", label: "Tối" },
                    ] as const
                  ).map((bgOpt) => (
                    <button
                      key={bgOpt.id}
                      type="button"
                      onClick={() => setExportBg(bgOpt.id)}
                      className={cn(
                        "rounded-md px-2.5 py-1 font-medium cursor-pointer",
                        exportBg === bgOpt.id ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500",
                      )}
                    >
                      {bgOpt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setExportModalOpen(false)}
              >
                Đóng
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={exporting}
                onClick={async () => {
                  setExporting(true)
                  try {
                    await exportCanvasFile(nodes, edges, strokes, title, {
                      format: exportFormat,
                      scale: exportScale,
                      background: exportBg,
                    })
                    toast.success(`Đã xuất file ${exportFormat.toUpperCase()}`)
                    setExportModalOpen(false)
                  } catch {
                    toast.error("Không thể xuất file Canvas")
                  } finally {
                    setExporting(false)
                  }
                }}
                className="bg-slate-900 text-white hover:bg-slate-800 font-semibold"
              >
                {exporting ? "Đang xuất..." : "Tải xuống"}
              </Button>
            </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── KEYBOARD SHORTCUTS MODAL (Light Mode) ─── */}
      <AnimatePresence>
        {shortcutsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setShortcutsOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={springs.modal}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl space-y-4 text-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Phím tắt & Thao tác nhanh</h3>
                <button
                  type="button"
                  onClick={() => setShortcutsOpen(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-2">
                {[
                  ["Cuộn chuột", "Phóng to / Thu nhỏ"],
                  ["Shift + Cuộn", "Kéo ngang bảng"],
                  ["Nhấp đúp nền", "Thêm Sticky Note"],
                  ["Nhấn + trên khối", "Tạo & nối bước mới"],
                  ["Kéo + sang khối khác", "Nối mũi tên nhanh"],
                  ["Nhấp đúp khối", "Sửa chữ trực tiếp"],
                  ["H / V", "Kéo trang / Chọn"],
                  ["S / R / D", "Sticky / Bước / Thoi"],
                  ["A / P / T", "Mũi tên / Vẽ / Chữ"],
                  ["Shift + 1", "Vừa màn hình"],
                  ["Ctrl + Z", "Hoàn tác"],
                  ["Delete", "Xóa khối đã chọn"],
                ].map(([key, desc]) => (
                  <div key={key} className="flex items-center justify-between gap-2 py-0.5">
                    <span className="text-slate-600">{desc}</span>
                    <kbd className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                      {key}
                    </kbd>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
