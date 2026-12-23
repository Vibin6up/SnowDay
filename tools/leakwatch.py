"""Finds what a scene leaves behind on the graphics card. Used by tools/smoke.py.

INJECT goes into the page before the game's scripts (shot.Browser cfg "inject"). Then, in the page:
  __leaks.mark()   remember this moment
  __leaks.left()   what was made since mark(), is still held, and is not part of anything on show:
                   {counts: {textures, geometries, materials, scenes, hidden}, where: {"geometries: town.js:123 < main.js:45": 4}}
  __leaks.raw()    the plain totals: textures, geometries, programs, materials

Why not just compare totals? three.js sends a shape to the card when it is first SEEN. The town has some 300 fixed shapes, so
the total still rises when a kid comes home facing another way: nothing leaked, but the old check failed about 1 run in 4.
Not counted as left behind: whatever hangs in a scene that is drawn (also the small ones for thumbnails), and the shapes and
materials in the engine's own stores (E.geo, E.mat, E.basic), of which there is one per name.
"hidden" = textures three.js counts but that are not ordinary ones (render targets). "materials" also holds back the
shader program, and E.soft keeps a list of them, so one that is never disposed stays in memory.
"""

INJECT = r"""(function () {
  var now = 1, from = 0, base = null, born = new WeakMap(), scenes = new Set(), live = { textures: new Set(), geometries: new Set(), materials: new Set() };
  function site() {   // the game's own lines that led here
    return new Error().stack.split('\n').map(function (l) { var m = /([\w.-]+\.js)[^:]*:(\d+):\d+\)?$/.exec(l); return m && !/^three/.test(m[1]) ? m[1] + ':' + m[2] : ''; }).filter(Boolean).slice(0, 4).join(' < ') || 'unknown';
  }
  function birth(o) { if (!born.has(o)) born.set(o, { n: ++now, at: site() }); }
  function hook() {
    var T = window.THREE; Error.stackTraceLimit = 14;
    function before(proto, name, fn) { var f = proto[name]; proto[name] = function () { fn.apply(this, arguments); return f.apply(this, arguments); }; }
    before(T.BufferGeometry.prototype, 'setAttribute', function () { birth(this); });
    before(T.Material.prototype, 'setValues', function () { birth(this); });
    before(T.Material.prototype, 'copy', function () { birth(this); });
    before(T.Scene.prototype, 'updateMatrixWorld', function () { scenes.add(this); });   // the renderer calls this for every scene it draws
    // three.js listens for "dispose" on everything it has put on the card; E.soft and E.canvasTex do so on what they keep a list of
    [['textures', T.Texture], ['geometries', T.BufferGeometry], ['materials', T.Material]].forEach(function (k) {
      before(k[1].prototype, 'addEventListener', function (t) { if (t === 'dispose') { birth(this); live[k[0]].add(this); } });
      before(k[1].prototype, 'dispatchEvent', function (e) { if (e.type === 'dispose') live[k[0]].delete(this); });
    });
  }
  var sd; Object.defineProperty(window, 'SD', { configurable: true, get: function () { return sd; }, set: function (v) { if (!sd) hook(); sd = v; } });   // three.js is there by now
  function onCard(t) { return SD.E.renderer.properties.get(t).__webglInit !== undefined; }
  function raw() {
    var i = SD.E.renderer.info, n = 0; live.textures.forEach(function (t) { if (onCard(t)) n++; });
    if (i.memory.geometries !== live.geometries.size) throw new Error('leakwatch lost count: three.js has ' + i.memory.geometries + ' geometries, we have ' + live.geometries.size);
    return { textures: i.memory.textures, geometries: i.memory.geometries, programs: i.programs.length, materials: live.materials.size, hidden: i.memory.textures - n, scenes: scenes.size };
  }
  function inUse() {
    var S = new Set();
    function tex(t) { if (t && t.isTexture) S.add(t); }
    function mat(m) { S.add(m); for (var k in m) tex(m[k]); for (k in m.uniforms || {}) [].concat(m.uniforms[k].value).forEach(tex); }
    scenes.forEach(function (s) {
      tex(s.background); tex(s.environment);
      s.traverse(function (o) { if (o.geometry) S.add(o.geometry); if (o.material) [].concat(o.material).forEach(mat); for (var k in o.sdMats || {}) mat(o.sdMats[k]); if (o.skeleton) tex(o.skeleton.boneTexture); });
    });
    [SD.E.stores.geo, SD.E.stores.mat].forEach(function (c) { for (var k in c) { S.add(c[k]); if (c[k].isMaterial) mat(c[k]); } });
    return S;
  }
  window.__leaks = {
    raw: raw,
    mark: function () { from = now; base = raw(); return 0; },
    left: function () {
      var r = raw(), used = inUse(), where = {}, counts = { textures: 0, geometries: 0, materials: 0, scenes: r.scenes - base.scenes, hidden: r.hidden - base.hidden };
      ['textures', 'geometries', 'materials'].forEach(function (k) { live[k].forEach(function (o) {
        var b = born.get(o); if (b.n <= from || used.has(o) || k === 'textures' && !onCard(o)) return;
        var i = o.image, name = k + ': ' + (o.isDataTexture ? 'data ' : '') + (i && i.width ? i.width + 'x' + i.height + ' ' : '') + b.at; counts[k]++; where[name] = (where[name] || 0) + 1;
      }); });
      return { counts: counts, where: where };
    }
  };
})();"""
