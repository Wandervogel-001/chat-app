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

app.get("/api/conversations", async (req, res) => {
  try {
    const result = await db.execute(`
      SELECT id, title, created_at, updated_at
      FROM conversations
      ORDER BY updated_at DESC
    `);
    res.json(result.rows);
  } catch (error) {
    console.error("Error fetching conversations:", error);
    res.status(500).json({ error: "Failed to fetch conversations" });
  }
});

app.post("/api/conversations", async (req, res) => {
  try {
    const { title } = req.body;
    if (!title || typeof title !== "string") {
      return res
        .status(400)
        .json({ error: "Title is required and must be a string" });
    }

    const result = await db.execute(
      "INSERT INTO conversations (title) VALUES (?)",
      [title]
    );

    const [newConversation] = (
      await db.execute("SELECT * FROM conversations WHERE id = ?", [
        Number(result.lastInsertRowid),
      ])
    ).rows;

    res.status(201).json(newConversation);
  } catch (error) {
    console.error("Error creating conversation:", error);
    res.status(500).json({ error: "Failed to create conversation" });
  }
});

app.get("/api/conversations/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const [conversation] = (
      await db.execute("SELECT * FROM conversations WHERE id = ?", [id])
    ).rows;

    if (!conversation) {
      return res.status(404).json({ error: "Conversation not found" });
    }

    const messages = (
      await db.execute(
        "SELECT * FROM messages WHERE conversation_id = ? ORDER BY timestamp ASC",
        [id]
      )
    ).rows;

    res.json({ ...conversation, messages });
  } catch (error) {
    console.error("Error fetching conversation:", error);
    res.status(500).json({ error: "Failed to fetch conversation" });
  }
});

app.post("/api/conversations/:id/messages", async (req, res) => {
  try {
    const { id } = req.params;
    const { role, content } = req.body;

    if (!role || !content || !["user", "assistant"].includes(role)) {
      return res.status(400).json({ error: "Invalid message data" });
    }

    const [conversation] = (
      await db.execute("SELECT id FROM conversations WHERE id = ?", [id])
    ).rows;

    if (!conversation) {
      return res.status(404).json({ error: "Conversation not found" });
    }

    const result = await db.execute(
      "INSERT INTO messages (conversation_id, role, content) VALUES (?, ?, ?)",
      [id, role, content]
    );

    const [newMessage] = (
      await db.execute("SELECT * FROM messages WHERE id = ?", [
        Number(result.lastInsertRowid),
      ])
    ).rows;

    res.status(201).json(newMessage);
  } catch (error) {
    console.error("Error saving message:", error);
    res.status(500).json({ error: "Failed to save message" });
  }
});

app.delete("/api/conversations/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const result = await db.execute(
      "DELETE FROM conversations WHERE id = ?",
      [id]
    );

    if (result.rowsAffected === 0) {
      return res.status(404).json({ error: "Conversation not found" });
    }

    res.json({ success: true });
  } catch (error) {
    console.error("Error deleting conversation:", error);
    res.status(500).json({ error: "Failed to delete conversation" });
  }
});

app.post("/api/chat", async (req, res) => {
  try {
    const { messages } = req.body;

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("Access-Control-Allow-Origin", "*");

    const stream = await client.chat.completions.create({
      model: "Qwen3.7-Max-T",
      messages,
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        res.write(`data: ${JSON.stringify({ text: content })}\n\n`);
      }
    }

    res.write("data: [DONE]\n\n");
    res.end();
  } catch (error) {
    console.error("Streaming error:", error);
    res.write(
      `data: ${JSON.stringify({ error: "Error fetching AI response" })}\n\n`
    );
    res.write("data: [DONE]\n\n");
    res.end();
  }
});

app.post("/api/chat-non-streaming", async (req, res) => {
  try {
    const { messages } = req.body;

    const chat = await client.chat.completions.create({
      model: "Qwen3.7-Max-T",
      messages,
    });

    res.json({ reply: chat.choices[0].message.content });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error fetching AI response" });
  }
});

const PORT = process.env.PORT || 3000;

if (process.env.VERCEL !== "1") {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

export default app;
