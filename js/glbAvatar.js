import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { customizeBoneco } from './boneco.js';

// Valores ajustados para o modelo "BONECO" (models/avatar.glb)
export const MODEL_CONFIG = {
  url: 'models/avatar.glb',
  height: 4,        // altura normalizada do modelo na cena
  neck: 0.73,       // altura do pescoço (0 = pés, 1 = topo da cabeça) — tudo acima disso gira com o mouse
  blend: 0.012,     // suavidade da "dobra" no pescoço (fração da altura)
  showFrom: 0.5,    // parte mais baixa visível (0.5 ≈ da cintura para cima; 0 = corpo inteiro)
  headroom: 0.12,   // espaço acima da cabeça (para o cabelo)
  rotationY: 0,     // gire se o modelo vier de lado ou de costas (ex.: Math.PI)
  customize: customizeBoneco, // cores, cabelo e boca específicos deste modelo
  // Pose sentada (o modelo não tem esqueleto: as pernas e os braços dobram no shader).
  // Medidas em unidades da cena (altura 4), tiradas dos vértices do BONECO.
  sit: {
    hip: [1.45, 0.0], hipBlend: 0.18,     // altura/profundidade do quadril e suavidade da dobra
    knee: [0.82, 0.02], kneeBlend: 0.14,  // joelho
    shoulder: [0.6, 2.42, -0.04],         // ombro (x, y, z) — os braços giram em volta dele
    armIn: 0.35,                          // braços fechando para dentro (mãos no teclado)
    drop: 0.65,                           // quanto o corpo desce para os pés tocarem o chão
  },
};

const f = (n) => Number(n).toFixed(4);

// Injeta no shader (1) a pose sentada e (2) a rotação da cabeça em torno do pescoço.
// Funciona em malhas sem esqueleto: cada vértice é dobrado conforme a altura em que está.
function sitGLSL(c) {
  return `
uniform float uSit;
uniform vec2 uArm;
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
// Braços: tudo que está para fora do tronco, abaixo do ombro. O limite segue o vão medido
// entre pernas/short (|x| <= 0,64) e braços/mãos (|x| >= 0,68–0,77) em cada altura,
// para a barra do short e as botas nunca serem puxadas junto com os braços.
float armWeight(vec3 p) {
  float th = mix(0.70, 0.59, clamp((p.y - 1.35) / 0.6, 0.0, 1.0));
  th = mix(th, 0.47, clamp((p.y - 1.95) / 0.35, 0.0, 1.0));
  return smoothstep(th - 0.03, th + 0.03, abs(p.x)) * (1.0 - smoothstep(2.35, 2.6, p.y));
}
// Dobra o ângulo (e não a posição): a articulação fica curva, sem "murchar"
void sitPose(vec3 p0, inout vec3 p, inout vec3 n) {
  if (uSit <= 0.0) return;
  float wa = armWeight(p0), wl = 1.0 - wa;
  float wk = (1.0 - smoothstep(${f(c.knee[0] - c.kneeBlend)}, ${f(c.knee[0] + c.kneeBlend)}, p0.y)) * wl;
  float wh = (1.0 - smoothstep(${f(c.hip[0] - c.hipBlend)}, ${f(c.hip[0] + c.hipBlend)}, p0.y)) * wl;
  vec3 pk = vec3(0.0, ${f(c.knee[0])}, ${f(c.knee[1])});
  vec3 ph = vec3(0.0, ${f(c.hip[0])}, ${f(c.hip[1])});
  mat3 rk = rotX(1.5708 * uSit * wk);   // canela volta a ficar na vertical
  p = pk + rk * (p - pk); n = rk * n;
  mat3 rh = rotX(-1.5708 * uSit * wh);  // coxa vai para a frente (90°)
  p = ph + rh * (p - ph); n = rh * n;
  if (wa > 0.0) {
    float sg = p0.x > 0.0 ? 1.0 : -1.0;
    vec3 ps = vec3(sg * ${f(c.shoulder[0])}, ${f(c.shoulder[1])}, ${f(c.shoulder[2])});
    float fwd = p0.x > 0.0 ? uArm.x : uArm.y;
    // As mãos só fecham para dentro conforme o braço vai à frente: com fwd = 0 ele fica solto ao lado
    float k = clamp(fwd / 1.1, 0.0, 1.0);
    mat3 ra = rotX(-fwd * uSit * wa) * rotZ(-sg * ${f(c.armIn)} * k * k * uSit * wa);
    p = ps + ra * (p - ps); n = ra * n;
  }
}`;
}

function patchMaterial(mat, uniforms, cfg) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform mat3 uHeadRot;
uniform vec3 uPivot;
uniform float uNeckY;
uniform float uBlend;
float headWeight(vec3 p) { return smoothstep(uNeckY - uBlend, uNeckY + uBlend, p.y); }
${sitGLSL(cfg.sit)}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
{ vec3 sp = position; sitPose(position, sp, objectNormal); }
objectNormal = normalize(mix(objectNormal, uHeadRot * objectNormal, headWeight(position)));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{ vec3 sn = vec3(0.0, 1.0, 0.0); sitPose(position, transformed, sn); }
transformed = mix(transformed, uPivot + uHeadRot * (transformed - uPivot), headWeight(position));`);
  };
  mat.needsUpdate = true;
}

// O mesmo arquivo é usado por várias cenas: baixa e decodifica uma vez só.
// Cada avatar clona as geometrias e cria materiais próprios, então compartilhar o glTF é seguro.
const gltfCache = new Map();
const loader = new GLTFLoader();
const draco = new DRACOLoader();
draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.164.1/examples/jsm/libs/draco/gltf/');
loader.setDRACOLoader(draco);
function loadGltf(url) {
  if (!gltfCache.has(url)) gltfCache.set(url, loader.loadAsync(url));
  return gltfCache.get(url);
}

export async function loadGlbAvatar(cfg = MODEL_CONFIG) {
  const gltf = await loadGltf(cfg.url);

  // Junta todas as malhas num mesmo espaço (pés em y = 0, centralizado, altura = cfg.height)
  gltf.scene.updateMatrixWorld(true);
  const meshes = [];
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld).rotateY(cfg.rotationY);
    meshes.push(new THREE.Mesh(geo, o.material));
  });
  const box = new THREE.Box3();
  meshes.forEach((m) => { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); });
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const s = cfg.height / size.y;
  meshes.forEach((m) => m.geometry.translate(-center.x, -box.min.y, -center.z).scale(s, s, s));

  // Pivô do pescoço: média dos vértices na altura do pescoço
  const H = cfg.height, neckY = cfg.neck * H;
  const pivot = new THREE.Vector3(0, neckY, 0);
  let n = 0;
  for (const m of meshes) {
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getY(i) - neckY) < 0.015 * H) { pivot.x += p.getX(i); pivot.z += p.getZ(i); n++; }
    }
  }
  if (n) { pivot.x /= n; pivot.z /= n; }

  // Objetos extras presos à cabeça (cabelo, boca...) giram junto com ela, em torno do pescoço
  const headGroup = new THREE.Group();
  headGroup.position.copy(pivot);
  const addToHead = (obj) => {
    const holder = new THREE.Group();
    holder.position.copy(pivot).negate();
    holder.add(obj);
    headGroup.add(holder);
  };
  // Objetos presos ao corpo (roupas) ficam parados quando a cabeça gira
  const bodyGroup = new THREE.Group();
  const addToBody = (obj) => bodyGroup.add(obj);
  const extras = await cfg.customize?.({ meshes, H, addToHead, addToBody, loader });

  const uniforms = {
    uHeadRot: { value: new THREE.Matrix3() },
    uPivot: { value: pivot },
    uNeckY: { value: neckY },
    uBlend: { value: cfg.blend * H },
    uSit: { value: 0 },
    uArm: { value: new THREE.Vector2(1, 1) },
  };
  const patched = new Set();
  const model = new THREE.Group();
  // A sombra usa um material próprio: ele recebe a mesma deformação, senão a sombra no chão
  // sairia em pé (e com a cabeça parada) enquanto o boneco está sentado
  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  patchMaterial(depthMat, uniforms, cfg);
  for (const m of meshes) {
    for (const mat of [m.material].flat()) {
      if (!patched.has(mat)) { patchMaterial(mat, uniforms, cfg); patched.add(mat); }
    }
    m.customDepthMaterial = depthMat;
    m.frustumCulled = false;
    model.add(m);
  }
  model.add(headGroup, bodyGroup);
  const root = new THREE.Group();
  root.add(model);

  const headCenter = new THREE.Vector3(pivot.x, neckY + (H - neckY) * 0.5, pivot.z);
  headGroup.updateMatrixWorld(true);
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const m4 = new THREE.Matrix4();

  return {
    root,
    headWorld: (out) => model.localToWorld(out.copy(headCenter)),
    frame(aspect, fov) {
      const bottom = cfg.showFrom * H, top = H * (1 + (cfg.headroom ?? 0.03));
      const half = Math.tan(THREE.MathUtils.degToRad(fov / 2));
      const fitH = ((top - bottom) / 2) / half * 1.05;
      const fitW = (size.x * s / 2) / (half * aspect) * 1.15;
      const lookY = (top + bottom) / 2;
      return { camY: lookY + 0.1, lookY, dist: Math.max(fitH, fitW) + pivot.z };
    },
    // Close-up de cabeça e ombros (seção "Sobre")
    close(aspect, fov) {
      const half = Math.tan(THREE.MathUtils.degToRad(fov / 2));
      // Margem suficiente para o cabelo não ser cortado no topo
      const span = (H - neckY) * 2.9;
      const lookY = neckY + (H - neckY) * 0.45;
      return { camY: lookY + 0.15, lookY, dist: (span / 2) / half + pivot.z };
    },
    // Boca: 0 = fechada (só o risco), 1 = toda aberta
    setMouth: (open) => extras?.setMouth?.(open),
    // Pose: sit 0 = em pé, 1 = sentado; armL/armR = quanto cada braço vai para a frente (rad)
    setPose(sit, armL = 1, armR = 1) {
      uniforms.uSit.value = sit;
      uniforms.uArm.value.set(armL, armR);
      model.position.y = -cfg.sit.drop * sit;
    },
    update(cur, t) {
      euler.set(cur.neckX + cur.headX, cur.neckY + cur.headY, cur.roll);
      uniforms.uHeadRot.value.setFromMatrix4(m4.makeRotationFromEuler(euler));
      headGroup.quaternion.setFromEuler(euler);
      model.rotation.y = cur.torso;
      model.scale.y = 1 + Math.sin(t * 1.7) * 0.004;
    },
  };
}
