import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import overviewDoc from '../../docs/01-project-overview.md?raw';
import userGuideDoc from '../../docs/02-user-guide.md?raw';
import techArchDoc from '../../docs/03-tech-architecture.md?raw';
import skillsDoc from '../../docs/04-engineering-skills.md?raw';

export interface ProjectDocItem {
  readonly id: string;
  readonly filename: string;
  readonly viTab: string;
  readonly enTab: string;
  readonly viSubtitle: string;
  readonly enSubtitle: string;
  readonly content: string;
}

export const PROJECT_DOCS: readonly ProjectDocItem[] = [
  {
    id: 'overview',
    filename: 'docs/01-project-overview.md',
    viTab: '01 Tổng Quan',
    enTab: '01 Overview',
    viSubtitle: 'Bài toán lâm sàng, năng lực cốt lõi & Living World 3D',
    enSubtitle: 'Clinical domain problem, flagship capabilities & Living World 3D',
    content: overviewDoc,
  },
  {
    id: 'user-guide',
    filename: 'docs/02-user-guide.md',
    viTab: '02 Hướng Dẫn',
    enTab: '02 User Guide',
    viSubtitle: 'Ê-kíp Tim mạch 3D, Sốc điện 200J, CPOE & HL7 FHIR R4',
    enSubtitle: '3D Care Team, 200J Biphasic Shock, CPOE & HL7 FHIR R4',
    content: userGuideDoc,
  },
  {
    id: 'tech-architecture',
    filename: 'docs/03-tech-architecture.md',
    viTab: '03 Công Nghệ',
    enTab: '03 Tech Stack',
    viSubtitle: 'React 19, Three.js GLSL, 60 FPS SwiftShader, FastAPI & CSP',
    enSubtitle: 'React 19, Three.js GLSL, 60 FPS SwiftShader, FastAPI & CSP',
    content: techArchDoc,
  },
  {
    id: 'engineering-skills',
    filename: 'docs/04-engineering-skills.md',
    viTab: '04 Kỹ Năng',
    enTab: '04 Skills Matrix',
    viSubtitle: 'Ma trận năng lực Solution Architect & kiểm chứng đa tầng',
    enSubtitle: 'Solution Architect competency matrix & verification rigor',
    content: skillsDoc,
  },
] as const;

export interface DocHeadingEntry {
  readonly id: string;
  readonly text: string;
  readonly level: 2 | 3;
}

type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string; id: string }
  | { type: 'hr' }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'code'; language: string; code: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'paragraph'; text: string };

function slugifyHeading(text: string, index: number): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 48);
  return `doc-sec-${index}-${base || 'section'}`;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

export function parseMarkdownBlocks(markdown: string): {
  blocks: MarkdownBlock[];
  headings: DocHeadingEntry[];
} {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  const headings: DocHeadingEntry[] = [];
  let i = 0;
  let headingCounter = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (trimmed === '') {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim() || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      const text = headingMatch[2].trim();
      headingCounter += 1;
      const id = slugifyHeading(text, headingCounter);
      blocks.push({ type: 'heading', level, text, id });
      if (level === 2 || level === 3) {
        const cleanTocText = text.replace(/`/g, '').replace(/\*\*/g, '').trim();
        headings.push({ id, text: cleanTocText, level });
      }
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // GFM Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (
        i < lines.length &&
        lines[i].trim().includes('|') &&
        lines[i].trim() !== ''
      ) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (/^[-*]\s+/.test(cur)) {
          items.push(cur.replace(/^[-*]\s+/, ''));
          i += 1;
        } else if (cur !== '' && /^\s{2,}/.test(lines[i]) && items.length > 0) {
          items[items.length - 1] = `${items[items.length - 1]} ${cur}`;
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (/^\d+\.\s+/.test(cur)) {
          items.push(cur.replace(/^\d+\.\s+/, ''));
          i += 1;
        } else if (cur !== '' && /^\s{2,}/.test(lines[i]) && items.length > 0) {
          items[items.length - 1] = `${items[items.length - 1]} ${cur}`;
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        cur === '' ||
        cur.startsWith('```') ||
        cur.startsWith('>') ||
        /^#{1,4}\s+/.test(cur) ||
        /^---+$/.test(cur) ||
        /^[-*]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        (cur.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
    } else {
      i += 1;
    }
  }

  return { blocks, headings };
}

function renderInlineMarkdown(text: string, darkMode: boolean): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    keyIdx += 1;

    if (token.startsWith('**') && token.endsWith('**')) {
      const inner = token.slice(2, -2);
      nodes.push(
        <strong
          key={`b-${keyIdx}`}
          className={darkMode ? 'font-semibold text-white' : 'font-semibold text-slate-950'}
        >
          {renderInlineMarkdown(inner, darkMode)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c-${keyIdx}`}
          className={`px-1.5 py-0.5 rounded font-mono text-[11.5px] ${
            darkMode
              ? 'bg-slate-800/95 text-cyan-300 border border-slate-700/80'
              : 'bg-sky-50 text-[#0369A1] border border-sky-200'
          }`}
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch) {
        const label = linkMatch[1];
        const href = linkMatch[2].trim();
        const isSafeHttp = /^https?:\/\//i.test(href);
        if (isSafeHttp) {
          nodes.push(
            <a
              key={`a-${keyIdx}`}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-sky-500/60 underline-offset-2 text-sky-400 hover:text-sky-300"
            >
              {label}
            </a>,
          );
        } else {
          nodes.push(
            <code
              key={`ref-${keyIdx}`}
              className={`px-1 py-0.5 rounded font-mono text-[11.5px] ${
                darkMode ? 'bg-slate-800 text-sky-300' : 'bg-slate-100 text-slate-800'
              }`}
            >
              {label}
            </code>,
          );
        }
      } else {
        nodes.push(token);
      }
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function BookDocIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
      <path d="M8 7h8" />
      <path d="M8 11h6" />
    </svg>
  );
}

function CopyMiniIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

function CheckMiniIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function CloseMiniIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

export interface ProjectDocsDrawerProps {
  darkMode: boolean;
  locale: 'en' | 'vi';
  controlledOpen?: boolean;
  onControlledClose?: () => void;
  hideLauncher?: boolean;
}

export function ProjectDocsDrawer({
  darkMode,
  locale,
  controlledOpen,
  onControlledClose,
  hideLauncher = false,
}: ProjectDocsDrawerProps) {
  const isVi = locale === 'vi';
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : internalOpen;
  const closeDrawer = useCallback(() => {
    if (isControlled) {
      onControlledClose?.();
    } else {
      setInternalOpen(false);
    }
  }, [isControlled, onControlledClose]);
  const [activeTabIdx, setActiveTabIdx] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const wasOpenRef = useRef(false);

  const activeDoc = PROJECT_DOCS[activeTabIdx] ?? PROJECT_DOCS[0];

  const parsedDoc = useMemo(
    () => parseMarkdownBlocks(activeDoc.content),
    [activeDoc.content],
  );

  // Dispatch WebGL pause/resume event cleanly so background 3D & Web Audio use 0% CPU while reading
  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true;
      window.dispatchEvent(
        new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: true } }),
      );
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      window.dispatchEvent(
        new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: false } }),
      );
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        window.dispatchEvent(
          new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: false } }),
        );
      }
    };
  }, []);

  // Lock body scroll & close on Escape while drawer is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, closeDrawer]);

  const handleSwitchTab = useCallback((idx: number) => {
    setActiveTabIdx(idx);
    setCopiedId(null);
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
  }, []);

  const handleCopyMarkdown = useCallback(() => {
    const text = activeDoc.content;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(() => {
        setCopiedId(activeDoc.id);
        window.setTimeout(() => setCopiedId(null), 1800);
      });
    }
  }, [activeDoc.content, activeDoc.id]);

  const handleJumpSection = useCallback((headingId: string) => {
    const container = contentScrollRef.current;
    if (!container) return;
    const el = container.querySelector<HTMLElement>(`#${CSS.escape(headingId)}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const drawerModal =
    isOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="no-print fixed inset-0 z-50 flex items-center justify-end bg-slate-950/75 sm:p-3"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                closeDrawer();
              }
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={
                isVi
                  ? 'Tài Liệu Dự Án & Kiến Trúc MedCore Clinical EHR'
                  : 'MedCore Clinical EHR Documentation and Engineering Dossier'
              }
              data-testid="project-docs-drawer"
              className={`w-full max-w-[1040px] h-full sm:h-[calc(100vh-1.5rem)] sm:rounded-xl border shadow-2xl flex flex-col overflow-hidden ${
                darkMode
                  ? 'bg-[#08101E] border-slate-700 text-slate-100'
                  : 'bg-white border-slate-300 text-[#0F172A]'
              }`}
            >
              {/* Drawer Header */}
              <div
                className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${
                  darkMode
                    ? 'bg-[#091222] border-slate-800'
                    : 'bg-[#F3F7FB] border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#0369A1] text-white flex items-center justify-center shrink-0">
                    <BookDocIcon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-sm font-bold tracking-tight truncate">
                        {isVi
                          ? 'Hồ Sơ Kỹ Thuật & Tài Liệu MedCore EHR'
                          : 'MedCore Clinical EHR — Engineering Dossier'}
                      </h2>
                      <span
                        className={`font-mono text-[10px] font-semibold px-2 py-0.5 rounded border shrink-0 ${
                          darkMode
                            ? 'bg-cyan-950/80 border-cyan-800 text-cyan-300'
                            : 'bg-sky-50 border-sky-200 text-[#0369A1]'
                        }`}
                      >
                        {activeDoc.filename}
                      </span>
                    </div>
                    <p
                      className={`text-[11px] truncate mt-0.5 ${
                        darkMode ? 'text-slate-400' : 'text-slate-600'
                      }`}
                    >
                      {isVi ? activeDoc.viSubtitle : activeDoc.enSubtitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="project-docs-copy-btn"
                    onClick={handleCopyMarkdown}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      copiedId === activeDoc.id
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : darkMode
                          ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {copiedId === activeDoc.id ? (
                      <CheckMiniIcon className="w-3.5 h-3.5" />
                    ) : (
                      <CopyMiniIcon className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedId === activeDoc.id
                        ? isVi
                          ? 'Đã sao chép'
                          : 'Copied'
                        : isVi
                          ? 'Sao chép MD'
                          : 'Copy Markdown'}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="project-docs-close-btn"
                    onClick={closeDrawer}
                    aria-label={isVi ? 'Đóng tài liệu' : 'Close documentation'}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      darkMode
                        ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <CloseMiniIcon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Esc</span>
                  </button>
                </div>
              </div>

              {/* 4-File Tab Bar */}
              <div
                role="tablist"
                aria-label={isVi ? 'Danh mục tài liệu dự án' : 'Documentation Sections'}
                className={`px-4 py-2 border-b flex items-center gap-1.5 overflow-x-auto shrink-0 ${
                  darkMode
                    ? 'bg-[#070E1B] border-slate-800'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                {PROJECT_DOCS.map((doc, idx) => {
                  const active = idx === activeTabIdx;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`project-docs-tab-${idx}`}
                      onClick={() => handleSwitchTab(idx)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0369A1] border-sky-400 text-white'
                          : darkMode
                            ? 'bg-[#0D182C] border-slate-800 text-slate-300 hover:border-cyan-500/60 hover:text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-[#0369A1] hover:text-[#0369A1]'
                      }`}
                    >
                      {isVi ? doc.viTab : doc.enTab}
                    </button>
                  );
                })}
              </div>

              {/* Drawer Body: Quick Section Jump + Pure JSX Markdown Viewer */}
              <div className="flex-1 min-h-0 flex overflow-hidden">
                {/* Quick Section Navigation Sidebar */}
                <aside
                  aria-label={isVi ? 'Mục lục nhanh' : 'Quick section jump'}
                  className={`hidden md:flex w-[240px] shrink-0 border-r flex-col min-h-0 ${
                    darkMode
                      ? 'bg-[#070E1B] border-slate-800'
                      : 'bg-[#F8FAFC] border-slate-200'
                  }`}
                >
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-400 px-4 pt-3 pb-2 shrink-0">
                    {isVi ? 'Mục lục nhanh' : 'On This Page'}
                  </div>
                  <nav className="flex-1 min-h-0 overflow-y-auto px-2.5 pb-3 space-y-0.5">
                    {parsedDoc.headings.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => handleJumpSection(h.id)}
                        className={`w-full text-left rounded-md py-1.5 px-2 text-[11.5px] leading-snug break-words transition-colors cursor-pointer ${
                          h.level === 3 ? 'pl-4 text-[11px]' : 'font-medium'
                        } ${
                          darkMode
                            ? 'text-slate-300 hover:bg-slate-800/80 hover:text-cyan-300'
                            : 'text-slate-700 hover:bg-sky-50 hover:text-[#0369A1]'
                        }`}
                      >
                        {h.text}
                      </button>
                    ))}
                  </nav>

                  <div
                    className={`shrink-0 px-3.5 py-2.5 border-t font-mono text-[10px] leading-relaxed ${
                      darkMode
                        ? 'border-slate-800 bg-[#060C18] text-emerald-300/90'
                        : 'border-slate-200 bg-slate-100/70 text-emerald-700'
                    }`}
                  >
                    {isVi
                      ? 'WebGL nền tạm dừng (0% GPU) khi đọc.'
                      : 'Background WebGL paused (0% GPU).'}
                  </div>
                </aside>

                {/* Scrollable Markdown Content Area */}
                <article
                  ref={contentScrollRef}
                  className="flex-1 min-w-0 overflow-y-auto px-4 py-4 sm:px-7 sm:py-6 space-y-3.5"
                >
                  {parsedDoc.blocks.map((block, bIdx) => {
                    switch (block.type) {
                      case 'heading': {
                        if (block.level === 1) {
                          return (
                            <h1
                              key={block.id}
                              id={block.id}
                              className={`text-lg sm:text-xl font-bold tracking-tight pb-2 border-b ${
                                darkMode
                                  ? 'text-white border-slate-800'
                                  : 'text-slate-950 border-slate-200'
                              }`}
                            >
                              {renderInlineMarkdown(block.text, darkMode)}
                            </h1>
                          );
                        }
                        if (block.level === 2) {
                          return (
                            <h2
                              key={block.id}
                              id={block.id}
                              className={`text-base font-bold tracking-tight pt-3 pb-1 border-b scroll-mt-4 ${
                                darkMode
                                  ? 'text-cyan-300 border-slate-800/80'
                                  : 'text-[#0369A1] border-slate-200'
                              }`}
                            >
                              {renderInlineMarkdown(block.text, darkMode)}
                            </h2>
                          );
                        }
                        if (block.level === 3) {
                          return (
                            <h3
                              key={block.id}
                              id={block.id}
                              className={`text-sm font-bold pt-2 scroll-mt-4 ${
                                darkMode ? 'text-slate-100' : 'text-slate-900'
                              }`}
                            >
                              {renderInlineMarkdown(block.text, darkMode)}
                            </h3>
                          );
                        }
                        return (
                          <h4
                            key={block.id}
                            id={block.id}
                            className={`text-xs font-bold uppercase tracking-wider pt-1.5 ${
                              darkMode ? 'text-slate-300' : 'text-slate-700'
                            }`}
                          >
                            {renderInlineMarkdown(block.text, darkMode)}
                          </h4>
                        );
                      }

                      case 'hr':
                        return (
                          <hr
                            key={`hr-${bIdx}`}
                            className={darkMode ? 'border-slate-800' : 'border-slate-200'}
                          />
                        );

                      case 'blockquote':
                        return (
                          <blockquote
                            key={`bq-${bIdx}`}
                            className={`rounded-lg border-l-4 px-3.5 py-2.5 text-xs leading-relaxed ${
                              darkMode
                                ? 'bg-sky-950/40 border-cyan-500 text-sky-100'
                                : 'bg-sky-50 border-[#0369A1] text-slate-800'
                            }`}
                          >
                            {block.lines.map((line, lIdx) => (
                              <p key={`bql-${lIdx}`}>
                                {renderInlineMarkdown(line, darkMode)}
                              </p>
                            ))}
                          </blockquote>
                        );

                      case 'code':
                        return (
                          <div
                            key={`code-${bIdx}`}
                            className={`rounded-lg border overflow-hidden ${
                              darkMode
                                ? 'bg-[#040A14] border-slate-800'
                                : 'bg-slate-950 border-slate-800'
                            }`}
                          >
                            <div className="px-3 py-1 border-b border-slate-800 bg-slate-900/90 font-mono text-[10px] uppercase tracking-wider text-cyan-400">
                              {block.language}
                            </div>
                            <pre className="p-3 overflow-x-auto font-mono text-[11.5px] leading-relaxed text-slate-200">
                              <code>{block.code}</code>
                            </pre>
                          </div>
                        );

                      case 'table':
                        return (
                          <div
                            key={`tbl-${bIdx}`}
                            className={`overflow-x-auto rounded-lg border ${
                              darkMode ? 'border-slate-800' : 'border-slate-200'
                            }`}
                          >
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr
                                  className={
                                    darkMode
                                      ? 'bg-[#0D192E] text-cyan-200'
                                      : 'bg-slate-100 text-slate-900'
                                  }
                                >
                                  {block.headers.map((head, hIdx) => (
                                    <th
                                      key={`th-${hIdx}`}
                                      className={`px-3 py-2 font-semibold border-b ${
                                        darkMode ? 'border-slate-800' : 'border-slate-200'
                                      }`}
                                    >
                                      {renderInlineMarkdown(head, darkMode)}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {block.rows.map((row, rIdx) => (
                                  <tr
                                    key={`tr-${rIdx}`}
                                    className={
                                      darkMode
                                        ? rIdx % 2 === 1
                                          ? 'bg-[#0A1426]/65'
                                          : 'bg-[#08101E]'
                                        : rIdx % 2 === 1
                                          ? 'bg-slate-50/70'
                                          : 'bg-white'
                                    }
                                  >
                                    {row.map((cell, cIdx) => (
                                      <td
                                        key={`td-${cIdx}`}
                                        className={`px-3 py-2 align-top leading-relaxed border-b ${
                                          darkMode
                                            ? 'border-slate-800/80 text-slate-200'
                                            : 'border-slate-200 text-slate-700'
                                        }`}
                                      >
                                        {renderInlineMarkdown(cell, darkMode)}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        );

                      case 'ul':
                        return (
                          <ul
                            key={`ul-${bIdx}`}
                            className={`list-disc pl-5 space-y-1.5 text-[13px] leading-relaxed ${
                              darkMode ? 'text-slate-200' : 'text-slate-700'
                            }`}
                          >
                            {block.items.map((item, itIdx) => (
                              <li key={`uli-${itIdx}`}>
                                {renderInlineMarkdown(item, darkMode)}
                              </li>
                            ))}
                          </ul>
                        );

                      case 'ol':
                        return (
                          <ol
                            key={`ol-${bIdx}`}
                            className={`list-decimal pl-5 space-y-1.5 text-[13px] leading-relaxed ${
                              darkMode ? 'text-slate-200' : 'text-slate-700'
                            }`}
                          >
                            {block.items.map((item, itIdx) => (
                              <li key={`oli-${itIdx}`}>
                                {renderInlineMarkdown(item, darkMode)}
                              </li>
                            ))}
                          </ol>
                        );

                      case 'paragraph':
                        return (
                          <p
                            key={`p-${bIdx}`}
                            className={`text-[13px] leading-relaxed ${
                              darkMode ? 'text-slate-200' : 'text-slate-700'
                            }`}
                          >
                            {renderInlineMarkdown(block.text, darkMode)}
                          </p>
                        );
                    }
                  })}
                </article>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {!hideLauncher && (
        <button
          type="button"
          data-testid="project-docs-launcher"
          onClick={() => setInternalOpen(true)}
          aria-label={
            isVi ? 'Mở Tài Liệu Dự Án & Kiến Trúc' : 'Open Project Documentation and Tech Dossier'
          }
          title={isVi ? 'Tài Liệu Dự Án (4 hồ sơ kỹ thuật)' : 'Docs & Tech Dossier (4 Markdown docs)'}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
            darkMode
              ? 'border-cyan-700/80 bg-cyan-950/75 text-cyan-200 hover:bg-cyan-900/80'
              : 'border-sky-300 bg-sky-50 text-[#0369A1] hover:bg-sky-100'
          }`}
        >
          <BookDocIcon className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden lg:inline">{isVi ? 'Tài Liệu' : 'Docs & Tech'}</span>
        </button>
      )}
      {drawerModal}
    </>
  );
}

export default ProjectDocsDrawer;
