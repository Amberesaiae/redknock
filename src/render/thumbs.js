// thumbs.js renders small pictures of the game's own 3D models, once, when
// the page opens: a head-and-shoulders portrait of each Knocker from its
// glTF model for the picker, and the knock charge and the three kit for the
// HUD, the title and the tab icon. One shared offscreen renderer is used and
// then released. Looks only; it never touches the rules.

import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { loadModel } from "./gnomes.js";
import { glowTexture, kitShapes, knockCharge, surfaceTexture } from "./shapes.js";

/** A studio for one picture at a time: warm key, cool rim, soft fill. */
function studio(size) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xffe2b8, 3.2);
  key.position.set(-2, 3, 3);
  const rim = new THREE.DirectionalLight(0xa9c8ff, 2.4);
  rim.position.set(2.5, 1.5, -2.5);
  const fill = new THREE.HemisphereLight(0xfff1dc, 0x3a2e24, 1.1);
  scene.add(key, rim, fill);
  const camera = new THREE.PerspectiveCamera(24, 1, 0.01, 50);
  return { canvas, renderer, scene, camera };
}

/** Frames an object so its box (or part of it) fills the picture. */
function frame(camera, box, { yaw = 0.45, pitch = 0.18, fill = 0.92, target } = {}) {
  const size = box.getSize(new THREE.Vector3());
  const centre = target ?? box.getCenter(new THREE.Vector3());
  const r = Math.max(size.x, size.y, size.z) * 0.5;
  const dist = r / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / fill;
  camera.position.set(centre.x + Math.sin(yaw) * Math.cos(pitch) * dist, centre.y + Math.sin(pitch) * dist, centre.z + Math.cos(yaw) * Math.cos(pitch) * dist);
  camera.lookAt(centre);
  camera.updateProjectionMatrix();
}

function shot(st, obj) {
  st.scene.add(obj);
  st.renderer.render(st.scene, st.camera);
  const url = st.canvas.toDataURL("image/png");
  st.scene.remove(obj);
  return url;
}

/** The kit and the charge as small pictures: {charge, satchel, horn, boots}. */
export function renderIcons(tokens, size = 96) {
  const st = studio(size);
  const core = tokens.core;
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
  const paperTex = surfaceTexture("paper", 23);
  const out = {};

  // The charge: paper sticks, red bands, a fuse with a live spark.
  const ch = knockCharge();
  const charge = new THREE.Group();
  charge.add(
    new THREE.Mesh(ch.paper, std(core.charge.paper, { map: paperTex, bumpMap: paperTex, bumpScale: 1.2, roughness: 0.82 })),
    new THREE.Mesh(ch.bands, std(core.charge.band, { roughness: 0.45, side: THREE.DoubleSide })),
    new THREE.Mesh(ch.fuse, std(core.charge.fuse, { roughness: 0.9 })),
  );
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffd27a, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  spark.position.copy(ch.sparkAt);
  spark.scale.setScalar(0.24);
  const core1 = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff1c8, toneMapped: false }));
  core1.position.copy(ch.sparkAt);
  charge.add(spark, core1);
  charge.rotation.set(0.2, -0.5, 0.18);
  frame(st.camera, new THREE.Box3().setFromObject(charge), { yaw: 0.2, pitch: 0.35, fill: 0.98 });
  out.charge = shot(st, charge);

  const kit = kitShapes();
  const brass = std(core.kit.brass, { metalness: 0.9, roughness: 0.32 });
  const iron = std(0x8a8580, { metalness: 0.92, roughness: 0.38 });
  const parts = {
    satchel: [[kit.satchel, std(core.kit.satchel, { map: paperTex, bumpMap: paperTex, bumpScale: 1.4, roughness: 0.7 })], [kit.satchelTrim, brass]],
    horn: [[kit.horn, std(core.kit.horn, { roughness: 0.45 })], [kit.hornTrim, brass]],
    boots: [[kit.boots, std(core.kit.boots, { roughness: 0.62, metalness: 0.1 })], [kit.bootsTrim, iron]],
  };
  for (const [name, list] of Object.entries(parts)) {
    const g = new THREE.Group();
    for (const [geo, mat] of list) g.add(new THREE.Mesh(geo, mat));
    g.rotation.y = name === "horn" ? 0.4 : -0.5;
    frame(st.camera, new THREE.Box3().setFromObject(g), { yaw: 0.25, pitch: 0.4, fill: 0.98 });
    out[name] = shot(st, g);
  }
  st.renderer.dispose();
  st.renderer.forceContextLoss();
  return out;
}

/**
 * Head-and-shoulders portraits from each Knocker's own model, smiling.
 * Calls onEach(id, url) as each one is ready; resolves when all are done.
 */
export async function renderPortraits(base, cast, onEach, size = 160) {
  const st = studio(size);
  try {
    for (const who of cast) {
      const src = await loadModel(base, who.id);
      if (!src) continue;
      const m = cloneSkinned(src);
      m.traverse((o) => {
        const dict = o.morphTargetDictionary;
        if (dict && o.morphTargetInfluences) {
          if ("smile" in dict) o.morphTargetInfluences[dict.smile] = 0.7;
          if ("raised" in dict) o.morphTargetInfluences[dict.raised] = 0.3;
        }
      });
      m.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(m);
      const s = box.getSize(new THREE.Vector3());
      // The upper part of the gnome: hat, face, beard and shoulders.
      const head = new THREE.Box3(new THREE.Vector3(box.min.x, box.min.y + s.y * 0.42, box.min.z), box.max.clone());
      const target = head.getCenter(new THREE.Vector3());
      target.y -= s.y * 0.03;
      frame(st.camera, head, { yaw: 0.32, pitch: 0.08, fill: 1.05, target });
      onEach(who.id, shot(st, m));
    }
  } finally {
    st.renderer.dispose();
    st.renderer.forceContextLoss();
  }
}

/**
 * The Ember Heart for the story's opening (docs/lore.md): a faceted stone of
 * emberstone with a few shards round it, once warm and once gone cold.
 * Returns {warm, cold} picture URLs.
 */
export function renderHeart(size = 320) {
  const st = studio(size);
  const out = {};
  try {
    for (const [name, look] of Object.entries({
      warm: { color: 0xc8402a, emissive: 0xff5a1f, glow: 1.35, halo: 0xff8a3a, rough: 0.32 },
      cold: { color: 0x4b5664, emissive: 0x1a2a3a, glow: 0.25, halo: 0x6f9ad0, rough: 0.55 },
    })) {
      const g = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: look.color, emissive: look.emissive, emissiveIntensity: look.glow, roughness: look.rough, metalness: 0.05, flatShading: true });
      const heart = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), mat);
      heart.scale.set(1, 1.22, 0.92);
      heart.rotation.set(0.3, 0.5, 0.1);
      g.add(heart);
      const shard = new THREE.OctahedronGeometry(0.28, 0);
      for (const [x, y, z, s, r] of [[-1.25, -0.75, 0.2, 1, 0.4], [1.2, -0.85, -0.1, 0.8, 1.1], [0.95, 0.95, 0.35, 0.55, 2], [-1.05, 0.7, -0.3, 0.45, 0.8]]) {
        const m = new THREE.Mesh(shard, mat);
        m.position.set(x, y, z);
        m.scale.set(s, s * 1.5, s);
        m.rotation.set(r, r * 0.7, r * 0.3);
        g.add(m);
      }
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: look.halo, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: name === "warm" ? 0.85 : 0.35 }));
      halo.scale.setScalar(4.2);
      halo.position.z = -0.6;
      g.add(halo);
      frame(st.camera, new THREE.Box3(new THREE.Vector3(-1.7, -1.6, -1), new THREE.Vector3(1.7, 1.6, 1)), { yaw: 0.1, pitch: 0.12, fill: 0.95 });
      out[name] = shot(st, g);
    }
  } finally {
    st.renderer.dispose();
    st.renderer.forceContextLoss();
  }
  return out;
}

/**
 * A whole-body picture of one Knocker for the title screen, smiling, turned
 * a little toward the menu. Resolves to a picture URL, or null if the model
 * could not load.
 */
export async function renderHero(base, who, size = 480) {
  const src = await loadModel(base, who.id);
  if (!src) return null;
  const st = studio(size);
  try {
    const m = cloneSkinned(src);
    m.traverse((o) => {
      const dict = o.morphTargetDictionary;
      if (dict && o.morphTargetInfluences) {
        if ("smile" in dict) o.morphTargetInfluences[dict.smile] = 0.8;
        if ("raised" in dict) o.morphTargetInfluences[dict.raised] = 0.35;
      }
    });
    m.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(m);
    frame(st.camera, box, { yaw: -0.42, pitch: 0.1, fill: 1.0 });
    return shot(st, m);
  } finally {
    st.renderer.dispose();
    st.renderer.forceContextLoss();
  }
}
