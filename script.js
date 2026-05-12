// ================= REGISTER =================
function register() {
    let email = document.getElementById("regEmail").value;
    let password = document.getElementById("regPass").value;

    fetch("http://localhost:3000/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
    })
    .then(res => res.json())
    .then(data => {
        alert(data.message || data.error);
        window.location.href = "index.html";
    });
}


// ================= LOGIN =================
function login() {
    let email = document.getElementById("loginEmail").value;
    let password = document.getElementById("loginPass").value;

    fetch("http://localhost:3000/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
    })
    .then(res => res.json())
    .then(data => {
        if (data.error) { alert(data.error); return; }
        if (data.isAdmin) {
            localStorage.setItem("admin", "true");
            window.location.href = "admin.html";
            return;
        }
        localStorage.setItem("userId", data.id);
        window.location.href = data.voted ? "voted.html" : "vote.html";
    })
    .catch(() => alert("Login failed!"));
}


// ================= LOAD CANDIDATES (VOTE PAGE) =================
let allCandidates = [];

function loadCandidates() {
    fetch("http://localhost:3000/candidates")
    .then(res => res.json())
    .then(data => {
        allCandidates = data;
        renderCustomPositionGroups(data);
    });
}

function renderVoteCandidates(data) {
    renderCustomPositionGroups(data);
}

function makeCandCard(c, pos) {
    let label = document.createElement("label");
    label.className = "cand-card";
    label.dataset.name = c.name.toLowerCase();
    label.dataset.party = (c.partylist || "").toLowerCase();
    label.dataset.pos = pos.toLowerCase();

    let radio = document.createElement("input");
    radio.type = "radio";
    radio.name = pos;
    radio.value = c.name;
    radio.required = true;
    radio.addEventListener("change", () => {
        document.querySelectorAll(`.cand-card input[name="${pos}"]`).forEach(r => {
            r.closest(".cand-card").classList.remove("selected");
        });
        label.classList.add("selected");
    });

    let partyText = c.partylist && c.partylist !== "standalone" ? c.partylist : "Independent";

    label.innerHTML = `
        <img src="http://localhost:3000/uploads/${c.photo}" onerror="this.src='https://via.placeholder.com/64x64?text=?'">
        <div class="cc-name">${c.name}</div>
        <div class="cc-party">${partyText}</div>
        ${c.advocacy ? `<div class="cc-advocacy-btn" data-advocacy-name data-advocacy-text>📋 View Advocacy</div>` : ''}
    `;
    label.prepend(radio);

    // Attach advocacy button handler safely using data stored on the element
    if (c.advocacy) {
        let btn = label.querySelector(".cc-advocacy-btn");
        btn._advocacyName = c.name;
        btn._advocacyText = c.advocacy;
        btn.addEventListener("click", function(e) {
            e.preventDefault();
            e.stopPropagation();
            openAdvocacyModal(this._advocacyName, this._advocacyText);
        });
    }

    return label;
}


// ================= SEARCH FILTER (VOTE PAGE) =================
function filterVoteCandidates() {
    let q = (document.getElementById("voteSearch")?.value || "").toLowerCase().trim();
    renderCustomPositionGroups(allCandidates, q);
}


// ================= DOM LOAD =================
document.addEventListener("DOMContentLoaded", () => {
    if (document.getElementById("voteForm")) {
        loadCandidates();

        document.getElementById("voteForm").addEventListener("submit", function(e) {
            e.preventDefault();
            let userId = localStorage.getItem("userId");
            let formData = new FormData(this);
            let votes = {};

            for (let [pos, cand] of formData.entries()) {
                if (!cand) { alert("Please vote for all positions!"); return; }
                votes[pos] = cand;
            }

            fetch("http://localhost:3000/vote", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ userId, votes })
            })
            .then(res => res.json())
            .then(() => { window.location.href = "voted.html"; });
        });
    }

    if (document.getElementById("results")) loadResults();
    if (document.getElementById("candidateList")) {
        loadAdminCandidates();
        loadCustomPositions();

        let newPosInput = document.getElementById("newPosLabel");
        if (newPosInput) {
            newPosInput.addEventListener("keydown", function(e) {
                if (e.key === "Enter") { e.preventDefault(); addCustomPosition(); }
            });
        }
    }
});


// ================= RESULTS =================
function loadResults() {
    Promise.all([
        fetch("http://localhost:3000/results").then(res => res.json()),
        fetch("http://localhost:3000/customPositions").then(res => res.json())
    ])
    .then(([data, positions]) => {
        let grouped = {};
        data.forEach(r => {
            if (!grouped[r.position]) grouped[r.position] = [];
            grouped[r.position].push(r);
        });

        let output = "";
        let hasVotes = false;

        // Sort by the order positions were added (by id from custom_positions)
        let orderedPositions = Array.isArray(positions) ? positions : [];

        orderedPositions.forEach(pos => {
            let entries = grouped[pos.value];
            if (entries && entries.length > 0) {
                hasVotes = true;
                output += `<h3>${pos.label}</h3>`;
                entries.forEach(r => {
                    output += `<p>${r.candidate} — <b>${r.total}</b> vote(s)</p>`;
                });
            }
        });

        // Fallback: show any votes for positions not found in custom_positions
        Object.keys(grouped).forEach(position => {
            let alreadyShown = orderedPositions.some(p => p.value === position);
            if (!alreadyShown && grouped[position].length > 0) {
                hasVotes = true;
                let label = position.replace("custom_","").replace(/_/g," ").toUpperCase();
                output += `<h3>${label}</h3>`;
                grouped[position].forEach(r => {
                    output += `<p>${r.candidate} — <b>${r.total}</b> vote(s)</p>`;
                });
            }
        });

        if (!hasVotes) output = `<div style="text-align:center;padding:20px;"><h3>No votes yet</h3></div>`;
        document.getElementById("results").innerHTML = output;
    });
}


// ================= ADMIN: ADD CANDIDATE =================
function addCandidate() {
    let name = document.getElementById("candName").value.trim();
    let position = document.getElementById("candPosition").value;
    let photo = document.getElementById("candPhoto").files[0];
    let partyType = document.getElementById("partylistType").value;
    let partylist = partyType === "standalone" ? "standalone" : (document.getElementById("candParty").value.trim() || "standalone");

    let advocacy = document.getElementById("candAdvocacy").value.trim();

    if (!name) { alert("Please enter a candidate name."); return; }

    let formData = new FormData();
    formData.append("name", name);
    formData.append("position", position);
    formData.append("partylist", partylist);
    formData.append("advocacy", advocacy);
    if (photo) formData.append("photo", photo);

    fetch("http://localhost:3000/addCandidate", {
        method: "POST",
        body: formData
    })
    .then(res => res.json())
    .then(data => {
        alert(data.message || data.error);
        location.reload();
    });
}


// ================= ADMIN LOAD =================
let allAdminCandidates = [];

function loadAdminCandidates() {
    fetch("http://localhost:3000/candidates")
    .then(res => res.json())
    .then(data => {
        allAdminCandidates = data;
        renderAdminList(data);
    });
}

function renderAdminList(data) {
    let grouped = {};
    data.forEach(c => {
        if (!grouped[c.position]) grouped[c.position] = [];
        grouped[c.position].push(c);
    });

    let output = "";

    Object.keys(grouped).forEach(pos => {
        if (grouped[pos].length > 0) {
            let posLabel = pos.replace("custom_","").replace(/_/g," ").replace(/\b\w/g, l => l.toUpperCase());
            output += `<h3>${posLabel}</h3>`;
            grouped[pos].forEach(c => {
                let partyLabel = (!c.partylist || c.partylist === "standalone") ? "Independent" : c.partylist;
                let pillClass = (!c.partylist || c.partylist === "standalone") ? "party-pill standalone" : "party-pill";
                output += `
                    <div class="candidate-item">
                        <div class="cand-info">
                            <span class="cand-name">${c.name}</span>
                            <span class="cand-pos">${posLabel}</span>
                            <span class="${pillClass}">${partyLabel}</span>
                            ${c.advocacy ? `<span class="advocacy-preview" onclick="openAdvocacyModal(${JSON.stringify(c.name)}, ${JSON.stringify(c.advocacy)})">📋 ${c.advocacy.length > 50 ? c.advocacy.substring(0,50)+'…' : c.advocacy}</span>` : '<span class="advocacy-empty">No advocacy set</span>'}
                        </div>
                        <div style="display:flex;flex-direction:column;gap:5px;flex-shrink:0;">
                            <button onclick='openEditAdvocacy(${JSON.stringify(c.id)}, ${JSON.stringify(c.name)}, ${JSON.stringify(c.advocacy || "")})' style="background:linear-gradient(135deg,#1a4aad,#5eb2f0);">Edit Advocacy</button>
                            <button onclick='deleteCandidate(${JSON.stringify(c.name)}, ${JSON.stringify(pos)})'>Delete</button>
                        </div>
                    </div>
                `;
            });
        }
    });

    document.getElementById("candidateList").innerHTML = output || "<p style='color:var(--muted);'>No candidates added yet.</p>";
}

function filterAdminList() {
    let q = (document.getElementById("adminSearch")?.value || "").toLowerCase().trim();
    if (!q) { renderAdminList(allAdminCandidates); return; }
    let filtered = allAdminCandidates.filter(c =>
        c.name.toLowerCase().includes(q) ||
        c.position.toLowerCase().includes(q) ||
        (c.partylist || "").toLowerCase().includes(q)
    );
    renderAdminList(filtered);
}


// ================= DELETE =================
function deleteCandidate(name, position) {
    if (!confirm("Delete this candidate?")) return;
    fetch("http://localhost:3000/deleteCandidate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, position })
    })
    .then(res => res.json())
    .then(data => { alert(data.message || data.error); location.reload(); });
}

function deleteAllCandidates() {
    if (!confirm("Delete ALL candidates?")) return;
    fetch("http://localhost:3000/deleteAllCandidates", { method: "POST" })
    .then(res => res.json())
    .then(data => { alert(data.message || data.error); location.reload(); });
}


// ================= RESET =================
function resetVotes() {
    let password = prompt("Enter admin password:");
    fetch("http://localhost:3000/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password })
    })
    .then(res => res.json())
    .then(data => { alert(data.message || data.error); location.reload(); });
}


// ================= ADVOCACY MODAL =================
function openAdvocacyModal(name, advocacy) {
    let modal = document.getElementById("advocacyModal");
    if (!modal) {
        modal = document.createElement("div");
        modal.id = "advocacyModal";
        modal.className = "advocacy-modal-overlay";
        modal.innerHTML = `
            <div class="advocacy-modal">
                <div class="advocacy-modal-header">
                    <h3 id="advocacyModalName"></h3>
                    <button class="advocacy-close" onclick="closeAdvocacyModal()">&#10005;</button>
                </div>
                <div class="advocacy-modal-body">
                    <div class="advocacy-label">Platform &amp; Advocacy</div>
                    <p id="advocacyModalText"></p>
                </div>
            </div>
        `;
        modal.addEventListener("click", (e) => { if (e.target === modal) closeAdvocacyModal(); });
        document.body.appendChild(modal);
    }
    document.getElementById("advocacyModalName").textContent = name;
    document.getElementById("advocacyModalText").textContent = advocacy || "No advocacy provided.";
    modal.classList.add("active");
}

function closeAdvocacyModal() {
    let modal = document.getElementById("advocacyModal");
    if (modal) modal.classList.remove("active");
}

function openEditAdvocacy(id, name, currentAdvocacy) {
    let modal = document.getElementById("editAdvocacyModal");
    if (!modal) {
        modal = document.createElement("div");
        modal.id = "editAdvocacyModal";
        modal.className = "advocacy-modal-overlay";
        modal.innerHTML = `
            <div class="advocacy-modal">
                <div class="advocacy-modal-header">
                    <h3 id="editAdvocacyName"></h3>
                    <button class="advocacy-close" onclick="closeEditAdvocacy()">&#10005;</button>
                </div>
                <div class="advocacy-modal-body">
                    <div class="advocacy-label">Edit Advocacy / Platform</div>
                    <textarea id="editAdvocacyText" class="admin-textarea" style="min-height:140px;"></textarea>
                    <input type="hidden" id="editAdvocacyId">
                    <button onclick="saveAdvocacy()" style="margin-top:10px;">Save Advocacy</button>
                </div>
            </div>
        `;
        modal.addEventListener("click", (e) => { if (e.target === modal) closeEditAdvocacy(); });
        document.body.appendChild(modal);
    }
    document.getElementById("editAdvocacyName").textContent = "Editing: " + name;
    document.getElementById("editAdvocacyText").value = currentAdvocacy;
    document.getElementById("editAdvocacyId").value = id;
    modal.classList.add("active");
}

function closeEditAdvocacy() {
    let modal = document.getElementById("editAdvocacyModal");
    if (modal) modal.classList.remove("active");
}

function saveAdvocacy() {
    let id = document.getElementById("editAdvocacyId").value;
    let advocacy = document.getElementById("editAdvocacyText").value.trim();

    fetch("http://localhost:3000/updateAdvocacy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, advocacy })
    })
    .then(res => res.json())
    .then(data => {
        alert(data.message || data.error);
        closeEditAdvocacy();
        loadAdminCandidates();
    });
}


// ================= LOGOUT =================
function logout() {
    localStorage.removeItem("userId");
    localStorage.removeItem("admin");
    window.location.href = "index.html";
}


// ================= CUSTOM POSITIONS =================
let allCustomPositions = [];

function loadCustomPositions() {
    fetch("http://localhost:3000/customPositions")
    .then(res => res.json())
    .then(data => {
        allCustomPositions = Array.isArray(data) ? data : [];
        renderCustomPositionList();
        appendCustomPositionOptions();
    });
}

// Renders the custom positions list in the admin panel
function renderCustomPositionList() {
    let container = document.getElementById("customPositionList");
    if (!container) return;

    if (!allCustomPositions.length) {
        container.innerHTML = "<p style='color:var(--muted);font-size:.85rem;margin-top:4px;'>No custom positions added yet.</p>";
        return;
    }

    container.innerHTML = "";

    allCustomPositions.forEach(function(p) {
        let row = document.createElement("div");
        row.className = "candidate-item";
        row.style.padding = "8px 12px";

        let info = document.createElement("div");
        info.className = "cand-info";
        info.style.cssText = "flex-direction:row;align-items:center;gap:8px;";
        info.innerHTML = "<span class='cand-name' style='font-size:.88rem;'>" + p.label + "</span>";

        let btn = document.createElement("button");
        btn.textContent = "Delete";
        btn.className = "btn-danger";
        btn.style.cssText = "width:auto;padding:6px 14px;font-size:.8rem;margin:0;";
        btn.addEventListener("click", function() {
            deleteCustomPosition(p.id, p.value, p.label);
        });

        row.appendChild(info);
        row.appendChild(btn);
        container.appendChild(row);
    });
}

// Appends custom positions as <option> elements to the candPosition select
function appendCustomPositionOptions() {
    let sel = document.getElementById("candPosition");
    if (!sel) return;

    // Remove any previously appended custom options to avoid duplicates
    sel.querySelectorAll("option[data-custom]").forEach(o => o.remove());

    allCustomPositions.forEach(p => {
        let opt = document.createElement("option");
        opt.value = p.value;
        opt.textContent = p.label;
        opt.setAttribute("data-custom", "true");
        sel.appendChild(opt);
    });
}

// Adds a new custom position
function addCustomPosition() {
    let label = document.getElementById("newPosLabel").value.trim();
    if (!label) { alert("Please enter a position name."); return; }

    fetch("http://localhost:3000/addCustomPosition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label })
    })
    .then(res => {
        if (!res.ok) throw new Error("Server returned " + res.status);
        return res.json();
    })
    .then(data => {
        if (data.error) { alert("Error: " + data.error); return; }
        alert("Position \"" + label + "\" added successfully!");
        document.getElementById("newPosLabel").value = "";
        loadCustomPositions();
    })
    .catch(err => {
        alert("Failed to add position. Make sure the server is running.\n\nDetails: " + err.message);
    });
}

// Deletes a custom position (and its candidates)
function deleteCustomPosition(id, value, label) {
    if (!confirm('Delete position "' + label + '"?\n\nThis will also remove all candidates assigned to this position.')) return;

    fetch("http://localhost:3000/deleteCustomPosition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, value })
    })
    .then(res => {
        if (!res.ok) throw new Error("Server returned " + res.status);
        return res.json();
    })
    .then(data => {
        if (data.error) { alert("Error: " + data.error); return; }
        loadCustomPositions();
        loadAdminCandidates();
    })
    .catch(err => {
        alert("Failed to delete position. Make sure the server is running.\n\nDetails: " + err.message);
    });
}

// Renders candidate cards for custom positions on the vote page
function renderCustomPositionGroups(candidates, searchQuery) {
    let container = document.getElementById("customPositionGroups");
    if (!container) return;

    if (!allCustomPositions.length) {
        // Try to fetch them if not loaded yet
        fetch("http://localhost:3000/customPositions")
        .then(res => res.json())
        .then(data => {
            allCustomPositions = Array.isArray(data) ? data : [];
            _buildCustomGroups(container, candidates, searchQuery);
        });
        return;
    }
    _buildCustomGroups(container, candidates, searchQuery);
}

function _buildCustomGroups(container, candidates, searchQuery) {
    container.innerHTML = "";
    let q = (searchQuery || "").toLowerCase().trim();

    allCustomPositions.forEach(pos => {
        let list = candidates.filter(c => c.position === pos.value);
        if (q) {
            list = list.filter(c =>
                c.name.toLowerCase().includes(q) ||
                (c.partylist || "").toLowerCase().includes(q) ||
                pos.label.toLowerCase().includes(q)
            );
        }

        let group = document.createElement("div");
        group.className = "position-group" + (list.length === 0 && q ? " hidden" : "");
        group.id = "group-" + pos.value;
        group.innerHTML = `<h3>${pos.label}</h3><div id="${pos.value}Box" class="cands-grid"></div>`;
        container.appendChild(group);

        let grid = group.querySelector("#" + pos.value + "Box");
        list.forEach(c => grid.appendChild(makeCandCard(c, pos.value)));
    });
}