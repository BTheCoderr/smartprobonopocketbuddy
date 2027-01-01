import { ScenarioType } from '../types';
import type { LiveSessionMode } from '../types/session';

export type RootStackParamList = {
  Gate: undefined;
  Onboarding: undefined;
  Main: undefined;
  FamilyHub: undefined;
  SetupContact: undefined;
  KidSchedule: undefined;
  Active: {
    locationLink?: string;
    sessionMode?: 'safety' | 'travel' | 'kid_track';
    arrivalCheckMinutes?: number | null;
  };
  HealthCheck: undefined;
  IncidentToolkit: undefined;
  DocumentReview: undefined;
  StartSession: { mode: LiveSessionMode; scheduled?: boolean };
  /** Carries an ID only. The screen reads the record itself, after the notes lock. */
  RecordDetail: { kind: 'note' | 'session'; id: string };
  Watch: undefined;
  Backup: undefined;
  Plus: undefined;
};

export type TabParamList = {
  Home: undefined;
  Record: { scenario?: ScenarioType };
  History: undefined;
  Settings: undefined;
};
