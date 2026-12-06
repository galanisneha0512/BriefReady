import { getBriefTitle } from './highlight';

/**
 * Compose a polite, plain-language follow-up note from the selected client_questions.
 */
export function buildClientFollowUpMessage(brief, includedIds = null) {
  const clientField = brief?.editable_brief?.client_name;
  const clientName =
    clientField && clientField.value && clientField.value !== 'To be confirmed'
      ? clientField.value
      : 'your project';

  const questions = (brief?.client_questions || [])
    .filter((q) => !includedIds || includedIds.has(q.id))
    .slice()
    .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));

  if (questions.length === 0) {
    return `Hi! Thanks for sharing the details for ${clientName}. Everything looks clear so far \u2014 I'll prepare the quote shortly.`;
  }

  const lines = questions.map((q, idx) => `${idx + 1}. ${q.text}`);
  return (
    `Hi! Thanks for sharing the details for ${clientName}. ` +
    `Before I send an accurate quote and timeline, could you confirm ${questions.length} quick point${
      questions.length === 1 ? '' : 's'
    }?\n\n${lines.join('\n')}`
  );
}

export function buildWhatsAppUrl(message) {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function buildMailtoUrl(brief, message) {
  const subject = `Quick scope questions \u2014 ${getBriefTitle(brief)}`;
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
}

export async function copyToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(textarea);
  return ok;
}
