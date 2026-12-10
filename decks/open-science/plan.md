# Stage 1 Deck Plan (v2.1) — AIPOCH Open-Science Sprint 2026

## 1. Subject, Delivery Mode & Fact Boundary
- **Entity & Verified Links**: **AIPOCH Open-Science**（`v1.4.3`，`2026-12-09` 发布 · `Apache-2.0` · `5,041` Stars / `538` Forks，快照日期 `2026-12-10` · Ouyang et al., 2026, `arXiv:2610.17110` · Zenodo DOI `10.5281/zenodo.22252246` · 官网 `aipoch.com/open-science` · 仓库 `github.com/aipoch/open-science` · 基准完整报告 `aipoch.com/benchmark/open-science` · `公众号：AIPOCH`）。
- **Event & CTA**: **AIPOCH Open-Science Sprint 2026**（`2026.12.20 — 12.22`，72 小时线上研究冲刺 · 全球招募约 `500` 名 · 万元级现金奖池）—— 面向科研人员与 AI 开发者，安装/试用 AIPOCH Open-Science 并报名冲刺，围绕 **方向 A（论文复现与二次分析）** 或 **方向 B（科研 Agent / 开放科学工作流）**，交出一份可审阅、可溯源、可 Fork 延续的 **`.science` 研究包**（可配合导出 Research Film 辅助展示）。
- **Delivery Mode**: `standalone`（无演讲者口播，观众直接观看单文件 HTML/视频；开篇用右上极细印章 `AIPOCH Open-Science · 2026` 与论文末页日常物证锚定领域，**不**在首拍剧透口号与招募海报；全片裸屏文案与必备披露口径在 30 秒通读中自洽成立，**每拍原始定格非空字符均 `≤ 64`**）。
- **Target Runtime（精确拆账）**: **`157.2s`（`~2m 37s`）** = 内容 `151.8s`（`S01: 17.2s` + `S02: 31.6s` + `S03: 37.7s` + `S04: 33.7s` + `S05: 31.6s`）+ 4 条物理转场 **`5.4s`**（`crease-tear 1.2s` + `dawn-beam 1.6s` + `shutter-blackout 1.1s` + `sheet-lift 1.5s`）；`5 scenes · 19 beats`（篇幅修订已同步记录于 [`brief.md`](./brief.md) 第 1 节）。
- **Core Thesis（带真实张力）**: 学术论文常以一句“经合理请求可提供”结束交付，但在实证核查中约 `93.1%` 未能提供可复用数据；我们开源了本地优先的 **AI 研究工作台** AIPOCH Open-Science，用 `.science` 封存代码、数据、对话与溯源，零凭证泄露且可 Fork 续跑——但在前沿复现基准上 `AstaBench SUPER-Expert` 得分仅 **`46.30%`**，且系统对无法核验的证据只能如实标为 `UNAVAILABLE`、验证记录也仅覆盖发送方检查。既然 AI 还不能替人兜底，查证与审批就必须留在本地由你把关；这 72 小时，不交摘要，交一份能重跑的证据。
- **Authoritative Source**: [`brief.md`](./brief.md)（仅限已核实事实；严禁越界外推）。
- **Explicit Do-Not-Invent List（严禁编造）**:
  - 严禁虚构论文作者、邮箱或退信姓名（`S01` 使用中性印刷版式，不伪造他人论文）。
  - 严禁宣称“1,669 篇全都**弄丢**或**故意不回**”：Gabelica, Bojčić & Puljak (2022) 报告 `1,792` → `254`（`14%`）回复 → `123`（`6.8%`）提供**可复用数据**；`1,669`（约 `93.1%`）未回复或拒绝（`1,538` 篇 ≈ `85.8%` 未回，`131` 篇回复未供），原因含邮箱失效、**人员变动**、数据遗失、格式杂乱、时间不足及伦理/机构合规手续限制（严禁改写成“学生毕业”等原文未载措辞）。
  - 严禁把 `s03-capsule` 中的 **14 枚令牌**表述为协议常量（须注明为本地凭证视觉示意；真实导入不复制 Provider、模型、API Key、OAuth 会话或外部凭证，不授予执行权）。
  - 严禁把 `AstaBench SUPER-Expert 46.30% (45 tasks)` 误述为二元“通过率”或 `53.7% 仍未通过`（`45 × 0.463 = 20.835` 为非整数比例得分），也严禁将 Provenance 术语 **`UNAVAILABLE`** 贴在基准失分暗区上——**AI 基准分数缺口**（`S04 B1–B2` 纯无字暗遮罩 + `46.30% / 100%` 刻度）与 **Provenance 不可核验标记**（`S04 B3` 独立溯源栏位 `UNAVAILABLE`）严格分层。
  - 必须保留全部官方基准有效零与口径：`CORE-Bench-Hard` **`36/37`（`97.30%`，含重测，本地自测）**；`AstaBench SUPER-Expert` **`46.30%`**（`45 tasks`，DeepSeek Flash/Max）；`SWE-bench Science` **`52.10%`**（`62/119`，GPT-6 Astra）；`TB-Science 0.1` **`69.05%`**（`145/210`，无官方排名，严禁二次舍入为 `69.1%`）；均属 AIPOCH `2026.08–12` **本地自测、不同模型/指标/任务集、未针对 `v1.4.3` 全部重跑**。
  - 严禁编造往届参赛人数、奖金分配、评审方式/名单、组队规则、二维码或短链；须坦诚本地优先仍存在外部数据流（远端模型请求、联网搜索、远程连接器、更新/下载）且 `.science` 不能绕开伦理合规限制。

---

## 2. Unifying Threads（贯通全片的五条暗线）
- **Shared Physical Thread（严格 unbroken 单一物证）**: `1 页扁平 PDF 数据声明` → `暗库中 1,792 份承诺数据的归档纸片（坍缩至最后 1 份）` → `落入晨光橡木桌、装订封存为 .science 并可 Fork 的棉纸档案` → `由 S03 抽离出的 1 张 .science 证据页滑入冷白暗房灯箱槽位接受比例遮光与溯源查验` → `该检验片抬升入明亮自然光，铺平回 S01 同一纸面坐标系，划去“经合理请求可提供”并压印 .science`。
- **Visual Handoff Chain（4 条自定义物理转场，总计 `5.4s`）**:
  `request` ─[`crease-tear` (`1.2s`)：论文末页沿垂直折痕裂开，推入暗室]→ `vanishing` ─[`dawn-beam` (`1.6s`)：暗库幸存的最后 1 份纸片被右侧清晨斜光切亮，落上橡木桌面]→ `capsule` ─[`shutter-blackout` (`1.1s`)：暖窗关闸瞬间，摊开的 `.science` 证据页抽离为背光透射片，滑入冷白灯箱槽位]→ `honesty` ─[`sheet-lift` (`1.5s`)：暗房灯箱上的检验片抬升入明亮自然光，铺平回开篇纸面坐标系]→ `sprint`
- **Polarity & Medium Arc（零三连同极性，4 种媒介交替）**:
  `graphic / light` → `world / dark` → `tactile / mid (warm sunlit → golden)` → `architectural / dark` → `graphic → tactile / light`
- **Secondary Folio / Page Arc（从死纸 `PDF` → `1,792` → 归回到你交出的 `1`）**:
  `PDF → ··· → — → 1,792 → 254 → 123 → 6.8% → PACK → .SCIENCE → READ-ONLY → FORK → 36/37 → — → 46.30% → AUDIT → 72 H → 12.20 → 500 → 1`
- **Audio / Silence Arc（`score.js`）**:
  `request`: `null`（纯静音 + 纸张/轻点拟音）→ `vanishing`: `null`（静音 + 稀疏干涩坠落咔哒声）→ `capsule`: `"pulseLock"`（克制温暖节拍）→ `honesty`: `"dryTick"`（暖声骤断入冷干滴答，`B1` 0 词遮光闸快斩时**滴答骤停进入纯静默**）→ `sprint`: `"horizon"`（舒展克制和声收束）。
- **Rhythm & Breather Verification（拒绝同质节奏）**:
  - 5 幕 `B0` 总时长各异：`8.4s / 5.9s / 5.7s / 7.8s / 7.0s`；包含**硬切收尾**（`S01 B2` `hold: 2.0s` 撕纸断切）、**中段快拍**（`S05 B2` `1.4s / 2.8s`）与**两处强呼吸拍**（`S01 B1` 2 词 `No reply.` + `S04 B1` **0 词纯视觉遮光闸快斩**）。
  - 全片活跃 `dur` 跨度 `0.9s–6.2s`（比值 **`6.89×`**）；每幕 `B0` 均含 `delay: 0.9s–1.5s`；**两种口径 `beatCV` 全员 `> 0.30`**（`dur+hold`: `0.306 / 0.482 / 0.348 / 0.460 / 0.368`；`delay+dur+hold`: `0.340 / 0.443 / 0.308 / 0.429 / 0.356`）。
- **Originality & Anti-Plaque Guardrail**: `S01` 仅取材于学术期刊末页 `Data Availability` 印刷排版，绝不复用 PPT 项目符号议程、办公室隔间、选框 GUI 或 1° 箭靶；全篇 `3D CanvasTexture` 目标 **`≤ 2`**（`s03-capsule` 为 `0`）；`S01 B0` 右上印章与引文在切入 `B1` 时**完全卸载 `TextBlock`**（残痕由纯 GLSL 纸面暗纹表现），确保任意定格帧不累积超字。

---

## 3. 30-Second Bare Screen-Copy Read-Through（无画面、无 `notes[]` 独立通读）

1. **OPEN** `request`（日常纸页被击碎）
   `B0` `AIPOCH Open-Science · 2026` / “Data available upon reasonable request.”
   `B1` No reply.
   `B2` 别只交一份 PDF。
2. **↳ WHY（不是个例）** `vanishing`（规模坍缩）
   `B0` 1,792 篇 BMC 开放获取论文 / 承诺“经合理请求可提供”。 `Gabelica et al., 2022 · J. Clin. Epidemiol.`
   `B1` 254 篇回复了邮件。 `14%`
   `B2` 123 篇交出可复用数据。 `6.8%`
   `B3` 约 93.1% 未提供可复用数据。 / `失联 · 遗失 · 未整理 · 合规限制` · `1,669 / 1,792`
3. **↳ THEREFORE（改写交付契约，引入 AI 工作台）** `capsule`（`.science` 实重封装 · **Stage 2 Hero 已完成**）
   `B0` 所以我们开源了 AI 工作台 / AIPOCH Open-Science。 `Apache-2.0 · 本地优先 · 2026.12`
   `B1` 把代码、数据与过程，/ 压进一份 .science。 `（实印 .science）`
   `B2` 别人点开只读验真，/ 带不走你的密钥。 `（实印 READ-ONLY）`
   `B3` Fork 出可写副本，/ 接上你的数据与模型继续跑。 `（实印 Fork · WRITABLE）`
4. **↳ BUT（戳破“AI 全自动兜底”幻想，分层展示分数缺口与溯源底线）** `honesty`（暗房灯箱反转）
   `B0` `36 / 37` / 论文复现，能交给 AI 兜底？ `CORE-Bench-Hard 本地自测（含重测）`
   `B1` *（0 词纯视觉：滴答骤停，黑金属遮光闸快斩遮暗 53.70%，停在刻度 `46.30%`）*
   `B2` 前沿复现，仅 46.30% `AstaBench SUPER-Expert` · `26.08–12 自测 · 跨模型/指标/任务 · 非全量 v1.4.3`
   `B3` 无法核验的，标为 UNAVAILABLE。 / 查证与审批，留在本地归你。
5. **↳ SO / CALLBACK（把证据交到人手上）** `sprint`（首尾回扣与 72 小时邀约）
   `B0` ~~“Data available upon reasonable request.”~~ → `.science` / 不交摘要，交能重跑的证据。
   `B1` Open-Science Sprint 2026 / 12.20 — 12.22 · 72h 线上冲刺 · `论文复现 · MCP / SKILL.md 工作流`
   `B2` 约 500 名 · 万元级现金奖池 / 提交可 Fork 的 .science 包 · `源码：github.com/aipoch/open-science`
   `B3` `[官方图标]` 从你的问题开始，交出这一份。 / 报名下载：`aipoch.com/open-science` · `公众号：AIPOCH`

---

## 4. Scene-by-Scene Blueprint, Physical Mechanics & Spoken `notes[]`

> 说明：`Raw` 为该拍定格时屏幕全部可见 `TextBlock`（含 3D 实印与角标印章）非空字符总和（**全片 19 拍均 `≤ 64`**，严防 `PROSE_OVERLOAD`）；`notes[]` 按正常纪录片从容语速（约 `2–4.5` 语节/秒，已扣除括注停顿）编写；完整文献/基准口径/安装前提同时列于每幕 `Source & Disclosure`。

### Scene 01 · `request` — 那句客套话
- **Meta**: `medium: "graphic"` · `polarity: "light"` · `role: "setup"` · `enterWith: "fade"` · `audio: null`（静音 + 纸张/轻点拟音） · `callback: "埋设论文末页 Data available upon reasonable request. 坐标与 PDF 版式，在 Scene 05 原位划去并翻印为 .science"`
- **Timing**: 3 拍 · 总长 **`17.2s`** · `B0 = 8.4s` · `beatCV(dur+hold) = 0.306` / `beatCV(total) = 0.340`（`B2` 干脆 **`2.0s` 短停硬切**，不拖尾）

| Beat | Folio | Timing (`delay+dur/hold`) | Exact On-Screen Copy (`Raw` chars) | Physical / Optical Proof Mechanic | Spoken `notes[]` & Pacing Cues |
|---|---|---|---|---|---|
| `B0` | `PDF` | `1.2 + 2.6 / 4.6` (`8.4s`) | 右上细标：`AIPOCH Open-Science · 2026`<br>正文：`“Data available upon reasonable request.”`<br>（`Raw: 60`；栏眉细线以纯 GLSL 印刷暗纹呈现） | 暖白棉纸纤维底（`surfPaper`）+ 期刊双栏铅灰排版横线 + 斜角微弱窗影；`1.2s` 静态留白让观众先认出论文末页。切入 `B1` 时彻底卸载 `B0` `TextBlock`。 | （静默两秒，等观众自己读完。）发过论文的人，几乎都写过这一句。 |
| `B1` | `···` | `0.4 + 1.0 / 2.4` (`3.8s`) | `No reply.`<br>（`Raw: 8` · **2 词极简呼吸拍**） | 印刷淡影下发出一道极细的水平铅灰请求波纹，撞至右边栏无回声熄灭；大面积空白棉纸 + 轻点微响。 | 你真的按它发过邮件吗？（停一拍。） |
| `B2` | `—` | `0.2 + 2.8 / 2.0` (`5.0s`) | `别只交一份 PDF。`<br>（`Raw: 9`） | 纸页中央沿垂直装订折痕物理裂开深邃暗缝（直接衔接 `crease-tear 1.2s` `createDepthTransition` 推入暗室）。 | 结论进了 PDF，过程却留在了那台早晚会换掉的电脑里。 |

---

### Scene 02 · `vanishing` — 1,792 份承诺
- **Meta**: `medium: "world"` · `polarity: "dark"` · `role: "tension"` · `connector: "WHY"` · `enterWith: "crease-tear"`（`1.2s`） · `handoff: "Scene 01 裂开的 1 页 PDF 纸片后撤倍增为暗库中 1,792 份悬浮归档纸片"` · `audio: null`（静音 + 稀疏干涩咔哒拟音）
- **Source & Disclosure**: Gabelica, Bojčić & Puljak (2022), *Journal of Clinical Epidemiology*（BioMed Central OA，`1,792` → `254`（`14%`）回复 / `1,538`（≈`85.8%`）未回 → `123`（`6.8%`）提供可复用数据 / `131` 回复未供 / `1,669`（≈`93.1%`）未提供；`6.8%+93.1%=99.9%` 为原文截断差）。Errington et al. (2021), *Reproducibility Project: Cancer Biology*, *eLife*（53 篇高影响因子**临床前**肿瘤学论文、193 项计划实验 → 仅完成 50 项（跨 23 篇）、**原始阳性结果**中位效应量缩小 85%）。
- **Timing**: 4 拍 · 总长 **`31.6s`** · `B0 = 5.9s` · `beatCV(dur+hold) = 0.482` / `beatCV(total) = 0.443`

| Beat | Folio | Timing (`delay+dur/hold`) | Exact On-Screen Copy (`Raw` chars) | Physical / Optical Proof Mechanic | Spoken `notes[]` & Pacing Cues |
|---|---|---|---|---|---|
| `B0` | `1,792` | `1.5 + 2.0 / 2.4` (`5.9s`) | `1,792 篇 BMC 开放获取论文`<br>`承诺“经合理请求可提供”。`<br>底注：`Gabelica et al., 2022 · J. Clin. Epidemiol.`<br>（`Raw: 64`） | 单个 `InstancedMesh` 排布 **1,792 份微曲归档纸片** + 黑曜石 `stage.reflection()` 倒影 + `stage.volumetrics({ mode: "crevasse" })` 顶部冷白狭缝光；`1.5s` 视觉先落地。 | 2022 年临床流行病学的一项核查，逐一联系了 1,792 篇开放获取论文。 |
| `B1` | `254` | `0.0 + 1.8 / 2.4` (`4.2s`) | `254 篇回复了邮件。` · `14%`<br>（`Raw: 14`） | 波阵面扫过阵列，`1,538` 份纸片断光侧转沉入暗地（约 85.8%），仅 `254` 份微亮直立，伴由密转疏的干涩咔哒声。 | 近八成六、1,538 篇连回信都没有，只有 14% 回复。 |
| `B2` | `123` | `0.0 + 4.8 / 3.2` (`8.0s`) | `123 篇交出可复用数据。` · `6.8%`<br>（`Raw: 17`） | 第二轮更缓沉的熄灭带走 `131` 份已回信却未能提供数据的纸片，暗场仅余 `123` 点孤立棉纸微光。 | 因为邮箱失效、人员变动、遗失、缺时间或合规限制，最后只拿到 123 篇。 |
| `B3` | `6.8%` | `0.5 + 6.2 / 6.8` (`13.5s`) | `约 93.1% 未提供可复用数据。`<br>副行：`失联 · 遗失 · 未整理 · 合规限制`<br>暗锚：`1,669 / 1,792`<br>（`Raw: 40`） | 镜头极缓推近幸存的**最后 1 份**棉纸；后半拍右侧边缘切入一缕真实清晨斜光，衔接 `dawn-beam 1.6s`。 | （停两秒。）2021 年肿瘤生物学复现计划也如此：53 篇高影响因子临床前论文的 193 项实验，仅完成 50 项，原始阳性结果中位效应量缩小 85%。 |

---

### Scene 03 · `capsule` — `.science` 实重封装与 Fork（**Stage 2 Hero · 已完成验收**）
- **Meta**: `medium: "tactile"` · `polarity: "mid"`（暖晨日光 → 午后金光） · `role: "mechanism"` · `connector: "THEREFORE"` · `enterWith: "dawn-beam"`（`1.6s`） · `handoff: "Scene 02 暗库中最后 1 份被晨光照亮的幸存纸片，平滑落上暖日光橡木研究长桌"` · `audio: "pulseLock"`
- **Source & Disclosure**: `v1.4.3`（`2026-12-09`）、`Apache-2.0`、`5,041` Stars / `538` Forks（`2026-12-10`）、Ouyang et al. (2026) `arXiv:2610.17110`、Zenodo DOI `10.5281/zenodo.22252246`、3 组本地 stdio MCP 服务（兼容 `31` 款客户端）。14 枚令牌为本地凭证视觉示意，真实边界为导入不复制 Provider、模型、API Key、OAuth 会话或外部凭证，不授予执行权。
- **Stage 2 复用微调清单**（[`scenes/s03-capsule.js`](./scenes/s03-capsule.js) 已于 `19dfa4f` 通过 GPU 严格验收，**不重做任何几何/光学资产**，进入 Stage 3 仅改 4 处文本/参数）：① `B0` 改为 `delay: 0.9, hold: 2.2`，`B3` `hold: 10.4`；② `B0` 角标 `"03"` → `"PACK"`；③ `B0` 主句/副标补入 `AI 工作台` 与 `2026.12`，`B3` 补入 `与模型`（为 `S04` 埋伏笔并去 SaaS 腔）；④ 补齐 `narrative` 元数据与精简 `notes[]`。
- **Timing**: 4 拍 · 总长 **`37.7s`** · `B0 = 5.7s` · `beatCV(dur+hold) = 0.348` / `beatCV(total) = 0.308`

| Beat | Folio | Timing (`delay+dur/hold`) | Exact On-Screen Copy (`Raw` chars) | Physical / Optical Proof Mechanic | Spoken `notes[]` & Pacing Cues |
|---|---|---|---|---|---|
| `B0` | `PACK` | `0.9 + 2.6 / 2.2` (`5.7s`) | `所以我们开源了 AI 工作台`<br>`AIPOCH Open-Science。`<br>副标：`Apache-2.0 · 本地优先 · 2026.12`<br>（`Raw: 54`） | HDR 晨光右窗 + 距离柔化枝叶 `gobo` + 22 步 3D 体积光幕；三层纸板在橡木长桌胡桃木斜托上摊开，旁置 14 枚双色黄铜/朱砂令牌。 | 开源、本地优先（v1.4.3，5,041 Stars），不是再造聊天框，而是定义一份可移交的研究契约。 |
| `B1` | `.SCIENCE` | `0.0 + 3.6 / 5.0` (`8.6s`) | `把代码、数据与过程，`<br>`压进一份 .science。`<br>3D 实印：`.science`（`Raw: 31`） | 三层证据顺次错峰叠齐，厚皇冠玻璃压盖绕后置黄铜筒形合页合拢（双通道真实折射），左右黄铜侧夹卡紧锁死。 | 把对话分支、文件版本、Python 与 R 执行记录和溯源证据，封成单个文件。 |
| `B2` | `READ-ONLY` | `0.0 + 3.8 / 5.8` (`9.6s`) | `别人点开只读验真，`<br>`带不走你的密钥。`<br>3D 实印：`READ-ONLY`（`Raw: 26`） | 竖向斜切折射玻璃隔断升起，`.science` 滑入右侧只读区，14 枚令牌撞击隔断按 `ballisticBounce()` 弹回发送方桌面。 | 免登录只读追溯；导入绝不复制模型、API Key 或外部凭证，也不授予执行权。（令牌为视觉示意。） |
| `B3` | `FORK` | `0.0 + 3.4 / 10.4` (`13.8s`) | `Fork 出可写副本，`<br>`接上你的数据与模型继续跑。`<br>3D 实印：`Fork` / `WRITABLE`（`Raw: 35`） | **交互 `pointer()`**：午后黄金丁达尔光束中分叉出可写 `Fork` 副本并掀开铰接玻璃压盖；拖动可调间距、开盖角与景深对焦点。 | 想接着验证时，Fork 出可写副本，接上自己的模型与算力；原记录纹丝不动，也不会静默放行挂起操作。 |

---

### Scene 04 · `honesty` — 灯箱下的另一半（**情绪反转枢轴 · `BUT`**）
- **Meta**: `medium: "architectural"` · `polarity: "dark"` · `role: "pivot"` · `connector: "BUT"` · `enterWith: "shutter-blackout"`（`1.1s`） · `handoff: "Scene 03 暖窗关闸瞬间，摊开的 .science 证据页抽离为背光透射片，滑入冷白暗房灯箱槽位"` · `audio: "dryTick"`（**`B1` 滴答骤停纯静默**）
- **Source & Disclosure**: AIPOCH 团队 `2026 年 8–12 月` **本地自测结果**（使用不同指标、模型与任务集，未针对 `v1.4.3` 全部重跑；完整报告 `aipoch.com/benchmark/open-science`）：`CORE-Bench-Hard` **`36/37`（`97.30%`，含重测）**；`AstaBench SUPER-Expert` **`46.30%`**（`45 tasks`，DeepSeek Flash/Max）；`SWE-bench Science` **`52.10%`**（`62/119`，GPT-6 Astra）；`TB-Science 0.1` **`69.05%`**（`145/210`，无官方排名）。诚实原则原文：*“Evidence AIPOCH Open-Science could not verify is marked unavailable.”* 验证记录仅描述发送方执行的检查；远端模型/联网搜索/远程连接器/更新下载仍产生外部数据流；`.science` 不能绕开伦理或合规限制。
- **Timing**: 4 拍 · 总长 **`33.7s`** · `B0 = 7.8s` · `beatCV(dur+hold) = 0.460` / `beatCV(total) = 0.429`

| Beat | Folio | Timing (`delay+dur/hold`) | Exact On-Screen Copy (`Raw` chars) | Physical / Optical Proof Mechanic | Spoken `notes[]` & Pacing Cues |
|---|---|---|---|---|---|
| `B0` | `36/37` | `1.2 + 2.4 / 4.2` (`7.8s`) | `36 / 37`<br>`论文复现，能交给 AI 兜底？`<br>底注：`CORE-Bench-Hard 本地自测（含重测）`<br>（`Raw: 42`） | 从 `S03` 抽离的证据页滑入深暗摄影暗房的冷白背光灯箱（`stage.volumetrics({ mode: "slit" })`），**37 格**透射胶片 36 格通透明亮、1 格压暗；`1.2s` 留给暖转冷的心理落差。 | 在复现已发表结果的本地自测里，我们做到 36/37，含重测 97.30%。（停一拍，压低声音。） |
| `B1` | `—` | `0.3 + 0.9 / 1.8` (`3.0s`) | *（无文字）*<br>（`Raw: 0` · **0 词纯视觉快斩呼吸拍**） | 声场 `dryTick` 骤停入死寂；重型黑金属连续遮光闸沿精密比例尺干脆斩落（`0.9s`），把整条光带右端 **`53.70%`** 压入纯黑无字暗影，刹停在蚀刻细线 `46.30%`。 | （滴答骤停，纯静默。） |
| `B2` | `46.30%` | `0.2 + 4.2 / 5.6` (`10.0s`) | `前沿复现，仅 46.30%`<br>副注：`AstaBench SUPER-Expert`<br>口径行：`26.08–12 自测 · 跨模型/指标/任务 · 非全量 v1.4.3`<br>（`Raw: 63`；蚀刻标尺 `45 tasks` / `46.30%` / `100%` 属光带纹理） | 仅呈现**纯无字暗遮罩 vs `46.30%` 亮带**的连续比例（**绝不**强取整数题数，**绝不**贴 `UNAVAILABLE` 或“未通过”）；旁边以极暗刻度影标示 `52.10%` 与 `69.05%` 过渡区间。 | 但不能只报最高分。更难的 AstaBench 只有 46.30%，SWE-bench Science 52.10%，TB-Science 0.1 为 69.05%。 |
| `B3` | `AUDIT` | `0.5 + 5.6 / 6.8` (`12.9s`) | `无法核验的，标为 UNAVAILABLE。`<br>`查证与审批，留在本地归你。`<br>（`Raw: 33`） | **交互 `pointer()`**：灯箱下方**独立的 Provenance 溯源栏位**（与上方基准比例带物理分隔）亮出细刻 `UNAVAILABLE`；滑动指针可推动 `slit` 检片光带逐项扫过已验证条目与空白 `UNAVAILABLE` 栏位（暗格永不伪造补全）。 | 无法核验的证据必须如实标灰。验证记录也仅覆盖发送方检查，远端模型和联网搜索仍会出本机——所以人不能离场。 |

---

### Scene 05 · `sprint` — 交能重跑的证据（**首尾物证回扣与 72 小时邀约 · `SO / CALLBACK`**）
- **Meta**: `medium: "graphic"`（由 `tactile` 纸面抬升回落） · `polarity: "light"` · `role: "callback"` · `connector: "SO"` · `enterWith: "sheet-lift"`（`1.5s`） · `handoff: "Scene 04 暗房灯箱上的检验片抬升入明亮自然光，铺平回 Scene 01 论文末页的同一纸面坐标系"` · `callback: "原位划去 Scene 01 的 Data available upon reasonable request. 并压印 .science；角标由 1,792 稳稳归回到 1"` · `audio: "horizon"`
- **Source & Disclosure**: AIPOCH Open-Science Sprint 2026（`2026.12.20 — 12.22`，72h 线上冲刺，全球招募约 `500` 名，万元级现金奖池，方向 A 论文复现与二次分析 / 方向 B 科研 Agent 与开放科学工作流，含 MCP & `SKILL.md`，核心提交物 `.science` 研究包，可配合导出 Research Film）。安装方式：桌面端 DMG/EXE/AppImage、`brew install --cask open-science`、`npm install --global @aipoch/open-science`（Node.js 22.13.0+）。
- **Timing**: 4 拍 · 总长 **`31.6s`** · `B0 = 7.0s` · `beatCV(dur+hold) = 0.368` / `beatCV(total) = 0.356`（`B2` 干脆快拍打破拖长）

| Beat | Folio | Timing (`delay+dur/hold`) | Exact On-Screen Copy (`Raw` chars) | Physical / Optical Proof Mechanic | Spoken `notes[]` & Pacing Cues |
|---|---|---|---|---|---|
| `B0` | `72 H` | `1.0 + 2.2 / 3.8` (`7.0s`) | 原位回显：~~`“Data available upon reasonable request.”`~~ → `.science`<br>主句：`不交摘要，交能重跑的证据。`<br>（`Raw: 59`） | **1:1 坐标回扣 `S01`**：相同棉纸纤维与期刊版式重回眼前，墨绿压印细线横向划去旧承诺，右侧落印 `.science`。切入 `B1` 时淡出卸载 `B0` 文本。 | AI 替不了人兜底。这场冲刺不比摘要漂亮，只看谁的证据经得起别人重跑。 |
| `B1` | `12.20` | `0.2 + 3.6 / 4.6` (`8.4s`) | `Open-Science Sprint 2026`<br>`12.20 — 12.22 · 72h 线上冲刺`<br>`论文复现 · MCP / SKILL.md 工作流`<br>（`Raw: 61`） | 棉纸沿中缝展开成双折档案封套，投下柔和斜向日光影；两条极细印刷裁切线区分双赛道，无卡片边框堆叠。 | 12 月 20 至 22 日线上自选课题：复现一篇论文，或搭一条可复用的科研工作流。 |
| `B2` | `500` | `0.0 + 1.4 / 2.8` (`4.2s`) | `约 500 名 · 万元级现金奖池`<br>`提交可 Fork 的 .science 包`<br>源码：`github.com/aipoch/open-science`<br>（`Raw: 63` · **快节奏信息拍**） | 封套右页干净落章，仅用 3 行明确层级（缩放比 `> 2.5×`）递交规模、交付物与开源仓库地址。 | 可配合导出 Research Film，辅助展示推导过程。 |
| `B3` | `1` | `0.4 + 3.2 / 8.4` (`12.0s`) | `[官方图标]` `从你的问题开始，交出这一份。`<br>报名下载：`aipoch.com/open-science`<br>`公众号：AIPOCH`<br>（`Raw: 52`） | 画面收束回大片呼吸留白与微弱暖纸窗影，官方 `aipoch-icon-dark.png` 落位左上；右下角标从 `1,792` 稳稳归回到 **`1`**。 | （放慢收轻。）1,792 篇里留下的太少。这个冬天，先从你桌上这一份开始。 |

---

## 5. Production Notes & Stage Progress
- **Fonts**: 英文预设 + OFL 思源黑体子集 `fonts/deck-cjk-sans.woff2`（Stage 3 写完 4 幕后用 `subset-font` 重裁确保零缺字；可选补 `NotoSerifSC.ttf` 极小子集强化 `S01`/`S05` 印刷感）。
- **Brand Assets**: `S05 B3` 仅使用官方 `assets/aipoch-icon-dark.png`，不添加二维码或短链。
- **Stage Progress**:
  - [x] Stage 1 v2.1: 叙事对齐版 `plan.md` 通过零上下文盲审锁版（`0/5` 否决，均分 **`8.62 / 10`**）
  - [x] Stage 2: 标杆幕 [`scenes/s03-capsule.js`](./scenes/s03-capsule.js) 已通过 Cinema v3.1 严格 GPU 验收（`19dfa4f`）
  - [x] Stage 3: 完成 `s01-request` / `s02-vanishing` / `s04-honesty` / `s05-sprint` 编写、对齐 `s03-capsule` 4 处微调、接入 4 条物理转场与 `score.js`（含 `S04 B1` 断拍静音）
  - [x] Stage 4: 全片 5 幕 `verify --gpu --strict`（`0` 错误、`0` 警告、`0` `CanvasTexture`、4/4 转场 `100/100`）+ 逐幕肉眼及 200% 局部审片打磨 + 离线 `dist/open-science.html` 打包核对
