# 隐私政策部署指南

## 🌐 如何让隐私政策页面可访问

### 推荐方案：GitHub Pages（免费）

1. **创建GitHub仓库**
   - 创建名为 `click-doc-builder-privacy` 的公开仓库
   - 将 `privacy.html` 上传到仓库

2. **启用GitHub Pages**
   - 进入仓库 Settings → Pages
   - Source选择 "Deploy from a branch"
   - Branch选择 "main"，文件夹选择 "/root"
   - 点击Save

3. **获取隐私政策链接**
   ```
   https://yourusername.github.io/click-doc-builder-privacy/privacy.html
   ```

### 备选方案：其他免费静态托管

| 服务 | 特点 | 链接格式 |
|------|------|----------|
| Netlify | 拖拽部署 | https://random-name.netlify.app/privacy.html |
| Vercel | GitHub集成 | https://your-project.vercel.app/privacy.html |
| GitHub Gist | 简单文本 | https://gist.github.com/username/gist-id |
| GitLab Pages | 类似GitHub | https://username.gitlab.io/project/privacy.html |

### 快速部署步骤

#### 使用Netlify（最简单）
1. 访问 [app.netlify.com/drop](https://app.netlify.com/drop)
2. 将 `privacy.html` 文件拖拽到页面
3. 自动获得可访问链接
4. 复制链接用于Chrome商店

#### 使用GitHub Gist
1. 访问 [gist.github.com](https://gist.github.com)
2. 创建新的Gist
3. 粘贴 `privacy.html` 的内容
4. 命名为 `privacy-policy.html`
5. 获得分享链接

## 📝 隐私政策链接格式示例

```
https://yourusername.github.io/click-doc-builder-privacy/privacy.html
https://your-extension-privacy.netlify.app/
https://gist.github.com/username/abcdef123456789
```

## ✅ Chrome商店填写

在开发者控制台的隐私政策字段中填入你的可访问链接即可。

## 🔧 隐私政策页面内容

你的 `privacy.html` 已经包含完整内容：
- 完全本地处理说明
- 无数据收集声明
- 权限用途解释
- 用户权利说明
- 联系方式

选择任意一种方案部署即可获得可访问的隐私政策链接！