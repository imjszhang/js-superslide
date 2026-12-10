# Stage 1 Deck Plan — AIPOCH Open-Science Sprint 2026

> **Delivery Mode**: `standalone`（观众直接打开单文件 HTML，无演讲者口播，裸屏文字 + 画面必须在 30 秒内自洽讲清因果，前 5 秒点明主题与活动）
> **Target Runtime**: ~`2m 15s`（`5 scenes · 16 beats`，含转场约 `140s`）
> **Authoritative Fact Source**: [`brief.md`](./brief.md)（`github.com/aipoch/open-science` · `v1.4.3` · `Apache-2.0` · `5,041` Stars · `arXiv:2610.17110` · 赛期 `2026.12.20 — 12.22` · 全球招募约 `500` 名 · 万元级现金奖池 · `公众号：AIPOCH`）

---

## Visual & Narrative Guardrails
1. **Zero 3D Text Plaques**: 全盘严格控制 `CanvasTexture`（Hero 幕 `s03-capsule` 为 `0`），绝不把文字/架构图贴到 3D 方块表面充当舞美。
2. **Causal Standalone Screen Copy**: 每幕 2D `Overlay` 仅保留超短主句与必要锚点数字（单幕不堆说明书、不依赖 `notes[]`）。
3. **Polarity & Pace Architecture**: `light` (`invitation`) → `dark` (`vanishing`) → `dark → warm amber` (`capsule`) → `light` (`honesty`) → `light` (`sprint`)。

---

## Scene-by-Scene Blueprint (5 Scenes · 16 Beats)

| # | id | Medium / Polarity | Beats (~s) | Bare Screen Story & Visual Concept |
|---|---|---|---|---|
| 01 | `invitation` | `graphic` / `light` | 2 (~16s) | **开篇即点题** (`B0`: `AIPOCH Open-Science Sprint 2026 · 12.20 — 12.22` / `别只交一份 PDF。` → `B1`: `72 小时，交出一份能重跑的研究。`)。Archival cotton-paper + GLSL 散点环与对称斜裂隙直接切入第 2 幕。 |
| 02 | `vanishing` | `world` / `dark` | 4 (~34s) | **复现断裂现场** (`1,792` → `254` → `123 (6.8%)` → `93.2% 的研究过程，在发完 PDF 那一刻就丢了。`)。1,792 根精铣黄铜柱阵列随四幕坍缩熄灭，黑石平面镜面反射 + 柔阴影。 |
| 03 | `capsule` | `tactile` / `light` (sunlit atelier → golden hour, **Hero · Interactive**) | 4 (~37s) | **`.science` 实重档案封存、隔离与 Fork**：日光斜照木质研究长桌 + 窗格投影 + 窗外实时云空（零自发光科幻道具）。`B0` 三层纸卷/钛板与 14 枚朱红珐琅密钥令牌摊开在橡木桌面 → `B1` 错峰叠齐收入黄铜托盘，压下真实折射清透厚光学玻璃砖并锁紧黄铜侧夹 → `B2` 桌面玻璃隔断拦截密钥令牌并触发真实重力弹跳散落，`.science` 滑入右侧只读区（`READ-ONLY`）→ `B3` **交互 `pointer()`** 午后暖光下分叉出右侧副本并旋开玻璃压盖（`Fork`）。 |
| 04 | `honesty` | `graphic` / `light` (Interactive) | 3 (~26s) | **边界诚实原则**：`CORE-Bench-Hard 36/37` 与 `AstaBench 46.3%`（`53.7%` 缺口实时透视窗）→ `所以底座留在本地，由你把关。` |
| 05 | `sprint` | `architectural` / `light` | 3 (~24s) | **72 小时线上冲刺邀约**：`12.20 — 12.22 · 72 小时线上研究冲刺`（全球招募约 500 名 · 万元级现金奖池）→ 双石拱赛道：`复现一篇论文，或造一条科研工作流。` → `别只带结论来。把证据打包带来。` + 官方 AIPOCH 图标、`github.com/aipoch/open-science`、`aipoch.com/open-science`、`公众号：AIPOCH`。 |

---

## Stage Progress
- [x] Stage 1: 1-page `plan.md` locked & approved
- [ ] Stage 2: Build & visually verify ONLY 1 Hero Scene (`s03-capsule`) with `0` `CanvasTexture` calls
- [ ] Stage 3: Build remaining 4 scenes + live transitions + score after user approves Stage 2
- [ ] Stage 4: Full `verify --gpu --strict` + paired blind critique + HTML/MP4 verification
