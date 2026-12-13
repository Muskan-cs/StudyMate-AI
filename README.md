# StudyMate AI 📚

**Don't just read. Understand. Remember. Master.**

StudyMate AI is an AI-powered personal study assistant that transforms study materials into interactive and personalized learning experiences.

## ✨ Features

- **PDF Upload:** Upload study materials and extract their text.
- **AI Topic Extraction:** Identify important topics with page references.
- **AI Tutor:** Ask questions about uploaded study materials.
- **Practice Questions:** Generate AI-powered questions from your PDFs.
- **Answer Evaluation:** Get scores and feedback on your answers.
- **Weak Topic Practice:** Identify weaker topics and practice them.
- **Progress Tracker:** Track practice attempts, scores, and learning activity.
- **My Materials:** Access saved study PDFs.
- **Multilingual Support:** Learn in English, Hindi, and Hinglish.
- **User Authentication:** Sign up and sign in to your account.

## 🛠️ Tech Stack

**Frontend**
- HTML
- CSS
- JavaScript

**Backend**
- Python
- FastAPI

**AI & Processing**
- Google Gemini API
- PyMuPDF

**Storage**
- SQLite
- Browser Local Storage
- IndexedDB

## 📁 Project Structure

```text
StudyMate-AI/
├── backend/
│   └── main.py
├── frontend/
│   ├── login/
│   │   ├── login.html
│   │   ├── login.css
│   │   └── login.js
│   ├── index.html
│   ├── script.js
│   └── style.css
├── .gitignore
└── README.md
```

## 🚀 Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/Muskan-cs/StudyMate-AI.git
cd StudyMate-AI
```

### 2. Create a virtual environment

```bash
python -m venv venv
```

### 3. Activate the environment (Windows)

```bash
venv\Scripts\activate
```

### 4. Install dependencies

```bash
pip install fastapi uvicorn google-genai pymupdf python-dotenv python-multipart
```

### 5. Configure your Gemini API key

Create a `.env` file in the project root and add your Gemini API key using the environment variable name expected by `backend/main.py`.

**Never upload your `.env` file or API key to GitHub.**

### 6. Run the backend

```bash
uvicorn backend.main:app --reload
```

Backend runs at:

`http://127.0.0.1:8000`

API documentation:

`http://127.0.0.1:8000/docs`

### 7. Run the frontend

Open `frontend/index.html` using VS Code Live Server.

## 🎯 Project Goal

Our goal is to make studying more interactive, personalized, and effective by helping students understand concepts, practice questions, and monitor their learning progress.

---

**Built with ❤️ for smarter learning.**
