import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface MarkdownProps {
  content: string;
  messageId?: number | null;
}

const CITATION_REGEX = /Chapter\s+(\d+(?:\.\d+)*)\s*[-–—:]\s*([^."\n,)]+)/g;

function processTextWithCitations(
  text: string,
  messageId: number,
): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  const regex = new RegExp(CITATION_REGEX.source, 'g');
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const chapterNumber = match[1];
    const chapterTitle = match[2].trim();

    parts.push(
      <CitationButton
        key={`cite-${match.index}`}
        label={match[0]}
        chapterNumber={chapterNumber}
        chapterTitle={chapterTitle}
        messageId={messageId}
      />
    );

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex === 0) return [text];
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
            s.chapterNumber === chapterNumber ||
            (chapterTitle && s.chapterTitle === chapterTitle)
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
