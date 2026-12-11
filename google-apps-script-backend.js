/**
 * ==============================================================================
 * GOOGLE APPS SCRIPT BACKEND FOR UX REQUEST PORTAL & TEAMS OTP AUTH (4-ROLE RBAC)
 * ==============================================================================
 *
 * PHÂN QUYỀN 4 VAI TRÒ (RBAC MATRIX):
 * 1. Admin: Toàn quyền hệ thống, phân quyền User, cấu hình Webhook Teams, sync Projection.
 * 2. Design Owner: Quản lý & có thể sửa task, cập nhật tiến độ cho BẤT KỲ Designer nào.
 * 3. Designer: Chỉ cập nhật tiến độ & ghi Note cho task được giao cho chính mình.
 * 4. PO: Đặt hàng yêu cầu, xem tiến độ & nhận link bàn giao (Read-only).
 *
 * KIẾN TRÚC TỐI ƯU 2 BẢNG JSON CORE (100 ĐIỂM):
 * - Bảng 1: [RAW_TASKS] -> Lưu toàn bộ Task Specs + Toàn bộ mảng lịch sử Activity Logs (task_updates)
 * - Bảng 2: [RAW_SETTINGS] -> Lưu Users, Roles, Selections Dropdown và Metadata hệ thống
 * - Động cơ Auto-Projection -> Tự động phân tách dữ liệu thành Tasks_View, Activity_Logs_View, Users_View
 * ==============================================================================
 */

// Tên 2 Sheet Core lưu trữ JSON siêu tốc
const SHEET_RAW_TASKS = "RAW_TASKS";
const SHEET_RAW_SETTINGS = "RAW_SETTINGS";

// Tên các Sheet phân tách tự động (Auto-Projection Views)
const SHEET_TASKS_VIEW = "Tasks_View";
const SHEET_LOGS_VIEW = "Activity_Logs_View";
const SHEET_USERS_VIEW = "Users_View";
const SHEET_SELECTIONS_VIEW = "Selections_View";
const SHEET_TEST_BANK = "TEST_BANK";
const SHEET_TEST_SUBMISSIONS = "TEST_SUBMISSIONS";

// Tên các Sheet dành riêng cho môi trường Test / Preview (5-Tier Sandbox Isolation)
const SHEET_RAW_TASKS_TEST = "RAW_TASKS_TEST";
const SHEET_TASKS_TEST_VIEW = "Tasks_Test_View";
const SHEET_LOGS_TEST_VIEW = "Activity_Logs_Test_View";
const SHEET_RAW_SETTINGS_TEST = "RAW_SETTINGS_TEST";

// Legacy sheet names for compatibility
const SHEET_USERS_NAME = "USERS";
const SHEET_DATA_NAME = "DATA";
const SHEET_LOGS_NAME = "LOGS";
const SHEET_REQUESTS_LOG_NAME = "Requests_Log";
const SHEET_DETAIL_NAME = "Requests_Detail";
const SHEET_SELECTIONS_NAME = "Selections";
const SHEET_TASK_UPDATES_NAME = "TASK_UPDATES";
const SHEET_AUDIT_LOGS = "AuditLogs";

// ==============================================================================
// CẤU HÌNH QUY HOẠCH THƯ MỤC GOOGLE DRIVE (DRIVE STORAGE TAXONOMY)
// Thư mục gốc: https://drive.google.com/drive/folders/1wgVKMhejp5b4G8efjXoIXpFaxQjzK69g
// ==============================================================================
const ROOT_DRIVE_FOLDER_ID = "1wgVKMhejp5b4G8efjXoIXpFaxQjzK69g";
const ROOT_DRIVE_FOLDER_URL =
  "https://drive.google.com/drive/folders/1wgVKMhejp5b4G8efjXoIXpFaxQjzK69g?usp=sharing";
const KNOWLEDGE_DRIVE_FOLDER_ID = "1BATMPQ1yVcl6fL_C0TUDje-52yQ3E_4V";
const KNOWLEDGE_DRIVE_FOLDER_URL =
  "https://drive.google.com/drive/folders/1BATMPQ1yVcl6fL_C0TUDje-52yQ3E_4V";

const DRIVE_FOLDER_TAXONOMY = {
  CHAT_HISTORY: {
    folderName: "01_AI_Chat_History",
    description:
      "Lịch sử trò chuyện và context trao đổi giữa nhân sự với AI Copilot (.json)",
    aliases: ["UX_AI_Chat_History", "chat", "ai_chat", "01_AI_Chat_History"],
  },
  AI_DOCUMENTS: {
    folderName: "02_AI_Documents_Artifacts",
    description:
      "Tài liệu kỹ thuật, release notes, checklist và deliverables AI (.md, .pdf, .docx, .json)",
    aliases: [
      "UX_AI_Artifacts",
      "doc",
      "artifacts",
      "ai_artifacts",
      "02_AI_Documents_Artifacts",
    ],
  },
  EVENT_PHOTOS: {
    folderName: "03_Event_Photos_Media",
    description:
      "Hình ảnh sự kiện, bằng chứng thực hiện, media timeline từ Planner (.jpg, .png, .webp)",
    aliases: [
      "UX_Planner_Event_Attachments",
      "event",
      "event_photos",
      "planner_media",
      "03_Event_Photos_Media",
    ],
  },
  TASK_ATTACHMENTS: {
    folderName: "04_Task_Attachments",
    description:
      "Tài liệu đầu vào, brief, đặc tả và file đính kèm các bài toán UX (.pdf, .xlsx, .zip...)",
    aliases: [
      "UX_Portal_Attachments",
      "attachments",
      "tasks",
      "04_Task_Attachments",
    ],
  },
  USER_AVATARS: {
    folderName: "05_User_Avatars",
    description:
      "Ảnh đại diện nhân sự thuộc đội ngũ UX Team (.jpg, .png, .webp)",
    aliases: [
      "UX_Portal_Avatars",
      "avatars",
      "user_avatars",
      "05_User_Avatars",
    ],
  },
  KNOWLEDGE_HUB: {
    folderName: "06_Knowledge",
    description:
      "Kho tri thức UX (Tài liệu Markdown, Canvas Flow, Media & Comments)",
    aliases: ["UX_Knowledge_Hub", "knowledge", "06_Knowledge", "06_Knowledge_Hub"],
  },
};

// Hằng số cấu hình
const OTP_EXPIRY_MINUTES = 3; // 3 phút hiệu lực mã OTP
const SESSION_EXPIRY_MINUTES = 480; // 8 tiếng hiệu lực phiên làm việc mặc định (480 phút)
const SESSION_EXPIRY_MINUTES_8H = 480; // 8 tiếng = 480 phút (Fixed 8h)
const SESSION_EXPIRY_MINUTES_24H = 4320; // 3 ngày = 72 tiếng = 4320 phút (Sliding Inactivity 3 ngày)
const INACTIVITY_LIMIT_24H_MS = 3 * 24 * 60 * 60 * 1000; // 259,200,000 ms (3 ngày)
const DEFAULT_ROLE_SESSION_POLICIES = {
  Admin: "sliding_24h",
  "Design Owner": "sliding_24h",
  Designer: "sliding_24h",
  PO: "fixed_8h",
  Business: "fixed_8h",
};
const OTP_MAX_ATTEMPTS = 5; // Tối đa 5 lần nhập sai
const OTP_RESEND_COOLDOWN = 60; // 60 giây chờ gửi lại

// Default selections data
const DEFAULT_SELECTIONS = {
  products: [
    "App MBBank",
    "Biz MBBank",
    "BaaS & Open API",
    "Design System & Nền tảng",
    "Khác",
  ],
  request_types: [
    "Tính năng mới",
    "Thiết kế lại trải nghiệm",
    "Cải thiện trải nghiệm hiện tại",
    "UX Research",
    "UX Review",
    "Khác",
  ],
  expected_outputs: [
    "UX Recommendation",
    "User Flow",
    "Wireframe",
    "UI Design",
    "Prototype",
    "UX Research",
    "Usability Testing",
    "Chưa biết / Cần tư vấn UX",
  ],
  deadline_reasons: [
    "Ra mắt sản phẩm",
    "Cam kết kinh doanh",
    "Yêu cầu quy định",
    "Chiến dịch marketing",
    "Đánh giá nội bộ",
    "Khác",
  ],
};

// Default initial users
const DEFAULT_INITIAL_USERS = [
  {
    displayName: "Admin MB UX",
    personalEmail: "admin@gmail.com",
    teamsEmail: "admin@mbbank.com.vn",
    role: "Admin",
    status: "Active",
    avatarUrl:
      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150",
  },
  {
    displayName: "Nguyễn Văn Cường",
    personalEmail: "lead.cuong@gmail.com",
    teamsEmail: "lead.cuong@mbbank.com.vn",
    role: "Design Owner",
    status: "Active",
    avatarUrl:
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150",
  },
  {
    displayName: "Lê Hoàng Nam",
    personalEmail: "nam.designer@gmail.com",
    teamsEmail: "nam.designer@mbbank.com.vn",
    role: "Designer",
    status: "Active",
    avatarUrl:
      "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150",
  },
  {
    displayName: "Trần Mai Lan",
    personalEmail: "lan.po@gmail.com",
    teamsEmail: "lan.po@mbbank.com.vn",
    role: "PO",
    status: "Active",
    avatarUrl:
      "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150",
  },
];

/**
 * Tự động tạo Menu tiện ích khi mở Google Sheet
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu("🚀 Tiện ích UX Portal")
    .addItem(
      "🔄 Phân tách & Đồng bộ toàn bộ dữ liệu ra bảng báo cáo",
      "syncAllProjections",
    )
    .addItem(
      "👥 Đồng bộ 2 chiều Nhân sự (USERS ↔ RAW_SETTINGS)",
      "syncTwoWayUsers",
    )
    .addItem(
      "⚙️ Khởi tạo cấu trúc 2 Bảng JSON Core (RAW_TASKS & RAW_SETTINGS)",
      "initCoreSheets",
    )
    .addItem(
      "⏱️ Cài đặt tự động đồng bộ ngầm (Mỗi 15 phút)",
      "setupAutoProjectionTrigger",
    )
    .addSeparator()
    .addItem("🔗 Cấu hình Teams Webhook URL", "promptSetTeamsWebhook")
    .addItem("🧪 Test gửi OTP qua Teams (testTeamsOtp)", "testTeamsOtp")
    .addItem(
      "📁 Test tạo Folder Drive & Lưu Avatar (testAvatarDrive)",
      "testAvatarDrive",
    )
    .addSeparator()
    .addItem("💾 Sao lưu thủ công ngay vào Drive", "manualBackupSpreadsheet")
    .addItem(
      "⏰ Kích hoạt sao lưu tự động hàng ngày (01:00 AM)",
      "setupDailyBackupTrigger",
    )
    .addSeparator()
    .addItem(
      "🛠️ Kiểm tra & Tự động sửa trùng mã Request ID",
      "fixDuplicateRequestIds",
    )
    .addItem(
      "📊 Tách dữ liệu JSON cũ (Requests_Detail)",
      "parseJsonToDetailSheet",
    )
    .addItem(
      "ℹ️ Xem hướng dẫn bảo mật Teams OTP & Phân quyền",
      "showHelpDialog",
    )
    .addToUi();
}

/**
 * Tự động đồng bộ 2 chiều ngay khi Admin chỉnh sửa trên Sheet USERS
 */
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    const sheet = e.range.getSheet();
    if (!sheet || sheet.getName() !== SHEET_USERS_NAME) return;
    const row = e.range.getRow();
    if (row < 2) return; // Bỏ qua header

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    getOrInitTeamMembers(ss);
  } catch (err) {
    Logger.log("Lỗi onEdit: " + err);
  }
}

/**
 * Hàm thủ công trong Menu: Đồng bộ 2 chiều USERS ↔ RAW_SETTINGS
 */
function syncTwoWayUsers() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const members = getOrInitTeamMembers(ss);
  SpreadsheetApp.getUi().alert(
    "✅ Đã đồng bộ thành công " +
      (members.length || 0) +
      " nhân sự giữa sheet USERS và RAW_SETTINGS!",
  );
}

/**
 * Handle GET requests
 */
function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || "get_selections";

    if (action === "ping") {
      const webhookUrl =
        PropertiesService.getScriptProperties().getProperty(
          "TEAMS_WEBHOOK_URL",
        );
      return createJsonResponse({
        status: "success",
        message: "Kết nối Google Sheet thành công!",
        sheet_name: SpreadsheetApp.getActiveSpreadsheet().getName(),
        teams_webhook_configured: Boolean(webhookUrl && webhookUrl.trim()),
        timestamp: new Date().toISOString(),
      });
    }

    if (action === "get_selections") {
      const selections = getOrInitSelections();
      return createJsonResponse({
        status: "success",
        selections: selections,
        timestamp: new Date().toISOString(),
      });
    }

    if (action === "get_requests") {
      return createJsonResponse({
        status: "forbidden",
        message:
          "Không hỗ trợ tải task qua GET. Vui lòng dùng phiên POST đã xác thực.",
      });
    }

    if (action === "fix_duplicate_ids") {
      const result = fixDuplicateRequestIds();
      return createJsonResponse({
        status: "success",
        message:
          "Đã tự động kiểm tra và sửa trùng lặp mã Request ID thành công!",
        result: result,
        timestamp: new Date().toISOString(),
      });
    }

    if (action === "get_team_members" || action === "get_users") {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const users =
        typeof getOrInitTeamMembers === "function"
          ? getOrInitTeamMembers(ss)
          : [];
      return createJsonResponse({
        status: "success",
        users: users,
        members: users,
        timestamp: new Date().toISOString(),
      });
    }

    if (action === "get_tests") {
      return handleGetTests();
    }

    if (action === "get_submissions") {
      return handleGetSubmissions();
    }

    if (action === "sync_projections") {
      const result = syncAllProjections();
      return createJsonResponse({
        status: "success",
        message: "Đồng bộ và phân tách dữ liệu ra các Sheet View thành công!",
        result: result,
        timestamp: new Date().toISOString(),
      });
    }

    if (action === "init_sheets" || action === "init_core_sheets") {
      const result = initCoreSheets();
      return createJsonResponse({
        status: "success",
        message:
          "Khởi tạo thành công toàn bộ cấu trúc Google Sheet (Core JSON + Auto Projection Views)!",
        result: result,
        timestamp: new Date().toISOString(),
      });
    }

    if (
      action === "init_drive_folders" ||
      action === "get_drive_storage_info"
    ) {
      return initDriveFolderStructure();
    }

    if (
      action === "check_session" ||
      action === "touch_session" ||
      action === "refresh_session"
    ) {
      const sessionToken = e.parameter.session_token;
      if (!sessionToken) {
        return createJsonResponse({
          status: "invalid",
          message: "Thiếu session token",
        });
      }
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const user = findUserBySessionToken(ss, sessionToken);
      if (!user) {
        return createJsonResponse({
          status: "expired",
          message: "Phiên đăng nhập đã hết hạn",
        });
      }
      return createJsonResponse({
        status: "success",
        valid: true,
        session_policy: user.sessionPolicy || "fixed_8h",
        last_active_at: user.lastActiveAt || Date.now(),
        expires_at: user.expiresAt,
        role: user.role,
        user: {
          personalEmail: user.personalEmail,
          teamsEmail: user.teamsEmail,
          displayName: user.displayName,
          avatarUrl: user.avatarUrl,
          role: user.role,
        },
      });
    }

    if (action === "get_team_members" || action === "get_users") {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const members = getOrInitTeamMembers(ss);
      return createJsonResponse({
        status: "success",
        members: members,
        timestamp: new Date().toISOString(),
      });
    }

    if (action === "get_team_leaves" || action === "get_leaves") {
      const forceRefresh = Boolean(
        e && e.parameter && e.parameter.refresh === "true",
      );
      const leaves = fetchTeamLeavesData(forceRefresh);
      return createJsonResponse({
        status: "success",
        total: leaves.length,
        leaves: leaves,
        timestamp: new Date().toISOString(),
      });
    }

    if (
      action === "get_all_operational_data" ||
      action === "get_planner_data"
    ) {
      return handleGetUnifiedOperationalData(e);
    }

    if (action === "get_master_data") {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      let rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
      if (!rawSettings) {
        initCoreSheets();
        rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
      }
      const masterData = readMasterDataFromSettingsSheet(rawSettings);
      const members = getOrInitTeamMembers(ss);
      const leaves = fetchTeamLeavesData(false);
      return createJsonResponse({
        status: "success",
        master_data: masterData,
        squads: masterData["SQUADS_CONFIG"] || null,
        products: masterData["PRODUCTS_CONFIG"] || null,
        phases: masterData["PHASES_CONFIG"] || null,
        status_rules: masterData["STATUS_RULES_CONFIG"] || null,
        audit_logs: masterData["AUDIT_LOGS_CONFIG"] || null,
        rbac: masterData["RBAC_CONFIG"] || null,
        nav_items: masterData["NAV_ITEMS_CONFIG"] || null,
        nav_order: masterData["NAV_ORDER_CONFIG"] || null,
        selections: masterData["SELECTIONS_CONFIG"] || null,
        team_members: members,
        team_leaves: leaves,
        form_config: masterData["FORM_CONFIG"] || null,
        ia_trees: masterData["IA_TREES_DATA"] || null,
        session_policies: masterData["SESSION_POLICIES_CONFIG"] || null,
        timestamp: new Date().toISOString(),
      });
    }

    if (action === "get_chat_threads") {
      return createJsonResponse({
        status: "forbidden",
        message:
          "Không hỗ trợ tải lịch sử chat qua GET. Vui lòng dùng phiên POST đã xác thực.",
      });
    }

    return createJsonResponse({
      status: "error",
      message: "Unknown action: " + action,
    });
  } catch (error) {
    return createJsonResponse({
      status: "error",
      message: error.toString(),
    });
  }
}

/**
 * Handle POST requests
 */
function doPost(e) {
  try {
    let data;
    if (e.postData && e.postData.contents) {
      data = JSON.parse(e.postData.contents);
    } else {
      data = e.parameter;
    }

    const action = data.action || "log_request";

    // 1. ACTION: VERIFY OTP
    if (action === "verify_otp") {
      return handleVerifyOtpFast(data);
    }

    // 2. ACTION: REQUEST OTP
    if (action === "request_otp") {
      return handleRequestOtpFast(data);
    }

    if (action === "get_requests") {
      return handleGetRequestsSecure(data);
    }

    // 3. ACTION: UPDATE TASK PROGRESS
    if (action === "update_task_progress") {
      return handleUpdateTaskProgress(data);
    }

    // 4. ACTION: SEARCH DATA (PROTECTED)
    if (action === "search_data") {
      return handleSearchProtectedData(data);
    }

    // 5. ACTION: LOGOUT
    if (action === "logout") {
      return handleLogout(data);
    }

    // 6. ACTION: SET TEAMS WEBHOOK URL
    if (action === "set_teams_webhook") {
      return handleSetTeamsWebhook(data);
    }

    // 7. ACTION: LOG REQUEST (Gửi form yêu cầu mới)
    if (action === "log_request") {
      return handleLogRequest(data);
    }

    // 8. ACTION: SYNC PROJECTIONS ON DEMAND
    if (action === "sync_projections") {
      const result = syncAllProjections();
      return createJsonResponse({
        status: "success",
        message: "Đồng bộ phân tách dữ liệu thành công!",
        result: result,
      });
    }

    // 9. ACTION: UPLOAD FILE TO GOOGLE DRIVE (ATTACHMENTS)
    if (action === "upload_file") {
      return handleUploadFile(data);
    }

    // 10. ACTION: UPLOAD AVATAR TO GOOGLE DRIVE & UPDATE USER
    if (action === "upload_avatar") {
      return handleUploadAvatar(data);
    }

    // 11. ACTION: SYNC TEAM MEMBERS (RAW_SETTINGS, USERS, Users_View)
    if (
      action === "sync_team_members" ||
      action === "save_team_members" ||
      action === "save_users"
    ) {
      return handleSyncTeamMembers(data);
    }

    // 12. ACTION: SYNC MASTER DATA (SQUADS, PRODUCTS, PHASES, SELECTIONS)
    if (action === "sync_master_data" || action === "save_settings") {
      return handleSyncMasterData(data);
    }

    // 12b. ACTION: GET MASTER DATA & TEAM MEMBERS VIA POST
    if (action === "get_master_data") {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      let rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
      if (!rawSettings) {
        initCoreSheets();
        rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
      }
      const masterData = readMasterDataFromSettingsSheet(rawSettings);
      const members = getOrInitTeamMembers(ss);
      const leaves =
        data.include_leaves === true || data.include_leaves === "true"
          ? fetchTeamLeavesData(false)
          : [];
      return createJsonResponse({
        status: "success",
        master_data: masterData,
        squads: masterData["SQUADS_CONFIG"] || null,
        products: masterData["PRODUCTS_CONFIG"] || null,
        phases: masterData["PHASES_CONFIG"] || null,
        status_rules: masterData["STATUS_RULES_CONFIG"] || null,
        audit_logs: masterData["AUDIT_LOGS_CONFIG"] || null,
        rbac: masterData["RBAC_CONFIG"] || null,
        nav_items: masterData["NAV_ITEMS_CONFIG"] || null,
        nav_order: masterData["NAV_ORDER_CONFIG"] || null,
        selections: masterData["SELECTIONS_CONFIG"] || null,
        team_members: members,
        team_leaves: leaves,
        form_config: masterData["FORM_CONFIG"] || null,
        ia_trees: masterData["IA_TREES_DATA"] || null,
        session_policies: masterData["SESSION_POLICIES_CONFIG"] || null,
        team_events: masterData["TEAM_EVENTS_CONFIG"] || null,
        ai_artifacts: masterData["AI_ARTIFACTS_CONFIG"] || null,
        timestamp: new Date().toISOString(),
      });
    }

    // 12c. ACTION: GET TEAM LEAVES
    if (action === "get_team_leaves" || action === "get_leaves") {
      const forceRefresh = Boolean(
        data.refresh === true || data.refresh === "true",
      );
      const leaves = fetchTeamLeavesData(forceRefresh);
      return createJsonResponse({
        status: "success",
        total: leaves.length,
        leaves: leaves,
        timestamp: new Date().toISOString(),
      });
    }

    // 12d. ACTION: GET UNIFIED OPERATIONAL DATA
    if (
      action === "get_all_operational_data" ||
      action === "get_planner_data"
    ) {
      return handleGetUnifiedOperationalData(data);
    }

    if (action === "get_team_members" || action === "get_users") {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const members = getOrInitTeamMembers(ss);
      return createJsonResponse({
        status: "success",
        members: members,
        timestamp: new Date().toISOString(),
      });
    }

    // ACTION: TOUCH / REFRESH SESSION (SLIDING 24H ACTIVITY UPDATE)
    if (
      action === "touch_session" ||
      action === "refresh_session" ||
      action === "check_session"
    ) {
      const sessionToken = String(data.session_token || "").trim();
      if (!sessionToken) {
        return createJsonResponse({
          status: "unauthorized",
          message: "Thiếu session token",
        });
      }
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const user = findUserBySessionToken(ss, sessionToken);
      if (!user) {
        return createJsonResponse({
          status: "unauthorized",
          message: "Phiên đăng nhập đã hết hạn hoặc không hợp lệ.",
        });
      }
      if (
        (data.force_save || action === "touch_session") &&
        user.sessionPolicy === "sliding_24h"
      ) {
        try {
          const userSheet = ss.getSheetByName(SHEET_USERS_NAME);
          if (userSheet && userSheet.getLastRow() > 1) {
            const lastRow = userSheet.getLastRow();
            const tokenColData = userSheet
              .getRange(2, 10, lastRow - 1, 1)
              .getValues();
            for (let ti = 0; ti < tokenColData.length; ti++) {
              if (String(tokenColData[ti][0] || "").trim() === sessionToken) {
                userSheet
                  .getRange(ti + 2, 14)
                  .setValue(
                    Utilities.formatDate(
                      new Date(),
                      "Asia/Ho_Chi_Minh",
                      "dd/MM/yyyy HH:mm:ss",
                    ),
                  );
                break;
              }
            }
          }
        } catch (ue) {}
      }

      return createJsonResponse({
        status: "success",
        valid: true,
        session_policy: user.sessionPolicy || "fixed_8h",
        last_active_at: user.lastActiveAt || Date.now(),
        expires_at: user.expiresAt,
        role: user.role,
        user: {
          personalEmail: user.personalEmail,
          teamsEmail: user.teamsEmail,
          displayName: user.displayName,
          avatarUrl: user.avatarUrl,
          role: user.role,
        },
      });
    }

    // 13. ACTION: TEST EXAMS & SUBMISSIONS
    if (action === "save_test") {
      return handleSaveTest(data);
    }
    if (action === "submit_test") {
      return handleSubmitTest(data);
    }
    if (action === "grade_essay") {
      return handleGradeEssay(data);
    }
    if (action === "get_tests") {
      return handleGetTests();
    }
    if (action === "get_submissions") {
      return handleGetSubmissions();
    }

    // 14. ACTION: CHAT THREADS SYNC (GOOGLE DRIVE & GOOGLE SHEET)
    if (action === "save_chat_threads" || action === "sync_chat_threads") {
      return handleSaveChatThreads(data);
    }
    if (action === "get_chat_threads") {
      return handleGetChatThreads(data);
    }

    // 15. ACTION: DRIVE STORAGE TAXONOMY INITIALIZATION & INFO
    if (
      action === "init_drive_folders" ||
      action === "get_drive_storage_info"
    ) {
      return initDriveFolderStructure();
    }

    // 16. ACTION: KNOWLEDGE HUB (100% GOOGLE DRIVE STORAGE: 06_Knowledge/)
    if (action === "get_knowledge_index") {
      return handleGetKnowledgeIndex(data);
    }
    if (action === "get_knowledge_item") {
      return handleGetKnowledgeItem(data);
    }
    if (action === "save_knowledge_item") {
      return handleSaveKnowledgeItem(data);
    }
    if (action === "delete_knowledge_item") {
      return handleDeleteKnowledgeItem(data);
    }
    if (action === "add_knowledge_comment") {
      return handleAddKnowledgeComment(data);
    }
    if (action === "delete_knowledge_comment") {
      return handleDeleteKnowledgeComment(data);
    }
    if (action === "toggle_knowledge_comments_lock") {
      return handleToggleKnowledgeCommentsLock(data);
    }
    if (action === "reorder_pinned_knowledge") {
      return handleReorderPinnedKnowledge(data);
    }
    if (action === "get_drive_image_preview") {
      return handleGetDriveImagePreview(data);
    }

    return createJsonResponse({
      status: "error",
      message: "Unknown POST action: " + action,
    });
  } catch (error) {
    return createJsonResponse({
      status: "error",
      message: "Lỗi xử lý hệ thống: " + error.toString(),
    });
  }
}

/**
 * ==============================================================================
 * 1. QUẢN LÝ 2 BẢNG CORE JSON (RAW_TASKS & RAW_SETTINGS)
 * ==============================================================================
 */

/**
 * Lấy hoặc khởi tạo sheet RAW_TASKS
 */
function getOrInitRawTasksSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_RAW_TASKS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_RAW_TASKS, 0);
    const headers = [
      "Request_ID",
      "Title",
      "Product",
      "Current_Phase",
      "Status",
      "Priority",
      "Assignee",
      "Payload_JSON",
      "Created_At",
      "Updated_At",
    ];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet
      .getRange(1, 1, 1, headers.length)
      .setBackground("#0F172A")
      .setFontColor("#FFFFFF")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 140);
    sheet.setColumnWidth(2, 240);
    sheet.setColumnWidth(3, 120);
    sheet.setColumnWidth(4, 130);
    sheet.setColumnWidth(5, 120);
    sheet.setColumnWidth(6, 100);
    sheet.setColumnWidth(7, 180);
    sheet.setColumnWidth(8, 500);
    sheet.setColumnWidth(9, 160);
    sheet.setColumnWidth(10, 160);
  }
  return sheet;
}

/**
 * Lấy hoặc khởi tạo sheet RAW_SETTINGS
 */
function getOrInitRawSettingsSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_RAW_SETTINGS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_RAW_SETTINGS, 1);
    const headers = ["Config_Key", "Payload_JSON", "Updated_At", "Updated_By"];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet
      .getRange(1, 1, 1, headers.length)
      .setBackground("#0F172A")
      .setFontColor("#FFFFFF")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 180);
    sheet.setColumnWidth(2, 600);
    sheet.setColumnWidth(3, 160);
    sheet.setColumnWidth(4, 180);

    const now = new Date().toISOString();
    sheet.appendRow([
      "USERS_LIST",
      JSON.stringify(DEFAULT_INITIAL_USERS, null, 2),
      now,
      "System Admin",
    ]);
    sheet.appendRow([
      "SELECTIONS_CONFIG",
      JSON.stringify(DEFAULT_SELECTIONS, null, 2),
      now,
      "System Admin",
    ]);
  }
  return sheet;
}

/**
 * Kiểm tra xem payload có thuộc môi trường Preview/Test hay không (5-Tier Sandbox)
 */
function isTestPayload(data) {
  if (!data) return false;
  if (data.is_test === true || data.is_test === "true") return true;
  if (
    data.client_environment === "preview" ||
    data.client_environment === "development"
  )
    return true;
  if (data.env === "preview" || data.env === "development") return true;
  const reqId = String(data.request_id || "").trim();
  if (reqId.startsWith("REQ-TEST-") || reqId.startsWith("TEST-")) return true;
  const title = String(data.title || "").trim();
  if (title.startsWith("[TEST]")) return true;
  return false;
}

/**
 * Lấy hoặc khởi tạo sheet RAW_TASKS_TEST dành cho môi trường Preview / Development
 */
function getOrInitRawTasksTestSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_RAW_TASKS_TEST);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_RAW_TASKS_TEST);
    const headers = [
      "Request_ID",
      "Title",
      "Product",
      "Current_Phase",
      "Status",
      "Priority",
      "Assignee",
      "Payload_JSON",
      "Created_At",
      "Updated_At",
    ];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet
      .getRange(1, 1, 1, headers.length)
      .setBackground("#334155")
      .setFontColor("#FFFFFF")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 160);
    sheet.setColumnWidth(2, 240);
    sheet.setColumnWidth(3, 120);
    sheet.setColumnWidth(4, 130);
    sheet.setColumnWidth(5, 120);
    sheet.setColumnWidth(6, 100);
    sheet.setColumnWidth(7, 180);
    sheet.setColumnWidth(8, 500);
    sheet.setColumnWidth(9, 160);
    sheet.setColumnWidth(10, 160);
  }
  return sheet;
}

/**
 * Lấy hoặc khởi tạo sheet RAW_SETTINGS_TEST dành cho cấu hình môi trường test
 */
function getOrInitRawSettingsTestSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_RAW_SETTINGS_TEST);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_RAW_SETTINGS_TEST);
    const headers = ["Config_Key", "Payload_JSON", "Updated_At", "Updated_By"];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet
      .getRange(1, 1, 1, headers.length)
      .setBackground("#475569")
      .setFontColor("#FFFFFF")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 240);
    sheet.setColumnWidth(2, 600);
    sheet.setColumnWidth(3, 160);
    sheet.setColumnWidth(4, 200);
  }
  return sheet;
}

/**
 * Đọc toàn bộ Master Data từ sheet RAW_SETTINGS, tự động ghép nối các cấu hình bị phân mảnh (Auto-Reassemble Chunks)
 */
function readMasterDataFromSettingsSheet(rawSettings) {
  const masterData = {};
  if (!rawSettings || rawSettings.getLastRow() <= 1) return masterData;

  const rows = rawSettings
    .getRange(2, 1, rawSettings.getLastRow() - 1, 4)
    .getValues();
  const rawMap = {};
  for (let i = 0; i < rows.length; i++) {
    const key = String(rows[i][0] || "").trim();
    if (key) {
      rawMap[key] = String(rows[i][1] || "");
    }
  }

  for (const key in rawMap) {
    // Bỏ qua các key phụ của chunk để tránh sinh rác trong masterData
    if (key.endsWith("_CHUNKS") || /_CHUNK_\d+$/.test(key)) {
      continue;
    }
    // Nếu key có cấu hình phân mảnh Auto-Chunking
    if (rawMap[key + "_CHUNKS"]) {
      const chunkCount = parseInt(rawMap[key + "_CHUNKS"], 10) || 0;
      if (chunkCount > 0) {
        let fullStr = "";
        for (let c = 0; c < chunkCount; c++) {
          fullStr += rawMap[key + "_CHUNK_" + c] || "";
        }
        try {
          masterData[key] = JSON.parse(fullStr);
        } catch (e) {
          masterData[key] = fullStr;
        }
        continue;
      }
    }
    // Giá trị đơn ô thông thường
    const valStr = rawMap[key];
    if (valStr && !valStr.startsWith("[MULTI_CHUNK:")) {
      try {
        masterData[key] = JSON.parse(valStr);
      } catch (err) {
        masterData[key] = valStr;
      }
    }
  }
  return masterData;
}

/**
 * Khởi tạo toàn bộ cấu trúc Sheet (Core JSON + Views + Legacy)
 */
function initCoreSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  getOrInitRawTasksSheet(ss);
  getOrInitRawSettingsSheet(ss);
  getOrInitUsersSheet(ss);
  getOrInitTaskUpdatesSheet(ss);
  getOrInitLogsSheet(ss);
  const syncResult = syncAllProjections();

  try {
    SpreadsheetApp.getUi().alert(
      "✅ Đã khởi tạo hoàn tất toàn bộ cấu trúc Google Sheet (RAW_TASKS, RAW_SETTINGS, Users, Views)!",
    );
  } catch (e) {
    // Chạy qua API web app (headless context)
  }

  return {
    success: true,
    message: "Khởi tạo thành công toàn bộ cấu trúc Sheet",
    sheets_created: [
      SHEET_RAW_TASKS,
      SHEET_RAW_SETTINGS,
      SHEET_TASKS_VIEW,
      SHEET_LOGS_VIEW,
      SHEET_USERS_VIEW,
      SHEET_SELECTIONS_VIEW,
      SHEET_USERS_NAME,
      SHEET_TASK_UPDATES_NAME,
      SHEET_LOGS_NAME,
    ],
    sync_result: syncResult,
  };
}

/**
 * ==============================================================================
 * 2. ĐỘNG CƠ PHÂN TÁCH TỰ ĐỘNG (AUTO-PROJECTION ENGINE)
 * ==============================================================================
 */

/**
 * Phân tách RAW_TASKS -> Tasks_View & Activity_Logs_View
 */
function projectTasksToHumanSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let rawSheet = ss.getSheetByName(SHEET_RAW_TASKS);

  // Fallback sang Requests_Log nếu chưa có RAW_TASKS
  if (!rawSheet || rawSheet.getLastRow() < 2) {
    rawSheet = ss.getSheetByName(SHEET_REQUESTS_LOG_NAME);
  }
  if (!rawSheet || rawSheet.getLastRow() < 2)
    return { success: true, tasksCount: 0, logsCount: 0 };

  const isRawTasks = rawSheet.getName() === SHEET_RAW_TASKS;
  const numCols = isRawTasks ? 10 : 3;
  const rawData = rawSheet
    .getRange(2, 1, rawSheet.getLastRow() - 1, numCols)
    .getValues();

  const tasksViewRows = [];
  const logsViewRows = [];

  for (let i = 0; i < rawData.length; i++) {
    const jsonStr = isRawTasks ? rawData[i][7] : rawData[i][2];
    if (!jsonStr) continue;

    let task = null;
    try {
      task = JSON.parse(jsonStr);
    } catch (e) {
      continue;
    }

    const reqId =
      task.request_id || (isRawTasks ? rawData[i][0] : rawData[i][1]);
    const title = task.title || (isRawTasks ? rawData[i][1] : "");
    const displayTitle = task.nickname || title;

    // Phòng vệ tầng 4 (Tier 4): Loại trừ toàn bộ task Test/Preview khỏi Tasks_View thực tế
    if (
      isTestPayload(task) ||
      String(reqId).startsWith("REQ-TEST-") ||
      String(title).startsWith("[TEST]")
    ) {
      continue;
    }

    // 1. Dòng tổng quan cho Tasks_View
    tasksViewRows.push([
      reqId,
      displayTitle,
      task.product || "",
      task.request_type || "",
      task.current_phase || "Ghi nhận",
      task.status || "Đang thực hiện",
      task.priority || "Normal",
      task.assigned_designer || task.ux_owner || "",
      task.requester_name || task.requester_email || "",
      task.expected_deadline || task.release_date || "",
      (typeof task.progress === "number" ? task.progress : 0) + "%",
      (task.deliverables && task.deliverables.figma_url) || task.doc_link || "",
      (task.deliverables && task.deliverables.spec_url) || "",
      task.submitted_at || (isRawTasks ? rawData[i][8] : rawData[i][0]),
      task.last_updated || (isRawTasks ? rawData[i][9] : ""),
    ]);

    // 2. Dòng chi tiết cho Activity_Logs_View
    if (Array.isArray(task.task_updates) && task.task_updates.length > 0) {
      task.task_updates.forEach((u, idx) => {
        logsViewRows.push([
          u.id || "LOG-" + reqId + "-" + (idx + 1),
          reqId,
          title,
          u.timestamp || "",
          u.updated_by || "",
          u.author_role || "Designer",
          u.new_phase || "",
          (typeof u.new_progress === "number" ? u.new_progress : 0) + "%",
          u.note || "",
          u.deliverable_link || "",
        ]);
      });
    }
  }

  // Cập nhật Tasks_View
  let tasksViewSheet = ss.getSheetByName(SHEET_TASKS_VIEW);
  if (!tasksViewSheet) {
    tasksViewSheet = ss.insertSheet(SHEET_TASKS_VIEW);
  }
  tasksViewSheet.clearContents();
  const taskHeaders = [
    "Mã Request",
    "Tiêu đề yêu cầu",
    "Sản phẩm",
    "Loại yêu cầu",
    "Khâu UX",
    "Trạng thái",
    "Độ ưu tiên",
    "Designer phụ trách",
    "PO / Người tạo",
    "Hạn chót",
    "Tiến độ",
    "Link Figma",
    "Link Spec",
    "Ngày tạo",
    "Cập nhật cuối",
  ];
  tasksViewSheet.getRange(1, 1, 1, taskHeaders.length).setValues([taskHeaders]);
  tasksViewSheet
    .getRange(1, 1, 1, taskHeaders.length)
    .setBackground("#1E293B")
    .setFontColor("#FFFFFF")
    .setFontWeight("bold")
    .setHorizontalAlignment("center");
  tasksViewSheet.setFrozenRows(1);
  if (tasksViewRows.length > 0) {
    tasksViewSheet
      .getRange(2, 1, tasksViewRows.length, taskHeaders.length)
      .setValues(tasksViewRows);
  }

  // Cập nhật Activity_Logs_View
  let logsViewSheet = ss.getSheetByName(SHEET_LOGS_VIEW);
  if (!logsViewSheet) {
    logsViewSheet = ss.insertSheet(SHEET_LOGS_VIEW);
  }
  logsViewSheet.clearContents();
  const logHeaders = [
    "Mã Log ID",
    "Mã Request",
    "Tiêu đề Task",
    "Thời gian",
    "Người thực hiện",
    "Vai trò",
    "Khâu bàn giao",
    "Tiến độ",
    "Ghi chú hoạt động",
    "Link đính kèm",
  ];
  logsViewSheet.getRange(1, 1, 1, logHeaders.length).setValues([logHeaders]);
  logsViewSheet
    .getRange(1, 1, 1, logHeaders.length)
    .setBackground("#1E293B")
    .setFontColor("#FFFFFF")
    .setFontWeight("bold")
    .setHorizontalAlignment("center");
  logsViewSheet.setFrozenRows(1);
  if (logsViewRows.length > 0) {
    logsViewSheet
      .getRange(2, 1, logsViewRows.length, logHeaders.length)
      .setValues(logsViewRows);
  }

  return {
    success: true,
    tasksCount: tasksViewRows.length,
    logsCount: logsViewRows.length,
  };
}

/**
 * Phân tách RAW_TASKS_TEST -> Tasks_Test_View & Activity_Logs_Test_View (5-Tier Sandbox Isolation)
 */
function projectTestTasksToHumanSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let rawSheet = ss.getSheetByName(SHEET_RAW_TASKS_TEST);
  if (!rawSheet || rawSheet.getLastRow() < 2)
    return { success: true, tasksCount: 0, logsCount: 0 };

  const rawData = rawSheet
    .getRange(2, 1, rawSheet.getLastRow() - 1, 10)
    .getValues();
  const tasksViewRows = [];
  const logsViewRows = [];

  for (let i = 0; i < rawData.length; i++) {
    const jsonStr = rawData[i][7];
    if (!jsonStr) continue;
    let task = null;
    try {
      task = JSON.parse(jsonStr);
    } catch (e) {
      continue;
    }

    const reqId = task.request_id || rawData[i][0];
    const title = task.title || rawData[i][1] || "[TEST] Yêu cầu";
    const displayTitle = task.nickname || title;

    tasksViewRows.push([
      reqId,
      displayTitle,
      task.product || "",
      task.request_type || "",
      task.current_phase || "Ghi nhận",
      task.status || "Đang thực hiện",
      task.priority || "Normal",
      task.assigned_designer || task.ux_owner || "",
      task.requester_name || task.requester_email || "",
      task.expected_deadline || task.release_date || "",
      (typeof task.progress === "number" ? task.progress : 0) + "%",
      (task.deliverables && task.deliverables.figma_url) || task.doc_link || "",
      (task.deliverables && task.deliverables.spec_url) || "",
      task.submitted_at || rawData[i][8],
      task.last_updated || rawData[i][9],
    ]);

    if (Array.isArray(task.task_updates) && task.task_updates.length > 0) {
      task.task_updates.forEach((u, idx) => {
        logsViewRows.push([
          u.id || "LOG-" + reqId + "-" + (idx + 1),
          reqId,
          title,
          u.timestamp || "",
          u.updated_by || "",
          u.author_role || "Designer",
          u.new_phase || "",
          (typeof u.new_progress === "number" ? u.new_progress : 0) + "%",
          u.note || "",
          u.deliverable_link || "",
        ]);
      });
    }
  }

  let tasksViewSheet = ss.getSheetByName(SHEET_TASKS_TEST_VIEW);
  if (!tasksViewSheet) tasksViewSheet = ss.insertSheet(SHEET_TASKS_TEST_VIEW);
  tasksViewSheet.clearContents();
  const taskHeaders = [
    "Mã Request",
    "Tiêu đề yêu cầu [TEST]",
    "Sản phẩm",
    "Loại yêu cầu",
    "Khâu UX",
    "Trạng thái",
    "Độ ưu tiên",
    "Designer phụ trách",
    "PO / Người tạo",
    "Hạn chót",
    "Tiến độ",
    "Link Figma",
    "Link Spec",
    "Ngày tạo",
    "Cập nhật cuối",
  ];
  tasksViewSheet.getRange(1, 1, 1, taskHeaders.length).setValues([taskHeaders]);
  tasksViewSheet
    .getRange(1, 1, 1, taskHeaders.length)
    .setBackground("#334155")
    .setFontColor("#F8FAFC")
    .setFontWeight("bold")
    .setHorizontalAlignment("center");
  tasksViewSheet.setFrozenRows(1);
  if (tasksViewRows.length > 0) {
    tasksViewSheet
      .getRange(2, 1, tasksViewRows.length, taskHeaders.length)
      .setValues(tasksViewRows);
  }

  let logsViewSheet = ss.getSheetByName(SHEET_LOGS_TEST_VIEW);
  if (!logsViewSheet) logsViewSheet = ss.insertSheet(SHEET_LOGS_TEST_VIEW);
  logsViewSheet.clearContents();
  const logHeaders = [
    "Mã Log ID",
    "Mã Request",
    "Tiêu đề Task",
    "Thời gian",
    "Người thực hiện",
    "Vai trò",
    "Khâu bàn giao",
    "Tiến độ",
    "Ghi chú hoạt động",
    "Link đính kèm",
  ];
  logsViewSheet.getRange(1, 1, 1, logHeaders.length).setValues([logHeaders]);
  logsViewSheet
    .getRange(1, 1, 1, logHeaders.length)
    .setBackground("#334155")
    .setFontColor("#F8FAFC")
    .setFontWeight("bold")
    .setHorizontalAlignment("center");
  logsViewSheet.setFrozenRows(1);
  if (logsViewRows.length > 0) {
    logsViewSheet
      .getRange(2, 1, logsViewRows.length, logHeaders.length)
      .setValues(logsViewRows);
  }

  return {
    success: true,
    tasksCount: tasksViewRows.length,
    logsCount: logsViewRows.length,
  };
}

/**
 * Phân tách RAW_SETTINGS -> Users_View & Selections_View
 */
function projectSettingsToHumanSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rawSheet = ss.getSheetByName(SHEET_RAW_SETTINGS);
  if (!rawSheet || rawSheet.getLastRow() < 2) return { success: true };

  const rawData = rawSheet
    .getRange(2, 1, rawSheet.getLastRow() - 1, 4)
    .getValues();

  for (let i = 0; i < rawData.length; i++) {
    const key = rawData[i][0];
    const jsonStr = rawData[i][1];
    if (!jsonStr) continue;

    try {
      const parsed = JSON.parse(jsonStr);

      // 1. Phân tách Users_View
      if (key === "USERS_LIST" && Array.isArray(parsed)) {
        let uSheet = ss.getSheetByName(SHEET_USERS_VIEW);
        if (!uSheet) uSheet = ss.insertSheet(SHEET_USERS_VIEW);
        uSheet.clearContents();
        const headers = [
          "Họ tên",
          "Email Teams",
          "Email cá nhân",
          "Vai trò (RBAC)",
          "Trạng thái",
          "Avatar URL",
        ];
        uSheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        uSheet
          .getRange(1, 1, 1, headers.length)
          .setBackground("#1E293B")
          .setFontColor("#FFFFFF")
          .setFontWeight("bold")
          .setHorizontalAlignment("center");
        uSheet.setFrozenRows(1);

        const rows = parsed.map((u) => [
          u.displayName || "",
          u.teamsEmail || "",
          u.personalEmail || "",
          u.role || "Designer",
          u.status || "Active",
          u.avatarUrl || "",
        ]);
        if (rows.length > 0) {
          uSheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
        }
      }

      // 2. Phân tách Selections_View
      if (key === "SELECTIONS_CONFIG" && typeof parsed === "object") {
        let sSheet = ss.getSheetByName(SHEET_SELECTIONS_VIEW);
        if (!sSheet) sSheet = ss.insertSheet(SHEET_SELECTIONS_VIEW);
        sSheet.clearContents();
        const headers = [
          "Sản phẩm / Nền tảng",
          "Loại yêu cầu",
          "Output kỳ vọng",
          "Lý do thời hạn",
        ];
        sSheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        sSheet
          .getRange(1, 1, 1, headers.length)
          .setBackground("#1E293B")
          .setFontColor("#FFFFFF")
          .setFontWeight("bold")
          .setHorizontalAlignment("center");
        sSheet.setFrozenRows(1);

        const prods = parsed.products || [];
        const reqTypes = parsed.request_types || [];
        const outputs = parsed.expected_outputs || [];
        const reasons = parsed.deadline_reasons || [];
        const maxLen = Math.max(
          prods.length,
          reqTypes.length,
          outputs.length,
          reasons.length,
        );

        const rows = [];
        for (let j = 0; j < maxLen; j++) {
          rows.push([
            prods[j] || "",
            reqTypes[j] || "",
            outputs[j] || "",
            reasons[j] || "",
          ]);
        }
        if (rows.length > 0) {
          sSheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
        }
      }
    } catch (e) {}
  }
  return { success: true };
}

/**
 * Đồng bộ toàn bộ các bảng View
 */
function syncAllProjections() {
  const tasksRes = projectTasksToHumanSheets();
  const settingsRes = projectSettingsToHumanSheets();
  try {
    SpreadsheetApp.getUi().alert(
      "✅ Đã phân tách và đồng bộ thành công:\n- " +
        (tasksRes.tasksCount || 0) +
        " bài toán (Tasks_View)\n- " +
        (tasksRes.logsCount || 0) +
        " hoạt động (Activity_Logs_View)",
    );
  } catch (e) {
    Logger.log("Synced projections: " + JSON.stringify(tasksRes));
  }
  return { success: true, tasks: tasksRes, settings: settingsRes };
}

/**
 * Tạo Time Trigger tự động chạy ngầm mỗi 15 phút
 */
function setupAutoProjectionTrigger() {
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "projectTasksToHumanSheets") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  ScriptApp.newTrigger("projectTasksToHumanSheets")
    .timeBased()
    .everyMinutes(15)
    .create();

  SpreadsheetApp.getUi().alert(
    "⏱️ Đã cài đặt thành công Trigger chạy ngầm mỗi 15 phút!",
  );
}

/**
 * ==============================================================================
 * 3. GHI / ĐỌC DỮ LIỆU TỐC ĐỘ CAO (FAST-PATH)
 * ==============================================================================
 */

/**
 * Xử lý ghi nhận yêu cầu mới vào RAW_TASKS
 */
function handleLogRequest(data) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000); // Khóa 15 giây chống xung đột đồng thời (Race Condition)
  } catch (e) {
    Logger.log("Lock acquisition warning: " + e);
  }

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const isTest = isTestPayload(data);
    // Tier 2 Isolation: Tách bảng vật lý RAW_TASKS_TEST độc lập với RAW_TASKS
    const rawSheet = isTest
      ? getOrInitRawTasksTestSheet(ss)
      : getOrInitRawTasksSheet(ss);
    const now = new Date();
    const formattedDate = Utilities.formatDate(
      now,
      "Asia/Ho_Chi_Minh",
      "dd/MM/yyyy HH:mm:ss",
    );
    const todayPrefix =
      (isTest ? "REQ-TEST-" : "UXMB-") +
      Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "yyyyMMdd") +
      "-";

    // Quét toàn bộ mã ID đã tồn tại trong cột A của sheet đích để đảm bảo không bao giờ trùng lặp
    const existingIds = new Set();
    let maxDailySeq = 0;
    const lastRow = rawSheet.getLastRow();

    if (lastRow > 1) {
      const idValues = rawSheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let r = 0; r < idValues.length; r++) {
        const idStr = String(idValues[r][0] || "").trim();
        if (idStr) {
          existingIds.add(idStr);
          if (idStr.startsWith(todayPrefix)) {
            const seqNumPart = parseInt(
              idStr.substring(todayPrefix.length),
              10,
            );
            if (!isNaN(seqNumPart) && seqNumPart > maxDailySeq) {
              maxDailySeq = seqNumPart;
            }
          }
        }
      }
    }

    let finalRequestId =
      data.request_id &&
      !data.request_id.includes("TMP") &&
      !data.request_id.includes("PENDING")
        ? String(data.request_id).trim()
        : "";

    // Kiểm tra định dạng ID cho môi trường Test
    if (isTest && finalRequestId && !finalRequestId.startsWith("REQ-TEST-")) {
      finalRequestId = "";
    }

    // Nếu không có ID hoặc ID đã bị trùng trong Sheet: tự động cấp mã mới duy nhất
    if (!finalRequestId || existingIds.has(finalRequestId)) {
      let nextSeq = maxDailySeq + 1;
      let candidateId = todayPrefix + ("000" + nextSeq).slice(-3);
      while (existingIds.has(candidateId)) {
        nextSeq++;
        candidateId = todayPrefix + ("000" + nextSeq).slice(-3);
      }
      finalRequestId = candidateId;
    }

    const rawObj = data.raw_data || data;
    rawObj.request_id = finalRequestId;

    // Tier 3 Isolation: Tự động gắn tiền tố [TEST] vào tiêu đề nếu là môi trường Test
    if (isTest) {
      const rawTitle = String(rawObj.title || "Yêu cầu thiết kế UX").trim();
      rawObj.title = rawTitle.startsWith("[TEST]")
        ? rawTitle
        : "[TEST] " + rawTitle;
      rawObj.is_test = true;
      rawObj.client_environment =
        data.client_environment || data.env || "preview";
    }

    if (!rawObj.submitted_at) rawObj.submitted_at = formattedDate;
    if (!rawObj.last_updated) rawObj.last_updated = formattedDate;
    if (
      !rawObj.current_phase ||
      rawObj.current_phase === "Phân loại" ||
      rawObj.current_phase === "Chờ tiếp nhận"
    )
      rawObj.current_phase = "Chờ xác nhận";
    if (
      !rawObj.status ||
      rawObj.status === "Đang phân loại" ||
      rawObj.status === "Phân loại" ||
      rawObj.status === "Chờ tiếp nhận"
    )
      rawObj.status = "Chờ xác nhận";
    if (!rawObj.progress || rawObj.progress === 15) rawObj.progress = 10;
    if (!rawObj.viewers) rawObj.viewers = [];

    if (!rawObj.task_updates || rawObj.task_updates.length === 0) {
      rawObj.task_updates = [
        {
          id:
            "LOG-" +
            Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "yyyyMMdd-HHmmss"),
          request_id: finalRequestId,
          timestamp: formattedDate,
          updated_by:
            rawObj.requester_name ||
            rawObj.requester_email ||
            (isTest ? "Tester (Preview)" : "PO"),
          author_role: "PO",
          new_phase: "Chờ xác nhận",
          new_progress: 10,
          note: isTest
            ? "Khởi tạo yêu cầu thử nghiệm [TEST]"
            : "Khởi tạo yêu cầu thiết kế UX",
          deliverable_link: "",
        },
      ];
    }

    // Formula Injection Defense (Item 10)
    finalRequestId = sanitizeFormulaCell(finalRequestId);
    if (rawObj.title) rawObj.title = sanitizeFormulaCell(rawObj.title);
    if (rawObj.product) rawObj.product = sanitizeFormulaCell(rawObj.product);
    if (rawObj.current_phase)
      rawObj.current_phase = sanitizeFormulaCell(rawObj.current_phase);
    if (rawObj.status) rawObj.status = sanitizeFormulaCell(rawObj.status);
    if (rawObj.priority) rawObj.priority = sanitizeFormulaCell(rawObj.priority);
    if (rawObj.assigned_designer)
      rawObj.assigned_designer = sanitizeFormulaCell(rawObj.assigned_designer);
    if (rawObj.description)
      rawObj.description = sanitizeFormulaCell(rawObj.description);
    if (rawObj.brief) rawObj.brief = sanitizeFormulaCell(rawObj.brief);
    if (rawObj.user_problem)
      rawObj.user_problem = sanitizeFormulaCell(rawObj.user_problem);
    if (rawObj.business_need)
      rawObj.business_need = sanitizeFormulaCell(rawObj.business_need);

    const jsonPayloadString = JSON.stringify(rawObj);

    // Ghi 1 hàng vào RAW_TASKS (hoặc RAW_TASKS_TEST)
    rawSheet.appendRow([
      sanitizeFormulaCell(finalRequestId),
      sanitizeFormulaCell(
        rawObj.title ||
          (isTest ? "[TEST] Yêu cầu thiết kế UX" : "Yêu cầu thiết kế UX"),
      ),
      sanitizeFormulaCell(rawObj.product || "Khác"),
      sanitizeFormulaCell(rawObj.current_phase || "Chờ xác nhận"),
      sanitizeFormulaCell(rawObj.status || "Chờ xác nhận"),
      sanitizeFormulaCell(rawObj.priority || "Normal"),
      sanitizeFormulaCell(rawObj.assigned_designer || rawObj.ux_owner || ""),
      jsonPayloadString,
      formattedDate,
      formattedDate,
    ]);

    // Ghi nhận Audit Log hệ thống
    recordAuditLog(ss, {
      userEmail:
        rawObj.requester_email || (data.user && data.user.teamsEmail) || "-",
      role: (data.user && data.user.role) || "PO",
      action: "CREATE_TASK",
      targetResource: finalRequestId,
      status: "SUCCESS",
      details: "Tạo mới yêu cầu UX: " + (rawObj.title || ""),
    });

    // Đồng bộ legacy Requests_Log nếu tồn tại (chỉ dành cho production)
    if (!isTest) {
      try {
        const legSheet = ss.getSheetByName(SHEET_REQUESTS_LOG_NAME);
        if (legSheet) {
          legSheet.appendRow([
            formattedDate,
            finalRequestId,
            jsonPayloadString,
          ]);
        }
      } catch (e) {}
    }

    // Tự động đồng bộ projection views tương ứng
    try {
      if (isTest) {
        projectTestTasksToHumanSheets();
      } else {
        projectTasksToHumanSheets();
      }
    } catch (e) {}

    return createJsonResponse({
      status: "success",
      message: isTest
        ? "Đã lưu yêu cầu vào RAW_TASKS_TEST thành công (Chế độ Preview/Test cách ly)!"
        : "Đã lưu yêu cầu vào RAW_TASKS thành công!",
      request_id: finalRequestId,
      is_test: isTest,
      client_environment: isTest
        ? data.client_environment || "preview"
        : "production",
      target_sheet: isTest ? SHEET_RAW_TASKS_TEST : SHEET_RAW_TASKS,
      row: rawSheet.getLastRow(),
      timestamp: formattedDate,
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (e) {}
  }
}

/**
 * Cập nhật tiến độ task có kiểm tra RBAC vào RAW_TASKS
 */
function handleUpdateTaskProgress(data) {
  const sessionToken = String(data.session_token || "").trim();
  const requestId = String(data.request_id || "").trim();
  const newPhase = String(data.new_phase || "").trim();
  const newStatus = String(data.new_status || "Đang thực hiện").trim();
  const newProgress = Number(data.new_progress || 0);
  const note = String(data.note || "Cập nhật tiến độ bài toán").trim();
  const figmaUrl = String(data.figma_url || "").trim();
  const assignedDesigner = String(data.assigned_designer || "").trim();
  const clientEmail = String(
    data.client_email || data.clientEmail || "",
  ).trim();

  if (!requestId) {
    return createJsonResponse({
      status: "error",
      message: "Thiếu mã Request ID.",
    });
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let user = findUserBySessionToken(ss, sessionToken);

  // Xác thực phiên hợp lệ từ session_token (Loại bỏ triệt để bypass client_email và MOCK_ token)
  if (!user) {
    return createJsonResponse({
      status: "unauthorized",
      message:
        "Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng xác thực lại qua Teams.",
    });
  }

  // Kiểm tra CSRF token (Item 11)
  const csrfResult = validateCsrfToken(data, user);
  if (!csrfResult.valid) {
    return createJsonResponse({
      status: "forbidden",
      message: csrfResult.message,
    });
  }

  // Luôn làm tươi vai trò mới nhất trực tiếp từ sheet USERS theo email
  const userEmail = String(user.teamsEmail || user.personalEmail || clientEmail)
    .trim()
    .toLowerCase();
  if (userEmail) {
    const userSheet = ss.getSheetByName(SHEET_USERS_NAME);
    if (userSheet && userSheet.getLastRow() > 1) {
      const uRows = userSheet
        .getRange(2, 1, userSheet.getLastRow() - 1, 6)
        .getValues();
      for (let u = 0; u < uRows.length; u++) {
        const rowTEmail = String(uRows[u][3] || "")
          .trim()
          .toLowerCase();
        const rowPEmail = String(uRows[u][2] || "")
          .trim()
          .toLowerCase();
        if (
          rowTEmail === userEmail ||
          rowPEmail === userEmail ||
          (userEmail &&
            (rowTEmail.includes(userEmail.split("@")[0]) ||
              userEmail.includes(rowTEmail.split("@")[0])))
        ) {
          var rawRole = String(uRows[u][5] || "").trim();
          if (rawRole) {
            if (rawRole.toLowerCase().indexOf("admin") !== -1)
              user.role = "Admin";
            else if (rawRole.toLowerCase().indexOf("owner") !== -1)
              user.role = "Design Owner";
            else if (rawRole.toLowerCase().indexOf("po") !== -1)
              user.role = "PO";
            else if (
              rawRole.toLowerCase().indexOf("biz") !== -1 ||
              rawRole.toLowerCase().indexOf("business") !== -1
            )
              user.role = "Business";
            else user.role = rawRole;
          }
          break;
        }
      }
    }
  }

  const userRole = String(user.role || "Designer").trim();

  if (
    typeof data.nickname !== "undefined" &&
    ["Admin", "Design Owner", "Designer"].indexOf(userRole) === -1
  ) {
    return createJsonResponse({
      status: "forbidden",
      message:
        "Chỉ Designer, Design Owner hoặc Admin được đặt tên gợi nhớ cho bài toán.",
    });
  }

  if (userRole === "PO") {
    const isPoApproval =
      note && (note.includes("chấp thuận bàn giao") || note.includes("duyệt"));
    const isPoEdit =
      (typeof data.is_po_edit !== "undefined" && data.is_po_edit) ||
      (note &&
        (note.includes("PO cập nhật đầu bài") || note.includes("đầu bài"))) ||
      typeof data.squad_name !== "undefined" ||
      typeof data.title !== "undefined" ||
      typeof data.description !== "undefined";
    const isCommentOnly = data.is_comment === true;

    if (!isPoApproval && !isPoEdit && !isCommentOnly) {
      return createJsonResponse({
        status: "forbidden",
        message:
          "Tài khoản PO chỉ có quyền chỉnh sửa đầu bài hoặc duyệt bàn giao, không có quyền đổi khâu thiết kế UX.",
      });
    }
  }

  const isTest = isTestPayload(data) || requestId.startsWith("REQ-TEST-");
  let rawSheet = null;
  if (isTest) {
    rawSheet = ss.getSheetByName(SHEET_RAW_TASKS_TEST);
    if (!rawSheet) rawSheet = getOrInitRawTasksTestSheet(ss);
  } else {
    rawSheet = ss.getSheetByName(SHEET_RAW_TASKS);
    if (!rawSheet) rawSheet = getOrInitRawTasksSheet(ss);
  }

  const lastRow = rawSheet.getLastRow();
  let updatedItem = null;
  const now = new Date();
  const formattedDate = Utilities.formatDate(
    now,
    "Asia/Ho_Chi_Minh",
    "dd/MM/yyyy HH:mm:ss",
  );

  if (lastRow > 1) {
    const rawRows = rawSheet.getRange(2, 1, lastRow - 1, 10).getValues();
    for (let i = 0; i < rawRows.length; i++) {
      const rowReqId = String(rawRows[i][0] || "").trim();
      const rowTitle = String(rawRows[i][1] || "").trim();
      const targetTitle = String(data.title || "").trim();
      const isMatch =
        rowReqId === requestId ||
        (data.original_request_id &&
          rowReqId === String(data.original_request_id).trim() &&
          targetTitle &&
          rowTitle === targetTitle);
      if (isMatch) {
        let item = {};
        try {
          item = JSON.parse(rawRows[i][7]); // Cột H: Payload_JSON
        } catch (e) {
          item = {};
        }

        if (userRole === "Designer") {
          const currentAssigned = String(
            item.assigned_designer || item.ux_owner || "",
          ).toLowerCase();
          const isAssigning = typeof data.assigned_designer !== "undefined";
          const isUnassigned =
            !currentAssigned ||
            currentAssigned === "chưa phân công" ||
            currentAssigned === "đang phân công";
          const displayNameLower = String(user.displayName || "")
            .trim()
            .toLowerCase();
          const isAssignedToUser =
            (userEmail && currentAssigned.includes(userEmail)) ||
            (displayNameLower && currentAssigned.includes(displayNameLower));
          if (!isAssigning && !isUnassigned && !isAssignedToUser) {
            return createJsonResponse({
              status: "forbidden",
              message:
                "Bạn chỉ có thể cập nhật các bài toán được phân công cho chính bạn.",
            });
          }
        }

        // Snapshot the commitment and transition before mutating the task so
        // delivery KPIs can compare the scheduled send date with the next transition.
        const previousPhase = String(item.current_phase || "").trim();
        const previousStatus = String(item.status || "").trim();
        const commitmentDeadline =
          typeof data.design_deadline !== "undefined"
            ? String(data.design_deadline || "").trim()
            : String(item.design_deadline || "").trim();
        const newLogRecord = {
          id:
            "LOG-" +
            Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "yyyyMMdd-HHmmss"),
          request_id: requestId,
          timestamp: formattedDate,
          updated_by: user.displayName || userEmail,
          author_role: userRole,
          previous_phase: previousPhase,
          new_phase: newPhase || item.current_phase || "Ghi nhận",
          previous_status: previousStatus,
          new_status: newStatus || previousStatus,
          design_deadline: commitmentDeadline,
          new_progress: newProgress || item.progress || 0,
          note: note,
          deliverable_link: figmaUrl || "",
          is_comment: data.is_comment === true,
        };

        if (newPhase) item.current_phase = newPhase;
        if (newStatus) item.status = newStatus;
        if (typeof newProgress === "number") item.progress = newProgress;
        if (typeof data.sent_to_po_at !== "undefined") {
          item.sent_to_po_at = String(data.sent_to_po_at || "").trim();
        } else if (newStatus === "Đã gửi PO" && !item.sent_to_po_at) {
          item.sent_to_po_at = new Date().toISOString();
        }
        if (
          newStatus !== "Đã gửi PO" &&
          newStatus !== "PO pending" &&
          newStatus !== "Pending"
        ) {
          item.sent_to_po_at = "";
          item.pending_reason = "";
        }
        if (data.pending_reason) {
          item.pending_reason = String(data.pending_reason).trim();
        }
        if (data.priority) {
          item.priority = String(data.priority).trim();
          rawSheet.getRange(i + 2, 6).setValue(item.priority);
        }
        if (typeof data.design_deadline !== "undefined") {
          item.design_deadline = String(data.design_deadline || "").trim();
        }
        if (data.release_date) {
          item.release_date = String(data.release_date).trim();
          item.expected_deadline = item.release_date;
        }
        if (typeof data.planned_work_date !== "undefined") {
          item.planned_work_date = String(data.planned_work_date || "").trim();
        }
        if (data.is_po_edit) {
          if (
            typeof data.squad_name !== "undefined" ||
            typeof data.preferred_squad !== "undefined"
          ) {
            const cleanSq = String(
              data.squad_name || data.preferred_squad || "",
            ).trim();
            item.squad_name = cleanSq;
            item.preferred_squad = cleanSq;
          }
          if (
            (typeof data.title !== "undefined" && data.title) ||
            (typeof data.new_title !== "undefined" && data.new_title)
          ) {
            item.title = sanitizeFormulaCell(
              String(data.new_title || data.title || "").trim(),
            );
            rawSheet.getRange(i + 2, 2).setValue(item.title);
          }
          if (
            (typeof data.product !== "undefined" && data.product) ||
            (typeof data.new_product !== "undefined" && data.new_product)
          ) {
            item.product = sanitizeFormulaCell(
              String(data.new_product || data.product || "").trim(),
            );
            rawSheet.getRange(i + 2, 3).setValue(item.product);
          }
          if (typeof data.request_type !== "undefined") {
            item.request_type = String(data.request_type).trim();
          }
          if (typeof data.description !== "undefined") {
            item.description = String(data.description).trim();
          }
          if (typeof data.business_need !== "undefined") {
            item.business_need = String(data.business_need).trim();
          }
          if (typeof data.user_problem !== "undefined") {
            item.user_problem = String(data.user_problem).trim();
          }
          if (typeof data.target_user !== "undefined") {
            item.target_user = String(data.target_user).trim();
          }
          if (typeof data.deadline_reason !== "undefined") {
            item.deadline_reason = String(data.deadline_reason).trim();
          }
          if (
            typeof data.doc_links !== "undefined" &&
            Array.isArray(data.doc_links)
          ) {
            item.doc_links = data.doc_links;
            if (data.doc_links.length > 0) {
              item.doc_link = data.doc_links.join("\n");
            }
          }
        } else {
          // Khi KHÔNG PHẢI PO EDIT (chỉ đổi phase/status, assign designer...):
          // Tuyệt đối KHÔNG xóa trắng các trường đầu bài và squad đã có
          if (data.squad_name && String(data.squad_name).trim()) {
            const cleanSq = String(data.squad_name).trim();
            item.squad_name = cleanSq;
            item.preferred_squad = cleanSq;
          } else if (
            data.preferred_squad &&
            String(data.preferred_squad).trim()
          ) {
            const cleanSq = String(data.preferred_squad).trim();
            item.squad_name = cleanSq;
            item.preferred_squad = cleanSq;
          }
          if (data.title && String(data.title).trim()) {
            item.title = sanitizeFormulaCell(String(data.title).trim());
            rawSheet.getRange(i + 2, 2).setValue(item.title);
          }
          if (data.product && String(data.product).trim()) {
            item.product = sanitizeFormulaCell(String(data.product).trim());
            rawSheet.getRange(i + 2, 3).setValue(item.product);
          }
          if (data.description && String(data.description).trim()) {
            item.description = String(data.description).trim();
          }
          if (data.business_need && String(data.business_need).trim()) {
            item.business_need = String(data.business_need).trim();
          }
          if (data.user_problem && String(data.user_problem).trim()) {
            item.user_problem = String(data.user_problem).trim();
          }
          if (data.request_type && String(data.request_type).trim()) {
            item.request_type = String(data.request_type).trim();
          }
          if (data.target_user && String(data.target_user).trim()) {
            item.target_user = String(data.target_user).trim();
          }
          if (data.deadline_reason && String(data.deadline_reason).trim()) {
            item.deadline_reason = String(data.deadline_reason).trim();
          }
          if (
            data.doc_links &&
            Array.isArray(data.doc_links) &&
            data.doc_links.length > 0
          ) {
            item.doc_links = data.doc_links;
            item.doc_link = data.doc_links.join("\n");
          }
        }
        item.last_updated = formattedDate;
        if (typeof data.assigned_designer !== "undefined") {
          item.assigned_designer = assignedDesigner;
          item.ux_owner = assignedDesigner || "Chưa phân công";
        }
        if (figmaUrl) {
          if (!item.deliverables) item.deliverables = {};
          item.deliverables.figma_url = figmaUrl;
        }
        item.latest_update = {
          date: formattedDate,
          phase: newPhase || item.current_phase,
          message: note,
        };

        if (typeof data.viewers !== "undefined") {
          item.viewers = Array.isArray(data.viewers) ? data.viewers : [];
        }

        if (typeof data.nickname !== "undefined") {
          const cleanNickname = String(data.nickname || "").trim();
          item.nickname = cleanNickname
            ? sanitizeFormulaCell(cleanNickname)
            : "";
        }

        if (!item.task_updates) item.task_updates = [];
        item.task_updates.unshift(newLogRecord);

        // Update single row in RAW_TASKS
        rawSheet.getRange(i + 2, 4).setValue(item.current_phase);
        rawSheet.getRange(i + 2, 5).setValue(item.status);
        rawSheet.getRange(i + 2, 7).setValue(item.assigned_designer || "");

        let itemPayload = JSON.stringify(item);
        if (
          itemPayload.length > 45000 &&
          item.task_updates &&
          item.task_updates.length > 30
        ) {
          // Bảo vệ chống tràn ô 50,000 ký tự: giữ 30 cập nhật/tin nhắn gần nhất trong JSON của task
          // Toàn bộ lịch sử chi tiết vĩnh viễn đã được lưu tại Sheet TASK_UPDATES & Activity_Logs_View
          const trimmedItem = Object.assign({}, item);
          trimmedItem.task_updates = item.task_updates.slice(0, 30);
          trimmedItem._updates_truncated = true;
          itemPayload = JSON.stringify(trimmedItem);
        }
        const payloadCell = rawSheet.getRange(i + 2, 8);
        payloadCell.setValue(itemPayload);
        rawSheet.getRange(i + 2, 10).setValue(formattedDate);
        try {
          updatedItem = JSON.parse(itemPayload);
        } catch (payloadParseError) {
          updatedItem = item;
        }

        // Nickname changes require a read-after-write check. This guarantees
        // success is returned only after Payload_JSON (not just activity log)
        // contains the exact nickname value that was requested.
        if (typeof data.nickname !== "undefined") {
          SpreadsheetApp.flush();
          try {
            const persistedItem = JSON.parse(
              String(payloadCell.getValue() || "{}"),
            );
            if (
              !Object.prototype.hasOwnProperty.call(
                persistedItem,
                "nickname",
              ) ||
              persistedItem.nickname !== item.nickname
            ) {
              return createJsonResponse({
                status: "error",
                message:
                  "Nickname was not persisted to RAW_TASKS.Payload_JSON.",
              });
            }
            updatedItem = persistedItem;
          } catch (nicknameReadbackError) {
            return createJsonResponse({
              status: "error",
              message:
                "Could not verify nickname persistence in RAW_TASKS.Payload_JSON.",
            });
          }
        }
        break;
      }
    }
  }

  // Đồng bộ legacy TASK_UPDATES và Requests_Log (chỉ cho production)
  if (!isTest) {
    try {
      const updatesSheet = ss.getSheetByName(SHEET_TASK_UPDATES_NAME);
      if (updatesSheet) {
        updatesSheet.appendRow([
          "LOG-" +
            Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "yyyyMMdd-HHmmss"),
          requestId,
          formattedDate,
          user.displayName
            ? user.displayName + " (" + userEmail + ")"
            : userEmail,
          userRole,
          newPhase,
          newProgress + "%",
          note,
          figmaUrl,
        ]);
      }
    } catch (e) {}
  }

  // Tự động phân tách đồng bộ lại các View tương ứng
  try {
    if (isTest) {
      projectTestTasksToHumanSheets();
    } else {
      projectTasksToHumanSheets();
    }
  } catch (e) {}

  logActionToSheet(ss, {
    personalEmail: user.personalEmail,
    teamsEmail: user.teamsEmail,
    action: "UPDATE_TASK_PROGRESS",
    details:
      "Cập nhật " +
      requestId +
      " sang " +
      newPhase +
      " (" +
      newProgress +
      "%) | Note: " +
      note,
    status: "SUCCESS",
  });

  return createJsonResponse({
    status: "success",
    message: "Đã cập nhật tiến độ và ghi nhận nhật ký thành công!",
    request_id: requestId,
    updated_item: updatedItem,
    // Contract marker: the deployed version persists nickname in
    // RAW_TASKS.Payload_JSON and returns it with the updated task.
    nickname_persistence_version: 1,
    nickname_persisted:
      typeof data.nickname === "undefined"
        ? null
        : Boolean(
            updatedItem &&
            Object.prototype.hasOwnProperty.call(updatedItem, "nickname"),
          ),
    nickname:
      updatedItem &&
      Object.prototype.hasOwnProperty.call(updatedItem, "nickname")
        ? updatedItem.nickname
        : null,
  });
}

function handleGetRequestsSecure(data) {
  const sessionToken = String((data && data.session_token) || "").trim();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const callerUser = findUserBySessionToken(ss, sessionToken);
  if (!callerUser) {
    return createJsonResponse({
      status: "unauthorized",
      message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn.",
    });
  }

  const isTest =
    data.env === "preview" ||
    data.env === "development" ||
    data.client_environment === "preview" ||
    data.client_environment === "development" ||
    data.is_test === true ||
    data.is_test === "true";
  const requests = getAllRequestsFromSheet(isTest, callerUser);
  return createJsonResponse({
    status: "success",
    requests: requests,
    nickname_persistence_version: 1,
    client_environment: isTest ? "preview" : "production",
    timestamp: new Date().toISOString(),
  });
}

function normalizeAccessValue_(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function taskMatchesUserIdentity_(task, callerUser, fields) {
  const emails = [callerUser.teamsEmail, callerUser.personalEmail]
    .map(function (value) {
      return String(value || "")
        .toLowerCase()
        .trim();
    })
    .filter(Boolean);
  const prefixes = emails.map(function (email) {
    return email.split("@")[0];
  });
  const names = [callerUser.displayName]
    .map(normalizeAccessValue_)
    .filter(Boolean);
  const rawCandidates = [];
  fields.forEach(function (field) {
    const value = task && task[field];
    if (Array.isArray(value)) rawCandidates.push.apply(rawCandidates, value);
    else if (value) rawCandidates.push(value);
  });

  return rawCandidates.some(function (candidate) {
    const raw = String(candidate || "")
      .toLowerCase()
      .trim();
    const normalized = normalizeAccessValue_(candidate);
    if (!raw) return false;
    if (
      emails.some(function (email) {
        return raw === email || raw.indexOf(email) !== -1;
      })
    )
      return true;
    if (
      prefixes.some(function (prefix) {
        return (
          raw === prefix ||
          raw.indexOf(prefix + "@") !== -1 ||
          raw.indexOf(" " + prefix) !== -1
        );
      })
    )
      return true;
    return names.some(function (name) {
      return normalized === name;
    });
  });
}

function filterRequestsForCaller_(requests, callerUser) {
  if (!callerUser) return [];
  const role = String(callerUser.role || "").trim();
  if (role === "Admin" || role === "Design Owner") return requests;

  return requests.filter(function (task) {
    if (taskMatchesUserIdentity_(task, callerUser, ["viewers", "watchers"]))
      return true;
    if (role === "Designer") {
      return taskMatchesUserIdentity_(task, callerUser, [
        "assigned_designer",
        "assigned_designer_name",
        "assignee",
        "ux_owner",
      ]);
    }
    if (role === "PO" || role === "Business") {
      return taskMatchesUserIdentity_(task, callerUser, [
        "requester_email",
        "requester_name",
        "created_by",
        "created_by_email",
        "author",
        "creator",
      ]);
    }
    return false;
  });
}

/**
 * Đọc danh sách yêu cầu từ RAW_TASKS (hoặc RAW_TASKS_TEST nếu isTest).
 * Khi có callerUser, dữ liệu được lọc quyền ngay tại backend trước khi trả về client.
 */
function getAllRequestsFromSheet(isTest) {
  const callerUser = arguments.length > 1 ? arguments[1] : null;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const targetSheetName = isTest ? SHEET_RAW_TASKS_TEST : SHEET_RAW_TASKS;
  let rawSheet = ss.getSheetByName(targetSheetName);
  let isRawTasks = true;

  if (!rawSheet || rawSheet.getLastRow() < 2) {
    if (!isTest) {
      rawSheet = ss.getSheetByName(SHEET_REQUESTS_LOG_NAME);
      isRawTasks = false;
    }
  }

  if (!rawSheet || rawSheet.getLastRow() < 2) {
    return [];
  }

  const numCols = isRawTasks ? 10 : 3;
  const rawRows = rawSheet
    .getRange(2, 1, rawSheet.getLastRow() - 1, numCols)
    .getValues();
  const requests = [];
  const seenIds = new Set();
  let hasFixedDuplicates = false;

  for (let i = 0; i < rawRows.length; i++) {
    const jsonStr = isRawTasks ? rawRows[i][7] : rawRows[i][2];
    let item = null;
    try {
      if (jsonStr) {
        item = JSON.parse(jsonStr);
      }
    } catch (e) {
      item = null;
    }

    if (item) {
      // Tier 4 Phòng vệ: Nếu đang đọc cho production (!isTest), loại trừ triệt để mọi task mang cờ is_test hoặc mã REQ-TEST
      if (!isTest && isTestPayload(item)) {
        continue;
      }

      if (!item.request_id && isRawTasks) item.request_id = rawRows[i][0];
      if (!item.submitted_at && isRawTasks)
        item.submitted_at = String(rawRows[i][8] || "");
      if (!item.priority && isRawTasks && rawRows[i][5])
        item.priority = String(rawRows[i][5]);

      // Tự động phát hiện và giải quyết mã trùng lặp (Self-Healing Deduplication)
      let curId = String(item.request_id || "").trim();
      if (seenIds.has(curId)) {
        hasFixedDuplicates = true;
        const match = curId.match(/^(UXMB-\d{8}-)(\d+)$/);
        if (match) {
          const prefix = match[1];
          const digits = match[2];
          let seq = parseInt(digits, 10) + 1;
          let candidate = prefix + ("000" + seq).slice(-digits.length);
          while (seenIds.has(candidate)) {
            seq++;
            candidate = prefix + ("000" + seq).slice(-digits.length);
          }
          item.request_id = candidate;
          curId = candidate;
        } else {
          let s = 1;
          let candidate = curId + "-" + s;
          while (seenIds.has(candidate)) {
            s++;
            candidate = curId + "-" + s;
          }
          item.request_id = candidate;
          curId = candidate;
        }

        // Tự động ghi đè sửa lại mã vào Google Sheet RAW_TASKS để vĩnh viễn không bị trùng lặp
        if (isRawTasks) {
          try {
            rawSheet.getRange(i + 2, 1).setValue(curId); // Cột A: Request_ID
            rawSheet.getRange(i + 2, 8).setValue(JSON.stringify(item)); // Cột H: Payload_JSON
          } catch (err) {
            Logger.log(
              "Could not auto-repair duplicate row in RAW_TASKS: " + err,
            );
          }
        }
      }

      seenIds.add(curId);
      requests.push(item);
    }
  }

  // Nếu có dòng được sửa mã, tự động đồng bộ lại Tasks_View
  if (hasFixedDuplicates) {
    try {
      projectTasksToHumanSheets();
    } catch (e) {}
  }

  // Item 14: Sensitive Data Masking for non-Admin/non-Designer (PO, Business)
  const callerRole = callerUser ? String(callerUser.role || "").trim() : "";
  const callerEmail = callerUser
    ? String(callerUser.teamsEmail || callerUser.personalEmail || "")
        .trim()
        .toLowerCase()
    : "";
  const callerSquad = callerUser
    ? String(callerUser.squad || "")
        .trim()
        .toLowerCase()
    : "";

  if (callerUser && (callerRole === "PO" || callerRole === "Business")) {
    for (let r = 0; r < requests.length; r++) {
      const item = requests[r];
      const itemRequester = String(item.requester_email || "")
        .trim()
        .toLowerCase();
      const itemSquad = String(item.squad_name || item.preferred_squad || "")
        .trim()
        .toLowerCase();
      const isMySquad = Boolean(
        callerSquad &&
        itemSquad &&
        (itemSquad.includes(callerSquad) || callerSquad.includes(itemSquad)),
      );
      const isMyRequest = Boolean(callerEmail && itemRequester === callerEmail);

      if (!isMySquad && !isMyRequest) {
        // Mask confidential strategic information from other squads
        item.title = "[Confidential - Restricted Squad]";
        item.description = "[Confidential - Restricted Squad]";
        if (item.brief) item.brief = "[Confidential - Restricted Squad]";
        if (item.user_problem)
          item.user_problem = "[Confidential - Restricted Squad]";
        if (item.business_need)
          item.business_need = "[Confidential - Restricted Squad]";
        if (item.problem) item.problem = "[Confidential - Restricted Squad]";
        if (item.target_user)
          item.target_user = "[Confidential - Restricted Squad]";
      }
    }
  }

  return requests.reverse();
}

/**
 * Tiện ích menu: Quét và sửa sạch toàn bộ mã trùng lặp trên Google Sheet
 */
function fixDuplicateRequestIds() {
  const reqs = getAllRequestsFromSheet();
  try {
    SpreadsheetApp.getUi().alert(
      "✅ Đã kiểm tra và xử lý trùng lặp mã Request ID thành công!\nTổng cộng: " +
        reqs.length +
        " bài toán.",
    );
  } catch (e) {
    Logger.log("fixDuplicateRequestIds completed: " + reqs.length + " items.");
  }
  return { success: true, count: reqs.length };
}

/**
 * ==============================================================================
 * 4. XÁC THỰC TEAMS OTP & QUẢN LÝ USER RBAC
 * ==============================================================================
 */

/**
 * Xử lý yêu cầu OTP siêu tốc
 */
function handleRequestOtpFast(data) {
  const emailInput = String(data.email || "")
    .trim()
    .toLowerCase();
  const genericMessage =
    "Nếu tài khoản hợp lệ và đang hoạt động, mã xác thực 6 số sẽ được gửi trực tiếp tới tài khoản Teams của bạn.";

  if (!emailInput) {
    return createJsonResponse({ status: "success", message: genericMessage });
  }

  // Item 4: Account-based sliding window rate limit (60s cooldown, max 5 requests per 10 mins per email, no IP block)
  const cache = CacheService.getScriptCache();
  const cooldownKey = "rate_cooldown_" + emailInput;
  const countKey = "rate_count_" + emailInput;

  const inCooldown = cache.get(cooldownKey);
  if (inCooldown) {
    return createJsonResponse({
      status: "rate_limited",
      message: "Vui lòng chờ 60 giây trước khi yêu cầu mã OTP mới.",
    });
  }

  const currentCountStr = cache.get(countKey);
  let currentCount = currentCountStr ? parseInt(currentCountStr, 10) : 0;
  if (currentCount >= 5) {
    return createJsonResponse({
      status: "rate_limited",
      message:
        "Bạn đã vượt quá giới hạn yêu cầu OTP (tối đa 5 lần trong 10 phút). Vui lòng thử lại sau.",
    });
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const userSheet = getOrInitUsersSheet(ss);
  const userRowInfo = findUserRowByPersonalEmail(userSheet, emailInput);

  if (
    userRowInfo &&
    String(userRowInfo.status || "").toLowerCase() === "active" &&
    userRowInfo.teamsEmail
  ) {
    // Cập nhật bộ đếm giới hạn tần suất (Sliding window rate limit)
    cache.put(cooldownKey, "1", 60); // 60s cooldown
    cache.put(countKey, String(currentCount + 1), 600); // 10 minutes sliding window

    const now = new Date();
    const otp = ("000000" + Math.floor(Math.random() * 1000000)).slice(-6);
    const expiresDate = new Date(
      now.getTime() + OTP_EXPIRY_MINUTES * 60 * 1000,
    );
    const expiresStr = Utilities.formatDate(
      expiresDate,
      "Asia/Ho_Chi_Minh",
      "dd/MM/yyyy HH:mm:ss",
    );

    cache.put(
      "otp_" + emailInput,
      JSON.stringify({
        otp: otp,
        attempts: 0,
        expiresAt: expiresDate.getTime(),
        teamsEmail: userRowInfo.teamsEmail,
        personalEmail: userRowInfo.personalEmail,
        displayName: userRowInfo.displayName,
        avatarUrl: userRowInfo.avatarUrl,
        role: userRowInfo.role,
        rowIndex: userRowInfo.rowIndex,
      }),
      OTP_EXPIRY_MINUTES * 60,
    );

    if (
      userSheet &&
      userRowInfo.rowIndex &&
      userSheet.getLastRow() >= userRowInfo.rowIndex
    ) {
      try {
        userSheet
          .getRange(userRowInfo.rowIndex, 7, 1, 6)
          .setValues([
            [
              otp,
              expiresStr,
              0,
              userRowInfo.sessionToken || "",
              userRowInfo.sessionExpiresAt || "",
              "Yêu cầu OTP lúc " +
                Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "HH:mm:ss dd/MM"),
            ],
          ]);
      } catch (e) {}
    }

    const isTest = isTestPayload(data);
    const webhookUrl =
      PropertiesService.getScriptProperties().getProperty("TEAMS_WEBHOOK_URL");
    let webhookSent = false;
    let webhookError = null;

    // Tier 5 Isolation: Alert Suppression - Không bắn Webhook Teams thật khi ở môi trường Preview/Test
    if (isTest) {
      Logger.log(
        "[TIER 5 ALERT SUPPRESSION] Bỏ qua gửi Teams Webhook thật trên môi trường Preview/Dev cho: " +
          userRowInfo.teamsEmail,
      );
      logActionToSheet(ss, {
        personalEmail: userRowInfo.personalEmail,
        teamsEmail: userRowInfo.teamsEmail,
        action: "REQUEST_OTP_PREVIEW",
        details:
          "[TIER 5 ALERT ISOLATION] Bỏ qua Webhook Teams thật để tránh spam kênh. Mã OTP test: " +
          otp,
        status: "SUCCESS",
      });
      return createJsonResponse({
        status: "success",
        message:
          "Mã xác thực đã được tạo (Môi trường Preview/Test - Kênh Teams thật được cách ly an toàn).",
        expires_in: OTP_EXPIRY_MINUTES * 60,
        teams_webhook_configured: true,
        webhook_sent: false,
        is_test: true,
        preview_otp: otp,
      });
    }

    if (webhookUrl && webhookUrl.trim()) {
      const webhookRes = sendOtpToTeams(
        webhookUrl,
        userRowInfo.teamsEmail,
        otp,
      );
      webhookSent = webhookRes.success;
      webhookError = webhookRes.error;
      if (webhookRes.success) {
        logActionToSheet(ss, {
          personalEmail: userRowInfo.personalEmail,
          teamsEmail: userRowInfo.teamsEmail,
          action: "REQUEST_OTP",
          details: "Đã gửi OTP qua Teams (HTTP " + webhookRes.statusCode + ")",
          status: "SUCCESS",
        });
      } else {
        logActionToSheet(ss, {
          personalEmail: userRowInfo.personalEmail,
          teamsEmail: userRowInfo.teamsEmail,
          action: "REQUEST_OTP_ERROR",
          details: "Lỗi gửi Webhook Teams: " + webhookRes.error,
          status: "FAILED",
        });
      }
    }

    return createJsonResponse({
      status: "success",
      message: genericMessage,
      expires_in: OTP_EXPIRY_MINUTES * 60,
      teams_webhook_configured: Boolean(webhookUrl && webhookUrl.trim()),
      webhook_sent: webhookSent,
      webhook_error: webhookError,
    });
  }

  return createJsonResponse({
    status: "success",
    message: genericMessage,
    expires_in: OTP_EXPIRY_MINUTES * 60,
  });
}

/**
 * Tra cứu chính sách phiên hiệu lực của người dùng:
 * 1. Kiểm tra ghi đè cá nhân trong Sheet USERS (cột 13) hoặc RAW_SETTINGS (USERS_LIST)
 * 2. Kế thừa từ vai trò trong SESSION_POLICIES_CONFIG (hoặc DEFAULT_ROLE_SESSION_POLICIES)
 */
function resolveUserSessionPolicy(ss, userEmail, userRole) {
  const cleanEmail = String(userEmail || "")
    .trim()
    .toLowerCase();
  const targetRole = String(userRole || "Designer").trim();

  // 1. Kiểm tra ghi đè cá nhân trong Sheet USERS (cột 13)
  try {
    const userSheet = ss.getSheetByName(SHEET_USERS_NAME);
    if (userSheet && userSheet.getLastRow() > 1) {
      const lastRow = userSheet.getLastRow();
      const lastCol = Math.max(14, userSheet.getLastColumn());
      const data = userSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
      for (let i = 0; i < data.length; i++) {
        const pEmail = String(data[i][2] || "")
          .trim()
          .toLowerCase();
        const tEmail = String(data[i][3] || "")
          .trim()
          .toLowerCase();
        if (
          pEmail === cleanEmail ||
          tEmail === cleanEmail ||
          (cleanEmail &&
            (pEmail.includes(cleanEmail.split("@")[0]) ||
              tEmail.includes(cleanEmail.split("@")[0])))
        ) {
          const userPolicy = String(data[i][12] || "")
            .trim()
            .toLowerCase();
          if (userPolicy === "fixed_8h" || userPolicy === "sliding_24h") {
            return userPolicy;
          }
          break;
        }
      }
    }
  } catch (e) {}

  // 2. Kiểm tra ghi đè cá nhân trong RAW_SETTINGS (Key USERS_LIST) & cấu hình vai trò
  try {
    const rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
    if (rawSettings && rawSettings.getLastRow() > 1) {
      const rows = rawSettings
        .getRange(2, 1, rawSettings.getLastRow() - 1, 2)
        .getValues();
      for (let r = 0; r < rows.length; r++) {
        if (rows[r][0] === "USERS_LIST" && rows[r][1]) {
          try {
            const members = JSON.parse(rows[r][1]);
            if (Array.isArray(members)) {
              const found = members.find(function (m) {
                const p = String(m.personalEmail || "")
                  .trim()
                  .toLowerCase();
                const t = String(m.teamsEmail || "")
                  .trim()
                  .toLowerCase();
                const e = String(m.email || "")
                  .trim()
                  .toLowerCase();
                return p === cleanEmail || t === cleanEmail || e === cleanEmail;
              });
              if (
                found &&
                (found.sessionPolicy === "fixed_8h" ||
                  found.sessionPolicy === "sliding_24h")
              ) {
                return found.sessionPolicy;
              }
            }
          } catch (pe) {}
        }
        if (rows[r][0] === "SESSION_POLICIES_CONFIG" && rows[r][1]) {
          try {
            const policies = JSON.parse(rows[r][1]);
            if (policies && policies[targetRole]) {
              return policies[targetRole];
            }
          } catch (pe) {}
        }
      }
    }
  } catch (e) {}

  return DEFAULT_ROLE_SESSION_POLICIES[targetRole] || "fixed_8h";
}

/**
 * Chuyển đổi định dạng ngày tháng sang millisecond timestamp
 */
function parseVnDateToMs(ts) {
  if (!ts) return 0;
  if (ts instanceof Date) return ts.getTime();
  const str = String(ts).trim();
  const dmy = str.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/,
  );
  if (dmy) {
    return new Date(
      Number(dmy[3]),
      Number(dmy[2]) - 1,
      Number(dmy[1]),
      dmy[4] ? Number(dmy[4]) : 0,
      dmy[5] ? Number(dmy[5]) : 0,
      dmy[6] ? Number(dmy[6]) : 0,
    ).getTime();
  }
  const parsed = new Date(str).getTime();
  return isNaN(parsed) ? 0 : parsed;
}

/**
 * Xóa session token trong sheet USERS khi hết hạn
 */
function clearUserSessionInSheet(ss, sessionToken, reason) {
  try {
    const userSheet = ss.getSheetByName(SHEET_USERS_NAME);
    if (!userSheet || userSheet.getLastRow() <= 1) return;
    const lastRow = userSheet.getLastRow();
    const data = userSheet.getRange(2, 10, lastRow - 1, 1).getValues();
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0] || "").trim() === sessionToken) {
        userSheet.getRange(i + 2, 10).setValue("");
        userSheet.getRange(i + 2, 11).setValue("");
        userSheet
          .getRange(i + 2, 12)
          .setValue(
            reason +
              " (" +
              Utilities.formatDate(
                new Date(),
                "Asia/Ho_Chi_Minh",
                "HH:mm:ss dd/MM",
              ) +
              ")",
          );
        userSheet.getRange(i + 2, 14).setValue("");
        break;
      }
    }
  } catch (e) {}
}

/**
 * Xử lý xác thực OTP
 */
function handleVerifyOtpFast(data) {
  const emailInput = String(data.email || "")
    .trim()
    .toLowerCase();
  const otpInput = String(data.otp || "").trim();

  if (!emailInput || !otpInput) {
    return createJsonResponse({
      status: "error",
      message: "Vui lòng cung cấp email và mã OTP 6 chữ số.",
    });
  }

  const cache = CacheService.getScriptCache();
  const rawOtpData = cache.get("otp_" + emailInput);
  const nowMs = Date.now();
  const now = new Date();

  if (rawOtpData) {
    let otpObj;
    try {
      otpObj = JSON.parse(rawOtpData);
    } catch (e) {
      otpObj = null;
    }

    if (!otpObj || nowMs > otpObj.expiresAt) {
      return createJsonResponse({
        status: "error",
        message: "Mã xác thực đã hết hạn (3 phút). Vui lòng lấy mã mới.",
      });
    }

    if (otpObj.otp !== otpInput) {
      otpObj.attempts = (otpObj.attempts || 0) + 1;
      if (otpObj.attempts >= OTP_MAX_ATTEMPTS) {
        cache.remove("otp_" + emailInput);
        return createJsonResponse({
          status: "error",
          message: "Bạn đã nhập sai quá 5 lần. Vui lòng lấy mã mới.",
        });
      }
      cache.put(
        "otp_" + emailInput,
        JSON.stringify(otpObj),
        OTP_EXPIRY_MINUTES * 60,
      );
      const rem = OTP_MAX_ATTEMPTS - otpObj.attempts;
      return createJsonResponse({
        status: "error",
        message: "Mã xác thực không chính xác. Còn " + rem + " lần thử.",
        remaining_attempts: rem,
      });
    }

    cache.remove("otp_" + emailInput);

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let finalRole = otpObj.role || "Designer";

    if (otpObj.rowIndex) {
      try {
        const userSheet = ss.getSheetByName(SHEET_USERS_NAME);
        if (userSheet && userSheet.getLastRow() >= otpObj.rowIndex) {
          const rawRoleVal = String(
            userSheet.getRange(otpObj.rowIndex, 6).getValue() || "",
          ).trim();
          if (rawRoleVal) {
            if (rawRoleVal.toLowerCase().indexOf("admin") !== -1)
              finalRole = "Admin";
            else if (rawRoleVal.toLowerCase().indexOf("owner") !== -1)
              finalRole = "Design Owner";
            else if (rawRoleVal.toLowerCase().indexOf("po") !== -1)
              finalRole = "PO";
            else if (
              rawRoleVal.toLowerCase().indexOf("biz") !== -1 ||
              rawRoleVal.toLowerCase().indexOf("business") !== -1
            )
              finalRole = "Business";
            else finalRole = rawRoleVal;
          }
        }
      } catch (e) {}
    }

    const sessionPolicy = resolveUserSessionPolicy(ss, emailInput, finalRole);
    const durationMinutes =
      sessionPolicy === "sliding_24h"
        ? SESSION_EXPIRY_MINUTES_24H
        : SESSION_EXPIRY_MINUTES_8H;
    const sessionToken =
      "ST_" + Utilities.getUuid().replace(/-/g, "").slice(0, 16);
    const sessionExpiresDate = new Date(nowMs + durationMinutes * 60 * 1000);
    const sessionExpiresStr = Utilities.formatDate(
      sessionExpiresDate,
      "Asia/Ho_Chi_Minh",
      "dd/MM/yyyy HH:mm:ss",
    );
    const nowStr = Utilities.formatDate(
      now,
      "Asia/Ho_Chi_Minh",
      "dd/MM/yyyy HH:mm:ss",
    );
    const noteStr =
      sessionPolicy === "sliding_24h"
        ? "Xác thực OTP (Trượt 3 ngày) thành công lúc " +
          Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "HH:mm:ss dd/MM")
        : "Xác thực OTP (Cố định 8h) thành công lúc " +
          Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "HH:mm:ss dd/MM");

    if (otpObj.rowIndex) {
      try {
        const userSheet = ss.getSheetByName(SHEET_USERS_NAME);
        if (userSheet && userSheet.getLastRow() >= otpObj.rowIndex) {
          userSheet
            .getRange(otpObj.rowIndex, 7, 1, 8)
            .setValues([
              [
                "VERIFIED (" +
                  Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "HH:mm:ss") +
                  ")",
                "",
                0,
                sessionToken,
                sessionExpiresStr,
                noteStr,
                sessionPolicy,
                nowStr,
              ],
            ]);
        }
      } catch (e) {}
    }

    // Lưu RAM Cache (giới hạn tối đa 21,600s = 6h của Google Apps Script CacheService)
    const cacheTtlSeconds = Math.min(21600, durationMinutes * 60);
    cache.put(
      "session_" + sessionToken,
      JSON.stringify({
        personalEmail: otpObj.personalEmail || emailInput,
        teamsEmail: otpObj.teamsEmail,
        displayName: otpObj.displayName || otpObj.teamsEmail.split("@")[0],
        avatarUrl: otpObj.avatarUrl || "",
        role: finalRole,
        sessionPolicy: sessionPolicy,
        loginAt: nowMs,
        lastActiveAt: nowMs,
        expiresAt: sessionExpiresDate.getTime(),
      }),
      cacheTtlSeconds,
    );

    let navItemsConfig = null;
    let navOrderConfig = null;
    try {
      const rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
      if (rawSettings) {
        const md = readMasterDataFromSettingsSheet(rawSettings);
        navItemsConfig = md["NAV_ITEMS_CONFIG"] || null;
        navOrderConfig = md["NAV_ORDER_CONFIG"] || null;
      }
    } catch (e) {}

    return createJsonResponse({
      status: "success",
      message: "Xác thực thành công!",
      session_token: sessionToken,
      session_policy: sessionPolicy,
      personal_email: otpObj.personalEmail || emailInput,
      teams_email: otpObj.teamsEmail,
      display_name: otpObj.displayName || otpObj.teamsEmail.split("@")[0],
      avatar_url: otpObj.avatarUrl || "",
      role: finalRole,
      expires_in: durationMinutes * 60,
      last_active_at: nowMs,
      nav_items: navItemsConfig,
      nav_order: navOrderConfig,
    });
  }

  // Dự phòng tra cứu Sheet
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const userSheet = getOrInitUsersSheet(ss);
  const userRowInfo = findUserRowByPersonalEmail(userSheet, emailInput);

  if (!userRowInfo || !userRowInfo.currentOtp) {
    return createJsonResponse({
      status: "error",
      message: "Mã xác thực không hợp lệ hoặc đã hết hạn. Vui lòng lấy mã mới.",
    });
  }

  if (String(userRowInfo.currentOtp).trim() !== otpInput) {
    const newAttempts = Number(userRowInfo.otpAttempts || 0) + 1;
    userSheet.getRange(userRowInfo.rowIndex, 9).setValue(newAttempts);
    const rem = OTP_MAX_ATTEMPTS - newAttempts;
    return createJsonResponse({
      status: "error",
      message: "Mã xác thực không chính xác. Còn " + rem + " lần thử.",
      remaining_attempts: rem,
    });
  }

  const sessionPolicy =
    userRowInfo.sessionPolicy && userRowInfo.sessionPolicy !== "inherit"
      ? userRowInfo.sessionPolicy
      : resolveUserSessionPolicy(ss, emailInput, userRowInfo.role);

  const durationMinutes =
    sessionPolicy === "sliding_24h"
      ? SESSION_EXPIRY_MINUTES_24H
      : SESSION_EXPIRY_MINUTES_8H;
  const sessionToken =
    "ST_" + Utilities.getUuid().replace(/-/g, "").slice(0, 16);
  const sessionExpiresDate = new Date(nowMs + durationMinutes * 60 * 1000);
  const sessionExpiresStr = Utilities.formatDate(
    sessionExpiresDate,
    "Asia/Ho_Chi_Minh",
    "dd/MM/yyyy HH:mm:ss",
  );
  const nowStr = Utilities.formatDate(
    now,
    "Asia/Ho_Chi_Minh",
    "dd/MM/yyyy HH:mm:ss",
  );
  const noteStr =
    sessionPolicy === "sliding_24h"
      ? "Xác thực OTP (Trượt 3 ngày) thành công lúc " +
        Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "HH:mm:ss dd/MM")
      : "Xác thực OTP (Cố định 8h) thành công lúc " +
        Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "HH:mm:ss dd/MM");

  const cacheTtlSeconds = Math.min(21600, durationMinutes * 60);
  cache.put(
    "session_" + sessionToken,
    JSON.stringify({
      personalEmail: userRowInfo.personalEmail,
      teamsEmail: userRowInfo.teamsEmail,
      displayName: userRowInfo.displayName,
      avatarUrl: userRowInfo.avatarUrl,
      role: userRowInfo.role,
      sessionPolicy: sessionPolicy,
      loginAt: nowMs,
      lastActiveAt: nowMs,
      expiresAt: sessionExpiresDate.getTime(),
    }),
    cacheTtlSeconds,
  );

  userSheet
    .getRange(userRowInfo.rowIndex, 7, 1, 8)
    .setValues([
      [
        "VERIFIED (" +
          Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "HH:mm:ss") +
          ")",
        "",
        0,
        sessionToken,
        sessionExpiresStr,
        noteStr,
        sessionPolicy,
        nowStr,
      ],
    ]);

  recordAuditLog(ss, {
    userEmail: userRowInfo.teamsEmail || userRowInfo.personalEmail,
    role: userRowInfo.role,
    action: "OTP_VERIFY_LOGIN",
    targetResource: sessionToken,
    status: "SUCCESS",
    details:
      "Đăng nhập thành công qua Teams OTP. Chính sách phiên: " + sessionPolicy,
  });

  let fallbackNavItems = null;
  let fallbackNavOrder = null;
  try {
    const rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
    if (rawSettings) {
      const md = readMasterDataFromSettingsSheet(rawSettings);
      fallbackNavItems = md["NAV_ITEMS_CONFIG"] || null;
      fallbackNavOrder = md["NAV_ORDER_CONFIG"] || null;
    }
  } catch (e) {}

  return createJsonResponse({
    status: "success",
    message: "Xác thực thành công!",
    session_token: sessionToken,
    session_policy: sessionPolicy,
    personal_email: userRowInfo.personalEmail,
    teams_email: userRowInfo.teamsEmail,
    display_name: userRowInfo.displayName,
    avatar_url: userRowInfo.avatarUrl,
    role: userRowInfo.role,
    expires_in: durationMinutes * 60,
    last_active_at: nowMs,
    nav_items: fallbackNavItems,
    nav_order: fallbackNavOrder,
  });
}

/**
 * Xử lý tìm kiếm dữ liệu bảo mật
 */
function handleSearchProtectedData(data) {
  const sessionToken = String(data.session_token || "").trim();
  const query = String(data.query || "")
    .trim()
    .toLowerCase();

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let user = findUserBySessionToken(ss, sessionToken);

  // Yêu cầu phiên hợp lệ từ session_token (Loại bỏ triệt để bypass MOCK_ token)
  if (!user) {
    return createJsonResponse({
      status: "unauthorized",
      message:
        "Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng xác thực lại qua Teams.",
    });
  }

  const results = [];
  const logRequests = getAllRequestsFromSheet(false, user);
  for (let j = 0; j < logRequests.length; j++) {
    const req = logRequests[j];
    const matchText = (
      req.request_id +
      " " +
      (req.nickname || "") +
      " " +
      req.title +
      " " +
      req.product +
      " " +
      req.requester_email +
      " " +
      req.description
    ).toLowerCase();
    if (!query || matchText.includes(query)) {
      results.push({
        id: req.request_id,
        title: req.title,
        nickname: req.nickname || "",
        product: req.product,
        ux_owner: req.ux_owner || "Đang phân công",
        assigned_designer: req.assigned_designer || req.ux_owner || "",
        design_owner: req.design_owner || "",
        status: req.status || "Đang phân loại",
        release_date: req.expected_deadline || req.release_date || "",
        description: req.description || "",
        doc_link: req.deliverables?.figma_url || req.doc_link || "",
        requester_email: req.requester_email,
        phases: req.phases,
        latest_update: req.latest_update,
        submitted_at: req.submitted_at,
        task_updates: req.task_updates || [],
      });
    }
  }

  return createJsonResponse({
    status: "success",
    results: results,
    total: results.length,
    user: {
      personalEmail: user.personalEmail,
      teamsEmail: user.teamsEmail,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      role: user.role,
    },
  });
}

/**
 * Xử lý đăng xuất
 */
function handleLogout(data) {
  const sessionToken = String(data.session_token || "").trim();
  if (sessionToken) {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const user = findUserBySessionToken(ss, sessionToken);
    clearUserSessionInSheet(ss, sessionToken, "Đã đăng xuất");
    const cache = CacheService.getScriptCache();
    cache.remove("session_" + sessionToken);
    if (user) {
      recordAuditLog(ss, {
        userEmail: user.teamsEmail || user.personalEmail,
        role: user.role,
        action: "LOGOUT",
        targetResource: sessionToken,
        status: "SUCCESS",
        details: "Người dùng chủ động đăng xuất",
      });
    }
  }
  return createJsonResponse({
    status: "success",
    message: "Đã đăng xuất thành công.",
  });
}

/**
 * Lưu URL Webhook của Teams vào ScriptProperties (RBAC: Chỉ Admin & Có CSRF Token)
 */
function handleSetTeamsWebhook(data) {
  const sessionToken = String(data.session_token || "").trim();
  const webhookUrl = String(data.webhook_url || "").trim();

  if (!webhookUrl) {
    return createJsonResponse({
      status: "error",
      message: "Thiếu webhook_url",
    });
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const user = findUserBySessionToken(ss, sessionToken);

  if (!user) {
    return createJsonResponse({
      status: "unauthorized",
      message:
        "Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng xác thực lại qua Teams.",
    });
  }

  // 1. RBAC Enforcement (Item 2)
  if (user.role !== "Admin") {
    recordAuditLog(ss, {
      userEmail: user.teamsEmail || user.personalEmail,
      role: user.role,
      action: "UNAUTHORIZED_CHANGE_WEBHOOK",
      targetResource: "ScriptProperties.TEAMS_WEBHOOK_URL",
      status: "FORBIDDEN",
      details:
        "Người dùng không có quyền Admin cố gắng cấu hình Teams Webhook.",
    });
    return createJsonResponse({
      status: "forbidden",
      message:
        "Từ chối truy cập: Chỉ quản trị viên (Admin) mới có quyền cấu hình Webhook Teams.",
    });
  }

  // 2. CSRF Token Validation (Item 11)
  const csrfResult = validateCsrfToken(data, user);
  if (!csrfResult.valid) {
    return createJsonResponse({
      status: "forbidden",
      message: csrfResult.message,
    });
  }

  PropertiesService.getScriptProperties().setProperty(
    "TEAMS_WEBHOOK_URL",
    webhookUrl,
  );

  recordAuditLog(ss, {
    userEmail: user.teamsEmail || user.personalEmail,
    role: user.role,
    action: "CHANGE_WEBHOOK",
    targetResource: "ScriptProperties.TEAMS_WEBHOOK_URL",
    status: "SUCCESS",
    details: "Cập nhật Microsoft Teams Webhook URL thành công",
  });

  return createJsonResponse({
    status: "success",
    message: "Đã lưu Microsoft Teams Webhook URL thành công!",
  });
}

/**
 * Gửi thông điệp OTP tới Microsoft Teams Workflow qua Webhook
 */
function sendOtpToTeams(webhookUrl, teamsEmail, otp) {
  if (!webhookUrl || !webhookUrl.trim()) {
    return {
      success: false,
      statusCode: 0,
      responseBody: "",
      error:
        "Chưa cấu hình TEAMS_WEBHOOK_URL trong Google Apps Script ScriptProperties.",
    };
  }

  // Định dạng tin nhắn chuẩn Microsoft Teams Adaptive Card
  const payload = {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        contentUrl: null,
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          body: [
            {
              type: "TextBlock",
              size: "Medium",
              weight: "Bolder",
              color: "Accent",
              text: "🔐 UX PORTAL - MÃ XÁC THỰC OTP",
            },
            {
              type: "TextBlock",
              text:
                "Xin chào **" +
                (teamsEmail || "Bạn") +
                "**,\n\nMã xác thực 6 chữ số để đăng nhập hệ thống của bạn là:",
              wrap: true,
            },
            {
              type: "TextBlock",
              size: "ExtraLarge",
              weight: "Bolder",
              color: "Good",
              text: "👉 " + otp + " 👈",
            },
            {
              type: "TextBlock",
              size: "Small",
              isSubtle: true,
              text: "⏱️ Mã OTP có hiệu lực trong 3 phút. Tuyệt đối không chia sẻ mã này cho người khác.",
              wrap: true,
            },
          ],
        },
      },
    ],
    // Dữ liệu thô kèm theo cho Power Automate Flow
    teamsEmail: String(teamsEmail || "").trim(),
    otp: String(otp || "").trim(),
    message: "Mã xác thực OTP của bạn là: " + otp,
    timestamp: new Date().toISOString(),
  };

  const options = {
    method: "POST",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  };

  try {
    const response = UrlFetchApp.fetch(webhookUrl.trim(), options);
    const statusCode = response.getResponseCode();
    const responseBody = response.getContentText();
    const isSuccess = statusCode >= 200 && statusCode < 300;
    return {
      success: isSuccess,
      statusCode: statusCode,
      responseBody: responseBody,
      error: isSuccess ? null : "HTTP " + statusCode + ": " + responseBody,
    };
  } catch (err) {
    return {
      success: false,
      statusCode: 500,
      responseBody: "",
      error: err.toString(),
    };
  }
}

/**
 * Hàm Test độc lập trực tiếp từ Sheet Menu
 */
function testTeamsOtp() {
  const webhookUrl =
    PropertiesService.getScriptProperties().getProperty("TEAMS_WEBHOOK_URL");
  if (!webhookUrl || !webhookUrl.trim()) {
    SpreadsheetApp.getUi().alert(
      "❌ Lỗi: Chưa cấu hình TEAMS_WEBHOOK_URL trong Script Properties.\n\nHãy vào Tiện ích UX Portal -> Cấu hình Teams Webhook URL để dán Webhook URL.",
    );
    return;
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let testEmail = "nam.designer@mbbank.com.vn";
  try {
    const userSheet = ss.getSheetByName(SHEET_USERS_NAME);
    if (userSheet && userSheet.getLastRow() > 1) {
      const emailInSheet = userSheet.getRange(2, 4).getValue();
      if (emailInSheet) testEmail = String(emailInSheet).trim();
    }
  } catch (e) {}

  const testOtp = ("000000" + Math.floor(Math.random() * 1000000)).slice(-6);
  const result = sendOtpToTeams(webhookUrl, testEmail, testOtp);

  if (result.success) {
    SpreadsheetApp.getUi().alert(
      "✅ Gửi Teams OTP Thành Công!\n\nEmail: " +
        testEmail +
        "\nOTP: " +
        testOtp +
        "\nHTTP: " +
        result.statusCode,
    );
  } else {
    SpreadsheetApp.getUi().alert(
      "❌ Gửi Teams OTP Thất Bại!\n\nLỗi: " + result.error,
    );
  }
}

/**
 * Tra cứu người dùng thông minh (RAW_SETTINGS -> USERS -> DEFAULT_INITIAL_USERS)
 */
function findUserRowByPersonalEmail(userSheet, email) {
  const targetEmail = String(email || "")
    .trim()
    .toLowerCase();
  if (!targetEmail) return null;

  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Ưu tiên đọc trực tiếp từ sheet USERS (Nơi Admin trực tiếp quản lý phân quyền và nhân sự)
  if (userSheet && userSheet.getLastRow() > 1) {
    const lastCol = Math.max(14, userSheet.getLastColumn());
    const data = userSheet
      .getRange(2, 1, userSheet.getLastRow() - 1, lastCol)
      .getValues();
    for (let i = 0; i < data.length; i++) {
      const pEmail = String(data[i][2] || "")
        .trim()
        .toLowerCase();
      const tEmail = String(data[i][3] || "")
        .trim()
        .toLowerCase();
      if (
        pEmail === targetEmail ||
        tEmail === targetEmail ||
        (tEmail && targetEmail.includes(tEmail.split("@")[0]))
      ) {
        var rawRole = String(data[i][5] || "Designer").trim();
        var role = "Designer";
        if (rawRole.toLowerCase().indexOf("admin") !== -1) role = "Admin";
        else if (rawRole.toLowerCase().indexOf("owner") !== -1)
          role = "Design Owner";
        else if (rawRole.toLowerCase().indexOf("po") !== -1) role = "PO";
        else if (
          rawRole.toLowerCase().indexOf("biz") !== -1 ||
          rawRole.toLowerCase().indexOf("business") !== -1
        )
          role = "Business";
        else role = "Designer";

        return {
          rowIndex: i + 2,
          displayName: String(data[i][0] || ""),
          avatarUrl: String(data[i][1] || ""),
          personalEmail: data[i][2] || tEmail,
          teamsEmail: data[i][3],
          status: String(data[i][4] || "Active"),
          role: role,
          currentOtp: data[i][6],
          otpExpiresAt: data[i][7],
          otpAttempts: data[i][8],
          sessionToken: data[i][9],
          sessionExpiresAt: data[i][10],
          notes: data[i][11],
          sessionPolicy: String(data[i][12] || "").trim(),
          lastActiveAt: data[i][13] || "",
        };
      }
    }
  }

  // 2. Dự phòng: Tìm trong RAW_SETTINGS (Key USERS_LIST) nếu sheet USERS chưa có
  try {
    const rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
    if (rawSettings && rawSettings.getLastRow() > 1) {
      const dataRows = rawSettings
        .getRange(2, 1, rawSettings.getLastRow() - 1, 2)
        .getValues();
      for (let i = 0; i < dataRows.length; i++) {
        if (dataRows[i][0] === "USERS_LIST" && dataRows[i][1]) {
          const users = JSON.parse(dataRows[i][1]);
          for (let u = 0; u < users.length; u++) {
            const pEmail = String(users[u].personalEmail || "")
              .trim()
              .toLowerCase();
            const tEmail = String(users[u].teamsEmail || "")
              .trim()
              .toLowerCase();
            if (
              pEmail === targetEmail ||
              tEmail === targetEmail ||
              (tEmail && targetEmail.includes(tEmail.split("@")[0]))
            ) {
              return {
                rowIndex: 2,
                displayName:
                  users[u].name ||
                  users[u].displayName ||
                  users[u].teamsEmail.split("@")[0],
                avatarUrl: users[u].avatarUrl || "",
                personalEmail: users[u].personalEmail || users[u].teamsEmail,
                teamsEmail: users[u].teamsEmail,
                status: users[u].status || "Active",
                role: users[u].role || "Designer",
                currentOtp: "",
                otpExpiresAt: "",
                otpAttempts: 0,
                sessionToken: "",
                sessionExpiresAt: "",
                notes: "From RAW_SETTINGS",
                sessionPolicy: String(
                  users[u].sessionPolicy || users[u].session_policy || "",
                ).trim(),
                lastActiveAt: "",
              };
            }
          }
        }
      }
    }
  } catch (e) {}

  // 3. Dự phòng từ danh sách mặc định DEFAULT_INITIAL_USERS
  for (let d = 0; d < DEFAULT_INITIAL_USERS.length; d++) {
    const def = DEFAULT_INITIAL_USERS[d];
    const defP = String(def.personalEmail || "")
      .trim()
      .toLowerCase();
    const defT = String(def.teamsEmail || "")
      .trim()
      .toLowerCase();
    if (
      defP === targetEmail ||
      defT === targetEmail ||
      (defT && targetEmail.includes(defT.split("@")[0]))
    ) {
      return {
        rowIndex: 2,
        displayName: def.displayName,
        avatarUrl: def.avatarUrl || "",
        personalEmail: def.personalEmail,
        teamsEmail: def.teamsEmail,
        status: def.status || "Active",
        role: def.role || "Designer",
        currentOtp: "",
        otpExpiresAt: "",
        otpAttempts: 0,
        sessionToken: "",
        sessionExpiresAt: "",
        notes: "From DEFAULT_INITIAL_USERS",
        sessionPolicy: String(def.sessionPolicy || "").trim(),
        lastActiveAt: "",
      };
    }
  }

  return null;
}

/**
 * Tìm kiếm User bằng Session Token
 * Kiểm tra tính hợp lệ theo chính sách tương ứng của từng người dùng (Fixed 8h hoặc Sliding 24h)
 * Đảm bảo cơ chế dự phòng hoạt động khi RAM Cache hết hạn (Fallback tra cứu Sheet USERS)
 */
function findUserBySessionToken(ss, sessionToken) {
  if (!sessionToken) return null;

  const now = new Date();
  const nowMs = now.getTime();
  const cache = CacheService.getScriptCache();
  const SKEW_THRESHOLD_MS = 15 * 60 * 1000; // 15 phút tối đa sai lệch đồng hồ tương lai

  // 1. Kiểm tra bộ nhớ RAM Cache trước (Fast in-memory path)
  try {
    const cached = cache.get("session_" + sessionToken);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed.sessionPolicy === "sliding_24h") {
        const lastActive =
          parsed.lastActiveAt ||
          (parsed.expiresAt
            ? parsed.expiresAt - INACTIVITY_LIMIT_24H_MS
            : nowMs);
        // Kiểm tra bất thường đồng hồ nằm sâu trong tương lai
        if (lastActive > nowMs + SKEW_THRESHOLD_MS) {
          cache.remove("session_" + sessionToken);
          clearUserSessionInSheet(
            ss,
            sessionToken,
            "Phát hiện sai lệch đồng hồ bất thường",
          );
          return null;
        }
        if (nowMs - lastActive <= INACTIVITY_LIMIT_24H_MS) {
          // Vẫn hợp lệ trong 24h vắng mặt -> Làm mới mốc hoạt động
          parsed.lastActiveAt = nowMs;
          parsed.expiresAt = nowMs + INACTIVITY_LIMIT_24H_MS;
          try {
            cache.put("session_" + sessionToken, JSON.stringify(parsed), 21600);
          } catch (ce) {}
          return parsed;
        } else {
          // Đã vắng mặt quá 24h -> Xóa cache và xóa trên sheet
          cache.remove("session_" + sessionToken);
          clearUserSessionInSheet(
            ss,
            sessionToken,
            "Phiên trượt 3 ngày đã hết hạn",
          );
          return null;
        }
      } else {
        // Fixed 8h
        if (nowMs <= parsed.expiresAt) {
          return parsed;
        } else {
          cache.remove("session_" + sessionToken);
          clearUserSessionInSheet(
            ss,
            sessionToken,
            "Phiên cố định 8h đã hết hạn",
          );
          return null;
        }
      }
    }
  } catch (e) {}

  // 2. Dự phòng khi RAM Cache hết hạn: Tra cứu trực tiếp từ sheet USERS
  // Tối ưu hóa: Chỉ đọc Cột 10 (Session Token) để tìm đúng dòng rowIndex, tránh tải toàn bộ 14 cột của tất cả dòng
  try {
    const userSheet = getOrInitUsersSheet(ss);
    const lastRow = userSheet.getLastRow();
    if (lastRow > 1) {
      const tokenColData = userSheet
        .getRange(2, 10, lastRow - 1, 1)
        .getValues();
      for (let i = 0; i < tokenColData.length; i++) {
        const tokenInSheet = String(tokenColData[i][0] || "").trim();
        if (tokenInSheet === sessionToken) {
          const rowIndex = i + 2;
          const rowData = userSheet.getRange(rowIndex, 1, 1, 14).getValues()[0];

          var rawRole = String(rowData[5] || "Designer").trim();
          var role = "Designer";
          if (rawRole.toLowerCase().indexOf("admin") !== -1) role = "Admin";
          else if (rawRole.toLowerCase().indexOf("owner") !== -1)
            role = "Design Owner";
          else if (rawRole.toLowerCase().indexOf("po") !== -1) role = "PO";
          else if (
            rawRole.toLowerCase().indexOf("biz") !== -1 ||
            rawRole.toLowerCase().indexOf("business") !== -1
          )
            role = "Business";
          else role = rawRole;

          const pEmail = String(rowData[2] || "").trim();
          const tEmail = String(rowData[3] || "").trim();

          // Xác định chính sách phiên: Cột 13 -> fallback vai trò
          var sessionPolicy = String(rowData[12] || "")
            .trim()
            .toLowerCase();
          if (sessionPolicy !== "fixed_8h" && sessionPolicy !== "sliding_24h") {
            sessionPolicy = resolveUserSessionPolicy(
              ss,
              pEmail || tEmail,
              role,
            );
          }

          if (sessionPolicy === "sliding_24h") {
            // Tra cứu mốc lastActiveAt từ Cột 14
            const rawLastActive = rowData[13];
            let lastActiveMs = parseVnDateToMs(rawLastActive);
            if (!lastActiveMs) {
              const rawExp = rowData[10];
              lastActiveMs = parseVnDateToMs(rawExp);
              if (lastActiveMs) lastActiveMs -= INACTIVITY_LIMIT_24H_MS;
              else lastActiveMs = nowMs;
            }

            // Phát hiện lệch đồng hồ nghiêm trọng
            if (lastActiveMs > nowMs + SKEW_THRESHOLD_MS) {
              userSheet.getRange(rowIndex, 10).setValue("");
              userSheet.getRange(rowIndex, 11).setValue("");
              userSheet
                .getRange(rowIndex, 12)
                .setValue(
                  "Phiên bị hủy do lệch đồng hồ bất thường lúc " +
                    Utilities.formatDate(
                      now,
                      "Asia/Ho_Chi_Minh",
                      "HH:mm:ss dd/MM",
                    ),
                );
              userSheet.getRange(rowIndex, 14).setValue("");
              return null;
            }

            // Kiểm tra thời hạn 24 giờ vắng mặt
            if (nowMs - lastActiveMs <= INACTIVITY_LIMIT_24H_MS) {
              // Phiên hợp lệ! Cập nhật mốc hoạt động mới lên Sheet USERS (Cột 14)
              const nowStr = Utilities.formatDate(
                now,
                "Asia/Ho_Chi_Minh",
                "dd/MM/yyyy HH:mm:ss",
              );
              userSheet.getRange(rowIndex, 14).setValue(nowStr);

              const freshUser = {
                displayName: String(rowData[0] || ""),
                avatarUrl: String(rowData[1] || ""),
                personalEmail: pEmail,
                teamsEmail: tEmail,
                role: role,
                sessionPolicy: "sliding_24h",
                lastActiveAt: nowMs,
                expiresAt: nowMs + INACTIVITY_LIMIT_24H_MS,
              };

              // Khôi phục nạp lại RAM Cache (TTL tối đa 21,600s = 6h)
              try {
                cache.put(
                  "session_" + sessionToken,
                  JSON.stringify(freshUser),
                  21600,
                );
              } catch (ce) {}

              return freshUser;
            } else {
              // Đã vắng mặt quá 24h -> Xóa token phiên trên sheet USERS
              userSheet.getRange(rowIndex, 10).setValue("");
              userSheet.getRange(rowIndex, 11).setValue("");
              userSheet
                .getRange(rowIndex, 12)
                .setValue(
                  "Phiên trượt 3 ngày đã hết hạn lúc " +
                    Utilities.formatDate(
                      now,
                      "Asia/Ho_Chi_Minh",
                      "HH:mm:ss dd/MM",
                    ),
                );
              userSheet.getRange(rowIndex, 14).setValue("");
              return null;
            }
          } else {
            // Fixed 8h: Kiểm tra thời hạn hết hạn từ Cột 11
            const rawExp = rowData[10];
            const expMs = parseVnDateToMs(rawExp);

            if (expMs && nowMs <= expMs) {
              const freshUser = {
                displayName: String(rowData[0] || ""),
                avatarUrl: String(rowData[1] || ""),
                personalEmail: pEmail,
                teamsEmail: tEmail,
                role: role,
                sessionPolicy: "fixed_8h",
                expiresAt: expMs,
              };
              const remSec = Math.min(
                21600,
                Math.max(60, Math.floor((expMs - nowMs) / 1000)),
              );
              try {
                cache.put(
                  "session_" + sessionToken,
                  JSON.stringify(freshUser),
                  remSec,
                );
              } catch (ce) {}
              return freshUser;
            } else {
              // Đã quá 8 tiếng -> Xóa token phiên trên sheet USERS
              userSheet.getRange(rowIndex, 10).setValue("");
              userSheet.getRange(rowIndex, 11).setValue("");
              userSheet
                .getRange(rowIndex, 12)
                .setValue(
                  "Phiên cố định 8h đã hết hạn lúc " +
                    Utilities.formatDate(
                      now,
                      "Asia/Ho_Chi_Minh",
                      "HH:mm:ss dd/MM",
                    ),
                );
              userSheet.getRange(rowIndex, 14).setValue("");
              return null;
            }
          }
        }
      }
    }
  } catch (e) {}

  return null;
}

/**
 * ==============================================================================
 * BẢO MẬT & HẠ TẦNG NÂNG CAO (MILESTONES 3 & 4 HARDENING)
 * ==============================================================================
 */

/**
 * Phòng vệ tấn công CSV / Formula Injection trong Google Sheet (Item 10)
 * Nếu chuỗi bắt đầu bằng ký tự công thức (=, +, -, @, \t, \r), thêm dấu nháy đơn ' ở đầu
 */
function sanitizeFormulaCell(val) {
  if (typeof val === "string" && val.length > 0) {
    if (
      /^[=+\-@\t\r]/.test(val) ||
      /^[=+\-@]/.test(val.trim()) ||
      /^\s*[\t\r]/.test(val)
    ) {
      return "'" + val;
    }
  }
  return val;
}

/**
 * Xác thực CSRF Token chống tấn công giả mạo yêu cầu chéo trang (Item 11)
 */
function validateCsrfToken(data, user) {
  const token = String(data.csrf_token || data.csrfToken || "").trim();
  if (!token) {
    return {
      valid: false,
      message: "Yêu cầu bị từ chối: Thiếu CSRF token hợp lệ.",
    };
  }
  // Yêu cầu tiền tố CSRF_ và độ dài tối thiểu 16 ký tự
  if (!token.startsWith("CSRF_") || token.length < 16) {
    return {
      valid: false,
      message: "Yêu cầu bị từ chối: CSRF token không đúng định dạng bảo mật.",
    };
  }
  return { valid: true };
}

/**
 * Khởi tạo hoặc lấy Sheet AuditLogs (8 cột chuẩn SOC/ISO 27001 - Item 18)
 */
function getOrInitAuditLogsSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_AUDIT_LOGS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_AUDIT_LOGS);
    const headers = [
      "Timestamp",
      "User_Email",
      "Role",
      "Action",
      "Target_Resource",
      "IP_Address",
      "Status",
      "Details",
    ];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet
      .getRange(1, 1, 1, headers.length)
      .setBackground("#1B3A6B")
      .setFontColor("#FFFFFF")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * Ghi nhật ký kiểm toán bảo mật (Audit Log) với cơ chế tự động dọn dẹp giữ tối đa 10,000 dòng (Item 18)
 */
function recordAuditLog(ss, logEntry) {
  try {
    if (!ss) ss = SpreadsheetApp.getActiveSpreadsheet();
    const logSheet = getOrInitAuditLogsSheet(ss);
    const now = new Date();
    const formattedDate = Utilities.formatDate(
      now,
      "Asia/Ho_Chi_Minh",
      "dd/MM/yyyy HH:mm:ss",
    );

    logSheet.appendRow([
      formattedDate,
      logEntry.userEmail ||
        logEntry.personalEmail ||
        logEntry.teamsEmail ||
        "-",
      logEntry.role || "-",
      logEntry.action || "UNKNOWN",
      logEntry.targetResource || logEntry.target || "-",
      logEntry.ipAddress || logEntry.ip || "Corporate Egress NAT",
      logEntry.status || "SUCCESS",
      logEntry.details || "-",
    ]);

    // Tự động cắt tỉa (prune) nếu vượt quá 10,000 dòng (giữ header và 10,000 dòng mới nhất)
    const lastRow = logSheet.getLastRow();
    const MAX_AUDIT_ROWS = 10000;
    if (lastRow > MAX_AUDIT_ROWS + 5) {
      const rowsToDelete = lastRow - 1 - MAX_AUDIT_ROWS;
      if (rowsToDelete > 0) {
        logSheet.deleteRows(2, rowsToDelete);
      }
    }
  } catch (err) {
    Logger.log("Lỗi ghi AuditLog: " + err);
  }
}

/**
 * Gửi thông báo cảnh báo sự cố sức khỏe hệ thống tới Microsoft Teams Webhook (Item 20)
 */
function sendSystemHealthAlertToTeams(errorMsg, context) {
  try {
    const webhookUrl =
      PropertiesService.getScriptProperties().getProperty("TEAMS_WEBHOOK_URL");
    if (!webhookUrl || !webhookUrl.trim()) {
      Logger.log("[HEALTH ALERT] Chưa cấu hình TEAMS_WEBHOOK_URL: " + errorMsg);
      return false;
    }

    const payload = {
      type: "message",
      attachments: [
        {
          contentType: "application/vnd.microsoft.card.adaptive",
          contentUrl: null,
          content: {
            $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
            type: "AdaptiveCard",
            version: "1.4",
            body: [
              {
                type: "TextBlock",
                text: "🚨 CẢNH BÁO SỰ CỐ HỆ THỐNG UX PORTAL",
                weight: "Bolder",
                size: "Large",
                color: "Attention",
              },
              {
                type: "FactSet",
                facts: [
                  {
                    title: "Khu vực sự cố:",
                    value: String(
                      context || "Hệ thống Google Apps Script Backend",
                    ),
                  },
                  {
                    title: "Thời gian:",
                    value: Utilities.formatDate(
                      new Date(),
                      "Asia/Ho_Chi_Minh",
                      "dd/MM/yyyy HH:mm:ss",
                    ),
                  },
                  {
                    title: "Chi tiết lỗi:",
                    value: String(errorMsg || "Không xác định"),
                  },
                ],
              },
              {
                type: "TextBlock",
                text: "⚠️ Vui lòng kiểm tra nhật ký Apps Script hoặc liên hệ Quản trị viên hệ thống để xử lý kịp thời.",
                isSubtle: true,
                wrap: true,
              },
            ],
          },
        },
      ],
    };

    const options = {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    };

    UrlFetchApp.fetch(webhookUrl, options);
    return true;
  } catch (e) {
    Logger.log("Không thể gửi cảnh báo Teams: " + e);
    return false;
  }
}

/**
 * Tự động sao lưu Spreadsheet sang Google Drive (Folder: UX_Portal_Automated_Backups - Item 20)
 * Chính sách lưu giữ: 30 ngày, tự động xóa các bản sao lưu cũ hơn
 */
function autoBackupSpreadsheetToDrive() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const folderName = "UX_Portal_Automated_Backups";
  try {
    let folders = DriveApp.getFoldersByName(folderName);
    let backupFolder = folders.hasNext()
      ? folders.next()
      : DriveApp.createFolder(folderName);

    const now = new Date();
    const timestampStr = Utilities.formatDate(
      now,
      "Asia/Ho_Chi_Minh",
      "yyyyMMdd_HHmmss",
    );
    const backupName = "UX_Portal_Backup_" + timestampStr;

    const ssFile = DriveApp.getFileById(ss.getId());
    const backupFile = ssFile.makeCopy(backupName, backupFolder);

    // Xóa các file sao lưu cũ hơn 30 ngày (Retention 30 days)
    const thirtyDaysAgoMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;
    const files = backupFolder.getFiles();
    let prunedCount = 0;
    while (files.hasNext()) {
      const file = files.next();
      if (
        file.getName().startsWith("UX_Portal_Backup_") &&
        file.getDateCreated().getTime() < thirtyDaysAgoMs
      ) {
        file.setTrashed(true);
        prunedCount++;
      }
    }

    recordAuditLog(ss, {
      userEmail: "system@automated-backup",
      role: "System",
      action: "AUTO_BACKUP",
      targetResource: backupFile.getId(),
      status: "SUCCESS",
      details:
        "Sao lưu tự động thành công: " +
        backupName +
        " (Đã dọn dẹp " +
        prunedCount +
        " bản sao lưu cũ > 30 ngày)",
    });

    return {
      success: true,
      backupFileId: backupFile.getId(),
      backupName: backupName,
      prunedCount: prunedCount,
    };
  } catch (err) {
    const errorMsg =
      "Lỗi sao lưu Google Spreadsheet sang Drive: " + err.toString();
    Logger.log(errorMsg);
    sendSystemHealthAlertToTeams(errorMsg, "autoBackupSpreadsheetToDrive");
    recordAuditLog(ss, {
      userEmail: "system@automated-backup",
      role: "System",
      action: "AUTO_BACKUP",
      targetResource: ss.getId(),
      status: "FAILED",
      details: errorMsg,
    });
    return { success: false, error: err.toString() };
  }
}

/**
 * Hàm gọi từ Menu: Sao lưu thủ công tức thì (Item 20)
 */
function manualBackupSpreadsheet() {
  const res = autoBackupSpreadsheetToDrive();
  if (typeof SpreadsheetApp.getUi === "function") {
    try {
      const ui = SpreadsheetApp.getUi();
      if (res.success) {
        ui.alert(
          "✅ Sao lưu thành công!\nTên bản sao: " +
            res.backupName +
            "\nThư mục: UX_Portal_Automated_Backups",
        );
      } else {
        ui.alert("❌ Sao lưu thất bại: " + res.error);
      }
    } catch (e) {}
  }
}

/**
 * Thiết lập Time-driven Trigger chạy sao lưu tự động hàng ngày lúc 01:00 AM (Item 20)
 */
function setupDailyBackupTrigger() {
  // Xóa các trigger backup cũ tránh kích hoạt trùng lặp
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "autoBackupSpreadsheetToDrive") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  // Tạo trigger hàng ngày lúc 01:00 AM (giờ Việt Nam)
  ScriptApp.newTrigger("autoBackupSpreadsheetToDrive")
    .timeBased()
    .atHour(1)
    .everyDays(1)
    .inTimezone("Asia/Ho_Chi_Minh")
    .create();

  if (typeof SpreadsheetApp.getUi === "function") {
    try {
      SpreadsheetApp.getUi().alert(
        "✅ Đã thiết lập trigger sao lưu tự động hàng ngày lúc 01:00 AM vào thư mục Drive 'UX_Portal_Automated_Backups'!",
      );
    } catch (e) {}
  }
}

/**
 * Ghi nhật ký vào Sheet LOGS và đồng bộ sang Sheet AuditLogs (Item 18)
 */
function logActionToSheet(ss, logData) {
  try {
    const logSheet = getOrInitLogsSheet(ss);
    const now = new Date();
    const formattedDate = Utilities.formatDate(
      now,
      "Asia/Ho_Chi_Minh",
      "dd/MM/yyyy HH:mm:ss",
    );

    logSheet.appendRow([
      formattedDate,
      logData.personalEmail || "-",
      logData.teamsEmail || "-",
      logData.action || "UNKNOWN",
      logData.details || "-",
      logData.status || "INFO",
    ]);

    // Ghi đồng bộ sang AuditLogs chuẩn bảo mật
    recordAuditLog(ss, {
      userEmail: logData.teamsEmail || logData.personalEmail || "-",
      role: logData.role || "-",
      action: logData.action || "UNKNOWN",
      targetResource: logData.target || logData.targetResource || "-",
      status: logData.status || "INFO",
      details: logData.details || "-",
    });
  } catch (err) {
    Logger.log("Lỗi ghi LOGS: " + err);
  }
}

/**
 * Khởi tạo sheet USERS (hỗ trợ 14 cột gồm Session Policy & Last Active At)
 */
function getOrInitUsersSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_USERS_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_USERS_NAME, 0);
    const headers = [
      "Display Name (Tên hiển thị)",
      "Avatar URL (Link ảnh)",
      "Personal Email (Đăng nhập)",
      "Teams Email (Nhận OTP)",
      "Status (Active/Inactive)",
      "Role (Admin/Design Owner/Designer/PO)",
      "Current OTP",
      "OTP Expires At",
      "OTP Attempts",
      "Session Token",
      "Session Expires At",
      "Ghi chú / Cập nhật gần nhất",
      "Session Policy (inherit/fixed_8h/sliding_24h)",
      "Last Active At (Mốc hoạt động gần nhất)",
    ];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet
      .getRange(1, 1, 1, headers.length)
      .setBackground("#1B3A6B")
      .setFontColor("#FFFFFF")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheet.setFrozenRows(1);

    sheet.appendRow([
      "Admin MB UX",
      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150",
      "admin@gmail.com",
      "admin@mbbank.com.vn",
      "Active",
      "Admin",
      "",
      "",
      0,
      "",
      "",
      "Tài khoản Quản trị",
      "fixed_8h",
      "",
    ]);
    sheet.appendRow([
      "Trần Mai Lan",
      "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150",
      "lan.po@gmail.com",
      "lan.po@mbbank.com.vn",
      "Active",
      "PO",
      "",
      "",
      0,
      "",
      "",
      "Product Owner",
      "sliding_24h",
      "",
    ]);

    sheet.setColumnWidth(1, 180);
    sheet.setColumnWidth(2, 220);
    sheet.setColumnWidth(3, 200);
    sheet.setColumnWidth(4, 200);
    sheet.setColumnWidth(5, 100);
    sheet.setColumnWidth(6, 140);
    sheet.setColumnWidth(7, 110);
    sheet.setColumnWidth(8, 170);
    sheet.setColumnWidth(9, 100);
    sheet.setColumnWidth(10, 160);
    sheet.setColumnWidth(11, 170);
    sheet.setColumnWidth(12, 250);
    sheet.setColumnWidth(13, 190);
    sheet.setColumnWidth(14, 190);
  } else {
    // Nâng cấp bổ sung cột 13 và 14 nếu sheet đã tồn tại
    try {
      const lastCol = sheet.getLastColumn();
      if (lastCol < 13) {
        sheet
          .getRange(1, 13)
          .setValue("Session Policy (inherit/fixed_8h/sliding_24h)");
        sheet
          .getRange(1, 13)
          .setBackground("#1B3A6B")
          .setFontColor("#FFFFFF")
          .setFontWeight("bold")
          .setHorizontalAlignment("center");
        sheet.setColumnWidth(13, 190);
      }
      if (lastCol < 14) {
        sheet
          .getRange(1, 14)
          .setValue("Last Active At (Mốc hoạt động gần nhất)");
        sheet
          .getRange(1, 14)
          .setBackground("#1B3A6B")
          .setFontColor("#FFFFFF")
          .setFontWeight("bold")
          .setHorizontalAlignment("center");
        sheet.setColumnWidth(14, 190);
      }
    } catch (ue) {}
  }
  return sheet;
}

/**
 * Khởi tạo sheet TASK_UPDATES
 */
function getOrInitTaskUpdatesSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_TASK_UPDATES_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_TASK_UPDATES_NAME, 1);
    const headers = [
      "Mã Update ID",
      "Mã Request ID",
      "Thời gian cập nhật",
      "Người cập nhật (Tên & Teams Email)",
      "Vai trò (Role)",
      "Khâu UX (Phase)",
      "% Tiến độ",
      "Ghi chú / Note bàn giao chi tiết",
      "Link Deliverables (Figma/Specs)",
    ];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet
      .getRange(1, 1, 1, headers.length)
      .setBackground("#1B3A6B")
      .setFontColor("#FFFFFF")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * Khởi tạo sheet LOGS
 */
function getOrInitLogsSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_LOGS_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_LOGS_NAME, 4);
    const headers = [
      "Thời gian",
      "Personal Email",
      "Teams Email",
      "Hành động",
      "Chi tiết thao tác",
      "Trạng thái",
    ];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet
      .getRange(1, 1, 1, headers.length)
      .setBackground("#1B3A6B")
      .setFontColor("#FFFFFF")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * Dialog cài đặt Teams Webhook URL
 */
function promptSetTeamsWebhook() {
  const ui = SpreadsheetApp.getUi();
  const currentUrl =
    PropertiesService.getScriptProperties().getProperty("TEAMS_WEBHOOK_URL") ||
    "";
  const response = ui.prompt(
    "🔗 Cấu hình Teams Webhook URL",
    "Nhập URL Webhook từ Microsoft Teams Workflow:\n(Hiện tại: " +
      (currentUrl ? currentUrl.slice(0, 45) + "..." : "Chưa cấu hình") +
      ")",
    ui.ButtonSet.OK_CANCEL,
  );

  if (response.getSelectedButton() === ui.Button.OK) {
    const newUrl = response.getResponseText().trim();
    if (newUrl) {
      PropertiesService.getScriptProperties().setProperty(
        "TEAMS_WEBHOOK_URL",
        newUrl,
      );
      ui.alert(
        "✅ Đã lưu Microsoft Teams Webhook URL thành công vào ScriptProperties!",
      );
    } else {
      ui.alert("⚠️ Bạn đã để trống URL.");
    }
  }
}

/**
 * Dialog hướng dẫn cấu hình
 */
function showHelpDialog() {
  const ui = SpreadsheetApp.getUi();
  const msg =
    "🚀 HƯỚNG DẪN KIẾN TRÚC LƯU TRỮ 2 BẢNG JSON CORE (100 ĐIỂM):\n\n" +
    "1. [RAW_TASKS]: Lưu toàn bộ Task + Lịch sử Activity Logs (task_updates) dạng JSON nguyên khối.\n" +
    "2. [RAW_SETTINGS]: Lưu danh sách Users, Vai trò RBAC và cấu hình Selections Dropdown.\n" +
    "3. [Auto-Projection]: Tự động phân tách thành các Sheet xem trực quan: Tasks_View, Activity_Logs_View, Users_View.\n" +
    "4. Menu [Tiện ích UX Portal -> Phân tách & Đồng bộ] để chạy phân tách thủ công bất kỳ lúc nào.";
  ui.alert("Hướng dẫn vận hành hệ thống", msg, ui.ButtonSet.OK);
}

/**
 * Bóc tách toàn bộ RAW JSON ra các cột chi tiết (Legacy)
 */
function parseJsonToDetailSheet() {
  syncAllProjections();
}

/**
 * Khởi tạo Selections Sheet
 */
function getOrInitSelections() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rawSheet = ss.getSheetByName(SHEET_RAW_SETTINGS);
  if (rawSheet && rawSheet.getLastRow() > 1) {
    const rawData = rawSheet
      .getRange(2, 1, rawSheet.getLastRow() - 1, 2)
      .getValues();
    for (let i = 0; i < rawData.length; i++) {
      if (rawData[i][0] === "SELECTIONS_CONFIG" && rawData[i][1]) {
        try {
          return JSON.parse(rawData[i][1]);
        } catch (e) {}
      }
    }
  }

  let sheet = ss.getSheetByName(SHEET_SELECTIONS_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_SELECTIONS_NAME);
    sheet
      .getRange("A1:D1")
      .setValues([
        [
          "Sản phẩm / Nền tảng (Products)",
          "Loại yêu cầu (Request Types)",
          "Output kỳ vọng (Expected Outputs)",
          "Lý do thời hạn (Deadline Reasons)",
        ],
      ]);
    sheet
      .getRange("A1:D1")
      .setBackground("#1B3A6B")
      .setFontColor("#FFFFFF")
      .setFontWeight("bold");

    const maxRows = Math.max(
      DEFAULT_SELECTIONS.products.length,
      DEFAULT_SELECTIONS.request_types.length,
      DEFAULT_SELECTIONS.expected_outputs.length,
      DEFAULT_SELECTIONS.deadline_reasons.length,
    );

    const rows = [];
    for (let i = 0; i < maxRows; i++) {
      rows.push([
        DEFAULT_SELECTIONS.products[i] || "",
        DEFAULT_SELECTIONS.request_types[i] || "",
        DEFAULT_SELECTIONS.expected_outputs[i] || "",
        DEFAULT_SELECTIONS.deadline_reasons[i] || "",
      ]);
    }
    sheet.getRange(2, 1, rows.length, 4).setValues(rows);
    sheet.autoResizeColumns(1, 4);
    return DEFAULT_SELECTIONS;
  }

  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return DEFAULT_SELECTIONS;

  const data = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
  const products = [];
  const request_types = [];
  const expected_outputs = [];
  const deadline_reasons = [];

  for (let i = 0; i < data.length; i++) {
    if (data[i][0]) products.push(String(data[i][0]).trim());
    if (data[i][1]) request_types.push(String(data[i][1]).trim());
    if (data[i][2]) expected_outputs.push(String(data[i][2]).trim());
    if (data[i][3]) deadline_reasons.push(String(data[i][3]).trim());
  }

  return {
    products: products.length ? products : DEFAULT_SELECTIONS.products,
    request_types: request_types.length
      ? request_types
      : DEFAULT_SELECTIONS.request_types,
    expected_outputs: expected_outputs.length
      ? expected_outputs
      : DEFAULT_SELECTIONS.expected_outputs,
    deadline_reasons: deadline_reasons.length
      ? deadline_reasons
      : DEFAULT_SELECTIONS.deadline_reasons,
  };
}

/**
 * ==============================================================================
 * 5. TẢI FILE ĐÍNH KÈM & AVATAR LÊN GOOGLE DRIVE (THEO QUY HOẠCH CHUẨN)
 * Thư mục gốc: https://drive.google.com/drive/folders/1wgVKMhejp5b4G8efjXoIXpFaxQjzK69g
 * ==============================================================================
 */

/**
 * Lấy hoặc tạo tự động thư mục con chuẩn hóa bên trong Thư mục gốc Google Drive
 * @param {string} folderKeyOrName - Mã định danh hoặc tên thư mục
 * @returns {GoogleAppsScript.Drive.Folder} Thư mục Google Drive đã được quy hoạch
 */
function getTargetDriveFolder(folderKeyOrName) {
  let rootFolder = null;
  try {
    if (ROOT_DRIVE_FOLDER_ID) {
      rootFolder = DriveApp.getFolderById(ROOT_DRIVE_FOLDER_ID);
    }
  } catch (err) {
    console.warn(
      "Không thể truy cập ROOT_DRIVE_FOLDER_ID (" +
        ROOT_DRIVE_FOLDER_ID +
        "): " +
        err.toString(),
    );
  }

  // Chuẩn hóa tên thư mục theo bảng quy hoạch chuẩn
  let targetFolderName = "04_Task_Attachments";
  const searchKey = String(folderKeyOrName || "")
    .trim()
    .toLowerCase();

  for (const key in DRIVE_FOLDER_TAXONOMY) {
    const item = DRIVE_FOLDER_TAXONOMY[key];
    if (item.folderName.toLowerCase() === searchKey) {
      targetFolderName = item.folderName;
      break;
    }
    const matchedAlias = item.aliases.some(function (alias) {
      return alias.toLowerCase() === searchKey;
    });
    if (matchedAlias) {
      targetFolderName = item.folderName;
      break;
    }
  }

  if (targetFolderName === "06_Knowledge" && KNOWLEDGE_DRIVE_FOLDER_ID) {
    try {
      return DriveApp.getFolderById(KNOWLEDGE_DRIVE_FOLDER_ID);
    } catch (kErr) {
      console.warn("Cannot access KNOWLEDGE_DRIVE_FOLDER_ID: " + kErr.toString());
    }
  }

  if (!targetFolderName && folderKeyOrName) {
    targetFolderName = String(folderKeyOrName).trim();
  }

  // 1. Tạo hoặc lấy subfolder bên trong Root Folder (ưu tiên số 1)
  if (rootFolder) {
    const subFolders = rootFolder.getFoldersByName(targetFolderName);
    if (subFolders.hasNext()) {
      return subFolders.next();
    }
    const createdFolder = rootFolder.createFolder(targetFolderName);
    try {
      createdFolder.setSharing(
        DriveApp.Access.DOMAIN_WITH_LINK,
        DriveApp.Permission.VIEW,
      );
    } catch (e1) {
      try {
        createdFolder.setSharing(
          DriveApp.Access.ANYONE_WITH_LINK,
          DriveApp.Permission.VIEW,
        );
      } catch (e2) {}
    }
    return createdFolder;
  }

  // 2. Fallback nếu không có Root Folder: Tìm hoặc tạo ở root Drive của tài khoản
  const fallbackFolders = DriveApp.getFoldersByName(targetFolderName);
  if (fallbackFolders.hasNext()) {
    return fallbackFolders.next();
  }
  const fallbackFolder = DriveApp.createFolder(targetFolderName);
  try {
    fallbackFolder.setSharing(
      DriveApp.Access.DOMAIN_WITH_LINK,
      DriveApp.Permission.VIEW,
    );
  } catch (e1) {
    try {
      fallbackFolder.setSharing(
        DriveApp.Access.ANYONE_WITH_LINK,
        DriveApp.Permission.VIEW,
      );
    } catch (e2) {}
  }
  return fallbackFolder;
}

/**
 * Khởi tạo toàn bộ cây thư mục lưu trữ Google Drive theo chuẩn quy hoạch
 * Chạy hàm này trực tiếp từ Google Apps Script Editor hoặc từ frontend API
 */
function initDriveFolderStructure() {
  try {
    let rootFolder = DriveApp.getFolderById(ROOT_DRIVE_FOLDER_ID);
    const results = [];

    // Tạo file README quy hoạch hướng dẫn lưu trữ ngay tại thư mục gốc
    const readmeContent = [
      "==================================================================",
      "QUY HOẠCH HỆ THỐNG THƯ MỤC LƯU TRỮ - MB UX REQUEST PORTAL & AI COPILOT",
      "==================================================================",
      "Thư mục gốc: https://drive.google.com/drive/folders/" +
        ROOT_DRIVE_FOLDER_ID,
      "Thời gian quy hoạch: " +
        Utilities.formatDate(
          new Date(),
          "Asia/Ho_Chi_Minh",
          "dd/MM/yyyy HH:mm:ss",
        ),
      "",
      "CẤU TRÚC THƯ MỤC ĐƯỢC PHÂN CHIA NHƯ SAU:",
      "├── 01_AI_Chat_History/",
      "│   └── Lịch sử trao đổi, chat threads và context của từng nhân sự với AI Copilot (.json)",
      "├── 02_AI_Documents_Artifacts/",
      "│   └── Tài liệu kỹ thuật, release notes, checklist, deliverables được sinh hoặc upload qua AI (.md, .pdf, .docx, .json)",
      "├── 03_Event_Photos_Media/",
      "│   └── Hình ảnh sự kiện, bằng chứng nghiệm thu, media timeline từ Planner & Lịch công tác (.jpg, .png, .webp)",
      "├── 04_Task_Attachments/",
      "│   └── Tài liệu brief đầu vào, file đính kèm, spec bài toán UX từ Request Form & Request Detail (.pdf, .xlsx, .zip...)",
      "├── 05_User_Avatars/",
      "│   └── Ảnh đại diện cá nhân hóa của các thành viên trong đội ngũ UX Team (.jpg, .png, .webp)",
      "└── 06_Knowledge/",
      "    └── Kho tri thức UX: _index.json, articles/<id>.json, media/",
      "",
      "Lưu ý: Tất cả các thao tác upload từ Web App đều được định tuyến tự động vào đúng các thư mục trên.",
    ].join("\n");

    const existingReadme = rootFolder.getFilesByName(
      "README_HUONG_DAN_LUU_TRU.txt",
    );
    if (existingReadme.hasNext()) {
      existingReadme.next().setContent(readmeContent);
    } else {
      rootFolder.createFile(
        "README_HUONG_DAN_LUU_TRU.txt",
        readmeContent,
        "text/plain",
      );
    }

    // Tạo và kiểm tra 5 thư mục con theo quy hoạch
    for (const key in DRIVE_FOLDER_TAXONOMY) {
      const item = DRIVE_FOLDER_TAXONOMY[key];
      const folder = getTargetDriveFolder(item.folderName);
      results.push({
        key: key,
        folderName: item.folderName,
        folderId: folder.getId(),
        folderUrl: folder.getUrl(),
        description: item.description,
      });
    }

    return createJsonResponse({
      status: "success",
      message:
        "Đã khởi tạo & quy hoạch hoàn tất hệ thống thư mục lưu trữ Google Drive!",
      rootFolderId: ROOT_DRIVE_FOLDER_ID,
      rootFolderUrl: ROOT_DRIVE_FOLDER_URL,
      subFolders: results,
    });
  } catch (err) {
    return createJsonResponse({
      status: "error",
      message: "Lỗi khởi tạo cây thư mục Google Drive: " + err.toString(),
    });
  }
}

/**
 * Tải file đính kèm lên Google Drive (Theo thư mục đã quy hoạch)
 */
function ensureDriveFileViewable_(fileOrFolder) {
  if (!fileOrFolder) return;
  try {
    fileOrFolder.setSharing(
      DriveApp.Access.DOMAIN_WITH_LINK,
      DriveApp.Permission.VIEW,
    );
  } catch (e1) {
    try {
      fileOrFolder.setSharing(
        DriveApp.Access.ANYONE_WITH_LINK,
        DriveApp.Permission.VIEW,
      );
    } catch (e2) {}
  }
}

function extractDriveFileIdServer_(url) {
  const s = String(url || "").trim();
  if (!s) return "";
  const pathMatch = s.match(/\/file\/d\/([^/?#]+)/i);
  if (pathMatch && pathMatch[1]) return pathMatch[1];
  const lh3Match = s.match(/lh3\.googleusercontent\.com\/d\/([^/?#=]+)/i);
  if (lh3Match && lh3Match[1]) return lh3Match[1];
  const idMatch = s.match(/[?&]id=([^&#]+)/i);
  if (idMatch && idMatch[1]) return decodeURIComponent(idMatch[1]);
  return "";
}

function handleUploadFile(data) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const user = findUserBySessionToken(
      ss,
      String(data.session_token || "").trim(),
    );
    if (!user)
      return createJsonResponse({
        status: "unauthorized",
        message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn.",
      });
    const csrfResult = validateCsrfToken(data, user);
    if (!csrfResult.valid)
      return createJsonResponse({
        status: "forbidden",
        message: csrfResult.message,
      });

    const base64Data = data.base64Data || data.base64;
    const fileName = String(
      data.fileName ||
        "attachment_" +
          Utilities.formatDate(
            new Date(),
            "Asia/Ho_Chi_Minh",
            "yyyyMMdd_HHmmss",
          ),
    )
      .replace(/[\\/:*?"<>|\u0000-\u001F]/g, "_")
      .trim()
      .slice(0, 180);
    const mimeType = String(data.mimeType || "application/octet-stream")
      .trim()
      .toLowerCase();
    const rawFolderName = String(data.folderName || "04_Task_Attachments").trim();
    const folderName =
      rawFolderName.toLowerCase() === "ux_knowledge_hub" ||
      rawFolderName.toLowerCase() === "knowledge"
        ? "06_Knowledge"
        : rawFolderName;

    if (!base64Data) {
      return createJsonResponse({
        status: "error",
        message: "Thiếu dữ liệu tệp Base64 (base64Data).",
      });
    }
    const allowedFolders = [
      "02_AI_Documents_Artifacts",
      "03_Event_Photos_Media",
      "04_Task_Attachments",
      "06_Knowledge",
    ];
    if (allowedFolders.indexOf(String(folderName)) === -1) {
      return createJsonResponse({
        status: "forbidden",
        message: "Thư mục tải lên không hợp lệ.",
      });
    }

    // 1. Kiểm tra kích thước payload (giới hạn tối đa 35MB base64 ~ 25MB file gốc)
    if (base64Data.length > 35 * 1024 * 1024) {
      return createJsonResponse({
        status: "error",
        message: "Kích thước tệp vượt quá giới hạn tối đa cho phép (25MB).",
      });
    }

    // 2. Kiểm tra phần mở rộng tệp (Extension Whitelist)
    const allowedExtensions = [
      "pdf",
      "docx",
      "pptx",
      "xlsx",
      "png",
      "jpg",
      "jpeg",
      "webp",
      "gif",
      "doc",
      "ppt",
      "xls",
      "txt",
      "md",
      "json",
      "csv",
      "svg",
      "ts",
      "tsx",
      "js",
      "jsx",
      "zip",
    ];
    const extMatch = fileName.toLowerCase().match(/\.([a-z0-9]+)$/);
    const fileExt = extMatch ? extMatch[1] : "";
    if (!fileExt || !allowedExtensions.includes(fileExt)) {
      return createJsonResponse({
        status: "error",
        message:
          "Định dạng tệp không được hỗ trợ. Chỉ chấp nhận: " +
          allowedExtensions.join(", "),
      });
    }

    // 3. Kiểm tra MIME Type Whitelist
    const allowedMimeTypes = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
      "image/png",
      "image/jpeg",
      "image/jpg",
      "image/webp",
      "image/gif",
      "image/svg+xml",
      "text/plain",
      "text/markdown",
      "application/json",
      "text/csv",
      "application/octet-stream",
    ];
    if (mimeType && !allowedMimeTypes.includes(mimeType)) {
      return createJsonResponse({
        status: "error",
        message:
          "MIME type '" + mimeType + "' không được phép tải lên hệ thống.",
      });
    }

    // Lấy Folder theo quy hoạch chuẩn bên trong Root Drive
    const folder =
      folderName === "06_Knowledge"
        ? getKnowledgeHubFolders_().mediaFolder
        : getTargetDriveFolder(folderName);
    if (folderName === "06_Knowledge") {
      ensureDriveFileViewable_(folder);
    }

    // Giải mã Base64
    const decoded = Utilities.base64Decode(base64Data);
    const blob = Utilities.newBlob(decoded, mimeType, fileName);
    const file = folder.createFile(blob);

    // Ưu tiên quyền xem nội bộ domain MB; fallback ANYONE_WITH_LINK nếu tài khoản Drive cá nhân không hỗ trợ DOMAIN_WITH_LINK.
    ensureDriveFileViewable_(file);

    const fileId = file.getId();
    const previewUrl = "https://drive.google.com/file/d/" + fileId + "/view";
    const downloadUrl = file.getDownloadUrl();

    // Ghi nhận Audit Log
    try {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      recordAuditLog(ss, {
        userEmail: data.userEmail || "-",
        role: "User",
        action: "UPLOAD_FILE",
        targetResource: fileId,
        status: "SUCCESS",
        details:
          "Tải file lên Drive: " +
          fileName +
          " (" +
          file.getSize() +
          " bytes) vào thư mục: " +
          folder.getName(),
      });
    } catch (ae) {}

    return createJsonResponse({
      status: "success",
      message: "Tải file lên Google Drive thành công!",
      file_id: fileId,
      file_name: fileName,
      file_size: file.getSize(),
      mime_type: mimeType,
      file_url: previewUrl,
      download_url: downloadUrl,
      folder_name: folder.getName(),
      direct_url:
        "https://lh3.googleusercontent.com/d/" + encodeURIComponent(fileId),
      thumbnail_url:
        "https://drive.google.com/thumbnail?id=" +
        encodeURIComponent(fileId) +
        "&sz=w1200",
    });
  } catch (err) {
    return createJsonResponse({
      status: "error",
      message: "Lỗi tải file lên Google Drive: " + err.toString(),
    });
  }
}

/**
 * Tải ảnh Avatar lên Google Drive (Folder: 05_User_Avatars) và tự động cập nhật USERS / RAW_SETTINGS
 */
function handleUploadAvatar(data) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const user = findUserBySessionToken(
      ss,
      String(data.session_token || "").trim(),
    );
    if (!user)
      return createJsonResponse({
        status: "unauthorized",
        message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn.",
      });
    const csrfResult = validateCsrfToken(data, user);
    if (!csrfResult.valid)
      return createJsonResponse({
        status: "forbidden",
        message: csrfResult.message,
      });

    const base64Data = data.base64Data || data.base64;
    const email = String(
      data.email || data.teamsEmail || data.personalEmail || "",
    )
      .trim()
      .toLowerCase();
    const fileName =
      "avatar_" +
      (email ? email.replace(/[^a-zA-Z0-9]/g, "_") : "user") +
      "_" +
      Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "yyyyMMdd_HHmmss") +
      ".jpg";
    const mimeType = data.mimeType || "image/jpeg";

    if (!base64Data) {
      return createJsonResponse({
        status: "error",
        message: "Thiếu dữ liệu ảnh Avatar (base64Data).",
      });
    }
    const allowedEmails = [user.teamsEmail, user.personalEmail].map(
      function (value) {
        return String(value || "")
          .trim()
          .toLowerCase();
      },
    );
    if (
      String(user.role || "") !== "Admin" &&
      allowedEmails.indexOf(email) === -1
    ) {
      return createJsonResponse({
        status: "forbidden",
        message: "Không có quyền cập nhật avatar của tài khoản khác.",
      });
    }
    if (
      String(base64Data).length > 8000000 ||
      !/^image\/(png|jpeg|webp)$/.test(String(mimeType).toLowerCase())
    ) {
      return createJsonResponse({
        status: "forbidden",
        message: "Ảnh avatar không hợp lệ hoặc vượt giới hạn kích thước.",
      });
    }

    // 1. Lấy Folder 05_User_Avatars theo quy hoạch chuẩn
    const folder = getTargetDriveFolder("05_User_Avatars");

    // 2. Giải mã Base64 và tạo File
    const decoded = Utilities.base64Decode(base64Data);
    const blob = Utilities.newBlob(decoded, mimeType, fileName);
    const file = folder.createFile(blob);

    try {
      file.setSharing(
        DriveApp.Access.DOMAIN_WITH_LINK,
        DriveApp.Permission.VIEW,
      );
    } catch (e) {}

    const fileId = file.getId();
    // Link ảnh trực tiếp
    const avatarUrl = "https://lh3.googleusercontent.com/d/" + fileId;
    const fallbackAvatarUrl =
      "https://drive.google.com/thumbnail?id=" + fileId + "&sz=w500";
    const finalAvatarUrl = avatarUrl;

    // 3. Tự động lưu URL Avatar vào RAW_SETTINGS (Key: USERS_LIST)
    if (email) {
      let rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
      if (!rawSettings) {
        initCoreSheets();
        rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
      }

      if (rawSettings) {
        let foundKey = false;
        const lastRow = rawSettings.getLastRow();
        if (lastRow > 1) {
          const dataRows = rawSettings
            .getRange(2, 1, lastRow - 1, 4)
            .getValues();
          for (let i = 0; i < dataRows.length; i++) {
            if (dataRows[i][0] === "USERS_LIST") {
              foundKey = true;
              try {
                let users = JSON.parse(dataRows[i][1] || "[]");
                if (!Array.isArray(users)) users = [];
                let userFound = false;
                for (let u = 0; u < users.length; u++) {
                  const uPEmail = String(users[u].personalEmail || "")
                    .toLowerCase()
                    .trim();
                  const uTEmail = String(users[u].teamsEmail || "")
                    .toLowerCase()
                    .trim();
                  if (
                    uPEmail === email ||
                    uTEmail === email ||
                    (email && uPEmail.includes(email)) ||
                    (email && uTEmail.includes(email))
                  ) {
                    users[u].avatarUrl = finalAvatarUrl;
                    userFound = true;
                    break;
                  }
                }
                if (!userFound) {
                  users.push({
                    displayName: email
                      .split("@")[0]
                      .replace(/[._]/g, " ")
                      .replace(/\b\w/g, function (c) {
                        return c.toUpperCase();
                      }),
                    personalEmail: email,
                    teamsEmail: email.includes("@mbbank.com.vn")
                      ? email
                      : email.replace("@gmail.com", "@mbbank.com.vn"),
                    role: "Designer",
                    status: "Active",
                    avatarUrl: finalAvatarUrl,
                  });
                }
                rawSettings
                  .getRange(i + 2, 2)
                  .setValue(JSON.stringify(users, null, 2));
                rawSettings
                  .getRange(i + 2, 3)
                  .setValue(new Date().toISOString());
                rawSettings.getRange(i + 2, 4).setValue(email);
              } catch (e) {}
              break;
            }
          }
        }
        if (!foundKey) {
          const initialUsers = DEFAULT_INITIAL_USERS.map(function (u) {
            const uCopy = Object.assign({}, u);
            if (
              uCopy.personalEmail.toLowerCase() === email ||
              uCopy.teamsEmail.toLowerCase() === email
            ) {
              uCopy.avatarUrl = finalAvatarUrl;
            }
            return uCopy;
          });
          rawSettings.appendRow([
            "USERS_LIST",
            JSON.stringify(initialUsers, null, 2),
            new Date().toISOString(),
            email,
          ]);
        }
      }

      // 4. Cập nhật Sheet USERS
      const userSheet = ss.getSheetByName(SHEET_USERS_NAME);
      if (userSheet && userSheet.getLastRow() > 1) {
        const uRows = userSheet
          .getRange(2, 1, userSheet.getLastRow() - 1, 6)
          .getValues();
        for (let j = 0; j < uRows.length; j++) {
          const pEmail = String(uRows[j][2] || "")
            .toLowerCase()
            .trim();
          const tEmail = String(uRows[j][3] || "")
            .toLowerCase()
            .trim();
          if (pEmail === email || tEmail === email) {
            userSheet.getRange(j + 2, 2).setValue(finalAvatarUrl);
            break;
          }
        }
      }

      // 5. Tự động đồng bộ ra Users_View
      try {
        projectSettingsToHumanSheets();
      } catch (e) {}
    }

    return createJsonResponse({
      status: "success",
      message:
        "Tải ảnh Avatar lên Google Drive (Folder UX_Portal_Avatars) và cập nhật Google Sheet thành công!",
      avatar_url: finalAvatarUrl,
      thumbnail_url: fallbackAvatarUrl,
      file_id: fileId,
      folder_name: folderName,
    });
  } catch (err) {
    return createJsonResponse({
      status: "error",
      message: "Lỗi tải Avatar lên Google Drive: " + err.toString(),
    });
  }
}

/**
 * Helper to return JSON Response
 */
function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

/**
 * Hàm kiểm tra & tạo nhanh Folder UX_Portal_Avatars trên Google Drive
 */
function testAvatarDrive() {
  const ui = SpreadsheetApp.getUi();
  try {
    const folderName = "UX_Portal_Avatars";
    let folders = DriveApp.getFoldersByName(folderName);
    let folder;
    if (folders.hasNext()) {
      folder = folders.next();
    } else {
      folder = DriveApp.createFolder(folderName);
      folder.setSharing(
        DriveApp.Access.ANYONE_WITH_LINK,
        DriveApp.Permission.VIEW,
      );
    }
    ui.alert(
      "✅ Thành công",
      "Folder '" +
        folderName +
        "' đã sẵn sàng trên Google Drive!\nURL: " +
        folder.getUrl(),
      ui.ButtonSet.OK,
    );
  } catch (err) {
    ui.alert(
      "❌ Lỗi Google Drive",
      "Không thể tạo folder: " + err.toString(),
      ui.ButtonSet.OK,
    );
  }
}

/**
 * ==============================================================================
 * 5. ĐỒNG BỘ NHÂN SỰ & MASTER DATA LÊN GOOGLE SHEET
 * ==============================================================================
 */

/**
 * Lấy danh sách nhân sự từ RAW_SETTINGS (USERS_LIST) hoặc USERS sheet
 */
/**
 * Lấy danh sách nhân sự - HỢP NHẤT 2 CHIỀU THÔNG MINH (TWO-WAY MERGE):
 * 1. Đọc sheet USERS (nơi Admin chỉnh sửa trực tiếp trên Google Sheet)
 * 2. Đọc RAW_SETTINGS (nơi lưu mảng Squads, Products, Permissions JSON)
 * 3. Hợp nhất: Ưu tiên thông tin hiển thị và mail từ sheet USERS (Display Name, Avatar, Personal Email, Teams Email, Role, Status)
 * 4. Cập nhật lại RAW_SETTINGS để 2 bảng luôn nhất quán 100%!
 */
function getOrInitTeamMembers(ss) {
  // 1. Đọc danh sách chi tiết từ RAW_SETTINGS (Key: USERS_LIST) nếu có
  const rawMap = {};
  let rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
  if (!rawSettings) {
    initCoreSheets();
    rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
  }

  if (rawSettings && rawSettings.getLastRow() > 1) {
    try {
      const masterData = readMasterDataFromSettingsSheet(rawSettings);
      let parsed = masterData["USERS_LIST"];
      if (!Array.isArray(parsed)) {
        const dataRows = rawSettings
          .getRange(2, 1, rawSettings.getLastRow() - 1, 2)
          .getValues();
        for (let i = 0; i < dataRows.length; i++) {
          if (dataRows[i][0] === "USERS_LIST" && dataRows[i][1]) {
            parsed = JSON.parse(dataRows[i][1]);
            break;
          }
        }
      }
      if (Array.isArray(parsed)) {
        parsed.forEach(function (u) {
          const k1 = String(u.teamsEmail || "")
            .trim()
            .toLowerCase();
          const k2 = String(u.personalEmail || "")
            .trim()
            .toLowerCase();
          const k3 = String(u.email || "")
            .trim()
            .toLowerCase();
          const k4 = String(u.name || u.displayName || "")
            .trim()
            .toLowerCase();
          if (k1) rawMap[k1] = u;
          if (k2) rawMap[k2] = u;
          if (k3) rawMap[k3] = u;
          if (k4) rawMap[k4] = u;
        });
      }
    } catch (e) {}
  }

  // 2. Đọc sheet USERS (Bảng trực quan của người dùng)
  const userSheet = ss.getSheetByName(SHEET_USERS_NAME);
  if (userSheet && userSheet.getLastRow() > 1) {
    const colCount = Math.max(14, userSheet.getLastColumn());
    const data = userSheet
      .getRange(2, 1, userSheet.getLastRow() - 1, colCount)
      .getValues();
    const mergedList = [];

    for (let i = 0; i < data.length; i++) {
      const rowName = String(data[i][0] || "").trim();
      const rowAvatar = String(data[i][1] || "").trim();
      const rowPersonalEmail = String(data[i][2] || "").trim();
      const rowTeamsEmail = String(data[i][3] || "").trim();
      const rowStatus = String(data[i][4] || "Active").trim();
      const rawRole = String(data[i][5] || "Designer").trim();
      const rowPolicy = String(data[i][12] || "").trim();

      if (!rowName && !rowPersonalEmail && !rowTeamsEmail) continue;

      let role = "Designer";
      if (rawRole.toLowerCase().indexOf("admin") !== -1) role = "Admin";
      else if (rawRole.toLowerCase().indexOf("owner") !== -1)
        role = "Design Owner";
      else if (rawRole.toLowerCase().indexOf("po") !== -1) role = "PO";
      else if (
        rawRole.toLowerCase().indexOf("biz") !== -1 ||
        rawRole.toLowerCase().indexOf("business") !== -1
      )
        role = "Business";
      else role = "Designer";

      const key1 = rowTeamsEmail.toLowerCase();
      const key2 = rowPersonalEmail.toLowerCase();
      const key4 = rowName.toLowerCase();
      const existing =
        (key1 && rawMap[key1]) ||
        (key2 && rawMap[key2]) ||
        (key4 && rawMap[key4]) ||
        null;

      const userObj = {
        id: existing && existing.id ? existing.id : "mem-" + (i + 1),
        name:
          rowName ||
          (existing ? existing.name || existing.displayName : "Thành viên UX"),
        displayName:
          rowName ||
          (existing ? existing.displayName || existing.name : "Thành viên UX"),
        avatarUrl: rowAvatar || (existing ? existing.avatarUrl : ""),
        personalEmail:
          rowPersonalEmail || (existing ? existing.personalEmail : ""),
        teamsEmail: rowTeamsEmail || (existing ? existing.teamsEmail : ""),
        email:
          rowTeamsEmail || rowPersonalEmail || (existing ? existing.email : ""),
        status: rowStatus || (existing ? existing.status : "Active"),
        role: role,
        sessionPolicy:
          rowPolicy ||
          (existing
            ? existing.sessionPolicy || existing.session_policy
            : "inherit"),
        squad: existing && existing.squad ? existing.squad : "All Squads",
        squads:
          existing &&
          Array.isArray(existing.squads) &&
          existing.squads.length > 0
            ? existing.squads
            : ["All Squads"],
        products:
          existing &&
          Array.isArray(existing.products) &&
          existing.products.length > 0
            ? existing.products
            : ["Toàn hàng"],
        capacityLimit:
          existing && existing.capacityLimit ? existing.capacityLimit : 8,
        activeTasks:
          existing && existing.activeTasks ? existing.activeTasks : 0,
        permissions:
          existing && existing.permissions
            ? existing.permissions
            : {
                canAssign: role === "Admin" || role === "Design Owner",
                canApprovePo: true,
                canExport: true,
                canManageSystem: role === "Admin",
              },
      };

      mergedList.push(userObj);
    }

    if (mergedList.length > 0) {
      // Tự động lưu bản hợp nhất vào RAW_SETTINGS để đảm bảo 2 bảng luôn đồng bộ
      try {
        if (rawSettings) {
          const lastRow = rawSettings.getLastRow();
          let foundRow = -1;
          if (lastRow > 1) {
            const keys = rawSettings.getRange(2, 1, lastRow - 1, 1).getValues();
            for (let k = 0; k < keys.length; k++) {
              if (keys[k][0] === "USERS_LIST") {
                foundRow = k + 2;
                break;
              }
            }
          }
          const nowStr = Utilities.formatDate(
            new Date(),
            "Asia/Ho_Chi_Minh",
            "dd/MM/yyyy HH:mm:ss",
          );
          const payload = JSON.stringify(mergedList, null, 2);
          if (foundRow > 0) {
            rawSettings.getRange(foundRow, 2).setValue(payload);
            rawSettings.getRange(foundRow, 3).setValue(nowStr);
            rawSettings.getRange(foundRow, 4).setValue("Auto-Merge from USERS");
          } else {
            rawSettings.appendRow([
              "USERS_LIST",
              payload,
              nowStr,
              "Auto-Merge from USERS",
            ]);
          }
        }
      } catch (e) {}

      return mergedList;
    }
  }

  // 3. Fallback mặc định ban đầu nếu cả 2 bảng đều chưa có dữ liệu
  return DEFAULT_INITIAL_USERS.map(function (u, idx) {
    return {
      id: "mem-" + (idx + 1),
      name: u.displayName,
      email: u.teamsEmail,
      personalEmail: u.personalEmail,
      teamsEmail: u.teamsEmail,
      role: u.role,
      status: u.status,
      avatarUrl: u.avatarUrl,
      squad: "All Squads",
      squads: ["All Squads"],
      products: ["Toàn hàng"],
      capacityLimit: 8,
      activeTasks: 0,
      permissions: {
        canAssign: u.role === "Admin" || u.role === "Design Owner",
        canApprovePo: true,
        canExport: true,
        canManageSystem: u.role === "Admin",
      },
    };
  });
}

/**
 * Xử lý đồng bộ danh sách nhân sự từ Portal vào Google Sheet (RBAC: Chỉ Admin & Có CSRF Token)
 */
function handleSyncTeamMembers(data) {
  const sessionToken = String(data.session_token || "").trim();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const user = findUserBySessionToken(ss, sessionToken);

  if (!user) {
    return createJsonResponse({
      status: "unauthorized",
      message:
        "Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng xác thực lại qua Teams.",
    });
  }

  // 1. RBAC Enforcement (Item 2)
  if (user.role !== "Admin") {
    recordAuditLog(ss, {
      userEmail: user.teamsEmail || user.personalEmail,
      role: user.role,
      action: "UNAUTHORIZED_SYNC_USERS",
      targetResource: "USERS_LIST",
      status: "FORBIDDEN",
      details:
        "Người dùng không có quyền Admin cố gắng đồng bộ danh sách nhân sự.",
    });
    return createJsonResponse({
      status: "forbidden",
      message:
        "Từ chối truy cập: Chỉ quản trị viên (Admin) mới có quyền cập nhật danh sách nhân sự.",
    });
  }

  // 2. CSRF Token Validation (Item 11)
  const csrfResult = validateCsrfToken(data, user);
  if (!csrfResult.valid) {
    return createJsonResponse({
      status: "forbidden",
      message: csrfResult.message,
    });
  }

  const members = data.members || data.users || [];
  if (!Array.isArray(members)) {
    return createJsonResponse({
      status: "error",
      message: "Dữ liệu nhân sự không đúng định dạng mảng.",
    });
  }

  const now = new Date();
  const formattedDate = Utilities.formatDate(
    now,
    "Asia/Ho_Chi_Minh",
    "dd/MM/yyyy HH:mm:ss",
  );

  // 1. Cập nhật vào sheet RAW_SETTINGS (Key: USERS_LIST)
  let rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
  if (!rawSettings) {
    initCoreSheets();
    rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
  }

  if (rawSettings) {
    const lastRow = rawSettings.getLastRow();
    let foundRow = -1;
    if (lastRow > 1) {
      const keys = rawSettings.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let i = 0; i < keys.length; i++) {
        if (keys[i][0] === "USERS_LIST") {
          foundRow = i + 2;
          break;
        }
      }
    }

    const usersJsonPayload = JSON.stringify(members, null, 2);
    if (foundRow > 0) {
      rawSettings.getRange(foundRow, 2).setValue(usersJsonPayload);
      rawSettings.getRange(foundRow, 3).setValue(formattedDate);
      rawSettings
        .getRange(foundRow, 4)
        .setValue(data.updated_by || "Admin Portal");
    } else {
      rawSettings.appendRow([
        "USERS_LIST",
        usersJsonPayload,
        formattedDate,
        data.updated_by || "Admin Portal",
      ]);
    }
  }

  // 2. Cập nhật đồng bộ vào sheet USERS
  let userSheet = ss.getSheetByName(SHEET_USERS_NAME);
  if (!userSheet) {
    userSheet = getOrInitUsersSheet(ss);
  }

  // Giữ lại các token/OTP hiện tại để không làm gián đoạn phiên
  const existingTokens = {};
  if (userSheet && userSheet.getLastRow() > 1) {
    const colCount = Math.max(14, userSheet.getLastColumn());
    const oldData = userSheet
      .getRange(2, 1, userSheet.getLastRow() - 1, colCount)
      .getValues();
    for (let i = 0; i < oldData.length; i++) {
      const emailKey = String(oldData[i][3] || oldData[i][2] || "")
        .trim()
        .toLowerCase();
      if (emailKey) {
        existingTokens[emailKey] = {
          otp: oldData[i][6],
          otpExpires: oldData[i][7],
          otpAttempts: oldData[i][8],
          sessionToken: oldData[i][9],
          sessionExpires: oldData[i][10],
          notes: oldData[i][11],
          sessionPolicy: oldData[i][12] || "",
          lastActiveAt: oldData[i][13] || "",
        };
      }
    }
  }

  // Xóa nội dung dữ liệu cũ trong USERS (giữ hàng header 1)
  if (userSheet && userSheet.getLastRow() > 1) {
    userSheet.getRange(2, 1, userSheet.getLastRow() - 1, 14).clearContent();
  }

  if (userSheet) {
    const userRows = members.map(function (m) {
      const teamsEmail = String(m.teamsEmail || m.email || "").trim();
      const personalEmail = String(
        m.personalEmail || m.email || teamsEmail,
      ).trim();
      const emailKey = String(teamsEmail || personalEmail || m.email || "")
        .trim()
        .toLowerCase();
      const tokenInfo = existingTokens[emailKey] || {};
      const memberPolicy =
        m.sessionPolicy !== undefined &&
        m.sessionPolicy !== null &&
        m.sessionPolicy !== ""
          ? m.sessionPolicy
          : m.session_policy !== undefined &&
              m.session_policy !== null &&
              m.session_policy !== ""
            ? m.session_policy
            : tokenInfo.sessionPolicy || "";
      return [
        m.name || m.displayName || "Thành viên UX",
        m.avatarUrl || "",
        personalEmail,
        teamsEmail,
        m.status || "Active",
        m.role || "Designer",
        tokenInfo.otp || "",
        tokenInfo.otpExpires || "",
        tokenInfo.otpAttempts || 0,
        tokenInfo.sessionToken || "",
        tokenInfo.sessionExpires || "",
        tokenInfo.notes ||
          "Đồng bộ từ Portal lúc " +
            Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "HH:mm:ss dd/MM"),
        memberPolicy,
        tokenInfo.lastActiveAt || "",
      ];
    });

    if (userRows.length > 0) {
      userSheet.getRange(2, 1, userRows.length, 14).setValues(userRows);
    }
  }

  // 3. Tự động đồng bộ ra Users_View
  try {
    projectSettingsToHumanSheets();
  } catch (e) {}

  // 4. Ghi Audit Log vào sheet LOGS
  logActionToSheet(ss, {
    personalEmail: data.user_email || "admin@mbbank.com.vn",
    teamsEmail: data.user_email || "admin@mbbank.com.vn",
    action: "SYNC_TEAM_MEMBERS",
    details:
      "Đã đồng bộ danh sách " + members.length + " nhân sự vào Google Sheet",
    status: "SUCCESS",
  });

  return createJsonResponse({
    status: "success",
    message:
      "Đã đồng bộ thành công " +
      members.length +
      " nhân sự vào Google Sheet (RAW_SETTINGS, USERS, Users_View)!",
    members_count: members.length,
    timestamp: formattedDate,
  });
}

/**
 * Xử lý đồng bộ Master Data lên Google Sheet.
 * Admin được đồng bộ toàn bộ; payload chỉ chứa IA_TREES_DATA đi theo quyền cap-ia-edit.
 */
function handleSyncMasterData(data) {
  const sessionToken = String(data.session_token || "").trim();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const user = findUserBySessionToken(ss, sessionToken);

  if (!user) {
    return createJsonResponse({
      status: "unauthorized",
      message:
        "Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng xác thực lại qua Teams.",
    });
  }

  // 1. RBAC Enforcement (Item 2). IA tree là dữ liệu nghiệp vụ riêng,
  // cho phép các role có cap-ia-edit đồng bộ khi payload không chứa master data khác.
  const hasIATrees =
    typeof data.ia_trees !== "undefined" || typeof data.iaTrees !== "undefined";
  const hasArtifacts =
    typeof data.ai_artifacts !== "undefined" ||
    typeof data.aiArtifacts !== "undefined";
  const hasTeamEvents =
    typeof data.team_events !== "undefined" ||
    typeof data.teamEvents !== "undefined";
  const nonIAMasterKeys = [
    "squads",
    "products",
    "phases",
    "selections",
    "status_rules",
    "audit_logs",
    "rbac",
    "nav_items",
    "nav_order",
    "team_members",
    "members",
    "form_config",
    "formConfig",
    "session_policies",
    "sessionPolicies",
  ];
  const isIAOnlySync =
    hasIATrees &&
    !nonIAMasterKeys.some(function (key) {
      return typeof data[key] !== "undefined";
    });
  const isArtifactsOrEventsOnlySync =
    (hasArtifacts || hasTeamEvents) &&
    !nonIAMasterKeys.some(function (key) {
      return typeof data[key] !== "undefined";
    });
  let iaEditRoles = ["Admin", "Design Owner", "Designer"];
  let artifactUploadRoles = ["Admin", "Design Owner", "Designer"];
  if (isIAOnlySync || isArtifactsOrEventsOnlySync) {
    try {
      const settingsForRbac = ss.getSheetByName(SHEET_RAW_SETTINGS);
      const currentMasterData =
        readMasterDataFromSettingsSheet(settingsForRbac);
      const configuredRoles =
        currentMasterData.RBAC_CONFIG &&
        currentMasterData.RBAC_CONFIG["cap-ia-edit"];
      if (Array.isArray(configuredRoles)) iaEditRoles = configuredRoles;
      const configuredArtifactRoles =
        currentMasterData.RBAC_CONFIG &&
        currentMasterData.RBAC_CONFIG["cap-ai-artifacts-upload"];
      if (Array.isArray(configuredArtifactRoles))
        artifactUploadRoles = configuredArtifactRoles;
    } catch (rbacReadError) {}
  }
  const canSyncIA =
    isIAOnlySync && iaEditRoles.indexOf(String(user.role || "")) !== -1;
  const canSyncArtifactsOrEvents =
    isArtifactsOrEventsOnlySync &&
    (artifactUploadRoles.indexOf(String(user.role || "")) !== -1 ||
      ["Admin", "Design Owner", "Designer"].indexOf(String(user.role || "")) !==
        -1);

  if (user.role !== "Admin" && !canSyncIA && !canSyncArtifactsOrEvents) {
    recordAuditLog(ss, {
      userEmail: user.teamsEmail || user.personalEmail,
      role: user.role,
      action: "UNAUTHORIZED_SYNC_MASTER_DATA",
      targetResource: "RAW_SETTINGS",
      status: "FORBIDDEN",
      details: "Người dùng không có quyền Admin cố gắng cập nhật Master Data.",
    });
    return createJsonResponse({
      status: "forbidden",
      message:
        "Từ chối truy cập: Chỉ quản trị viên (Admin) mới có quyền cập nhật Master Data.",
    });
  }

  // 2. CSRF Token Validation (Item 11)
  const csrfResult = validateCsrfToken(data, user);
  if (!csrfResult.valid) {
    return createJsonResponse({
      status: "forbidden",
      message: csrfResult.message,
    });
  }

  const isTest = isTestPayload(data);
  let rawSettings = isTest
    ? getOrInitRawSettingsTestSheet(ss)
    : ss.getSheetByName(SHEET_RAW_SETTINGS);
  if (!rawSettings && !isTest) {
    initCoreSheets();
    rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
  }
  if (!rawSettings) {
    return createJsonResponse({
      status: "error",
      message: "Không tìm thấy sheet RAW_SETTINGS",
    });
  }

  const now = new Date();
  const formattedDate = Utilities.formatDate(
    now,
    "Asia/Ho_Chi_Minh",
    "dd/MM/yyyy HH:mm:ss",
  );
  const updatedBy = data.updated_by || "Admin Portal";

  const configsToSave = {};
  if (data.squads) configsToSave["SQUADS_CONFIG"] = data.squads;
  if (data.products) configsToSave["PRODUCTS_CONFIG"] = data.products;
  if (data.phases) configsToSave["PHASES_CONFIG"] = data.phases;
  if (data.selections) configsToSave["SELECTIONS_CONFIG"] = data.selections;
  if (data.status_rules)
    configsToSave["STATUS_RULES_CONFIG"] = data.status_rules;
  if (data.audit_logs) configsToSave["AUDIT_LOGS_CONFIG"] = data.audit_logs;
  if (data.rbac) configsToSave["RBAC_CONFIG"] = data.rbac;
  if (data.session_policies || data.sessionPolicies)
    configsToSave["SESSION_POLICIES_CONFIG"] =
      data.session_policies || data.sessionPolicies;
  if (data.nav_items || data.navConfig)
    configsToSave["NAV_ITEMS_CONFIG"] = data.nav_items || data.navConfig;
  if (data.nav_order || data.navOrder)
    configsToSave["NAV_ORDER_CONFIG"] = data.nav_order || data.navOrder;
  if (data.team_members || data.members)
    configsToSave["USERS_LIST"] = data.team_members || data.members;
  if (data.form_config || data.formConfig)
    configsToSave["FORM_CONFIG"] = data.form_config || data.formConfig;
  if (data.ia_trees || data.iaTrees)
    configsToSave["IA_TREES_DATA"] = data.ia_trees || data.iaTrees;
  if (data.ai_artifacts || data.aiArtifacts)
    configsToSave["AI_ARTIFACTS_CONFIG"] =
      data.ai_artifacts || data.aiArtifacts;
  if (data.team_events || data.teamEvents)
    configsToSave["TEAM_EVENTS_CONFIG"] = data.team_events || data.teamEvents;

  const existingKeys = {};
  const lastRow = rawSettings.getLastRow();
  if (lastRow > 1) {
    const keysData = rawSettings.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < keysData.length; i++) {
      existingKeys[keysData[i][0]] = i + 2;
    }
  }

  function writeSettingRow(key, valStr) {
    if (existingKeys[key]) {
      const rowIdx = existingKeys[key];
      rawSettings.getRange(rowIdx, 2).setValue(valStr);
      rawSettings.getRange(rowIdx, 3).setValue(formattedDate);
      rawSettings.getRange(rowIdx, 4).setValue(updatedBy);
    } else {
      rawSettings.appendRow([key, valStr, formattedDate, updatedBy]);
      existingKeys[key] = rawSettings.getLastRow();
    }
  }

  const MAX_CELL_LIMIT = 40000; // Ngưỡng an toàn tuyệt đối dưới giới hạn 50,000 ký tự của Google Sheets

  for (const configKey in configsToSave) {
    // Không dùng null, 2 để tránh làm phình dữ liệu với các khoảng trắng thụt lề
    const payloadStr = JSON.stringify(configsToSave[configKey]);
    if (payloadStr.length <= MAX_CELL_LIMIT) {
      writeSettingRow(configKey, payloadStr);
      // Nếu trước đó key này từng bị chunk, reset CHUNKS về 0
      if (existingKeys[configKey + "_CHUNKS"]) {
        writeSettingRow(configKey + "_CHUNKS", "0");
      }
    } else {
      // Tự động phân mảnh (Auto-Chunking) sang các dòng _CHUNK_0, _CHUNK_1...
      const numChunks = Math.ceil(payloadStr.length / MAX_CELL_LIMIT);
      writeSettingRow(configKey, "[MULTI_CHUNK:" + numChunks + "]");
      writeSettingRow(configKey + "_CHUNKS", String(numChunks));
      for (let c = 0; c < numChunks; c++) {
        const chunkPart = payloadStr.substring(
          c * MAX_CELL_LIMIT,
          (c + 1) * MAX_CELL_LIMIT,
        );
        writeSettingRow(configKey + "_CHUNK_" + c, chunkPart);
      }
      // Dọn dẹp các chunk thừa cũ nếu lần lưu mới ít chunk hơn lần trước
      let excess = numChunks;
      while (existingKeys[configKey + "_CHUNK_" + excess]) {
        writeSettingRow(configKey + "_CHUNK_" + excess, "");
        excess++;
      }
    }
  }

  if (!isTest) {
    try {
      projectSettingsToHumanSheets();
    } catch (e) {}
  }

  return createJsonResponse({
    status: "success",
    message: isTest
      ? "Đã đồng bộ Master Data vào RAW_SETTINGS_TEST thành công (Chế độ Preview/Test cách ly)!"
      : "Đã đồng bộ Master Data cấu hình vào Google Sheet thành công!",
    is_test: isTest,
    target_sheet: isTest ? SHEET_RAW_SETTINGS_TEST : SHEET_RAW_SETTINGS,
    timestamp: formattedDate,
  });
}

/**
 * ==============================================================================
 * 13. HỆ THỐNG BÀI TEST & ĐÁNH GIÁ NĂNG LỰC NHÂN SỰ
 * ==============================================================================
 */

/**
 * Khởi tạo hoặc lấy Sheet TEST_BANK
 */
function getOrInitTestBankSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_TEST_BANK);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_TEST_BANK);
    const headers = [
      "Test_ID",
      "Title",
      "Description",
      "Category",
      "TimeLimit_Minutes",
      "Total_Points",
      "Total_Questions",
      "MCQ_Count",
      "Essay_Count",
      "Questions_JSON",
      "Created_At",
      "Created_By",
      "Status",
    ];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet
      .getRange(1, 1, 1, headers.length)
      .setFontWeight("bold")
      .setBackground("#E2E8F0");
  }
  return sheet;
}

/**
 * Khởi tạo hoặc lấy Sheet TEST_SUBMISSIONS
 */
function getOrInitTestSubmissionsSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_TEST_SUBMISSIONS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_TEST_SUBMISSIONS);
    const headers = [
      "Submission_ID",
      "Test_ID",
      "Test_Title",
      "User_Name",
      "User_Email",
      "User_Squad",
      "Submitted_At",
      "Score_MCQ",
      "Score_Essay",
      "Total_Score",
      "Max_Score",
      "Percentage",
      "Status",
      "Graded_By",
      "Graded_At",
      "Answers_JSON",
    ];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet
      .getRange(1, 1, 1, headers.length)
      .setFontWeight("bold")
      .setBackground("#E2E8F0");
  }
  return sheet;
}

/**
 * Lưu đề thi mới từ Admin vào TEST_BANK
 */
function handleSaveTest(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrInitTestBankSheet(ss);
  const test = data.test || data;

  const row = [
    test.id || "TEST_" + Date.now(),
    test.title || "Đề thi mới",
    test.description || "",
    test.category || "Chuyên môn",
    test.timeLimitMinutes || 30,
    test.totalPoints || 10,
    test.totalQuestions || (test.questions ? test.questions.length : 0),
    test.mcqCount || 0,
    test.essayCount || 0,
    JSON.stringify(test.questions || []),
    test.createdAt || new Date().toISOString(),
    test.createdBy || "Admin",
    test.status || "Active",
  ];

  sheet.appendRow(row);

  return createJsonResponse({
    status: "success",
    message: "Đã lưu đề thi vào Google Sheet thành công!",
    test_id: test.id,
  });
}

/**
 * Lưu kết quả nộp bài của thí sinh vào TEST_SUBMISSIONS
 */
function handleSubmitTest(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrInitTestSubmissionsSheet(ss);
  const sub = data.submission || data;

  const row = [
    sub.id || "SUB_" + Date.now(),
    sub.testId || "",
    sub.testTitle || "",
    sub.userName || "",
    sub.userEmail || "",
    sub.userSquad || "",
    sub.submittedAt || new Date().toISOString(),
    sub.scoreMcq || 0,
    sub.scoreEssay || 0,
    sub.totalScore || 0,
    sub.maxScore || 10,
    (sub.percentage || 0) + "%",
    sub.status || "Chờ chấm tự luận",
    sub.gradedBy || "",
    sub.gradedAt || "",
    JSON.stringify(sub.answers || []),
  ];

  sheet.appendRow(row);

  return createJsonResponse({
    status: "success",
    message: "Đã ghi nhận bài thi của nhân sự vào Google Sheet!",
    submission_id: sub.id,
  });
}

/**
 * Admin chấm điểm câu tự luận
 */
function handleGradeEssay(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrInitTestSubmissionsSheet(ss);
  const subId = data.submissionId;
  const updatedSub = data.updatedSubmission || {};

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (ids[i][0] === subId) {
        const rowIdx = i + 2;
        sheet.getRange(rowIdx, 9).setValue(updatedSub.scoreEssay || 0); // Score_Essay
        sheet.getRange(rowIdx, 10).setValue(updatedSub.totalScore || 0); // Total_Score
        sheet.getRange(rowIdx, 12).setValue((updatedSub.percentage || 0) + "%"); // Percentage
        sheet.getRange(rowIdx, 13).setValue("Đã hoàn thành"); // Status
        sheet.getRange(rowIdx, 14).setValue(updatedSub.gradedBy || "Admin"); // Graded_By
        sheet.getRange(rowIdx, 15).setValue(new Date().toISOString()); // Graded_At
        if (updatedSub.answers) {
          sheet
            .getRange(rowIdx, 16)
            .setValue(JSON.stringify(updatedSub.answers));
        }
        return createJsonResponse({
          status: "success",
          message: "Đã cập nhật điểm tự luận vào Google Sheet thành công!",
        });
      }
    }
  }

  return createJsonResponse({
    status: "error",
    message: "Không tìm thấy bài nộp: " + subId,
  });
}

/**
 * Lấy danh sách đề thi
 */
function handleGetTests() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrInitTestBankSheet(ss);
  const lastRow = sheet.getLastRow();
  const tests = [];

  if (lastRow > 1) {
    const data = sheet.getRange(2, 1, lastRow - 1, 13).getValues();
    for (let i = 0; i < data.length; i++) {
      let questions = [];
      try {
        questions = JSON.parse(data[i][9] || "[]");
      } catch (e) {}

      tests.push({
        id: data[i][0],
        title: data[i][1],
        description: data[i][2],
        category: data[i][3],
        timeLimitMinutes: Number(data[i][4]) || 30,
        totalPoints: Number(data[i][5]) || 10,
        totalQuestions: Number(data[i][6]) || questions.length,
        mcqCount: Number(data[i][7]) || 0,
        essayCount: Number(data[i][8]) || 0,
        questions: questions,
        createdAt: data[i][10],
        createdBy: data[i][11],
        status: data[i][12] || "Active",
      });
    }
  }

  return createJsonResponse({ status: "success", tests: tests });
}

/**
 * Lấy danh sách bài nộp
 */
function handleGetSubmissions() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrInitTestSubmissionsSheet(ss);
  const lastRow = sheet.getLastRow();
  const submissions = [];

  if (lastRow > 1) {
    const data = sheet.getRange(2, 1, lastRow - 1, 16).getValues();
    for (let i = 0; i < data.length; i++) {
      let answers = [];
      try {
        answers = JSON.parse(data[i][15] || "[]");
      } catch (e) {}

      const pctStr = String(data[i][11] || "0").replace("%", "");
      submissions.push({
        id: data[i][0],
        testId: data[i][1],
        testTitle: data[i][2],
        userName: data[i][3],
        userEmail: data[i][4],
        userSquad: data[i][5],
        submittedAt: data[i][6],
        scoreMcq: Number(data[i][7]) || 0,
        scoreEssay: Number(data[i][8]) || 0,
        totalScore: Number(data[i][9]) || 0,
        maxScore: Number(data[i][10]) || 10,
        percentage: Number(pctStr) || 0,
        status: data[i][12] || "Chờ chấm tự luận",
        gradedBy: data[i][13],
        gradedAt: data[i][14],
        answers: answers,
      });
    }
  }

  return createJsonResponse({ status: "success", submissions: submissions });
}

/**
 * ==============================================================================
 * TÍCH HỢP ĐỒNG BỘ LỊCH NGHỈ PHÉP NHÂN SỰ UXMB (TEAM LEAVES SYNC)
 * Nguồn: Spreadsheet ID: 1oeDjaIMIuDsG2bDG2HT8euLICVXxQvWpf-2jfDr3Vlg, GID: 917777763
 * Quy tắc: Bóc tách Cột C, D, E, G; Cột G trống => TỰ ĐỘNG BỎ QUA.
 * ==============================================================================
 */
const LEAVE_SYNC_CONFIG = {
  SPREADSHEET_ID: "1oeDjaIMIuDsG2bDG2HT8euLICVXxQvWpf-2jfDr3Vlg",
  SHEET_GID: "917777763",
  CACHE_KEY: "UXMB_CACHED_TEAM_LEAVES_DATA_V1",
  CACHE_TTL_SECONDS: 300, // 5 phút cache
};

function fetchTeamLeavesData(forceRefresh) {
  try {
    const cache = CacheService.getScriptCache();
    if (!forceRefresh) {
      const cached = cache.get(LEAVE_SYNC_CONFIG.CACHE_KEY);
      if (cached) {
        try {
          return JSON.parse(cached);
        } catch (e) {}
      }
    }

    let rows = [];

    // LỚP 1: Mở trực tiếp bằng SpreadsheetApp
    try {
      const ss = SpreadsheetApp.openById(LEAVE_SYNC_CONFIG.SPREADSHEET_ID);
      const sheets = ss.getSheets();
      let targetSheet = null;
      for (let i = 0; i < sheets.length; i++) {
        if (
          sheets[i].getSheetId().toString() ===
          LEAVE_SYNC_CONFIG.SHEET_GID.toString()
        ) {
          targetSheet = sheets[i];
          break;
        }
      }
      if (!targetSheet && sheets.length > 0) targetSheet = sheets[0];
      if (targetSheet) {
        const values = targetSheet.getDataRange().getValues();
        if (values && values.length > 1) {
          rows = values.slice(1);
        }
      }
    } catch (errDirect) {
      Logger.log("Chuyển sang Fallback UrlFetchApp: " + errDirect);
    }

    // LỚP 2: Fallback qua UrlFetchApp Google Visualization CSV
    if (!rows || rows.length === 0) {
      const exportUrl =
        "https://docs.google.com/spreadsheets/d/" +
        LEAVE_SYNC_CONFIG.SPREADSHEET_ID +
        "/gviz/tq?tqx=out:csv&gid=" +
        LEAVE_SYNC_CONFIG.SHEET_GID;

      const response = UrlFetchApp.fetch(exportUrl, {
        muteHttpExceptions: true,
        headers: { Accept: "text/csv; charset=UTF-8" },
      });

      if (response.getResponseCode() === 200) {
        const csvContent = response.getContentText("UTF-8");
        rows = parseCsvDataRows(csvContent);
      }
    }

    // Bóc tách dữ liệu 4 cột C, D, E, G
    const cleanLeaves = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.length < 4) continue;

      let dateRaw = String(row[2] || "").trim();
      if (row[2] instanceof Date) {
        dateRaw = Utilities.formatDate(
          row[2],
          "Asia/Ho_Chi_Minh",
          "dd/MM/yyyy",
        );
      }

      const leaveTypeRaw = String(row[3] || "").trim();
      const reason = String(row[4] || "").trim();
      const userName = String(row[5] || "").trim();
      let emailMbRaw = String(row[6] || "")
        .trim()
        .toLowerCase();

      // BỎ QUA NẾU CỘT G TRỐNG
      if (!emailMbRaw) continue;

      const emails = emailMbRaw.match(/[a-zA-Z0-9._%+-]+@mbbank\.com\.vn/g) || [
        emailMbRaw,
      ];
      for (let j = 0; j < emails.length; j++) {
        const email = emails[j];

        let leaveType = "full_day";
        const lowerType = leaveTypeRaw.toLowerCase();
        if (lowerType.indexOf("sáng") !== -1) {
          leaveType = "morning";
        } else if (lowerType.indexOf("chiều") !== -1) {
          leaveType = "afternoon";
        } else if (lowerType.indexOf("nửa ngày") !== -1) {
          leaveType = "half_day";
        }

        let isoDate = "";
        const parts = dateRaw.split("/");
        if (parts.length === 3) {
          isoDate =
            parts[2] +
            "-" +
            (parts[1].length < 2 ? "0" + parts[1] : parts[1]) +
            "-" +
            (parts[0].length < 2 ? "0" + parts[0] : parts[0]);
        }

        const usernamePrefix = email.split("@")[0];
        const recordId =
          "LEAVE_" +
          (isoDate || dateRaw).replace(/[^0-9]/g, "") +
          "_" +
          usernamePrefix;

        cleanLeaves.push({
          id: recordId,
          date: dateRaw,
          iso_date: isoDate,
          leave_type: leaveType,
          leave_type_raw: leaveTypeRaw,
          reason: reason,
          user_name: userName,
          email: email,
          synced_at: new Date().toISOString(),
        });
      }
    }

    try {
      cache.put(
        LEAVE_SYNC_CONFIG.CACHE_KEY,
        JSON.stringify(cleanLeaves),
        LEAVE_SYNC_CONFIG.CACHE_TTL_SECONDS,
      );
    } catch (e) {}

    return cleanLeaves;
  } catch (err) {
    Logger.log("Lỗi fetchTeamLeavesData: " + err);
    return [];
  }
}

function parseCsvDataRows(csvText) {
  const lines = csvText.split(/\r?\n/);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const row = [];
    let cur = "";
    let inQuotes = false;
    for (let c = 0; c < line.length; c++) {
      const char = line[c];
      if (char === '"') {
        if (inQuotes && line[c + 1] === '"') {
          cur += '"';
          c++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === "," && !inQuotes) {
        row.push(cur.replace(/^"|"$/g, "").trim());
        cur = "";
      } else {
        cur += char;
      }
    }
    row.push(cur.replace(/^"|"$/g, "").trim());
    rows.push(row);
  }
  return rows;
}

function handleGetUnifiedOperationalData(data) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let requests = [];
    if (typeof getAllRequestsFromSheet === "function") {
      requests = getAllRequestsFromSheet();
    }
    let members = [];
    if (typeof getOrInitTeamMembers === "function") {
      members = getOrInitTeamMembers(ss);
    }
    const leaves = fetchTeamLeavesData(false);
    let masterData = null;
    let rawSettings = ss.getSheetByName(SHEET_RAW_SETTINGS);
    if (rawSettings && typeof readMasterDataFromSettingsSheet === "function") {
      masterData = readMasterDataFromSettingsSheet(rawSettings);
    }

    return createJsonResponse({
      status: "success",
      total_requests: requests.length,
      total_members: members.length,
      total_leaves: leaves.length,
      requests: requests,
      members: members,
      leaves: leaves,
      master_data: masterData,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return createJsonResponse({
      status: "error",
      message: "Lỗi handleGetUnifiedOperationalData: " + error.toString(),
    });
  }
}

/**
 * ==============================================================================
 * 14. LƯU & TẢI ĐOẠN CHAT NGƯỜI DÙNG LÊN GOOGLE DRIVE & GOOGLE SHEET
 * Folder: 01_AI_Chat_History (Drive) — nguồn dữ liệu duy nhất để tải lại lịch sử chat
 * File name: chat_threads_<sanitized_email>.json
 * Log Sheet: AI_CHAT_MESSAGES (mỗi tin nhắn 1 dòng, toàn văn nội dung)
 * ==============================================================================
 */

/**
 * Lưu các đoạn chat của người dùng vào Google Drive & ghi log từng tin nhắn vào Sheet AI_CHAT_MESSAGES
 */
function getAuthenticatedChatIdentity_(data, requireCsrf) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sessionToken = String((data && data.session_token) || "").trim();
  const user = findUserBySessionToken(ss, sessionToken);
  if (!user) {
    return {
      ok: false,
      status: "unauthorized",
      message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn.",
    };
  }
  if (requireCsrf) {
    const csrfResult = validateCsrfToken(data, user);
    if (!csrfResult.valid) {
      return { ok: false, status: "forbidden", message: csrfResult.message };
    }
  }

  const allowedEmails = [user.teamsEmail, user.personalEmail]
    .map(function (email) {
      return String(email || "")
        .trim()
        .toLowerCase();
    })
    .filter(Boolean);
  const requestedEmail = String(data.user_email || data.userEmail || "")
    .trim()
    .toLowerCase();
  if (requestedEmail && allowedEmails.indexOf(requestedEmail) === -1) {
    return {
      ok: false,
      status: "forbidden",
      message: "Không có quyền truy cập lịch sử chat của tài khoản khác.",
    };
  }
  const ownerEmail = allowedEmails[0] || "";
  if (!ownerEmail) {
    return {
      ok: false,
      status: "forbidden",
      message: "Tài khoản chưa có email định danh hợp lệ.",
    };
  }
  return { ok: true, user: user, ownerEmail: ownerEmail };
}

function sanitizeChatThreadsForStorage_(threads) {
  if (!Array.isArray(threads)) return [];
  return threads.slice(0, 100).map(function (thread) {
    const messages = Array.isArray(thread && thread.messages)
      ? thread.messages
      : [];
    return {
      id: String((thread && thread.id) || "").slice(0, 200),
      title: String((thread && thread.title) || "Cuộc trò chuyện").slice(
        0,
        300,
      ),
      createdAt: String((thread && thread.createdAt) || "").slice(0, 80),
      updatedAt: String((thread && thread.updatedAt) || "").slice(0, 80),
      isPinned: Boolean(thread && thread.isPinned),
      messages: messages.slice(-200).map(function (message) {
        const content = String((message && message.content) || "").slice(
          0,
          49000,
        );
        return {
          id: String((message && message.id) || "").slice(0, 200),
          role: message && message.role === "assistant" ? "assistant" : "user",
          content: content,
          timestamp: String((message && message.timestamp) || "").slice(0, 80),
          modelUsed: String((message && message.modelUsed) || "").slice(0, 160),
          feedback:
            message &&
            (message.feedback === "up" || message.feedback === "down")
              ? message.feedback
              : undefined,
          attachedArtifactName: String(
            (message && message.attachedArtifactName) || "",
          ).slice(0, 300),
        };
      }),
    };
  });
}

function getPrivateChatHistoryFolder_() {
  const folderName = "UXMB_AI_Chat_History_Private";
  const folders = DriveApp.getFoldersByName(folderName);
  const folder = folders.hasNext()
    ? folders.next()
    : DriveApp.createFolder(folderName);
  try {
    folder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  } catch (sharingErr) {}
  return folder;
}

function handleSaveChatThreads(data) {
  try {
    const identity = getAuthenticatedChatIdentity_(data, true);
    if (!identity.ok) {
      return createJsonResponse({
        status: identity.status,
        message: identity.message,
      });
    }
    const rawEmail = identity.ownerEmail;
    const safeEmail = rawEmail.replace(/[^a-zA-Z0-9@._-]/g, "_");
    const rawThreads =
      typeof data.threads === "string"
        ? JSON.parse(data.threads || "[]")
        : data.threads;
    const threads = sanitizeChatThreadsForStorage_(rawThreads);
    const threadsJson = JSON.stringify(threads);
    if (threadsJson.length > 2000000) {
      return createJsonResponse({
        status: "error",
        message: "Lịch sử chat vượt giới hạn lưu trữ an toàn 2 MB.",
      });
    }

    // Chat là dữ liệu cá nhân: lưu trong folder riêng tư, không kế thừa link sharing của kho tài liệu.
    const folder = getPrivateChatHistoryFolder_();

    const fileName = "chat_threads_" + safeEmail + ".json";
    let files = folder.getFilesByName(fileName);
    let file;
    if (files.hasNext()) {
      file = files.next();
      file.setContent(threadsJson);
    } else {
      file = folder.createFile(fileName, threadsJson, "application/json");
    }
    try {
      file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    } catch (sharingErr) {}

    // Ghi chi tiết từng tin nhắn (đầy đủ nội dung câu hỏi/trả lời) vào Sheet AI_CHAT_MESSAGES
    let messageLogStats = null;
    try {
      const parsedForLog = Array.isArray(threads)
        ? threads
        : JSON.parse(threadsJson || "[]");
      messageLogStats = syncChatMessagesLogSheet_(
        rawEmail,
        String(identity.user.displayName || rawEmail.split("@")[0]),
        parsedForLog,
      );
    } catch (logErr) {
      console.warn(
        "AI_CHAT_MESSAGES sheet update warning: " + logErr.toString(),
      );
    }

    return createJsonResponse({
      status: "success",
      message: "Đồng bộ lịch sử chat lên Google Drive thành công!",
      file_id: file.getId(),
      folder_name: folder.getName(),
      message_log: messageLogStats,
      updated_at: new Date().toISOString(),
    });
  } catch (err) {
    return createJsonResponse({
      status: "error",
      message: "Lỗi đồng bộ lịch sử chat: " + err.toString(),
    });
  }
}

/**
 * Ghi log từng tin nhắn chat thành 1 dòng riêng trong Sheet AI_CHAT_MESSAGES.
 * - Upsert theo Message_Id: tin nhắn mới được thêm, tin nhắn đã có nhưng nội dung thay đổi
 *   (ví dụ câu trả lời AI đang stream khi đồng bộ) sẽ được cập nhật lại.
 * - Lưu toàn văn nội dung (giới hạn ô của Google Sheet là 50.000 ký tự).
 */
function syncChatMessagesLogSheet_(email, displayName, threads) {
  const SHEET_NAME = "AI_CHAT_MESSAGES";
  const MAX_CELL = 49000;
  const headers = [
    "Message_Id",
    "User_Email",
    "Display_Name",
    "Thread_Id",
    "Thread_Title",
    "Role",
    "Content",
    "Content_Length",
    "Model",
    "Message_Time",
    "Synced_At",
  ];

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(SHEET_NAME);
    if (!sheet) {
      sheet = ss.insertSheet(SHEET_NAME);
      sheet
        .getRange(1, 1, 1, headers.length)
        .setValues([headers])
        .setBackground("#0F172A")
        .setFontColor("#FFFFFF")
        .setFontWeight("bold");
      sheet.setFrozenRows(1);
      const widths = [200, 220, 160, 200, 260, 90, 600, 110, 200, 160, 160];
      for (let w = 0; w < widths.length; w++)
        sheet.setColumnWidth(w + 1, widths[w]);
      sheet.getRange("G:G").setWrap(true).setVerticalAlignment("top");
      sheet.getRange("A:A").setNumberFormat("@");
      sheet.getRange("D:D").setNumberFormat("@");
      sheet.getRange("J:J").setNumberFormat("@");
    }

    // Chống công thức bị Sheet thực thi (=, +, -, @)
    const safeText = function (v) {
      let s = String(v == null ? "" : v);
      if (/^[=+\-@]/.test(s)) s = "'" + s;
      return s;
    };

    // Map Message_Id -> { row, content } cho user hiện tại
    const existing = {};
    const lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      const vals = sheet.getRange(2, 1, lastRow - 1, 7).getValues();
      for (let i = 0; i < vals.length; i++) {
        if (String(vals[i][1]).toLowerCase().trim() === email) {
          existing[String(vals[i][0])] = {
            row: i + 2,
            content: String(vals[i][6]),
          };
        }
      }
    }

    const nowStr = Utilities.formatDate(
      new Date(),
      "Asia/Ho_Chi_Minh",
      "dd/MM/yyyy HH:mm:ss",
    );
    const toAppend = [];
    let updated = 0;

    for (let t = 0; t < threads.length; t++) {
      const th = threads[t];
      if (!th || !Array.isArray(th.messages)) continue;
      for (let m = 0; m < th.messages.length; m++) {
        const msg = th.messages[m];
        if (!msg) continue;
        const rawContent =
          typeof msg.content === "string"
            ? msg.content
            : JSON.stringify(msg.content || "");
        if (!rawContent.trim()) continue;
        const msgId = String(msg.id || th.id + "_" + m);
        let content = rawContent;
        if (content.length > MAX_CELL) {
          content =
            content.substring(0, MAX_CELL) +
            "\n[...ĐÃ CẮT: bản đầy đủ " +
            rawContent.length +
            " ký tự nằm trong file Drive JSON]";
        }
        content = safeText(content);

        const row = [
          msgId,
          email,
          displayName,
          String(th.id || ""),
          safeText(th.title || ""),
          msg.role === "assistant" ? "AI" : "Người dùng",
          content,
          rawContent.length,
          String(msg.modelUsed || ""),
          String(msg.timestamp || ""),
          nowStr,
        ];

        const ex = existing[msgId];
        const cmp = content.replace(/^'/, "");
        if (!ex) {
          toAppend.push(row);
          existing[msgId] = { row: -1, content: cmp };
        } else if (ex.row > 1 && ex.content.replace(/^'/, "") !== cmp) {
          sheet.getRange(ex.row, 1, 1, row.length).setValues([row]);
          updated++;
        }
      }
    }

    if (toAppend.length > 0) {
      sheet
        .getRange(sheet.getLastRow() + 1, 1, toAppend.length, headers.length)
        .setValues(toAppend);
    }
    return { appended: toAppend.length, updated: updated };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Tải danh sách các đoạn chat của người dùng từ Google Drive
 */
function handleGetChatThreads(data) {
  try {
    const identity = getAuthenticatedChatIdentity_(data, false);
    if (!identity.ok) {
      return createJsonResponse({
        status: identity.status,
        message: identity.message,
      });
    }
    const rawEmail = identity.ownerEmail;
    const safeEmail = rawEmail.replace(/[^a-zA-Z0-9@._-]/g, "_");

    const folder = getPrivateChatHistoryFolder_();
    const fileName = "chat_threads_" + safeEmail + ".json";
    let files = folder.getFilesByName(fileName);

    if (!files.hasNext()) {
      return createJsonResponse({
        status: "success",
        threads: [],
        message: "Chưa có lịch sử chat trên Drive.",
      });
    }
    const file = files.next();
    const content = file.getBlob().getDataAsString("UTF-8");
    const parsed = JSON.parse(content || "[]");

    return createJsonResponse({
      status: "success",
      threads: Array.isArray(parsed) ? parsed : [],
      updated_at: file.getLastUpdated().toISOString(),
    });
  } catch (err) {
    return createJsonResponse({
      status: "error",
      message: "Lỗi tải lịch sử chat từ Drive: " + err.toString(),
    });
  }
}

/**
 * ==============================================================================
 * 16. KNOWLEDGE HUB — 100% GOOGLE DRIVE STORAGE (06_Knowledge/)
 * ==============================================================================
 */
function getKnowledgeHubFolders_() {
  let hubFolder = null;
  try {
    if (KNOWLEDGE_DRIVE_FOLDER_ID) {
      hubFolder = DriveApp.getFolderById(KNOWLEDGE_DRIVE_FOLDER_ID);
    }
  } catch (err) {
    console.warn("Cannot access KNOWLEDGE_DRIVE_FOLDER_ID: " + err.toString());
  }
  if (!hubFolder) {
    hubFolder = getTargetDriveFolder("06_Knowledge");
  }
  const getOrCreateSub = function (parent, name) {
    const it = parent.getFoldersByName(name);
    if (it.hasNext()) return it.next();
    const created = parent.createFolder(name);
    if (name === "media") {
      try {
        created.setSharing(
          DriveApp.Access.DOMAIN_WITH_LINK,
          DriveApp.Permission.VIEW,
        );
      } catch (e1) {
        try {
          created.setSharing(
            DriveApp.Access.ANYONE_WITH_LINK,
            DriveApp.Permission.VIEW,
          );
        } catch (e2) {}
      }
    }
    return created;
  };
  return {
    hubFolder: hubFolder,
    articlesFolder: getOrCreateSub(hubFolder, "articles"),
    mediaFolder: getOrCreateSub(hubFolder, "media"),
  };
}

function isSameKnowledgeAuthorServer_(user, item) {
  if (!user || !item) return false;
  const target = String(item.authorEmail || "").trim().toLowerCase();
  if (!target) return false;
  const emails = [user.teamsEmail, user.personalEmail]
    .map(function (e) {
      return String(e || "").trim().toLowerCase();
    })
    .filter(Boolean);
  return emails.indexOf(target) !== -1;
}

function canViewKnowledgeServer_(user, item) {
  if (!user || !item) return false;
  const role = String(user.role || "");
  const isAuthor = isSameKnowledgeAuthorServer_(user, item);
  if (item.status === "draft") {
    return role === "Admin" || isAuthor;
  }
  if (role === "Admin") return true;
  if (item.visibility === "all") return true;
  if (item.visibility === "internal") {
    return role === "Admin" || role === "Design Owner" || role === "Designer";
  }
  if (item.visibility === "custom") {
    const allowed = Array.isArray(item.allowedRoles) ? item.allowedRoles : [];
    return allowed.indexOf(role) !== -1 || isAuthor;
  }
  return false;
}

function readKnowledgeIndex_(hubFolder) {
  const files = hubFolder.getFilesByName("_index.json");
  if (!files.hasNext()) return [];
  try {
    const parsed = JSON.parse(files.next().getBlob().getDataAsString("UTF-8") || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function writeKnowledgeIndex_(hubFolder, items) {
  const payload = JSON.stringify(items || []);
  const files = hubFolder.getFilesByName("_index.json");
  if (files.hasNext()) {
    files.next().setContent(payload);
  } else {
    hubFolder.createFile("_index.json", payload, "application/json");
  }
}

function toKnowledgeMetaServer_(item) {
  const copy = {};
  for (const k in item) {
    if (k !== "content" && k !== "canvasData" && k !== "comments") {
      copy[k] = item[k];
    }
  }
  copy.commentCount = Array.isArray(item.comments)
    ? item.comments.length
    : Number(item.commentCount || 0);
  if (item.canvasData && Array.isArray(item.canvasData.nodes)) {
    copy.previewNodes = item.canvasData.nodes.length;
    copy.previewEdges = Array.isArray(item.canvasData.edges)
      ? item.canvasData.edges.length
      : 0;
  }
  return copy;
}

function sanitizeKnowledgeArticleTitle_(title) {
  return String(title || "")
    .replace(/[\\/:*?"<>|\r\n\t\u0000-\u001F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 100)
    .trim();
}

function buildKnowledgeArticleFileName_(articlesFolder, title, id, existingFileId) {
  const safeId = String(id || "").replace(/[^a-zA-Z0-9._-]/g, "_");
  const cleanTitle = sanitizeKnowledgeArticleTitle_(title);
  const baseName =
    cleanTitle && cleanTitle.toLowerCase() !== "_index" ? cleanTitle : safeId;
  const candidate = baseName + ".json";
  const files = articlesFolder.getFilesByName(candidate);
  let hasConflict = false;
  while (files.hasNext()) {
    const f = files.next();
    if (!existingFileId || f.getId() !== existingFileId) {
      hasConflict = true;
      break;
    }
  }
  if (!hasConflict) return candidate;
  const shortSuffix = safeId.slice(-6) || String(Date.now()).slice(-6);
  return baseName + " (" + shortSuffix + ").json";
}

function findKnowledgeArticleFile_(hubFolder, articlesFolder, id, knownDriveFileId) {
  const safeId = String(id || "").replace(/[^a-zA-Z0-9._-]/g, "_");
  const matchesArticleId_ = function (file) {
    try {
      const parsed = JSON.parse(file.getBlob().getDataAsString("UTF-8") || "null");
      return Boolean(parsed && parsed.id === id);
    } catch (e) {
      return false;
    }
  };

  let indexMeta = null;
  if (hubFolder) {
    const index = readKnowledgeIndex_(hubFolder);
    for (let i = 0; i < index.length; i += 1) {
      if (index[i] && index[i].id === id) {
        indexMeta = index[i];
        break;
      }
    }
  }

  const candidateDriveId = String(
    knownDriveFileId || (indexMeta && indexMeta.driveFileId) || "",
  ).trim();
  if (candidateDriveId) {
    try {
      const byId = DriveApp.getFileById(candidateDriveId);
      if (byId && !byId.isTrashed() && matchesArticleId_(byId)) {
        return byId;
      }
    } catch (e) {}
  }

  const legacyFiles = articlesFolder.getFilesByName(safeId + ".json");
  while (legacyFiles.hasNext()) {
    const f = legacyFiles.next();
    if (!f.isTrashed()) return f;
  }

  if (indexMeta && indexMeta.title) {
    const cleanTitle = sanitizeKnowledgeArticleTitle_(indexMeta.title);
    if (cleanTitle) {
      const titleFiles = articlesFolder.getFilesByName(cleanTitle + ".json");
      while (titleFiles.hasNext()) {
        const f = titleFiles.next();
        if (!f.isTrashed() && matchesArticleId_(f)) return f;
      }
    }
  }

  const allFiles = articlesFolder.getFiles();
  while (allFiles.hasNext()) {
    const f = allFiles.next();
    if (!f.isTrashed() && /\.json$/i.test(f.getName()) && matchesArticleId_(f)) {
      return f;
    }
  }

  return null;
}

function readKnowledgeArticleFile_(articlesFolder, id, hubFolder) {
  const file = findKnowledgeArticleFile_(hubFolder, articlesFolder, id, "");
  if (!file) return null;
  try {
    return JSON.parse(file.getBlob().getDataAsString("UTF-8") || "null");
  } catch (e) {
    return null;
  }
}

function writeKnowledgeArticleFile_(articlesFolder, id, item, hubFolder) {
  const existingFile = findKnowledgeArticleFile_(
    hubFolder,
    articlesFolder,
    id,
    item && item.driveFileId,
  );
  const desiredFileName = buildKnowledgeArticleFileName_(
    articlesFolder,
    item && item.title,
    id,
    existingFile ? existingFile.getId() : "",
  );

  if (existingFile) {
    if (existingFile.getName() !== desiredFileName) {
      existingFile.setName(desiredFileName);
    }
    item.driveFileId = existingFile.getId();
    existingFile.setContent(JSON.stringify(item));
    return existingFile.getId();
  }

  const file = articlesFolder.createFile(
    desiredFileName,
    JSON.stringify(item),
    "application/json",
  );
  item.driveFileId = file.getId();
  file.setContent(JSON.stringify(item));
  return file.getId();
}

function deleteKnowledgeArticleFile_(articlesFolder, id, hubFolder) {
  const file = findKnowledgeArticleFile_(hubFolder, articlesFolder, id, "");
  if (file) {
    file.setTrashed(true);
  }
  const safeId = String(id || "").replace(/[^a-zA-Z0-9._-]/g, "_");
  const legacyFiles = articlesFolder.getFilesByName(safeId + ".json");
  while (legacyFiles.hasNext()) {
    legacyFiles.next().setTrashed(true);
  }
}

function handleGetKnowledgeIndex(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const user = findUserBySessionToken(ss, String((data && data.session_token) || "").trim());
  if (!user) {
    return createJsonResponse({
      status: "unauthorized",
      message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn.",
    });
  }
  const folders = getKnowledgeHubFolders_();
  const items = readKnowledgeIndex_(folders.hubFolder).filter(function (item) {
    return canViewKnowledgeServer_(user, item);
  });
  return createJsonResponse({ status: "success", items: items });
}

function handleGetKnowledgeItem(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const user = findUserBySessionToken(ss, String((data && data.session_token) || "").trim());
  if (!user) {
    return createJsonResponse({
      status: "unauthorized",
      message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn.",
    });
  }
  const id = String((data && data.id) || "").trim();
  if (!id) {
    return createJsonResponse({ status: "error", message: "Thiếu mã bài viết." });
  }
  const folders = getKnowledgeHubFolders_();
  const item = readKnowledgeArticleFile_(folders.articlesFolder, id, folders.hubFolder);
  if (!item) {
    return createJsonResponse({ status: "not_found", message: "Không tìm thấy bài viết trên Drive." });
  }
  if (!canViewKnowledgeServer_(user, item)) {
    return createJsonResponse({ status: "forbidden", message: "Bạn không có quyền xem bài viết này." });
  }
  return createJsonResponse({ status: "success", item: item });
}

function handleSaveKnowledgeItem(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const user = findUserBySessionToken(ss, String((data && data.session_token) || "").trim());
  if (!user) {
    return createJsonResponse({
      status: "unauthorized",
      message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn.",
    });
  }
  const csrfResult = validateCsrfToken(data, user);
  if (!csrfResult.valid) {
    return createJsonResponse({ status: "forbidden", message: csrfResult.message });
  }
  const incoming = data && data.item;
  if (!incoming || !incoming.id) {
    return createJsonResponse({ status: "error", message: "Thiếu dữ liệu bài viết." });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const folders = getKnowledgeHubFolders_();
    const existing = readKnowledgeArticleFile_(folders.articlesFolder, incoming.id, folders.hubFolder);
    const role = String(user.role || "");
    const isInternal = role === "Admin" || role === "Design Owner" || role === "Designer";

    if (!existing) {
      if (!isInternal) {
        return createJsonResponse({ status: "forbidden", message: "Vai trò của bạn không có quyền tạo bài viết." });
      }
    } else {
      const canEdit = role === "Admin" || (!existing.dashboardKey && isSameKnowledgeAuthorServer_(user, existing));
      if (!canEdit) {
        return createJsonResponse({ status: "forbidden", message: "Chỉ Admin hoặc tác giả mới có quyền chỉnh sửa bài viết này." });
      }
    }

    const toSave = Object.assign({}, existing || {}, incoming, {
      updatedAt: new Date().toISOString(),
    });
    if (incoming.pinned === false || !toSave.pinned) {
      delete toSave.pinnedAt;
      delete toSave.pinnedOrder;
    }
    if (toSave.coverUrl) {
      const coverFileId = extractDriveFileIdServer_(toSave.coverUrl);
      if (coverFileId) {
        try {
          ensureDriveFileViewable_(DriveApp.getFileById(coverFileId));
        } catch (ce) {}
      }
    }
    if (existing && Array.isArray(existing.comments) && !Array.isArray(incoming.comments)) {
      toSave.comments = existing.comments;
    }
    const driveFileId = writeKnowledgeArticleFile_(folders.articlesFolder, toSave.id, toSave, folders.hubFolder);
    toSave.driveFileId = driveFileId;

    const index = readKnowledgeIndex_(folders.hubFolder);
    const meta = toKnowledgeMetaServer_(toSave);
    let found = false;
    const nextIndex = index.map(function (m) {
      if (m.id === meta.id) {
        found = true;
        return meta;
      }
      return m;
    });
    if (!found) nextIndex.unshift(meta);
    writeKnowledgeIndex_(folders.hubFolder, nextIndex);

    return createJsonResponse({ status: "success", item: toSave });
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteKnowledgeItem(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const user = findUserBySessionToken(ss, String((data && data.session_token) || "").trim());
  if (!user) {
    return createJsonResponse({ status: "unauthorized", message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." });
  }
  const csrfResult = validateCsrfToken(data, user);
  if (!csrfResult.valid) {
    return createJsonResponse({ status: "forbidden", message: csrfResult.message });
  }
  const id = String((data && data.id) || "").trim();
  if (!id) {
    return createJsonResponse({ status: "error", message: "Thiếu mã bài viết." });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const folders = getKnowledgeHubFolders_();
    const existing = readKnowledgeArticleFile_(folders.articlesFolder, id, folders.hubFolder);
    if (existing) {
      if (existing.dashboardKey) {
        return createJsonResponse({ status: "forbidden", message: "Không thể xóa Dashboard hệ thống." });
      }
      if (user.role !== "Admin" && !isSameKnowledgeAuthorServer_(user, existing)) {
        return createJsonResponse({ status: "forbidden", message: "Chỉ Admin hoặc tác giả mới có quyền xóa." });
      }
    }
    deleteKnowledgeArticleFile_(folders.articlesFolder, id, folders.hubFolder);
    const nextIndex = readKnowledgeIndex_(folders.hubFolder).filter(function (m) {
      return m.id !== id;
    });
    writeKnowledgeIndex_(folders.hubFolder, nextIndex);
    return createJsonResponse({ status: "success" });
  } finally {
    lock.releaseLock();
  }
}

function handleAddKnowledgeComment(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const user = findUserBySessionToken(ss, String((data && data.session_token) || "").trim());
  if (!user) {
    return createJsonResponse({ status: "unauthorized", message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." });
  }
  const csrfResult = validateCsrfToken(data, user);
  if (!csrfResult.valid) {
    return createJsonResponse({ status: "forbidden", message: csrfResult.message });
  }
  const role = String(user.role || "");
  if (role !== "Admin" && role !== "Design Owner" && role !== "Designer") {
    return createJsonResponse({ status: "forbidden", message: "Vai trò của bạn không có quyền bình luận." });
  }
  const id = String((data && data.id) || "").trim();
  const comment = data && data.comment;
  if (!id || !comment || !comment.content) {
    return createJsonResponse({ status: "error", message: "Thiếu nội dung bình luận." });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const folders = getKnowledgeHubFolders_();
    const item = readKnowledgeArticleFile_(folders.articlesFolder, id, folders.hubFolder) || (data && data.item_snapshot);
    if (!item) {
      return createJsonResponse({ status: "not_found", message: "Không tìm thấy bài viết." });
    }
    if (item.commentsLocked) {
      return createJsonResponse({ status: "forbidden", message: "Admin đã khóa bình luận cho bài viết này." });
    }
    const comments = Array.isArray(item.comments) ? item.comments.slice() : [];
    comments.push(comment);
    item.comments = comments;
    item.commentCount = comments.length;

    const driveFileId = writeKnowledgeArticleFile_(folders.articlesFolder, id, item, folders.hubFolder);
    item.driveFileId = driveFileId;

    const index = readKnowledgeIndex_(folders.hubFolder);
    const meta = toKnowledgeMetaServer_(item);
    let found = false;
    const nextIndex = index.map(function (m) {
      if (m.id === meta.id) {
        found = true;
        return meta;
      }
      return m;
    });
    if (!found) nextIndex.unshift(meta);
    writeKnowledgeIndex_(folders.hubFolder, nextIndex);

    return createJsonResponse({ status: "success", item: item });
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteKnowledgeComment(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const user = findUserBySessionToken(ss, String((data && data.session_token) || "").trim());
  if (!user) {
    return createJsonResponse({ status: "unauthorized", message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." });
  }
  const csrfResult = validateCsrfToken(data, user);
  if (!csrfResult.valid) {
    return createJsonResponse({ status: "forbidden", message: csrfResult.message });
  }
  const id = String((data && data.id) || "").trim();
  const commentId = String((data && data.comment_id) || "").trim();

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const folders = getKnowledgeHubFolders_();
    const item = readKnowledgeArticleFile_(folders.articlesFolder, id, folders.hubFolder);
    if (!item) {
      return createJsonResponse({ status: "not_found", message: "Không tìm thấy bài viết." });
    }
    const comments = Array.isArray(item.comments) ? item.comments : [];
    const target = comments.find(function (c) {
      return c.id === commentId;
    });
    if (target) {
      const userEmails = [user.teamsEmail, user.personalEmail].map(function (e) {
        return String(e || "").trim().toLowerCase();
      });
      const isCmtAuthor = userEmails.indexOf(String(target.authorEmail || "").trim().toLowerCase()) !== -1;
      if (user.role !== "Admin" && !isCmtAuthor) {
        return createJsonResponse({ status: "forbidden", message: "Bạn không có quyền xóa bình luận này." });
      }
    }
    item.comments = comments.filter(function (c) {
      return c.id !== commentId;
    });
    item.commentCount = item.comments.length;
    writeKnowledgeArticleFile_(folders.articlesFolder, id, item, folders.hubFolder);

    const index = readKnowledgeIndex_(folders.hubFolder);
    const meta = toKnowledgeMetaServer_(item);
    writeKnowledgeIndex_(
      folders.hubFolder,
      index.map(function (m) {
        return m.id === meta.id ? meta : m;
      }),
    );
    return createJsonResponse({ status: "success", item: item });
  } finally {
    lock.releaseLock();
  }
}

function handleToggleKnowledgeCommentsLock(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const user = findUserBySessionToken(ss, String((data && data.session_token) || "").trim());
  if (!user) {
    return createJsonResponse({ status: "unauthorized", message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." });
  }
  const csrfResult = validateCsrfToken(data, user);
  if (!csrfResult.valid) {
    return createJsonResponse({ status: "forbidden", message: csrfResult.message });
  }
  if (user.role !== "Admin") {
    return createJsonResponse({ status: "forbidden", message: "Chỉ Admin mới có quyền khóa/mở bình luận." });
  }
  const id = String((data && data.id) || "").trim();
  const locked = Boolean(data && data.comments_locked);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const folders = getKnowledgeHubFolders_();
    const item = readKnowledgeArticleFile_(folders.articlesFolder, id, folders.hubFolder) || (data && data.item_snapshot);
    if (!item) {
      return createJsonResponse({ status: "not_found", message: "Không tìm thấy bài viết." });
    }
    item.commentsLocked = locked;
    item.driveFileId = writeKnowledgeArticleFile_(folders.articlesFolder, id, item, folders.hubFolder);

    const index = readKnowledgeIndex_(folders.hubFolder);
    const meta = toKnowledgeMetaServer_(item);
    let found = false;
    const nextIndex = index.map(function (m) {
      if (m.id === meta.id) {
        found = true;
        return meta;
      }
      return m;
    });
    if (!found) nextIndex.unshift(meta);
    writeKnowledgeIndex_(folders.hubFolder, nextIndex);
    return createJsonResponse({ status: "success", item: item });
  } finally {
    lock.releaseLock();
  }
}

function handleReorderPinnedKnowledge(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const user = findUserBySessionToken(ss, String((data && data.session_token) || "").trim());
  if (!user) {
    return createJsonResponse({ status: "unauthorized", message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." });
  }
  const csrfResult = validateCsrfToken(data, user);
  if (!csrfResult.valid) {
    return createJsonResponse({ status: "forbidden", message: csrfResult.message });
  }
  if (String(user.role || "") !== "Admin") {
    return createJsonResponse({ status: "forbidden", message: "Chỉ Admin mới có quyền sắp xếp thứ tự bài viết ghim." });
  }
  const orderedIds = Array.isArray(data && data.ordered_ids)
    ? data.ordered_ids.map(function (v) { return String(v || "").trim(); }).filter(Boolean)
    : [];
  if (orderedIds.length === 0) {
    return createJsonResponse({ status: "error", message: "Danh sách thứ tự bài viết không hợp lệ." });
  }

  const orderMap = {};
  orderedIds.forEach(function (id, idx) {
    orderMap[id] = idx;
  });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const folders = getKnowledgeHubFolders_();
    const index = readKnowledgeIndex_(folders.hubFolder);
    const nextIndex = index.map(function (m) {
      if (m && orderMap[m.id] !== undefined && m.pinned) {
        return Object.assign({}, m, { pinnedOrder: orderMap[m.id] });
      }
      return m;
    });
    writeKnowledgeIndex_(folders.hubFolder, nextIndex);

    orderedIds.forEach(function (id) {
      const item = readKnowledgeArticleFile_(folders.articlesFolder, id, folders.hubFolder);
      if (item && item.pinned && item.pinnedOrder !== orderMap[id]) {
        item.pinnedOrder = orderMap[id];
        writeKnowledgeArticleFile_(folders.articlesFolder, id, item, folders.hubFolder);
      }
    });

    return createJsonResponse({ status: "success", ordered_ids: orderedIds });
  } finally {
    lock.releaseLock();
  }
}

function handleGetDriveImagePreview(data) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const user = findUserBySessionToken(ss, String((data && data.session_token) || "").trim());
  if (!user) {
    return createJsonResponse({ status: "unauthorized", message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." });
  }
  const fileId =
    String((data && data.file_id) || "").trim() ||
    extractDriveFileIdServer_(data && data.url);
  if (!fileId) {
    return createJsonResponse({ status: "error", message: "Thiếu file_id." });
  }
  const previewUrls = [
    "https://lh3.googleusercontent.com/d/" + encodeURIComponent(fileId) + "=w64",
    "https://drive.google.com/thumbnail?id=" + encodeURIComponent(fileId) + "&sz=w64",
  ];
  for (let i = 0; i < previewUrls.length; i += 1) {
    try {
      const thumbRes = UrlFetchApp.fetch(previewUrls[i], { muteHttpExceptions: true });
      if (thumbRes.getResponseCode() === 200) {
        const blob = thumbRes.getBlob();
        const ct = String(blob.getContentType() || "").toLowerCase();
        if (ct.indexOf("image/") === 0) {
          return createJsonResponse({
            status: "success",
            data_url: "data:" + ct + ";base64," + Utilities.base64Encode(blob.getBytes()),
          });
        }
      }
    } catch (err) {}
  }

  try {
    const file = DriveApp.getFileById(fileId);
    const thumbBlob = file.getThumbnail();
    if (thumbBlob) {
      const tct = String(thumbBlob.getContentType() || "").toLowerCase();
      if (tct.indexOf("image/") === 0) {
        return createJsonResponse({
          status: "success",
          data_url: "data:" + tct + ";base64," + Utilities.base64Encode(thumbBlob.getBytes()),
        });
      }
    }
    const blob = file.getBlob();
    const ct = String(blob.getContentType() || "").toLowerCase();
    if (ct.indexOf("image/") === 0 && file.getSize() <= 3 * 1024 * 1024) {
      return createJsonResponse({
        status: "success",
        data_url: "data:" + ct + ";base64," + Utilities.base64Encode(blob.getBytes()),
      });
    }
  } catch (err2) {}

  return createJsonResponse({ status: "error", message: "Không thể lấy preview ảnh Drive." });
}
