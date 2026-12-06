/**
 * Quote highlighting and rubric pillar metadata aligned with ai/schemas.py and ai/rubric.py.
 */

export const CATEGORY_ORDER = [
  'identity',
  'deliverables',
  'functional_scope',
  'timeline',
  'budget',
  'assets_hosting',
];

export const CATEGORY_TITLES = {
  identity: 'Identity',
  deliverables: 'Deliverables',
  functional_scope: 'Functional Scope',
  timeline: 'Timeline',
  budget: 'Budget',
  assets_hosting: 'Assets & Hosting',
};

export const PROJECT_TYPE_LABELS = {
  website: 'Website',
  mobile_app: 'Mobile App',
  design: 'Design',
  general: 'General',
};

/**
 * Flatten confirmed, unclear, missing, and unverified arrays into a single display list.
 */
export function getAllAuditItems(brief) {
  if (!brief) return [];
  return [
    ...(brief.confirmed_items || []),
    ...(brief.unclear_items || []),
    ...(brief.missing_items || []),
    ...(brief.unverified_items || []),
  ];
}

/**
 * Slice rawText using verified [start, end) offsets without duplicating overlapping spans.
 * Always operates on the normalised raw_text returned by the API so indices align.
 */
export function buildHighlightSegments(rawText, items, filterStatus = 'all') {
  const text = rawText || '';
  const valid = (items || [])
    .filter((item) => {
      if (!item || !item.verified) return false;
      if (item.status !== 'confirmed' && item.status !== 'unclear') return false;
      if (filterStatus !== 'all' && item.status !== filterStatus) return false;
      return (
        typeof item.start === 'number' &&
        typeof item.end === 'number' &&
        item.start >= 0 &&
        item.end > item.start &&
        item.end <= text.length
      );
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const segments = [];
  let cursor = 0;

  for (const item of valid) {
    if (item.start < cursor) {
      continue;
    }
    if (item.start > cursor) {
      segments.push({ text: text.slice(cursor, item.start), item: null });
    }
    segments.push({ text: text.slice(item.start, item.end), item });
    cursor = item.end;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), item: null });
  }

  return segments;
}

export const CATEGORY_WEIGHTS = {
  identity: 5,
  deliverables: 20,
  functional_scope: 25,
  timeline: 20,
  budget: 15,
  assets_hosting: 15,
};

/**
 * Compute per-pillar readiness percentages matching ai/scoring.py:
 * area_credit = (confirmed + 0.25 * unclear) / (confirmed + unclear + missing)
 */
export function computePillarBreakdown(brief) {
  const confirmed = brief?.confirmed_items || [];
  const unclear = brief?.unclear_items || [];
  const missing = brief?.missing_items || [];

  return CATEGORY_ORDER.map((category) => {
    const c = confirmed.filter((i) => i.category === category).length;
    const u = unclear.filter((i) => i.category === category).length;
    const m = missing.filter((i) => i.category === category).length;
    const total = c + u + m;
    const pct = total > 0 ? Math.round(((c + 0.25 * u) / total) * 100) : 0;
    return {
      category,
      title: CATEGORY_TITLES[category],
      weight: CATEGORY_WEIGHTS[category],
      confirmed: c,
      unclear: u,
      missing: m,
      pct,
    };
  });
}

/**
 * Infer a friendly display title for a brief from editable_brief.client_name or raw_text.
 */
export function getBriefTitle(brief) {
  if (!brief) return 'Untitled brief';
  const clientField = brief.editable_brief?.client_name;
  const projectLabel = PROJECT_TYPE_LABELS[brief.project_type] || 'Project';
  if (clientField && clientField.value && clientField.value !== 'To be confirmed') {
    return `${clientField.value} \u2014 ${projectLabel}`;
  }
  const snippet = (brief.raw_text || '').replace(/\s+/g, ' ').trim();
  if (!snippet) return `Untitled ${projectLabel}`;
  return snippet.length > 48 ? `${snippet.slice(0, 48)}\u2026` : snippet;
}
