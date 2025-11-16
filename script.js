// =========================
// script.js (giat5) - persist urutan + reliable vertical reorder + proper delete
// =========================

//const apiURL = "http://localhost/giat5/api.php";
const apiURL = `${window.location.origin}/giat5/api.php`;
const days = ["senin","selasa","rabu","kamis","jumat","sabtu","minggu"];

let currentWeek = getWeekNumber(new Date());
let currentYear = new Date().getFullYear();
let tasksData = []; // cache

function getWeekNumber(d) {
  d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(),0,1));
  return Math.ceil((((d - yearStart) / 86400000) + 1)/7);
}

function getDateOfISOWeek(week, year) {
  const simple = new Date(year, 0, 1 + (week - 1) * 7);
  const dow = simple.getDay();
  const diff = (dow <= 4) ? (1 - dow) : (8 - dow);
  simple.setDate(simple.getDate() + diff);
  return simple;
}

function formatDateShort(d) {
  const opts = { day: "2-digit", month: "short", year: "numeric" };
  return d.toLocaleDateString("id-ID", opts);
}

function updateWeekLabel() {
  const el = document.getElementById("currentWeek");
  if (el) el.textContent = `Minggu ke-${currentWeek}, ${currentYear}`;
}

async function loadTasks() {
  updateWeekLabel();
  try {
    const res = await fetch(`${apiURL}?minggu=${currentWeek}`);
    const data = await res.json();
    if (Array.isArray(data)) tasksData = data;
    else tasksData = [];
  } catch (err) {
    console.error("Gagal load:", err);
    tasksData = [];
  }
  renderTasks();
  highlightToday(); // tambahkan ini tepat setelah render selesai

}

// ADD task -> server menentukan urutan max+1
async function addTask() {
  const day = document.getElementById("daySelect").value;
  const input = document.getElementById("taskInput");
  const text = input.value.trim();
  if (!day || !text) { alert("Pilih hari dan isi aktivitas!"); return; }
  try {
    const res = await fetch(apiURL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ aktifitas: `${day}: ${text}`, status: "belum", minggu: currentWeek })
    });
    const r = await res.json();
    if (r.success) {
      input.value = "";
      await loadTasks();
    } else {
      console.error("Add failed:", r);
      alert("Gagal tambah tugas. Cek console.");
    }
  } catch (err) {
    console.error("Error add:", err);
    alert("Gagal menghubungi server.");
  }
}

// Toggle status (sudah/belum)
async function toggleTask(id, currentStatus) {
  const newStatus = currentStatus === "belum" ? "sudah" : "belum";
  try {
    await fetch(apiURL, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: newStatus })
    });
    await loadTasks();
  } catch (err) { console.error("Toggle error:", err); }
}

// DELETE dengan cek response
async function deleteTask(id) {
  if (!confirm("Yakin ingin menghapus aktivitas ini?")) return;
  try {
    const res = await fetch(`${apiURL}?id=${id}`, { method: "DELETE" });
    const r = await res.json();
    if (r.success) {
      // setelah hapus, kita perlu resequence urutan tiap hari (karena urutan gap mungkin terjadi)
      await loadTasks();
      // lalu simpan urutan ulang untuk semua hari agar konsisten
      await persistAllPositions();
    } else {
      console.error("Delete failed:", r);
      alert("Gagal menghapus: " + (r.error || "unknown"));
    }
  } catch (err) {
    console.error("Delete error:", err);
    alert("Gagal menghapus (cek koneksi).");
  }
}

// RENDER dengan header tanggal dan proper drag/drop
function renderTasks() {
  const grid = document.querySelector(".schedule-grid");
  if (!grid) return;
  grid.innerHTML = "";

  const monday = getDateOfISOWeek(currentWeek, currentYear);
  const dates = [];
  for (let i=0;i<7;i++){ const d=new Date(monday); d.setDate(monday.getDate()+i); dates.push(d); }

  // group by day, but respect `urutan` value (sort asc)
  const grouped = {};
  days.forEach(d => grouped[d]=[]);
  tasksData.forEach(t => {
    const parts = (t.aktifitas||"").split(": ");
    const day = parts.length>=2 && days.includes(parts[0].toLowerCase()) ? parts[0].toLowerCase() : "senin";
    grouped[day].push(t);
  });
  days.forEach(d=> grouped[d].sort((a,b) => (parseInt(a.urutan)||0) - (parseInt(b.urutan)||0)));

  days.forEach((day, idx) => {
    const col = document.createElement("div"); col.className="day-column"; col.dataset.day=day;
    const header = document.createElement("div"); header.className="day-header";
    header.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;">
      <span style="font-weight:bold">${day.toUpperCase()}</span>
      <small style="opacity:0.8">${formatDateShort(dates[idx])}</small>
    </div>`;
    col.appendChild(header);

    const ul = document.createElement("ul"); ul.className="task-list"; ul.dataset.day = day;
    // list-level handlers
    ul.addEventListener("dragover", (e)=>{ e.preventDefault(); });
    ul.addEventListener("drop", async (e) => {
      e.preventDefault();
      const draggedId = e.dataTransfer.getData("text/plain") || document.querySelector(".dragging")?.dataset.id;
      if (!draggedId) return;
      const draggedEl = document.querySelector(`.task-item[data-id='${draggedId}']`);
      if (!draggedEl) return;
      // append at end if dropped on list (empty area)
      if (!ul.contains(draggedEl)) ul.appendChild(draggedEl);
      // update prefix day on server (if moved across day)
      const old = tasksData.find(t => String(t.id) === String(draggedId));
      if (old) {
        const teks = old.aktifitas.replace(/^.*?:\s*/, "");
        const newAkt = `${day}: ${teks}`;
        await fetch(apiURL, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: draggedId, aktifitas: newAkt })
        });
      }
      // now resequence positions for this day (and also for source day)
      await persistPositionsForDay(day);
      await persistAllPositions(); // ensure all days persisted
      setTimeout(loadTasks, 120);
    });

    grouped[day].forEach(task => {
      const li = createTaskItemElement(task, day);
      ul.appendChild(li);
    });

    col.appendChild(ul);
    grid.appendChild(col);
  });
}

// create li with robust drag/drop hooks
function createTaskItemElement(task, day) {
  const li = document.createElement("li");
  li.className = `task-item ${task.status === "sudah" ? "completed" : ""}`;
  li.draggable = true;
  li.dataset.id = task.id;
  li.dataset.day = day;

  const cb = document.createElement("input");
  cb.type = "checkbox"; cb.className="toggle-checkbox";
  cb.checked = task.status === "sudah";
  cb.addEventListener("click", (e)=>{ e.stopPropagation(); toggleTask(task.id, task.status); });

  const span = document.createElement("span");
  span.textContent = (task.aktifitas||"").replace(/^.*?:\s*/, "");
  span.title = "Double click untuk edit";
  span.addEventListener("dblclick", (e) => { e.stopPropagation(); startEditingItem(span, task); });

  const del = document.createElement("button");
  del.className="delete-btn"; del.textContent="×"; del.title="Hapus";
  del.addEventListener("click", (e)=>{ e.stopPropagation(); deleteTask(task.id); });

  // dragstart
  li.addEventListener("dragstart", (e) => {
    li.classList.add("dragging");
    try { e.dataTransfer.setData("text/plain", task.id); } catch (err) {}
    e.dataTransfer.effectAllowed = "move";
  });
  li.addEventListener("dragend", (e) => {
    li.classList.remove("dragging");
    // cleanup any visual borders
    document.querySelectorAll('.task-item').forEach(x=>{ x.style['border-top']=""; x.style['border-bottom']=""; });
  });

  // handle vertical insertion hints & drop onto an item
  li.addEventListener("dragover", (e) => {
    e.preventDefault();
    const dragging = document.querySelector(".dragging");
    if (!dragging || dragging === li) return;
    const rect = li.getBoundingClientRect();
    const offset = e.clientY - rect.top;
    if (offset > rect.height/2) {
      li.style['border-bottom'] = "2px solid #3498db";
      li.style['border-top'] = "";
    } else {
      li.style['border-top'] = "2px solid #3498db";
      li.style['border-bottom'] = "";
    }
  });

  li.addEventListener("dragleave", ()=>{ li.style['border-top']=""; li.style['border-bottom']=""; });

  li.addEventListener("drop", async (e) => {
    e.preventDefault();
    const draggedId = e.dataTransfer.getData("text/plain") || document.querySelector(".dragging")?.dataset.id;
    if (!draggedId) return;
    const draggedEl = document.querySelector(`.task-item[data-id='${draggedId}']`);
    if (!draggedEl || draggedEl === li) return;

    const rect = li.getBoundingClientRect();
    const offset = e.clientY - rect.top;
    if (offset > rect.height/2) li.parentNode.insertBefore(draggedEl, li.nextSibling);
    else li.parentNode.insertBefore(draggedEl, li);

    // If moved to different day, update prefix on server
    const targetDay = li.parentNode.dataset.day;
    const found = tasksData.find(t => String(t.id) === String(draggedId));
    if (found) {
      const teks = found.aktifitas.replace(/^.*?:\s*/, "");
      const newAkt = `${targetDay}: ${teks}`;
      await fetch(apiURL, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: draggedId, aktifitas: newAkt })
      });
    }

    // After DOM change, persist order for that list (and source list too)
    await persistPositionsForDay(li.parentNode.dataset.day);
    await persistAllPositions(); // safe-guard: persist all days
    setTimeout(loadTasks, 120);
  });

  li.appendChild(cb);
  li.appendChild(span);
  li.appendChild(del);
  return li;
}

// Persist positions for single day - compute sequence from DOM and send positions
async function persistPositionsForDay(day) {
  const ul = document.querySelector(`.task-list[data-day='${day}']`);
  if (!ul) return;
  const items = [...ul.querySelectorAll(".task-item")];
  const positions = items.map((el, idx) => ({ id: parseInt(el.dataset.id), urutan: idx + 1 }));
  if (positions.length === 0) return;
  try {
    const res = await fetch(apiURL, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ positions })
    });
    const r = await res.json();
    if (!r.success) console.error("Persist positions failed:", r);
  } catch (err) { console.error("PersistPositions error:", err); }
}

// Persist positions for all days (iterate each day)
async function persistAllPositions() {
  for (const day of days) {
    await persistPositionsForDay(day);
  }
}

// Inline edit (ke server)
async function startEditingItem(spanEl, taskObj) {
  if (!spanEl || !taskObj) return;
  const orig = spanEl.textContent;
  const input = document.createElement("input");
  input.type = "text"; input.value = orig; input.className = "edit-input";
  spanEl.replaceWith(input); input.focus(); input.select();
  async function save() {
    const newText = input.value.trim();
    if (newText === orig) { input.replaceWith(spanEl); spanEl.textContent = orig; return; }
    let dayPrefix = taskObj.aktifitas.split(": ")[0];
    if (!days.includes(dayPrefix)) dayPrefix = "senin";
    const fullAkt = `${dayPrefix}: ${newText}`;
    try {
      const res = await fetch(apiURL, { method: "PUT", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ id: taskObj.id, aktifitas: fullAkt }) });
      const r = await res.json();
      if (r.success) await loadTasks(); else { alert("Gagal update: "+(r.error||"")); input.replaceWith(spanEl); }
    } catch (err) { console.error("Edit save error:", err); alert("Gagal menyimpan"); input.replaceWith(spanEl); }
  }
  input.addEventListener("keydown", (e)=>{ if (e.key==="Enter") save(); else if (e.key==="Escape") { input.replaceWith(spanEl); spanEl.textContent = orig; }});
  input.addEventListener("blur", save);
}

// Week navigation
function changeWeek(direction) {
  currentWeek += direction;
  if (currentWeek < 1) { currentYear -= 1; currentWeek = 52; }
  else if (currentWeek > 52) { currentYear += 1; currentWeek = 1; }
  loadTasks();
  renderWeek(); // (atau fungsi sejenis untuk membuat tampilan minggu)
  
}

// === PENANDA HARI AKTIF OTOMATIS ===
function highlightToday() {
    const dayColumns = document.querySelectorAll(".day-column");
    dayColumns.forEach(col => col.classList.remove("today")); // hapus tanda lama

    const now = new Date();
    const todayIndex = (now.getDay() + 6) % 7; // ubah Minggu=0 jadi 6, Senin=0

    if (dayColumns[todayIndex]) {
        dayColumns[todayIndex].classList.add("today");
    }
}


// init
window.addEventListener("load", loadTasks);
window.addTask = addTask;
window.changeWeek = changeWeek;
window.deleteTask = deleteTask;
window.toggleTask = toggleTask;
