import express from "express";
import cors from "cors";
import bodyParser from "body-parser";
import { OpenAI } from "openai";
import dotenv from "dotenv";
import db from "./database.js";

dotenv.config();
const app = express();
app.use(cors());
app.use(bodyParser.json());

const client = new OpenAI({
    apiKey: process.env.POE_API_KEY,
    baseURL: "https://api.poe.com/v1",
});

// === Conversation Endpoints ===

// GET /conversations - List all conversations with message counts
app.get("/conversations", (req, res) => {
    try {
        const conversations = db.prepare(`
            SELECT
                c.id,
                c.title,
                c.created_at,
                c.updated_at
            FROM conversations c
            ORDER BY c.updated_at DESC
        `).all();

        res.json(conversations);
    } catch (error) {
        console.error("Error fetching conversations:", error);
        res.status(500).json({ error: "Failed to fetch conversations" });
    }
});

// POST /conversations - Create new conversation
app.post("/conversations", (req, res) => {
    try {
        const { title } = req.body;
        if (!title || typeof title !== 'string') {
            return res.status(400).json({ error: "Title is required and must be a string" });
        }

        const result = db.prepare(`
            INSERT INTO conversations (title)
            VALUES (?)
        `).run(title);

        const newConversation = db.prepare(`
            SELECT * FROM conversations
            WHERE id = ?
        `).get(result.lastInsertRowid);

        res.status(201).json(newConversation);
    } catch (error) {
        console.error("Error creating conversation:", error);
        res.status(500).json({ error: "Failed to create conversation" });
    }
});

// GET /conversations/:id - Get specific conversation with messages
app.get("/conversations/:id", (req, res) => {
    try {
        const { id } = req.params;

        const conversation = db.prepare(`
            SELECT * FROM conversations
            WHERE id = ?
        `).get(id);

        if (!conversation) {
            return res.status(404).json({ error: "Conversation not found" });
        }

        const messages = db.prepare(`
            SELECT * FROM messages
            WHERE conversation_id = ?
            ORDER BY timestamp ASC
        `).all(id);

        res.json({ ...conversation, messages });
    } catch (error) {
        console.error("Error fetching conversation:", error);
        res.status(500).json({ error: "Failed to fetch conversation" });
    }
});

// POST /conversations/:id/messages - Add message to conversation
app.post("/conversations/:id/messages", (req, res) => {
    try {
        const { id } = req.params;
        const { role, content } = req.body;

        if (!role || !content || !['user', 'assistant'].includes(role)) {
            return res.status(400).json({ error: "Invalid message data" });
        }

        // Verify conversation exists
        const conversation = db.prepare(`
            SELECT id FROM conversations
            WHERE id = ?
        `).get(id);

        if (!conversation) {
            return res.status(404).json({ error: "Conversation not found" });
        }

        const result = db.prepare(`
            INSERT INTO messages (conversation_id, role, content)
            VALUES (?, ?, ?)
        `).run(id, role, content);

        const newMessage = db.prepare(`
            SELECT * FROM messages
            WHERE id = ?
        `).get(result.lastInsertRowid);

        res.status(201).json(newMessage);
    } catch (error) {
        console.error("Error saving message:", error);
        res.status(500).json({ error: "Failed to save message" });
    }
});

// DELETE /conversations/:id - Delete conversation and its messages
app.delete("/conversations/:id", (req, res) => {
    try {
        const { id } = req.params;

        // This will automatically delete messages due to ON DELETE CASCADE
        const result = db.prepare(`
            DELETE FROM conversations
            WHERE id = ?
        `).run(id);

        if (result.changes === 0) {
            return res.status(404).json({ error: "Conversation not found" });
        }

        res.json({ success: true });
    } catch (error) {
        console.error("Error deleting conversation:", error);
        res.status(500).json({ error: "Failed to delete conversation" });
    }
});

// === Existing AI Chat Endpoints ===

app.post("/chat", async (req, res) => {
    try {
        const { messages } = req.body;

        // Set headers for Server-Sent Events (SSE)
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('Access-Control-Allow-Origin', '*');

        // Create streaming chat completion
        const stream = await client.chat.completions.create({
            model: "Qwen2.5_7B_Free",
            messages,
            stream: true,
        });

        // Process the stream
        for await (const chunk of stream) {
            const content = chunk.choices[0]?.delta?.content;
            if (content) {
                res.write(`data: ${JSON.stringify({ text: content })}\n\n`);
            }
        }

        // Signal completion
        res.write('data: [DONE]\n\n');
        res.end();
    } catch (error) {
        console.error('Streaming error:', error);
        res.write(`data: ${JSON.stringify({ error: "Error fetching AI response" })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
    }
});

// Keep your original non-streaming endpoint as backup (optional)
app.post("/chat-non-streaming", async (req, res) => {
    try {
        const { messages } = req.body;

        const chat = await client.chat.completions.create({
            model: "Qwen2.5_7B_Free", //Qwen2.5_7B_Free
            messages,
        });

        res.json({ reply: chat.choices[0].message.content });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Error fetching AI response" });
    }
});

app.listen(3000, () => {
    console.log("Server running on http://localhost:3000");
});
