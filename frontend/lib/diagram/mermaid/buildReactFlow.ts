import { classifyNode, SERVICE_TYPE_META, CATEGORY_COLORS, getDeterministicColor } from './planTranslator'
import type { MermaidAST, RFObjects, RFNode, RFEdge } from './types'
import { NODE_WIDTH, NODE_HEIGHT } from './types'
import { calculateNodeDimensions } from '../nodes/nodeSizing'
import { studioContentNodeSize } from '../nodes/shapeNodeDimensions'
import { resolveCylinderAxis } from '../nodes/cylinderAxis'
import { estimateTextNodeSize, estimateAnnotationNodeSize } from '../nodes/textSizing'
import { classifyEdge } from './edgeClassifier'
import { resolveNodeIcon } from '@/lib/icons/nodeIconResolver'
import { nodeContentSize } from '@hiabhee/archdraw-mcp-server/node-content'
const ARROW_MARKER = 'arrowclosed'

/**
 * `sizing: 'studio'` sizes shape nodes as Studio cards (what the canvas draws
 * by default), so layout reserves the space the cards actually take.
 */
export function buildReactFlowObjects(ast: MermaidAST, options: {
  sizing?: 'studio';
  showIcons?: boolean;
  studioNodeSizes?: ReadonlyMap<string, { width: number; height: number }>;
  nodeSizeOverrides?: ReadonlyMap<string, { width: number; height: number }>;
} = {}): RFObjects {
  const nodes: RFNode[] = []
  const edges: RFEdge[] = []
  const subgraphNodes = new Set(ast.subgraphs.map(s => s.id))

  // Create subgraph nodes first (parents must exist before children)
  for (const sub of ast.subgraphs) {
    const isLoop = /repeat|loop|for each|each customer/i.test(sub.label);
    const rfNode: RFNode = {
      id: sub.id,
      type: 'groupNode',
      position: { x: 0, y: 0 },
      data: {
        label: sub.label,
        groupLabel: sub.label,
        isGroup: true,
        color: getDeterministicColor(sub.id),
        ...(sub.direction ? { direction: sub.direction, groupDirection: sub.direction } : {}),
        ...(isLoop ? { isLoop: true, variant: 'dashed', loopLabel: sub.label } : {}),
      },
      style: {
        width: NODE_WIDTH + 40,
        height: NODE_HEIGHT + 40,
      },
      zIndex: -1,
    }

    // Only set parent reference if parent exists in subgraphs
    if (sub.parentId && subgraphNodes.has(sub.parentId)) {
      rfNode.parentNode = sub.parentId
      rfNode.extent = 'parent'
    }

    nodes.push(rfNode)
  }

  // Create free-text / annotation nodes from `%% archdraw-text|note` directives
  for (const text of ast.texts) {
    const anchoredToSubgraph = text.anchor === 'subgraph' && !!text.anchorTarget && subgraphNodes.has(text.anchorTarget)
    const baseData: Record<string, unknown> = {
      anchor: text.anchor,
      ...(text.anchorTarget ? { anchorTarget: text.anchorTarget } : {}),
    }
    let rfNode: RFNode
    if (text.kind === 'note') {
      const dims = estimateAnnotationNodeSize(text.title, text.body)
      rfNode = {
        id: text.id,
        type: 'annotationNode',
        position: text.anchor === 'none' && text.position ? { ...text.position } : { x: 0, y: 0 },
        data: {
          ...baseData,
          title: text.title ?? 'Note',
          body: text.body ?? '',
          titleSize: text.size ?? 'heading',
          bodySize: 'medium',
        },
        width: dims.width,
        height: dims.height,
      }
    } else {
      const dims = estimateTextNodeSize(text.text ?? '', text.size)
      rfNode = {
        id: text.id,
        type: 'textLabelNode',
        position: text.anchor === 'none' && text.position ? { ...text.position } : { x: 0, y: 0 },
        data: {
          ...baseData,
          text: text.text ?? '',
          fontSize: text.size ?? 'medium',
        },
        width: dims.width,
        height: dims.height,
      }
    }
    if (anchoredToSubgraph) {
      rfNode.parentNode = text.anchorTarget
      rfNode.extent = 'parent'
    }
    nodes.push(rfNode)
  }

  // Create leaf nodes
  for (const pNode of ast.nodes) {
    let label = pNode.label
    let subtitle = ''
    const brRegex = /<br\s*\/?>/i
    if (brRegex.test(label)) {
      const parts = label.split(brRegex)
      label = parts[0].trim()
      subtitle = parts.slice(1).join(' \u00B7 ').trim()
    }

    // Find parent group name for classification
    let parentGroupName: string | undefined
    if (pNode.subgraphId) {
      const sub = ast.subgraphs.find(s => s.id === pNode.subgraphId)
      if (sub) {
        parentGroupName = sub.label
      }
    }

    const { shape: classifiedShape, serviceType } = classifyNode(label, parentGroupName)
    const finalShape = pNode.shapeOverride ?? (pNode.shape !== 'rectangle' ? pNode.shape : classifiedShape)
    const rfShapeRaw = finalShape === 'rounded' ? 'rounded-rectangle' : finalShape
    const rfShape = rfShapeRaw === 'rectangle' ? 'rounded-rectangle' : rfShapeRaw
    const cylinderAxis = rfShape === 'cylinder' ? resolveCylinderAxis({ serviceType, label }) : undefined
    const baseSize = options.sizing === 'studio'
      ? options.studioNodeSizes?.get(pNode.id) ?? studioContentNodeSize(label, subtitle, options.showIcons !== false)
      : calculateNodeDimensions(label, subtitle, {
          shape: rfShape,
          cylinderAxis,
        })
    const content = pNode.content
    const { width, height } = options.nodeSizeOverrides?.get(pNode.id) ?? (content?.length ? nodeContentSize(content, pNode.contentView) : baseSize)

    const meta = SERVICE_TYPE_META[serviceType] || SERVICE_TYPE_META['service']
    const categoryColor = CATEGORY_COLORS[meta.category] || '#3b82f6'
    const resolvedIcon = resolveNodeIcon({
      label,
      typeId: meta.typeId,
      componentType: meta.typeId,
      serviceType,
      category: meta.category,
      color: categoryColor,
    })

    const rfNode: RFNode = {
      id: pNode.id,
      type: 'shapeNode',
      position: { x: 0, y: 0 },
      data: {
        label,
        subtitle,
        sublabel: subtitle,
        shape: rfShape,
        nodeWidth: baseSize.width,
        nodeHeight: baseSize.height,
        ...(content?.length ? { content } : {}),
        ...(pNode.contentView ? { contentView: pNode.contentView } : {}),
        ...(cylinderAxis ? { cylinderAxis } : {}),
        serviceType,
        componentType: meta.typeId,
        typeId: meta.typeId,
        color: categoryColor,
        // Preserve Mermaid `style` / `classDef` colors. `fill` controls the
        // surface while `stroke` controls the outline and accent details.
        ...(pNode.style?.fill ? { fillColor: pNode.style.fill } : {}),
        ...(pNode.style?.stroke ? {
          strokeColor: pNode.style.stroke,
          accentColor: pNode.style.stroke,
        } : {}),
        category: meta.category,
        icon: resolvedIcon.icon,
        iconSource: resolvedIcon.source,
        technology: resolvedIcon.technology,
        tech: resolvedIcon.technology,
      },
      width,
      height,
      ...(content?.length ? { style: { width, height } } : {}),
    }

    // Only set parent reference if subgraph parent exists
    if (pNode.subgraphId && subgraphNodes.has(pNode.subgraphId)) {
      rfNode.parentNode = pNode.subgraphId
      rfNode.extent = 'parent'
    }

    nodes.push(rfNode)
  }

  // Create edges
  for (const pEdge of ast.edges) {
    const srcNode = nodes.find(n => n.id === pEdge.source);
    const tgtNode = nodes.find(n => n.id === pEdge.target);
    const semantics = srcNode && tgtNode 
      ? classifyEdge(srcNode, tgtNode, pEdge.label ?? '', pEdge.type)
      : { importance: 'secondary' as const, syncAsync: 'sync' as const, protocol: 'HTTP' };

    const isInvisible = pEdge.type === 'invisible'
    const edgeVariant = pEdge.type === 'dotted' ? 'dashed'
      : pEdge.type === 'thick' ? 'thick'
      : pEdge.type === 'open' ? 'dashed'
      : pEdge.type === 'bidirectional' ? 'bidirectional'
      : isInvisible ? 'invisible'
      : 'solid'

    const rfEdge: RFEdge = {
      id: pEdge.id,
      source: pEdge.source,
      target: pEdge.target,
      sourceHandle: null,
      targetHandle: null,
      type: 'simpleFloating',
      label: isInvisible ? undefined : (pEdge.label ?? undefined),
      // Keep in the graph for layout, but hide drawing (Mermaid `~~~`).
      hidden: isInvisible || undefined,
      markerStart: !isInvisible && pEdge.type === 'bidirectional' ? { type: ARROW_MARKER } : undefined,
      markerEnd: isInvisible ? undefined : { type: ARROW_MARKER },
      data: {
        label: isInvisible ? undefined : (pEdge.label ?? undefined),
        connectionType: pEdge.type === 'dotted' || isInvisible || semantics.syncAsync === 'async' ? 'async' : 'sync',
        // Solid by default: only Mermaid-native dashed variants (dotted/open)
        // render dashed. Inferred async semantics stay solid; control-plane
        // dashing is resolved at render time from importance/portType.
        edgeVariant,
        importance: isInvisible ? 'optional' : semantics.importance,
        syncAsync: semantics.syncAsync,
        portType: semantics.portType,
        protocol: semantics.protocol,
      },
    }
    edges.push(rfEdge)
  }

  return { nodes, edges }
}
