import { ItemView, WorkspaceLeaf, MarkdownRenderer, Notice, Menu } from 'obsidian';
import KosmosPlugin from '../../main';
import { Message } from '../api/claude';
import { ThreadManager } from '../services/ThreadManager';
import { Thread, MessageHighlight, HighlightColor } from '../types/Thread';

export const CHAT_VIEW_TYPE = 'ai-research-chat';

export class ChatView extends ItemView {
  plugin: KosmosPlugin;
  private threadManager: ThreadManager;
  private chatContainer: HTMLElement;
  private inputContainer: HTMLElement;
  private isProcessing: boolean = false;
  private breadcrumbContainer: HTMLElement;
  private activeHighlightMenu: HTMLElement | null = null;
  private activeBranchSwitcherMenu: HTMLElement | null = null;

  constructor(leaf: WorkspaceLeaf, plugin: KosmosPlugin) {
    super(leaf);
    this.plugin = plugin;
    this.threadManager = new ThreadManager(); 
  }

  getViewType(): string {
    return CHAT_VIEW_TYPE;
  }

  getDisplayText(): string {
    return 'Kosmos';
  }

  getIcon(): string {
    return 'sparkles';
  }

  async onOpen(): Promise<void> {
    const container = this.containerEl.children[1];
    container.empty();
    container.addClass('ai-research-chat-view');

    const header = container.createEl('div', { cls: 'ai-chat-header' });
    header.createEl('h4', { text: 'Kosmos' });
    
    const headerButtons = header.createEl('div', { cls: 'ai-chat-header-buttons' });
    
    // Find Patterns button
    const patternsBtn = headerButtons.createEl('button', { 
      text: '🧩',
      cls: 'clickable-icon',
      attr: { 
        'aria-label': 'Find patterns in your vault',
        'title': 'Find patterns'
      }
    });
    patternsBtn.addEventListener('click', () => this.findPatterns());
    
    const clearBtn = headerButtons.createEl('button', { 
      text: '🗑️',
      cls: 'clickable-icon',
      attr: { 
        'aria-label': 'Clear conversation history',
        'title': 'Clear'
      }
    });
    clearBtn.addEventListener('click', () => this.clearConversation());

    const saveBtn = headerButtons.createEl('button', { 
      text: '💾',
      cls: 'clickable-icon',
      attr: { 
        'aria-label': 'Save conversation to current note',
        'title': 'Save'
      }
    }); 
    saveBtn.addEventListener('click', () => this.saveConversation());

    // Add breadcrumb navigation
    this.breadcrumbContainer = container.createEl('div', { cls: 'ai-breadcrumb-container' });
    this.updateBreadcrumbs();
    
    this.chatContainer = container.createEl('div', { cls: 'ai-chat-container' });

    this.inputContainer = container.createEl('div', { cls: 'ai-chat-input-container' });
    
    const inputWrapper = this.inputContainer.createEl('div', { cls: 'ai-chat-input-wrapper' });
    
    const textarea = inputWrapper.createEl('textarea', {
      cls: 'ai-chat-input',
      attr: { 
        placeholder: 'Message Kosmos...',
        rows: '1'
      }
    });

    const sendBtn = inputWrapper.createEl('button', {
      cls: 'ai-chat-send-button',
      attr: { 
        'aria-label': 'Send message',
        'disabled': 'true' // Start disabled
      }
    });

    sendBtn.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>
      </svg>
    `;


    // Auto-grow textarea
    textarea.addEventListener('input', () => {
      textarea.style.height = 'auto';
      textarea.style.height = textarea.scrollHeight + 'px';
  
      // Enable/disable send button based on content
      if (textarea.value.trim()) {
        sendBtn.removeAttribute('disabled');
      } else {
        sendBtn.setAttribute('disabled', 'true');
      }
    });

    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (textarea.value.trim()) {
          this.sendMessage(textarea.value);
          textarea.value = '';
          textarea.style.height = 'auto';
          sendBtn.setAttribute('disabled', 'true');
        }
      }
    });

    sendBtn.addEventListener('click', () => {
      if (textarea.value.trim()) {
        this.sendMessage(textarea.value);
        textarea.value = '';
        textarea.style.height = 'auto';
        sendBtn.setAttribute('disabled', 'true');
      }
    });

    await this.loadConversation();

    if (this.threadManager.getMessages().length === 0) {
      this.showWelcomeMessage();
    }
  }

  private showWelcomeMessage(): void {
    const welcomeMsg = this.chatContainer.createEl('div', { cls: 'ai-message ai-welcome' });
    welcomeMsg.createEl('p', { text: '✨ Welcome to Kosmos!' });
    
    const intro = welcomeMsg.createEl('p');
    intro.setText('I can help you research, organize, and connect your knowledge.');
    
    const tips = welcomeMsg.createEl('ul');
    tips.createEl('li', { text: 'Ask me about what you\'re working on' });
    tips.createEl('li', { text: 'Search your vault: "What have I written about [topic]?"' });
    tips.createEl('li', { text: 'Highlight text to add colors and create branches' });
    tips.createEl('li', { text: 'Save insights: Click 💾 to add our chat to your note' });
  }

  private async sendMessage(content: string): Promise<void> {
    if (!content.trim() || this.isProcessing) return;

    if (!this.plugin.settings.apiKey) {
      new Notice('Please set your Anthropic API key in settings');
      return;
    }

    this.isProcessing = true;

    this.threadManager.addMessage({ role: 'user', content: content.trim() });
    this.addMessageToUI('user', content.trim());

    const loadingEl = this.chatContainer.createEl('div', { 
      cls: 'ai-message ai-assistant ai-loading',
      text: 'Searching vault and thinking...'
    });

    try {
      const isVaultQuery = this.isVaultSearchQuery(content);
      
      let context = '';
      let contextSources: string[] = [];
      
      if (isVaultQuery) {
        if (!this.plugin.vaultScanner) {
          console.error('❌ VaultScanner not initialized');
          new Notice('⚠️ Vault scanner initializing. Please wait a moment and try again.');
          loadingEl.remove();
          const messages = this.threadManager.getMessages();
          if (messages.length > 0) {
            messages.pop();
          }
          this.isProcessing = false;
          return;
        }
        const vaultContextResult = await this.getVaultContext(content);
        context = vaultContextResult.context;
        contextSources = vaultContextResult.sources;
      } else {
        const noteContextResult = await this.getCurrentNoteContext();
        if (noteContextResult) {
          context = noteContextResult.context;
          contextSources = noteContextResult.sources;
        }
      }

      const response = await this.plugin.apiService.sendMessage(
        this.threadManager.getMessages(),
        this.plugin.settings.systemPrompt,
        context
      );

      loadingEl.remove();

      this.threadManager.addMessage({ role: 'assistant', content: response });
      await this.addMessageToUI('assistant', response, contextSources);

      if (this.plugin.settings.saveConversations) {
        await this.saveConversationToStorage();
      }

    } catch (error) {
      loadingEl.remove();
      console.error('Error sending message:', error);
      new Notice('⚠️ AI request failed. Check Settings → Kosmos to verify your API key.');
      
      const messages = this.threadManager.getMessages();
      if (messages.length > 0) {
        messages.pop();
      }
    } finally {
      this.isProcessing = false;
    }
  }

  private isVaultSearchQuery(query: string): boolean {
    const vaultKeywords = [
      'what have i written',
      'what did i write',
      'search my notes',
      'search vault',
      'find in my vault',
      'show me notes',
      'what notes',
      'search for',
      'find notes',
      'in my notes',
      'across my vault',
      'in my vault',
      'all notes',
      'my notes about'
    ];

    const lowerQuery = query.toLowerCase();
    return vaultKeywords.some(keyword => lowerQuery.includes(keyword));
  }

  private async getVaultContext(query: string): Promise<{context: string, sources: string[]}> {
    if (!this.plugin.vaultScanner) {
      console.error('❌ getVaultContext called but VaultScanner not initialized');
      return { context: 'Vault scanner unavailable', sources: [] };
    }

    const searchTerms = this.extractSearchTerms(query);
    
    if (searchTerms.length === 0) {
      const summary = await this.plugin.vaultScanner.getVaultSummary(20);
      return { context: summary, sources: ['Vault Summary'] };
    }

    const results = await this.plugin.vaultScanner.searchVault(searchTerms[0], 10);
    
    if (results.length === 0) {
      return { 
        context: `No notes found mentioning "${searchTerms[0]}"`,
        sources: []
      };
    }

    let context = `# Search Results for "${searchTerms[0]}"\n\n`;
    context += `Found ${results.length} notes:\n\n`;
    const sources: string[] = [];

    for (const result of results) {
      context += `## ${result.file.basename}\n`;
      context += `Relevance: ${result.relevanceScore}\n`;
      context += `Matches:\n`;
      for (const match of result.matches) {
        context += `- ${match}\n`;
      }
      context += '\n';
      
      sources.push(result.file.basename);
    }

    return { context, sources };
  }

  private extractSearchTerms(query: string): string[] {
    const cleaned = query
      .toLowerCase()
      .replace(/what have i written about/gi, '')
      .replace(/what did i write about/gi, '')
      .replace(/search my notes for/gi, '')
      .replace(/search vault for/gi, '')
      .replace(/find in my vault/gi, '')
      .replace(/show me notes about/gi, '')
      .replace(/what notes/gi, '')
      .replace(/search for/gi, '')
      .replace(/find notes about/gi, '')
      .replace(/in my notes/gi, '')
      .replace(/across my vault/gi, '')
      .replace(/in my vault/gi, '')
      .replace(/my notes about/gi, '')
      .replace(/\?/g, '')
      .trim();

    const stopWords = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by']);
    const words = cleaned.split(/\s+/);
    const filtered = words.filter(w => 
      w.length > 3 && 
      !stopWords.has(w.toLowerCase())
    );
    
    if (filtered.length === 0 && cleaned.length > 0) {
      return [cleaned];
    }
    
    return filtered;
  }

  private async findPatterns(): Promise<void> {
    if (this.isProcessing) return;

    if (!this.plugin.vaultScanner) {
      new Notice('Vault scanner not ready. Please restart Obsidian.');
      return;
    }

    this.isProcessing = true;

    const loadingEl = this.chatContainer.createEl('div', { 
      cls: 'ai-message ai-assistant ai-loading',
      text: 'Analyzing your vault for patterns...'
    });

    try {
      const patterns = await this.plugin.vaultScanner.findPatterns(3);

      loadingEl.remove();

      if (patterns.length === 0) {
        await this.addMessageToUI('assistant', 'I didn\'t find any strong patterns in your vault yet. Keep writing!');
        return;
      }

      let report = '# Patterns Found in Your Vault\n\n';
      report += 'Here are the most frequently mentioned topics:\n\n';

      for (let i = 0; i < Math.min(10, patterns.length); i++) {
        const pattern = patterns[i];
        report += `${i + 1}. **${pattern.keyword}** - mentioned in ${pattern.count} notes\n`;
      }

      report += '\n\nThese patterns show what you\'re focusing on. Want to explore any of these topics deeper?';

      await this.addMessageToUI('assistant', report);

    } catch (error) {
      loadingEl.remove();
      console.error('Error finding patterns:', error);
      new Notice('Error analyzing vault');
    } finally {
      this.isProcessing = false;
    }
  }

  // ========== HIGHLIGHTING METHODS ==========

  private async addMessageToUI(role: 'user' | 'assistant', content: string, contextSources?: string[]): Promise<void> {
    const messageEl = this.chatContainer.createEl('div', { 
      cls: `ai-message ai-${role}` 
    });

    if (role === 'assistant') {
    // Generate message ID using timestamp
    const timestamp = Date.now();
    const random = Math.random().toString(36).substr(2, 9);
    const messageId = `msg_${timestamp}_${random}`;

    messageEl.setAttribute('data-message-id', messageId);

    // STORE ID IN MESSAGE 
    const messages = this.threadManager.getMessages();
    const lastMessage = messages[messages.length - 1];
    if (lastMessage && lastMessage.role === 'assistant' && !lastMessage.id) {
      lastMessage.id = messageId;
    }

    // Render message with highlights
    await this.renderMessageWithHighlights(messageEl, content, messageId);
    
      // Add context indicator
      if (contextSources && contextSources.length > 0) {
        const contextEl = messageEl.createEl('div', { cls: 'ai-context-indicator' });
      
        const summaryEl = contextEl.createEl('div', { cls: 'context-summary' });
        summaryEl.createEl('span', { 
          text: `📚 Based on ${contextSources.length} note${contextSources.length > 1 ? 's' : ''}`,
          cls: 'context-count'
        });
      
        const detailsEl = contextEl.createEl('details', { cls: 'context-details' });
        detailsEl.createEl('summary', { text: 'Show sources' });
      
        const sourcesList = detailsEl.createEl('div', { cls: 'context-sources' });
        contextSources.forEach(source => {
          sourcesList.createEl('div', { 
            text: `• ${source}`,
            cls: 'context-source-item'
          });
        });
      }
    
      // Listen for RIGHT-CLICK (contextmenu event)
      messageEl.addEventListener('contextmenu', (e: MouseEvent) => {
        console.log('🖱️ Right-click detected');
      
        const selection = window.getSelection();
        const selectedText = selection?.toString().trim();
      
        console.log('✂️ Selected text:', selectedText);
      
        // Only show custom menu if text is selected
        if (selectedText && selectedText.length > 3) {
          e.preventDefault();
          e.stopPropagation();
          this.handleTextSelection(messageEl, e);
        }
      });
    
    } else {
      messageEl.createEl('p', { text: content });
    }

    this.chatContainer.scrollTop = this.chatContainer.scrollHeight;
  }

  private async renderMessageWithHighlights(
    messageEl: HTMLElement, 
    content: string, 
    messageId: string
  ): Promise<void> {
    const highlights = this.threadManager.getHighlights(messageId);
  
    // Create a container for the content
    const contentContainer = messageEl.createEl('div', { cls: 'message-content' });
  
    // ALWAYS render as markdown first
    await MarkdownRenderer.renderMarkdown(content, contentContainer, '', this);
  
    // If no highlights, we're done
    if (highlights.length === 0) {
      return;
    }
  
    // Now apply highlights to the rendered content
    this.applyHighlightsToRenderedContent(contentContainer, highlights, messageId);
  }

  private applyHighlightsToRenderedContent(
    container: HTMLElement,
    highlights: MessageHighlight[],
    messageId: string
  ): void {
    console.log('🎨 Applying', highlights.length, 'highlights to message:', messageId);
  
    // Sort highlights by text length (longest first to avoid partial matches)
    const sortedHighlights = [...highlights].sort((a, b) => b.text.length - a.text.length);
  
    // Get all the text content as one string
    const fullText = container.textContent || '';
    console.log('📝 Full text content length:', fullText.length);
  
    // Process each highlight
    for (const highlight of sortedHighlights) {
      const searchText = highlight.text;
    
      console.log('🔍 Looking for highlight text:', searchText.substring(0, 50));
    
      // Find the text in the full content
      const globalIndex = fullText.indexOf(searchText);
    
      if (globalIndex === -1) {
        console.warn('⚠️ Could not find text to highlight:', searchText.substring(0, 50));
        continue;
      }
    
      console.log('✅ Found text at global index:', globalIndex);
    
      // Collect all text nodes
      const walker = document.createTreeWalker(
        container,
        NodeFilter.SHOW_TEXT,
        null
      );
    
      const textNodes: Text[] = [];
      let node: Node | null;
      while (node = walker.nextNode()) {
        textNodes.push(node as Text);
      }
    
      // Build a map of text node positions
      let currentPos = 0;
      const nodePositions: Array<{node: Text, start: number, end: number}> = [];
    
      for (const textNode of textNodes) {
        const length = (textNode.textContent || '').length;
        nodePositions.push({
          node: textNode,
          start: currentPos,
          end: currentPos + length
        });
        currentPos += length;
      }
    
      // Find which nodes the highlight spans
      const highlightStart = globalIndex;
      const highlightEnd = globalIndex + searchText.length;
    
      const affectedNodes = nodePositions.filter(np => 
        !(np.end <= highlightStart || np.start >= highlightEnd)
      );
    
      console.log('📍 Highlight spans', affectedNodes.length, 'text node(s)');
    
      if (affectedNodes.length === 0) {
        console.error('❌ No text nodes found for highlight range');
        continue;
      }
    
      // Apply highlight across all affected nodes
      for (let i = affectedNodes.length - 1; i >= 0; i--) {
        const {node, start, end} = affectedNodes[i];
      
        const nodeStart = Math.max(0, highlightStart - start);
        const nodeEnd = Math.min(end - start, highlightEnd - start);
      
        console.log(`📍 Node ${i}: highlighting from ${nodeStart} to ${nodeEnd}`);
      
        // Only create highlight span for first node, others just get wrapped
        if (i === 0) {
          this.highlightWithinSingleNode(node, nodeStart, nodeEnd, highlight, messageId);
        } else {
          // For subsequent nodes, wrap in plain highlight span (no branch button)
          this.wrapTextInHighlight(node, nodeStart, nodeEnd, highlight, messageId);
        }
      }
    }
  
    console.log('✅ Finished applying highlights');
  }

  private wrapTextInHighlight(
    textNode: Text,
    startOffset: number,
    endOffset: number,
    highlight: MessageHighlight,
    messageId: string
  ): void {
    const text = textNode.textContent || '';
    const before = text.substring(0, startOffset);
    const highlighted = text.substring(startOffset, endOffset);
    const after = text.substring(endOffset);
  
    const parent = textNode.parentElement;
    if (!parent) return;
  
    // Create highlight span (continuation of multi-node highlight)
    const highlightSpan = document.createElement('span');
    highlightSpan.className = `text-highlight text-highlight-${highlight.color}`;
    highlightSpan.setAttribute('data-highlight-id', highlight.id);
    highlightSpan.textContent = highlighted;
  
    // ADDED: Right-click menu for this segment too!
    highlightSpan.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.showHighlightContextMenu(messageId, highlight.id, e);
    });
  
    console.log('🎨 Created continuation highlight span:', highlighted.substring(0, 20));
  
    // Replace text node
    const fragment = document.createDocumentFragment();
  
    if (before) {
      fragment.appendChild(document.createTextNode(before));
    }
  
    fragment.appendChild(highlightSpan);
  
    if (after) {
      fragment.appendChild(document.createTextNode(after));
    }
  
    parent.replaceChild(fragment, textNode);
  }

  private highlightWithinSingleNode(
    textNode: Text,
    startOffset: number,
    endOffset: number,
    highlight: MessageHighlight,
    messageId: string
  ): void {
    const text = textNode.textContent || '';
    const before = text.substring(0, startOffset);
    const highlighted = text.substring(startOffset, endOffset);
    const after = text.substring(endOffset);
  
    const parent = textNode.parentElement;
    if (!parent) {
      console.error('❌ No parent element for text node');
      return;
    }
  
    // Create highlight span
    const highlightSpan = document.createElement('span');
    highlightSpan.className = `text-highlight text-highlight-${highlight.color}`;
    highlightSpan.setAttribute('data-highlight-id', highlight.id);
    highlightSpan.textContent = highlighted;
  
    console.log('🎨 Created highlight span:', highlighted.substring(0, 30));
  
    // Add branch button
    const branchBtn = document.createElement('button');
    branchBtn.className = 'highlight-branch-btn';
    branchBtn.textContent = '↳';
    branchBtn.setAttribute('data-highlight-id', highlight.id);
    branchBtn.setAttribute('data-message-id', messageId);
  
    branchBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.branchFromHighlight(messageId, highlight.id);
    });
  
    highlightSpan.appendChild(branchBtn);
  
    // Right-click menu for highlight
    highlightSpan.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.showHighlightContextMenu(messageId, highlight.id, e);
    });
  
    // Replace text node
    const fragment = document.createDocumentFragment();
  
    if (before) {
      fragment.appendChild(document.createTextNode(before));
    }
  
    fragment.appendChild(highlightSpan);
  
    if (after) {
      fragment.appendChild(document.createTextNode(after));
    }
  
    parent.replaceChild(fragment, textNode);
  
    console.log('✅ Highlight applied successfully!');
  }

  private escapeHtml(text: string): string {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  private handleTextSelection(messageEl: HTMLElement, e: MouseEvent): void {
    console.log('🔍 handleTextSelection called');
  
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
  
    const selectedText = selection.toString().trim();
    console.log('📝 Selected text:', selectedText);
  
    if (!selectedText || selectedText.length < 3) return;
  
    // Checks if selection contain any existing highlights
    const range = selection.getRangeAt(0);
    const fragment = range.cloneContents();
    const hasExistingHighlight = fragment.querySelector('.text-highlight') !== null;
  
    if (hasExistingHighlight) {
      new Notice('⚠️ Selection contains existing highlights. Right-click the highlight to modify or remove it first.');
      return;
    }
  
    // Find the message element
    let actualMessageEl: HTMLElement | null = null;
    let currentNode: HTMLElement | null = range.commonAncestorContainer.parentElement;
  
    while (currentNode) {
      if (currentNode.classList?.contains('ai-message') && 
          currentNode.classList?.contains('ai-assistant')) {
        actualMessageEl = currentNode;
        break;
      }
      currentNode = currentNode.parentElement;
    }
  
    if (!actualMessageEl) {
      console.error('❌ Could not find message element');
      return;
    }
  
    const messageId = actualMessageEl.getAttribute('data-message-id');
    if (!messageId) {
      console.error('❌ No message ID');
      return;
    }
  
    console.log('🎯 Message ID:', messageId);
  
    // Close any existing menu
    this.closeHighlightMenu();
  
    // Show menu - Using dummy offsets since I am just matching by text now
    this.showHighlightMenu(
      selectedText,
      messageId,
      0, // Dummy offset
      selectedText.length, // Dummy offset
      e.clientX,
      e.clientY
    );
  }

  private showHighlightMenu(
    text: string, 
    messageId: string,
    startOffset: number,
    endOffset: number,
    x: number, 
    y: number
  ): void {
    console.log('🎨 showHighlightMenu called at:', x, y);
  
    const menu = document.createElement('div');
    menu.className = 'highlight-toolbar';
  
    // Temporarily position off-screen to measure size
    menu.style.position = 'fixed';
    menu.style.visibility = 'hidden';
    menu.style.left = '0px';
    menu.style.top = '0px';
  
    // Branch button (primary action)
    const branchBtn = menu.createEl('button', { 
      cls: 'toolbar-btn toolbar-primary',
      attr: { 'title': 'Branch - Discuss this in depth' }
    });
    branchBtn.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
        <path d="M5 3.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm0 2.122a2.25 2.25 0 10-1.5 0v.878A2.25 2.25 0 005.75 8.5h1.5v2.128a2.251 2.251 0 101.5 0V8.5h1.5a2.25 2.25 0 002.25-2.25v-.878a2.25 2.25 0 10-1.5 0v.878a.75.75 0 01-.75.75h-4.5A.75.75 0 015 6.25v-.878zm3.75 7.378a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm3-8.75a.75.75 0 100-1.5.75.75 0 000 1.5z"/>
      </svg>
      <span>Branch</span>
    `;
    branchBtn.onclick = () => {
      this.createBranchFromSelection(messageId, text);
      this.closeHighlightMenu();
      window.getSelection()?.removeAllRanges();
    };
  
    // Divider
    menu.createEl('div', { cls: 'toolbar-divider' });
  
    // Colors with USER-DEFINED meanings from settings (SHOW ALL)
    const colors: Array<{value: HighlightColor, color: string, emoji: string, meaning: string}> = [
      { 
        value: 'yellow', 
        color: '#fdd835', 
        emoji: '🟡',
        meaning: this.plugin.settings.highlightYellow 
      },
      { 
        value: 'green', 
        color: '#4caf50', 
        emoji: '🟢',
        meaning: this.plugin.settings.highlightGreen 
      },
      { 
        value: 'blue', 
        color: '#2196f3', 
        emoji: '🔵',
        meaning: this.plugin.settings.highlightBlue 
      },
      { 
        value: 'pink', 
        color: '#e91e63', 
        emoji: '🔴',
        meaning: this.plugin.settings.highlightPink 
      },
      { 
        value: 'purple', 
        color: '#9c27b0', 
        emoji: '🟣',
        meaning: this.plugin.settings.highlightPurple 
      }
    ];
  
    colors.forEach(color => {
      const colorBtn = menu.createEl('button', { 
        cls: 'toolbar-btn toolbar-color',
        attr: { 'title': `${color.emoji} ${color.meaning}` }
      });
      colorBtn.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
          <rect x="2" y="2" width="12" height="12" rx="2" fill="${color.color}" opacity="0.3"/>
          <rect x="2" y="2" width="12" height="12" rx="2" stroke="${color.color}" stroke-width="2"/>
        </svg>
      `;
      colorBtn.onclick = async () => {
        this.applyHighlight(text, color.value, messageId, startOffset, endOffset);
        this.closeHighlightMenu();
        window.getSelection()?.removeAllRanges();
        new Notice(`${color.emoji} ${color.meaning}: "${text.substring(0, 30)}..."`);
      };
    });
  
    // Add to DOM (still hidden) to measure size ugh! DOM ...DOM DOM DOM !!!
    document.body.appendChild(menu);
  
    // Function to calculate and apply position
    const positionMenu = () => {
      const menuRect = menu.getBoundingClientRect();
      const menuWidth = menuRect.width;
      const menuHeight = menuRect.height;
    
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
    
      let finalX = x;
      let finalY = y;
    
      // Check right edge
      if (x + menuWidth > viewportWidth - 10) {
        finalX = viewportWidth - menuWidth - 10;
      }
    
      // Check left edge
      if (finalX < 10) {
        finalX = 10;
      }
    
      // Check bottom edge
      if (y + menuHeight > viewportHeight - 10) {
        finalY = y - menuHeight - 10;
      }
    
      // Check top edge
      if (finalY < 10) {
        finalY = 10;
      }
    
      // Apply position
      menu.style.left = `${finalX}px`;
      menu.style.top = `${finalY}px`;
    
      // Check if truncated
      const isMenuTruncated = (finalX + menuWidth > viewportWidth - 10);
      if (isMenuTruncated) {
        menu.classList.add('truncated');
      } else {
        menu.classList.remove('truncated');
      }
    
      console.log('📍 Repositioned menu to:', finalX, finalY);
    };
  
    // Position initially
    positionMenu();
  
    // Make visible
    menu.style.visibility = 'visible';
    menu.style.zIndex = '99999';
  
    this.activeHighlightMenu = menu;
  
    // Listen for window resize
    const resizeHandler = () => {
      if (this.activeHighlightMenu === menu) {
        positionMenu();
      }
    };
  
    window.addEventListener('resize', resizeHandler);
  
    console.log('✅ Menu positioned with resize handler');

    // Close menu handlers
    const closeMenu = () => {
      window.removeEventListener('resize', resizeHandler);
      this.closeHighlightMenu();
    };

    setTimeout(() => {
      const clickHandler = (e: MouseEvent) => {
        if (!menu.contains(e.target as Node)) {
          document.removeEventListener('click', clickHandler);
          document.removeEventListener('contextmenu', contextHandler);
          document.removeEventListener('keydown', escapeHandler);
          closeMenu();
        }
      };
    
      const contextHandler = (e: MouseEvent) => {
        if (!menu.contains(e.target as Node)) {
          document.removeEventListener('click', clickHandler);
          document.removeEventListener('contextmenu', contextHandler);
          document.removeEventListener('keydown', escapeHandler);
          closeMenu();
        }
      };
    
      const escapeHandler = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          document.removeEventListener('click', clickHandler);
          document.removeEventListener('contextmenu', contextHandler);
          document.removeEventListener('keydown', escapeHandler);
          closeMenu();
        }
      };
    
      document.addEventListener('click', clickHandler);
      document.addEventListener('contextmenu', contextHandler);
      document.addEventListener('keydown', escapeHandler);
    }, 100);
  }

  // Attach right-click event listener for highlighting
  private attachHighlightListeners(messageEl: HTMLElement, messageId: string): void {
    console.log('🔗 Attaching highlight listeners to message:', messageId);
  
    messageEl.addEventListener('contextmenu', (e: MouseEvent) => {
      console.log('🖱️ Right-click detected on message:', messageId);
    
      const selection = window.getSelection();
      const selectedText = selection?.toString().trim();
    
      console.log('✂️ Selected text:', selectedText);
    
      if (selectedText && selectedText.length > 3) {
        e.preventDefault();
        e.stopPropagation();
        this.handleTextSelection(messageEl, e);
      }
    });
  
    console.log('✅ Listeners attached for message:', messageId);
  }
  
    // Show context menu for existing highlight (right-click)
    private showHighlightContextMenu(messageId: string, highlightId: string, e: MouseEvent): void {
      this.closeHighlightMenu();

      const menu = document.createElement('div');
      menu.className = 'highlight-menu';
  
      // Temporarily position off-screen to measure
      menu.style.position = 'fixed';
      menu.style.visibility = 'hidden';
      menu.style.left = '0px';
      menu.style.top = '0px';
      menu.style.zIndex = '99999';

      // Change color section
      menu.createEl('div', { 
        cls: 'highlight-menu-header',
        text: 'Change to:'
      });

      // Colors with USER-DEFINED meanings
      const colors: Array<{value: HighlightColor, emoji: string, meaning: string}> = [
        { value: 'yellow', emoji: '🟡', meaning: this.plugin.settings.highlightYellow },
        { value: 'green', emoji: '🟢', meaning: this.plugin.settings.highlightGreen },
        { value: 'blue', emoji: '🔵', meaning: this.plugin.settings.highlightBlue },
        { value: 'pink', emoji: '🔴', meaning: this.plugin.settings.highlightPink },
        { value: 'purple', emoji: '🟣', meaning: this.plugin.settings.highlightPurple }
      ];

      colors.forEach(color => {
        const colorBtn = menu.createEl('button', { 
          cls: 'highlight-menu-item',
          text: `${color.emoji} ${color.meaning}`
        });
        colorBtn.onclick = async () => {
          this.changeHighlightColor(messageId, highlightId, color.value);
          this.closeHighlightMenu();
        };
      });

      // Delete highlight
      menu.createEl('div', { cls: 'highlight-menu-divider' });
      const deleteBtn = menu.createEl('button', { 
        cls: 'highlight-menu-item highlight-menu-delete',
        text: '🗑️ Remove highlight'
      });
      deleteBtn.onclick = async () => {
        this.removeHighlight(messageId, highlightId);
        this.closeHighlightMenu();
      };

      // Add to DOM to measure
      document.body.appendChild(menu);
  
      // Smart positioning (keep on screen)
      const menuRect = menu.getBoundingClientRect();
      const menuWidth = menuRect.width;
      const menuHeight = menuRect.height;
  
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
  
      let finalX = e.clientX;
      let finalY = e.clientY + 10;
  
      // Check right edge
      if (finalX + menuWidth > viewportWidth - 10) {
        finalX = viewportWidth - menuWidth - 10;
      }
  
      // Check left edge
      if (finalX < 10) {
        finalX = 10;
      }  
  
      // Check bottom edge
      if (finalY + menuHeight > viewportHeight - 10) {
        finalY = e.clientY - menuHeight - 10; 
      }
  
      // Check top edge
      if (finalY < 10) {
        finalY = 10;
      }
  
      // Apply final position
      menu.style.left = `${finalX}px`;
      menu.style.top = `${finalY}px`;
      menu.style.visibility = 'visible';
  
      this.activeHighlightMenu = menu;

      setTimeout(() => {
        document.addEventListener('click', () => this.closeHighlightMenu(), { once: true });
      }, 100);
  }

  private async applyHighlight(  
    text: string, 
    color: HighlightColor, 
    messageId: string,
    startOffset: number,
    endOffset: number
  ): Promise<void> {
    const highlight: MessageHighlight = {
      id: `hl_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      text: text,
      color: color,
      startOffset: 0,
      endOffset: text.length,
      createdAt: Date.now()
    };

    this.threadManager.addHighlight(messageId, highlight);
  
    await this.rerenderMessage(messageId);
  
    await this.saveConversationToStorage();
  
    new Notice(`✨ Highlighted in ${color}`);
  }

  private async changeHighlightColor(
    messageId: string, 
    highlightId: string, 
    newColor: HighlightColor
  ): Promise<void> {  
    const highlights = this.threadManager.getHighlights(messageId);
    const highlight = highlights.find(h => h.id === highlightId);
  
    if (highlight) {
      this.threadManager.removeHighlight(messageId, highlightId);
      this.threadManager.addHighlight(messageId, { ...highlight, color: newColor });
    
      await this.rerenderMessage(messageId);  
      await this.saveConversationToStorage();  
    
      new Notice(`Changed to ${newColor}`);
    }
  }

  private async removeHighlight(
    messageId: string, 
    highlightId: string
  ): Promise<void> {  
    this.threadManager.removeHighlight(messageId, highlightId);
    await this.rerenderMessage(messageId);  
    await this.saveConversationToStorage();  
  
    new Notice('Highlight removed');
  }

  private async rerenderMessage(messageId: string): Promise<void> { 
    console.log('🔄 Rerendering message:', messageId);
  
    const messageEl = this.chatContainer.querySelector(`[data-message-id="${messageId}"]`) as HTMLElement;
    if (!messageEl) {
      console.error('❌ Could not find message element:', messageId);
      return;
    }

    const messages = this.threadManager.getMessages();
    const message = messages.find(m => m.id === messageId);

    if (!message) {
      console.error('❌ Could not find message with ID:', messageId);
      return;
    }

    console.log('📝 Rerendering message content (first 100 chars):', message.content.substring(0, 100));

    const newMessageEl = document.createElement('div');
    newMessageEl.className = messageEl.className;
    newMessageEl.setAttribute('data-message-id', messageId);
  
    messageEl.replaceWith(newMessageEl);
  
    await this.renderMessageWithHighlights(newMessageEl, message.content, messageId);
  
    this.attachHighlightListeners(newMessageEl, messageId);
  
    console.log('✅ Message re-rendered completely');
  }

  private branchFromHighlight(messageId: string, highlightId: string): void {
    const highlights = this.threadManager.getHighlights(messageId);
    const highlight = highlights.find(h => h.id === highlightId);
    
    if (!highlight) return;

    this.createBranchFromSelection(messageId, highlight.text);
  }

  private async createBranchFromSelection(messageId: string, selectedText: string): Promise<void> {
    const excerpt = selectedText.length > 50 
      ? selectedText.substring(0, 50) + '...'
      : selectedText;
    
    this.threadManager.createBranch(messageId, `About: "${excerpt}"`);
    
    this.chatContainer.empty();
    
    const contextEl = this.chatContainer.createEl('div', { cls: 'branch-context' });
    contextEl.createEl('strong', { text: '📎 Branched from highlighted text:' });
    const quoteEl = contextEl.createEl('p', { cls: 'branch-quote' });
    quoteEl.createEl('em', { text: `"${selectedText}"` });
    
    this.threadManager.addMessage({
      role: 'assistant',
      content: `You've asked about: "${selectedText}"\n\nWhat would you like to know about this?`
    });
    
    await this.addMessageToUI('assistant', 
      `You've asked about: "${selectedText}"\n\nWhat would you like to know about this?`
    );
    
    this.updateBreadcrumbs();
    this.showBranchActions();
    
    const textarea = this.inputContainer.querySelector('textarea');
    if (textarea) {
      (textarea as HTMLTextAreaElement).focus();
    }
    
    new Notice('✨ Branch created from highlight');
  }

  // ========== END HIGHLIGHTING METHODS ==========

  private async getCurrentNoteContext(): Promise<{context: string, sources: string[]} | undefined> {
    const activeFile = this.app.workspace.getActiveFile();
    if (!activeFile) return undefined;

    const content = await this.app.vault.read(activeFile);
    return {
      context: `# Current Note: ${activeFile.basename}\n\n${content}`,
      sources: [activeFile.basename]
    };
  }

  private clearConversation(): void {
    this.threadManager.clear();
    this.chatContainer.empty();
    this.showWelcomeMessage();
    this.updateBreadcrumbs();
    this.saveConversationToStorage();
    new Notice('Conversation cleared');
  }

  private async saveConversation(): Promise<void> {
    if (this.threadManager.getMessages().length === 0) {
      new Notice('No conversation to save');
      return;
    }

    const activeFile = this.app.workspace.getActiveFile();
    if (!activeFile) {
      new Notice('Open a note to save the conversation');
      return;
    }

    // Check if there are any highlights
    const allHighlights = this.threadManager.getAllHighlights();
    const hasHighlights = Array.from(allHighlights.values()).some(h => h.length > 0);

    // Show save options menu
    if (hasHighlights) {
      this.showSaveOptionsMenu(activeFile);
    } else {
      // No highlights - just save everything
      await this.saveFullConversation(activeFile);
    }
  }

  // Show menu to choose what to save
  private showSaveOptionsMenu(file: any): void {
    const menu = document.createElement('div');
    menu.className = 'highlight-menu save-options-menu';
  
    // Position near the save button
    const saveButton = this.containerEl.querySelector('.ai-chat-header-buttons button[title="Save"]');
    if (saveButton) {
      const rect = saveButton.getBoundingClientRect();
      menu.style.left = `${rect.left}px`;
      menu.style.top = `${rect.bottom + 5}px`;
    } else {
      menu.style.left = '50%';
      menu.style.top = '100px';
      menu.style.transform = 'translateX(-50%)';
    }

    menu.createEl('div', { 
      cls: 'highlight-menu-header',
      text: 'What to save?'
    });

    // Option 1: Save entire conversation
    const saveAllBtn = menu.createEl('button', { 
      cls: 'highlight-menu-item',
      text: '📄 Save entire conversation'
    });
    saveAllBtn.onclick = async () => {
      await this.saveFullConversation(file);
      menu.remove();
    };

    // Option 2: Save only highlights
    const saveHighlightsBtn = menu.createEl('button', { 
      cls: 'highlight-menu-item highlight-menu-primary',
      text: '✨ Save highlights only'
    });
    saveHighlightsBtn.onclick = async () => {
      await this.saveHighlightsOnly(file);
      menu.remove();
    };

    // Cancel option
    menu.createEl('div', { cls: 'highlight-menu-divider' });
    const cancelBtn = menu.createEl('button', { 
      cls: 'highlight-menu-item',
      text: '✕ Cancel'
    });
    cancelBtn.onclick = () => {
      menu.remove();
    };

    document.body.appendChild(menu);

    // Close on click outside
    setTimeout(() => {
      document.addEventListener('click', (e) => {
        if (!menu.contains(e.target as Node)) {
          menu.remove();
       }
      }, { once: true });
    }, 100);
  }

  // Save full conversation (all messages)
  private async saveFullConversation(file: any): Promise<void> {
    let conversationMd = '\n\n---\n## AI Conversation\n\n';
  
    for (const msg of this.threadManager.getMessages()) {
      const role = msg.role === 'user' ? '**You**' : '**AI**';
      conversationMd += `${role}: ${msg.content}\n\n`;
    }

    const currentContent = await this.app.vault.read(file);
    await this.app.vault.modify(file, currentContent + conversationMd);

    new Notice('💾 Full conversation saved to note');
  }

  // Save only highlighted portions
  private async saveHighlightsOnly(file: any): Promise<void> {
    let conversationMd = '\n\n---\n## Key Highlights from AI Conversation\n\n';
  
    const messages = this.threadManager.getMessages();
    const allHighlights = this.threadManager.getAllHighlights();
  
    // Map colors to user meanings
    const colorMeanings: Record<HighlightColor, string> = {
      yellow: this.plugin.settings.highlightYellow,
      green: this.plugin.settings.highlightGreen,
      blue: this.plugin.settings.highlightBlue,
      pink: this.plugin.settings.highlightPink,
      purple: this.plugin.settings.highlightPurple
    };
  
    let hasAnyHighlights = false;
  
    for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
  
    // Find the messageId from the DOM since I can't recreate it exactly
    const allMessageEls = Array.from(this.chatContainer.querySelectorAll('.ai-message.ai-assistant'));
    const assistantMessages = messages.filter(m => m.role === 'assistant');
    const msgIndex = assistantMessages.indexOf(msg);
  
    if (msgIndex === -1 || msgIndex >= allMessageEls.length) continue;
  
    const messageEl = allMessageEls[msgIndex] as HTMLElement;
    const messageId = messageEl.getAttribute('data-message-id');
  
    if (!messageId) continue;
  
    const highlights = allHighlights.get(messageId) || [];
    
    if (highlights.length > 0) {
      hasAnyHighlights = true;
      const role = msg.role === 'user' ? '**You**' : '**AI**';
      
      conversationMd += `### ${role}\n\n`;
      
      const sortedHighlights = [...highlights].sort((a, b) => a.startOffset - b.startOffset);
      
      sortedHighlights.forEach((highlight) => {
        const colorEmoji = {
          yellow: '🟡',
          green: '🟢',
          blue: '🔵',
          pink: '🔴',
          purple: '🟣'
        }[highlight.color];
        
        const meaning = colorMeanings[highlight.color];
        
        // Include the meaning in the saved note
        conversationMd += `- ${colorEmoji} **[${meaning}]** ==**${highlight.text}**==\n`;
      });
      
      conversationMd += '\n';
    }
  }

  if (!hasAnyHighlights) {
    new Notice('No highlights to save');
    return;
  }

  const currentContent = await this.app.vault.read(file);
  await this.app.vault.modify(file, currentContent + conversationMd);

  new Notice(`✨ ${this.countTotalHighlights(allHighlights)} highlights saved to note`);
}

  // Count total highlights
  private countTotalHighlights(highlightsMap: Map<string, MessageHighlight[]>): number {
    let count = 0;
    for (const highlights of highlightsMap.values()) {
      count += highlights.length;
    }
    return count;
  }

  private async loadConversation(): Promise<void> {
    const data = await this.plugin.loadData();
    if (data?.threadManager) {
      this.threadManager.fromJSON(data.threadManager);
    
      for (const msg of this.threadManager.getMessages()) {
        if (msg.role === 'assistant') {
          const messageId = msg.id || `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
          if (!msg.id) {
            msg.id = messageId;
          }
        
          const messageEl = this.chatContainer.createEl('div', { 
            cls: `ai-message ai-${msg.role}` 
          });
        
          messageEl.setAttribute('data-message-id', messageId);
        
          await this.renderMessageWithHighlights(messageEl, msg.content, messageId);
        
          // Call helper method
          this.attachHighlightListeners(messageEl, messageId);
        
        } else {
          const messageEl = this.chatContainer.createEl('div', { 
            cls: `ai-message ai-${msg.role}` 
          });
          messageEl.createEl('p', { text: msg.content });
        }
      
        this.chatContainer.scrollTop = this.chatContainer.scrollHeight;
      }
    
      this.updateBreadcrumbs();
    }
  }

  private async saveConversationToStorage(): Promise<void> {
    const data = await this.plugin.loadData() || {};
    data.threadManager = this.threadManager.toJSON();
    await this.plugin.saveData(data);
  }

  async onClose(): Promise<void> {
    if (this.plugin.settings.saveConversations) {
      await this.saveConversationToStorage();
    }
  }

  private updateBreadcrumbs(): void {
    this.breadcrumbContainer.empty();

    if (!this.threadManager.isInBranch()) {
      // Hide breadcrumbs when in main thread
      this.breadcrumbContainer.style.display = 'none';
      return;
    }

    this.breadcrumbContainer.style.display = 'flex';

    const breadcrumbs = this.threadManager.getBreadcrumbs();

    breadcrumbs.forEach((label, index) => {
      if (index > 0) {
        this.breadcrumbContainer.createEl('span', { 
          text: ' → ',
          cls: 'breadcrumb-separator'
        });
      }
  
      this.breadcrumbContainer.createEl('span', { 
        text: label,
        cls: index === breadcrumbs.length - 1 ? 'breadcrumb-active' : 'breadcrumb-link'
      });
    });

    // Add branch switcher button (if siblings exist)
    const siblings = this.threadManager.getSiblingBranches();
  
    if (siblings.length > 0) {
      const switcherBtn = this.breadcrumbContainer.createEl('button', {
        text: '🔀',
        cls: 'breadcrumb-switcher-btn',
        attr: { 'title': 'Switch to another branch' }
      });
      switcherBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.showBranchSwitcher(siblings);
      });
    }

    // Add back button
    const backBtn = this.breadcrumbContainer.createEl('button', {
      text: '← Back',
      cls: 'breadcrumb-back-btn'
    });
    backBtn.addEventListener('click', () => this.goBackToParent());
  }

  // Show branch switcher menu
  private showBranchSwitcher(siblings: Thread[]): void {
    // Close any existing menu
    this.closeBranchSwitcher();
  
    // Get button position
    const switcherBtn = this.breadcrumbContainer.querySelector('.breadcrumb-switcher-btn');
    if (!switcherBtn) return;
  
    const rect = switcherBtn.getBoundingClientRect();
  
    // Create menu
    const menu = document.createElement('div');
    menu.className = 'branch-switcher-menu';
    menu.style.position = 'fixed';
    menu.style.left = `${rect.left}px`;
    menu.style.top = `${rect.bottom + 5}px`;
    menu.style.zIndex = '99999';
  
    // Header
    menu.createEl('div', { 
      cls: 'branch-switcher-header',
      text: 'Switch to branch:'
    });
  
    // Current branch (checked)
    const currentThread = this.threadManager.getActiveThread();
    const currentItem = menu.createEl('div', { cls: 'branch-switcher-item branch-switcher-current' });
    currentItem.createEl('span', { text: '✓', cls: 'branch-switcher-check' });
    currentItem.createEl('span', { 
      text: currentThread.branchLabel || 'Current Branch',
      cls: 'branch-switcher-label'
    });
  
    // Sibling branches
    siblings.forEach(sibling => {
      const item = menu.createEl('div', { cls: 'branch-switcher-item' });
    
      // Empty space for alignment
      item.createEl('span', { text: ' ', cls: 'branch-switcher-check' });
    
      const label = item.createEl('span', { 
        text: sibling.branchLabel || 'Branch',
        cls: 'branch-switcher-label'
      });
    
      // Show message count
      const count = item.createEl('span', { 
        text: `${sibling.messages.length} msg`,
        cls: 'branch-switcher-count'
      });
    
      item.addEventListener('click', () => {
        this.switchToBranch(sibling.id);
        this.closeBranchSwitcher();
      });
    
      item.addEventListener('mouseenter', () => {
        item.classList.add('branch-switcher-hover');
      });
    
      item.addEventListener('mouseleave', () => {
        item.classList.remove('branch-switcher-hover');
      });
    });
  
    document.body.appendChild(menu);
    this.activeBranchSwitcherMenu = menu;
  
    // Close on click outside
    setTimeout(() => {
      document.addEventListener('click', () => this.closeBranchSwitcher(), { once: true });
    }, 100);
  }

  // Close branch switcher menu
  private closeBranchSwitcher(): void {
    if (this.activeBranchSwitcherMenu) {
      this.activeBranchSwitcherMenu.remove();
      this.activeBranchSwitcherMenu = null;
    }
  }

  // Switch to a different branch
  private async switchToBranch(branchId: string): Promise<void> {
    this.threadManager.switchThread(branchId);
    await this.refreshThreadDisplay();
    new Notice('✨ Switched to branch');
  }

  private showBranchActions(): void {
    const existing = this.containerEl.querySelector('.branch-actions');
    if (existing) {
      existing.remove();
    }
  
    const actionsContainer = this.containerEl.children[1].createEl('div', { 
      cls: 'branch-actions' 
    });
  
    this.containerEl.children[1].insertBefore(
      actionsContainer, 
      this.inputContainer
    );
  
    const mergeBtn = actionsContainer.createEl('button', {
      text: '✨ Smart Merge',
      cls: 'branch-action-btn branch-merge'
    });
    mergeBtn.addEventListener('click', () => this.handleMergeBranch());
  
    const saveBtn = actionsContainer.createEl('button', {
      text: '💾 Save as Note',
      cls: 'branch-action-btn branch-save'
    });
    saveBtn.addEventListener('click', () => this.handleSaveBranch());
  
    const discardBtn = actionsContainer.createEl('button', {
      text: '🗑️ Discard',
      cls: 'branch-action-btn branch-discard'
    });
    discardBtn.addEventListener('click', () => this.handleDiscardBranch());
  }

  private async goBackToParent(): Promise<void> {
    if (!this.threadManager.goToParent()) {
      return;
    }
  
    await this.refreshThreadDisplay();
  }

  private async handleMergeBranch(): Promise<void> {
    const messages = this.threadManager.getMessages();
  
    if (messages.length === 0) {
      new Notice('Branch is empty, nothing to merge');
      this.handleDiscardBranch();
      return;
    }
  
    new Notice('✨ AI is summarizing the branch...');
  
    try {
      const conversationText = messages.map(msg => 
        `${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content}`
      ).join('\n\n');
  
      const summaryPrompt = `Please create a concise 2-3 sentence summary of this conversation branch. Focus on the key points discussed and conclusions reached:\n\n${conversationText}`;
  
      const aiSummary = await this.plugin.apiService.sendMessage(
        [{ role: 'user', content: summaryPrompt }],
        'You are a helpful assistant that creates concise summaries of conversations.'
      );
  
      this.threadManager.mergeBranch(aiSummary);
      await this.refreshThreadDisplay();
  
      new Notice('✅ Branch merged with AI summary');
    } catch (error) {
      console.error('Error generating AI summary:', error);
      
      let summary = 'Branch discussion:\n';
      messages.forEach(msg => {
        const preview = msg.content.substring(0, 100);
        summary += `- ${msg.role === 'user' ? 'Q' : 'A'}: ${preview}...\n`;
      });
      
      this.threadManager.mergeBranch(summary);
      await this.refreshThreadDisplay();
      
      new Notice('⚠️ Branch merged (AI summary unavailable)');
    }
  }

  private async handleSaveBranch(): Promise<void> {
    const messages = this.threadManager.getMessages();
  
    if (messages.length === 0) {
      new Notice('Branch is empty, nothing to save');
      return;
    }
  
    const thread = this.threadManager.getActiveThread();
    const noteName = thread.branchLabel || 'Branch Discussion';
  
    let noteContent = `# ${noteName}\n\n`;
    noteContent += `Created from branch on ${new Date().toLocaleDateString()}\n\n`;
    noteContent += '---\n\n';
  
    messages.forEach(msg => {
      const role = msg.role === 'user' ? '**You**' : '**AI**';
      noteContent += `${role}: ${msg.content}\n\n`;
    });
  
    try {
      const fileName = `${noteName.replace(/[^a-z0-9]/gi, '_')}.md`;
      await this.app.vault.create(fileName, noteContent);
      new Notice(`Branch saved as "${fileName}"`);
    
      this.threadManager.goToParent();
      await this.refreshThreadDisplay();
    } catch (error) {
      console.error('Error saving branch as note:', error);
      new Notice('Error saving note');
    }
  }

  private async handleDiscardBranch(): Promise<void> {
    this.threadManager.discardBranch();
    await this.refreshThreadDisplay();
    new Notice('Branch discarded');
  }

  private async refreshThreadDisplay(): Promise<void> {
    this.chatContainer.empty();
  
    const existing = this.containerEl.querySelector('.branch-actions');
    if (existing) {
      existing.remove();
    }
  
    const messages = this.threadManager.getMessages();
  
    if (messages.length === 0) {
      this.showWelcomeMessage();
    } else {
      for (const msg of messages) {
        await this.addMessageToUI(msg.role, msg.content);
      }
    }
  
    this.updateBreadcrumbs();
  
    if (this.threadManager.isInBranch()) {
      this.showBranchActions();
    }
  }

  // Close/remove the highlight menu
  private closeHighlightMenu(): void {
    if (this.activeHighlightMenu) {
      // Remove all event listeners due to resize handler being being cleaned up automatically
      // since there is a check if menu === activeHighlightMenu in the handler)
      this.activeHighlightMenu.remove();
      this.activeHighlightMenu = null;
      console.log('✅ Menu closed');
    }
  }
}