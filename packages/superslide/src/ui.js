/**
 * Presenter Chrome UI (only shown on demand over #ui):
 * - Keyboard shortcuts (arrows/space/enter, F fullscreen, A auto, M mute, N notes, P popup notes, O overview, ? help, . black)
 * - Inline speaker notes + second-window presenter notes with live clock
 * - Slide overview grid (uses thumb-<id>.jpg)
 * - URL hash deep-link sync (#sceneId-beatNum)
 * - Idle cursor auto-hide
 */

export function attachPresenterUI(deck, scenes) {
  const root = document.getElementById("ui");
  if (!root) return;

  const makeEl = (className, html = "") => {
    const el = document.createElement("div");
    el.className = className;
    el.innerHTML = html;
    return el;
  };

  let notesPanel = null;
  let overviewPanel = null;
  let helpPanel = null;
  let startedAt = 0;
  let notesWin = null;

  const formatTimer = () => {
    if (!startedAt) return "0:00";
    const sec = Math.floor((performance.now() - startedAt) / 1000);
    return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
  };

  const toast = (msg) => {
    const el = makeEl("toast", msg);
    root.append(el);
    setTimeout(() => (el.style.opacity = "0"), 1300);
    setTimeout(() => el.remove(), 1800);
  };

  function refreshNotes() {
    const info = deck.info();
    const def = scenes[info.index];
    const meta = `${formatTimer()}<br>${info.index + 1} / ${scenes.length} · ${info.beat + 1} / ${def.beats.length}`;
    if (notesPanel) {
      notesPanel.querySelector("p").textContent = info.notes;
      notesPanel.querySelector(".meta").innerHTML = meta;
    }
    if (notesWin && !notesWin.closed) {
      const doc = notesWin.document;
      doc.getElementById("n").textContent = info.notes;
      doc.getElementById("m").innerHTML = meta;
      doc.getElementById("s").textContent = def.title;
    }
  }

  function syncHash() {
    const info = deck.info();
    try {
      history.replaceState(
        null,
        "",
        "#" + info.scene + (info.beat ? "-" + (info.beat + 1) : "")
      );
    } catch {}
  }

  deck.on("move", () => {
    if (!startedAt) startedAt = performance.now();
    refreshNotes();
    syncHash();
  });
  setInterval(refreshNotes, 1000);

  const toggleNotes = () => {
    if (notesPanel) {
      notesPanel.remove();
      notesPanel = null;
    } else {
      notesPanel = makeEl("notes", '<p></p><div class="meta"></div>');
      root.append(notesPanel);
      refreshNotes();
    }
  };

  const toggleOverview = () => {
    if (overviewPanel) {
      overviewPanel.remove();
      overviewPanel = null;
      return;
    }
    overviewPanel = makeEl("over");
    scenes.forEach((sc, idx) => {
      const btn = document.createElement("button");
      btn.innerHTML = `<div class="th"></div><span>${idx + 1}. ${sc.title}</span>`;
      const th = btn.querySelector(".th");
      const thumbUrl = deck.ctx.asset("thumb-" + sc.id + ".jpg");
      th.style.backgroundImage = `url(${thumbUrl})`;
      btn.setAttribute("aria-current", String(deck.info().index === idx));
      btn.onclick = () => {
        toggleOverview();
        deck.jump(sc.id);
      };
      overviewPanel.append(btn);
    });
    root.append(overviewPanel);
    overviewPanel.querySelector("[aria-current=true]")?.focus();
  };

  const toggleHelp = () => {
    if (helpPanel) {
      helpPanel.remove();
      helpPanel = null;
      return;
    }
    const items = [
      ["Next", "→ / Space / Click"],
      ["Back", "← / Right-click"],
      ["Full screen", "F"],
      ["Auto play", "A"],
      ["Sound on/off", "M"],
      ["Speaker notes", "N"],
      ["Notes window", "P"],
      ["All slides", "O"],
      ["Black screen", "."],
    ];
    helpPanel = makeEl(
      "help",
      items.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join("")
    );
    root.append(helpPanel);
  };

  const openNotesWindow = () => {
    try {
      notesWin = open("", "superslide-notes", "width=900,height=600");
      if (!notesWin) throw new Error("blocked");
      notesWin.document.title = "Speaker notes";
      notesWin.document.body.innerHTML =
        '<style>body{margin:0;background:#101218;color:#f2f4f8;font:28px/1.45 system-ui;padding:40px;display:grid;gap:24px}#n{white-space:pre-line}#m,#s{color:#a4abb8;font-size:20px;font-variant-numeric:tabular-nums}</style><div id="s"></div><div id="n"></div><div id="m"></div>';
      notesWin.document.onkeydown = onKeyDown;
      refreshNotes();
    } catch {
      if (!notesPanel) toggleNotes();
    }
  };

  function onKeyDown(ev) {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const k = ev.key;
    deck.audio.unlock();
    if (overviewPanel && k !== "Escape" && k !== "o" && k !== "O") return;

    if (["ArrowRight", "ArrowDown", " ", "PageDown", "Enter"].includes(k)) {
      ev.preventDefault();
      if (!ev.repeat) deck.advance();
    } else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(k)) {
      ev.preventDefault();
      if (!ev.repeat) deck.back();
    } else if (k === "Home") {
      deck.jump(0);
    } else if (k === "End") {
      deck.jump(scenes.length - 1);
    } else if (k === "f" || k === "F") {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    } else if (k === "a" || k === "A") {
      deck.setAuto(!deck.auto);
      toast(deck.auto ? "Auto play" : "Manual");
    } else if (k === "m" || k === "M") {
      deck.mute();
      toast(deck.muted ? "Sound off" : "Sound on");
    } else if (k === "n" || k === "N") {
      toggleNotes();
    } else if (k === "p" || k === "P") {
      openNotesWindow();
    } else if (k === "o" || k === "O") {
      toggleOverview();
    } else if (k === "?" || k === "h" || k === "H") {
      toggleHelp();
    } else if (k === "." || k === "b" || k === "B") {
      deck.toggleBlack();
    } else if (k === "Escape") {
      if (overviewPanel) toggleOverview();
      if (helpPanel) toggleHelp();
    }
  }

  addEventListener("keydown", onKeyDown);

  let idleTimer;
  const resetIdle = () => {
    document.body.classList.remove("idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => document.body.classList.add("idle"), 2200);
  };
  addEventListener("pointermove", resetIdle);
  resetIdle();

  addEventListener("hashchange", () => {
    const m = /^#([a-zA-Z0-9_-]+)(?:-(\d+))?$/.exec(location.hash);
    if (m) {
      const info = deck.info();
      const targetBeat = m[2] ? +m[2] - 1 : 0;
      if (m[1] !== info.scene || targetBeat !== info.beat) {
        deck.jump(m[1], targetBeat);
      }
    }
  });
}
