"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isApiConfigured } from "@/lib/env";
import { listCreators as defaultListCreators, type ListCreatorsFilters } from "@/lib/services/creator-service";
import { getHealth as defaultGetHealth } from "@/lib/services/health-service";
import {
  clarifyPlan as defaultClarifyPlan,
  createPlan as defaultCreatePlan,
  getPlan as defaultGetPlan,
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
  type PlanClarifyRequest,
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
  isConfigured: () => boolean;
}

const DEFAULT_SERVICES: IntakeServices = {
  getHealth: (options) => defaultGetHealth(options),
  listCreators: (filters, options) => defaultListCreators(filters, options),
  createPlan: (payload, options) => defaultCreatePlan(payload, options),
  clarifyPlan: (planId, payload, options) => defaultClarifyPlan(planId, payload, options),
  getPlan: (planId, options) => defaultGetPlan(planId, options),
  isConfigured: () => isApiConfigured(),
};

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

export function formatApiErrorForUser(error: ApiError): { message: string; requestId?: string } {
  const requestId = error.requestId;

  if (error.code === "HTTP_ERROR") {
    switch (error.backendCode) {
      case "VALIDATION_ERROR":
        return {
          message: "Request validation failed. Check your brief or answers and try again.",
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
      case "UPSTREAM_UNAVAILABLE":
        return {
          message: "A planning model or upstream service is temporarily unavailable. Please retry.",
          requestId,
        };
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
    case "TIMEOUT":
      return {
        message: "The request timed out before the backend responded. Please retry.",
      };
    case "PARSE_ERROR":
      return {
        message: "The backend returned an unreadable JSON response.",
      };
    case "ABORTED":
      return {
        message: "The request was cancelled.",
      };
  }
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
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [briefValidationError, setBriefValidationError] = useState<string | null>(null);
  const [answerValidationErrors, setAnswerValidationErrors] = useState<Record<string, string>>({});
  const [errorState, setErrorState] = useState<IntakeErrorState | null>(null);

  const [verifyStatus, setVerifyStatus] = useState<DraftVerificationStatus>("idle");
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [workspaceView, setWorkspaceView] = useState<"brief" | "plan">(() =>
    options.initialPlan?.status === "draft" || options.initialPlan?.status === "approved"
      ? "plan"
      : "brief",
  );
  const [creatorsById, setCreatorsById] = useState<Record<string, CreatorProfile>>({});

  const healthSeqRef = useRef(0);
  const healthAbortRef = useRef<AbortController | null>(null);

  const planSeqRef = useRef(0);
  const planAbortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);

  const verifySeqRef = useRef(0);
  const verifyAbortRef = useRef<AbortController | null>(null);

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
    });

    return () => {
      healthSeqRef.current += 1;
      planSeqRef.current += 1;
      verifySeqRef.current += 1;
      healthAbortRef.current?.abort();
      planAbortRef.current?.abort();
      verifyAbortRef.current?.abort();
      creatorsAbortRef.current?.abort();
      inFlightRef.current = false;
    };
  }, [fetchHealthOutcome, options.integrationAvailableOverride]);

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
        setAnswers({});
        setAnswerValidationErrors({});
        setErrorState(null);
        setWorkspaceView("brief");
        setUiStatus("needs_clarification");
        return;
      }

      setPlan(responsePlan);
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
        { goal_text: trimmed },
        { signal: controller.signal },
      );

      if (seq !== planSeqRef.current || controller.signal.aborted) {
        return;
      }

      if (!result.ok) {
        if (result.error.code === "ABORTED") {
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
      const result = await servicesRef.current.getPlan(plan.plan_id, {
        signal: controller.signal,
      });

      if (seq !== verifySeqRef.current || controller.signal.aborted) {
        return;
      }

      if (!result.ok) {
        if (result.error.code === "ABORTED") {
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

      setPlan(result.data);
      setVerifyStatus("verified");
      setVerifyError(null);
    } catch {
      if (seq !== verifySeqRef.current || controller.signal.aborted) {
        return;
      }
      setVerifyStatus("error");
      setVerifyError("Unable to retrieve the saved plan right now.");
    }
  }, [plan, verifyStatus]);

  const switchToBrief = useCallback(() => {
    setWorkspaceView("brief");
  }, []);

  const switchToPlan = useCallback(() => {
    if (plan && (plan.status === "draft" || plan.status === "approved")) {
      setWorkspaceView("plan");
      setUiStatus("draft_ready");
    }
  }, [plan]);

  const editBrief = useCallback(() => {
    planSeqRef.current += 1;
    verifySeqRef.current += 1;
    planAbortRef.current?.abort();
    verifyAbortRef.current?.abort();
    inFlightRef.current = false;
    setAnswerValidationErrors({});
    setErrorState(null);
    setVerifyStatus("idle");
    setVerifyError(null);

    if (plan?.status === "draft" || plan?.status === "approved") {
      setWorkspaceView("brief");
      return;
    }

    setPlan(null);
    setAnswers({});
    setWorkspaceView("brief");
    setUiStatus("idle");
  }, [plan]);

  const reset = useCallback(() => {
    planSeqRef.current += 1;
    verifySeqRef.current += 1;
    planAbortRef.current?.abort();
    verifyAbortRef.current?.abort();
    inFlightRef.current = false;
    setBrief("");
    setSelectedExampleId(null);
    setBriefValidationError(null);
    setPlan(null);
    setAnswers({});
    setAnswerValidationErrors({});
    setErrorState(null);
    setVerifyStatus("idle");
    setVerifyError(null);
    setWorkspaceView("brief");
    setUiStatus("idle");
  }, []);

  return {
    healthStatus,
    health,
    healthError,
    retryHealth: checkHealth,
    uiStatus,
    workspaceView,
    brief,
    selectedExampleId,
    plan,
    creatorsById,
    answers,
    briefValidationError,
    answerValidationErrors,
    errorState,
    verifyStatus,
    verifyError,
    isSubmitting: uiStatus === "submitting_plan" || uiStatus === "submitting_clarification",
    isBackendAvailable: healthStatus === "available",
    updateBrief,
    selectExample,
    clearBrief,
    updateAnswer,
    submitBrief,
    submitClarification,
    verifySavedPlan,
    switchToBrief,
    switchToPlan,
    editBrief,
    reset,
  };
}
