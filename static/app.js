/* Kisan Saathi demo app. All audio goes through window.audioManager. */
'use strict';

const CONFIG = window.KS_CONFIG;
const ENABLED = CONFIG.ENABLED_LANGS;
const SPEECH = CONFIG.SPEECH_LANGS;
let lang = localStorage.getItem('ks_lang') || CONFIG.DEFAULT_LANG;
if (!ENABLED.includes(lang)) lang = CONFIG.DEFAULT_LANG;

const STRINGS = {
  kn: {
    start: 'ಮಾತನಾಡಲು ಒತ್ತಿ', ready: 'ಸಿದ್ಧ', listening: 'ಕೇಳುತ್ತಿದ್ದೇನೆ',
    thinking: 'ಯೋಚಿಸುತ್ತಿದ್ದೇನೆ', speaking: 'ಹೇಳುತ್ತಿದ್ದೇನೆ',
    hint: 'ಮೈಕ್ ಒತ್ತಿ ಕೇಳಿ, ಅಥವಾ ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ',
    demoInfo: 'ಡೆಮೋ ಮೋಡ್. ಬೆಲೆಗಳು ಮಾದರಿ ಡೇಟಾ. ಯಾವುದೇ API ಕೀ ಅಗತ್ಯವಿಲ್ಲ.',
    exPrice: 'ಕೋಲಾರ ಟೊಮೆಟೊ ಬೆಲೆ?', exInsurance: 'ಬೆಳೆ ವಿಮೆ?',
    exPayment: 'ವ್ಯಾಪಾರಿ ಹಣ ಕೊಡಲಿಲ್ಲ', exWait: 'ಇಂದು ಮಾರಬೇಕೇ?',
    outOfScope: 'ಈಗ ನಾನು ಕೋಲಾರ ಹತ್ತಿರದ ಟೊಮೆಟೊ ಬೆಲೆಯಲ್ಲಿ ಮಾತ್ರ ಸಹಾಯ ಮಾಡುತ್ತೇನೆ.',
    tryAgain: 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ', typeIt: 'ಟೈಪ್ ಮಾಡಿ',
    confirmText: 'ಕೋಲಾರ ಹತ್ತಿರದ ಟೊಮೆಟೊ ಬೆಲೆಯನ್ನು ಕೇಳುತ್ತಿದ್ದೀರಾ?',
    yes: 'ಹೌದು', no: 'ಇಲ್ಲ',
    sell: 'ಇಂದೇ ಮಾರಿ', wait: '2 ದಿನ ಕಾಯಿರಿ', go: '{mandi} ಗೆ ಹೋಗಿ',
    reasonSell: 'ಬೆಲೆ ಸ್ಥಿರ. ಇಂದೇ ಮಾರಬಹುದು.',
    reasonFalling: 'ಬೆಲೆ ಇಳಿಯುತ್ತಿದೆ. ಇಂದೇ ಮಾರುವುದು ಸುರಕ್ಷಿತ.',
    reasonWait: 'ಬೆಲೆ ಏರುತ್ತಿದೆ. ಎರಡು ದಿನ ಕಾಯಿರಿ.',
    reasonGo: '{mandi} ನಲ್ಲಿ ಹೆಚ್ಚು ಬೆಲೆ. ಅಲ್ಲಿಗೆ ಹೋಗಿ.',
    perQuintal: 'ಪ್ರತಿ ಕ್ವಿಂಟಲ್‍ಗೆ',
    sample: 'ಮಾದರಿ ಡೇಟಾ', replay: 'ಮತ್ತೆ ಕೇಳಿ', stop: 'ನಿಲ್ಲಿಸಿ', newQuestion: 'ಹೊಸ ಪ್ರಶ್ನೆ',
    helpline: 'ಕಿಸಾನ್ ಕಾಲ್ ಸೆಂಟರ್', verify: 'ಅಧಿಕೃತ ತಾಣದಲ್ಲಿ ಪರಿಶೀಲಿಸಿ',
    disclaimer: 'ಇದು ಮಾಹಿತಿ, ಕಾನೂನು ಸಲಹೆ ಅಲ್ಲ. ಸ್ಥಳೀಯ ಕೃಷಿ ಕಚೇರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.',
    noVoice: 'ಈ ಸಾಧನದಲ್ಲಿ ಧ್ವನಿ ಲಭ್ಯವಿಲ್ಲ',
  },
  en: {
    start: 'Tap to start', ready: 'Ready', listening: 'Listening',
    thinking: 'Thinking', speaking: 'Speaking',
    hint: 'Press the mic and speak, or type below',
    demoInfo: 'Demo mode. Prices are sample data. No API key is needed.',
    exPrice: 'Kolar tomato price?', exInsurance: 'Crop insurance?',
    exPayment: 'Trader did not pay me', exWait: 'Should I sell today or wait?',
    outOfScope: 'For now I help with tomato prices near Kolar.',
    tryAgain: 'Try again', typeIt: 'Type',
    confirmText: 'Do you want tomato prices near Kolar?',
    yes: 'Yes', no: 'No',
    sell: 'SELL TODAY', wait: 'WAIT 2 DAYS', go: 'GO TO {mandi}',
    reasonSell: 'Prices are steady. Selling today is fine.',
    reasonFalling: 'Prices are falling. Selling today is safer.',
    reasonWait: 'Prices are rising. Wait two days.',
    reasonGo: 'Higher price at {mandi}. Go there today.',
    perQuintal: 'per quintal',
    sample: 'Sample data', replay: 'Replay', stop: 'Stop', newQuestion: 'New question',
    helpline: 'Kisan Call Centre', verify: 'verify on the official site',
    disclaimer: 'This is information, not legal advice. Contact your local agriculture office.',
    noVoice: 'Voice not available on this device',
  },
  // code kept, chips hidden for the demo
  te: { start: 'Start', ready: 'Ready', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking', hint: 'Speak or type' },
  hi: { start: 'Start', ready: 'Ready', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking', hint: 'Speak or type' },
  mr: { start: 'Start', ready: 'Ready', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking', hint: 'Speak or type' },
};

const $ = (id) => document.getElementById(id);
const s = (key, vars) => {
  let out = (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.en[key] || key;
  if (vars) Object.keys(vars).forEach(k => { out = out.split('{' + k + '}').join(String(vars[k])); });
  return out;
};
const post = async (url, body) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
};
const rupees = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');

let started = false, startedOnce = false;
let recognition = null, listening = false, pendingListen = false;
let failures = 0, lastAudio = null, scopeMandis = ['Kolar'];
let startedChat = false;

function setMicState(state) {
  const btn = $('micBtn'), label = $('micState');
  btn.className = 'mic ' + state;
  label.className = 'mic-state ' + state;
  label.textContent = s(state);
  $('micIcon').textContent = state === 'listening' ? '🎙️' : state === 'thinking' ? '⏳'
    : state === 'speaking' ? '🔊' : '🎤';
}
function showVoiceNote(show) { $('voiceNote').hidden = !show; $('voiceNote').textContent = s('noVoice'); }
function speak(data) {
  if (!data || !data.spoken_text) return;
  lastAudio = { audio_url: data.audio_url, spoken_text: data.spoken_text, lang };
  if (!data.audio_url && (!('speechSynthesis' in window) || !(window.speechSynthesis.getVoices() || []).length)) {
    showVoiceNote(true);
  }
  window.audioManager.play(lastAudio);
}
async function getPhrase(id) {
  try {
    const r = await fetch('/api/voice/' + id + '?lang=' + lang);
    if (!r.ok) throw new Error('voice');
    return r.json();
  } catch (e) { return { spoken_text: s(id === 'out_of_scope' ? 'outOfScope' : 'tryAgain'), audio_url: null }; }
}

function stopRecognition() {
  listening = false;
  if (recognition) { try { recognition.onresult = null; recognition.onerror = null; recognition.onend = null; recognition.stop(); } catch (e) {} recognition = null; }
}
function startRecognition() {
  window.audioManager.stop();
  if (window.audioManager.playing) { pendingListen = true; return; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { showTypeFailure(); return; }
  stopRecognition();
  recognition = new SR();
  recognition.lang = SPEECH[lang] || 'en-IN';
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.maxAlternatives = 3;
  recognition.onstart = () => { listening = true; setMicState('listening'); };
  recognition.onresult = (event) => {
    let text = '';
    for (let i = 0; i < event.results.length; i++) {
      const r = event.results[i];
      if (r && r[0]) text = r[0].transcript || text;
      if (r && r.isFinal) break;
    }
    if (text) $('hint').textContent = text;
    if (event.results[event.results.length - 1] && event.results[event.results.length - 1].isFinal) {
      const chosen = (text || '').trim();
      stopRecognition();
      if (chosen) ask(chosen); else voiceError('not_heard');
    }
  };
  recognition.onerror = (e) => { stopRecognition(); voiceError(e && e.error); };
  recognition.onend = () => { if (listening) setMicState('ready'); listening = false; };
  try { recognition.start(); } catch (e) { voiceError('audio-capture'); }
}
function showTypeFailure() {
  $('failureText').textContent = s('noVoice');
  $('failureBtn').textContent = s('typeIt');
  $('failureBtn').onclick = () => { $('failureBox').hidden = true; $('typeInput').focus(); };
  $('failureBox').hidden = false;
}
async function voiceError(code) {
  const map = { 'no-speech': 'not_heard', 'audio-capture': 'audio_capture',
    'not-allowed': 'mic_blocked', 'service-not-allowed': 'mic_blocked',
    network: 'network', 'language-not-supported': 'language_not_supported' };
  const id = map[code] || 'not_heard';
  failures += 1;
  const data = await getPhrase(id);
  $('failureText').textContent = data.spoken_text;
  const isType = id === 'mic_blocked' || id === 'language_not_supported';
  $('failureBtn').textContent = isType ? s('typeIt') : s('tryAgain');
  $('failureBtn').onclick = async () => {
    $('failureBox').hidden = true;
    if (isType) $('typeInput').focus();
    else if (failures >= 2) $('typeInput').focus();
    else startRecognition();
  };
  $('failureBox').hidden = false;
  speak(data);
  if (failures >= 2) $('typeInput').focus();
}

function clearAnswer() {
  $('answerCard').hidden = true; $('textCard').hidden = true; $('failureBox').hidden = true;
}
function newQuestion() {
  window.audioManager.stop(); stopRecognition(); clearAnswer();
  $('hint').textContent = s('hint'); setMicState('ready'); $('typeInput').value = ''; $('typeInput').focus();
}
function applyLang(next) {
  window.audioManager.stop(); stopRecognition();
  lang = next; localStorage.setItem('ks_lang', next);
  document.documentElement.lang = next;
  document.querySelectorAll('#langChips .chip').forEach(c => c.classList.toggle('active', c.dataset.lang === next));
  $('startBtn').textContent = s('start');
  $('hint').textContent = s('hint');
  $('infoText').textContent = s('demoInfo');
  $('textDisclaimer').textContent = s('disclaimer');
  $('replayBtn').textContent = s('replay'); $('stopBtn').textContent = s('stop'); $('newBtn').textContent = s('newQuestion');
  $('confirmText').textContent = s('confirmText'); $('confirmYes').textContent = s('yes'); $('confirmNo').textContent = s('no');
  renderExamples();
  setMicState('ready');
}
function renderExamples() {
  const box = $('examples'); box.innerHTML = '';
  const items = [['exPrice', 'Kolar tomato price?'], ['exInsurance', 'Crop insurance'],
                 ['exPayment', 'Trader did not pay me'], ['exWait', 'Should I sell today or wait?']];
  for (const [key, text] of items) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'example';
    b.textContent = s(key); b.addEventListener('click', () => { window.audioManager.stop(); $('typeInput').value = text; ask(text); });
    box.appendChild(b);
  }
}

function reasonFor(rec) {
  if (rec.action === 'GO_TO') return s('reasonGo', { mandi: rec.mandi });
  if (rec.action === 'WAIT') return s('reasonWait');
  if (rec.trend === 'falling') return s('reasonFalling');
  return s('reasonSell');
}
function verdictFor(rec) {
  if (rec.action === 'GO_TO') return s('go', { mandi: rec.mandi });
  if (rec.action === 'WAIT') return s('wait');
  return s('sell');
}
function chart(series) {
  const pts = (series || []).filter(p => Number.isFinite(Number(p.price)));
  if (!pts.length) return '';
  const W = 760, H = 200, pad = 34;
  const vals = pts.map(p => Number(p.price));
  const min = Math.min(...vals), max = Math.max(...vals), span = (max - min) || 1;
  const x = i => pad + i * (W - pad * 2) / Math.max(1, pts.length - 1);
  const y = v => H - pad - (v - min) / span * (H - pad * 2);
  let d = '', dots = '', labels = '';
  pts.forEach((p, i) => {
    d += (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(Number(p.price)).toFixed(1) + ' ';
    dots += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(Number(p.price)).toFixed(1) + '" r="4" fill="#177a3e"/>';
    labels += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 8) + '" font-size="12" text-anchor="middle" fill="#536158">'
      + String(p.date || '').slice(8) + '</text>';
  });
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="7 day price chart">'
    + '<line x1="' + pad + '" y1="' + (H - pad) + '" x2="' + (W - pad) + '" y2="' + (H - pad) + '" stroke="#d4ddd5"/>'
    + '<text x="4" y="' + (pad + 4) + '" font-size="12" fill="#536158">' + Math.round(max) + '</text>'
    + '<text x="4" y="' + (H - pad) + '" font-size="12" fill="#536158">' + Math.round(min) + '</text>'
    + '<path d="' + d.trim() + '" fill="none" stroke="#177a3e" stroke-width="4"/>' + dots + labels + '</svg>';
}
function renderResult(rec) {
  clearAnswer();
  const v = $('verdict');
  v.textContent = verdictFor(rec);
  v.className = 'verdict ' + (rec.action === 'GO_TO' ? 'go' : rec.action === 'WAIT' ? 'wait' : 'sell');
  $('priceLine').textContent = rupees(rec.today) + ' ' + s('perQuintal');
  $('reasonLine').textContent = reasonFor(rec);
  $('chart').innerHTML = chart(rec.series);
  const rows = $('mandiRows'); rows.innerHTML = '';
  for (const m of (rec.top3 || [])) {
    const row = document.createElement('div'); row.className = 'mandi-row' + (m.mandi === rec.mandi ? ' best' : '');
    const name = document.createElement('span'); name.textContent = m.mandi;
    const price = document.createElement('span'); price.textContent = rupees(m.today);
    row.appendChild(name); row.appendChild(price); rows.appendChild(row);
  }
  const date = String(rec.data_date || '').split('-').reverse().map((p, i) => i === 1 ? ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(p)-1] : p).join(' ');
  $('sourceLine').textContent = s('sample') + ', ' + date;
  $('answerCard').hidden = false;
  speak(rec);
}
function renderText(ans) {
  clearAnswer();
  $('textTitle').textContent = ans.title || '';
  $('textBody').textContent = (ans.sentences || []).join(' ');
  $('textSource').textContent = [ans.source_name, ans.last_checked, ans.verify_note].filter(Boolean).join(' · ');
  $('textHelpline').textContent = s('helpline') + ' 1800-180-1551';
  $('textDisclaimer').textContent = s('disclaimer');
  $('textCard').hidden = false;
  speak(ans);
}
function inScope(parsed) {
  const crop = parsed.crop;
  const place = parsed.place;
  const district = parsed.district;
  const badCrop = crop && crop !== 'tomato';
  const badPlace = (district && district !== 'Kolar') || (place && !scopeMandis.includes(place));
  return !badCrop && !badPlace;
}
async function ask(text) {
  window.audioManager.stop(); stopRecognition(); clearAnswer(); setMicState('thinking');
  const clean = String(text || '').trim();
  if (!clean) { voiceError('not_heard'); return; }
  try {
    const parsed = await post('/api/parse', { text: clean, lang_hint: lang, confidence: 1 });
    if (ENABLED.includes(parsed.lang) && parsed.lang !== lang) applyLang(parsed.lang);
    const isInfo = parsed.intent === 'scheme' || parsed.intent === 'payment_problem';
    if (!isInfo && !inScope(parsed)) {
      $('hint').textContent = s('outOfScope');
      speak(await getPhrase('out_of_scope')); setMicState('ready'); return;
    }
    if (isInfo) {
      const ans = await post('/api/knowledge', { query: clean, lang });
      renderText(ans); setMicState('ready'); return;
    }
    const needsConfirm = CONFIG.ALWAYS_CONFIRM || (parsed.intent !== 'sell_or_wait' && (!parsed.crop || !parsed.place));
    if (needsConfirm) { $('confirmBox').hidden = false; setMicState('ready'); return; }
    $('confirmBox').hidden = true;
    const rec = await post('/api/recommend', {
      crop: 'tomato', lang, place: 'Kolar', state: 'Karnataka', district: 'Kolar',
      can_store: true, transport_threshold: 150,
    });
    renderResult(rec); setMicState('ready');
  } catch (e) {
    voiceError('network');
  }
}

async function init() {
  try {
    const cfg = await fetch('/api/config').then(r => r.json());
    const st = cfg.states.find(x => x.name === 'Karnataka');
    const d = st && st.districts.find(x => x.name === 'Kolar');
    scopeMandis = d ? d.mandis : ['Kolar'];
  } catch (e) {}
  applyLang(lang);
  setMicState('ready');
  document.querySelectorAll('#langChips .chip').forEach(c => c.addEventListener('click', () => {
    if (ENABLED.includes(c.dataset.lang)) applyLang(c.dataset.lang);
  }));
  $('demoChip').addEventListener('click', () => {
    const pop = $('infoPop'); pop.hidden = !pop.hidden;
    $('demoChip').setAttribute('aria-expanded', String(!pop.hidden));
  });
  $('startBtn').addEventListener('click', async () => {
    started = true; startedOnce = true; $('startBtn').hidden = true; $('micBtn').disabled = false;
    setMicState('speaking'); speak(await getPhrase('greeting'));
  });
  $('micBtn').addEventListener('click', () => { if (started) startRecognition(); });
  $('typeForm').addEventListener('submit', (e) => {
    e.preventDefault(); const v = $('typeInput').value; $('typeInput').value = ''; ask(v);
  });
  $('confirmYes').addEventListener('click', () => { $('confirmBox').hidden = true; ask('Kolar tomato price?'); });
  $('confirmNo').addEventListener('click', () => { $('confirmBox').hidden = true; $('typeInput').focus(); });
  $('replayBtn').addEventListener('click', () => { if (lastAudio) { window.audioManager.stop(); speak(lastAudio); } });
  $('stopBtn').addEventListener('click', () => { window.audioManager.stop(); setMicState('ready'); });
  $('newBtn').addEventListener('click', newQuestion);
  window.audioManager.onstart = () => { stopRecognition(); setMicState('speaking'); };
  window.audioManager.onend = () => {
    if (pendingListen) { pendingListen = false; startRecognition(); return; }
    setMicState('ready');
  };
  window.audioManager.onRemoteStop = () => { stopRecognition(); setMicState('ready'); };
  window.addEventListener('pagehide', () => { window.audioManager.stop(); stopRecognition(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { window.audioManager.stop(); stopRecognition(); } });
}
document.addEventListener('DOMContentLoaded', init);
