// app.js — complete for the Music App (Deezer JSONP)
// === Helpers ===
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...(r || document).querySelectorAll(s)];
const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

// Simple JSONP helper for Deezer (avoids CORS)
function jsonp(url, timeout = 15000) {
  return new Promise((resolve, reject) => {
    const cb = `cb_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement("script");
    let timer;
    window[cb] = (data) => {
      clearTimeout(timer);
      cleanup();
      resolve(data);
    };
    script.onerror = () => {
      clearTimeout(timer);
      cleanup();
      reject(new Error("Network error"));
    };
    function cleanup() {
      try { delete window[cb]; } catch {}
      if (script.parentNode) script.parentNode.removeChild(script);
    }
    script.src = `${url}${url.includes("?") ? "&" : "?"}output=jsonp&callback=${cb}`;
    document.head.appendChild(script);
    timer = setTimeout(() => {
      if (window[cb]) {
        cleanup();
        reject(new Error("Timeout"));
      }
    }, timeout);
  });
}

// === State ===
const PAGE_SIZE = 12;
let query = "";
let page = 0; // zero-based
let lastTotal = 0;
let results = [];
let favorites = JSON.parse(localStorage.getItem("dz.favs.v1") || "[]");

// === Elements ===
const grid = $("#grid");
const favGrid = $("#favGrid");
const favEmpty = $("#favEmpty");
const loading = $("#loading");
const empty = $("#empty");
const errorEl = $("#error");
const prevBtn = $("#prev");
const nextBtn = $("#next");
const pageInfo = $("#pageInfo");
const audio = $("#audio");
const playPause = $("#playPause");
const seek = $("#seek");
const time = $("#time");
const nowTitle = $("#nowTitle");
const nowArtist = $("#nowArtist");
const nowCover = $("#nowCover");
const clearFavs = $("#clearFavs");

// === Tabs (if present) ===
$$(".tab").forEach((t) =>
  t.addEventListener("click", () => {
    $$(".tab").forEach((b) => b.classList.remove("active"));
    t.classList.add("active");
    const tab = t.dataset.tab;
    const searchView = document.querySelector('[data-view="search"]');
    const favView = document.querySelector('[data-view="favorites"]');
    if (tab === "search") {
      if (searchView) searchView.hidden = false;
      if (favView) favView.hidden = true;
    } else {
      if (searchView) searchView.hidden = true;
      if (favView) favView.hidden = false;
      renderFavorites();
    }
  })
);

// === Search form ===
const searchForm = $("#searchForm");
if (searchForm) {
  searchForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = $("#query")?.value || "";
    query = q.trim();
    page = 0;
    if (!query) return;
    await fetchPage();
  });
}

// === Fetching / paging ===
async function fetchPage() {
  try {
    setLoading(true);
    const index = page * PAGE_SIZE;
    const url = `https://api.deezer.com/search?strict=on&q=${encodeURIComponent(
      query
    )}&index=${index}&limit=${PAGE_SIZE}`;
    const data = await jsonp(url);
    results = data?.data || [];
    lastTotal = data?.total || 0;
    renderResults();
    updatePager();
  } catch (err) {
    console.error(err);
    showError(true);
  } finally {
    setLoading(false);
  }
}

function setLoading(val) {
  if (loading) loading.classList.toggle("hidden", !val);
  if (errorEl) errorEl.classList.add("hidden");
  if (empty) empty.classList.add("hidden");
}
function showError(val) {
  if (errorEl) errorEl.classList.toggle("hidden", !val);
}
function updatePager() {
  const hasPrev = page > 0;
  const hasNext = (page + 1) * PAGE_SIZE < lastTotal;
  if (prevBtn) prevBtn.disabled = !hasPrev;
  if (nextBtn) nextBtn.disabled = !hasNext;
  if (pageInfo)
    pageInfo.textContent = `Page ${page + 1}${lastTotal ? ` • ${lastTotal.toLocaleString()} results` : ""}`;
}
if (prevBtn)
  prevBtn.addEventListener("click", () => {
    if (page > 0) {
      page--;
      fetchPage();
    }
  });
if (nextBtn)
  nextBtn.addEventListener("click", () => {
    if ((page + 1) * PAGE_SIZE < lastTotal) {
      page++;
      fetchPage();
    }
  });

// === Rendering search cards ===
function renderResults() {
  if (!grid) return;
  grid.innerHTML = "";
  if (!results || results.length === 0) {
    if (empty) empty.classList.remove("hidden");
    return;
  }
  results.forEach((track) => {
    const li = $("#cardTemplate").content.firstElementChild.cloneNode(true);
    // store id on LI so we can find it later
    li.dataset.id = track.id;
    const img = li.querySelector(".cover");
    const playBtn = li.querySelector(".play");
    const favBtn = li.querySelector(".fav");
    const ext = li.querySelector(".ext");

    if (img) {
      img.src = track.album?.cover_medium || track.album?.cover || "";
      img.alt = `Cover of ${track.album?.title || "album"}`;
      img.addEventListener("click", () => play(track));
    }
    const titleEl = li.querySelector(".track");
    const artistEl = li.querySelector(".artist");
    if (titleEl) titleEl.textContent = track.title || "";
    if (artistEl) artistEl.textContent = track.artist?.name || "";

    if (ext) {
      ext.href = track.link || "#";
      ext.title = "Open in Deezer";
    }

    if (playBtn) {
      playBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        play(track);
      });
    }

    if (favBtn) {
      // mark active if already favorited
      favBtn.classList.toggle("active", favorites.some((f) => String(f.id) === String(track.id)));
      favBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleFavorite(track);
        // toggle visual quickly
        favBtn.classList.toggle("active");
      });
    }

    // cache track for quick access by id (helps when favorites render)
    // but keep results array as ground truth for current view
    grid.appendChild(li);
  });

  // update play icons according to current playback
  refreshPlayIcons();
}

// === Favorites ===
function toggleFavorite(track) {
  const idx = favorites.findIndex((f) => String(f.id) === String(track.id));
  if (idx > -1) {
    favorites.splice(idx, 1);
  } else {
    favorites.unshift({
      id: track.id,
      title: track.title,
      artist: track.artist?.name || "",
      album: track.album?.title || "",
      cover: track.album?.cover_medium || track.album?.cover || "",
      preview: track.preview,
      link: track.link,
    });
  }
  localStorage.setItem("dz.favs.v1", JSON.stringify(favorites));
  renderFavorites();
  // also update the results list buttons/visuals
  updateFavButtons();
}

function updateFavButtons() {
  // update all fav buttons in results area
  $$(".card, li").forEach((li) => {
    const id = li.dataset?.id;
    if (!id) return;
    const favBtn = li.querySelector?.(".fav");
    if (!favBtn) return;
    favBtn.classList.toggle("active", favorites.some((f) => String(f.id) === String(id)));
  });
}

function renderFavorites() {
  if (!favGrid) return;
  favGrid.innerHTML = "";
  if (!favorites || favorites.length === 0) {
    if (favEmpty) favEmpty.style.display = "block";
    return;
  }
  if (favEmpty) favEmpty.style.display = "none";

  favorites.forEach((t) => {
    const li = $("#cardTemplate").content.firstElementChild.cloneNode(true);
    li.dataset.id = t.id;
    const img = li.querySelector(".cover");
    const playBtn = li.querySelector(".play");
    const favBtn = li.querySelector(".fav");
    const ext = li.querySelector(".ext");
    const titleEl = li.querySelector(".track");
    const artistEl = li.querySelector(".artist");

    if (img) img.src = t.cover || "";
    if (titleEl) titleEl.textContent = t.title || "";
    if (artistEl) artistEl.textContent = t.artist || "";
    if (ext) {
      ext.href = t.link || "#";
      ext.title = "Open in Deezer";
    }
    if (playBtn) playBtn.addEventListener("click", (e) => { e.stopPropagation(); play(t); });
    if (img) img.addEventListener("click", () => play(t));
    if (favBtn) {
      favBtn.classList.add("active");
      favBtn.addEventListener("click", (e) => { e.stopPropagation(); toggleFavorite(t); });
    }
    favGrid.appendChild(li);
  });

  refreshPlayIcons();
}

// clear favorites button
if (clearFavs) {
  clearFavs.addEventListener("click", () => {
    if (confirm("Clear all favorites?")) {
      favorites = [];
      localStorage.setItem("dz.favs.v1", JSON.stringify(favorites));
      renderFavorites();
      updateFavButtons();
    }
  });
}

// === Player logic ===
let current = null; // object representing current track (from results or favorites)

function play(track) {
  if (!track || !track.preview) {
    alert("No preview available for this track.");
    return;
  }
  // toggle pause/play if same track
  if (current && String(current.id) === String(track.id)) {
    if (!audio.paused) {
      audio.pause();
    } else {
      audio.play().catch(() => {});
    }
    return;
  }
  current = track;
  audio.src = track.preview;
  audio.currentTime = 0;
  audio.play().catch(() => {});
  if (nowTitle) nowTitle.textContent = track.title || "—";
  if (nowArtist) nowArtist.textContent = track.artist?.name || track.artist || "—";
  if (nowCover) nowCover.src = (track.album?.cover_medium || track.cover || track.cover_big) || "";
  if (seek) {
    seek.max = 30;
    seek.value = 0;
  }
  refreshPlayIcons();
  updatePlayButton();
}

function updatePlayButton() {
  if (playPause) playPause.textContent = audio.paused ? "Play" : "Pause";
  refreshPlayIcons();
}

function refreshPlayIcons() {
  // set all result/favorite play buttons default, then mark the playing one
  $$(".play").forEach((btn) => (btn.textContent = "▶"));
  if (!current) return;
  // find list item with data-id == current.id
  const active = document.querySelector(`[data-id='${CSS.escape(String(current.id))}']`);
  if (active) {
    const playBtn = active.querySelector(".play");
    if (playBtn) playBtn.textContent = "⏸";
  }
}

// play/pause toggle button
if (playPause) {
  playPause.addEventListener("click", () => {
    if (!audio.src) return;
    if (audio.paused) audio.play();
    else audio.pause();
  });
}

// audio events: update UI
if (audio) {
  audio.addEventListener("play", updatePlayButton);
  audio.addEventListener("pause", updatePlayButton);
  audio.addEventListener("timeupdate", () => {
    if (seek) seek.value = audio.currentTime.toFixed(1);
    if (time) time.textContent = `${fmt(audio.currentTime)} / 0:30`;
  });
  audio.addEventListener("ended", () => {
    // stop and reset
    if (seek) seek.value = 0;
    current = null;
    updatePlayButton();
    if (nowTitle) nowTitle.textContent = "—";
    if (nowArtist) nowArtist.textContent = "—";
    if (nowCover) nowCover.src = "";
    refreshPlayIcons();
  });
}

if (seek) {
  seek.addEventListener("input", () => {
    if (audio.src) audio.currentTime = Number(seek.value);
  });
}

// small helper to show trending on load
async function loadTrending() {
  try {
    setLoading(true);
    const url = `https://api.deezer.com/chart/0/tracks?limit=${PAGE_SIZE}`;
    const data = await jsonp(url);
    results = data?.data || [];
    lastTotal = data?.total || results.length;
    renderResults();
    updatePager();
  } catch (err) {
    console.error(err);
    // non-critical: show empty state instead
  } finally {
    setLoading(false);
  }
}

// initialize UI
renderFavorites();
loadTrending();
