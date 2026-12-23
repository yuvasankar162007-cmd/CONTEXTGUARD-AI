---
name: incident-context-review
description: Playbook for investigating historical Confluence incidents, explaining risk assessments, and guiding safeguard subtask creation.
---

# ContextGuard AI — Incident Context Review Skill

Follow this structured procedure when assisting developers with change readiness:

1. **Discover Historical Incidents (`find-historical-incidents`)**:
   Use `find-historical-incidents` when the user wants to search approved historical Confluence incidents by keyword, component, or category before or alongside an assessment.
2. **Assess Current Jira Issue (`assess-jira-issue`)**:
   Use `assess-jira-issue` with the issue key from `payload.context.jira.issueKey` or from the user's request to match the Jira issue against approved historical incidents and record an assessment.
3. **Inspect Stored Assessment Evidence (`retrieve-assessment-evidence`)**:
   Use `retrieve-assessment-evidence` to fetch the latest recorded assessment, matched signals, historical prevention measures, and information gaps for an issue without re-running analysis.
4. **Generate Safeguard Checklist (`generate-safeguard-checklist`)**:
   Use `generate-safeguard-checklist` to produce practical preventive checklist items derived from matched historical incidents. Present the checklist to the user and ask for explicit confirmation before modifying Jira.
5. **Create Approved Subtasks (`create-safeguard-subtasks`)**:
   Only use `create-safeguard-subtasks` with `confirmCreate: true` after the user explicitly reviews and confirms the safeguard titles to create as Jira subtasks under the parent issue.

## Safety & Accuracy Rules
- Never invent incidents, root causes, Confluence links, or probabilities.
- Never present deterministic match scores as failure probabilities or claim a change is guaranteed safe.
- Always report errors or permission denials truthfully.
