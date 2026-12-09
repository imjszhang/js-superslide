/**
 * Scene 01 · `axis` (`medium: "graphic"`)
 * Crisp Swiss archival shutter plate on warm cotton stock with infinitely sharp GLSL
 * logarithmic meridian rulings, live mechanical rolling epoch odometer (`GeistMono`),
 * and a recessed architectural viewing aperture wired to host Scene 2 live (`s.liveTarget`).
 */

import * as THREE from "three";
import {
  clamp,
  cue,
  ease,
  lerp,
  GLSL_COLOR,
  GLSL_MATH,
  createSurfaceTexture,
} from "superslide";

const EASE_SHUTTER = (t) => {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2;
};

export const s01Axis = {
  id: "axis",
  title: "One second.",
  medium: "graphic",
  enterWith: "fade",
  hud: { color: "#1c1f24", font: "mono", alpha: 0.55 },
  beats: [
    { dur: 1.9, hold: 0.4, page: "01" },
    { dur: 2.8, hold: 2.6, page: "4.54 Ga" },
  ],
  notes: [
    "Four point five four billion years of Earth history, framed inside a single focal-plane aperture.",
    "Watch the counter surge across four orders of magnitude before the shutter opens directly into the basalt caldera.",
  ],
  create(ctx) {
    const fallbackTex = new THREE.DataTexture(new Uint8Array([14, 17, 22, 255]), 1, 1, THREE.RGBAFormat);
    fallbackTex.needsUpdate = true;

    const platePass = ctx.gfx.pass(
      GLSL_COLOR +
        GLSL_MATH +
        `
        uniform sampler2D tLive;
        uniform float uHasLive, uShutter, uTicks, uRule, uTransP, uPulse;
        uniform vec4 uAp; // x0, y0, x1, y1 in UV (bottom-left origin)

        float sdBoxRect(vec2 p, vec2 b0, vec2 b1) {
          vec2 c = (b0 + b1) * 0.5;
          vec2 h = max((b1 - b0) * 0.5, vec2(1e-4));
          vec2 q = abs(p - c) - h;
          return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
        }

        void main() {
          vec2 uv = vUv;
          float asp = uRes.x / max(uRes.y, 1.0);
          vec2 px = 1.0 / max(uRes, vec2(1.0));

          // Parallax pull of the paper plate as the die-cut aperture expands past the lens
          float k = uTransP;
          vec2 apCenter = vec2(0.77, 0.50);
          vec2 paperUv = (uv - apCenter) / (1.0 + k * 0.42) + apCenter;

          // Warm museum archival cotton stock with isotropic fiber tooth & soft directional light gradient
          vec2 pCoord = paperUv * vec2(asp, 1.0);
          float pulp = mFbm2(pCoord * 4.5, 4);
          float toothH = mAnisoGrain(pCoord * 12.0, vec2(4.5, 1.2), 0.35);
          float toothV = mAnisoGrain(pCoord * 12.0 + 7.3, vec2(1.2, 4.5), 0.35);
          float micro = mIgn(gl_FragCoord.xy) - 0.5;
          float lightGrad = 1.03 - length((paperUv - vec2(0.28, 0.74)) * vec2(0.65, 0.85)) * 0.11;
          vec3 ivory = vec3(0.942, 0.922, 0.882) * lightGrad;
          ivory *= 0.972 + (pulp - 0.5) * 0.026 + (toothH - 0.5) * 0.015 + (toothV - 0.5) * 0.015;
          vec3 col = toLin(clamp(ivory, 0.0, 1.0));

          // Subtle quiet micro-grain ivory canvas (clean bold Swiss gallery sheet, zero decorative top hairline)
          float leftMargin = 0.074;
          float rightEdge = 0.592;
          float horizY = 0.470;
          float ruleLen = mix(leftMargin, rightEdge, uRule);

          // Main horizontal obsidian datum meridian
          if (paperUv.x >= leftMargin && paperUv.x <= ruleLen) {
            float dH = abs(paperUv.y - horizY) / px.y;
            float lineH = 1.0 - smoothstep(0.45, 1.25, dH);
            col = mix(col, vec3(0.012, 0.014, 0.018), lineH * 0.92);
          }

          // Active vermilion elapsed time stroke racing cleanly rightward across Beat 2 in lockstep with rolling odometer
          float activeEnd = mix(leftMargin, rightEdge, clamp(uPulse, 0.0, 1.0));
          if (paperUv.x >= leftMargin && paperUv.x <= activeEnd && uPulse > 0.001) {
            float dV = abs(paperUv.y - horizY) / px.y;
            float lineV = 1.0 - smoothstep(0.95, 1.85, dV);
            col = mix(col, toLin(vec3(0.845, 0.205, 0.112)), lineV * 0.96);
          }

          // Logarithmic calibration tick spectrum compressing 4.54 Ga rightward toward the aperture
          float span = rightEdge - leftMargin;
          float localX = (paperUv.x - leftMargin) / span;
          if (localX >= -0.002 && localX <= 1.002 && uTicks > 0.001) {
            float logPos = pow(clamp(1.0 - localX, 1e-4, 1.0), 0.36);
            float tFreq = logPos * 26.0;
            float nearest = abs(fract(tFreq + 0.5) - 0.5) / max(fwidth(tFreq), 1e-4);
            float majorF = logPos * 6.5;
            float nearMaj = abs(fract(majorF + 0.5) - 0.5) / max(fwidth(majorF), 1e-4);
            float dyPx = (paperUv.y - horizY) / px.y;
            float reveal = smoothstep(localX - 0.08, localX + 0.02, uTicks);

            float minorH = 12.0 * reveal;
            float majorH = 30.0 * reveal;
            float mTick = (1.0 - smoothstep(0.3, 1.1, nearest)) * step(-minorH, dyPx) * step(dyPx, 0.0);
            float MTick = (1.0 - smoothstep(0.35, 1.15, nearMaj)) * step(-majorH, dyPx) * step(dyPx, majorH * 0.35);
            col = mix(col, vec3(0.018, 0.020, 0.024), clamp(mTick * 0.42 + MTick * 0.85, 0.0, 1.0));
          }

          // Vermilion calibration needle tracking smoothly along the horizon axis toward PRESENT
          if (uRule > 0.45) {
            float nowVis = smoothstep(0.45, 0.85, uRule);
            float nx = uPulse > 0.001 ? activeEnd : mix(leftMargin, rightEdge, uRule);
            float dNx = abs(paperUv.x - nx) / px.x;
            float dyPx = (paperUv.y - horizY) / px.y;
            float needle = (1.0 - smoothstep(0.6, 1.4, dNx)) * step(-46.0 * nowVis, dyPx) * step(dyPx, 46.0 * nowVis);
            vec2 dp = (paperUv - vec2(nx, horizY)) / px;
            float disc = 1.0 - smoothstep(5.8 * nowVis, 7.1 * nowVis, length(dp));
            vec3 verm = toLin(vec3(0.845, 0.205, 0.112));
            col = mix(col, verm, clamp(max(needle, disc), 0.0, 1.0));
          }

          // Subtle recessed shadow cast on surrounding thick museum board when viewing angle intensifies
          vec2 b0 = uAp.xy;
          vec2 b1 = uAp.zw;
          float dAp = sdBoxRect(uv, b0, b1);
          float boardAlpha = 1.0 - smoothstep(0.95, 0.995, k);
          float bevelOut = exp(-max(dAp, 0.0) * 280.0) * 0.14 * boardAlpha;
          col *= 1.0 - bevelOut;

          // Recessed die-cut architectural aperture (right column at rest -> full viewport on live crossing)
          if (dAp < 0.0) {
            vec2 apSize = max(b1 - b0, vec2(1e-4));
            vec2 apUv = (uv - b0) / apSize;
            vec3 inside;
            if (uHasLive > 0.5) {
              // Crisp undistorted live window into Scene 2 converging to exact 1:1 UV at transP = 1
              float zoom = mix(1.06, 1.0, k * k * (3.0 - 2.0 * k));
              vec2 liveUv = clamp((uv - apCenter * (1.0 - k) - vec2(0.5) * k) / zoom + apCenter * (1.0 - k) + vec2(0.5) * k, 0.0, 1.0);
              inside = toLin(texture(tLive, liveUv).rgb);
            } else {
              // Exact midnight-navy pre-dawn fjord matching Scene 2's p=0.15 frame seamlessly
              float hz = 0.492;
              vec3 zen = toLin(vec3(0.018, 0.040, 0.098));
              vec3 hor = toLin(vec3(0.145, 0.228, 0.392));
              if (apUv.y >= hz) {
                float el = clamp((apUv.y - hz) / (1.0 - hz), 0.0, 1.0);
                inside = mix(hor, zen, pow(el, 0.50));
                float cloud = mFbm2(vec2(apUv.x * 3.8 + uTime * 0.015, el * 7.2), 4);
                inside = mix(inside, toLin(vec3(0.042, 0.076, 0.162)), smoothstep(0.40, 0.76, cloud) * (1.0 - el * 0.52) * 0.58);
                float moonD = length((apUv - vec2(-0.10 + uPulse * 0.14, hz + 0.038)) * vec2(0.56, 1.0));
                inside += toLin(vec3(0.62, 0.77, 0.98)) * exp(-moonD * 4.8) * (0.40 + 0.48 * uPulse);
                float rx = apUv.x * 4.4 + 1.15;
                float rH = (1.0 - abs(sin(rx * 1.35))) * 0.145 + (1.0 - abs(sin(rx * 3.1 + 0.6))) * 0.048 + (1.0 - abs(sin(rx * 6.8))) * 0.016;
                rH *= smoothstep(0.04, 0.78, apUv.x);
                float isMtn = step(el, rH);
                float ridgeLit = smoothstep(0.0, rH + 0.001, el) * 0.5 + 0.5;
                vec3 mtnCol = mix(toLin(vec3(0.055, 0.092, 0.168)), toLin(vec3(0.095, 0.142, 0.235)), ridgeLit * (1.0 - apUv.x * 0.45));
                inside = mix(inside, mtnCol, isMtn);
                // Soft circular anti-aliased pinpoint zenith stars
                vec2 stGrid = vec2(apUv.x * 46.0, el * 76.0);
                vec2 stId = floor(stGrid);
                vec2 stF = fract(stGrid) - 0.5;
                float stRnd = mHash21(stId);
                vec2 stJit = (mHash22(stId + 3.1) - 0.5) * 0.56;
                float star = smoothstep(0.11, 0.015, length(stF - stJit)) * step(0.962, stRnd) * (0.45 + 0.55 * mHash21(stId + 9.7));
                inside += vec3(0.78, 0.88, 1.0) * star * smoothstep(0.32, 0.80, el) * (1.0 - isMtn) * 0.78;
              } else {
                float wd = clamp((hz - apUv.y) / hz, 0.0, 1.0);
                vec3 seaFar = toLin(vec3(0.102, 0.165, 0.295));
                vec3 seaNear = toLin(vec3(0.012, 0.026, 0.062));
                inside = mix(seaFar, seaNear, pow(wd, 0.58));
                // Clean mirrored jagged mountain peak silhouette
                float rx = apUv.x * 4.4 + 1.15;
                float rH = ((1.0 - abs(sin(rx * 1.35))) * 0.145 + (1.0 - abs(sin(rx * 3.1 + 0.6))) * 0.048 + (1.0 - abs(sin(rx * 6.8))) * 0.016) * smoothstep(0.04, 0.78, apUv.x);
                float reflMtn = smoothstep(rH + 0.018, rH - 0.008, wd);
                inside = mix(inside, toLin(vec3(0.018, 0.036, 0.082)), reflMtn * 0.68);
                // Monotonic perspective-mapped silky ripples (zero mid-water dark reversal band!)
                float wy = 14.0 / (wd + 0.14);
                float rip = mNoise2(vec2(apUv.x * 11.0, wy - uTime * 0.55)) * 0.62
                          + mNoise2(vec2(apUv.x * 23.0 + 3.1, wy * 2.1 - uTime * 0.92)) * 0.38;
                float sheenX = exp(-pow((apUv.x - 0.02) * 2.35, 2.0));
                float depthFade = smoothstep(0.0, 0.03, wd) * (1.0 - wd * 0.52);
                inside += toLin(vec3(0.46, 0.64, 0.92)) * pow(rip, 3.0) * sheenX * (0.28 + 0.34 * uPulse) * depthFade;
              }
              inside += mIgn(gl_FragCoord.xy + 19.0) * 0.002;
            }
            // Real interior die-cut wall cast shadow from upper-left gallery lighting
            float topSh = smoothstep(0.0, 0.028 * (1.0 - k), b1.y - uv.y);
            float leftSh = smoothstep(0.0, 0.018 * (1.0 - k), uv.x - b0.x);
            float innerAo = mix(0.42, 1.0, topSh * leftSh);
            float aaEdge = smoothstep(0.0, -min(px.x, px.y) * 1.35, dAp);
            col = mix(col, inside * mix(1.0, innerAo, boardAlpha), aaEdge);
          }

          // Dramatic opening Leica-style dual obsidian focal-plane shutter plates (shears wide open across B0)
          if (uShutter < 0.999) {
            float halfGap = mix(0.0022, 0.62, uShutter);
            float distMid = abs(uv.x - 0.5);
            float blade = smoothstep(halfGap - px.x * 1.4, halfGap + px.x * 1.4, distMid);
            // Soft cast shadow falling onto the luminous ivory stock just inside each retreating shutter edge
            float shDist = max(0.0, halfGap - distMid);
            float dropSh = exp(-shDist * 26.0) * (1.0 - uShutter) * 0.58;
            col *= 1.0 - dropSh;

            vec3 matteObs = toLin(vec3(0.055, 0.060, 0.072)) * (0.94 + 0.08 * mAnisoGrain(pCoord * 9.0, vec2(1.0, 9.0), 0.15));
            // Razor vermilion hairline ignited inside the initial shutter slit before parting
            float slitGlow = exp(-distMid * 190.0) * (1.0 - smoothstep(0.0, 0.24, uShutter));
            vec3 verm = toLin(vec3(0.92, 0.25, 0.13));
            col = mix(col, matteObs, blade) + verm * slitGlow * 1.65;
          }

          vec3 srgb = toSrgb(clamp(col, 0.0, 1.0)) + micro / 255.0;
          o = vec4(clamp(srgb, 0.0, 1.0), 1.0);
        }`,
      {
        tLive: fallbackTex,
        uHasLive: 0,
        uShutter: 0,
        uTicks: 0,
        uRule: 0,
        uTransP: 0,
        uPulse: 0,
        uAp: new THREE.Vector4(0.640, 0.095, 0.942, 0.905),
      }
    );

    // High-DPI kinetic rolling odometer rendered strictly with bundled tabular GeistMono
    // `flipY: false` matches `ctx.Rect` top-down 2D virtual coordinates
    const counterSurf = createSurfaceTexture({
      width: 1020,
      height: 220,
      bg: null,
      srgb: true,
      mipmaps: false,
      flipY: false,
      anisotropy: 1,
    });
    const counterRect = new ctx.Rect({
      x: 148,
      y: 742,
      w: 890,
      h: 192,
      tex: counterSurf.tex,
      order: 4,
    });

    const ov = ctx.overlay();
    const title = ctx.text("One\nsecond.", {
      x: 138,
      y: 158,
      size: 162,
      font: "displayBold",
      color: "#0e1014",
      align: "left",
      valign: "top",
      leading: 0.90,
      tracking: -0.036,
    });
    const nowCap = ctx.text("PRESENT", {
      x: 1118,
      y: 506,
      size: 20,
      font: "monoMed",
      color: "#c8321b",
      align: "right",
      valign: "top",
      tracking: 0.14,
    });
    const counterLabel = ctx.text("MILLION YEARS · SINGLE FRAME", {
      x: 144,
      y: 742,
      size: 20,
      font: "monoMed",
      color: "rgba(18, 20, 24, 0.58)",
      align: "left",
      valign: "bottom",
      tracking: 0.12,
    });
    ov.add(title, nowCap, counterLabel, counterRect);

    let lastVal = -1;
    let lastAlpha = -1;

    function updateCounter(val, alpha, shiftX) {
      counterRect.set(148 + shiftX, 746, 890, 192).alpha(alpha);
      if (Math.abs(val - lastVal) < 0.008 && Math.abs(alpha - lastAlpha) < 0.01) return;
      lastVal = val;
      lastAlpha = alpha;
      counterSurf.update((c2d, { height, drawRollingCounter, fontCss }) => {
        const w = drawRollingCounter(c2d, {
          value: val,
          x: 2,
          y: height * 0.52,
          size: 108,
          preset: "mono",
          color: "#111317",
          decimals: 1,
          align: "left",
        });
        c2d.font = fontCss("monoMed", 30);
        c2d.fillStyle = "rgba(20, 23, 28, 0.58)";
        c2d.textAlign = "left";
        c2d.textBaseline = "alphabetic";
        c2d.fillText("Ma", w + 20, height * 0.52 + 34);
      });
    }

    return {
      update(s) {
        const pShut = cue(s, 0, 0.05, 1.35, EASE_SHUTTER);
        const pRule = cue(s, 0, 0.42, 1.35, ease.out3);
        const pTicks = cue(s, 0, 0.58, 1.55, ease.out4);
        const pApOpen = cue(s, 0, 0.35, 1.45, ease.out4);
        const pCount = cue(s, 1, 0.0, 2.35, ease.out4);

        const u = platePass.u;
        u.uTime.value = s.t;
        u.uPulse.value = pCount;
        u.uShutter.value = pShut;
        u.uRule.value = pRule;
        u.uTicks.value = pTicks;

        // Resting aperture rect expands vertically out of the horizon hairline during Beat 0
        const restY0 = lerp(0.466, 0.095, pApOpen);
        const restY1 = lerp(0.474, 0.905, pApOpen);
        const restX0 = 0.640;
        const restX1 = 0.942;
        u.uAp.value.set(restX0, restY0, restX1, restY1);

        // Exponential sweep 0.1 -> 4540.0 Ma across Beat 1 with live slow creeping decimal in hold
        const expT = Math.pow(pCount, 1.45);
        const maValue = pCount <= 0.001 ? 0.0 : lerp(1.2, 4540.0, expT);

        // Remember resting text coordinates; render() applies linked parallax during `shutter-portal`
        this._state = {
          restX0,
          restY0,
          restX1,
          restY1,
          maValue,
          tFolio: cue(s, 0, 0.52, 0.9, ease.out3),
          tTitle: cue(s, 0, 0.44, 1.25, ease.out3),
          tNow: cue(s, 0, 1.25, 0.75, ease.out3),
          tCount: cue(s, 1, 0.0, 0.55, ease.out3),
        };
      },

      render(out, s) {
        const st = this._state;
        const hasLive = Boolean(s.liveTarget);
        const kRaw = hasLive ? clamp(s.transP ?? 0, 0, 1) : 0;
        const k = kRaw < 0.5 ? 4 * kRaw * kRaw * kRaw : 1 - Math.pow(-2 * kRaw + 2, 3) / 2;

        const u = platePass.u;
        u.tLive.value = hasLive ? s.liveTarget : fallbackTex;
        u.uHasLive.value = hasLive ? 1 : 0;
        u.uTransP.value = k;

        if (hasLive) {
          // Outer right/bottom margin seals rapidly behind the bottom-right HUD before p=0.45 so "02" reads crisp on midnight navy
          const kOuter = ease.out3(kRaw);
          u.uAp.value.set(
            lerp(st.restX0, 0.0, k),
            lerp(st.restY0, 0.0, kOuter),
            lerp(st.restX1, 1.0, kOuter),
            lerp(st.restY1, 1.0, kOuter)
          );
        }

        // Slide Swiss typography firmly outward to the left edge alongside the opening paper frame
        const shiftX = -k * 960;
        const fadeOut = clamp(1 - k * 2.35, 0, 1);

        title.x = 138 + shiftX;
        nowCap.x = 1118 + shiftX;
        counterLabel.x = 144 + shiftX;

        title.show(st.tTitle, {
          by: "line",
          stagger: 0.18,
          q: 1 - fadeOut,
          style(g, gOut, { ei, eo, tin }) {
            gOut.dy = (1 - ei) * 44;
            gOut.alpha = clamp(tin * 1.9, 0, 1) * (1 - eo);
          },
        });
        nowCap.show(st.tNow * fadeOut, { style: "fade" });
        counterLabel.show(st.tCount * fadeOut, { style: "fade" });
        updateCounter(st.maValue, st.tCount * fadeOut, shiftX);

        platePass.render(out);
        ov.render(out);
      },

      dispose() {
        platePass.dispose();
        counterSurf.dispose();
        counterRect.dispose();
        title.dispose();
        nowCap.dispose();
        counterLabel.dispose();
        fallbackTex.dispose();
      },
    };
  },
};
