/**
 * Scene 3 — The 5× Frequency Mismatch
 * Medium: "graphic" (high-contrast Swiss archival errata comparison plate, Direction A)
 *
 * Verified Layer 1A facts strictly preserved:
 * - K. Yusuf Billah & Robert H. Scanlan (1991), American Journal of Physics
 * - Sustained steady wind of ~42 mph (commonly cited 40–42 mph) — NOT periodic gusts pulsing at natural frequency
 * - Estimated Kármán vortex-shedding frequency for ~42 mph wind against 8-foot-deep solid plate girders: ~1 Hz
 * - Observed destructive torsional oscillation frequency of the collapsing span: 0.2 Hz (~12 cycles per minute)
 * - Roughly a 5× mismatch: simple linear forced vortex resonance fails
 * - Zero invented constants, dimensionless numbers, textbook names, anemometer telemetry, or twist angle degrees
 * - Pure analytical GLSL ES 3.00 vector errata plate (0 CanvasTexture / createSurfaceTexture calls)
 * - Clearly labeled Modeled / illustrative
 * - Interactive scrubbing: click or drag across the 0–5 s strip to inspect live push-vs-brake phase cancellation
 */

import {
  clamp,
  lerp,
  damp,
  ease,
  smoothRange,
  hexToRgb,
  GLSL_MATH,
} from "superslide";

const STRIP_X0 = 390;
const STRIP_X1 = 1750;
const STRIP_W = STRIP_X1 - STRIP_X0; // 1360 px -> exact 272 px per elapsed second

export const s03Mismatch = {
  id: "mismatch",
  title: "The 5× Frequency Mismatch",
  medium: "graphic",
  enterWith: "leaf-turn-peel",
  hud: "auto",
  narrative: {
    role: "complication",
    polarity: "light",
    connector: "BUT",
    continuity: "axis",
    proof: "juxtaposition-cut",
    handoff:
      "The 1:1 horizontal elapsed-time axis from Plate II opens onto a flat Swiss archival errata sheet contrasting five ~1 Hz vortex cycles against one 0.2 Hz bridge twist; Scene 4's machined horizontal 8-foot solid H-section and upstream smoke-rake stack then emerge forward in 3D relief through the archival plate into the dark optical tunnel.",
    question:
      "Did the wind on November 7, 1940 actually match the collapsing bridge's torsional twisting frequency?",
    claim:
      "Billah & Scanlan (1991) refuted simple forced vortex resonance: the wind blew steady at ~42 mph (40–42 mph), and its estimated ~1 Hz Kármán vortex shedding was roughly 5× faster than the bridge's observed 0.2 Hz (~12 cycles/min) destructive twist.",
    evidence:
      "Steady ~42 mph (40–42 mph) wind · ~1 Hz estimated vortex shedding past 8-ft solid plate girders · 0.2 Hz (~12 cycles/min) observed twist · ~5× mismatch.",
    source:
      "K. Yusuf Billah & Robert H. Scanlan (1991), American Journal of Physics; input/sources/facts.md (modeled / illustrative waveform comparison, not digitized 1940 telemetry).",
    callback:
      "Falsifies Scene 2's strict 1:1 frequency-match test and tags the 8-foot solid plate girder whose self-excited coupling Scene 4 isolates.",
  },
  // Incisive 3-beat analytical escalation contrasting S2's brisk 2-beat punch and S4's 4-beat ladder: [3.45, 5.10, 6.25]s
  beats: [
    { delay: 0.16, dur: 1.94, hold: 1.35, page: "03", label: "Billah & Scanlan test steady wind" },
    { delay: 0.14, dur: 2.86, hold: 2.10, page: "03", label: "~1 Hz shedding vs. 0.2 Hz twist" },
    { delay: 0.10, dur: 2.35, hold: 3.80, page: "03", label: "5× mismatch refutes forced resonance" },
  ],
  notes: [
    "Billah and Scanlan's 1991 American Journal of Physics analysis separates measurement status carefully: ~42 mph (commonly cited around 40–42 mph) was a steady sustained wind rather than periodic gusts pulsing at the bridge's natural frequency. Notice the abrupt shift to musical stillness here — stripping away the textbook score lets the clock test speak on its own.",
    "The ~1 Hz rate is an estimated Kármán vortex-shedding frequency for ~42 mph airflow against the 8-foot-deep solid plate girders, whereas 0.2 Hz (roughly 12 cycles per minute, one full twist every 5 seconds) is the observed destructive torsional oscillation frequency. Because ~2.5 alternating vortex cycles pass during every single half-twist swing, their net impulse alternates rapidly between pushing with the rotation and braking against it. These curves are illustrative comparisons of the ~5× ratio — not digitized 1940 anemometer or strain-gauge recordings.",
    "With roughly a 5× frequency mismatch, elementary linear forced resonance fails the very 1:1 test established on the previous spread. Pause directly on the causal gap before entering the smoke tunnel: if the wind delivered no 0.2 Hz beat of its own, what kept pace with the deck's slow twist? (Hold in dry silence before the cut.)",
  ],

  create(ctx) {
    const uSteadyProg = { value: 0 };
    const uMythFlat = { value: 0 };
    const uSplit = { value: 0 };
    const uCursor = { value: 0 };
    const uVerdict = { value: 0 };
    const uFlowT = { value: 0 };

    // Pure analytical GLSL ES 3.00 Swiss archival errata sheet (subpixel AA in 1920x1080 virtual coordinates)
    const errataPass = ctx.gfx.pass(
      `${GLSL_MATH}
       uniform float uSteadyProg;
       uniform float uMythFlat;
       uniform float uSplit;
       uniform float uCursor;
       uniform float uVerdict;
       uniform float uFlowT;

       const float X0 = ${STRIP_X0.toFixed(1)};
       const float X1 = ${STRIP_X1.toFixed(1)};
       const float SW = ${STRIP_W.toFixed(1)};
       const float PI = 3.14159265359;
       const float TWO_PI = 6.28318530718;

       float sdSeg(vec2 p, vec2 a, vec2 b) {
         vec2 pa = p - a;
         vec2 ba = b - a;
         float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
         return length(pa - ba * h);
       }

       float sdRect(vec2 p, vec2 c, vec2 halfExt) {
         vec2 q = abs(p - c) - halfExt;
         return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0);
       }

       void main() {
         // Virtual top-down 1920x1080 pixel coordinates matching ctx.text() exactly
         vec2 px = vec2(vUv.x * 1920.0, (1.0 - vUv.y) * 1080.0);
         float aa = 1920.0 / max(uRes.x, 1.0);

         // Warm luminous Swiss archival cotton-stock paper with delicate micro-tooth & subtle press vignette
         float macro = mFbm2(vUv * vec2(3.8, 2.4) + vec2(1.1, -0.7), 3) - 0.5;
         float tooth = mNoise2(px * 0.42) - 0.5;
         float fiber = mAnisoGrain(px * 0.14, vec2(14.0, 1.0), 0.18) - 0.5;
         vec3 paper = vec3(0.949, 0.925, 0.882) + macro * 0.022 + tooth * 0.013 + fiber * 0.009;
         float edgeShade = smoothstep(0.46, 0.94, length((vUv - 0.5) * vec2(1.08, 1.12)));
         paper *= (1.0 - edgeShade * 0.055);

         // Authoritative high-contrast editorial ink tokens (Direction A shared monograph grammar)
         vec3 inkDark = vec3(0.059, 0.086, 0.129);     // deep iron-gall obsidian slate (#0f1621)
         vec3 inkSlate = vec3(0.114, 0.243, 0.380);    // estimated ~1 Hz Kármán vortex indigo (#1d3e61)
         vec3 inkVerm = vec3(0.757, 0.192, 0.102);     // opposing force / 0.2 Hz errata vermilion (#c1311a)
         vec3 inkGrid = vec3(0.775, 0.742, 0.686);     // fine archival engraved registration rule
         vec3 col = paper;

         // Crisp minimalist outer Swiss letterpress registration border & corner crop hairlines (clean knockout around bottom-right folio 03)
         float folioClear = step(0.0, sdRect(px, vec2(1844.0, 1020.0), vec2(56.0, 34.0)));
         float dOuter = abs(sdRect(px, vec2(960.0, 540.0), vec2(896.0, 486.0)));
         col = mix(col, inkGrid, (1.0 - smoothstep(0.4 * aa, 1.35 * aa, dOuter)) * 0.72 * folioClear);
         for (int cx = 0; cx < 2; cx++) {
           for (int cy = 0; cy < 2; cy++) {
             if (cx == 1 && cy == 1) continue;
             vec2 corner = vec2(cx == 0 ? 64.0 : 1856.0, cy == 0 ? 54.0 : 1026.0);
             float sx = cx == 0 ? -1.0 : 1.0;
             float sy = cy == 0 ? -1.0 : 1.0;
             float ch = sdSeg(px, corner + vec2(sx * 6.0, 0.0), corner + vec2(sx * 22.0, 0.0));
             float cv = sdSeg(px, corner + vec2(0.0, sy * 6.0), corner + vec2(0.0, sy * 22.0));
             col = mix(col, inkDark, (1.0 - smoothstep(0.4 * aa, 1.3 * aa, min(ch, cv))) * 0.45);
           }
         }

         float u = (px.x - X0) / SW;
         float inStripX = step(0.0, u) * step(u, 1.0);
         float inChart = inStripX * step(288.0, px.y) * step(px.y, 866.0);

         // ── 1. BEAT 0: Steady Sustained ~42 mph Wind Datum vs. Collapsed Assumed Gust Wave
         float b0Vis = 1.0 - smoothstep(0.0, 0.58, uSplit);
         if (b0Vis > 0.002) {
           float cy0 = 568.0;
           float leftX = 280.0;
           float xEnd = mix(X0, X1, uSteadyProg);
           float drawn0 = smoothstep(xEnd + 2.0 * aa, xEnd - 1.0 * aa, px.x) * step(X0, px.x);

           // Faint calm horizontal wind-tunnel elevation frame rails bounding the steady velocity track
           float topRail = (1.0 - smoothstep(0.4 * aa, 1.3 * aa, abs(px.y - (cy0 - 118.0)))) * inStripX;
           float botRail = (1.0 - smoothstep(0.4 * aa, 1.3 * aa, abs(px.y - (cy0 + 118.0)))) * inStripX;
           col = mix(col, inkGrid, max(topRail, botRail) * 0.65 * b0Vis);

           // Vertical second-station witness ticks along the steady datum frame
           float secPos = fract(u * 5.0 + 0.5) - 0.5;
           float secLine = (1.0 - smoothstep(0.4 * aa, 1.2 * aa, abs(secPos) * (SW / 5.0)))
                         * step(X0 - 1.5, px.x) * step(px.x, X1 + 1.5)
                         * step(cy0 - 118.0, px.y) * step(px.y, cy0 + 118.0);
           col = mix(col, inkGrid, secLine * 0.52 * b0Vis);

           // Faint parallel sliding micro-streamlines proving continuous uniform non-pulsing rightward wind
           for (int r = -3; r <= 3; r++) {
             if (r == 0) continue;
             float ry = cy0 + float(r) * 30.0;
             float dR = abs(px.y - ry);
             float dash = smoothstep(0.28, 0.36, fract(u * 6.0 - uFlowT * 0.38 + float(r) * 0.17));
             float streak = (1.0 - smoothstep(0.5 * aa, 1.35 * aa, dR)) * dash * drawn0 * (0.28 - abs(float(r)) * 0.04);
             col = mix(col, inkSlate, streak * b0Vis);
           }

           // Ghostly textbook dashed "periodic gust" curve collapsing decisively flat into the steady line
           float gustAmp = mix(74.0, 0.0, uMythFlat);
           if (gustAmp > 0.6) {
             float gPh = u * 3.5 * TWO_PI - uFlowT * 1.4;
             float gy = cy0 - gustAmp * sin(gPh);
             float dgy = -gustAmp * (3.5 * TWO_PI / SW) * cos(gPh);
             float gd = abs(px.y - gy) / sqrt(1.0 + dgy * dgy);
             float gDash = step(0.42, fract(u * 38.0));
             float gLine = (1.0 - smoothstep(0.8 * aa, 2.0 * aa, gd)) * inStripX * gDash * (1.0 - uMythFlat * 0.78);
             col = mix(col, inkVerm, gLine * 0.62 * b0Vis);
           }

           // Razor-sharp unbroken obsidian steady ~42 mph velocity line + sleek arrowhead tip
           float dDatum = abs(px.y - cy0);
           float bandSoft = exp(-dDatum * dDatum / 280.0) * 0.08 * drawn0;
           float coreLine = (1.0 - smoothstep(1.9 * aa, 3.0 * aa, dDatum)) * drawn0;
           float hA = sdSeg(px, vec2(xEnd, cy0), vec2(xEnd - 15.0, cy0 - 8.0));
           float hB = sdSeg(px, vec2(xEnd, cy0), vec2(xEnd - 15.0, cy0 + 8.0));
           float head = (1.0 - smoothstep(1.4 * aa, 2.5 * aa, min(hA, hB))) * smoothstep(0.05, 0.14, uSteadyProg);
           col = mix(col, inkSlate, bandSoft * b0Vis);
           col = mix(col, inkDark, max(coreLine, head) * 0.94 * b0Vis);

           // Crisp left obsidian 8-ft solid plate girder edge specimen anchored cleanly facing the steady flow
           vec2 gc = vec2(leftX, cy0);
           float dWeb = sdRect(px, gc, vec2(7.0, 62.0));
           float dFlT = sdRect(px, gc + vec2(0.0, -58.0), vec2(22.0, 7.0));
           float dFlB = sdRect(px, gc + vec2(0.0, 58.0), vec2(22.0, 7.0));
           float dDeckStub = sdRect(px, gc + vec2(24.0, 0.0), vec2(22.0, 6.0));
           float dGirder = min(min(dWeb, dDeckStub), min(dFlT, dFlB));
           float gMask = 1.0 - smoothstep(-0.4 * aa, 1.0 * aa, dGirder);
           col = mix(col, inkDark, gMask * 0.95 * b0Vis * smoothstep(0.0, 0.25, uSteadyProg));
         }

         // ── 2. BEATS 1 & 2: Dual 5-Second Phase-Strip Errata Proof (~1 Hz vs. 0.2 Hz) ─────
         float sp = smoothstep(0.08, 0.92, uSplit);
         if (sp > 0.002) {
           float fastY = mix(568.0, 422.0, sp);
           float railY = 573.0;
           float slowY = mix(568.0, 730.0, sp);
           float fastAmp = 64.0 * sp;
           float slowAmp = 72.0 * sp;
           float curU = clamp(uCursor, 0.0, 1.0);
           float curX = X0 + curU * SW;
           float drawn = smoothstep(curX + 1.8 * aa, curX - 0.8 * aa, px.x) * inStripX;

           // Subtle cool tinted Swiss paper alternating vertical column fields marking the 5 one-second windows
           float colIdx = floor(clamp(u * 5.0, 0.0, 4.999));
           float oddCol = mod(colIdx, 2.0);
           float colTintAmt = inChart * (oddCol * (0.032 + 0.028 * uVerdict));
           col = mix(col, inkDark, colTintAmt * sp);

           // Crisp horizontal editorial chart boundaries framing upper track, cancellation rail & lower track
           float yBounds[6];
           yBounds[0] = 288.0;
           yBounds[1] = 326.0;
           yBounds[2] = 518.0;
           yBounds[3] = 628.0;
           yBounds[4] = 832.0;
           yBounds[5] = 866.0;
           for (int i = 0; i < 6; i++) {
             float heavy = (i == 0 || i == 1 || i == 4 || i == 5) ? 0.58 : 0.36;
             float lA = (1.0 - smoothstep(0.4 * aa, 1.25 * aa, abs(px.y - yBounds[i]))) * step(64.0, px.x) * step(px.x, X1);
             col = mix(col, inkDark, lA * heavy * sp);
           }

           // Faint interior equilibrium hairline axes + fine quarter-second grid sub-divisions
           float fastAxis = (1.0 - smoothstep(0.35 * aa, 1.15 * aa, abs(px.y - fastY))) * inStripX;
           float slowAxis = (1.0 - smoothstep(0.35 * aa, 1.15 * aa, abs(px.y - slowY))) * inStripX;
           float railAxis = (1.0 - smoothstep(0.45 * aa, 1.3 * aa, abs(px.y - railY))) * inStripX;
           col = mix(col, inkGrid, max(fastAxis, slowAxis) * 0.88 * sp);
           col = mix(col, inkDark, railAxis * 0.42 * sp);

           float qGrid = abs(fract(u * 20.0 + 0.5) - 0.5) * (SW / 20.0);
           float qLine = (1.0 - smoothstep(0.3 * aa, 1.0 * aa, qGrid)) * inStripX
                       * (step(326.0, px.y) * step(px.y, 518.0) + step(628.0, px.y) * step(px.y, 832.0));
           col = mix(col, inkGrid, qLine * 0.34 * sp);

           // Full-height 1-second column rules (0 s, 1 s, 2 s, 3 s, 4 s, 5 s)
           float sDist = abs(fract(u * 5.0 + 0.5) - 0.5) * (SW / 5.0);
           float sLine = (1.0 - smoothstep(0.45 * aa, 1.3 * aa, sDist))
                       * step(X0 - 2.0, px.x) * step(px.x, X1 + 2.0)
                       * step(288.0, px.y) * step(px.y, 874.0);
           col = mix(col, inkDark, sLine * 0.30 * sp);

           // Beat 2 irreversible Swiss poster ratio bars:
           // TOP: 5 discrete deep slate-indigo blocks [1 | 2 | 3 | 4 | 5] (~1 Hz cycles)
           // BOTTOM: 1 monumental unbroken vermilion span bar (single 0.2 Hz twist cycle)
           float barReveal = smoothstep(0.05, 0.72, uVerdict);
           if (barReveal > 0.002) {
             float cellU = fract(u * 5.0);
             float stagger = smoothstep(colIdx * 0.11, colIdx * 0.11 + 0.42, barReveal);
             float gutter = step(0.014, cellU) * step(cellU, 0.986);
             float topFillY = mix(326.0, 289.0, stagger);
             float inTopBlock = inStripX * gutter * step(topFillY, px.y) * step(px.y, 325.0);
             vec3 blockCol = mix(inkSlate, inkDark, 0.32 + 0.14 * oddCol);
             col = mix(col, blockCol, inTopBlock * 0.96);

             float botEndX = mix(X0, X1, smoothstep(0.18, 0.96, barReveal));
             float inBotBar = step(X0, px.x) * step(px.x, botEndX) * step(833.0, px.y) * step(px.y, 865.0);
             col = mix(col, inkVerm, inBotBar * 0.95);
           }

           // Beat 2 authoritative deep obsidian left specimen monolith panel wiping cleanly downward
           // (inverts left icons from ink-on-cream to ivory/vermilion-on-obsidian, staging Scene 4's dark chamber!)
           float panelDrop = smoothstep(0.0, 0.68, uVerdict);
           float panelBot = mix(288.0, 866.0, panelDrop);
           float inLeftPanel = step(64.0, px.x) * step(px.x, 368.0) * step(288.0, px.y) * step(px.y, panelBot);
           // Delicate vertical brass-tinted registration edge trimming the right border of the dark specimen spine
           float panelTrim = (1.0 - smoothstep(0.5 * aa, 1.8 * aa, abs(px.x - 368.0))) * step(288.0, px.y) * step(px.y, panelBot);
           col = mix(col, inkDark, inLeftPanel * 0.97);
           col = mix(col, inkVerm, panelTrim * 0.85 * panelDrop);

           // Crisp horizontal hairline divider + minimal Swiss "+ / −" work-polarity cues flanking the cancellation rail
           float spineMid = (1.0 - smoothstep(0.4 * aa, 1.2 * aa, abs(px.y - railY))) * step(96.0, px.x) * step(px.x, 336.0);
           col = mix(col, mix(inkGrid, vec3(0.32, 0.38, 0.47), inLeftPanel), spineMid * 0.65 * sp);
           float onDarkPlus = step(548.0, panelBot);
           float onDarkMinus = step(598.0, panelBot);
           vec3 plusCol = mix(inkSlate, vec3(0.60, 0.80, 0.97), onDarkPlus);
           vec3 minusCol = mix(inkVerm, vec3(0.96, 0.43, 0.29), onDarkMinus);
           vec2 pPlus = vec2(216.0, 548.0);
           float dPlusH = sdSeg(px, pPlus - vec2(8.0, 0.0), pPlus + vec2(8.0, 0.0));
           float dPlusV = sdSeg(px, pPlus - vec2(0.0, 8.0), pPlus + vec2(0.0, 8.0));
           float plusMask = 1.0 - smoothstep(0.95 * aa, 1.95 * aa, min(dPlusH, dPlusV));
           vec2 pMinus = vec2(216.0, 598.0);
           float dMinus = sdSeg(px, pMinus - vec2(8.0, 0.0), pMinus + vec2(8.0, 0.0));
           float minusMask = 1.0 - smoothstep(0.95 * aa, 1.95 * aa, dMinus);
           col = mix(col, plusCol, plusMask * 0.92 * sp);
           col = mix(col, minusCol, minusMask * 0.94 * sp);

           // Vertical phase-drop guides linking each of the 5 fast vortex crests down onto the slow twist curve
           for (int k = 0; k < 5; k++) {
             float uk = (float(k) + 0.25) / 5.0;
             if (uk > curU + 0.002) continue;
             float xk = X0 + uk * SW;
             float yTopK = fastY - fastAmp;
             float yBotK = slowY - slowAmp * sin(uk * TWO_PI);
             float yLo = min(yTopK, yBotK);
             float yHi = max(yTopK, yBotK);
             // Sign of instantaneous twist velocity cos(2*pi*uk): pushing WITH (>0) vs. opposing AGAINST (<0)
             float velSign = cos(uk * TWO_PI);
             float isOpp = step(velSign, 0.0);
             vec3 gCol = mix(inkSlate, inkVerm, isOpp);
             float dashV = step(0.38, fract(px.y * 0.095));
             float vRule = (1.0 - smoothstep(0.5 * aa, 1.45 * aa, abs(px.x - xk))) * step(yLo, px.y) * step(px.y, yHi);
             col = mix(col, gCol, vRule * mix(0.38, 0.58, uVerdict) * mix(dashV, 1.0, uVerdict * 0.35) * sp);

             // Crisp concentric dipolar vortex ring stamp crowning each positive ~1 Hz crest
             float dDot = length(px - vec2(xk, yTopK));
             float ringO = 1.0 - smoothstep(0.6 * aa, 1.6 * aa, abs(dDot - 10.5));
             float coreO = 1.0 - smoothstep(4.2, 4.2 + aa, dDot);
             col = mix(col, gCol, max(ringO * 0.90, coreO) * sp);

             // Matching lower intersection dot pinning where the fast vortex impulse actually strikes the slow wave
             float dHit = length(px - vec2(xk, yBotK));
             float hitRing = 1.0 - smoothstep(0.7 * aa, 1.7 * aa, abs(dHit - 8.5));
             float hitFill = 1.0 - smoothstep(3.8, 3.8 + aa, dHit);
             col = mix(col, paper, hitFill * 0.95 * sp);
             col = mix(col, gCol, max(hitRing, 1.0 - smoothstep(3.0, 3.0 + aa, dHit)) * sp);

             // Alternating negative trough hollow witness pip marking opposite-edge eddy shedding
             float ut = (float(k) + 0.75) / 5.0;
             if (ut <= curU + 0.002) {
               float xt = X0 + ut * SW;
               float yTr = fastY + fastAmp;
               float dTr = length(px - vec2(xt, yTr));
               float trFill = 1.0 - smoothstep(4.6, 4.6 + aa, dTr);
               float trRing = 1.0 - smoothstep(0.7 * aa, 1.7 * aa, abs(dTr - 5.4));
               col = mix(col, paper, trFill * sp);
               col = mix(col, inkSlate, trRing * 0.85 * sp);
             }
           }

           // ── Central Phase-Work Cancellation Rail: power(u) = sin(10*pi*u) * cos(2*pi*u) ──
           // Blue bars rise ABOVE equilibrium when vortex pushes WITH twist velocity;
           // Vermilion hatched bars plunge BELOW when faster vortex slams AGAINST twist velocity!
           if (px.y >= 522.0 && px.y <= 624.0 && drawn > 0.001) {
             float fVort = sin(u * 5.0 * TWO_PI);
             float vTwist = cos(u * TWO_PI);
             float pwr = fVort * vTwist; // exact integral over [0, 1] is strictly 0.0!
             float barH = pwr * 36.0 * (0.85 + 0.15 * uVerdict);
             float yBar = railY - barH;
             float lo = min(railY, yBar);
             float hi = max(railY, yBar);
             float inBar = step(lo, px.y) * step(px.y, hi);
             if (inBar > 0.5) {
               bool pushWith = pwr >= 0.0;
               vec3 pCol = pushWith ? inkSlate : inkVerm;
               // Crisp Swiss 45-degree diagonal opposition hatching intensifying on Beat 2 verdict
               float hatch = smoothstep(0.32, 0.50, sin((px.x + px.y) * 0.72) * 0.5 + 0.5);
               float opacity = pushWith ? mix(0.38, 0.52, uVerdict) : mix(0.56, 0.86, uVerdict * (0.55 + 0.45 * hatch));
               col = mix(col, pCol, opacity * drawn * sp);
             }
             // Crisp bounding impulse silhouette hairline tracing power(u)
             float dPwr = (5.0 * TWO_PI * cos(u * 5.0 * TWO_PI) * vTwist - TWO_PI * fVort * sin(u * TWO_PI)) * (-36.0 / SW);
             float distP = abs(px.y - yBar) / sqrt(1.0 + dPwr * dPwr);
             float pStroke = (1.0 - smoothstep(0.6 * aa, 1.55 * aa, distP)) * drawn;
             col = mix(col, pwr >= 0.0 ? inkSlate : inkVerm, pStroke * 0.90 * sp);
           }

           // ── Upper Curve: Rapid Estimated ~1 Hz Kármán Vortex Shedding (5 full cycles) ──
           if (drawn > 0.001 && px.y >= 326.0 && px.y <= 518.0) {
             float phF = u * 5.0 * TWO_PI;
             float yf = fastY - fastAmp * sin(phF);
             float dyf = -fastAmp * (5.0 * TWO_PI / SW) * cos(phF);
             float distF = abs(px.y - yf) / sqrt(1.0 + dyf * dyf);
             float loF = min(fastY, yf);
             float hiF = max(fastY, yf);
             float fillF = step(loF, px.y) * step(px.y, hiF) * 0.105 * drawn;
             float strokeF = (1.0 - smoothstep(1.6 * aa, 2.75 * aa, distF)) * drawn;
             col = mix(col, inkSlate, fillF * sp);
             col = mix(col, inkSlate, strokeF * 0.96 * sp);
           }

           // ── Lower Curve: Single Slow Observed 0.2 Hz Torsional Twist Cycle ──
           if (drawn > 0.001 && px.y >= 628.0 && px.y <= 832.0) {
             float phS = u * TWO_PI;
             float ys = slowY - slowAmp * sin(phS);
             float dys = -slowAmp * (TWO_PI / SW) * cos(phS);
             float distS = abs(px.y - ys) / sqrt(1.0 + dys * dys);
             float loS = min(slowY, ys);
             float hiS = max(slowY, ys);
             float gradS = clamp(abs(px.y - slowY) / max(slowAmp, 1.0), 0.0, 1.0);
             float fillS = step(loS, px.y) * step(px.y, hiS) * (0.04 + 0.14 * gradS) * drawn;
             float strokeS = (1.0 - smoothstep(2.5 * aa, 3.8 * aa, distS)) * drawn;
             col = mix(col, mix(inkDark, inkVerm, 0.35 + 0.45 * uVerdict), fillS * sp);
             col = mix(col, inkDark, strokeS * 0.97 * sp);
           }

           // ── Shared Live Vertical Elapsed-Time Hairline Cursor ──
           float dCur = abs(px.x - curX);
           float inCurY = step(326.0, px.y) * step(px.y, 832.0);
           float curLine = (1.0 - smoothstep(0.75 * aa, 1.9 * aa, dCur)) * inCurY;
           col = mix(col, inkVerm, curLine * 0.92 * sp);
           // Crisp triangular needle notch riding the cursor crown
           vec2 cn = vec2(px.x - curX, px.y - 326.0);
           float notch = step(0.0, cn.y) * step(cn.y, 11.0) * step(abs(cn.x), (11.0 - cn.y) * 0.68);
           col = mix(col, mix(inkVerm, vec3(0.98, 0.95, 0.90), barReveal * 0.3), notch * sp);

           // ── Left Specimen Emblem 1 (Upper): 8-ft Solid Edge Girder Shedding ~1 Hz Dipoles
           vec2 icFast = vec2(174.0, 392.0);
           float onDarkFast = step(icFast.y + 42.0, panelBot);
           vec3 fgFast = mix(inkDark, vec3(0.95, 0.93, 0.89), onDarkFast);
           vec3 eddyFast = mix(inkSlate, vec3(0.56, 0.77, 0.96), onDarkFast);
           float gW = sdRect(px, icFast, vec2(4.5, 34.0));
           float gFT = sdRect(px, icFast + vec2(0.0, -32.0), vec2(12.5, 4.5));
           float gFB = sdRect(px, icFast + vec2(0.0, 32.0), vec2(12.5, 4.5));
           float gStub = sdRect(px, icFast + vec2(12.0, 0.0), vec2(11.0, 4.0));
           col = mix(col, fgFast, (1.0 - smoothstep(-0.3 * aa, 0.95 * aa, min(min(gW, gStub), min(gFT, gFB)))) * sp);
           // Three animated alternating downstream Kármán vortex ring curls marching rightward in sync with 5 Hz/period
           for (int e = 0; e < 4; e++) {
             float age = fract(curU * 5.0 - float(e) * 0.25);
             float sgn = mod(float(e), 2.0) < 0.5 ? -1.0 : 1.0;
             vec2 ec = icFast + vec2(28.0 + age * 82.0, sgn * (12.0 + age * 10.0));
             float rE = 5.5 + age * 6.5;
             float fadeE = smoothstep(0.0, 0.14, age) * (1.0 - smoothstep(0.72, 1.0, age));
             vec2 rel = px - ec;
             float rr = length(rel);
             float ang = atan(rel.y, rel.x) * sgn - age * 5.4;
             float spiral = smoothstep(0.25, 0.85, sin(ang) * 0.5 + 0.5);
             float ring = (1.0 - smoothstep(0.65 * aa, 1.65 * aa, abs(rr - rE))) * (0.45 + 0.55 * spiral);
             float dotC = 1.0 - smoothstep(2.0, 2.0 + aa, rr);
             col = mix(col, eddyFast, max(ring, dotC * 0.85) * fadeE * 0.92 * sp);
           }

           // ── Left Specimen Emblem 2 (Lower): Exact 8:39 Solid H-Section Rocking at 0.2 Hz ──
           vec2 icSlow = vec2(216.0, 704.0);
           float onDarkSlow = step(icSlow.y + 40.0, panelBot);
           vec3 fgSlow = mix(inkDark, vec3(0.95, 0.93, 0.89), onDarkSlow);
           vec3 accSlow = mix(inkVerm, vec3(0.96, 0.42, 0.28), onDarkSlow);
           float theta = -0.44 * sin(curU * TWO_PI);
           float cs = cos(theta);
           float sn = sin(theta);
           vec2 relH = px - icSlow;
           vec2 hq = vec2(relH.x * cs - relH.y * sn, relH.x * sn + relH.y * cs);
           float hw = 78.0;
           float hh = hw * (8.0 / 39.0); // exact verified 8:39 girder depth-to-width proportion
           float hDeck = sdRect(hq, vec2(0.0, 0.0), vec2(hw, 4.2));
           float hWeb = sdRect(vec2(abs(hq.x) - hw, hq.y), vec2(0.0, 0.0), vec2(4.2, hh));
           float hFl = sdRect(vec2(abs(hq.x) - hw, abs(hq.y) - hh), vec2(0.0, 0.0), vec2(8.5, 2.8));
           float dH = min(hDeck, min(hWeb, hFl));
           // Delicate dashed horizontal rest datum reference line through the pivot center
           float restD = (1.0 - smoothstep(0.35 * aa, 1.15 * aa, abs(relH.y))) * step(abs(relH.x), hw + 14.0) * step(0.45, fract(relH.x * 0.12));
           col = mix(col, mix(inkGrid, vec3(0.38, 0.45, 0.54), onDarkSlow), restD * 0.72 * sp);
           col = mix(col, fgSlow, (1.0 - smoothstep(-0.3 * aa, 0.95 * aa, dH)) * sp);
           float piv = 1.0 - smoothstep(4.6, 4.6 + aa, length(relH));
           col = mix(col, accSlow, piv * sp);
         }

         o = vec4(clamp(col, 0.0, 1.0), 1.0);
       }`,
      {
        uSteadyProg,
        uMythFlat,
        uSplit,
        uCursor,
        uVerdict,
        uFlowT,
      }
    );

    // ── Editorial 2D GPU Typography (centered stack at x=960 -> centroid.x ~ 0.50; all >= 20px)
    const ov = ctx.overlay();

    // Beat 0: Steady ~42 mph test framed by Billah & Scanlan (1991)
    const tB0Kicker = ctx.text("But in 1991, Billah & Scanlan tested the claim", {
      x: 960,
      y: 96,
      size: 24,
      font: "serifIt",
      color: "#a82914",
      align: "center",
      tracking: 0.006,
      leading: 1.1,
    });
    const tB0Head = ctx.text("Steady 40–42 mph wind", {
      x: 960,
      y: 128,
      size: 78,
      font: "serif",
      color: "#0f1621",
      align: "center",
      tracking: -0.022,
      leading: 1.0,
    });
    const tB0Sub = ctx.text("Sustained ~42 mph airflow — not periodic gusts pulsing at its natural frequency", {
      x: 960,
      y: 218,
      size: 23,
      font: "text",
      color: "#2b3544",
      align: "center",
      tracking: 0.003,
      leading: 1.2,
    });
    const tB0Cite = ctx.text("Billah & Scanlan (1991) · American Journal of Physics", {
      x: 1120,
      y: 944,
      size: 20,
      font: "serifIt",
      color: "#3c4654",
      align: "center",
      tracking: 0.004,
      leading: 1.0,
    });

    // Beat 1: Side-by-side ~1 Hz estimated vortex shedding vs. 0.2 Hz observed twist
    const tB1Head = ctx.text("~1 Hz vs. 0.2 Hz", {
      x: 960,
      y: 100,
      size: 78,
      font: "serif",
      color: "#0f1621",
      align: "center",
      tracking: -0.02,
      leading: 1.0,
    });
    const tB1Sub = ctx.text("Estimated Kármán vortices (8-ft solid girder) vs. observed twist (~12 cycles/min)", {
      x: 960,
      y: 192,
      size: 23,
      font: "text",
      color: "#2b3544",
      align: "center",
      tracking: 0.003,
      leading: 1.2,
    });
    const tB1Scope = ctx.text("~42 mph est. · 8-ft girder · not 1940 telemetry", {
      x: 1120,
      y: 944,
      size: 20,
      font: "mono",
      color: "#3e4856",
      align: "center",
      tracking: 0.02,
      leading: 1.0,
    });
    const tFastName = ctx.text("Kármán est.", {
      x: 216,
      y: 482,
      size: 20,
      font: "text",
      color: "#2c3f56",
      align: "center",
      leading: 1.0,
    });
    const tSlowName = ctx.text("Twist obs.", {
      x: 216,
      y: 794,
      size: 20,
      font: "text",
      color: "#3a2e2c",
      align: "center",
      leading: 1.0,
    });

    // Beat 2 final hold: 11 ("~5× mismatch") + 30 ("Forced resonance fails — why 0.2 Hz?") + 20 ("Modeled / illustrative") = 61 prose chars (<= 65)
    const tB2Head = ctx.text("~5× mismatch", {
      x: 960,
      y: 98,
      size: 88,
      font: "serif",
      color: "#0f1621",
      align: "center",
      tracking: -0.022,
      leading: 1.0,
    });
    const tB2Sub = ctx.text("Forced resonance fails — why 0.2 Hz?", {
      x: 960,
      y: 198,
      size: 25,
      font: "text",
      color: "#242e3c",
      align: "center",
      tracking: 0.004,
      leading: 1.2,
    });

    // Numeric frequency & elapsed-time axis ticks (literal ctx.text calls, all >= 20px, all numeric/unit ticks)
    const tTrackFast = ctx.text("~1 Hz", {
      x: 216,
      y: 452,
      size: 22,
      font: "monoMed",
      color: "#1d3e61",
      align: "center",
      tracking: 0.03,
      leading: 1.0,
    });
    const tTrackSlow = ctx.text("0.2 Hz", {
      x: 216,
      y: 764,
      size: 22,
      font: "monoMed",
      color: "#c1311a",
      align: "center",
      tracking: 0.03,
      leading: 1.0,
    });

    const tSec0 = ctx.text("0 s", { x: 390, y: 882, size: 20, font: "mono", color: "#333d4b", align: "center", leading: 1.0 });
    const tSec1 = ctx.text("1 s", { x: 662, y: 882, size: 20, font: "mono", color: "#333d4b", align: "center", leading: 1.0 });
    const tSec2 = ctx.text("2 s", { x: 934, y: 882, size: 20, font: "mono", color: "#333d4b", align: "center", leading: 1.0 });
    const tSec3 = ctx.text("3 s", { x: 1206, y: 882, size: 20, font: "mono", color: "#333d4b", align: "center", leading: 1.0 });
    const tSec4 = ctx.text("4 s", { x: 1478, y: 882, size: 20, font: "mono", color: "#333d4b", align: "center", leading: 1.0 });
    const tSec5 = ctx.text("5 s", { x: 1750, y: 882, size: 20, font: "mono", color: "#333d4b", align: "center", leading: 1.0 });

    const tCol1 = ctx.text("1", { x: 526, y: 297, size: 20, font: "monoMed", color: "#f4efe6", align: "center", leading: 1.0 });
    const tCol2 = ctx.text("2", { x: 798, y: 297, size: 20, font: "monoMed", color: "#f4efe6", align: "center", leading: 1.0 });
    const tCol3 = ctx.text("3", { x: 1070, y: 297, size: 20, font: "monoMed", color: "#f4efe6", align: "center", leading: 1.0 });
    const tCol4 = ctx.text("4", { x: 1342, y: 297, size: 20, font: "monoMed", color: "#f4efe6", align: "center", leading: 1.0 });
    const tCol5 = ctx.text("5", { x: 1614, y: 297, size: 20, font: "monoMed", color: "#f4efe6", align: "center", leading: 1.0 });

    const tSingleRatio = ctx.text("1", { x: 1070, y: 839, size: 20, font: "monoMed", color: "#f8f3ec", align: "center", leading: 1.0 });

    const tModel = ctx.text("Modeled / illustrative", {
      x: 112,
      y: 944,
      size: 20,
      font: "mono",
      color: "#1b2330",
      tracking: 0.04,
      leading: 1.0,
    });

    const secTicks = [tSec0, tSec1, tSec2, tSec3, tSec4, tSec5];
    const colNums = [tCol1, tCol2, tCol3, tCol4, tCol5];
    const allTexts = [
      tB0Kicker, tB0Head, tB0Sub, tB0Cite,
      tB1Head, tB1Sub, tB1Scope, tFastName, tSlowName,
      tB2Head, tB2Sub,
      tTrackFast, tTrackSlow, tSingleRatio, tModel,
      ...secTicks, ...colNums,
    ];
    ov.add(...allTexts);

    const fastLightRgb = hexToRgb("#1d3e61");
    const fastDarkRgb = hexToRgb("#9dc5eb");
    const slowLightRgb = hexToRgb("#c1311a");
    const slowDarkRgb = hexToRgb("#f77c5e");
    const tmpRgb = [0, 0, 0];

    const setBlk = (blk, alpha, rgb = null) => {
      blk.alpha = clamp(alpha);
      blk.mesh.visible = blk.alpha > 0.004;
      if (blk.mesh.visible && rgb) {
        blk.animate((_g, out) => {
          out.r = rgb[0];
          out.g = rgb[1];
          out.b = rgb[2];
          out.alpha = 1;
        });
      }
    };

    // Interactive timeline probe state (resets on enter() for deterministic linear playback)
    let scrubbing = false;
    let scrubU = null;
    let cursorSmooth = 0;
    let lastTickIdx = -1;

    return {
      enter() {
        scrubbing = false;
        scrubU = null;
        cursorSmooth = 0;
        lastTickIdx = -1;
      },

      update(s) {
        const dt = clamp(s.dt || 0.016, 0, 0.05);
        const p0 = s.p[0];
        const p1 = s.p[1];
        const p2 = s.p[2];

        uFlowT.value = s.t * 1.15 + p0 * 1.6 + p1 * 2.2;
        uSteadyProg.value = ease.out3(smoothRange(0.0, 0.78, p0));
        uMythFlat.value = ease.io3(smoothRange(0.28, 0.90, p0));
        uSplit.value = ease.io3(smoothRange(0.0, 0.34, p1));
        uVerdict.value = ease.io3(smoothRange(0.0, 0.78, p2));

        // Deterministic 0 -> 5 s phase sweep during Beat 1, settling at full 5.0 s ratio across Beat 2
        const autoU = clamp(ease.io3(smoothRange(0.20, 0.98, p1)), 0, 1);
        const targetU = scrubU !== null && (s.beat >= 1) ? scrubU : (p2 > 0 ? 1.0 : autoU);
        if (scrubU !== null) {
          cursorSmooth = lerp(cursorSmooth, targetU, damp(14.0, dt));
        } else {
          cursorSmooth = targetU;
        }
        uCursor.value = cursorSmooth;

        // Intentional stark acoustic silence (score.map.mismatch = null); crisp dry clock ticks on each ~1 Hz crest
        if (!s.isPreview && ctx.audio) {
          ctx.audio.param("wind", 0.0);
          ctx.audio.param("water", 0.0);
          ctx.audio.param("hum", 0.0);
          ctx.audio.param("tension", 0.0);
          const tickIdx = Math.floor(cursorSmooth * 5.0 - 0.25);
          if (p1 > 0.22 && p2 < 0.05 && tickIdx >= 0 && tickIdx < 5 && tickIdx !== lastTickIdx) {
            lastTickIdx = tickIdx;
            ctx.sfx("tick", { gain: 0.28 });
          } else if (p1 < 0.15) {
            lastTickIdx = -1;
          }
        }

        // Stagger overlay HUD fade cleanly outside leaf-turn-peel & axis-cut midpoints (zero sliced or overlapping headlines)
        const ioFade = smoothRange(0.64, 0.92, s.enter ?? 1) * (1.0 - smoothRange(0.05, 0.30, s.exit || 0));

        // Strict single active centered editorial headline group per beat
        const b0In = smoothRange(0.0, 0.62, p0);
        const b0Out = smoothRange(0.0, 0.38, p1);
        tB0Kicker.alpha = ioFade;
        tB0Head.alpha = ioFade;
        tB0Sub.alpha = ioFade;
        tB0Kicker.show(smoothRange(0.0, 0.68, b0In), { q: b0Out, style: "fade", by: "word", stagger: 0.16, easeIn: ease.out3, easeOut: ease.in3 });
        tB0Head.show(b0In, { q: b0Out, style: "rise", by: "word", stagger: 0.24, easeIn: ease.out4, easeOut: ease.in3 });
        tB0Sub.show(smoothRange(0.20, 0.88, b0In), { q: smoothRange(0.0, 0.72, b0Out), style: "fade", by: "word", stagger: 0.12, easeIn: ease.out3, easeOut: ease.in3 });
        setBlk(tB0Cite, smoothRange(0.22, 0.76, p0) * (1 - b0Out) * 0.86 * ioFade);

        const b1In = smoothRange(0.18, 0.74, p1);
        const b1Out = smoothRange(0.0, 0.38, p2);
        tB1Head.alpha = ioFade;
        tB1Sub.alpha = ioFade;
        tB1Head.show(b1In, { q: b1Out, style: "rise", by: "word", stagger: 0.22, easeIn: ease.out4, easeOut: ease.in3 });
        tB1Sub.show(smoothRange(0.18, 0.86, b1In), { q: smoothRange(0.0, 0.72, b1Out), style: "fade", by: "word", stagger: 0.12, easeIn: ease.out3, easeOut: ease.in3 });
        setBlk(tB1Scope, smoothRange(0.28, 0.80, p1) * (1 - b1Out) * 0.86 * ioFade);

        const b2In = smoothRange(0.22, 0.78, p2);
        tB2Head.alpha = ioFade;
        tB2Sub.alpha = ioFade;
        tB2Head.show(b2In, { q: 0, style: "rise", by: "word", stagger: 0.26, easeIn: ease.out4 });
        // Optical kerning compensation pulling "mismatch" slightly closer to Newsreader's wide "×" side-bearing
        const b2KernBase = tB2Head._fn;
        if (b2KernBase && tB2Head.mesh.visible) {
          tB2Head.animate((g, out, blk) => {
            b2KernBase(g, out, blk);
            if (g.word >= 1) out.dx -= 13;
            else if (g.ch === "×") out.dx -= 2;
            out.dx += 6;
          });
        }
        tB2Sub.show(smoothRange(0.24, 0.90, b2In), { q: 0, style: "fade", by: "word", stagger: 0.16, easeIn: ease.out3 });

        // Track labels invert crisp foreground ink right as Beat 2's dark obsidian left specimen spine wipes past them
        const tracksVis = smoothRange(0.22, 0.68, uSplit.value);
        const panelBot = lerp(288, 866, smoothRange(0.0, 0.68, uVerdict.value));
        const fastInv = smoothRange(448, 468, panelBot);
        const slowInv = smoothRange(760, 780, panelBot);
        tmpRgb[0] = lerp(fastLightRgb[0], fastDarkRgb[0], fastInv);
        tmpRgb[1] = lerp(fastLightRgb[1], fastDarkRgb[1], fastInv);
        tmpRgb[2] = lerp(fastLightRgb[2], fastDarkRgb[2], fastInv);
        setBlk(tTrackFast, tracksVis * 0.96 * ioFade, tmpRgb);

        tmpRgb[0] = lerp(slowLightRgb[0], slowDarkRgb[0], slowInv);
        tmpRgb[1] = lerp(slowLightRgb[1], slowDarkRgb[1], slowInv);
        tmpRgb[2] = lerp(slowLightRgb[2], slowDarkRgb[2], slowInv);
        setBlk(tTrackSlow, tracksVis * 0.96 * ioFade, tmpRgb);

        const subTagVis = tracksVis * (1 - smoothRange(0.0, 0.34, p2)) * 0.84 * ioFade;
        setBlk(tFastName, subTagVis);
        setBlk(tSlowName, subTagVis);

        for (let i = 0; i < secTicks.length; i++) {
          const tv = smoothRange(i * 0.10, i * 0.10 + 0.30, uSplit.value * 0.8 + p1 * 0.35);
          setBlk(secTicks[i], tv * 0.86 * ioFade);
        }

        const barRev = smoothRange(0.05, 0.72, uVerdict.value);
        for (let i = 0; i < colNums.length; i++) {
          const cv = smoothRange(i * 0.11 + 0.22, i * 0.11 + 0.44, barRev);
          setBlk(colNums[i], cv * 0.96 * ioFade);
        }
        setBlk(tSingleRatio, smoothRange(0.46, 0.88, barRev) * 0.96 * ioFade);
        setBlk(tModel, smoothRange(0.10, 0.62, p0) * 0.88 * ioFade);
      },

      render(out, s) {
        errataPass.u.uTime.value = s.t;
        errataPass.render(out);
        ov.render(out);
      },

      pointer(kind, px, py, s) {
        if ((s?.beat ?? 0) < 1) return;
        const inZone = px >= STRIP_X0 - 24 && px <= STRIP_X1 + 24 && py >= 288 && py <= 876;
        if (kind === "down" && inZone) {
          scrubbing = true;
          scrubU = clamp((px - STRIP_X0) / STRIP_W, 0.02, 1.0);
        } else if (kind === "move" && scrubbing) {
          scrubU = clamp((px - STRIP_X0) / STRIP_W, 0.02, 1.0);
        } else if (kind === "up") {
          scrubbing = false;
        }
      },

      resize() {},

      dispose() {
        errataPass.dispose();
        for (const t of allTexts) t.dispose?.();
      },
    };
  },
};
