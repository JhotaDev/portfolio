import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Estação de trabalho de "O que eu faço": mesa, monitor, teclado e cadeira.
// Fica na MESMA cena do avatar (como na referência): ele já está sentado desde o topo da página,
// e a rolagem afasta a câmera e faz a mesa subir. Coordenadas locais: o avatar sentado fica na
// origem olhando para +z, com os pés em y = 0 (medidas tiradas da pose sentada do BONECO).
const ACCENT = 0x5aa8ff;
export const DESK_TOP = 1.12;                         // altura do tampo (mãos ~1,2; joelhos ~0,95)
export const MONITOR_POS = new THREE.Vector3(-0.95, DESK_TOP + 1.0, 1.3); // centro da tela

// Tela do monitor: linhas de "código" coloridas rolando, desenhadas num canvas
function makeScreen() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 320;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const colors = ['#5aa8ff', '#9cc8ff', '#e8f1ff', '#ffd479', '#7ee0ff'];
  const lines = Array.from({ length: 40 }, () => ({
    indent: Math.floor(Math.random() * 4),
    tokens: Array.from({ length: 1 + Math.floor(Math.random() * 4) }, () => ({
      w: 20 + Math.random() * 90, c: colors[Math.floor(Math.random() * colors.length)],
    })),
  }));
  let offset = 0;
  return {
    tex,
    draw(t) {
      ctx.fillStyle = '#071226';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#0d1d3a';
      ctx.fillRect(0, 0, c.width, 22);
      ['#ff6b6b', '#ffd479', '#5ee3a1'].forEach((col, i) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(14 + i * 14, 11, 4, 0, 7); ctx.fill(); });
      offset = (t * 18) % (lines.length * 18);
      for (let i = 0; i < 18; i++) {
        const idx = (Math.floor(offset / 18) + i) % lines.length;
        const y = 34 + i * 18 - (offset % 18);
        ctx.fillStyle = '#2a3f66';
        ctx.fillRect(10, y, 14, 8);
        let x = 34 + lines[idx].indent * 22;
        for (const tk of lines[idx].tokens) {
          ctx.fillStyle = tk.c;
          ctx.globalAlpha = 0.9;
          ctx.fillRect(x, y, tk.w, 8);
          x += tk.w + 10;
        }
        ctx.globalAlpha = 1;
      }
      if (Math.floor(t * 2) % 2) { ctx.fillStyle = '#e8f1ff'; ctx.fillRect(34, c.height - 30, 9, 14); }
      tex.needsUpdate = true;
    },
  };
}

// Brilho redondo no chão (luz de spot)
function floorGlow() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(220,235,255,0.85)');
  g.addColorStop(0.35, 'rgba(120,175,255,0.35)');
  g.addColorStop(1, 'rgba(90,168,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 7),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0.2, 0.01, 1);
  return mesh;
}

function buildDesk(screen) {
  const g = new THREE.Group();
  const white = new THREE.MeshPhysicalMaterial({ color: 0xf2f5fb, roughness: 0.35, clearcoat: 0.4 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x1a2236, roughness: 0.4, metalness: 0.6 });
  const black = new THREE.MeshStandardMaterial({ color: 0x0b0f18, roughness: 0.45 });
  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  };

  // Tampo na altura das mãos; os joelhos (até ~0,95) passam por baixo dele.
  // Painel frontal esconde pernas e pés; pés da mesa nos cantos
  const top = DESK_TOP;
  box(3.4, 0.1, 1.2, white, 0, top, 1.1);
  box(3.2, top - 0.4, 0.05, white, 0, (top + 0.35) / 2, 1.66);
  for (const x of [-1.6, 1.6]) for (const z of [0.6, 1.6]) box(0.08, top, 0.08, metal, x, top / 2, z);

  // Monitor à direita do avatar (lado esquerdo da tela), virado para o rosto dele
  const mon = new THREE.Group();
  mon.position.set(MONITOR_POS.x, top + 0.05, MONITOR_POS.z);
  mon.rotation.y = Math.atan2(-MONITOR_POS.x, -MONITOR_POS.z);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.04, 32), metal);
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.5, 0.05), metal);
  neck.position.y = 0.25;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.95, 0.06), black);
  frame.position.y = 0.95;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.85), new THREE.MeshBasicMaterial({ map: screen.tex, toneMapped: false }));
  panel.position.set(0, 0.95, 0.031);
  [base, neck, frame].forEach((m) => { m.castShadow = true; });
  mon.add(base, neck, frame, panel);
  // Luz azul da tela no rosto (acende na rolagem, como o "screenlight" da referência)
  const glow = new THREE.PointLight(ACCENT, 0, 4, 1.6);
  glow.position.set(0, 0.95, 0.5);
  mon.add(glow);
  g.add(mon);

  // Teclado embaixo das mãos, mouse e caneca
  const kb = box(1.4, 0.05, 0.42, black, 0, top + 0.075, 0.98);
  const keyGeo = new THREE.BoxGeometry(0.075, 0.025, 0.075);
  const keys = new THREE.InstancedMesh(keyGeo, new THREE.MeshStandardMaterial({ color: 0x26324d, roughness: 0.5 }), 15 * 4);
  const tmp = new THREE.Object3D();
  let k = 0;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 15; c++) {
    tmp.position.set(-0.6 + c * 0.086, 0.035, -0.14 + r * 0.092);
    tmp.updateMatrix();
    keys.setMatrixAt(k++, tmp.matrix);
  }
  kb.add(keys);
  const mouse = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.09, 6, 12), black);
  mouse.rotation.x = Math.PI / 2;
  mouse.scale.set(1, 1, 0.55);
  mouse.position.set(1.0, top + 0.09, 1.0);
  g.add(mouse);
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.28, 32), new THREE.MeshPhysicalMaterial({ color: ACCENT, roughness: 0.3, clearcoat: 0.6 }));
  mug.position.set(1.3, top + 0.19, 1.35);
  mug.castShadow = true;
  g.add(mug);

  return { group: g, glow };
}

// Cadeira de escritório baixa (o BONECO tem pernas curtas: o assento fica a ~0,36 do chão).
// Assento logo abaixo do quadril, encosto atrás das costas, coluna a gás e base de 5 pés.
function buildChair() {
  const g = new THREE.Group();
  const cushion = new THREE.MeshPhysicalMaterial({ color: 0x1c2740, roughness: 0.75, sheen: 0.4, sheenColor: 0x5aa8ff, sheenRoughness: 0.6 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a3348, roughness: 0.35, metalness: 0.75 });
  const black = new THREE.MeshStandardMaterial({ color: 0x0b0f18, roughness: 0.5 });
  const add = (m, x, y, z) => { m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };

  const SEAT = 0.355;                                      // topo do assento
  add(new THREE.Mesh(new RoundedBoxGeometry(1.4, 0.14, 1.1, 4, 0.06), cushion), 0, SEAT - 0.07, 0.04);
  // Encosto levemente inclinado para trás, preso por uma haste
  const back = add(new THREE.Mesh(new RoundedBoxGeometry(1.25, 1.05, 0.13, 4, 0.06), cushion), 0, 1.15, -0.7);
  back.rotation.x = -0.12;
  const rod = add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.62, 0.06), metal), 0, 0.5, -0.62);
  rod.rotation.x = -0.35;
  // Coluna a gás e base em estrela com rodinhas
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.2, 20), metal), 0, SEAT - 0.24, 0.04);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    const leg = add(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.08), metal), Math.cos(a) * 0.3, 0.09, 0.04 + Math.sin(a) * 0.3);
    leg.rotation.y = -a;
    add(new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), black), Math.cos(a) * 0.6, 0.055, 0.04 + Math.sin(a) * 0.6);
  }
  return g;
}

// Monta tudo. Devolve as partes que a rolagem anima.
export function buildStation() {
  const screen = makeScreen();
  const { group: desk, glow } = buildDesk(screen);
  const chair = buildChair();
  const floor = floorGlow();
  floor.position.set(0, 0.01, 0.5);
  const shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.45 }));
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.receiveShadow = true;

  // Spot de cima (estúdio): marca o chão e a sombra; começa apagado e acende na mesa
  const spot = new THREE.SpotLight(0xffffff, 0, 14, 0.6, 0.6, 1.5);
  spot.position.set(0.3, 8.5, 2.0);
  spot.target.position.set(0, 0, 0.6);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0005;

  const group = new THREE.Group();
  group.add(desk, chair, floor, shadowFloor, spot, spot.target);
  return { group, desk, chair, floor, shadowFloor, spot, glow, screen };
}
