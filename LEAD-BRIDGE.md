# Phoenix Nexus — Lead Bridge v1
## Scope
New ADM interface and manual delivery of leads from public.leads, with the existing project-specific PDF as an attachment. Existing landing pages, intake routines, Phoenix ONE and existing CRM features are not changed. Leads outside public.leads must be linked to the base before delivery. The PDF may include personal data; an authorized operator must review it before delivery.
## Receiver contract (proposal, not yet agreed)
Configure a dedicated HTTPS endpoint provided by the management system, not the conversational Phoenix ONE endpoints.
POST to JUNIOR_LEADS_API_URL, Bearer JUNIOR_LEADS_API_TOKEN, Idempotency-Key: phoenix-nexus:<lead UUID>.
Body JSON:
```json
{
  "schema_version": "1.0",
  "lead": {
    "external_id": "source lead UUID",
    "source_system": "phoenix_nexus",
    "name": "Example lead",
    "email": null,
    "phone": null,
    "cnpj": null,
    "product": "Saude PME",
    "origin": "LP",
    "campaign": "Example campaign",
    "lives": null,
    "captured_at": null
  },
  "attachment": {
    "filename": "Phoenix_Ficha_<UUID>.pdf",
    "content_type": "application/pdf",
    "content_base64": "<base64 PDF>",
    "sha256": "<hex SHA256>"
  }
}
```
Success: HTTP 200 or 201 with JSON {"lead_id":"destination ID","pdf_attached":true}. The receiver must persist the opportunity and PDF atomically or return the same successful result for the same idempotency key on retry. If neither was written, a 4xx with {"persisted":false} permits retry. Timeout, ambiguous or partial success requires reconciliation; never assume a lead is not present. The local ledger blocks repeat sends for the same lead UUID; the receiver must additionally handle business-level duplicates across different lead UUIDs. Do not log body, tokens or file content.
## Configuration (server-side only)
SUPABASE_URL (ADM project); SUPABASE_ANON_KEY (existing public client key); SUPABASE_SERVICE_ROLE_KEY (protected server secret); JUNIOR_LEADS_API_URL; JUNIOR_LEADS_API_TOKEN. JUNIOR_LEADS_ENABLED must remain false/unset until the destination endpoint is approved and tested. Configure secrets in Vercel, never in Git or browser JS.
The audit table is public.phoenix_lead_bridge, with RLS and no client grants. Apply supabase/phoenix_nexus_bridge.sql to the existing ADM database; restrict service access. Only active profiles with role gestor or comercial can send.
## Acceptance checks
1. Login and list real existing leads without altering them; compare with the old base and campaign views.
2. Preview a PDF from each supported LP and compare it with its existing export, including incomplete records.
3. Confirm disabled bridge with missing config; deny unauthenticated requests, unauthorized roles and forbidden contacts.
4. In a sandbox destination, send one synthetic lead and review PDF integrity, source metadata and remote ID.
5. Repeat same lead: no duplicate. Check simultaneous requests, explicit rejection, timeout, missing PDF confirmation and reconciliation.
6. Review LGPD data minimization, consent/restrictions and business-level deduplication with Junior. Verify destination PDF storage and permissions.
7. After approval, configure dedicated credentials, test preview, then promote to production.
