import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from '../../src/theme/ThemeProvider';

// ---------------------------------------------------------------------------
// Test consumer — surfaces context values as data-testid spans
// ---------------------------------------------------------------------------
function ThemeDisplay() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  return (
    <div>
      <span data-testid="theme">{theme}</span>
      <span data-testid="resolved">{resolvedTheme}</span>
      <button type="button" onClick={() => setTheme('dark')}>
        Set Dark
      </button>
      <button type="button" onClick={() => setTheme('light')}>
        Set Light
      </button>
      <button type="button" onClick={() => setTheme('system')}>
        Set System
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// matchMedia mock
// ---------------------------------------------------------------------------
function mockMatchMedia(prefersDark: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: prefersDark && query === '(prefers-color-scheme: dark)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('ThemeProvider', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockMatchMedia(false); // default: system prefers light
    document.documentElement.className = '';
    document.documentElement.removeAttribute('data-theme');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  it('renders children', () => {
    render(
      <ThemeProvider>
        <p>Hello</p>
      </ThemeProvider>,
    );
    expect(screen.getByText('Hello')).toBeInTheDocument();
  });

  it('provides theme context to descendants', () => {
    render(
      <ThemeProvider>
        <ThemeDisplay />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('theme')).toBeInTheDocument();
  });

  it('throws when useTheme is used outside ThemeProvider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<ThemeDisplay />)).toThrow();
    spy.mockRestore();
  });

  // ---------------------------------------------------------------------------
  // Default theme
  // ---------------------------------------------------------------------------
  it('defaults to system theme', () => {
    render(
      <ThemeProvider>
        <ThemeDisplay />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('theme').textContent).toBe('system');
  });

  it('resolves system to light when OS prefers light', () => {
    mockMatchMedia(false);
    render(
      <ThemeProvider>
        <ThemeDisplay />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('resolved').textContent).toBe('light');
  });

  it('resolves system to dark when OS prefers dark', () => {
    mockMatchMedia(true);
    render(
      <ThemeProvider>
        <ThemeDisplay />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('resolved').textContent).toBe('dark');
  });

  // ---------------------------------------------------------------------------
  // setTheme
  // ---------------------------------------------------------------------------
  it('switches to dark theme', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeDisplay />
      </ThemeProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Set Dark' }));
    expect(screen.getByTestId('theme').textContent).toBe('dark');
    expect(screen.getByTestId('resolved').textContent).toBe('dark');
  });

  it('switches to light theme', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeDisplay />
      </ThemeProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Set Light' }));
    expect(screen.getByTestId('theme').textContent).toBe('light');
    expect(screen.getByTestId('resolved').textContent).toBe('light');
  });

  it('switches back to system theme', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeDisplay />
      </ThemeProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Set Dark' }));
    await user.click(screen.getByRole('button', { name: 'Set System' }));
    expect(screen.getByTestId('theme').textContent).toBe('system');
  });

  // ---------------------------------------------------------------------------
  // DOM side-effects
  // ---------------------------------------------------------------------------
  it('adds .dark class to documentElement when dark is set', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeDisplay />
      </ThemeProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Set Dark' }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('removes .dark class when switching to light', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeDisplay />
      </ThemeProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Set Dark' }));
    await user.click(screen.getByRole('button', { name: 'Set Light' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('persists chosen theme to localStorage under key rc-theme', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeDisplay />
      </ThemeProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Set Dark' }));
    expect(window.localStorage.getItem('rc-theme')).toBe('dark');
  });

  it('reads persisted theme from localStorage on mount', () => {
    window.localStorage.setItem('rc-theme', 'dark');
    render(
      <ThemeProvider>
        <ThemeDisplay />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('theme').textContent).toBe('dark');
  });

  // ---------------------------------------------------------------------------
  // defaultTheme prop
  // ---------------------------------------------------------------------------
  it('honours defaultTheme="dark" prop', () => {
    render(
      <ThemeProvider defaultTheme="dark">
        <ThemeDisplay />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('theme').textContent).toBe('dark');
  });

  it('honours defaultTheme="light" prop', () => {
    render(
      <ThemeProvider defaultTheme="light">
        <ThemeDisplay />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('theme').textContent).toBe('light');
  });
});
