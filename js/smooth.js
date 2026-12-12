import Lenis from 'lenis';

// Rolagem suave com inércia (mesma ideia do ScrollSmoother da referência, mas gratuito).
// O Lenis move o scroll nativo da janela: window.scrollY, position: sticky e os
// eventos 'scroll' continuam funcionando — as cenas não precisam saber que ele existe.
// No toque (celular) a rolagem continua nativa; com "reduzir movimento" ele fica desligado.
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const lenis = reduce ? null : new Lenis({
  lerp: 0.085,          // quanto menor, mais "macia" a desaceleração
  wheelMultiplier: 0.9,
  smoothWheel: true,
  syncTouch: false,
});

// Um único requestAnimationFrame para a página: primeiro a rolagem anda, depois as cenas
// desenham com o scroll JÁ atualizado. Com loops separados, a ordem varia de quadro para
// quadro e a cena 3D fica 1 quadro atrás da página (a mesa "treme" em relação ao texto).
const frameCallbacks = [];
export function onFrame(cb) { frameCallbacks.push(cb); }

function raf(time) {
  lenis?.raf(time);
  for (const cb of frameCallbacks) cb(time);
  requestAnimationFrame(raf);
}
requestAnimationFrame(raf);

// Rola até y (px) com aceleração/desaceleração suave
export function scrollToY(y) {
  if (!lenis) { window.scrollTo(0, y); return; }
  const dist = Math.abs(y - window.scrollY);
  lenis.scrollTo(y, {
    duration: Math.min(1.8, Math.max(0.8, 0.6 + dist * 0.00012)),
    easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  });
}
