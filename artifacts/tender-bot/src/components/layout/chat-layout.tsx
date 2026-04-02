import React from "react";
import { Link, useLocation } from "wouter";
import { useClerk, useUser } from "@clerk/react";
import { 
  FileText, 
  MessageSquare, 
  Settings, 
  LogOut, 
  Menu,
  X,
  Upload
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGetMe, getGetMeQueryKey } from "@workspace/api-client-react";
import { UploadDocumentDialog } from "@/components/upload-document-dialog";

export default function ChatLayout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { signOut } = useClerk();
  const { user: clerkUser } = useUser();
  const { data: user } = useGetMe({ query: { queryKey: getGetMeQueryKey() } });
  const [isMobileOpen, setIsMobileOpen] = React.useState(false);
  const [uploadOpen, setUploadOpen] = React.useState(false);

  const isAdmin = user?.role === "admin";

  const closeMobileMenu = () => setIsMobileOpen(false);

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Mobile sidebar toggle */}
      <div className="md:hidden fixed top-4 left-4 z-50">
        <Button variant="outline" size="icon" onClick={() => setIsMobileOpen(!isMobileOpen)}>
          {isMobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </Button>
      </div>

      {/* Sidebar */}
      <aside 
        className={`
          fixed inset-y-0 left-0 z-40 w-64 bg-sidebar border-r border-sidebar-border
          transform transition-transform duration-200 ease-in-out flex flex-col
          ${isMobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}
          md:relative
        `}
      >
        <div className="h-16 flex items-center px-6 border-b border-sidebar-border/50">
          <div className="flex items-center gap-2 text-sidebar-foreground">
            <div className="bg-sidebar-primary p-1.5 rounded">
              <FileText className="h-4 w-4 text-sidebar-primary-foreground" />
            </div>
            <span className="font-bold tracking-tight">TenderQuery</span>
          </div>
        </div>

        <nav className="flex-1 px-4 py-6 space-y-1 overflow-y-auto">
          <Link href="/chat">
            <Button 
              variant={location === "/chat" ? "secondary" : "ghost"} 
              className={`w-full justify-start ${location === "/chat" ? "bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent" : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"}`}
              onClick={closeMobileMenu}
              data-testid="nav-chat"
            >
              <MessageSquare className="h-4 w-4 mr-3" />
              Chat
            </Button>
          </Link>
          
          {isAdmin && (
            <>
              <Button
                variant="ghost"
                className="w-full justify-start text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                onClick={() => { closeMobileMenu(); setUploadOpen(true); }}
                data-testid="nav-upload"
              >
                <Upload className="h-4 w-4 mr-3" />
                Upload Documents
              </Button>
              <Link href="/admin">
                <Button 
                  variant={location === "/admin" ? "secondary" : "ghost"} 
                  className={`w-full justify-start ${location === "/admin" ? "bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent" : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"}`}
                  onClick={closeMobileMenu}
                  data-testid="nav-admin"
                >
                  <Settings className="h-4 w-4 mr-3" />
                  Administration
                </Button>
              </Link>
            </>
          )}
        </nav>

        <div className="p-4 border-t border-sidebar-border/50">
          <div className="flex items-center gap-3 mb-4 px-2">
            <div className="h-8 w-8 rounded-full bg-sidebar-primary flex items-center justify-center text-sidebar-primary-foreground font-bold text-xs">
              {clerkUser?.firstName?.[0] || clerkUser?.emailAddresses[0]?.emailAddress?.[0]?.toUpperCase() || "U"}
            </div>
            <div className="flex-1 overflow-hidden">
              <p className="text-sm font-medium text-sidebar-foreground truncate">
                {clerkUser?.fullName || "User"}
              </p>
              <p className="text-xs text-sidebar-foreground/70 truncate">
                {clerkUser?.emailAddresses[0]?.emailAddress}
              </p>
            </div>
          </div>
          <Button 
            variant="ghost" 
            className="w-full justify-start text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground text-sm h-9"
            onClick={() => signOut()}
            data-testid="btn-signout"
          >
            <LogOut className="h-4 w-4 mr-2" />
            Sign Out
          </Button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 flex flex-col overflow-hidden relative">
        {children}
      </main>

      {/* Mobile overlay */}
      {isMobileOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-30 md:hidden"
          onClick={closeMobileMenu}
        />
      )}

      {isAdmin && (
        <UploadDocumentDialog open={uploadOpen} onOpenChange={setUploadOpen} />
      )}
    </div>
  );
}
