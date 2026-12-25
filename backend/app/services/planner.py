"""Campaign planning orchestrator wiring storage, mock ML, mock LLM, agents, and heuristic."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timezone
from typing import Any

from backend.app.agents.base import TopicTimeBucket
from backend.app.agents.campaign_auditor import CampaignAuditorAgent
from backend.app.agents.influencer_intel import InfluencerIntelAgent
from backend.app.agents.resolver import resolve_agent_disagreements
from backend.app.agents.trend_scout import TrendScoutAgent
from backend.app.schemas.campaign import (
    CampaignPlanRequest,
    PlanApproveRequest,
    PlanClarifyRequest,
    PlanConstraints,
    PlanRefineRequest,
)
from backend.app.schemas.errors import DomainError
from backend.app.schemas.ml_prediction import (
    CreatorPrediction,
    MLPredictionRequest,
    PredictionInputItem,
)
from backend.app.schemas.plan import (
    CampaignPlanResponse,
    ClarifyingQuestion,
    PlanMetadata,
)
from backend.app.services.llm_client import GroundedLLMClient, LLMClientProtocol
from backend.app.services.ml_client import MLClientProtocol
from backend.app.services.optimizer import BudgetOptimizerProtocol
from backend.app.storage.memory_store import MemoryStore, PlanContext

DEFAULT_AS_OF_DATE = date(2026, 6, 1)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _infer_objective_from_instruction(text: str) -> str | None:
    lower = text.lower()
    if any(k in lower for k in ("objective: engagement", "switch to engagement", "focus on engagement", "maximize engagement")):
        return "engagement"
    if any(k in lower for k in ("objective: balanced", "switch to balanced", "focus on balanced", "balanced objective")):
        return "balanced"
    if any(k in lower for k in ("objective: views", "switch to views", "focus on views", "maximize views")):
        return "views"
    return None


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


class PlannerService:
    """Coordinates intake, clarification, mock prediction, agents, heuristic, and lifecycle."""

    def __init__(
        self,
        store: MemoryStore,
        ml_client: MLClientProtocol,
        llm_client: LLMClientProtocol,
        optimizer: BudgetOptimizerProtocol,
        topic_time_buckets: dict[str, list[TopicTimeBucket]] | None = None,
    ) -> None:
        self._store = store
        self._ml_client = ml_client
        self._llm_client = llm_client
        self._optimizer = optimizer
        self._topic_time_buckets = topic_time_buckets

    def _build_metadata(self, contains_simulated: bool) -> PlanMetadata:
        return PlanMetadata(
            ml_model_name=self._ml_client.model_name,
            ml_model_version=self._ml_client.model_version,
            ml_is_mock=self._ml_client.is_mock,
            llm_provider=self._llm_client.provider_name,
            llm_is_mock=self._llm_client.is_mock,
            data_contains_simulated_fields=contains_simulated,
        )

    def _missing_questions(
        self, goal_text: str | None, budget_inr: int | None
    ) -> list[ClarifyingQuestion]:
        questions: list[ClarifyingQuestion] = []
        if not goal_text or len(goal_text.strip()) < 5:
            questions.append(
                ClarifyingQuestion(
                    question_id="q_goal",
                    field_target="goal_text",
                    question="What is your campaign goal (product, audience, and desired outcome)?",
                    why_it_matters="Without a goal, the system cannot infer relevant topics or creator fit.",
                )
            )
        if budget_inr is None or budget_inr <= 0:
            questions.append(
                ClarifyingQuestion(
                    question_id="q_budget",
                    field_target="budget_inr",
                    question="What is your total campaign budget in INR?",
                    why_it_matters="Budget is required to compute a valid spending plan.",
                )
            )
        return questions

    def _generate_draft(
        self,
        campaign_id: str,
        parent_plan_id: str | None,
        goal_text: str,
        budget_inr: int,
        as_of_date: date,
        constraints: PlanConstraints,
        objective_override: str | None = None,
        topics_avoid: list[str] | None = None,
        asked_about_creator_id: str | None = None,
        pre_parsed_goal: Any = None,
    ) -> CampaignPlanResponse:
        parsed = (
            pre_parsed_goal
            if pre_parsed_goal is not None
            else self._llm_client.parse_goal(goal_text, budget_inr)
        )
        interpreted = parsed.interpreted_goal
        if objective_override in ("views", "engagement", "balanced"):
            interpreted = interpreted.model_copy(update={"objective": objective_override})
        if topics_avoid:
            interpreted = interpreted.model_copy(update={"avoided_topics": list(topics_avoid)})

        creators = self._store.list_creators()
        contains_simulated = any(
            c.data_source == "simulated" or c.price_is_simulated for c in creators
        )

        max_posts = constraints.max_posts_per_creator or 2
        ml_items: list[PredictionInputItem] = []
        for creator in creators:
            for post_idx in range(1, max_posts + 1):
                ml_items.append(
                    PredictionInputItem(
                        item_id=f"{creator.creator_id}_post_{post_idx}",
                        creator_id=creator.creator_id,
                        topic_tags=list(interpreted.inferred_topics),
                        content_format="tutorial" if "tutorial" in interpreted.inferred_topics else None,
                        post_index=post_idx,
                    )
                )

        ml_resp = self._ml_client.predict(
            MLPredictionRequest(
                as_of_date=as_of_date,
                target_metric="views",
                interval_coverage=0.80,
                items=ml_items,
            )
        )

        post_predictions: dict[str, list[CreatorPrediction]] = {}
        first_pred_by_creator: dict[str, CreatorPrediction] = {}
        for pred in ml_resp.predictions:
            post_predictions.setdefault(pred.creator_id, []).append(pred)
            first_pred_by_creator.setdefault(pred.creator_id, pred)

        trend_agent = TrendScoutAgent(
            topic_time_buckets=self._topic_time_buckets,
            as_of_date=as_of_date,
            time_series_source="simulated" if self._topic_time_buckets else "mock_stub",
        )
        intel_agent = InfluencerIntelAgent(as_of_date=as_of_date)
        auditor_agent = CampaignAuditorAgent(as_of_date=as_of_date)

        try:
            recommendations = [
                *trend_agent.evaluate(creators, first_pred_by_creator, interpreted.inferred_topics),
                *intel_agent.evaluate(creators, first_pred_by_creator, interpreted.inferred_topics),
                *auditor_agent.evaluate(creators, first_pred_by_creator, interpreted.inferred_topics),
            ]
        except DomainError:
            raise
        except Exception as exc:
            raise DomainError(
                code="INTERNAL_ERROR",
                message="Specialist agent evaluation failed.",
                status_code=500,
                details=[{"error_type": type(exc).__name__}],
            ) from exc

        # Identify auditor-flagged creators before allocation so optimizer holds them out
        # unless explicitly pinned by the manager.
        prelim_disagreements, held_out = resolve_agent_disagreements(
            recommendations, allocated_creator_ids=set()
        )
        allocation = self._optimizer.optimize(
            budget_inr=budget_inr,
            creators=creators,
            post_predictions=post_predictions,
            constraints=constraints,
            held_out_creator_ids=held_out,
            objective=interpreted.objective,
        )
        allocated_ids = {item.creator_id for item in allocation.allocations}
        disagreements, _ = resolve_agent_disagreements(
            recommendations, allocated_creator_ids=allocated_ids
        )
        if not disagreements and prelim_disagreements:
            disagreements = prelim_disagreements

        if isinstance(self._llm_client, GroundedLLMClient):
            explanation = self._llm_client.explain_plan(
                interpreted_goal=interpreted,
                allocation=allocation,
                recommendations=recommendations,
                disagreements=disagreements,
                asked_about_creator_id=asked_about_creator_id,
                predictions_by_creator=first_pred_by_creator,
            )
        else:
            explanation = self._llm_client.explain_plan(
                interpreted_goal=interpreted,
                allocation=allocation,
                recommendations=recommendations,
                disagreements=disagreements,
                asked_about_creator_id=asked_about_creator_id,
            )

        plan = CampaignPlanResponse(
            schema_version="1.0.0",
            plan_id=_new_id("plan"),
            campaign_id=campaign_id,
            parent_plan_id=parent_plan_id,
            status="draft",
            created_at=_utc_now(),
            approved_at=None,
            as_of_date=as_of_date,
            interpreted_goal=interpreted,
            clarifying_questions=[],
            allocation=allocation,
            agent_recommendations=recommendations,
            disagreements=disagreements,
            plan_explanation=explanation,
            metadata=self._build_metadata(contains_simulated),
        )
        plan = CampaignPlanResponse.model_validate(
            plan.model_dump()
        )
        self._store.save_plan_context(
            PlanContext(
                plan=plan,
                goal_text=goal_text,
                budget_inr=budget_inr,
                objective=interpreted.objective,
                constraints=constraints,
                topics_avoid=list(interpreted.avoided_topics),
            )
        )
        return plan

    def create_plan(self, request: CampaignPlanRequest) -> CampaignPlanResponse:
        campaign_id = request.campaign_id or _new_id("camp")
        as_of_date = request.as_of_date or DEFAULT_AS_OF_DATE
        constraints = request.constraints or PlanConstraints()
        goal_text = request.goal_text
        budget_inr = request.budget_inr

        # Allow budget extraction from natural language goal_text if omitted (reuse parsed result
        # so _generate_draft does NOT make a second redundant LLM API call).
        pre_parsed_goal = None
        if budget_inr is None and goal_text and len(goal_text.strip()) >= 5:
            pre_parsed_goal = self._llm_client.parse_goal(goal_text, None)
            budget_inr = pre_parsed_goal.inferred_budget_inr

        questions = self._missing_questions(goal_text, budget_inr)
        if questions:
            creators = self._store.list_creators()
            contains_simulated = any(
                c.data_source == "simulated" or c.price_is_simulated for c in creators
            )
            plan = CampaignPlanResponse(
                schema_version="1.0.0",
                plan_id=_new_id("plan"),
                campaign_id=campaign_id,
                parent_plan_id=None,
                status="needs_clarification",
                created_at=_utc_now(),
                approved_at=None,
                as_of_date=as_of_date,
                interpreted_goal=None,
                clarifying_questions=questions,
                allocation=None,
                agent_recommendations=[],
                disagreements=[],
                plan_explanation=None,
                metadata=self._build_metadata(contains_simulated),
            )
            plan = CampaignPlanResponse.model_validate(plan.model_dump())
            self._store.save_plan_context(
                PlanContext(
                    plan=plan,
                    goal_text=goal_text,
                    budget_inr=budget_inr,
                    objective=request.objective,
                    constraints=constraints,
                    topics_avoid=list(request.brand_context.topics_avoid) if request.brand_context else [],
                )
            )
            return plan

        return self._generate_draft(
            campaign_id=campaign_id,
            parent_plan_id=None,
            goal_text=goal_text or "",
            budget_inr=budget_inr or 0,
            as_of_date=as_of_date,
            constraints=constraints,
            objective_override=request.objective,
            topics_avoid=list(request.brand_context.topics_avoid) if request.brand_context else [],
            pre_parsed_goal=pre_parsed_goal,
        )

    def get_plan(self, plan_id: str) -> CampaignPlanResponse:
        plan = self._store.get_plan(plan_id)
        if plan is None:
            raise DomainError(
                code="NOT_FOUND",
                message=f"Plan '{plan_id}' was not found.",
                status_code=404,
                details=[{"plan_id": plan_id}],
            )
        return plan

    def clarify_plan(self, plan_id: str, request: PlanClarifyRequest) -> CampaignPlanResponse:
        ctx = self._store.get_plan_context(plan_id)
        if ctx is None:
            raise DomainError(
                code="NOT_FOUND",
                message=f"Plan '{plan_id}' was not found.",
                status_code=404,
                details=[{"plan_id": plan_id}],
            )
        if ctx.plan.status != "needs_clarification":
            raise DomainError(
                code="INVALID_STATE",
                message=f"Cannot clarify a plan in state '{ctx.plan.status}'.",
                status_code=409,
                details=[{"plan_id": plan_id, "current_status": ctx.plan.status}],
            )

        goal_text = request.goal_text if request.goal_text is not None else ctx.goal_text
        budget_inr = request.budget_inr if request.budget_inr is not None else ctx.budget_inr
        constraints = ctx.constraints
        asked_about_creator_id: str | None = None
        unknown_creator_question: ClarifyingQuestion | None = None

        has_unknown_creator_q = any(
            q.question_id == "q_unknown_creator" for q in ctx.plan.clarifying_questions
        )

        for ans in request.answers:
            if (
                ans.question_id == "q_goal"
                and request.goal_text is None
                and (not goal_text or len(goal_text.strip()) < 5)
            ):
                goal_text = ans.answer
            elif ans.question_id == "q_budget" and budget_inr is None:
                parsed = self._llm_client.parse_goal(ans.answer, None)
                if parsed.inferred_budget_inr is not None:
                    budget_inr = parsed.inferred_budget_inr
                else:
                    cleaned = ans.answer.replace(",", "").strip()
                    if cleaned.isdigit() and int(cleaned) > 0:
                        budget_inr = int(cleaned)
            elif ans.question_id == "q_unknown_creator" and has_unknown_creator_q:
                replacement_id = ans.answer.strip()
                if self._store.get_creator(replacement_id) is None:
                    valid_options = [c.creator_id for c in self._store.list_creators()]
                    unknown_creator_question = ClarifyingQuestion(
                        question_id="q_unknown_creator",
                        field_target="constraint",
                        question=(
                            f"Unknown creator ID(s): {replacement_id}. "
                            "Which creator from the catalog did you mean?"
                        ),
                        why_it_matters=(
                            "Refinement cannot proceed with unrecognized creator IDs; "
                            "the previous draft revision was kept unchanged."
                        ),
                        options=valid_options,
                    )
                else:
                    new_excluded = [
                        replacement_id if self._store.get_creator(cid) is None else cid
                        for cid in constraints.excluded_creator_ids
                    ]
                    new_pinned = [
                        replacement_id if self._store.get_creator(cid) is None else cid
                        for cid in constraints.pinned_creator_ids
                    ]
                    replaced_constraint = (
                        new_excluded != constraints.excluded_creator_ids
                        or new_pinned != constraints.pinned_creator_ids
                    )
                    constraints = constraints.model_copy(
                        update={
                            "excluded_creator_ids": sorted(set(new_excluded)),
                            "pinned_creator_ids": sorted(set(new_pinned)),
                        }
                    )
                    if not replaced_constraint:
                        asked_about_creator_id = replacement_id

        questions = self._missing_questions(goal_text, budget_inr)
        # If q_unknown_creator was pending and not yet resolved with a valid ID, keep asking.
        if unknown_creator_question is not None:
            questions.append(unknown_creator_question)
        elif has_unknown_creator_q and not any(
            ans.question_id == "q_unknown_creator" for ans in request.answers
        ):
            existing_q = next(
                q for q in ctx.plan.clarifying_questions if q.question_id == "q_unknown_creator"
            )
            questions.append(existing_q)

        if questions:
            updated = ctx.plan.model_copy(
                update={
                    "clarifying_questions": questions,
                    "created_at": _utc_now(),
                }
            )
            updated = CampaignPlanResponse.model_validate(updated.model_dump())
            self._store.save_plan_context(
                PlanContext(
                    plan=updated,
                    goal_text=goal_text,
                    budget_inr=budget_inr,
                    objective=ctx.objective,
                    constraints=constraints,
                    topics_avoid=ctx.topics_avoid,
                )
            )
            return updated

        return self._generate_draft(
            campaign_id=ctx.plan.campaign_id,
            parent_plan_id=ctx.plan.plan_id,
            goal_text=goal_text or "",
            budget_inr=budget_inr or 0,
            as_of_date=ctx.plan.as_of_date,
            constraints=constraints,
            objective_override=ctx.objective,
            topics_avoid=ctx.topics_avoid,
            asked_about_creator_id=asked_about_creator_id,
        )

    def refine_plan(self, plan_id: str, request: PlanRefineRequest) -> CampaignPlanResponse:
        ctx = self._store.get_plan_context(plan_id)
        if ctx is None:
            raise DomainError(
                code="NOT_FOUND",
                message=f"Plan '{plan_id}' was not found.",
                status_code=404,
                details=[{"plan_id": plan_id}],
            )
        if ctx.plan.status != "draft":
            raise DomainError(
                code="INVALID_STATE",
                message=f"Cannot refine a plan in state '{ctx.plan.status}'.",
                status_code=409,
                details=[{"plan_id": plan_id, "current_status": ctx.plan.status}],
            )

        current_budget = ctx.budget_inr or 0
        parsed = self._llm_client.parse_refinement(request.instruction_text, current_budget)
        overrides = request.parsed_overrides

        new_budget = (
            overrides.budget_inr
            if overrides and overrides.budget_inr is not None
            else (parsed.budget_inr if parsed.budget_inr is not None else current_budget)
        )
        excluded = set(ctx.constraints.excluded_creator_ids) | set(parsed.excluded_creator_ids)
        pinned = set(ctx.constraints.pinned_creator_ids) | set(parsed.pinned_creator_ids)
        if overrides:
            excluded |= set(overrides.excluded_creator_ids)
            pinned |= set(overrides.pinned_creator_ids)

        asked_id = (
            overrides.ask_about_creator_id
            if overrides and overrides.ask_about_creator_id
            else parsed.ask_about_creator_id
        )

        max_posts = (
            overrides.max_posts_per_creator
            if overrides and overrides.max_posts_per_creator is not None
            else (
                parsed.max_posts_per_creator
                if parsed.max_posts_per_creator is not None
                else ctx.constraints.max_posts_per_creator
            )
        )
        max_creators = (
            overrides.max_creators
            if overrides and overrides.max_creators is not None
            else ctx.constraints.max_creators
        )
        objective_override = (
            _infer_objective_from_instruction(request.instruction_text) or ctx.objective
        )
        new_constraints = ctx.constraints.model_copy(
            update={
                "excluded_creator_ids": sorted(excluded),
                "pinned_creator_ids": sorted(pinned),
                "max_posts_per_creator": max_posts,
                "max_creators": max_creators,
            }
        )

        # Validate every referenced creator ID against the catalog BEFORE creating a revision.
        referenced_ids = sorted(excluded | pinned | ({asked_id} if asked_id else set()))
        unknown_ids = [cid for cid in referenced_ids if self._store.get_creator(cid) is None]
        if unknown_ids:
            valid_options = [c.creator_id for c in self._store.list_creators()]
            clarify = CampaignPlanResponse(
                schema_version="1.0.0",
                plan_id=_new_id("plan"),
                campaign_id=ctx.plan.campaign_id,
                parent_plan_id=ctx.plan.plan_id,
                status="needs_clarification",
                created_at=_utc_now(),
                approved_at=None,
                as_of_date=ctx.plan.as_of_date,
                interpreted_goal=ctx.plan.interpreted_goal,
                clarifying_questions=[
                    ClarifyingQuestion(
                        question_id="q_unknown_creator",
                        field_target="constraint",
                        question=(
                            f"Unknown creator ID(s): {', '.join(unknown_ids)}. "
                            "Which creator from the catalog did you mean?"
                        ),
                        why_it_matters=(
                            "Refinement cannot proceed with unrecognized creator IDs; "
                            "the previous draft revision was kept unchanged."
                        ),
                        options=valid_options,
                    )
                ],
                allocation=None,
                agent_recommendations=[],
                disagreements=[],
                plan_explanation=None,
                metadata=ctx.plan.metadata,
            )
            clarify = CampaignPlanResponse.model_validate(clarify.model_dump())
            # Persist pending budget/objective/constraints (with unknown ID marker) so
            # clarify_plan can apply the exact pin/exclude/budget when answered.
            self._store.save_plan_context(
                PlanContext(
                    plan=clarify,
                    goal_text=ctx.goal_text,
                    budget_inr=new_budget,
                    objective=objective_override,
                    constraints=new_constraints,
                    topics_avoid=ctx.topics_avoid,
                )
            )
            return clarify

        return self._generate_draft(
            campaign_id=ctx.plan.campaign_id,
            parent_plan_id=ctx.plan.plan_id,
            goal_text=ctx.goal_text or "",
            budget_inr=new_budget,
            as_of_date=ctx.plan.as_of_date,
            constraints=new_constraints,
            objective_override=objective_override,
            topics_avoid=ctx.topics_avoid,
            asked_about_creator_id=asked_id,
        )

    def approve_plan(self, plan_id: str, request: PlanApproveRequest) -> CampaignPlanResponse:
        del request  # Optional metadata reserved for future audit log persistence.
        ctx = self._store.get_plan_context(plan_id)
        if ctx is None:
            raise DomainError(
                code="NOT_FOUND",
                message=f"Plan '{plan_id}' was not found.",
                status_code=404,
                details=[{"plan_id": plan_id}],
            )
        if ctx.plan.status != "draft":
            raise DomainError(
                code="INVALID_STATE",
                message=f"Cannot approve a plan in state '{ctx.plan.status}'.",
                status_code=409,
                details=[{"plan_id": plan_id, "current_status": ctx.plan.status}],
            )

        approved = ctx.plan.model_copy(
            update={
                "status": "approved",
                "approved_at": _utc_now(),
            }
        )
        approved = CampaignPlanResponse.model_validate(approved.model_dump())
        self._store.save_plan_context(
            PlanContext(
                plan=approved,
                goal_text=ctx.goal_text,
                budget_inr=ctx.budget_inr,
                objective=ctx.objective,
                constraints=ctx.constraints,
                topics_avoid=ctx.topics_avoid,
            )
        )
        return approved
