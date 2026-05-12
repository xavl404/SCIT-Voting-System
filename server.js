const express = require("express");
const mysql = require("mysql2");
const cors = require("cors");
const bodyParser = require("body-parser");
const multer = require("multer");
const path = require("path");

const storage = multer.diskStorage({
    destination: (req, file, cb) => { cb(null, "uploads/"); },
    filename: (req, file, cb) => { cb(null, Date.now() + path.extname(file.originalname)); }
});
const upload = multer({ storage });

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use("/uploads", express.static("uploads"));

// ================= MYSQL =================
const db = mysql.createConnection({
    host: "localhost",
    user: "root",
    password: "",
    database: "systemdb"
});

db.connect(err => {
    if (err) { console.log("DB Error:", err); }
    else {
        console.log("MySQL Connected");
        // Auto-add columns if missing (safe migration)
        db.query("ALTER TABLE candidates ADD COLUMN IF NOT EXISTS partylist VARCHAR(100) DEFAULT 'standalone'", (err) => { if (err) console.log("Note:", err.message); });
        db.query("ALTER TABLE candidates ADD COLUMN IF NOT EXISTS advocacy TEXT", (err) => { if (err) console.log("Note:", err.message); });

        // Create custom_positions table if not exists
        db.query(`
            CREATE TABLE IF NOT EXISTS custom_positions (
                id INT AUTO_INCREMENT PRIMARY KEY,
                value VARCHAR(100) NOT NULL UNIQUE,
                label VARCHAR(150) NOT NULL
            )
        `, (err) => { if (err) console.log("custom_positions table error:", err.message); });
    }
});

// ================= REGISTER =================
app.post("/register", (req, res) => {
    const { email, password } = req.body;
    db.query(
        "INSERT INTO users (email, password, voted) VALUES (?, ?, 0)",
        [email, password],
        (err) => {
            if (err) return res.json({ error: "Email already exists" });
            res.json({ message: "Registered successfully" });
        }
    );
});

// ================= LOGIN =================
app.post("/login", (req, res) => {
    const { email, password } = req.body;
    if (email === "admin@gmail.com" && password === "admin123") {
        return res.json({ id: 0, isAdmin: true });
    }
    db.query(
        "SELECT * FROM users WHERE email=? AND password=?",
        [email, password],
        (err, result) => {
            if (err) return res.json({ error: "Server error" });
            if (result.length === 0) return res.json({ error: "Invalid login" });
            res.json(result[0]);
        }
    );
});

// ================= CANDIDATES =================
app.get("/candidates", (req, res) => {
    db.query("SELECT * FROM candidates", (err, result) => {
        if (err) return res.json({ error: "Error fetching candidates" });
        res.json(result);
    });
});

// ================= ADD CANDIDATE (with partylist) =================
app.post("/addCandidate", upload.single("photo"), (req, res) => {
    const { name, position, partylist, advocacy } = req.body;
    const photo = req.file ? req.file.filename : null;
    const party = partylist || "standalone";
    const adv = advocacy || "";

    db.query(
        "INSERT INTO candidates (name, position, photo, partylist, advocacy) VALUES (?, ?, ?, ?, ?)",
        [name, position, photo, party, adv],
        (err) => {
            if (err) return res.json({ error: "Error adding candidate" });
            res.json({ message: "Candidate added successfully" });
        }
    );
});

// ================= UPDATE ADVOCACY =================
app.post("/updateAdvocacy", (req, res) => {
    const { id, advocacy } = req.body;
    db.query(
        "UPDATE candidates SET advocacy=? WHERE id=?",
        [advocacy, id],
        (err) => {
            if (err) return res.json({ error: "Update failed" });
            res.json({ message: "Advocacy updated" });
        }
    );
});

// ================= DELETE ONE =================
app.post("/deleteCandidate", (req, res) => {
    const { name, position } = req.body;
    db.query(
        "DELETE FROM candidates WHERE name=? AND position=?",
        [name, position],
        (err) => {
            if (err) return res.json({ error: "Delete failed" });
            res.json({ message: "Candidate deleted" });
        }
    );
});

// ================= DELETE ALL =================
app.post("/deleteAllCandidates", (req, res) => {
    db.query("DELETE FROM candidates", (err) => {
        if (err) return res.json({ error: "Failed to delete all" });
        res.json({ message: "All candidates deleted" });
    });
});

// ================= VOTE =================
app.post("/vote", (req, res) => {
    const { userId, votes } = req.body;
    if (!userId || !votes) return res.json({ error: "Missing data" });

    for (let pos in votes) {
        db.query(
            "INSERT INTO votes (user_id, position, candidate) VALUES (?, ?, ?)",
            [userId, pos, votes[pos]],
            (err) => { if (err) console.log("Vote insert error:", err); }
        );
    }
    db.query("UPDATE users SET voted=1 WHERE id=?", [userId]);
    res.json({ message: "Vote saved" });
});

// ================= RESULTS =================
app.get("/results", (req, res) => {
    db.query(
        "SELECT position, candidate, COUNT(*) as total FROM votes GROUP BY position, candidate",
        (err, result) => {
            if (err) return res.json({ error: "Error fetching results" });
            res.json(result);
        }
    );
});

// ================= RESET =================
app.post("/reset", (req, res) => {
    const { password } = req.body;
    if (password !== "admin123") return res.json({ error: "Wrong password" });
    db.query("DELETE FROM votes");
    db.query("UPDATE users SET voted=0");
    res.json({ message: "Reset done" });
});

// ================= CUSTOM POSITIONS: GET =================
app.get("/customPositions", (req, res) => {
    db.query("SELECT * FROM custom_positions ORDER BY id ASC", (err, result) => {
        if (err) return res.json({ error: "Error fetching custom positions" });
        res.json(result);
    });
});

// ================= CUSTOM POSITIONS: ADD =================
app.post("/addCustomPosition", (req, res) => {
    let { label } = req.body;
    label = (label || "").trim();
    if (!label) return res.json({ error: "Position name is required" });

    // Generate a safe unique key from the label
    const value = "custom_" + label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").substring(0, 40);

    db.query(
        "INSERT INTO custom_positions (value, label) VALUES (?, ?)",
        [value, label],
        (err) => {
            if (err) {
                if (err.code === "ER_DUP_ENTRY") return res.json({ error: "A position with that name already exists" });
                return res.json({ error: "Failed to add position" });
            }
            res.json({ message: "Position added", value, label });
        }
    );
});

// ================= CUSTOM POSITIONS: DELETE =================
app.post("/deleteCustomPosition", (req, res) => {
    const { id, value } = req.body;
    if (!id) return res.json({ error: "Missing id" });
    // Also remove candidates assigned to this custom position
    db.query("DELETE FROM candidates WHERE position=?", [value]);
    db.query("DELETE FROM custom_positions WHERE id=?", [id], (err) => {
        if (err) return res.json({ error: "Delete failed" });
        res.json({ message: "Position deleted" });
    });
});

// ================= START =================
app.listen(3000, () => { console.log("Server running on http://localhost:3000"); });