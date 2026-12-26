import { ApiClient } from "@/lib/api-client";
import type { ApiResult } from "@/types/api";

export interface WorkspaceUser {
  id: string;
  email: string;
  display_name: string;
  account_status: string;
  created_at: string;
  updated_at: string;
}

export interface AuthSessionResponse {
  user: WorkspaceUser;
  csrf_token?: string | null;
}

export interface WorkspaceCampaignSummary {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  latest_version_number: number;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceCampaignListResponse {
  items: WorkspaceCampaignSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface WorkspaceRunSummary {
  id: string;
  campaign_id?: string | null;
  version_number?: number | null;
  plan_id?: string | null;
  run_type: string;
  execution_status: string;
  output_schema_version: string;
  model_metadata: Record<string, unknown>;
  input_preview?: string | null;
  budget_inr?: number | null;
  created_at: string;
  completed_at?: string | null;
}

export interface WorkspaceRunDetail extends WorkspaceRunSummary {
  original_input_snapshot: Record<string, unknown>;
  complete_result_snapshot: Record<string, unknown>;
}

export interface WorkspaceRunListResponse {
  items: WorkspaceRunSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface WorkspaceActivityItem {
  id: string;
  entity_type: string;
  entity_id?: string | null;
  action: string;
  minimal_metadata: Record<string, unknown>;
  created_at: string;
}

export interface WorkspaceActivityListResponse {
  items: WorkspaceActivityItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface WorkspaceVersionDiff {
  campaign_id: string;
  from_version: number;
  to_version: number;
  from_run: WorkspaceRunDetail;
  to_run: WorkspaceRunDetail;
  budget_delta_inr?: number | null;
  spend_delta_inr?: number | null;
  expected_views_p50_delta?: number | null;
  cpv_delta_inr?: number | null;
  added_creators: string[];
  removed_creators: string[];
  changed_post_counts: Array<{ creator_id: string; from_posts: number; to_posts: number }>;
  model_metadata_changed: boolean;
}

const defaultClient = new ApiClient();

export const workspaceApi = {
  me(): Promise<ApiResult<AuthSessionResponse>> {
    return defaultClient.request<AuthSessionResponse>("/api/v1/auth/me", { method: "GET" });
  },
  register(payload: {
    email: string;
    password: string;
    display_name?: string;
  }): Promise<ApiResult<AuthSessionResponse>> {
    return defaultClient.request<AuthSessionResponse>("/api/v1/auth/register", {
      method: "POST",
      body: payload,
    });
  },
  login(payload: { email: string; password: string }): Promise<ApiResult<AuthSessionResponse>> {
    return defaultClient.request<AuthSessionResponse>("/api/v1/auth/login", {
      method: "POST",
      body: payload,
    });
  },
  logout(): Promise<ApiResult<{ status: string }>> {
    return defaultClient.request<{ status: string }>("/api/v1/auth/logout", { method: "POST" });
  },
  listCampaigns(limit = 20, offset = 0): Promise<ApiResult<WorkspaceCampaignListResponse>> {
    return defaultClient.request<WorkspaceCampaignListResponse>(
      `/api/v1/workspace/campaigns?limit=${limit}&offset=${offset}`,
      { method: "GET" },
    );
  },
  renameCampaign(campaignId: string, title: string): Promise<ApiResult<WorkspaceCampaignSummary>> {
    return defaultClient.request<WorkspaceCampaignSummary>(
      `/api/v1/workspace/campaigns/${encodeURIComponent(campaignId)}`,
      { method: "PATCH", body: { title } },
    );
  },
  deleteCampaign(campaignId: string): Promise<ApiResult<{ status: string }>> {
    return defaultClient.request<{ status: string }>(
      `/api/v1/workspace/campaigns/${encodeURIComponent(campaignId)}`,
      { method: "DELETE" },
    );
  },
  listVersions(campaignId: string): Promise<ApiResult<WorkspaceRunSummary[]>> {
    return defaultClient.request<WorkspaceRunSummary[]>(
      `/api/v1/workspace/campaigns/${encodeURIComponent(campaignId)}/versions`,
      { method: "GET" },
    );
  },
  getVersion(campaignId: string, versionNumber: number): Promise<ApiResult<WorkspaceRunDetail>> {
    return defaultClient.request<WorkspaceRunDetail>(
      `/api/v1/workspace/campaigns/${encodeURIComponent(campaignId)}/versions/${versionNumber}`,
      { method: "GET" },
    );
  },
  compareVersions(
    campaignId: string,
    fromV: number,
    toV: number,
  ): Promise<ApiResult<WorkspaceVersionDiff>> {
    return defaultClient.request<WorkspaceVersionDiff>(
      `/api/v1/workspace/campaigns/${encodeURIComponent(campaignId)}/compare?from_v=${fromV}&to_v=${toV}`,
      { method: "GET" },
    );
  },
  listHistory(limit = 30, offset = 0): Promise<ApiResult<WorkspaceRunListResponse>> {
    return defaultClient.request<WorkspaceRunListResponse>(
      `/api/v1/workspace/history?limit=${limit}&offset=${offset}`,
      { method: "GET" },
    );
  },
  listActivity(limit = 30, offset = 0): Promise<ApiResult<WorkspaceActivityListResponse>> {
    return defaultClient.request<WorkspaceActivityListResponse>(
      `/api/v1/workspace/activity?limit=${limit}&offset=${offset}`,
      { method: "GET" },
    );
  },
  exportData(): Promise<ApiResult<Record<string, unknown>>> {
    return defaultClient.request<Record<string, unknown>>("/api/v1/workspace/export", {
      method: "GET",
    });
  },
};
