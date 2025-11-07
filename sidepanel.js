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

  // 初始化
  async function init() {
    const st = await chrome.storage.local.get(["steps", "recordingState", "recording", "debugLogs"]);
    steps = st.steps || [];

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

  // 启动初始化
  init();
});