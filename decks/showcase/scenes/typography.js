import { createStatementScene } from "superslide/recipes";

export const typography = createStatementScene({
  id: "typography",
  title: "GPU Typography",
  enterWith: "morph-rect",
  theme: "swissLight",
  backdrop: "radial",
  statements: [
    {
      kicker: "01 / INSTANCED GLYPH ENGINE",
      text: [
        { t: "每一个字符，\n都是独立的 " },
        { t: "GPU 实例", color: "#e51e16", font: "displayBold" },
        { t: "。" },
      ],
      sub: "动态按屏幕像素密度重绘字形图集，支持中英文混排自动断行、逐字模糊（28-tap Vogel Disk）、裁切升起与 3D 空间透视。",
      style: "rise",
      by: "word",
      dur: 2.2,
      note: "本页通过 morph-rect 空间携带转场进入，展示中英文混排、富文本高亮与逐字 GPU 动效。",
    },
    {
      kicker: "02 / THREE-LAYER ARCHITECTURE",
      text: "底层掌控每一帧像素，\n上层留给 Agent 积木编排。",
      sub: "高频叙事页用 Recipe 20 行完成；高潮视觉页随时打开 Three.js 与 GLSL 300 es 逃生舱。",
      style: "blur",
      by: "word",
      dur: 2.2,
      note: "强调三层架构：Core Runtime、Agent Recipes 积木层、以及 Headless 自动化视觉自检闭环。",
    },
  ],
});
