// main.ts

import { Plugin } from 'obsidian';
import { KosmosSettings, DEFAULT_SETTINGS, KosmosSettingTab } from './src/settings';
import { ChatView, CHAT_VIEW_TYPE } from './src/ui/ChatView';
import { VaultScanner } from './src/services/VaultScanner';
import { BaseAIProvider } from './src/api/providers/BaseProvider';
import { ProviderFactory } from './src/api/providers/ProviderFactory';

export default class KosmosPlugin extends Plugin {
  settings!: KosmosSettings;
  apiService!: BaseAIProvider;
  vaultScanner!: VaultScanner;

  async onload(): Promise<void> {
    await this.loadSettings();

    // Initialize API service with selected provider
    this.recreateAPIService();

    // Initialize vault scanner with this.app (not this.app.vault)
    this.vaultScanner = new VaultScanner(this.app);

    // Register view
    this.registerView(
      CHAT_VIEW_TYPE,
      (leaf) => new ChatView(leaf, this)
    );

    // Add ribbon icon
    this.addRibbonIcon('sparkles', 'Open Kosmos', () => {
      this.activateView();
    });

    // Add settings tab
    this.addSettingTab(new KosmosSettingTab(this.app, this));

    // Add command
    this.addCommand({
      id: 'open-kosmos',
      name: 'Open Kosmos',
      callback: () => this.activateView()
    });
  }

  recreateAPIService(): void {
    this.apiService = ProviderFactory.createProvider(
      this.settings.provider,
      {
        apiKey: this.settings.apiKey,
        model: this.settings.model,
        temperature: this.settings.temperature,
        maxTokens: this.settings.maxTokens
      }
    );
  }

  async activateView(): Promise<void> {
    const { workspace } = this.app;
    
    let leaf = workspace.getLeavesOfType(CHAT_VIEW_TYPE)[0];
    
    if (!leaf) {
      const newLeaf = workspace.getRightLeaf(false);
      if (newLeaf) {
        leaf = newLeaf;
        await leaf.setViewState({ type: CHAT_VIEW_TYPE, active: true });
      }
    }
    
    if (leaf) {
      workspace.revealLeaf(leaf);
    }
  }

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}