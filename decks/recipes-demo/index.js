import { mountDeck, createSynthAudio } from "superslide";
import {
  createTitleScene,
  createMetricScene,
  createGridScene,
  createTimelineScene,
  createSpotlightScene,
} from "superslide/recipes";

const intro = createTitleScene({
  id: "recipes-title",
  title: "Layer 2 演讲积木",
  kicker: "01 / AGENT-FIRST PRESENTATION ARCHITECTURE",
  headline: "20 行积木，搭出一部完整 GPU 演讲稿。",
  subtitle: "逐拍演讲交互 · 空间连续转场 · 零依赖单文件 HTML 交付",
  theme: "editorialDark",
  backdrop: "aurora",
  selectHeadline: true,
  notes: [
    "按 Space 或 → 逐拍推进，按 ← 随时倒回；所有转场均可逆。",
    "选中框高亮后，下一页通过 morph-rect 空间连续承接展开。",
  ],
});

const metrics = createMetricScene({
  id: "recipes-metrics",
  title: "核心交付指标",
  kicker: "02 / BUILT-IN ENGINE BENCHMARKS",
  headline: "轻量化与工程性能兼顾",
  subtitle: "所有数字在进入本页时通过确定性 spring 曲线实时计数。",
  theme: "paper",
  backdrop: "radial",
  enterWith: "morph-rect",
  metrics: [
    {
      value: 1.26,
      decimals: 2,
      suffix: " MB",
      label: "单文件离线交付",
      detail: "完整打包引擎、9 套开源字体与全部着色器，双击即播。",
      bar: 0.88,
      accent: true,
    },
    {
      value: 12.4,
      decimals: 1,
      suffix: "×",
      label: "并发导出提速",
      detail: "多 Worker Chrome 帧段并发 + 180° 线性光快门运动模糊。",
      bar: 0.94,
    },
    {
      value: 0,
      label: "外部运行时依赖",
      detail: "基于 Node 24 原生 WebSocket CDP 与本地 Chrome 闭环校验。",
      bar: 1.0,
    },
  ],
  notes: [
    "核心指标卡片逐列递增入场，直观量化单文件与并发能力。",
    "第 2 拍聚焦单文件 HTML 交付能力，并准备 zoom-through 切入架构网格。",
  ],
});

const capabilities = createGridScene({
  id: "recipes-grid",
  title: "四层核心能力矩阵",
  kicker: "03 / ENGINE CAPABILITIES MATRIX",
  headline: "底层掌控像素，上层留给 Agent 编排",
  theme: "dusk",
  backdrop: "aurora",
  enterWith: "zoom-through",
  focusIndex: 1,
  cards: [
    {
      tag: "GPU TYPOGRAPHY",
      title: "中英混排实例化",
      body: "单次绘制支撑数千字形，自动遵循中文避头尾换行与 28-tap 景深模糊。",
    },
    {
      tag: "SPATIAL CONTINUITY",
      title: "空间连续转场",
      body: "内置 13 种原生 GPU 转场与 Carry 协议，每一页从上一页焦点长出来。",
      accent: true,
    },
    {
      tag: "DETERMINISTIC AUDIO",
      title: "零资产程序音频",
      body: "内置合成器与侧链 ducking，翻页点击与配乐完全同源打包无外链。",
    },
    {
      tag: "STRICT VERIFY LOOP",
      title: "视觉自检闭环",
      body: "headless Chrome 自动截图并检查安全边距、字号对比度与 GPU 耗时。",
    },
  ],
  notes: [
    "2×2 自适应网格一次呈现四大核心模块。",
    "高亮“空间连续转场”焦点，随后通过 iris 转场进入四步工作流。",
  ],
});

const workflow = createTimelineScene({
  id: "recipes-timeline",
  title: "Agent 四步创作工作流",
  kicker: "04 / AUTONOMOUS DECK WORKFLOW",
  headline: "从一句话到可离线交付的演讲作品",
  theme: "swissLight",
  backdrop: "grid",
  enterWith: "iris",
  steps: [
    {
      tag: "STEP 01",
      title: "主题提案",
      body: "选定隐喻、配色或从产品截图一键提取 WCAG 主题。",
      dur: 2.1,
      hold: 3.4,
      note: "第一拍：确定视觉基调与转场线索。",
    },
    {
      tag: "STEP 02",
      title: "积木编排",
      body: "用 8 套 Layer 2 Recipe 快速拼装 80% 常规页，留出 3D 逃生舱。",
      dur: 1.0,
      hold: 2.4,
      note: "第二拍：绝大多数演讲页 20 行内完成。",
    },
    {
      tag: "STEP 03",
      title: "严格自检",
      body: "运行 verify --strict 自动排查遮挡、越界、字号与 Shader 报错。",
      dur: 1.0,
      hold: 2.4,
      note: "第三拍：AI 自己看图修改直到全部 PASS。",
    },
    {
      tag: "STEP 04",
      title: "离线交付",
      body: "一键 build 单文件 HTML 现场交互演示，或 export 1080p60 MP4。",
      dur: 1.4,
      hold: 4.0,
      note: "第四拍：演讲现场随时按 N 打开备注、按 O 打开总览。",
    },
  ],
});

const spotlight = createSpotlightScene({
  id: "recipes-code",
  title: "极简开发者接口",
  kicker: "05 / LAYER 2 CODE SPOTLIGHT",
  headline: "一份代码，同时拥有实时演示与专业输出",
  filename: "decks/recipes-demo/index.js",
  theme: "blueprint",
  backdrop: "radial",
  enterWith: "morph-rect",
  code: `import { mountDeck, createSynthAudio } from "superslide";
import { createMetricScene, createGridScene } from "superslide/recipes";

const metrics = createMetricScene({
  id: "kpi",
  theme: "paper",
  enterWith: "morph-rect",
  metrics: [{ value: 1.26, decimals: 2, suffix: " MB", label: "Single HTML" }],
});

const capabilities = createGridScene({
  id: "grid",
  theme: "dusk",
  enterWith: "zoom-through",
  cards: [{ tag: "GPU", title: "Spatial Carry", accent: true }],
});

mountDeck({
  scenes: [metrics, capabilities],
  makeAudio: () => createSynthAudio({ ducking: true }),
});`,
  callouts: [
    {
      title: "直接复用官方 Recipe 积木",
      body: "所有高层模板统一从 superslide/recipes 引入，保持零外部依赖与统一配色系统。",
      lines: [1, 2],
      dur: 1.8,
      hold: 3.0,
      note: "第 1 拍：高亮模块导入。",
    },
    {
      title: "声明式 Carry 空间转场",
      body: "只需写 enterWith: \"morph-rect\" 或 \"zoom-through\"，焦点矩形即可自动跨页承接。",
      lines: [4, 16],
      dur: 1.1,
      hold: 2.6,
      note: "第 2 拍：高亮数据卡与网格场景声明。",
    },
    {
      title: "一键挂载完整演讲器与音频",
      body: "mountDeck 自动接管键盘翻页、N 备注窗、O 总览图，以及无外链程序化 Web Audio。",
      lines: [18, 21],
      dur: 1.4,
      hold: 4.5,
      note: "第 3 拍：高亮入口挂载。",
    },
  ],
});

mountDeck({
  scenes: [intro, metrics, capabilities, workflow, spotlight],
  makeAudio: () => createSynthAudio(),
  loadingText: "Opening Layer 2 Recipes Demo",
});
