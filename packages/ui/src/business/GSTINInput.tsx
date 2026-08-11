'use client';

import { CheckCircle, XCircle } from 'lucide-react';
import * as React from 'react';
import { cn } from '../cn';
import { Input } from '../primitives/input';
import { isGSTINChecksumValid, isValidGSTIN } from '../utils/formatGSTIN';

type ValidationState = 'idle' | 'valid' | 'invalid';

interface GSTINInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Called with validation result whenever the GSTIN format is complete (15 chars) */
  onValidation?: (valid: boolean, gstin: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  name?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
}

/**
 * GSTINInput — 15-char GSTIN field with live format + checksum validation.
 *
 * Shows green check when valid, red X when format/checksum fails.
 * Validation is offline (no API call). Use @rapidcircuitry/gst for GSTN API lookup.
 *
 * @example
 * <GSTINInput value={gstin} onChange={setGstin} onValidation={(ok) => setValid(ok)} />
 */
export function GSTINInput({
  value,
  onChange,
  onValidation,
  placeholder = '36AAJCC4328F1ZR',
  disabled = false,
  className,
  id,
  name,
  'aria-label': ariaLabel = 'GSTIN',
  'aria-describedby': ariaDescribedBy,
}: GSTINInputProps) {
  const [validationState, setValidationState] = React.useState<ValidationState>('idle');

  const validate = React.useCallback(
    (gstin: string) => {
      if (!gstin) {
        setValidationState('idle');
        return;
      }
      if (gstin.length < 15) {
        // Incomplete — accessibility-correct: mark as invalid so aria-invalid="true"
        setValidationState('invalid');
        return;
      }
      const formatOk = isValidGSTIN(gstin);
      const checksumOk = formatOk && isGSTINChecksumValid(gstin);
      const valid = formatOk && checksumOk;
      setValidationState(valid ? 'valid' : 'invalid');
      onValidation?.(valid, gstin);
    },
    [onValidation],
  );

  React.useEffect(() => {
    validate(value);
  }, [value, validate]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.currentTarget.value
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 15);
    onChange(raw);
    validate(raw);
  };

  const endAdornment =
    validationState === 'valid' ? (
      <CheckCircle className="h-4 w-4 text-success" aria-label="Valid GSTIN" role="img" />
    ) : validationState === 'invalid' && value.length === 15 ? (
      <XCircle className="h-4 w-4 text-destructive" aria-label="Invalid GSTIN" role="img" />
    ) : null;

  return (
    <Input
      id={id}
      name={name}
      type="text"
      value={value}
      placeholder={placeholder}
      disabled={disabled}
      maxLength={15}
      className={cn(
        'font-mono tracking-wider uppercase',
        validationState === 'valid' && 'border-success focus-visible:ring-success',
        validationState === 'invalid' && 'border-destructive focus-visible:ring-destructive',
        className,
      )}
      endAdornment={endAdornment}
      aria-label={ariaLabel}
      aria-describedby={ariaDescribedBy}
      aria-invalid={validationState === 'invalid'}
      onChange={handleChange}
    />
  );
}
