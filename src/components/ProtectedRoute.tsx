import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth, UserRole, isStudentProfileComplete } from '@/contexts/AuthContext';

interface ProtectedRouteProps {
  children: React.ReactNode;
  roles?: UserRole[];
  allowIncompleteProfile?: boolean;
}

export const ProtectedRoute = ({
  children,
  roles,
  allowIncompleteProfile = false,
}: ProtectedRouteProps) => {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background text-muted-foreground gap-3">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
        <p className="text-xs font-medium">Verifying institutional session...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (roles && !roles.includes(user.role)) {
    const redirectPath =
      user.role === 'student' ? '/student' : user.role === 'teacher' ? '/teacher' : '/admin';
    return <Navigate to={redirectPath} replace />;
  }

  if (user.role === 'student') {
    const isComplete = isStudentProfileComplete(user);
    if (!isComplete && !allowIncompleteProfile) {
      return <Navigate to="/student/complete-profile" replace />;
    }
  }

  return <>{children}</>;
};
