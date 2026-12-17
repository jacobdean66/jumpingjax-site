export type Shift = { x: number; y: number };
export type PrintAdjustment = {
  front: Shift;
  back: Shift;
  inset: boolean;
  test: boolean;
};

export const centered: PrintAdjustment = {
  front: { x: 0, y: 0 },
  back: { x: 0, y: 0 },
  inset: false,
  test: false,
};

// Staff report the error while looking directly at the affected face.
export const errors = {
  "Too far left": { x: 1, y: 0 },
  "Too far right": { x: -1, y: 0 },
  "Too high": { x: 0, y: 1 },
  "Too low": { x: 0, y: -1 },
};

export function compensate(
  current: Shift,
  error: keyof typeof errors,
  mm: number,
): Shift {
  const limit = (v: number) => Math.max(-5, Math.min(5, v));
  return {
    x: limit(current.x + errors[error].x * mm),
    y: limit(current.y + errors[error].y * mm),
  };
}
export function shiftLabel({ x, y }: Shift) {
  return (
    [
      x && Math.abs(x) + " mm " + (x > 0 ? "right" : "left"),
      y && Math.abs(y) + " mm " + (y > 0 ? "down" : "up"),
    ]
      .filter(Boolean)
      .join(", ") || "centered"
  );
}

export function printTransform({ x, y }: Shift, inset: boolean) {
  return `translate(${x}mm, ${y}mm) scale(${inset ? 0.95 : 1})`;
}
