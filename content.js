// content.js — handles events and shows tiny on-page status pill
(function () {
  // 三种状态：RECORDING（录制中）、PAUSED（暂停）、STOPPED（停止）
  let recordingState = "RECORDING"; // "RECORDING" | "PAUSED" | "STOPPED"

  // 同步方式初始化，避免异步问题
  chrome.storage.local.get(["recordingState"], (result) => {
    if (result.recordingState) {
      recordingState = result.recordingState;
    }
    console.log("Content script initialized:", recordingState, "URL:", location.href);
    updatePill();

    // 强制显示当前状态
    switch (recordingState) {
      case "RECORDING":
        showToast("🔴 录制已开启 - 点击页面元素将自动截图");
        break;
      case "PAUSED":
        showToast("⏸️ 录制已暂停 - 点击不会截图");
        break;
      case "STOPPED":
        showToast("⏹️ 插件已停止 - 完全禁用截图功能");
        break;
    }
  });

  const pill = document.createElement("div");
  Object.assign(pill.style, {
    position: "fixed", right: "10px", bottom: "10px",
    background: "rgba(0,0,0,0.7)", color: "#fff",
    padding: "8px 12px", borderRadius: "14px",
    font: "14px system-ui, sans-serif", zIndex: 2147483647,
    pointerEvents: "none"
  });
  pill.textContent = "REC";
  document.documentElement.appendChild(pill);

  chrome.runtime.onMessage.addListener((msg) => {
    console.log("Content script received message:", msg.type);

    if (msg.type === "RECORDING_STATE") {
      const oldState = recordingState;
      recordingState = msg.payload?.recordingState || "STOPPED";
      updatePill();

      // 当状态改变时显示提示
      if (oldState !== recordingState) {
        switch (recordingState) {
          case "RECORDING":
            showToast("🔴 录制已开启 - 点击页面元素将自动截图");
            testClickDetection(); // 测试点击检测功能
            break;
          case "PAUSED":
            showToast("⏸️ 录制已暂停 - 点击不会截图");
            break;
          case "STOPPED":
            showToast("⏹️ 插件已停止 - 完全禁用截图功能");
            break;
        }
      }

      logDebug("RECORDING_STATE received", {
        oldState,
        newState: recordingState,
        from: msg.from || 'unknown'
      });
    } else if (msg.type === "MANUAL_CAPTURE") {
      console.log("Processing MANUAL_CAPTURE request");
      manualCapture();
    } else if (msg.type === "DEBUG_TEST") {
      // 用于调试的测试消息
      debugTestClick();
    } else {
      console.log("Unknown message type in content script:", msg.type);
    }
  });

  function updatePill() {
    switch (recordingState) {
      case "RECORDING":
        pill.textContent = "REC";
        pill.style.background = "rgba(217,48,37,0.85)"; // 红色
        pill.style.color = "white";
        break;
      case "PAUSED":
        pill.textContent = "PAUSE";
        pill.style.background = "rgba(251,188,5,0.85)"; // 橙色
        pill.style.color = "white";
        break;
      case "STOPPED":
        pill.textContent = "STOP";
        pill.style.background = "rgba(95,99,104,0.85)"; // 灰色
        pill.style.color = "white";
        break;
    }
  }

  const hl = document.createElement("div");
  Object.assign(hl.style, {
    position: "fixed", border: "2px solid red", background: "rgba(255,0,0,0.15)",
    zIndex: 2147483647, pointerEvents: "none", display: "none", borderRadius: "50%"
  });
  document.documentElement.appendChild(hl);

  window.addEventListener("click", (e) => {
    // 立即显示点击反馈
    showClickRipple(e.clientX, e.clientY);

    console.log("Click detected, state:", recordingState);

    // 检查录制状态
    if (recordingState !== "RECORDING") {
      console.log("Ignoring click - not in recording state");
      return;
    }

    const t = e.target;
    if (!(t instanceof Element)) {
      console.log("Target is not an Element");
      return;
    }

    // 添加视觉高亮
    const rect = t.getBoundingClientRect();
    showHL(rect);

    console.log("Processing click for element:", t.tagName, "Rect:", rect);

    // 使用统一的processEvent函数处理所有点击
    processEvent("click", t);
  }, { passive: true, capture: true });

  window.addEventListener("input", (e) => {
    if (recordingState !== "RECORDING") return;
    const t = e.target;
    if (!(t instanceof HTMLElement)) return;
    if (["INPUT","TEXTAREA"].includes(t.tagName)) processEvent("input", t);
  }, { passive: true });

  window.addEventListener("change", (e) => {
    if (recordingState !== "RECORDING") return;
    processEvent("change", e.target);
  }, { passive: true });

  // 添加键盘快捷键监听作为备用方案
  window.addEventListener("keydown", (e) => {
    // Command+Shift+R (macOS) 或 Ctrl+Shift+R (Windows/Linux) - 切换录制
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'r') {
      e.preventDefault();
      toggleRecordingFromContent();
      logDebug("Keyboard shortcut triggered: Toggle recording");
    }
    // Command+Shift+Y (macOS) 或 Ctrl+Shift+Y (Windows/Linux) - 打开侧边栏
    else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      openSidebarFromContent();
      logDebug("Keyboard shortcut triggered: Open sidebar");
    }
  }, { passive: true });

  async function processEvent(kind, target) {
    if (!(target instanceof Element)) {
      logDebug("processEvent: target is not Element", { target: String(target) });
      return;
    }

    const selector = getNiceSelector(target);
    const text = getCleanText(target, kind);
    const stepText = buildStepText(kind, selector, text, target);

    // 获取元素位置信息用于标注
    const rect = target.getBoundingClientRect();
    const devicePixelRatio = window.devicePixelRatio || 1;

    // 不进行任何阻止检查，让每次点击都能截图
    console.log("Processing click for element at:", rect);

    console.log("Processing", kind, "for", target.tagName, "at", {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      height: Math.round(rect.height)
    });

    // 直接进行截图，不使用复杂的超时机制
    try {
      console.log("Starting screenshot for", selector);

      let res;
      try {
        console.log("Sending CAPTURE_VIEWPORT request");
        res = await sendMessageWithTimeout(
          { type: "CAPTURE_VIEWPORT" },
          3000, // 3秒超时
          0 // 不重试，直接失败
        );

        console.log("Screenshot response received:", {
          ok: res?.ok,
          dataLength: res?.dataUrl?.length
        });

        if (!res?.ok || !res?.dataUrl) {
          throw new Error(res?.error || "截图失败");
        }
      } catch (captureError) {
        console.error("Screenshot failed:", captureError);
        showToast("⚠️ 截图失败，请重试");
        return;
      }

      // 在content script中添加标注
      let finalImage = res.dataUrl;
      try {
        console.log("Adding annotation to image");
        finalImage = await addAnnotationToImage(res.dataUrl, rect, devicePixelRatio, stepText);
        console.log("Annotation completed");
      } catch (annotationError) {
        console.error("Annotation failed, using original image:", annotationError);
        // 如果标注失败，使用原始截图
        showToast("⚠️ 标注失败，使用原始截图");
      }

      const step = {
        ts: Date.now(),
        url: location.href,
        selector,
        text,
        kind,
        stepText,
        image: finalImage
      };

      await saveStep(step);
      showToast("✅ 已截图并标注");
      console.log("Screenshot and annotation completed successfully");

    } catch (error) {
      console.error("Screenshot process error:", error);
      showToast(`❌ 截图失败：${error.message.substring(0, 50)}`);
    }
  }

  // 改进的消息发送函数，避免通道关闭错误
  async function sendMessageWithTimeout(message, timeout = 3000, maxRetries = 1) {
    let lastError;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        // 检查扩展上下文是否有效
        if (!chrome.runtime || !chrome.runtime.id) {
          throw new Error("扩展上下文无效");
        }

        const response = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            reject(new Error(`消息超时 (${timeout}ms) - 尝试 ${attempt + 1}/${maxRetries + 1}`));
          }, timeout);

          try {
            chrome.runtime.sendMessage(message, (response) => {
              clearTimeout(timer);

              // 检查runtime错误
              if (chrome.runtime.lastError) {
                const errorMsg = chrome.runtime.lastError.message;
                // 如果是通道关闭错误，提供更友好的错误信息
                if (errorMsg.includes("message port closed") || errorMsg.includes("receiving end")) {
                  reject(new Error("消息通道已关闭，请重试"));
                } else {
                  reject(new Error(errorMsg || "通信错误"));
                }
              } else {
                resolve(response);
              }
            });
          } catch (sendError) {
            clearTimeout(timer);
            reject(sendError);
          }
        });

        // 检查响应是否有效
        if (!response) {
          throw new Error("收到空响应");
        }

        logDebug("sendMessageWithTimeout success", {
          attempt: attempt + 1,
          messageType: message.type,
          hasResponse: true
        });

        return response; // 成功则返回

      } catch (error) {
        lastError = error;
        logDebug("sendMessageWithTimeout attempt failed", {
          attempt: attempt + 1,
          error: String(error),
          errorMessage: error.message,
          messageType: message.type,
          willRetry: attempt < maxRetries
        });

        // 如果不是最后一次尝试，等待一下再重试
        if (attempt < maxRetries) {
          const delay = 500; // 简化重试延迟
          logDebug("Waiting before retry", { delay: delay, attempt: attempt + 1 });
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }

    // 所有尝试都失败了，提供详细的错误信息
    logDebug("All sendMessageWithTimeout attempts failed", {
      maxAttempts: maxRetries + 1,
      finalError: String(lastError),
      messageType: message.type
    });

    throw lastError;
  }

  function showClickRipple(x, y) {
    const size = 56;
    const el = document.createElement("div");
    Object.assign(el.style, {
      position: "fixed",
      left: (x - size / 2) + "px",
      top: (y - size / 2) + "px",
      width: size + "px",
      height: size + "px",
      borderRadius: "50%",
      border: "3px solid #d93025",
      background: "rgba(217,48,37,0.12)",
      zIndex: 2147483647,
      pointerEvents: "none",
      transform: "scale(0.85)",
      opacity: "0.9",
      transition: "transform 300ms ease-out, opacity 600ms ease-out"
    });
    document.documentElement.appendChild(el);
    requestAnimationFrame(() => {
      el.style.transform = "scale(1.3)";
      el.style.opacity = "0";
    });
    setTimeout(() => { el.remove(); }, 650);
  }

  function showToast(msg) {
    const el = document.createElement("div");
    Object.assign(el.style, {
      position: "fixed",
      left: "50%",
      bottom: "20px",
      transform: "translateX(-50%)",
      background: "rgba(0,0,0,0.85)",
      color: "#fff",
      padding: "8px 12px",
      borderRadius: "14px",
      font: "13px system-ui, sans-serif",
      zIndex: 2147483647,
      pointerEvents: "none",
      opacity: "0",
      transition: "opacity 120ms ease"
    });
    el.textContent = msg;
    document.documentElement.appendChild(el);
    requestAnimationFrame(() => { el.style.opacity = "1"; });
    setTimeout(() => {
      el.style.opacity = "0";
      setTimeout(() => el.remove(), 160);
    }, 1600);
  }

  function showHL(r) {
    // 不检查rect有效性，直接处理
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;

    // 固定使用50像素半径 + 8px padding
    const radius = 58; // 50 + 8
    const diameter = radius * 2;

    hl.style.left = (cx - radius) + "px";
    hl.style.top = (cy - radius) + "px";
    hl.style.width = diameter + "px";
    hl.style.height = diameter + "px";

    // 添加动画效果
    hl.style.transition = "all 0.3s ease-out";
    hl.style.transform = "scale(0.8)";
    hl.style.opacity = "0.8";

    // 显示高亮
    hl.style.display = "block";

    // 动画展开效果
    requestAnimationFrame(() => {
      hl.style.transform = "scale(1)";
      hl.style.opacity = "1";
    });

    // 延长显示时间
    setTimeout(() => {
      hl.style.transition = "opacity 0.2s ease-out";
      hl.style.opacity = "0";
      setTimeout(() => {
        hl.style.display = "none";
        hl.style.transition = "";
        hl.style.transform = "";
      }, 200);
    }, 800);

    logDebug("showHL displayed", {
      rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
      center: { x: Math.round(cx), y: Math.round(cy) },
      radius: Math.round(radius)
    });
  }

  function getCleanText(el, kind) {
    if (el instanceof HTMLInputElement && el.type === "password") return "•••";
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const v = (el.value || "").trim().replace(/\s+/g, " ");
      return v.slice(0, 80);
    }
    const t = (el.innerText || "").trim().replace(/\s+/g, " ");
    return t.slice(0, 80);
  }

  function buildStepText(kind, selector, text, el) {
    switch (kind) {
      case "click": return `Click ${selector}${text ? ` — "${text}"` : ""}`;
      case "input": return `Type ${text ? `"${text}" ` : ""}into ${selector}`;
      case "change":
        if (el instanceof HTMLSelectElement) {
          const opt = el.selectedOptions?.[0]?.text?.trim() || text;
          return `Select "${opt}" from ${selector}`;
        } else if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
          return `${el.checked ? "Check" : "Uncheck"} ${selector}`;
        }
        return `Change ${selector}${text ? ` — "${text}"` : ""}`;
      default: return `Interact ${selector}`;
    }
  }

  function getNiceSelector(el) {
    if (!(el instanceof Element)) return "";
    if (el.id) return `#${el.id}`;
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && parts.length < 4) {
      let sel = node.nodeName.toLowerCase();
      if (node.className && typeof node.className === "string") {
        const cls = node.className.trim().split(/\s+/).slice(0, 2).join(".");
        if (cls) sel += "." + cls;
      }
      parts.unshift(sel);
      node = node.parentElement;
    }
    return parts.join(" > ");
  }

  async function saveStep(step) {
    const { steps = [] } = await chrome.storage.local.get(["steps"]);
    steps.push(step);
    await chrome.storage.local.set({ steps });
    logDebug("step saved", { idx: steps.length, kind: step.kind });
  }

  function manualCapture() {
    console.log("manualCapture() called");
    try {
      console.log("Sending CAPTURE_VIEWPORT request for manual capture");
      // 使用简单的消息发送，避免异步错误
      chrome.runtime.sendMessage({ type: "CAPTURE_VIEWPORT" }, (response) => {
        if (chrome.runtime.lastError) {
          console.error("Manual capture failed:", chrome.runtime.lastError.message);
          showToast("手动截图失败：" + chrome.runtime.lastError.message);
          return;
        }

        if (!response || !response.ok) {
          showToast("手动截图失败：" + (response.error || "未知错误"));
          return;
        }

        // 保存截图步骤
        const step = {
          ts: Date.now(),
          url: location.href,
          selector: "viewport",
          text: "",
          kind: "snapshot",
          stepText: "Snapshot current viewport",
          image: response.dataUrl
        };

        // 简化的保存步骤
        chrome.storage.local.get(["steps"], (result) => {
          const steps = result.steps || [];
          steps.push(step);
          chrome.storage.local.set({ steps });
        });

        showToast("手动截图成功");
        console.log("Manual capture successful");
      });
    } catch (e) {
      console.error("Manual capture error:", e);
      showToast("手动截图失败：" + e.message);
    }
  }
  // 测试点击检测功能
  function testClickDetection() {
    logDebug("testClickDetection started", { recordingState });

    // 创建一个测试元素来验证点击检测
    const testDiv = document.createElement('div');
    Object.assign(testDiv.style, {
      position: 'fixed',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      background: 'rgba(76, 175, 80, 0.9)',
      color: 'white',
      padding: '20px',
      borderRadius: '8px',
      fontSize: '16px',
      zIndex: 2147483647,
      cursor: 'pointer',
      boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
      fontFamily: 'system-ui, sans-serif'
    });
    testDiv.textContent = '🖱️ 点击这里测试自动截图功能';
    testDiv.id = 'click-test-element';

    document.body.appendChild(testDiv);

    // 5秒后自动移除
    setTimeout(() => {
      if (testDiv.parentNode) {
        testDiv.parentNode.removeChild(testDiv);
      }
    }, 5000);

    showToast("✅ 点击测试元素已创建，点击它来测试截图功能");
  }

  // 从content script切换录制状态 - 简化版本
  function toggleRecordingFromContent() {
    try {
      // 使用同步方式获取状态，避免异步错误
      chrome.storage.local.get(["recordingState"], (result) => {
        const currentState = result.recordingState || "STOPPED";

        // 三状态循环：RECORDING → PAUSED → STOPPED → RECORDING
        let nextState;
        switch (currentState) {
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

        // 设置新状态
        chrome.storage.local.set({ recordingState: nextState });

        // 更新本地状态
        recordingState = nextState;
        updatePill();

        // 显示提示
        switch (nextState) {
          case "RECORDING":
            showToast("🔴 录制已开启 - 点击页面元素将自动截图");
            testClickDetection();
            break;
          case "PAUSED":
            showToast("⏸️ 录制已暂停 - 点击不会截图");
            break;
          case "STOPPED":
            showToast("⏹️ 插件已停止 - 完全禁用截图功能");
            break;
        }

        console.log("Recording state toggled:", currentState, "→", nextState);
      });
    } catch (e) {
      console.error("Toggle recording error:", e);
      showToast("切换录制状态失败");
    }
  }

  // 从content script打开侧边栏
  async function openSidebarFromContent() {
    try {
      // 向background script发送消息打开侧边栏
      const response = await sendMessageWithTimeout({ type: "OPEN_SIDEBAR" }, 1500, 1);
      if (response?.ok) {
        showToast("侧边栏已打开");
      } else {
        showToast("打开侧边栏失败");
      }
      logDebug("Sidebar open requested from content script");
    } catch (e) {
      showToast(`打开侧边栏失败：${e.message.substring(0, 30)}`);
      logDebug("openSidebarFromContent error", { err: String(e) });

      // 如果通信失败，提示用户重新加载扩展
      if (e.message.includes("消息通道") || e.message.includes("通信")) {
        setTimeout(() => {
          showToast("💡 请重新加载扩展或刷新页面");
        }, 2000);
      }
    }
  }

  // 调试用：模拟点击事件
  function debugTestClick() {
    const testElement = document.querySelector('#click-test-element') || document.body;
    const clickEvent = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      clientX: window.innerWidth / 2,
      clientY: window.innerHeight / 2
    });
    testElement.dispatchEvent(clickEvent);
    logDebug("debugTestClick triggered", { element: testElement.tagName });
  }

  // 在content script中添加图片标注功能
  async function addAnnotationToImage(dataUrl, rect, dpr = 1, stepText = "Step") {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');

          if (!ctx) {
            throw new Error('无法获取canvas context');
          }

          // 绘制原始图片
          ctx.drawImage(img, 0, 0);

          const scale = dpr || 1;
          const x = Math.round(rect.x * scale);
          const y = Math.round(rect.y * scale);
          const w = Math.round(rect.width * scale);
          const h = Math.round(rect.height * scale);

          // 绘制简洁的单个红色圆圈
          const cx = x + w / 2;
          const cy = y + h / 2;

          // 固定使用50像素半径的圆圈，简单明了
          const radius = 50; // 固定50像素半径
          console.log("Drawing circle with 50px radius at position:", x, y);

          // 单一红色圆圈 - 简洁清晰，但更明显
          ctx.lineWidth = Math.max(3 * scale, 3); // 增加线宽
          ctx.strokeStyle = "red";
          ctx.fillStyle = "rgba(255, 0, 0, 0.25)"; // 增加填充透明度，更明显
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // 添加步骤标题背景
          const headerH = Math.max(45 * scale, 45);
          ctx.fillStyle = "rgba(0,0,0,0.7)";
          ctx.fillRect(0, 0, img.width, headerH);

          // 添加步骤标题文字
          ctx.fillStyle = "white";
          ctx.font = `bold ${Math.max(18 * scale, 18)}px system-ui, sans-serif`;
          ctx.shadowColor = "rgba(0,0,0,0.5)";
          ctx.shadowBlur = Math.max(4 * scale, 4);
          ctx.shadowOffsetX = Math.max(2 * scale, 2);
          ctx.shadowOffsetY = Math.max(2 * scale, 2);
          ctx.fillText(stepText.slice(0, 120), Math.max(16 * scale, 16), headerH - Math.max(15 * scale, 15));

          // 重置阴影
          ctx.shadowColor = "transparent";
          ctx.shadowBlur = 0;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 0;

          // 在右下角添加点击指示器
          const indicatorSize = Math.max(30 * scale, 30);
          const indicatorX = img.width - indicatorSize - Math.max(20 * scale, 20);
          const indicatorY = img.height - indicatorSize - Math.max(20 * scale, 20);

          ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
          ctx.strokeStyle = "red";
          ctx.lineWidth = Math.max(3 * scale, 3);
          ctx.beginPath();
          ctx.arc(indicatorX + indicatorSize/2, indicatorY + indicatorSize/2, indicatorSize/3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // 转换为dataURL
          const annotatedDataUrl = canvas.toDataURL('image/png');
          resolve(annotatedDataUrl);

        } catch (error) {
          reject(error);
        }
      };

      img.onerror = () => {
        reject(new Error('图片加载失败'));
      };

      img.src = dataUrl;
    });
  }

  async function logDebug(msg, extra = undefined) {
    try {
      // 检查chrome.storage是否可用
      if (!chrome || !chrome.storage || !chrome.storage.local) {
        console.warn("Chrome storage not available, skipping debug log");
        return;
      }

      const { debugLogs = [] } = await chrome.storage.local.get(["debugLogs"]);
      const safeExtra = (() => {
        try {
          const extraStr = JSON.stringify(extra);
          // 限制extra大小，避免存储过大对象
          return extraStr.length > 1000 ? extraStr.substring(0, 1000) + "..." : extraStr;
        } catch {
          return String(extra).substring(0, 200);
        }
      })();

      debugLogs.push({
        ts: Date.now(),
        from: "content",
        url: location.href.substring(0, 200), // 限制URL长度
        msg: msg.substring(0, 200), // 限制消息长度
        extra: safeExtra
      });

      // 保持最近500条记录，因为我们有更大的存储空间
      if (debugLogs.length > 500) {
        debugLogs.splice(0, debugLogs.length - 500);
      }

      await chrome.storage.local.set({ debugLogs });
    } catch (e) {
      // 静默处理错误，避免影响主要功能
      console.warn("Debug logging failed:", e.message);
    }
  }
})();