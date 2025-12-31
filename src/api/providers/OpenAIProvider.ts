import { requestUrl } from 'obsidian';
import { BaseAIProvider, AIMessage, ProviderConfig } from './BaseProvider';

interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface OpenAIResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: string;
      content: string;
    };
    finish_reason: string;
  }>;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export class OpenAIProvider extends BaseAIProvider {
  private readonly API_URL = 'https://api.openai.com/v1/chat/completions';
  
  getProviderName(): string {
    return 'OpenAI';
  }
  
  getAvailableModels(): string[] {
    return [
      'gpt-4o',
      'gpt-4-turbo',
      'gpt-4',
      'gpt-3.5-turbo'
    ];
  }
  
  validateApiKey(apiKey: string): boolean {
    // OpenAI API keys start with 'sk-'
    return apiKey.startsWith('sk-') && apiKey.length > 20;
  }
  
  async sendMessage(
    messages: AIMessage[],
    systemPrompt?: string,
    context?: string
  ): Promise<string> {
    // Prepare messages in OpenAI format
    const openAIMessages: OpenAIMessage[] = [];
    
    // Add system prompt if provided
    if (systemPrompt) {
      openAIMessages.push({
        role: 'system',
        content: systemPrompt
      });
    }
    
    // Add context to first user message if provided
    const messagesCopy = [...messages];
    if (context && messagesCopy.length > 0) {
      const firstUserIndex = messagesCopy.findIndex(m => m.role === 'user');
      if (firstUserIndex !== -1) {
        messagesCopy[firstUserIndex] = {
          ...messagesCopy[firstUserIndex],
          content: `${context}\n\n---\n\n${messagesCopy[firstUserIndex].content}`
        };
      }
    }
    
    // Add conversation messages
    openAIMessages.push(...messagesCopy.map(m => ({
      role: m.role as 'user' | 'assistant',
      content: m.content
    })));
    
    // Build request body
    const requestBody = {
      model: this.config.model || 'gpt-4o',
      messages: openAIMessages,
      temperature: this.config.temperature || 1.0,
      max_tokens: this.config.maxTokens || 4096
    };
    
    try {
      // Use Obsidian's requestUrl to avoid CORS
      const response = await requestUrl({
        url: this.API_URL,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.config.apiKey}`
        },
        body: JSON.stringify(requestBody)
      });
      
      if (response.status !== 200) {
        throw new Error(`OpenAI API error (${response.status}): ${JSON.stringify(response.json)}`);
      }
      
      const data: OpenAIResponse = response.json;
      return data.choices[0].message.content;
      
    } catch (error) {
      console.error('OpenAI API Error:', error);
      throw error;
    }
  }
}