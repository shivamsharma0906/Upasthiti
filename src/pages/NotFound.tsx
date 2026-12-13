import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.warn("404: Non-existent route accessed:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="text-center space-y-4 max-w-md">
        <h1 className="text-5xl font-bold font-heading text-foreground">404</h1>
        <p className="text-lg text-muted-foreground">
          The requested page <span className="font-mono text-foreground">{location.pathname}</span> could not be found.
        </p>
        <Button asChild>
          <Link to="/login">Return to Portal</Link>
        </Button>
      </div>
    </div>
  );
};

export default NotFound;
