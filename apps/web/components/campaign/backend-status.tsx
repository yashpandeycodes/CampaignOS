import { RotateCw } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import type { HealthStatus } from "@/lib/hooks/use-campaign-intake";
import type { HealthResponse } from "@/types/contracts";

export interface BackendStatusProps {
  status: HealthStatus;
  health: HealthResponse | null;
  errorMessage?: string | null;
  onRetry?: () => void;
}

function describeConnectedMode(health: HealthResponse): {
  label: string;
  isFullyLive: boolean;
  detail: string;
} {
  const isFullyLive =
    health.ml_mode === "live" &&
    health.llm_mode === "live" &&
    health.optimizer_mode === "ortools" &&
    health.creator_data_source === "real_dataset";

  const detail = `Schema v${health.schema_version} · ML: ${health.ml_mode} · LLM: ${health.llm_mode} · Optimizer: ${health.optimizer_mode} · Creators: ${health.creator_data_source}`;

  if (isFullyLive) {
    return {
      label: "Connected · Live",
      isFullyLive: true,
      detail,
    };
  }

  const parts: string[] = [];
  if (health.ml_mode === "mock" && health.llm_mode === "mock") {
    parts.push("Demo mode");
  } else if (health.ml_mode === "live" && health.llm_mode === "live") {
    parts.push("AI & Model live");
  } else {
    parts.push(`ML: ${health.ml_mode}`);
    parts.push(`LLM: ${health.llm_mode}`);
  }

  return {
    label: parts.join(" · "),
    isFullyLive: false,
    detail,
  };
}

export function BackendStatus({
  status,
  health,
  errorMessage,
  onRetry,
}: BackendStatusProps) {
  if (status === "checking") {
    return (
      <div className="flex items-center gap-2" aria-live="polite">
        <Badge variant="neutral" size="sm" dot>
          Checking connection…
        </Badge>
      </div>
    );
  }

  if (status === "available" && health) {
    const mode = describeConnectedMode(health);
    return (
      <div className="flex items-center gap-2" aria-live="polite">
        <Badge
          variant={mode.isFullyLive ? "positive" : "info"}
          size="sm"
          dot
          title={mode.detail}
        >
          {mode.isFullyLive ? (
            mode.label
          ) : (
            <>
              <span className="sm:hidden" aria-hidden="true">
                Connected
              </span>
              <span className="sr-only sm:not-sr-only">{`Connected · ${mode.label}`}</span>
            </>
          )}
        </Badge>
        <span className="sr-only">{mode.detail}</span>
      </div>
    );
  }

  if (status === "misconfigured") {
    return (
      <div className="flex items-center gap-2" aria-live="polite">
        <Badge
          variant="neutral"
          size="sm"
          dot
          title={errorMessage ?? "Backend URL is not configured."}
        >
          API not configured
        </Badge>
      </div>
    );
  }

  if (status === "unsupported_version") {
    return (
      <div className="flex items-center gap-1.5" aria-live="polite">
        <Badge
          variant="review"
          size="sm"
          dot
          title={errorMessage ?? "Schema version mismatch."}
        >
          Schema mismatch
        </Badge>
        {onRetry ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRetry}
            leadingIcon={<RotateCw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Retry
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5" aria-live="polite">
      <Badge
        variant="destructive"
        size="sm"
        dot
        title={errorMessage ?? "Backend unavailable."}
      >
        Backend offline
      </Badge>
      {onRetry ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRetry}
          leadingIcon={<RotateCw className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          Retry
        </Button>
      ) : null}
    </div>
  );
}
