import { useState } from "react";
import {
  useGetUsageOverTime,
  useGetTopUsers,
  useGetTopDocuments,
  useGetDocumentsByType,
  useGetAiPerformance,
  useGetRecentQuestions,
  type GetUsageOverTimeDays,
} from "@workspace/api-client-react";
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { MessageSquare, Clock, AlertTriangle, TrendingUp, History } from "lucide-react";

const COLORS = ["#2563eb", "#16a34a", "#ea580c", "#8b5cf6", "#d946ef", "#0891b2"];

function formatDate(dateStr: string) {
  const d = new Date(dateStr);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function formatTimeAgo(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

export default function AnalyticsDashboard() {
  const [days, setDays] = useState<GetUsageOverTimeDays>(30);

  const { data: usage, isLoading: loadingUsage } = useGetUsageOverTime({ days });
  const { data: topUsers, isLoading: loadingTopUsers } = useGetTopUsers({ days });
  const { data: topDocs, isLoading: loadingTopDocs } = useGetTopDocuments({ days });
  const { data: docsByType } = useGetDocumentsByType({ days });
  const { data: aiPerf, isLoading: loadingAi } = useGetAiPerformance({ days });
  const { data: recentQuestions, isLoading: loadingRecent } = useGetRecentQuestions();

  const totalQuestions = usage?.questionsPerDay?.reduce((s, d) => s + d.count, 0) ?? 0;
  const totalConvos = usage?.conversationsPerDay?.reduce((s, d) => s + d.count, 0) ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-semibold">Analytics Overview</h2>
        <Select value={String(days)} onValueChange={(v) => setDays(Number(v) as GetUsageOverTimeDays)}>
          <SelectTrigger className="w-[160px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">Last 7 days</SelectItem>
            <SelectItem value="30">Last 30 days</SelectItem>
            <SelectItem value="90">Last 90 days</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Questions</CardTitle>
            <MessageSquare className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalQuestions}</div>
            <p className="text-xs text-muted-foreground mt-1">in last {days} days</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Conversations</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalConvos}</div>
            <p className="text-xs text-muted-foreground mt-1">
              ~{(usage?.avgQuestionsPerConversation ?? 0).toFixed(1)} questions each
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Avg Response Time</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {loadingAi ? "..." : `${((aiPerf?.avgResponseTimeMs ?? 0) / 1000).toFixed(1)}s`}
            </div>
            <p className="text-xs text-muted-foreground mt-1">AI generation time</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">No Context Found</CardTitle>
            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{aiPerf?.noContextCount ?? 0}</div>
            <p className="text-xs text-muted-foreground mt-1">
              of {aiPerf?.totalQueries ?? 0} total queries
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Questions Over Time</CardTitle>
          </CardHeader>
          <CardContent>
            {loadingUsage ? (
              <div className="h-[250px] flex items-center justify-center text-muted-foreground">Loading...</div>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={usage?.questionsPerDay?.map(d => ({ ...d, date: formatDate(d.date) }))}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="date" className="text-xs" />
                  <YAxis allowDecimals={false} className="text-xs" />
                  <Tooltip />
                  <Line type="monotone" dataKey="count" stroke="#2563eb" strokeWidth={2} dot={false} name="Questions" />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Active Users Over Time</CardTitle>
          </CardHeader>
          <CardContent>
            {loadingUsage ? (
              <div className="h-[250px] flex items-center justify-center text-muted-foreground">Loading...</div>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={usage?.activeUsersPerDay?.map(d => ({ ...d, date: formatDate(d.date) }))}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="date" className="text-xs" />
                  <YAxis allowDecimals={false} className="text-xs" />
                  <Tooltip />
                  <Bar dataKey="count" fill="#16a34a" radius={[4, 4, 0, 0]} name="Active Users" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Conversations Created Over Time</CardTitle>
          </CardHeader>
          <CardContent>
            {loadingUsage ? (
              <div className="h-[250px] flex items-center justify-center text-muted-foreground">Loading...</div>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={usage?.conversationsPerDay?.map((d: { date: string; count: number }) => ({ ...d, date: formatDate(d.date) }))}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="date" className="text-xs" />
                  <YAxis allowDecimals={false} className="text-xs" />
                  <Tooltip />
                  <Bar dataKey="count" fill="#8b5cf6" radius={[4, 4, 0, 0]} name="Conversations" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Token Usage Over Time</CardTitle>
          </CardHeader>
          <CardContent>
            {loadingAi ? (
              <div className="h-[250px] flex items-center justify-center text-muted-foreground">Loading...</div>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={aiPerf?.tokensPerDay?.map(d => ({ ...d, date: formatDate(d.date) }))}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="date" className="text-xs" />
                  <YAxis className="text-xs" />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="promptTokens" stroke="#2563eb" strokeWidth={2} dot={false} name="Prompt" />
                  <Line type="monotone" dataKey="completionTokens" stroke="#16a34a" strokeWidth={2} dot={false} name="Completion" />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Documents by File Type</CardTitle>
          </CardHeader>
          <CardContent>
            {!docsByType?.length ? (
              <div className="h-[250px] flex items-center justify-center text-muted-foreground">No data</div>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie
                    data={docsByType.map(d => ({ name: d.fileType.toUpperCase(), value: d.count }))}
                    cx="50%" cy="50%" outerRadius={80} label={({ name, value }) => `${name} (${value})`}
                    dataKey="value"
                  >
                    {docsByType.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Top Active Users</CardTitle>
          </CardHeader>
          <CardContent>
            {loadingTopUsers ? (
              <div className="text-muted-foreground text-center py-4">Loading...</div>
            ) : !topUsers?.length ? (
              <div className="text-muted-foreground text-center py-4">No data for this period</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead className="text-right">Questions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {topUsers.map((u) => (
                    <TableRow key={u.userId}>
                      <TableCell>
                        <div className="font-medium">{u.firstName} {u.lastName}</div>
                        <div className="text-xs text-muted-foreground">{u.email}</div>
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge variant="secondary">{u.questionCount}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Most Referenced Documents</CardTitle>
          </CardHeader>
          <CardContent>
            {loadingTopDocs ? (
              <div className="text-muted-foreground text-center py-4">Loading...</div>
            ) : !topDocs?.length ? (
              <div className="text-muted-foreground text-center py-4">No data for this period</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Document</TableHead>
                    <TableHead className="text-right">References</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {topDocs.map((d) => (
                    <TableRow key={d.documentId}>
                      <TableCell>
                        <div className="font-medium truncate max-w-[250px]" title={d.title}>{d.title}</div>
                        {d.chapterNumber && (
                          <span className="text-xs text-muted-foreground">
                            Ch. {d.chapterNumber}{d.chapterTitle ? ` - ${d.chapterTitle}` : ""}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge variant="secondary">{d.referenceCount}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center gap-2">
          <History className="h-5 w-5 text-muted-foreground" />
          <CardTitle className="text-base">Last 10 Questions Asked</CardTitle>
        </CardHeader>
        <CardContent>
          {loadingRecent ? (
            <div className="text-muted-foreground text-center py-4">Loading...</div>
          ) : !recentQuestions?.length ? (
            <div className="text-muted-foreground text-center py-4">No questions yet</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[50%]">Question</TableHead>
                  <TableHead>Asked By</TableHead>
                  <TableHead className="text-right">When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentQuestions.map((q) => {
                  const date = new Date(q.createdAt);
                  const timeAgo = formatTimeAgo(date);
                  return (
                    <TableRow key={q.id}>
                      <TableCell>
                        <div className="font-medium line-clamp-2">{q.content}</div>
                        {q.conversationTitle && (
                          <div className="text-xs text-muted-foreground mt-0.5 truncate max-w-[300px]" title={q.conversationTitle}>
                            {q.conversationTitle}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">{q.firstName} {q.lastName}</div>
                        <div className="text-xs text-muted-foreground">{q.userEmail}</div>
                      </TableCell>
                      <TableCell className="text-right text-sm text-muted-foreground whitespace-nowrap">
                        {timeAgo}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
