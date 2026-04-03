import React, { useState, useRef, useEffect, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { 
  useListConversations, 
  getListConversationsQueryKey,
  useCreateConversation,
  useGetConversation,
  getGetConversationQueryKey,
  useDeleteConversation,
  useListBookmarks,
  getListBookmarksQueryKey,
  useCreateBookmark,
  useDeleteBookmark,
  useGetMessageSources,
  getGetMessageSourcesQueryKey,
  type ConversationWithMessages,
  type BookmarkWithDetails,
  type MessageSource,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Markdown } from "@/components/ui/markdown";
import { 
  Send, 
  Plus, 
  MessageSquare, 
  Trash2, 
  Loader2,
  Bot,
  User,
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  FileText,
  ChevronDown,
  ChevronRight,
  Sparkles,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";

interface SourcePreviewProps {
  messageId: number;
  chapterNumber: string | null;
  chapterTitle: string | null;
  autoOpen?: boolean;
}

function SourcePreview({ messageId, chapterNumber, chapterTitle, autoOpen }: SourcePreviewProps) {
  const [isOpen, setIsOpen] = useState(autoOpen ?? false);
  const { data: sources, isLoading } = useGetMessageSources(messageId, {
    query: {
      enabled: isOpen,
      queryKey: getGetMessageSourcesQueryKey(messageId),
    },
  });

  const label = chapterNumber
    ? `Chapter ${chapterNumber}${chapterTitle ? ` - ${chapterTitle}` : ""}`
    : chapterTitle || "Source";

  const matchingSource = sources?.find(
    (s: MessageSource) =>
      s.chapterNumber === chapterNumber ||
      (chapterTitle && s.chapterTitle === chapterTitle)
  );
  const displaySource = matchingSource || (sources && sources.length > 0 ? sources[0] : null);

  return (
    <div className="my-1">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="inline-flex items-center gap-1 text-xs text-primary hover:text-primary/80 hover:underline transition-colors font-medium"
      >
        <FileText className="h-3 w-3" />
        {label}
        {isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
      </button>
      {isOpen && (
        <div className="mt-1 p-3 bg-background/50 border rounded-md text-xs">
          {isLoading ? (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" />
              Loading source...
            </div>
          ) : displaySource ? (
            <div>
              <div className="flex items-center gap-2 mb-2 text-muted-foreground">
                <FileText className="h-3 w-3" />
                <span className="font-medium">{displaySource.documentFileName}</span>
                {displaySource.chapterNumber && (
                  <span>
                    — Ch. {displaySource.chapterNumber}
                    {displaySource.chapterTitle ? `: ${displaySource.chapterTitle}` : ""}
                  </span>
                )}
              </div>
              <div className="text-foreground/80 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
                {displaySource.content.length > 800
                  ? displaySource.content.slice(0, 800) + "…"
                  : displaySource.content}
              </div>
            </div>
          ) : (
            <span className="text-muted-foreground">No source text available.</span>
          )}
        </div>
      )}
    </div>
  );
}

interface CitationInfo {
  chapterNumber: string;
  chapterTitle: string;
}

interface InlineCitationProps {
  messageId: number;
  citation: CitationInfo;
  label: string;
}

function InlineCitation({ messageId, citation, label }: InlineCitationProps) {
  const [showPreview, setShowPreview] = useState(false);

  return (
    <span className="inline">
      <button
        onClick={() => setShowPreview(!showPreview)}
        className="inline text-primary hover:text-primary/80 hover:underline font-medium cursor-pointer transition-colors"
      >
        {label}
      </button>
      {showPreview && (
        <SourcePreview
          messageId={messageId}
          chapterNumber={citation.chapterNumber}
          chapterTitle={citation.chapterTitle}
          autoOpen
        />
      )}
    </span>
  );
}

function MessageWithCitations({
  content,
  messageId,
}: {
  content: string;
  messageId: number | null;
}) {
  if (!messageId) return <Markdown content={content} />;

  const citationRegex = /Chapter\s+(\d+(?:\.\d+)*)\s*[-–—]\s*([^."\n]+)/g;
  const citations: { start: number; end: number; chapterNumber: string; chapterTitle: string; fullMatch: string }[] = [];
  let match;

  while ((match = citationRegex.exec(content)) !== null) {
    citations.push({
      start: match.index,
      end: match.index + match[0].length,
      chapterNumber: match[1],
      chapterTitle: match[2].trim(),
      fullMatch: match[0],
    });
  }

  if (citations.length === 0) {
    return <Markdown content={content} />;
  }

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;

  for (let i = 0; i < citations.length; i++) {
    const c = citations[i];
    if (c.start > lastIndex) {
      parts.push(
        <Markdown key={`text-${i}`} content={content.slice(lastIndex, c.start)} />
      );
    }
    parts.push(
      <InlineCitation
        key={`cite-${i}`}
        messageId={messageId}
        citation={{ chapterNumber: c.chapterNumber, chapterTitle: c.chapterTitle }}
        label={c.fullMatch}
      />
    );
    lastIndex = c.end;
  }

  if (lastIndex < content.length) {
    parts.push(
      <Markdown key="text-end" content={content.slice(lastIndex)} />
    );
  }

  return <>{parts}</>;
}

interface FollowUpChipsProps {
  suggestions: string[];
  onSelect: (question: string) => void;
  visible: boolean;
}

function FollowUpChips({ suggestions, onSelect, visible }: FollowUpChipsProps) {
  if (!visible || suggestions.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2 mt-3 max-w-3xl mx-auto">
      <div className="w-full flex items-center gap-1.5 text-xs text-muted-foreground mb-0.5">
        <Sparkles className="h-3 w-3" />
        <span>Suggested follow-ups</span>
      </div>
      {suggestions.map((q, i) => (
        <button
          key={i}
          onClick={() => onSelect(q)}
          className="text-xs px-3 py-1.5 rounded-full border bg-muted/50 hover:bg-accent hover:text-accent-foreground transition-colors text-left"
        >
          {q}
        </button>
      ))}
    </div>
  );
}

export default function Chat() {
  const [activeId, setActiveId] = useState<number | null>(null);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamedContent, setStreamedContent] = useState("");
  const [suggestionsPerMessage, setSuggestionsPerMessage] = useState<Record<number, string[]>>({});
  const [scrollToMessageId, setScrollToMessageId] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: conversations, isLoading: loadingList } = useListConversations({
    query: { queryKey: getListConversationsQueryKey() }
  });

  const { data: activeConversation, isLoading: loadingChat } = useGetConversation(
    activeId!,
    { query: { enabled: !!activeId, queryKey: getGetConversationQueryKey(activeId!) } }
  );

  const createConv = useCreateConversation();
  const deleteConv = useDeleteConversation();

  const { data: bookmarks } = useListBookmarks({
    query: { queryKey: getListBookmarksQueryKey() }
  });
  const createBookmark = useCreateBookmark();
  const deleteBookmarkMut = useDeleteBookmark();

  const bookmarkedMessageIds = new Set(bookmarks?.map((b: BookmarkWithDetails) => b.messageId) || []);

  useEffect(() => {
    if (conversations?.length && !activeId) {
      setActiveId(conversations[0].id);
    }
    if (activeId && conversations && !conversations.find(c => c.id === activeId)) {
      setActiveId(conversations.length > 0 ? conversations[0].id : null);
    }
  }, [conversations, activeId]);

  useEffect(() => {
    if (scrollToMessageId) return;
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [activeConversation?.messages, streamedContent, scrollToMessageId]);

  useEffect(() => {
    if (!scrollToMessageId || !activeConversation?.messages) return;
    const el = document.querySelector(`[data-message-id="${scrollToMessageId}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("ring-2", "ring-primary", "ring-offset-2");
    const timeout = setTimeout(() => {
      el.classList.remove("ring-2", "ring-primary", "ring-offset-2");
    }, 2000);
    setScrollToMessageId(null);
    return () => clearTimeout(timeout);
  }, [scrollToMessageId, activeConversation?.messages]);

  const handleNewChat = () => {
    createConv.mutate(
      { data: { title: "New Conversation" } },
      {
        onSuccess: (newConv) => {
          queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey() });
          setActiveId(newConv.id);
        },
        onError: () => {
          toast({ title: "Error", description: "Failed to create conversation", variant: "destructive" });
        }
      }
    );
  };

  const handleDelete = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    deleteConv.mutate(
      { id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey() });
          setActiveId((current) => (current === id ? null : current));
          toast({ title: "Success", description: "Conversation deleted" });
        }
      }
    );
  };

  const handleToggleBookmark = (messageId: number, conversationId: number) => {
    const existing = bookmarks?.find((b: BookmarkWithDetails) => b.messageId === messageId);
    if (existing) {
      deleteBookmarkMut.mutate(
        { id: existing.id },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getListBookmarksQueryKey() });
          },
        }
      );
    } else {
      createBookmark.mutate(
        { data: { messageId, conversationId } },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getListBookmarksQueryKey() });
          },
        }
      );
    }
  };

  const handleSend = useCallback(async (messageContent?: string) => {
    const question = messageContent || input;
    if (!question.trim() || isStreaming || !activeId) return;

    setInput("");
    setIsStreaming(true);
    setStreamedContent("");

    queryClient.setQueryData(
      getGetConversationQueryKey(activeId),
      (old: ConversationWithMessages | undefined): ConversationWithMessages | undefined => {
        if (!old) return old;
        return {
          ...old,
          messages: [
            ...old.messages,
            { id: Date.now(), role: "user" as const, content: question, createdAt: new Date().toISOString(), conversationId: activeId }
          ]
        };
      }
    );

    try {
      const response = await fetch(`/api/conversations/${activeId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ content: question }),
      });

      if (!response.ok) throw new Error("Failed to send message");
      
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const parsed = JSON.parse(line.slice(6));
              if (parsed.content) {
                setStreamedContent(prev => prev + parsed.content);
              }
              if (parsed.suggestions && Array.isArray(parsed.suggestions) && parsed.messageId) {
                setSuggestionsPerMessage(prev => ({
                  ...prev,
                  [parsed.messageId]: parsed.suggestions,
                }));
              }
              if (parsed.done) {
                queryClient.invalidateQueries({ queryKey: getGetConversationQueryKey(activeId) });
                queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey() });
              }
            } catch (e) {
              console.error("Parse error stream chunk", e);
            }
          }
        }
      }
    } catch (error) {
      toast({ title: "Error", description: "Failed to send message", variant: "destructive" });
    } finally {
      setIsStreaming(false);
      setStreamedContent("");
    }
  }, [input, isStreaming, activeId, queryClient, toast]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleSend();
  };

  const handleFollowUpSelect = (question: string) => {
    handleSend(question);
  };

  const handleBookmarkClick = (bookmark: BookmarkWithDetails) => {
    setActiveId(bookmark.conversationId);
    setScrollToMessageId(bookmark.messageId);
  };

  const [showBookmarks, setShowBookmarks] = useState(false);

  return (
    <div className="flex flex-1 w-full overflow-hidden bg-background">
      {/* Sidebar - History */}
      <div className="w-80 shrink-0 border-r flex flex-col bg-muted/10 hidden md:flex">
        <div className="p-4 border-b">
          <Button onClick={handleNewChat} className="w-full" disabled={createConv.isPending} data-testid="btn-new-chat">
            <Plus className="h-4 w-4 mr-2" />
            New Query
          </Button>
        </div>
        <ScrollArea className="flex-1 p-3">
          <div className="mb-3">
            <button
              onClick={() => setShowBookmarks(!showBookmarks)}
              className="flex items-center gap-2 w-full px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
              data-testid="btn-toggle-bookmarks"
            >
              <BookmarkCheck className="h-4 w-4" />
              <span>Bookmarks</span>
              <span className="ml-auto text-xs bg-muted px-1.5 py-0.5 rounded">
                {bookmarks?.length || 0}
              </span>
              {showBookmarks ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            </button>
            {showBookmarks && (
              <div className="space-y-1 mt-1">
                {!bookmarks?.length ? (
                  <div className="text-xs text-muted-foreground px-3 py-2">
                    No bookmarks yet. Click the bookmark icon on any AI answer to save it.
                  </div>
                ) : (
                  bookmarks.map((bm: BookmarkWithDetails) => (
                    <div
                      key={bm.id}
                      onClick={() => handleBookmarkClick(bm)}
                      className="group flex items-start gap-2 p-2 rounded-md cursor-pointer hover:bg-muted text-sm transition-colors"
                      data-testid={`bookmark-item-${bm.id}`}
                    >
                      <Bookmark className="h-3.5 w-3.5 mt-0.5 text-primary flex-shrink-0" />
                      <div className="overflow-hidden flex-1 min-w-0">
                        <div className="text-xs font-medium text-muted-foreground truncate">{bm.conversationTitle}</div>
                        {bm.questionContent && (
                          <div className="text-[10px] text-muted-foreground mt-0.5 truncate italic">
                            Q: {bm.questionContent}
                          </div>
                        )}
                        <div className="text-xs text-foreground/80 line-clamp-2 mt-0.5">
                          {bm.messageContent.slice(0, 120)}
                          {bm.messageContent.length > 120 ? "…" : ""}
                        </div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteBookmarkMut.mutate(
                            { id: bm.id },
                            {
                              onSuccess: () => {
                                queryClient.invalidateQueries({ queryKey: getListBookmarksQueryKey() });
                              },
                            }
                          );
                        }}
                        className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive"
                        data-testid={`btn-del-bookmark-${bm.id}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="border-t pt-2">
            <div className="px-3 py-1 text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Conversations
            </div>
            {loadingList ? (
              <div className="space-y-2 mt-2">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-12 bg-muted animate-pulse rounded-md" />
                ))}
              </div>
            ) : conversations?.length === 0 ? (
              <div className="text-center p-4 text-muted-foreground text-sm">
                No conversations yet. Start a new query.
              </div>
            ) : (
              <div className="space-y-1 mt-1">
                {conversations?.map((conv) => (
                  <div
                    key={conv.id}
                    onClick={() => { setActiveId(conv.id); }}
                    className={`
                      group flex items-center justify-between p-3 rounded-md cursor-pointer transition-colors
                      ${activeId === conv.id ? "bg-accent text-accent-foreground font-medium" : "hover:bg-muted text-muted-foreground"}
                    `}
                    data-testid={`conv-item-${conv.id}`}
                  >
                    <div className="flex items-center overflow-hidden">
                      <MessageSquare className="h-4 w-4 mr-3 flex-shrink-0" />
                      <span className="truncate text-sm">{conv.title}</span>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 opacity-0 group-hover:opacity-100 hover:text-destructive"
                      onClick={(e) => handleDelete(conv.id, e)}
                      data-testid={`btn-del-conv-${conv.id}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </ScrollArea>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {activeId ? (
          <>
            <div className="border-b pl-14 md:pl-6 pr-6 py-4 flex items-center justify-between bg-card shrink-0">
              <h2 className="font-semibold truncate pr-4">
                {conversations?.find(c => c.id === activeId)?.title || "Loading..."}
              </h2>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(e) => handleDelete(activeId, e)}
                  disabled={deleteConv.isPending}
                  className="h-8 w-8 text-muted-foreground hover:text-destructive"
                  data-testid="btn-delete-chat-header"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleNewChat}
                  disabled={createConv.isPending}
                  className="md:hidden shrink-0"
                  data-testid="btn-new-chat-mobile"
                >
                  <Plus className="h-4 w-4 mr-1" />
                  New
                </Button>
              </div>
            </div>
            
            <div 
              ref={scrollRef}
              className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6"
            >
              {loadingChat ? (
                <div className="flex items-center justify-center h-full">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : activeConversation?.messages?.length === 0 && !isStreaming ? (
                <div className="flex flex-col items-center justify-center h-full text-center p-8 text-muted-foreground max-w-md mx-auto">
                  <AlertCircle className="h-12 w-12 mb-4 text-muted" />
                  <h3 className="text-lg font-medium text-foreground mb-2">How can I help you today?</h3>
                  <p className="text-sm">
                    Ask questions about the uploaded tender documents. Responses will include specific chapter citations.
                  </p>
                </div>
              ) : (
                <div className="space-y-6 max-w-3xl mx-auto">
                  {activeConversation?.messages?.map((msg) => (
                    <React.Fragment key={msg.id}>
                      <div 
                        className={`flex gap-4 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}
                        data-message-id={msg.id}
                      >
                        <div className={`
                          flex-shrink-0 w-8 h-8 rounded-md flex items-center justify-center
                          ${msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-sidebar text-sidebar-foreground"}
                        `}>
                          {msg.role === "user" ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                        </div>
                        <div className={`
                          px-4 py-3 rounded-lg max-w-[85%] relative group
                          ${msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}
                        `}>
                          {msg.role === "user" ? (
                            <div className="whitespace-pre-wrap text-sm">{msg.content}</div>
                          ) : (
                            <>
                              <MessageWithCitations content={msg.content} messageId={msg.id} />
                              <button
                                onClick={() => handleToggleBookmark(msg.id, msg.conversationId)}
                                className={`absolute top-2 right-2 p-1 rounded transition-all ${
                                  bookmarkedMessageIds.has(msg.id)
                                    ? "text-primary opacity-100"
                                    : "text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-primary"
                                }`}
                                data-testid={`btn-bookmark-${msg.id}`}
                              >
                                {bookmarkedMessageIds.has(msg.id) ? (
                                  <BookmarkCheck className="h-4 w-4" />
                                ) : (
                                  <Bookmark className="h-4 w-4" />
                                )}
                              </button>
                            </>
                          )}
                          <div className={`text-[10px] mt-2 opacity-50 ${msg.role === "user" ? "text-right" : "text-left"}`}>
                            {format(new Date(msg.createdAt), 'HH:mm')}
                          </div>
                        </div>
                      </div>
                      {msg.role === "assistant" && suggestionsPerMessage[msg.id] && (
                        <FollowUpChips
                          suggestions={suggestionsPerMessage[msg.id]}
                          onSelect={handleFollowUpSelect}
                          visible={!isStreaming && input.length === 0}
                        />
                      )}
                    </React.Fragment>
                  ))}
                  
                  {isStreaming && streamedContent && (
                    <div className="flex gap-4 flex-row">
                      <div className="flex-shrink-0 w-8 h-8 rounded-md bg-sidebar text-sidebar-foreground flex items-center justify-center">
                        <Bot className="h-4 w-4" />
                      </div>
                      <div className="px-4 py-3 rounded-lg max-w-[85%] bg-muted text-foreground">
                        <Markdown content={streamedContent} />
                        <span className="inline-block w-1.5 h-4 ml-1 bg-primary animate-pulse align-middle" />
                      </div>
                    </div>
                  )}
                  {isStreaming && !streamedContent && (
                    <div className="flex gap-4 flex-row">
                      <div className="flex-shrink-0 w-8 h-8 rounded-md bg-sidebar text-sidebar-foreground flex items-center justify-center">
                        <Bot className="h-4 w-4" />
                      </div>
                      <div className="flex items-center h-8">
                        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                      </div>
                    </div>
                  )}

                </div>
              )}
            </div>

            <div className="p-4 md:p-6 bg-background border-t shrink-0">
              <div className="max-w-3xl mx-auto">
                <form 
                  onSubmit={handleFormSubmit}
                  className="flex items-end gap-2 bg-muted/50 p-2 rounded-lg border focus-within:ring-1 focus-within:ring-ring focus-within:border-primary transition-all"
                >
                  <Input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask about compliance, requirements, chapters..."
                    className="border-0 bg-transparent shadow-none focus-visible:ring-0 flex-1 min-h-[44px]"
                    disabled={isStreaming}
                    data-testid="input-chat"
                  />
                  <Button 
                    type="submit" 
                    size="icon" 
                    disabled={!input.trim() || isStreaming}
                    className="shrink-0 mb-0.5"
                    data-testid="btn-send-chat"
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                </form>
                <div className="text-center mt-2 text-xs text-muted-foreground">
                  AI answers may be inaccurate. Verify important citations.
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 pt-16 md:pt-8">
            <MessageSquare className="h-12 w-12 mb-4 text-muted" />
            <h2 className="text-xl font-semibold mb-2">Tender Intelligence</h2>
            <p className="text-muted-foreground mb-6 max-w-md">
              Select an existing conversation or start a new query to interrogate procurement documents.
            </p>
            <Button onClick={handleNewChat} disabled={createConv.isPending} className="md:hidden">
              <Plus className="h-4 w-4 mr-2" />
              New Query
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
