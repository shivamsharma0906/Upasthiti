import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Shield, Database, Server, Terminal, RefreshCw, AlertCircle } from 'lucide-react';
import { apiGet, checkBackendHealth, getErrorMessage, HealthResponse } from '@/lib/api';

export const System = () => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadDiagnostics = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setApiError(null);
    try {
      const [h, ov] = await Promise.all([
        checkBackendHealth(signal),
        apiGet<{ counts?: Record<string, number> }>('/admin/overview', { signal }),
      ]);
      setHealth(h);
      setCounts(ov.counts || null);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setApiError(getErrorMessage(err, 'Failed to query backend diagnostics.'));
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadDiagnostics(controller.signal);
    return () => controller.abort();
  }, [loadDiagnostics]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-heading text-foreground tracking-tight">
            System Telemetry & Health Diagnostics
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Monitor backend API connectivity, storage engine status, and live record counts.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadDiagnostics()} disabled={isLoading} className="gap-2">
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh Diagnostics</span>
        </Button>
      </div>

      {apiError && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 flex items-center justify-between gap-3 text-xs text-destructive">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{apiError}</span>
          </div>
          <Button size="sm" variant="outline" onClick={() => void loadDiagnostics()}>
            Retry
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card className="p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">API Health</p>
            <h3 className="font-bold text-xl text-foreground mt-1">
              {isLoading ? '...' : health?.ok ? 'Healthy' : 'Unavailable'}
            </h3>
          </div>
          <Shield className="h-8 w-8 text-emerald-500/50" />
        </Card>
        <Card className="p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Storage Engine</p>
            <h3 className="font-bold text-lg text-foreground mt-2 uppercase">
              {isLoading ? '...' : health?.storage || 'Unknown'}
            </h3>
          </div>
          <Database className="h-8 w-8 text-primary/45" />
        </Card>
        <Card className="p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Active Sessions</p>
            <h3 className="font-bold text-2xl text-foreground mt-1">
              {isLoading ? '...' : counts?.activeSessions ?? 0}
            </h3>
          </div>
          <Server className="h-8 w-8 text-primary/45" />
        </Card>
        <Card className="p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Attendance Logs</p>
            <h3 className="font-bold text-2xl text-foreground mt-1">
              {isLoading ? '...' : counts?.attendanceRecords ?? 0}
            </h3>
          </div>
          <Terminal className="h-8 w-8 text-primary/45" />
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Environment & Storage Status</CardTitle>
          <CardDescription>Live configuration reported by API health endpoint</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-xs font-semibold">
          <div className="flex justify-between border-b border-border pb-2">
            <span className="text-muted-foreground">Frontend Stack</span>
            <span className="text-foreground">Vite + React + TypeScript</span>
          </div>
          <div className="flex justify-between border-b border-border pb-2">
            <span className="text-muted-foreground">Backend API Status</span>
            <Badge variant={health?.ok ? 'default' : 'destructive'}>
              {health?.ok ? 'Connected' : 'Disconnected'}
            </Badge>
          </div>
          <div className="flex justify-between border-b border-border pb-2">
            <span className="text-muted-foreground">PostgreSQL Connectivity</span>
            <span className="text-foreground font-mono">
              {health && typeof health.database === 'object' && health.database !== null
                ? health.database.connected
                  ? 'Connected'
                  : health.database.error || 'JSON Fallback Storage'
                : typeof health?.database === 'string'
                  ? health.database
                  : 'JSON Fallback Storage'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Last Checked</span>
            <span className="text-foreground font-mono">
              {health?.timestamp ? new Date(health.timestamp).toLocaleTimeString() : '--'}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
