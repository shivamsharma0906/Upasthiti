import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { UpasthitiSidebar } from '@/components/upasthiti/UpasthitiSidebar';
import { PendingApprovals } from '@/components/upasthiti/PendingApprovals';
import { Schedule } from '@/components/upasthiti/Schedule';
import { StudentList } from '@/components/upasthiti/StudentList';
import { AttendanceAlerts } from '@/components/upasthiti/AttendanceAlerts';
import { Button } from '@/components/ui/button';

export const UpasthitiDashboard = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const params = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const urlActive = params.get('active') || 'pending-approvals';
  const isModal = params.get('mode') === 'modal';

  const [activeSection, setActiveSection] = useState(urlActive);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    setActiveSection(urlActive);
  }, [urlActive]);

  const renderActiveSection = () => {
    switch (activeSection) {
      case 'pending-approvals':
      case 'notifications':
        return <PendingApprovals />;
      case 'schedule':
        return <Schedule />;
      case 'student-list':
        return <StudentList />;
      case 'attendance-alerts':
        return <AttendanceAlerts />;
      default:
        return <PendingApprovals />;
    }
  };

  if (isModal) {
    return (
      <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
        <div className="bg-background border border-border rounded-xl shadow-2xl w-full max-w-5xl max-h-[92vh] overflow-auto">
          <div className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b border-border px-4 py-3 flex items-center justify-between gap-2">
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-foreground">Upasthiti Operations</h1>
              <p className="text-xs sm:text-sm text-muted-foreground">Attendance & Student Request Management</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate('/teacher')}>
              Close
            </Button>
          </div>
          <div className="p-4">{renderActiveSection()}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-background">
      <div className="hidden md:block">
        <UpasthitiSidebar
          activeSection={activeSection}
          setActiveSection={setActiveSection}
          collapsed={sidebarCollapsed}
          setCollapsed={setSidebarCollapsed}
        />
      </div>

      <main
        className={`flex-1 min-w-0 transition-all duration-300 ${
          sidebarCollapsed ? 'md:ml-16' : 'md:ml-64'
        }`}
      >
        <div className="p-4 sm:p-6">
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Upasthiti</h1>
              <p className="text-sm text-muted-foreground">Attendance Management System</p>
            </div>
            <div className="flex md:hidden flex-wrap gap-1.5">
              {[
                { id: 'pending-approvals', label: 'Approvals' },
                { id: 'schedule', label: 'Schedule' },
                { id: 'student-list', label: 'Students' },
                { id: 'attendance-alerts', label: 'Alerts' },
              ].map((tab) => (
                <Button
                  key={tab.id}
                  size="sm"
                  variant={activeSection === tab.id ? 'default' : 'outline'}
                  onClick={() => setActiveSection(tab.id)}
                  className="text-xs h-8"
                >
                  {tab.label}
                </Button>
              ))}
            </div>
          </div>

          {renderActiveSection()}
        </div>
      </main>
    </div>
  );
};
