import React from 'react';
import './character-icons.css';

const shapes = {
  upperClothing: <>
    <path d="M16 9 9 12 2 28l8 4 3-9 2 8-3 11q12 4 24 0l-3-11 2-8 3 9 8-4-7-16-7-3"/>
    <path fill="var(--cut)" d="M16 9l3-5h10l3 5-1 7-4-3-3 5-3-5-4 3Z"/>
    <path fill="none" d="M19 5l5 13 5-13M24 18v26M3 26l8 4m26 0 8-4"/>
  </>,
  lowerClothing: <>
    <path d="M15 4q9 1 18 0l8 39-12 1-5-26-5 26-12-1Z"/>
    <path fill="var(--cut)" d="M15 4q9 1 18 0l1 4q-10 1-20 0Z"/>
    <path stroke="var(--cut)" d="M24 9v9M10 19l7 1-2 13-8-1ZM38 19l-7 1 2 13 8-1ZM9 24l7 1m16 0 7-1"/>
  </>,
  outfits: <>
    <path d="M14 11Q8 13 2 31l6 5 5-8-1 15 24 0-1-15 5 8 6-5Q40 13 34 11"/>
    <path fill="var(--cut)" d="M19 15h10v28H19Z"/>
    <path d="M21 17C-15-3 63-3 27 17Q26 14 34 9C34 4 14 4 14 9Q22 14 21 17Z" fillRule="evenodd"/>
    <path fill="none" strokeWidth="2" d="M17 16v9m14-9v9M13 37l4-6m14 0 4 6M3 29l6 4m30 0 6-4"/>
  </>,
  footwear: <>
    <path d="M4 33q0-6 9-7 10-1 14-17l6 2 1 4q5 1 9-1l1 21Q21 42 4 36Z"/>
    <path fill="var(--cut)" d="M4 32q8 4 25 0l15-2 1 6-12 2-2-1-9 3Q2 42 4 32ZM15 26q7-3 12-17l6 2q-3 14-13 19Z"/>
    <path fill="none" strokeWidth="2" d="M18 23l5 3m-2-7 5 2m-2-6 5 2"/>
  </>,
  accessories: <>
    <ellipse cx="24" cy="18" rx="21" ry="6" fill="var(--cut)"/>
    <path d="M3 18a21 6 0 0 0 42 0v6a21 6 0 0 1-42 0Z"/>
    <rect x="20" y="23" width="8" height="7" rx="1.5" fill="var(--cut)"/>
    <path d="M24 30v3l-3 4 3 5 3-5-3-4"/>
  </>,
  presets: <>
    <path d="m24 23 17 9-17 10-17-10Z" opacity=".6"/>
    <path d="m24 15 17 9-17 10-17-10Z" stroke="var(--cut)" strokeWidth="2"/>
    <path d="m24 6 17 9-17 10L7 15Z"/>
  </>,
  body: <>
    <path d="M19 13v3c-1 5-12 1-13 10L2 43h7l5-14q5 8 2 14h16q-3-6 2-14l5 14h7l-4-17c-1-9-12-5-13-10v-3"/>
    <path d="M19 9C18 0 30 0 29 9q-1 7-5 7t-5-7Z"/>
    <path fill="none" d="m16 19 8 4 8-4M24 23v20M15 31q9-3 18 0M12 21l2 8m22-8-2 8"/>
  </>,
  face: <>
    <path d="M10 24Q0 20 9 32l4 1m25-9q10-4 1 8l-4 1"/>
    <path d="M24 4C8 4 6 18 11 28q2 9 13 15 11-6 13-15C42 18 40 4 24 4Z"/>
    <path fill="none" d="M24 5v37M10 26q14 2 28 0"/>
  </>,
  hair: <g stroke="none">
    <path d="M29 11Q25 2 14 5l9 5C11 9 10 20 1 21q6 1 11-3L2 29l7-2-2 11 6-9q0 8 6 15l-2-15 5 9q-2-10 5-17l1 10 5-16q6 11 2 20l5-6-4 14q9-8 7-21l4 1-8-10q-5-7-10-2Z"/>
    <path fill="var(--cut)" d="M10 29q4-15 16-16-9 4-16 16m7 2q1-12 12-17-8 7-12 17m15-18q10 1 9 14-2-10-9-14"/>
  </g>,
  eyes: <g stroke="none">
    <path d="M4 19Q15 5 43 12 17 9 4 19M3 33q12-19 37-16l5-1-4 4 6-1-9 10 2-6Q20 18 3 33"/>
    <path d="M10 31q11-8 26-7-2 15-14 15-9 0-12-8"/>
    <path fill="var(--cut)" d="M15 28q8-4 16-4-1 14-9 14-5 0-7-10"/>
    <circle cx="22" cy="29" r="3.1" fill="var(--shine)"/>
  </g>,
  skin: <>
    <path d="M24 4C20 13 10 21 10 30a14 14 0 0 0 28 0C38 21 28 13 24 4Z"/>
    <path fill="var(--shine)" opacity=".55" stroke="none" d="M24 6 14 22q8 5 16-7Zm-13 23q12 7 24-6-5 14-23 11Z"/>
  </>,
  details: <path stroke="none" d="M6 26Q16 9 35 7 20 14 6 26m-2 16 9-16q9 0 21-10L21 31Q14 31 4 42m18-1 14-20 9-4-8 12Z"/>,
};
export type CharacterTab = keyof typeof shapes;
export function CharacterIcon({tab}:{tab:CharacterTab}) {
  const id=React.useId();
  return <svg aria-hidden="true" viewBox="0 0 48 48" className="character-glyph">
    <defs><linearGradient id={id} x2="0" y2="1">
      <stop stopColor="var(--shine)"/><stop offset="1" stopColor="var(--violet)"/>
    </linearGradient></defs>
    <g stroke="var(--shine)" strokeWidth="1.35" strokeLinejoin="round" fill={`url(#${id})`}>{shapes[tab]}</g>
  </svg>;
}
