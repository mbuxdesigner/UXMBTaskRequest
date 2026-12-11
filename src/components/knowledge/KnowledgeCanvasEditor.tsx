import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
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
  Layers,
  Lock,
  Magnet,
  Maximize2,
  Menu,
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
import { cn } from "@/lib/utils"

interface KnowledgeCanvasEditorProps {
  initialItem: KnowledgeItem
  readOnly: boolean
  onCancel?: () => void
  onSave?: (updated: KnowledgeItem) => Promise<void>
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
  { id: "frame", label: "Frame nhóm", shortcut: "F", icon: FrameIcon },
  { id: "rect", label: "Hình chữ nhật", shortcut: "R", icon: Square },
  { id: "diamond", label: "Hình thoi (Quyết định)", shortcut: "D", icon: Diamond },
  { id: "ellipse", label: "Hình elip", shortcut: "O", icon: Circle },
  { id: "sticky", label: "Sticky Note", shortcut: "S", icon: StickyNote },
  { id: "arrow", label: "Mũi tên nối", shortcut: "A", icon: ArrowRight },
  { id: "draw", label: "Vẽ tự do", shortcut: "P", icon: Pencil },
  { id: "text", label: "Chữ chú thích", shortcut: "T", icon: TypeIcon },
  { id: "eraser", label: "Tẩy", shortcut: "E", icon: Eraser },
]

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

  const [panelOpen, setPanelOpen] = useState(true)
  const [panelTab, setPanelTab] = useState<BoardPanelTab>("frames")
  const [boardSearch, setBoardSearch] = useState("")
  const [boardMenuOpen, setBoardMenuOpen] = useState(false)
  const [frameMenuOpen, setFrameMenuOpen] = useState(false)
  const [activeFrameIdx, setActiveFrameIdx] = useState<number>(0)

  const [exportModalOpen, setExportModalOpen] = useState(false)
  const [exportFormat, setExportFormat] = useState<"png" | "svg">("png")
  const [exportScale, setExportScale] = useState<1 | 2>(2)
  const [exportBg, setExportBg] = useState<"dark" | "light" | "transparent">("dark")
  const [exporting, setExporting] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  const stageRef = useRef<HTMLDivElement>(null)
  const didAutoFitRef = useRef(false)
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

  const fitBoundsToViewport = useCallback(
    (targetNodes: CanvasNode[], pad = 64) => {
      const rect = stageRef.current?.getBoundingClientRect()
      if (!rect || targetNodes.length === 0) {
        setZoom(1)
        setPan({ x: 32, y: 32 })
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
      const nextZoom = Math.min(1.35, Math.max(0.35, Math.min(availW / contentW, availH / contentH)))
      const cx = (minX + maxX) / 2
      const cy = (minY + maxY) / 2
      setZoom(Number(nextZoom.toFixed(2)))
      setPan({
        x: Math.round(rect.width / 2 - cx * nextZoom),
        y: Math.round(rect.height / 2 - cy * nextZoom),
      })
    },
    [],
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

  // Auto-fit once on initial mount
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

  const zoomAtCenter = useCallback((delta: number) => {
    const rect = stageRef.current?.getBoundingClientRect()
    setZoom((prevZoom) => {
      const nextZoom = Math.min(2, Math.max(0.3, Number((prevZoom + delta).toFixed(2))))
      if (rect && nextZoom !== prevZoom) {
        const cx = rect.width / 2
        const cy = rect.height / 2
        setPan((prevPan) => ({
          x: cx - ((cx - prevPan.x) / prevZoom) * nextZoom,
          y: cy - ((cy - prevPan.y) / prevZoom) * nextZoom,
        }))
      }
      return nextZoom
    })
  }, [])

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
        ellipse: "Điểm bắt đầu",
        sticky: "Ghi chú mới",
        text: "Nhãn chú thích",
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

  // Keyboard shortcuts (ignored inside inputs/textareas)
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
        setBoardMenuOpen(false)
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
  ])

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setBoardMenuOpen(false)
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
        stroke: "#e2e8f0",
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
      createNodeAt(tool, world.x, world.y)
      setTool("select")
      return
    }

    // Pan when Hand tool, readOnly, viewOnlyLock, or dragging empty background
    dragStateRef.current = {
      mode: "pan",
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    }
  }

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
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

  const handleStagePointerUp = () => {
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

  const moveNodeLayer = (nodeId: string, direction: "front" | "back") => {
    pushHistory(nodes, edges, strokes)
    setNodes((prev) => {
      const target = prev.find((n) => n.id === nodeId)
      if (!target) return prev
      const rest = prev.filter((n) => n.id !== nodeId)
      return direction === "front" ? [...rest, target] : [target, ...rest]
    })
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
    if (!onSave) return
    if (!title.trim()) {
      toast.error("Vui lòng nhập tiêu đề cho Canvas Flow")
      return
    }
    setSaving(true)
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
      setSaving(false)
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
        "relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#111214] text-slate-100 shadow-2xl select-none",
        readOnly ? "h-[660px]" : "h-[calc(100vh-116px)] min-h-[640px]",
      )}
    >
      {/* ─── TOP HEADER BAR (Mesh Studio Chrome) ─── */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#141518] px-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {!readOnly && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Quay lại</span>
            </button>
          )}
          <div className="flex items-center gap-2 min-w-0">
            {readOnly ? (
              <span className="truncate text-xs sm:text-sm font-semibold text-white">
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
                placeholder="Tên Canvas Flow..."
                className="h-7 w-44 sm:w-64 rounded-md border border-transparent bg-transparent px-1.5 text-xs sm:text-sm font-semibold text-white placeholder:text-slate-500 hover:border-white/10 focus:border-white/20 focus:bg-white/5 focus:outline-none"
              />
            )}
            <span className="hidden md:inline text-xs text-slate-400 shrink-0">
              • {dirty ? "Chưa lưu" : "Đã lưu"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-white px-2.5 text-xs font-semibold text-slate-950 hover:bg-slate-200 transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export</span>
          </button>

          {!readOnly && onSave && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave("draft")}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Lưu nháp</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave("published")}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{saving ? "Đang lưu..." : "Xuất bản"}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            aria-pressed={panelOpen}
            title="Đóng/Mở Board Panel"
            className={cn(
              "inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors cursor-pointer",
              panelOpen
                ? "border-white/25 bg-white/15 text-white"
                : "border-white/10 bg-white/5 text-slate-400 hover:text-white",
            )}
          >
            <PanelRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* ─── WORKSPACE BODY: CENTER CANVAS + RIGHT BOARD PANEL ─── */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* CENTER INTERACTIVE STAGE */}
        <section
          ref={stageRef}
          aria-label="Knowledge Whiteboard"
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault()
              zoomAtCenter(e.deltaY < 0 ? 0.08 : -0.08)
            }
          }}
          data-canvas-bg="true"
          className={cn(
            "relative flex-1 min-w-0 overflow-hidden bg-[#111214]",
            tool === "hand" || !isInteractiveEdit
              ? "cursor-grab active:cursor-grabbing"
              : tool === "draw" || tool === "arrow"
                ? "cursor-crosshair"
                : "cursor-default",
          )}
          style={
            showGrid
              ? {
                  backgroundImage:
                    "linear-gradient(to right, rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.045) 1px, transparent 1px)",
                  backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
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
                    stroke="#cbd5e1"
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
                    stroke="#60a5fa"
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
                const strokeColor = isSelected ? "#60a5fa" : edge.stroke || "#cbd5e1"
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
                          fill="#181a1f"
                          stroke={isSelected ? "#60a5fa" : "#334155"}
                          strokeWidth={1}
                        />
                        <text
                          textAnchor="middle"
                          y={4}
                          fill="#e2e8f0"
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
                    stroke="#60a5fa"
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
                    className="pointer-events-auto absolute z-40 h-7 w-24 rounded-md border border-blue-400 bg-[#181a1f] px-2 text-center text-xs text-white focus:outline-none"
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

              // FRAME NODE
              if (v.shapeKind === "frame") {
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
                      borderColor: isSelected ? "#818cf8" : v.stroke || "#4b5563",
                      borderStyle: borderStyleCss,
                      opacity: v.opacity / 100,
                    }}
                    className={cn(
                      "pointer-events-auto absolute rounded-xl border bg-white/[0.015] transition-colors",
                      isSelected && "ring-2 ring-indigo-400/50",
                    )}
                  >
                    <div className="absolute -top-6 left-0.5 flex items-center gap-1.5">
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
                          className="h-5 w-44 rounded bg-[#1d2028] px-1.5 text-xs font-medium text-white outline-none ring-1 ring-indigo-400"
                        />
                      ) : (
                        <span className="text-xs font-medium text-slate-400">
                          {node.label}
                        </span>
                      )}
                    </div>

                    {isSelected && isInteractiveEdit && (
                      <div
                        onPointerDown={(e) => handleResizePointerDown(e, node)}
                        className="absolute -right-1.5 -bottom-1.5 h-3 w-3 cursor-nwse-resize rounded-xs border border-indigo-400 bg-[#111214]"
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
                      isSelected && "ring-1 ring-indigo-400 bg-white/[0.03]",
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
                        className="w-full bg-transparent text-xs text-slate-200 outline-none"
                      />
                    ) : (
                      <span className={cn("text-slate-300 font-normal leading-snug", fontSizeClass)}>
                        {node.label}
                      </span>
                    )}
                  </div>
                )
              }

              // DIAMOND NODE (SVG Polygon backdrop + text)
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
                      isSelected && "ring-1 ring-indigo-400/70 rounded-lg",
                      isConnectSource && "ring-2 ring-blue-400 rounded-lg",
                    )}
                  >
                    <svg className="absolute inset-0 size-full overflow-visible pointer-events-none">
                      <polygon
                        points={`${v.width / 2},2 ${v.width - 2},${v.height / 2} ${v.width / 2},${v.height - 2} 2,${v.height / 2}`}
                        fill={preset.bg === "transparent" ? "#14161b" : preset.bg}
                        stroke={isSelected ? "#818cf8" : v.stroke === "transparent" ? "#cbd5e1" : v.stroke}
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
                          className="w-24 bg-transparent text-center text-xs font-medium text-white outline-none"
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
                    {isSelected && isInteractiveEdit && (
                      <div
                        onPointerDown={(e) => handleResizePointerDown(e, node)}
                        className="absolute -right-1.5 -bottom-1.5 h-3 w-3 cursor-nwse-resize rounded-xs border border-indigo-400 bg-[#111214]"
                      />
                    )}
                  </div>
                )
              }

              // RECT, ELLIPSE, STICKY CARD
              const isEllipse = v.shapeKind === "ellipse"
              const isSticky = v.shapeKind === "sticky"
              const resolvedBg =
                preset.bg === "transparent"
                  ? isSticky
                    ? "#3b2f0b"
                    : "rgba(20, 22, 27, 0.72)"
                  : preset.bg
              const resolvedBorder =
                isSelected
                  ? "#818cf8"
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
                    backgroundColor: resolvedBg,
                    borderColor: resolvedBorder,
                    borderStyle: borderStyleCss,
                    opacity: v.opacity / 100,
                  }}
                  className={cn(
                    "pointer-events-auto group absolute flex flex-col items-center justify-center px-3 py-2 text-center border-[1.5px] transition-shadow",
                    isEllipse ? "rounded-full" : isSticky ? "rounded-xl shadow-md" : "rounded-xl",
                    isSelected && "ring-2 ring-indigo-400/60",
                    isConnectSource && "ring-2 ring-blue-400",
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
                      className="w-full resize-none bg-transparent text-center text-xs font-medium text-white outline-none"
                    />
                  ) : (
                    <>
                      <span
                        style={{ color: preset.text }}
                        className={cn("font-medium leading-snug whitespace-pre-line", fontSizeClass)}
                      >
                        {node.label}
                      </span>
                      {node.description && (
                        <span className="mt-0.5 text-[10.5px] text-white/60 line-clamp-1">
                          {node.description}
                        </span>
                      )}
                    </>
                  )}

                  {/* Quick arrow handle on hover */}
                  {isInteractiveEdit && tool === "select" && (
                    <button
                      type="button"
                      title="Kéo/nhấn để nối mũi tên"
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        setTool("arrow")
                        setConnectingFromId(node.id)
                      }}
                      className="opacity-0 group-hover:opacity-100 absolute -right-2 top-1/2 -translate-y-1/2 h-4 w-4 rounded-full bg-blue-500 text-white border-2 border-[#111214] flex items-center justify-center shadow cursor-crosshair transition-opacity"
                    >
                      <Plus className="h-2.5 w-2.5" />
                    </button>
                  )}

                  {isSelected && isInteractiveEdit && (
                    <div
                      onPointerDown={(e) => handleResizePointerDown(e, node)}
                      className="absolute -right-1.5 -bottom-1.5 h-3 w-3 cursor-nwse-resize rounded-xs border border-indigo-400 bg-[#111214]"
                    />
                  )}
                </div>
              )
            })}
          </div>

          {/* ─── FLOATING TOP-LEFT: BOARD MENU (≡) ─── */}
          <div className="absolute top-4 left-4 z-30">
            <button
              type="button"
              onClick={() => setBoardMenuOpen((v) => !v)}
              aria-label="Board menu"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#181a1f]/95 text-slate-200 shadow-lg backdrop-blur-md hover:bg-white/10 cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>

            {boardMenuOpen && (
              <div className="mt-2 w-52 rounded-xl border border-white/15 bg-[#181a1f] p-1.5 shadow-2xl text-xs">
                <button
                  type="button"
                  onClick={() => {
                    fitWholeBoard()
                    setBoardMenuOpen(false)
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-slate-200 hover:bg-white/10 cursor-pointer"
                >
                  <span>Vừa màn hình</span>
                  <kbd className="text-[10px] text-slate-400">Shift+1</kbd>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1)
                    setPan({ x: 32, y: 32 })
                    setBoardMenuOpen(false)
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-slate-200 hover:bg-white/10 cursor-pointer"
                >
                  <span>Reset góc nhìn 100%</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportModalOpen(true)
                    setBoardMenuOpen(false)
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-slate-200 hover:bg-white/10 cursor-pointer"
                >
                  <span>Xuất ảnh PNG / SVG</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShortcutsOpen(true)
                    setBoardMenuOpen(false)
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-slate-200 hover:bg-white/10 cursor-pointer"
                >
                  <span>Phím tắt</span>
                  <kbd className="text-[10px] text-slate-400">?</kbd>
                </button>
                {isInteractiveEdit && (
                  <>
                    <div className="my-1 border-t border-white/10" />
                    <button
                      type="button"
                      onClick={() => {
                        pushHistory(nodes, edges, strokes)
                        setNodes([])
                        setEdges([])
                        setStrokes([])
                        setSelectedNodeId(null)
                        setSelectedEdgeId(null)
                        setBoardMenuOpen(false)
                      }}
                      className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                    >
                      Xóa sạch bảng vẽ
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* ─── FLOATING TOP-CENTER: TOOL DOCK ─── */}
          {isInteractiveEdit && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-0.5 rounded-xl border border-white/15 bg-[#181a1f]/95 p-1 shadow-xl backdrop-blur-md">
              {TOOL_ITEMS.map((t) => {
                const Icon = t.icon
                const active = tool === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    title={`${t.label} (${t.shortcut})`}
                    onClick={() => {
                      setTool(t.id)
                      setConnectingFromId(null)
                    }}
                    className={cn(
                      "flex h-7 w-7 items-center justify-center rounded-lg transition-colors cursor-pointer",
                      active
                        ? "bg-indigo-500 text-white shadow-xs"
                        : "text-slate-300 hover:bg-white/10 hover:text-white",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                )
              })}
            </div>
          )}

          {/* ─── FLOATING TOP-RIGHT: SHORTCUTS BUTTON ─── */}
          <div className="absolute top-4 right-4 z-30 flex items-center gap-2">
            {connectingFromId && (
              <span className="rounded-lg border border-blue-400/40 bg-blue-500/20 px-2.5 py-1 text-[11px] font-medium text-blue-200 backdrop-blur-md">
                Chọn khối đích để nối (Esc để hủy)
              </span>
            )}
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              title="Phím tắt (?)"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#181a1f]/95 text-slate-300 shadow-lg backdrop-blur-md hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
          </div>

          {/* ─── FLOATING LEFT PROPERTIES / INSPECTOR PANEL ─── */}
          {isInteractiveEdit && (selectedNode || selectedEdge) && (
            <div className="absolute top-16 left-4 z-30 w-52 max-h-[calc(100%-132px)] overflow-y-auto rounded-xl border border-white/15 bg-[#181a1f]/95 p-3 shadow-2xl backdrop-blur-md space-y-3 text-xs">
              {selectedNode && (() => {
                const v = resolveNodeVisuals(selectedNode)
                return (
                  <>
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="font-semibold text-white">Thuộc tính khối</span>
                      <button
                        type="button"
                        onClick={() => setSelectedNodeId(null)}
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Nội dung
                      </label>
                      <textarea
                        rows={2}
                        value={selectedNode.label}
                        onChange={(e) => updateNode(selectedNode.id, { label: e.target.value })}
                        className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-xs text-white focus:border-indigo-400 focus:outline-none resize-none"
                      />
                    </div>

                    {selectedNode.type !== "frame" && selectedNode.type !== "text" && (
                      <div className="space-y-1.5">
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Ghi chú phụ
                        </label>
                        <input
                          type="text"
                          value={selectedNode.description || ""}
                          onChange={(e) =>
                            updateNode(selectedNode.id, { description: e.target.value })
                          }
                          placeholder="Mô tả ngắn..."
                          className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
                        />
                      </div>
                    )}

                    {/* Fill Swatches */}
                    {selectedNode.type !== "frame" && selectedNode.type !== "text" && (
                      <div className="space-y-1.5">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Màu nền
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {(Object.keys(FILL_PRESETS) as CanvasFillPreset[]).map((key) => {
                            const preset = FILL_PRESETS[key]
                            const active = v.fill === key
                            return (
                              <button
                                key={key}
                                type="button"
                                title={preset.label}
                                onClick={() => updateNode(selectedNode.id, { fill: key })}
                                style={{
                                  backgroundColor:
                                    key === "transparent" ? "#111214" : preset.swatch,
                                }}
                                className={cn(
                                  "h-5 w-5 rounded-md border cursor-pointer transition-transform hover:scale-110",
                                  active ? "border-white ring-2 ring-indigo-400" : "border-white/20",
                                )}
                              />
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {/* Stroke Swatches */}
                    {selectedNode.type !== "text" && (
                      <div className="space-y-1.5">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Màu viền
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {STROKE_SWATCHES.map((hex) => {
                            const active = v.stroke === hex
                            return (
                              <button
                                key={hex}
                                type="button"
                                onClick={() => updateNode(selectedNode.id, { stroke: hex })}
                                style={{
                                  backgroundColor: hex === "transparent" ? "#111214" : hex,
                                }}
                                className={cn(
                                  "h-5 w-5 rounded-md border cursor-pointer transition-transform hover:scale-110",
                                  active ? "border-white ring-2 ring-indigo-400" : "border-white/20",
                                )}
                              />
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {/* Stroke Style & Font Size */}
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Nét viền
                        </span>
                        <div className="flex gap-1">
                          {(["solid", "dashed", "dotted"] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => updateNode(selectedNode.id, { strokeStyle: st })}
                              className={cn(
                                "flex-1 rounded px-1 py-1 text-[10px] font-medium border cursor-pointer",
                                v.strokeStyle === st
                                  ? "border-indigo-400 bg-indigo-500/25 text-white"
                                  : "border-white/10 bg-white/5 text-slate-300",
                              )}
                            >
                              {st === "solid" ? "Liền" : st === "dashed" ? "Đứt" : "Chấm"}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Cỡ chữ
                        </span>
                        <div className="flex gap-1">
                          {(["sm", "md", "lg"] as const).map((sz) => (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => updateNode(selectedNode.id, { fontSize: sz })}
                              className={cn(
                                "flex-1 rounded px-1 py-1 text-[10px] font-medium uppercase border cursor-pointer",
                                v.fontSize === sz
                                  ? "border-indigo-400 bg-indigo-500/25 text-white"
                                  : "border-white/10 bg-white/5 text-slate-300",
                              )}
                            >
                              {sz}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Opacity */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span className="font-semibold uppercase tracking-wider">Độ mờ</span>
                        <span className="font-mono">{v.opacity}%</span>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={100}
                        step={5}
                        value={v.opacity}
                        onChange={(e) =>
                          updateNode(selectedNode.id, { opacity: Number(e.target.value) })
                        }
                        className="w-full accent-indigo-400 cursor-pointer"
                      />
                    </div>

                    {/* Layers & Actions */}
                    <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => moveNodeLayer(selectedNode.id, "back")}
                        className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/5 py-1 text-[11px] text-slate-300 hover:bg-white/10 cursor-pointer"
                      >
                        <Layers className="h-3 w-3" />
                        <span>Xuống dưới</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => moveNodeLayer(selectedNode.id, "front")}
                        className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/5 py-1 text-[11px] text-slate-300 hover:bg-white/10 cursor-pointer"
                      >
                        <Layers className="h-3 w-3" />
                        <span>Lên trên</span>
                      </button>
                      <button
                        type="button"
                        onClick={duplicateSelectedNode}
                        className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/5 py-1 text-[11px] text-slate-300 hover:bg-white/10 cursor-pointer"
                      >
                        <Copy className="h-3 w-3" />
                        <span>Nhân bản</span>
                      </button>
                      <button
                        type="button"
                        onClick={deleteSelected}
                        className="flex items-center justify-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/15 py-1 text-[11px] text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  </>
                )
              })()}

              {selectedEdge && (
                <>
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <span className="font-semibold text-white">Thuộc tính mũi tên</span>
                    <button
                      type="button"
                      onClick={() => setSelectedEdgeId(null)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Nhãn đường nối
                    </label>
                    <input
                      type="text"
                      value={selectedEdge.label || ""}
                      onChange={(e) => updateEdge(selectedEdge.id, { label: e.target.value })}
                      placeholder="VD: Có / Không..."
                      className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs text-white focus:border-indigo-400 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Kiểu đường nối
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {(["elbow", "curved", "straight"] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => updateEdge(selectedEdge.id, { style: st })}
                          className={cn(
                            "rounded py-1 text-[10px] font-medium border cursor-pointer",
                            (selectedEdge.style || "elbow") === st
                              ? "border-indigo-400 bg-indigo-500/25 text-white"
                              : "border-white/10 bg-white/5 text-slate-300",
                          )}
                        >
                          {st === "elbow" ? "Gấp khúc" : st === "curved" ? "Cong" : "Thẳng"}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Nét vẽ
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {(["solid", "dashed", "dotted"] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => updateEdge(selectedEdge.id, { strokeStyle: st })}
                          className={cn(
                            "rounded py-1 text-[10px] font-medium border cursor-pointer",
                            (selectedEdge.strokeStyle || "solid") === st
                              ? "border-indigo-400 bg-indigo-500/25 text-white"
                              : "border-white/10 bg-white/5 text-slate-300",
                          )}
                        >
                          {st === "solid" ? "Liền" : st === "dashed" ? "Đứt" : "Chấm"}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={deleteSelected}
                    className="flex w-full items-center justify-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/15 py-1.5 text-[11px] text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Xóa mũi tên</span>
                  </button>
                </>
              )}
            </div>
          )}

          {/* ─── FLOATING BOTTOM-LEFT: ZOOM, FIT, VIEW TOGGLES, HISTORY ─── */}
          <div className="absolute bottom-4 left-4 z-30 flex flex-wrap items-center gap-2">
            {/* Zoom Group */}
            <div className="flex h-8 items-center rounded-lg border border-white/15 bg-[#181a1f]/95 shadow-lg backdrop-blur-md">
              <button
                type="button"
                onClick={() => zoomAtCenter(-0.12)}
                title="Thu nhỏ"
                className="flex h-full w-8 items-center justify-center text-slate-300 hover:text-white cursor-pointer"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={fitWholeBoard}
                title="Click để vừa màn hình"
                className="px-2 text-xs font-medium tabular-nums text-slate-200 hover:text-white cursor-pointer"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => zoomAtCenter(0.12)}
                title="Phóng to"
                className="flex h-full w-8 items-center justify-center text-slate-300 hover:text-white cursor-pointer"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Zoom to Fit */}
            <button
              type="button"
              onClick={fitWholeBoard}
              title="Vừa màn hình (Shift+1)"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#181a1f]/95 text-slate-300 shadow-lg backdrop-blur-md hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>

            {/* View Toggle Group */}
            <div className="flex h-8 items-center rounded-lg border border-white/15 bg-[#181a1f]/95 p-0.5 shadow-lg backdrop-blur-md">
              <button
                type="button"
                onClick={() => setShowGrid((v) => !v)}
                title="Bật/Tắt lưới"
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-md cursor-pointer transition-colors",
                  showGrid ? "bg-white/15 text-white" : "text-slate-400 hover:text-white",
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
                  snapToGrid ? "bg-white/15 text-white" : "text-slate-400 hover:text-white",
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
                    viewOnlyLock ? "bg-amber-500/25 text-amber-300" : "text-slate-400 hover:text-white",
                  )}
                >
                  {viewOnlyLock ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                </button>
              )}
            </div>

            {/* History Group */}
            {isInteractiveEdit && (
              <div className="flex h-8 items-center rounded-lg border border-white/15 bg-[#181a1f]/95 shadow-lg backdrop-blur-md">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={history.length === 0}
                  title="Hoàn tác (Ctrl+Z)"
                  className="flex h-full w-8 items-center justify-center text-slate-300 hover:text-white disabled:opacity-35 cursor-pointer"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={redoStack.length === 0}
                  title="Làm lại (Ctrl+Shift+Z)"
                  className="flex h-full w-8 items-center justify-center text-slate-300 hover:text-white disabled:opacity-35 cursor-pointer"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* ─── FLOATING BOTTOM-RIGHT: FRAME STEPPER ─── */}
          {frames.length > 0 && (
            <div className="absolute right-4 bottom-4 z-30">
              {frameMenuOpen && (
                <div className="mb-2 w-52 rounded-xl border border-white/15 bg-[#181a1f] p-1.5 shadow-2xl text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      fitWholeBoard()
                      setFrameMenuOpen(false)
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    <span>Toàn bộ Board</span>
                    <span className="text-[10px] text-slate-400">{nonFrameItems.length}</span>
                  </button>
                  <div className="my-1 border-t border-white/10" />
                  {frames.map((fr, idx) => (
                    <button
                      key={fr.id}
                      type="button"
                      onClick={() => {
                        focusFrame(fr, idx)
                        setFrameMenuOpen(false)
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-slate-200 hover:bg-white/10 cursor-pointer"
                    >
                      <span className="truncate">{fr.label}</span>
                      <span className="text-[10px] text-slate-400">
                        {(membersByFrameId[fr.id] || []).length}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex h-8 items-center rounded-lg border border-white/15 bg-[#181a1f]/95 shadow-lg backdrop-blur-md">
                <button
                  type="button"
                  title="Frame trước ([)"
                  onClick={() => {
                    const nextIdx = (activeFrameIdx - 1 + frames.length) % frames.length
                    focusFrame(frames[nextIdx], nextIdx)
                  }}
                  className="flex h-full w-8 items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setFrameMenuOpen((v) => !v)}
                  className="flex items-center gap-1.5 px-2.5 text-xs font-medium text-slate-200 hover:text-white cursor-pointer"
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
                  className="flex h-full w-8 items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* ─── RIGHT DOCKED BOARD PANEL (Frames / Library / Cài đặt) ─── */}
        {panelOpen && (
          <aside className="flex w-72 shrink-0 flex-col border-l border-white/10 bg-[#141518]">
            {/* Segmented Tabs */}
            <div className="shrink-0 border-b border-white/10 p-2">
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-white/5 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPanelTab("frames")}
                  className={cn(
                    "rounded-md py-1 font-medium transition-colors cursor-pointer",
                    panelTab === "frames"
                      ? "bg-white/15 text-white shadow-xs"
                      : "text-slate-400 hover:text-slate-200",
                  )}
                >
                  Frames
                </button>
                {!readOnly ? (
                  <button
                    type="button"
                    onClick={() => setPanelTab("library")}
                    className={cn(
                      "rounded-md py-1 font-medium transition-colors cursor-pointer",
                      panelTab === "library"
                        ? "bg-white/15 text-white shadow-xs"
                        : "text-slate-400 hover:text-slate-200",
                    )}
                  >
                    Library
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPanelTab("library")}
                    className={cn(
                      "rounded-md py-1 font-medium transition-colors cursor-pointer",
                      panelTab === "library"
                        ? "bg-white/15 text-white shadow-xs"
                        : "text-slate-400 hover:text-slate-200",
                    )}
                  >
                    Tổng quan
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPanelTab("settings")}
                  className={cn(
                    "rounded-md py-1 font-medium transition-colors cursor-pointer",
                    panelTab === "settings"
                      ? "bg-white/15 text-white shadow-xs"
                      : "text-slate-400 hover:text-slate-200",
                  )}
                >
                  {readOnly ? "Ghi chú" : "Cài đặt"}
                </button>
              </div>
            </div>

            {/* Tab Content */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 text-xs">
              {panelTab === "frames" && (
                <>
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={boardSearch}
                      onChange={(e) => setBoardSearch(e.target.value)}
                      placeholder="Tìm trên board..."
                      className="h-8 w-full rounded-lg border border-white/10 bg-white/5 pl-8 pr-7 text-xs text-white placeholder:text-slate-500 focus:border-white/25 focus:outline-none"
                    />
                    {boardSearch && (
                      <button
                        type="button"
                        onClick={() => setBoardSearch("")}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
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
                        <p className="py-6 text-center text-slate-500">Không tìm thấy khối phù hợp</p>
                      ) : (
                        filteredSearchNodes.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              fitBoundsToViewport([n], 160)
                              setSelectedNodeId(n.id)
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-white/10 cursor-pointer"
                          >
                            <span className="truncate font-medium text-slate-200">{n.label}</span>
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
                        className="flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2 text-left hover:bg-white/10 cursor-pointer"
                      >
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-slate-200">
                          <Maximize2 className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-white">Whole Board</p>
                          <p className="text-[11px] text-slate-400">
                            {frames.length} frames · {nonFrameItems.length} items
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
                                ? "bg-white/10 ring-1 ring-white/20"
                                : "hover:bg-white/[0.06]",
                            )}
                          >
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-slate-300">
                              <FrameIcon className="h-3.5 w-3.5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-medium text-slate-100">{frame.label}</p>
                              <p className="text-[11px] text-slate-400">{count} items</p>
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
                          className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2 text-left text-slate-200 hover:bg-white/10 cursor-pointer"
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

                  <div className="space-y-2 border-t border-white/10 pt-3">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Templates ({CANVAS_TEMPLATES.length})
                    </span>
                    <div className="space-y-1.5">
                      {CANVAS_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => applyTemplate(tpl.id)}
                          className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-left hover:bg-white/10 cursor-pointer"
                        >
                          <p className="font-semibold text-white">{tpl.label}</p>
                          <p className="mt-0.5 text-[11px] text-slate-400 leading-snug">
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
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-1.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Thống kê Board
                    </p>
                    <p className="text-slate-200">{frames.length} Frames nhóm</p>
                    <p className="text-slate-200">{nonFrameItems.length} Khối nội dung</p>
                    <p className="text-slate-200">{edges.length} Đường kết nối</p>
                  </div>
                  {summary && (
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Mô tả
                      </p>
                      <p className="text-slate-300 leading-relaxed">{summary}</p>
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
                      <p className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-slate-300 leading-relaxed whitespace-pre-wrap">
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
                          className="w-full rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-white/25 focus:outline-none resize-none"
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
                          className="h-8 w-full rounded-lg border border-white/10 bg-[#1c1f26] px-2 text-xs text-white focus:outline-none"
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
                              className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-slate-200"
                            >
                              #{t}
                              <button
                                type="button"
                                onClick={() => setTags(tags.filter((x) => x !== t))}
                                className="text-slate-400 hover:text-white cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                        <div className="flex gap-1.5">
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
                            className="h-7 flex-1 rounded-lg border border-white/10 bg-white/5 px-2 text-xs text-white placeholder:text-slate-500 focus:outline-none"
                          />
                        </div>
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
                          className="w-full rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-white/25 focus:outline-none resize-none"
                        />
                      </div>

                      <label className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 cursor-pointer">
                        <span className="inline-flex items-center gap-2">
                          <Pin className="h-3.5 w-3.5 text-amber-400" />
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

                      <label className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 cursor-pointer">
                        <span className="inline-flex items-center gap-2">
                          <MessageSquare className="h-3.5 w-3.5 text-slate-300" />
                          <span>Cho phép bình luận</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={!commentsLocked}
                          onChange={(e) => {
                            setCommentsLocked(!e.target.checked)
                            setDirty(true)
                          }}
                          className="accent-indigo-500 rounded"
                        />
                      </label>

                      <div className="rounded-xl bg-white p-2.5 text-slate-900">
                        <KnowledgeVisibilityControl
                          visibility={visibility}
                          allowedRoles={allowedRoles}
                          onChange={(v, roles) => {
                            setVisibility(v)
                            setAllowedRoles(roles)
                            setDirty(true)
                          }}
                        />
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* ─── EXPORT MODAL ─── */}
      {exportModalOpen && (
        <div
          onClick={() => setExportModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#181a1f] p-5 text-slate-100 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-sm font-bold text-white">Export Board</h3>
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-medium">Định dạng</span>
                <div className="flex gap-1 rounded-lg bg-white/5 p-0.5">
                  {(["png", "svg"] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setExportFormat(fmt)}
                      className={cn(
                        "rounded-md px-3 py-1 font-semibold uppercase cursor-pointer",
                        exportFormat === fmt ? "bg-white text-slate-950" : "text-slate-400",
                      )}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              {exportFormat === "png" && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-300 font-medium">Độ phân giải</span>
                  <div className="flex gap-1 rounded-lg bg-white/5 p-0.5">
                    {([1, 2] as const).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => setExportScale(sc)}
                        className={cn(
                          "rounded-md px-3 py-1 font-semibold cursor-pointer",
                          exportScale === sc ? "bg-white text-slate-950" : "text-slate-400",
                        )}
                      >
                        {sc}x
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-medium">Nền xuất file</span>
                <div className="flex gap-1 rounded-lg bg-white/5 p-0.5">
                  {(
                    [
                      { id: "dark", label: "Dark" },
                      { id: "light", label: "Light" },
                      { id: "transparent", label: "Trong suốt" },
                    ] as const
                  ).map((bgOpt) => (
                    <button
                      key={bgOpt.id}
                      type="button"
                      onClick={() => setExportBg(bgOpt.id)}
                      className={cn(
                        "rounded-md px-2.5 py-1 font-medium cursor-pointer",
                        exportBg === bgOpt.id ? "bg-white text-slate-950" : "text-slate-400",
                      )}
                    >
                      {bgOpt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setExportModalOpen(false)}
                className="border-white/15 bg-transparent text-slate-200 hover:bg-white/10"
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
                className="bg-white text-slate-950 hover:bg-slate-200 font-semibold"
              >
                {exporting ? "Đang xuất..." : "Tải xuống"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── KEYBOARD SHORTCUTS MODAL ─── */}
      {shortcutsOpen && (
        <div
          onClick={() => setShortcutsOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#181a1f] p-5 text-slate-100 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-sm font-bold text-white">Phím tắt Whiteboard</h3>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2">
              {[
                ["H", "Kéo trang (Hand)"],
                ["V", "Chọn (Select)"],
                ["F", "Thêm Frame"],
                ["R / D / O", "Rect / Thoi / Elip"],
                ["S / T", "Sticky / Chữ"],
                ["A / P / E", "Mũi tên / Vẽ / Tẩy"],
                ["Shift + 1", "Vừa màn hình"],
                ["[ / ]", "Frame trước / sau"],
                ["Ctrl + Z", "Hoàn tác"],
                ["Ctrl + D", "Nhân bản khối"],
                ["Double click", "Sửa chữ trực tiếp"],
                ["Delete", "Xóa khối đã chọn"],
              ].map(([key, desc]) => (
                <div key={key} className="flex items-center justify-between gap-2 py-0.5">
                  <span className="text-slate-300">{desc}</span>
                  <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
