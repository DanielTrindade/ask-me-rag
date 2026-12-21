import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOCALE_STORAGE_KEY } from '@/lib/chat-session';
import { RouteState } from './route-state';

afterEach(() => {
  localStorage.removeItem(LOCALE_STORAGE_KEY);
  document.documentElement.lang = 'pt-BR';
});

describe('RouteState', () => {
  it('exibe a marca e anuncia o carregamento', () => {
    render(<RouteState kind="loading" />);
    expect(screen.getByText('Daniel Trindade')).toBeVisible();
    expect(screen.getByRole('main')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Preparando a experiência…');
  });

  it('permite repetir a operação ou retornar ao chat', async () => {
    const reset = vi.fn();
    render(<RouteState kind="error" reset={reset} />);
    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(reset).toHaveBeenCalledOnce();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/');
  });

  it('respeita o idioma salvo na página 404', async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    render(<RouteState kind="not-found" />);
    expect(await screen.findByText('This page does not exist')).toBeVisible();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/');
  });
});
