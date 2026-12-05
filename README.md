# Lumen — Adaptive AI Learning Assistant

Upload your study materials (PDF, DOCX, PPTX, TXT/MD, or handwritten/typed images) and let Lumen extract concepts, build your prerequisite knowledge map, quiz you with Socratic hints, detect root knowledge gaps, and generate a personalized tonight study plan.

## Setup Instructions

1. Install backend dependencies:
   ```bash
   cd backend
   pip install -r requirements.txt
   ```
2. Configure environment variables:
   ```bash
   cp .env.example .env
   # Fill in GEMINI_API_KEY and GROQ_API_KEY in .env
   ```
3. Start the FastAPI backend:
   ```bash
   cd backend
   uvicorn main:app --reload
   ```
4. Start the frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
