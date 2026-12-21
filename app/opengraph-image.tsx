import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

export const alt = 'Daniel Trindade — portfólio interativo';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OpenGraphImage() {
  const logo = await readFile(join(process.cwd(), 'public/logo.svg'), 'base64');
  return new ImageResponse(
    (
      <div style={{
        display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
        width: '100%', height: '100%', padding: '72px 88px',
        background: '#050c20', color: '#f7faff',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24, fontSize: 32 }}>
          <div style={{
            backgroundImage: `url(data:image/svg+xml;base64,${logo})`,
            backgroundSize: '80px 80px', width: 80, height: 80,
          }} />
          Portfólio interativo
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', fontWeight: 700, fontSize: 122, lineHeight: 1, letterSpacing: -4 }}>
          Daniel
          <span style={{ color: '#a4c6ff' }}>Trindade</span>
        </div>
        <div style={{ fontSize: 34, color: '#c2d0ea' }}>
          Pergunte sobre minha trajetória, projetos e decisões técnicas.
        </div>
      </div>
    ),
    size,
  );
}
