import mockAnalyzeResponse from './analyzeResponse.json';

function verifiedItem(rawText, id, category, label, status, quote, reason = null) {
  if (status === 'missing' || !quote) {
    return {
      id,
      category,
      label,
      status: 'missing',
      exact_quote: null,
      start: null,
      end: null,
      verified: false,
      reason,
    };
  }
  const idx = rawText.indexOf(quote);
  if (idx === -1) {
    return {
      id,
      category,
      label,
      status,
      exact_quote: quote,
      start: null,
      end: null,
      verified: false,
      reason: 'The AI cited wording that does not appear in the client message.',
    };
  }
  return {
    id,
    category,
    label,
    status,
    exact_quote: quote,
    start: idx,
    end: idx + quote.length,
    verified: true,
    reason: status === 'confirmed' ? null : reason,
  };
}

/**
 * Curated sample client messages from docs/sample_messages/samples.json
 * so users and judges can test edge cases in 1 click.
 */
export const SAMPLE_MESSAGES = [
  {
    key: 'sweet-crumbs',
    label: 'Bakery website (High risk)',
    subtitle: 'Sweet Crumbs \u00b7 Diwali launch',
    projectType: 'website',
    text: "Hey! Need a clean, mobile-friendly website for my bakery 'Sweet Crumbs' before Diwali. Customers should be able to see our menu and order cakes easily. Keep it simple and budget-friendly. Let me know how fast we can launch!",
  },
  {
    key: 'brew-bros',
    label: 'Cafe website (Low risk)',
    subtitle: 'Brew Bros \u00b7 Clear scope & budget',
    projectType: 'website',
    text: "Hi, please build a 5-page website (Home, About, Menu, Gallery, Contact) for my cafe 'Brew Bros' in Nagpur. Mobile-friendly, in green and white like our logo. I will send all photos and the menu text by 10 December. I already own the domain brewbros.in. Launch on 20 December. Budget is Rs 25,000, 50% advance. Two rounds of changes please.",
  },
  {
    key: 'care-plus',
    label: 'Clinic email (Multi-paragraph)',
    subtitle: 'Care Plus \u00b7 Long email offsets',
    projectType: 'website',
    text: "Dear team,\n\nI run Care Plus, a small family clinic in Pune. We would like a website where patients can read about our treatments and book appointment slots.\n\nWe have three doctors and would like each to have a short profile page. We already have a logo in blue and white, and the doctors will send photos next week.\n\nWe would like to go live by 15 January, because we are opening a second branch then. Our budget is somewhere around 30 to 40 thousand rupees, but we can discuss.\n\nPlease let me know if you need anything else.\n\nRegards,\nDr. Mehta",
  },
  {
    key: 'contradiction-app',
    label: 'Contradiction test',
    subtitle: 'E-commerce app \u00b7 2-day conflict',
    projectType: 'mobile_app',
    text: 'Full custom e-commerce app with live order tracking, simple 2-day job. Budget is small.',
  },
  {
    key: 'logo-asap',
    label: 'Ultra-short message',
    subtitle: 'Logo design \u00b7 Missing almost everything',
    projectType: 'design',
    text: 'Need a logo ASAP',
  },
  {
    key: 'hinglish-gym',
    label: 'Hinglish inquiry',
    subtitle: 'Gym website \u00b7 Mixed language',
    projectType: 'website',
    text: 'Bhai mere gym ke liye ek website banana hai, jaldi chahiye, budget kam hai. Members apna plan dekh sake aur online pay kar sake.',
  },
];

function buildBrewBrosDemo(rawText) {
  const confirmed = [
    verifiedItem(rawText, 'c1', 'identity', 'Client / brand name', 'confirmed', "my cafe 'Brew Bros' in Nagpur"),
    verifiedItem(rawText, 'c2', 'deliverables', 'Type of deliverable', 'confirmed', 'website'),
    verifiedItem(rawText, 'c3', 'deliverables', 'Size of the work', 'confirmed', '5-page website (Home, About, Menu, Gallery, Contact)'),
    verifiedItem(rawText, 'c4', 'deliverables', 'Design style', 'confirmed', 'green and white like our logo'),
    verifiedItem(rawText, 'c5', 'functional_scope', 'Mobile-friendly', 'confirmed', 'Mobile-friendly'),
    verifiedItem(rawText, 'c6', 'assets_hosting', 'Content supplier', 'confirmed', 'I will send all photos and the menu text by 10 December'),
    verifiedItem(rawText, 'c7', 'assets_hosting', 'Domain and hosting', 'confirmed', 'I already own the domain brewbros.in'),
    verifiedItem(rawText, 'c8', 'timeline', 'Launch / delivery date', 'confirmed', 'Launch on 20 December'),
    verifiedItem(rawText, 'c9', 'budget', 'Budget range', 'confirmed', 'Budget is Rs 25,000'),
    verifiedItem(rawText, 'c10', 'budget', 'Payment terms', 'confirmed', '50% advance'),
    verifiedItem(rawText, 'c11', 'deliverables', "Revisions and 'done' criteria", 'confirmed', 'Two rounds of changes please'),
  ];
  const missing = [
    verifiedItem(rawText, 'm1', 'assets_hosting', 'Hosting provider', 'missing', null, 'Domain is owned, but hosting setup/fees still need an owner.'),
    verifiedItem(rawText, 'm2', 'timeline', 'Review window', 'missing', null, 'A 20 December launch needs a cutoff for client feedback.'),
  ];
  return {
    id: `demo-brew-${Date.now()}`,
    created_at: new Date().toISOString(),
    project_type: 'website',
    raw_text: rawText,
    readiness: { score: 86, risk_level: 'low', open_decisions: 2 },
    confirmed_items: confirmed,
    unclear_items: [],
    missing_items: missing,
    unverified_items: [],
    editable_brief: {
      client_name: { label: 'Client / brand name', category: 'identity', value: 'Brew Bros (Nagpur)', status: 'confirmed', item_id: 'c1', edited: false },
      type_of_deliverable: { label: 'Type of deliverable', category: 'deliverables', value: 'website', status: 'confirmed', item_id: 'c2', edited: false },
      size_of_the_work: { label: 'Size of the work', category: 'deliverables', value: '5-page website (Home, About, Menu, Gallery, Contact)', status: 'confirmed', item_id: 'c3', edited: false },
      design_style: { label: 'Design style', category: 'deliverables', value: 'green and white like our logo', status: 'confirmed', item_id: 'c4', edited: false },
      revisions_and_done: { label: "Revisions and 'done' criteria", category: 'deliverables', value: 'Two rounds of changes please', status: 'confirmed', item_id: 'c11', edited: false },
      mobile_friendly: { label: 'Mobile-friendly', category: 'functional_scope', value: 'Mobile-friendly', status: 'confirmed', item_id: 'c5', edited: false },
      launch_date: { label: 'Launch / delivery date', category: 'timeline', value: 'Launch on 20 December', status: 'confirmed', item_id: 'c8', edited: false },
      review_time: { label: 'Review time', category: 'timeline', value: 'To be confirmed', status: 'missing', item_id: 'm2', edited: false },
      budget: { label: 'Budget range', category: 'budget', value: 'Budget is Rs 25,000', status: 'confirmed', item_id: 'c9', edited: false },
      payment_terms: { label: 'Payment terms', category: 'budget', value: '50% advance', status: 'confirmed', item_id: 'c10', edited: false },
      content_supplier: { label: 'Content supplier', category: 'assets_hosting', value: 'I will send all photos and the menu text by 10 December', status: 'confirmed', item_id: 'c6', edited: false },
      domain_and_hosting: { label: 'Domain and hosting', category: 'assets_hosting', value: 'To be confirmed', status: 'missing', item_id: 'm1', edited: false },
    },
    checklist: [
      { id: 'k1', text: 'Type of deliverable: website', item_id: 'c2', done: false },
      { id: 'k2', text: 'Size of the work: 5-page website (Home, About, Menu, Gallery, Contact)', item_id: 'c3', done: false },
      { id: 'k3', text: 'Design style: green and white like our logo', item_id: 'c4', done: false },
      { id: 'k4', text: 'Mobile-friendly: Mobile-friendly', item_id: 'c5', done: false },
      { id: 'k5', text: "Revisions and 'done' criteria: Two rounds of changes please", item_id: 'c11', done: false },
    ],
    client_questions: [
      { id: 'q1', priority: 1, text: 'Since you already own brewbros.in, do you already have web hosting or should I set that up for you?', item_id: 'm1' },
      { id: 'q2', priority: 2, text: 'For a 20 December launch, by which date can you review the staging link after 10 December?', item_id: 'm2' },
    ],
    revisions: [],
    is_demo: true,
  };
}

function buildContradictionDemo(rawText) {
  const confirmed = [
    verifiedItem(rawText, 'c1', 'deliverables', 'Type of deliverable', 'confirmed', 'e-commerce app'),
    verifiedItem(rawText, 'c2', 'functional_scope', 'Core features', 'confirmed', 'live order tracking'),
  ];
  const unclear = [
    verifiedItem(rawText, 'u1', 'timeline', 'Launch / delivery date', 'unclear', 'simple 2-day job', 'Scope-timeline conflict: full custom e-commerce with live tracking cannot be built in 2 days.'),
    verifiedItem(rawText, 'u2', 'budget', 'Budget range', 'unclear', 'Budget is small', 'No figure named, and custom live tracking conflicts with a small budget.'),
  ];
  const missing = [
    verifiedItem(rawText, 'm1', 'functional_scope', 'Platforms', 'missing', null, 'Android, iOS, or both must be decided before quoting.'),
    verifiedItem(rawText, 'm2', 'functional_scope', 'Accounts and login', 'missing', null, 'User accounts and order history depend on auth.'),
    verifiedItem(rawText, 'm3', 'assets_hosting', 'Store publishing', 'missing', null, 'Someone must own and pay for Play Store / App Store developer accounts.'),
  ];
  return {
    id: `demo-app-${Date.now()}`,
    created_at: new Date().toISOString(),
    project_type: 'mobile_app',
    raw_text: rawText,
    readiness: { score: 26, risk_level: 'high', open_decisions: 5 },
    confirmed_items: confirmed,
    unclear_items: unclear,
    missing_items: missing,
    unverified_items: [],
    editable_brief: {
      type_of_deliverable: { label: 'Type of deliverable', category: 'deliverables', value: 'e-commerce app', status: 'confirmed', item_id: 'c1', edited: false },
      core_features: { label: 'Core features', category: 'functional_scope', value: 'live order tracking', status: 'confirmed', item_id: 'c2', edited: false },
      platforms: { label: 'Platforms', category: 'functional_scope', value: 'To be confirmed', status: 'missing', item_id: 'm1', edited: false },
      accounts_and_login: { label: 'Accounts and login', category: 'functional_scope', value: 'To be confirmed', status: 'missing', item_id: 'm2', edited: false },
      launch_date: { label: 'Launch / delivery date', category: 'timeline', value: 'To be confirmed', status: 'unclear', item_id: 'u1', edited: false },
      budget: { label: 'Budget range', category: 'budget', value: 'To be confirmed', status: 'unclear', item_id: 'u2', edited: false },
      store_publishing: { label: 'Store publishing', category: 'assets_hosting', value: 'To be confirmed', status: 'missing', item_id: 'm3', edited: false },
    },
    checklist: [
      { id: 'k1', text: 'Type of deliverable: e-commerce app', item_id: 'c1', done: false },
      { id: 'k2', text: 'Core features: live order tracking', item_id: 'c2', done: false },
    ],
    client_questions: [
      { id: 'q1', priority: 1, text: 'Full custom e-commerce with live tracking usually takes several weeks \u2014 are you looking for a template MVP or a realistic timeline?', item_id: 'u1' },
      { id: 'q2', priority: 2, text: 'Do you need Android, iOS, or both platforms?', item_id: 'm1' },
      { id: 'q3', priority: 3, text: 'What is your approximate budget range for this project?', item_id: 'u2' },
    ],
    revisions: [],
    is_demo: true,
  };
}

/**
 * Build a local demo Brief for offline / backend-unavailable previewing.
 */
export function buildDemoBriefForText(rawText, projectType = 'website') {
  const normalized = (rawText || '').trim();
  if (normalized === SAMPLE_MESSAGES[1].text) {
    return buildBrewBrosDemo(normalized);
  }
  if (normalized === SAMPLE_MESSAGES[3].text) {
    return buildContradictionDemo(normalized);
  }
  if (!normalized || normalized === mockAnalyzeResponse.raw_text) {
    return {
      ...structuredClone(mockAnalyzeResponse),
      id: `demo-${Date.now()}`,
      created_at: new Date().toISOString(),
      is_demo: true,
    };
  }
  return {
    ...structuredClone(mockAnalyzeResponse),
    id: `demo-${Date.now()}`,
    created_at: new Date().toISOString(),
    project_type: projectType,
    is_demo: true,
    note: 'Previewed with the Sweet Crumbs verified dataset while the live AI backend is unavailable.',
  };
}
