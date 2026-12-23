# ContextGuard AI

> **Turn Yesterday's Failures into Tomorrow's Safeguards.**  
> *Incident-Informed Change Intelligence & Release Readiness Platform for Atlassian Forge (Jira Cloud + Confluence Cloud + Rovo)*

ContextGuard AI connects historical production incidents documented in **Confluence Cloud** with active software development tasks in **Jira Cloud**. It extracts structured incident records without fabricating missing details, runs an explainable deterministic matching engine across six weighted signals, produces traceable risk assessments, creates confirmed preventive Jira subtasks with full audit logging, and integrates natively with **Atlassian Rovo** (`rovo:agent`, `rovo:skill`, `action`, `rovo:mcp`).

---

## Key Capabilities

1. **Multi-App Atlassian Forge Architecture**
   - Jira Cloud configured as the primary required product (`jira:globalPage` + `jira:issuePanel`) and Confluence Cloud as the optional companion product (`confluence: { required: false }`).
   - All Atlassian REST calls run via `api.asUser()` with least-privilege OAuth scopes (`storage:app`, `read:jira-work`, `write:jira-work`, `read:page:confluence`).
2. **Historical Incident Intelligence (`src/backend/incidents/`)**
   - Import Confluence pages by URL or numeric page ID (`GET /wiki/api/v2/pages/{id}?body-format=storage`).
   - Deterministically parse structured sections (`Affected Service`, `Affected Component`, `Category`, `Severity`, `Failure Trigger`, `Root Cause`, `Impact`, `Detection Method`, `Resolution`, `Prevention Measures`, `Technical Keywords`).
   - **Never invents missing root causes or prevention measures**—omitted fields remain blank and are flagged for human review before approval.
   - Searchable Incident Library with component, category, and status filters, edit/approve/archive/delete workflows, and optional clearly-labeled `SYNTHETIC DEMO` evaluation records.
3. **Deterministic Context Matching & Risk Assessment (`src/backend/intelligence/`)**
   - Evaluates Jira issues (`GET /rest/api/3/issue/{issueKey}` + related unresolved JQL search via `GET /rest/api/3/search/jql`) against approved incidents across 6 configurable weighted signals: Component, Service, Technical Keywords, Failure Trigger, Description/Root Cause, and Prevention Conditions.
   - Classifies matches as **Strong Match**, **Moderate Match**, **Weak Match**, or **No Relevant Match Found**.
   - Produces traceable assessment outcomes (**REVIEW REQUIRED**, **ADDITIONAL INFORMATION NEEDED**, **NO RELEVANT PATTERN FOUND**) without arbitrary risk percentages or safety guarantees.
4. **Prevention Action Engine & Audit Trail (`src/backend/safeguards/`)**
   - Generates editable safeguard checklists grounded in matched incident prevention measures.
   - Requires explicit user confirmation and verifies Jira `CREATE_ISSUES` permission (`GET /rest/api/3/mypermissions`) before creating linked Jira subtasks (`POST /rest/api/3/issue`).
   - Records immutable audit entries in Forge Storage (`@forge/kvs`).
5. **Atlassian Rovo AI & MCP (`manifest.yml`, `src/backend/rovo/`, `agent/skills/`)**
   - `rovo:agent` (`contextguard-rovo-agent`), `rovo:skill` (`incident-context-review`), 5 guarded `action` modules (4 read-only `GET`, 1 confirmation-gated `CREATE`), and `rovo:mcp` tool exposure.
6. **Enterprise Atlaskit Custom UI (`src/frontend/`)**
   - Built with React 18, TypeScript, Vite (`base: './'`), `@forge/bridge`, `@atlaskit/css-reset`, `@atlaskit/tokens` (`view.theme.enable()`), and Atlaskit UI components.
   - Adapts automatically between the compact **Jira Issue Panel** and the 6-tab **Global Page** (`Overview`, `Incident Library`, `Risk Assessments`, `Prevention Actions`, `Rovo Assistant`, `Settings`).

---

## Project Structure

```
contextguard-ai/
├── manifest.yml                          # Forge multi-app manifest, entities, Rovo & MCP modules
├── package.json                          # Backend & test dependencies + @forge/cli
├── tsconfig.json
├── vitest.config.ts
├── agent/skills/incident-context-review/
│   └── SKILL.md                          # Rovo skill playbook
├── src/
│   ├── index.ts                          # Forge entry point (resolver handler + Rovo actions)
│   ├── shared/                           # Shared TypeScript types & constants
│   ├── backend/
│   │   ├── confluence/                   # Confluence REST v2 client (asUser + retry/backoff)
│   │   ├── jira/                         # Jira REST v3 client (asUser + permissions + subtasks)
│   │   ├── incidents/                    # Structured extractor & Incident Library service
│   │   ├── intelligence/                 # 6-signal deterministic matcher & risk assessor
│   │   ├── safeguards/                   # Checklist application & audit trail service
│   │   ├── rovo/                         # 5 Forge Rovo action handlers
│   │   ├── storage/                      # @forge/kvs Custom Entity Store repository
│   │   ├── resolvers/                    # @forge/resolver endpoints for Custom UI
│   │   └── utils/                        # Text/ADF/XHTML parsing, validation, retry helpers
│   └── frontend/                         # React + TypeScript + Atlaskit Custom UI
│       ├── components/                   # IssuePanelView, EvidenceCard, Modals, Lozenges
│       ├── pages/                        # 6 enterprise workspace pages
│       ├── services/                     # Typed @forge/bridge client
│       ├── hooks/
│       └── styles/
├── tests/
│   ├── unit/                             # Extractor, validation, matcher, assessor, safeguards
│   └── integration/                      # Mocked end-to-end Atlassian & Rovo action flows
└── docs/
    ├── architecture.md
    ├── setup.md
    └── demo-guide.md
```

---

## Documentation

- [Architecture Documentation](docs/architecture.md)
- [Environment & Deployment Setup](docs/setup.md)
- [Product Demonstration Guide](docs/demo-guide.md)

---

## Quick Verification Commands

```powershell
npm.cmd run build    # Typechecks backend & frontend and builds src/frontend/dist
npm.cmd test         # Runs Vitest unit and mocked integration tests
```

---

## Feature Verification Report

| Capability | Status | Verification Notes |
|---|---|---|
| Forge Manifest (`jira:globalPage`, `jira:issuePanel`, `rovo:agent`, `rovo:skill`, `rovo:mcp`, `action`, `storage.entities`, scopes) | **Implemented & Schema-Validated** | Validated with `0` errors via `@forge/manifest` `validate()`. Requires `forge register` / `forge deploy` with Atlassian account and Node `^22.23.4 \|\| ^24.22.1 \|\| >=26.12.1` for `@forge/cli@16.2.0`. |
| Custom UI Frontend (React + TypeScript + Atlaskit) | **Implemented & Built** | Compiled cleanly with `tsc --noEmit` and `vite build` into `src/frontend/dist`. Live browser rendering inside Jira iframe requires deployment to an Atlassian Cloud site. |
| Historical Incident Extraction & Library CRUD | **Implemented & Tested** | Deterministic extraction, validation, search/filtering, and `@forge/kvs` persistence verified via unit and mocked integration tests. |
| Context Matching & Risk Assessment Engine | **Implemented & Tested** | 6-signal weighted deterministic matcher, outcome rules, safety notices, and information-gap detection verified via unit tests. |
| Prevention Checklist & Jira Subtask Creation | **Implemented & Tested (Mocked Jira)** | Permission checks, subtask payload formatting, partial failure handling, and audit trail verified against mocked Jira REST v3 adapter. Live Jira site execution not run in this environment. |
| Confluence Page Import (`GET /wiki/api/v2/pages/{id}`) | **Implemented & Tested (Mocked Confluence)** | URL/ID parsing, storage-format parsing, and 403/404/429 handling verified against mocked Confluence REST v2 adapter. Live Confluence site execution not run in this environment. |
| Rovo Agent, Skill, Actions & MCP | **Implemented & Tested (Mocked Adapters)** | All 5 action handlers and confirmation guard verified in `tests/integration/rovo-actions.test.ts`; manifest schema validated. Live Rovo Chat invocation requires deployment to an Atlassian site with Rovo enabled. |
| Teamwork Graph Integration | **Not Configured (Optional)** | Not enabled in `manifest.yml` because Teamwork Graph object scopes require site-level Teamwork Graph availability; surfaced honestly in Settings Diagnostics. |

---

## Known Limitations

1. **Live Atlassian Cloud Deployment Not Executed Locally**: Without an authenticated Atlassian Cloud site and `forge login`/`forge deploy`, Jira/Confluence/Rovo calls are verified against unit and mocked integration tests rather than a live tenant.
2. **CLI Node.js Version Requirement**: `@forge/cli@16.2.0` enforces Node.js `^22.23.4 || ^24.22.1 || >=26.12.1`. On Node.js `v24.21.0`, manifest validation was executed directly via `@forge/manifest`, while `forge deploy`/`forge tunnel` require updating Node.js to `>=24.22.1` (or `22.23.4+`).
3. **Deterministic Extraction Boundaries**: Unstructured Confluence pages without recognizable headings or label-value lines will populate `technicalKeywords` and leave unextracted sections (such as `rootCause` or `preventionMeasures`) empty for human review rather than guessing.
4. **Confluence Multi-App Authorization**: Installing the app in Jira does not grant Confluence API access until Confluence compatibility is enabled/installed on the site and the active user holds page read permissions.
