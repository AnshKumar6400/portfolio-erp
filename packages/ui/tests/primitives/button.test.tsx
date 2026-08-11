import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../../src/primitives/button';

describe('Button', () => {
  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  it('renders with default variant and size', () => {
    render(<Button>Click me</Button>);
    const btn = screen.getByRole('button', { name: 'Click me' });
    expect(btn).toBeInTheDocument();
    expect(btn).toHaveClass('bg-primary');
  });

  it('renders with brand variant', () => {
    render(<Button variant="brand">Approve</Button>);
    expect(screen.getByRole('button')).toHaveClass('bg-brand-primary');
  });

  it('renders with destructive variant', () => {
    render(<Button variant="destructive">Delete</Button>);
    expect(screen.getByRole('button')).toHaveClass('bg-destructive');
  });

  it('renders with outline variant', () => {
    render(<Button variant="outline">Cancel</Button>);
    expect(screen.getByRole('button')).toHaveClass('border');
  });

  it('renders xl size', () => {
    render(<Button size="xl">Big</Button>);
    expect(screen.getByRole('button')).toHaveClass('h-12');
  });

  it('renders icon size', () => {
    render(
      <Button size="icon" aria-label="close">
        X
      </Button>,
    );
    expect(screen.getByRole('button')).toHaveClass('h-9', 'w-9');
  });

  // ---------------------------------------------------------------------------
  // Interaction
  // ---------------------------------------------------------------------------
  it('calls onClick when clicked', async () => {
    const handleClick = vi.fn();
    const user = userEvent.setup();
    render(<Button onClick={handleClick}>Submit</Button>);
    await user.click(screen.getByRole('button'));
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it('does not call onClick when disabled', async () => {
    const handleClick = vi.fn();
    const user = userEvent.setup();
    render(
      <Button disabled onClick={handleClick}>
        Submit
      </Button>,
    );
    await user.click(screen.getByRole('button'));
    expect(handleClick).not.toHaveBeenCalled();
  });

  it('is keyboard accessible — triggers on Enter', async () => {
    const handleClick = vi.fn();
    const user = userEvent.setup();
    render(<Button onClick={handleClick}>Submit</Button>);
    screen.getByRole('button').focus();
    await user.keyboard('{Enter}');
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  // ---------------------------------------------------------------------------
  // asChild — renders as anchor
  // ---------------------------------------------------------------------------
  it('renders as anchor when asChild and child is an anchor', () => {
    render(
      <Button asChild>
        <a href="/invoices">Invoices</a>
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'Invoices' });
    expect(link).toBeInTheDocument();
    expect(link.tagName).toBe('A');
  });

  // ---------------------------------------------------------------------------
  // Accessibility
  // ---------------------------------------------------------------------------
  it('respects aria-label', () => {
    render(<Button aria-label="Close dialog">X</Button>);
    expect(screen.getByRole('button', { name: 'Close dialog' })).toBeInTheDocument();
  });

  it('has correct disabled attribute when disabled', () => {
    render(<Button disabled>Disabled</Button>);
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('accepts additional className without losing base classes', () => {
    render(<Button className="my-custom-class">Test</Button>);
    const btn = screen.getByRole('button');
    expect(btn).toHaveClass('my-custom-class');
    expect(btn).toHaveClass('inline-flex');
  });
});
