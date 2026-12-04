const clamp = value => Math.max(-1, Math.min(1, value));

/** A drag belongs to the mark it started on. Taps on a linked mark still navigate. */
export function attachGlassDrag(grip, setTilt) {
  const link = grip.closest("a[href]");
  let pointer = null;
  let dragging = false;
  let suppressClick = false;

  function finish() {
    if (!pointer) return;
    const { id } = pointer;
    pointer = null;
    if (dragging) {
      dragging = false;
      grip.removeAttribute("data-dragging");
      setTilt(0, 0);
    }
    if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
    window.removeEventListener("blur", finish);
  }

  function start(event) {
    if (grip.hidden || event.button !== 0) return;
    if (!event.isPrimary) {
      finish();
      return;
    }
    if (pointer) return;
    const { width, height } = grip.getBoundingClientRect();
    pointer = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      travelX: Math.max(44, width / 2), travelY: Math.max(44, height / 2),
      touch: event.pointerType === "touch",
    };
    grip.setPointerCapture(pointer.id);
    window.addEventListener("blur", finish);
  }

  function move(event) {
    if (!pointer || pointer.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (!dragging) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < (pointer.touch ? 8 : 5)) return;
      if (pointer.touch && Math.abs(dy) >= Math.abs(dx)) {
        finish();
        return;
      }
      dragging = true;
      suppressClick = true;
      grip.setAttribute("data-dragging", "");
    }
    setTilt(clamp(dx / pointer.travelX), pointer.touch ? 0 : clamp(dy / pointer.travelY));
  }

  function end(event) {
    if (!pointer || pointer.id !== event.pointerId) return;
    finish();
  }

  // The browser may try to drag the footer link before our pointer travels far.
  const preventLinkDrag = event => { if (pointer) event.preventDefault(); };
  const allowNextClick = () => { suppressClick = false; };
  function click(event) {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }

  grip.addEventListener("pointerdown", start);
  grip.addEventListener("pointermove", move);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) grip.addEventListener(type, end);
  link?.addEventListener("pointerdown", allowNextClick, true);
  link?.addEventListener("dragstart", preventLinkDrag);
  link?.addEventListener("click", click, true);
  return {
    setEnabled(enabled) {
      grip.hidden = !enabled;
      if (!enabled) finish();
    },
    dispose() {
      finish();
      grip.hidden = true;
      grip.removeEventListener("pointerdown", start);
      grip.removeEventListener("pointermove", move);
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) grip.removeEventListener(type, end);
      link?.removeEventListener("pointerdown", allowNextClick, true);
      link?.removeEventListener("dragstart", preventLinkDrag);
      link?.removeEventListener("click", click, true);
    },
  };
}
