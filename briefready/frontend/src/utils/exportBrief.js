import { CATEGORY_ORDER, CATEGORY_TITLES, PROJECT_TYPE_LABELS, getBriefTitle } from './highlight';

const FALLBACK_FIELD_LABELS = {
  client_name: ['Client / brand name', 'identity'],
  project_type: ['Type of deliverable', 'deliverables'],
  mobile_friendly: ['Mobile-friendly', 'functional_scope'],
  features: ['Core features', 'functional_scope'],
  design_style: ['Design style', 'deliverables'],
  order_method: ['How the main action works', 'functional_scope'],
  launch_date: ['Launch / delivery date', 'timeline'],
  budget: ['Budget range', 'budget'],
  pages: ['Pages needed', 'deliverables'],
  content_supplier: ['Content supplier', 'assets_hosting'],
  domain_hosting: ['Domain and hosting', 'assets_hosting'],
  delivery_pickup: ['Delivery area and pickup', 'functional_scope'],
  revisions_and_done: ["Revisions and 'done' criteria", 'deliverables'],
};

/**
 * Normalize an editable_brief entry so both latest BriefField (label+category) and legacy shapes work.
 */
export function normalizeBriefField(key, field) {
  const fallback = FALLBACK_FIELD_LABELS[key] || [
    key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    'deliverables',
  ];
  return {
    key,
    label: field?.label || fallback[0],
    category: field?.category || fallback[1],
    value: field?.value ?? 'To be confirmed',
    status: field?.status ?? 'missing',
    item_id: field?.item_id ?? null,
    edited: Boolean(field?.edited),
  };
}

/**
 * Group editable_brief rows by the 6 rubric pillars in CATEGORY_ORDER.
 */
export function groupBriefFieldsByCategory(editableBrief) {
  const entries = Object.entries(editableBrief || {}).map(([key, field]) =>
    normalizeBriefField(key, field)
  );
  const groups = [];
  for (const cat of CATEGORY_ORDER) {
    const fields = entries.filter((f) => f.category === cat);
    if (fields.length > 0) {
      groups.push({
        category: cat,
        title: CATEGORY_TITLES[cat] || cat,
        fields,
      });
    }
  }
  const known = new Set(CATEGORY_ORDER);
  const other = entries.filter((f) => !known.has(f.category));
  if (other.length > 0) {
    groups.push({ category: 'other', title: 'Other', fields: other });
  }
  return groups;
}

/**
 * Build a clean Markdown document from the verified brief, checklist, and client questions.
 */
export function buildBriefMarkdown(brief) {
  if (!brief) return '';
  const title = getBriefTitle(brief);
  const projectLabel = PROJECT_TYPE_LABELS[brief.project_type] || brief.project_type;
  const readiness = brief.readiness || { score: 0, risk_level: 'high', open_decisions: 0 };

  const lines = [
    `# ${title}`,
    `**Project type:** ${projectLabel}  `,
    `**Brief readiness:** ${readiness.score}/100 (${readiness.risk_level} risk \u00b7 ${readiness.open_decisions} open decisions)`,
    '',
    '## Structured Scope Brief',
  ];

  const groups = groupBriefFieldsByCategory(brief.editable_brief);
  for (const group of groups) {
    lines.push('', `### ${group.title}`);
    for (const f of group.fields) {
      const tag = f.edited ? ' *(edited)*' : f.value === 'To be confirmed' ? ' *(open)*' : '';
      lines.push(`- **${f.label}:** ${f.value}${tag}`);
    }
  }

  if (brief.checklist?.length) {
    lines.push('', '## Confirmed Deliverables Checklist');
    for (const item of brief.checklist) {
      lines.push(`- [${item.done ? 'x' : ' '}] ${item.text}`);
    }
  }

  if (brief.client_questions?.length) {
    lines.push('', '## Questions for Client');
    for (const q of brief.client_questions) {
      lines.push(`${q.priority}. ${q.text}`);
    }
  }

  lines.push('', '---', '_Generated with BriefReady \u2014 evidence-grounded scope audit._');
  return lines.join('\n');
}

/**
 * Trigger a browser download of the brief as a .md file.
 */
export function downloadBriefMarkdown(brief) {
  const md = buildBriefMarkdown(brief);
  const slug =
    getBriefTitle(brief)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'project-brief';
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Format an ISO timestamp as a concise relative string.
 */
export function formatRelativeTime(isoString) {
  if (!isoString) return 'Just now';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Recently';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Format a timestamp as readable date + time (e.g. "7 Dec \u00b7 2:30 AM").
 */
export function formatTimestamp(isoString) {
  if (!isoString) return 'Just now';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Recently';
  const dayMonth = date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${dayMonth} \u00b7 ${time}`;
}


/**
 * Compute detailed evolution diff entries between an older snapshot and the newer state.
 * Supports both editable_brief/checklist diffs and full Round 3 analysis_snapshot item diffs.
 */
export function buildEvolutionEvents(prevSnapshot, nextSnapshot) {
  const events = [];

  // Item-level diffs when analysis_snapshot (or full Brief) is available on both sides
  const prevAnalysis = prevSnapshot?.analysis_snapshot || (prevSnapshot?.confirmed_items ? prevSnapshot : null);
  const nextAnalysis = nextSnapshot?.analysis_snapshot || (nextSnapshot?.confirmed_items ? nextSnapshot : null);

  if (prevAnalysis && nextAnalysis) {
    const prevById = new Map([
      ...(prevAnalysis.confirmed_items || []),
      ...(prevAnalysis.unclear_items || []),
      ...(prevAnalysis.missing_items || []),
    ].map((i) => [i.id, i]));
    const nextItems = [
      ...(nextAnalysis.confirmed_items || []),
      ...(nextAnalysis.unclear_items || []),
      ...(nextAnalysis.missing_items || []),
    ];

    for (const after of nextItems) {
      const before = prevById.get(after.id);
      if (!before) {
        if (after.status !== 'missing') {
          events.push({
            kind: 'added',
            title: `New requirement added: ${after.label}`,
            detail: after.exact_quote ? `"${after.exact_quote}"` : undefined,
          });
        }
      } else if (before.status !== 'confirmed' && after.status === 'confirmed') {
        events.push({
          kind: 'confirmed',
          title: `Promoted to confirmed: ${after.label}`,
          detail: after.exact_quote
            ? `${before.status} \u2192 confirmed ("${after.exact_quote}")`
            : `${before.status} \u2192 confirmed`,
        });
      } else if (before.status === 'confirmed' && after.status === 'unclear') {
        events.push({
          kind: 'removed',
          title: `Reopened as unclear: ${after.label}`,
          detail: after.exact_quote ? `"${after.exact_quote}"` : undefined,
        });
      } else if (
        before.exact_quote !== after.exact_quote ||
        before.status !== after.status ||
        before.polarity !== after.polarity
      ) {
        events.push({
          kind: 'modified',
          title: `Updated requirement: ${after.label}`,
          detail: after.exact_quote ? `"${after.exact_quote}"` : undefined,
        });
      }
    }
  }

  const prevFields = prevSnapshot?.editable_brief || {};
  const nextFields = nextSnapshot?.editable_brief || {};

  for (const key of Object.keys(nextFields)) {
    const before = prevFields[key];
    const after = nextFields[key];
    if (!after) continue;
    const label = normalizeBriefField(key, after).label;

    if (!before) {
      events.push({
        kind: 'added',
        title: `${label} added: ${after.value}`,
      });
    } else if (before.value !== after.value) {
      if (before.value === 'To be confirmed' && after.value !== 'To be confirmed') {
        events.push({
          kind: 'confirmed',
          title: `${label} confirmed: ${after.value}`,
          detail: 'Resolved from "To be confirmed"',
        });
      } else if (after.value === 'To be confirmed') {
        events.push({
          kind: 'removed',
          title: `${label} cleared back to "To be confirmed"`,
          detail: `Was "${before.value}"`,
        });
      } else {
        events.push({
          kind: 'modified',
          title: `${label} updated`,
          detail: `"${before.value}" \u2192 "${after.value}"`,
        });
      }
    }
  }

  const prevList = prevSnapshot?.checklist || [];
  const nextList = nextSnapshot?.checklist || [];
  const prevById = new Map(prevList.map((i) => [i.id, i]));
  const nextById = new Map(nextList.map((i) => [i.id, i]));

  for (const item of nextList) {
    const oldItem = prevById.get(item.id);
    if (!oldItem) {
      events.push({
        kind: 'added',
        title: `Deliverable added: ${item.text}`,
      });
    } else if (!oldItem.done && item.done) {
      events.push({
        kind: 'confirmed',
        title: `Deliverable completed: ${item.text}`,
      });
    } else if (oldItem.done && !item.done) {
      events.push({
        kind: 'modified',
        title: `Deliverable reopened: ${item.text}`,
      });
    }
  }

  for (const oldItem of prevList) {
    if (!nextById.has(oldItem.id)) {
      events.push({
        kind: 'removed',
        title: `Deliverable removed: ${oldItem.text}`,
      });
    }
  }

  return events;
}

/**
 * Build a Markdown handoff document for the dependency-aware Milestone & Blocker Plan.
 */
export function buildPlanMarkdown(brief, plan) {
  if (!plan) return '';
  const title = getBriefTitle(brief);
  const taskById = new Map((plan.tasks || []).map((t) => [t.id, t]));
  const lines = [
    `# Execution & Blocker Plan \u2014 ${title}`,
    `**Version:** v${brief?.version || 1}  `,
    `**Summary:** ${plan.summary.total_tasks} tasks (${plan.summary.builder_tasks} builder, ${plan.summary.client_prerequisites} client prerequisites \u00b7 ${plan.summary.ready_tasks} ready, ${plan.summary.blocked_tasks} blocked)`,
    '',
  ];

  const orderedMilestones = (plan.milestones || []).slice().sort((a, b) => a.order - b.order);
  for (const m of orderedMilestones) {
    lines.push(
      `## ${m.order}. ${m.title} (${m.ready_count} ready, ${m.blocked_count} blocked)`
    );
    const mTasks = (m.task_ids || []).map((id) => taskById.get(id)).filter(Boolean);
    const clientTasks = mTasks.filter((t) => t.owner === 'client');
    const builderTasks = mTasks.filter((t) => t.owner === 'builder');

    if (clientTasks.length > 0) {
      lines.push('', '### Client Prerequisites');
      for (const t of clientTasks) {
        const tag = t.blocked ? ` **[BLOCKED \u2014 ${t.blocker_reason || 'Awaiting Client Input'}]**` : ' *(Ready)*';
        lines.push(`- ${t.title}${tag}${t.description ? ` \u2014 ${t.description}` : ''}`);
      }
    }
    if (builderTasks.length > 0) {
      lines.push('', '### Builder Tasks');
      for (const t of builderTasks) {
        const tag = t.blocked ? ` **[BLOCKED \u2014 ${t.blocker_reason || 'Awaiting Client Input'}]**` : ' *(Ready)*';
        lines.push(`- ${t.title}${tag}${t.description ? ` \u2014 ${t.description}` : ''}`);
      }
    }
    lines.push('');
  }

  lines.push('---', '_Generated with BriefReady Milestone & Blocker Planner._');
  return lines.join('\n');
}
