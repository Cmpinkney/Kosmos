import { Thread, Conversation, BranchAction, MessageHighlight } from '../types/Thread';
import { Message } from '../api/claude';

export class ThreadManager {
  private conversation: Conversation;

  constructor() {
  
    const mainThread: Thread = {
      id: this.generateId(),
      parentId: null,
      branchPoint: null,
      branchLabel: null,
      messages: [],
      status: 'active',
      createdAt: Date.now(),
      highlights: new Map(), // NEW!
    };

    this.conversation = {
      mainThreadId: mainThread.id,
      activeThreadId: mainThread.id,
      threads: new Map([[mainThread.id, mainThread]]),
    };
  }

  private generateId(): string {
    return `thread_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
  
  getActiveThread(): Thread {
    const thread = this.conversation.threads.get(this.conversation.activeThreadId);
    if (!thread) {
      throw new Error('Active thread not found');
    }
    return thread;
  }

  getMainThread(): Thread {
    const thread = this.conversation.threads.get(this.conversation.mainThreadId);
    if (!thread) {
      throw new Error('Main thread not found');
    }
    return thread;
  }

  getMessages(): Message[] {
    return this.getActiveThread().messages;
  }

  addMessage(message: Message): void {
    const thread = this.getActiveThread();
    thread.messages.push(message);
  }

  createBranch(fromMessageId: string, branchLabel: string): string {
    const currentThread = this.getActiveThread();
    
    // Find the message being branched from
    const messageIndex = currentThread.messages.findIndex(
      m => this.getMessageId(m) === fromMessageId
    );

    if (messageIndex === -1) {
      throw new Error('Message not found for branching');
    }

    // Create new branch
    const newBranch: Thread = {
      id: this.generateId(),
      parentId: currentThread.id,
      branchPoint: fromMessageId,
      branchLabel: branchLabel,
      messages: [],
      status: 'active',
      createdAt: Date.now(),
      highlights: new Map(), // NEW!
    };

    // Add to conversation
    this.conversation.threads.set(newBranch.id, newBranch);

    // Switch to the new branch
    this.conversation.activeThreadId = newBranch.id;

    return newBranch.id;
  }

  switchThread(threadId: string): void {
    if (!this.conversation.threads.has(threadId)) {
      throw new Error('Thread not found');
    }
    this.conversation.activeThreadId = threadId;
  }

  goToParent(): boolean {
    const currentThread = this.getActiveThread();
    if (!currentThread.parentId) {
      return false; // Already at main thread
    }
    this.switchThread(currentThread.parentId);
    return true;
  }

  mergeBranch(summary: string): void {
    const currentThread = this.getActiveThread();
    
    if (!currentThread.parentId || !currentThread.branchPoint) {
      throw new Error('Cannot merge main thread');
    }

    const parentThread = this.conversation.threads.get(currentThread.parentId);
    if (!parentThread) {
      throw new Error('Parent thread not found');
    }

    // Find the branch point in parent
    const branchPointIndex = parentThread.messages.findIndex(
      m => this.getMessageId(m) === currentThread.branchPoint
    );

    if (branchPointIndex !== -1) {
      // Insert summary after the branch point
      const summaryMessage: Message = {
        role: 'assistant',
        content: `📎 **Branch Summary**: ${summary}`,
      };
      parentThread.messages.splice(branchPointIndex + 1, 0, summaryMessage);
    }

    // Mark branch as merged
    currentThread.status = 'merged';

    // Switch back to parent
    this.switchThread(currentThread.parentId);
  }

  // Discards the current branch
  discardBranch(): void {
    const currentThread = this.getActiveThread();
    
    if (!currentThread.parentId) {
      throw new Error('Cannot discard main thread');
    }

    currentThread.status = 'discarded';
    this.switchThread(currentThread.parentId);
  }

  // Clears all conversations
  clear(): void {
    // Create new main thread
    const mainThread: Thread = {
      id: this.generateId(),
      parentId: null,
      branchPoint: null,
      branchLabel: null,
      messages: [],
      status: 'active',
      createdAt: Date.now(),
      highlights: new Map(), // NEW!
    };

    this.conversation = {
      mainThreadId: mainThread.id,
      activeThreadId: mainThread.id,
      threads: new Map([[mainThread.id, mainThread]]),
    };
  }

  // Get breadcrumb trail --> for navigation UI
  getBreadcrumbs(): string[] {
    const breadcrumbs: string[] = [];
    let currentId: string | null = this.conversation.activeThreadId;

    while (currentId) {
      const thread = this.conversation.threads.get(currentId);
      if (!thread) break;

      breadcrumbs.unshift(thread.branchLabel || 'Main');
      currentId = thread.parentId;
    }

    return breadcrumbs;
  }

  
  // Check if currently in a branch 
  isInBranch(): boolean {
    return this.getActiveThread().parentId !== null;
  }

  // ========== NEW HIGHLIGHT METHODS ==========

  // Add highlight to a message
  addHighlight(messageId: string, highlight: MessageHighlight): void {
    const thread = this.getActiveThread();
    
    if (!thread.highlights) {
      thread.highlights = new Map();
    }

    const highlights = thread.highlights.get(messageId) || [];
    highlights.push(highlight);
    thread.highlights.set(messageId, highlights);
  }

  // Remove highlight by ID
  removeHighlight(messageId: string, highlightId: string): void {
    const thread = this.getActiveThread();
    
    if (!thread.highlights) return;

    const highlights = thread.highlights.get(messageId);
    if (!highlights) return;

    const filtered = highlights.filter(h => h.id !== highlightId);
    
    if (filtered.length > 0) {
      thread.highlights.set(messageId, filtered);
    } else {
      thread.highlights.delete(messageId);
    }
  }

  
  // Get all highlights for a message 
  getHighlights(messageId: string): MessageHighlight[] {
    const thread = this.getActiveThread();
    
    if (!thread.highlights) return [];
    
    return thread.highlights.get(messageId) || [];
  }

  
  // Get all highlights for current thread
  getAllHighlights(): Map<string, MessageHighlight[]> {
    const thread = this.getActiveThread();
    return thread.highlights || new Map();
  }

  // ========== END HIGHLIGHT METHODS ==========

  
  // Serialize for storage
  toJSON(): any {
    const threadsArray = Array.from(this.conversation.threads.entries()).map(([id, thread]) => {
      // Convert highlights Map to array for JSON serialization
      const highlightsArray = thread.highlights 
        ? Array.from(thread.highlights.entries())
        : [];
      
      return [id, {
        ...thread,
        highlights: highlightsArray
      }];
    });

    return {
      mainThreadId: this.conversation.mainThreadId,
      activeThreadId: this.conversation.activeThreadId,
      threads: threadsArray,
    };
  }

  
  // Deserialize from storage
  fromJSON(data: any): void {
    const threadsMap = new Map<string, Thread>(
      data.threads.map(([id, thread]: [string, any]) => {
        // Convert highlights array back to Map
        const highlightsMap = thread.highlights 
          ? new Map<string, MessageHighlight[]>(thread.highlights)
          : new Map<string, MessageHighlight[]>();
      
        return [id, {
          id: thread.id,
          parentId: thread.parentId,
          branchPoint: thread.branchPoint,
          branchLabel: thread.branchLabel,
          messages: thread.messages,
          status: thread.status,
          createdAt: thread.createdAt,
          highlights: highlightsMap
        } as Thread];
      })
    );

    this.conversation = {
      mainThreadId: data.mainThreadId,
      activeThreadId: data.activeThreadId,
      threads: threadsMap,
    };  
  }

  // Helper to get a unique ID for a message (for branching)
  private getMessageId(message: Message): string {
    // Create a simple hash of the message content
    return `msg_${message.content.substring(0, 50)}_${message.role}`;
  }

  
  // Get all sibling branches (branches from the same parent)
  getSiblingBranches(): Thread[] {
    const currentThread = this.getActiveThread();
  
    // If in main thread, no siblings
    if (!currentThread.parentId) {
      return [];
    }
  
    // Find all threads with the same parent
    const siblings: Thread[] = [];
  
    for (const [id, thread] of this.conversation.threads.entries()) {
      // Same parent, but not current thread, and not discarded
      if (thread.parentId === currentThread.parentId && 
          thread.id !== currentThread.id &&
          thread.status !== 'discarded') {
        siblings.push(thread);
      }
    }
  
    return siblings;
  }
}