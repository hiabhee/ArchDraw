/** Route trackpad pinch from canvas overlays to React Flow's wheel handler. */
export function forwardOverlayPinch(canvas: HTMLElement, renderer: Element): () => void {
  const onWheel = (event: WheelEvent) => {
    const { target } = event;
    if (!event.ctrlKey || event.defaultPrevented || !(target instanceof Element) ||
        renderer.contains(target) || target.closest('.nowheel')) return;

    // Overlays such as the pen sit outside React Flow's renderer. Keep its
    // cursor anchoring, zoom limits, and touchpad sensitivity for these events.
    event.preventDefault();
    renderer.dispatchEvent(new WheelEvent('wheel', {
      cancelable: true,
      ctrlKey: true,
      clientX: event.clientX,
      clientY: event.clientY,
      deltaMode: event.deltaMode,
      deltaX: event.deltaX,
      deltaY: event.deltaY,
    }));
  };

  canvas.addEventListener('wheel', onWheel, { passive: false });
  return () => canvas.removeEventListener('wheel', onWheel);
}
