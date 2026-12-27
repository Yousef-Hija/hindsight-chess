import { useRef, useState } from 'react';
import type { Face as FaceData } from '@/db/space';
import { Icon } from '@/ui/common/Icon';
import { Face, FACE_COLORS, FACE_PIECES, photoOf } from './Face';

/** A piece, a colour, or a photo of one's own. */
export function FacePicker({ face, onChange }: { face: FaceData; onChange: (face: FaceData) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { photo, ...drawn } = face;
  return (
    <div className="flex flex-wrap items-start gap-4">
      <Face face={face} size={84} />
      <div className="grid min-w-52 flex-1 gap-2.5">
        <div role="group" aria-label="Piece" className="flex flex-wrap gap-1.5">
          {FACE_PIECES.map(([piece, name]) => (
            <button key={piece} type="button" className="swatch rounded-lg" aria-label={name} title={name} aria-pressed={!photo && drawn.piece === piece} onClick={() => onChange({ ...drawn, piece })}><Face face={{ piece, color: drawn.color }} size={34} /></button>
          ))}
        </div>
        <div role="group" aria-label="Colour" className="flex flex-wrap gap-1.5">
          {FACE_COLORS.map(([name, color]) => (
            <button key={color} type="button" className="swatch rounded-lg" aria-label={name} title={name} aria-pressed={!photo && drawn.color === color} onClick={() => onChange({ ...drawn, color })}><span className="block size-7 rounded-lg" style={{ background: color }} /></button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn min-h-9!" onClick={() => file.current?.click()}><Icon name="image" size={18} />{photo ? 'Another photo' : 'Use a photo'}</button>
          {photo && <button type="button" className="btn btn-quiet min-h-9!" onClick={() => onChange(drawn)}>Remove the photo</button>}
          <input ref={file} type="file" accept="image/*" aria-label="Photo" tabIndex={-1} className="hidden"
            onChange={(e) => {
              const [chosen] = e.target.files ?? [];
              e.target.value = '';
              setProblem(null);
              if (chosen) photoOf(chosen).then((photo) => onChange({ ...drawn, photo })).catch((x: Error) => setProblem(`${x.message}.`));
            }} />
        </div>
        {problem && <p role="alert" className="text-sm text-danger">{problem}</p>}
      </div>
    </div>
  );
}
