// Vídeo curto para Reels (1080×1920, 30 fps, sem som): node store/video-reel.js
// Gera store/out/video/mamly-reel-pt.mp4 e -en.mp4 (precisa de ffmpeg).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const u = p => 'file://' + path.join(root, p);
const out = path.join(__dirname, 'out/video');
const icon = fs.readFileSync(path.join(root, 'web/icon.svg'), 'utf8').replace(/width="512" height="512"/, '');
const C = { plum: '#330A2A', plum2: '#5C1E4E', coral: '#FD726B', coralSoft: '#FFE6E2', sun: '#FBD270', cream: '#FCFBF6', ink2: '#5E3A55' };
const FPS = 30, DUR = 24;

const T = {
  pt: {
    s1a: 'Mil coisas<br>na cabeça?', s1b: 'E metade<br>fica esquecida.',
    words: ['dentista', 'pagar a luz', 'ligar à mãe', 'comprimido', 'ginásio', 'regar as plantas', 'renda', 'tirar a roupa'],
    s2h: 'Diz.<br><span class="hl">Não escrevas.</span>', s2u: '«Às 18h ligar à mãe.»', s2a: 'Combinado. Às 18 horas lembro-te de ligar à mãe.',
    s3t: '18:00', s3task: 'Ligar à mãe', s3now: 'Agora', s3done: 'Feito', s3say: 'Pedro, está na hora: ligar à mãe.', s3c: 'Fala em voz alta.<br>Mesmo bloqueado.',
    s4u: '«Feito.»', s4a: 'Feito! És um espetáculo.', s4c: 'Respondes a falar.<br>Sem tocar no ecrã.',
    s5h: 'Diz uma vez.<br><span class="hl">Eu repito.</span>', chips: ['Todos os dias às 9', 'Dia sim, dia não', 'De 2 em 2 semanas', 'No último dia do mês', 'Todos os anos a 3 de maio'],
    s6t: 'A mãe que te lembra de tudo.<br><span class="hl">Em voz alta.</span>', s6s: 'Grátis · Android · @mamly.app',
  },
  en: {
    s1a: 'A thousand things<br>on your mind?', s1b: 'And half of them<br>get forgotten.',
    words: ['dentist', 'pay the bill', 'call mum', 'meds', 'gym', 'water the plants', 'rent', 'laundry'],
    s2h: 'Say it.<br><span class="hl">Don’t type it.</span>', s2u: '“At 6pm call mum.”', s2a: 'Okay. At 6 PM I’ll remind you: call mum.',
    s3t: '6:00 PM', s3task: 'Call mum', s3now: 'Now', s3done: 'Done', s3say: 'Sam, it’s time: call mum.', s3c: 'It speaks out loud.<br>Even when locked.',
    s4u: '“Done.”', s4a: 'Done! You’re a star.', s4c: 'Answer with your voice.<br>No tapping needed.',
    s5h: 'Say it once.<br><span class="hl">I’ll repeat it.</span>', chips: ['Every day at 9', 'Every other day', 'Every 2 weeks', 'Last day of the month', 'Every year on May 3'],
    s6t: 'The mom who reminds you of everything.<br><span class="hl">Out loud.</span>', s6s: 'Free · Android · @mamly.app',
  },
};

// Cada elemento com data-a="início,fim,efeito" entra no início e sai no fim (segundos). Efeitos: up, pop, left, right, fade.
// data-type="início,duração" escreve o texto letra a letra.
const css = `
@font-face{font-family:B;src:url(${u('web/fonts/bricolage-grotesque.woff2')});font-weight:200 800}
@font-face{font-family:M;src:url(${u('web/fonts/manrope.woff2')});font-weight:200 800}
*{box-sizing:border-box}html,body{margin:0;width:1080px;height:1920px;overflow:hidden;background:${C.plum}}
.sc{position:absolute;inset:0;overflow:hidden;font-family:M;padding:180px 90px}
h1{font-family:B;font-weight:800;letter-spacing:-.035em;line-height:1;margin:0}
.hl{background:linear-gradient(transparent 60%,${C.sun} 60%,${C.sun} 92%,transparent 92%)}
.big{font-size:132px}
.bub{font-size:52px;line-height:1.3;padding:38px 44px;border-radius:48px;font-weight:700;max-width:860px}
.word{position:absolute;font-family:B;font-weight:800;font-size:58px;color:${C.cream};padding:18px 34px;border-radius:999px;background:${C.plum2};white-space:nowrap}
.mic{position:absolute;left:50%;bottom:260px;width:260px;height:260px;margin-left:-130px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#7a2a66,${C.plum});display:grid;place-items:center;box-shadow:0 30px 80px rgba(51,10,42,.35)}
.mic svg{width:110px;height:110px;fill:${C.cream}}
.ring{position:absolute;left:50%;top:50%;border-radius:50%;border:6px solid ${C.coral}}
.phone{position:absolute;left:50%;top:430px;width:620px;height:1180px;margin-left:-310px;border-radius:84px;overflow:hidden;background:#1b0716;padding:20px;box-shadow:0 50px 120px rgba(51,10,42,.4)}
.scr{width:100%;height:100%;border-radius:66px;background:linear-gradient(170deg,#7a2a66,${C.plum} 60%,#1b0716);color:${C.cream};display:flex;flex-direction:column;align-items:center;padding:110px 50px 70px;text-align:center}
.bell{width:170px;height:170px;border-radius:50%;background:rgba(252,251,246,.12);display:grid;place-items:center;font-size:84px}
.chip{display:inline-block;font-family:B;font-weight:800;font-size:56px;padding:26px 40px;border-radius:999px;background:#fff;color:${C.plum};box-shadow:0 20px 40px -18px rgba(51,10,42,.35)}
.brandrow{display:flex;align-items:center;gap:30px;font-family:B;font-weight:800;font-size:120px;letter-spacing:-.04em;color:${C.plum}}
.brandrow svg{width:200px;height:200px;border-radius:44px}
.dot{position:absolute;width:26px;height:26px;border-radius:7px}
`;

function html(L) {
  const wordPos = [[80, 300], [560, 420], [120, 1450], [600, 1560], [90, 1700], [470, 1280], [640, 260], [160, 560]];
  const words = L.words.map((w, i) => `<div class="word" data-a="${0.15 + i * 0.12},3.3,fade" data-drift="${i}" style="left:${wordPos[i][0]}px;top:${wordPos[i][1]}px;opacity:.0">${w}</div>`).join('');
  const dots = Array.from({ length: 26 }, (_, i) => {
    const a = (i / 26) * Math.PI * 2, r = 330 + (i % 3) * 70;
    const col = [C.coral, C.sun, '#fff', '#7a2a66'][i % 4];
    return `<div class="dot" data-a="12.7,14.8,burst" data-bx="${Math.cos(a) * r}" data-by="${Math.sin(a) * r}" style="left:530px;top:1000px;background:${col}"></div>`;
  }).join('');
  return `<!doctype html><meta charset="utf-8"><style>${css}</style><body>
  <!-- 1 -->
  <div class="sc" data-a="0,3.3,fade0" style="background:${C.plum};color:${C.cream};display:grid;align-content:center">
    ${words}
    <h1 class="big" data-a="0.3,1.5,pop" style="position:relative;z-index:2">${L.s1a}</h1>
    <h1 class="big" data-a="1.7,3.3,pop" style="position:absolute;left:90px;right:90px;top:50%;transform:translateY(-50%);z-index:2;color:${C.sun}">${L.s1b}</h1>
  </div>
  <!-- 2 -->
  <div class="sc" data-a="3.2,7.7,wipe" style="background:${C.cream};color:${C.plum}">
    <h1 class="big" data-a="3.5,7.7,up">${L.s2h}</h1>
    <div style="margin-top:110px;display:grid;gap:40px">
      <div class="bub" data-a="4.1,7.7,right" style="background:${C.coral};color:${C.plum};justify-self:end;border-bottom-right-radius:14px">🎙️ <span data-type="4.3,1.1">${L.s2u}</span></div>
      <div class="bub" data-a="5.7,7.7,left" style="background:${C.plum};color:${C.cream};border-bottom-left-radius:14px;font-weight:600">🔊 ${L.s2a}</div>
    </div>
    <div class="mic" data-a="3.6,7.7,pop" data-pulse="1"><svg viewBox="0 0 24 24"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11h-2Z"/></svg></div>
  </div>
  <!-- 3 + 4 -->
  <div class="sc" data-a="7.6,14.9,wipe" style="background:${C.coralSoft};color:${C.plum};padding-top:140px">
    <h1 data-a="7.9,11.8,up" style="font-size:96px;text-align:center">${L.s3c}</h1>
    <h1 data-a="11.9,14.9,up" style="font-size:96px;text-align:center;position:absolute;left:90px;right:90px;top:140px">${L.s4c}</h1>
    <div class="ring" data-ring="0" style="width:700px;height:700px;margin:-350px 0 0 -350px;top:1020px"></div>
    <div class="ring" data-ring="1" style="width:700px;height:700px;margin:-350px 0 0 -350px;top:1020px"></div>
    <div class="phone" data-a="8.0,14.9,phone">
      <div class="scr">
        <div class="bell" data-shake="1">🔔</div>
        <div style="margin-top:46px;font-size:34px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;opacity:.75">${L.s3now} · ${L.s3t}</div>
        <div style="margin-top:22px;font-family:B;font-weight:800;font-size:92px;line-height:1.02;letter-spacing:-.03em">${L.s3task}</div>
        <div style="flex:1"></div>
        <div data-press="12.4" style="width:100%;padding:40px;border-radius:999px;background:${C.cream};color:${C.plum};font-family:B;font-weight:800;font-size:62px">✓ ${L.s3done}</div>
      </div>
      <div data-a="12.55,14.9,pop" data-soft="1" style="position:absolute;inset:20px;border-radius:66px;background:#2fbf71;display:grid;place-items:center;color:#fff;font-size:300px;font-weight:800">✓</div>
    </div>
    <div class="bub" data-a="9.0,11.8,left" style="position:absolute;left:60px;top:470px;background:${C.plum};color:${C.cream};font-size:46px;max-width:700px;border-bottom-left-radius:14px;z-index:3">🔊 ${L.s3say}</div>
    <div class="bub" data-a="11.9,14.9,right" style="position:absolute;right:60px;top:520px;background:${C.coral};color:${C.plum};z-index:3;border-bottom-right-radius:14px">🎙️ ${L.s4u}</div>
    <div class="bub" data-a="13.1,14.9,up" style="position:absolute;left:90px;right:90px;bottom:120px;text-align:center;background:${C.plum};color:${C.cream};z-index:3">🔊 ${L.s4a}</div>
    ${dots}
  </div>
  <!-- 5 -->
  <div class="sc" data-a="14.8,20.6,wipe" style="background:${C.sun};color:${C.plum}">
    <h1 class="big" data-a="15.0,20.6,up">${L.s5h}</h1>
    <div style="margin-top:110px;display:grid;gap:34px;justify-items:start">
      ${L.chips.map((c, i) => `<div class="chip" data-a="${15.4 + i * 0.3},20.6,${i % 2 ? 'right' : 'left'}" style="margin-left:${[0, 120, 40, 160, 20][i]}px">🔁 ${c}</div>`).join('')}
    </div>
  </div>
  <!-- 6 -->
  <div class="sc" data-a="20.5,99,wipe" style="background:${C.cream};color:${C.plum};display:grid;align-content:center;justify-items:center;text-align:center">
    <div class="brandrow" data-a="20.8,99,pop">${icon}mamly</div>
    <h1 data-a="21.4,99,up" style="font-size:88px;margin-top:90px;line-height:1.08">${L.s6t}</h1>
    <p data-a="22.1,99,up" style="font-size:44px;font-weight:700;color:${C.ink2};margin:70px 0 0">${L.s6s}</p>
  </div>
<script>
const ease = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const back = t => { t = Math.min(1, Math.max(0, t)); const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
document.querySelectorAll('[data-a]').forEach(e => { e.dataset.base = e.style.transform || ''; });
const els = [...document.querySelectorAll('[data-a]')].map(e => { const [a, b, fx] = e.dataset.a.split(','); return { e, a: +a, b: +b, fx }; });
const types = [...document.querySelectorAll('[data-type]')].map(e => { const [a, d] = e.dataset.type.split(','); return { e, a: +a, d: +d, full: e.textContent }; });
window.setT = (t) => {
  for (const { e, a, b, fx } of els) {
    const pin = (t - a) / (fx === 'wipe' ? 0.45 : 0.5), pout = (t - (b - 0.3)) / 0.3;
    let o = 1, x = 0, y = 0, s = 1, extra = '';
    if (fx === 'fade0') { o = 1 - ease(pout); }
    else if (fx === 'wipe') { const k = ease(pin); y = (1 - k) * 1920; o = 1; if (t > b) o = 0; }
    else if (fx === 'burst') { const k = ease((t - a) / 0.9); x = k * e.dataset.bx; y = k * e.dataset.by + Math.max(0, t - a - 0.5) * 300; o = t < a ? 0 : 1 - ease((t - a - 0.8) / 0.8); extra = ' rotate(' + (k * 360) + 'deg)'; }
    else if (fx === 'phone') { const k = back(pin); y = (1 - k) * 900; }
    else {
      const k = fx === 'pop' && !e.dataset.soft ? back(pin) : ease(pin);
      o = Math.min(1, Math.max(0, pin * 2)) * (1 - ease(pout));
      if (fx === 'up') y = (1 - k) * 80; if (fx === 'left') x = (1 - k) * -160; if (fx === 'right') x = (1 - k) * 160;
      if (fx === 'pop') s = 0.6 + 0.4 * k;
      if (fx === 'fade') { o = Math.min(1, Math.max(0, pin)) * 0.55 * (1 - ease(pout)); const i = +e.dataset.drift; x = Math.sin(t * 0.9 + i) * 22; y = Math.cos(t * 0.7 + i * 2) * 18 - t * 8; }
    }
    if (t < a && fx !== 'burst') o = fx === 'wipe' ? 0 : 0;
    e.style.opacity = o;
    const base = e.dataset.base || '';
    e.style.transform = base + ' translate(' + x + 'px,' + y + 'px) scale(' + s + ')' + extra;
  }
  for (const { e, a, d, full } of types) { const n = Math.round(full.length * Math.min(1, Math.max(0, (t - a) / d))); e.innerHTML = ''; e.append(full.slice(0, n)); const r = document.createElement('span'); r.style.opacity = '0'; r.textContent = full.slice(n); e.append(r); }
  document.querySelectorAll('[data-pulse]').forEach(e => { e.style.boxShadow = '0 0 0 ' + (20 + 20 * Math.abs(Math.sin(t * 4))) + 'px rgba(253,114,107,.25), 0 30px 80px rgba(51,10,42,.35)'; });
  document.querySelectorAll('[data-ring]').forEach(e => { const p = ((t - 8.6) * 0.8 + e.dataset.ring * 0.5) % 1; const on = t > 8.6 && t < 12.3; e.style.opacity = on ? (1 - p) * 0.8 : 0; e.style.transform = 'scale(' + (0.7 + p * 0.6) + ')'; });
  document.querySelectorAll('[data-shake]').forEach(e => { e.style.transform = t > 8.6 && t < 12.3 ? 'rotate(' + Math.sin(t * 30) * 14 + 'deg)' : ''; });
  document.querySelectorAll('[data-press]').forEach(e => { const p = +e.dataset.press; e.style.transform = 'scale(' + (t > p && t < p + 0.25 ? 0.92 : 1) + ')'; });
};
</script></body>`;
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  for (const lang of process.argv[2] ? [process.argv[2]] : ['pt', 'en']) {
    const dir = path.join(out, '_frames-' + lang);
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
    const tmp = path.join(out, '_reel.html');
    fs.writeFileSync(tmp, html(T[lang]));
    const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
    await p.goto('file://' + tmp); await p.evaluate(() => document.fonts.ready);
    const only = process.env.FRAMES ? process.env.FRAMES.split(',').map(Number) : null;
    const n = FPS * DUR;
    for (let f = 0; f < n; f++) {
      if (only && !only.includes(f)) continue;
      await p.evaluate(t => window.setT(t), f / FPS);
      await p.screenshot({ path: path.join(dir, String(f).padStart(4, '0') + '.jpg'), type: 'jpeg', quality: 92 });
    }
    await p.close();
    if (!only) {
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%04d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', path.join(out, `mamly-reel-${lang}.mp4`)]);
      fs.rmSync(dir, { recursive: true, force: true });
    }
    console.log('ok', lang);
  }
  fs.rmSync(path.join(out, '_reel.html'), { force: true });
  await b.close();
})();
