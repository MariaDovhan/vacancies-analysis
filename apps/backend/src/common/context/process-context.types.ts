export type ProcessInitiator = 'user' | 'system';

export interface ProcessContext {
  businessProcessId: string;
  initiator: ProcessInitiator;
  processName?: string;
  source?: string;
}

export interface StartProcessContextOptions {
  initiator: ProcessInitiator;
  processName?: string;
  source?: string;
  businessProcessId?: string;
}
