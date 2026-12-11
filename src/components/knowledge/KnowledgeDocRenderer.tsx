import React, { useEffect, useId, useState } from "react"
import mermaid from "mermaid"
import { Check, Copy } from "lucide-react"
import {
  BLOCK_BG_COLORS,
  BLOCK_TEXT_COLORS,
  parseBlockStyleComment,
  type BlockBgColor,
  type BlockTextColor,
} from "./notionBlocks"
import { cn } from "@/lib/utils"
import { KnowledgeImage } from "./KnowledgeImage"

export interface TocHeading {
  id: string
  level: 1 | 2 | 3
  text: string
}

export function slugifyHeading(text: string): string {
  return (
    text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-") || "section"
  )
}

export function extractTocHeadings(markdown: string): TocHeading[] {
  const lines = String(markdown || "").split(/\r?\n/)
  const headings: TocHeading[] = []
  const used = new Map<string, number>()
  let inCode = false

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      inCode = !inCode
      continue
    }
    if (inCode) continue
    const match = line.match(/^(#{1,3})\s+(.+?)\s*$/)
    if (match) {
      const level = match[1].length as 1 | 2 | 3
      const text = match[2].replace(/\*\*/g, "").replace(/`/g, "").trim()
      const base = slugifyHeading(text)
      const count = used.get(base) || 0
      used.set(base, count + 1)
      const id = count === 0 ? base : `${base}-${count}`
      headings.push({ id, level, text })
    }
  }
  return headings
}

function MermaidDiagramBlock({ code }: { code: string }) {
  const uniqueId = useId().replace(/:/g, "")
  const [svg, setSvg] = useState<string>("")
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    mermaid.initialize({ startOnLoad: false, theme: "neutral", securityLevel: "loose" })
    mermaid
      .render(`kb-mermaid-${uniqueId}-${Date.now()}`, code.trim())
      .then((res) => {
        if (active) {
          setSvg(res.svg)
          setError(null)
        }
      })
      .catch((err) => {
        if (active) setError(String(err?.message || "Không thể render sơ đồ Mermaid"))
      })
    return () => {
      active = false
    }
  }, [code, uniqueId])

  if (error) {
    return (
      <pre className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 overflow-x-auto">
        {code}
      </pre>
    )
  }

  return (
    <div
      className="my-4 rounded-xl border border-slate-200/80 bg-white p-4 overflow-x-auto flex justify-center"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false)
  if (lang.toLowerCase() === "mermaid") {
    return <MermaidDiagramBlock code={code} />
  }
  return (
    <div className="my-3 rounded-xl border border-slate-200/90 bg-slate-950 text-slate-100 overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-slate-800 text-[11px] text-slate-400">
        <span className="font-mono uppercase">{lang || "code"}</span>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(code)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
          className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? "Đã copy" : "Copy"}</span>
        </button>
      </div>
      <pre className="p-3.5 text-xs font-mono overflow-x-auto leading-relaxed">{code}</pre>
    </div>
  )
}

function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g)
  return tokens.map((tok, i) => {
    if (!tok) return null
    const imgMatch = tok.match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
    if (imgMatch) {
      return (
        <KnowledgeImage
          key={i}
          src={imgMatch[2]}
          alt={imgMatch[1] || "image"}
          className="my-3 max-h-[420px] rounded-xl border border-slate-200/80 object-contain"
        />
      )
    }
    const linkMatch = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
    if (linkMatch) {
      return (
        <a
          key={i}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 hover:text-blue-700 underline underline-offset-2"
        >
          {linkMatch[1]}
        </a>
      )
    }
    if (tok.startsWith("`") && tok.endsWith("`")) {
      return (
        <code key={i} className="rounded bg-slate-100 px-1.5 py-0.5 text-[12px] font-mono text-slate-800">
          {tok.slice(1, -1)}
        </code>
      )
    }
    if (tok.startsWith("**") && tok.endsWith("**")) {
      return <strong key={i} className="font-semibold text-slate-900">{tok.slice(2, -2)}</strong>
    }
    if (tok.startsWith("*") && tok.endsWith("*")) {
      return <em key={i}>{tok.slice(1, -1)}</em>
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>
  })
}

export function KnowledgeDocRenderer({
  markdown,
  variant = "default",
}: {
  markdown: string
  variant?: "default" | "editorial"
}) {
  const isEditorial = variant === "editorial"
  const lines = String(markdown || "").split(/\r?\n/)
  const blocks: React.ReactNode[] = []
  const usedIds = new Map<string, number>()
  let pendingStyle: { textColor?: BlockTextColor; bgColor?: BlockBgColor } | null = null

  const pushNode = (node: React.ReactNode, keyPrefix: string) => {
    if (!pendingStyle) {
      blocks.push(node)
      return
    }
    const textCls =
      pendingStyle.textColor && pendingStyle.textColor !== "default"
        ? BLOCK_TEXT_COLORS[pendingStyle.textColor]?.textClass
        : ""
    const bgCls =
      pendingStyle.bgColor && pendingStyle.bgColor !== "default"
        ? `${BLOCK_BG_COLORS[pendingStyle.bgColor]?.bgClass || ""} rounded-xl px-3.5 py-2 my-2`
        : ""
    pendingStyle = null
    blocks.push(
      <div key={`${keyPrefix}-styled-${blocks.length}`} className={cn(textCls, bgCls)}>
        {node}
      </div>,
    )
  }

  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const styleMatch = line.trim().match(/^<!--\s*kb-style:([^>]+?)\s*-->$/)
    if (styleMatch) {
      pendingStyle = parseBlockStyleComment(styleMatch[1])
      i += 1
      continue
    }

    if (line.trim().startsWith("```")) {
      const lang = line.trim().slice(3).trim()
      const codeLines: string[] = []
      i += 1
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i])
        i += 1
      }
      blocks.push(<CodeBlock key={`code-${i}`} lang={lang} code={codeLines.join("\n")} />)
      i += 1
      continue
    }

    if (/^---+$/.test(line.trim())) {
      blocks.push(<hr key={`hr-${i}`} className="my-5 border-slate-200/80" />)
      i += 1
      continue
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+?)\s*$/)
    if (headingMatch) {
      const level = headingMatch[1].length
      const rawText = headingMatch[2]
      const cleanText = rawText.replace(/\*\*/g, "").replace(/`/g, "").trim()
      const base = slugifyHeading(cleanText)
      const count = usedIds.get(base) || 0
      usedIds.set(base, count + 1)
      const id = count === 0 ? base : `${base}-${count}`
      if (level === 1) {
        pushNode(
          <h1
            key={`h-${i}`}
            id={id}
            className={cn(
              isEditorial
                ? "scroll-mt-8 mt-6 mb-3 text-2xl sm:text-3xl font-semibold tracking-tight text-slate-950"
                : "scroll-mt-20 mt-6 mb-3 text-xl sm:text-2xl font-bold text-slate-950 tracking-tight",
              pendingStyle?.textColor && pendingStyle.textColor !== "default" && "text-inherit",
            )}
          >
            {renderInline(rawText)}
          </h1>,
          `h1-${i}`,
        )
      } else if (level === 2) {
        pushNode(
          <h2
            key={`h-${i}`}
            id={id}
            className={cn(
              isEditorial
                ? "scroll-mt-8 mt-8 mb-3 text-2xl leading-snug font-semibold tracking-tight text-slate-900"
                : "scroll-mt-20 mt-6 mb-2.5 text-lg font-bold text-slate-900 tracking-tight border-b border-slate-100 pb-1.5",
              pendingStyle?.textColor && pendingStyle.textColor !== "default" && "text-inherit",
            )}
          >
            {renderInline(rawText)}
          </h2>,
          `h2-${i}`,
        )
      } else {
        pushNode(
          <h3
            key={`h-${i}`}
            id={id}
            className={cn(
              isEditorial
                ? "scroll-mt-8 mt-6 mb-2 text-lg leading-snug font-semibold text-slate-900"
                : "scroll-mt-20 mt-4 mb-2 text-sm sm:text-base font-bold text-slate-800",
              pendingStyle?.textColor && pendingStyle.textColor !== "default" && "text-inherit",
            )}
          >
            {renderInline(rawText)}
          </h3>,
          `h3-${i}`,
        )
      }
      i += 1
      continue
    }

    // Table
    if (line.trim().startsWith("|") && i + 1 < lines.length && /^\|?[\s:-]+\|/.test(lines[i + 1].trim())) {
      const parseCells = (row: string) =>
        row
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim())
      const headers = parseCells(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(parseCells(lines[i]))
        i += 1
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-4 overflow-x-auto rounded-xl border border-slate-200/80">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                {headers.map((h, idx) => (
                  <th key={idx} className="px-3.5 py-2 font-semibold text-slate-800">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {rows.map((r, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3.5 py-2 text-slate-700">
                      {renderInline(r[cIdx] || "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    // Blockquote / Callout
    if (line.trim().startsWith(">")) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].replace(/^>\s?/, ""))
        i += 1
      }
      const first = quoteLines[0] || ""
      const calloutMatch = first.match(/^\[!(NOTE|TIP|WARNING|IMPORTANT)\]/i)
      const kind = calloutMatch ? calloutMatch[1].toUpperCase() : null
      const bodyLines = calloutMatch ? quoteLines.slice(1) : quoteLines
      const toneClass =
        kind === "WARNING"
          ? "border-amber-300 bg-amber-50/70 text-amber-950"
          : kind === "TIP"
            ? "border-emerald-300 bg-emerald-50/70 text-emerald-950"
            : "border-blue-300 bg-blue-50/60 text-slate-800"

      if (isEditorial && !kind) {
        blocks.push(
          <blockquote
            key={`q-${i}`}
            className="my-6 border-y border-slate-200 py-5 text-lg leading-8 font-medium text-slate-900 text-pretty md:text-xl md:leading-9 space-y-2"
          >
            {bodyLines.map((ql, qIdx) => (
              <p key={qIdx} className="leading-relaxed">{renderInline(ql)}</p>
            ))}
          </blockquote>,
        )
        continue
      }

      blocks.push(
        <blockquote key={`q-${i}`} className={cn("my-3 rounded-xl border-l-4 px-4 py-2.5 text-xs sm:text-sm space-y-1", toneClass)}>
          {kind && <div className="text-[11px] font-bold uppercase tracking-wider">{kind}</div>}
          {bodyLines.map((ql, qIdx) => (
            <p key={qIdx} className="leading-relaxed">{renderInline(ql)}</p>
          ))}
        </blockquote>,
      )
      continue
    }

    // Lists & Checklists
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const isOrdered = /^\s*\d+\.\s+/.test(line)
      const items: Array<{ text: string; checked?: boolean }> = []
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
        const cleaned = lines[i].replace(/^\s*([-*]|\d+\.)\s+/, "")
        const checkMatch = cleaned.match(/^\[(x|X| )\]\s+(.*)$/)
        if (checkMatch) {
          items.push({ text: checkMatch[2], checked: checkMatch[1].toLowerCase() === "x" })
        } else {
          items.push({ text: cleaned })
        }
        i += 1
      }
      const ListTag = isOrdered ? "ol" : "ul"
      blocks.push(
        <ListTag
          key={`list-${i}`}
          className={cn(
            isEditorial
              ? "my-3.5 space-y-2 pl-5 text-base leading-7 text-slate-600"
              : "my-2.5 space-y-1.5 pl-5 text-xs sm:text-sm text-slate-700",
            isOrdered ? "list-decimal" : "list-disc",
          )}
        >
          {items.map((it, idx) => (
            <li key={idx} className={cn("leading-relaxed", it.checked !== undefined && "list-none -ml-5 flex items-start gap-2")}>
              {it.checked !== undefined && (
                <input type="checkbox" readOnly checked={it.checked} className="mt-1 accent-slate-900 rounded" />
              )}
              <span>{renderInline(it.text)}</span>
            </li>
          ))}
        </ListTag>,
      )
      continue
    }

    if (!line.trim()) {
      i += 1
      continue
    }

    pushNode(
      <p
        key={`p-${i}`}
        className={cn(
          isEditorial
            ? "my-3.5 text-base leading-7 text-slate-600 text-pretty"
            : "my-2 text-xs sm:text-sm text-slate-700 leading-relaxed",
          pendingStyle?.textColor && pendingStyle.textColor !== "default" && "text-inherit",
        )}
      >
        {renderInline(line)}
      </p>,
      `p-${i}`,
    )
    i += 1
  }

  return <div className="max-w-none">{blocks}</div>
}
