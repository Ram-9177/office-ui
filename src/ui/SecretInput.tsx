import { Eye, EyeOff } from 'lucide-react';
import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { field } from './words';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'id'> & {
  /** The words above the box. */
  label: ReactNode;
  /** What the box holds, in the eye's words: "password", "API key", "client secret". */
  what?: string;
};

/**
 * A password or key box with an eye: the person can see what they typed or pasted before they send
 * it, and hide it again. It never shows by itself, and nothing of it is kept. The eye sits beside
 * the box, outside its label, so a screen reader names the box by its label alone.
 */
export function SecretInput({ label, what = 'password', className, ...rest }: Props) {
  const [shown, setShown] = useState(false);
  const id = useId();
  return (
    <div className="flex flex-col gap-1 text-lg font-semibold">
      <label htmlFor={id}>{label}</label>
      <div className="relative flex">
        <input
          {...rest}
          id={id}
          type={shown ? 'text' : 'password'}
          className={`${className ?? field} w-full pr-14`}
        />
        <button
          type="button"
          aria-pressed={shown}
          aria-label={`${shown ? 'Hide' : 'Show'} the ${what}`}
          title={`${shown ? 'Hide' : 'Show'} the ${what}`}
          className="absolute inset-y-0 right-0 flex min-h-11 w-12 items-center justify-center rounded-r-xl text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-blue"
          onClick={() => setShown((now) => !now)}
        >
          {shown ? <EyeOff aria-hidden size={22} /> : <Eye aria-hidden size={22} />}
        </button>
      </div>
    </div>
  );
}
