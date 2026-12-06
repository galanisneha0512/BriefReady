"""
ai/rubric.py  -  Stage 2: the fixed checklist of decisions every project needs

Owner: Sneha

WHY A FIXED CHECKLIST
    Without it, "what is missing?" is whatever the AI happens to think of, so two runs
    on the same message could list different gaps. With it, the model is told: "go through
    THESE decisions, one by one, and say for each whether the client confirmed it, left it
    vague, or never mentioned it". That is what makes the gaps repeatable (plan, section 3.5).

    The checklist grows with the project type: a website needs a domain-and-hosting decision,
    a logo job needs file formats, an app needs platforms.

The checklist is grouped into the six pillars from the plan (schemas.Category).
"""

from dataclasses import dataclass

from ai.schemas import Category, ProjectType


@dataclass(frozen=True)
class Decision:
    """One decision a builder needs answered before quoting."""
    category: Category
    label: str       # short title. Gemini reuses it as the item label, so wording stays consistent run to run
    look_for: str    # plain-language hint telling the model what counts as an answer


# ----------------------------------------------------------------------------
# Decisions that apply to EVERY kind of project
# ----------------------------------------------------------------------------
COMMON: list[Decision] = [
    Decision(Category.IDENTITY, "Client / brand name", "Who the client or business is."),
    Decision(Category.IDENTITY, "Target audience", "Who will use or see the result (customers, patients, students...)."),

    Decision(Category.DELIVERABLES, "Type of deliverable", "What is to be made: website, app, logo, poster..."),
    Decision(Category.DELIVERABLES, "Size of the work", "How many pages, screens, items or variants."),
    Decision(Category.DELIVERABLES, "Design style", "Look and feel, reference examples, brand colours."),
    Decision(Category.DELIVERABLES, "Revisions and 'done' criteria", "How many rounds of changes are included and what counts as finished."),

    Decision(Category.FUNCTIONAL_SCOPE, "Core features", "The specific things users must be able to do."),
    Decision(Category.FUNCTIONAL_SCOPE, "How the main action works", "What the key action involves in practice, e.g. what 'order' or 'book' really means."),

    Decision(Category.TIMELINE, "Launch / delivery date", "A specific date or deadline."),
    Decision(Category.TIMELINE, "Review time", "When, and for how long, the client will give feedback."),

    Decision(Category.BUDGET, "Budget range", "A number or range the work must fit within."),
    Decision(Category.BUDGET, "Payment terms", "Advance, milestones, who pays for tools or licences."),

    Decision(Category.ASSETS_HOSTING, "Content supplier", "Who provides the text, photos, logo and other material."),
    Decision(Category.ASSETS_HOSTING, "Ownership after delivery", "Who owns and maintains the result and its source files."),
]

# ----------------------------------------------------------------------------
# Extra decisions per project type
# ----------------------------------------------------------------------------
EXTRAS: dict[ProjectType, list[Decision]] = {
    ProjectType.WEBSITE: [
        Decision(Category.FUNCTIONAL_SCOPE, "Payments and enquiries", "Whether visitors pay online or send an enquiry, and by which method."),
        Decision(Category.FUNCTIONAL_SCOPE, "Content updates", "Whether the client must be able to edit the site themselves."),
        Decision(Category.ASSETS_HOSTING, "Domain and hosting", "Who buys, owns and pays for the domain name and hosting."),
    ],
    ProjectType.MOBILE_APP: [
        Decision(Category.FUNCTIONAL_SCOPE, "Platforms", "Android, iOS or both."),
        Decision(Category.FUNCTIONAL_SCOPE, "Accounts and login", "Whether users sign up or log in."),
        Decision(Category.FUNCTIONAL_SCOPE, "Backend and data", "What data is stored and where it lives."),
        Decision(Category.ASSETS_HOSTING, "Store publishing", "Who owns the Play Store / App Store accounts and pays the fees."),
    ],
    ProjectType.DESIGN: [
        Decision(Category.DELIVERABLES, "File formats", "Formats needed, e.g. PNG, SVG, PDF, editable source files."),
        Decision(Category.DELIVERABLES, "Number of concepts", "How many initial options the client expects."),
        Decision(Category.DELIVERABLES, "Where it will be used", "Print, social media, web, packaging, and the sizes needed."),
        Decision(Category.ASSETS_HOSTING, "Brand assets", "Existing logo, colours, fonts or guidelines to follow."),
    ],
    ProjectType.GENERAL: [],
}

# Order in which the pillars are shown to the model and in the UI.
CATEGORY_ORDER: list[Category] = [
    Category.IDENTITY, Category.DELIVERABLES, Category.FUNCTIONAL_SCOPE,
    Category.TIMELINE, Category.BUDGET, Category.ASSETS_HOSTING,
]

CATEGORY_TITLES: dict[Category, str] = {
    Category.IDENTITY: "IDENTITY",
    Category.DELIVERABLES: "DELIVERABLES",
    Category.FUNCTIONAL_SCOPE: "FUNCTIONAL SCOPE",
    Category.TIMELINE: "TIMELINE",
    Category.BUDGET: "BUDGET",
    Category.ASSETS_HOSTING: "ASSETS AND HOSTING",
}


def decisions_for(project_type: ProjectType) -> list[Decision]:
    """The full checklist for one project type: common decisions + that type's extras."""
    return COMMON + EXTRAS[project_type]


def format_rubric(project_type: ProjectType) -> str:
    """
    The checklist as plain text, grouped by pillar, ready to paste into the prompt, e.g.

        TIMELINE (category: timeline)
        - Launch / delivery date: A specific date or deadline.
    """
    decisions = decisions_for(project_type)
    blocks: list[str] = []
    for category in CATEGORY_ORDER:
        rows = [d for d in decisions if d.category == category]
        if not rows:
            continue
        lines = [f"{CATEGORY_TITLES[category]} (category: {category.value})"]
        lines += [f"- {d.label}: {d.look_for}" for d in rows]
        blocks.append("\n".join(lines))
    return "\n\n".join(blocks)