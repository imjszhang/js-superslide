/**
 * First-class 3D Cinema Stage (`ctx.stage(opts)`):
 * - Managed HDR depth-capable FBO (`depthTexture: true` -> `samples: 0` per WebGL2 rules)
 * - Procedural offline PMREM Studio IBL presets ("darkfield" | "studio" | "gallery" | "warm" | "void")
 * - Three-point lighting (soft-shadow directional key + opposing rim + hemisphere fill)
 * - Optional exponential depth fog, camera rig helper, portal quad projection, and DoF post integration
 */

import * as THREE from "three";
import { projectRect } from "./primitives.js";

const IBL_PRESETS = {
  darkfield: {
    bg: 0x050c10,
    panels: [
      { pos: [4, 5, 4], scale: [6, 4, 1], color: 0xe6f7f5, intensity: 3.4 },
      { pos: [-5, 2, -3], scale: [5, 3, 1], color: 0x38d9c0, intensity: 2.8 },
      { pos: [0, -4, 2], scale: [8, 4, 1], color: 0x0f272e, intensity: 1.1 },
      { pos: [3, -2, -5], scale: [4, 3, 1], color: 0xe59a3c, intensity: 1.5 },
    ],
  },
  studio: {
    bg: 0x16191e,
    panels: [
      { pos: [4, 6, 4], scale: [7, 5, 1], color: 0xffffff, intensity: 4.2 },
      { pos: [-5, 3, 2], scale: [6, 4, 1], color: 0xcbe4ff, intensity: 2.2 },
      { pos: [0, 7, -4], scale: [8, 3, 1], color: 0xffeedd, intensity: 2.6 },
    ],
  },
  gallery: {
    bg: 0xdfd8ca,
    panels: [
      { pos: [5, 7, 5], scale: [8, 5, 1], color: 0xfff8ec, intensity: 4.4 },
      { pos: [-6, 4, 3], scale: [7, 5, 1], color: 0xebe6dd, intensity: 2.8 },
      { pos: [0, -4, 0], scale: [12, 12, 1], color: 0xd6cebf, intensity: 1.6 },
    ],
  },
  warm: {
    bg: 0x261d17,
    panels: [
      { pos: [5, 6, 4], scale: [7, 5, 1], color: 0xffe4bd, intensity: 4.5 },
      { pos: [-5, 3, -2], scale: [6, 4, 1], color: 0xd99058, intensity: 2.4 },
      { pos: [0, 5, -5], scale: [7, 3, 1], color: 0xf4eee1, intensity: 2.1 },
    ],
  },
  void: null,
};

function bakeProceduralIBL(renderer, presetName) {
  const cfg = IBL_PRESETS[presetName];
  if (!cfg || typeof THREE.PMREMGenerator !== "function") return null;
  let pmrem = null;
  let envRT = null;
  const disposables = [];
  try {
    pmrem = new THREE.PMREMGenerator(renderer);
    if (typeof pmrem.compileEquirectangularShader === "function") {
      pmrem.compileEquirectangularShader();
    }
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(cfg.bg);
    const boxGeo = new THREE.BoxGeometry(1, 1, 0.15);
    disposables.push(boxGeo);
    for (const p of cfg.panels) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(p.color).multiplyScalar(p.intensity),
      });
      disposables.push(mat);
      const m = new THREE.Mesh(boxGeo, mat);
      m.position.set(...p.pos);
      m.scale.set(...p.scale);
      m.lookAt(0, 0, 0);
      envScene.add(m);
    }
    envRT = pmrem.fromScene(envScene, 0.04);
    for (const d of disposables) d.dispose();
    pmrem.dispose();
    return envRT;
  } catch {
    for (const d of disposables) {
      try { d.dispose(); } catch {}
    }
    try { pmrem?.dispose(); } catch {}
    try { envRT?.dispose(); } catch {}
    return null;
  }
}

/**
 * Create a cinema-grade Three.js stage managed by `ctx.gfx`.
 */
export function createStage(ctx, opts = {}) {
  const {
    fov = 38,
    near = 0.1,
    far = 80,
    ibl = "darkfield",
    fog = null,
    shadows = true,
    shadowSize = 1024,
    shadowExtent = 7,
    keyColor = 0xfff5e6,
    keyIntensity = 2.6,
    keyPos = [5, 7, 6],
    rimColor = 0x5eead4,
    rimIntensity = 1.6,
    rimPos = [-6, 2, -4],
    fillSky = 0x89b4c4,
    fillGround = 0x161a1d,
    fillIntensity = 0.75,
    depthTexture = true,
    depthScale = 1,
    samples = 4,
    aa = "fxaa",
  } = opts;

  // WebGL2 forbids MSAA combined with depthTexture on the same FBO.
  // Keep hardware MSAA on the color target and allocate a separate non-MSAA depth FBO lazily for DoF.
  const stageOwner = ctx.gfx.owner ?? null;
  const rt = ctx.gfx.target({
    depth: true,
    depthTexture: false,
    samples,
  });
  let rtDepth = null;
  let depthMat = null;
  function ensureDepthTarget() {
    if (rtDepth) return rtDepth;
    const prevOwner = ctx.gfx.owner;
    ctx.gfx.owner = stageOwner;
    try {
      rtDepth = ctx.gfx.target({
        depth: true,
        depthTexture: true,
        samples: 0,
        scale: depthScale,
      });
    } finally {
      ctx.gfx.owner = prevOwner;
    }
    depthMat = new THREE.MeshDepthMaterial();
    return rtDepth;
  }

  const scene = new THREE.Scene();
  if (fog && typeof fog === "object") {
    scene.fog = new THREE.FogExp2(fog.color ?? 0x060d11, fog.density ?? 0.045);
  }

  const cam = new THREE.PerspectiveCamera(fov, ctx.gfx.aspect || 16 / 9, near, far);
  cam.position.set(0, 1.2, 6);
  cam.lookAt(0, 0, 0);

  const keyLight = new THREE.DirectionalLight(keyColor, keyIntensity);
  keyLight.position.set(...keyPos);
  if (shadows) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 36;
    keyLight.shadow.camera.left = -shadowExtent;
    keyLight.shadow.camera.right = shadowExtent;
    keyLight.shadow.camera.top = shadowExtent;
    keyLight.shadow.camera.bottom = -shadowExtent;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
  }

  const rimLight = new THREE.DirectionalLight(rimColor, rimIntensity);
  rimLight.position.set(...rimPos);

  const fillLight = new THREE.HemisphereLight(fillSky, fillGround, fillIntensity);
  scene.add(keyLight, rimLight, fillLight);

  let envRT = null;
  if (ibl && ibl !== "void" && ctx.gfx.r) {
    envRT = bakeProceduralIBL(ctx.gfx.r, ibl);
    if (envRT) scene.environment = envRT.texture;
  }

  const tmpVec = new THREE.Vector3();

  const stage = {
    scene,
    cam,
    rt,
    get depthRt() {
      return rtDepth;
    },
    keyLight,
    rimLight,
    fillLight,

    add(...objs) {
      scene.add(...objs);
      return stage;
    },

    resize() {
      cam.aspect = ctx.gfx.aspect || 16 / 9;
      cam.updateProjectionMatrix();
      return stage;
    },

    look({
      x = 0,
      y = 1.2,
      z = 6,
      target = [0, 0, 0],
      mouse = null,
      parallax = [0.14, 0.1],
      float = null,
      shake = null,
      zoom = 1,
    } = {}) {
      cam.aspect = ctx.gfx.aspect || 16 / 9;
      if (Math.abs(cam.zoom - zoom) > 1e-4) {
        cam.zoom = zoom;
      }
      const px = (mouse?.x || 0) * (parallax[0] || 0) + (float?.x || 0) * 0.015 + (shake?.x || 0) * 0.015;
      const py = (mouse?.y || 0) * (parallax[1] || 0) + (float?.y || 0) * 0.015 + (shake?.y || 0) * 0.015;
      cam.position.set(x + px, y + py, z);
      cam.lookAt(target[0] ?? 0, target[1] ?? 0, target[2] ?? 0);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      return stage;
    },

    projectQuad(mesh, localCorners, { shade = 0.94 } = {}) {
      mesh.updateMatrixWorld(true);
      cam.aspect = ctx.gfx.aspect || 16 / 9;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      const c = localCorners.map((pt) => {
        tmpVec.copy(pt).applyMatrix4(mesh.matrixWorld).project(cam);
        return [tmpVec.x, tmpVec.y];
      });
      return { c, a: 1, shade };
    },

    projectBox(pts) {
      return projectRect(pts, cam, ctx.view);
    },

    render(out, s, { bgPass = null, post = {}, prePost = null, forceDepth = false } = {}) {
      if (bgPass) {
        bgPass.render(rt);
        ctx.gfx.draw(scene, cam, rt, { clear: false, clearDepth: true });
      } else {
        ctx.gfx.draw(scene, cam, rt, { clear: true, clearDepth: true });
      }
      const wantDepth = Boolean(depthTexture && (forceDepth || (post.aperture ?? 0) > 1e-4));
      let depthTex = null;
      if (wantDepth) {
        const dRt = ensureDepthTarget();
        const prevOverride = scene.overrideMaterial;
        const prevBg = scene.background;
        scene.overrideMaterial = depthMat;
        scene.background = null;
        try {
          ctx.gfx.draw(scene, cam, dRt, { clear: true, clearDepth: true });
        } finally {
          scene.overrideMaterial = prevOverride;
          scene.background = prevBg;
        }
        depthTex = dRt.depthTexture || null;
      }
      const postSrc = typeof prePost === "function" ? prePost(rt, depthTex) || rt : rt;
      ctx.gfx.post(postSrc, out, {
        depth: depthTex,
        camNear: near,
        camFar: far,
        aa,
        time: s?.t || 0,
        ...post,
      });
    },

    dispose() {
      ctx.gfx.free(rt);
      if (rtDepth) ctx.gfx.free(rtDepth);
      if (depthMat) depthMat.dispose();
      if (envRT) envRT.dispose();
      keyLight.shadow?.map?.dispose();
    },
  };

  return stage;
}
