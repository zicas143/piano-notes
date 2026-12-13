// MusicXML 4.0 export: one piano part with two staves.
// divisions = 4, so one division is one tick (a sixteenth note).
import { measureTicks, type Item, type Measure, type Settings } from './score';

const TYPE: Record<number, [string, boolean]> = {
  16: ['whole', false], 12: ['half', true], 8: ['half', false], 6: ['quarter', true],
  4: ['quarter', false], 3: ['eighth', true], 2: ['eighth', false], 1: ['16th', false],
};
const ACC: Record<string, string> = { '#': 'sharp', b: 'flat', n: 'natural' };

const esc = (t: string) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function itemXml(it: Item, staff: number, voice: number): string {
  const tail = (type: string, dot: boolean) =>
    `<voice>${voice}</voice>` + (type ? `<type>${type}</type>` : '') + (dot ? '<dot/>' : '');
  if (it.rest) {
    if (it.measureRest) {
      return `<note><rest measure="yes"/><duration>${it.dur}</duration><voice>${voice}</voice><staff>${staff}</staff></note>`;
    }
    const [type, dot] = TYPE[it.dur];
    return `<note><rest/><duration>${it.dur}</duration>${tail(type, dot)}<staff>${staff}</staff></note>`;
  }
  const [type, dot] = TYPE[it.dur];
  return it.keys
    .map((k, i) => {
      const ties = (it.tieStop ? '<tie type="stop"/>' : '') + (it.tieStart ? '<tie type="start"/>' : '');
      const tied = (it.tieStop ? '<tied type="stop"/>' : '') + (it.tieStart ? '<tied type="start"/>' : '');
      return (
        '<note>' +
        (i > 0 ? '<chord/>' : '') +
        `<pitch><step>${k.step}</step>${k.alter ? `<alter>${k.alter}</alter>` : ''}<octave>${k.octave}</octave></pitch>` +
        `<duration>${it.dur}</duration>${ties}` +
        tail(type, dot) +
        (k.accidental ? `<accidental>${ACC[k.accidental]}</accidental>` : '') +
        `<staff>${staff}</staff>` +
        (tied ? `<notations>${tied}</notations>` : '') +
        '</note>'
      );
    })
    .join('');
}

export function toMusicXml(measures: Measure[], s: Settings): string {
  const mLen = measureTicks(s);
  const body = measures
    .map((m, i) => {
      let x = `<measure number="${i + 1}">`;
      if (i === 0) {
        x +=
          '<attributes><divisions>4</divisions>' +
          `<key><fifths>${s.key}</fifths></key>` +
          `<time><beats>${s.beats}</beats><beat-type>${s.beatType}</beat-type></time>` +
          '<staves>2</staves>' +
          '<clef number="1"><sign>G</sign><line>2</line></clef>' +
          '<clef number="2"><sign>F</sign><line>4</line></clef></attributes>' +
          '<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit>' +
          `<per-minute>${s.bpm}</per-minute></metronome></direction-type><sound tempo="${s.bpm}"/></direction>`;
      }
      x += m.R.map((it) => itemXml(it, 1, 1)).join('');
      x += `<backup><duration>${mLen}</duration></backup>`;
      x += m.L.map((it) => itemXml(it, 2, 5)).join('');
      if (i === measures.length - 1) x += '<barline location="right"><bar-style>light-heavy</bar-style></barline>';
      return x + '</measure>';
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
<work><work-title>${esc(s.title || 'Piano')}</work-title></work>
<part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
<part id="P1">
${body}
</part>
</score-partwise>
`;
}
