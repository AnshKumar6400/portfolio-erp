import * as React from 'react';
import { cn } from '../cn';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  /** Render a leading icon or text inside the input (e.g., ₹ prefix) */
  startAdornment?: React.ReactNode;
  /** Render a trailing icon or text inside the input */
  endAdornment?: React.ReactNode;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, startAdornment, endAdornment, ...props }, ref) => {
    if (startAdornment ?? endAdornment) {
      return (
        <div className="relative flex items-center">
          {startAdornment && (
            <span className="absolute left-3 flex items-center text-muted-foreground text-sm pointer-events-none select-none">
              {startAdornment}
            </span>
          )}
          <input
            type={type}
            className={cn(
              'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
              startAdornment && 'pl-8',
              endAdornment && 'pr-8',
              className,
            )}
            ref={ref}
            {...props}
          />
          {endAdornment && (
            <span className="absolute right-3 flex items-center text-muted-foreground text-sm pointer-events-none select-none">
              {endAdornment}
            </span>
          )}
        </div>
      );
    }

    return (
      <input
        type={type}
        className={cn(
          'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = 'Input';

export { Input };
