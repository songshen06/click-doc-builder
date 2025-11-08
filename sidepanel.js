// 等待DOM加载完成后初始化
document.addEventListener('DOMContentLoaded', function() {
  console.log("Sidepanel DOM loaded, initializing...");

  // 获取所有元素
  const listEl = document.getElementById("list");
  const toggleBtn = document.getElementById("toggle");
  const shotBtn = document.getElementById("shot");
  const clrBtn = document.getElementById("clr");
  const exportMdBtn = document.getElementById("exportMd");
  const exportHtmlBtn = document.getElementById("exportHtml");
  const exportDebugBtn = document.getElementById("exportDebug");
  const debugPre = document.getElementById("debugPre");
  const stateEl = document.getElementById("state");
  const dotEl = document.getElementById("dot");
  const storageStatusEl = document.getElementById("storageStatus");
  const storageWarningEl = document.getElementById("storageWarning");
  const autoAnnotationToggle = document.getElementById("autoAnnotationToggle");
  const languageToggle = document.getElementById("languageToggle");
  const languageText = document.getElementById("languageText");

  // 调试：检查按钮是否正确获取
  console.log("All buttons found:", {
    listEl: !!listEl,
    toggleBtn: !!toggleBtn,
    shotBtn: !!shotBtn,
    clrBtn: !!clrBtn,
    exportMdBtn: !!exportMdBtn,
    exportHtmlBtn: !!exportHtmlBtn,
    exportDebugBtn: !!exportDebugBtn,
    debugPre: !!debugPre,
    stateEl: !!stateEl,
    dotEl: !!dotEl,
    storageStatusEl: !!storageStatusEl,
    storageWarningEl: !!storageWarningEl
  });

  // 测试按钮是否可以点击
  if (exportMdBtn) {
    exportMdBtn.style.border = "2px solid red";
    exportMdBtn.title = "MD Export Button - Click me!";
    console.log("MD export button styling applied");
  }

  if (exportHtmlBtn) {
    exportHtmlBtn.style.border = "2px solid blue";
    exportHtmlBtn.title = "HTML Export Button - Click me!";
    console.log("HTML export button styling applied");
  }

  if (exportDebugBtn) {
    exportDebugBtn.style.border = "2px solid green";
    exportDebugBtn.title = "Debug Export Button - Click me!";
    console.log("Debug export button styling applied");
  }

  let steps = [];
  let recordingState = "RECORDING";

  // 格式化字节大小
  function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  // 转义HTML属性
  function escapeHtmlAttr(str=""){return str.replace(/[&<>'"]/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[s]));}

  // 更新存储信息
  async function updateStorageInfo() {
    try {
      const storage = await chrome.storage.local.get();
      const totalSize = JSON.stringify(storage).length;
      const stepsSize = JSON.stringify(steps).length;
      const avgStepSize = steps.length > 0 ? stepsSize / steps.length : 0;
      const maxStorage = 100 * 1024 * 1024; // 100MB
      const usagePercent = (totalSize / maxStorage * 100).toFixed(1);

      const estimatedMaxSteps = avgStepSize > 0 ? Math.floor(maxStorage / avgStepSize) : 0;

      console.log("Storage usage:", {
        totalSize: formatBytes(totalSize),
        stepsCount: steps.length,
        stepsSize: formatBytes(stepsSize),
        avgStepSize: formatBytes(avgStepSize),
        estimatedMaxSteps: estimatedMaxSteps,
        usagePercent: usagePercent + '%'
      });

      // 更新UI显示
      if (storageStatusEl) {
        storageStatusEl.textContent = `${formatBytes(totalSize)} / 100MB (${usagePercent}%) - ${steps.length}张截图，最多约${estimatedMaxSteps}张`;
      }

      // 如果接近存储限制，显示警告 (90MB时警告)
      if (totalSize > 90 * 1024 * 1024) { // 90MB
        if (storageWarningEl) {
          storageWarningEl.style.display = 'block';
          storageWarningEl.textContent = '⚠️ 存储空间即将用完 (90MB+)，建议导出并清理步骤';
        }
        console.warn("Storage is near capacity. Consider exporting and clearing steps.");
      } else {
        if (storageWarningEl) {
          storageWarningEl.style.display = 'none';
        }
      }
    } catch (error) {
      console.warn("Failed to check storage usage:", error);
      if (storageStatusEl) {
        storageStatusEl.textContent = "无法计算";
      }
    }
  }

  // 保存步骤
  async function saveSteps() {
    await chrome.storage.local.set({ steps });
    await updateStorageInfo();
  }

  // 构建HTML
  function buildHTML(steps) {
    const rows = steps.map((s,i)=>`
      <section class="card">
        <h2>Step ${i+1}</h2>
        <div class="st">${escapeHtmlAttr(s.stepText)}</div>
        <div class="meta"><span>${new Date(s.ts).toLocaleString()}</span> • <a href="${s.url}">${s.url}</a></div>
        <img src="${s.image}" alt="Step ${i+1}">
      </section>`).join("\n");
    return `<!doctype html><html><head><meta charset="utf-8"><title>Click Doc Export</title>
      <style>body{font:14px/1.5 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;margin:24px}
      .card{border:1px solid #eee;border-radius:12px;padding:12px;margin:0 0 16px}
      .card img{max-width:100%;border-radius:8px}.meta{color:#555;margin:6px 0 10px}
      @media print{.card{page-break-inside:avoid}a{color:black;text-decoration:none}}</style></head>
      <body><h1>Click Doc Export — ${new Date().toLocaleString()}</h1>${rows}</body></html>`;
  }

  // 下载函数
  async function downloadBlobWithErrorHandling(blob, filename) {
    // 首先尝试Chrome下载API
    try {
      console.log("Trying Chrome downloads API...");
      const result = await downloadWithChromeAPI(blob, filename);
      console.log("Chrome downloads API succeeded");
      return result;
    } catch (chromeError) {
      console.warn("Chrome downloads API failed, trying fallback:", chromeError);

      // 备用方法：使用传统的下载方式
      try {
        const result = await downloadWithFallback(blob, filename);
        console.log("Fallback download succeeded");
        return result;
      } catch (fallbackError) {
        console.error("Both download methods failed:", fallbackError);
        throw new Error(`下载失败: Chrome API (${chromeError.message}), 备用方法 (${fallbackError.message})`);
      }
    }
  }

  async function downloadWithChromeAPI(blob, filename) {
    return new Promise((resolve, reject) => {
      try {
        console.log("Creating object URL for blob, size:", blob.size);
        const url = URL.createObjectURL(blob);

        console.log("Starting download for:", filename);
        chrome.downloads.download({
          url: url,
          filename: filename,
          saveAs: true
        }, (downloadId) => {
          // 清理URL
          setTimeout(() => {
            try {
              URL.revokeObjectURL(url);
              console.log("Object URL revoked");
            } catch (revokeError) {
              console.warn("Failed to revoke URL:", revokeError);
            }
          }, 5000);

          // 检查下载结果
          if (chrome.runtime.lastError) {
            console.error("Download failed:", chrome.runtime.lastError);
            reject(new Error(chrome.runtime.lastError.message));
          } else if (downloadId !== undefined) {
            console.log("Download started successfully, ID:", downloadId);
            resolve(downloadId);
          } else {
            console.log("Download completed");
            resolve(null);
          }
        });

      } catch (error) {
        console.error("Chrome download API error:", error);
        reject(error);
      }
    });
  }

  async function downloadWithFallback(blob, filename) {
    return new Promise((resolve, reject) => {
      try {
        console.log("Using fallback download method");

        // 创建一个隐藏的a标签来触发下载
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.style.display = 'none';

        document.body.appendChild(a);

        // 触发点击事件
        a.click();

        // 清理
        setTimeout(() => {
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          console.log("Fallback download completed");
          resolve(null);
        }, 100);

      } catch (error) {
        console.error("Fallback download error:", error);
        reject(error);
      }
    });
  }

  // 更新状态显示
  function updateState() {
    switch (recordingState) {
      case "RECORDING":
        stateEl.textContent = "Recording";
        dotEl.style.background = "var(--rec)"; // 红色
        toggleBtn.textContent = "Pause";
        break;
      case "PAUSED":
        stateEl.textContent = "Paused";
        dotEl.style.background = "var(--pause)"; // 橙色
        toggleBtn.textContent = "Stop";
        break;
      case "STOPPED":
        stateEl.textContent = "Stopped";
        dotEl.style.background = "var(--stop)"; // 灰色
        toggleBtn.textContent = "Record";
        break;
    }
  }

  // 渲染步骤列表
  function render() {
    listEl.innerHTML = "";
    steps.forEach((s, idx) => {
      const li = document.createElement("li");
      li.className = "card";
      li.innerHTML = `
        <div class="head">
          <div style="font-weight:600; margin-right:6px;">#${idx + 1}</div>
          <input class="edit" data-idx="${idx}" value="${escapeHtmlAttr(s.stepText)}" />
          <div class="btns">
            <button class="up" data-idx="${idx}">↑</button>
            <button class="down" data-idx="${idx}">↓</button>
            <button class="mosaic" data-idx="${idx}">🎭</button>
            <button class="del" data-idx="${idx}">🗑</button>
          </div>
        </div>
        <div class="meta">
          <span>${new Date(s.ts).toLocaleString()}</span>
          <a href="${s.url}" target="_blank">open</a>
        </div>
        <img src="${s.image}" alt="step ${idx + 1}">
      `;
      listEl.appendChild(li);
    });

    listEl.querySelectorAll(".edit").forEach(i => i.addEventListener("change", onEdit));
    listEl.querySelectorAll(".up").forEach(b => b.addEventListener("click", onUp));
    listEl.querySelectorAll(".down").forEach(b => b.addEventListener("click", onDown));
    listEl.querySelectorAll(".mosaic").forEach(b => b.addEventListener("click", onMosaic));
    listEl.querySelectorAll(".del").forEach(b => b.addEventListener("click", onDel));
  }

  // 渲染调试日志
  function renderDebug(logs){
    if (!debugPre) return;

    try {
      if (!logs || logs.length === 0) {
        debugPre.textContent = "(no logs)";
        return;
      }

      const text = logs.slice(-300).map(l => {
        try {
          const timestamp = new Date(l.ts).toLocaleTimeString();
          const source = l.from || 'unknown';
          const message = l.msg || '';
          const extra = l.extra ? JSON.stringify(l.extra) : '';
          return `${timestamp} [${source}] ${message} ${extra}`.trim();
        } catch (e) {
          return `[格式化错误] ${JSON.stringify(l)}`;
        }
      }).join("\n");

      debugPre.textContent = text || "(no logs)";
    } catch (error) {
      console.error("renderDebug error:", error);
      debugPre.textContent = "(渲染调试日志时出错)";
    }
  }

  // 事件处理函数
  function onEdit(e) {
    const i = Number(e.target.dataset.idx);
    steps[i].stepText = e.target.value;
    saveSteps();
  }

  // 马赛克编辑时的侧边栏宽度控制
  function expandSidebarForMosaic() {
    // 扩展侧边栏宽度以获得更大编辑空间
    document.body.style.width = '680px'; // 增加到680px
    document.body.style.transition = 'width 0.3s ease';

    // 扩展模态框内容区域以充分利用增加的空间
    const modalContent = document.getElementById('mosaicDialogContent');
    if (modalContent) {
      modalContent.style.width = '95vw'; // 进一步增加编辑器宽度
    }

    // 短暂延迟后重新触发缩放计算
    setTimeout(() => {
      if (typeof fitCanvasToContainer === 'function') {
        fitCanvasToContainer();
      }
    }, 350);
  }

  function resetSidebarWidth() {
    // 恢复默认宽度
    document.body.style.width = '360px';
    document.body.style.transition = 'width 0.3s ease';

    // 恢复模态框内容区域大小
    const modalContent = document.getElementById('mosaicDialogContent');
    if (modalContent) {
      modalContent.style.width = '92vw';
    }
  }

  function onUp(e) {
    const i = Number(e.target.dataset.idx);
    if (i <= 0) return;
    const [it] = steps.splice(i,1);
    steps.splice(i-1,0,it);
    saveSteps();
  }

  function onDown(e) {
    const i = Number(e.target.dataset.idx);
    if (i >= steps.length - 1) return;
    const [it] = steps.splice(i,1);
    steps.splice(i+1,0,it);
    saveSteps();
  }

  function onDel(e) {
    const i = Number(e.target.dataset.idx);
    steps.splice(i,1);
    saveSteps();
  }

  // 马赛克编辑功能 - 画笔模式
  let currentMosaicIndex = -1;
  let originalImageData = null;
  let currentImageData = null;
  let isDrawing = false;
  let lastDrawPos = null;
  let canvasScale = 1; // 缩放比例
  let originalCanvasWidth = 0;
  let originalCanvasHeight = 0;

  function onMosaic(e) {
    currentMosaicIndex = Number(e.target.dataset.idx);
    const step = steps[currentMosaicIndex];
    if (!step || !step.image) return;

    // 扩展侧边栏宽度
    expandSidebarForMosaic();

    const modal = document.getElementById('mosaicModal');
    const canvas = document.getElementById('mosaicCanvas');
    const ctx = canvas.getContext('2d');

    modal.style.display = 'block';

    const img = new Image();
    img.onload = function() {
      // 保存原始尺寸
      originalCanvasWidth = img.width;
      originalCanvasHeight = img.height;

      // 设置canvas的实际像素尺寸
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.drawImage(img, 0, 0);

      originalImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      currentImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

      // 应用自适应缩放
      setTimeout(() => {
        fitCanvasToContainer();
        updateBrushCursor();
      }, 100); // 稍微延迟以确保DOM已更新

      // 监听窗口大小变化
      window.addEventListener('resize', fitCanvasToContainer);
    };
    img.src = step.image;
  }

  // 画笔光标更新函数
  function updateBrushCursor() {
    const brushCursor = document.getElementById('brushCursor');
    const brushSize = parseInt(document.getElementById('brushSize').value);

    // 考虑缩放的光标大小
    const scaledBrushSize = brushSize * canvasScale;

    brushCursor.style.width = scaledBrushSize + 'px';
    brushCursor.style.height = scaledBrushSize + 'px';
    brushCursor.style.marginLeft = -(scaledBrushSize / 2) + 'px';
    brushCursor.style.marginTop = -(scaledBrushSize / 2) + 'px';
    brushCursor.style.display = 'block';
  }

  // 圆形画笔马赛克函数
  function applyMosaicBrush(imageData, centerX, centerY, brushRadius, pixelSize) {
    const data = imageData.data;
    const width = imageData.width;
    const height = imageData.height;

    // 计算圆形区域的边界
    const startX = Math.max(0, Math.floor(centerX - brushRadius));
    const startY = Math.max(0, Math.floor(centerY - brushRadius));
    const endX = Math.min(width, Math.ceil(centerX + brushRadius));
    const endY = Math.min(height, Math.ceil(centerY + brushRadius));

    // 按像素块处理
    for (let py = startY; py < endY; py += pixelSize) {
      for (let px = startX; px < endX; px += pixelSize) {
        // 检查像素块中心是否在圆形画笔范围内
        const blockCenterX = px + pixelSize / 2;
        const blockCenterY = py + pixelSize / 2;
        const distance = Math.sqrt(
          Math.pow(blockCenterX - centerX, 2) +
          Math.pow(blockCenterY - centerY, 2)
        );

        if (distance <= brushRadius) {
          // 计算这个像素块的平均颜色
          let r = 0, g = 0, b = 0, a = 0;
          let count = 0;

          for (let dy = 0; dy < pixelSize && py + dy < endY; dy++) {
            for (let dx = 0; dx < pixelSize && px + dx < endX; dx++) {
              // 检查像素是否在圆形范围内
              const pixelX = px + dx;
              const pixelY = py + dy;
              const pixelDistance = Math.sqrt(
                Math.pow(pixelX - centerX, 2) +
                Math.pow(pixelY - centerY, 2)
              );

              if (pixelDistance <= brushRadius) {
                const idx = (pixelY * width + pixelX) * 4;
                r += data[idx];
                g += data[idx + 1];
                b += data[idx + 2];
                a += data[idx + 3];
                count++;
              }
            }
          }

          if (count > 0) {
            r = Math.round(r / count);
            g = Math.round(g / count);
            b = Math.round(b / count);
            a = Math.round(a / count);

            // 填充圆形区域内的像素
            for (let dy = 0; dy < pixelSize && py + dy < endY; dy++) {
              for (let dx = 0; dx < pixelSize && px + dx < endX; dx++) {
                const pixelX = px + dx;
                const pixelY = py + dy;
                const pixelDistance = Math.sqrt(
                  Math.pow(pixelX - centerX, 2) +
                  Math.pow(pixelY - centerY, 2)
                );

                if (pixelDistance <= brushRadius) {
                  const idx = (pixelY * width + pixelX) * 4;
                  data[idx] = r;
                  data[idx + 1] = g;
                  data[idx + 2] = b;
                  data[idx + 3] = a;
                }
              }
            }
          }
        }
      }
    }

    return imageData;
  }

  // 计算并应用画布缩放
  function fitCanvasToContainer() {
    const canvas = document.getElementById('mosaicCanvas');
    const container = document.getElementById('canvasContainer');

    if (!originalCanvasWidth || !originalCanvasHeight) return;

    const containerWidth = container.clientWidth - 40; // 留一些padding
    const containerHeight = window.innerHeight * 0.6 - 80; // 70vh高度减去padding和其他元素

    const scaleX = containerWidth / originalCanvasWidth;
    const scaleY = containerHeight / originalCanvasHeight;
    canvasScale = Math.min(scaleX, scaleY, 1); // 不放大，只缩小

    // 设置canvas的显示尺寸
    canvas.style.width = (originalCanvasWidth * canvasScale) + 'px';
    canvas.style.height = (originalCanvasHeight * canvasScale) + 'px';

    console.log('Canvas scaled to:', canvasScale, 'Container size:', containerWidth, 'x', containerHeight, 'Display size:',
      originalCanvasWidth * canvasScale, 'x', originalCanvasHeight * canvasScale);
  }

  // 重置到原始图像
  function resetToOriginal() {
    const canvas = document.getElementById('mosaicCanvas');
    const ctx = canvas.getContext('2d');
    ctx.putImageData(originalImageData, 0, 0);
    currentImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  }

  // 从最后绘制位置到当前位置的插值涂抹
  function drawMosaicLine(fromX, fromY, toX, toY) {
    const brushRadius = parseInt(document.getElementById('brushSize').value) / 2;
    const pixelSize = parseInt(document.getElementById('mosaicSize').value);

    if (!currentImageData) return;

    // 计算两点间的距离
    const distance = Math.sqrt(Math.pow(toX - fromX, 2) + Math.pow(toY - fromY, 2));

    if (distance < 2) {
      // 距离很近，直接涂抹目标位置
      currentImageData = applyMosaicBrush(currentImageData, toX, toY, brushRadius, pixelSize);
    } else {
      // 距离较远，进行插值涂抹
      const steps = Math.ceil(distance / 2);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = fromX + (toX - fromX) * t;
        const y = fromY + (toY - fromY) * t;
        currentImageData = applyMosaicBrush(currentImageData, x, y, brushRadius, pixelSize);
      }
    }

    // 更新canvas显示
    const canvas = document.getElementById('mosaicCanvas');
    const ctx = canvas.getContext('2d');
    ctx.putImageData(currentImageData, 0, 0);
  }

  // 初始化
  async function init() {
    const st = await chrome.storage.local.get(["steps", "recordingState", "recording", "debugLogs", "settings"]);
    steps = st.steps || [];

    // 加载设置
    const settings = st.settings || {};
    autoAnnotationToggle.checked = settings.enableAutoAnnotation || false;

    // 加载语言设置
    const useEnglish = settings.useEnglish || false;
    languageToggle.checked = useEnglish;
    if (languageText) {
      languageText.textContent = useEnglish ? 'English descriptions' : '中文描述';
    }

    // 优先使用新的recordingState，如果没有则从旧的recording迁移
    if (st.recordingState) {
      recordingState = st.recordingState;
    } else if (typeof st.recording === "boolean") {
      // 迁移旧数据
      recordingState = st.recording ? "RECORDING" : "PAUSED";
      chrome.storage.local.set({ recordingState });
      chrome.storage.local.remove("recording");
    } else {
      recordingState = "RECORDING";
    }

    render();
    updateState();
    updateStorageInfo();
    renderDebug(st.debugLogs || []);
  }

  // 绑定事件监听器
  toggleBtn.addEventListener("click", async () => {
    // 三状态循环：RECORDING → PAUSED → STOPPED → RECORDING
    let nextState;
    switch (recordingState) {
      case "RECORDING":
        nextState = "PAUSED";
        break;
      case "PAUSED":
        nextState = "STOPPED";
        break;
      case "STOPPED":
        nextState = "RECORDING";
        break;
      default:
        nextState = "RECORDING";
    }

    await chrome.storage.local.set({ recordingState: nextState });
    recordingState = nextState;
    updateState();

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      chrome.tabs.sendMessage(tab.id, {
        type: "RECORDING_STATE",
        payload: { recordingState: nextState }
      });
    }
  });

  shotBtn.addEventListener("click", async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: "MANUAL_CAPTURE" });
  });

  clrBtn.addEventListener("click", async () => {
    steps = [];
    await chrome.storage.local.set({ steps });
  });

  // 导出MD按钮 - 简化版本
  if (exportMdBtn) {
    exportMdBtn.onclick = function(e) {
      console.log("MD export button clicked via onclick!", e);
      alert("MD Export clicked! Steps: " + steps.length);

      if (steps.length === 0) {
        alert("没有步骤可导出");
        return;
      }

      const md = steps.map((s, i) => [
        `### Step ${i + 1}: ${s.stepText}`,
        ``,
        `URL: ${s.url}`,
        ``,
        `![Step ${i + 1}](${s.image})`,
        ``
      ].join("\n")).join("\n");

      const blob = new Blob([md], {type:"text/markdown;charset=utf-8"});
      const filename = `click-doc-${Date.now()}.md`;

      // 使用简单的下载方法
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 100);

      console.log("MD export completed!");
    };
  }

  // 导出HTML按钮 - 简化版本
  if (exportHtmlBtn) {
    exportHtmlBtn.onclick = function(e) {
      console.log("HTML export button clicked via onclick!", e);
      alert("HTML Export clicked! Steps: " + steps.length);

      if (steps.length === 0) {
        alert("没有步骤可导出");
        return;
      }

      const html = buildHTML(steps);
      const blob = new Blob([html], {type:"text/html;charset=utf-8"});
      const filename = `click-doc-${Date.now()}.html`;

      // 使用简单的下载方法
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 100);

      console.log("HTML export completed!");
    };
  }

  // 导出调试日志按钮 - 简化版本
  if (exportDebugBtn) {
    exportDebugBtn.onclick = async function(e) {
      console.log("Debug export button clicked via onclick!", e);
      alert("Debug Export clicked!");

      try {
        const { debugLogs = [] } = await chrome.storage.local.get(["debugLogs"]);
        console.log("Exporting debug logs:", debugLogs.length, "entries");

        if (debugLogs.length === 0) {
          alert("没有调试日志可导出");
          return;
        }

        const text = debugLogs.map(l => {
          try {
            const timestamp = new Date(l.ts).toISOString();
            const source = l.from || 'unknown';
            const message = l.msg || '';
            const extra = l.extra ? JSON.stringify(l.extra) : '';
            return `${timestamp} [${source}] ${message} ${extra}`.trim();
          } catch (e) {
            return `[格式化错误] ${JSON.stringify(l)}`;
          }
        }).join("\n");

        if (text.length === 0) {
          alert("调试日志内容为空");
          return;
        }

        console.log("Debug content generated, length:", text.length);

        const blob = new Blob([text], {type:"text/plain;charset=utf-8"});
        const filename = `click-doc-debug-${Date.now()}.log`;

        // 使用简单的下载方法
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 100);

        console.log("Debug export completed!");
      } catch (error) {
        console.error("Export debug logs failed:", error);
        alert("导出调试日志失败：" + error.message);
      }
    };
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    chrome.downloads.download({ url, filename, saveAs: true });
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // 监听存储变化
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.steps) {
      steps = changes.steps.newValue || [];
      render();
      updateStorageInfo();
    }
    if (changes.recordingState) {
      recordingState = changes.recordingState.newValue || "STOPPED";
      updateState();
    }
    // 兼容旧的recording字段
    if (changes.recording) {
      recordingState = changes.recording.newValue ? "RECORDING" : "PAUSED";
      updateState();
    }
    if (changes.debugLogs) {
      renderDebug(changes.debugLogs.newValue || []);
    }
  });

  // 马赛克模态框事件监听器 - 画笔模式
  const mosaicModal = document.getElementById('mosaicModal');
  const closeMosaicBtn = document.getElementById('closeMosaic');
  const clearMosaicBtn = document.getElementById('clearMosaic');
  const saveMosaicBtn = document.getElementById('saveMosaic');
  const mosaicSizeSlider = document.getElementById('mosaicSize');
  const mosaicSizeValue = document.getElementById('mosaicSizeValue');
  const brushSizeSlider = document.getElementById('brushSize');
  const brushSizeValue = document.getElementById('brushSizeValue');
  const mosaicCanvas = document.getElementById('mosaicCanvas');
  const brushCursor = document.getElementById('brushCursor');

  // 关闭模态框
  closeMosaicBtn.addEventListener('click', () => {
    mosaicModal.style.display = 'none';
    brushCursor.style.display = 'none';
    currentMosaicIndex = -1;
    originalImageData = null;
    currentImageData = null;
    lastDrawPos = null;
    isDrawing = false;
    canvasScale = 1;
    originalCanvasWidth = 0;
    originalCanvasHeight = 0;

    // 恢复侧边栏宽度
    resetSidebarWidth();

    // 移除resize事件监听器
    window.removeEventListener('resize', fitCanvasToContainer);
  });

  // 画笔大小滑块
  brushSizeSlider.addEventListener('input', (e) => {
    brushSizeValue.textContent = e.target.value;
    updateBrushCursor();
  });

  // 马赛克强度滑块
  mosaicSizeSlider.addEventListener('input', (e) => {
    mosaicSizeValue.textContent = e.target.value;
  });

  // 清除所有马赛克
  clearMosaicBtn.addEventListener('click', () => {
    resetToOriginal();
  });

  // 保存马赛克修改
  saveMosaicBtn.addEventListener('click', () => {
    if (currentMosaicIndex >= 0 && currentMosaicIndex < steps.length) {
      const canvas = document.getElementById('mosaicCanvas');
      const modifiedImageUrl = canvas.toDataURL('image/png');
      steps[currentMosaicIndex].image = modifiedImageUrl;
      saveSteps();
      render();
      mosaicModal.style.display = 'none';
      brushCursor.style.display = 'none';
      currentMosaicIndex = -1;
      originalImageData = null;
      currentImageData = null;
      lastDrawPos = null;
      isDrawing = false;
      canvasScale = 1;
      originalCanvasWidth = 0;
      originalCanvasHeight = 0;

      // 恢复侧边栏宽度
      resetSidebarWidth();

      // 移除resize事件监听器
      window.removeEventListener('resize', fitCanvasToContainer);
    }
  });

  // Canvas 鼠标事件 - 画笔涂抹
  mosaicCanvas.addEventListener('mouseenter', () => {
    console.log('Mouse entered canvas, showing brush cursor');
    updateBrushCursor();
  });

  mosaicCanvas.addEventListener('mouseleave', () => {
    console.log('Mouse left canvas, hiding brush cursor');
    brushCursor.style.display = 'none';
    if (isDrawing) {
      isDrawing = false;
      lastDrawPos = null;
    }
  });

  mosaicCanvas.addEventListener('mousemove', (e) => {
    const rect = mosaicCanvas.getBoundingClientRect();

    // 考虑缩放比例的坐标转换
    const canvasX = (e.clientX - rect.left) / canvasScale;
    const canvasY = (e.clientY - rect.top) / canvasScale;

    // 更新画笔光标位置 - 光标大小也需要相应缩放
    const brushRadius = parseInt(brushSizeSlider.value) / 2;
    const scaledBrushRadius = brushRadius * canvasScale;
    brushCursor.style.left = (e.clientX - scaledBrushRadius) + 'px';
    brushCursor.style.top = (e.clientY - scaledBrushRadius) + 'px';
    brushCursor.style.display = 'block';

    // 根据绘制状态改变光标颜色
    if (isDrawing) {
      brushCursor.style.borderColor = '#00ff00';
      brushCursor.style.boxShadow = '0 0 0 2px rgba(255,255,255,0.8), 0 0 20px rgba(0,255,0,0.8)';
      brushCursor.style.background = 'rgba(0,255,0,0.2)';
    } else {
      brushCursor.style.borderColor = '#ff0000';
      brushCursor.style.boxShadow = '0 0 0 2px rgba(255,255,255,0.8), 0 0 15px rgba(255,0,0,0.6)';
      brushCursor.style.background = 'rgba(255,0,0,0.15)';
    }

    // 如果正在绘制，连续涂抹
    if (isDrawing) {
      if (lastDrawPos) {
        drawMosaicLine(lastDrawPos.x, lastDrawPos.y, canvasX, canvasY);
      } else {
        // 第一次涂抹
        const pixelSize = parseInt(mosaicSizeSlider.value);
        currentImageData = applyMosaicBrush(currentImageData, canvasX, canvasY, brushRadius, pixelSize);
        const ctx = mosaicCanvas.getContext('2d');
        ctx.putImageData(currentImageData, 0, 0);
      }
      lastDrawPos = { x: canvasX, y: canvasY };
    }
  });

  mosaicCanvas.addEventListener('mousedown', (e) => {
    isDrawing = true;
    const rect = mosaicCanvas.getBoundingClientRect();

    // 考虑缩放比例的坐标转换
    const canvasX = (e.clientX - rect.left) / canvasScale;
    const canvasY = (e.clientY - rect.top) / canvasScale;

    lastDrawPos = { x: canvasX, y: canvasY };

    // 更新光标为激活状态
    brushCursor.style.borderColor = '#00ff00';
    brushCursor.style.boxShadow = '0 0 0 2px rgba(255,255,255,0.8), 0 0 20px rgba(0,255,0,0.8)';
    brushCursor.style.background = 'rgba(0,255,0,0.2)';

    // 立即在点击位置涂抹
    const brushRadius = parseInt(brushSizeSlider.value) / 2;
    const pixelSize = parseInt(mosaicSizeSlider.value);
    currentImageData = applyMosaicBrush(currentImageData, canvasX, canvasY, brushRadius, pixelSize);
    const ctx = mosaicCanvas.getContext('2d');
    ctx.putImageData(currentImageData, 0, 0);
  });

  mosaicCanvas.addEventListener('mouseup', () => {
    isDrawing = false;
    lastDrawPos = null;

    // 更新光标为非激活状态
    brushCursor.style.borderColor = '#ff0000';
    brushCursor.style.boxShadow = '0 0 0 2px rgba(255,255,255,0.8), 0 0 15px rgba(255,0,0,0.6)';
    brushCursor.style.background = 'rgba(255,0,0,0.15)';
  });

  // 防止鼠标离开canvas时还在绘制
  document.addEventListener('mouseup', () => {
    if (isDrawing) {
      isDrawing = false;
      lastDrawPos = null;

      // 更新光标为非激活状态
      brushCursor.style.borderColor = '#ff0000';
      brushCursor.style.boxShadow = '0 0 0 2px rgba(255,255,255,0.8), 0 0 15px rgba(255,0,0,0.6)';
      brushCursor.style.background = 'rgba(255,0,0,0.15)';
    }
  });

  // 自动标注开关事件监听
  autoAnnotationToggle.addEventListener('change', async (e) => {
    const { settings = {} } = await chrome.storage.local.get(["settings"]);
    settings.enableAutoAnnotation = e.target.checked;
    await chrome.storage.local.set({ settings });
    console.log('Auto-annotation setting changed to:', e.target.checked);
  });

  // 语言开关事件监听
  languageToggle.addEventListener('change', async (e) => {
    const { settings = {} } = await chrome.storage.local.get(["settings"]);
    settings.useEnglish = e.target.checked;
    await chrome.storage.local.set({ settings });

    // 更新显示文本
    if (languageText) {
      languageText.textContent = e.target.checked ? 'English descriptions' : '中文描述';
    }
    console.log('Language setting changed to:', e.target.checked ? 'English' : 'Chinese');
  });

  // 启动初始化
  init();
});