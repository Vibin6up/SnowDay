"""Finds what a scene leaves behind on the graphics card. Used by tools/smoke.py.

INJECT goes into the page before the game's scripts (shot.Browser cfg "inject"). Then, in the page:
  __leaks.mark()   remember this moment
  __leaks.left()   what was made since mark(), is still held, and is not part of anything on show:
                   {counts: {textures, geometries, materials, scenes, hidden, listeners, canvases, stores},
                    where: {"geometries: town.js:123 < main.js:45": 4}}
  __leaks.raw()    the plain totals: textures, geometries, programs, materials

Why not just compare totals? three.js sends a shape to the card when it is first SEEN. The town has some 300 fixed shapes, so
the total still rises when a kid comes home facing another way: nothing leaked, but the old check failed about 1 run in 4.
Not counted as left behind: whatever hangs in a scene that is drawn (also the small ones for thumbnails), and the shapes and
materials in the engine's own stores (E.geo, E.mat, E.basic), of which there is one per name.
"hidden" = textures three.js counts but that are not ordinary ones (render targets). "materials" also holds back the
shader program, and E.soft keeps a list of them, so one that is never disposed stays in memory.
"listeners" = on the window, the document or an element that was there before mark(). "canvases" = held by a script but on no
page and in no texture in use: collect garbage first (Chrome's HeapProfiler.collectGarbage), or dead ones count too.
"stores" = new names in E.geo / E.mat / E.basic: fine the first time, a leak when the same visit adds more every time. The
shapes of kid.js are left out: one for each hat, hair, chin and so on, and random classmates wear something new each time.
Not seen: something left behind only once; shapes never drawn; plain data (arrays, maps, timers); { once: true } listeners.
"""

INJECT = r"""(function () {
  var now = 1, from = 0, base = null, born = new WeakMap(), scenes = new Set(), live = { textures: new Set(), geometries: new Set(), materials: new Set() };
  function site() {   // the game's own lines that led here
    return new Error().stack.split('\n').map(function (l) { var m = /([\w.-]+\.js)[^:]*:(\d+):\d+\)?$/.exec(l); return m && !/^three/.test(m[1]) ? m[1] + ':' + m[2] : ''; }).filter(Boolean).slice(0, 4).join(' < ') || 'unknown';
  }
  /* listeners on things that outlive a scene; the browser itself ignores the same function added twice, so we do too.
     Only weak links here: a listener's function leads to its whole scene, and holding it would be a leak of our own */
  var lis = [], cvs = [], stays = new WeakSet(), A = EventTarget.prototype, add = A.addEventListener, rem = A.removeEventListener, mk = Document.prototype.createElement;
  function capture(o) { return !!(o && (o === true || o.capture)); }
  function drop(me, t, f, o) { lis = lis.filter(function (l) { return !(l.f.deref() === f && l.t === t && l.c === capture(o) && l.on.deref() === me); }); }
  A.addEventListener = function (t, f, o) {
    var me = this || window;
    if (f && !(o && o.once) && (me === window || me.nodeType)) {
      if (!lis.some(function (l) { return l.f.deref() === f && l.t === t && l.c === capture(o) && l.on.deref() === me; })) lis.push({ on: new WeakRef(me), t: t, f: new WeakRef(f), c: capture(o), n: ++now, at: site() });
      if (o && o.signal) add.call(o.signal, 'abort', function () { drop(me, t, f, o); });
    }
    return add.apply(me, arguments);
  };
  A.removeEventListener = function (t, f, o) { drop(this || window, t, f, o); return rem.apply(this || window, arguments); };
  Document.prototype.createElement = function (n) { var e = mk.apply(this, arguments); if (/^canvas$/i.test(n)) cvs.push({ r: new WeakRef(e), n: ++now, at: site() }); return e; };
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
    mark: function () {
      from = now; base = raw(); stays = new WeakSet([window, document]); document.querySelectorAll('*').forEach(function (e) { stays.add(e); }); return 0;
    },
    left: function () {
      var r = raw(), used = inUse(), where = {}, counts = { textures: 0, geometries: 0, materials: 0, scenes: r.scenes - base.scenes, hidden: r.hidden - base.hidden };
      ['textures', 'geometries', 'materials'].forEach(function (k) { live[k].forEach(function (o) {
        var b = born.get(o); if (b.n <= from || used.has(o) || k === 'textures' && !onCard(o)) return;
        var i = o.image, name = k + ': ' + (o.isDataTexture ? 'data ' : '') + (i && i.width ? i.width + 'x' + i.height + ' ' : '') + b.at; counts[k]++; where[name] = (where[name] || 0) + 1;
      }); });
      function more(kind, at) { var k = kind + ': ' + at; counts[kind]++; where[k] = (where[k] || 0) + 1; }
      counts.listeners = counts.canvases = counts.stores = 0;
      lis = lis.filter(function (l) { return l.on.deref() && l.f.deref(); });
      lis.forEach(function (l) { var e = l.on.deref(); if (l.n > from && stays.has(e) && (e === window || e.isConnected)) more('listeners', l.t + ' ' + l.at); });
      var shown = new Set(); used.forEach(function (o) { if (o.isTexture) shown.add(o.image); });
      cvs = cvs.filter(function (c) { return c.r.deref(); });
      cvs.forEach(function (c) { var e = c.r.deref(); if (c.n > from && !e.isConnected && !shown.has(e)) more('canvases', c.at); });
      [SD.E.stores.geo, SD.E.stores.mat].forEach(function (c) { for (var k in c) { var b = born.get(c[k]); if (b && b.n > from && !/^kid\.js/.test(b.at.replace(/^(engine\.js:\d+ < )+/, ''))) more('stores', b.at); } });
      return { counts: counts, where: where };
    }
  };
})();"""
