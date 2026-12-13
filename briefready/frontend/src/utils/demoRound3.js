import { generateUuid } from '../hooks/useSession';
import { computeLiveReadiness, getResolvedEditTracking } from './highlight';

const DEMO_SHARES_KEY = 'briefready_demo_shares_v1';
const DEMO_FROZEN_KEY = 'briefready_demo_frozen_v1';

function findCodePointSpan(text, regex) {
  const match = regex.exec(text);
  if (!match || !match[0]) return null;
  const quote = match[0];
  const start = Array.from(text.slice(0, match.index)).length;
  const end = start + Array.from(quote).length;
  return { exact_quote: quote, start, end };
}

/**
 * Build a deterministic, verified MergeProposal in offline/demo mode.
 */
export function buildDemoMergeProposal(brief, replyText) {
  const normalized = String(replyText || '').replace(/\s+/g, ' ').trim();
  const msgId = `reply_${(brief?.messages?.length || 0) + 1}`;
  const now = new Date().toISOString();

  const patterns = [
    {
      match: /(?:rs\.?|inr|₹|\$)\s?[\d,]+(?:\s*(?:k|thousand|lakh))?/i,
      categories: ['budget'],
      matchLabels: ['budget'],
      labelFallback: 'Budget range',
      fieldKey: 'budget',
    },
    {
      match: /\b(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|\d+\s*(?:days?|weeks?|months?))\b/i,
      categories: ['timeline'],
      matchLabels: ['launch', 'date', 'timeline'],
      labelFallback: 'Launch date',
      fieldKey: 'launch_date',
    },
    {
      match: /\b(?:\d+\s*pages?|home[^.!\n]{0,40}contact)\b/i,
      categories: ['deliverables'],
      matchLabels: ['page'],
      labelFallback: 'Pages needed',
      fieldKey: 'pages',
    },
    {
      match: /\b(?:whatsapp|upi|razorpay|stripe|cash on delivery|cod|online payment|no online payment)\b/i,
      categories: ['functional_scope'],
      matchLabels: ['order', 'payment'],
      labelFallback: "What 'order' means",
      fieldKey: 'order_method',
    },
    {
      match: /\b(?:photos? ready|we have photos|we have all[^.!\n]{0,30}photos|menu text|logo ready|already have (?:photos|logo))\b/i,
      categories: ['assets_hosting'],
      matchLabels: ['photo', 'menu text', 'content', 'media'],
      labelFallback: 'Content supplier',
      fieldKey: 'content_supplier',
    },
    {
      match: /\b(?:domain|godaddy|namecheap|hosting|vercel|netlify)\b/i,
      categories: ['assets_hosting'],
      matchLabels: ['domain', 'hosting'],
      labelFallback: 'Domain and hosting',
      fieldKey: 'domain_hosting',
    },
    {
      match: /\b(?:pickup|delivery area|local delivery|pan-?india|citywide|within\s+\d+\s*km)\b/i,
      categories: ['functional_scope'],
      matchLabels: ['delivery', 'pickup'],
      labelFallback: 'Delivery area and pickup',
      fieldKey: 'delivery_pickup',
    },
    {
      match: /\b(?:\d+\s*revisions?|unlimited revisions?|revision round)\b/i,
      categories: ['deliverables'],
      matchLabels: ['revision', 'done'],
      labelFallback: "Revisions and 'done' criteria",
      fieldKey: 'revisions_and_done',
    },
  ];

  const openItems = [
    ...(brief?.unclear_items || []),
    ...(brief?.missing_items || []),
  ];
  const usedTargets = new Set();
  const changes = [];

  for (const rule of patterns) {
    const span = findCodePointSpan(normalized, rule.match);
    if (!span) continue;

    const target =
      openItems.find((it) => {
        if (usedTargets.has(it.id)) return false;
        const lbl = (it.label || '').toLowerCase();
        return (
          rule.matchLabels.some((kw) => lbl.includes(kw)) ||
          lbl.includes(rule.labelFallback.toLowerCase())
        );
      }) ||
      openItems.find(
        (it) => !usedTargets.has(it.id) && rule.categories.includes(it.category)
      );
    if (target) usedTargets.add(target.id);

    const isNegated = /\bno\s+online\s+payment\b|\bwithout\b/i.test(span.exact_quote);
    const chgIdx = changes.length + 1;

    changes.push({
      id: `chg_${chgIdx}`,
      change_type: target ? 'resolved' : 'added',
      target_item_id: target ? target.id : null,
      before: target || null,
      after: {
        id: target ? target.id : `c_demo_${chgIdx}`,
        category: target ? target.category : rule.categories[0],
        label: target ? target.label : rule.labelFallback,
        status: 'confirmed',
        exact_quote: span.exact_quote,
        start: span.start,
        end: span.end,
        source_id: msgId,
        verified: true,
        reason: null,
        polarity: isNegated ? 'excluded' : 'included',
      },
      match_exact: true,
    });
  }

  // Fallback if the user typed custom reply text that didn't match a keyword rule
  if (changes.length === 0 && normalized.length > 0) {
    const firstSentence = normalized.split(/(?<=[.!?])\s+/)[0] || normalized;
    const quote = Array.from(firstSentence).slice(0, 80).join('');
    const target = openItems[0] || null;
    changes.push({
      id: 'chg_1',
      change_type: target ? 'resolved' : 'added',
      target_item_id: target ? target.id : null,
      before: target,
      after: {
        id: target ? target.id : 'c_demo_1',
        category: target ? target.category : 'functional_scope',
        label: target ? target.label : 'Follow-up clarification',
        status: 'confirmed',
        exact_quote: quote,
        start: 0,
        end: Array.from(quote).length,
        source_id: msgId,
        verified: true,
        reason: null,
        polarity: 'included',
      },
      match_exact: true,
    });
  }

  const baseScore = brief?.readiness?.score ?? 35;
  const openBefore = brief?.readiness?.open_decisions ?? openItems.length;
  const resolvedCount = changes.filter((c) => c.change_type === 'resolved').length;
  const openAfter = Math.max(0, openBefore - resolvedCount);
  const scoreAfter = Math.min(100, baseScore + resolvedCount * 10 + (changes.length - resolvedCount) * 3);
  const riskAfter = scoreAfter < 50 ? 'high' : scoreAfter < 75 ? 'medium' : 'low';

  return {
    proposal_id: `demo-prop-${generateUuid()}`,
    brief_id: brief.id,
    base_version: brief.version || 1,
    status: 'pending',
    created_at: now,
    message: {
      id: msgId,
      raw_text: normalized,
      normalization: { changed: normalized !== replyText, changes: [] },
      received_at: now,
    },
    changes,
    unverified_claims: [],
    score_diff: {
      score_before: baseScore,
      score_after: scoreAfter,
      score_delta: scoreAfter - baseScore,
      risk_before: brief?.readiness?.risk_level || 'high',
      risk_after: riskAfter,
      open_decisions_before: openBefore,
      open_decisions_after: openAfter,
    },
    verification_proof: {
      exact_matches: changes.length,
      tolerant_matches: 0,
      unverified_items: 0,
      normalization_changed: normalized !== replyText,
    },
    proposed_questions: (brief?.client_questions || []).filter(
      (q) => !usedTargets.has(q.item_id)
    ),
  };
}

/**
 * Apply selected changes from a demo proposal onto a demo Brief, recording a Revision snapshot.
 */
export function applyDemoMergeProposal(brief, proposal, approvedChangeIds) {
  const approvedSet = new Set(approvedChangeIds || []);
  const selected = (proposal?.changes || []).filter((c) => approvedSet.has(c.id));
  if (selected.length === 0) return brief;

  const now = new Date().toISOString();
  const prevSnapshot = {
    raw_text: brief.raw_text,
    project_type: brief.project_type,
    readiness: brief.readiness,
    normalization: brief.normalization || null,
    verification_proof: brief.verification_proof || null,
    confirmed_items: brief.confirmed_items || [],
    unclear_items: brief.unclear_items || [],
    missing_items: brief.missing_items || [],
    unverified_items: brief.unverified_items || [],
    editable_brief: brief.editable_brief || {},
    checklist: brief.checklist || [],
    client_questions: brief.client_questions || [],
    messages: brief.messages || [],
  };

  const revision = {
    saved_at: now,
    version: brief.version || 1,
    editable_brief: prevSnapshot.editable_brief,
    checklist: prevSnapshot.checklist,
    readiness: prevSnapshot.readiness,
    analysis_snapshot: prevSnapshot,
  };

  const touchedIds = new Set(selected.map((c) => c.target_item_id).filter(Boolean));
  let confirmed = [...(brief.confirmed_items || [])].filter((it) => !touchedIds.has(it.id));
  const unclear = [...(brief.unclear_items || [])].filter((it) => !touchedIds.has(it.id));
  const missing = [...(brief.missing_items || [])].filter((it) => !touchedIds.has(it.id));

  const nextEditable = structuredClone(brief.editable_brief || {});
  const nextChecklist = [...(brief.checklist || [])];

  selected.forEach((chg, idx) => {
    const afterItem = chg.after;
    if (afterItem.status === 'confirmed') {
      confirmed.push(afterItem);
    } else {
      unclear.push(afterItem);
    }

    // Update linked editable_brief row if one matches item_id or category
    const linkedKey = Object.keys(nextEditable).find(
      (k) =>
        nextEditable[k].item_id === chg.target_item_id ||
        (!chg.target_item_id && nextEditable[k].category === afterItem.category && nextEditable[k].value === 'To be confirmed')
    );
    if (linkedKey) {
      nextEditable[linkedKey] = {
        ...nextEditable[linkedKey],
        value: afterItem.exact_quote,
        status: afterItem.status,
        item_id: afterItem.id,
        edited: false,
      };
    } else if (!chg.target_item_id) {
      nextEditable[`reply_item_${idx + 1}`] = {
        label: afterItem.label,
        category: afterItem.category,
        value: afterItem.exact_quote,
        status: afterItem.status,
        item_id: afterItem.id,
        edited: false,
      };
    }

    if (
      afterItem.status === 'confirmed' &&
      afterItem.polarity !== 'excluded' &&
      (afterItem.category === 'deliverables' || afterItem.category === 'functional_scope') &&
      !nextChecklist.some((c) => c.item_id === afterItem.id)
    ) {
      nextChecklist.push({
        id: `k_demo_${Date.now()}_${idx}`,
        text: `${afterItem.label}: ${afterItem.exact_quote}`,
        item_id: afterItem.id,
        done: false,
      });
    }
  });

  const nextMessages = [...(brief.messages || [])];
  if (!nextMessages.some((m) => m.id === proposal.message.id)) {
    nextMessages.push(proposal.message);
  }

  const draftBrief = {
    ...brief,
    version: (brief.version || 1) + 1,
    confirmed_items: confirmed,
    unclear_items: unclear,
    missing_items: missing,
    editable_brief: nextEditable,
    checklist: nextChecklist,
    client_questions: (brief.client_questions || []).filter(
      (q) => !touchedIds.has(q.item_id)
    ),
    messages: nextMessages,
    revisions: [...(brief.revisions || []), revision],
  };

  const live = computeLiveReadiness({ ...draftBrief, is_demo: true });
  return {
    ...draftBrief,
    readiness: {
      score: live.score,
      risk_level: live.risk_level,
      open_decisions: unclear.length + missing.length,
    },
  };
}

/**
 * Deterministic Milestone & Blocker Plan generator for offline/demo mode.
 */
export function buildDemoPlan(brief) {
  const confirmed = (brief?.confirmed_items || []).filter((i) => i.polarity !== 'excluded');
  const { resolvedItemIds } = getResolvedEditTracking(brief);
  const openItems = [...(brief?.unclear_items || []), ...(brief?.missing_items || [])].filter(
    (i) => !resolvedItemIds.has(i.id)
  );
  const findOpen = (cats) => openItems.filter((i) => cats.includes(i.category)).map((i) => i.id);

  const tasks = [];
  const budgetOpen = findOpen(['budget']);
  const assetsOpen = openItems
    .filter(
      (i) =>
        i.category === 'assets_hosting' &&
        !(i.label || '').toLowerCase().includes('domain')
    )
    .map((i) => i.id);
  const domainOpen = openItems
    .filter(
      (i) =>
        i.category === 'assets_hosting' &&
        (i.label || '').toLowerCase().includes('domain')
    )
    .map((i) => i.id);
  const scopeOpen = findOpen(['functional_scope']);
  const timelineOpen = findOpen(['timeline']);

  tasks.push({
    id: 'cp_scope_budget',
    title: 'Confirm budget range and payment terms',
    description: 'Agree on budget and milestone payment schedule before kickoff.',
    owner: 'client',
    phase: 'kickoff',
    milestone_id: 'm_kickoff',
    source_item_ids: [],
    depends_on: [],
    blocked_by_item_ids: budgetOpen,
    blocked: budgetOpen.length > 0,
    blocker_reason: budgetOpen.length > 0 ? 'Awaiting confirmed budget range from client.' : null,
  });

  tasks.push({
    id: 'cp_content',
    title: 'Provide photos, copy, and brand assets',
    description: 'Supply final text, product photos, and brand references needed for design.',
    owner: 'client',
    phase: 'design_content',
    milestone_id: 'm_design_content',
    source_item_ids: [],
    depends_on: [],
    blocked_by_item_ids: assetsOpen,
    blocked: assetsOpen.length > 0,
    blocker_reason: assetsOpen.length > 0 ? 'Awaiting client content and asset confirmation.' : null,
  });

  if (confirmed.length > 0) {
    const firstConfirmed = confirmed[0];
    tasks.push({
      id: 't1',
      title: `Scope & architecture setup for ${firstConfirmed.label}`,
      description: `Translate confirmed "${firstConfirmed.exact_quote}" into wireframes and sprint setup.`,
      owner: 'builder',
      phase: 'kickoff',
      milestone_id: 'm_kickoff',
      source_item_ids: [firstConfirmed.id],
      depends_on: ['cp_scope_budget'],
      blocked_by_item_ids: timelineOpen,
      blocked: budgetOpen.length > 0 || timelineOpen.length > 0,
      blocker_reason:
        budgetOpen.length > 0
          ? 'Blocked by upstream client prerequisite: Confirm budget range.'
          : timelineOpen.length > 0
          ? 'Awaiting confirmed launch timeline.'
          : null,
    });
  }

  confirmed.slice(0, 4).forEach((item, idx) => {
    const id = `t${idx + 2}`;
    const needsContent = item.category === 'deliverables' || item.category === 'functional_scope';
    const deps = needsContent ? ['cp_content'] : [];
    const upstreamBlocked = needsContent && assetsOpen.length > 0;
    const itemBlockers = item.category === 'functional_scope' ? scopeOpen : [];
    const isBlocked = upstreamBlocked || itemBlockers.length > 0;

    tasks.push({
      id,
      title: `Build ${item.label.toLowerCase()}`,
      description: `Implement confirmed requirement grounded in "${item.exact_quote}".`,
      owner: 'builder',
      phase: idx === 0 ? 'design_content' : 'build',
      milestone_id: idx === 0 ? 'm_design_content' : 'm_build',
      source_item_ids: [item.id],
      depends_on: deps,
      blocked_by_item_ids: itemBlockers,
      blocked: isBlocked,
      blocker_reason: isBlocked
        ? upstreamBlocked
          ? 'Blocked on client assets/content delivery.'
          : 'Blocked on open functional scope clarification.'
        : null,
    });
  });

  if (brief?.project_type === 'website' || domainOpen.length > 0) {
    tasks.push({
      id: 'cp_domain_hosting',
      title: 'Provide domain registrar and hosting access',
      description: 'Confirm domain ownership and hosting login access before production launch.',
      owner: 'client',
      phase: 'launch',
      milestone_id: 'm_launch',
      source_item_ids: [],
      depends_on: confirmed.length > 0 ? ['t2'] : [],
      blocked_by_item_ids: domainOpen,
      blocked: domainOpen.length > 0,
      blocker_reason:
        domainOpen.length > 0 ? 'Awaiting domain and hosting owner confirmation.' : null,
    });
  }

  const milestonesMeta = [
    { id: 'm_kickoff', title: 'Kickoff & Alignment', phase: 'kickoff', order: 1 },
    { id: 'm_design_content', title: 'Design & Content', phase: 'design_content', order: 2 },
    { id: 'm_build', title: 'Core Build', phase: 'build', order: 3 },
    { id: 'm_launch', title: 'Launch & Handover', phase: 'launch', order: 4 },
  ];

  const milestones = milestonesMeta
    .map((m) => {
      const mTasks = tasks.filter((t) => t.milestone_id === m.id);
      if (mTasks.length === 0) return null;
      const blockedCount = mTasks.filter((t) => t.blocked).length;
      return {
        ...m,
        task_ids: mTasks.map((t) => t.id),
        blocked: blockedCount > 0,
        ready_count: mTasks.length - blockedCount,
        blocked_count: blockedCount,
      };
    })
    .filter(Boolean);

  const builderCount = tasks.filter((t) => t.owner === 'builder').length;
  const clientCount = tasks.filter((t) => t.owner === 'client').length;
  const blockedCount = tasks.filter((t) => t.blocked).length;

  return {
    milestones,
    tasks,
    summary: {
      total_tasks: tasks.length,
      builder_tasks: builderCount,
      client_prerequisites: clientCount,
      ready_tasks: tasks.length - blockedCount,
      blocked_tasks: blockedCount,
      dropped_untraced_tasks: 0,
    },
  };
}

/**
 * Deterministic Conflict Report generator for offline/demo mode.
 */
export function buildDemoConflicts(brief) {
  const conflicts = [];
  const raw = brief?.raw_text || '';
  const allMessagesText = [
    raw,
    ...(brief?.messages || []).map((m) => m.raw_text || ''),
  ]
    .join('\n')
    .toLowerCase();

  const { resolvedItemIds } = getResolvedEditTracking(brief);
  const stillOpenUnclear = (brief?.unclear_items || []).filter(
    (i) => !resolvedItemIds.has(i.id)
  );
  const stillOpenMissing = (brief?.missing_items || []).filter(
    (i) => !resolvedItemIds.has(i.id)
  );
  const stillOpenAll = [...stillOpenUnclear, ...stillOpenMissing];

  const timelineStillOpen = stillOpenAll.some((i) => i.category === 'timeline');
  const budgetStillOpen = stillOpenAll.some((i) => i.category === 'budget');
  const scopeMethodResolvedToEnquiry =
    allMessagesText.includes('whatsapp enquiry') ||
    allMessagesText.includes('enquiry form');

  // Check classic fast-timeline vs heavy-scope feasibility cue
  const fastSpan = findCodePointSpan(raw, /\b(?:\d-day\s+job|asap|how fast|urgent|2\s*days?)\b/i);
  const scopeItem = (brief?.confirmed_items || []).find(
    (i) => i.category === 'functional_scope' && i.verified
  );
  const budgetUnclear = stillOpenUnclear.find(
    (i) => (i.category === 'budget' || i.category === 'timeline') && i.verified
  );

  // Only flag initial urgent-order clash if timeline/budget/order workflow haven't already been clarified cleanly
  const isStrictUrgentDayRush = /\b(?:\d-day\s+job|2\s*days?)\b/i.test(raw);
  if (
    fastSpan &&
    scopeItem &&
    (allMessagesText.includes('e-commerce') ||
      allMessagesText.includes('order') ||
      allMessagesText.includes('tracking')) &&
    (isStrictUrgentDayRush || timelineStillOpen || budgetStillOpen || !scopeMethodResolvedToEnquiry)
  ) {
    conflicts.push({
      id: 'cf_demo_1',
      kind: 'feasibility_warning',
      severity: 'high',
      title: 'Ambitious scope vs aggressive timeline',
      explanation:
        'Ordering/e-commerce functionality requires payment/form validation, testing, and review cycles that may clash with an urgent timeline.',
      quote_a: {
        exact_quote: scopeItem.exact_quote,
        start: scopeItem.start,
        end: scopeItem.end,
        source_id: scopeItem.source_id || null,
        item_id: scopeItem.id,
        verified: true,
      },
      quote_b: {
        exact_quote: fastSpan.exact_quote,
        start: fastSpan.start,
        end: fastSpan.end,
        source_id: null,
        item_id: null,
        verified: true,
      },
      source: 'rule',
    });
  } else if (scopeItem && budgetUnclear && scopeItem.start !== budgetUnclear.start) {
    conflicts.push({
      id: 'cf_demo_1',
      kind: 'feasibility_warning',
      severity: 'medium',
      title: 'Scope expectations vs unpriced budget/timeline',
      explanation:
        'Client requested functional scope while keeping budget or deadline open-ended; align scope boundaries before quoting.',
      quote_a: {
        exact_quote: scopeItem.exact_quote,
        start: scopeItem.start,
        end: scopeItem.end,
        source_id: scopeItem.source_id || null,
        item_id: scopeItem.id,
        verified: true,
      },
      quote_b: {
        exact_quote: budgetUnclear.exact_quote,
        start: budgetUnclear.start,
        end: budgetUnclear.end,
        source_id: budgetUnclear.source_id || null,
        item_id: budgetUnclear.id,
        verified: true,
      },
      source: 'rule',
    });
  }

  return {
    conflicts,
    summary: {
      total: conflicts.length,
      contradictions: conflicts.filter((c) => c.kind === 'contradiction').length,
      feasibility_warnings: conflicts.filter((c) => c.kind === 'feasibility_warning').length,
      rule_detected: conflicts.length,
      ai_detected: 0,
      dropped_unverified: 0,
    },
  };
}

/**
 * Compute real SHA-256 baseline hash in browser for Demo Mode Freeze & Share.
 */
async function sha256Hex(text) {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return '0'.repeat(64);
}

export async function freezeDemoBrief(brief) {
  const snapshot = {
    raw_text: brief.raw_text,
    project_type: brief.project_type,
    readiness: brief.readiness,
    normalization: brief.normalization || null,
    verification_proof: brief.verification_proof || null,
    confirmed_items: brief.confirmed_items || [],
    unclear_items: brief.unclear_items || [],
    missing_items: brief.missing_items || [],
    unverified_items: brief.unverified_items || [],
    editable_brief: brief.editable_brief || {},
    checklist: brief.checklist || [],
    client_questions: brief.client_questions || [],
    messages: brief.messages || [],
  };
  const hash = await sha256Hex(JSON.stringify(snapshot));
  const frozen = {
    freeze_id: `demo-freeze-${generateUuid()}`,
    brief_id: brief.id,
    brief_version: brief.version || 1,
    baseline_hash: hash,
    frozen_at: new Date().toISOString(),
    snapshot,
  };
  try {
    const existing = JSON.parse(localStorage.getItem(DEMO_FROZEN_KEY) || '{}');
    existing[frozen.freeze_id] = frozen;
    localStorage.setItem(DEMO_FROZEN_KEY, JSON.stringify(existing));
  } catch {
    // ignore storage errors
  }
  return frozen;
}

export function createDemoShareLink(brief, freezeId, expiresInHours = 168) {
  const token = `demo-share-${generateUuid()}`;
  const expiresAt = new Date(Date.now() + expiresInHours * 3600 * 1000).toISOString();
  const record = {
    token,
    freeze_id: freezeId,
    brief_id: brief.id,
    brief_version: brief.version || 1,
    expires_at: expiresAt,
    share_path: `/shared/${token}`,
    revoked: false,
  };
  try {
    const existing = JSON.parse(localStorage.getItem(DEMO_SHARES_KEY) || '{}');
    existing[token] = record;
    localStorage.setItem(DEMO_SHARES_KEY, JSON.stringify(existing));
  } catch {
    // ignore
  }
  return record;
}

export function revokeDemoShareLink(token) {
  try {
    const existing = JSON.parse(localStorage.getItem(DEMO_SHARES_KEY) || '{}');
    if (existing[token]) {
      existing[token].revoked = true;
      localStorage.setItem(DEMO_SHARES_KEY, JSON.stringify(existing));
    }
  } catch {
    // ignore
  }
}

export function getDemoSharedBrief(token) {
  try {
    const shares = JSON.parse(localStorage.getItem(DEMO_SHARES_KEY) || '{}');
    const share = shares[token];
    if (!share || share.revoked || new Date(share.expires_at).getTime() <= Date.now()) {
      return null;
    }
    const frozens = JSON.parse(localStorage.getItem(DEMO_FROZEN_KEY) || '{}');
    return frozens[share.freeze_id] || null;
  } catch {
    return null;
  }
}
