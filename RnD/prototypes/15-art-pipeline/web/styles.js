/* styles.js: one scene, four looks. Everything here is one forward pass, no post-processing, so a Chromebook GPU can run it. */
(function () {
  const T = THREE, V = (x, y, z) => new T.Vector3(x, y, z), C = (h) => new T.Color(h);
  const VS = `attribute vec4 col; varying vec3 vN,vW,vO; varying vec4 vC; varying vec2 vU; uniform float ink; uniform vec3 sun; uniform float flat_;
  #include <common>
  #include <skinning_pars_vertex>
  void main(){ vC=col; vU=uv; vO=position;
  #include <beginnormal_vertex>
  #include <begin_vertex>
  #ifdef USE_SKINNING
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  #endif
  vec3 tr=transformed, nn=objectNormal;
  #ifdef USE_INSTANCING
  tr=(instanceMatrix*vec4(tr,1.)).xyz; nn=mat3(instanceMatrix)*nn;
  #endif
  vec4 w=modelMatrix*vec4(tr,1.); vN=normalize(mat3(modelMatrix)*nn);
  if(flat_>0.5){ w.xz-=sun.xz/sun.y*max(w.y,0.); w.y=.014; }
  vW=w.xyz; vec4 p=projectionMatrix*viewMatrix*w; if(ink>0.){ vec3 vn=mat3(viewMatrix)*vN; p.xy+=normalize(vn.xy+1e-5)*ink*p.w*vec2(.72,1.); p.z+=.0006*p.w; } gl_Position=p; }`;
  const FS = `precision highp float; varying vec3 vN,vW,vO; varying vec4 vC; varying vec2 vU; uniform sampler2D map; uniform float hasMap; uniform vec3 sun,sunC,shade,fogC,rimC,rimC2; uniform vec3 lp[3]; uniform vec3 lc; uniform vec2 fogR; uniform float ink,flat_; uniform vec3 inkC,shC; uniform float glowK,rimK;
  float h3(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float nz(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
  vec3 sat(vec3 c,float s){ float l=dot(c,vec3(.3,.59,.11)); return max(vec3(0.),mix(vec3(l),c,s)); }
  void main(){
    if(flat_>0.5){ gl_FragColor=vec4(shC,1.); return; } if(ink>0.){ gl_FragColor=vec4(inkC,1.); return; }
    vec3 a=vC.rgb; if(hasMap>0.5){ vec4 t=texture2D(map,vU); a=mix(a,t.rgb,t.a); }
    vec3 N=normalize(vN), Vw=normalize(cameraPosition-vW), c; float d=dot(N,sun), nv=max(dot(N,Vw),0.), fr=pow(1.-nv,3.)*rimK; vec3 pl=vec3(0.); float hot=0.;
    for(int i=0;i<3;i++){ vec3 L=lp[i]-vW; float r=length(L); float k=max(dot(N,L/r)*.6+.4,0.)/(1.+r*r*.55); pl+=lc*k; hot=max(hot,k); }
  #if STYLE==0
    float g=nz(vO*46.)*.6+nz(vO*17.)*.4; N=normalize(N+(g-.5)*.16); d=dot(N,sun);
    float b=.34*smoothstep(-.55,-.15,d)+.36*smoothstep(-.02,.30,d)+.30*smoothstep(.45,.85,d);
    c=a*mix(shade,sunC,b)*(.965+.07*g); c+=a*pl; c+=rimC*fr*(.35+.65*max(N.y,0.))*.55; c+=a*vec3(.05,.07,.13)*max(N.y,0.);
  #elif STYLE==1
    a=sat(a,1.28); float b=smoothstep(.02,.07,d), b2=smoothstep(.80,.83,d); c=a*mix(shade,sunC,b); c=mix(c,min(a*1.18+.06,1.),b2*.55); c+=a*lc*.55*smoothstep(.20,.22,hot); c=mix(c,rimC,smoothstep(.62,.64,fr)*b*.7);
  #elif STYLE==2
    a=sat(a,1.25); float b=smoothstep(-.3,.9,d); c=a*mix(shade,sunC,b)+a*pl; float s=smoothstep(-.2,.7,N.x); c+=mix(rimC,rimC2,s)*pow(1.-nv,2.4)*.85*rimK*(.55+.45*max(N.y+.4,0.)); 
  #else
    float b=smoothstep(-.75,1.,d); c=mix(a,vec3(1.),.05)*mix(shade,sunC,b); c+=a*pl*.8+rimC*fr*.18;
  #endif
    #if STYLE==0 || STYLE==3
 c-=max(c-.82,0.)*(STYLE==0?.40:.12);
 #endif
 c=mix(c,a*glowK,vC.a);
    c=mix(c,fogC,smoothstep(fogR.x,fogR.y,length(vW-cameraPosition))*(1.-vC.a*.6)); gl_FragColor=vec4(c,1.); }`;
  const SKY = `precision highp float; varying vec2 vU; uniform vec3 top,mid,low; uniform float t; 
  float h(float n){ return fract(sin(n)*43758.5453); } float h2(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
  float n1(float x){ float i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(h(i),h(i+1.),f); }
  float ridge(float x,float s){ return n1(x*3.+s)*.6+n1(x*7.+s*2.)*.28+n1(x*17.+s)*.10; }
  void main(){ vec2 u=vU; vec3 c=u.y>.55?mix(mid,top,smoothstep(.55,1.,u.y)):mix(low,mid,smoothstep(.30,.55,u.y));
  #if STYLE==0
    c+=vec3(1.,.62,.30)*.42*exp(-pow(length((u-vec2(.30,.50))*vec2(1.4,1.)),2.)*16.); float cl=0.; for(int i=0;i<9;i++){ float k=float(i); vec2 q=(u-vec2(.46+.034*k,.80+.012*sin(k*2.1)))*vec2(1.0,2.6); cl=max(cl,smoothstep(.052+.012*sin(k),.012,length(q)));} c=mix(c,vec3(1.,.90,.80),cl*.60);
    float r1=.42+.17*ridge(u.x,2.), r2=.37+.12*ridge(u.x,9.); c=mix(c,mix(vec3(.63,.68,.88),vec3(.93,.86,.90),smoothstep(r1-.07,r1,u.y)),smoothstep(r1+.004,r1,u.y)); c=mix(c,vec3(.56,.66,.84),smoothstep(r2+.004,r2,u.y));
  #elif STYLE==1
    c=u.y>.62?top:(u.y>.50?mid:low); vec2 s=(u-vec2(.33,.80))*vec2(1.4,1.); float a=atan(s.y,s.x); c=mix(c,c*1.07+.02,step(.5,fract(a*2.8))*step(.0,u.y-.3)); c=mix(c,vec3(.17,.13,.27),smoothstep(.092,.089,length(s))); c=mix(c,vec3(1.,.86,.30),smoothstep(.084,.081,length(s)));
    float r1=.40+.22*abs(fract(u.x*2.6+.1)*2.-1.), r2=.36+.13*abs(fract(u.x*4.3+.45)*2.-1.); c=mix(c,vec3(.17,.13,.27),step(u.y,r1+.007)); c=mix(c,mix(vec3(.42,.58,.92),vec3(1.),step(r1-.055-.02*abs(fract(u.x*20.)*2.-1.),u.y)),step(u.y,r1)); c=mix(c,vec3(.17,.13,.27),step(u.y,r2+.007)); c=mix(c,vec3(.30,.42,.80),step(u.y,r2));
  #elif STYLE==2
    float st=step(.9972,h2(floor(u*vec2(330.,235.)))); c+=st*(.35+.65*h2(floor(u*vec2(330.,235.))+3.))*smoothstep(.45,.7,u.y);
    for(int i=0;i<3;i++){ float k=float(i); float y=.60+.10*k+.050*sin(u.x*(5.+k*1.7)+k*2.+t)+.022*sin(u.x*13.+k); float v=u.y-y; float w=smoothstep(-.006,.012,v)*exp(-max(v,0.)*(8.5-k)); float ray=.55+.45*n1(u.x*(46.+k*17.)+k*9.); c+=mix(vec3(.10,1.,.62),vec3(.72,.22,1.),clamp(v*4.5+k*.22,0.,1.))*w*ray*(.62-.10*k); }
    float r1=.41+.17*ridge(u.x,2.), r2=.37+.10*ridge(u.x,9.); c=mix(c,mix(vec3(.10,.12,.36),vec3(.22,.42,.62),smoothstep(r1-.05,r1,u.y)),smoothstep(r1+.004,r1,u.y)); c=mix(c,vec3(.07,.08,.27),smoothstep(r2+.004,r2,u.y));
  #else
    float cl=0.; for(int j=0;j<3;j++){ float J=float(j); vec2 o=vec2(.16+.33*J,.80+.07*sin(J*3.)); for(int i=0;i<4;i++){ float k=float(i); vec2 q=(u-o-vec2(.036*k,.012*sin(k*2.+J)))*vec2(1.4,1.5); cl=max(cl,smoothstep(.052,.022,length(q))); } } c=mix(c,vec3(1.),cl*.85);
    float r1=.40+.13*ridge(u.x,2.); c=mix(c,vec3(.78,.86,.96),smoothstep(r1+.012,r1,u.y)); float r2=.36+.08*ridge(u.x,9.); c=mix(c,vec3(.70,.81,.93),smoothstep(r2+.012,r2,u.y));
  #endif
    gl_FragColor=vec4(c,1.); }`;
  const S = [   // sun direction, colours. snow = ground tint
    { id: "A", name: "Storybook Clay Winter", sub: "soft painted-clay shapes, warm light, blue shade", sun: V(-.62, .52, .55), sunC: C(0xffeed4).multiplyScalar(1.05), shade: C(0x7488d8), fog: 0xcddaf8, fogR: [11, 34], rim: C(0xffe2c0), rim2: C(0), lc: C(0xff9a3c).multiplyScalar(.75), snow: 0xeef2ff, sh: 0x9db0e8, top: 0x4c86de, mid: 0xb9cdf5, low: 0xffdcb4, ink: 0, glow: 1.04 },
    { id: "B", name: "Bold Ink Cartoon", sub: "flat colour, hard shade, thick ink outlines", sun: V(-.55, .70, .62), sunC: C(0xffffff), shade: C(0x8f86cf), fog: 0xffffff, fogR: [90, 99], rim: C(0xffffff), rim2: C(0), lc: C(0xffa030).multiplyScalar(.7), snow: 0xffffff, sh: 0x8fa6ea, top: 0x2f9bf2, mid: 0x6cc4ff, low: 0xbfe8ff, ink: .0062, inkC: 0x2b2145, glow: 1.03 },
    { id: "C", name: "Northern Lights Glow", sub: "saturated night, aurora, everything warm glows", sun: V(-.55, .62, .60), sunC: C(0xb4bcff).multiplyScalar(1.10), shade: C(0x454aa8), fog: 0x1b2468, fogR: [9, 30], rim: C(0x1fd9a8), rim2: C(0xb04dff), lc: C(0xff8a2a).multiplyScalar(2.0), snow: 0x93a8ee, sh: 0x3f4bab, top: 0x0b0f3f, mid: 0x1c2272, low: 0x3a3a9e, ink: 0, glow: 1.12, halo: 1 },
    { id: "D", name: "Soft Toon Polish", sub: "today's look, cleaned up: smooth and gentle", sun: V(-.40, .85, .50), sunC: C(0xfffdf6).multiplyScalar(1.02), shade: C(0xb4c4e6), fog: 0xe2edf9, fogR: [12, 38], rim: C(0xffffff), rim2: C(0), lc: C(0xffc070).multiplyScalar(.45), snow: 0xf6faff, sh: 0xccdaf0, top: 0x8cc6f7, mid: 0xc9e4fb, low: 0xf2f8fe, ink: 0, glow: 1.0 }];
  const MIA = { skin: 0xd8a072, hair: 0x2b1b17, main: 0xe4504a, trim: 0xffc54d, pants: 0x3b5b9a, boot: 0x8a5a3a, dark: 0x3a2d3a, fluff: 0xfff3e4, mitten: 0xffc54d, hat: 0x2fa79f, hat2: 0xfff0d8, metal: 0xb8c4d6, accent: 0x8e5bd0 };
  const KB = ["head", "brows", "jacket", "mitts", "pants", "boots"].map((n) => "kid_base/" + n);
  function mats(i, st) {
    const base = { sun: { value: st.sun.clone().normalize() }, sunC: { value: st.sunC }, shade: { value: st.shade }, fogC: { value: C(st.fog) }, fogR: { value: new T.Vector2(...st.fogR) }, rimC: { value: st.rim }, rimC2: { value: st.rim2 }, lp: { value: [V(-1.42, 2.42, .30), V(2.72, 1.35, -1.75), V(3.1, 1.6, -1.4)] }, lc: { value: st.lc }, inkC: { value: C(st.inkC || 0) }, shC: { value: C(st.sh) }, glowK: { value: st.glow }, rimK: { value: 1 } };
    return (o) => { o = o || {}; const u = Object.assign({}, base, { map: { value: o.map || null }, hasMap: { value: o.map ? 1 : 0 }, ink: { value: o.ink || 0 }, flat_: { value: o.shadow ? 1 : 0 }, rimK: { value: o.ground ? 0 : 1 } }); return new T.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, defines: { STYLE: i }, skinning: !!o.skin, side: o.ink ? T.BackSide : T.FrontSide, depthFunc: o.shadow ? T.LessDepth : T.LessEqualDepth, polygonOffset: !!o.map, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); };
  }
  function ground(st, mk) {
    const g = new T.PlaneGeometry(70, 44, 180, 120); g.rotateX(-Math.PI / 2); g.translate(0, 0, -12); const p = g.attributes.position, n = p.count, c = new Uint8Array(n * 4), s = C(st.snow);
    for (let i = 0; i < n; i++) { const x = p.getX(i), z = p.getZ(i), far = T.MathUtils.smoothstep(-z, 2.2, 13), side = T.MathUtils.smoothstep(Math.abs(x), 3.2, 11); p.setY(i, (far * 1.5 + side * 1.3) * (.6 + .4 * Math.sin(x * .55 + z * .3)) + far * .5 * Math.sin(x * .9 + 1) - .0); }
    g.computeVertexNormals(); const N = g.attributes.normal; for (let i = 0; i < n; i++) { const x = p.getX(i), z = p.getZ(i), path = Math.exp(-Math.pow((x - .15 - .35 * Math.sin(z * .8)) / .85, 2)) * .10 * T.MathUtils.smoothstep(z, -3, 0); c[i * 4] = 255 * s.r * (1 - path * 1.2); c[i * 4 + 1] = 255 * s.g * (1 - path * .8); c[i * 4 + 2] = 255 * s.b * (1 - path * .25); }
    g.setAttribute("col", new T.BufferAttribute(c, 4, true)); return new T.Mesh(g, mk({ ground: true }));
  }
  function halo(x, y, z, r, col, k) { const cv = document.createElement("canvas"); cv.width = cv.height = 128; const q = cv.getContext("2d"), gr = q.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, `rgba(255,255,255,${k})`); gr.addColorStop(.25, `rgba(255,255,255,${k * .42})`); gr.addColorStop(1, "rgba(255,255,255,0)"); q.fillStyle = gr; q.fillRect(0, 0, 128, 128); const s = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(cv), color: col, blending: T.AdditiveBlending, depthWrite: false, transparent: true })); s.position.set(x, y, z); s.scale.setScalar(r); return s; }
  function scene(i, faceTex) {
    const st = S[i], mk = mats(i, st), sc = new T.Scene(), stat = { calls: 0 };
    const sky = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ defines: { STYLE: i }, uniforms: { top: { value: C(st.top) }, mid: { value: C(st.mid) }, low: { value: C(st.low) }, t: { value: 0 } }, vertexShader: "varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,.9999,1.); }", fragmentShader: SKY, depthWrite: false })); sky.frustumCulled = false; sky.renderOrder = -9; sc.add(sky); sc.add(ground(st, mk));
    const plain = mk(), inkM = st.ink ? mk({ ink: st.ink }) : null, shM = mk({ shadow: true });
    const put = (g, x, y, z, ry, s, sh) => { [plain, inkM, sh === false ? null : shM].forEach((m) => { if (!m) return; const o = new T.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry || 0; o.scale.setScalar(s || 1); sc.add(o); }); };
    const G = (n) => Avatar.merge([n], [], 0).g, pine = G("props/pine"), lamp = G("props/lamp"), bench = G("props/bench"), fox = G("fox/fox"), cab = G("cabin/cabin");
    put(pine, -2.62, 0, -.75, .4, .92); put(lamp, -1.42, 0, .15, .3, .93); put(cab, 1.45, 0, -2.0, -.10, .86); put(bench, 2.05, 0, -.15, -.32, .92); put(fox, .86, 0, 1.35, -.42, 1.12);
    [[-4.6, .3, -3.6, .95], [-3.3, .55, -6.0, 1.0], [-1.5, .9, -8.5, .95], [.0, 1.1, -10, 1.05], [-6.4, .9, -5, 1.2], [1.2, 1.3, -11, .9], [-2.4, 1.2, -11, 1.15], [6.2, .9, -5.5, 1.3], [5.2, .5, -3.0, 1.0], [-5.6, 1.3, -9.5, 1.2]].forEach((p, k) => put(pine, p[0] * 1.12, p[1] - .15, p[2] - 1.6, k * 1.3, p[3] * .74, false));
    const L = MIA, names = KB.concat(["hair_puffs/band", "headwear/earmuffspuffs"]), av = Avatar.build(L, 2, names, mk({ skin: true }), mk({ skin: true, map: faceTex })); av.root.position.set(-.28, 0, 1.45); av.root.rotation.y = .16; Avatar.poseAt(av, "wave", .58); sc.add(av.root);
    [st.ink ? mk({ skin: true, ink: st.ink }) : null, mk({ skin: true, shadow: true })].forEach((m) => { if (!m) return; const o = new T.SkinnedMesh(av.body.geometry, m); o.frustumCulled = false; av.root.add(o); o.bind(av.sk, new T.Matrix4()); });
    const fp = new Float32Array(420 * 3); let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647; for (let k = 0; k < 420; k++) { fp[k * 3] = (rnd() - .5) * 12; fp[k * 3 + 1] = rnd() * 6; fp[k * 3 + 2] = -7 + rnd() * 11; }
    const pg = new T.BufferGeometry(); pg.setAttribute("position", new T.BufferAttribute(fp, 3)); const dot = halo(0, 0, 0, 1, 0xffffff, 1).material.map; sc.add(new T.Points(pg, new T.PointsMaterial({ map: dot, color: i === 1 ? 0xffffff : 0xffffff, size: i === 1 ? .10 : .075, transparent: true, opacity: i === 3 ? .8 : .85, depthWrite: false })));
    const k = [0.30, 0, .85, .10][i]; if (k) { sc.add(halo(-1.42, 2.25, .35, i === 2 ? 3.2 : 1.8, 0xffa54a, k)); sc.add(halo(2.72, 1.30, -1.7, i === 2 ? 3.4 : 2.0, 0xffa54a, k * .8)); }
    return sc;
  }
  window.Styles = { S, scene, MIA, KB, mats };
})();
