/**
 * Round tick values for a count axis from 0 to at least `max`: steps of 1, 2 or 5 times a
 * power of ten, never smaller than 1, about `count` of them.
 */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(
    1,
    [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= raw)!,
  );
  const steps = Math.ceil(max / step);
  return Array.from({ length: steps + 1 }, (_, index) => index * step);
}

/** Which days get a label under the axis: the first, the last, and evenly spaced ones between. */
export function labelledIndexes(length: number, most = 6): Set<number> {
  if (length <= most) return new Set(Array.from({ length }, (_, index) => index));
  const every = Math.ceil((length - 1) / (most - 1));
  const picked = new Set<number>();
  for (let index = 0; index < length - 1; index += every) picked.add(index);
  // The last day always shows; drop a neighbor that would crowd it.
  for (const index of picked)
    if (length - 1 - index < every / 2 && index !== 0) picked.delete(index);
  picked.add(length - 1);
  return picked;
}
