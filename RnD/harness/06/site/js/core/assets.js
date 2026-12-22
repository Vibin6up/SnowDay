/* Snow Day core: shared WebP texture & glTF 2.0 (.glb) hero asset loader and cache.
 * Loads Three.js r128 GLTFLoader meshes & stylized WebP maps into reusable userData.shared geometries/textures
 * so E.clearWorld() never disposes cached assets and procedural fallbacks stay active if an asset is pending.
 *
 * Exports SD.Assets:
 *   MANIFEST               list of hero .glb URLs
 *   loadTexture(url, opts) -> THREE.Texture (cached, shared)
 *   loadGLB(url)           -> Promise<{ [name]: THREE.BufferGeometry }|null>
 *   getGeos(url)           -> { [name]: THREE.BufferGeometry }|null (synchronous)
 *   tintGeo(geo, lo, hi)   -> cloned BufferGeometry with baked vertex AO multiplied by lo..hi gradient
 *   preload()              -> Promise<void>
 *   ready(timeoutMs?)      -> Promise<void>
 *   status()               -> { loaded, failed, pending, textures }
 */
(function (SD) {
  "use strict";
  const T3 = window.THREE;
  if (!T3) return;

  const MANIFEST = [
    "assets/models/hero_snowmobile.glb",
    "assets/models/hero_reindeer.glb",
    "assets/models/hero_holiday_tree.glb",
    "assets/models/hero_fireplace.glb",
    "assets/models/hero_cottage.glb",
    "assets/models/hero_kid_boots.glb"
  ];

  const texCache = {};
  const glbGeos = {};
  const glbPromises = {};
  const failedSet = new Set();
  let texLoader = null;
  let gltfLoader = null;
  let preloadPromise = null;

  function getTexLoader() {
    if (!texLoader && T3.TextureLoader) texLoader = new T3.TextureLoader();
    return texLoader;
  }

  function getGltfLoader() {
    if (!gltfLoader && T3.GLTFLoader) gltfLoader = new T3.GLTFLoader();
    return gltfLoader;
  }

  /**
   * Load and cache a stylized WebP texture with mipmaps & anisotropy.
   * Defaults to RepeatWrapping and LinearEncoding (non-color micro/normal/detail maps or custom shader sampling).
   */
  function loadTexture(url, opts) {
    opts = opts || {};
    const rep = opts.repeat !== false;
    const key = url + (rep ? "|R" : "|C") + (opts.flipY === false ? "|NFY" : "");
    if (texCache[key]) return texCache[key];

    const loader = getTexLoader();
    if (!loader) return null;

    const E = SD.E;
    const maxAniso = (E && E.renderer && E.renderer.capabilities && E.renderer.capabilities.getMaxAnisotropy)
      ? Math.min(8, E.renderer.capabilities.getMaxAnisotropy())
      : 4;

    const tex = loader.load(url, (loaded) => {
      loaded.needsUpdate = true;
      if (opts.onLoad) { try { opts.onLoad(loaded); } catch (e) {} }
    }, undefined, () => {
      failedSet.add(url);
    });

    tex.wrapS = rep ? T3.RepeatWrapping : T3.ClampToEdgeWrapping;
    tex.wrapT = rep ? T3.RepeatWrapping : T3.ClampToEdgeWrapping;
    tex.magFilter = T3.LinearFilter;
    tex.minFilter = opts.mipmaps === false ? T3.LinearFilter : T3.LinearMipmapLinearFilter;
    tex.generateMipmaps = opts.mipmaps !== false;
    tex.anisotropy = maxAniso;
    if (opts.flipY !== undefined) tex.flipY = !!opts.flipY;
    if (opts.sRGB) tex.encoding = T3.sRGBEncoding;
    tex.userData = { shared: true };
    texCache[key] = tex;
    return tex;
  }

  function normalizeGeo(rawGeo) {
    if (!rawGeo) return null;
    const g = rawGeo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position;
    if (!pos) return null;

    // Ensure float32 RGB vertex color attribute exists (1,1,1 default if missing)
    const col = g.attributes.color;
    const n = pos.count;
    const rgb = new Float32Array(n * 3);
    if (col) {
      const scale = (col.array instanceof Uint16Array) ? 1 / 65535 : (col.array instanceof Uint8Array) ? 1 / 255 : 1;
      for (let i = 0; i < n; i++) {
        rgb[i * 3] = col.getX(i) * scale;
        rgb[i * 3 + 1] = col.getY(i) * scale;
        rgb[i * 3 + 2] = col.getZ(i) * scale;
      }
    } else {
      for (let i = 0; i < n * 3; i++) rgb[i] = 1;
    }
    g.setAttribute("color", new T3.Float32BufferAttribute(rgb, 3));
    if (!g.attributes.uv) {
      g.setAttribute("uv", new T3.Float32BufferAttribute(new Float32Array(n * 2), 2));
    }
    g.userData = { shared: true };
    return g;
  }

  function loadGLB(url) {
    if (glbGeos[url]) return Promise.resolve(glbGeos[url]);
    if (glbPromises[url]) return glbPromises[url];
    const loader = getGltfLoader();
    if (!loader) return Promise.resolve(null);

    glbPromises[url] = new Promise((resolve) => {
      loader.load(
        url,
        (gltf) => {
          const map = {};
          const root = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]));
          if (root) {
            root.updateMatrixWorld(true);
            let idx = 0;
            root.traverse((obj) => {
              if (obj.isMesh && obj.geometry) {
                const name = obj.name || ("mesh_" + (idx++));
                const g = normalizeGeo(obj.geometry);
                if (g) {
                  // Bake non-identity local node transforms inside root if any exist
                  if (!obj.matrix.equals(new T3.Matrix4())) {
                    g.applyMatrix4(obj.matrix);
                  }
                  map[name] = g;
                }
              }
            });
          }
          if (Object.keys(map).length) {
            glbGeos[url] = map;
            failedSet.delete(url);
            resolve(map);
          } else {
            failedSet.add(url);
            resolve(null);
          }
        },
        undefined,
        () => {
          failedSet.add(url);
          resolve(null);
        }
      );
    });
    return glbPromises[url];
  }

  function getGeos(url) {
    return glbGeos[url] || null;
  }

  /**
   * Clone a cached .glb BufferGeometry and multiply its baked grayscale/AO vertex colors by a hexLo..hexHi gradient
   * along normalized height. Preserves cavity/ground AO stored in the .glb.
   */
  function tintGeo(geo, hexLo, hexHi) {
    if (!geo) return null;
    const g = geo.clone();
    g.computeBoundingBox();
    const bb = g.boundingBox;
    const y0 = bb ? bb.min.y : 0;
    const dy = bb ? Math.max(0.001, bb.max.y - bb.min.y) : 1;
    const cLo = new T3.Color(hexLo);
    const cHi = new T3.Color(hexHi != null ? hexHi : hexLo);
    const tmp = new T3.Color();
    const pos = g.attributes.position;
    const col = g.attributes.color;
    const out = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const t = Math.max(0, Math.min(1, (pos.getY(i) - y0) / dy));
      tmp.copy(cLo).lerp(cHi, t);
      const ao = col ? Math.max(0.25, Math.min(1.15, (col.getX(i) + col.getY(i) + col.getZ(i)) / 3)) : 1;
      out[i * 3] = Math.min(1, tmp.r * ao);
      out[i * 3 + 1] = Math.min(1, tmp.g * ao);
      out[i * 3 + 2] = Math.min(1, tmp.b * ao);
    }
    g.setAttribute("color", new T3.Float32BufferAttribute(out, 3));
    return g;
  }

  function preload() {
    if (!preloadPromise) {
      preloadPromise = Promise.allSettled(MANIFEST.map((u) => loadGLB(u)));
    }
    return preloadPromise;
  }

  function ready(timeoutMs) {
    const ms = timeoutMs == null ? 800 : Math.max(50, +timeoutMs);
    return Promise.race([
      preload(),
      new Promise((r) => setTimeout(r, ms))
    ]);
  }

  function status() {
    const loaded = MANIFEST.filter((u) => !!glbGeos[u]);
    const failed = Array.from(failedSet);
    const pending = MANIFEST.filter((u) => !glbGeos[u] && !failedSet.has(u));
    return {
      loaded,
      failed,
      pending,
      textures: Object.keys(texCache).map((k) => k.split("|")[0])
    };
  }

  preload();

  SD.Assets = {
    MANIFEST,
    loadTexture,
    loadGLB,
    getGeos,
    tintGeo,
    preload,
    ready,
    status
  };
})(window.SD = window.SD || {});
