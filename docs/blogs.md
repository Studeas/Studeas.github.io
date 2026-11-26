# Blogs

独立的 `/blogs/` 列表页读取 `src/data/blogs.json`，首页导航的最后一项跳转到该页面。首页不再展示文章列表。每条记录包含 `id`、`title`、`writtenAt`、`summary`、`url` 和 `markdownUrl`；记录顺序即展示顺序。

文章放在 `public/blogs/<slug>/index.html`，Markdown 原稿及配图也放在该目录。Vite 将整个目录复制到 `dist/blogs/`，沿用现有 GitHub Pages 工作流，不需要服务端路由。新增文章时添加目录和 JSON 索引即可；修改 Markdown 不会自动重新生成 HTML，需要同步更新阅读页。

## 已收录内容与来源

- `/blogs/flow-matching-robot-learning/`：来自 `/Users/xiaokangsun/Downloads/flow_matching_robot_learning.html` 和同名 `.md`。HTML 保留原正文、公式 SVG 与插图，采用共享字体样式，并提供返回 `/blogs/` 的导航。Markdown 原样保存；其引用的 4 张本地 SVG 从 HTML 内嵌插图中提取到 `assets/`，并修正独立 XML SVG 所需的属性大小写。π₀ 原论文插图继续引用原文中的 arXiv 图片 URL，需要联网加载。
- `/blogs/gmm-em/`：从 `/Users/xiaokangsun/MyLibrary/ML 机器学习/GMM & EM.md` 恢复，共 298 行。Markdown 原样保存，HTML 通过 Pandoc 的 `--mathml --shift-heading-level-by=-1` 转换，再由 MathJax 将 73 个公式预渲染为自包含 SVG，无浏览器数学排版或 CDN 依赖。

旧网站的 `blogs.json` 只保留 GMM 标题、简介、日期和 `---` 占位正文；本地 Git 最早提交 `8877b0d` 也如此。恢复的笔记 front matter 日期为 `2026-04-13`，博客沿用原索引的 `2025-10-01`，不把笔记 front matter 当作最初撰写日期。

## 固定撰写日期

`writtenAt` 是首次撰写日期，创建文章时填写一次，后续修改正文、重新生成公式、构建和部署都不得刷新它。现有日期沿用原列表：GMM 为 `2025-10-01`，Flow Matching 为 `2026-11-26`。除非作者明确要求纠正历史日期，不修改这两个值。

博客列表直接显示该字段；`scripts/sync-blog-dates.mjs` 将它写入正文标题下的静态 `<time datetime="…">`。`npm run build` 和 GMM 生成脚本都会同步此元数据，避免重建文章时丢失时间。脚本不读取当前时间、文件修改时间、Git 提交时间或 Markdown 中可能被更新的 `date` 字段，也不展示更新时间。

## 验证

运行 `npm run build`，再用 `npm run preview` 检查首页到 `/blogs/` 的导航、两篇文章及返回链接。列表只通过文章标题进入正文，不展示 Read article 或 Markdown 下载按钮；Markdown 原稿继续保存在仓库中。文章是独立页面，可以直接访问或刷新 URL。

## 字体与公式排版

所有博客阅读页引用 `../blog.css`（`public/blogs/blog.css`），后者引入与主页共用的 `public/typography.css`。根据 https://me.axell.top/ 的实际样式，统一采用 IBM Plex Sans 无衬线字体，正文 400 字重，标题与强调 600；中文回退到 PingFang SC、Noto Sans CJK SC、Microsoft YaHei。正文桌面 16px、手机 15px；代码仍使用等宽字体。新增博客也应引用该样式表。

字体文件从 `@fontsource/ibm-plex-sans@5.3.0` 提取，保存在 `public/fonts/ibm-plex-sans/`，包括 400、500、600 常规及斜体的 Latin WOFF2，附 SIL OFL 许可证。页面无需访问 Google Fonts。

GMM 的 Markdown 修改后，使用 `npm run blogs:gmm` 更新 HTML（本地需要 Pandoc，MathJax 已锁定为开发依赖）。常规 `npm run build` 直接复制已生成的页面，CI 不需要安装 Pandoc。行内公式保留 SVG 基线；独立公式有统一留白，手机端长公式在公式区域横向滚动。

## 浮动目录

所有文章在 `<head>` 中引入 `<script defer src="../blog.js"></script>`，与 `blog.css` 配合使用。共享脚本从正文的 h1–h4 自动生成目录，保留已有标题 ID 与公式；h1 对应概览，后续层级通过缩进区分。新增文章沿用这两个文件即可获得相同目录。

1100px 及以上显示左侧浮动目录，可独立滚动，并高亮当前章节；较窄屏幕显示顶部可展开目录，选中章节后自动收起。锚点支持直接访问、刷新和浏览器前进后退。键盘可以操作目录，手机展开后按 Escape 收起；减少动态效果的系统设置会关闭平滑滚动。打印时不显示目录。

Flow Matching 原正文目录标记为 `data-inline-toc`：只有共享脚本成功初始化时才隐藏，禁用 JavaScript 时仍可使用原目录。GMM 的生成脚本保留共享脚本引用，因此重新生成公式不会丢失导航。

## 独立列表页构建

`blogs/index.html` 是 Vite 的第二个 HTML 入口；`vite.config.js` 显式配置 home 和 blogs 两个输入。构建生成真实的 `dist/blogs/index.html`，所以 GitHub Pages 上直接访问及刷新 `/blogs/` 都不依赖 SPA fallback。两个入口共用 React 组件、主题和导航。
