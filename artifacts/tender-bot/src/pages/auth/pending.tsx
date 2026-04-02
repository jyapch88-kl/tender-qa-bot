import { useUser, useClerk } from "@clerk/react";
import { Button } from "@/components/ui/button";
import { Clock, LogOut } from "lucide-react";

export default function PendingApproval() {
  const { user } = useUser();
  const { signOut } = useClerk();

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <div className="max-w-md w-full bg-card border rounded-xl shadow-lg p-8 text-center space-y-6">
        <div className="mx-auto w-16 h-16 bg-muted rounded-full flex items-center justify-center">
          <Clock className="w-8 h-8 text-muted-foreground" />
        </div>
        
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Account Pending Approval</h1>
          <p className="text-muted-foreground">
            Thank you for registering, {user?.firstName || user?.emailAddresses[0]?.emailAddress}.
          </p>
        </div>

        <div className="bg-muted/50 p-4 rounded-lg text-sm text-left">
          <p className="text-muted-foreground">
            For security purposes, all new accounts require administrator approval before accessing the tender intelligence platform. You will be notified once your account has been reviewed.
          </p>
        </div>

        <Button 
          variant="outline" 
          className="w-full" 
          onClick={() => signOut()}
          data-testid="btn-sign-out"
        >
          <LogOut className="w-4 h-4 mr-2" />
          Sign Out
        </Button>
      </div>
    </div>
  );
}
