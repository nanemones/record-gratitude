# 錄下我的感謝

供國小學生使用平板掃描 QR Code 開啟、免登入錄下感謝語音並上傳至老師指定 Google 雲端硬碟資料夾的網頁。

## 固定網址與 QR Code

- **固定 HTTPS 網址**：`https://nanemones.github.io/record-gratitude/`
- **QR Code 圖檔**：
  - `qr-code-record-gratitude.png`（純 QR Code 高解析圖檔，適合貼入簡報或學習單）
  - `qr-code-poster.png`（含標題與網址的列印／投影海報圖檔）

## 老師端 Google 雲端硬碟上傳設定（只需做一次）

學生端採用「唯寫 Google Apps Script 網頁應用程式」上傳，學生無法瀏覽、修改或刪除其他人的錄音。

1. 前往 [Google Apps Script](https://script.google.com/)，以 `nicolas08012000@gmail.com` 登入。
2. 點選「新專案」，將 `apps-script/Code.gs` 內容全部貼入並儲存（資料夾 ID `1jQze6db1Psrx2qKdzcd-JUaHE8_rU2it` 已預先填好，對應雲端硬碟資料夾「錄下我的感謝－學生錄音」）。
3. 點選右上角「部署」→「新增部署作業」→ 類型選擇「網頁應用程式」：
   - 執行身分：**我**
   - 誰可以存取：**所有人**
4. 完成授權後，複製「網頁應用程式網址」（`https://script.google.com/macros/s/.../exec`）。
5. 將該網址貼入 `config.js` 的 `UPLOAD_ENDPOINT` 欄位並推送更新至 GitHub，即刻生效。
