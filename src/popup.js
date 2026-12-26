import { unlock, MemoryBox } from "./vault.js";
import { readSource, FileProblem, columns, headerGuess } from "./source.js";
import { formatForSite } from "./format.js";
import { interact } from "./target.js";

const $ = (id) => document.getElementById(id);
const key = "form-helper.profiles.v1";
const options = (select, names) => select.replaceChildren(...names.map((n, i) => new Option(n, i)));
const empty = () => ({ name: "", origin: "", opener: null, maps: [] });
class Feedback extends Error {}
function requireThat(ok, message) {
  if (!ok) throw new Feedback(message);
}
function status(text = "", error = false) {
  $("status").textContent = text;
  $("status").hidden = !text;
  $("status").className = "notice" + (error ? " warning" : "");
}
async function active() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  requireThat(tab?.url, "Clique no ícone da extensão na aba do cadastro.");
  const u = new URL(tab.url);
  requireThat(
    u.protocol === "https:" ||
      (u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname)),
    "Use um site HTTPS.",
  );
  return { id: tab.id, origin: u.origin };
}
let revision = 0,
  timeout;
function postpone() {
  clearTimeout(timeout);
  timeout = setTimeout(lock, 600000);
}
function lock() {
  revision++;
  window.dispatchEvent(new Event("lock"));
  postpone();
}
for (const event of ["pointerdown", "keydown", "change", "wheel"])
  window.addEventListener(event, postpone);
window.addEventListener("pagehide", lock);
$("end").onclick = lock;
postpone();
{
  let vault,
    draft = empty(),
    working = false,
    snapshot;
  const current = () => revision,
    isCurrent = (id) => id === revision;
  function run(fn) {
    return async () => {
      if (working) return;
      const id = current();
      const check = () => requireThat(isCurrent(id), "Painel bloqueado.");
      working = true;
      $("editor").inert = $("vault").inert = true;
      status();
      try {
        await fn(check);
      } catch (err) {
        if (isCurrent(id))
          status(
            err instanceof Feedback
              ? err.message
              : "Não foi possível concluir. Confira o arquivo, o site e a permissão da aba.",
            true,
          );
      } finally {
        if (id === current()) {
          working = false;
          $("editor").inert = $("vault").inert = false;
        }
      }
    };
  }
  function bind(id, fn, event = "onclick") {
    $(id)[event] = run(fn);
  }
  function refreshVault(index = 0) {
    const stored = !!localStorage.getItem(key);
    $("vault").hidden = !!vault;
    $("profiles").hidden = !vault;
    $("hint").textContent = stored
      ? "Use sua senha para acessar os perfis salvos neste navegador."
      : "Crie uma senha de pelo menos 12 caracteres para salvar configurações. Não há recuperação de senha.";
    $("vault-title").textContent = stored ? "Desbloquear perfis" : "Perfis salvos (opcional)";
    $("unlock").textContent = stored ? "Desbloquear" : "Criar cofre";
    $("confirm").hidden = stored;
    options($("profile"), [
      "Novo perfil",
      ...(vault?.profiles || []).map((p) => p.name + " · " + new URL(p.origin).host),
    ]);
    $("profile").selectedIndex = index;
    $("delete").hidden = !index;
  }
  let sources = [],
    demo = false;
  const node = (tag, text) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    return el;
  };
  function button(text, action, kind = "link") {
    const b = node("button", text);
    b.className = kind;
    b.onclick = run(action);
    return b;
  }
  function search(parent, select, hint) {
    if (select.options.length <= 12) return;
    const filter = node("input");
    filter.type = "search";
    filter.autocomplete = "off";
    filter.placeholder = hint;
    filter.setAttribute("aria-label", hint);
    const normalize = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    filter.oninput = () => {
      const query = normalize(filter.value.trim());
      let found = 0;
      for (const option of select.options) {
        if (option.value === "") continue;
        option.hidden = !normalize(option.text).includes(query);
        if (!option.hidden) found++;
      }
      count.textContent = query ? found + " resultado(s). Escolha na lista abaixo." : "";
    };
    const count = node("small");
    count.setAttribute("role", "status");
    parent.append(filter, count);
  }
  function menu(parent, label, names, index, onChange) {
    const wrapper = node("label", label),
      select = node("select");
    select.setAttribute("aria-label", label);
    options(select, names);
    select.selectedIndex = index;
    select.onchange = run((check) => onChange(select.selectedIndex, check));
    if (label === "Registro") search(parent, select, "Buscar registro");
    wrapper.append(select);
    parent.append(wrapper);
  }
  const blank = () => ({ columns: [] });
  function disconnect(slot) {
    for (const m of draft.maps) if (m.slot === slot && !m.key) m.index = null;
  }
  function clearSources() {
    sources = [blank()];
    render();
  }
  async function load(slot, file, check) {
    if (!file) return;
    status("Lendo o arquivo neste navegador…");
    disconnect(slot);
    sources[slot] = blank();
    render();
    let sheets;
    try {
      sheets = await readSource(file, (text) => { check(); status(text); });
    } catch (e) {
      if (e instanceof FileProblem) throw new Feedback(e.message);
      if (e instanceof RangeError)
        throw new Feedback("Arquivo grande demais. Separe os dados em arquivos menores.");
      throw new Feedback("Não consegui ler o arquivo. Confira o formato e se há senha ou proteção.");
    }
    check();
    const box = new MemoryBox();
    await box.set(sheets);
    check();
    const data = { box, file: file.name, sheet: 0, columns: [], names: sheets.map((s) => s.name) };
    sources[slot] = data;
    update(data, sheets[0]);
    render();
    status();
  }
  function update(data, sheet, header = headerGuess(sheet), record = header + 1) {
    data.pdf = sheet.pdf;
    data.ocr = !!sheet.ocr;
    data.header = header;
    data.record = record;
    data.columns = columns(sheet, header, record);
    data.line = sheet.rows[record].line;
    data.labels = sheet.pdf
      ? []
      : sheet.rows.map(
          (r) =>
            "Linha " + r.line + " · " + r.cells.filter(Boolean).slice(0, 3).join(" / ").slice(0, 86),
        );
  }
  function drawSources() {
    $("sources").replaceChildren();
    sources.forEach((data, slot) => {
      const card = node("div");
      card.className = "source";
      if (data.ocr) card.append(node("small", "Texto reconhecido por OCR. Confira acentos, números e datas."));
      const heading = node("div");
      heading.className = "row";
      heading.append(node("b", "Arquivo " + (slot + 1)));
      if (data.box || sources.length > 1)
        heading.append(
          button("Remover", () => {
            if (
              draft.maps.some((m) => m.slot === slot) &&
              !confirm("Remover o arquivo e as associações dele?")
            )
              return;
            draft.maps = draft.maps.filter((m) => m.slot !== slot);
            draft.maps.forEach((m) => {
              if (m.slot > slot) m.slot--;
            });
            sources.splice(slot, 1);
            if (!sources.length) sources.push(blank());
            render();
          }),
        );
      card.append(heading);
      const expected = draft.maps
        .filter((m) => m.slot === slot && m.key && !selected(m))
        .map((m) => m.key);
      if (expected.length)
        card.append(
          node(
            "p",
            (data.box ? "Não encontrei neste registro: " : "Escolha o arquivo com: ") +
              expected.join(", "),
          ),
        );
      const input = node("input");
      input.type = "file";
      input.accept = ".pdf,.xlsx,.csv,.tsv,.txt";
      input.setAttribute("aria-label", "Arquivo " + (slot + 1));
      input.onchange = run((check) => load(slot, input.files[0], check));
      card.append(input);
      $("sources").append(card);
      if (!data.box) return;
      input.hidden = true;
      const changeFile = node("button", "Trocar");
      changeFile.className = "link";
      changeFile.onclick = () => input.click();
      card.append(node("span", data.file + " "), changeFile);
      const change = async (check, sheet, header, record) => {
        const values = await data.box.read();
        check();
        if (sheet !== data.sheet || header !== data.header) disconnect(slot);
        data.sheet = sheet;
        update(data, values[sheet], header, record);
        render();
      };
      if (data.names.length > 1) menu(card, "Aba", data.names, data.sheet, (i, c) => change(c, i));
      if (!data.pdf) {
        menu(card, "Títulos das colunas", data.labels.slice(0, -1), data.header, (i, c) =>
          change(c, data.sheet, i),
        );
        menu(
          card,
          "Registro",
          data.labels.slice(data.header + 1),
          data.record - data.header - 1,
          (i, c) => change(c, data.sheet, data.header, i + data.header + 1),
        );
      }
    });
  }
  bind("another", () => {
    sources.push(blank());
    render();
    $("sources").lastChild.querySelector("input").focus();
  });
  function selected(map) {
    return sources[map.slot]?.columns.find((c) =>
      map.key ? c.key === map.key : c.index === map.index,
    );
  }
  function closeReview(ok = false) {
    $("preview").replaceChildren();
    $("destination").textContent = "";
    if ($("review").open) $("review").close(ok ? "yes" : "no");
  }
  function opening() {
    return [draft.opener?.text, draft.second?.text].filter(Boolean).join(" → ");
  }
  function review(values) {
    $("preview").replaceChildren();
    const zeros = new Set();
    $("destination").textContent = draft.origin + (draft.opener ? " · " + opening() : "");
    const inputs = draft.maps.map((map, i) => {
      const file = sources[map.slot],
        label = node("label", map.target.label);
      label.append(
        node(
          "small",
          [
            file.file,
            file.pdf ? "" : file.names[file.sheet] + " · linha " + file.line,
            selected(map).name,
          ]
            .filter(Boolean)
            .join(" · "),
        ),
      );
      const input = node("input");
      input.autocomplete = "off";
      const converted = formatForSite(values[i], map.target.kind === "input:number" ? "decimal" : map.format);
      requireThat(converted !== null, "Confira o formato de " + map.target.label + " ou ajuste a conversão.");
      input.value = converted;
      if (converted !== values[i]) label.append(node("small", "Original · " + values[i]));
      input.spellcheck = false;
      label.append(input);
      $("preview").append(label);
      if ((map.target.kind === "input:number" || map.format === "decimal") && converted !== "0") {
        const allow = node("label", "Substituir se estiver em zero, só desta vez");
        const option = node("input");
        option.type = "checkbox";
        option.onchange = () => option.checked ? zeros.add(i) : zeros.delete(i);
        allow.prepend(option);
        $("preview").append(allow);
      }
      return input;
    });
    return new Promise((resolve) => {
      $("review").onclose = () =>
        resolve($("review").returnValue === "yes" ? { values: inputs.map((el) => el.value.trim()), zeros: [...zeros] } : null);
      $("review").oncancel = (e) => {
        e.preventDefault();
        closeReview();
      };
      $("cancel").onclick = () => closeReview();
      $("accept").onclick = () => closeReview(true);
      $("review").showModal();
    });
  }
  function reset() {
    closeReview();
    working = false;
    $("editor").inert = $("vault").inert = false;
    vault = snapshot = null;
    draft = empty();
    $("pass").value = $("confirm").value = $("name").value = "";
    $("vault").open = false;
    demo = false;
    $("saving").open = false;
    clearSources();
    refreshVault();
    status();
  }
  window.addEventListener("lock", reset);
  bind("unlock", async (check) => {
    let pass = $("pass").value,
      confirm = $("confirm").value;
    $("pass").value = $("confirm").value = "";
    const saved = localStorage.getItem(key);
    requireThat(
      pass.length >= 12 && (saved || pass === confirm),
      "Confira a senha e a confirmação. Use pelo menos 12 caracteres.",
    );
    let next;
    try {
      next = await unlock(pass, saved);
    } catch {
      throw new Feedback("Senha incorreta ou cofre inválido.");
    }
    pass = confirm = null;
    const data = saved || (await next.pack([]));
    check();
    requireThat(localStorage.getItem(key) === saved, "O cofre mudou em outra janela. Abra novamente.");
    if (!saved) localStorage.setItem(key, data);
    snapshot = data;
    vault = next;
    refreshVault();
    status("Cofre aberto. Escolha um perfil ou salve o atual.");
  });
  function choose() {
    draft = structuredClone(vault?.profiles[$("profile").selectedIndex - 1] || empty());
    demo = false;
    while (sources.length <= Math.max(-1, ...draft.maps.map((m) => m.slot))) sources.push(blank());
    $("name").value = draft.name;
    $("delete").hidden = !$("profile").selectedIndex;
    render();
  }
  bind("profile", choose, "onchange");
  async function persist(list, index, check) {
    const encrypted = await vault.pack(list);
    check();
    requireThat(
      snapshot === localStorage.getItem(key),
      "O cofre mudou em outra janela. Bloqueie e abra novamente.",
    );
    localStorage.setItem(key, encrypted);
    snapshot = encrypted;
    vault.profiles = list;
    refreshVault(index);
    choose();
  }
  function validate() {
    requireThat(draft.origin && draft.maps.length, "Escolha o site e adicione pelo menos um campo.");
    for (const [index, map] of draft.maps.entries()) {
      requireThat(
        selected(map),
        "Campo " + (index + 1) + ". Escolha uma origem presente no arquivo " + (map.slot + 1) + ".",
      );
      requireThat(map.target, "Campo " + (index + 1) + ". Selecione o destino no site.");
    }
    requireThat(
      new Set(draft.maps.map((m) => JSON.stringify([m.target.selector, m.target.kind, m.target.label])))
        .size === draft.maps.length,
      "Escolha destinos diferentes.",
    );
  }
  bind("save", async (check) => {
    validate();
    requireThat(
      draft.maps.every((m) => m.key),
      "Para salvar, escolha títulos únicos. Linhas avulsas e colunas repetidas só funcionam desta vez.",
    );
    draft.name = $("name").value.trim();
    requireThat(draft.name, "Dê um nome ao perfil.");
    if (!vault) {
      $("vault").open = true;
      $("vault").scrollIntoView();
      requestAnimationFrame(() => $("pass").focus());
      throw new Feedback("Abra o cofre e clique em Salvar perfil novamente.");
    }
    const list = vault.profiles.slice(),
      i = $("profile").selectedIndex || list.length + 1;
    list[i - 1] = structuredClone(draft);
    await persist(list, i, check);
    status("Perfil salvo com criptografia neste navegador.");
  });
  bind("delete", async (check) => {
    if (!confirm("Excluir este perfil do cofre?")) return;
    await persist(
      vault.profiles.filter((_, i) => i !== $("profile").selectedIndex - 1),
      0,
      check,
    );
    status("Perfil excluído.");
  });
  bind("bind", async (check) => {
    const tab = await active();
    check();
    if (draft.origin && tab.origin !== draft.origin) {
      requireThat(!$("profile").selectedIndex, "Crie um novo perfil para outro site.");
      if (!confirm("Trocar de site e limpar os campos escolhidos?")) return;
      draft = empty();
    }
    draft.origin = tab.origin;
    demo = false;
    render();
    const result = await execute(check, "probe");
    check();
    demo = result.demo;
    render();
  });
  async function execute(check, action, config = {}, doc) {
    const tab = await active();
    check();
    requireThat(
      tab.origin === draft.origin && (!doc || doc.tab === tab.id),
      "Confira se a aba ativa é a do site configurado.",
    );
    const target = { tabId: tab.id };
    if (doc) target.documentIds = [doc.id];
    const [response] = await chrome.scripting.executeScript({
      target,
      func: interact,
      args: [draft.origin, action, config],
    });
    check();
    requireThat(
      response?.documentId && response.result,
      "A página mudou. Abra o formulário e tente novamente.",
    );
    requireThat(!response.result.error, response.result.error);
    return {
      tab: tab.id,
      id: response.documentId,
      desc: response.result.desc,
      demo: response.result.demo,
    };
  }
  async function pick(check, map, second = false) {
    status(
      "Clique no " +
        (map
          ? "campo do site para " + (selected(map)?.name || "este valor")
          : "botão de abertura do site") +
        ". Esc cancela.",
    );
    const { desc } = await execute(check, map ? "pick" : second ? "second" : "button");
    check();
    if (map) {
      map.target = desc;
      delete map.format;
    } else if (second) draft.second = desc;
    else draft.opener = desc;
    render();
    status(
      map ? "Destino selecionado." : "Botão selecionado. Abra o formulário para apontar os campos.",
    );
  }
  bind("pick-button", (check) => pick(check));
  bind("pick-next", (check) => pick(check, null, true));
  bind("forget-next", () => { delete draft.second; render(); });
  bind("forget", () => {
    delete draft.second;
    draft.opener = null;
    render();
  });
  bind("open", async (check) => {
    await execute(check, "open", { opener: draft.opener, second: draft.second });
    check();
    status("Selecione os campos no formulário.");
  });
  const makeMap = () => ({ slot: 0, key: null, index: null, target: null });
  bind("add", () => {
    draft.maps.push(makeMap());
    render();
    $("mappings").lastChild.querySelector("select").focus();
  });
  bind("demo", async (check) => {
    const { demo: ok } = await execute(check, "probe");
    requireThat(ok, "Abra o formulário de exemplo.");
    const names = {
      employee: "name",
      cpf: "cpf",
      "birth date": "birthDate",
      "admission date": "admissionDate",
      department: "department",
      "job title": "jobTitle",
      salary: "salary",
      phone: "phone",
      email: "email",
      street: "street",
      number: "number",
      complement: "complement",
      district: "district",
      city: "city",
      state: "state",
      zipcode: "zipCode",
    };
    const maps = [];
    sources.forEach((s, slot) =>
      s.columns.forEach((c) => {
        const key = c.key,
          field = Object.hasOwn(names, key) && names[key];
        if (!field || !c.value) return;
        maps.push({
          slot,
          key,
          target: {
            label: c.name,
            selector: 'input[data-field="' + field + '"]',
            kind: "input:" + (key === "email" ? "email" : "text"),
          },
        });
      }),
    );
    requireThat(maps.length, "Escolha os arquivos da pasta demo.");
    draft.maps = maps;
    render();
  });
  function render() {
    $("site").textContent = draft.origin || "Abra o cadastro e clique no ícone da extensão nessa aba.";
    $("bind").textContent = draft.origin ? "Trocar de site" : "Usar site atual";
    $("bind").className = draft.origin ? "secondary" : "";
    $("opener").hidden = !draft.opener;
    $("button-label").textContent = opening();
    $("pick-next").hidden = !!draft.second;
    $("forget-next").hidden = !draft.second;
    $("pick-button").hidden = !!draft.opener || !draft.origin;
    const ready = draft.origin && sources.some((s) => s.box);
    $("add").disabled = !ready;
    $("demo").hidden = !demo || !ready || draft.maps.length > 0;
    $("fill").disabled = !ready || !draft.maps.length;
    drawSources();
    $("mappings").replaceChildren();
    for (const [i, map] of draft.maps.entries()) {
      const row = node("div");
      row.className = "mapping";
      const header = node("div");
      header.className = "row";
      header.append(
        node("b", "Campo " + (i + 1)),
        button("Remover", () => {
          draft.maps.splice(i, 1);
          render();
        }),
      );
      const select = node("select");
      select.setAttribute("aria-label", "Origem " + (i + 1));
      const current = selected(map);
      select.add(
        new Option(
          !current && map.key
            ? map.key + " · ausente no arquivo " + (map.slot + 1)
            : "Escolha a origem",
          "",
        ),
      );
      sources.forEach((s, slot) => {
        if (!s.box) return;
        const group = node("optgroup");
        group.label = slot + 1 + " · " + s.file;
        for (const c of s.columns) {
          const option = new Option(
            c.name + " — " + (c.value.slice(0, 68) || "vazio"),
            slot + ":" + c.index,
          );
          option.selected = current === c;
          group.append(option);
        }
        select.append(group);
      });
      select.onchange = () => {
        if (select.value) {
          const [slot, index] = select.value.split(":").map(Number);
          const c = sources[slot].columns.find((c) => c.index === index);
          Object.assign(map, { slot, key: c.key, index: c.key ? null : index });
        } else Object.assign(map, { key: null, index: null });
        render();
        status();
        $("mappings").children[i].querySelector(".secondary").focus();
      };
      const target = button(
        map.target ? "→ " + map.target.label : "Selecionar campo no site",
        (check) => pick(check, map),
        "secondary",
      );
      if (map.target) target.title = map.target.selector;
      target.disabled = !draft.origin;
      row.append(header);
      search(row, select, "Buscar título ou valor");
      row.append(select);
      if (current) {
        if (sources.length > 1) row.append(node("small", sources[map.slot].file));
        row.append(node("p", current.value || "Sem valor neste registro"));
        if (!current.key) row.append(node("small", "Só desta vez. A origem não tem título único."));
      }
      row.append(target);
      if (map.target?.kind === "input:text" && (map.format || /^(?:\d\d\/\d\d\/\d{4}|(?:R\$\s*)?-?[\d.]+,\d+)$/.test(current?.value))) {
        const formats = ["original", "usDate", "decimal"];
        menu(row, "Formato no site", ["Como no arquivo", "Data dos EUA (MM/DD/AAAA)", "Número com ponto decimal"],
          Math.max(0, formats.indexOf(map.format)), (index) => { map.format = formats[index]; });
      }
      $("mappings").append(row);
    }
  }
  bind("fill", async (check) => {
    validate();
    const targets = draft.maps.map((m) => m.target);
    const initial = await execute(check, "probe");
    check();
    const values = draft.maps.map((m) => selected(m).value);
    requireThat(values.every(Boolean), "Há campos vazios. Confira o registro ou remova esses campos.");
    const edited = await review(values);
    check();
    if (!edited) return;
    requireThat(edited.values.every(Boolean), "Confira os valores vazios.");
    status("Localizando o formulário…");
    const doc = await execute(check, "prepare", { opener: draft.opener, second: draft.second, targets }, initial);
    check();
    const formats = draft.maps.map(m => m.format || "original");
    await execute(check, "fill", { targets, formats, ...edited }, doc);
    check();
    status("Campos preenchidos. Confira no site antes de salvar.");
  });
  reset();
}
