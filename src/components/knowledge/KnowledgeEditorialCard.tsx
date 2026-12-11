import React, { useEffect, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Bot, GripVertical, MessageSquare, Pin, Shield, Users } from "lucide-react"
import { UserAvatar } from "@/components/common/UserAvatar"
import { extractGoogleDriveFileId, getDriveImageCandidates } from "@/lib/driveImageUrl"
import { fetchDriveImagePreviewDataUrl, getFallbackKnowledgeCover } from "@/services/knowledgeService"
import { KnowledgeImage } from "./KnowledgeImage"
import { springs, staggerItemVariants } from "@/lib/motion"
import { cn } from "@/lib/utils"
import type { KnowledgeItemMeta, KnowledgeType } from "@/types/knowledge"

export type RgbTuple = [number, number, number]

export const DEFAULT_TINT_BY_TYPE: Record<KnowledgeType, RgbTuple> = {
  doc: [24, 42, 74],
  canvas: [46, 30, 74],
  dashboard: [14, 52, 58],
}

export const TYPE_LABEL_AND_DOT: Record<KnowledgeType, { label: string; dotClass: string }> = {
  doc: { label: "Tài liệu", dotClass: "bg-blue-600" },
  canvas: { label: "Canvas Flow", dotClass: "bg-violet-600" },
  dashboard: { label: "Dashboard", dotClass: "bg-emerald-600" },
}

export const coverTintCache = new Map<string, RgbTuple>()
const COVER_TINT_STORAGE_KEY = "ux_mb_cover_tint_cache_v1"

export function isValidRgbTuple(value: unknown): value is RgbTuple {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 255)
  )
}

function getTintCacheKey(url: string): string {
  const trimmed = String(url || "").trim()
  if (!trimmed) return ""
  const fileId = extractGoogleDriveFileId(trimmed)
  return fileId ? `drive:${fileId}` : trimmed
}

export function getCachedCoverTint(url: string): RgbTuple | undefined {
  const key = getTintCacheKey(url)
  if (!key) return undefined
  const mem = coverTintCache.get(key) ?? coverTintCache.get(url)
  if (mem) return mem
  if (typeof window === "undefined") return undefined
  try {
    const raw = window.localStorage.getItem(COVER_TINT_STORAGE_KEY)
    if (!raw) return undefined
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const found = parsed[key] ?? parsed[url]
    if (isValidRgbTuple(found)) {
      coverTintCache.set(key, found)
      return found
    }
  } catch {}
  return undefined
}

export function setCachedCoverTint(url: string, rgb: RgbTuple): void {
  const key = getTintCacheKey(url)
  if (!key || !isValidRgbTuple(rgb)) return
  coverTintCache.set(key, rgb)
  if (url) coverTintCache.set(url, rgb)
  if (typeof window === "undefined") return
  try {
    const raw = window.localStorage.getItem(COVER_TINT_STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
    parsed[key] = rgb
    const keys = Object.keys(parsed)
    if (keys.length > 150) {
      delete parsed[keys[0]]
    }
    window.localStorage.setItem(COVER_TINT_STORAGE_KEY, JSON.stringify(parsed))
  } catch {}
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
  else if (max === gn) h = (bn - rn) / d + 2
  else h = (rn - gn) / d + 4
  h /= 6
  return [h, s, l]
}

function hslToRgb(h: number, s: number, l: number): RgbTuple {
  if (s === 0) {
    const v = Math.round(l * 255)
    return [v, v, v]
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t
    if (tt < 0) tt += 1
    if (tt > 1) tt -= 1
    if (tt < 1 / 6) return p + (q - p) * 6 * tt
    if (tt < 1 / 2) return q
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6
    return p
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ]
}

function tuneExtractedTint(r: number, g: number, b: number): RgbTuple {
  const [h, s, l] = rgbToHsl(r, g, b)
  const tunedL = Math.min(0.34, Math.max(0.16, l))
  const tunedS = s > 0.06 ? Math.min(0.75, Math.max(s * 1.15, 0.24)) : s
  return hslToRgb(h, tunedS, tunedL)
}

function sampleImageToTint(img: HTMLImageElement): RgbTuple | null {
  try {
    const size = 24
    const canvas = document.createElement("canvas")
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, size, size)
    const data = ctx.getImageData(0, 0, size, size).data

    let rSum = 0
    let gSum = 0
    let bSum = 0
    let totalWeight = 0

    for (let y = 0; y < size; y += 1) {
      const regionWeight = y >= 10 ? 1.35 : 0.85
      for (let x = 0; x < size; x += 1) {
        const idx = (y * size + x) * 4
        const alpha = data[idx + 3]
        if (alpha < 128) continue
        const pr = data[idx]
        const pg = data[idx + 1]
        const pb = data[idx + 2]
        const [, sat, lum] = rgbToHsl(pr, pg, pb)
        const lumWeight = lum > 0.08 && lum < 0.92 ? 1 : 0.2
        const weight = (0.2 + sat * 3.2) * lumWeight * regionWeight
        rSum += pr * weight
        gSum += pg * weight
        bSum += pb * weight
        totalWeight += weight
      }
    }

    if (totalWeight <= 0) return null
    return tuneExtractedTint(
      rSum / totalWeight,
      gSum / totalWeight,
      bSum / totalWeight,
    )
  } catch {
    return null
  }
}

function loadImageAndSample(src: string, useCors: boolean): Promise<RgbTuple | null> {
  return new Promise((resolve) => {
    const img = new Image()
    if (useCors) {
      img.crossOrigin = "anonymous"
      img.referrerPolicy = "no-referrer"
    }
    img.onload = () => resolve(sampleImageToTint(img))
    img.onerror = () => resolve(null)
    img.src = src
  })
}

export async function extractCoverTintRgb(url: string, fallback: RgbTuple): Promise<RgbTuple> {
  const cached = getCachedCoverTint(url)
  if (cached) return cached
  if (typeof window === "undefined" || typeof document === "undefined") {
    return fallback
  }

  const fileId = extractGoogleDriveFileId(url)
  if (fileId) {
    const gatewayPreviewUrl = `/api/gateway?drive_preview=${encodeURIComponent(fileId)}`
    const gatewaySampled = await loadImageAndSample(gatewayPreviewUrl, true)
    if (gatewaySampled) {
      setCachedCoverTint(url, gatewaySampled)
      return gatewaySampled
    }
  }

  const candidates = getDriveImageCandidates(url, "w160")
  for (const candidate of candidates) {
    const sampled = await loadImageAndSample(candidate, !/^(data:|blob:)/i.test(candidate))
    if (sampled) {
      setCachedCoverTint(url, sampled)
      return sampled
    }
  }

  if (fileId) {
    const dataUrl = await fetchDriveImagePreviewDataUrl(fileId)
    if (dataUrl) {
      const sampled = await loadImageAndSample(dataUrl, false)
      if (sampled) {
        setCachedCoverTint(url, sampled)
        return sampled
      }
    }
  }

  return fallback
}

export interface KnowledgeEditorialCardProps {
  item: KnowledgeItemMeta
  coverSrc: string
  formattedDate: string
  onOpen: () => void
  canPin?: boolean
  onTogglePin?: () => void
  reorderable?: boolean
  isDragging?: boolean
  isOverlay?: boolean
  orderIndex?: number
  onPointerDownCard?: (e: React.PointerEvent<HTMLElement>) => void
  cardRef?: (el: HTMLElement | null) => void
}

export function KnowledgeEditorialCard({
  item,
  coverSrc,
  formattedDate,
  onOpen,
  canPin = false,
  onTogglePin,
  reorderable = false,
  isDragging = false,
  isOverlay = false,
  orderIndex,
  onPointerDownCard,
  cardRef,
}: KnowledgeEditorialCardProps) {
  const fallbackRgb = DEFAULT_TINT_BY_TYPE[item.type]
  const persistedRgb = isValidRgbTuple(item.coverTintRgb) ? item.coverTintRgb : undefined
  const [tintRgb, setTintRgb] = useState<RgbTuple>(
    () => persistedRgb ?? getCachedCoverTint(coverSrc) ?? fallbackRgb,
  )

  useEffect(() => {
    let active = true
    if (persistedRgb) {
      setTintRgb(persistedRgb)
      return () => {
        active = false
      }
    }
    const cached = getCachedCoverTint(coverSrc)
    if (cached) {
      setTintRgb(cached)
      return () => {
        active = false
      }
    }
    setTintRgb(fallbackRgb)
    extractCoverTintRgb(coverSrc, fallbackRgb).then((rgb) => {
      if (active) setTintRgb(rgb)
    })
    return () => {
      active = false
    }
  }, [coverSrc, fallbackRgb, persistedRgb])

  const [r, g, b] = tintRgb
  const typeMeta = TYPE_LABEL_AND_DOT[item.type]

  return (
    <motion.article
      ref={cardRef}
      layout={isOverlay ? undefined : "position"}
      variants={isOverlay ? undefined : staggerItemVariants}
      whileHover={isDragging || isOverlay ? undefined : { y: -4 }}
      whileTap={isDragging || isOverlay ? undefined : { scale: 0.985 }}
      transition={springs.snappy}
      draggable={false}
      onPointerDown={onPointerDownCard}
      onClick={onOpen}
      style={{ backgroundColor: `rgb(${r}, ${g}, ${b})` }}
      className={cn(
        "group relative isolate flex w-full aspect-[4/4.3] sm:aspect-[4/4.6] min-h-[18.5rem] flex-col overflow-hidden rounded-2xl p-0 shadow-sm hover:shadow-md transition-[box-shadow,background-color] duration-500",
        reorderable && !isDragging && !isOverlay
          ? "select-none touch-pan-y cursor-grab"
          : "cursor-pointer",
        isDragging &&
          !isOverlay &&
          "opacity-35 ring-2 ring-dashed ring-amber-400 scale-[0.98]",
        isOverlay &&
          "scale-[1.03] -rotate-1 ring-2 ring-amber-400 shadow-2xl pointer-events-none select-none",
      )}
    >
      {/* Full-bleed background photo + smooth zoom on hover */}
      <KnowledgeImage
        src={coverSrc}
        fallbackSrc={getFallbackKnowledgeCover(item)}
        alt={item.title}
        loading="lazy"
        draggable={false}
        className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-out motion-safe:group-hover:scale-105 motion-reduce:transition-none"
      />

      {/* Progressive blur under the lower gradient */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] backdrop-blur-xl"
        style={{
          WebkitMaskImage:
            "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 38%, black 75%)",
          maskImage:
            "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 38%, black 75%)",
        }}
      />

      {/* Photo-extracted color gradient scrim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          background: `linear-gradient(to bottom, rgba(${r},${g},${b},0.04) 0%, rgba(${r},${g},${b},0.18) 42%, rgba(${r},${g},${b},0.78) 72%, rgba(${r},${g},${b},0.96) 100%)`,
        }}
      />

      {/* Card Content Overlay */}
      <div className="relative z-20 flex flex-1 flex-col justify-between p-4 sm:p-5">
        {/* Top row: white pill badge + capability pills */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/95 hover:bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-900 shadow-sm shadow-black/10 transition-colors">
              {reorderable && !isDragging && !isOverlay && (
                <GripVertical className="h-3 w-3 text-slate-400 opacity-70 group-hover:opacity-100 -ml-0.5 shrink-0" />
              )}
              <span className={cn("size-1.5 rounded-full shrink-0", typeMeta.dotClass)} aria-hidden="true" />
              <span>{typeMeta.label}</span>
            </span>
            {(isDragging || isOverlay) && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-950 shadow-sm tabular-nums">
                <GripVertical className="h-2.5 w-2.5" />
                <span>#{(orderIndex ?? 0) + 1}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <AnimatePresence mode="wait" initial={false}>
              {item.pinned ? (
                canPin && onTogglePin ? (
                  <motion.button
                    key="pinned-btn"
                    type="button"
                    title="Bỏ ghim bài viết"
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    whileHover={{ scale: 1.06 }}
                    whileTap={{ scale: 0.88 }}
                    transition={springs.snappy}
                    onClick={(e) => {
                      e.stopPropagation()
                      onTogglePin()
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-400/95 hover:bg-amber-300 px-2 py-0.5 text-[10px] font-semibold text-slate-950 shadow-xs cursor-pointer transition-colors"
                  >
                    <Pin className="h-2.5 w-2.5" />
                    <span>Đã ghim</span>
                  </motion.button>
                ) : (
                  <motion.span
                    key="pinned-badge"
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    transition={springs.snappy}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-400/95 px-2 py-0.5 text-[10px] font-semibold text-slate-950 shadow-xs"
                  >
                    <Pin className="h-2.5 w-2.5" />
                    <span>Đã ghim</span>
                  </motion.span>
                )
              ) : (
                canPin &&
                onTogglePin && (
                  <motion.button
                    key="pin-action-btn"
                    type="button"
                    title="Ghim bài viết lên đầu"
                    whileHover={{ scale: 1.08 }}
                    whileTap={{ scale: 0.88 }}
                    transition={springs.snappy}
                    onClick={(e) => {
                      e.stopPropagation()
                      onTogglePin()
                    }}
                    className="opacity-0 group-hover:opacity-100 inline-flex items-center justify-center rounded-full border border-white/20 bg-black/45 p-1 text-white/90 hover:bg-amber-400 hover:text-slate-950 hover:border-amber-300 backdrop-blur-md transition-all cursor-pointer"
                  >
                    <Pin className="h-3 w-3" />
                  </motion.button>
                )
              )}
            </AnimatePresence>
            {item.status === "draft" && (
              <span className="rounded-full bg-amber-400/95 px-2 py-0.5 text-[10px] font-semibold text-slate-950 shadow-xs">
                Nháp
              </span>
            )}
            {item.aiEnabled && item.status === "published" && (
              <span
                title="Đã bật cho AI Chats tham khảo"
                className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/45 px-2 py-0.5 text-[10px] font-medium text-white/95 backdrop-blur-md"
              >
                <Bot className="h-3 w-3 text-violet-300" />
                <span>AI</span>
              </span>
            )}
            {item.visibility !== "all" && (
              <span
                title={
                  item.visibility === "internal"
                    ? "Nội bộ UX (Admin, Design Owner, Designer)"
                    : `Chỉ định: ${(item.allowedRoles || []).join(", ")}`
                }
                className="inline-flex items-center justify-center rounded-full border border-white/15 bg-black/45 p-1 text-white/90 backdrop-blur-md"
              >
                {item.visibility === "internal" ? (
                  <Shield className="h-3 w-3" />
                ) : (
                  <Users className="h-3 w-3" />
                )}
              </span>
            )}
          </div>
        </div>

        {/* Bottom Editorial Text Block */}
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-[10px] font-medium tracking-[0.12em] text-white/75 uppercase truncate">
            {item.category}
          </span>

          <h3 className="text-base sm:text-[17px] leading-snug font-semibold text-white tracking-tight line-clamp-2">
            {item.title}
          </h3>

          <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-white/80">
            <div className="flex items-center gap-1.5 min-w-0">
              <UserAvatar name={item.authorName} avatarUrl={item.authorAvatar} size="xs" />
              <span className="truncate font-medium text-white/90">{item.authorName}</span>
              <span className="text-white/40">·</span>
              <span className="shrink-0 tabular-nums">{formattedDate}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {item.type === "canvas" && (
                <span className="tabular-nums text-[10px] text-white/75">
                  {item.previewNodes ?? 0} khối
                </span>
              )}
              {!item.commentsLocked && (
                <span className="inline-flex items-center gap-1">
                  <MessageSquare className="h-3 w-3" />
                  <span className="tabular-nums">{item.commentCount || 0}</span>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </motion.article>
  )
}
