import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { GSTINInput } from '../../src/business/GSTINInput';

// Synthetic GSTIN values used in tests (not real production data)
const VALID_GSTIN = '36AAJCC4328F1ZR'; // 15 chars, valid format
const SHORT_GSTIN = '36AAJCC4328F'; // 12 chars — invalid (too short)
const _INVALID_CHARS = 'ABCD EFGH IJKL!'; // spaces + punctuation — should be stripped

describe('GSTINInput', () => {
  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  it('renders a textbox', () => {
    render(<GSTINInput value="" onChange={vi.fn()} />);
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('renders with custom placeholder', () => {
    render(<GSTINInput value="" onChange={vi.fn()} placeholder="Enter GSTIN" />);
    expect(screen.getByPlaceholderText('Enter GSTIN')).toBeInTheDocument();
  });

  it('displays the provided value', () => {
    render(<GSTINInput value={VALID_GSTIN} onChange={vi.fn()} />);
    expect(screen.getByRole('textbox')).toHaveValue(VALID_GSTIN);
  });

  // ---------------------------------------------------------------------------
  // Auto-uppercase & character stripping
  // ---------------------------------------------------------------------------
  it('converts typed lowercase letters to uppercase', async () => {
    const handleChange = vi.fn();
    const user = userEvent.setup();
    render(<GSTINInput value="" onChange={handleChange} />);
    await user.type(screen.getByRole('textbox'), 'abc');
    // All onChange calls should have uppercase-only values
    for (const [val] of handleChange.mock.calls) {
      expect(val).toMatch(/^[A-Z0-9]*$/);
    }
  });

  it('strips spaces and punctuation from input', async () => {
    const handleChange = vi.fn();
    const user = userEvent.setup();
    render(<GSTINInput value="" onChange={handleChange} />);
    await user.type(screen.getByRole('textbox'), 'AB 12!');
    const lastVal = handleChange.mock.calls[handleChange.mock.calls.length - 1][0] as string;
    expect(lastVal).not.toMatch(/[\s!]/);
  });

  it('caps input at 15 alphanumeric characters', async () => {
    const handleChange = vi.fn();
    const user = userEvent.setup();
    render(<GSTINInput value="" onChange={handleChange} />);
    // Type more than 15 chars
    await user.type(screen.getByRole('textbox'), '36AAJCC4328F1ZREXTRA');
    const lastVal = handleChange.mock.calls[handleChange.mock.calls.length - 1][0] as string;
    expect(lastVal.length).toBeLessThanOrEqual(15);
  });

  // ---------------------------------------------------------------------------
  // Validation state — aria-invalid
  // ---------------------------------------------------------------------------
  it('has aria-invalid="false" for a valid 15-char GSTIN', async () => {
    render(<GSTINInput value={VALID_GSTIN} onChange={vi.fn()} />);
    await waitFor(() => {
      const input = screen.getByRole('textbox');
      // Valid — should not be marked invalid
      expect(input).not.toHaveAttribute('aria-invalid', 'true');
    });
  });

  it('has aria-invalid="true" for a short (incomplete) GSTIN', async () => {
    render(<GSTINInput value={SHORT_GSTIN} onChange={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');
    });
  });

  it('does not mark empty value as invalid (idle state)', () => {
    render(<GSTINInput value="" onChange={vi.fn()} />);
    const input = screen.getByRole('textbox');
    expect(input).not.toHaveAttribute('aria-invalid', 'true');
  });

  // ---------------------------------------------------------------------------
  // Disabled state
  // ---------------------------------------------------------------------------
  it('is disabled when disabled prop is true', () => {
    render(<GSTINInput value="" onChange={vi.fn()} disabled />);
    expect(screen.getByRole('textbox')).toBeDisabled();
  });

  it('does not call onChange when disabled', async () => {
    const handleChange = vi.fn();
    const user = userEvent.setup();
    render(<GSTINInput value="" onChange={handleChange} disabled />);
    await user.type(screen.getByRole('textbox'), 'ABC');
    expect(handleChange).not.toHaveBeenCalled();
  });

  // ---------------------------------------------------------------------------
  // Accessibility
  // ---------------------------------------------------------------------------
  it('associates label via htmlFor/id', () => {
    render(
      <>
        <label htmlFor="gstin-field">GSTIN</label>
        <GSTINInput id="gstin-field" value="" onChange={vi.fn()} />
      </>,
    );
    expect(screen.getByLabelText('GSTIN')).toBeInTheDocument();
  });

  it('forwards aria-describedby to the input', () => {
    render(
      <>
        <GSTINInput value="" onChange={vi.fn()} aria-describedby="gstin-hint" />
        <p id="gstin-hint">15-character GSTIN</p>
      </>,
    );
    expect(screen.getByRole('textbox')).toHaveAttribute('aria-describedby', 'gstin-hint');
  });
});
