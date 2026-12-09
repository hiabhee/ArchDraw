import { type ShapeType } from '@/lib/diagram/nodes/shapeRegistry';
import type { CustomNodeElement } from '@/lib/diagram/nodes/customNodeVisuals';
import type { NodeContentBlock, NodeContentView } from '@hiabhee/archdraw-mcp-server/node-content';

export interface ShapeNodeData {
  content?: NodeContentBlock[];
  contentView?: NodeContentView;
  label: string;
  sublabel?: string;
  /** Alias of `sublabel` written by planTranslator / buildReactFlow. */
  subtitle?: string;
  shape: ShapeType;
  /** User supplied body silhouette and layered vector/text details, all in normalized 0..100 coordinates. */
  customPath?: string;
  customElements?: CustomNodeElement[];
  color?: string;
  accentColor?: string;
  /** Mermaid `fill`/`stroke` styles preserved from pasted source. */
  fillColor?: string;
  strokeColor?: string;
  category?: string;
  componentType?: string;
  typeId?: string;
  icon?: string;
  iconSource?: string;
  technology?: string;
  serviceType?: string;
  nodeWidth?: number;
  nodeHeight?: number;
  showIcon?: boolean;
  /** true = icon only, false = always show label, undefined = auto (brand logos hide label). */
  iconOnly?: boolean;
  /** Vertical drum (database) vs horizontal pipe (queue / pub-sub). */
  cylinderAxis?: 'vertical' | 'horizontal';
  /** One-shot signal: enter inline label edit when the node mounts (blank draft nodes). */
  autoStartLabelEdit?: boolean;
}
