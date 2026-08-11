'use client';

import { StateSelect } from '@/components/shared/StateSelect';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Controller, useFormContext } from 'react-hook-form';

/**
 * AddressFields — generic address block integrated with react-hook-form.
 *
 * Takes a `prefix` so it can be used for both billing and shipping addresses
 * in the same form without field name collisions.
 *
 * Designed to be reused by the Vendor form (SPRINT_01 US-03).
 *
 * @example
 *   <AddressFields prefix="billingAddress" legend="Billing address" />
 *   <AddressFields prefix="shippingAddress" legend="Shipping address" />
 */

export type AddressPrefix = 'billingAddress' | 'shippingAddress';

interface AddressFieldsProps {
  prefix: AddressPrefix;
  legend: string;
  /** When true the entire fieldset is shown read-only */
  readOnly?: boolean;
}

function fieldName(prefix: AddressPrefix, key: string): string {
  return `${prefix}.${key}`;
}

export function AddressFields({ prefix, legend, readOnly = false }: AddressFieldsProps) {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext();

  const stateCodeField = fieldName(prefix, 'stateCode');

  function getError(key: string): string | undefined {
    const group = errors[prefix] as Record<string, { message?: string }> | undefined;
    return group?.[key]?.message;
  }

  return (
    <fieldset className="space-y-4 rounded-lg border border-border bg-muted/30 p-4">
      <legend className="px-1 text-sm font-medium text-foreground">{legend}</legend>

      {/* Line 1 */}
      <div className="space-y-1">
        <Label htmlFor={`${prefix}-line1`}>
          Address line 1{' '}
          <span aria-hidden="true" className="text-destructive">
            *
          </span>
        </Label>
        <Input
          id={`${prefix}-line1`}
          placeholder="Plot / Building / Street"
          readOnly={readOnly}
          aria-invalid={!!getError('line1')}
          aria-describedby={getError('line1') ? `${prefix}-line1-err` : undefined}
          {...register(fieldName(prefix, 'line1'))}
        />
        {getError('line1') && (
          <p id={`${prefix}-line1-err`} className="text-xs text-destructive" role="alert">
            {getError('line1')}
          </p>
        )}
      </div>

      {/* Line 2 */}
      <div className="space-y-1">
        <Label htmlFor={`${prefix}-line2`}>Address line 2</Label>
        <Input
          id={`${prefix}-line2`}
          placeholder="Area / Locality (optional)"
          readOnly={readOnly}
          {...register(fieldName(prefix, 'line2'))}
        />
      </div>

      {/* City + Pincode */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`${prefix}-city`}>
            City{' '}
            <span aria-hidden="true" className="text-destructive">
              *
            </span>
          </Label>
          <Input
            id={`${prefix}-city`}
            placeholder="City"
            readOnly={readOnly}
            aria-invalid={!!getError('city')}
            aria-describedby={getError('city') ? `${prefix}-city-err` : undefined}
            {...register(fieldName(prefix, 'city'))}
          />
          {getError('city') && (
            <p id={`${prefix}-city-err`} className="text-xs text-destructive" role="alert">
              {getError('city')}
            </p>
          )}
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${prefix}-pincode`}>
            Pincode{' '}
            <span aria-hidden="true" className="text-destructive">
              *
            </span>
          </Label>
          <Input
            id={`${prefix}-pincode`}
            placeholder="6-digit pincode"
            inputMode="numeric"
            maxLength={6}
            readOnly={readOnly}
            aria-invalid={!!getError('pincode')}
            aria-describedby={getError('pincode') ? `${prefix}-pincode-err` : undefined}
            {...register(fieldName(prefix, 'pincode'))}
          />
          {getError('pincode') && (
            <p id={`${prefix}-pincode-err`} className="text-xs text-destructive" role="alert">
              {getError('pincode')}
            </p>
          )}
        </div>
      </div>

      {/* State + Country */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`${prefix}-stateCode`}>
            State{' '}
            <span aria-hidden="true" className="text-destructive">
              *
            </span>
          </Label>
          <Controller
            control={control}
            name={stateCodeField}
            render={({ field }) => (
              <StateSelect
                value={field.value ?? ''}
                onValueChange={(code) => field.onChange(code)}
                includeOtherTerritory
                disabled={readOnly}
              />
            )}
          />
          {getError('stateCode') && (
            <p className="text-xs text-destructive" role="alert">
              {getError('stateCode')}
            </p>
          )}
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${prefix}-country`}>Country</Label>
          <Input
            id={`${prefix}-country`}
            readOnly
            className="bg-muted text-muted-foreground"
            {...register(fieldName(prefix, 'country'))}
          />
        </div>
      </div>
    </fieldset>
  );
}
