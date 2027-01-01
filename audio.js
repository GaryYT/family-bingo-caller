/**
 * Audio & Voice Engine for Family Bingo Caller
 * - Synthesizes crisp sound effects via Web Audio API (100% offline, no MP3s needed)
 * - Speaks numbers via Web Speech API (zh-HK Cantonese / en-US English)
 */
(function (global) {
  let audioCtx = null;
  let cachedVoices = [];

  function ensureAudioContext() {
    if (typeof window === "undefined") return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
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
    const exact = voices.find((v) => v.lang && v.lang.toLowerCase() === langPrefix.toLowerCase());
    if (exact) return exact;
    const base = langPrefix.split("-")[0].toLowerCase();
    return voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(base)) || null;
  }

  function playTone(freq, startOffset, duration, type = "sine", gainPeak = 0.16) {
    const ctx = ensureAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playDrawChime(enabled) {
    if (!enabled) return;
    playTone(587.33, 0, 0.11, "triangle", 0.18); // D5
    playTone(880.0, 0.08, 0.18, "sine", 0.18);    // A5
  }

  function playCelebrateFanfare(enabled) {
    if (!enabled) return;
    const notes = [
      { freq: 523.25, offset: 0, dur: 0.14 },    // C5
      { freq: 659.25, offset: 0.11, dur: 0.14 }, // E5
      { freq: 783.99, offset: 0.22, dur: 0.14 }, // G5
      { freq: 1046.5, offset: 0.34, dur: 0.42 }, // C6
    ];
    notes.forEach((n) => playTone(n.freq, n.offset, n.dur, "triangle", 0.2));
  }

  function speakNumber(letter, number, mode) {
    if (mode === "mute") return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    try {
      window.speechSynthesis.cancel();

      const speakOne = (text, lang, rate) => {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = lang;
        utter.rate = rate;
        utter.pitch = 1.02;
        const voice = pickVoice(lang);
        if (voice) utter.voice = voice;
        window.speechSynthesis.speak(utter);
      };

      if (mode === "yue") {
        speakOne(`${letter} ${number}，${number}號`, "zh-HK", 0.95);
      } else if (mode === "en") {
        speakOne(`${letter}, ${number}`, "en-US", 0.95);
      } else if (mode === "both") {
        speakOne(`${letter} ${number}，${number}號`, "zh-HK", 0.95);
        speakOne(`${letter}, ${number}`, "en-US", 0.95);
      }
    } catch {
      // Ignore speech synthesis errors on restricted browsers
    }
  }

  global.BingoAudio = {
    unlock: ensureAudioContext,
    playDrawChime,
    playCelebrateFanfare,
    speakNumber,
  };
})(typeof window !== "undefined" ? window : globalThis);
