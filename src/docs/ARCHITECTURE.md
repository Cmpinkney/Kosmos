# Kosmos Architecture

> **Technical Deep-Dive for Developers and Interviewers**

This document provides a detailed overview of Kosmos's architecture, design decisions, and implementation details.

---

## System Architecture

### High-Level Overview

```
┌─────────────────────────────────────────────┐
│           Obsidian Plugin Host              │
└───────────────────┬─────────────────────────┘
                    │
┌───────────────────▼─────────────────────────┐
│          Kosmos Plugin Core                 │
│  ┌─────────────────────────────────────┐    │
│  │      Presentation Layer             │    │
│  │  - ChatView (UI Component)          │    │
│  │  - Settings Tab                     │    │
│  │  - Highlight Toolbar                │    │
│  │  - Branch Navigator                 │    │
│  └────────────┬────────────────────────┘    │
│               │                             │
│  ┌────────────▼────────────────────────┐    │
│  │      Business Logic Layer           │    │
│  │  - ThreadManager (State)            │    │
│  │  - VaultScanner (Search)            │    │
│  │  - HighlightManager                 │    │
│  └────────────┬────────────────────────┘    │
│               │                             │
│  ┌────────────▼────────────────────────┐    │
│  │         Data Access Layer           │    │
│  │  - ProviderFactory (AI)             │    │
│  │  - Provider Adapters                │    │
│  │  - Storage Service                  │    │
│  └─────────────────────────────────────┘    │
└─────────────────────────────────────────────┘
                    │
        ┌───────────┼───────────┐
        │           │           │
┌───────▼───┐  ┌────▼────┐  ┌──▼────┐
│ Claude    │  │ OpenAI  │  │ Vault │
│    API    │  │   API   │  │ Files │
└───────────┘  └─────────┘  └───────┘
```

---

## Design Patterns

### 1. Adapter Pattern (AI Providers)

**Problem**: Need to support multiple AI providers with different APIs.

**Solution**: Unified `BaseAIProvider` interface with provider-specific adapters.

```typescript
// Base interface all providers implement
abstract class BaseAIProvider {
  abstract sendMessage(messages: AIMessage[]): Promise<string>;
  abstract getAvailableModels(): string[];
  abstract getProviderName(): string;
}

// Provider-specific implementations
class ClaudeProvider extends BaseAIProvider { }
class OpenAIProvider extends BaseAIProvider { }
```

**Benefits**:
- Easy to add new providers
- Consistent interface for UI
- Provider switching without code changes
- Testable in isolation

### 2. Singleton Pattern (Core Services)

**Used For**: ThreadManager, VaultScanner

**Rationale**: 
- Single source of truth for conversation state
- Prevents memory duplication
- Ensures consistent vault indexing

```typescript
class ThreadManager {
  private static instance: ThreadManager;
  
  static getInstance(): ThreadManager {
    if (!this.instance) {
      this.instance = new ThreadManager();
    }
    return this.instance;
  }
}
```

### 3. Observer Pattern (State Updates)

**Used For**: UI updates when conversation state changes

**Implementation**:
```typescript
class ThreadManager {
  private listeners: Set<(state: ThreadState) => void> = new Set();
  
  subscribe(listener: (state: ThreadState) => void): void {
    this.listeners.add(listener);
  }
  
  private notify(): void {
    const state = this.getState();
    this.listeners.forEach(listener => listener(state));
  }
}
```

### 4. Command Pattern (User Actions)

**Used For**: Highlight, branch, merge operations

**Benefits**:
- Undo/redo capability (planned)
- Action history
- Macro recording (future feature)

### 5. Factory Pattern (Provider Creation)

**Used For**: Creating AI provider instances

```typescript
class ProviderFactory {
  static createProvider(
    type: AIProviderType,
    config: ProviderConfig
  ): BaseAIProvider {
    switch (type) {
      case 'claude': return new ClaudeProvider(config);
      case 'openai': return new OpenAIProvider(config);
      default: throw new Error(`Unknown provider: ${type}`);
    }
  }
}
```

---

## Conversation Threading

### Data Structure

```typescript
interface Thread {
  id: string;
  messages: Message[];
  branches: Thread[];
  parentId?: string;
  branchLabel?: string;
  highlights: Map<string, MessageHighlight[]>;
}
```

### Threading Algorithm

**Branch Creation**:
1. Find parent thread and message
2. Create new thread with copied context
3. Add reference to parent
4. Initialize empty message array
5. Add to parent's branches array

**Merging**:
1. Get AI summary of branch
2. Add summary as message in parent
3. Optionally preserve branch in archive
4. Update UI to show parent thread

**Navigation**:
- Breadcrumbs track path from root
- Branch switcher shows siblings
- Back button returns to parent

---

## 🎨 Highlighting System

### Technical Challenge

**Problem**: Markdown rendering changes DOM structure, breaking offset-based highlighting.

**Example**:
```markdown
## Header Text
**Bold** and *italic*
```

Renders to:
```html
<h2>Header Text</h2>
<p><strong>Bold</strong> and <em>italic</em></p>
```

Original offsets don't match rendered structure!

### Solution: Text-Based Matching

```typescript
class HighlightRenderer {
  applyHighlight(highlight: MessageHighlight, container: HTMLElement) {
    // 1. Get all text nodes in rendered HTML
    const textNodes = this.getTextNodes(container);
    
    // 2. Find highlight text in combined content
    const fullText = textNodes.map(n => n.textContent).join('');
    const index = fullText.indexOf(highlight.text);
    
    // 3. Map index back to specific text nodes
    const affectedNodes = this.findNodesForRange(textNodes, index, highlight.text.length);
    
    // 4. Wrap each affected node portion in highlight span
    affectedNodes.forEach(node => this.wrapTextNode(node, highlight));
  }
}
```

**Key Insight**: Match by text content, not DOM structure or offsets.

### Performance Optimization

- Cache rendered highlights
- Lazy render off-screen messages
- Debounce re-rendering on scroll

---

## 🔍 Vault Search

### Indexing Strategy

```typescript
class VaultScanner {
  private index: Map<string, FileIndex> = new Map();
  
  async buildIndex(): Promise<void> {
    const files = this.vault.getMarkdownFiles();
    
    for (const file of files) {
      const content = await this.vault.read(file);
      const terms = this.tokenize(content);
      
      this.index.set(file.path, {
        file,
        terms: new Set(terms),
        lastModified: file.stat.mtime
      });
    }
  }
  
  search(query: string): SearchResult[] {
    const queryTerms = this.tokenize(query);
    const results: SearchResult[] = [];
    
    for (const [path, index] of this.index) {
      const relevance = this.calculateRelevance(queryTerms, index.terms);
      if (relevance > 0.1) {
        results.push({ file: index.file, relevance });
      }
    }
    
    return results.sort((a, b) => b.relevance - a.relevance);
  }
}
```

### Relevance Scoring

- Term frequency (TF)
- Inverse document frequency (IDF)
- Position weighting (title > headings > body)
- Recency bonus

---

## 💾 Data Persistence

### Storage Schema

```json
{
  "threadManager": {
    "currentThreadId": "root",
    "threads": {
      "root": {
        "id": "root",
        "messages": [...],
        "branches": ["thread_1", "thread_2"],
        "highlights": {
          "msg_123": [...]
        }
      }
    }
  },
  "settings": {
    "provider": "claude",
    "apiKey": "sk-ant-...",
    "model": "claude-sonnet-4-20250514"
  }
}
```

### Serialization Strategy

```typescript
class ThreadManager {
  toJSON(): SerializedState {
    return {
      currentThreadId: this.currentThreadId,
      threads: Array.from(this.threads.entries()).map(([id, thread]) => ({
        id,
        messages: thread.messages,
        branches: thread.branches.map(b => b.id),
        parentId: thread.parentId,
        highlights: Object.fromEntries(thread.highlights)
      }))
    };
  }
  
  fromJSON(data: SerializedState): void {
    // Reconstruct thread tree from flat structure
    this.threads.clear();
    data.threads.forEach(thread => {
      this.threads.set(thread.id, this.deserializeThread(thread));
    });
  }
}
```

---

## Event Flow

### Message Sending Flow

```
User Input
    ↓
ChatView.sendMessage()
    ↓
ThreadManager.addMessage({ role: 'user', content })
    ↓
ProviderFactory.createProvider(settings.provider)
    ↓
Provider.sendMessage(messages, systemPrompt, vaultContext)
    ↓
API Call (Claude/OpenAI)
    ↓
Response Processing
    ↓
ThreadManager.addMessage({ role: 'assistant', content })
    ↓
ChatView.renderMessage()
    ↓
HighlightRenderer.applyHighlights()
    ↓
StorageService.persist()
```

### Highlight Creation Flow

```
User Selection
    ↓
Right-Click Event
    ↓
ChatView.handleTextSelection()
    ↓
Show Highlight Toolbar
    ↓
User Picks Color
    ↓
ChatView.applyHighlight()
    ↓
ThreadManager.addHighlight(messageId, highlight)
    ↓
ChatView.rerenderMessage(messageId)
    ↓
HighlightRenderer.applyHighlightsToRenderedContent()
    ↓
StorageService.persist()
```

---

## Security Considerations

### API Key Storage

- Stored in Obsidian's encrypted data.json
- Never logged or exposed in console
- Validated before use
- User-controlled (not hardcoded)

### XSS Prevention

```typescript
// Always sanitize user content
function sanitizeHTML(html: string): string {
  const div = document.createElement('div');
  div.textContent = html; // Auto-escapes
  return div.innerHTML;
}
```

### CORS Handling

```typescript
// Use Obsidian's requestUrl (bypasses CORS)
const response = await requestUrl({
  url: apiURL,
  method: 'POST',
  headers: { ... },
  body: JSON.stringify(data)
});
```

---

## ⚡ Performance Optimizations

### 1. Lazy Rendering

Only render visible messages in viewport:

```typescript
class ChatView {
  renderVisibleMessages(): void {
    const visibleRange = this.getVisibleRange();
    const messages = this.threadManager.getMessages();
    
    for (let i = visibleRange.start; i < visibleRange.end; i++) {
      if (!this.renderedMessages.has(i)) {
        this.renderMessage(messages[i]);
      }
    }
  }
}
```

### 2. Debouncing

Reduce re-renders on rapid actions:

```typescript
private debouncedRerender = debounce(() => {
  this.rerenderMessage(this.messageId);
}, 100);
```

### 3. Memoization

Cache expensive computations:

```typescript
class VaultScanner {
  private memoizedSearch = memoize((query: string) => {
    return this.performSearch(query);
  });
}
```

### 4. Incremental Indexing

Only re-index changed files:

```typescript
class VaultScanner {
  async onFileModified(file: TFile): Promise<void> {
    // Only re-index this specific file
    await this.indexFile(file);
  }
}
```

---

## Testing Strategy (Planned)

### Unit Tests

```typescript
describe('ThreadManager', () => {
  it('should create branches correctly', () => {
    const manager = new ThreadManager();
    manager.createBranch('msg_1', 'Test Branch');
    
    expect(manager.getCurrentThread().parentId).toBe('root');
    expect(manager.getBreadcrumbs()).toContain('Test Branch');
  });
});
```

### Integration Tests

```typescript
describe('Highlighting Workflow', () => {
  it('should persist highlights across reload', async () => {
    const plugin = await loadPlugin();
    plugin.applyHighlight('test text', 'yellow', 'msg_1');
    
    await plugin.saveData();
    await plugin.loadData();
    
    const highlights = plugin.threadManager.getHighlights('msg_1');
    expect(highlights).toHaveLength(1);
  });
});
```

---

## Metrics & Monitoring

### Performance Metrics

- Plugin load time: < 500ms
- Vault scan time: < 2s for 1000 notes
- API response time: < 3s average
- Highlight render time: < 100ms per message

### Error Tracking

```typescript
class ErrorTracker {
  static track(error: Error, context: string): void {
    console.error(`[Kosmos] ${context}:`, error);
    // Future: Send to analytics service
  }
}
```

---

## State Management

### Current Approach

- ThreadManager holds all conversation state
- ChatView subscribes to state changes
- Settings in separate SettingsManager
- Vault data in VaultScanner cache

### Future Considerations

- MobX for reactive state
- Redux for time-travel debugging
- Immutable state updates

---

## Scalability

### Handling Large Vaults

**Challenge**: 10,000+ notes slow down indexing

**Solutions**:
1. Background indexing
2. Incremental updates
3. Search result pagination
4. Index compression

### Handling Long Conversations

**Challenge**: 100+ message threads impact performance

**Solutions**:
1. Virtual scrolling
2. Message pagination
3. Lazy highlight rendering
4. State snapshots

---

##  Future Architecture

### Planned Improvements

1. **Plugin API**: Let other plugins extend Kosmos
2. **Web Workers**: Offload indexing to background thread
3. **State Persistence**: IndexedDB for faster access
4. **Modular Architecture**: Split into sub-plugins

---

## Key Technical Decisions

### Why TypeScript?

- Type safety reduces bugs
- Better IDE support
- Self-documenting code
- Easier refactoring

### Why Adapter Pattern for Providers?

- Easy to add new AI services
- Swap providers without changing UI
- Test with mock providers
- Future-proof architecture

### Why Text-Based Highlighting?

- Survives markdown rendering
- No offset calculations needed
- Works across node boundaries
- More reliable than DOM positions

### Why Singleton for ThreadManager?

- Single source of truth
- Prevents state duplication
- Easier to debug
- Simpler data flow

---

## 🎓 Learning Resources

### Understanding the Codebase

**Start Here**:
1. `main.ts` - Plugin entry point
2. `src/settings.ts` - Configuration
3. `src/ui/ChatView.ts` - Main UI component
4. `src/services/ThreadManager.ts` - State management
5. `src/api/providers/` - AI integrations

**Key Concepts**:
- Obsidian Plugin API
- TypeScript decorators
- Async/await patterns
- DOM manipulation
- Event-driven architecture

---

*This document is a living reference and will be updated as the architecture evolves.*

**Last Updated**: December 30, 2024