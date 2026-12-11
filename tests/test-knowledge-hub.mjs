import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import vm from "node:vm"
import {
  canCommentOnKnowledge,
  canCreateKnowledge,
  canDeleteKnowledgeComment,
  canDeleteKnowledgeItem,
  canEditKnowledgeItem,
  canLockKnowledgeComments,
  canReorderPinnedKnowledge,
  canViewKnowledgeItem,
} from "../src/lib/knowledgePermissions.ts"
import {
  computeNextPinOrder,
  reorderIdsByDrag,
  sortPinnedKnowledgeItems,
} from "../src/lib/knowledgeOrder.ts"
import { parseHashRoute } from "../src/lib/postLoginRouting.ts"
import {
  extractGoogleDriveFileId,
  getDriveImageCandidates,
  normalizeDriveImageUrl,
} from "../src/lib/driveImageUrl.ts"
import { normalizeNavOrderConfig, normalizeRoleNavConfig } from "../src/config/navVisibilityConfig.ts"
import {
  analyzeDocumentForBeautify,
  beautifyDocumentLocal,
} from "../src/components/knowledge/docBeautifier.ts"

const admin = { role: "Admin", teamsEmail: "admin@mbbank.com.vn" }
const owner = { role: "Design Owner", teamsEmail: "owner@mbbank.com.vn" }
const designerA = { role: "Designer", teamsEmail: "designera@mbbank.com.vn" }
const designerB = { role: "Designer", teamsEmail: "designerb@mbbank.com.vn" }
const po = { role: "PO", teamsEmail: "po@mbbank.com.vn" }
const biz = { role: "Business", teamsEmail: "biz@mbbank.com.vn" }

// 1. Creation & Commenting roles
assert.equal(canCreateKnowledge(admin.role), true)
assert.equal(canCreateKnowledge(owner.role), true)
assert.equal(canCreateKnowledge(designerA.role), true)
assert.equal(canCreateKnowledge(po.role), false)
assert.equal(canCreateKnowledge(biz.role), false)

assert.equal(canCommentOnKnowledge(designerA.role, { commentsLocked: false }), true)
assert.equal(canCommentOnKnowledge(designerA.role, { commentsLocked: true }), false)
assert.equal(canCommentOnKnowledge(po.role, { commentsLocked: false }), false)
assert.equal(canLockKnowledgeComments(admin.role), true)
assert.equal(canLockKnowledgeComments(owner.role), false)
assert.equal(canLockKnowledgeComments(designerA.role), false)

// 2. Visibility matrix (draft, internal, all, custom)
const draftItem = { status: "draft", visibility: "all", authorEmail: "designera@mbbank.com.vn" }
assert.equal(canViewKnowledgeItem(designerA, draftItem), true)
assert.equal(canViewKnowledgeItem(admin, draftItem), true)
assert.equal(canViewKnowledgeItem(designerB, draftItem), false)
assert.equal(canViewKnowledgeItem(po, draftItem), false)

const internalItem = { status: "published", visibility: "internal", authorEmail: "designera@mbbank.com.vn" }
assert.equal(canViewKnowledgeItem(admin, internalItem), true)
assert.equal(canViewKnowledgeItem(owner, internalItem), true)
assert.equal(canViewKnowledgeItem(designerB, internalItem), true)
assert.equal(canViewKnowledgeItem(po, internalItem), false)
assert.equal(canViewKnowledgeItem(biz, internalItem), false)

const allItem = { status: "published", visibility: "all", authorEmail: "designera@mbbank.com.vn" }
assert.equal(canViewKnowledgeItem(po, allItem), true)
assert.equal(canViewKnowledgeItem(biz, allItem), true)

const customItem = {
  status: "published",
  visibility: "custom",
  allowedRoles: ["Admin", "PO"],
  authorEmail: "designera@mbbank.com.vn",
}
assert.equal(canViewKnowledgeItem(po, customItem), true)
assert.equal(canViewKnowledgeItem(biz, customItem), false)
assert.equal(canViewKnowledgeItem(designerA, customItem), true) // author
assert.equal(canViewKnowledgeItem(designerB, customItem), false)

// 3. Edit / Delete / Dashboard protection
const regularDoc = { authorEmail: "designera@mbbank.com.vn" }
assert.equal(canEditKnowledgeItem(designerA, regularDoc), true)
assert.equal(canEditKnowledgeItem(designerB, regularDoc), false)
assert.equal(canEditKnowledgeItem(admin, regularDoc), true)
assert.equal(canDeleteKnowledgeItem(designerA, regularDoc), true)
assert.equal(canDeleteKnowledgeItem(designerB, regularDoc), false)

const systemDash = { authorEmail: "admin@mbbank.com.vn", dashboardKey: "ux-performance" }
assert.equal(canEditKnowledgeItem(designerA, systemDash), false)
assert.equal(canDeleteKnowledgeItem(admin, systemDash), false)
assert.equal(canEditKnowledgeItem(admin, systemDash), true)

assert.equal(canDeleteKnowledgeComment(admin, { authorEmail: "designera@mbbank.com.vn" }), true)
assert.equal(canDeleteKnowledgeComment(designerA, { authorEmail: "designera@mbbank.com.vn" }), true)
assert.equal(canDeleteKnowledgeComment(designerB, { authorEmail: "designera@mbbank.com.vn" }), false)
console.log("✓ Knowledge 5-role permission & visibility matrix passed")

// 4. Routing & Nav Config
const route = parseHashRoute("#knowledge?id=kb-123")
assert.equal(route.page, "knowledge")
assert.equal(route.query, "?id=kb-123")

const navOrder = normalizeNavOrderConfig({ platform: ["overview"], resources: ["compressor", "test"] })
assert.ok(navOrder.resources.includes("knowledge"))

const roleNav = normalizeRoleNavConfig({})
assert.equal(roleNav.Admin.knowledge, true)
assert.equal(roleNav.PO.knowledge, true)
console.log("✓ Knowledge deep-link routing & nav visibility normalization passed")

// 5. GAS Backend Drive-only storage contract (06_Knowledge, zero DocumentApp)
const backendSource = readFileSync(new URL("../google-apps-script-backend.js", import.meta.url), "utf8")
assert.match(backendSource, /06_Knowledge/)
assert.match(backendSource, /1BATMPQ1yVcl6fL_C0TUDje-52yQ3E_4V/)
assert.match(backendSource, /getTargetDriveFolder/)
assert.doesNotMatch(backendSource, /getOrCreateTargetDriveFolder/)
assert.match(backendSource, /get_knowledge_index/)
assert.match(backendSource, /save_knowledge_item/)
assert.match(backendSource, /toggle_knowledge_comments_lock/)
assert.doesNotMatch(backendSource, /DocumentApp/)
console.log("✓ GAS backend uses 06_Knowledge Drive folder (1BATMPQ1yVcl6fL_C0TUDje-52yQ3E_4V) only")

// 6. Doc TOC extractor contract
const rendererSource = readFileSync(new URL("../src/components/knowledge/KnowledgeDocRenderer.tsx", import.meta.url), "utf8")
assert.match(rendererSource, /export function extractTocHeadings/)
assert.match(rendererSource, /mermaid[\s\S]*?\.render/)
console.log("✓ KnowledgeDocRenderer exports TOC extractor and Mermaid support")

// 7. Knowledge Hub image upload & Drive URL normalization contract
assert.equal(
  normalizeDriveImageUrl("https://drive.google.com/file/d/abc123XYZ/view?usp=sharing"),
  "https://drive.google.com/thumbnail?id=abc123XYZ&sz=w1600",
)
assert.equal(
  normalizeDriveImageUrl("https://drive.google.com/open?id=abc123XYZ"),
  "https://drive.google.com/thumbnail?id=abc123XYZ&sz=w1600",
)
assert.equal(
  normalizeDriveImageUrl("https://drive.google.com/thumbnail?id=abc123XYZ&sz=w1200"),
  "https://drive.google.com/thumbnail?id=abc123XYZ&sz=w1200",
)
assert.equal(
  normalizeDriveImageUrl("https://images.unsplash.com/photo-123"),
  "https://images.unsplash.com/photo-123",
)
assert.equal(normalizeDriveImageUrl("blob:http://localhost:5173/123"), "blob:http://localhost:5173/123")
assert.equal(normalizeDriveImageUrl("data:image/png;base64,AAA"), "data:image/png;base64,AAA")

assert.match(backendSource, /"06_Knowledge"/)
assert.match(backendSource, /getKnowledgeHubFolders_\(\)\.mediaFolder/)

const sheetServiceSource = readFileSync(new URL("../src/services/googleSheetService.ts", import.meta.url), "utf8")
assert.match(sheetServiceSource, /"UX_Knowledge_Hub":\s*"06_Knowledge"/)

const docEditorSource = readFileSync(new URL("../src/components/knowledge/KnowledgeDocEditor.tsx", import.meta.url), "utf8")
assert.ok(
  docEditorSource.indexOf("res?.thumbnailUrl") !== -1 &&
    docEditorSource.indexOf("res?.fileUrl") !== -1 &&
    docEditorSource.indexOf("res?.thumbnailUrl") < docEditorSource.indexOf("res?.fileUrl"),
  "KnowledgeDocEditor must prioritize thumbnailUrl over fileUrl",
)
console.log("✓ Knowledge Hub image upload (06_Knowledge/media) & Drive URL normalization passed")

// 8. Title-based Knowledge Hub JSON file naming contract
assert.match(backendSource, /function sanitizeKnowledgeArticleTitle_/)
assert.match(backendSource, /function buildKnowledgeArticleFileName_/)
assert.match(backendSource, /function findKnowledgeArticleFile_/)
assert.match(backendSource, /existingFile\.setName\(desiredFileName\)/)

const fnMatch = backendSource.match(
  /function sanitizeKnowledgeArticleTitle_[\s\S]*?^function findKnowledgeArticleFile_/m,
)
assert.ok(fnMatch, "Could not extract title filename helpers from GAS backend")
const helperCode = fnMatch[0].replace(/\nfunction findKnowledgeArticleFile_$/, "")
const sandbox = {}
vm.runInNewContext(helperCode, sandbox)

const makeMockFolder = (existingFilesByName) => ({
  getFilesByName(name) {
    const list = (existingFilesByName[name] || []).slice()
    let idx = 0
    return {
      hasNext: () => idx < list.length,
      next: () => list[idx++],
    }
  },
})

assert.equal(
  sandbox.buildKnowledgeArticleFileName_(
    makeMockFolder({}),
    "NGUYÊN TẮC LÀM VIỆC",
    "kb-doc-1796986903967",
    "",
  ),
  "NGUYÊN TẮC LÀM VIỆC.json",
)
assert.equal(
  sandbox.buildKnowledgeArticleFileName_(
    makeMockFolder({}),
    "Quy trình UX / UI: v2?",
    "kb-doc-123",
    "",
  ),
  "Quy trình UX UI v2.json",
)
assert.equal(
  sandbox.buildKnowledgeArticleFileName_(
    makeMockFolder({ "NGUYÊN TẮC LÀM VIỆC.json": [{ getId: () => "drive-other" }] }),
    "NGUYÊN TẮC LÀM VIỆC",
    "kb-doc-1796986903967",
    "drive-mine",
  ),
  "NGUYÊN TẮC LÀM VIỆC (903967).json",
)
assert.equal(
  sandbox.buildKnowledgeArticleFileName_(
    makeMockFolder({ "NGUYÊN TẮC LÀM VIỆC.json": [{ getId: () => "drive-mine" }] }),
    "NGUYÊN TẮC LÀM VIỆC",
    "kb-doc-1796986903967",
    "drive-mine",
  ),
  "NGUYÊN TẮC LÀM VIỆC.json",
)
assert.equal(
  sandbox.buildKnowledgeArticleFileName_(makeMockFolder({}), "", "kb-doc-123", ""),
  "kb-doc-123.json",
)
assert.equal(
  sandbox.buildKnowledgeArticleFileName_(makeMockFolder({}), "_index", "kb-doc-123", ""),
  "kb-doc-123.json",
)
console.log("✓ Title-based Knowledge Hub JSON file naming passed")

// 9. Optimistic Knowledge Hub mutations (instant Pin/Save/Delete + stale-response guard)
const knowledgeServiceSource = readFileSync(new URL("../src/services/knowledgeService.ts", import.meta.url), "utf8")
assert.match(knowledgeServiceSource, /pendingMetaPatches/)
assert.match(knowledgeServiceSource, /applyPendingMutationsToList/)
assert.match(knowledgeServiceSource, /patchLocalKnowledgeMeta/)
assert.match(knowledgeServiceSource, /options\?\.onOptimistic\?\.\(optimisticMeta\)/)
assert.match(
  knowledgeServiceSource,
  /const basePayload = cachedFull \? \{ \.\.\.cachedFull \} : \{ \.\.\.itemMeta \}[\s\S]*?pinnedAt: pinned \? nextPinnedAt : ""/,
)

const knowledgePageSource = readFileSync(new URL("../src/pages/KnowledgePage.tsx", import.meta.url), "utf8")
assert.match(knowledgePageSource, /pinSeqRef/)
assert.match(knowledgePageSource, /toggleKnowledgeItemPin\(target, nextPinned, \{[\s\S]*?onOptimistic:/)
assert.match(backendSource, /if \(incoming\.pinned === false \|\| !toSave\.pinned\)\s*\{\s*delete toSave\.pinnedAt;/)
console.log("✓ Optimistic Knowledge Hub mutations & pinnedAt cleanup contract passed")

// 10. Admin press-and-hold reorder for pinned articles
assert.equal(canReorderPinnedKnowledge("Admin"), true)
assert.equal(canReorderPinnedKnowledge("Design Owner"), false)
assert.equal(canReorderPinnedKnowledge("Designer"), false)
assert.equal(canReorderPinnedKnowledge("PO"), false)
assert.equal(canReorderPinnedKnowledge("Business"), false)

const sortedPinned = sortPinnedKnowledgeItems([
  { id: "legacy-older", pinnedAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" },
  { id: "second", pinnedOrder: 1, pinnedAt: "2026-12-10T00:00:00Z", updatedAt: "2026-12-10T00:00:00Z" },
  { id: "first", pinnedOrder: 0, pinnedAt: "2026-12-05T00:00:00Z", updatedAt: "2026-12-05T00:00:00Z" },
  { id: "legacy-newer", pinnedAt: "2026-12-11T00:00:00Z", updatedAt: "2026-12-11T00:00:00Z" },
])
assert.deepEqual(
  sortedPinned.map((x) => x.id),
  ["first", "second", "legacy-newer", "legacy-older"],
)

assert.deepEqual(reorderIdsByDrag(["a", "b", "c"], "c", "a"), ["c", "a", "b"])
assert.deepEqual(reorderIdsByDrag(["a", "b", "c"], "a", "c"), ["b", "c", "a"])
assert.equal(
  computeNextPinOrder([
    { pinned: true, pinnedOrder: 2 },
    { pinned: true, pinnedOrder: 0 },
    { pinned: false, pinnedOrder: -5 },
  ]),
  -1,
)
assert.equal(computeNextPinOrder([{ pinned: true }]), 0)

assert.match(backendSource, /action === "reorder_pinned_knowledge"/)
assert.match(backendSource, /function handleReorderPinnedKnowledge/)
assert.match(backendSource, /String\(user\.role \|\| ""\) !== "Admin"/)
assert.match(backendSource, /delete toSave\.pinnedOrder;/)
console.log("✓ Admin hold-to-drag pinned article reordering contract passed")

// 11. Drive image multi-candidate fallback & ANYONE_WITH_LINK sharing fallback
assert.equal(
  extractGoogleDriveFileId("https://drive.google.com/file/d/abc123XYZ/view?usp=sharing"),
  "abc123XYZ",
)
assert.equal(
  extractGoogleDriveFileId("https://drive.google.com/thumbnail?id=abc123XYZ&sz=w1200"),
  "abc123XYZ",
)
assert.equal(
  extractGoogleDriveFileId("https://lh3.googleusercontent.com/d/abc123XYZ=w1600"),
  "abc123XYZ",
)
assert.deepEqual(
  getDriveImageCandidates("https://drive.google.com/file/d/abc123XYZ/view", "w1600", "blob:http://localhost/preview"),
  [
    "https://lh3.googleusercontent.com/d/abc123XYZ",
    "https://lh3.googleusercontent.com/d/abc123XYZ=w1600",
    "https://drive.google.com/thumbnail?id=abc123XYZ&sz=w1600",
    "https://drive.google.com/uc?export=view&id=abc123XYZ",
    "https://drive.google.com/file/d/abc123XYZ/view",
    "blob:http://localhost/preview",
  ],
)
assert.match(backendSource, /DriveApp\.Access\.DOMAIN_WITH_LINK[\s\S]*?DriveApp\.Access\.ANYONE_WITH_LINK/)
assert.match(backendSource, /direct_url:/)
const knowledgeImageSource = readFileSync(new URL("../src/components/knowledge/KnowledgeImage.tsx", import.meta.url), "utf8")
assert.match(knowledgeImageSource, /referrerPolicy="no-referrer"/)
assert.match(knowledgeImageSource, /if \(!activeSrc \|\| exhausted\) return null/)
assert.match(backendSource, /function ensureDriveFileViewable_/)
assert.match(backendSource, /function extractDriveFileIdServer_/)
assert.match(backendSource, /action === "get_drive_image_preview"/)
assert.match(backendSource, /function handleGetDriveImagePreview/)
const cardSource = readFileSync(new URL("../src/components/knowledge/KnowledgeEditorialCard.tsx", import.meta.url), "utf8")
assert.match(cardSource, /fetchDriveImagePreviewDataUrl/)
assert.match(docEditorSource, /coverTintRgb/)
console.log("✓ Drive image multi-candidate fallback & sharing fallback passed")

// 10. Auto-detect & beautify engine (docBeautifier.ts)
const rawDraftContent = [
  "1. Bối cảnh dự án",
  "Tài liệu tổng hợp quy chuẩn Design System và bộ token màu sắc cho Figma component library của team.",
  "",
  "NGUYÊN TẮC ÁP DỤNG",
  "• Màu chính: Dùng token primary-500 cho CTA chính",
  "• Khoảng cách: Tuân thủ hệ 4px",
  "☐ Kiểm tra contrast trước khi handoff",
  "☑ Cập nhật component Figma",
  "",
  "Lưu ý: Không dùng màu hardcode trong giao diện mới.",
  "Cảnh báo: Sai token sẽ làm lệch theme Dark/Light.",
  "Mẹo: Dùng plugin Tokens Studio để đồng bộ nhanh.",
  "",
  "Thành phần\tTrạng thái",
  "Button\tHoàn thành",
  "",
  '{"theme":"light","radius":12}',
  "",
  "```ts",
  "1. Giữ nguyên code block",
  "Lưu ý: Không chuyển thành callout",
  "```",
].join("\n")

const beautifyInput = {
  title: "Chuẩn Design System Token",
  summary: "",
  content: rawDraftContent,
  category: "Khác",
  tags: [],
}

const analysisResult = analyzeDocumentForBeautify(beautifyInput)
assert.ok(analysisResult.score < 85, "Raw messy doc should have score < 85")
assert.ok(analysisResult.suggestions.some((s) => s.id === "headings"))
assert.ok(analysisResult.suggestions.some((s) => s.id === "callouts"))
assert.ok(analysisResult.suggestions.some((s) => s.id === "lists"))
assert.ok(analysisResult.suggestions.some((s) => s.id === "key_values"))
assert.ok(analysisResult.suggestions.some((s) => s.id === "tables_code"))
assert.ok(analysisResult.suggestions.some((s) => s.id === "summary"))
assert.equal(analysisResult.suggestedCategory, "Design System")
assert.ok(analysisResult.suggestedTags.length > 0)

const beautified = beautifyDocumentLocal(beautifyInput)
assert.match(beautified.content, /^## 1\. Bối cảnh dự án/m)
assert.match(beautified.content, /^## NGUYÊN TẮC ÁP DỤNG/m)
assert.match(beautified.content, /^- \*\*Màu chính:\*\* Dùng token primary-500/m)
assert.match(beautified.content, /^- \[ \] Kiểm tra contrast trước khi handoff/m)
assert.match(beautified.content, /^- \[x\] Cập nhật component Figma/m)
assert.match(beautified.content, /> \[!NOTE\]\n> Không dùng màu hardcode/)
assert.match(beautified.content, /> \[!WARNING\]\n> Sai token sẽ làm lệch/)
assert.match(beautified.content, /> \[!TIP\]\n> Dùng plugin Tokens Studio/)
assert.match(beautified.content, /\| Thành phần \| Trạng thái \|/)
assert.match(beautified.content, /```json\n\{\n  "theme": "light"/)
assert.match(
  beautified.content,
  /```ts\n1\. Giữ nguyên code block\nLưu ý: Không chuyển thành callout\n```/,
)
assert.ok(beautified.summary.length > 20)
assert.equal(beautified.category, "Design System")
assert.ok(beautified.tags.length > 0)

// Single-rule application should only apply callouts
const calloutsOnly = beautifyDocumentLocal(beautifyInput, ["callouts"])
assert.match(calloutsOnly.content, /> \[!NOTE\]/)
assert.doesNotMatch(calloutsOnly.content, /^## 1\. Bối cảnh dự án/m)
assert.equal(calloutsOnly.summary, "")
console.log("✓ Doc beautifier auto-detect, transform & code-block preservation passed")

// 11. Canonical seed/dashboard normalization & stale openItemById cancellation on Back
assert.match(knowledgeServiceSource, /function normalizeSeedRecord/)
assert.match(
  knowledgeServiceSource,
  /cloudItems\.forEach\(\(c\) => map\.set\(c\.id, normalizeSeedRecord\(c, seedById\)\)\)/,
)
assert.match(
  knowledgeServiceSource,
  /const item = normalizeSeedRecord\(data\.item as KnowledgeItem\)/,
)
assert.match(knowledgePageSource, /openRequestSeqRef/)
assert.match(knowledgePageSource, /activeItemIdRef/)
assert.match(
  knowledgePageSource,
  /if \(openRequestSeqRef\.current !== reqSeq \|\| activeItemIdRef\.current !== id\)/,
)
assert.match(knowledgePageSource, /onBack=\{closeActiveItem\}/)
console.log("✓ Canonical seed normalization & stale openItemById Back cancellation passed")

// 12. Same-origin /api/gateway?drive_preview CORS-free Drive thumbnail proxy
const gatewaySource = readFileSync(new URL("../api/gateway.ts", import.meta.url), "utf8")
assert.match(gatewaySource, /drive_preview/)
assert.match(gatewaySource, /\^\[a-zA-Z0-9_-\]\{10,120\}\$/)
assert.match(gatewaySource, /https:\/\/lh3\.googleusercontent\.com\/d\//)
assert.match(cardSource, /\/api\/gateway\?drive_preview=/)
console.log("✓ Same-origin /api/gateway?drive_preview proxy contract passed")
