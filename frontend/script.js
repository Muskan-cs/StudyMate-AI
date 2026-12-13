
const API_URL = "https://studymate-ai-yj63.onrender.com";
// ======================================
// 1. MAIN ELEMENTS AND VARIABLES
// ======================================

const uploadButton = document.getElementById("uploadButton");
const pdfFile = document.getElementById("pdfFile");
const results = document.getElementById("results");
const fileInfo = document.getElementById("fileInfo");

let selectedFile = null;
let generatedQuestions = [];
let evaluationCount = 0;


// ======================================
// 2. SIDEBAR NAVIGATION
// ======================================

const navItems = document.querySelectorAll(".nav-item");
const pages = document.querySelectorAll(".page-section");

navItems.forEach(item => {

    item.addEventListener("click", event => {

        event.preventDefault();

        const targetPage = item.dataset.page;

        pages.forEach(page => {
            page.hidden = true;
        });

        const selectedPage = document.getElementById(targetPage);

        if (selectedPage) {
            selectedPage.hidden = false;
        }

        navItems.forEach(nav => nav.classList.remove("active"));

        item.classList.add("active");

        if (targetPage === "dashboardPage") {
            displayDashboardStats();
            displayProgress();
            displayConsistencyHeatmap();
        }

    });

});


// ======================================
// 3. PDF UPLOAD
// ======================================

if (uploadButton && pdfFile) {

    uploadButton.addEventListener("click", () => {

        if (uploadButton.disabled) return;

        pdfFile.click();

    });


    pdfFile.addEventListener("change", async () => {

        const file = pdfFile.files[0];

        if (!file) return;

        if (!file.name.toLowerCase().endsWith(".pdf")) {

            results.textContent = "Please select a PDF file.";

            return;
        }

        selectedFile = file;

        fileInfo.textContent = "Selected: " + file.name;

        results.textContent = "Uploading PDF... Please wait.";

        uploadButton.disabled = true;
        uploadButton.textContent = "Uploading...";

        const formData = new FormData();

        formData.append("file", file);

        try {

            const response = await fetch(`${API_URL}/upload-pdf`, {
                method: "POST",
                body: formData
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.detail || "Upload failed");
            }

            results.innerHTML = "";

            const heading = document.createElement("h2");
            heading.textContent = "Your PDF Topics";

            const output = document.createElement("pre");
            output.textContent = data.topics;
            output.style.whiteSpace = "pre-wrap";

            const questionButton = document.createElement("button");

            questionButton.className = "primary-button";
            questionButton.textContent = "Generate Questions";

            results.appendChild(heading);
            results.appendChild(output);
            results.appendChild(questionButton);

            questionButton.addEventListener("click", generateQuestions);

            fileInfo.textContent = "PDF uploaded successfully!";

            await addMaterial(file);

        } catch (error) {

            results.textContent = "Error: " + error.message;

            console.error(error);

        } finally {

            uploadButton.disabled = false;
            uploadButton.textContent = "Choose PDF";

        }

    });

}


// ======================================
// 4. SCORE CONVERSION
// ======================================

function getNumericScore(value) {

    if (typeof value === "number") {

        return Number.isFinite(value) ? value : null;

    }

    if (typeof value === "string") {

        const match = value.match(/-?\d+(\.\d+)?/);

        if (match) {

            const score = Number(match[0]);

            if (Number.isFinite(score)) {
                return score;
            }

        }

    }

    return null;

}


// ======================================
// 5. GENERATE PRACTICE QUESTIONS
// ======================================

async function generateQuestions() {

    if (!selectedFile) {

        alert("Please upload a PDF first.");

        return;
    }

    const questionButton = results.querySelector("button");

    if (!questionButton) return;

    questionButton.disabled = true;
    questionButton.textContent = "Generating Questions...";

    const formData = new FormData();

    formData.append("file", selectedFile);

    try {

        const response = await fetch(`${API_URL}/generate-questions`, {
            method: "POST",
            body: formData
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Question generation failed");
        }

        if (!data.questions || typeof data.questions !== "string") {
            throw new Error("No valid questions received from AI.");
        }

        const practiceResults = document.getElementById("practiceResults");

        if (!practiceResults) {
            throw new Error("Practice Questions section not found.");
        }

        practiceResults.innerHTML = "";

        generatedQuestions = data.questions
            .replace(/```[a-z]*\n?/gi, "")
            .replace(/```/g, "")
            .split(/\n(?=\s*(?:(?:\*\*)?Question\s*)?\d+[\.\):])/i)
            .map(q => q.trim())
            .filter(q => /^\s*(?:(?:\*\*)?Question\s*)?\d+[\.\):]/i.test(q))
            .map(q => q.replace(/^\s*(?:(?:\*\*)?Question\s*)?\d+[\.\):]\s*/i, "").trim())
            .filter(q => q.length > 0);

        if (generatedQuestions.length === 0) {
            generatedQuestions = [data.questions.trim()];
        }

        generatedQuestions.forEach((question, index) => {

            const card = document.createElement("div");
            card.className = "question-card";

            const number = document.createElement("h3");
            number.textContent = "Question " + (index + 1);

            const questionText = document.createElement("p");
            questionText.textContent = question;

            const answerBox = document.createElement("textarea");
            answerBox.className = "answer-input";
            answerBox.placeholder = "Write your answer here...";

            const evaluateButton = document.createElement("button");
            evaluateButton.className = "primary-button";
            evaluateButton.textContent = "Evaluate Answer";

            const evaluationBox = document.createElement("div");
            evaluationBox.className = "evaluation-result";

            evaluateButton.addEventListener("click", async () => {

                const studentAnswer = answerBox.value.trim();

                if (!studentAnswer) {
                    evaluationBox.textContent = "Please write your answer first.";
                    return;
                }

                evaluateButton.disabled = true;
                evaluateButton.textContent = "Evaluating...";

                evaluationBox.textContent = "AI is checking your answer...";

                const evaluationData = new FormData();

                evaluationData.append("file", selectedFile);
                evaluationData.append("question", question);
                evaluationData.append("student_answer", studentAnswer);

                try {

                    const evaluationResponse = await fetch(
                        `${API_URL}/evaluate-answer`,
                        {
                            method: "POST",
                            body: evaluationData
                        }
                    );

                    const evaluation = await evaluationResponse.json();

                    if (!evaluationResponse.ok) {
                        throw new Error(evaluation.detail || "Evaluation failed");
                    }

                    evaluationBox.textContent = evaluation.evaluation;

                    evaluationCount++;

                    const score = getNumericScore(evaluation.score);

                    if (score !== null) {

                        updateProgress(score);

                        updateTopicProgress(
                            evaluation.topic || "General",
                            score
                        );

                    } else {

                        console.error("Invalid score received:", evaluation.score);

                    }

                } catch (error) {

                    evaluationBox.textContent = "Error: " + error.message;

                    console.error(error);

                } finally {

                    evaluateButton.disabled = false;
                    evaluateButton.textContent = "Evaluate Again";

                }

            });

            card.appendChild(number);
            card.appendChild(questionText);
            card.appendChild(answerBox);
            card.appendChild(evaluateButton);
            card.appendChild(evaluationBox);

            practiceResults.appendChild(card);

        });

        questionButton.textContent = "Questions Generated!";
        questionButton.disabled = false;

        const practiceNav = document.querySelector(
            '.nav-item[data-page="practicePage"]'
        );

        if (practiceNav) {
            practiceNav.click();
        }

    } catch (error) {

        questionButton.disabled = false;
        questionButton.textContent = "Try Again";

        alert("Error: " + error.message);

        console.error(error);

    }

}


// ======================================
// 6. AI TUTOR
// ======================================

const askButton = document.getElementById("askButton");
const askQuestion = document.getElementById("askQuestion");
const tutorAnswer = document.getElementById("tutorAnswer");
const languageSelect = document.getElementById("languageSelect");

if (askButton && askQuestion && tutorAnswer) {

    askButton.addEventListener("click", async () => {

        if (!selectedFile) {

            tutorAnswer.textContent =
                "Please upload a PDF first from Dashboard.";

            return;
        }

        const question = askQuestion.value.trim();

        if (!question) {

            tutorAnswer.textContent = "Please enter your question.";

            return;
        }

        askButton.disabled = true;
        askButton.textContent = "Thinking...";

        tutorAnswer.textContent = "AI Tutor is preparing your answer...";

        const formData = new FormData();

        formData.append("file", selectedFile);
        formData.append("question", question);

        if (languageSelect) {
            formData.append("language", languageSelect.value);
        }

        try {

            const response = await fetch(`${API_URL}/ask-pdf`, {
                method: "POST",
                body: formData
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.detail || "Unable to get answer");
            }

            tutorAnswer.textContent = data.answer;

        } catch (error) {

            tutorAnswer.textContent = "Error: " + error.message;

            console.error(error);

        } finally {

            askButton.disabled = false;
            askButton.textContent = "Ask AI Tutor";

        }

    });

}


// ======================================
// 7. MY MATERIALS - INDEXEDDB
// ======================================

const materialsList = document.getElementById("materialsList");

const DB_NAME = "StudyMateDB";
const STORE_NAME = "materials";


function openMaterialsDB() {

    return new Promise((resolve, reject) => {

        const request = indexedDB.open(DB_NAME, 1);

        request.onupgradeneeded = event => {

            const db = event.target.result;

            if (!db.objectStoreNames.contains(STORE_NAME)) {

                db.createObjectStore(STORE_NAME, {
                    keyPath: "id"
                });

            }

        };

        request.onsuccess = () => resolve(request.result);

        request.onerror = () => reject(request.error);

    });

}


// Save PDF

async function saveMaterial(file) {

    const db = await openMaterialsDB();

    const material = {

        id: Date.now().toString() + Math.random().toString(16).slice(2),

        name: file.name,

        size: file.size,

        file: file,

        uploadedAt: new Date().toLocaleString()

    };

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(STORE_NAME, "readwrite");

        transaction.objectStore(STORE_NAME).put(material);

        transaction.oncomplete = () => {

            db.close();
            resolve(material);

        };

        transaction.onerror = () => {

            db.close();
            reject(transaction.error);

        };

    });

}


// Get saved PDFs

async function getSavedMaterials() {

    const db = await openMaterialsDB();

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(STORE_NAME, "readonly");

        const request = transaction.objectStore(STORE_NAME).getAll();

        request.onsuccess = () => {

            const materials = request.result || [];

            db.close();
            resolve(materials);

        };

        request.onerror = () => {

            db.close();
            reject(request.error);

        };

    });

}


// Delete PDF

async function deleteMaterial(id) {

    const db = await openMaterialsDB();

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(STORE_NAME, "readwrite");

        transaction.objectStore(STORE_NAME).delete(id);

        transaction.oncomplete = () => {

            db.close();
            resolve();

        };

        transaction.onerror = () => {

            db.close();
            reject(transaction.error);

        };

    });

}


// Display PDF card

function displayMaterial(material) {

    if (!materialsList) return;

    const emptyMessage = materialsList.querySelector(".empty-message");

    if (emptyMessage) {
        emptyMessage.remove();
    }

    const card = document.createElement("div");

    card.className = "question-card";
    card.dataset.materialId = material.id;

    const heading = document.createElement("h3");
    heading.textContent = "📄 " + material.name;

    const details = document.createElement("p");

    details.textContent =
        "PDF Document • " +
        (material.size / 1024).toFixed(1) +
        " KB";

    const status = document.createElement("p");
    status.textContent = "✓ Saved successfully";


    // USE PDF

    const useButton = document.createElement("button");

    useButton.className = "primary-button";
    useButton.textContent = "Use This PDF";

    useButton.addEventListener("click", () => {

        selectedFile = new File(
            [material.file],
            material.name,
            { type: "application/pdf" }
        );

        if (fileInfo) {
            fileInfo.textContent = "Selected: " + material.name;
        }

        alert(
            "PDF selected successfully! You can now use AI Tutor and Practice Questions."
        );

    });


    // REMOVE PDF

    const removeButton = document.createElement("button");

    removeButton.className = "primary-button";
    removeButton.textContent = "Remove";

    removeButton.addEventListener("click", async () => {

        try {

            await deleteMaterial(material.id);

            card.remove();

            if (materialsList.children.length === 0) {

                materialsList.innerHTML = `
                    <p class="empty-message">
                        No materials uploaded yet. Upload a PDF from Dashboard.
                    </p>
                `;

            }

            if (
                selectedFile &&
                selectedFile.name === material.name
            ) {

                selectedFile = null;

                if (fileInfo) {
                    fileInfo.textContent = "No PDF selected.";
                }

            }

            await displayDashboardStats();

        } catch (error) {

            alert("Could not remove this PDF.");

            console.error(error);

        }

    });

    card.appendChild(heading);
    card.appendChild(details);
    card.appendChild(status);
    card.appendChild(useButton);
    card.appendChild(removeButton);

    materialsList.appendChild(card);

}


// Add and save PDF

async function addMaterial(file) {

    try {

        const savedMaterial = await saveMaterial(file);

        displayMaterial(savedMaterial);

        await displayDashboardStats();

    } catch (error) {

        console.error("MATERIAL SAVE ERROR:", error);

        alert("PDF uploaded, but could not be saved in My Materials.");

    }

}


// Restore PDFs after refresh

async function restoreMaterials() {

    if (!materialsList) {
        await displayDashboardStats();
        return;
    }

    try {

        const materials = await getSavedMaterials();

        materialsList.innerHTML = "";

        if (materials.length === 0) {

            materialsList.innerHTML = `
                <p class="empty-message">
                    No materials uploaded yet. Upload a PDF from Dashboard.
                </p>
            `;

        } else {

            materials.forEach(material => {
                displayMaterial(material);
            });

        }

        await displayDashboardStats();

    } catch (error) {

        console.error("MATERIAL RESTORE ERROR:", error);

        materialsList.textContent = "Could not load saved PDFs.";

        await displayDashboardStats();

    }

}


// ======================================
// 8. PROGRESS TRACKER
// ======================================

let totalAttempts = Number(localStorage.getItem("totalAttempts")) || 0;

let totalMarks = Number(localStorage.getItem("totalMarks")) || 0;


// UPDATE PROGRESS AND DAILY ACTIVITY

function updateProgress(score) {

    const numericScore = getNumericScore(score);

    if (numericScore === null) {
        console.error("Invalid score:", score);
        return;
    }

    totalAttempts++;

    totalMarks += numericScore;

    localStorage.setItem("totalAttempts", totalAttempts);

    localStorage.setItem("totalMarks", totalMarks);


    // Save daily learning activity

    let activity = {};

    try {

        activity = JSON.parse(
            localStorage.getItem("studyActivity") || "{}"
        );

    } catch (error) {

        activity = {};

    }

    const todayKey = getActivityDateKey(new Date());

    activity[todayKey] = (Number(activity[todayKey]) || 0) + 1;

    localStorage.setItem(
        "studyActivity",
        JSON.stringify(activity)
    );


    displayProgress();

    displayConsistencyHeatmap();

    displayDashboardStats();

}


// DISPLAY PROGRESS

function displayProgress() {

    const attemptsElement = document.getElementById("totalAttempts");

    const marksElement = document.getElementById("totalMarks");

    const averageElement = document.getElementById("averageScore");

    const messageElement = document.getElementById("progressMessage");


    if (attemptsElement) {
        attemptsElement.textContent = totalAttempts;
    }

    if (marksElement) {

        marksElement.textContent =
            totalMarks.toFixed(1) + " / " + (totalAttempts * 10);

    }

    const average = totalAttempts > 0
        ? totalMarks / totalAttempts
        : 0;

    if (averageElement) {

        averageElement.textContent =
            average.toFixed(1) + " / 10";

    }

    if (messageElement) {

        messageElement.textContent = totalAttempts === 0
            ? "Start practising to track your progress!"
            : "You have completed " + totalAttempts + " answer evaluations.";

    }

}


// ======================================
// 9. DASHBOARD STATISTICS
// ======================================

async function displayDashboardStats() {

    const pdfElement = document.getElementById("dashboardPDFs");

    const attemptsElement = document.getElementById("dashboardAttempts");

    const averageElement = document.getElementById("dashboardAverage");


    // Questions Practiced

    if (attemptsElement) {
        attemptsElement.textContent = totalAttempts;
    }


    // Average Score

    const average = totalAttempts > 0
        ? totalMarks / totalAttempts
        : 0;

    if (averageElement) {
        averageElement.textContent = average.toFixed(1) + "/10";
    }


    // Study Materials

    if (pdfElement) {

        try {

            const materials = await getSavedMaterials();

            pdfElement.textContent = materials.length;

        } catch (error) {

            console.error("Dashboard PDF count error:", error);

        }

    }

}


// ======================================
// 10. LEARNING ACTIVITY HEATMAP
// ======================================

function getActivityDateKey(date) {

    return (
        date.getFullYear() + "-" +
        String(date.getMonth() + 1).padStart(2, "0") + "-" +
        String(date.getDate()).padStart(2, "0")
    );

}


function displayConsistencyHeatmap() {

    const heatmap = document.getElementById("consistencyHeatmap");

    const streakElement = document.getElementById("currentStreak");

    if (!heatmap) return;


    let activity = {};

    try {

        activity = JSON.parse(
            localStorage.getItem("studyActivity") || "{}"
        );

    } catch (error) {

        activity = {};

    }


    const today = new Date();

    today.setHours(0, 0, 0, 0);


    // Start from Sunday, 52 weeks before current week

    const startDate = new Date(today);

    startDate.setDate(
        today.getDate() - today.getDay() - (52 * 7)
    );


    heatmap.innerHTML = "";

    heatmap.style.gridTemplateRows = "repeat(7, 13px)";
    heatmap.style.gridAutoFlow = "column";
    heatmap.style.gridAutoColumns = "13px";


    // Generate 53 columns x 7 rows

    for (let i = 0; i < 371; i++) {

        const date = new Date(startDate);

        date.setDate(startDate.getDate() + i);

        const key = getActivityDateKey(date);

        const count = Number(activity[key]) || 0;

        let level = 0;

        if (count >= 1) level = 1;
        if (count >= 2) level = 2;
        if (count >= 4) level = 3;
        if (count >= 6) level = 4;


        const square = document.createElement("div");

        square.className = "heatmap-day level-" + level;

        square.title = `${key}: ${count} answers evaluated`;

        square.setAttribute(
            "aria-label",
            `${key}: ${count} answers evaluated`
        );


        // Future dates stay hidden

        if (date > today) {
            square.style.visibility = "hidden";
        }

        heatmap.appendChild(square);

    }


    // Calculate current streak

    let streak = 0;

    const checkDate = new Date(today);

    const todayKey = getActivityDateKey(checkDate);


    // If no activity today, check yesterday

    if (!activity[todayKey]) {

        checkDate.setDate(checkDate.getDate() - 1);

    }


    while (Number(activity[getActivityDateKey(checkDate)]) > 0) {

        streak++;

        checkDate.setDate(checkDate.getDate() - 1);

    }


    if (streakElement) {
        streakElement.textContent = streak + " days";
    }

}


// ======================================
// 11. TOPIC-WISE PROGRESS
// ======================================

let topicProgress = {};

try {

    topicProgress = JSON.parse(
        localStorage.getItem("topicProgress")
    ) || {};

} catch (error) {

    topicProgress = {};

}


function updateTopicProgress(topic, score) {

    if (!topicProgress[topic]) {

        topicProgress[topic] = {
            attempts: 0,
            marks: 0
        };

    }

    topicProgress[topic].attempts++;

    topicProgress[topic].marks += score;

    localStorage.setItem(
        "topicProgress",
        JSON.stringify(topicProgress)
    );

    displayTopicProgress();

    displayWeakTopicPractice();

}


// ======================================
// 12. TOPIC-WISE PERFORMANCE
// ======================================

function displayTopicProgress() {

    const container = document.getElementById("topicProgressList");

    if (!container) return;

    container.innerHTML = "";

    const topics = Object.entries(topicProgress);


    if (topics.length === 0) {

        container.textContent =
            "Evaluate answers to see topic-wise performance.";

        return;

    }


    topics.sort((a, b) => {

        const averageA = a[1].marks / a[1].attempts;

        const averageB = b[1].marks / b[1].attempts;

        return averageA - averageB;

    });


    topics.forEach(([topic, stats]) => {

        const average = stats.marks / stats.attempts;

        const card = document.createElement("div");

        card.className = "question-card";

        const heading = document.createElement("h3");

        heading.textContent = topic;

        const details = document.createElement("p");

        details.textContent =
            "Attempts: " + stats.attempts +
            " | Average: " + average.toFixed(1) + "/10";

        const status = document.createElement("p");


        if (average < 5) {

            status.textContent = "Needs improvement";

        } else if (average < 7) {

            status.textContent = "Keep practising";

        } else {

            status.textContent = "Good progress";

        }


        card.appendChild(heading);
        card.appendChild(details);
        card.appendChild(status);

        container.appendChild(card);

    });

}


// ======================================
// 13. GENERATE WEAK TOPIC QUESTIONS
// ======================================

async function generateWeakTopicQuestions(topic, button, outputBox) {

    if (!selectedFile) {

        outputBox.textContent =
            "Please upload your PDF again from Dashboard.";

        return;

    }

    button.disabled = true;

    button.textContent = "Generating Questions...";

    outputBox.textContent = "AI is preparing questions...";

    const formData = new FormData();

    formData.append("file", selectedFile);

    formData.append("topic", topic);


    try {

        const response = await fetch(
            `${API_URL}/generate-topic-questions`,
            {
                method: "POST",
                body: formData
            }
        );

        const data = await response.json();

        if (!response.ok) {

            throw new Error(
                data.detail || "Question generation failed."
            );

        }

        if (!data.questions || typeof data.questions !== "string") {
            throw new Error("No valid questions received from AI.");
        }


        let questions = data.questions
            .replace(/```[a-z]*\n?/gi, "")
            .replace(/```/g, "")
            .split(/\n(?=\s*\d+[\.\):])/)
            .map(q => q.trim())
            .filter(q => q.length > 0);


        if (questions.length === 0) {

            questions = [data.questions.trim()];

        }


        outputBox.innerHTML = "";


        questions.forEach((question, index) => {

            const card = document.createElement("div");

            card.className = "question-card";

            const heading = document.createElement("h3");

            heading.textContent = "Question " + (index + 1);

            const questionText = document.createElement("p");

            questionText.textContent =
                question.replace(/^\d+[\.\):]\s*/, "");

            const answerBox = document.createElement("textarea");

            answerBox.className = "answer-input";

            answerBox.placeholder = "Write your answer here...";

            const evaluateButton = document.createElement("button");

            evaluateButton.className = "primary-button";

            evaluateButton.textContent = "Evaluate Answer";

            const evaluationBox = document.createElement("div");

            evaluationBox.className = "evaluation-result";


            evaluateButton.addEventListener("click", async () => {

                const studentAnswer = answerBox.value.trim();

                if (!studentAnswer) {

                    evaluationBox.textContent =
                        "Please write your answer first.";

                    return;

                }

                evaluateButton.disabled = true;

                evaluateButton.textContent = "Evaluating...";

                evaluationBox.textContent =
                    "AI is checking your answer...";

                const evaluationData = new FormData();

                evaluationData.append("file", selectedFile);

                evaluationData.append("question", question);

                evaluationData.append("student_answer", studentAnswer);


                try {

                    const evaluationResponse = await fetch(
                        `${API_URL}/evaluate-answer`,
                        {
                            method: "POST",
                            body: evaluationData
                        }
                    );

                    const evaluation = await evaluationResponse.json();

                    if (!evaluationResponse.ok) {

                        throw new Error(
                            evaluation.detail || "Evaluation failed."
                        );

                    }

                    evaluationBox.textContent = evaluation.evaluation;

                    const score = getNumericScore(evaluation.score);

                    if (score !== null) {

                        updateProgress(score);

                        updateTopicProgress(
                            evaluation.topic || topic,
                            score
                        );

                    } else {

                        console.error("Invalid evaluation score:", evaluation.score);

                    }

                } catch (error) {

                    evaluationBox.textContent =
                        "Error: " + error.message;

                    console.error(error);

                } finally {

                    evaluateButton.disabled = false;

                    evaluateButton.textContent = "Evaluate Again";

                }

            });


            card.appendChild(heading);

            card.appendChild(questionText);

            card.appendChild(answerBox);

            card.appendChild(evaluateButton);

            card.appendChild(evaluationBox);

            outputBox.appendChild(card);

        });


        button.textContent = "Questions Generated!";


    } catch (error) {

        outputBox.textContent = "Error: " + error.message;

        button.textContent = "Try Again";

        console.error(error);

    } finally {

        button.disabled = false;

    }

}


// ======================================
// 14. WEAK TOPIC PRACTICE
// ======================================

function displayWeakTopicPractice() {

    const container = document.getElementById("weakTopicPractice");

    if (!container) return;

    container.innerHTML = "";


    const weakTopics = Object.entries(topicProgress).filter(
        ([topic, stats]) => {

            if (!stats.attempts || stats.attempts <= 0) {
                return false;
            }

            const average = stats.marks / stats.attempts;

            return average < 5;

        }
    );


    if (weakTopics.length === 0) {

        container.textContent =
            "No weak topics yet. Keep practising to track your progress!";

        return;

    }


    weakTopics.forEach(([topic, stats]) => {

        const average = stats.marks / stats.attempts;

        const card = document.createElement("div");

        card.className = "question-card";

        const heading = document.createElement("h3");

        heading.textContent = topic;

        const details = document.createElement("p");

        details.textContent =
            "Average Score: " + average.toFixed(1) + "/10";

        const practiceButton = document.createElement("button");

        practiceButton.className = "primary-button";

        practiceButton.textContent = "Practice This Topic";

        const outputBox = document.createElement("div");

        outputBox.className = "evaluation-result";

        outputBox.style.whiteSpace = "pre-wrap";


        practiceButton.addEventListener("click", () => {

            generateWeakTopicQuestions(
                topic,
                practiceButton,
                outputBox
            );

        });


        card.appendChild(heading);

        card.appendChild(details);

        card.appendChild(practiceButton);

        card.appendChild(outputBox);

        container.appendChild(card);

    });

}


// ======================================
// 15. INITIALIZE ALL DATA
// ======================================

displayProgress();

displayDashboardStats();

displayConsistencyHeatmap();

displayTopicProgress();

displayWeakTopicPractice();

restoreMaterials();
window.displayDashboardStats = displayDashboardStats;

// ==========================================
// 16. PASTE NOTES - COMPLETE AI INTEGRATION
// ==========================================

let selectedNotes = "";

const pastedNotes = document.getElementById("pastedNotes");
const analyzeNotesButton = document.getElementById("analyzeNotesButton");
const notesStatus = document.getElementById("notesStatus");
const notesResults = document.getElementById("notesResults");

if (analyzeNotesButton && pastedNotes) {

    analyzeNotesButton.addEventListener("click", async () => {

        const notes = pastedNotes.value.trim();

        if (!notes) {
            notesStatus.textContent = "Please paste your study notes first.";
            return;
        }

        selectedNotes = notes;

        analyzeNotesButton.disabled = true;
        analyzeNotesButton.textContent = "Analyzing Notes...";
        notesStatus.textContent = "AI is analyzing your study material...";

        notesResults.innerHTML = "";

        const formData = new FormData();
        formData.append("notes", notes);

        try {

            const response = await fetch(`${API_URL}/upload-notes`, {
                method: "POST",
                body: formData
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.detail || "Notes analysis failed.");
            }

            const heading = document.createElement("h3");
            heading.textContent = "Your Notes Analysis";

            const output = document.createElement("pre");
            output.textContent = data.topics;
            output.style.whiteSpace = "pre-wrap";
            output.style.lineHeight = "1.7";

            notesResults.appendChild(heading);
            notesResults.appendChild(output);

            notesStatus.textContent = "✓ Notes analyzed successfully!";

            // Generate practice questions button
            const questionButton = document.createElement("button");
            questionButton.className = "primary-button";
            questionButton.textContent = "Generate Practice Questions";
            questionButton.style.marginTop = "15px";

            notesResults.appendChild(questionButton);

            questionButton.addEventListener("click", () => {
                generateNotesQuestions(questionButton);
            });

            // Ask notes tutor section
            createNotesTutor();

        } catch (error) {

            notesStatus.textContent = "Error: " + error.message;
            console.error("NOTES ANALYSIS ERROR:", error);

        } finally {

            analyzeNotesButton.disabled = false;
            analyzeNotesButton.textContent = "✨ Analyze My Notes";

        }

    });

}


// ==========================================
// 17. GENERATE QUESTIONS FROM NOTES
// ==========================================

async function generateNotesQuestions(button) {

    if (!selectedNotes) {
        alert("Please analyze your notes first.");
        return;
    }

    button.disabled = true;
    button.textContent = "Generating Questions...";

    const formData = new FormData();
    formData.append("notes", selectedNotes);

    try {

        const response = await fetch(
            `${API_URL}/generate-notes-questions`,
            {
                method: "POST",
                body: formData
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Question generation failed.");
        }

        const practiceContainer = document.createElement("div");
        practiceContainer.style.marginTop = "20px";

        const heading = document.createElement("h3");
        heading.textContent = "Practice Questions";

        practiceContainer.appendChild(heading);

        const questions = data.questions
            .replace(/```[a-z]*\n?/gi, "")
            .replace(/```/g, "")
            .split(/\n(?=\s*\d+[\.\):])/)
            .map(q => q.trim())
            .filter(q => q.length > 0);

        const finalQuestions = questions.length > 0
            ? questions
            : [data.questions.trim()];

        finalQuestions.forEach((question, index) => {

            const card = document.createElement("div");
            card.className = "question-card";

            const questionHeading = document.createElement("h3");
            questionHeading.textContent = "Question " + (index + 1);

            const questionText = document.createElement("p");
            questionText.textContent = question.replace(/^\d+[\.\):]\s*/, "");

            const answerBox = document.createElement("textarea");
            answerBox.className = "answer-input";
            answerBox.placeholder = "Write your answer here...";

            const evaluateButton = document.createElement("button");
            evaluateButton.className = "primary-button";
            evaluateButton.textContent = "Evaluate Answer";

            const evaluationBox = document.createElement("div");
            evaluationBox.className = "evaluation-result";

            evaluateButton.addEventListener("click", async () => {

                const answer = answerBox.value.trim();

                if (!answer) {
                    evaluationBox.textContent = "Please write your answer first.";
                    return;
                }

                evaluateButton.disabled = true;
                evaluateButton.textContent = "Evaluating...";
                evaluationBox.textContent = "AI is checking your answer...";

                const evaluationData = new FormData();
                evaluationData.append("notes", selectedNotes);
                evaluationData.append("question", questionText.textContent);
                evaluationData.append("student_answer", answer);

                try {

                    const evaluationResponse = await fetch(
                        `${API_URL}/evaluate-notes-answer`,
                        {
                            method: "POST",
                            body: evaluationData
                        }
                    );

                    const evaluation = await evaluationResponse.json();

                    if (!evaluationResponse.ok) {
                        throw new Error(
                            evaluation.detail || "Evaluation failed."
                        );
                    }

                    evaluationBox.textContent = evaluation.evaluation;

                    if (evaluation.score !== null &&
                        evaluation.score !== undefined) {

                        const score = getNumericScore(evaluation.score);

                        if (score !== null) {
                            updateProgress(score);

                            updateTopicProgress(
                                evaluation.topic || "General",
                                score
                            );
                        }
                    }

                } catch (error) {

                    evaluationBox.textContent = "Error: " + error.message;
                    console.error("NOTES EVALUATION ERROR:", error);

                } finally {

                    evaluateButton.disabled = false;
                    evaluateButton.textContent = "Evaluate Again";

                }

            });

            card.appendChild(questionHeading);
            card.appendChild(questionText);
            card.appendChild(answerBox);
            card.appendChild(evaluateButton);
            card.appendChild(evaluationBox);

            practiceContainer.appendChild(card);

        });

        notesResults.appendChild(practiceContainer);

        button.textContent = "Questions Generated!";

    } catch (error) {

        button.textContent = "Try Again";
        alert("Error: " + error.message);
        console.error(error);

    } finally {

        button.disabled = false;

    }

}


// ==========================================
// 18. AI TUTOR FOR PASTED NOTES
// ==========================================

function createNotesTutor() {

    if (document.getElementById("notesTutorArea")) return;

    const tutorArea = document.createElement("div");
    tutorArea.id = "notesTutorArea";
    tutorArea.style.marginTop = "25px";

    const heading = document.createElement("h3");
    heading.textContent = "Ask AI About Your Notes";

    const questionInput = document.createElement("textarea");
    questionInput.id = "notesQuestion";
    questionInput.rows = 3;
    questionInput.placeholder = "Ask anything from your pasted notes...";
    questionInput.className = "answer-input";

    const askButton = document.createElement("button");
    askButton.className = "primary-button";
    askButton.textContent = "Ask Notes Tutor";

    const answerBox = document.createElement("div");
    answerBox.id = "notesTutorAnswer";
    answerBox.className = "tutor-answer";
    answerBox.style.marginTop = "15px";

    tutorArea.appendChild(heading);
    tutorArea.appendChild(questionInput);
    tutorArea.appendChild(askButton);
    tutorArea.appendChild(answerBox);

    notesResults.appendChild(tutorArea);

    askButton.addEventListener("click", async () => {

        const question = questionInput.value.trim();

        if (!question) {
            answerBox.textContent = "Please enter your question.";
            return;
        }

        askButton.disabled = true;
        askButton.textContent = "Thinking...";
        answerBox.textContent = "AI Tutor is preparing your answer...";

        const formData = new FormData();

        formData.append("notes", selectedNotes);
        formData.append("question", question);

        const languageSelect = document.getElementById("languageSelect");

        formData.append(
            "language",
            languageSelect ? languageSelect.value : "English"
        );

        try {

            const response = await fetch(`${API_URL}/ask-notes`, {
                method: "POST",
                body: formData
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.detail || "AI Tutor request failed.");
            }

            answerBox.textContent = data.answer;

        } catch (error) {

            answerBox.textContent = "Error: " + error.message;
            console.error("NOTES TUTOR ERROR:", error);

        } finally {

            askButton.disabled = false;
            askButton.textContent = "Ask Notes Tutor";

        }

    });

}
