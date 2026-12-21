import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RecruiterLanding } from './recruiter-landing';

describe('RecruiterLanding', () => {
  it.each([
    ['pt', 'Perguntas sugeridas', 'Como é sua experiência com .NET e frontend?'],
    ['en', 'Suggested questions', 'What is your experience with .NET and frontend?'],
  ] as const)('permite explorar todas as perguntas em %s pelo teclado', async (locale, label, question) => {
    const onSubmitPrompt = vi.fn();
    const user = userEvent.setup();

    render(
      <RecruiterLanding locale={locale} onSubmitPrompt={onSubmitPrompt} />,
    );

    expect(screen.getByRole('heading')).toBeVisible();
    const topics = screen.getByRole('group', { name: label });
    const questions = new Set<string>();
    for (const topic of within(topics).getAllByRole('button')) {
      await user.click(topic);
      expect(topic).toHaveAttribute('aria-pressed', 'true');
      for (const button of screen.getAllByRole('button')) {
        if (!button.hasAttribute('aria-pressed')) questions.add(button.textContent ?? '');
      }
    }
    expect(questions.size).toBe(9);
    expect(onSubmitPrompt).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: locale === 'pt' ? 'Tecnologias' : 'Technologies' }));
    screen.getByRole('button', { name: question }).focus();
    await user.keyboard('{Enter}');
    expect(onSubmitPrompt).toHaveBeenCalledWith(question);
  });
});
