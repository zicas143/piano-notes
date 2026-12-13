// Draws the measures as a piano grand staff with VexFlow (SVG output).
import {
  Accidental, Barline, Beam, Dot, Formatter, Renderer, Stave, StaveConnector,
  StaveNote, StaveTie, Voice,
} from 'vexflow';
import { KEY_NAMES, type Item, type Measure, type Settings } from './score';

export const SELECT_COLOR = '#d6336c';
const MARGIN = 10;
const BASS_OFFSET = 100; // bass stave y relative to treble stave y
export const SYSTEM_HEIGHT = 250;

const VF_DUR: Record<number, [string, number]> = {
  16: ['w', 0], 12: ['h', 1], 8: ['h', 0], 6: ['q', 1],
  4: ['q', 0], 3: ['8', 1], 2: ['8', 0], 1: ['16', 0],
};

export interface HitTarget {
  x: number;
  y: number;
  id: number;
}

type System = [number, number]; // [first measure, last measure + 1]

function headerWidth(s: Settings, first: boolean): number {
  return 40 + 11 * Math.abs(s.key) + (first ? 30 : 0);
}

function naturalWidth(m: Measure): number {
  const count = (items: Item[]) =>
    items.reduce((n, it) => n + 1 + (it.keys.some((k) => k.accidental) ? 0.4 : 0) + (it.dur === 1 ? 0.2 : 0), 0);
  return 30 + 30 * Math.max(count(m.R), count(m.L));
}

/** Greedily pack measures into lines that fit `width`. */
export function layoutSystems(measures: Measure[], s: Settings, width: number): System[] {
  const avail = width - 2 * MARGIN;
  const systems: System[] = [];
  let start = 0;
  while (start < measures.length) {
    let used = headerWidth(s, start === 0);
    let end = start;
    while (end < measures.length) {
      const w = naturalWidth(measures[end]);
      if (end > start && used + w > avail) break;
      used += w;
      end++;
    }
    systems.push([start, end]);
    start = end;
  }
  return systems;
}

function makeNote(it: Item, clef: 'treble' | 'bass', selected: number | null): StaveNote {
  const [code, dots] = it.measureRest ? ['w', 0] : VF_DUR[it.dur];
  const keys = it.rest
    ? [clef === 'treble' ? 'b/4' : 'd/3']
    : it.keys.map((k) => `${k.step.toLowerCase()}/${k.octave}`);
  const note = new StaveNote({
    keys,
    duration: code + (it.rest ? 'r' : ''),
    dots,
    clef,
    auto_stem: true,
    align_center: it.measureRest,
  });
  it.keys.forEach((k, i) => {
    if (k.accidental) note.addModifier(new Accidental(k.accidental), i);
    if (k.id === selected) note.setKeyStyle(i, { fillStyle: SELECT_COLOR, strokeStyle: SELECT_COLOR });
  });
  if (dots) Dot.buildAndAttach([note], { all: true });
  return note;
}

export interface RenderResult {
  hits: HitTarget[];
  /** Notehead SVG groups per note id (a tied note has several). */
  heads: Map<number, Element[]>;
}

type WithHeads = { _noteHeads: { getSVGElement(): SVGElement | undefined }[] };

export interface RenderOptions {
  width: number;
  selected: number | null;
  title?: string;
  /** Height of the drawing; defaults to fit the systems. */
  height?: number;
}

/**
 * Render the given systems into `el`. Returns click targets for every notehead.
 */
export function renderSystems(
  el: HTMLElement,
  measures: Measure[],
  s: Settings,
  systems: System[],
  opts: RenderOptions,
): RenderResult {
  el.innerHTML = '';
  const top = opts.title ? 70 : 10;
  const height = opts.height ?? top + systems.length * SYSTEM_HEIGHT;
  const renderer = new Renderer(el as HTMLDivElement, Renderer.Backends.SVG);
  renderer.resize(opts.width, height);
  const ctx = renderer.getContext();
  const hits: HitTarget[] = [];
  const heads = new Map<number, Element[]>();
  const timeSig = `${s.beats}/${s.beatType}`;
  const keySig = KEY_NAMES[s.key];

  if (opts.title) {
    // a real <text> element, centered, so Arabic titles shape and align correctly
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', String(opts.width / 2));
    text.setAttribute('y', '42');
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('font-family', 'Segoe UI, Tahoma, Arial, sans-serif');
    text.setAttribute('font-size', '24');
    text.setAttribute('font-weight', 'bold');
    text.textContent = opts.title;
    el.querySelector('svg')!.appendChild(text);
  }

  // a tie whose second half is still to come: [note, how many keys, system index]
  const pending: Record<'R' | 'L', [StaveNote, number, number] | null> = { R: null, L: null };

  systems.forEach(([from, to], sysIdx) => {
    const y = top + sysIdx * SYSTEM_HEIGHT;
    const isFirst = from === 0;
    const avail = opts.width - 2 * MARGIN - headerWidth(s, isFirst);
    const widths = measures.slice(from, to).map(naturalWidth);
    const natural = widths.reduce((a, b) => a + b, 0);
    // stretch to the full line, except a short final line
    const isLast = to === measures.length;
    const scale = isLast && natural < avail * 0.6 ? 1 : avail / natural;
    let x = MARGIN;

    for (let mi = from; mi < to; mi++) {
      const m = measures[mi];
      const head = mi === from ? headerWidth(s, isFirst) : 0;
      const w = widths[mi - from] * scale + head;
      const treble = new Stave(x, y, w);
      const bass = new Stave(x, y + BASS_OFFSET, w);
      if (mi === from) {
        treble.addClef('treble').addKeySignature(keySig);
        bass.addClef('bass').addKeySignature(keySig);
        if (mi === 0) {
          treble.addTimeSignature(timeSig);
          bass.addTimeSignature(timeSig);
        }
      }
      if (mi === measures.length - 1) {
        treble.setEndBarType(Barline.type.END);
        bass.setEndBarType(Barline.type.END);
      }
      const startX = Math.max(treble.getNoteStartX(), bass.getNoteStartX());
      treble.setNoteStartX(startX);
      bass.setNoteStartX(startX);
      treble.setContext(ctx).draw();
      bass.setContext(ctx).draw();

      if (mi === from) {
        new StaveConnector(treble, bass).setType('brace').setContext(ctx).draw();
        new StaveConnector(treble, bass).setType('singleLeft').setContext(ctx).draw();
      }
      new StaveConnector(treble, bass)
        .setType(mi === measures.length - 1 ? 'boldDoubleRight' : 'singleRight')
        .setContext(ctx)
        .draw();

      const voices: Voice[] = [];
      const beams: Beam[] = [];
      const drawn: [StaveNote, Item, 'R' | 'L'][] = [];
      for (const [hand, stave, clef] of [['R', treble, 'treble'], ['L', bass, 'bass']] as const) {
        const items = m[hand];
        const notes = items.map((it) => makeNote(it, clef, opts.selected));
        notes.forEach((n, i) => drawn.push([n, items[i], hand]));
        const voice = new Voice({ num_beats: s.beats, beat_value: s.beatType })
          .setMode(Voice.Mode.SOFT)
          .addTickables(notes);
        beams.push(...Beam.generateBeams(notes, { groups: Beam.getDefaultBeamGroups(timeSig) }));
        voices.push(voice);
        voice.setStave(stave);
      }
      new Formatter()
        .joinVoices([voices[0]])
        .joinVoices([voices[1]])
        .format(voices, treble.getNoteEndX() - startX - 12);
      voices[0].draw(ctx, treble);
      voices[1].draw(ctx, bass);
      beams.forEach((b) => b.setContext(ctx).draw());

      // ties and click targets
      for (const [note, it, hand] of drawn) {
        if (it.rest) continue;
        const p = pending[hand];
        if (it.tieStop && p) {
          const idx = it.keys.map((_, i) => i);
          if (p[2] === sysIdx) {
            new StaveTie({ first_note: p[0], last_note: note, first_indices: idx, last_indices: idx })
              .setContext(ctx).draw();
          } else {
            new StaveTie({ last_note: note, first_indices: idx, last_indices: idx }).setContext(ctx).draw();
          }
          pending[hand] = null;
        }
        if (it.tieStart) pending[hand] = [note, it.keys.length, sysIdx];
        const ys = note.getYs();
        const nx = note.getAbsoluteX() + 6;
        const noteHeads = (note as unknown as WithHeads)._noteHeads;
        it.keys.forEach((k, i) => {
          hits.push({ x: nx, y: ys[i], id: k.id });
          const el = noteHeads[i]?.getSVGElement();
          if (el) heads.set(k.id, [...(heads.get(k.id) ?? []), el]);
        });
      }
      x += w;
    }

    // ties running past the end of this line: draw the first half now
    for (const hand of ['R', 'L'] as const) {
      const p = pending[hand];
      if (p && p[2] === sysIdx) {
        const idx = Array.from({ length: p[1] }, (_, i) => i);
        new StaveTie({ first_note: p[0], first_indices: idx, last_indices: idx }).setContext(ctx).draw();
        p[2] = -1; // first half done; the next line draws the second half
      }
    }
  });
  return { hits, heads };
}
