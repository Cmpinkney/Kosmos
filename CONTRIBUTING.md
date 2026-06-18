# Contributing to Kosmos

Thank you for your interest in contributing to Kosmos! This document provides guidelines and information for contributors.

## 🎯 Current Development Status

Kosmos is currently in **active development and testing**. The core features are functional, but we're actively seeking:

- Bug reports and testing feedback
- Performance optimization suggestions
- UI/UX improvements
- Additional AI provider integrations
- Documentation improvements

## 🚀 Quick Start

### Prerequisites

- Node.js 16+ and npm
- Git
- Obsidian (for testing)
- TypeScript knowledge
- Familiarity with Obsidian plugin API

### Setup Development Environment

```bash
# Fork and clone the repository
git clone https://github.com/Cmpinkney/kosmos.git
cd kosmos

# Install dependencies
npm install

# Start development build (watch mode)
npm run dev

# In another terminal, link to Obsidian vault for testing
ln -s $(pwd) /path/to/vault/.obsidian/plugins/kosmos
```

### Testing Your Changes

1. Make changes to the code
2. Build completes automatically (watch mode)
3. Reload Obsidian (Cmd/Ctrl + R)
4. Test the feature/fix
5. Check console for errors (Cmd/Ctrl + Shift + I)

## 📋 How to Contribute

### Reporting Bugs

**Before submitting:**
1. Check [existing issues](https://github.com/Cmpinkney/kosmos/issues)
2. Test with latest version
3. Disable other plugins to isolate the issue

**Include in your report:**
- Obsidian version
- Kosmos version
- Operating system
- Steps to reproduce
- Expected behavior
- Actual behavior
- Screenshots/console errors (if applicable)
- Vault size (approximate number of notes)

### Suggesting Features

**Use the feature request template:**
- Clear use case description
- How it would improve the workflow
- Potential implementation approach (if you have ideas)
- Examples from other tools (if applicable)

### Submitting Pull Requests

1. **Create an issue first** to discuss the change
2. **Fork the repository**
3. **Create a feature branch**: `git checkout -b feature/your-feature-name`
4. **Make your changes**
5. **Test thoroughly**
6. **Commit with clear messages**: Follow [Conventional Commits](https://www.conventionalcommits.org/)
7. **Push to your fork**
8. **Open a pull request** with a clear description

## 💻 Code Guidelines

### TypeScript Style

- Use TypeScript strict mode
- Avoid `any` types when possible
- Document public methods with JSDoc comments
- Use meaningful variable and function names

```typescript
// ✅ Good
async function sendMessageToProvider(
  messages: AIMessage[],
  systemPrompt?: string
): Promise<string> {
  // Implementation
}

// ❌ Avoid
async function send(msgs: any, sys?: string): Promise<any> {
  // Implementation
}
```

### File Organization

```
src/
├── api/              # External API integrations
│   ├── providers/    # AI provider adapters
│   └── claude.ts     # Legacy Claude service
├── services/         # Business logic layer
├── types/            # TypeScript type definitions
├── ui/               # UI components
└── settings.ts       # Plugin settings
```

### Naming Conventions

- **Files**: camelCase.ts
- **Classes**: PascalCase
- **Functions**: camelCase
- **Constants**: UPPER_SNAKE_CASE
- **Interfaces**: PascalCase (prefix with 'I' if needed)

### Comments

```typescript
/**
 * Sends a message to the selected AI provider
 * @param messages - Conversation history
 * @param systemPrompt - Optional system instructions
 * @param context - Additional context from vault
 * @returns The AI's response as a string
 */
async sendMessage(
  messages: AIMessage[],
  systemPrompt?: string,
  context?: string
): Promise<string> {
  // Implementation
}
```

## 🏗️ Architecture Guidelines

### Adding a New AI Provider

1. Create file in `src/api/providers/YourProvider.ts`
2. Extend `BaseAIProvider` class
3. Implement required methods:
   - `getProviderName()`
   - `getAvailableModels()`
   - `sendMessage()`
   - `validateApiKey()`
4. Add to `ProviderFactory.ts`
5. Update settings dropdown
6. Add tests (when test framework is ready)

**Example:**

```typescript
import { BaseAIProvider, AIMessage, ProviderConfig } from './BaseProvider';

export class GeminiProvider extends BaseAIProvider {
  getProviderName(): string {
    return 'Google Gemini';
  }
  
  getAvailableModels(): string[] {
    return ['gemini-pro', 'gemini-ultra'];
  }
  
  async sendMessage(
    messages: AIMessage[],
    systemPrompt?: string,
    context?: string
  ): Promise<string> {
    // Implementation
  }
  
  validateApiKey(apiKey: string): boolean {
    return apiKey.startsWith('AI') && apiKey.length > 20;
  }
}
```

### UI Components

- Keep components focused (single responsibility)
- Separate rendering logic from business logic
- Use Obsidian's built-in UI components when possible
- Follow Obsidian's design language

### State Management

- Use `ThreadManager` for conversation state
- Persist to Obsidian's data.json
- Emit events for UI updates
- Keep state minimal and normalized

## 🧪 Testing

### Manual Testing Checklist

Before submitting a PR, test:

- [ ] Plugin loads without errors
- [ ] Settings save correctly
- [ ] All AI providers work
- [ ] Highlighting works correctly
- [ ] Branching creates new threads
- [ ] Merging preserves content
- [ ] Vault search returns results
- [ ] Export saves to notes
- [ ] No console errors
- [ ] Works with different themes
- [ ] Mobile interface (if changed UI)

### Automated Tests (Coming Soon)

We're working on adding:
- Unit tests for core logic
- Integration tests for workflows
- E2E tests for critical paths

## 📝 Documentation

### Code Documentation

- Document all public APIs
- Explain complex algorithms
- Add inline comments for tricky logic
- Keep README updated with new features

### User Documentation

If your change affects users:
- Update README.md
- Add entry to CHANGELOG.md
- Update TODO.md if completing a feature
- Consider adding screenshots/GIFs

## 🎨 Design Philosophy

### Guiding Principles

1. **User-First**: Features should solve real workflow problems
2. **Simplicity**: Prefer simple solutions over complex ones
3. **Performance**: Fast is better than feature-rich
4. **Reliability**: Stable features > experimental features
5. **Extensibility**: Make it easy to add new capabilities

### When Designing Features

Ask yourself:
- Does this solve a real problem?
- Is this the simplest solution?
- Will this scale with large vaults?
- Can users customize this?
- Does it fit the existing UI/UX?

## 🐛 Debugging

### Common Issues

**Plugin won't load:**
- Check manifest.json is valid
- Ensure all imports are correct
- Look for TypeScript errors

**Highlighting broken:**
- Check message IDs are persisting
- Verify event listeners attached
- Inspect DOM structure

**API calls failing:**
- Verify API key is valid
- Check network tab in console
- Look for CORS issues (use requestUrl)

### Debug Tools

```typescript
// Enable verbose logging
console.log('🔍 Debug:', variable);

// Use Obsidian's developer tools
// Cmd/Ctrl + Shift + I

// Check plugin data
await this.app.vault.adapter.read('.obsidian/plugins/kosmos/data.json');
```

## 📦 Release Process

1. Update version in `manifest.json` and `package.json`
2. Update CHANGELOG.md
3. Test thoroughly
4. Create git tag: `git tag -a v0.2.0 -m "Version 0.2.0"`
5. Push tag: `git push origin v0.2.0`
6. GitHub Actions builds and creates release

## 💬 Communication

- **Issues**: Bug reports, feature requests
- **Discussions**: Questions, ideas, feedback
- **Pull Requests**: Code contributions
- **Email**: Urgent/private matters

## 🙏 Recognition

Contributors will be:
- Listed in README.md
- Credited in release notes
- Mentioned in documentation

## 📜 Code of Conduct

### Our Pledge

- Be respectful and inclusive
- Welcome newcomers
- Accept constructive criticism
- Focus on what's best for the community

### Our Standards

**Positive behavior:**
- Using welcoming language
- Respecting differing viewpoints
- Accepting constructive feedback gracefully
- Showing empathy towards others

**Unacceptable behavior:**
- Harassment or discriminatory language
- Personal attacks
- Publishing private information
- Other conduct inappropriate in a professional setting

## ❓ Questions?

- Check existing [Issues](https://github.com/Cmpinkney/kosmos/issues)
- Ask in [Discussions](https://github.com/Cmpinkney/kosmos/discussions)
- Email: chrystal.pinkney@gmail.com

---

**Thank you for contributing to Kosmos!** 🚀

*Last Updated: December 30, 2024*
