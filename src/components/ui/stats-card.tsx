import React from "react";
import { LucideIcon, ArrowUpRight, ArrowDownRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatsCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  description?: string;
  trend?: number;
  trendLabel?: string;
  statusBadge?: React.ReactNode;
  className?: string;
}

export const StatsCard: React.FC<StatsCardProps> = ({
  title,
  value,
  icon: Icon,
  description,
  trend,
  trendLabel = "vs last month",
  statusBadge,
  className
}) => {
  return (
    <div
      className={cn(
        "relative overflow-hidden bg-gradient-to-br from-card via-card to-primary/[0.03] dark:to-primary/[0.07] text-card-foreground border border-border/80 rounded-xl p-5 shadow-subtle hover:shadow-soft hover:border-primary/30 hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between group",
        className
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {title}
        </span>
        <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary border border-primary/15 flex items-center justify-center group-hover:scale-105 group-hover:bg-primary/15 transition-all duration-200 shrink-0">
          <Icon className="h-4 w-4" />
        </div>
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-2">
        <div className="text-2xl font-bold tracking-tight font-heading tabular-nums text-foreground">
          {value}
        </div>
        {statusBadge}
      </div>

      {(description || trend !== undefined) && (
        <div className="mt-2.5 pt-2.5 border-t border-border/50 flex items-center justify-between text-xs text-muted-foreground">
          {description && <span className="truncate">{description}</span>}
          {trend !== undefined && (
            <div
              className={cn(
                "inline-flex items-center gap-0.5 font-medium shrink-0 ml-auto tabular-nums",
                trend > 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : trend < 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-muted-foreground"
              )}
            >
              {trend > 0 ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : trend < 0 ? (
                <ArrowDownRight className="w-3.5 h-3.5" />
              ) : (
                <Minus className="w-3.5 h-3.5" />
              )}
              <span>{Math.abs(trend)}%</span>
              <span className="text-muted-foreground font-normal ml-0.5">{trendLabel}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};