import { ArrowRight, ArrowUpRight, TrendingUp, ChartNoAxesColumnIncreasing, ShieldCheck } from "lucide-react";
import type { AgentName, CampaignPlanResponse } from "@/types/contracts";
import type { CampaignPredictionViewModel } from "@/lib/prediction-adapter";
import { formatVerdictMeta, type SpecialistAssessmentViewModel } from "@/lib/specialist-adapter";
import { formatInr, formatObjectiveLabel } from "@/lib/formatters";

const specialists = [
  ["trend_scout","Trend Scout","Topic momentum",TrendingUp],
  ["influencer_intel","Influencer Intel","Creator performance",ChartNoAxesColumnIncreasing],
  ["campaign_auditor","Campaign Auditor","Content suitability",ShieldCheck],
] as const;

interface Props {
  plan: CampaignPlanResponse;
  brief: string;
  forecasts: CampaignPredictionViewModel;
  review: SpecialistAssessmentViewModel;
  selected: string | null;
  choose: (id:string)=>void;
  inspect: (id:string)=>void;
  evidence: (id:string, agent?:AgentName)=>void;
}

const number = (n:number | null)=>n == null ? "Unavailable" : n.toLocaleString("en-IN");

export function AetherFlow({plan,brief,forecasts,review,selected,choose,inspect,evidence}:Props) {
  const rows = forecasts.creator_predictions;
  const row = rows.find(r=>r.creator_id===selected) ?? rows[0];
  const creator = review.creators.find(c=>c.creator_id===row?.creator_id);
  const budget = plan.allocation;
  const item = budget?.allocations.find(a=>a.creator_id===row?.creator_id);
  const meta = plan.metadata;
  if (!row || !budget || !item) return null;
  const range = row.expected_views;
  const valid = !["invalid","missing"].includes(row.interval_state);
  return <section className="ae-flow" aria-label="Campaign decision steps">
    <div className="ae-hero">
      <div className="ae-step"><span>01</span>Brief · {plan.status}{meta.data_contains_simulated_fields ? " · Simulated data" : ""}</div>
      <h2>{plan.interpreted_goal?.summary || brief}</h2>
      <p>{formatInr(budget.budget_inr)} budget · {formatObjectiveLabel(budget.objective_used)}</p>
    </div>
    <div className="ae-panel">
      <div className="ae-head">
        <div className="ae-step"><span>02</span>ML forecast</div>
        <select aria-label="Forecast creator" value={row.creator_id} onChange={e=>choose(e.target.value)}>
          {rows.map(r=><option key={r.creator_id} value={r.creator_id}>{r.display_alias} · {r.creator_id}</option>)}
        </select>
      </div>
      <div className="ae-path">
        <div><strong>Creator history</strong><p>{row.has_no_historical_posts ? "Cold start · No eligible posts" : row.sample_size_posts == null ? "History unavailable" : number(row.sample_size_posts)+" posts in sample"}</p>
        {row.baseline_recent_avg_views != null && !row.has_no_historical_posts && <p>Recent average · {number(row.baseline_recent_avg_views)}</p>}</div>
        <ArrowRight aria-hidden="true"/>
        <div><strong>{meta.ml_is_mock ? "Mock forecast" : meta.ml_model_name}</strong>
        <p>{valid ? "Low "+number(range.low)+" · High "+number(range.high) : "Range unavailable"}</p></div>
        <ArrowRight aria-hidden="true"/>
        <button type="button" onClick={()=>inspect(row.creator_id)}>P50 views · {row.posts_allocated} {row.posts_allocated===1?"post":"posts"} <ArrowUpRight size={16} aria-hidden="true"/><b>{valid ? number(range.p50) : "Unavailable"}</b></button>
      </div>
      {!meta.ml_is_mock && /catboost/i.test(meta.ml_model_name) && <p className="mt-2">Training inputs · Mean and median views on up to five recent posts, total history count, weekday, topic and format.</p>}
    </div>
    <div className="ae-panel">
      <div className="ae-step"><span>03</span>Specialist review</div>
      <div className="ae-agents">{specialists.map(([key,label,subject,Icon])=>{
        const opinions=creator?.recommendations_by_agent[key] ?? [];
        const verdicts=[...new Set(opinions.map(o=>formatVerdictMeta(o.verdict).label))];
        return <button type="button" key={key} disabled={!opinions.length} onClick={()=>evidence(row.creator_id,key)}>
          <Icon className="ae-icon" aria-hidden="true"/>
          <span><strong>{label}</strong><small>{subject}</small><em>{verdicts.join(" · ") || "No assessment"}</em></span>
        </button>;
      })}</div>
      <div className="ae-check"><span>Conflict check · {creator?.disagreements.length ? creator.disagreements.map(d=>d.resolution).join(" ") : "No disagreement reported for this creator"}</span>
        {creator && <button type="button" onClick={()=>evidence(row.creator_id)}>Inspect evidence ↗</button>}
      </div>
    </div>
    <div className="ae-panel ae-final">
      <div className="ae-step"><span>04</span>Budget allocation</div>
      <div><strong>{budget.optimizer_status==="mock_heuristic"?"Mock allocation":"OR-Tools"} · {formatInr(item.total_cost_inr)}</strong><p>{item.selection_reason}</p></div>
      <a href="#ae-review">Review decision ↓</a>
    </div>
  </section>;
}
