// The backend's start/end offsets are Python code-point indexes. JavaScript strings
// are UTF-16, so any emoji in the message would shift every highlight after it.
// This map converts code-point index -> UTF-16 index.
export function buildOffsetMap(text) {
  const map = [];
  let u = 0;
  for (const ch of text) {
    map.push(u);
    u += ch.length;
  }
  map.push(u);
  return map;
}

/**
 * Splits `text` into segments, each knowing which audit items cover it.
 * Handles overlaps (e.g. "order cakes" belongs to c4 and u3).
 * Returns plain data, so React renders text nodes and never needs dangerouslySetInnerHTML.
 */
export function buildSegments(text, items) {
  if (!text) return [];
  const map = buildOffsetMap(text);
  const cpLen = map.length - 1;

  const spans = items
    .filter(
      (i) =>
        i.verified &&
        Number.isInteger(i.start) &&
        Number.isInteger(i.end) &&
        i.end > i.start &&
        i.end <= cpLen,
    )
    .map((i) => ({
      id: i.id,
      status: i.status,
      a: map[i.start],
      b: map[i.end],
    }));

  const cuts = new Set([0, text.length]);
  spans.forEach((s) => {
    cuts.add(s.a);
    cuts.add(s.b);
  });
  const points = [...cuts].sort((x, y) => x - y);

  const out = [];
  for (let k = 0; k < points.length - 1; k++) {
    const a = points[k];
    const b = points[k + 1];
    const cover = spans.filter((s) => s.a <= a && s.b >= b);
    out.push({
      text: text.slice(a, b),
      key: `${a}-${b}`,
      ids: cover.map((s) => s.id),
      statuses: cover.map((s) => s.status),
    });
  }
  return out;
}
