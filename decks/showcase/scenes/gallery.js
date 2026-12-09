import { createGalleryScene } from "superslide/recipes";

export const gallery = createGalleryScene({
  id: "gallery",
  title: "Live Snapshots Gallery",
  enterWith: "zoom-through",
  headline: "每一页的实时快照，\n都能成为下一页的 3D 资产。",
  subtitle:
    "引擎在翻页瞬间自动缓存 640×360 GPU 纹理至 ctx.snapshots，支持 3D 纵览墙与 SelectBox 实时追踪。",
  slideIds: ["intro", "typography", "orbit", "horizon", "compare"],
  theme: "editorialDark",
  notes: [
    "本页通过 zoom-through 景深穿刺转场进入，并在 3D 弧面中复用前面 5 页真实渲染出的 GPU 快照。",
    "第二拍用 3D→2D 投影（rectOf）给中心幻灯片套上动态 SelectBox。",
  ],
});
