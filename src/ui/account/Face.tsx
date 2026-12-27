/** Pictures of accounts: a white piece on a colour, or a photo. */
import type { PieceChar } from '@/core/chess/position';
import type { Face as FaceData } from '@/db/space';
import { SILHOUETTES } from '@/ui/board/pieces/silhouettes';

/** White stands out from every one of them. */
export const FACE_COLORS: [name: string, color: string][] = [
  ['Green', '#5d8a3a'], ['Teal', '#22837b'], ['Blue', '#3474bd'], ['Purple', '#7a55c4'], ['Pink', '#bd4682'], ['Red', '#c0453c'], ['Orange', '#b9661a'], ['Grey', '#6c6864'],
];
export const FACE_PIECES: [piece: PieceChar, name: string][] = [['n', 'Knight'], ['k', 'King'], ['q', 'Queen'], ['r', 'Rook'], ['b', 'Bishop'], ['p', 'Pawn']];

/** A picture to begin with, different for most people. */
export function anyFace(rnd = Math.random): FaceData {
  return { piece: FACE_PIECES[Math.floor(rnd() * FACE_PIECES.length)][0], color: FACE_COLORS[Math.floor(rnd() * (FACE_COLORS.length - 1))][1] };
}

export function Face({ face, size = 40, className = '' }: { face: FaceData; size?: number; className?: string }) {
  if (face.photo) return <img src={face.photo} width={size} height={size} alt="" className={`shrink-0 rounded-lg object-cover ${className}`} style={{ width: size, height: size }} />;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" className={`shrink-0 rounded-lg ${className}`}>
      <rect width="100" height="100" fill={face.color} />
      <path d={SILHOUETTES[face.piece]} transform="translate(50 50) scale(.8) translate(-50 -49)" fill="#fff" />
    </svg>
  );
}

/** Whoever isn't signed in. */
export const NoFace = ({ size = 40, className = '' }: { size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" className={`shrink-0 rounded-lg ${className}`}>
    <rect width="100" height="100" fill="var(--button)" />
    <path d={SILHOUETTES.p} transform="translate(50 50) scale(.8) translate(-50 -53)" fill="var(--faint)" />
  </svg>
);

const SIDE = 160;

/** Cuts the middle out of a picture and makes it small enough to keep. */
export async function photoOf(file: Blob): Promise<string> {
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error('This file is not a picture that the browser can read');
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  const side = Math.min(image.width, image.height);
  const pen = canvas.getContext('2d')!;
  // Whatever is see-through becomes white, not black.
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, SIDE, SIDE);
  pen.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIDE, SIDE);
  image.close();
  return canvas.toDataURL('image/jpeg', 0.86);
}
