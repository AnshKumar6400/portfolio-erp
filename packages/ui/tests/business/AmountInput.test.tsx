import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AmountInput } from '../../src/business/AmountInput';

// AmountInput renders <input type="text"> so we can show locale-formatted ₹
// values like "1,23,456.78" while emitting paise as bigint on blur.
function getInput() {
  return screen.getByRole('textbox');
}

describe('AmountInput — paise rounding & display', () => {
  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  it('renders with ₹ adornment', () => {
    render(<AmountInput value={0n} onChange={vi.fn()} />);
    expect(screen.getByText('₹')).toBeInTheDocument();
  });

  it('displays 0.00 when value is 0n paise', () => {
    render(<AmountInput value={0n} onChange={vi.fn()} />);
    expect(getInput()).toHaveValue('0.00');
  });

  it('displays 123.45 rupees for 12345n paise', () => {
    render(<AmountInput value={12345n} onChange={vi.fn()} />);
    expect(getInput()).toHaveValue('123.45');
  });

  it('displays 0.01 for 1n paise', () => {
    render(<AmountInput value={1n} onChange={vi.fn()} />);
    expect(getInput()).toHaveValue('0.01');
  });

  it('displays 1.00 for 100n paise', () => {
    render(<AmountInput value={100n} onChange={vi.fn()} />);
    expect(getInput()).toHaveValue('1.00');
  });

  it('displays 99,999.99 for 9999999n paise (en-IN comma grouping)', () => {
    render(<AmountInput value={9999999n} onChange={vi.fn()} />);
    expect(getInput()).toHaveValue('99,999.99');
  });

  // ---------------------------------------------------------------------------
  // onChange — emits paise bigint
  // ---------------------------------------------------------------------------
  it('calls onChange with paise bigint after typing a rupee value and blurring', async () => {
    const handleChange = vi.fn();
    const user = userEvent.setup();
    render(<AmountInput value={0n} onChange={handleChange} />);
    await user.clear(getInput());
    await user.type(getInput(), '123.45');
    await user.tab();
    expect(handleChange).toHaveBeenCalledWith(12345n);
  });

  it('emits 0n for empty input', async () => {
    const handleChange = vi.fn();
    const user = userEvent.setup();
    render(<AmountInput value={500n} onChange={handleChange} />);
    await user.clear(getInput());
    await user.tab();
    expect(handleChange).toHaveBeenCalledWith(0n);
  });

  it('emits 100n for "1" rupee', async () => {
    const handleChange = vi.fn();
    const user = userEvent.setup();
    render(<AmountInput value={0n} onChange={handleChange} />);
    await user.clear(getInput());
    await user.type(getInput(), '1');
    await user.tab();
    expect(handleChange).toHaveBeenCalledWith(100n);
  });

  it('rounds sub-paise decimals — 0.004 becomes 0n', async () => {
    const handleChange = vi.fn();
    const user = userEvent.setup();
    render(<AmountInput value={0n} onChange={handleChange} />);
    await user.clear(getInput());
    await user.type(getInput(), '0.004');
    await user.tab();
    const lastPaise = handleChange.mock.calls[handleChange.mock.calls.length - 1][0] as bigint;
    expect(lastPaise).toBe(0n);
  });

  it('emits a bigint type regardless of input', async () => {
    const handleChange = vi.fn();
    const user = userEvent.setup();
    render(<AmountInput value={0n} onChange={handleChange} />);
    await user.clear(getInput());
    await user.type(getInput(), '50');
    await user.tab();
    const lastPaise = handleChange.mock.calls[handleChange.mock.calls.length - 1][0];
    expect(typeof lastPaise).toBe('bigint');
  });

  // ---------------------------------------------------------------------------
  // Disabled state
  // ---------------------------------------------------------------------------
  it('is disabled when disabled prop is true', () => {
    render(<AmountInput value={0n} onChange={vi.fn()} disabled />);
    expect(getInput()).toBeDisabled();
  });

  // ---------------------------------------------------------------------------
  // Accessibility
  // ---------------------------------------------------------------------------
  it('associates label via id/htmlFor', () => {
    render(
      <>
        <label htmlFor="amount-field">Invoice Total</label>
        <AmountInput id="amount-field" value={0n} onChange={vi.fn()} />
      </>,
    );
    expect(screen.getByLabelText('Invoice Total')).toBeInTheDocument();
  });

  it('forwards aria-describedby to the input', () => {
    render(
      <>
        <AmountInput value={0n} onChange={vi.fn()} aria-describedby="amount-hint" />
        <span id="amount-hint">Amount in rupees</span>
      </>,
    );
    expect(getInput()).toHaveAttribute('aria-describedby', 'amount-hint');
  });
});
