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
renderer.toneMappingExposure = 1.38;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe9b083, 48, 175);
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
        vec3 top = vec3(0.36,0.55,0.78);
        vec3 mid = vec3(0.99,0.76,0.50);
        vec3 low = vec3(1.0,0.58,0.32);
        vec3 c = h > 0.18 ? mix(mid, top, smoothstep(0.18,0.65,h)) : mix(low, mid, smoothstep(-0.05,0.18,h));
        gl_FragColor = vec4(c,1.0);
      }`,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));
  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(16, 32),
    new THREE.MeshBasicMaterial({ color: 0xffe3b3, fog: false })
  );
  sun.position.set(-58, 30, -280);
  scene.add(sun);
  // brilho quente ao redor do sol
  const glowC = document.createElement('canvas'); glowC.width = glowC.height = 128;
  const gg = glowC.getContext('2d');
  const grad = gg.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,225,170,0.95)');
  grad.addColorStop(0.35, 'rgba(255,180,105,0.45)');
  grad.addColorStop(1, 'rgba(255,150,80,0)');
  gg.fillStyle = grad; gg.fillRect(0, 0, 128, 128);
  const glowTex = new THREE.CanvasTexture(glowC);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, fog: false }));
  glow.scale.set(190, 190, 1);
  glow.position.copy(sun.position);
  scene.add(glow);
}
const hemi = new THREE.HemisphereLight(0xffe6c4, 0x54432f, 1.15);
scene.add(hemi);
// sol baixo = luz dourada lateral e sombras longas, como na referência
const sunLight = new THREE.DirectionalLight(0xffb066, 3.15);
sunLight.position.set(-62, 34, -78);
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
  g.fillStyle = '#57534f'; g.fillRect(0, 0, w, h); noiseOver(g, w, h, 3400, .18);
  // remendos e manchas de óleo/desgaste
  for (let i = 0; i < 9; i++) {
    g.fillStyle = `rgba(${Math.random() < .5 ? '30,28,26' : '112,104,94'},${.12 + Math.random() * .16})`;
    g.beginPath();
    g.ellipse(Math.random() * w, Math.random() * h, 22 + Math.random() * 55, 12 + Math.random() * 30, Math.random() * 3, 0, 7);
    g.fill();
  }
  // trincas
  g.strokeStyle = 'rgba(18,16,14,.55)'; g.lineWidth = 1.6;
  for (let i = 0; i < 7; i++) {
    let x = Math.random() * w, y = Math.random() * h;
    g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 6; s++) { x += (Math.random() - .5) * 56; y += (Math.random() - .5) * 56; g.lineTo(x, y); }
    g.stroke();
  }
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, 128); g.lineTo(w, 120); g.stroke();
}, 30, 30);
const texConcrete = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#a29886'; g.fillRect(0, 0, w, h); noiseOver(g, w, h, 2200, .14);
  // manchas de umidade escorrendo + furos de forma
  for (let i = 0; i < 14; i++) {
    const x = Math.random() * w;
    const grad = g.createLinearGradient(x, 0, x, h);
    grad.addColorStop(0, 'rgba(70,60,45,.28)'); grad.addColorStop(1, 'rgba(70,60,45,0)');
    g.fillStyle = grad; g.fillRect(x, Math.random() * 60, 4 + Math.random() * 12, h);
  }
  g.fillStyle = 'rgba(60,52,40,.55)';
  for (const fx of [42, 128, 214]) for (const fy of [42, 128, 214]) {
    g.beginPath(); g.arc(fx, fy, 4, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(60,50,40,.5)'; g.lineWidth = 3; g.strokeRect(2, 2, w - 4, h - 4);
  g.beginPath(); g.moveTo(0, 128); g.lineTo(w, 128); g.lineWidth = 2; g.stroke();
}, 2, 2);
const texBrick = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#8d7a68'; g.fillRect(0, 0, w, h);
  const bh = 26, bw = 62;
  for (let row = 0; row < h / bh; row++) {
    for (let col = -1; col < w / bw + 1; col++) {
      const x = col * bw + (row % 2 ? bw / 2 : 0), y = row * bh;
      const tone = 118 + Math.random() * 42;
      g.fillStyle = `rgb(${tone + 34},${tone - 6},${tone - 38})`;
      g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    }
  }
  noiseOver(g, w, h, 1500, .13);
}, 2.4, 1.6);
const texCamo = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#565c42'; g.fillRect(0, 0, w, h);
  const cols = ['#3d4430', '#6b7050', '#2f3527', '#7a7c5c', '#4a4632'];
  for (let i = 0; i < 130; i++) {
    g.fillStyle = cols[i % cols.length];
    g.beginPath();
    g.ellipse(Math.random() * w, Math.random() * h, 12 + Math.random() * 34, 7 + Math.random() * 18, Math.random() * 3, 0, 7);
    g.fill();
  }
  noiseOver(g, w, h, 900, .1);
}, 1.6, 1.6);
const texContainer = canvasTex(512, 256, (g, w, h) => {
  // azul-acinzentado desbotado, como o contêiner 07 da referência
  g.fillStyle = '#5d7484'; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 34) {
    g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x, 0, 9, h);
    g.fillStyle = 'rgba(10,18,24,.34)'; g.fillRect(x + 17, 0, 11, h);
  }
  noiseOver(g, w, h, 1100, .16);
  // ferrugem escorrendo e na base
  for (let i = 0; i < 34; i++) {
    const x = Math.random() * w;
    g.fillStyle = `rgba(128,72,34,${.14 + Math.random() * .3})`;
    g.fillRect(x, Math.random() * 40, 3 + Math.random() * 7, 40 + Math.random() * 130);
  }
  g.fillStyle = 'rgba(110,58,26,.45)';
  for (let i = 0; i < 40; i++) g.fillRect(Math.random() * w, h - Math.random() * 30, 4 + Math.random() * 22, 5);
  g.strokeStyle = 'rgba(12,20,26,.6)'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
  g.fillStyle = 'rgba(240,244,246,.88)';
  g.font = '900 64px Arial'; g.fillText('07', w - 128, 84);
  g.font = '700 34px Arial'; g.fillText('T-02', w - 126, 130);
  g.font = '700 22px Arial'; g.fillStyle = 'rgba(240,244,246,.55)';
  g.fillText('MAX 30480 KG', 30, h - 34);
});
const texWood = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#96703f'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 42) {
    g.fillStyle = `rgba(60,38,16,${.1 + Math.random() * .14})`; g.fillRect(0, y + 4, w, 38);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, y, w, 4);
    g.fillStyle = 'rgba(255,220,170,.12)'; g.fillRect(0, y + 5, w, 7);
    // veios da madeira
    g.strokeStyle = 'rgba(74,48,20,.4)'; g.lineWidth = 1.4;
    for (let v = 0; v < 4; v++) {
      const vy = y + 10 + Math.random() * 28;
      g.beginPath(); g.moveTo(0, vy);
      for (let x = 0; x <= w; x += 32) g.lineTo(x, vy + Math.sin(x * .05 + v) * 2.4);
      g.stroke();
    }
    // nós
    const kx = Math.random() * w, ky = y + 12 + Math.random() * 22;
    g.strokeStyle = 'rgba(60,36,14,.65)';
    for (let r = 3; r < 10; r += 3) { g.beginPath(); g.ellipse(kx, ky, r * 1.5, r, 0, 0, 7); g.stroke(); }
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
const texChainlink = canvasTex(128, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = 'rgba(196,204,208,.9)'; g.lineWidth = 2;
  for (let i = -h; i < w + h; i += 16) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
    g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke();
  }
}, 14, 2.2);
function wallLabelTex(label, sub) {
  return canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = '#a79b87'; g.fillRect(0, 0, w, h); noiseOver(g, w, h, 2000, .14);
    for (let i = 0; i < 16; i++) {
      const x = Math.random() * w;
      const grad = g.createLinearGradient(x, 0, x, h);
      grad.addColorStop(0, 'rgba(70,60,45,.3)'); grad.addColorStop(1, 'rgba(70,60,45,0)');
      g.fillStyle = grad; g.fillRect(x, 0, 5 + Math.random() * 14, h);
    }
    g.strokeStyle = 'rgba(60,50,40,.45)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 128); g.lineTo(w, 128); g.stroke();
    g.fillStyle = 'rgba(52,46,38,.78)';
    g.font = '900 62px Arial'; g.textAlign = 'center';
    g.fillText(label, w / 2, 118);
    if (sub) { g.font = '900 74px Arial'; g.fillText(sub, w / 2, 205); }
    // vegetação subindo pela base
    for (let i = 0; i < 240; i++) {
      g.fillStyle = `rgba(${58 + Math.random() * 40},${92 + Math.random() * 50},40,${.35 + Math.random() * .5})`;
      g.beginPath();
      g.ellipse(Math.random() * w, h - Math.random() * 44, 4 + Math.random() * 9, 3 + Math.random() * 6, Math.random() * 3, 0, 7);
      g.fill();
    }
  });
}
const texWallSetorB = wallLabelTex('SETOR B', '→');
const texBlockB2 = wallLabelTex('B2', '');
const texCloud = canvasTex(256, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) {
    const x = 30 + Math.random() * (w - 60), y = 44 + Math.random() * 44, r = 14 + Math.random() * 30;
    const grad = g.createRadialGradient(x, y, 1, x, y, r);
    grad.addColorStop(0, 'rgba(255,240,224,.5)');
    grad.addColorStop(0.7, 'rgba(255,214,178,.22)');
    grad.addColorStop(1, 'rgba(255,200,160,0)');
    g.fillStyle = grad;
    g.beginPath(); g.ellipse(x, y, r * 1.7, r * .62, 0, 0, 7); g.fill();
  }
});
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
  brick: new THREE.MeshStandardMaterial({ map: texBrick, roughness: .95 }),
  camo: new THREE.MeshStandardMaterial({ map: texCamo, roughness: .95 }),
  wallSetorB: new THREE.MeshStandardMaterial({ map: texWallSetorB, roughness: .95 }),
  blockB2: new THREE.MeshStandardMaterial({ map: texBlockB2, roughness: .95 }),
  chainlink: new THREE.MeshStandardMaterial({ map: texChainlink, transparent: true, alphaTest: .25, side: THREE.DoubleSide, roughness: .5, metalness: .6 }),
  whitePaint: new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: .9 }),
  darkBarrel: new THREE.MeshStandardMaterial({ color: 0x3d3a34, roughness: .62, metalness: .45 }),
};

/* Nuvens do pôr do sol (sprites leves, sem custo por frame) */
for (let i = 0; i < 22; i++) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texCloud, transparent: true, depthWrite: false, fog: false,
    opacity: .55 + Math.random() * .4,
  }));
  const a = Math.random() * Math.PI * 2;
  const r = 235 + Math.random() * 55;
  sp.position.set(Math.cos(a) * r, 58 + Math.random() * 78, Math.sin(a) * r);
  sp.scale.set(120 + Math.random() * 130, 34 + Math.random() * 30, 1);
  scene.add(sp);
}

/* ================= Construção dos mapas =================
 * Dois cenários com o MESMO layout jogável (avenida/viela central x=0,
 * laterais x=±32, travessas z=0/±24, mesmos spawns e rotas dos bots):
 * 'praca' (Praça de Treinamento) e 'favela' (vila lowpoly procedural,
 * inspirada no modelo CC BY "Slum Area Village Lowpoly" de 00amza no
 * Sketchfab — o download exige conta, então o cenário foi recriado com
 * geometria/texturas próprias, sem usar o modelo). */
const mapGroups = { praca: new THREE.Group(), favela: new THREE.Group() };
scene.add(mapGroups.praca); scene.add(mapGroups.favela);
mapGroups.favela.visible = false;
let buildMap = 'praca';   // mapa em construção (box/cyl entram nele)
let currentMap = 'praca'; // mapa ativo na sala
function mapAdd(m) { mapGroups[buildMap].add(m); return m; }
const colliders = []; // {minX,maxX,minZ,maxZ,map}
function box(x, y, z, w, h, d, mat, collide = true, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  mapAdd(m);
  if (collide) colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, map: buildMap });
  return m;
}
function cyl(x, y, z, r, h, mat, collide = true) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 14), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  mapAdd(m);
  if (collide) colliders.push({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, map: buildMap });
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
    walk.position.set(sx, .07, 0); walk.receiveShadow = true; mapAdd(walk);
  }
  for (let z = -54; z <= 54; z += 6) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(.32, 3), MAT.stripe);
    stripe.rotation.x = -Math.PI / 2; stripe.position.set(0, .02, z);
    stripe.receiveShadow = true; mapAdd(stripe);
  }
  // faixas brancas laterais gastas + meio-fio pintado
  for (const sx of [-6.4, 6.4]) {
    for (let z = -56; z <= 56; z += 4) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(.16, 2.6), MAT.whitePaint);
      line.rotation.x = -Math.PI / 2; line.position.set(sx, .015, z);
      line.receiveShadow = true; mapAdd(line);
    }
    const curb = new THREE.Mesh(new THREE.BoxGeometry(.34, .2, 118),
      new THREE.MeshStandardMaterial({ color: 0x9b8f7a, roughness: 1 }));
    curb.position.set(sx > 0 ? 6.95 : -6.95, .1, 0);
    curb.receiveShadow = true; mapAdd(curb);
  }
  // faixas de pedestre nas travessas
  for (const cz of [0, 24, -24]) {
    for (let x = -5.4; x <= 5.4; x += 1.35) {
      const cross = new THREE.Mesh(new THREE.PlaneGeometry(.72, 3.4), MAT.whitePaint);
      cross.rotation.x = -Math.PI / 2; cross.position.set(x, .018, cz);
      cross.receiveShadow = true; mapAdd(cross);
    }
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
  mapAdd(m);
  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, map: buildMap });
  // caixa d'água / AC no topo e toldo na base
  box(x + w / 4, h + .7, z - d / 4, 2.2, 1.4, 2.2, MAT.metal, false);
  // antenas e parabólicas no telhado, como na referência
  const antX = x - w / 4 + Math.random() * 3, antZ = z + d / 4 - Math.random() * 3;
  cyl(antX, h + 1.7, antZ, .035, 3.4, MAT.metal, false);
  box(antX, h + 2.9, antZ, 1.1, .05, .05, MAT.metal, false, false);
  box(antX, h + 2.45, antZ, .8, .05, .05, MAT.metal, false, false);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(.85, 14, 8, 0, Math.PI * 2, 0, Math.PI * .42),
    new THREE.MeshStandardMaterial({ color: 0xb9b2a4, roughness: .6, metalness: .35, side: THREE.DoubleSide }));
  dish.position.set(x + w / 4 - 1.6, h + .75, z + d / 4);
  dish.rotation.set(2.25, 0, .5);
  dish.castShadow = true;
  mapAdd(dish);
  cyl(x + w / 4 - 1.6, h + .35, z + d / 4, .05, .8, MAT.metal, false);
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
  // muretas de concreto da passarela + viga inferior
  box(0, deckY + .55, -16.55, 74, .75, .28, MAT.concrete, false);
  box(0, deckY + .55, -11.45, 74, .75, .28, MAT.concrete, false);
  box(0, deckY - .75, -14, 74, .7, 3.4, MAT.concrete, false);
  // placas A/B penduradas sob a passarela
  for (const [letter, bg, sx] of [['A', '#1565c0', -4.6], ['B', '#e65100', 4.6]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshStandardMaterial({ map: signTex(letter, bg), roughness: .7, side: THREE.DoubleSide }));
    p.position.set(sx, deckY - 1.85, -11.2);
    mapAdd(p);
  }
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
  mapAdd(m);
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
  colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd , map: buildMap });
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
  colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd , map: buildMap });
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
  mapAdd(g);
  colliders.push({ minX: x - 1.5, maxX: x + 1.5, minZ: z - .55, maxZ: z + .55 , map: buildMap });
  propPlacements.push({ kind: 'sandbags', obj: g, x, z, ry, w: 3, h: 1.05, baseY: 0 });
}
sandbags(-6.6, 5); sandbags(6.6, -20); sandbags(-6.6, -34);
sandbags(32, 20, Math.PI / 2); sandbags(-32, -20, Math.PI / 2);

for (const [x, z] of [[5.9, 11], [6.7, 11.2], [-5.9, -8], [29, 2], [-29, -2], [5.9, 42], [-5.9, -42]]) {
  const m = cyl(x, .55, z, .42, 1.1, MAT.rust);
  propPlacements.push({ kind: 'barrel', obj: m, x, z, ry: Math.random() * 3, w: .84, h: 1.1, baseY: 0 });
}

/* Cenário do corredor central, montado como na referência:
   direita = contêiner 07 + muro SETOR B + barris; esquerda = caixas A-03,
   blocos B2, sacos de areia, cerca de arame e poste de luz. */
{
  // muro de concreto com SETOR B (direita, atrás do contêiner)
  const wallMats = [MAT.concrete, MAT.wallSetorB, MAT.concrete, MAT.concrete, MAT.concrete, MAT.concrete];
  const wall = new THREE.Mesh(new THREE.BoxGeometry(.7, 4.6, 17), wallMats);
  wall.position.set(11.2, 2.3, 7);
  wall.castShadow = true; wall.receiveShadow = true;
  mapAdd(wall);
  colliders.push({ minX: 10.85, maxX: 11.55, minZ: -1.5, maxZ: 15.5 , map: buildMap });
  // muro de tijolos à esquerda
  const brickWall = new THREE.Mesh(new THREE.BoxGeometry(.6, 3.4, 13), MAT.brick);
  brickWall.position.set(-10.9, 1.7, 16);
  brickWall.castShadow = true; brickWall.receiveShadow = true;
  mapAdd(brickWall);
  colliders.push({ minX: -11.2, maxX: -10.6, minZ: 9.5, maxZ: 22.5 , map: buildMap });
  // blocos de concreto B2 empilhados (esquerda)
  const b2Mats = [MAT.blockB2, MAT.concrete, MAT.concrete, MAT.concrete, MAT.concrete, MAT.concrete];
  for (const [bx, by, bz] of [[-7.4, .75, 2.5], [-7.4, .75, 4.6], [-7.4, 2.2, 3.5]]) {
    const blk = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.45, 2), b2Mats);
    blk.position.set(bx, by, bz);
    blk.castShadow = true; blk.receiveShadow = true;
    mapAdd(blk);
  }
  colliders.push({ minX: -8.25, maxX: -6.55, minZ: 1.5, maxZ: 5.6 , map: buildMap });
  // cerca de arame (chain-link) à esquerda, atrás das caixas
  const fence = new THREE.Mesh(new THREE.PlaneGeometry(15, 2.6), MAT.chainlink);
  fence.position.set(-9.7, 1.55, 2);
  fence.rotation.y = Math.PI / 2;
  mapAdd(fence);
  for (let fz = -5; fz <= 9; fz += 3.5) cyl(-9.7, 1.5, fz, .045, 3, MAT.metal, false);
  cyl(-9.7, 2.88, 2, .035, 15, MAT.metal, false).rotation.x = Math.PI / 2;
  // poste alto com refletores duplos (esquerda, como no print)
  cyl(-9.3, 4.6, -3, .09, 9.2, MAT.metal, false);
  box(-9.3, 9.25, -3, 1.5, .14, .14, MAT.metal, false, false);
  for (const fx of [-9.85, -8.75]) {
    const head = box(fx, 9.05, -3, .52, .34, .3,
      new THREE.MeshStandardMaterial({ color: 0x2c2c2c, emissive: 0xffd9a0, emissiveIntensity: 1.1 }), false, false);
    head.rotation.x = .5;
  }
  // pilarete amarelo/preto perto dos sacos de areia
  const bollard = cyl(-5.6, .45, 7.6, .13, .9,
    new THREE.MeshStandardMaterial({ color: 0xd8b13a, roughness: .6 }));
  const band = new THREE.Mesh(new THREE.CylinderGeometry(.135, .135, .22, 12),
    new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: .6 }));
  band.position.set(-5.6, .62, 7.6);
  mapAdd(band);
  // barris escuros ao lado do contêiner (direita)
  for (const [bx, bz] of [[5.7, 20.6], [6.55, 20.9], [6.1, 21.7]]) {
    const b = cyl(bx, .55, bz, .42, 1.1, MAT.darkBarrel);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.42, .025, 6, 18), MAT.metal);
    rim.rotation.x = Math.PI / 2; rim.position.set(bx, .92, bz);
    mapAdd(rim);
  }
  // arbustos/vegetação nas bordas e atrás da passarela
  function bush(x, z, s = 1) {
    const g = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry((.55 + Math.random() * .4) * s, 8, 6), MAT.leaf);
      m.position.set((Math.random() - .5) * 1.1 * s, (.45 + Math.random() * .4) * s, (Math.random() - .5) * 1.1 * s);
      m.scale.y = .72;
      m.castShadow = true;
      g.add(m);
    }
    g.position.set(x, 0, z);
    mapAdd(g);
  }
  bush(10.4, 17.5); bush(10.5, -3.5, 1.2); bush(-10.3, 9); bush(-10.4, -6.5, 1.15);
  bush(-13, -20, 1.5); bush(13.5, -21, 1.6); bush(24, -19, 1.4); bush(-25, -19, 1.4);
  bush(10.5, 34); bush(-10.5, 40, 1.2);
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
  c1.position.set(x, 3.4, z); c1.castShadow = true; mapAdd(c1);
  const c2 = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 8), MAT.leaf);
  c2.position.set(x + .8, 4.3, z + .4); c2.castShadow = true; mapAdd(c2);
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


/* ================= Mapa FAVELA (vila lowpoly procedural) =================
 * Recriação própria inspirada no "Slum Area Village Lowpoly" (00amza,
 * CC BY no Sketchfab; download exige conta, modelo não utilizado).
 * Mesmo layout jogável da praça: viela central x=0, laterais x=±32,
 * travessas z=0/±24 — spawns, rotas dos bots e colisões equivalentes. */
{
  buildMap = 'favela';
  // gerador determinístico p/ o cenário ser igual em todo aparelho
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

  /* texturas procedurais da favela */
  function houseTex(base, trim) {
    return canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      // reboco gasto + tijolo aparecendo
      for (let i = 0; i < 26; i++) {
        g.fillStyle = `rgba(150,84,58,${.12 + rnd() * .25})`;
        g.fillRect(rnd() * w, rnd() * h, 18 + rnd() * 46, 10 + rnd() * 22);
      }
      for (let i = 0; i < 12; i++) { // umidade escorrendo
        const x = rnd() * w;
        const grad = g.createLinearGradient(x, 0, x, h);
        grad.addColorStop(0, 'rgba(60,48,38,.28)'); grad.addColorStop(1, 'rgba(60,48,38,0)');
        g.fillStyle = grad; g.fillRect(x, 0, 3 + rnd() * 7, h);
      }
      noiseOver(g, w, h, 500, .07);
      // janelas com grade e caixilho colorido
      for (const wy of [34, 118]) for (const wx of [30, 104, 178]) {
        g.fillStyle = trim; g.fillRect(wx - 4, wy - 4, 52, 62);
        g.fillStyle = rnd() < .3 ? '#ffd98a' : '#26313a'; g.fillRect(wx, wy, 44, 54);
        g.fillStyle = 'rgba(20,20,20,.75)';
        for (let bx = 6; bx < 44; bx += 9) g.fillRect(wx + bx, wy, 2.4, 54);
        g.fillRect(wx, wy + 26, 44, 3);
      }
      // porta no térreo
      g.fillStyle = trim; g.fillRect(104, 196, 48, 60);
      g.fillStyle = '#4a3423'; g.fillRect(108, 200, 40, 56);
      g.fillStyle = '#c9a227'; g.beginPath(); g.arc(140, 230, 3, 0, 7); g.fill();
    });
  }
  const texZinc = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#8d9299'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 18) {
      g.fillStyle = 'rgba(255,255,255,.20)'; g.fillRect(x, 0, 6, h);
      g.fillStyle = 'rgba(30,34,40,.28)'; g.fillRect(x + 11, 0, 5, h);
    }
    for (let i = 0; i < 30; i++) { // ferrugem
      g.fillStyle = `rgba(150,82,44,${.15 + rnd() * .3})`;
      g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 6 + rnd() * 22, 4 + rnd() * 12, 0, 0, 7); g.fill();
    }
    noiseOver(g, w, h, 350, .06);
  }, 2, 2);
  const texGraffiti = canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#9a8f7d'; g.fillRect(0, 0, w, h);
    noiseOver(g, w, h, 700, .08);
    const cols = ['#e65100', '#1565c0', '#2e7d32', '#c2185b', '#f9a825', '#6a1b9a'];
    for (let i = 0; i < 9; i++) { // rabiscos coloridos (grafite genérico)
      g.strokeStyle = cols[i % cols.length]; g.lineWidth = 5 + rnd() * 6; g.lineCap = 'round';
      g.beginPath();
      let x = 20 + rnd() * (w - 140), y = 30 + rnd() * (h - 60);
      g.moveTo(x, y);
      for (let s = 0; s < 5; s++) { x += 14 + rnd() * 26; y += (rnd() - .5) * 44; g.lineTo(x, y); }
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,.85)';
    g.font = '900 34px Arial'; g.fillText('STRIKE POINT', 24, 46);
  });
  const texDirt = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#7d6a52'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      g.fillStyle = `rgba(${90 + rnd() * 60},${72 + rnd() * 44},${48 + rnd() * 30},.5)`;
      g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 10 + rnd() * 34, 6 + rnd() * 18, rnd() * 3, 0, 7); g.fill();
    }
    noiseOver(g, w, h, 1400, .12);
  }, 14, 14);
  const houseMats = [
    ['#d9a05b', '#1565c0'], ['#c96f4a', '#2e7d32'], ['#7fa8b8', '#e65100'],
    ['#b8b09a', '#6a1b9a'], ['#a8b87f', '#8d2f2f'], ['#c98ba6', '#24506e'],
    ['#e0c184', '#37474f'], ['#9c6b4f', '#f9a825'],
  ].map(([base, trim]) => new THREE.MeshStandardMaterial({ map: houseTex(base, trim), roughness: .94 }));
  const zincMat = new THREE.MeshStandardMaterial({ map: texZinc, roughness: .55, metalness: .55 });
  const graffitiMat = new THREE.MeshStandardMaterial({ map: texGraffiti, roughness: .95 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x1e6fb8, roughness: .5 });
  const tankLidMat = new THREE.MeshStandardMaterial({ color: 0x155a96, roughness: .5 });

  /* geometrias reaproveitadas (desempenho no iPhone) */
  const geoCache = new Map();
  function fbox(x, y, z, w, h, d, mat, collide = true) {
    const key = w.toFixed(2) + '|' + h.toFixed(2) + '|' + d.toFixed(2);
    if (!geoCache.has(key)) geoCache.set(key, new THREE.BoxGeometry(w, h, d));
    const m = new THREE.Mesh(geoCache.get(key), mat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    mapGroups.favela.add(m);
    if (collide) colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, map: 'favela' });
    return m;
  }
  function waterTank(x, y, z) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(.85, .92, 1.15, 14), tankMat);
    t.position.set(x, y + .58, z); t.castShadow = true; t.receiveShadow = true;
    mapGroups.favela.add(t);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(.9, .9, .16, 14), tankLidMat);
    lid.position.set(x, y + 1.22, z); lid.castShadow = true;
    mapGroups.favela.add(lid);
  }
  function favelaBush(x, z, s = 1) {
    const g = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry((.55 + rnd() * .4) * s, 8, 6), MAT.leaf);
      m.position.set((rnd() - .5) * 1.1 * s, (.45 + rnd() * .4) * s, (rnd() - .5) * 1.1 * s);
      m.scale.y = .72; m.castShadow = true;
      g.add(m);
    }
    g.position.set(x, 0, z);
    mapGroups.favela.add(g);
  }

  /* chão de terra/concreto + viela central pavimentada */
  const dirt = new THREE.Mesh(new THREE.PlaneGeometry(150, 150),
    new THREE.MeshStandardMaterial({ map: texDirt, roughness: 1 }));
  dirt.rotation.x = -Math.PI / 2; dirt.position.y = .012;
  dirt.receiveShadow = true;
  mapGroups.favela.add(dirt);
  const paveMat = new THREE.MeshStandardMaterial({ color: 0x8a7d68, roughness: 1 });
  for (const [px, pz, pw, pd] of [[0, 0, 11, 118], [-32, 0, 11, 118], [32, 0, 11, 118],
                                   [0, 0, 118, 11], [0, 24, 118, 11], [0, -24, 118, 11]]) {
    const pave = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), paveMat);
    pave.rotation.x = -Math.PI / 2; pave.position.set(px, .025, pz);
    pave.receiveShadow = true;
    mapGroups.favela.add(pave);
  }

  /* casinhas empilhadas nos quarteirões (mesmas pegadas dos prédios) */
  function house(x, z, w, d) {
    const mat = pick(houseMats);
    const h1 = 3.1 + rnd() * 1.6;
    const mats = [mat, mat, zincMat, zincMat, mat, mat];
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, h1, d), mats);
    base.position.set(x, h1 / 2, z);
    base.castShadow = true; base.receiveShadow = true;
    mapGroups.favela.add(base);
    colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, map: 'favela' });
    // telhado de zinco levemente inclinado
    const roof = fbox(x, h1 + .16, z, w + .5, .14, d + .5, zincMat, false);
    roof.rotation.z = (rnd() - .5) * .07;
    let topY = h1 + .23;
    // segundo andar recuado (casinha empilhada)
    if (rnd() < .72) {
      const w2 = w * (.62 + rnd() * .25), d2 = d * (.62 + rnd() * .25);
      const h2 = 2.7 + rnd() * 1.3;
      const ox = (rnd() - .5) * (w - w2) * .8, oz = (rnd() - .5) * (d - d2) * .8;
      const mat2 = pick(houseMats);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(w2, h2, d2),
        [mat2, mat2, zincMat, zincMat, mat2, mat2]);
      upper.position.set(x + ox, h1 + h2 / 2, z + oz);
      upper.castShadow = true; upper.receiveShadow = true;
      mapGroups.favela.add(upper);
      const roof2 = fbox(x + ox, h1 + h2 + .15, z + oz, w2 + .45, .13, d2 + .45, zincMat, false);
      roof2.rotation.x = (rnd() - .5) * .08;
      topY = h1 + h2 + .22;
      if (rnd() < .55) waterTank(x + ox + w2 / 4, topY, z + oz - d2 / 4);
    } else if (rnd() < .7) {
      waterTank(x + w / 4, topY, z - d / 4);
    }
    // antena de TV no telhado
    if (rnd() < .6) {
      const ax = x - w / 4 + rnd() * 2, az = z + d / 4 - rnd() * 2;
      cyl(ax, topY + 1.1, az, .03, 2.2, MAT.metal, false);
      fbox(ax, topY + 1.9, az, 1.0, .04, .04, MAT.metal, false);
      fbox(ax, topY + 1.55, az, .7, .04, .04, MAT.metal, false);
    }
    // toldo colorido sobre a porta (lado da rua mais próxima)
    if (rnd() < .5) {
      const side = x >= 0 ? -1 : 1;
      const awn = fbox(x + side * (w / 2 + .55), 2.55, z, 1.15, .1, 2.4,
        new THREE.MeshStandardMaterial({ color: pick([0xe65100, 0x1565c0, 0x2e7d32, 0xc2185b]), roughness: .85 }), false);
      awn.rotation.z = side * .3;
    }
  }
  for (const bx of [-18, 18, -46, 46]) for (const bz of [-36, -12, 12, 36])
    for (const ox of [-3.85, 3.85]) for (const oz of [-3.85, 3.85])
      house(bx + ox, bz + oz, 7.3, 7.3);

  /* muros do perímetro pichados */
  fbox(0, 2.6, -60, 124, 5.2, 1.6, graffitiMat);
  fbox(0, 2.6, 60, 124, 5.2, 1.6, graffitiMat);
  fbox(-60, 2.6, 0, 1.6, 5.2, 124, graffitiMat);
  fbox(60, 2.6, 0, 1.6, 5.2, 124, graffitiMat);

  /* passarela de madeira sobre a viela central (mesmo lugar da ponte) */
  fbox(0, 6.4, -14, 74, .35, 4.6, MAT.wood, false);
  fbox(0, 7.15, -16.2, 74, .12, .12, MAT.wood, false);
  fbox(0, 7.15, -11.8, 74, .12, .12, MAT.wood, false);
  for (let x = -36; x <= 36; x += 3) {
    fbox(x, 6.75, -16.2, .09, .85, .09, MAT.wood, false);
    fbox(x, 6.75, -11.8, .09, .85, .09, MAT.wood, false);
  }
  for (const px of [-26, -9.5, 9.5, 26]) fbox(px, 3.1, -14, 1.4, 6.2, 3.2, MAT.concrete);
  for (const [letter, bg, sx] of [['A', '#1565c0', -4.6], ['B', '#e65100', 4.6]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshStandardMaterial({ map: signTex(letter, bg), roughness: .7, side: THREE.DoubleSide }));
    p.position.set(sx, 5.1, -11.6);
    mapGroups.favela.add(p);
  }
  sign('B', '#e65100', 10.6, 4.4, -6, -Math.PI / 2);
  sign('A', '#1565c0', 10.6, 3.4, 4, -Math.PI / 2);
  sign('A', '#1565c0', -10.6, 4.4, 30, Math.PI / 2);
  sign('B', '#e65100', -10.6, 4.4, -34, Math.PI / 2);

  /* coberturas da viela: caixas, barreiras, sacos de areia, barris
     (mesmas posições-chave da praça, sem trocar por GLB) */
  function fCrate(x, z, s = 1.5, y = null) { fbox(x, y === null ? s / 2 : y, z, s, s, s, MAT.wood); }
  function fBarrier(x, z, ry = 0) {
    const m = fbox(x, .65, z, 2.6, 1.3, .7, MAT.concrete, false);
    m.rotation.y = ry;
    const c = Math.abs(Math.cos(ry)), sn = Math.abs(Math.sin(ry));
    const hw = (2.6 * c + .7 * sn) / 2, hd = (2.6 * sn + .7 * c) / 2;
    colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, map: 'favela' });
  }
  function fSandbags(x, z, ry = 0) {
    const g = new THREE.Group();
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 5 - (row === 2 ? 1 : 0); i++) {
        const sm = new THREE.Mesh(new THREE.SphereGeometry(.42, 8, 6), MAT.sand);
        sm.scale.set(1.25, .55, .8);
        sm.position.set(-1.1 + i * .55 + (row % 2) * .24, .24 + row * .34, 0);
        sm.castShadow = true; sm.receiveShadow = true;
        g.add(sm);
      }
    g.position.set(x, 0, z); g.rotation.y = ry;
    mapGroups.favela.add(g);
    colliders.push({ minX: x - 1.5, maxX: x + 1.5, minZ: z - .55, maxZ: z + .55, map: 'favela' });
  }
  fCrate(-6.8, 10); fCrate(-6.8, 11.7); fCrate(-6.8, 10.8, 1.3, 2.15);
  fCrate(6.6, -2); fCrate(6.6, -.3); fCrate(-6.6, -18);
  fCrate(6.8, 30); fCrate(6.8, 31.7); fCrate(-30, -14); fCrate(30, 16);
  fCrate(0, 24, 1.6); fCrate(-1.8, 24, 1.6); fCrate(0, -24, 1.6); fCrate(1.8, -24, 1.6);
  fBarrier(-6.9, 20); fBarrier(-6.9, 22.8); fBarrier(6.9, -12);
  fBarrier(-3.4, 0); fBarrier(3.4, 0);
  fBarrier(-32, 6, Math.PI / 2); fBarrier(32, -6, Math.PI / 2);
  fSandbags(-6.6, 5); fSandbags(6.6, -20); fSandbags(-6.6, -34);
  fSandbags(32, 20, Math.PI / 2); fSandbags(-32, -20, Math.PI / 2);
  for (const [x, z] of [[5.9, 11], [6.7, 11.2], [-5.9, -8], [29, 2], [-29, -2], [5.9, 42], [-5.9, -42]])
    cyl(x, .55, z, .42, 1.1, MAT.rust);

  /* muros pichados baixos e escadarias encostadas nas casas */
  fbox(10.9, 1.5, 7, .55, 3, 15, graffitiMat);
  fbox(-10.9, 1.5, 16, .55, 3, 12, graffitiMat);
  fbox(10.9, 1.5, -30, .55, 3, 12, graffitiMat);
  fbox(-10.9, 1.5, -12, .55, 3, 12, graffitiMat);
  function stairs(x, z, side) {
    for (let i = 0; i < 7; i++)
      fbox(x + side * i * .42, .22 + i * .44, z, .85, .44 + i * .44, 1.7, MAT.concrete, i === 0);
    colliders.push({
      minX: Math.min(x, x + side * 2.6) - .45, maxX: Math.max(x, x + side * 2.6) + .45,
      minZ: z - .85, maxZ: z + .85, map: 'favela',
    });
  }
  stairs(-8.2, 26, -1); stairs(8.2, -26, 1); stairs(-8.2, -40, -1); stairs(8.2, 40, 1);
  stairs(-29.5, 14, -1); stairs(29.5, -14, 1);

  /* postes com fios cruzando a viela + varais */
  const wireMat = new THREE.LineBasicMaterial({ color: 0x1c1c22, transparent: true, opacity: .85 });
  function wire(a, b, sag = 1.1) {
    const mid = a.clone().add(b).multiplyScalar(.5); mid.y -= sag;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(14));
    mapGroups.favela.add(new THREE.Line(geo, wireMat));
  }
  const poleTops = [];
  for (const z of [-44, -28, -4, 12, 28, 44]) {
    for (const sx of [-8.8, 8.8]) {
      cyl(sx, 3.6, z + (sx > 0 ? 6 : 0), .09, 7.2, MAT.trunk, false);
      fbox(sx, 6.9, z + (sx > 0 ? 6 : 0), 1.5, .1, .1, MAT.trunk, false);
      poleTops.push(new THREE.Vector3(sx, 7.05, z + (sx > 0 ? 6 : 0)));
    }
  }
  for (let i = 0; i + 1 < poleTops.length; i++) {
    wire(poleTops[i], poleTops[i + 1], 1.3);
    if (i + 2 < poleTops.length) wire(poleTops[i], poleTops[i + 2], .8);
  }
  // varais com roupa colorida entre as casas
  const clothCols = [0xe65100, 0x1565c0, 0xf5f5f5, 0x2e7d32, 0xc2185b, 0xf9a825];
  for (const [z, y] of [[18, 4.6], [-8, 5.0], [34, 4.4], [-36, 4.8]]) {
    wire(new THREE.Vector3(-10.4, y, z), new THREE.Vector3(10.4, y, z), .7);
    for (let i = 0; i < 6; i++) {
      const cx = -7.5 + i * 3 + rnd() * 1.2;
      const cloth = fbox(cx, y - .55 - Math.abs(cx) * .012, z, 1.15, 1.05, .05,
        new THREE.MeshStandardMaterial({ color: clothCols[i % clothCols.length], roughness: .95, side: THREE.DoubleSide }), false);
      cloth.rotation.y = (rnd() - .5) * .3;
    }
  }
  favelaBush(10.3, 18); favelaBush(-10.3, 8); favelaBush(10.4, -4, 1.2);
  favelaBush(-10.4, -22, 1.15); favelaBush(10.4, 36); favelaBush(-10.4, 42, 1.2);
  tree(-11.5, 30); tree(11.5, -30); tree(-40, 0); tree(40, 0);

  buildMap = 'praca';
}

/* Troca o cenário visível + textos do HUD conforme o mapa da sala */
const MAP_INFO = {
  praca: { place: 'PRAÇA DE TREINAMENTO<br><span>Setor B · Corredor Central</span>', objective: 'Objetivo: Controlar o Setor B <svg class="ic objIc" aria-hidden="true"><use href="#i-target"/></svg>' },
  favela: { place: 'FAVELA<br><span>Viela Central · Setor B</span>', objective: 'Objetivo: Controlar a Viela <svg class="ic objIc" aria-hidden="true"><use href="#i-target"/></svg>' },
};
function setMap(name) {
  currentMap = MAP_INFO[name] ? name : 'praca';
  mapGroups.praca.visible = currentMap === 'praca';
  mapGroups.favela.visible = currentMap === 'favela';
  const place = $('place'); if (place) place.innerHTML = MAP_INFO[currentMap].place;
  const obj = $('objective'); if (obj) obj.innerHTML = MAP_INFO[currentMap].objective;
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
const camoMat = new THREE.MeshStandardMaterial({ map: texCamo, color: 0xb8bda6, roughness: .95 });
const gloveMat = new THREE.MeshStandardMaterial({ color: 0x3a3f33, roughness: .9 });
function gbox(parent, x, y, z, w, h, d, mat = gunMetal, rx = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.x = rx;
  parent.add(m);
  return m;
}
function buildViewGun(kind) {
  const g = new THREE.Group();
  let mag = null, muzzle = null, magCurve = null, charge = null;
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
  // detalhes que continuam visíveis sobre o modelo GLB: mira traseira,
  // trilho superior e carregador curvo (como na referência)
  if (kind !== 'deagle') {
    const detail = new THREE.Group(); detail.name = 'detail'; g.add(detail);
    // mira traseira com abertura (anel + hastes)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.026, .008, 8, 18), gunDark);
    ring.position.set(0, .105, .1); detail.add(ring);
    gbox(detail, -.03, .075, .1, .012, .05, .03, gunDark);
    gbox(detail, .03, .075, .1, .012, .05, .03, gunDark);
    gbox(detail, 0, .058, .1, .07, .016, .04, gunDark);
    // trilho picatinny sobre o guarda-mão
    for (let i = 0; i < 9; i++) gbox(detail, 0, .062, -.42 + i * .055, .05, .014, .024, gunDark);
    // carregador curvo em segmentos
    magCurve = new THREE.Group(); magCurve.position.set(0, -.06, -.05); detail.add(magCurve);
    for (let i = 0; i < 4; i++) {
      const seg = gbox(magCurve, 0, -.045 - i * .052, .006 + i * .02, .042, .06, .062, gunMetal);
      seg.rotation.x = .1 + i * .13;
    }
    // seletor e retém do carregador
    const sel = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, .02, 10), gunDark);
    sel.rotation.z = Math.PI / 2; sel.position.set(.04, -.01, .08); detail.add(sel);
    if (kind === 'm4') {
      // M4 detalhada no estilo da referência do Daniel (a "Arma M4" do
      // Sketchfab não é baixável e não tem licença declarada — API:
      // isDownloadable=false, license vazia, download 401; reforçamos a
      // arma livre atual com detalhes procedurais em vez de copiar o modelo)
      const steel = new THREE.MeshStandardMaterial({ color: 0x2e3338, roughness: .32, metalness: .85 });
      const polymer = new THREE.MeshStandardMaterial({ color: 0x1f2225, roughness: .72, metalness: .15 });
      // janela de ejeção + tampa + forward assist (lado direito, visível p/ o jogador)
      gbox(detail, .031, .018, -.02, .006, .032, .11, steel);
      gbox(detail, .033, .018, -.02, .004, .024, .09, polymer);
      const fa = new THREE.Mesh(new THREE.CylinderGeometry(.011, .013, .035, 10), steel);
      fa.rotation.z = 1.1; fa.position.set(.04, -.005, .045); detail.add(fa);
      // alavanca de manejo atrás da mira (grupo animado na recarga)
      charge = new THREE.Group(); charge.position.set(0, .045, .16); detail.add(charge);
      gbox(charge, 0, 0, 0, .075, .014, .03, steel);
      gbox(charge, -.045, 0, .005, .03, .02, .035, polymer);
      gbox(charge, .045, 0, .005, .03, .02, .035, polymer);
      // trilhos laterais e inferior do guarda-mão + grip vertical
      for (const sx of [-1, 1]) for (let i = 0; i < 7; i++)
        gbox(detail, sx * .033, -.01, -.44 + i * .055, .012, .04, .026, polymer);
      for (let i = 0; i < 7; i++) gbox(detail, 0, -.052, -.44 + i * .055, .045, .012, .026, polymer);
      const vgrip = gbox(detail, 0, -.105, -.34, .034, .09, .042, polymer); vgrip.rotation.x = .12;
      for (let i = 0; i < 3; i++) gbox(detail, 0, -.085 - i * .022, -.345 + i * .003, .038, .008, .046, steel);
      // mira dianteira com poste e proteções laterais
      gbox(detail, 0, .085, -.5, .008, .055, .01, steel);
      gbox(detail, -.026, .07, -.5, .01, .05, .014, steel);
      gbox(detail, .026, .07, -.5, .01, .05, .014, steel);
      gbox(detail, 0, .045, -.5, .06, .016, .03, steel);
      // quebra-chamas com fendas
      const fh = new THREE.Mesh(new THREE.CylinderGeometry(.017, .017, .07, 12), steel);
      fh.rotation.x = Math.PI / 2; fh.position.set(0, .008, -.72); detail.add(fh);
      for (let i = 0; i < 3; i++) gbox(detail, 0, .008, -.745 + i * .02, .038, .008, .008, polymer);
      // coronha telescópica com tubo, trava e soleira
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(.016, .016, .16, 10), steel);
      tube.rotation.x = Math.PI / 2; tube.position.set(0, .01, .24); detail.add(tube);
      gbox(detail, 0, -.02, .33, .05, .1, .17, polymer);
      gbox(detail, 0, -.085, .3, .04, .03, .09, polymer);
      gbox(detail, 0, -.03, .425, .055, .15, .025, polymer);
      for (let i = 0; i < 4; i++) gbox(detail, .027, -.01 - i * .024, .3, .004, .012, .1, steel);
      // guarda-mato + gatilho + empunhadura com frisos
      gbox(detail, 0, -.075, .02, .014, .012, .11, steel);
      const trig = gbox(detail, 0, -.055, .045, .01, .04, .014, steel); trig.rotation.x = .25;
      for (let i = 0; i < 4; i++) {
        const rib = gbox(detail, 0, -.085 - i * .026, .105 + i * .009, .046, .009, .06, polymer);
        rib.rotation.x = .3;
      }
      // nervuras do carregador curvo
      for (let i = 0; i < 5; i++) {
        const rib = gbox(magCurve, 0, -.04 - i * .042, .004 + i * .016, .047, .008, .067, steel);
        rib.rotation.x = .1 + i * .11;
      }
      // marcações gravadas no receptor (textura procedural)
      const mc = document.createElement('canvas'); mc.width = 256; mc.height = 64;
      const mg = mc.getContext('2d');
      mg.fillStyle = '#2b2f34'; mg.fillRect(0, 0, 256, 64);
      mg.fillStyle = 'rgba(220,225,230,.85)'; mg.font = 'bold 22px Arial';
      mg.fillText('M4A1  5.56mm', 14, 28);
      mg.font = '15px Arial'; mg.fillStyle = 'rgba(200,205,210,.6)';
      mg.fillText('STRIKE POINT · AUTO', 14, 52);
      const markTex = new THREE.CanvasTexture(mc);
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(.17, .042),
        new THREE.MeshStandardMaterial({ map: markTex, roughness: .45, metalness: .5 }));
      mark.position.set(.032, -.028, .02); mark.rotation.y = Math.PI / 2; detail.add(mark);
    }
  }
  // mãos com luva + mangas camufladas
  const handR = new THREE.Group(); handR.name = 'hand'; handR.position.set(.01, -.13, kind === 'deagle' ? .03 : .1); g.add(handR);
  const gloveR = new THREE.Mesh(new THREE.SphereGeometry(.045, 10, 8), gloveMat);
  gloveR.scale.set(.85, 1.15, 1.1); handR.add(gloveR);
  const sleeveR = new THREE.Mesh(new THREE.CylinderGeometry(.042, .056, .34, 12), camoMat);
  sleeveR.position.set(.1, -.24, .24); sleeveR.rotation.x = 1.18; sleeveR.rotation.z = -.32; handR.add(sleeveR);
  let handL = null;
  if (kind !== 'deagle') {
    handL = new THREE.Group(); handL.name = 'hand'; handL.position.set(-.01, -.075, -.36); g.add(handL);
    const gloveL = new THREE.Mesh(new THREE.SphereGeometry(.046, 10, 8), gloveMat);
    gloveL.scale.set(.9, .8, 1.35); handL.add(gloveL);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.CapsuleGeometry(.011, .035, 3, 6), gloveMat);
      f.position.set(-.032, .01, -.045 + i * .026); f.rotation.z = 1.15; handL.add(f);
    }
    const sleeveL = new THREE.Mesh(new THREE.CylinderGeometry(.04, .054, .32, 12), camoMat);
    sleeveL.position.set(-.12, -.22, .2); sleeveL.rotation.x = 1.12; sleeveL.rotation.z = .42; handL.add(sleeveL);
  }
  // clarão do disparo
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(.34, .34),
    new THREE.MeshBasicMaterial({ color: 0xffc65c, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  flash.position.copy(muzzle.position); flash.position.z -= .06;
  g.add(flash);
  const flash2 = flash.clone(); flash2.rotation.z = Math.PI / 2; g.add(flash2);
  // deslocamento extra só no retrato (pistola é curta e ficaria no centro)
  const portraitOffset = kind === 'deagle' ? { x: .055, y: -.06 } : kind === 'awp' ? { x: -.015, y: .01 } : { x: 0, y: 0 };
  // bases p/ animação procedural estilo CS (sacar, recarga, balanço)
  const hands = handL ? [handR, handL] : [handR];
  for (const h of hands) h.userData.base = h.position.clone();
  return {
    group: g, mag, magCurve, charge, hands, handL, muzzle, flash, flash2, kind, portraitOffset,
    magBaseY: mag ? mag.position.y : 0,
    magCurveBaseY: magCurve ? magCurve.position.y : 0,
    chargeBaseZ: charge ? charge.position.z : 0,
  };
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
function buildSoldier(team, name, skinKind) {
  const accent = new THREE.MeshStandardMaterial({ color: team === 'alpha' ? 0x1565c0 : 0xe65100, roughness: .8 });
  const uniform = new THREE.MeshStandardMaterial({
    map: texCamo, roughness: .95,
    color: team === 'alpha' ? 0x9fb4c4 : 0xc4a582,
  });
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
  const nameSp = nameSprite(name, team);
  root.add(nameSp);
  const ring = new THREE.Mesh(new THREE.RingGeometry(.42, .52, 24),
    new THREE.MeshBasicMaterial({ color: team === 'alpha' ? 0x42a5f5 : 0xff9800, transparent: true, opacity: .75, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .03;
  root.add(ring);
  return { root, legs, torso, armR, armL, headG, procParts, team, skin: skinKind || 'camo', nameSp, ring, phase: Math.random() * 6, mixer: null, actions: null, currentAction: null, attached: false, staticWrap: null, fallT: 0 };
}


/* ================= Modelos 3D livres (GLB) =================
   Sketchfab exige conta/token p/ download (API responde 401 sem autenticação),
   então usamos equivalentes CC0 do Poly Pizza/Quaternius. Créditos no menu/README.
   Se um GLB falhar, o modelo procedural continua visível (fallback). */
const MODEL_FILES = {
  rifle: 'models/rifle.glb', sniper: 'models/sniper.glb', pistol: 'models/pistol.glb',
  swat: 'models/swat.glb', ww2: 'models/soldier-ww2.glb', specops: 'models/soldier-specops.glb', crate: 'models/crate.glb', barrier: 'models/barrier.glb',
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
    mapGroups.praca.add(wrap);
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
      if (child.name !== 'hand' && child.name !== 'detail' && child !== vg.flash && child !== vg.flash2) child.visible = false;
    }
    vg.group.add(wrap);
    vg.glb = wrap;
  }
}
const SKIN_CONF = {
  // kind: modelo GLB; tint: cor multiplicada na textura; animated: usa clips do modelo
  swat:    { model: 'swat', animated: true },
  camo:    { model: 'ww2', tint: 0xd8e4d2 },
  desert:  { model: 'ww2', tint: 0xf0d9a8 },
  specops: { model: 'specops', tint: 0xb9c2cc, skull: true },
};
function attachRifleToSoldier(soldier, y) {
  const rifleRaw = cloneModel('rifle');
  if (!rifleRaw) return;
  const rb = new THREE.Box3().setFromObject(rifleRaw);
  const rs = rb.getSize(new THREE.Vector3());
  const rc = rb.getCenter(new THREE.Vector3());
  const rScale = .78 / Math.max(rs.x, rs.z, .0001);
  rifleRaw.scale.setScalar(rScale);
  rifleRaw.position.set(-rc.x * rScale, -rc.y * rScale, -rc.z * rScale);
  const rifleWrap = new THREE.Group();
  rifleWrap.add(rifleRaw);
  rifleWrap.rotation.y = Math.PI / 2;
  rifleWrap.rotation.x = .12;
  rifleWrap.position.set(.14, y, -.34);
  soldier.root.add(rifleWrap);
  soldier.rifleWrap = rifleWrap;
}
function attachSoldierModel(soldier) {
  if (soldier.attached) return;
  const conf = SKIN_CONF[soldier.skin] || SKIN_CONF.camo;
  // fallback: se o modelo escolhido não carregou, usa o SWAT; se nem ele, procedural
  const kind = modelTemplates[conf.model] ? conf.model : (modelTemplates.swat ? 'swat' : null);
  if (!kind) return;
  const raw = cloneModel(kind);
  if (!raw) return;
  const teamColor = soldier.team === 'alpha' ? 0x42a5f5 : 0xff9800;
  if (kind === 'swat') {
    const tint = new THREE.Color(soldier.team === 'alpha' ? 0x46586a : 0x6e5a40);
    raw.traverse((o) => {
      if (o.isMesh && o.material) {
        o.material = o.material.clone();
        if (o.material.name && o.material.name.startsWith('Swat')) {
          o.material.color.lerp(tint, .62);
          o.material.color.multiplyScalar(.82);
        }
      }
    });
    const wrap = new THREE.Group();
    wrap.add(raw);
    wrap.scale.setScalar(1.04);
    wrap.rotation.y = Math.PI;
    raw.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
    soldier.root.add(wrap);
    soldier.staticWrap = wrap;
    attachRifleToSoldier(soldier, 1.28);
    const mixer = new THREE.AnimationMixer(raw);
    const byName = {};
    for (const clip of modelTemplates.swat.animations) byName[clip.name.split('|').pop()] = mixer.clipAction(clip);
    soldier.mixer = mixer;
    soldier.actions = byName;
    soldier.currentAction = byName.Idle_Gun || byName.Walk || null;
    if (soldier.currentAction) soldier.currentAction.play();
  } else {
    // soldado estático texturizado (1,9 m, centro na origem): escala p/ ~1,78 m, pés no chão
    const tint = new THREE.Color(conf.tint || 0xffffff);
    // leve tingimento do time por cima da cor da skin
    tint.lerp(new THREE.Color(soldier.team === 'alpha' ? 0x9fc4e8 : 0xe8c49f), .18);
    raw.traverse((o) => {
      if (o.isMesh && o.material) {
        o.material = o.material.clone();
        if (o.material.color) o.material.color.copy(tint);
        o.material.metalness = .05;
        o.material.roughness = .92;
        o.castShadow = true; o.receiveShadow = true;
      }
    });
    const wrap = new THREE.Group();
    raw.position.y = .95;
    wrap.add(raw);
    wrap.scale.setScalar(.94);
    wrap.rotation.y = Math.PI; // modelo olha p/ +z; no jogo a frente é -z
    // faixa do time no capacete + braçadeira (identificação Alpha/Bravo)
    const accent = new THREE.MeshStandardMaterial({ color: teamColor, roughness: .7 });
    const band = new THREE.Mesh(new THREE.TorusGeometry(.145, .022, 8, 20), accent);
    band.rotation.x = Math.PI / 2; band.position.y = 1.78; band.scale.set(1, 1.08, 1);
    wrap.add(band);
    const armBand = new THREE.Mesh(new THREE.CylinderGeometry(.085, .09, .12, 12), accent);
    armBand.position.set(-.34, 1.32, 0);
    wrap.add(armBand);
    if (conf.skull) {
      // máscara genérica de caveira (desenho próprio, sem copiar personagem algum):
      // placa branca oval no rosto + olhos escuros
      const bone = new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: .85 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: .9 });
      const mask = new THREE.Mesh(new THREE.SphereGeometry(.105, 16, 12), bone);
      mask.scale.set(.82, 1.15, .55);
      mask.position.set(0, 1.66, .145);
      wrap.add(mask);
      for (const sx of [-.038, .038]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(.021, 10, 8), dark);
        eye.position.set(sx, 1.70, .195);
        wrap.add(eye);
      }
      const nose = new THREE.Mesh(new THREE.ConeGeometry(.016, .035, 8), dark);
      nose.rotation.x = Math.PI;
      nose.position.set(0, 1.64, .20);
      wrap.add(nose);
    }
    soldier.root.add(wrap);
    soldier.staticWrap = wrap;
    attachRifleToSoldier(soldier, 1.08);
  }
  for (const part of soldier.procParts) part.visible = false;
  soldier.attached = true;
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
  skin: 'camo', map: 'praca',
  joined: false, id: null, team: 'alpha', name: 'Jogador', room: 'GERAL',
  pos: new THREE.Vector3(0, 0, 48), velY: 0, onGround: true,
  yaw: 0, pitch: 0, hp: 100, armor: 100, alive: true,
  money: 800, nades: 1, kills: 0, round: 1,
  primary: 'm4', secondary: null, current: 'm4',
  ammo: { m4: { mag: 30, res: 90 }, awp: { mag: 5, res: 30 }, deagle: { mag: 7, res: 35 } },
  reloadingUntil: 0, reloadStart: 0, lastShot: 0, firing: false, aiming: false,
  bobPhase: 0, recoil: 0, stepAcc: 0,
  drawStart: 0, drawUntil: 0, shotCount: 0,
  swayX: 0, swayY: 0, lastYaw: null, lastPitch: null,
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
  $('scoreAlpha').textContent = String(score.alpha).padStart(2, '0');
  $('scoreBravo').textContent = String(score.bravo).padStart(2, '0');
  $('roundChip').textContent = 'Rodada ' + player.round;
  const totalScore = score.alpha + score.bravo;
  $('scoreProgFill').style.width = (totalScore ? (score.alpha / totalScore) * 100 : 50) + '%';
  $('roomChip').textContent = 'Sala ' + player.room + ' · ' + humansOnline + ' online';
}
/* Animação de sacar estilo CS: arma sobe de baixo-direita girando até a
   posição de prontidão. Recriada proceduralmente sobre a M4 livre atual —
   o modelo animado do Sketchfab (port de mod CSS) exige conta p/ baixar
   (download 401) e a origem dos assets é incerta, então não foi usado. */
function startDraw(ms = 480) {
  const now = performance.now();
  player.drawStart = now;
  player.drawUntil = now + ms;
  player.lastYaw = player.yaw; player.lastPitch = player.pitch;
  player.swayX = 0; player.swayY = 0;
}
function switchWeapon(kind) {
  if (!kind || player.current === kind) return;
  if (kind !== player.primary && kind !== player.secondary) return;
  player.current = kind;
  player.reloadingUntil = 0;
  for (const k in viewGuns) viewGuns[k].group.visible = k === kind;
  startDraw(kind === 'awp' ? 650 : 480);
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
  el.innerHTML = '<i class="connDot"></i>' + (ok ? 'online' : 'reconectando…');
  el.className = ok ? 'ok' : 'bad';
}
function send(obj) { if (wsOpen) ws.send(JSON.stringify(obj)); }
function sendJoin() {
  send({ t: 'join', name: player.name, room: player.room, skin: player.skin, map: player.map });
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
    setMap(m.map);
    player.pos.set(m.x, 0, m.z); player.yaw = m.yaw; player.pitch = 0;
    player.hp = 100; player.armor = 100; player.alive = true;
    score = m.score; matchEndsAt = m.endsAt; humansOnline = m.humans;
    player.joined = true;
    startDraw(650);
    $('menu').classList.add('hidden');
    $('hud').classList.remove('hidden');
    if (isTouch) $('touchUI').classList.remove('hidden');
    centerMsg('Você é do time ' + (player.team === 'alpha' ? 'ALPHA' : 'BRAVO'));
    toast('Sala ' + player.room + ' · toque em Convite pra chamar os amigos');
    updateHUD();
    if (!isTouch) (canvas.requestPointerLock && canvas.requestPointerLock() || Promise.resolve()).catch(()=>{});
  } else if (m.t === 'snap') {
    if (m.map && m.map !== currentMap) setMap(m.map);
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
        const soldier = buildSoldier(p.team, p.name, p.skin);
        try { attachSoldierModel(soldier); } catch (e) { console.warn('soldado GLB', e); }
        soldier.root.position.set(p.x, p.y, p.z);
        scene.add(soldier.root);
        r = { data: p, soldier, tx: p.x, ty: p.y, tz: p.z, tyaw: p.yaw };
        remotes.set(p.id, r);
      }
      r.data = p; r.tx = p.x; r.ty = p.y; r.tz = p.z; r.tyaw = p.yaw;
      r.soldier.root.visible = true; // cadáver cai (animação de morte) até renascer
    }
    for (const [id, r] of remotes) {
      if (!seen.has(id)) { scene.remove(r.soldier.root); remotes.delete(id); }
    }
    updateHUD();
  } else if (m.t === 'kill') {
    addFeed(m);
    if (m.killerId === player.id) {
      player.money += m.headshot ? 400 : 300;
      centerMsg(m.headshot ? 'HEADSHOT! +$400' : 'Abate! +$300', 1400);
      updateHUD();
    }
    if (m.victimId === player.id) {
      player.alive = false; player.hp = 0;
      centerMsg('Você morreu — renascendo…', 2800);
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
    startDraw(650);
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
    if (m.name !== player.name) toast(m.name + ' entrou na sala (' + m.humans + ' online)');
    humansOnline = m.humans; updateHUD();
  } else if (m.t === 'leave') {
    toast(m.name + ' saiu da sala');
    humansOnline = m.humans; updateHUD();
  } else if (m.t === 'round') {
    score = m.score; matchEndsAt = m.endsAt; player.round++;
    centerMsg('Nova partida! Placar zerado', 2600);
    updateHUD();
  }
}
function addFeed(m) {
  const feed = $('feed');
  const div = document.createElement('div');
  const kc = m.killerTeam === 'alpha' ? 'a' : 'b';
  const vc = m.victimTeam === 'alpha' ? 'a' : 'b';
  div.innerHTML = `<span class="${kc}">${m.killer}</span> <svg class="ic feedIc${m.headshot ? ' hs' : ''}" aria-hidden="true"><use href="#i-${m.headshot ? 'target' : 'rifle'}"/></svg> <span class="${vc}">${m.victim}</span>`;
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
  const link = location.origin + location.pathname + '#sala=' + code + '&mapa=' + (player.joined ? currentMap : player.map);
  return 'Bora jogar STRIKE POINT comigo! Entra no link e toca em ENTRAR NA SALA ' + code + ': ' + link;
}
async function copyInvite() {
  const text = inviteText();
  try {
    await navigator.clipboard.writeText(text);
    toast('Convite copiado! Cola no WhatsApp/Facebook');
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
  if (now < player.drawUntil - 120) return; // ainda sacando a arma
  player.lastShot = now;
  if (a.mag <= 0) {
    AudioSys.dryFire();
    player.firing = false;
    startReload();
    return;
  }
  a.mag--;
  if (!w.auto) player.firing = false;
  player.shotCount++;
  player.recoil = Math.min(.11, player.recoil + w.kick * 2.6);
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
    if (player.money < prices[item]) { toast('Dinheiro insuficiente — faça abates!'); return; }
    player.money -= prices[item];
    if (item === 'awp') { player.primary = 'awp'; player.ammo.awp = { mag: 5, res: 30 }; switchWeapon('awp'); }
    if (item === 'deagle') { player.secondary = 'deagle'; player.ammo.deagle = { mag: 7, res: 35 }; switchWeapon('deagle'); }
    if (item === 'armor') player.armor = 100;
    if (item === 'nade') player.nades++;
    AudioSys.buy();
    $('shopMoney').textContent = '$' + player.money;
    updateHUD();
    toast('Comprado!');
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
  mm.fillStyle = currentMap === 'favela' ? 'rgba(24,19,13,.94)' : 'rgba(13,18,15,.94)';
  mm.fillRect(0, 0, S, S);
  // ruas
  mm.fillStyle = 'rgba(214,220,216,.34)';
  mm.fillRect(X(-5), 0, 10 * k, S);
  mm.fillRect(X(-37), 0, 10 * k, S); mm.fillRect(X(27), 0, 10 * k, S);
  for (const z of [-24, 0, 24]) mm.fillRect(0, Y(z - 5), S, 10 * k);
  // quarteirões: prédios (praça) ou casinhas coloridas (favela)
  const favCols = ['rgba(217,160,91,.75)', 'rgba(201,111,74,.75)', 'rgba(127,168,184,.75)', 'rgba(168,184,127,.75)'];
  let favIdx = 0;
  for (const bx of [-18, 18, -46, 46]) for (const bz of [-36, -12, 12, 36]) {
    if (currentMap === 'favela') {
      for (const ox of [-3.85, 3.85]) for (const oz of [-3.85, 3.85]) {
        mm.fillStyle = favCols[favIdx++ % favCols.length];
        mm.fillRect(X(bx + ox - 3.65), Y(bz + oz - 3.65), 7.3 * k, 7.3 * k);
        mm.strokeStyle = 'rgba(255,240,220,.5)'; mm.lineWidth = 1;
        mm.strokeRect(X(bx + ox - 3.65), Y(bz + oz - 3.65), 7.3 * k, 7.3 * k);
      }
      continue;
    }
    mm.fillStyle = 'rgba(150,162,156,.5)';
    mm.fillRect(X(bx - 7.5), Y(bz - 7.5), 15 * k, 15 * k);
    mm.strokeStyle = 'rgba(235,240,238,.55)'; mm.lineWidth = 1;
    mm.strokeRect(X(bx - 7.5), Y(bz - 7.5), 15 * k, 15 * k);
    mm.fillStyle = 'rgba(20,28,24,.45)';
    mm.fillRect(X(bx - 3), Y(bz - 3), 6 * k, 6 * k);
  }
  // passarela
  mm.fillStyle = 'rgba(255,204,128,.75)';
  mm.fillRect(0, Y(-15.2), S, 2.4 * k);
  // contêineres e caixas do corredor
  mm.fillStyle = 'rgba(120,160,190,.8)';
  mm.fillRect(X(6.3), Y(12.4), 2.6 * k, 7.2 * k);
  mm.fillRect(X(-8.9), Y(-29.6), 2.6 * k, 7.2 * k);
  // objetivos A/B em selos
  function badge(letter, x, z, bg) {
    mm.fillStyle = bg;
    mm.beginPath(); mm.arc(X(x), Y(z), 8, 0, 7); mm.fill();
    mm.fillStyle = '#fff'; mm.font = '900 10px Arial'; mm.textAlign = 'center';
    mm.fillText(letter, X(x), Y(z) + 3.5);
  }
  badge('A', -32, 34, '#1565c0');
  badge('B', 32, -34, '#e65100');
  // companheiros
  for (const r of remotes.values()) {
    if (!r.data.alive || r.data.team !== player.team) continue;
    mm.fillStyle = player.team === 'alpha' ? '#82c7ff' : '#ffb74d';
    mm.beginPath(); mm.arc(X(r.data.x), Y(r.data.z), 3, 0, 7); mm.fill();
  }
  // inimigos próximos aparecem como ponto vermelho (contato)
  for (const r of remotes.values()) {
    if (!r.data.alive || r.data.team === player.team) continue;
    if (Math.hypot(r.data.x - player.pos.x, r.data.z - player.pos.z) > 34) continue;
    mm.fillStyle = '#ff5252';
    mm.beginPath(); mm.arc(X(r.data.x), Y(r.data.z), 3, 0, 7); mm.fill();
  }
  // jogador (seta com cone de visão)
  mm.save();
  mm.translate(X(player.pos.x), Y(player.pos.z));
  mm.rotate(-player.yaw);
  mm.fillStyle = 'rgba(57,255,90,.22)';
  mm.beginPath(); mm.moveTo(0, 0); mm.lineTo(-7, -15); mm.lineTo(7, -15); mm.closePath(); mm.fill();
  mm.fillStyle = '#39ff5a';
  mm.beginPath(); mm.moveTo(0, -6.5); mm.lineTo(4.2, 5); mm.lineTo(-4.2, 5); mm.closePath(); mm.fill();
  mm.restore();
  mm.strokeStyle = 'rgba(255,255,255,.4)'; mm.lineWidth = 1;
  mm.strokeRect(.5, .5, S - 1, S - 1);
}

/* ================= Movimento / colisão ================= */
function collide(pos, radius = .45) {
  pos.x = clamp(pos.x, -58, 58);
  pos.z = clamp(pos.z, -58, 58);
  for (const c of colliders) {
    if (c.map !== currentMap) continue;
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
  // arma em 1ª pessoa animada estilo CS: sacar, balanço ao andar/correr,
  // respiração parado, sway ao virar a mira, recuo com recuperação,
  // inclinação no ADS e recarga completa (pente + ferrolho + mão esquerda)
  player.recoil *= Math.exp(-dt * 7.5); // recuperação suave do recuo
  if (player.recoil < .0004) player.recoil = 0;
  const vg = viewGuns[player.current];
  const adsT = player.aiming ? 1 : 0;
  adsBlend = lerp(adsBlend, adsT, Math.min(1, dt * 12));
  const running = keys.moving && (keys.run || joyRun);
  const bobAmp = (keys.moving && player.onGround ? (running ? 1.55 : 1) : 0) * (1 - adsBlend * .78);
  const bobX = Math.sin(player.bobPhase) * .013 * bobAmp;
  const bobY2 = Math.abs(Math.cos(player.bobPhase)) * .011 * bobAmp;
  const breathe = keys.moving ? 0 : Math.sin(now * .0016) * .0035 * (1 - adsBlend * .6);
  // sway: arma atrasa levemente ao virar a câmera e volta com mola
  if (player.lastYaw === null) { player.lastYaw = player.yaw; player.lastPitch = player.pitch; }
  let dYaw = player.yaw - player.lastYaw;
  while (dYaw > Math.PI) dYaw -= Math.PI * 2;
  while (dYaw < -Math.PI) dYaw += Math.PI * 2;
  const dPitch = player.pitch - player.lastPitch;
  player.lastYaw = player.yaw; player.lastPitch = player.pitch;
  const swayScale = (1 - adsBlend * .65) / Math.max(dt, .001);
  player.swayX = lerp(player.swayX, clamp(dYaw * swayScale * .006, -.055, .055), Math.min(1, dt * 14));
  player.swayY = lerp(player.swayY, clamp(-dPitch * swayScale * .005, -.04, .04), Math.min(1, dt * 14));
  // sacar: sobe de baixo-direita girando, com leve overshoot no fim
  let drawX = 0, drawY = 0, drawZ = 0, drawRx = 0, drawRz = 0;
  if (now < player.drawUntil) {
    const dp = clamp((now - player.drawStart) / Math.max(player.drawUntil - player.drawStart, 1), 0, 1);
    const e = 1 - Math.pow(1 - dp, 3);                    // easeOutCubic
    const over = Math.sin(dp * Math.PI) * .012;           // assentamento
    drawX = .09 * (1 - e); drawY = -.34 * (1 - e) + over;
    drawZ = .13 * (1 - e); drawRx = .95 * (1 - e); drawRz = -.38 * (1 - e);
  }
  gunRig.position.x = lerp(gunRig.position.x, (adsT ? 0 : gunLayout.x) + bobX - player.swayX, Math.min(1, dt * 16));
  gunRig.position.y = lerp(gunRig.position.y, (adsT ? gunLayout.adsY : gunLayout.y) + bobY2 + breathe + player.swayY, Math.min(1, dt * 16));
  gunRig.position.z = gunLayout.z + player.recoil + drawZ;
  vg.group.position.set(
    vg.portraitOffset.x * gunLayout.portrait * (1 - adsBlend) + drawX,
    vg.portraitOffset.y * gunLayout.portrait * (1 - adsBlend) + drawY, 0);
  const recoilSide = (player.shotCount % 2 ? 1 : -1) * player.recoil * .35;
  gunRig.rotation.x = player.recoil * 2.1 + drawRx + adsBlend * .035;
  gunRig.rotation.y = player.swayX * 1.4;
  gunRig.rotation.z = (keys.moving ? Math.sin(player.bobPhase) * .016 * bobAmp : 0)
    + recoilSide + drawRz + adsBlend * .055; // inclinação leve ao mirar
  // recarga completa em fases: pente sai, mão busca, pente entra, ferrolho
  const seg = (p, a, b) => { const t = clamp((p - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  let magOut = 0, chargePull = 0, handToMag = 0, handToCharge = 0;
  if (player.reloadingUntil) {
    const w = WEAPONS[player.current];
    const p = clamp((now - player.reloadStart) / (w.reload * 1000), 0, 1);
    magOut = seg(p, .02, .2) * (1 - seg(p, .46, .66));
    handToMag = seg(p, 0, .16) * (1 - seg(p, .6, .72));
    chargePull = seg(p, .72, .85) * (1 - seg(p, .87, .98));
    handToCharge = seg(p, .66, .78) * (1 - seg(p, .9, 1));
    const dip = Math.sin(Math.min(1, p * 1.12) * Math.PI);
    gunRig.rotation.x += dip * .34;
    gunRig.rotation.z += dip * .2;
    gunRig.position.y -= dip * .025;
    $('reloadBar').style.width = (p * 100) + '%';
  }
  if (vg.mag) {
    vg.mag.position.y = vg.magBaseY - magOut * .19;
    vg.mag.rotation.x = magOut * .55;
  }
  if (vg.magCurve) {
    vg.magCurve.position.y = vg.magCurveBaseY - magOut * .19;
    vg.magCurve.rotation.x = magOut * .55;
  }
  if (vg.charge) vg.charge.position.z = vg.chargeBaseZ + chargePull * .085;
  if (vg.handL) {
    const b = vg.handL.userData.base;
    vg.handL.position.set(
      b.x + handToMag * .03,
      b.y - handToMag * .17 + handToCharge * .13,
      b.z + handToMag * .22 + handToCharge * .4);
    vg.handL.rotation.x = handToMag * .5 - handToCharge * .35;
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
    if (s.nameSp) s.nameSp.visible = r.data.alive;
    if (s.ring) s.ring.visible = r.data.alive;
    if (!r.data.alive) {
      // queda do corpo (vale p/ modelo animado e estático)
      s.fallT = Math.min(1, (s.fallT || 0) + dt * 2.6);
      const f = s.fallT * s.fallT;
      if (s.staticWrap) { s.staticWrap.rotation.x = -f * 1.45; s.staticWrap.position.y = f * .12; }
      if (s.rifleWrap) s.rifleWrap.visible = s.fallT < .4;
    } else if (s.fallT) {
      s.fallT = 0;
      if (s.staticWrap) { s.staticWrap.rotation.x = 0; s.staticWrap.position.y = 0; }
      if (s.rifleWrap) s.rifleWrap.visible = true;
    }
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
    if (s.staticWrap && r.data.alive) {
      // animação procedural do soldado estático: balanço, inclinação e respiração
      s.phase += dt * (running ? 11 : 2.2);
      const bob = running ? Math.abs(Math.sin(s.phase)) * .07 : Math.sin(s.phase) * .012;
      s.staticWrap.position.y = bob;
      s.staticWrap.rotation.z = running ? Math.sin(s.phase) * .055 : Math.sin(s.phase * .5) * .012;
      s.staticWrap.rotation.x = running ? .14 + Math.sin(s.phase * 2) * .02 : .02;
      if (s.rifleWrap) {
        s.rifleWrap.position.y = 1.08 + bob * .8;
        s.rifleWrap.rotation.z = running ? Math.sin(s.phase) * .05 : 0;
      }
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
  const sndIc = '<svg class="ic" aria-hidden="true"><use href="#i-' + (AudioSys.muted ? 'mute' : 'sound') + '"/></svg>';
  $('soundBtn').innerHTML = sndIc;
  $('soundBtnMenu').innerHTML = sndIc + (AudioSys.muted ? ' Som desligado' : ' Som ligado');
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
  setMap(player.map);
});

/* seleção de soldado (salva no aparelho) */
try {
  const savedSkin = localStorage.getItem('sp-skin');
  if (SKIN_CONF[savedSkin]) player.skin = savedSkin;
} catch (e) {}
function paintSkinPick() {
  for (const b of document.querySelectorAll('#skinGrid button'))
    b.classList.toggle('sel', b.dataset.skin === player.skin);
}
for (const b of document.querySelectorAll('#skinGrid button')) {
  b.addEventListener('click', () => {
    player.skin = b.dataset.skin;
    try { localStorage.setItem('sp-skin', player.skin); } catch (e) {}
    paintSkinPick();
/* seleção de mapa (salva no aparelho; quem cria a sala define o mapa) */
try {
  const savedMap = localStorage.getItem('sp-map');
  if (MAP_INFO[savedMap]) player.map = savedMap;
} catch (e) {}
function paintMapPick() {
  for (const b of document.querySelectorAll('#mapGrid button'))
    b.classList.toggle('sel', b.dataset.map === player.map);
}
for (const b of document.querySelectorAll('#mapGrid button')) {
  b.addEventListener('click', () => {
    player.map = b.dataset.map;
    try { localStorage.setItem('sp-map', player.map); } catch (e) {}
    paintMapPick();
    if (!player.joined) setMap(player.map); // prévia atrás do menu
    AudioSys.unlock(); AudioSys.ui();
  });
}
paintMapPick();
setMap(player.map);
    AudioSys.unlock(); AudioSys.ui();
  });
}
paintSkinPick();
/* estado inicial: nick salvo + sala do link #sala=CÓDIGO */
try { $('nick').value = localStorage.getItem('sp-nick') || ''; } catch (e) {}
{
  const mmHash = location.hash.match(/mapa=(praca|favela)/i);
  if (mmHash) { player.map = mmHash[1].toLowerCase(); paintMapPick(); setMap(player.map); }
  const m = location.hash.match(/sala=([A-Za-z0-9_-]+)/i);
  if (m) {
    $('roomCode').value = m[1].toUpperCase();
    $('joinBtn').textContent = 'ENTRAR NA SALA ' + m[1].toUpperCase();
    $('menuStatus').textContent = 'Convite recebido! Toque em ENTRAR NA SALA ' + m[1].toUpperCase();
  }
}
camera.position.set(0, 2.1, 52);

/* Bússola + marcador de distância do inimigo mais próximo (HUD da referência) */
const _projV = new THREE.Vector3();
function updateCompassAndMarker() {
  let heading = Math.round(((-player.yaw * 180 / Math.PI) % 360 + 360) % 360);
  const dirs = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
  $('compassDir').textContent = dirs[Math.round(heading / 45) % 8] + ' ' + heading + '°';
  $('compassStrip').style.backgroundPosition = (-heading * 25 / 15) + 'px 14px';
  let best = null, bestD = 42;
  for (const r of remotes.values()) {
    if (!r.data.alive || r.data.team === player.team) continue;
    const d = Math.hypot(r.data.x - player.pos.x, r.data.z - player.pos.z);
    if (d < bestD) { bestD = d; best = r; }
  }
  const marker = $('distMarker');
  if (!best || !player.alive) { marker.classList.add('hidden'); return; }
  _projV.set(best.data.x, 2.35, best.data.z).project(camera);
  if (_projV.z > 1 || Math.abs(_projV.x) > .96 || Math.abs(_projV.y) > .96) {
    marker.classList.add('hidden');
    return;
  }
  marker.classList.remove('hidden');
  marker.style.left = ((_projV.x * .5 + .5) * innerWidth) + 'px';
  marker.style.top = ((-_projV.y * .5 + .5) * innerHeight) + 'px';
  $('distText').textContent = Math.round(bestD) + ' m';
}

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
    if (now - mmAt > 120) { mmAt = now; drawMinimap(); updateCompassAndMarker(); }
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
