# 第一次部署指南（从零到可访问网址）

本应用是纯静态网页。部署只是把构建出的 `dist/` 放到一个静态托管地址；学习数据仍然只保存在每个使用者自己的浏览器里，**不会上传到托管平台**。

先选择一种方式：

| 方式 | 适合 | 得到什么 | 数据保存位置 |
| --- | --- | --- | --- |
| A. 只在本机用 | 暂时不打算上线、先自己用 | `http://127.0.0.1:4173/` | 本机浏览器 |
| B. GitHub Pages（推荐） | 电脑 + 手机长期使用、免费、有固定网址 | `https://用户名.github.io/仓库名/` | 各自浏览器 |
| C. Netlify Drop / 其它静态托管 | 不想用 GitHub、几分钟上线 | 平台分配的网址 | 各自浏览器 |

> **重要**：IndexedDB 按“网址（origin）”隔离。`127.0.0.1:5173`、`127.0.0.1:4173`、`https://xxx.github.io/...` 是三个不同的数据空间。请选定一个网址长期使用；换网址时先在旧网址“数据管理 → 导出完整 JSON”，再到新网址导入。

---

## 方式 A：只在本机使用（不部署）

需要先安装 Node.js 20 或更高版本。

```powershell
cd C:\Users\30753\Desktop\aiwork\shujie
npm install
npm run build
npm run preview
```

- 浏览器打开 `http://127.0.0.1:4173/`。
- 以后每次使用：打开终端执行 `npm run preview`，再打开同一地址。
- 也可以 `npm run dev` 用 `http://127.0.0.1:5173/` 开发调试；但它的数据和 `4173` 不共享，选定一个用。
- 不要直接双击 `dist/index.html`（`file://` 下模块脚本与 IndexedDB 行为不稳定）。

---

## 方式 B：部署到 GitHub Pages（推荐，第一次约 10 分钟）

### 准备

- 一个 GitHub 账号（免费）。
- 本机已安装 Git（`git --version` 能输出版本即可）。
- 建议仓库使用 **Public**（免费账号的 GitHub Pages 通常要求公开仓库）；项目不含任何密钥。
- 仓库名用普通名字，例如 `shujie`。不要命名为 `用户名.github.io`（工作流也兼容，但普通仓库更简单）。

### 第 1 步：在 GitHub 创建空仓库

1. 登录 GitHub → 右上角 “+” → **New repository**。
2. Repository name 填 `shujie`（可换成你喜欢的名字）。
3. 选择 **Public**。
4. **不要勾选** “Add a README file”“Add .gitignore”“Choose a license”（保持空仓库）。
5. 点 **Create repository**，复制页面上以 `.git` 结尾的仓库地址，例如：
   `https://github.com/你的用户名/shujie.git`

### 第 2 步：先开启 Pages 的 Actions 发布来源

在新仓库页面：

1. 点 **Settings** → 左侧 **Pages**。
2. 在 **Build and deployment** 下，**Source** 选择 **GitHub Actions**。
3. 不需要再选分支或主题。

> 必须做这一步，否则第一次自动部署会失败并提示 Pages 未启用。

### 第 3 步：把项目推送到 GitHub

在 PowerShell 中执行（把地址换成你自己的）：

```powershell
cd C:\Users\30753\Desktop\aiwork\shujie

git init -b main
git add .
git commit -m "Initial commit: 数阶数学一备考工作台"
git remote add origin https://github.com/你的用户名/shujie.git
git push -u origin main
```

如果第一次提交时提示未配置身份，先执行一次：

```powershell
git config --global user.name "你的名字"
git config --global user.email "你的邮箱"
```

推送时可能需要登录 GitHub（浏览器授权或 Personal Access Token）。`node_modules`、`dist`、`.npm-cache` 已在 `.gitignore` 中，不会被上传。

### 第 4 步：等待自动构建和发布

推送后，仓库顶部 **Actions** 标签会出现 **Deploy to GitHub Pages** 工作流：

1. 点进去，等待 `build` 和 `deploy` 两个任务变成绿色对勾（约 1–3 分钟）。
2. 成功后，在 **Settings → Pages** 顶部会显示访问地址，形如：
   `https://你的用户名.github.io/shujie/`
3. 用电脑浏览器打开该地址，完成首次建档，即可使用。
4. 手机浏览器打开同一地址，也可使用；可“添加到主屏幕”。手机与电脑的数据互不同步，需要同步时用导出/恢复 JSON。

### 第 5 步：以后更新

修改代码后：

```powershell
git add .
git commit -m "更新说明"
git push
```

每次推送到 `main`，GitHub Actions 会自动重新构建并发布，网址不变，已保存的学习数据仍在（因为网址没变）。

### 工作流做了什么

项目已包含 `.github/workflows/deploy.yml`：

- 安装依赖（`npm ci`）；
- 运行全部测试（`npm test`，37 个用例）；
- 自动计算子路径：普通仓库用 `/仓库名/`，`用户名.github.io` 仓库用 `/`；
- 构建 `dist/` 并发布到 GitHub Pages。

不需要你手动执行 `npm run build` 或上传 `dist`。

### 常见问题

| 现象 | 原因 | 解决 |
| --- | --- | --- |
| Actions 里 `deploy` 失败，提示 Pages 未启用或未配置为 GitHub Actions | 第 2 步没做 | Settings → Pages → Source 选 **GitHub Actions**，然后 Actions 里点 **Re-run all jobs** |
| 页面空白或资源 404 | 子路径不对 | 确认用的是工作流（不要手动上传根目录的 `index.html`）；普通仓库会自动用 `/仓库名/` |
| Actions 提示 `npm ci` 失败 | 未提交 `package-lock.json` | 确认仓库根目录有 `package-lock.json` 并已推送 |
| `git push` 被拒绝 | 仓库不是空的，或分支不是 `main` | 新建空仓库重来；或 `git branch -M main` 后重推 |
| 手机上打开是空数据 | 数据只存在各自浏览器 | 在电脑“数据管理”导出完整 JSON（勾选包含图片），发到手机，在手机端“数据管理”导入 |
| 仓库是 Private，Pages 不可用 | 免费账号限制 | 把仓库改为 Public，或改用方式 C |

---

## 方式 C：Netlify Drop 或其它静态托管（不用 Git）

### Netlify Drop（最快）

1. 本机执行：

   ```powershell
   cd C:\Users\30753\Desktop\aiwork\shujie
   npm install
   npm run build
   ```

   （如果拿到的是已构建的压缩包，`dist/` 已存在，可直接用。）

2. 打开 <https://app.netlify.com/drop>，把整个 **`dist` 文件夹**拖进去。
3. 等待上传完成，会得到一个 `https://xxx.netlify.app/` 地址；可直接使用。
4. 以后更新：重新 `npm run build`，把新的 `dist` 再拖到同一个站点（Site → Deploys → Drag and drop），网址不变，数据不丢。

> 不要只拖 `dist` 里的 `index.html`，要拖整个文件夹（含 `assets/`、`samples/`、`favicon.svg`、`.nojekyll`）。

### Cloudflare Pages / Vercel

- 连接同一个 Git 仓库：
  - Build command：`npm run build`
  - Output directory：`dist`
  - Node 版本：20 或更高
- 默认 `base: './'` 使用相对路径，通常可直接工作；若平台部署在子路径且资源 404，在构建命令后加 `--base=/子路径/`。

### 自己的服务器（Nginx / IIS / 对象存储）

把 `dist/` 全部文件上传到站点目录即可。Nginx 示例：

```nginx
server {
    listen 80;
    server_name example.com;
    root /var/www/shujie/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

本应用使用 hash 路由，实际上不需要 `try_files` 回退；但保留也无害。若部署在 `https://example.com/shujie/` 子路径，构建时使用：

```powershell
npm run build -- --base=/shujie/
```

---

## 部署后的首次设置（每个浏览器一次）

1. 打开部署好的网址，完成“先建立备考档案”：把目标考试日期改为官方日期，其余可默认或跳过。
2. 先到 **数据管理 → 导出完整 JSON** 做一次备份，养成习惯。
3. 想用 AI：到 **AI 设置** 填 Base URL、模型名、API Key；默认不保存 Key，公共电脑不要勾选保存。
4. 拍照解析默认“仅保存图片，不自动识别”，需要配置支持图片输入的模型或走“复制提示词 → 粘贴 JSON”流程。
5. 在手机上也打开同一网址，各自建档、各自保存；需要迁移数据时用导出/恢复。

---

## 从本机迁移到线上

如果你已经在本机 `http://127.0.0.1:4173/` 使用过一段时间：

1. 在旧地址：**数据管理 → 勾选“同时导出图片” → 导出完整 JSON**。
2. 打开新的线上地址，完成一次临时建档（为了进入主界面）。
3. **数据管理 → 选择备份文件** → 校验 → 预览中勾选全部集合并选择“替换”（或“合并”）→ 确认恢复。
4. 恢复完成后，线上数据与本机一致；之后固定使用线上地址。

API Key 不会随备份迁移，需要在新地址重新填写。
