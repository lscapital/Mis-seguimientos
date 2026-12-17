import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import {
  VALIDATION_LIMITS,
  type AgentProfile,
  type Prospect,
  type ProspectStatus,
  type ServiceInterest,
} from '../types';
import { deleteLocalPhoto, getLocalPhoto, saveLocalPhoto } from '../utils/imageTools';

function sanitizeCedula(raw: string): string {
  return raw
    .replace(/[^0-9A-Za-z\- ]/g, '')
    .trim()
    .slice(0, VALIDATION_LIMITS.cedulaMaxLength);
}

function sanitizePhone(raw: string): string {
  const cleaned = raw
    .replace(/[^0-9+\-() ]/g, '')
    .trim()
    .slice(0, VALIDATION_LIMITS.phoneMaxLength);
  return cleaned;
}

export function generateProspectId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `p_${Date.now()}_${rand}`;
}

export async function ensureAgentProfile(user: User): Promise<AgentProfile> {
  const path = `agents/${user.uid}`;
  const agentRef = doc(db, 'agents', user.uid);
  try {
    const snap = await getDoc(agentRef);
    if (snap.exists()) {
      const data = snap.data();
      return {
        agentId: String(data.agentId || user.uid),
        displayName: String(data.displayName || user.displayName || 'Agente Metrocom'),
        email: String(data.email || user.email || ''),
        reminderMinutesBefore: Number(data.reminderMinutesBefore ?? 10),
        soundEnabled: Boolean(data.soundEnabled ?? true),
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date(),
        updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : new Date(),
      };
    }

    const displayName = (user.displayName || user.email?.split('@')[0] || 'Agente Metrocom')
      .trim()
      .slice(0, VALIDATION_LIMITS.displayNameMaxLength);
    const email = (user.email || '').trim().slice(0, 160);

    await setDoc(agentRef, {
      agentId: user.uid,
      displayName: displayName || 'Agente Metrocom',
      email,
      reminderMinutesBefore: 10,
      soundEnabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      agentId: user.uid,
      displayName: displayName || 'Agente Metrocom',
      email,
      reminderMinutesBefore: 10,
      soundEnabled: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateAgentSettings(
  uid: string,
  updates: {
    displayName?: string;
    reminderMinutesBefore?: number;
    soundEnabled?: boolean;
  }
): Promise<void> {
  const path = `agents/${uid}`;
  const agentRef = doc(db, 'agents', uid);
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.displayName === 'string') {
      const trimmed = updates.displayName.trim().slice(0, VALIDATION_LIMITS.displayNameMaxLength);
      if (trimmed.length >= 1) payload.displayName = trimmed;
    }
    if (typeof updates.reminderMinutesBefore === 'number') {
      payload.reminderMinutesBefore = Math.max(
        0,
        Math.min(120, Math.round(updates.reminderMinutesBefore))
      );
    }
    if (typeof updates.soundEnabled === 'boolean') {
      payload.soundEnabled = updates.soundEnabled;
    }
    await updateDoc(agentRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToProspects(
  uid: string,
  onData: (prospects: Prospect[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `agents/${uid}/prospects`;
  const q = query(
    collection(db, 'agents', uid, 'prospects'),
    where('agentId', '==', uid),
    limit(200)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: Prospect[] = snapshot.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            agentId: String(d.agentId || uid),
            firstName: String(d.firstName || ''),
            lastName: String(d.lastName || ''),
            cedula: String(d.cedula || ''),
            phone: String(d.phone || ''),
            status: (d.status as ProspectStatus) || 'no_answer',
            callAttempts: Number(d.callAttempts ?? 2),
            serviceInterest: (d.serviceInterest as ServiceInterest) || 'por_definir',
            notes: String(d.notes || ''),
            callbackAt: d.callbackAt instanceof Timestamp ? d.callbackAt.toDate() : new Date(),
            hasPhoto: Boolean(d.hasPhoto),
            createdAt: d.createdAt instanceof Timestamp ? d.createdAt.toDate() : new Date(),
            updatedAt: d.updatedAt instanceof Timestamp ? d.updatedAt.toDate() : new Date(),
          };
        })
        .sort((a, b) => a.callbackAt.getTime() - b.callbackAt.getTime());
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export interface CreateProspectInput {
  firstName: string;
  lastName: string;
  cedula: string;
  phone: string;
  status: 'no_answer' | 'follow_up';
  callAttempts: number;
  serviceInterest: ServiceInterest;
  notes: string;
  callbackAt: Date;
  previewDataUrl?: string | null;
  syncThumbnailDataUrl?: string | null;
}

export async function createProspectWithPhoto(
  uid: string,
  input: CreateProspectInput
): Promise<string> {
  const id = generateProspectId();
  const path = `agents/${uid}/prospects/${id}`;

  const firstName = input.firstName.trim().slice(0, VALIDATION_LIMITS.firstNameMaxLength);
  const lastName = input.lastName.trim().slice(0, VALIDATION_LIMITS.lastNameMaxLength);
  const cedula = sanitizeCedula(input.cedula);
  const phone = sanitizePhone(input.phone);
  const notes = input.notes.trim().slice(0, VALIDATION_LIMITS.notesMaxLength);
  const callAttempts = Math.max(
    1,
    Math.min(VALIDATION_LIMITS.maxCallAttempts, Math.round(input.callAttempts))
  );

  if (!firstName) {
    throw new Error('Ingresa al menos el nombre del prospecto.');
  }
  if (phone.length < VALIDATION_LIMITS.phoneMinLength) {
    throw new Error('Ingresa un número de teléfono válido.');
  }

  const validThumb =
    input.syncThumbnailDataUrl &&
    input.syncThumbnailDataUrl.length >= 25 &&
    input.syncThumbnailDataUrl.length <= VALIDATION_LIMITS.photoDataUrlMaxLength
      ? input.syncThumbnailDataUrl
      : null;

  const hasPhoto = Boolean(validThumb);

  try {
    const batch = writeBatch(db);
    const prospectRef = doc(db, 'agents', uid, 'prospects', id);

    batch.set(prospectRef, {
      id,
      agentId: uid,
      firstName,
      lastName,
      cedula,
      phone,
      status: input.status,
      callAttempts,
      serviceInterest: input.serviceInterest,
      notes,
      callbackAt: Timestamp.fromDate(input.callbackAt),
      hasPhoto,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (validThumb) {
      const photoRef = doc(db, 'agents', uid, 'prospectPhotos', id);
      batch.set(photoRef, {
        prospectId: id,
        agentId: uid,
        dataUrl: validThumb,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();

    if (input.previewDataUrl) {
      void saveLocalPhoto(id, input.previewDataUrl);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProspectDetails(
  uid: string,
  prospectId: string,
  updates: {
    firstName: string;
    lastName: string;
    cedula: string;
    phone: string;
    serviceInterest: ServiceInterest;
    notes: string;
    callbackAt: Date;
    hasPhoto: boolean;
  }
): Promise<void> {
  const path = `agents/${uid}/prospects/${prospectId}`;
  try {
    const ref = doc(db, 'agents', uid, 'prospects', prospectId);
    await updateDoc(ref, {
      firstName: updates.firstName.trim().slice(0, VALIDATION_LIMITS.firstNameMaxLength),
      lastName: updates.lastName.trim().slice(0, VALIDATION_LIMITS.lastNameMaxLength),
      cedula: sanitizeCedula(updates.cedula),
      phone: sanitizePhone(updates.phone),
      serviceInterest: updates.serviceInterest,
      notes: updates.notes.trim().slice(0, VALIDATION_LIMITS.notesMaxLength),
      callbackAt: Timestamp.fromDate(updates.callbackAt),
      hasPhoto: updates.hasPhoto,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rescheduleProspectAttempt(
  uid: string,
  prospect: Prospect,
  nextCallbackAt: Date,
  notes?: string
): Promise<void> {
  const path = `agents/${uid}/prospects/${prospect.id}`;
  try {
    const ref = doc(db, 'agents', uid, 'prospects', prospect.id);
    await updateDoc(ref, {
      callbackAt: Timestamp.fromDate(nextCallbackAt),
      callAttempts: Math.min(VALIDATION_LIMITS.maxCallAttempts, prospect.callAttempts + 1),
      notes: (notes ?? prospect.notes).trim().slice(0, VALIDATION_LIMITS.notesMaxLength),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function moveNoAnswerToFollowUp(
  uid: string,
  prospectId: string,
  params: {
    serviceInterest: ServiceInterest;
    notes: string;
    callbackAt: Date;
    callAttempts: number;
  }
): Promise<void> {
  const path = `agents/${uid}/prospects/${prospectId}`;
  try {
    const ref = doc(db, 'agents', uid, 'prospects', prospectId);
    await updateDoc(ref, {
      status: 'follow_up',
      serviceInterest: params.serviceInterest,
      notes: params.notes.trim().slice(0, VALIDATION_LIMITS.notesMaxLength),
      callbackAt: Timestamp.fromDate(params.callbackAt),
      callAttempts: Math.min(VALIDATION_LIMITS.maxCallAttempts, Math.max(1, params.callAttempts)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markProspectClosed(
  uid: string,
  prospectId: string,
  notes: string
): Promise<void> {
  const path = `agents/${uid}/prospects/${prospectId}`;
  try {
    const ref = doc(db, 'agents', uid, 'prospects', prospectId);
    await updateDoc(ref, {
      status: 'closed',
      notes: notes.trim().slice(0, VALIDATION_LIMITS.notesMaxLength),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProspectAndPhoto(
  uid: string,
  prospectId: string,
  hasPhoto: boolean
): Promise<void> {
  const path = `agents/${uid}/prospects/${prospectId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'agents', uid, 'prospects', prospectId));
    if (hasPhoto) {
      batch.delete(doc(db, 'agents', uid, 'prospectPhotos', prospectId));
    }
    await batch.commit();
    void deleteLocalPhoto(prospectId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchProspectPhoto(
  uid: string,
  prospectId: string
): Promise<string | null> {
  const local = await getLocalPhoto(prospectId);
  if (local) return local;

  const path = `agents/${uid}/prospectPhotos/${prospectId}`;
  try {
    const snap = await getDoc(doc(db, 'agents', uid, 'prospectPhotos', prospectId));
    if (snap.exists()) {
      const dataUrl = snap.data().dataUrl;
      return typeof dataUrl === 'string' ? dataUrl : null;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}
