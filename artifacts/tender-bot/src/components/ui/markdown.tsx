import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface MarkdownProps {
  content: string;
  messageId?: number | null;
}

const CHAPTER_REGEX = /Chapter\s+(\d+(?:[A-Za-z]|\.\d+)*)\s*[-–—:,]\s*([^."\n)]+?)(?=\s*[."\n)\]]|$)/g;
const SECTION_REGEX = /Section:\s*([^."\n,)]+)/g;
const BRACKET_CITE_REGEX = /\[([^\]]*?Chapter\s+\d+[^\]]*?)\]/g;

function processTextWithCitations(
  text: string,
  messageId: number,
): React.ReactNode[] {
  const allMatches: { index: number; length: number; chapterNumber: string; chapterTitle: string; label: string }[] = [];

  let match;
  const chapterRe = new RegExp(CHAPTER_REGEX.source, 'g');
  while ((match = chapterRe.exec(text)) !== null) {
    allMatches.push({
      index: match.index,
      length: match[0].length,
      chapterNumber: match[1],
      chapterTitle: match[2].trim(),
      label: match[0],
    });
  }

  const bracketRe = new RegExp(BRACKET_CITE_REGEX.source, 'g');
  while ((match = bracketRe.exec(text)) !== null) {
    const inner = match[1];
    const chapterMatch = inner.match(/Chapter\s+(\d+(?:[A-Za-z]|\.\d+)*)/);
    const chapterNum = chapterMatch ? chapterMatch[1] : '';
    const overlaps = allMatches.some(
      (m) => match!.index >= m.index && match!.index < m.index + m.length
    );
    if (!overlaps) {
      allMatches.push({
        index: match.index,
        length: match[0].length,
        chapterNumber: chapterNum,
        chapterTitle: inner.replace(/Chapter\s+\d+(?:[A-Za-z]|\.\d+)*\s*[-–—:,]?\s*/, '').trim() || inner,
        label: match[0],
      });
    }
  }

  const sectionRe = new RegExp(SECTION_REGEX.source, 'g');
  while ((match = sectionRe.exec(text)) !== null) {
    const overlaps = allMatches.some(
      (m) => match!.index >= m.index && match!.index < m.index + m.length
    );
    if (!overlaps) {
      allMatches.push({
        index: match.index,
        length: match[0].length,
        chapterNumber: '',
        chapterTitle: match[1].trim(),
        label: match[0],
      });
    }
  }

  if (allMatches.length === 0) return [text];

  allMatches.sort((a, b) => a.index - b.index);

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;

  for (const m of allMatches) {
    if (m.index > lastIndex) {
      parts.push(text.slice(lastIndex, m.index));
    }
    parts.push(
      <CitationButton
        key={`cite-${m.index}`}
        label={m.label}
        chapterNumber={m.chapterNumber}
        chapterTitle={m.chapterTitle}
        messageId={messageId}
      />
    );
    lastIndex = m.index + m.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function processChildren(
  children: React.ReactNode,
  messageId: number,
): React.ReactNode {
  return React.Children.map(children, (child) => {
    if (typeof child === 'string') {
      const processed = processTextWithCitations(child, messageId);
      if (processed.length === 1 && processed[0] === child) return child;
      return <>{processed}</>;
    }
    if (React.isValidElement(child) && child.props && (child.props as any).children) {
      return React.cloneElement(child as React.ReactElement<any>, {
        children: processChildren((child.props as any).children, messageId),
      });
    }
    return child;
  });
}

function CitationButton({
  label,
  chapterNumber,
  chapterTitle,
  messageId,
}: {
  label: string;
  chapterNumber: string;
  chapterTitle: string;
  messageId: number;
}) {
  const [showPreview, setShowPreview] = useState(false);

  return (
    <>
      <button
        onClick={(e) => { e.preventDefault(); setShowPreview(!showPreview); }}
        className="inline text-primary hover:text-primary/80 underline decoration-dotted underline-offset-2 font-medium cursor-pointer transition-colors"
        data-testid={`citation-ch-${chapterNumber}`}
      >
        {label}
      </button>
      {showPreview && (
        <span className="block my-2">
          <SourcePreviewInline
            messageId={messageId}
            chapterNumber={chapterNumber}
            chapterTitle={chapterTitle}
          />
        </span>
      )}
    </>
  );
}

function SourcePreviewInline({
  messageId,
  chapterNumber,
  chapterTitle,
}: {
  messageId: number;
  chapterNumber: string;
  chapterTitle: string;
}) {
  const [loading, setLoading] = useState(true);
  const [sourceData, setSourceData] = useState<{
    content: string;
    documentFileName: string;
    chapterNumber: string | null;
    chapterTitle: string | null;
  } | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    async function fetchSource() {
      try {
        const res = await fetch(`/api/messages/${messageId}/sources`, {
          credentials: 'include',
        });
        if (!res.ok) throw new Error('Failed');
        const sources = await res.json();
        if (cancelled) return;
        const matching = sources.find(
          (s: any) =>
            (chapterNumber && s.chapterNumber === chapterNumber) ||
            (chapterTitle && (s.chapterTitle === chapterTitle || s.documentFileName === chapterTitle))
        );
        setSourceData(matching || (sources.length > 0 ? sources[0] : null));
      } catch {
        if (!cancelled) setSourceData(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchSource();
    return () => { cancelled = true; };
  }, [messageId, chapterNumber, chapterTitle]);

  if (loading) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground p-2 bg-muted/30 border rounded-md">
        Loading source...
      </span>
    );
  }

  if (!sourceData) {
    return (
      <span className="text-xs text-muted-foreground p-2 bg-muted/30 border rounded-md inline-block">
        No source text available.
      </span>
    );
  }

  return (
    <span className="block p-3 bg-muted/30 border rounded-md text-xs not-prose">
      <span className="flex items-center gap-2 mb-2 text-muted-foreground">
        <span className="font-medium">{sourceData.documentFileName}</span>
        {sourceData.chapterNumber && (
          <span>
            — Ch. {sourceData.chapterNumber}
            {sourceData.chapterTitle ? `: ${sourceData.chapterTitle}` : ""}
          </span>
        )}
      </span>
      <span className="block text-foreground/80 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
        {sourceData.content.length > 800
          ? sourceData.content.slice(0, 800) + "…"
          : sourceData.content}
      </span>
    </span>
  );
}

function createCitationComponents(messageId: number) {
  return {
    p: ({ children, ...props }: any) => (
      <p {...props}>{processChildren(children, messageId)}</p>
    ),
    li: ({ children, ...props }: any) => (
      <li {...props}>{processChildren(children, messageId)}</li>
    ),
    td: ({ children, ...props }: any) => (
      <td {...props}>{processChildren(children, messageId)}</td>
    ),
    blockquote: ({ children, ...props }: any) => (
      <blockquote {...props}>{processChildren(children, messageId)}</blockquote>
    ),
  };
}

export function Markdown({ content, messageId }: MarkdownProps) {
  const components = messageId ? createCitationComponents(messageId) : undefined;

  return (
    <div className="prose prose-sm md:prose-base dark:prose-invert max-w-none prose-p:leading-relaxed prose-pre:p-0">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
