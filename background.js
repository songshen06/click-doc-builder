// background.js - service worker: capture, annotate, side panel, badges
async function setBadge(recording) {
  const text = recording ? "REC" : "PAUS";
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color: recording ? "#d93025" : "#5f6368" });
}

async function setBadgeFromState(recordingState) {
  let text, color;
  switch (recordingState) {
    case "RECORDING":
      text = "REC";
      color = "#d93025"; // 红色
      break;
    case "PAUSED":
      text = "PAUS";
      color = "#fbbc04"; // 橙色
      break;
    case "STOPPED":
      text = "STOP";
      color = "#5f6368"; // 灰色
      break;
    default:
      text = "OFF";
      color = "#5f6368";
  }
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color });
}

chrome.runtime.onInstalled.addListener(async () => {
  // default states - 使用新的三状态系统
  const { recordingState } = await chrome.storage.local.get(["recordingState"]);
  if (!recordingState) {
    await chrome.storage.local.set({ recordingState: "RECORDING", steps: [] });
  }
  await setBadgeFromState(recordingState || "RECORDING");

  // Enable side panel with our page
  try {
    await chrome.sidePanel.setOptions({ path: "sidepanel.html", enabled: true });
    logDebug("onInstalled: sidePanel enabled");
  } catch(e) {
    // older Chrome may not support; ignore
    console.warn("sidePanel API not available:", e);
    logDebug("onInstalled: sidePanel not available", { err: String(e) });
  }
});

chrome.action.onClicked.addListener(async (tab) => {
  // toggle through three states then open sidebar
  const { recordingState = "STOPPED" } = await chrome.storage.local.get(["recordingState"]);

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
  await setBadgeFromState(nextState);

  // notify tab
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, {
      type: "RECORDING_STATE",
      payload: { recordingState: nextState }
    });
  }

  // open side panel
  try {
    await chrome.sidePanel.open({ tabId: tab.id });
  } catch(e) {}
});

// keyboard commands
chrome.commands.onCommand.addListener(async (command) => {
  console.log("Command received:", command); // 调试日志

  if (command === "toggle-recording") {
    const { recordingState = "STOPPED" } = await chrome.storage.local.get(["recordingState"]);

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
    await setBadgeFromState(nextState);

    // 通知所有标签页状态改变
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab.id) {
        try {
          chrome.tabs.sendMessage(tab.id, {
            type: "RECORDING_STATE",
            payload: { recordingState: nextState }
          });
        } catch (e) {
          // 忽略无法发送消息的标签页
        }
      }
    }

    console.log("Recording state toggled to:", nextState);
  } else if (command === "open-sidebar") {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      try {
        await chrome.sidePanel.open({ tabId: tab.id });
        console.log("Sidebar opened");
      } catch(e) {
        console.error("Failed to open sidebar:", e);
      }
    }
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  try {
    console.log("Background script received message:", msg.type, "from:", sender?.tab?.url);

    if (msg.type === "CAPTURE_WITH_BOX") {
      console.log("Handling CAPTURE_WITH_BOX");
      handleCaptureWithBox(msg, sender, sendResponse);
      return true; // 异步响应
    } else if (msg.type === "CAPTURE_VIEWPORT") {
      console.log("Handling CAPTURE_VIEWPORT");
      handleCaptureViewport(msg, sender, sendResponse);
      return true; // 异步响应
    } else if (msg.type === "OPEN_SIDEBAR") {
      console.log("Handling OPEN_SIDEBAR");
      handleOpenSidebar(msg, sender, sendResponse);
      return true; // 异步响应
    } else {
      console.log("Unknown message type:", msg.type);
    }
  } catch (error) {
    console.error("Message handler error:", error);
    try {
      sendResponse({ ok: false, error: String(error) });
    } catch (responseError) {
      console.error("Failed to send error response in message handler:", responseError);
    }
    return true;
  }
});

async function handleCaptureWithBox(msg, sender, sendResponse) {
  try {
    const { rect, devicePixelRatio, stepText } = msg.payload;

    // 验证rect参数
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      throw new Error(`Invalid element dimensions: ${rect?.width}x${rect?.height}`);
    }

    let winId = sender?.tab?.windowId;

    // 如果无法从sender获取windowId，尝试查询当前活动窗口
    if (!winId) {
      const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      winId = tabs[0]?.windowId;
    }

    if (!winId) {
      throw new Error("无法获取窗口ID");
    }

    logDebug("CAPTURE_WITH_BOX request", {
      winId,
      url: sender?.tab?.url,
      rect: {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      }
    });

    // 添加重试机制
    let dataUrl;
    let retryCount = 0;
    const maxRetries = 3;

    while (retryCount < maxRetries) {
      try {
        dataUrl = await chrome.tabs.captureVisibleTab(winId, { format: "png" });
        break; // 成功则退出重试循环
      } catch (captureError) {
        retryCount++;
        logDebug("CAPTURE_WITH_BOX retry", { attempt: retryCount, error: String(captureError) });

        if (retryCount >= maxRetries) {
          throw captureError; // 重试次数用完，抛出错误
        }

        // 等待一小段时间再重试
        await new Promise(resolve => setTimeout(resolve, 100 * retryCount));
      }
    }

    if (!dataUrl) {
      throw new Error("截图数据为空");
    }

    // 由于Service Worker环境限制，暂时返回未标注的截图
    // 在未来的版本中可以考虑在content script中处理标注
    logDebug("CAPTURE_WITH_BOX success (no annotation due to SW limitations)", {
      dataLen: dataUrl?.length,
      note: "Annotation disabled in Service Worker"
    });
    sendResponse({ ok: true, dataUrl, annotated: false });
  } catch (e) {
    console.error(e);
    logDebug("CAPTURE_WITH_BOX error", { err: String(e) });
    sendResponse({ ok: false, error: String(e) });
  }
}

async function handleOpenSidebar(msg, sender, sendResponse) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      await chrome.sidePanel.open({ tabId: tab.id });
      logDebug("Sidebar opened from content request");
      sendResponse({ ok: true });
    } else {
      throw new Error("No active tab found");
    }
  } catch (e) {
    console.error("Failed to open sidebar:", e);
    logDebug("handleOpenSidebar error", { err: String(e) });
    sendResponse({ ok: false, error: String(e) });
  }
}

async function handleCaptureViewport(msg, sender, sendResponse) {
  try {
    console.log("CAPTURE_VIEWPORT request from:", sender?.tab?.url);

    let winId = sender?.tab?.windowId;

    // 如果无法从sender获取windowId，尝试查询当前活动窗口
    if (!winId) {
      const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      winId = tabs[0]?.windowId;
      console.log("Using active tab windowId:", winId);
    }

    if (!winId) {
      throw new Error("无法获取窗口ID");
    }

    // 直接截图，不重试
    const dataUrl = await chrome.tabs.captureVisibleTab(winId, { format: "png" });

    if (!dataUrl) {
      throw new Error("截图数据为空");
    }

    console.log("Screenshot successful, data length:", dataUrl.length);

    // 确保响应被正确发送
    try {
      sendResponse({ ok: true, dataUrl });
    } catch (responseError) {
      console.error("Failed to send response:", responseError);
    }

  } catch (e) {
    console.error("Screenshot error:", e);
    try {
      sendResponse({ ok: false, error: e.message });
    } catch (responseError) {
      console.error("Failed to send error response:", responseError);
    }
  }
}

// async function annotate(dataUrl, rect, dpr = 1, stepText = "Step") {
  // Annotation moved to content.js due to Service Worker limitations
  /*
  try {
    const img = await createImage(dataUrl);

    // 验证图像尺寸
    if (!img || img.width === 0 || img.height === 0) {
      throw new Error("Invalid image dimensions");
    }

    const canvas = new OffscreenCanvas(img.width, img.height);
    const ctx = canvas.getContext("2d");

    if (!ctx) {
      throw new Error("Could not get canvas context");
    }

    ctx.drawImage(img, 0, 0);

  const scale = dpr || 1;
  const x = Math.round(rect.x * scale);
  const y = Math.round(rect.y * scale);
  const w = Math.round(rect.width * scale);
  const h = Math.round(rect.height * scale);

  // Draw a circular highlight centered around the target
  const cx = x + w / 2;
  const cy = y + h / 2;
  const padding = Math.round(6 * scale); // 减小padding
  const radius = Math.round(Math.max(w, h) / 2) + padding;

  // 绘制多层圆圈效果，模拟点击涟漪
  // 外层淡红色圆圈
  ctx.lineWidth = Math.max(3 * scale, 3);
  ctx.strokeStyle = "rgba(255, 100, 100, 0.6)";
  ctx.fillStyle = "rgba(255, 0, 0, 0.08)";
  ctx.beginPath();
  ctx.arc(cx, cy, radius + Math.round(10 * scale), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 中层红色圆圈
  ctx.lineWidth = Math.max(4 * scale, 4);
  ctx.strokeStyle = "red";
  ctx.fillStyle = "rgba(255, 0, 0, 0.15)";
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 内层深红色圆圈，模拟点击中心
  const innerRadius = Math.max(Math.round(4 * scale), 4);
  ctx.fillStyle = "rgba(200, 0, 0, 0.8)";
  ctx.beginPath();
  ctx.arc(cx, cy, innerRadius, 0, Math.PI * 2);
  ctx.fill();

  // 添加十字准星定位线
  ctx.strokeStyle = "rgba(255, 0, 0, 0.8)";
  ctx.lineWidth = Math.max(2 * scale, 2);
  ctx.setLineDash([Math.round(5 * scale), Math.round(5 * scale)]);

  // 水平线
  ctx.beginPath();
  ctx.moveTo(cx - radius - Math.round(15 * scale), cy);
  ctx.lineTo(cx - innerRadius - Math.round(5 * scale), cy);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx + innerRadius + Math.round(5 * scale), cy);
  ctx.lineTo(cx + radius + Math.round(15 * scale), cy);
  ctx.stroke();

  // 垂直线
  ctx.beginPath();
  ctx.moveTo(cx, cy - radius - Math.round(15 * scale));
  ctx.lineTo(cx, cy - innerRadius - Math.round(5 * scale));
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx, cy + innerRadius + Math.round(5 * scale));
  ctx.lineTo(cx, cy + radius + Math.round(15 * scale));
  ctx.stroke();

  ctx.setLineDash([]); // 重置虚线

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

  // 绘制点击图标（手指图标简化版）
  ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
  ctx.strokeStyle = "red";
  ctx.lineWidth = Math.max(3 * scale, 3);
  ctx.beginPath();
  ctx.arc(indicatorX + indicatorSize/2, indicatorY + indicatorSize/2, indicatorSize/3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const blob = await canvas.convertToBlob({ type: "image/png" });
    return await blobToDataURL(blob);

  } catch (error) {
    console.error("Annotation error:", error);
    throw new Error(`图片标注失败: ${error.message}`);
  }
}

// */ // End of commented annotate function

function createImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = dataUrl;
  });
}
function blobToDataURL(blob) {
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.readAsDataURL(blob);
  });
}

// keep badge in sync if changed elsewhere
chrome.storage.onChanged.addListener((changes) => {
  if (changes.recordingState) {
    setBadgeFromState(changes.recordingState.newValue);
  }
  // 兼容旧的recording字段
  if (changes.recording) {
    // 如果还在使用旧的recording字段，迁移到新系统
    const newValue = changes.recording.newValue;
    const newState = newValue ? "RECORDING" : "PAUSED";
    chrome.storage.local.set({ recordingState: newState });
    setBadgeFromState(newState);
  }
});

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
      from: "background",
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