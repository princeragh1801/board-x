import type { SVGProps } from 'react';

/** Small inline icon set (stroke icons, 24×24). Decorative: buttons carry the accessible label. */
const paths: Record<string, string> = {
  chevronLeft: 'M15 18l-6-6 6-6',
  chevronRight: 'M9 18l6-6-6-6',
  chevronUp: 'M18 15l-6-6-6 6',
  chevronDown: 'M6 9l6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  pages: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  more: 'M12 6h.01M12 12h.01M12 18h.01',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  close: 'M6 6l12 12M18 6L6 18',
  arrowLeft: 'M19 12H5M11 18l-6-6 6-6',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  pen: 'M4 20l4-1L19 8a2.1 2.1 0 00-3-3L5 16l-1 4zM14 7l3 3',
  highlighter: 'M9 11l-5 5v4h4l5-5M9 11l6-6 4 4-6 6M9 11l4 4M4 20h16',
  eraser: 'M7 20h13M4.5 14.5l9-9a2 2 0 012.8 0l3.2 3.2a2 2 0 010 2.8L13 18H8z',
  select: 'M5 3l14 8-6 2-2 6z',
  hand: 'M8 13V5.5a1.5 1.5 0 013 0V12M11 11V4a1.5 1.5 0 013 0v7M14 11V5.5a1.5 1.5 0 013 0V14a6 6 0 01-6 6h-1a6 6 0 01-5-2.7L3.5 14a1.5 1.5 0 012.5-1.6L8 15',
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  rectangle: 'M4 6h16v12H4z',
  ellipse: 'M12 5c4.4 0 8 3.1 8 7s-3.6 7-8 7-8-3.1-8-7 3.6-7 8-7z',
  diamond: 'M12 3l9 9-9 9-9-9z',
  arrow: 'M5 19L19 5M10 5h9v9',
  line: 'M5 19L19 5',
  laser:
    'M12 12m-3 0a3 3 0 106 0 3 3 0 10-6 0M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3',
  redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3',
  shapes: 'M3 13h8v8H3zM17 3l4.5 8h-9zM17 14a3.5 3.5 0 110 7 3.5 3.5 0 010-7z',
  search: 'M11 4a7 7 0 110 14 7 7 0 010-14zM20 20l-4-4',
  grip: 'M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01',
  grid: 'M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z',
  shade: 'M4 4h16v9H4zM4 13l8 3 8-3M12 16v4',
  spotlight: 'M12 12m-4 0a4 4 0 108 0 4 4 0 10-8 0M3 3l5 5M21 3l-5 5M3 21l5-5M21 21l-5-5',
  magnifier: 'M10 4a6 6 0 110 12 6 6 0 010-12zM20 20l-5.5-5.5M10 7v6M7 10h6',
  reveal: 'M4 5h12v10H4zM8 9h12v10H8z',
  resize: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  import: 'M12 3v12M7 10l5 5 5-5M4 17v3h16v-3',
  restore: 'M3 12a9 9 0 109-9 9.7 9.7 0 00-6.7 2.8L3 8M3 3v5h5',
  timer: 'M12 8v5l3 2M10 2h4M12 4a9 9 0 110 18 9 9 0 010-18z',
  stopwatch: 'M12 9v4M10 2h4M19 6l-1.5 1.5M12 5a8 8 0 110 16 8 8 0 010-16z',
  spinner: 'M12 3a9 9 0 110 18 9 9 0 010-18zM12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4',
  dice: 'M5 4h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1zM8.5 8.5h.01M15.5 15.5h.01M12 12h.01M15.5 8.5h.01M8.5 15.5h.01',
  namePicker:
    'M12 3a4 4 0 110 8 4 4 0 010-8zM4 21a8 8 0 0116 0M18 3l1 2 2 .3-1.5 1.4.4 2.1-1.9-1-1.9 1 .4-2.1L15 5.3l2-.3z',
  groups:
    'M8 4a3 3 0 110 6 3 3 0 010-6zM16 4a3 3 0 110 6 3 3 0 010-6zM2 20a6 6 0 0112 0M10 20a6 6 0 0112 0',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  minus: 'M5 12h14',
  play: 'M7 4l13 8-13 8z',
  pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
  school: 'M3 9l9-5 9 5-9 5zM7 11v5c0 1.7 2.2 3 5 3s5-1.3 5-3v-5M21 9v6',
  college: 'M4 19V6a2 2 0 012-2h12v15H6a2 2 0 00-2 2 2 2 0 002 2h12M8 8h6M8 12h4',
  business: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  mode: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4',
  check: 'M5 12l5 5 9-10',
  language: 'M4 5h8M8 3v2M5 5c0 4 3 7 7 8M11 5c-1 4-4 7-7 8M13 21l4-9 4 9M14.5 18h5',
  speaker: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11',
  accessibility: 'M12 3a2 2 0 110 4 2 2 0 010-4zM5 8l7 2 7-2M12 10v4M9 21l3-7 3 7',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  folder: 'M3 6h6l2 2h10v11H3z',
  filePdf: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h4',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  install: 'M12 3v11M7 9l5 5 5-5M5 17v3h14v-3',
  follow: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 9a3 3 0 110 6 3 3 0 010-6z',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2v2M18 18h2v2h-2z',
  join: 'M10 17l5-5-5-5M15 12H3M14 4h5a1 1 0 011 1v14a1 1 0 01-1 1h-5',
  quiz: 'M9 9a3 3 0 115 2c-1 .6-2 1.2-2 2.5M12 17h.01M12 3a9 9 0 110 18 9 9 0 010-18z',
  phone: 'M8 2h8a1 1 0 011 1v18a1 1 0 01-1 1H8a1 1 0 01-1-1V3a1 1 0 011-1zM11 18h2',
  zones: 'M3 4h8v16H3zM13 4h8v16h-8z',
  record: 'M12 3a9 9 0 110 18 9 9 0 010-18zM12 8a4 4 0 110 8 4 4 0 010-8z',
  equation: 'M4 5h7M7.5 5v0M4 12l3 7 4-14h9M14 13l5 5M19 13l-5 5',
  grapher: 'M4 3v18h17M7 16c2-8 4-10 6-6s4 2 6-5',
  ruler: 'M3 15l12-12 6 6-12 12zM7 11l2 2M10 8l2 2M13 5l2 2',
  protractor: 'M3 18a9 9 0 0118 0zM12 18l5-6M7 18a5 5 0 0110 0',
  compass: 'M12 3v3M12 6l-6 15M12 6l6 15M8 15h8',
  sticky: 'M4 4h16v11l-5 5H4zM15 20v-5h5',
  templates: 'M3 4h18v16H3zM3 9h18M10 9v11',
  voting:
    'M7 8a2 2 0 110 4 2 2 0 010-4zM17 8a2 2 0 110 4 2 2 0 010-4zM12 14a2 2 0 110 4 2 2 0 010-4z',
  trophy: 'M7 4h10v5a5 5 0 01-10 0zM7 6H4a3 3 0 003 4M17 6h3a3 3 0 01-3 4M12 14v4M8 20h8',
  streak: 'M12 3c1 4 5 6 5 11a5 5 0 01-10 0c0-3 2-4 2-7 1.5 1 2 2.5 2 4 1-2 1-5 1-8z',
  smartShapes: 'M4 15c2-6 5-2 7-6M14 4h6v6h-6zM14 14l3 6 3-6zM3 21l3-3',
  handwriting: 'M3 17c3-5 4 1 6-3s3 1 5-2M4 21h16M15 4l5 5-8 8H7v-5z',
  mic: 'M12 3a3 3 0 013 3v6a3 3 0 01-6 0V6a3 3 0 013-3zM5 11a7 7 0 0014 0M12 18v3M8 21h8',
  attendance: 'M9 3h6v3H9zM7 4.5H5V21h14V4.5h-2M8.5 13.5l2.5 2.5 4.5-4.5',
  share:
    'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  alignLeft: 'M4 6h16M4 10h10M4 14h16M4 18h10',
  alignCenter: 'M4 6h16M7 10h10M4 14h16M7 18h10',
  alignRight: 'M4 6h16M10 10h10M4 14h16M10 18h10',
  lineSolid: 'M4 12h16',
  lineDashed: 'M3 12h4M10 12h4M17 12h4',
  lineDotted: 'M4 12h.01M8 12h.01M12 12h.01M16 12h.01M20 12h.01',
  noFill: 'M5 5h14v14H5zM5 19L19 5',
  toFront: 'M12 20V9M7 14l5-5 5 5M5 4h14',
  toBack: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  arrowEnd: 'M4 12h16M14 6l6 6-6 6',
  arrowStart: 'M20 12H4M10 6l-6 6 6 6',
  arrowBoth: 'M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4',
  arrowNone: 'M4 12h16',
  cornersRound: 'M5 20v-8a7 7 0 0 1 7-7h7',
  cornersSharp: 'M5 20V5h14',
  bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z',
  italic: 'M10 5h8M6 19h8M14 5l-4 14',
  underline: 'M7 4v6a5 5 0 0 0 10 0V4M5 20h14',
  strike:
    'M16 6.5A4 3 0 0 0 12 4c-2.5 0-4 1.3-4 3 0 1.5 1 2.4 3 3M4 12h16M8 17.5A4 3 0 0 0 12 20c2.5 0 4-1.3 4-3 0-.8-.3-1.5-.9-2',
  toolbarMinimize: 'M5 12h14',
  toolbarExpand: 'M4 4h16v16H4zM8 8h8M8 12h8M8 16h8',
  palette:
    'M12 3a9 9 0 1 0 0 18c1.1 0 1.5-.8 1.5-1.5 0-.9-.7-1.3-.7-2.1 0-.9.7-1.4 1.6-1.4H17a4 4 0 0 0 4-4c0-4.9-4-9-9-9zM7.5 11.5h.01M10 7.5h.01M14.5 7.5h.01M17 11h.01',
  recap: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  camera:
    'M4 7h3l2-3h6l2 3h3a1 1 0 011 1v11a1 1 0 01-1 1H4a1 1 0 01-1-1V8a1 1 0 011-1zM12 10a3.5 3.5 0 110 7 3.5 3.5 0 010-7z',
};

export type IconName = keyof typeof paths;

export function Icon({ name, ...props }: { name: IconName } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={24}
      height={24}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-icon={name}
      {...props}
    >
      <path d={paths[name]} />
    </svg>
  );
}
