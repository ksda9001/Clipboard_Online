# Clipboard_Online

[English](README.en.md)

**公开共享、无需登录、跨设备同步。** 任何访客均可阅读和编辑同一份文字；请不要写入私密或重要且无备份的内容。本文记录当前功能分支的实现，合并部署前请在独立本地环境验证。

一个空白页面剪贴簿：打开后即可在整页输入、复制和粘贴文字。内容会随输入变长，浏览器页面可以向下滚动。文字保存在 Cloudflare 上，其他设备打开同一页面会看到相同内容。没有账号、广告或其他工具。

页面内容不会加密。

## 三分钟上手（在本地测试，不写在线剪贴板）

为转移短文字或测试文本使用；需要保密、独立私有笔记或强一致多人编辑时，请选其他工具。安装 Node.js 20+，复制以下命令：

```bash
git clone https://github.com/ksda9001/Clipboard_Online.git
cd Clipboard_Online
# 当前 PR 尚未合并时切换到功能分支；合并后跳过此行
git switch dot/clipboard-reliability-seo-20261227
npx wrangler pages dev public --kv CLIPBOARD
```

打开终端中的 HTTP 本地地址，并开两个浏览器标签页。等首次加载成功，在 A 输入 `local-demo: hello` 并等待保存成功；B 处于可见状态时稍后即可读取。不要用部署预览做写入实验（它与生产共用 KV）。当前客户端 350ms 防抖、约 2.5 秒可见页面刷新；KV 最终一致性使跨设备延迟不固定；文字上限 500,000 字符。

| 现象 | 处理 |
|---|---|
| 首次加载失败 | 检查本地 Pages Functions、CLIPBOARD 绑定及网络，成功前不要编辑。 |
| 保存冲突 | 将本地文稿与服务器版本对照并合并，只有确认后保存；不确定先复制本地稿到安全位置。 |
| B 无变化 | 检查保存状态、可见页刷新及命名空间是否相同。 |
| 长文本超限/未同步 | 留存本地副本，缩减后再编辑。 |

源码入口：[页面](public/index.html)、[客户端](public/app.js)、[API](functions/api/book.js)、[测试](tests/clipboard.test.mjs)。

## 本地预览

页面本身是静态文件，但共享保存依赖 Cloudflare Pages Functions 和 KV。只开普通静态服务器时，页面可以打开，但无法把内容存到服务器。

本地完整预览需要 Node.js，并在仓库根目录执行：

```bash
npx wrangler pages dev public --kv CLIPBOARD
```

然后打开命令输出里的本地地址。`--kv CLIPBOARD` 会在本地模拟名为 `CLIPBOARD` 的 KV 绑定。

## 部署到 Cloudflare Pages

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)，打开 **Workers & Pages**。
2. 选择 **Create application**，再进入 **Pages**，选择 **Import an existing Git repository**（导入现有 Git 仓库）。
3. 授权并选中本仓库 `Clipboard_Online`，然后开始设置。
4. 在构建与部署设置中填写：

| 配置项 | 值 |
| --- | --- |
| Framework preset（框架预设） | None（无） |
| Production branch（生产分支） | `main` |
| Build command（构建命令） | `exit 0` |
| Build output directory（构建输出目录） | `public` |
| Root directory（根目录） | 留空（仓库根目录） |

说明：

- 本站没有编译步骤。构建命令留空也可以；如果控制台要求必须填写，使用 `exit 0`。
- 网站文件位于 `public/`，因此输出目录必须设为 `public`，不要设为仓库根目录。
- `functions/` 目录中的 Pages Functions 会随项目一起部署，不需要另写构建命令。

### 必须绑定 KV

共享内容存放在 Workers KV 中。部署后如果没有绑定，页面仍能打开，但无法在设备之间同步。

本仓库的 `wrangler.toml` 含有 `pages_build_output_dir`，因此 Pages 以该文件为配置来源。生产环境和预览环境的 KV 绑定都写在这个文件里，变量名必须是 `CLIPBOARD`：

```toml
[[kv_namespaces]]
binding = "CLIPBOARD"
id = "<your-existing-kv-namespace-id>"

[[env.preview.kv_namespaces]]
binding = "CLIPBOARD"
id = "<your-existing-kv-namespace-id>"

[[env.production.kv_namespaces]]
binding = "CLIPBOARD"
id = "<your-existing-kv-namespace-id>"
```

只在控制台或 API 里给项目加绑定不够：生产部署会按 `wrangler.toml` 覆盖这些设置。如果以后更换 KV namespace，需要改上述 `id`，再重新部署。

部署成功后，Cloudflare 会提供 `*.pages.dev` 地址。之后每次推送到 `main` 都会自动重新部署。

## 使用说明

- 点击页面任意位置即可输入。
- 使用系统或浏览器自带的复制、粘贴即可，包括键盘快捷键和右键菜单。页面不会拦截粘贴。
- 内容变长后，使用浏览器页面滚动查看。
- 等待首次加载成功后才能编辑。输入后会尝试保存，并在页顶显示同步状态；其他已打开的页面会定期刷新。
- 如果服务器报告版本冲突，自动保存会暂停，并同时显示服务器版本与本地编辑。核对合并后显式保存，或选择丢弃本地编辑。不要在未同步时关闭页面。

## 数据兼容与搜索索引

此次改进保留原有 `CLIPBOARD` KV 绑定、`content` 键、`{text, version, updatedAt}` 数据结构、`/api/book` GET/PUT 接口及根路径编辑页，无数据迁移。旧的纯文本也能读取。Cloudflare KV 存在最终一致性，版本检查只能发现服务器可见的冲突，不保证并发写入的原子性；重要文字请另行备份。现有预览和生产命名空间相同，因此不要用部署预览执行写入测试。

根路径和接口标记 `noindex`，避免把共享文字当成 SEO 内容；`/about` 是可索引的静态说明页，提供独立的描述、社交卡片和结构化数据，sitemap 仅列此页。robots/索引指令不是访问控制。若使用已经确认的自定义主域名，统一更新该页 canonical、OG URL、图片链接、结构化数据、robots sitemap 地址及 sitemap URL。

## 自动化回归测试

在 Node.js 20 或更高版本运行 `node --test tests/clipboard.test.mjs`。测试通过本地模拟 KV 和 DOM 验证兼容、保存错误、版本冲突及 SEO 规则，不读取或修改云端内容。
