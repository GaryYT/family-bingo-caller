/**
 * Christmas Audio, SFX, Music Box & Voice Engine for Family Bingo Caller
 * - iPadOS/iOS Safari compatible audio unlock (silent buffer + resume)
 * - Fixed iOS speechSynthesis (avoids cancel() dropping the next utterance)
 * - Built-in offline Christmas Music Box (Jingle Bells, We Wish You a Merry Christmas, Deck the Halls)
 */
(function (global) {
  let audioCtx = null;
  let cachedVoices = [];
  let unlocked = false;

  // Music Box State
  let musicPlaying = false;
  let musicTimer = null;
  let currentSongIndex = 0;
  let noteStep = 0;

  // Note frequencies (Hz)
  const N = {
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.00, A4: 440.00, Bb4: 466.16, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, A5: 880.00, B5: 987.77,
    C6: 1046.50,
    R: 0
  };

  // [freq, beats]
  const SONGS = [
    {
      name: "Jingle Bells",
      tempoMs: 220,
      notes: [
        [N.E5, 1], [N.E5, 1], [N.E5, 2],
        [N.E5, 1], [N.E5, 1], [N.E5, 2],
        [N.E5, 1], [N.G5, 1], [N.C5, 1.5], [N.D5, 0.5], [N.E5, 4],
        [N.F5, 1], [N.F5, 1], [N.F5, 1.5], [N.F5, 0.5],
        [N.F5, 1], [N.E5, 1], [N.E5, 1], [N.E5, 0.5], [N.E5, 0.5],
        [N.E5, 1], [N.D5, 1], [N.D5, 1], [N.E5, 1], [N.D5, 2], [N.G5, 2],
        [N.E5, 1], [N.E5, 1], [N.E5, 2],
        [N.E5, 1], [N.E5, 1], [N.E5, 2],
        [N.E5, 1], [N.G5, 1], [N.C5, 1.5], [N.D5, 0.5], [N.E5, 4],
        [N.F5, 1], [N.F5, 1], [N.F5, 1.5], [N.F5, 0.5],
        [N.F5, 1], [N.E5, 1], [N.E5, 1], [N.E5, 0.5], [N.E5, 0.5],
        [N.G5, 1], [N.G5, 1], [N.F5, 1], [N.D5, 1], [N.C5, 4],
      ]
    },
    {
      name: "We Wish You a Merry Christmas",
      tempoMs: 240,
      notes: [
        [N.D4, 1], [N.G4, 1], [N.G4, 0.5], [N.A4, 0.5], [N.G4, 0.5], [N.Fs4, 0.5],
        [N.E4, 1], [N.E4, 1], [N.E4, 1],
        [N.A4, 1], [N.A4, 0.5], [N.B4, 0.5], [N.A4, 0.5], [N.G4, 0.5],
        [N.Fs4, 1], [N.D4, 1], [N.D4, 1],
        [N.B4, 1], [N.B4, 0.5], [N.C5, 0.5], [N.B4, 0.5], [N.A4, 0.5],
        [N.G4, 1], [N.E4, 1], [N.D4, 0.5], [N.D4, 0.5],
        [N.E4, 1], [N.A4, 1], [N.Fs4, 1], [N.G4, 3],
      ]
    },
    {
      name: "Deck the Halls",
      tempoMs: 210,
      notes: [
        [N.G5, 1.5], [N.F5, 0.5], [N.E5, 1], [N.D5, 1],
        [N.C5, 1], [N.D5, 1], [N.E5, 1], [N.C5, 1],
        [N.D5, 0.5], [N.E5, 0.5], [N.F5, 0.5], [N.D5, 0.5], [N.E5, 1.5], [N.D5, 0.5],
        [N.C5, 1], [N.B4, 1], [N.C5, 2],
        [N.G5, 1.5], [N.F5, 0.5], [N.E5, 1], [N.D5, 1],
        [N.C5, 1], [N.D5, 1], [N.E5, 1], [N.C5, 1],
        [N.D5, 0.5], [N.E5, 0.5], [N.F5, 0.5], [N.D5, 0.5], [N.E5, 1.5], [N.D5, 0.5],
        [N.C5, 1], [N.B4, 1], [N.C5, 2],
      ]
    }
  ];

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

  function unlock() {
    const ctx = ensureAudioContext();
    if (ctx && !unlocked) {
      try {
        // Play 1-sample silent buffer to unlock iOS/iPadOS Web Audio
        const buf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
        unlocked = true;
      } catch {
        // Ignore
      }
    }

    // Unlock iOS speechSynthesis on user gesture
    if (typeof window !== "undefined" && "speechSynthesis" in window && !unlocked) {
      try {
        const u = new SpeechSynthesisUtterance("");
        u.volume = 0;
        window.speechSynthesis.speak(u);
      } catch {
        // Ignore
      }
    }
    return ctx;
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
    const exact = voices.find((v) => v.lang && v.lang.toLowerCase() === lower);
    if (exact) return exact;
    const base = lower.split("-")[0];
    return voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(base)) || null;
  }

  function playTone(freq, startOffset, duration, type = "sine", gainPeak = 0.2) {
    if (!freq) return;
    const ctx = ensureAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  // Christmas sleigh bell sparkle on draw
  function playDrawChime(enabled) {
    if (!enabled) return;
    unlock();
    playTone(1046.5, 0, 0.12, "triangle", 0.22);    // C6
    playTone(1318.5, 0.06, 0.15, "sine", 0.20);     // E6
    playTone(1567.98, 0.12, 0.22, "sine", 0.18);    // G6
  }

  // Joyful Christmas Fanfare on Bingo confirmation
  function playCelebrateFanfare(enabled) {
    if (!enabled) return;
    unlock();
    const notes = [
      { freq: N.D5, offset: 0, dur: 0.14 },
      { freq: N.G5, offset: 0.12, dur: 0.14 },
      { freq: N.G5, offset: 0.24, dur: 0.10 },
      { freq: N.A5, offset: 0.32, dur: 0.10 },
      { freq: N.G5, offset: 0.40, dur: 0.10 },
      { freq: N.Fs5, offset: 0.48, dur: 0.12 },
      { freq: N.E5, offset: 0.60, dur: 0.22 },
      { freq: N.G5, offset: 0.78, dur: 0.45 },
    ];
    notes.forEach((n) => playTone(n.freq, n.offset, n.dur, "triangle", 0.24));
  }

  function speakNumber(letter, number, mode) {
    if (mode === "mute") return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    try {
      const synth = window.speechSynthesis;
      if (synth.speaking || synth.pending) {
        synth.cancel();
      }

      const speakQueue = () => {
        const speakOne = (text, lang, rate) => {
          const utter = new SpeechSynthesisUtterance(text);
          utter.lang = lang;
          utter.rate = rate;
          utter.pitch = 1.02;
          utter.volume = 1.0;
          const voice = pickVoice(lang);
          if (voice) utter.voice = voice;
          synth.speak(utter);
        };

        if (mode === "yue") {
          speakOne(`${letter} ${number}，${number}號`, "zh-HK", 0.94);
        } else if (mode === "en") {
          speakOne(`${letter}, ${number}`, "en-US", 0.94);
        } else if (mode === "both") {
          speakOne(`${letter} ${number}，${number}號`, "zh-HK", 0.94);
          speakOne(`${letter}, ${number}`, "en-US", 0.94);
        }
      };

      // Small delay avoids iOS Safari cancel() dropping the newly queued utterance
      setTimeout(speakQueue, 45);
    } catch {
      // Ignore speech synthesis errors
    }
  }

  // Christmas Background Music Box
  function scheduleNextMusicNote() {
    if (!musicPlaying) return;
    const song = SONGS[currentSongIndex % SONGS.length];
    if (noteStep >= song.notes.length) {
      noteStep = 0;
      currentSongIndex = (currentSongIndex + 1) % SONGS.length;
    }

    const activeSong = SONGS[currentSongIndex % SONGS.length];
    const [freq, beats] = activeSong.notes[noteStep];
    const durSec = (beats * activeSong.tempoMs) / 1000;

    if (freq > 0) {
      // Warm music-box bell + soft lower octave harmony
      playTone(freq, 0, Math.min(durSec * 0.95, 0.55), "sine", 0.08);
      playTone(freq * 0.5, 0, Math.min(durSec * 0.85, 0.45), "triangle", 0.035);
    }

    noteStep++;
    musicTimer = setTimeout(scheduleNextMusicNote, beats * activeSong.tempoMs);
  }

  function startMusic(songIdx) {
    unlock();
    stopMusic();
    if (typeof songIdx === "number" && songIdx >= 0) {
      currentSongIndex = songIdx % SONGS.length;
    }
    noteStep = 0;
    musicPlaying = true;
    scheduleNextMusicNote();
  }

  function stopMusic() {
    musicPlaying = false;
    if (musicTimer) {
      clearTimeout(musicTimer);
      musicTimer = null;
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
    SONGS: SONGS.map((s) => s.name),
  };
})(typeof window !== "undefined" ? window : globalThis);
