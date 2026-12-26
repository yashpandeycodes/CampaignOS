"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isApiConfigured } from "@/lib/env";
import { listCreators as defaultListCreators, type ListCreatorsFilters } from "@/lib/services/creator-service";
import { getHealth as defaultGetHealth } from "@/lib/services/health-service";
import {
  approvePlan as defaultApprovePlan,
  clarifyPlan as defaultClarifyPlan,
  createPlan as defaultCreatePlan,
  getPlan as defaultGetPlan,
  refinePlan as defaultRefinePlan,
} from "@/lib/services/plan-service";
import type { ApiError, ApiRequestOptions, ApiResult } from "@/types/api";
import {
  CONTRACT_SCHEMA_VERSION,
  type CampaignPlanRequest,
  type CampaignPlanResponse,
  type ClarificationAnswer,
  type CreatorListResponse,
  type CreatorProfile,
  type HealthResponse,
  type PlanApproveRequest,
  type PlanClarifyRequest,
  type PlanRefineRequest,
} from "@/types/contracts";

export type HealthStatus =
  | "checking"
  | "available"
  | "unavailable"
  | "misconfigured"
  | "unsupported_version";

export type IntakeUiStatus =
  | "idle"
  | "submitting_plan"
  | "needs_clarification"
  | "submitting_clarification"
  | "draft_ready"
  | "error";

export type DraftVerificationStatus = "idle" | "verifying" | "verified" | "error";

export interface IntakeServices {
  getHealth: (options?: Omit<ApiRequestOptions, "method" | "body">) => Promise<ApiResult<HealthResponse>>;
  listCreators: (
    filters?: ListCreatorsFilters,
    options?: Omit<ApiRequestOptions, "method" | "body">,
  ) => Promise<ApiResult<CreatorListResponse>>;
  createPlan: (
    payload: CampaignPlanRequest,
    options?: Omit<ApiRequestOptions, "method" | "body">,
  ) => Promise<ApiResult<CampaignPlanResponse>>;
  clarifyPlan: (
    planId: string,
    payload: PlanClarifyRequest,
    options?: Omit<ApiRequestOptions, "method" | "body">,
  ) => Promise<ApiResult<CampaignPlanResponse>>;
  getPlan: (
    planId: string,
    options?: Omit<ApiRequestOptions, "method" | "body">,
  ) => Promise<ApiResult<CampaignPlanResponse>>;
  refinePlan: (
    planId: string,
    payload: PlanRefineRequest,
    options?: Omit<ApiRequestOptions, "method" | "body">,
  ) => Promise<ApiResult<CampaignPlanResponse>>;
  approvePlan: (
    planId: string,
    payload?: PlanApproveRequest,
    options?: Omit<ApiRequestOptions, "method" | "body">,
  ) => Promise<ApiResult<CampaignPlanResponse>>;
  isConfigured: () => boolean;
}

const DEFAULT_SERVICES: IntakeServices = {
  getHealth: (options) => defaultGetHealth(options),
  listCreators: (filters, options) => defaultListCreators(filters, options),
  createPlan: (payload, options) => defaultCreatePlan(payload, options),
  clarifyPlan: (planId, payload, options) => defaultClarifyPlan(planId, payload, options),
  getPlan: (planId, options) => defaultGetPlan(planId, options),
  refinePlan: (planId, payload, options) => defaultRefinePlan(planId, payload, options),
  approvePlan: (planId, payload, options) => defaultApprovePlan(planId, payload, options),
  isConfigured: () => isApiConfigured(),
};

export interface StagedCreatorConstraints {
  pinnedIds: string[];
  excludedIds: string[];
}

export interface RefinementActivityItem {
  id: string;
  sourcePlanId: string;
  resultPlanId: string | null;
  instructionText: string;
  stagedConstraints: StagedCreatorConstraints;
  status: "applied" | "needs_clarification" | "error";
  headline?: string;
  detailMessage?: string;
  requestId?: string;
  llmProvider?: string;
  llmIsMock?: boolean;
  createdAt: string;
}

export interface RefinementErrorState {
  message: string;
  requestId?: string;
}

export interface ApprovalErrorState {
  message: string;
  requestId?: string;
  isUncertain?: boolean;
}

export interface IntakeErrorState {
  origin: "brief" | "clarification";
  message: string;
  requestId?: string;
}

export interface UseCampaignIntakeOptions {
  initialBrief?: string;
  initialPlan?: CampaignPlanResponse | null;
  integrationAvailableOverride?: boolean;
  services?: Partial<IntakeServices>;
}

const SAFE_DIAGNOSTIC_TOKEN_RE = /^[a-zA-Z0-9_.:/\-\s[\]]{1,64}$/;
const SAFE_FIELD_NAME_RE = /^[a-zA-Z0-9_.\[\]-]{1,48}$/;
const UNSAFE_DIAGNOSTIC_PATTERNS =
  /(https?:\/\/|[a-z0-9-]+\.[a-z]{2,}\/|traceback|stack\b|bearer\b|aiza|api[_-]?key|secret|token=|\n|\r)/i;

function readSafeToken(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    UNSAFE_DIAGNOSTIC_PATTERNS.test(trimmed) ||
    !SAFE_DIAGNOSTIC_TOKEN_RE.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

function formatTimeoutDuration(message: string): string | null {
  const match = message.match(/(\d+)\s*ms\b/i);
  if (!match) {
    return null;
  }
  const ms = Number(match[1]);
  if (!Number.isFinite(ms) || ms <= 0) {
    return null;
  }
  return ms >= 1_000 ? `${Math.round(ms / 1_000)}s` : `${ms}ms`;
}

function extractSafeErrorDiagnostics(details: unknown): {
  invalidFields: string[];
  validationFields: string[];
  errorReason: string | null;
  errorType: string | null;
  providerLabel: string | null;
} {
  const invalidFields: string[] = [];
  const validationFields: string[] = [];
  let errorReason: string | null = null;
  let errorType: string | null = null;
  let providerLabel: string | null = null;

  if (!Array.isArray(details)) {
    return { invalidFields, validationFields, errorReason, errorType, providerLabel };
  }

  for (const item of details) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const record = item as Record<string, unknown>;

    if (Array.isArray(record.invalid_fields)) {
      for (const rawField of record.invalid_fields) {
        if (
          typeof rawField === "string" &&
          SAFE_FIELD_NAME_RE.test(rawField.trim()) &&
          !invalidFields.includes(rawField.trim()) &&
          invalidFields.length < 4
        ) {
          invalidFields.push(rawField.trim());
        }
      }
    }

    if (typeof record.field === "string") {
      const normalizedField = record.field.trim().replace(/^body\./, "");
      if (
        SAFE_FIELD_NAME_RE.test(normalizedField) &&
        !validationFields.includes(normalizedField) &&
        validationFields.length < 3
      ) {
        validationFields.push(normalizedField);
      }
    }

    if (!errorReason) {
      errorReason = readSafeToken(record.error);
    }
    if (!errorType) {
      errorType = readSafeToken(record.error_type);
    }
    if (!providerLabel) {
      const provider = readSafeToken(record.provider);
      const model = readSafeToken(record.model);
      if (provider && model) {
        providerLabel = `${provider}:${model}`;
      } else if (provider) {
        providerLabel = provider;
      }
    }
  }

  return { invalidFields, validationFields, errorReason, errorType, providerLabel };
}

export function formatApiErrorForUser(error: ApiError): { message: string; requestId?: string } {
  const requestId = error.requestId;

  if (error.code === "HTTP_ERROR") {
    const diag = extractSafeErrorDiagnostics(error.details);

    switch (error.backendCode) {
      case "VALIDATION_ERROR":
        return {
          message:
            diag.validationFields.length > 0
              ? `Request validation failed (${diag.validationFields.join(", ")}). Check your brief or answers and try again.`
              : "Request validation failed. Check your brief or answers and try again.",
          requestId,
        };
      case "NOT_FOUND":
        return {
          message: "Plan was not found. It may have expired — please start a new brief.",
          requestId,
        };
      case "INFEASIBLE_BUDGET":
        return {
          message:
            "The budget or constraints cannot fund a valid creator allocation. Try increasing the budget or relaxing constraints.",
          requestId,
        };
      case "INVALID_STATE":
        return {
          message:
            "This action is not allowed for the plan's current status. Please start a fresh brief.",
          requestId,
        };
      case "UPSTREAM_UNAVAILABLE": {
        if (diag.invalidFields.length > 0) {
          return {
            message: `A planning model or upstream service returned invalid structured fields (${diag.invalidFields.join(", ")}). Please try rephrasing or retrying.`,
            requestId,
          };
        }
        if (
          diag.errorReason === "timeout" ||
          diag.errorType === "TimeoutError" ||
          /timed out/i.test(error.message)
        ) {
          return {
            message: `A planning model or upstream service timed out before responding${
              diag.providerLabel ? ` (${diag.providerLabel})` : ""
            }. Please retry.`,
            requestId,
          };
        }
        const safeTag = [diag.providerLabel, diag.errorType].filter(Boolean).join(" · ");
        return {
          message: safeTag
            ? `A planning model or upstream service is temporarily unavailable (${safeTag}). Please retry.`
            : "A planning model or upstream service is temporarily unavailable. Please retry.",
          requestId,
        };
      }
      case "INTERNAL_ERROR":
        return {
          message: "An unexpected server error occurred while building the plan. Please retry.",
          requestId,
        };
      default:
        return {
          message: `The server returned an unexpected error (HTTP ${error.status ?? "unknown"}). Please retry.`,
          requestId,
        };
    }
  }

  switch (error.code) {
    case "CONFIG_MISSING":
      return {
        message: "Backend URL is not configured (NEXT_PUBLIC_API_BASE_URL is unset).",
      };
    case "UNSUPPORTED_SCHEMA_VERSION":
      return {
        message: `Backend schema version is incompatible with frontend contract v${CONTRACT_SCHEMA_VERSION}.`,
      };
    case "SCHEMA_VALIDATION_ERROR":
      return {
        message: "The backend response did not match the v1.0.0 contract schema.",
      };
    case "NETWORK_ERROR":
      return {
        message: "Unable to reach the CampaignOS backend. Check that the API server is running.",
      };
    case "TIMEOUT": {
      const durationLabel = formatTimeoutDuration(error.message);
      return {
        message: `The request timed out in the browser${
          durationLabel ? ` after ${durationLabel}` : ""
        } before the backend responded. Server processing may still complete — your text and prior draft were kept unchanged.`,
      };
    }
    case "PARSE_ERROR":
      return {
        message: "The backend returned an unreadable JSON response.",
      };
    case "ABORTED":
      return {
        message:
          "Request cancelled in the browser. Backend processing may still complete on the server; your text and prior plan were kept unchanged.",
      };
    default:
      return {
        message: error.message || "An unexpected error occurred.",
        requestId: error.requestId,
      };
  }
}

function isUncertainTransportError(error: ApiError): boolean {
  if (
    error.code === "TIMEOUT" ||
    error.code === "NETWORK_ERROR" ||
    error.code === "PARSE_ERROR" ||
    error.code === "SCHEMA_VALIDATION_ERROR"
  ) {
    return true;
  }
  if (
    error.code === "HTTP_ERROR" &&
    error.status !== undefined &&
    error.status !== null &&
    error.status >= 500
  ) {
    return true;
  }
  return false;
}

function buildClarifyPayload(
  plan: CampaignPlanResponse,
  answersById: Record<string, string>,
): PlanClarifyRequest {
  const answers: ClarificationAnswer[] = [];
  let goalText: string | undefined;
  let budgetInr: number | undefined;

  for (const question of plan.clarifying_questions) {
    const trimmed = (answersById[question.question_id] ?? "").trim();
    if (!trimmed) {
      continue;
    }

    answers.push({
      question_id: question.question_id,
      answer: trimmed,
    });

    if (question.field_target === "goal_text") {
      goalText = trimmed;
    } else if (question.field_target === "budget_inr") {
      const normalizedDigits = trimmed.replace(/,/g, "");
      if (/^\d+$/.test(normalizedDigits)) {
        const parsed = Number(normalizedDigits);
        if (Number.isSafeInteger(parsed) && parsed > 0) {
          budgetInr = parsed;
        }
      }
    }
  }

  const payload: PlanClarifyRequest = { answers };
  if (goalText !== undefined) {
    payload.goal_text = goalText;
  }
  if (budgetInr !== undefined) {
    payload.budget_inr = budgetInr;
  }
  return payload;
}

function buildRefinePayload(
  instruction: string,
  staged: StagedCreatorConstraints,
): PlanRefineRequest {
  const trimmed = instruction.trim();
  const hasStaged = staged.pinnedIds.length > 0 || staged.excludedIds.length > 0;

  if (!hasStaged) {
    return { instruction_text: trimmed };
  }

  let effectiveInstruction = trimmed;
  if (effectiveInstruction.length === 0) {
    const parts: string[] = [];
    if (staged.excludedIds.length > 0) {
      parts.push(`Exclude ${staged.excludedIds.join(", ")}`);
    }
    if (staged.pinnedIds.length > 0) {
      parts.push(`Keep ${staged.pinnedIds.join(", ")}`);
    }
    effectiveInstruction = parts.join("; ");
  }

  return {
    instruction_text: effectiveInstruction,
    parsed_overrides: {
      excluded_creator_ids: [...staged.excludedIds],
      pinned_creator_ids: [...staged.pinnedIds],
    },
  };
}

const EMPTY_STAGED_CONSTRAINTS: StagedCreatorConstraints = {
  pinnedIds: [],
  excludedIds: [],
};

export function useCampaignIntake(options: UseCampaignIntakeOptions = {}) {
  const resolvedServices: IntakeServices = {
    ...DEFAULT_SERVICES,
    ...options.services,
  };
  const servicesRef = useRef(resolvedServices);
  useEffect(() => {
    servicesRef.current = {
      ...DEFAULT_SERVICES,
      ...options.services,
    };
  });

  const [healthStatus, setHealthStatus] = useState<HealthStatus>(() => {
    if (options.integrationAvailableOverride === false) {
      return "misconfigured";
    }
    return resolvedServices.isConfigured() ? "checking" : "misconfigured";
  });
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [uiStatus, setUiStatus] = useState<IntakeUiStatus>(() => {
    if (options.initialPlan?.status === "needs_clarification") {
      return "needs_clarification";
    }
    if (options.initialPlan?.status === "draft" || options.initialPlan?.status === "approved") {
      return "draft_ready";
    }
    return "idle";
  });
  const [brief, setBrief] = useState(options.initialBrief ?? "");
  const [selectedExampleId, setSelectedExampleId] = useState<string | null>(null);
  const [plan, setPlan] = useState<CampaignPlanResponse | null>(options.initialPlan ?? null);
  const [revisions, setRevisions] = useState<CampaignPlanResponse[]>(() =>
    options.initialPlan &&
    (options.initialPlan.status === "draft" || options.initialPlan.status === "approved")
      ? [options.initialPlan]
      : [],
  );
  const [activeRevisionIndex, setActiveRevisionIndex] = useState<number>(0);

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [briefValidationError, setBriefValidationError] = useState<string | null>(null);
  const [answerValidationErrors, setAnswerValidationErrors] = useState<Record<string, string>>({});
  const [errorState, setErrorState] = useState<IntakeErrorState | null>(null);

  // Phase 7 refinement state (kept scoped to active workspace session)
  const [refinementInstruction, setRefinementInstruction] = useState("");
  const [stagedConstraints, setStagedConstraints] = useState<StagedCreatorConstraints>(
    EMPTY_STAGED_CONSTRAINTS,
  );
  const [refinementValidationError, setRefinementValidationError] = useState<string | null>(null);
  const [isRefining, setIsRefining] = useState(false);
  const [refinementError, setRefinementError] = useState<RefinementErrorState | null>(null);
  const [refinementClarification, setRefinementClarification] =
    useState<CampaignPlanResponse | null>(null);
  const [refinementClarifyAnswers, setRefinementClarifyAnswers] = useState<Record<string, string>>(
    {},
  );
  const [refinementClarifyValidationErrors, setRefinementClarifyValidationErrors] = useState<
    Record<string, string>
  >({});
  const [isSubmittingRefinementClarification, setIsSubmittingRefinementClarification] =
    useState(false);
  const [refinementClarifyError, setRefinementClarifyError] =
    useState<RefinementErrorState | null>(null);
  const [refinementActivities, setRefinementActivities] = useState<RefinementActivityItem[]>([]);

  // Phase 8 comparison & approval state
  const [intermediateParentMap, setIntermediateParentMap] = useState<Record<string, string>>({});
  const [compareMode, setCompareMode] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [isCheckingApprovalStatus, setIsCheckingApprovalStatus] = useState(false);
  const [approvalError, setApprovalError] = useState<ApprovalErrorState | null>(null);

  const [verifyStatus, setVerifyStatus] = useState<DraftVerificationStatus>("idle");
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [workspaceView, setWorkspaceView] = useState<"brief" | "plan" | "evaluation">(() =>
    options.initialPlan?.status === "draft" || options.initialPlan?.status === "approved"
      ? "plan"
      : "brief",
  );
  const [preEvaluationView, setPreEvaluationView] = useState<"brief" | "plan">(() =>
    options.initialPlan?.status === "draft" || options.initialPlan?.status === "approved"
      ? "plan"
      : "brief",
  );
  const [creatorsById, setCreatorsById] = useState<Record<string, CreatorProfile>>({});

  const revisionsRef = useRef<CampaignPlanResponse[]>(revisions);

  useEffect(() => {
    revisionsRef.current = revisions;
  }, [revisions]);

  const healthSeqRef = useRef(0);
  const healthAbortRef = useRef<AbortController | null>(null);

  const planSeqRef = useRef(0);
  const planAbortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);

  const refineSeqRef = useRef(0);
  const refineAbortRef = useRef<AbortController | null>(null);
  const refineInFlightRef = useRef(false);

  const approveSeqRef = useRef(0);
  const approveAbortRef = useRef<AbortController | null>(null);
  const approveInFlightRef = useRef(false);

  const verifySeqRef = useRef(0);
  const verifyAbortRef = useRef<AbortController | null>(null);
  const continuedCampaignIdRef = useRef<string | null>(null);

  const creatorsAbortRef = useRef<AbortController | null>(null);
  const creatorsLoadedRef = useRef(false);

  const fetchHealthOutcome = useCallback(
    async (
      controller: AbortController,
      seq: number,
    ): Promise<{
      ignored?: boolean;
      status?: HealthStatus;
      health?: HealthResponse | null;
      error?: string | null;
    }> => {
      try {
        const result = await servicesRef.current.getHealth({ signal: controller.signal });
        if (seq !== healthSeqRef.current || controller.signal.aborted) {
          return { ignored: true };
        }

        if (!result.ok) {
          if (result.error.code === "ABORTED") {
            return { ignored: true };
          }
          const formatted = formatApiErrorForUser(result.error);
          const nextStatus: HealthStatus =
            result.error.code === "CONFIG_MISSING"
              ? "misconfigured"
              : result.error.code === "UNSUPPORTED_SCHEMA_VERSION"
                ? "unsupported_version"
                : "unavailable";
          return {
            status: nextStatus,
            health: null,
            error: formatted.message,
          };
        }

        return {
          status: "available",
          health: result.data,
          error: null,
        };
      } catch {
        if (seq !== healthSeqRef.current || controller.signal.aborted) {
          return { ignored: true };
        }
        return {
          status: "unavailable",
          health: null,
          error:
            "Unable to reach the CampaignOS backend. Check that the API server is running.",
        };
      }
    },
    [],
  );

  const checkHealth = useCallback(async () => {
    if (options.integrationAvailableOverride === false) {
      setHealthStatus("misconfigured");
      setHealth(null);
      setHealthError("Backend API integration is disabled.");
      return;
    }

    if (!servicesRef.current.isConfigured()) {
      setHealthStatus("misconfigured");
      setHealth(null);
      setHealthError("Backend URL is not configured (NEXT_PUBLIC_API_BASE_URL is unset).");
      return;
    }

    healthAbortRef.current?.abort();
    const controller = new AbortController();
    healthAbortRef.current = controller;
    const seq = ++healthSeqRef.current;

    setHealthStatus("checking");
    setHealthError(null);

    const outcome = await fetchHealthOutcome(controller, seq);
    if (outcome.ignored || !outcome.status) {
      return;
    }
    setHealth(outcome.health ?? null);
    setHealthStatus(outcome.status);
    setHealthError(outcome.error ?? null);
  }, [fetchHealthOutcome, options.integrationAvailableOverride]);

  const loadCreatorProfiles = useCallback(async () => {
    if (
      creatorsLoadedRef.current ||
      options.integrationAvailableOverride === false ||
      !servicesRef.current.isConfigured()
    ) {
      return;
    }

    creatorsAbortRef.current?.abort();
    const controller = new AbortController();
    creatorsAbortRef.current = controller;

    try {
      const result = await servicesRef.current.listCreators(undefined, {
        signal: controller.signal,
      });
      if (controller.signal.aborted || !result.ok) {
        return;
      }
      const nextMap: Record<string, CreatorProfile> = {};
      for (const creator of result.data.creators) {
        nextMap[creator.creator_id] = creator;
      }
      creatorsLoadedRef.current = true;
      setCreatorsById(nextMap);
    } catch {
      // Non-blocking optional catalog enrichment; workspace degrades cleanly without it.
    }
  }, [options.integrationAvailableOverride]);

  useEffect(() => {
    if (options.integrationAvailableOverride === false || !servicesRef.current.isConfigured()) {
      return;
    }

    const controller = new AbortController();
    healthAbortRef.current = controller;
    const seq = ++healthSeqRef.current;

    void fetchHealthOutcome(controller, seq).then((outcome) => {
      if (outcome.ignored || !outcome.status) {
        return;
      }
      setHealth(outcome.health ?? null);
      setHealthStatus(outcome.status);
      setHealthError(outcome.error ?? null);
      if (
        outcome.status === "available" &&
        (options.initialPlan?.status === "draft" || options.initialPlan?.status === "approved")
      ) {
        void loadCreatorProfiles();
      }
    });

    return () => {
      healthSeqRef.current += 1;
      planSeqRef.current += 1;
      refineSeqRef.current += 1;
      approveSeqRef.current += 1;
      verifySeqRef.current += 1;
      healthAbortRef.current?.abort();
      planAbortRef.current?.abort();
      refineAbortRef.current?.abort();
      approveAbortRef.current?.abort();
      verifyAbortRef.current?.abort();
      creatorsAbortRef.current?.abort();
      inFlightRef.current = false;
      refineInFlightRef.current = false;
      approveInFlightRef.current = false;
    };
  }, [
    fetchHealthOutcome,
    loadCreatorProfiles,
    options.initialPlan?.status,
    options.integrationAvailableOverride,
  ]);

  const updateBrief = useCallback((nextValue: string) => {
    setBrief(nextValue);
    setBriefValidationError(null);
    setSelectedExampleId(null);
    setErrorState((prev) => (prev?.origin === "brief" ? null : prev));
  }, []);

  const selectExample = useCallback((id: string, prompt: string) => {
    setBrief(prompt);
    setSelectedExampleId(id);
    setBriefValidationError(null);
    setErrorState((prev) => (prev?.origin === "brief" ? null : prev));
  }, []);

  const clearBrief = useCallback(() => {
    setBrief("");
    setSelectedExampleId(null);
    setBriefValidationError(null);
    setErrorState((prev) => (prev?.origin === "brief" ? null : prev));
  }, []);

  const updateAnswer = useCallback((questionId: string, nextValue: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: nextValue }));
    setAnswerValidationErrors((prev) => {
      if (!(questionId in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
    setErrorState((prev) => (prev?.origin === "clarification" ? null : prev));
  }, []);

  const applyPlanResponse = useCallback(
    (responsePlan: CampaignPlanResponse, origin: "brief" | "clarification") => {
      if (responsePlan.status === "needs_clarification") {
        if (responsePlan.clarifying_questions.length === 0) {
          setErrorState({
            origin,
            message:
              "The backend requested clarification without providing any questions. Please try again.",
          });
          setUiStatus("error");
          return;
        }
        setPlan(responsePlan);
        setRevisions([]);
        setActiveRevisionIndex(0);
        setAnswers({});
        setAnswerValidationErrors({});
        setErrorState(null);
        setWorkspaceView("brief");
        setUiStatus("needs_clarification");
        return;
      }

      setPlan(responsePlan);
      setRevisions([responsePlan]);
      revisionsRef.current = [responsePlan];
      setActiveRevisionIndex(0);
      setIntermediateParentMap({});
      setCompareMode(false);
      setIsApproving(false);
      setIsCheckingApprovalStatus(false);
      setApprovalError(null);
      setRefinementInstruction("");
      setStagedConstraints(EMPTY_STAGED_CONSTRAINTS);
      setRefinementValidationError(null);
      setRefinementError(null);
      setRefinementClarification(null);
      setRefinementClarifyAnswers({});
      setRefinementClarifyValidationErrors({});
      setRefinementClarifyError(null);
      setRefinementActivities([]);
      setAnswers({});
      setAnswerValidationErrors({});
      setErrorState(null);
      setVerifyStatus("idle");
      setVerifyError(null);
      setWorkspaceView("plan");
      setUiStatus("draft_ready");
      void loadCreatorProfiles();
    },
    [loadCreatorProfiles],
  );

  const submitBrief = useCallback(async () => {
    if (inFlightRef.current) {
      return;
    }

    const trimmed = brief.trim();
    if (trimmed.length === 0) {
      setBriefValidationError("Please describe your campaign goal before generating a plan.");
      return;
    }

    if (healthStatus !== "available") {
      return;
    }

    inFlightRef.current = true;
    planAbortRef.current?.abort();
    const controller = new AbortController();
    planAbortRef.current = controller;
    const seq = ++planSeqRef.current;

    setUiStatus("submitting_plan");
    setBriefValidationError(null);
    setErrorState(null);

    try {
      const result = await servicesRef.current.createPlan(
        continuedCampaignIdRef.current
          ? { goal_text: trimmed, campaign_id: continuedCampaignIdRef.current }
          : { goal_text: trimmed },
        { signal: controller.signal },
      );
      continuedCampaignIdRef.current = null;

      if (seq !== planSeqRef.current || controller.signal.aborted) {
        return;
      }

      if (!result.ok) {
        if (result.error.code === "ABORTED") {
          const formatted = formatApiErrorForUser(result.error);
          setErrorState({ origin: "brief", message: formatted.message });
          setUiStatus("error");
          return;
        }
        const formatted = formatApiErrorForUser(result.error);
        setErrorState({
          origin: "brief",
          message: formatted.message,
          requestId: formatted.requestId,
        });
        setUiStatus("error");
        return;
      }

      applyPlanResponse(result.data, "brief");
    } catch {
      if (seq !== planSeqRef.current || controller.signal.aborted) {
        return;
      }
      setErrorState({
        origin: "brief",
        message: "Unable to submit your campaign brief right now. Please retry.",
      });
      setUiStatus("error");
    } finally {
      if (seq === planSeqRef.current) {
        inFlightRef.current = false;
      }
    }
  }, [applyPlanResponse, brief, healthStatus]);

  const submitClarification = useCallback(async (): Promise<string | null> => {
    if (inFlightRef.current || !plan) {
      return null;
    }

    const missingErrors: Record<string, string> = {};
    let firstInvalidQuestionId: string | null = null;
    for (const q of plan.clarifying_questions) {
      const val = (answers[q.question_id] ?? "").trim();
      if (val.length === 0) {
        missingErrors[q.question_id] = "Please provide an answer before continuing.";
        if (firstInvalidQuestionId === null) {
          firstInvalidQuestionId = q.question_id;
        }
      }
    }

    if (firstInvalidQuestionId !== null) {
      setAnswerValidationErrors(missingErrors);
      return firstInvalidQuestionId;
    }

    if (healthStatus !== "available") {
      return null;
    }

    const payload = buildClarifyPayload(plan, answers);

    inFlightRef.current = true;
    planAbortRef.current?.abort();
    const controller = new AbortController();
    planAbortRef.current = controller;
    const seq = ++planSeqRef.current;

    setUiStatus("submitting_clarification");
    setAnswerValidationErrors({});
    setErrorState(null);

    try {
      const result = await servicesRef.current.clarifyPlan(plan.plan_id, payload, {
        signal: controller.signal,
      });

      if (seq !== planSeqRef.current || controller.signal.aborted) {
        return null;
      }

      if (!result.ok) {
        if (result.error.code === "ABORTED") {
          const formatted = formatApiErrorForUser(result.error);
          setErrorState({ origin: "clarification", message: formatted.message });
          setUiStatus("needs_clarification");
          return null;
        }
        const formatted = formatApiErrorForUser(result.error);
        setErrorState({
          origin: "clarification",
          message: formatted.message,
          requestId: formatted.requestId,
        });
        setUiStatus("error");
        return null;
      }

      if (payload.goal_text) {
        setBrief(payload.goal_text);
      }
      applyPlanResponse(result.data, "clarification");
      return null;
    } catch {
      if (seq !== planSeqRef.current || controller.signal.aborted) {
        return null;
      }
      setErrorState({
        origin: "clarification",
        message: "Unable to submit your clarification right now. Please retry.",
      });
      setUiStatus("error");
      return null;
    } finally {
      if (seq === planSeqRef.current) {
        inFlightRef.current = false;
      }
    }
  }, [answers, applyPlanResponse, healthStatus, plan]);

  const verifySavedPlan = useCallback(async () => {
    if (!plan || verifyStatus === "verifying") {
      return;
    }

    verifyAbortRef.current?.abort();
    const controller = new AbortController();
    verifyAbortRef.current = controller;
    const seq = ++verifySeqRef.current;

    setVerifyStatus("verifying");
    setVerifyError(null);

    try {
      const targetPlan = revisions[activeRevisionIndex] ?? plan;
      if (!targetPlan) {
        return;
      }
      const result = await servicesRef.current.getPlan(targetPlan.plan_id, {
        signal: controller.signal,
      });

      if (seq !== verifySeqRef.current || controller.signal.aborted) {
        return;
      }

      if (!result.ok) {
        if (result.error.code === "ABORTED") {
          setVerifyStatus("idle");
          return;
        }
        const formatted = formatApiErrorForUser(result.error);
        setVerifyStatus("error");
        setVerifyError(
          formatted.requestId
            ? `${formatted.message} (Request ID: ${formatted.requestId})`
            : formatted.message,
        );
        return;
      }

      setRevisions((prev) =>
        prev.map((rev) => (rev.plan_id === result.data.plan_id ? result.data : rev)),
      );
      setPlan((prev) => (prev?.plan_id === result.data.plan_id ? result.data : prev));
      setVerifyStatus("verified");
      setVerifyError(null);
    } catch {
      if (seq !== verifySeqRef.current || controller.signal.aborted) {
        return;
      }
      setVerifyStatus("error");
      setVerifyError("Unable to retrieve the saved plan right now.");
    }
  }, [activeRevisionIndex, plan, revisions, verifyStatus]);

  // --- Phase 7 Refinement Controls ---

  const updateRefinementInstruction = useCallback((nextValue: string) => {
    setRefinementInstruction(nextValue);
    setRefinementValidationError(null);
    setRefinementError(null);
  }, []);

  const populateRefinementSuggestion = useCallback((suggestion: string) => {
    setRefinementInstruction(suggestion);
    setRefinementValidationError(null);
    setRefinementError(null);
  }, []);

  const togglePinCreator = useCallback((creatorId: string) => {
    setRefinementValidationError(null);
    setRefinementError(null);
    setStagedConstraints((prev) => {
      const alreadyPinned = prev.pinnedIds.includes(creatorId);
      return {
        pinnedIds: alreadyPinned
          ? prev.pinnedIds.filter((id) => id !== creatorId)
          : [...prev.pinnedIds, creatorId],
        excludedIds: prev.excludedIds.filter((id) => id !== creatorId),
      };
    });
  }, []);

  const toggleExcludeCreator = useCallback((creatorId: string) => {
    setRefinementValidationError(null);
    setRefinementError(null);
    setStagedConstraints((prev) => {
      const alreadyExcluded = prev.excludedIds.includes(creatorId);
      return {
        pinnedIds: prev.pinnedIds.filter((id) => id !== creatorId),
        excludedIds: alreadyExcluded
          ? prev.excludedIds.filter((id) => id !== creatorId)
          : [...prev.excludedIds, creatorId],
      };
    });
  }, []);

  const clearStagedConstraints = useCallback(() => {
    setStagedConstraints(EMPTY_STAGED_CONSTRAINTS);
    setRefinementValidationError(null);
    setRefinementError(null);
  }, []);

  const selectRevisionIndex = useCallback(
    (index: number) => {
      if (index < 0 || index >= revisions.length) {
        return;
      }
      verifySeqRef.current += 1;
      verifyAbortRef.current?.abort();
      setCompareMode(false);
      setActiveRevisionIndex(index);
      setVerifyStatus("idle");
      setVerifyError(null);
      setApprovalError(null);
    },
    [revisions.length],
  );

  const toggleCompareMode = useCallback(() => {
    setCompareMode((prev) => !prev);
  }, []);

  const clearApprovalError = useCallback(() => {
    setApprovalError(null);
  }, []);

  const dismissRefinementClarification = useCallback(() => {
    setRefinementClarification(null);
    setRefinementClarifyAnswers({});
    setRefinementClarifyValidationErrors({});
    setRefinementClarifyError(null);
  }, []);

  const updateRefinementClarifyAnswer = useCallback((questionId: string, nextValue: string) => {
    setRefinementClarifyAnswers((prev) => ({ ...prev, [questionId]: nextValue }));
    setRefinementClarifyValidationErrors((prev) => {
      if (!(questionId in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
    setRefinementClarifyError(null);
  }, []);

  const latestRevision = revisions.length > 0 ? revisions[revisions.length - 1]! : plan;

  const submitRefinement = useCallback(async () => {
    if (refineInFlightRef.current || approveInFlightRef.current || inFlightRef.current || !latestRevision) {
      return;
    }
    if (latestRevision.status !== "draft") {
      setRefinementError({
        message:
          latestRevision.status === "approved"
            ? "Approved plans are locked and cannot be refined."
            : "This plan cannot be refined in its current state.",
      });
      return;
    }

    const hasStaged =
      stagedConstraints.pinnedIds.length > 0 || stagedConstraints.excludedIds.length > 0;
    if (refinementInstruction.trim().length === 0 && !hasStaged) {
      setRefinementValidationError(
        "Enter a refinement instruction or stage a creator constraint before updating.",
      );
      return;
    }

    if (healthStatus !== "available") {
      return;
    }

    const payload = buildRefinePayload(refinementInstruction, stagedConstraints);
    const sourcePlanId = latestRevision.plan_id;
    const sourceCampaignId = latestRevision.campaign_id;
    const stagedSnapshot: StagedCreatorConstraints = {
      pinnedIds: [...stagedConstraints.pinnedIds],
      excludedIds: [...stagedConstraints.excludedIds],
    };

    refineInFlightRef.current = true;
    refineAbortRef.current?.abort();
    verifySeqRef.current += 1;
    verifyAbortRef.current?.abort();
    const controller = new AbortController();
    refineAbortRef.current = controller;
    const seq = ++refineSeqRef.current;

    setIsRefining(true);
    setVerifyStatus("idle");
    setVerifyError(null);
    setApprovalError(null);
    setRefinementValidationError(null);
    setRefinementError(null);

    const recordActivity = (item: Omit<RefinementActivityItem, "id" | "createdAt">) => {
      setRefinementActivities((prev) => [
        {
          ...item,
          id: `ref_${seq}_${prev.length + 1}`,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    };

    try {
      const result = await servicesRef.current.refinePlan(sourcePlanId, payload, {
        signal: controller.signal,
      });

      if (seq !== refineSeqRef.current || controller.signal.aborted) {
        return;
      }

      if (!result.ok) {
        if (result.error.code === "ABORTED") {
          setRefinementError(formatApiErrorForUser(result.error));
          return;
        }
        const formatted = formatApiErrorForUser(result.error);
        setRefinementError(formatted);
        recordActivity({
          sourcePlanId,
          resultPlanId: null,
          instructionText: payload.instruction_text,
          stagedConstraints: stagedSnapshot,
          status: "error",
          detailMessage: formatted.message,
          requestId: formatted.requestId,
        });
        return;
      }

      const revised = result.data;
      if (revised.campaign_id !== sourceCampaignId) {
        const mismatchMsg =
          "The backend returned a plan from a different campaign; kept the current draft unchanged.";
        setRefinementError({ message: mismatchMsg });
        recordActivity({
          sourcePlanId,
          resultPlanId: revised.plan_id,
          instructionText: payload.instruction_text,
          stagedConstraints: stagedSnapshot,
          status: "error",
          detailMessage: mismatchMsg,
        });
        return;
      }

      if (revised.status === "needs_clarification") {
        if (revised.clarifying_questions.length === 0) {
          const msg =
            "The backend requested clarification without providing questions. Please rephrase and try again.";
          setRefinementError({ message: msg });
          recordActivity({
            sourcePlanId,
            resultPlanId: revised.plan_id,
            instructionText: payload.instruction_text,
            stagedConstraints: stagedSnapshot,
            status: "error",
            detailMessage: msg,
          });
          return;
        }
        setIntermediateParentMap((prev) => ({
          ...prev,
          [revised.plan_id]: revised.parent_plan_id ?? sourcePlanId,
        }));
        setRefinementClarification(revised);
        setRefinementClarifyAnswers({});
        setRefinementClarifyValidationErrors({});
        setRefinementClarifyError(null);
        recordActivity({
          sourcePlanId,
          resultPlanId: revised.plan_id,
          instructionText: payload.instruction_text,
          stagedConstraints: stagedSnapshot,
          status: "needs_clarification",
          detailMessage: revised.clarifying_questions[0]?.question,
        });
        return;
      }

      if (revised.parent_plan_id && revised.parent_plan_id !== sourcePlanId) {
        const parentMismatchMsg =
          "The backend returned a revision linked to an unexpected parent plan; kept the current draft unchanged.";
        setRefinementError({ message: parentMismatchMsg });
        recordActivity({
          sourcePlanId,
          resultPlanId: revised.plan_id,
          instructionText: payload.instruction_text,
          stagedConstraints: stagedSnapshot,
          status: "error",
          detailMessage: parentMismatchMsg,
        });
        return;
      }

      const baseRevisions =
        revisionsRef.current.length > 0 ? revisionsRef.current : [latestRevision];
      const nextRevisions = [...baseRevisions, revised];
      revisionsRef.current = nextRevisions;
      setPlan(revised);
      setRevisions(nextRevisions);
      setActiveRevisionIndex(nextRevisions.length - 1);
      setCompareMode(false);
      setApprovalError(null);
      setRefinementInstruction("");
      setStagedConstraints(EMPTY_STAGED_CONSTRAINTS);
      setRefinementClarification(null);
      setRefinementClarifyAnswers({});
      setRefinementClarifyValidationErrors({});
      setRefinementClarifyError(null);
      setVerifyStatus("idle");
      setVerifyError(null);
      recordActivity({
        sourcePlanId,
        resultPlanId: revised.plan_id,
        instructionText: payload.instruction_text,
        stagedConstraints: stagedSnapshot,
        status: "applied",
        headline: revised.plan_explanation?.headline,
        llmProvider: revised.metadata.llm_provider,
        llmIsMock: revised.metadata.llm_is_mock,
      });
    } catch {
      if (seq !== refineSeqRef.current || controller.signal.aborted) {
        return;
      }
      const msg = "Unable to update the campaign plan right now. Please retry.";
      setRefinementError({ message: msg });
      recordActivity({
        sourcePlanId,
        resultPlanId: null,
        instructionText: payload.instruction_text,
        stagedConstraints: stagedSnapshot,
        status: "error",
        detailMessage: msg,
      });
    } finally {
      if (seq === refineSeqRef.current) {
        refineInFlightRef.current = false;
        setIsRefining(false);
      }
    }
  }, [healthStatus, latestRevision, refinementInstruction, stagedConstraints]);

  const submitRefinementClarification = useCallback(async () => {
    if (refineInFlightRef.current || approveInFlightRef.current || inFlightRef.current || !refinementClarification) {
      return;
    }

    const missingErrors: Record<string, string> = {};
    for (const q of refinementClarification.clarifying_questions) {
      if ((refinementClarifyAnswers[q.question_id] ?? "").trim().length === 0) {
        missingErrors[q.question_id] = "Please select or enter a clarification answer.";
      }
    }
    if (Object.keys(missingErrors).length > 0) {
      setRefinementClarifyValidationErrors(missingErrors);
      return;
    }

    if (healthStatus !== "available") {
      return;
    }

    const payload = buildClarifyPayload(refinementClarification, refinementClarifyAnswers);
    const clarifyPlanId = refinementClarification.plan_id;

    refineInFlightRef.current = true;
    refineAbortRef.current?.abort();
    verifySeqRef.current += 1;
    verifyAbortRef.current?.abort();
    const controller = new AbortController();
    refineAbortRef.current = controller;
    const seq = ++refineSeqRef.current;

    setIsSubmittingRefinementClarification(true);
    setVerifyStatus("idle");
    setVerifyError(null);
    setApprovalError(null);
    setRefinementClarifyValidationErrors({});
    setRefinementClarifyError(null);

    try {
      const result = await servicesRef.current.clarifyPlan(clarifyPlanId, payload, {
        signal: controller.signal,
      });

      if (seq !== refineSeqRef.current || controller.signal.aborted) {
        return;
      }

      if (!result.ok) {
        if (result.error.code === "ABORTED") {
          setRefinementClarifyError(formatApiErrorForUser(result.error));
          return;
        }
        setRefinementClarifyError(formatApiErrorForUser(result.error));
        return;
      }

      const nextPlan = result.data;
      if (nextPlan.campaign_id !== refinementClarification.campaign_id) {
        setRefinementClarifyError({
          message:
            "The backend returned a plan from a different campaign; kept the current draft unchanged.",
        });
        return;
      }
      if (nextPlan.status === "needs_clarification") {
        if (nextPlan.clarifying_questions.length === 0) {
          setRefinementClarifyError({
            message:
              "The backend requested clarification without providing questions. Please rephrase and try again.",
          });
          return;
        }
        setIntermediateParentMap((prev) => ({
          ...prev,
          [nextPlan.plan_id]: nextPlan.parent_plan_id ?? clarifyPlanId,
        }));
        setRefinementClarification(nextPlan);
        setRefinementClarifyAnswers({});
        return;
      }

      const nextRevisions = [...revisionsRef.current, nextPlan];
      revisionsRef.current = nextRevisions;
      setPlan(nextPlan);
      setRevisions(nextRevisions);
      setActiveRevisionIndex(nextRevisions.length - 1);
      setCompareMode(false);
      setApprovalError(null);
      setRefinementClarification(null);
      setRefinementClarifyAnswers({});
      setRefinementClarifyValidationErrors({});
      setRefinementClarifyError(null);
      setRefinementInstruction("");
      setStagedConstraints(EMPTY_STAGED_CONSTRAINTS);
      setVerifyStatus("idle");
      setVerifyError(null);
      setRefinementActivities((prev) => [
        {
          id: `clarify_${seq}_${prev.length + 1}`,
          sourcePlanId: clarifyPlanId,
          resultPlanId: nextPlan.plan_id,
          instructionText: payload.answers?.map((a) => `${a.question_id}: ${a.answer}`).join(", ") || "Clarification",
          stagedConstraints: EMPTY_STAGED_CONSTRAINTS,
          status: "applied",
          headline: nextPlan.plan_explanation?.headline,
          llmProvider: nextPlan.metadata.llm_provider,
          llmIsMock: nextPlan.metadata.llm_is_mock,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    } catch {
      if (seq !== refineSeqRef.current || controller.signal.aborted) {
        return;
      }
      setRefinementClarifyError({
        message: "Unable to submit clarification right now. Please retry.",
      });
    } finally {
      if (seq === refineSeqRef.current) {
        refineInFlightRef.current = false;
        setIsSubmittingRefinementClarification(false);
      }
    }
  }, [healthStatus, refinementClarification, refinementClarifyAnswers]);

  // --- Phase 8 Plan Approval Controls ---

  const applyApprovedPlanUpdate = useCallback((approvedPlan: CampaignPlanResponse) => {
    const updatedRevisions =
      revisionsRef.current.length > 0
        ? revisionsRef.current.map((rev) =>
            rev.plan_id === approvedPlan.plan_id ? approvedPlan : rev,
          )
        : [approvedPlan];
    revisionsRef.current = updatedRevisions;
    setRevisions(updatedRevisions);
    setPlan(approvedPlan);
    setActiveRevisionIndex(updatedRevisions.length - 1);
    setCompareMode(false);
    setApprovalError(null);
    setRefinementInstruction("");
    setStagedConstraints(EMPTY_STAGED_CONSTRAINTS);
    setRefinementValidationError(null);
    setRefinementError(null);
    setRefinementClarification(null);
    setRefinementClarifyAnswers({});
    setRefinementClarifyValidationErrors({});
    setRefinementClarifyError(null);
    setVerifyStatus("idle");
    setVerifyError(null);
  }, []);

  const approveCurrentPlan = useCallback(
    async (expectedPlanId?: string): Promise<boolean> => {
      if (approveInFlightRef.current || refineInFlightRef.current || inFlightRef.current) {
        return false;
      }

      const targetPlan =
        revisionsRef.current.length > 0
          ? revisionsRef.current[revisionsRef.current.length - 1]!
          : plan;

      if (!targetPlan) {
        return false;
      }

      if (expectedPlanId && targetPlan.plan_id !== expectedPlanId) {
        setApprovalError({
          message:
            "The active plan changed before approval was confirmed. Review the latest draft and try again.",
        });
        return false;
      }

      if (targetPlan.status !== "draft") {
        setApprovalError({
          message:
            targetPlan.status === "approved"
              ? "This campaign plan is already approved."
              : "Only draft campaign plans can be approved.",
          isUncertain: targetPlan.status === "approved",
        });
        return false;
      }

      if (
        !targetPlan.allocation ||
        targetPlan.allocation.optimizer_status === "infeasible" ||
        targetPlan.allocation.allocations.length === 0 ||
        targetPlan.allocation.total_spend_inr <= 0
      ) {
        setApprovalError({
          message: !targetPlan.allocation
            ? "Campaign plans without an allocation cannot be approved."
            : targetPlan.allocation.optimizer_status === "infeasible"
              ? "Infeasible campaign plans cannot be approved."
              : "Plans with zero allocated creator posts cannot be approved. Refine the budget or constraints first.",
        });
        return false;
      }

      if (healthStatus !== "available") {
        setApprovalError({
          message: "Backend is currently unavailable. Check connection before approving.",
        });
        return false;
      }

      approveInFlightRef.current = true;
      approveAbortRef.current?.abort();
      verifySeqRef.current += 1;
      verifyAbortRef.current?.abort();
      const controller = new AbortController();
      approveAbortRef.current = controller;
      const seq = ++approveSeqRef.current;

      setIsApproving(true);
      setApprovalError(null);
      setVerifyStatus("idle");
      setVerifyError(null);

      try {
        const result = await servicesRef.current.approvePlan(
          targetPlan.plan_id,
          {},
          { signal: controller.signal },
        );

        if (seq !== approveSeqRef.current || controller.signal.aborted) {
          return false;
        }

        if (!result.ok) {
          if (result.error.code === "ABORTED") {
            return false;
          }
          const formatted = formatApiErrorForUser(result.error);
          if (
            result.error.code === "HTTP_ERROR" &&
            result.error.backendCode === "INVALID_STATE"
          ) {
            setApprovalError({
              message:
                "The plan state changed on the server. Check saved status before retrying.",
              requestId: formatted.requestId,
              isUncertain: true,
            });
            return false;
          }
          if (isUncertainTransportError(result.error)) {
            setApprovalError({
              message: `Could not confirm whether approval finished (${formatted.message}). Check saved status before retrying.`,
              requestId: formatted.requestId,
              isUncertain: true,
            });
            return false;
          }
          setApprovalError({ ...formatted, isUncertain: false });
          return false;
        }

        const approvedPlan = result.data;
        if (
          approvedPlan.plan_id !== targetPlan.plan_id ||
          approvedPlan.campaign_id !== targetPlan.campaign_id
        ) {
          setApprovalError({
            message:
              "The backend returned an unexpected plan record during approval. Check saved status to verify.",
            isUncertain: true,
          });
          return false;
        }

        applyApprovedPlanUpdate(approvedPlan);
        return true;
      } catch {
        if (seq !== approveSeqRef.current || controller.signal.aborted) {
          return false;
        }
        setApprovalError({
          message:
            "Unable to confirm whether approval completed. Check saved status before retrying.",
          isUncertain: true,
        });
        return false;
      } finally {
        if (seq === approveSeqRef.current) {
          approveInFlightRef.current = false;
          setIsApproving(false);
        }
      }
    },
    [applyApprovedPlanUpdate, healthStatus, plan],
  );

  const checkApprovalStatus = useCallback(
    async (planId: string): Promise<boolean> => {
      if (approveInFlightRef.current || refineInFlightRef.current || inFlightRef.current) {
        return false;
      }

      approveInFlightRef.current = true;
      approveAbortRef.current?.abort();
      verifySeqRef.current += 1;
      verifyAbortRef.current?.abort();
      const controller = new AbortController();
      approveAbortRef.current = controller;
      const seq = ++approveSeqRef.current;

      setIsCheckingApprovalStatus(true);

      try {
        const result = await servicesRef.current.getPlan(planId, {
          signal: controller.signal,
        });

        if (seq !== approveSeqRef.current || controller.signal.aborted) {
          return false;
        }

        if (!result.ok) {
          if (result.error.code === "ABORTED") {
            return false;
          }
          const formatted = formatApiErrorForUser(result.error);
          setApprovalError({
            ...formatted,
            isUncertain: isUncertainTransportError(result.error),
          });
          return false;
        }

        if (result.data.status === "approved") {
          applyApprovedPlanUpdate(result.data);
          return true;
        }

        const synced = revisionsRef.current.map((rev) =>
          rev.plan_id === result.data.plan_id ? result.data : rev,
        );
        revisionsRef.current = synced;
        setRevisions(synced);
        setPlan((prev) => (prev?.plan_id === result.data.plan_id ? result.data : prev));
        setApprovalError({
          message: `Saved plan ${result.data.plan_id} is currently in '${result.data.status}' status and is not approved yet.`,
          isUncertain: false,
        });
        return false;
      } catch {
        if (seq !== approveSeqRef.current || controller.signal.aborted) {
          return false;
        }
        setApprovalError({
          message: "Unable to check saved plan status right now. Please retry.",
          isUncertain: true,
        });
        return false;
      } finally {
        if (seq === approveSeqRef.current) {
          approveInFlightRef.current = false;
          setIsCheckingApprovalStatus(false);
        }
      }
    },
    [applyApprovedPlanUpdate],
  );

  const switchToBrief = useCallback(() => {
    setPreEvaluationView("brief");
    setWorkspaceView("brief");
  }, []);

  const switchToPlan = useCallback(() => {
    if (plan && (plan.status === "draft" || plan.status === "approved")) {
      setPreEvaluationView("plan");
      setWorkspaceView("plan");
      setUiStatus("draft_ready");
    }
  }, [plan]);

  /**
   * Action A (Read-Only): Restore a complete saved CampaignPlanResponse snapshot
   * directly into the existing CampaignWorkspace without invoking ML/LLM/optimizer.
   */
  const restoreSavedPlan = useCallback(
    (savedPlan: CampaignPlanResponse, originalBrief?: string) => {
      continuedCampaignIdRef.current = null;
      setPlan(savedPlan);
      setRevisions([savedPlan]);
      setActiveRevisionIndex(0);
      setIntermediateParentMap({});
      setCompareMode(false);
      setRefinementError(null);
      setRefinementClarification(null);
      setRefinementClarifyError(null);
      setApprovalError(null);
      setErrorState(null);
      setBriefValidationError(null);
      setVerifyStatus("idle");
      setVerifyError(null);
      if (originalBrief) {
        setBrief(originalBrief);
      } else if (savedPlan.interpreted_goal?.summary) {
        setBrief(savedPlan.interpreted_goal.summary);
      }
      if (savedPlan.status === "needs_clarification") {
        setPreEvaluationView("brief");
        setWorkspaceView("brief");
        setUiStatus("needs_clarification");
      } else {
        setPreEvaluationView("plan");
        setWorkspaceView("plan");
        setUiStatus("draft_ready");
      }
    },
    [],
  );

  /**
   * Action B (Continue / Optimize): Prefill the existing brief composer with a saved
   * campaign's original input and retain its campaign_id so submitting revised
   * requirements executes the existing AI/ML engine and saves a new immutable version.
   */
  const continueSavedCampaign = useCallback(
    (savedPlan: CampaignPlanResponse, originalBrief?: string) => {
      continuedCampaignIdRef.current = savedPlan.campaign_id;
      setPlan(savedPlan);
      setRevisions([savedPlan]);
      setActiveRevisionIndex(0);
      setCompareMode(false);
      setErrorState(null);
      setBriefValidationError(null);
      setRefinementError(null);
      setApprovalError(null);
      if (originalBrief) {
        setBrief(originalBrief);
      } else if (savedPlan.interpreted_goal?.summary) {
        setBrief(savedPlan.interpreted_goal.summary);
      }
      setPreEvaluationView("brief");
      setWorkspaceView("brief");
      setUiStatus("idle");
    },
    [],
  );

  const switchToEvaluation = useCallback(() => {
    if (workspaceView !== "evaluation") {
      setPreEvaluationView(workspaceView);
    }
    setWorkspaceView("evaluation");
  }, [workspaceView]);

  const returnFromEvaluation = useCallback(() => {
    if (plan && (plan.status === "draft" || plan.status === "approved")) {
      setWorkspaceView(preEvaluationView);
      return;
    }
    setWorkspaceView("brief");
  }, [plan, preEvaluationView]);

  const cancelPlanRequest = useCallback(() => {
    if (!inFlightRef.current) {
      return;
    }
    const wasClarifying = uiStatus === "submitting_clarification";
    planSeqRef.current += 1;
    planAbortRef.current?.abort();
    inFlightRef.current = false;
    setErrorState({
      origin: wasClarifying ? "clarification" : "brief",
      message: formatApiErrorForUser({
        code: "ABORTED",
        message: "Request cancelled in the browser.",
        status: null,
      }).message,
    });
    setUiStatus(wasClarifying && plan?.status === "needs_clarification" ? "needs_clarification" : "error");
  }, [plan?.status, uiStatus]);

  const cancelRefinementRequest = useCallback(() => {
    if (!refineInFlightRef.current) {
      return;
    }
    const wasClarifying = isSubmittingRefinementClarification;
    refineSeqRef.current += 1;
    refineAbortRef.current?.abort();
    refineInFlightRef.current = false;
    const cancelMsg = formatApiErrorForUser({
      code: "ABORTED",
      message: "Request cancelled in the browser.",
      status: null,
    }).message;
    if (wasClarifying) {
      setIsSubmittingRefinementClarification(false);
      setRefinementClarifyError({ message: cancelMsg });
    } else {
      setIsRefining(false);
      setRefinementError({ message: cancelMsg });
    }
  }, [isSubmittingRefinementClarification]);

  const editBrief = useCallback(() => {
    planSeqRef.current += 1;
    refineSeqRef.current += 1;
    approveSeqRef.current += 1;
    verifySeqRef.current += 1;
    planAbortRef.current?.abort();
    refineAbortRef.current?.abort();
    approveAbortRef.current?.abort();
    verifyAbortRef.current?.abort();
    inFlightRef.current = false;
    refineInFlightRef.current = false;
    approveInFlightRef.current = false;
    setIsRefining(false);
    setIsSubmittingRefinementClarification(false);
    setIsApproving(false);
    setIsCheckingApprovalStatus(false);
    setApprovalError(null);
    setCompareMode(false);
    setAnswerValidationErrors({});
    setErrorState(null);
    setVerifyStatus("idle");
    setVerifyError(null);

    if (plan?.status === "draft" || plan?.status === "approved") {
      setWorkspaceView("brief");
      return;
    }

    setPlan(null);
    revisionsRef.current = [];
    setRevisions([]);
    setActiveRevisionIndex(0);
    setAnswers({});
    setWorkspaceView("brief");
    setUiStatus("idle");
  }, [plan]);

  const reset = useCallback(() => {
    planSeqRef.current += 1;
    refineSeqRef.current += 1;
    approveSeqRef.current += 1;
    verifySeqRef.current += 1;
    planAbortRef.current?.abort();
    refineAbortRef.current?.abort();
    approveAbortRef.current?.abort();
    verifyAbortRef.current?.abort();
    inFlightRef.current = false;
    refineInFlightRef.current = false;
    approveInFlightRef.current = false;
    setBrief("");
    setSelectedExampleId(null);
    setBriefValidationError(null);
    setPlan(null);
    revisionsRef.current = [];
    setRevisions([]);
    setActiveRevisionIndex(0);
    setIntermediateParentMap({});
    setCompareMode(false);
    setIsApproving(false);
    setIsCheckingApprovalStatus(false);
    setApprovalError(null);
    setAnswers({});
    setAnswerValidationErrors({});
    setErrorState(null);
    setRefinementInstruction("");
    setStagedConstraints(EMPTY_STAGED_CONSTRAINTS);
    setRefinementValidationError(null);
    setIsRefining(false);
    setRefinementError(null);
    setRefinementClarification(null);
    setRefinementClarifyAnswers({});
    setRefinementClarifyValidationErrors({});
    setIsSubmittingRefinementClarification(false);
    setRefinementClarifyError(null);
    setRefinementActivities([]);
    setVerifyStatus("idle");
    setVerifyError(null);
    setPreEvaluationView("brief");
    setWorkspaceView("brief");
    setUiStatus("idle");
  }, []);

  const displayedPlan = revisions[activeRevisionIndex] ?? plan;
  const isViewingHistoricalRevision =
    revisions.length > 1 && activeRevisionIndex < revisions.length - 1;

  return {
    healthStatus,
    health,
    healthError,
    retryHealth: checkHealth,
    uiStatus,
    workspaceView,
    preEvaluationView,
    brief,
    selectedExampleId,
    plan: displayedPlan,
    latestPlan: latestRevision,
    revisions,
    activeRevisionIndex,
    isViewingHistoricalRevision,
    intermediateParentMap,
    compareMode,
    isApproving,
    isCheckingApprovalStatus,
    approvalError,
    creatorsById,
    answers,
    briefValidationError,
    answerValidationErrors,
    errorState,
    verifyStatus,
    verifyError,
    isSubmitting: uiStatus === "submitting_plan" || uiStatus === "submitting_clarification",
    isBackendAvailable: healthStatus === "available",
    refinementInstruction,
    stagedConstraints,
    refinementValidationError,
    isRefining,
    refinementError,
    refinementClarification,
    refinementClarifyAnswers,
    refinementClarifyValidationErrors,
    isSubmittingRefinementClarification,
    refinementClarifyError,
    refinementActivities,
    updateBrief,
    selectExample,
    clearBrief,
    updateAnswer,
    submitBrief,
    submitClarification,
    cancelPlanRequest,
    verifySavedPlan,
    switchToBrief,
    switchToPlan,
    restoreSavedPlan,
    continueSavedCampaign,
    switchToEvaluation,
    returnFromEvaluation,
    editBrief,
    reset,
    updateRefinementInstruction,
    populateRefinementSuggestion,
    togglePinCreator,
    toggleExcludeCreator,
    clearStagedConstraints,
    selectRevisionIndex,
    submitRefinement,
    cancelRefinementRequest,
    dismissRefinementClarification,
    updateRefinementClarifyAnswer,
    submitRefinementClarification,
    setCompareMode,
    toggleCompareMode,
    clearApprovalError,
    approveCurrentPlan,
    checkApprovalStatus,
  };
}
