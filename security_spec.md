# Security Specification — Metrocom Seguimiento de Prospectos

## 1. Data Invariants
1. **Strict Agent Isolation**: Every `AgentProfile`, `Prospect`, and `ProspectPhoto` is stored under `/agents/{agentId}` and is readable, listable, creatable, updatable, and deletable **only** when `request.auth != null`, `request.auth.token.email_verified == true`, `request.auth.uid == agentId`, and `data.agentId == request.auth.uid`.
2. **No Cross-Agent Leakage**: Top-level `/agents` cannot be listed. No agent can read or query another agent's prospects or photos.
3. **Master Gate & Atomicity**: A `Prospect` cannot exist without its parent `/agents/{agentId}` profile. A `ProspectPhoto` cannot be created unless the corresponding `Prospect` exists in the database or in the same atomic batch (`existsAfter`).
4. **Immutable Ownership & Timestamps**: `agentId`, `id`, and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must equal `request.time`.
5. **Terminal State Locking**: Once a `Prospect` reaches `status == "closed"`, it cannot be updated further.
6. **Bounded Payloads**: All IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), strings have strict `minLength`/`maxLength`, and `ProspectPhoto.dataUrl` is capped at `120000` bytes.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Agent Read/Write Spoof**: Agent B (`uid_B`) attempts to create or read `/agents/uid_A/prospects/p1` with `agentId: "uid_A"`. -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` tries to create an `AgentProfile`. -> `PERMISSION_DENIED`.
3. **Shadow Ghost Field Injection**: Agent A creates a `Prospect` with an extra field `isAdmin: true`. -> `PERMISSION_DENIED` (`hasOnly` check).
4. **ID Poisoning**: Agent A creates a prospect at `/agents/uid_A/prospects/../../other` or a 200-char ID. -> `PERMISSION_DENIED` (`isValidId`).
5. **Timestamp Forgery**: Agent A creates a prospect with a client-supplied `createdAt` instead of `request.time`. -> `PERMISSION_DENIED`.
6. **Immutable Field Mutation**: Agent A updates `agentId` or `createdAt` on an existing `Prospect`. -> `PERMISSION_DENIED`.
7. **Terminal State Mutation**: Agent A updates `notes` or `status` on a `Prospect` whose existing `status` is `"closed"`. -> `PERMISSION_DENIED`.
8. **Orphaned Photo Upload**: Agent A creates `/agents/uid_A/prospectPhotos/nonexistent_id` without a matching `Prospect` in the same batch. -> `PERMISSION_DENIED` (`existsAfter`).
9. **Oversized Photo Payload (DoW)**: Agent A uploads a `dataUrl` exceeding 120,000 characters or non-image MIME type (`text/html`). -> `PERMISSION_DENIED`.
10. **Invalid Status Transition**: Agent A updates a `follow_up` prospect back to `no_answer` via the `transitionToFollowUp` branch. -> `PERMISSION_DENIED`.
11. **Global Agent Enumeration**: Agent A attempts `list` on `/agents`. -> `PERMISSION_DENIED`.
12. **Type Poisoning on Update**: Agent A updates `callAttempts` to a string `"two"` or `callbackAt` to a string instead of a `timestamp`. -> `PERMISSION_DENIED`.
