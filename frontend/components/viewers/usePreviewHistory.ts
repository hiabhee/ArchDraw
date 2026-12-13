import { useCallback, useEffect, useState } from 'react';
import { applyNodeChanges, type Node, type NodeChange } from 'reactflow';

type Positions = Map<string, Node['position']>;
type History = {
  nodes: Node[];
  start?: Positions;
  past: Positions[];
  future: Positions[];
};

function positions(nodes: Node[]): Positions {
  return new Map(nodes.map(n => [n.id, n.position]));
}

function applyChanges(state: History, changes: NodeChange[]): History {
  const nodes = applyNodeChanges(changes, state.nodes);
  const moves = changes.filter(c => c.type === 'position');
  if (!moves.length) return { ...state, nodes };

  // React Flow emits many frames per drag, but a keyboard move arrives in one batch.
  const start = state.start ?? positions(state.nodes);
  if (moves.some(c => c.dragging)) return { ...state, nodes, start };
  const moved = nodes.some(n => {
    const before = start.get(n.id);
    return before && (before.x !== n.position.x || before.y !== n.position.y);
  });
  if (!moved) return { ...state, nodes, start: undefined };
  return { nodes, past: [...state.past.slice(-49), start], future: [] };
}

function restore(state: History, from: 'past' | 'future'): History {
  const snapshot = state[from].at(-1);
  if (!snapshot || state.start) return state;
  const to = from === 'past' ? 'future' : 'past';
  return {
    ...state,
    [from]: state[from].slice(0, -1),
    [to]: [...state[to], positions(state.nodes)],
    nodes: state.nodes.map(node => ({
      ...node,
      position: snapshot.get(node.id) ?? node.position,
      positionAbsolute: undefined,
      dragging: false,
    })),
  };
}

export function usePreviewHistory(initial: Node[], enabled: boolean, clearGuides: () => void) {
  const [state, setState] = useState<History>({ nodes: initial, past: [], future: [] });
  const onNodesChange = useCallback((changes: NodeChange[]) => {
    setState(current => applyChanges(current, changes));
  }, []);
  const step = useCallback((from: 'past' | 'future') => {
    clearGuides();
    setState(current => restore(current, from));
  }, [clearGuides]);

  useEffect(() => {
    if (!enabled) return;
    function handleKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || !(event.metaKey || event.ctrlKey)) return;
      if (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest('input, textarea, [role="textbox"]'))) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      step(key === 'y' || event.shiftKey ? 'future' : 'past');
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [enabled, step]);

  return {
    nodes: state.nodes, onNodesChange,
    undo: () => step('past'), redo: () => step('future'),
    canUndo: !state.start && state.past.length > 0,
    canRedo: !state.start && state.future.length > 0,
  };
}
