/**
 * Christmas Audio Engine (iPadOS Safari Media <audio> WAV Synthesizer + Synchronous Speech)
 * - Generates real 16-bit PCM WAV Blobs played via HTML5 <audio> so iPadOS plays sound
 *   reliably as Media audio (works even when Web Audio / Silent Mode blocks AudioContext).
 * - Calls speechSynthesis.speak() synchronously inside user tap so iOS Safari allows it.
 */
(function (global) {
  let cachedVoices = [];
  let musicAudio = null;
  let musicPlaying = false;
  let chimeUrl = null;
  let fanfareUrl = null;
  let musicUrl = null;

  const SAMPLE_RATE = 22050;

  const N = {
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.00, A4: 440.00, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, A5: 880.00, B5: 987.77,
    C6: 1046.50, E6: 1318.51, G6: 1567.98,
    R: 0
  };

  // Jingle Bells + We Wish You a Merry Christmas medley
  const MEDLEY_NOTES = [
    // Jingle Bells
    [N.E5, 0.22], [N.E5, 0.22], [N.E5, 0.44],
    [N.E5, 0.22], [N.E5, 0.22], [N.E5, 0.44],
    [N.E5, 0.22], [N.G5, 0.22], [N.C5, 0.33], [N.D5, 0.11], [N.E5, 0.80],
    [N.F5, 0.22], [N.F5, 0.22], [N.F5, 0.33], [N.F5, 0.11],
    [N.F5, 0.22], [N.E5, 0.22], [N.E5, 0.22], [N.E5, 0.11], [N.E5, 0.11],
    [N.E5, 0.22], [N.D5, 0.22], [N.D5, 0.22], [N.E5, 0.22], [N.D5, 0.44], [N.G5, 0.44],
    [N.E5, 0.22], [N.E5, 0.22], [N.E5, 0.44],
    [N.E5, 0.22], [N.E5, 0.22], [N.E5, 0.44],
    [N.E5, 0.22], [N.G5, 0.22], [N.C5, 0.33], [N.D5, 0.11], [N.E5, 0.80],
    [N.F5, 0.22], [N.F5, 0.22], [N.F5, 0.33], [N.F5, 0.11],
    [N.F5, 0.22], [N.E5, 0.22], [N.E5, 0.22], [N.E5, 0.11], [N.E5, 0.11],
    [N.G5, 0.22], [N.G5, 0.22], [N.F5, 0.22], [N.D5, 0.22], [N.C5, 0.88],
    [N.R, 0.30],
    // We Wish You a Merry Christmas
    [N.D5, 0.24], [N.G5, 0.24], [N.G5, 0.12], [N.A5, 0.12], [N.G5, 0.12], [N.Fs5, 0.12],
    [N.E5, 0.24], [N.E5, 0.24], [N.E5, 0.24],
    [N.A5, 0.24], [N.A5, 0.12], [N.B5, 0.12], [N.A5, 0.12], [N.G5, 0.12],
    [N.Fs5, 0.24], [N.D5, 0.24], [N.D5, 0.24],
    [N.B5, 0.24], [N.B5, 0.12], [N.C6, 0.12], [N.B5, 0.12], [N.A5, 0.12],
    [N.G5, 0.24], [N.E5, 0.24], [N.D5, 0.12], [N.D5, 0.12],
    [N.E5, 0.24], [N.A5, 0.24], [N.Fs5, 0.24], [N.G5, 0.80],
    [N.R, 0.40],
  ];

  function encodeWavFromSamples(samples) {
    const numSamples = samples.length;
    const buffer = new ArrayBuffer(44 + numSamples * 2);
    const view = new DataView(buffer);

    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + numSamples * 2, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, SAMPLE_RATE, true);
    view.setUint32(28, SAMPLE_RATE * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, numSamples * 2, true);

    for (let i = 0; i < numSamples; i++) {
      const clamped = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(44 + i * 2, clamped * 32767, true);
    }

    const blob = new Blob([buffer], { type: "audio/wav" });
    return URL.createObjectURL(blob);
  }

  function synthNotesToWavUrl(notes, volume = 0.28) {
    const totalSec = notes.reduce((sum, [, d]) => sum + d, 0);
    const totalSamples = Math.ceil(totalSec * SAMPLE_RATE);
    const samples = new Float32Array(totalSamples);

    let cursor = 0;
    for (const [freq, dur] of notes) {
      const count = Math.floor(dur * SAMPLE_RATE);
      if (freq > 0) {
        for (let i = 0; i < count; i++) {
          const t = i / SAMPLE_RATE;
          // Bell-like envelope + warm octave harmonic
          const attack = Math.min(1, t / 0.012);
          const decay = Math.exp(-t * 4.5);
          const env = attack * decay * volume;
          const wave =
            Math.sin(2 * Math.PI * freq * t) * 0.72 +
            Math.sin(2 * Math.PI * (freq * 0.5) * t) * 0.28;
          if (cursor + i < totalSamples) {
            samples[cursor + i] += wave * env;
          }
        }
      }
      cursor += count;
    }
    return encodeWavFromSamples(samples);
  }

  function ensureUrls() {
    if (typeof URL === "undefined" || typeof Blob === "undefined") return;
    if (!chimeUrl) {
      chimeUrl = synthNotesToWavUrl([
        [N.C6, 0.09],
        [N.E6, 0.09],
        [N.G6, 0.22],
      ], 0.35);
    }
    if (!fanfareUrl) {
      fanfareUrl = synthNotesToWavUrl([
        [N.D5, 0.14], [N.G5, 0.14], [N.G5, 0.10], [N.A5, 0.10],
        [N.G5, 0.10], [N.Fs5, 0.12], [N.E5, 0.20], [N.G5, 0.45],
      ], 0.4);
    }
    if (!musicUrl) {
      musicUrl = synthNotesToWavUrl(MEDLEY_NOTES, 0.25);
    }
  }

  function loadVoices() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
    cachedVoices = window.speechSynthesis.getVoices() || [];
    return cachedVoices;
  }

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  function pickVoice(langPrefix) {
    const voices = cachedVoices.length ? cachedVoices : loadVoices();
    const lower = langPrefix.toLowerCase();

    if (lower === "zh-hk") {
      // Strictly match Cantonese (zh-HK / yue / Hong Kong / Sinji) — NEVER fall back to zh-CN / zh-TW Mandarin
      const norm = (s) => (s || "").replace(/_/g, "-").toLowerCase();
      return (
        voices.find((v) => {
          const l = norm(v.lang);
          return l === "zh-hk" || l === "yue-hk" || l === "yue" || l === "zh-yue" || l.includes("-hk");
        }) ||
        voices.find((v) => {
          const n = (v.name || "").toLowerCase();
          return n.includes("sinji") || n.includes("sin-ji") || n.includes("cantonese") || n.includes("hong kong") || n.includes("廣東話") || n.includes("粵語");
        }) ||
        null
      );
    }

    const exact = voices.find((v) => v.lang && v.lang.replace(/_/g, "-").toLowerCase() === lower);
    if (exact) return exact;
    const base = lower.split("-")[0];
    return voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(base)) || null;
  }

  function unlock() {
    ensureUrls();
  }

  function playDrawChime(enabled) {
    if (!enabled || typeof Audio === "undefined") return;
    ensureUrls();
    try {
      const a = new Audio(chimeUrl);
      a.volume = 0.85;
      a.play().catch(() => {});
    } catch {}
  }

  function playCelebrateFanfare(enabled) {
    if (!enabled || typeof Audio === "undefined") return;
    ensureUrls();
    try {
      const a = new Audio(fanfareUrl);
      a.volume = 0.95;
      a.play().catch(() => {});
    } catch {}
  }

  function speakNumber(letter, number, mode) {
    if (mode === "mute") return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    try {
      const synth = window.speechSynthesis;
      if (synth.speaking) {
        synth.cancel();
      }

      const speakOne = (text, lang) => {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = lang;
        utter.rate = 0.95;
        utter.pitch = 1.02;
        utter.volume = 1.0;
        const voice = pickVoice(lang);
        if (voice) utter.voice = voice;
        synth.speak(utter);
      };

      // Synchronous call preserves iOS Safari user-gesture permission
      if (mode === "yue") {
        speakOne(`${letter} ${number}，${number}號`, "zh-HK");
      } else if (mode === "en") {
        speakOne(`${letter}, ${number}`, "en-US");
      } else if (mode === "both") {
        speakOne(`${letter} ${number}，${number}號`, "zh-HK");
        speakOne(`${letter}, ${number}`, "en-US");
      }
    } catch {
      // Ignore speech synthesis errors
    }
  }

  function startMusic() {
    if (typeof Audio === "undefined") return false;
    ensureUrls();
    if (!musicAudio) {
      musicAudio = new Audio(musicUrl);
      musicAudio.loop = true;
      musicAudio.volume = 0.45;
    }
    musicAudio.currentTime = 0;
    const p = musicAudio.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {});
    }
    musicPlaying = true;
    return true;
  }

  function stopMusic() {
    musicPlaying = false;
    if (musicAudio) {
      try {
        musicAudio.pause();
        musicAudio.currentTime = 0;
      } catch {}
    }
  }

  function isMusicPlaying() {
    return musicPlaying;
  }

  global.BingoAudio = {
    unlock,
    playDrawChime,
    playCelebrateFanfare,
    speakNumber,
    startMusic,
    stopMusic,
    isMusicPlaying,
  };
})(typeof window !== "undefined" ? window : globalThis);
