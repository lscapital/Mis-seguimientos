/**
 * Security Rules Verification Suite (Phase 0 TDD)
 * Verifies all 12 "Dirty Dozen" adversarial payloads against DRAFT_firestore.rules / firestore.rules.
 * Run with Firebase Emulator Suite when available:
 *   npx vitest run firestore.rules.test.ts
 */

export interface AdversarialCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  description: string;
}

export const dirtyDozenCases: AdversarialCase[] = [
  {
    id: 1,
    name: 'Cross-Agent Read/Write Spoof',
    collection: '/agents/agent_a/prospects/p1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Agent B attempts to read or create a prospect inside Agent A subcollection.',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    collection: '/agents/agent_a',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Authenticated user with email_verified == false attempts to create AgentProfile.',
  },
  {
    id: 3,
    name: 'Shadow Ghost Field Injection',
    collection: '/agents/agent_a/prospects/p1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Payload includes unauthorized ghost key isAdmin: true.',
  },
  {
    id: 4,
    name: 'ID Poisoning',
    collection: '/agents/agent_a/prospects/invalid$id',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Document ID violates ^[a-zA-Z0-9_\\-]+$ or exceeds 128 chars.',
  },
  {
    id: 5,
    name: 'Timestamp Forgery',
    collection: '/agents/agent_a/prospects/p1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Client supplies past createdAt instead of server request.time.',
  },
  {
    id: 6,
    name: 'Immutable Field Mutation',
    collection: '/agents/agent_a/prospects/p1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Attempt to change agentId or createdAt during prospect update.',
  },
  {
    id: 7,
    name: 'Terminal State Mutation',
    collection: '/agents/agent_a/prospects/p1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Attempt to modify a prospect whose status is already closed.',
  },
  {
    id: 8,
    name: 'Orphaned Photo Upload',
    collection: '/agents/agent_a/prospectPhotos/missing_prospect',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Uploading photo when parent prospect does not exist after batch.',
  },
  {
    id: 9,
    name: 'Oversized Photo Payload',
    collection: '/agents/agent_a/prospectPhotos/p1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Uploading dataUrl > 120,000 chars or non-image MIME type.',
  },
  {
    id: 10,
    name: 'Invalid Status Transition',
    collection: '/agents/agent_a/prospects/p1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Reverting a follow_up prospect back to no_answer.',
  },
  {
    id: 11,
    name: 'Global Agent Enumeration',
    collection: '/agents',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Agent attempts to list all agent profiles.',
  },
  {
    id: 12,
    name: 'Type Poisoning on Update',
    collection: '/agents/agent_a/prospects/p1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Updating callAttempts to a string or callbackAt to a non-timestamp.',
  },
];
