export type DocBlockType =
  | "paragraph"
  | "h1"
  | "h2"
  | "h3"
  | "bullet"
  | "numbered"
  | "todo"
  | "quote"
  | "callout"
  | "code"
  | "divider"
  | "image"
  | "table"

export type CalloutKind = "NOTE" | "TIP" | "WARNING"

export interface DocBlock {
  id: string
  type: DocBlockType
  text: string
  checked?: boolean
  calloutKind?: CalloutKind
  language?: string
  imageUrl?: string
  caption?: string
  rows?: string[][]
}

let blockCounter = 0

export function createBlock(
  type: DocBlockType = "paragraph",
  patch: Partial<DocBlock> = {},
): DocBlock {
  blockCounter += 1
  const base: DocBlock = {
    id: `blk-${Date.now()}-${blockCounter}`,
    type,
    text: "",
  }
  if (type === "todo") base.checked = false
  if (type === "callout") base.calloutKind = "NOTE"
  if (type === "code") base.language = "ts"
  if (type === "table") {
    base.rows = [
      ["Cột 1", "Cột 2"],
      ["Nội dung 1", "Mô tả 1"],
    ]
  }
  return { ...base, ...patch }
}

export interface SlashCommandDef {
  id: string
  type: DocBlockType
  label: string
  description: string
  keywords: string[]
  presetLanguage?: string
  presetText?: string
  presetCalloutKind?: CalloutKind
}

export const SLASH_COMMANDS: SlashCommandDef[] = [
  {
    id: "paragraph",
    type: "paragraph",
    label: "Văn bản (Text)",
    description: "Đoạn văn bản thường",
    keywords: ["text", "paragraph", "van ban", "doan", "p"],
  },
  {
    id: "h1",
    type: "h1",
    label: "Tiêu đề lớn (H1)",
    description: "Tiêu đề mục chính — gõ # + Space",
    keywords: ["h1", "heading 1", "tieu de lon", "title"],
  },
  {
    id: "h2",
    type: "h2",
    label: "Tiêu đề mục (H2)",
    description: "Tiêu đề phần — gõ ## + Space",
    keywords: ["h2", "heading 2", "tieu de muc", "section"],
  },
  {
    id: "h3",
    type: "h3",
    label: "Tiêu đề nhỏ (H3)",
    description: "Tiêu đề con — gõ ### + Space",
    keywords: ["h3", "heading 3", "tieu de nho"],
  },
  {
    id: "bullet",
    type: "bullet",
    label: "Danh sách dấu chấm",
    description: "Danh sách liệt kê — gõ - + Space",
    keywords: ["bullet", "list", "ul", "danh sach", "liet ke"],
  },
  {
    id: "numbered",
    type: "numbered",
    label: "Danh sách đánh số",
    description: "Danh sách thứ tự — gõ 1. + Space",
    keywords: ["numbered", "order", "ol", "danh so", "thu tu"],
  },
  {
    id: "todo",
    type: "todo",
    label: "Checklist (To-do)",
    description: "Ô tick hoàn thành — gõ [] + Space",
    keywords: ["todo", "checklist", "task", "check", "viec can lam"],
  },
  {
    id: "callout",
    type: "callout",
    label: "Hộp ghi chú (Callout)",
    description: "Khối lưu ý nổi bật (Note / Tip / Warning)",
    keywords: ["callout", "note", "tip", "warning", "ghi chu", "luu y"],
    presetCalloutKind: "NOTE",
  },
  {
    id: "quote",
    type: "quote",
    label: "Trích dẫn (Quote)",
    description: "Trích dẫn nội bật — gõ > + Space",
    keywords: ["quote", "blockquote", "trich dan"],
  },
  {
    id: "table",
    type: "table",
    label: "Bảng (Table)",
    description: "Bảng dữ liệu có thể thêm hàng/cột",
    keywords: ["table", "bang", "grid", "cot"],
  },
  {
    id: "image",
    type: "image",
    label: "Hình ảnh (Image)",
    description: "Tải ảnh lên Drive hoặc dán URL",
    keywords: ["image", "img", "anh", "hinh anh", "upload"],
  },
  {
    id: "code",
    type: "code",
    label: "Code Block",
    description: "Đoạn mã nguồn có chọn ngôn ngữ",
    keywords: ["code", "snippet", "ma nguon", "json", "ts"],
    presetLanguage: "ts",
  },
  {
    id: "mermaid",
    type: "code",
    label: "Sơ đồ Mermaid",
    description: "Vẽ flowchart / sequence diagram bằng text",
    keywords: ["mermaid", "diagram", "flowchart", "so do", "luong"],
    presetLanguage: "mermaid",
    presetText: "flowchart LR\n  A[Bắt đầu] --> B[Xử lý]\n  B --> C[Hoàn thành]",
  },
  {
    id: "divider",
    type: "divider",
    label: "Đường phân cách (Divider)",
    description: "Đường kẻ ngang — gõ ---",
    keywords: ["divider", "hr", "line", "phan cach", "ke ngang"],
  },
]

export function markdownToBlocks(markdown: string): DocBlock[] {
  const raw = String(markdown || "")
  if (!raw.trim()) return [createBlock("paragraph")]

  const lines = raw.split(/\r?\n/)
  const blocks: DocBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i += 1
      continue
    }

    // Fenced code / mermaid block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim() || "ts"
      const codeLines: string[] = []
      i += 1
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i])
        i += 1
      }
      blocks.push(
        createBlock("code", {
          language: lang,
          text: codeLines.join("\n"),
        }),
      )
      i += 1
      continue
    }

    // Divider
    if (/^---+$/.test(trimmed)) {
      blocks.push(createBlock("divider"))
      i += 1
      continue
    }

    // Heading
    const headingMatch = line.match(/^(#{1,3})\s+(.+?)\s*$/)
    if (headingMatch) {
      const level = headingMatch[1].length
      const type: DocBlockType = level === 1 ? "h1" : level === 2 ? "h2" : "h3"
      blocks.push(createBlock(type, { text: headingMatch[2] }))
      i += 1
      continue
    }

    // Markdown pipe table
    if (
      trimmed.startsWith("|") &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|/.test(lines[i + 1].trim())
    ) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((cell) => cell.trim())
      const headers = parseRow(line)
      i += 2
      const rows: string[][] = [headers]
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const parsed = parseRow(lines[i])
        const normalized = headers.map((_, colIdx) => parsed[colIdx] || "")
        rows.push(normalized)
        i += 1
      }
      blocks.push(createBlock("table", { rows }))
      continue
    }

    // Callout or Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].replace(/^>\s?/, ""))
        i += 1
      }
      const first = quoteLines[0] || ""
      const calloutMatch = first.match(/^\[!(NOTE|TIP|WARNING|IMPORTANT)\]\s*(.*)$/i)
      if (calloutMatch) {
        const rawKind = calloutMatch[1].toUpperCase()
        const kind: CalloutKind =
          rawKind === "WARNING" ? "WARNING" : rawKind === "TIP" ? "TIP" : "NOTE"
        const rest = [calloutMatch[2], ...quoteLines.slice(1)].filter(
          (l, idx) => idx > 0 || l.trim() !== "",
        )
        blocks.push(
          createBlock("callout", {
            calloutKind: kind,
            text: rest.join("\n"),
          }),
        )
      } else {
        blocks.push(createBlock("quote", { text: quoteLines.join("\n") }))
      }
      continue
    }

    // Standalone image ![alt](url)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
    if (imgMatch) {
      blocks.push(
        createBlock("image", {
          caption: imgMatch[1] || "",
          imageUrl: imgMatch[2],
        }),
      )
      i += 1
      continue
    }

    // Checklist item
    const todoMatch = line.match(/^\s*[-*]\s+\[(x|X| )\]\s+(.*)$/)
    if (todoMatch) {
      blocks.push(
        createBlock("todo", {
          checked: todoMatch[1].toLowerCase() === "x",
          text: todoMatch[2],
        }),
      )
      i += 1
      continue
    }

    // Bullet item
    const bulletMatch = line.match(/^\s*[-*]\s+(.*)$/)
    if (bulletMatch) {
      blocks.push(createBlock("bullet", { text: bulletMatch[1] }))
      i += 1
      continue
    }

    // Numbered item
    const numMatch = line.match(/^\s*\d+\.\s+(.*)$/)
    if (numMatch) {
      blocks.push(createBlock("numbered", { text: numMatch[1] }))
      i += 1
      continue
    }

    // Paragraph (combine consecutive plain text lines inside the same paragraph)
    const paraLines: string[] = [line]
    i += 1
    while (i < lines.length) {
      const nextLine = lines[i]
      const nextTrimmed = nextLine.trim()
      if (
        !nextTrimmed ||
        nextTrimmed.startsWith("```") ||
        /^---+$/.test(nextTrimmed) ||
        /^(#{1,3})\s+/.test(nextLine) ||
        nextTrimmed.startsWith("|") ||
        nextTrimmed.startsWith(">") ||
        /^!\[([^\]]*)\]\(([^)]+)\)$/.test(nextTrimmed) ||
        /^\s*([-*]|\d+\.)\s+/.test(nextLine)
      ) {
        break
      }
      paraLines.push(nextLine)
      i += 1
    }
    blocks.push(createBlock("paragraph", { text: paraLines.join("\n") }))
  }

  return blocks.length > 0 ? blocks : [createBlock("paragraph")]
}

const LIST_TYPES = new Set<DocBlockType>(["bullet", "numbered", "todo"])

export function blocksToMarkdown(blocks: DocBlock[]): string {
  const parts: string[] = []
  let numIndex = 1

  blocks.forEach((blk, idx) => {
    const prev = idx > 0 ? blocks[idx - 1] : null
    if (blk.type === "numbered") {
      numIndex = prev?.type === "numbered" ? numIndex + 1 : 1
    } else {
      numIndex = 1
    }

    let serialized = ""
    switch (blk.type) {
      case "h1":
        serialized = `# ${blk.text}`
        break
      case "h2":
        serialized = `## ${blk.text}`
        break
      case "h3":
        serialized = `### ${blk.text}`
        break
      case "bullet":
        serialized = `- ${blk.text}`
        break
      case "numbered":
        serialized = `${numIndex}. ${blk.text}`
        break
      case "todo":
        serialized = `- [${blk.checked ? "x" : " "}] ${blk.text}`
        break
      case "quote":
        serialized = blk.text
          .split(/\r?\n/)
          .map((l) => `> ${l}`)
          .join("\n")
        break
      case "callout": {
        const kind = blk.calloutKind || "NOTE"
        const body = blk.text
          .split(/\r?\n/)
          .map((l) => `> ${l}`)
          .join("\n")
        serialized = `> [!${kind}]\n${body}`
        break
      }
      case "code":
        serialized = `\`\`\`${blk.language || "ts"}\n${blk.text}\n\`\`\``
        break
      case "divider":
        serialized = "---"
        break
      case "image":
        serialized = blk.imageUrl ? `![${blk.caption || "image"}](${blk.imageUrl})` : ""
        break
      case "table": {
        const rows = blk.rows && blk.rows.length > 0 ? blk.rows : [["Cột 1", "Cột 2"], ["", ""]]
        const headers = rows[0] || ["Cột 1"]
        const sep = headers.map(() => "---")
        const formatRow = (r: string[]) => `| ${headers.map((_, c) => (r[c] ?? "").replace(/\|/g, "\\|")).join(" | ")} |`
        serialized = [formatRow(headers), formatRow(sep), ...rows.slice(1).map(formatRow)].join("\n")
        break
      }
      case "paragraph":
      default:
        serialized = blk.text
        break
    }

    if (parts.length === 0) {
      parts.push(serialized)
      return
    }

    const sameListGroup =
      prev &&
      LIST_TYPES.has(prev.type) &&
      LIST_TYPES.has(blk.type) &&
      prev.type === blk.type
    parts.push(sameListGroup ? `\n${serialized}` : `\n\n${serialized}`)
  })

  return parts.join("")
}
