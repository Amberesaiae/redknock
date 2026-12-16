// scene.js owns the renderer, the fixed three-quarter camera, the lights and
// the theme (05-client.md 5.6, art bible "Light" and "Readability"). A theme
// is one object from design/tokens.json; applying it changes the mood only.

import * as THREE from "three";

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
    this.shake = 0;
    this.reduceMotion = false;
    this.quality = "high";
    this.maxPixelRatio = 2;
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
    if (wantCap !== this.maxPixelRatio) this.setQuality(this.quality);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.maxPixelRatio));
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
  setQuality(q) {
    this.quality = q === "low" ? "low" : "high";
    const high = this.quality === "high";
    const small = (this.canvas.clientWidth || innerWidth) <= 820;
    this.maxPixelRatio = high ? (small ? 1.5 : 2) : 1;
    const shadowSize = small ? 1024 : 2048;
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

  /** A small camera shake, e.g. on a knock; off when motion is reduced. */
  kick(amount) {
    if (!this.reduceMotion) this.shake = Math.min(this.shake + amount, 0.25);
  }

  render(dt) {
    if (this.shake > 0.0005) {
      const s = this.shake;
      this.camera.position.set(this.camPos.x + (Math.random() - 0.5) * s, this.camPos.y + (Math.random() - 0.5) * s * 0.5, this.camPos.z + (Math.random() - 0.5) * s);
      this.camera.lookAt(this.look);
      this.shake *= Math.exp(-dt * 9);
    } else if (this.shake !== 0) {
      this.shake = 0;
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.look);
    }
    this.renderer.render(this.scene, this.camera);
  }
}
