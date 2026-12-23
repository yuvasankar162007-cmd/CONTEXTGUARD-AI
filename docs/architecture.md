# ContextGuard AI — Architecture Documentation

## Overview

ContextGuard AI is an Atlassian Forge application built with **React + TypeScript + Atlaskit Custom UI** on the frontend and **TypeScript Forge Functions** on the backend, persisting structured intelligence in **Forge Storage (`@forge/kvs` Custom Entity Store)**.

```
+-------------------------------------------------------------------+
|                     Atlassian Cloud Site                          |
|  Jira Cloud (Primary: required)   Confluence Cloud (optional)     |
|                                                                   |
|  +-----------------------+       +-----------------------------+  |
|  | jira:globalPage       |       | jira:issuePanel             |  |
|  | (6-Screen SaaS App)   |       | (Compact Issue Context UI)  |  |
|  +-----------+-----------+       +--------------+--------------+  |
|              |                                  |                 |
|              +----------------+-----------------+                 |
|                               | @forge/bridge invoke()            |
|                               v                                   |
|  +-------------------------------------------------------------+  |
|  |           Forge Backend (src/index.ts / Node.js 22)         |  |
|  |  - @forge/resolver (UI RPC)                                 |  |
|  |  - IncidentService & Extractor (Confluence v2 asUser)       |  |
|  |  - Deterministic Context Matcher (6 weighted signals)       |  |
|  |  - Evidence-Based Risk Assessor                             |  |
|  |  - SafeguardService (Permissions + Subtasks + Audit Trail)  |  |
|  |  - Rovo Actions (4 GET read-only + 1 CREATE guarded)        |  |
|  +------+---------------------+------------------------+-------+  |
|         |                     |                        |          |
|         v                     v                        v          |
|  Jira REST API v3     Confluence REST API v2    Forge Storage     |
|  (api.asUser)         (api.asUser)              (@forge/kvs)      |
+-------------------------------------------------------------------+
```

## Multi-App Compatibility & Least-Privilege Security

- **Primary & Companion Apps**: Declared in `manifest.yml` under `app.compatibility` with `jira: { required: true }` and `confluence: { required: false }`. Installing in Jira does not automatically grant Confluence access until Confluence is linked and the active user holds page read permissions.
- **User-Delegated Authorization (`api.asUser()`)**: Every Jira and Confluence REST call runs under the calling user's session via `@forge/api`'s `api.asUser()`.
- **Requested Scopes**:
  - `storage:app` — Forge Storage & Custom Entity Store
  - `read:jira-work` — Read Jira issues, project issue type metadata, permissions, and related unresolved JQL search
  - `write:jira-work` — Create confirmed safeguard subtasks only after explicit user approval
  - `read:page:confluence` — Fetch explicit user-selected Confluence incident pages (`GET /wiki/api/v2/pages/{id}?body-format=storage`)
- **Zero External LLM Dependencies**: Extraction and matching are 100% deterministic in Forge functions; conversational assistance is provided natively via Atlassian Rovo (`rovo:agent`, `rovo:skill`, `action`, and `rovo:mcp`).

## Forge Storage Schema (`@forge/kvs`)

### Custom Entities (`manifest.yml` -> `app.storage.entities`)
1. **`incident`**: Indexed by `status`, `affectedComponent`, `category`, `sourcePageId`, and composite `(status, updatedAt)`. Stores structured incident metadata, source URL, page ID, and extraction metadata (`isSynthetic` flag distinguishes demo records from real imports).
2. **`assessment`**: Indexed by `issueKey`, `projectKey`, `outcome`, and composite `(issueKey, assessedAt)`. Stores deterministic matching results, matched signals, explanations, and suggested safeguards.
3. **`audit`**: Indexed by `issueKey`, `assessmentId`, and composite `(issueKey, createdAt)`. Stores user safeguard decisions, created Jira subtask keys, and any partial failures.

### Key-Value Entries
- `contextguard:settings:v1`: Configurable matching weights and strength thresholds.
- `contextguard:sync-metadata:v1`: Last import/assessment/subtask timestamps and record counts.
- `contextguard:index:*`: Ordered ID indexes for deterministic pagination and listing.

## Deterministic Context Matching & Assessment Design

1. **6 Weighted Matching Signals** (default weights sum to 100, user-configurable):
   - Component Similarity (25)
   - Technical Keywords (25)
   - Service Similarity (15)
   - Failure Trigger Similarity (15)
   - Issue Description & Root Cause Overlap (10)
   - Documented Prevention Conditions (10)
2. **Match Labels**: `Strong Match` (>=60), `Moderate Match` (>=35), `Weak Match` (>=18), `No Relevant Match Found` (<18).
3. **Outcomes**:
   - `REVIEW REQUIRED`: Potentially relevant historical failure patterns exist.
   - `ADDITIONAL INFORMATION NEEDED`: Issue description/components are too sparse, the incident library is empty, or matched incidents lack documented root cause/prevention measures.
   - `NO RELEVANT PATTERN FOUND`: No matching indexed incident was identified. Always paired with an explicit notice that absence of matches does not prove safety.

## Rovo AI & Optional Capabilities

- **Rovo Agent (`contextguard-rovo-agent`)**: Bound to `incident-context-review` (`rovo:skill`) and 5 `action` modules (`find-historical-incidents`, `assess-jira-issue`, `retrieve-assessment-evidence`, `generate-safeguard-checklist`, and `create-safeguard-subtasks`).
- **Rovo MCP (`rovo:mcp`)**: Exposes the 5 Forge actions as MCP tools (`contextguard-mcp-server`).
- **Teamwork Graph (Optional / Not Configured)**: Not enabled by default because Teamwork Graph object scopes (`read:graph:issue:jira`, `read:graph:page:confluence`) require site-level Teamwork Graph availability. Reported transparently in Settings Diagnostics.
