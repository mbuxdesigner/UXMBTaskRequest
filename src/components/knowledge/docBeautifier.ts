import {
  blocksToMarkdown,
  createBlock,
  markdownToBlocks,
  type CalloutKind,
  type DocBlock,
} from "./notionBlocks.ts"
import { KNOWLEDGE_CATEGORIES } from "../../types/knowledge.ts"

export type BeautifyRuleId =
  | "headings"
  | "callouts"
  | "lists"
  | "key_values"
  | "tables_code"
  | "spacing_dividers"
  | "summary"
  | "category_tags"

export interface BeautifySuggestion {
  id: BeautifyRuleId
  title: string
  shortLabel: string
  description: string
  count: number
  kind: "structure" | "format" | "metadata"
}

export interface BeautifyDocInput {
  title: string
  summary: string
  content: string
  category: string
  tags: string[]
}

export interface BeautifyAnalysis {
  score: number
  scoreLabel: "Cần làm đẹp" | "Khá tốt" | "Chuẩn đẹp"
  suggestions: BeautifySuggestion[]
  signature: string
  suggestedSummary?: string
  suggestedCategory?: string
  suggestedTags: string[]
}

export interface BeautifyResult {
  title: string
  summary: string
  content: string
  category: string
  tags: string[]
  appliedRules: BeautifyRuleId[]
  changeSummary: string[]
}

interface RuleCounters {
  headings: number
  callouts: number
  lists: number
  key_values: number
  tables_code: number
  spacing_dividers: number
}

const ALL_RULES: BeautifyRuleId[] = [
  "headings",
  "callouts",
  "lists",
  "key_values",
  "tables_code",
  "spacing_dividers",
  "summary",
  "category_tags",
]

const CALLOUT_PREFIX_PATTERNS: Array<{ kind: CalloutKind; re: RegExp }> = [
  {
    kind: "WARNING",
    re: /^(?:⚠️|🚨|❗|\[!WARNING\])\s*(.+)$/i,
  },
  {
    kind: "WARNING",
    re: /^(?:⚠️|🚨|❗)?\s*(?:cảnh\s*báo|warning|quan\s*trọng|important|chú\s*ý\s*quan\s*trọng)\s*[:：\-–]\s*(.+)$/i,
  },
  {
    kind: "TIP",
    re: /^(?:💡|✨|\[!TIP\])\s*(.+)$/i,
  },
  {
    kind: "TIP",
    re: /^(?:💡|✨)?\s*(?:mẹo|tip|gợi\s*ý|best\s*practice|khuyến\s*nghị)\s*[:：\-–]\s*(.+)$/i,
  },
  {
    kind: "NOTE",
    re: /^(?:📌|📝|ℹ️|\[!NOTE\])\s*(.+)$/i,
  },
  {
    kind: "NOTE",
    re: /^(?:📌|📝|ℹ️)?\s*(?:lưu\s*ý|chú\s*ý|ghi\s*chú|note|nhắc\s*nhở)\s*[:：\-–]\s*(.+)$/i,
  },
]

const UNICODE_BULLET_RE = /^(?:[•●▪▫◦◆◇➤➔➜→–—]|\+(?=\s))\s+(.+)$/
const TODO_UNCHECKED_RE = /^(?:☐|⬜|\[\s?\]|TODO\s*[:：])\s*(.+)$/i
const TODO_CHECKED_RE = /^(?:☑|✅|✔|\[[xX]\])\s*(.+)$/
const NUMBERED_PAREN_RE = /^(\d+)\)\s+(.+)$/

const MERMAID_START_RE =
  /^(?:flowchart|graph|sequenceDiagram|stateDiagram(?:-v2)?|erDiagram|gantt|classDiagram|journey|pie)\b/

const CATEGORY_KEYWORDS: Array<{
  category: string
  keywords: string[]
  defaultTags: string[]
}> = [
  {
    category: "Design System",
    keywords: [
      "design system",
      "token",
      "tokens",
      "figma",
      "component",
      "ui kit",
      "typography",
      "spacing",
      "color",
      "bảng màu",
      "component library",
    ],
    defaultTags: ["design-system", "tokens", "ui-components"],
  },
  {
    category: "Quy trình & Chuẩn",
    keywords: [
      "quy trình",
      "tiêu chuẩn",
      "handoff",
      "checklist",
      "nguyên tắc",
      "chuẩn",
      "sop",
      "workflow",
      "review",
      "guideline",
      "quy định",
    ],
    defaultTags: ["quy-trinh", "handoff", "guideline"],
  },
  {
    category: "UX Research",
    keywords: [
      "research",
      "usability",
      "phỏng vấn",
      "khảo sát",
      "user test",
      "insight",
      "persona",
      "hành trình",
      "journey",
      "heatmap",
      "a/b test",
    ],
    defaultTags: ["ux-research", "usability", "insight"],
  },
  {
    category: "Báo cáo",
    keywords: [
      "báo cáo",
      "kpi",
      "metrics",
      "thống kê",
      "hiệu suất",
      "tổng kết",
      "quarterly",
      "okr",
      "sla",
      "tỷ lệ",
    ],
    defaultTags: ["bao-cao", "kpi", "metrics"],
  },
  {
    category: "Sản phẩm / Squad",
    keywords: [
      "squad",
      "prd",
      "feature",
      "tính năng",
      "release",
      "sprint",
      "product",
      "app mb",
      "biz mb",
      "mbbank",
    ],
    defaultTags: ["product", "squad", "feature"],
  },
  {
    category: "Onboarding",
    keywords: [
      "onboarding",
      "nhân sự mới",
      "newbie",
      "làm quen",
      "hướng dẫn ban đầu",
      "tân binh",
      "welcome",
    ],
    defaultTags: ["onboarding", "new-joiner", "guide"],
  },
]

function normalizeVi(text: string): string {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
}

function stripMarkdownPlain(text: string): string {
  return String(text || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
}

function countWords(text: string): number {
  const clean = stripMarkdownPlain(text)
  return clean ? clean.split(/\s+/).filter(Boolean).length : 0
}

function matchCalloutLine(line: string): { kind: CalloutKind; text: string } | null {
  const trimmed = line.trim()
  if (!trimmed) return null
  for (const pat of CALLOUT_PREFIX_PATTERNS) {
    const m = trimmed.match(pat.re)
    if (m && m[1]?.trim()) {
      return { kind: pat.kind, text: m[1].trim() }
    }
  }
  return null
}

function isCalloutPrefix(line: string): boolean {
  return matchCalloutLine(line) !== null
}

function detectHeadingLevel(
  line: string,
  nextLine?: string,
): { level: "h2" | "h3"; text: string } | null {
  const trimmed = line.trim()
  if (!trimmed || trimmed.length < 4 || trimmed.length > 85) return null
  if (/https?:\/\//i.test(trimmed)) return null
  if (isCalloutPrefix(trimmed)) return null
  if (/[.,;]$/.test(trimmed)) return null

  const words = trimmed.split(/\s+/).filter(Boolean)
  if (words.length > 14) return null

  // 1.1 Sub-section or Bước 1: ...
  const subNumMatch = trimmed.match(/^(?:(\d+\.\d+\.?)\s+|(?:bước|step)\s+\d+\s*[:：\-–]\s*)(.+)$/i)
  if (subNumMatch && subNumMatch[2]?.trim()) {
    return { level: "h3", text: trimmed }
  }

  // 1. Bối cảnh / I. Tổng quan / Phần 1: ... / Mục 2 - ...
  const mainNumMatch = trimmed.match(
    /^(?:(\d+\.|[IVX]+\.)\s+|(?:phần|mục|chương)\s+\d+\s*[:：\-–]\s*)(.+)$/i,
  )
  if (mainNumMatch && mainNumMatch[2]?.trim() && !trimmed.includes(": ")) {
    return { level: "h2", text: trimmed }
  }
  if (/^(?:phần|mục|chương)\s+\d+\s*[:：\-–]\s*(.+)$/i.test(trimmed)) {
    return { level: "h2", text: trimmed }
  }

  // ALL CAPS standalone title (e.g. NGUYÊN TẮC LÀM VIỆC)
  const lettersOnly = trimmed.replace(/[^a-zA-ZÀ-ỹ]/g, "")
  if (
    lettersOnly.length >= 4 &&
    trimmed.length <= 75 &&
    trimmed === trimmed.toUpperCase() &&
    trimmed !== trimmed.toLowerCase()
  ) {
    return { level: "h2", text: trimmed }
  }

  // Standalone bold line: **Tiêu đề mục**
  const boldLineMatch = trimmed.match(/^\*\*([^*]{4,80})\*\*$/)
  if (boldLineMatch && !/[.,;]$/.test(boldLineMatch[1].trim())) {
    return { level: "h2", text: boldLineMatch[1].trim() }
  }

  // Short colon-ending header before a list (e.g. "Các bước thực hiện:")
  if (
    trimmed.endsWith(":") &&
    trimmed.length <= 65 &&
    words.length <= 10 &&
    nextLine &&
    (UNICODE_BULLET_RE.test(nextLine.trim()) ||
      /^\s*([-*]|\d+[.)])\s+/.test(nextLine.trim()) ||
      TODO_UNCHECKED_RE.test(nextLine.trim()) ||
      TODO_CHECKED_RE.test(nextLine.trim()))
  ) {
    return { level: "h3", text: trimmed.slice(0, -1).trim() }
  }

  return null
}

function matchKeyValue(line: string): { key: string; value: string } | null {
  const trimmed = line.trim()
  if (!trimmed || /^https?:\/\//i.test(trimmed)) return null
  if (trimmed.startsWith("**")) return null
  if (isCalloutPrefix(trimmed)) return null

  const colonIdx = trimmed.indexOf(":")
  if (colonIdx < 2 || colonIdx > 36) return null
  const key = trimmed.slice(0, colonIdx).trim()
  const value = trimmed.slice(colonIdx + 1).trim()
  if (!key || !value) return null
  if (/[*[\]`<>]/.test(key)) return null
  if (/^\d+$/.test(key)) return null
  return { key, value }
}

function tryParseJsonBlock(text: string): string | null {
  const trimmed = text.trim()
  if (
    !(
      (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
      (trimmed.startsWith("[") && trimmed.endsWith("]"))
    )
  ) {
    return null
  }
  if (trimmed.length < 10) return null
  try {
    const parsed = JSON.parse(trimmed)
    return JSON.stringify(parsed, null, 2)
  } catch {
    return null
  }
}

function tryParseTabTable(lines: string[], startIndex: number): { rows: string[][]; endIndex: number } | null {
  const splitRow = (line: string) => line.split("\t").map((c) => c.trim())
  const firstCols = splitRow(lines[startIndex])
  if (firstCols.length < 2) return null

  const rows: string[][] = [firstCols]
  let idx = startIndex + 1
  while (idx < lines.length) {
    const cols = splitRow(lines[idx])
    if (cols.length < 2) break
    rows.push(cols)
    idx += 1
  }
  if (rows.length < 2) return null

  const maxCols = Math.max(...rows.map((r) => r.length))
  const normalized = rows.map((r) => Array.from({ length: maxCols }, (_, c) => r[c] ?? ""))
  return { rows: normalized, endIndex: idx }
}

function cleanTextSpacing(text: string): { text: string; changed: boolean } {
  const cleaned = text
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/ {2,}/g, " ")
        .replace(/\s+([,.;!?])/g, "$1")
        .trimEnd(),
    )
    .join("\n")
  return { text: cleaned, changed: cleaned !== text }
}

function suggestSummaryFromBlocks(blocks: DocBlock[], title: string): string | undefined {
  const candidateTexts: string[] = []
  for (const b of blocks) {
    if (b.type === "code" || b.type === "divider" || b.type === "image" || b.type === "table") {
      continue
    }
    const plain = stripMarkdownPlain(b.text)
    if (!plain || plain.toLowerCase() === title.trim().toLowerCase()) continue
    if (b.type === "paragraph" || b.type === "callout" || b.type === "quote") {
      candidateTexts.push(plain)
      if (candidateTexts.join(" ").length >= 160) break
    }
  }
  if (candidateTexts.length === 0) {
    for (const b of blocks) {
      if (b.type === "bullet" || b.type === "numbered" || b.type === "todo") {
        const plain = stripMarkdownPlain(b.text)
        if (plain) candidateTexts.push(plain)
        if (candidateTexts.join(" ").length >= 140) break
      }
    }
  }
  const joined = candidateTexts.join(" ").replace(/\s+/g, " ").trim()
  if (joined.length < 20) return undefined
  if (joined.length <= 155) return joined
  const slice = joined.slice(0, 152)
  const lastSpace = slice.lastIndexOf(" ")
  const cut = lastSpace > 90 ? slice.slice(0, lastSpace) : slice
  return `${cut.replace(/[.,;:\-–]+$/, "")}...`
}

function suggestCategoryAndTags(
  title: string,
  content: string,
  currentCategory: string,
  currentTags: string[],
): { suggestedCategory?: string; suggestedTags: string[] } {
  const hay = normalizeVi(`${title} ${stripMarkdownPlain(content)}`)
  let bestCat: string | undefined
  let bestScore = 0
  let bestTags: string[] = []

  for (const entry of CATEGORY_KEYWORDS) {
    let score = 0
    for (const kw of entry.keywords) {
      if (hay.includes(normalizeVi(kw))) {
        score += kw.includes(" ") ? 2 : 1
      }
    }
    if (score > bestScore) {
      bestScore = score
      bestCat = entry.category
      bestTags = entry.defaultTags
    }
  }

  const validCurrent = KNOWLEDGE_CATEGORIES.includes(
    currentCategory as (typeof KNOWLEDGE_CATEGORIES)[number],
  )
  const suggestedCategory =
    bestCat &&
    bestScore >= 2 &&
    bestCat !== currentCategory &&
    (!validCurrent || currentCategory === KNOWLEDGE_CATEGORIES[0] || currentCategory === "Khác")
      ? bestCat
      : undefined

  const existingLower = new Set(currentTags.map((t) => t.toLowerCase()))
  const candidateTags: string[] = []
  if (bestScore >= 1) {
    for (const t of bestTags) {
      if (!existingLower.has(t.toLowerCase()) && !candidateTags.includes(t)) {
        candidateTags.push(t)
      }
    }
  }

  return {
    suggestedCategory,
    suggestedTags: currentTags.length < 2 ? candidateTags.slice(0, 4 - currentTags.length) : [],
  }
}

function transformBlocks(
  input: BeautifyDocInput,
  activeRules: Set<BeautifyRuleId>,
): { blocks: DocBlock[]; counters: RuleCounters } {
  const rawBlocks = markdownToBlocks(input.content)
  const counters: RuleCounters = {
    headings: 0,
    callouts: 0,
    lists: 0,
    key_values: 0,
    tables_code: 0,
    spacing_dividers: 0,
  }

  const result: DocBlock[] = []

  for (let idx = 0; idx < rawBlocks.length; idx += 1) {
    const block = rawBlocks[idx]
    const prevBlock = idx > 0 ? rawBlocks[idx - 1] : null
    const nextBlock = idx + 1 < rawBlocks.length ? rawBlocks[idx + 1] : null
    // Never touch code, image, table, divider, callout, or existing headings
    if (
      block.type === "code" ||
      block.type === "image" ||
      block.type === "table" ||
      block.type === "divider" ||
      block.type === "callout" ||
      block.type === "h1" ||
      block.type === "h2" ||
      block.type === "h3"
    ) {
      result.push(block)
      continue
    }

    // Standalone numbered line (e.g. "1. Bối cảnh dự án" followed by paragraph) -> H2
    if (
      activeRules.has("headings") &&
      block.type === "numbered" &&
      prevBlock?.type !== "numbered" &&
      nextBlock?.type !== "numbered"
    ) {
      const trimmedNumText = block.text.trim()
      const wordsInNum = trimmedNumText.split(/\s+/).filter(Boolean)
      if (
        trimmedNumText.length >= 4 &&
        trimmedNumText.length <= 80 &&
        wordsInNum.length <= 12 &&
        !/[.,;]$/.test(trimmedNumText) &&
        !/https?:\/\//i.test(trimmedNumText) &&
        !isCalloutPrefix(trimmedNumText) &&
        !matchKeyValue(trimmedNumText)
      ) {
        counters.headings += 1
        result.push(createBlock("h2", { text: `1. ${trimmedNumText}` }))
        continue
      }
    }

    if (block.type === "bullet" || block.type === "numbered" || block.type === "todo" || block.type === "quote") {
      let nextText = block.text
      if (activeRules.has("key_values") && (block.type === "bullet" || block.type === "numbered")) {
        const kv = matchKeyValue(nextText)
        if (kv) {
          nextText = `**${kv.key}:** ${kv.value}`
          counters.key_values += 1
        }
      }
      if (activeRules.has("spacing_dividers")) {
        const sp = cleanTextSpacing(nextText)
        if (sp.changed) {
          nextText = sp.text
          counters.spacing_dividers += 1
        }
      }
      result.push({ ...block, text: nextText })
      continue
    }

    // Paragraph block: check whole-block JSON / Mermaid first
    const trimmedWhole = block.text.trim()
    if (!trimmedWhole) {
      result.push(block)
      continue
    }

    if (activeRules.has("tables_code")) {
      const formattedJson = tryParseJsonBlock(trimmedWhole)
      if (formattedJson) {
        counters.tables_code += 1
        result.push(createBlock("code", { language: "json", text: formattedJson }))
        continue
      }
      const linesInPara = block.text.split(/\r?\n/)
      if (linesInPara.length >= 2 && MERMAID_START_RE.test(linesInPara[0].trim())) {
        counters.tables_code += 1
        result.push(createBlock("code", { language: "mermaid", text: trimmedWhole }))
        continue
      }
    }

    // Split multi-line paragraph lines and evaluate line by line
    const lines = block.text.split(/\r?\n/)
    let paraBuffer: string[] = []
    const flushPara = () => {
      if (paraBuffer.length === 0) return
      let joined = paraBuffer.join("\n")
      if (activeRules.has("spacing_dividers")) {
        const sp = cleanTextSpacing(joined)
        if (sp.changed) {
          joined = sp.text
          counters.spacing_dividers += 1
        }
      }
      result.push(createBlock("paragraph", { text: joined, textColor: block.textColor, bgColor: block.bgColor }))
      paraBuffer = []
    }

    let i = 0
    while (i < lines.length) {
      const line = lines[i]
      const trimmed = line.trim()
      if (!trimmed) {
        flushPara()
        i += 1
        continue
      }

      // Tab-separated table cluster
      if (activeRules.has("tables_code") && line.includes("\t")) {
        const tableRes = tryParseTabTable(lines, i)
        if (tableRes) {
          flushPara()
          counters.tables_code += 1
          result.push(createBlock("table", { rows: tableRes.rows }))
          i = tableRes.endIndex
          continue
        }
      }

      // Callout
      if (activeRules.has("callouts")) {
        const calloutMatch = matchCalloutLine(trimmed)
        if (calloutMatch) {
          flushPara()
          counters.callouts += 1
          result.push(
            createBlock("callout", {
              calloutKind: calloutMatch.kind,
              text: calloutMatch.text,
            }),
          )
          i += 1
          continue
        }
      }

      // Lists (Unicode bullets, todo checkboxes, 1) numbered)
      if (activeRules.has("lists")) {
        const todoUnchecked = trimmed.match(TODO_UNCHECKED_RE)
        if (todoUnchecked && todoUnchecked[1]?.trim()) {
          flushPara()
          counters.lists += 1
          result.push(createBlock("todo", { checked: false, text: todoUnchecked[1].trim() }))
          i += 1
          continue
        }
        const todoChecked = trimmed.match(TODO_CHECKED_RE)
        if (todoChecked && todoChecked[1]?.trim()) {
          flushPara()
          counters.lists += 1
          result.push(createBlock("todo", { checked: true, text: todoChecked[1].trim() }))
          i += 1
          continue
        }
        const bulletMatch = trimmed.match(UNICODE_BULLET_RE)
        if (bulletMatch && bulletMatch[1]?.trim()) {
          flushPara()
          counters.lists += 1
          let text = bulletMatch[1].trim()
          if (activeRules.has("key_values")) {
            const kv = matchKeyValue(text)
            if (kv) {
              text = `**${kv.key}:** ${kv.value}`
              counters.key_values += 1
            }
          }
          result.push(createBlock("bullet", { text }))
          i += 1
          continue
        }
        const numParen = trimmed.match(NUMBERED_PAREN_RE)
        if (numParen && numParen[2]?.trim()) {
          flushPara()
          counters.lists += 1
          let text = numParen[2].trim()
          if (activeRules.has("key_values")) {
            const kv = matchKeyValue(text)
            if (kv) {
              text = `**${kv.key}:** ${kv.value}`
              counters.key_values += 1
            }
          }
          result.push(createBlock("numbered", { text }))
          i += 1
          continue
        }
      }

      // Headings
      if (activeRules.has("headings")) {
        const headingMatch = detectHeadingLevel(trimmed, lines[i + 1])
        if (headingMatch) {
          flushPara()
          counters.headings += 1
          result.push(createBlock(headingMatch.level, { text: headingMatch.text }))
          i += 1
          continue
        }
      }

      // Cluster of >= 2 consecutive Key: Value lines inside a paragraph
      if (activeRules.has("key_values")) {
        const kv1 = matchKeyValue(trimmed)
        const kv2 = i + 1 < lines.length ? matchKeyValue(lines[i + 1]) : null
        if (kv1 && kv2) {
          flushPara()
          while (i < lines.length) {
            const kvCur = matchKeyValue(lines[i])
            if (!kvCur) break
            counters.key_values += 1
            result.push(
              createBlock("bullet", { text: `**${kvCur.key}:** ${kvCur.value}` }),
            )
            i += 1
          }
          continue
        }
      }

      paraBuffer.push(line)
      i += 1
    }

    flushPara()
  }

  // Spacing & dividers pass
  if (activeRules.has("spacing_dividers")) {
    const deduped: DocBlock[] = []
    for (const blk of result) {
      const prev = deduped[deduped.length - 1]
      if (blk.type === "divider" && prev?.type === "divider") {
        counters.spacing_dividers += 1
        continue
      }
      deduped.push(blk)
    }

    const h2Count = deduped.filter((b) => b.type === "h2").length
    const hasDivider = deduped.some((b) => b.type === "divider")
    if (h2Count >= 3 && deduped.length >= 8 && !hasDivider) {
      const withDividers: DocBlock[] = []
      let seenH2 = 0
      for (const blk of deduped) {
        if (blk.type === "h2") {
          seenH2 += 1
          const prev = withDividers[withDividers.length - 1]
          if (
            seenH2 >= 2 &&
            prev &&
            prev.type !== "divider" &&
            prev.type !== "h1" &&
            prev.type !== "h2" &&
            prev.type !== "h3"
          ) {
            withDividers.push(createBlock("divider"))
            counters.spacing_dividers += 1
          }
        }
        withDividers.push(blk)
      }
      return { blocks: withDividers, counters }
    }

    return { blocks: deduped, counters }
  }

  return { blocks: result, counters }
}

export function analyzeDocumentForBeautify(input: BeautifyDocInput): BeautifyAnalysis {
  const { counters } = transformBlocks(input, new Set(ALL_RULES))
  const words = countWords(input.content)

  const suggestedSummary =
    !input.summary.trim() && words >= 15
      ? suggestSummaryFromBlocks(markdownToBlocks(input.content), input.title)
      : undefined

  const { suggestedCategory, suggestedTags } =
    words >= 10
      ? suggestCategoryAndTags(input.title, input.content, input.category, input.tags)
      : { suggestedCategory: undefined, suggestedTags: [] }

  const suggestions: BeautifySuggestion[] = []

  if (counters.headings > 0) {
    suggestions.push({
      id: "headings",
      title: `Chuẩn hóa ${counters.headings} tiêu đề mục`,
      shortLabel: `Tiêu đề (${counters.headings})`,
      description: "Chuyển các dòng tiêu đề đánh số hoặc in hoa thành Heading H2/H3 có mục lục.",
      count: counters.headings,
      kind: "structure",
    })
  }
  if (counters.callouts > 0) {
    suggestions.push({
      id: "callouts",
      title: `Làm nổi bật ${counters.callouts} hộp Callout`,
      shortLabel: `Callout (${counters.callouts})`,
      description: "Chuyển dòng Lưu ý / Mẹo / Cảnh báo thành hộp Callout trực quan.",
      count: counters.callouts,
      kind: "structure",
    })
  }
  if (counters.lists > 0) {
    suggestions.push({
      id: "lists",
      title: `Định dạng ${counters.lists} mục danh sách & checklist`,
      shortLabel: `Danh sách (${counters.lists})`,
      description: "Chuẩn hóa dấu •, ☑, ☐, 1) thành Bullet, Checklist và Danh sách đánh số.",
      count: counters.lists,
      kind: "format",
    })
  }
  if (counters.key_values > 0) {
    suggestions.push({
      id: "key_values",
      title: `In đậm ${counters.key_values} nhãn thuộc tính`,
      shortLabel: `Nhãn nổi bật (${counters.key_values})`,
      description: "Tự động in đậm phần nhãn trước dấu hai chấm (ví dụ: **Phạm vi:** ...).",
      count: counters.key_values,
      kind: "format",
    })
  }
  if (counters.tables_code > 0) {
    suggestions.push({
      id: "tables_code",
      title: `Chuyển ${counters.tables_code} khối dữ liệu sang Bảng / Code`,
      shortLabel: `Bảng & Code (${counters.tables_code})`,
      description: "Nhận diện bảng Tab, JSON hoặc sơ đồ Mermaid thô để hiển thị đúng khối.",
      count: counters.tables_code,
      kind: "structure",
    })
  }
  if (counters.spacing_dividers > 0) {
    suggestions.push({
      id: "spacing_dividers",
      title: "Dọn khoảng trắng & thêm phân cách mục",
      shortLabel: "Khoảng cách & Ngăn mục",
      description: "Loại bỏ khoảng trắng thừa và chèn đường kẻ phân tách giữa các phần lớn.",
      count: counters.spacing_dividers,
      kind: "format",
    })
  }
  if (suggestedSummary) {
    suggestions.push({
      id: "summary",
      title: "Tự tạo Mô tả ngắn cho thẻ bài viết",
      shortLabel: "Mô tả ngắn",
      description: "Trích tóm tắt gọn gàng từ đoạn mở đầu để hiển thị trên thẻ Card Knowledge.",
      count: 1,
      kind: "metadata",
    })
  }
  if (suggestedCategory || suggestedTags.length > 0) {
    suggestions.push({
      id: "category_tags",
      title: "Gợi ý Danh mục & Tags phù hợp",
      shortLabel: "Danh mục & Tags",
      description: [
        suggestedCategory ? `Danh mục: ${suggestedCategory}` : "",
        suggestedTags.length > 0 ? `Tags: ${suggestedTags.map((t) => `#${t}`).join(", ")}` : "",
      ]
        .filter(Boolean)
        .join(" · "),
      count: (suggestedCategory ? 1 : 0) + suggestedTags.length,
      kind: "metadata",
    })
  }

  let penalty = 0
  suggestions.forEach((s) => {
    penalty += Math.min(18, 5 + s.count * 3)
  })
  const score = Math.max(35, Math.min(100, 100 - penalty))
  const scoreLabel: BeautifyAnalysis["scoreLabel"] =
    score >= 88 ? "Chuẩn đẹp" : score >= 68 ? "Khá tốt" : "Cần làm đẹp"

  const signature = suggestions.map((s) => `${s.id}:${s.count}`).join("|")

  return {
    score,
    scoreLabel,
    suggestions,
    signature,
    suggestedSummary,
    suggestedCategory,
    suggestedTags,
  }
}

export function beautifyDocumentLocal(
  input: BeautifyDocInput,
  onlyRuleIds?: BeautifyRuleId[],
): BeautifyResult {
  const activeRules = new Set<BeautifyRuleId>(onlyRuleIds && onlyRuleIds.length > 0 ? onlyRuleIds : ALL_RULES)
  const { blocks, counters } = transformBlocks(input, activeRules)
  const nextContent = blocksToMarkdown(blocks)

  let nextSummary = input.summary
  let appliedSummary = false
  if (activeRules.has("summary") && !input.summary.trim()) {
    const candidate = suggestSummaryFromBlocks(blocks, input.title)
    if (candidate) {
      nextSummary = candidate
      appliedSummary = true
    }
  }

  let nextCategory = input.category
  let nextTags = [...input.tags]
  let appliedMeta = false
  if (activeRules.has("category_tags")) {
    const meta = suggestCategoryAndTags(input.title, nextContent, input.category, input.tags)
    if (meta.suggestedCategory) {
      nextCategory = meta.suggestedCategory
      appliedMeta = true
    }
    if (meta.suggestedTags.length > 0) {
      nextTags = [...nextTags, ...meta.suggestedTags]
      appliedMeta = true
    }
  }

  const appliedRules: BeautifyRuleId[] = []
  const changeSummary: string[] = []
  if (counters.headings > 0) {
    appliedRules.push("headings")
    changeSummary.push(`${counters.headings} tiêu đề`)
  }
  if (counters.callouts > 0) {
    appliedRules.push("callouts")
    changeSummary.push(`${counters.callouts} callout`)
  }
  if (counters.lists > 0) {
    appliedRules.push("lists")
    changeSummary.push(`${counters.lists} danh sách`)
  }
  if (counters.key_values > 0) {
    appliedRules.push("key_values")
    changeSummary.push(`${counters.key_values} nhãn nổi bật`)
  }
  if (counters.tables_code > 0) {
    appliedRules.push("tables_code")
    changeSummary.push(`${counters.tables_code} bảng/code`)
  }
  if (counters.spacing_dividers > 0) {
    appliedRules.push("spacing_dividers")
    changeSummary.push("khoảng cách & phân mục")
  }
  if (appliedSummary) {
    appliedRules.push("summary")
    changeSummary.push("mô tả ngắn")
  }
  if (appliedMeta) {
    appliedRules.push("category_tags")
    changeSummary.push("danh mục & tags")
  }

  return {
    title: input.title,
    summary: nextSummary,
    content: nextContent,
    category: nextCategory,
    tags: nextTags,
    appliedRules,
    changeSummary,
  }
}
