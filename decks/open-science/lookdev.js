import * as THREE from "three";

/**
 * Shared Lookdev Tokens, Procedural Helpers & Kinetic Typography Styles for `open-science`
 */

export const PALETTE = {
  // Immersion Darkfield Chambers (Scenes 01-04)
  darkBg: "#050d11",
  darkDeep: "#020608",
  darkInk: "#eef5f3",
  darkMuted: "#87a3a8",
  fluor: "#38dfc6",
  amber: "#eca142",

  // Sunlit Archival Vellum Plates (Scenes 05-06)
  vellum: "#f3eee4",
  vellumWarm: "#e6dfd0",
  ink: "#151c20",
  inkMuted: "#546067",
  carmine: "#c84b31",
  teal: "#147972",
};

/**
 * Optical rack-focus per-glyph arrival (`TextBlock.show` style fn).
 */
export function opticalFocus(g, out, { tin, ei, eo }) {
  const defocus = Math.pow(1 - ei, 1.5) + eo * 1.1;
  out.blur = defocus * g.size * 0.24;
  out.dy = (1 - ei) * g.size * 0.2 - eo * g.size * 0.16;
  out.scale = 1 + (1 - ei) * 0.04;
  out.alpha = Math.min(1, tin * 1.85) * (1 - eo);
}

/**
 * Crisp micrometer vernier step-in for coordinate callouts.
 */
export function vernierSnap(g, out, { tin, ei, eo, idx }) {
  const sign = idx % 2 === 0 ? 1 : -1;
  out.dx = (1 - ei) * 12 - eo * 10;
  out.dy = (1 - ei) * 3.5 * sign;
  out.blur = (1 - ei) * 2.8;
  out.alpha = (tin > 0.02 ? Math.min(1, tin * 2.4) : 0) * (1 - eo);
}

/**
 * Build a graceful sculpted multi-part scholar / astronomer silhouette (`THREE.Group`, ground at y=0).
 * Replaces blocky rectangular placeholders with lathe-turned draped coat, shoulders, head, shoes & gesturing arm.
 */
export function createScholarFigure(mat, disposables, { height = 1.68, gazePitch = -0.22, armRaise = 0.0 } = {}) {
  const track = (g) => {
    if (disposables) disposables.push(g);
    return g;
  };
  const group = new THREE.Group();
  const s = height / 1.72;

  // Tailored long academic overcoat turned smoothly via LatheGeometry (slightly elliptical X/Z)
  const pts = [
    [0.19, 0.24],
    [0.175, 0.44],
    [0.148, 0.70],
    [0.132, 0.94],
    [0.155, 1.15],
    [0.195, 1.32],
    [0.155, 1.39],
    [0.072, 1.425],
    [0.056, 1.465],
  ].map(([r, y]) => new THREE.Vector2(r * s, y * s));
  const coatGeo = track(new THREE.LatheGeometry(pts, 20));
  coatGeo.scale(1.08, 1.0, 0.64);
  const coat = new THREE.Mesh(coatGeo, mat);
  group.add(coat);

  // Tapered trousers / boots grounded cleanly at y = 0
  const legGeo = track(new THREE.CylinderGeometry(0.056 * s, 0.044 * s, 0.30 * s, 12));
  const legL = new THREE.Mesh(legGeo, mat);
  legL.position.set(-0.072 * s, 0.15 * s, 0.02 * s);
  const legR = new THREE.Mesh(legGeo, mat);
  legR.position.set(0.072 * s, 0.15 * s, -0.02 * s);
  group.add(legL, legR);

  // Draped collar / shoulder capelet rim for crisp backlit silhouette readability
  const shawlGeo = track(new THREE.SphereGeometry(0.215 * s, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.48));
  shawlGeo.scale(1.06, 0.46, 0.68);
  const shawl = new THREE.Mesh(shawlGeo, mat);
  shawl.position.set(0, 1.30 * s, 0);
  group.add(shawl);

  // Subtle neck & sculpted gazing head
  const headGeo = track(new THREE.SphereGeometry(0.104 * s, 18, 14));
  headGeo.scale(0.90, 1.12, 0.96);
  const head = new THREE.Mesh(headGeo, mat);
  head.position.set(0, 1.565 * s, gazePitch * 0.06 * s);
  head.rotation.x = gazePitch;
  group.add(head);

  // Optional gracefully angled gesturing arm observing the apparatus above
  if (armRaise > 0.05) {
    const armGeo = track(new THREE.CapsuleGeometry(0.042 * s, 0.44 * s, 6, 10));
    const arm = new THREE.Mesh(armGeo, mat);
    arm.position.set(0.22 * s, (1.22 + armRaise * 0.22) * s, -0.14 * armRaise * s);
    arm.rotation.set(-0.95 * armRaise, 0, -0.32);
    group.add(arm);
  }
  return group;
}
