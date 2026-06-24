const API_BASE_URL = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
  ? 'http://localhost:3000/api'
  : '/api';

// DOM element references
const chatBox = document.getElementById("chat-box");
const userInput = document.getElementById("user-input");
const sendBtn = document.getElementById("send-btn");
// Sidebar functionality
const sidebar = document.getElementById('sidebar');
const sidebarToggle = document.getElementById('sidebar-toggle');
const newChatBtn = document.getElementById('new-chat-btn');
const chatList = document.getElementById('chat-list');

const chatForm = document.getElementById('chat-form');

let currentConversationId = null;
let conversations = [];

// Store message history
let messages = [];

// === APP SETTINGS ===
const APP_SETTINGS = {
    // Auto-scroll to bottom when new messages arrive
    autoScroll: false,

    // Scrollbar fade timeout (milliseconds)
    scrollbarFadeTimeout: 2000,
};

// === STREAMING CONFIGURATION ===
const STREAMING_CONFIG = {
    // Delay between characters for typewriter effect (milliseconds)
    characterDelay: 10,

    // Enable/disable artificial delays
    enableDelay: true,

    // Variable speed based on character type
    variableSpeed: {
        enabled: true,
        punctuationDelay: 80,  // Longer pause after punctuation
        spaceDelay: 15,        // Slightly faster for spaces
        letterDelay: 18,       // Normal letters
    },

    // Streaming mode: 'character'
    mode: 'character'
};

// === SCROLLBAR FADE FUNCTIONALITY ===
let scrollbarFadeTimer = null;

function showScrollbar() {
    document.body.classList.remove('scrollbar-hidden');
    clearTimeout(scrollbarFadeTimer);

    scrollbarFadeTimer = setTimeout(() => {
        document.body.classList.add('scrollbar-hidden');
    }, APP_SETTINGS.scrollbarFadeTimeout);
}

// Show scrollbar on scroll, wheel, or touch events
['scroll', 'wheel', 'touchstart', 'mousemove'].forEach(event => {
    document.addEventListener(event, showScrollbar, { passive: true });
});

// Initialize scrollbar as hidden
document.addEventListener('DOMContentLoaded', () => {
    document.body.classList.add('scrollbar-hidden');
});

// --- Initialize markdown-it with highlight.js and footnotes ---
const md = window.markdownit({
    html: true, // Enable HTML tags in source
    linkify: true, // Autoconvert URL-like text to links
    typographer: true, // Enable smartquotes and other typographic replacements
    highlight: function (str, lang) {
        // This function is called for each code block
        if (lang && hljs.getLanguage(lang)) {
            try {
                return '<pre class="hljs"><code class="language-' + lang + '">' +
                        hljs.highlight(str, { language: lang, ignoreIllegals: true }).value +
                        '</code></pre>';
            } catch (__) {}
        }

        // Fallback for no language or unrecognized language
        return '<pre class="hljs"><code class="language-text">' + md.utils.escapeHtml(str) + '</code></pre>';
    }
}).use(window.markdownitFootnote); // Use the footnote plugin

// --- Event Listeners ---
sendBtn.addEventListener("click", sendMessage);
userInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
});

// Event listeners for sidebar
sidebarToggle.addEventListener('click', toggleSidebar);
newChatBtn.addEventListener('click', createNewChat);
chatForm.addEventListener('submit', sendMessage);
userInput.addEventListener('input', autoResizeTextarea);

/**
  * Automatically resize the textarea based on content
  */
function autoResizeTextarea() {
    const textarea = userInput;
    const container = textarea.parentElement;

    // Reset height to auto to get the correct scrollHeight
    textarea.style.height = 'auto';

    // Set height based on scroll height, but respect min and max heights
    const newHeight = Math.min(Math.max(textarea.scrollHeight, 24), 200);
    textarea.style.height = newHeight + 'px';

    // Smoothly stretch the entire container height
    const containerHeight = newHeight + 28; // 28px accounts for padding
    container.style.height = containerHeight + 'px'; // Use height instead of minHeight
}

// Initialize the textarea size when page loads
document.addEventListener('DOMContentLoaded', () => {
    autoResizeTextarea();
});

/**
  * Append a new chat message to the chat box.
  * @param {string} role - The role of the sender ('user' or 'bot').
  * @param {string} content - The message content.
  */
function appendMessage(role, content) {
    const wrapper = document.createElement("div");
    wrapper.classList.add("message-wrapper", role);

    const bubble = document.createElement("div");
    bubble.classList.add("message", role);

    if (role === "bot") {
        // Use markdown-it to render the content
        bubble.innerHTML = md.render(content);
    } else {
        bubble.textContent = content;
    }

    wrapper.appendChild(bubble);
    chatBox.appendChild(wrapper);

    // Conditionally scroll to the bottom
    if (APP_SETTINGS.autoScroll) {
        scrollToBottom();
    }

    // If the message is from the bot, add copy buttons to the new code blocks
    if (role === "bot") {
        addCopyButtons(bubble);
    }

    return bubble;
}

/**
  * Add "Copy" buttons to all code blocks within a given element.
  * @param {HTMLElement} scope - The element to search within for code blocks.
  */
function addCopyButtons(scope) {
    const codeBlocks = scope.querySelectorAll("pre.hljs");
    codeBlocks.forEach((pre) => {
        // Avoid adding multiple headers if the message is re-rendered
        if (pre.querySelector(".code-header")) return;

        const code = pre.querySelector('code');

        // Try multiple ways to get the language
        let lang = "text"; // default fallback

        // Method 1: Check for language-{lang} class
        const langMatch = code.className.match(/language-(\w+)/);
        if (langMatch) {
            lang = langMatch[1];
        } else {
            // Method 2: Check for hljs-{lang} class (highlight.js sometimes adds this)
            const hljsMatch = code.className.match(/hljs-(\w+)/);
            if (hljsMatch) {
                lang = hljsMatch[1];
            } else {
                // Method 3: Check parent pre element classes
                const preMatch = pre.className.match(/language-(\w+)/);
                if (preMatch) {
                    lang = preMatch[1];
                }
            }
        }

        const header = document.createElement("div");
        header.className = "code-header";

        const langLabel = document.createElement("span");
        langLabel.className = "language";
        langLabel.textContent = lang;

        const copyBtn = document.createElement("button");
        copyBtn.className = "copy-btn";
        copyBtn.textContent = "Copy";
        copyBtn.onclick = () => {
            navigator.clipboard.writeText(code.textContent);
            copyBtn.textContent = "Copied!";
            setTimeout(() => (copyBtn.textContent = "Copy"), 2000);
        };

        header.appendChild(langLabel);
        header.appendChild(copyBtn);
        pre.insertBefore(header, code); // Insert header before the code element
    });
}

async function checkBackendConnection() {
  try {
    const response = await fetch(`${API_BASE_URL}/conversations`);
    return response.ok;
  } catch (error) {
    return false;
  }
}
/**
  * Send user message to the backend and display the bot's reply.
  */
async function sendMessage(e) {
  if (e) e.preventDefault();

  const isBackendAvailable = await checkBackendConnection();
  if (!isBackendAvailable) {
    alert('Backend server is not running. Please start the server and try again.');
    return;
  }

  const text = userInput.value.trim();
  if (!text) return;

  // Hide the initial view if it's still visible
  const initialView = document.getElementById("initial-view");
  if (initialView) initialView.style.display = "none";

  // Append user message to UI
  appendMessage("user", text);
  messages.push({ role: "user", content: text });

  // Clear and reset textarea
  userInput.value = "";
  autoResizeTextarea();
  userInput.focus();

  // Show typing indicator
  const typingIndicator = appendTypingIndicator();

  try {
    // Create conversation if it doesn't exist (only on first message)
    if (!currentConversationId) {
      const title = text.slice(0, 30) + (text.length > 30 ? '...' : '');
      const convResponse = await fetch(`${API_BASE_URL}/conversations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title })
      });

      if (!convResponse.ok) {
        const errorData = await convResponse.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to create conversation');
      }

      const newConversation = await convResponse.json();
      currentConversationId = newConversation.id;
    }

    // Save user message to database
    await saveMessageToDatabase('user', text);

    // Start streaming request to AI
    const aiResponse = await fetch(`${API_BASE_URL}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages })
    });

    if (!aiResponse.ok) {
      const errorData = await aiResponse.json().catch(() => ({}));
      throw new Error(errorData.error || 'AI service error');
    }

    // Replace typing indicator with empty message bubble for streaming
    const streamingBubble = replaceTypingIndicatorWithStreamingBubble(typingIndicator);

    // Process the streaming response
    await processStreamingResponseCharByChar(aiResponse, streamingBubble);

    // Refresh conversation list in sidebar
    if (!sidebar.classList.contains('collapsed')) {
      await loadConversations();
    }
  } catch (err) {
    console.error('Message sending error:', err);
    const errorElement = document.createElement('div');
    errorElement.innerHTML = md.render(`**Error:** ${err.message}`);
    errorElement.style.color = '#ff6b6b';
    typingIndicator.parentNode.replaceChild(errorElement, typingIndicator);

    // Keep the message in the UI even if sending failed
    messages.push({ role: "user", content: text });
  }
}

// Helper function to save messages to database
async function saveMessageToDatabase(role, content) {
    if (!currentConversationId) return;

    try {
        await fetch(`${API_BASE_URL}/conversations/${currentConversationId}/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role, content })
        });
    } catch (error) {
        console.error('Error saving message:', error);
    }
}

/**
  * Create and append a typing indicator with a blinking dot
  * @returns {HTMLElement} The message bubble element that can be updated later
  */
function appendTypingIndicator() {
    const wrapper = document.createElement("div");
    wrapper.classList.add("message-wrapper", "bot");

    const bubble = document.createElement("div");
    bubble.classList.add("message", "bot");

    // Create the typing indicator with blinking dot
    const typingDiv = document.createElement("div");
    typingDiv.classList.add("typing-indicator");

    const dot = document.createElement("div");
    dot.classList.add("typing-dot");

    typingDiv.appendChild(dot);
    bubble.appendChild(typingDiv);
    wrapper.appendChild(bubble);
    chatBox.appendChild(wrapper);

    if (APP_SETTINGS.autoScroll) {
        scrollToBottom();
    }
    return bubble;
}

/**
  * Replace typing indicator with empty message bubble for streaming text
  */
function replaceTypingIndicatorWithStreamingBubble(typingIndicator) {
    // Clear the typing indicator
    typingIndicator.innerHTML = '';

    // Add a container for the streaming text
    const textContainer = document.createElement('div');
    textContainer.className = 'streaming-text';
    typingIndicator.appendChild(textContainer);

    return textContainer;
}

/**
  * Process streaming response with character-by-character rendering
  * Buffers incoming chunks and renders them smoothly regardless of network speed
  */
async function processStreamingResponseCharByChar(response, textContainer) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullTextBuffer = ''; // Buffer to store all received text
    let displayedText = ''; // Currently displayed text
    let isStreaming = true;
    let isComplete = false;

    // Start the character-by-character display loop
    const displayLoop = async () => {
        while (isStreaming || displayedText.length < fullTextBuffer.length) {
            // If we have more characters to display
            if (displayedText.length < fullTextBuffer.length) {
                const nextChar = fullTextBuffer[displayedText.length];
                displayedText += nextChar;

                // Update display
                updateStreamingText(textContainer, displayedText);
                if (APP_SETTINGS.autoScroll) {
                    scrollToBottom();
                }

                // Calculate delay based on character type
                let delay = STREAMING_CONFIG.characterDelay;

                if (STREAMING_CONFIG.enableDelay) {
                    if (STREAMING_CONFIG.variableSpeed.enabled) {
                        if (/[.!?]/.test(nextChar)) {
                            delay = STREAMING_CONFIG.variableSpeed.punctuationDelay;
                        } else if (/\s/.test(nextChar)) {
                            delay = STREAMING_CONFIG.variableSpeed.spaceDelay;
                        } else {
                            delay = STREAMING_CONFIG.variableSpeed.letterDelay;
                        }
                    }

                    await new Promise(resolve => setTimeout(resolve, delay));
                }
            } else if (isStreaming) {
                // Wait for more data
                await new Promise(resolve => setTimeout(resolve, 10));
            } else {
                // Streaming is complete and all characters are displayed
                break;
            }
        }

        // When streaming is complete, render final markdown and add copy buttons
        if (isComplete) {
            textContainer.innerHTML = md.render(fullTextBuffer);
            addCopyButtons(textContainer.parentElement);
            messages.push({ role: "assistant", content: fullTextBuffer });
            // Save the bot's message to the database
            await saveMessageToDatabase('assistant', fullTextBuffer);
        }
    };

    // Start the display loop
    displayLoop();

    // Process incoming stream data
    try {
        while (true) {
            const { done, value } = await reader.read();

            if (done) {
                isStreaming = false;
                isComplete = true;
                break;
            }

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
                if (line.startsWith('data: ')) {
                    const data = line.slice(6).trim();

                    if (data === '[DONE]') {
                        isStreaming = false;
                        isComplete = true;
                        return;
                    }

                    try {
                        const parsed = JSON.parse(data);
                        if (parsed.text) {
                            // Add new text to buffer - display loop will handle rendering
                            fullTextBuffer += parsed.text;
                        }
                        if (parsed.error) {
                            throw new Error(parsed.error);
                        }
                    } catch (parseError) {
                        console.warn('Failed to parse streaming data:', data);
                    }
                }
            }
        }
    } catch (error) {
        console.error('Streaming error:', error);
        isStreaming = false;
        textContainer.innerHTML = md.render("Error: Connection interrupted.");
    }
}

/**
  * Update streaming text with real-time markdown rendering
  */
function updateStreamingText(container, text) {
    // Try to render markdown in real-time
    try {
        // Check if we have complete markdown elements that can be rendered
        const renderedHTML = renderPartialMarkdown(text);
        container.innerHTML = renderedHTML;

        // Add copy buttons to any new code blocks
        addCopyButtons(container);
    } catch (error) {
        // Fallback to plain text if markdown parsing fails
        container.textContent = text;
    }
}

/**
  * Render markdown incrementally, handling partial/incomplete elements gracefully
  */
function renderPartialMarkdown(text) {
    // First, handle complete markdown blocks that we can fully render
    let processedText = text;
    let renderedHTML = '';

    // Track if we're inside a code block
    const codeBlockMatches = [...text.matchAll(/```(\w*)\n?([\s\S]*?)(?:```|$)/g)];

    if (codeBlockMatches.length > 0) {
        let lastIndex = 0;

        for (let i = 0; i < codeBlockMatches.length; i++) {
            const match = codeBlockMatches[i];
            const beforeMatch = text.substring(lastIndex, match.index);

            // Render text before the code block
            if (beforeMatch) {
                renderedHTML += md.render(beforeMatch);
            }

            const language = match[1] || 'text';
            const codeContent = match[2];

            // Check if code block is complete (ends with ```)
            const isComplete = match[0].endsWith('```');

            if (isComplete) {
                // Render complete code block with syntax highlighting
                const codeHTML = `\`\`\`${language}\n${codeContent}\n\`\`\``;
                renderedHTML += md.render(codeHTML);
            } else {
                // Render partial code block (still being streamed)
                renderedHTML += createPartialCodeBlock(language, codeContent, true);
            }

            lastIndex = match.index + match[0].length;
        }

        // Add any remaining text after the last code block
        const remainingText = text.substring(lastIndex);
        if (remainingText) {
            // Check if remaining text starts a new code block
            if (remainingText.startsWith('```')) {
                const partialMatch = remainingText.match(/```(\w*)\n?([\s\S]*)/);
                if (partialMatch) {
                    const language = partialMatch[1] || 'text';
                    const codeContent = partialMatch[2];
                    renderedHTML += createPartialCodeBlock(language, codeContent, false);
                }
            } else {
                renderedHTML += md.render(remainingText);
            }
        }

        return renderedHTML;
    }

    // Handle other markdown elements (headers, lists, etc.) while streaming
    return renderOtherMarkdownElements(text);
}

/**
  * Create a partial code block that's still being streamed
  */
function createPartialCodeBlock(language, content, isComplete) {
    const highlightedCode = language && hljs.getLanguage(language)
        ? hljs.highlight(content, { language: language, ignoreIllegals: true }).value
        : md.utils.escapeHtml(content);

    const streamingClass = isComplete ? '' : ' streaming-code';

    return `
        <pre class="hljs${streamingClass}">
            <div class="code-header">
                <span class="language">${language}</span>
                <button class="copy-btn" onclick="copyCodeContent(this)">Copy</button>
            </div>
            <code class="language-${language}">${highlightedCode}</code>
        </pre>
    `;
}

/**
  * Handle other markdown elements during streaming
  */
function renderOtherMarkdownElements(text) {
    // Handle headers that are complete
    let processedText = text.replace(/^(#{1,6})\s+(.*)$/gm, (match, hashes, title) => {
        const level = hashes.length;
        return `<h${level}>${title}</h${level}>`;
    });

    // Handle bold text that's complete
    processedText = processedText.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

    // Handle italic text that's complete
    processedText = processedText.replace(/\*(.*?)\*/g, '<em>$1</em>');

    // Handle inline code that's complete
    processedText = processedText.replace(/`([^`]+)`/g, '<code>$1</code>');

    // Handle links that are complete
    processedText = processedText.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');

    // Handle line breaks
    processedText = processedText.replace(/\n/g, '<br>');

    // Handle lists (basic implementation)
    processedText = processedText.replace(/^[-*+]\s+(.*)$/gm, '<li>$1</li>');
    processedText = processedText.replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>');

    return processedText;
}

/**
  * Copy code content from a code block
  */
function copyCodeContent(button) {
    const codeBlock = button.closest('pre');
    const codeElement = codeBlock.querySelector('code');
    const text = codeElement.textContent;

    navigator.clipboard.writeText(text).then(() => {
        const originalText = button.textContent;
        button.textContent = 'Copied!';
        setTimeout(() => {
            button.textContent = originalText;
        }, 2000);
    });
}

/**
  * Scroll to bottom of page
  */
function scrollToBottom() {
    window.scrollTo({
        top: document.body.scrollHeight,
        behavior: 'smooth'
    });
}

// === UTILITY FUNCTIONS FOR DYNAMIC CONFIGURATION ===

/**
  * Update app settings on the fly
  * @param {Object} newSettings - New settings options
  */
function updateAppSettings(newSettings) {
    Object.assign(APP_SETTINGS, newSettings);
    console.log('App settings updated:', APP_SETTINGS);
}

/**
  * Update streaming configuration on the fly
  * @param {Object} newConfig - New configuration options
  */
function updateStreamingConfig(newConfig) {
    Object.assign(STREAMING_CONFIG, newConfig);
    console.log('Streaming config updated:', STREAMING_CONFIG);
}

/**
  * Preset configurations for different visual effects
  */
const STREAMING_PRESETS = {
    fastest: {
        characterDelay: 0,
        enableDelay: false,
        variableSpeed: {
            enabled: false
        }
    },
    faster: {
        characterDelay: 0,
        enableDelay: true,
        variableSpeed: {
            enabled: false
        }
    },
    fast: {
        characterDelay: 10,
        variableSpeed: {
            enabled: false
        }
    },
    normal: {
        characterDelay: 20,
        variableSpeed: {
            enabled: true,
            punctuationDelay: 80,
            spaceDelay: 15,
            letterDelay: 18,
        }
    },
    slow: {
        characterDelay: 50,
        variableSpeed: {
            enabled: true,
            punctuationDelay: 150,
            spaceDelay: 30,
            letterDelay: 45,
        }
    },
    dramatic: {
        characterDelay: 80,
        variableSpeed: {
            enabled: true,
            punctuationDelay: 300,
            spaceDelay: 50,
            letterDelay: 75,
        }
    }
};

/**
  * Apply a preset configuration
  * @param {string} presetName - Name of the preset to apply
  */
function applyStreamingPreset(presetName) {
    if (STREAMING_PRESETS[presetName]) {
        updateStreamingConfig(STREAMING_PRESETS[presetName]);
    } else {
        console.warn('Unknown preset:', presetName);
    }
}

/**
  * Toggle auto-scroll feature
  * @param {boolean} enabled - Whether to enable auto-scroll
  */
function toggleAutoScroll(enabled = !APP_SETTINGS.autoScroll) {
    updateAppSettings({ autoScroll: enabled });
    console.log('Auto-scroll is now:', enabled ? 'enabled' : 'disabled');
}

function toggleSidebar() {
    sidebar.classList.toggle('collapsed');
}

function createNewChat() {
    // Clear current chat and show initial view
    const initialView = document.getElementById('initial-view');
    const chatBox = document.getElementById('chat-box');

    if (initialView) initialView.style.display = 'block';
    chatBox.innerHTML = '';

    // Reset message history
    messages = [];
    currentConversationId = null;

    // Clear active state from all chat items
    document.querySelectorAll('.chat-item').forEach(item => {
        item.classList.remove('active');
    });

    // Close sidebar on mobile
    if (window.innerWidth < 768) {
        sidebar.classList.add('collapsed');
    }
}

// Load conversations when sidebar is expanded
sidebar.addEventListener('transitionend', (e) => {
    if (e.propertyName === 'width' && !sidebar.classList.contains('collapsed')) {
        loadConversations();
    }
});

async function loadConversations() {
    try {
        const response = await fetch(`${API_BASE_URL}/conversations`);
        conversations = await response.json();
        renderConversationList();
    } catch (error) {
        console.error('Error loading conversations:', error);
    }
}

function renderConversationList() {
    chatList.innerHTML = '';

    conversations.forEach(conversation => {
        const chatItem = createChatListItem(conversation);
        chatList.appendChild(chatItem);
    });
}

function createChatListItem(conversation) {
    const div = document.createElement('div');
    div.className = `chat-item${conversation.id === currentConversationId ? ' active' : ''}`;
    div.dataset.id = conversation.id;

    div.innerHTML = `
        <div class="chat-item-content">
            <div class="chat-item-title">${conversation.title}</div>
        </div>
        <div class="chat-item-actions">
            <button class="delete-chat-btn" data-id="${conversation.id}">
                <svg width="14" height="14" viewBox="0 0 24 24">
                    <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2"/>
                </svg>
            </button>
        </div>
    `;

    // Make the entire div clickable (except delete button)
    div.addEventListener('click', (e) => {
        // Only proceed if the click wasn't on the delete button
        if (!e.target.closest('.delete-chat-btn')) {
            loadConversation(conversation.id);
        }
    });

    // Add event listener to the delete button
    div.querySelector('.delete-chat-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        deleteConversation(conversation.id);
    });

    return div;
}

async function deleteConversation(id) {
    try {
        await fetch(`${API_BASE_URL}/conversations/${id}`, {
            method: 'DELETE'
        });

        if (currentConversationId === id) {
            createNewChat();
        }

        await loadConversations();
    } catch (error) {
        console.error('Error deleting conversation:', error);
    }
}

async function loadConversation(id) {
    try {
        const response = await fetch(`${API_BASE_URL}/conversations/${id}`);
        const conversation = await response.json();

        // Hide initial view
        const initialView = document.getElementById('initial-view');
        if (initialView) initialView.style.display = 'none';

        // Clear current chat
        const chatBox = document.getElementById('chat-box');
        chatBox.innerHTML = '';

        // Render messages
        conversation.messages.forEach(msg => {
            appendMessage(msg.role === 'user' ? 'user' : 'bot', msg.content);
        });

        // Update current conversation
        currentConversationId = id;
        messages = conversation.messages.map(msg => ({
            role: msg.role,
            content: msg.content
        }));

        // Update active state
        updateActiveConversationState(id);
    } catch (error) {
        console.error('Error loading conversation:', error);
    }
}

function updateActiveConversationState(activeId) {
    // Remove active class from all items
    document.querySelectorAll('.chat-item').forEach(item => {
        item.classList.remove('active');
    });

    // Add active class to the current conversation if one exists
    if (activeId) {
        const activeItem = document.querySelector(`.chat-item[data-id="${activeId}"]`);
        if (activeItem) {
            activeItem.classList.add('active');
        }
    }
}

// Apply default settings
applyStreamingPreset('fastest');
toggleAutoScroll(false)

// Console helpers for easy configuration
console.log('Available functions:');
console.log('- toggleAutoScroll(true/false) - Toggle auto-scroll behavior');
console.log('- updateAppSettings({...}) - Update app settings');
console.log('- applyStreamingPreset("fastest"/"fast"/"normal"/"slow"/"dramatic") - Apply streaming preset');
console.log('- updateStreamingConfig({...}) - Update streaming configuration');
