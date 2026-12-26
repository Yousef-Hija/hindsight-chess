/** Coach portraits: four chess pieces with faces, drawn in ink and bone like the rest of the app. 100 x 100 each. */
import type { CoachId } from '@/core/coach/voices';

const INK = '#211d1b';
const BONE = '#f3eee4';
const stroke = (color: string, w: number) => `fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

const HORSE = 'M24 102C24 84 40 76 46 62C38 66 32 65 27 71C21 78 10 75 7 66C4 60 8 54 11 49C16 40 21 34 24 25C27 17 33 13 39 11L41 -3L53 7C78 9 95 31 93 62C92 77 86 89 85 102Z';

export const COACH_ART: Record<CoachId, string> = {
  // An old knight with reading glasses and a grey mane.
  marlow:
    `<rect width="100" height="100" fill="#4b443f"/>` +
    `<path d="${HORSE}" transform="translate(6 10) scale(.93)" fill="${BONE}"/>` +
    `<path d="M57 17C79 19 94 40 92.5 68C91.6 82 86 93 85 106H68C74 90 82 76 81 60C80 42 71 27 57 17Z" fill="#b9b0a2"/>` +
    `<path d="M66 27C74 35 79 47 79.500 60M61 24C65 28 69 33 71 38" ${stroke('#8d8477', 2.6)}/>` +
    `<circle cx="39" cy="40" r="11.500" fill="#fffdf8" stroke="${INK}" stroke-width="3.600"/>` +
    `<path d="M50.500 38.500L66 33.500M27.800 42.500C25.500 41.500 23.500 41.800 22 43.500" ${stroke(INK, 3.6)}/>` +
    `<path d="M33.500 39.500C36 36.800 41.500 36.800 44.500 39.500" ${stroke(INK, 3)}/><circle cx="39" cy="42.200" r="3.700" fill="${INK}"/>` +
    `<path d="M29 25.500C33 22 39 21.500 43 24" ${stroke('#8d8477', 4)}/>` +
    `<circle cx="18.500" cy="62.500" r="2.200" fill="${INK}"/><path d="M18 73.500C23 73 27 71 30.500 67.500" ${stroke(INK, 3)}/>`,
  // A small pawn with a very big smile.
  pip:
    `<rect width="100" height="100" fill="#cfc6b6"/>` +
    `<path d="M20 104C24 92 36 87 38 73H62C64 87 76 92 80 104Z" fill="${INK}"/><rect x="27" y="68" width="46" height="9" rx="4.500" fill="${INK}"/>` +
    `<circle cx="50" cy="42" r="30" fill="${INK}"/>` +
    `<ellipse cx="39" cy="38" rx="8.200" ry="9.600" fill="${BONE}"/><ellipse cx="61" cy="38" rx="8.200" ry="9.600" fill="${BONE}"/>` +
    `<circle cx="41" cy="39.500" r="4.700" fill="${INK}"/><circle cx="59" cy="39.500" r="4.700" fill="${INK}"/><circle cx="42.600" cy="37.500" r="1.600" fill="${BONE}"/><circle cx="60.600" cy="37.500" r="1.600" fill="${BONE}"/>` +
    `<path d="M36 53C40 64 60 64 64 53Z" fill="${BONE}"/><path d="M33 24.500C35.500 22 39 21.500 42 22.500M58 22.500C61 21.500 64.500 22 67 24.500" ${stroke(BONE, 2.6)}/>`,
  // A queen who has seen better games.
  sable:
    `<rect width="100" height="100" fill="#8f877b"/>` +
    `<path d="M23 104C27 92 33 84 33 74H67C67 84 73 92 77 104Z" fill="${INK}"/>` +
    `<path d="M13 27L27 44L30 18L43 39L50 12L57 39L70 18L73 44L87 27L76 66C73 77 27 77 24 66Z" fill="${INK}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>` +
    `<circle cx="13" cy="24" r="5" fill="${INK}"/><circle cx="30" cy="14.500" r="5" fill="${INK}"/><circle cx="50" cy="9.500" r="5.500" fill="${INK}"/><circle cx="70" cy="14.500" r="5" fill="${INK}"/><circle cx="87" cy="24" r="5" fill="${INK}"/>` +
    `<path d="M31 51H47C47 57 43.500 60 39 60C34.500 60 31 57 31 51Z" fill="${BONE}"/><path d="M53 51H69C69 57 65.500 60 61 60C56.500 60 53 57 53 51Z" fill="${BONE}"/>` +
    `<circle cx="41.500" cy="54" r="3.600" fill="${INK}"/><circle cx="63.500" cy="54" r="3.600" fill="${INK}"/>` +
    `<path d="M29 51H48.500M51.500 51H71M31 45.500L45 47.500M69 42.500L56 46" ${stroke(BONE, 2.4)}/>` +
    `<path d="M41 67.500C48 69.500 55 68.500 60.500 64.500" ${stroke(BONE, 2.8)}/><circle cx="66.500" cy="64.500" r="1.500" fill="${BONE}"/>`,
  // A rook with a monocle and no small talk.
  ledger:
    `<rect width="100" height="100" fill="#2f2a27"/>` +
    `<path d="M25 104C28 90 29 72 29 52H71C71 72 72 90 75 104Z" fill="${BONE}"/>` +
    `<path d="M17 12H32V22H42V12H58V22H68V12H83V38L73 49H27L17 38Z" fill="${BONE}"/>` +
    `<path d="M73 13.500H83V38L73 49H62C70 42 73 34 73 26ZM62 52H71C71 72 72 90 75 104H64C62.500 88 62 70 62 52Z" fill="#c4bbab"/>` +
    `<path d="M29 50.500H71" ${stroke(INK, 2.6)}/>` +
    `<rect x="35.500" y="60" width="9" height="6.500" rx="1.500" fill="${INK}"/><rect x="55.500" y="60" width="9" height="6.500" rx="1.500" fill="${INK}"/>` +
    `<path d="M33.500 56H46.500M53.500 56H66.500" ${stroke(INK, 2.8)}/>` +
    `<circle cx="60" cy="63.200" r="8.600" ${stroke(INK, 2.4)}/><path d="M67.500 68C70 76 69 84 66 92" ${stroke(INK, 1.8)}/>` +
    `<path d="M41 79.500H58" ${stroke(INK, 3.2)}/>`,
};
