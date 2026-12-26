/** A round well that opens the colour picker of the device. */
export function ColorWell({ label, value, onChange, size = 34 }: { label: string; value: string; onChange: (color: string) => void; size?: number }) {
  return (
    <input type="color" aria-label={label} title={label} value={value} onChange={(e) => onChange(e.target.value)}
      className="shrink-0 cursor-pointer appearance-none rounded-full border-2 border-[var(--input-edge)] bg-transparent p-0 [&::-moz-color-swatch]:rounded-full [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
      style={{ width: size, height: size }} />
  );
}

/** A few colours to tap, and a well for any other. */
export function ColorChoice({ legend, value, colors, onChange, auto }: { legend: string; value: string; colors: readonly [name: string, color: string][]; onChange: (color: string) => void; /** Name of the choice that stands for "no colour of its own". */ auto?: string }) {
  const own = value !== '' && !colors.some(([, c]) => c === value);
  return (
    <fieldset className="py-2">
      <legend className="label">{legend}</legend>
      <div className="flex flex-wrap items-center gap-2">
        {auto && <button type="button" className="chip" aria-pressed={value === ''} onClick={() => onChange('')}>{auto}</button>}
        {colors.map(([name, color]) => (
          <button key={color} type="button" aria-label={name} title={name} aria-pressed={value === color} onClick={() => onChange(color)}
            className="size-[34px] rounded-full ring-offset-2 ring-offset-[var(--panel)] aria-pressed:ring-3 aria-pressed:ring-ink" style={{ background: color }} />
        ))}
        <span className={`flex items-center gap-2 text-sm text-muted ${own ? 'font-semibold text-ink' : ''}`}><ColorWell label={`${legend}, any colour`} value={value || colors[0][1]} onChange={onChange} />Any colour</span>
      </div>
    </fieldset>
  );
}
