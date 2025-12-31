import { App, PluginSettingTab, Setting } from 'obsidian';
import KosmosPlugin from '../main';
import { ProviderFactory, AIProviderType } from './api/providers/ProviderFactory';

export interface KosmosSettings {
  // Provider settings
  provider: AIProviderType;
  apiKey: string;
  model: string;
  
  // Conversation settings
  systemPrompt: string;
  temperature: number;
  maxTokens: number;
  saveConversations: boolean;
  
  // Highlight color meanings
  highlightYellow: string;
  highlightGreen: string;
  highlightBlue: string;
  highlightPink: string;
  highlightPurple: string;
}

export const DEFAULT_SETTINGS: KosmosSettings = {
  provider: 'claude',
  apiKey: '',
  model: 'claude-sonnet-4-20250514',
  systemPrompt: 'You are a helpful AI assistant integrated into Obsidian. Help the user organize their knowledge and research.',
  temperature: 1.0,
  maxTokens: 4096,
  saveConversations: true,
  
  // Default color meanings
  highlightYellow: 'Important',
  highlightGreen: 'Action Item',
  highlightBlue: 'Question',
  highlightPink: 'Example',
  highlightPurple: 'Reference',
};

export class KosmosSettingTab extends PluginSettingTab {
  plugin: KosmosPlugin;

  constructor(app: App, plugin: KosmosPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl('h2', { text: 'Kosmos Settings' });

    // ========== AI PROVIDER SECTION ==========
    containerEl.createEl('h3', { text: 'AI Provider' });

    // Provider selection
    new Setting(containerEl)
      .setName('AI Provider')
      .setDesc('Choose your AI provider')
      .addDropdown(dropdown => {
        const providers = ProviderFactory.getAvailableProviders();
        providers.forEach(provider => {
          dropdown.addOption(provider.id, provider.name);
        });
        
        dropdown
          .setValue(this.plugin.settings.provider)
          .onChange(async (value) => {
            this.plugin.settings.provider = value as AIProviderType;
            await this.plugin.saveSettings();
            
            // Recreate API service with new provider
            this.plugin.recreateAPIService();
            
            // Refresh display to show provider-specific models
            this.display();
          });
      });

    // API Key
    new Setting(containerEl)
      .setName('API Key')
      .setDesc(`Enter your ${ProviderFactory.getProviderDisplayName(this.plugin.settings.provider)} API key`)
      .addText(text => text
        .setPlaceholder('sk-...')
        .setValue(this.plugin.settings.apiKey)
        .onChange(async (value) => {
          this.plugin.settings.apiKey = value;
          await this.plugin.saveSettings();
          this.plugin.recreateAPIService();
        }));

    // Model selection
    const provider = ProviderFactory.createProvider(
      this.plugin.settings.provider,
      { apiKey: 'dummy' }
    );
    const models = provider.getAvailableModels();

    new Setting(containerEl)
      .setName('Model')
      .setDesc('Choose the AI model to use')
      .addDropdown(dropdown => {
        models.forEach(model => {
          dropdown.addOption(model, model);
        });
        
        dropdown
          .setValue(this.plugin.settings.model)
          .onChange(async (value) => {
            this.plugin.settings.model = value;
            await this.plugin.saveSettings();
            this.plugin.recreateAPIService();
          });
      });

    // ========== ADVANCED SETTINGS ==========
    containerEl.createEl('h3', { text: 'Advanced Settings' });

    // System Prompt
    new Setting(containerEl)
      .setName('System Prompt')
      .setDesc('Customize how the AI behaves')
      .addTextArea(text => text
        .setPlaceholder('You are a helpful assistant...')
        .setValue(this.plugin.settings.systemPrompt)
        .onChange(async (value) => {
          this.plugin.settings.systemPrompt = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('Temperature')
      .setDesc('Controls randomness (0-2). Higher = more creative')
      .addSlider(slider => slider
        .setLimits(0, 2, 0.1)
        .setValue(this.plugin.settings.temperature)
        .setDynamicTooltip()
        .onChange(async (value) => {
          this.plugin.settings.temperature = value;
          await this.plugin.saveSettings();
          this.plugin.recreateAPIService();
        }));

    new Setting(containerEl)
      .setName('Max Tokens')
      .setDesc('Maximum response length')
      .addText(text => text
        .setPlaceholder('4096')
        .setValue(String(this.plugin.settings.maxTokens))
        .onChange(async (value) => {
          const num = parseInt(value);
          if (!isNaN(num) && num > 0) {
            this.plugin.settings.maxTokens = num;
            await this.plugin.saveSettings();
            this.plugin.recreateAPIService();
          }
        }));

    // Save Conversations
    new Setting(containerEl)
      .setName('Auto-save conversations')
      .setDesc('Automatically save conversation history')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.saveConversations)
        .onChange(async (value) => {
          this.plugin.settings.saveConversations = value;
          await this.plugin.saveSettings();
        }));

    // ========== HIGHLIGHT COLORS ==========
    containerEl.createEl('h3', { text: 'Highlight Colors' });
    containerEl.createEl('p', { 
      text: 'Customize what each highlight color means for your workflow',
      cls: 'setting-item-description'
    });

    new Setting(containerEl)
      .setName('🟡 Yellow means')
      .addText(text => text
        .setPlaceholder('Important')
        .setValue(this.plugin.settings.highlightYellow)
        .onChange(async (value) => {
          this.plugin.settings.highlightYellow = value || 'Yellow';
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('🟢 Green means')
      .addText(text => text
        .setPlaceholder('Action Item')
        .setValue(this.plugin.settings.highlightGreen)
        .onChange(async (value) => {
          this.plugin.settings.highlightGreen = value || 'Green';
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('🔵 Blue means')
      .addText(text => text
        .setPlaceholder('Question')
        .setValue(this.plugin.settings.highlightBlue)
        .onChange(async (value) => {
          this.plugin.settings.highlightBlue = value || 'Blue';
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('🔴 Pink means')
      .addText(text => text
        .setPlaceholder('Example')
        .setValue(this.plugin.settings.highlightPink)
        .onChange(async (value) => {
          this.plugin.settings.highlightPink = value || 'Pink';
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('🟣 Purple means')
      .addText(text => text
        .setPlaceholder('Reference')
        .setValue(this.plugin.settings.highlightPurple)
        .onChange(async (value) => {
          this.plugin.settings.highlightPurple = value || 'Purple';
          await this.plugin.saveSettings();
        }));
  }
}