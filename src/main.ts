import './style.css';
import {
  buildMeasures, DEFAULT_SETTINGS, DURATIONS, handOf, measureTicks, pitchName, quantize,
  KEY_NAMES, writtenNotes, type Grid, type Note, type RawNote, type Settings,
} from './score';
import { layoutSystems, renderSystems, type HitTarget } from './render';
import { audio, loadSamples, Playback, preview, samplesReady, setSessionType, unlock } from './player';
import { Metronome } from './metronome';
import { LiveRecorder } from './live';
import { estimateBpm, metronomeGrid, withoutClicks } from './tempo';
import { toMusicXml } from './musicxml';
import { applyStatic, keyLabel, lang, setLang, t } from './i18n';

// ---------------------------------------------------------------- state

interface Project {
  raw: RawNote[];
  notes: Note[];
  settings: Settings;
  grid?: Grid; // beat grid from the metronome, when recorded with it
}

const STORAGE_KEY = 'piano-notes-project-v1';
let project: Project | null = null;
let selected: number | null = null;
let undoStack: Note[][] = [];
let redoStack: Note[][] = [];
let hits: HitTarget[] = [];
let heads = new Map<number, Element[]>();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const scoreEl = $('score');

// ---------------------------------------------------------------- status

let statusArgs: Parameters<typeof setStatus> = [null];

/** Show a status line. Text is a function so it can be redrawn in another language. */
function setStatus(text: (() => string) | null, progress?: number, error = false, big = false) {
  statusArgs = [text, progress, error, big];
  const box = $('status');
  box.hidden = text === null;
  box.classList.toggle('error', error);
  $('status-text').classList.toggle('count-in', big);
  $('status-text').textContent = text ? text() : '';
  $('progress').hidden = progress === undefined;
  if (progress !== undefined) $('progress-bar').style.width = `${Math.round(progress * 100)}%`;
}

// ---------------------------------------------------------------- persistence

function save() {
  if (!project) return localStorage.removeItem(STORAGE_KEY);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
  } catch {
    /* storage full: keep working without saving */
  }
}

function load() {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Project | null;
    if (p?.notes) project = { ...p, settings: { ...DEFAULT_SETTINGS, ...p.settings } };
  } catch {
    project = null;
  }
}

// ---------------------------------------------------------------- rendering

function render() {
  const has = !!project;
  $('settings-card').hidden = !has;
  $('score-card').hidden = !has;
  if (!project) {
    $('editor').hidden = true;
    return;
  }
  const s = project.settings;
  const measures = buildMeasures(project.notes, s);
  const width = Math.max(320, scoreEl.clientWidth);
  ({ hits, heads } = renderSystems(scoreEl, measures, s, layoutSystems(measures, s, width), {
    width,
    selected,
    title: s.title,
  }));
  highlight(lit, false); // the drawing was replaced: light the playing notes again
  ($('undo') as HTMLButtonElement).disabled = undoStack.length === 0;
  ($('redo') as HTMLButtonElement).disabled = redoStack.length === 0;
  updateEditor();
  save();
}

function syncSettingsForm() {
  if (!project) return;
  const s = project.settings;
  $<HTMLInputElement>('title').value = s.title;
  $<HTMLInputElement>('bpm').value = String(s.bpm);
  $<HTMLSelectElement>('time').value = `${s.beats}/${s.beatType}`;
  $<HTMLSelectElement>('key').value = String(s.key);
  $<HTMLInputElement>('split').value = String(s.split);
  $<HTMLSelectElement>('grid').value = String(s.grid);
  $<HTMLInputElement>('shift').value = String(s.shift);
  $<HTMLInputElement>('shift').max = String(measureTicks(s) - 1);
  updateSplitLabel();
}

function updateSplitLabel() {
  const p = Number($<HTMLInputElement>('split').value);
  $('split-label').textContent = `${pitchName(p)}${p === 60 ? t('middleC') : ''}`;
}

// ---------------------------------------------------------------- transcription

/** Replace the current piece with freshly transcribed notes. */
function finish(raw: RawNote[], settings: Settings, grid?: Grid) {
  stopPlayback();
  project = { raw, settings, notes: quantize(raw, settings, grid), grid };
  selected = null;
  undoStack = [];
  redoStack = [];
  setStatus(() => t('stDone', { count: raw.length, bpm: settings.bpm }));
  syncSettingsForm();
  render();
  $('score-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function handleAudio(file: Blob, name: string) {
  const btns = [$<HTMLButtonElement>('record'), $<HTMLInputElement>('file')];
  btns.forEach((b) => (b.disabled = true));
  try {
    setStatus(() => t('stLoadingModel'), 0);
    const tr = await import('./transcribe');
    await tr.loadModel();
    setStatus(() => t('stReading'), 0);
    const audioBuf = await tr.decodeAudio(file);
    if (audioBuf.duration > 600 && !confirm(t('tooLong'))) {
      setStatus(null);
      return;
    }
    const t0 = performance.now();
    const raw = await tr.transcribe(audioBuf, (f) => {
      const secs = (performance.now() - t0) / 1000;
      const left = f > 0.05 ? Math.round((secs / f) * (1 - f)) : null;
      setStatus(() => t('stListening', { pct: Math.round(f * 100) }) + (left !== null ? t('stTimeLeft', { secs: left }) : ''), f);
    });
    if (raw.length === 0) {
      setStatus(() => t('stNoNotes'), undefined, true);
      return;
    }
    const prev = project?.settings ?? DEFAULT_SETTINGS;
    finish(raw, {
      ...DEFAULT_SETTINGS,
      split: prev.split,
      beats: prev.beats,
      beatType: prev.beatType,
      title: name.replace(/\.[^.]+$/, ''),
      bpm: estimateBpm(raw) ?? DEFAULT_SETTINGS.bpm,
    });
  } catch (err) {
    console.error(err);
    setStatus(() => t('stError', { msg: (err as Error).message || String(err) }), undefined, true);
  } finally {
    btns.forEach((b) => (b.disabled = false));
  }
}

$<HTMLInputElement>('file').addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  input.value = '';
  if (f) void handleAudio(f, f.name);
});

// ---------------------------------------------------------------- metronome

interface MetroSettings {
  bpm: number;
  beats: number;
  beatType: number;
  volume: number;
}

const METRO_KEY = 'piano-notes-metronome';

function metroSettings(): MetroSettings {
  const bpm = Math.max(30, Math.min(240, Math.round(Number($<HTMLInputElement>('metro-bpm').value)) || 80));
  const [beats, beatType] = $<HTMLSelectElement>('metro-time').value.split('/').map(Number);
  return { bpm, beats, beatType, volume: Number($<HTMLInputElement>('metro-vol').value) / 100 };
}

function loadMetroSettings() {
  try {
    const m = JSON.parse(localStorage.getItem(METRO_KEY) ?? 'null') as (MetroSettings & { rec: boolean }) | null;
    if (!m) return;
    $<HTMLInputElement>('metro-bpm').value = String(m.bpm);
    $<HTMLSelectElement>('metro-time').value = `${m.beats}/${m.beatType}`;
    $<HTMLInputElement>('metro-vol').value = String(Math.round(m.volume * 100));
    $<HTMLInputElement>('metro-rec').checked = m.rec;
  } catch {
    /* ignore bad saved settings */
  }
}

function drawBeatDots() {
  const n = metroSettings().beats;
  $('beat-dots').innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i === 0 ? 'accent' : ''}"></i>`).join('');
}

function lightBeat(inBar: number | null) {
  $('beat-dots').querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i === inBar));
}

let practiceMetro: Metronome | null = null;

function updateMetroButton() {
  $('metro-toggle').textContent = t(practiceMetro ? 'metroStop' : 'metroStart');
}

function stopPracticeMetro() {
  practiceMetro?.stop();
  practiceMetro = null;
  lightBeat(null);
  updateMetroButton();
}

function startPracticeMetro() {
  stopPlayback();
  unlock();
  practiceMetro = new Metronome({ ...metroSettings(), onBeat: (_, inBar) => lightBeat(inBar) });
  practiceMetro.start();
  updateMetroButton();
}

$('metro-toggle').addEventListener('click', () => (practiceMetro ? stopPracticeMetro() : startPracticeMetro()));

for (const id of ['metro-bpm', 'metro-time', 'metro-vol', 'metro-rec']) {
  $(id).addEventListener('change', () => {
    localStorage.setItem(METRO_KEY, JSON.stringify({ ...metroSettings(), rec: $<HTMLInputElement>('metro-rec').checked }));
    drawBeatDots();
    if (practiceMetro) startPracticeMetro(); // pick up the new tempo / bar / volume
  });
}

// ---------------------------------------------------------------- live recording

let live: LiveRecorder | null = null;
let liveMetro: Metronome | null = null;
let liveBusy = false; // preparing or writing the final version
let recTimer = 0;

/** Where the metronome's beats fall in the recording, fitted to what she played. */
function liveGrid(raw: RawNote[], seconds: number): { grid: Grid; clicks: number[] } | undefined {
  if (!live || !liveMetro || live.startTime < 0) return undefined;
  const m = metroSettings();
  const ac = audio();
  const first = liveMetro.firstClick - live.startTime; // first click, in recording time
  const guess = (ac.outputLatency || 0) + (ac.baseLatency || 0) + 0.02;
  const { beats, latency } = metronomeGrid(raw, first, 60 / m.bpm, guess, seconds);
  const clicks: number[] = [];
  for (let k = 0; first + k * liveMetro.period < seconds; k++) clicks.push(first + latency + k * liveMetro.period);
  // bar 1 starts right after the one-bar count-in
  return { grid: { beats, origin: first + latency + liveMetro.perBar * liveMetro.period }, clicks };
}

function showLive(raw: RawNote[]) {
  if (!project || !live) return;
  const g = liveGrid(raw, live.seconds);
  const clean = g ? withoutClicks(raw, g.clicks) : raw;
  if (!g && clean.length >= 8) project.settings.bpm = estimateBpm(clean) ?? project.settings.bpm;
  project.raw = clean;
  project.notes = quantize(clean, project.settings, g?.grid);
  render();
  scoreEl.scrollIntoView({ block: 'end', behavior: 'smooth' });
}

function setRecordButton(recording: boolean) {
  const btn = $('record');
  btn.classList.toggle('recording', recording);
  clearInterval(recTimer);
  if (!recording) {
    btn.textContent = t('record');
    return;
  }
  const started = Date.now();
  const tick = () => {
    const sec = Math.floor((Date.now() - started) / 1000);
    btn.textContent = t('stopRecording', { time: `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` });
  };
  tick();
  recTimer = window.setInterval(tick, 500);
}

function setInputsLocked(locked: boolean) {
  $<HTMLInputElement>('file').disabled = locked;
  $<HTMLButtonElement>('play').disabled = locked;
  $<HTMLButtonElement>('metro-toggle').disabled = locked;
}

async function startLive() {
  stopPlayback();
  stopPracticeMetro();
  liveBusy = true;
  setInputsLocked(true);
  $<HTMLButtonElement>('record').disabled = true;
  try {
    unlock();
    setSessionType('play-and-record');
    setStatus(() => t('stPreparing'));
    const tr = await import('./transcribe');
    await tr.loadModel();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const m = metroSettings();
    const useMetro = $<HTMLInputElement>('metro-rec').checked;
    const prev = project?.settings ?? DEFAULT_SETTINGS;
    selected = null;
    undoStack = [];
    redoStack = [];
    project = {
      raw: [],
      notes: [],
      settings: { ...DEFAULT_SETTINGS, split: prev.split, title: t('liveTitle'), bpm: m.bpm, beats: m.beats, beatType: m.beatType },
    };
    syncSettingsForm();
    render();
    live = new LiveRecorder(stream, showLive);
    await live.start();
    if (useMetro) {
      liveMetro = new Metronome({
        ...m,
        onBeat: (k, inBar) => {
          lightBeat(inBar);
          const perBar = liveMetro?.perBar ?? m.beats;
          if (k < perBar) setStatus(() => t('getReady', { n: perBar - k }), undefined, false, true);
          else if (k === perBar) setStatus(() => t('stLive'));
        },
      });
      liveMetro.start(audio().currentTime + 0.3);
    } else {
      setStatus(() => t('stLive'));
    }
    setRecordButton(true);
  } catch (err) {
    console.error(err);
    live?.stop();
    live = null;
    liveMetro?.stop();
    liveMetro = null;
    setSessionType('playback');
    setStatus(() => t('stMicError'), undefined, true);
    setInputsLocked(false);
  } finally {
    liveBusy = false;
    $<HTMLButtonElement>('record').disabled = false;
  }
}

async function stopLive() {
  if (!live || !project) return;
  const rec = live;
  liveBusy = true;
  setRecordButton(false);
  $<HTMLButtonElement>('record').disabled = true;
  liveMetro?.stop();
  lightBeat(null);
  const pcm = rec.stop();
  setSessionType('playback');
  try {
    setStatus(() => t('stFinal', { pct: 0 }), 0);
    const tr = await import('./transcribe');
    const all = await tr.transcribePcm(tr.resample(pcm, rec.rate), (f) =>
      setStatus(() => t('stFinal', { pct: Math.round(f * 100) }), f),
    );
    const g = liveGrid(all, pcm.length / rec.rate);
    const raw = g ? withoutClicks(all, g.clicks) : all;
    const settings = project.settings;
    live = null;
    liveMetro = null;
    if (raw.length === 0) {
      project = null;
      render();
      setStatus(() => t('stNoNotes'), undefined, true);
      return;
    }
    if (!g) settings.bpm = estimateBpm(raw) ?? settings.bpm;
    finish(raw, settings, g?.grid);
  } catch (err) {
    console.error(err);
    setStatus(() => t('stError', { msg: (err as Error).message || String(err) }), undefined, true);
  } finally {
    live = null;
    liveMetro = null;
    liveBusy = false;
    setInputsLocked(false);
    $<HTMLButtonElement>('record').disabled = false;
  }
}

$('record').addEventListener('click', () => {
  if (liveBusy) return;
  void (live ? stopLive() : startLive());
});

// ---------------------------------------------------------------- settings

/** Apply a settings change. Tempo and grid changes re-snap the notes from the recording. */
function onSetting(id: string, ev: string, apply: (s: Settings, v: string) => boolean | void) {
  $(id).addEventListener(ev, (e) => {
    if (!project) return;
    stopPlayback();
    const old = { ...project.settings };
    if (!apply(project.settings, (e.target as HTMLInputElement).value)) return render();
    if (undoStack.length && !confirm(t('confirmRequantize'))) {
      project.settings = old;
      syncSettingsForm();
      return;
    }
    project.notes = quantize(project.raw, project.settings, project.grid);
    undoStack = [];
    redoStack = [];
    selected = null;
    render();
  });
}

onSetting('title', 'input', (s, v) => void (s.title = v));
onSetting('bpm', 'change', (s, v) => {
  const n = Math.round(Number(v));
  if (!(n >= 30 && n <= 240)) return;
  s.bpm = n;
  if (project) project.grid = undefined; // a new tempo replaces the metronome's grid
  return true;
});
onSetting('time', 'change', (s, v) => {
  [s.beats, s.beatType] = v.split('/').map(Number);
  s.shift = Math.min(s.shift, measureTicks(s) - 1);
  syncSettingsForm();
});
onSetting('key', 'change', (s, v) => void (s.key = Number(v)));
onSetting('split', 'input', (s, v) => {
  s.split = Number(v);
  updateSplitLabel();
});
onSetting('grid', 'change', (s, v) => {
  s.grid = Number(v);
  return true;
});
onSetting('shift', 'change', (s, v) => {
  s.shift = Math.max(0, Math.min(measureTicks(s) - 1, Math.round(Number(v)) || 0));
});

$('bpm-guess').addEventListener('click', () => {
  if (!project) return;
  const bpm = estimateBpm(project.raw);
  if (!bpm) return;
  $<HTMLInputElement>('bpm').value = String(bpm);
  $('bpm').dispatchEvent(new Event('change'));
});

$('clear').addEventListener('click', () => {
  if (!confirm(t('confirmClear'))) return;
  stopPlayback();
  project = null;
  selected = null;
  undoStack = [];
  redoStack = [];
  setStatus(null);
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

// ---------------------------------------------------------------- editing

function edit(fn: (notes: Note[]) => void) {
  if (!project) return;
  stopPlayback();
  undoStack.push(structuredClone(project.notes));
  if (undoStack.length > 200) undoStack.shift();
  redoStack = [];
  fn(project.notes);
  render();
}

function undo() {
  if (!project || !undoStack.length) return;
  stopPlayback();
  redoStack.push(project.notes);
  project.notes = undoStack.pop()!;
  if (!project.notes.some((n) => n.id === selected)) selected = null;
  render();
}

function redo() {
  if (!project || !redoStack.length) return;
  stopPlayback();
  undoStack.push(project.notes);
  project.notes = redoStack.pop()!;
  if (!project.notes.some((n) => n.id === selected)) selected = null;
  render();
}

$('undo').addEventListener('click', undo);
$('redo').addEventListener('click', redo);

const sel = () => project?.notes.find((n) => n.id === selected);
const nextId = () => Math.max(0, ...project!.notes.map((n) => n.id)) + 1;
const ordered = () => [...project!.notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch);

function updateEditor() {
  const n = sel();
  $('editor').hidden = !n;
  if (!n || !project) return;
  const hand = t(handOf(n, project.settings.split) === 'R' ? 'rightHand' : 'leftHand');
  $('sel-name').textContent = `${pitchName(n.pitch)} · ${hand}`;
}

function select(id: number | null) {
  selected = id;
  if (!playback) resumeTick = null; // next Play starts from this note
  render();
}

/** Sound the selected note (after an edit or a tap). Loads the samples on first use. */
function hearSelected() {
  const n = sel();
  if (!n) return;
  unlock();
  if (samplesReady()) preview(n.pitch);
  else loadSamples().then(() => preview(n.pitch), () => {});
}

const actions: Record<string, () => void> = {
  up: () => edit(() => { const n = sel()!; n.pitch = Math.min(108, n.pitch + 1); }),
  down: () => edit(() => { const n = sel()!; n.pitch = Math.max(21, n.pitch - 1); }),
  'oct-up': () => edit(() => { const n = sel()!; if (n.pitch + 12 <= 108) n.pitch += 12; }),
  'oct-down': () => edit(() => { const n = sel()!; if (n.pitch - 12 >= 21) n.pitch -= 12; }),
  left: () => edit(() => { const n = sel()!; n.start = Math.max(0, n.start - project!.settings.grid); }),
  right: () => edit(() => { sel()!.start += project!.settings.grid; }),
  longer: () => changeDuration(1),
  shorter: () => changeDuration(-1),
  hand: () => edit(() => {
    const n = sel()!;
    n.hand = handOf(n, project!.settings.split) === 'R' ? 'L' : 'R';
  }),
  delete: () => {
    const list = ordered();
    const i = list.findIndex((n) => n.id === selected);
    const neighbour = list[i + 1] ?? list[i - 1];
    edit((notes) => notes.splice(notes.findIndex((n) => n.id === selected), 1));
    select(neighbour?.id ?? null);
  },
  'add-after': () => {
    const n = sel()!;
    const id = nextId();
    edit((notes) => notes.push({ id, pitch: n.pitch, start: n.start + n.dur, dur: n.dur, hand: n.hand }));
    select(id);
  },
  'add-chord': () => {
    const n = sel()!;
    const taken = new Set(project!.notes.filter((m) => m.start === n.start).map((m) => m.pitch));
    let p = n.pitch + 4;
    while (taken.has(p) && p < 108) p++;
    const id = nextId();
    edit((notes) => notes.push({ id, pitch: Math.min(108, p), start: n.start, dur: n.dur, hand: handOf(n, project!.settings.split) }));
    select(id);
  },
  prev: () => step(-1),
  next: () => step(1),
};

/** Change the length of the selected note together with its chord, so the change is visible. */
function changeDuration(dir: 1 | -1) {
  const n = sel()!;
  const s = project!.settings;
  const options = [...DURATIONS].reverse().filter((d) => d % s.grid === 0);
  const i = options.findIndex((d) => d >= n.dur);
  const target = options[Math.max(0, Math.min(options.length - 1, (i === -1 ? options.length : i) + dir))];
  const hand = handOf(n, s.split);
  edit((notes) => {
    for (const m of notes) if (m.start === n.start && handOf(m, s.split) === hand) m.dur = target;
  });
}

function step(dir: 1 | -1) {
  const list = ordered();
  if (!list.length) return;
  const i = list.findIndex((n) => n.id === selected);
  const j = i === -1 ? 0 : Math.max(0, Math.min(list.length - 1, i + dir));
  select(list[j].id);
}

document.querySelectorAll<HTMLButtonElement>('#editor [data-act]').forEach((b) =>
  b.addEventListener('click', () => {
    if (!sel()) return;
    actions[b.dataset.act!]();
    if (AUDIBLE.has(b.dataset.act!)) hearSelected();
  }),
);
$('ed-close').addEventListener('click', () => select(null));

scoreEl.addEventListener('click', (e) => {
  if (live) return; // the notes are still being written
  const svg = scoreEl.querySelector('svg');
  if (!svg || !hits.length) return;
  const r = svg.getBoundingClientRect();
  const x = e.clientX - r.left;
  const y = e.clientY - r.top;
  let best: HitTarget | null = null;
  let bestD = 26 * 26; // generous radius for fingers
  for (const h of hits) {
    const d = (h.x - x) ** 2 + ((h.y - y) * 1.6) ** 2; // vertical distance matters more
    if (d < bestD) {
      bestD = d;
      best = h;
    }
  }
  select(best?.id ?? null);
  if (best) hearSelected();
});

document.addEventListener('keydown', (e) => {
  if (live) return;
  const tag = (e.target as HTMLElement).tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (e.key === ' ' && !mod && project) {
    e.preventDefault();
    void togglePlay();
    return;
  }
  if (!sel() || mod) return;
  const map: Record<string, string> = {
    ArrowUp: e.shiftKey ? 'oct-up' : 'up',
    ArrowDown: e.shiftKey ? 'oct-down' : 'down',
    ArrowLeft: e.shiftKey ? 'left' : 'prev',
    ArrowRight: e.shiftKey ? 'right' : 'next',
    Tab: e.shiftKey ? 'prev' : 'next',
    Delete: 'delete', Backspace: 'delete',
    '+': 'longer', '=': 'longer', '-': 'shorter',
    h: 'hand', n: 'add-after', c: 'add-chord', Escape: '',
  };
  if (!(e.key in map)) return;
  e.preventDefault();
  const act = map[e.key];
  if (act) {
    actions[act]();
    if (AUDIBLE.has(act)) hearSelected();
  } else select(null);
});

// ---------------------------------------------------------------- playback

/** Editor actions after which the note is sounded. */
const AUDIBLE = new Set(['up', 'down', 'oct-up', 'oct-down', 'add-after', 'add-chord', 'prev', 'next']);

let playback: Playback | null = null;
let resumeTick: number | null = null; // where a paused playback continues
let lit = new Set<number>(); // notes lit up right now
let loadingPct: number | null = null;

function updatePlayButton() {
  const btn = $<HTMLButtonElement>('play');
  btn.textContent =
    loadingPct !== null ? t('loadingSound', { pct: loadingPct }) : playback ? t('pause') : t('play');
  btn.disabled = loadingPct !== null;
  $<HTMLButtonElement>('stop').disabled = !playback && resumeTick === null;
}

/** Light up the notes in `ids`; optionally scroll the first one into view. */
function highlight(ids: Set<number>, follow = true) {
  scoreEl.querySelectorAll('g.playing').forEach((g) => g.classList.remove('playing'));
  lit = ids;
  let first: Element | null = null;
  for (const id of ids) {
    for (const el of heads.get(id) ?? []) {
      el.classList.add('playing');
      first ??= el;
    }
  }
  if (follow && first) {
    const r = first.getBoundingClientRect();
    const editorH = $('editor').hidden ? 0 : $('editor').offsetHeight;
    if (r.top < 60 || r.bottom > window.innerHeight - editorH - 40) {
      first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }
}

function startPlayback(fromTick: number) {
  if (!project) return;
  const s = project.settings;
  const hands = $<HTMLSelectElement>('hands').value;
  const speed = Number($<HTMLInputElement>('speed').value) / 100;
  const notes = writtenNotes(project.notes, s.split).filter((n) => hands === 'both' || handOf(n, s.split) === hands);
  let lastKey = '';
  stopPracticeMetro();
  const withClicks = $<HTMLInputElement>('play-click').checked;
  playback = new Playback(notes, {
    secondsPerTick: 60 / s.bpm / 4 / speed,
    fromTick,
    clicks: withClicks
      ? { every: 16 / s.beatType, perBar: s.beats, offset: s.shift, volume: metroSettings().volume }
      : undefined,
    onFrame: (ids) => {
      const key = [...ids].join(',');
      if (key !== lastKey) {
        lastKey = key;
        highlight(ids);
      }
    },
    onEnd: () => {
      playback = null;
      resumeTick = null;
      highlight(new Set(), false);
      updatePlayButton();
    },
  });
  playback.start();
  updatePlayButton();
}

/** Stop and forget the position. */
function stopPlayback() {
  playback?.stop();
  playback = null;
  resumeTick = null;
  highlight(new Set(), false);
  updatePlayButton();
}

async function togglePlay() {
  if (!project) return;
  unlock();
  if (playback) {
    // pause: remember where we are
    resumeTick = playback.currentTick();
    playback.stop();
    playback = null;
    updatePlayButton();
    return;
  }
  if (!samplesReady()) {
    loadingPct = 0;
    updatePlayButton();
    try {
      await loadSamples((f) => {
        loadingPct = Math.round(f * 100);
        updatePlayButton();
      });
    } catch (err) {
      console.error(err);
      alert(t('soundError'));
      return;
    } finally {
      loadingPct = null;
      updatePlayButton();
    }
  }
  startPlayback(resumeTick ?? sel()?.start ?? 0);
}

/** Speed or hands changed while playing: carry on from the same spot with the new choice. */
function restartIfPlaying() {
  if (!playback) return;
  const tick = playback.currentTick();
  playback.stop();
  startPlayback(tick);
}

$('play').addEventListener('click', () => void togglePlay());
$('stop').addEventListener('click', stopPlayback);
$('speed').addEventListener('input', () => {
  $('speed-label').textContent = `${$<HTMLInputElement>('speed').value}%`;
  restartIfPlaying();
});
$('hands').addEventListener('change', restartIfPlaying);
$('play-click').addEventListener('change', restartIfPlaying);

// ---------------------------------------------------------------- export

function download(data: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

$('export-xml').addEventListener('click', () => {
  if (!project) return;
  const xml = toMusicXml(buildMeasures(project.notes, project.settings), project.settings);
  download(new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml' }), `${project.settings.title || 'piano'}.musicxml`);
});

$('export-pdf').addEventListener('click', async () => {
  if (!project) return;
  const btn = $<HTMLButtonElement>('export-pdf');
  btn.disabled = true;
  btn.textContent = '⏳ PDF';
  try {
    const { exportPdf } = await import('./pdf');
    await exportPdf(buildMeasures(project.notes, project.settings), project.settings);
  } catch (err) {
    console.error(err);
    alert(t('pdfError'));
  } finally {
    btn.disabled = false;
    btn.textContent = '📄 PDF';
  }
});

// ---------------------------------------------------------------- start

let resizeTimer = 0;
let lastWidth = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    if (scoreEl.clientWidth !== lastWidth) {
      lastWidth = scoreEl.clientWidth;
      render();
    }
  }, 200);
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  void navigator.serviceWorker.register('./sw.js');
}

function fillKeyMenu() {
  const sel = $<HTMLSelectElement>('key');
  const order = [0, 1, 2, 3, 4, 5, 6, -1, -2, -3, -4, -5, -6];
  sel.innerHTML = order.map((k) => `<option value="${k}">${keyLabel(k, KEY_NAMES[k])}</option>`).join('');
}

/** Redraw every piece of text in the current language. */
function applyLanguage() {
  updatePlayButton();
  applyStatic();
  fillKeyMenu();
  if (!live) $('record').textContent = t('record');
  updateMetroButton();
  setStatus(...statusArgs);
  syncSettingsForm();
  render();
}

$('lang').addEventListener('click', () => {
  setLang(lang === 'ar' ? 'en' : 'ar');
  applyLanguage();
});

load();
loadMetroSettings();
drawBeatDots();
applyLanguage();
lastWidth = scoreEl.clientWidth;
