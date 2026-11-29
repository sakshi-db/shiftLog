# ShiftLog

**Your overtime. Your record. Your voice.**

Ever worked extra hours and forgotten to document them? Or had those hours go unrecorded?

ShiftLog is a voice-first overtime logging app that makes documenting extra work easier. Instead of filling out forms, employees can simply describe what they worked on, review the details extracted from their speech, and save it to their logbook.

## What it does

- **Voice-first logging:** Record overtime by speaking naturally.
- **Multilingual transcription:** Convert spoken reports into text.
- **Structured entries:** Extract work date, task and hours.
- **Review before saving:** Edit extracted details before submitting.
- **Personal logbook:** Keep overtime records with timestamps and monthly summaries.
- **Original reports:** Retain the transcription alongside the saved entry.

## Tech Stack

React · TypeScript · Vite · Tailwind CSS · Node.js · Docker · Groq Whisper API · Render & Vercel

## Try ShiftLog

**Live Demo:** [Coming soon](#)

## Run locally

1. Clone the repository:

   ```bash
   git clone https://github.com/sakshi-db/shiftLog
   cd shiftLog
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Create a `.env` file in the project root and add your transcription API credentials:

   ```env
   TRANSCRIPTION_API_KEY=your_api_key
   TRANSCRIPTION_API_URL=https://api.groq.com/openai/v1/audio/transcriptions
   TRANSCRIPTION_MODEL=whisper-large-v3-turbo
   ```

4. Start the application:

   ```bash
   docker compose up --build
   ```

5. Open [http://localhost:8080](http://localhost:8080).

## What's next

ShiftLog is currently a prototype. Entries are self-reported and aren't independently verified yet. Authentication, cloud storage, HR access and review workflows are planned for future development.

---

Built for Scaler × Wispr Flow — Build for Bharat (India Runs on Voice), Round 2.
