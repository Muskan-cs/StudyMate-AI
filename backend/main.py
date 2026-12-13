import sqlite3
import secrets
import hashlib
import hmac
import time

from pydantic import BaseModel
from fastapi import Depends, Header
import re
import os
import fitz

from pathlib import Path
from dotenv import load_dotenv
from google import genai

from fastapi import (
    FastAPI,
    UploadFile,
    File,
    Form,
    HTTPException
)

from fastapi.middleware.cors import CORSMiddleware


# ==================================
# 1. ENVIRONMENT CONFIGURATION
# ==================================

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = BASE_DIR / ".env"

load_dotenv(dotenv_path=ENV_FILE, override=True)

print("ENV FILE FOUND:", ENV_FILE.exists())
print("GEMINI API KEY LOADED:", bool(os.getenv("GEMINI_API_KEY")))


# ==================================
# 2. APP CONFIGURATION
# ==================================

app = FastAPI(title="StudyMate AI")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5500",
        "http://localhost:5500"
    ],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
MODEL_NAME = "gemini-3.5-flash-lite"
# ==================================
# STUDYMATE AI AUTHENTICATION
# ==================================

AUTH_DB = BASE_DIR / "studymate_auth.db"


class RegisterData(BaseModel):
    full_name: str
    email: str
    password: str


class LoginData(BaseModel):
    email: str
    password: str


def get_auth_connection():
    conn = sqlite3.connect(AUTH_DB)
    conn.row_factory = sqlite3.Row
    return conn


def init_auth_db():
    with get_auth_connection() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                full_name TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                created_at REAL NOT NULL
            )
        """)

        conn.execute("""
            CREATE TABLE IF NOT EXISTS sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                token_hash TEXT NOT NULL UNIQUE,
                expires_at REAL NOT NULL,
                FOREIGN KEY(user_id) REFERENCES users(id)
            )
        """)


init_auth_db()


def hash_password(password, salt=None):
    if salt is None:
        salt = secrets.token_bytes(16)

    password_hash = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=2**14,
        r=8,
        p=1
    )

    return salt.hex(), password_hash.hex()


def verify_password(password, salt, stored_hash):
    _, entered_hash = hash_password(
        password,
        bytes.fromhex(salt)
    )

    return hmac.compare_digest(entered_hash, stored_hash)


def create_user_session(user_id):
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode()).hexdigest()

    expires_at = time.time() + (7 * 24 * 60 * 60)

    with get_auth_connection() as conn:
        conn.execute(
            """
            INSERT INTO sessions (user_id, token_hash, expires_at)
            VALUES (?, ?, ?)
            """,
            (user_id, token_hash, expires_at)
        )

    return token


def get_current_user(authorization: str = Header(default=None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Please sign in first."
        )

    token = authorization.replace("Bearer ", "", 1).strip()
    token_hash = hashlib.sha256(token.encode()).hexdigest()

    with get_auth_connection() as conn:
        user = conn.execute(
            """
            SELECT users.id, users.full_name, users.email
            FROM sessions
            JOIN users ON users.id = sessions.user_id
            WHERE sessions.token_hash = ?
            AND sessions.expires_at > ?
            """,
            (token_hash, time.time())
        ).fetchone()

    if not user:
        raise HTTPException(
            status_code=401,
            detail="Session expired. Please sign in again."
        )

    return dict(user)


@app.post("/auth/register")
def register_user(data: RegisterData):

    name = data.full_name.strip()
    email = data.email.strip().lower()
    password = data.password

    if not name:
        raise HTTPException(400, "Please enter your name.")

    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(400, "Please enter a valid email.")

    if len(password) < 8:
        raise HTTPException(
            400,
            "Password must contain at least 8 characters."
        )

    salt, password_hash = hash_password(password)

    try:
        with get_auth_connection() as conn:
            cursor = conn.execute(
                """
                INSERT INTO users
                (full_name, email, password_hash, salt, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (name, email, password_hash, salt, time.time())
            )

            user_id = cursor.lastrowid

    except sqlite3.IntegrityError:
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists."
        )

    token = create_user_session(user_id)

    return {
        "message": "Account created successfully!",
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user_id,
            "full_name": name,
            "email": email
        }
    }


@app.post("/auth/login")
def login_user(data: LoginData):

    email = data.email.strip().lower()

    with get_auth_connection() as conn:
        user = conn.execute(
            "SELECT * FROM users WHERE email = ?",
            (email,)
        ).fetchone()

    if not user or not verify_password(
        data.password,
        user["salt"],
        user["password_hash"]
    ):
        raise HTTPException(
            status_code=401,
            detail="Incorrect email or password."
        )

    token = create_user_session(user["id"])

    return {
        "message": "Login successful!",
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user["id"],
            "full_name": user["full_name"],
            "email": user["email"]
        }
    }


@app.get("/auth/me")
def get_logged_in_user(user=Depends(get_current_user)):
    return {"user": user}


@app.post("/auth/logout")
def logout_user(
    authorization: str = Header(default=None),
    user=Depends(get_current_user)
):
    token = authorization.replace("Bearer ", "", 1).strip()
    token_hash = hashlib.sha256(token.encode()).hexdigest()

    with get_auth_connection() as conn:
        conn.execute(
            "DELETE FROM sessions WHERE token_hash = ?",
            (token_hash,)
        )

    return {"message": "Logged out successfully."}


# ==================================
# 3. GEMINI CONNECTION
# ==================================

def get_gemini_client():

    api_key = os.getenv("GEMINI_API_KEY")

    if not api_key or not api_key.strip():
        raise HTTPException(
            status_code=500,
            detail="Gemini API key not found. Check your .env file."
        )

    return genai.Client(api_key=api_key.strip())


# ==================================
# 4. EXTRACT PDF TEXT
# ==================================

async def extract_pdf_text(file):

    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=400,
            detail="Please upload a PDF file"
        )

    pdf_bytes = await file.read()

    try:

        document = fitz.open(
            stream=pdf_bytes,
            filetype="pdf"
        )

        pages = []

        for page_number, page in enumerate(document):

            page_text = page.get_text()

            if page_text.strip():
                pages.append(
                    f"Page {page_number + 1}:\n{page_text}"
                )

        document.close()

        pdf_text = "\n".join(pages)

        if not pdf_text.strip():
            raise HTTPException(
                status_code=400,
                detail="No readable text found in PDF"
            )

        return pdf_text

    except HTTPException:
        raise

    except Exception as e:

        print("PDF ERROR:", repr(e))

        raise HTTPException(
            status_code=400,
            detail="Could not read this PDF"
        )


# ==================================
# 5. HOME API
# ==================================

@app.get("/")
def home():

    return {
        "message": "Welcome to StudyMate AI!",
        "status": "Backend is running"
    }


# ==================================
# 6. PDF UPLOAD AND TOPIC EXTRACTION
# ==================================

@app.post("/upload-pdf")
async def upload_pdf(file: UploadFile = File(...)):

    try:

        print("STEP 1: PDF received:", file.filename)

        pdf_text = await extract_pdf_text(file)

        print("STEP 2: PDF text extracted")

        client = get_gemini_client()

        print("STEP 3: Gemini client connected")

        prompt = f"""
        You are StudyMate AI, a personal study tutor.

        Extract all important topics from this study material.

        For every topic provide:
        1. Topic name
        2. Simple explanation
        3. Relevant page number

        Rules:
        - Use only the given PDF.
        - Do not add outside information.
        - Do not invent page numbers.

        Study Material:
        {pdf_text[:60000]}
        """

        print("STEP 4: Sending request to Gemini")

        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=prompt
        )

        if not response.text:
            raise Exception("Gemini returned an empty response")

        print("STEP 5: Gemini response received")

        return {
            "filename": file.filename,
            "topics": response.text
        }

    except HTTPException:
        raise

    except Exception as e:

        print("UPLOAD ERROR:", repr(e))

        raise HTTPException(
            status_code=500,
            detail="PDF upload or Gemini processing failed. Check backend terminal."
        )


# ==================================
# 7. GENERATE PRACTICE QUESTIONS
# ==================================

@app.post("/generate-questions")
async def generate_questions(file: UploadFile = File(...)):

    pdf_text = await extract_pdf_text(file)

    try:

        client = get_gemini_client()

        prompt = f"""
        You are StudyMate AI.

        Generate exactly 5 conceptual questions
        from the given study material.

        IMPORTANT OUTPUT FORMAT:
        Return ONLY the questions.
        Do not write an introduction or conclusion.

        Use this exact format:

        1. First question?
        2. Second question?
        3. Third question?
        4. Fourth question?
        5. Fifth question?

        Include:
        - Easy and medium questions.
        - Questions that test understanding.
        - Relevant PDF page number.

        Do not provide answers yet.
        Use only the provided PDF.
        Do not invent information.

        Study Material:
        {pdf_text[:60000]}
        """

        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=prompt
        )

        if not response.text:
            raise Exception("Gemini returned an empty response")

        return {
            "message": "Questions generated successfully!",
            "questions": response.text
        }

    except HTTPException:
        raise

    except Exception as e:

        print("QUESTION ERROR:", repr(e))

        raise HTTPException(
            status_code=500,
            detail="Question generation failed. Check backend terminal."
        )


# ==================================
# 7A. GENERATE WEAK TOPIC QUESTIONS
# ==================================

@app.post("/generate-topic-questions")
async def generate_topic_questions(
    file: UploadFile = File(...),
    topic: str = Form(...)
):

    try:

        if not topic.strip():
            raise HTTPException(
                status_code=400,
                detail="Please provide a topic name."
            )

        pdf_text = await extract_pdf_text(file)

        client = get_gemini_client()

        prompt = f"""
        You are StudyMate AI, a personal study tutor.

        Generate exactly 3 practice questions
        from the following topic:

        Topic: {topic}

        IMPORTANT RULES:

        1. Use ONLY the uploaded PDF.
        2. Generate questions only from the specified topic.
        3. Include easy and medium-level questions.
        4. Include relevant PDF page numbers wherever possible.
        5. Do not provide answers.
        6. Do not invent information.

        Return ONLY the questions in this format:

        1. First question? (Page X)
        2. Second question? (Page X)
        3. Third question? (Page X)

        Study Material:
        {pdf_text[:60000]}
        """

        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=prompt
        )

        if not response.text:
            raise Exception("Gemini returned an empty response")

        return {
            "message": "Topic questions generated successfully!",
            "topic": topic,
            "questions": response.text
        }

    except HTTPException:
        raise

    except Exception as e:

        print("TOPIC QUESTION ERROR:", repr(e))

        raise HTTPException(
            status_code=500,
            detail="Topic question generation failed. Check backend terminal."
        )


# ==================================
# 8. AI TUTOR - ASK PDF
# ==================================

@app.post("/ask-pdf")
async def ask_pdf(
    file: UploadFile = File(...),
    question: str = Form(...),
    language: str = Form("English")
):

    pdf_text = await extract_pdf_text(file)

    try:

        if not question.strip():
            raise HTTPException(
                status_code=400,
                detail="Please enter a question."
            )

        client = get_gemini_client()

        allowed_languages = ["English", "Hindi", "Hinglish"]

        if language not in allowed_languages:
            language = "English"

        prompt = f"""
        You are StudyMate AI, a personal study tutor.

        Answer the student's question using ONLY
        the provided study material.

        Student's question:
        {question}

        Preferred explanation language:
        {language}

        LANGUAGE RULES:

1. If language is English, answer only in simple English.
2. If language is Hindi, answer ONLY in देवनागरी हिंदी लिपि.
   Do not use Roman Hindi or Hinglish.
3. If language is Hinglish, use natural Hindi and English
   mixed together, written in Roman script.
4. Keep technical terms in English wherever useful.
5. Follow the selected language strictly.

        OTHER RULES:

        1. Give a simple and clear explanation.
        2. Mention the relevant page number.
        3. Do not use outside knowledge.
        4. If the PDF does not contain the answer,
           clearly say that the information is not
           available in the uploaded study material.
        5. Never invent an answer or page number.

        Study Material:
        {pdf_text[:60000]}
        """

        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=prompt
        )

        if not response.text:
            raise Exception("Gemini returned an empty response")

        return {
            "question": question,
            "language": language,
            "answer": response.text
        }

    except HTTPException:
        raise

    except Exception as e:

        print("ASK PDF ERROR:", repr(e))

        raise HTTPException(
            status_code=500,
            detail="AI Tutor request failed. Check backend terminal."
        )


# ==================================
# 9. EVALUATE STUDENT ANSWER
# ==================================

@app.post("/evaluate-answer")
async def evaluate_answer(
    file: UploadFile = File(...),
    question: str = Form(...),
    student_answer: str = Form(...)
):

    pdf_text = await extract_pdf_text(file)

    try:

        client = get_gemini_client()

        prompt = f"""
        You are StudyMate AI, an educational evaluator.

        Evaluate the student's answer using ONLY
        the uploaded study material.

        Question:
        {question}

        Student's Answer:
        {student_answer}

        Study Material:
        {pdf_text[:60000]}

        Evaluate the answer and provide:

        First line must use exactly this format:
        Score: 8/10

        Replace 8 with the actual score.

        Second line must use exactly this format:
        Topic: Cache Memory

        Identify the main topic using the question and PDF.
        Keep the topic name short and specific.

        If there is insufficient information to evaluate,
        write exactly:
        Score: Not available

        After the topic line, provide:

        1. What the student answered correctly.
        2. Important points missing from the answer.
        3. A better answer based only on the PDF.
        4. Relevant page number from the PDF.

        Important rules:
        - Be fair and encouraging.
        - Give marks based on the PDF content.
        - Do not expect information absent from the PDF.
        - Do not invent facts or page references.
        - If the PDF does not contain enough information
          to evaluate the answer, do not give an unsupported score.
        - Explain mistakes in simple language.
        """

        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=prompt
        )

        if not response.text:
            raise Exception("Gemini returned an empty response")

        evaluation_text = response.text.strip()

        # Extract topic from Gemini response

        topic_match = re.search(
            r"(?im)^\s*\**\s*Topic\s*:\s*(.+?)\s*\**\s*$",
            evaluation_text
        )

        topic = (
            topic_match.group(1).strip()
            if topic_match
            else "General"
        )

        # Extract score from Gemini response

        score_match = re.search(
            r"(?im)^\s*\**\s*Score\s*:\s*(10(?:\.0+)?|[0-9](?:\.\d+)?)\s*/\s*10\b",
            evaluation_text
        )

        score = (
            float(score_match.group(1))
            if score_match
            else None
        )

        return {
            "message": "Answer evaluated successfully!",
            "evaluation": evaluation_text,
            "score": score,
            "topic": topic
        }

    except HTTPException:
        raise

    except Exception as e:

        print("EVALUATION ERROR:", repr(e))

        raise HTTPException(
            status_code=500,
            detail="Answer evaluation failed. Check backend terminal."
        )


# ==================================
# 10. GEMINI CONNECTION TEST
# ==================================

@app.get("/test-gemini")
def test_gemini():

    try:

        client = get_gemini_client()

        response = client.models.generate_content(
            model=MODEL_NAME,
            contents="Say hello to StudyMate AI!"
        )

        return {
            "gemini_response": response.text
        }

    except Exception as e:

        print("GEMINI TEST ERROR:", repr(e))

        raise HTTPException(
            status_code=500,
            detail="Gemini connection failed. Check backend terminal."
        )
# ==========================================
# 11. PASTE NOTES - AI STUDY TUTOR
# ==========================================

@app.post("/upload-notes")
async def upload_notes(notes: str = Form(...)):

    try:
        if not notes.strip():
            raise HTTPException(
                status_code=400,
                detail="Please paste your study notes."
            )

        if len(notes) > 60000:
            raise HTTPException(
                status_code=400,
                detail="Notes are too long. Please use up to 60,000 characters."
            )

        client = get_gemini_client()

        prompt = f"""
        You are StudyMate AI, a personal study tutor.

        Analyze the following student notes.

        Extract:
        1. Important topics.
        2. Simple explanations of each topic.
        3. Key concepts and definitions.

        RULES:
        - Use ONLY the provided notes.
        - Do not add outside information.
        - Do not invent facts.
        - Keep explanations simple.

        STUDY NOTES:
        {notes}
        """

        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=prompt
        )

        if not response.text:
            raise Exception("Empty AI response")

        return {
            "message": "Notes processed successfully!",
            "topics": response.text,
            "notes": notes
        }

    except HTTPException:
        raise
    except Exception as e:
        print("NOTES UPLOAD ERROR:", repr(e))
        raise HTTPException(
            status_code=500,
            detail="Notes processing failed."
        )


# ==========================================
# 12. AI TUTOR - ASK FROM NOTES
# ==========================================

@app.post("/ask-notes")
async def ask_notes(
    notes: str = Form(...),
    question: str = Form(...),
    language: str = Form("English")
):

    try:
        if not notes.strip() or not question.strip():
            raise HTTPException(
                status_code=400,
                detail="Notes and question are required."
            )

        if len(notes) > 60000:
            raise HTTPException(
                status_code=400,
                detail="Notes are too long."
            )

        allowed_languages = ["English", "Hindi", "Hinglish"]

        if language not in allowed_languages:
            language = "English"

        client = get_gemini_client()

        prompt = f"""
        You are StudyMate AI, a personal study tutor.

        Answer the student's question using ONLY the
        provided study notes.

        QUESTION:
        {question}

        LANGUAGE: {language}

        LANGUAGE RULES:
        1. English: Use simple English.
        2. Hindi: Use only Devanagari Hindi script.
        3. Hinglish: Mix Hindi and English in Roman script.
        4. Keep technical terms in English where useful.

        IMPORTANT:
        - Explain concepts clearly.
        - Do not use outside knowledge.
        - Never invent facts.
        - If the answer is not present in the notes,
          clearly say so.

        STUDY NOTES:
        {notes[:60000]}
        """

        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=prompt
        )

        if not response.text:
            raise Exception("Empty AI response")

        return {
            "question": question,
            "language": language,
            "answer": response.text
        }

    except HTTPException:
        raise
    except Exception as e:
        print("ASK NOTES ERROR:", repr(e))
        raise HTTPException(
            status_code=500,
            detail="AI Tutor request failed."
        )


# ==========================================
# 13. GENERATE PRACTICE QUESTIONS FROM NOTES
# ==========================================

@app.post("/generate-notes-questions")
async def generate_notes_questions(
    notes: str = Form(...)
):

    try:
        if not notes.strip():
            raise HTTPException(
                status_code=400,
                detail="Please provide study notes."
            )

        if len(notes) > 60000:
            raise HTTPException(
                status_code=400,
                detail="Notes are too long."
            )

        client = get_gemini_client()

        prompt = f"""
        You are StudyMate AI.

        Generate exactly 5 conceptual questions
        from the given study notes.

        RULES:
        - Use only the provided notes.
        - Test actual understanding.
        - Include easy and medium questions.
        - Do not provide answers.
        - Do not invent information.

        Return ONLY the questions in this format:

        1. Question?
        2. Question?
        3. Question?
        4. Question?
        5. Question?

        STUDY NOTES:
        {notes[:60000]}
        """

        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=prompt
        )

        if not response.text:
            raise Exception("Empty AI response")

        return {
            "message": "Practice questions generated!",
            "questions": response.text
        }

    except HTTPException:
        raise
    except Exception as e:
        print("NOTES QUESTIONS ERROR:", repr(e))
        raise HTTPException(
            status_code=500,
            detail="Question generation failed."
        )


# ==========================================
# 14. EVALUATE ANSWER USING NOTES
# ==========================================

@app.post("/evaluate-notes-answer")
async def evaluate_notes_answer(
    notes: str = Form(...),
    question: str = Form(...),
    student_answer: str = Form(...)
):

    try:
        if not notes.strip() or not question.strip():
            raise HTTPException(
                status_code=400,
                detail="Notes and question are required."
            )

        if not student_answer.strip():
            raise HTTPException(
                status_code=400,
                detail="Please write your answer."
            )

        if len(notes) > 60000:
            raise HTTPException(
                status_code=400,
                detail="Notes are too long."
            )

        client = get_gemini_client()

        prompt = f"""
        You are StudyMate AI, an educational evaluator.

        Evaluate the student's answer using ONLY
        the provided study notes.

        QUESTION:
        {question}

        STUDENT ANSWER:
        {student_answer}

        STUDY NOTES:
        {notes[:60000]}

        EVALUATION FORMAT:

        Score: X/10
        Topic: Topic Name

        Then explain:

        1. What the student answered correctly.
        2. Important points missing.
        3. How to improve the answer.
        4. A better answer based only on the notes.

        RULES:
        - Give a fair score out of 10.
        - Check understanding, not exact wording.
        - Do not expect information absent from notes.
        - Do not invent facts.
        - If the notes do not contain enough information
          to evaluate, write:
          Score: Not available
        - Be encouraging and explain mistakes simply.
        """

        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=prompt
        )

        if not response.text:
            raise Exception("Empty AI response")

        evaluation_text = response.text.strip()

        topic_match = re.search(
            r"(?im)^\s*\**\s*Topic\s*:\s*(.+?)\s*\**\s*$",
            evaluation_text
        )

        topic = (
            topic_match.group(1).strip()
            if topic_match
            else "General"
        )

        score_match = re.search(
            r"(?im)^\s*\**\s*Score\s*:\s*(10(?:\.0+)?|[0-9](?:\.\d+)?)\s*/\s*10\b",
            evaluation_text
        )

        score = (
            float(score_match.group(1))
            if score_match
            else None
        )

        return {
            "message": "Answer evaluated successfully!",
            "evaluation": evaluation_text,
            "score": score,
            "topic": topic
        }

    except HTTPException:
        raise
    except Exception as e:
        print("NOTES EVALUATION ERROR:", repr(e))
        raise HTTPException(
            status_code=500,
            detail="Answer evaluation failed."
        )