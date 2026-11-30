// Modo online do Amigo Chocolate: login, cadastro automático na lista e sorteio liberado pelo organizador.
const CFG = window.FIREBASE_CONFIG;
if (CFG) start();

async function start() {
  const V = "10.12.2";
  const [{ initializeApp }, A, F] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
  ]);
  const app = initializeApp(CFG);
  const auth = A.getAuth(app);
  const db = F.getFirestore(app);
  if (window.FIREBASE_EMULATOR) { A.connectAuthEmulator(auth, "http://127.0.0.1:9099"); F.connectFirestoreEmulator(db, "127.0.0.1", 8085); } // só para testes locais
  const { esc, copy, chips, picked, wrapperSvg, GOSTA, NAO, view, $ } = window.AC;
  const ADMIN = (window.ADMIN_EMAIL || "").toLowerCase();
  const sub = t => ($("#sub").textContent = t);
  const isAdmin = u => !!u && !!ADMIN && (u.email || "").toLowerCase() === ADMIN;
  const base = location.origin + location.pathname;
  let tok = 0, signingUp = false, current = null;
  const footer = document.querySelector("footer");
  footer.innerHTML = "Feito pra turma.";

  const ERR = {
    "auth/email-already-in-use": "Esse e-mail já tem cadastro. Entra pela aba Entrar.",
    "auth/invalid-email": "Esse e-mail não parece certo.",
    "auth/weak-password": "A senha precisa de pelo menos 6 caracteres.",
    "auth/invalid-credential": "E-mail ou senha errados.",
    "auth/wrong-password": "E-mail ou senha errados.",
    "auth/user-not-found": "Não achei cadastro com esse e-mail.",
    "auth/too-many-requests": "Muitas tentativas. Espera um pouquinho e tenta de novo.",
    "auth/network-request-failed": "Sem internet? Não consegui falar com o servidor.",
    "permission-denied": "O sorteio já foi liberado, não dá mais pra mudar.",
  };
  const msgErr = e => ERR[e && e.code] || "Deu algo errado. Tenta de novo.";
  const busy = (btn, on, txt) => { btn.disabled = on; if (txt) btn.textContent = txt; btn.style.opacity = on ? ".6" : ""; };

  const cfgRef = F.doc(db, "config", "sorteio");
  const getCfg = async () => { const s = await F.getDoc(cfgRef); return s.exists() ? s.data() : { liberado: false }; };
  const fmtData = d => d ? new Date(d + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }) : "";

  function prefsForm(p = {}) {
    return `<label>Chocolates que você ama</label>${chips("gosta", GOSTA, "")}
      <label>Não pode ou não curte</label>${chips("nao", NAO, "no")}
      <label for="obs">Mais alguma dica? <span style="font-weight:400">(opcional)</span></label>
      <textarea id="obs" maxlength="200" placeholder="Ex.: sou viciado em Bis, alergia a amendoim..."></textarea>`;
  }
  function wirePrefs(p = {}) {
    view.querySelectorAll(".chip").forEach(b => {
      const box = b.parentElement.id, list = (box === "gosta" ? p.gosta : p.nao) || [];
      if (list.includes(b.textContent)) b.setAttribute("aria-pressed", "true");
      b.onclick = () => b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true");
    });
    if (p.obs) $("#obs").value = p.obs;
  }
  const readPrefs = () => ({ gosta: picked("gosta"), nao: picked("nao"), obs: $("#obs").value.trim().replace(/\s+/g, " ") });

  /* ---------- entrar / cadastrar ---------- */
  function entrada(aba = "cad", aviso) {
    sub("A troca mais doce do ano. Se inscreve aí!");
    const cad = aba === "cad";
    view.innerHTML = `
      <div class="row" style="margin:0 0 18px;gap:8px">
        <button class="btn sm ${cad ? "" : "ghost"}" id="tcad" type="button">Quero me cadastrar</button>
        <button class="btn sm ${cad ? "ghost" : ""}" id="tent" type="button">Já tenho cadastro</button>
      </div>
      <h2>${cad ? "Cadastro" : "Entrar"}</h2>
      <p class="lead">${cad ? "Fez o cadastro, já tá na lista do sorteio." : "Entra pra ver se o sorteio saiu e quem você tirou."}</p>
      <form id="f" novalidate>
        ${cad ? `<label for="nome">Seu nome</label><input type="text" id="nome" maxlength="40" autocomplete="name" placeholder="Como a turma te chama">` : ""}
        <label for="em">E-mail</label><input type="text" id="em" inputmode="email" autocomplete="email" placeholder="voce@email.com">
        <label for="pw">Senha</label><input type="text" id="pw" autocomplete="${cad ? "new-password" : "current-password"}" placeholder="${cad ? "Crie uma senha (mín. 6)" : "Sua senha"}" style="-webkit-text-security:disc">
        ${cad ? prefsForm() : ""}
        <p id="e" class="err" ${aviso ? "" : "hidden"}>${esc(aviso || "")}</p>
        <div class="row">
          <button class="btn" id="ok" type="submit">${cad ? "Cadastrar e entrar na lista" : "Entrar"}</button>
          ${cad ? "" : `<button class="btn ghost" id="esq" type="button">Esqueci a senha</button>`}
        </div>
      </form>`;
    $("#pw").type = "password";
    $("#tcad").onclick = () => entrada("cad");
    $("#tent").onclick = () => entrada("ent");
    if (cad) wirePrefs();
    const showErr = t => { $("#e").textContent = t; $("#e").hidden = false; $("#e").className = "err"; };
    if (!cad) $("#esq").onclick = async () => {
      const em = $("#em").value.trim();
      if (!em) return showErr("Digita seu e-mail acima e clica de novo.");
      try { await A.sendPasswordResetEmail(auth, em); $("#e").hidden = false; $("#e").className = "ok"; $("#e").textContent = "Mandei um link pra trocar a senha no seu e-mail. Olha o spam também."; }
      catch (e) { showErr(msgErr(e)); }
    };
    $("#f").onsubmit = async ev => {
      ev.preventDefault();
      const em = $("#em").value.trim(), pw = $("#pw").value, btn = $("#ok");
      if (cad) {
        const nome = $("#nome").value.trim().replace(/\s+/g, " ");
        if (!nome) return showErr("Coloca seu nome pra gente saber quem é.");
        const c = await getCfg().catch(() => ({}));
        busy(btn, true, "Cadastrando...");
        signingUp = true;
        try {
          const cred = await A.createUserWithEmailAndPassword(auth, em, pw);
          await A.updateProfile(cred.user, { displayName: nome });
          await F.setDoc(F.doc(db, "participantes", cred.user.uid), { nome, ...readPrefs(), criado: F.serverTimestamp() });
          signingUp = false;
          painel(cred.user, true);
        } catch (e) { signingUp = false; if (auth.currentUser) { current = auth.currentUser; return route(); } busy(btn, false, "Cadastrar e entrar na lista"); showErr(c.liberado ? "O sorteio já foi feito, as inscrições fecharam." : msgErr(e)); }
      } else {
        busy(btn, true, "Entrando...");
        try { await A.signInWithEmailAndPassword(auth, em, pw); }
        catch (e) { busy(btn, false, "Entrar"); showErr(msgErr(e)); }
      }
    };
  }

  /* ---------- painel do participante ---------- */
  async function painel(user, recem) {
    const my = ++tok;
    view.innerHTML = `<p class="lead">Carregando...</p>`;
    let c, p;
    try { [c, p] = await Promise.all([getCfg(), F.getDoc(F.doc(db, "participantes", user.uid))]); }
    catch (e) { if (my === tok) view.innerHTML = `<h2>Ops</h2><p class="lead">${esc(msgErr(e))}</p>`; return; }
    if (my !== tok) return;
    sub(c.evento || "Amigo Chocolate");
    const eu = p.exists() ? p.data() : null;
    const sair = `<button class="btn sm ghost" id="sair" type="button">Sair</button>`;
    const adminBtn = isAdmin(user) ? `<a class="btn sm alt" href="#admin">Painel do organizador</a>` : "";
    if (c.liberado) {
      let r;
      try { r = await F.getDoc(F.doc(db, "resultados", user.uid)); } catch (e) { r = null; }
      if (my !== tok) return;
      if (!r || !r.exists()) {
        view.innerHTML = `<h2>O sorteio já saiu</h2><p class="lead">Mas você não estava na lista quando ele foi feito. Fala com o organizador.</p><div class="row">${adminBtn}${sair}</div>`;
      } else {
        const t = r.data().tirou, dt = fmtData(c.data);
        view.innerHTML = `<div class="reveal" id="rv"><h2>Oi, ${esc(eu ? eu.nome : user.displayName || "")}!</h2>
          <p class="lead">O sorteio foi liberado. Tá sozinho? Então abre a embalagem.</p>
          <button class="wrap" id="w" type="button" aria-label="Abrir e ver quem você tirou">${wrapperSvg()}</button></div>
          <div class="row" style="justify-content:center">${adminBtn}${sair}</div>`;
        $("#w").onclick = () => {
          $("#w").classList.add("open"); $("#w").disabled = true;
          setTimeout(() => {
            $("#rv").innerHTML = `<p class="lead" style="margin:0">Você tirou</p><div class="name" id="nm"></div><p class="lead">Guarda segredo!</p>
              <div class="facts"><div><b>Ama</b><span id="fg"></span></div><div><b>Não curte ou não pode</b><span id="fx"></span></div>
              ${t.obs ? `<div><b>Dica</b><span id="fo"></span></div>` : ""}${c.valor ? `<div><b>Valor combinado</b><span id="fv"></span></div>` : ""}${dt ? `<div><b>Dia da troca</b><span id="fd"></span></div>` : ""}</div>`;
            $("#nm").textContent = t.nome;
            $("#fg").textContent = t.gosta && t.gosta.length ? t.gosta.join(", ") : "Qualquer chocolate";
            $("#fx").textContent = t.nao && t.nao.length ? t.nao.join(", ") : "Nada anotado";
            if (t.obs) $("#fo").textContent = t.obs; if (c.valor) $("#fv").textContent = c.valor; if (dt) $("#fd").textContent = dt;
          }, matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 850);
        };
      }
    } else if (!eu) {
      view.innerHTML = `<h2>Falta pouco</h2><p class="lead">Você tem login mas ainda não entrou na lista. Completa aqui:</p>
        <form id="f2" novalidate><label for="nome">Seu nome</label><input type="text" id="nome" maxlength="40" value="${esc(user.displayName || "")}">
        ${prefsForm()}<p id="e" class="err" hidden></p><div class="row"><button class="btn" id="ok" type="submit">Entrar na lista</button>${adminBtn}${sair}</div></form>`;
      wirePrefs();
      $("#f2").onsubmit = async ev => {
        ev.preventDefault(); const nome = $("#nome").value.trim().replace(/\s+/g, " ");
        if (!nome) { $("#e").textContent = "Coloca seu nome."; $("#e").hidden = false; return; }
        try { await F.setDoc(F.doc(db, "participantes", user.uid), { nome, ...readPrefs(), criado: F.serverTimestamp() }); painel(user, true); }
        catch (e) { $("#e").textContent = msgErr(e); $("#e").hidden = false; }
      };
    } else {
      const dt = fmtData(c.data);
      view.innerHTML = `<h2>${recem ? "Prontinho" : "Oi"}, ${esc(eu.nome)}!</h2>
        <p class="lead">Você tá na lista do sorteio. Quando o organizador liberar, é só entrar aqui de novo pra ver quem tirou.${dt ? " A troca é " + esc(dt) + "." : ""}${c.valor ? " Valor combinado: " + esc(c.valor) + "." : ""}</p>
        <h3>Suas preferências</h3><p class="hint" style="margin-top:0">Dá pra mudar até o sorteio sair.</p>
        <form id="f3" novalidate>${prefsForm()}<p id="e" class="ok" hidden></p>
        <div class="row"><button class="btn alt" id="ok" type="submit">Salvar preferências</button>${adminBtn}${sair}</div></form>`;
      wirePrefs(eu);
      $("#f3").onsubmit = async ev => {
        ev.preventDefault(); const e = $("#e");
        try { await F.setDoc(F.doc(db, "participantes", user.uid), { nome: eu.nome, ...readPrefs(), criado: eu.criado || F.serverTimestamp() }); e.className = "ok"; e.textContent = "Salvo!"; }
        catch (x) { e.className = "err"; e.textContent = msgErr(x); }
        e.hidden = false;
      };
    }
    const s = $("#sair"); if (s) s.onclick = () => A.signOut(auth);
  }

  /* ---------- painel do organizador ---------- */
  async function admin(user, aviso) {
    const my = ++tok;
    sub("Área do organizador");
    view.innerHTML = `<p class="lead">Carregando a lista...</p>`;
    let c, lista;
    try {
      c = await getCfg();
      const snap = await F.getDocs(F.collection(db, "participantes"));
      lista = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    } catch (e) { if (my !== tok) return; view.innerHTML = `<h2>Sem acesso</h2><p class="lead">Não consegui ler a lista. Confere se o e-mail nas regras do Firestore é o mesmo do config.js.</p>`; return; }
    if (my !== tok) return;
    const n = lista.length;
    view.innerHTML = `
      <div style="display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:end">
        <div><h2>${c.liberado ? "Sorteio liberado" : "Organizar o sorteio"}</h2><p class="lead" style="margin:0">Link pra mandar no grupo:</p></div>
        <div style="text-align:right"><div class="count">${n}</div><div class="hint" style="margin:0">cadastrado${n === 1 ? "" : "s"}</div></div>
      </div>
      <div class="row" style="margin-top:10px"><div class="msg" style="flex:1 1 260px">${esc(base)}</div><button class="btn sm alt" id="cpl" type="button">Copiar link</button></div>
      <div class="grid2">
        <div><label for="ev">Nome do evento</label><input type="text" id="ev" maxlength="50"></div>
        <div><label for="vl">Valor combinado</label><input type="text" id="vl" maxlength="30"></div>
        <div><label for="dt">Dia da troca</label><input type="date" id="dt"></div>
      </div>
      <div class="row" style="margin-top:10px"><button class="btn sm alt" id="sv" type="button">Salvar dados do evento</button></div>
      ${aviso ? `<p class="${aviso.err ? "err" : "ok"}">${esc(aviso.t)}</p>` : ""}
      <h3>Cadastrados</h3>
      ${n ? `<ul class="list">${lista.map(p => `<li><div><div class="who">${esc(p.nome)}</div><div class="pref">${esc([p.gosta && p.gosta.length ? "Ama: " + p.gosta.join(", ") : "", p.nao && p.nao.length ? "Não curte: " + p.nao.join(", ") : "", p.obs ? "Dica: " + p.obs : ""].filter(Boolean).join(" · ") || "Sem preferências")}</div></div>${c.liberado ? "" : `<button class="x" data-id="${esc(p.id)}" aria-label="Remover ${esc(p.nome)}" type="button">×</button>`}</li>`).join("")}</ul>`
        : `<p class="hint">Ninguém ainda. Manda o link no grupo.</p>`}
      <div class="warn" id="lib">${c.liberado
        ? `<b>O sorteio já tá liberado</b><p style="margin:4px 0 12px">Cada um entra com o próprio login e vê só quem tirou. Nem você vê o resultado dos outros.</p><button class="btn ghost" id="desf" type="button">Desfazer sorteio e reabrir cadastro</button>`
        : `<b>Liberar o sorteio</b><p style="margin:4px 0 12px">${n < 3 ? "Precisa de pelo menos 3 pessoas pra sortear." : "Fecha o cadastro, sorteia e cada um passa a ver quem tirou. Você não vê quem tirou quem."}</p><button class="btn" id="go" type="button" ${n < 3 ? "disabled style='opacity:.5;cursor:not-allowed'" : ""}>Liberar sorteio com ${n} pessoa${n === 1 ? "" : "s"}</button>`}
      </div>
      <div class="row"><a class="btn sm ghost" href="#">Ver minha tela</a><button class="btn sm ghost" id="sair" type="button">Sair</button></div>`;
    $("#ev").value = c.evento || "Amigo Chocolate da turma"; $("#vl").value = c.valor || ""; $("#dt").value = c.data || "";
    const evento = () => ({ evento: $("#ev").value.trim() || "Amigo Chocolate", valor: $("#vl").value.trim(), data: $("#dt").value });
    $("#cpl").onclick = e => copy(base, e.currentTarget);
    $("#sair").onclick = () => { A.signOut(auth); location.hash = ""; };
    $("#sv").onclick = async () => { try { await F.setDoc(cfgRef, evento(), { merge: true }); admin(user, { t: "Dados do evento salvos." }); } catch (e) { admin(user, { err: 1, t: msgErr(e) }); } };
    view.querySelectorAll(".x").forEach(b => b.onclick = () => {
      const li = b.closest("li"), nome = li.querySelector(".who").textContent;
      b.outerHTML = `<div class="row" style="margin:0;gap:6px"><button class="btn sm" data-sim type="button">Remover</button><button class="btn sm ghost" data-nao type="button">Não</button></div>`;
      li.querySelector("[data-nao]").onclick = () => admin(user);
      li.querySelector("[data-sim]").onclick = async () => { try { await F.deleteDoc(F.doc(db, "participantes", b.dataset.id)); admin(user, { t: nome + " saiu da lista." }); } catch (e) { admin(user, { err: 1, t: msgErr(e) }); } };
    });
    const go = $("#go");
    if (go) go.onclick = () => {
      if (n < 3) return;
      $("#lib").innerHTML = `<b>Certeza?</b><p style="margin:4px 0 12px">Vai sortear ${n} pessoas e fechar o cadastro.</p><div class="row" style="margin:0"><button class="btn" id="sim" type="button">Sim, sortear e liberar</button><button class="btn ghost" id="nao" type="button">Voltar</button></div>`;
      $("#nao").onclick = () => admin(user);
      $("#sim").onclick = async () => {
        busy($("#sim"), true, "Sorteando...");
        try {
          const a = lista.slice();
          for (let i = a.length - 1; i > 0; i--) { const r = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [a[i], a[r]] = [a[r], a[i]]; }
          // roda: cada um tira o próximo, ninguém tira a si mesmo
          const batch = F.writeBatch(db);
          a.forEach((p, i) => { const t = a[(i + 1) % a.length]; batch.set(F.doc(db, "resultados", p.id), { tirou: { nome: t.nome, gosta: t.gosta || [], nao: t.nao || [], obs: t.obs || "" } }); });
          batch.set(cfgRef, { ...evento(), liberado: true, sorteadoEm: F.serverTimestamp(), ids: a.map(p => p.id).sort() }, { merge: true });
          await batch.commit();
          admin(user, { t: "Sorteio feito e liberado! Avisa no grupo pra galera entrar e ver." });
        } catch (e) { admin(user, { err: 1, t: "Não deu pra sortear: " + msgErr(e) }); }
      };
    };
    const desf = $("#desf");
    if (desf) desf.onclick = () => {
      $("#lib").innerHTML = `<b>Desfazer o sorteio?</b><p style="margin:4px 0 12px">Apaga os resultados e reabre o cadastro. Quem já viu vai ter que olhar de novo depois.</p><div class="row" style="margin:0"><button class="btn" id="s2" type="button">Sim, desfazer</button><button class="btn ghost" id="n2" type="button">Cancelar</button></div>`;
      $("#n2").onclick = () => admin(user);
      $("#s2").onclick = async () => {
        try {
          const batch = F.writeBatch(db);
          new Set([...(c.ids || []), ...lista.map(p => p.id)]).forEach(id => batch.delete(F.doc(db, "resultados", id)));
          batch.set(cfgRef, { liberado: false, ids: [] }, { merge: true });
          await batch.commit(); admin(user, { t: "Sorteio desfeito. Cadastro aberto de novo." });
        } catch (e) { admin(user, { err: 1, t: msgErr(e) }); }
      };
    };
  }

  /* ---------- rotas ---------- */
  const route = () => {
    if (signingUp) return;
    const u = current;
    tok++;
    if (!u) return entrada(location.hash === "#entrar" ? "ent" : "cad");
    if (location.hash === "#admin" && isAdmin(u)) return admin(u);
    painel(u);
  };
  A.onAuthStateChanged(auth, u => { current = u; route(); });
  addEventListener("hashchange", route);
}
