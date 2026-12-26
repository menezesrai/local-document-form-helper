// Runs in the isolated world of the main frame. Only "fill" receives mapped values.
export async function interact(origin, action, config = {}) {
  const fail = (error) => ({ error });
  const allowed = () => location.origin === origin && self.origin === origin && !document.hidden;
  if (!allowed()) return fail("Volte à aba do site configurado.");
  const visible = (el) =>
    el &&
    !el.matches(":disabled,[readonly],[aria-disabled=true]") &&
    !el.closest("[inert],[hidden],[aria-hidden=true]") &&
    el.getClientRects().length &&
    el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const buttonText = (el) =>
    (el.innerText || el.getAttribute("aria-label") || el.title || "").trim().replace(/\s+/g, " ");
  function valid(el, button) {
    if (!visible(el)) return false;
    if (button) {
      const text = buttonText(el);
      return (
        el.matches('button,[role="button"]') &&
        !el.closest("a") &&
        (!el.form || el.type === "button") &&
        ((button === "second" && /^(fornecedor|cliente|funcionário|colaborador|pessoa (física|jurídica)|vendor|supplier|customer|employee)$/i.test(text)) ||
        /^(novo|nova|abrir|incluir|cadastrar|adicionar|criar|editar|cadastro|inserir|new|open|add|create|edit)\b/i.test(
          text.replace(/^[+\s]+/, ""),
        )) &&
        !/(salvar|confirmar|excluir|apagar|enviar|pagar|transferir|submit|save|delete|send)/i.test(
          text,
        ) &&
        text.length <= 90
      );
    }
    if (
      !el.matches("input,textarea,select") ||
      el.multiple ||
      (el.matches("input") && !["text", "tel", "email", "date", "number", "url"].includes(el.type))
    )
      return false;
    const hints = [
      el.name,
      el.id,
      el.autocomplete,
      el.placeholder,
      el.getAttribute("aria-label"),
      el.labels?.[0]?.innerText,
    ].join(" ");
    return !/password|senha|passcode|one.time|otp|token|cc-|card.number|cart[aã]o|cvc|cvv|\bpin\b|security.code/i.test(
      hints,
    );
  }
  const kind = (el) => el.localName + ":" + el.type;
  function labelOf(el) {
    const label = el.labels?.[0]?.cloneNode(true);
    label?.querySelectorAll("select,input,textarea").forEach((n) => n.remove());
    return (
      label?.textContent.trim() ||
      el.getAttribute("aria-label") ||
      el.name ||
      el.placeholder ||
      el.id ||
      ""
    ).slice(0, 90);
  }
  function resolve(desc, button = false) {
    if (!desc) return;
    const matches = [...document.querySelectorAll(desc.selector)].filter(
      (el) =>
        valid(el, button) &&
        kind(el) === desc.kind &&
        (!button || buttonText(el) === desc.text) &&
        (!desc.checkLabel || labelOf(el) === desc.label),
    );
    if (matches.length === 1) return matches[0];
  }
  function describe(el, button) {
    if (!valid(el, button)) return;
    const tag = el.localName;
    const selectors = [];

    for (const k of [
      "name",
      "data-field",
      "data-testid",
      "formcontrolname",
      "aria-label",
      "placeholder",
    ]) {
      const attr = el.getAttribute(k);
      if (attr) selectors.push(tag + "[" + k + '="' + CSS.escape(attr) + '"]');
    }
    if (el.id) selectors.push("#" + CSS.escape(el.id));
    if (button || labelOf(el)) selectors.push(tag);
    for (const selector of selectors) {
      const desc = { selector, kind: kind(el) };
      if (!button) {
        desc.label = labelOf(el) || selector;
        desc.checkLabel = !!labelOf(el);
      }
      if (button) desc.text = buttonText(el);
      if (selector.length <= 200 && resolve(desc, button) === el) return desc;
    }
  }
  if (action === "probe")
    return { ok: true, demo: document.body.hasAttribute("data-document-form-demo") };
  if (action === "pick" || action === "button" || action === "second") {
    const button = action === "second" ? "second" : action === "button";
    return new Promise((done) => {
      let highlight;
      function hover(e) {
        highlight?.cancel();
        const interactive = e.target.closest(
          button ? 'button,[role="button"]' : "input,select,textarea",
        );
        if (valid(interactive, button))
          highlight = interactive.animate([{ outline: "3px solid #168264", outlineOffset: "2px" }], {
            duration: 0,
            fill: "forwards",
          });
      }
      addEventListener("pointerover", hover, true);
      const timer = setTimeout(() => end(fail("Tempo esgotado. Aponte novamente.")), 25000);
      function end(result) {
        clearTimeout(timer);
        highlight?.cancel();
        removeEventListener("pointerover", hover, true);
        removeEventListener("click", click, true);
        removeEventListener("keydown", key, true);
        document.removeEventListener("visibilitychange", cancel);
        done(result);
      }
      function cancel() {
        end(fail("Seleção cancelada."));
      }
      function key(e) {
        if (e.key === "Escape") cancel();
      }
      function click(e) {
        if (!e.isTrusted) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const el = e.target.closest(button ? 'button,[role="button"]' : "input,select,textarea");
        const control = el || (!button && e.target.closest("label")?.control);
        const desc = allowed() && control && describe(control, button);
        end(
          desc
            ? { desc }
            : fail(
                button
                  ? "Escolha um botão de abertura como Novo ou Adicionar sem ação de envio."
                  : "Escolha um campo editável com identificação única.",
              ),
        );
      }
      addEventListener("click", click, true);
      addEventListener("keydown", key, true);
      document.addEventListener("visibilitychange", cancel);
    });
  }
  const { opener, second, targets = [], values = [], zeros = [] } = config;
  const fields = () => targets.map((t) => resolve(t));
  if (action === "open" || (action === "prepare" && opener && !fields().some(Boolean))) {
    const alreadyOpen = second && resolve(second, "second");
    if (!alreadyOpen) {
      const el = resolve(opener, true);
      if (!el) return fail("Botão indisponível. Confira a página.");
      el.click();
    }
    if (second) {
      let next;
      for (let i = 0; i < 30 && allowed(); i++) {
        next = resolve(second, "second");
        if (next) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      if (!next || !allowed()) return fail("Segundo botão indisponível. Confira a página.");
      next.click();
    }
    if (action === "open") return { ok: true };
  }
  if (action === "prepare") {
    for (let attempt = 0; attempt < 60 && allowed(); attempt++) {
      if (fields().every(Boolean)) return { ok: true };
      await new Promise((r) => setTimeout(r, 100));
    }
    return fail("Há campos ausentes ou ambíguos. Confira se o formulário está aberto.");
  }
  if (action !== "fill" || !targets.length || values.length !== targets.length)
    return fail("Revise os campos.");
  const nodes = fields();
  if (!nodes.every(Boolean) || new Set(nodes).size !== nodes.length)
    return fail("Campo duplicado ou indisponível.");
  const writes = [];
  const ids = nodes.map(el => ({ id: el.id, field: el.getAttribute("data-field") }));
  const replaceZero = (el, i) => zeros.includes(i) &&
    ["number", "text"].includes(el.type) && /^0(?:[.,]0+)?$/.test(el.value) &&
    /^-?\d+(?:\.\d+)?$/.test(values[i]);
  for (const [i, el] of nodes.entries()) {
    let value = values[i];
    if (el.matches("select")) {
      const options = [...el.options].filter(
        (o) => !o.matches(":disabled") && (o.value === value || o.text.trim() === value),
      );
      if (options.length !== 1) return fail("Confira as opções do campo " + (i + 1) + ".");
      value = options[0].value;
    }
    if (el.type === "date") value = value.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, "$3-$2-$1");
    if (!value || (el.value && el.value !== value && !replaceZero(el, i)))
      return fail(
        "O campo " + (i + 1) + " está preenchido ou sem valor de origem. Confira antes de continuar.",
      );
    if (el.maxLength >= 0 && value.length > el.maxLength)
      return fail("O valor excede o tamanho do campo " + (i + 1) + ".");
    if (!el.matches("select")) {
      const test = el.cloneNode(false);
      test.value = value;
      if (test.value !== value || !test.validity.valid)
        return fail("Confira o formato de " + targets[i].label + ".");
    }
    writes.push(value);
  }
  for (const [i, el] of nodes.entries()) {
    if (!allowed() || resolve(targets[i]) !== el)
      return fail("A página mudou. Confira o preenchimento parcial.");
    if (el.value === writes[i]) continue;
    if (el.value && !replaceZero(el, i)) return fail("O site preencheu outro campo. Revise os valores.");
    const proto =
      el instanceof HTMLInputElement
        ? HTMLInputElement.prototype
        : el instanceof HTMLSelectElement
          ? HTMLSelectElement.prototype
          : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, writes[i]);
    for (const name of ["input", "change"]) el.dispatchEvent(new Event(name, { bubbles: true }));
  }
  // A reactive form may replace its inputs after the change handler returns.
  await new Promise((r) => setTimeout(r, 350));
  const matches = (el, i) => {
    const expected = writes[i];
    if (el?.validity.valid) {
      if (el.value === expected) return true;
      if (config.formats?.[i] === "decimal" && /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(el.value))
        return el.value.replaceAll(",", "") === expected;
    }
    // Some date pickers replace their input with a display button. Read only.
    const { id, field } = ids[i];
    if (config.formats?.[i] !== "usDate" || nodes[i].isConnected || !id || !field) return false;
    const buttons = document.querySelectorAll("button#" + CSS.escape(id));
    return buttons.length === 1 && visible(buttons[0]) &&
      buttons[0].getAttribute("data-field") === field && buttons[0].value === expected;
  };
  return allowed() && fields().every(matches)
    ? { ok: true }
    : fail("O site mudou o formulário. Confira os valores antes de salvar.");
}
