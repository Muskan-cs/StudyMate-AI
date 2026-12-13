
const API_URL = "https://studymate-ai-yj63.onrender.com";
const signinTab = document.getElementById("signinTab");
const signupTab = document.getElementById("signupTab");

const signinForm = document.getElementById("signinForm");
const signupForm = document.getElementById("signupForm");

const message = document.getElementById("message");

function showMessage(text, color = "#FF7777") {
    message.style.color = color;
    message.textContent = text;
}

function showSignin() {
    signinForm.classList.remove("hidden");
    signupForm.classList.add("hidden");

    signinTab.classList.add("active");
    signupTab.classList.remove("active");

    message.textContent = "";
}

function showSignup() {
    signupForm.classList.remove("hidden");
    signinForm.classList.add("hidden");

    signupTab.classList.add("active");
    signinTab.classList.remove("active");

    message.textContent = "";
}

signinTab.addEventListener("click", showSignin);
signupTab.addEventListener("click", showSignup);

document.getElementById("goSignup").addEventListener("click", (e) => {
    e.preventDefault();
    showSignup();
});

document.getElementById("goSignin").addEventListener("click", (e) => {
    e.preventDefault();
    showSignin();
});

// Show / Hide Password
document.querySelectorAll(".show").forEach(button => {
    button.addEventListener("click", () => {
        const input = document.getElementById(button.dataset.target);

        if (input.type === "password") {
            input.type = "text";
            button.textContent = "Hide";
        } else {
            input.type = "password";
            button.textContent = "Show";
        }
    });
});

// CREATE ACCOUNT
document.getElementById("registerForm").addEventListener("submit", async (e) => {
    e.preventDefault();

    const name = document.getElementById("fullName").value.trim();
    const email = document.getElementById("signupEmail").value.trim();
    const password = document.getElementById("signupPassword").value;
    const confirmPassword = document.getElementById("confirmPassword").value;

    if (!name || !email || !password || !confirmPassword) {
        showMessage("Please fill all fields.");
        return;
    }

    if (password.length < 8) {
        showMessage("Password must be at least 8 characters.");
        return;
    }

    if (password !== confirmPassword) {
        showMessage("Passwords do not match!");
        return;
    }

    const submitButton = e.submitter;
    if (submitButton) submitButton.disabled = true;

    showMessage("Creating your account...", "#FFCC66");

    try {
        const response = await fetch(`${API_URL}/auth/register`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                full_name: name,
                email: email,
                password: password
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Account creation failed.");
        }

        sessionStorage.setItem("access_token", data.access_token);
        sessionStorage.setItem("user", JSON.stringify(data.user));

        showMessage("Account created! Opening dashboard...", "#35D399");

        window.location.replace("../index.html");

    } catch (error) {
        showMessage(error.message);
    } finally {
        if (submitButton) submitButton.disabled = false;
    }
});

// SIGN IN
document.getElementById("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();

    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;

    if (!email || !password) {
        showMessage("Please enter your email and password.");
        return;
    }

    const submitButton = e.submitter;
    if (submitButton) submitButton.disabled = true;

    showMessage("Signing you in...", "#FFCC66");

    try {
        const response = await fetch(`${API_URL}/auth/login`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                email: email,
                password: password
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || "Login failed.");
        }

        sessionStorage.setItem("access_token", data.access_token);
        sessionStorage.setItem("user", JSON.stringify(data.user));

        showMessage("Login successful! Opening dashboard...", "#35D399");

        window.location.replace("../index.html");

    } catch (error) {
        showMessage(error.message);
    } finally {
        if (submitButton) submitButton.disabled = false;
    }
});
