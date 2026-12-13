// Arabic (Egyptian, addressed to a girl) and English interface text.
export type Lang = 'ar' | 'en';

const STRINGS = {
  appName: { ar: 'نوتة البيانو', en: 'Piano Notes' },
  subtitle: { ar: 'سجّلي عزفك، والبرنامج يكتبهولك نوتة', en: 'Record your playing and get it written as sheet music' },
  switchLang: { ar: 'English', en: 'العربية' },
  pick: { ar: '📂 اختاري تسجيل', en: '📂 Choose a recording' },
  record: { ar: '🎙️ سجّلي دلوقتي', en: '🎙️ Record now' },
  stopRecording: { ar: '⏹️ وقّفي التسجيل ({time})', en: '⏹️ Stop recording ({time})' },
  micTip: { ar: 'نصيحة: حطّي الموبايل قريب من البيانو، والأوضة تكون هادية.', en: 'Tip: put the phone close to the piano, in a quiet room.' },

  pieceName: { ar: 'اسم القطعة', en: 'Piece name' },
  pieceNamePh: { ar: 'مثلاً: Für Elise', en: 'e.g. Für Elise' },
  tempo: { ar: 'السرعة (نوار في الدقيقة)', en: 'Tempo (quarter notes per minute)' },
  guess: { ar: '✨ اقترح', en: '✨ Suggest' },
  guessTitle: { ar: 'البرنامج يخمّن السرعة', en: 'Let the app guess the tempo' },
  timeSig: { ar: 'الميزان', en: 'Time signature' },
  keySig: { ar: 'المقام', en: 'Key' },
  split: { ar: 'نقطة الفصل بين الإيدين:', en: 'Split point between hands:' },
  middleC: { ar: ' (دو الوسطى)', en: ' (middle C)' },
  advanced: { ar: 'إعدادات متقدمة', en: 'Advanced settings' },
  smallest: { ar: 'أصغر نوتة', en: 'Shortest note' },
  sixteenth: { ar: 'دوبل كروش (1/16)', en: 'Sixteenth (1/16)' },
  eighth: { ar: 'كروش (1/8)', en: 'Eighth (1/8)' },
  shift: { ar: 'إزاحة البداية (بالـ 1/16)', en: 'Start offset (in 1/16 notes)' },
  shiftHint: {
    ar: 'لو القطعة بتبدأ قبل أول مازورة كاملة، زوّدي الإزاحة لحد ما الموازير تظبط.',
    en: 'If the piece starts before the first full bar (a pickup), raise the offset until the bars line up.',
  },

  undo: { ar: '↩️ تراجع', en: '↩️ Undo' },
  redo: { ar: '↪️ إعادة', en: '↪️ Redo' },
  tapHint: { ar: 'دوسي على أي نوتة عشان تعدّليها.', en: 'Tap any note to edit it.' },
  startOver: { ar: '🗑️ ابدأي من جديد', en: '🗑️ Start over' },

  close: { ar: 'إغلاق', en: 'Close' },
  rightHand: { ar: 'إيد يمين', en: 'right hand' },
  leftHand: { ar: 'إيد شمال', en: 'left hand' },
  edPrev: { ar: 'النوتة اللي قبلها (Shift+Tab)', en: 'Previous note (Shift+Tab)' },
  edNext: { ar: 'النوتة اللي بعدها (Tab)', en: 'Next note (Tab)' },
  edUp: { ar: 'أعلى نص تون (↑)', en: 'Up a half step (↑)' },
  edDown: { ar: 'أوطى نص تون (↓)', en: 'Down a half step (↓)' },
  edOctUp: { ar: 'أوكتاف أعلى (Shift+↑)', en: 'Up an octave (Shift+↑)' },
  edOctDown: { ar: 'أوكتاف أوطى (Shift+↓)', en: 'Down an octave (Shift+↓)' },
  edLeft: { ar: '◀ بدري', en: '◀ Earlier' },
  edLeftTitle: { ar: 'بدري شوية (Shift+←)', en: 'A bit earlier (Shift+←)' },
  edRight: { ar: 'متأخر ▶', en: 'Later ▶' },
  edRightTitle: { ar: 'متأخر شوية (Shift+→)', en: 'A bit later (Shift+→)' },
  edShorter: { ar: 'أقصر', en: 'Shorter' },
  edShorterTitle: { ar: 'أقصر (-)', en: 'Shorter (-)' },
  edLonger: { ar: 'أطول', en: 'Longer' },
  edLongerTitle: { ar: 'أطول (+)', en: 'Longer (+)' },
  edHand: { ar: '✋ الإيد التانية', en: '✋ Other hand' },
  edHandTitle: { ar: 'انقليها للإيد التانية (H)', en: 'Move to the other hand (H)' },
  edAddAfter: { ar: '➕ بعدها', en: '➕ After' },
  edAddAfterTitle: { ar: 'زوّدي نوتة بعدها (N)', en: 'Add a note after it (N)' },
  edAddChord: { ar: '➕ فوقها', en: '➕ Above' },
  edAddChordTitle: { ar: 'زوّدي نوتة فوقها في نفس الوقت (C)', en: 'Add a note above it, at the same time (C)' },
  edDelete: { ar: '🗑️ امسحي', en: '🗑️ Delete' },
  edDeleteTitle: { ar: 'امسحي (Delete)', en: 'Delete (Delete)' },

  stLoadingModel: {
    ar: 'بيجهّز الموديل… (أول مرة بس بياخد شوية وقت عشان بيحمّل ~30 ميجا)',
    en: 'Getting the model ready… (the first time takes a while: it downloads ~30 MB)',
  },
  stReading: { ar: 'بيقرا التسجيل…', en: 'Reading the recording…' },
  tooLong: {
    ar: 'التسجيل أطول من 10 دقايق، وده هياخد وقت طويل. نكمّل؟',
    en: 'The recording is longer than 10 minutes, so this will take a long time. Continue?',
  },
  stListening: { ar: 'بيسمع ويكتب النوت… {pct}%', en: 'Listening and writing the notes… {pct}%' },
  stTimeLeft: { ar: ' (فاضل حوالي {secs} ثانية)', en: ' (about {secs} seconds left)' },
  stNoNotes: {
    ar: 'مسمعتش أي نوت في التسجيل ده. جرّبي تسجيل أوضح أو أقرب للبيانو.',
    en: "I couldn't hear any notes in this recording. Try a clearer one, closer to the piano.",
  },
  stDone: { ar: 'تمام! لقيت {count} نوتة. السرعة المقترحة {bpm}.', en: 'Done! Found {count} notes. Suggested tempo: {bpm}.' },
  stError: {
    ar: 'حصلت مشكلة: {msg}. جرّبي ملف تاني (mp3 أو wav أو m4a).',
    en: 'Something went wrong: {msg}. Try another file (mp3, wav or m4a).',
  },
  stRecording: { ar: 'بيسجّل… اعزفي، ولما تخلّصي دوسي "وقّفي".', en: 'Recording… play, and press "Stop" when you finish.' },
  stMicError: {
    ar: 'مقدرتش أفتح المايك. اتأكدي إنك سمحتي للموقع يستخدمه.',
    en: "I couldn't open the microphone. Make sure you allowed this site to use it.",
  },
  recordingName: { ar: 'تسجيل', en: 'Recording' },
  confirmRequantize: {
    ar: 'تغيير السرعة أو أصغر نوتة هيرجّع النوت زي ما اتسمعت، والتعديلات اللي عملتيها هتضيع. نكمّل؟',
    en: 'Changing the tempo or shortest note re-reads the notes from the recording, and your edits will be lost. Continue?',
  },
  confirmClear: { ar: 'هتمسحي النوتة دي وتبدأي من جديد؟', en: 'Delete this sheet music and start over?' },
  pdfError: { ar: 'مقدرتش أعمل الـ PDF، جرّبي تاني.', en: "Couldn't make the PDF. Please try again." },
  play: { ar: '▶️ تشغيل', en: '▶️ Play' },
  pause: { ar: '⏸️ وقفة', en: '⏸️ Pause' },
  stopTitle: { ar: 'وقّفي وارجعي للأول', en: 'Stop and go back to the start' },
  loadingSound: { ar: '⏳ بيحمّل الصوت… {pct}%', en: '⏳ Loading sound… {pct}%' },
  soundError: { ar: 'مقدرتش أحمّل صوت البيانو. اتأكدي من النت وجرّبي تاني.', en: "Couldn't load the piano sound. Check the internet and try again." },
  speed: { ar: 'السرعة', en: 'Speed' },
  handsBoth: { ar: '🙌 الإيدين', en: '🙌 Both hands' },
  handsR: { ar: '✋ اليمين بس', en: '✋ Right hand only' },
  handsL: { ar: '🤚 الشمال بس', en: '🤚 Left hand only' },
  playHint: {
    ar: 'لو اخترتي نوتة، التشغيل هيبدأ منها.',
    en: 'If a note is selected, playback starts from it.',
  },
  soundBy: { ar: 'صوت البيانو:', en: 'Piano sound:' },
  metronome: { ar: '🥁 المترونوم', en: '🥁 Metronome' },
  metroStart: { ar: '▶️ شغّلي المترونوم', en: '▶️ Start metronome' },
  metroStop: { ar: '⏹️ وقّفي المترونوم', en: '⏹️ Stop metronome' },
  volume: { ar: 'الصوت', en: 'Volume' },
  metroWithRec: {
    ar: 'استخدميه وانتي بتسجّلي (بيعدّ مازورة قبل البداية، والإيقاع بيطلع أدق)',
    en: 'Use it while recording (counts in one bar first, and the rhythm comes out more exact)',
  },
  metroHint: {
    ar: 'صوت التكّة رفيع جداً عن قصد: كده البرنامج ميفتكروش نوتة بيانو.',
    en: "The click is very high on purpose, so the app won't mistake it for a piano note.",
  },
  playClick: { ar: '🥁 مع المترونوم', en: '🥁 With metronome' },
  getReady: { ar: 'استعدي… {n}', en: 'Get ready… {n}' },
  stLive: {
    ar: 'بيسجّل وبيكتب وانتي بتعزفي… النوت بتظهر متأخرة كام ثانية. لما تخلّصي دوسي "وقّفي".',
    en: 'Recording and writing as you play… notes appear a few seconds late. Press "Stop" when you finish.',
  },
  stPreparing: { ar: 'بيجهّز المايك والموديل…', en: 'Getting the microphone and model ready…' },
  stFinal: { ar: 'بيكتب النسخة النهائية بأعلى دقة… {pct}%', en: 'Writing the final, most accurate version… {pct}%' },
  liveTitle: { ar: 'تسجيل لايف', en: 'Live recording' },
} satisfies Record<string, Record<Lang, string>>;

export type Key = keyof typeof STRINGS;

const STORAGE_KEY = 'piano-notes-lang';
export let lang: Lang =
  (localStorage.getItem(STORAGE_KEY) as Lang | null) ??
  (navigator.language.toLowerCase().startsWith('ar') ? 'ar' : 'en');

/** Translated text, with {name} placeholders filled from `vars`. */
export function t(key: Key, vars: Record<string, string | number> = {}): string {
  return STRINGS[key][lang].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

const SOLFEGE_SHARP = ['دو', 'دو♯', 'ري', 'ري♯', 'مي', 'فا', 'فا♯', 'صول', 'صول♯', 'لا', 'لا♯', 'سي'];
const SOLFEGE_FLAT = ['دو', 'ري♭', 'ري', 'مي♭', 'مي', 'فا', 'صول♭', 'صول', 'لا♭', 'لا', 'سي♭', 'سي'];

/** Name of a major key for the key menu, e.g. "صول ماجير (G) ♯" or "G major ♯". */
export function keyLabel(fifths: number, letter: string): string {
  const n = Math.abs(fifths);
  const mark = fifths > 0 ? '♯' : '♭';
  const sign = n === 0 ? '' : ` ${n <= 3 ? mark.repeat(n) : `${mark}×${n}`}`;
  if (lang === 'en') return `${letter[0]}${letter.slice(1).replace('b', '♭').replace('#', '♯')} major${sign}`;
  const pc = (((fifths * 7) % 12) + 12) % 12; // tonic pitch class from the circle of fifths
  return `${(fifths < 0 ? SOLFEGE_FLAT : SOLFEGE_SHARP)[pc]} ماجير (${letter})${sign}`;
}

/** Fill every element marked with data-i18n / data-i18n-title / data-i18n-ph / data-i18n-aria. */
export function applyStatic(root: ParentNode = document) {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = t('appName');
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n as Key)));
  root.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => (el.title = t(el.dataset.i18nTitle as Key)));
  root.querySelectorAll<HTMLInputElement>('[data-i18n-ph]').forEach((el) => (el.placeholder = t(el.dataset.i18nPh as Key)));
  root.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.i18nAria as Key)));
}

export function setLang(l: Lang) {
  lang = l;
  localStorage.setItem(STORAGE_KEY, l);
  applyStatic();
}
