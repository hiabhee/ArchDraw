import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { CanvasHostProvider } from '@/lib/diagram/canvas/CanvasHostContext';
import { EdgeLabel } from '../EdgeLabel';

it('renders export labels at full opacity on the first frame', () => {
  const html = renderToStaticMarkup(
    <CanvasHostProvider value={{ readOnly: true, exporting: true }}>
      <EdgeLabel edgeId="lookup" label="Indexed vectors" labelX={0} labelY={0} />
    </CanvasHostProvider>,
  );
  expect(html).toContain('Indexed vectors');
  expect(html).toContain('opacity:1');
});
