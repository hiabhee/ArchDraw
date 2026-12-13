import { ImageResponse } from 'next/og';
import { OgBrandMark } from '@/lib/site/ogBrandMark';
import { BRAND_COLORS, PRODUCT_TITLE } from '@/lib/site/brand';

export const runtime = 'nodejs';

export async function GET() {
  const { nightPage, nightInk } = BRAND_COLORS;
  return new ImageResponse(
    <div style={{
      width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
      justifyContent: 'space-between', padding: 66, background: nightPage, color: nightInk,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontSize: 34 }}>
        <OgBrandMark size={58} />
        ArchDraw
        <span style={{ marginLeft: 'auto', fontSize: 25, opacity: 0.7 }}>archdraw.live</span>
      </div>
      <div style={{ display: 'flex', fontSize: 78, letterSpacing: -3, lineHeight: 1.1 }}>
        {PRODUCT_TITLE}
      </div>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        {[
          ['Web app', 'Codex · Editing', 'mediumturquoise'],
          ['Orders API', 'Claude Code · Needs approval', 'orange'],
          ['Database', 'Idle', 'silver'],
        ].map(([label, status, color], index) => (
          <div key={label} style={{ display: 'flex', alignItems: 'center' }}>
            {index > 0 && <div style={{ width: 54, height: 2, background: 'gray' }} />}
            <div style={{
              display: 'flex', flexDirection: 'column', gap: 10, padding: 24, width: 320,
              borderRadius: 18, border: '2px solid rgba(255,255,255,0.22)', background: 'rgba(255,255,255,0.06)',
            }}>
              <span style={{ fontSize: 30 }}>{label}</span>
              <span style={{ fontSize: 19, color }}>{status}</span>
            </div>
          </div>
        ))}
      </div>
    </div>,
    { width: 1200, height: 630 },
  );
}
