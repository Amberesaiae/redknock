// Module hooks so Node resolves "three" and "three/addons/..." the way the
// page's import map does (index.html): to the vendored copy. Tests only.
const base = new URL("../vendor/three/", import.meta.url);

export async function resolve(specifier, context, next) {
  if (specifier === "three") return { url: new URL("build/three.module.js", base).href, shortCircuit: true };
  if (specifier.startsWith("three/addons/")) {
    return { url: new URL(`examples/jsm/${specifier.slice("three/addons/".length)}`, base).href, shortCircuit: true };
  }
  return next(specifier, context);
}
