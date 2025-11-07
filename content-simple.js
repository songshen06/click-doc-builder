// content.js — 简化版本，避免异步错误
(function () {
  let recordingState = "RECORDING";

  // 初始化
  chrome.storage.local.get(["recordingState"]).then(({recordingState: state}) => {
    if (state) recordingState = state;
    console.log("Content script initialized:", recordingState);
    updatePill();
  });

  // 状态指示器
  const pill = document.createElement("div");
  Object.assign(pill.style, {
    position: "fixed", right: "10px", bottom: "10px",
    background: "#d93025", color: "#fff",
    padding: "8px 12px", borderRadius: "14px",
    font: "14px system-ui, sans-serif", zIndex: 2147483647,
    pointerEvents: "none"
  });
  pill.textContent = "REC";
  document.documentElement.appendChild(pill);

  function updatePill() {
    switch (recordingState) {
      case "RECORDING":
        pill.textContent = "REC";
        pill.style.background = "#d93025";
        break;
      case "PAUSED":
        pill.textContent = "PAUSE";
        pill.style.background = "#fbbc04";
        break;
      case "STOPPED":
        pill.textContent = "STOP";
        pill.style.background = "#5f6368";
        break;
    }
  }

  // 消息监听
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "RECORDING_STATE") {
      recordingState = msg.payload?.recordingState || "STOPPED";
      updatePill();
    }
  });

  // 点击事件 - 简化版本
  window.addEventListener("click", (e) => {
    if (recordingState !== "RECORDING") return;

    try {
      // 直接发送简单截图请求
      chrome.runtime.sendMessage({ type: "CAPTURE_VIEWPORT" }, (response) => {
        if (chrome.runtime.lastError) {
          console.error("Screenshot failed:", chrome.runtime.lastError.message);
          alert("截图失败：" + chrome.runtime.lastError.message);
          return;
        }

        if (!response || !response.ok) {
          alert("截图失败：" + (response.error || "未知错误"));
          return;
        }

        console.log("Screenshot successful");
      });
    } catch (error) {
      console.error("Click handler error:", error);
      alert("截图出错：" + error.message);
    }
  }, true);

  // 键盘快捷键
  window.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'r') {
      e.preventDefault();
      // 简单的状态切换
      const nextState = recordingState === "RECORDING" ? "PAUSED" : "RECORDING";
      chrome.storage.local.set({ recordingState: nextState });
    }
  }, true);

})();