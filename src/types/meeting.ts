import type { Timestamp } from 'firebase/firestore';

export type MeetingStatus = 'live' | 'scheduled' | 'completed' | 'ended' | string;

export interface MeetingParticipant {
  uid: string;
  name: string;
  email: string;
  photoURL: string;
  role?: string;
  joinedAt?: Timestamp | Date | string | number;
  emailStatus?: 'sent' | 'pending' | 'failed' | 'queued' | string;
  knockStatus?: 'approved' | 'denied' | 'pending' | string;
}

export interface MeetingNote {
  id?: string;
  author?: string;
  authorUid?: string;
  text: string;
  source?: 'speech' | 'manual' | 'ai' | string;
  createdAt?: Timestamp | Date | string | number;
}

export interface MeetingTask {
  id: string;
  memberName: string;
  memberEmail: string;
  dueWork: string;
  deadline: string;
  status: 'pending' | 'in_progress' | 'completed' | 'done' | string;
  completed?: boolean;
  completedAt?: Timestamp | Date | string | number | null;
  completedBy?: string | null;
  knock48hSent: boolean;
  knock24hSent: boolean;
  // Legacy / optional aliases for backward compatibility
  title?: string;
  task?: string;
  description?: string;
  assignee?: string;
  owner?: string;
  email?: string;
  dueDate?: string;
  priority?: 'low' | 'medium' | 'high' | string;
  emailStatus?: 'sent' | 'pending' | 'failed' | 'not_sent' | string;
}

export interface KnockDeliveryRecord {
  id?: string;
  name?: string;
  email?: string;
  status?: 'approved' | 'denied' | 'pending' | 'waiting' | string;
  requestedAt?: Timestamp | Date | string | number;
  resolvedAt?: Timestamp | Date | string | number;
}

export interface RaisedHandRecord {
  userId: string;
  displayName: string;
  raisedAt: Timestamp | Date | string | number | null;
}

export interface EmailDeliveryRecord {
  recipient?: string;
  email?: string;
  name?: string;
  status?: 'sent' | 'delivered' | 'pending' | 'failed' | string;
  error?: string;
  sentAt?: Timestamp | Date | string | number;
}

export interface MeetingDocument {
  id?: string;
  roomId: string;
  title: string;
  hostUid: string;
  hostName: string;
  hostEmail: string;
  participants: Array<MeetingParticipant | string>;
  createdAt: Timestamp | Date | string | number | null;
  scheduledAt?: Timestamp | Date | string | number | null;
  durationMinutes?: number;
  description?: string;
  invitedEmails?: string[];
  endedAt?: Timestamp | Date | string | number | null;
  status: MeetingStatus;
  liveNotes: Array<MeetingNote | string>;
  tasks: MeetingTask[];
  actionItems?: MeetingTask[];
  summary: string;
  summaryEmailSent?: boolean;
  emailDeliveryStatus?: 'sent' | 'partial' | 'pending' | 'failed' | 'not_sent' | string;
  emailDeliveries?: EmailDeliveryRecord[];
  knockStatus?: string;
  knockRequests?: KnockDeliveryRecord[];
}
