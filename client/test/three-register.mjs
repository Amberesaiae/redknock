// node --import ./test/three-register.mjs: maps "three" like the import map.
import { register } from "node:module";
register("./three-hooks.mjs", import.meta.url);
