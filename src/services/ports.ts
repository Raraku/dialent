import type {
  Agent,
  AgentBrief,
  AgentId,
  DraftId,
  DraftSummary,
  EndpointConfig,
  EventEnvelope,
  ModelEvent,
  ModelPurpose,
  OperationId,
  RequestId,
  Result,
  Session,
  SessionId,
  SpeechEvent,
  WebContextBlock,
} from '@/domain/contracts';
import type { PracticeVisual } from '@/domain/practice-visual';
import type { SavedAttachment } from '@/domain/attachments';

// Contracts only in Phase 3. Durable implementations belong to Phase 5.
export interface AgentsRepository {
  list(): Promise<Result<readonly Agent[]>>;
  get(id: AgentId): Promise<Result<Agent>>;
  publish(input: {
    operation_id: OperationId;
    draft_id: DraftId;
    expected_revision: number;
    brief: AgentBrief;
  }): Promise<Result<Agent>>;
}
export interface DraftsRepository {
  list(): Promise<Result<readonly DraftSummary[]>>;
  save(input: DraftSummary, expectedRevision: number): Promise<Result<DraftSummary>>;
  discard(id: DraftId): Promise<Result<void>>;
}
export interface SessionsRepository {
  list(agentId?: AgentId): Promise<Result<readonly Session[]>>;
  get(id: SessionId): Promise<Result<Session>>;
}
export interface EndpointRepository {
  read(): Promise<Result<EndpointConfig | null>>;
  save(config: EndpointConfig, expectedRevision: number): Promise<Result<void>>;
}
export interface SecretStore {
  read(reference: string): Promise<Result<string | null>>;
  write(reference: string, value: string): Promise<Result<void>>;
  remove(reference: string): Promise<Result<void>>;
}
export type ModelRequest = {
  request_id: RequestId;
  generation: number;
  purpose: ModelPurpose;
  instructions: string;
  messages: readonly { role: 'user' | 'assistant'; content: string }[];
  offerContextTool?: true;
  practiceVisual?: { previous?: PracticeVisual };
  webContextImport?: 'search' | 'recent';
  recentWebBlocks?: readonly WebContextBlock[];
  savedAttachments?: readonly SavedAttachment[];
};
export interface TextGenerationPort {
  stream(request: ModelRequest, signal: AbortSignal): AsyncIterable<EventEnvelope<ModelEvent>>;
}
export const maxSearchQueryLength = 500;
export type WebSearch = (
  query: string,
  signal: AbortSignal,
  includeSections?: boolean,
) => Promise<
  | { results: readonly { url: string; title: string; description: string; markdown?: string }[] }
  | { error: string }
>;
export interface SpeechPort {
  availability(): Promise<Result<{ local_recognition: boolean; locale: string }>>;
  recognize(onEvent: (event: EventEnvelope<SpeechEvent>) => void): Promise<Result<void>>;
  speak(text: string): Promise<Result<void>>;
  stop(): Promise<void>;
  dispose(): Promise<void>;
}
