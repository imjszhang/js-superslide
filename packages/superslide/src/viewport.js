/**
 * Virtual 1920x1080 orthographic viewport and 2D Overlay layer.
 * Adapts to any screen aspect ratio by extending bounds symmetrically
 * around the 1920x1080 safe frame without letterboxing.
 */

import * as THREE from "three";

export function createViewport(baseW = 1920, baseH = 1080) {
  const cam = new THREE.OrthographicCamera(0, baseW, 0, baseH, -10, 10);
  const view = {
    baseW,
    baseH,
    x0: 0,
    y0: 0,
    w: baseW,
    h: baseH,
    x1: baseW,
    y1: baseH,
    scale: 1,
    cam,
    ppu: 1,

    resize(pixelW, pixelH) {
      const scale = Math.min(pixelW / baseW, pixelH / baseH);
      view.scale = scale;
      view.w = pixelW / scale;
      view.h = pixelH / scale;
      view.x0 = (baseW - view.w) / 2;
      view.y0 = (baseH - view.h) / 2;
      view.x1 = view.x0 + view.w;
      view.y1 = view.y0 + view.h;
      cam.left = view.x0;
      cam.right = view.x1;
      cam.top = view.y0;
      cam.bottom = view.y1;
      cam.updateProjectionMatrix();
    },

    toClip(x, y) {
      return [((x - view.x0) / view.w) * 2 - 1, 1 - ((y - view.y0) / view.h) * 2];
    },

    fromClip(nx, ny) {
      return [
        view.x0 + (nx * 0.5 + 0.5) * view.w,
        view.y0 + (0.5 - ny * 0.5) * view.h,
      ];
    },
  };
  return view;
}

export class Overlay {
  constructor(gfx, view) {
    this.gfx = gfx;
    this.view = view;
    this.scene = new THREE.Scene();
  }

  add(...items) {
    for (const item of items) {
      this.scene.add(item.mesh || item);
    }
    return items[0];
  }

  remove(...items) {
    for (const item of items) {
      this.scene.remove(item.mesh || item);
    }
  }

  render(out) {
    const renderer = this.gfx.r;
    renderer.setRenderTarget(out);
    renderer.render(this.scene, this.view.cam);
  }
}
