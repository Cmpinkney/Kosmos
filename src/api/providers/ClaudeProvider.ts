import { BaseAIProvider, AIMessage, ProviderConfig } from './BaseProvider';
import { ClaudeAPIService, Message } from '../claude';

export class ClaudeProvider extends BaseAIProvider {
  private service: ClaudeAPIService;
  
  constructor(config: ProviderConfig) {
    super(config);
    this.service = new ClaudeAPIService(config.apiKey);
  }
  
  getProviderName(): string {
    return 'Anthropic Claude';
  }
  
  getAvailableModels(): string[] {
    return [
      'claude-sonnet-4-20250514',
      'claude-opus-4-20250514',
      'claude-sonnet-3-5-20241022',
      'claude-haiku-3-5-20241022'
    ];
  }
  
  validateApiKey(apiKey: string): boolean {
    // Claude API keys start with 'sk-ant-'
    return apiKey.startsWith('sk-ant-') && apiKey.length > 20;
  }
  
  async sendMessage(
    messages: AIMessage[],
    systemPrompt?: string,
    context?: string
  ): Promise<string> {
    // Convert AIMessage to your existing Message format
    const claudeMessages: Message[] = messages
      .filter(m => m.role !== 'system')
      .map(m => ({
        id: m.id,
        role: m.role as 'user' | 'assistant',
        content: m.content
      }));
    
    // Use your existing service
    return await this.service.sendMessage(
      claudeMessages,
      systemPrompt,
      context
    );
  }
}