(function () {
  'use strict';

  const KEY = 'lembretes.v1';
  const SKEY = 'lembretes.settings.v1';
  const MIN = 60e3;
  const $ = (id) => document.getElementById(id);
  // Dentro da app Android existe window.AndroidBridge: a voz, o microfone e os alarmes passam a ser do telemóvel.
  const NATIVE = window.AndroidBridge || null;

  // ---------- estado ----------
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(reminders)); } catch (e) {} syncNative(); };
  const saveSettings = () => { try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch (e) {} syncNative(); };
  let reminders = load(KEY, []);
  const settings = Object.assign({ name: '', voiceURI: '', rate: 1, repeat: 1, chime: true, listenAfter: true, lockAlert: true, popAlert: true, quietOn: true, quietAll: false, quietFrom: '23:00', quietTo: '08:00', alarmVolume: true, nativeVoice: '', momMode: false, lang: 'auto', briefOn: false, briefAt: '08:30', callOn: false, calOn: false, calIds: null, calLeads: ['1d', '1h'], calHour: '09:00', calDone: [] }, load(SKEY, {}));
  // 3.81: o aviso por cima da app em uso passa a vir ligado (só funciona depois de dar a autorização)
  if (!settings.popV2) { settings.popAlert = true; settings.popV2 = true; try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch (e) {} }

  // ---------- língua ----------
  // 'auto' segue a língua do telemóvel: português se for pt-*, inglês em todas as outras.
  // 'br' = português do Brasil (pt-BR no telemóvel, ou escolhido nas definições)
  const deviceLang = () => { const l = (navigator.language || 'pt').toLowerCase(); return l.startsWith('pt-br') ? 'br' : l.startsWith('pt') ? 'pt' : 'en'; };
  const LANG = ['pt', 'en', 'br'].includes(settings.lang) ? settings.lang : deviceLang();
  const EN = LANG === 'en';
  const BR = LANG === 'br';
  const BR_TXT = (BR && window.MAMLY_BR) || {};
  const L = (pt, en) => EN ? en : BR && BR_TXT[pt] != null ? BR_TXT[pt] : pt;
  const PT_LOCALE = BR ? 'pt-BR' : 'pt-PT';
  document.documentElement.lang = EN ? 'en' : PT_LOCALE;
  // voz e microfone: português (de Portugal ou do Brasil), ou o inglês do telemóvel (en-GB, en-US…)
  const SPEECH_LANG = EN ? ((navigator.language || '').toLowerCase().startsWith('en') ? navigator.language : 'en-US') : PT_LOCALE;

  // ---------- horas em texto ----------
  const pad = (n) => String(n).padStart(2, '0');
  const hm = (t) => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const dayWord = (t) => {
    const d = new Date(t); d.setHours(0, 0, 0, 0);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((d - today) / 864e5);
    if (diff === 0) return '';
    if (diff === 1) return L('amanhã ', 'tomorrow ');
    if (diff === -1) return L('ontem ', 'yesterday ');
    // «quarta-feira, dia 2» (e o mês, se for daqui a mais de uma semana: «segunda-feira, dia 30 de novembro»)
    if (!EN) {
      const wd = d.toLocaleDateString(PT_LOCALE, { weekday: 'long' });
      const mo = Math.abs(diff) > 6 ? ' de ' + d.toLocaleDateString(PT_LOCALE, { month: 'long' }) : '';
      return wd + ', dia ' + d.getDate() + mo + ' ';
    }
    return d.toLocaleDateString('en-GB', Math.abs(diff) > 6 ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'long', day: 'numeric' }) + ' ';
  };
  const sayTime = (t) => {
    const d = new Date(t), h = d.getHours(), m = d.getMinutes();
    if (EN) {
      if (h === 12 && m === 0) return 'noon';
      if ((h === 23 && m === 59) || (h === 0 && m === 0)) return 'midnight';
      const h12 = h % 12 || 12, ap = h < 12 ? 'AM' : 'PM';
      return m === 0 ? h12 + ' ' + ap : h12 + ':' + pad(m) + ' ' + ap;
    }
    if (h === 12 && m === 0) return 'meio-dia';
    if ((h === 23 && m === 59) || (h === 0 && m === 0)) return 'meia-noite';
    if (h === 0) return 'meia-noite e ' + (m === 30 ? 'meia' : m);
    if (m === 0) return h + (h === 1 ? ' hora' : ' horas');
    if (m === 30) return h + ' e meia';
    return h + ' e ' + m;
  };
  const sayDuration = (ms) => {
    if (ms < 59500) { const sec = Math.max(1, Math.round(ms / 1000)); return sec + (sec === 1 ? L(' segundo', ' second') : L(' segundos', ' seconds')); }
    const total = Math.max(1, Math.round(ms / MIN));
    const h = Math.floor(total / 60), m = total % 60;
    const hs = h ? h + (h === 1 ? L(' hora', ' hour') : L(' horas', ' hours')) : '';
    const ms_ = m ? m + (m === 1 ? L(' minuto', ' minute') : L(' minutos', ' minutes')) : '';
    return [hs, ms_].filter(Boolean).join(L(' e ', ' and '));
  };
  const sayInterval = (min) => {
    if (EN) {
      if (min < 1) return 'every ' + Math.round(min * 60) + ' seconds';
      if (min === 1) return 'every minute';
      if (min === 60) return 'every hour';
      if (min === 30) return 'every half hour';
      if (min % 60 === 0) return 'every ' + (min / 60) + ' hours';
      return 'every ' + min + ' minutes';
    }
    if (min < 1) { const sec = Math.round(min * 60); return 'de ' + sec + ' em ' + sec + ' segundos'; }
    if (min === 1) return 'de minuto a minuto';
    if (min === 60) return 'de hora a hora';
    if (min === 30) return 'de meia em meia hora';
    if (min === 15) return 'de quarto em quarto de hora';
    if (min % 60 === 0) return 'de ' + (min / 60) + ' em ' + (min / 60) + ' horas';
    return 'de ' + min + ' em ' + min + ' minutos';
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);

  // ---------- agenda de cada lembrete ----------
  function plan(r) {
    const ev = [];
    if (r.calAts) {
      // vem do calendário: os avisos de X dias / 1 hora antes do evento
      r.calAts.forEach(a => ev.push({ at: a.at, kind: 'once' }));
    } else if (r.recur && r.recur.every) {
      // «de hora a hora, de segunda a sexta, das 9h às 17h»: em cada um desses dias, de X em X minutos dentro da janela
      const rc = r.recur, step = rc.every * MIN, u = rc.until || { h: 22, m: 0 };
      const d0 = new Date(Math.max(r.lastAt || 0, Date.now() - 864e5)); d0.setHours(0, 0, 0, 0);
      LembreteParser.nextRecur(rc, d0.getTime() - 1, 14).forEach(st => {
        const e = new Date(st); e.setHours(u.h, u.m, 0, 0);
        for (let t = st; t <= e.getTime() && ev.length < 400; t += step) if (t >= (r.createdAt || 0) - MIN) ev.push({ at: t, kind: 'regular' });
      });
    } else if (r.recur) {
      // repete por dias: as próximas ~60 vezes, a partir do último aviso
      // (começa 31 min antes do último aviso, para as insistências da última vez continuarem a contar)
      const from = Math.max((r.lastAt || 0) - NAG_SPAN, (r.createdAt || Date.now()) - 1, Date.now() - 864e5);
      LembreteParser.nextRecur(r.recur, from, 60).forEach(at => { ev.push({ at, kind: 'once' }); addNags(r, ev, at); });
    } else if (r.once) { ev.push({ at: r.firstAt, kind: 'once' }); addNags(r, ev, r.firstAt); }
    else {
      const step = r.interval * MIN;
      const stop = r.hasDeadline ? r.end - 10 * MIN : r.end + 1;
      for (let t = r.firstAt; t < stop && ev.length < 400; t += step) ev.push({ at: t, kind: 'regular' });
      if (r.hasDeadline) {
        const f = r.end - 15 * MIN;
        if (r.interval >= 25 && f > r.createdAt + 2 * MIN) {
          for (let i = ev.length - 1; i >= 0; i--) if (Math.abs(ev[i].at - f) < 10 * MIN) ev.splice(i, 1);
          ev.push({ at: f, kind: 'final' });
        }
        ev.push({ at: r.end, kind: 'deadline' });
      }
    }
    if (r.snoozeAt) ev.push({ at: r.snoozeAt, kind: 'snooze' });
    return ev
      .filter(e => !(r.quietUntil && e.kind === 'regular' && e.at < r.quietUntil))
      // insistências: param quando dizes «feito» ou «adia» a essa vez
      .filter(e => !(e.kind === 'nag' && ((r.lastDoneAt && e.base <= r.lastDoneAt) || (r.quietUntil && e.base <= r.quietUntil))))
      // horas de silêncio: só calam as repetições automáticas (não na 1.ª hora depois de criar o lembrete)
      .filter(e => !((e.kind === 'regular' || e.kind === 'nag') && inQuiet(e.at) && e.at - (r.createdAt || 0) > 60 * MIN))
      .map(dndShift).filter(Boolean)
      .map(e => quietShift(r, e)).filter(Boolean)
      .sort((a, b) => a.at - b.at);
  }
  // Se não respondes a um aviso com hora marcada, volta a lembrar aos 10, 20 e 30 minutos («Ainda não me disseste…»)
  const NAG_STEPS = [10, 20, 30], NAG_SPAN = 31 * 60e3;
  function addNags(r, ev, base) {
    if (r.say || r.cal || r.calAts) return;
    NAG_STEPS.forEach(m => ev.push({ at: base + m * MIN, kind: 'nag', base }));
  }
  // «não me incomodes das 15h às 16h»: as repetições calam-se; o que tem hora marcada toca no fim
  const dndNow = () => (settings.dnd && settings.dnd.to > Date.now() ? settings.dnd : null);
  function dndShift(e) {
    // depois de acabar, a janela continua a contar (senão o que foi calado voltava a tocar de uma vez)
    const d = settings.dnd && settings.dnd.to > Date.now() - 864e5 ? settings.dnd : null;
    if (!d || e.at < d.from || e.at >= d.to) return e;
    if (e.kind === 'regular' || e.kind === 'final' || e.kind === 'nag') return null;
    return { at: d.to, kind: e.kind };
  }
  // «Silêncio total»: de noite nada toca; o que tinha hora marcada passa para o fim do silêncio («Tinhas marcado para as 23:02…»)
  const quietAllOn = () => !!(settings.quietOn && settings.quietAll);
  function quietEnd(t) {
    const [h, m] = String(settings.quietTo || '08:00').split(':').map(Number);
    const d = new Date(t); d.setHours(h || 0, m || 0, 0, 0);
    if (d.getTime() <= t) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  function quietShift(r, e) {
    if (!quietAllOn() || r.ignoreQuiet || e.kind === 'regular' || !inQuiet(e.at)) return e;
    if (e.kind === 'nag') return null;
    return Object.assign({}, e, { at: quietEnd(e.at), wasAt: e.at });
  }
  // Ao marcar: se o próximo aviso cai nas horas de silêncio, diz logo («só te aviso às 8:00»)
  function quietWarn(r) {
    if (!quietAllOn() || r.ignoreQuiet) return '';
    const e = pending(r).find(x => x.wasAt && x.kind !== 'nag');
    if (!e) return '';
    setTimeout(() => toast(L('Às ', 'At ') + hm(e.wasAt) + L(' é hora de silêncio: aviso às ', ' it\'s quiet time: reminding at ') + hm(e.at), [
      { label: L('Tocar mesmo assim', 'Ring anyway'), fn: () => { r.ignoreQuiet = true; save(); render(); speak(L('Combinado, este toca mesmo de noite.', 'Okay, this one will ring even at night.')); } },
    ], 12000), 300);
    return L(' Atenção: às ', ' Heads up: ') + sayTime(e.wasAt) + L(' é hora de silêncio, por isso só te aviso às ', ' is during quiet hours, so I\'ll remind you at ') + sayTime(e.at) + '.';
  }
  function inQuiet(t) {
    if (!settings.quietOn) return false;
    const mins = (v, d) => { const [h, m] = String(v || d).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
    const a = mins(settings.quietFrom, '23:00'), b = mins(settings.quietTo, '08:00');
    const dt = new Date(t), x = dt.getHours() * 60 + dt.getMinutes();
    return a === b ? false : a < b ? (x >= a && x < b) : (x >= a || x < b);
  }
  const pending = (r) => plan(r).filter(e => e.at > (r.lastAt || 0));
  const nextEvent = (r) => pending(r)[0] || null;
  function status(r) {
    if (r.done) return 'done';
    if (nextEvent(r)) return 'active';
    if (r.cal) return 'active';
    return r.hasDeadline || r.once ? 'waiting' : 'finished';
  }
  const DAYS_PT = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const recurTime = (rc) => String(rc.h).padStart(2, '0') + ':' + String(rc.m).padStart(2, '0');
  const recurUntil = (rc) => String(rc.until.h).padStart(2, '0') + ':' + String(rc.until.m).padStart(2, '0');
  const hmToday = (h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.getTime(); };
  // «De segunda a sexta · De hora a hora, das 09:00 às 17:00» / «Todos os dias · 09:00»
  const recurDesc = (rc) => cap(recurLabel(rc)) + ' · ' + (rc.every ? shortInterval(rc.every) + L(', das ', ', ') + recurTime(rc) + L(' às ', '–') + recurUntil(rc) : recurTime(rc));
  // «Todos os dias», «De segunda a sexta», «Às segundas e quintas», «Dia 5 de cada mês»
  const MONTHS_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function recurLabel(rc, spoken) {
    const and = (a) => a.length < 2 ? a[0] : a.slice(0, -1).join(', ') + L(' e ', ' and ') + a[a.length - 1];
    if (rc.kind === 'daily') return L('todos os dias', 'every day');
    if (rc.kind === 'monthly') return rc.dom >= 31 ? L('no último dia de cada mês', 'on the last day of every month') : L('no dia ' + rc.dom + ' de cada mês', 'on the ' + rc.dom + ([, 'st', 'nd', 'rd'][rc.dom % 10 * (rc.dom < 4 || rc.dom > 20 ? 1 : 0)] || 'th') + ' of every month');
    if (rc.kind === 'yearly') return L('todos os anos a ' + rc.dom + ' de ' + MONTHS_PT[rc.mo], 'every year on ' + MONTHS_EN[rc.mo] + ' ' + rc.dom);
    if (rc.kind === 'ndays') {
      const n = rc.n;
      if (n === 1) return L('todos os dias', 'every day');
      if (n === 2) return L('dia sim, dia não', 'every other day');
      if (n === 7) return L('uma vez por semana', 'once a week');
      if (n === 14) return L('de 2 em 2 semanas', 'every 2 weeks');
      if (n % 7 === 0) return L('de ' + n / 7 + ' em ' + n / 7 + ' semanas', 'every ' + n / 7 + ' weeks');
      return L('de ' + n + ' em ' + n + ' dias', 'every ' + n + ' days');
    }
    const d = rc.days.join();
    if (d === '1,2,3,4,5') return L('de segunda a sexta', 'on weekdays');
    if (d === '0,6') return L('aos fins de semana', 'on weekends');
    // dias seguidos de segunda em diante: «de segunda a quinta»
    const wk = rc.days.filter(x => x > 0);
    if (wk.length >= 3 && wk.length === rc.days.length && wk[wk.length - 1] - wk[0] === wk.length - 1)
      return EN ? DAYS_EN[wk[0]] + ' to ' + DAYS_EN[wk[wk.length - 1]] : 'de ' + DAYS_PT[wk[0]] + ' a ' + DAYS_PT[wk[wk.length - 1]];
    if (EN) return 'every ' + and(rc.days.map(x => DAYS_EN[x]));
    const plural = rc.days.map(x => DAYS_PT[x] + 's');
    return (rc.days.every(x => x === 0 || x === 6) ? 'aos ' : 'às ') + and(plural);
  }
  function describe(r) {
    if (r.cal) return '📅 ' + cap(dayWord(r.cal.begin) || L('hoje ', 'today ')) + L('às ', 'at ') + hm(r.cal.begin);
    if (r.recur) return recurDesc(r.recur);
    const day = dayWord(r.once ? r.firstAt : (r.end || r.firstAt));
    if (r.once) return (day ? cap(day) : L('Hoje ', 'Today ')) + L('às ', 'at ') + hm(r.firstAt) + L(' · uma vez', ' · once');
    let s = cap(sayInterval(r.interval));
    s += r.hasDeadline ? L(' · prazo ', ' · due ') + day + L('até às ', 'by ') + hm(r.end) : L(' · até às ', ' · until ') + hm(r.end);
    return s;
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // ---------- som ----------
  let audioCtx = null;
  let unlocked = !!NATIVE;
  let onUnlocked = [];
  function unlock() {
    if (unlocked) return;
    unlocked = true;
    setTimeout(() => { onUnlocked.forEach(f => f()); onUnlocked = []; }, 50);
    $('unlock').hidden = true;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) {}
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
    }
  }
  function chime() {
    return new Promise((res) => {
      if (!settings.chime || !audioCtx) return res();
      try {
        const t0 = audioCtx.currentTime;
        [[784, 0], [1047, 0.18], [1319, 0.36]].forEach(([f, dt]) => {
          const o = audioCtx.createOscillator(), g = audioCtx.createGain();
          o.type = 'sine'; o.frequency.value = f;
          g.gain.setValueAtTime(0.0001, t0 + dt);
          g.gain.exponentialRampToValueAtTime(0.35, t0 + dt + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.5);
          o.connect(g).connect(audioCtx.destination);
          o.start(t0 + dt); o.stop(t0 + dt + 0.55);
        });
      } catch (e) {}
      setTimeout(res, 900);
    });
  }

  let voices = [];
  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    voices = speechSynthesis.getVoices().filter(v => EN ? /^en/i.test(v.lang) : /^pt/i.test(v.lang));
    voices.sort((a, b) => score(b) - score(a));
    fillVoiceSelect();
  }
  const score = (v) => (EN ? (v.lang === SPEECH_LANG ? 10 : 0) : ((BR ? /pt[-_]BR/i : /pt[-_]PT/i).test(v.lang) ? 10 : 0)) + (/natural|online|premium|enhanced|neural/i.test(v.name) ? 3 : 0) + (v.localService ? 0 : 1);
  function pickVoice() {
    return voices.find(v => v.voiceURI === settings.voiceURI) || voices[0] || null;
  }
  let tokSeq = 0;
  const nativeWaiters = {};
  function speakOnce(text) {
    if (NATIVE) {
      return new Promise((res) => {
        const tok = 't' + (++tokSeq);
        nativeWaiters[tok] = res;
        setTimeout(() => { if (nativeWaiters[tok]) { delete nativeWaiters[tok]; res(); } }, 5000 + text.length * 150);
        NATIVE.speak(text, settings.rate, tok);
      });
    }
    return new Promise((res) => {
      if (!('speechSynthesis' in window)) return res();
      const u = new SpeechSynthesisUtterance(text);
      const v = pickVoice();
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = SPEECH_LANG;
      u.rate = settings.rate;
      let done = false;
      const fin = () => { if (!done) { done = true; clearTimeout(guard); res(); } };
      u.onend = fin; u.onerror = fin;
      const guard = setTimeout(fin, 4000 + text.length * 120);
      speechSynthesis.speak(u);
    });
  }
  function cancelSpeech() {
    if (NATIVE) NATIVE.stopSpeaking();
    else if ('speechSynthesis' in window) speechSynthesis.cancel();
  }
  // acertos de português antes de falar: «às meio-dia» → «ao meio-dia», «às 1 hora» → «à 1 hora», «faltam 1 hora» → «falta 1 hora»
  // Nomes que o sintetizador soletra (LIDL → L-I-D-L): dar-lhe a forma de palavra
  function sayable(t) {
    return String(t)
      .replace(/\b(?=[A-Z]*[AEIOU])[A-Z]{4,}\b/g, w => w[0] + w.slice(1).toLowerCase())
      .replace(/\blidl\b/gi, EN ? 'Liddle' : 'Lídel');
  }
  function fixPt(t) {
    if (!t) return t;
    t = sayable(t);
    if (EN) return t;
    // «Às meio-dia» no início da frase: trata como minúscula e volta a pôr a maiúscula no fim
    return String(t).replace(/(^|[.!?]\s+)Às /g, '$1\u0001às ')
      .replace(/(?<![\wÀ-ÿ])(até |para |[Dd])?[àa]s meio-dia\b/g, (m, p) => (p === 'para ' ? 'para o' : p && /d/i.test(p) ? p + 'o' : (p || '') + 'ao') + ' meio-dia')
      .replace(/(?<![\wÀ-ÿ])(até |para |[Dd])?[àa]s meia-noite\b/g, (m, p) => (p === 'para ' ? 'para a' : p && /d/i.test(p) ? p + 'a' : (p || '') + 'à') + ' meia-noite')
      .replace(/(?<![\wÀ-ÿ])(até |para |[Dd])?[àa]s 1( hora\b| e )/g, (m, p, r) => (p === 'para ' ? 'para a' : p && /d/i.test(p) ? p + 'a' : (p || '') + 'à') + ' 1' + r)
      .replace(/\b([Ff])altam (1 (?:hora|minuto|segundo))(?! e)\b/g, '$1alta $2')
      .replace(/\b([Ff])altam (meia hora)\b/g, '$1alta $2')
      .replace(/\u0001(.)/g, (m, c) => c.toUpperCase());
  }
  async function speak(text, times) {
    text = fixPt(text);
    cancelSpeech();
    for (let i = 0; i < (times || 1); i++) {
      await speakOnce(text);
      if (i < times - 1) await sleep(700);
    }
  }
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  // ---------- reconhecimento de voz ----------
  const SR = NATIVE ? null : (window.SpeechRecognition || window.webkitSpeechRecognition);
  const CAN_LISTEN = !!(SR || NATIVE);
  let activeRec = null;
  let nativeListen = null;
  function listen({ onInterim, maxMs } = {}) {
    if (NATIVE) {
      return new Promise((resolve, reject) => {
        // outra escuta ainda à espera (ex.: tocaste no microfone durante o aviso): termina-a sem a deixar pendurada
        if (nativeListen) { const old = nativeListen; nativeListen = null; old.reject(new Error('superseded')); }
        nativeListen = { resolve, reject, onInterim };
        NATIVE.listen(maxMs ? 'answer' : 'dictation');
      });
    }
    return new Promise((resolve, reject) => {
      if (!SR) return reject(new Error('unsupported'));
      if (activeRec) { try { activeRec.abort(); } catch (e) {} }
      const rec = new SR();
      activeRec = rec;
      rec.lang = SPEECH_LANG;
      rec.interimResults = true;
      // ditado: continua a ouvir nas pausas e só acaba após ~3,5 s de silêncio (ou novo toque no microfone)
      rec.continuous = !maxMs;
      rec.maxAlternatives = 1;
      let finalText = '', lastText = '', err = null;
      rec.onresult = (e) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const txt = e.results[i][0].transcript;
          if (e.results[i].isFinal) finalText += txt; else interim += txt;
        }
        lastText = (finalText + ' ' + interim).trim();
        if (onInterim) onInterim(lastText);
        if (!maxMs && lastText) armSilence(3500);
      };
      let silence = null;
      const armSilence = (ms) => { clearTimeout(silence); silence = setTimeout(() => { try { rec.stop(); } catch (e) {} }, ms); };
      if (!maxMs) armSilence(8000);
      rec.onerror = (e) => { err = e.error; };
      rec.onend = () => {
        clearTimeout(timer); clearTimeout(silence);
        if (activeRec === rec) activeRec = null;
        const text = (finalText || lastText).trim();
        if (text) resolve(text);
        else if (err && err !== 'no-speech' && err !== 'aborted') reject(new Error(err));
        else resolve('');
      };
      const timer = maxMs ? setTimeout(() => { try { rec.stop(); } catch (e) {} }, maxMs) : null;
      try { rec.start(); } catch (e) { reject(e); }
    });
  }
  function stopListening() {
    if (NATIVE) { if (nativeListen) NATIVE.stopListening(); return; }
    if (activeRec) { try { activeRec.stop(); } catch (e) {} }
  }

  // ---------- mensagens faladas ----------
  function message(r, kind) { return cap(rawMessage(r, kind)); }
  // Vários lembretes no mesmo aviso (igual a Msg.group no Android)
  const NUM_PT = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis'], NUM_EN = ['', 'one', 'two', 'three', 'four', 'five', 'six'];
  function groupMessage(items) {
    const now = Date.now(), n = items.length, short = n > 2;
    let suffix = false;
    const parts = items.map(({ r, kind }) => {
      let t = softLower((r.say ? withName(r.say) : r.text).replace(/[.!?]+$/, ''));
      if (kind === 'final' && r.end > now) { t += L(', último aviso, faltam ', ', last call, ') + sayDuration(r.end - now) + L('', ' left'); suffix = true; }
      else if (kind === 'deadline') { t += L(', chegou a hora limite', ", time's up"); suffix = true; }
      else if (!short && r.hasDeadline && r.end > now) { t += L(', até às ', ', until ') + sayTime(r.end); suffix = true; }
      return t;
    });
    const sep = suffix ? '; ' : ', ', lastSep = suffix ? L('; e ', '; and ') : L(' e ', ' and ');
    const list = parts.slice(0, -1).join(sep) + lastSep + parts[n - 1];
    const num = (EN ? NUM_EN : NUM_PT)[n] || String(n);
    const intro = settings.momMode
      ? L(momName() + ', tens ' + num + ' eventos, coração: ', momName() + ', you have ' + num + ' events, honey: ')
      : L((settings.name ? settings.name + ', ' : '') + 'tens ' + num + ' eventos: ', (settings.name ? settings.name + ', ' : '') + 'you have ' + num + ' events: ');
    return cap(intro + list + '.');
  }
  // "o meu nome" passa a ser o nome das definições
  const withName = (t) => t.replace(/\b(?:o\s+)?meu\s+nome\b|\bmy\s+name\b/gi, settings.name || L('o teu nome', 'your name'));
  // Frases variadas para soar a uma pessoa e não a um robô (iguais às do Android, em Msg.java).
  const PHRASES = {
    regularDl: ['{who}não te esqueças: {task}. Tens até às {time}, ainda faltam {left}.',
                '{who}só para lembrar: {task}. Faltam {left} para as {time}.',
                '{hey}{Task}. Ainda tens {left}, até às {time}.'],
    regular:   ['{who}não te esqueças: {task}.', '{who}só para lembrar: {task}.', '{hey}{Task}.'],
    final:     ['{who}último aviso! {Task}. Só faltam {left}.', '{who}atenção, está quase na hora: {task}. Tens até às {time}.'],
    deadline:  ['{who}chegou a hora limite: {task}. Já conseguiste?', '{who}a hora chegou: {task}. Já está feito?'],
    once:      ['{who}está na hora: {task}.', '{hey}Chegou a hora: {task}.', '{who}agora é a altura: {task}.'],
    snooze:    ['{who}voltei, como combinado: {task}.', '{who}outra vez eu: {task}.'],
    nag:       ['{who}ainda não me disseste nada: {task}.', '{who}isto ainda está por fazer: {task}. Já está feito?', '{hey}Volto a lembrar: {task}.'],
  };
  // Modo mãe: a voz fala como uma mãe carinhosa. {name} = o teu nome, ou "meu amor" (iguais às do Android, em Msg.java).
  const MOM_PHRASES = {
    regularDl: ['{name}, não te esqueças: {task}. Ainda tens {left}, até às {time}.',
                'Então, {name}? Já fizeste isto? {Task}. Só tens até às {time}.',
                '{name}, olha a hora: {task}. Faltam {left}, não deixes para a última, coração!'],
    regular:   ['{name}, não te esqueças: {task}.', 'Já fizeste isto, {name}? {Task}.',
                '{name}, só para te lembrar: {task}. Faz isso agora, coração, que é rapidinho.'],
    final:     ['{name}! Último aviso: {task}. Só faltam {left}, despacha-te!', 'Vá lá, {name}, está quase na hora: {task}. Tens até às {time}.'],
    deadline:  ['{name}, chegou a hora: {task}. Conseguiste, coração?', 'Então, {name}? Era agora: {task}. Já está feito?'],
    once:      ['{name}, está na hora: {task}.', 'Vá, {name}, agora é a altura: {task}.', 'Coração, chegou a hora: {task}.'],
    snooze:    ['Eu disse que voltava, {name}: {task}.', '{name}, é outra vez a mãe: {task}. Não te esqueças!'],
    nag:       ['{name}, ainda não me respondeste: {task}.', 'Então, {name}? Ainda está por fazer: {task}.', 'Coração, não te esqueças: {task}. A mãe está à espera!'],
  };
  // Brasil (iguais às do Android, em Msg.java)
  const PHRASES_BR = {
    regularDl: ['{who}não esquece: {task}. Você tem até as {time}, ainda faltam {left}.',
                '{who}só para lembrar: {task}. Faltam {left} para as {time}.',
                '{hey}{Task}. Você ainda tem {left}, até as {time}.'],
    regular:   ['{who}não esquece: {task}.', '{who}só para lembrar: {task}.', '{hey}{Task}.'],
    final:     ['{who}último aviso! {Task}. Só faltam {left}.', '{who}atenção, está quase na hora: {task}. Você tem até as {time}.'],
    deadline:  ['{who}chegou a hora limite: {task}. Deu certo?', '{who}a hora chegou: {task}. Já está feito?'],
    once:      ['{who}está na hora: {task}.', '{hey}Chegou a hora: {task}.', '{who}agora é o momento: {task}.'],
    snooze:    ['{who}voltei, como combinado: {task}.', '{who}eu de novo: {task}.'],
    nag:       ['{who}você ainda não me respondeu: {task}.', '{who}isso ainda está pendente: {task}. Já está feito?', '{hey}Lembrando de novo: {task}.'],
  };
  const MOM_PHRASES_BR = {
    regularDl: ['{name}, não esquece: {task}. Você ainda tem {left}, até as {time}.',
                'E aí, {name}? Já fez isso? {Task}. Você só tem até as {time}.',
                '{name}, olha a hora: {task}. Faltam {left}, não deixa para a última hora, meu bem!'],
    regular:   ['{name}, não esquece: {task}.', 'Já fez isso, {name}? {Task}.',
                '{name}, só para lembrar: {task}. Faz isso agora, meu bem, que é rapidinho.'],
    final:     ['{name}! Último aviso: {task}. Só faltam {left}, anda logo!', 'Vamos lá, {name}, está quase na hora: {task}. Você tem até as {time}.'],
    deadline:  ['{name}, chegou a hora: {task}. Deu certo, meu bem?', 'E aí, {name}? Era agora: {task}. Já está feito?'],
    once:      ['{name}, está na hora: {task}.', 'Vai, {name}, agora é o momento: {task}.', 'Meu bem, chegou a hora: {task}.'],
    snooze:    ['Eu disse que voltava, {name}: {task}.', '{name}, é a mãe de novo: {task}. Não esquece!'],
    nag:       ['{name}, você ainda não me respondeu: {task}.', 'E aí, {name}? Ainda está pendente: {task}.', 'Meu bem, não esquece: {task}. A mãe está esperando!'],
  };
  // Frases em inglês (iguais às do Android, em Msg.java)
  const PHRASES_EN = {
    regularDl: ["{who}don't forget: {task}. You have until {time}, {left} left.",
                '{who}just a reminder: {task}. {Left} left until {time}.',
                '{hey}{Task}. You still have {left}, until {time}.'],
    regular:   ["{who}don't forget: {task}.", '{who}just a reminder: {task}.', '{hey}{Task}.'],
    final:     ['{who}last call! {Task}. Only {left} left.', "{who}heads up, it's almost time: {task}. You have until {time}."],
    deadline:  ["{who}it's time: {task}. Did you manage?", "{who}time's up: {task}. Is it done?"],
    once:      ["{who}it's time: {task}.", "{hey}It's time: {task}.", '{who}now is the moment: {task}.'],
    snooze:    ["{who}I'm back, as promised: {task}.", '{who}me again: {task}.'],
    nag:       ["{who}you haven't told me yet: {task}.", '{who}this is still to do: {task}. Done yet?', '{hey}Reminding you again: {task}.'],
  };
  const MOM_PHRASES_EN = {
    regularDl: ["{name}, don't forget: {task}. You still have {left}, until {time}.",
                'So, {name}? Have you done this yet? {Task}. You only have until {time}.',
                "{name}, look at the time: {task}. {Left} left, don't leave it to the last minute, honey!"],
    regular:   ["{name}, don't forget: {task}.", 'Have you done this yet, {name}? {Task}.',
                "{name}, just reminding you: {task}. Do it now, honey, it'll only take a minute."],
    final:     ['{name}! Last call: {task}. Only {left} left, hurry up!', "Come on, {name}, it's almost time: {task}. You have until {time}."],
    deadline:  ["{name}, it's time: {task}. Did you manage, honey?", 'So, {name}? It was now: {task}. Is it done?'],
    once:      ["{name}, it's time: {task}.", "Come on, {name}, now's the moment: {task}.", "Honey, it's time: {task}."],
    snooze:    ["I said I'd be back, {name}: {task}.", "{name}, it's mom again: {task}. Don't forget!"],
    nag:       ["{name}, you haven't answered me: {task}.", 'So, {name}? Still to do: {task}.', 'Honey, don\'t forget: {task}. Mom is waiting!'],
  };
  const momName = () => settings.name || L('meu amor', 'sweetheart');
  // "Ir à InPost" → "ir à InPost", mas "IKEA" fica "IKEA"
  const softLower = (t) => /^[A-ZÀ-Ý][a-zà-ÿ]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t;
  function rawMessage(r, kind) {
    if (r.calAts && r.calAts.length) {
      const now = Date.now();
      const a = r.calAts.filter(x => x.at <= now + 60000).pop() || r.calAts[0];
      return a.say;
    }
    if (r.say && kind !== 'final' && kind !== 'deadline') return withName(r.say) + (/[.!?]$/.test(r.say) ? '' : '.');
    const now = Date.now();
    const task = r.text.replace(/[.!]+$/, '');
    const dl = r.hasDeadline && r.end > now;
    const key = kind === 'regular' || !PHRASES[kind] ? (dl ? 'regularDl' : 'regular') : kind;
    const list = (EN ? (settings.momMode ? MOM_PHRASES_EN : PHRASES_EN) : BR ? (settings.momMode ? MOM_PHRASES_BR : PHRASES_BR) : (settings.momMode ? MOM_PHRASES : PHRASES))[key];
    let out = list[Math.floor(Math.random() * list.length)];
    if (kind === 'snooze' && dl) out += L(' Tens até às {time}.', ' You have until {time}.');
    if (kind === 'regular' && !dl) out += progressSuffix(progressInfo(r, now));
    if (r.call && kind !== 'deadline') out += callAsk(r);
    return out
      .replace('{name}', momName())
      .replace('{who}', settings.name ? settings.name + ', ' : '')
      .replace('{hey}', settings.name ? L('Ei, ', 'Hey, ') + settings.name + '! ' : L('Ei! ', 'Hey! '))
      .replace('{task}', softLower(task)).replace('{Task}', cap(task))
      .replace(/\{time\}/g, r.end ? sayTime(r.end) : '')
      .replace('{Left}', r.end ? cap(sayDuration(r.end - now)) : '')
      .replace('{left}', r.end ? sayDuration(r.end - now) : '');
  }
  // «de 20 em 20 minutos durante 2 horas»: em que vez vai e quanto falta («É a terceira vez, falta 1 hora.»)
  function progressInfo(r, at) {
    if (r.once || r.recur || r.hasDeadline || !r.end || r.say) return null;
    const ev = plan(r).filter(e => e.kind === 'regular');
    if (ev.length < 2) return null;
    let i = -1;
    ev.forEach((e, k) => { if (e.at <= at + 60000) i = k; });
    if (i < 0) return null;
    return { nth: i + 1, last: i === ev.length - 1, left: Math.max(0, r.end - ev[i].at) };
  }
  const ORD_PT = ['primeira', 'segunda', 'terceira', 'quarta', 'quinta', 'sexta', 'sétima', 'oitava', 'nona', 'décima'];
  const ORD_EN = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
  function progressSuffix(p) {
    if (!p) return '';
    if (p.last) return L(' É o último.', " That's the last one.");
    const d = sayDuration(p.left), one = /^1 /.test(d) && !/ e | and /.test(d);
    return EN ? " That's the " + (ORD_EN[p.nth - 1] || 'number ' + p.nth) + ' time, ' + d + ' to go.'
              : ' É a ' + (ORD_PT[p.nth - 1] ? ORD_PT[p.nth - 1] + ' vez' : 'vez número ' + p.nth) + ', ' + (one ? 'falta ' : 'faltam ') + d + '.';
  }
  function confirmation(r) { return cap(rawConfirmation(r)); }
  function rawConfirmation(r) {
    const s0 = rawConfirmation0(r);
    if (!settings.momMode) return s0;
    return s0.replace(/^(?:Combinado|Okay)\./, pick(EN
      ? ['Okay, ' + momName() + '.', 'Of course, honey.', 'Leave it to me, ' + momName() + '.']
      : ['Está bem, ' + momName() + '.', 'Claro, coração.', 'Deixa comigo, ' + momName() + '.']));
  }
  // «lembro-te de: ligar à mãe» (verbo) mas «lembro-te: dentista» (nome)
  const deTask = (task) => (/^(?:n[ãa]o\s+)?[a-záéíóúâêôãõç]*(?:ar|er|ir|or|ôr|pôr)(?:-[a-z]+)?(?:\s|$)/i.test(task) ? ' de: ' : ': ') + task;
  function rawConfirmation0(r) {
    const task = lowerFirst(r.text);
    if (r.recur && r.recur.every) {
      const a = sayTime(hmToday(r.recur.h, r.recur.m)), b = sayTime(hmToday(r.recur.until.h, r.recur.until.m));
      return EN ? 'Okay. ' + cap(recurLabel(r.recur)) + ', ' + sayInterval(r.recur.every) + ' from ' + a + ' to ' + b + ", I'll remind you: " + task + '.'
                : 'Combinado. ' + cap(recurLabel(r.recur)) + ', ' + sayInterval(r.recur.every) + ', das ' + a + ' às ' + b + ', lembro-te' + deTask(task) + '.';
    }
    if (r.recur) return EN
      ? 'Okay. ' + cap(recurLabel(r.recur)) + ' at ' + sayTime(r.firstAt) + " I'll remind you: " + task + '.'
      : 'Combinado. ' + cap(recurLabel(r.recur)) + ', às ' + sayTime(r.firstAt) + ', lembro-te' + deTask(task) + '.';
    const day = dayWord(r.once ? r.firstAt : r.firstAt);
    if (EN) {
      if (r.once && r.say) return "Okay. " + cap((day ? (/^(?:tomorrow|yesterday)/.test(day) ? day : 'on ' + day) : '') + 'at ' + sayTime(r.firstAt)) + " I'll say: " + withName(r.say) + '.';
      if (r.once && /^reminder$/i.test(r.text)) return "Okay. I'll remind you " + (day ? (/^(?:tomorrow|yesterday)/.test(day) ? day : 'on ' + day) : '') + 'at ' + sayTime(r.firstAt) + '.';
      if (r.once) return "Okay. I'll remind you " + (day ? (/^(?:tomorrow|yesterday)/.test(day) ? day : 'on ' + day) : '') + 'at ' + sayTime(r.firstAt) + ': ' + task + '.';
      let e = r.say ? "Okay. I'll say " + withName(r.say) + ', ' + sayInterval(r.interval) : "Okay. I'll remind you " + sayInterval(r.interval) + ': ' + task;
      if (r.hasDeadline) e += ', until ' + sayTime(r.end);
      else if (r.forMs) e += ', for ' + sayDuration(r.forMs);
      if (r.interval >= 1) e += '. The first reminder is ' + day + 'at ' + sayTime(r.firstAt) + '.';
      else e += '. Starting in ' + sayDuration(r.firstAt - Date.now()) + '.';
      return e;
    }
    if (r.once && r.say) return 'Combinado. ' + cap(day + 'às ') + sayTime(r.firstAt) + ' digo: ' + withName(r.say) + '.';
    if (r.once && /^lembrete$/i.test(r.text)) return 'Combinado. ' + cap(day + 'às ') + sayTime(r.firstAt) + ' aviso-te.';
    if (r.once) return 'Combinado. ' + cap(day + 'às ') + sayTime(r.firstAt) + ' lembro-te' + deTask(task) + '.';
    let s = r.say
      ? 'Combinado. Vou dizer ' + withName(r.say) + ', ' + sayInterval(r.interval)
      : 'Combinado. Vou lembrar-te ' + sayInterval(r.interval) + ': ' + task;
    if (r.hasDeadline) s += ', até às ' + sayTime(r.end);
    else if (r.forMs) s += ', durante ' + sayDuration(r.forMs);
    if (r.interval >= 1) s += '. O primeiro aviso é ' + day + 'às ' + sayTime(r.firstAt) + '.';
    else s += '. Começo daqui a ' + sayDuration(r.firstAt - Date.now()) + '.';
    return s;
  }

  // ---------- disparo ----------
  const queue = [];
  const nativeWatch = {};
  let busy = false;
  let current = null;

  const GROUP_MS = 5 * MIN; // lembretes repetidos que iam tocar nos 5 min seguintes juntam-se ao mesmo aviso
  const inQueue = (r) => queue.some(q => q.items.some(x => x.r === r));
  let dndShown = false;
  function tick() {
    const now = Date.now();
    if (dndShown !== !!dndNow()) { dndShown = !!dndNow(); renderDnd(); }
    let changed = false;
    const fired = [];
    reminders.forEach(r => {
      if (r.done) return;
      const due = pending(r).filter(e => e.at <= now);
      if (!due.length) return;
      const ev = due[due.length - 1];
      r.lastAt = ev.at;
      if (ev.kind === 'snooze') r.snoozeAt = null;
      changed = true;
      if (!NATIVE && !inQueue(r)) fired.push({ r, kind: ev.kind });
      // Na app: quem fala é o Android. Se a app está à vista e o Android não disser nada em 15 s, falamos nós.
      if (NATIVE && !document.hidden) nativeWatch[r.id] = { kind: ev.kind, t: now };
    });
    if (fired.length) {
      // junta os repetidos que iam tocar daqui a pouco (nunca os avisos únicos, de último aviso ou de hora limite)
      reminders.forEach(r => {
        if (r.done || r.say || fired.some(x => x.r === r) || inQueue(r)) return;
        const ev = nextEvent(r);
        if (!ev || ev.at > now + GROUP_MS || (ev.kind !== 'regular' && ev.kind !== 'snooze')) return;
        r.lastAt = ev.at;
        if (ev.kind === 'snooze') r.snoozeAt = null;
        fired.push({ r, kind: ev.kind });
      });
      queue.push({ items: fired });
    }
    if (changed) { save(); render(); }
    Object.keys(nativeWatch).forEach(id => {
      if (now - nativeWatch[id].t < 15000) return;
      const r = reminders.find(x => x.id === id);
      if (r && !r.done && !inQueue(r)) queue.push({ items: [{ r, kind: nativeWatch[id].kind }] });
      delete nativeWatch[id];
    });
    if (!busy && queue.length) runQueue();
    updateCountdowns();
  }

  async function runQueue() {
    busy = true;
    while (queue.length) {
      const items = queue.shift().items.filter(x => !x.r.done && reminders.includes(x.r));
      if (!items.length) continue;
      if (items.length > 1) {
        current = { r: items[0].r, kind: items[0].kind, group: items };
        showGroupAlert(items);
        items.forEach(x => notify(x.r, x.kind));
        if (!unlocked) await new Promise(res => onUnlocked.push(res));
        if (!current || !current.group) continue;
        await chime();
        await speak(groupMessage(current.group), settings.repeat);
        if (settings.listenAfter && CAN_LISTEN && current) await listenForAnswer(current.r);
        continue;
      }
      const { r, kind } = items[0];
      current = { r, kind };
      showAlert(r, kind);
      notify(r, kind);
      // o browser só deixa falar depois de um toque na página
      if (!unlocked) await new Promise(res => onUnlocked.push(res));
      if (r.done || !current || current.r !== r) continue;
      await chime();
      await speak(message(r, kind), settings.repeat);
      if (settings.listenAfter && CAN_LISTEN && current && current.r === r) await listenForAnswer(r);
    }
    busy = false;
  }

  const DONE_RE = /(feito|fiz|já está|já foi|já fui|tratei|conclu|pronto|despachad|terminei|acabei|check|\bdone\b|did it|finished|completed|all set)/;
  const DEL_RE = /(apaga|cancela|esquece|elimina|exclui|remove|delete|cancel|forget it)/;
  const SNOOZE_RE = /(adia|adiar|depois|mais tarde|daqui a|espera|lembra.?me|me lembr|snooze|later|remind me|wait|\bin \d)/;
  const ALL_RE = /\b(tudo|todas?|todos|as duas|os dois|as tr[eê]s|os tr[eê]s|ambas|ambos|everything|all|both)\b/;
  const fold = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const STOP = new Set('feito fiz feita adia adiar apaga apagar cancela minutos minuto horas hora meia tudo todas todos duas dois tres ambas ambos para lembra depois mais tarde esta foi pronto ja done snooze delete minutes minute hours hour half the and all both everything later remind'.split(' '));
  // que lembrete do grupo foi nomeado («feito padaria» → «Ir à padaria»)
  function matchItem(text, items) {
    const words = fold(text).split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !STOP.has(w));
    if (!words.length) return null;
    let best = null, bestScore = 0, tie = false;
    items.forEach(x => {
      const iw = fold(x.r.text).split(/[^a-z0-9]+/).filter(w => w.length >= 3);
      const sc = words.filter(w => iw.some(v => v.startsWith(w.slice(0, 4)) || w.startsWith(v.slice(0, 4)))).length;
      if (sc > bestScore) { best = x; bestScore = sc; tie = false; } else if (sc && sc === bestScore) tie = true;
    });
    return bestScore && !tie ? best : null;
  }
  const answerMinutes = (t) => {
    const P = EN && window.LembreteParserEN ? LembreteParserEN : LembreteParser;
    const m = P.normalize(t).match(/(\d+)\s*(minutos?|min|minutes?|mins?|horas?|hours?|hrs?|h)\b/);
    return m ? parseInt(m[1], 10) * (/^h/.test(m[2]) ? 60 : 1) : 10;
  };
  const groupNow = () => (current && current.group && current.group.length > 1 ? current.group.slice() : null);
  const joinOr = (list) => list.length < 2 ? (list[0] || '') : list.slice(0, -1).join(', ') + L(' ou ', ' or ') + list[list.length - 1];
  const joinAnd = (list) => list.length < 2 ? (list[0] || '') : list.slice(0, -1).join(', ') + L(' e ', ' and ') + list[list.length - 1];
  const taskName = (r) => softLower(r.text.replace(/[.!?]+$/, ''));

  let answerBusy = 0;
  async function listenForAnswer(r, round, retry) {
    round = round || 0;
    if (answerBusy && Date.now() - answerBusy < 20000) return; // já está a ouvir (evita duas escutas a pisarem-se)
    if (micBusy) return; // o microfone principal já está a ouvir e também responde ao aviso
    answerBusy = Date.now();
    const grp = groupNow();
    $('alertHint').textContent = grp
      ? L('A ouvir… diz «feito tudo», «feito» e o nome, ou «adia».', 'Listening… say “all done”, “done” and the name, or “snooze”.')
      : L('A ouvir… diz “feito”, “adia 15 minutos” ou “apaga”.', 'Listening… say “done”, “snooze 15 minutes” or “delete”.');
    let text = '', err = '';
    nativeLog(L('A ouvir a resposta…', 'Listening for a reply…'));
    try { text = await listen({ maxMs: 15000, onInterim: (t) => { $('alertHint').textContent = '“' + t + '”'; } }); } catch (e) { err = e.message || 'erro'; }
    answerBusy = 0;
    nativeLog(text ? L('Resposta: «', 'Reply: “') + text + L('»', '”') : L('Sem resposta', 'No reply') + (err ? ' (' + err + ')' : ''));
    $('alertHint').textContent = '';
    // o microfone falhou logo (ex.: ainda ocupado pelo som do aviso): tenta mais uma vez
    if (!text && err && err !== 'superseded' && !retry && current && current.r === r) {
      await new Promise(res => setTimeout(res, 700));
      if (current && current.r === r) return listenForAnswer(r, round, true);
      return;
    }
    if (!text || !current) return;
    await answerAlert(text, r, round);
  }
  // resposta ao aviso que está no ecrã (vinda da escuta do aviso ou do microfone/widget)
  async function answerAlert(text, r, round) {
    round = round || 0;
    const grp = groupNow();
    const t = text.toLowerCase();
    if (!grp) {
      if (current.r !== r) return;
      if (r.call && YES_RE.test(t.trim())) { callNow(r); return; }
      if (DONE_RE.test(t)) await markDone(r, true);
      else if (DEL_RE.test(t)) { removeReminder(r); alertRemove(r); await speak(L('Apagado.', 'Deleted.')); }
      else if (SNOOZE_RE.test(t)) await snooze(r, answerMinutes(t), true);
      return;
    }
    // vários lembretes no mesmo aviso
    const all = ALL_RE.test(t);
    const target = all ? null : matchItem(t, grp);
    const askWhich = async () => {
      if (round >= 2) return;
      await speak(L('Qual deles? ', 'Which one? ') + joinOr(grp.map(x => taskName(x.r))) + '?');
      if (current) await listenForAnswer(current.r, round + 1);
    };
    if (DONE_RE.test(t)) {
      if (all) { await doneAll(grp); return; }
      if (!target) { await askWhich(); return; }
      await markDone(target.r, true);
      const left = groupNow() || (current ? [{ r: current.r }] : []);
      if (left.length && round < 3) {
        await speak(L('Falta: ', 'Still to do: ') + joinAnd(left.map(x => taskName(x.r))) + '.');
        if (current) await listenForAnswer(current.r, round + 1);
      }
    } else if (DEL_RE.test(t)) {
      if (!target) { await askWhich(); return; }
      removeReminder(target.r); alertRemove(target.r); await speak(L('Apagado.', 'Deleted.'));
    } else if (SNOOZE_RE.test(t)) {
      const m = answerMinutes(t);
      if (target) await snooze(target.r, m, true); else await snoozeAll(grp, m);
    }
  }
  async function doneAll(items) {
    for (let i = 0; i < items.length; i++) await markDone(items[i].r, i === items.length - 1);
  }
  async function snoozeAll(items, mins) {
    for (let i = 0; i < items.length; i++) await snooze(items[i].r, mins, i === items.length - 1);
  }

  function showAlert(r, kind) {
    // guardamos no próprio aviso de que lembrete se trata: os botões funcionam sempre, mesmo que algo se perca pelo caminho
    $('alert').dataset.rid = r.id;
    $('alert').dataset.kind = kind || 'regular';
    $('alert').hidden = false;
    $('alert').scrollTop = 0;
    $('alertKicker').textContent = (EN ? { final: 'Last call', deadline: "Time's up", snooze: 'Again', once: "It's time", nag: 'Still to do' } : { final: 'Último aviso', deadline: 'Hora limite', snooze: 'Outra vez', once: 'Está na hora', nag: 'Ainda por fazer' })[kind] || L('Lembrete', 'Reminder');
    $('alertTask').textContent = r.text;
    $('alertMeta').textContent = alertMetaText(r);
    $('alertList').hidden = true;
    $('alertDoneLabel').textContent = L('Feito', 'Done');
    $('alertCall').hidden = !r.call;
    if (r.call) $('alertCallLabel').textContent = L('Ligar a ', 'Call ') + r.call.name;
  }
  function alertMetaText(r) {
    if (r.recur) return r.recur.every ? recurDesc(r.recur) : cap(recurLabel(r.recur)) + L(' às ', ' at ') + recurTime(r.recur);
    return r.hasDeadline && r.end > Date.now() ? L('Tens até às ', 'You have until ') + hm(r.end) + L(' · faltam ', ' · ') + sayDuration(r.end - Date.now()) + L('', ' left')
      : !r.once && r.interval ? shortInterval(r.interval) + (r.end ? L(' até às ', ' until ') + hm(r.end) : '') : '';
  }
  // Vários lembretes no mesmo aviso: lista com um «Feito» para cada um, e «Feito tudo» / «Adiar tudo»
  function showGroupAlert(items) {
    $('alertCall').hidden = true;
    $('alert').dataset.rid = items[0].r.id;
    $('alert').dataset.kind = items[0].kind || 'regular';
    $('alert').hidden = false;
    $('alert').scrollTop = 0;
    $('alertKicker').textContent = L('Eventos', 'Events');
    $('alertTask').textContent = L('Tens ' + items.length + ' eventos', 'You have ' + items.length + ' events');
    $('alertMeta').textContent = '';
    $('alertList').innerHTML = items.map(({ r }) => '<li><span><b>' + esc(r.text) + '</b><small>' + esc(alertMetaText(r)) + '</small></span>'
      + '<button class="alert-item-done" data-alert="done-item" data-rid="' + esc(r.id) + '">' + ICON.check + esc(L('Feito', 'Done')) + '</button></li>').join('');
    $('alertList').hidden = false;
    $('alertDoneLabel').textContent = L('Feito tudo', 'All done');
  }
  // tira um lembrete do aviso aberto: no grupo, a lista encolhe; se era o último, o aviso fecha
  function alertRemove(r) {
    if (!current) return;
    if (current.group && current.group.length > 1) {
      if (!current.group.some(x => x.r === r)) return;
      current.group = current.group.filter(x => x.r !== r);
      if (current.group.length > 1) { current.r = current.group[0].r; current.kind = current.group[0].kind; showGroupAlert(current.group); return; }
      const only = current.group[0];
      current = { r: only.r, kind: only.kind };
      showAlert(only.r, only.kind);
      return;
    }
    if (current.r === r) hideAlert();
  }
  let holdLock = false; // a dizer o elogio: só volta ao ecrã de bloqueio quando acabar
  function hideAlert() {
    $('alert').hidden = true; current = null; stopListening();
    if (!holdLock && NATIVE && NATIVE.alertClosed) NATIVE.alertClosed(); // se abriu no ecrã de bloqueio, volta ao bloqueio
  }

  function closeTopLayer() {
    if (!$('alert').hidden) { cancelSpeech(); hideAlert(); return true; }
    for (const id of ['editDlg', 'settingsDlg']) if ($(id).open) { $(id).close(); return true; }
    if (!$('typeForm').hidden) { setTyping(false); return true; }
    return false;
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('alert').hidden) closeTopLayer(); });

  async function markDone(r, spoken) {
    if (r.recur) {
      // repete por dias: fica feito o de hoje (ou o próximo, se ainda não tocou nas próximas horas) e continua
      const now = Date.now();
      // há uma vez que já tocou e ainda está a insistir? É essa que fica feita. Senão, a próxima (se for nas próximas 12 h).
      const active = pending(r).some(e => e.kind === 'nag' && e.base <= now);
      const nx = active ? null : pending(r).find(e => e.kind === 'once');
      // de X em X dentro do dia: «feito» cala o resto de hoje
      const endToday = r.recur.every ? hmToday(r.recur.until.h, r.recur.until.m) : 0;
      const ahead = !r.recur.every && nx && nx.at - now < 12 * 3600e3 ? nx.at : 0;
      r.lastAt = Math.max(r.lastAt || 0, now, endToday > now ? endToday : 0, ahead);
      r.snoozeAt = null; r.lastDoneAt = Math.max(now, ahead);
    } else { r.done = true; r.doneAt = Date.now(); }
    if (r.cal) calMarkDone(r);
    save(); render();
    const wasOpen = !$('alert').hidden;
    holdLock = !!spoken;
    alertRemove(r);
    holdLock = false;
    closeNotif(r.id);
    const msg = praise();
    celebrate(msg);
    if (spoken) {
      try { await speak(msg); } finally {
        // o aviso fechou enquanto falava: agora sim, volta ao ecrã de bloqueio
        if (wasOpen && $('alert').hidden && NATIVE && NATIVE.alertClosed) NATIVE.alertClosed();
      }
    }
  }

  // ---------- recompensa ao fazer: uma frase positiva (cabeças com PHDA precisam deste «boa!») ----------
  function doneToday() {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    return reminders.filter(r => (r.done && r.doneAt >= d0.getTime()) || (r.recur && r.lastDoneAt >= d0.getTime())).length;
  }
  function praise() {
    const nm = settings.name, n = doneToday();
    const hey = nm ? pick([nm + ', ', '', '']) : '';
    const base = settings.momMode
      ? (EN ? ["Well done! I'm so proud of you.", "Good job, honey! That's the way.", "That's my " + (nm || 'sweetheart') + '! One less thing.', "You see? You can do it. I'm proud.", "Wonderful, honey. Now take a breath."]
            : ['Muito bem! Estou tão orgulhosa de ti.', 'Boa, coração! Assim é que é.', 'Isso mesmo, ' + momName() + '! Menos um evento.', 'Vês? Tu consegues. Que orgulho.', 'Lindo, meu amor. Agora respira um bocadinho.'])
      : (EN ? ["Nice! It's done.", 'Well done, one less thing on your mind.', 'Done! You nailed it.', "That's it! Another one ticked off.", "Great job. Your brain says thanks.", 'Done and dusted!', 'Yes! You did it.', 'One less thing. Feels good, right?']
            : ['Boa! Está feito.', 'Muito bem, menos um evento na cabeça.', 'Feito! És um espetáculo.', 'Isso! Mais um riscado.', 'Excelente. A tua cabeça agradece.', 'Feito e bem feito!', 'Conseguiste! Que orgulho.', 'Menos uma coisa. Sabe bem, não sabe?']);
    let out = pick(base);
    if (!settings.momMode && hey && /^(Boa|Muito bem|Isso|Nice|Well done|Yes)/.test(out)) out = out.replace(/^(\S+?)([!,.])/, '$1, ' + nm + '$2');
    // marcos do dia: o primeiro, o terceiro, o quinto…
    const extra = n === 1 ? L(' Primeira do dia!', ' First one today!')
      : n === 3 ? L(' Já vais em três hoje!', ' That\'s three today!')
      : n === 5 ? L(' Cinco hoje. Estás imparável!', ' Five today. You\'re unstoppable!')
      : n >= 10 && n % 5 === 0 ? L(' Já são ' + n + ' hoje. Incrível!', ' ' + n + ' today. Amazing!') : '';
    return out + extra;
  }
  let cheerTimer = 0;
  function celebrate(msg) {
    try { navigator.vibrate && navigator.vibrate([18, 50, 28]); } catch (e) {}
    const el = $('cheer'); if (!el) return;
    $('cheerText').textContent = msg;
    el.querySelectorAll('.cheer-bit').forEach(b => b.remove());
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) for (let i = 0; i < 14; i++) {
      const b = document.createElement('i'); b.className = 'cheer-bit';
      b.textContent = ['✦', '●', '★', '💛', '✓'][i % 5];
      const a = (i / 14) * Math.PI * 2, d = 70 + Math.random() * 60;
      b.style.setProperty('--x', Math.round(Math.cos(a) * d) + 'px'); b.style.setProperty('--y', Math.round(Math.sin(a) * d) + 'px');
      b.style.animationDelay = Math.round(Math.random() * 90) + 'ms';
      el.querySelector('.cheer-badge').appendChild(b);
    }
    el.hidden = false; el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
    clearTimeout(cheerTimer); cheerTimer = setTimeout(() => { el.hidden = true; el.classList.remove('go'); }, 2200);
  }
  async function snooze(r, mins, spoken) {
    r.snoozeAt = Date.now() + mins * MIN;
    r.quietUntil = r.snoozeAt;
    if (r.done) r.done = false;
    save(); render();
    alertRemove(r);
    closeNotif(r.id);
    if (spoken) await speak(settings.momMode
      ? L('Está bem, mas daqui a ' + sayDuration(mins * MIN) + ' volto a lembrar, hein?', "Okay, but I'll remind you again in " + sayDuration(mins * MIN) + ', alright?')
      : L('Está bem, lembro-te daqui a ' + sayDuration(mins * MIN) + '.', "Okay, I'll remind you in " + sayDuration(mins * MIN) + '.'));
    else toast(L('Volto a lembrar às ', "I'll remind you again at ") + hm(r.snoozeAt));
  }
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  function removeReminder(r) {
    if (r.cal) calMarkDone(r); // apagado aqui: não volta a vir do calendário
    reminders = reminders.filter(x => x !== r);
    save(); render();
    closeNotif(r.id);
  }

  // ---------- notificações (para quando a app está noutro separador) ----------
  let swReg = null;
  if (!NATIVE && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').then(reg => { swReg = reg; }).catch(() => {});
    navigator.serviceWorker.addEventListener('message', (e) => handleExternalAction(e.data || {}));
  }
  function notifAllowed() { return 'Notification' in window && Notification.permission === 'granted'; }
  function notify(r, kind) {
    if (NATIVE) return;
    if (!notifAllowed()) return;
    const title = (EN ? { final: 'Last call', deadline: "Time's up", once: "It's time" } : { final: 'Último aviso', deadline: 'Hora limite', once: 'Está na hora' })[kind] || L('Lembrete', 'Reminder');
    const body = r.text + (r.hasDeadline && r.end > Date.now() ? L(' · até às ', ' · until ') + hm(r.end) : '');
    const opts = { body, tag: 'lembrete-' + r.id, renotify: true, requireInteraction: true, icon: 'icon.svg', badge: 'icon.svg', data: { id: r.id } };
    if (swReg && swReg.showNotification) {
      swReg.showNotification(title, Object.assign(opts, { actions: [{ action: 'done', title: L('Feito ✓', 'Done ✓') }, { action: 'snooze', title: '+10 min' }] })).catch(() => {});
    } else if (document.hidden) {
      try { new Notification(title, opts); } catch (e) {}
    }
  }
  function closeNotif(id) {
    if (NATIVE) { NATIVE.cancelNotification(id); return; }
    if (swReg && swReg.getNotifications) swReg.getNotifications({ tag: 'lembrete-' + id }).then(ns => ns.forEach(n => n.close())).catch(() => {});
  }
  function handleExternalAction({ action, id }) {
    const r = reminders.find(x => x.id === id);
    if (!r) return;
    if (action === 'done') markDone(r, false);
    else if (action === 'snooze') snooze(r, 10, false);
  }
  function updateNotifButton() {
    $('enableNotif').hidden = !('Notification' in window) || Notification.permission !== 'default';
  }

  // ---------- manter ecrã ligado ----------
  let wakeLock = null, wantAwake = false;
  async function setAwake(on) {
    wantAwake = on;
    $('keepAwake').setAttribute('aria-pressed', String(on));
    if (!('wakeLock' in navigator)) { if (on) toast(L('Este browser não deixa manter o ecrã ligado.', "This browser can't keep the screen on.")); return; }
    try {
      if (on && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (e) { $('keepAwake').setAttribute('aria-pressed', 'false'); wantAwake = false; }
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { if (wantAwake && !wakeLock) setAwake(true); tick(); }
  });

  // ---------- criar a partir de texto/voz ----------
  let lastCreated = null;
  // palavras soltas no início que não mudam o pedido: «afinal muda…», «olha, apaga…», «actually move…»
  const FILLER_RE = /^(?:(?:afinal|ent[ãa]o|olha|ok|okay|pronto|sim|quer dizer|em vez disso|ah|eh|hum|uh|bem|epá|ep[aá]|actually|so|well|oh|instead|wait|sorry)\b[,.!]?\s+)+/i;
  async function handleInput(text, opts) {
    opts = opts || {};
    text = text.trim();
    if (!text) return;
    const t = text.toLowerCase();

    // «quanto tempo falta para o dentista?»
    const howLong = t.match(/^quanto (?:tempo )?(?:é que )?falta (?:para|pra|pro|prá) (?:o |a |os |as |ao |à )?(.+?)\??$/) || t.match(/^how (?:long|much time) (?:is (?:it|there) )?(?:until|till|before|to) (?:the |my )?(.+?)\??$/);
    if (howLong) {
      const r = findByWords(howLong[1]);
      const ev = r && (r.cal ? { at: r.cal.begin } : nextEvent(r));
      if (r && ev) {
        const left = ev.at - Date.now();
        const when = (dayWord(ev.at) || '') + L('às ', 'at ') + sayTime(ev.at);
        return speak(left <= 60e3 ? L('É agora: ', "It's now: ") + softLower(r.text) + '.'
          : cap(softLower(r.text)) + L(': ', ': ') + when + (left >= 36 * 3600e3 ? L('. Faltam ' + Math.round(left / 864e5) + ' dias.', '. ' + Math.round(left / 864e5) + ' days to go.') : L('. Faltam ', '. ') + sayDuration(left) + L('.', ' to go.')));
      }
      if (!r) return speak(L('Não encontrei esse lembrete.', "I couldn't find that reminder."));
    }
    // «tenho alguma coisa amanhã?», «há alguma coisa hoje?»
    if (/^(?:eu\s+)?(?:tenho|há|ha)\s+(?:alguma coisa|algo|algum evento|eventos|lembretes|coisas)\b/.test(t) || /^(?:do i have|have i got|is there) (?:anything|something|any (?:events|reminders))\b/.test(t)) {
      return readList(t);
    }
    if (/^(?:o\s+)?que\s+(?:é\s+que\s+)?(?:tenho|falta)|^(?:lista|lê|diz)\b.*(?:lembretes|tarefas)|^(?:quais|que)\s+(?:são\s+)?(?:os\s+)?(?:meus\s+)?lembretes/.test(t)
        || /^what(?:'s| is| do i have| have i got)\b|^(?:list|read|tell me)\b.*\b(?:reminders|tasks|things)\b|^(?:what are )?my reminders/.test(t)) {
      return readList(t);
    }
    if (DND_OFF_RE.test(t)) return stopDnd(true);
    if (DND_RE.test(t) && !/\b(?:lembra|lembrar|avisa-me (?:de|para|que)|remind)\b/.test(t)) return startDnd(text);
    const tv = t.replace(FILLER_RE, '');
    const doneM = tv.match(/^(?:já\s+)?(?:fiz|feito|terminei|acabei|já fui)\s+(?:o|a|de|que)?\s*(.+)$/)
      || tv.match(/^(?:i\s+)?(?:did|done|finished|completed|i've done)\s+(?:the\s+|with\s+)?(.+)$/);
    if (doneM) {
      const r = findByWords(doneM[1]);
      if (r) { await markDone(r, true); return; }
    }
    // editar e apagar por voz: «apaga o supermercado», «muda o dentista para as 5», «adia o ginásio para amanhã»
    const delM = tv.match(/^(?:apaga|apagar|elimina|eliminar|remove|remover|cancela|cancelar)\s+(?:(?:o|a|os|as)\s+)?(?:lembrete\s+(?:de\s+|do\s+|da\s+|para\s+)?)?(.+)$/)
      || tv.match(/^(?:delete|remove|cancel)\s+(?:the\s+)?(?:reminder\s+(?:to\s+|for\s+|about\s+)?)?(.+)$/);
    // (se a frase tiver hora, é um lembrete novo — ex.: «cancelar a reunião às 15h» — e não um pedido para apagar)
    if (delM && (EN && window.LembreteParserEN ? LembreteParserEN : LembreteParser).parse(delM[1]).noTime) { const r = findByWords(delM[1]); if (r) return deleteByVoice(r); }
    const movM = tv.match(/^(?:muda|mudar|passa|passar|adia|adiar|altera|alterar|põe|poe|mete)\s+(?:(?:o|a|os|as)\s+)?(?:lembrete\s+(?:de\s+|do\s+|da\s+)?)?(.+?)\s+(?:para|pra)\s+(.+)$/)
      || tv.match(/^(?:move|change|reschedule|push|set)\s+(?:the\s+)?(?:reminder\s+(?:to\s+|for\s+)?)?(.+?)\s+to\s+(.+)$/);
    if (movM) { const r = findByWords(movM[1]); if (r && await moveByVoice(r, movM[2])) return; }
    // «muda para as 5» sem dizer qual: o último que criaste (nos últimos 15 minutos)
    const movLast = tv.match(/^(?:muda|mudar|passa|passar|adia|adiar|altera|alterar)(?:-o|-a|\s+isso|\s+isto)?\s+(?:para|pra)\s+(.+)$/) || tv.match(/^(?:move|change|push)\s+(?:it|that)\s+to\s+(.+)$/);
    if (movLast && lastCreated && !lastCreated.done && reminders.includes(lastCreated) && Date.now() - (lastCreated.createdAt || 0) < 15 * MIN
        && await moveByVoice(lastCreated, movLast[1])) return;

    // duas tarefas na mesma frase: «ligar à mãe às 5 e às 6 ir ao ginásio»
    const multi = splitTasks(text);
    if (multi) return addMany(multi, opts);

    const p = (EN && window.LembreteParserEN ? LembreteParserEN : LembreteParser).parse(text, { defaultInterval: 60 });
    const r = {
      id: Math.random().toString(36).slice(2, 10),
      text: p.task, interval: p.interval, firstAt: p.firstAt, end: p.end,
      once: p.once, hasDeadline: p.hasDeadline, createdAt: Date.now(), lastAt: 0, done: false,
      said: text, say: p.say || null, forMs: p.forMs || null, recur: p.recur || null,
    };
    nativeLog(L('Ouvi', 'Heard') + ': «' + text + '» → ' + r.text + ' · ' + (r.once ? hm(r.firstAt) : (r.interval + ' min' + (r.end ? ' → ' + hm(r.end) : ''))));
    r.call = resolveCall(r);
    reminders.push(r);
    lastCreated = r;
    save(); render();
    // não disse a hora: pergunta («A que horas te lembro?»). O lembrete já fica criado (daqui a 1 hora) e só se acerta a hora.
    if (p.noTime && !r.recur && !r.say) {
      if (opts.typed || !CAN_LISTEN) {
        toast(L('Adicionado: ', 'Added: ') + r.text + L(' · daqui a 1 hora', ' · in 1 hour'), [
          { label: L('Escolher hora', 'Pick a time'), fn: () => openEdit(r) },
          { label: L('Desfazer', 'Undo'), fn: () => { removeReminder(r); speak(L('Desfeito.', 'Undone.')); } },
        ]);
        await speak(L('Combinado. Lembro-te daqui a uma hora. Se quiseres outra hora, toca em escolher hora.', "Okay. I'll remind you in an hour. For another time, tap pick a time."));
        return;
      }
      return askTime(r, text, p);
    }
    toast(L('Adicionado: ', 'Added: ') + r.text, [
      { label: L('Editar', 'Edit'), fn: () => openEdit(r) },
      { label: L('Desfazer', 'Undo'), fn: () => { removeReminder(r); speak(L('Desfeito.', 'Undone.')); } },
    ]);
    await speak(confirmation(r) + callNote(r) + quietWarn(r));
  }
  // ---------- várias tarefas numa frase ----------
  const PARSER = () => (EN && window.LembreteParserEN ? LembreteParserEN : LembreteParser);
  const DOW_RE_PT = '(?:domingo|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado)s?(?:-feiras?)?';
  const DOW_RE_EN = '(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)s?';
  // o que marca o início de um novo pedido: uma hora, um dia, «lembra-me»
  const TRIG_PT = new RegExp('^(?:(?:lembra|avisa|relembra|recorda)[- ]?me|lembrar-me|não te esqueças|[àa]s\\s+\\S|ao meio-dia|à meia-noite|amanhã|depois de amanhã|hoje|logo|esta (?:manhã|tarde|noite)|daqui a|dentro de|(?:na|no|à|ao|nesta|neste|na próxima|no próximo)\\s+' + DOW_RE_PT + '|' + DOW_RE_PT + '\\b|dia \\d|todos os|todas as|de \\d+ em|a cada|de hora a hora|pelas?\\s+\\d)', 'i');
  const TRIG_EN = new RegExp('^(?:remind me|tell me|don\'t forget|at\\s+\\S|tomorrow|today|tonight|this (?:morning|afternoon|evening)|in\\s+(?:\\d|a |an |half)|(?:on|next|this)\\s+' + DOW_RE_EN + '|' + DOW_RE_EN + '\\b|every\\b|at noon|at midnight)', 'i');
  // o contexto de dia que passa para a parte seguinte: «amanhã às 5 X e às 6 Y» → Y também é amanhã
  const DAYCTX_PT = new RegExp('(?:depois de amanhã|amanhã|hoje|esta (?:manhã|tarde|noite)|(?:na|no|nesta|neste|na próxima|no próximo)\\s+' + DOW_RE_PT + '|todos os dias(?: úteis)?|todas as (?:manhãs|tardes|noites)|(?:todas as|todos os|às|aos)\\s+' + DOW_RE_PT + '(?:\\s*(?:,|e)\\s*' + DOW_RE_PT + ')*|de segunda a sexta|aos fins de semana|(?:no )?dia \\d{1,2}(?: de [a-zç]+)?)', 'i');
  const DAYCTX_EN = new RegExp('(?:the day after tomorrow|tomorrow|today|tonight|this (?:morning|afternoon|evening)|(?:on|next|this)\\s+' + DOW_RE_EN + '|every\\s+(?:day|weekday|' + DOW_RE_EN + ')|on weekdays|on weekends|on the \\d{1,2}(?:st|nd|rd|th)?)', 'i');
  function splitTasks(text) {
    const P = PARSER(), TRIG = EN ? TRIG_EN : TRIG_PT, CTX = EN ? DAYCTX_EN : DAYCTX_PT;
    // separadores: «, », «. », « e », « e depois », « e também », « depois »
    const SEP = EN ? /(\s*[,.;]\s*(?:and\s+)?(?:then\s+|also\s+)?|\s+and\s+(?:then\s+|also\s+)?|\s+then\s+)/i
                   : /(\s*[,.;]\s*(?:e\s+)?(?:depois\s+|também\s+|ainda\s+)?|\s+e\s+(?:depois\s+|também\s+|ainda\s+)?|\s+depois\s+)/i;
    const bits = text.trim().replace(/[.!?]+$/, '').split(SEP);
    if (bits.length < 3) return null;
    const noTask = (q) => /^(?:lembrete|reminder)$/i.test(q.task);
    // junta pedaços até haver um corte válido
    const parts = [];
    let cur = bits[0];
    for (let i = 1; i < bits.length; i += 2) {
      const sep = bits[i], next = bits[i + 1] || '';
      const n = next.trim();
      // «entre as 9 e as 17», «das 9 às 5 e meia», «às 5 e 20»: não é outro pedido
      const range = EN ? /\b(?:between|from)\s+(?:\S+\s+){0,2}$/i.test(cur + ' ') && /\band\b/i.test(sep)
                       : /\bentre\s+(?:[àa]s?\s+)?\S+\s*$/i.test(cur) && /\be\b/.test(sep);
      const qn = n ? P.parse(n, { defaultInterval: 60 }) : null;
      const strongSep = /depois|também|ainda|then|also|[,.;]/i.test(sep);
      // a parte da esquerda tem de ser um pedido: com tarefa ou com hora («às segundas e quartas» não)
      const qc = P.parse(cur, { defaultInterval: 60 });
      const leftOk = !noTask(qc) || /\d/.test(cur);
      const cutHere = n && !range && leftOk && qn && !qn.noTime && (TRIG.test(n) || (strongSep && !noTask(qn))
        || (!P.parse(cur, { defaultInterval: 60 }).noTime && !noTask(qn) && n.split(/\s+/).length >= 3));
      if (cutHere) { parts.push(cur); cur = next; } else cur += sep + next;
    }
    parts.push(cur);
    if (parts.length < 2) return null;
    // cada parte com o seu texto; o dia passa para as seguintes se não disserem outro
    let ctx = '';
    const out = parts.map(t0 => {
      let t = t0.trim();
      const own = t.match(CTX);
      if (own) ctx = own[0];
      else if (ctx) t = ctx + ' ' + t;
      return { text: t, p: P.parse(t, { defaultInterval: 60 }) };
    });
    // «às 8 e às 20 tomar o comprimido»: a parte sem tarefa usa a tarefa da outra
    const named = out.find(o => !noTask(o.p));
    if (!named) return null;
    out.forEach(o => { if (noTask(o.p) && !o.p.say) { o.text = o.text + ' ' + named.p.task.toLowerCase(); o.p = P.parse(o.text, { defaultInterval: 60 }); } });
    // só vale a pena se ficarem pelo menos duas com hora; as que não têm hora pergunta-se depois
    if (out.filter(o => !o.p.noTime).length < 1 || out.every(o => o.p.noTime)) return null;
    if (out.length > 5) return null;
    return out;
  }
  function makeReminder(text, p) {
    const r = {
      id: Math.random().toString(36).slice(2, 10),
      text: p.task, interval: p.interval, firstAt: p.firstAt, end: p.end,
      once: p.once, hasDeadline: p.hasDeadline, createdAt: Date.now(), lastAt: 0, done: false,
      said: text, say: p.say || null, forMs: p.forMs || null, recur: p.recur || null,
    };
    r.call = resolveCall(r);
    reminders.push(r);
    return r;
  }
  async function addMany(list, opts) {
    const made = list.map(o => ({ r: makeReminder(o.text, o.p), o }));
    made.forEach(({ r, o }) => nativeLog(L('Ouvi', 'Heard') + ': «' + o.text + '» → ' + r.text));
    lastCreated = made[made.length - 1].r;
    save(); render();
    const timed = made.filter(m => !m.o.p.noTime || m.r.recur || m.r.say), untimed = made.filter(m => !timed.includes(m));
    toast(L('Adicionados: ', 'Added: ') + made.map(m => m.r.text).join(' · '), [
      { label: L('Desfazer', 'Undo'), fn: () => { made.forEach(m => removeReminder(m.r)); speak(L('Desfeito.', 'Undone.')); } },
    ]);
    const first = cap(rawConfirmation(timed[0].r)).match(/^[^.]*\./)[0];
    // «Amanhã às 9 … Às 11 …» (não repete «amanhã»)
    let prevDay = null;
    const body = timed.map(m => {
      let c = cap(rawConfirmation0(m.r).replace(/^(?:Combinado|Okay)\.\s*/, ''));
      const d = !m.r.recur && m.r.once ? dayWord(m.r.firstAt).trim() : null;
      if (d && d === prevDay) c = EN ? c.replace(new RegExp('\\s(?:on\\s+)?' + d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+'), ' ')
        : cap(c.replace(new RegExp('^' + cap(d).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+'), ''));
      prevDay = d;
      return c + callNote(m.r);
    }).join(' ');
    await speak(first + ' ' + L('São ' + made.length + ' lembretes. ', made.length + ' reminders. ') + body + quietWarn(timed[0].r));
    for (const m of untimed) {
      if (!reminders.includes(m.r)) continue;
      if (opts.typed || !CAN_LISTEN) { await speak(L('E ' + softLower(m.r.text) + ' fica para daqui a uma hora; podes mudar em editar.', 'And ' + softLower(m.r.text) + " is in an hour; you can change it in edit.")); continue; }
      await askTime(m.r, m.o.text, m.o.p);
    }
  }
  const callNote = (r) => {
    if (r.call) return L(' Quando for a hora, pergunto se queres que ligue a ' + r.call.name + '.', " When it's time, I'll ask if you want me to call " + r.call.name + '.');
    const q = NATIVE && NATIVE.findContact && !(r.recur && r.recur.every) ? callQuery(r.text) : '';
    if (!q) return '';
    if (!settings.callOn) {
      // só as primeiras vezes, para não chatear
      let n = 0; try { n = +localStorage.getItem('callHint') || 0; localStorage.setItem('callHint', n + 1); } catch (e) {}
      return n < 3 ? L(' Se quiseres que eu faça a chamada, liga «Ligar a partir do aviso» nas Definições, em Avisos.', ' If you want me to make the call, turn on “Call from the reminder” in Settings, under Reminders.') : '';
    }
    return L(' Não encontrei ' + q + ' nos teus contactos.', " I couldn't find " + q + ' in your contacts.');
  };

  const NO_TIME_RE = /^(?:tanto faz|n[ãa]o sei|qualquer (?:hora|altura)|quando quiseres|whatever|any ?time|i don'?t know|don'?t know|doesn'?t matter|não interessa)/;
  async function askTime(r, text, p) {
    const tomorrow = !!dayWord(r.firstAt).trim();
    // o dia certo: «amanhã», «na segunda-feira, dia 7» (antes dizia sempre «amanhã»)
    const dw = dayWord(r.firstAt).trim();
    const onDay = !dw ? '' : /^amanh|^tomorrow/.test(dw) ? dw : EN ? 'on ' + dw : (/^(s[áa]bado|domingo)/.test(dw) ? 'no ' : 'na ') + dw;
    // pergunta com exemplos, para se perceber que é para dizer uma hora
    const task = softLower(r.text);
    const ex = tomorrow ? L(' Diz, por exemplo, «às 10» ou «às 3 da tarde».', ' Say, for example, “at 10” or “at 3 pm”.')
                        : L(' Diz, por exemplo, «às 5 da tarde» ou «daqui a meia hora».', ' Say, for example, “at 5 pm” or “in half an hour”.');
    await speak((settings.momMode ? L('Está bem, ' + momName() + ': ', 'Okay, ' + momName() + ': ') : L('Combinado: ', 'Okay: ')) + task + '. '
      + (tomorrow && onDay ? L('A que horas queres que te lembre ' + onDay + '?', 'What time ' + onDay + ' should I remind you?') : L('A que horas queres que te lembre?', 'What time should I remind you?')) + ex);
    if (!reminders.includes(r)) return;
    let ans = '';
    micBusy = true;
    $('mic').classList.add('listening');
    $('micLabel').textContent = L('A ouvir…', 'Listening…');
    $('transcript').textContent = L('A que horas? Ex.: «às 6», «daqui a meia hora»', 'What time? E.g. “at 6”, “in half an hour”');
    try { ans = await listen({ maxMs: 8000, onInterim: (t) => { $('transcript').textContent = '“' + t + '”'; } }); } catch (e) {}
    micBusy = false;
    $('mic').classList.remove('listening');
    $('micLabel').textContent = L('Toca e fala', 'Tap and talk');
    nativeLog(ans ? L('Hora: «', 'Time: “') + ans + L('»', '”') : L('Sem resposta à hora', 'No answer for the time'));
    const keep = async (msg) => {
      $('transcript').textContent = '';
      toast(L('Adicionado: ', 'Added: ') + r.text + ' · ' + hm(r.firstAt), [{ label: L('Escolher hora', 'Pick a time'), fn: () => openEdit(r) }]);
      await speak(msg);
    };
    if (!ans || NO_TIME_RE.test(ans.toLowerCase().trim())) {
      if (tomorrow) return keep(L('Está bem, lembro-te ' + (onDay || '') + ' às ' + sayTime(r.firstAt) + '.', "Okay, I'll remind you " + onDay + ' at ' + sayTime(r.firstAt) + '.'));
      return keep(L('Está bem, lembro-te daqui a uma hora.', "Okay, I'll remind you in an hour."));
    }
    $('transcript').textContent = '“' + ans + '”';
    hideTranscriptSoon();
    // junta a resposta ao que tinha dito: «ir ao supermercado» + «às 6» = «ir ao supermercado às 6»
    const q = (EN && window.LembreteParserEN ? LembreteParserEN : LembreteParser).parse(text + ' ' + ans, { defaultInterval: 60 });
    if (q.noTime || !reminders.includes(r)) {
      return keep(tomorrow ? L('Não percebi a hora. Fica ' + onDay + ' às ' + sayTime(r.firstAt) + ', e podes mudar em editar.', "I didn't catch the time. It's " + onDay + ' at ' + sayTime(r.firstAt) + '; you can change it in edit.')
        : L('Não percebi a hora. Fica para daqui a uma hora, e podes mudar em editar.', "I didn't catch the time. I'll remind you in an hour; you can change it in edit."));
    }
    Object.assign(r, { text: q.task || r.text, interval: q.interval, firstAt: q.firstAt, end: q.end, once: q.once, hasDeadline: q.hasDeadline,
      forMs: q.forMs || null, recur: q.recur || null, said: text + ' · ' + ans, lastAt: 0 });
    r.call = resolveCall(r);
    save(); render();
    toast(L('Adicionado: ', 'Added: ') + r.text, [
      { label: L('Editar', 'Edit'), fn: () => openEdit(r) },
      { label: L('Desfazer', 'Undo'), fn: () => { removeReminder(r); speak(L('Desfeito.', 'Undone.')); } },
    ]);
    await speak(confirmation(r) + callNote(r) + quietWarn(r));
  }

  // ---------- não incomodar (por voz) ----------
  const DND_RE = /n[ãa]o\s+(?:me\s+)?(?:incomodes|incomode|chateies|interrompas|avises)|n[ãa]o\s+incomodar|modo\s+(?:de\s+)?sil[êe]ncio|sem\s+avisos|n[ãa]o\s+quero\s+(?:ser\s+incomodad[oa]|avisos)|\b(?:do\s+not\s+disturb|don'?t\s+disturb|no\s+reminders|leave\s+me\s+alone|quiet\s+time)\b/;
  const DND_OFF_RE = /(?:j[áa]\s+)?podes\s+(?:voltar\s+a\s+)?(?:incomodar|avisar|falar)|(?:desliga|acaba|cancela|termina|tira)r?\s+(?:o\s+)?(?:modo\s+)?(?:n[ãa]o\s+incomodar|sil[êe]ncio)|\byou\s+can\s+(?:disturb|remind)\s+me\b|\b(?:turn\s+off|cancel|end|stop)\s+(?:the\s+)?(?:do\s+not\s+disturb|quiet\s+time)\b/;
  async function startDnd(text) {
    const now = Date.now();
    const s = ' ' + text.toLowerCase()
      .replace(/(?:na|durante a)\s+próxima\s+hora|(?:for\s+)?the\s+next\s+hour/g, ' durante 1 hora ')
      .replace(/(?:for\s+)?an\s+hour/g, ' for 1 hour ')
      .replace(/(?:durante\s+)?uma\s+hora/g, ' durante 1 hora ') + ' ';
    const p = (EN && window.LembreteParserEN ? LembreteParserEN : LembreteParser).parse(s, { defaultInterval: 60 });
    let from = now, to = null;
    if (p.win && p.win.to > now) { from = Math.max(now, p.win.from || now); to = p.win.to; }
    else if (p.once && p.firstAt > now && /\b(?:at[ée]|until|till)\b/.test(s)) to = p.firstAt;
    if (!to) to = now + 60 * MIN;
    const old = settings.dnd;
    if (old && old.to <= now) { reminders.forEach(r => { if (!r.done) r.lastAt = Math.max(r.lastAt || 0, old.to); }); save(); }
    settings.dnd = { from, to };
    saveSettings(); render();
    const later = from > now + MIN;
    toast(later ? L('Não incomodar: ' + hm(from) + '–' + hm(to), 'Do not disturb: ' + hm(from) + '–' + hm(to))
                : L('Não incomodar até às ' + hm(to), 'Do not disturb until ' + hm(to)),
      [{ label: L('Cancelar', 'Cancel'), fn: () => stopDnd(false) }]);
    nativeLog(L('Ouvi', 'Heard') + ': «' + text + '» → ' + L('não incomodar ', 'do not disturb ') + hm(from) + '–' + hm(to));
    await speak(later
      ? L('Combinado. Das ' + sayTime(from) + ' às ' + sayTime(to) + ' não te incomodo.', 'Okay. From ' + sayTime(from) + ' to ' + sayTime(to) + " I won't disturb you.")
      : L('Combinado. Até às ' + sayTime(to) + ' não te incomodo.', "Okay. I won't disturb you until " + sayTime(to) + '.'));
  }
  async function stopDnd(say) {
    const had = !!dndNow();
    // fecha a janela agora: o que estava adiado toca já, as repetições caladas não voltam
    if (had) settings.dnd = { from: Math.min(settings.dnd.from, Date.now()), to: Date.now() };
    saveSettings(); render();
    if (say) await speak(had ? L('Pronto, já te volto a avisar.', "Okay, I'll remind you again.") : L('Não estava a pausar os avisos.', "Reminders weren't paused."));
  }
  function renderDnd() {
    const d = dndNow(), bar = $('dndBar');
    if (!bar) return;
    bar.hidden = !d;
    if (!d) return;
    $('dndText').textContent = d.from > Date.now()
      ? L('Não incomodar das ' + hm(d.from) + ' às ' + hm(d.to), 'Do not disturb ' + hm(d.from) + '–' + hm(d.to))
      : L('Não incomodar até às ' + hm(d.to), 'Do not disturb until ' + hm(d.to));
  }

  function findByWords(phrase) {
    const words = phrase.toLowerCase().split(/\s+/).filter(w => w.length > 2);
    let best = null, bestScore = 0;
    reminders.filter(r => !r.done).forEach(r => {
      const txt = r.text.toLowerCase();
      const sc = words.filter(w => txt.includes(w)).length;
      if (sc > bestScore) { best = r; bestScore = sc; }
    });
    return best;
  }

  async function deleteByVoice(r) {
    const copy = JSON.parse(JSON.stringify(r));
    removeReminder(r);
    nativeLog(L('Apagado por voz: ', 'Deleted by voice: ') + r.text);
    toast(L('Apagado: ', 'Deleted: ') + r.text, [{ label: L('Desfazer', 'Undo'), fn: () => { reminders.push(copy); save(); render(); speak(L('Desfeito.', 'Undone.')); } }]);
    await speak(L('Apaguei: ', 'Deleted: ') + softLower(r.text) + '.');
  }
  // «para as 5», «para amanhã», «para sexta às 10», «para daqui a meia hora». Devolve false se não percebeu a hora/dia.
  async function moveByVoice(r, when) {
    let w = ' ' + when.trim().toLowerCase() + ' ';
    w = w.replace(/^ as /, ' às ').replace(/^ (\d{1,2}(?:[:h.]\d{2})?h?) /, ' às $1 ').replace(/^ (meio-dia|meia-noite)/, ' ao $1')
      .replace(/^ (segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)/, ' na $1').replace(/^ (monday|tuesday|wednesday|thursday|friday|saturday|sunday)/, ' on $1');
    const P = EN && window.LembreteParserEN ? LembreteParserEN : LembreteParser;
    const q = P.parse('x' + w, { defaultInterval: 60 });
    const dayOnly = q.noTime && /amanh|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo|\bdia \d|\d+ de |\d+\/\d+|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday/.test(w);
    if ((q.noTime && !dayOnly) || q.recur || !q.once) return false;
    if (r.cal) { await speak(L('Esse vem do teu calendário. Muda-o no Google Calendar e eu acompanho.', "That one comes from your calendar. Change it in Google Calendar and I'll follow.")); return true; }
    const ref = new Date((nextEvent(r) || { at: r.firstAt }).at);
    let at = q.firstAt;
    const saysDay = /amanh|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo|\bdia \d|\d+ de |\d+\/\d+|hoje|daqui|dentro de|tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\bin \d/.test(w);
    if (dayOnly) { const d = new Date(q.firstAt); d.setHours(ref.getHours(), ref.getMinutes(), 0, 0); at = d.getTime(); }
    else if (!saysDay && ref.getTime() > Date.now()) {
      // só a hora («para as 5»): fica no mesmo dia que já tinha
      const qd = new Date(q.firstAt), d = new Date(ref); d.setHours(qd.getHours(), qd.getMinutes(), 0, 0);
      at = d.getTime() > Date.now() ? d.getTime() : q.firstAt;
    }
    const copy = JSON.parse(JSON.stringify(r));
    if (r.recur) {
      if (dayOnly) { await speak(L('Esse lembrete repete-se. Diz-me a hora nova, por exemplo: muda o ' + softLower(r.text) + ' para as 9.', 'That one repeats. Tell me the new time, for example: move ' + softLower(r.text) + ' to 9.')); return true; }
      const d = new Date(at); r.recur.h = d.getHours(); r.recur.m = d.getMinutes();
      r.lastAt = Date.now(); r.firstAt = LembreteParser.nextRecur(r.recur, Date.now())[0];
    } else {
      const shift = at - (r.firstAt || at);
      r.firstAt = at;
      if (!r.once && r.end) r.end += shift;
      r.lastAt = Math.min(Date.now(), at - 1);
    }
    r.snoozeAt = null; r.quietUntil = null; r.lastDoneAt = null; r.done = false;
    save(); render();
    nativeLog(L('Mudado por voz: ', 'Moved by voice: ') + r.text + ' → ' + hm(r.firstAt));
    toast(L('Mudado: ', 'Moved: ') + r.text + ' · ' + (dayWord(r.firstAt) || '') + hm(r.firstAt), [{ label: L('Desfazer', 'Undo'), fn: () => { Object.assign(r, copy); save(); render(); speak(L('Desfeito.', 'Undone.')); } }]);
    await speak(L('Feito, mudei. ', 'Done, moved. ') + confirmation(r).replace(/^(?:Combinado|Okay)\.\s*/, '').replace(/^\S/, c => c.toUpperCase()) + quietWarn(r));
    return true;
  }

  // «o que tenho amanhã?», «e hoje?», «esta semana?», «na sexta?»
  function listWindow(t) {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const day = (n) => [d0.getTime() + n * 864e5, d0.getTime() + (n + 1) * 864e5];
    if (/depois de amanh|day after tomorrow/.test(t)) return [...day(2), L('Depois de amanhã', 'The day after tomorrow')];
    if (/amanh|tomorrow/.test(t)) return [...day(1), L('Amanhã', 'Tomorrow')];
    if (/hoje|today/.test(t)) return [Date.now(), day(0)[1], L('Hoje', 'Today')];
    if (/semana|week/.test(t)) return [Date.now(), d0.getTime() + 7 * 864e5, L('Esta semana', 'This week'), true];
    const names = EN ? ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] : ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
    const k = names.findIndex(n => t.includes(n) || (n === 'terça' && t.includes('terca')) || (n === 'sábado' && t.includes('sabado')));
    if (k >= 0) { const n = (k - new Date().getDay() + 7) % 7 || 7; return [...day(n), cap(dayWord(day(n)[0]).trim())]; }
    return null;
  }
  // o que acontece numa janela de tempo: [{text, at}], já ordenado (lembretes e eventos do calendário)
  function itemsBetween(a, b) {
    const out = [];
    reminders.filter(r => !r.done).forEach(r => {
      if (r.cal) { if (r.cal.begin >= a && r.cal.begin < b) out.push({ text: r.text, at: r.cal.begin }); return; }
      const e = plan(r).find(x => x.kind !== 'nag' && x.kind !== 'final' && x.at >= a && x.at < b && x.at > (r.lastAt || 0));
      if (e) out.push({ text: r.text, at: e.at });
    });
    return out.sort((x, y) => x.at - y.at);
  }
  function sayItems(items, withDay) {
    const parts = items.slice(0, 6).map(x => softLower(x.text) + (withDay ? ', ' + (dayWord(x.at).trim() || L('hoje', 'today')) : '') + L(' às ', ' at ') + sayTime(x.at));
    if (items.length > 6) parts.push(L('mais ' + (items.length - 6), (items.length - 6) + ' more'));
    return parts.length < 2 ? parts.join('') : parts.slice(0, -1).join(', ') + L(' e ', ' and ') + parts[parts.length - 1];
  }
  async function readDay(win) {
    const [a, b, label, withDay] = win;
    const items = itemsBetween(a, b);
    if (!items.length) return speak(label + L(' não tens nada marcado.', " you have nothing scheduled."));
    await speak(label + L(' tens ', ' you have ') + items.length + (items.length === 1 ? L(' evento: ', ' event: ') : L(' eventos: ', ' events: ')) + sayItems(items, withDay) + '.');
  }

  async function readList(t) {
    const win = t ? listWindow(t) : null;
    if (win) return readDay(win);
    const open = reminders.filter(r => !r.done);
    if (!open.length) return speak(L('Não tens nada pendente. Boa!', 'You have nothing pending. Nice!'));
    const parts = open.map(r => {
      if (r.recur && r.recur.every) return r.text + ', ' + recurLabel(r.recur) + ', ' + sayInterval(r.recur.every);
      if (r.recur) return r.text + ', ' + recurLabel(r.recur) + L(' às ', ' at ') + sayTime(r.firstAt);
      if (r.once) return r.text + ', ' + dayWord(r.firstAt) + L('às ', 'at ') + sayTime(r.firstAt);
      if (r.hasDeadline) return r.text + L(', até às ', ', by ') + sayTime(r.end);
      return r.text;
    });
    await speak(L('Tens ', 'You have ') + open.length + (open.length === 1 ? L(' evento', ' thing') : L(' eventos', ' things')) + L(' por fazer. ', ' to do. ') + parts.join('. ') + '.');
  }

  // aberto pelo widget do ecrã principal (ou pelo atalho do ícone): começa logo a ouvir
  function checkListenRequest() {
    if (!NATIVE || !NATIVE.takeListen || !NATIVE.takeListen()) return;
    if (micBusy || $('welcomeDlg').open) return;
    // há um aviso no ecrã: o microfone serve na mesma (para responder ao aviso ou para criar um lembrete novo)
    if (!$('alert').hidden) { cancelSpeech(); stopListening(); $('alertHint').textContent = ''; }
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    setTimeout(() => { if (!micBusy) onMic(); }, 350);
  }

  // ---------- microfone ----------
  let micBusy = false;
  async function onMic() {
    unlock();
    if (micBusy && NATIVE && !nativeListen) { micBusy = false; $('mic').classList.remove('listening'); $('micLabel').textContent = L('Toca e fala', 'Tap and talk'); return; } // botão preso sem escuta: destrava
    if (micBusy) { stopListening(); return; } // segundo toque: terminei de falar
    if (!CAN_LISTEN) { setTyping(true); toast(L('Este browser não percebe voz. Usa o Chrome, o Edge ou o Safari, ou escreve.', "This browser doesn't understand speech. Use Chrome, Edge or Safari, or type.")); return; }
    cancelSpeech();
    micBusy = true;
    $('mic').classList.add('listening');
    $('micLabel').textContent = L('Toca para terminar', 'Tap to finish');
    clearTimeout(transcriptTimer);
    $('transcript').textContent = '';
    try {
      const overAlert = !$('alert').hidden;
      if (overAlert) $('alertHint').textContent = L('A ouvir… diz «feito», ou um lembrete novo.', 'Listening… say “done”, or a new reminder.');
      const text = await listen({ onInterim: (t) => { $('transcript').textContent = '“' + t + '”'; if (overAlert && !$('alert').hidden) $('alertHint').textContent = '“' + t + '”'; } });
      if (overAlert) $('alertHint').textContent = '';
      $('mic').classList.remove('listening');
      $('micLabel').textContent = L('Toca e fala', 'Tap and talk');
      micBusy = false;
      if (!text) { $('transcript').textContent = L('Não ouvi nada. Tenta outra vez.', "I didn't hear anything. Try again."); hideTranscriptSoon(); return; }
      $('transcript').textContent = '“' + text + '”';
      // com um aviso no ecrã: «feito», «adia 15 minutos», «apaga» respondem ao aviso; outra coisa é um lembrete novo
      if (!$('alert').hidden && current) {
        const t = text.toLowerCase().trim();
        const short = t.split(/\s+/).length <= 5;
        const isAnswer = short && (/^(?:(?:já\s+)?(?:feito|fiz|está|foi|fui|tratei)|pronto|despachad|done|did it|finished|all done|feito tudo)\b/.test(t)
          || /^(?:adia|adiar|mais tarde|depois|snooze|later)\b/.test(t) || /^(?:apaga|apagar|esquece|delete|forget it)\b/.test(t)
          || (current.r && current.r.call && YES_RE.test(t)));
        if (isAnswer) { await answerAlert(text, current.r, 0); hideTranscriptSoon(); return; }
        hideAlert(); // o aviso fica por fazer (volta a lembrar), e segue para o lembrete novo
      }
      await handleInput(text);
      hideTranscriptSoon();
    } catch (e) {
      micBusy = false;
      $('mic').classList.remove('listening');
      $('micLabel').textContent = L('Toca e fala', 'Tap and talk');
      if (e.message === 'superseded') { $('transcript').textContent = ''; return; } // outra escuta tomou o lugar desta
      const msg = e.message === 'not-allowed' || e.message === 'service-not-allowed'
        ? (NATIVE ? L('Tens de autorizar o microfone: Definições do Android → Apps → Mamly → Permissões.', 'Allow the microphone: Android Settings → Apps → Mamly → Permissions.')
                  : L('Tens de dar autorização ao microfone (no cadeado ao lado do endereço).', 'Allow the microphone (padlock next to the address).'))
        : e.message === 'network' ? L('O reconhecimento de voz precisa de internet.', 'Speech recognition needs internet.') : L('Não consegui ouvir. Tenta outra vez ou escreve.', "I couldn't hear you. Try again or type.");
      $('transcript').textContent = msg;
      hideTranscriptSoon(8000);
    }
  }
  // o texto ouvido fica uns segundos (para confirmares) e depois sai sozinho
  let transcriptTimer = 0;
  function hideTranscriptSoon(ms) {
    clearTimeout(transcriptTimer);
    transcriptTimer = setTimeout(() => { if (!micBusy) $('transcript').textContent = ''; }, ms || 4000);
  }

  // ---------- desenhar ----------
  const ICON = {
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2Z"/></svg>',
    repeat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 7h10v3l4-4-4-4v3H5v6h2V7Zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4Z"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 10.4 3.5 2.1-.8 1.3L11 13V7h2v5.4Z"/></svg>',
    bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.4-2h-4.8a2.5 2.5 0 0 0 2.4 2Zm7-6V11a7 7 0 0 0-5.5-6.8V3.5a1.5 1.5 0 0 0-3 0v.7A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z"/></svg>',
    say: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3 10v4h4l5 4V6L7 10H3Zm13.5 2A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4Z"/></svg>',
    undo: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12.5 8c-2.6 0-5 1-6.9 2.6L2 7v9h9l-3.6-3.6A8 8 0 0 1 20.1 16l2.4-.8A10.5 10.5 0 0 0 12.5 8Z"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 17.3V21h3.7L17.8 9.9l-3.7-3.7L3 17.3ZM20.7 7a1 1 0 0 0 0-1.4l-2.3-2.3a1 1 0 0 0-1.4 0l-1.8 1.8 3.7 3.7L20.7 7Z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12ZM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4Z"/></svg>',
  };
  const shortInterval = (min) => EN ? cap(sayInterval(min)) : min < 1 ? 'De ' + Math.round(min * 60) + ' em ' + Math.round(min * 60) + ' s' : min === 1 ? 'De minuto a minuto' : min === 60 ? 'De hora a hora' : min === 30 ? 'De meia em meia hora' : min % 60 === 0 ? 'De ' + (min / 60) + ' em ' + (min / 60) + ' h' : 'De ' + min + ' em ' + min + ' min';

  // ---------- apoiantes (web/supporters.js) ----------
  const SUP = window.MAMLY_SUPPORTERS || {};
  const supOk = (s) => s && s.name && s.logo && /^https?:\/\//.test(s.url || '');
  const supMain = supOk(SUP.main) ? SUP.main : null;
  const supOthers = (SUP.others || []).filter(supOk);
  const supLogo = (s) => (s.logoDark ? '<picture><source srcset="' + esc(s.logoDark) + '" media="(prefers-color-scheme: dark)">' : '')
    + '<img class="sp-logo' + (s.round ? ' sp-round' : s.logoDark ? '' : ' sp-nodark') + '" src="' + esc(s.logo) + '" alt="' + esc(s.name) + '">' + (s.logoDark ? '</picture>' : '');
  const supLink = (s, inner, cls) => '<a' + (cls ? ' class="' + cls + '"' : '') + ' href="' + esc(s.url) + '" target="_blank" rel="noopener sponsored">' + inner + '</a>';
  function renderSupporters(openCount) {
    $('spStrip').hidden = !supMain || openCount === 0;
    $('spEmpty').hidden = !supMain;
    if (!supMain) return;
    $('spStrip').innerHTML = '<small>' + L('Com o apoio de', 'Supported by') + '</small>' + supLink(supMain, supLogo(supMain));
    $('spEmpty').innerHTML = L('Este momento de calma é oferecido por', 'This calm moment is brought to you by') + '<br>' + supLink(supMain, supLogo(supMain));
  }
  function renderSupportWall() {
    if (!supMain && !supOthers.length) { $('supportMail').hidden = !SUP.open; return; } // cartão «Este espaço pode ser teu»
    const mail = EN ? 'mailto:hello@mamly.app?subject=Supporting%20Mamly' : 'mailto:ola@mamly.app?subject=Quero%20apoiar%20o%20Mamly';
    $('spWall').innerHTML = '<h4>' + L('Apoiantes do Mamly', 'Mamly supporters') + ' 💛</h4>'
      + (supMain ? supLink(supMain, supLogo(supMain) + '<span>' + L('Apoiante principal', 'Main supporter') + '</span>', 'sp-main') : '')
      + (supOthers.length ? '<div class="sp-grid">' + supOthers.map(s => supLink(s, supLogo(s))).join('') + '</div>' : '')
      + '<p class="sp-cta">' + L('Queres aparecer aqui?', 'Want to be here?') + ' <a href="' + mail + '">' + L('Fala connosco', 'Get in touch') + '</a></p>';
    $('spWall').hidden = false;
    $('supportMail').hidden = true;
  }

  function render() {
    renderDnd();
    const byNext = (a, b) => {
      const na = nextEvent(a), nb = nextEvent(b);
      return (na ? na.at : 9e15) - (nb ? nb.at : 9e15);
    };
    // os eventos do calendário ficam numa secção à parte (recolhida), e só os que ainda vão ter aviso
    const open = reminders.filter(r => !r.done && !r.cal).sort(byNext);
    const cal = reminders.filter(r => !r.done && r.cal && nextEvent(r)).sort(byNext);
    const done = reminders.filter(r => r.done).sort((a, b) => b.doneAt - a.doneAt);
    $('list').innerHTML = open.map(itemHTML).join('');
    $('calWrap').hidden = cal.length === 0;
    $('calCount').textContent = String(cal.length);
    $('calList').innerHTML = cal.map(itemHTML).join('');
    $('empty').hidden = open.length > 0 || cal.length > 0;
    renderSupporters(open.length);
    $('count').textContent = open.length ? String(open.length) : '';
    $('doneWrap').hidden = done.length === 0;
    $('doneCount').textContent = String(done.length);
    $('doneList').innerHTML = done.map(r => `<li class="item finished" data-id="${r.id}">
        <span class="check" aria-hidden="true">${ICON.check}</span>
        <div class="item-body"><p class="item-task">${esc(r.text)}</p></div>
        <div class="item-when"><small>${L('feito às ', 'done at ')}${hm(r.doneAt)}</small>
          <span style="display:flex;gap:6px"><button class="say" data-act="undo" aria-label="${L('Voltar a pôr na lista', 'Put back on the list')}" title="${L('Desfazer', 'Undo')}">${ICON.undo}</button>
          <button class="say" data-act="delete" aria-label="${L('Apagar', 'Delete')}" title="${L('Apagar', 'Delete')}">${ICON.trash}</button></span></div></li>`).join('');
    renderHeader(open, done);
    updateCountdowns();
  }

  function renderHeader(open, done) {
    const h = new Date().getHours();
    const hello = EN ? (h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening')
                     : (h < 6 ? 'Boa noite' : h < 13 ? 'Bom dia' : h < 20 ? 'Boa tarde' : 'Boa noite');
    $('greeting').textContent = hello + (settings.name ? ', ' + settings.name : settings.momMode ? L(', meu amor', ', sweetheart') : '') + (settings.momMode ? ' 💛' : '.');
    $('today').textContent = cap(new Date().toLocaleDateString(L('pt-PT', 'en-GB'), { weekday: 'long', day: 'numeric', month: 'short' }).replace('.', ''));
    document.querySelector('.list-head').hidden = open.length === 0;
    const n = open.length;
    $('summary').innerHTML = n === 0
      ? (done.length ? L('Tudo feito. <b>Boa!</b>', 'All done. <b>Nice!</b>') : L('Nada pendente. Diz-me o que tens de fazer.', 'Nothing pending. Tell me what you need to do.'))
      : EN ? 'You have <b>' + n + (n === 1 ? ' thing' : ' things') + '</b> to do' + (done.length ? ' · ' + done.length + ' already done' : '') + '.'
      : 'Tens <b>' + n + (n === 1 ? ' evento' : ' eventos') + '</b> por fazer' + (done.length ? ' · ' + done.length + ' já ' + (done.length === 1 ? 'feito' : 'feitos') : '') + '.';
  }

  function itemHTML(r) {
    const st = status(r);
    const tags = [];
    if (r.cal) tags.push(`<span class="tag">📅 ${esc(cap(dayWord(r.cal.begin) || L('hoje ', 'today ')) + L('às ', 'at ') + hm(r.cal.begin))}</span>`);
    else if (r.recur) tags.push(`<span class="tag">${ICON.repeat}${esc(cap(recurLabel(r.recur)) + (r.recur.every ? ' · ' + shortInterval(r.recur.every).toLowerCase() : ''))}</span>`);
    else if (r.once) tags.push(`<span class="tag">${ICON.bell}${L('Uma vez', 'Once')}</span>`);
    else tags.push(`<span class="tag">${ICON.repeat}${esc(shortInterval(r.interval))}</span>`);
    if (r.call) tags.push(`<span class="tag">📞 ${esc(r.call.name)}</span>`);
    if (r.hasDeadline) tags.push(`<span class="tag deadline">${ICON.clock}${EN ? 'by ' + dayWord(r.end) : dayWord(r.end) + 'até '}${hm(r.end)}</span>`);
    else if (!r.once && r.end) tags.push(`<span class="tag">${L('até', 'until')} ${hm(r.end)}</span>`);
    return `<li class="item ${st}" data-id="${r.id}">
      <button class="check" data-act="done" aria-label="${L('Marcar como feito', 'Mark as done')}">${ICON.check}</button>
      <button class="item-body" data-act="edit" aria-label="${L('Editar', 'Edit')} ${esc(r.text)}">
        <p class="item-task">${esc(r.text)}</p>
        <div class="item-meta">${tags.join('')}</div>
        ${r.hasDeadline ? `<div class="item-bar"><i data-bar="${r.id}"></i></div>` : ''}
      </button>
      <button class="item-when" data-act="edit" data-next="${r.id}" aria-label="${L('Editar', 'Edit')} ${esc(r.text)}"><b></b><small></small><span class="edit-hint">${ICON.edit}${L('Editar', 'Edit')}</span></button>
    </li>`;
  }

  const progress = (r, now) => {
    const from = r.createdAt || r.firstAt, to = r.end;
    return to > from ? Math.min(1, Math.max(0, (now - from) / (to - from))) : 1;
  };

  function updateCountdowns() {
    const now = Date.now();
    document.querySelectorAll('[data-next]').forEach(el => {
      const r = reminders.find(x => x.id === el.dataset.next);
      if (!r) return;
      const ev = nextEvent(r);
      const b = el.querySelector('b'), sm = el.querySelector('small');
      if (r.cal && !ev) { // evento do calendário sem mais avisos: mostra a hora do evento
        const cb = hm(r.cal.begin), cs = (dayWord(r.cal.begin) || L('hoje ', 'today ')).trim() + L(' · sem aviso', ' · no reminder');
        if (b.textContent !== cb) b.textContent = cb;
        if (sm.textContent !== cs) sm.textContent = cs;
        return;
      }
      if (ev && ev.kind === 'nag') { // já tocou e ainda não respondeste
        const nb = '!', ns = L('Fizeste? Volto às ', 'Done? Back at ') + hm(ev.at);
        if (b.textContent !== nb) b.textContent = nb;
        if (sm.textContent !== ns) sm.textContent = ns;
        return;
      }
      const big = ev ? bigTime(ev.at, now) : (r.hasDeadline || r.once ? '!' : '—');
      const small = ev ? (dayWord(ev.at) ? dayWord(ev.at).trim() : L('em ', 'in ') + shortDur(ev.at - now)) : (r.hasDeadline || r.once ? L('Já passou. Fizeste?', 'Time passed. Done?') : L('sem avisos', 'no reminders'));
      if (b.textContent !== big) b.textContent = big;
      if (sm.textContent !== small) sm.textContent = small;
    });
    document.querySelectorAll('[data-bar]').forEach(el => {
      const r = reminders.find(x => x.id === el.dataset.bar);
      if (r) el.style.width = Math.round(progress(r, now) * 100) + '%';
    });
    updateNext(now);
  }

  // cartão grande: o próximo aviso de todos
  function updateNext(now) {
    let best = null, bestEv = null;
    reminders.forEach(r => {
      if (r.done) return;
      const ev = nextEvent(r);
      if (ev && (!bestEv || ev.at < bestEv.at)) { best = r; bestEv = ev; }
    });
    $('next').hidden = !best;
    if (!best) return;
    $('next').dataset.id = best.id;
    const label = (EN ? { final: 'Last call', deadline: "Time's up", snooze: 'Back soon', once: 'Up next' } : { final: 'Último aviso', deadline: 'Hora limite', snooze: 'Volto a lembrar', once: 'A seguir' })[bestEv.kind] || L('Próximo aviso', 'Next reminder');
    setText('nextKind', label);
    setText('nextIn', dayWord(bestEv.at) ? cap(dayWord(bestEv.at).trim()) : L('daqui a ', 'in ') + shortDur(bestEv.at - now));
    setText('nextTime', bigTime(bestEv.at, now));
    setText('nextTask', best.text);
    const meta = best.cal ? '📅 ' + cap(dayWord(best.cal.begin) || L('hoje ', 'today ')) + L('às ', 'at ') + hm(best.cal.begin) : best.recur ? cap(recurLabel(best.recur)) : best.once ? L('Aviso único', 'One-time reminder') : shortInterval(best.interval) + (best.hasDeadline ? L(' · prazo às ', ' · due at ') + hm(best.end) : '');
    setText('nextMeta', meta);
    // anel: quanto falta para o próximo aviso (cheio = acabou de avisar, vazio = vai tocar)
    const span = best.once || best.recur ? Math.max(bestEv.at - Math.max(best.createdAt || now, best.recur ? best.lastAt || 0 : 0), MIN) : (bestEv.kind === 'regular' ? best.interval * MIN : 15 * MIN);
    const left = Math.min(1, Math.max(0, (bestEv.at - now) / span));
    $('nextRing').style.strokeDashoffset = String(326.7 * (1 - left));
    $('nextBarWrap').hidden = !best.hasDeadline;
    if (best.hasDeadline) $('nextBar').style.width = Math.round(progress(best, now) * 100) + '%';
  }
  // a menos de um minuto, mostra a contagem em segundos em vez da hora
  const bigTime = (at, now) => at - now < 60e3 ? Math.max(0, Math.ceil((at - now) / 1000)) + ' s' : hm(at);
  const setText = (id, t) => { const el = $(id); if (el.textContent !== t) el.textContent = t; };
  const shortDur = (ms) => {
    if (ms < 60e3) return Math.max(0, Math.ceil(ms / 1000)) + ' s';
    const m = Math.max(0, Math.ceil(ms / MIN));
    if (m < 60) return m + ' min';
    const h = Math.floor(m / 60), r = m % 60;
    return h + ' h' + (r ? ' ' + r + ' min' : '');
  };

  let toastTimer = null;
  // aviso pequeno em baixo: cartão no estilo da app — ícone, «Adicionado» por cima, o texto, e os botões numa linha
  function toast(text, actions, ms) {
    const el = $('toast');
    const m = String(text).match(/^([^:]{2,16}):\s+([\s\S]+)$/);
    const label = m ? m[1] : '', body = m ? m[2] : String(text);
    const good = /^(?:adicionad|added|feito|done|guardad|saved|mudad|moved)/i.test(label || body);
    const undo = /^(?:apagad|deleted|removid|removed)/i.test(label || body);
    const dur = ms || (actions && actions.length ? 9000 : 4000);
    el.className = 'toast' + (good ? ' t-ok' : undo ? ' t-warn' : '');
    el.innerHTML = '<div class="t-row"><span class="t-ico">' + (good ? ICON.check : undo ? ICON.trash : ICON.bell) + '</span>'
      + '<div class="t-txt">' + (label ? '<small>' + esc(label) + '</small>' : '') + '<b>' + esc(body) + '</b></div></div>'
      + '<div class="t-bar"><i style="animation-duration:' + dur + 'ms"></i></div>';
    if (actions && actions.length) {
      const row = document.createElement('div'); row.className = 't-acts';
      actions.forEach((a, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        const isUndo = /^(?:desfazer|undo)$/i.test(a.label);
        b.className = isUndo ? 't-undo' : 't-btn';
        b.innerHTML = (isUndo ? ICON.undo : /^(?:editar|edit|escolher hora|pick a time)$/i.test(a.label) ? ICON.edit : '') + '<span>' + esc(a.label) + '</span>';
        b.onclick = () => { el.hidden = true; a.fn(); };
        row.appendChild(b);
      });
      el.querySelector('.t-row').appendChild(row);
    }
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, dur);
  }

  // ---------- editar ----------
  let editing = null;
  const toTimeInput = (t) => hm(t);
  const toDateInput = (t) => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  function fromTimeInput(val, ref) {
    const [h, m] = val.split(':').map(Number);
    const d = new Date(ref || Date.now()); d.setHours(h, m, 0, 0);
    return d.getTime();
  }
  const setDays = (days) => document.querySelectorAll('#eDaysWrap [data-day]').forEach(b => b.setAttribute('aria-pressed', String(days.includes(+b.dataset.day))));
  const getDays = () => [...document.querySelectorAll('#eDaysWrap [data-day][aria-pressed="true"]')].map(b => +b.dataset.day).sort();
  document.querySelectorAll('#eDaysWrap [data-day]').forEach((b, i) => {
    if (EN) { b.textContent = 'MTWTFSS'[i]; b.setAttribute('aria-label', DAYS_EN[+b.dataset.day]); }
    b.addEventListener('click', () => b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')));
  });
  let pendingRecur = null; // rotina dita no ecrã de edição, só aplicada ao carregar em Guardar
  function openEdit(r) {
    editing = r; pendingRecur = null;
    $('eVoiceHint').textContent = L('🎤 Toca em Falar e diz, por exemplo, «para as 18» ou «sexta às 10».', '🎤 Tap Talk and say, for example, “to 6pm” or “Friday at 10”.');
    $('eTask').value = r.text;
    $('eInterval').querySelectorAll('option[data-recur]').forEach(o => o.remove());
    setDays([1, 2, 3, 4, 5]);
    if (r.recur && (r.recur.kind === 'daily' || r.recur.kind === 'weekly')) {
      // todos os dias / dias da semana: escolhe-se nos botões
      $('eInterval').value = 'days';
      setDays(r.recur.kind === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : r.recur.days);
      $('eStart').value = recurTime(r.recur);
      $('eEnd').value = r.recur.every ? recurUntil(r.recur) : ''; $('eDeadline').checked = false;
      syncEditFields();
      showEditDlg();
      return;
    }
    if (r.recur) {
      const o = document.createElement('option'); o.value = 'recur'; o.dataset.recur = '1'; o.textContent = cap(recurLabel(r.recur));
      $('eInterval').appendChild(o); $('eInterval').value = 'recur';
      $('eStart').value = recurTime(r.recur);
      $('eEnd').value = ''; $('eDeadline').checked = false;
      syncEditFields();
      showEditDlg();
      return;
    }
    $('eInterval').value = r.once ? '0' : String(r.interval);
    if (!$('eInterval').value) {
      const o = document.createElement('option'); o.value = r.interval; o.textContent = L('De ' + r.interval + ' em ' + r.interval + ' min', 'Every ' + r.interval + ' min');
      $('eInterval').appendChild(o); $('eInterval').value = String(r.interval);
    }
    const at0 = r.snoozeAt && r.snoozeAt > Date.now() ? r.snoozeAt : (nextEvent(r) || { at: r.firstAt }).at;
    $('eStart').value = toTimeInput(at0);
    $('eDate').value = toDateInput(Math.max(at0, Date.now()));
    $('eDate').min = toDateInput(Date.now());
    $('eEnd').value = r.end ? toTimeInput(r.end) : '';
    $('eDeadline').checked = !!r.hasDeadline;
    syncEditFields();
    showEditDlg();
  }
  // abre sempre no topo (com o botão 🎤 Falar à vista), mesmo que da última vez tenhas descido até ao Guardar
  function showEditDlg() {
    const d = $('editDlg');
    d.showModal(); d.scrollTop = 0;
    requestAnimationFrame(() => { d.scrollTop = 0; });
  }
  function syncEditFields() {
    const v = $('eInterval').value, days = v === 'days';
    const rcNow = pendingRecur || (editing && editing.recur);
    const every = days && rcNow && rcNow.every; // «de hora a hora, de segunda a sexta»
    const once = v === '0' || v === 'recur' || days;
    $('eEndWrap').style.visibility = once && !every ? 'hidden' : 'visible';
    $('eDeadline').closest('label').hidden = once;
    $('eStartLabel').textContent = every ? L('Das', 'From') : once ? L('Hora do aviso', 'Reminder time') : L('Próximo aviso', 'Next reminder');
    $('eDateWrap').hidden = v === 'recur' || days;
    $('eDaysWrap').hidden = !days;
  }
  function saveEdit() {
    const r = editing; if (!r) return;
    if ($('eInterval').value === 'days') {
      const days = getDays().length ? getDays() : [0, 1, 2, 3, 4, 5, 6];
      const [h, m] = ($('eStart').value || '09:00').split(':').map(Number);
      const rc = days.length === 7 ? { kind: 'daily', h: h || 0, m: m || 0 } : { kind: 'weekly', days, h: h || 0, m: m || 0 };
      const src = pendingRecur || r.recur;
      if (src && src.every) {
        rc.every = src.every;
        const [uh, um] = ($('eEnd').value || recurUntil(src)).split(':').map(Number);
        rc.until = { h: uh || 0, m: um || 0 };
        if (rc.until.h * 60 + rc.until.m <= rc.h * 60 + rc.m) rc.until = { h: 23, m: 0 };
      }
      if (r.cal) { calMarkDone(r); delete r.cal; delete r.calAts; }
      r.recur = rc; r.text = $('eTask').value.trim() || r.text;
      r.once = false; r.interval = null; r.end = null; r.hasDeadline = false;
      r.snoozeAt = null; r.quietUntil = null; r.done = false;
      r.lastAt = Date.now();
      r.firstAt = LembreteParser.nextRecur(rc, Date.now())[0];
      save(); render(); toast(L('Guardado', 'Saved'));
      return;
    }
    if (pendingRecur && $('eInterval').value === 'recur') {
      if (r.cal) { calMarkDone(r); delete r.cal; delete r.calAts; }
      r.recur = JSON.parse(JSON.stringify(pendingRecur));
      r.once = false; r.interval = null; r.end = null; r.hasDeadline = false; r.quietUntil = null; r.done = false;
    }
    if (r.recur && $('eInterval').value === 'recur') {
      const [h, m] = $('eStart').value.split(':').map(Number);
      r.text = $('eTask').value.trim() || r.text;
      if (!isNaN(h)) { r.recur.h = h; r.recur.m = m || 0; }
      r.lastAt = Date.now(); r.snoozeAt = null;
      r.firstAt = LembreteParser.nextRecur(r.recur, Date.now())[0];
      save(); render(); toast(L('Guardado', 'Saved'));
      return;
    }
    if (r.recur) r.recur = null; // passou a «uma vez» / «de X em X»
    const interval = parseFloat($('eInterval').value);
    // o dia escolhido (ou, se faltar, o dia que já tinha)
    const dv = $('eDate').value;
    const ref = dv ? new Date(dv.split('-').map(Number)[0], dv.split('-').map(Number)[1] - 1, dv.split('-').map(Number)[2]).getTime()
                   : (r.once ? r.firstAt : (r.end || r.firstAt));
    let start = fromTimeInput($('eStart').value, ref);
    while (start < Date.now() - MIN) start += 864e5; // dia ou hora que já passou: o próximo possível
    if (r.cal) { calMarkDone(r); delete r.cal; delete r.calAts; } // editado à mão: deixa de vir do calendário
    r.text = $('eTask').value.trim() || r.text;
    r.once = interval === 0;
    r.interval = r.once ? null : interval;
    r.firstAt = start;
    r.snoozeAt = null; r.quietUntil = null;
    r.lastAt = Math.min(Date.now(), start - 1);
    if (r.once) { r.end = null; r.hasDeadline = false; }
    else {
      let end = $('eEnd').value ? fromTimeInput($('eEnd').value, start) : start + 6 * 3600e3;
      if (end <= start) end += 864e5;
      r.end = end;
      r.hasDeadline = $('eDeadline').checked && !!$('eEnd').value;
    }
    r.done = false;
    r.call = resolveCall(r);
    save(); render();
    toast(L('Guardado', 'Saved'));
    quietWarn(r);
  }

  // ---------- definições ----------
  // Na app: vozes do Android (as "naturais" usam internet; sem rede, a app usa uma do telemóvel)
  function fillNativeVoices() {
    let list = [];
    try { list = JSON.parse(NATIVE.voices() || '[]'); } catch (e) {}
    // as vozes da internet não precisam de pacote instalado no telemóvel: mostram-se sempre (pt-PT, pt-BR e inglês)
    list = list.filter(v => (v.installed !== false || v.network) && (EN ? /^(en|eng)/i.test(v.lang || 'en') : true));
    const home = EN ? ((navigator.language || '').split('-')[1] || 'US').toUpperCase() : BR ? 'BR' : 'PT';
    list.sort((a, b) => (b.country === home) - (a.country === home) || (b.network - a.network) || (b.quality - a.quality) || a.name.localeCompare(b.name));
    const count = {};
    const opts = list.map(v => {
      const c = EN ? ({ GB: 'UK', US: 'US', AU: 'Australia', IN: 'India', IE: 'Ireland', CA: 'Canada', ZA: 'South Africa' }[v.country] || v.country || 'English')
                   : v.country === 'PT' ? 'Portugal' : v.country === 'BR' ? 'Brasil' : (v.country || 'Português');
      count[c] = (count[c] || 0) + 1;
      const tag = v.network ? L(' · natural (usa internet)', ' · natural (uses internet)') : v.quality >= 400 ? L(' · alta qualidade', ' · high quality') : '';
      return `<option value="${esc(v.name)}">${L('Voz', 'Voice')} ${count[c]} · ${c}${tag}</option>`;
    });
    $('sVoice').innerHTML = '<option value="">' + L('Automática (a do sistema)', 'Automatic (system voice)') + '</option>' + opts.join('');
    $('sVoice').value = settings.nativeVoice || '';
    if ($('sVoice').value !== (settings.nativeVoice || '')) $('sVoice').value = '';
  }
  function fillVoiceSelect() {
    if (NATIVE) return fillNativeVoices();
    const sel = $('sVoice');
    if (!voices.length) { sel.innerHTML = '<option value="">' + L('Voz do sistema', 'System voice') + '</option>'; return; }
    sel.innerHTML = voices.map(v => `<option value="${esc(v.voiceURI)}">${esc(v.name)} (${esc(v.lang)})</option>`).join('');
    sel.value = (pickVoice() || {}).voiceURI || '';
  }
  function openSettings() {
    $('sName').value = settings.name;
    $('sRate').value = settings.rate; $('sRateOut').textContent = settings.rate.toFixed(2) + '×';
    $('sRepeat').value = String(settings.repeat);
    $('sChime').checked = settings.chime;
    $('sListen').checked = settings.listenAfter;
    $('sLockAlert').checked = settings.lockAlert;
    $('sPopAlert').checked = !!settings.popAlert;
    $('sQuiet').checked = !!settings.quietOn;
    $('sQuietFrom').value = settings.quietFrom || '23:00';
    $('sQuietTo').value = settings.quietTo || '08:00';
    $('sQuietTimes').hidden = !settings.quietOn;
    $('sQuietAll').checked = !!settings.quietAll;
    $('sQuietAllWrap').hidden = !settings.quietOn;
    $('sQuietHint').textContent = settings.quietAll ? L('Nada toca durante o silêncio: o que tinha hora marcada avisa-te quando o silêncio acabar.', 'Nothing rings during quiet hours: anything set for that time reminds you when they end.') : L('Os avisos com hora marcada (ex.: «às 7h», «todos os dias às 9h») tocam sempre.', 'Reminders set for a specific time (e.g. “at 7”, “every day at 9”) always ring.');
    $('sCall').checked = !!settings.callOn;
    $('sCallWrap').hidden = !(NATIVE && NATIVE.findContact);
    $('sBrief').checked = !!settings.briefOn;
    $('sBriefAt').value = settings.briefAt || '08:30';
    $('sBriefTime').hidden = !settings.briefOn;
    $('sBriefWrap').hidden = !NATIVE;
    $('sAlarm').checked = settings.alarmVolume;
    $('sMom').checked = !!settings.momMode;
    $('sListen').disabled = !CAN_LISTEN;
    fillVoiceSelect();
    renderCalSettings();
    $('widgetTip').hidden = !(NATIVE && NATIVE.takeListen);
    $('appVersion').textContent = NATIVE && NATIVE.version ? L('versão ', 'version ') + NATIVE.version() : L('versão web', 'web version');
    $('settingsDlg').showModal();
    if (NATIVE) {
      showDiag();
      clearInterval(diagTimer);
      diagTimer = setInterval(() => { if ($('settingsDlg').open) showDiag(); else clearInterval(diagTimer); }, 2000);
    }
  }
  let diagTimer = null;
  function showDiag() {
    let d = {};
    try { d = JSON.parse(NATIVE.diag()); } catch (e) {}
    const st = d.status || {};
    const yn = (v) => v ? '✅' : '❌';
    $('diagInfo').innerHTML = esc(d.device || '') + '<br>' +
      yn(st.notifications) + L(' notificações · ', ' notifications · ') + yn(st.exact) + L(' alarmes exatos · ', ' exact alarms · ') + yn(st.battery) + L(' sem poupança de bateria · ', ' no battery saving · ') + yn(st.tts) + L(' voz<br>', ' voice<br>') +
      L('Avisos marcados no Android: <b>', 'Reminders scheduled on Android: <b>') + (d.events || 0) + '</b>' + (d.next ? L(' · próximo às <b>', ' · next at <b>') + esc(d.next) + '</b>' : '');
    const lines = (d.log || []).slice().reverse();
    $('diagLog').textContent = lines.length ? lines.join('\n') : L('Ainda sem registos.', 'No entries yet.');
    // resumo em linguagem simples, com atalho para corrigir o que falta
    const rows = [
      [st.notifications, L('Notificações', 'Notifications'), 'fixNotif'],
      [st.exact, L('Alarmes à hora certa', 'Alarms on time'), 'fixAlarm'],
      [st.battery, L('Funcionar em segundo plano', 'Run in the background'), 'fixBattery'],
      [st.tts && !st.noPortuguese, L('Voz para falar', 'Voice to speak'), st.noPortuguese ? 'fixVoice' : ''],
      [st.mic !== false, L('Microfone', 'Microphone'), ''],
    ];
    $('diagSimple').innerHTML = rows.map(([ok, label, fix]) => '<li><span class="' + (ok ? 'ok">✓' : 'no">✗') + '</span>' + esc(label)
      + (!ok && fix ? '<button type="button" data-fix="' + fix + '">' + L('Corrigir', 'Fix') + ' ›</button>' : '') + '</li>').join('');
  }
  function diagText() {
    let d = {};
    try { d = JSON.parse(NATIVE.diag()); } catch (e) {}
    const st = d.status || {}, yn = (v) => v ? 'sim' : 'NÃO';
    return ['Diagnóstico do Mamly ' + (NATIVE.version ? NATIVE.version() : ''), d.device || '',
      'Notificações: ' + yn(st.notifications) + ' · Alarmes exatos: ' + yn(st.exact) + ' · Segundo plano: ' + yn(st.battery) + ' · Voz: ' + yn(st.tts) + (st.noPortuguese ? ' (sem voz PT)' : '') + ' · Microfone: ' + yn(st.mic) + ' · Ecrã de bloqueio: ' + yn(st.fullScreen !== false),
      'Avisos marcados: ' + (d.events || 0) + (d.next ? ' · próximo às ' + d.next : '') + ' · Lembretes: ' + reminders.filter(r => !r.done).length + ' · Calendário: ' + (settings.calOn ? 'ligado' : 'desligado'),
      // os registos não levam o texto dos lembretes (privacidade)
      '', 'Registos:', ...(d.log || []).slice(-60).map(l => String(l).replace(/«[^»]*»/g, '«…»').replace(/“[^”]*”/g, '“…”')
        .replace(/((?:A dizer|Ouvi|Heard|Saying|Resposta|Reply|Hora|Time|Calendário: erro)[^:]*: ).*/, '$1…'))].join('\n');
  }
  function readSettings() {
    settings.name = $('sName').value.trim();
    if (NATIVE) settings.nativeVoice = $('sVoice').value; else settings.voiceURI = $('sVoice').value;
    settings.rate = parseFloat($('sRate').value);
    settings.repeat = parseInt($('sRepeat').value, 10);
    settings.chime = $('sChime').checked;
    settings.listenAfter = $('sListen').checked;
    settings.lockAlert = $('sLockAlert').checked;
    settings.popAlert = $('sPopAlert').checked;
    settings.quietOn = $('sQuiet').checked;
    settings.quietFrom = $('sQuietFrom').value || '23:00';
    settings.quietTo = $('sQuietTo').value || '08:00';
    $('sQuietTimes').hidden = !settings.quietOn;
    settings.quietAll = $('sQuietAll').checked;
    $('sQuietAllWrap').hidden = !settings.quietOn;
    $('sQuietHint').textContent = settings.quietAll ? L('Nada toca durante o silêncio: o que tinha hora marcada avisa-te quando o silêncio acabar.', 'Nothing rings during quiet hours: anything set for that time reminds you when they end.') : L('Os avisos com hora marcada (ex.: «às 7h», «todos os dias às 9h») tocam sempre.', 'Reminders set for a specific time (e.g. “at 7”, “every day at 9”) always ring.');
    settings.callOn = $('sCall').checked;
    settings.briefOn = $('sBrief').checked;
    settings.briefAt = $('sBriefAt').value || '08:30';
    $('sBriefTime').hidden = !settings.briefOn;
    settings.alarmVolume = $('sAlarm').checked;
    settings.momMode = $('sMom').checked;
    saveSettings();
    render(); // as horas de silêncio mudam os próximos avisos
  }

  // ---------- eventos ----------
  $('mic').addEventListener('click', onMic);
  $('typeForm').addEventListener('submit', (e) => {
    e.preventDefault(); unlock();
    const v = $('typeInput').value; $('typeInput').value = '';
    $('transcript').textContent = '';
    handleInput(v, { typed: true });
  });
  function setTyping(on) {
    $('typeForm').hidden = !on;
    $('typeToggle').setAttribute('aria-expanded', String(on));
    if (on) setTimeout(() => $('typeInput').focus(), 30);
  }
  $('typeToggle').addEventListener('click', () => setTyping($('typeForm').hidden));
  $('readAll').addEventListener('click', () => { unlock(); readList(); });
  document.querySelectorAll('[data-example]').forEach(b => b.addEventListener('click', () => {
    setTyping(true);
    $('typeInput').value = b.dataset.example;
  }));
  $('unlock').addEventListener('click', () => { unlock(); speak('Som ligado. Estou aqui para te lembrar.'); });
  document.addEventListener('pointerdown', unlock, { capture: true });
  document.addEventListener('keydown', unlock, { capture: true });

  const onListClick = (e) => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const r = reminders.find(x => x.id === b.closest('[data-id]').dataset.id); if (!r) return;
    if (b.dataset.act === 'done') {
      const li = b.closest('.item');
      li.classList.add('completing');
      setTimeout(() => markDone(r, true), 380);
    }
    else if (b.dataset.act === 'edit') openEdit(r);
    else if (b.dataset.act === 'say') speak(message(r, 'regular'));
  };
  $('list').addEventListener('click', onListClick);
  $('next').addEventListener('click', () => { const r = reminders.find(x => x.id === $('next').dataset.id); if (r) openEdit(r); });
  $('calList').addEventListener('click', onListClick);
  $('doneList').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const r = reminders.find(x => x.id === b.closest('[data-id]').dataset.id); if (!r) return;
    if (b.dataset.act === 'undo') { r.done = false; r.lastAt = Date.now(); save(); render(); }
    else if (b.dataset.act === 'delete') removeReminder(r);
  });
  $('dndCancel').addEventListener('click', () => stopDnd(false));
  $('clearDone').addEventListener('click', () => { reminders = reminders.filter(r => !r.done); save(); render(); });

  $('alert').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-alert]'); if (!b) return;
    const a = b.dataset.alert;
    const rid = $('alert').dataset.rid;
    const r = (current && current.r) || reminders.find(x => x.id === rid);
    const kind = (current && current.kind) || $('alert').dataset.kind || 'regular';
    nativeLog('Botão do aviso: ' + a + (r ? '' : ' (lembrete não encontrado)'));
    cancelSpeech();   // na app, isto também cala a voz do alarme
    stopListening();
    if (!r || a === 'close') { hideAlert(); return; }
    if (a === 'done-item') { const x = reminders.find(y => y.id === b.dataset.rid); if (x) markDone(x, true); return; }
    const grp = groupNow();
    if (grp) {
      if (a === 'done') doneAll(grp);
      else if (a === 'snooze10') snoozeAll(grp, 10);
      else if (a === 'snooze30') snoozeAll(grp, 30);
      else if (a === 'repeat') speak(groupMessage(grp));
      return;
    }
    if (a === 'call') { callNow(r); return; }
    if (a === 'done') markDone(r, true);
    else if (a === 'snooze10') snooze(r, 10, true);
    else if (a === 'snooze30') snooze(r, 30, true);
    else if (a === 'repeat') { current = { r, kind }; speak(message(r, kind)); }
  });

  $('eInterval').addEventListener('change', syncEditFields);
  // 🎤 Falar: o que disseres só preenche os campos; nada muda até carregares em Guardar
  async function voiceEdit(text) {
    const r = editing; if (!r || !text) return;
    const P = EN && window.LembreteParserEN ? LembreteParserEN : LembreteParser;
    const raw = text.trim().replace(/[.!?]+$/, '').replace(FILLER_RE, ''), tl = raw.toLowerCase();
    if (/^(?:apaga|apagar|apaga isto|elimina|eliminar|remove|cancela|delete|delete it|remove it|cancel)\b/.test(tl) && raw.split(/\s+/).length <= 3) {
      $('editDlg').close(); await deleteByVoice(r); return;
    }
    const ren = raw.match(/^(?:muda|mudar|altera|alterar|troca|trocar|p[õo]e)?\s*(?:o\s+)?(?:texto|nome|t[íi]tulo)\s+(?:para|pra|é|e)\s+(.+)$/i)
      || raw.match(/^(?:chama-lhe|chama lhe|passa a chamar-se|passa a ser)\s+(.+)$/i)
      || raw.match(/^(?:rename(?:\s+it)?(?:\s+to)?|call it|change the (?:text|name) to)\s+(.+)$/i);
    if (ren) {
      $('eTask').value = cap(ren[1].trim());
      pulseSave();
      await speak(L('Mudei o texto para: ', 'Changed the text to: ') + ren[1].trim() + L('. Carrega em Guardar.', '. Tap Save.'));
      return;
    }
    let w = ' ' + raw.replace(/^(?:muda|mudar|passa|passar|adia|adiar|altera|alterar|p[õo]e|mete|move|change|reschedule|push|set)(?:-o|-a|\s+(?:isto|isso|it|this|a hora|o dia|the time|the day))?\s+/i, '')
      .replace(/^(?:para|pra|to)\s+/i, '') + ' ';
    w = w.replace(/^ [Aa]s /, ' às ').replace(/^ (\d{1,2}(?:[:h.]\d{2})?h?) /, ' às $1 ').replace(/^ (meio-dia|meia-noite)/, ' ao $1')
      .replace(/^ (segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)\b/i, ' na $1').replace(/^ (\d{1,2}(?::\d{2})?\s*(?:am|pm)) /i, ' at $1 ')
      .replace(/^ (monday|tuesday|wednesday|thursday|friday|saturday|sunday)/i, ' on $1');
    const q = P.parse(w.trim(), { defaultInterval: 60 });
    const DAY = /amanh|hoje|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo|\bdia \d|\d+ de |\d+\/\d+|daqui|dentro de|tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\bin \d/;
    const dayOnly = q.noTime && DAY.test(w.toLowerCase());
    if (q.noTime && !dayOnly && !q.recur) {
      await speak(L('Não percebi. Diz, por exemplo: para as 5, sexta às 10, ou de hora a hora até às 18 horas.', "Sorry, I didn't get that. Say, for example: to 5pm, Friday at 10, or every hour until 6pm."));
      return;
    }
    const setInterval_ = (v, label) => {
      $('eInterval').value = String(v);
      if ($('eInterval').value !== String(v)) { const o = document.createElement('option'); o.value = v; o.dataset.recur = '1'; o.textContent = label; $('eInterval').appendChild(o); $('eInterval').value = String(v); }
    };
    let said;
    pendingRecur = null;
    $('eInterval').querySelectorAll('option[value="recur"]').forEach(o => o.remove());
    if (q.recur) {
      pendingRecur = q.recur;
      if (q.recur.kind !== 'daily' && q.recur.kind !== 'weekly') {
        const o = document.createElement('option'); o.value = 'recur'; o.dataset.recur = '1'; o.textContent = cap(recurLabel(q.recur));
        $('eInterval').appendChild(o); $('eInterval').value = 'recur';
      } else {
        $('eInterval').value = 'days';
        setDays(q.recur.kind === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : q.recur.days);
      }
      $('eStart').value = recurTime(q.recur);
      $('eEnd').value = q.recur.every ? recurUntil(q.recur) : '';
      $('eDeadline').checked = false;
      const st = (h, m) => sayTime(hmToday(h, m));
      said = q.recur.every ? recurLabel(q.recur) + ', ' + sayInterval(q.recur.every) + L(' das ', ' from ') + st(q.recur.h, q.recur.m) + L(' às ', ' to ') + st(q.recur.until.h, q.recur.until.m)
        : recurLabel(q.recur) + L(' às ', ' at ') + st(q.recur.h, q.recur.m);
    } else if (q.once) {
      const wasRepeat = $('eInterval').value !== '0';
      $('eInterval').value = '0';
      let at = q.firstAt;
      const cur = $('eDate').value && $('eStart').value ? fromTimeInput($('eStart').value, new Date($('eDate').value + 'T00:00').getTime()) : null;
      if (dayOnly) { const d = new Date(q.firstAt), c = new Date(cur || r.firstAt); d.setHours(c.getHours(), c.getMinutes(), 0, 0); at = d.getTime(); }
      else if (!DAY.test(w.toLowerCase()) && cur && !wasRepeat) { const d = new Date(cur), qd = new Date(q.firstAt); d.setHours(qd.getHours(), qd.getMinutes(), 0, 0); if (d.getTime() > Date.now()) at = d.getTime(); }
      $('eStart').value = toTimeInput(at); $('eDate').value = toDateInput(at);
      said = (dayWord(at) || L('hoje ', 'today ')) + L('às ', 'at ') + sayTime(at);
    } else {
      setInterval_(q.interval, shortInterval(q.interval));
      $('eStart').value = toTimeInput(q.firstAt); $('eDate').value = toDateInput(q.firstAt);
      $('eEnd').value = q.end ? toTimeInput(q.end) : '';
      $('eDeadline').checked = !!q.hasDeadline;
      said = sayInterval(q.interval) + (q.end ? L(' até às ', ' until ') + sayTime(q.end) : '');
    }
    // só muda o texto se disseste mesmo uma tarefa nova (nunca «afinal muda», «passa», «ok»…)
    if (q.task && !/^(lembrete|reminder)$/i.test(q.task) && !/\b(muda|mudar|passa|passar|adia|adiar|altera|alterar|afinal|mete|p[õo]e|move|change|push|set|reschedule)\b/i.test(q.task)
        && q.task.split(/\s+/).length >= 2) $('eTask').value = q.task;
    syncEditFields();
    pulseSave();
    await speak(L('Ficou: ', 'Got it: ') + said + L('. Carrega em Guardar.', '. Tap Save.'));
  }
  function pulseSave() {
    const b = $('editForm').querySelector('button[value="save"]');
    b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse');
  }
  $('eVoice').addEventListener('click', async () => {
    unlock();
    if (!CAN_LISTEN) { toast(L('Este telemóvel não deixa ouvir aqui. Muda à mão.', "Voice isn't available here. Edit by hand.")); return; }
    const btn = $('eVoice'); if (btn.classList.contains('listening')) { stopListening(); return; }
    btn.classList.add('listening');
    $('eVoiceHint').textContent = L('A ouvir…', 'Listening…');
    let text = '';
    try { text = await listen({ maxMs: 9000, onInterim: (t) => { $('eVoiceHint').textContent = '“' + t + '”'; } }); } catch (e) {}
    btn.classList.remove('listening');
    $('eVoiceHint').textContent = text ? '“' + text + '”' : L('Não ouvi nada. Toca outra vez e fala.', "I didn't hear anything. Tap again and talk.");
    if (text) { nativeLog(L('Editar por voz: «', 'Edit by voice: “') + text + L('»', '”')); await voiceEdit(text); }
  });
  $('editDlg').addEventListener('close', () => { if ($('eVoice').classList.contains('listening')) stopListening(); pendingRecur = null; });
  $('editForm').addEventListener('submit', (e) => { if (e.submitter && e.submitter.value === 'save') saveEdit(); });
  $('eCancel').addEventListener('click', () => $('editDlg').close());
  $('eDelete').addEventListener('click', () => {
    if (editing) { removeReminder(editing); alertRemove(editing); }
    $('editDlg').close();
  });

  $('openSettings').addEventListener('click', openSettings);
  $('settingsForm').addEventListener('input', (e) => {
    if (e.target.id === 'sRate') $('sRateOut').textContent = parseFloat(e.target.value).toFixed(2) + '×';
  });
  $('settingsForm').addEventListener('change', readSettings);
  $('sPopAlert').addEventListener('change', () => {
    if (!$('sPopAlert').checked || !NATIVE || !NATIVE.requestOverlay) return;
    let st = {}; try { st = JSON.parse(NATIVE.status()); } catch (e) {}
    if (!st.overlay) { toast(L('Liga «Aparecer por cima de outras apps» para o Mamly e volta aqui.', 'Turn on “Display over other apps” for Mamly and come back.')); setTimeout(() => NATIVE.requestOverlay(), 900); }
  });
  $('sCall').addEventListener('change', () => {
    if (!$('sCall').checked || !NATIVE || !NATIVE.requestContacts) return;
    let st = {}; try { st = JSON.parse(NATIVE.status()); } catch (e) {}
    if (!st.contacts || st.call === false) NATIVE.requestContacts();
  });
  // quem já tinha a chamada ligada (antes da 3.85) recebe o pedido de permissão para ligar, uma vez
  if (NATIVE && NATIVE.requestContacts && settings.callOn) {
    let st = {}; try { st = JSON.parse(NATIVE.status()); } catch (e) {}
    let asked = false; try { asked = !!localStorage.getItem('callPermAsked'); localStorage.setItem('callPermAsked', '1'); } catch (e) {}
    if (st.call === false && !asked) setTimeout(() => NATIVE.requestContacts(), 1500);
  }
  $('sMom').addEventListener('change', () => {
    readSettings(); unlock(); render();
    if (settings.momMode) speak(message({ text: L('Pagar a conta da luz', 'Pay the electricity bill'), hasDeadline: true, end: Date.now() + 55 * MIN }, 'regular'));
    else speak(L('Modo mãe desligado.', 'Mom mode off.'));
  });
  $('settingsDlg').addEventListener('close', readSettings);
  // X no topo das caixas: faz o mesmo que «Cancelar» / «Agora não» / fechar
  document.querySelectorAll('.dlg-x').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.x === 'close') b.closest('dialog').close(); else $(b.dataset.x).click();
  }));
  $('sTest').addEventListener('click', () => {
    readSettings(); unlock();
    speak(message({ text: L('Pagar a conta da luz', 'Pay the electricity bill'), hasDeadline: true, end: Date.now() + 130 * MIN }, 'regular'));
  });

  $('keepAwake').addEventListener('click', () => setAwake(!wantAwake));
  // ---------- «O que posso dizer?»: os comandos principais, com ▶ para experimentar ----------
  function helpSections() {
    const run = (pt, en, note) => ({ say: L(pt, en), note: note || '', run: true });
    const tip = (pt, en, note) => ({ say: L(pt, en), note: note || '', run: false });
    return [
      [L('➕ Criar um lembrete', '➕ Create a reminder'), [
        run('Daqui a 20 minutos tirar a roupa da máquina', 'In 20 minutes take the laundry out'),
        run('Às 18h ir ao supermercado', 'At 6pm go to the supermarket'),
        run('Amanhã às 9 ligar ao dentista', 'Tomorrow at 9 call the dentist'),
        run('No dia 30 de dezembro às 15h ir ao banco', 'On December 30 at 3pm go to the bank'),
        run('Ir à praia', 'Go to the beach', L('Sem hora: eu pergunto a que horas', 'No time: I ask you when')),
        run('Às 5 ligar à mãe e às 6 ir ao ginásio', 'At 5 call mum and at 6 go to the gym', L('Duas coisas de uma vez: faço dois lembretes', 'Two things at once: I make two reminders')),
      ]],
      [L('🔁 Repetir', '🔁 Repeat'), [
        run('De hora a hora até às 18h beber água', 'Every hour until 6pm drink water'),
        run('De 20 em 20 minutos durante 2 horas comer um gel', 'Every 20 minutes for 2 hours take a gel'),
        run('Todos os dias às 9h tomar a medicação', 'Every day at 9 take my meds'),
        run('De segunda a sexta às 8h levar os miúdos', 'On weekdays at 8 take the kids to school'),
        run('Todos os dias menos ao fim de semana às 7h correr', 'Every day except weekends at 7 go running'),
        run('Dia 5 de cada mês pagar a renda', 'On the 5th of every month pay the rent'),
        run('Dia sim, dia não regar as plantas', 'Every other day water the plants'),
      ]],
      [L('📞 Ligar', '📞 Call'), [
        run('Às 10h ligar ao mecânico', 'At 10 call the mechanic', L('Na hora pergunto «Queres que ligue?». Liga em Definições → 🔔 Avisos', 'When it\'s time I ask “Want me to call?”. Turn it on in Settings → 🔔 Reminders')),
        tip('Sim', 'Yes', L('Faço a chamada para o número dos teus contactos', 'I call the number from your contacts')),
      ]],
      [L('✅ Quando o aviso toca', '✅ When a reminder rings'), [
        tip('Feito', 'Done', L('Fica feito', 'It\'s ticked off')),
        tip('Adia 15 minutos', 'Snooze 15 minutes', L('Volta a lembrar daqui a 15 minutos', 'Reminds you again in 15 minutes')),
        tip('Feito padaria · Feito tudo', 'Done bakery · All done', L('Quando há vários avisos juntos', 'When several ring together')),
      ]],
      [L('✏️ Mudar e apagar', '✏️ Change and delete'), [
        tip('Para as 5 · Sexta às 10 · Apaga', 'To 5pm · Friday at 10 · Delete', L('Toca no lembrete → 🎤 Falar, e diz só a mudança', 'Tap the reminder → 🎤 Talk, and just say the change')),
        tip('Muda o dentista para as 5', 'Move the dentist to 5'),
        tip('Adia o ginásio para sexta', 'Move the gym to Friday'),
        tip('Apaga o supermercado', 'Delete the supermarket'),
        tip('Já fiz o supermercado', 'I did the supermarket'),
      ]],
      [L('❓ Perguntar', '❓ Ask'), [
        run('O que tenho hoje?', 'What do I have today?'),
        run('O que tenho amanhã?', 'What do I have tomorrow?'),
        run('O que tenho esta semana?', 'What do I have this week?'),
        tip('Quanto falta para o dentista?', 'How long until the dentist?'),
      ]],
      [L('🤫 Sossego', '🤫 Quiet'), [
        run('Não me incomodes durante 1 hora', "Don't disturb me for 1 hour"),
        run('Já podes incomodar', 'You can disturb me'),
      ]],
    ];
  }
  function openHelp() {
    $('helpList').innerHTML = helpSections().map(([title, items]) => '<h3>' + esc(title) + '</h3><ul>' + items.map((x, i) =>
      '<li><span>«' + esc(x.say) + '»' + (x.note ? '<small>' + esc(x.note) + '</small>' : '') + '</span>'
      + (x.run ? '<button type="button" data-try="' + esc(x.say) + '" aria-label="' + L('Experimentar', 'Try it') + '">▶</button>' : '') + '</li>').join('') + '</ul>').join('');
    $('helpDlg').showModal();
  }
  $('openHelp').addEventListener('click', () => { unlock(); openHelp(); });
  $('emptyHelp').addEventListener('click', () => { unlock(); openHelp(); });
  $('helpList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-try]'); if (!b) return;
    $('helpDlg').close();
    $('transcript').textContent = '“' + b.dataset.try + '”';
    handleInput(b.dataset.try).then(() => hideTranscriptSoon());
  });
  $('enableNotif').addEventListener('click', async () => {
    try { await Notification.requestPermission(); } catch (e) {}
    updateNotifButton();
  });

  // ---------- ligação à app Android ----------
  // escreve no registo do Diagnóstico (só na app)
  function nativeLog(msg) { try { if (NATIVE && NATIVE.log) NATIVE.log(String(msg).slice(0, 200)); } catch (e) {} }
  window.addEventListener('error', (e) => nativeLog('Erro na interface: ' + e.message + ' (' + (e.lineno || '?') + ')'));
  window.addEventListener('unhandledrejection', (e) => nativeLog('Erro na interface: ' + ((e.reason && e.reason.message) || e.reason)));
  let syncTimer = null;
  // ---------- calendário (Android) ----------
  const hmToMin = (v) => { const [h, m] = String(v || '09:00').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  const calBegin = (rid) => Number(String(rid).split(':')[2]) || 0;
  function calMarkDone(r) {
    const now = Date.now();
    settings.calDone = (settings.calDone || []).filter(id => calBegin(id) > now);
    if (!settings.calDone.includes(r.id)) settings.calDone.push(r.id);
    saveSettings();
  }
  // Traz os avisos do calendário (lidos pelo Android) para a lista
  function syncCalendar() {
    if (!NATIVE || !NATIVE.calendarItems) return;
    let items = [];
    if (settings.calOn) { try { items = JSON.parse(NATIVE.calendarItems() || '[]'); } catch (e) {} }
    const now = Date.now(), seen = new Set();
    let changed = false;
    items.forEach(it => {
      if (!it.ats) it.ats = [];
      seen.add(it.rid);
      let r = reminders.find(x => x.id === it.rid);
      if (!r) {
        r = { id: it.rid, createdAt: now, lastAt: 0, done: false, once: true, interval: null, end: null, hasDeadline: false };
        reminders.push(r); changed = true;
      }
      const ats = it.ats.map(a => ({ at: a.at, say: a.say })).sort((x, y) => x.at - y.at);
      if (r.text !== it.title || JSON.stringify(r.calAts) !== JSON.stringify(ats)) {
        r.text = it.title; r.calAts = ats; r.cal = { begin: it.begin }; r.firstAt = ats.length ? ats[0].at : it.begin; changed = true;
      }
    });
    // apagado ou mudado no calendário, calendário desligado, ou o evento já passou
    const before = reminders.length;
    reminders = reminders.filter(r => {
      if (!r.cal || seen.has(r.id)) return true;
      if (r.done) return r.cal.begin > now - 7 * 864e5;
      return false; // apagado ou mudado no calendário, ou calendário desligado
    });
    if (changed || reminders.length !== before) { save(); render(); }
  }
  function renderCalSettings() {
    const wrap = $('sCalWrap');
    if (!NATIVE || !NATIVE.calendars) { wrap.hidden = true; return; }
    wrap.hidden = false;
    $('sCal').checked = !!settings.calOn;
    $('sCalBody').hidden = !settings.calOn;
    if (!settings.calOn) return;
    let st = {};
    try { st = JSON.parse(NATIVE.status()); } catch (e) {}
    $('sCalPerm').hidden = !!st.calendar;
    let cals = [];
    if (st.calendar) { try { cals = JSON.parse(NATIVE.calendars() || '[]'); } catch (e) {} }
    // primeira vez: escolhe os calendários principais das contas (os outros ficam à escolha)
    if (settings.calIds == null && cals.length) { settings.calIds = cals.filter(c => c.name === c.account).map(c => c.id); saveSettings(); }
    const ids = settings.calIds || [];
    let html = '', acc = null;
    cals.forEach(c => {
      if (c.account !== acc) { acc = c.account; html += '<p class="cal-acc">' + esc(acc) + '</p>'; }
      const nm = c.name === c.account ? L('Calendário principal', 'Main calendar') : c.name;
      html += '<label class="cal-item"><input type="checkbox" data-cal="' + c.id + '"' + (ids.includes(c.id) ? ' checked' : '') + '>'
        + '<i style="background:' + esc(c.color) + '"></i><span>' + esc(nm) + '</span></label>';
    });
    let n = 0;
    if (st.calendar) { try { n = JSON.parse(NATIVE.calendarItems() || '[]').length; } catch (e) {} }
    $('sCalCount').textContent = !st.calendar ? '' : !ids.length ? L('Escolhe pelo menos um calendário.', 'Pick at least one calendar.')
      : !(settings.calLeads || []).length ? L('Escolhe quando queres ser avisado.', 'Choose when to be reminded.')
      : n ? L('✓ A ler o calendário: ' + n + (n === 1 ? ' evento' : ' eventos') + ' com hora nos próximos 5 dias.', '✓ Reading your calendar: ' + n + (n === 1 ? ' event' : ' events') + ' with a time in the next 5 days.')
      : L('✓ A ler o calendário: sem eventos com hora nos próximos 5 dias.', '✓ Reading your calendar: no events with a time in the next 5 days.');
    $('sCalList').innerHTML = html || (st.calendar ? '<p class="quiet-hint">' + L('Não encontrei calendários neste telemóvel.', 'No calendars found on this phone.') + '</p>' : '');
    document.querySelectorAll('#sCalLeads input').forEach(i => { i.checked = (settings.calLeads || []).includes(i.dataset.lead); });
    $('sCalHour').value = settings.calHour || '09:00';
    $('sCalHourWrap').hidden = !(settings.calLeads || []).some(l => /d$/.test(l));
  }
  function readCalSettings() {
    settings.calOn = $('sCal').checked;
    const list = [...document.querySelectorAll('#sCalList input')];
    if (list.length) settings.calIds = list.filter(i => i.checked).map(i => Number(i.dataset.cal));
    settings.calLeads = [...document.querySelectorAll('#sCalLeads input:checked')].map(i => i.dataset.lead);
    settings.calHour = $('sCalHour').value || '09:00';
    saveSettings();
    setTimeout(syncCalendar, 400); // o Android lê o calendário com as escolhas novas
  }
  if ($('sCalWrap')) {
    $('sCal').addEventListener('change', () => {
      settings.calOn = $('sCal').checked; saveSettings();
      if (settings.calOn && NATIVE && NATIVE.requestCalendar) NATIVE.requestCalendar();
      renderCalSettings(); setTimeout(syncCalendar, 400);
    });
    $('sCalGrant').addEventListener('click', () => NATIVE && NATIVE.requestCalendar && NATIVE.requestCalendar());
    $('sCalBody').addEventListener('change', (e) => {
      if (e.target.id === 'sCal') return;
      readCalSettings();
      setTimeout(renderCalSettings, 500);
      $('sCalHourWrap').hidden = !(settings.calLeads || []).some(l => /d$/.test(l));
    });
  }

  // ---------- cópia de segurança (para mudar de telemóvel) ----------
  function backupData() {
    const st = Object.assign({}, settings);
    delete st.calIds; delete st.calDone; delete st.dnd; // são deste telemóvel
    return JSON.stringify({ app: 'mamly', v: 1, at: Date.now(), reminders: reminders.filter(r => !r.cal), settings: st });
  }
  function saveBackup() {
    const name = 'mamly-copia-' + toDateInput(Date.now()) + '.json';
    if (NATIVE && NATIVE.saveBackup) { NATIVE.saveBackup(backupData(), name); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([backupData()], { type: 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    toast(L('Cópia guardada nas transferências.', 'Backup saved to your downloads.'));
  }
  function openBackup() {
    if (NATIVE && NATIVE.openBackup) { NATIVE.openBackup(); return; }
    $('backupFile').value = ''; $('backupFile').click();
  }
  function restoreBackup(text) {
    if (!text) return;
    let d = null;
    try { d = JSON.parse(text); } catch (e) {}
    if (!d || d.app !== 'mamly' || !Array.isArray(d.reminders)) { toast(L('Este ficheiro não é uma cópia do Mamly.', "This file isn't a Mamly backup.")); return; }
    const list = d.reminders.filter(r => r && typeof r.id === 'string' && typeof r.text === 'string' && typeof r.firstAt === 'number' && !r.cal)
      .map(r => Object.assign({}, r, { recur: r.recur ? validRecur(r.recur) : null }));
    const open = list.filter(r => !r.done).length;
    const when = d.at ? new Date(d.at).toLocaleDateString(L('pt-PT', 'en-GB'), { day: 'numeric', month: 'long' }) : '';
    toast(L('Cópia' + (when ? ' de ' + when : '') + ' com ' + open + ' lembretes. Substituir os que tens agora?', 'Backup' + (when ? ' from ' + when : '') + ' with ' + open + ' reminders. Replace the ones you have now?'), [
      { label: L('Restaurar', 'Restore'), fn: () => {
        reminders = list.concat(reminders.filter(r => r.cal));
        if (d.settings && typeof d.settings === 'object') {
          const keep = { calOn: settings.calOn, calIds: settings.calIds, calDone: settings.calDone, dnd: settings.dnd, onboarded: true };
          Object.keys(d.settings).forEach(k => { if (k in settings || k === 'onboarded') settings[k] = d.settings[k]; });
          Object.assign(settings, keep);
        }
        saveSettings(); save(); render();
        if ($('settingsDlg').open) openSettings();
        toast(L('Pronto! Recuperei ' + open + ' lembretes.', 'Done! Restored ' + open + ' reminders.'));
        speak(L('Pronto, recuperei os teus lembretes.', 'Done, I restored your reminders.'));
      } },
      { label: L('Cancelar', 'Cancel'), fn: () => {} },
    ], 20000);
  }
  $('backupSave').addEventListener('click', saveBackup);
  $('backupOpen').addEventListener('click', openBackup);
  $('backupFile').addEventListener('change', () => {
    const f = $('backupFile').files[0]; if (!f) return;
    const rd = new FileReader(); rd.onload = () => restoreBackup(String(rd.result || '')); rd.readAsText(f);
  });

  // ---------- «ligar ao mecânico» → «Queres que ligue?» (contactos do telemóvel, só leitura) ----------
  const YES_RE = /^(?:sim|liga|ligar|liga já|pode ser|pode ligar|pode|claro|força|bora|beleza|aham|uhum|ok|okay|yes|yeah|yep|call|sure|please)\b/;
  function callQuery(text) {
    const t = String(text || '').trim();
    const m = t.match(/^(?:ligar|telefonar|liga|telefona|fazer\s+uma\s+chamada|chamada)\s+(?:para\s+)?(?:(?:o|a|ao|à|aos|às)\s+)?(?:(?:minha|meu|minhas|meus)\s+)?(.+)$/i)
      || t.match(/^(?:call|phone|ring)\s+(?:the\s+|my\s+)?(.+)$/i);
    return m ? m[1].replace(/[.!?]+$/, '').trim() : '';
  }
  const MOM_ALIASES = ['mãe', 'mae', 'mamã', 'mama', 'mamãe', 'mom', 'mommy', 'mum', 'mummy', 'mother', 'mother'];
  const DAD_ALIASES = ['pai', 'papá', 'papa', 'dad', 'daddy', 'father'];
  const GRAN_ALIASES = ['avó', 'avo', 'vovó', 'grandma', 'granny', 'nan', 'nana'];
  const CALL_ALIASES = {};
  [MOM_ALIASES, DAD_ALIASES, GRAN_ALIASES].forEach(g => g.forEach(w => { CALL_ALIASES[fold(w)] = g.filter(x => fold(x) !== fold(w)); }));
  // procura o contacto: o nome todo, e depois só as primeiras palavras («à mãe a dizer que chego tarde» → «mãe»)
  function resolveCall(r) {
    if (!settings.callOn || !NATIVE || !NATIVE.findContact || r.recur && r.recur.every) return null;
    const q = callQuery(r.text); if (!q) return null;
    const words = q.split(/\s+/);
    for (let n = Math.min(words.length, 3); n >= 1; n--) {
      const part = words.slice(0, n).join(' ');
      if (part.length < 2) continue;
      let list = [];
      try { list = JSON.parse(NATIVE.findContact(part) || '[]'); } catch (e) {}
      if (!list.length) continue;
      const exact = list.find(c => fold(c.name) === fold(part)) || list.find(c => fold(c.name).startsWith(fold(part))) || list[0];
      return { name: exact.name, number: exact.number };
    }
    // «ligar à mãe» também encontra «Mamã», «Mom»…
    const alt = CALL_ALIASES[fold(words[0])];
    if (alt) for (const a of alt) {
      let list = [];
      try { list = JSON.parse(NATIVE.findContact(a) || '[]'); } catch (e) {}
      if (!list.length) continue;
      const exact = list.find(c => fold(c.name) === fold(a)) || list.find(c => fold(c.name).startsWith(fold(a))) || list[0];
      return { name: exact.name, number: exact.number };
    }
    return null;
  }
  const callAsk = (r) => r.call ? L(' Queres que ligue a ' + r.call.name + '?', ' Want me to call ' + r.call.name + '?') : '';
  function callNow(r) {
    if (!r || !r.call || !NATIVE || !NATIVE.dial) return;
    nativeLog(L('A ligar a ', 'Calling ') + r.call.name);
    // primeiro a chamada, com o aviso ainda à frente; só depois fecha o aviso (fechar logo podia mandar a app para trás)
    cancelSpeech(); stopListening();
    NATIVE.dial(r.call.number);
    setTimeout(() => { if (current && current.r === r) hideAlert(); markDone(r, false); }, 1200);
  }

  // ---------- resumo do dia em voz alta («Bom dia, Pedro! Hoje tens 3 eventos: …») ----------
  function briefText(from, to) {
    const items = itemsBetween(from, to);
    const hi = settings.momMode ? L('Bom dia, ' + momName() + '! ', 'Good morning, ' + momName() + '! ')
      : L('Bom dia' + (settings.name ? ', ' + settings.name : '') + '! ', 'Good morning' + (settings.name ? ', ' + settings.name : '') + '! ');
    if (!items.length) return hi + L('Hoje não tens nada marcado. Aproveita o dia!', 'You have nothing scheduled today. Enjoy your day!');
    return hi + L('Hoje tens ', 'Today you have ') + items.length + (items.length === 1 ? L(' evento: ', ' event: ') : L(' eventos: ', ' events: ')) + sayItems(items) + L('. Vamos a isso!', ". Let's do this!");
  }
  // os próximos 3 resumos vão para o Android (falam mesmo com a app fechada); o texto é refeito sempre que algo muda
  function briefEvents(now) {
    if (!settings.briefOn) return [];
    const out = [], [h, m] = String(settings.briefAt || '08:30').split(':').map(Number);
    for (let i = 0; i < 4 && out.length < 3; i++) {
      const d = new Date(); d.setDate(d.getDate() + i); d.setHours(h || 0, m || 0, 0, 0);
      const at = d.getTime(); if (at <= now + 60e3) continue;
      const end = new Date(d); end.setHours(23, 59, 59, 999);
      out.push({ rid: 'brief-' + toDateInput(at), at, kind: 'once', task: L('Resumo do dia', 'Daily summary'), end: 0, hasDeadline: false, say: briefText(at, end.getTime()) });
    }
    return out;
  }

  function syncNative() {
    if (!NATIVE) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      const now = Date.now();
      const events = [];
      reminders.filter(r => !r.done).forEach(r => {
        pending(r).filter(e => e.at > now && !(r.cal && e.kind !== 'snooze')).slice(0, 60).forEach(e => {
          const p = e.kind === 'regular' ? progressInfo(r, e.at) : null;
          events.push({
            rid: r.id, at: e.at, kind: e.kind, task: r.text, end: r.end || 0, hasDeadline: !!r.hasDeadline,
            say: e.wasAt ? L('Tinhas marcado para as ', 'You had this set for ') + sayTime(e.wasAt) + '. ' + (r.say ? withName(r.say) : message(r, e.kind))
                         : r.say ? withName(r.say) : r.call ? message(r, e.kind) : '',
            callNumber: r.call ? r.call.number : '',
            nth: p ? p.nth : 0, last: !!(p && p.last), left: p ? p.left : 0,
          });
        });
      });
      events.push(...briefEvents(now));
      NATIVE.sync(JSON.stringify({
        events,
        settings: { name: settings.name, rate: settings.rate, repeat: settings.repeat, chime: settings.chime, alarmVolume: settings.alarmVolume, voiceName: settings.nativeVoice || '', momMode: !!settings.momMode, lang: LANG, lockAlert: settings.lockAlert !== false, popAlert: !!settings.popAlert,
          calOn: !!settings.calOn, calIds: settings.calIds || [], calLeads: settings.calLeads || [], calHour: hmToMin(settings.calHour || '09:00'), calDone: settings.calDone || [] },
      }));
    }, 200);
  }
  function applyNativeActions() {
    let list = [];
    try { list = JSON.parse(NATIVE.takeActions() || '[]'); } catch (e) {}
    if (!list.length) return;
    list.forEach(a => {
      const r = reminders.find(x => x.id === a.rid);
      if (!r) return;
      if (a.type === 'done') {
        if (r.recur) { r.lastAt = Math.max(r.lastAt || 0, a.at || Date.now()); r.snoozeAt = null; r.lastDoneAt = a.at || Date.now(); }
        else { r.done = true; r.doneAt = a.at || Date.now(); }
        if (r.cal) calMarkDone(r);
      }
      else if (a.type === 'snooze') { r.snoozeAt = a.until; r.quietUntil = a.until; r.lastAt = Math.max(r.lastAt || 0, Date.now()); }
      alertRemove(r);
    });
    save(); render();
  }
  // Passos para «funcionar em segundo plano», conforme a marca do telemóvel (cada marca põe isto num sítio diferente)
  function batterySteps(maker) {
    const m = String(maker || '').toLowerCase();
    const pause = L('Se vires <b>«Pausar atividade da aplicação quando sem utilização»</b>, desliga.', 'If you see <b>“Pause app activity if unused”</b>, turn it off.');
    if (/xiaomi|redmi|poco/.test(m)) return [
      L('Toca em <b>«Bateria»</b> e escolhe <b>«Sem restrições»</b>.', 'Tap <b>“Battery”</b> and choose <b>“No restrictions”</b>.'),
      pause,
      L('Em <b>«Outras permissões»</b>: liga <b>«Início automático»</b> e põe <b>«Mostrar no ecrã de bloqueio»</b> e <b>«Mostrar janelas pop-up em segundo plano»</b> em Permitir.', 'In <b>“Other permissions”</b>: turn on <b>“Autostart”</b> and allow <b>“Show on lock screen”</b> and <b>“Display pop-up windows while running in the background”</b>.'),
    ];
    if (/samsung/.test(m)) return [
      L('Toca em <b>«Bateria»</b> e escolhe <b>«Sem restrições»</b>.', 'Tap <b>“Battery”</b> and choose <b>“Unrestricted”</b>.'),
      pause,
    ];
    if (/huawei|honor/.test(m)) return [
      L('Toca em <b>«Bateria»</b> → <b>«Arranque de aplicações»</b>.', 'Tap <b>“Battery”</b> → <b>“App launch”</b>.'),
      L('Desliga <b>«Gerir automaticamente»</b> e deixa as 3 opções ligadas.', 'Turn off <b>“Manage automatically”</b> and leave all 3 options on.'),
    ];
    if (/oneplus|oppo|realme|vivo/.test(m)) return [
      L('Toca em <b>«Utilização da bateria»</b> (ou «Bateria»).', 'Tap <b>“Battery usage”</b> (or “Battery”).'),
      L('Liga <b>«Permitir atividade em segundo plano»</b> (ou escolhe «Sem restrições»).', 'Turn on <b>“Allow background activity”</b> (or choose “Unrestricted”).'),
      pause,
    ];
    return [
      L('Toca em <b>«Utilização da bateria»</b> (ou «Bateria»).', 'Tap <b>“App battery usage”</b> (or “Battery”).'),
      L('Se aparecer <b>«Permitir utilização em segundo plano»</b>, toca <b>nessas palavras</b> (não no botão) e escolhe <b>«Sem restrições»</b>.', 'If you see <b>“Allow background usage”</b>, tap <b>the words</b> (not the switch) and choose <b>“Unrestricted”</b>.'),
      pause,
    ];
  }
  const batteryStatus = () => { try { return JSON.parse(NATIVE.status()); } catch (e) { return {}; } };
  function updateNativeNotice() {
    let st = {};
    try { st = JSON.parse(NATIVE.status()); } catch (e) {}
    if (st.noPortuguese) {
      $('noticeText').innerHTML = EN
        ? "<b>Your phone has no English voice.</b> Reminders still ring and show up, but the voice stays quiet (so it doesn't speak another language). "
          + (st.googleTts ? 'Install an <b>English</b> voice and choose <b>Google</b> as the speech engine.' : 'Install <b>Speech Services by Google</b> and then an <b>English</b> voice.') + ' Then come back here.'
        : '<b>O teu telemóvel não tem voz em português.</b> Os avisos tocam e aparecem, mas a voz fica calada (para não falar noutra língua). '
          + (st.googleTts ? 'Instala a voz <b>Português (Portugal)</b> e escolhe <b>Google</b> como motor de voz.' : 'Instala os <b>Serviços de voz da Google</b> e depois a voz <b>Português (Portugal)</b>.')
          + ' Depois volta aqui.';
    } else {
      $('noticeText').innerHTML = st.battery && st.notifications && st.exact
        ? L('<b>Tudo pronto.</b> Os avisos tocam e falam mesmo com o ecrã desligado.', '<b>All set.</b> Reminders ring and speak even with the screen off.')
        : L('<b>Falta um passo</b> para os avisos tocarem com o ecrã desligado:', '<b>One more step</b> so reminders ring with the screen off:');
    }
    $('fixVoice').hidden = !st.noPortuguese;
    $('fixVoiceSettings').hidden = !st.noPortuguese;
    $('fixBattery').hidden = !!st.battery;
    $('batteryHelp').hidden = !!st.battery || !!st.noPortuguese;
    if (!st.battery) $('batteryHelp').innerHTML = batterySteps(st.maker).map(t => '<li>' + t + '</li>').join('');
    $('fixNotif').hidden = !!st.notifications;
    $('fixAlarm').hidden = !!st.exact;
    $('fixFullScreen').hidden = st.fullScreen !== false || !settings.lockAlert || !settings.listenAfter;
    // «aviso por cima» ligado mas sem autorização: com o telemóvel em uso não dá para responder a falar
    $('fixOverlay').hidden = !NATIVE.requestOverlay || st.overlay !== false || !settings.popAlert || !settings.listenAfter;
  }
  // O último aviso que tocou no Android: mostra-o e, quando a voz acabar, ouve a resposta
  // (funciona também quando a app abriu por cima do ecrã de bloqueio, depois de o aviso tocar).
  let alertHandled = '', alertPoll = 0;
  // Um aviso tocou enquanto usavas outra app e a opção «aviso por cima» está desligada: sugere ligá-la (uma vez)
  function suggestPop() {
    if (!NATIVE || !NATIVE.requestOverlay || settings.popAlert || settings.popAsked || current) return;
    let st = {}; try { st = JSON.parse(NATIVE.status()); } catch (e) {}
    if (!st.missedPop || Date.now() - st.missedPop > 6 * 3600e3) return;
    settings.popAsked = true; saveSettings();
    toast(L('Dica: Queres responder «feito» a falar mesmo quando estás noutra app?', 'Tip: Want to say “done” out loud even while in another app?'), [
      { label: L('Ligar', 'Turn on'), fn: () => {
        settings.popAlert = true; saveSettings();
        if (!st.overlay) { toast(L('Liga «Aparecer por cima de outras apps» para o Mamly e volta aqui.', 'Turn on “Display over other apps” for Mamly and come back.')); setTimeout(() => NATIVE.requestOverlay(), 900); }
        else toast(L('Feito: o aviso passa a aparecer por cima da app que estiveres a usar.', 'Done: reminders will now pop up over the app you are using.'));
      } },
    ], 14000);
  }
  function checkNativeAlert() {
    clearTimeout(alertPoll);
    if (!NATIVE || !NATIVE.alertState) return;
    let a = null;
    try { a = JSON.parse(NATIVE.alertState() || 'null'); } catch (e) {}
    if (!a || !a.rid) return;
    const ids = a.rids && a.rids.length ? a.rids : [a.rid];
    const kinds = a.kinds || [];
    const items = ids.map((id, i) => ({ r: reminders.find(x => x.id === id && !x.done), kind: kinds[i] || a.kind })).filter(x => x.r);
    if (!items.length) return;
    const key = ids.join(',') + '@' + a.at;
    if (alertHandled === key) return;
    const r = items[0].r;
    if (items.length > 1) {
      const same = current && current.group && current.group.map(x => x.r.id).join() === items.map(x => x.r.id).join();
      if (!same) { current = { r, kind: items[0].kind, group: items }; showGroupAlert(items); }
    } else if (!current || current.r !== r || current.group) { current = { r, kind: items[0].kind }; showAlert(r, items[0].kind); }
    if (!a.spoken) { alertPoll = setTimeout(checkNativeAlert, 600); return; }
    if (!settings.listenAfter) { alertHandled = key; return; }
    if (document.hidden || (NATIVE.isVisible && !NATIVE.isVisible())) { nativeLog('Aviso com a app escondida: espero que abra para ouvir'); return; } // ouve quando a app aparecer (onResume)
    alertHandled = key;
    // pequena pausa: a voz do aviso (serviço do Android) acaba de largar o som; abrir o microfone logo a seguir às vezes falha
    nativeLog(L('Aviso falado com a app à vista: vou ouvir', 'Reminder spoken with the app open: listening'));
    setTimeout(() => { if (current && current.r === r) listenForAnswer(r); }, 800);
  }
  if (NATIVE) {
    window.__native = {
      onSpeakDone(tok) { const f = nativeWaiters[tok]; if (f) { delete nativeWaiters[tok]; f(); } },
      onListen(text, err) {
        const f = nativeListen; nativeListen = null;
        if (!f) return;
        if (!text && err) f.reject(new Error(err)); else f.resolve(text || '');
      },
      onBackupSaved(st) {
        if (st === 'ok') toast(L('Cópia guardada. No telemóvel novo, abre o Mamly → Definições → Restaurar.', 'Backup saved. On your new phone, open Mamly → Settings → Restore.'));
        else if (st === 'error') toast(L('Não consegui guardar a cópia. Tenta outro sítio.', "Couldn't save the backup. Try another place."));
      },
      onBackupOpened(text) { restoreBackup(text); },
      onPartial(text) { if (nativeListen && nativeListen.onInterim) nativeListen.onInterim(text); },
      onFired(id, kind, at) {
        delete nativeWatch[id];
        const r = reminders.find(x => x.id === id);
        if (!r) return;
        // o Android pode juntar um aviso que ia tocar daqui a pouco: conta esse, não o de agora
        r.lastAt = Math.max(r.lastAt || 0, Number(at) || 0, Date.now() - 1000);
        if (kind === 'snooze') r.snoozeAt = null;
        save(); render();
        if (NATIVE.alertState) checkNativeAlert();
        else { current = { r, kind }; showAlert(r, kind); }
      },
      onSpoken() { checkNativeAlert(); },
      onActions() { applyNativeActions(); },
      onResume() { if (NATIVE.takeAnswer && NATIVE.takeAnswer()) { alertHandled = ''; clearTimeout(alertPoll); } applyNativeActions(); syncCalendar(); tick(); syncNative(); updateNativeNotice(); checkNativeAlert(); updateWelcomePerms(); if ($('settingsDlg').open) renderCalSettings(); checkListenRequest(); setTimeout(suggestPop, 1500); },
      onSharedLink() { checkIncomingLink(); },
      onVoiceReady() { updateNativeNotice(); if (settings.nativeVoice) NATIVE.setVoice(settings.nativeVoice); },
      // botão "voltar" do Android: fecha o que estiver aberto; devolve false se não havia nada para fechar
      onBack() { return closeTopLayer(); },
    };
    document.documentElement.classList.add('native');
    $('keepAwake').hidden = true;
    $('enableNotif').hidden = true;
    NATIVE.setVoice(settings.nativeVoice || '');
    // ao escolher uma voz, ouve logo como soa
    $('sVoice').addEventListener('change', () => {
      settings.nativeVoice = $('sVoice').value;
      NATIVE.setVoice(settings.nativeVoice);
      saveSettings();
      speak((settings.name ? L('Olá, ', 'Hi, ') + settings.name + '! ' : L('Olá! ', 'Hi! ')) + L('É assim que te vou lembrar das coisas.', "This is how I'll remind you of things."));
    });
    $('sAlarmWrap').hidden = false;
    $('sLockAlertWrap').hidden = false;
    $('sPopAlertWrap').hidden = !NATIVE.requestOverlay;
    $('sTestStandby').hidden = false;
    $('diagWrap').hidden = false;
    $('diagSimple').addEventListener('click', (e) => {
      const b = e.target.closest('[data-fix]'); if (!b) return;
      const f = b.dataset.fix;
      if (f === 'fixBattery') { $('settingsDlg').close(); setTimeout(() => $('fixBattery').click(), 200); }
      else if (f === 'fixNotif') NATIVE.openNotificationSettings();
      else if (f === 'fixAlarm') NATIVE.openAlarmSettings();
      else if (f === 'fixVoice') NATIVE.openVoiceInstall();
    });
    $('sDiagSend').addEventListener('click', () => {
      // só por email (nunca WhatsApp): em versões sem shareDiag, abre o email com mailto
      if (NATIVE.shareDiag) NATIVE.shareDiag(diagText());
      else location.href = 'mailto:' + L('ola@mamly.app', 'hello@mamly.app') + '?subject=' + encodeURIComponent(L('Diagnóstico do Mamly', 'Mamly diagnostics')) + '&body=' + encodeURIComponent(diagText());
    });
    $('sTestNow').addEventListener('click', () => {
      NATIVE.testNow();
      toast(L('Daqui a 10 segundos deve falar. Podes desligar o ecrã.', 'It should speak in 10 seconds. You can turn the screen off.'));
      showDiag();
    });
    $('fixBattery').addEventListener('click', () => {
      toast(batterySteps(batteryStatus().maker)[0].replace(/<[^>]+>/g, ''), null, 9000);
      setTimeout(() => NATIVE.openBatterySettings(), 2500);
    });
    $('fixNotif').addEventListener('click', () => NATIVE.openNotificationSettings());
    $('fixAlarm').addEventListener('click', () => NATIVE.openAlarmSettings());
    $('fixFullScreen').addEventListener('click', () => {
      toast(L('Ativa «Permitir notificações em ecrã inteiro» para o Mamly.', 'Turn on “Allow full screen notifications” for Mamly.'));
      setTimeout(() => NATIVE.openFullScreenSettings && NATIVE.openFullScreenSettings(), 1200);
    });
    $('fixOverlay').addEventListener('click', () => {
      toast(L('Liga «Aparecer por cima de outras apps» para o Mamly e volta aqui.', 'Turn on “Display over other apps” for Mamly and come back.'));
      setTimeout(() => NATIVE.requestOverlay(), 1200);
    });
    $('fixVoice').addEventListener('click', () => NATIVE.openVoiceInstall());
    $('fixVoiceSettings').addEventListener('click', () => NATIVE.openTtsSettings());
    $('sTestStandby').addEventListener('click', () => {
      readSettings();
      $('settingsDlg').close();
      const r = {
        id: Math.random().toString(36).slice(2, 10), text: L('Isto é um teste do Mamly', 'This is a Mamly test'), interval: null,
        firstAt: Date.now() + 60e3, end: null, once: true, hasDeadline: false, createdAt: Date.now(), lastAt: 0, done: false,
      };
      reminders.push(r); save(); render();
      speak(L('Desliga o ecrã agora. Daqui a um minuto vou falar.', "Turn the screen off now. I'll speak in one minute."));
    });
  }

  // ---------- partilhar lembretes por link ----------
  // O lembrete vai dentro do próprio link, depois do "#": essa parte nunca é enviada a nenhum servidor.
  const SHARE_BASE = 'https://mamly.app/add.html';
  const b64url = (str) => btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64url = (str) => decodeURIComponent(escape(atob(str.replace(/-/g, '+').replace(/_/g, '/'))));
  function shareLink(r) {
    const data = { v: 1, t: r.text, i: r.interval || 0, o: r.once ? 1 : 0, f: r.firstAt, e: r.end || 0, d: r.hasDeadline ? 1 : 0, n: settings.name || '' };
    if (r.say) data.s = r.say;
    if (r.recur) data.rc = r.recur;
    return SHARE_BASE + '#r=' + b64url(JSON.stringify(data));
  }
  function validRecur(rc) {
    const v = validRecur0(rc);
    if (v && rc.every > 0 && rc.until) { v.every = Math.min(720, Math.max(1, +rc.every || 60)); v.until = { h: Math.min(23, Math.max(0, rc.until.h | 0)), m: Math.min(59, Math.max(0, rc.until.m | 0)) }; }
    return v;
  }
  function validRecur0(rc) {
    if (!rc || typeof rc !== 'object' || !['daily', 'weekly', 'monthly', 'yearly', 'ndays'].includes(rc.kind)) return null;
    const h = Math.min(23, Math.max(0, rc.h | 0)), m = Math.min(59, Math.max(0, rc.m | 0));
    if (rc.kind === 'weekly') { const days = (Array.isArray(rc.days) ? rc.days : []).map(x => x | 0).filter(x => x >= 0 && x <= 6); return days.length ? { kind: 'weekly', days, h, m } : null; }
    if (rc.kind === 'monthly') return { kind: 'monthly', dom: Math.min(31, Math.max(1, rc.dom | 0)), h, m };
    if (rc.kind === 'yearly') return { kind: 'yearly', dom: Math.min(31, Math.max(1, rc.dom | 0)), mo: Math.min(11, Math.max(0, rc.mo | 0)), h, m };
    if (rc.kind === 'ndays') { const start = +rc.start; return start > 0 ? { kind: 'ndays', n: Math.min(365, Math.max(1, rc.n | 0)), start, h, m } : null; }
    return { kind: 'daily', h, m };
  }
  function decodeShare(str) {
    try {
      const m = String(str).match(/[#?&]r=([A-Za-z0-9_-]+)/) || [null, str];
      const d = JSON.parse(unb64url(m[1]));
      if (!d || d.v !== 1 || typeof d.t !== 'string' || !d.t.trim()) return null;
      return {
        text: d.t.slice(0, 200), interval: d.i > 0 ? Math.max(10 / 60, Math.min(+d.i, 720)) : null, once: !!d.o,
        firstAt: +d.f || Date.now(), end: +d.e || null, hasDeadline: !!d.d, say: typeof d.s === 'string' ? d.s.slice(0, 200) : null,
        from: typeof d.n === 'string' ? d.n.slice(0, 40) : '',
        recur: validRecur(d.rc),
      };
    } catch (e) { return null; }
  }
  async function shareReminder(r) {
    const url = shareLink(r);
    const text = EN
      ? (settings.name ? settings.name + ' wants' : 'Someone wants') + ' to remind you: ' + r.text + ' (' + lowerFirst(describe(r)) + '). Tap to add it to Mamly 💛 ' + url
      : (settings.name ? settings.name + ' quer' : 'Querem') + ' lembrar-te de: ' + r.text + ' (' + lowerFirst(describe(r)) + '). Toca para adicionar ao Mamly 💛 ' + url;
    nativeLog('Partilhar lembrete');
    if (NATIVE && NATIVE.share) { NATIVE.share(text); return; }
    if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(text); toast(L('Link copiado. Cola-o no WhatsApp ou numa mensagem.', 'Link copied. Paste it into WhatsApp or a message.')); }
    catch (e) { prompt(L('Copia este link e envia-o:', 'Copy this link and send it:'), url); }
  }

  let incoming = null;
  function showIncoming(sh) {
    if (!sh) return;
    const now = Date.now();
    // se o primeiro aviso já passou, avança para o próximo (ou avisa, se era só uma vez)
    let expired = false;
    if (sh.recur) sh.firstAt = LembreteParser.nextRecur(sh.recur, now)[0];
    else if (!sh.once && sh.interval) {
      const step = sh.interval * MIN;
      while (sh.firstAt <= now) sh.firstAt += step;
      if (sh.end && sh.firstAt >= sh.end && !sh.hasDeadline) expired = true;
      if (sh.hasDeadline && sh.end && sh.end <= now) expired = true;
    } else if (sh.once && sh.firstAt <= now) expired = true;
    incoming = sh;
    $('shareTitle').textContent = sh.from ? sh.from + L(' quer lembrar-te de', ' wants to remind you') : L('Recebeste um lembrete', 'You got a reminder');
    $('shareTask').textContent = sh.text;
    $('shareWhen').textContent = describe(Object.assign({}, sh, { interval: sh.interval || 60 }));
    $('shareNote').textContent = expired
      ? L('Atenção: a hora deste lembrete já passou. Se aceitares, podes ajustá-la a seguir.', "Heads up: this reminder's time has passed. If you accept, you can adjust it next.")
      : L('Se aceitares, o Mamly lembra-te disto como se o tivesses criado tu.', "If you accept, Mamly will remind you as if you'd created it yourself.");
    if (!$('shareDlg').open) $('shareDlg').showModal();
  }
  $('shareYes').addEventListener('click', async () => {
    const sh = incoming; incoming = null; $('shareDlg').close();
    if (!sh) return;
    const r = {
      id: Math.random().toString(36).slice(2, 10), text: sh.text, interval: sh.once ? null : (sh.interval || 60),
      firstAt: sh.firstAt, end: sh.once ? null : sh.end, once: sh.once, hasDeadline: sh.hasDeadline,
      createdAt: Date.now(), lastAt: 0, done: false, say: sh.say, sharedBy: sh.from || '', recur: sh.recur || null,
    };
    if (r.recur) { r.once = false; r.interval = null; r.end = null; r.hasDeadline = false; }
    if (r.once && r.firstAt <= Date.now()) r.firstAt = Date.now() + 5 * MIN;
    reminders.push(r); save(); render();
    unlock();
    await speak(EN
      ? (settings.momMode ? 'Okay, ' + momName() + '. ' : 'Okay. ') + (sh.from ? sh.from + ' asked me to remind you: ' : "I'll remind you: ") + lowerFirst(sh.text) + '.'
      : (settings.momMode ? 'Está bem, ' + momName() + '. ' : 'Combinado. ') + (sh.from ? sh.from + ' pediu-me para te lembrar: ' : 'Vou lembrar-te: ') + lowerFirst(sh.text) + '.');
    if (r.once && sh.firstAt <= Date.now()) openEdit(r);
  });
  $('shareNo').addEventListener('click', () => { incoming = null; $('shareDlg').close(); });
  $('eShare').addEventListener('click', () => { if (editing) shareReminder(editing); });
  // links recebidos: na versão web chegam no endereço (#r=…); na app Android, através do NATIVE
  function checkIncomingLink() {
    if (/[#&]r=/.test(location.hash)) {
      const sh = decodeShare(location.hash);
      history.replaceState(null, '', location.pathname + location.search);
      if (sh) showIncoming(sh); else toast(L('Este link de lembrete não está completo.', 'This reminder link is incomplete.'));
    }
    if (NATIVE && NATIVE.takeSharedLink) {
      const link = NATIVE.takeSharedLink();
      if (link) { const sh = decodeShare(link); if (sh) showIncoming(sh); else toast(L('Este link de lembrete não está completo.', 'This reminder link is incomplete.')); }
    }
  }
  window.addEventListener('hashchange', checkIncomingLink);

  // ---------- interface em inglês ----------
  // Os textos do index.html estão em português; em inglês trocamo-los ao arrancar (texto e atributos).
  const UI_EN = {
    'Toca aqui para ligar o som': 'Tap here to turn on sound',
    'O browser só deixa falar depois de um toque.': 'The browser only allows speech after a tap.',
    'Ecrã ligado': 'Screen on', 'A seguir': 'Up next', 'Hoje e a seguir': 'Today and next',
    'A tua cabeça fica livre.': 'Free your mind.',
    'Carrega no microfone e diz o que não te podes esquecer. Eu lembro-te em voz alta.': "Tap the microphone and say what you can't forget. I'll remind you out loud.",
    '“De 30 em 30 min, das 13h às 17h, pagar a luz”': '“Every 30 min, 1pm to 5pm, pay the electric bill”',
    '“Daqui a 20 min tirar a roupa”': '“In 20 minutes take out the laundry”',
    '“Amanhã às 9 ligar ao dentista”': '“Tomorrow at 9 call the dentist”',
    'Feitos': 'Done', 'Limpar feitos': 'Clear done',
    'Deixa esta página aberta.': 'Keep this page open.',
    'Os avisos tocam enquanto a página estiver aberta (pode estar noutro separador ou com o ecrã ligado). Se fechares o browser, não toca.': "Reminders ring while this page is open (another tab or with the screen on is fine). If you close the browser, it won't ring.",
    'Ativar notificações': 'Turn on notifications', 'Permitir funcionar em segundo plano': 'Allow running in the background',
    'Permitir alarmes': 'Allow alarms', 'Instalar voz portuguesa': 'Install an English voice', 'Definições de voz': 'Voice settings',
    'Fechar': 'Close', 'Agora': 'Now', 'Feito': 'Done', 'Repetir': 'Repeat', 'Escrever': 'Type', 'Toca e fala': 'Tap and talk', 'Ouvir': 'Listen',
    'Editar lembrete': 'Edit reminder', 'O que tens de fazer': 'What you need to do', 'Só uma vez': 'Just once',
    'De 30 em 30 segundos': 'Every 30 seconds', 'De minuto a minuto': 'Every minute', 'De 5 em 5 min': 'Every 5 min', 'De 10 em 10 min': 'Every 10 min',
    'De 15 em 15 min': 'Every 15 min', 'De meia em meia hora': 'Every half hour', 'De 45 em 45 min': 'Every 45 min', 'De hora a hora': 'Every hour',
    'De hora e meia em hora e meia': 'Every hour and a half', 'De 2 em 2 horas': 'Every 2 hours', 'De 3 em 3 horas': 'Every 3 hours',
    '📅 Do calendário': '📅 From your calendar', 'O que posso dizer?': 'What can I say?', 'Carrega no microfone e fala como falarias com uma pessoa. Toca em ▶ para experimentar.': 'Tap the microphone and talk like you would to a person. Tap ▶ to try it.', '💡 Ver tudo o que podes dizer': '💡 See everything you can say', '☀️ Resumo do dia': '☀️ Daily summary', '📞 Ligar a partir do aviso': '📞 Call from the reminder', '«Às 10h ligar ao mecânico»: na hora, pergunto «Queres que ligue?» e, se disseres que sim, faço a chamada para o número dos teus contactos. Os contactos só são lidos no telemóvel.': '“At 10 call the mechanic”: when it’s time, I ask “Want me to call?” and, if you say yes, I call the number from your contacts. Contacts are only read on your phone.', 'Silêncio total': 'Total silence', '· também calar os avisos com hora marcada': '· also silence reminders set for a specific time', '· Diz-te de manhã o que tens nesse dia': '· Tells you each morning what your day looks like', 'À hora': 'At', 'Também podes perguntar: «o que tenho hoje?», «e amanhã?», «esta semana?».': 'You can also ask: “what do I have today?”, “and tomorrow?”, “this week?”.', '🛠️ Os avisos não tocam?': '🛠️ Reminders not ringing?', 'Primeiro experimenta o teste: carrega no botão, desliga o ecrã e espera. Se ouvires a voz, está tudo a funcionar.': 'Try the test first: tap the button, turn the screen off and wait. If you hear the voice, everything works.', 'Se continuar a falhar, envia-nos o diagnóstico por email (não inclui os teus lembretes) e nós ajudamos.': "If it still fails, email us the diagnostics (it doesn't include your reminders) and we'll help.", 'Enviar diagnóstico por email': 'Email diagnostics', 'Detalhes técnicos': 'Technical details', '💾 Cópia de segurança': '💾 Backup', 'Vais mudar de telemóvel? Guarda uma cópia dos teus lembretes e definições (por exemplo no Google Drive ou enviada para ti por email) e, no telemóvel novo, carrega em «Restaurar».': 'Changing phones? Save a copy of your reminders and settings (for example to Google Drive or emailed to yourself) and, on the new phone, tap “Restore”.', 'Guardar cópia': 'Save backup', '📲 Ainda mais rápido': '📲 Even faster', 'Põe o botão do Mamly no ecrã principal: mantém o dedo num espaço vazio → «Widgets» → Mamly. Tocas e ele abre logo a ouvir. Também podes manter o dedo no ícone do Mamly → «Novo lembrete».': 'Put the Mamly button on your home screen: long-press an empty spot → “Widgets” → Mamly. Tap it and it opens already listening. You can also long-press the Mamly icon → “New reminder”.', 'Restaurar': 'Restore',
    'Dia': 'Day', 'Dias': 'Days', 'Em dias da semana': 'On days of the week', 'Das': 'From', 'Primeiro aviso': 'First reminder', 'Até às': 'Until', 'É um prazo (avisa 15 min antes e à hora limite)': "It's a deadline (reminds you 15 min before and at the time)",
    'Apagar': 'Delete', 'Partilhar': 'Share', 'Cancelar': 'Cancel', 'Guardar': 'Save',
    'Recebeste um lembrete': 'You got a reminder', 'Se aceitares, o Mamly lembra-te disto como se o tivesses criado tu.': "If you accept, Mamly will remind you as if you'd created it yourself.",
    'Agora não': 'Not now', 'Aceitar': 'Accept', 'Definições': 'Settings',
    'O teu nome (a voz chama-te pelo nome)': 'Your name (the voice calls you by name)', 'Voz (escolhe e ouve como soa)': 'Voice (pick one and hear it)',
    'Voz do sistema': 'System voice', 'Velocidade da voz': 'Voice speed', 'Quando não dizes de quanto em quanto tempo': "When you don't say how often",
    'Repetir a mensagem': 'Repeat the message', '1 vez': 'Once', '2 vezes': 'Twice', '3 vezes': '3 times',
    'Modo mãe 💛': 'Mom mode 💛', 'A voz fala como uma mãe carinhosa:': 'The voice talks like a caring mom:', 'Meu amor, não te esqueças…': "Sweetheart, don't forget…",
    'Tocar um sinal antes de falar': 'Play a chime before speaking',
    'Usar o volume do alarme (ouve-se mesmo com o telemóvel em silêncio)': 'Use alarm volume (heard even when the phone is on silent)',
    'Depois do aviso, ouvir a resposta (': 'After a reminder, listen for a reply (', 'feito': 'done', 'adia 15 minutos': 'snooze 15 minutes',
    'Diagnóstico': 'Diagnostics', 'Testar agora (fala daqui a 10 s)': 'Test now (speaks in 10 s)', 'Sobre e privacidade': 'About & privacy',
    'Os teus lembretes ficam guardados': 'Your reminders are stored', 'só neste telemóvel': 'only on this phone',
    '. A app não tem contas, não tem publicidade e não envia os teus lembretes para lado nenhum.': ". The app has no accounts, no ads, and doesn't send your reminders anywhere.",
    'Quando falas para o microfone, o áudio é transformado em texto pelo serviço de voz do Android (normalmente da Google), como num ditado normal. A voz que lê os avisos também é a do Android.': "When you speak into the microphone, the audio is turned into text by Android's speech service (usually Google's), like normal dictation. The voice reading reminders is also Android's.",
    'Se desinstalares a app, os lembretes são apagados.': 'If you uninstall the app, your reminders are deleted.',
    'Testar voz': 'Test voice', 'Toca para editar': 'Tap to edit', 'Com o telemóvel em uso, abrir o aviso por cima de outras apps, para responderes «feito» a falar': 'While you use your phone, open the reminder on top of other apps so you can say “done”', 'Mudar a falar': 'Change by voice', 'Falar': 'Talk', 'Olá! Eu sou o Mamly 💛': "Hi! I'm Mamly 💛", 'Dizes-me o que tens de fazer e eu lembro-te': 'Tell me what you need to do and I’ll remind you', 'em voz alta': 'out loud', ', à hora certa. E insisto até fazeres.': ', right on time. And I’ll keep at it until it’s done.', 'Como te chamas? (a voz chama-te pelo nome)': 'What’s your name? (the voice will call you by it)', 'Seguinte': 'Next', 'Fala comigo como falas com alguém': 'Talk to me like you’d talk to a friend', 'Toca no microfone e diz, por exemplo:': 'Tap the microphone and say, for example:', '«Daqui a 20 minutos tirar a roupa da máquina»': '“In 20 minutes take the laundry out”', '«Todos os dias às 9h tomar a medicação»': '“Every day at 9 take my meds”', '«De hora a hora até às 17h ir ao mecânico»': '“Every hour until 5pm go to the mechanic”', 'Quando o aviso tocar, podes responder': 'When a reminder rings, you can reply', '«feito»': '“done”', 'ou': 'or', '«adia 15 minutos»': '“snooze 15 minutes”', 'Para tocar com o ecrã desligado': 'To ring with the screen off', 'O Android precisa de algumas autorizações. Toca em cada uma, faz o que diz e volta aqui:': 'Android needs a few permissions. Tap each one, do what it says and come back:', 'Para veres os avisos. Toca em «Permitir».': 'So you can see reminders. Tap “Allow”.', 'Para tocar à hora certa. Liga «Permitir alarmes e lembretes».': 'So it rings on time. Turn on “Allow setting alarms and reminders”.', 'Para o Android não desligar o Mamly. Toca em «Utilização da bateria» (ou «Bateria») e escolhe «Sem restrições». Se aparecer «Permitir utilização em segundo plano», toca nessas palavras (não no botão) e escolhe «Sem restrições».': 'So Android doesn’t shut Mamly down. Tap “App battery usage” (or “Battery”) and choose “Unrestricted”. If you see “Allow background usage”, tap the words (not the switch) and choose “Unrestricted”.', 'Para falares os lembretes. Toca em «Permitir».': 'So you can speak your reminders. Tap “Allow”.', 'Notificações': 'Notifications', 'Alarmes e lembretes': 'Alarms & reminders', 'Funcionar em segundo plano': 'Run in the background', 'Microfone': 'Microphone', 'Começar': 'Start', 'Horas de silêncio': 'Quiet hours', '📅 Calendário': '📅 Calendar', 'Avisar dos eventos do teu Google Calendar': 'Remind me of my Google Calendar events', '🗣️ Voz': '🗣️ Voice', 'língua, voz, velocidade': 'language, voice, speed', '🔔 Avisos': '🔔 Reminders', 'silêncio, resumo do dia, ecrã bloqueado': 'quiet hours, daily summary, lock screen', 'avisos dos eventos do Google Calendar': 'reminders for your Google Calendar events', '✨ Mais': '✨ More', 'widget, cópia de segurança, Instagram': 'widget, backup, Instagram', '· Avisar dos eventos do teu calendário': '· Remind me of my calendar events', 'Para ler os teus calendários, o Mamly precisa de autorização.': 'To read your calendars, Mamly needs permission.', 'Dar acesso': 'Allow access', 'Calendários a seguir': 'Calendars to follow', 'Avisar': 'Remind me', '3 dias antes': '3 days before', '2 dias antes': '2 days before', '1 dia antes': '1 day before', '1 hora antes': '1 hour before', 'À hora do evento': 'At the event time', 'Avisos de dias antes, às': 'Day-before reminders at', 'Só eventos com hora. O Mamly só lê o calendário: não muda nada e nada sai do telemóvel.': 'Only events with a time. Mamly only reads your calendar: it changes nothing and nothing leaves your phone.', 'Para uma pausa, diz ao microfone: «não me incomodes das 15h às 16h» ou «durante 1 hora».': 'For a break, tell the mic: “don’t disturb me from 3 to 4pm” or “for 1 hour”.', 'Não incomodar': 'Do not disturb', '· Não repetir avisos de noite': "· Don't repeat reminders at night", 'Das': 'From', 'Os avisos com hora marcada (ex.: «às 7h», «todos os dias às 9h») tocam sempre.': 'Reminders set for a specific time (e.g. “at 7”, “every day at 9”) always ring.', 'Com o ecrã bloqueado, mostrar o aviso por cima (como um despertador), para poderes responder por voz': 'When the screen is locked, show the reminder on top (like an alarm clock) so you can reply by voice', 'Responder por voz com o ecrã bloqueado': 'Reply by voice with the screen locked', 'Responder por voz quando estás noutra app': 'Reply by voice while in another app', 'Testar com ecrã desligado': 'Test with screen off',
    'Língua': 'Language', 'Automática (a do telemóvel)': 'Automatic (phone language)', 'Contacto:': 'Contact:', 'Segue-nos no Instagram': 'Follow us on Instagram', 'Apoiantes do Mamly': 'Mamly supporters', 'Este espaço pode ser teu': 'This space could be yours', 'Queres apoiar o projeto? Fala connosco.': 'Want to support the project? Get in touch.',
    // atributos
    'Impede o ecrã de desligar enquanto a página está aberta': 'Keeps the screen on while the page is open',
    'De 30 em 30 minutos das 13h às 17h avisa-me para pagar a conta da luz': 'Every 30 minutes from 1pm to 5pm remind me to pay the electricity bill',
    'Daqui a 20 minutos tirar a roupa da máquina': 'In 20 minutes take out the laundry', 'Amanhã às 9 ligar ao dentista': 'Tomorrow at 9 call the dentist',
    'Fechar e voltar à lista': 'Close and go back to the list', 'Ex.: às 15h ligar à mãe': 'E.g. at 3pm call mom', 'Escrever lembrete': 'Type a reminder',
    'Adicionar': 'Add', 'Escrever em vez de falar': 'Type instead of talking', 'Falar um lembrete': 'Speak a reminder',
    'Ouvir o que tenho para fazer': 'Hear what I have to do', 'opcional': 'optional', 'Marcar como feito': 'Mark as done',
  };
  function translateUI() {
    const UI = EN ? UI_EN : BR ? BR_TXT : null;
    if (!UI) return;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      const raw = n.nodeValue, key = raw.replace(/\s+/g, ' ').trim();
      if (key && UI[key]) n.nodeValue = raw.replace(raw.trim(), UI[key]);
    }
    document.querySelectorAll('[placeholder],[aria-label],[title],[data-example]').forEach(el => {
      ['placeholder', 'aria-label', 'title', 'data-example'].forEach(a => { const v = el.getAttribute(a); if (v && UI[v]) el.setAttribute(a, UI[v]); });
    });
  }
  translateUI();
  if (EN) { $('contactMail').href = 'mailto:hello@mamly.app'; $('contactMail').textContent = 'hello@mamly.app'; $('supportMail').href = 'mailto:hello@mamly.app?subject=Supporting%20Mamly'; }
  renderSupportWall();
  $('sLang').value = settings.lang || 'auto';
  $('sLang').addEventListener('change', () => {
    settings.lang = $('sLang').value; saveSettings();
    setTimeout(() => location.reload(), 150);   // a língua aplica-se ao recarregar
  });

  // ---------- arranque ----------
  if ('speechSynthesis' in window) {
    loadVoices();
    speechSynthesis.addEventListener ? speechSynthesis.addEventListener('voiceschanged', loadVoices) : (speechSynthesis.onvoiceschanged = loadVoices);
  }
  if (!CAN_LISTEN) {
    $('micLabel').textContent = L('Sem voz neste browser', 'No voice in this browser');
    setTyping(true);
    $('mic').disabled = true;
  }
  if (!NATIVE) {
    if (!('speechSynthesis' in window)) toast(L('Este browser não consegue falar. Usa o Chrome, o Edge ou o Safari.', "This browser can't speak. Use Chrome, Edge or Safari."));
    $('unlock').hidden = false;
    updateNotifButton();
  } else {
    applyNativeActions();
    syncCalendar();
    updateNativeNotice();
    checkNativeAlert();
    checkListenRequest();
  }

  const qs = new URLSearchParams(location.search);
  if (qs.get('action') && qs.get('id')) { handleExternalAction({ action: qs.get('action'), id: qs.get('id') }); history.replaceState(null, '', location.pathname); }

  // lembretes de dias anteriores já feitos: limpar automaticamente
  const cutoff = Date.now() - 2 * 864e5;
  reminders = reminders.filter(r => !(r.done && r.doneAt < cutoff));
  render();
  setInterval(tick, 1000);
  tick();
  syncNative();
  checkIncomingLink();

  // ---------- primeira abertura ----------
  let wStep = 1;
  function welcomeStep(n) {
    wStep = n;
    document.querySelectorAll('#welcomeDlg .w-step').forEach(el => { el.hidden = Number(el.dataset.step) !== n; });
    const steps = NATIVE ? 3 : 2;
    document.querySelectorAll('#welcomeDlg .w-dots i').forEach((d, i) => { d.hidden = i >= steps; d.classList.toggle('on', i === n - 1); });
    $('wNext2').textContent = NATIVE ? L('Seguinte', 'Next') : L('Começar', 'Start');
    if (n === 3) updateWelcomePerms();
  }
  function updateWelcomePerms() {
    if (!NATIVE || !$('welcomeDlg').open) return;
    let st = {};
    try { st = JSON.parse(NATIVE.status()); } catch (e) {}
    const ok = { notif: st.notifications, alarm: st.exact, battery: st.battery, mic: st.mic };
    $('wBatteryTxt').innerHTML = L('Para o Android não desligar o Mamly. ', 'So Android doesn’t shut Mamly down. ') + batterySteps(st.maker).join(' ');
    document.querySelectorAll('#welcomeDlg .w-perm').forEach(b => {
      const v = ok[b.dataset.perm];
      b.classList.toggle('ok', !!v);
      b.hidden = v === undefined;
    });
  }
  function finishWelcome() {
    settings.name = $('wName').value.trim() || settings.name;
    settings.onboarded = true;
    saveSettings();
    if ($('welcomeDlg').open) $('welcomeDlg').close();
    render();
    unlock();
    speak((settings.name ? L('Olá, ', 'Hi, ') + settings.name + '! ' : L('Olá! ', 'Hi! ')) + L('Estou pronta. Toca no microfone e diz-me o que tens de fazer.', "I'm ready. Tap the microphone and tell me what you need to do."));
  }
  $('welcomeDlg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('w-next')) {
      if (wStep === 1) { settings.name = $('wName').value.trim(); welcomeStep(2); }
      else if (wStep === 2) { if (NATIVE) welcomeStep(3); else finishWelcome(); }
    } else if (b.classList.contains('w-done')) finishWelcome();
    else if (b.dataset.perm && NATIVE) {
      const p = b.dataset.perm;
      if (p === 'notif') NATIVE.openNotificationSettings();
      else if (p === 'alarm') NATIVE.openAlarmSettings();
      else if (p === 'battery') { toast(batterySteps(batteryStatus().maker)[0].replace(/<[^>]+>/g, ''), null, 9000); setTimeout(() => NATIVE.openBatterySettings(), 2500); }
      else if (p === 'mic' && NATIVE.requestMic) NATIVE.requestMic();
    }
  });
  $('welcomeDlg').addEventListener('close', () => { if (!settings.onboarded) { settings.onboarded = true; saveSettings(); } });
  // aparece uma vez a quem ainda não a viu (também a quem já usava a app antes de haver introdução,
  // ou a quem o Android repôs os dados de uma cópia de segurança)
  if (!settings.onboarded && !location.hash.includes('r=')) {
    $('wName').value = settings.name || '';
    welcomeStep(1);
    $('welcomeDlg').showModal();
  }

  window.__lembretes = { shareLink, decodeShare, handleInput, get reminders() { return reminders; }, plan, message, confirmation, tick };
})();
