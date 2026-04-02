import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useUploadDocument,
  useListDocuments,
  getListDocumentsQueryKey,
  getGetAdminStatsQueryKey,
} from "@workspace/api-client-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Upload, FileText, Trash2, Loader2, CheckCircle2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface UploadDocumentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function UploadDocumentDialog({ open, onOpenChange }: UploadDocumentDialogProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [file, setFile] = useState<File | null>(null);
  const [chapterNum, setChapterNum] = useState("");
  const [chapterTitle, setChapterTitle] = useState("");

  const uploadDoc = useUploadDocument();
  const { data: documents, isLoading: loadingDocs } = useListDocuments({
    query: { queryKey: getListDocumentsQueryKey(), enabled: open },
  });

  const resetForm = () => {
    setFile(null);
    setChapterNum("");
    setChapterTitle("");
    const input = document.getElementById("dialog-file-upload") as HTMLInputElement;
    if (input) input.value = "";
  };

  const handleUpload = (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;

    uploadDoc.mutate(
      {
        data: {
          file,
          ...(chapterNum ? { chapterNumber: chapterNum } : {}),
          ...(chapterTitle ? { chapterTitle } : {}),
        },
      },
      {
        onSuccess: (result) => {
          queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetAdminStatsQueryKey() });
          resetForm();
          toast({ title: "Upload complete", description: result.message });
        },
        onError: (err: Error) => {
          toast({
            title: "Upload failed",
            description: err?.message || "An error occurred",
            variant: "destructive",
          });
        },
      }
    );
  };

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) resetForm();
    onOpenChange(newOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Upload Tender Documents</DialogTitle>
          <DialogDescription>
            Upload .pdf, .docx, .xlsx, or .zip files to build the knowledge base.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleUpload} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="dialog-file-upload">Document File</Label>
            <Input
              id="dialog-file-upload"
              type="file"
              accept=".pdf,.docx,.xlsx,.zip"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              required
              className="cursor-pointer"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="dialog-chapter-num">Chapter # (Optional)</Label>
              <Input
                id="dialog-chapter-num"
                placeholder="e.g. 4.2"
                value={chapterNum}
                onChange={(e) => setChapterNum(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dialog-chapter-title">Title (Optional)</Label>
              <Input
                id="dialog-chapter-title"
                placeholder="e.g. Technical Reqs"
                value={chapterTitle}
                onChange={(e) => setChapterTitle(e.target.value)}
              />
            </div>
          </div>
          <Button
            type="submit"
            disabled={!file || uploadDoc.isPending}
            className="w-full"
            data-testid="btn-dialog-upload"
          >
            {uploadDoc.isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Processing...
              </>
            ) : (
              <>
                <Upload className="h-4 w-4 mr-2" />
                Upload & Process
              </>
            )}
          </Button>
        </form>

        {(documents?.length ?? 0) > 0 && (
          <div className="border-t pt-4 mt-2">
            <h4 className="text-sm font-medium mb-3 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              Uploaded Documents ({documents?.length})
            </h4>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {loadingDocs ? (
                <div className="text-sm text-muted-foreground text-center py-4">Loading...</div>
              ) : (
                documents?.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between p-2 rounded-md bg-muted/50 text-sm"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground" />
                      <span className="truncate">{doc.fileName}</span>
                      {doc.chapterNumber && (
                        <Badge variant="outline" className="text-xs flex-shrink-0">
                          Ch. {doc.chapterNumber}
                        </Badge>
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground flex-shrink-0 ml-2">
                      {doc.chunkCount} chunks
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
