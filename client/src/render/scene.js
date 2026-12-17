// scene.js owns the renderer, the fixed three-quarter camera, the lights and
// the theme (05-client.md 5.6, art bible "Light" and "Readability"). A theme
// is one object from design/tokens.json; applying it changes the mood only.

import * as THREE from "three";
import { pixelLadder, shareDepthMaterials } from "./perf.js";
import { Director } from "./camera.js";

// Scratch for the camera's moments: no allocation per frame.
const _aim = new THREE.Vector3();
const _seen = new THREE.Vector3();

/** World position of a board point given in squares (x right, y down). */
export function boardToWorld(W, H, x, y, out = new THREE.Vector3()) {
  return out.set(x - (W - 1) / 2, 0, y - (H - 1) / 2);
}

export class Stage {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} L rules layout
   * @param {object} tokens design tokens
   */
  constructor(canvas, L, tokens) {
    this.L = L;
    this.tokens = tokens;
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    // three r187 removed PCFSoftShadowMap (it warned and fell back to PCF).
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.5, 80);
    this.look = new THREE.Vector3(0, 0, 0.55);
    // Push-ins and shake on the run's big beats (render/camera.js). The
    // player's gnome position, when set, is kept in the frame.
    this.director = new Director(L);
    this.player = null;
    this.cameraMoved = false;
    // A held camera for this frame only (the camp hub and its move down,
    // render/camp.js): set before render(), used once, then let go.
    this.hold = false;
    this.holdPos = new THREE.Vector3();
    this.holdLook = new THREE.Vector3();
    this.quality = "high";
    this.maxPixelRatio = 2;
    // Dynamic resolution (render/perf.js): steps taken down the pixel
    // ladder on a slow device, then whether the shadow map was halved.
    this.pixelStep = 0;
    this.shadowHalved = false;
    this.grade = null; // theme grade, applied by applyGrade()
    this.gradeMode = ""; // "full" | "reduced" | "off", for resize checks

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 1);
    this.key = new THREE.DirectionalLight(0xffffff, 2);
    this.key.castShadow = true;
    const sh = this.key.shadow;
    sh.mapSize.set(1024, 1024); // the board is 13x11 squares; 2048 bought nothing visible (S3-21)
    sh.camera.left = -8;
    sh.camera.right = 8;
    sh.camera.top = 7;
    sh.camera.bottom = -7;
    sh.camera.near = 1;
    sh.camera.far = 40;
    sh.bias = -0.0004;
    sh.normalBias = 0.02;
    sh.radius = 3;
    this.scene.add(this.hemi, this.key, this.key.target);
    this.scene.fog = new THREE.FogExp2(0x000000, 0.03);
    this.fogDensity = 0.03; // theme density at the reference camera distance
    this.camDist = 0;
    this.refDist = 0;

    this.resize = this.resize.bind(this);
    this.resize();
  }

  /** Applies a theme by name; colours, light, fog and grade only. */
  applyTheme(name) {
    const th = this.tokens.themes[name] ?? this.tokens.themes.lanternGalleries;
    this.theme = th;
    this.themeName = name;
    this.renderer.toneMapping = th.toneMap === "ACES" ? THREE.ACESFilmicToneMapping : THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = th.exposure;
    this.hemi.color.set(th.fill.sky);
    this.hemi.groundColor.set(th.fill.ground);
    this.hemi.intensity = th.fill.strength * 1.6;
    this.key.color.set(th.keyLight.color);
    this.key.intensity = th.keyLight.strength;
    const a = THREE.MathUtils.degToRad(th.keyLight.angleDeg);
    // Light from above and a little behind-left, so shadows fall toward the
    // camera-right and never hide a gnome behind a pillar.
    this.key.position.set(-Math.cos(a) * 9, Math.sin(a) * 14, -Math.cos(a) * 6);
    this.key.target.position.set(0, 0, 0);
    this.scene.fog.color.set(th.fog.color);
    this.fogDensity = th.fog.density;
    this.applyFog();
    if (this.scene.background?.isColor) this.scene.background.set(th.fog.color);
    else this.scene.background = new THREE.Color(th.fog.color);
    this.grade = th.grade;
    this.applyGrade();
  }

  /**
   * The grade is a CSS filter on the whole canvas, so it costs a full-screen
   * composite pass every frame (S3-21). High quality on a desktop gets the
   * full grade; a phone-sized or coarse-pointer screen gets contrast and
   * saturation only (sepia/hue-rotate are the expensive, least visible
   * parts); Low quality gets none. It never touches colours the rules see.
   */
  applyGrade() {
    const g = this.grade;
    if (!g) return;
    const small = (this.canvas.clientWidth || innerWidth) <= 820;
    const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    const mode = this.quality === "low" ? "off" : small || coarse ? "reduced" : "full";
    this.gradeMode = mode;
    if (mode === "off") {
      this.canvas.style.filter = "none";
    } else if (mode === "reduced") {
      this.canvas.style.filter = `contrast(${g.contrast}) saturate(${g.saturation})`;
    } else {
      const sepia = Math.max(0, g.warmth) * 1.2;
      const hue = g.warmth < 0 ? Math.round(g.warmth * 60) : 0;
      this.canvas.style.filter = `contrast(${g.contrast}) saturate(${g.saturation}) sepia(${sepia.toFixed(3)}) hue-rotate(${hue}deg)`;
    }
  }

  /** Places the camera so the whole board, ring wall included, is always in view. */
  resize() {
    const w = this.canvas.clientWidth || innerWidth;
    const h = this.canvas.clientHeight || innerHeight;
    // Crossing the phone/desktop line changes the grade and the caps.
    const mode = this.quality === "low" ? "off" : w <= 820 ? "reduced" : "full";
    if (this.grade && mode !== this.gradeMode) this.applyGrade();
    const wantCap = this.quality === "low" ? 1 : w <= 820 ? 1.5 : 2;
    if (wantCap !== this.maxPixelRatio) this.setQuality(this.quality, true);
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // Fit the board's half-width (plus margin) horizontally and its depth
    // vertically for this field of view, then take the farther of the two.
    const vfov = THREE.MathUtils.degToRad(this.camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const halfW = this.L.W / 2 + 0.6;
    const halfD = this.L.H / 2 + 0.9;
    const dW = halfW / Math.tan(hfov / 2);
    const dD = (halfD / Math.tan(vfov / 2)) * 1.1;
    const dist = Math.max(dW, dD);
    this.camDist = dist;
    this.refDist = dD;
    this.applyFog();
    // Three-quarter view, steep enough that a gnome in the top row reads
    // over the pillar in front of it and the bottom row over the cut-down
    // front wall (board.js); at 57 the edge rows hid behind both.
    const tilt = THREE.MathUtils.degToRad(60);
    this.camPos = new THREE.Vector3(0, Math.sin(tilt) * dist, Math.cos(tilt) * dist + this.look.z);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.look);
    this.camera.updateProjectionMatrix();
  }

  /**
   * Fog density scaled by camera pullback. A narrow (portrait) screen pulls
   * the camera far back to fit the board's width; unscaled FogExp2 then fogs
   * the whole mine to the fog colour (black in portrait, fine in landscape).
   * Scaling density by refDist/dist keeps the fog factor at the board the
   * same at any aspect, so themes read as tuned in landscape everywhere.
   */
  applyFog() {
    if (!this.camDist || !this.refDist) return;
    this.scene.fog.density = this.fogDensity * (this.refDist / this.camDist);
  }

  /**
   * "high": shadows, the theme grade, and up to 2x pixels on a desktop
   * (1.5x on a phone-sized screen, where 2x is mostly heat). "low": no
   * shadows, no grade, 1x pixels, for older phones. Looks only; the board
   * reads the same (S3-21).
   */
  setQuality(q, fromResize = false) {
    this.quality = q === "low" ? "low" : "high";
    const high = this.quality === "high";
    const small = (this.canvas.clientWidth || innerWidth) <= 820;
    this.maxPixelRatio = high ? (small ? 1.5 : 2) : 1;
    if (!fromResize) {
      // A choice made in Settings starts dynamic resolution afresh.
      this.pixelStep = 0;
      this.shadowHalved = false;
    }
    const shadowSize = (small ? 1024 : 2048) / (this.shadowHalved ? 2 : 1);
    if (high && this.key.shadow.mapSize.x !== shadowSize) {
      this.key.shadow.mapSize.set(shadowSize, shadowSize);
      this.key.shadow.map?.dispose();
      this.key.shadow.map = null; // rebuilt at the new size on next render
    }
    if (this.renderer.shadowMap.enabled !== high) {
      this.renderer.shadowMap.enabled = high;
      this.key.castShadow = high;
      // Materials compiled with or without shadows must be rebuilt.
      this.scene.traverse((o) => {
        const m = o.material;
        if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
        else if (m) m.needsUpdate = true;
      });
    }
    this.applyGrade();
    this.resize();
  }

  /** The pixel ratio drawn at now: the screen's, capped, less any steps down. */
  pixelRatio() {
    const ladder = pixelLadder(globalThis.devicePixelRatio || 1, this.maxPixelRatio);
    return ladder[Math.min(this.pixelStep, ladder.length - 1)];
  }

  /**
   * Dynamic resolution's one step down, for a device that cannot hold the
   * frame rate: fewer pixels first (each step cuts the shading work by a
   * quarter or more), then a half-size shadow map. Depth, light and shadows
   * stay. Returns false when there is nothing left to give up.
   */
  stepDown() {
    const ladder = pixelLadder(globalThis.devicePixelRatio || 1, this.maxPixelRatio);
    if (this.pixelStep < ladder.length - 1) {
      this.pixelStep++;
      this.resize();
      return true;
    }
    if (!this.shadowHalved && this.renderer.shadowMap.enabled && this.key.shadow.mapSize.x > 512) {
      this.shadowHalved = true;
      this.setQuality(this.quality, true);
      return true;
    }
    return false;
  }

  /**
   * Shader warm-up. three.js builds a material's shader the first time it
   * draws it, and a build stalls that frame (hundreds of ms on a slow GPU).
   * Things that are hidden until play needs them, like the knocked-silly
   * stars, would otherwise stall mid-run, at the busiest moment. This builds
   * every material in the scene now, hidden ones too, without waiting where
   * the browser can build shaders in parallel (KHR_parallel_shader_compile).
   */
  warm() {
    shareDepthMaterials(this.scene); // the shadow pass, too (render/perf.js)
    try {
      // When the shaders are built, read each program's uniforms once: that
      // is where a browser that builds lazily finally waits for the link,
      // so it waits now, between draws, and not on the frame that first
      // shows a knocked-silly gnome.
      const touch = () => {
        for (const p of this.renderer.info.programs ?? []) p.getUniforms?.();
      };
      this.renderer.compileAsync?.(this.scene, this.camera)?.then(touch, () => {});
    } catch (e) {
      console.warn("redknock: shader warm-up skipped", e);
    }
  }

  /** What the frame costs to draw, for perf checks (07-testing.md). */
  costs() {
    const i = this.renderer.info;
    const sh = this.key.shadow.mapSize.x;
    return {
      calls: i.render.calls,
      triangles: i.render.triangles,
      geometries: i.memory.geometries,
      textures: i.memory.textures,
      programs: i.programs?.length ?? 0,
      pixelRatio: this.renderer.getPixelRatio(),
      pixels: this.renderer.domElement.width * this.renderer.domElement.height,
      shadowMap: this.renderer.shadowMap.enabled ? sh : 0,
    };
  }

  /** Reduced motion or "Reduce flashes and shake": the camera stays put. */
  get reduceMotion() {
    return this.director.reduced;
  }
  set reduceMotion(on) {
    this.director.setReduced(on);
  }

  /** A camera shake, e.g. on a knock (0 to 0.25, as the old shake took). */
  kick(amount) {
    this.director.shake(amount * 4);
  }

  /**
   * Places the camera for a moment: closer along its own line of sight,
   * aimed a little toward what happened, plus shake. It never turns, so up
   * on screen stays up. If the push-in would put the player's own gnome
   * near the edge (or under the HUD), it is halved until it does not.
   */
  frameCamera(d) {
    const cam = this.camera;
    const base = this.look;
    for (let f = 1; ; f *= 0.5) {
      const aim = d.aim * f;
      const zoom = d.zoom * f;
      _aim.set(base.x + (d.focus.x - base.x) * aim, base.y, base.z + (d.focus.z - base.z) * aim);
      cam.position.copy(this.camPos).sub(base).multiplyScalar(1 - zoom).add(_aim);
      cam.position.x += d.shakeX;
      cam.position.y += d.shakeY;
      cam.position.z += d.shakeZ;
      _aim.x += d.shakeX * 0.4;
      _aim.z += d.shakeZ * 0.4;
      cam.lookAt(_aim);
      if (!this.player || f < 0.1 || (d.zoom < 1e-4 && d.aim < 1e-4)) break;
      cam.updateMatrixWorld();
      _seen.copy(this.player);
      _seen.y = 0.5;
      _seen.project(cam);
      if (Math.abs(_seen.x) < 0.8 && _seen.y > -0.82 && _seen.y < 0.72) break;
    }
  }

  render(dt) {
    const d = this.director;
    d.update(dt);
    if (this.hold) {
      this.hold = false;
      this.camera.position.copy(this.holdPos);
      this.camera.lookAt(this.holdLook);
      this.cameraMoved = true;
    } else if (d.active) {
      this.frameCamera(d);
      this.cameraMoved = true;
    } else if (this.cameraMoved) {
      this.cameraMoved = false;
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.look);
    }
    this.renderer.render(this.scene, this.camera);
  }
}
