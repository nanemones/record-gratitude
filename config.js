// 「錄下我的感謝」設定檔
// 請將部署完成的 Google Apps Script 網頁應用程式網址貼到下方 UPLOAD_ENDPOINT
window.APP_CONFIG = {
  // Google Apps Script Web App URL (結尾為 /exec)
  // 部署方式請見 apps-script/Code.gs 頂部說明
  UPLOAD_ENDPOINT: "https://script.google.com/macros/s/AKfycbwRlsaxqHCXCe1y8H-2R08sKRhU9jq04Ntrabfjkb6P1a7LIdww7iRr3gZRzWF_9ZVB/exec",

  // 單段錄音上限（秒）：預設 5 分鐘（300 秒）
  MAX_DURATION_SEC: 300,

  // 單次上傳逾時時間（毫秒）
  UPLOAD_TIMEOUT_MS: 60000
};
