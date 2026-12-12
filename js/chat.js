import { scrollToY } from './smooth.js';

// Conversa com o boneco, por voz ou texto: ele responde num balão de fala em cima da cabeça.
// Com CHAT_URL preenchido, a resposta e a voz vêm do Google, passando pela AWS (passo a passo em aws/GUIA.md).
// Vazio, fora do ar ou sem crédito: usa as respostas prontas abaixo e a voz do próprio navegador.
const CHAT_URL = 'https://4hcwrsce7pign3p5vyuvimzkmy0zpqbx.lambda-url.us-east-1.on.aws/';

const VOICE_LANG = { pt: 'pt-BR', en: 'en-US', es: 'es-MX' };
const TEXT = {
  pt: {
    open: 'Fale comigo', close: 'Encerrar conversa',
    hello: 'Oi! Eu sou o avatar do João. Pergunte sobre a carreira, os projetos ou as tecnologias dele.',
    ask: 'Escreva sua pergunta', send: 'Enviar', mic: 'Falar', listening: 'Ouvindo…', thinking: 'Pensando…',
    soundOn: 'Ligar voz', soundOff: 'Desligar voz', note: 'Respostas geradas por IA podem conter erros.',
    limit: 'Já respondi muitas perguntas hoje! Para falar com o João, use a seção Contato.',
    unknown: 'Essa eu não sei responder. Você pode falar direto com o João pela seção Contato.',
    micError: 'Não consegui ouvir. Confira a permissão do microfone ou escreva a pergunta.',
    ready: [
      ['O que o João faz hoje?', /faz|trabalh|ita[uú]|est[aá]gi|hoje|carreira|experi/i, 'O João é estagiário de Análise de Dados e Produtos no Itaú, Google Student Ambassador e fundador da CriArt Vieira. Ele também estuda Engenharia de Software na FIAP.'],
      ['Quais projetos ele já fez?', /projeto|studycam|orbit|app|pr[eê]mio/i, 'Os destaques são o StudyCam AI, um app de estudos com IA publicado na Google Play, e o OrbitCore, a sonda que venceu o Global Solution 2026 da FIAP.'],
      ['Quais tecnologias ele usa?', /tecnolog|linguag|python|sql|aws|ferrament|sabe/i, 'Principalmente Python, SQL e AWS. Ele também trabalha com Power BI, Excel com VBA, Java e JavaScript.'],
      ['Como falo com ele?', /contat|falar|e-?mail|linkedin|contrat/i, 'Vá até a seção Contato, no fim da página, ou chame no LinkedIn: jhotadev.'],
    ],
  },
  en: {
    open: 'Talk to me', close: 'End conversation',
    hello: "Hi! I'm João's avatar. Ask me about João's career, projects or tech stack.",
    ask: 'Type your question', send: 'Send', mic: 'Speak', listening: 'Listening…', thinking: 'Thinking…',
    soundOn: 'Turn voice on', soundOff: 'Turn voice off', note: 'AI-generated answers may contain mistakes.',
    limit: "I've answered a lot of questions today! To reach João, use the Contact section.",
    unknown: "I don't know that one. You can reach João directly in the Contact section.",
    micError: "I couldn't hear you. Check the microphone permission or type your question.",
    ready: [
      ['What does João do today?', /\bdo\b|work|ita[uú]|intern|today|career|experience/i, 'João is a Data and Product Analytics intern at Itaú, a Google Student Ambassador and the founder of CriArt Vieira, while studying Software Engineering at FIAP.'],
      ['Which projects are there?', /project|studycam|orbit|app|award/i, 'The highlights are StudyCam AI, an AI study app available on Google Play, and OrbitCore, the probe that won the FIAP Global Solution 2026.'],
      ['Which technologies?', /tech|language|python|sql|aws|tool|stack/i, 'Mostly Python, SQL and AWS, plus Power BI, Excel with VBA, Java and JavaScript.'],
      ['How do I get in touch?', /contact|touch|e-?mail|linkedin|hire/i, 'Go to the Contact section at the end of the page, or look for jhotadev on LinkedIn.'],
    ],
  },
  es: {
    open: 'Habla conmigo', close: 'Terminar conversación',
    hello: '¡Hola! Soy el avatar de João. Pregúntame por su carrera, sus proyectos o sus tecnologías.',
    ask: 'Escribe tu pregunta', send: 'Enviar', mic: 'Hablar', listening: 'Escuchando…', thinking: 'Pensando…',
    soundOn: 'Activar voz', soundOff: 'Desactivar voz', note: 'Las respuestas de IA pueden contener errores.',
    limit: '¡Ya respondí muchas preguntas hoy! Para hablar con João, usa la sección Contacto.',
    unknown: 'Esa no la sé responder. Puedes hablar con João en la sección Contacto.',
    micError: 'No pude oírte. Revisa el permiso del micrófono o escribe la pregunta.',
    ready: [
      ['¿Qué hace João hoy?', /hace|trabaj|ita[uú]|hoy|carrera|experien/i, 'João es practicante de Análisis de Datos y Productos en Itaú, Google Student Ambassador y fundador de CriArt Vieira. También estudia Ingeniería de Software en FIAP.'],
      ['¿Qué proyectos tiene?', /proyecto|studycam|orbit|app|premio/i, 'Destacan StudyCam AI, una app de estudio con IA publicada en Google Play, y OrbitCore, la sonda que ganó la Global Solution 2026 de FIAP.'],
      ['¿Qué tecnologías usa?', /tecnolog|lenguaj|python|sql|aws|herramient/i, 'Principalmente Python, SQL y AWS. También Power BI, Excel con VBA, Java y JavaScript.'],
      ['¿Cómo lo contacto?', /contact|hablar|correo|e-?mail|linkedin/i, 'Ve a la sección Contacto, al final de la página, o búscalo en LinkedIn como jhotadev.'],
    ],
  },
};

let lang = 'pt', isOpen = false, busy = false, sound = true;
let history = [];        // o que já foi dito, para a IA entender o contexto
let request = 0;         // muda ao fechar ou trocar de idioma: respostas atrasadas são ignoradas
const T = () => TEXT[lang];

/* ---------- Tela: balão na cabeça + barra fina embaixo ---------- */
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  send: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  on: svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
  off: svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/>'),
};
const root = document.createElement('div');
root.className = 'talk';
root.innerHTML = `
  <button class="balloon talk-launch" type="button">${ICON.mic}<span></span></button>
  <div class="balloon talk-balloon" hidden><p class="talk-q"></p><p class="talk-text" role="status" data-lenis-prevent></p></div>
  <div class="talk-bar" hidden>
    <div class="talk-ideas"></div>
    <form>
      <button class="talk-sound" type="button"></button>
      <input type="text" maxlength="300" autocomplete="off" enterkeyhint="send" />
      <button class="talk-mic" type="button">${ICON.mic}</button>
      <button class="talk-send" type="submit">${ICON.send}</button>
      <button class="talk-close" type="button">${ICON.close}</button>
    </form>
    <p class="talk-note"></p>
  </div>`;
document.body.append(root);
const $ = (sel) => root.querySelector(sel);
const launch = $('.talk-launch'), balloon = $('.talk-balloon'), said = $('.talk-text'), asked = $('.talk-q');
const bar = $('.talk-bar'), ideas = $('.talk-ideas'), form = $('form'), input = $('input');
const micBtn = $('.talk-mic'), soundBtn = $('.talk-sound');
const label = (el, text) => { el.setAttribute('aria-label', text); el.title = text; };

// Texto do balão, palavra por palavra. Com follow, elas começam apagadas e acendem junto com a voz.
let words = [], follow = false, current = null;
function showText(text, { question = '', wait = false } = {}) {
  asked.textContent = question;
  said.classList.toggle('wait', wait);
  follow = false;
  let at = 0;
  words = text.split(' ').map((word) => {
    const el = document.createElement('span');
    el.textContent = word;
    el.start = at;                     // posição da palavra no texto
    at += word.length + 1;
    return el;
  });
  said.replaceChildren(...words.flatMap((el) => [el, ' ']));
  said.scrollTop = 0;
  current = null;
}
function lightWords(chars) {
  let last = null;
  for (const el of words) {
    const off = el.start > chars;
    el.classList.toggle('off', off);
    if (!off) last = el;
  }
  // Resposta longa: o balão rola para manter à vista a palavra que está sendo falada
  if (follow && last && last !== current) {
    current = last;
    said.scrollTop = last.offsetTop + last.offsetHeight * 1.3 - said.clientHeight;
  }
}

function renderSound() {
  soundBtn.innerHTML = sound ? ICON.on : ICON.off;
  label(soundBtn, sound ? T().soundOff : T().soundOn);
}
function render() {
  const t = T();
  launch.querySelector('span').textContent = t.open;
  $('.talk-note').textContent = t.note;
  input.placeholder = t.ask;
  input.setAttribute('aria-label', t.ask);
  label($('.talk-close'), t.close);
  label($('.talk-send'), t.send);
  label(micBtn, t.mic);
  renderSound();
  showText(t.hello);
  ideas.hidden = false;
  ideas.replaceChildren(...t.ready.map(([question]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = question;
    b.addEventListener('click', () => ask(question));
    return b;
  }));
}

/* ---------- Voz e boca ---------- */
const player = new Audio();
// 0,1 s de silêncio (WAV de 8 bits, 8 kHz), só para destravar o som no clique
const SILENCE = `data:audio/wav;base64,${btoa(String.fromCharCode(
  82, 73, 70, 70, 68, 3, 0, 0, 87, 65, 86, 69, 102, 109, 116, 32, 16, 0, 0, 0, 1, 0, 1, 0,
  64, 31, 0, 0, 64, 31, 0, 0, 1, 0, 8, 0, 100, 97, 116, 97, 32, 3, 0, 0, ...Array(800).fill(128),
))}`;
let playing = false, synthTalking = false, synthStart = 0, synthAt = 0;

// Boca sincronizada: mede o volume do áudio em fatias de 20 ms antes de tocar.
// As vozes realistas não informam os movimentos da boca.
const SLICE = 0.02;
let loudness = [];
async function measureLoudness(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const audio = await new OfflineAudioContext(1, 1, 24000).decodeAudioData(bytes.buffer);
  const data = audio.getChannelData(0), size = Math.round(audio.sampleRate * SLICE), out = [];
  for (let i = 0; i < data.length; i += size) {
    let sum = 0;
    const end = Math.min(data.length, i + size);
    for (let j = i; j < end; j++) sum += data[j] * data[j];
    out.push(Math.sqrt(sum / (end - i)));
  }
  // 1 = trechos mais fortes da fala; abaixo de 10% é silêncio, boca fechada
  const top = [...out].sort((x, y) => x - y)[Math.floor(out.length * 0.95)] || 1;
  return out.map((v) => Math.min(1, Math.max(0, (v / top - 0.1) / 0.9)) ** 0.8);
}

// Usado pelo main.js a cada quadro. null = sem conversa (o boneco mexe a boca sozinho)
export function mouthLevel() {
  if (playing) return loudness[Math.floor(player.currentTime / SLICE)] ?? 0;
  if (synthTalking) {
    const t = performance.now() / 1000; // a voz do navegador não informa os sons: ritmo aproximado
    return Math.max(0, Math.sin(t * 15) * 0.55 + Math.sin(t * 9.3 + 1) * 0.45);
  }
  return isOpen ? 0 : null;
}
export const isTalking = () => isOpen;

// Chamado pelo main.js a cada quadro: (x, y) = topo da cabeça do boneco na tela, em px
let lastX = -1, lastY = -1;
export function placeBalloon(x, y) {
  if (Math.abs(x - lastX) > 0.5 || Math.abs(y - lastY) > 0.5) {
    lastX = x; lastY = y;
    root.style.setProperty('--x', `${x.toFixed(1)}px`);
    root.style.setProperty('--y', `${y.toFixed(1)}px`);
    root.style.setProperty('--below', `${(window.innerHeight - y).toFixed(1)}px`); // da cabeça até o fim da tela
  }
  if (!follow) return;
  if (playing && player.duration) {
    const total = words.at(-1).start + words.at(-1).textContent.length;
    lightWords((player.currentTime / player.duration) * total + 4);
  } else if (synthTalking) {
    // Nem toda voz avisa em que palavra está: sem aviso, estima 15 letras por segundo
    lightWords(synthAt || ((performance.now() - synthStart) / 1000) * 15);
  }
}
function finishVoice() {
  playing = false;
  synthTalking = false;
  follow = false;
  lightWords(Infinity);
}
player.addEventListener('ended', finishVoice);
player.addEventListener('error', finishVoice);

function stopVoice() {
  player.pause();
  window.speechSynthesis?.cancel();
  finishVoice();
}
// Reserva, para quando a AWS não responde: escolhe a voz mais natural que o navegador tiver
function bestVoice() {
  const score = (v) => (/natural|neural/i.test(v.name) ? 4 : 0) + (/google|online|premium|enhanced/i.test(v.name) ? 2 : 0)
    + (v.lang.replace('_', '-') === VOICE_LANG[lang] ? 1 : 0);
  return speechSynthesis.getVoices().filter((v) => v.lang.startsWith(lang)).sort((x, y) => score(y) - score(x))[0];
}
window.speechSynthesis?.getVoices();   // pede a lista já: o navegador a carrega aos poucos
function browserVoice(text) {
  if (!window.speechSynthesis) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = VOICE_LANG[lang];
  const voice = bestVoice();
  if (voice) u.voice = voice;
  const id = request;
  u.onstart = () => {
    if (id !== request) return;
    synthTalking = true; synthStart = performance.now(); synthAt = 0;
    follow = true; lightWords(0);
  };
  u.onboundary = (e) => { if (id === request) synthAt = e.charIndex; };
  u.onend = u.onerror = () => { if (id === request) finishVoice(); };
  speechSynthesis.speak(u);
}
async function playVoice(audio, mime = 'audio/mpeg') {
  player.src = `data:${mime};base64,${audio}`;
  follow = true;
  lightWords(0);
  try { await player.play(); playing = !player.paused; } catch { playing = false; }
  if (!playing) finishVoice();         // o navegador bloqueou o som: mostra o texto todo
}

/* ---------- Pergunta e resposta ---------- */
function readyAnswer(question) {
  const { ready, unknown } = T();
  return (ready.find(([q]) => q === question) ?? ready.find(([, words]) => words.test(question)))?.[2] ?? unknown;
}
async function getAnswer(question) {
  if (!CHAT_URL) return { text: readyAnswer(question) };
  try {
    const res = await fetch(CHAT_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question, lang, voice: sound, history: history.slice(-6) }),
      signal: AbortSignal.timeout(40000),
    });
    if (res.status === 429) return { text: T().limit };
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    console.info('IA indisponível, usando resposta pronta:', err.message);
    return { text: readyAnswer(question) };
  }
}
async function ask(raw) {
  const question = raw.trim().slice(0, 300);
  if (!question || busy) return;
  const id = ++request;
  stopVoice();
  // O navegador só libera som logo depois de um clique: destrava o player antes de esperar a resposta
  if (sound && CHAT_URL) { player.src = SILENCE; player.play().catch(() => {}); }
  busy = true;
  ideas.hidden = true;
  input.value = '';
  showText(T().thinking, { question, wait: true });
  const answer = await getAnswer(question);
  // Prepara a boca antes de mostrar o texto: balão e voz começam juntos
  if (answer.audio) loudness = await measureLoudness(answer.audio).catch(() => []);
  if (id !== request) return;          // encerrou ou trocou de idioma enquanto esperava
  busy = false;
  showText(answer.text, { question });
  history.push({ role: 'user', text: question }, { role: 'assistant', text: answer.text });
  if (!sound) return;
  if (answer.audio) playVoice(answer.audio, answer.mime);
  else browserVoice(answer.text);
}

/* ---------- Microfone (reconhecimento do próprio navegador) ---------- */
const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
let rec = null;
function setListening(on) {
  micBtn.classList.toggle('on', on);
  micBtn.setAttribute('aria-pressed', String(on));
  input.placeholder = on ? T().listening : T().ask;
}
function stopMic() { rec?.abort(); rec = null; setListening(false); }
function toggleMic() {
  if (rec) { stopMic(); return; }
  if (busy) return;
  stopVoice();
  const r = new Recognition();
  rec = r;
  r.lang = VOICE_LANG[lang];
  r.interimResults = true;
  let heard = '';
  r.onresult = (e) => { heard = [...e.results].map((x) => x[0].transcript).join(''); input.value = heard; };
  r.onerror = (e) => { if (e.error !== 'aborted') { heard = ''; showText(T().micError); } };
  r.onend = () => {
    if (rec !== r) return;             // já foi cancelado
    rec = null;
    setListening(false);
    if (heard) ask(heard);
  };
  setListening(true);
  r.start();
}
micBtn.hidden = !Recognition;

/* ---------- Começar, encerrar e idioma ---------- */
function reset() { request++; busy = false; stopVoice(); stopMic(); }
function start() {
  isOpen = true;
  launch.hidden = true;
  balloon.hidden = bar.hidden = false;
  document.body.classList.add('talking');
  scrollToY(0);
  if (window.matchMedia('(hover: hover)').matches) input.focus({ preventScroll: true });
}
function end() {
  reset();
  history = [];
  isOpen = false;
  launch.hidden = false;
  balloon.hidden = bar.hidden = true;
  document.body.classList.remove('talking');
  render();
}
launch.addEventListener('click', start);
$('.talk-close').addEventListener('click', () => { end(); launch.focus({ preventScroll: true }); });
bar.addEventListener('keydown', (e) => { if (e.key === 'Escape') end(); });
form.addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); });
micBtn.addEventListener('click', toggleMic);
soundBtn.addEventListener('click', () => { sound = !sound; if (!sound) stopVoice(); renderSound(); });
// O balão é do Home: some ao rolar, e a conversa termina se a pessoa seguir pela página
window.addEventListener('scroll', () => {
  const y = window.scrollY / window.innerHeight;
  root.classList.toggle('away', y > 0.25);
  if (isOpen && y > 0.5) end();
}, { passive: true });
window.addEventListener('langchange', (e) => {
  lang = TEXT[e.detail] ? e.detail : 'pt';
  reset();
  history = [];
  render();
});
render();
