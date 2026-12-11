import { getAICompletion } from "@/services/aiService"
import { KNOWLEDGE_CATEGORIES } from "@/types/knowledge"
import type { BeautifyDocInput } from "./docBeautifier"

export interface AIBeautifyOutput {
  content: string
  summary?: string
  category?: string
  tags?: string[]
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim()
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed
  const firstBrace = candidate.indexOf("{")
  const lastBrace = candidate.lastIndexOf("}")
  if (firstBrace === -1 || lastBrace <= firstBrace) return null
  try {
    const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1))
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export async function beautifyDocumentWithAI(
  input: BeautifyDocInput,
): Promise<AIBeautifyOutput> {
  const categoriesList = KNOWLEDGE_CATEGORIES.join(", ")
  const systemPrompt = [
    "Bạn là chuyên gia biên tập tài liệu UX Knowledge Hub theo phong cách Notion Editorial.",
    "Nhiệm vụ: Cấu trúc lại và làm đẹp bài viết Markdown của người dùng để dễ đọc, mạch lạc, chuyên nghiệp.",
    "Quy tắc bắt buộc:",
    "1. GIỮ NGUYÊN 100% thông tin, số liệu, tên riêng, thuật ngữ và đường dẫn ảnh/link; tuyệt đối KHÔNG bịa đặt thêm nội dung mới.",
    "2. Dùng heading phân cấp rõ ràng (## cho mục lớn, ### cho mục nhỏ), tránh lạm dụng H1 trong thân bài.",
    "3. Dùng danh sách (- hoặc 1.) có in đậm từ khóa đầu dòng (**Tiêu chí:** ...), dùng > [!NOTE] / > [!TIP] / > [!WARNING] cho các lưu ý quan trọng, dùng bảng Markdown nếu có dữ liệu đối chiếu, và dùng --- để ngăn cách các phần lớn khi bài dài.",
    `4. Chọn 1 category phù hợp nhất trong danh sách: ${categoriesList}.`,
    '5. Trả về DUY NHẤT một JSON object hợp lệ theo cấu trúc: {"summary":"...","category":"...","tags":["..."],"content":"..."}.',
  ].join("\n")

  const userPrompt = [
    `Tiêu đề: ${input.title || "(Chưa có)"}`,
    `Mô tả hiện tại: ${input.summary || "(Trống)"}`,
    `Danh mục hiện tại: ${input.category}`,
    `Tags hiện tại: ${input.tags.join(", ") || "(Trống)"}`,
    "",
    "Nội dung cần làm đẹp:",
    input.content,
  ].join("\n")

  const raw = await getAICompletion(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    {
      temperature: 0.25,
      max_tokens: 3200,
    },
  )

  const trimmed = String(raw || "").trim()
  if (!trimmed || /không thể kết nối|chưa cấu hình ai|local fallback/i.test(trimmed)) {
    throw new Error("Dịch vụ AI hiện chưa sẵn sàng. Bạn có thể dùng nút Làm đẹp nhanh ngay bên cạnh.")
  }

  const parsed = extractJsonObject(trimmed)
  if (parsed && typeof parsed.content === "string" && parsed.content.trim()) {
    const validCat =
      typeof parsed.category === "string" &&
      KNOWLEDGE_CATEGORIES.includes(parsed.category as (typeof KNOWLEDGE_CATEGORIES)[number])
        ? parsed.category
        : undefined
    const parsedTags = Array.isArray(parsed.tags)
      ? parsed.tags
          .map((t) => String(t).trim().replace(/^#/, ""))
          .filter(Boolean)
          .slice(0, 5)
      : undefined
    return {
      content: parsed.content.trim(),
      summary: typeof parsed.summary === "string" && parsed.summary.trim() ? parsed.summary.trim() : undefined,
      category: validCat,
      tags: parsedTags,
    }
  }

  // Fallback if model returned clean Markdown directly without JSON wrapper
  const cleanedMd = trimmed.replace(/^```(?:markdown|md)?\s*/i, "").replace(/```$/i, "").trim()
  if (!cleanedMd) {
    throw new Error("AI không trả về nội dung hợp lệ.")
  }
  return { content: cleanedMd }
}
