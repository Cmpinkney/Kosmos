import { requestUrl } from 'obsidian';

export interface Message {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
}

export interface ClaudeResponse {
  content: Array<{
    type: string;
    text: string;
  }>;
  usage: {
    input_tokens: number;
    output_tokens: number;
  };
}

export class ClaudeAPIService {
  private apiKey: string;
  private model: string = 'claude-sonnet-4-20250514';
  private baseURL: string = 'https://api.anthropic.com/v1/messages';

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async sendMessage(
    messages: Message[],
    systemPrompt?: string,
    noteContext?: string
  ): Promise<string> {
    try {
      // Build the system prompt with note context if available
      let fullSystemPrompt = systemPrompt || 'You are Kosmos, an AI research assistant integrated into Obsidian. Help users with research, note-taking, and knowledge management.';
      
      if (noteContext) {
        fullSystemPrompt += `\n\nCurrent Note Context:\n${noteContext}`;
      }

      // Use Obsidian's requestUrl instead of fetch to avoid CORS
      const response = await requestUrl({
        url: this.baseURL,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: 4096,
          system: fullSystemPrompt,
          messages: messages,
        }),
      });

      if (response.status !== 200) {
        const errorData = response.json || {};
        throw new Error(`API Error: ${response.status} - ${JSON.stringify(errorData)}`);
      }

      const data: ClaudeResponse = response.json;
      
      // Extract text from response
      const textContent = data.content
        .filter(block => block.type === 'text')
        .map(block => block.text)
        .join('\n');

      return textContent;
    } catch (error) {
      console.error('Claude API Error:', error);
      throw error;
    }
  }

  async validateApiKey(): Promise<boolean> {
    try {
      await this.sendMessage([
        { role: 'user', content: 'Hi' }
      ]);
      return true;
    } catch (error) {
      console.error('API key validation failed:', error);
      return false;
    }
  }

  async streamMessage(
    messages: Message[],
    onChunk: (text: string) => void,
    systemPrompt?: string,
    noteContext?: string
  ): Promise<void> {
    const response = await this.sendMessage(messages, systemPrompt, noteContext);
    onChunk(response);
  }
}