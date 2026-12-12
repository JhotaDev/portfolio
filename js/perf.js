import * as THREE from 'three';

// Modo leve: celulares/tablets (toque), telas pequenas ou poucos núcleos de CPU
export const LOW =
  window.matchMedia('(pointer: coarse), (max-width: 860px)').matches ||
  (navigator.hardwareConcurrency || 8) <= 4;

// Renderer com as configurações certas para cada aparelho
export function makeRenderer(canvas, { shadows = false } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: !LOW,
    powerPreference: LOW ? 'low-power' : 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, LOW ? 1.25 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = shadows && !LOW;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

// Material "físico" (brilho de tecido, verniz) no computador; no modo leve vira o padrão,
// bem mais barato para a placa de vídeo do celular, sem os efeitos extras
const EXTRA = /^(sheen|clearcoat|transmission|iridescence|specularIntensity|specularColor|ior)/;
export function pbr(params = {}) {
  if (!LOW) return new THREE.MeshPhysicalMaterial(params);
  return new THREE.MeshStandardMaterial(Object.fromEntries(Object.entries(params).filter(([k]) => !EXTRA.test(k))));
}

// No modo leve desenha a ~30 fps (pula quadros); retorna true quando deve desenhar
export function frameGate() {
  let last = 0;
  const minGap = LOW ? 1000 / 30 : 0;
  return (now = performance.now()) => {
    if (now - last < minGap) return false;
    last = now;
    return true;
  };
}

// Compila os shaders de uma cena antes de ela aparecer na tela.
// Sem isso, o 1º quadro de cada cena trava (o navegador compila tudo na hora) — e,
// nas cenas da mesa e das redes, essa travada acontecia bem no meio da rolagem.
// Objetos invisíveis são ignorados pelo compile, então ficam visíveis só durante a compilação.
export async function precompile(renderer, scene, camera) {
  const hidden = [];
  scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  try { await renderer.compileAsync(scene, camera); } catch { renderer.compile(scene, camera); }
  for (const o of hidden) o.visible = false;
}
