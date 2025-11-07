# Click Doc Builder — 技术规格文档

## 系统架构

### 组件交互流程
```
用户点击页面 → Content Script捕获 → Background Script截图 → Content Script标注 → 存储到Chrome Storage → Side Panel显示/导出
```

### 数据流
1. **输入**: 用户点击事件 (DOM Event)
2. **处理**: 元素定位 → 截图请求 → 图像标注
3. **存储**: 步骤数据 + Base64图像
4. **输出**: MD/HTML文档

## 核心算法

### 1. 元素选择器生成
```javascript
function getNiceSelector(el) {
  if (el.id) return `#${el.id}`;
  // 生成CSS选择器，最多4层
  const parts = [];
  let node = el;
  while (node && parts.length < 4) {
    let sel = node.nodeName.toLowerCase();
    if (node.className) {
      const cls = node.className.trim().split(/\s+/).slice(0, 2).join(".");
      if (cls) sel += "." + cls;
    }
    parts.unshift(sel);
    node = node.parentElement;
  }
  return parts.join(" > ");
}
```

### 2. 图像标注算法
```javascript
// 固定50像素半径红色圆圈
const radius = 50;
const cx = x + w / 2;  // 元素中心X
const cy = y + h / 2;  // 元素中心Y

// 绘制圆圈
ctx.beginPath();
ctx.arc(cx, cy, radius, 0, Math.PI * 2);
ctx.strokeStyle = "red";
ctx.lineWidth = 3;
ctx.stroke();
```

### 3. 存储优化
```javascript
// 步骤数据结构
const step = {
  ts: Date.now(),                    // 时间戳
  url: location.href,               // 页面URL
  selector: "css-selector",         // 元素选择器
  text: "element text",             // 元素文本
  kind: "click|input|change",       // 交互类型
  stepText: "human readable step",  // 步骤描述
  image: "data:image/png;base64,..." // 截图数据
};
```

## API 接口

### Internal Messages

#### Content → Background
```javascript
{ type: "CAPTURE_VIEWPORT" }
{ type: "OPEN_SIDEBAR" }
```

#### Background → Content
```javascript
{ type: "RECORDING_STATE", payload: { recordingState: "RECORDING|PAUSED|STOPPED" } }
{ type: "MANUAL_CAPTURE" }
```

### Chrome APIs Used

#### Storage API
```javascript
// 存储
await chrome.storage.local.set({ steps, recordingState, debugLogs });

// 读取
const data = await chrome.storage.local.get(["steps", "recordingState"]);
```

#### Tabs API
```javascript
// 截图
const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });

// 消息传递
chrome.tabs.sendMessage(tabId, { type: "RECORDING_STATE" });
```

#### Downloads API
```javascript
// 下载文件
chrome.downloads.download({
  url: blobUrl,
  filename: "document.md",
  saveAs: true
});
```

## 性能优化

### 1. 图像处理
- 使用Canvas 2D API进行客户端图像处理
- 避免多次base64编码/解码
- 固定标注尺寸减少计算量

### 2. 存储管理
- 限制调试日志数量（500条）
- 实时监控存储使用率
- 90MB阈值警告机制

### 3. 事件处理
- 使用`{ passive: true }`优化滚动性能
- 异步处理避免阻塞主线程
- 错误隔离防止功能失效

## 错误处理策略

### 1. 截图失败
```javascript
// 重试机制
try {
  const response = await sendMessageWithTimeout(message, 3000, 0);
} catch (error) {
  showToast("截图失败，请重试");
  // 降级到无标注截图
}
```

### 2. 存储空间不足
```javascript
if (totalSize > 90 * 1024 * 1024) {
  showStorageWarning();
  // 阻止新截图但允许导出
}
```

### 3. 权限问题
```javascript
if (!chrome.storage?.local) {
  console.warn("Chrome storage not available");
  // 降级到内存模式
}
```

## 安全考虑

### 1. 数据隔离
- 每个域名独立存储步骤
- 不跨域共享数据
- 本地存储仅限扩展访问

### 2. 内容安全
- 使用manifest v3 CSP策略
- 避免eval()等危险函数
- 输入验证和转义

### 3. 权限最小化
- 仅请求必要的权限
- host_permissions限制为<all_urls>
- 不访问敏感用户数据

## 兼容性

### Chrome版本要求
- **最低版本**: Chrome 88+
- **推荐版本**: Chrome 100+
- **测试版本**: Chrome 120+

### 功能降级
- Service Worker不可用时降级到Background Page
- Canvas不可用时使用原始截图
- 存储不可用时使用内存模式

## 扩展性设计

### 1. 插件化标注
```javascript
// 支持自定义标注样式
function annotateImage(imageData, options) {
  const {
    annotationType = 'circle',
    color = 'red',
    size = 50,
    text = ''
  } = options;
  // 标注逻辑
}
```

### 2. 多格式导出
```javascript
// 支持自定义导出格式
const exporters = {
  markdown: exportToMarkdown,
  html: exportToHTML,
  pdf: exportToPDF,  // 未来功能
  docx: exportToDOCX // 未来功能
};
```

### 3. 主题系统
```css
/* 支持自定义主题 */
:root {
  --primary-color: #d93025;
  --secondary-color: #fbbc04;
  --background-color: #ffffff;
  --text-color: #333333;
}
```

## 监控和日志

### 调试级别
```javascript
const LOG_LEVELS = {
  ERROR: 0,  // 仅错误
  WARN: 1,   // 警告及以上
  INFO: 2,   // 信息及以上
  DEBUG: 3   // 所有日志
};
```

### 关键指标
- 截图成功率
- 平均响应时间
- 存储使用率
- 错误频率

### 日志格式
```javascript
{
  ts: 1703123456789,
  from: "content|background",
  url: "https://example.com",
  msg: "Screenshot completed",
  extra: { duration: 245, size: 156780 }
}
```

---

这份技术文档提供了系统实现的详细规格，便于开发者理解和维护代码。