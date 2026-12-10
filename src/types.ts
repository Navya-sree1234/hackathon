export type VenueType = 'campus' | 'public_space' | 'event';

export interface VenueLocation {
  name: string;
  zone: string;
  x: number;
  y: number;
  neighbors: string[];
}

export interface VenueMeta {
  id: VenueType;
  label: string;
  recoveryDesk: string;
  recoveryHours: string;
  locations: VenueLocation[];
}

export interface ItemRecord {
  id: string;
  type: 'lost' | 'found';
  title: string;
  description: string;
  category: string;
  brand: string;
  primaryColors: string[];
  distinctiveFeatures: string[];
  secretDetails: string[];
  imagePath: string;
  imageFeatures: {
    dominantColors?: string[];
    brightness?: number;
    aspectRatio?: number;
    format?: string;
  };
  venueType: VenueType;
  locationName: string;
  locationZone: string;
  coordinates: { x: number; y: number };
  occurredAt: string;
  reporterName: string;
  reporterContact: string;
  status: 'OPEN' | 'MATCHED' | 'VERIFIED' | 'RECOVERED';
  aiSummary: string;
  aiProvider: string;
  createdAt: string;
}

export interface VerificationQuestion {
  id: string;
  question: string;
  hint: string;
}

export interface VerificationSession {
  id: string;
  matchId: string;
  questions: VerificationQuestion[];
  answers: Array<{ questionId: string; answer: string }>;
  score: number | null;
  verdict: 'PENDING' | 'VERIFIED' | 'NEEDS_REVIEW' | 'FAILED';
  evaluationDetails: {
    summary?: string;
    provider?: string;
    perQuestion?: Array<{
      questionId: string;
      score: number;
      feedback: string;
      matchedKeywords?: string[];
    }>;
  };
  attempts: number;
  updatedAt: string;
}

export interface RecoveryRecord {
  id: string;
  matchId: string;
  lostItemId: string;
  foundItemId: string;
  handoffCode: string;
  qrToken: string;
  pickupLocation: string;
  pickupInstructions: string;
  scheduledSlot: string;
  status: 'READY_FOR_PICKUP' | 'SCHEDULED' | 'COMPLETED';
  completedAt: string | null;
  createdAt: string;
}

export interface MatchRecord {
  id: string;
  lostItemId: string;
  foundItemId: string;
  overallScore: number;
  tier: string;
  scoreBreakdown: {
    visual: number;
    semantic: number;
    spatial: number;
    temporal: number;
  };
  reasoning: string;
  status: 'POTENTIAL' | 'VERIFICATION_PENDING' | 'VERIFIED' | 'NEEDS_REVIEW' | 'REJECTED' | 'RECOVERED';
  createdAt: string;
  updatedAt: string;
  lostItem: ItemRecord;
  foundItem: ItemRecord;
  verification: VerificationSession | null;
  recovery: RecoveryRecord | null;
}

export interface NotificationRecord {
  id: string;
  recipientName: string;
  recipientContact: string;
  channel: 'IN_APP' | 'EMAIL' | 'SMS';
  type: string;
  title: string;
  message: string;
  relatedItemId: string | null;
  relatedMatchId: string | null;
  isRead: number;
  createdAt: string;
}

export interface AgentLogRecord {
  id: string;
  workflowId: string;
  triggerItemId: string | null;
  agentName: 'IntakeVisionAgent' | 'MatchingAgent' | 'VerificationAgent' | 'NotificationAgent' | 'RecoveryAgent' | string;
  step: string;
  status: 'STARTED' | 'COMPLETED' | 'WARNING';
  message: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface DashboardStats {
  totalItems: number;
  lostOpen: number;
  foundOpen: number;
  activeMatches: number;
  verifiedCount: number;
  recoveredCount: number;
  unreadNotifications: number;
}
