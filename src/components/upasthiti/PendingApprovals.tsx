import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Check, X, Clock, AlertCircle, RefreshCw } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { apiGet, apiPatch, getErrorMessage } from '@/lib/api';

interface PendingRequestItem {
  id: string;
  kind: 'leave' | 'correction';
  studentName: string;
  rollNo: string;
  requestType: string;
  details: string;
  submittedAt: string;
}

export const PendingApprovals = () => {
  const [requests, setRequests] = useState<PendingRequestItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const loadPending = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setApiError(null);
    try {
      const [leaveRes, corrRes] = await Promise.all([
        apiGet<{
          requests?: Array<{
            id: string;
            studentName: string;
            rollNumber?: string;
            type?: string;
            daysCount: number;
            startDate: string;
            endDate: string;
            reason: string;
            status: string;
            submittedAt: number;
          }>;
        }>('/leave-requests', { signal }),
        apiGet<{
          corrections?: Array<{
            id: string;
            studentName: string;
            rollNumber?: string;
            subject: string;
            sessionDate: string;
            reason: string;
            status: string;
            submittedAt: number;
          }>;
        }>('/attendance-corrections', { signal }),
      ]);

      const pendingLeaves: PendingRequestItem[] = (leaveRes.requests || [])
        .filter((r) => r.status === 'Pending')
        .map((r) => ({
          id: r.id,
          kind: 'leave',
          studentName: r.studentName,
          rollNo: r.rollNumber || 'N/A',
          requestType: `${r.type || 'Personal'} Leave (${r.daysCount}d)`,
          details: `${r.startDate} to ${r.endDate} — ${r.reason}`,
          submittedAt: new Date(r.submittedAt).toLocaleDateString(),
        }));

      const pendingCorrs: PendingRequestItem[] = (corrRes.corrections || [])
        .filter((c) => c.status === 'Pending')
        .map((c) => ({
          id: c.id,
          kind: 'correction',
          studentName: c.studentName,
          rollNo: c.rollNumber || 'N/A',
          requestType: `Attendance Correction (${c.subject})`,
          details: `Date: ${c.sessionDate} — ${c.reason}`,
          submittedAt: new Date(c.submittedAt).toLocaleDateString(),
        }));

      setRequests([...pendingLeaves, ...pendingCorrs]);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setApiError(getErrorMessage(err, 'Failed to load pending student requests.'));
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadPending(controller.signal);
    return () => controller.abort();
  }, [loadPending]);

  const handleDecision = async (item: PendingRequestItem, status: 'Approved' | 'Rejected') => {
    setProcessingId(item.id);
    try {
      const endpoint =
        item.kind === 'leave'
          ? `/leave-requests/${item.id}`
          : `/attendance-corrections/${item.id}`;
      await apiPatch(endpoint, { status });
      setRequests((prev) => prev.filter((r) => r.id !== item.id));
      toast({
        title: `Request ${status}`,
        description: `${item.studentName}'s ${item.kind === 'leave' ? 'leave request' : 'attendance correction'} was ${status.toLowerCase()}.`,
        variant: status === 'Rejected' ? 'destructive' : 'default',
      });
    } catch (err) {
      toast({
        title: 'Action Failed',
        description: getErrorMessage(err, 'Could not update request status.'),
        variant: 'destructive',
      });
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="w-6 h-6 text-primary" />
          <h2 className="text-2xl font-bold text-foreground">Pending Approvals</h2>
          <Badge variant="secondary" className="ml-2">
            {requests.length} pending
          </Badge>
        </div>
        <Button size="sm" variant="outline" onClick={() => void loadPending()} disabled={isLoading}>
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {isLoading ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Loading pending approvals...
          </CardContent>
        </Card>
      ) : apiError ? (
        <Card>
          <CardContent className="py-10 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-destructive mx-auto" />
            <p className="text-sm text-destructive">{apiError}</p>
            <Button size="sm" variant="outline" onClick={() => void loadPending()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : requests.length === 0 ? (
        <Card>
          <CardContent className="flex items-center justify-center py-12">
            <div className="text-center">
              <Check className="w-12 h-12 text-emerald-500 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-foreground mb-2">All Caught Up!</h3>
              <p className="text-muted-foreground">No pending leave or attendance correction requests.</p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {requests.map((request) => (
            <Card key={`${request.kind}-${request.id}`} className="hover:shadow-md transition-shadow">
              <CardHeader className="pb-3">
                <CardTitle className="text-lg">{request.studentName}</CardTitle>
                <div className="space-y-1">
                  <div className="text-sm font-mono text-muted-foreground">
                    Roll No: {request.rollNo}
                  </div>
                  <Badge variant="outline" className="w-fit">
                    {request.requestType}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs text-muted-foreground">{request.details}</p>
                <div className="text-xs text-muted-foreground">Submitted: {request.submittedAt}</div>

                <div className="flex gap-2">
                  <Button
                    onClick={() => void handleDecision(request, 'Approved')}
                    disabled={processingId === request.id}
                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                    size="sm"
                  >
                    <Check className="w-4 h-4 mr-1" />
                    Approve
                  </Button>
                  <Button
                    onClick={() => void handleDecision(request, 'Rejected')}
                    disabled={processingId === request.id}
                    variant="destructive"
                    className="flex-1"
                    size="sm"
                  >
                    <X className="w-4 h-4 mr-1" />
                    Decline
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};
