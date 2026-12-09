import { createTitleScene } from "superslide/recipes";

export const intro = createTitleScene({
  id: "intro",
  title: "SuperSlide Engine",
  kicker: "WEBGL2 · THREE.JS · AGENT-FIRST PRESENTATION ENGINE",
  headline: "SuperSlide.\n为 Agent 而生的演示引擎",
  subtitle:
    "单文件零依赖交付 · GPU 实例化动态排版 · 电影级 AgX/Bloom 后期 · 中性空间转场 + 自定义着色器转场工厂 · Headless 视觉自检闭环",
  theme: "editorialDark",
  backdrop: "aurora",
  selectHeadline: true,
  notes: [
    "欢迎体验 SuperSlide 抽离后的通用演示引擎。整场演示全部运行在单个 WebGL2 Canvas 上，无需外部资源即可离线打开。",
    "按空格或方向键前进；按 N 打开演讲者备注，O 打开总览，M 开关程序化音效。",
  ],
});
