# Clipboard_Online

一个空白页面剪贴簿：打开后即可在整页输入、复制和粘贴文字。内容会随输入变长，浏览器页面可以向下滚动。文字保存在 Cloudflare 上，其他设备打开同一页面会看到相同内容。没有账号、广告或其他工具。

页面内容不会加密。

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

### 必须创建并绑定 KV

共享内容存放在 Workers KV 中。部署后如果没有绑定，页面仍能打开，但无法在设备之间同步。

1. 在 Cloudflare Dashboard 打开 **Storage & databases** → **KV**（或 **Workers KV**）。
2. 创建一个 KV namespace，名称可自定，例如 `clipboard-online`。
3. 打开该 Pages 项目，进入 **Settings** → **Bindings**（有的界面写作 **Settings** → **Functions** → **KV namespace bindings**）。
4. 添加 KV namespace binding：
   - **Variable name**（变量名）必须填：`CLIPBOARD`
   - **KV namespace** 选择刚刚创建的 namespace
5. 对 Production 和 Preview 都加上同一绑定。
6. 绑定完成后重新部署一次，使 Functions 能读到 `CLIPBOARD`。

仓库里的 `wrangler.toml` 只声明了 `pages_build_output_dir = "./public"`。通过 Git 连接 Pages 时，KV 绑定以控制台设置为准。

部署成功后，Cloudflare 会提供 `*.pages.dev` 地址。之后每次推送到 `main` 都会自动重新部署。

## 使用说明

- 点击页面任意位置即可输入。
- 使用系统或浏览器自带的复制、粘贴即可，包括键盘快捷键和右键菜单。页面不会拦截粘贴。
- 内容变长后，使用浏览器页面滚动查看。
- 输入后会很快写到服务器。其他已打开的页面会定期刷新，从而看到新内容。
