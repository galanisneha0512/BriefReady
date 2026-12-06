import {
  CATEGORY_ORDER,
  CATEGORY_TITLES,
  TO_BE_CONFIRMED,
  PROJECT_TYPE_LABEL,
} from "./constants";

export function groupBrief(editableBrief) {
  const groups = CATEGORY_ORDER.map((c) => ({
    category: c,
    title: CATEGORY_TITLES[c],
    fields: [],
  }));
  Object.entries(editableBrief || {}).forEach(([key, f]) => {
    const g = groups.find((x) => x.category === f.category);
    if (g) g.fields.push({ key, ...f });
  });
  return groups.filter((g) => g.fields.length);
}

export function questionsToText(questions) {
  if (!questions.length) return "";
  const lines = [...questions]
    .sort((a, b) => a.priority - b.priority)
    .map((q, i) => `${i + 1}. ${q.text.trim()}`);
  return `Hi! Thanks for sharing the details. To give you an accurate quote and timeline, could you clarify a few quick points?\n\n${lines.join("\n")}\n\nThank you!`;
}

export function briefToText(brief) {
  const out = [
    `PROJECT BRIEF (${PROJECT_TYPE_LABEL[brief.project_type] || "General"})`,
    "",
  ];
  groupBrief(brief.editable_brief).forEach((g) => {
    out.push(g.title.toUpperCase());
    g.fields.forEach((f) => out.push(`- ${f.label}: ${f.value}`));
    out.push("");
  });
  if (brief.checklist?.length) {
    out.push("CHECKLIST");
    brief.checklist.forEach((c) =>
      out.push(`[${c.done ? "x" : " "}] ${c.text}`),
    );
  }
  return out.join("\n").trim();
}

export function briefToMarkdown(brief, questions) {
  const out = [
    `# Project brief: ${PROJECT_TYPE_LABEL[brief.project_type] || "General"}`,
    "",
    "> Original client message",
    ">",
    ...brief.raw_text.split("\n").map((l) => `> ${l}`),
    "",
  ];
  groupBrief(brief.editable_brief).forEach((g) => {
    out.push(`## ${g.title}`, "");
    g.fields.forEach((f) =>
      out.push(
        `- **${f.label}:** ${f.value === TO_BE_CONFIRMED ? "_To be confirmed_" : f.value}`,
      ),
    );
    out.push("");
  });
  if (brief.checklist?.length) {
    out.push("## Checklist", "");
    brief.checklist.forEach((c) =>
      out.push(`- [${c.done ? "x" : " "}] ${c.text}`),
    );
    out.push("");
  }
  if (questions?.length) {
    out.push("## Questions for the client", "");
    [...questions]
      .sort((a, b) => a.priority - b.priority)
      .forEach((q, i) => out.push(`${i + 1}. ${q.text}`));
  }
  return out.join("\n").trim() + "\n";
}

export async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function downloadText(filename, text) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/markdown;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}