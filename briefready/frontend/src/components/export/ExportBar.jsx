import { useState } from 'react'
import Button from '../common/Button'
import { briefToMarkdown, briefToText, copyToClipboard, downloadText, questionsToText } from '../../utils/exportBrief'
import { mailtoLink, whatsappLink } from '../../utils/shareLinks'

export default function ExportBar({ brief, questions }) {
  const [copied, setCopied] = useState(null)
  const qText = questionsToText(questions)

  const copy = async (key, text) => {
    if (await copyToClipboard(text)) {
      setCopied(key)
      setTimeout(() => setCopied(null), 1600)
    }
  }

  return (
    <div className="sticky bottom-4 z-20 mt-6 flex justify-center">
      <div className="glass-panel flex max-w-full flex-wrap items-center justify-center gap-1 rounded-[28px] p-1.5 sm:rounded-full" role="toolbar" aria-label="Export and share">
        <Button variant="ghost" size="sm" icon={copied === 'brief' ? 'check' : 'file'} onClick={() => copy('brief', briefToText(brief))}>{copied === 'brief' ? 'Copied' : 'Copy brief'}</Button>
        <Button variant="ghost" size="sm" icon={copied === 'q' ? 'check' : 'copy'} disabled={!qText} onClick={() => copy('q', qText)}>{copied === 'q' ? 'Copied' : 'Copy questions'}</Button>
        <Button as="a" variant="primary" size="sm" icon="chat" href={qText ? whatsappLink(qText) : undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!qText}>WhatsApp</Button>
        <Button as="a" variant="ghost" size="sm" icon="mail" href={qText ? mailtoLink('A few quick questions about your project', qText) : undefined} aria-disabled={!qText}>Email</Button>
        <Button variant="ghost" size="sm" icon="download" onClick={() => downloadText('project-brief.md', briefToMarkdown(brief, questions))}>Markdown</Button>
      </div>
    </div>
  )
}