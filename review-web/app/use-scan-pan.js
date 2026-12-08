'use client';
import {useRef} from 'react';

// Touch browsers already pan a scrollable element with a finger.
export default function useScanPan(surface='img,svg,.scan-canvas') {
  const gesture = useRef(null);
  const suppressClick = useRef(false);
  function finish(event) {
    if (gesture.current?.id !== event.pointerId) return;
    delete event.currentTarget.dataset.dragging;
    gesture.current = null;
  }
  return {
    onPointerDown(event) {
      suppressClick.current = false;
      const viewport = event.currentTarget;
      if (event.pointerType === 'touch' || event.button !== 0 || !event.isPrimary ||
          !event.target.closest(surface) || event.target.closest('[data-area-editor],a,button,input,select,textarea,summary')) return;
      if (viewport.scrollWidth <= viewport.clientWidth && viewport.scrollHeight <= viewport.clientHeight) return;
      gesture.current = {id:event.pointerId, x:event.clientX, y:event.clientY, left:viewport.scrollLeft, top:viewport.scrollTop};
      event.target.setPointerCapture(event.pointerId);
    },
    onPointerMove(event) {
      const start = gesture.current;
      if (start?.id !== event.pointerId) return;
      const dx = event.clientX - start.x, dy = event.clientY - start.y;
      if (!suppressClick.current && Math.hypot(dx,dy) < 4) return;
      const viewport = event.currentTarget;
      viewport.dataset.dragging = 'true';
      suppressClick.current = true;
      viewport.scrollLeft = start.left - dx;
      viewport.scrollTop = start.top - dy;
    },
    onPointerUp:finish, onPointerCancel:finish, onLostPointerCapture:finish,
    onClickCapture(event) {
      if (suppressClick.current && event.detail > 0) {
        event.stopPropagation();
        event.preventDefault();
        suppressClick.current = false;
      }
    }
  };
}
