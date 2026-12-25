import type { PlanMetadata } from "@/types/contracts";

export interface DescribedPlanProvenance {
  mlStatusKind: "trained" | "mock" | "mock_fallback";
  llmStatusKind: "live" | "mock" | "mock_fallback";
  creatorsStatusKind: "simulated" | "real_dataset";
  mlBadgeLabel: string;
  llmBadgeLabel: string;
  hasSimulatedOrMock: boolean;
  hasAnyFallback: boolean;
  summaryLine: string;
  bannerTitle: string;
  bannerDescription: string;
  approvalTitle: string;
  approvalDescription: string;
}

export function isFallbackIdentifier(identifier: string | null | undefined): boolean {
  if (!identifier) return false;
  return identifier.toLowerCase().includes("fallback");
}

/**
 * Derives truthful, per-layer provenance labels strictly from `CampaignPlanResponse.metadata`.
 * Never overwrites a saved plan's historical provenance with current `/health` values.
 */
export function describePlanProvenance(
  metadata: PlanMetadata,
  explanationNotice?: string | null,
): DescribedPlanProvenance {
  const isMlFallback = metadata.ml_is_mock && isFallbackIdentifier(metadata.ml_model_name);
  const isLlmFallback = metadata.llm_is_mock && isFallbackIdentifier(metadata.llm_provider);

  const mlStatusKind: DescribedPlanProvenance["mlStatusKind"] = !metadata.ml_is_mock
    ? "trained"
    : isMlFallback
      ? "mock_fallback"
      : "mock";

  const llmStatusKind: DescribedPlanProvenance["llmStatusKind"] = !metadata.llm_is_mock
    ? "live"
    : isLlmFallback
      ? "mock_fallback"
      : "mock";

  const creatorsStatusKind: DescribedPlanProvenance["creatorsStatusKind"] =
    metadata.data_contains_simulated_fields ? "simulated" : "real_dataset";

  const mlBadgeLabel =
    mlStatusKind === "trained"
      ? "Trained"
      : mlStatusKind === "mock_fallback"
        ? "Mock fallback"
        : "Mock";

  const llmBadgeLabel =
    llmStatusKind === "live"
      ? "Live"
      : llmStatusKind === "mock_fallback"
        ? "Mock fallback"
        : "Mock";

  const summaryParts = [
    mlStatusKind === "trained"
      ? `ML: ${metadata.ml_model_name} ${metadata.ml_model_version}`
      : mlStatusKind === "mock_fallback"
        ? `ML: Mock fallback (${metadata.ml_model_name} ${metadata.ml_model_version})`
        : `ML: Mock (${metadata.ml_model_name} ${metadata.ml_model_version})`,
    llmStatusKind === "live"
      ? `LLM: ${metadata.llm_provider}`
      : llmStatusKind === "mock_fallback"
        ? `LLM: Mock fallback (${metadata.llm_provider})`
        : `LLM: Mock (${metadata.llm_provider})`,
    creatorsStatusKind === "simulated"
      ? "Creators: Simulated profiles & pricing"
      : "Creators: Real dataset",
  ];

  const hasSimulatedOrMock =
    metadata.ml_is_mock || metadata.llm_is_mock || metadata.data_contains_simulated_fields;
  const hasAnyFallback = isMlFallback || isLlmFallback;

  let bannerTitle = "Demo mode · Mock & simulated outputs";
  if (hasAnyFallback) {
    if (!metadata.ml_is_mock && isLlmFallback) {
      bannerTitle =
        creatorsStatusKind === "simulated"
          ? "Trained ML · LLM fell back to mock & simulated creators"
          : "Trained ML · Live LLM fell back to deterministic mock";
    } else if (isMlFallback && !metadata.llm_is_mock && !isLlmFallback) {
      bannerTitle =
        creatorsStatusKind === "simulated"
          ? "ML fell back to mock · Live LLM & simulated creators"
          : "ML fallback active · Live LLM explanations";
    } else {
      bannerTitle =
        creatorsStatusKind === "simulated"
          ? "Fallback active · Degraded to mock stub with simulated creators"
          : "Fallback active · Live provider fell back to deterministic mock";
    }
  } else if (metadata.ml_is_mock && metadata.llm_is_mock && !metadata.data_contains_simulated_fields) {
    bannerTitle = "Mock ML & LLM outputs";
  } else if (!metadata.ml_is_mock && !metadata.llm_is_mock && metadata.data_contains_simulated_fields) {
    bannerTitle = "Trained ML & live LLM · Simulated creator catalog";
  } else if (!metadata.ml_is_mock && metadata.llm_is_mock) {
    bannerTitle = metadata.data_contains_simulated_fields
      ? "Trained ML · Mock LLM & simulated creators"
      : "Trained ML · Mock LLM explanations";
  } else if (metadata.ml_is_mock && !metadata.llm_is_mock) {
    bannerTitle = metadata.data_contains_simulated_fields
      ? "Mock ML · Live LLM & simulated creators"
      : "Mock ML · Live LLM explanations";
  } else if (!metadata.ml_is_mock && !metadata.llm_is_mock && !metadata.data_contains_simulated_fields) {
    bannerTitle = "Live ML & LLM provenance";
  }

  const fallbackDefaultDesc = [
    mlStatusKind === "mock" ? "mock ML forecasts" : null,
    mlStatusKind === "mock_fallback" ? "mock ML fallback forecasts" : null,
    llmStatusKind === "mock" ? "mock LLM parsing/explanations" : null,
    llmStatusKind === "mock_fallback" ? "mock LLM fallback parsing/explanations" : null,
    creatorsStatusKind === "simulated" ? "simulated creator profiles and pricing" : null,
  ].filter((v): v is string => Boolean(v));

  const bannerDescription =
    explanationNotice ??
    (fallbackDefaultDesc.length > 0
      ? `This plan contains ${fallbackDefaultDesc.join(", ")} and does not verify real campaign spend.`
      : "All predictions, explanations, and creator inputs come from active live components.");

  const approvalTitle =
    metadata.ml_is_mock || metadata.llm_is_mock
      ? "Contains mock or simulated data"
      : "Simulated creator data";

  const approvalParts = [
    mlStatusKind === "mock" ? "mock ML" : mlStatusKind === "mock_fallback" ? "mock ML fallback" : null,
    llmStatusKind === "mock"
      ? "mock LLM"
      : llmStatusKind === "mock_fallback"
        ? "mock LLM fallback"
        : null,
    creatorsStatusKind === "simulated" ? "simulated creator/pricing" : null,
  ].filter((v): v is string => Boolean(v));

  const approvalDescription =
    approvalParts.length > 0
      ? `Approving this plan preserves ${approvalParts.join(", ")} labels${
          mlStatusKind === "trained" || llmStatusKind === "live"
            ? ` (alongside ${[
                mlStatusKind === "trained" ? "trained ML" : null,
                llmStatusKind === "live" ? `live LLM (${metadata.llm_provider})` : null,
              ]
                .filter(Boolean)
                .join(" and ")})`
            : ""
        }. Approval does not verify simulated outputs as real-world results.`
      : "Approval records this draft plan inside CampaignOS.";

  return {
    mlStatusKind,
    llmStatusKind,
    creatorsStatusKind,
    mlBadgeLabel,
    llmBadgeLabel,
    hasSimulatedOrMock,
    hasAnyFallback,
    summaryLine: summaryParts.join(" · "),
    bannerTitle,
    bannerDescription,
    approvalTitle,
    approvalDescription,
  };
}
