import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildAvatar, surfaceZ } from './avatar.js';
import { loadGlbAvatar } from './glbAvatar.js';
import { buildStation, MONITOR_POS } from './desk.js';
import { initDuel } from './duel.js';
import { makeRenderer, frameGate, precompile } from './perf.js';
import { onFrame } from './smooth.js';
import { mouthLevel, isTalking, placeBalloon } from './chat.js';
import { I18N } from './i18n.js';

/* =====================================================================
   Avatar + mesa numa cena só (como na referência Portfolio-Website-main)
   ---------------------------------------------------------------------
   O boneco está SEMPRE sentado na cadeira. Os braços ficam soltos no Hero e no Sobre
   e só vão para o teclado (e digitam) quando a mesa aparece.
   - Hero:  a câmera mostra só do peito para cima (a mesa está escondida embaixo).
   - Sobre: close no rosto, com o avatar deslocado para a esquerda.
   - O que eu faço: a câmera se afasta, a mesa e o monitor sobem do chão,
     a tela acende e ele olha para o monitor. A imagem "gruda" no bloco
     .desk-stage e rola junto com a página até sair por cima.
   Tudo é função da posição da rolagem (como um timeline com scrub do GSAP),
   então rolar para cima desfaz a animação exatamente.
   ===================================================================== */
const canvas = document.getElementById('avatar');
const renderer = makeRenderer(canvas, { shadows: true });
renderer.toneMappingExposure = 1.05;
const gate = frameGate();

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

const key = new THREE.DirectionalLight(0xfff1e6, 2.4);
key.position.set(3, 4, 6);
const fill = new THREE.DirectionalLight(0xcfe0ff, 0.7);
fill.position.set(-5, 1, 3);
const rimL = new THREE.DirectionalLight(0x6fb0ff, 1.4);
rimL.position.set(-4, 3, -4);
const rimR = new THREE.DirectionalLight(0xffffff, 1.2);
rimR.position.set(4, 3, -3);
const hemi = new THREE.HemisphereLight(0xeaf2ff, 0x0b1a3a, 0.55);
scene.add(key, fill, rimL, rimR, hemi);
const LIGHTS = [[key, 2.4], [fill, 0.7], [rimL, 1.4], [rimR, 1.2], [hemi, 0.55]];
// Luzes "acendem" na entrada (como o turnOnLights da referência)
function lights(k) {
  const e = k * k * (3 - 2 * k);
  for (const [l, i] of LIGHTS) l.intensity = i * (0.25 + 0.75 * e);
  scene.environmentIntensity = 0.35 * e;
}

// Mesa, monitor, teclado, cadeira, chão e spot (js/desk.js)
const station = buildStation();
scene.add(station.group);

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const ease = (x) => x * x * (3 - 2 * x);
const smooth = (a, b, x) => ease(clamp((x - a) / (b - a), 0, 1));

// Boneco feito em código — usado só se models/avatar.glb não carregar (não senta: sem mesa)
function proceduralRig() {
  const avatar = buildAvatar();
  station.group.visible = false;
  avatar.root.position.y = 1.6;
  return {
    root: avatar.root,
    headWorld: (out) => avatar.head.getWorldPosition(out),
    update(cur, t, dt, blink) {
      const breath = Math.sin(t * 1.7);
      avatar.torso.rotation.y = cur.torso;
      avatar.torso.position.y = breath * 0.012;
      avatar.neckPivot.rotation.set(cur.neckX, cur.neckY, 0);
      avatar.headPivot.rotation.set(cur.headX + breath * 0.008, cur.headY, cur.roll);
      for (const eye of avatar.eyes) {
        // Olhos ovais deslizam sobre o rosto na direção do cursor
        const x = eye.base.x + cur.eyeY * 0.07;
        const y = eye.base.y - cur.eyeX * 0.06;
        eye.group.position.set(x, y, surfaceZ(x, y) - 0.015);
        eye.group.rotation.set(-y * 0.4, x * 0.6, 0);
        eye.group.scale.y = 1 - 0.9 * blink;
      }
      // Sobrancelhas sobem levemente ao olhar para cima
      const browLift = clamp(-cur.headX, 0, 0.5) * 0.1;
      for (const b of avatar.brows) b.position.y = damp(b.position.y, browLift, 6, dt);
    },
  };
}

let rig = null;

/* ---------- Medidas da página (só no resize/load, nunca a cada quadro) ---------- */
const about = document.getElementById('sobre');
const deskStage = document.querySelector('.desk-stage'); // onde a mesa aparece em "O que eu faço"
const page = { W: 1, H: 1, aboutTop: 1, stageTop: 0, stageLeft: 0, stageW: 1, stageH: 1 };

function measure() {
  const W = canvas.clientWidth || window.innerWidth;
  const H = canvas.clientHeight || window.innerHeight;
  // Redimensionar o canvas apaga o quadro: só faz quando o tamanho mudou de verdade
  if (W !== page.W || H !== page.H) {
    page.W = W; page.H = H;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }
  page.aboutTop = Math.max(1, about.offsetTop);
  const r = deskStage.getBoundingClientRect();
  page.stageTop = r.top + window.scrollY;
  page.stageLeft = r.left;
  page.stageW = Math.max(1, r.width);
  page.stageH = Math.max(1, r.height);
}
window.addEventListener('resize', measure);
window.addEventListener('load', measure);
// Fontes/imagens podem mudar a altura das seções depois de carregar
new ResizeObserver(() => measure()).observe(document.body);

/* ---------- Enquadramentos da câmera ---------- */
// Cada enquadramento = ponto olhado (look), direção da câmera (dir), distância (dist)
// e em que ponto da tela (cx, cy, em px) esse ponto aparece. A troca entre eles é só interpolação.
const head0 = new THREE.Vector3();   // centro da cabeça com ele sentado e parado
const tanHalf = () => Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
// Distância para caber uma caixa (w × h) dentro de uma área de (areaW × areaH) px do canvas
function fit(w, h, areaW, areaH) {
  const fh = (h / 2) / (tanHalf() * (areaH / page.H));
  const fw = (w / 2) / (tanHalf() * camera.aspect * (areaW / page.W));
  return Math.max(fh, fw);
}
const HERO_DIR = new THREE.Vector3(0, 0.06, 1).normalize();
const ABOUT_DIR = new THREE.Vector3(0, 0.08, 1).normalize();
const DESK_DIR = new THREE.Vector3(-0.48, 0.42, 0.82).normalize(); // de frente-esquerda, de cima
const DESK_LOOK = new THREE.Vector3(0, 1.7, 0.45);                  // centro da mesa + boneco

const HERO_DOWN = 0.08; // quanto o boneco desce na tela inicial (fração da altura da tela)
const TALK_DOWN = 0.17; // na conversa desce mais um pouco, para o balão caber em cima da cabeça
let talk = 0;           // 0 = normal, 1 = conversando
const portrait = () => camera.aspect < 0.9;
function heroShot(out) {
  out.dir.copy(HERO_DIR);
  out.cx = page.W / 2;
  if (portrait()) {
    // Celular em pé: busto de perto (rosto + ombros). Afastar para caber o corpo todo mostrava
    // as pernas dobradas e a cadeira, com o boneco pequeno no meio da tela
    out.look.copy(head0);
    out.dist = fit(1.9, 0, page.W, page.H);
    out.cy = page.H * (0.5 + 0.12 * talk); // cabeça no meio: o balão cabe entre ela e o nome
    return;
  }
  // Do peito até o cabelo
  const top = head0.y + 0.85, bottom = head0.y - 1.6;
  out.look.set(head0.x, (top + bottom) / 2, head0.z);
  out.dist = Math.max(fit(0, (top - bottom) * 1.05, page.W, page.H), fit(2.6 * 1.15, 0, page.W, page.H));
  out.cy = page.H * (0.5 + HERO_DOWN + TALK_DOWN * talk);
}
function aboutShot(out) {
  out.look.set(head0.x, head0.y - 0.05, head0.z);
  out.dir.copy(ABOUT_DIR);
  // Close: a cabeça ocupa ~metade da altura (no celular em pé, limitado pela largura)
  out.dist = Math.max(fit(0, 2.5, page.W, page.H), fit(1.7, 0, page.W, page.H));
  // Em telas largas o rosto vai para a esquerda (o texto do "Sobre" fica à direita)
  out.cx = portrait() ? page.W / 2 : page.W * 0.26;
  out.cy = page.H / 2;
}
function deskShot(out, scrollY) {
  out.look.copy(DESK_LOOK);
  out.dir.copy(DESK_DIR);
  out.dist = fit(4.4, 4.4, page.stageW, page.stageH);
  // Centro do bloco .desk-stage na tela: acompanha a rolagem, então a mesa rola com a página
  out.cx = page.stageLeft + page.stageW / 2;
  out.cy = page.stageTop - scrollY + page.stageH / 2;
}
const hairTop = new THREE.Vector3(); // de onde sai o balão de fala
const shot = () => ({ look: new THREE.Vector3(), dir: new THREE.Vector3(), dist: 1, cx: 0, cy: 0 });
const A = shot(), B = shot(), C = shot(), cam = shot();
function mix(out, a, b, t) {
  out.look.lerpVectors(a.look, b.look, t);
  out.dir.lerpVectors(a.dir, b.dir, t).normalize();
  out.dist = lerp(a.dist, b.dist, t);
  out.cx = lerp(a.cx, b.cx, t); out.cy = lerp(a.cy, b.cy, t);
}
function applyCamera(s) {
  camera.position.copy(s.look).addScaledVector(s.dir, s.dist);
  camera.lookAt(s.look);
  // Desloca a imagem para o ponto olhado cair em (cx, cy)
  const ox = page.W / 2 - s.cx, oy = page.H / 2 - s.cy;
  if (Math.abs(ox) > 0.5 || Math.abs(oy) > 0.5) camera.setViewOffset(page.W, page.H, ox, oy, page.W, page.H);
  else camera.clearViewOffset();
}

/* ---------- Progresso da rolagem ---------- */
// z: hero → "Sobre" (0..1) · d: "Sobre" → mesa (0..1) · out: mesa saindo por cima (1 = visível)
const prog = { z: 0, d: 0, vis: 1 };
function progress(y) {
  const vh = page.H;
  prog.z = ease(clamp(y / page.aboutTop, 0, 1));
  const top = page.stageTop - y;                  // topo do bloco da mesa na tela
  const start = vh * 1.05, end = vh / 2 - page.stageH / 2;
  prog.d = clamp((start - top) / Math.max(1, start - end), 0, 1);
  prog.vis = clamp((top + page.stageH + vh * 0.05) / (vh * 0.3), 0, 1);
}

let heroOut = -1, avatarOpacity = -1;
function cssVars(y) {
  const ho = Math.round(clamp(y / (page.H * 0.45), 0, 1) * 1000) / 1000;
  if (ho !== heroOut) { heroOut = ho; document.documentElement.style.setProperty('--hero-out', ho); }
  const op = Math.round(prog.vis * 1000) / 1000;
  if (op !== avatarOpacity) { avatarOpacity = op; canvas.style.setProperty('--avatar-opacity', op); }
}

/* ---------- Seguir o mouse ---------- */
// O cursor vira uma posição normalizada (-1..1) e o ângulo vem da distância entre ele e a
// cabeça NA TELA (estável com zoom e deslocamento). Somado à direção da câmera: assim, mesmo
// com a câmera de lado (mesa), ele olha "para fora da tela", na direção do cursor.
const pointer = new THREE.Vector2();
let lastMove = -Infinity;
let pointerInside = false;
const now = () => performance.now() / 1000;

function onPointer(x, y) {
  pointer.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  lastMove = now();
  pointerInside = true;
}
window.addEventListener('pointermove', (e) => onPointer(e.clientX, e.clientY), { passive: true });
window.addEventListener('touchmove', (e) => onPointer(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
// No toque, depois de soltar o dedo ele volta a "olhar sozinho" em ~1,5 s
window.addEventListener('touchend', () => { lastMove = now() - 4.5; }, { passive: true });
document.documentElement.addEventListener('pointerleave', () => { pointerInside = false; });

const headPos = new THREE.Vector3();
const MAX_YAW = 0.8, MIN_PITCH = -0.5, MAX_PITCH = 0.5;
// Para onde ele olha quando está "trabalhando": o centro da tela do monitor
const MONITOR_YAW = Math.atan2(MONITOR_POS.x, MONITOR_POS.z);

const look = { yaw: 0, pitch: 0 };       // alvo
const cur = {                            // valores suavizados
  torso: 0, neckY: 0, neckX: 0, headY: 0, headX: 0, roll: 0, eyeY: 0, eyeX: 0,
};

function updateTarget(t, d) {
  const idle = !pointerInside || now() - lastMove > 6;
  if (idle) {
    // Parado: olhar "vivo" no topo; na mesa, olha o monitor com pequenas variações (lendo)
    const wanderYaw = Math.sin(t * 0.35) * 0.22 + Math.sin(t * 0.83) * 0.06;
    const wanderPitch = Math.sin(t * 0.5 + 1) * 0.06 - 0.02;
    const monPitch = Math.atan2(head0.y - MONITOR_POS.y, Math.hypot(MONITOR_POS.x - head0.x, MONITOR_POS.z - head0.z));
    look.yaw = lerp(wanderYaw, MONITOR_YAW + Math.sin(t * 0.9) * 0.06 + Math.sin(t * 2.3) * 0.02, d);
    look.pitch = lerp(wanderPitch, monPitch + Math.sin(t * 1.3) * 0.03, d);
    return;
  }
  rig.headWorld(headPos);
  // Direção da câmera vista da cabeça (olhar para ela = olhar para quem está na tela)
  const camYaw = Math.atan2(camera.position.x - headPos.x, camera.position.z - headPos.z);
  const camPitch = -Math.atan2(camera.position.y - headPos.y, Math.hypot(camera.position.x - headPos.x, camera.position.z - headPos.z));
  headPos.project(camera);                // onde a cabeça está na tela (-1..1)
  const dx = pointer.x - headPos.x;
  const dy = pointer.y - headPos.y;
  // Curva suave (tanh): responde rápido perto do rosto e satura sem "travar" nas bordas
  look.yaw = clamp(camYaw + Math.tanh(dx * 1.1) * MAX_YAW, -1.1, 1.1);
  look.pitch = clamp(camPitch * 0.6 - Math.tanh(dy * 1.2) * 0.55, MIN_PITCH, MAX_PITCH);
}

/* ---------- Piscar ---------- */
let nextBlink = 1.5, blinkStart = -1;
const BLINK = 0.17;
function blinkAmount(t) {
  if (blinkStart < 0 && t > nextBlink) {
    blinkStart = t;
    nextBlink = t + 2 + Math.random() * 3.5;
    if (Math.random() < 0.18) nextBlink = t + 0.28; // piscada dupla
  }
  if (blinkStart < 0) return 0;
  const p = (t - blinkStart) / BLINK;
  if (p >= 1) { blinkStart = -1; return 0; }
  return Math.sin(Math.PI * p);
}

/* ---------- Boca ---------- */
// Na conversa (js/chat.js) a boca segue a voz. Fora dela, "fala" sozinho em frases curtas, com pausas.
let talkFrom = 2, talkTo = 4, mouth = 0;
function mouthTarget(t) {
  const voice = mouthLevel();
  if (voice !== null) return voice;
  if (t > talkTo) {
    talkFrom = t + 3 + Math.random() * 4;             // silêncio: 3 a 7 s
    talkTo = talkFrom + 1.2 + Math.random() * 1.6;    // frase: 1,2 a 2,8 s
  }
  if (t < talkFrom) return 0;
  // Sílabas: duas ondas de ritmos diferentes, para não parecer mecânico
  return Math.max(0, Math.sin(t * 15) * 0.55 + Math.sin(t * 9.3 + 1) * 0.45);
}

/* ---------- Loop ---------- */
const clock = new THREE.Clock(false);
let intro = 0, baseY = 0, lastY = -1, lastScreen = 0, flicker = 1, nextFlicker = 0;
const ARM = 1.1; // braços à frente (rad): base das mãos em ~1,22 = em cima das teclas

function tick() {
  const y = window.scrollY;
  const moving = y !== lastY;
  lastY = y;
  // Modo leve (celular): ~30 fps — mas nunca pula quadro enquanto a página rola,
  // senão a mesa ficaria "atrasada" em relação ao texto
  if (!moving && !gate()) return;
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  progress(y);
  cssVars(y);
  if (prog.vis <= 0) return;              // a mesa já saiu da tela: não gasta nada
  const { z, d } = prog;

  // Câmera: hero → Sobre → mesa (o voo da câmera é a própria "transição")
  talk = damp(talk, isTalking() ? 1 : 0, 5, dt);
  heroShot(A); aboutShot(B); deskShot(C, y);
  mix(cam, A, B, z);
  mix(cam, cam, C, ease(d));
  applyCamera(cam);
  camera.updateMatrixWorld();
  hairTop.set(head0.x, head0.y + 0.74, head0.z).project(camera);
  placeBalloon((hairTop.x + 1) / 2 * page.W, (1 - hairTop.y) / 2 * page.H);

  // Mesa e monitor sobem do chão; spot, chão e tela acendem (como o monitor da referência)
  const rise = smooth(0.1, 0.7, d);
  station.desk.visible = rise > 0.001;
  station.desk.position.y = -(1 - rise) * 2.6;
  const on = smooth(0.3, 0.9, d);
  station.spot.intensity = 45 * on;
  renderer.shadowMap.autoUpdate = on > 0;  // sombra só é recalculada com o spot aceso
  station.floor.material.opacity = on;
  station.shadowFloor.material.opacity = 0.45 * on;
  // Tela acende e pisca levemente (luz azul no rosto)
  if (t > nextFlicker) { flicker = 0.8 + Math.random() * 0.2; nextFlicker = t + 0.08 + Math.random() * 0.25; }
  station.glow.intensity = 6 * smooth(0.55, 1, d) * flicker;
  if (d > 0 && t - lastScreen > 0.08) { station.screen.draw(t); lastScreen = t; }

  updateTarget(t, d);
  cur.torso = damp(cur.torso, look.yaw * 0.18 * (1 - 0.6 * d), 2.5, dt);
  cur.neckY = damp(cur.neckY, look.yaw * 0.35, 4, dt);
  cur.neckX = damp(cur.neckX, look.pitch * 0.35, 4, dt);
  cur.headY = damp(cur.headY, look.yaw * 0.6, 6, dt);
  cur.headX = damp(cur.headX, look.pitch * 0.75, 6, dt);
  cur.roll = damp(cur.roll, -look.yaw * 0.1 + (cur.headY - look.yaw * 0.58) * 0.25, 5, dt);
  cur.eyeY = damp(cur.eyeY, look.yaw * 0.42, 16, dt);
  cur.eyeX = damp(cur.eyeX, look.pitch * 0.35, 16, dt);
  rig.update(cur, t, dt, blinkAmount(t));
  mouth = damp(mouth, mouthTarget(t), 22, dt);
  rig.setMouth?.(mouth);

  // Braços: soltos no topo; vão à frente antes de a mesa chegar e só digitam com ela no lugar
  const reach = ARM * smooth(0, 0.35, d);
  const typing = smooth(0.7, 1, d);
  const burst = 0.55 + 0.45 * Math.sin(t * 0.7);
  const tap = (ph) => Math.max(0, Math.sin(t * 13 + ph)) * 0.05 * burst * typing;
  rig.setPose?.(1, reach + tap(0), reach + tap(2.1));

  intro = damp(intro, 1, 2.2, dt);
  lights(intro);
  rig.root.position.y = baseY - (1 - intro) * 0.25; // sobe um pouco na entrada

  renderer.render(scene, camera);
}

// Usa models/avatar.glb se existir; senão, o boneco feito em código
loadGlbAvatar()
  .catch((err) => {
    console.info('models/avatar.glb não carregado, usando o boneco padrão.', err?.message ?? err);
    return proceduralRig();
  })
  .then(async (r) => {
    rig = r;
    rig.setPose?.(1, 0, 0);
    baseY = rig.root.position.y;
    rig.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(rig.root);
    scene.updateMatrixWorld(true);
    rig.headWorld(head0);
    measure();
    progress(window.scrollY);
    lights(0);
    // Compila os shaders antes do 1º quadro (a referência faz o mesmo): sem isso o navegador
    // trava alguns décimos de segundo bem na hora em que o boneco aparece
    heroShot(A); applyCamera(A);
    await precompile(renderer, scene, camera);
    document.body.classList.add('ready');
    clock.start();
    onFrame(tick);
  });

// Cena das redes: LinkedIn × TikTok puxados por cordas ("Redes")
// Só monta quando a pessoa chega perto da seção (são mais dois bonecos): assim a abertura da página fica leve
const redes = document.getElementById('redes');
const startDuel = new IntersectionObserver(([e]) => {
  if (!e.isIntersecting) return;
  startDuel.disconnect();
  initDuel(redes).catch((err) => console.info('Cena das redes indisponível:', err?.message ?? err));
}, { rootMargin: '150% 0px' });
startDuel.observe(redes);

/* ---------- Idioma (traduções em js/i18n.js) ---------- */
function applyLang(lang) {
  if (!I18N[lang]) lang = 'pt';
  document.documentElement.lang = { pt: 'pt-BR', en: 'en', es: 'es' }[lang];
  const t = I18N[lang];
  document.querySelectorAll('[data-i18n]').forEach((el) => { if (t[el.dataset.i18n] != null) el.textContent = t[el.dataset.i18n]; });
  document.querySelectorAll('[data-i18n-html]').forEach((el) => { if (t[el.dataset.i18nHtml] != null) el.innerHTML = t[el.dataset.i18nHtml]; });
  // Avisa sections.js para refazer o texto do 'Sobre mim' palavra por palavra
  window.dispatchEvent(new CustomEvent('langchange', { detail: lang }));
  document.querySelectorAll('[data-lang]').forEach((b) => b.classList.toggle('active', b.dataset.lang === lang));
  try { localStorage.setItem('lang', lang); } catch {}
}

// Troca com cortina: sobe cobrindo a tela com a sigla, troca os textos e sai por cima
const curtain = document.querySelector('.lang-curtain');
let switching = false;
function setLang(lang) {
  if (switching || document.documentElement.lang.startsWith(lang)) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return applyLang(lang);
  switching = true;
  curtain.querySelector('span').textContent = lang.toUpperCase();
  curtain.classList.remove('leave');
  void curtain.offsetWidth;
  curtain.classList.add('enter');
  setTimeout(() => {
    applyLang(lang);
    curtain.classList.replace('enter', 'leave');
    setTimeout(() => { curtain.classList.remove('leave'); switching = false; }, 600);
  }, 850);
}
document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
try { applyLang(localStorage.getItem('lang') || 'pt'); } catch { applyLang('pt'); }

/* ---------- Tema ---------- */
const themeBtn = document.querySelector('.theme-toggle');
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('theme', theme); } catch {}
}
themeBtn.addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
try { setTheme(localStorage.getItem('theme') || 'dark'); } catch { setTheme('dark'); }
