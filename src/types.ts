export type ProspectStatus = 'no_answer' | 'follow_up' | 'closed';

export type ServiceInterest =
  | 'internet_fibra'
  | 'tv_digital'
  | 'combo_internet_tv'
  | 'empresarial'
  | 'por_definir';

export interface AgentProfile {
  agentId: string;
  displayName: string;
  email: string;
  reminderMinutesBefore: number;
  soundEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Prospect {
  id: string;
  agentId: string;
  firstName: string;
  lastName: string;
  cedula: string;
  phone: string;
  status: ProspectStatus;
  callAttempts: number;
  serviceInterest: ServiceInterest;
  notes: string;
  callbackAt: Date;
  hasPhoto: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExtractedProspectData {
  firstName: string;
  lastName: string;
  cedula: string;
  phone: string;
  confidence: 'high' | 'medium' | 'low';
  rawHint: string;
}

/**
 * Synchronized verbatim with firebase-blueprint.json & firestore.rules
 */
export const VALIDATION_LIMITS = {
  idMaxLength: 128,
  idPattern: /^[a-zA-Z0-9_\-]+$/,
  displayNameMaxLength: 100,
  firstNameMaxLength: 80,
  lastNameMaxLength: 80,
  cedulaMaxLength: 30,
  cedulaPattern: /^[0-9A-Za-z\- ]*$/,
  phoneMinLength: 4,
  phoneMaxLength: 24,
  phonePattern: /^[0-9+\-() ]+$/,
  notesMaxLength: 500,
  photoDataUrlMaxLength: 120000,
  maxCallAttempts: 50,
} as const;

export const SERVICE_LABELS: Record<ServiceInterest, string> = {
  internet_fibra: 'Internet Fibra Óptica',
  tv_digital: 'Televisión Digital',
  combo_internet_tv: 'Combo Internet + TV',
  empresarial: 'Plan Empresarial',
  por_definir: 'Por definir',
};

export const STATUS_LABELS: Record<ProspectStatus, string> = {
  no_answer: 'No contestó',
  follow_up: 'En seguimiento',
  closed: 'Cerrado',
};
