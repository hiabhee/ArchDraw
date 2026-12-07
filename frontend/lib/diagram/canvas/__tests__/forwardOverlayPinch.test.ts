import { describe, expect, it, vi } from 'vitest';
import { forwardOverlayPinch } from '../forwardOverlayPinch';

function setup() {
  const canvas = document.createElement('div');
  const renderer = document.createElement('div');
  const overlay = document.createElement('div');
  const scrollPanel = document.createElement('div');
  scrollPanel.className = 'nowheel';
  canvas.append(renderer, overlay, scrollPanel);
  const onRendererWheel = vi.fn();
  renderer.addEventListener('wheel', onRendererWheel);
  const cleanup = forwardOverlayPinch(canvas, renderer);
  return { renderer, overlay, scrollPanel, onRendererWheel, cleanup };
}

function wheel(ctrlKey: boolean) {
  return new WheelEvent('wheel', {
    bubbles: true,
    cancelable: true,
    ctrlKey,
    clientX: 120,
    clientY: 180,
    deltaY: -15,
  });
}

describe('canvas overlay pinch', () => {
  it('sends the gesture to React Flow at the original pointer and prevents page zoom', () => {
    const { overlay, onRendererWheel, cleanup } = setup();
    const event = wheel(true);
    overlay.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(onRendererWheel).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      ctrlKey: true,
      clientX: 120,
      clientY: 180,
      deltaY: -15,
    }));

    cleanup();
    overlay.dispatchEvent(wheel(true));
    expect(onRendererWheel).toHaveBeenCalledTimes(1);
  });

  it('leaves plain scrolling, scroll panels, and gestures already on React Flow alone', () => {
    const { renderer, overlay, scrollPanel, onRendererWheel, cleanup } = setup();
    expect(overlay.dispatchEvent(wheel(false))).toBe(true);
    expect(scrollPanel.dispatchEvent(wheel(true))).toBe(true);
    expect(onRendererWheel).not.toHaveBeenCalled();

    const event = wheel(true);
    renderer.dispatchEvent(event);
    expect(onRendererWheel).toHaveBeenCalledExactlyOnceWith(event);
    cleanup();
  });
});
