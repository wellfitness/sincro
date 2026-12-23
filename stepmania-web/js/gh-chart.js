// ============================================================================
//  GH-CHART — lectura de partituras .chart y reglas que dependen de ellas:
//  mapa de tempo, desfase, umbral y anotación de HOPO y elección del audio.
//  Lógica pura, sin DOM ni Web Audio. Reglas de HOPO según scan-chart.
// ============================================================================
(function () {
  const DEFAULT_RESOLUTION = 192;
  const DEFAULT_BPM = 120;
  const MAX_DELAY_MS = 60000;
  const AUDIO_RE = /\.(mp3|ogg|oga|wav|flac|m4a|aac|opus)$/i;

  function parseChart(text) {
    const sections = {};
    let currentSection = null;
    let currentBody = [];
    const lines = text.split(/\r?\n/);

    for (let raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith('[') && line.endsWith(']')) {
        if (currentSection) sections[currentSection] = currentBody;
        currentSection = line.slice(1, -1);
        currentBody = [];
        continue;
      }
      if (line === '{' || line === '}') continue;
      if (currentSection) currentBody.push(line);
    }
    if (currentSection) sections[currentSection] = currentBody;

    // Parse [Song]
    const meta = {};
    for (const line of (sections['Song'] || [])) {
      const m = line.match(/^([A-Za-z][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!m) continue;
      let key = m[1], val = m[2].trim();
      if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
      meta[key] = val;
    }

    // Parse [SyncTrack]: todos los tempos y el compás inicial
    const tempos = [];
    let timeSignature = 4;
    for (const line of (sections['SyncTrack'] || [])) {
      const m = line.match(/^(\d+)\s*=\s*(B|TS)\s+(\d+)/);
      if (!m) continue;
      if (m[2] === 'B') tempos.push({ tick: parseInt(m[1]), bpm: parseInt(m[3]) / 1000 });
      if (m[2] === 'TS' && parseInt(m[1]) === 0) timeSignature = parseInt(m[3]);
    }

    // Parse cada sección de notas: [ExpertSingle], [HardSingle], etc.
    // También soporta otras instrument modes (Bass, Drums) pero solo nos
    // interesan las Single (guitar lead).
    const charts = {};
    for (const sec of Object.keys(sections)) {
      if (!/^(Easy|Medium|Hard|Expert)Single$/.test(sec)) continue;
      const notesByTick = new Map(); // tick → { frets: Set, sustain }
      for (const line of sections[sec]) {
        const m = line.match(/^(\d+)\s*=\s*N\s+(\d+)\s+(\d+)/);
        if (!m) continue;
        const tick = parseInt(m[1]);
        const fret = parseInt(m[2]);
        const sustainTicks = parseInt(m[3]);
        // Frets 0-4 son trastes; 5 invierte la nota y 6 es tap; 7 es open note
        if (fret > 7) continue;
        if (!notesByTick.has(tick)) notesByTick.set(tick, { frets: new Set(), forceFlip: false, forceTap: false, sustain: 0 });
        const n = notesByTick.get(tick);
        if (fret === 5) n.forceFlip = true;
        else if (fret === 6) n.forceTap = true;
        else { n.frets.add(fret); n.sustain = Math.max(n.sustain, sustainTicks); }
      }
      // Convertir a array ordenado por tick
      const arr = [];
      for (const [tick, info] of notesByTick) {
        if (info.frets.size === 0) continue; // solo flags sin notas → ignorar
        arr.push({
          tick,
          frets: [...info.frets].sort((a, b) => a - b),
          sustain: info.sustain,
          forceFlip: info.forceFlip,
          forceTap: info.forceTap
        });
      }
      arr.sort((a, b) => a.tick - b.tick);

      // Frases Star Power: S 2 <startTick> <durationTicks>
      const spPhrases = [];
      for (const line of sections[sec]) {
        const s = line.match(/^(\d+)\s*=\s*S\s+2\s+(\d+)/);
        if (!s) continue;
        const startTick = parseInt(s[1]);
        const endTick = startTick + parseInt(s[2]);
        spPhrases.push({ startTick, endTick, noteCount: 0 });
      }
      // Precompute noteCount por frase (cuántas notas caen dentro) para
      // calcular cuánto SP aporta cada nota al completar la frase.
      for (const n of arr) {
        for (const p of spPhrases) {
          if (n.tick >= p.startTick && n.tick <= p.endTick) { p.noteCount++; break; }
        }
      }
      arr.spPhrases = spPhrases;
      charts[sec] = arr;
    }

    const resolution = parseInt(meta.Resolution) > 0 ? parseInt(meta.Resolution) : DEFAULT_RESOLUTION;
    const first = tempos.find(x => x.tick === 0);
    return { meta, bpm: first ? first.bpm : 120, tempos, resolution, offsetSec: parseFloat(meta.Offset) || 0, timeSignature, charts };
  }

  // tempos: [{ tick, bpm }]. Sin marca en el tick 0 se empieza a 120.
  function buildTempoMap(tempos, resolution) {
    const byTick = new Map([[0, DEFAULT_BPM]]);
    for (const t of tempos) if (t.bpm > 0) byTick.set(t.tick, t.bpm);
    const segs = [...byTick].sort((a, b) => a[0] - b[0]).map(([tick, bpm]) => ({ tick, bpm, sec: 0 }));
    for (let i = 1; i < segs.length; i++) {
      const prev = segs[i - 1];
      segs[i].sec = prev.sec + (segs[i].tick - prev.tick) / resolution * 60 / prev.bpm;
    }
    const segmentAt = (value, key) => {
      let found = segs[0];
      for (const s of segs) {
        if (s[key] > value) break;
        found = s;
      }
      return found;
    };
    return {
      tickToTime(tick) {
        const s = segmentAt(tick, 'tick');
        return s.sec + (tick - s.tick) / resolution * 60 / s.bpm;
      },
      bpmAtTime(sec) { return segmentAt(sec, 'sec').bpm; }
    };
  }

  // Campos de tiempo de una canción. Vale para datos de song.ini ya leídos,
  // para una entrada de la biblioteca y para una copia de seguridad.
  function normalizeTiming(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const delay = Number(src.chartDelayMs);
    const hopo = Number(src.hopoFrequency);
    return {
      chartDelayMs: Number.isFinite(delay) && Math.abs(delay) <= MAX_DELAY_MS ? delay : 0,
      hopoFrequency: Number.isFinite(hopo) && hopo > 0 ? Math.floor(hopo) : 0,
      eighthnoteHopo: src.eighthnoteHopo === true
    };
  }

  function parseSongIni(text) {
    const values = {};
    for (const raw of String(text || '').split(/\r?\n/)) {
      const m = raw.trim().match(/^([A-Za-z_]+)\s*=\s*(.*)$/);
      if (m) values[m[1].toLowerCase()] = m[2].trim();
    }
    return normalizeTiming({
      chartDelayMs: parseFloat(values.delay),
      hopoFrequency: parseFloat(values.hopo_frequency),
      eighthnoteHopo: /^(1|true)$/i.test(values.eighthnote_hopo || '')
    });
  }

  // baseTicks es el valor del cuadro «Umbral HOPO», pensado para resolución 192.
  function hopoThresholdTicks({ resolution, baseTicks = 65, hopoFrequency = 0, eighthnoteHopo = false }) {
    if (hopoFrequency > 0) return hopoFrequency;
    if (eighthnoteHopo) return Math.floor(1 + resolution / 2);
    return Math.floor(baseTicks / 192 * resolution);
  }

  // Los dos valores retrasan las notas. El de song.ini manda y no se suman.
  function chartDelaySec(offsetSec, chartDelayMs) {
    return chartDelayMs ? chartDelayMs / 1000 : (offsetSec || 0);
  }

  // Escribe isHopo e isTap en cada nota. N 6 (tap) manda sobre N 5 (invertir).
  function annotateHopos(notes, thresholdTicks) {
    notes.forEach((n, i) => {
      const prev = notes[i - 1];
      n.isTap = !!n.forceTap;
      n.isHopo = false;
      if (n.isTap || !prev) return;
      const single = n.frets.length === 1;
      const sameSingle = single && prev.frets.length === 1 && prev.frets[0] === n.frets[0];
      const natural = single && !sameSingle && n.tick - prev.tick <= thresholdTicks;
      n.isHopo = n.forceFlip ? !natural : natural;
    });
  }

  // files: [{ name, size }]. Devuelve el elemento elegido o null.
  function pickSongAudio(files) {
    const audio = files.filter(f => AUDIO_RE.test(f.name));
    const base = f => f.name.split('/').pop();
    const main = audio.find(f => /^song\./i.test(base(f)));
    if (main) return main;
    const tracks = audio.filter(f => !/^(preview|crowd)\./i.test(base(f)));
    return tracks.sort((a, b) => b.size - a.size)[0] || null;
  }

  // Frases de Star Power con las notas que de verdad se juegan.
  function buildSpPhrases(phrases, notes) {
    return phrases
      .map(p => ({
        startTick: p.startTick, endTick: p.endTick, hits: 0, failed: false,
        noteCount: notes.filter(n => n.tick >= p.startTick && n.tick <= p.endTick).length
      }))
      .filter(p => p.noteCount > 0);
  }

  // Devuelve la energía ganada: 0.5 al completar la frase y 0 en otro caso.
  function registerSpNote(phrases, tick, hit) {
    const p = phrases.find(x => tick >= x.startTick && tick <= x.endTick);
    if (!p) return 0;
    if (!hit) { p.failed = true; return 0; }
    p.hits++;
    return !p.failed && p.hits === p.noteCount ? 0.5 : 0;
  }

  // Marca con N 5 las sueltas fuera del pulso, a una corchea como mucho de la
  // anterior y con otro traste. Las que ya serían HOPO no se marcan, porque
  // N 5 las convertiría en rasgueo.
  function markGeneratedHopos(notes, resolution) {
    const threshold = hopoThresholdTicks({ resolution });
    return notes.map((n, i) => {
      const prev = notes[i - 1];
      if (!prev || n.frets.length !== 1 || prev.frets.includes(n.frets[0])) return n;
      const gap = n.tick - prev.tick;
      const mark = gap > threshold && gap <= resolution / 2 && n.tick % resolution !== 0;
      return mark ? { ...n, forceFlip: true } : n;
    });
  }

  const api = {
    parseChart, buildTempoMap, normalizeTiming, parseSongIni,
    hopoThresholdTicks, chartDelaySec, annotateHopos, pickSongAudio,
    buildSpPhrases, registerSpNote, markGeneratedHopos
  };
  if (typeof window !== 'undefined') window.GhChart = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
