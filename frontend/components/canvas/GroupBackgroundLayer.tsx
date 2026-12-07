'use client';

import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from 'reactflow';
import { useHostGraph } from '@/lib/diagram/canvas/CanvasHostContext';
import { useCanvasTheme } from '@/lib/theme/appTheme';
import { brutalGroupSurface } from '@/lib/theme/renderStyles/neubrutalism';
import { useDiagramAesthetics } from '@/lib/theme/useDiagramAesthetics';

/**
 * Renders group plates *behind* the edge SVG for neubrutalism.
 * In brutal the group fill is opaque (#dbeafe) so a group at zIndex 0
 * (nodes container is after edges in DOM) covers edge paths. The normal
 * fix is zIndex:-1 on the wrapper, but that is fragile across React Flow
 * stacking contexts and HMR. This layer is a direct child of
 * .react-flow__viewport (before .react-flow__edges in paint order) with
 * position:absolute and pointerEvents:none, so its rects are guaranteed
 * behind edges regardless of wrapper zIndex. GroupNode itself renders
 * transparent in brutal and lets this layer provide the visual plate.
 */
export function GroupBackgroundLayer() {
  const { nodes } = useHostGraph();
  const flowRoot = useStore((state) => state.domNode);
  const { isDark } = useCanvasTheme();
  const aesthetics = useDiagramAesthetics();
  const brutal = aesthetics.renderStyleId === 'neubrutalism';

  const groups = useMemo(() => {
    if (!brutal) return [];
    return nodes.filter(
      (n) =>
        n.type === 'groupNode' ||
        n.type === 'group' ||
        n.type === 'frameNode' ||
        (n.data as { isGroup?: boolean } | undefined)?.isGroup === true
    );
  }, [nodes, brutal]);

  const viewportEl = flowRoot?.querySelector('.react-flow__viewport');

  if (!brutal || groups.length === 0 || !viewportEl) return null;

  // Stable order — sorted by id so color doesn't flicker when nodes reorder
  const orderedGroups = [...groups].sort((a, b) => a.id.localeCompare(b.id));

  const layer = (
    <div
      aria-hidden
      data-group-plates
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        // Behind .react-flow__edges / __nodes (both z-index:auto inside the
        // viewport's stacking context). zIndex:-1 paints after the viewport's
        // own background but before any auto-positioned children, so the plate
        // stays behind edge paths even when appended last via portal.
        zIndex: -1,
      }}
    >
      {orderedGroups.map((node) => {
        // Absolute position in flow coordinates — handle nested groups via
        // parent walk (same logic as edgeHelpers.getAbsolutePosition)
        let absX = node.position.x;
        let absY = node.position.y;
        let cur: typeof node | undefined = node;
        const seen = new Set<string>([node.id]);
        const byId = new Map(nodes.map((n) => [n.id, n]));
        while (cur && (cur.parentId || (cur as unknown as { parentNode?: string }).parentNode)) {
          const pid = cur.parentId || (cur as unknown as { parentNode?: string }).parentNode;
          if (!pid || seen.has(pid)) break;
          seen.add(pid);
          const parent = byId.get(pid);
          if (!parent || !parent.position) break;
          absX += parent.position.x;
          absY += parent.position.y;
          cur = parent;
        }
        const dataRec = node.data as { accentColor?: string; groupColor?: string; color?: string } | undefined;
        const custom = dataRec?.accentColor || dataRec?.groupColor || dataRec?.color;
        const surface = brutalGroupSurface(custom, isDark);
        const width = node.width ?? (node.style as { width?: number })?.width ?? 300;
        const height = node.height ?? (node.style as { height?: number })?.height ?? 200;

        return (
          <div
            key={`group-bg-${node.id}`}
            style={{
              position: 'absolute',
              left: absX,
              top: absY,
              width,
              height,
              backgroundColor: surface.fill,
              border: `2px solid ${surface.border}`,
              borderRadius: 8,
              boxShadow: isDark ? '0 1px 2px rgba(0,0,0,0.18)' : '0 1px 3px rgba(15,23,42,0.06)',
              pointerEvents: 'none',
            }}
          />
        );
      })}
    </div>
  );

  return createPortal(layer, viewportEl);
}
