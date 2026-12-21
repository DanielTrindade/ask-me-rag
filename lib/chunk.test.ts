import { describe, it, expect } from 'vitest';
import { chunkMarkdown, chunkText } from '@/lib/chunk';

describe('chunkText', () => {
  it('returns a single chunk for short text', () => {
    const chunks = chunkText('hello world');
    expect(chunks).toEqual([{ content: 'hello world', index: 0 }]);
  });

  it('splits long text into overlapping chunks', () => {
    const text = 'a'.repeat(2500);
    const chunks = chunkText(text, { size: 1000, overlap: 100 });
    expect(chunks.length).toBe(3);
    expect(chunks[0].content.length).toBe(1000);
    // overlap: chunk 1 starts 100 chars before chunk 0 ended
    expect(chunks[1].content[0]).toBe('a');
    expect(chunks.map((c) => c.index)).toEqual([0, 1, 2]);
  });

  it('ignores empty/whitespace-only input', () => {
    expect(chunkText('   ')).toEqual([]);
  });

  it('keeps paragraphs together when they fit within size', () => {
    const text = 'Paragraph one.\n\nParagraph two.\n\nParagraph three.';
    const chunks = chunkText(text, { size: 100, overlap: 0 });
    expect(chunks.length).toBe(1);
    expect(chunks[0].content).toContain('Paragraph one.');
    expect(chunks[0].content).toContain('Paragraph three.');
  });

  it('does not corrupt surrogate pairs (emoji) across chunk boundaries', () => {
    const emoji = '😀';
    const text = emoji.repeat(10);
    const chunks = chunkText(text, { size: 5, overlap: 0 });
    for (const piece of chunks.map((c) => c.content)) {
      expect(piece).not.toContain('\uFFFD');
    }
    const rejoined = chunks.map((c) => c.content).join('').replaceAll('\n\n', '');
    expect(rejoined.length).toBe(text.length);
  });

  it('preserves paragraph separators when re-joining chunks', () => {
    const text = 'para one.\n\npara two.\n\npara three.';
    const chunks = chunkText(text, { size: 18, overlap: 0 });
    expect(chunks.map((c) => c.content).join('\n\n')).toBe(text);
  });

  it('preserves single-space separators for sentence-split text', () => {
    const text = 'one. two. three.';
    const chunks = chunkText(text, { size: 8, overlap: 0 });
    expect(chunks.map((c) => c.content).join(' ')).toBe(text);
  });

  it('preserves single-space separators for word-split text', () => {
    const text = 'alpha beta gamma delta epsilon zeta eta theta';
    const chunks = chunkText(text, { size: 11, overlap: 0 });
    expect(chunks.map((c) => c.content).join(' ')).toBe(text);
  });

  it('reconstructs the source end-to-end for mixed content', () => {
    const text =
      'first paragraph here.\n\nsecond paragraph: alpha beta gamma.\n\nthird paragraph with words.';
    const chunks = chunkText(text, { size: 30, overlap: 0 });
    // Every word/sentence must appear in some chunk (no content drop on merge).
    const joinedReplaced = chunks.map((c) => c.content).join('\n\n');
    for (const paragraph of text.split('\n\n')) {
      for (const token of paragraph.split(/\s+/)) {
        if (token) expect(joinedReplaced).toContain(token);
      }
    }
  });

  it('overlap never produces a chunk ending mid-word', () => {
    const text = 'alpha beta gamma delta epsilon zeta eta theta';
    const chunks = chunkText(text, { size: 15, overlap: 5 });
    expect(chunks.length).toBeGreaterThan(1);
    const endsSafely = (s: string): boolean => {
      if (s.length === 0) return true;
      const last = s[s.length - 1];
      return /\s/.test(last) || /[.!?]/.test(last);
    };
    for (let i = 1; i < chunks.length; i++) {
      expect(endsSafely(chunks[i].content)).toBe(true);
    }
  });
});

describe('chunkMarkdown', () => {
  const markdown = [
    '# Daniel', 'Introdução.', '## Experiência', '### CERTI', 'Node.js e AdonisJS.',
    '### ICTS', 'PHP e Yii2.', '## Formação', 'UFAM.',
  ].join('\r\n');

  it('separa por seção e prefixa o caminho de títulos', () => {
    expect(chunkMarkdown(markdown)).toEqual([
      { index: 0, content: 'Daniel\n\nIntrodução.' },
      { index: 1, content: 'Daniel > Experiência > CERTI\n\nNode.js e AdonisJS.' },
      { index: 2, content: 'Daniel > Experiência > ICTS\n\nPHP e Yii2.' },
      { index: 3, content: 'Daniel > Formação\n\nUFAM.' },
    ]);
  });

  it('preserva itens que só têm título, sem duplicar os títulos pai', () => {
    const text = '# CV\n## Certificações\n### AWS\n### Azure\n## Contato\nE-mail.\n## Idiomas';
    expect(chunkMarkdown(text).map(({ content }) => content)).toEqual([
      'CV > Certificações > AWS',
      'CV > Certificações > Azure',
      'CV > Contato\n\nE-mail.',
      'CV > Idiomas',
    ]);
  });

  it('não trata comentário em bloco de código como título', () => {
    const text = '# Projeto\n## Uso\n````bash\n# instala\n```\n# roda\n````\n## Resultados\nMais rápido.';
    expect(chunkMarkdown(text).map(({ content }) => content)).toEqual([
      'Projeto > Uso\n\n````bash\n# instala\n```\n# roda\n````',
      'Projeto > Resultados\n\nMais rápido.',
    ]);
  });

  it('repete o prefixo quando uma seção excede o tamanho', () => {
    const chunks = chunkMarkdown(`## Projetos\n${'Uma frase curta. '.repeat(40)}`, { size: 200 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every(({ content }) => content.startsWith('Projetos\n\n'))).toBe(true);
  });

  it('aceita texto sem títulos e ignora documento vazio', () => {
    expect(chunkMarkdown('Só um parágrafo.')).toEqual([{ index: 0, content: 'Só um parágrafo.' }]);
    expect(chunkMarkdown('  \n ')).toEqual([]);
  });
});
