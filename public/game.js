'use strict';
/* STRIKE POINT — cliente (Three.js via CDN, sem build step) */
const $ = (id) => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
/* Configurações do jogador (salvas no aparelho, aplicadas na hora) */
const SETTINGS = { mouseSens: 1, touchSens: 1, volMaster: 1, volSfx: 1, muted: false, aimAssist: true, cinema: true, fov: isTouch ? 75 : 82, mouseSmooth: false };
try {
  const saved = JSON.parse(localStorage.getItem('sp-settings') || '{}');
  for (const k of Object.keys(SETTINGS)) if (typeof saved[k] === typeof SETTINGS[k]) SETTINGS[k] = saved[k];
} catch (e) {}
function saveSettings() {
  try { localStorage.setItem('sp-settings', JSON.stringify(SETTINGS)); } catch (e) {}
}

/* ================= Tela de carregamento =================
 * Boot: barra ligada ao download real (motor 3D no HTML, modelos GLB
 * aqui). Partida: conectar -> entrar na sala -> mapa pronto -> primeiro
 * snapshot. Nunca tela preta sem explicação: queda de conexão e tempo
 * limite mostram aviso + tentar de novo / voltar ao lobby. */
const LOAD_TIPS = [
  'mire na cabeça para causar dano dobrado.',
  'a granada de fumaça bloqueia a visão dos bots.',
  'a flash cega quem estiver olhando — vire de costas para escapar.',
  'agachar (Ctrl/C) deixa sua mira mais precisa.',
  'no modo zumbi, compre na loja entre as ondas.',
  'moedas Strike se ganham jogando e compram personagens, skins e armas na Loja do lobby.',
  'a faca (tecla 3) derruba de perto e não gasta munição.',
  'copie o convite da sala para chamar os amigos direto para a sua partida.',
];
const LoadScreen = {
  mode: 'boot', pct: (window.__spLoadState && window.__spLoadState.pct) || 4,
  shownAt: performance.now(), tipIdx: 0, tipTimer: null, matchTimer: null,
  hideTimer: null, welcomed: false,
  el(id) { return document.getElementById(id); },
  stage(pct, label) {
    if (pct > this.pct) this.pct = Math.min(100, pct);
    const fill = this.el('loadBarFill'), pc = this.el('loadPct'), lb = this.el('loadStage');
    if (fill) fill.style.width = this.pct + '%';
    if (pc) pc.textContent = Math.round(this.pct) + '%';
    if (lb && label) lb.textContent = label;
    if (window.__spLoadState) { window.__spLoadState.pct = this.pct; if (label) window.__spLoadState.stage = label; }
  },
  warn(text) {
    const w = this.el('loadWarn');
    if (w) { w.textContent = text || ''; w.classList.toggle('hidden', !text); }
    const r = this.el('loadRetry'), b = this.el('loadBack');
    if (r) r.classList.toggle('hidden', !text);
    if (b) b.classList.toggle('hidden', !(text && this.mode === 'match'));
  },
  rotateTip() {
    const t = this.el('loadTipText');
    if (t) t.textContent = LOAD_TIPS[this.tipIdx++ % LOAD_TIPS.length];
  },
  startTips() {
    this.rotateTip();
    clearInterval(this.tipTimer);
    this.tipTimer = setInterval(() => this.rotateTip(), 3600);
  },
  show() {
    const scr = this.el('loadScreen');
    if (scr) scr.classList.remove('hidden');
    this.shownAt = performance.now();
    this.startTips();
  },
  hide() {
    clearInterval(this.tipTimer); clearTimeout(this.matchTimer); clearTimeout(this.hideTimer);
    const scr = this.el('loadScreen');
    if (scr) scr.classList.add('hidden');
    if (window.__spLoadState) window.__spLoadState.ready = true;
    const wasMatch = this.mode === 'match';
    this.mode = null; this.welcomed = false;
    if (wasMatch && typeof player !== 'undefined' && player.joined && !isTouch) {
      const c = document.getElementById('game');
      if (c && c.requestPointerLock) (c.requestPointerLock() || Promise.resolve()).catch(() => {});
    }
  },
  bootModels(done, total) {
    if (this.mode !== 'boot') return;
    this.stage(46 + 46 * (total ? done / total : 1),
      'Carregando modelos... (' + done + '/' + total + ')');
  },
  bootReady() {
    if (this.mode !== 'boot') return;
    this.stage(100, 'Pronto!');
    const wait = Math.max(0, 750 - (performance.now() - this.shownAt));
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => { if (this.mode === 'boot') this.hide(); }, wait + 180);
  },
  showMatch() {
    this.mode = 'match'; this.welcomed = false; this.snapped = false; this.pct = 0;
    const zombie = player.mode === 'zombie';
    const mapName = player.map === 'favela' ? 'FAVELA' : 'PRAÇA';
    const title = this.el('loadTitle'), sub = this.el('loadSub'), obj = this.el('loadObj');
    if (title) title.innerHTML = mapName;
    if (sub) sub.textContent = zombie ? 'Zumbi cooperativo' : 'Mata-mata em equipe';
    if (obj) obj.textContent = zombie
      ? 'Objetivo: sobreviver às 10 ondas com a sua equipe.'
      : 'Objetivo: vencer no placar de abates — ' + (player.map === 'favela' ? 'controle a Viela.' : 'controle o Setor B.');
    this.warn('');
    this.show();
    this.stage(14, 'Conectando ao servidor...');
    clearTimeout(this.matchTimer);
    this.matchTimer = setTimeout(() => {
      if (this.mode === 'match' && !this.welcomed)
        this.warn('A entrada está demorando. O servidor pode estar acordando — tenta de novo ou volta ao lobby.');
    }, 15000);
  },
  matchStage(pct, label) { if (this.mode === 'match') this.stage(pct, label); },
  matchConnLost() {
    if (this.mode !== 'match' || this.welcomed) return;
    this.warn('Conexão caiu durante o carregamento — reconectando sozinho, ou toca em tentar de novo.');
    this.stage(this.pct, 'Reconectando...');
  },
  matchWelcome(map, mode) {
    if (this.mode !== 'match') return;
    this.welcomed = true;
    clearTimeout(this.matchTimer);
    const title = this.el('loadTitle'), sub = this.el('loadSub');
    if (title) title.innerHTML = map === 'favela' ? 'FAVELA' : 'PRAÇA';
    if (sub) sub.textContent = mode === 'zombie' ? 'Zumbi cooperativo' : 'Mata-mata em equipe';
    this.warn('');
    this.stage(88, 'Preparando o mapa...');
    // se o snapshot atrasar, entra mesmo assim (nunca trava na tela)
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => { if (this.mode === 'match') { this.stage(100, 'Pronto!'); this.hide(); } }, 2600);
  },
  matchFirstSnap() {
    // só o PRIMEIRO snapshot: chamar a cada snapshot (90 ms) resetava o
    // timer de esconder (260 ms) e a tela de carregamento nunca saía
    if (this.mode !== 'match' || !this.welcomed || this.snapped) return;
    this.snapped = true;
    this.stage(100, 'Pronto!');
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => { if (this.mode === 'match') this.hide(); }, 260);
  },
};
LoadScreen.startTips();
/* modelos demorando demais nao prendem o jogador na tela inicial:
   o jogo abre e os modelos terminam em segundo plano (fallback ok) */
setTimeout(() => LoadScreen.bootReady(), 9000);
document.getElementById('loadRetry').addEventListener('click', () => {
  if (LoadScreen.mode === 'boot') { location.reload(); return; }
  LoadScreen.warn('');
  LoadScreen.stage(Math.max(LoadScreen.pct, 14), 'Conectando ao servidor...');
  clearTimeout(LoadScreen.matchTimer);
  LoadScreen.matchTimer = setTimeout(() => {
    if (LoadScreen.mode === 'match' && !LoadScreen.welcomed)
      LoadScreen.warn('Ainda não entrou. Confere a internet e tenta de novo, ou volta ao lobby.');
  }, 15000);
  if (wsOpen) sendJoin();
  else { clearTimeout(reconnectTimer); connect(); }
});
document.getElementById('loadBack').addEventListener('click', () => {
  wantJoin = false;
  LoadScreen.hide();
  enterLobby();
});

/* ================= Renderer / cena ================= */
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: !isTouch, powerPreference: 'high-performance',
  stencil: false, depth: true,
});
renderer.setClearColor(0xe08a5a, 1); // reserva de pôr do sol: fundo nunca preto chapado
/* Qualidade adaptativa: começa no teto do aparelho e desce degraus de
   resolução/sombra se o FPS cair, p/ rodar liso no iPhone e bonito no PC. */
/* PC é a prioridade gráfica: Automático já nasce alto no PC (resolução
   cheia, sombra 3072, anisotropia máxima) e leve no celular. O jogador
   pode forçar Alta/Leve no menu; a escolha fica salva no aparelho. */
const QUALITY_PRESETS = {
  auto:  isTouch ? { ratios: [1.35, 1.15, 1, .85], shadows: [1024, 768, 512, 0] }
                 : { ratios: [2.5, 2, 1.75, 1.5], shadows: [3072, 2560, 2048, 1536] },
  high:  isTouch ? { ratios: [1.75, 1.5, 1.25, 1], shadows: [1536, 1280, 1024, 768] }
                 : { ratios: [3, 2.5, 2, 1.75], shadows: [4096, 3072, 2560, 2048] },
  light: { ratios: [.95, .85, .8, .75], shadows: [512, 0, 0, 0] },
};
const QUALITY = {
  // PC nasce em ALTA (gráfico bonito no máximo viável); se o FPS cair
  // de verdade, o ajuste automático desce degraus sozinho. Celular: auto.
  mode: isTouch ? 'auto' : 'high', level: 0,
  ratios: QUALITY_PRESETS[isTouch ? 'auto' : 'high'].ratios,
  shadows: QUALITY_PRESETS[isTouch ? 'auto' : 'high'].shadows,
  emaMs: 16, sinceChange: 0, goodFor: 0,
};
try {
  const savedQ = localStorage.getItem('sp-quality');
  if (QUALITY_PRESETS[savedQ]) QUALITY.mode = savedQ;
} catch (e) {}
function setQualityMode(mode, save = true) {
  if (!QUALITY_PRESETS[mode]) mode = 'auto';
  QUALITY.mode = mode;
  QUALITY.ratios = QUALITY_PRESETS[mode].ratios;
  QUALITY.shadows = QUALITY_PRESETS[mode].shadows;
  QUALITY.level = 0; QUALITY.emaMs = 16; QUALITY.sinceChange = 0; QUALITY.goodFor = 0;
  if (save) { try { localStorage.setItem('sp-quality', mode); } catch (e) {} }
  applyQuality();
}
function qualityTick(frameMs, now) {
  // Desce RÁPIDO quando trava (crítica: "jogo todo travado") e sobe
  // devagar só com folga longa, para não ficar oscilando.
  QUALITY.emaMs = QUALITY.emaMs * .88 + Math.min(frameMs, 80) * .12;
  const slowAt = isTouch ? 20 : 21;      // abaixo de ~50 fps no celular = desce
  const fastAt = isTouch ? 12.5 : 11;
  if (QUALITY.emaMs > slowAt && QUALITY.level < 3) {
    if (now - QUALITY.sinceChange < 1100) return;
    QUALITY.level += QUALITY.emaMs > 42 ? 2 : 1; // travando feio: pula 2 degraus
    QUALITY.level = Math.min(3, QUALITY.level);
    QUALITY.sinceChange = now; QUALITY.goodFor = 0; applyQuality();
  } else if (QUALITY.emaMs < fastAt && QUALITY.level > 0) {
    if (now - QUALITY.sinceChange < 9000) return; // sobe só depois de 9s estável
    if (++QUALITY.goodFor >= 240) {
      QUALITY.level--; QUALITY.sinceChange = now; QUALITY.goodFor = 0; applyQuality();
    }
  } else QUALITY.goodFor = 0;
}
function applyQuality() {
  if (typeof streetLights !== 'undefined')
    for (const pl of streetLights) pl.visible = QUALITY.mode !== 'light' && QUALITY.level < 2;
  try { updateViewDetailQuality(); } catch (e) {} // detalhe fino da M4/braços por qualidade
  const cap = devicePixelRatio || 1;
  renderer.setPixelRatio(Math.min(cap, QUALITY.ratios[QUALITY.level]));
  renderer.setSize(innerWidth, innerHeight);
  if (typeof resizePost === 'function') resizePost();
  const s = QUALITY.shadows[QUALITY.level];
  if (typeof sunLight !== 'undefined') {
    sunLight.castShadow = s > 0; // degrau mais leve: sombra desligada
    if (s > 0 && sunLight.shadow.mapSize.x !== s) {
      sunLight.shadow.mapSize.set(s, s);
      if (sunLight.shadow.map) { sunLight.shadow.map.dispose(); sunLight.shadow.map = null; }
    }
  }
}
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, QUALITY.ratios[0]));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.38;
const MAX_ANISO = Math.min(isTouch ? 8 : 16, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe8a878, 58, 225);
const baseFov = () => clamp(SETTINGS.fov || (isTouch ? 75 : 82), 70, 100); // FOV configurável nas Configurações
const camera = new THREE.PerspectiveCamera(baseFov(), innerWidth / innerHeight, 0.05, 900); // far com folga: céu (raio 320) e sol nunca cortam virando cúpula preta
camera.rotation.order = 'YXZ';
scene.add(camera);

function onViewportChange() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  applyQuality(); // reaplica resolução/sombra no tamanho novo (deitado dos dois lados)
  const hint = document.getElementById('rotateHint');
  if (hint) hint.classList.toggle('hidden', !(isTouch && innerHeight > innerWidth));
}
addEventListener('resize', onViewportChange);
addEventListener('orientationchange', () => setTimeout(onViewportChange, 60));

/* Céu de pôr do sol (gradiente) + sol */
let skyMatRef = null;
{
  const skyGeo = new THREE.SphereGeometry(320, 24, 12);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uCinema: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; uniform float uCinema;
      void main(){
        vec3 d = normalize(vP);
        float h = d.y;
        // gradiente de cinema: azul-petróleo no alto, dourado no meio,
        // laranja queimado no horizonte (orange-teal sutil)
        vec3 top = vec3(0.15,0.33,0.60);
        vec3 mid = vec3(0.95,0.55,0.30);
        vec3 low = vec3(1.0,0.38,0.16);
        vec3 c = h > 0.16 ? mix(mid, top, smoothstep(0.16,0.62,h)) : mix(low, mid, smoothstep(-0.06,0.16,h));
        // clarão quente na direção do sol + faixa dourada no horizonte
        vec3 sunDir = normalize(vec3(-58.0,30.0,-280.0));
        float s = max(dot(d, sunDir), 0.0);
        c += vec3(1.0,0.55,0.22) * pow(s, 6.0) * 0.42;
        c += vec3(1.0,0.72,0.38) * pow(s, 42.0) * 0.75;
        c += vec3(0.95,0.45,0.18) * pow(1.0 - abs(h), 9.0) * 0.30;
        // com o filtro cinema a cena é renderizada em linear HDR e o
        // shader de tela faz ACES+sRGB: converte o céu p/ linear antes
        if (uCinema > 0.5) c = pow(max(c, vec3(0.0)), vec3(2.2)) * 0.9;
        gl_FragColor = vec4(c,1.0);
      }`,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));
  skyMatRef = skyMat; // o filtro cinema liga/desliga a saída linear do céu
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
const hemi = new THREE.HemisphereLight(0xcfe0f2, 0x6b4e33, .85);
scene.add(hemi);
// sol baixo = luz dourada lateral e sombras longas, como na referência.
// A câmera de sombra é menor e segue o jogador (updateSunShadow), então
// a sombra fica nítida sem precisar de mapa gigante no celular.
const sunLight = new THREE.DirectionalLight(0xffa860, 3.4);
const SUN_OFFSET = new THREE.Vector3(-52, 36, -66);
sunLight.position.copy(SUN_OFFSET);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(QUALITY.shadows[0], QUALITY.shadows[0]);
sunLight.shadow.camera.left = -42; sunLight.shadow.camera.right = 42; // câmera menor = sombra bem mais nítida
sunLight.shadow.camera.top = 42; sunLight.shadow.camera.bottom = -42;
sunLight.shadow.camera.near = 5;
sunLight.shadow.camera.far = 190;
sunLight.shadow.bias = -0.00035;
sunLight.shadow.normalBias = .035;
sunLight.shadow.radius = 3;
scene.add(sunLight);
scene.add(sunLight.target);
// luz de preenchimento fria do lado oposto (céu) — tira o preto chapado
// das fachadas na sombra sem achatar o pôr do sol
const skyFill = new THREE.DirectionalLight(0x9db8d8, .5);
skyFill.position.set(48, 42, 58);
scene.add(skyFill);
// luzes quentes dos postes do corredor/viela: profundidade no fim de
// tarde. Só 4, sem sombra; desligam no Leve/degrau baixo (applyQuality).
const streetLights = [];
for (const [lx, lz] of [[-8.8, -18], [8.8, -6], [-8.8, 18], [8.8, 30]]) {
  const pl = new THREE.PointLight(0xffb066, 55, 26, 1.8);
  pl.position.set(lx, 5.2, lz);
  scene.add(pl); streetLights.push(pl);
}
// reflexo de ambiente gerado do próprio céu (PBR): metal, vidro e
// poças ganham brilho quente de fim de tarde. Custo único na abertura.
try {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(
    new THREE.SphereGeometry(50, 16, 10),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP;
        void main(){
          vec3 d = normalize(vP);
          vec3 c = mix(vec3(0.32,0.22,0.14), vec3(0.55,0.68,0.85), smoothstep(-0.25,0.7,d.y));
          float s = max(dot(d, normalize(vec3(-0.55,0.34,-0.76))), 0.0);
          c += vec3(1.0,0.55,0.24) * (pow(s,5.0)*0.9 + pow(s,40.0)*2.2);
          gl_FragColor = vec4(c,1.0);
        }`,
    }));
  envScene.add(envSky);
  scene.environment = pmrem.fromScene(envScene, .04).texture;
  pmrem.dispose();
} catch (e) { /* sem reflexo de ambiente, o jogo segue igual */ }
const _sunFocus = new THREE.Vector3(0, 0, 40);
function updateSunShadow(focus) {
  // encaixa o foco numa grade p/ a sombra não "nadar" ao andar
  const snap = 2;
  const fx = Math.round(focus.x / snap) * snap;
  const fz = Math.round(focus.z / snap) * snap;
  if (fx === _sunFocus.x && fz === _sunFocus.z) return;
  _sunFocus.set(fx, 0, fz);
  sunLight.position.set(fx + SUN_OFFSET.x, SUN_OFFSET.y, fz + SUN_OFFSET.z);
  sunLight.target.position.set(fx, 0, fz);
  sunLight.target.updateMatrixWorld();
}


/* ================= Correção de cor cinematográfica =================
   "Cara de cinema": a cena é renderizada em HDR linear para uma textura
   e um shader de tela cheia aplica exposição, ACES, contraste de filme,
   saturação, orange-teal sutil (sombra fria x luz quente), vinheta e
   grão discreto. A HUD é DOM, fora do canvas: texto e cores dos times
   não são distorcidos. Custo controlado pela qualidade gráfica:
   Alta/Automática = filtro completo; degrau leve (level 3) ou modo
   Leve = render direto com ACES do renderer + vinheta CSS. */
const GRADE = {
  // Praça: pôr do sol dourado. Favela: fim de tarde mais quente e saturado.
  praca:  { fog: 0xe09a68, fogNear: 58, fogFar: 250, exposure: 1.38, postExposure: 1.24,
            contrast: .10, saturation: 1.13, warm: .50, sun: 0xffa860, sunInt: 3.4, hemiInt: .85 },
  // névoa mais longe na Favela: as casinhas baixas do fundo precisam
  // aparecer com cor atrás do muro, sem virar silhueta chapada
  favela: { fog: 0xd98d5f, fogNear: 58, fogFar: 245, exposure: 1.32, postExposure: 1.17,
            contrast: .12, saturation: 1.19, warm: .65, sun: 0xff9a52, sunInt: 3.2, hemiInt: .95 },
};
let gradeMap = 'praca';
const POST = { rt: null, scene: null, cam: null, mat: null, ok: false };
try {
  if (renderer.capabilities.isWebGL2) {
    POST.rt = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.HalfFloatType, colorSpace: THREE.NoColorSpace,
      samples: isTouch ? 0 : 4, // PC mantém antialias; celular já roda sem
    });
    POST.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    POST.mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        tDiffuse: { value: null }, uTime: { value: 0 },
        uExposure: { value: 1.24 }, uContrast: { value: .10 },
        uSaturation: { value: 1.13 }, uWarm: { value: .5 },
        uVignette: { value: .34 }, uGrain: { value: .02 },
        uRes: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform float uTime, uExposure, uContrast, uSaturation, uWarm, uVignette, uGrain;
        uniform vec2 uRes;
        vec3 aces(vec3 x){ // aproximação ACES (Narkowicz): altas luzes douradas sem estourar
          return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
        }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          c *= uExposure;
          // balanço quente do pôr do sol (sem amarelar a tela toda)
          c *= mix(vec3(1.0), vec3(1.07, 1.0, 0.90), uWarm);
          c = aces(c);
          // contraste de filme: pretos firmes sem esmagar o detalhe
          c = pow(c, vec3(1.05));
          c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
          float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(luma), c, uSaturation);
          // orange-teal sutil: sombra puxa p/ azul-petróleo, luz p/ dourado
          float sh = (1.0 - luma) * (1.0 - luma);
          float hi = luma * luma;
          c += vec3(-0.012, 0.010, 0.026) * sh * (0.4 + uWarm);
          c += vec3(0.030, 0.014, -0.012) * hi * uWarm;
          // vinheta suave de lente
          vec2 d = vUv - 0.5;
          c *= 1.0 - uVignette * smoothstep(0.42, 0.95, length(d) * 1.42);
          // grão de filme bem discreto, mais visível na sombra
          float g = hash(vUv * uRes + fract(uTime) * 371.0) - 0.5;
          c += g * uGrain * (1.0 - luma * 0.55);
          // linear -> sRGB (a textura HDR não passa pela conversão do renderer)
          c = clamp(c, 0.0, 1.0);
          c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    POST.scene = new THREE.Scene();
    POST.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), POST.mat));
    POST.ok = true;
  }
} catch (e) { POST.ok = false; /* sem WebGL2/HDR: render direto, jogo igual */ }
function postEnabled() {
  return POST.ok && SETTINGS.cinema && QUALITY.mode !== 'light' && QUALITY.level < 3;
}
function resizePost() {
  if (!POST.ok) return;
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  if (POST.rt.width !== size.x || POST.rt.height !== size.y) POST.rt.setSize(size.x, size.y);
  POST.mat.uniforms.uRes.value.copy(size);
}
function applyGrade(map) {
  gradeMap = GRADE[map] ? map : 'praca';
  const g = GRADE[gradeMap];
  scene.fog.color.setHex(g.fog);
  scene.fog.near = g.fogNear; scene.fog.far = g.fogFar;
  renderer.toneMappingExposure = g.exposure; // caminho direto (sem filtro)
  sunLight.color.setHex(g.sun); sunLight.intensity = g.sunInt;
  hemi.intensity = g.hemiInt;
  if (POST.ok) {
    const u = POST.mat.uniforms;
    u.uExposure.value = g.postExposure;
    u.uContrast.value = g.contrast;
    u.uSaturation.value = g.saturation;
    u.uWarm.value = g.warm;
  }
}
function renderFrame(now) {
  if (!postEnabled()) {
    if (skyMatRef) skyMatRef.uniforms.uCinema.value = 0;
    document.body.classList.remove('cinema-on');
    renderer.render(scene, camera);
    return;
  }
  if (skyMatRef) skyMatRef.uniforms.uCinema.value = 1;
  document.body.classList.add('cinema-on');
  resizePost();
  const u = POST.mat.uniforms;
  u.uTime.value = now * 0.001;
  // grão só onde não custa FPS: PC/Alta completo, celular bem discreto,
  // degrau 2 sem grão (o próximo degrau desliga o filtro inteiro)
  u.uGrain.value = QUALITY.level >= 2 ? 0 : (isTouch ? .016 : .030);
  u.uVignette.value = QUALITY.level >= 2 ? .26 : .34;
  renderer.setRenderTarget(POST.rt);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  u.tDiffuse.value = POST.rt.texture;
  renderer.render(POST.scene, POST.cam);
}
applyGrade('praca');

/* ================= Texturas procedurais ================= */
function canvasTex(w, h, draw, rx = 1, ry = 1) {
  // PC: textura procedural em dobro (1024) p/ chão/parede/contêiner
  // nítidos de perto; celular mantém 512 (memória/FPS no iPhone).
  const scale = (!isTouch && w >= 256) ? 2 : 1;
  const c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale;
  const g = c.getContext('2d');
  g.scale(scale, scale);
  draw(g, w, h);
  if (scale > 1) { // grão fino em resolução nativa: detalhe real, não só esticado
    g.setTransform(1, 0, 0, 1, 0, 0);
    grainOver(g, c.width, c.height, 9000, .10);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = MAX_ANISO;
  return t;
}
function noiseOver(g, w, h, n, alpha) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * alpha})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 2 + Math.random() * 5);
  }
}
/* Grão fino + manchas grandes: quebra a repetição e dá cara de material
   real (poeira, umidade, desgaste) sem baixar textura nenhuma. */
function grainOver(g, w, h, n, alpha) {
  for (let i = 0; i < n; i++) {
    const v = Math.random();
    g.fillStyle = v < .45 ? `rgba(0,0,0,${Math.random() * alpha})`
      : v < .9 ? `rgba(255,246,230,${Math.random() * alpha * .8})`
      : `rgba(122,84,50,${Math.random() * alpha})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2.2, 1 + Math.random() * 2.2);
  }
}
function stainOver(g, w, h, n, dark = true) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * w, y = Math.random() * h, r = 24 + Math.random() * 80;
    const grad = g.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, dark ? 'rgba(38,30,22,.20)' : 'rgba(255,240,214,.13)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.beginPath(); g.ellipse(x, y, r, r * .62, Math.random() * 3, 0, 7); g.fill();
  }
}
function crackOver(g, w, h, n, alpha = .5) {
  g.strokeStyle = `rgba(22,18,14,${alpha})`;
  for (let i = 0; i < n; i++) {
    let x = Math.random() * w, y = Math.random() * h;
    g.lineWidth = .8 + Math.random() * 1.3;
    g.beginPath(); g.moveTo(x, y);
    const steps = 4 + (Math.random() * 5 | 0);
    for (let s = 0; s < steps; s++) {
      x += (Math.random() - .5) * 52; y += (Math.random() - .5) * 52;
      g.lineTo(x, y);
      if (Math.random() < .35) { // ramificação da trinca
        g.moveTo(x, y);
        g.lineTo(x + (Math.random() - .5) * 34, y + (Math.random() - .5) * 34);
        g.moveTo(x, y);
      }
    }
    g.stroke();
  }
}
/* Relevo (bump) reaproveitando a própria textura: a luz rasante do pôr
   do sol passa a "ler" tijolo, concreto, madeira e corrugado. */
function stdMat(opts, bumpScale = 0, env = .32) {
  const m = new THREE.MeshStandardMaterial(opts);
  if (bumpScale && opts.map) {
    m.bumpMap = opts.map; m.bumpScale = bumpScale;
    /* rugosidade variando com a propria textura: mancha/poeira fica
       fosca, parte limpa reflete um pouco — material com vida, sem
       baixar textura nova nem custar por frame */
    m.roughnessMap = opts.map;
  }
  m.envMapIntensity = env;
  return m;
}
const texAsphalt = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#514d49'; g.fillRect(0, 0, w, h); noiseOver(g, w, h, 5200, .16); grainOver(g, w, h, 9000, .16); stainOver(g, w, h, 12); stainOver(g, w, h, 6, false); crackOver(g, w, h, 9, .45);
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
const texConcrete = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#a29886'; g.fillRect(0, 0, w, h); noiseOver(g, w, h, 3200, .13); grainOver(g, w, h, 7000, .13); stainOver(g, w, h, 10); crackOver(g, w, h, 5, .32);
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
const texBrick = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#8d7a68'; g.fillRect(0, 0, w, h);
  const bh = 32, bw = 78;
  for (let row = 0; row < h / bh; row++) {
    for (let col = -1; col < w / bw + 1; col++) {
      const x = col * bw + (row % 2 ? bw / 2 : 0), y = row * bh;
      const tone = 118 + Math.random() * 42;
      g.fillStyle = `rgb(${tone + 34},${tone - 6},${tone - 38})`;
      g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    }
  }
  noiseOver(g, w, h, 2600, .13); grainOver(g, w, h, 6000, .14); stainOver(g, w, h, 8);
  // argamassa funda + tijolos lascados/escuros espalhados
  for (let i = 0; i < 46; i++) {
    g.fillStyle = `rgba(${Math.random() < .5 ? '52,34,24' : '214,190,160'},${.14 + Math.random() * .22})`;
    g.fillRect(Math.random() * w, Math.random() * h, 14 + Math.random() * 52, 8 + Math.random() * 20);
  }
}, 2.4, 1.6);
const texCamo = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#565c42'; g.fillRect(0, 0, w, h);
  const cols = ['#3d4430', '#6b7050', '#2f3527', '#7a7c5c', '#4a4632'];
  for (let i = 0; i < 130; i++) {
    g.fillStyle = cols[i % cols.length];
    g.beginPath();
    g.ellipse(Math.random() * w, Math.random() * h, 12 + Math.random() * 34, 7 + Math.random() * 18, Math.random() * 3, 0, 7);
    g.fill();
  }
  noiseOver(g, w, h, 1800, .1); grainOver(g, w, h, 9000, .12); // trama do tecido
}, 1.6, 1.6);
const texContainer = canvasTex(512, 256, (g, w, h) => {
  // azul-acinzentado desbotado, como o contêiner 07 da referência
  g.fillStyle = '#5d7484'; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 34) {
    g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x, 0, 9, h);
    g.fillStyle = 'rgba(10,18,24,.34)'; g.fillRect(x + 17, 0, 11, h);
  }
  noiseOver(g, w, h, 1800, .15); grainOver(g, w, h, 5000, .13); stainOver(g, w, h, 8);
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
const texWood = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#96703f'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 64) {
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
  noiseOver(g, w, h, 1400, .12); grainOver(g, w, h, 5000, .12); stainOver(g, w, h, 7);
  g.strokeStyle = 'rgba(70,45,20,.9)'; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14);
  g.beginPath(); g.moveTo(0, h); g.lineTo(w, 0); g.lineWidth = 10; g.stroke();
  g.fillStyle = 'rgba(40,25,10,.75)'; g.font = 'bold 26px Arial'; g.fillText('A-03', 22, 52);
});
function facadeTex(base, winLit) {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h); noiseOver(g, w, h, 2200, .1); grainOver(g, w, h, 6000, .11); stainOver(g, w, h, 9); crackOver(g, w, h, 4, .26);
    // faixas de laje entre andares + sujeira sob cada janela
    g.fillStyle = 'rgba(60,48,36,.28)';
    for (let y = 0; y < h; y += 104) g.fillRect(0, y, w, 5);
    for (let y = 26; y < h - 70; y += 104) for (let x = 26; x < w - 60; x += 104) {
      const lit = Math.random() < winLit;
      // moldura funda e peitoril
      g.fillStyle = 'rgba(40,32,24,.55)'; g.fillRect(x - 5, y - 5, 78, 88);
      g.fillStyle = '#e6dcc8'; g.fillRect(x - 3, y - 3, 74, 84);
      const wg = g.createLinearGradient(x, y, x + 68, y + 78);
      if (lit) { wg.addColorStop(0, '#ffe9b0'); wg.addColorStop(1, '#e8a94e'); }
      else { wg.addColorStop(0, '#5d7488'); wg.addColorStop(.45, '#2c3540'); wg.addColorStop(1, '#1d242e'); }
      g.fillStyle = wg; g.fillRect(x, y, 68, 78);
      // reflexo diagonal do céu/pôr do sol no vidro
      g.fillStyle = lit ? 'rgba(255,255,255,.20)' : 'rgba(255,190,130,.30)';
      g.beginPath(); g.moveTo(x + 8, y + 78); g.lineTo(x + 38, y); g.lineTo(x + 56, y); g.lineTo(x + 26, y + 78); g.fill();
      g.fillStyle = 'rgba(20,16,12,.8)';
      g.fillRect(x + 32, y, 4, 78); g.fillRect(x, y + 37, 68, 4);
      // cortina/persiana em algumas janelas
      if (Math.random() < .4) { g.fillStyle = 'rgba(238,230,214,.75)'; g.fillRect(x + 3, y + 3, 29, 44); }
      // ar-condicionado e mancha de escorrimento
      if (Math.random() < .45) {
        g.fillStyle = '#c9c2b2'; g.fillRect(x + 8, y + 84, 44, 26);
        g.fillStyle = 'rgba(40,36,30,.6)';
        for (let i = 0; i < 4; i++) g.fillRect(x + 12, y + 89 + i * 5, 36, 2.4);
      }
      const sg = g.createLinearGradient(x, y + 78, x, y + 118);
      sg.addColorStop(0, 'rgba(58,46,34,.34)'); sg.addColorStop(1, 'rgba(58,46,34,0)');
      g.fillStyle = sg; g.fillRect(x + 4, y + 78, 60, 40);
    }
    // rodapé encardido
    const bg2 = g.createLinearGradient(0, h - 70, 0, h);
    bg2.addColorStop(0, 'rgba(46,36,26,0)'); bg2.addColorStop(1, 'rgba(46,36,26,.5)');
    g.fillStyle = bg2; g.fillRect(0, h - 70, w, 70);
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
  asphalt: stdMat({ map: texAsphalt, roughness: .94 }, .9, .22),
  concrete: stdMat({ map: texConcrete, roughness: .93 }, .8, .26),
  container: stdMat({ map: texContainer, roughness: .48, metalness: .55 }, 1.4, .75),
  wood: stdMat({ map: texWood, roughness: .88 }, .9, .3),
  facadeA: stdMat({ map: texFacadeA, roughness: .9 }, .55, .3),
  facadeB: stdMat({ map: texFacadeB, roughness: .9 }, .55, .3),
  facadeC: stdMat({ map: texFacadeC, roughness: .9 }, .55, .3),
  roof: stdMat({ map: texConcrete, color: 0x8a7a68, roughness: 1 }, .7, .2),
  metal: stdMat({ color: 0x454d55, roughness: .38, metalness: .82 }, 0, .9),
  rust: stdMat({ map: texContainer, color: 0xb98a68, roughness: .78, metalness: .35 }, 1, .45),
  sand: stdMat({ map: texCamo, color: 0xcbb489, roughness: 1 }, .8, .18),
  leaf: stdMat({ map: texCamo, color: 0x7d9a58, roughness: 1 }, .6, .22),
  leafDark: stdMat({ map: texCamo, color: 0x55703c, roughness: 1 }, .6, .2),
  trunk: stdMat({ map: texWood, color: 0x8a6a4e, roughness: 1 }, 1, .2),
  stripe: stdMat({ color: 0xd8b13a, roughness: .75 }, 0, .3),
  brick: stdMat({ map: texBrick, roughness: .94 }, 1.6, .26),
  camo: stdMat({ map: texCamo, roughness: .95 }, .5, .25),
  wallSetorB: stdMat({ map: texWallSetorB, roughness: .94 }, .8, .26),
  blockB2: stdMat({ map: texBlockB2, roughness: .94 }, .8, .26),
  chainlink: stdMat({ map: texChainlink, transparent: true, alphaTest: .25, side: THREE.DoubleSide, roughness: .42, metalness: .7 }, 0, .8),
  whitePaint: stdMat({ color: 0xe8e2d4, roughness: .85 }, 0, .3),
  darkBarrel: stdMat({ color: 0x45413a, roughness: .52, metalness: .55 }, 0, .7),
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

/* Detalhes de chão: entulho, mato nas bordas, papéis e poças que
   refletem o pôr do sol. Instanciado = centenas de detalhes por
   pouquíssimas chamadas de desenho, leve até no celular. */
const texGrass = canvasTex(128, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const x = 14 + Math.random() * (w - 28);
    const tone = 70 + Math.random() * 70;
    g.strokeStyle = `rgba(${tone * .62},${tone + 26},44,.95)`;
    g.lineWidth = 2 + Math.random() * 2.4;
    g.beginPath(); g.moveTo(x, h);
    g.quadraticCurveTo(x + (Math.random() - .5) * 22, h * .55, x + (Math.random() - .5) * 44, h * (.08 + Math.random() * .4));
    g.stroke();
  }
});
function addGroundDetail(group, seedStart, puddles) {
  let seed = seedStart;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const dummy = new THREE.Object3D();
  const edgeX = () => {
    const lanes = [-10.6, -7.6, 7.6, 10.6, -26.5, -37.5, 26.5, 37.5];
    return lanes[(rnd() * lanes.length) | 0] + (rnd() - .5) * 2.4;
  };
  // pedrinhas/entulho
  const rocks = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(.11, 0),
    stdMat({ map: texConcrete, color: 0xa79a86, roughness: 1 }, .6, .2), isTouch ? 260 : 430);
  for (let i = 0; i < (isTouch ? 260 : 430); i++) {
    dummy.position.set(rnd() < .72 ? edgeX() : (rnd() - .5) * 104, .045, (rnd() - .5) * 112);
    dummy.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    const sc = .5 + rnd() * 1.5; dummy.scale.set(sc, sc * .62, sc);
    dummy.updateMatrix(); rocks.setMatrixAt(i, dummy.matrix);
  }
  rocks.receiveShadow = true; group.add(rocks);
  // tufos de mato (dois planos cruzados)
  const grassMat = new THREE.MeshStandardMaterial({
    map: texGrass, transparent: true, alphaTest: .32, side: THREE.DoubleSide, roughness: 1,
  });
  grassMat.envMapIntensity = .2;
  for (const ry of [0, Math.PI / 2]) {
    const grass = new THREE.InstancedMesh(new THREE.PlaneGeometry(.85, .55), grassMat, isTouch ? 150 : 250);
    for (let i = 0; i < (isTouch ? 150 : 250); i++) {
      dummy.position.set(edgeX(), .26, (rnd() - .5) * 114);
      dummy.rotation.set(0, ry + (rnd() - .5) * .7, 0);
      const sc = .7 + rnd() * 1.15; dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix(); grass.setMatrixAt(i, dummy.matrix);
    }
    group.add(grass);
  }
  // papéis/jornais no chão
  const papers = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(.42, .3),
    stdMat({ color: 0xd9d2c2, roughness: .95, side: THREE.DoubleSide }, 0, .25), isTouch ? 70 : 120);
  for (let i = 0; i < (isTouch ? 70 : 120); i++) {
    dummy.position.set((rnd() - .5) * 96, .035 + rnd() * .02, (rnd() - .5) * 110);
    dummy.rotation.set(-Math.PI / 2 + (rnd() - .5) * .24, 0, rnd() * Math.PI);
    dummy.scale.setScalar(.8 + rnd() * .9);
    dummy.updateMatrix(); papers.setMatrixAt(i, dummy.matrix);
  }
  papers.receiveShadow = true; group.add(papers);
  // poças espelhando o céu quente (reflexo de ambiente)
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x8a6a52, roughness: .06, metalness: .12,
    transparent: true, opacity: .88,
  });
  puddleMat.envMapIntensity = 1.6;
  for (let i = 0; i < puddles; i++) {
    const r = .9 + rnd() * 1.9;
    const pud = new THREE.Mesh(new THREE.CircleGeometry(r, 22), puddleMat);
    pud.rotation.x = -Math.PI / 2;
    pud.scale.set(1, .55 + rnd() * .4, 1);
    pud.position.set((rnd() - .5) * 13, .03, (rnd() - .5) * 104);
    pud.receiveShadow = true;
    group.add(pud);
  }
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
  const walkMat = stdMat({ map: texConcrete, color: 0xb8ab96, roughness: .96 }, .8, .26);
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
      stdMat({ map: texConcrete, color: 0xc0b198, roughness: .96 }, .8, .26));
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
  // platibanda no topo (borda do telhado) + caixa d'água azul + AC
  box(x, h + .28, z - d / 2 + .18, w + .3, .56, .36, MAT.concrete, false);
  box(x, h + .28, z + d / 2 - .18, w + .3, .56, .36, MAT.concrete, false);
  box(x - w / 2 + .18, h + .28, z, .36, .56, d + .3, MAT.concrete, false);
  box(x + w / 2 - .18, h + .28, z, .36, .56, d + .3, MAT.concrete, false);
  const tank = cyl(x + w / 4, h + .85, z - d / 4, 1.05, 1.5,
    stdMat({ color: 0x1e6fb8, roughness: .45 }, 0, .6), false);
  cyl(x + w / 4, h + 1.68, z - d / 4, 1.1, .18,
    stdMat({ color: 0x155a96, roughness: .45 }, 0, .6), false);
  box(x - w / 4, h + .55, z + d / 5, 2.4, 1.1, 1.8, MAT.metal, false);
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
    stdMat({ map: texCamo, color: facadeIdx % 2 ? 0xc46a52 : 0x5d84a8, roughness: .85 }, .4, .3), false);
  awn.rotation.x = z > 0 ? .32 : -.32;
  // letreiro de comércio no térreo (nomes genéricos, desenho próprio)
  const shopNames = ['MERCADO', 'OFICINA', 'PADARIA', 'BAR DO ZÉ', 'FARMÁCIA', 'LANCHES'];
  const shopCols = ['#b33a1e', '#1e5a8a', '#2e7d32', '#8a6d1e', '#5e35b1', '#ad1457'];
  const si = facadeIdx % shopNames.length;
  const signC = document.createElement('canvas'); signC.width = 512; signC.height = 96;
  const sg = signC.getContext('2d');
  sg.fillStyle = shopCols[si]; sg.fillRect(0, 0, 512, 96);
  sg.fillStyle = 'rgba(255,255,255,.16)'; sg.fillRect(0, 0, 512, 22);
  sg.fillStyle = '#fff'; sg.font = '900 54px Arial'; sg.textAlign = 'center';
  sg.fillText(shopNames[si], 256, 66);
  grainOver(sg, 512, 96, 500, .18);
  const signTex2 = new THREE.CanvasTexture(signC);
  signTex2.colorSpace = THREE.SRGBColorSpace; signTex2.anisotropy = MAX_ANISO;
  const shopSign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(w - 3, 8.5), 1.55),
    stdMat({ map: signTex2, roughness: .6, emissive: 0xffffff, emissiveMap: signTex2, emissiveIntensity: .22 }, 0, .4));
  const frontZ = z + (z > 0 ? -d / 2 - .06 : d / 2 + .06);
  shopSign.position.set(x, 4.15, frontZ);
  if (z > 0) shopSign.rotation.y = Math.PI;
  mapAdd(shopSign);
  // porta de aço da loja + vitrine escura
  const shutter = box(x, 1.45, z + (z > 0 ? -d / 2 - .04 : d / 2 + .04), Math.min(w - 4, 7.5), 2.9, .1,
    stdMat({ map: texContainer, color: 0x9aa4ac, roughness: .5, metalness: .6 }, 1.2, .7), false);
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
  // moldura de aço: cantoneiras, trilhos do topo/base e portas da ponta
  const frame = new THREE.Group();
  frame.position.set(x, 0, z); frame.rotation.y = ry;
  const fm = stdMat({ color: 0x33424e, roughness: .45, metalness: .7 }, 0, .8);
  function fpart(px, py, pz, w, h, d) {
    const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fm);
    q.position.set(px, py, pz); q.castShadow = true; q.receiveShadow = true;
    frame.add(q);
  }
  for (const sx of [-1.28, 1.28]) for (const sz of [-3.58, 3.58]) fpart(sx, 1.45, sz, .14, 2.94, .14);
  for (const sy of [.09, 2.86]) {
    fpart(-1.3, sy, 0, .1, .16, 7.24); fpart(1.3, sy, 0, .1, .16, 7.24);
    fpart(0, sy, -3.6, 2.64, .16, .1); fpart(0, sy, 3.6, 2.64, .16, .1);
  }
  // barras de trava das portas (ponta +z)
  for (const bx of [-.95, -.32, .32, .95]) fpart(bx, 1.45, 3.66, .07, 2.7, .07);
  fpart(0, 1.45, 3.64, .06, 2.8, .05);
  mapAdd(frame);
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
{
  // fios de poste cruzando a avenida, com barriga (catenária simples)
  const wireMat = new THREE.LineBasicMaterial({ color: 0x1a1a20, transparent: true, opacity: .8 });
  function pracaWire(a, b, sag) {
    const mid = a.clone().add(b).multiplyScalar(.5); mid.y -= sag;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    mapAdd(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(16)), wireMat));
  }
  for (const z of [-42, -18, 6, 30]) {
    pracaWire(new THREE.Vector3(-8.8, 6.75, z), new THREE.Vector3(8.8, 6.75, z + 12), 1.15);
    pracaWire(new THREE.Vector3(-8.8, 6.45, z), new THREE.Vector3(8.8, 6.45, z + 12), 1.35);
  }
  for (const sx of [-8.8, 8.8]) {
    let prev = null;
    for (const z of [-42, -18, 6, 30]) {
      const top = new THREE.Vector3(sx, 6.8, z + (sx > 0 ? 12 : 0));
      if (prev) pracaWire(prev, top, .9);
      prev = top;
    }
  }
}
function tree(x, z) {
  cyl(x, 1.25, z, .2, 2.5, MAT.trunk);
  for (const [bx, bz, rz] of [[.45, .1, -.7], [-.4, -.15, .75], [.1, .45, -.3]]) {
    const br = cyl(x + bx, 2.75, z + bz, .07, 1.5, MAT.trunk, false);
    br.rotation.z = rz; br.rotation.x = bz;
  }
  const blobs = [[0, 3.6, 0, 1.75], [.95, 4.35, .45, 1.2], [-.9, 4.2, -.4, 1.25], [.15, 4.95, -.15, 1.05], [-.35, 3.15, .8, .95]];
  blobs.forEach(([ox, oy, oz, r], i) => {
    const c = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), i % 2 ? MAT.leafDark : MAT.leaf);
    c.position.set(x + ox, oy, z + oz);
    c.scale.y = .82;
    c.castShadow = true; c.receiveShadow = true;
    mapAdd(c);
  });
}
tree(-11.5, 30); tree(11.5, -30); tree(-40, 0); tree(40, 0); tree(-11.5, -44); tree(40, 30); tree(-40, -30);
for (let i = 0; i < 26; i++) {
  const a = (i / 26) * Math.PI * 2;
  const r = 105 + Math.random() * 45;
  const h = 12 + Math.random() * 22; // baixo: silhueta de cidade sem massa escura dominando
  // skyline da Praça em material BÁSICO (sem luz): backdrop distante não
  // pode depender de sol/emissivo — a face contra o sol virava bloco
  // preto mesmo com emissivo. Cor quente fixa + névoa = silhueta de
  // cidade ao pôr do sol nos dois caminhos (cinema HDR e Leve/direto).
  // Entra no grupo da Praça (antes ia p/ a cena e aparecia na Favela).
  const m = new THREE.Mesh(new THREE.BoxGeometry(13, h, 13),
    new THREE.MeshBasicMaterial({
      color: [0xbb9268, 0xac8460, 0xc29a70, 0xa37c58][i % 4], fog: true,
    }));
  m.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
  mapAdd(m);
}


addGroundDetail(mapGroups.praca, 987654, 9);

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
      noiseOver(g, w, h, 900, .07); grainOver(g, w, h, 4200, .12); stainOver(g, w, h, 7); crackOver(g, w, h, 4, .3);
      // janelas com grade e caixilho colorido
      for (const wy of [34, 118]) for (const wx of [30, 104, 178]) {
        g.fillStyle = trim; g.fillRect(wx - 4, wy - 4, 52, 62);
        g.fillStyle = rnd() < .3 ? '#ffd98a' : '#26313a'; g.fillRect(wx, wy, 44, 54);
        g.fillStyle = 'rgba(20,20,20,.75)';
        for (let bx = 6; bx < 44; bx += 9) g.fillRect(wx + bx, wy, 2.4, 54);
        g.fillRect(wx, wy + 26, 44, 3);
      }
      // sombra do beiral no topo + rodapé encardido + faixa de cor
      const eave = g.createLinearGradient(0, 0, 0, 34);
      eave.addColorStop(0, 'rgba(30,20,14,.5)'); eave.addColorStop(1, 'rgba(30,20,14,0)');
      g.fillStyle = eave; g.fillRect(0, 0, w, 34);
      g.fillStyle = trim; g.fillRect(0, 186, w, 7);
      const baseG = g.createLinearGradient(0, h - 46, 0, h);
      baseG.addColorStop(0, 'rgba(44,34,24,0)'); baseG.addColorStop(1, 'rgba(44,34,24,.55)');
      g.fillStyle = baseG; g.fillRect(0, h - 46, w, 46);
      // plaquinha com número da casa
      g.fillStyle = '#f2ead8'; g.fillRect(162, 198, 34, 24);
      g.strokeStyle = 'rgba(40,30,20,.7)'; g.strokeRect(162, 198, 34, 24);
      g.fillStyle = '#333'; g.font = '900 17px Arial'; g.textAlign = 'center';
      g.fillText(String(3 + ((rnd() * 180) | 0)), 179, 216); g.textAlign = 'left';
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
    noiseOver(g, w, h, 700, .06); grainOver(g, w, h, 3600, .12); stainOver(g, w, h, 6);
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
    noiseOver(g, w, h, 2200, .12); grainOver(g, w, h, 7000, .15); stainOver(g, w, h, 10);
  }, 14, 14);
  const houseMats = [
    ['#d9a05b', '#1565c0'], ['#c96f4a', '#2e7d32'], ['#7fa8b8', '#e65100'],
    ['#b8b09a', '#6a1b9a'], ['#a8b87f', '#8d2f2f'], ['#c98ba6', '#24506e'],
    ['#e0c184', '#37474f'], ['#9c6b4f', '#f9a825'],
  ].map(([base, trim]) => stdMat({ map: houseTex(base, trim), roughness: .92 }, .7, .3));
  const zincMat = stdMat({ map: texZinc, roughness: .42, metalness: .68 }, 1.3, .85);
  const graffitiMat = stdMat({ map: texGraffiti, roughness: .93 }, .8, .28);
  const tankMat = stdMat({ color: 0x1e6fb8, roughness: .42 }, 0, .65);
  const tankLidMat = stdMat({ color: 0x155a96, roughness: .42 }, 0, .65);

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
    const t = new THREE.Mesh(new THREE.CylinderGeometry(.85, .92, 1.15, 18), tankMat);
    for (const ry of [.28, .62, .96]) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(.9 - ry * .05, .035, 6, 22), tankLidMat);
      rib.rotation.x = Math.PI / 2; rib.position.set(x, y + ry, z);
      mapGroups.favela.add(rib);
    }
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
    stdMat({ map: texDirt, roughness: 1 }, .9, .2));
  dirt.rotation.x = -Math.PI / 2; dirt.position.y = .012;
  dirt.receiveShadow = true;
  mapGroups.favela.add(dirt);
  const texPave = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#8d7f6a'; g.fillRect(0, 0, w, h);
    // placas de concreto da viela com juntas e desgaste
    for (let y = 0; y < h; y += 64) for (let x = 0; x < w; x += 64) {
      const tone = 128 + rnd() * 34;
      g.fillStyle = `rgb(${tone + 14},${tone - 2},${tone - 34})`;
      g.fillRect(x + 3, y + 3, 58, 58);
    }
    grainOver(g, w, h, 5200, .15); stainOver(g, w, h, 9); crackOver(g, w, h, 6, .4);
    g.strokeStyle = 'rgba(40,32,24,.65)'; g.lineWidth = 4;
    for (let i = 0; i <= w; i += 64) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke();
    }
  }, 3, 30);
  const paveMat = stdMat({ map: texPave, roughness: .96 }, 1, .24);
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
    const roof = fbox(x, h1 + .16, z, w + .7, .14, d + .7, zincMat, false);
    roof.rotation.z = (rnd() - .5) * .07;
    const ridge = fbox(x, h1 + .34, z, w * .55, .16, .3, zincMat, false);
    ridge.rotation.z = roof.rotation.z;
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

  /* --- Capricho visual da Favela --- */
  {
    // FUNDO DA FAVELA SEM MORRO (3ª correção, troca de estratégia):
    // o cone gigante foi REMOVIDO de vez, junto com as 420 casinhas
    // instanciadas sobre ele. Ao vivo, mesmo em material básico com
    // gradiente, aquilo lia como massa preta com manchas — insistir
    // no cone não resolve. Sem o objeto, a massa preta não tem como
    // se formar: atrás do muro fica só céu de pôr do sol, uma
    // elevação BAIXA e larga de terra clara e uma linha distante de
    // casinhas baixas coloridas, tudo em material básico com cor
    // clara fixa (sem luz, sem textura multiplicada, sem instância
    // cobrindo o céu). Nada gigante no centro-fundo.
    const BACKDROP = { ridgeDist: 108, ridgeH: 6.5, houseDist: 84, houseMaxTop: 11 };
    const ridgeMat = new THREE.MeshBasicMaterial({ color: 0xc79a68, fog: true });
    // elevação baixa: 4 faixas largas e baixas atrás dos muros
    // (topo y=6.5, só um pouco acima do muro de 5.2 — não domina a tela)
    for (const [rx, rz, ry] of [[0, -BACKDROP.ridgeDist, 0], [0, BACKDROP.ridgeDist, 0],
                                [-BACKDROP.ridgeDist, 0, Math.PI / 2], [BACKDROP.ridgeDist, 0, Math.PI / 2]]) {
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(240, BACKDROP.ridgeH, 26), ridgeMat);
      ridge.position.set(rx, BACKDROP.ridgeH / 2 - .5, rz);
      ridge.rotation.y = ry;
      mapGroups.favela.add(ridge);
    }
    // linha de casinhas baixas atrás do muro: cor clara própria por
    // instância, SEM mapa/textura (textura x cor escurecia e criava
    // as manchas), telhado claro separado. Alturas contidas: topo
    // máximo ~11 a 84 de distância, céu livre acima.
    const bgPalette = [0xe8b877, 0xdd9a72, 0xa9c6d4, 0xd8d0b8, 0xbccb9a, 0xe0b3c4, 0xf0d49a, 0xc9a17e, 0xf2ead2];
    const bgCount = 176;
    const bgHouses = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true }), bgCount);
    const bgRoofs = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0xd8cfbc, fog: true }), bgCount);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < bgCount; i++) {
      const side = i % 4;
      const row = (i >> 2) % 2;                 // duas fileiras desencontradas
      const along = -78 + ((i >> 3) % 22) * 7.4 + rnd() * 2.4;
      const depth = BACKDROP.houseDist + row * 11 + rnd() * 3;
      const w = 5.6 + rnd() * 2.6, d = 5 + rnd() * 2;
      const h = 4.6 + rnd() * 2.4 + row * 2.2;   // fileira de trás um pouco mais alta
      let x = along, z = -depth, ry = 0;
      if (side === 1) { x = -depth; z = along; ry = Math.PI / 2; }
      if (side === 2) { x = depth; z = along; ry = Math.PI / 2; }
      if (side === 3) { x = along; z = depth; }
      dummy.position.set(x, h / 2, z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      bgHouses.setMatrixAt(i, dummy.matrix);
      bgHouses.setColorAt(i, col.setHex(bgPalette[(rnd() * bgPalette.length) | 0]));
      dummy.position.y = h + .22;
      dummy.scale.set(w + .5, .44, d + .5);
      dummy.updateMatrix();
      bgRoofs.setMatrixAt(i, dummy.matrix);
    }
    if (bgHouses.instanceColor) bgHouses.instanceColor.needsUpdate = true;
    mapGroups.favela.add(bgHouses);
    mapGroups.favela.add(bgRoofs);

    // canaleta de drenagem no meio da viela + bordas pintadas gastas
    const drainMat = stdMat({ map: texConcrete, color: 0x6e6252, roughness: .9 }, .8, .3);
    for (const [px, pz, pw, pd] of [[0, 0, .85, 116], [-32, 0, .85, 116], [32, 0, .85, 116],
                                     [0, 0, 116, .85], [0, 24, 116, .85], [0, -24, 116, .85]]) {
      const drain = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), drainMat);
      drain.rotation.x = -Math.PI / 2; drain.position.set(px, .04, pz);
      drain.receiveShadow = true;
      mapGroups.favela.add(drain);
    }
    const curbPaint = stdMat({ color: 0xd8b13a, roughness: .85 }, 0, .3);
    for (const sx of [-5.35, 5.35]) {
      for (let z = -54; z <= 54; z += 6) {
        if (rnd() < .25) continue; // pintura gasta/faltando
        const seg = fbox(sx, .07, z, .3, .14, 3.4, curbPaint, false);
        seg.castShadow = false;
      }
    }
    // luminárias nas paredes da viela com poça de luz quente no chão
    const lampGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffb35c, transparent: true, opacity: .16,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    for (const [lx, lz] of [[-10.4, -18], [10.4, -2], [-10.4, 14], [10.4, 30], [-10.4, 42], [10.4, -38]]) {
      const arm = fbox(lx * .94, 4.35, lz, 1.3, .09, .09, MAT.metal, false);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(.14, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0x443311, emissive: 0xffc37a, emissiveIntensity: 2.6 }));
      bulb.position.set(lx * .885, 4.22, lz);
      mapGroups.favela.add(bulb);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(2.6, 20), lampGlowMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(lx * .82, .05, lz);
      mapGroups.favela.add(pool);
    }
    // vasos de planta e antenas parabólicas nas lajes perto da viela
    const potMat = stdMat({ color: 0xa8542e, roughness: .9 }, .5, .3);
    for (const [px, pz] of [[-9.9, 6], [9.9, 18], [-9.9, -26], [9.9, -14], [-9.9, 34], [9.9, 44]]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(.3, .22, .48, 10), potMat);
      pot.position.set(px, .24, pz); pot.castShadow = true;
      mapGroups.favela.add(pot);
      favelaBush(px, pz, .55);
    }
    // fios principais mais grossos (tubo fino) cruzando a viela
    const thickWireMat = stdMat({ color: 0x17171c, roughness: .7 }, 0, .3);
    for (const [z, y] of [[-28, 7.4], [-4, 7.8], [12, 7.3], [28, 7.7], [44, 7.4]]) {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-10.6, y, z),
        new THREE.Vector3(0, y - 1.5, z + 1.2),
        new THREE.Vector3(10.6, y, z + 2.4));
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, .035, 5), thickWireMat);
      mapGroups.favela.add(tube);
    }
    // varais com tecido listrado (textura) em vez de cor chapada
    const texCloth = canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#f4efe4'; g.fillRect(0, 0, w, h);
      const cols = ['#c2185b', '#1565c0', '#f9a825', '#2e7d32'];
      for (let x = 0; x < w; x += 18) { g.fillStyle = cols[(x / 18 | 0) % 4]; g.fillRect(x, 0, 9, h); }
      grainOver(g, w, h, 500, .12);
      const shade = g.createLinearGradient(0, 0, 0, h);
      shade.addColorStop(0, 'rgba(0,0,0,.18)'); shade.addColorStop(.4, 'rgba(0,0,0,0)');
      shade.addColorStop(1, 'rgba(0,0,0,.28)');
      g.fillStyle = shade; g.fillRect(0, 0, w, h);
    });
    for (const [z, y] of [[6, 5.3], [-20, 5.5], [24, 5.1]]) {
      wire(new THREE.Vector3(-10.4, y, z), new THREE.Vector3(10.4, y, z), .8);
      for (let i = 0; i < 5; i++) {
        const cx = -6.4 + i * 3.2 + rnd();
        const cloth = fbox(cx, y - .72 - Math.abs(cx) * .014, z, 1.35, 1.35, .05,
          stdMat({ map: texCloth, roughness: .95, side: THREE.DoubleSide }, .3, .3), false);
        cloth.rotation.y = (rnd() - .5) * .35;
        cloth.rotation.z = (rnd() - .5) * .08;
      }
    }
  }
  addGroundDetail(mapGroups.favela, 24680, 5);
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
  applyGrade(currentMap); // cor de cinema calibrada por mapa
  const place = $('place'); if (place) place.innerHTML = MAP_INFO[currentMap].place;
  const obj = $('objective'); if (obj) obj.innerHTML = MAP_INFO[currentMap].objective;
}

/* ================= Áudio sintetizado ================= */
const AudioSys = {
  ctx: null, master: null, sfx: null, amb: null, verb: null, verbIn: null,
  muted: SETTINGS.muted, ambStarted: false, footSide: 1,
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC({ latencyHint: 'interactive' });
      // limitador final: muitos tiros juntos não estouram nem distorcem
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18; comp.knee.value = 18; comp.ratio.value = 12;
      comp.attack.value = .002; comp.release.value = .18;
      comp.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : .8 * SETTINGS.volMaster;
      this.master.connect(comp);
      this.sfx = this.ctx.createGain(); this.sfx.gain.value = .85 * SETTINGS.volSfx;
      this.sfx.connect(this.master);
      this.amb = this.ctx.createGain(); this.amb.gain.value = .5 * SETTINGS.volSfx;
      this.amb.connect(this.master);
      // reverberação de rua/prédios: impulso gerado (eco curto e quente)
      try {
        const rate = this.ctx.sampleRate, len = Math.floor(rate * 1.7);
        const ir = this.ctx.createBuffer(2, len, rate);
        for (let ch = 0; ch < 2; ch++) {
          const d = ir.getChannelData(ch);
          for (let i = 0; i < len; i++) {
            const t = i / len;
            d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.6) * (i < rate * .012 ? i / (rate * .012) : 1);
          }
        }
        this.verb = this.ctx.createConvolver(); this.verb.buffer = ir;
        const verbGain = this.ctx.createGain(); verbGain.gain.value = .26;
        const verbFilter = this.ctx.createBiquadFilter();
        verbFilter.type = 'lowpass'; verbFilter.frequency.value = 1900;
        this.verbIn = this.ctx.createGain(); this.verbIn.gain.value = 1;
        this.verbIn.connect(this.verb); this.verb.connect(verbFilter);
        verbFilter.connect(verbGain); verbGain.connect(this.master);
      } catch (e) { this.verbIn = null; }
      if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch (e) {} }
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) this.ctx.suspend().catch(() => {});
        else if (!this.muted) this.ctx.resume().catch(() => {});
      });
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    // buffer silencioso: destrava o iOS no primeiro toque/clique
    try {
      const b = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const src = this.ctx.createBufferSource(); src.buffer = b;
      src.connect(this.ctx.destination); src.start(0);
    } catch (e) {}
    this.startAmbience();
  },
  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.master) this.master.gain.linearRampToValueAtTime(this.muted ? 0 : .8 * SETTINGS.volMaster, t + .05);
    if (this.sfx) this.sfx.gain.linearRampToValueAtTime(.85 * SETTINGS.volSfx, t + .05);
    if (this.amb) this.amb.gain.linearRampToValueAtTime(.5 * SETTINGS.volSfx, t + .05);
  },
  setMuted(m) {
    this.muted = m;
    SETTINGS.muted = m; saveSettings();
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.linearRampToValueAtTime(m ? 0 : .8 * SETTINGS.volMaster, this.ctx.currentTime + .06);
    }
    if (!m) this.unlock();
  },
  noiseBuf() {
    if (!this._nb) {
      const len = this.ctx.sampleRate * 2;
      this._nb = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this._nb.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = last * .32 + white * .68; // levemente rosado: menos chiado, mais corpo
        d[i] = last * 1.35;
      }
    }
    return this._nb;
  },
  _out(pan, send, bus) {
    let node = bus || this.sfx;
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1);
      p.connect(node); node = p;
    }
    return { dry: node, sendTo: (src) => {
      if (send > 0 && this.verbIn) {
        const sg = this.ctx.createGain(); sg.gain.value = send;
        src.connect(sg); sg.connect(this.verbIn);
      }
    } };
  },
  burst({ dur = .12, freq = 1800, q = .7, gain = .5, type = 'bandpass', pan = 0, when = 0, slideTo = null, send = 0, attack = .002, bus = null }) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf();
    src.loop = true;
    src.playbackRate.value = .88 + Math.random() * .24;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    if (slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(slideTo, 30), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    const out = this._out(pan, send, bus);
    src.connect(f); f.connect(g); g.connect(out.dry); out.sendTo(g);
    src.start(t, Math.random() * 1.2); src.stop(t + dur + .08);
  },
  tone({ freq = 440, dur = .1, gain = .2, type = 'sine', when = 0, slideTo = null, pan = 0, send = 0, attack = .003 }) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(slideTo, 24), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    const out = this._out(pan, send);
    o.connect(g); g.connect(out.dry); out.sendTo(g);
    o.start(t); o.stop(t + dur + .06);
  },
  /* clique mecânico metálico (ferrolho, trava, pente) */
  mech({ when = 0, gain = .22, freq = 2600, pan = 0 } = {}) {
    this.burst({ dur: .035, freq, q: 2.2, gain, when, pan, send: .12 });
    this.tone({ freq: freq * 1.7, slideTo: freq * 1.15, dur: .05, gain: gain * .32, type: 'triangle', when, pan });
    this.burst({ dur: .06, freq: 700, slideTo: 320, gain: gain * .5, type: 'lowpass', when: when + .012, pan });
  },
  shot(weapon = 'm4', dist = 0, pan = 0) {
    if (!this.ctx || this.muted) return;
    const own = dist < 1;
    // atenuação física suave + abafamento com a distância (ar come o agudo)
    const vol = own ? 1 : clamp(1 / (1 + dist * .052), .045, .92);
    const muffle = own ? 1 : clamp(1 - dist / 115, .22, 1);
    const send = own ? .1 : clamp(.12 + dist / 140, .12, .45);
    const vary = .92 + Math.random() * .16; // cada tiro soa um pouco diferente
    const P = {
      m4:     { crack: 2500, body: 1150, bodyTo: 300, thump: 150, dur: .16, gain: .52 },
      awp:    { crack: 2000, body: 800,  bodyTo: 120, thump: 90,  dur: .55, gain: .82 },
      deagle: { crack: 2300, body: 1000, bodyTo: 220, thump: 118, dur: .25, gain: .68 },
    }[weapon] || { crack: 3400, body: 1500, bodyTo: 330, thump: 165, dur: .17, gain: .66 };
    // 1) estampido seco inicial
    this.burst({ dur: .045, freq: P.crack * muffle * vary, q: .55, type: 'highpass', gain: P.gain * .55 * vol, pan, send: send * .5, attack: .001 });
    // 2) corpo do disparo (a "pancada" que faltava)
    this.burst({ dur: P.dur, freq: P.body * muffle * vary, slideTo: P.bodyTo, q: .65, gain: P.gain * vol, pan, send, attack: .0015 });
    // 3) grave no peito
    this.tone({ freq: P.thump * vary, slideTo: P.thump * .36, dur: P.dur * 1.15, gain: P.gain * .72 * vol, type: 'sine', pan, send: send * .4, attack: .002 });
    this.burst({ dur: P.dur * .8, freq: 420 * muffle, slideTo: 120, type: 'lowpass', gain: P.gain * .5 * vol, pan, send });
    if (own || dist < 14) {
      // mecanismo ciclando + cápsula caindo no chão
      this.mech({ when: weapon === 'awp' ? .3 : .055, gain: own ? .17 : .1 * vol, freq: 2900, pan });
      this.tone({ freq: 4200 + Math.random() * 900, slideTo: 3900, dur: .07, gain: (own ? .045 : .03 * vol), type: 'triangle', when: .32 + Math.random() * .22, pan: pan + (Math.random() - .5) * .5 });
      this.tone({ freq: 4800 + Math.random() * 800, dur: .045, gain: (own ? .03 : .02 * vol), type: 'triangle', when: .46 + Math.random() * .2, pan: pan + (Math.random() - .5) * .6 });
    }
    if (!own && dist > 22) {
      // eco batendo nos prédios, atrasado e abafado
      const echoAt = .14 + dist * .0022;
      this.burst({ dur: .34, freq: 780 * muffle, slideTo: 210, type: 'lowpass', gain: P.gain * vol * .5, pan: pan * .7, when: echoAt, send: .8, attack: .02 });
      this.burst({ dur: .5, freq: 520 * muffle, slideTo: 150, type: 'lowpass', gain: P.gain * vol * .3, pan: -pan * .5, when: echoAt + .23, send: .9, attack: .04 });
    }
  },
  dryFire() { this.mech({ gain: .14, freq: 2400 }); },
  reload(weapon = 'm4') {
    // sequência completa: trava, pente fora, pente novo, tapa, ferrolho
    const s = weapon === 'awp' ? 1.45 : weapon === 'deagle' ? .74 : 1;
    this.mech({ when: .06 * s, gain: .24, freq: 2700 });                       // trava do pente
    this.burst({ dur: .13, freq: 1300, slideTo: 620, gain: .2, when: .2 * s, send: .15 }); // pente deslizando fora
    this.mech({ when: .42 * s, gain: .18, freq: 2100 });                       // pente guardado
    this.burst({ dur: .1, freq: 900, slideTo: 1500, gain: .13, when: .62 * s }); // pente novo vindo
    this.mech({ when: .86 * s, gain: .3, freq: 1800 });                        // pente encaixa
    this.burst({ dur: .09, freq: 520, slideTo: 220, type: 'lowpass', gain: .3, when: .88 * s }); // tapa na base
    this.burst({ dur: .16, freq: 2400, slideTo: 3600, q: 1.4, gain: .16, when: 1.18 * s }); // ferrolho puxado
    this.mech({ when: 1.38 * s, gain: .38, freq: 3100 });                      // ferrolho solto (clack)
    this.tone({ freq: 240, slideTo: 130, dur: .1, gain: .14, type: 'triangle', when: 1.39 * s });
  },
  step(run = false, surface = 'asphalt') {
    if (!this.ctx || this.muted) return;
    this.footSide *= -1;
    const pan = this.footSide * .14;
    const g = run ? .15 : .1;
    const vary = .9 + Math.random() * .22;
    if (surface === 'dirt') {
      this.burst({ dur: .14, freq: 560 * vary, slideTo: 170, type: 'lowpass', gain: g, pan });
      this.burst({ dur: .07, freq: 1500 * vary, q: .8, gain: g * .28, pan }); // pedrinhas
    } else if (surface === 'wood') {
      this.tone({ freq: 165 * vary, slideTo: 105, dur: .13, gain: g * .9, type: 'triangle', pan, send: .18 });
      this.burst({ dur: .05, freq: 1900 * vary, gain: g * .5, pan });
    } else if (surface === 'concrete') {
      this.burst({ dur: .06, freq: 2400 * vary, q: 1.1, gain: g * .75, pan, send: .22 });
      this.burst({ dur: .1, freq: 640 * vary, slideTo: 200, type: 'lowpass', gain: g * .9, pan });
    } else { // asfalto: sola raspando + calcanhar
      this.burst({ dur: .085, freq: 1750 * vary, slideTo: 760, q: .7, gain: g * .8, pan });
      this.burst({ dur: .11, freq: 480 * vary, slideTo: 150, type: 'lowpass', gain: g, pan });
    }
    if (run) this.burst({ dur: .16, freq: 900, slideTo: 420, gain: .045, pan: -pan }); // roupa/equipamento
  },
  hit(head) {
    // impacto no alvo + confirmação; headshot = ping de capacete
    this.burst({ dur: .09, freq: 620, slideTo: 240, type: 'lowpass', gain: .34 });
    if (head) {
      this.tone({ freq: 2700, slideTo: 2100, dur: .15, gain: .14, type: 'triangle', send: .2 });
      this.tone({ freq: 1320, dur: .08, gain: .13, type: 'triangle' });
      this.tone({ freq: 1760, dur: .13, gain: .11, type: 'triangle', when: .055 });
    } else {
      this.tone({ freq: 840, dur: .07, gain: .12, type: 'triangle' });
    }
  },
  hurt() {
    this.tone({ freq: 190, slideTo: 110, dur: .18, gain: .2, type: 'triangle' });
    this.burst({ dur: .12, freq: 700, slideTo: 260, type: 'lowpass', gain: .26 });
  },
  jump() {
    this.burst({ dur: .1, freq: 820, slideTo: 340, type: 'lowpass', gain: .09 });
    this.burst({ dur: .06, freq: 1500, gain: .05 }); // tecido
  },
  land(surface = 'asphalt') {
    this.burst({ dur: .16, freq: surface === 'dirt' ? 420 : 560, slideTo: 130, type: 'lowpass', gain: .3 });
    this.burst({ dur: .07, freq: 1600, gain: .14 });
    this.tone({ freq: 92, slideTo: 52, dur: .16, gain: .22, type: 'sine' });
  },
  throwNade() {
    this.mech({ gain: .2, freq: 3400 }); // pino
    this.burst({ dur: .42, freq: 620, slideTo: 1750, q: 2.4, gain: .12, when: .1 }); // voo
  },
  buy() {
    this.mech({ gain: .16, freq: 2400 });
    this.tone({ freq: 880, dur: .09, gain: .16 });
    this.tone({ freq: 1320, dur: .15, gain: .16, when: .08 });
  },
  explosion(dist = 0) {
    const vol = clamp(1 / (1 + dist * .04), .06, 1);
    const muffle = clamp(1 - dist / 130, .3, 1);
    this.burst({ dur: .12, freq: 3000 * muffle, type: 'highpass', gain: .5 * vol, send: .5, attack: .001 });
    this.burst({ dur: 1.05, freq: 760 * muffle, slideTo: 55, type: 'lowpass', gain: 1 * vol, send: .85, attack: .003 });
    this.tone({ freq: 88, slideTo: 30, dur: 1.0, gain: .95 * vol, type: 'sine', send: .5, attack: .004 });
    this.tone({ freq: 54, slideTo: 26, dur: 1.3, gain: .7 * vol, type: 'triangle', when: .05, send: .6 });
    // destroços caindo depois do estouro
    for (let i = 0; i < 7; i++) {
      this.burst({ dur: .05, freq: 900 + Math.random() * 1800, q: 1.6, gain: .1 * vol,
        when: .35 + Math.random() * .9, pan: (Math.random() - .5) * 1.2, send: .5 });
    }
  },
  ui() { this.tone({ freq: 660, slideTo: 880, dur: .08, gain: .1, type: 'triangle' }); },
  /* ambiente discreto: vento de fim de tarde + cidade ao fundo + pássaros */
  startAmbience() {
    if (!this.ctx || this.ambStarted) return;
    this.ambStarted = true;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf(); src.loop = true;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    const g = this.ctx.createGain(); g.gain.value = .032;
    // vento respirando devagar
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = .07;
    const lfoGain = this.ctx.createGain(); lfoGain.gain.value = 150;
    lfo.connect(lfoGain); lfoGain.connect(lp.frequency);
    const lfo2 = this.ctx.createOscillator(); lfo2.frequency.value = .045;
    const lfo2Gain = this.ctx.createGain(); lfo2Gain.gain.value = .02;
    lfo2.connect(lfo2Gain); lfo2Gain.connect(g.gain);
    src.connect(lp); lp.connect(g); g.connect(this.amb);
    src.start(); lfo.start(); lfo2.start();
    // zumbido distante da cidade
    const hum = this.ctx.createOscillator(); hum.type = 'sine'; hum.frequency.value = 58;
    const humG = this.ctx.createGain(); humG.gain.value = .006;
    hum.connect(humG); humG.connect(this.amb); hum.start();
    // pássaros ocasionais e um cachorro longe na favela (bem discreto)
    const chirp = () => {
      if (!this.ctx) return;
      if (!this.muted && !document.hidden && Math.random() < .75) {
        const base = 2400 + Math.random() * 1600;
        const pan = (Math.random() - .5) * 1.4;
        const n = 2 + (Math.random() * 3 | 0);
        for (let i = 0; i < n; i++) {
          this.tone({ freq: base, slideTo: base * (1.18 + Math.random() * .2), dur: .09,
            gain: .016, type: 'sine', when: i * .16, pan, send: .5 });
        }
      }
      setTimeout(chirp, 7000 + Math.random() * 14000);
    };
    setTimeout(chirp, 3500);
  },
};
for (const ev of ['pointerdown', 'touchend', 'keydown', 'mousedown'])
  addEventListener(ev, () => AudioSys.unlock(), { passive: true });

/* ================= Arma em primeira pessoa =================
   M4 realista procedural (identidade própria, sem copiar modelo de jogo
   nenhum): receptores, trilhos, guarda-mão furado, cano/quebra-chamas,
   miras alinhadas, carregador curvo, coronha telescópica e marcações
   próprias, com metal fosco desgastado e polímero escuro. Braços do
   soldado com manga camuflada, antebraço, cotoveleira, relógio, luva
   tática e dedos segmentados envolvendo punho e guarda-mão. */
const texGunWorn = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#3a4046'; g.fillRect(0, 0, w, h);
  noiseOver(g, w, h, 2600, .16); grainOver(g, w, h, 7000, .14);
  // riscos e desgaste claro nas bordas (uso real, sem exagero)
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = `rgba(205,214,220,${.05 + Math.random() * .16})`;
    g.lineWidth = .7 + Math.random();
    const x = Math.random() * w, y = Math.random() * h;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - .5) * 46, y + (Math.random() - .5) * 10); g.stroke();
  }
  stainOver(g, w, h, 6);
}, 2, 2);
const texPolymer = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#23262a'; g.fillRect(0, 0, w, h);
  noiseOver(g, w, h, 1800, .12); grainOver(g, w, h, 9000, .16); // textura fina do polímero
}, 3, 3);
/* Manga própria dos braços em 1ª pessoa: camuflagem CLARA e legível.
   A textura escura do cenário multiplicada pelo tint virava albedo
   ~0,04 e o contraste do cinema esmagava o braço para cilindro preto
   contra o sol. Aqui a base é média-clara, com manchas de contraste
   alto, trama de tecido e costura — lê como pano em qualquer luz. */
const texSleeve = canvasTex(256, 256, (g, w, h) => {
  // base oliva média-escura (referência do Daniel): a versão clara
  // anterior lia como tubo pálido/lagarta na tela, mesmo com camuflagem
  g.fillStyle = '#5f6a4e'; g.fillRect(0, 0, w, h);
  const cols = ['#3f4c34', '#7d8763', '#2f3a28', '#97895f', '#4d5c3e', '#66543a'];
  for (let i = 0; i < 64; i++) {
    g.fillStyle = cols[i % cols.length];
    g.beginPath();
    g.ellipse(Math.random() * w, Math.random() * h, 22 + Math.random() * 44, 12 + Math.random() * 24, Math.random() * 3, 0, 7);
    g.fill();
  }
  // manchas escuras grandes de sombra do pano: quebram o brilho
  // contínuo do tubo e dão leitura de tecido dobrado, não de plástico
  for (let i = 0; i < 16; i++) {
    g.fillStyle = 'rgba(24,30,18,.38)';
    g.beginPath();
    g.ellipse(Math.random() * w, Math.random() * h, 30 + Math.random() * 52, 14 + Math.random() * 26, Math.random() * 3, 0, 7);
    g.fill();
  }
  // costura longitudinal da manga (linha dupla tracejada)
  g.strokeStyle = 'rgba(232,228,200,.5)'; g.lineWidth = 2; g.setLineDash([7, 5]);
  for (const sx of [58, 186]) { g.beginPath(); g.moveTo(sx, 0); g.lineTo(sx + 10, h); g.stroke(); }
  g.setLineDash([]);
  // trama do tecido (fios claros/escuros alternados)
  for (let y = 0; y < h; y += 3) { g.fillStyle = y % 6 ? 'rgba(255,250,230,.07)' : 'rgba(30,34,22,.09)'; g.fillRect(0, y, w, 1); }
  for (let x = 0; x < w; x += 3) { g.fillStyle = x % 6 ? 'rgba(255,250,230,.05)' : 'rgba(30,34,22,.07)'; g.fillRect(x, 0, 1, h); }
  noiseOver(g, w, h, 1400, .1); grainOver(g, w, h, 6000, .1);
}, 2, 2); // repetição 2x: mancha não estica ao longo do antebraço
const texGlove = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#43463c'; // luva escura: contrasta com a manga e a mão aparece g.fillRect(0, 0, w, h);
  const cols = ['#34382f', '#565b4c', '#2c2f28', '#666b58'];
  for (let i = 0; i < 46; i++) {
    g.fillStyle = cols[i % cols.length];
    g.beginPath();
    g.ellipse(Math.random() * w, Math.random() * h, 12 + Math.random() * 26, 7 + Math.random() * 14, Math.random() * 3, 0, 7);
    g.fill();
  }
  noiseOver(g, w, h, 1600, .12); grainOver(g, w, h, 8000, .13);
  g.strokeStyle = 'rgba(238,240,220,.45)'; g.lineWidth = 2; // costuras claras da luva
  for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(0, i * 38); g.lineTo(w, i * 38 + 12); g.stroke(); }
  g.strokeStyle = 'rgba(34,38,28,.4)';
  for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(0, i * 38 + 3); g.lineTo(w, i * 38 + 15); g.stroke(); }
}, 2, 2);
const gunMetal = stdMat({ map: texGunWorn, color: 0x9aa4ae, roughness: .34, metalness: .86 }, .35, 1.15);
const gunSteel = stdMat({ map: texGunWorn, color: 0x7e8892, roughness: .26, metalness: .9 }, .3, 1.25);
const gunDark = stdMat({ map: texPolymer, color: 0x8b9096, roughness: .62, metalness: .28 }, .4, .7);
const gunPolymer = stdMat({ map: texPolymer, color: 0x6e7278, roughness: .78, metalness: .12 }, .45, .45);
/* Braços com preenchimento próprio: emissivo discreto com a MESMA
   textura da manga/luva garante tecido legível contra o sol e no
   filtro cinema, sem depender da luz da cena (vale no Leve também,
   porque emissivo não é pós-processamento). */
const camoMat = stdMat({ map: texSleeve, color: 0xc9cdb4, roughness: 1,
  emissive: 0x4a4632, emissiveMap: texSleeve, emissiveIntensity: .17 }, .1, .14);
const camoFoldMat = stdMat({ map: texSleeve, color: 0x969c82, roughness: 1,
  emissive: 0x3a3828, emissiveMap: texSleeve, emissiveIntensity: .15 }, .1, .12);
const gloveMat = stdMat({ map: texGlove, color: 0x9aa08c, roughness: .98,
  emissive: 0x33352a, emissiveMap: texGlove, emissiveIntensity: .18 }, .08, .14);
const glovePadMat = stdMat({ map: texGlove, color: 0x848a76, roughness: .96, metalness: 0,
  emissive: 0x22241c, emissiveMap: texGlove, emissiveIntensity: .16 }, .08, .12);
/* Tecido fosco de verdade: o stdMat liga roughnessMap = textura, e a
   rugosidade final vira .96 × luminância (~0,35) ≈ 0,34 — era o brilho
   de tubo plástico na manga/luva. Sem roughnessMap, pano volta a pano
   (o bump da trama continua). */
for (const m of [camoMat, camoFoldMat, gloveMat, glovePadMat]) {
  m.roughnessMap = null; m.metalness = 0; m.needsUpdate = true;
}
const gripTanMat = stdMat({ map: texPolymer, color: 0xb08d5f, roughness: .92, metalness: 0 }, .06, .18);
gripTanMat.roughnessMap = null; gripTanMat.needsUpdate = true;
const fingerPadMat = stdMat({ map: texGlove, color: 0xb3a582, roughness: .9, metalness: 0,
  emissive: 0x3a3424, emissiveMap: texGlove, emissiveIntensity: .16 }, .05, .16);
fingerPadMat.roughnessMap = null; fingerPadMat.needsUpdate = true;
const skinMat = stdMat({ color: 0xb98a64, roughness: .92,
  emissive: 0x4a2e1e, emissiveIntensity: .2 }, 0, .15);
/* Cor da manga/luva acompanha o soldado escolhido (barato: só troca a
   cor multiplicada das texturas procedurais já carregadas). */
/* Tints claros de propósito: multiplicam textura já média-clara.
   Soldado escuro (specops/motoqueiro) continua escuro RELATIVO aos
   outros, mas nunca perto de preto — era isso que bugava o braço. */
const ARM_SKIN_TINT = {
  camo:       { sleeve: 0xc9cdb4, glove: 0xb9bdaa, emissive: 0x4a4632 },
  swat:       { sleeve: 0x8fa3b5, glove: 0x9aa4ac, emissive: 0x2e3c46 },
  desert:     { sleeve: 0xd9bd8a, glove: 0xc4ab7e, emissive: 0x5c4a2e },
  specops:    { sleeve: 0x7d848c, glove: 0x8b9096, emissive: 0x2a2e33 },
  morador:    { sleeve: 0xd3a878, glove: 0xb9bdaa, emissive: 0x5c4028 },
  motoqueiro: { sleeve: 0x9c7f6c, glove: 0x7e7e7e, emissive: 0x3c2e24 },
  policial:   { sleeve: 0x8fb0d4, glove: 0x9aa4ac, emissive: 0x2e4258 },
};
function applyArmSkin(skinKind) {
  const t = ARM_SKIN_TINT[skinKind] || ARM_SKIN_TINT.camo;
  camoMat.color.setHex(t.sleeve);
  camoMat.emissive.setHex(t.emissive);
  camoFoldMat.color.setHex(t.sleeve).multiplyScalar(.82);
  camoFoldMat.emissive.setHex(t.emissive).multiplyScalar(.8);
  gloveMat.color.setHex(t.glove).multiplyScalar(.68); // luva escura: mão lê contra a manga
  gloveMat.emissive.setHex(t.emissive).multiplyScalar(.9);
}
/* Geometrias compartilhadas: centenas de peças pequenas sem criar
   centenas de buffers (FPS no iPhone e download intactos). */
const _geoCache = new Map();
function sharedGeo(key, make) {
  let geo = _geoCache.get(key);
  if (!geo) { geo = make(); _geoCache.set(key, geo); }
  return geo;
}
function gbox(parent, x, y, z, w, h, d, mat = gunMetal, rx = 0) {
  const key = `b${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)}`;
  const m = new THREE.Mesh(sharedGeo(key, () => new THREE.BoxGeometry(w, h, d)), mat);
  m.position.set(x, y, z); m.rotation.x = rx;
  parent.add(m);
  return m;
}
function gcyl(parent, x, y, z, r1, r2, len, mat, seg = 12) {
  const key = `c${r1},${r2},${len},${seg}`;
  const m = new THREE.Mesh(sharedGeo(key, () => new THREE.CylinderGeometry(r1, r2, len, seg)), mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
/* Detalhe pequeno (parafuso, furo, friso) some no modo Leve/degrau baixo:
   a silhueta realista fica, o custo de desenho cai. */
function fineDetail(mesh) { mesh.userData.fineDetail = true; return mesh; }
function updateViewDetailQuality() {
  const showFine = QUALITY.mode !== 'light' && QUALITY.level < 2;
  for (const k in viewGuns) viewGuns[k].group.traverse((o) => {
    if (o.userData && o.userData.fineDetail) o.visible = showFine;
  });
}
/* ===== Braços/mãos em primeira pessoa (reconstruídos) =====
   Padrão de FPS moderno com assets próprios: o braço é uma curva
   orgânica de segmentos afunilados sobrepostos (punho fino, antebraço
   com músculo, cotovelo, braço grosso saindo da tela), manga
   camuflada com dobras de tecido, cotoveleira com tiras, luva tática
   com palma/costas/nós e dedos segmentados abraçando a pegada.
   Nada de cilindro solto: cada trecho nasce e morre dentro do
   seguinte, com esfera de junta do mesmo material. */
const _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _vUp = new THREE.Vector3(0, 1, 0);
/* Trecho de membro entre dois pontos: perfil torneado (lathe) com
   volume muscular — incha no meio do trecho e afina nas juntas, seção
   elíptica assimétrica (mais larga que funda) e um bojo de músculo
   deslocado do eixo. Nada de cilindro de raio constante: era isso que
   lia como tubo mesmo com esfera nas juntas. */
function limbSeg(parent, a, b, rA, rB, mat, flat = .78) {
  _vA.set(a[0], a[1], a[2]); _vB.set(b[0], b[1], b[2]);
  const dir = _vB.clone().sub(_vA), len = dir.length();
  const key = `m${rA.toFixed(3)},${rB.toFixed(3)},${len.toFixed(3)}`;
  const geo = sharedGeo(key, () => {
    const pts = [];
    const N = 10;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      // perfil: pontas afunilam p/ dentro do trecho vizinho (sem conta
      // de lagarta nas juntas), bojo muscular assimétrico no meio
      const taper = .86 + .14 * Math.sin(Math.PI * clamp(t, .04, .96));
      const bulge = 1 + .13 * Math.sin(Math.PI * Math.pow(t, .8));
      const r = (rA + (rB - rA) * t) * bulge * taper;
      pts.push(new THREE.Vector2(Math.max(r, .001), (t - .5) * len));
    }
    return new THREE.LatheGeometry(pts, 20);
  });
  const grp = new THREE.Group();
  grp.position.copy(_vA).add(_vB).multiplyScalar(.5);
  grp.quaternion.setFromUnitVectors(_vUp, dir.clone().normalize());
  parent.add(grp);
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(1.22, 1, flat); // elíptico assimétrico: largo de lado, raso de frente
  grp.add(m);
  // bojo de músculo deslocado do eixo (antebraço/bíceps não são simétricos)
  const rMid = (rA + rB) / 2;
  const lump = new THREE.Mesh(sharedGeo('lump' + rMid.toFixed(3),
    () => new THREE.SphereGeometry(rMid, 16, 12)), mat);
  lump.position.set(rMid * .42, -len * .1, rMid * .22);
  lump.scale.set(.78, Math.max(len / (rMid * 2.9), 1), .62);
  grp.add(lump);
  for (const [pt, r] of [[a, rA], [b, rB]]) {
    // junta menor que o trecho: preenche a dobra sem virar conta
    const j = new THREE.Mesh(sharedGeo('j' + r.toFixed(3), () => new THREE.SphereGeometry(r * .9, 18, 13)), mat);
    j.position.set(pt[0], pt[1], pt[2]);
    j.scale.set(1.18, .94, flat);
    parent.add(j);
  }
  return grp;
}
/* Dobra de tecido: anel achatado ao redor da manga, perpendicular ao
   eixo do braço naquele ponto, um tom abaixo da manga. */
function sleeveFold(parent, pt, dirPt, r) {
  const f = new THREE.Mesh(sharedGeo('fold' + r.toFixed(3),
    () => new THREE.TorusGeometry(r, .011, 9, 22)), camoFoldMat);
  f.position.set(pt[0], pt[1], pt[2]);
  _vA.set(dirPt[0] - pt[0], dirPt[1] - pt[1], dirPt[2] - pt[2]).normalize();
  f.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _vA);
  f.scale.set(1, .92, 1);
  parent.add(f);
  return fineDetail(f);
}
/* Dedo da luva: 3 falanges em cápsula afunilando, junta com esfera e
   proteção de nó na base. `curl` fecha o dedo ao redor da pegada. */
function buildFinger(parent, x, y, z, len, curl, side) {
  const root = new THREE.Group();
  root.position.set(x, y, z);
  parent.add(root);
  let joint = root;
  const segLens = [len * .4, len * .34, len * .26];
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Group();
    if (i > 0) seg.position.y = -segLens[i - 1];
    seg.rotation.x = curl * (i === 0 ? .5 : .85);
    joint.add(seg);
    const r = .0178 - i * .0024; // dedo de luva tática grosso, legível na tela
    const key = `f${r.toFixed(4)},${segLens[i].toFixed(3)}`;
    const mesh = new THREE.Mesh(
      sharedGeo(key, () => new THREE.CapsuleGeometry(r, Math.max(segLens[i] - r * 1.2, .008), 4, 12)),
      i === 2 ? glovePadMat : gloveMat);
    mesh.position.y = -segLens[i] / 2;
    mesh.scale.set(.92, 1, .84); // dedo achatado, não tubo perfeito
    seg.add(mesh);
    const knuckle = new THREE.Mesh(sharedGeo('k' + r.toFixed(4),
      () => new THREE.SphereGeometry(r * 1.04, 12, 9)), gloveMat);
    knuckle.scale.set(.94, .9, .86);
    seg.add(knuckle);
    if (i === 0) { // proteção rígida do nó (costas da luva tática)
      const pad = gbox(seg, 0, -segLens[i] * .42, side * r * .95, .021, .027, .008, fingerPadMat);
      fineDetail(pad);
    }
    joint = seg;
  }
  return root;
}
/* Braço do soldado: mão na origem (ponto de pegada), antebraço saindo
   para trás/baixo/fora até sair da tela, como em FPS moderno.
   Direito: palma atrás do punho, indicador no gatilho, três dedos
   abraçando a frente do punho, polegar do outro lado.
   Esquerdo: palma sob o grip vertical, dedos enrolando por baixo e
   subindo do outro lado, polegar ao longo do guarda-mão. */
function buildArm(side, gripKind) {
  const arm = new THREE.Group();
  arm.name = 'hand';
  const grip = gripKind === 'grip';
  const left = side < 0;
  // ---- mão: palma + costas + nós (luva grande, lê de longe) ----
  const palm = new THREE.Mesh(sharedGeo('palm', () => new THREE.SphereGeometry(.05, 20, 15)), gloveMat);
  palm.scale.set(.96, 1.24, 1.46);
  palm.position.set(grip ? side * .042 : side * .014, grip ? -.012 : -.026, grip ? .016 : .002); // palma FORA da face do punho: luva direita visível
  // calcanhar da palma desce p/ baixo/atrás do punho: a luva direita
  // aparece sob a coronha em vez de sumir atrás dela
  if (grip) { palm.position.x -= side * .01; palm.position.y -= .05; palm.position.z += .024; }
  else { palm.position.y -= .022; palm.position.z += .012; }
  palm.rotation.x = grip ? .34 : .1;
  palm.rotation.z = side * -.12;
  arm.add(palm);
  const back = new THREE.Mesh(sharedGeo('handback', () => new THREE.SphereGeometry(.042, 18, 13)), gloveMat);
  back.scale.set(.98, .72, 1.38);
  back.position.set(grip ? side * .052 : side * .02, grip ? .024 : .006, grip ? .004 : -.004);
  if (grip) { back.position.x -= side * .02; back.position.y -= .022; }
  else back.position.y -= .014;
  back.rotation.x = grip ? .3 : .06;
  arm.add(back);
  const backPad = gbox(arm, grip ? side * .076 : side * .048, grip ? .016 : -.002, .002,
    .016, .062, .082, glovePadMat);
  if (grip) { backPad.position.x -= side * .028; backPad.position.y -= .02; }
  backPad.rotation.x = grip ? .3 : .06;
  // ---- dedos abraçando a pegada (sem atravessar a arma) ----
  if (grip) {
    // indicador estendido até o gatilho (frente/alto do punho), do lado
    // visível da arma, ao longo do guarda-mato
    const idx = buildFinger(arm, side * .032, .04, -.03, .092, .22, side);
    idx.position.x -= side * .036; idx.position.y += .002; idx.position.z -= .02;
    idx.rotation.x = -.88; idx.rotation.z = side * .1;
    // médio/anelar/mínimo descem pela frente do punho e fecham atrás:
    // nascem na frente do punho e as pontas cruzam p/ o lado visível,
    // então a pegada lê mesmo com a palma atrás da arma
    const lens = [.11, .106, .09];
    for (let i = 0; i < 3; i++) {
      const f = buildFinger(arm, side * .036, .01 - i * .028, -.042, lens[i], .95, side);
      f.position.x -= side * .046; f.position.y -= .012 + i * .005; f.position.z += .002;
      f.rotation.z = side * .95; // pontas cruzam a frente do punho p/ o lado visível
      f.rotation.y = side * -.22;
      f.rotation.x = -.12;
    }
    // polegar grosso do lado esquerdo do punho, subindo até o seletor:
    // é a parte da luva direita que o jogador mais vê
    const th = buildFinger(arm, -side * .03, -.002, -.012, .092, .34, -side);
    th.position.x -= side * .02; th.position.y += .03; th.position.z -= .008;
    th.rotation.z = -side * 1.18; th.rotation.x = -.38;
  } else {
    // quatro dedos enrolam o grip vertical: nascem do lado esquerdo,
    // passam por baixo e as pontas sobem do lado direito
    const lens = [.1, .104, .1, .084];
    for (let i = 0; i < 4; i++) {
      const f = buildFinger(arm, -.03, .028 - i * .026, -.004 + (i % 2) * .004, lens[i], .95, side);
      f.position.x += .008; f.position.y -= .016;
      f.rotation.z = -1.45;
      f.rotation.y = .1;
    }
    // polegar ao longo do guarda-mão, do lado direito
    const th = buildFinger(arm, .032, .018, .03, .082, .36, -side);
    th.position.y += .016;
    th.rotation.x = -1.18; th.rotation.z = .3;
  }
  // ---- pulso: pele, faixa da luva, relógio no esquerdo ----
  const wristA = [side * .026, -.05, .056], wristB = [side * .042, -.088, .104];
  limbSeg(arm, wristA, wristB, .026, .03, skinMat, .82); // pulso fino de verdade
  limbSeg(arm, [side * .038, -.074, .09], [side * .05, -.104, .126], .04, .047, glovePadMat, .85);
  if (left) {
    const strap = new THREE.Mesh(sharedGeo('watchstrap', () => new THREE.TorusGeometry(.04, .01, 8, 20)), gunPolymer);
    strap.position.set(-.046, -.082, .1);
    strap.rotation.x = .95; strap.rotation.z = .3;
    arm.add(strap); fineDetail(strap);
    const watch = gbox(arm, -.036, -.046, .106, .046, .016, .052, gunPolymer);
    watch.rotation.x = .55; watch.rotation.z = .18;
    const face = gbox(arm, -.036, -.034, .106, .035, .006, .04,
      stdMat({ color: 0x24404c, roughness: .16, metalness: .4, emissive: 0x14404c, emissiveIntensity: .65 }, 0, .8));
    face.rotation.x = .55; face.rotation.z = .18;
    fineDetail(face);
  }
  // ---- antebraço curto e grosso + cotovelo dobrado + braço saindo ----
  // Esquerdo NÃO é mais a diagonal longa até o guarda-mão: o antebraço
  // desce grosso da luva, dobra no cotovelo (cotoveleira p/ fora) e o
  // braço sai pela borda de baixo da tela, como em FPS moderno.
  const elbowPt = left ? [-.208, -.222, .205] : [.178, -.245, .222];
  const path = [
    [[side * .05, -.102, .12], .045],                                  // punho da manga (justo)
    [left ? [-.098, -.152, .16] : [.096, -.158, .164], .072],         // bojo grosso do antebraço
    [left ? [-.152, -.19, .186] : [.142, -.202, .196], .056],           // afina antes do cotovelo
    [elbowPt, .061],                                                   // cotovelo dobrado p/ fora
    [left ? [-.242, -.345, .282] : [.222, -.358, .296], .092],           // bíceps/manga larga
    [left ? [-.266, -.462, .35] : [.266, -.482, .372], .104],         // sai da tela embaixo, grosso
  ];
  for (let i = 0; i < path.length - 1; i++)
    limbSeg(arm, path[i][0], path[i + 1][0], path[i][1], path[i + 1][1], camoMat, .74);
  // manga solta com volume: sino de tecido sobre o início do antebraço
  limbSeg(arm, [side * .054, -.112, .134], [left ? -.094 : .098, -.162, .176], .06, .054, camoFoldMat, .8);
  // faixa de equipamento no meio do antebraço: quebra a silhueta do tubo
  limbSeg(arm, [left ? -.122 : .118, -.174, .176], [left ? -.142 : .136, -.19, .19], .067, .063, glovePadMat, .78);
  // dobras de tecido no punho da manga, meio do antebraço e cotovelo
  sleeveFold(arm, [side * .058, -.12, .142], path[2][0], .052);
  sleeveFold(arm, [left ? -.1 : .104, -.176, .178], path[3][0], .066);
  sleeveFold(arm, [left ? -.186 : .162, -.212, .2], path[4][0], .058);
  // cotoveleira: placa achatada atrás/fora do cotovelo + duas tiras
  const pad = new THREE.Mesh(sharedGeo('elbowpad', () => new THREE.SphereGeometry(.066, 18, 13)), glovePadMat);
  pad.position.set(elbowPt[0] + side * .022, elbowPt[1] - .022, elbowPt[2] + .026);
  pad.scale.set(1.02, .76, 1.06);
  pad.rotation.x = .5; pad.rotation.z = side * -.34;
  arm.add(pad);
  for (const t of [[left ? -.164 : .154, -.204, .196], [left ? -.224 : .202, -.292, .256]]) {
    const strap = new THREE.Mesh(sharedGeo('elbowstrap', () => new THREE.TorusGeometry(.062, .009, 8, 20)), glovePadMat);
    strap.position.set(t[0], t[1], t[2]);
    strap.rotation.x = .62; strap.rotation.z = side * -.36;
    strap.scale.set(1, .92, 1);
    arm.add(strap); fineDetail(strap);
  }
  // placa de antebraço escura sobre a manga: quebra o tubo e lê como
  // equipamento tático, não como cilindro camuflado
  const guard = new THREE.Mesh(sharedGeo('forearmguard', () => new THREE.SphereGeometry(.058, 16, 12)), glovePadMat);
  guard.position.set(side * .12, -.132, .19);
  guard.scale.set(1.0, .46, 2.0);
  guard.rotation.x = .58; guard.rotation.z = side * -.48;
  arm.add(guard);
  // bolso de manga com velcro no braço (detalhe fino, some no Leve)
  const patch = fineDetail(gbox(arm, side * .232, -.372, .306, .016, .078, .098, camoFoldMat));
  patch.rotation.x = .55; patch.rotation.z = side * -.36;
  const patchTag = fineDetail(gbox(arm, side * .242, -.352, .29, .009, .03, .056, glovePadMat));
  patchTag.rotation.x = .55; patchTag.rotation.z = side * -.36;
  return arm;
}
function buildViewGun(kind) {
  const g = new THREE.Group();
  let mag = null, muzzle = null, magCurve = null, charge = null, bolt = null;
  if (kind === 'faca') {
    /* faca tatica propria: lamina com fio e sulco, guarda, cabo
       texturizado com frisos e pomo — mao direita segurando */
    const blade = gbox(g, 0, .015, -.24, .008, .052, .34, gunSteel);
    blade.rotation.x = -.04;
    const tip = gbox(g, 0, .008, -.43, .007, .034, .09, gunSteel);
    tip.rotation.x = .38;                                  // ponta afilada
    gbox(g, 0, .032, -.24, .01, .012, .3, gunDark);        // sulco da lamina
    gbox(g, 0, -.014, -.24, .009, .008, .32, gunSteel);    // fio
    for (let i = 0; i < 5; i++) fineDetail(gbox(g, .006, .02, -.36 + i * .05, .004, .02, .012, gunDark)); // serrilha
    gbox(g, 0, 0, -.055, .07, .016, .03, gunDark);         // guarda
    const handle = gcyl(g, 0, -.01, .045, .021, .024, .17, gunPolymer, 14);
    handle.rotation.x = Math.PI / 2 - .08;
    for (let i = 0; i < 5; i++) {
      const rib = new THREE.Mesh(sharedGeo('kniferib', () => new THREE.TorusGeometry(.024, .004, 6, 16)), gunDark);
      rib.position.set(0, -.01 - i * .002, -.01 + i * .03); rib.rotation.x = .08;
      g.add(rib); fineDetail(rib);
    }
    gbox(g, 0, -.018, .135, .045, .045, .025, gunMetal);   // pomo
    const hole = new THREE.Mesh(sharedGeo('knifehole', () => new THREE.TorusGeometry(.014, .004, 6, 14)), gunSteel);
    hole.position.set(0, -.03, .16); g.add(hole); fineDetail(hole);
    muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, -.48); g.add(muzzle);
  } else if (kind === 'deagle') {
    gbox(g, 0, .02, -.1, .045, .07, .3);                    // ferrolho
    gbox(g, 0, -.015, -.22, .035, .045, .1, gunDark);       // cano
    gbox(g, 0, -.1, .02, .042, .17, .07, gunDark, .22);    // empunhadura
    mag = gbox(g, 0, -.13, .015, .036, .12, .055, gunMetal, .22);
    gbox(g, 0, .07, -.24, .012, .035, .012, gunDark);       // mira
    muzzle = new THREE.Object3D(); muzzle.position.set(0, .01, -.3); g.add(muzzle);
  } else {
    const long = kind === 'awp';
    // receptor superior + inferior separados, com a linha de junção e
    // pinos de desmontagem visíveis do lado direito
    gbox(g, 0, .018, .02, .052, .052, .36, gunMetal);                   // receptor superior
    gbox(g, 0, -.032, .045, .048, .05, .27, gunMetal);                  // receptor inferior
    gbox(g, 0, -.008, .02, .056, .008, .34, gunSteel);                  // linha de junção
    for (const pz of [-.1, .14]) {
      const pin = gcyl(g, .029, -.012, pz, .007, .007, .01, gunSteel, 10);
      pin.rotation.z = Math.PI / 2; fineDetail(pin);
    }
    // poço do carregador afunilado
    const well = gbox(g, 0, -.075, -.055, .046, .07, .085, gunMetal); well.rotation.x = .1;
    // trilho picatinny superior contínuo (receptor + guarda-mão)
    gbox(g, 0, .052, -.14, .038, .016, .68, gunSteel);
    for (let i = 0; i < 13; i++) fineDetail(gbox(g, 0, .065, -.44 + i * .052, .046, .012, .024, gunSteel));
    // guarda-mão octogonal com furos de ventilação dos dois lados
    const handguard = gcyl(g, 0, .002, -.33, .037, .037, .32, gunPolymer, 8);
    handguard.rotation.x = Math.PI / 2;
    for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) {
      const hole = gcyl(g, sx * .034, .012, -.45 + i * .048, .008, .008, .012, gunDark, 10);
      hole.rotation.z = Math.PI / 2; fineDetail(hole);
      const hole2 = gcyl(g, sx * .03, -.02, -.45 + i * .048, .007, .007, .012, gunDark, 10);
      hole2.rotation.z = Math.PI / 2; fineDetail(hole2);
    }
    // anel de retenção + porca do cano
    const nut = gcyl(g, 0, .002, -.165, .042, .042, .035, gunSteel, 16);
    nut.rotation.x = Math.PI / 2;
    // cano escalonado (grosso na base, fino na ponta) + bloco de gás
    const barrel1 = gcyl(g, 0, .008, -.52, .015, .017, .1, gunSteel, 14);
    barrel1.rotation.x = Math.PI / 2;
    const barrel = gcyl(g, 0, .008, long ? -.74 : -.615, .011, .013, long ? .44 : .17, gunSteel, 14);
    barrel.rotation.x = Math.PI / 2;
    gbox(g, 0, .02, -.5, .032, .045, .04, gunSteel);                    // bloco de gás
    const gasTube = gcyl(g, 0, .038, -.34, .005, .005, .3, gunSteel, 8);
    gasTube.rotation.x = Math.PI / 2; fineDetail(gasTube);
    gbox(g, 0, .008, long ? -.97 : -.715, .032, .032, .06, gunSteel);   // quebra-chamas (base)
    // punho anatômico com apoio de palma e tampa inferior
    const grip = gbox(g, 0, -.105, .1, .04, .145, .058, gripTanMat, .3); // punho tan: dedos da luva leem enrolados nele
    const beavertail = gbox(g, 0, -.045, .135, .04, .035, .05, gripTanMat); beavertail.rotation.x = .5;
    gbox(g, 0, -.172, .122, .044, .014, .062, gripTanMat, .3);
    gbox(g, 0, -.01, .27, .042, .062, .17, gunDark);                      // coronha fina (não esconde a luva)
    gbox(g, 0, -.05, .355, .046, .094, .04, gunDark);                    // soleira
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
    } else { // red dot com armação vazada: centro óptico em y=.105,
      // o mesmo eixo da mira traseira e do poste dianteiro (ADS alinhado)
      gbox(g, 0, .068, -.08, .04, .018, .1, gunSteel);                  // base no trilho
      gbox(g, -.024, .105, -.08, .008, .062, .085, gunDark);            // lateral esquerda
      gbox(g, .024, .105, -.08, .008, .062, .085, gunDark);             // lateral direita
      gbox(g, 0, .14, -.08, .056, .01, .085, gunDark);                  // topo
      const dial = gcyl(g, .032, .122, -.08, .011, .011, .014, gunSteel, 12); // botão de ajuste
      dial.rotation.z = Math.PI / 2; fineDetail(dial);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(.0045, 10),
        new THREE.MeshBasicMaterial({ color: 0xff2a1e }));
      dot.position.set(0, .105, -.045); dot.rotation.y = Math.PI; g.add(dot);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(.04, .058),
        new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: .2, side: THREE.DoubleSide }));
      glass.position.set(0, .105, -.05); g.add(glass);
    }
    muzzle = new THREE.Object3D(); muzzle.position.set(0, .008, long ? -1 : -.76); g.add(muzzle);
  }
  // detalhes que continuam visíveis sobre o modelo GLB: mira traseira,
  // trilho superior e carregador curvo (como na referência)
  if (kind === 'deagle') {
    const detail = new THREE.Group(); detail.name = 'detail'; g.add(detail);
    for (let i = 0; i < 6; i++) { // serrilhas do ferrolho
      fineDetail(gbox(detail, .026, .02, -.02 + i * .018, .006, .05, .008, gunDark));
      fineDetail(gbox(detail, -.026, .02, -.02 + i * .018, .006, .05, .008, gunDark));
    }
    gbox(detail, 0, .062, -.26, .014, .03, .014, gunDark);       // massa de mira
    gbox(detail, -.02, .062, .045, .012, .028, .03, gunDark);    // alcas traseiras
    gbox(detail, .02, .062, .045, .012, .028, .03, gunDark);
    const hammer = gbox(detail, 0, .045, .075, .02, .045, .03, gunMetal); hammer.rotation.x = -.5;
    gbox(detail, 0, -.045, -.06, .016, .014, .12, gunDark);      // guarda-mato
    for (let i = 0; i < 5; i++) fineDetail(gbox(detail, 0, -.06 - i * .026, .045 + i * .006, .046, .01, .06, gunPolymer)); // frisos do cabo
    const dc = document.createElement('canvas'); dc.width = 256; dc.height = 48;
    const dg = dc.getContext('2d');
    dg.fillStyle = '#33383e'; dg.fillRect(0, 0, 256, 48);
    dg.fillStyle = 'rgba(230,234,238,.9)'; dg.font = 'bold 24px Arial';
    dg.fillText('DESERT .50 · SP', 18, 32);
    const dmark = new THREE.Mesh(new THREE.PlaneGeometry(.13, .024),
      new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(dc), roughness: .4, metalness: .6 }));
    dmark.position.set(.028, .02, -.12); dmark.rotation.y = Math.PI / 2; detail.add(dmark);
  }
  if (kind !== 'deagle' && kind !== 'faca') {
    const detail = new THREE.Group(); detail.name = 'detail'; g.add(detail);
    if (kind === 'awp') { // sniper com cara propria: ferrolho, bipé, apoio de bochecha
      const boltHandle = gcyl(detail, .055, .01, .06, .009, .009, .07, gunSteel, 10);
      boltHandle.rotation.z = Math.PI / 2 - .5;
      const boltKnob = new THREE.Mesh(sharedGeo('boltknob', () => new THREE.SphereGeometry(.018, 12, 9)), gunPolymer);
      boltKnob.position.set(.095, -.005, .06); detail.add(boltKnob);
      for (const sx of [-1, 1]) {
        const leg = gcyl(detail, sx * .05, -.16, -.52, .008, .01, .3, gunDark, 8);
        leg.rotation.z = sx * .32; leg.rotation.x = .18;
        gbox(detail, sx * .1, -.3, -.55, .05, .014, .07, gunDark); // pe do bipé
      }
      gbox(detail, 0, .035, .3, .055, .045, .2, gunPolymer);       // apoio de bochecha
      gbox(detail, 0, -.1, -.02, .045, .13, .08, gunMetal);        // carregador reto
      const ac = document.createElement('canvas'); ac.width = 256; ac.height = 48;
      const ag = ac.getContext('2d');
      ag.fillStyle = '#2c3330'; ag.fillRect(0, 0, 256, 48);
      ag.fillStyle = 'rgba(226,236,228,.9)'; ag.font = 'bold 24px Arial';
      ag.fillText('AWP .338 · STRIKE POINT', 10, 32);
      const amark = new THREE.Mesh(new THREE.PlaneGeometry(.17, .032),
        new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(ac), roughness: .42, metalness: .55 }));
      amark.position.set(.032, -.01, -.02); amark.rotation.y = Math.PI / 2; detail.add(amark);
    }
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
      const steel = new THREE.MeshStandardMaterial({ color: 0x39414a, roughness: .24, metalness: .88 }); steel.envMapIntensity = 1.25;
      const polymer = new THREE.MeshStandardMaterial({ color: 0x1f2225, roughness: .72, metalness: .15 });
      // janela de ejeção + tampa + forward assist (lado direito, visível p/ o jogador)
      gbox(detail, .031, .018, -.02, .006, .032, .11, steel);
      gbox(detail, .033, .018, -.02, .004, .024, .09, polymer);
      // ferrolho visível na janela: recua a cada tiro e na recarga
      bolt = new THREE.Group(); bolt.position.set(.036, .018, -.035); detail.add(bolt);
      gbox(bolt, 0, 0, 0, .006, .02, .07, steel);
      gbox(bolt, 0, 0, -.028, .008, .014, .014, polymer);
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
      const vgrip = gbox(detail, 0, -.105, -.34, .034, .09, .042, gripTanMat); vgrip.rotation.x = .12;
      for (let i = 0; i < 3; i++) gbox(detail, 0, -.085 - i * .022, -.345 + i * .003, .038, .008, .046, steel);
      // mira dianteira: poste com ponta em y=.105 (mesmo eixo do red dot
      // e do anel traseiro) e proteções laterais
      gbox(detail, 0, .08, -.5, .007, .05, .01, steel);
      const postTip = gcyl(detail, 0, .102, -.5, .0025, .004, .012, steel, 8); fineDetail(postTip);
      gbox(detail, -.026, .075, -.5, .01, .06, .014, steel);
      gbox(detail, .026, .075, -.5, .01, .06, .014, steel);
      gbox(detail, 0, .045, -.5, .06, .016, .03, steel);
      // quebra-chamas com fendas
      const fh = new THREE.Mesh(new THREE.CylinderGeometry(.017, .017, .07, 12), steel);
      fh.rotation.x = Math.PI / 2; fh.position.set(0, .008, -.72); detail.add(fh);
      for (let i = 0; i < 3; i++) gbox(detail, 0, .008, -.745 + i * .02, .038, .008, .008, polymer);
      // coronha telescópica com tubo, trava e soleira
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(.016, .016, .16, 10), steel);
      tube.rotation.x = Math.PI / 2; tube.position.set(0, .01, .24); detail.add(tube);
      gbox(detail, 0, -.008, .3, .042, .062, .12, polymer); // coronha fina: não cobre a luva
      gbox(detail, 0, -.072, .295, .036, .026, .085, polymer);
      gbox(detail, 0, -.018, .365, .046, .098, .025, polymer);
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
      // defletor de cápsula, retém do ferrolho e botão do carregador
      const deflector = gbox(detail, .032, .022, .035, .012, .03, .045, steel); deflector.rotation.y = -.5;
      fineDetail(gbox(detail, -.03, -.005, -.01, .008, .035, .02, steel));   // retém do ferrolho
      const magBtn = gcyl(detail, .032, -.045, -.015, .011, .011, .012, steel, 12);
      magBtn.rotation.z = Math.PI / 2; fineDetail(magBtn);
      // seletor de tiro com ponteiro (lado esquerdo) + marca AUTO/SEMI
      const selL = gcyl(detail, -.03, -.018, .075, .013, .013, .014, steel, 12);
      selL.rotation.z = Math.PI / 2;
      const selArm = gbox(detail, -.04, -.03, .062, .008, .012, .045, steel); selArm.rotation.x = -.6;
      // base do carregador + janela de contagem
      gbox(magCurve, 0, -.205, .085, .048, .018, .07, polymer).rotation.x = .48;
      fineDetail(gbox(magCurve, .024, -.1, .035, .004, .07, .012, steel));
      // zarelho de bandoleira e apoio de mão texturizado no guarda-mão
      const sling = new THREE.Mesh(sharedGeo('sling', () => new THREE.TorusGeometry(.018, .004, 6, 14)), steel);
      sling.position.set(-.04, -.045, -.42); sling.rotation.y = Math.PI / 2;
      detail.add(sling); fineDetail(sling);
      for (let i = 0; i < 8; i++) fineDetail(gbox(detail, 0, -.04, -.46 + i * .04, .05, .01, .018, polymer));
      // parafusos do guarda-mão e da coronha
      for (const [sx, sy, sz] of [[.038, .02, -.2], [.038, .02, -.46], [-.038, .02, -.2], [.028, -.03, .36]]) {
        const screw = gcyl(detail, sx, sy, sz, .006, .006, .008, steel, 10);
        screw.rotation.z = Math.PI / 2; fineDetail(screw);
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
  // braços do soldado em primeira pessoa: direito no punho (dedo no
  // gatilho), esquerdo no guarda-mão/grip; manga camuflada, cotoveleira,
  // relógio e luva tática com dedos segmentados (buildArm)
  const handR = buildArm(1, 'grip');
  // mão direita um pouco p/ dentro/baixo: dedos e polegar cruzam a
  // frente do punho p/ o lado visível, palma sob a coronha
  handR.position.set(.012, kind === 'faca' ? -.03 : -.118,
    kind === 'deagle' ? .038 : kind === 'faca' ? .05 : .104);
  handR.scale.setScalar(1.22);
  handR.rotation.z = -.08;
  g.add(handR);
  let handL = null;
  if (kind !== 'deagle' && kind !== 'faca') {
    handL = buildArm(-1, 'handguard');
    // mão esquerda envolve o grip vertical sob o guarda-mão
    handL.position.set(.01, -.115, kind === 'awp' ? -.3 : -.345);
    handL.scale.setScalar(1.22);
    handL.rotation.x = .06;
    g.add(handL);
  }
  // clarão do disparo
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(.34, .34),
    new THREE.MeshBasicMaterial({ color: 0xffc65c, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  flash.position.copy(muzzle.position); flash.position.z -= .06;
  g.add(flash);
  const flash2 = flash.clone(); flash2.rotation.z = Math.PI / 2; g.add(flash2);
  // deslocamento extra só no retrato (pistola é curta e ficaria no centro)
  const portraitOffset = kind === 'deagle' ? { x: .055, y: -.06 } : kind === 'faca' ? { x: .04, y: -.04 } : kind === 'awp' ? { x: -.015, y: .01 } : { x: 0, y: 0 };
  // bases p/ animação procedural estilo CS (sacar, recarga, balanço)
  const hands = handL ? [handR, handL] : [handR];
  for (const h of hands) h.userData.base = h.position.clone();
  return {
    group: g, mag, magCurve, charge, bolt, hands, handR, handL, muzzle, flash, flash2, kind, portraitOffset,
    boltBaseZ: bolt ? bolt.position.z : 0,
    sightY: .105, // eixo óptico (red dot/anel/poste) p/ ADS alinhado no centro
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
const gunLayout = { x: .2, y: -.165, z: -.72, scale: .84, adsY: -.088, portrait: 0 };
let adsBlend = 0;
function updateGunLayout() {
  const aspect = innerWidth / Math.max(innerHeight, 1);
  let t = clamp((aspect - .6) / .9, 0, 1); // 0 = retrato, 1 = paisagem/PC
  t = t * t * (3 - 2 * t);
  gunLayout.portrait = 1 - t;
  // FOV estreito (70°) encolhe/recua a arma; FOV largo (100°) aproxima
  const fovK = clamp(Math.tan(baseFov() * Math.PI / 360) / Math.tan(41 * Math.PI / 180), .8, 1.12);
  // arma um pouco menor, mais baixa e mais longe que a rodada anterior:
  // ocupava o centro-direita e cobria a luva direita atrás da coronha
  gunLayout.x = lerp(.045, .185, t);
  gunLayout.y = lerp(-.155, -.19, t) + (1 - fovK) * .18;
  gunLayout.z = lerp(-.88, -.8, t) - (1 - fovK) * .25; // perto como FPS moderno, sem manga gigante
  gunLayout.scale = lerp(.52, .76, t) * fovK;
  gunLayout.adsY = -.105 * gunLayout.scale; // eixo óptico (sightY) exatamente no centro
  gunRig.scale.setScalar(gunLayout.scale);
}
/* Enquadramento por cálculo (sem WebGL): projeta pontos reais de
   arma+braços (mira, boca, coronha e os dois cotovelos) e devolve a
   maior fração da meia-tela ocupada. < 1 = cabe inteiro na tela. */
function viewFraming(aspect, fovDeg) {
  const t0 = clamp((aspect - .6) / .9, 0, 1);
  const t = t0 * t0 * (3 - 2 * t0);
  const fovK = clamp(Math.tan(fovDeg * Math.PI / 360) / Math.tan(41 * Math.PI / 180), .8, 1.12);
  const lx = lerp(.045, .185, t), ly = lerp(-.155, -.19, t) + (1 - fovK) * .18;
  const lz = lerp(-.88, -.8, t) - (1 - fovK) * .25, sc = lerp(.52, .76, t) * fovK;
  const tanV = Math.tan(fovDeg * Math.PI / 360);
  let worst = 0;
  for (const [px, py, pz] of [[0, .15, -.08], [0, .02, -.78], [.03, -.1, .44],
                              [.07, -.2, .12], [-.02, -.17, -.35]]) {
    const cz = Math.abs(lz + pz * sc);
    worst = Math.max(worst,
      Math.abs(lx + px * sc) / (tanV * aspect * cz),
      Math.abs(ly + py * sc) / (tanV * cz));
  }
  return worst;
}
updateGunLayout();
addEventListener('resize', updateGunLayout);
gunRig.position.set(gunLayout.x, gunLayout.y, gunLayout.z);
const gunFill = new THREE.PointLight(0xffd9b0, 2.6, 3); // sem estourar a manga p/ branco // arma/braços legíveis contra qualquer fundo
gunFill.intensity = 1.15; // luz perto demais desenhava o reflexo no tubo da manga
gunFill.position.set(.55, .62, .5);
camera.add(gunFill);
const gunFillCool = new THREE.PointLight(0xbdd4ff, 1.1, 3); // preenchimento frio do outro lado: modela manga/luva
gunFillCool.intensity = .55;
gunFillCool.position.set(-.6, .3, .42);
camera.add(gunFillCool);
camera.add(gunRig);
const viewGuns = { m4: buildViewGun('m4'), awp: buildViewGun('awp'), deagle: buildViewGun('deagle'), faca: buildViewGun('faca') };
for (const k in viewGuns) { viewGuns[k].group.visible = k === 'm4'; gunRig.add(viewGuns[k].group); }
updateViewDetailQuality();
const muzzleLight = new THREE.PointLight(0xffb35c, 0, 9);
scene.add(muzzleLight);

/* ================= Soldado 3D (bots e jogadores) ================= */
function nameSprite(name, team, zombie) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 56;
  const g = c.getContext('2d');
  g.font = '900 34px Arial'; g.textAlign = 'center';
  g.fillStyle = 'rgba(0,0,0,.45)';
  const w = g.measureText(name).width + 22;
  g.fillRect(128 - w / 2, 6, w, 44);
  g.fillStyle = zombie ? '#b2ff59' : (team === 'alpha' ? '#82c7ff' : '#ffb74d');
  g.fillText(name, 128, 41);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  sp.scale.set(1.7, .37, 1); sp.position.y = 2.12;
  return sp;
}
function buildSoldier(team, name, skinKind) {
  const zombie = skinKind === 'zumbi';
  const accent = new THREE.MeshStandardMaterial({ color: zombie ? 0x558b2f : (team === 'alpha' ? 0x1e88e5 : 0xfb6a00), roughness: .7, emissive: zombie ? 0x1b3305 : (team === 'alpha' ? 0x0a2c4d : 0x4d1e00), emissiveIntensity: .55 }); // time legível de longe
  /* cada personagem com roupa/colete/capacete proprios (distinto de
     longe, sem apagar a faixa do time) */
  const CHAR_LOOK = {
    camo:       { uniform: 0xa8b89a, vest: 0x3a4232, helm: 0x4a5540 },
    swat:       { uniform: 0x5a6a7a, vest: 0x1e242c, helm: 0x232a33 },
    desert:     { uniform: 0xe2c491, vest: 0x8a6f47, helm: 0xcbb27e },
    specops:    { uniform: 0x4c5157, vest: 0x15181c, helm: 0x1d2126 },
    morador:    { uniform: 0xf0b46a, vest: 0xc2543a, helm: 0xd83a5c },
    motoqueiro: { uniform: 0x7a6258, vest: 0x2a2226, helm: 0x1c1f24 },
    policial:   { uniform: 0x7ea6d8, vest: 0x1d3a63, helm: 0x24497c },
  };
  const look = CHAR_LOOK[skinKind] || CHAR_LOOK.camo;
  const uniform = new THREE.MeshStandardMaterial({
    map: texCamo, roughness: .95,
    color: zombie ? 0x5d6b4a : look.uniform,
  });
  const vest = new THREE.MeshStandardMaterial({ color: zombie ? 0x3a4034 : look.vest, roughness: .9 });
  const helmMat = new THREE.MeshStandardMaterial({ color: look.helm, roughness: .62, metalness: .12 });
  const skin = new THREE.MeshStandardMaterial({ color: zombie ? 0x9db380 : 0xc79b78, roughness: .8 });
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
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(.165, 14, 10, 0, Math.PI * 2, 0, Math.PI * .55), helmMat);
  helmet.position.y = .13; helmet.castShadow = true; headG.add(helmet);
  part(headG, 0, .16, -.13, .2, .05, .1, helmMat);           // aba do capacete
  if (!zombie) { // detalhes por personagem no procedural
    if (skinKind === 'specops') part(headG, 0, .07, -.145, .17, .17, .025,
      new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: .85 })); // mascara
    if (skinKind === 'motoqueiro') {
      const visor = new THREE.Mesh(new THREE.SphereGeometry(.175, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0x14181e, roughness: .18, metalness: .4 }));
      visor.position.y = .11; visor.scale.set(.95, 1.02, 1.02); headG.add(visor);
    }
    if (skinKind === 'morador') part(headG, 0, .17, .16, .19, .03, .16, helmMat); // aba p/ tras
    if (skinKind === 'swat' || skinKind === 'policial')
      part(torso, 0, .44, -.225, .2, .07, .02, accent);      // placa do peito
    part(torso, -.24, .18, -.2, .07, .16, .05, vest);        // coldre/bolsos laterais
    part(torso, .24, .18, -.2, .07, .16, .05, vest);
  }
  part(headG, 0, .08, -.14, .19, .06, .03, gunDark);         // óculos
  if (zombie) {
    // zumbi: sem capacete/oculos, olhos vermelhos, tiras de roupa rasgada,
    // bracos esticados para a frente (so corpo a corpo, sem rifle)
    helmet.visible = false;
    rifle.visible = false;
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2a1e });
    for (const ex of [-.05, .05]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(.018, 8, 6), eyeMat);
      eye.position.set(ex, .12, -.135); headG.add(eye);
    }
    for (let i = 0; i < 5; i++) {
      const strip = part(torso, -.16 + i * .08, .02 - (i % 2) * .05, -.16, .055, .2, .02, uniform);
      strip.rotation.z = (i - 2) * .14;
    }
    headG.rotation.z = .22; // cabeca tombada
    armR.rotation.x = -1.25; armL.rotation.x = -1.35;
  }
  const procParts = [...root.children];
  const nameSp = nameSprite(name, team, zombie);
  root.add(nameSp);
  // sombra de contato macia: ancora o soldado no chão mesmo longe do sol
  const blob = new THREE.Mesh(new THREE.CircleGeometry(.58, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .34, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = .045;
  root.add(blob);
  const ring = new THREE.Mesh(new THREE.RingGeometry(.42, .52, 24),
    new THREE.MeshBasicMaterial({ color: team === 'alpha' ? 0x42a5f5 : 0xff9800, transparent: true, opacity: .75, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .03;
  root.add(ring);
  return { root, legs, torso, armR, armL, headG, rifle, zombie, procParts, team, skin: skinKind || 'camo', nameSp, ring, phase: Math.random() * 6, mixer: null, actions: null, currentAction: null, attached: false, staticWrap: null, fallT: 0 };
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
function polishModel(obj, env = .5) {
  obj.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m.map) m.map.anisotropy = MAX_ANISO;
      if ('envMapIntensity' in m) m.envMapIntensity = env;
      if ('roughness' in m && m.roughness < .28) m.roughness = .28;
    }
  });
}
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
    polishModel(raw, .45);
    const wrap = normalizeModel(raw, pl.h);
    if (wrap.userData.size.x > 0) wrap.scale.x = pl.w / wrap.userData.size.x; // largura = collider
    wrap.position.set(pl.x, pl.baseY, pl.z);
    wrap.rotation.y = pl.ry;
    mapGroups.praca.add(wrap);
    pl.obj.visible = false;
  }
}
function applyViewGunModels() {
  // A M4 em 1ª pessoa é a procedural detalhada (receptores, trilhos,
  // guarda-mão furado, miras alinhadas, braços) — o GLB livre genérico
  // não a substitui mais. AWP/Desert Eagle seguem com os modelos livres.
  const conf = { awp: ['sniper', 1.18], deagle: ['pistol', .42] };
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
    polishModel(raw, 1.05);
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
  // opções genéricas clima rua/favela (sem personagem de jogo nenhum):
  // variantes próprias dos modelos livres + acessórios desenhados no código
  morador:    { model: 'ww2', tint: 0xf2c184, gear: 'morador' },
  motoqueiro: { model: 'specops', tint: 0xd8b8a8, gear: 'motoqueiro' },
  policial:   { model: 'ww2', tint: 0xa9c6e8, gear: 'policial' },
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
  polishModel(rifleRaw, .9);
  const rifleWrap = new THREE.Group();
  rifleWrap.add(rifleRaw);
  rifleWrap.rotation.y = Math.PI / 2;
  rifleWrap.rotation.x = .12;
  rifleWrap.position.set(.14, y, -.34);
  soldier.root.add(rifleWrap);
  soldier.rifleWrap = rifleWrap;
}
function attachSoldierModel(soldier) {
  if (soldier.attached || soldier.zombie) return; // zumbi e procedural proprio
  const conf = SKIN_CONF[soldier.skin] || SKIN_CONF.camo;
  // fallback: se o modelo escolhido não carregou, usa o SWAT; se nem ele, procedural
  const kind = modelTemplates[conf.model] ? conf.model : (modelTemplates.swat ? 'swat' : null);
  if (!kind) return;
  const raw = cloneModel(kind);
  if (!raw) return;
  polishModel(raw, .5);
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
    if (conf.gear) {
      // acessórios genéricos próprios (boné, capacete de moto, quepe)
      const gearMats = {
        morador: stdMat({ color: 0xc2185b, roughness: .85 }, 0, .3),
        motoqueiro: stdMat({ color: 0x22262c, roughness: .28, metalness: .35 }, 0, .9),
        policial: stdMat({ color: 0x1d3a63, roughness: .8 }, 0, .35),
      };
      const gm = gearMats[conf.gear];
      if (conf.gear === 'morador') {
        // boné virado para trás + óculos escuros
        const cap = new THREE.Mesh(new THREE.SphereGeometry(.155, 14, 9, 0, Math.PI * 2, 0, Math.PI * .52), gm);
        cap.position.y = 1.76; wrap.add(cap);
        const brim = new THREE.Mesh(new THREE.BoxGeometry(.19, .025, .17), gm);
        brim.position.set(0, 1.74, -.2); brim.rotation.x = -.16; wrap.add(brim);
        const shades = new THREE.Mesh(new THREE.BoxGeometry(.21, .055, .03),
          stdMat({ color: 0x11151a, roughness: .25, metalness: .4 }, 0, .9));
        shades.position.set(0, 1.68, .15); wrap.add(shades);
        // faixa colorida no braço (camiseta de rua)
        const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(.095, .1, .16, 12),
          stdMat({ color: 0xf9a825, roughness: .9 }, 0, .3));
        sleeve.position.set(.34, 1.38, 0); wrap.add(sleeve);
      } else if (conf.gear === 'motoqueiro') {
        // capacete fechado com viseira escura e faixa refletiva
        const helmet = new THREE.Mesh(new THREE.SphereGeometry(.185, 18, 14), gm);
        helmet.position.y = 1.7; helmet.scale.set(.94, 1.05, 1.04); wrap.add(helmet);
        const visor = new THREE.Mesh(new THREE.SphereGeometry(.172, 18, 10, -Math.PI * .42, Math.PI * .84, Math.PI * .3, Math.PI * .3),
          stdMat({ color: 0x0d141c, roughness: .12, metalness: .5 }, 0, 1.2));
        visor.position.y = 1.71; visor.rotation.y = Math.PI / 2; wrap.add(visor);
        const stripe = new THREE.Mesh(new THREE.TorusGeometry(.182, .02, 6, 24),
          stdMat({ color: 0xff7043, roughness: .5, emissive: 0xff5722, emissiveIntensity: .35 }, 0, .5));
        stripe.rotation.x = Math.PI / 2; stripe.position.y = 1.62; wrap.add(stripe);
      } else if (conf.gear === 'policial') {
        // quepe azul genérico (sem brasão de corporação real) + distintivo dourado simples
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(.15, .16, .1, 16), gm);
        cap.position.y = 1.82; wrap.add(cap);
        const brim = new THREE.Mesh(new THREE.BoxGeometry(.2, .025, .15),
          stdMat({ color: 0x14181e, roughness: .35, metalness: .3 }, 0, .7));
        brim.position.set(0, 1.78, .18); brim.rotation.x = .14; wrap.add(brim);
        const badge = new THREE.Mesh(new THREE.CircleGeometry(.045, 16),
          stdMat({ color: 0xd8a928, roughness: .3, metalness: .85, emissive: 0x6d4c00, emissiveIntensity: .3 }, 0, 1));
        badge.position.set(-.13, 1.42, .205); wrap.add(badge);
        const belt = new THREE.Mesh(new THREE.CylinderGeometry(.235, .245, .09, 16),
          stdMat({ color: 0x1c2129, roughness: .6 }, 0, .4));
        belt.position.y = 1.02; belt.scale.z = .78; wrap.add(belt);
      }
    }
    soldier.root.add(wrap);
    soldier.staticWrap = wrap;
    attachRifleToSoldier(soldier, 1.08);
  }
  for (const part of soldier.procParts) part.visible = false;
  soldier.attached = true;
}
function loadModels() {
  if (!THREE.GLTFLoader) { LoadScreen.bootReady(); return; }
  const loader = new THREE.GLTFLoader();
  const entries = Object.entries(MODEL_FILES);
  let doneModels = 0;
  LoadScreen.bootModels(0, entries.length);
  const jobs = entries.map(([kind, url]) =>
    loader.loadAsync(url)
      .then((g) => { modelTemplates[kind] = { scene: g.scene, animations: g.animations || [] }; })
      .catch((e) => console.warn('Modelo não carregou (fallback procedural):', kind, e && e.message))
      .finally(() => LoadScreen.bootModels(++doneModels, entries.length)));
  Promise.allSettled(jobs).then(() => {
    LoadScreen.bootReady();
    try { applyPropModels(); } catch (e) { console.warn('props GLB', e); }
    try { applyViewGunModels(); } catch (e) { console.warn('arma GLB', e); }
    for (const r of remotes.values()) { try { attachSoldierModel(r.soldier); } catch (e) { console.warn('soldado GLB', e); } }
    console.log('Modelos GLB carregados:', Object.keys(modelTemplates).join(', '));
  });
}
loadModels();

/* Skins da M4 desbloqueaveis por nivel (cores/materiais procedurais
 * proprios, sem copiar skin de outro jogo). Aplica trocando o material
 * das pecas da M4 em 1a pessoa (maos/braco ficam intactos) e tingindo
 * o rifle dos outros jogadores pelo roster (wskin). */
const WEAPON_SKIN_CONF = {
  padrao:  { level: 1, label: 'Padrão' },
  deserto: { level: 2, label: 'Deserto', color: 0xc9a86a, emissive: 0x2a1c08, emissiveIntensity: .35, roughness: .72, metalness: .25 },
  neon:    { level: 3, label: 'Neon', color: 0x14333d, emissive: 0x00b8d4, emissiveIntensity: .85, roughness: .3, metalness: .55 },
  ouro:    { level: 5, label: 'Ouro', color: 0xd9a821, emissive: 0x4a2f00, emissiveIntensity: .4, roughness: .22, metalness: .95 },
  lava:    { level: 7, label: 'Lava', color: 0x2b1410, emissive: 0xd63c00, emissiveIntensity: 1.05, roughness: .5, metalness: .4 },
};
const _wskinMatCache = new Map();
const _wskinTexCache = new Map();
/* Desenho procedural proprio por skin (sem copiar skin de outro jogo):
 * deserto = camuflagem areia; neon = circuito ciano; ouro = escovado;
 * lava = basalto rachado com brilho nas fendas. */
function wskinTexture(skinKind) {
  let t = _wskinTexCache.get(skinKind);
  if (t) return t;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  if (skinKind === 'deserto') {
    g.fillStyle = '#c9a86a'; g.fillRect(0, 0, 256, 256);
    const cols = ['#a9834e', '#e0c188', '#8a6a38', '#b8945c'];
    for (let i = 0; i < 90; i++) {
      g.fillStyle = cols[i % cols.length];
      g.beginPath();
      g.ellipse(Math.random() * 256, Math.random() * 256, 14 + Math.random() * 38, 8 + Math.random() * 20, Math.random() * 3, 0, 7);
      g.fill();
    }
    grainOver(g, 256, 256, 2600, .14);
  } else if (skinKind === 'neon') {
    g.fillStyle = '#0d2129'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(0,229,255,.95)'; g.lineWidth = 3;
    for (let i = 0; i < 16; i++) {
      let x = Math.random() * 256, y = Math.random() * 256;
      g.beginPath(); g.moveTo(x, y);
      for (let sIdx = 0; sIdx < 4; sIdx++) {
        if (Math.random() < .5) x += (Math.random() - .5) * 130; else y += (Math.random() - .5) * 130;
        g.lineTo(x, y);
      }
      g.stroke();
      g.fillStyle = '#b2f4ff';
      g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill();
    }
    grainOver(g, 256, 256, 900, .08);
  } else if (skinKind === 'ouro') {
    const grad = g.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, '#f4d35e'); grad.addColorStop(.5, '#c99612'); grad.addColorStop(1, '#ffe082');
    g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 220; i++) { // escovado
      g.strokeStyle = `rgba(${Math.random() < .5 ? '255,240,180' : '140,95,10'},${.12 + Math.random() * .25})`;
      g.lineWidth = 1;
      const y = Math.random() * 256;
      g.beginPath(); g.moveTo(0, y); g.lineTo(256, y + (Math.random() - .5) * 14); g.stroke();
    }
    g.strokeStyle = 'rgba(120,80,8,.55)'; g.lineWidth = 2;
    for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(i * 40, 0); g.lineTo(i * 40 + 60, 256); g.stroke(); }
  } else { // lava
    g.fillStyle = '#1d100c'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(${40 + Math.random() * 30},${24 + Math.random() * 16},18,.8)`;
      g.beginPath();
      g.ellipse(Math.random() * 256, Math.random() * 256, 16 + Math.random() * 34, 10 + Math.random() * 22, Math.random() * 3, 0, 7);
      g.fill();
    }
    for (let i = 0; i < 26; i++) { // fendas acesas
      let x = Math.random() * 256, y = Math.random() * 256;
      g.strokeStyle = 'rgba(255,92,0,.95)'; g.lineWidth = 2.6;
      g.shadowColor = 'rgba(255,110,0,.9)'; g.shadowBlur = 7;
      g.beginPath(); g.moveTo(x, y);
      for (let sIdx = 0; sIdx < 5; sIdx++) { x += (Math.random() - .5) * 74; y += (Math.random() - .5) * 74; g.lineTo(x, y); }
      g.stroke();
    }
    g.shadowBlur = 0;
  }
  t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = MAX_ANISO;
  _wskinTexCache.set(skinKind, t);
  return t;
}
function wskinMaterial(orig, skinKind) {
  const conf = WEAPON_SKIN_CONF[skinKind];
  if (!conf || skinKind === 'padrao') return orig;
  const key = skinKind + '|' + orig.uuid;
  let m = _wskinMatCache.get(key);
  if (!m) {
    m = orig.clone();
    const tex = wskinTexture(skinKind);
    m.map = tex;
    if (m.color) m.color.setHex(0xffffff);
    if ('emissive' in m) {
      m.emissive.setHex(conf.emissive);
      m.emissiveMap = tex; // neon/lava brilham no desenho, nao na peca toda
      m.emissiveIntensity = conf.emissiveIntensity;
    }
    if ('roughness' in m) m.roughness = conf.roughness;
    if ('metalness' in m) m.metalness = conf.metalness;
    m.bumpMap = tex; m.bumpScale = .18;
    m.envMapIntensity = 1.15;
    _wskinMatCache.set(key, m);
  }
  return m;
}
function applyWeaponSkin(skinKind) {
  for (const vg of Object.values(viewGuns)) vg.group.traverse((o) => {
    if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
    let n = o, isHand = false;
    while (n) { if (n.name === 'hand') { isHand = true; break; } n = n.parent; }
    if (isHand || o === vg.flash || o === vg.flash2) return;
    if (!o.userData.origMat) o.userData.origMat = o.material;
    // vidro/ponto do red dot e marcacoes ficam como estao
    if (o.material.transparent || o.material.map === undefined && o.material.isMeshBasicMaterial) return;
    o.material = wskinMaterial(o.userData.origMat, skinKind);
  });
}
function applyRemoteWeaponSkin(soldier, skinKind) {
  const wrap = soldier.rifleWrap || soldier.rifle;
  if (!wrap) return;
  wrap.traverse((o) => {
    if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
    if (!o.userData.origMat) o.userData.origMat = o.material;
    o.material = wskinMaterial(o.userData.origMat, skinKind || 'padrao');
  });
}

/* ================= Estado do jogador / armas ================= */
const WEAPONS = {
  m4:     { label: 'M4A1 · AUTOMÁTICO', mag: 30, reserve: Infinity, dmg: 26, headMul: 2.4, rpm: 640, auto: true,  reload: 2.1, spread: .012, kick: .011 },
  awp:    { label: 'AWP · FERROLHO',    mag: 5,  reserve: Infinity, dmg: 108, headMul: 1.6, rpm: 42,  auto: false, reload: 3.1, spread: .0006, kick: .05 },
  deagle: { label: 'DESERT EAGLE',      mag: 7,  reserve: Infinity, dmg: 52, headMul: 2.2, rpm: 220, auto: false, reload: 1.6, spread: .006, kick: .03 },
  faca:   { label: 'FACA TÁTICA · CORPO A CORPO', mag: 1, reserve: Infinity, dmg: 58, headMul: 1.5, rpm: 110, auto: false, reload: 0, spread: 0, kick: .02 },
};
const player = {
  skin: 'camo', map: 'praca', mode: 'tdm', wskin: 'padrao',
  grenades: { he: 1, smoke: 1, flash: 1 }, wave: 0, zombiesLeft: 0,
  joined: false, id: null, team: 'alpha', name: 'Jogador', room: 'GERAL',
  pos: new THREE.Vector3(0, 0, 48), velY: 0, onGround: true,
  yaw: 0, pitch: 0, hp: 100, armor: 100, alive: true,
  money: 800, nades: 1, kills: 0, round: 1,
  primary: 'm4', secondary: null, current: 'm4',
  ammo: { m4: { mag: 30, res: Infinity }, awp: { mag: 5, res: Infinity }, deagle: { mag: 7, res: Infinity }, faca: { mag: 1, res: Infinity } }, // reserva infinita: nunca fica indefeso
  reloadingUntil: 0, reloadStart: 0, lastShot: 0, firing: false, aiming: false,
  bobPhase: 0, recoil: 0, stepAcc: 0,
  drawStart: 0, drawUntil: 0, shotCount: 0,
  swayX: 0, swayY: 0, lastYaw: null, lastPitch: null,
  velX: 0, velZ: 0, crouch: false, eyeH: 1.62,
  jumpBufAt: 0, lastGroundAt: 0, spreadHeat: 0, speedNow: 0,
};
const remotes = new Map(); // id -> {data, soldier, tx,ty,tz,tyaw}
let score = { alpha: 0, bravo: 0 };
let matchEndsAt = Date.now() + 5 * 60 * 1000;
let humansOnline = 1;
let snapPlayers = []; // jogadores decodificados (roster + snapshot enxuto)
const roster = new Map(); // id -> {name, team, bot, skin, account}
const WEAPON_BY_CODE = ['m4', 'awp', 'deagle', 'faca'];
function applyRoster(list) {
  roster.clear();
  for (const r of list || []) roster.set(r.id, r);
}
function decodeSnap(m) {
  // snapshot enxuto: p = [id,x,y,z,yaw,pitch,hp,armor,alive,moving,kills,deaths,ping,arma,protegido]
  return (m.p || []).map(a => {
    const r = roster.get(a[0]) || {};
    return {
      id: a[0], name: r.name || 'Jogador', team: r.team || 'alpha',
      bot: !!r.bot, skin: r.skin || 'camo', account: !!r.account,
      wskin: r.wskin || 'padrao', zombie: !!r.zombie, level: r.level || 0,
      x: a[1], y: a[2], z: a[3], yaw: a[4], pitch: a[5],
      hp: a[6], armor: a[7], alive: !!a[8], moving: a[9],
      kills: a[10], deaths: a[11], ping: a[12] < 0 ? null : a[12],
      weapon: WEAPON_BY_CODE[a[13]] || 'm4', prot: !!a[14],
    };
  });
}
let myPing = null;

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
  $('ammoMag').textContent = player.current === 'faca' ? '—' : a.mag;
  $('ammoRes').textContent = player.current === 'faca' ? 'corpo a corpo' : '/ ∞';
  const lowAmmo = a.mag <= Math.ceil(WEAPONS[player.current].mag * .25);
  $('ammoMag').style.color = lowAmmo ? '#ff5252' : '';
  $('reloadHint').textContent = player.current === 'faca' ? 'Clique p/ golpear · tecla 1 volta p/ arma'
    : a.mag === 0 ? 'Recarregando… reserva infinita'
    : lowAmmo ? (isTouch ? 'Munição baixa — toque em recarregar' : 'Munição baixa — tecla R recarrega')
    : (isTouch ? 'Botão de recarga · reserva infinita' : 'Tecla R · Recarregar · reserva infinita');
  $('weaponName').textContent = WEAPONS[player.current].label;
  $('money').textContent = '$' + player.money;
  $('nades').textContent = player.grenades.he;
  $('smokes').textContent = player.grenades.smoke;
  $('flashes').textContent = player.grenades.flash;
  $('scoreAlpha').textContent = String(score.alpha).padStart(2, '0');
  $('scoreBravo').textContent = String(score.bravo).padStart(2, '0');
  $('roundChip').textContent = player.mode === 'zombie'
    ? 'Onda ' + Math.max(player.wave, 1) + '/10 · ' + player.zombiesLeft + ' zumbis'
    : 'Rodada ' + player.round;
  const totalScore = score.alpha + score.bravo;
  $('scoreProgFill').style.width = (totalScore ? (score.alpha / totalScore) * 100 : 50) + '%';
  $('roomChip').textContent = 'Sala ' + player.room + ' · ' + humansOnline + ' online';
  $('lowHp').classList.toggle('hidden', !(player.joined && player.alive && player.hp <= 30));
  $('hpBar').style.background = player.hp <= 30 ? '#ff5252' : '';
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
  if (kind !== player.primary && kind !== player.secondary && kind !== 'faca') return;
  player.current = kind;
  player.reloadingUntil = 0;
  for (const k in viewGuns) viewGuns[k].group.visible = k === kind;
  startDraw(kind === 'awp' ? 460 : 300); // troca de arma mais ágil
  AudioSys.burst({ dur: .06, freq: 2400, gain: .22 });
  updateHUD();
}

/* ================= Rede (WebSocket + reconexão) ================= */
let ws = null, wsOpen = false, reconnectTimer = null, wantJoin = false, inLobby = false;
function wsUrl() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return proto + '//' + location.host;
}
function connect() {
  ws = new WebSocket(wsUrl());
  const mine = ws;
  ws.onopen = () => {
    wsOpen = true;
    setConn(true);
    if (wantJoin) { LoadScreen.matchStage(46, 'Conectado. Entrando na sala...'); sendJoin(); }
    else if (inLobby) requestRooms();
  };
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    handleMsg(m);
  };
  ws.onclose = () => {
    if (ws !== mine) return; // conexão antiga (ex.: saiu p/ o lobby)
    wsOpen = false;
    setConn(false);
    if (wantJoin && !player.joined) LoadScreen.matchConnLost();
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
  LoadScreen.matchStage(58, 'Entrando na sala ' + player.room + '...');
  send({ t: 'join', name: player.name, room: player.room, skin: player.skin, map: player.map, mode: player.mode, wskin: player.wskin, token: ACCOUNT.token || undefined });
}
function joinGame(room) {
  AudioSys.unlock();
  player.name = ACCOUNT.username || ($('nick').value || '').trim() || 'Jogador' + Math.floor(100 + Math.random() * 900);
  player.room = (room || $('roomCode').value || 'GERAL').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16) || 'GERAL';
  try { localStorage.setItem('sp-nick', player.name); } catch (e) {}
  history.replaceState(null, '', '#sala=' + player.room + '&mapa=' + player.map + (player.mode === 'zombie' ? '&modo=zumbi' : ''));
  wantJoin = true;
  LoadScreen.showMatch();
  $('menuStatus').textContent = 'Entrando na sala ' + player.room + '…';
  if (!ws || ws.readyState > 1) connect();
  else if (wsOpen) sendJoin();
}
function handleMsg(m) {
  if (m.t === 'welcome') {
    player.id = m.id; player.team = m.team; player.room = m.room;
    player.mode = m.mode === 'zombie' ? 'zombie' : 'tdm';
    if (m.wskin) player.wskin = m.wskin;
    if (m.skin) player.skin = m.skin;
    applyWeaponSkin(player.wskin);
    if (m.loadout) {
      player.primary = m.loadout.primary === 'awp' ? 'awp' : 'm4';
      player.secondary = m.loadout.secondary === 'deagle' ? 'deagle' : null;
      player.current = player.primary;
      for (const k in viewGuns) viewGuns[k].group.visible = k === player.current;
    }
    if (m.profile) { ACCOUNT.profile = m.profile; paintAccount(); syncFromProfile(); }
    applyRoster(m.roster);
    inLobby = false;
    if (m.name) player.name = m.name;
    setMap(m.map);
    paintModeHud();
    for (const sm of m.smokes || []) spawnSmokeFx(sm.x, sm.z, sm.left || 12);
    if (player.mode === 'zombie')
      waveBanner(m.zombie && m.zombie.wave > 0 ? 'ONDA ' + m.zombie.wave : 'PREPARE-SE…');
    player.pos.set(m.x, 0, m.z); player.yaw = m.yaw; player.pitch = 0;
    player.hp = 100; player.armor = 100; player.alive = true;
    score = m.score; matchEndsAt = m.endsAt; humansOnline = m.humans;
    player.joined = true;
    LoadScreen.matchWelcome(m.map, player.mode);
    startDraw(650);
    $('menu').classList.add('hidden');
    $('authGate').classList.add('hidden');
    $('hud').classList.remove('hidden');
    if (isTouch) $('touchUI').classList.remove('hidden');
    centerMsg(player.mode === 'zombie' ? 'Sobreviva às 10 ondas com sua equipe!' : 'Você é do time ' + (player.team === 'alpha' ? 'ALPHA' : 'BRAVO'));
    toast('Sala ' + player.room + ' · toque em Convite pra chamar os amigos');
    updateHUD();
  } else if (m.t === 'roster') {
    applyRoster(m.players);
  } else if (m.t === 'rooms') {
    renderRooms(m.rooms || []);
  } else if (m.t === 'error') {
    wantJoin = false;
    LoadScreen.hide();
    $('menuStatus').textContent = m.error || 'Não deu para entrar.';
    toast(m.error || 'Não deu para entrar.');
    enterLobby();
  } else if (m.t === 'hitok') {
    // confirmação do servidor: hitmarker forte; vermelho maior no abate
    const hm = $('hitmarker');
    hm.style.opacity = 1;
    hm.style.color = m.killed ? '#ff1744' : (m.headshot ? '#ff5252' : '#ffffff');
    hm.style.fontSize = m.killed ? '34px' : '22px';
    clearTimeout(tryShoot._hm);
    tryShoot._hm = setTimeout(() => { hm.style.opacity = 0; hm.style.fontSize = '22px'; }, m.killed ? 320 : 140);
    if (m.killed) AudioSys.hit(true);
  } else if (m.t === 'snap') {
    LoadScreen.matchFirstSnap();
    snapPlayers = decodeSnap(m);
    if (!$('scoreboard').classList.contains('hidden')) renderScoreboard();
    score = { alpha: m.s[0], bravo: m.s[1] }; matchEndsAt = m.e; humansOnline = m.h;
    if (m.z) { player.wave = m.z[0]; player.zombiesLeft = m.z[1]; paintModeHud(); }
    const seen = new Set();
    for (const p of snapPlayers) {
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
        applyRemoteWeaponSkin(soldier, p.wskin);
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
      const prize = m.zombie ? (m.headshot ? 200 : 150) : (m.headshot ? 400 : 300);
      player.money += prize;
      centerMsg((m.zombie ? 'Zumbi abatido!' : m.headshot ? 'HEADSHOT!' : 'Abate!') + ' +$' + prize, 1400);
      updateHUD();
    }
    if (m.victimId === player.id) {
      player.alive = false; player.hp = 0;
      centerMsg(player.mode === 'zombie' ? 'Você caiu! Volta em 5s se a equipe aguentar…' : 'Você morreu — renascendo…', 2800);
      AudioSys.hurt();
      updateHUD();
    }
  } else if (m.t === 'hurt') {
    player.hp = m.hp; player.armor = m.armor;
    $('dmgVin').style.opacity = 1;
    setTimeout(() => { $('dmgVin').style.opacity = 0; }, 160);
    if (typeof m.x === 'number') {
      // seta vermelha apontando de onde veio o tiro
      const ang = Math.atan2(-(m.x - player.pos.x), -(m.z - player.pos.z));
      let rel = ang - player.yaw;
      const dd = $('dmgDir');
      dd.classList.remove('hidden');
      dd.style.opacity = 1;
      dd.style.transform = 'rotate(' + (-rel) + 'rad)';
      clearTimeout(handleMsg._dd);
      handleMsg._dd = setTimeout(() => { dd.style.opacity = 0; }, 700);
    }
    AudioSys.hurt();
    updateHUD();
  } else if (m.t === 'respawn') {
    player.pos.set(m.x, 0, m.z); player.yaw = m.yaw; player.pitch = 0;
    player.hp = 100; player.armor = 100; player.alive = true;
    for (const k in player.ammo) player.ammo[k].mag = WEAPONS[k].mag; // renasce com carregador cheio
    startDraw(650);
    centerMsg('De volta à luta! Proteção breve ativa', 1400);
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
    const d = Math.hypot(m.x - player.pos.x, m.z - player.pos.z);
    if (m.kind === 'smoke') {
      spawnSmokeFx(m.x, m.z, 12);
      AudioSys.burst({ dur: .8, freq: 900, slideTo: 300, type: 'lowpass', gain: .3 });
    } else if (m.kind === 'flash') {
      flashFxAt(m.x, m.z);
      AudioSys.tone({ freq: 3200, slideTo: 1800, dur: .35, gain: .22, type: 'triangle' });
    } else {
      explodeFx(m.x, m.z);
      AudioSys.explosion(d);
    }
  } else if (m.t === 'flash') {
    // o servidor decidiu: voce estava olhando para o estouro
    const fx = $('flashFx');
    fx.classList.remove('hidden');
    fx.style.transition = 'none'; fx.style.opacity = .96;
    requestAnimationFrame(() => {
      fx.style.transition = 'opacity ' + Math.max(m.dur || 1200, 300) + 'ms ease-out';
      fx.style.opacity = 0;
    });
    AudioSys.tone({ freq: 2400, slideTo: 900, dur: .6, gain: .18, type: 'sine' });
  } else if (m.t === 'chat') {
    addChatMsg(m);
  } else if (m.t === 'chaterr') {
    toast(m.error || 'Calma no chat.');
  } else if (m.t === 'melee') {
    const d = Math.hypot(m.x - player.pos.x, m.z - player.pos.z);
    if (d < 16) AudioSys.burst({ dur: .22, freq: 420, slideTo: 140, type: 'lowpass', gain: .3 });
  } else if (m.t === 'wave') {
    player.wave = m.wave; score = m.score || score;
    waveBanner('ONDA ' + m.wave + ' / ' + m.totalWaves);
    centerMsg(m.count + ' zumbis vindo!', 2400);
    AudioSys.tone({ freq: 196, slideTo: 98, dur: .7, gain: .3, type: 'triangle' });
    paintModeHud(); updateHUD();
  } else if (m.t === 'waveclear') {
    waveBanner('ONDA ' + m.wave + ' LIMPA!');
    centerMsg('Próxima onda em ' + m.nextIn + 's — loja aberta (B), equipe recuperou vida', 4200);
    player.money += 400;
    AudioSys.buy();
    paintModeHud(); updateHUD();
  } else if (m.t === 'zombieover') {
    waveBanner(m.win ? 'VITÓRIA!' : 'A EQUIPE CAIU');
    centerMsg(m.win
      ? 'Vocês sobreviveram às ' + m.totalWaves + ' ondas · ' + m.kills + ' zumbis abatidos'
      : 'Vocês caíram na onda ' + m.wave + ' · ' + m.kills + ' zumbis abatidos', 7000);
    if (m.win) AudioSys.buy();
    paintModeHud(); updateHUD();
  } else if (m.t === 'xp') {
    if (m.profile) {
      ACCOUNT.profile = m.profile;
      paintAccount(); syncFromProfile();
      if (m.profile.gainedCoins) toast('+' + m.profile.gainedCoins + ' moedas Strike · saldo ' + m.profile.coins);
      if (m.profile.leveledUp)
        centerMsg('NÍVEL ' + m.profile.level + '! Nova skin pode ter desbloqueado no lobby', 3600);
    }
  } else if (m.t === 'join') {
    if (m.name !== player.name) toast(m.name + ' entrou na sala (' + m.humans + ' online)');
    humansOnline = m.humans; updateHUD();
  } else if (m.t === 'leave') {
    toast(m.name + ' saiu da sala');
    humansOnline = m.humans; updateHUD();
  } else if (m.t === 'pong') {
    if (m.ts) myPing = Math.max(1, Math.round(performance.now() - m.ts));
  } else if (m.t === 'round') {
    score = m.score; matchEndsAt = m.endsAt; player.round++;
    centerMsg(player.mode === 'zombie' ? 'Nova tentativa: onda 1 vindo!' : 'Nova partida! Placar zerado', 2600);
    paintModeHud();
    updateHUD();
  }
}
function paintModeHud() {
  const zombie = player.mode === 'zombie';
  $('teamAlphaName').textContent = zombie ? 'EQUIPE' : 'ALPHA';
  $('teamBravoName').textContent = zombie ? 'ONDA' : 'BRAVO';
  $('sbAlphaName').textContent = zombie ? 'EQUIPE' : 'ALPHA';
  $('sbBravoName').textContent = zombie ? 'ZUMBIS' : 'BRAVO';
  $('roundChip').textContent = zombie
    ? 'Onda ' + Math.max(player.wave, 1) + '/10 · ' + player.zombiesLeft + ' zumbis'
    : 'Rodada ' + player.round;
  const obj = $('objective');
  if (obj && zombie) obj.innerHTML = 'Objetivo: sobreviver às ondas com a equipe';
  else if (obj) obj.innerHTML = MAP_INFO[currentMap].objective;
}
function waveBanner(text) {
  const el = $('waveBanner');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(waveBanner._h);
  waveBanner._h = setTimeout(() => el.classList.add('hidden'), 3200);
}
/* Chat da partida + comandos rapidos (anti-spam tambem no servidor) */
let chatOpen = false;
function addChatMsg(m) {
  const box = $('chatMsgs');
  const div = document.createElement('div');
  if (m.quick) div.className = 'quickMsg';
  div.innerHTML = '<span class="' + (m.team === 'alpha' ? 'a' : 'b') + '">' +
    escHtml(m.name) + ':</span> ' + escHtml(m.text);
  box.appendChild(div);
  while (box.children.length > 6) box.firstChild.remove();
  setTimeout(() => div.remove(), 9000);
}
function setChatOpen(open) {
  chatOpen = open;
  $('chatBox').classList.toggle('open', open);
  $('chatForm').classList.toggle('hidden', !open);
  if (open) {
    player.firing = false;
    if (pointerLocked) document.exitPointerLock();
    setTimeout(() => $('chatInput').focus(), 30);
  } else {
    $('chatInput').blur();
    if (player.joined && !isTouch && $('shop').classList.contains('hidden') &&
        $('pause').classList.contains('hidden'))
      (canvas.requestPointerLock && canvas.requestPointerLock() || Promise.resolve()).catch(() => {});
  }
}
function sendChat() {
  const input = $('chatInput');
  const text = input.value.trim().slice(0, 120);
  input.value = '';
  if (text) send({ t: 'chat', text });
  setChatOpen(false);
}
function addFeed(m) {
  const feed = $('feed');
  const div = document.createElement('div');
  const kc = m.killerTeam === 'alpha' ? 'a' : 'b';
  const vc = m.victimTeam === 'alpha' ? 'a' : 'b';
  div.innerHTML = `<span class="${kc}">${escHtml(m.killer)}</span> <svg class="ic feedIc${m.headshot ? ' hs' : ''}" aria-hidden="true"><use href="#i-${m.zombie ? 'skull' : m.headshot ? 'target' : 'rifle'}"/></svg> <span class="${vc}">${escHtml(m.victim)}</span>`;
  feed.prepend(div);
  while (feed.children.length > 5) feed.lastChild.remove();
  setTimeout(() => div.remove(), 5200);
}
/* Conta do jogador: sessão salva no aparelho (token, nunca a senha) */
const ACCOUNT = { username: null, token: null, profile: null };
try {
  ACCOUNT.token = localStorage.getItem('sp-token') || null;
  ACCOUNT.username = localStorage.getItem('sp-account') || null;
} catch (e) {}
function paintAccount() {
  const logged = !!ACCOUNT.username;
  $('accountLogged').classList.toggle('hidden', !logged);
  $('accountForm').classList.toggle('hidden', logged);
  $('accountName').textContent = ACCOUNT.username || '';
  $('accountBtnLabel').textContent = logged ? ACCOUNT.username : 'Conta / Entrar';
  const nick = $('nick');
  nick.disabled = logged;
  nick.value = logged ? ACCOUNT.username : (nick.value === ACCOUNT.username ? '' : nick.value);
  nick.placeholder = logged ? ACCOUNT.username : 'Ex.: AlemaoTec';
  const cardNick = $('pcNick'), cardSub = $('pcSub');
  if (cardNick) cardNick.textContent = logged ? ACCOUNT.username : ((nick.value || '').trim() || 'Convidado');
  const prof = ACCOUNT.profile;
  if (cardSub) cardSub.textContent = logged
    ? (prof ? 'Nível ' + prof.level + ' · ' + prof.xp + ' XP · conta conectada'
            : 'Conta conectada · estatísticas salvas')
    : 'Convidado: joga tudo, sem progresso salvo';
  const xpWrap = $('xpBarWrap'), pcStats = $('pcStats');
  if (xpWrap) xpWrap.classList.toggle('hidden', !(logged && prof));
  if (logged && prof) {
    const span = Math.max(1, prof.xpNext - prof.xpLevelStart);
    $('xpBar').style.width = clamp((prof.xp - prof.xpLevelStart) / span * 100, 0, 100) + '%';
    if (pcStats) pcStats.textContent =
      prof.kills + ' abates · ' + prof.deaths + ' mortes · ' + prof.wins + ' vitórias · ' +
      prof.zombieKills + ' zumbis · próximo nível: ' + prof.xpNext + ' XP';
  } else if (pcStats) pcStats.textContent = 'Cria uma conta grátis p/ salvar nível e desbloquear skins.';
  paintCoins();
  const gateName = $('gateName');
  if (gateName) gateName.textContent = ACCOUNT.username || '';
  $('gateLogged').classList.toggle('hidden', !logged);
  $('gateForm').classList.toggle('hidden', logged);
}
async function accountRequest(pathName, payload) {
  const res = await fetch(pathName, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.error || 'Não deu certo. Tenta de novo.');
  return data;
}
async function doAccountAction(kind) {
  const username = $('accUser').value.trim();
  const password = $('accPass').value;
  const status = $('accountStatus');
  if (!username || !password) { status.textContent = 'Preenche usuário e senha.'; return; }
  status.textContent = kind === 'register' ? 'Criando conta…' : 'Entrando…';
  try {
    const data = await accountRequest(kind === 'register' ? '/api/register' : '/api/login', { username, password });
    ACCOUNT.username = data.username; ACCOUNT.token = data.token;
    ACCOUNT.profile = data.profile || null;
    try {
      localStorage.setItem('sp-token', data.token);
      localStorage.setItem('sp-account', data.username);
    } catch (e) {}
    $('accPass').value = '';
    status.textContent = (kind === 'register' ? 'Conta criada! Bom jogo, ' : 'Bem-vindo de volta, ') + data.username + (ACCOUNT.profile ? ' · Nível ' + ACCOUNT.profile.level : '') + '!';
    $('gateStatus').textContent = status.textContent;
    paintAccount(); syncFromProfile(); fetchRanking();
    $('account').classList.add('hidden');
    enterLobby();
    AudioSys.unlock(); AudioSys.buy();
  } catch (err) {
    status.textContent = err.message;
  }
}
async function doLogout() {
  try { await accountRequest('/api/logout', { token: ACCOUNT.token }); } catch (e) {}
  ACCOUNT.username = null; ACCOUNT.token = null; ACCOUNT.profile = null;
  try { localStorage.removeItem('sp-token'); localStorage.removeItem('sp-account'); } catch (e) {}
  if (!itemUnlocked('chars', player.skin)) player.skin = 'camo';
  player.wskin = 'padrao'; applyWeaponSkin('padrao');
  paintSkinPick(); paintWskinPick(); paintCoins();
  $('accountStatus').textContent = 'Você saiu. Dá pra jogar como visitante.';
  paintAccount();
}
/* valida a sessão salva ao abrir (sem travar o menu) */
if (ACCOUNT.token) {
  fetch('/api/me', { headers: { Authorization: 'Bearer ' + ACCOUNT.token } })
    .then((r) => r.json())
    .then((data) => {
      if (data.ok) { ACCOUNT.username = data.username; ACCOUNT.profile = data.profile || null; paintAccount(); syncFromProfile(); }
      else { ACCOUNT.username = null; ACCOUNT.token = null; ACCOUNT.profile = null; paintAccount(); paintWskinPick(); }
    })
    .catch(() => paintAccount());
}

/* envio de estado */
let _lastStateKey = '', _lastStateAt = 0;
setInterval(() => {
  if (!player.joined || !wsOpen) return;
  const st = {
    t: 'state',
    x: +player.pos.x.toFixed(2), y: +player.pos.y.toFixed(2), z: +player.pos.z.toFixed(2),
    yaw: +player.yaw.toFixed(3), pitch: +player.pitch.toFixed(3),
    moving: keys.moving ? 1 : 0, weapon: player.current, armor: Math.round(player.armor), ping: myPing,
  };
  const key = [st.x, st.y, st.z, st.yaw, st.pitch, st.moving, st.weapon, st.armor].join('|');
  const nowMs = performance.now();
  if (key === _lastStateKey && nowMs - _lastStateAt < 250) return; // parado: heartbeat leve
  _lastStateKey = key; _lastStateAt = nowMs;
  send(st);
}, 66);

setInterval(() => { if (player.joined && wsOpen) send({ t: 'ping', ts: performance.now() }); }, 2000);

/* Placar (TAB): kills/mortes/ping de todos, por time */
function escHtml(v) {
  return String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function renderScoreboard() {
  $('sbRoom').textContent = 'Sala ' + player.room + ' · ' + humansOnline + ' online';
  $('sbScoreAlpha').textContent = score.alpha;
  $('sbScoreBravo').textContent = score.bravo;
  for (const team of ['alpha', 'bravo']) {
    const rows = snapPlayers.filter((p) => p.team === team)
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    $('sb' + (team === 'alpha' ? 'Alpha' : 'Bravo')).innerHTML = rows.map((p) =>
      '<tr class="' + (p.id === player.id ? 'me' : '') + (p.alive ? '' : ' dead') + '">' +
      '<td>' + escHtml(p.name) +
      (p.bot ? '<span class="botTag">BOT</span>' : '') +
      (p.account ? '<span class="accTag">CONTA</span>' : '') + '</td>' +
      '<td>' + p.kills + '</td><td>' + p.deaths + '</td>' +
      '<td>' + (p.bot ? '—' : (p.id === player.id ? (myPing === null ? '—' : myPing) : (p.ping === null || p.ping === undefined ? '—' : p.ping))) + '</td></tr>'
    ).join('') || '<tr><td colspan="4">—</td></tr>';
  }
}
function showScoreboard(show) {
  $('scoreboard').classList.toggle('hidden', !show);
  if (show) renderScoreboard();
}
addEventListener('keydown', (e) => {
  if ((e.code === 'Tab' || e.key === 'Tab') && player.joined && !chatOpen) { e.preventDefault(); if (!e.repeat) showScoreboard(true); }
});
addEventListener('keyup', (e) => {
  if (e.code === 'Tab' || e.key === 'Tab') { e.preventDefault(); showScoreboard(false); }
});
addEventListener('blur', () => showScoreboard(false));

/* convite */
function inviteText() {
  const code = player.room || (($('roomCode').value || 'GERAL').toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'GERAL');
  const link = location.origin + location.pathname + '#sala=' + code + '&mapa=' + (player.joined ? currentMap : player.map) + (player.mode === 'zombie' ? '&modo=zumbi' : '');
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
const keys = { f: 0, b: 0, l: 0, r: 0, run: false, moving: false, crouch: false };
let pointerLocked = false;
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
  if (!pointerLocked && player.joined && !isTouch && !chatOpen &&
      $('shop').classList.contains('hidden') && $('help').classList.contains('hidden'))
    $('pause').classList.remove('hidden');
  else $('pause').classList.add('hidden');
});
canvas.addEventListener('click', () => {
  if (player.joined && !isTouch && !pointerLocked) canvas.requestPointerLock();
});
let mouseDX = 0, mouseDY = 0;
document.addEventListener('mousemove', (e) => {
  if (!pointerLocked || !player.joined) return;
  // acumula p/ aplicar suavizado no frame (sem tremida nem salto)
  mouseDX += clamp(e.movementX, -90, 90);
  mouseDY += clamp(e.movementY, -90, 90);
});
function applyMouseLook(dt) {
  if (!mouseDX && !mouseDY) return;
  const sens = .00205 * SETTINGS.mouseSens * (player.aiming ? .60 : 1); // mira fina no ADS
  // padrão SEM suavização: mira responde no mesmo frame (FPS de PC);
  // suavização é opção nas Configurações p/ quem prefere.
  const k = SETTINGS.mouseSmooth ? 1 - Math.exp(-dt * 30) : 1;
  player.yaw -= mouseDX * k * sens;
  player.pitch = clamp(player.pitch - mouseDY * k * sens, -1.45, 1.45);
  mouseDX *= 1 - k; mouseDY *= 1 - k;
  if (Math.abs(mouseDX) < .01) mouseDX = 0;
  if (Math.abs(mouseDY) < .01) mouseDY = 0;
}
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
  if (chatOpen) {
    if (k === 'Enter') { e.preventDefault(); sendChat(); }
    if (k === 'Escape') { e.preventDefault(); setChatOpen(false); }
    return; // digitando: nenhuma tecla move/atira
  }
  if (k === 'Enter' && player.joined) { e.preventDefault(); setChatOpen(true); return; }
  if (k === 'KeyW' || k === 'ArrowUp') keys.f = 1;
  if (k === 'KeyS' || k === 'ArrowDown') keys.b = 1;
  if (k === 'KeyA' || k === 'ArrowLeft') keys.l = 1;
  if (k === 'KeyD' || k === 'ArrowRight') keys.r = 1;
  if (k === 'ShiftLeft' || k === 'ShiftRight') keys.run = true;
  if (k === 'KeyC' || k === 'ControlLeft' || k === 'ControlRight') keys.crouch = true;
  if (!player.joined) return;
  if (k === 'Space') { e.preventDefault(); jump(); }
  if (k === 'KeyR') startReload();
  if (k === 'KeyB') toggleShop();
  if (k === 'KeyG') throwNade('he');
  if (k === 'KeyH') throwNade('smoke');
  if (k === 'KeyF') throwNade('flash');
  if (k === 'KeyM') toggleSound();
  if (k === 'Digit1') switchWeapon(player.primary);
  if (k === 'Digit2') switchWeapon(player.secondary);
  if (k === 'Digit3') switchWeapon('faca');
  if (k === 'KeyQ') switchWeapon(player.current === player.primary ? player.secondary : player.primary);
});
addEventListener('keyup', (e) => {
  const k = e.code;
  if (k === 'KeyW' || k === 'ArrowUp') keys.f = 0;
  if (k === 'KeyS' || k === 'ArrowDown') keys.b = 0;
  if (k === 'KeyA' || k === 'ArrowLeft') keys.l = 0;
  if (k === 'KeyD' || k === 'ArrowRight') keys.r = 0;
  if (k === 'ShiftLeft' || k === 'ShiftRight') keys.run = false;
  if (k === 'KeyC' || k === 'ControlLeft' || k === 'ControlRight') keys.crouch = false;
});
function jump() {
  if (!player.alive) return;
  player.jumpBufAt = performance.now(); // buffer: apertar um pouco antes de pousar ainda pula
  tryJump();
}
function tryJump() {
  const now = performance.now();
  const coyote = player.onGround || now - player.lastGroundAt < 120;
  if (!player.alive || !coyote || now - player.jumpBufAt > 160) return;
  player.jumpBufAt = 0;
  player.velY = 5.9; player.onGround = false;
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
    const dz = .10; // zona morta: polegar parado não anda sozinho
    joy.dx = Math.abs(dx) < dz ? 0 : dx; joy.dy = Math.abs(dy) < dz ? 0 : dy;
    knob.style.transform = `translate(calc(-50% + ${dx * 36}px), calc(-50% + ${dy * 36}px))`;
  }
  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (joy.active && t.identifier === joy.id) moveJoy(t);
      else if (lookTouch && t.identifier === lookTouch.id) {
        // multitouch: joystick, mira e tiro têm toques separados por identifier
        const ldx = t.clientX - lookTouch.x, ldy = t.clientY - lookTouch.y;
        // aceleração natural: arrasto lento = mira fina, rápido = vira de uma vez
        const lAcc = 1 + Math.min(.85, Math.hypot(ldx, ldy) / 34);
        const lSens = .0042 * SETTINGS.touchSens * lAcc * (player.aiming ? .62 : 1);
        player.yaw -= ldx * lSens;
        player.pitch = clamp(player.pitch - ldy * lSens, -1.45, 1.45);
        lookTouch.x = t.clientX; lookTouch.y = t.clientY;
        aimAssistTick();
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
      if (t.clientX > innerWidth * .42 && !lookTouch)
        lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
      else if (!joy.active && t.clientY > innerHeight * .32) {
        // joystick dinâmico: nasce onde o polegar encosta (metade esquerda)
        const bw = base.offsetWidth || 124;
        base.style.left = clamp(t.clientX - bw / 2, 6, innerWidth * .42 - bw) + 'px';
        base.style.top = clamp(t.clientY - bw / 2, innerHeight * .3, innerHeight - bw - 14) + 'px';
        base.style.bottom = 'auto';
        joy.active = true; joy.id = t.identifier;
        moveJoy(t);
      }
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
  hold('swapBtn', () => switchWeapon(player.current === player.primary ? (player.secondary || 'faca') : player.current === player.secondary ? 'faca' : player.primary));
  hold('nadeBtn', () => throwNade('he'));
  hold('smokeBtn', () => throwNade('smoke'));
  hold('flashBtn', () => throwNade('flash'));
  hold('crouchBtn', () => {
    keys.crouch = !keys.crouch;
    $('crouchBtn').classList.toggle('on', keys.crouch);
  });
}
/* Assistência de mira leve (celular, configurável): puxa a mira de leve
 * para o inimigo mais próximo do centro da tela ao arrastar/ atirar. */
function aimAssistTick() {
  if (!isTouch || !SETTINGS.aimAssist || !player.joined || !player.alive) return;
  let best = null, bestAng = .14; // só dentro de ~8° do centro
  for (const r of remotes.values()) {
    if (!r.data.alive || r.data.team === player.team) continue;
    const dx = r.data.x - player.pos.x, dz = r.data.z - player.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 55 || d < 1) continue;
    const ang = Math.atan2(-dx, -dz);
    let rel = ang - player.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    if (Math.abs(rel) < bestAng) { bestAng = Math.abs(rel); best = rel; }
  }
  if (best !== null) {
    player.yaw += best * .13; // puxão suave, sem travar no alvo
    // e nivela a mira na altura do peito aos poucos
    player.pitch = clamp(player.pitch + (0 - player.pitch) * .035, -1.45, 1.45);
  }
}
bindTouch();

/* Efeitos de tiro baratos e com teto por qualidade: traçante fino e
   impacto (poeira/fagulha) reutilizando objetos — sem criar lixo por tiro. */
const shotFx = [];
const _fxV1 = new THREE.Vector3(), _fxV2 = new THREE.Vector3();
function spawnTracer(from, to) {
  if (QUALITY.mode === 'light' && QUALITY.level >= 2) return;
  const len = from.distanceTo(to);
  if (len < 2) return;
  const geo = new THREE.CylinderGeometry(.012, .012, len, 5, 1, true);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false });
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(from).lerp(to, .5);
  m.quaternion.setFromUnitVectors(_fxV1.set(0, 1, 0), _fxV2.copy(to).sub(from).normalize());
  scene.add(m);
  shotFx.push({ m, t: 0, life: .055, kind: 'tracer' });
}
function spawnImpact(point, hitEnemy) {
  const cap = QUALITY.mode === 'light' ? 6 : (isTouch ? 14 : 26);
  if (shotFx.length > cap + 10) return;
  const n = QUALITY.mode === 'light' ? 4 : (isTouch ? 7 : 12);
  const pos = new Float32Array(n * 3), vel = [];
  for (let i = 0; i < n; i++) {
    pos.set([point.x, point.y, point.z], i * 3);
    vel.push([(Math.random() - .5) * 2.6, Math.random() * 2.2, (Math.random() - .5) * 2.6]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: hitEnemy ? 0xff7043 : 0xd8c39a, size: hitEnemy ? .075 : .06,
    transparent: true, opacity: .95, depthWrite: false,
  });
  const pts = new THREE.Points(geo, mat);
  scene.add(pts);
  shotFx.push({ m: pts, t: 0, life: .38, kind: 'impact', vel });
}
function updateShotFx(dt) {
  for (let i = shotFx.length - 1; i >= 0; i--) {
    const e = shotFx[i];
    e.t += dt;
    if (e.kind === 'impact') {
      const a = e.m.geometry.attributes.position;
      for (let j = 0; j < e.vel.length; j++) {
        e.vel[j][1] -= 6.5 * dt;
        a.setXYZ(j, a.getX(j) + e.vel[j][0] * dt, Math.max(.03, a.getY(j) + e.vel[j][1] * dt), a.getZ(j) + e.vel[j][2] * dt);
      }
      a.needsUpdate = true;
    }
    e.m.material.opacity = Math.max(0, (e.kind === 'tracer' ? .75 : .95) * (1 - e.t / e.life));
    if (e.t >= e.life) {
      scene.remove(e.m);
      e.m.geometry.dispose(); e.m.material.dispose();
      shotFx.splice(i, 1);
    }
  }
}

/* ================= Tiro / recarga / granada ================= */
const raycaster = new THREE.Raycaster();
const shells = [];
function startReload() {
  if (!player.alive || !player.joined || player.current === 'faca') return;
  const w = WEAPONS[player.current], a = player.ammo[player.current];
  const now = performance.now();
  if (now < player.reloadingUntil || a.mag >= w.mag) return; // reserva infinita: sempre recarrega
  player.reloadStart = now;
  player.reloadingUntil = now + w.reload * 1000;
  AudioSys.reload(player.current);
}
function finishReloadIfDue(now) {
  if (!player.reloadingUntil || now < player.reloadingUntil) return;
  const w = WEAPONS[player.current], a = player.ammo[player.current];
  a.mag = w.mag; // reserva infinita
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
  if (player.current === 'faca') { knifeSwing(now); return; }
  if (a.mag <= 0) {
    AudioSys.dryFire();
    startReload(); // recarrega sozinho da reserva infinita
    return;
  }
  a.mag--;
  if (a.mag === 0) { updateHUD(); startReload(); } // zerou: recarga automática, sem ficar indefeso
  if (!w.auto) player.firing = false;
  player.shotCount++;
  player.spreadHeat = Math.min(1, player.spreadHeat + .16); // rajada longa abre a mira
  player.recoil = Math.min(.11, player.recoil + w.kick * 2.6 * (player.aiming ? .7 : 1));
  player.pitch = clamp(player.pitch + w.kick * .55 * (player.aiming ? .65 : 1), -1.45, 1.45);
  if (isTouch) aimAssistTick();
  AudioSys.shot(player.current, 0);
  send({ t: 'shot', weapon: player.current });
  const vg = viewGuns[player.current];
  vg.flash.material.opacity = .95; vg.flash2.material.opacity = .8;
  vg.flash.rotation.z = Math.random() * Math.PI;
  const mp = new THREE.Vector3();
  vg.muzzle.getWorldPosition(mp);
  muzzleLight.position.copy(mp); muzzleLight.intensity = 26;
  // cápsula ejetada da janela de ejeção (lado direito do receptor),
  // não da boca do cano
  const shell = new THREE.Mesh(sharedGeo('shell', () => new THREE.CylinderGeometry(.006, .006, .028, 6)),
    new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: .8, roughness: .3 }));
  shell.position.copy(vg.group.localToWorld(new THREE.Vector3(.055, .035, -.02)));
  shell.userData.v = new THREE.Vector3(
    Math.cos(player.yaw) * 1.25 + (Math.random() - .5) * .4,
    1.5 + Math.random() * .7, -Math.sin(player.yaw) * 1.25);
  shell.userData.life = .8;
  scene.add(shell); shells.push(shell);
  // raycast nos inimigos
  // dispersão dinâmica: parado/agachado/ADS = precisa; andando pior;
  // correndo e pulando bem pior; rajada longa abre aos poucos
  const airSpread = player.onGround ? 1 : 2.6;
  const moveSpread = !keys.moving ? (keys.crouch ? .55 : .8)
    : (keys.run ? 2.5 : 1.55);
  const spread = w.spread * (player.aiming ? .32 : 1) * moveSpread * airSpread
    * (1 + player.spreadHeat * 1.15);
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
  { // traçante da boca da arma até o impacto + poeira/fagulha no ponto
    const endDist = Math.min(hits.length ? hits[0].distance : 1e9, wallDist, 90);
    const endP = raycaster.ray.at(endDist, new THREE.Vector3());
    spawnTracer(mp, endP);
    if (endDist < 90) spawnImpact(endP, hits.length > 0 && hits[0].distance < wallDist);
  }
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
function knifeSwing(now) {
  player.firing = false;
  player.recoil = Math.min(.11, player.recoil + .05);
  AudioSys.burst({ dur: .14, freq: 3200, slideTo: 900, type: 'bandpass', gain: .3 }); // corte no ar
  send({ t: 'shot', weapon: 'faca' });
  const dir = new THREE.Vector3(0, 0, -1)
    .applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ'));
  raycaster.set(new THREE.Vector3(player.pos.x, player.pos.y + 1.62, player.pos.z), dir);
  raycaster.far = 2.7;
  const targets = [];
  for (const [id, r] of remotes) {
    if (!r.data.alive || r.data.team === player.team) continue;
    r.soldier.root.traverse((o) => { if (o.isMesh) { o.userData.hitId = id; targets.push(o); } });
  }
  const hits = raycaster.intersectObjects(targets, false);
  if (hits.length) {
    const headshot = hits[0].point.y > 1.42;
    send({ t: 'hit', targetId: hits[0].object.userData.hitId,
      dmg: Math.round(WEAPONS.faca.dmg * (headshot ? WEAPONS.faca.headMul : 1)),
      headshot, weapon: 'faca' });
    AudioSys.hit(headshot);
    const hm = $('hitmarker');
    hm.style.opacity = 1; hm.style.color = headshot ? '#ff5252' : '#ffffff';
    clearTimeout(tryShoot._hm);
    tryShoot._hm = setTimeout(() => { hm.style.opacity = 0; }, 150);
  }
}
const nadesFx = [];
const NADE_CONF = {
  he:    { label: 'Granada HE', color: 0x37474f, fuse: 1.55 },
  smoke: { label: 'Granada de fumaça', color: 0x78909c, fuse: 1.1 },
  flash: { label: 'Granada de luz', color: 0xb0bec5, fuse: 1.25 },
};
/* Granada detalhada: corpo segmentado, tampa, alavanca e argola do
 * pino — cores proprias por tipo (HE verde, fumaca cinza, flash clara). */
function buildGrenadeMesh(kind) {
  const conf = { he: 0x4a5d3a, smoke: 0x78909c, flash: 0xb8c4cc }[kind] || 0x4a5d3a;
  const body = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: conf, roughness: .48, metalness: .45 });
  const core = new THREE.Mesh(new THREE.SphereGeometry(.085, 18, 14), mat);
  core.scale.y = 1.18; body.add(core);
  for (let i = -1; i <= 1; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.082 - Math.abs(i) * .012, .008, 6, 20), gunDark);
    ring.rotation.x = Math.PI / 2; ring.position.y = i * .045; body.add(ring);
  }
  for (let i = 0; i < 6; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(.084, .006, 6, 20), gunDark);
    rib.rotation.y = i * Math.PI / 6; rib.scale.y = 1.18; body.add(rib);
  }
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(.032, .04, .045, 12), gunMetal);
  cap.position.y = .115; body.add(cap);
  const lever = new THREE.Mesh(new THREE.BoxGeometry(.016, .11, .03), gunSteel);
  lever.position.set(.045, .07, 0); lever.rotation.z = -.28; body.add(lever);
  const pin = new THREE.Mesh(new THREE.TorusGeometry(.028, .005, 6, 16), gunSteel);
  pin.position.set(-.05, .12, 0); pin.rotation.y = Math.PI / 2; body.add(pin);
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(.086, .01, 6, 22),
    new THREE.MeshStandardMaterial({ color: kind === 'he' ? 0xd8b13a : kind === 'smoke' ? 0x42a5f5 : 0xff7043,
      roughness: .5, emissive: kind === 'flash' ? 0x662200 : 0x000000, emissiveIntensity: .5 }));
  stripe.rotation.x = Math.PI / 2; stripe.position.y = .062; body.add(stripe);
  return body;
}
function throwNade(kind = 'he') {
  if (!NADE_CONF[kind]) kind = 'he';
  if (!player.joined || !player.alive) return;
  if (player.grenades[kind] <= 0) {
    toast('Sem ' + NADE_CONF[kind].label + ' — compra na loja (B)');
    return;
  }
  AudioSys.throwNade();
  player.grenades[kind]--;
  const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ'));
  const mesh = buildGrenadeMesh(kind);
  mesh.position.set(player.pos.x, player.pos.y + 1.5, player.pos.z);
  scene.add(mesh);
  nadesFx.push({
    mesh, t: 0, kind, fuse: NADE_CONF[kind].fuse,
    v: new THREE.Vector3(dir.x * 15, dir.y * 15 + 4.5, dir.z * 15),
  });
  updateHUD();
}
/* Nuvem de fumaca: sprites macios com teto por qualidade, 12s de duracao.
 * Bloqueia a visao dos bots no servidor; aqui bloqueia a dos jogadores. */
const smokeFx = [];
function spawnSmokeFx(x, z, seconds = 12) {
  const cap = QUALITY.mode === 'light' ? 2 : 5;
  while (smokeFx.length >= cap) {
    const old = smokeFx.shift();
    for (const sp of old.sprites) scene.remove(sp);
  }
  const n = QUALITY.mode === 'light' ? 10 : (isTouch ? 16 : 24);
  const sprites = [];
  for (let i = 0; i < n; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texCloud, color: 0xb8bcc0, transparent: true, opacity: 0, depthWrite: false,
    }));
    const a = Math.random() * Math.PI * 2, r = Math.random() * 3.4;
    sp.position.set(x + Math.cos(a) * r, .7 + Math.random() * 2.4, z + Math.sin(a) * r);
    const sc = 3.4 + Math.random() * 3.2;
    sp.scale.set(sc, sc * .72, 1);
    scene.add(sp);
    sprites.push(sp);
  }
  smokeFx.push({ sprites, t: 0, life: seconds, x, z });
}
function flashFxAt(x, z) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(.5, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .98 }));
  m.position.set(x, 1.1, z);
  scene.add(m);
  const light = new THREE.PointLight(0xffffff, 90, 24);
  light.position.set(x, 1.6, z);
  scene.add(light);
  explosions.push({ m, light, t: 0, flash: true });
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
    const prices = { awp: 4750, deagle: 700, armor: 650, nade: 300, smoke: 250, flash: 250 };
    if (player.money < prices[item]) { toast('Dinheiro insuficiente — faça abates!'); return; }
    player.money -= prices[item];
    if (item === 'awp') { player.primary = 'awp'; player.ammo.awp = { mag: 5, res: Infinity }; switchWeapon('awp'); }
    if (item === 'deagle') { player.secondary = 'deagle'; player.ammo.deagle = { mag: 7, res: Infinity }; switchWeapon('deagle'); }
    if (item === 'armor') player.armor = 100;
    if (item === 'nade') player.grenades.he++;
    if (item === 'smoke') player.grenades.smoke++;
    if (item === 'flash') player.grenades.flash++;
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
  applyMouseLook(dt);
  if (!player.joined) return;
  let ix = (keys.r - keys.l), iz = (keys.b - keys.f);
  if (joy.active) { ix += joy.dx; iz += joy.dy; }
  const len = Math.hypot(ix, iz);
  keys.moving = len > .12 && player.alive;
  if (len > 1) { ix /= len; iz /= len; }
  const joyRun = joy.active && Math.hypot(joy.dx, joy.dy) > .92;
  const wantRun = (keys.run || joyRun) && !player.aiming && !keys.crouch && iz < .2;
  let speed = keys.crouch ? 2.9 : wantRun ? 8.6 : 5.7;
  if (player.aiming) speed *= .62;
  // velocidade com aceleração/freio suaves (sem arranque nem parada seca);
  // no ar, controle menor. Colisão continua com slide pelas caixas.
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  let tx = 0, tz = 0;
  if (player.alive && len > .12) {
    tx = (-sin * -iz + cos * ix) * speed;
    tz = (-cos * -iz + -sin * ix) * speed;
  }
  const accel = player.onGround ? 14 : 3.2; // arranque e freio mais responsivos
  const kAcc = 1 - Math.exp(-dt * accel);
  player.velX += (tx - player.velX) * kAcc;
  player.velZ += (tz - player.velZ) * kAcc;
  if (Math.abs(player.velX) < .02 && !tx) player.velX = 0;
  if (Math.abs(player.velZ) < .02 && !tz) player.velZ = 0;
  const mx = player.velX * dt, mz = player.velZ * dt;
  player.pos.x += mx; player.pos.z += mz;
  player.speedNow = Math.hypot(player.velX, player.velZ);
  keys.moving = player.speedNow > .7 && player.alive;
  if (keys.moving) {
    player.bobPhase += dt * (wantRun ? 11.5 : keys.crouch ? 6 : 8.6);
    player.stepAcc += Math.hypot(mx, mz);
    if (player.onGround && player.stepAcc > (wantRun ? 3.1 : 2.5)) {
      player.stepAcc = 0;
      AudioSys.step(wantRun, currentMap === 'favela' ? 'dirt' : 'asphalt');
    }
  }
  // gravidade / pulo
  if (!player.onGround || player.velY > 0) {
    player.velY -= 16.5 * dt; // pulo mais seco, menos flutuante
    player.pos.y += player.velY * dt;
    if (player.pos.y <= 0) {
      player.pos.y = 0; player.velY = 0;
      if (!player.onGround) AudioSys.land(currentMap === 'favela' ? 'dirt' : 'asphalt');
      player.onGround = true;
    }
  }
  if (player.onGround) { player.lastGroundAt = now; tryJump(); }
  collide(player.pos);
  const bobY = keys.moving && player.onGround ? Math.abs(Math.sin(player.bobPhase)) * .045 : 0;
  player.eyeH = lerp(player.eyeH, keys.crouch ? 1.18 : 1.62, Math.min(1, dt * 12));
  camera.position.set(player.pos.x, player.pos.y + player.eyeH + bobY, player.pos.z);
  camera.rotation.set(player.pitch, player.yaw, keys.moving ? Math.sin(player.bobPhase) * .0035 : 0);
  // FOV: mira (ADS) e corrida
  const bf = baseFov();
  const targetFov = player.aiming ? (player.current === 'awp' ? 26 : bf - 24) : (player.speedNow > 7 ? bf + 5 : bf);
  if (Math.abs(camera.fov - targetFov) > .1) {
    camera.fov = lerp(camera.fov, targetFov, Math.min(1, dt * 14));
    camera.updateProjectionMatrix();
  }
  // arma em 1ª pessoa animada estilo CS: sacar, balanço ao andar/correr,
  // respiração parado, sway ao virar a mira, recuo com recuperação,
  // inclinação no ADS e recarga completa (pente + ferrolho + mão esquerda)
  player.recoil *= Math.exp(-dt * 7.5); // recuperação suave do recuo
  player.spreadHeat *= Math.exp(-dt * 3.2);
  { // mira abre/fecha conforme movimento e rajada
    const gap = 1 + player.spreadHeat * .9 + (keys.moving ? .45 : 0) + (player.onGround ? 0 : .8) - (player.aiming ? .45 : 0);
    $('crosshair').style.transform = 'scale(' + clamp(gap, .55, 2.6).toFixed(2) + ')';
  }
  if (player.recoil < .0004) player.recoil = 0;
  const vg = viewGuns[player.current];
  const adsT = player.aiming ? 1 : 0;
  adsBlend = lerp(adsBlend, adsT, Math.min(1, dt * 22)); // ADS rápido e estável
  const running = player.speedNow > 7;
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
  gunRig.rotation.y = .17 * (1 - adsBlend) + .15 * (1 - adsBlend) + player.swayX * 1.4; // ângulo de FPS: boca p/ o centro, frente do punho e dedos da luva visíveis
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
  if (vg.bolt) vg.bolt.position.z = vg.boltBaseZ
    + Math.min(1, player.recoil * 9) * .045 + chargePull * .07; // ferrolho cicla no tiro/recarga
  if (vg.handL) {
    const b = vg.handL.userData.base;
    vg.handL.position.set(
      b.x + handToMag * .03,
      b.y - handToMag * .17 + handToCharge * .13,
      b.z + handToMag * .22 + handToCharge * .4);
    vg.handL.rotation.x = handToMag * .5 - handToCharge * .35;
    vg.handL.rotation.y = handToMag * -.35 + handToCharge * .25; // gira p/ agarrar pente/alavanca
    vg.handL.rotation.z = handToMag * .3;
  }
  if (vg.handR) { // mão direita firme no punho, acompanha o recuo
    vg.handR.rotation.x = Math.min(1, player.recoil * 6) * .06;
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
    // interpolação suave: longe corrige rápido, perto desliza sem tremer
    const distR = Math.hypot(r.tx - px, r.tz - pz);
    const kR = distR > 6 ? 1 : Math.min(1, dt * 13);
    s.root.position.x = lerp(px, r.tx, kR);
    s.root.position.y = lerp(s.root.position.y, r.ty, Math.min(1, dt * 13));
    s.root.position.z = lerp(pz, r.tz, kR);
    let dy = r.tyaw - s.root.rotation.y;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    s.root.rotation.y += dy * Math.min(1, dt * 10);
    const speed = Math.hypot(s.root.position.x - px, s.root.position.z - pz) / Math.max(dt, .001);
    const running = r.data.moving && speed > .4;
    if (s.nameSp) s.nameSp.visible = r.data.alive;
    if (s.ring) s.ring.visible = r.data.alive;
    if (!r.data.alive) {
      // queda do corpo (vale p/ modelo animado, estático e procedural/zumbi)
      s.fallT = Math.min(1, (s.fallT || 0) + dt * 2.6);
      const f = s.fallT * s.fallT;
      if (s.staticWrap) { s.staticWrap.rotation.x = -f * 1.45; s.staticWrap.position.y = f * .12; }
      else if (!s.mixer) { s.root.rotation.x = -f * 1.45; }
      if (s.rifleWrap) s.rifleWrap.visible = s.fallT < .4;
    } else if (s.fallT) {
      s.fallT = 0;
      s.root.rotation.x = 0;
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
      // animacao procedural: passo com balanco lateral, inclinacao de
      // corrida, respiracao parado e leve agachada ao mirar devagar
      s.phase += dt * (running ? (speed > 5.5 ? 12.5 : 9.5) : 2.2);
      const bob = running ? Math.abs(Math.sin(s.phase)) * .075 : Math.sin(s.phase) * .012;
      s.staticWrap.position.y = bob - (running ? 0 : .015);
      s.staticWrap.rotation.z = running ? Math.sin(s.phase) * .06 : Math.sin(s.phase * .5) * .012;
      s.staticWrap.rotation.x = running ? .15 + Math.sin(s.phase * 2) * .025 : .03 + Math.sin(s.phase) * .008;
      s.staticWrap.rotation.y = running ? Math.sin(s.phase) * .07 : 0;
      if (s.rifleWrap) {
        s.rifleWrap.position.y = 1.08 + bob * .8;
        s.rifleWrap.rotation.z = running ? Math.sin(s.phase) * .05 : 0;
      }
      continue;
    }
    if (s.zombie) {
      // cambaleante: bracos esticados, tronco rolando, pernas arrastando
      s.phase += dt * (running ? 7.5 : 2);
      const swingZ = running ? Math.sin(s.phase) * .5 : 0;
      s.legs[0].rotation.x = swingZ;
      s.legs[1].rotation.x = -swingZ * .8;
      s.armR.rotation.x = -1.25 + Math.sin(s.phase * .9) * .14;
      s.armL.rotation.x = -1.35 + Math.cos(s.phase * .8) * .14;
      s.torso.position.y = .14 + (running ? Math.abs(Math.sin(s.phase)) * .035 : 0);
      s.torso.rotation.x = .24;
      s.torso.rotation.z = Math.sin(s.phase * .55) * .13;
      s.headG.rotation.z = .22 + Math.sin(s.phase * .4) * .07;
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
    n.mesh.rotation.x += dt * 9; n.mesh.rotation.z += dt * 6; // granada girando no voo
    if (n.mesh.position.y < .1) { n.mesh.position.y = .1; n.v.y *= -.35; n.v.x *= .6; n.v.z *= .6; }
    if (n.t > (n.fuse || 1.55)) {
      send({ t: 'nade', kind: n.kind || 'he', x: +n.mesh.position.x.toFixed(2), z: +n.mesh.position.z.toFixed(2) });
      scene.remove(n.mesh);
      nadesFx.splice(i, 1);
    }
  }
  // nuvens de fumaca: crescem, seguram e dissipam
  for (let i = smokeFx.length - 1; i >= 0; i--) {
    const sm = smokeFx[i];
    sm.t += dt;
    const fadeIn = Math.min(1, sm.t / 1.1);
    const fadeOut = Math.min(1, Math.max(0, (sm.life - sm.t) / 2.2));
    const op = .52 * Math.min(fadeIn, fadeOut);
    for (const sp of sm.sprites) {
      sp.material.opacity = op;
      sp.position.y += dt * .14;
      sp.position.x += dt * .22; // vento leve
    }
    if (sm.t >= sm.life) {
      for (const sp of sm.sprites) { scene.remove(sp); sp.material.dispose(); }
      smokeFx.splice(i, 1);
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
$('quickBtn').addEventListener('click', () => joinGame(player.mode === 'zombie' ? 'ZUMBI' : 'GERAL'));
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
  $('menuStatus').textContent = '';
  setMap(player.map);
  enterLobby();
});

/* seleção de soldado (salva no aparelho) */
try {
  const savedSkin = localStorage.getItem('sp-skin');
  if (SKIN_CONF[savedSkin]) player.skin = savedSkin;
} catch (e) {}
const SKIN_LABEL = { camo: 'Camuflado', swat: 'SWAT', desert: 'Deserto', specops: 'Op. Especiais', morador: 'Morador', motoqueiro: 'Motoqueiro', policial: 'Policial' };
function paintSkinPick() {
  if (!itemUnlocked('chars', player.skin)) player.skin = 'camo'; // salvo antigo/travado
  applyArmSkin(player.skin); // manga/luva em 1ª pessoa acompanham o soldado
  for (const b of document.querySelectorAll('#skinGrid button')) {
    b.classList.toggle('sel', b.dataset.skin === player.skin);
    const unlocked = itemUnlocked('chars', b.dataset.skin);
    b.classList.toggle('locked', !unlocked);
    const small = b.querySelector('small');
    if (small) small.textContent = unlocked
      ? (SHOP_ITEMS.chars[b.dataset.skin].price === 0 ? 'Grátis' : 'Seu')
      : SHOP_ITEMS.chars[b.dataset.skin].price + ' moedas · Loja';
  }
  const el = $('pcSkin');
  if (el) el.textContent = SKIN_LABEL[player.skin] || player.skin;
}
for (const b of document.querySelectorAll('#skinGrid button')) {
  b.addEventListener('click', () => {
    if (!itemUnlocked('chars', b.dataset.skin)) {
      shopSel.chars = b.dataset.skin;
      toast(SHOP_ITEMS.chars[b.dataset.skin].label + ' custa ' + SHOP_ITEMS.chars[b.dataset.skin].price +
        ' moedas Strike' + (ACCOUNT.username ? '' : ' — precisa de conta grátis') + '. Abri a Loja p/ você.');
      openShop('chars');
      return;
    }
    player.skin = b.dataset.skin;
    if (ACCOUNT.username) equipItem('chars', player.skin).then(() => syncFromProfile()).catch(() => {});
    try { localStorage.setItem('sp-skin', player.skin); } catch (e) {}
    paintSkinPick();
    AudioSys.unlock(); AudioSys.ui();
  });
}
/* paintSkinPick() inicial fica p/ depois do catálogo da loja (SHOP_ITEMS):
   chamar aqui lançava ReferenceError (TDZ) e matava o script antes de
   ligar os botões de login/convidado. */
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
/* qualidade gráfica (Automático/Alta/Leve), salva no aparelho */
function paintQualityPick() {
  for (const b of document.querySelectorAll('#qualityGrid button, #qualityGridSettings button'))
    b.classList.toggle('sel', b.dataset.quality === QUALITY.mode);
}
for (const b of document.querySelectorAll('#qualityGrid button, #qualityGridSettings button')) {
  b.addEventListener('click', () => {
    setQualityMode(b.dataset.quality);
    paintQualityPick();
    AudioSys.unlock(); AudioSys.ui();
    toast('Qualidade: ' + b.textContent.trim().split('\n')[0]);
  });
}
paintQualityPick();
/* estado inicial: nick salvo + sala do link #sala=CÓDIGO */
try { $('nick').value = localStorage.getItem('sp-nick') || ''; } catch (e) {}
{
  if (/modo=zumbi/i.test(location.hash)) { player.mode = 'zombie'; }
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
  const frameMs = now - lastT;
  const dt = Math.min(.05, frameMs / 1000);
  lastT = now;
  if (!document.hidden) qualityTick(frameMs, now);
  updateSunShadow(player.joined ? player.pos : camera.position);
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
  updateShotFx(dt);
  renderFrame(now);
}
requestAnimationFrame(loop);
updateHUD();
onViewportChange();
/* Configurações + conta + botão de placar (celular) */
function paintSettings() {
  $('mouseSens').value = SETTINGS.mouseSens;
  $('touchSens').value = SETTINGS.touchSens;
  $('volMaster').value = SETTINGS.volMaster;
  $('volSfx').value = SETTINGS.volSfx;
  $('muteCheck').checked = SETTINGS.muted;
  $('aimAssistCheck').checked = SETTINGS.aimAssist;
  $('cinemaCheck').checked = SETTINGS.cinema;
  $('fovRange').value = SETTINGS.fov;
  $('fovVal').textContent = Math.round(SETTINGS.fov) + '°';
  $('mouseSmoothCheck').checked = SETTINGS.mouseSmooth;
  $('mouseSensVal').textContent = SETTINGS.mouseSens.toFixed(2) + 'x';
  $('touchSensVal').textContent = SETTINGS.touchSens.toFixed(2) + 'x';
  $('volMasterVal').textContent = Math.round(SETTINGS.volMaster * 100) + '%';
  $('volSfxVal').textContent = Math.round(SETTINGS.volSfx * 100) + '%';
  paintQualityPick();
}
function openSettings() { $('settings').classList.remove('hidden'); paintSettings(); }
function closeSettings() { $('settings').classList.add('hidden'); }
$('settingsBtnMenu').addEventListener('click', openSettings);
$('settingsBtnPause').addEventListener('click', openSettings);
$('settingsClose').addEventListener('click', closeSettings);
for (const [id, key] of [['mouseSens', 'mouseSens'], ['touchSens', 'touchSens'],
                         ['volMaster', 'volMaster'], ['volSfx', 'volSfx']]) {
  $(id).addEventListener('input', (e) => {
    SETTINGS[key] = parseFloat(e.target.value);
    saveSettings(); paintSettings();
    AudioSys.unlock(); AudioSys.applyVolumes();
    if (key.startsWith('vol')) AudioSys.ui();
  });
}
$('aimAssistCheck').addEventListener('change', (e) => {
  SETTINGS.aimAssist = e.target.checked;
  saveSettings();
  toast('Assistência de mira ' + (SETTINGS.aimAssist ? 'ligada' : 'desligada'));
});
$('cinemaCheck').addEventListener('change', (e) => {
  SETTINGS.cinema = e.target.checked;
  saveSettings();
  toast('Filtro cinema ' + (SETTINGS.cinema ? 'ligado' : 'desligado'));
});
$('fovRange').addEventListener('input', (e) => {
  SETTINGS.fov = parseFloat(e.target.value);
  saveSettings(); paintSettings(); updateGunLayout(); // arma/braços acompanham o FOV
});
$('mouseSmoothCheck').addEventListener('change', (e) => {
  SETTINGS.mouseSmooth = e.target.checked;
  saveSettings();
  toast('Suavização do mouse ' + (SETTINGS.mouseSmooth ? 'ligada' : 'desligada (mira direta)'));
});
$('muteCheck').addEventListener('change', (e) => {
  AudioSys.unlock();
  if (AudioSys.muted !== e.target.checked) toggleSound();
  paintSettings();
});
$('accountBtnMenu').addEventListener('click', () => { paintAccount(); $('account').classList.remove('hidden'); });
$('accountClose').addEventListener('click', () => $('account').classList.add('hidden'));
$('loginBtn').addEventListener('click', () => doAccountAction('login'));
$('registerBtn').addEventListener('click', () => doAccountAction('register'));
$('logoutBtn').addEventListener('click', doLogout);
$('accPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') doAccountAction('login'); });
paintAccount();
/* botão de placar: segurar mostra, soltar esconde (igual ao TAB) */
{
  const btn = $('scoreBtn');
  let downAt = 0, wasOpen = false;
  const on = (e) => {
    e.preventDefault();
    downAt = performance.now();
    wasOpen = !$('scoreboard').classList.contains('hidden');
    showScoreboard(true);
  };
  const off = () => {
    // segurar mostra e soltar esconde; toque curto alterna (celular)
    if (performance.now() - downAt >= 350) showScoreboard(false);
    else if (wasOpen) showScoreboard(false);
  };
  btn.addEventListener('pointerdown', on);
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointerleave', () => { if (downAt && performance.now() - downAt >= 350) showScoreboard(false); });
  btn.addEventListener('pointercancel', () => showScoreboard(false));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}
/* ================= Loja do lobby + Inventário =================
 * Catálogo espelhado p/ exibição; preço/saldo/desbloqueio quem valida
 * é o servidor (/api/buy, /api/equip). Moeda só do jogo, sem dinheiro
 * real. Convidado: itens grátis + aviso de que compra exige conta. */
const SHOP_ITEMS = {
  chars: {
    camo:       { label: 'Camuflado', price: 0, desc: 'Soldado clássico de camuflagem verde, capacete e colete. Grátis para todos.', grad: 'linear-gradient(135deg,#556b2f,#2f3d1e)' },
    morador:    { label: 'Morador', price: 0, desc: 'Boné virado, óculos escuros e camiseta colorida: cria da favela. Grátis para todos.', grad: 'linear-gradient(135deg,#e8a13a,#b3541e)' },
    desert:     { label: 'Deserto', price: 400, desc: 'Uniforme areia de operação no deserto, colete leve e capacete claro.', grad: 'linear-gradient(135deg,#d9b878,#9a7a44)' },
    policial:   { label: 'Policial', price: 600, desc: 'Uniforme azul com quepe e distintivo dourado genérico, sem brasão real.', grad: 'linear-gradient(135deg,#2c5f9e,#16283f)' },
    swat:       { label: 'SWAT', price: 800, desc: 'Equipe tática policial: capacete, colete pesado e animação completa.', grad: 'linear-gradient(135deg,#3d4c5c,#141a21)' },
    motoqueiro: { label: 'Motoqueiro', price: 1000, desc: 'Capacete fechado com viseira escura e faixa refletiva laranja.', grad: 'linear-gradient(135deg,#4a3a34,#1c1512)' },
    specops:    { label: 'Op. Especiais', price: 1500, desc: 'Operador mascarado de preto com máscara genérica de caveira. O mais raro da loja.', grad: 'linear-gradient(135deg,#3a3f45,#0c0e10)' },
  },
  skins: {
    padrao:  { label: 'Padrão', price: 0, level: 1, desc: 'Acabamento de fábrica: metal fosco e polímero com desgaste de uso.', grad: 'linear-gradient(135deg,#4a5058,#22262b)' },
    deserto: { label: 'Deserto', price: 500, level: 2, desc: 'Camuflagem areia pintada à mão sobre a arma inteira.', grad: 'linear-gradient(135deg,#d9b878,#8a6a38)' },
    neon:    { label: 'Neon', price: 900, level: 3, desc: 'Circuito ciano brilhando sobre metal escuro, estilo futurista.', grad: 'linear-gradient(135deg,#0d2b33,#00b8d4)' },
    ouro:    { label: 'Ouro', price: 1600, level: 5, desc: 'Banho dourado escovado com reflexo controlado. Ostentação pura.', grad: 'linear-gradient(135deg,#ffe082,#b8860b)' },
    lava:    { label: 'Lava', price: 2500, level: 7, desc: 'Basalto preto rachado com lava laranja acesa nas fendas.', grad: 'linear-gradient(135deg,#2b1410,#e64a00)' },
  },
  weapons: {
    m4:     { label: 'M4A1', price: 0, desc: 'Fuzil automático equilibrado. Arma principal padrão de todo soldado.', stats: 'Dano médio · cadência alta · alcance longo', grad: 'linear-gradient(135deg,#3d454e,#191d21)' },
    awp:    { label: 'AWP Sniper', price: 2500, desc: 'Um tiro, um abate. Equipada, você já entra na partida com ela; sem ela, compra na loja da partida.', stats: 'Dano altíssimo · cadência baixa · alcance extremo', grad: 'linear-gradient(135deg,#2e4038,#101a14)' },
    deagle: { label: 'Desert Eagle', price: 900, desc: 'Pistola pesada de dano alto. Equipada, entra como sua arma secundária.', stats: 'Dano alto · cadência média · alcance médio', grad: 'linear-gradient(135deg,#6b5a44,#2c2418)' },
    faca:   { label: 'Faca Tática', price: 0, desc: 'Corpo a corpo silencioso na tecla 3. De perto, derruba rápido.', stats: 'Dano alto de perto · cadência média · alcance corpo a corpo', grad: 'linear-gradient(135deg,#9aa6b0,#3a424a)' },
    granadas: { label: 'Granadas', price: null, desc: 'HE, fumaça e flash: você entra com 1 de cada e compra mais na loja dentro da partida (tecla B).', stats: 'HE explode · fumaça bloqueia visão · flash cega', grad: 'linear-gradient(135deg,#4a5d3a,#20291a)' },
  },
};
function ownedList(cat) {
  const prof = ACCOUNT.profile;
  if (prof && prof.owned && Array.isArray(prof.owned[cat])) return prof.owned[cat];
  return Object.keys(SHOP_ITEMS[cat]).filter(k => SHOP_ITEMS[cat][k].price === 0);
}
function itemUnlocked(cat, item) {
  if (cat === 'skins')
    return ownedList('skins').includes(item) || myLevel() >= (SHOP_ITEMS.skins[item].level || 1);
  return ownedList(cat).includes(item);
}
function equippedOf() {
  const prof = ACCOUNT.profile;
  if (prof && prof.equipped) return prof.equipped;
  return { char: player.skin, wskin: player.wskin, primary: 'm4', secondary: null };
}
function paintCoins() {
  const coins = ACCOUNT.profile ? ACCOUNT.profile.coins : null;
  const text = ACCOUNT.username
    ? (coins === null || coins === undefined ? 'Moedas Strike: carregando...' : coins + ' moedas Strike')
    : 'Convidado: itens grátis liberados · cria uma conta p/ ganhar moedas e comprar';
  const line = $('coinLine'); if (line) line.textContent = text;
  const sc = $('shopCoins'); if (sc) sc.textContent = ACCOUNT.username ? (coins || 0) + ' moedas' : 'sem conta';
  const ic = $('invCoins'); if (ic) ic.textContent = ACCOUNT.username ? (coins || 0) + ' moedas' : 'sem conta';
}
function syncFromProfile() {
  const prof = ACCOUNT.profile;
  if (!prof || !prof.equipped) { paintCoins(); return; }
  player.skin = prof.equipped.char || player.skin;
  player.wskin = prof.equipped.wskin || player.wskin;
  try { localStorage.setItem('sp-skin', player.skin); localStorage.setItem('sp-wskin', player.wskin); } catch (e) {}
  applyWeaponSkin(player.wskin);
  try { paintSkinPick(); paintWskinPick(); } catch (e) {}
  paintCoins();
  if (!$('lobbyShop').classList.contains('hidden')) renderShop();
  if (!$('inventory').classList.contains('hidden')) renderInventory();
}
/* Prévia de verdade: renderiza o personagem/arma 3D do jogo num alvo
 * fora da tela e copia p/ o canvas da loja (sem segundo contexto WebGL). */
let _previewRT = null, _previewObj = null;
function renderPreview(canvasEl, obj, camPos, lookY, rotY) {
  try {
    if (!_previewRT) {
      _previewRT = new THREE.WebGLRenderTarget(300, 340);
      _previewRT.texture.colorSpace = THREE.SRGBColorSpace;
    }
    if (_previewObj) _previewObj.traverse((o) => { if (o.geometry && o.userData.ownGeo) o.geometry.dispose(); });
    _previewObj = obj;
    const sc = new THREE.Scene();
    sc.background = new THREE.Color(0x2c4258);
    sc.add(new THREE.HemisphereLight(0xffe0b8, 0x33404c, 1.15));
    const sun = new THREE.DirectionalLight(0xffc98a, 2.2);
    sun.position.set(2.5, 4, 3); sc.add(sun);
    const rim = new THREE.DirectionalLight(0x9fd4ff, .9);
    rim.position.set(-3, 2, -2); sc.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.6, 28),
      new THREE.MeshStandardMaterial({ color: 0x4a3826, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.userData.ownGeo = true; sc.add(floor);
    obj.rotation.y = rotY || 0;
    sc.add(obj);
    const cam = new THREE.PerspectiveCamera(38, 300 / 340, .05, 30);
    cam.position.set(camPos[0], camPos[1], camPos[2]);
    cam.lookAt(0, lookY, 0);
    const prevRT = renderer.getRenderTarget();
    renderer.setRenderTarget(_previewRT);
    renderer.render(sc, cam);
    const buf = new Uint8Array(300 * 340 * 4);
    renderer.readRenderTargetPixels(_previewRT, 0, 0, 300, 340, buf);
    renderer.setRenderTarget(prevRT);
    const ctx = canvasEl.getContext('2d');
    const img = ctx.createImageData(300, 340);
    for (let y = 0; y < 340; y++) { // WebGL lê de baixo p/ cima: vira
      const src = (339 - y) * 300 * 4;
      img.data.set(buf.subarray(src, src + 300 * 4), y * 300 * 4);
    }
    ctx.putImageData(img, 0, 0);
  } catch (e) { /* sem WebGL p/ prévia: fica o fundo em gradiente */ }
}
function previewChar(canvasEl, kind) {
  const soldier = buildSoldier('alpha', '', kind);
  soldier.nameSp.visible = false; soldier.ring.visible = false;
  soldier.root.traverse((o) => { if (o.geometry) o.userData.ownGeo = true; });
  try { attachSoldierModel(soldier); } catch (e) {}
  renderPreview(canvasEl, soldier.root, [0, 1.45, 3.6], .95, .55);
}
function previewWeapon(canvasEl, kind, skinKind) {
  const srcKind = viewGuns[kind] ? kind : 'm4';
  const prevSkin = player.wskin;
  if (skinKind) applyWeaponSkin(skinKind);
  const clone = viewGuns[srcKind].group.clone(true);
  clone.traverse((o) => { if (o.material && o.material.transparent && o.material.opacity === 0) o.visible = false; });
  clone.position.set(0, srcKind === 'faca' ? .55 : .62, 0);
  clone.scale.setScalar(srcKind === 'awp' ? 1.15 : srcKind === 'deagle' ? 1.9 : srcKind === 'faca' ? 2.1 : 1.35);
  renderPreview(canvasEl, clone, [.55, .95, 1.25], .55, .85);
  if (skinKind && skinKind !== prevSkin) applyWeaponSkin(prevSkin);
}
let shopTab = 'chars', shopSel = { chars: 'camo', skins: 'padrao', weapons: 'm4' };
function shopItemState(cat, item) {
  const conf = SHOP_ITEMS[cat][item], eq = equippedOf();
  const equipped = (cat === 'chars' && eq.char === item) ||
    (cat === 'skins' && eq.wskin === item) ||
    (cat === 'weapons' && (eq.primary === item || eq.secondary === item || item === 'faca'));
  if (conf.price === null) return { text: 'Na loja da partida (B)', cls: 'owned', equipped: false, action: null };
  if (equipped) return { text: 'EQUIPADO', cls: 'owned', equipped: true, action: null };
  if (itemUnlocked(cat, item)) {
    const byLevel = cat === 'skins' && !ownedList('skins').includes(item);
    return { text: byLevel ? 'Desbloqueado por nível' : 'Seu — toque p/ equipar', cls: 'owned', equipped: false, action: 'equip' };
  }
  if (!ACCOUNT.username) return { text: conf.price + ' moedas · precisa de conta', cls: 'locked', equipped: false, action: 'guest' };
  const coins = ACCOUNT.profile ? ACCOUNT.profile.coins || 0 : 0;
  return { text: conf.price + ' moedas' + (coins < conf.price ? ' · faltam ' + (conf.price - coins) : ''),
    cls: coins < conf.price ? 'locked' : '', equipped: false, action: 'buy' };
}
function renderShop() {
  paintCoins();
  for (const b of document.querySelectorAll('[data-shop-tab]'))
    b.classList.toggle('sel', b.dataset.shopTab === shopTab);
  const grid = $('shopGrid');
  grid.innerHTML = '';
  for (const item of Object.keys(SHOP_ITEMS[shopTab])) {
    const conf = SHOP_ITEMS[shopTab][item], st = shopItemState(shopTab, item);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shopItem' + (shopSel[shopTab] === item ? ' sel' : '') + (st.equipped ? ' equipped' : '');
    btn.innerHTML = '<span class="swatch" style="background:' + conf.grad + '">' +
      (shopTab === 'chars' ? 'PERSONAGEM' : shopTab === 'skins' ? 'SKIN' : 'ARMA') + '</span>' +
      '<b>' + conf.label + '</b><small>' + (conf.stats || conf.desc) + '</small>' +
      '<span class="price ' + st.cls + '">' + st.text + '</span>';
    btn.addEventListener('click', () => { shopSel[shopTab] = item; AudioSys.unlock(); AudioSys.ui(); renderShop(); });
    grid.appendChild(btn);
  }
  const item = shopSel[shopTab], conf = SHOP_ITEMS[shopTab][item], st = shopItemState(shopTab, item);
  $('shopPreviewName').textContent = conf.label;
  $('shopPreviewDesc').textContent = conf.desc + (conf.stats ? ' ' + conf.stats + '.' : '') +
    (shopTab === 'skins' && conf.level > 1 ? ' Desbloqueia no nível ' + conf.level + ' ou comprando com moedas.' : '');
  $('shopPreviewState').textContent = st.text;
  const act = $('shopPreviewAction');
  act.textContent = st.action === 'buy' ? 'COMPRAR — ' + conf.price + ' MOEDAS'
    : st.action === 'equip' ? 'EQUIPAR'
    : st.action === 'guest' ? 'CRIAR CONTA GRÁTIS'
    : st.equipped ? 'JÁ EQUIPADO' : 'LOJA DA PARTIDA (B)';
  act.disabled = !st.action;
  act.style.opacity = st.action ? 1 : .55;
  if (shopTab === 'chars') previewChar($('shopPreviewCanvas'), item);
  else if (shopTab === 'skins') previewWeapon($('shopPreviewCanvas'), 'm4', item);
  else previewWeapon($('shopPreviewCanvas'), item === 'granadas' ? 'm4' : item, player.wskin);
}
async function shopAction() {
  const cat = shopTab, item = shopSel[cat], st = shopItemState(cat, item);
  const status = $('shopStatus');
  if (!st.action) return;
  if (st.action === 'guest') {
    $('lobbyShop').classList.add('hidden');
    paintAccount(); $('account').classList.remove('hidden');
    toast('Cria uma conta grátis p/ ganhar moedas e comprar na loja.');
    return;
  }
  status.textContent = st.action === 'buy' ? 'Comprando...' : 'Equipando...';
  try {
    if (st.action === 'buy') {
      const data = await accountRequest('/api/buy', { token: ACCOUNT.token, item: cat + ':' + item });
      ACCOUNT.profile = data.profile;
      status.textContent = 'Comprado! ' + SHOP_ITEMS[cat][item].label + ' é seu.';
      AudioSys.buy();
    }
    await equipItem(cat, item, status);
    syncFromProfile();
    renderShop();
  } catch (err) { status.textContent = err.message; }
}
async function equipItem(cat, item, statusEl) {
  if (cat === 'weapons' && item === 'faca') return; // faca: sempre no slot 3
  if (!ACCOUNT.username) { // convidado equipa o grátis localmente
    if (cat === 'chars') { player.skin = item; paintSkinPick(); }
    if (cat === 'skins') { player.wskin = item; applyWeaponSkin(item); paintWskinPick(); }
    return;
  }
  const slot = cat === 'chars' ? 'char' : cat === 'skins' ? 'wskin'
    : item === 'awp' || item === 'm4' ? 'primary' : 'secondary';
  const data = await accountRequest('/api/equip', { token: ACCOUNT.token, slot, value: item });
  ACCOUNT.profile = data.profile;
  if (statusEl) statusEl.textContent = SHOP_ITEMS[cat][item].label + ' equipado para a partida.';
}
function openShop(tab) {
  if (tab) shopTab = tab;
  shopSel.chars = equippedOf().char; shopSel.skins = equippedOf().wskin;
  $('shopStatus').textContent = ACCOUNT.username ? ''
    : 'Você está como convidado: itens grátis liberados. Compras e moedas precisam de conta grátis.';
  $('lobbyShop').classList.remove('hidden');
  renderShop();
}
function invChip(cat, item) {
  const conf = SHOP_ITEMS[cat][item], st = shopItemState(cat, item);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'invChip' + (st.equipped ? ' equipped' : '') + (itemUnlocked(cat, item) ? '' : ' locked');
  btn.innerHTML = conf.label + '<small>' + st.text + '</small>';
  btn.addEventListener('click', async () => {
    AudioSys.unlock(); AudioSys.ui();
    $('invPreviewName').textContent = conf.label;
    $('invPreviewDesc').textContent = conf.desc + (conf.stats ? ' ' + conf.stats + '.' : '');
    $('invPreviewState').textContent = st.text;
    if (cat === 'chars') previewChar($('invPreviewCanvas'), item);
    else previewWeapon($('invPreviewCanvas'), cat === 'skins' ? 'm4' : (item === 'granadas' ? 'm4' : item),
      cat === 'skins' ? item : player.wskin);
    if (!itemUnlocked(cat, item)) {
      $('invStatus').textContent = ACCOUNT.username
        ? 'Ainda não é seu — compra na Loja com moedas Strike.'
        : 'Item pago: cria uma conta grátis e ganha moedas jogando.';
      return;
    }
    try {
      await equipItem(cat, item, $('invStatus'));
      syncFromProfile();
      renderInventory(false);
    } catch (err) { $('invStatus').textContent = err.message; }
  });
  return btn;
}
function renderInventory(preview = true) {
  paintCoins();
  $('invNote').textContent = ACCOUNT.username
    ? 'O equipado entra com você na partida e aparece para os outros jogadores. Saldo e itens ficam salvos na conta (o servidor grátis pode resetar numa atualização).'
    : 'Convidado: você tem os itens grátis. Cria uma conta grátis p/ ganhar moedas, comprar e salvar o inventário.';
  const body = $('invBody');
  body.innerHTML = '';
  const sections = [
    ['chars', 'PERSONAGEM EQUIPADO'], ['skins', 'SKIN DA ARMA'],
    ['weapons', 'ARMAS (principal · secundária · faca na tecla 3)'],
  ];
  for (const [cat, title] of sections) {
    const sec = document.createElement('div');
    sec.className = 'invSection';
    sec.innerHTML = '<h3>' + title + '</h3>';
    const row = document.createElement('div');
    row.className = 'invRow';
    for (const item of Object.keys(SHOP_ITEMS[cat])) row.appendChild(invChip(cat, item));
    sec.appendChild(row);
    body.appendChild(sec);
  }
  const sec = document.createElement('div');
  sec.className = 'invSection';
  sec.innerHTML = '<h3>GRANADAS NA PARTIDA</h3><div class="invRow">' +
    '<span class="invChip equipped">HE ×' + player.grenades.he + '<small>tecla G</small></span>' +
    '<span class="invChip equipped">Fumaça ×' + player.grenades.smoke + '<small>tecla H</small></span>' +
    '<span class="invChip equipped">Flash ×' + player.grenades.flash + '<small>tecla F</small></span></div>' +
    '<p class="shopNote">Você entra com 1 de cada; mais granadas na loja dentro da partida (tecla B).</p>';
  body.appendChild(sec);
  if (preview) {
    const eq = equippedOf();
    $('invPreviewName').textContent = SHOP_ITEMS.chars[eq.char].label;
    $('invPreviewDesc').textContent = 'Personagem equipado · skin ' + SHOP_ITEMS.skins[eq.wskin].label +
      ' · principal ' + SHOP_ITEMS.weapons[eq.primary].label +
      ' · secundária ' + (eq.secondary ? SHOP_ITEMS.weapons[eq.secondary].label : 'nenhuma') + ' · faca na tecla 3.';
    $('invPreviewState').textContent = ACCOUNT.username ? 'Salvo na sua conta' : 'Convidado: só itens grátis';
    previewChar($('invPreviewCanvas'), eq.char);
  }
}
for (const b of document.querySelectorAll('[data-shop-tab]'))
  b.addEventListener('click', () => { shopTab = b.dataset.shopTab; AudioSys.unlock(); AudioSys.ui(); renderShop(); });
$('lobbyShopBtn').addEventListener('click', () => { AudioSys.unlock(); AudioSys.ui(); openShop('chars'); });
$('inventoryBtn').addEventListener('click', () => { AudioSys.unlock(); AudioSys.ui(); $('inventory').classList.remove('hidden'); renderInventory(); });
$('lobbyShopClose').addEventListener('click', () => $('lobbyShop').classList.add('hidden'));
$('inventoryClose').addEventListener('click', () => $('inventory').classList.add('hidden'));
$('shopPreviewAction').addEventListener('click', shopAction);

/* ================= Modo, skin da M4, ranking, ajuda, chat ================= */
try {
  const savedMode = localStorage.getItem('sp-mode');
  if (savedMode === 'zombie' || savedMode === 'tdm') player.mode = savedMode;
  const savedWskin = localStorage.getItem('sp-wskin');
  if (WEAPON_SKIN_CONF[savedWskin]) player.wskin = savedWskin;
} catch (e) {}
function paintModePick() {
  for (const b of document.querySelectorAll('#modeGrid button'))
    b.classList.toggle('sel', b.dataset.mode === player.mode);
  $('quickBtn').innerHTML = player.mode === 'zombie'
    ? 'ENTRAR RÁPIDO — ZUMBI COOPERATIVO'
    : 'ENTRAR RÁPIDO — SALA GERAL';
}
for (const b of document.querySelectorAll('#modeGrid button')) {
  b.addEventListener('click', () => {
    player.mode = b.dataset.mode;
    try { localStorage.setItem('sp-mode', player.mode); } catch (e) {}
    paintModePick();
    AudioSys.unlock(); AudioSys.ui();
    toast(player.mode === 'zombie'
      ? 'Modo Zumbi: equipe contra 10 ondas'
      : 'Mata-mata: Alpha x Bravo 5x5');
  });
}
function myLevel() { return ACCOUNT.profile ? ACCOUNT.profile.level : 1; }
function paintWskinPick() {
  const level = myLevel();
  if (!itemUnlocked('skins', player.wskin)) player.wskin = 'padrao';
  for (const b of document.querySelectorAll('#wskinGrid button')) {
    const conf = WEAPON_SKIN_CONF[b.dataset.wskin];
    const locked = !conf || !itemUnlocked('skins', b.dataset.wskin);
    b.classList.toggle('sel', b.dataset.wskin === player.wskin);
    b.classList.toggle('locked', locked);
    const small = b.querySelector('small');
    if (small && conf) small.textContent = locked
      ? 'Nível ' + conf.level + ' ou ' + SHOP_ITEMS.skins[b.dataset.wskin].price + ' moedas'
      : 'Liberada · equipar';
  }
  const hint = $('wskinHint');
  if (hint) hint.textContent = ACCOUNT.username
    ? '(você é nível ' + level + ' · ' + (ACCOUNT.profile ? ACCOUNT.profile.coins || 0 : 0) + ' moedas)'
    : '(convidado usa a Padrão; conta desbloqueia por nível)';
  applyWeaponSkin(player.wskin);
}
for (const b of document.querySelectorAll('#wskinGrid button')) {
  b.addEventListener('click', () => {
    const conf = WEAPON_SKIN_CONF[b.dataset.wskin];
    if (!conf) return;
    if (!itemUnlocked('skins', b.dataset.wskin)) {
      shopSel.skins = b.dataset.wskin;
      toast('Skin ' + conf.label + ': nível ' + conf.level + ' ou ' +
        SHOP_ITEMS.skins[b.dataset.wskin].price + ' moedas na Loja.');
      openShop('skins');
      return;
    }
    player.wskin = b.dataset.wskin;
    if (ACCOUNT.username) equipItem('skins', player.wskin).then(() => syncFromProfile()).catch(() => {});
    try { localStorage.setItem('sp-wskin', player.wskin); } catch (e) {}
    paintWskinPick();
    AudioSys.unlock(); AudioSys.ui();
    toast('Skin da M4: ' + conf.label);
  });
}
async function fetchRanking() {
  const box = $('rankingList');
  if (!box) return;
  try {
    const res = await fetch('/api/ranking');
    const data = await res.json();
    const list = data.ranking || [];
    if (!list.length) {
      box.innerHTML = '<p class="roomsEmpty">Ninguém no ranking ainda. Cria uma conta e seja o primeiro!</p>';
      return;
    }
    box.innerHTML = list.map((r, i) =>
      '<div class="rankRow' + (ACCOUNT.username === r.username ? ' me' : '') + '">' +
      '<span class="pos">' + (i + 1) + 'º</span>' +
      '<span class="who">' + escHtml(r.username) + '</span>' +
      '<span class="lvl">Nv. ' + r.level + '</span>' +
      '<span class="kd">' + r.xp + ' XP · ' + r.kills + ' abates · ' + r.wins + ' vitórias</span></div>'
    ).join('');
  } catch (e) {
    box.innerHTML = '<p class="roomsEmpty">Ranking indisponível agora.</p>';
  }
}
$('refreshRanking').addEventListener('click', () => { AudioSys.unlock(); AudioSys.ui(); fetchRanking(); });
function openHelp() { $('help').classList.remove('hidden'); }
function closeHelp() { $('help').classList.add('hidden'); }
$('helpBtnMenu').addEventListener('click', openHelp);
$('helpBtnPause').addEventListener('click', openHelp);
$('helpClose').addEventListener('click', closeHelp);
$('chatBtn').addEventListener('click', () => setChatOpen(!chatOpen));
$('chatSend').addEventListener('click', sendChat);
for (const b of document.querySelectorAll('#quickRow button')) {
  b.addEventListener('click', () => {
    send({ t: 'quick', code: +b.dataset.quick });
    if (!isTouch) setChatOpen(false);
  });
}
for (const [id, kind] of [['invHe', 'he'], ['invSmoke', 'smoke'], ['invFlash', 'flash']]) {
  $(id).addEventListener('click', () => throwNade(kind));
}
paintSkinPick();
paintModePick();
paintWskinPick();
fetchRanking();


/* ================= Login / convidado + Lobby ================= */
function enterLobby() {
  if (LoadScreen.mode === 'match') LoadScreen.hide();
  inLobby = true;
  $('authGate').classList.add('hidden');
  $('menu').classList.remove('hidden');
  for (const paint of [paintAccount, paintSkinPick, paintModePick, paintWskinPick, fetchRanking]) {
    try { paint(); } catch (e) { /* pintura falhou: lobby abre mesmo assim */ }
  }
  if (!ws || ws.readyState > 1) connect();
  else if (wsOpen && !wantJoin) requestRooms();
}
function requestRooms() {
  if (wsOpen && !player.joined) send({ t: 'lobby' });
}
function renderRooms(list) {
  const box = $('roomsList');
  if (!box) return;
  if (!list.length) {
    box.innerHTML = '<p class="roomsEmpty">Nenhuma sala aberta agora. Cria a tua ou entra na GERAL — os bots completam os times.</p>';
    return;
  }
  box.innerHTML = '';
  for (const r of list) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'roomItem' + (r.humans >= 10 ? ' full' : '');
    const mins = Math.floor(r.endsIn / 60), secs = String(r.endsIn % 60).padStart(2, '0');
    const cap = r.mode === 'zombie' ? 5 : 10;
    btn.className = 'roomItem' + (r.humans >= cap ? ' full' : '');
    btn.innerHTML =
      '<span class="rMap' + (r.mode === 'zombie' ? ' zombie' : r.map === 'favela' ? ' favela' : '') + '">' +
      (r.mode === 'zombie' ? 'Zumbi' : r.map === 'favela' ? 'Favela' : 'Praça') + '</span>' +
      '<span class="rMain"><b>Sala ' + escHtml(r.code) + '</b>' +
      '<small>' + (r.names && r.names.length ? escHtml(r.names.join(', ')) : 'sem jogadores') +
      (r.mode === 'zombie' ? ' · onda ' + Math.max(r.wave || 1, 1) + '/10' : ' · partida ' + mins + ':' + secs) +
      '</small></span>' +
      '<span class="rCount">' + r.humans + '/' + cap + '</span>';
    btn.addEventListener('click', () => {
      if (r.humans >= cap) { toast('Sala cheia. Escolhe outra.'); return; }
      player.mode = r.mode === 'zombie' ? 'zombie' : 'tdm';
      paintModePick();
      $('roomCode').value = r.code;
      joinGame(r.code);
    });
    box.appendChild(btn);
  }
}
$('refreshRooms').addEventListener('click', () => { AudioSys.unlock(); AudioSys.ui(); requestRooms(); });
$('createRoomBtn').addEventListener('click', () => {
  const code = 'SALA' + Math.floor(1000 + Math.random() * 9000);
  $('roomCode').value = code;
  toast('Sala ' + code + ' criada: ' + (player.mode === 'zombie' ? 'Zumbi cooperativo' : 'Mata-mata') + ' na ' + (player.map === 'favela' ? 'Favela' : 'Praça'));
  joinGame(code);
});
setInterval(() => { if (inLobby && !player.joined) requestRooms(); }, 6000);

function gateError(msg) {
  const st = $('gateStatus');
  if (st) st.textContent = msg;
  try { toast(msg); } catch (e) {}
}
function enterWatchdog() {
  setTimeout(() => {
    if (!$('authGate').classList.contains('hidden'))
      gateError('A entrada travou. Toca de novo em ENTRAR COMO CONVIDADO ou recarrega a página.');
  }, 3000);
}
function enterAsGuest() {
  try {
    AudioSys.unlock();
    const nick = ($('gateNick').value || $('nick').value || '').trim();
    if (nick) $('nick').value = nick;
    try { if (nick) localStorage.setItem('sp-nick', nick); } catch (e) {}
    enterLobby();
    toast('Bem-vindo, ' + (nick || 'convidado') + '! Escolhe uma sala.');
  } catch (e) {
    gateError('Não deu pra entrar agora. Tenta de novo ou recarrega a página.');
  }
  enterWatchdog();
}
$('gateGuest').addEventListener('click', enterAsGuest);
$('gateGuest2').addEventListener('click', enterAsGuest);
$('gateContinue').addEventListener('click', () => { try { AudioSys.unlock(); enterLobby(); } catch (e) { gateError('Não deu pra entrar agora. Tenta de novo ou recarrega a página.'); } enterWatchdog(); });
async function gateAccount(kind) {
  AudioSys.unlock();
  $('accUser').value = $('gateUser').value.trim();
  $('accPass').value = $('gatePass').value;
  $('gateStatus').textContent = kind === 'register' ? 'Criando conta…' : 'Entrando…';
  try {
    await Promise.race([
      doAccountAction(kind), // sucesso chama enterLobby()
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 15000)),
    ]);
  } catch (e) {
    gateError('O servidor demorou pra responder. Confere a internet e tenta de novo.');
  }
  if (!ACCOUNT.username) $('gateStatus').textContent = $('accountStatus').textContent;
  $('gatePass').value = '';
}
$('gateLogin').addEventListener('click', () => gateAccount('login'));
$('gateRegister').addEventListener('click', () => gateAccount('register'));
$('gatePass').addEventListener('keydown', (e) => { if (e.key === 'Enter') gateAccount('login'); });
$('gateNick').addEventListener('keydown', (e) => { if (e.key === 'Enter') enterAsGuest(); });
try { $('gateNick').value = localStorage.getItem('sp-nick') || ''; } catch (e) {}
paintAccount();

/* som inicial conforme configuração salva */
if (SETTINGS.muted && !AudioSys.muted) { /* AudioSys já nasce mudo; só pinta o botão */ }
{
  const sndIc = '<svg class="ic" aria-hidden="true"><use href="#i-' + (AudioSys.muted ? 'mute' : 'sound') + '"/></svg>';
  $('soundBtn').innerHTML = sndIc;
  $('soundBtnMenu').innerHTML = sndIc + (AudioSys.muted ? ' Som desligado' : ' Som ligado');
}

/* teste rápido: ?entrar=GERAL&nick=Teste entra direto na sala */
{
  const q = new URLSearchParams(location.search);
  if (q.get('entrar')) {
    $('nick').value = q.get('nick') || 'Teste';
    setTimeout(() => joinGame(q.get('entrar')), 350);
  }
}

window.__spReady = true;
