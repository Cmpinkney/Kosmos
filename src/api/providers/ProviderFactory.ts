// src/api/providers/ProviderFactory.ts

import { BaseAIProvider, ProviderConfig } from './BaseProvider';
import { ClaudeProvider } from './ClaudeProvider';
import { OpenAIProvider } from './OpenAIProvider';

export type AIProviderType = 'claude' | 'openai';

export class ProviderFactory {
  static createProvider(
    providerType: AIProviderType,
    config: ProviderConfig
  ): BaseAIProvider {
    switch (providerType) {
      case 'claude':
        return new ClaudeProvider(config);
      case 'openai':
        return new OpenAIProvider(config);
      default:
        throw new Error(`Unknown provider type: ${providerType}`);
    }
  }
  
  static getProviderDisplayName(providerType: AIProviderType): string {
    const provider = this.createProvider(providerType, { apiKey: 'dummy' });
    return provider.getProviderName();
  }
  
  static getAvailableProviders(): Array<{ id: AIProviderType; name: string }> {
    return [
      { id: 'claude', name: 'Anthropic Claude' },
      { id: 'openai', name: 'OpenAI (ChatGPT)' }
    ];
  }
}