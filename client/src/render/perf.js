// perf.js keeps the drawing cheap without changing how it looks (05-client.md
// 5.7, budgets). Three small tools, all drawing-only:
//
// - settleInstanceColours: three.js picks a shader by whether an instanced
//   mesh carries per-instance colours. Two instanced meshes that share one
//   material but disagree make it rebuild the program choice on every draw,
//   every frame (strings joined, objects made, a program switched). Giving
//   the plain ones a white colour per instance draws exactly the same.
// - trimShadowCasters: a caster wholly outside the key light's shadow box
//   writes nothing into the shadow map, yet three still draws it into the
//   map each frame (an instanced mesh is tested as one sphere around all its
//   instances). Turning those off changes no pixel.
// - shareDepthMaterials: three.js draws every shadow caster with one shared
//   depth material, so its shader is re-picked whenever the next caster
//   differs (instanced or not, coloured or not, skinned, textured): dozens
//   of times a frame. One depth material per kind of caster draws the same
//   depth with no re-picks.
// - PixelGovernor: dynamic resolution. On a device that cannot hold the frame
//   rate, the stage steps the pixel ratio down (2 → 1.5 → 1.25 → 1), then
//   halves the shadow map; depth, light and shadows all stay. It never steps
//   up during a session, because a screen's refresh rate hides how much
//   headroom is left.

import * as THREE from "three";

const meshesOf = (root) => {
  const out = [];
  root.traverse((o) => {
    if (o.isMesh) out.push(o);
  });
  return out;
};

/**
 * Makes every instanced mesh that shares a material with a coloured one
 * coloured too (white, so it looks the same). Returns how many it changed.
 * @param {THREE.Object3D} root
 */
export function settleInstanceColours(root) {
  const byMat = new Map();
  for (const o of meshesOf(root)) {
    if (!o.isInstancedMesh) continue;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!byMat.has(m)) byMat.set(m, []);
      byMat.get(m).push(o);
    }
  }
  let changed = 0;
  for (const list of byMat.values()) {
    if (!list.some((o) => o.instanceColor) || list.every((o) => o.instanceColor)) continue;
    for (const o of list) {
      if (o.instanceColor) continue;
      const n = o.instanceMatrix.count;
      o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
      changed++;
    }
  }
  return changed;
}

const depthKinds = new Map();

/**
 * Gives every shadow caster a depth material shared only with casters of the
 * same kind, so the shadow pass never re-picks a shader. Same depth, same
 * shadows. Returns how many casters it set.
 * @param {THREE.Object3D} root
 */
export function shareDepthMaterials(root) {
  let set = 0;
  for (const o of meshesOf(root)) {
    if (!o.castShadow || Array.isArray(o.material) || !o.material) continue;
    const m = o.material;
    const morph = o.geometry.morphAttributes;
    const key = [
      o.isInstancedMesh ? 1 : 0,
      o.isInstancedMesh && o.instanceColor ? 1 : 0,
      o.isSkinnedMesh ? 1 : 0,
      m.map ? 1 : 0,
      m.alphaMap ? 1 : 0,
      m.side,
      m.shadowSide ?? "-",
      (morph.position?.length ?? 0) + ":" + (morph.normal?.length ?? 0) + ":" + (morph.color?.length ?? 0),
      o.geometry.attributes.color ? (o.geometry.attributes.color.itemSize === 4 ? 4 : 3) : 0,
    ].join(",");
    let d = depthKinds.get(key);
    if (!d) {
      d = new THREE.MeshDepthMaterial();
      depthKinds.set(key, d);
    }
    if (o.customDepthMaterial !== d) {
      o.customDepthMaterial = d;
      set++;
    }
  }
  return set;
}

const _frustum = new THREE.Frustum();
const _vp = new THREE.Matrix4();
const _m = new THREE.Matrix4();
const _sphere = new THREE.Sphere();

/**
 * Stops static meshes that cannot reach the shadow map from being drawn into
 * it. Only for parts that do not move after they are built (the cave, the
 * ring wall, the scenery); call it again after a rebuild. Returns how many
 * meshes it turned off.
 * @param {THREE.Object3D} root static parts, already placed
 * @param {THREE.DirectionalLight} light the shadow-casting light
 * @param {number} [margin] squares of slack around each part
 */
export function trimShadowCasters(root, light, margin = 0.5) {
  root.updateMatrixWorld(true);
  light.updateMatrixWorld(true);
  light.target.updateMatrixWorld(true);
  light.shadow.updateMatrices(light);
  const cam = light.shadow.camera;
  _vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  _frustum.setFromProjectionMatrix(_vp);
  let off = 0;
  for (const o of meshesOf(root)) {
    if (!o.castShadow || o.isSkinnedMesh) continue;
    const g = o.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    let reaches = false;
    if (o.isInstancedMesh) {
      for (let i = 0; i < o.count && !reaches; i++) {
        o.getMatrixAt(i, _m);
        _m.premultiply(o.matrixWorld);
        _sphere.copy(g.boundingSphere).applyMatrix4(_m);
        _sphere.radius += margin;
        reaches = _frustum.intersectsSphere(_sphere);
      }
    } else {
      _sphere.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
      _sphere.radius += margin;
      reaches = _frustum.intersectsSphere(_sphere);
    }
    if (!reaches) {
      o.castShadow = false;
      off++;
    }
  }
  return off;
}

/** Pixel ratios to step down through, highest first. */
export const PIXEL_STEPS = [2, 1.5, 1.25, 1];

/**
 * The pixel ratios a screen may use, from its best down to 1: its own ratio
 * capped by quality first, then every lower step.
 * @param {number} device window.devicePixelRatio
 * @param {number} cap the quality preset's cap
 */
export function pixelLadder(device, cap) {
  const top = Math.min(device || 1, cap);
  return [top, ...PIXEL_STEPS.filter((s) => s < top - 1e-6)];
}

/**
 * Dynamic resolution's judge: fed the time between drawn frames of play, it
 * says when the device is too slow. A window of frames is judged by its
 * median, so one hitch (a rebuild, a garbage collection) never costs
 * resolution. What to give up is the stage's choice (Stage.stepDown).
 */
export class PixelGovernor {
  /**
   * @param {object} [o]
   * @param {number} [o.targetMs] a median slower than this is too slow; 22 ms is about 45 fps
   * @param {number} [o.window] frames per judgement
   * @param {number} [o.settle] frames ignored after a start or a step
   */
  constructor({ targetMs = 22, window = 90, settle = 30 } = {}) {
    this.targetMs = targetMs;
    this.size = window;
    this.settleFrames = settle;
    this.buf = new Float32Array(window);
    this.sorted = new Float32Array(window);
    this.n = 0;
    this.skip = settle;
    this.done = false; // nothing left to give up
  }
  /** Start judging afresh (a new run, a resize, a step down). */
  reset() {
    this.n = 0;
    this.skip = this.settleFrames;
  }
  /**
   * One drawn frame of play.
   * @param {number} dtMs time since the frame before
   * @returns {boolean} true when the last window was too slow
   */
  frame(dtMs) {
    if (this.done) return false;
    if (this.skip > 0) {
      this.skip--;
      return false;
    }
    if (!(dtMs > 0) || dtMs > 250) return false; // a stall or a sleeping tab says nothing
    this.buf[this.n++] = dtMs;
    if (this.n < this.size) return false;
    this.n = 0;
    this.sorted.set(this.buf);
    this.sorted.sort();
    if (this.sorted[this.size >> 1] <= this.targetMs) return false;
    this.skip = this.settleFrames;
    return true;
  }
}
