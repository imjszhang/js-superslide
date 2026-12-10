# Stage 0.0 Context Brief — AIPOCH Open-Science Sprint 2026

> **状态**：已基于用户确认（定位 / 受众 / 篇幅）与 [`github.com/aipoch/open-science`](https://github.com/aipoch/open-science) 实时仓库（`2026-12-10` 抓取，`main` 最新提交 `2026-12-09T16:59:58Z`）完成锚定。

---

## 1. Confirmed Deck Positioning（用户已确认）
- **核心定位**：**AIPOCH Open-Science 活动 / 黑客松（Sprint）招募宣发**（全新原创视觉与叙事，不复用历史目录 `decks/open-science-sprint-2026-extreme/` 的任何视觉布局、SelectBox 或 1° 倾斜等模仿桥段）。
- **目标受众**：**科研人员 + AI 开发者**（懂复现痛点，也看重架构克制、开源协议与诚实评测，反感夸大广告腔）。
- **语言与术语**：**中文为主**，自然保留 `.science`、`Provenance`、`Fork to continue`、`Python / R`、`MCP`、`Apache-2.0`、`SKILL.md` 等原始专业术语。
- **目标篇幅**：**约 `3–4 分钟`（`7–8 幕`）**。
  - *（2026-12-10 篇幅修订记录：经用户确认的 Stage 1 方案与 2026-12-10 对齐决定，将篇幅收紧为高密度 **5 幕 / 19 拍 / 约 2 分 37 秒**，保留全部核心因果与 4 种视觉媒介；原 7–8 幕意向留档备查。）*
- **核心 CTA**：安装/试用 AIPOCH Open-Science，报名 **2026.12.20 — 12.22** 线上 72 小时研究冲刺，带着自己的问题产出并提交一份可审阅、可 Fork 的 **`.science` 研究包**。

---

## 2. Project Identity & Verified Authoritative Links
- **项目名称**：**AIPOCH Open-Science**
- **官网 / 下载页**：`https://aipoch.com/open-science` · `https://aipoch.com/open-science/download`
- **GitHub 仓库**：`https://github.com/aipoch/open-science`（创建于 `2026-07-03`，截至 `2026-12-10`：**`5,041` Stars**、**`538` Forks**）
- **开源协议**：**Apache License 2.0**（`Apache-2.0`）
- **最新版本**：**`v1.4.3`**（发布于 `2026-12-09`）
- **学术预印本**：Ouyang et al. (2026), *AIPOCH Open-Science: An Open-Source AI Research Workbench with Reproducible .science Packages*, **`arXiv:2610.17110`** (`cs.SE`)
- **Zenodo DOI**：`10.5281/zenodo.22252246`
- **一句话定义（摘自官方简体中文 `README.md`）**：面向可复现科学研究的**本地优先、开源 AI 研究工作台**，支持灵活选择模型；分享可移交的 `.science` 包让他人检查结果背后的证据，也可导出 **Research Film（研究影片）** 展示得到结果的过程。
- **官方安装入口**：
  - 桌面端：macOS 12+（Apple Silicon / Intel DMG）、Windows 10/11 x64（签名安装包 / Microsoft Store / `winget install --id AIPOCH.Open-Science --exact --source winget`）、Linux（x64 & ARM64 AppImage / `.deb`）
  - Homebrew Cask：`brew install --cask open-science`
  - 独立 CLI / Web UI（Node.js 22.13.0+）：`npm install --global @aipoch/open-science`（另有含内置 Node 的独立发布包与 `brew install aipoch/tap/open-science`）
- **社区渠道**：GitHub Issues / Discussions · Discord (`discord.gg/zxQAYjReRv`) · X (`@aipoch_ai`) · `aipoch.com/open-science`

---

## 3. Verified Core Architecture & Capabilities（来源：`aipoch/open-science` `README.md`）
1. **`.science` 可移植研究包（核心交换契约）**
   - 导出选定的对话分支、文件版本、Notebook 记录与验证证据为单个 `.science` 文件（也可携带对应分支已生成的 Research Film 播放器）。
   - 接收方**无需登录模型服务商**即可导入并打开为**只读记录（`readOnly: true`）**，将任意图表或表格追溯回原始输入与执行历史。
   - **安全边界**：导入**不会复制**发送方的 Provider、模型、API Key、OAuth 会话或外部凭证；历史旧包保持兼容；包本身只是研究资料，不授予执行权限。
   - 点击 **`Fork to continue`**（或 `fork_session`）即可基于只读记录创建**可写副本**，接入自己的数据与模型继续研究，且不会静默放行挂起操作。
2. **过程级溯源（Provenance）**
   - 打开任意生成产物的 **Provenance**，按版本查看内容标识、生成代码、执行历史、输入文件、环境清单、所属对话上下文与审阅证据。
   - **诚实原则**：*“Evidence AIPOCH Open-Science could not verify is marked unavailable.”*（无法核验的证据会明确标记为不可用；验证记录仅描述发送方执行的检查。）
   - 支持编辑已完成的提问并重发以**创建对话分支**，保留原分支供对比切换。
3. **Research Film（研究影片导出）**
   - 在桌面端针对已完成的研究分支选择 **Generate research film**，由所配置模型基于真实会话记录生成带英文旁白的演示影片，可下载 HTML 播放器或导出 MP4。
4. **本地优先、权限分级与模型无关**
   - 项目数据、设置、产物版本、溯源证据与日志默认留在本地计算机；API Key 使用系统安全凭证存储（同时 `README.md` 坦诚列出外部数据流：模型请求、联网搜索、远程连接器、更新/商店/模型下载）。
   - 三档权限：`Ask for approval` / `Auto-approve edits` / `Full access`。
   - 灵活后端：主流模型提供商、自定义网关、本地兼容模型服务，或受支持的 Claude / Codex 订阅。
5. **计算环境与文献/知识流**
   - 内置 **Python** 与 **R** 持久 Notebook 内核 + 无状态 Shell。
   - 远程算力：**Remote Compute (SSH)**（含 Slurm 调度模式，密码通过本地隐藏终端录入，永不进入 MCP JSON / 日志），并支持用户自连 **Kubernetes、Hugging Face Jobs、Modal、Ray**（提交前需明确审批）。
   - 文献流：支持 Zotero 导入、`v1.4.3` 新增 **PubMed 检索与导入**、PDF 抽取与本地 OCR 语言包。
   - 扩展性：科学数据连接器、内置与商店可扩展 **Skills（`SKILL.md`）** 与 Specialists。
6. **MCP 互联与外部 Agent 生态**
   - 提供 3 组本地 stdio MCP 服务：**`open-science-core`**、**`open-science-research`**、**`open-science-literature`**。
   - `README.md` 明确列出 **31 款**可接入的本地客户端：22 枚徽章（WorkBuddy、Codex CLI、Claude Code、OpenCode、Hermes、Antigravity、Gemini CLI、Grok Build、Kimi CLI、Cursor Agent、Qwen Code、Qoder CLI、GitHub Copilot、Pi、Kiro CLI、Kilo、Mistral Vibe、DeepSeek TUI / Harness、Reasonix、Aider、Devin、Trae CLI）+ 9 款列表（Amp、AtomCode、Claude Desktop、Cline、CodeBuddy、MiMo、OpenClaw、Raven、Vela）。
7. **`v1.4.3` 最新亮点（`2026-12-09` 发布）**
   - 离线语音听写（macOS / Windows，本地下载一次模型即可识别，音频留在本机）；PubMed 检索并导入文献库；本地 Web App 补齐 skills / specialists / Team sign-in / handoffs / downloads；附件按引用传递精确版本（不再每轮重发）；更快的冷启动与共享委托任务运行时、更小桌面安装包。

---

## 4. Verified Benchmark Results（来源：`README.md#benchmark-performance`）
> **必须保留的官方口径**：以下为 AIPOCH 团队在 `2026 年 8–12 月` 期间的**本地自测结果**，使用不同指标、模型与任务集，未针对 v1.4.3 全部重跑；完整报告公开于 `aipoch.com/benchmark/open-science`。严禁只挑最高分隐藏低分项。

| 任务类型 | 基准 | 结果（AIPOCH 本地运行） |
|---|---|---|
| 复现已发表结果 | `CORE-Bench-Hard` | **`36/37`**（**`97.30%`**，含重测） |
| 文献全文本问答 | `LitQA2-FullText, Test` | **`70/75`**（**`93.33%`**） |
| 文献全文本检索 | `LitQA2-FullText-Search, Test` | **`68/75`**（`90.67% Recall@30`） |
| 带引用回答撰写 | `ScholarQA-CS2` (100 val) | **`0.9289/1`** 综合分（非官方 test 集） |
| 生信数据分析 | `BiomniBench-DA, Public 50` | **`79.05`** 裁判均分 |
| 科学工作流执行 | `TB-Science 0.1` (70 tasks) | **`69.05%`**（`145/210` 本地运行，无官方排名） |
| 科研工作流对比 | `ASI-Bench` (同模型本地) | `59.46` on B4（Codex `55.45`） / `56.11` on B2（Codex `56.09`） |
| 假设生成 | `DiscoveryBench` (25 val) | `0.7467/1` 均分（本地模型裁判） |
| 科研软件修复 | `SWE-bench Science` (119 tasks) | **`52.10%`**（`62/119`，GPT-6 Astra） |
| 论文对比制表 | `ArxivDIGESTables-Clean` (100 test) | **`49.03%`**（替代裁判本地运行） |
| ML/NLP 实验复现 | `AstaBench SUPER-Expert` (45 tasks) | **`46.30%`**（DeepSeek Flash/Max） |

---

## 5. AIPOCH Open-Science Sprint 2026 赛讯（公开报道交叉检索）
- **活动名称**：**AIPOCH Open-Science Sprint 2026**（开放科学黑客松）
- **活动日期**：**`2026 年 12 月 20 日 — 12 月 22 日`**（为期 3 天 / 72 小时线上年终研究冲刺；距离 `2026-12-10` 还有 **10 天**）
- **选题方向（公开自选课题，面向计算与数据密集型研究）**：
  - **方向 A · 论文复现与二次分析**：基于已有论文或公开数据集，重新计算、交叉验证或换一种方法重做分析。
  - **方向 B · 科研 Agent / 开放科学工作流**：依托 AIPOCH Open-Science、MCP 与 `SKILL.md` 构建可复用的文献、质控、统计或研究工作流。
- **核心提交物**：一份可审阅、可溯源、可 Fork 延续的 **`.science` 研究包**（并可配合导出 Research Film 辅助展示）。
- **已由用户确认的补充信息**：
  - **规模与奖池**：**全球招募约 500 名 · 万元级现金奖池**（已确认可上屏）。
  - **终幕补充渠道**：新增 **`公众号：AIPOCH`**（不额外放二维码/短链）。
  - **品牌图标与字体**：从 `aipoch/open-science/resources/` 拉取官方图标（`assets/aipoch-icon.png` / `assets/aipoch-icon-dark.png`），并使用 OFL 开源思源/Noto CJK 字体经 `subset-font` 裁剪为轻量子集 `.woff2` 随单文件离线内联。

---

## 6. External Open-Science Pain-Point Anchors（沿用已核实一手文献，仅作前三幕引子）
- **Gabelica, Bojčić & Puljak (2022)**, *Journal of Clinical Epidemiology*（2022 年 5 月在线，10 月刊出）：`1,792` 篇 BioMed Central 开放获取论文在数据声明中承诺“经合理请求可提供” → `254`（`14%`）回复 → 仅 **`123`（`6.8%`）** 实际提供可复用数据（`1,669` / 约 `93.1%` 未回或拒绝）。文献记录的常见未提供原因包括：联系邮箱失效或人员变动、数据遗失、格式杂乱难以整理、时间不足，以及伦理/机构合规手续限制。
- **Errington et al. (2021)**, *Reproducibility Project: Cancer Biology*, *eLife*（2021 年 12 月，历时 8 年，2013–2021）：计划复现 53 篇高影响因子**临床前**肿瘤学论文（2010–2012）的 `193` 项实验 → 仅完成 **`50`** 项（跨 `23` 篇论文，`143` 项 ≈ `74.1%` 未完成，原因含原始数据缺失、方法描述模糊、材料不可得、作者失联、上游步骤受阻与成本限制）；原始阳性结果复现的**中位效应量缩小 `85%`**（`92%` 的单项弱于原报告）。
