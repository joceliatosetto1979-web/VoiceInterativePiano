// ==========================================
// CONFIGURAÇÕES GERAIS E VARIÁVEIS
// ==========================================
let audioCtx;
let currentOctave = 2; // Padrão: C2 - B3
let recognition;
let isListening = false;

const videoElement = document.getElementById('webcam');
const canvasElement = document.getElementById('output_canvas');
const canvasCtx = canvasElement.getContext('2d');
const alertBox = document.getElementById('alert-box');
const octaveDisplay = document.getElementById('octave-display');
const noteDisplay = document.getElementById('note-display');

// ==========================================
// 1. SINTETIZADOR DE ÁUDIO (COM SUSTAIN)
// ==========================================
function playSynthNote(noteIndex, octave) {
    if (!audioCtx) return;
    
    // Cálculo da frequência MIDI (Base C0 = MIDI 12)
    const midiNote = (octave + 1) * 12 + noteIndex;
    const frequency = 440 * Math.pow(2, (midiNote - 69) / 12);

    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();

    // Tipo de onda que lembra um piano elétrico
    oscillator.type = 'triangle'; 
    oscillator.frequency.value = frequency;

    // Envelope de Volume (Ataque rápido, decay suave - Efeito Sustain)
    gainNode.gain.setValueAtTime(0.6, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 2.5);

    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    oscillator.start();
    oscillator.stop(audioCtx.currentTime + 2.5);

    // Animação visual no teclado
    const key = document.getElementById(`key-${noteIndex}`);
    if (key) {
        const activeClass = key.classList.contains('black') ? 'active-black' : 'active-white';
        key.classList.add(activeClass);
        setTimeout(() => key.classList.remove(activeClass), 400);
    }
}

// ==========================================
// 2. VISÃO COMPUTACIONAL (MEDIAPIPE)
// ==========================================
function isHandOpen(landmarks) {
    let fingersUp = 0;
    // Verifica a ponta do dedo (y) em relação à junta do meio (y)
    if (landmarks[8].y < landmarks[6].y) fingersUp++;   // Indicador
    if (landmarks[12].y < landmarks[10].y) fingersUp++; // Médio
    if (landmarks[16].y < landmarks[14].y) fingersUp++; // Anelar
    if (landmarks[20].y < landmarks[18].y) fingersUp++; // Mindinho
    
    // Polegar usa o eixo X dependendo se é mão direita ou esquerda, mas Y serve de aproximação geral aqui
    return fingersUp >= 3; // 3 ou mais dedos esticados = mão aberta
}

function onResults(results) {
    canvasCtx.save();
    canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
    
    let openHands = 0;
    let closedHands = 0;

    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        for (const landmarks of results.multiHandLandmarks) {
            // Desenha o esqueleto das mãos na tela
            drawConnectors(canvasCtx, landmarks, HAND_CONNECTIONS, {color: '#2ed573', lineWidth: 2});
            drawLandmarks(canvasCtx, landmarks, {color: '#ff4757', lineWidth: 1, radius: 2});
            
            if (isHandOpen(landmarks)) openHands++;
            else closedHands++;
        }
    }

    // LÓGICA DE OITAVAS EXIGIDA
    let newOctave = currentOctave; // Mantém a atual se nenhuma regra bater perfeitamente
    
    if (openHands === 0 && closedHands === 2) {
        newOctave = 0; // C0-B1
    } else if (openHands === 0 && closedHands === 1) {
        newOctave = 1; // C1-B2
    } else if ((openHands === 0 && closedHands === 0) || (openHands === 1 && closedHands === 1)) {
        newOctave = 2; // C2-B3 (Padrão)
    } else if (openHands === 1 && closedHands === 0) {
        newOctave = 3; // C3-B4
    } else if (openHands === 2 && closedHands === 0) {
        newOctave = 4; // C4-B5
    }

    if (newOctave !== currentOctave) {
        currentOctave = newOctave;
        octaveDisplay.innerText = `C${currentOctave}-B${currentOctave+1}`;
    }
    
    canvasCtx.restore();
}

// Configuração otimizada para aparelhos de entrada (modelComplexity: 0)
const hands = new Hands({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
});
hands.setOptions({ 
    maxNumHands: 2, 
    modelComplexity: 0, // <- Extremamente importante para rodar liso em qualquer celular
    minDetectionConfidence: 0.5, 
    minTrackingConfidence: 0.5 
});
hands.onResults(onResults);

// ==========================================
// 3. RECONHECIMENTO DE VOZ (SPEECH-TO-TEXT)
// ==========================================
function startSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        alert("O seu navegador não suporta a API de voz. Use o Chrome ou Edge.");
        return;
    }

    recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = false;
    
    recognition.onresult = (event) => {
        const transcript = event.results[event.results.length - 1][0].transcript;
        processSpokenNote(transcript);
    };

    recognition.onend = () => { if (isListening) recognition.start(); };
    updateLanguage();
}

function updateLanguage() {
    if(recognition) {
        recognition.lang = document.getElementById('lang-select').value;
        if(isListening) recognition.stop(); // Reinicia sozinho pelo onend
    }
}

function triggerInvalidNote() {
    alertBox.style.display = 'block';
    setTimeout(() => { alertBox.style.display = 'none'; }, 2000);
}

function processSpokenNote(speech) {
    // Tratamento massivo da string falada
    let s = speech.toLowerCase().trim().replace(/\s+/g, '');
    s = s.replace(/[óòõô]/g, 'o').replace(/[áàãâ]/g, 'a').replace(/[éèê]/g, 'e').replace(/[íìî]/g, 'i');
    
    // Conversões comuns de fala
    s = s.replace(/sustenido/g, '#').replace(/sharp/g, '#');
    s = s.replace(/bemol/g, 'b').replace(/flat/g, 'b');
    s = s.replace(/um/g, '1').replace(/one/g, '1');
    s = s.replace(/dois/g, '2').replace(/two/g, '2');
    s = s.replace(/tres/g, '3').replace(/três/g, '3').replace(/three/g, '3');
    s = s.replace(/quatro/g, '4').replace(/four/g, '4');
    s = s.replace(/cinco/g, '5').replace(/five/g, '5');
    s = s.replace(/seis/g, '6').replace(/six/g, '6');
    s = s.replace(/sete/g, '7').replace(/seven/g, '7');

    // FILTRO RIGOROSO DE NOTAS INVÁLIDAS OU INEXISTENTES
    const notasInvalidas = ['dob', 'cb', '1b', 'fab', 'fb', '4b', 'si#', 'b#', '7#', 'mi#', 'e#', '3#'];
    if (notasInvalidas.some(invalida => s.includes(invalida))) {
        triggerInvalidNote();
        return;
    }

    const mode = document.getElementById('mode-select').value;
    let noteIndex = null;

    // Mapeamento exato de todas as frequências da oitava
    const dicionario = {
        'notas': {
            'do': 0, 'do#': 1, 'reb': 1, 're': 2, 're#': 3, 'mib': 3, 'mi': 4,
            'fa': 5, 'fa#': 6, 'solb': 6, 'sol': 7, 'sol#': 8, 'lab': 8,
            'la': 9, 'la#': 10, 'sib': 10, 'si': 11
        },
        'cifras': {
            'c': 0, 'c#': 1, 'db': 1, 'd': 2, 'd#': 3, 'eb': 3, 'e': 4,
            'f': 5, 'f#': 6, 'gb': 6, 'g': 7, 'g#': 8, 'ab': 8,
            'a': 9, 'a#': 10, 'bb': 10, 'b': 11
        },
        'numeros': {
            '1': 0, '1#': 1, '2b': 1, '2': 2, '2#': 3, '3b': 3, '3': 4,
            '4': 5, '4#': 6, '5b': 6, '5': 7, '5#': 8, '6b': 8,
            '6': 9, '6#': 10, '7b': 10, '7': 11
        }
    };

    noteIndex = dicionario[mode][s];

    if (noteIndex !== null && noteIndex !== undefined) {
        noteDisplay.innerText = speech.toUpperCase();
        playSynthNote(noteIndex, currentOctave);
    }
}

// ==========================================
// 4. INICIALIZAÇÃO
// ==========================================
document.getElementById('start-btn').addEventListener('click', async (e) => {
    const btn = e.target;
    btn.innerText = "Carregando Câmera e Mic...";

    // Ativa Áudio
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    // Redimensiona o canvas para bater com o vídeo
    canvasElement.width = 480;
    canvasElement.height = 360;

    // Ativa Câmera
    const camera = new Camera(videoElement, {
        onFrame: async () => { await hands.send({image: videoElement}); },
        width: 480, height: 360
    });
    camera.start();

    // Ativa Microfone
    startSpeechRecognition();
    isListening = true;
    recognition.start();

    btn.innerText = "Rodando! Fale uma nota.";
    btn.classList.add('active-btn');
});

// Atualiza o microfone se o usuário mudar a língua no meio do uso
document.getElementById('lang-select').addEventListener('change', updateLanguage);
      
