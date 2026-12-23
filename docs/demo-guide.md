# ContextGuard AI — Product Demonstration Guide

## Tagline
> *"Turn Yesterday's Failures into Tomorrow's Safeguards."*

## 1. Preparing Demonstration Data

### Option A: Live Confluence Postmortem Import (Recommended for Connected Sites)
1. Create a Confluence page in your site with structured sections:
   - `Affected Service: Billing Service`
   - `Affected Component: Payment Gateway`
   - `Category: Concurrency & Idempotency`
   - `Severity: Critical`
   - `## Failure Trigger`: *Automatic HTTP retry loop executed on 504 timeout without idempotency key persistence.*
   - `## Root Cause`: *Retry worker re-dispatched charge requests after downstream processor already committed the initial charge.*
   - `## Prevention Measures`:
     - *Enforce deterministic idempotency key generation prior to payment retry*
     - *Cap retry attempts with jittered exponential backoff*
     - *Add integration tests simulating 504 timeout after charge commit*
2. Open **Apps -> ContextGuard AI -> Incident Library**.
3. Click **Import from Confluence**, paste the Confluence page URL or numeric page ID, and click **Fetch & Extract Incident**.
4. Review the extracted fields (note that any omitted sections remain blank rather than invented) and click **Save & Approve for Matching**.

### Option B: Clearly-Labeled Synthetic Demo Records
If your evaluation site does not yet have postmortems in Confluence:
1. Open **Incident Library** and click **Load Synthetic Demo Incidents**.
2. Three records marked with a **`SYNTHETIC DEMO`** badge are loaded (covering Payment Retries/Idempotency, Database Migration Locks, and OAuth Permission Cache Invalidation).
3. You can remove all synthetic records anytime via **Clear Synthetic Demo Data** in Incident Library or Settings.

---

## 2. Jira Issue Panel Walkthrough

1. Create or open a Jira Story in your project (e.g., `PAY-142`):
   - **Summary**: `Implement automatic payment retry functionality`
   - **Component**: `Payment Gateway`
   - **Description**: `Add automatic retry logic in Billing Service when Payment Gateway returns 504 timeouts.`
2. Open the **ContextGuard AI** panel in the Jira issue view.
3. Click **Check Context**.
4. Observe:
   - **Outcome**: `REVIEW REQUIRED`
   - **Match Strength**: `Strong Match` (with weighted signal breakdown across Component, Service, Keywords, Failure Trigger, Description, and Prevention Conditions).
   - **Original Confluence Reference**: Clickable link back to the source page.
   - **Safety Notice**: Explicit statement that the score is a deterministic similarity indicator (not a probability) and does not guarantee safety.
5. Click **Create Subtasks** (or **APPLY SAFEGUARD CHECKLIST** in the Global Page), review/edit the checklist items, check the explicit confirmation box, and click **Create Jira Subtask(s)**.
6. Verify the newly linked Jira subtasks under the parent issue and inspect the recorded entry under **Prevention Actions -> Audit Trail**.

---

## 3. Rovo AI Agent Walkthrough

1. Open **Atlassian Rovo Chat** inside Jira and select **ContextGuard AI**.
2. Try prompts such as:
   - *"Assess the current Jira issue against historical incidents."*
   - *"Explain the supporting evidence and prevention measures."*
   - *"Generate a safeguard checklist for this issue."*
3. Notice that Rovo cites only data returned by ContextGuard's read-only actions and asks for explicit confirmation before invoking `create-safeguard-subtasks`.
4. You can also inspect raw action payloads directly inside the app's **Rovo Assistant** tab using the **Action Grounding Inspector**.
