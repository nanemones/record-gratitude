/**
 * 「錄下我的感謝」前端主程式
 * 功能：首頁說明、按鍵後開啟麥克風錄音、即時音量條、暫停/繼續、試聽/暫停、
 *       重錄前確認、唯寫上傳至老師指定的 Google 雲端硬碟、上傳後清除與換下一位。
 */
(function () {
  const BAR_COUNT = 20;
  const CONFIG = window.APP_CONFIG || {};
  const MAX_DURATION_SEC = CONFIG.MAX_DURATION_SEC || 300;
  const UPLOAD_TIMEOUT_MS = CONFIG.UPLOAD_TIMEOUT_MS || 60000;

  // DOM 參照
  const views = {
    home: document.getElementById('view-home'),
    record: document.getElementById('view-record'),
    success: document.getElementById('view-success')
  };

  const btnStart = document.getElementById('btn-start');
  const btnBackHome = document.getElementById('btn-back-home');
  const btnNewRecord = document.getElementById('btn-new-record');
  const btnPause = document.getElementById('btn-pause');
  const btnStop = document.getElementById('btn-stop');
  const btnResume = document.getElementById('btn-resume');
  const btnStopPaused = document.getElementById('btn-stop-paused');
  const btnPlay = document.getElementById('btn-play');
  const btnPlayIcon = document.getElementById('btn-play-icon');
  const btnPlayLabel = document.getElementById('btn-play-label');
  const btnRerecord = document.getElementById('btn-rerecord');
  const btnUpload = document.getElementById('btn-upload');
  const btnRetryUpload = document.getElementById('btn-retry-upload');
  const btnPlayError = document.getElementById('btn-play-error');
  const btnPlayErrorIcon = document.getElementById('btn-play-error-icon');
  const btnPlayErrorLabel = document.getElementById('btn-play-error-label');
  const btnRerecordError = document.getElementById('btn-rerecord-error');
  const btnNextStudent = document.getElementById('btn-next-student');

  const controls = {
    idle: document.getElementById('controls-idle'),
    recording: document.getElementById('controls-recording'),
    paused: document.getElementById('controls-paused'),
    review: document.getElementById('controls-review'),
    error: document.getElementById('controls-error')
  };

  const statusBadge = document.getElementById('status-badge');
  const statusText = document.getElementById('status-text');
  const timerDisplay = document.getElementById('timer-display');
  const volumeMeterWrap = document.getElementById('volume-meter-wrap');
  const volumeBarsEl = document.getElementById('volume-bars');
  const playbackWrap = document.getElementById('playback-wrap');
  const playbackFill = document.getElementById('playback-fill');
  const playbackCurrent = document.getElementById('playback-current');
  const playbackTotal = document.getElementById('playback-total');
  const uploadSpinner = document.getElementById('upload-spinner');
  const helperMessage = document.getElementById('helper-message');

  const modalRerecord = document.getElementById('modal-rerecord');
  const btnModalCancel = document.getElementById('btn-modal-cancel');
  const btnModalConfirm = document.getElementById('btn-modal-confirm');

  const audioPlayer = document.getElementById('audio-player');

  // 狀態變數
  let appState = 'idle'; // idle | recording | paused | review | uploading | error
  let mediaStream = null;
  let mediaRecorder = null;
  let audioCtx = null;
  let analyser = null;
  let timeDomainData = null;
  let meterRafId = null;

  let audioChunks = [];
  let recordedMimeType = 'audio/webm';
  let audioBlob = null;
  let audioUrl = null;

  let elapsedMs = 0;
  let segmentStartTime = 0;
  let timerIntervalId = null;
  let isUploading = false;
  let isStopping = false;
  let stopFallbackTimerId = null;
  let volumeBarNodes = [];

  // ==================== 工具函式 ====================
  function formatTime(totalSeconds) {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
  }

  function showView(name) {
    Object.keys(views).forEach((key) => {
      views[key].hidden = key !== name;
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function setHelperMessage(text) {
    if (!text) {
      helperMessage.hidden = true;
      helperMessage.innerHTML = '';
      return;
    }
    window.Zhuyin.setZhuyinText(helperMessage, text);
    helperMessage.hidden = false;
  }

  function setStatus(styleKey, zhText) {
    statusBadge.className = 'status-badge status-' + styleKey;
    window.Zhuyin.setZhuyinText(statusText, zhText);
  }

  function pickSupportedMimeType() {
    if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) {
      return '';
    }
    const isAppleMobile =
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    // iPhone / iPad Safari 優先選用原生可錄又可直接播放的 audio/mp4
    const candidates = isAppleMobile
      ? [
          'audio/mp4',
          'audio/mp4;codecs=mp4a.40.2',
          'audio/webm;codecs=opus',
          'audio/webm'
        ]
      : [
          'audio/webm;codecs=opus',
          'audio/webm',
          'audio/mp4',
          'audio/mp4;codecs=mp4a.40.2',
          'audio/ogg;codecs=opus'
        ];

    for (const mime of candidates) {
      const baseMime = mime.split(';')[0];
      if (MediaRecorder.isTypeSupported(mime) && audioPlayer.canPlayType(baseMime) !== '') {
        return mime;
      }
    }
    for (const mime of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    }
    return '';
  }

  // ==================== 音量條 ====================
  function initVolumeBars() {
    volumeBarsEl.innerHTML = '';
    volumeBarNodes = [];
    for (let i = 0; i < BAR_COUNT; i++) {
      const bar = document.createElement('div');
      bar.className = 'volume-bar';
      volumeBarsEl.appendChild(bar);
      volumeBarNodes.push(bar);
    }
  }

  function resetVolumeBars(pausedMode) {
    volumeBarsEl.classList.remove('is-active', 'is-paused');
    if (pausedMode) {
      volumeBarsEl.classList.add('is-paused');
    }
    volumeBarNodes.forEach((bar) => {
      bar.style.height = '14%';
      bar.classList.remove('level-mid', 'level-high');
    });
  }

  function stopVolumeMeter(pausedMode) {
    if (meterRafId !== null) {
      cancelAnimationFrame(meterRafId);
      meterRafId = null;
    }
    resetVolumeBars(pausedMode);
  }

  function startVolumeMeter() {
    if (!analyser || !timeDomainData) return;
    volumeBarsEl.classList.remove('is-paused');
    volumeBarsEl.classList.add('is-active');

    const center = (BAR_COUNT - 1) / 2;

    function tick() {
      if (appState !== 'recording') {
        meterRafId = null;
        return;
      }

      analyser.getByteTimeDomainData(timeDomainData);

      // 計算實際音量的均方根（RMS）
      let sumSquares = 0;
      for (let i = 0; i < timeDomainData.length; i++) {
        const normalized = (timeDomainData[i] - 128) / 128;
        sumSquares += normalized * normalized;
      }
      const rms = Math.sqrt(sumSquares / timeDomainData.length);
      // 靈敏度放大並限制在 0..1，讓國小學生輕聲說話也能清楚看到起伏
      const level = Math.min(1, Math.pow(rms * 4.2, 0.85));

      for (let i = 0; i < BAR_COUNT; i++) {
        const dist = Math.abs(i - center) / center;
        const shape = Math.max(0.28, 1 - dist * 0.65);
        const jitter = 0.86 + Math.sin(performance.now() * 0.015 + i * 0.9) * 0.14;
        const pct = Math.min(100, Math.max(12, Math.round(12 + level * 88 * shape * jitter)));

        const bar = volumeBarNodes[i];
        bar.style.height = pct + '%';
        bar.classList.toggle('level-high', pct >= 78);
        bar.classList.toggle('level-mid', pct >= 52 && pct < 78);
      }

      meterRafId = requestAnimationFrame(tick);
    }

    meterRafId = requestAnimationFrame(tick);
  }

  // ==================== 計時器 ====================
  function updateTimerDisplay() {
    const totalMs =
      appState === 'recording' && segmentStartTime > 0
        ? elapsedMs + (Date.now() - segmentStartTime)
        : elapsedMs;
    const totalSec = Math.floor(totalMs / 1000);
    timerDisplay.textContent = formatTime(totalSec);

    if (
      appState === 'recording' &&
      segmentStartTime > 0 &&
      !isStopping &&
      totalSec >= MAX_DURATION_SEC
    ) {
      stopRecording();
    }
  }

  function startTimer() {
    segmentStartTime = Date.now();
    clearInterval(timerIntervalId);
    timerIntervalId = setInterval(updateTimerDisplay, 200);
    updateTimerDisplay();
  }

  function pauseTimer() {
    if (segmentStartTime > 0) {
      elapsedMs += Date.now() - segmentStartTime;
      segmentStartTime = 0;
    }
    clearInterval(timerIntervalId);
    timerIntervalId = null;
    updateTimerDisplay();
  }

  function resetTimer() {
    clearInterval(timerIntervalId);
    timerIntervalId = null;
    elapsedMs = 0;
    segmentStartTime = 0;
    timerDisplay.textContent = '00:00';
  }

  // ==================== 麥克風與資源清理 ====================
  function releaseMicrophone() {
    stopVolumeMeter(false);
    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => track.stop());
      mediaStream = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
      analyser = null;
      timeDomainData = null;
    }
  }

  function stopPlayback() {
    if (!audioPlayer.paused) {
      audioPlayer.pause();
    }
    audioPlayer.currentTime = 0;
    syncPlayButtons(false);
    updatePlaybackProgress();
  }

  function clearRecordedAudio() {
    stopPlayback();
    audioPlayer.removeAttribute('src');
    audioPlayer.load();
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      audioUrl = null;
    }
    audioBlob = null;
    audioChunks = [];
    playbackFill.style.width = '0%';
    playbackCurrent.textContent = '00:00';
    playbackTotal.textContent = '00:00';
  }

  function syncPlayButtons(isPlaying) {
    const icon = isPlaying ? '⏸️' : '▶️';
    const label = isPlaying ? '暫停播放' : '播放錄音';
    btnPlayIcon.textContent = icon;
    window.Zhuyin.setZhuyinText(btnPlayLabel, label);
    btnPlayErrorIcon.textContent = icon;
    window.Zhuyin.setZhuyinText(btnPlayErrorLabel, label);
  }

  function updatePlaybackProgress() {
    const duration =
      Number.isFinite(audioPlayer.duration) && audioPlayer.duration > 0
        ? audioPlayer.duration
        : Math.max(1, elapsedMs / 1000);
    const current = audioPlayer.currentTime || 0;
    const pct = Math.min(100, Math.max(0, (current / duration) * 100));
    playbackFill.style.width = pct + '%';
    playbackCurrent.textContent = formatTime(current);
    playbackTotal.textContent = formatTime(duration);
  }

  // ==================== 介面狀態切換 ====================
  function setAppState(nextState) {
    appState = nextState;

    Object.keys(controls).forEach((key) => {
      controls[key].hidden = key !== nextState;
    });

    volumeMeterWrap.hidden = !(nextState === 'idle' || nextState === 'recording' || nextState === 'paused');
    playbackWrap.hidden = !(nextState === 'review' || nextState === 'error');
    uploadSpinner.hidden = nextState !== 'uploading';
    btnBackHome.disabled = nextState === 'recording' || nextState === 'paused' || nextState === 'uploading';

    if (nextState === 'idle') {
      setStatus('idle', '準備好了');
      resetVolumeBars(false);
    } else if (nextState === 'recording') {
      setStatus('recording', '錄音中');
    } else if (nextState === 'paused') {
      setStatus('paused', '已暫停');
    } else if (nextState === 'review') {
      setStatus('review', '錄音完成，聽一聽吧！');
    } else if (nextState === 'uploading') {
      setStatus('uploading', '上傳中');
    } else if (nextState === 'error') {
      setStatus('error', '上傳失敗');
    }
  }

  function setRecordingButtonsDisabled(disabled) {
    btnPause.disabled = disabled;
    btnStop.disabled = disabled;
    btnResume.disabled = disabled;
    btnStopPaused.disabled = disabled;
  }

  function finalizeRecording() {
    clearTimeout(stopFallbackTimerId);
    stopFallbackTimerId = null;
    if (!isStopping && appState !== 'recording' && appState !== 'paused') {
      return;
    }
    isStopping = false;
    setRecordingButtonsDisabled(false);

    const chunkType = audioChunks[0] && audioChunks[0].type ? audioChunks[0].type : '';
    const rawType = chunkType || recordedMimeType || 'audio/mp4';
    let cleanType = rawType.split(';')[0].trim().toLowerCase() || 'audio/mp4';
    if (cleanType === 'video/mp4') {
      cleanType = 'audio/mp4';
    } else if (cleanType === 'video/webm') {
      cleanType = 'audio/webm';
    }
    recordedMimeType = cleanType;

    audioBlob = new Blob(audioChunks, { type: cleanType });
    audioUrl = URL.createObjectURL(audioBlob);
    audioPlayer.dataset.fallbackUsed = '0';
    audioPlayer.src = audioUrl;
    audioPlayer.load();

    releaseMicrophone();
    syncPlayButtons(false);
    playbackCurrent.textContent = '00:00';
    playbackTotal.textContent = formatTime(elapsedMs / 1000);
    playbackFill.style.width = '0%';
    setAppState('review');
  }

  // ==================== 錄音核心流程 ====================
  async function startNewRecording() {
    setHelperMessage('');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setHelperMessage('這台平板的瀏覽器不支援錄音功能喔！');
      return;
    }

    if (typeof MediaRecorder === 'undefined') {
      setHelperMessage('這台平板的瀏覽器不支援錄音功能喔！');
      return;
    }

    try {
      btnNewRecord.disabled = true;
      isStopping = false;
      clearTimeout(stopFallbackTimerId);
      stopFallbackTimerId = null;
      clearRecordedAudio();
      resetTimer();

      // 按「新的錄音」才開啟麥克風
      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioContextCtor) {
        audioCtx = new AudioContextCtor();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume();
        }
        const source = audioCtx.createMediaStreamSource(mediaStream);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        timeDomainData = new Uint8Array(analyser.fftSize);
      }

      const preferredMime = pickSupportedMimeType();
      const recorderOptions = preferredMime ? { mimeType: preferredMime } : undefined;
      mediaRecorder = recorderOptions
        ? new MediaRecorder(mediaStream, recorderOptions)
        : new MediaRecorder(mediaStream);

      recordedMimeType = mediaRecorder.mimeType || preferredMime || 'audio/webm';
      audioChunks = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunks.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        finalizeRecording();
      };

      mediaRecorder.onerror = () => {
        clearTimeout(stopFallbackTimerId);
        stopFallbackTimerId = null;
        isStopping = false;
        setRecordingButtonsDisabled(false);
        releaseMicrophone();
        resetTimer();
        setAppState('idle');
        setHelperMessage('錄音時發生問題，請再按一次「新的錄音」試試看喔！');
      };

      // 不使用短 timeslice，確保 iPad Safari 與 Android Chrome 的音檔結尾與長度精準
      mediaRecorder.start();
      setRecordingButtonsDisabled(false);
      setAppState('recording');
      startTimer();
      startVolumeMeter();
    } catch (err) {
      releaseMicrophone();
      resetTimer();
      setAppState('idle');
      setHelperMessage('無法開啟麥克風，請允許使用麥克風，或請老師幫忙檢查設定喔！');
    } finally {
      btnNewRecord.disabled = false;
    }
  }

  function pauseRecording() {
    if (!mediaRecorder || appState !== 'recording' || isStopping) return;
    try {
      if (mediaRecorder.state === 'recording') {
        mediaRecorder.pause();
      }
      pauseTimer();
      setAppState('paused');
      stopVolumeMeter(true);
    } catch (err) {
      setHelperMessage('暫停錄音時發生問題，可以直接按「結束錄音」喔！');
    }
  }

  async function resumeRecording() {
    if (!mediaRecorder || appState !== 'paused' || isStopping) return;
    try {
      if (audioCtx && audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      if (mediaRecorder.state === 'paused') {
        mediaRecorder.resume();
      }
      setAppState('recording');
      startTimer();
      startVolumeMeter();
    } catch (err) {
      setHelperMessage('繼續錄音時發生問題，請按「結束錄音」喔！');
    }
  }

  function stopRecording() {
    if (isStopping || !mediaRecorder || (appState !== 'recording' && appState !== 'paused')) {
      return;
    }
    isStopping = true;
    setRecordingButtonsDisabled(true);

    // 立即靜音麥克風軌道，確保按下「結束錄音」的瞬間不再收進多餘聲音
    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => {
        track.enabled = false;
      });
    }

    if (appState === 'recording') {
      pauseTimer();
    }
    stopVolumeMeter(false);

    try {
      if (mediaRecorder.state === 'paused') {
        // 部分瀏覽器（如 Safari）在 paused 狀態直接 stop 會延遲或未觸發 onstop，
        // 因為軌道已先靜音，先 resume 再 stop 不會多錄聲音且能立刻觸發結束
        mediaRecorder.resume();
      }
      if (mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
      } else {
        finalizeRecording();
        return;
      }
    } catch (err) {
      finalizeRecording();
      return;
    }

    // 保險逾時：若瀏覽器遲未觸發 onstop，強制完成收尾
    stopFallbackTimerId = setTimeout(() => {
      if (isStopping) {
        finalizeRecording();
      }
    }, 1000);
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('READ_FAILED'));
      reader.readAsDataURL(blob);
    });
  }

  // ==================== 試聽與重錄確認 ====================
  async function togglePlayback() {
    if (!audioBlob || audioBlob.size === 0) {
      setHelperMessage('沒有錄到聲音喔！請按「重新錄一次」再試試看。');
      return;
    }

    setHelperMessage('');

    if (audioPlayer.paused) {
      try {
        if (!audioPlayer.src && audioUrl) {
          audioPlayer.src = audioUrl;
          audioPlayer.load();
        }
        await audioPlayer.play();
        syncPlayButtons(true);
      } catch (err) {
        // iOS Safari 偶爾對 blob: URL 播放失敗，自動改用 data: URL 重試一次
        if (audioPlayer.dataset.fallbackUsed !== '1') {
          try {
            audioPlayer.dataset.fallbackUsed = '1';
            const dataUrl = await blobToDataUrl(audioBlob);
            audioPlayer.src = dataUrl;
            audioPlayer.load();
            await audioPlayer.play();
            syncPlayButtons(true);
            return;
          } catch (fallbackErr) {
            // 仍失敗則顯示提示
          }
        }
        syncPlayButtons(false);
        setHelperMessage('無法播放錄音，請再試一次喔！');
      }
    } else {
      audioPlayer.pause();
      syncPlayButtons(false);
    }
  }

  function openRerecordModal() {
    if (!audioPlayer.paused) {
      audioPlayer.pause();
      syncPlayButtons(false);
    }
    modalRerecord.hidden = false;
  }

  function closeRerecordModal() {
    modalRerecord.hidden = true;
  }

  function confirmRerecord() {
    closeRerecordModal();
    setHelperMessage('');
    clearRecordedAudio();
    resetTimer();
    setAppState('idle');
  }

  // ==================== 上傳至老師的 Google 雲端硬碟 ====================
  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result || '');
        const commaIdx = result.indexOf(',');
        if (commaIdx === -1) {
          reject(new Error('ENCODE_FAILED'));
          return;
        }
        resolve(result.slice(commaIdx + 1));
      };
      reader.onerror = () => reject(new Error('READ_FAILED'));
      reader.readAsDataURL(blob);
    });
  }

  async function uploadRecording() {
    if (isUploading || !audioBlob) return;

    const endpoint = String(CONFIG.UPLOAD_ENDPOINT || '').trim();
    if (!endpoint) {
      setAppState('error');
      setHelperMessage('老師尚未設定上傳網址，錄音還在喔！請找老師幫忙設定。');
      return;
    }

    isUploading = true;
    stopPlayback();
    setHelperMessage('');
    setAppState('uploading');

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);

    try {
      const audioBase64 = await blobToBase64(audioBlob);
      const cleanMime = (audioBlob.type || recordedMimeType || 'audio/webm').split(';')[0].trim();

      // 使用 text/plain 避免 Google Apps Script 觸發 CORS preflight
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8'
        },
        body: JSON.stringify({
          audioBase64: audioBase64,
          mimeType: cleanMime,
          durationSec: Math.round(elapsedMs / 1000)
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error('HTTP_' + response.status);
      }

      const data = await response.json();
      if (!data || data.ok !== true) {
        throw new Error((data && data.error) || 'SERVER_ERROR');
      }

      // 上傳成功：立即清除平板上的試聽內容，顯示成功畫面
      clearRecordedAudio();
      resetTimer();
      setAppState('idle');
      showView('success');
    } catch (err) {
      // 上傳失敗：保留錄音並提供「重新上傳」
      setAppState('error');
      setHelperMessage('上傳失敗，錄音還在喔！請檢查網路後按「重新上傳」。');
    } finally {
      clearTimeout(timeoutId);
      isUploading = false;
    }
  }

  // ==================== 換下一位與返回首頁 ====================
  function goToHomeForNextStudent() {
    releaseMicrophone();
    clearRecordedAudio();
    resetTimer();
    setHelperMessage('');
    setAppState('idle');
    showView('home');
  }

  // ==================== 事件綁定 ====================
  btnStart.addEventListener('click', () => {
    setHelperMessage('');
    setAppState('idle');
    showView('record');
  });

  btnBackHome.addEventListener('click', () => {
    if (appState === 'recording' || appState === 'paused' || appState === 'uploading') {
      return;
    }
    goToHomeForNextStudent();
  });

  btnNewRecord.addEventListener('click', startNewRecording);
  btnPause.addEventListener('click', pauseRecording);
  btnResume.addEventListener('click', resumeRecording);
  btnStop.addEventListener('click', stopRecording);
  btnStopPaused.addEventListener('click', stopRecording);

  btnPlay.addEventListener('click', togglePlayback);
  btnPlayError.addEventListener('click', togglePlayback);

  btnRerecord.addEventListener('click', openRerecordModal);
  btnRerecordError.addEventListener('click', openRerecordModal);
  btnModalCancel.addEventListener('click', closeRerecordModal);
  btnModalConfirm.addEventListener('click', confirmRerecord);
  modalRerecord.addEventListener('click', (e) => {
    if (e.target === modalRerecord) {
      closeRerecordModal();
    }
  });

  btnUpload.addEventListener('click', uploadRecording);
  btnRetryUpload.addEventListener('click', uploadRecording);
  btnNextStudent.addEventListener('click', goToHomeForNextStudent);

  audioPlayer.addEventListener('timeupdate', updatePlaybackProgress);
  audioPlayer.addEventListener('loadedmetadata', updatePlaybackProgress);
  audioPlayer.addEventListener('ended', () => {
    syncPlayButtons(false);
    playbackFill.style.width = '100%';
  });

  // 頁面離開時釋放麥克風
  window.addEventListener('pagehide', () => {
    releaseMicrophone();
  });

  // ==================== 初始化 ====================
  window.Zhuyin.applyZhuyin(document);
  window.Zhuyin.initZhuyinFont();
  initVolumeBars();
  setAppState('idle');
  showView('home');
})();
