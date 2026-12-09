# V3.6.3 — Select and update file preparation

Three radio choices in confirmed, active, pre-handover designer jobs. Selection is local until Update Progress. Direct forward/backward selection uses an atomic version-checked select-progress action and activity log. Confirmation for unconfirmed jobs, quick actions, Undo, close jobsheet, production handover, roles and database schema remain separate and unchanged. Selections are tied to job ID, version and actor. Deploy the backward-compatible API before frontend publication.
