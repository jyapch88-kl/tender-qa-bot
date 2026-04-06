import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { 
  useListUsers, 
  getListUsersQueryKey,
  useUpdateUser,
  useDeleteUser,
  useGetAdminStats,
  getGetAdminStatsQueryKey,
  useListDocuments,
  getListDocumentsQueryKey,
  useUploadDocument,
  useDeleteDocument,
  useBackfillChapters,
  useBackfillEmbeddings,
  ListUsersStatus
} from "@workspace/api-client-react";
import { format } from "date-fns";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Users, FileText, CheckCircle, Clock, XCircle, Trash2, Upload, Database } from "lucide-react";
import AnalyticsDashboard from "@/components/analytics-dashboard";

export default function Admin() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  const [userFilter, setUserFilter] = useState<ListUsersStatus | "all">("all");
  
  const { data: stats } = useGetAdminStats({ query: { queryKey: getGetAdminStatsQueryKey() } });
  
  const { data: users, isLoading: loadingUsers } = useListUsers(
    userFilter === "all" ? undefined : { status: userFilter },
    { query: { queryKey: getListUsersQueryKey(userFilter === "all" ? undefined : { status: userFilter }) } }
  );

  const { data: documents, isLoading: loadingDocs } = useListDocuments({
    query: { queryKey: getListDocumentsQueryKey() }
  });

  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();
  const uploadDoc = useUploadDocument();
  const deleteDoc = useDeleteDocument();
  const backfillChapters = useBackfillChapters();
  const backfillEmbeddings = useBackfillEmbeddings();

  // Document Upload State
  const [file, setFile] = useState<File | null>(null);
  const [chapterNum, setChapterNum] = useState("");
  const [chapterTitle, setChapterTitle] = useState("");

  const handleUpdateStatus = (id: number, status: "pending" | "approved" | "revoked") => {
    updateUser.mutate({ id, data: { status } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetAdminStatsQueryKey() });
        toast({ title: "User updated", description: `Status changed to ${status}` });
      },
      onError: () => toast({ title: "Error", description: "Failed to update user", variant: "destructive" })
    });
  };

  const handleUpdateRole = (id: number, role: "admin" | "respondent") => {
    updateUser.mutate({ id, data: { role } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
        toast({ title: "Role updated", description: `User role changed to ${role}` });
      },
      onError: () => toast({ title: "Error", description: "Failed to update role", variant: "destructive" })
    });
  };

  const handleDeleteUser = (id: number) => {
    if (!confirm("Are you sure you want to delete this user?")) return;
    deleteUser.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetAdminStatsQueryKey() });
        toast({ title: "User deleted" });
      }
    });
  };

  const handleUpload = (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;

    uploadDoc.mutate({ data: {
      file,
      ...(chapterNum ? { chapterNumber: chapterNum } : {}),
      ...(chapterTitle ? { chapterTitle } : {}),
    } }, {
      onSuccess: (result) => {
        queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetAdminStatsQueryKey() });
        setFile(null);
        setChapterNum("");
        setChapterTitle("");
        (document.getElementById("file-upload") as HTMLInputElement).value = "";
        toast({ title: "Upload complete", description: result.message });
      },
      onError: (err: Error) => {
        toast({ title: "Upload failed", description: err?.message || "An error occurred", variant: "destructive" });
      }
    });
  };

  const handleDeleteDoc = (id: number) => {
    if (!confirm("Are you sure you want to delete this document? All chunks will be removed.")) return;
    deleteDoc.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetAdminStatsQueryKey() });
        toast({ title: "Document deleted" });
      }
    });
  };

  const handleBackfillChapters = () => {
    backfillChapters.mutate(undefined, {
      onSuccess: (result) => {
        queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey() });
        toast({ title: "Backfill complete", description: result.message });
      },
      onError: (err: Error) => {
        toast({ title: "Backfill failed", description: err?.message || "An error occurred", variant: "destructive" });
      }
    });
  };

  const handleGenerateEmbeddings = () => {
    backfillEmbeddings.mutate(undefined, {
      onSuccess: (result) => {
        toast({ title: "Embeddings generated", description: result.message });
      },
      onError: (err: Error) => {
        toast({ title: "Embedding generation failed", description: err?.message || "An error occurred", variant: "destructive" });
      }
    });
  };

  return (
    <div className="flex-1 overflow-auto p-6 md:p-10 bg-muted/10">
      <div className="max-w-6xl mx-auto space-y-8">
        
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Administration</h1>
          <p className="text-muted-foreground mt-1">Manage system access and knowledge base documents.</p>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Users</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats?.totalUsers || 0}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {stats?.pendingUsers || 0} pending approval
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Approved Users</CardTitle>
              <CheckCircle className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats?.approvedUsers || 0}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Documents</CardTitle>
              <FileText className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats?.totalDocuments || 0}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Knowledge Chunks</CardTitle>
              <Database className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats?.totalChunks || 0}</div>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="users" className="w-full">
          <TabsList className="grid w-full max-w-lg grid-cols-3">
            <TabsTrigger value="users" data-testid="tab-users">User Access</TabsTrigger>
            <TabsTrigger value="documents" data-testid="tab-documents">Knowledge Base</TabsTrigger>
            <TabsTrigger value="analytics" data-testid="tab-analytics">Analytics</TabsTrigger>
          </TabsList>
          
          <TabsContent value="users" className="mt-6 space-y-4">
            <div className="flex justify-between items-center bg-card p-4 rounded-lg border">
              <h2 className="text-lg font-semibold">Access Management</h2>
              <Select value={userFilter} onValueChange={(val: string) => setUserFilter(val as ListUsersStatus | "all")}>
                <SelectTrigger className="w-[180px]" data-testid="select-user-filter">
                  <SelectValue placeholder="Filter by status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Users</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="revoked">Revoked</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="rounded-md border bg-card overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Joined</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingUsers ? (
                    <TableRow><TableCell colSpan={5} className="text-center py-8">Loading...</TableCell></TableRow>
                  ) : users?.length === 0 ? (
                    <TableRow><TableCell colSpan={5} className="text-center py-8 text-muted-foreground">No users found.</TableCell></TableRow>
                  ) : (
                    users?.map((user) => (
                      <TableRow key={user.id} data-testid={`row-user-${user.id}`}>
                        <TableCell>
                          <div className="font-medium">{user.firstName} {user.lastName}</div>
                          <div className="text-sm text-muted-foreground">{user.email}</div>
                        </TableCell>
                        <TableCell>
                          <Select 
                            value={user.role} 
                            onValueChange={(val: string) => handleUpdateRole(user.id, val as "admin" | "respondent")}
                          >
                            <SelectTrigger className="w-[130px] h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="respondent">Respondent</SelectItem>
                              <SelectItem value="admin">Admin</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Badge variant={
                            user.status === "approved" ? "default" : 
                            user.status === "pending" ? "secondary" : "destructive"
                          } className="capitalize">
                            {user.status === "pending" && <Clock className="w-3 h-3 mr-1" />}
                            {user.status === "approved" && <CheckCircle className="w-3 h-3 mr-1" />}
                            {user.status === "revoked" && <XCircle className="w-3 h-3 mr-1" />}
                            {user.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {format(new Date(user.createdAt), 'MMM d, yyyy')}
                        </TableCell>
                        <TableCell className="text-right space-x-2">
                          {user.status === "pending" && (
                            <>
                              <Button size="sm" variant="outline" onClick={() => handleUpdateStatus(user.id, "approved")} data-testid={`btn-approve-${user.id}`}>
                                Approve
                              </Button>
                              <Button size="sm" variant="outline" className="text-destructive hover:text-destructive border-destructive/40" onClick={() => handleUpdateStatus(user.id, "revoked")} data-testid={`btn-reject-${user.id}`}>
                                Reject
                              </Button>
                            </>
                          )}
                          {user.status === "revoked" && (
                            <Button size="sm" variant="outline" onClick={() => handleUpdateStatus(user.id, "approved")} data-testid={`btn-approve-${user.id}`}>
                              Approve
                            </Button>
                          )}
                          {user.status === "approved" && (
                            <Button size="sm" variant="outline" onClick={() => handleUpdateStatus(user.id, "revoked")} data-testid={`btn-revoke-${user.id}`}>
                              Revoke
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => handleDeleteUser(user.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </TabsContent>

          <TabsContent value="documents" className="mt-6 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Upload Tender Document</CardTitle>
                <p className="text-sm text-muted-foreground">Upload .pdf, .docx, .xlsx, or .zip files to build the knowledge base.</p>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleUpload} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2 md:col-span-2">
                      <Label htmlFor="file-upload">Document File</Label>
                      <Input 
                        id="file-upload" 
                        type="file" 
                        accept=".pdf,.docx,.xlsx,.zip"
                        onChange={(e) => setFile(e.target.files?.[0] || null)}
                        required
                        className="cursor-pointer"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="chapter-num">Chapter Number (Optional)</Label>
                      <Input 
                        id="chapter-num" 
                        placeholder="e.g. 4.2" 
                        value={chapterNum}
                        onChange={(e) => setChapterNum(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="chapter-title">Chapter Title (Optional)</Label>
                      <Input 
                        id="chapter-title" 
                        placeholder="e.g. Technical Requirements" 
                        value={chapterTitle}
                        onChange={(e) => setChapterTitle(e.target.value)}
                      />
                    </div>
                  </div>
                  <Button type="submit" disabled={!file || uploadDoc.isPending} data-testid="btn-upload-doc">
                    {uploadDoc.isPending ? "Processing..." : "Upload & Process"}
                    {!uploadDoc.isPending && <Upload className="ml-2 h-4 w-4" />}
                  </Button>
                </form>
              </CardContent>
            </Card>

            {documents && documents.some((doc) => !doc.chapterNumber && /chapter/i.test(doc.fileName)) && (
              <div className="flex items-center justify-between p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg">
                <div>
                  <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
                    {documents.filter((doc) => !doc.chapterNumber && /chapter/i.test(doc.fileName)).length} document(s) missing chapter metadata
                  </p>
                  <p className="text-xs text-amber-600 dark:text-amber-400 mt-0.5">
                    Auto-extract chapter numbers and titles from filenames to improve search citations.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleBackfillChapters}
                  disabled={backfillChapters.isPending}
                  data-testid="btn-backfill-chapters"
                  className="border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50"
                >
                  {backfillChapters.isPending ? "Processing..." : "Backfill Chapter Info"}
                </Button>
              </div>
            )}

            <div className="flex items-center gap-4 p-4 rounded-lg border bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800">
              <Database className="h-5 w-5 text-blue-600 dark:text-blue-400 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-blue-800 dark:text-blue-200">
                  Generate Embeddings
                </p>
                <p className="text-xs text-blue-600 dark:text-blue-400 mt-0.5">
                  Generate vector embeddings for all document chunks to enable semantic search.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleGenerateEmbeddings}
                disabled={backfillEmbeddings.isPending}
                data-testid="btn-generate-embeddings"
                className="border-blue-300 dark:border-blue-700 hover:bg-blue-100 dark:hover:bg-blue-900/50"
              >
                {backfillEmbeddings.isPending ? "Generating..." : "Generate Embeddings"}
              </Button>
            </div>

            <div className="rounded-md border bg-card overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Document</TableHead>
                    <TableHead>Chapter</TableHead>
                    <TableHead className="text-right">Chunks</TableHead>
                    <TableHead className="text-right">Added</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingDocs ? (
                    <TableRow><TableCell colSpan={5} className="text-center py-8">Loading...</TableCell></TableRow>
                  ) : documents?.length === 0 ? (
                    <TableRow><TableCell colSpan={5} className="text-center py-8 text-muted-foreground">No documents uploaded yet.</TableCell></TableRow>
                  ) : (
                    documents?.map((doc) => (
                      <TableRow key={doc.id} data-testid={`row-doc-${doc.id}`}>
                        <TableCell>
                          <div className="font-medium truncate max-w-[300px]" title={doc.title}>{doc.title}</div>
                          <div className="text-xs text-muted-foreground font-mono">{doc.fileName}</div>
                        </TableCell>
                        <TableCell>
                          {doc.chapterNumber ? (
                            <Badge variant="outline">{doc.chapterNumber}</Badge>
                          ) : <span className="text-muted-foreground text-sm">-</span>}
                          <div className="text-sm truncate max-w-[200px]" title={doc.chapterTitle || ""}>
                            {doc.chapterTitle}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">{doc.chunkCount}</TableCell>
                        <TableCell className="text-right text-sm text-muted-foreground">
                          {format(new Date(doc.createdAt), 'MMM d')}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => handleDeleteDoc(doc.id)} data-testid={`btn-del-doc-${doc.id}`}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </TabsContent>

          <TabsContent value="analytics" className="mt-6">
            <AnalyticsDashboard />
          </TabsContent>
        </Tabs>

      </div>
    </div>
  );
}
