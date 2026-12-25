import { Schema, type Node } from "prosemirror-model";
import { EditorState, Selection, type Command } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { baseKeymap, toggleMark } from "prosemirror-commands";
import { keymap } from "prosemirror-keymap";
import { history, undo, redo } from "prosemirror-history";
import "prosemirror-view/style/prosemirror.css";
import { send } from "../lib/client";
import { counts, MAX_TITLE, MAX_WORDS, MAX_PARAGRAPHS, paragraphText, storyError, type Run, type Story } from "../lib/story";

const schema = new Schema({
  nodes: {
    doc: { content: "paragraph+" },
    paragraph: { content: "text*", parseDOM: [{ tag: "p" }, { tag: "div" }], toDOM: () => ["p", 0] },
    text: { inline: true },
  },
  marks: {
    bold: { parseDOM: [{ tag: "strong" }, { tag: "b" }], toDOM: () => ["strong", 0] },
    italic: { parseDOM: [{ tag: "em" }, { tag: "i" }], toDOM: () => ["em", 0] },
    underline: { parseDOM: [{ tag: "u" }], toDOM: () => ["u", 0] },
  },
});

const commands: Record<string, Command> = {
  undo, redo,
  bold: toggleMark(schema.marks.bold),
  italic: toggleMark(schema.marks.italic),
  underline: toggleMark(schema.marks.underline),
};

function paragraphs(doc: Node) {
  const lines: Run[][] = [];
  doc.forEach(paragraph => {
    const line: Run[] = [];
    paragraph.forEach(node => {
      const run: Run = { text: node.text! };
      for (const mark of node.marks) {
        if (mark.type === schema.marks.bold) run.bold = true;
        if (mark.type === schema.marks.italic) run.italic = true;
        if (mark.type === schema.marks.underline) run.underline = true;
      }
      line.push(run);
    });
    if (paragraphText(line)) lines.push(line);
  });
  return lines;
}

export function startEditor(root: HTMLElement, pendingText: string, focusBody: boolean) {
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const title = get<HTMLTextAreaElement>("#title");
  const saved = get("#saved");
  const error = get("#invalid");
  const preview = get<HTMLButtonElement>("#preview");
  const publish = get<HTMLButtonElement>("#publish");
  const submission = get<HTMLDialogElement>("#submission");
  const sending = get("#sending");
  const access = root.querySelector<HTMLDialogElement>("#access");
  const cancel = get<HTMLButtonElement>("#cancel");
  const confirm = get<HTMLButtonElement>("#confirm");
  const tools = root.querySelectorAll<HTMLButtonElement>("[data-command]");
  const author = root.dataset.author;
  const name = root.dataset.name;
  let previewing = false;
  let id = crypto.randomUUID();
  let doc: Node | undefined;
  const draftKey = () => "novelled-draft:" + (author || "guest");
  saved.textContent = "Draf baru";
  try {
    const own = sessionStorage.getItem(draftKey());
    const guest = sessionStorage.getItem("novelled-draft:guest");
    const draft = root.dataset.auth === "ready" && guest ? guest : own ?? guest;
    if (draft) {
      const state = JSON.parse(draft);
      doc = schema.nodeFromJSON(state.doc);
      doc.check();
      title.value = state.title;
      id = state.id;
      if (author && draft === guest) {
        sessionStorage.setItem(draftKey(), draft);
        sessionStorage.removeItem("novelled-draft:guest");
      }
      saved.textContent = "Draf dipulihkan dari tab ini";
    }
  } catch {
    doc = undefined;
    saved.textContent = "Draf tidak bisa dimuat di tab ini";
  }

  if (pendingText && !doc) {
    doc = schema.node("doc", null, pendingText.split(/\r?\n/).map(text =>
      schema.node("paragraph", null, text ? schema.text(text) : undefined)));
  }
  const view = new EditorView(get("#text"), {
    state: EditorState.create({
      doc, schema,
      plugins: [
        history(),
        keymap({ "Mod-z": undo, "Mod-Shift-z": redo, "Mod-y": redo,
          "Mod-b": commands.bold, "Mod-i": commands.italic, "Mod-u": commands.underline }),
        keymap(baseKeymap),
      ],
    }),
    editable: () => !previewing,
    attributes: (state): Record<string, string> => previewing ? { id: "story" } : {
      id: "story", role: "textbox", "aria-multiline": "true", "aria-labelledby": "body-label",
      "aria-describedby": "limits", "data-empty": String(!state.doc.textContent),
    },
    dispatchTransaction(transaction) {
      const next = view.state.apply(transaction);
      view.updateState(next);
      updateTools(next);
      if (transaction.docChanged) changed();
    },
  });

  function updateTools(state: EditorState) {
    const { from, to, empty, $from } = state.selection;
    for (const tool of tools) {
      const action = tool.dataset.command!;
      const mark = schema.marks[action as keyof typeof schema.marks];
      if (!mark) {
        tool.disabled = !commands[action](state);
      } else {
        const active = empty ? !!mark.isInSet(state.storedMarks || $from.marks()) : state.doc.rangeHasMark(from, to, mark);
        tool.setAttribute("aria-pressed", String(active));
      }
    }
  }

  for (const tool of tools) {
    tool.onmousedown = event => event.preventDefault();
    tool.onclick = () => {
      commands[tool.dataset.command!](view.state, view.dispatch, view);
      view.focus();
    };
  }
  get("#body-label").onclick = () => view.focus();

  const content = (): Story => ({ title: title.value.trim(), paragraphs: paragraphs(view.state.doc) });
  function updateCount() {
    const n = counts(paragraphs(view.state.doc));
    const left = MAX_WORDS - n.words;
    get("#length").textContent = `${title.value.length} / ${MAX_TITLE}`;
    get("#word-count").textContent = `${n.words} / ${MAX_WORDS} kata`;
    get("#paragraph-count").textContent = `${n.paragraphs} paragraf`;
    get("#preview-count").textContent = `${n.words} kata`;
    get<HTMLProgressElement>("#progress").value = n.words;
    get("#remaining").textContent = left < 0 ? `Kelebihan ${-left} kata` : `${left} kata tersisa`;
    get("#remaining").classList.toggle("error", left < 0);
    get("#word-count").classList.toggle("error", left < 0);
    get("#paragraph-count").classList.toggle("error", n.paragraphs > MAX_PARAGRAPHS);
  }

  let saving: number | undefined;
  function save(): boolean {
    clearTimeout(saving);
    saving = undefined;
    try {
      if (view.state.doc.textContent || title.value) {
        sessionStorage.setItem(draftKey(), JSON.stringify({ id, title: title.value, doc: view.state.doc.toJSON() }));
        saved.textContent = "Draf tersimpan di tab ini";
      } else {
        sessionStorage.removeItem(draftKey());
        saved.textContent = "Draf baru";
      }
      return true;
    } catch {
      saved.textContent = "Draf belum tersimpan. Salin tulisan sebelum menutup tab.";
      return false;
    }
  }
  function changed() {
    error.textContent = "";
    updateCount();
    if (!saving) saved.textContent = "Menyimpan draf…";
    clearTimeout(saving);
    saving = window.setTimeout(save, 250);
  }
  window.addEventListener("pagehide", () => { if (saving) save(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden && saving) save(); });
  function resizeTitle() {
    title.style.height = "auto";
    title.style.height = title.scrollHeight + "px";
  }
  title.oninput = () => {
    title.value = title.value.replace(/[\r\n]+/g, " ");
    resizeTitle();
    changed();
  };
  title.onkeydown = event => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      view.focus();
    }
  };
  new ResizeObserver(resizeTitle).observe(get(".writing-area .row"));
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && previewing && !root.querySelector("dialog[open]")) preview.click();
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      save();
    }
  });
  preview.onclick = () => {
    previewing = root.classList.toggle("previewing");
    title.readOnly = previewing;
    title.placeholder = previewing ? "Tanpa judul" : "Judul kisah Anda";
    get(".byline").hidden = !previewing;
    get("#author").textContent = name ? `Oleh ${name}` : "Pratinjau pembaca";
    view.setProps({ editable: () => !previewing });
    preview.textContent = previewing ? "Lanjut menulis" : "Pratinjau";
    preview.setAttribute("aria-pressed", String(previewing));
    resizeTitle();
  };
  function publishStory() {
    if (publish.disabled) return;
    const message = storyError(content());
    error.textContent = message ?? "";
    if (message) {
      if (previewing) preview.click();
      if (!title.value.trim()) title.focus();
      else view.focus();
      error.scrollIntoView({ block: "nearest" });
      return;
    }
    if (!author && access) {
      save();
      access.showModal();
      return;
    }
    get("#username").textContent = name!;
    sending.textContent = "";
    get("#submission .error").textContent = "";
    submission.showModal();
  }
  publish.onclick = publishStory;
  if (access) {
    get("#close-access").onclick = () => access.close();
    get("#google-login").onclick = event => {
      if (save()) return;
      event.preventDefault();
      access.close();
      error.textContent = "Draf belum tersimpan. Salin naskah Anda sebelum masuk melalui profil.";
    };
  }
  submission.oncancel = event => { if (confirm.disabled) event.preventDefault(); };
  cancel.onclick = () => submission.close();
  confirm.onclick = async () => {
    if (saving) save();
    confirm.disabled = cancel.disabled = true;
    get("#submission .error").textContent = "";
    confirm.textContent = "Mengirim…";
    sending.textContent = "Gemini sedang memilih topik dan merangkum kisah Anda.";
    const waiting = window.setTimeout(() => {
      sending.textContent = "Gemini masih memproses kisah Anda. Proses ini bisa memakan waktu hingga dua menit. Biarkan tab ini terbuka.";
    }, 10000);
    try {
      await send("/api/stories", { id, author, story: content() }, 150000);
      try { sessionStorage.removeItem(draftKey()); } catch {}
      location.replace("/profile?sent=" + id);
    } catch (reason) {
      sending.textContent = "";
      get("#submission .error").textContent = (reason as Error).message;
      confirm.disabled = cancel.disabled = false;
      confirm.textContent = "Kirim sekarang";
    } finally {
      clearTimeout(waiting);
    }
  };
  updateTools(view.state);
  updateCount();
  resizeTitle();
  preview.disabled = false;
  if (pendingText || (title.value && !doc)) save();
  if (focusBody) {
    view.focus();
    view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)));
  }
  if (root.dataset.auth) {
    window.history.replaceState(null, "", "/editor");
    if (author && root.dataset.auth === "ready" && !storyError(content())) publishStory();
    else if (access) access.showModal();
  }
}
