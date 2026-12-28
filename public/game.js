'use strict';
/* STRIKE POINT — cliente (Three.js via CDN, sem build step) */
const $ = (id) => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

/* ================= Renderer / cena ================= */
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isTouch ? 1.6 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.32;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe8a06a, 55, 190);
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 400);
camera.rotation.order = 'YXZ';
scene.add(camera);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

/* Céu de pôr do sol (gradiente) + sol */
{
  const skyGeo = new THREE.SphereGeometry(320, 24, 12);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {},
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP;
      void main(){
        float h = normalize(vP).y;
        vec3 top = vec3(0.30,0.48,0.72);
        vec3 mid = vec3(0.98,0.72,0.45);
        vec3 low = vec3(1.0,0.55,0.30);
        vec3 c = h > 0.18 ? mix(mid, top, smoothstep(0.18,0.65,h)) : mix(low, mid, smoothstep(-0.05,0.18,h));
        gl_FragColor = vec4(c,1.0);
      }`,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));
  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(16, 32),
    new THREE.MeshBasicMaterial({ color: 0xffe3b3, fog: false })
  );
  sun.position.set(-40, 34, -280);
  scene.add(sun);
}
const hemi = new THREE.HemisphereLight(0xffe2c0, 0x5a4636, 1.25);
scene.add(hemi);
const sunLight = new THREE.DirectionalLight(0xffbe78, 2.9);
sunLight.position.set(-45, 55, -70);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
sunLight.shadow.camera.left = -75; sunLight.shadow.camera.right = 75;
sunLight.shadow.camera.top = 75; sunLight.shadow.camera.bottom = -75;
sunLight.shadow.camera.far = 220;
sunLight.shadow.bias = -0.0006;
scene.add(sunLight);

/* ================= Texturas procedurais ================= */
function canvasTex(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function noiseOver(g, w, h, n, alpha) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * alpha})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 2 + Math.random() * 5);
  }
}
const texAsphalt = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#5d5a5c'; g.fillRect(0, 0, w, h); noiseOver(g, w, h, 2600, .16);
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, 128); g.lineTo(w, 120); g.stroke();
}, 30, 30);
const texConcrete = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#9a8f80'; g.fillRect(0, 0, w, h); noiseOver(g, w, h, 1800, .13);
  g.strokeStyle = 'rgba(60,50,40,.5)'; g.lineWidth = 3; g.strokeRect(2, 2, w - 4, h - 4);
}, 2, 2);
const texContainer = canvasTex(256, 128, (g, w, h) => {
  g.fillStyle = '#2e5f8a'; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 18) {
    g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(x, 0, 5, h);
    g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x + 9, 0, 6, h);
  }
  noiseOver(g, w, h, 500, .18);
  g.fillStyle = 'rgba(120,60,25,.35)';
  for (let i = 0; i < 26; i++) g.fillRect(Math.random() * w, h - Math.random() * 26, 3 + Math.random() * 14, 4);
  g.fillStyle = 'rgba(255,255,255,.85)'; g.font = 'bold 30px Arial'; g.fillText('07', 18, 42);
  g.font = 'bold 15px Arial'; g.fillText('T-02', 20, 64);
});
const texWood = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#8a6238'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 42) {
    g.fillStyle = `rgba(0,0,0,${.12 + Math.random() * .12})`; g.fillRect(0, y, w, 4);
    g.fillStyle = 'rgba(255,220,170,.10)'; g.fillRect(0, y + 5, w, 8);
  }
  noiseOver(g, w, h, 700, .12);
  g.strokeStyle = 'rgba(70,45,20,.9)'; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14);
  g.beginPath(); g.moveTo(0, h); g.lineTo(w, 0); g.lineWidth = 10; g.stroke();
  g.fillStyle = 'rgba(40,25,10,.75)'; g.font = 'bold 26px Arial'; g.fillText('A-03', 22, 52);
});
function facadeTex(base, winLit) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h); noiseOver(g, w, h, 1200, .1);
    for (let y = 18; y < h - 30; y += 52) for (let x = 16; x < w - 30; x += 52) {
      const lit = Math.random() < winLit;
      g.fillStyle = lit ? '#ffd98a' : '#2c3540';
      g.fillRect(x, y, 34, 38);
      g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x, y, 34, 5);
      g.strokeStyle = 'rgba(0,0,0,.45)'; g.strokeRect(x, y, 34, 38);
    }
  }, 1.6, 1.6);
}
const texFacadeA = facadeTex('#bfae94', .38);
const texFacadeB = facadeTex('#a89c8a', .25);
const texFacadeC = facadeTex('#c8b294', .45);
function signTex(letter, bg) {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#fff'; g.font = '900 74px Arial'; g.textAlign = 'center';
    g.fillText(letter, w / 2 - 8, 92);
    g.font = '900 40px Arial'; g.fillText('→', w - 30, 88);
  });
}
const MAT = {
  asphalt: new THREE.MeshStandardMaterial({ map: texAsphalt, roughness: .96 }),
  concrete: new THREE.MeshStandardMaterial({ map: texConcrete, roughness: .95 }),
  container: new THREE.MeshStandardMaterial({ map: texContainer, roughness: .55, metalness: .45 }),
  wood: new THREE.MeshStandardMaterial({ map: texWood, roughness: .9 }),
  facadeA: new THREE.MeshStandardMaterial({ map: texFacadeA, roughness: .92 }),
  facadeB: new THREE.MeshStandardMaterial({ map: texFacadeB, roughness: .92 }),
  facadeC: new THREE.MeshStandardMaterial({ map: texFacadeC, roughness: .92 }),
  roof: new THREE.MeshStandardMaterial({ color: 0x6b5f52, roughness: 1 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x3c4248, roughness: .45, metalness: .7 }),
  rust: new THREE.MeshStandardMaterial({ color: 0x7a4a2c, roughness: .8, metalness: .3 }),
  sand: new THREE.MeshStandardMaterial({ color: 0xa68d5f, roughness: 1 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x4a6b2f, roughness: 1 }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x5a4230, roughness: 1 }),
  stripe: new THREE.MeshStandardMaterial({ color: 0xd8b13a, roughness: .8 }),
};

/* ================= Construção do mapa ================= */
const colliders = []; // {minX,maxX,minZ,maxZ}
function box(x, y, z, w, h, d, mat, collide = true, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  scene.add(m);
  if (collide) colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  return m;
}
function cyl(x, y, z, r, h, mat, collide = true) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 14), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  scene.add(m);
  if (collide) colliders.push({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r });
  return m;
}

/* Chão + calçadas + faixas da avenida central */
{
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(150, 150), MAT.asphalt);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const walkMat = new THREE.MeshStandardMaterial({ color: 0x8f8578, roughness: 1 });
  for (const sx of [-8.6, 8.6]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(3.4, .14, 118), walkMat);
    walk.position.set(sx, .07, 0); walk.receiveShadow = true; scene.add(walk);
  }
  for (let z = -54; z <= 54; z += 6) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(.32, 3), MAT.stripe);
    stripe.rotation.x = -Math.PI / 2; stripe.position.set(0, .02, z);
    stripe.receiveShadow = true; scene.add(stripe);
  }
}

/* Prédios: blocos entre as ruas (avenida x=0, laterais x=±32, travessas z=0/±24) */
const facades = [MAT.facadeA, MAT.facadeB, MAT.facadeC];
let facadeIdx = 0;
function building(x, z, w, d, h) {
  const mat = facades[facadeIdx++ % facades.length];
  const mats = [mat, mat, MAT.roof, MAT.roof, mat, mat];
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
  m.position.set(x, h / 2, z);
  m.castShadow = true; m.receiveShadow = true;
  scene.add(m);
  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  // caixa d'água / AC no topo e toldo na base
  box(x + w / 4, h + .7, z - d / 4, 2.2, 1.4, 2.2, MAT.metal, false);
  const awn = box(x, 3.1, z + (z > 0 ? -d / 2 - .8 : d / 2 + .8), Math.min(w - 2, 9), .16, 1.7,
    new THREE.MeshStandardMaterial({ color: facadeIdx % 2 ? 0x8a3324 : 0x24506e, roughness: .85 }), false);
  awn.rotation.x = z > 0 ? .32 : -.32;
  return m;
}
for (const bx of [-18, 18]) for (const bz of [-36, -12, 12, 36]) {
  building(bx, bz, 15, 15, 10 + Math.random() * 8);
}
for (const bx of [-46, 46]) for (const bz of [-36, -12, 12, 36]) {
  building(bx, bz, 15, 15, 13 + Math.random() * 10);
}
/* Muros do perímetro */
box(0, 3, -60, 124, 6, 2, MAT.concrete);
box(0, 3, 60, 124, 6, 2, MAT.concrete);
box(-60, 3, 0, 2, 6, 124, MAT.concrete);
box(60, 3, 0, 2, 6, 124, MAT.concrete);

/* Ponte / passarela sobre a avenida (como no print) */
{
  const deckY = 7.2;
  box(0, deckY, -14, 74, .8, 5.4, MAT.concrete, false);
  box(0, deckY + 1.15, -16.6, 74, .14, .14, MAT.metal, false);
  box(0, deckY + 1.15, -11.4, 74, .14, .14, MAT.metal, false);
  for (let x = -36; x <= 36; x += 4) {
    box(x, deckY + .55, -16.6, .1, 1.1, .1, MAT.metal, false, false);
    box(x, deckY + .55, -11.4, .1, 1.1, .1, MAT.metal, false, false);
  }
  for (const px of [-26, -9.5, 9.5, 26]) box(px, deckY / 2, -14, 1.8, deckY, 3.6, MAT.concrete);
  // torrezinha de observação
  box(-20, deckY + 2.2, -14, 5, 3.6, 4.6, MAT.facadeB, false);
  box(-20, deckY + 4.4, -14, 5.8, .5, 5.4, MAT.roof, false);
}

/* Placas A e B */
function sign(letter, bg, x, y, z, ry) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6),
    new THREE.MeshStandardMaterial({ map: signTex(letter, bg), roughness: .7 }));
  m.position.set(x, y, z); m.rotation.y = ry;
  scene.add(m);
  box(x, y / 2 - .4, z, .16, y, .16, MAT.metal, false);
}
sign('B', '#e65100', 10.6, 4.4, -6, -Math.PI / 2);
sign('A', '#1565c0', 10.6, 3.4, 4, -Math.PI / 2);
sign('A', '#1565c0', -10.6, 4.4, 30, Math.PI / 2);
sign('B', '#e65100', -10.6, 4.4, -34, Math.PI / 2);
sign('B', '#e65100', 30, 4.4, -22, Math.PI);
sign('A', '#1565c0', -30, 4.4, 22, 0);

/* Contêineres azuis, caixas, barreiras, sacos de areia, barris */
const propPlacements = []; // props procedurais que serão trocados por modelos GLB quando carregarem
function container(x, z, ry = 0) {
  const m = box(x, 1.45, z, 2.6, 2.9, 7.2, MAT.container, false);
  m.rotation.y = ry;
  const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
  const hw = (2.6 * c + 7.2 * s) / 2, hd = (2.6 * s + 7.2 * c) / 2;
  colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
}
container(7.6, 16);            // o contêiner azul do print (direita)
container(-7.6, -26);
container(28, -8, Math.PI / 2);
container(-28, 10, Math.PI / 2);
container(7.6, -40);
container(7.6, 38);

function crate(x, z, s = 1.5, y = null) {
  const m = box(x, (y === null ? s / 2 : y), z, s, s, s, MAT.wood);
  propPlacements.push({ kind: 'crate', obj: m, x, z, ry: 0, w: s, h: s, baseY: (y === null ? 0 : y - s / 2) });
}
crate(-6.8, 10); crate(-6.8, 11.7); crate(-6.8, 10.8, 1.3, 2.15);
crate(6.6, -2); crate(6.6, -.3);
crate(-6.6, -18); crate(6.8, 30); crate(6.8, 31.7);
crate(-30, -14); crate(30, 16); crate(-14, 24); crate(14, -24);
crate(-6.8, 38); crate(-6.8, 39.7); barrier(-6.9, 33);
crate(0, 24, 1.6); crate(-1.8, 24, 1.6);
crate(0, -24, 1.6); crate(1.8, -24, 1.6);

function barrier(x, z, ry = 0) {
  const m = box(x, .65, z, 2.6, 1.3, .7, MAT.concrete, false);
  m.rotation.y = ry;
  const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
  const hw = (2.6 * c + .7 * s) / 2, hd = (2.6 * s + .7 * c) / 2;
  colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
  propPlacements.push({ kind: 'barrier', obj: m, x, z, ry, w: 2.6, h: 1.3, baseY: 0 });
}
barrier(-6.9, 20); barrier(-6.9, 22.8);
barrier(6.9, -12); barrier(-3.4, 0); barrier(3.4, 0);
barrier(-32, 6, Math.PI / 2); barrier(32, -6, Math.PI / 2);
barrier(-16, -24); barrier(16, 24);

function sandbags(x, z, ry = 0) {
  const g = new THREE.Group();
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 5 - (row === 2 ? 1 : 0); i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(.42, 8, 6), MAT.sand);
      s.scale.set(1.25, .55, .8);
      s.position.set(-1.1 + i * .55 + (row % 2) * .24, .24 + row * .34, 0);
      s.castShadow = true; s.receiveShadow = true;
      g.add(s);
    }
  g.position.set(x, 0, z); g.rotation.y = ry;
  scene.add(g);
  colliders.push({ minX: x - 1.5, maxX: x + 1.5, minZ: z - .55, maxZ: z + .55 });
  propPlacements.push({ kind: 'sandbags', obj: g, x, z, ry, w: 3, h: 1.05, baseY: 0 });
}
sandbags(-6.6, 5); sandbags(6.6, -20); sandbags(-6.6, -34);
sandbags(32, 20, Math.PI / 2); sandbags(-32, -20, Math.PI / 2);

for (const [x, z] of [[5.9, 11], [6.7, 11.2], [-5.9, -8], [29, 2], [-29, -2], [5.9, 42], [-5.9, -42]]) {
  const m = cyl(x, .55, z, .42, 1.1, MAT.rust);
  propPlacements.push({ kind: 'barrel', obj: m, x, z, ry: Math.random() * 3, w: .84, h: 1.1, baseY: 0 });
}

/* Postes de luz, árvores, skyline distante */
function lamp(x, z) {
  cyl(x, 3.4, z, .09, 6.8, MAT.metal, false);
  const head = box(x, 6.9, z, .9, .18, .4,
    new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffc37a, emissiveIntensity: 1.6 }), false, false);
  head.rotation.z = .12;
}
for (const z of [-42, -18, 6, 30]) { lamp(-8.8, z); lamp(8.8, z + 12); }
function tree(x, z) {
  cyl(x, 1.1, z, .22, 2.2, MAT.trunk);
  const c1 = new THREE.Mesh(new THREE.SphereGeometry(1.7, 10, 8), MAT.leaf);
  c1.position.set(x, 3.4, z); c1.castShadow = true; scene.add(c1);
  const c2 = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 8), MAT.leaf);
  c2.position.set(x + .8, 4.3, z + .4); c2.castShadow = true; scene.add(c2);
}
tree(-11.5, 30); tree(11.5, -30); tree(-40, 0); tree(40, 0); tree(-11.5, -44); tree(40, 30); tree(-40, -30);
for (let i = 0; i < 26; i++) {
  const a = (i / 26) * Math.PI * 2;
  const r = 105 + Math.random() * 45;
  const h = 16 + Math.random() * 34;
  const m = new THREE.Mesh(new THREE.BoxGeometry(13, h, 13),
    new THREE.MeshStandardMaterial({ color: 0x8a6f5c, roughness: 1 }));
  m.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
  scene.add(m);
}

/* ================= Áudio sintetizado ================= */
const AudioSys = {
  ctx: null, master: null, muted: false,
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const comp = this.ctx.createDynamicsCompressor();
      comp.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(comp);
      if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch (e) {} }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.9;
  },
  noiseBuf() {
    if (!this._nb) {
      const len = this.ctx.sampleRate;
      this._nb = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this._nb.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return this._nb;
  },
  burst({ dur = .12, freq = 1800, q = .7, gain = .5, type = 'bandpass', pan = 0, when = 0, slideTo = null }) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf();
    src.playbackRate.value = .9 + Math.random() * .2;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(.001, t + dur);
    let out = g;
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1);
      g.connect(p); out = p;
    }
    src.connect(f); f.connect(g); out.connect(this.master);
    src.start(t); src.stop(t + dur + .05);
  },
  tone({ freq = 440, dur = .1, gain = .2, type = 'sine', when = 0, slideTo = null }) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + .05);
  },
  shot(weapon = 'm4', dist = 0, pan = 0) {
    const vol = clamp(1 - dist / 85, .06, 1);
    if (weapon === 'awp') {
      this.burst({ dur: .5, freq: 900, slideTo: 140, gain: .95 * vol, pan });
      this.tone({ freq: 110, slideTo: 42, dur: .42, gain: .8 * vol, type: 'triangle' });
    } else if (weapon === 'deagle') {
      this.burst({ dur: .22, freq: 1400, slideTo: 300, gain: .8 * vol, pan });
      this.tone({ freq: 150, slideTo: 55, dur: .2, gain: .6 * vol, type: 'triangle' });
    } else {
      this.burst({ dur: .14, freq: 2100, slideTo: 420, gain: .62 * vol, pan });
      this.tone({ freq: 180, slideTo: 70, dur: .11, gain: .45 * vol, type: 'triangle' });
    }
  },
  dryFire() { this.burst({ dur: .05, freq: 3200, gain: .18 }); },
  reload(weapon = 'm4') {
    // trava -> pente sai -> pente entra -> ferrolho
    const s = weapon === 'awp' ? 1.5 : weapon === 'deagle' ? .72 : 1;
    this.burst({ dur: .06, freq: 2600, gain: .3, when: .08 * s });
    this.burst({ dur: .09, freq: 1500, slideTo: 700, gain: .34, when: .34 * s });
    this.burst({ dur: .07, freq: 1900, gain: .3, when: .72 * s });
    this.burst({ dur: .1, freq: 1100, slideTo: 2400, gain: .42, when: 1.12 * s });
    this.burst({ dur: .06, freq: 2900, gain: .36, when: 1.34 * s });
  },
  step(run = false) {
    this.burst({ dur: .09, freq: run ? 520 : 420, slideTo: 160, gain: run ? .2 : .14, type: 'lowpass' });
  },
  hit(head) {
    this.tone({ freq: head ? 1560 : 980, dur: .07, gain: .22, type: 'square' });
    if (head) this.tone({ freq: 2090, dur: .12, gain: .18, type: 'square', when: .05 });
  },
  hurt() { this.tone({ freq: 220, slideTo: 130, dur: .16, gain: .3, type: 'sawtooth' }); },
  jump() { this.burst({ dur: .08, freq: 700, slideTo: 300, gain: .1, type: 'lowpass' }); },
  land() { this.burst({ dur: .12, freq: 380, slideTo: 120, gain: .22, type: 'lowpass' }); },
  buy() { this.tone({ freq: 880, dur: .09, gain: .2 }); this.tone({ freq: 1320, dur: .14, gain: .2, when: .08 }); },
  explosion(dist = 0) {
    const vol = clamp(1 - dist / 70, .08, 1);
    this.burst({ dur: .9, freq: 700, slideTo: 60, gain: 1 * vol, type: 'lowpass' });
    this.tone({ freq: 90, slideTo: 34, dur: .8, gain: .9 * vol, type: 'triangle' });
  },
  ui() { this.tone({ freq: 660, dur: .06, gain: .12 }); },
};
addEventListener('pointerdown', () => AudioSys.unlock(), { passive: true });

/* ================= Arma em primeira pessoa ================= */
const gunMetal = new THREE.MeshStandardMaterial({ color: 0x3a4046, roughness: .38, metalness: .75 });
const gunDark = new THREE.MeshStandardMaterial({ color: 0x262a2f, roughness: .5, metalness: .6 });
const camoMat = new THREE.MeshStandardMaterial({ color: 0x4c5340, roughness: .95 });
const gloveMat = new THREE.MeshStandardMaterial({ color: 0x3a3f33, roughness: .9 });
function gbox(parent, x, y, z, w, h, d, mat = gunMetal, rx = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.x = rx;
  parent.add(m);
  return m;
}
function buildViewGun(kind) {
  const g = new THREE.Group();
  let mag = null, muzzle = null;
  if (kind === 'deagle') {
    gbox(g, 0, .02, -.1, .045, .07, .3);                    // ferrolho
    gbox(g, 0, -.015, -.22, .035, .045, .1, gunDark);       // cano
    gbox(g, 0, -.1, .02, .042, .17, .07, gunDark, .22);    // empunhadura
    mag = gbox(g, 0, -.13, .015, .036, .12, .055, gunMetal, .22);
    gbox(g, 0, .07, -.24, .012, .035, .012, gunDark);       // mira
    muzzle = new THREE.Object3D(); muzzle.position.set(0, .01, -.3); g.add(muzzle);
  } else {
    const long = kind === 'awp';
    gbox(g, 0, 0, .02, .055, .085, .34);                                // caixa da culatra
    gbox(g, 0, .055, -.02, .04, .028, .4, gunDark);                     // trilho
    for (let i = 0; i < 7; i++) gbox(g, 0, .072, -.18 + i * .055, .046, .012, .02, gunDark);
    gbox(g, 0, -.01, -.34, .05, .07, .34, gunDark);                     // guarda-mão
    for (let i = 0; i < 5; i++) gbox(g, 0, -.052, -.46 + i * .07, .056, .014, .03, gunMetal);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.013, .013, long ? .42 : .2, 10), gunMetal);
    barrel.rotation.x = Math.PI / 2; barrel.position.set(0, .008, long ? -.72 : -.6); g.add(barrel);
    gbox(g, 0, .008, long ? -.94 : -.71, .034, .034, .07, gunDark);     // freio de boca
    gbox(g, 0, -.1, .1, .04, .14, .055, gunDark, .3);                   // pistol grip
    gbox(g, 0, -.015, .3, .05, .09, .26, gunDark);                      // coronha
    gbox(g, 0, -.075, .38, .052, .13, .05, gunDark);                    // soleira
    mag = new THREE.Group(); mag.position.set(0, -.05, -.06); g.add(mag);
    gbox(mag, 0, -.07, 0, .04, .15, .065, gunMetal, .12);
    gbox(mag, 0, -.155, .018, .04, .05, .06, gunDark, .3);
    if (long) { // luneta
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, .24, 14), gunDark);
      scope.rotation.x = Math.PI / 2; scope.position.set(0, .115, -.02); g.add(scope);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(.026, 14),
        new THREE.MeshBasicMaterial({ color: 0x7fd4ff }));
      lens.position.set(0, .115, -.145); lens.rotation.y = Math.PI; g.add(lens);
      gbox(g, 0, .075, .05, .03, .05, .03, gunDark);
      gbox(g, 0, .075, -.09, .03, .05, .03, gunDark);
    } else { // red dot
      gbox(g, 0, .1, -.08, .045, .07, .09, gunDark);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(.006, 10),
        new THREE.MeshBasicMaterial({ color: 0xff2222 }));
      dot.position.set(0, .105, -.035); dot.rotation.y = Math.PI; g.add(dot);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(.034, .05),
        new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: .28, side: THREE.DoubleSide }));
      glass.position.set(0, .1, -.04); g.add(glass);
    }
    muzzle = new THREE.Object3D(); muzzle.position.set(0, .008, long ? -1 : -.76); g.add(muzzle);
  }
  // mãos com luva + mangas camufladas
  const handR = new THREE.Group(); handR.name = 'hand'; handR.position.set(.01, -.13, kind === 'deagle' ? .03 : .1); g.add(handR);
  const gloveR = new THREE.Mesh(new THREE.SphereGeometry(.045, 10, 8), gloveMat);
  gloveR.scale.set(.85, 1.15, 1.1); handR.add(gloveR);
  const sleeveR = new THREE.Mesh(new THREE.CylinderGeometry(.03, .037, .2, 10), camoMat);
  sleeveR.position.set(.13, -.3, .3); sleeveR.rotation.x = 1.25; sleeveR.rotation.z = -.25; handR.add(sleeveR);
  if (kind !== 'deagle') {
    const handL = new THREE.Group(); handL.name = 'hand'; handL.position.set(-.01, -.075, -.36); g.add(handL);
    const gloveL = new THREE.Mesh(new THREE.SphereGeometry(.046, 10, 8), gloveMat);
    gloveL.scale.set(.9, .8, 1.35); handL.add(gloveL);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.CapsuleGeometry(.011, .035, 3, 6), gloveMat);
      f.position.set(-.032, .01, -.045 + i * .026); f.rotation.z = 1.15; handL.add(f);
    }
    const sleeveL = new THREE.Mesh(new THREE.CylinderGeometry(.029, .036, .19, 10), camoMat);
    sleeveL.position.set(-.16, -.28, .22); sleeveL.rotation.x = 1.15; sleeveL.rotation.z = .4; handL.add(sleeveL);
  }
  // clarão do disparo
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(.34, .34),
    new THREE.MeshBasicMaterial({ color: 0xffc65c, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  flash.position.copy(muzzle.position); flash.position.z -= .06;
  g.add(flash);
  const flash2 = flash.clone(); flash2.rotation.z = Math.PI / 2; g.add(flash2);
  // deslocamento extra só no retrato (pistola é curta e ficaria no centro)
  const portraitOffset = kind === 'deagle' ? { x: .055, y: -.06 } : kind === 'awp' ? { x: -.015, y: .01 } : { x: 0, y: 0 };
  return { group: g, mag, muzzle, flash, flash2, kind, portraitOffset };
}
const gunRig = new THREE.Group();
/* Layout responsivo da arma: no retrato o FOV horizontal encolhe muito
   (aspecto ~0,46), então a arma recua, encolhe e vem p/ o centro-direita
   p/ caber inteira no canto inferior direito sem cortar na borda.
   Em paisagem/PC (aspecto >= 1,5) vale o layout original. */
const gunLayout = { x: .23, y: -.23, z: -.5, scale: .88, adsY: -.155, portrait: 0 };
let adsBlend = 0;
function updateGunLayout() {
  const aspect = innerWidth / Math.max(innerHeight, 1);
  let t = clamp((aspect - .6) / .9, 0, 1); // 0 = retrato, 1 = paisagem/PC
  t = t * t * (3 - 2 * t);
  gunLayout.portrait = 1 - t;
  gunLayout.x = lerp(.13, .23, t);
  gunLayout.y = lerp(-.3, -.23, t);
  gunLayout.z = lerp(-.75, -.5, t);
  gunLayout.scale = lerp(.62, .88, t);
  gunLayout.adsY = lerp(-.12, -.155, t);
  gunRig.scale.setScalar(gunLayout.scale);
}
updateGunLayout();
addEventListener('resize', updateGunLayout);
gunRig.position.set(gunLayout.x, gunLayout.y, gunLayout.z);
const gunFill = new THREE.PointLight(0xffd9b0, 4.2, 3);
gunFill.position.set(.35, .25, .15);
camera.add(gunFill);
camera.add(gunRig);
const viewGuns = { m4: buildViewGun('m4'), awp: buildViewGun('awp'), deagle: buildViewGun('deagle') };
for (const k in viewGuns) { viewGuns[k].group.visible = k === 'm4'; gunRig.add(viewGuns[k].group); }
const muzzleLight = new THREE.PointLight(0xffb35c, 0, 9);
scene.add(muzzleLight);

/* ================= Soldado 3D (bots e jogadores) ================= */
function nameSprite(name, team) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 56;
  const g = c.getContext('2d');
  g.font = '900 34px Arial'; g.textAlign = 'center';
  g.fillStyle = 'rgba(0,0,0,.45)';
  const w = g.measureText(name).width + 22;
  g.fillRect(128 - w / 2, 6, w, 44);
  g.fillStyle = team === 'alpha' ? '#82c7ff' : '#ffb74d';
  g.fillText(name, 128, 41);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  sp.scale.set(1.7, .37, 1); sp.position.y = 2.12;
  return sp;
}
function buildSoldier(team, name) {
  const accent = new THREE.MeshStandardMaterial({ color: team === 'alpha' ? 0x1565c0 : 0xe65100, roughness: .8 });
  const uniform = new THREE.MeshStandardMaterial({ color: team === 'alpha' ? 0x66755e : 0x8a7554, roughness: .95 });
  const vest = new THREE.MeshStandardMaterial({ color: 0x2e332a, roughness: .9 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xc79b78, roughness: .8 });
  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = .98; root.add(hips);
  function part(parent, x, y, z, w, h, d, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = true;
    parent.add(m); return m;
  }
  // pernas (pivot no quadril)
  const legs = [];
  for (const sx of [-.13, .13]) {
    const leg = new THREE.Group(); leg.position.set(sx, 0, 0); hips.add(leg);
    part(leg, 0, -.26, 0, .17, .52, .19, uniform);
    part(leg, 0, -.68, 0, .15, .36, .17, uniform);
    part(leg, 0, -.93, -.05, .16, .11, .3, vest); // bota
    legs.push(leg);
  }
  part(hips, 0, .06, 0, .42, .2, .26, uniform);              // cintura
  const torso = new THREE.Group(); torso.position.y = .14; hips.add(torso);
  part(torso, 0, .3, 0, .47, .58, .28, uniform);             // tronco
  part(torso, 0, .3, -.03, .5, .46, .34, vest);              // colete
  part(torso, 0, .42, -.21, .34, .1, .03, accent);           // faixa do time
  part(torso, 0, .3, .24, .36, .44, .16, vest);              // mochila
  for (let i = 0; i < 3; i++) part(torso, -.13 + i * .13, .13, -.21, .1, .14, .04, vest); // bolsos
  // braços segurando o rifle (apontando para -z)
  const armR = new THREE.Group(); armR.position.set(.3, .52, 0); torso.add(armR);
  const aR = part(armR, 0, -.2, -.06, .14, .44, .15, uniform); aR.rotation.x = -.7;
  part(armR, -.05, -.36, -.3, .11, .11, .13, gloveMat);
  const armL = new THREE.Group(); armL.position.set(-.3, .52, 0); torso.add(armL);
  const aL = part(armL, .04, -.18, -.16, .14, .44, .15, uniform); aL.rotation.x = -1.15; aL.rotation.z = -.35;
  part(armL, .16, -.3, -.52, .11, .11, .13, gloveMat);
  part(torso, .31, .58, 0, .17, .14, .2, accent);            // ombreira
  part(torso, -.31, .58, 0, .17, .14, .2, accent);
  // rifle nas mãos
  const rifle = new THREE.Group(); rifle.position.set(.08, .34, -.34); torso.add(rifle);
  part(rifle, 0, 0, 0, .06, .09, .42, gunMetal);
  part(rifle, 0, -.01, -.42, .05, .07, .42, gunDark);
  part(rifle, 0, -.13, -.05, .045, .18, .07, gunMetal);
  part(rifle, 0, .08, -.1, .045, .07, .1, gunDark);
  // cabeça + capacete
  const headG = new THREE.Group(); headG.position.y = .78; torso.add(headG);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.145, 14, 12), skin);
  head.position.y = .1; head.castShadow = true; headG.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(.165, 14, 10, 0, Math.PI * 2, 0, Math.PI * .55), vest);
  helmet.position.y = .13; helmet.castShadow = true; headG.add(helmet);
  part(headG, 0, .16, -.13, .2, .05, .1, vest);              // aba do capacete
  part(headG, 0, .08, -.14, .19, .06, .03, gunDark);         // óculos
  const procParts = [...root.children];
  root.add(nameSprite(name, team));
  const ring = new THREE.Mesh(new THREE.RingGeometry(.42, .52, 24),
    new THREE.MeshBasicMaterial({ color: team === 'alpha' ? 0x42a5f5 : 0xff9800, transparent: true, opacity: .75, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .03;
  root.add(ring);
  return { root, legs, torso, armR, armL, headG, procParts, team, phase: Math.random() * 6, mixer: null, actions: null, currentAction: null };
}


/* ================= Modelos 3D livres (GLB) =================
   Sketchfab exige conta/token p/ download (API responde 401 sem autenticação),
   então usamos equivalentes CC0 do Poly Pizza/Quaternius. Créditos no menu/README.
   Se um GLB falhar, o modelo procedural continua visível (fallback). */
const MODEL_FILES = {
  rifle: 'models/rifle.glb', sniper: 'models/sniper.glb', pistol: 'models/pistol.glb',
  swat: 'models/swat.glb', crate: 'models/crate.glb', barrier: 'models/barrier.glb',
  sandbags: 'models/sandbags.glb', barrel: 'models/barrel.glb',
};
const modelTemplates = {}; // kind -> {scene, animations}
function normalizeModel(obj, targetH) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const scale = targetH / Math.max(size.y, .0001);
  obj.scale.setScalar(scale);
  obj.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  const wrap = new THREE.Group();
  wrap.add(obj);
  wrap.userData.size = size.multiplyScalar(scale);
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return wrap;
}
function cloneModel(kind) {
  const t = modelTemplates[kind];
  if (!t) return null;
  return THREE.SkeletonUtils && t.animations.length
    ? THREE.SkeletonUtils.clone(t.scene)
    : t.scene.clone(true);
}
function applyPropModels() {
  for (const pl of propPlacements) {
    const raw = cloneModel(pl.kind);
    if (!raw) continue;
    const wrap = normalizeModel(raw, pl.h);
    if (wrap.userData.size.x > 0) wrap.scale.x = pl.w / wrap.userData.size.x; // largura = collider
    wrap.position.set(pl.x, pl.baseY, pl.z);
    wrap.rotation.y = pl.ry;
    scene.add(wrap);
    pl.obj.visible = false;
  }
}
function applyViewGunModels() {
  const conf = { m4: ['rifle', .92], awp: ['sniper', 1.18], deagle: ['pistol', .42] };
  for (const kind in conf) {
    const [model, len] = conf[kind];
    const raw = cloneModel(model);
    if (!raw) continue;
    const box = new THREE.Box3().setFromObject(raw);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const scale = len / Math.max(size.x, size.z, .0001);
    raw.scale.setScalar(scale);
    raw.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
    const wrap = new THREE.Group();
    wrap.add(raw);
    wrap.rotation.y = Math.PI / 2; // cano (+x do modelo) aponta p/ -z (frente)
    wrap.position.set(0, kind === 'deagle' ? -.01 : .005, kind === 'awp' ? -.22 : -.14);
    const vg = viewGuns[kind];
    for (const child of [...vg.group.children]) {
      if (child.name !== 'hand' && child !== vg.flash && child !== vg.flash2) child.visible = false;
    }
    vg.group.add(wrap);
    vg.glb = wrap;
  }
}
function attachSoldierModel(soldier) {
  if (soldier.mixer || !modelTemplates.swat) return;
  const raw = cloneModel('swat');
  if (!raw) return;
  // tinge o uniforme pela cor do time
  const tint = new THREE.Color(soldier.team === 'alpha' ? 0x5b7fa6 : 0xa67c52);
  raw.traverse((o) => {
    if (o.isMesh && o.material) {
      o.material = o.material.clone();
      if (o.material.name && o.material.name.startsWith('Swat')) o.material.color.lerp(tint, .55);
    }
  });
  // o SWAT já vem em metros (~1,75 m, pés no y=0); Box3 de skinned mesh não é confiável
  const wrap = new THREE.Group();
  wrap.add(raw);
  wrap.scale.setScalar(1.04);
  wrap.rotation.y = Math.PI; // modelo olha p/ +z; no jogo a frente é -z
  raw.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  soldier.root.add(wrap);
  for (const part of soldier.procParts) part.visible = false;
  // rifle GLB nas mãos (frente do tronco)
  const rifleRaw = cloneModel('rifle');
  if (rifleRaw) {
    const rb = new THREE.Box3().setFromObject(rifleRaw);
    const rs = rb.getSize(new THREE.Vector3());
    const rc = rb.getCenter(new THREE.Vector3());
    const rScale = .78 / Math.max(rs.x, rs.z, .0001);
    rifleRaw.scale.setScalar(rScale);
    rifleRaw.position.set(-rc.x * rScale, -rc.y * rScale, -rc.z * rScale);
    const rifleWrap = new THREE.Group();
    rifleWrap.add(rifleRaw);
    rifleWrap.rotation.y = Math.PI / 2;
    rifleWrap.position.set(.1, 1.28, -.38);
    soldier.root.add(rifleWrap);
  }
  const mixer = new THREE.AnimationMixer(raw);
  const byName = {};
  for (const clip of modelTemplates.swat.animations) {
    byName[clip.name.split('|').pop()] = mixer.clipAction(clip);
  }
  soldier.mixer = mixer;
  soldier.actions = byName;
  soldier.currentAction = byName.Idle_Gun || byName.Walk || null;
  if (soldier.currentAction) soldier.currentAction.play();
}
function loadModels() {
  if (!THREE.GLTFLoader) return;
  const loader = new THREE.GLTFLoader();
  const jobs = Object.entries(MODEL_FILES).map(([kind, url]) =>
    loader.loadAsync(url)
      .then((g) => { modelTemplates[kind] = { scene: g.scene, animations: g.animations || [] }; })
      .catch((e) => console.warn('Modelo não carregou (fallback procedural):', kind, e && e.message)));
  Promise.allSettled(jobs).then(() => {
    try { applyPropModels(); } catch (e) { console.warn('props GLB', e); }
    try { applyViewGunModels(); } catch (e) { console.warn('arma GLB', e); }
    for (const r of remotes.values()) { try { attachSoldierModel(r.soldier); } catch (e) { console.warn('soldado GLB', e); } }
    console.log('Modelos GLB carregados:', Object.keys(modelTemplates).join(', '));
  });
}
loadModels();

/* ================= Estado do jogador / armas ================= */
const WEAPONS = {
  m4:     { label: 'M4A1 · AUTOMÁTICO', mag: 30, reserve: 90, dmg: 26, headMul: 2.4, rpm: 640, auto: true,  reload: 2.1, spread: .012, kick: .011 },
  awp:    { label: 'AWP · FERROLHO',    mag: 5,  reserve: 30, dmg: 108, headMul: 1.6, rpm: 42,  auto: false, reload: 3.1, spread: .0006, kick: .05 },
  deagle: { label: 'DESERT EAGLE',      mag: 7,  reserve: 35, dmg: 52, headMul: 2.2, rpm: 220, auto: false, reload: 1.6, spread: .006, kick: .03 },
};
const player = {
  joined: false, id: null, team: 'alpha', name: 'Jogador', room: 'GERAL',
  pos: new THREE.Vector3(0, 0, 48), velY: 0, onGround: true,
  yaw: 0, pitch: 0, hp: 100, armor: 100, alive: true,
  money: 800, nades: 1, kills: 0,
  primary: 'm4', secondary: null, current: 'm4',
  ammo: { m4: { mag: 30, res: 90 }, awp: { mag: 5, res: 30 }, deagle: { mag: 7, res: 35 } },
  reloadingUntil: 0, reloadStart: 0, lastShot: 0, firing: false, aiming: false,
  bobPhase: 0, recoil: 0, stepAcc: 0,
};
const remotes = new Map(); // id -> {data, soldier, tx,ty,tz,tyaw}
let score = { alpha: 0, bravo: 0 };
let matchEndsAt = Date.now() + 5 * 60 * 1000;
let humansOnline = 1;

function toast(msg, ms = 2600) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast._h);
  toast._h = setTimeout(() => t.classList.add('hidden'), ms);
}
function centerMsg(msg, ms = 2200) {
  const el = $('centerMsg');
  el.textContent = msg;
  clearTimeout(centerMsg._h);
  centerMsg._h = setTimeout(() => { el.textContent = ''; }, ms);
}
function updateHUD() {
  $('hpNum').textContent = Math.max(0, Math.round(player.hp));
  $('hpBar').style.width = clamp(player.hp, 0, 100) + '%';
  $('armorNum').textContent = Math.max(0, Math.round(player.armor));
  $('armorBar').style.width = clamp(player.armor, 0, 100) + '%';
  const a = player.ammo[player.current];
  $('ammoMag').textContent = a.mag;
  $('ammoRes').textContent = '/ ' + a.res;
  $('weaponName').textContent = WEAPONS[player.current].label;
  $('money').textContent = '$' + player.money;
  $('nades').textContent = player.nades;
  $('scoreAlpha').textContent = score.alpha;
  $('scoreBravo').textContent = score.bravo;
  $('roomChip').textContent = 'Sala ' + player.room + ' · ' + humansOnline + ' online';
}
function switchWeapon(kind) {
  if (!kind || player.current === kind) return;
  if (kind !== player.primary && kind !== player.secondary) return;
  player.current = kind;
  player.reloadingUntil = 0;
  for (const k in viewGuns) viewGuns[k].group.visible = k === kind;
  AudioSys.burst({ dur: .06, freq: 2400, gain: .22 });
  updateHUD();
}

/* ================= Rede (WebSocket + reconexão) ================= */
let ws = null, wsOpen = false, reconnectTimer = null, wantJoin = false;
function wsUrl() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return proto + '//' + location.host;
}
function connect() {
  ws = new WebSocket(wsUrl());
  ws.onopen = () => {
    wsOpen = true;
    setConn(true);
    if (wantJoin) sendJoin();
  };
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    handleMsg(m);
  };
  ws.onclose = () => {
    wsOpen = false;
    setConn(false);
    if (wantJoin) {
      $('menuStatus').textContent = 'Conexão caiu — reconectando…';
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connect, 2000);
    }
  };
  ws.onerror = () => { try { ws.close(); } catch (e) {} };
}
function setConn(ok) {
  const el = $('connStatus');
  el.textContent = ok ? '● online' : '● reconectando…';
  el.className = ok ? 'ok' : 'bad';
}
function send(obj) { if (wsOpen) ws.send(JSON.stringify(obj)); }
function sendJoin() {
  send({ t: 'join', name: player.name, room: player.room });
}
function joinGame(room) {
  AudioSys.unlock();
  player.name = ($('nick').value || '').trim() || 'Jogador' + Math.floor(100 + Math.random() * 900);
  player.room = (room || $('roomCode').value || 'GERAL').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16) || 'GERAL';
  try { localStorage.setItem('sp-nick', player.name); } catch (e) {}
  history.replaceState(null, '', '#sala=' + player.room);
  wantJoin = true;
  $('menuStatus').textContent = 'Entrando na sala ' + player.room + '…';
  if (!ws) connect();
  else if (wsOpen) sendJoin();
}
function handleMsg(m) {
  if (m.t === 'welcome') {
    player.id = m.id; player.team = m.team; player.room = m.room;
    player.pos.set(m.x, 0, m.z); player.yaw = m.yaw; player.pitch = 0;
    player.hp = 100; player.armor = 100; player.alive = true;
    score = m.score; matchEndsAt = m.endsAt; humansOnline = m.humans;
    player.joined = true;
    $('menu').classList.add('hidden');
    $('hud').classList.remove('hidden');
    if (isTouch) $('touchUI').classList.remove('hidden');
    centerMsg('Você é do time ' + (player.team === 'alpha' ? '🔵 ALPHA' : '🟠 BRAVO'));
    toast('Sala ' + player.room + ' · toque em 🔗 Convite pra chamar os amigos');
    updateHUD();
    if (!isTouch) (canvas.requestPointerLock && canvas.requestPointerLock() || Promise.resolve()).catch(()=>{});
  } else if (m.t === 'snap') {
    score = m.score; matchEndsAt = m.endsAt; humansOnline = m.humans;
    const seen = new Set();
    for (const p of m.players) {
      if (p.id === player.id) {
        if (player.alive) { player.hp = p.hp; }
        player.kills = p.kills;
        continue;
      }
      seen.add(p.id);
      let r = remotes.get(p.id);
      if (!r) {
        const soldier = buildSoldier(p.team, p.name);
        try { attachSoldierModel(soldier); } catch (e) { console.warn('soldado GLB', e); }
        soldier.root.position.set(p.x, p.y, p.z);
        scene.add(soldier.root);
        r = { data: p, soldier, tx: p.x, ty: p.y, tz: p.z, tyaw: p.yaw };
        remotes.set(p.id, r);
      }
      r.data = p; r.tx = p.x; r.ty = p.y; r.tz = p.z; r.tyaw = p.yaw;
      r.soldier.root.visible = p.alive;
    }
    for (const [id, r] of remotes) {
      if (!seen.has(id)) { scene.remove(r.soldier.root); remotes.delete(id); }
    }
    updateHUD();
  } else if (m.t === 'kill') {
    addFeed(m);
    if (m.killerId === player.id) {
      player.money += m.headshot ? 400 : 300;
      centerMsg(m.headshot ? '💥 HEADSHOT! +$400' : '☠ Abate! +$300', 1400);
      updateHUD();
    }
    if (m.victimId === player.id) {
      player.alive = false; player.hp = 0;
      centerMsg('☠ Você morreu — renascendo…', 2800);
      AudioSys.hurt();
      updateHUD();
    }
  } else if (m.t === 'hurt') {
    player.hp = m.hp; player.armor = m.armor;
    $('dmgVin').style.opacity = 1;
    setTimeout(() => { $('dmgVin').style.opacity = 0; }, 160);
    AudioSys.hurt();
    updateHUD();
  } else if (m.t === 'respawn') {
    player.pos.set(m.x, 0, m.z); player.yaw = m.yaw; player.pitch = 0;
    player.hp = 100; player.armor = 100; player.alive = true;
    const a = player.ammo[player.current];
    if (a.mag === 0 && a.res === 0) { a.mag = WEAPONS[player.current].mag; a.res = WEAPONS[player.current].reserve; }
    centerMsg('De volta à luta!', 1200);
    updateHUD();
  } else if (m.t === 'shot') {
    if (m.id === player.id) return;
    const d = Math.hypot(m.x - player.pos.x, m.z - player.pos.z);
    const ang = Math.atan2(-(m.x - player.pos.x), -(m.z - player.pos.z));
    let rel = ang - player.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    AudioSys.shot(m.weapon, d, Math.sin(rel) * .8);
    const r = remotes.get(m.id);
    if (r) r.flashAt = performance.now();
  } else if (m.t === 'nade') {
    explodeFx(m.x, m.z);
    const d = Math.hypot(m.x - player.pos.x, m.z - player.pos.z);
    AudioSys.explosion(d);
  } else if (m.t === 'join') {
    if (m.name !== player.name) toast('👋 ' + m.name + ' entrou na sala (' + m.humans + ' online)');
    humansOnline = m.humans; updateHUD();
  } else if (m.t === 'leave') {
    toast('👋 ' + m.name + ' saiu da sala');
    humansOnline = m.humans; updateHUD();
  } else if (m.t === 'round') {
    score = m.score; matchEndsAt = m.endsAt;
    centerMsg('🏁 Nova partida! Placar zerado', 2600);
    updateHUD();
  }
}
function addFeed(m) {
  const feed = $('feed');
  const div = document.createElement('div');
  const kc = m.killerTeam === 'alpha' ? 'a' : 'b';
  const vc = m.victimTeam === 'alpha' ? 'a' : 'b';
  div.innerHTML = `<span class="${kc}">${m.killer}</span> ${m.headshot ? '💥' : '🔫'} <span class="${vc}">${m.victim}</span>`;
  feed.prepend(div);
  while (feed.children.length > 5) feed.lastChild.remove();
  setTimeout(() => div.remove(), 5200);
}
/* envio de estado */
setInterval(() => {
  if (!player.joined || !wsOpen) return;
  send({
    t: 'state',
    x: +player.pos.x.toFixed(2), y: +player.pos.y.toFixed(2), z: +player.pos.z.toFixed(2),
    yaw: +player.yaw.toFixed(3), pitch: +player.pitch.toFixed(3),
    moving: keys.moving ? 1 : 0, weapon: player.current, armor: Math.round(player.armor),
  });
}, 66);

/* convite */
function inviteText() {
  const code = player.room || (($('roomCode').value || 'GERAL').toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'GERAL');
  const link = location.origin + location.pathname + '#sala=' + code;
  return '🔥 Bora jogar STRIKE POINT comigo! Entra no link e toca em ENTRAR NA SALA ' + code + ': ' + link;
}
async function copyInvite() {
  const text = inviteText();
  try {
    await navigator.clipboard.writeText(text);
    toast('🔗 Convite copiado! Cola no WhatsApp/Facebook');
  } catch (e) {
    prompt('Copie o convite:', text);
  }
}

/* ================= Controles ================= */
const keys = { f: 0, b: 0, l: 0, r: 0, run: false, moving: false };
let pointerLocked = false;
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
  if (!pointerLocked && player.joined && !isTouch && $('shop').classList.contains('hidden'))
    $('pause').classList.remove('hidden');
  else $('pause').classList.add('hidden');
});
canvas.addEventListener('click', () => {
  if (player.joined && !isTouch && !pointerLocked) canvas.requestPointerLock();
});
document.addEventListener('mousemove', (e) => {
  if (!pointerLocked || !player.joined) return;
  player.yaw -= e.movementX * .0021;
  player.pitch = clamp(player.pitch - e.movementY * .0021, -1.45, 1.45);
});
document.addEventListener('mousedown', (e) => {
  if (!player.joined || isTouch) return;
  if (e.button === 0 && pointerLocked) player.firing = true;
  if (e.button === 2) player.aiming = true;
});
document.addEventListener('mouseup', (e) => {
  if (e.button === 0) player.firing = false;
  if (e.button === 2) player.aiming = false;
});
document.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => {
  const k = e.code;
  if (k === 'KeyW' || k === 'ArrowUp') keys.f = 1;
  if (k === 'KeyS' || k === 'ArrowDown') keys.b = 1;
  if (k === 'KeyA' || k === 'ArrowLeft') keys.l = 1;
  if (k === 'KeyD' || k === 'ArrowRight') keys.r = 1;
  if (k === 'ShiftLeft' || k === 'ShiftRight') keys.run = true;
  if (!player.joined) return;
  if (k === 'Space') { e.preventDefault(); jump(); }
  if (k === 'KeyR') startReload();
  if (k === 'KeyB') toggleShop();
  if (k === 'KeyG') throwNade();
  if (k === 'KeyM') toggleSound();
  if (k === 'Digit1') switchWeapon(player.primary);
  if (k === 'Digit2') switchWeapon(player.secondary);
  if (k === 'KeyQ') switchWeapon(player.current === player.primary ? player.secondary : player.primary);
});
addEventListener('keyup', (e) => {
  const k = e.code;
  if (k === 'KeyW' || k === 'ArrowUp') keys.f = 0;
  if (k === 'KeyS' || k === 'ArrowDown') keys.b = 0;
  if (k === 'KeyA' || k === 'ArrowLeft') keys.l = 0;
  if (k === 'KeyD' || k === 'ArrowRight') keys.r = 0;
  if (k === 'ShiftLeft' || k === 'ShiftRight') keys.run = false;
});
function jump() {
  if (!player.alive || !player.onGround) return;
  player.velY = 5.4; player.onGround = false;
  AudioSys.jump();
}

/* Toque: joystick + arrastar para mirar + botões */
const joy = { active: false, id: null, dx: 0, dy: 0 };
let lookTouch = null;
function bindTouch() {
  const base = $('joyBase'), knob = $('joyKnob');
  base.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const t = e.changedTouches[0];
    joy.active = true; joy.id = t.identifier;
    moveJoy(t);
  }, { passive: false });
  function moveJoy(t) {
    const r = base.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = (t.clientX - cx) / (r.width / 2), dy = (t.clientY - cy) / (r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    joy.dx = dx; joy.dy = dy;
    knob.style.transform = `translate(calc(-50% + ${dx * 36}px), calc(-50% + ${dy * 36}px))`;
  }
  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (joy.active && t.identifier === joy.id) moveJoy(t);
      else if (lookTouch && t.identifier === lookTouch.id) {
        player.yaw -= (t.clientX - lookTouch.x) * .0042;
        player.pitch = clamp(player.pitch - (t.clientY - lookTouch.y) * .0042, -1.45, 1.45);
        lookTouch.x = t.clientX; lookTouch.y = t.clientY;
      }
    }
    if (player.joined) e.preventDefault();
  }, { passive: false });
  addEventListener('touchend', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joy.id) {
        joy.active = false; joy.dx = 0; joy.dy = 0;
        knob.style.transform = 'translate(-50%,-50%)';
      }
      if (lookTouch && t.identifier === lookTouch.id) lookTouch = null;
    }
  });
  canvas.addEventListener('touchstart', (e) => {
    for (const t of e.changedTouches) {
      if (t.clientX > innerWidth * .38 && !lookTouch)
        lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
    }
  }, { passive: true });
  const hold = (id, on, off) => {
    const el = $(id);
    el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); on(); }, { passive: false });
    el.addEventListener('touchend', (e) => { e.preventDefault(); if (off) off(); }, { passive: false });
  };
  hold('fireBtn', () => { player.firing = true; }, () => { player.firing = false; });
  hold('jumpBtn', jump);
  hold('reloadBtn', startReload);
  hold('aimBtn', () => { player.aiming = !player.aiming; });
  hold('swapBtn', () => switchWeapon(player.current === player.primary ? player.secondary : player.primary));
  hold('nadeBtn', throwNade);
}
bindTouch();

/* ================= Tiro / recarga / granada ================= */
const raycaster = new THREE.Raycaster();
const shells = [];
function startReload() {
  if (!player.alive || !player.joined) return;
  const w = WEAPONS[player.current], a = player.ammo[player.current];
  const now = performance.now();
  if (now < player.reloadingUntil || a.mag >= w.mag || a.res <= 0) return;
  player.reloadStart = now;
  player.reloadingUntil = now + w.reload * 1000;
  AudioSys.reload(player.current);
}
function finishReloadIfDue(now) {
  if (!player.reloadingUntil || now < player.reloadingUntil) return;
  const w = WEAPONS[player.current], a = player.ammo[player.current];
  const need = w.mag - a.mag, take = Math.min(need, a.res);
  a.mag += take; a.res -= take;
  player.reloadingUntil = 0;
  $('reloadBar').style.width = '0';
  updateHUD();
}
function tryShoot(now) {
  if (!player.firing || !player.alive || !player.joined) return;
  const w = WEAPONS[player.current], a = player.ammo[player.current];
  if (now - player.lastShot < 60000 / w.rpm) return;
  if (now < player.reloadingUntil) return;
  player.lastShot = now;
  if (a.mag <= 0) {
    AudioSys.dryFire();
    player.firing = false;
    startReload();
    return;
  }
  a.mag--;
  if (!w.auto) player.firing = false;
  player.recoil = Math.min(.09, player.recoil + w.kick * 2.2);
  player.pitch = clamp(player.pitch + w.kick * .55, -1.45, 1.45);
  AudioSys.shot(player.current, 0);
  send({ t: 'shot', weapon: player.current });
  const vg = viewGuns[player.current];
  vg.flash.material.opacity = .95; vg.flash2.material.opacity = .8;
  vg.flash.rotation.z = Math.random() * Math.PI;
  const mp = new THREE.Vector3();
  vg.muzzle.getWorldPosition(mp);
  muzzleLight.position.copy(mp); muzzleLight.intensity = 26;
  // cápsula ejetada
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, .028, 6),
    new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: .8, roughness: .3 }));
  shell.position.copy(mp);
  shell.userData.v = new THREE.Vector3(
    Math.cos(player.yaw) * 1.1 + (Math.random() - .5),
    1.6 + Math.random(), -Math.sin(player.yaw) * 1.1);
  shell.userData.life = .8;
  scene.add(shell); shells.push(shell);
  // raycast nos inimigos
  const spread = w.spread * (player.aiming ? .35 : 1) * (keys.moving ? 1.7 : 1);
  const dir = new THREE.Vector3(
    (Math.random() - .5) * 2 * spread,
    (Math.random() - .5) * 2 * spread, -1).normalize();
  dir.applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ'));
  raycaster.set(new THREE.Vector3(player.pos.x, player.pos.y + 1.62, player.pos.z), dir);
  raycaster.far = 160;
  const targets = [];
  for (const [id, r] of remotes) {
    if (!r.data.alive || r.data.team === player.team) continue;
    r.soldier.root.traverse((o) => { if (o.isMesh) { o.userData.hitId = id; targets.push(o); } });
  }
  const hits = raycaster.intersectObjects(targets, false);
  // parede no caminho?
  const wallHits = raycaster.intersectObjects(scene.children.filter(o => o.isMesh && o.geometry && o.geometry.type === 'BoxGeometry'), false);
  const wallDist = wallHits.length ? wallHits[0].distance : 1e9;
  if (hits.length && hits[0].distance < wallDist) {
    const hit = hits[0];
    const headshot = hit.point.y > 1.42;
    const falloff = clamp(1 - hit.distance / 220, .45, 1);
    const dmg = Math.round(w.dmg * (headshot ? w.headMul : 1) * falloff);
    send({ t: 'hit', targetId: hit.object.userData.hitId, dmg, headshot, weapon: player.current });
    AudioSys.hit(headshot);
    const hm = $('hitmarker');
    hm.style.opacity = 1;
    hm.style.color = headshot ? '#ff5252' : '#ffffff';
    clearTimeout(tryShoot._hm);
    tryShoot._hm = setTimeout(() => { hm.style.opacity = 0; }, 130);
  }
  updateHUD();
}
const nadesFx = [];
function throwNade() {
  if (!player.joined || !player.alive || player.nades <= 0) return;
  player.nades--;
  const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ'));
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(.09, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0x37474f, roughness: .5, metalness: .5 }));
  mesh.position.set(player.pos.x, player.pos.y + 1.5, player.pos.z);
  scene.add(mesh);
  nadesFx.push({
    mesh, t: 0,
    v: new THREE.Vector3(dir.x * 15, dir.y * 15 + 4.5, dir.z * 15),
  });
  updateHUD();
}
const explosions = [];
function explodeFx(x, z) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(.6, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0xffa726, transparent: true, opacity: .95 }));
  m.position.set(x, .7, z);
  scene.add(m);
  const light = new THREE.PointLight(0xff8f3c, 60, 20);
  light.position.set(x, 1.4, z);
  scene.add(light);
  explosions.push({ m, light, t: 0 });
}

/* ================= Loja ================= */
function toggleShop(force) {
  const shop = $('shop');
  const show = force !== undefined ? force : shop.classList.contains('hidden');
  shop.classList.toggle('hidden', !show);
  if (show) {
    $('shopMoney').textContent = '$' + player.money;
    if (pointerLocked) document.exitPointerLock();
  } else if (player.joined && !isTouch) {
    (canvas.requestPointerLock && canvas.requestPointerLock() || Promise.resolve()).catch(()=>{});
  }
}
document.querySelectorAll('[data-buy]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const item = btn.dataset.buy;
    const prices = { awp: 4750, deagle: 700, armor: 650, nade: 300 };
    if (player.money < prices[item]) { toast('💸 Dinheiro insuficiente — faça abates!'); return; }
    player.money -= prices[item];
    if (item === 'awp') { player.primary = 'awp'; player.ammo.awp = { mag: 5, res: 30 }; switchWeapon('awp'); }
    if (item === 'deagle') { player.secondary = 'deagle'; player.ammo.deagle = { mag: 7, res: 35 }; switchWeapon('deagle'); }
    if (item === 'armor') player.armor = 100;
    if (item === 'nade') player.nades++;
    AudioSys.buy();
    $('shopMoney').textContent = '$' + player.money;
    updateHUD();
    toast('✅ Comprado!');
  });
});
$('shopClose').addEventListener('click', () => toggleShop(false));
$('shopBtnHud').addEventListener('click', () => toggleShop());

/* ================= Minimapa ================= */
const mm = $('minimap').getContext('2d');
function drawMinimap() {
  const S = 150, k = S / 124;
  const X = (x) => (x + 62) * k, Y = (z) => (z + 62) * k;
  mm.clearRect(0, 0, S, S);
  mm.fillStyle = 'rgba(16,22,18,.9)'; mm.fillRect(0, 0, S, S);
  mm.fillStyle = 'rgba(255,255,255,.13)';
  for (const bx of [-18, 18, -46, 46]) for (const bz of [-36, -12, 12, 36])
    mm.fillRect(X(bx - 8), Y(bz - 7), 16 * k, 14 * k);
  mm.fillStyle = 'rgba(255,255,255,.28)';
  mm.fillRect(X(-5), 0, 10 * k, S);
  mm.fillRect(X(-37), 0, 10 * k, S); mm.fillRect(X(27), 0, 10 * k, S);
  for (const z of [-24, 0, 24]) mm.fillRect(0, Y(z - 5), S, 10 * k);
  mm.font = '900 13px Arial'; mm.textAlign = 'center';
  mm.fillStyle = '#42a5f5'; mm.fillText('A', X(-32), Y(36));
  mm.fillStyle = '#ff9800'; mm.fillText('B', X(32), Y(-36));
  for (const r of remotes.values()) {
    if (!r.data.alive || r.data.team !== player.team) continue;
    mm.fillStyle = player.team === 'alpha' ? '#82c7ff' : '#ffb74d';
    mm.beginPath(); mm.arc(X(r.data.x), Y(r.data.z), 3, 0, 7); mm.fill();
  }
  // jogador (seta)
  mm.save();
  mm.translate(X(player.pos.x), Y(player.pos.z));
  mm.rotate(-player.yaw);
  mm.fillStyle = '#39ff5a';
  mm.beginPath(); mm.moveTo(0, -6); mm.lineTo(4, 5); mm.lineTo(-4, 5); mm.closePath(); mm.fill();
  mm.restore();
}

/* ================= Movimento / colisão ================= */
function collide(pos, radius = .45) {
  pos.x = clamp(pos.x, -58, 58);
  pos.z = clamp(pos.z, -58, 58);
  for (const c of colliders) {
    const nx = clamp(pos.x, c.minX, c.maxX);
    const nz = clamp(pos.z, c.minZ, c.maxZ);
    const dx = pos.x - nx, dz = pos.z - nz;
    const d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        pos.x = nx + (dx / d) * radius;
        pos.z = nz + (dz / d) * radius;
      } else {
        // dentro da caixa: empurra pelo eixo de menor penetração
        const pl = pos.x - c.minX, pr = c.maxX - pos.x, pt = pos.z - c.minZ, pb = c.maxZ - pos.z;
        const m = Math.min(pl, pr, pt, pb);
        if (m === pl) pos.x = c.minX - radius;
        else if (m === pr) pos.x = c.maxX + radius;
        else if (m === pt) pos.z = c.minZ - radius;
        else pos.z = c.maxZ + radius;
      }
    }
  }
}
function updatePlayer(dt, now) {
  if (!player.joined) return;
  let ix = (keys.r - keys.l), iz = (keys.b - keys.f);
  if (joy.active) { ix += joy.dx; iz += joy.dy; }
  const len = Math.hypot(ix, iz);
  keys.moving = len > .12 && player.alive;
  if (len > 1) { ix /= len; iz /= len; }
  const joyRun = joy.active && Math.hypot(joy.dx, joy.dy) > .92;
  const speed = (keys.run || joyRun) ? 8.2 : 5.4;
  if (player.alive && len > .12) {
    const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
    // frente = (-sin, -cos); direita = (cos, -sin)
    const mx = (-sin * -iz + cos * ix) * speed * dt;
    const mz = (-cos * -iz + -sin * ix) * speed * dt;
    player.pos.x += mx; player.pos.z += mz;
    player.bobPhase += dt * (keys.run || joyRun ? 11.5 : 8.6);
    player.stepAcc += Math.hypot(mx, mz);
    if (player.onGround && player.stepAcc > ((keys.run || joyRun) ? 3.1 : 2.5)) {
      player.stepAcc = 0;
      AudioSys.step(keys.run || joyRun);
    }
  }
  // gravidade / pulo
  if (!player.onGround || player.velY > 0) {
    player.velY -= 15.5 * dt;
    player.pos.y += player.velY * dt;
    if (player.pos.y <= 0) {
      player.pos.y = 0; player.velY = 0;
      if (!player.onGround) AudioSys.land();
      player.onGround = true;
    }
  }
  collide(player.pos);
  const bobY = keys.moving && player.onGround ? Math.abs(Math.sin(player.bobPhase)) * .045 : 0;
  camera.position.set(player.pos.x, player.pos.y + 1.62 + bobY, player.pos.z);
  camera.rotation.set(player.pitch, player.yaw, keys.moving ? Math.sin(player.bobPhase) * .0035 : 0);
  // FOV: mira (ADS) e corrida
  const targetFov = player.aiming ? (player.current === 'awp' ? 26 : 52) : (keys.run && keys.moving ? 80 : 75);
  if (Math.abs(camera.fov - targetFov) > .1) {
    camera.fov = lerp(camera.fov, targetFov, Math.min(1, dt * 11));
    camera.updateProjectionMatrix();
  }
  // arma: balanço, recuo, recarga, ADS
  player.recoil = Math.max(0, player.recoil - dt * .55);
  const vg = viewGuns[player.current];
  const adsT = player.aiming ? 1 : 0;
  adsBlend = lerp(adsBlend, adsT, Math.min(1, dt * 12));
  gunRig.position.x = lerp(gunRig.position.x, adsT ? 0 : gunLayout.x, Math.min(1, dt * 12));
  gunRig.position.y = lerp(gunRig.position.y, (adsT ? gunLayout.adsY : gunLayout.y) + (keys.moving ? Math.sin(player.bobPhase * 2) * .006 : 0), Math.min(1, dt * 12));
  gunRig.position.z = gunLayout.z + player.recoil;
  vg.group.position.set(
    vg.portraitOffset.x * gunLayout.portrait * (1 - adsBlend),
    vg.portraitOffset.y * gunLayout.portrait * (1 - adsBlend), 0);
  gunRig.rotation.x = player.recoil * 1.5;
  gunRig.rotation.z = keys.moving ? Math.sin(player.bobPhase) * .012 : 0;
  if (player.reloadingUntil && vg.mag) {
    const w = WEAPONS[player.current];
    const p = clamp((now - player.reloadStart) / (w.reload * 1000), 0, 1);
    const dip = Math.sin(Math.min(1, p * 1.15) * Math.PI);
    vg.mag.position.y = -.05 - dip * .17;
    vg.mag.rotation.x = dip * .5;
    gunRig.rotation.x += dip * .38;
    gunRig.rotation.z += dip * .22;
    $('reloadBar').style.width = (p * 100) + '%';
  } else if (vg.mag) {
    vg.mag.position.y = -.05; vg.mag.rotation.x = 0;
  }
  vg.flash.material.opacity = Math.max(0, vg.flash.material.opacity - dt * 14);
  vg.flash2.material.opacity = Math.max(0, vg.flash2.material.opacity - dt * 14);
  muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 260);
  finishReloadIfDue(now);
  tryShoot(now);
}
function updateRemotes(dt, now) {
  for (const r of remotes.values()) {
    const s = r.soldier;
    const px = s.root.position.x, pz = s.root.position.z;
    s.root.position.x = lerp(px, r.tx, Math.min(1, dt * 10));
    s.root.position.y = lerp(s.root.position.y, r.ty, Math.min(1, dt * 10));
    s.root.position.z = lerp(pz, r.tz, Math.min(1, dt * 10));
    let dy = r.tyaw - s.root.rotation.y;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    s.root.rotation.y += dy * Math.min(1, dt * 10);
    const speed = Math.hypot(s.root.position.x - px, s.root.position.z - pz) / Math.max(dt, .001);
    const running = r.data.moving && speed > .4;
    if (s.mixer) {
      const want = !r.data.alive ? s.actions.Death : running ? (s.actions.Run || s.actions.Walk) : s.actions.Idle_Gun;
      if (want && want !== s.currentAction) {
        want.reset().fadeIn(.18).play();
        if (s.currentAction) s.currentAction.fadeOut(.18);
        s.currentAction = want;
      }
      s.mixer.update(dt);
      continue;
    }
    s.phase += dt * (running ? 10.5 : 2);
    const swing = running ? Math.sin(s.phase) * .75 : 0;
    s.legs[0].rotation.x = swing;
    s.legs[1].rotation.x = -swing;
    s.armR.rotation.x = running ? Math.sin(s.phase) * .18 : 0;
    s.armL.rotation.x = running ? -Math.sin(s.phase) * .18 : 0;
    s.torso.position.y = .14 + (running ? Math.abs(Math.sin(s.phase)) * .05 : Math.sin(s.phase) * .008);
    s.torso.rotation.x = running ? .1 : .03;
    s.headG.rotation.x = -(r.data.pitch || 0) * .7;
  }
  // cápsulas
  for (let i = shells.length - 1; i >= 0; i--) {
    const sh = shells[i];
    sh.userData.life -= dt;
    sh.userData.v.y -= 9.8 * dt;
    sh.position.addScaledVector(sh.userData.v, dt);
    sh.rotation.x += dt * 14; sh.rotation.z += dt * 9;
    if (sh.userData.life <= 0) { scene.remove(sh); shells.splice(i, 1); }
  }
  // granadas em voo
  for (let i = nadesFx.length - 1; i >= 0; i--) {
    const n = nadesFx[i];
    n.t += dt;
    n.v.y -= 13 * dt;
    n.mesh.position.addScaledVector(n.v, dt);
    if (n.mesh.position.y < .1) { n.mesh.position.y = .1; n.v.y *= -.35; n.v.x *= .6; n.v.z *= .6; }
    if (n.t > 1.55) {
      send({ t: 'nade', x: +n.mesh.position.x.toFixed(2), z: +n.mesh.position.z.toFixed(2) });
      scene.remove(n.mesh);
      nadesFx.splice(i, 1);
    }
  }
  // explosões
  for (let i = explosions.length - 1; i >= 0; i--) {
    const e = explosions[i];
    e.t += dt;
    const s = 1 + e.t * 15;
    e.m.scale.set(s, s * .8, s);
    e.m.material.opacity = Math.max(0, .95 - e.t * 2.6);
    e.light.intensity = Math.max(0, 60 - e.t * 190);
    if (e.t > .45) { scene.remove(e.m); scene.remove(e.light); explosions.splice(i, 1); }
  }
}

/* ================= Menu / botões ================= */
function toggleSound() {
  AudioSys.unlock();
  AudioSys.setMuted(!AudioSys.muted);
  $('soundBtn').textContent = AudioSys.muted ? '🔇' : '🔊';
  $('soundBtnMenu').textContent = AudioSys.muted ? '🔇 Som desligado' : '🔊 Som ligado';
  if (!AudioSys.muted) AudioSys.ui();
}
$('soundBtn').addEventListener('click', toggleSound);
$('soundBtnMenu').addEventListener('click', toggleSound);
$('inviteBtn').addEventListener('click', copyInvite);
$('copyInviteMenu').addEventListener('click', copyInvite);
$('quickBtn').addEventListener('click', () => joinGame('GERAL'));
$('joinBtn').addEventListener('click', () => joinGame());
$('roomCode').addEventListener('input', (e) => {
  const code = e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'GERAL';
  $('joinBtn').textContent = 'ENTRAR NA SALA ' + code;
});
$('nick').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinGame(); });
$('roomCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinGame(); });
$('resumeBtn').addEventListener('click', () => {
  $('pause').classList.add('hidden');
  if (!isTouch) (canvas.requestPointerLock && canvas.requestPointerLock() || Promise.resolve()).catch(()=>{});
});
$('leaveBtn').addEventListener('click', () => {
  wantJoin = false;
  player.joined = false;
  if (ws) { try { ws.close(); } catch (e) {} ws = null; }
  for (const r of remotes.values()) scene.remove(r.soldier.root);
  remotes.clear();
  $('pause').classList.add('hidden');
  $('hud').classList.add('hidden');
  $('menu').classList.remove('hidden');
  $('menuStatus').textContent = '';
});

/* estado inicial: nick salvo + sala do link #sala=CÓDIGO */
try { $('nick').value = localStorage.getItem('sp-nick') || ''; } catch (e) {}
{
  const m = location.hash.match(/sala=([A-Za-z0-9_-]+)/i);
  if (m) {
    $('roomCode').value = m[1].toUpperCase();
    $('joinBtn').textContent = 'ENTRAR NA SALA ' + m[1].toUpperCase();
    $('menuStatus').textContent = 'Convite recebido! Toque em ENTRAR NA SALA ' + m[1].toUpperCase() + ' 🎮';
  }
}
camera.position.set(0, 2.1, 52);

/* ================= Loop principal ================= */
let lastT = performance.now(), mmAt = 0, menuAngle = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(.05, (now - lastT) / 1000);
  lastT = now;
  if (player.joined) {
    updatePlayer(dt, now);
    const remain = Math.max(0, matchEndsAt - Date.now());
    const mmss = Math.floor(remain / 60000) + ':' + String(Math.floor(remain % 60000 / 1000)).padStart(2, '0');
    if ($('timer').textContent !== mmss) $('timer').textContent = mmss;
    if (now - mmAt > 120) { mmAt = now; drawMinimap(); }
  } else {
    // câmera lenta do menu sobre a avenida, arma visível
    menuAngle += dt * .045;
    camera.position.set(Math.sin(menuAngle) * 3.2, 2.15 + Math.sin(now * .0004) * .18, 52);
    camera.rotation.set(-.03, Math.sin(menuAngle) * .16, 0);
    gunRig.position.set(gunLayout.x, gunLayout.y + Math.sin(now * .0016) * .004, gunLayout.z);
    gunRig.rotation.set(0, 0, 0);
  }
  updateRemotes(dt, now);
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);
updateHUD();
/* teste rápido: ?entrar=GERAL&nick=Teste entra direto na sala */
{
  const q = new URLSearchParams(location.search);
  if (q.get('entrar')) {
    $('nick').value = q.get('nick') || 'Teste';
    setTimeout(() => joinGame(q.get('entrar')), 350);
  }
}
