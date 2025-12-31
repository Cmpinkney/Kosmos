import { App, TFile, Vault } from 'obsidian';

export interface NoteSearchResult {
  file: TFile;
  content: string;
  matches: string[];
  relevanceScore: number;
}

export interface VaultPattern {
  keyword: string;
  count: number;
  files: string[];
}

export class VaultScanner {
  private app: App;
  private vault: Vault;

  constructor(app: App) {
    this.app = app;
    this.vault = app.vault;
  }

  
  //Get all markdown files in vault
  async getAllNotes(): Promise<TFile[]> {
    return this.vault.getMarkdownFiles();
  }

  /**
   * Search vault for keyword/phrase
   * Returns files containing the search term with context
   */
  async searchVault(query: string, limit: number = 10): Promise<NoteSearchResult[]> {
    const files = await this.getAllNotes();
    const results: NoteSearchResult[] = [];

    for (const file of files) {
      const content = await this.vault.read(file);
      const lowerContent = content.toLowerCase();
      const lowerQuery = query.toLowerCase();

      if (lowerContent.includes(lowerQuery)) {
        // Find all matches with context
        const matches = this.extractMatches(content, query);
        const relevanceScore = this.calculateRelevance(content, query);

        results.push({
          file,
          content,
          matches,
          relevanceScore,
        });
      }
    }

    // Sort by relevance
    results.sort((a, b) => b.relevanceScore - a.relevanceScore);

    return results.slice(0, limit);
  }

  // Extract text snippets around matches
  private extractMatches(content: string, query: string, contextLength: number = 100): string[] {
    const lowerContent = content.toLowerCase();
    const lowerQuery = query.toLowerCase();
    const matches: string[] = [];

    let index = lowerContent.indexOf(lowerQuery);
    while (index !== -1 && matches.length < 3) {
      const start = Math.max(0, index - contextLength);
      const end = Math.min(content.length, index + query.length + contextLength);
      const snippet = content.slice(start, end).trim();
      matches.push('...' + snippet + '...');
      
      index = lowerContent.indexOf(lowerQuery, index + 1);
    }

    return matches;
  }

  // Calculate relevance score based on frequency and location
  private calculateRelevance(content: string, query: string): number {
    const lowerContent = content.toLowerCase();
    const lowerQuery = query.toLowerCase();

    // Count occurrences
    const count = (lowerContent.match(new RegExp(lowerQuery, 'g')) || []).length;

    // Boost if in title or first paragraph
    const firstParagraph = content.slice(0, 500);
    const inStart = firstParagraph.toLowerCase().includes(lowerQuery) ? 2 : 1;

    return count * inStart;
  }

  /**
   * Find patterns across vault
   * Returns most frequently mentioned keywords
   */
  async findPatterns(minOccurrences: number = 3): Promise<VaultPattern[]> {
    const files = await this.getAllNotes();
    const wordCounts = new Map<string, Set<string>>();

    for (const file of files) {
      const content = await this.vault.read(file);
      
      // Extract meaningful words (excluding common words)
      const words = this.extractKeywords(content);

      for (const word of words) {
        if (!wordCounts.has(word)) {
          wordCounts.set(word, new Set());
        }
        wordCounts.get(word)!.add(file.path);
      }
    }

    // Convert to patterns
    const patterns: VaultPattern[] = [];
    wordCounts.forEach((filePaths, keyword) => {
      if (filePaths.size >= minOccurrences) {
        patterns.push({
          keyword,
          count: filePaths.size,
          files: Array.from(filePaths),
        });
      }
    });

    // Sort by frequency
    patterns.sort((a, b) => b.count - a.count);

    return patterns.slice(0, 20); // Top 20 patterns
  }

  /**
   * Extract keywords from content
   * Filters out common words and short words
   */
  private extractKeywords(content: string): string[] {
    // Common words to exclude
    const stopWords = new Set([
      'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
      'of', 'with', 'is', 'was', 'are', 'were', 'been', 'be', 'have', 'has',
      'had', 'do', 'does', 'did', 'will', 'would', 'should', 'could', 'may',
      'might', 'must', 'can', 'this', 'that', 'these', 'those', 'i', 'you',
      'he', 'she', 'it', 'we', 'they', 'what', 'which', 'who', 'when', 'where',
      'why', 'how', 'all', 'each', 'every', 'both', 'few', 'more', 'most',
      'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same',
      'so', 'than', 'too', 'very', 'just', 'about', 'as', 'from', 'by'
    ]);

    // Remove markdown syntax and extract words
    const cleanContent = content
      .replace(/[#*_`\[\]()]/g, ' ')
      .replace(/https?:\/\/[^\s]+/g, ' ')
      .toLowerCase();

    const words = cleanContent.match(/\b[a-z]{3,}\b/g) || [];

    // Filter stop words and duplicates
    const keywords = new Set<string>();
    for (const word of words) {
      if (!stopWords.has(word) && word.length >= 3) {
        keywords.add(word);
      }
    }

    return Array.from(keywords);
  }

  // Get summary of vault contents for AI context
  async getVaultSummary(maxNotes: number = 50): Promise<string> {
    const files = await this.getAllNotes();
    const recentFiles = files
      .sort((a, b) => b.stat.mtime - a.stat.mtime)
      .slice(0, maxNotes);

    const summary = ['# Vault Summary\n'];
    
    for (const file of recentFiles) {
      const content = await this.vault.read(file);
      const preview = content.slice(0, 200).replace(/\n/g, ' ');
      summary.push(`## ${file.basename}`);
      summary.push(`${preview}...\n`);
    }

    return summary.join('\n');
  }

  // Get detailed content from multiple notes
  async getNotesContent(filePaths: string[]): Promise<string> {
    const contents: string[] = [];

    for (const path of filePaths) {
      const file = this.vault.getAbstractFileByPath(path);
      if (file instanceof TFile) {
        const content = await this.vault.read(file);
        contents.push(`# ${file.basename}\n\n${content}\n\n---\n`);
      }
    }

    return contents.join('\n');
  }
}