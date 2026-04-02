import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { FileText, ShieldCheck, Zap } from "lucide-react";

export default function Home() {
  return (
    <div className="flex flex-col min-h-screen">
      <header className="flex items-center justify-between px-6 py-4 border-b">
        <div className="flex items-center gap-2">
          <div className="bg-primary p-2 rounded">
            <FileText className="h-5 w-5 text-primary-foreground" />
          </div>
          <span className="text-xl font-bold tracking-tight">TenderQuery</span>
        </div>
        <div className="flex gap-4">
          <Link href="/sign-in" className="text-sm font-medium hover:text-primary transition-colors flex items-center">
            Sign In
          </Link>
          <Link href="/sign-up">
            <Button size="sm" data-testid="btn-get-started">Get Started</Button>
          </Link>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-4 text-center">
        <div className="max-w-3xl space-y-6">
          <div className="inline-block rounded-full bg-muted px-3 py-1 text-sm font-medium text-muted-foreground mb-4">
            Secure Procurement Intelligence
          </div>
          <h1 className="text-5xl md:text-6xl font-bold tracking-tight text-foreground">
            Authoritative Answers from Complex Tenders
          </h1>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Navigate thousands of pages of government and procurement documentation in seconds. Precise, cited, and secure intelligence for serious respondents.
          </p>
          <div className="pt-8 flex justify-center gap-4">
            <Link href="/sign-up">
              <Button size="lg" className="h-12 px-8 text-base" data-testid="btn-hero-signup">
                Create Account
              </Button>
            </Link>
            <Link href="/sign-in">
              <Button variant="outline" size="lg" className="h-12 px-8 text-base" data-testid="btn-hero-signin">
                Sign In
              </Button>
            </Link>
          </div>
        </div>

        <div className="mt-24 grid md:grid-cols-3 gap-8 max-w-5xl mx-auto text-left">
          <div className="p-6 border rounded-lg bg-card">
            <ShieldCheck className="h-8 w-8 text-primary mb-4" />
            <h3 className="text-lg font-bold mb-2">Enterprise Security</h3>
            <p className="text-muted-foreground text-sm">
              Role-based access control and strict data segregation ensure your procurement strategy remains confidential.
            </p>
          </div>
          <div className="p-6 border rounded-lg bg-card">
            <Zap className="h-8 w-8 text-primary mb-4" />
            <h3 className="text-lg font-bold mb-2">Instant Retrieval</h3>
            <p className="text-muted-foreground text-sm">
              Stop Ctrl-F searching through massive PDFs. Ask complex questions and get immediate, cited answers.
            </p>
          </div>
          <div className="p-6 border rounded-lg bg-card">
            <FileText className="h-8 w-8 text-primary mb-4" />
            <h3 className="text-lg font-bold mb-2">Exact Citations</h3>
            <p className="text-muted-foreground text-sm">
              Every answer is grounded in the source text with precise chapter and section references for verification.
            </p>
          </div>
        </div>
      </main>

      <footer className="py-6 border-t text-center text-sm text-muted-foreground">
        &copy; {new Date().getFullYear()} TenderQuery Intelligence. All rights reserved.
      </footer>
    </div>
  );
}
