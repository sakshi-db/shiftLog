import express from "express";
import multer from "multer";
import cors from "cors";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({
  origin: true
}));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024
  }
});

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/transcribe", upload.single("audio"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No audio file received." });
    }

    const apiKey = process.env.TRANSCRIPTION_API_KEY;
    const apiUrl = process.env.TRANSCRIPTION_API_URL ||
      "https://api.groq.com/openai/v1/audio/transcriptions";
    const model = process.env.TRANSCRIPTION_MODEL ||
      "whisper-large-v3-turbo";

    if (!apiKey) {
      return res.status(500).json({
        error: "Transcription API key is not configured."
      });
    }

    const formData = new FormData();
    const audioBlob = new Blob([req.file.buffer], {
      type: req.file.mimetype || "audio/webm"
    });

    formData.append("file", audioBlob, req.file.originalname || "recording.webm");
    formData.append("model", model);
    formData.append("response_format", "json");

    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`
      },
      body: formData
    });

    const result = await response.json();

    if (!response.ok) {
      console.error("Transcription provider error:", result);
      return res.status(response.status).json({
        error: result?.error?.message || "Transcription provider failed."
      });
    }

    res.json({
      text: result.text || "",
      model
    });
  } catch (error) {
    console.error("Transcription error:", error);
    res.status(500).json({
      error: "Audio transcription failed."
    });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`ShiftLog backend listening on port ${PORT}`);
});