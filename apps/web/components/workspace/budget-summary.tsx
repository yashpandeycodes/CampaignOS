"use client";

import { Info, Wallet } from "lucide-react";
import { BudgetAllocationBar } from "@/components/workspace/budget-allocation-bar";
import {
  Alert,
  EmptyState,
  Panel,
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
} from "@/components/ui";
import { formatInr, formatPercent } from "@/lib/formatters";
import type { AllocationResult } from "@/types/contracts";

export interface BudgetSummaryProps {
  allocation: AllocationResult | null | undefined;
  selectedCreatorId: string | null;
  onSelectCreator: (creatorId: string | null) => void;
}

export function BudgetSummary({
  allocation,
  selectedCreatorId,
  onSelectCreator,
}: BudgetSummaryProps) {
  if (!allocation) {
    return (
      <Panel padding="md" className="sm:p-6">
        <EmptyState
          headingAs="h2"
          icon={<Wallet className="h-5 w-5" aria-hidden="true" />}
          title="Budget allocation unavailable"
          description="This plan does not contain an allocation breakdown yet."
        />
      </Panel>
    );
  }

  const allocatedPct =
    Number.isFinite(allocation.budget_inr) &&
    Number.isFinite(allocation.total_spend_inr) &&
    allocation.budget_inr > 0
      ? Math.min(100, Math.max(0, (allocation.total_spend_inr / allocation.budget_inr) * 100))
      : null;

  return (
    <Panel padding="md" className="sm:p-6" aria-labelledby="budget-summary-heading">
      <PanelHeader>
        <PanelTitle as="h2" id="budget-summary-heading">
          Budget summary & allocation
        </PanelTitle>
        <PanelDescription>
          Authoritative spend split returned by the backend optimizer ({allocation.optimizer_status}
          ). Draft allocations do not commit or transfer funds.
        </PanelDescription>
      </PanelHeader>

      <PanelContent className="space-y-5">
        {allocation.allocations.length === 0 || allocation.total_spend_inr <= 0 ? (
          <Alert
            variant="info"
            icon={<Info className="mt-0.5 h-4 w-4 shrink-0 text-info-text" aria-hidden="true" />}
            title="Zero creator posts allocated"
            description={`Optimizer finished with status ${allocation.optimizer_status} and ${formatInr(allocation.total_spend_inr)} spent across ${allocation.allocations.length} creators (${formatInr(allocation.unallocated_budget_inr)} unallocated).`}
          />
        ) : null}

        <div className="grid grid-cols-1 gap-3 min-[390px]:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
            <p className="text-xs text-muted-text">Total budget</p>
            <p className="mt-1 tabular-nums text-base font-semibold text-foreground sm:text-lg">
              {formatInr(allocation.budget_inr)}
            </p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
            <p className="text-xs text-muted-text">Allocated spend</p>
            <p className="mt-1 tabular-nums text-base font-semibold text-foreground sm:text-lg">
              {formatInr(allocation.total_spend_inr)}
            </p>
            {allocatedPct !== null ? (
              <p className="mt-0.5 tabular-nums text-xs text-muted-text">
                {formatPercent(allocatedPct)} of budget
              </p>
            ) : null}
          </div>

          <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
            <p className="text-xs text-muted-text">Unallocated</p>
            <p className="mt-1 tabular-nums text-base font-semibold text-foreground sm:text-lg">
              {formatInr(allocation.unallocated_budget_inr)}
            </p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-border bg-subtle p-3.5">
            <p className="text-xs text-muted-text">Selected creators</p>
            <p className="mt-1 tabular-nums text-base font-semibold text-foreground sm:text-lg">
              {allocation.allocations.length}
            </p>
          </div>
        </div>

        <BudgetAllocationBar
          budgetInr={allocation.budget_inr}
          totalSpendInr={allocation.total_spend_inr}
          unallocatedBudgetInr={allocation.unallocated_budget_inr}
          allocations={allocation.allocations}
          selectedCreatorId={selectedCreatorId}
          onSelectCreator={onSelectCreator}
        />
      </PanelContent>
    </Panel>
  );
}
