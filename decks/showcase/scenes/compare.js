import { createSplitScene } from "superslide/recipes";

export const compare = createSplitScene({
  id: "compare",
  title: "Interactive Split Compare",
  enterWith: "wash",
  leftTitle: "传统静态 PPT",
  leftBody:
    "• DOM 盒子与固定模板\n• 缺乏实时 3D 与着色器表达力\n• 跨页硬切，叙事断裂\n• 难以被 Agent 自动视觉自检",
  rightTitle: "SuperSlide 引擎",
  rightBody:
    "• 单一 WebGL2 实时渲染管线\n• 10 种空间连续 GPU 转场（wash / fold / tear / portal）\n• 交互式手势与指针委托（试着拖动中线）\n• Headless CDP 逐页截图 + 帧率校验",
  leftTheme: "cinemaWarm",
  rightTheme: "blueprint",
  initialSplit: 0.5,
  notes: [
    "本页由 wash（玻璃水波冲刷）转场进入。鼠标按住中间分割线可以实时左右拖动对比两个世界，且不会误触点击翻页。",
    "第二拍分割线自动平滑移动，展示 SuperSlide 架构优势。",
  ],
});
