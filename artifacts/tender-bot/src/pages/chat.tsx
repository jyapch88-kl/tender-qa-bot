import React, { useState, useRef, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { 
  useListConversations, 
  getListConversationsQueryKey,
  useCreateConversation,
  useGetConversation,
  getGetConversationQueryKey,
  useDeleteConversation,
  type ConversationWithMessages,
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
  AlertCircle
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";

export default function Chat() {
  const [activeId, setActiveId] = useState<number | null>(null);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamedContent, setStreamedContent] = useState("");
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

  // Set initial active conversation
  useEffect(() => {
    if (conversations?.length && !activeId) {
      setActiveId(conversations[0].id);
    }
  }, [conversations, activeId]);

  // Scroll to bottom on new messages or stream updates
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [activeConversation?.messages, streamedContent]);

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
          if (activeId === id) setActiveId(null);
          toast({ title: "Success", description: "Conversation deleted" });
        }
      }
    );
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isStreaming || !activeId) return;

    const question = input;
    setInput("");
    setIsStreaming(true);
    setStreamedContent("");

    // Optimistically update UI to show user message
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
              if (parsed.done) {
                // Finalize stream
                queryClient.invalidateQueries({ queryKey: getGetConversationQueryKey(activeId) });
                queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey() }); // Refresh title if needed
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
  };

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
          {loadingList ? (
            <div className="space-y-2">
              {[1, 2, 3].map(i => (
                <div key={i} className="h-12 bg-muted animate-pulse rounded-md" />
              ))}
            </div>
          ) : conversations?.length === 0 ? (
            <div className="text-center p-4 text-muted-foreground text-sm">
              No conversations yet. Start a new query.
            </div>
          ) : (
            <div className="space-y-1">
              {conversations?.map((conv) => (
                <div
                  key={conv.id}
                  onClick={() => setActiveId(conv.id)}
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
        </ScrollArea>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {activeId ? (
          <>
            <div className="border-b px-6 py-4 flex items-center justify-between bg-card shrink-0">
              <h2 className="font-semibold truncate pr-4">
                {conversations?.find(c => c.id === activeId)?.title || "Loading..."}
              </h2>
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
                    <div 
                      key={msg.id} 
                      className={`flex gap-4 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}
                    >
                      <div className={`
                        flex-shrink-0 w-8 h-8 rounded-md flex items-center justify-center
                        ${msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-sidebar text-sidebar-foreground"}
                      `}>
                        {msg.role === "user" ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                      </div>
                      <div className={`
                        px-4 py-3 rounded-lg max-w-[85%]
                        ${msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}
                      `}>
                        {msg.role === "user" ? (
                          <div className="whitespace-pre-wrap text-sm">{msg.content}</div>
                        ) : (
                          <Markdown content={msg.content} />
                        )}
                        <div className={`text-[10px] mt-2 opacity-50 ${msg.role === "user" ? "text-right" : "text-left"}`}>
                          {format(new Date(msg.createdAt), 'HH:mm')}
                        </div>
                      </div>
                    </div>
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
                  onSubmit={handleSend}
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
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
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
