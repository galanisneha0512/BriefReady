export const TO_BE_CONFIRMED = "To be confirmed";
export const MAX_RAW_TEXT_CHARS = 5000;

export const CATEGORY_ORDER = [
  "identity",
  "deliverables",
  "functional_scope",
  "timeline",
  "budget",
  "assets_hosting",
];

export const CATEGORY_TITLES = {
  identity: "Identity",
  deliverables: "Deliverables",
  functional_scope: "Functional scope",
  timeline: "Timeline",
  budget: "Budget",
  assets_hosting: "Assets & hosting",
};

export const PROJECT_TYPES = [
  { value: "website", label: "Website" },
  { value: "mobile_app", label: "Mobile app" },
  { value: "design", label: "Design" },
  { value: "general", label: "General" },
];

export const PROJECT_TYPE_LABEL = Object.fromEntries(
  PROJECT_TYPES.map((t) => [t.value, t.label]),
);

// Full class strings live here so Tailwind can see them.
export const STATUS_META = {
  confirmed: {
    label: "Confirmed",
    chip: "bg-confirmed/10 text-confirmed-ink",
    dot: "bg-confirmed",
    bar: "bg-confirmed",
  },
  unclear: {
    label: "Unclear",
    chip: "bg-unclear/10 text-unclear-ink",
    dot: "bg-unclear",
    bar: "bg-unclear",
  },
  missing: {
    label: "Missing",
    chip: "bg-missing/10 text-missing-ink",
    dot: "bg-missing",
    bar: "bg-missing",
  },
  unverified: {
    label: "Could not be verified",
    chip: "bg-unverified/10 text-unverified-ink",
    dot: "bg-unverified",
    bar: "bg-unverified",
  },
};

export const SAMPLE_MESSAGE =
  "Hey! Need a clean, mobile-friendly website for my bakery 'Sweet Crumbs' before Diwali. Customers should be able to see our menu and order cakes easily. Keep it simple and budget-friendly. Let me know how fast we can launch!";
