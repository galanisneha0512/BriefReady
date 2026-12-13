/**
 * Quote highlighting, rubric pillar metadata, and deterministic readiness scoring
 * aligned with ai/schemas.py, ai/rubric.py, and ai/scoring.py.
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

export const CATEGORY_WEIGHTS = {
  identity: 5,
  deliverables: 20,
  functional_scope: 25,
  timeline: 20,
  budget: 15,
  assets_hosting: 15,
};

const UNCLEAR_CREDIT = 0.25;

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
 * Return a human-friendly source label for a source_id (null -> Initial message).
 */
export function getMessageSourceLabel(brief, sourceId) {
  if (!sourceId) return 'Initial message';
  const idx = (brief?.messages || []).findIndex((m) => m.id === sourceId);
  return idx >= 0 ? `Follow-up reply #${idx + 1}` : sourceId;
}

/**
 * Slice rawText using verified [start, end) offsets without duplicating overlapping spans.
 * Filters items to the specified sourceId (null = initial raw_text, string = MessageSource.id).
 * Always operates on the normalised raw_text returned by the API so Unicode code-point indices align.
 */
export function buildHighlightSegments(
  rawText,
  items,
  filterStatus = 'all',
  sourceId = null,
  activeQuoteSpan = null
) {
  const text = Array.from(rawText || '');
  const targetSource = sourceId ?? null;

  const baseItems = (items || []).filter((item) => {
    if (!item || !item.verified) return false;
    if ((item.source_id ?? null) !== targetSource) return false;
    if (item.status !== 'confirmed' && item.status !== 'unclear') return false;
    if (filterStatus !== 'all' && item.status !== filterStatus) return false;
    return (
      typeof item.start === 'number' &&
      typeof item.end === 'number' &&
      item.start >= 0 &&
      item.end > item.start &&
      item.end <= text.length
    );
  });

  const hasMatchingActiveQuote =
    activeQuoteSpan &&
    (activeQuoteSpan.source_id ?? null) === targetSource &&
    typeof activeQuoteSpan.start === 'number' &&
    typeof activeQuoteSpan.end === 'number' &&
    activeQuoteSpan.end > activeQuoteSpan.start &&
    activeQuoteSpan.end <= text.length;

  // If a conflict quote span is selected and isn't already represented by an identical item span,
  // prioritize it so the conflict highlight is never hidden behind a broader overlapping span.
  let pool = baseItems;
  if (hasMatchingActiveQuote) {
    const exactMatch = baseItems.find(
      (i) => i.start === activeQuoteSpan.start && i.end === activeQuoteSpan.end
    );
    if (!exactMatch) {
      const transient = {
        id: activeQuoteSpan.id || '__conflict_quote__',
        label: activeQuoteSpan.label || 'Conflict quote',
        status: 'unclear',
        verified: true,
        start: activeQuoteSpan.start,
        end: activeQuoteSpan.end,
        source_id: targetSource,
        isTransientQuote: true,
      };
      pool = [
        transient,
        ...baseItems.filter(
          (i) => i.end <= transient.start || i.start >= transient.end
        ),
      ];
    }
  }

  const valid = pool.slice().sort((a, b) => a.start - b.start || b.end - a.end);

  const segments = [];
  let cursor = 0;

  for (const item of valid) {
    if (item.start < cursor) {
      continue;
    }
    if (item.start > cursor) {
      segments.push({ text: text.slice(cursor, item.start).join(''), item: null });
    }
    segments.push({ text: text.slice(item.start, item.end).join(''), item });
    cursor = item.end;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor).join(''), item: null });
  }

  return segments;
}

export function getResolvedEditTracking(brief) {
  const resolvedItemIds = new Set();
  const extraResolvedByCategory = {};

  const unresolvedValues = new Set([
    '', 'to be confirmed', 'tbc', 'tbd',
    'unknown', 'not sure', 'not decided',
    'pending', 'to be decided', 'yet to be decided',
    'yet to be confirmed', 'unsure', '-', '?',
  ]);

  const openItems = new Map(
    [
      ...(brief?.unclear_items || []),
      ...(brief?.missing_items || []),
    ].map((item) => [item.id, item])
  );

  for (const field of Object.values(brief?.editable_brief || {})) {
    const value = String(field?.value ?? '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .replace(/[.!?]+$/, '')
      .trim();

    if (!field?.edited || unresolvedValues.has(value)) continue;

    const item = openItems.get(field.item_id);

    if (
      item &&
      item.category === field.category &&
      item.status === field.status
    ) {
      resolvedItemIds.add(item.id);
    }
  }

  return { resolvedItemIds, extraResolvedByCategory };
}

/**
 * Compute per-pillar readiness percentages matching ai/scoring.py,
 * reflecting human-resolved edits in real time.
 */
export function computePillarBreakdown(brief) {
  const confirmed = brief?.confirmed_items || [];
  const unclear = brief?.unclear_items || [];
  const missing = brief?.missing_items || [];
  const { resolvedItemIds, extraResolvedByCategory } = getResolvedEditTracking(brief);

  return CATEGORY_ORDER.map((category) => {
    const resolvedUnclear = unclear.filter(
      (i) => i.category === category && resolvedItemIds.has(i.id)
    ).length;
    const resolvedMissing = missing.filter(
      (i) => i.category === category && resolvedItemIds.has(i.id)
    ).length;

    const c =
      confirmed.filter((i) => i.category === category).length +
      resolvedUnclear +
      resolvedMissing +
      (extraResolvedByCategory[category] || 0);
    const u = unclear.filter(
      (i) => i.category === category && !resolvedItemIds.has(i.id)
    ).length;
    const m = missing.filter(
      (i) => i.category === category && !resolvedItemIds.has(i.id)
    ).length;

    const total = c + u + m;
    const pct = total > 0 ? Math.round(((c + UNCLEAR_CREDIT * u) / total) * 100) : 0;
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
 * Recompute live readiness score & risk level when the user resolves "To be confirmed" fields,
 * using the exact formula from ai/scoring.py. Falls back to backend brief.readiness if unedited.
 */
export function computeLiveReadiness(brief) {
  const base = brief?.readiness || { score: 0, risk_level: 'high', open_decisions: 0 };
  const isDemo =
    brief?.is_demo ||
    brief?.id === 'demo' ||
    String(brief?.id || '').startsWith('demo-');

  if (!isDemo) {
    const initialScore =
      brief?.revisions?.[0]?.readiness?.score ?? base.score;

    return {
      ...base,
      baseScore: initialScore,
      delta: base.score - initialScore,
    };
  }

  const { resolvedItemIds, extraResolvedByCategory } = getResolvedEditTracking(brief);
  const hasEdits =
    resolvedItemIds.size > 0 || Object.keys(extraResolvedByCategory).length > 0;

  if (!hasEdits) {
    return { ...base, baseScore: base.score, delta: 0 };
  }

  const pillars = computePillarBreakdown(brief);
  const totalWeight = pillars.reduce((sum, p) => sum + p.weight, 0);
  let earned = 0;
  let openDecisions = 0;

  for (const p of pillars) {
    const decisions = p.confirmed + p.unclear + p.missing;
    if (decisions > 0) {
      earned += (p.weight * (p.confirmed + UNCLEAR_CREDIT * p.unclear)) / decisions;
    }
    openDecisions += p.unclear + p.missing;
  }

  const score = totalWeight > 0 ? Math.round((earned / totalWeight) * 100) : base.score;
  const risk_level = score < 50 ? 'high' : score < 75 ? 'medium' : 'low';

  return {
    score,
    risk_level,
    open_decisions: openDecisions,
    baseScore: base.score,
    delta: score - base.score,
  };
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
