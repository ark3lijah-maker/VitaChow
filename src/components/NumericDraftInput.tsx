import { useEffect, useState, type InputHTMLAttributes } from 'react';

interface NumericDraftInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number;
  onCommit: (nextValue: number) => void;
  onDraftChange?: (nextValue: number) => void;
  min?: number;
  max?: number;
  allowDecimals?: boolean;
}

/**
 * Unobstructed numeric typing input:
 * Allows users to freely delete, clear, and edit digits without cursor jumping or forced overrides
 * during typing. Parses, validates, and clamps cleanly only on blur or Enter.
 */
export function NumericDraftInput({
  value,
  onCommit,
  onDraftChange,
  min = 0,
  max = 999999,
  allowDecimals = true,
  className = '',
  onBlur,
  onKeyDown,
  ...rest
}: NumericDraftInputProps) {
  const [draft, setDraft] = useState<string>(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commitDraft = () => {
    const cleaned = draft.trim();
    if (cleaned === '') {
      setDraft(String(value));
      return;
    }
    const parsed = allowDecimals ? parseFloat(cleaned) : parseInt(cleaned, 10);
    if (Number.isNaN(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, parsed));
    setDraft(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode={allowDecimals ? 'decimal' : 'numeric'}
      value={draft}
      onFocus={(e) => {
        setFocused(true);
        rest.onFocus?.(e);
      }}
      onChange={(e) => {
        // Allow free typing, deleting, and intermediate decimal states like "" or "12."
        const next = e.target.value;
        const regex = allowDecimals ? /^-?\d*\.?\d*$/ : /^-?\d*$/;
        if (regex.test(next)) {
          setDraft(next);
          const cleaned = next.trim();
          if (cleaned !== '' && cleaned !== '.' && cleaned !== '-') {
            const parsed = allowDecimals ? parseFloat(cleaned) : parseInt(cleaned, 10);
            if (!Number.isNaN(parsed)) {
              onDraftChange?.(Math.max(min, Math.min(max, parsed)));
            }
          }
        }
      }}
      onBlur={(e) => {
        setFocused(false);
        commitDraft();
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitDraft();
          (e.currentTarget as HTMLInputElement).blur();
        }
        onKeyDown?.(e);
      }}
      className={className}
    />
  );
}
