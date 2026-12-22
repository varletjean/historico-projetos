// Efeitos sonoros do arcade, sintetizados com Web Audio (sem arquivos de áudio).
// O AudioContext só é criado após um gesto do usuário (política de autoplay dos navegadores).

export function createSound({ muted = false } = {}) {
  let ac = null;
  let master = null;
  let noiseBuf = null;
  let isMuted = muted;
  const last = {}; // limita repetição do mesmo efeito

  function unlock() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC();
      master = ac.createGain();
      master.gain.value = isMuted ? 0 : 0.5;
      master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
  }

  const ready = () => ac && ac.state === 'running' && !isMuted;

  // tom simples com envelope e glissando opcional
  function tone(freq, dur, { type = 'square', vol = 0.15, to = null, at = 0, attack = 0.005 } = {}) {
    const t0 = ac.currentTime + at;
    const o = ac.createOscillator();
    const gn = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    gn.gain.setValueAtTime(0.0001, t0);
    gn.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(gn).connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  // ruído filtrado (batidas, papéis, vidro, portas)
  function noise(dur, { freq = 1200, q = 1, kind = 'bandpass', vol = 0.2, at = 0, to = null } = {}) {
    const t0 = ac.currentTime + at;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ac.createBiquadFilter();
    f.type = kind;
    f.frequency.setValueAtTime(freq, t0);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    f.Q.value = q;
    const gn = ac.createGain();
    gn.gain.setValueAtTime(vol, t0);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(gn).connect(master);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.02);
  }

  const FX = {
    select: () => { tone(660, 0.06, { vol: 0.08 }); tone(990, 0.08, { vol: 0.08, at: 0.06 }); },
    horn: () => {
      for (const at of [0, 0.22]) {
        tone(440, 0.16, { type: 'sawtooth', vol: 0.07, at });
        tone(554, 0.16, { type: 'sawtooth', vol: 0.06, at });
      }
    },
    engine: () => { tone(70, 0.5, { type: 'sawtooth', vol: 0.06, to: 140 }); noise(0.4, { freq: 300, vol: 0.05 }); },
    carDoor: () => { noise(0.08, { freq: 500, kind: 'lowpass', vol: 0.35 }); tone(90, 0.08, { type: 'sine', vol: 0.2 }); },
    door: () => noise(0.35, { freq: 2500, to: 800, q: 2, vol: 0.06 }),
    whoosh: () => noise(0.45, { freq: 400, to: 2400, q: 1.5, vol: 0.05 }),
    step: () => noise(0.03, { freq: 1800, q: 3, vol: 0.05 }),
    clop: () => { tone(900 + Math.random() * 200, 0.04, { type: 'triangle', vol: 0.12 }); noise(0.03, { freq: 2500, q: 4, vol: 0.06 }); },
    neigh: () => {
      tone(700, 0.5, { type: 'sawtooth', vol: 0.05, to: 1100 });
      tone(1000, 0.35, { type: 'square', vol: 0.03, to: 600, at: 0.25 });
    },
    boing: () => tone(180, 0.22, { type: 'sine', vol: 0.18, to: 620 }),
    stomp: () => { tone(60, 0.18, { type: 'sine', vol: 0.35, to: 35 }); noise(0.1, { freq: 200, kind: 'lowpass', vol: 0.2 }); },
    roar: () => {
      tone(160, 0.7, { type: 'sawtooth', vol: 0.12, to: 70, attack: 0.05 });
      noise(0.7, { freq: 600, to: 200, q: 0.8, vol: 0.15 });
      for (let i = 0; i < 4; i++) tone(90, 0.08, { type: 'sine', vol: 0.3, at: 0.75 + i * 0.13 }); // bate no peito
    },
    grip: () => noise(0.05, { freq: 900, q: 2, vol: 0.06 }),
    crash: () => {
      noise(0.5, { freq: 5000, kind: 'highpass', vol: 0.25 });
      for (let i = 0; i < 6; i++) tone(2500 + Math.random() * 3000, 0.12, { type: 'triangle', vol: 0.05, at: Math.random() * 0.25 });
    },
    papers: () => { for (let i = 0; i < 5; i++) noise(0.12, { freq: 3000 + Math.random() * 2000, q: 2, vol: 0.05, at: i * 0.07 }); },
    pof: () => { noise(0.15, { freq: 700, q: 1, vol: 0.3 }); tone(220, 0.12, { type: 'square', vol: 0.08, to: 110 }); },
    elevMove: () => tone(110, 0.25, { type: 'triangle', vol: 0.05, to: 160 }),
    ding: () => { tone(1318, 0.5, { type: 'sine', vol: 0.12 }); tone(1046, 0.7, { type: 'sine', vol: 0.12, at: 0.18 }); },
    open: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.12, { type: 'square', vol: 0.06, at: i * 0.06 })); },
    deny: () => tone(200, 0.15, { type: 'square', vol: 0.06, to: 150 }),
  };
  const MIN_GAP = { step: 0.12, clop: 0.06, boing: 0.15, stomp: 0.15, grip: 0.12, elevMove: 0.3, papers: 0.3 };

  return {
    unlock,
    play(name) {
      if (!ready() || !FX[name]) return;
      const now = ac.currentTime;
      if (last[name] != null && now - last[name] < (MIN_GAP[name] || 0.03)) return;
      last[name] = now;
      try {
        FX[name]();
      } catch {
        /* ignora falhas pontuais de áudio */
      }
    },
    setMuted(v) {
      isMuted = v;
      if (master) master.gain.setTargetAtTime(v ? 0 : 0.5, ac.currentTime, 0.02);
    },
    get muted() {
      return isMuted;
    },
    dispose() {
      ac?.close();
      ac = null;
    },
  };
}
