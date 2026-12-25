'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Sparkles, 
  Send, 
  Trash2, 
  Copy, 
  Check, 
  FilePlus, 
  Layers, 
  Key, 
  FileText, 
  ExternalLink,
  ChevronRight,
  ShieldAlert,
  Cpu
} from 'lucide-react';
import { Book } from '@/types/book';
import { AiChatMessage, AiQueryContext } from '@/types/ai';
import { queryBookAssistant, QUICK_AI_PROMPTS } from '@/lib/ai/askBookService';
import { checkServerGeminiAvailable } from '@/lib/ai/geminiClient';
import { BookFormatBadge } from '@/components/common/BookFormatBadge';

interface AskBookDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  book: Book | null;
  selectedText?: string;
  onClearSelectedText?: () => void;
  apiKey?: string;
  onSaveApiKey?: (key: string) => void;
  onAppendToActiveNote: (markdownText: string) => void;
  onCreateLiteratureNote: (title: string, markdownContent: string) => void;
  onCreateFlashcard: (question: string, answer: string) => void;
}

export const AskBookDrawer: React.FC<AskBookDrawerProps> = ({
  isOpen,
  onClose,
  book,
  selectedText = '',
  onClearSelectedText,
  apiKey = '',
  onSaveApiKey,
  onAppendToActiveNote,
  onCreateLiteratureNote,
  onCreateFlashcard
}) => {
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [tempApiKey, setTempApiKey] = useState(apiKey);
  const [serverGeminiReady, setServerGeminiReady] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync temp API key and check server-secured Gemini proxy availability
  useEffect(() => {
    setTempApiKey(apiKey);
    if (isOpen) {
      checkServerGeminiAvailable().then(setServerGeminiReady);
    }
  }, [apiKey, isOpen]);

  // Initial welcome message or reset when book changes
  useEffect(() => {
    if (book && messages.length === 0) {
      setMessages([
        {
          id: 'welcome',
          role: 'assistant',
          content: `Hello! I'm your reading companion for **${book.title}** by ${book.author}.\n\nHighlight text in the reader or ask me any question below to unpack ideas, analyze themes, or capture connected Markdown notes in your Messy Vault.`,
          timestamp: Date.now(),
          engineUsed: 'heuristic'
        }
      ]);
    }
  }, [book, messages.length]);

  // Auto-scroll to bottom of chat
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // Escape key handler for dialog accessibility
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !book) return null;

  const context: AiQueryContext = {
    bookTitle: book.title,
    bookAuthor: book.author,
    format: book.format,
    selectedText: selectedText || undefined,
    currentProgressPercent: Math.round((book.progress || 0) * 100)
  };

  const handleSend = async (queryText?: string) => {
    const textToSend = (queryText || inputValue).trim();
    if (!textToSend || isLoading) return;

    const userMsg: AiChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: textToSend,
      timestamp: Date.now(),
      contextExcerpt: selectedText || undefined
    };

    setMessages(prev => [...prev, userMsg]);
    setInputValue('');
    setIsLoading(true);

    try {
      const response = await queryBookAssistant(textToSend, context, {
        apiKey: apiKey || tempApiKey,
        history: messages
      });

      const assistantMsg: AiChatMessage = {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        content: response.text,
        timestamp: Date.now(),
        engineUsed: response.engineUsed
      };

      setMessages(prev => [...prev, assistantMsg]);
    } catch (err) {
      console.error('Failed to query book assistant:', err);
      setMessages(prev => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: 'Sorry, I encountered an issue processing your request. Please check your network or try again.',
          timestamp: Date.now(),
          engineUsed: 'heuristic'
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleSaveKey = () => {
    if (onSaveApiKey) {
      onSaveApiKey(tempApiKey.trim());
      setShowKeyInput(false);
    }
  };

  const handleQuickPromptClick = (promptItem: typeof QUICK_AI_PROMPTS[0]) => {
    const generatedQuery = promptItem.query(context);
    handleSend(generatedQuery);
  };

  const handleCreateNoteFromMessage = (msg: AiChatMessage) => {
    const cleanTitle = `${book.title} - AI Insight`;
    const noteContent = `---
title: "${cleanTitle}"
source: "[[${book.title}]]"
author: "${book.author}"
format: "${book.format}"
tags: [reading-vault, ai-insight, literature-note]
created: ${new Date().toISOString().split('T')[0]}
---

# ${cleanTitle}
> **Source:** [[${book.title}]] by ${book.author}
${msg.contextExcerpt ? `\n> **Context Excerpt:**\n> "${msg.contextExcerpt}"\n` : ''}

## 💡 AI Synthesis & Key Insights
${msg.content}
`;
    onCreateLiteratureNote(cleanTitle, noteContent);
  };

  const handleCreateFlashcardFromMessage = (msg: AiChatMessage) => {
    // Extract question and answer heuristics from message
    const lines = msg.content.split('\n');
    let q = `Core insight from "${book.title}"`;
    let a = msg.content.slice(0, 240);

    const qMatch = msg.content.match(/\*\*Front.*?:\*\*\s*([\s\S]*?)(?=\*\*Back|$)/i);
    const aMatch = msg.content.match(/\*\*Back.*?:\*\*\s*([\s\S]*?)(?=\*\(|$)/i);

    if (qMatch && qMatch[1]) q = qMatch[1].trim();
    if (aMatch && aMatch[1]) a = aMatch[1].trim();
    else if (selectedText) {
      q = `In "${book.title}", what does this mean: "${selectedText.slice(0, 80)}..."?`;
    }

    onCreateFlashcard(q, a);
  };

  return (
    <div 
      className="fixed inset-0 z-50 overflow-hidden bg-black/60 backdrop-blur-xs flex justify-end animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div 
        role="dialog"
        aria-modal="true"
        aria-labelledby="ask-book-drawer-title"
        onClick={e => e.stopPropagation()}
        className="w-full max-w-md sm:max-w-lg bg-[var(--surface-pane)] border-l border-[var(--border-subtle)] h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-250 text-xs text-[var(--text-normal)]"
      >
        {/* Header */}
        <div className="p-4 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-purple-950/70 border border-purple-700/50 flex items-center justify-center text-purple-300 shrink-0">
              <Sparkles className="w-4 h-4 animate-pulse text-purple-400" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h2 id="ask-book-drawer-title" className="font-bold text-sm text-[var(--text-normal)]">
                  Ask this Book
                </h2>
                <BookFormatBadge format={book.format} />
                {(serverGeminiReady || apiKey) && (
                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-700/40">
                    Gemini Flash
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--text-muted)] truncate max-w-[240px]">
                {book.title} • {book.author}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => setShowKeyInput(!showKeyInput)}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-purple-300 hover:bg-[var(--bg-tertiary)] transition-colors"
              title={serverGeminiReady ? 'Cloud Gemini Active (Click for optional personal key)' : 'Configure Gemini Cloud API Key'}
            >
              <Key className={`w-3.5 h-3.5 ${serverGeminiReady || apiKey ? 'text-emerald-400' : ''}`} />
            </button>
            <button
              onClick={() => setMessages([])}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-[var(--bg-tertiary)] transition-colors"
              title="Clear Chat History"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-white hover:bg-[var(--bg-tertiary)] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inline API Key Banner */}
        {showKeyInput && (
          <div className="p-3 bg-purple-950/40 border-b border-purple-800/40 space-y-2 animate-in fade-in">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-purple-200 flex items-center gap-1">
                <Key className="w-3.5 h-3.5 text-purple-400" />
                {serverGeminiReady ? 'Gemini Flash Active (Server-Secured)' : 'Google Gemini API Key'}
              </span>
              <a 
                href="https://aistudio.google.com/app/apikey" 
                target="_blank" 
                rel="noreferrer" 
                className="text-[10px] text-purple-400 hover:underline flex items-center gap-0.5"
              >
                Get free key <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={tempApiKey}
                onChange={e => setTempApiKey(e.target.value)}
                placeholder={serverGeminiReady ? 'Optional personal override...' : 'AQ... or AIza...'}
                className="flex-1 bg-[var(--bg-primary)] border border-purple-700/50 focus:border-purple-400 rounded-lg px-2.5 py-1 text-xs text-white outline-none"
              />
              <button
                onClick={handleSaveKey}
                className="px-3 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-medium text-xs shrink-0"
              >
                Save
              </button>
            </div>
            <p className="text-[10px] text-purple-300/80">
              {serverGeminiReady
                ? 'Cloud Gemini Flash is already enabled securely via server proxy. Leave blank to use it automatically.'
                : 'Saved securely in local storage. When omitted, on-device Chrome AI or offline heuristics are used.'}
            </p>
          </div>
        )}

        {/* Selected Context Card (if text highlighted in reader) */}
        {selectedText && (
          <div className="p-3 bg-purple-950/20 border-b border-purple-800/30 flex items-start justify-between gap-2 shrink-0">
            <div className="space-y-0.5 max-w-[85%]">
              <span className="text-[10px] font-semibold text-purple-300 uppercase tracking-wider block">
                Active Selection Context ({selectedText.split(/\s+/).length} words)
              </span>
              <p className="text-[11px] text-[var(--text-muted)] italic line-clamp-2">
                &ldquo;{selectedText}&rdquo;
              </p>
            </div>
            {onClearSelectedText && (
              <button
                onClick={onClearSelectedText}
                className="text-[10px] text-purple-400 hover:text-purple-300 px-1.5 py-0.5 rounded bg-purple-900/40 border border-purple-700/40 shrink-0"
              >
                Clear
              </button>
            )}
          </div>
        )}

        {/* Quick Action Prompt Chips */}
        <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] flex items-center gap-1.5 overflow-x-auto shrink-0 no-scrollbar">
          {QUICK_AI_PROMPTS.map(p => (
            <button
              key={p.id}
              onClick={() => handleQuickPromptClick(p)}
              disabled={isLoading}
              className="px-2.5 py-1 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-normal)] text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors flex items-center gap-1 disabled:opacity-50"
            >
              <span>{p.label}</span>
            </button>
          ))}
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((msg, idx) => (
            <div
              key={msg.id || idx}
              className={`flex flex-col space-y-1.5 ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[90%] p-3.5 rounded-2xl leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-[var(--accent)] text-white rounded-br-xs'
                    : 'bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-normal)] rounded-bl-xs'
                }`}
              >
                {msg.role === 'assistant' && (
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)]">
                    <span className="flex items-center gap-1 font-semibold text-purple-300">
                      <Sparkles className="w-3 h-3 text-purple-400" />
                      Book AI Assistant
                    </span>

                    {msg.engineUsed && (
                      <span className="font-mono text-[9px] px-1.5 py-0.2 rounded bg-[var(--bg-tertiary)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
                        {msg.engineUsed === 'window.ai' && '⚡ On-Device Nano'}
                        {msg.engineUsed === 'gemini' && '☁️ Gemini Cloud'}
                        {msg.engineUsed === 'heuristic' && '🧩 Heuristic Synthesizer'}
                      </span>
                    )}
                  </div>
                )}

                <div className="prose prose-invert max-w-none text-xs">
                  {msg.content}
                </div>

                {/* Assistant Action Bar (Export to Note, Flashcard, Copy) */}
                {msg.role === 'assistant' && msg.id !== 'welcome' && (
                  <div className="flex items-center gap-1.5 pt-3 mt-3 border-t border-[var(--border-subtle)]">
                    <button
                      onClick={() => handleCreateNoteFromMessage(msg)}
                      className="px-2 py-1 rounded bg-[var(--bg-tertiary)] hover:bg-[var(--accent)] hover:text-white border border-[var(--border-subtle)] text-[10px] font-medium flex items-center gap-1 transition-colors"
                      title="Create note in your Messy Vault"
                    >
                      <FilePlus className="w-3 h-3" />
                      <span>New Note</span>
                    </button>

                    <button
                      onClick={() => onAppendToActiveNote(`\n\n> [!NOTE] AI Insight from [[${book.title}]]\n> ${msg.content.replace(/\n/g, '\n> ')}\n`)}
                      className="px-2 py-1 rounded bg-[var(--bg-tertiary)] hover:bg-[var(--accent)] hover:text-white border border-[var(--border-subtle)] text-[10px] font-medium flex items-center gap-1 transition-colors"
                      title="Append to active note"
                    >
                      <FileText className="w-3 h-3" />
                      <span>Append</span>
                    </button>

                    <button
                      onClick={() => handleCreateFlashcardFromMessage(msg)}
                      className="px-2 py-1 rounded bg-[var(--bg-tertiary)] hover:bg-amber-600 hover:text-white border border-[var(--border-subtle)] text-[10px] font-medium flex items-center gap-1 transition-colors"
                      title="Add to Spaced Repetition deck"
                    >
                      <Layers className="w-3 h-3 text-amber-400" />
                      <span>Flashcard</span>
                    </button>

                    <button
                      onClick={() => handleCopy(msg.content, idx)}
                      className="p-1 rounded bg-[var(--bg-tertiary)] hover:bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)] hover:text-white transition-colors ml-auto"
                      title="Copy Markdown"
                    >
                      {copiedIndex === idx ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    </button>
                  </div>
                )}
              </div>

              <span className="text-[9px] text-[var(--text-faint)] px-1">
                {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          ))}

          {isLoading && (
            <div className="flex items-center gap-2 p-3.5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] max-w-[80%]">
              <Sparkles className="w-4 h-4 text-purple-400 animate-spin" />
              <span>Analyzing context & synthesizing response...</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div className="p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] shrink-0">
          <form 
            onSubmit={e => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={inputValue}
              onChange={e => setInputValue(e.target.value)}
              placeholder={`Ask anything about "${book.title.slice(0, 25)}..."`}
              disabled={isLoading}
              className="flex-1 bg-[var(--bg-primary)] border border-[var(--border-subtle)] focus:border-purple-400 rounded-xl px-3.5 py-2 text-xs text-white outline-none placeholder:text-[var(--text-faint)] transition-colors"
            />
            <button
              type="submit"
              disabled={isLoading || !inputValue.trim()}
              className="p-2 rounded-xl bg-[var(--accent)] hover:opacity-90 disabled:opacity-40 text-white transition-all shrink-0"
              title="Send Message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
