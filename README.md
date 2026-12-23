# Clipboard_Online

一个单页剪贴簿网站：在仿旧式公用电话亭电话簿的页面上自由输入、复制和粘贴文字。没有账号、分享、后端存储或其他工具。

页面内容不会加密，也不会上传到任何服务器。文字只停留在当前浏览器的输入框里。

## 本地预览

这是纯静态站点，不需要安装依赖或执行构建。在仓库根目录启动任意静态文件服务即可，例如：

```bash
python3 -m http.server 8080 --directory public
```

然后打开 <http://localhost:8080>。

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
- 部署成功后，Cloudflare 会提供 `*.pages.dev` 地址。之后每次推送到 `main` 都会自动重新部署。

仓库中的 `wrangler.toml` 已写明 `pages_build_output_dir = "./public"`，便于使用 Wrangler 时指向同一输出目录。通过 Git 连接 Pages 时，仍以控制台里的上述设置为准。

## 使用说明

- 在右侧（手机上为整页）备忘区域输入文字。
- 使用系统或浏览器自带的复制、粘贴即可，包括键盘快捷键和右键菜单。
- 页面不会拦截粘贴。
