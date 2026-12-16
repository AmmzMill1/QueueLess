import {normalize} from '../lib/catalog';

const artwork = {
  'haircuts and styling': ['cut', <><path fill="var(--art-light)" d="M37 100c-8-10-11-29-3-49 13-32 63-33 76-3 6 15-7 29-20 21-16-10-25-8-31 3-4 9 5 20-1 28z"/><path d="M37 76c3-26 20-42 43-38m-34 50c0-20 14-37 37-41m-30 45c-5-17 15-34 34-36"/><path fill="var(--art-pop)" d="m102 78 26-37-6 27-14 16m-7-5-4-34 12 15 1 20"/><circle cx="99" cy="87" r="8"/><circle cx="116" cy="91" r="8"/></>],
  'beard and shaving': ['beard', <><path fill="var(--art-light)" d="M48 46q24-20 52 0l-5 25-2 14-21 12-20-11z"/><path fill="var(--art-pop)" d="M47 59q8 16 17 12l8-5 8 5q10 4 20-12l-6 28q-9 16-22 20-14-7-22-20z"/><path d="M62 86q8 7 20 0m-10 8v6"/><path fill="var(--art-light)" d="m111 71 5-25 6 2-5 24zm-7-3 19 5-2 7-19-5z"/></>],
  'hair treatments': ['care', <><path fill="var(--art-light)" d="M53 67q0-9 11-14v-9h19v9q12 4 12 14v26q0 8-8 8H61q-8 0-8-8z"/><path fill="var(--art-pop)" d="M64 36h19v8H64zM53 68h42v19H53z"/><path d="M74 72q-8 8 0 11 7-3 0-11ZM106 71q17-4 18-18-16 2-18 18Zm0 15q-12-2-13-13 11 0 13 13Zm0 10V67"/><path d="M41 46v14m-7-7h14"/></>],
  'head massage': ['massage', <><path fill="var(--art-light)" d="M54 104q8-11 7-24-16-10-12-28 5-23 29-23 22 0 27 22l-3 12 8 10-10 5q-1 15-19 12l-3 14z"/><path fill="var(--art-pop)" d="M49 68q-14-15 1-35 18-19 42-8l10 10q-10-3-19 4-12 14-29 15z"/><path d="M36 45q-6-10 3-21m-13 20q-6-16 7-29m76 15q9 4 10 13m-8-23q14 7 15 21M90 62q5 3 10 0"/></>],
  'hair color': ['colour', <><path fill="var(--art-light)" d="M33 83q39-13 79 0l-13 17H47z"/><ellipse fill="var(--art-pop)" cx="72" cy="82" rx="39" ry="6"/><path d="M53 83q18-9 42 0m-35 2q15-4 29 0"/><path fill="var(--art-light)" d="m77 71 15-22 14 9-15 22zm18-21 12-21q5-5 7 0l-11 27"/><path d="m81 68 12 9m-8-12 11 8m-8-12 11 8M43 43v15m-7-7h14m7 6v8m-4-4h8"/></>],
  'face and skin': ['face', <><path fill="var(--art-light)" d="M43 96q20-11 18-27c-11-22 4-40 25-38 18 1 24 19 20 30l7 11-10 4q-2 15-18 12l-6 13"/><path fill="var(--art-pop)" d="M60 69q-13-18 0-34 18-18 37-4l6 9q-30 1-43 29z"/><path d="M87 58q6 4 11 0m-7 20 10 1m-63-27v18m-9-9h18m70-17v12m-6-6h12"/><circle cx="91" cy="69" r="3" fill="var(--art-pop)" stroke="none"/></>],
  'threading and waxing': ['thread', <><path fill="var(--art-pop)" d="M36 72q18-28 52-18l15 9q-41-8-67 9z"/><path d="M41 84q22-16 46-8M44 84l-1 7m10-11 1 8m9-11 2 8m9-9 3 7"/><path fill="var(--art-light)" d="m98 99-14-16 28-27 7 7z"/><path d="m29 39 89 60M110 35 34 99"/><circle cx="28" cy="37" r="4" fill="var(--art-light)"/><circle cx="111" cy="34" r="4" fill="var(--art-light)"/></>],
  'hands and feet': ['hands', <><path fill="var(--art-light)" d="M52 104q-5-13-7-26l-8-16q-2-7 4-7l13 13-2-27q0-7 6-7 4 0 5 6l4 21V30q0-6 6-6 5 0 6 6l1 29 6-22q2-7 7-4 4 2 2 8l-4 24 8-14q4-5 8-1 3 3 0 9l-9 22q-2 13-10 23z"/><path stroke="var(--art-pop)" strokeWidth="5" d="m57 38 1 6m15-16 1 8m16 1-2 7m15 9-3 6"/><path d="M63 82q15-11 24 0m26-51v15m-7-8h14"/></>],
} as const;

export function CategoryArt({name}:{name:string}) {
  const [palette, drawing] = artwork[normalize(name) as keyof typeof artwork] ?? artwork['hair treatments'];
  return <svg className={'category-art art-'+palette} viewBox="0 0 150 108" aria-hidden="true" focusable="false">
    <path fill="var(--art-bg)" d="M4 108V69a71 64 0 0 1 142 0v39z"/>
    <circle cx="74" cy="61" r="39" fill="var(--art-light)" opacity=".45"/>
    <g fill="none" stroke="#392721" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{drawing}</g>
  </svg>;
}
