/**
 * 「錄下我的感謝」Google Apps Script 上傳後端（唯寫、免登入）
 *
 * 【老師部署步驟（只需做一次，約 1 分鐘）】
 * 1. 前往 https://script.google.com/ 並以 nicolas08012000@gmail.com 登入
 * 2. 點選「新專案」，將專案命名為「錄下我的感謝－上傳服務」
 * 3. 將此檔案全部內容貼入編輯器（取代原本的 myFunction）並按儲存
 * 4. 點選右上角「部署」→「新增部署作業」
 * 5. 類型選擇「網頁應用程式」：
 *    - 說明：錄下我的感謝上傳服務
 *    - 執行身分：「我」（老師的帳號）
 *    - 誰可以存取：「所有人」
 * 6. 點選「部署」並完成 Google 權限授權
 * 7. 複製產生的「網頁應用程式網址」（https://script.google.com/macros/s/.../exec）
 *    並填入前端的 config.js 的 UPLOAD_ENDPOINT 欄位
 *
 * 【權限安全說明】
 * - 學生端只有透過 doPost 上傳新錄音檔的權限
 * - 不提供任何列出、讀取、修改或刪除資料夾內其他檔案的功能
 */

// 老師指定的 Google 雲端硬碟資料夾 ID（錄下我的感謝－學生錄音）
const TARGET_FOLDER_ID = '1jQze6db1Psrx2qKdzcd-JUaHE8_rU2it';

// 單一錄音檔上限（20 MB）
const MAX_BYTES = 20 * 1024 * 1024;

// 允許的音訊 MIME 類型與對應副檔名
const ALLOWED_AUDIO_EXTENSIONS = {
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'm4a',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav'
};

/**
 * 僅回傳服務健康狀態，不回傳任何資料夾或檔案資訊
 */
function doGet() {
  return jsonResponse({
    ok: true,
    service: 'record-gratitude-upload-only'
  });
}

/**
 * 接收學生錄音並以唯一檔名存入指定 Google 雲端硬碟資料夾
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: 'EMPTY_BODY' });
    }

    const payload = JSON.parse(e.postData.contents);
    const audioBase64 = payload.audioBase64;
    const rawMime = String(payload.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();

    if (!audioBase64 || typeof audioBase64 !== 'string') {
      return jsonResponse({ ok: false, error: 'MISSING_AUDIO' });
    }

    const ext = ALLOWED_AUDIO_EXTENSIONS[rawMime];
    if (!ext) {
      return jsonResponse({ ok: false, error: 'UNSUPPORTED_MIME_TYPE' });
    }

    const bytes = Utilities.base64Decode(audioBase64);
    if (!bytes || bytes.length === 0) {
      return jsonResponse({ ok: false, error: 'EMPTY_AUDIO' });
    }
    if (bytes.length > MAX_BYTES) {
      return jsonResponse({ ok: false, error: 'FILE_TOO_LARGE' });
    }

    // 產生唯一檔名（台灣時間 + 隨機 UUID 片段）
    const timestamp = Utilities.formatDate(new Date(), 'GMT+8', 'yyyyMMdd_HHmmss');
    const uniqueSuffix = Utilities.getUuid().replace(/-/g, '').slice(0, 8);
    const filename = '感謝錄音_' + timestamp + '_' + uniqueSuffix + '.' + ext;

    const folder = DriveApp.getFolderById(TARGET_FOLDER_ID);
    const blob = Utilities.newBlob(bytes, rawMime, filename);
    folder.createFile(blob);

    // 僅回傳成功狀態與檔名，不回傳資料夾連結或其他學生檔案資訊
    return jsonResponse({
      ok: true,
      filename: filename
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: 'UPLOAD_FAILED',
      message: String(err && err.message ? err.message : err)
    });
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
