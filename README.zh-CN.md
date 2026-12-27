[English](README.md) | [Русский](README.ru.md) | **中文**

# 面向 DeepSeek Harness 的 OpenRouter 免费配额

![version](https://img.shields.io/badge/version-1.0.4-blue) ![license](https://img.shields.io/badge/license-MIT-green) ![DeepSeek Harness](https://img.shields.io/badge/DeepSeek%20Harness-0.3.x%20%7C%200.4.0--alpha.1-lightgrey)

无需离开 DeepSeek Harness，即可查看 OpenRouter 今日还剩多少免费请求。指示器位于模型选择器左侧，显示 `剩余 / 上限`，下方附有细进度条。将鼠标悬停或使用键盘聚焦，即可查看完整的配额明细。数据直接来自 OpenRouter 的 `/key` API，无需猜测限额，也无需另行维护请求计数器。

**无需额外输入 API 密钥。** 插件使用当前 OpenRouter 路由已有的凭据。密钥保留在主机端，只发送给 OpenRouter。如果 API 暂时不可用，指示器会保留最后一次成功读取的数值，并标注“数据可能已过期”，而不会误显示为零。

**安装简单。** 配置好 OpenRouter 路由后，克隆本仓库或解压发行包，再通过 **Plugins → Add plugin** 选择对应文件夹。如果智能体具备插件管理工具，可以请它克隆本仓库，并使用 `install_bundle` 安装本地文件夹。无需修改 DSH 内核。[安装详情](#安装)。

![DeepSeek Harness 真实会话中的配额指示器](docs/screenshots/real-indicator.png)

_真实运行的 DeepSeek Harness 截图（俄语界面）。_

<details>
<summary>查看配额详情提示框与界面示意图</summary>

![真实会话中的配额详情](docs/screenshots/real-tooltip.png)

![指示器示意图](docs/screenshots/indicator.png)

![配额详情示意图](docs/screenshots/tooltip.png)

_第一张为真实截图，其余两张为渲染示意图。_

</details>

## 功能

- **真实配额，不做猜测** — 数据来自 `GET https://openrouter.ai/api/v1/key`（`data.free_model_daily_requests`：`used`、`limit`、`remaining`）。代码中没有写死的上限，不维护自己的请求计数器，也不使用金额上限（`limit_remaining`）。
- **无需重新输入密钥** — 插件通过 DSH 凭据服务解析路由自身使用的同一密钥（路由配置中的 `apiKeyEnv`）。
- **仅对 OpenRouter 显示** — 只要所选模型属于已配置为 OpenRouter 的供应商路由（免费或付费模型均可），在开始画面和已打开的会话中都会显示；切换到其他供应商时立即隐藏。
- **颜色提示** — 剩余超过 25% 为绿色，10%–25% 为黄色，低于 10% 为红色，暂无数据时为灰色（`— / —`）。
- **始终保持新鲜** — 在切换供应商时、通过 OpenRouter 路由调用模型后、指示器可见期间每 30 秒，以及点击指示器时刷新。并行读取由主机端共享缓存去重；轮询不会消耗模型请求配额。
- **诚实呈现故障** — API 临时不可用时保留最后一次成功读取的数值，变暗并标注“数据可能已过期”，而不是显示虚假的零。
- **跟随原生主题** — 基于 DSH 主题令牌构建，支持浅色与深色主题，且不会增加输入框高度。
- **多语言界面** — 英语、俄语与中文（容器语言环境为 `zh`）。

## 工作原理

1. 客户端部分渲染到输入框的 `conversation.input.right` 插槽 —— 该插槽正位于模型选择器之前。它从标准投影/模型目录读取会话当前选择的模型，并向主机请求该路由的配额快照。
2. 主机部分根据实际配置判定路由是否指向 OpenRouter：`@deepseek-ai/dsh-llm-pi-ai` 供应商配置中 `baseURL` 为 openrouter.ai、内置的 `openrouter` 路由，或本插件 `routes` 配置中的显式条目。从不依据显示名称判断。
3. 主机解析路由的 `apiKeyEnv` 凭据，用它调用 OpenRouter 的 `/key` 接口，缓存结果（TTL 20 秒、并发去重），并且只向页面提供数字 —— 密钥永远不会出现在页面、日志或本仓库中。
4. 通过 OpenRouter 路由完成一次流式模型调用后，主机在后台刷新该路由的缓存。

## 要求与兼容性

- DeepSeek Harness `^0.3.0-rc.1 || ^0.4.0-alpha.1`（`engines.dsh`）。保留原有 0.3.x 支持；1.0.4 已在实际的 DSH 0.4.0-alpha.1 Web Host 和 Client 上验证。隔离测试验证了配额指示器、提示框、手动刷新、路由识别、缓存以及对未经身份验证请求的拒绝。未使用真实 API 密钥，也未发送模型请求。

- 已在 DSH 中配置的 OpenRouter 供应商路由（通过 `@deepseek-ai/dsh-llm-pi-ai` 或内置 `openrouter` 路由），且 API 密钥可用。
- 无运行时依赖：插件为纯 JavaScript，只使用宿主提供的服务。

DSH 0.4.0-alpha.1 兼容性检查（模拟配额，非真实账号数据）：

![DSH 0.4.0-alpha.1 compatibility](docs/screenshots/compat-0.4.0-alpha.1.png)

## 安装

1. 克隆本仓库（或从 Releases 页面下载并解压最新发布包 `dsh-openrouter-quota-<version>.tgz`）。
2. 在 DeepSeek Harness 中打开 **Plugins → Add plugin**，选择克隆/解压后的文件夹。
3. 确认 `openrouter-quota` 行已启用，然后选择一个 OpenRouter 模型 —— 指示器将出现在模型选择器旁。

也可通过插件管理工具/智能体安装：

```text
install_bundle target=<本文件夹的路径>
```

如需卸载，在 **Plugins** 中禁用或移除 `dsh-openrouter-quota` bundle。本插件不修改 DSH 内核。

## 配置：非标准路由

当路由配置的 `baseURL` 位于 openrouter.ai 时会自动识别。经本地中继/代理到达 OpenRouter 的路由（其 `baseURL` 为环回地址）不会被自动识别；请在插件行配置中显式声明，将供应商路由 ID 映射到其凭据环境变量名：

```yaml
- id: openrouter-quota
  name: dsh-openrouter-quota
  config:
    routes:
      my-openrouter-route: OR_API_KEY
```

值是路由已经在用的凭据引用*名称* —— 切勿将真实 API 密钥粘贴到插件配置中。

## 已知限制

- 自动识别覆盖 `@deepseek-ai/dsh-llm-pi-ai` 的供应商路由。其他适配器插件拥有的路由需要显式 `routes` 条目。
- 重置倒计时以免费层级每日 00:00 UTC 重置为前提（与 OpenRouter 文档一致）。若 OpenRouter 未为某密钥返回 `free_model_daily_requests`（例如该密钥没有免费额度资格），指示器显示 `— / —`，卡片将解释原因。
- 悬停卡片定位在指示器上方并限制在视口内；在极窄窗口中卡片仍完整位于画面内，但可能与指示器分离。
- 指示器绑定于输入框的 `conversation.input.right` 插槽与模型目录。若未来 DSH 版本重命名这些扩展点，指示器将不再出现（输入框其余部分不受影响）。

## 隐私与安全

- API 密钥由主机通过 DSH 凭据服务解析，仅在请求期间保留在内存中，绝不写入磁盘、日志、快照或本仓库。
- 主机接口（`GET /__dsh-openrouter-quota/snapshot`）为只读，仅返回配额数字。
- 插件不向任何其他地址发出请求，且只使用路由自身的密钥访问 `openrouter.ai`。

## 开发

仓库结构：

- `index.js` — 主机端：路由识别、`/key` 轮询、去重缓存、快照接口。
- `client.js` — 网页指示器（输入框插槽、悬停卡片、30 秒轮询）。
- `cordis.patch.yml`、`package.json` — bundle 清单（`engines.dsh`）。
- `locale/*.json`、`docs/`、`icon.svg` — 插件管理器元数据与详情页。
- `test/host.test.mjs` — 基于桩的的主机逻辑检查（无网络）：`node test/host.test.mjs`（Node ≥ 20）。

## 许可证

[MIT](LICENSE)。代码为原创作品，不含捆绑的第三方代码；运行时仅使用 DeepSeek Harness 宿主自身提供的服务。

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
