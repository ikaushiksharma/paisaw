'use client';

import { type KeyboardEvent, type PointerEvent, useEffect, useRef } from 'react';
import { drawCrop } from '@/client/picture';
import { type Crop, fitCrop, MAX_ZOOM, moveCrop } from '@/lib/crop';

type Props = { photo: ImageBitmap; crop: Crop; onCrop: (crop: Crop) => void; disabled: boolean };

/** How far one press of an arrow key moves the photo, as a part of what is shown. */
const STEP = 0.05;
const ARROWS: Record<string, [right: number, down: number]> = {
  ArrowLeft: [-STEP, 0],
  ArrowRight: [STEP, 0],
  ArrowUp: [0, -STEP],
  ArrowDown: [0, STEP],
};

/** Drag the photo and zoom in, until the circle shows the right part. The arrow keys move it too. */
export function CropPhoto({ photo, crop, onCrop, disabled }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);

  // The same drawing as the one that is saved, so what is shown is what friends get.
  useEffect(() => {
    if (canvas.current) drawCrop(canvas.current, photo, crop);
  }, [photo, crop]);

  const drag = (event: PointerEvent<HTMLElement>) => {
    if (!last.current || disabled) return;
    const size = event.currentTarget.clientWidth;
    const [right, down] = [event.clientX - last.current.x, event.clientY - last.current.y];
    last.current = { x: event.clientX, y: event.clientY };
    onCrop(moveCrop(photo, crop, right / size, down / size));
  };
  const letGo = () => {
    last.current = null;
  };
  const press = (event: KeyboardEvent) => {
    const arrow = ARROWS[event.key];
    if (!arrow || disabled) return;
    event.preventDefault();
    onCrop(moveCrop(photo, crop, ...arrow));
  };

  return (
    <div className="flex flex-col items-center gap-5">
      {/* An application is something you operate, though the linter counts it as text. */}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        role="application"
        aria-label="Your photo. Move it with the arrow keys."
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        data-focus
        // Otherwise dragging it down would swipe the sheet away.
        data-base-ui-swipe-ignore
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          last.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={drag}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onKeyDown={press}
        className="size-60 cursor-grab touch-none overflow-hidden rounded-full ring-1 ring-line active:cursor-grabbing"
      >
        <canvas ref={canvas} width={512} height={512} className="size-full" />
      </div>
      <label className="flex w-full max-w-72 items-center gap-3 text-sm text-quiet">
        Zoom
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.05}
          value={crop.zoom}
          disabled={disabled}
          // As for the photo: a slider is dragged too.
          data-base-ui-swipe-ignore
          onChange={(event) => onCrop(fitCrop(photo, { ...crop, zoom: Number(event.target.value) }))}
          className="h-11 min-w-0 flex-1 accent-brand"
        />
      </label>
    </div>
  );
}
