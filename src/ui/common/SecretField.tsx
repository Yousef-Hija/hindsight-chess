/** A field for a password, with a button that shows what was typed. */
import { useState, type ComponentProps, type ReactNode } from 'react';
import { Icon } from './Icon';

/** For password managers, which want to know whose password it is. */
export const Whose = ({ name }: { name: string }) => <input type="text" autoComplete="username" value={name} readOnly hidden />;

interface Props extends Omit<ComponentProps<'input'>, 'type' | 'value' | 'onChange'> {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: ReactNode;
}

export function SecretField({ id, label, value, onChange, hint, ...rest }: Props) {
  const [shown, setShown] = useState(false);
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <div className="relative">
        <input id={id} type={shown ? 'text' : 'password'} className="field pr-12!" value={value} autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => onChange(e.target.value)} {...rest} />
        <button type="button" className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-md text-muted hover:text-ink aria-pressed:text-ink" aria-label="Show what is typed" title="Show what is typed" aria-pressed={shown} onClick={() => setShown(!shown)}><Icon name="eye" /></button>
      </div>
      {hint && <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">{hint}</p>}
    </div>
  );
}
