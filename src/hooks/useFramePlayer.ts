import { useEffect, useRef } from 'react';

/**
 * Advance a frame index while `playing`, at `fps` frames per second, looping at the end.
 * `setFrame` receives the next index. The latest index is read from a ref, so the interval
 * does not restart on every frame.
 */
export function useFramePlayer(
  playing: boolean,
  frameCount: number,
  fps: number,
  current: number,
  setFrame: (index: number) => void
) {
  const currentRef = useRef(current);
  const setFrameRef = useRef(setFrame);
  currentRef.current = current;
  setFrameRef.current = setFrame;

  useEffect(() => {
    if (!playing || frameCount <= 1) return;
    const id = window.setInterval(() => {
      const next = (currentRef.current + 1) % frameCount;
      currentRef.current = next;
      setFrameRef.current(next);
    }, 1000 / Math.max(1, fps));
    return () => window.clearInterval(id);
  }, [playing, frameCount, fps]);
}
