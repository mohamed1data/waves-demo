// WavesWelcome: ترحيب + المفضلة + اسم الدلع + احتفال الهدية
(() => {
  const KEY = 'waves-welcome';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const write = d => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} };

  const el = (tag, text, css) => {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    if (css) n.style.cssText = css;
    return n;
  };
  const btnCss = 'font:inherit;border:0;border-radius:12px;padding:10px 16px;margin:6px 0;width:100%;cursor:pointer;';
  const button = (text, fn, main = true) => {
    const b = el('button', text, btnCss + (main ? 'background:#365c36;color:#fff' : 'background:#e8eee4;color:#1d2b1d'));
    b.onclick = fn;
    return b;
  };

  // نافذة بتنزل من فوق
  function sheet(title, build) {
    document.getElementById('lw')?.remove();
    const wrap = el('div', '', 'position:fixed;inset:0;z-index:9999;background:#0007;display:flex;justify-content:center;align-items:flex-start;padding:16px;overflow:auto');
    wrap.id = 'lw';
    const box = el('div', '', 'background:#fffdf7;color:#1d2b1d;border-radius:20px;padding:20px;width:100%;max-width:380px;text-align:center;direction:rtl');
    const close = () => wrap.remove();
    box.append(el('h2', title, 'margin:0 0 10px'));
    build(box, close);
    box.append(button('إغلاق', close, false));
    wrap.append(box);
    document.body.append(wrap);
    box.animate([{ transform: 'translateY(-40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 300);
  }

  const favorites = history => {
    const count = {};
    history.flat().forEach(i => count[i.name] = (count[i.name] || 0) + i.qty);
    return Object.keys(count).sort((a, b) => count[b] - count[a]).slice(0, 2);
  };

  window.WavesWelcome = {
    // تتنادى أول ما الصفحة تفتح
    start({ rewardReady = false, onReorder } = {}) {
      const d = read(), last = d.history?.at(-1);
      if (!last && !rewardReady) return;
      sheet(d.nick ? `أهلاً يا ${d.nick} 👋` : 'أهلاً بيك تاني 👋', (box, close) => {
        if (rewardReady) box.append(el('p', '🎉 مبروك! كمّلت ٣ قعدات، وليك شاي هدية', 'font-weight:700;background:#fdeeb5;border-radius:12px;padding:12px'));
        if (!last) return;
        box.append(el('p', 'آخر طلب: ' + last.map(i => `${i.qty}× ${i.name}`).join('، ')));
        box.append(el('p', 'المفضل عندك: ' + favorites(d.history).join('، ')));
        if (onReorder) box.append(button('اطلب نفس الطلب', () => { close(); onReorder(last); }));
      });
    },
    // تتنادى بعد ما الطلب يتبعت بنجاح. items = [{name, qty}]
    afterOrder(items, name) {
      const d = read();
      d.history = [...(d.history || []), items.map(i => ({ ...i }))].slice(-10);
      const asked = d.asked;
      d.nick = d.nick || name || '';
      d.asked = true;
      write(d);
      if (asked) return;
      sheet('تحب نناديك بإيه؟', (box, close) => {
        const field = (ph, type) => {
          const i = el('input', '', 'font:inherit;width:100%;box-sizing:border-box;padding:10px;margin:5px 0;border:1px solid #c5d0c0;border-radius:12px');
          i.placeholder = ph; i.type = type; i.setAttribute('aria-label', ph);
          box.append(i);
          return i;
        };
        const nick = field('مثلاً: ميزو', 'text');
        nick.value = d.nick;
        const phone = field('رقم الموبايل (اختياري)', 'tel');
        const label = el('label', ' ابعتولي العروض على واتساب');
        const ok = el('input'); ok.type = 'checkbox';
        label.prepend(ok);
        box.append(label);
        const error = el('p', '', 'color:#a32020;margin:4px 0');
        box.append(error);
        box.append(button('احفظ', async () => {
          if (!nick.value.trim()) return nick.focus();
          const data = { nick: nick.value.trim(), phone: phone.value.trim().replace(/[٠-٩]/g, c => c.charCodeAt(0) - 1632), offers: ok.checked };
          try {
            const r = await fetch('/api/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
            if (!r.ok) throw Error((await r.json()).error);
          } catch (e) { error.textContent = e.message || 'محصلش حفظ، حاول تاني'; return; }
          write({ ...read(), ...data });
          close();
        }));
      });
    }
  };
})();
