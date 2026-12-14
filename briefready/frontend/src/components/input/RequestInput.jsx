import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, ClipboardPaste, Eraser, Sparkles } from 'lucide-react';
import { SAMPLE_MESSAGES } from '../../mocks/samples';
import { Button } from '../common/Button';
import { ProjectTypeSelect } from './ProjectTypeSelect';

const MAX_CHARS = 5000;
const countCharacters = (value) => Array.from(value).length;
const QUICK_SAMPLE_KEYS = ['sweet-crumbs', 'brew-bros', 'contradiction-app', 'prompt-injection'];

/**
 * Glass composer for pasting a client WhatsApp/email/Slack message, choosing project type,
 * loading sample messages in 1 click, and triggering analysis.
 * Props: message, projectType, isSubmitting, onMessageChange, onProjectTypeChange,
 *        onSubmit, onNotify.
 */
export function RequestInput({
  message,
  projectType,
  isSubmitting = false,
  apiHealthy = null,
  onMessageChange,
  onProjectTypeChange,
  onSubmit,
  onNotify,
}) {
  const [sampleOpen, setSampleOpen] = useState(false);
  const [validationError, setValidationError] = useState(null);
  const textareaRef = useRef(null);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const onOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setSampleOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setSampleOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const handleAnalyze = () => {
    if (isSubmitting) return;

    const trimmed = message.trim();
    if (!trimmed) {
      setValidationError('Please paste a client message first.');
      textareaRef.current?.focus();
      return;
    }
    if (countCharacters(trimmed) > MAX_CHARS) {
      setValidationError(`Client message must not exceed ${MAX_CHARS.toLocaleString()} characters.`);
      textareaRef.current?.focus();
      return;
    }
    setValidationError(null);
    onSubmit(trimmed, projectType);
  };

  const applySample = (sample) => {
    onMessageChange(sample.text);
    onProjectTypeChange(sample.projectType);
    setValidationError(null);
    setSampleOpen(false);
    onNotify?.(`Loaded "${sample.label}" sample`);
  };

  const handlePaste = async () => {
    if (isSubmitting) return;

    try {
      const clip = await navigator.clipboard.readText();

      if (!clip.trim()) {
        setValidationError('Your clipboard is empty. Copy a client message first.');
        return;
      }

      if (countCharacters(clip.trim()) > MAX_CHARS) {
        setValidationError(
          'Clipboard text exceeds 5,000 characters. Please shorten it before pasting. Your existing message has been preserved.'
        );
        return;
      }

      onMessageChange(clip);
      setValidationError(null);
      onNotify?.('Pasted from clipboard');

    } catch {
      setValidationError(
        'Clipboard access is unavailable. Paste manually using Cmd/Ctrl + V.'
      );
      textareaRef.current?.focus();
    }
  };

  const isLoadedSample = SAMPLE_MESSAGES.some((s) => s.text.trim() === message.trim());
  const quickSamples = SAMPLE_MESSAGES.filter((s) => QUICK_SAMPLE_KEYS.includes(s.key));
  const charCount = countCharacters(message.trim());
  const counterColor =
    charCount >= MAX_CHARS
      ? 'text-missing'
      : charCount >= 4500
      ? 'text-unclear'
      : 'text-light-on-surface-muted dark:text-dark-on-surface-muted';

  return (
    <section className="liquid-glass rounded-xl p-4 sm:p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="glass" size="md" onClick={handlePaste}>
            <ClipboardPaste className="w-4 h-4" aria-hidden="true" />
            <span>Paste from clipboard</span>
          </Button>
          <Button
            variant="ghost"
            size="md"
            onClick={() => {
              onMessageChange('');
              setValidationError(null);
              textareaRef.current?.focus();
            }}
          >
            <Eraser className="w-4 h-4" aria-hidden="true" />
            <span>Clear</span>
          </Button>
        </div>

        {/* Try a sample dropdown */}
        <div className="relative w-full sm:w-auto" ref={dropdownRef}>
          <Button
            variant="glass"
            size="md"
            aria-expanded={sampleOpen}
            onClick={() => setSampleOpen((prev) => !prev)}
            className="w-full sm:w-auto text-light-primary dark:text-dark-primary"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>Try a sample</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-micro ${
                sampleOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </Button>

          {sampleOpen && (
            <div className="relative sm:absolute left-0 sm:left-auto sm:right-0 mt-2 w-full sm:w-80 max-h-[50dvh] overflow-y-auto bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline shadow-xl rounded-lg p-2 z-40 flex flex-col gap-1 fade-slide-up">
              {SAMPLE_MESSAGES.map((sample) => (
                <button
                  key={sample.key}
                  type="button"
                  onClick={() => applySample(sample)}
                  className="text-left px-3 py-2 rounded-md hover:bg-light-primary-tint dark:hover:bg-dark-primary-tint text-body-md text-light-on-surface dark:text-dark-on-surface transition-colors cursor-pointer"
                >
                  <span className="font-semibold block text-label-lg">{sample.label}</span>
                  <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    {sample.subtitle}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 1-click quick sample chips */}
      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted mr-1">
          Quick try:
        </span>
        {quickSamples.map((sample) => {
          const isActive = message.trim() === sample.text.trim();
          return (
            <button
              key={sample.key}
              type="button"
              onClick={() => applySample(sample)}
              className={`px-3 py-1 rounded-full text-label-sm transition-all cursor-pointer ${
                isActive
                  ? 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint ring-1 ring-light-primary/40 dark:ring-dark-primary/40'
                  : 'bg-light-surface/75 dark:bg-dark-surface/75 border border-light-outline dark:border-dark-outline text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-on-surface dark:hover:text-dark-on-surface'
              }`}
            >
              {sample.label}
            </button>
          );
        })}
      </div>

      {/* Solid Paper Textarea Inset */}
      <div
        className={`paper-card bg-light-paper dark:bg-dark-paper border rounded-lg p-4 sm:p-6 focus-within:ring-2 focus-within:ring-light-primary dark:focus-within:ring-dark-primary transition-shadow ${
          validationError
            ? 'border-missing'
            : 'border-light-outline dark:border-dark-outline'
        }`}
      >
        <label htmlFor="client-message" className="sr-only">
          Client message
        </label>
        <textarea
          ref={textareaRef}
          id="client-message"
          rows={5}
          value={message}
          onChange={(e) => {
            onMessageChange(e.target.value);
            if (validationError) setValidationError(null);
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              handleAnalyze();
            }
          }}
          placeholder="Paste the client's WhatsApp, email, or Slack message here..."
          className="w-full bg-transparent border-0 p-0 font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-muted dark:placeholder:text-dark-on-surface-muted focus:outline-none focus:ring-0 resize-y"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline dark:border-dark-outline mt-2">
          <div className="flex flex-wrap items-center gap-2">
            {isLoadedSample && (
              <span className="px-2 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint text-label-sm">
                Sample loaded &mdash; edit or paste your own
              </span>
            )}
            <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Tip: Press <kbd className="font-mono">Cmd/Ctrl + Enter</kbd> to analyze
            </span>
          </div>
          <span className={`font-mono text-mono-sm tabular-nums ${counterColor}`}>
            {charCount.toLocaleString()} / {MAX_CHARS.toLocaleString()}
          </span>
        </div>
      </div>

      {validationError && (
        <div
          role="alert"
          className="mt-3 p-3 rounded-md border border-missing bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight text-body-md"
        >
          {validationError}
        </div>
      )}

      <div className="mt-6">
        <ProjectTypeSelect value={projectType} onChange={onProjectTypeChange} />
      </div>

      <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
          <span>
            No sign-up needed &middot; Private to you &middot; Nothing is sent to your client unless
            you share it
          </span>
          {apiHealthy !== null && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface dark:text-dark-on-surface">
              <span
                className={`w-2 h-2 rounded-full ${
                  apiHealthy ? 'bg-confirmed-text' : 'bg-unclear'
                }`}
              />
              {apiHealthy ? 'Live AI ready' : 'Server waking up / demo available'}
            </span>
          )}
        </div>
        <Button
          variant="primary"
          size="lg"
          disabled={isSubmitting}
          onClick={handleAnalyze}
          className="w-full sm:w-auto"
        >
          <span>{isSubmitting ? 'Analyzing...' : 'Analyze message'}</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>
    </section>
  );
}
