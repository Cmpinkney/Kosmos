// src/api/providers/BaseProvider.ts

export interface AIMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  id?: string;
}

export interface ProviderConfig {
  apiKey: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

export abstract class BaseAIProvider {
  protected config: ProviderConfig;
  
  constructor(config: ProviderConfig) {
    this.config = config;
  }
  
  // Main method all providers must implement
  abstract sendMessage(
    messages: AIMessage[],
    systemPrompt?: string,
    context?: string
  ): Promise<string>;
  
  // Get available models for this provider
  abstract getAvailableModels(): string[];
  
  // Get provider name
  abstract getProviderName(): string;
  
  // Validate API key format
  validateApiKey(apiKey: string): boolean {
    return !!(apiKey && apiKey.length > 0);
  }
}