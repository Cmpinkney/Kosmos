import { Message } from '../api/claude';

// Color options for text highlights
export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink' | 'purple';

// Highlight within a message for branching and annotation
export interface MessageHighlight {
  id: string;
  text: string;
  color: HighlightColor;
  startOffset: number;
  endOffset: number;
  createdAt: number;
}

// Status of a thread
export type ThreadStatus = 'active' | 'merged' | 'discarded';

// A thread represents a conversation or branch
export interface Thread {
  id: string;
  parentId: string | null;
  branchPoint: string | null;
  branchLabel: string | null;
  messages: Message[];
  status: ThreadStatus;
  createdAt: number;
  highlights?: Map<string, MessageHighlight[]>; // messageId -> highlights
}

// The entire conversation structure
 export interface Conversation {
  mainThreadId: string;
  activeThreadId: string;
  threads: Map<string, Thread>;
}

// Actions that can be performed on a branch
export type BranchAction = 'merge' | 'save' | 'discard' | 'back';